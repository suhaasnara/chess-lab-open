/* The app's widget forecast, PGN files opened in the app and Share PGN (28 Nov 2026, roadmap #34; the app side is in
   chess-lab-open-app: the widget, Incoming.swift, WatchBridge.setGlance / incoming / share). */
'use strict';

module.exports=async H=>{
  const {makePage,sleep,assert,section}=H;
  const DAY=864e5;
  /* a fake app: the plugins the page calls, each call logged; WatchBridge with the three new methods */
  function app(log,opts={}){
    const call=(p,f,ret)=>async a=>{ log.push([p,f,a]); return typeof ret==='function'?ret(a):ret };
    let items=opts.items||[];
    return w=>{
      for(const k in opts.seed||{}) w.localStorage.setItem('clo:'+k,JSON.stringify(opts.seed[k]));
      w.localStorage.setItem('clo-app',JSON.stringify({welcomed:true,asked:true}));
      w.Capacitor={isNativePlatform:()=>true,Plugins:{
        LocalNotifications:{checkPermissions:call('LN','check',{display:'granted'}),requestPermissions:call('LN','request',{display:'granted'}),schedule:call('LN','schedule'),cancel:call('LN','cancel'),addListener:()=>{}},
        WatchBridge:{status:call('WB','status',{device:'phone',paired:false,installed:false}),getPending:call('WB','getPending',{results:[]}),ack:call('WB','ack',{}),sendState:call('WB','sendState',{sent:false}),
          setGlance:call('WB','setGlance',{written:true,changed:true}),incoming:call('WB','incoming',()=>{ const r={items}; items=[]; return r }),
          share:call('WB','share',{shared:true}),...(opts.noNew?{}:{saveTo:call('WB','saveTo',{saved:true,folder:'iCloud Drive'}),requestReview:call('WB','requestReview',{})}),addListener:(e,f)=>{ (w.__on=w.__on||{})[e]=f }}}};
      w.__push=x=>{ items=items.concat(x) };
    };
  }
  const calls=(log,p,f)=>log.filter(x=>x[0]===p&&x[1]===f);

  section('t130: Due.from says when a review comes due, as Due.spaced counts it (roadmap #34)');
  { const {w}=await makePage(); const D=w.Due;
    const t=new Date(2026,10,18,15,30).getTime();
    for(const r of [{ok:false,t},{ok:true,okN:1,t},{ok:true,okN:2,t},{ok:true,okN:5,t},{ok:true,t}]){
      const f=D.from(r);
      assert(!D.spaced(r,f-1)&&D.spaced(r,f)&&D.spaced(r,f+40*DAY),`${JSON.stringify(r)}: not due just before ${new Date(f).toString()}, due from then on`) }
    assert(D.from({ok:false,t})===new Date(2026,10,19).getTime(),'a miss: from the next midnight');
    assert(D.from({ok:true,okN:2,t})===t+7*DAY,'a second solve: 7 days later');
    assert(D.from(null)===null,'no record: never'); }

  const now=Date.now();
  const fen='r1bqkb1r/1ppp1ppp/p1n2n2/4p3/B3P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 5';
  const drill=(id,x={})=>Object.assign({id,fen,played:'Ke2',playedUci:'e1e2',best:'e1g1',drop:0.35,date:'2026-11-01',opp:'Opponent1',site:'lichess',url:'https://lichess.org/abc',color:'w'},x);
  const seed={
    'adrills':[drill('d1'),drill('d2'),drill('d3'),drill('p1',{kind:'punish'})],
    'adrills-progress':{d1:{ok:false,t:now-3*DAY},d2:{ok:true,okN:1,t:now-3*DAY+5*3600e3},d3:{ok:true,okN:3,t:now},p1:{ok:false,t:now-5*DAY}},
    'blind-progress':{b1:{ok:false,t:now-2*DAY},b2:{ok:true,okN:2,t:now-7*DAY+2*DAY}},
    'endgame-progress':{e1:{ok:true,okN:1,t:now-DAY}},
  };

  section('t131: the widget\'s forecast: what is due now, then a point at each moment one comes due');
  { const log=[]; const {w}=await makePage({beforeLoad:app(log,{seed})}); const N=w.Native;
    const g=N.glance(now), p=g.points;
    assert(g.v===1&&g.made===now&&p[0].at===now,'a forecast from now: '+JSON.stringify(p[0]));
    assert(p[0].n===2&&p[0].hash==='#drills'&&p[0].lines.join(', ')==='1 drill, 1 Blind tactic','now: 1 drill and 1 Blind tactic due (the punish drill isn’t counted, as in the reminder), a tap opens Drills: '+JSON.stringify(p[0]));
    const at=p.map(x=>x.at);
    assert(at.includes(now+5*3600e3)&&at.includes(now+2*DAY)&&at.includes(now+2*DAY)&&at.includes(now+21*DAY),'points where the drill (in 5 hours), the endgame and the Blind tactic (in 2 days) and the last drill (in 21 days) come due: '+at.map(x=>Math.round((x-now)/36e5)+'h').join(' '));
    const later=p.find(x=>x.at===now+5*3600e3);
    assert(later.n===3&&later.lines[0]==='2 drills','… in 5 hours 2 drills, most first: '+JSON.stringify(later));
    const agree=p.every(x=>N.message(w.Due.count(x.at)).total===x.n&&(x.at===now||N.message(w.Due.count(x.at-1)).total!==x.n));
    assert(agree,'every point says what the reminder\'s counters say at that moment, and something changed there');
    assert(p.every((x,i)=>!i||x.at>p[i-1].at),'… in time order, one point per change');
    await N.plan(); const s=calls(log,'WB','setGlance').pop();
    assert(s&&JSON.parse(s[2].json).points[0].n===2,'each reminder plan (opening and leaving the app) also sends it to the widget'); }

  section('t132: a counter that can\'t say when its items come due is looked at once a day');
  { const log=[]; const {w}=await makePage({beforeLoad:app(log,{seed})});
    w.Due.add('drills',at=>at>now+3*DAY?4:0);      /* no `from`: the forecast falls back to each midnight for 35 days */
    const p=w.Native.glance(now).points, x=p.find(q=>q.lines.some(l=>/4 drills/.test(l)));
    const m=new Date(now); m.setHours(0,0,0,0); m.setDate(m.getDate()+4);
    assert(x&&x.at===m.getTime(),'the 4 drills show from the first midnight after they are due: '+(x&&new Date(x.at))); }

  section('t133: a PGN opened in the app asks where it goes, then that page reads it');
  { const pgn='[Event "Club"]\n[White "Me"]\n[Black "A friend"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0\n\n[Event "Club"]\n[White "A friend"]\n[Black "Me"]\n[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1\n';
    const log=[]; const {w}=await makePage({beforeLoad:app(log,{items:[{kind:'pgn',name:'club games.pgn',text:pgn}]})}); const d=w.document, $=id=>d.getElementById(id);
    await sleep(4500);
    const sh=$('app-sheet');
    assert(sh&&/Open club games\.pgn\?/.test(sh.textContent)&&/2 games/.test(sh.textContent),'a file that started the app waits for the page: "Open club games.pgn? It holds 2 games."');
    const labels=[...sh.querySelectorAll('button')].map(b=>b.textContent);
    assert(labels.join('|')==='Analyze my games|Import as a repertoire|Add to Guess the move|Cancel','… Analyze my games, Import as a repertoire, Add to Guess the move, Cancel: '+labels.join('|'));
    sh.querySelector('button[data-a="t1"]').click(); await sleep(50);
    assert(w.location.hash==='#openings'&&!$('o-importmodal').hidden&&$('o-pgnbox').value===pgn&&$('o-repname').value==='club games','Import as a repertoire: Openings\' import, the PGN in its box and the file\'s name as the repertoire\'s');
    w.__push([{kind:'pgn',name:'club games.pgn',text:pgn}]); await w.__on.incoming(); await sleep(50);
    $('app-sheet').querySelector('button[data-a="t0"]').click(); await sleep(150);
    assert(w.location.hash==='#analyze'&&$('a-site').value==='pgn'&&w.AnalyzeTab.files.length===1&&w.AnalyzeTab.files[0].name==='club games.pgn','Analyze my games: the file is read as "Choose .pgn files" reads it');
    w.__push([{kind:'pgn',name:'one.pgn',text:pgn.split('\n\n[Event')[0]}]); await w.__on.incoming(); await sleep(50);
    assert(/one game/.test($('app-sheet').textContent),'one game is "one game"');
    $('app-sheet').querySelector('button[data-a="t2"]').click(); await sleep(50);
    assert(w.location.hash==='#guess'&&!$('g-addmodal').hidden&&/Qxf7#/.test($('g-addbox').value)&&/Read one\.pgn/.test($('g-adderr').textContent),'Add to Guess the move: its Add your own game, filled in');
    w.__push([{kind:'pgn',name:'x.pgn',text:pgn}]); await w.__on.incoming(); await sleep(50);
    $('app-sheet').querySelector('button[data-a="cancel"]').click(); await sleep(20);
    assert(!$('app-sheet')&&w.location.hash==='#guess','Cancel: nothing happens');
    w.__push([{kind:'pgn-error',name:'photo.pgn'}]); await w.__on.incoming(); await sleep(50);
    assert(/photo\.pgn couldn’t be read as a PGN file/.test($('app-sheet').textContent),'a file that isn’t a PGN says so'); $('app-sheet').querySelector('button').click();
    w.__push([{kind:'open',hash:'#drills'},{kind:'open',hash:'#a/../b'}]); await w.__on.incoming(); await sleep(20);
    assert(w.location.hash==='#drills','the widget\'s link opens the page it names (and nothing but a page name is followed)'); }

  section('t135: the puzzle widget: Today\'s next puzzle goes with the forecast, and a tap opens it (roadmap #479)');
  { const log=[]; const {w}=await makePage({beforeLoad:app(log)});
    await w.TodayTab.loadPuzzles(); await sleep(50);
    const its=w.TodayTab.items().filter(x=>x.kind==='puzzle'), z0=its[0]&&its[0].obj;
    const p=w.Native.glance(Date.now()).puzzle;
    assert(its.length>=3&&p&&p.id===z0.id&&p.fen===z0.fen&&p.pre===z0.moves[0]&&p.title===its[0].title&&p.rating===z0.rating,
      'the glance carries Today\'s first puzzle as stored (id, FEN, the setup move, its title and rating): '+JSON.stringify(p));
    const tp=w.Store.get('tactics-progress')||{}; tp[its[0].id]={ok:true,t:Date.now()}; w.Store.put('tactics-progress',tp);
    assert(w.Native.glance(Date.now()).puzzle.id===its[1].id,'… once it is solved today, the next one');
    await w.Native.plan(); const s=calls(log,'WB','setGlance').pop();
    assert(s&&JSON.parse(s[2].json).puzzle.id===its[1].id,'… and the app gets it with the forecast');
    w.__push([{kind:'puzzle',id:its[2].id}]); await w.__on.incoming(); await sleep(120);
    assert(w.location.hash==='#tactics'&&w.TacticsTab.state.cur&&w.TacticsTab.state.cur.id===its[2].id,'a tap on the widget opens that puzzle in Tactics');
    w.location.hash='#drills'; await sleep(20);
    w.__push([{kind:'puzzle',id:'../x'},{kind:'puzzle'}]); await w.__on.incoming(); await sleep(50);
    assert(w.location.hash==='#drills','… an id that isn\'t a plain id is ignored');
    const all=w.Store.get('tactics-progress')||{}; for(const it of its) all[it.id]={ok:true,t:Date.now()}; w.Store.put('tactics-progress',all);
    assert(!('puzzle' in w.Native.glance(Date.now())),'all of today\'s puzzles solved: no puzzle (the widget says none is waiting)'); }

  section('t134: Share PGN after a game of Play, in the app only');
  { const {w}=await makePage(); const $=id=>w.document.getElementById(id);
    w.SharedEngine.play=async()=>'e7e5';
    w.PlayTab.newGame(); await sleep(20); w.PlayTab.userMove('e2','e4'); await sleep(50); w.PlayTab.resign(); w.PlayTab.resign(); await sleep(20);
    assert(w.PlayTab.state.over&&!$('pl-review').hidden&&$('pl-share').hidden&&w.Native.canShare()===false,'on the website: Review on Lichess, no Share PGN (a browser has its own ways)');
    const log=[]; const {w:a}=await makePage({beforeLoad:app(log)}); const $a=id=>a.document.getElementById(id);
    a.SharedEngine.play=async()=>'e7e5';
    a.PlayTab.newGame(); await sleep(20);
    assert($a('pl-share').hidden,'in the app, not while the game is on');
    a.PlayTab.userMove('e2','e4'); await sleep(50); a.PlayTab.resign(); a.PlayTab.resign(); await sleep(20);
    assert(!$a('pl-share').hidden,'… and once it is over, beside Review on Lichess');
    $a('pl-share').click(); await sleep(20);
    const s=calls(log,'WB','share').pop();
    assert(s&&/^think-ahead-game-\d{4}-\d\d-\d\d\.pgn$/.test(s[2].name)&&/\[Event "Think Ahead: Play"\]/.test(s[2].text)&&/1\. e4 e5 0-1/.test(s[2].text),'the share sheet gets the game as think-ahead-game-<day>.pgn: '+(s&&s[2].name)); }

  section('t172: Back up now, then a copy where you choose (iOS\'s Save to sheet: iCloud Drive; roadmap #199)');
  { const log=[]; const {w}=await makePage({beforeLoad:app(log,{seed:{'tactics-progress':{a1:{ok:true,t:Date.now()}}}})}); await sleep(80);
    assert(!w.Native.app||typeof w.Native.backupNow==='function','backupNow is there');
    await w.Native.backupNow(); const s=calls(log,'WB','saveTo').pop();
    assert(s&&s[2].name==='Think Ahead backup.json'&&JSON.parse(s[2].text)['tactics-progress'],'the Save to sheet gets the backup by its usual name, with the progress in it');
    const log2=[]; const {w:w2}=await makePage({beforeLoad:app(log2)}); await sleep(80);
    await w2.Native.backupNow();
    assert(!calls(log2,'WB','saveTo').length,'no progress yet: nothing to save, no sheet');
    const log3=[]; const {w:w3}=await makePage({beforeLoad:app(log3,{noNew:true,seed:{'tactics-progress':{a1:{ok:true,t:Date.now()}}}})}); await sleep(80);
    await w3.Native.backupNow();
    assert(!calls(log3,'WB','saveTo').length,'an older app without saveTo: just the usual backup'); }

  section('t173: an App Store rating is asked for after the 5th day whose Today session got done (roadmap #481)');
  { const log=[]; const {w}=await makePage({beforeLoad:app(log)}); await sleep(80);
    const real=w.Date.now.bind(w.Date); let shift=0; w.Date.now=()=>real()+shift;
    const day=n=>{ shift=n*DAY };
    const asked=[];
    for(let n=0;n<5;n++){ day(n); asked.push(w.Native.sessionDone()); asked.push(w.Native.sessionDone()) }
    assert(JSON.stringify(asked)==='[false,false,false,false,false,false,false,false,true,false]','one count a day; asked on the 5th day, once: '+JSON.stringify(asked));
    await sleep(1700);
    assert(calls(log,'WB','requestReview').length===1,'… a moment later, iOS is asked to show the prompt');
    day(60); const a60=w.Native.sessionDone(); day(130); const a130=w.Native.sessionDone();
    assert(a60===false&&a130===true,'not again within 120 days; again after');
    const {w:w2}=await makePage(); 
    assert(w2.Native.sessionDone()===false,'on the website: never');
    const log3=[]; const {w:w3}=await makePage({beforeLoad:app(log3,{noNew:true})}); await sleep(80);
    for(let n=0;n<6;n++){ const r=w3.Date.now; w3.Date.now=()=>r.call(w3.Date)+n*DAY; w3.Native.sessionDone(); w3.Date.now=r }
    assert(!calls(log3,'WB','requestReview').length,'an older app without requestReview: never'); }
};
