/* 18 Dec 2026: an Openings line ends on threefold repetition (and on mate or another draw), instead of running on to the
   line length. Repetition is counted as FIDE's art. 9.2 says: the same position three times, not necessarily in a row,
   with an en passant square that counts only when the capture is legal. */
'use strict';

module.exports=async H=>{
  const {makePage,sleep,assert,section}=H;

  section('rep1: a knight shuffle ends the Openings line by threefold repetition');
  {
    let W=null;
    /* Stockfish (mocked) shuffles the knights out and back: Nf3/Ng1 for White, Nf6/Ng8 for Black */
    const shuffle=fen=>{ const g=new W.Chess(fen), ok=u=>g.moves({verbose:true}).some(m=>m.from+m.to===u);
      return g.turn()==='w'?(ok('g1f3')?'g1f3':'f3g1'):(ok('g8f6')?'g8f6':'f6g8') };
    const {w}=await makePage({analyse:async fen=>[{uci:shuffle(fen),cp:0.1,mate:null}]});
    W=w; await sleep(200);
    w.Settings.set('olevel','masters'); w.Settings.set('olen','max');
    w.OpeningsTab.selectOpening('preset-english'); const S=w.OpeningsTab.state;
    for(let i=0;i<60&&S.busy;i++) await sleep(50);
    assert(S.log.map(x=>x.san).join(' ')==='c4 e5','1.c4 e5 from the book');
    const play=async uci=>{ await w.OpeningsTab.userMove(uci.slice(0,2),uci.slice(2,4)); for(let i=0;i<120&&S.phase!=='done'&&(S.busy||S.phase==='busy'||S.g.turn()!=='w');i++) await sleep(50) };
    for(let k=0;k<6&&S.phase!=='done';k++) await play(shuffle(S.g.fen()));
    const sans=S.log.map(x=>x.san).join(' ');
    assert(S.phase==='done'&&/threefold repetition/.test(S.endMsg),'the line ends by threefold repetition ('+sans+'): '+S.endMsg);
    assert(/threefold repetition/.test(w.document.getElementById('o-status').textContent),'the card says why the line ended');
    assert(S.userMoves<30,'well before the line length (Max, 30 moves)');
  }

  section('rep1b: an en passant square counts only when the capture is legal (FIDE art. 9.2)');
  {
    let W=null;
    const shuffle=fen=>{ const g=new W.Chess(fen), ok=u=>g.moves({verbose:true}).some(m=>m.from+m.to===u);
      return g.turn()==='w'?(ok('g1f3')?'g1f3':'f3g1'):(ok('g8f6')?'g8f6':'f6g8') };
    const {w}=await makePage({analyse:async fen=>[{uci:shuffle(fen),cp:0.1,mate:null}]});
    W=w; await sleep(200);
    w.Settings.set('olen','max');
    /* just after 1.e4 (the FEN says e3) with no black pawn to take en passant: the same position as when it comes back */
    const id=w.OpeningsTab.saveCustom({name:'After a double step',side:'black',moves:[],fen:'6nk/8/8/8/4P3/8/8/6NK b - e3 0 1'});
    w.OpeningsTab.selectOpening(id); const S=w.OpeningsTab.state;
    for(let i=0;i<60&&S.busy;i++) await sleep(50);
    const play=async uci=>{ await w.OpeningsTab.userMove(uci.slice(0,2),uci.slice(2,4)); for(let i=0;i<120&&S.phase!=='done'&&(S.busy||S.phase==='busy'||S.g.turn()!=='b');i++) await sleep(50) };
    for(let k=0;k<6&&S.phase!=='done';k++) await play(shuffle(S.g.fen()));
    /* the start comes back after 2.Ng1 and 4.Ng1: third time at 8 plies. Had the FEN's e3 counted, the first threefold
       would be the position after 1…Nf6, at 9 plies. */
    assert(S.phase==='done'&&/threefold/.test(S.endMsg)&&S.log.length===8,'the starting position counts with the later ones: the line ends after 4.Ng1, 8 plies, not 9 ('+S.log.map(x=>x.san).join(' ')+')');
  }

  section('rep2: your own move can make the third time; a take back does not hide the earlier ones');
  {
    let W=null;
    const shuffle=fen=>{ const g=new W.Chess(fen), ok=u=>g.moves({verbose:true}).some(m=>m.from+m.to===u);
      return g.turn()==='w'?(ok('g1f3')?'g1f3':'f3g1'):(ok('g8f6')?'g8f6':'f6g8') };
    const {w}=await makePage({analyse:async fen=>[{uci:shuffle(fen),cp:0.1,mate:null}]});
    W=w; await sleep(200);
    w.Settings.set('olevel','masters'); w.Settings.set('olen','max');
    w.OpeningsTab.selectOpening('preset-english'); const S=w.OpeningsTab.state;
    for(let i=0;i<60&&S.busy;i++) await sleep(50);
    const play=async uci=>{ await w.OpeningsTab.userMove(uci.slice(0,2),uci.slice(2,4)); for(let i=0;i<120&&S.phase!=='done'&&(S.busy||S.phase==='busy'||S.g.turn()!=='w');i++) await sleep(50) };
    /* 2.d3 first (a pawn move: the position before it never comes back), so the first position to come back three
       times is the one after 2.d3, with Black to move: after 2.d3, 4.Ng1 and 6.Ng1, all White's (your) moves */
    await play('d2d3'); await play('g1f3'); await play('f3g1'); await play('g1f3');
    assert(S.log.map(x=>x.san).join(' ')==='c4 e5 d3 Nf6 Nf3 Ng8 Ng1 Nf6 Nf3 Ng8'&&S.phase==='await','2.d3 Nf6 3.Nf3 Ng8 4.Ng1 Nf6 5.Nf3 Ng8: the position after 2.d3 twice so far');
    w.OpeningsTab.takeBack(); await sleep(50);
    assert(S.log.length===8&&S.phase==='await','take back 5.Nf3 Ng8: the board\u2019s game is rebuilt from 4…Nf6, without its history');
    await play('g1f3'); await play('f3g1');
    assert(S.log.length===11&&S.phase==='done'&&/threefold repetition/.test(S.endMsg),'5.Nf3 Ng8 6.Ng1 brings back the position after 2.d3 a third time, your move (counted over the whole line, the take back too): '+S.log.map(x=>x.san).join(' ')+' · '+S.endMsg);
  }

  section('rep3: checkmate ends the line');
  {
    const {w}=await makePage({analyse:async()=>[{uci:'a1a8',cp:0.1,mate:null}]});
    await sleep(200);
    const id=w.OpeningsTab.saveCustom({name:'Back rank',side:'white',moves:[],fen:'6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1'});
    w.OpeningsTab.selectOpening(id); const S=w.OpeningsTab.state;
    for(let i=0;i<60&&S.busy;i++) await sleep(50);
    await w.OpeningsTab.userMove('a1','a8'); for(let i=0;i<60&&S.phase!=='done';i++) await sleep(50);
    assert(S.phase==='done'&&S.endMsg==='Checkmate.','Ra8# ends the line as checkmate (it said "The book runs out here"): '+S.endMsg);
  }
};
