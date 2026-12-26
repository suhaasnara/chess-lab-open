/* 26 Dec 2026: what a first visit waits for. The scripts download together, a slow line gets the engine, and a PGN import
   doesn't freeze the page (tests/browser/firstload.js and firstvisit.js measure the same things in a real browser). */
'use strict';
const fs=require('fs'), path=require('path');

module.exports=async H=>{
  const {makePage,sleep,assert,section,SITE}=H;

  section('t180: every script is asked for in the head, so they download together');
  {
    const html=fs.readFileSync(path.join(SITE,'index.html'),'utf8'), end=html.indexOf('</head>');
    const all=[...html.matchAll(/<script src="([^"]+)"/g)].filter(m=>m.index>end).map(m=>m[1]);
    const pre=[...html.matchAll(/<link rel="preload" as="script" href="([^"]+)">/g)];
    assert(all.length>40&&JSON.stringify(pre.map(m=>m[1]))===JSON.stringify(all),'one preload per script, the same address (with its ?v=) and the same order ('+pre.length+' of '+all.length+')');
    assert(pre.every(m=>m.index<end&&m.index>html.indexOf('<script src="js/textsize.js')),'in the head, after the styles and textsize.js, so the page paints before they take the line');
    assert(!/<script[^>]*\s(?:defer|async)/.test(html),'the scripts still run in place (shared/trainview.js and shared/native.js wait for DOMContentLoaded only while the page is loading)');
  }

  section('t181: a slow line gets the engine: its time limit covers the download; one that can\'t run says so at once');
  {
    const made=[], waits=[];
    const {w}=await makePage({beforeLoad:w=>{
      w.URL.createObjectURL=()=>'blob:x';
      w.Worker=class{ constructor(){ this.sent=[]; made.push(this) } postMessage(m){ this.sent.push(m) } terminate(){ this.dead=true } } }});
    const st=w.setTimeout; w.setTimeout=(f,ms,...a)=>{ if(ms>=1000) waits.push(ms); return st.call(w,f,ms,...a) };
    const p=w.SharedEngine.play('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',1500); await sleep(30);
    assert(made.length===1&&waits.length===1&&waits[0]>=120000,'the engine has '+waits[0]/1000+' s to arrive and answer (12 s cut off every line under about 4 Mbit/s)');
    made[0].onmessage({data:'__sf_fail:no WebAssembly'}); const r=await p;
    assert(r===null&&w.SharedEngine.failed&&/could not start here \(no WebAssembly\)/.test(w.SharedEngine.why),'an engine that can\'t run here is reported at once, without waiting for the limit');
  }

  section('t182: PGN.read finds a move from the board, with the same result as chess.js reading the notation');
  {
    const {w}=await makePage(); const Real=w.Chess; let slow=0, boards=0;
    w.Chess=function(...a){ boards++; const g=new Real(...a), mv=g.move; g.move=(m,o)=>{ if(typeof m==='string') slow++; return mv(m,o) }; return g };
    const game='[Event "made up"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Nb8 10. d4 Nbd7 *';
    const r=w.PGN.read(game);
    assert(r.bad===0&&[...r.edges.values()].flat().length===20&&slow===0,'an ordinary game: 20 moves, none through chess.js\'s slow reader ('+slow+')');
    assert(boards<=2,'and no extra board for a pawn\'s two-square move with no pawn beside it ('+boards+' made)');
    w.Chess=Real;
    /* random games; every position: moves as written, and written wrong or oddly. chess.js is the reference. */
    let seed=3, n=0, diff=[]; const rnd=k=>{ seed=(seed*1103515245+12345)&0x7fffffff; return Math.floor(seed/0x80000000*k) };
    const g=new Real();
    for(let i=0;i<160;i++){ if(i%40===0||g.game_over()) g.reset();
      const ms=g.moves(), fen=g.fen(), m=ms[rnd(ms.length)];
      for(const v of [m,ms[rnd(ms.length)],m.replace(/[+#=x]/g,''),m.replace(/^([KQRBN])/,'$1'+'abcdefgh'[rnd(8)]),m.replace(/^([KQRBN])/,'$1'+(1+rnd(8))),m.replace(/[1-8]/,1+rnd(8)),m+'+',m.toLowerCase()]){
        const x=new Real(fen).move(v.replace(/^0-0/,'O-O'),{sloppy:true}), a=w.PGN.read(`[FEN "${fen}"]\n\n${v} *`), got=[...a.edges.values()].flat()[0]||null;
        n++; if(got!==(x?x.from+x.to+(x.promotion||''):null)) diff.push(fen+' '+v) }
      g.move(m) }
    assert(n>1000&&!diff.length,n+' moves, right and wrong, all read as chess.js reads them'+(diff.length?': '+diff[0]:''));
    /* pins, promotion, castling, en passant and its key */
    const one=(fen,san)=>{ const a=w.PGN.read(`[FEN "${fen}"]\n\n${san} *`); return [...a.edges.values()].flat()[0] };
    assert(one('4k3/8/8/8/1b6/2N5/8/4K1N1 w - - 0 1','Ne2')==='g1e2','of two knights, the pinned one is not the one that moves');
    assert(one('4k3/P7/8/8/8/8/8/4K3 w - - 0 1','a8=N')==='a7a8n'&&one('r3k3/1P6/8/8/8/8/8/4K3 w - - 0 1','bxa8=Q+')==='b7a8q','promotions keep their piece');
    assert(one('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1','O-O-O')==='e8c8','castling');
    assert(one('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1','exd6')==='e5d6','en passant');
    const K=w.PGN.normKey;
    assert(K('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1').endsWith(' d6')&&K('4k3/8/8/3p4/8/8/8/4K3 w - d6 0 1').endsWith(' -')&&K('4k3/8/8/K2pP2r/8/8/8/8 w - d6 0 1').endsWith(' -'),
      'the position key keeps the en passant square only when the capture is legal (a pawn beside it, and not pinned), as before');
  }
};
