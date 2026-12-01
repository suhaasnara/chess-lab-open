/* 1 Dec 2026 (roadmap #400): Today's puzzles from a small slice of the set (data/tactics-today.json), the whole set
   only when the slice can't make the day's plan. Same ids, same progress keys. */
'use strict';
const fs=require('fs'), path=require('path');

module.exports=async H=>{
  const {makePage,sleep,assert,section}=H;
  const DATA=path.join(__dirname,'..','site','data');
  const FULL=JSON.parse(fs.readFileSync(path.join(DATA,'tactics.json'),'utf8'));
  const SL=JSON.parse(fs.readFileSync(path.join(DATA,'tactics-today.json'),'utf8'));
  const slIds=new Set(SL.map(z=>z.id));
  const seed=o=>w=>{ for(const k in o) w.localStorage.setItem('clo:'+k,JSON.stringify(o[k])) };
  let wholeAsked=0;
  const count=url=>{ if(/data\/tactics\.json/.test(url)) wholeAsked++ };

  section('t140: Today\'s slice of the puzzles is the whole set\'s, unchanged (tools/build_tactics_today.py)');
  {
    assert(SL.every(z=>{ const f=FULL[z.n-1]; if(!f||f.id!==z.id) return false; const c={...z}; delete c.n; return JSON.stringify(c)===JSON.stringify(f) }),
      'every slice puzzle is exactly its whole-set copy plus n, its place there ('+SL.length+' puzzles)');
    assert(slIds.size===SL.length,'no puzzle twice');
    const band=z=>Math.floor((z.rating||1500)/100), want={}, got={};
    for(const z of FULL) want[band(z)]=Math.min(30,(want[band(z)]||0)+1);
    for(const z of SL) got[band(z)]=(got[band(z)]||0)+1;
    assert(Object.keys(want).every(b=>got[b]===want[b]),'up to 30 from every 100-point rating band (rebuild it with tools/build_tactics_today.py after changing tactics.json)');
    assert(fs.statSync(path.join(DATA,'tactics-today.json')).size<200000,'under 200 KB before gzip');
  }

  section('t141: a first visit to Today loads only the slice; its five puzzles are numbered as in the whole set');
  {
    wholeAsked=0;
    const {w}=await makePage({fetch:async u=>{ count(u) }});
    await sleep(250);
    assert(w.TacticsTab.slice&&w.TacticsTab.lib.length===SL.length&&wholeAsked===0,'the slice, not the whole set');
    const t=w.Store.get('today'), puz=w.TodayTab.items().filter(x=>x.kind==='puzzle');
    assert(t&&t.puzzles.length===5&&t.puzzles.every(id=>slIds.has(id))&&puz.length===5,'Today\'s plan has five puzzles from it');
    assert(puz.every(x=>x.title==='Puzzle '+(FULL.findIndex(z=>z.id===x.id)+1)),'each titled with its number in the whole set ("'+puz[0].title+'")');
    assert(puz.every(x=>Math.abs(x.obj.rating-1500)<=270),'near the starting rating, 1500');
    const z=puz[0].obj, r0=w.Store.get('tac-rating');
    w.TodayTab.select(puz[0]); await sleep(30);
    assert(w.TacticsTab.state.cur.id===z.id,'the first one is on the board');
    const d=w.TacticsTab.saveResult(z.id,true);
    assert(w.Store.get('tactics-progress')[z.id].ok===true&&typeof d==='number'&&d>0&&!r0,'a solve is stored under the puzzle\'s own id and rated, as before');
    w.location.hash='#tactics'; await w.TacticsTab.ensure(); await sleep(30);
    assert(!w.TacticsTab.slice&&w.TacticsTab.lib.length===FULL.length&&wholeAsked===1,'opening Tactics loads the whole set');
    assert(w.TacticsTab.state.cur===w.TacticsTab.lib.find(x=>x.id===z.id),'the puzzle on the board is now the whole set\'s copy');
    w.location.hash='#today'; await sleep(60);
    assert(wholeAsked===1&&w.TodayTab.items().filter(x=>x.kind==='puzzle').length===5,'back on Today: the same five, nothing fetched again');
    w.close();
  }

  section('t141b: with a drill first on Today, Tactics still has a puzzle on its board from the slice (as with the whole set)');
  {
    const dr={id:'aTEST0001',fen:'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',opp:'X',date:'2026.11.01',played:'Bc4',color:'w',before:0.3,drop:10,site:'lichess'};
    const {w}=await makePage({beforeLoad:seed({adrills:[dr]})});
    await sleep(300);
    const cur=w.TacticsTab.state.cur;
    assert(w.TodayTab.hosted==='drill'&&w.TacticsTab.slice&&cur&&slIds.has(cur.id),'Today hosts the drill; Tactics\' board has a puzzle from the slice');
    await w.TacticsTab.ensure(); await sleep(30);
    assert(w.TacticsTab.state.cur===w.TacticsTab.lib.find(x=>x.id===cur.id),'the whole set keeps that puzzle (its own copy)');
    w.close();
  }

  section('t142: Today loads the whole set when the slice can\'t make the plan');
  {
    const out=FULL.find(z=>!slIds.has(z.id)), DAY=864e5;
    wholeAsked=0;
    { const {w}=await makePage({fetch:async u=>{ count(u) },beforeLoad:seed({'tactics-progress':{[out.id]:{ok:false,t:Date.now()-2*DAY}},'tac-rating':{r:1500,n:1}})});
      await sleep(300);
      const puz=w.TodayTab.items().filter(x=>x.kind==='puzzle');
      assert(!w.TacticsTab.slice&&wholeAsked===1&&puz[0]&&puz[0].id===out.id,'a miss due again that isn\'t in the slice: the whole set, and the miss comes first'); w.close() }
    wholeAsked=0;
    { const d=new Date(), key=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
      const {w}=await makePage({fetch:async u=>{ count(u) },beforeLoad:seed({today:{date:key,drills:[],puzzles:[out.id],endgame:null,opening:'preset-english'}})});
      await sleep(300);
      assert(!w.TacticsTab.slice&&wholeAsked===1&&w.TodayTab.items().some(x=>x.id===out.id),'today\'s plan already has a puzzle from the whole set: the whole set, and it stays in the plan'); w.close() }
    wholeAsked=0;
    { const {w}=await makePage({fetch:async u=>{ count(u) },beforeLoad:seed({'tac-rating':{r:3400,n:40}})});
      await sleep(300);
      assert(!w.TacticsTab.slice&&wholeAsked===1,'fewer than five untried puzzles near your rating in the slice: the whole set'); w.close() }
    wholeAsked=0;
    { const {w}=await makePage({fetch:async u=>{ count(u); if(/tactics-today\.json/.test(u)) return {ok:false,status:404,json:async()=>{throw new Error('404')}} }});
      await sleep(300);
      assert(!w.TacticsTab.slice&&wholeAsked===1&&w.TodayTab.items().filter(x=>x.kind==='puzzle').length===5,'no slice on the server (an older copy): the whole set, as before'); w.close() }
  }
};
