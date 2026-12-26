# From a picture: the board reader

`site/shared/scan-core.js` reads a chess position from a picture in the browser. It is built here:

| File | What |
| --- | --- |
| `fenshot/` | fenshot 0.1.6 (MIT, © 2026 SORTINO LABS S.R.L., [github.com/scoriiu/fenshot](https://github.com/scoriiu/fenshot)), the `dist/` files of the npm package `@scoriiu/fenshot` unchanged (npm tarball sha256 `86f8bd90…d1b1`): the board finder (`detect.js`), the tile cutter (`tiles.js`), placement and orientation (`fen.js`), FEN helpers (`compose.js`) and the scan logic (`recognize.js`, of which only `recognizeGray` is used). |
| `entry.mjs` | Ours: the tile classifier in plain JavaScript (fenshot runs it with onnxruntime-web, about 94 MB of package and a 10 MB wasm file for 321,485 numbers), the picture to grey image step, and the last move's tinted squares (whose move it is). |
| `build.mjs` | `npm ci && npm run build` bundles them (esbuild) into `site/shared/scan-core.js`. CI runs `node build.mjs --check`. |
| `weights.py` | `site/shared/scan-weights.bin` from fenshot's `model/chess-tiles-v2.onnx` (1.3 MB, float32). |

Checked by `tests/scan.js` (the network against onnxruntime-node's outputs, `tests/fixtures/scan.json`, largest
difference 2.3e-7; a picture of this site's board read back) and `tests/browser/scan.js` (eight pictures of the site's
boards, both sides at the bottom, read back exactly in Firefox, Chromium and WebKit).

fenshot's model was trained by its author on synthetic boards in Lichess's piece sets and others; only the trained
weights ship. Its own published test (fenshot.com/accuracy, Nov 2026): 98.3% of Chess.com and Lichess pages in their
default look read exactly; pawnless positions can come back turned round (the screen says when the pawns can't tell).
