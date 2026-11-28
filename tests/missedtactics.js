/* 28 Nov 2026 (roadmap #402): a missed puzzle comes back the next day, before new ones (the watch's rule, app #53). */
'use strict';

module.exports=async H=>{
  const {makePage,sleep,assert,section}=H;

  section('t114: a missed puzzle comes back the next day, first in Tactics and Today, not rated again (roadmap #402)');
  {
    const {w}=await makePage({analyse:async()=>[{uci:'e1g1',cp:0.4,mate:null}]});
    w.location.hash='#tactics'; await w.TacticsTab.ensure(); await sleep(30);
    const T=w.TacticsTab, TS=T.state, L=T.lib, DAY=864e5;
    const a=L[0], b=L[1], c=L[2];
    T.saveResult(a.id,false,Date.now()-2*DAY);   /* missed two days ago */
    T.saveResult(b.id,false,Date.now()-DAY);     /* missed yesterday */
    T.saveResult(c.id,false,Date.now());         /* missed today: not due yet */
    const due=T.missedDue().map(z=>z.id);
    assert(due.length===2&&due[0]===a.id&&due[1]===b.id,'misses from before today are due, oldest first; today\'s is not');
    assert(/2 to try again/.test(w.document.getElementById('t-rate').textContent),'the header counts them: "2 to try again"');
    TS.cur=null; T.next(); await sleep(10);
    assert(TS.cur.id===a.id,'Next opens the oldest miss first (the Unsolved filter would hide it)');
    assert(/try it again/.test(w.document.getElementById('t-status-box').textContent),'its status says it is a retry, not rated');
    const r0=w.Store.get('tac-rating');
    const d=T.saveResult(a.id,true);
    assert(d===null&&JSON.stringify(w.Store.get('tac-rating'))===JSON.stringify(r0),'the retry isn\'t rated');
    T.next(); await sleep(10);
    assert(TS.cur.id===b.id,'solved, it is cleared; Next goes to the other miss');
    TS.status='Solved'; TS.band='all'; T.next(); await sleep(10);
    assert(TS.cur.id===a.id,'with Solved chosen, Next stays in the solved list (misses are not pushed first)');
    TS.status='Unsolved'; TS.band=null;
    /* Today: up to two misses due again open the five puzzles */
    w.Store.put('today',null); w.location.hash='#today'; await sleep(60);
    const t=w.Store.get('today');
    assert(t&&t.puzzles.length===5&&t.puzzles[0]===b.id&&!t.puzzles.includes(c.id),'Today\'s five puzzles start with the miss due again');
  }
};
