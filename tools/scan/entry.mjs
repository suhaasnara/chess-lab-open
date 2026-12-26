/* Source of site/shared/scan-core.js (built by tools/scan/build.mjs; don't edit the built file).

   Reading a chess position from a picture, in the browser, with nothing uploaded. The board finder, the tile cutter and
   the FEN helpers are fenshot 0.1.6 (MIT, (c) 2026 SORTINO LABS S.R.L., github.com/scoriiu/fenshot), vendored unchanged in
   tools/scan/fenshot/. Its tile classifier (chess-tiles-v2.onnx: three 3x3 convolutions with max-pooling, two dense layers,
   13 classes) runs here in plain JavaScript instead of onnxruntime-web (about 94 MB of package and a 10+ MB wasm file for a
   network of 321,485 numbers). The weights are site/shared/scan-weights.bin (tools/scan/weights.py, float32, the ONNX
   initializers in the order below); tests/scan.js checks this forward pass against onnxruntime's own outputs. */
import { recognizeGray } from './fenshot/recognize.js';
import { extractTiles, rgbaToGray } from './fenshot/tiles.js';
import { probsToPlacement, flipPlacement, resolveOrientation } from './fenshot/fen.js';
import { inferCastling, placementToFen } from './fenshot/compose.js';

const VERSION = 'fenshot 0.1.6, chess-tiles-v2';
const SIZES = [['c1w', 32 * 9], ['c1b', 32], ['c2w', 64 * 32 * 9], ['c2b', 64], ['c3w', 64 * 64 * 9], ['c3b', 64],
  ['f1w', 256 * 1024], ['f1b', 256], ['f2w', 13 * 256], ['f2b', 13]];
const TOTAL = SIZES.reduce((a, s) => a + s[1], 0);   // 321485
const MAX_DETECT_DIM = 1600;                          // as fenshot: big retina screenshots are scaled down first
const LABELS = '1KQRBNPkqrbnp';

/* weights: an ArrayBuffer (little-endian float32) -> named views */
function unpack(buf) {
  if (!buf || buf.byteLength !== TOTAL * 4 || ArrayBuffer.isView(buf)) throw new Error('scan weights: expected ' + TOTAL * 4 + ' bytes');
  const all = new Float32Array(buf), W = {};
  let o = 0;
  for (const [k, n] of SIZES) { W[k] = all.subarray(o, o + n); o += n }
  return W;
}

/* A 3x3 convolution (padding 1) over Cin padded planes, then ReLU and 2x2 max-pooling. Writes into `out`, as padded planes
   for the next convolution (pad = true) or flat (pad = false, the dense layer's C,H,W order). */
function convPool(inp, Cin, H, Wd, w, b, Cout, out, pad, acc) {
  const Wp = Wd + 2, plane = (H + 2) * Wp, h2 = H >> 1, w2 = Wd >> 1, oWp = pad ? w2 + 2 : w2, oPlane = pad ? (h2 + 2) * oWp : h2 * w2, off = pad ? oWp + 1 : 0;
  for (let co = 0; co < Cout; co++) {
    acc.fill(b[co], 0, H * Wd);
    for (let ci = 0; ci < Cin; ci++) {
      const base = ci * plane, k = (co * Cin + ci) * 9;
      const w0 = w[k], w1 = w[k + 1], w2_ = w[k + 2], w3 = w[k + 3], w4 = w[k + 4], w5 = w[k + 5], w6 = w[k + 6], w7 = w[k + 7], w8 = w[k + 8];
      for (let y = 0; y < H; y++) {
        const r0 = base + y * Wp, r1 = r0 + Wp, r2 = r1 + Wp, a = y * Wd;
        for (let x = 0; x < Wd; x++) {
          acc[a + x] += w0 * inp[r0 + x] + w1 * inp[r0 + x + 1] + w2_ * inp[r0 + x + 2]
                      + w3 * inp[r1 + x] + w4 * inp[r1 + x + 1] + w5 * inp[r1 + x + 2]
                      + w6 * inp[r2 + x] + w7 * inp[r2 + x + 1] + w8 * inp[r2 + x + 2];
        }
      }
    }
    const ob = co * oPlane + off;
    for (let py = 0; py < h2; py++) for (let px = 0; px < w2; px++) {
      const i = 2 * py * Wd + 2 * px;
      let m = acc[i]; if (acc[i + 1] > m) m = acc[i + 1]; if (acc[i + Wd] > m) m = acc[i + Wd]; if (acc[i + Wd + 1] > m) m = acc[i + Wd + 1];
      out[ob + py * oWp + px] = m > 0 ? m : 0;   // max then ReLU = ReLU then max
    }
  }
}

function makeNet(W) {
  const p1 = new Float32Array(34 * 34), p2 = new Float32Array(32 * 18 * 18), p3 = new Float32Array(64 * 10 * 10),
    flat = new Float32Array(1024), hid = new Float32Array(256), acc = new Float32Array(1024);
  /* one 32x32 tile (values 0..1, row-major) -> 13 probabilities ('1KQRBNPkqrbnp') */
  return function forward(tile, at = 0, probs = new Float32Array(13)) {
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) p1[(y + 1) * 34 + x + 1] = tile[at + y * 32 + x];
    convPool(p1, 1, 32, 32, W.c1w, W.c1b, 32, p2, true, acc);
    convPool(p2, 32, 16, 16, W.c2w, W.c2b, 64, p3, true, acc);
    convPool(p3, 64, 8, 8, W.c3w, W.c3b, 64, flat, false, acc);
    for (let j = 0; j < 256; j++) {
      let s = W.f1b[j]; const r = j * 1024;
      for (let i = 0; i < 1024; i++) s += W.f1w[r + i] * flat[i];
      hid[j] = s > 0 ? s : 0;
    }
    let mx = -Infinity;
    for (let c = 0; c < 13; c++) {
      let s = W.f2b[c]; const r = c * 256;
      for (let i = 0; i < 256; i++) s += W.f2w[r + i] * hid[i];
      probs[c] = s; if (s > mx) mx = s;
    }
    let z = 0;
    for (let c = 0; c < 13; c++) { probs[c] = Math.exp(probs[c] - mx); z += probs[c] }
    for (let c = 0; c < 13; c++) probs[c] /= z;
    return probs;
  };
}

const tick = () => new Promise(r => setTimeout(r, 0));

/* new Reader(weights ArrayBuffer): read(gray) -> fenshot's scan result ({placement, confidences, minConfidence,
   meanConfidence, corners, reliable, plausible}) or null when no board is found. Yields to the page every 16 tiles. */
function reader(buf) {
  const forward = makeNet(unpack(buf));
  async function classify(gray, corners) {
    const tiles = extractTiles(gray, corners), probs = new Float32Array(64 * 13), one = new Float32Array(13);
    for (let t = 0; t < 64; t++) {
      forward(tiles, t * 1024, one); probs.set(one, t * 13);
      if (t % 16 === 15) await tick();
    }
    return probsToPlacement(probs);
  }
  return {
    forward: (tile, at) => Array.from(forward(tile, at || 0)),
    classify,
    read: gray => recognizeGray(gray, c => classify(gray, c)),
  };
}

/* A picture (File, Blob, <img>, ImageBitmap, <canvas>) -> {gray, scale, width, height}: the grey image fenshot reads,
   scaled down to at most 1600 px on its long side, and the scale (gray px per picture px). */
async function grayOf(source) {
  let img = source, close = null;
  if (typeof Blob !== 'undefined' && source instanceof Blob) {
    if (typeof createImageBitmap === 'function') { img = await createImageBitmap(source); close = () => img.close && img.close() }
    else {
      const url = URL.createObjectURL(source);
      img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('not a picture')); i.src = url });
      close = () => URL.revokeObjectURL(url);
    }
  }
  try {
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    if (!w || !h) throw new Error('empty picture');
    const scale = Math.min(1, MAX_DETECT_DIM / Math.max(w, h)), cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
    const c = document.createElement('canvas'); c.width = cw; c.height = ch;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('no canvas');
    ctx.drawImage(img, 0, 0, cw, ch);
    const d = ctx.getImageData(0, 0, cw, ch);
    return { gray: rgbaToGray(d.data, cw, ch), rgba: d.data, scale, width: w, height: h };
  } finally { if (close) close() }
}

/* The last move's squares, from the picture's colours (not part of fenshot). Lichess and Chess.com tint the two squares of
   the last move; a piece on one of them is the side that just moved, so the other side is to move. Each square's colour is
   the median of a band along its edge (the piece sits in the middle, a coordinate in a corner); a square is tinted when its
   colour is far from the median of the squares of its own colour (light or dark). Returns {tinted: [indexes in the picture's
   a8..h1 order, i.e. rows from the top, as read], score} when exactly one or two squares stand out clearly, else null. */
function tintedSquares(rgba, width, height, corners, debug) {
  const { x0, y0, x1, y1 } = corners, sx = (x1 - x0) / 8, sy = (y1 - y0) / 8;
  if (!rgba || sx < 8 || sy < 8) return null;
  const cols = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const ax = x0 + c * sx, ay = y0 + r * sy, band = Math.max(2, Math.round(Math.min(sx, sy) * 0.1)), R = [], G = [], B = [];
    for (let y = Math.ceil(ay + 1); y < ay + sy - 1; y++) for (let x = Math.ceil(ax + 1); x < ax + sx - 1; x++) {
      const inner = x > ax + band && x < ax + sx - band && y > ay + band && y < ay + sy - band;
      if (inner || x < 0 || y < 0 || x >= width || y >= height) continue;
      const i = (Math.floor(y) * width + Math.floor(x)) * 4; R.push(rgba[i]); G.push(rgba[i + 1]); B.push(rgba[i + 2]);
    }
    const med = a => { if (!a.length) return 0; a.sort((p, q) => p - q); return a[a.length >> 1] };
    cols.push([med(R), med(G), med(B)]);
  }
  const score = new Array(64).fill(0);
  for (const parity of [0, 1]) {
    const idx = []; for (let i = 0; i < 64; i++) if ((((i >> 3) + (i & 7)) & 1) === parity) idx.push(i);
    const m = [0, 1, 2].map(k => { const v = idx.map(i => cols[i][k]).sort((p, q) => p - q); return v[v.length >> 1] });
    for (const i of idx) score[i] = Math.hypot(cols[i][0] - m[0], cols[i][1] - m[1], cols[i][2] - m[2]);
  }
  const order = score.map((v, i) => [v, i]).sort((p, q) => q[0] - p[0]);
  if (debug) return { order: order.slice(0, 6).map(([v, i]) => [Math.round(v), i]), cols };
  const T = 24;   // RGB distance: a highlight tint is 40+ (Lichess's on maple 42-64, Chess.com's 68-88); flat boards' squares differ by under 5
  const hits = order.filter(([v]) => v >= T);
  if (!hits.length || hits.length > 2) return null;
  const nextScore = order[hits.length] ? order[hits.length][0] : 0;
  /* the next square must be plain board: at most 20 (a wood texture like Lichess's maple varies by up to about 16 square
     to square) and under half the weakest tint. A third tinted square (an arrow's square, a check, a premove): no guess */
  if (nextScore > 20 || nextScore > hits[hits.length - 1][0] / 2) return null;
  return { tinted: hits.map(h => h[1]), score };
}

/* placement -> the 64 squares, a8..h8, a7.. h1 ('' for empty) and back */
function squares(placement) {
  const out = [];
  for (const row of String(placement).split('/')) for (const ch of row) {
    if (/\d/.test(ch)) for (let i = 0; i < +ch; i++) out.push(''); else out.push(ch);
  }
  return out.length === 64 ? out : null;
}
function placementOf(sq) {
  const rows = [];
  for (let r = 0; r < 8; r++) {
    let s = '', n = 0;
    for (let f = 0; f < 8; f++) { const p = sq[r * 8 + f]; if (p) { if (n) s += n; n = 0; s += p } else n++ }
    rows.push(s + (n ? n : ''));
  }
  return rows.join('/');
}
/* fenshot's confidences are in A1..H8 order (tile = rank*8 + file); this gives them in the a8..h1 order of squares() */
function confidenceGrid(conf) {
  const out = [];
  for (let r = 7; r >= 0; r--) for (let f = 0; f < 8; f++) out.push(conf[r * 8 + f]);
  return out;
}

export default {
  VERSION, TOTAL, LABELS, reader, grayOf, rgbaToGray, flipPlacement, resolveOrientation, inferCastling, placementToFen,
  squares, placementOf, confidenceGrid, tintedSquares,
};
