/* 1 Dec 2026 (roadmap #286): empty states that lead somewhere, a level for the first visit, Calculation's score explained. */
'use strict';

module.exports=async H=>{
  const {makePage,sleep,assert,section}=H;
  const seed=o=>w=>{ for(const k in o) w.localStorage.setItem('clo:'+k,JSON.stringify(o[k])) };
  const avg=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;

  section('t143: empty Drills and Blunder check go straight to Analyze my games, the username box focused');
  {
    const {w}=await makePage(), d=w.document;
    w.location.hash='#drills'; await sleep(60);
    const a=d.querySelector('#d-list #d-analyze');
    assert(a&&a.getAttribute('href')==='#analyze?focus=user'&&a.classList.contains('primary'),'Drills with nothing saved: an Analyze my games button');
    assert(d.querySelector('#d-list a[href="#help?drills"]'),'and How drills work');
    w.location.hash='#blundercheck'; await sleep(60);
    const b=d.querySelector('#bc-list #bc-analyze');
    assert(b&&b.getAttribute('href')==='#analyze?focus=user','Blunder check with nothing saved: the same button');
    /* wait for the focus, not a fixed 200 ms (main's CI at 322fe89 overran it) */
    const focused=async()=>{ const t0=Date.now(); while(!(d.activeElement===d.getElementById('a-user')&&d.body.dataset.view==='analyze')&&Date.now()-t0<8000) await sleep(20) };
    w.location.hash='#analyze?focus=user'; await focused();
    assert(d.activeElement===d.getElementById('a-user')&&d.body.dataset.view==='analyze','it opens Analyze my games with the username box focused');
    w.location.hash='#today'; await sleep(60);
    d.getElementById('a-site').value='pgn'; d.getElementById('a-site').dispatchEvent(new w.Event('change'));
    w.location.hash='#analyze?focus=user'; await focused();
    assert(d.getElementById('a-site').value==='lichess'&&d.activeElement===d.getElementById('a-user'),'a PGN file chosen before: back to Lichess, whose box it is');
    w.close();
  }

  section('t144: a first visit picks a level: today\'s puzzles and the starting rating follow it');
  {
    const {w}=await makePage(), d=w.document;
    await sleep(250);
    const row=d.getElementById('welcome-level');
    assert(!d.getElementById('welcome').hidden&&!row.hidden&&row.querySelectorAll('[data-level]').length===3,'the welcome shows three levels');
    assert(row.querySelector('[data-level="1500"]').getAttribute('aria-pressed')==='true','Club player (1500) until one is picked, as before');
    const r0=avg(w.TodayTab.items().filter(x=>x.kind==='puzzle').map(x=>x.obj.rating));
    row.querySelector('[data-level="1800"]').click(); await sleep(150);
    let puz=w.TodayTab.items().filter(x=>x.kind==='puzzle');
    assert(JSON.stringify(w.Store.get('tac-rating'))==='{"r":1800,"n":0}','Strong player: the starting puzzle rating is 1800, nothing rated yet');
    assert(puz.length===5&&avg(puz.map(x=>x.obj.rating))>r0+200&&puz.every(x=>Math.abs(x.obj.rating-1800)<=270),'today\'s five are near 1800 now ('+Math.round(avg(puz.map(x=>x.obj.rating)))+', were '+Math.round(r0)+')');
    assert(row.querySelector('[data-level="1800"]').getAttribute('aria-pressed')==='true'&&/near 1800/.test(d.getElementById('welcome-levelnote').textContent),'the row and its note say so');
    assert(w.TacticsTab.state.cur&&w.TodayTab.items().some(x=>x.id===w.TacticsTab.state.cur.id),'the board has one of the new five');
    row.querySelector('[data-level="1200"]').click(); await sleep(150);
    puz=w.TodayTab.items().filter(x=>x.kind==='puzzle');
    assert(w.Store.get('tac-rating').r===1200&&puz.every(x=>x.obj.rating<1500),'New to chess: 1200, and easier puzzles');
    w.TacticsTab.saveResult(puz[0].id,true); await sleep(30);
    const kept=JSON.stringify(w.Store.get('today').puzzles), rated=w.Store.get('tac-rating');
    assert(rated.n===1,'a puzzle is rated');
    w.TodayTab.setLevel(1800); await sleep(100);
    assert(JSON.stringify(w.Store.get('tac-rating'))===JSON.stringify(rated)&&JSON.stringify(w.Store.get('today').puzzles)===kept,'after that, a level never overwrites the rating earned, nor today\'s plan');
    w.TodayTab.render(); d.getElementById('td-help').click(); await sleep(60);
    assert(d.getElementById('welcome-level').hidden,'and the guide no longer offers it');
    w.close();
  }
  {
    const {w}=await makePage({beforeLoad:seed({'tac-rating':{r:1650,n:12}})});
    await sleep(100);
    assert(w.document.getElementById('welcome-level').hidden,'someone with a puzzle rating never sees the level row');
    w.close();
  }

  section('t145: Calculation\'s lobby explains the score before the first Submit');
  {
    const {w}=await makePage(), d=w.document;
    w.location.hash='#calc'; await w.CalcTab.ensure(); await sleep(60);
    const s=d.getElementById('cc-score');
    assert(s&&s.open&&!d.getElementById('cc-lobby').hidden,'no results yet: How the score works is open in the lobby');
    assert(/100%/.test(s.textContent)&&/50%/.test(s.textContent)&&/Stockfish/.test(s.textContent)&&/best score/.test(s.textContent),'it says what a full line, a part line and a different first move score');
    w.close();
  }
  {
    const {w}=await makePage({beforeLoad:seed({'calc-progress':{x1:{score:1,t:Date.now(),secs:40,tries:1}}})}), d=w.document;
    w.location.hash='#calc'; await w.CalcTab.ensure(); await sleep(60);
    assert(!d.getElementById('cc-score').open,'after a result it starts closed (one tap away)');
    w.close();
  }
};
