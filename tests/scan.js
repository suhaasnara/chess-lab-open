/* 18 Dec 2026: From a picture (shared/scan-core.js + shared/scan.js). The reader's network, written here in plain
   JavaScript, must give onnxruntime's own outputs for fenshot's model (tests/fixtures/scan.json, made with
   onnxruntime-node on chess-tiles-v2.onnx), and read a picture of this site's board to the right position. Also: the
   weights file is the size the reader expects, the screen's checks (kings, pawns on the back rank, the side not to move
   in check), castling from the placement, FEN in and out, and the Extra menu entry. */
'use strict';
const fs=require('fs'), path=require('path');

module.exports=async H=>{
  const {makePage,sleep,assert,section}=H;
  const FIX=path.join(__dirname,'fixtures'), SHARED=path.join(__dirname,'..','site','shared');
  const fx=JSON.parse(fs.readFileSync(path.join(FIX,'scan.json'),'utf8'));
  const wbuf=fs.readFileSync(path.join(SHARED,'scan-weights.bin')), weights=wbuf.buffer.slice(wbuf.byteOffset,wbuf.byteOffset+wbuf.byteLength);

  section('scan1: the JavaScript network gives onnxruntime\'s outputs');
  {
    const {w}=await makePage(); const C=w.PositionScanCore;
    assert(C&&typeof C.reader==='function','window.PositionScanCore is loaded');
    assert(wbuf.length===C.TOTAL*4,'scan-weights.bin holds '+C.TOTAL+' float32 numbers');
    const R=C.reader(weights), u8=fs.readFileSync(path.join(FIX,'scan-tiles.u8')), tiles=Float32Array.from(u8,v=>v/255);
    let maxd=0, same=true;
    for(let t=0;t<68;t++){ const p=R.forward(tiles,t*1024); let a=0,b=0;
      for(let k=0;k<13;k++){ const want=fx.probs[t*13+k]; maxd=Math.max(maxd,Math.abs(p[k]-want)); if(p[k]>p[a]) a=k; if(want>fx.probs[t*13+b]) b=k }
      if(a!==b) same=false }
    assert(maxd<1e-5,'68 tiles (64 from a board, 4 random): every probability within 1e-5 of onnxruntime\'s (largest difference '+maxd.toExponential(1)+')');
    assert(same,'… and the same piece picked on every tile');
  }

  section('scan2: a picture of this site\'s board reads to the right position');
  {
    const {w}=await makePage(); const C=w.PositionScanCore, R=C.reader(weights);
    const g=fs.readFileSync(path.join(FIX,'scan-pic.gray')), {width,height}=fx.picture;
    const gray={data:Float32Array.from(g),width,height};
    const scan=await R.read(gray);
    assert(scan&&scan.placement===fx.picture.placement,'read: '+(scan&&scan.placement));
    assert(scan&&scan.reliable===true&&scan.plausible===true,'reliable, one king each');
    assert(scan&&JSON.stringify(scan.corners)===JSON.stringify(fx.picture.corners),'the board found where onnxruntime\'s run found it');
    assert(C.resolveOrientation(scan.placement).orientation==='white','White at the bottom, from the pawns');
    const conf=C.confidenceGrid(scan.confidences); assert(conf.length===64&&conf.every(c=>c>0.7),'every square read above 0.7');
  }

  section('scan3: the screen: checks, castling, FEN in and out, links, the menu');
  {
    const {w}=await makePage(); const d=w.document, A=w.ScanTab.api, P=w.PositionScan;
    assert(!![...d.querySelectorAll('#x-menu a')].find(a=>a.dataset.view==='scan'),'Extra lists From a picture');
    w.location.hash='#scan'; await sleep(80);
    assert(d.body.dataset.view==='scan'&&!d.getElementById('scan').hidden,'#scan shows the screen');
    const sq=f=>w.PositionScanCore.squares(f);
    assert(P.problems(sq('8/8/8/8/8/8/8/4K3'),'w').join(' ')==='Black has no king.','no black king: said');
    assert(/A pawn on a8/.test(P.problems(sq('P3k3/8/8/8/8/8/8/4K3'),'w').join(' ')),'a pawn on the back rank: said');
    assert(/Black is in check but it is White’s move/.test(P.problems(sq('4k3/8/8/8/8/8/4R3/4K3'),'w').join(' ')),'the side not to move in check: said');
    assert(P.problems(sq('4k3/8/8/8/8/8/4R3/4K3'),'b')===null,'… and fine with Black to move');
    assert(P.pawnsTell(sq('4k3/4p3/8/8/8/8/4P3/4K3'))&&!P.pawnsTell(sq('4k3/8/8/8/8/8/4Q3/4K3')),'the pawns tell the sides apart only when both sides have some');
    A.setFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    assert(A.fen()==='r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1','a FEN in, the same FEN out');
    A.setSquare('h1',''); assert(A.fen()==='r3k2r/8/8/8/8/8/8/R3K3 w Qkq - 0 1','the h1 rook gone: White can\'t castle short any more');
    A.setTurn('b'); assert(/ b Qkq /.test(A.fen()),'Black to move');
    const u=A.urls();
    assert(u.lichess==='https://lichess.org/analysis/standard/r3k2r/8/8/8/8/8/8/R3K3_b_Qkq_-_0_1?color=white','Lichess analysis link');
    assert(u.chesscom==='https://www.chess.com/analysis?fen=r3k2r%2F8%2F8%2F8%2F8%2F8%2F8%2FR3K3%20b%20Qkq%20-%200%201&flip=false','Chess.com link');
    A.turnAround(); assert(A.state.bottom==='b'&&A.fen().startsWith('3K3R/8/8/8/8/8/8/r2k3r '),'"Black was at the bottom" turns the position round');
    assert(A.setFen('not a fen')===false&&/isn’t a FEN/.test(d.querySelector('#scan [data-s="err"]').textContent),'a bad FEN is refused with a reason');
  }
};
