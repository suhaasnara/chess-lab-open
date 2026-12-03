/* The 3 Dec 2026 deep review: each fix with the input that showed the bug. */
'use strict';

module.exports=async H=>{
  const {makePage,sleep,assert,section}=H;

  section('t152: the engine keeps only finished searches, and Restart ends a running one (shared/engine.js)');
  {
    const {w}=await makePage();
    w.URL.createObjectURL=()=>'blob:sf';
    /* a stand-in worker: 'slow' reaches depth 5 and answers only to stop; 'fast' reaches the asked depth */
    let mode='slow', made=0; const killed=[];
    w.Worker=class{ constructor(){ this.id=++made; this.dead=false }
      postMessage(m){ if(this.dead) return; const say=(l,d=1)=>setTimeout(()=>!this.dead&&this.onmessage&&this.onmessage({data:l}),d);
        if(m==='uci') say('uciok');
        else if(/^go /.test(m)){ say('info depth 5 multipv 1 score cp 300 pv e2e4 e7e5');
          if(mode==='fast'){ say('info depth 20 multipv 1 score cp -50 pv d2d4 d7d5',2); say('bestmove d2d4',3) }
          if(mode==='hang'){} }
        else if(m==='stop'&&mode==='slow') say('bestmove e2e4') }
      terminate(){ this.dead=true; killed.push(this.id) } };
    const E=w.EngineKit.create([['Test','sf.js',null,1000]]);
    const F='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const a=await E.analyse(F,20,1,20);
    assert(a&&a[0].uci==='e2e4'&&a.partial===true,'a search the time limit cut short still answers, marked partial');
    mode='fast'; const b=await E.analyse(F,20,1,5000);
    assert(b&&b[0].uci==='d2d4'&&!b.partial,'the same position and depth is searched again, not answered from the cut-short one');
    const c=await E.analyse(F,20,1,5000);
    assert(c===b,'a finished search is still remembered');

    /* Restart while a search runs: it settles at once, and its watchdog never ends the new worker */
    mode='hang'; const t0=Date.now();
    const p=E.analyse(F.replace(' w KQkq',' w Qkq'),20,1,300);
    await sleep(30); const before=killed.length; E.revive();
    const r=await p; const took=Date.now()-t0;
    assert(took<200&&r&&r.partial,'Restart during a search: the search settles at once with what it had ('+took+' ms; it waited for its watchdog, 2.8 s here)');
    await sleep(20); mode='fast';
    const n=killed.length; await sleep(2900);
    assert(killed.length===n&&n===before+1,'the old search’s watchdog never terminates the worker that replaced it');
    const d=await E.analyse(F.replace(' w KQkq',' w Kkq'),20,1,2000);
    assert(d&&d[0].uci==='d2d4'&&E.restarts===0,'and the next search runs on the new worker');
  }

  section('t153: a dragged piece drops only on its own board; ½-½ ends a PGN game (shared/board.js, pgn.js)');
  {
    const {w}=await makePage();
    const r=w.PGN.read('[Event "x"]\n1. e4 e5 2. Nf3 Nc6 ½-½\n\n[Event "y"]\n1. d4 d5 1/2-1/2');
    assert(r.games===2&&r.bad===0,'"½-½" is a result, not an illegal move (it counted 1 bad move)');
    const src=require('fs').readFileSync(require('path').join(__dirname,'../site/shared/board.js'),'utf8');
    assert(/const to=q&&el\.contains\(q\)&&q\.dataset\.sq/.test(src),'the drop square must belong to the board the drag started on');
  }

  section('t154: storage that throws does not stop the page; in the app Store.put still says whether it wrote');
  {
    const th=()=>{ const e=new Error('The operation is insecure.'); e.name='SecurityError'; throw e };
    let ok=true, w;
    try{ ({w}=await makePage({beforeLoad:x=>Object.defineProperty(x,'localStorage',{configurable:true,value:{getItem:th,setItem:th,removeItem:th,key:th,clear:th,get length(){ return th() }}})})) }catch(e){ ok=false }
    assert(ok&&w.Store.put('tactics-progress',{a:1})===false,'blocked storage: the page loads and a write reports false (router.js failed to run: freeCaches threw)');
    const {fakeApp}=require('./native');
    const log=[]; const r=await makePage({beforeLoad:fakeApp(log,{localStorage:{'clo-app':JSON.stringify({welcomed:true,asked:true})}})});
    await sleep(100);
    assert(r.w.Store.put('x-test',1)===true,'in the app Store.put returns true when it wrote (it returned undefined, and Guess the move said there was no room)');
  }

};
