/* Leaving the app during Analyze (26 Dec 2026): iOS freezes it, the engine's time limit passes meanwhile, and the search
   under way comes back cut short. Its shallow answer must not be kept as the position's eval. */
'use strict';

module.exports=async H=>{
  const {makePage,assert,section}=H;

  section('away: a search cut short while the page was away is asked again (js/analyze.js)');
  const {w}=await makePage();
  const cut=cp=>{ const r=[{uci:'a2a3',cp,mate:null,pv:['a2a3']}]; Object.defineProperty(r,'partial',{value:true}); return r };
  const full=()=>[{uci:'a2a3',cp:0.5,mate:null,pv:['a2a3']}];
  const leave=()=>w.document.dispatchEvent(new w.Event('visibilitychange'));
  const E=w.SharedEngine, real=E.analyse; let asked=[];
  const run=async(id,answer)=>{ asked=[]; E.analyse=async fen=>{ asked.push(fen); return answer(asked.length) };
    try{ return await w.AnalyzeTab.evalsFor({id,site:'pgn',color:'w',moves:['e4','e5']},{games:1,cache:true,mode:'standard'}) } finally{ E.analyse=real } };
  const kept=id=>{ const e=(w.Store.get('pgn-evals')||{})[id]; return e&&(e.e||e) };

  await run('aw1',n=>{ if(n===1){ leave(); return cut(9) } return full() });
  assert(asked.length===3&&asked[0]===asked[1],'the position being searched when you left is searched again ('+asked.length+' searches for 2 moves)');
  assert(JSON.stringify(kept('aw1'))==='[-0.5,0.5]','and its full answer is the one kept: '+JSON.stringify(kept('aw1')));

  await run('aw2',n=>n===1?cut(9):full());
  assert(asked.length===2&&kept('aw2')[0]===-9,'a search that is only slow, with the page in view, keeps what it had, as before');

  const evs=await run('aw3',()=>{ leave(); return cut(1) });
  assert(asked.length===6&&evs.length===2,'leaving again and again asks three times at most, then goes on ('+asked.length+' searches)');

  await run('aw4',n=>{ if(n===1) leave(); return full() });
  assert(asked.length===2,'a search that finished while you were away is not repeated');

  await run('aw5',n=>{ if(n===1){ leave(); w.AnalyzeTab.stop(); return cut(9) } return full() }).catch(()=>null);
  assert(!kept('aw5'),'Stop while away: the game is not kept half done');
  /* Stop on the last position: the game is complete, so it is kept, but never with the cut-short eval */
  { const p=await makePage(), W=p.w, E2=W.SharedEngine; let n=0;
    E2.analyse=async()=>{ n++; if(n===2){ W.document.dispatchEvent(new W.Event('visibilitychange')); W.AnalyzeTab.stop(); return cut(9) } return full() };
    await W.AnalyzeTab.evalsFor({id:'aw6',site:'pgn',color:'w',moves:['e4','e5']},{games:1,cache:true,mode:'standard'});
    const e=(W.Store.get('pgn-evals')||{}).aw6, v=e&&(e.e||e);
    assert(n===3&&v&&v[1]===0.5,'Stop on a game’s last position, while away: its eval is the full one ('+JSON.stringify(v)+')'); }

  /* a drill's own check, and one with no line at all when the app was frozen */
  const F='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  for(const [what,first] of [['cut short',()=>cut(9)],['with no line yet',()=>null]]){
    let n=0; const cache={}; E.analyse=async()=>{ n++; if(n===1){ leave(); return first() } return full() };
    const r=await w.AnalyzeTab.verifyDrill(F,'a2a3','standard',cache); E.analyse=real;
    assert(n===2&&r&&r.best==='a2a3'&&r.drop===0&&Object.keys(cache).length===1,'a drill check '+what+' is asked again, and the full answer kept');
  }
};
