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

  section('t155: a restore writes progress before caches, frees room for it, and leaves out values of the wrong shape');
  {
    const {w}=await makePage();
    w.localStorage.setItem('clo:gtm-own',JSON.stringify([{pad:'y'.repeat(2200000)}]));
    const file={_app:'chess-lab-open',_v:1,_t:'2026-11-16T00:00:00Z','pgn-evals':{g:'x'.repeat(2400000)},'tactics-progress':{a:{ok:true,t:1},pad:'z'.repeat(400000)},ohidden:['h1']};
    const r=w.Store.restore(file);
    assert(r.failed.length===0||!r.failed.includes('tactics-progress'),'tactics-progress is written even when the file’s cache would fill the storage ('+JSON.stringify(r.failed)+')');
    assert(w.Store.get('tactics-progress')&&w.Store.get('tactics-progress').a.ok===true,'… and holds the file’s result');
    const {w:w2}=await makePage(); const errs=[];
    w2.Store.put('ohidden',['keep']);
    w2.addEventListener('error',e=>errs.push(String(e.error&&e.error.message||e.message)));
    const r2=w2.Store.restore({_app:'chess-lab-open',_v:1,adrills:{},ohidden:'x','tactics-progress':'oops',abc:'x','adrill-sets':{},'play-games':{},'tac-rating':1600});
    assert(['adrills','ohidden','tactics-progress','abc','adrill-sets','play-games'].every(k=>r2.skipped.includes(k))&&!r2.skipped.includes('tac-rating')&&r2.n===1,'values of the wrong shape are left out and named; the rest is written');
    assert(w2.Store.get('ohidden')[0]==='keep'&&w2.Store.get('adrills')===null,'what was here for a skipped key is kept');
    for(const v of ['today','progress','drills','blundercheck','analyze']){ w2.location.hash='#'+v; await sleep(150) }
    assert(!errs.length,'and no tab breaks ('+errs.join('; ')+')');
  }

  section('t156: in the app, a watch result is not recorded while "Restore your progress?" is open');
  {
    const {fakeApp}=require('./native');
    const backup=JSON.stringify({_app:'chess-lab-open',_v:1,_t:'2026-11-16T21:42:00.000Z','tactics-progress':{a:{ok:true,t:1}},'watch-applied':['r0']});
    const pending=[{rid:'r1',type:'tactic',id:'zz1',ok:true,at:Date.now()}];
    const log=[]; const {w}=await makePage({beforeLoad:fakeApp(log,{pending,files:{'Think Ahead backup.json':backup},localStorage:{'clo-app':JSON.stringify({welcomed:true,asked:true})}})});
    w.Native.reloadPage=()=>{}; w.TacticsTab.ensure=async()=>{};
    await sleep(200);
    assert(w.document.getElementById('app-sheet'),'the restore question is open');
    await w.Native.watchSync();
    assert(!log.some(x=>x[1]==='ack')&&!(w.Store.get('tactics-progress')||{}).zz1,'the watch result is neither recorded nor acknowledged while it is open (the restore wrote over it, and the watch had dropped it)');
    w.document.querySelector('#app-sheet button[data-a="restore"]').click(); await sleep(50);
    await w.Native.watchSync(); await sleep(20);
    assert((w.Store.get('tactics-progress')||{}).zz1&&w.Store.get('tactics-progress').a&&log.some(x=>x[1]==='ack'&&x[2].rids.includes('r1')),'after Restore it the result is recorded on top of the backup, then acknowledged');
  }

  section('t157: Today keeps the streak for a whole session, and counts yesterday by the calendar');
  {
    const now=Date.now();
    const {w}=await makePage({url:'https://chess-lab-open.test/#today',beforeLoad:x=>{ x.localStorage.setItem('clo:stats-preset-any-white',JSON.stringify({rating:1800,lines:1,n2:1,history:[],last:now})); x.localStorage.setItem('clo-welcome','seen') }});
    assert(!w.Store.get('today-streak'),'an opening line done before the puzzles load is not a whole session (it read 1 of 1 done and saved a 1-day streak)');
    assert(!/Session complete/.test(w.document.getElementById('td-head').textContent),'… and Today doesn’t say Session complete');
    await sleep(900);
    assert(!w.Store.get('today-streak')&&/of 7 done|of [2-9] done/.test(w.document.getElementById('td-head').textContent),'once the plan is whole there is more to do, still no streak');
    /* yesterday by the calendar: 30 min after midnight on the day the clocks went forward is still one day after yesterday */
    const src=require('fs').readFileSync(require('path').join(__dirname,'../site/js/today.js'),'utf8');
    assert(/d\.setDate\(d\.getDate\(\)-1\)/.test(src)&&!/dayKey\(Date\.now\(\)-DAY\)/.test(src),'yesterday is a day back by the date, never 24 hours back');
  }

  section('t158: solving a drill, endgame or blunder check again before it is due keeps its 3/7/21-day step');
  {
    const {w}=await makePage();
    assert(w.nextOkN(null,true)===1&&w.nextOkN({ok:false,okN:0,t:Date.now()},true)===1&&w.nextOkN({ok:true,okN:2,t:Date.now()},false)===0,'new or after a miss: 1; a miss: 0');
    assert(w.nextOkN({ok:true,okN:1,t:Date.now()-1000},true)===1&&w.nextOkN({ok:true,okN:1,t:Date.now()-3*864e5},true)===2&&w.nextOkN({ok:true,okN:3,t:Date.now()-22*864e5},true)===4,'a solve before it is due keeps the step; once due it moves on');
    const fen='r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
    w.Store.put('adrills',[{id:'a12345678',fen,playedUci:'a2a3',best:'f1b5',v:1,opp:'x',date:'2026',color:'w',played:'a3',before:0.3,drop:0.2,site:'lichess'}]);
    const D=w.DrillsTab; const seen=[];
    for(let i=0;i<3;i++){ D.load(w.Store.get('adrills')[0]); await D.userMove('f1','b5'); seen.push((w.Store.get('adrills-progress')||{}).a12345678.okN) }
    assert(seen.join()==='1,1,1','a drill solved three times in a minute stays at "back in 3 days" ('+seen.join()+'; it went 1,2,3: 21 days)');
    const src=f=>require('fs').readFileSync(require('path').join(__dirname,'../site/js/'+f),'utf8');
    assert(/nextOkN\(prev,e\.ok\)/.test(src('endgames.js'))&&/nextOkN\(p\[d\.id\]\|\|null,ok\)/.test(src('blundercheck.js')),'Endgames and Blunder check use the same rule');
  }

  section('t159: Endgames: a Hint or the Solution is a miss at once');
  {
    const {w}=await makePage();
    const E=w.EndgamesTab; for(let i=0;i<50&&!E.data;i++) await sleep(20);
    const z=E.data.positions[0]; E.load(z); await E.ensure();   /* the trees load with the first ending played */
    await E.solution();
    const r=(w.Store.get('endgame-progress')||{})[z.id];
    assert(r&&r.ok===false&&r.okN===0,'the Solution before a move records a miss (nothing was recorded, so it never came back tomorrow)');
    assert(/Counted as a miss/.test(w.document.getElementById('eg-status').textContent),'… and says so');
  }

  section('t160: Analyze: no mark on the move Lichess’s own analysis played (its server analysis judges only other moves)');
  {
    const {w}=await makePage();
    const F=require('./fixtures/accuracy.json'); let extra=0, tot=0, kept=0, judgedN=0;
    for(const c of F.games.filter(c=>c.bestPlayed.length)){
      const judged=new Map(c.lichess.judgments.map(j=>[j[0],j]));
      const analysis=c.evals.slice(1).map((e,i)=>{ const o=typeof e==='object'&&e&&e.mate!=null?{mate:e.mate}:{eval:typeof e==='object'?e.cp:e}; if(judged.has(i)) o.best='a1a2'; return o });
      const evs=analysis.map(a=>a.mate!=null?(a.mate>0?99:-99):a.eval/100);
      const marks=w.gameMarks(evs,analysis,undefined);
      for(const p of c.bestPlayed){ tot++; if(marks[p]) extra++ }
      for(const [p] of judged){ judgedN++; if(marks[p]) kept++ } }
    assert(tot>0&&extra===0,'Lichess’s own best moves get no mark ('+extra+' of '+tot+'; it was 7 of 7)');
    assert(kept===judgedN,'every move Lichess judged still gets its mark ('+kept+' of '+judgedN+')');
    const fileEvals=[{eval:20},{eval:30},{eval:-300}];
    assert(w.gameMarks([0.2,0.3,-3],fileEvals,undefined)[2]==='blun','evals from a PGN file (no judgments) are marked as before');
  }

  section('t161: Analyze: a game that ends in stalemate is analysed');
  {
    const {w}=await makePage({analyse:async fen=>{ const g=new w.Chess(fen); if(!g.moves().length) return []; const m=g.moves({verbose:true})[0]; return [{uci:m.from+m.to,cp:0.2,mate:null,pv:[]}] }});
    const moves='e3 a5 Qh5 Ra6 Qxa5 h5 h4 Rah6 Qxc7 f6 Qxd7+ Kf7 Qxb7 Qd3 Qxb8 Qh7 Qxc8 Kg6 Qe6'.split(' ');
    const game={id:'stale1',moves,color:'w'};
    const r=await w.AnalyzeTab.evalsFor(game,{games:5,cache:false,mode:'standard'});
    assert(r&&r.length===moves.length&&r[r.length-1]===0&&!game.evfail,'the stalemate is a draw (0); the game was dropped as "Stockfish didn’t answer" on every run');
  }

  section('t162: Guess the move: your own game from a position with Black to move');
  {
    const {w}=await makePage({analyse:async()=>[{uci:'a1a2',cp:0,mate:null,pv:[]}]});
    const pgn='[White "A"]\n[Black "B"]\n[Result "0-1"]\n[SetUp "1"]\n[FEN "6k1/5ppp/8/8/8/8/r4PPP/1R4K1 b - - 0 1"]\n\n1... Ra1 2. Rxa1 h6 0-1';
    w.document.getElementById('g-addbox').value=pgn; w.document.getElementById('g-addside').value='black';
    await w.GtmTab.addGames(); await sleep(1500);
    const S=w.GtmTab.state;
    assert(S.game.winner==='b'&&S.ply===0&&S.g.turn()==='b','you play Black’s first move yourself (1...Ra1 was played for you as the opponent’s)');
    assert(/Move 1/.test(w.document.getElementById('g-status').textContent),'… as move 1');
    await w.GtmTab.userMove('a2','a1'); for(let i=0;i<40&&S.ply<2;i++) await sleep(100);
    assert(S.ply===2&&S.g.turn()==='b'&&S.rows.length===1&&S.rows[0].n===1,'White’s 2.Rxa1 is the opponent’s, then it is your move 2...h6 ('+S.ply+')');
    assert(/1…/.test(w.document.getElementById('g-moves').textContent),'the moves read 1… Ra1');
  }

  section('t163: Analyze: Chess.com games are rated games from the normal start, never cut short');
  {
    const {w}=await makePage(); const A=w.AnalyzeTab;
    const res=(status,body)=>({ok:status>=200&&status<300,status,json:async()=>body,text:async()=>JSON.stringify(body),headers:{get:()=>null}});
    const pgn='[Event "x"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Nb8 10. d4 Nbd7 1-0';
    const base={rules:'chess',time_class:'rapid',pgn,white:{username:'someone',rating:1500,result:'win'},black:{username:'other',rating:1500,result:'checkmated'}};
    const games=[{...base,url:'u1',end_time:1764000001,rated:true},{...base,url:'u2',end_time:1764000002,rated:false},
      {...base,url:'u3',end_time:1764000003,rated:true,pgn:'[SetUp "1"]\n[FEN "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBN1 w Qkq - 0 1"]\n\n'+pgn.split('\n\n')[1]},
      {...base,url:'u4',end_time:1764000004,rated:true,pgn:pgn.replace('10. d4 Nbd7','10. d4 Nbd7 11. Qxh7 Kxh7')}];
    w.fetch=async u=>/archives$/.test(u)?res(200,{archives:['https://api.chess.com/pub/player/someone/games/m1']}):res(200,{games});
    const g=await A.fetchChesscom('someone',false);
    assert(g.length===1&&g[0].id==='u1','only the rated game from the normal start, read to its end ('+g.map(x=>x.id).join()+')');
  }

  section('t164: accessibility and the Lichess tab (labels, focus ring, no-JavaScript note, no opener)');
  {
    const {w}=await makePage(); const d=w.document;
    assert(d.getElementById('o-pgnbox').getAttribute('aria-label')&&d.getElementById('g-addbox').getAttribute('aria-label'),'the two PGN boxes have a name (only a placeholder before)');
    assert(/<noscript>[^<]*<p[^>]*>Think Ahead runs in your browser and needs JavaScript/.test(require('fs').readFileSync(require('path').join(__dirname,'../site/index.html'),'utf8')),'without JavaScript the page says why it is empty');
    const css=f=>require('fs').readFileSync(require('path').join(__dirname,'../site/shared/'+f),'utf8');
    assert(!/box-shadow:0 0 0 3px var\(--callout\)/.test(css('shared.css')+css('trainview.css')),'the search and typed-move boxes show focus in the accent colour (the pale ring was nearly invisible)');
    let opened=null; w.open=()=>(opened={opener:w,location:null});
    w.fetch=async()=>({ok:true,status:200,headers:{get:()=>null},url:'https://lichess.org/abc',json:async()=>({}),text:async()=>''});
    try{ await w.Net.review('1. e4 e5 *') }catch(e){}
    assert(opened&&opened.opener===null,'Review on Lichess: the new tab has no window.opener');
  }
  section('t165: Tactics: a wrong move later in the line is a miss, not "Solved ✓ first try" (his call, 3 Dec 2026)');
  {
    const {w}=await makePage({analyse:async()=>[{uci:'e1g1',cp:0.4,mate:null}]});
    w.location.hash='#tactics'; await w.TacticsTab.ensure(); await sleep(30);
    const T=w.TacticsTab, S=T.state;
    const z=T.lib.find(p=>p.pre!==false&&p.moves.length>=4&&!w.Store.get('tactics-progress')?.[p.id]);
    T.load(z); const r0=(w.Store.get('tac-rating')||{}).r;
    const u=z.moves[1]; T.userMove(u.slice(0,2),u.slice(2,4),u[4]); await sleep(520);
    assert(S.step===3&&!S.failedFirst,'the first move is right and the reply is played');
    const exp=z.moves[3], wrong=S.g.moves({verbose:true}).find(m=>m.from+m.to!==exp.slice(0,4)&&(()=>{ const t=new w.Chess(S.g.fen()); t.move(m); return !t.in_checkmate() })());
    T.userMove(wrong.from,wrong.to,wrong.promotion);
    const rec=(w.Store.get('tactics-progress')||{})[z.id];
    assert(S.failedFirst&&rec&&rec.ok===false,'a wrong second move records a miss at once');
    assert((w.Store.get('tac-rating')||{}).r!==undefined&&(w.Store.get('tac-rating')||{}).r<=(r0||1500),'the rating does not go up');
  }

  section('t166: Blind tactics: solving again before it is due keeps the 3/7/21-day step');
  {
    const {w}=await makePage(); const D=864e5, now=Date.now();
    const m=new Map(), st={get:k=>m.get(k),put:(k,v)=>m.set(k,v)}, z={id:'bz1'};
    w.BlindTactics.record(st,z,true,{at:now-D});
    w.BlindTactics.record(st,z,true,{at:now});
    assert(m.get('blind-progress').bz1.okN===1,'a second solve a day later stays at the 3-day step');
    w.BlindTactics.record(st,z,true,{at:now+3*D});
    assert(m.get('blind-progress').bz1.okN===2,'solved once due, it moves on to 7 days');
    w.BlindTactics.record(st,z,false,{at:now+4*D});
    assert(m.get('blind-progress').bz1.okN===0,'a miss resets it');
  }
  section('t167: Openings: a first-stage Hint, or leaving a Rated line after a miss, counts (his call, 3 Dec 2026)');
  {
    const {w}=await makePage(); w.location.hash='#openings'; await sleep(300);
    const $=id=>w.document.getElementById(id), O=w.OpeningsTab, S=O.state;
    w.Settings.set('omode','rated');
    $('o-pgnbox').value='[Event "L"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 *'; $('o-repname').value='Leave rep'; $('o-repside').value='white'; $('o-repsave').click(); await sleep(200);
    const sid=O.SID(); const st0=JSON.parse(JSON.stringify(O.stats(sid)));
    const wait=async()=>{ for(let i=0;i<40&&(S.busy||S.g.turn()!=='w')&&S.phase!=='done';i++) await sleep(50) };
    await O.userMove('d2','d4'); await wait();
    assert(S.misses.length===1&&S.phase==='await','a move outside the file is a miss and the line goes on');
    O.newLine(); await sleep(50);
    const st1=O.stats(sid);
    assert(st1.n2===st0.n2+1&&st1.rating<st0.rating,'Next line after the miss rates the line: the rating goes down ('+st0.rating+' → '+st1.rating+')');
    await O.userMove('e2','e4'); await wait();
    O.newLine(); await sleep(50);
    assert(O.stats(sid).n2===st1.n2,'a clean line left early is not rated');
    $('o-hint').click(); await sleep(150);
    assert(S.hintStage===1&&S.scored.some(x=>x.hint&&x.s===0),'the first Hint (the piece only) already takes the credit for that move');
    await O.userMove('e2','e4'); await wait();
    $('o-training').click(); await sleep(50);
    const st2=O.stats(sid);
    assert(st2.n2===st1.n2+1,'switching to Training after a Hint rates the line first');
    O.endHere(); await sleep(50);
    assert(O.stats(sid).n2===st2.n2,'… once: ending it in Training does not rate it again');
    w.Settings.set('omode','rated');
  }
  section('t168: a backup keeps your settings, and the website asks that the copy saved before it imports');
  {
    const {w}=await makePage();
    w.Settings.set('board','blue'); w.Settings.set('omode','training'); w.Store.put('tactics-progress',{a:{ok:true,t:1}});
    const b=w.Store.exportAll();
    assert(b._settings&&b._settings.board==='blue'&&b._settings.omode==='training','the backup holds the settings you changed');
    const {w:w2}=await makePage(); w2.location.hash='#progress'; await sleep(60);
    const r=w2.Store.restore(b);
    assert(w2.Settings.get('board')==='blue'&&w2.Settings.get('omode')==='training'&&w2.document.body.dataset.board==='blue'&&r.n===Object.keys(b).filter(k=>k[0]!=='_').length+1,'restoring it brings them back, the board at once ('+r.n+')');
    w2.Store.restore({_app:'chess-lab-open',_v:1,'tactics-progress':{}});
    assert(w2.Settings.get('board')==='blue','an older backup without settings leaves them as they are');
    w2.Store.restore({_app:'chess-lab-open',_v:1,_settings:{nosuch:1,board:'green'}});
    assert(w2.Settings.get('board')==='green'&&w2.Settings.get('nosuch')===undefined,'only known settings are taken from a file');
    const qs=[], dl=[]; let ans=[true,false]; w2.confirm=q=>{ qs.push(q); return ans.shift() };
    w2.URL.createObjectURL=()=>'blob:x'; w2.URL.revokeObjectURL=()=>{}; w2.HTMLAnchorElement.prototype.click=function(){ dl.push(this.download) };
    const f=w2.document.getElementById('p-file'), feed=x=>{ Object.defineProperty(f,'files',{configurable:true,value:[{text:async()=>JSON.stringify(x)}]}); f.dispatchEvent(new w2.Event('change')) };
    const before=JSON.stringify(w2.Store.get('tactics-progress'));
    feed({_app:'chess-lab-open',_v:1,'tactics-progress':{z:{ok:false,t:2}}}); await sleep(40);
    assert(/anything the file doesn’t hold stays/.test(qs[0])&&!/replaces it\./.test(qs[0]),'the question says what an import does: it merges, kind by kind');
    assert(dl.length===1&&/Check that it is in your downloads/.test(qs[1])&&JSON.stringify(w2.Store.get('tactics-progress'))===before&&/Nothing was imported/.test(w2.document.getElementById('p-note').textContent),'the copy is downloaded, and Cancel on "is it in your downloads?" imports nothing');
    ans=[true,true]; feed({_app:'chess-lab-open',_v:1,'tactics-progress':{z:{ok:false,t:2}}}); await sleep(40);
    assert(w2.Store.get('tactics-progress').z,'OK on both imports the file');
  }
  section('t169: "Also you?": two of your names who played each other are not both ticked');
  {
    const {w}=await makePage(); await sleep(100); const F=w.PgnFile;
    const G=(a,b)=>`[White "${a}"]\n[Black "${b}"]\n[Result "1-0"]\n\n1. d4 d5 2. Bf4 Nf6 1-0\n\n`;
    const t=G('Jane Q. Doe','A')+G('Jane Q. Doe','E')+G('Jane Q. Doe','F')+G('Jane Q. Doe','H')+G('Jane Doe','B')+G('Jane Doe','C')+G('J. Doe','D')+G('Jane Doe','J. Doe');
    const A=F.aliases(F.parse(t),['Jane Q. Doe']), by=n=>A.find(a=>a.name===n);
    assert(by('Jane Doe')&&!by('Jane Doe').clash&&by('J. Doe')&&by('J. Doe').clash==='Jane Doe','the one with more games keeps its place; the other is marked ('+JSON.stringify(A)+')');
    assert(/played Jane Doe here/.test(by('J. Doe').why)&&!('k' in by('J. Doe')),'… and says why');
    w.Store.del('pgn-not-me'); w.Store.del('pgn-me');
    w.AnalyzeTab.setFile(t,'jane.pgn'); await sleep(50);
    const al=[...w.document.querySelectorAll('#a-pgnnames input[data-alias]')], v=n=>al.find(i=>i.value===n);
    assert(v('Jane Doe')&&v('Jane Doe').checked&&v('J. Doe')&&!v('J. Doe').checked,'on the page only Jane Doe is ticked for you');
  }
  section('t170: the Content-Security-Policy matches the page: the theme script\'s hash, the services it calls, no CDN');
  {
    const fs=require('fs'), path=require('path'), crypto=require('crypto');
    const html=fs.readFileSync(path.join(__dirname,'../site/index.html'),'utf8');
    const csp=(html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)||[])[1]||'';
    const inl=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>"'sha256-"+crypto.createHash('sha256').update(m[1]).digest('base64')+"'");
    assert(csp&&inl.length===1&&inl.every(h=>csp.includes(h)),'every inline script is allowed by its hash (edit the theme script, update the hash)');
    const src=['js','shared'].flatMap(d=>fs.readdirSync(path.join(__dirname,'../site',d)).filter(f=>f.endsWith('.js')).map(f=>fs.readFileSync(path.join(__dirname,'../site',d,f),'utf8'))).join('\n');
    const hosts=[...new Set([...src.matchAll(/(?:fetch|get)\(\s*'(https:\/\/[^/']+)/g)].map(m=>m[1]))];
    assert(hosts.length>=3&&hosts.every(h=>csp.includes(h)),'every service the code fetches is in connect-src ('+hosts.join(' ')+')');
    assert(!/https:\/\/(unpkg|cdnjs)/.test(src+csp)&&/'wasm-unsafe-eval'/.test(csp)&&/worker-src 'self' blob:/.test(csp),'no CDN anywhere; the engine worker and its WebAssembly are allowed');
    assert(/<meta name="referrer" content="strict-origin-when-cross-origin">/.test(html)&&/<title>Think Ahead: a free chess trainer/.test(html),'a referrer policy, and a title that says what the site is');
  }

  section('t171: lighter first load: Today fetches no opening names, demo book or endgame trees; each page loads its own');
  {
    const fs=require('fs'), path=require('path');
    const full=JSON.parse(fs.readFileSync(path.join(__dirname,'../site/data/endgames.json'),'utf8'));
    const idx=JSON.parse(fs.readFileSync(path.join(__dirname,'../site/data/endgames-index.json'),'utf8'));
    const strip=d=>JSON.stringify({...d,positions:d.positions.map(({nodes,...z})=>z)});
    assert(strip(full)===JSON.stringify(idx)&&idx.positions.every(z=>!z.nodes),'data/endgames-index.json is endgames.json without the trees (rebuild both with tools/build_endgames.py)');
    const asked=[];
    const {w}=await makePage({cold:true,fetch:async url=>{ asked.push(url); return null }});
    await sleep(120);
    const got=f=>asked.some(u=>u.includes(f));
    assert(!got('data/openings.json')&&!got('data/demo-book.json')&&got('data/endgames-index.json')&&w.EndgamesTab.data.positions.every(z=>!z.nodes),'a first visit to Today asks for the endgame list only ('+asked.filter(u=>/data\//.test(u)).join(' ')+')');
    assert(w.EndgamesTab.pickToday()&&w.EndgamesTab.byId(w.EndgamesTab.pickToday()).title,'Today still picks its endgame, from the list');
    w.location.hash='#endgames'; await sleep(150);
    const z=w.EndgamesTab.state.cur;
    assert(z&&z.nodes&&w.EndgamesTab.state.phase==='play','opening Endgames loads the trees and the first ending is played from them');
    w.location.hash='#players'; await sleep(80);
    assert(got('data/openings.json')&&got('data/demo-book.json'),'a page that names openings loads the names');
    assert(w.Book.nameOf([new w.Chess().fen(),(()=>{ const g=new w.Chess(); g.move('e4'); g.move('e5'); g.move('Nf3'); g.move('Nc6'); g.move('Bb5'); return g.fen() })()]),'… and names a position once they are in');
  }
};
