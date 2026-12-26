/* Speed (26 Dec 2026): work the page repeated. Counted, not timed, so a slow machine can't fail it: how often chess.js is
   asked to read a move while a report is drawn, and how often the stored progress is parsed while the puzzle list is. */
'use strict';
const fs=require('fs'), path=require('path');

module.exports=async H=>{
  const {makePage,sleep,assert,section}=H;

  section('speed: a game is played through once, with the same positions and moves as chess.js');
  const {w}=await makePage();
  {
    let s=7; const rnd=()=>(s=(s*1103515245+12345)%2147483648)/2147483648, lists=[];
    for(let i=0;i<12;i++){ const g=new w.Chess(), a=[]; for(let k=0;k<160&&!g.game_over();k++){ const m=g.moves(), x=m[Math.floor(rnd()*m.length)]; a.push(x); g.move(x) } lists.push(a) }
    lists.push(['e4','e5','Nf3','Nc6','Bb5','Nge7','Ng1xf3'],['e2-e4','e7e5','Ng1f3'],['d4','zz'],['e4!?','e5?!','Nf3+?'],
      ['e4','a6','e5','d5','exd6','a5','dxc7','a4','cxb8=N','Rxb8'],['Nf3','Nf6','g3','g6','Bg2','Bg7','O-O','O-O']);
    let same=true;
    for(const a of lists){ const g=new w.Chess(), f=[g.fen()], M=[]; let strict=0, ok=true;
      for(const x of a){ let m=g.move(x); if(!m){ ok=false; m=g.move(x,{sloppy:true}) } if(!m) break; M.push(m); f.push(g.fen()); if(ok) strict++ }
      const r=w.Replay.of(a); if(JSON.stringify([f,M,strict])!==JSON.stringify([r.fens,r.moves,r.strict])){ same=false; console.log('   differs: '+a.slice(0,10).join(' ')) } }
    assert(same,'Replay.of gives chess.js’s own positions and moves for '+lists.length+' games (random play, disambiguation, promotion, en passant, castling, bad moves)');
    assert(w.Replay.of(lists[0])===w.Replay.of(lists[0]),'and keeps them for the same list');
  }

  section('speed: redrawing a report replays no game');
  {
    const mv='e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Nb8 d4 Nbd7'.split(' '), rows=[], games=[];
    for(let i=0;i<4;i++){ const g={id:'sp'+i,site:'lichess',date:'2026-12-0'+(i+1),ts:i,white:'Me',black:'Opp',wr:1500,br:1500,color:'w',result:'1-0',speed:'rapid',moves:mv.slice(),evsrc:'standard',
        analysis:mv.map((_,k)=>({eval:k===10?-400:20}))}; games.push(g); rows.push(g) }
    const evs=mv.map((_,k)=>k===10?-4:0.2);
    await w.Book.ready();
    const R=rows.map(game=>({game,marks:Object.assign(w.AnalyzeTab.markGame(game,evs),{phase:w.AnalyzeTab.phaseAccuracy(game,evs),evs})}));
    const ctx={user:'Me',site:'lichess',rows:R,allGames:games,total:4,final:true,files:[],yearly:w.AnalyzeTab.yearlyOf,save:()=>''};
    const first=w.AStats.render(ctx);
    const C=w.Chess; let made=0; w.Chess=function(...a){ made++; return C(...a) };
    const again=w.AStats.render(ctx); w.Chess=C;
    assert(again===first,'the report drawn again is the same');
    assert(made===0,'and sets up no chess.js game to do it ('+made+'; 4 games used to take '+(4*4)+' or more)');
  }

  section('speed: the puzzle list reads the stored results once, not once a row');
  {
    const {w:v}=await makePage(); v.location.hash='#tactics'; await v.TacticsTab.ensure(); await sleep(60);
    const T=v.TacticsTab, p={}; T.lib.forEach((z,i)=>{ if(i%3) p[z.id]={ok:i%3>1,t:1} }); v.Store.put('tactics-progress',p);
    const get=v.Store.get; let n=0; v.Store.get=k=>{ if(k==='tactics-progress') n++; return get(k) };
    T.next(); await sleep(20); v.Store.get=get;
    const rows=v.document.querySelectorAll('#t-list .drill').length;
    assert(rows>=50,'the list shows '+rows+' puzzles');
    assert(n<=12,'Next reads the stored results '+n+' times (it was once more for every row)');
    T.state.status='All'; T.next(); await sleep(20);
    const L=[...v.document.querySelectorAll('#t-list .drill')].filter(r=>r.dataset.id!==T.state.cur.id).map(r=>[r,T.lib.find(z=>z.id===r.dataset.id)]);
    const said=L.every(([r,z])=>r.textContent.includes(v.Puzzles.title(z.id,v.eval('themeName')(z.motif),!!p[z.id],v.Puzzles.num(T.lib,z.id))));
    assert(L.some(([,z])=>p[z.id])&&L.some(([,z])=>!p[z.id])&&said,'and each row is still titled by whether that puzzle was tried');
  }
};
