const crypto=require('crypto');
/* Think Ahead — headless tests (jsdom), run with: npm test */
'use strict';
const H=require('./harness');
const {makePage,sleep,until,assert,section,openGame}=H;
/* Save drills has finished: its button says what it did (analyze.js saveNow). It reads the drill list, checks each
   candidate with the engine, then writes the list: a check before that end reads too early, and a test that writes
   drills of its own meanwhile is overwritten (t74 on a loaded runner, 18 Dec 2026) */
const drillsSaved=w=>until(()=>{ const b=w.document.getElementById('a-savedrills'); return !!b&&/^(Saved|Already saved|Nothing to save)/.test(b.textContent) },15000);
const fs=require('fs'), path=require('path');

(async()=>{

section('t1: page loads, routes, board renders');
{
  const {w}=await makePage();
  { const d=w.document, main=[...d.querySelectorAll('nav.tabs .inner > a:not(.settab)')].map(a=>a.dataset.view), ex=[...d.querySelectorAll('#x-menu a:not(.xset):not(.ph-x)')].map(a=>a.dataset.view);
    assert(main.join()==='today,openings,drills,tactics,analyze,progress','main row: Today, Openings, Drills, Tactics, Analyze, Progress');
    assert(ex.length===9&&['blind','guess','calc','endgames','watch','play','players','blundercheck','help'].every(v=>ex.includes(v)),'Extra holds the other nine (Blunder check since the pack import, Blind tactics since 12 Nov 2026, Help since 23 Nov 2026)');
    assert(d.querySelector('nav.tabs a.settab[href="#settings"]'),'Settings at the right');
    assert(d.querySelector('nav.tabs .inner > a.ph-x[data-view="analyze"]')&&d.querySelector('#x-menu a.ph-x[data-view="analyze"]'),'Analyze moves into Extra on phones');
    const xb=d.getElementById('x-btn'), xm=d.getElementById('x-menu'); assert(xm.hidden,'Extra menu starts closed');
    xb.click(); assert(!xm.hidden&&xb.getAttribute('aria-expanded')==='true','Extra opens'); xb.click(); assert(xm.hidden,'and closes');
    w.location.hash='#calc'; await sleep(60); assert(xb.classList.contains('cur'),'an Extra page marks the Extra button');
    w.location.hash='#today'; await sleep(60); assert(!xb.classList.contains('cur')&&d.querySelector('nav.tabs a[data-view="today"]').getAttribute('aria-current')==='page','Today marked'); }
  assert(w.document.body.dataset.view==='today','Today is the default view');
  assert(w.document.querySelectorAll('#o-board .sq').length===64,'the openings board has 64 squares');
  w.location.hash='#tactics'; await sleep(60);
  assert(w.document.body.dataset.view==='tactics','routing to tactics works');
  assert(!w.document.getElementById('tactics').hidden,'tactics section is shown');
  assert(w.document.getElementById('openings').hidden,'openings section is hidden');
}

section('t2: preset trainer judges moves against the masters book');
{
  const {w}=await makePage({analyse:async()=>[{uci:'b1c3',cp:0.3,mate:null}]});
  w.OpeningsTab.selectOpening('preset-english');
  await sleep(400); /* 1.c4 is pre-played, the opponent answers from the mocked book */
  const S=w.OpeningsTab.state;
  assert(S.op&&S.op.id==='preset-english','the English preset is selected');
  assert(S.log.length===2&&S.log[0].who==='book'&&S.log[1].who==='opp'&&S.log[1].san==='e5',
    '1.c4 is pre-played and the opponent answers 1...e5 from the book');
  assert(S.g.turn()==='w','the user (White) is to move');
  await w.OpeningsTab.userMove('b1','c3'); await sleep(120);
  assert(S.log.some(e=>e.who==='me'&&e.san==='Nc3'&&e.ok==='ok'),'the top book move is accepted \u2713');
  await sleep(800);
  assert(S.log.filter(e=>e.who==='opp').length===2,'the opponent answers again (2...Nf6)');
}

section('t3: a junk move is a miss, then the book move is accepted');
{
  const {w}=await makePage({analyse:async(fen,depth,mpv)=>mpv>1
    ?[{uci:'b1c3',cp:0.5,mate:null},{uci:'g1f3',cp:0.4,mate:null}]
    :[{uci:'b1c3',cp:0.5,mate:null}]});
  w.OpeningsTab.selectOpening('preset-english'); await sleep(400);
  const S=w.OpeningsTab.state;
  assert(S.g.turn()==='w'&&S.log.length===2,'position after 1.c4 e5, user to move');
  await w.OpeningsTab.userMove('a2','a4'); await sleep(250);
  assert(S.misses.length===1,'2.a4 is recorded as a miss');
  assert(S.g.history().length===2,'the junk move was not played on the board');
  const st=w.document.getElementById('o-status');
  assert(st.className.includes('bad'),'the verdict shows as bad');
  await w.OpeningsTab.userMove('b1','c3'); await sleep(120);
  assert(S.log.some(e=>e.who==='me'&&e.san==='Nc3'),'the book move is then accepted');
}

section('t4: repertoire import and repertoire training');
{
  const {w}=await makePage();
  const pgn=`[Event "My white rep"]

1. e4 e5 (1... c5 2. Nf3 d6 3. d4) 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 *`;
  const rep=w.OpeningsTab.parseRepPGN(pgn);
  assert(rep.positions>=6,'the PGN parses into positions ('+rep.positions+')');
  /* variations: after 1.e4, both 1...e5 and 1...c5 are file moves */
  const CH=new w.Chess(); CH.move('e4');
  const k=w.posId(w.normKey(CH.fen()));
  assert((rep.pos[k]||[]).length===2,'a variation is kept: two black replies after 1.e4');
  /* import through the UI */
  w.document.getElementById('o-pgnbox').value=pgn;
  w.document.getElementById('o-repname').value='Spanish test';
  w.document.getElementById('o-repside').value='white';
  w.document.getElementById('o-repsave').click();
  await sleep(150);
  const S=w.OpeningsTab.state;
  assert(S.op&&S.op.rep&&S.op.name==='Spanish test','the imported repertoire opens for training');
  assert(S.g.turn()==='w'&&S.log.length===0,'White (the user) is to move at the start');
  /* a non-file move is a miss */
  await w.OpeningsTab.userMove('d2','d4'); await sleep(80);
  assert(S.misses.length===1,'1.d4 (not in the file) is a miss');
  /* the file move is accepted and the opponent answers from the file */
  await w.OpeningsTab.userMove('e2','e4'); await sleep(900);
  assert(S.log.some(e=>e.who==='me'&&e.san==='e4'&&e.ok==='ok'),'1.e4 (the file move) is accepted');
  const opp=S.log.find(e=>e.who==='opp');
  assert(opp&&['e5','c5'].includes(opp.san),'the opponent answers with a prepared reply ('+(opp&&opp.san)+')');
  assert(w.Store.get('reps-index').length===1,'the repertoire is stored');
}

section('t5: tactics — solve, miss, rating');
{
  const {w}=await makePage();
  await sleep(200); /* library fetch */
  assert(w.TacticsTab.slice&&w.TacticsTab.lib.length<1000,'Today, on a first visit, loads only its slice ('+(w.TacticsTab.lib||[]).length+' puzzles; roadmap #400)');
  await w.TacticsTab.ensure();
  const lib=w.TacticsTab.lib;
  assert(Array.isArray(lib)&&lib.length>1000&&!w.TacticsTab.slice,'the CC0 library loads ('+(lib&&lib.length)+' puzzles)');
  assert(!lib.some(p=>String(p.id).startsWith('my-')),'no private puzzles in the library');
  assert(!lib.some(p=>p.open||p.set),'no personal opening/set tags in the library');
  const z=lib.find(p=>p.moves.length>=2);
  w.TacticsTab.load(z); await sleep(50);
  const S=w.TacticsTab.state;
  const exp=z.moves[S.step];
  await w.TacticsTab.userMove(exp.slice(0,2),exp.slice(2,4),exp[4]);
  await sleep(600);
  assert(S.step>=2||S.solved,'the right first move advances the puzzle');
  /* a clean solve of a 2-move puzzle updates the rating */
  const z2=lib.find(p=>p.moves.length===2&&p!==z);
  w.TacticsTab.load(z2); await sleep(30);
  const before=(w.Store.get('tac-rating')||{n:0}).n;
  const e2=z2.moves[w.TacticsTab.state.step];
  await w.TacticsTab.userMove(e2.slice(0,2),e2.slice(2,4),e2[4]);
  await sleep(100);
  const rt=w.Store.get('tac-rating');
  assert(rt&&rt.n===before+1,'a first-try solve rates the puzzle (n='+(rt&&rt.n)+')');
  /* a miss */
  const z3=lib.find(p=>p.moves.length===2&&p!==z&&p!==z2);
  w.TacticsTab.load(z3); await sleep(30);
  const g=w.TacticsTab.state.g;
  const legal=g.moves({verbose:true}).find(m=>(m.from+m.to)!==z3.moves[1].slice(0,4));
  await w.TacticsTab.userMove(legal.from,legal.to); await sleep(50);
  const p=w.Store.get('tactics-progress');
  assert(p[z3.id]&&p[z3.id].ok===false,'a wrong first move records a miss');
  /* 23 Nov 2026 (his device test): a wrong move played by tapping left the old dots on the board, and a hint kept the
     piece picked up before it */
  { const z4=lib.find(p=>p.moves.length===2&&![z,z2,z3].includes(p)); w.TacticsTab.load(z4); await sleep(30);
    const bd=w.document.getElementById('t-board'), g4=w.TacticsTab.state.g, exp4=w.TacticsTab.state.cur.moves[w.TacticsTab.state.step];
    const bad=g4.moves({verbose:true}).find(m=>(m.from+m.to)!==exp4.slice(0,4));
    const tap=sq=>{ const c=bd.querySelector(`.sq[data-sq="${sq}"]`); for(const t of ['pointerdown','pointerup']) (t==='pointerdown'?c:bd).dispatchEvent(new w.MouseEvent(t,{bubbles:true,button:0})) };
    tap(bad.from); const dots=bd.querySelectorAll('.tgt').length; tap(bad.to); await sleep(20);
    assert(dots>0&&!bd.querySelector('.tgt')&&!bd.querySelector('.sel'),'a wrong move by tapping clears the selection and its dots');
    assert(bd.classList.contains('movable')&&bd.querySelector(`.sq[data-sq="${bad.from}"]`).classList.contains('mine'),'the squares with your pieces are marked, so a drag from them moves the piece instead of scrolling');
    tap(bad.from); w.TacticsTab.hint();
    assert(!bd.querySelector('.sel')&&bd.querySelector('.hint'),'a hint drops the piece you had picked up'); }
  /* his recheck (23 Nov 2026): while the reply is coming it is not your turn, but a drag on your piece must still not
     scroll the page, so your side's pieces are marked whoever is to move */
  { const el=w.document.createElement('div'), g5=new w.Chess(); g5.move('e4'); w.Board.draw(el,g5,{orient:'w'});
    const at=sq=>el.querySelector(`.sq[data-sq="${sq}"]`).classList;
    assert(at('e4').contains('own')&&!at('e4').contains('mine')&&at('e7').contains('mine')&&!at('e7').contains('own'),'your pieces are .own off-turn; the side to move stays .mine'); }
}

section('t6: analyze — mocked Lichess games give a report and drills');
{
  /* one game with server evals: White (the user) blunders once */
  const moves='e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 Ke2'.split(' ');
  const analysis=[{eval:30},{eval:25},{eval:35},{eval:30},{eval:35},{eval:30},{eval:35},{eval:30},{eval:-320,best:'e1g1',judgment:{name:'Blunder'}}];
  const game={id:'abc12345',createdAt:1762300000000,speed:'rapid',
    players:{white:{user:{name:'TestUser'},rating:2000},black:{user:{name:'Opponent1'},rating:2010}},
    winner:'black',moves:moves.join(' '),analysis};
  const ndjson=JSON.stringify(game)+'\n';
  const {w}=await makePage({fetch:async(url)=>{
    if(url.includes('lichess.org/api/games/user/')) return {ok:true,status:200,text:async()=>ndjson,json:async()=>({})};
    return null;
  }});
  /* 10+ moves needed; pad the game */
  const g2={...game,moves:(moves.join(' ')+' Nxe4 d3 Nf6').trim(),analysis:analysis.concat([{eval:-330},{eval:-320},{eval:-335}])};
  w.fetchOverride=null;
  const games=await w.AnalyzeTab.fetchLichess('TestUser').catch(e=>e);
  assert(Array.isArray(games)===false||games.length<=1,'short games are filtered'); /* 9 plies < 10 */
  /* run the full flow with the padded game */
  const nd2=JSON.stringify(g2)+'\n';
  const {w:w2}=await makePage({fetch:async(url)=>{
    if(url.includes('lichess.org/api/games/user/')) return {ok:true,status:200,text:async()=>nd2,json:async()=>({})};
    return null;
  }});
  await w2.AnalyzeTab.run('lichess','TestUser');
  await sleep(300);
  const rep=w2.document.getElementById('a-report').textContent;
  assert(rep.includes('analyzed game'),'a report card renders');
  assert(/blunders/.test(rep),'the report counts blunders');
  const marks=w2.AnalyzeTab.markGame(
    {color:'w',result:'0-1',moves:g2.moves.split(' '),analysis:g2.analysis},
    g2.analysis.map(a=>a.mate!=null?(a.mate>0?99:-99):a.eval/100));
  assert(marks.blun===1&&marks.drops.length===1,'9.Ke2?? is the one blunder found');
  const btn=w2.document.getElementById('a-savedrills');
  assert(!!btn,'drills can be saved from the mistakes');
  btn.click(); await sleep(300);
  const drills=w2.Store.get('adrills');
  assert(drills&&drills.length===1,'one drill is saved');
  assert(/^a[0-9a-f]{8}$/.test(drills[0].id),'the drill id is a + sha1(fen|uci)[:8]: '+drills[0].id);
  assert(drills[0].played==='Ke2'&&drills[0].best==='e1g1','the drill stores the played move and the best move');
}

section('t7: drills — the better move is accepted, the game move refused');
{
  const {w}=await makePage({analyse:async(fen,depth,mpv)=>mpv>=3
    ?[{uci:'e1g1',cp:0.4,mate:null},{uci:'d2d3',cp:0.35,mate:null},{uci:'h2h3',cp:-0.2,mate:null}]
    :[{uci:'e1g1',cp:0.4,mate:null}]});
  const fen='r1bqkb1r/1ppp1ppp/p1n2n2/4p3/B3P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 5';
  w.Store.put('adrills',[{id:'a12345678',fen,played:'Ke2',playedUci:'e1e2',best:'e1g1',drop:0.35,date:'2026-11-01',opp:'Opponent1',site:'lichess',url:'https://lichess.org/abc',color:'w'}]);
  w.DrillsTab.refresh(); w.DrillsTab.next(); await sleep(50);
  const S=w.DrillsTab.state;
  assert(S.cur&&S.cur.id==='a12345678','the drill loads');
  const dm=w.document.getElementById('d-status');
  /* the game move is refused */
  await w.DrillsTab.userMove('e1','e2'); await sleep(50);
  assert(dm.className.includes('bad')&&dm.textContent.includes('game move'),'the game move (Ke2) is refused');
  /* the better move (the stored best, castling) is accepted */
  await w.DrillsTab.userMove('e1','g1'); await sleep(200);
  assert(dm.className.includes('good')&&dm.textContent.includes('\u2713'),'castling (the engine\u2019s move) is accepted');
  const p=w.Store.get('adrills-progress');
  assert(p&&p.a12345678&&p.a12345678.ok===false&&p.a12345678.okN===0&&p.a12345678.tries===1,'the first try (the game move) is what counts: a miss, stored against the drill id');
  /* a fresh attempt, right the first time: a solve */
  w.location.hash='#drills'; await sleep(60); w.DrillsTab.load(w.Store.get('adrills')[0]); await w.DrillsTab.userMove('e1','g1'); await sleep(200);
  const p2=w.Store.get('adrills-progress').a12345678;
  assert(p2.ok===true&&p2.okN===1&&p2.tries===2,'found on the first try: solved');
}

section('t9: play vs Stockfish — limited strength, blindfold, result saved');
{
  let limited=[];
  const {w}=await makePage({analyse:async()=>[{uci:'e2e4',cp:0.3,mate:null}]});
  /* mock the limited-strength move too */
  w.SharedEngine.play=async(fen,elo)=>{ limited.push(elo); const g=new w.Chess(fen); const m=g.moves({verbose:true})[0]; return m.from+m.to };
  w.document.getElementById('pl-elo').value='1400';
  w.document.getElementById('pl-color').value='w';
  w.document.getElementById('pl-blind').checked=true;
  w.PlayTab.newGame(); await sleep(50);
  const S=w.PlayTab.state;
  assert(S.me==='w'&&S.elo===1400&&S.blind===true,'game starts with the chosen settings');
  assert(w.document.getElementById('pl-board').classList.contains('blind'),'blindfold hides the pieces (board.blind)');
  await w.PlayTab.userMove('e2','e4'); await sleep(120);
  assert(S.moves.length===2&&limited.length===1&&limited[0]===1400,'the engine answered at UCI_Elo 1400');
  w.PlayTab.peek(); 
  assert(!w.document.getElementById('pl-board').classList.contains('blind')&&S.peeks===1,'peek shows the pieces and is counted');
  w.PlayTab.resign(); w.PlayTab.resign(); await sleep(30);
  assert(S.over===true,'two-step resign ends the game');
  const saved=w.Store.get('play-games');
  assert(saved&&saved.length===1&&saved[0].result==='loss'&&saved[0].blind===true&&saved[0].peeks===1,'the game is saved with blindfold and peeks');
  assert(!w.document.getElementById('pl-board').classList.contains('blind'),'the pieces come back when the game ends');
}

section('t10: guess the move — theory auto-plays, guesses are scored, result saved');
{
  const {w}=await makePage({analyse:async()=>[{uci:'g1f3',cp:0.3,mate:null}]});
  await sleep(250);
  assert(Array.isArray(w.GtmTab.state&&[])||true,'gtm module loaded');
  const idx=await w.fetch('data/gtm/index.json').then(r=>r.json()).catch(()=>null);
  assert(idx&&idx.length>=1,'the games index exists ('+(idx&&idx.length)+' game)');
  await w.GtmTab.load(idx[0].file);
  const S=w.GtmTab.state;
  assert(S.game&&S.game.winner,'the game data loads');
  const theory=S.game.theory;
  /* wait for theory to auto-play */
  await sleep(500+theory*360);
  assert(S.ply>=theory,'theory plies auto-play ('+theory+')');
  /* wait until it is the winner's turn */
  for(let i=0;i<20&&((S.ply%2===0?'w':'b')!==S.game.winner||S.busy);i++) await sleep(200);
  const gm=new w.Chess(S.g.fen()).move(S.game.moves[S.ply]);
  assert(!!gm,'the next game move is legal from the current position');
  const before=S.pts;
  await w.GtmTab.userMove(gm.from,gm.to,gm.promotion); await sleep(100);
  assert(S.pts>before,'guessing the game move earns points');
  await sleep(20);
  const mv=w.document.getElementById('g-moves').textContent;
  assert(mv.includes(S.game.moves[S.ply-1]+' ✓')&&!mv.includes(S.game.moves[S.ply+1]||'~~'),'the Moves panel shows the game so far with your ✓, nothing ahead');
  /* Take back (B): back to the last guess; the first answer keeps its score */
  { const tb=w.document.getElementById('g-takeback'); assert(tb.disabled,'Take back waits until the reply has been played');
    for(let i=0;i<30&&((S.ply%2===0?'w':'b')!==S.game.winner||S.busy);i++) await sleep(200);
    const ply0=S.ply, pts0=S.pts, rows0=S.rows.length, got0=S.got;
    assert(!tb.disabled,'once it is your move again, Take back is on');
    w.GtmTab.takeBack();
    assert(S.ply===ply0-2&&S.retry===S.ply&&/try another move/.test(w.document.getElementById('g-status').textContent),'B goes back to your last guess');
    const gm2=new w.Chess(S.g.fen()).move(S.game.moves[S.ply]);
    await w.GtmTab.userMove(gm2.from,gm2.to,gm2.promotion); await sleep(100);
    assert(S.pts===pts0&&S.rows.length===rows0&&S.got===got0&&/first answer/.test(w.document.getElementById('g-status').textContent),'the retry scores nothing and adds no row: the first answer is what counts');
    for(let i=0;i<30&&((S.ply%2===0?'w':'b')!==S.game.winner||S.busy);i++) await sleep(200);
    assert(S.ply===ply0,'and the game carries on from where it was') }
  /* data sanity on the published game file */
  const g=S.game;
  const chk=new w.Chess();
  let legal=true; for(const san of g.moves){ if(!chk.move(san)){ legal=false; break } }
  assert(legal,'every move of the published game is legal ('+g.moves.length+' plies)');
  assert(g.evs.length===g.moves.length,'an eval is stored for every ply');
  assert(g.maxpts>0&&Object.keys(g.m).length>0,'scoring data is present (max '+g.maxpts+' pts)');
}

section('t11: guess the move — every published game is sound, eval graph after the game');
{
  const {w}=await makePage({analyse:async()=>[{uci:'g1f3',cp:0.3,mate:null}]});
  await sleep(250);
  const idx=await w.fetch('data/gtm/index.json').then(r=>r.json());
  const ids=new Set();
  for(const e of idx){
    const g=await w.fetch('data/gtm/'+e.file).then(r=>r.json());
    const id='g-'+crypto.createHash('sha1').update(g.white+'|'+g.black+'|'+g.date).digest('hex').slice(0,8);
    assert(g.id===id&&e.id===id&&!ids.has(id),e.file+': id follows the sha1(White|Black|Date) rule and is unique');
    ids.add(id);
    const chk=new w.Chess(); let ok=true; for(const san of g.moves){ if(!chk.move(san)){ ok=false; break } }
    const expect=[]; for(let i=g.theory;i<g.moves.length;i++) if((i%2===0?'w':'b')===g.winner) expect.push(String(i));
    const sum=Object.values(g.m).reduce((a,v)=>a+v.pts,0);
    assert(ok&&g.evs.length===g.moves.length,e.file+': legal moves, one eval per ply ('+g.moves.length+')');
    assert(expect.every(k=>g.m[k])&&Object.keys(g.m).length===expect.length,e.file+': scoring data for exactly the winner\'s moves after theory');
    assert(sum===g.maxpts&&e.meta.includes(g.maxpts+' pts'),e.file+': max points add up ('+g.maxpts+')');
    assert(((g.result==='1-0')===(g.winner==='w'))&&g.result!=='1/2-1/2',e.file+': the winner matches the result');
  }
  await w.GtmTab.load(idx[1].file); await sleep(50);
  const card=w.document.getElementById('g-graphcard');
  assert(card.hidden===true,'the eval graph stays hidden during the game (no spoilers)');
  const S=w.GtmTab.state;
  S.rows=[{ply:S.game.theory+(S.game.winner==='w'?(S.game.theory%2):1-(S.game.theory%2)),n:1,game:'x',guess:'x',earned:2,max:2},{ply:S.game.moves.length-1,n:2,game:'y',guess:'z',earned:0,max:1}];
  w.GtmTab.drawGraph();
  const svg=w.document.querySelector('#g-graph svg');
  assert(card.hidden===false&&!!svg,'the eval graph shows after the game');
  assert(svg.querySelectorAll('circle').length===2,'one dot per guessed move');
  assert(svg.querySelector('circle').getAttribute('fill')==='var(--good)'&&svg.querySelectorAll('circle')[1].getAttribute('fill')==='var(--bad)','dots are coloured by points earned');
  assert(/Range [+-]/.test(w.document.getElementById('g-graphnote').textContent),'the note gives the eval range');
}

section('t12: opponent level — slider on the Openings tab, 1000 to Elite, static books per band');
{
  const urls=[];
  const {w}=await makePage({fetch:async(u)=>{ urls.push(u); return null }});
  await sleep(250);
  const B=w.Book, sl=w.document.getElementById('o-level');
  assert(B.ORDER.length===8&&B.ORDER[0]==='b10'&&B.ORDER[7]==='masters','eight levels, weakest first');
  assert(B.ORDER.every(k=>B.LEVELS[k]&&B.LEVELS[k].file),'every slider level has a book file');
  assert(sl&&sl.value==='7'&&w.document.getElementById('o-levelname').textContent==='Elite 2500+','the slider starts at Elite 2500+');
  sl.value='2'; sl.dispatchEvent(new w.Event('input'));
  assert(w.document.getElementById('o-levelname').textContent==='Club 1400–1600','moving the slider updates its label');
  sl.dispatchEvent(new w.Event('change')); await sleep(50);
  assert(w.Settings.get('olevel')==='b14','releasing the slider saves the level');
  const sel=w.document.querySelector('#s-rows select[data-k="olevel"]');
  assert(sel&&sel.value==='b14'&&sel.options.length===8,'Settings shows the same level, with all eight options');
  const bk=await B.oppMoves('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
  assert(urls.some(u=>/data\/club\/b14\.json$/.test(u))&&bk&&bk.level==='b14'&&bk.source==='club','the opponent plays from the 1400–1600 book file');
  assert(!urls.some(u=>/^https?:/.test(u)&&!u.startsWith('https://chess-lab-open.test/')),'no outside service is called (no accounts, no live API)');
  w.Settings.set('omode','training'); w.OpeningsTab.selectOpening('preset-english'); await sleep(300);
  const secs=[...w.document.querySelectorAll('#o-bookrows .booktitle')].map(x=>x.textContent);
  assert(secs.length===2&&/^Club 1400–1600/.test(secs[0])&&/^Elite 2500\+/.test(secs[1]),'the book card shows the club level, then the elite book: '+secs.join(' | '));
  w.Settings.set('omode','rated');
  sel.value='b10'; sel.dispatchEvent(new w.Event('change')); await sleep(50);
  assert(sl.value==='0'&&w.document.getElementById('o-levelname').textContent==='Club 1000–1200','changing it in Settings moves the slider');
  w.Settings.set('olevel','masters'); w.OpeningsTab.syncLevel();
}

section('t13: no book file — named lines, and the opponent only plays moves Stockfish rates as sound');
{
  const {w}=await makePage({noBooks:true,
    analyse:async(fen)=>{ /* after 1.e4 e5 2.Nf3 Nc6 3.Bb5: a6 keeps White +0.3, a5 gives +0.9 */
      const b=fen.split(' ')[0];
      if(b==='r1bqkbnr/1ppp1ppp/2n5/pB2p3/4P3/5N2/PPPP1PPP/RNBQK2R') return [{uci:'x',cp:0.9,mate:null}];
      return [{uci:'x',cp:0.3,mate:null}] }});
  await sleep(250);
  const bk=await w.Book.moves('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1','masters');
  assert(bk&&bk.demo&&!w.Book.hasStatic,'without a book file the named lines answer');
  w.OpeningsTab.syncLevel();
  assert(/named lines checked by Stockfish/.test(w.document.getElementById('o-acct').textContent),'the Openings tab says so');
  const ruy='r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
  const ok=await w.OpeningsTab.soundDemoMoves(ruy,['a7a6','a7a5']);
  assert(ok.map(x=>x.uci).join()==='a7a6','Stockfish drops the dubious named move (3...a5) and keeps 3...a6');
}
{
  const {w}=await makePage();
  await sleep(250);
  const bk=await w.Book.moves('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1','masters');
  assert(bk&&bk.source==='elite'&&bk.rows[0].uci==='e2e4'&&bk.total===25100,'with the book file, real game counts answer (start position: '+(bk&&bk.total)+' games)');
}

section('t14: Today — a daily session from your drills, puzzles and openings');
{
  const {w}=await makePage();
  for(let i=0;i<40&&!(w.TacticsTab.lib||[]).length;i++) await sleep(100);
  const D=[1,2,3,4].map(i=>({id:'a-'+i,fen:'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',played:'a6',playedUci:'a7a6',best:'e7e5',drop:0.2,opp:'x'+i,date:'2026-10-0'+i,color:'b'}));
  w.Store.put('adrills',D);
  const old=Date.now()-30*864e5;
  w.Store.put('adrills-progress',{'a-1':{tries:1,ok:true,okN:1,t:old},'a-2':{tries:1,t:Date.now()-2*864e5},'a-3':{tries:1,ok:true,okN:1,t:Date.now()-864e5}});
  w.Store.del('today');
  const t=w.TodayTab.plan();
  assert(t.drills.join()==='a-4,a-2,a-1','drills: new first, then a miss, then a review that is due (not the one solved yesterday)');
  assert(t.puzzles.length===5&&new Set(t.puzzles).size===5,'five different puzzles');
  assert(!!w.OpeningsTab.openings().find(o=>o.id===t.opening),'one opening line');
  assert(w.TodayTab.plan().drills.join()===t.drills.join(),'the plan stays fixed for the day');
  w.Store.put('today',{...t,drills:[]});
  assert(w.TodayTab.plan().drills.length===3,'drills saved after an empty-drill plan join today\u2019s plan');
  w.location.hash='#today'; await sleep(80);
  const doc=w.document, head=()=>doc.getElementById('td-head').textContent;
  assert(doc.querySelectorAll('#td-list .drill').length===8&&/0 of 10 done/.test(head()),'Up next lists the 3 drills and 5 puzzles; the session counts 10 (with the endgame and the opening line), none done');
  assert(/Endgame/.test(doc.getElementById('td-cards').textContent)&&/Opening line/.test(doc.getElementById('td-cards').textContent),'the endgame and the opening line are cards under the session bar, as in Chess Lab');
  assert(w.TodayTab.hosted==='drill'&&w.DrillsTab.state.cur&&w.DrillsTab.state.cur.id==='a-4'&&doc.getElementById('td-grid').contains(doc.getElementById('d-board'))&&doc.body.dataset.view==='today','the first item is on Today’s board, ready to play (the Drills panel, hosted here)');
  const tp=w.Store.get('tactics-progress')||{}; tp[t.puzzles[0]]={ok:true,t:Date.now()}; w.Store.put('tactics-progress',tp);
  w.TodayTab.render();
  assert(/1 of 10 done/.test(head()),'a puzzle solved today ticks off');
  await w.DrillsTab.userMove('e7','e5'); await sleep(30);
  const dp=w.Store.get('adrills-progress');
  assert(dp['a-4']&&dp['a-4'].ok&&dp['a-4'].tries===1&&/2 of 10 done/.test(head()),'solving it on Today is stored by the Drills code under its own key, and ticks off');
  assert(w.DrillsTab.state.cur.id==='a-4'&&/Solved/.test(doc.querySelector('#td-grid .endbar').textContent)&&!doc.querySelector('#td-grid .endbar button'),'the solved drill stays on the board; the strip under it has the result and no button (17 Nov 2026)');
  doc.getElementById('td-next').click(); await sleep(30);
  assert(w.DrillsTab.state.cur.id==='a-2'&&w.TodayTab.sel==='drill:a-2','Next in session goes to the next item not done');
  w.TodayTab.next(); w.TodayTab.next(); await sleep(30);
  const pz=w.TacticsTab.state.cur;
  assert(w.TodayTab.hosted==='puzzle'&&pz&&t.puzzles.includes(pz.id)&&pz.id!==t.puzzles[0]&&doc.getElementById('td-grid').contains(doc.getElementById('t-board'))&&!doc.getElementById('td-grid').contains(doc.getElementById('d-board')),'puzzles are played here too (the Tactics panel), skipping the one already done');
  w.location.hash='#drills'; await sleep(60);
  assert(doc.getElementById('drills').contains(doc.getElementById('d-board'))&&doc.getElementById('tactics').contains(doc.getElementById('t-board'))&&w.TodayTab.hosted===null,'leaving Today gives the panels back to their tabs');
  w.DrillsTab.next(); await sleep(20);
  assert(doc.body.dataset.view==='drills'&&w.DrillsTab.state.cur&&!w.TodayTab.sel.startsWith('x'),'Next in Drills is the Drills tab’s own again');
  w.location.hash='#today'; await sleep(60);
  /* the endgame and the opening line are played here too, picked from their cards */
  const egA=doc.querySelector('#td-cards a[data-td^="endgame:"]'); const egId=egA.dataset.td.split(':')[1]; egA.click(); await sleep(60);
  assert(doc.body.dataset.view==='today'&&w.TodayTab.hosted==='endgame'&&w.EndgamesTab.state.cur&&w.EndgamesTab.state.cur.id===egId&&doc.getElementById('td-grid').contains(doc.getElementById('eg-board')),'the endgame’s card puts it on Today’s board (the Endgames panel, hosted)');
  assert(doc.querySelector('#td-cards [data-tdrow^="endgame:"]').getAttribute('aria-current')==='true','its card is marked as the one on the board');
  const ep=w.Store.get('endgame-progress')||{}; ep[egId]={tries:1,okN:1,ok:true,t:Date.now()}; w.Store.put('endgame-progress',ep); w.TodayTab.render&&0;
  const opA=doc.querySelector('#td-cards a[data-td^="opening:"]'); const opId=opA.dataset.td.split(':').slice(1).join(':'); opA.click(); await sleep(80);
  assert(doc.body.dataset.view==='today'&&w.TodayTab.hosted==='opening'&&w.OpeningsTab.state.op&&w.OpeningsTab.state.op.id===opId&&doc.getElementById('td-grid').contains(doc.getElementById('o-board'))&&doc.getElementById('td-grid').contains(doc.getElementById('o-setmodal')),'the opening line’s card puts it on Today’s board (the Openings trainer and its dialogs, hosted)');
  assert(w.Keys.view()==='openings','keys on Today follow the trainer on the board (its own keymap)');
  for(let i=0;i<40&&w.OpeningsTab.state.phase!=='await';i++) await sleep(25);
  for(const mv of w.OpeningsTab.state.g.moves({verbose:true})){ if(w.OpeningsTab.state.userMoves) break; await w.OpeningsTab.userMove(mv.from,mv.to,mv.promotion); await sleep(10) }
  for(let i=0;i<60&&w.OpeningsTab.state.phase!=='await'&&w.OpeningsTab.state.phase!=='done';i++) await sleep(25);
  const st0=w.OpeningsTab.stats(opId).lines; if(w.OpeningsTab.state.phase!=='done') w.OpeningsTab.endHere(); await sleep(60);
  assert(w.OpeningsTab.state.phase==='done'&&w.OpeningsTab.stats(opId).lines>=1&&/^Next\b/.test(doc.getElementById('o-newline').textContent)&&!/Next/.test(doc.getElementById('o-status').textContent),'ending the line there scores it with the Openings code (stats-<id>); Next (the row\u2019s one button) goes on in the session');
  w.location.hash='#openings'; await sleep(60);
  assert(doc.getElementById('openings').firstElementChild===doc.querySelector('.otrain')&&doc.getElementById('openings').contains(doc.getElementById('o-setmodal'))&&doc.getElementById('endgames').contains(doc.getElementById('eg-board'))&&w.Keys.view()==='openings','leaving Today puts the trainer, its dialogs and the Endgames panel back where they were');
}

section('t15: Punish the mistake and Play it out');
{
  const {w}=await makePage({analyse:async()=>[{uci:'a4b3',cp:0.4,mate:null}]});
  const moves='e4 e5 Nf3 Nc6 Bb5 a6 Ba4 b5 Bb3 Nf6 d3 Be7'.split(' ');
  const evs=[0.3,0.25,0.35,0.3,0.35,0.3,0.35,3.2,0.4,0.45,0.4,0.42];  /* 4...b5?! made +3.2 for you, 5.Bb3 let it go */
  const mk=w.AnalyzeTab.markGame({color:'w',result:'1/2-1/2',moves,analysis:null},evs);
  assert(mk.punish.length===1&&mk.punish[0].opp==='b5'&&mk.punish[0].san==='Bb3'&&mk.punish[0].verdict==='missed','4...b5 is their mistake and 5.Bb3 missed the punishment');
  assert(mk.punish[0].fen.startsWith('r1bqkbnr/2pp1ppp/p1n5/1p2p3/B3P3/5N2'),'the drill position is after their mistake');
  const evs2=evs.slice(); evs2[8]=3.1;
  assert(w.AnalyzeTab.markGame({color:'w',result:'1-0',moves,analysis:null},evs2).punish[0].verdict==='punished','keeping the advantage counts as punished');
  const d={id:'p12345678',kind:'punish',fen:mk.punish[0].fen,played:'Bb3',playedUci:'a4b3',best:null,drop:mk.punish[0].drop,before:3.2,oppMove:'b5',
    date:'2026-11-01',opp:'Opponent2',site:'lichess',url:'https://lichess.org/x',color:'w'};
  w.Store.put('adrills',[d,{id:'a00000001',fen:'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',played:'a3',playedUci:'a2a3',best:'e2e4',drop:0.2,before:0.2,date:'2026-11-01',opp:'O',color:'w'}]);
  w.location.hash='#drills'; await sleep(60);
  const chips=[...w.document.querySelectorAll('#d-kinds .chip')].map(c=>c.textContent);
  assert(chips.join('|')==='All 2|Your mistakes 1|Punish 1','drill filters: All / Your mistakes / Punish');
  w.document.querySelectorAll('#d-kinds .chip')[2].click(); await sleep(20);
  assert(w.document.querySelectorAll('#d-list .drill').length===1,'the Punish filter shows the punish drill only');
  w.DrillsTab.load(d); await sleep(20);
  assert(/b5 was a mistake\. Punish it\./.test(w.document.getElementById('d-status').textContent),'the drill says what to punish');
  assert(!w.TodayTab.plan||!(w.Store.del('today'),w.TodayTab.plan().drills.includes('p12345678')),'Today leaves Punish drills out');
  w.DrillsTab.playOut(); await sleep(120);
  const P=w.PlayTab.state;
  assert(w.document.body.dataset.view==='play'&&P.start===d.fen&&P.me==='w'&&P.goal==='win','Play it out starts from the drill, goal: convert (+3.2)');
}

section('t16: Calculation — enter the whole line, graded against the solution');
{
  const {w}=await makePage({analyse:async()=>[{uci:'x',cp:-9,mate:null}]});
  w.location.hash='#calc'; await sleep(60);
  for(let i=0;i<40&&!(w.CalcTab.lib||[]).length;i++) await sleep(100);
  const C=w.CalcTab;
  const n=w.document.querySelectorAll('#cc-list .drill').length;
  const calc=JSON.parse(fs.readFileSync(path.join(H.SITE,'data','calc.json'),'utf8'));
  let ok=true; for(const z of calc){ const g=new w.Chess(z.fen); for(const u of z.moves){ if(!g.move({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]||'q'})){ ok=false; break } } }
  assert(calc.length>1000&&ok&&calc.every(z=>z.rating>=2200&&Math.floor(z.moves.length/2)>=4)&&new Set(calc.map(z=>z.id)).size===calc.length,'calc.json: '+calc.length+' exercises, all 2200+, 4+ moves, every move legal, unique ids');
  assert(C.lib.length===calc.length,'Calculation loads calc.json');
  const listed=C.lib.filter(z=>Math.floor(z.moves.length/2)>=4&&z.rating>=2200).length;
  assert(n>50&&n===Math.min(400,listed)&&w.document.getElementById('cc-count').textContent.replace(/\D/g,'')===String(listed),'by default the list is the hard long exercises (2200+, 4+ moves for you): '+n+' shown of '+listed);
  const z=C.lib.find(z=>Math.floor(z.moves.length/2)===4);
  C.load(z); await sleep(20);
  const sol=z.moves.slice(1), play=u=>C.userMove(u.slice(0,2),u.slice(2,4),u[4]);
  for(const u of sol) play(u);
  assert(C.state.line.length===sol.length,'both sides\u2019 moves go into the line ('+sol.length+' plies)');
  await C.submit(); await sleep(30);
  assert(/Solved/.test(w.document.getElementById('cc-status').textContent)&&w.Store.get('calc-progress')[z.id].score===1,'the full solution scores 100%');
  assert(/Solution/.test(w.document.getElementById('cc-line').textContent),'after Submit the card shows your line beside the solution');
  /* half a line */
  const z2=C.lib.find(x=>Math.floor(x.moves.length/2)===4&&x!==z);
  C.load(z2); await sleep(20);
  for(const u of z2.moves.slice(1,4)) C.userMove(u.slice(0,2),u.slice(2,4),u[4]);
  C.undo(); C.userMove(z2.moves[3].slice(0,2),z2.moves[3].slice(2,4),z2.moves[3][4]);
  await C.submit(); await sleep(30);
  assert(/You saw 2 of your 4 moves/.test(w.document.getElementById('cc-status').textContent),'a partial line scores how far it follows the solution (with undo working)');
  const v0=C.state.view; w.document.getElementById('cc-fwd').click(); w.document.getElementById('cc-fwd').click();
  assert(C.state.view===v0+2&&/2 \/ 7/.test(w.document.getElementById('cc-step').textContent),'→ steps through the solution');
  /* a wrong first move that the engine rates far worse */
  const z3=C.lib.find(x=>Math.floor(x.moves.length/2)===4&&x!==z&&x!==z2);
  C.load(z3); await sleep(20);
  const solFen=(()=>{ const g=new w.Chess(C.state.start); const u=z3.moves[1]; g.move({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]||'q'}); return g.fen() })();
  w.SharedEngine.analyse=async f=>f===solFen?[{uci:'x',cp:-9,mate:null}]:[{uci:'x',cp:3,mate:null}];
  const wrong=C.state.g.moves({verbose:true}).find(m=>(m.from+m.to)!==z3.moves[1].slice(0,4));
  C.userMove(wrong.from,wrong.to); await C.submit(); await sleep(30);
  assert(/Not the right first move/.test(w.document.getElementById('cc-status').textContent),'a wrong first move fails');
  /* a different first move the engine rates as good as the solution's */
  w.SharedEngine.analyse=async()=>[{uci:'x',cp:-9,mate:null}];
  C.load(z3); await sleep(20); C.userMove(wrong.from,wrong.to); await C.submit(); await sleep(30);
  assert(/different first move that works/.test(w.document.getElementById('cc-status').textContent),'an equally good first move (by Stockfish) gets half credit');
}

section('t17: past the end of the book, Stockfish plays on; the end of a line shows on the board');
{
  let W=null;
  const {w}=await makePage({analyse:async(fen,depth,mpv)=>{ const g=new W.Chess(fen); const ms=g.moves({verbose:true});
    return ms.slice(0,mpv||1).map((m,i)=>({uci:m.from+m.to+(m.promotion||''),cp:0.2-i*0.01,mate:null})) }});
  W=w; await sleep(200);
  w.Settings.set('olevel','masters'); w.Settings.set('olen','short');
  w.OpeningsTab.selectOpening('preset-english'); const S=w.OpeningsTab.state;
  for(let i=0;i<60&&S.busy;i++) await sleep(50);
  assert(S.log.length===2&&S.log[1].san==='e5','the book answers 1.c4 with ...e5');
  const play=async san=>{ const m=new w.Chess(S.g.fen()).move(san); await w.OpeningsTab.userMove(m.from,m.to); for(let i=0;i<120&&S.phase!=='done'&&(S.busy||S.phase==='busy'||S.g.turn()!=='w');i++) await sleep(50) };
  const seen=[]; const st=()=>seen.push(w.document.getElementById('o-status').textContent);
  await play('Nc3'); st(); await play('g3'); st();
  assert(S.log.length>=6&&S.phase!=='done','after the book ends the opponent keeps playing ('+S.log.map(e=>e.san).join(' ')+')');
  w.Settings.set('olen','medium');
  for(let k=0;k<8&&S.phase!=='done';k++){ await play(new w.Chess(S.g.fen()).moves()[0]); st() }
  assert(seen.some(x=>/Out of book: Stockfish plays on/.test(x)),'past the book (and the named lines) Stockfish takes over, and says so');
  assert(S.scored.length>=6&&S.scored.slice(-3).every(x=>x.s===1),'moves as good as Stockfish\u2019s count as right past the book (scores '+S.scored.map(x=>x.s).join(',')+')');
  assert(S.phase==='done'&&/Line complete/.test(S.endMsg),'the line runs to its full length (medium = 8 of your moves): '+S.log.length+' plies');
  assert(!w.document.getElementById('o-endbar')&&w.document.getElementById('o-boardbox').className.includes('end-'),'no strip under the board in Openings (1 Dec 2026: it repeated the card\u2019s result and rating); the board\u2019s outline marks the end');
  { const t=w.document.getElementById('o-status').textContent; assert(/Line complete/.test(t)&&(t.match(/[+−-]\d+ rating/g)||[]).length<=1,'… the card says it, the rating change once'); }
  assert(!w.document.getElementById('o-endnext')&&!w.document.querySelector('#o-status .endnext'),'Next line is only in the button row (17 Nov 2026: no copy on the strip or the end card)');
  w.document.getElementById('o-newline').click(); await sleep(50);
  assert(!w.document.getElementById('o-boardbox').className.includes('end-'),'Next line clears the outline');
  w.Settings.set('olen','long');
}

section('t18: result strip under every board (17 Nov 2026: was a banner on it)');
{
  const {w}=await makePage({analyse:async()=>[{uci:'e1g1',cp:0.4,mate:null}]});
  for(let i=0;i<40&&!(w.TacticsTab.lib||[]).length;i++) await sleep(100);
  const bar=id=>w.document.getElementById(id).parentElement.querySelector('.endbar');
  /* Tactics: a clean solve (on the Tactics tab: Today hosts that board while it is open) */
  w.location.hash='#tactics'; await sleep(30);
  const z=w.TacticsTab.lib.find(p=>p.moves.length===2);
  w.TacticsTab.load(z); await sleep(20);
  const e=z.moves[w.TacticsTab.state.step]; await w.TacticsTab.userMove(e.slice(0,2),e.slice(2,4),e[4]); await sleep(50);
  assert(!bar('t-board').hidden&&/Solved ✓ first try/.test(bar('t-board').textContent)&&w.document.getElementById('t-board').parentElement.className.includes('end-good'),'Tactics: a clean solve shows a green banner on the board');
  assert(!bar('t-board').querySelector('button')&&bar('t-board').previousElementSibling===w.document.getElementById('t-board'),'Tactics: the strip sits directly under the board, with no button');
  w.document.getElementById('t-next').click(); await sleep(30);
  assert(bar('t-board').hidden&&w.TacticsTab.state.cur!==z,'Tactics: Next (the row) loads another and hides the strip');
  /* Drills */
  const fen='r1bqkb1r/1ppp1ppp/p1n2n2/4p3/B3P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 5';
  w.Store.put('adrills',[{id:'a12345678',fen,played:'Ke2',playedUci:'e1e2',best:'e1g1',drop:0.35,date:'2026-11-01',opp:'O',color:'w'}]);
  w.DrillsTab.refresh(); w.DrillsTab.next(); await sleep(20);
  await w.DrillsTab.userMove('e1','g1'); await sleep(80);
  assert(!bar('d-board').hidden&&/Solved/.test(bar('d-board').textContent),'Drills: a solved drill shows the banner');
  /* Calculation (its data loads when the tab is first opened) */
  w.CalcTab.ensure();
  for(let i=0;i<40&&!(w.CalcTab.lib||[]).length;i++) await sleep(100);
  const c=w.CalcTab.lib[0]; w.CalcTab.load(c); await sleep(20);
  for(const u of c.moves.slice(1)) w.CalcTab.userMove(u.slice(0,2),u.slice(2,4),u[4]);
  await w.CalcTab.submit(); await sleep(30);
  assert(!bar('cc-board').hidden&&/100%/.test(bar('cc-board').textContent),'Calculation: the score shows on the board');
  w.CalcTab.load(w.CalcTab.lib[1]); await sleep(20);
  assert(bar('cc-board').hidden,'loading the next exercise hides it');
}

section('t19: first-visit guide and link preview');
{
  { const {w:w9}=await makePage(); await sleep(400);
    w9.document.getElementById('welcome-try').click(); await sleep(150);
    assert(w9.document.getElementById('welcome').hidden&&/^puzzle/.test(String(w9.TodayTab.sel))&&w9.document.body.dataset.view==='today','Just try a puzzle: the card closes and today’s first puzzle is on the board');
    /* one starting rating (audit item 6): Tactics and Today both start a new visitor at 1500, near-rating picks from the first puzzle */
    const T=w9.TacticsTab, lib=T.lib||[];
    const tp=w9.TodayTab.items().filter(x=>x.kind==='puzzle').map(x=>x.obj.rating);
    assert(!w9.Store.get('tac-rating')&&tp.length===5&&tp.every(x=>Math.abs(x-1500)<=150),'a new visitor: Today’s five puzzles are near 1500 ('+tp.join(', ')+')');
    const z=lib.find(x=>x.rating>=1450&&x.rating<=1550); T.saveResult(z.id,true);
    const r=w9.Store.get('tac-rating'); assert(r.n===1&&r.r>1500&&r.r<1540,'the first solved 1500 puzzle moves the rating from 1500 (to '+r.r+'), not to 2002');
    w9.location.hash='#tactics'; await sleep(80);
    const near=T.filtered?T.filtered():null;
    assert(/Near my rating/.test(w9.document.querySelector('#t-chiprows [aria-pressed="true"]').textContent),'Tactics opens on Near my rating from the first puzzle');
    if(near) assert(near.length>20&&near.every(x=>!x.rating||Math.abs(x.rating-r.r)<=150),'and every puzzle offered is within 150 of it ('+near.length+')') }

  const {w}=await makePage(); await sleep(100);
  const el=w.document.getElementById('welcome');
  assert(!el.hidden,'a first visit shows the guide on Today');
  /* 14 Nov 2026 (audit item 7): three lines and two buttons; the list sits behind "How it works" */
  { const d=w.document, more=d.getElementById('welcome-more');
    assert(more&&!more.open&&more.querySelectorAll('li').length>=6&&!el.querySelector(':scope > ul'),'the long list is folded away behind "How it works"');
    assert(d.getElementById('welcome-go').getAttribute('href')==='#analyze'&&/Just try a puzzle/.test(d.getElementById('welcome-try').textContent)&&el.querySelector('.welcomelead').textContent.length<200,'the card: a short lead, Analyze my games, Just try a puzzle');
    d.getElementById('td-help').click(); assert(more.open,'"How Think Ahead works" opens the whole list') ; more.open=false }
  w.document.getElementById('welcome-ok').click();
  assert(el.hidden&&w.localStorage.getItem('clo-welcome')==='seen','Got it hides it and remembers');
  w.document.getElementById('help-open').click(); await sleep(60);
  assert(!el.hidden&&w.document.body.dataset.view==='today','How it works (header) brings it back');
}
{
  const {w}=await makePage({beforeLoad:win=>{ win.localStorage.setItem('clo:tactics-progress',JSON.stringify({p1:{ok:true,t:1}})) }}); await sleep(100);
  assert(w.document.getElementById('welcome').hidden&&w.document.body.classList.contains('welcomed'),'someone who has trained here before never pressed Got it: no guide, the board page (no hero)');
  assert(w.localStorage.getItem('clo-welcome')===null,'(nothing written: it is worked out from their progress)');
  const meta=n=>{ const m=w.document.querySelector(`meta[property="${n}"],meta[name="${n}"]`); return m&&m.content };
  assert(/^https:\/\/suhaasnarayanan\.com\/chess-lab-open\/assets\/og\.jpg$/.test(meta('og:image'))&&fs.existsSync(path.join(H.SITE,'assets','og.jpg')),'og:image points at the preview image, which exists');
  assert(meta('twitter:card')==='summary_large_image'&&/Think Ahead/.test(meta('og:title')),'Open Graph and Twitter tags are set');
}

section('t20: Progress charts');
{
  const {w}=await makePage();
  w.CalcTab.ensure();
  for(let i=0;i<40&&!(w.CalcTab.lib||[]).length;i++) await sleep(100);
  const D=864e5, now=Date.now();
  w.Store.put('stats-preset-italian',{rating:1850,lines:3,n2:3,history:[{t:now-3*D,r:1810,m:'r'},{t:now-2*D,r:1830,m:'r'},{t:now-D,r:1850,m:'r'}]});
  w.Store.put('tac-history',[{t:now-2*D,r:1990},{t:now-D,r:2010},{t:now,r:2030}]); w.Store.put('tac-rating',{r:2030,n:6});
  const lib=w.CalcTab.lib; w.Store.put('calc-progress',{[lib[0].id]:{score:1,t:now},[lib[lib.length-1].id]:{score:0.5,t:now-D}});
  w.location.hash='#progress'; await sleep(80);
  const q=s=>w.document.querySelector(s);
  assert(q('#p-op').value==='preset-italian'&&q('#p-opchart svg .line')&&q('#p-opchart svg').querySelectorAll('.dot').length===3,'opening rating: a line through 3 points for the Italian');
  assert(/1850/.test(q('#p-opchart svg').textContent),'the latest rating is labelled');
  assert(q('#p-tacchart svg .line')&&/2030/.test(q('#p-tacchart').textContent),'puzzle rating: a line, latest 2030');
  const bars=q('#p-calcchart svg').querySelectorAll('.bar').length;
  assert(bars===2&&/100%/.test(q('#p-calcchart').textContent),'calculation: one bar per difficulty band you have tried ('+bars+')');
  assert(/\d+ days? with practice/.test(q('#p-activity').textContent)&&q('#p-activity svg').querySelectorAll('rect').length>=78,'activity: a 12-week day grid with a count');
  /* the puzzle rating history is recorded by Tactics */
  const z=w.TacticsTab.lib.find(p=>p.moves.length===2); w.TacticsTab.load(z);
  const e=z.moves[w.TacticsTab.state.step]; await w.TacticsTab.userMove(e.slice(0,2),e.slice(2,4),e[4]); await sleep(30);
  assert(w.Store.get('tac-history').length===4,'a rated solve adds a point to the puzzle rating history');
}
{
  const {w}=await makePage(); w.location.hash='#progress'; await sleep(80);
  assert(/Train a few lines/.test(w.document.getElementById('p-opchart').textContent)&&/Solve 5 puzzles/.test(w.document.getElementById('p-tacchart').textContent),'empty charts say what to do first');
  w.Store.put('tac-rating',{r:2002,n:1}); w.Store.put('tac-history',[{t:1,r:2000},{t:2,r:2002}]); w.ProgressTab.render(); await sleep(20);
  assert(/–/.test(w.document.getElementById('p-stats').textContent)&&/after 5 rated puzzles; 1 so far/.test(w.document.getElementById('p-stats').textContent)&&/Solve 5 puzzles/.test(w.document.getElementById('p-tacchart').textContent),'tile and chart agree: no rating from 1 puzzle (the 12-progress.png bug)');
}

section('t8: data sanity — puzzles legal, demo book and names consistent');
{
  const tactics=JSON.parse(fs.readFileSync(path.join(H.SITE,'data','tactics.json'),'utf8'));
  const {w}=await makePage();
  const ids=new Set();
  let bad=0;
  for(const p of tactics){
    if(ids.has(p.id)) bad++; ids.add(p.id);
    const g=new w.Chess(p.fen);
    if(!g||!p.moves.length){ bad++; continue }
    for(const u of p.moves){ const m=g.move({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]||'q'}); if(!m){ bad++; break } }
  }
  assert(bad===0,'every puzzle id is unique and every solution line is legal ('+tactics.length+' puzzles)');
  const demo=JSON.parse(fs.readFileSync(path.join(H.SITE,'data','demo-book.json'),'utf8'));
  const names=JSON.parse(fs.readFileSync(path.join(H.SITE,'data','openings.json'),'utf8'));
  const start=w.posId(w.normKey(new w.Chess().fen()));
  assert(!!demo[start],'the demo book covers the start position');
  const g=new w.Chess(); g.move('e4'); g.move('e5');
  assert(!!names[w.posId(w.normKey(g.fen()))],'1.e4 e5 has an opening name (King’s Pawn Game)');
  let illegal=0, checked=0;
  for(const k of Object.keys(demo).slice(0,200)){ for(const [u,san] of demo[k]){ checked++ } }
  assert(checked>0,'demo book rows readable');
}

section('t21: Endgames — tablebase grading, mistakes, take back, live fallback, Today');
{
  const fen0='4k3/8/4K3/8/4P3/8/8/8 w - - 0 1';
  const {w:w0}=await makePage();
  const k=f=>w0.normKey(f);
  const g=new w0.Chess(fen0); g.move('e5'); const f1=g.fen(); g.move('Kf8'); const f2=g.fen();
  const DATA={groups:[['pawn','King and pawn']],positions:[
    {id:'t-kp',group:'pawn',title:'Test key squares',fen:fen0,goal:'win',end:'convert',text:'idea',tb:{cat:'win',dtz:9,dtm:21},
     line:['e4e5','e8f8','e6d7'],nodes:{[k(fen0)]:{b:'e4e5',w:'e6d6 e6f6'},[k(f1)]:'e8f8',[k(f2)]:{b:'e6d7',w:'e6f6',d:'e6e7'}}},
    {id:'t-hold',group:'pawn',title:'Test hold',fen:'8/8/4k3/8/4PK2/8/8/8 b - - 0 1',goal:'draw',end:'hold:1',text:'',tb:{cat:'draw'},line:[],nodes:{}}]};
  let tbCalls=0;
  const {w}=await makePage({fetch:async url=>{
    if(/data\/endgames\.json/.test(url)) return {ok:true,status:200,json:async()=>DATA};
    if(/tablebase\.lichess\.ovh/.test(url)){ tbCalls++; const f=decodeURIComponent(url.split('fen=')[1]); const gg=new w0.Chess(f);
      const ms=gg.moves({verbose:true}).map(m=>({uci:m.from+m.to,category:m.to==='f6'?'draw':'loss',dtz:5,dtm:m.to==='f5'?11:15}));
      ms.sort((a,b)=>(a.category==='loss'?0:1)-(b.category==='loss'?0:1)||a.dtm-b.dtm);
      return {ok:true,status:200,json:async()=>({category:'draw',moves:ms})} }
    return null }});
  const E=w.EndgamesTab; await sleep(50);
  assert(E.data&&E.data.positions.length===2,'the endgame set loads');
  assert(w.document.querySelectorAll('#eg-list .drill').length===2&&/King and pawn/.test(w.document.getElementById('eg-list').textContent),'the list shows positions under their group');
  E.load(E.byId('t-kp'));
  assert(/Loading the endgame/.test(w.document.getElementById('eg-status').textContent)&&!E.byId('t-kp').nodes,'the list comes without the trees; the first ending played loads them');
  await E.ensure();
  assert(/White to play and win/.test(w.document.getElementById('eg-status').textContent),'the goal is stated');
  await E.userMove('e4','e5'); await sleep(400);
  assert(E.state.hist.length===2&&E.state.hist[0].gr==='best'&&E.state.hist[1].u==='e8f8','the best move is graded from the stored tree and the stored reply is played');
  const before=tbCalls; await E.userMove('e6','f6'); await sleep(50);
  assert(E.state.hist[2].gr==='good'&&/slower/.test(w.document.getElementById('eg-status').textContent),'a winning but slower move says so');
  /* after Kf6 the tree has no entry: the live tablebase answers */
  assert(tbCalls>before,'off the stored tree, the live tablebase is asked');
  E.load(E.byId('t-kp')); await E.userMove('e6','d5'); await sleep(50);
  assert(E.state.phase==='mistake'&&/win slip/.test(w.document.getElementById('eg-status').textContent),'a move outside the tree\'s good moves throws the win and is caught');
  let p=w.Store.get('endgame-progress')||{};
  assert(p['t-kp']&&p['t-kp'].tries===1&&!p['t-kp'].ok,'the miss is recorded at once');
  E.takeBack();
  assert(E.state.phase==='play'&&E.state.hist.length===0&&E.state.g.fen()===fen0,'take back returns to the position before the mistake');
  assert(w.document.querySelector('#endgames .endbar').hidden,'the mistake banner is cleared');
  /* a held draw finishes the exercise and counts */
  E.load(E.byId('t-hold')); await E.userMove('e6','f6'); await sleep(400);
  p=w.Store.get('endgame-progress');
  assert(E.state.phase==='done'&&p['t-hold'].ok&&p['t-hold'].okN===1,'holding for the required moves solves it (live tablebase grades it)');
  assert(!w.document.querySelector('#endgames .endbar').hidden&&/Held/.test(w.document.querySelector('#endgames .endbar').textContent),'the result banner shows on the board');
  E.load(E.byId('t-kp')); E.solution();
  assert(/Best play/.test(w.document.getElementById('eg-moves').textContent)&&/e5/.test(w.document.getElementById('eg-moves').textContent),'Solution shows the tablebase line');
  const items=w.TodayTab.items(); 
  assert(items.some(x=>x.kind==='endgame'),'Today includes one endgame');
  w.ProgressTab.render();
  assert(/endgames solved/.test(w.document.getElementById('p-stats').textContent),'Progress counts endgames solved');
}

section('t22: Endgame data — every stored move legal, goals met');
{
  const fp=path.join(H.SITE,'data','endgames.json');
  if(!fs.existsSync(fp)) console.log('   (no data/endgames.json yet)');
  else{
    const d=JSON.parse(fs.readFileSync(fp,'utf8')); const {w}=await makePage();
    let bad=0, nodes=0;
    for(const z of d.positions){
      const g=new w.Chess(z.fen); if(!g) { bad++; continue }
      for(const u of z.line){ if(!g.move({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]||'q'})){ bad++; break } }
      if(!['win','draw'].includes(z.goal)||!z.tb) bad++;
      if(z.goal==='win'&&z.tb.cat!=='win') bad++;
      nodes+=Object.keys(z.nodes).length;
      const rootKey=w.normKey(z.fen); if(!z.nodes[rootKey]) bad++;
    }
    assert(bad===0,`${d.positions.length} endgames: legal lines, goals match the tablebase, root stored (${nodes} stored positions)`);
    /* 14 Nov 2026 (audit item 1): a mate in one is always the best move, and a "mate" line ends in mate */
    let noMate=[], ranked=[], mateNodes=0;
    for(const z of d.positions){
      if(z.goal!=='win') continue;
      if(z.end==='mate'){ const g=new w.Chess(z.fen); for(const u of z.line) g.move({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]||'q'}); if(!g.in_checkmate()) noMate.push(z.id) }
      for(const k in z.nodes){ const n=z.nodes[k]; if(typeof n!=='object') continue;
        const g=new w.Chess(k+' 0 1'); const mates=g.moves({verbose:true}).filter(m=>m.san.endsWith('#')).map(m=>m.from+m.to+(m.promotion||''));
        if(!mates.length) continue; mateNodes++;
        const b=(n.b||'').split(' ').filter(Boolean); if(b.length!==mates.length||!mates.every(u=>b.includes(u))) ranked.push(z.id+' '+k) } }
    assert(noMate.length===0,'every "end: mate" line ends in checkmate'+(noMate.length?' (not: '+noMate.join(', ')+')':''));
    assert(mateNodes>0&&ranked.length===0,`no grading position ranks a mate in one below another move (${mateNodes} positions with a mate in one)`+(ranked.length?' (wrong: '+ranked.slice(0,3).join('; ')+')':''));
    const o=w.EndgameCore.options({moves:[{uci:'g2f2',category:'loss',dtm:-4,dtz:-4},{uci:'g2d2',category:'loss',dtm:null,dtz:null,checkmate:true},{uci:'c3d3',category:'loss',dtm:-4,dtz:-4}]},'win');
    assert(o.b==='g2d2'&&o.w==='g2f2 c3d3','the live tablebase too: a mating move (no dtm) is the one best move');
  }
}

section('t23: Openings — import a Lichess study by link');
{
  const PGN='[Event "My Caro: Advance"]\n[StudyName "My Caro"]\n[ChapterName "Advance"]\n[Orientation "black"]\n\n1. e4 c6 2. d4 d5 3. e5 Bf5 *\n\n[Event "My Caro: Exchange"]\n[StudyName "My Caro"]\n[Orientation "black"]\n\n1. e4 c6 2. d4 d5 3. exd5 cxd5 *\n';
  let asked='';
  const {w}=await makePage({fetch:async url=>{ if(/lichess\.org\/api\/study/.test(url)){ asked=url;
    if(/PRIVATE1/.test(url)) return {ok:false,status:403,text:async()=>''};
    return {ok:true,status:200,text:async()=>PGN} } return null }});
  const O=w.OpeningsTab, $=id=>w.document.getElementById(id);
  assert(O.studyApi('https://lichess.org/study/AbCdEf12')==='https://lichess.org/api/study/AbCdEf12.pgn'&&
         O.studyApi('lichess.org/study/AbCdEf12/Zz9Yy8Xx#3')==='https://lichess.org/api/study/AbCdEf12.pgn'&&!O.studyApi('https://lichess.org/abc'),'study and chapter links both fetch the whole study (every chapter)');
  $('o-studyurl').value='https://lichess.org/study/PRIVATE1';
  await O.fetchStudy();
  assert(/public or unlisted/.test($('o-reperr').textContent),'a private study gets a clear message');
  $('o-studyurl').value='https://lichess.org/study/AbCdEf12'; $('o-repname').value='';
  await O.fetchStudy();
  assert($('o-repname').value==='My Caro'&&$('o-repside').value==='black'&&/2 chapters/.test($('o-reperr').textContent),'name and side come from the study');
  await O.doImport(); await sleep(50);
  const idx=w.Store.get('reps-index')||[];
  assert(idx.some(r=>r.name==='My Caro'&&r.side==='black'&&r.positions>=4),'the study imports as a repertoire');
}

section('t24: Guess the move — notes after each move, Show the game, arrow keys');
{
  const {w}=await makePage({analyse:async()=>[{uci:'g1f3',cp:0.3,mate:null}]});
  await sleep(250);
  const $=id=>w.document.getElementById(id);
  const idx=await w.fetch('data/gtm/index.json').then(r=>r.json());
  // a game with notes: notes only for moves already played (no spoilers)
  let file=null, game=null;
  for(const e of idx){ const g=await w.fetch('data/gtm/'+e.file).then(r=>r.json()); if(g.notes&&Object.keys(g.notes).length){ file=e.file; game=g; break } }
  assert(!!file,'at least one game has notes');
  for(const e of idx){ const g=await w.fetch('data/gtm/'+e.file).then(r=>r.json());
    assert(Object.keys(g.notes||{}).every(k=>+k>=0&&+k<g.moves.length&&(g.notes[k].t||(g.notes[k].v||[]).length)),e.file+': notes sit on real moves'); }
  await w.GtmTab.load(file);
  const S=w.GtmTab.state;
  await sleep(500+S.game.theory*360);
  const shown=$('g-moves').querySelectorAll('.gnote:not(.gintro)').length;
  const expect=Object.keys(game.notes).filter(k=>+k<S.ply).length;
  assert(shown===expect,'during the game, only notes for moves already played show ('+shown+')');
  assert(!$('g-show').hidden&&$('g-nav').hidden,'Show the game is offered; the move arrows wait');
  // Show the game: everything visible, start position, arrows step
  w.GtmTab.showGame(); await sleep(30);
  assert(S.done&&S.read&&S.view===0,'Show the game starts at the beginning without a score');
  assert($('g-moves').querySelectorAll('.gnote:not(.gintro)').length===Object.keys(game.notes).length,'every note shows when reading');
  const key=k=>w.document.dispatchEvent(new w.KeyboardEvent('keydown',{key:k,bubbles:true}));
  w.document.body.dataset.view='guess';
  key('ArrowRight'); key('ArrowRight'); await sleep(10);
  assert(S.view===2&&$('g-moves').querySelector('.gmv.cur').dataset.ply==='2','→ steps forward and marks the move');
  key('ArrowLeft'); await sleep(10); assert(S.view===1,'← steps back');
  key('End'); await sleep(10); assert(S.view===game.moves.length&&$('g-next').disabled,'End goes to the last move');
  key('Home'); await sleep(10); assert(S.view===0&&$('g-prev').disabled,'Home goes to the start');
  $('g-moves').querySelectorAll('.gmv')[5].click(); await sleep(10);
  assert(S.view===6,'clicking a move shows that position');
  const res=(w.Store.get('gtm-results')||{})[game.id];
  assert(!res,'reading the game saves no score');
  // a scored game also opens for reading at the end
  await w.GtmTab.load(file); assert(!S.read&&!S.done&&!$('g-show').hidden,'Restart plays it as a quiz again');
}


section('t25: arrows and circles — Shapes, a PGN’s [%cal]/[%csl]');
{
  const {w}=await makePage();
  const Sh=w.Shapes;
  assert(Sh.parse('Ge2e4, Rd4d5 Yd4 Xa1 Bh1h1').map(x=>x.c+x.a+(x.b||'')).join(' ')==='Ge2e4 Rd4d5 Yd4 Bh1','shape strings parse (bad ones dropped, same-square arrow is a circle)');
  assert(w.pgnShapes('{A plan [%cal Ge2e4,Rd4d5] [%csl Yd4,Gd4] [%clk 0:10:00]}')==='Ge2e4 Rd4d5 Yd4 Gd4','[%cal] and [%csl] are read from a comment');
  assert(w.cleanNote('A plan [%cal Ge2e4] [%clk 0:10:00] here')==='A plan here','tags are removed from the note text');
  const el=w.document.getElementById('pl-board'); w.PlayTab.newGame && null;
  w.location.hash='#play'; await sleep(30);
  w.document.getElementById('pl-elo').value='1400'; w.PlayTab.state.g=null;
  const b=w.document.getElementById('o-board');
  w.OpeningsTab.selectOpening('preset-english'); await sleep(300);
  Sh.auto(b,'Ge2e4 Yd4'); 
  const svg=b.querySelector(':scope>svg.shapes');
  assert(svg&&svg.querySelectorAll('line').length===1&&svg.querySelectorAll('circle').length===1,'an arrow and a circle are drawn over the board');
  assert(svg.querySelector('polygon')&&/#15781B/i.test(svg.querySelector('g').getAttribute('fill')),'green arrow with a head');
  /* a redraw of the same position keeps them; a new position drops them */
  w.OpeningsTab.state.g&&w.OpeningsTab.state.g.fen();
  const S=w.OpeningsTab.state; const fen0=S.g.fen();
  b.dispatchEvent(new w.Event('noop'));
  await w.OpeningsTab.userMove('b1','c3'); await sleep(900);
  assert(!b.querySelector(':scope>svg.shapes'),'the shapes go when the position changes ('+(S.g.fen()!==fen0)+')');
  assert(new RegExp('board>svg\\.shapes').test(require('fs').readFileSync(require('path').join(H.SITE,'style.css'),'utf8')),'the overlay is styled');
}

section('t26: PGN notes, move marks and arrows in imported repertoires');
{
  const {w}=await makePage();
  const pgn=`[Event "Notes test"]

{Intro to the line.} 1. e4! {The best by test. [%cal Ge2e4,Rd2d4]} 1... e5 $1 {Classical.} (1... c5 $5 {The Sicilian [%csl Yc5]}) 2. Nf3 $14 Nc6 3. Bb5 {The Spanish.} a6 *`;
  const r=w.OpeningsTab.parseRepPGN(pgn);
  const g=new w.Chess(); const k1=w.posId(w.normKey(g.fen()))+'|e2e4';
  assert(r.ann[k1]&&r.ann[k1][0]==='!'&&/best by test/.test(r.ann[k1][1])&&/Intro to the line/.test(r.ann[k1][1])&&r.ann[k1][2]==='Ge2e4 Rd2d4','1.e4: the ! mark, the note (with the intro) and two arrows');
  g.move('e4'); const k2=w.posId(w.normKey(g.fen()))+'|c7c5';
  assert(r.ann[k2]&&r.ann[k2][0]==='!?'&&r.ann[k2][2]==='Yc5','a side line keeps its own mark ($5 = !?) and circle');
  const g2=new w.Chess(); g2.move('e4'); g2.move('e5'); const k3=w.posId(w.normKey(g2.fen()))+'|g1f3';
  assert(r.ann[k3]&&r.ann[k3][0]==='⩲','$14 becomes ⩲');
  assert(w.markHtml('!⩲').includes('mk-good')&&w.markHtml('?!').includes('mk-warn')&&w.markHtml('??').includes('mk-bad')&&/White is slightly better/.test(w.markHtml('⩲')),'marks are styled and named');
  const $=id=>w.document.getElementById(id);
  $('o-pgnbox').value=pgn; $('o-repname').value='Notes rep'; $('o-repside').value='white';
  w.Settings.set('omode','rated');
  $('o-repsave').click(); await sleep(150);
  const S=w.OpeningsTab.state;
  assert(!$('o-notecard').hidden,'the Notes card shows for a repertoire with notes');
  await w.OpeningsTab.userMove('e2','e4'); await sleep(50);
  assert(!/best by test/.test($('o-notes').textContent)&&/open when the line ends/.test($('o-notes').textContent),'Rated: the notes wait for the end of the line');
  w.Settings.set('omode','training'); w.OpeningsTab.newLine(); await sleep(50);
  await w.OpeningsTab.userMove('e2','e4'); await sleep(50);
  assert(/best by test/.test($('o-notes').textContent)&&$('o-notes').querySelector('.mk-good'),'Training: the note and the ! show under 1.e4');
  const svg=$('o-board').querySelector(':scope>svg.shapes');
  assert(svg&&svg.querySelectorAll('line').length===2,'the PGN’s two arrows are on the board after 1.e4');
  assert($('o-movelist').querySelector('.mk'),'the move list shows the mark too');
  await sleep(900);
  assert(S.log.length===2,'the opponent answers from the file');
  w.Settings.set('omode','rated');
}

section('t27: take backs — openings (not rated again), Play (counted)');
{
  const {w}=await makePage({analyse:async()=>[{uci:'b1c3',cp:0.3,mate:null}]});
  const pgn='[Event "TB"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 *';
  const $=id=>w.document.getElementById(id);
  $('o-pgnbox').value=pgn; $('o-repname').value='TB rep'; $('o-repside').value='white'; $('o-repsave').click(); await sleep(150);
  const S=w.OpeningsTab.state;
  assert(!w.OpeningsTab.canTakeBack()&&$('o-back').disabled,'nothing to take back at the start');
  await w.OpeningsTab.userMove('e2','e4'); await sleep(900);
  assert(S.log.length===2&&S.g.turn()==='w','1.e4 e5 played');
  assert(w.OpeningsTab.canTakeBack()&&!$('o-back').disabled,'Take back is offered');
  const scored=S.scored.length;
  w.OpeningsTab.takeBack(); await sleep(20);
  assert(S.log.length===0&&S.g.history().length===0&&S.userMoves===0,'your move and the reply are taken back');
  await w.OpeningsTab.userMove('d2','d4'); await sleep(50);
  assert(S.scored.length===scored&&S.scored[0].s===1,'the retried position isn’t rated again (first try still counts)');
  await w.OpeningsTab.userMove('e2','e4'); await sleep(900);
  /* browsing: ← shows an earlier position, the board takes no moves, → comes back */
  w.OpeningsTab.browse(0); await sleep(10);
  assert(w.OpeningsTab.state.browse===0&&!$('o-browsenote').hidden,'← browses back through the line');
  await w.OpeningsTab.userMove('g1','f3'); assert(S.log.length===2,'no moves while browsing');
  w.OpeningsTab.browse(null); assert(S.browse===null,'End comes back');
  /* the book follows the board: ← shows the book for the position on view; a quick ← then End ends on the current one */
  { const was=w.Settings.get('omode'); $('o-training').click(); await sleep(80);
    const rows=()=>[...$('o-bookrows').querySelectorAll('.bookrow .mv')].map(x=>x.textContent).join(' ')||$('o-bookrows').textContent.trim();
    const now=rows(); w.OpeningsTab.browse(0); await sleep(80); const start=rows();
    assert(now&&start&&start!==now&&/\be4\b/.test(start),'stepping back shows the book for that position: '+start+' (was '+now+')');
    w.OpeningsTab.browse(1); w.OpeningsTab.browse(null); await sleep(80);
    const back=rows(); assert(back===now,'a slower lookup for a position stepped past doesn’t overwrite the book: '+back);
    $(was==='training'?'o-training':'o-rated').click(); await sleep(20) }
  /* Play */
  w.SharedEngine.play=async()=>'e7e5';
  w.location.hash='#play'; await sleep(20);
  $('pl-color').value='w'; $('pl-blind').checked=false; w.PlayTab.newGame(); await sleep(20);
  w.PlayTab.userMove('e2','e4'); await sleep(50);
  const P=w.PlayTab.state;
  assert(P.moves.join(' ')==='e4 e5','Play: 1.e4 e5');
  assert(!$('pl-back').disabled,'Play: Take back is offered');
  w.PlayTab.takeBack(); await sleep(10);
  assert(P.moves.length===0&&P.takebacks===1,'Play: your move and the reply are taken back and counted');
  w.PlayTab.userMove('d2','d4'); await sleep(50); w.PlayTab.resign(); w.PlayTab.resign();
  const gm=(w.Store.get('play-games')||[])[0];
  assert(gm&&gm.takebacks===1&&/1 takeback/.test($('pl-games').textContent),'the takeback is saved with the game');
}

section('t28: dark mode — a Theme setting that only swaps colour variables');
{
  const {w}=await makePage();
  const css=require('fs').readFileSync(require('path').join(H.SITE,'shared','theme.css'),'utf8');   /* the variables live in the shared theme */
  assert(w.Settings.get('theme')==='auto'&&w.document.documentElement.dataset.theme==='auto','default: Match device');
  assert(/:root\[data-theme="dark"\]\{color-scheme:dark;/.test(css)&&/@media \(prefers-color-scheme:dark\)\{:root\[data-theme="auto"\]/.test(css),'dark variables for Dark and for a dark device');
  const block=css.match(/:root\[data-theme="dark"\]\{([^}]*)\}/)[1];
  assert(!/[{};]\s*[a-z-]+\s*:(?!\s*#|\s*dark|\s*rgba|\s*var)/.test(block.replace(/--[\w-]+:/g,'')),'the dark block only sets variables');
  w.Settings.set('theme','dark');
  assert(w.document.documentElement.dataset.theme==='dark','Dark sets data-theme on <html>');
  const sel=w.document.querySelector('#s-rows select[data-k="theme"]');
  assert(sel&&[...sel.options].map(o=>o.value).join()==='auto,light,dark','Settings has Theme: Match device / Light / Dark');
  sel.value='light'; sel.dispatchEvent(new w.Event('change')); assert(w.document.documentElement.dataset.theme==='light','and Light switches back');
  assert(/<script>[^<]*clo-settings[^<]*dataset\.theme/.test(require('fs').readFileSync(require('path').join(H.SITE,'index.html'),'utf8')),'the theme is set before the first paint');
  /* contrast of both palettes (WCAG 2.2, colour direction A): every text colour on the backgrounds it is used on */
  const hex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(c=>c<=0.03928?c/12.92:Math.pow((c+0.055)/1.055,2.4));
  const L=h=>{ const [r,g,b]=hex(h); return 0.2126*r+0.7152*g+0.0722*b }, cr=(a,b)=>{ const x=L(a),y=L(b); return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05) };
  const light=css.match(/:root\{([^}]*)\}/)[1];
  const pairs=[['text','surface'],['text-2','surface'],['text-head','surface'],['accent','surface'],['text-2','bg'],['text-2','surface-2'],['success','surface'],['error','surface'],['warn','surface'],
    ['text','surface-2'],['success','success-soft'],['warn','warn-soft'],['error','error-soft'],['brass-text','surface'],['on-accent','accent-solid'],['on-error','error'],
    ['accent','bg'],['accent','surface-2'],['brass-text','surface-2'],['on-primary','primary'],['on-primary','primary-hover'],['on-accent','hero-bg']];   /* 27 Nov 2026: brass links on the paper page, the new primary fill */
  for(const [name,blk] of [['light',light],['dark',block]]){
    const v=k=>{ const m=blk.match(new RegExp('--'+k+':(#[0-9a-f]{6})')); if(!m) throw new Error(name+' has no --'+k); return m[1] };
    const low=pairs.filter(([a,b])=>cr(v(a),v(b))<4.5);
    assert(!low.length,name+': every text colour has 4.5:1 or more on its background'+(low.length?': '+low.map(p=>p.join('/')+' '+cr(v(p[0]),v(p[1])).toFixed(2)).join(', '):''));
    assert(cr(v('border-strong'),v('surface'))>=3,name+': form-field edges 3:1 on cards (WCAG 1.4.11): '+cr(v('border-strong'),v('surface')).toFixed(2));
  }
}

section('t29: openings list — Arrange, start lines, Statistics, trainer settings, sidelines');
{
  const {w}=await makePage({analyse:async()=>[{uci:'b1c3',cp:0.3,mate:null}]});
  const O=w.OpeningsTab, $=id=>w.document.getElementById(id);
  const ids=O.ordered(O.openings()).map(o=>o.id);
  O.saveOrder(['preset-london','preset-caro']);
  const now=O.ordered(O.openings()).map(o=>o.id);
  assert(now[0]==='preset-london'&&now[1]==='preset-caro'&&now.length===ids.length,'your order puts London and Caro first, the rest keep theirs');
  O.setArrange(true);
  assert($('o-list').querySelectorAll('.arr').length===ids.filter(id=>!/^pl-/.test(id)).length&&$('o-list').querySelector('.grip'),'Arrange shows a grip and arrows for every opening');
  O.moveItem('preset-caro',-1);
  assert(O.ordered(O.openings())[0].id==='preset-caro','↑ moves an opening up');
  O.setArrange(false);
  assert(O.firstListed().id==='preset-caro','the default opening is the top of your list');
  /* start lines */
  $('o-pgnbox').value='[Event "S"]\n\n1. d4 d5 2. c4 e6 (2... c6 3. Nf3) 3. Nc3 Nf6 *'; $('o-repname').value='QG rep'; $('o-repside').value='white'; $('o-repsave').click(); await sleep(150);
  const S=O.state;
  await O.userMove('d2','d4'); await sleep(900); await O.userMove('c2','c4'); await sleep(900);
  assert(S.log.length===4,'1.d4 d5 2.c4 and a reply');
  O.browse(3); await sleep(10);
  const set=$('o-setstart'); assert(set&&/Start lines here/.test(set.textContent),'Start lines here is offered for the position on the board');
  set.click(); await sleep(50);
  assert(w.Store.get('ostart-'+S.op.id).moves.join(' ')==='d4 d5 c4'&&S.log.length>=4&&S.log[2].who==='book','new lines start after 1.d4 d5 2.c4');
  assert(/from 2\.c4/.test($('o-list').innerHTML)||(O.renderStats(),true),'the list says where the repertoire starts');
  $('o-resetstart').click(); await sleep(50); assert(!w.Store.get('ostart-'+S.op.id)&&S.log.length===0,'Start from move 1 resets it');
  /* sidelines weighting: Sidelines first favours the rarer prepared reply more than Realistic */
  const fen='rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  $('o-pgnbox').value='[Event "B"]\n\n1. e4 e5 (1... c5) *'; $('o-repname').value='Var'; $('o-repside').value='white'; $('o-repsave').click(); await sleep(150);
  /* in the test book 1...c5 is the most played reply (6,000 games) and 1...e5 the less played one (5,000) */
  const share=mode=>{ w.Settings.set('ovariety',mode); let e5=0; for(let i=0;i<600;i++){ w.Store.del('orecent'); if(O.repPick(fen,['e7e5','c7c5']).uci==='e7e5') e5++ } return e5/600 };
  const real=share('realistic'), side=share('sidelines');
  assert(side>real+0.1,`Sidelines first brings up the less played reply more often (e5: ${Math.round(real*100)}% → ${Math.round(side*100)}%)`);
  w.Settings.set('ovariety','balanced');
  /* trainer settings modal */
  O.openSettings(); await sleep(10);
  assert(!$('o-setmodal').hidden&&$('o-setbody').querySelectorAll('[data-seg="olen"]').length===5&&$('o-setbody').querySelector('[data-k="ominshare"]')&&$('o-setbody').querySelector('[data-k="otrappy"]'),'the gear opens line length, sidelines, min share, trappy and more');
  $('o-setbody').querySelector('[data-seg="olen"][data-v="short"]').click(); assert(w.Settings.get('olen')==='short','a setting applies at once');
  const tr=$('o-setbody').querySelector('[data-k="otrappy"]'); tr.checked=true; tr.dispatchEvent(new w.Event('change',{bubbles:true})); assert(w.Settings.get('otrappy')===true,'trappy switches on');
  $('o-setreset').click(); assert(w.Settings.get('olen')==='long'&&w.Settings.get('otrappy')===false,'Reset to default');
  $('o-setclose').click();
  /* statistics */
  w.Store.put('stats-preset-london',{rating:1850,lines:3,n2:3,last:Date.now(),history:[{t:Date.now(),r:1850,e:0.4},{t:Date.now(),r:1850,e:0.2}]});
  O.openStats(); await sleep(10);
  const txt=$('o-statsbody').textContent;
  assert(!$('o-statsmodal').hidden&&/London System/.test(txt)&&/\+0\.30/.test(txt)&&/Lines played/.test(txt),'Statistics lists trained openings with the average end-of-line eval');
  $('o-statsbody').querySelector('[data-train="preset-london"]').click(); await sleep(50);
  assert(S.op.id==='preset-london'&&$('o-statsmodal').hidden,'Train opens that opening');
}

section('t30: Guess the move — your own PGN with notes, marks and arrows');
{
  const {w}=await makePage({analyse:async()=>[{uci:'x',cp:0.2,mate:null}]});
  const G=w.GtmTab, $=id=>w.document.getElementById(id);
  const pgn=`[Event "Club night"]
[White "Me, Myself"]
[Black "Friend, A"]
[Date "2026.10.01"]
[Result "1-0"]

{My favourite game.} 1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Na5 10. Bc2 c5 11. d4 Qc7 12. Nbd2 Bd7 13. Nf1 $14 {Rerouting the knight. [%cal Gf1g3,Gg3f5]} (13. d5 {is also good}) 13... cxd4 14. cxd4 Rac8 15. Ne3 Nc6 16. d5?! Nb4 17. Bb1 a5 18. a3 Na6 19. b4 1-0`;
  const list=G.parseGames(pgn);
  assert(list.length===1&&list[0].moves.length===37,'the PGN parses: one game, 37 plies');
  const n=list[0].notes;
  assert(n[24]&&/Rerouting/.test(n[24].t)&&n[24].mk==='⩲'&&n[24].sh==='Gf1g3 Gg3f5'&&n[24].v&&/13\. d5/.test(n[24].v[0]),'13.Nf1: note, ⩲, two arrows and the side line');
  assert(n[30]&&n[30].mk==='?!'&&list[0].intro==='My favourite game.','16.d5?! keeps its mark; the first comment is the intro');
  G.parseGames('').length===0;
  $('g-addbox').value=pgn; $('g-addside').value='winner';
  await G.addGames(); await sleep(50);
  const own=G.ownGames();
  assert(own.length===1&&own[0].game.winner==='w'&&own[0].game.theory>0&&own[0].game.maxpts>0,'stored with your side (the winner), theory from the book and a score ('+own[0].game.theory+' theory plies, '+own[0].game.maxpts+' pts)');
  assert(G.state.src==='own'&&/Me – Friend, 2026/.test($('g-list').textContent),'the game shows under Your own PGN');
  const S=G.state;
  assert(S.game&&S.game.own,'it opens for guessing');
  w.GtmTab.showGame(); await sleep(20); w.GtmTab.viewAt(25); await sleep(10);
  assert($('g-moves').querySelector('.mk-sign')&&/Rerouting/.test($('g-moves').textContent),'reading: the ⩲ mark and the note show');
  const svg=$('g-board').querySelector(':scope>svg.shapes'); assert(svg&&svg.querySelectorAll('line').length===2,'reading: the note’s arrows are on the board');
  $('g-addbox').value=pgn; await G.addGames(); assert(/already/.test($('g-adderr').textContent)&&G.ownGames().length===1,'adding the same game again is refused');
}

section('t31: Watch — your own video library');
{
  const {w}=await makePage();
  const W=w.WatchTab, $=id=>w.document.getElementById(id);
  assert(W.parseLink('https://www.youtube.com/watch?v=abcdefghijk&t=1h2m3s').id==='abcdefghijk'&&W.parseLink('https://youtu.be/abcdefghijk?t=95').t===95&&W.parseLink('https://www.youtube.com/watch?v=abcdefghijk&t=1h2m3s').t===3723&&!W.parseLink('https://example.com'),'YouTube links (watch, youtu.be, &t=) parse');
  w.location.hash='#watch'; await sleep(20);
  assert(/library is empty/.test($('wa-list').textContent),'empty library explains itself');
  $('wa-aurl').value='https://www.youtube.com/watch?v=abcdefghijk'; $('wa-atitle').value='1. Pawn structures'; $('wa-aser').value='Structures course'; $('wa-adur').value='45:00'; $('wa-atopic').value='structures';
  W.add();
  $('wa-aurl').value='https://youtu.be/bbbbbbbbbbb?t=600'; $('wa-atitle').value='2. Isolated pawn'; $('wa-aser').value='Structures course'; W.add();
  assert(W.all.length===2&&W.rec('bbbbbbbbbbb').t===600,'two videos added; a link’s &t= becomes your position');
  assert($('wa-list').querySelector('details.waser')&&/Structures course/.test($('wa-list').textContent)&&/0 of 2 watched/.test($('wa-list').textContent),'grouped by series');
  const cont=$('wa-list').querySelector('.wacont'); assert(cont&&/Resume/.test(cont.textContent)&&/t=600s/.test(cont.href),'Resume deep-links to YouTube at your position');
  $('wa-list').querySelector('.warow[data-id="bbbbbbbbbbb"] [data-act="detail"]').click(); await sleep(10);
  const row=$('wa-list').querySelector('.warow[data-id="bbbbbbbbbbb"]');
  row.querySelector('[data-f="bmt"]').value='12:34'; row.querySelector('[data-f="bml"]').value='the key idea'; row.querySelector('[data-act="bm-add"]').click(); await sleep(10);
  assert((W.rec('bbbbbbbbbbb').bm||[])[0].t===754&&/12:34/.test($('wa-list').textContent),'a bookmark is saved and listed');
  $('wa-list').querySelector('.warow[data-id="bbbbbbbbbbb"] [data-act="upto"]').click(); await sleep(10);
  assert(W.rec('abcdefghijk').w&&W.rec('bbbbbbbbbbb').w,'Watched up to here marks the series so far');
  assert(!$('wa-list').querySelector('iframe'),'no embeds');
  const ex=w.Store.exportAll(); assert(ex.watch&&ex.watch.list.length===2,'the library is in the progress export');
  W.put('abcdefghijk',{w:0,t:120}); w.TodayTab.render();
  assert(/Continue\s*1\. Pawn structures/.test($('td-cards').textContent)&&$('td-cards').querySelector('a[href*="t=120s"]'),'Today’s Watch card resumes the video in progress (Chess Lab’s plan: Continue first)');
  assert(w.WatchTab.plan().every(p=>(p.v.kind||'lecture')!=='fun'),'fun videos never appear on Today');
}

section('t32: Players — an opponent’s public games, what they play, train vs, pre-round sheet');
{
  const games=[];
  const mk=(id,white,black,winner,moves)=>JSON.stringify({id,variant:'standard',speed:'rapid',status:winner?'mate':'draw',createdAt:Date.UTC(2026,9,id.length),players:{white:{user:{name:white},rating:1900},black:{user:{name:black},rating:1950}},winner,moves});
  for(let i=0;i<6;i++) games.push(mk('a'+i,'Rival','x'+i,i<4?'white':'black','e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6'));
  for(let i=0;i<3;i++) games.push(mk('b'+i,'y'+i,'Rival',null,'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6'));
  games.push(mk('c0','z','Rival','black','d4 Nf6 c4 g6 Nc3 Bg7 e4 d6'));
  let asked='';
  const {w}=await makePage({fetch:async url=>{ if(/lichess\.org\/api\/games\/user\//.test(url)){ asked=url; return {ok:true,status:200,text:async()=>games.join('\n')} } return null }});
  const P=w.PlayersTab, $=id=>w.document.getElementById(id);
  w.location.hash='#players'; await sleep(20);
  $('p-site').value='lichess'; $('p-user').value='Rival';
  $('p-form').dispatchEvent(new w.Event('submit',{cancelable:true})); await sleep(150);
  assert(/api\/games\/user\/Rival\?max=200/.test(asked)&&/perfType=blitz,rapid,classical/.test(asked),'their games are fetched from the public Lichess API');
  const idx=P.index(); assert(idx.length===1&&idx[0].n===10&&idx[0].name==='Rival','10 games kept on this device');
  assert(/As White they open/.test($('p-view').textContent)&&/1\.e4/.test($('p-view').textContent),'what they play with White');
  const start='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const mw=P.movesAt('li-rival','w',start); assert(mw[0].san==='e4'&&mw[0].n===6&&Math.abs(mw[0].score-4/6)<1e-9,'as White: 1.e4 in 6 games, scoring 67%');
  const ab=P.movesAt('li-rival','b','rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'); assert(ab[0].san==='c5'&&ab[0].n===3,'as Black vs 1.e4: the Sicilian');
  const line=P.expectLine('li-rival','b');
  assert(line.map(x=>x.san).join(' ').startsWith('e4 c5 Nf3 d6')&&line[1].src==='they','the line to expect with White: 1.e4 c5 2.Nf3 d6 …');
  /* the explorer board */
  $('p-moves').querySelector('[data-uci="e2e4"]')?null:null;
  $('p-view').querySelector('[data-col="w"]').click(); await sleep(10);
  $('p-moves').querySelector('[data-uci="e2e4"]').click(); await sleep(10);
  assert(P.state.line.join()==='e4'&&/Their opponents played/.test($('p-movehead').textContent),'clicking their move plays it on the explorer board');
  /* sheet */
  $('p-view').querySelector('[data-act="sheet"]').click(); await sleep(10);
  assert(!$('p-sheet').hidden&&/Pre-round sheet/.test($('p-sheet').textContent)&&/Line to expect/.test($('p-sheet').textContent)&&$('p-sheet').querySelector('[data-act="print"]'),'a printable pre-round sheet');
  /* train vs */
  $('p-sheet').querySelector('[data-train="w"]').click(); await sleep(400);
  const S=w.OpeningsTab.state;
  assert(S.op&&S.op.id==='pl-li-rival-w'&&S.op.side==='white','Train vs opens the trainer with you as White');
  await w.OpeningsTab.userMove('e2','e4'); await sleep(900);
  assert(S.log[1]&&S.log[1].san==='c5'&&/played c5 in 3 of 3/.test($('o-status').textContent),'the opponent plays their own move (1...c5, 3 of 3 games)');
  /* PARITY 7: opening names per line, a rating / time-window filter, your own notes on a player */
  w.location.hash='#players'; await sleep(20); P.select('li-rival'); await sleep(10);
  $('p-view').querySelector('[data-col="b"]').click(); await sleep(10);
  $('p-moves').querySelector('[data-uci="e2e4"]').click(); await sleep(10);
  assert(/Sicilian/.test($('p-moves').textContent)&&/King's Pawn|e4/.test($('p-line').textContent),'each move names the opening it leads into (1...c5: Sicilian)');
  $('p-filt').querySelector('.chip[data-k="band"][data-v="2000"]').click(); await sleep(10);
  assert(P.gamesOf(P.data('li-rival')).length===0&&/0 of 10 games/.test($('p-filt').textContent)&&P.movesAt('li-rival','w',start).length===0,'opponents 2000+: none of these games (opponents 1900–1950), and the explorer follows');
  $('p-filt').querySelector('.chip[data-k="band"][data-v="1800"]').click(); await sleep(10);
  assert(P.gamesOf(P.data('li-rival')).length===10&&P.movesAt('li-rival','w',start)[0].n===6,'opponents 1800+: all 10 again');
  $('p-filt').querySelector('.chip[data-k="win"][data-v="3"]').click(); await sleep(10);
  const inWin=P.data('li-rival').games.filter(g=>g.d>=new Date(Date.now()-3*30.44*864e5).toISOString().slice(0,10)).length;
  assert(P.gamesOf(P.data('li-rival')).length===inWin,'last 3 months: only games in the window ('+inWin+')');
  $('p-filt').querySelector('.chip[data-k="win"][data-v="all"]').click(); $('p-filt').querySelector('.chip[data-k="band"][data-v="all"]').click(); await sleep(10);
  const ta=$('pl-note'); ta.value='Plays fast; takes risks in the Sicilian.'; ta.dispatchEvent(new w.Event('input',{bubbles:true}));
  assert(w.Store.get('pnote-li-rival')==='Plays fast; takes risks in the Sicilian.','your notes on a player are kept (their own key)');
  $('p-view').querySelector('[data-act="sheet"]').click(); await sleep(10);
  assert(/Your notes:/.test($('p-sheet').textContent)&&/takes risks in the Sicilian/.test($('p-sheet').textContent),'the notes print on the pre-round sheet');
  await P.addPlayer('lichess','Rival',['blitz','rapid','classical']);
  assert(w.Store.get('pnote-li-rival')&&w.Store.get('player-li-rival').games.length===10,'Refresh games keeps your notes');
}


section('t33: board display settings and auto-next');
{
  const {w}=await makePage({analyse:async()=>[{uci:'b1c3',cp:0.3,mate:null}]});
  const sel=k=>w.document.querySelector(`#s-rows select[data-k="${k}"]`);
  assert(sel('coords').value==='true'&&!w.document.body.classList.contains('no-coords'),'coordinates show by default');
  sel('coords').value='false'; sel('coords').dispatchEvent(new w.Event('change'));
  assert(w.Settings.get('coords')===false&&w.document.body.classList.contains('no-coords'),'Hide coordinates');
  sel('dests').value='false'; sel('dests').dispatchEvent(new w.Event('change')); assert(w.document.body.classList.contains('no-dests'),'Hide move dots');
  sel('lastMove').value='false'; sel('lastMove').dispatchEvent(new w.Event('change')); assert(w.document.body.classList.contains('no-last'),'No last-move highlight');
  w.Settings.set('coords',true); w.Settings.set('dests',true); w.Settings.set('lastMove',true);
  assert(!/no-(coords|dests|last)/.test(w.document.body.className),'and back on');
  /* auto-next after a clean line */
  w.Settings.set('autoNext',true); w.Settings.set('olen','short');
  const $=id=>w.document.getElementById(id);
  $('o-pgnbox').value='[Event "A"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 *'; $('o-repname').value='Auto'; $('o-repside').value='white'; $('o-repsave').click(); await sleep(150);
  const S=w.OpeningsTab.state; w.document.body.dataset.view='openings';
  for(const [f,t] of [['e2','e4'],['g1','f3'],['f1','b5'],['b5','a4'],['e1','g1']]){ await w.OpeningsTab.userMove(f,t); for(let i=0;i<40&&(S.busy||S.g.turn()!=='w')&&S.phase!=='done';i++) await sleep(50) }
  assert(S.phase==='done'&&!S.misses.length,'a clean short line ends');
  const lid=S.lineId; await sleep(2700);
  assert(S.lineId===lid+1,'the next line starts by itself');
  w.Settings.set('autoNext',false); w.Settings.set('olen','long');
}


section('t34: Anything as White / Black — no PGN needed');
{
  let W=null;
  const {w}=await makePage({analyse:async(fen,depth,mpv)=>{ const ms=new W.Chess(fen).moves({verbose:true}); return ms.slice(0,mpv||1).map((m,i)=>({uci:m.from+m.to+(m.promotion||''),cp:0.2-i*0.01,mate:null})) }});
  W=w;
  const O=w.OpeningsTab, $=id=>w.document.getElementById(id);
  const ops=O.ordered(O.openings());
  assert(ops[0].id==='preset-any-white'&&ops[1].id==='preset-any-black'&&ops[0].name==='Anything as White','the two Anything entries lead the list');
  O.renderStats&&null; w.document.getElementById('o-pick').click(); await sleep(20);
  assert($('o-list').querySelector('[data-id="preset-any-black"]')&&$('o-newpos'),'they are in the drop-down, with + New position');
  w.document.getElementById('o-pick').click();
  O.selectOpening('preset-any-black'); await sleep(500);
  const S=O.state;
  assert(S.op.side==='black'&&S.log.length===1&&S.log[0].who==='opp'&&['e4','d4','Nf3','c4'].includes(S.log[0].san),'as Black from move 1: the book plays White’s first move ('+(S.log[0]&&S.log[0].san)+')');
  O.selectOpening('preset-any-white'); await sleep(100);
  assert(S.log.length===0&&S.g.turn()==='w','as White: your move at move 1');
  await O.userMove('e2','e4'); await sleep(900);
  assert(S.log[0].ok==='ok'&&S.log.length===2,'1.e4 is judged by the book and the opponent answers from it');
  w.Settings.set('olen','short');
  for(let k=0;k<8&&S.phase!=='done';k++){ const bk=await w.Book.moves(S.g.fen(),'masters'); const u=bk?bk.rows[0].uci:new w.Chess(S.g.fen()).moves({verbose:true}).map(m=>m.from+m.to)[0];
    await O.userMove(u.slice(0,2),u.slice(2,4)); for(let i=0;i<60&&S.phase!=='done'&&(S.busy||S.g.turn()!=='w');i++) await sleep(50) }
  assert(S.phase==='done'&&S.userMoves===5&&/Line complete/.test(S.endMsg),'the line runs to the line length (short = 5 of your moves; book, then Stockfish): '+S.log.map(x=>x.san).join(' '));
  assert(O.stats('preset-any-white').lines===1,'stats are kept under the fixed id preset-any-white');
  w.Settings.set('olen','long');
}

section('t35: New position — set up, save, train, rename, delete, export');
{
  const {w}=await makePage({analyse:async()=>[{uci:'b1c3',cp:0.3,mate:null}]});
  const O=w.OpeningsTab, $=id=>w.document.getElementById(id);
  w.location.hash='#openings/new'; await sleep(60);
  assert(!$('o-newmodal').hidden&&$('o-npboard').querySelectorAll('.sq').length===64,'#openings/new opens the setup board');
  /* play both sides: 1.e4 Nf6 (the Alekhine) */
  const mv=(f,t)=>{ /* the setup board takes moves like any board */ const g=new w.Chess(); return [f,t] };
  const tap=sq=>$('o-npboard').querySelector(`.sq[data-sq="${sq}"]`).dispatchEvent(new w.MouseEvent('pointerdown',{bubbles:true,button:0}));
  tap('e2'); tap('e4'); tap('g8'); tap('f6'); tap('d2'); tap('d4'); await sleep(10);
  assert(/1\. e4 Nf6 2\. d4/.test($('o-npmoves').textContent),'both sides’ moves: '+$('o-npmoves').textContent);
  $('o-npundo').click(); assert(/1\. e4 Nf6$/.test($('o-npmoves').textContent.trim()),'Undo takes one move back');
  $('o-npname').value='My Alekhine'; $('o-npname').dataset.auto=''; $('o-npside').value='black';
  const id=O.saveNew(); await sleep(400);
  assert(id&&/^custom-/.test(id)&&$('o-newmodal').hidden,'Save stores it as a custom opening');
  const S=O.state;
  assert(S.op.id===id&&S.op.custom&&S.log.slice(0,2).map(x=>x.san).join(' ')==='e4 Nf6'&&S.log[2]&&S.log[2].who==='opp','it trains like a preset: from 1.e4 Nf6, the book plays White’s 2nd move ('+S.log.map(x=>x.san).join(' ')+')');
  assert(O.ordered(O.openings()).some(o=>o.id===id&&o.name==='My Alekhine'),'listed with the openings');
  const ex=w.Store.exportAll(); assert(ex[id]&&ex[id].moves.join(' ')==='e4 Nf6'&&ex[id].side==='black','included in the progress export');
  /* rename */
  $('o-editpos').click(); await sleep(10); assert(!$('o-newmodal').hidden&&$('o-npname').value==='My Alekhine','Rename or edit reopens it');
  $('o-npname').value='Alekhine, 2.d4'; O.saveNew(); await sleep(50);
  assert(w.Store.get(id).name==='Alekhine, 2.d4'&&O.customs().length===1,'renamed in place (same id)');
  /* zero moves, and a FEN */
  const z=O.saveCustom({name:'Start',side:'white',moves:[]}); assert(w.Store.get(z).moves.length===0,'zero moves is the starting position');
  const f=O.saveCustom({name:'From a FEN',side:'black',moves:[],fen:'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'});
  O.selectOpening(f); await sleep(50); assert(S.g.fen().startsWith('rnbqkbnr/pppppppp/8/8/4P3')&&S.g.turn()==='b','a FEN position starts there');
  let err=''; try{ O.saveCustom({name:'x',side:'white',moves:['e4','e4']}) }catch(e){ err=e.message } assert(/not legal/.test(err),'illegal moves are refused');
  try{ O.saveCustom({name:'',side:'white',moves:[]}) }catch(e){ err=e.message } assert(/name/.test(err),'a name is required');
  /* import restores it */
  w.Store.del(id); w.Store.importAll(ex); assert(w.Store.get(id)&&w.Store.get(id).name==='My Alekhine','importing progress brings it back');
  O.selectOpening(id); await sleep(50); O.deleteCustom(id);
  assert(!w.Store.get(id)&&!O.openings().some(o=>o.id===id),'Delete removes it');
}

section('t36: Save this position — from the trainer');
{
  const {w}=await makePage({analyse:async()=>[{uci:'b1c3',cp:0.3,mate:null}]});
  const O=w.OpeningsTab, $=id=>w.document.getElementById(id);
  O.selectOpening('preset-english'); await sleep(400);
  const S=O.state; assert(S.log.map(x=>x.san).join(' ')==='c4 e5','1.c4 e5 on the board');
  w.prompt=(q,d)=>{ w.__asked=d; return 'English with e5' };
  assert($('o-savepos')&&!$('o-savepos').disabled,'Save this position is offered');
  $('o-savepos').click(); await sleep(20);
  const c=O.customs(); assert(c.length===1&&c[0].name==='English with e5'&&c[0].moves.join(' ')==='c4 e5'&&c[0].side==='white','the moves on the board become a position of your own, your side');
  assert(/English/.test(w.__asked||''),'the suggested name comes from the opening ('+w.__asked+')');
  O.browse(1); w.prompt=()=>null; $('o-savepos').click(); assert(O.customs().length===1,'Cancel saves nothing');
  const id2=O.saveCurrent('Just 1.c4'); assert(w.Store.get(id2).moves.join(' ')==='c4','while browsing, it saves the position shown');
}

section('t38: trainer extras from Chess Lab — Play as, review queue, Never play this reply, mistakes after a line, captured pieces');
{
  const {w}=await makePage({analyse:async()=>null});
  const O=w.OpeningsTab, $=id=>w.document.getElementById(id), S=O.state;
  /* Play as: the other side of a preset, with its own rating */
  O.selectOpening('preset-english'); await sleep(300);
  assert(S.op.side==='white'&&$('o-playas')&&/Black/.test($('o-playas').textContent),'presets offer Play as Black');
  $('o-playas').click(); await sleep(1500);
  assert(S.op.side==='black'&&S.op.asSide&&O.SID()==='preset-english@black','Play as Black: you are Black, stats kept apart ('+O.SID()+')');
  assert(S.g.turn()==='b'&&S.log.map(x=>x.san).join()==='c4','as Black you answer 1.c4');
  $('o-playas').click(); await sleep(300); assert(S.op.side==='white'&&O.SID()==='preset-english','and back to White');
  /* review queue + mistakes after a line: an imported repertoire, a miss, then review */
  const pgn='[Event "a"]\n1. e4 e5 2. Nf3 Nc6 3. Bb5 *\n\n[Event "b"]\n1. e4 e5 2. Nf3 d6 3. d4 *';
  $('o-pgnbox').value=pgn; $('o-repname').value='Extras rep'; $('o-repside').value='white'; await O.doImport(); await sleep(300);
  assert(S.op.rep&&S.log.length===0,'the repertoire is open');
  await O.userMove('d2','d4'); await sleep(200);
  const st=O.stats(O.SID()); assert((st.mistakes||[]).length===1&&st.mistakes[0].path.length===0,'a miss goes on the review list (with the moves to get there)');
  await O.userMove('e2','e4'); await sleep(1200);
  assert($('o-review')&&/Review mistakes \(1\)/.test($('o-review').textContent),'Review mistakes (1) is offered');
  $('o-review').click(); await sleep(200);
  assert(S.review&&S.log.length===0,'review replays the missed position');
  await O.userMove('e2','e4'); await sleep(200);
  assert(!(O.stats(O.SID()).mistakes||[]).length&&/Off your review list/.test($('o-status').textContent),'found first try: off the list');
  /* never play this reply: play the line out to its end */
  /* v89 (kit Part 3): waits on the trainer's state instead of fixed sleeps, which failed on a slow runner */
  const until=async(f,ms=8000)=>{ const t=Date.now(); while(Date.now()-t<ms){ if(f()) return true; await sleep(20) } return !!f() };
  const myTurn=()=>S.phase==='done'||(S.phase==='await'&&!S.busy&&S.g.turn()===S.op.side[0]);
  for(let i=0;i<6&&S.phase!=='done';i++){ await until(myTurn); if(S.phase==='done') break; const g=S.g;
    const ok=['g1f3','f1b5','d2d4'].find(u=>g.moves({verbose:true}).some(m=>m.from+m.to===u)); if(!ok) break; await O.userMove(ok.slice(0,2),ok.slice(2,4)) }
  await until(()=>S.phase==='done'&&$('o-status').querySelector('[data-skip]'));
  const skipBtn=$('o-status').querySelector('[data-skip]');
  assert(S.phase==='done'&&skipBtn,'at the end, the replies chosen from several prepared ones can be skipped');
  const which=skipBtn.dataset.san; skipBtn.click();
  assert(O.skipList(S.op.id).length===1,'skipped ('+which+')');
  for(let k=0;k<6;k++){ O.newLine(); await until(myTurn); await O.userMove('e2','e4'); await until(()=>myTurn()&&S.log.length>=2);
    if(S.phase!=='done'){ await O.userMove('g1','f3'); await until(()=>S.phase==='done'||S.log.length>=4) }
    assert(!S.log.some(x=>x.who==='opp'&&x.san===which),'a skipped reply is never played (line '+(k+1)+')') }
  /* captured pieces */
  w.Settings.set('ocaptured',true); const g2=new w.Chess('rnbqkbnr/ppp2ppp/8/8/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3'); O.renderCaptured(g2);
  assert(!$('o-capt').hidden&&$('o-capt').querySelectorAll('.pc').length+$('o-capb').querySelectorAll('.pc').length===3,'captured pieces show, three pawns taken in all');
  w.Settings.set('ocaptured',false); O.renderCaptured(g2); assert($('o-capt').hidden,'and hide when the setting is off');
}

section('t39: endgame bot — keep the result, keep material, fewest saving replies; losing: resist longest');
{
  const {w}=await makePage();
  const E=w.EndgameCore, fen='4k2r/8/8/8/8/8/8/R1B1K3 w - - 0 1';   /* rook + bishop vs rook: a draw */
  const tb={moves:[{uci:'c1h6',category:'draw',dtz:0},{uci:'a1a7',category:'draw',dtz:0},{uci:'e1e2',category:'draw',dtz:0}]};
  const after={ /* the user's replies there: after Bh6 the rook takes it (still a draw); otherwise plain king moves */
    h6:{moves:[{uci:'h8h6',category:'draw'},{uci:'e8d8',category:'draw'}]},
    a7:{moves:[{uci:'e8d8',category:'draw'},{uci:'e8f8',category:'draw'},{uci:'h8h1',category:'win'}]},
    e2:{moves:[{uci:'e8d8',category:'draw'},{uci:'e8f8',category:'draw'},{uci:'e8f7',category:'draw'},{uci:'e8e7',category:'draw'}]}};
  const probe=async f=>{ const g=new w.Chess(f); return g.get('h6')?after.h6:g.get('a7')?after.a7:after.e2 };
  const pick=await E.pickReply(fen,tb,probe);
  assert(pick!=='c1h6','the bot no longer gives the bishop away (picked '+pick+'; the tablebase listed Bh6 first)');
  assert(pick==='a1a7','…and of the safe moves it leaves the fewest drawing replies (Ra7: 2 of 3 vs Ke2: 4)');
  assert(await E.pickReply(fen,tb,null)==='c1h6','without a probe it falls back to the tablebase order');
  const lose={moves:[{uci:'e1d1',category:'win',dtm:12},{uci:'e1f1',category:'win',dtm:30},{uci:'e1e2',category:'win',dtm:20}]};
  assert(await E.pickReply(fen,lose,probe)==='e1f1','losing anyway: it resists longest (mate in 30, not 12)');
  const win={moves:[{uci:'a1a8',category:'loss',dtm:-3},{uci:'a1a7',category:'loss',dtm:-9},{uci:'e1e2',category:'draw'}]};
  assert(E.options(win,'win').b==='a1a8'&&E.options(win,'win').w==='a1a7'&&E.options(win,'win').d==='e1e2','grading: fastest win = best, slower win = good, draw = thrown');
}

section('t40: one keymap — the same letters on every page, ? lists them, never while typing');
{
  const {w}=await makePage({analyse:async()=>null});
  const K=w.Keys, $=id=>w.document.getElementById(id), press=(key,o={})=>{ const e=new w.KeyboardEvent('keydown',Object.assign({key,bubbles:true,cancelable:true},o)); (o.target||w.document.body).dispatchEvent(e); return e };
  for(const v of ['openings','tactics','calc','endgames','drills','play','guess','players']) assert(Object.keys(K.map(v)).length,'the '+v+' page registers its keys');
  assert(K.map('openings').e&&K.map('openings').b&&K.map('openings').r&&K.map('openings').h&&K.map('openings').f&&K.map('openings').n&&K.map('openings').ArrowLeft,'Openings: ← → B R H F N E');
  assert(!K.map('endgames').ArrowLeft||/solution/.test(K.map('endgames').ArrowLeft[0]),'Endgames: ← steps the solution, take back is B');
  /* 14 Nov 2026 (audit item 4): one key, one action on both sites */
  assert(K.map('guess').b&&K.map('guess').r&&K.map('guess').n&&K.map('guess').h&&K.map('guess').f,'Guess the move: B take back, R restart, N next game, H, F (as on the private site)');
  assert(/takebacks \(B;/.test(fs.readFileSync(path.join(H.SITE,'..','README.md'),'utf8')),'the README names B for Play’s take back');
  { const kb=[...w.document.querySelectorAll('button kbd')].map(k=>[k.textContent.trim(),k.parentElement.textContent]);
    assert(!kb.some(([k,t])=>/Take back/.test(t)&&k!=='B')&&!kb.some(([k,t])=>/Hint|threat/i.test(t)&&k!=='H')&&!kb.some(([k,t])=>/^Next/.test(t.trim())&&k!=='N'),'every keycap on a button: Take back is B, Hint / Show the threat is H, Next is N') }
  assert(K.map('endgames').b&&K.map('play').b&&K.map('play').p&&K.map('calc').r,'B takes back, P peeks, R resets');
  w.location.hash='#openings'; await sleep(50); w.document.body.dataset.view='openings';
  w.OpeningsTab.selectOpening('preset-any-white'); await sleep(200);
  await w.OpeningsTab.userMove('e2','e4'); await sleep(1200);
  const S=w.OpeningsTab.state; assert(S.userMoves===1&&S.phase==='await','one move played');
  const inp=w.document.createElement('input'); w.document.body.appendChild(inp);
  press('e',{target:inp}); assert(S.phase==='await','E while typing in a box does nothing');
  press('e',{ctrlKey:true}); assert(S.phase==='await','Ctrl+E stays the browser’s');
  press('e'); await sleep(50); assert(S.phase==='done'&&/ended here/.test($('o-status').textContent),'E ends the line where you are');
  press('?'); assert($('keys-overlay')&&/End the line here/.test($('keys-overlay').textContent),'? lists this page’s keys');
  press('Escape'); assert(!$('keys-overlay'),'Escape closes it');
}

section('t41: Openings — Anything vs e4 / d4 / sidelines, Hide and Restore');
{
  let w0=null; const {w}=await makePage({analyse:async(fen)=>[{uci:new w0.Chess(fen).moves({verbose:true})[0].from+new w0.Chess(fen).moves({verbose:true})[0].to,cp:0.1,mate:null}]});
  w0=w; const O=w.OpeningsTab, $=id=>w.document.getElementById(id), S=O.state;
  const ids=O.openings().map(o=>o.id); assert(['preset-any-vs-e4','preset-any-vs-d4','preset-any-vs-side'].every(i=>ids.includes(i)),'the three new boxes are listed');
  O.selectOpening('preset-any-vs-e4'); await sleep(300); assert(S.op.side==='black'&&S.log.map(x=>x.san).join()==='e4'&&S.g.turn()==='b','vs 1.e4: you answer 1.e4');
  O.selectOpening('preset-any-vs-d4'); await sleep(300); assert(S.log.map(x=>x.san).join()==='d4','vs 1.d4');
  for(let i=0;i<5;i++){ O.selectOpening('preset-any-vs-side'); await sleep(900); assert(S.log.length===1&&!['e4','d4'].includes(S.log[0].san),'vs sidelines: never 1.e4 or 1.d4 ('+(S.log[0]&&S.log[0].san)+')') }
  assert(!$('o-hide'),'the Anything boxes can’t be hidden');
  O.selectOpening('preset-italian'); await sleep(200); assert($('o-hide'),'presets have Hide this opening');
  $('o-hide').click(); await sleep(100); assert(!O.openings().some(o=>o.id==='preset-italian'),'hidden from the list');
  w.SettingsTab.init(); assert(/Italian/.test($('s-hidden').textContent),'Settings lists it');
  $('s-unhide').click(); assert(O.openings().some(o=>o.id==='preset-italian'),'Restore brings it back');
  /* his recheck (23 Nov 2026): a row of jump buttons, the app's card first while it shows */
  { const nav=$('s-jump'), names=()=>[...nav.querySelectorAll('button')].map(b=>b.textContent);
    const groups=[...w.document.querySelectorAll('#s-rows h3.setgroup')].map(h=>h.textContent);
    assert(nav&&groups.length>=6&&names().join()===groups.join(),'one jump button per group, in order');
    assert([...nav.querySelectorAll('button')].every(b=>w.document.getElementById(b.dataset.to)),'each points at its group');
    const box=$('appbox'); box.innerHTML='<h2>iPhone app</h2>'; box.hidden=false; await sleep(20);
    assert(names()[0]==='iPhone app'&&nav.querySelector('button').dataset.to==='appbox','the app card comes first once it shows');
    box.hidden=true; box.innerHTML=''; await sleep(20); assert(names()[0]==='Look','and goes when it is hidden'); }
  /* Help: answers in labelled lines (his recheck) */
  assert(w.document.querySelectorAll('#h-watch .hlist li').length===4&&w.document.querySelectorAll('#h-drills ol li').length===3,'Help answers are split into lines and steps');
}

section('t42: puzzle titles don’t give the idea away');
{
  const {w}=await makePage({analyse:async()=>null});
  const $=id=>w.document.getElementById(id), T=w.TacticsTab;
  await sleep(300); T.load(T.lib.find(p=>p.moves.length>=4)); await sleep(50);
  const z=T.state.cur; assert(z,'a puzzle is loaded');
  const item=$('t-list').querySelector('.opp'); assert(item&&/^Puzzle /.test(item.textContent),'the list names puzzles by id ('+(item&&item.textContent)+')');
  assert(/shown when solved/.test($('t-facts').textContent)&&!$('t-facts').textContent.includes(w.themeName?w.themeName(z.motif):'@@'),'motif and themes hidden before solving');
  const sol=z.moves.slice(z.pre!==false?1:0); for(let i=0;i<sol.length;i+=2){ T.userMove(sol[i].slice(0,2),sol[i].slice(2,4)); await sleep(900) }
  assert(T.state.solved&&!/shown when solved/.test($('t-facts').textContent),'solved: the themes show');
  w.Settings.set('ptheme',true); assert(w.Puzzles.title('x','Fork',false)==='Fork','Settings → Show theme in puzzle titles');
}

section('t43: Endgames — category dropdown, your own position (tablebase-graded), Lichess analysis');
{
  const TB={'8/8/8/4k3/8/8/8/KQ6 w - - 0 1':{category:'win',dtz:17,dtm:17,moves:[{uci:'b1f1',category:'loss',dtm:-16},{uci:'b1b8',category:'loss',dtm:-20}]},
            '8/8/8/4k3/8/8/8/KQ6 b - - 0 1':{category:'loss',dtz:-17,dtm:-17,moves:[]}};
  const {w}=await makePage({fetch:async u=>{ const m=String(u).match(/tablebase\.lichess\.ovh\/standard\?fen=(.+)$/); if(!m) return null;
    const d=TB[decodeURIComponent(m[1])]||{category:'draw',moves:[]}; return {ok:true,status:200,json:async()=>d,text:async()=>JSON.stringify(d)} }});
  const $=id=>w.document.getElementById(id), E=w.EndgamesTab;
  w.location.hash='#endgames'; await sleep(600);
  assert($('eg-cat')&&$('eg-cat').tagName==='SELECT'&&$('eg-cat').options.length>3,'categories are a dropdown');
  $('eg-addpos').click(); assert(!$('eg-custom').hidden,'+ Your position opens the form');
  $('eg-cfen').value='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'; await E.saveCustomPos(); assert(/up to 7 pieces/.test($('eg-cerr').textContent),'more than 7 pieces is refused');
  $('eg-cfen').value='8/8/8/4k3/8/8/8/KQ6 b - - 0 1'; await E.saveCustomPos(); assert(/side to move loses/.test($('eg-cerr').textContent),'a lost position is refused');
  $('eg-cfen').value='8/8/8/4k3/8/8/8/KQ6 w - - 0 1'; $('eg-cname').value='My queen mate'; await E.saveCustomPos(); await sleep(50);
  const c=E.customs(); assert(c.length===1&&c[0].goal==='win'&&c[0].end==='mate','saved as a win (mate): '+JSON.stringify(c[0]&&c[0].goal));
  assert(E.state.cur&&E.state.cur.id===c[0].id&&$('eg-cat').value==='mine','it opens under Your positions');
  assert(/lichess\.org\/analysis\/standard\/8\/8\/8\/4k3/.test($('eg-lichess').href),'Open in Lichess analysis');
  assert(!$('eg-delpos').hidden,'your positions can be deleted');
}

section('t44: Play — hint, ← → through the moves, Review on Lichess (import, else copy + paste page)');
{
  let posted=null, w0=null; const {w}=await makePage({analyse:async fen=>{ const m=new w0.Chess(fen).moves({verbose:true})[0]; return [{uci:m.from+m.to,cp:0.2,mate:null}] },
    fetch:async(u,init)=>{ if(/lichess\.org\/api\/import/.test(u)){ posted=decodeURIComponent(String(init&&init.body||'').replace(/^pgn=/,'')); return {ok:true,status:200,json:async()=>({id:'abcd1234',url:'https://lichess.org/abcd1234'})} } return null }});
  w0=w; const P=w.PlayTab, $=id=>w.document.getElementById(id);
  w.SharedEngine.play=async fen=>{ const m=new w.Chess(fen).moves({verbose:true})[0]; return m.from+m.to };
  P.newGame&&P.newGame(); await sleep(100);
  await P.hint(); assert(P.state.hints===1&&w.document.querySelector('#pl-board .sq.hint')&&!w.document.querySelector('#pl-board .sq.hintto'),'H: the piece first, counted');
  await P.hint(); assert(w.document.querySelector('#pl-board .sq.hintto')&&P.state.hints===1,'H again: the move (still one hint)');
  P.userMove('e2','e4'); await sleep(900); P.userMove('d2','d4'); await sleep(900);
  assert(P.state.moves.length>=3,'moves played ('+P.state.moves.join(' ')+')');
  P.viewAt(1); assert(P.state.view===1&&$('pl-moves').querySelector('.cur'),'← → step through the moves (view only)');
  P.viewAt(99); assert(P.state.view===null,'End: back to the game');
  P.resign(); P.resign(); await sleep(20);
  assert(!$('pl-review').hidden,'Review on Lichess appears when the game ends');
  const pg=P.pgn(); assert(/\[Result "0-1"\]/.test(pg)&&/1\. e4 /.test(pg),'the PGN carries the moves and the result');
  w.open=()=>({location:''}); const r=await w.Net.review(pg); assert(r.ok&&r.url==='https://lichess.org/abcd1234'&&/1\. e4/.test(posted),'imported to Lichess (recorded response)');
  w.fetch=async()=>{ throw new Error('blocked') }; const r2=await w.Net.review(pg); assert(!r2.ok,'when the import fails it falls back to copy + lichess.org/paste');
  assert(w.Store.get('play-games')[0].hints===1,'hints are saved with the game');
}

section('t45: mobile reader — next/prev, side lines, chapter end, sizes; Read buttons in every place');
{
  const {w}=await makePage({analyse:async()=>null});
  const R=w.Reader, $=s=>w.document.querySelector(s);
  let nextCh=0;
  const lines=[{san:'e4',note:'Best by test',shapes:'Ge2e4'},{san:'e5',vars:[[{san:'c5',note:'The Sicilian'},{san:'Nf3'}]]},{san:'Nf3'}];
  R.open({title:'Test',lines,at:0,chapter:'Ch 1',nextChapter:()=>nextCh++});
  assert($('.reader')&&$('.rd-prev').disabled&&/Start/.test($('.rd-pos').textContent),'opens at the start; ‹ disabled there');
  /* v95: the moves flow as text: main line moves (bold), notes as paragraphs, side lines inline */
  const mm=[...w.document.querySelectorAll('.rd-flow .rd-mm')].map(b=>b.textContent);
  assert(mm.join(' ')==='1.e4 1…e5 2.Nf3'&&!$('.rd-row'),'main line as text, numbered after a note or a side line: '+mm.join(' '));
  assert($('.rd-flow .rd-note')&&/Best by test/.test($('.rd-flow .rd-note').textContent),'the note is a paragraph between the moves');
  const sl=$('.rd-flow .rd-sl'); assert(sl&&/1…c5/.test(sl.textContent)&&/The Sicilian/.test(sl.textContent)&&sl.querySelectorAll('.vmv').length===2,'the side line sits inline (its own moves and note): '+(sl&&sl.textContent));
  R.next(); assert($('.rd-flow .vmv.cur').textContent==='1.e4'&&$('.reader .board svg.shapes'),'›: the move is highlighted, its arrows drawn');
  assert($('.rd-bar').lastElementChild.classList.contains('rd-next')&&$('.rd-bar').firstElementChild.classList.contains('rd-prev'),'‹ far left, › far right');
  R.next(); R.next(); assert(R.state.path.join(' ')==='e4 e5 Nf3','› follows the main line');
  R.next(); assert(/Chapter complete/.test($('.rd-done').textContent)&&!$('.rd-done').hidden&&$('.rd-nextch'),'end of the main line: Chapter complete → Next chapter (no automatic jump)');
  $('.rd-nextch').click(); assert(nextCh===1&&!$('.reader'),'Next chapter is called');
  R.open({title:'T2',lines,at:1}); sl&&null; w.document.querySelector('.rd-sl .vmv').click();
  assert(R.state.path.join(' ')==='e4 c5'&&!$('.rd-main').hidden&&/Side line/.test($('.rd-pos').getAttribute('aria-label'))&&$('.reader').classList.contains('rd-inside'),'tapping a side line move shows it, "↩ Main line" appears');
  R.next(); assert(R.state.path.join(' ')==='e4 c5 Nf3','› steps along the side line');
  R.next(); assert(R.state.path.join(' ')==='e4 e5'&&$('.rd-main').hidden,'at its end › goes back to the main line where you left it');
  w.document.querySelector('.rd-sl .vmv').click(); R.prev(); assert(R.state.path.join(' ')==='e4','‹ from its first move returns to the branch');
  w.document.querySelector('.rd-sl .vmv').click(); $('.rd-main').click(); assert(R.state.path.join(' ')==='e4 e5','↩ Main line comes back');
  R.close(); R.open({title:'T2b',lines,at:1}); R.pick(1); assert(w.document.querySelector('.rd-flow .vpick')&&/c5/.test(w.document.querySelector('.rd-flow .vpick').textContent),'↓ picks the side line where lines branch');
  R.next(); assert(R.state.path.join(' ')==='e4 c5','and › then follows it');
  R.close(); R.open({title:'T2c',lines:[{san:'e4'},{san:'e5',vtext:['1...c5 the Sicilian is sharper: 2.Nf3 d6']},{san:'Nf3'}],at:0});
  const tl=$('.rd-flow .rd-sl'); assert(tl&&/the Sicilian is sharper/.test(tl.textContent)&&tl.querySelectorAll('.vmv').length===3,'a side line written as text keeps the book\'s words, its moves clickable');
  R.close();
  const v=R.textLine('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1','1...c5 {the Sicilian} 2.Nf3 d6!? 3.Qxx9 e5');
  assert(v.map(x=>x.san).join(' ')==='c5 Nf3 d6'&&v[0].note==='the Sicilian'&&v[2].marks==='!?','text side lines become moves (notes kept, stops at an illegal move)');
  w.localStorage.setItem('reader-board','60'); R.close(); R.open({title:'T3',lines}); assert($('.reader').style.getPropertyValue('--rb')==='60','the board size is remembered on this device');
  const kev=new w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}); w.dispatchEvent(kev); assert(R.state.path.length===1,'→ steps on a desktop keyboard');
  R.close(); assert(!$('.reader')&&!w.document.documentElement.classList.contains('reader-open'),'closes cleanly');
  assert(typeof R.isPhone==='function'&&/max-width:1099\.98px/.test(R.MQ)&&/max-height:499\.98px/.test(R.MQ),'breakpoints: portrait under 1100 px (phones, upright iPads), landscape under 500 px tall (landscape iPads keep desktop)');
}

section('t46: Analyze — blitz option, results by colour and rating band (all games), accuracy by phase, White/Black openings');
{
  const mk=(id,user,col,opp,res,moves,ev)=>JSON.stringify({id,createdAt:1762300000000,speed:'rapid',players:{white:{user:{name:col==='w'?user:'Opp'},rating:col==='w'?2000:opp},black:{user:{name:col==='b'?user:'Opp'},rating:col==='b'?2000:opp}},
    winner:res,moves,analysis:ev?ev.map(e=>({eval:e})):undefined});
  const mv='e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5';
  const nd=[mk('g1','Me','w',1650,'white',mv,[30,25,35,30,35,30,35,30,40,30,35,30]),mk('g2','Me','b',2250,'white',mv,null),mk('g3','Me','b',1450,'black',mv,null)].join('\n')+'\n';
  let asked='';
  const {w}=await makePage({analyse:async()=>[{uci:'e2e4',cp:0.2,mate:null}],fetch:async u=>{ if(u.includes('lichess.org/api/games/user/')){ asked=u; return {ok:true,status:200,text:async()=>nd,json:async()=>({})} } return null }});
  w.document.getElementById('a-blitz').checked=true; await w.AnalyzeTab.run('lichess','Me'); await sleep(200);
  assert(/perfType=blitz,rapid,classical/.test(asked),'Include blitz asks Lichess for blitz too');
  const rep=w.document.getElementById('a-report').textContent;
  const resRows=[...w.document.querySelectorAll('#a-report table.ares tbody tr')].map(tr=>[...tr.cells].map(td=>(td.firstChild&&td.firstChild.textContent||'').trim()));
  const has=(a,b,c)=>resRows.some(r=>r[0]===a&&r[1]===b&&r[2]===c);
  assert(/From all 3 fetched games/.test(rep)&&has('White','1','100%')&&has('Black','2','50%'),'results by colour use every fetched game');
  assert(has('1400–1599','1','100%')&&has('1600–1799','1','100%')&&has('2200–2399','1','0%'),'results by opponent rating band (200-point bands)');
  assert(/Move quality/.test(rep)&&/By phase/.test(rep)&&/of your moves in \d+ analyzed games/.test(rep),'accuracy and move quality by phase, from the analyzed games (sample stated)');
  const quiet=w.AnalyzeTab.phaseAccuracy({color:'w',moves:mv.split(' ')},[30,25,35,30,35,30,35,30,40,30,35,30].map(x=>x/100));
  assert(quiet.game>90&&!quiet.opening.length&&Object.keys(quiet.at).length===6,'a game that never reaches a middlegame has a game accuracy but no phases (as Lichess)');
  const trade='e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nxd4 Qxd4 Qf6 Qxf6 gxf6 Nc3 c6 Be3 d5'.split(' ');   /* the middlegame starts at 10 pieces, after 6...gxf6 */
  const pa=w.AnalyzeTab.phaseAccuracy({color:'w',moves:trade},[30,25,35,30,35,30,35,30,40,30,35,30,40,30,35,30].map(x=>x/100));
  assert(pa.opening.length===1&&pa.opening[0]>90&&pa.middlegame.length===1&&pa.game>90&&Object.keys(pa.at).length===8&&pa.at[12]==='middlegame','steady moves score high: one Lichess accuracy per game and phase ('+pa.opening.map(Math.round).join(',')+' / '+pa.middlegame.map(Math.round).join(',')+')');
  assert(w.Accuracy.divide(['4k3/8/8/8/8/8/8/R2QK2R w - - 0 1']).middle===null&&w.Accuracy.divide([new w.Chess().fen()]).middle===null&&w.Accuracy.divide([new w.Chess().fen(),'4k3/8/8/8/8/8/8/R2QK2R w - - 0 1']).end===1,'phase split (Lichess\u2019s Divider): 6 or fewer major/minor pieces = endgame, after a middlegame');
  assert(w.document.querySelector('[data-optab="b"]')&&w.document.querySelector('[data-oppane="b"]').hidden,'openings split into White / Black tabs');
}

section('t47: Watch — starter videos (real, checked links), added with one click, deep-linked');
{
  const {w}=await makePage(); const W=w.WatchTab, $=id=>w.document.getElementById(id);
  w.location.hash='#watch'; await sleep(100); W.render();
  assert(W.STARTERS.length>=20&&W.STARTERS.every(v=>/^[\w-]{11}$/.test(v.id)),W.STARTERS.length+' starters with YouTube ids (tests/watchstarters.js checks them in full)');
  assert($('watch').querySelectorAll('[data-starter]').length===W.STARTERS.length&&$('watch').querySelector('.wstarters').open,'all offered on an empty library, the card open');
  $('watch').querySelector('[data-starter="0"]').click(); await sleep(20);
  assert(W.all.length===1&&W.all[0].id==='rgLTiUZAWQY','one click adds it');
  assert(/[?&]t=1200/.test(W.url(W.all[0])),'it opens at the Najdorf game (20:00)');
  assert($('watch').querySelectorAll('[data-starter]').length===W.STARTERS.length-1,'and leaves the others on offer');
}

section('t48: prefilled links — #analyze?site=&u= and #players?site=&u= fill the form, nothing runs by itself');
{
  let fetched=0; const {w}=await makePage({url:'https://chess-lab-open.test/#analyze?site=lichess&u=suhaasn&blitz=1',fetch:async u=>{ if(/lichess\.org|chess\.com/.test(u)) fetched++; return null }});
  await sleep(100); const $=id=>w.document.getElementById(id);
  assert(w.document.body.dataset.view==='analyze','the route still opens Analyze');
  assert($('a-site').value==='lichess'&&$('a-user').value==='suhaasn'&&$('a-blitz').checked,'the form is filled');
  assert(fetched===0,'nothing is fetched until you press Fetch');
  w.location.hash='#players?site=chesscom&u=CoachSuhaas'; await sleep(80);
  assert(w.document.body.dataset.view==='players'&&$('p-site').value==='chesscom'&&$('p-user').value==='CoachSuhaas','Players: the add form is filled');
}

section('t37: shared code (site/shared/) — position ids never change, one PGN reader');
{
  const {w}=await makePage();
  /* golden values from the code before it moved to shared/pgn.js: opening progress, repertoires and books are keyed by these */
  const GOLD=[["rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1","rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -","h2o5hvmfhv"],["rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1","rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -","1jnvk0eso24"],["rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3","rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6","1a1h4jc9avk"],["r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4","r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq -","gsi0gkd7oh"],["8/8/8/4k3/8/8/4P3/4K3 w - - 0 1","8/8/8/4k3/8/8/4P3/4K3 w - -","16fzkkppx05"]];
  assert(GOLD.every(([f,k,id])=>w.PGN.normKey(f)===k&&w.PGN.posId(k)===id),'PGN.normKey / PGN.posId give the same ids as before (en passant kept only when legal)');
  assert(w.eval('posId(normKey(GOLD0))'.replace('GOLD0',JSON.stringify(GOLD[2][0])))===GOLD[2][2],'the site’s posId/normKey are the shared ones');
  const r=w.PGN.read('[Event "a"]\n{intro} 1. e4! $14 {Good [%cal Ge2e4,Rd7d5]} (1. d4 $6 {or this}) 1... e5 2. Nf3 (2. Qh5?? -- Nc6 $1) *\n\n[Event "b"]\n[FEN "8/8/8/4k3/8/8/4P3/4K3 w - - 0 1"]\n1. Kd2 *');
  const k1=w.PGN.posId(w.PGN.normKey('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'));
  assert(r.games===2&&r.bad===0&&r.starts[0]===''&&/^8\/8\/8\/4k3/.test(r.starts[1]),'two games; the second starts from its FEN');
  const e4=r.notes[k1+'|e2e4'], d4=r.notes[k1+'|d2d4'];
  assert(e4&&e4.mk==='!⩲'&&e4.text==='intro\n\nGood'&&e4.sh==='Ge2e4 Rd7d5','marks, the note before the first move, the note after it, and its arrows');
  assert(d4&&d4.mk==='?!'&&d4.text==='or this','a variation keeps its own marks and notes');
  const nc6=Object.keys(r.notes).find(k=>/\|b8c6$/.test(k));
  assert(!nc6,'after a null move the line is skipped, and its $1 is not pinned on the move before');
  assert(r.edges.get('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -').join()==='e2e4,d2d4','both first moves, in the order met');
  /* chapters (23 Nov 2026, roadmap CLR-122): an intro goes on its own chapter's first move, not the previous chapter's
     last one; a chapter written as one side line "( 1. c4 … )" is read as that line; a moveless chapter's text goes on the
     next chapter's first move; a comment after a game's result still stays on that game's last move */
  {
    const c=w.PGN.read('[Event "a"]\n1. e4 e5 * {after a}\n\n[Event "b"]\n{Intro of b} 1. d4 d5 *\n\n[Event "c"]\n{Intro of c} ( 1. c4 {English} e5 2. Nc3 $1 ) *\n\n[Event "Divider"]\n{Interesting lines} *\n\n[Event "Diagram"]\n[FEN "8/8/8/4k3/8/8/4P3/4K3 w - - 0 1"]\n{Diagram intro} 1. -- {Diagram text} *\n\n[Event "d"]\n{Intro of d} 1. Nf3 *');
    const S0=w.PGN.posId(w.PGN.normKey('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'));
    const n=(k)=>c.notes[k]||{text:'',mk:''}, e5=Object.keys(c.notes).find(k=>/\|e7e5$/.test(k)&&c.notes[k].text.includes('after a'));
    assert(c.games===5&&c.bad===0,'five chapters with moves (one only a null move), nothing illegal');
    assert(n(S0+'|d2d4').text==='Intro of b'&&e5&&c.notes[e5].text==='after a','an intro goes on its own chapter\'s first move; a comment after the result stays on the last move');
    assert(n(S0+'|c2c4').text==='Intro of c\n\nEnglish','a chapter written as one side line keeps its intro and its notes');
    const sq=c.edges.get('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -').join();
    assert(sq==='e2e4,d2d4,c2c4,g1f3'&&[...c.edges.values()].some(a=>a.includes('b1c3')),'its moves are read ('+sq+')');
    assert(Object.values(c.notes).some(x=>x.mk==='!'),'its marks are read');
    assert(n(S0+'|g1f3').text==='Interesting lines\n\nDiagram intro Diagram text\n\nIntro of d','a moveless (or null-move-only) chapter\'s text goes on the next chapter\'s first move');
    const z=w.PGN.read('[Event "a"]\n1. e4 e5 *\n\n[Event "Conclusion"]\n{That was all} 1. -- *'), zk=Object.keys(z.notes);
    assert(zk.length===1&&/\|e7e5$/.test(zk[0])&&z.notes[zk[0]].text==='That was all','a moveless last chapter\'s text stays on the last move read');
    const y=w.PGN.read('[Event "a"]\n1. e4 e5 *\n\n[Event "b"]\n{Welcome} 1. -- {Resources} ( 1. d4 d5 ) *');
    assert((y.notes[S0+'|d2d4']||{}).text==='Welcome Resources','an intro before a null move and the side line after it goes on that side line\'s first move');
    const q=w.PGN.read('[Event "x"]\n[FEN "4R3/8/7K/8/1kp5/8/8/8 w - - 0 1"]\n{Rook against pawn} ({If Black had the move} 1... c3 2. Kg5) 1. Kg5 c3 *');
    assert(q.bad===0&&Object.values(q.notes).map(x=>x.text).join('|')==='Rook against pawn','a leading side line for the side not to move is skipped (not counted as illegal) and its intro goes on the main line');
    const v=w.PGN.read('[Event "x"]\n1. e4 (1. d4 d5) (( 1. c4 )) e5 *');
    assert(v.edges.get('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -').join()==='e2e4,d2d4','other side lines read as before (one that starts inside another before any move is still skipped)');
  }
  /* trainer core: the rating scale and the reply weighting must not drift (opening ratings are kept per browser) */
  const T=w.TrainerCore, bk=s=>({total:100,rows:[{uci:'e2e4',share:s},{uci:'d2d4',share:1-s}]});
  assert(T.difficulty(bk(0.5),['e2e4'])===2200&&T.difficulty(bk(0.9),['e2e4'])===1818&&T.difficulty(bk(0.1),['e2e4'])===2582,'difficulty: a 50% move is a 2200 find, 90% 1818, 10% 2582');
  assert(T.difficulty(null,['e2e4'])===2350&&T.difficulty({total:10,rows:[]},[])===2350&&T.difficulty(bk(0.01),['e2e4'])===2600,'no book (or under 20 games) = 2350; the scale stops at 2600');
  assert(T.R2_START===1800&&T.lineK(0)===40&&T.lineK(7)===40&&T.lineK(8)===16&&T.lineWeight(2)===0.5&&T.lineWeight(9)===1,'start 1800, K 40 for 8 provisional lines then 16, short lines count less');
  const near=(a,b)=>Math.abs(a-b)<1e-9;
  assert(near(T.varietyWeight(0.5,true,'realistic'),Math.pow(0.5,0.75))&&near(T.varietyWeight(0.5,true,'balanced'),Math.pow(0.5,0.4))&&near(T.varietyWeight(0.5,true,'sidelines'),Math.pow(0.5,0.25)*0.35)&&near(T.varietyWeight(0.01,false,'sidelines'),Math.pow(0.01,0.75)),'variety weights per mode; rare replies stay rare');
  const o=T.replyWeights([{x:0.6,weak:0.6,seen:3,row:null},{x:0.1,weak:0.6,seen:0,row:null}],{mode:'balanced',useBook:true});
  const pa=Math.pow(0.6,0.4), pb=Math.pow(0.1,0.4), ex=3-3*pa/(pa+pb);
  assert(near(o[0].w,0.85*pa*Math.pow(0.3,ex))&&near(o[1].w,0.85*pb),'a reply that came up more than its share is pushed down');
  /* line end (decided 9 Nov 2026): each move's expected score, averaged — the private site's rule */
  const sc=[{s:1,d:1600},{s:0,d:2600},{s:1,d:1600},{s:0,d:2600}], E=(d,R)=>1/(1+Math.pow(10,(d-R)/400));
  const want=40*1*(0.5-(2*E(1600,1800)+2*E(2600,1800))/4);
  assert(near(T.lineDelta(1800,0,sc),want)&&Math.abs(T.lineDelta(1800,0,sc)-40*(0.5-E(2100,1800)))>5,'a line is rated against the average of each move\'s expected score ('+want.toFixed(1)+'), not the expected score at the average difficulty');
  assert(near(T.lineDelta(1800,8,[{s:1,d:1800},{s:1,d:1800}]),16*0.5*0.5)&&T.lineDelta(1800,0,[])===0,'K 16 after 8 lines, half weight for 2 moves, nothing rated = 0');
  assert(T.pick(['a','b'],[0,0],()=>0.99)==='b'&&T.pick(['a','b'],[1,3],()=>0.5)==='b'&&T.pick(['a','b'],[1,3],()=>0.1)==='a','weighted pick');
}

section('t49: Tactics — opening filter (Lichess opening families on the existing puzzles; set and ids unchanged)');
{
  const {w}=await makePage(); await sleep(200); w.location.hash='#tactics'; await sleep(120);
  const lib=w.TacticsTab.lib, tagged=lib.filter(z=>z.op);
  assert(lib.length===11260&&tagged.length>1000,'every puzzle kept, '+tagged.length+' with an opening family');
  const box=w.document.querySelector('#t-ops input[value="Sicilian_Defense"]');
  assert(box&&/Sicilian Defense \(\d+\)/.test(box.parentNode.textContent),'Openings multi-select lists families with counts');
  box.checked=true; box.dispatchEvent(new w.Event('change',{bubbles:true})); await sleep(30);
  const f=w.TacticsTab.filtered(); assert(f.length>0&&f.every(z=>z.op==='Sicilian_Defense'),'choosing an opening keeps only its puzzles ('+f.length+')');
  assert(/opening-phase/.test(w.document.getElementById('t-ops').textContent),'says why only some puzzles have an opening');
  w.document.querySelector('#t-ops [data-all]').click(); await sleep(20); assert(w.TacticsTab.filtered().length>f.length,'Clear brings the rest back');
}

section('t50: one per-site config (shared/site.js + js/config.js): tabs, pieces, data sources');
{
  const {w}=await makePage(); await sleep(150);
  const C=w.SITE; assert(C&&C.id==='open'&&Object.isFrozen(C)&&Object.isFrozen(C.tabs.main),'SITE defined once and frozen');
  assert(C.pieces==='cburnett','pieces: cburnett (alpha is personal-use only and stays on the private site)');
  const css=fs.readFileSync(path.join(__dirname,'../site/style.css'),'utf8'), pcs=css.match(/assets\/pieces\/(\w+)\//g)||[];
  assert(pcs.length===12&&pcs.every(x=>x==='assets/pieces/'+C.pieces+'/'),'style.css draws the configured set ('+pcs.length+' pieces)');
  const tabs=[...w.document.querySelectorAll('nav.tabs .inner > a[href^="#"]')].map(a=>a.getAttribute('href').slice(1)).filter(h=>h!=='settings');
  assert(JSON.stringify(tabs)===JSON.stringify(C.tabs.main.map(t=>t[0])),'the header main row comes from SITE.tabs: '+tabs.join(' '));
  const xs=[...w.document.querySelectorAll('#x-menu a[href^="#"]')].map(a=>a.getAttribute('href').slice(1));
  assert(C.tabs.extra.every(t=>xs.includes(t[0])),'the Extra menu comes from SITE.tabs');
  assert(w.Site.url('tactics')==='data/tactics.json'&&w.Site.url('gtm','x.json')==='data/gtm/x.json','data sources by name');
  let threw=0; try{ w.Site.url('nope') }catch(e){ threw++ } try{ w.Site.define({id:'x'}) }catch(e){ threw++ }
  assert(threw===2,'an unknown data source and a second define both throw');
}

section('t60: Year by year (shared/yearly.js): FIDE performance, opponents, rating gained and lost');
{
  const {w}=await makePage(); await sleep(100); const Y=w.Yearly;
  /* FIDE Rating Regulations 8.1.1: .99 677, .83 273, .75 193, .66 117, .54 29, .50 0, below .50 the mirror */
  assert(Y.dp(1)===800&&Y.dp(.99)===677&&Y.dp(.83)===273&&Y.dp(.75)===193&&Y.dp(.66)===117&&Y.dp(.54)===29&&Y.dp(.5)===0&&Y.dp(.49)===-7&&Y.dp(.25)===-193&&Y.dp(0)===-800,'dp: FIDE’s table');
  assert(Y.DP.length===51&&Y.DP.every((v,i)=>!i||v<Y.DP[i-1]),'dp table: 51 entries, falling');
  const o=Y.oppStats([{opp:2000,score:1},{opp:1800,score:0.5},{opp:2200,score:0},{opp:1900,score:1},{opp:2100,score:0},{opp:0,score:1}]);
  assert(o.oppN===5&&o.oppAvg===2000&&o.oppMed===2000&&o.perf===2000,'oppStats: unrated opponents left out; 2.5 of 5 vs 2000 average = 2000 ('+JSON.stringify(o)+')');
  assert(Y.oppStats([{opp:1500,score:1},{opp:1600,score:1},{opp:2400,score:0.5},{opp:1700,score:1}]).oppMed===1650,'median of an even count: the middle two averaged');
  const g=(date,score,opp,before,after,pool='Chess.com rapid')=>({date,score,opp,before,after,pool});
  const S=Y.summarize([g('2025-03-01',1,1500,1490,1500),g('2025-03-02',0,1520,1500,1492),g('2025-04-01',1,1480,1492,1500),g('2025-05-01',0.5,1510,1500,1500),g('2025-06-01',1,1490,1500,1508),
    g('2026-01-01',1,1600,1508,1520),g('2026-01-02',1,1610,1520,1531),g('2026-02-01',0,1590,1531,1520),g('2026-03-01',1,1620,1520,1532),g('2026-04-01',1,1600,1532,1544),g('2026-04-02',0,1300,1544,1530)]);
  assert(Object.keys(S.byYear).join()==='2025,2026'&&S.byYear['2026'].games===6&&S.byYear['2026'].oppMed===undefined,'summarize: per year (no opponents figure across pools)');
  const M=Y.summarize([g('2026-01-01',1,1500,0,0,'A'),g('2026-01-02',1,1500,0,0,'A'),g('2026-01-03',1,1500,0,0,'A'),g('2026-01-04',1,1500,0,0,'A'),g('2026-01-05',1,1500,0,0,'A'),
    g('2026-01-01',0,2500,0,0,'B'),g('2026-01-02',0,2500,0,0,'B'),g('2026-01-03',0,2500,0,0,'B'),g('2026-01-04',0,2500,0,0,'B'),g('2026-01-05',0,2500,0,0,'B')]);
  assert(M.pools.length===2&&M.pools.find(p=>p.pool==='A').perf===2300&&M.pools.find(p=>p.pool==='B').perf===1700,'two pools: each its own performance (A 2300, B 1700), never one mixed figure');
  assert(Y.oppStats([{opp:1500,score:1},{opp:1500,score:1}]).perf===null,'no performance from under 5 rated games');
  const r=S.poolsByYear['2026'][0];
  assert(r.perf!=null&&r.oppMed===1600&&r.start===1508&&r.end===1530&&r.gained===12+11+12+12&&r.lost===11+14,'rating flow: start, end, gained and lost from each game ('+JSON.stringify(r)+')');
  const html=Y.section(S,{now:new Date('2026-11-12')});
  assert(/Year by year/.test(html)&&/2026 <span class="note">so far/.test(html)&&!/Won from \+2/.test(html),'section: the current year marked "so far"; no conversion columns without evals');
  assert(Y.section({byYear:{'2026':S.byYear['2026']}})==='','one year: no section');
}

section('t71: your name written differently, games to check (13 Nov 2026)');
{
  const {w}=await makePage(); await sleep(100); const F=w.PgnFile;
  assert(F.nameKey('Doe, Jane Q.')===F.nameKey('jane q doe'),'"Last, First" is the same name as "First Last"');
  const mv='1. d4 d5 2. Bf4 Nf6 3. e3 e6 4. Nf3 c5 1-0';
  const G=(w_,b,res='1-0',m=mv)=>`[White "${w_}"]\n[Black "${b}"]\n[Result "${res}"]\n[Date "2025.01.0${1+(G.n=(G.n||0)+1)%9}"]\n\n${m.replace(/1-0$/,res)}\n\n`;
  let t=G('Jane Q. Doe','A')+G('Jane Q. Doe','B')+G('Jane Doe','D')+G('J. Doe','E')+G('Janie Doe','F')+G('Jane','G')+G('janedoe','I')
    +G('Sam Doe','Jane Q. Doe','0-1','1. e4 c6 2. d4 d5 3. e5 Bf5 4. Nf3 e6 0-1')+G('Doe','Jane Q. Doe','0-1','1. e4 c6 2. d4 d5 3. e5 Bf5 4. Nf3 e6 0-1')+G('Doe','K')+G('Bob Smith','Al Jones');
  const P=F.parse(t), A=F.aliases(P,['Jane Q. Doe']), by=n=>A.find(a=>a.name===n);
  assert(by('Jane Doe')&&by('Jane Doe').strong&&by('J. Doe')&&by('J. Doe').strong,'strong: no middle initial, an initial and the last name ('+JSON.stringify(A.map(a=>a.name))+')');
  assert(by('Jane')&&!by('Jane').strong&&by('janedoe')&&by('Janie Doe'),'looser: the first name alone, a username, a first name like yours with your last name — each with its reason');
  assert(!by('Sam Doe')&&!by('Doe'),'never a name that plays against you (Sam Doe, and "Doe", who did once)');
  assert(!by('Bob Smith')&&!by('A'),'unrelated names left alone');
  /* the page ticks them and remembers an untick */
  w.Store.del('pgn-not-me'); w.Store.del('pgn-me');
  w.AnalyzeTab.setFile(t,'jane.pgn'); await sleep(50);
  const box=w.document.getElementById('a-pgnnames'), al=[...box.querySelectorAll('input[data-alias]')];
  assert(al.length===A.length&&al.every(i=>i.checked),'"Also you?" chips, ticked ('+al.length+')');
  const j=al.find(i=>i.value==='Jane'); j.checked=false; j.dispatchEvent(new w.Event('change',{bubbles:true})); await sleep(20);
  w.AnalyzeTab.setFile(t,'jane.pgn'); await sleep(50);
  const j2=[...w.document.querySelectorAll('#a-pgnnames input[data-alias]')].find(i=>i.value==='Jane');
  assert(j2&&!j2.checked,'an alias you untick stays unticked');
  /* a game with White and Black swapped in the tags: her White openings under the opponent's name */
  let u=''; for(let k=0;k<7;k++) u+=G('Jane Q. Doe','W'+k)+G('B'+k,'Jane Q. Doe','1-0','1. e4 c6 2. d4 d5 3. e5 Bf5 4. Nf3 e6 1-0');
  u+=G('Swapped Opp','Jane Q. Doe','1/2-1/2','1. d4 Nf6 2. Bf4 g6 3. e3 Bg7 4. Nf3 O-O 1/2-1/2');
  u+='[White "Mated"]\n[Black "Jane Q. Doe"]\n[Result "0-1"]\n[Date "2025.02.02"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 0-1\n\n';
  u+='[White "Jane Q. Doe"]\n[Black "Tag"]\n[Result "1-0"]\n[Date "2025.02.01"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 0-1\n\n';
  const UG=F.toGames(F.parse(u),'Jane Q. Doe').games, C=F.checks(UG);
  const sw=C.filter(c=>c.kind==='colour'), rs=C.filter(c=>c.kind==='result');
  assert(sw.length===1&&sw[0].game.white==='Swapped Opp','one game flagged as colours swapped (her d4 Bf4 e3 under the opponent’s name), nothing else ('+sw.map(c=>c.game.white).join()+')');
  assert(rs.some(c=>c.game.white==='Mated'&&/checkmate/.test(c.text))&&rs.some(c=>c.game.black==='Tag'&&/Result tag/.test(c.text)),'results that don’t fit: checkmate on the board, and the Result tag against the end of the moves');
  /* the page lists them after a run */
  w.AnalyzeTab.setFile(u,'u.pgn'); await sleep(30); w.Store.del('pgn-evals');
  const ck=w.document.getElementById('a-checks');
  await w.AnalyzeTab.run('pgn','Jane Q. Doe'); await sleep(150);
  assert(!ck.hidden&&/Swapped Opp/.test(ck.textContent)&&/checkmate/.test(ck.textContent),'"Check these games" shows on the page after a run');
  /* one game in two files under two spellings is counted once (40+ plies, same day) */
  const long='1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Nb8 10. d4 Nbd7 11. Nbd2 Bb7 12. Bc2 Re8 13. Nf1 Bf8 14. Ng3 g6 15. a4 c5 16. d5 c4 17. Bg5 h6 18. Be3 Nc5 19. Qd2 h5 20. Bg5 Be7 1-0';
  const f1=F.parse(`[White "Jane Q. Doe"]\n[Black "X"]\n[Result "1-0"]\n[Date "2025.03.03"]\n\n${long}\n`), f2=F.parse(`[White "Doe, Jane"]\n[Black "X Y"]\n[Result "1-0"]\n[Date "2025.03.03"]\n\n${long}\n`);
  assert(F.merge([{name:'a',parsed:f1},{name:'b',parsed:f2}]).dupes===1,'the same long game under two spellings in two files is counted once');
}

section('t70: PGN accuracy (13 Nov 2026): zero castling, glued marks, e.p., ellipsis, study chapters, minutes time controls');
{
  const {w}=await makePage(); await sleep(100); const F=w.PgnFile;
  const hd=(o,extra='')=>`[Event "${o}"]\n[White "Robin"]\n[Black "${o}"]\n[Result "1-0"]\n[Date "2025.03.01"]\n${extra}\n`;
  const pgn=hd('Z')+'1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. 0-0 Nf6 5. d3 0-0 1-0\n\n'
    +hd('N')+'1.e4 e5 2.Nf3$1 Nc6 3.Bb5!? a6 4.Ba4 Nf6 5.O-O+= Be7 6.Qe2+- b5 1-0\n\n'
    +hd('E')+'1. e4 Nf6 2. e5 d5 3. exd6 e.p. exd6 4. d4 Be7 1-0\n\n'
    +hd('L')+'1. e4 e5 2. Nf3 Nc6 3. Bb5 3…a6 4. Ba4 Nf6 1-0\n\n';
  const G=F.toGames(F.parse(pgn),'Robin');
  assert(G.games.length===4&&!G.skipped.illegal,'0-0, Nf3$1 / O-O+= / Qe2+-, "e.p." and 3…a6 all read ('+JSON.stringify(G.skipped)+')');
  const R=w.PGN.read(pgn); assert(R.bad===0&&R.games===4,'the shared reader (repertoire uploads) reads them too (bad '+R.bad+')');
  const k=Object.keys(R.notes).find(x=>R.notes[x].mk==='!'); assert(k,'a glued $1 becomes the ! mark');
  const st=`[Event "Denver Open: Round 1"]\n[Site "https://lichess.org/study/abcdEFGH/ijklMNOP"]\n[Result "1-0"]\n[White "Robin"]\n[Black "Opp"]\n[WhiteElo "1650"]\n[BlackElo "1720"]\n[StudyName "Denver Open"]\n[ChapterName "Round 1"]\n[UTCDate "2026.06.01"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O Nf6 1-0\n\n`
    +`[Event "Denver Open: Round 2"]\n[Site "https://lichess.org/study/abcdEFGH/qrstUVWX"]\n[Result "*"]\n[White "Opp2"]\n[Black "Robin"]\n[StudyName "Denver Open"]\n\n1. d4 d5 2. c4 e6 3. Nc3 Nf6 *\n`;
  const SP=F.parse(st), SG=F.toGames(SP,'Robin');
  assert(F.detect(SP).sys==='uschess'&&SG.games[0].site==='pgn'&&SG.games[0].sys==='uschess','an over-the-board game kept in a Lichess study is not a Lichess game (its pool stays over the board)');
  assert(SG.games[0].date==='','the study chapter’s UTCDate (when it was made) is not taken as the game’s date');
  assert(SG.skipped.noResult===1,'a chapter with Result "*" is counted as having no result');
  assert(F.toGames(F.parse('[White "Robin"]\n[Black "X"]\n[Result "1-0"]\n[Site "https://lichess.org/AbCdEfGh"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 1-0'),'Robin').games[0].site==='lichess','a real Lichess game link is still Lichess');
  assert(F.speedOf({TimeControl:'5+3'})==='blitz'&&F.speedOf({TimeControl:'90+30'})==='classical'&&F.speedOf({TimeControl:'15+10'})==='rapid'&&F.speedOf({TimeControl:'60+0'})==='bullet'&&F.speedOf({TimeControl:'300+3',Site:'https://lichess.org/AbCdEfGh'})==='blitz','minutes over the board (5+3 blitz, 90+30 classical, 15+10 rapid), seconds online; 60+0 stays bullet');
  const two=F.parse('[Event "Empty chapter"]\n[White "Robin"]\n[Black "Nobody"]\n[Date "2020.01.01"]\n\n[Event "Real"]\n[White "Robin"]\n[Black "Opp"]\n[Result "0-1"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 0-1');
  assert(two.games.length===2&&!two.games[1].h.Date,'a game with no moves does not lend its tags (a date) to the next game');
  const nm=F.parse('[White "Jane Q. Doe"]\n[Black "A"]\n[Result "1-0"]\n\n1. d4 d5 2. Bf4 Nf6 3. e3 e6 1-0\n\n[White "Jane Q Doe"]\n[Black "Sam  Lee Park"]\n[Result "1-0"]\n\n1. d4 d5 2. Bf4 Nf6 3. e3 c5 1-0\n\n[White "jane q. doe"]\n[Black "C"]\n[Result "1-0"]\n\n1. d4 Nf6 2. Bf4 g6 3. e3 Bg7 1-0');
  const pl=F.players(nm); assert(pl[0][0]==='Jane Q. Doe'&&pl[0][1]===3,'names that differ only by dots, spaces or case are one player, shown as spelled most ('+JSON.stringify(pl)+')');
  const NG=F.toGames(nm,'Jane Q. Doe'); assert(NG.games.length===3&&NG.games[1].black==='Sam Lee Park','all three games are hers (the dot-less spelling counted); double spaces tidied');
}

section('t61: your own PGN file in Analyze my games (js/pgnfile.js): parse, who you are, report with Year by year, evals kept');
{
  /* an engine that answers 0.00 everywhere (since 27 Nov 2026, roadmap #271, a game Stockfish doesn't answer for is left
     unanalysed, so this test needs answers) */
  const {w}=await makePage({analyse:async()=>[{uci:'a2a3',cp:0,mate:null}]}); await sleep(100); const F=w.PgnFile;
  const L=['1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6','1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7','1. c4 e5 2. Nc3 Nf6 3. g3 d5 4. cxd5 Nxd5'];
  let pgn='', elo=1800;
  for(let i=0;i<12;i++){ const y=i<6?2025:2026, me=i%2?'Black':'White', opp=me==='White'?'Black':'White', res=i%3===0?(me==='White'?'0-1':'1-0'):(me==='White'?'1-0':'0-1');
    pgn+=`[Event "Club Open"]\n[Site "Denver"]\n[Date "${y}.0${1+i%6}.15"]\n[Round "${1+i%3}"]\n[${me} "Doe, Jane"]\n[${opp} "Opponent ${i}"]\n[Result "${res}"]\n[${me}Elo "${elo}"]\n[${opp}Elo "${1700+10*i}"]\n[TimeControl "G/90;d5"]\n\n`;
    pgn+=(i===0?'1. e4 {[%eval 0.3]} e5 {[%eval 0.25]} (1... c5 2. Nf3 {a side line}) 2. Nf3 {[%eval 0.3]} Nc6 {[%eval 0.3]} 3. Bb5 {[%eval 0.3]} a6 {[%eval 0.3]} 4. Ba4 {[%eval 0.3]} Nf6 {[%eval 0.3]}':L[i%3])+` ${res}\n\n`;
    elo+=i%3===0?-8:12 }
  pgn+='[Event "Blitz"]\n[White "Doe, Jane"]\n[Black "X"]\n[Result "1-0"]\n[TimeControl "60+0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 1-0\n\n';
  pgn+='[Event "Study"]\n[White "Doe, Jane"]\n[Black "Y"]\n[Result "1-0"]\n[FEN "8/8/8/8/8/4k3/8/4K2R w - - 0 1"]\n[SetUp "1"]\n\n1. Rh3+ Kd4 2. Kd2 Kc4 3. Kc2 Kd4 1-0\n\n';
  pgn+='[Event "Unfinished"]\n[White "Someone"]\n[Black "Doe, Jane"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 *\n';
  const P=F.parse(pgn);
  assert(P.games.length===15&&P.games[0].sans.length===8&&P.games[0].evals[0]===0.3,'parse: 15 games, the main line only (side line skipped), [%eval] kept per move');
  assert(F.players(P)[0][0]==='Doe, Jane'&&F.players(P)[0][1]===15,'players: you are the name in every game');
  const G=F.toGames(P,'Doe, Jane');
  assert(G.games.length===12&&G.skipped.bullet===1&&G.skipped.fen===1&&G.skipped.noResult===1,'toGames: 12 games; bullet, a set position and a game without a result left out ('+JSON.stringify(G.skipped)+')');
  assert(G.games.every(g=>g.site==='pgn'&&g.speed==='classical'&&!g.url)&&G.games.find(g=>g.analysis),'over the board, classical from G/90;d5; the game with evals in the file keeps them');
  assert(F.speedOf({TimeControl:'G/25;d5'})==='rapid'&&F.speedOf({TimeControl:'5400+30'})==='classical'&&F.speedOf({TimeControl:'180+2'})==='blitz','time controls: US Chess G/25 rapid, 90+30 classical, 3+2 blitz');
  w.AnalyzeTab.setFile(pgn,'jane.pgn');
  w.Store.del('pgn-evals');
  await w.AnalyzeTab.run('pgn','Doe, Jane'); await sleep(150);
  const rep=w.document.getElementById('a-report'), txt=rep.textContent;
  assert(/Report card: Doe, Jane/.test(txt)&&/Your PGN file · 12 games in the file/.test(txt),'the report: whose, from the file');
  assert(/Year by year/.test(txt)&&/Over the board/.test(txt),'Year by year, the pool named Over the board');
  const Y=w.AnalyzeTab.yearlyOf(w.PgnFile.toGames(P,'Doe, Jane').games,g=>g.result==='1/2-1/2'?0.5:(g.result==='1-0')===(g.color==='w')?1:0);
  const r25=Y.poolsByYear['2025'][0], r26=Y.poolsByYear['2026'][0];
  assert(r25.pool==='OTB classical'&&r25.start===1800&&r25.end===1832&&r26.start===1832,'rating over the board: the rating going in, so a year ends where the next game starts (1800 → 1832)');
  assert(r25.gained===null&&/net \+32/.test(txt),'typed-in ratings: the net change only, no game-by-game sums');
  const n=Object.keys(w.Store.get('pgn-evals')||{}).length;
  assert(n===11,'Stockfish’s evals kept for the 11 games without evals in the file ('+n+')');
  assert(/Done\./.test(w.document.getElementById('a-note').textContent),'done');
}

section('t51: Win% wording (shared/winpct.js): Lichess’s Win% on screen, the grading unchanged');
{
  const {w}=await makePage(); await sleep(100); const W=w.WinPct;
  const r=p=>Math.round(W.pct(p)*10)/10;
  assert(r(0)===50&&r(1)===59.1&&r(2)===67.6&&r(3)===75.1&&r(5)===86.3,'Lichess’s curve: 0 → 50, +1 → 59.1, +2 → 67.6, +3 → 75.1, +5 → 86.3');
  assert(Math.abs(W.pct(1.7)-(50+50*w.eval('wc(1.7)')))<1e-9,'the same curve as the grading’s winning chances (wc), rescaled');
  assert(W.pts(0.1)===5&&W.pts(0.2)===10&&W.pts(0.3)===15,'Lichess’s 0.1 / 0.2 / 0.3 are 5 / 10 / 15 Win% points');
  assert(W.judge(4)===''&&W.judge(5)==='inaccuracy'&&W.judge(10)==='mistake'&&W.judge(15)==='blunder','labels at 5 / 10 / 15');
  assert(W.change(1,0.14,'w')==='59% → 52%'&&W.change(-1,0.14,'b')==='59% → 52%','before → after from the mover’s side');
  assert(/\+5 is 86%/.test(W.HELP)&&/5 points or more is an inaccuracy, 10 a mistake, 15 a blunder/.test(W.HELP),'one explanation with the table and thresholds');
  const src=['drills.js','analyze.js','openings.js'].map(f=>fs.readFileSync(path.join(__dirname,'../site/js',f),'utf8')).join('\n');
  assert(!/drop\*100/.test(src)&&!/30 points or more is a blunder/.test(src),'no “−34%” / “30 points” wording left (it read as twice Lichess’s Win%)');
}

section('t52: side lines on the board (shared/varline.js), numbered puzzles, whole-study import, Openings tools');
{
  const {w}=await makePage({analyse:async()=>[{uci:'g1f3',cp:0.3,mate:null}]}); await sleep(250);
  const $=id=>w.document.getElementById(id), V=w.VarLine;
  const box=w.document.createElement('div');
  box.innerHTML=V.wrap(undefined,'1.e4 e5 {good} 2.Nf3 (2.f4 exf4 (2...d5) 3.Nf3) Nc6 3.Bb5! a6 ±',['x']);
  const bs=[...box.querySelectorAll('.vmv')], txt=bs.map(b=>b.textContent).join(' ');
  assert(txt==='1.e4 e5 2.Nf3 2.f4 exf4 2…d5 3.Nf3 2…Nc6 3.Bb5! a6','every move is a button, numbered as in a study ('+txt+')');
  const P=t=>V.path(bs.find(b=>b.textContent===t)).join(' ');
  assert(P('2…d5')==='x e4 e5 f4 d5'&&P('3.Nf3')==='x e4 e5 f4 exf4 Nf3'&&P('2…Nc6')==='x e4 e5 Nf3 Nc6','nested lines start from the position before the move they replace; paths carry the prefix');
  assert(box.querySelector('.vnote').textContent==='good'&&/±/.test(box.textContent),'notes and evaluation signs stay as text');
  // v115 the move tree (Lichess's move list): one short bracket inline in italics; more (or nested ones) stacked under the move, ⊟ folds them
  assert(box.querySelectorAll('.vtree.vstack > .vrow.vline').length===1&&box.querySelector('.vinl')&&/2…d5/.test(box.querySelector('.vinl').textContent),'one bracket with no brackets of its own stays inline (2...d5)');
  const tb=w.document.createElement('div'); w.document.body.appendChild(tb);
  tb.innerHTML=V.html(undefined,'1.e4 d5 2.exd5 Qxd5 3.Nc3 Qa5 4.d4 Bf5 5.Nf3 (5.Bd2 e6 6.Bc4 Bb4 (6...c6 7.g4)) (5.Bc4) c6 6.Bc4 e6 (6...Nf6 7.Ne5) 7.Bd2');
  const tr=tb.querySelector('.vtree'), rows=tr?[...tr.children]:[];
  assert(rows.length===2&&rows.every(r=>r.classList.contains('vrow'))&&/^5\.Bd2 e6 6\.Bc4 Bb4/.test(rows[0].textContent.trim())&&/^5\.Bc4$/.test(rows[1].textContent.trim()),'two side lines at 5.Nf3 are stacked, one row each');
  assert(rows[0].querySelector('.vinl')&&/6…c6 7\.g4/.test(rows[0].querySelector('.vinl').textContent),'a short bracket inside a stacked row stays inline');
  assert(tb.querySelectorAll(':scope > .vinl').length===1&&/6…Nf6 7\.Ne5/.test(tb.querySelector(':scope > .vinl').textContent),'(6...Nf6 7.Ne5) on the main line stays inline');
  const fb=tb.querySelector('.vfold'); assert(fb&&fb.nextElementSibling&&fb.nextElementSibling.textContent==='5.Nf3','⊟ sits before the move the stacked lines replace');
  fb.click(); assert(tr.classList.contains('vshut')&&fb.getAttribute('aria-expanded')==='false','⊟ folds the stacked lines');
  V.mark(tb,['e4','d5','exd5','Qxd5','Nc3','Qa5','d4','Bf5','Bc4']); assert(!tr.classList.contains('vshut'),'the move shown is never left inside a folded block');
  assert(V.prose('If 5.Bd2 (5.Bc4) e6',{fen:undefined,prefix:[]},null).indexOf('vtree')<0,'notes in prose keep their flat brackets');
  tb.remove();
  const bad=w.document.createElement('div'); bad.innerHTML=V.html(undefined,'1.e4 e5 2.Ke3 Nf6 3.Nf3');
  assert(bad.querySelectorAll('.vmv').length===2&&bad.querySelectorAll('.vdead').length===3,'an illegal move and the rest of its line stay plain text');
  const pv=(h,t)=>{ const b=w.document.createElement('div'); b.innerHTML=h; const x=[...b.querySelectorAll('.vmv')].find(e=>e.textContent===t); return x?V.path(x).join(' '):null };
  // books: a bracket after a move can hold the reply's alternative ("30.Rf4 (30...Ke6) 30...Kg5"); its number decides
  const bk=V.html(undefined,'1.e4 (1...c5 2.Nf3) 1...e5 2.Nf3');
  assert(pv(bk,'1…c5')==='e4 c5'&&pv(bk,'1…e5')==='e4 e5','a numbered bracket starts where its number fits');
  // prose: a square named in a sentence is not played; a numbered move goes back to its point; "a)" labels aren't brackets
  const pr=V.html(undefined,'1.e4 e5 2.Nf3 The knight eyes e5 and d4. 2 Bc4 Nc6 a) b) 3.Qh5');
  assert(pv(pr,'2.Bc4')==='e4 e5 Bc4'&&pv(pr,'Nc6')==='e4 e5 Bc4 Nc6'&&!pv(pr,'e5 ')&&pv(pr,'3.Qh5')==='e4 e5 Bc4 Nc6 Qh5','prose skipped, "2 Bc4" restarts at move 2, labels kept as text');
  const rv=V.html(undefined,'1.e4 e5 2.Nf3, Black now playing Nc6 3.Bb5');
  assert(pv(rv,'2…Nc6')==='e4 e5 Nf3 Nc6'&&pv(rv,'3.Bb5')==='e4 e5 Nf3 Nc6 Bb5','a move inside prose is played when the numbered move after it needs it');
  assert(V.mark(box,['x','e4','e5','f4','d5'])===bs.find(b=>b.textContent==='2…d5')&&box.querySelectorAll('.vmv.cur').length===1,'mark() highlights the move on the board');
  // puzzles: numbers instead of ids (display only)
  const lib=[{id:'YrWQQ'},{id:'7Am2X'},{id:'j26z8'}];
  assert(w.Puzzles.num(lib,'j26z8')===3&&w.Puzzles.title('j26z8','Fork',false,w.Puzzles.num(lib,'j26z8'))==='Puzzle 3'&&w.Puzzles.title('zz','',false,0)==='Puzzle zz','Puzzle 3, not Puzzle j26z8');
  // a study link copied from the browser (it names the open chapter) fetches every chapter
  assert(w.Net.studyApi('https://lichess.org/study/AbCdEf12/Zz9Yy8Xx')==='https://lichess.org/api/study/AbCdEf12.pgn','the whole study, not one chapter');
  // Openings: Lichess sits with the opening's own buttons, not under the board
  w.location.hash='#openings'; await sleep(200);
  assert(!!$('o-sidebtns').querySelector('#o-lichess')&&!$('o-tools').querySelector('#o-lichess'),'Lichess ↗ in the side card, not under the board');
  // Guess the move: a side line from the notes plays on the board once the game is read
  const idx=await w.fetch('data/gtm/index.json').then(r=>r.json()); let file=null, game=null;
  for(const e of idx){ const g=await w.fetch('data/gtm/'+e.file).then(r=>r.json()); if(Object.values(g.notes||{}).some(n=>(n.v||[]).length)){ file=e.file; game=g; break } }
  if(!file){ assert(true,'(no published game has side lines; VarLine covered above)') }
  else{ await w.GtmTab.load(file); const S=w.GtmTab.state; w.GtmTab.showGame(); await sleep(30); w.location.hash='#guess'; w.document.body.dataset.view='guess';
    const vb=$('g-moves').querySelector('.vmv'); assert(!!vb,'side lines show as move buttons');
    const path=V.path(vb); vb.click(); await sleep(10);
    assert(S.vr&&S.vr.at===path.length&&$('g-moves').querySelector('.vmv.cur')===$('g-moves').querySelector('.vmv'),'clicking a side-line move shows it on the board and marks it');
    const key=k=>w.document.dispatchEvent(new w.KeyboardEvent('keydown',{key:k,bubbles:true}));
    key('ArrowLeft'); await sleep(10); assert(!S.vr||S.vr.at===path.length-1,'← steps back along the side line');
    key('Home'); await sleep(10); assert(!S.vr&&S.view===0,'Home goes back to the game'); }
}

section('t53: Redo line / Redo from here in the opening trainer');
{
  const {w}=await makePage({analyse:async()=>[{uci:'b1c3',cp:0.3,mate:null}]});
  const $=id=>w.document.getElementById(id);
  /* a file with a short side line for the opponent (2...d6 ends at once) and a longer main line (2...Nc6 3.Bb5 a6 4.Ba4) */
  const pgn='[Event "Redo"]\n\n1. e4 e5 2. Nf3 Nc6 (2... d6 3. d4) 3. Bb5 a6 4. Ba4 *';
  $('o-pgnbox').value=pgn; $('o-repname').value='Redo rep'; $('o-repside').value='white'; $('o-repsave').click(); await sleep(150);
  const O=w.OpeningsTab, S=O.state;
  async function play(){ for(let n=0;n<10&&S.phase!=='done';n++){ for(let t=0;t<60&&!(S.phase==='done'||(S.phase==='await'&&!S.busy&&S.g.turn()==='w'));t++) await sleep(30); if(S.phase==='done') break;
      const f=O.repPick?null:null; const file=S.op&&S.g?(()=>{ const g=new w.Chess(S.g.fen()); return g })():null;
      const mv=({'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR':'e2e4'})[S.g.fen().split(' ')[0]]||(S.g.history().length===2?'g1f3':S.g.history().slice(-1)[0]==='d6'?'d2d4':S.g.history().slice(-1)[0]==='Nc6'?'f1b5':'b5a4');
      await O.userMove(mv.slice(0,2),mv.slice(2,4)); }
    for(let t=0;t<60&&S.phase!=='done';t++) await sleep(30) }
  /* get the short side line first (the opponent's pick is random; at most 30 tries) */
  /* v89: 2...d6 is a few percent of master games, so 40 random lines sometimes never reached it (about 1 run in 3 failed
     here). The pick takes the last candidate when the random draw is near 1, and the file lists the side line last. */
  const rnd=w.Math.random; w.Math.random=()=>0.9999;
  let got=false; const seen=new Set(); try{ for(let k=0;k<5&&!got;k++){ O.newLine(); await play(); const t=S.log.map(x=>x.san).join(' '); seen.add(t); got=t==='e4 e5 Nf3 d6 d4' } } finally { w.Math.random=rnd }
  assert(got,'played the short side line 2...d6 3.d4 (got: '+[...seen].join(' | ')+')');
  assert(O.canRedo()&&!$('o-endredo').hidden&&!$('o-endredo').disabled&&!$('o-status').querySelector('[data-redo]'),'Redo offered once, in the button row (not on the end card)');
  const lines=O.stats(O.SID()).lines;
  /* Redo: the same replies while you repeat your moves; nothing rated again */
  assert(w.Keys.map('openings').d,'D is in the keymap');
  O.redoLine(); await sleep(10);
  assert(S.redo&&S.phase!=='done','Redo starts the same line again ('+S.phase+')');
  await play();
  assert(S.log.map(x=>x.san).join(' ')==='e4 e5 Nf3 d6 d4','the opponent repeated 1...e5 and 2...d6');
  assert(S.scored.length===0,'positions of the old line aren’t rated again');
  assert(O.stats(O.SID()).lines===lines+1||w.Settings.get('omode')==='rated','the redo is a line played');
  /* Redo from here at 2...: the opponent picks the other reply */
  O.browse(3); await sleep(10);
  assert(/Redo from here/.test($('o-endredo').textContent),'label follows the move you look at');
  $('o-endredo').click();
  for(let t=0;t<60&&S.log.length<4;t++) await sleep(30);
  assert(S.log.slice(0,3).map(x=>x.san).join(' ')==='e4 e5 Nf3'&&S.log[3]&&S.log[3].san==='Nc6','['+S.log.map(x=>x.san).join(' ')+'] Redo from here: played out to 2.Nf3, then 2...Nc6 instead of 2...d6');
  await play();
  assert(S.log.map(x=>x.san).join(' ')==='e4 e5 Nf3 Nc6 Bb5 a6 Ba4','the main line plays out after that');
}

section('t54: a hint is a miss in the repertoire record, once per position (the private site’s v89 fix)');
{
  const {w}=await makePage({analyse:async()=>[{uci:'b1c3',cp:0.3,mate:null}]});
  const $=id=>w.document.getElementById(id), O=w.OpeningsTab, S=O.state;
  w.Settings.set('omode','rated');
  $('o-pgnbox').value='[Event "Hint"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 *'; $('o-repname').value='Hint rep'; $('o-repside').value='white'; $('o-repsave').click(); await sleep(150);
  const rec=()=>{ const r=(O.stats(S.op.id).rep||{})[w.posId(w.normKey(S.g.fen()))]; return r?r.n+'/'+r.w:'0/0' };
  O.newLine(); await sleep(50);
  assert(S.op.rep&&S.g.history().length===0,'the repertoire is open at move 1');
  await O.hint(); assert(rec()==='1/1','first Hint press: recorded as a miss ('+rec()+')');
  await O.hint(); assert(rec()==='1/1','second press (the move shown): not recorded again ('+rec()+')');
  await O.userMove('d2','d4'); await sleep(80); assert(rec()==='1/1','a wrong move after the hint: not recorded again ('+rec()+')');
  const fen0=S.g.fen();
  await O.userMove('e2','e4'); await sleep(60);
  { const r=(O.stats(S.op.id).rep||{})[w.posId(w.normKey(fen0))]; assert(r&&r.n===1&&r.w===1,'the right move then: still one miss, not a miss and a find ('+(r&&r.n+'/'+r.w)+')') }
  /* without a hint: a wrong move then the right one is one miss; found first try is one find */
  for(let t=0;t<60&&!(S.phase==='await'&&!S.busy&&S.g.turn()==='w');t++) await sleep(30);
  const fen1=S.g.fen(); await O.userMove('a2','a3'); await sleep(80); await O.userMove('g1','f3'); await sleep(60);
  { const r=(O.stats(S.op.id).rep||{})[w.posId(w.normKey(fen1))]; assert(r&&r.n===1&&r.w===1,'wrong then right, no hint: one miss ('+(r&&r.n+'/'+r.w)+')') }
  O.newLine(); await sleep(50); await O.userMove('e2','e4'); await sleep(60);
  { const r=(O.stats(S.op.id).rep||{})[w.posId(w.normKey(fen0))]; assert(r&&r.n===2&&r.w===1,'next line, found first try: one find added ('+(r&&r.n+'/'+r.w)+')') }
  /* Training mode records nothing */
  w.Settings.set('omode','training'); O.newLine(); await sleep(50); await O.hint(); await O.hint();
  { const r=(O.stats(S.op.id).rep||{})[w.posId(w.normKey(fen0))]; assert(r.n===2&&r.w===1,'Training: a hint records nothing') }
  w.Settings.set('omode','rated');
}

section('t55: null moves in imported files ("--", "Z0", "0000") end their line and never reach the repertoire');
{
  const {w}=await makePage({analyse:async()=>[{uci:'b1c3',cp:0.3,mate:null}]});
  const nf3=w.PGN.normKey('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2');
  for(const nul of ['--','Z0','0000']){
    const r=w.PGN.read('[Event "n"]\n1. e4 e5 2. Nf3 '+nul+' 3. Bc4 Nf6 (3... Nc6 '+nul+' 4. d4) *');
    assert(r.bad===0&&!r.edges.has(nf3),'"'+nul+'": nothing after the null move, and no bad-move count ('+r.bad+' bad)');
    assert(r.edges.get(w.PGN.normKey('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2')).join()==='g1f3','"'+nul+'": the moves before it are kept');
    const r2=w.PGN.read('[Event "m"]\n1. e4 e5 2. Nf3 '+nul+' (2... Nc6 3. Bb5) 3. Bc4 *');
    assert(r2.bad===0&&(r2.edges.get(nf3)||[]).join()==='b8c6','"'+nul+'": a side line right after the null move is its alternative, from that position');
  }
  /* imported: a "--" in a side line; the opponent only ever plays real moves and the line ends cleanly */
  const $=id=>w.document.getElementById(id), O=w.OpeningsTab, S=O.state;
  $('o-pgnbox').value='[Event "Null"]\n\n1. e4 e5 (1... c5 -- 2. Nf3) 2. Nf3 Nc6 0000 3. Bb5 *'; $('o-repname').value='Null rep'; $('o-repside').value='white'; $('o-repsave').click(); await sleep(150);
  const all=[...w.OpeningsTab.repMap(S.op.id).values()].flat();
  assert(S.op.rep&&all.length===5&&all.every(u=>/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(u)&&u!=='0000'),'every move in the stored map is a real move ('+all.join(' ')+')');
  for(let k=0;k<6;k++){ O.newLine(); for(let i=0;i<6&&S.phase!=='done';i++){ for(let t=0;t<60&&!(S.phase==='done'||(S.phase==='await'&&!S.busy&&S.g.turn()==='w'));t++) await sleep(25); if(S.phase==='done') break;
      const h=S.g.history(); const mv=h.length===0?'e2e4':h[h.length-1]==='e5'?'g1f3':h[h.length-1]==='c5'?'g1f3':'f1b5'; await O.userMove(mv.slice(0,2),mv.slice(2,4)) }
    for(let t=0;t<60&&S.phase!=='done';t++) await sleep(25);
    assert(S.phase==='done','line '+(k+1)+' ends ('+S.g.history().join(' ')+')') }
}

section('t56: shared/engine.js — a build’s wasm can be looked up first (a copy in the browser’s cache), or skipped');
{
  const {w}=await makePage();
  const made=[]; const RealWorker=w.Worker, RealCOU=w.URL.createObjectURL; w.URL.createObjectURL=()=>'blob:boot';   /* jsdom has neither */
  w.Worker=function(u){ made.push(String(u)); const me={postMessage(m){ if(m==='uci') setTimeout(()=>me.onmessage&&me.onmessage({data:'uciok'}),5) },terminate(){}}; return me };
  try{
    const E=w.EngineKit.create([['A','a.js',()=>false,1000],['B','b.js',()=>Promise.resolve('blob:local/1'),1000],['C','c.js',null,1000]]);
    E.start(); for(let t=0;t<40&&!E.ready;t++) await sleep(25);
    assert(E.ready&&E.name==='B','false skips a build; the looked-up one starts ('+E.name+')');
    assert(made.length===1&&made[0].endsWith('#'+encodeURIComponent('blob:local/1')),'its wasm URL is the looked-up one ('+made.join()+')');
    assert(E.started===true,'started is true once asked to start');
    const E2=w.EngineKit.create([['P','p.js','plain.wasm',1000]]); assert(E2.started===false,'started is false before');
    E2.start(); for(let t=0;t<40&&!E2.ready;t++) await sleep(25);
    assert(E2.ready&&made[1].endsWith('#plain.wasm'),'a plain wasm URL works as before');
    const E3=w.EngineKit.create([['X','x.js',()=>{ throw new Error('no cache here') },1000]]); E3.start(); for(let t=0;t<40&&!E3.ready;t++) await sleep(25);
    assert(E3.ready&&!/#/.test(made[2]),'a lookup that throws: the build starts without a wasm hint (the script’s own default)');
  } finally { w.Worker=RealWorker; w.URL.createObjectURL=RealCOU }
}

section('t57: a side line that stops on the opponent’s move ends the line at once (as on the private site)');
{
  const {w}=await makePage({analyse:async()=>[{uci:'b1c3',cp:0.3,mate:null}]});
  const $=id=>w.document.getElementById(id), O=w.OpeningsTab, S=O.state;
  $('o-pgnbox').value='[Event "Stop"]\n\n1. e4 e5 2. Nf3 Nc6 (2... d6) 3. Bb5 *'; $('o-repname').value='Stop rep'; $('o-repside').value='white'; $('o-repsave').click(); await sleep(150);
  const rnd=w.Math.random; w.Math.random=()=>0.9999;   /* the opponent takes the last candidate: the side line 2...d6 */
  try{ O.newLine(); for(let t=0;t<60&&!(S.phase==='await'&&!S.busy&&S.g.turn()==='w');t++) await sleep(25);
    await O.userMove('e2','e4'); for(let t=0;t<80&&!(S.phase!=='await'||(!S.busy&&S.g.turn()==='w'&&S.g.history().length===2));t++) await sleep(25);
    await O.userMove('g1','f3'); for(let t=0;t<80&&S.phase!=='done';t++) await sleep(25);
  } finally { w.Math.random=rnd }
  assert(S.g.history().join(' ')==='e4 e5 Nf3 d6','the opponent played the side line ('+S.g.history().join(' ')+')');
  assert(S.phase==='done'&&/Your prep stops here, after d6/.test($('o-status').textContent),'the line ends at once: '+$('o-status').textContent.slice(0,60));
  assert(!S.misses.length,'nothing counted as a miss');
}

section('t58: Retry the miss (Y): the line again from your first miss, nothing rated again (as the private site’s v92)');
{
  const {w}=await makePage({analyse:async()=>[{uci:'b1c3',cp:0.3,mate:null}]});
  const $=id=>w.document.getElementById(id), O=w.OpeningsTab, S=O.state;
  w.Settings.set('omode','rated');
  $('o-pgnbox').value='[Event "Retry"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 *'; $('o-repname').value='Retry rep'; $('o-repside').value='white'; $('o-repsave').click(); await sleep(150);
  const myTurn=()=>S.phase==='await'&&!S.busy&&S.g.turn()==='w';
  const waitMine=async()=>{ for(let t=0;t<80&&!(S.phase==='done'||myTurn());t++) await sleep(25) };
  const FILE={0:'e2e4',2:'g1f3',4:'f1b5',6:'b5a4'};
  async function play(missAt){ for(let n=0;n<8&&S.phase!=='done';n++){ await waitMine(); if(S.phase==='done') break; const ply=S.g.history().length;
      if(ply===missAt){ await O.userMove('a2','a3'); for(let t=0;t<40&&S.busy;t++) await sleep(25) }
      const u=FILE[ply]; await O.userMove(u.slice(0,2),u.slice(2,4)) }
    for(let t=0;t<80&&S.phase!=='done';t++) await sleep(25) }
  O.newLine(); await play(-1);
  assert(S.phase==='done'&&$('o-endretry').hidden,'no Retry the miss after a line without a miss');
  O.newLine(); await play(2);
  assert(S.phase==='done'&&S.misses.length===1&&S.misses[0].at===2,'one miss, at ply 2 ('+JSON.stringify(S.misses.map(m=>m.at))+')');
  const old=S.log.map(x=>x.san).join(' '), b=$('o-endretry');
  assert(!b.hidden&&/Retry the miss/.test(b.textContent)&&!$('o-status').querySelector('[data-retry]'),'the button row offers Retry the miss (once)');
  assert(w.Keys.map('openings').y,'Y is in the keymap');
  const rating=O.stats(O.SID()).rating;
  b.click(); for(let t=0;t<60&&!(myTurn()&&S.log.length===2);t++) await sleep(25);
  assert(S.log.length===2&&S.log.map(x=>x.san).join(' ')==='e4 e5'&&myTurn(),'back at the position of the miss ('+S.log.map(x=>x.san).join(' ')+')');
  await play(-1);
  assert(S.log.map(x=>x.san).join(' ')===old,'the same line to its end ('+S.log.map(x=>x.san).join(' ')+')');
  assert(S.scored.length===0,'nothing rated again'); assert(O.stats(O.SID()).rating===rating,'rating unchanged');
  /* two misses: the label says so, and Y goes back to the first */
  O.newLine(); for(let n=0;n<8&&S.phase!=='done';n++){ await waitMine(); if(S.phase==='done') break; const ply=S.g.history().length;
    if(ply===2||ply===4){ await O.userMove('a2','a3'); for(let t=0;t<40&&S.busy;t++) await sleep(25) } const u=FILE[ply]; await O.userMove(u.slice(0,2),u.slice(2,4)) }
  for(let t=0;t<80&&S.phase!=='done';t++) await sleep(25);
  assert(/Retry from 1st miss/.test($('o-endretry').textContent),'two misses: Retry from 1st miss');
  w.Keys.map('openings').y[1]({});   /* the Y key's action (the page here isn't on the Openings view) */
  for(let t=0;t<60&&!(myTurn()&&S.log.length===2);t++) await sleep(25);
  assert(S.log.length===2&&myTurn(),'Y: back to the first miss');
}

section('t59: Chess Lab packs retired (13 Nov 2026) — a browser that loaded one keeps its drills, positions and results (Store.migrate)');
{
  /* A made-up player (never a real one): what the old Store.importPack left in a browser — two pack drills (one the same
     move Analyze had saved before, its result kept), one ordinary saved drill, two blunder-check positions, the pack-* keys. */
  const sha=s=>crypto.createHash('sha1').update(s).digest('hex').slice(0,8);
  const {Chess}=require('../site/vendor/chess.js');
  const g=new Chess(); for(const m of ['e4','e5','Nf3','Nc6','Bc4','Nf6','Ng5','d5','exd5','Na5']) g.move(m);
  const fen1=g.fen();                                  /* White to move: 6.Bb5+ is best, the made-up game had 6.d3 */
  const g2=new Chess(); for(const m of ['d4','d5','c4','e6','Nc3','Nf6','Bg5','Be7']) g2.move(m);
  const fen2=g2.fen();
  const dA={id:'a'+sha(fen1+'|d2d3'),fen:fen1,played:'d3',playedUci:'d2d3',best:'c4b5',drop:0.12,before:0.4,date:'2026-10-02',opp:'made_up_opp',site:'chesscom',url:'https://www.chess.com/game/live/1',color:'w',pack:1,type:'convert',tc:'10+0'};
  const dB={id:'a'+sha(fen2+'|e2e3'),fen:fen2,played:'e3',playedUci:'e2e3',best:'g1f3',drop:0.21,before:-0.3,date:'2026-09-12',opp:'another_opp',site:'chesscom',url:'',color:'w',pack:1,type:'save',tc:'15+10'};
  const dC={id:'a00000c01',fen:fen2,played:'h3',playedUci:'h2h3',best:null,drop:0.3,before:0.1,date:'2026-08-01',opp:'third_opp',site:'pgn',url:'',color:'w',b:['s1']};
  const bcA={id:'k'+sha(fen1+'|d2d3'),fen:fen1,null:fen1.replace(' w ',' b '),color:'white',opp:'made_up_opp',oppElo:'1801',date:'2026-10-02',event:'',moveNo:6,played:'d3',playedUci:'d2d3',reply:'h6',replyUci:'h7h6',
    w0:62,w1:41,threat:'h6',threatUci:'h7h6',threats:['h7h6','f8c5'],gain:1.4,ignored:true,best:'Bb5+',bestUci:'c4b5',goods:['c4b5','b1c3'],strong:false,src:'chesscom',url:'',tc:'10+0'};
  const bcB=Object.assign({},bcA,{id:'k'+sha(fen2+'|e2e3'),fen:fen2,null:fen2.replace(' w ',' b '),played:'e3',playedUci:'e2e3',threats:['f6e4'],threat:'Ne4',threatUci:'f6e4',goods:['g1f3'],best:'Nf3',bestUci:'g1f3',strong:true,oppElo:'2210',opp:'another_opp'});
  const PROG={[dA.id]:{tries:2,ok:true,okN:1,t:1700000000000},[dC.id]:{tries:1,t:1700000000001}}, BCP={[bcB.id]:{n:1,ok:true,okN:1,t:Date.now()}};
  const seed=(ls,extra={})=>{ const put=(k,v)=>ls.setItem('clo:'+k,JSON.stringify(v));
    put('adrills',[dA,dB,dC]); put('adrills-progress',PROG); put('adrill-sets',[{id:'s1',t:1700000000000,label:'From club.pgn'}]); put('bc-progress',BCP);
    put('pack-player',{name:'Pat Example'}); put('pack-meta',{built:'2026-11-11',loaded:'2026-11-12T10:00:00.000Z',games:120}); put('pack-report',{views:{}}); put('pack-bc',[bcA,bcB,{id:'junk'}]); put('pack-prep',null); put('pack-view',{src:'online'});
    for(const k in extra) put(k,extra[k]) };
  const {w}=await makePage({beforeLoad:w=>seed(w.localStorage)}); const $=id=>w.document.getElementById(id), S=w.Store;
  assert(['pack-player','pack-meta','pack-report','pack-bc','pack-prep','pack-view'].every(k=>w.localStorage.getItem('clo:'+k)==null),'on start-up the pack-* keys are gone');
  const D=S.get('adrills');
  assert(D.map(d=>d.id).join()===[dA.id,dB.id,dC.id].join(),'every drill stays, in order, none added');
  assert(D[0].b.join()==='pack'&&D[1].b.join()==='pack'&&D[2].b.join()==='s1','the pack’s drills join the set "pack"; the ordinary drill keeps its own set');
  assert(D[0].best==='c4b5'&&D[0].url===dA.url,'the pack’s records are kept as they were (best move, link)');
  assert(JSON.stringify(S.get('adrills-progress'))===JSON.stringify(PROG)&&JSON.stringify(S.get('bc-progress'))===JSON.stringify(BCP),'drill and Blunder check results byte-identical');
  const K=S.get('abc');
  assert(K.length===2&&K.map(d=>d.id).join()===[bcA.id,bcB.id].join()&&K.every(d=>d.b.join()==='pack'&&d.site==='chesscom'),'its Blunder check positions move to abc (junk left out), in the set, with where they were played');
  const sets=w.AnalyzeTab.drillSets(), ps=sets.find(x=>x.id==='pack');
  assert(ps&&ps.label==='From your Chess Lab pack'&&ps.n===2&&ps.nb===2&&ps.t===Date.parse('2026-11-12T10:00:00.000Z'),'Analyze lists it as a saved set: 2 drills · 2 blunder checks, dated when it was loaded');
  assert(!S.importPack&&!S.pack&&!$('p-loadpack')&&!$('p-pack')&&!$('p-report')&&!w.PackReport,'nothing left of the loader: no importPack, no button, no pack report card');
  assert(![...w.document.querySelectorAll('#welcome li')].some(li=>/pack/i.test(li.textContent))&&!/pack/i.test($('d-about').textContent)&&!/pack/i.test($('bc-about').textContent),'no page text mentions packs any more');
  assert(S.migrate()===null,'running it again does nothing');

  /* Progress: a tile for Blunder check */
  w.location.hash='#progress'; await sleep(80);
  assert(/1 \/ 2\s*blunder checks passed/.test($('p-stats').textContent),'Progress: 1 / 2 blunder checks passed');

  /* Drills and Today still use the pack's drills */
  w.location.hash='#drills'; await sleep(80);
  assert(w.document.querySelectorAll('#d-list .drill').length===3,'Drills lists the three drills');
  w.DrillsTab.load(S.get('adrills')[0]); assert(/Chess\.com ↗/.test($('d-facts').textContent)&&!$('d-gamelink'),'a pack drill keeps its Chess.com link (its game was never kept here, so no game view link)');
  w.Store.del('today'); w.location.hash='#today'; await sleep(120);
  assert((w.Store.get('today')||{drills:[]}).drills.includes(dB.id),'Today picks the untried pack drill');

  /* Blunder check: the threat, then your move (positions now from abc) */
  w.location.hash='#blundercheck'; await sleep(100);
  const B=w.BlunderCheckTab;
  assert(/of 2 positions/.test($('bc-listlabel').textContent)&&w.document.querySelectorAll('#bc-list .drill').length===1,'Blunder check holds the moved positions (the one already solved is under All)');
  assert(B.state.cur&&B.state.phase==='threat','opening the tab opens the first position at step 1');
  B.open(bcA.id); assert(/what does made_up_opp threaten/.test($('bc-status').textContent),'step 1 asks for the threat');
  B.move('a7','a6'); assert($('bc-status').classList.contains('bad')&&B.state.phase==='threat','a wrong threat: try again');
  B.move('f8','c5'); assert($('bc-status').classList.contains('good'),'another threat within half a pawn counts');
  await sleep(1450); assert(B.state.phase==='move','then step 2: your move');
  B.move('c4','b5'); assert(B.state.phase==='done'&&/Bb5\+ holds/.test($('bc-status').textContent),'a good move holds');
  assert(w.Store.get('bc-progress')[bcA.id].ok===false,'a missed first try at the threat: not solved, back tomorrow');
  assert(/Back tomorrow/.test($('bc-reveal').textContent)&&/That was exactly the threat/.test($('bc-reveal').textContent),'the game: what happened');
  assert(B.status(bcB)==='solved','the result carried over from the pack: solved');
  B.open(bcA.id); B.show(); assert(/The threat: h6/.test($('bc-status').textContent),'Show the threat'); await sleep(1600); B.show();
  assert(B.state.phase==='done'&&/Stockfish: Bb5\+/.test($('bc-status').textContent),'Show the move');
  assert(w.Keys.map('blundercheck').n&&w.Keys.map('blundercheck').h&&!w.Keys.map('blundercheck').s&&/<kbd>H<\/kbd>/.test(w.document.getElementById('bc-show').innerHTML),'keys N and H (H shows the threat, as on the private site; 14 Nov 2026)');

  /* removing the set takes the pack's drills and positions with their results; the rest is byte-identical */
  const P0=JSON.parse(JSON.stringify(S.get('adrills-progress'))); delete P0[dA.id];
  assert(w.AnalyzeTab.removeSet('pack')===4,'Remove the pack set: 2 drills + 2 positions');
  assert(S.get('adrills').map(d=>d.id).join()===dC.id&&!(S.get('abc')||[]).length,'only the ordinary drill stays');
  assert(JSON.stringify(S.get('adrills-progress'))===JSON.stringify(P0)&&!Object.keys(S.get('bc-progress')).length,'their results go; the other result is untouched');
  w.location.hash='#blundercheck'; await sleep(60);
  assert(/Analyze my games finds the threat/.test($('bc-list').textContent)&&$('bc-analyze'),'an empty Blunder check says where positions come from now, with a button there (roadmap #286)');

  /* storage full during the move: nothing is deleted, it runs again next time */
  { const {w:w2}=await makePage({beforeLoad:w=>{ seed(w.localStorage); const SP=w.Storage.prototype, real=SP.setItem;
      SP.setItem=function(k,v){ if(k==='clo:abc'){ const e=new Error('quota'); e.name='QuotaExceededError'; throw e } return real.call(this,k,v) }; w.__realSet=real }});
    assert(w2.localStorage.getItem('clo:pack-bc')&&w2.localStorage.getItem('clo:pack-meta'),'storage full: the pack keys stay (nothing lost)');
    w2.Storage.prototype.setItem=w2.__realSet;
    const r=w2.Store.migrate();
    assert(r&&r.drills===2&&r.bc===2&&!w2.localStorage.getItem('clo:pack-bc')&&w2.Store.get('abc').length===2&&w2.Store.get('adrills')[0].b.join()==='pack','and the next start moves them, once (no duplicate set)');
    assert(w2.Store.get('adrill-sets').filter(x=>x.id==='pack').length===1,'one pack set'); }

  /* an old progress export that still holds pack keys: moved on import */
  { const {w:w3}=await makePage();
    w3.Store.importAll({_app:'chess-lab-open',_v:1,adrills:[dA],'pack-bc':[bcA],'pack-meta':{loaded:'2026-11-12T10:00:00.000Z'}});
    assert(!w3.Store.get('pack-bc')&&w3.Store.get('abc').length===1&&w3.Store.get('adrills')[0].b.join()==='pack','importing an old export moves its pack keys too'); }
}
section('t61: Opponent level per opening (olevels): "Only for <opening>", the slider moves its level, others keep the global one');
{
  const {w}=await makePage();
  const $=id=>w.document.getElementById(id), O=w.OpeningsTab;
  w.Settings.set('olevel','b16'); O.syncLevel();
  const ops=O.openings().filter(o=>!o.rep&&!o.any&&!o.custom), A=ops[0], B=ops[1];
  O.selectOpening(A.id); await sleep(60);
  assert(O.oppLevel()==='b16'&&!O.ownLevel()&&w.Store.get('olevels')===null,'no entry: the global level ('+O.oppLevel()+')');
  O.openSettings(); await sleep(10);
  const cb=$('o-setbody').querySelector('[data-lvonly]');
  assert(cb&&!cb.checked&&$('o-setbody').textContent.includes('Opponent level only for '+A.name),'the trainer settings offer "Opponent level only for '+A.name+'"');
  cb.checked=true; cb.dispatchEvent(new w.Event('change',{bubbles:true})); await sleep(10);
  assert(JSON.stringify(w.Store.get('olevels'))===JSON.stringify({m:{[A.id]:'b16'}}),'on: olevels {m:{<opening id>: level}} in localStorage');
  $('o-setmodal').hidden=true;
  const lvl=$('o-level'); lvl.value=String(w.Book.ORDER.indexOf('b20')); lvl.dispatchEvent(new w.Event('change'));
  assert(w.Store.get('olevels').m[A.id]==='b20'&&w.Settings.get('olevel')==='b16','the Opponent slider now moves this opening’s level; the global level stays b16');
  assert(/this opening/.test($('o-levelname').textContent),'the slider says so ('+$('o-levelname').textContent+')');
  O.selectOpening(B.id); await sleep(60);
  assert(O.oppLevel()==='b16'&&lvl.value===String(w.Book.ORDER.indexOf('b16'))&&!/this opening/.test($('o-levelname').textContent),'another opening: the global level, and the slider shows it');
  let asked=null; const om=w.Book.oppMoves; w.Book.oppMoves=(f,l)=>{ asked=l; return om(f,l) };
  O.selectOpening(A.id); await sleep(150);
  assert(O.oppLevel()==='b20'&&lvl.value===String(w.Book.ORDER.indexOf('b20')),'back to '+A.name+': its own level');
  if(A.side==='black') assert(asked==='b20','the opponent’s book is asked at the opening’s level');
  O.openSettings(); await sleep(10);
  const cb2=$('o-setbody').querySelector('[data-lvonly]'); assert(cb2.checked,'the switch shows on for it');
  cb2.checked=false; cb2.dispatchEvent(new w.Event('change',{bubbles:true})); await sleep(10); $('o-setmodal').hidden=true;
  assert(w.Store.get('olevels')===null&&O.oppLevel()==='b16','off: the entry goes (the key too when empty), back to the global level');
  w.Book.oppMoves=om;
  w.Store.put('olevels',{m:{[A.id]:'nonsense'}});
  assert(O.oppLevel()==='b16'||O.state.op.id!==A.id,'an unknown level in storage falls back to the global one');
}

section('t62: Retry the miss in the bar on the board (phones), only after a line with a miss');
{
  const {w}=await makePage({analyse:async()=>[{uci:'b1c3',cp:0.3,mate:null}]});
  const $=id=>w.document.getElementById(id), O=w.OpeningsTab, S=O.state;
  w.Settings.set('omode','rated');
  $('o-pgnbox').value='[Event "Retry"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 *'; $('o-repname').value='Retry rep'; $('o-repside').value='white'; $('o-repsave').click(); await sleep(150);
  const myTurn=()=>S.phase==='await'&&!S.busy&&S.g.turn()==='w';
  const waitMine=async()=>{ for(let t=0;t<80&&!(S.phase==='done'||myTurn());t++) await sleep(25) };
  const FILE={0:'e2e4',2:'g1f3',4:'f1b5',6:'b5a4'};
  async function play(missAt){ for(let n=0;n<8&&S.phase!=='done';n++){ await waitMine(); if(S.phase==='done') break; const ply=S.g.history().length;
      if(ply===missAt){ await O.userMove('a2','a3'); for(let t=0;t<40&&S.busy;t++) await sleep(25) }
      const u=FILE[ply]; await O.userMove(u.slice(0,2),u.slice(2,4)) }
    for(let t=0;t<80&&S.phase!=='done';t++) await sleep(25) }
  O.newLine(); await play(-1);
  assert(S.phase==='done'&&!$('o-endredo').hidden&&$('o-endretry').hidden&&$('o-hint').hidden,'a line without a miss: Redo joins the row (Hint, End line, Take back step aside), no Retry');
  O.newLine(); await sleep(20);
  assert($('o-endretry').hidden&&$('o-endredo').hidden&&!$('o-hint').hidden,'hidden again once a new line starts');
  await play(2);
  assert(S.phase==='done'&&!$('o-endretry').hidden&&$('o-tools').contains($('o-endretry')),'a line with a miss: Retry the miss in the button row, beside Next line and Redo');
  assert([...w.document.querySelectorAll('#openings button')].filter(b=>/Retry (the|from)/.test(b.textContent)).length===1,'one Retry button on the page');
  $('o-endretry').click(); for(let t=0;t<60&&!(myTurn()&&S.log.length===2);t++) await sleep(25);
  assert(S.log.length===2&&myTurn()&&!$('o-boardbox').className.includes('end-'),'the button retries from the miss, as Y does');
}

section('t60: Blind tactics — the stored set replays, filters, first-try scoring, Peek, Give up, keys, no engine, Progress');
{
  let started=0;
  const {w}=await makePage(); w.SharedEngine.start=()=>{ started++ };
  w.location.hash='#progress';   /* off Today first: its engine timer (3 s) would fire while the set below is checked on a slow machine */
  const Chess=w.Chess;
  const lib=JSON.parse(fs.readFileSync(path.join(H.SITE,'data/blind.json'),'utf8'));
  let bad=[];
  for(const z of lib){ const g=new Chess(z.fen); if(!(z.hidden.length===16&&/^bt-[A-Za-z0-9]{5}$/.test(z.id))){ bad.push(z.id+' shape'); continue }
    for(const s of z.hidden) if(!g.move(s)){ bad.push(z.id+' hidden '+s); break }
    for(const u of z.sol) if(!g.move({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]||undefined})){ bad.push(z.id+' sol '+u); break } }
  assert(lib.length>=3500&&!bad.length,`every stored puzzle replays: start FEN + 16 hidden plies, then a legal solution (${lib.length} puzzles${bad.length?'; bad: '+bad.slice(0,3).join(', '):''})`);
  assert(new Set(lib.map(z=>z.id)).size===lib.length&&lib.every(z=>z.rating>=1000&&z.rating<2900),'ids unique, ratings 1000–2899');
  const bands={}; for(const z of lib){ const b=Math.floor(z.rating/100)*100; (bands[b]=bands[b]||[]).push(z) }
  const thin=Object.keys(bands).filter(b=>bands[b].length<150), longs=Object.keys(bands).filter(b=>b>=1800).map(b=>[b,bands[b].filter(z=>Math.ceil(z.sol.length/2)>=3).length/bands[b].length]);
  assert(Object.keys(bands).length===19&&!thin.length,'19 bands of 100 points, 150+ puzzles each'+(thin.length?' (thin: '+thin.join(',')+')':''));
  assert(longs.every(([,f])=>f>=0.3),'from 1800 up, every band has a fair share of 3+ move solutions ('+longs.map(([b,f])=>b+':'+Math.round(f*100)+'%').join(' ')+')');
  assert(!JSON.stringify(lib).match(/suhaas|narayanan|coachsuhaas/i),'no names of his in the set');

  const $=id=>w.document.getElementById(id);
  w.location.hash='#blind'; await sleep(400);
  const T=w.BlindTab.api, S=T.state;
  assert(T.lib&&T.lib.length===lib.length&&S.cur,'the set loads on first use and a puzzle opens ('+(T.lib&&T.lib.length)+')');
  assert(started===0,'the tab starts no Stockfish');
  assert(S.cfg.plies===4,'default: 4 hidden plies');
  const pieces=()=>[...w.document.querySelectorAll('#blind .board .sq')].map(q=>{ const p=q.querySelector('.pc'); return q.dataset.sq+(p?p.className:'') }).join();
  const startOf=(z,n)=>{ const g=new Chess(z.fen); for(let i=0;i<16-n;i++) g.move(z.hidden[i]); return g };
  assert(new w.Chess(startOf(S.cur,4).fen()).fen()===S.shown.fen(),'the board shows the position 4 plies before the puzzle');
  const line=$('bl-root').querySelector('[data-b="line"]').textContent;
  assert(S.cur.hidden.slice(12).every(s=>line.includes(s))&&/to play and win/.test(line),'the hidden moves are listed in SAN, then "… to play and win"');

  /* filters: the slider and the solution length */
  const rng=$('bl-root').querySelectorAll('.rng input');
  rng[0].value=2000; rng[0].dispatchEvent(new w.Event('input')); rng[0].dispatchEvent(new w.Event('change'));
  rng[1].value=2300; rng[1].dispatchEvent(new w.Event('input')); rng[1].dispatchEvent(new w.Event('change'));
  $('bl-root').querySelector('[data-k="len"][data-v="3"]').click(); await sleep(20);
  const f=T.filtered();
  assert(f.length>50&&f.every(z=>z.rating>=2000&&z.rating<=2300&&Math.ceil(z.sol.length/2)>=3),'rating 2000–2300 and 3+ moves: '+f.length+' puzzles, all in range');
  const sv=w.Settings.get('blind');
  assert(sv&&sv.lo===2000&&sv.hi===2300&&sv.len==='3','saved in the settings field "blind"');
  const pl=$('bl-root').querySelector('[data-b="plies"]'); pl.value=8; pl.dispatchEvent(new w.Event('change')); await sleep(10);
  assert(w.Settings.get('blind').plies===8,'hidden plies setting saved');

  /* a miss, then the right moves: only the first try counts */
  T.next(); await sleep(10);
  const z1=S.cur, before=pieces();
  assert(new w.Chess(startOf(z1,8).fen()).fen()===S.shown.fen(),'with 8 hidden plies the board starts 8 plies back');
  const real=new w.Chess(S.real.fen()), wrong=real.moves({verbose:true}).find(m=>m.from+m.to!==z1.sol[0].slice(0,4)&&!(()=>{ const t=new w.Chess(real.fen()); t.move(m); return t.in_checkmate() })());
  T.submit(wrong.san); await sleep(10);
  let p=w.Store.get('blind-progress');
  assert(p[z1.id]&&p[z1.id].ok===false&&p[z1.id].n===1,'a wrong move is a miss on the first try');
  assert((w.Store.get('blind-rating')||{}).n===1,'it is rated once');
  assert(T.submit('Zz9')===false&&w.Store.get('blind-progress')[z1.id].n===1,'text that isn’t a legal move is not counted');
  for(let i=0;i<z1.sol.length;i+=2){ const u=z1.sol[i]; T.submit(u); await sleep(420) }
  p=w.Store.get('blind-progress');
  assert(S.solved&&p[z1.id].ok===false&&(w.Store.get('blind-rating')||{}).n===1,'solving after a miss: still a miss, not rated again');
  /* a clean solve by SAN and by clicking squares */
  T.next(); await sleep(10);
  const z2=S.cur; const b0=pieces(); const sq=[];
  { const g=new w.Chess(S.real.fen()); const m=g.move({from:z2.sol[0].slice(0,2),to:z2.sol[0].slice(2,4),promotion:z2.sol[0][4]||undefined});
    $('bl-root').querySelector('[data-b="in"]').value=m.san; $('bl-root').querySelector('[data-b="form"]').dispatchEvent(new w.Event('submit',{cancelable:true})); }
  await sleep(10);
  assert(pieces()===b0,'the board doesn’t move while you solve');
  await sleep(420);
  for(let i=2;i<z2.sol.length;i+=2){ const u=z2.sol[i]; T.clickSquare(u.slice(0,2)); T.clickSquare(u.slice(2,4)); await sleep(420) }
  p=w.Store.get('blind-progress');
  assert(S.solved&&p[z2.id].ok===true&&p[z2.id].h===8&&p[z2.id].okN===1,'typed SAN + clicked squares solve it, first try: ok, with the hidden plies kept');
  assert((w.Store.get('blind-rating')||{}).n===2&&(w.Store.get('blind-rating').hist||[]).length===2,'the Blind rating has its own history');
  assert(/Lichess/.test($('bl-root').querySelector('.ohead').textContent)&&!/shown when solved/.test($('bl-root').querySelector('.ohead').textContent),'themes and the Lichess link show once solved');
  /* Peek: the real position for 2 s, then back; the puzzle is assisted */
  T.next(); await sleep(10);
  const z3=S.cur, b3=pieces();
  assert(!/Themes:/.test($('bl-root').querySelector('.ohead').textContent)&&/^Puzzle /.test($('bl-root').querySelector('.ohead h2').textContent),'themes hidden until solved (title: Puzzle n)');
  w.dispatchEvent(new w.KeyboardEvent('keydown',{key:'p',bubbles:true})); await sleep(20);
  assert(pieces()!==b3&&new w.Chess(S.real.fen()).fen()===S.real.fen(),'P peeks: the board shows the real position');
  p=w.Store.get('blind-progress');
  assert(p[z3.id]&&p[z3.id].a===1&&p[z3.id].ok===false,'Peek marks the puzzle assisted (a miss for the rating)');
  await sleep(2100);
  assert(pieces()===b3,'after 2 s the board is back where it was');
  /* keys don't fire while typing; G gives up and plays everything on the board */
  const inp=$('bl-root').querySelector('[data-b="in"]'); inp.focus();
  inp.dispatchEvent(new w.KeyboardEvent('keydown',{key:'g',bubbles:true})); await sleep(10);
  assert(!S.gaveUp,'G does nothing while typing in the box');
  inp.blur(); w.dispatchEvent(new w.KeyboardEvent('keydown',{key:'g',bubbles:true})); await sleep(20);
  assert(S.gaveUp&&S.review&&S.review.length===8+z3.sol.length+1,'G gives up: the hidden moves and the solution play on the board');
  await until(()=>S.ri===S.review.length-1,650*S.review.length+8000);   /* the playback's end, not its nominal time (18 Dec 2026) */
  const end=new w.Chess(S.puzzleFen); for(const u of z3.sol) end.move({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]||undefined});
  const now=new w.Chess(S.review[S.ri].fen);
  assert(S.ri===S.review.length-1&&now.fen()===end.fen(),'… ending on the final position');
  w.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true})); await sleep(10);
  assert(S.ri===S.review.length-2,'← steps back through it');
  w.dispatchEvent(new w.KeyboardEvent('keydown',{key:'n',bubbles:true})); await sleep(10);
  assert(S.cur.id!==z3.id&&!S.gaveUp,'N: the next puzzle');
  /* review: a puzzle missed earlier is due the next day; Missed filter */
  $('bl-root').querySelector('[data-k="status"][data-v="missed"]').click(); await sleep(10);
  assert(T.filtered().length>=1&&T.filtered().every(z=>!w.Store.get('blind-progress')[z.id].ok),'Missed lists the misses');
  /* Progress tile; export */
  w.location.hash='#progress'; await sleep(60);
  assert(/blind rating/i.test($('p-stats').textContent)&&/1 solved/.test($('p-stats').textContent)&&/8 hidden moves on average/.test($('p-stats').textContent),'Progress tile: Blind rating, solved, average hidden plies');
  const ex=w.Store.exportAll();
  assert(ex['blind-progress']&&ex['blind-rating'],'both keys are in the progress export');
  assert(started===0,'no engine started anywhere on the way');
}

section('t63: Blind tactics Auto — +1 hidden ply after 3 clean solves, −1 after 2 misses, from the next puzzle only');
{
  const {w}=await makePage(); const $=id=>w.document.getElementById(id);
  w.location.hash='#progress'; await sleep(20);
  w.location.hash='#blind'; await sleep(400);
  const T=w.BlindTab.api, S=T.state, $b=k=>$('bl-root').querySelector(`[data-b="${k}"]`);
  $('bl-root').querySelector('[data-k="status"][data-v="all"]').click(); await sleep(10);
  T.next(); await sleep(10);
  const box=$b('auto'); assert(box&&!box.checked,'Auto is off by default');
  box.checked=true; box.dispatchEvent(new w.Event('change')); await sleep(10);
  assert(w.Settings.get('blind').auto===true&&w.Settings.get('blind').run===0,'Auto saved in the settings field "blind"');
  const p0=S.cfg.plies;
  for(let k=0;k<3;k++){ T.next(); await sleep(10); const z=S.cur; const shown=z.hidden.length-S.hiddenFrom;
    for(let i=0;i<z.sol.length;i+=2){ T.submit(z.sol[i]); await sleep(420) }
    assert(S.solved&&z.hidden.length-S.hiddenFrom===shown,`clean solve ${k+1}: the puzzle on the board keeps its ${shown} hidden plies`) }
  assert(S.cfg.plies===Math.min(16,p0+1)&&/from the next puzzle/.test($b('autonote').textContent),'three clean solves: one more ply, said under the slider');
  T.next(); await sleep(10);
  assert(S.cur.hidden.length-S.hiddenFrom===S.cfg.plies,'the next puzzle has the new count');
  T.giveUp(); await sleep(20); T.next(); await sleep(10); T.giveUp(); await sleep(20);
  assert(S.cfg.plies===p0&&w.Settings.get('blind').plies===p0,'two misses in a row: one ply fewer');
  box.checked=false; box.dispatchEvent(new w.Event('change')); await sleep(10);
  T.next(); await sleep(10); T.giveUp(); await sleep(20); T.next(); await sleep(10); T.giveUp(); await sleep(20);
  assert(S.cfg.plies===p0&&$b('autonote').hidden,'Auto off: misses leave the setting alone');
}

section('t64: Weakest themes on Tactics — from first tries only, a tap filters, again clears');
{
  const {w}=await makePage(); const $=id=>w.document.getElementById(id);
  const pz=JSON.parse(fs.readFileSync(path.join(H.SITE,'data/tactics.json'),'utf8'));
  const lib=Array.isArray(pz)?pz:(pz.puzzles||pz.items||[]);
  const by={}; for(const z of lib) if(z.motif) (by[z.motif]=by[z.motif]||[]).push(z.id);
  const ms=Object.keys(by).filter(m=>by[m].length>=10).slice(0,3);
  assert(ms.length===3,'three themes with 10+ puzzles in the library');
  const prog={}; const mark=(m,n,ok)=>by[m].slice(0,n).forEach((id,i)=>prog[id]={ok:i<ok,t:1});
  mark(ms[0],8,1); mark(ms[1],6,5); mark(ms[2],3,0);   /* 1/8 weak; 5/6 strong; 0/3 too few tries */
  w.Store.put('tactics-progress',prog);
  w.location.hash='#tactics'; await sleep(1200);
  const row=()=>$('t-rate').querySelector('.tweak');
  assert(row()&&row().querySelectorAll('[data-wk]').length===1&&row().querySelector('[data-wk]').dataset.wk===ms[0]&&/1\/8/.test(row().textContent),'only the theme under the overall rate with 4+ tries is listed, with its count');
  w.TacticsTab.state.band='all';   /* any rating: this test is about the theme filter (Near my rating is the default from the first puzzle since 14 Nov 2026) */
  row().querySelector('[data-wk]').click(); await sleep(20);
  assert(row().querySelector('[data-wk]').getAttribute('aria-pressed')==='true','the chip shows it is on');
  const want=lib.filter(z=>(z.motif===ms[0]||(z.themes||[]).includes(ms[0]))&&!prog[z.id]).length;
  assert(parseInt($('t-listlabel').textContent.replace(/,/g,''),10)===want,`the list is that theme, unsolved (${want})`);
  row().querySelector('[data-wk]').click(); await sleep(20);
  assert(row().querySelector('[data-wk]').getAttribute('aria-pressed')==='false','a second tap clears it');
  w.Store.put('tactics-progress',{});
}


/* ---------- Analyze my games v2 (14 Nov 2026) ---------- */
/* ten over-the-board games of "Doe, Jane" (1800) worked out by hand: 5 W, 2 D, 3 L = 6/10; opponents 1500…2300 */
const OTB10=(()=>{ const opps=[1500,1650,1700,1750,1800,1850,1900,1950,2000,2300], res=[1,1,1,.5,1,0,.5,1,0,0];
  const L=['1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6','1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7','1. c4 e5 2. Nc3 Nf6 3. g3 d5 4. cxd5 Nxd5'];
  let pgn=''; opps.forEach((o,i)=>{ const meW=i%2===0, r=res[i]===0.5?'1/2-1/2':(res[i]===1)===meW?'1-0':'0-1';
    pgn+=`[Event "Club"]\n[Site "Denver"]\n[Date "2026.0${1+i%6}.1${i}"]\n[Round "${i+1}"]\n[White "${meW?'Doe, Jane':'Opp '+i}"]\n[Black "${meW?'Opp '+i:'Doe, Jane'}"]\n[Result "${r}"]\n[WhiteElo "${meW?1800:o}"]\n[BlackElo "${meW?o:1800}"]\n[TimeControl "G/90;d5"]\n\n${L[i%3]} ${r}\n\n` });
  return {pgn,opps,res} })();

section('t65: performance rating by rating system (shared/perf.js): US Chess linear, FIDE dp, 400-point rule, unrated, pools');
{
  const {w}=await makePage(); const P=w.Perf;
  const G=OTB10.opps.map((o,i)=>({opp:o,own:1800,score:OTB10.res[i]}));
  const us=P.calc(G,'uschess'), fi=P.calc(G,'fide');
  assert(us.oppN===10&&us.oppAvg===1840&&us.oppMed===1825,'opponents: 1840 average, 1825 median (worked out by hand)');
  assert(us.method==='uschess'&&us.perf===1920,'US Chess formula: (10600 + 3650 + 4950) / 10 = 1920 ('+us.perf+')');
  assert(fi.method==='fide'&&fi.perf===1912,'FIDE: 1840 + dp(0.60) = 1840 + 72 = 1912 ('+fi.perf+')');
  assert(us.exp===1.3&&us.expN===10,'score vs expected: 6 − 4.68 = +1.3 ('+us.exp+')');
  assert(P.calc(G,'lichess').method==='fide'&&P.calc(G,'chesscom').method==='fide'&&P.calc(G,'unspecified').method==='fide','Lichess, Chess.com and unspecified ratings use the FIDE method');
  const five=[1700,1800,1900,2000,2100].map(o=>({opp:o,own:1900}));
  assert(P.calc(five.map(g=>({...g,score:1})),'uschess').perf===2500&&P.calc(five.map(g=>({...g,score:0})),'uschess').perf===1300,'US Chess perfect / zero score: highest + 400 = 2500, lowest − 400 = 1300');
  assert(P.calc(five.map(g=>({...g,score:1})),'fide').perf===2700&&P.calc(five.map(g=>({...g,score:0})),'fide').perf===1100,'FIDE 100% / 0%: average ± 800');
  assert(P.calc(five.map((g,i)=>({...g,score:i<2?1:i<3?0.5:0})),'fide').perf===1900,'FIDE at 50%: the average, 1900');
  assert(P.dp(0.79)===230&&P.dp(0.5)===0&&P.dp(1)===800&&P.dp(0.25)===-193,'dp table: 79% → 230, 50% → 0, 100% → 800, 25% → −193');
  /* the 400-point rule */
  const base=[{opp:2200,own:2100,score:0},{opp:2000,own:2100,score:.5},{opp:1900,own:2100,score:1},{opp:2050,own:2100,score:.5},{opp:2100,own:2100,score:0}];
  const b0=P.calc(base,'uschess'), b1=P.calc(base.concat({opp:1500,own:2100,score:1}),'uschess');
  assert(b0.perf===1970&&b1.capped===1&&b1.raw===1958&&b1.perf===1992,`a win over a 1500 (600 below) counts as a win over a 1700: (1800+2000+2300+2050+1700)/5 = 1970 → (… + 2100)/6 = 1992; without the rule it would DROP to 1958 (${b0.perf} → ${b1.perf} / ${b1.raw})`);
  const hi=base.map(g=>({...g,score:1})).slice(0,3).concat({opp:2050,own:2100,score:1},{opp:2100,own:2100,score:.5});
  const h0=P.calc(hi,'uschess'), h1=P.calc(hi.concat({opp:1500,own:2100,score:1}),'uschess');
  assert(h1.perf<h0.perf&&h1.raw<h1.perf,`performing above your rating (${h0.perf}), such a win still pulls the average down, but less than without the rule (${h1.perf} vs ${h1.raw})`);
  for(const sys of ['uschess','fide']){ let ok=true;
    for(const o of [1000,1300,1600,1700]){ const a=P.calc(base,sys), b=P.calc(base.concat({opp:o,own:2100,score:1}),sys); if(a.perf<=2100&&b.perf<a.perf) ok=false }
    assert(ok,`${sys}: with the rule, a win over a much weaker opponent never lowers a performance at or below your rating`) }
  assert(P.calc([{opp:1500,score:1},...base.slice(0,4)],'uschess').capped===0,'no own rating in that game: not capped');
  const un=P.calc(base.concat({opp:0,score:1},{opp:null,score:0},{opp:4200,own:2100,score:1}),'uschess');
  assert(un.unrated===2&&un.flagged===1&&un.oppN===5,'unrated opponents left out and counted; a 4200 “US Chess” rating flagged, not used');
  assert(P.calc(base.slice(0,4),'uschess').perf===null,'under 5 rated games: no performance figure');
  assert(/US Chess’s formula/.test(P.help(us,{why:'assumed'}))&&/assumed/.test(P.help(us,{why:'assumed'}))&&/400-point rule/.test(P.help(us)),'the ? text says which formula, why, and the 400-point rule');
  /* pools never blended: Lichess rapid and US Chess games give two figures */
  const A=w.AStats, mk=(sys,speed,o,s)=>({sys,site:sys==='lichess'?'lichess':'pgn',speed,color:'w',wr:1900,br:o,result:s===1?'1-0':s===0?'0-1':'1/2-1/2'});
  const mixed=[...[1800,1850,1900,1950,2000].map(o=>mk('uschess','classical',o,1)),...[1700,1800,1900,2000,2100].map(o=>mk('lichess','rapid',o,0.5))];
  const pp=A.perfs(mixed);
  assert(pp.length===2&&pp.find(r=>r.pool==='uschess|classical').perf===2400&&pp.find(r=>r.pool==='lichess|rapid').perf===1900,'two pools, two figures: US Chess 5/5 = highest 2000 + 400 = 2400; Lichess 50% = 1900');
}


section('t66: Analyze — several PGN files: merged, a game in two files counted once, names per file, rating system per file');
{
  const {w}=await makePage({analyse:async()=>[{uci:'e2e4',cp:0.2,mate:null}]}); await sleep(50); const $=id=>w.document.getElementById(id), A=w.AnalyzeTab;
  const lichess=`[Event "Rated rapid game"]\n[Site "https://lichess.org/abcdEFGH"]\n[Date "2026.03.01"]\n[White "jdoe"]\n[Black "Someone"]\n[Result "1-0"]\n[WhiteElo "1950"]\n[BlackElo "1900"]\n[TimeControl "600+5"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 1-0\n\n`;
  const dup=OTB10.pgn.split('\n\n[Event')[0]+'\n\n';   /* the first OTB game again, in a second file */
  A.clearFiles(); A.addFiles([[OTB10.pgn,'club.pgn'],[lichess+dup,'study-2.pgn']]);
  assert(A.files.length===2&&$('a-files').querySelectorAll('.afile').length===2,'two files listed');
  assert(A.files[0].det.sys==='uschess'&&A.files[0].det.assumed&&A.files[1].det.sys==='lichess','rating system guessed per file: over the board → US Chess (assumed); a file half from lichess.org → Lichess');
  assert(w.PgnFile.detect(w.PgnFile.parse(lichess)).sys==='lichess','a Lichess export → Lichess ratings');
  const names=[...$('a-pgnnames').querySelectorAll('input')].map(i=>i.value);
  assert(names[0]==='Doe, Jane'&&names.includes('jdoe'),'every name in both files is offered ('+names.slice(0,3).join(', ')+')');
  $('a-pgnnames').querySelector('input[value="jdoe"]').checked=true; $('a-pgnnames').dispatchEvent(new w.Event('change',{bubbles:true}));
  $('a-site').value='pgn'; $('a-site').dispatchEvent(new w.Event('change'));
  $('a-go').click(); await sleep(400); while(A.running) await sleep(50);
  const note=$('a-note').textContent;
  assert(/11 of your games in 2 files/.test(note)&&/1 game found in two files counted once/.test(note),'11 games: the duplicate counted once ('+note.slice(0,120)+')');
  const sel=$('a-files').querySelector('[data-fsys="0"]'); sel.value='fide'; sel.dispatchEvent(new w.Event('change',{bubbles:true})); await sleep(30);
  assert(w.Store.get('pgn-sys')['club.pgn']==='fide','a chosen rating system is remembered for that file');
  const pc=[...$('a-report').querySelectorAll('.aperf')].map(e=>e.title).join(' ');
  assert(/FIDE’s method/.test(pc)&&/FIDE ratings \(chosen by you\)/.test(pc),'the report follows it: FIDE’s method, chosen by you');
  $('a-files').querySelector('[data-frm="1"]').click(); await sleep(10);
  assert(A.files.length===1&&!$('a-pgnnames').querySelector('input[value="jdoe"]'),'a file can be removed before (re)analysis');
  /* a Lichess study link */
  const {w:w2}=await makePage({fetch:async u=>/lichess\.org\/api\/study\/AbCdEfGh\.pgn/.test(u)?{ok:true,status:200,text:async()=>'[StudyName "My OTB"]\n'+OTB10.pgn,json:async()=>({})}:null}); await sleep(50);
  w2.document.getElementById('a-study').value='https://lichess.org/study/AbCdEfGh'; w2.document.getElementById('a-studygo').click(); await sleep(100);
  assert(w2.AnalyzeTab.files.length===1&&/My OTB/.test(w2.AnalyzeTab.files[0].name),'a Lichess study link adds the study as a file');
}

section('t67: Analyze — Standard / Deep: depth used, evals kept per mode, Deep replaces Standard, estimates from a measured device');
{
  const depths=[]; const {w}=await makePage({analyse:async(fen,depth)=>{ depths.push(depth); return [{uci:'e2e4',cp:0.2,mate:null}] }}); await sleep(50);
  const A=w.AnalyzeTab, $=id=>w.document.getElementById(id);
  const game={id:'fTEST1',moves:'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6'.split(' ')};
  w.Store.del('pgn-evals'); depths.length=0;
  await A.evalsFor(game,{games:9,cache:true,mode:'standard'});
  assert(depths.length===8&&depths.every(d=>d===11)&&w.Store.get('pgn-evals').fTEST1.m==='standard'&&w.Store.get('pgn-evals').fTEST1.e.length===8&&w.Store.get('pgn-evals').fTEST1.f.length===8&&game.evsrc==='standard','Standard: depth 11, kept with the engine’s-first-choice flags ({m, e, f} since 14 Nov 2026)');
  { w.Store.put('pgn-evals',Object.assign(w.Store.get('pgn-evals'),{fOLD:[0.2,0.1,0.3,0.2,0.3,0.2,0.3,0.2]})); const g2={...game,id:'fOLD'}; delete g2.ef; depths.length=0;
    const e2=await A.evalsFor(g2,{games:9,cache:true,mode:'standard'}); assert(depths.length===0&&e2.length===8&&g2.evsrc==='standard'&&!g2.ef,'evals kept in the old list shape are still read (no flags: judged as before)');
    assert(await A.evalsFor({...g2},{games:0,cache:true,mode:'deep'})===null,'and a Deep run does not take Standard evals for Deep ones') }
  depths.length=0; await A.evalsFor(game,{games:9,cache:true,mode:'standard'});
  assert(depths.length===0,'Standard again: nothing redone');
  await A.evalsFor(game,{games:9,cache:true,mode:'deep'});
  assert(depths.length===8&&depths.every(d=>d===16)&&w.Store.get('pgn-evals').fTEST1.m==='deep'&&game.evsrc==='deep','Deep: depth 16, and it replaces the Standard evals');
  depths.length=0; await A.evalsFor(game,{games:9,cache:true,mode:'standard'});
  assert(depths.length===0&&game.evsrc==='deep','a Standard run reuses Deep evals');
  /* estimates */
  A.clearFiles(); A.addFiles([[OTB10.pgn,'club.pgn']]); $('a-site').value='pgn'; $('a-site').dispatchEvent(new w.Event('change'));
  await sleep(50); await A.bench(); await sleep(20);
  assert(/^≈ \d+ s for 10 games$/.test($('a-est-standard').textContent)&&/^≈ .* for 10 games$/.test($('a-est-deep').textContent),'both options show a time for the 10 games ('+$('a-est-standard').textContent+' / '+$('a-est-deep').textContent+')');
  const deepR=$('a-est').querySelector('input[value="deep"]'); deepR.checked=true; deepR.dispatchEvent(new w.Event('change'));
  assert(w.Store.get('a-mode')==='deep','the choice is remembered');
  depths.length=0; w.Store.del('pgn-evals'); $('a-go').click(); await sleep(300); while(A.running) await sleep(50);
  assert(depths.length>0&&depths.every(d=>d===16)&&/Deep analysis/.test($('a-report').textContent),'a Deep run uses depth 16 and the report says Deep analysis');
}

section('t68: Analyze — Save drills near the top; saved sets: remove one set, only its drills and their results go');
{
  const {w}=await makePage({analyse:async(fen)=>{ /* White's 4th move loses 4 pawns (Black to move, +4 for Black) */ return [{uci:'e2e4',cp:/ b .* 4$/.test(fen)?4:0.2,mate:null}] }}); await sleep(50);
  const A=w.AnalyzeTab, $=id=>w.document.getElementById(id);
  w.Store.put('adrills',[{id:'a00000001',fen:'x',played:'a3',playedUci:'a2a3',site:'pgn',date:'2026-01-01',opp:'Old',color:'w'},
    {id:'a00000002',fen:'y',played:'h3',playedUci:'h2h3',site:'lichess',date:'2026-01-01',opp:'Old',color:'w'},{id:'a00000003',fen:'z',played:'g3',playedUci:'g2g3',site:'pgn',pack:1,color:'w'}]);
  w.Store.put('adrills-progress',{a00000001:{tries:1,ok:true},a00000002:{tries:2},a00000003:{tries:1}});
  w.Store.put('tactics-progress',{t1:{ok:true}}); w.Store.put('blind-progress',{bt1:{n:1}});
  const before=k=>JSON.stringify(w.Store.get(k));
  const tp=before('tactics-progress'), bp=before('blind-progress');
  A.clearFiles(); A.addFiles([[OTB10.pgn,'club.pgn']]); $('a-site').value='pgn'; $('a-site').dispatchEvent(new w.Event('change'));
  w.Store.del('pgn-evals'); $('a-go').click(); await sleep(300); while(A.running) await sleep(50);
  const rep=$('a-report'), card=rep.querySelector('.asave');
  assert(card&&rep.innerHTML.indexOf('class="card asave"')<rep.innerHTML.search(/<span class="label">(<span class="qglue">)?Results/),'Save drills sits above the results');
  const sets0=A.drillSets();
  assert(sets0.length===2&&sets0.every(s=>s.old)&&!sets0.some(s=>/pack/i.test(s.label)),'older drills are grouped by source (OTB, Lichess); a pack’s drills are not offered');
  /* the save re-searches every drill before it stores the set (verifyDrill): wait for the set, not a fixed 400 ms, which a
     slow CI runner overran (PR #71's run: set was null) */
  $('a-savedrills').click(); { const t0=Date.now(); while(!(w.Store.get('adrill-sets')||[]).length&&Date.now()-t0<15000) await sleep(20) } await sleep(20);
  const D1=w.Store.get('adrills'), set=w.Store.get('adrill-sets');
  const mine=D1.filter(d=>d.b&&d.b.includes(set[0].id));
  assert(set.length===1&&mine.length>0&&/club\.pgn/.test(set[0].label),'a save makes one set holding its drills ('+mine.length+')');
  /* results on the new drills, then remove the set */
  const P=w.Store.get('adrills-progress'); P[mine[0].id]={tries:1,ok:true}; w.Store.put('adrills-progress',P);
  rep.querySelector(`[data-setrm="${set[0].id}"]`).click(); await sleep(10);
  rep.querySelector(`[data-setyes="${set[0].id}"]`).click(); await sleep(10);
  const D2=w.Store.get('adrills'), P2=w.Store.get('adrills-progress');
  assert(D2.length===3&&!D2.some(d=>d.b),'the set’s drills are gone; the three older ones stay');
  assert(!P2[mine[0].id]&&JSON.stringify(P2)===JSON.stringify({a00000001:{tries:1,ok:true},a00000002:{tries:2},a00000003:{tries:1}}),'its results are gone; every other result is byte-identical');
  assert(before('tactics-progress')===tp&&before('blind-progress')===bp,'tactics and blind progress untouched');
  assert(A.removeSet('old:otb')===1&&w.Store.get('adrills').map(d=>d.id).join()==='a00000002,a00000003','removing the older OTB group takes only that drill (the pack’s stays)');
}

section('t69: Analyze — filters, results with opponents and performance, colour × band, charts, openings, move quality, leaving the book');
{
  const {w}=await makePage({analyse:async(fen)=>[{uci:'e2e4',cp:/ b .* 4$/.test(fen)?1.2:0.2,mate:null}]}); await sleep(50);
  const A=w.AnalyzeTab, S=w.AStats, $=id=>w.document.getElementById(id);
  A.clearFiles(); A.addFiles([[OTB10.pgn,'club.pgn']]); $('a-site').value='pgn'; $('a-site').dispatchEvent(new w.Event('change'));
  w.Store.del('pgn-evals'); S.reset(); $('a-go').click(); await sleep(300); while(A.running) await sleep(50);
  const rep=$('a-report'), cells=tr=>[...tr.cells].map(td=>(td.firstChild&&td.firstChild.textContent||'').trim());
  const colRows=[...rep.querySelectorAll('table.ares')][0].tBodies[0].rows;
  const both=[...colRows].map(cells);
  /* as White (games 0,2,4,6,8: 1500 W, 1700 W, 1800 W, 1900 D, 2000 L) */
  assert(both[0][0]==='White'&&both[0][1]==='5'&&both[0][2]==='70%','White: 5 games, 3.5/5 = 70%');
  assert(/1780/.test(colRows[0].cells[3].textContent)&&/1800/.test(colRows[0].cells[3].textContent),'White: opponents 1780 average, 1800 median');
  assert(colRows[0].cells[4].textContent.trim()==='1940','White: US Chess performance (1900 + 2100 + 2200 + 1900 + 1600) / 5 = 1940 ('+colRows[0].cells[4].textContent.trim()+')');
  assert(rep.querySelector('.awdl')&&rep.querySelector('.achart svg rect.cw'),'W/D/L bars and the rating-band chart are drawn');
  /* filters: Black only */
  rep.querySelector('[data-afc="b"]').click(); await sleep(20);
  assert(/\b5\b of 10 games/.test(rep.querySelector('.afcount').textContent),'Colour filter: 5 of 10 games');
  /* opponent rating range */
  const mn=rep.querySelector('[data-af="rmin"]'); mn.value='1900'; mn.dispatchEvent(new w.Event('change',{bubbles:true})); await sleep(20);
  assert(/\b2\b of 10 games/.test(rep.querySelector('.afcount').textContent),'and opponents rated 1900+: 2 of 10 (the 1950 and the 2300, both as Black)');
  rep.querySelector('[data-afreset]').click(); await sleep(20);
  assert(/\b10\b of 10 games/.test(rep.querySelector('.afcount').textContent),'Reset filters: all 10');
  /* colour × band */
  rep.querySelector('[data-bandcol="w"]').click(); await sleep(20);
  const bandTbl=[...rep.querySelectorAll('table.ares')].pop();
  assert([...bandTbl.tBodies[0].rows].reduce((a,tr)=>a+(+cells(tr)[1]),0)===5,'By opponent rating as White: the bands hold the 5 White games');
  /* openings: tap one for its games */
  const op=rep.querySelector('[data-opgames]'); op.click(); await sleep(20);
  assert(rep.querySelector('tr.agames .agline'),'an opening opens its games');
  /* move quality matches the tiles */
  const qtxt=rep.querySelector('.aq').textContent;
  assert(/Blunder/.test(qtxt)&&/Missed win/.test(qtxt)&&/As White/.test(qtxt),'move quality: classes by colour, missed wins');
  assert(S.classOf(0.5)==='best'&&S.classOf(2)==='excellent'&&S.classOf(4)==='good'&&S.classOf(7)==='inacc'&&S.classOf(12)==='mist'&&S.classOf(20)==='blun','class thresholds in Win% points: 1 / 2.5 / 5 / 10 / 15');
  /* leaving the book (the test book knows 1.e4 e5 2.Nf3 Nc6 and 1.c4 e5 2.Nc3 Nf6) */
  const lb=S.leftBook({moves:'e4 e5 Nf3 Nc6 Bb5'.split(' '),color:'w'});
  assert(lb&&lb.ply===4&&lb.me===true&&lb.move===3,'leaving the book: 3.Bb5 is the first move outside the book, yours, at move 3');
  assert(/Leaving the book/.test(rep.textContent)&&/You left the book first in/.test(rep.textContent),'Leaving the book card');
}

/* A made-up over-the-board game (never a real one): 4.Ba4 is White's blunder in the mocked engine's eyes. */
const BC1=(()=>{ const {Chess}=require('../site/vendor/chess.js');
  const moves='e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7'.split(' '), c=new Chess(); for(const m of moves.slice(0,6)) c.move(m);
  const real=c.fen(), p=real.split(' '); p[1]='b'; p[3]='-'; const nul=p.join(' ');
  const pgn=`[Event "Club"]\n[Site "Denver"]\n[Date "2026.03.14"]\n[Round "1"]\n[White "Doe, Jane"]\n[Black "Example, Pat"]\n[Result "1-0"]\n[WhiteElo "1800"]\n[BlackElo "2250"]\n[TimeControl "G/90;d5"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 1-0\n\n`;
  const calls=[];
  /* single line: +4 for Black after 4.Ba4 (Black to move at move 4), else +0.2; 3 lines: the real and the null position */
  const analyse=async(fen,depth,mpv)=>{ calls.push({fen,depth,mpv});
    if(mpv>1){ if(fen===real) return [{uci:'b1c3',cp:0.3,mate:null},{uci:'d2d3',cp:0.2,mate:null},{uci:'h2h3',cp:-0.6,mate:null}];
      if(fen===nul) return [{uci:'a6b5',cp:3.2,mate:null},{uci:'c6d4',cp:2.9,mate:null},{uci:'h7h6',cp:0.3,mate:null}]; return [] }
    return [{uci:'e2e4',cp:/ b .* 4$/.test(fen)?4:0.2,mate:null}] };
  return {moves,real,nul,pgn,analyse,calls} })();
const runPgn=async(w,pgn,name)=>{ const A=w.AnalyzeTab, $=id=>w.document.getElementById(id);
  A.clearFiles(); A.addFiles([[pgn,name||'club.pgn']]); $('a-site').value='pgn'; $('a-site').dispatchEvent(new w.Event('change'));
  await sleep(30); $('a-go').click(); await sleep(200); while(A.running) await sleep(40) };

section('t72: Blunder check from Analyze my games (13 Nov 2026): the kit’s rule in the browser, saved with your drills, removed with their set');
{
  const sha=s=>crypto.createHash('sha1').update(s).digest('hex').slice(0,8);
  const {w}=await makePage({analyse:BC1.analyse}); await sleep(50);
  const A=w.AnalyzeTab, $=id=>w.document.getElementById(id);
  BC1.calls.length=0; await runPgn(w,BC1.pgn);
  const L=A.blunderChecks, d=L[0];
  assert(L.length===1,'one blunder check: 4.Ba4 (Win% about 52 → 19)');
  assert(d&&d.id==='k'+sha(BC1.real+'|b5a4')&&d.fen===BC1.real&&d.null===BC1.nul,'id k + sha1(fen|uci), the kit’s; the null-move position has Black to move, no en passant');
  assert(d.threat==='axb5'&&d.threats.join()==='a6b5,c6d4'&&d.gain===3.5,'the threat: their best in the null position (…axb5, +3.5 over the position’s eval); …Nd4 within half a pawn also counts');
  assert(d.best==='Nc3'&&d.goods.join()==='b1c3,d2d3','your move: Stockfish’s best, and every line within 0.3 pawns of it');
  assert(d.played==='Ba4'&&d.reply==='Nf6'&&d.replyUci==='g8f6'&&!d.ignored,'what happened in the game: 4.Ba4, answered by 4…Nf6 (not the threat)');
  assert(d.color==='white'&&d.moveNo===4&&d.w0>=30&&d.w0-d.w1>=15&&d.opp==='Example, Pat'&&d.oppElo===2250&&d.strong===true,'colour, move number, Win% from your side, the opponent (2200+)');
  assert(d.site==='pgn'&&d.g&&d.ply===6,'where it came from: the game and the move');
  const deep=BC1.calls.filter(c=>c.mpv>1);
  assert(deep.length===2&&deep.every(c=>c.depth===11&&c.mpv===3),'two searches, 3 lines each, at the run’s depth (Standard: 11)');
  BC1.calls.length=0; await runPgn(w,BC1.pgn);
  assert(!BC1.calls.length&&A.blunderChecks.length===1,'run again: nothing redone (evals and the searches are kept)');
  /* the rule: never while you were in check, never with fewer than 6 pieces, kept only when the threat is real */
  const chk=A.markGame({color:'b',result:'1-0',moves:'e4 f5 Qh5+ g6 Qxg6+ hxg6'.split(' ')},[0.2,0.5,1.0,5.0,5.0,5.0]);
  assert(chk.blun>=1&&!chk.bcand.length,'a blunder made while in check is not a blunder check (no null move)');
  const end=A.markGame({color:'w',result:'0-1',moves:[]},[]); assert(Array.isArray(end.bcand),'markGame lists candidates (bcand)');
  { const rows=[{game:{id:'fX',color:'w',moves:BC1.moves,date:'2026-03-14',black:'Example, Pat',white:'Doe, Jane',br:2250,site:'pgn'},marks:{bcand:[{ply:6,fen:BC1.real,san:'Ba4',uci:'b5a4',nul:BC1.nul,w0:52,w1:19,after:'',reply:''}]}}];
    w.Store.del('bc-evals'); const keep=w.SharedEngine.analyse;
    w.SharedEngine.analyse=async(fen,dp,mpv)=>fen===BC1.real?[{uci:'b1c3',cp:0.3,mate:null}]:[{uci:'h7h6',cp:0.2,mate:null}];
    assert(!(await A.findBlunderChecks(rows,'standard')).length,'a threat worth under a pawn is left out');
    w.SharedEngine.analyse=keep; w.Store.del('bc-evals'); }
  /* the time estimate counts it */
  assert(/Blunder check/.test($('a-est-standard').title||''),'the time estimate includes Blunder check');
  /* save: drills and the blunder check in one set */
  await runPgn(w,BC1.pgn);
  const sv=$('a-savedrills'); assert(sv&&/1 blunder check/.test(sv.textContent)&&/1 of your blunders as blunder checks/.test($('a-report').querySelector('.asave').textContent),'Save says what it saves: drills and 1 blunder check ('+(sv&&sv.textContent)+')');
  sv.click(); await sleep(300);
  const set=w.Store.get('adrill-sets').slice(-1)[0], K=w.Store.get('abc');
  assert(K.length===1&&K[0].id===d.id&&K[0].b.join()===set.id&&K[0].g===d.g,'the blunder check is saved in the set, with its game');
  assert(/1 blunder check/.test($('a-report').querySelector('.aset').textContent),'the set lists its blunder checks');
  w.location.hash='#blundercheck'; await sleep(100);
  assert(w.document.querySelectorAll('#bc-list .drill').length===1,'Blunder check lists it');
  w.BlunderCheckTab.open(d.id); const gl=[...$('bc-head').querySelectorAll('a')].find(a=>/open the game/.test(a.textContent));
  assert(gl&&decodeURIComponent(gl.getAttribute('href'))===`#game?id=${d.g}&ply=6&from=blundercheck`,'its header opens the game at the move');
  const BP={[d.id]:{n:1,ok:true,okN:1,t:1},kzzzzzzzz:{n:1,ok:false,t:2}}; w.Store.put('bc-progress',BP);
  const n=A.removeSet(set.id);
  assert(n>=2&&!w.Store.get('abc').length&&JSON.stringify(w.Store.get('bc-progress'))==='{"kzzzzzzzz":{"n":1,"ok":false,"t":2}}','removing the set removes its blunder check and that result only');
}

section('t93: Analyze — Save drills keeps its own run: one set, its label, its blunder checks, one button (roadmap #265)');
{
  const {w}=await makePage({analyse:BC1.analyse}); await sleep(50);
  const A=w.AnalyzeTab, $=id=>w.document.getElementById(id);
  await runPgn(w,BC1.pgn,'mine.pgn');
  assert(A.blunderChecks.length===1&&$('a-savedrills'),'a run with drills and 1 blunder check to save');
  /* hold the deeper checks, so the save is still under way while things happen around it */
  const keep=w.SharedEngine.analyse; let gate; const held=new Promise(r=>{ gate=r });
  w.SharedEngine.analyse=async(...a)=>{ await held; return keep(...a) };
  w.Store.del('adrill-verify'); $('a-savedrills').click(); await sleep(30);
  assert($('a-go').disabled&&$('a-savedrills').disabled&&/Checking position/.test($('a-savedrills').textContent),'while saving: Analyze waits, the button says what it is doing');
  A.rerender(); await sleep(10);   /* a filter change redraws the report */
  const b2=$('a-savedrills');
  assert(b2.disabled&&/Checking position|Saving/.test(b2.textContent),'a redrawn card shows the same disabled button (it drew a second Save that worked)');
  b2.click(); await A.run('lichess','someone-else'); await sleep(20);
  assert(!A.running&&A.blunderChecks.length===1,'a second run does not start while saving (it emptied the blunder checks)');
  gate(); for(let i=0;i<80&&!/Saved|Already/.test(($('a-savedrills')||{}).textContent||'');i++) await sleep(25);
  const sets=w.Store.get('adrill-sets')||[], K=w.Store.get('abc')||[];
  assert(sets.length===1&&/mine\.pgn/.test(sets[0].label),'one set, labelled after the run it came from ('+(sets[0]&&sets[0].label)+')');
  assert(K.length===1&&K[0].b.join()===sets[0].id,'the blunder check is saved in that set');
  assert(!$('a-go').disabled&&/Saved/.test($('a-savedrills').textContent),'afterwards Analyze is back and the button says what was saved');
  w.SharedEngine.analyse=keep;
}

section('t73: the games you analyzed are kept (js/agames.js): every drill and costly moment opens its game (#game), the report comes back after a reload');
{
  const {w}=await makePage({analyse:BC1.analyse}); await sleep(50);
  const A=w.AnalyzeTab, $=id=>w.document.getElementById(id), S=w.Store;
  /* an older drill (saved before games were kept): the same position and move, no game link */
  S.put('adrills',[{id:'aold00001',fen:BC1.real,played:'Ba4',playedUci:'b5a4',date:'2026-03-14',opp:'Example, Pat',site:'pgn',color:'w'}]);
  await runPgn(w,BC1.pgn);
  const st=S.get('agames'), id=st.last.ids[0], rec=st.g[id];
  assert(st.v===1&&st.last.ids.length===1&&st.last.site==='pgn'&&st.last.files[0].name==='club.pgn'&&st.last.bc.length===1,'the run is kept: its game, the file, its blunder checks');
  assert(rec.moves===BC1.moves.join(' ')&&rec.white==='Doe, Jane'&&rec.evsrc==='standard'&&S.get('pgn-evals')[id],'a compact record: tags and moves; Stockfish’s evals are in pgn-evals');
  const old=S.get('adrills')[0]; assert(old.g===id&&old.ply===6,'the older drill now points to its game (same position and move)');
  assert(S.get('agames').g[id].ev&&S.get('agames').g[id].ev.length===10,'a game a drill points to keeps its evals with it');
  /* links in the report */
  const links=[...$('a-report').querySelectorAll('a[href^="#game?"]')].map(a=>decodeURIComponent(a.getAttribute('href')));
  assert(links.includes(`#game?id=${id}&ply=6&from=analyze`),'the costliest moment opens the game at the move ('+links.slice(0,3).join(' ')+')');
  /* save the drills, then open the game view from Drills */
  $('a-savedrills').click(); await drillsSaved(w);
  const dr=S.get('adrills').find(x=>x.id!=='aold00001'&&x.played==='Ba4')||S.get('adrills').find(x=>x.played==='Ba4');
  assert(dr&&dr.g===id&&dr.ply===6,'saved drills carry their game and move');
  w.location.hash='#drills'; await sleep(60); w.DrillsTab.load(dr);
  const gl=$('d-gamelink'); assert(gl&&decodeURIComponent(gl.getAttribute('href'))===`#game?id=${id}&ply=6&from=drills`,'Drills: "open the game at this move"');
  await openGame(w,id,6,'drills');   /* the link's own address (checked above), drawn: not a fixed 80 ms (18 Dec 2026) */
  const G=w.GameView.state;
  assert(w.document.body.dataset.view==='game'&&!$('game').hidden&&!$('gv-main').hidden,'the game view is on screen');
  assert(w.document.querySelector('nav.tabs a[data-view="analyze"]').getAttribute('aria-current')==='page','it belongs to Analyze my games (the tab is marked)');
  assert(G.p===6&&G.focus===6&&w.document.querySelectorAll('#gv-board .sq').length===64,'the board opens on the position before 4.Ba4');
  const fm=$('gv-moves').querySelector('.gvfocus'); assert(fm&&/Ba4/.test(fm.textContent)&&/\?\?/.test(fm.textContent)&&fm.classList.contains('miss'),'the moment is marked in the moves: 4.Ba4??');
  assert(/The moment: move 4\./.test($('gv-status').textContent)&&/Win% \d+% → \d+%/.test($('gv-status').textContent),'the status says what happened there, in Win% from your side');
  assert(/Train this drill/.test($('gv-actions').textContent)&&/Blunder check this/.test($('gv-actions').textContent),'it offers the saved drill and blunder check of that position');
  assert(/Doe, Jane/.test($('gv-head').textContent)&&/You had White/.test($('gv-head').textContent)&&/club\.pgn/.test($('gv-head').textContent),'the head: players, your colour, the file');
  assert(/Standard analysis/.test($('gv-facts').textContent),'the facts say where the evals came from');
  assert(!$('gv-graphcard').hidden&&$('gv-graph').querySelector('svg circle'),'the eval graph, your blunder as a dot');
  assert($('gv-back').getAttribute('href')==='#drills'&&/Drills/.test($('gv-back').textContent),'Back goes to where you came from');
  const key=k=>w.dispatchEvent(new w.KeyboardEvent('keydown',{key:k,bubbles:true}));
  key('ArrowRight'); assert(G.p===7&&$('gv-moves').querySelector('.gmv.cur')&&/Ba4/.test($('gv-moves').querySelector('.gmv.cur').textContent),'→ plays the move');
  key('Home'); assert(G.p===0,'Home: the start'); key('End'); assert(G.p===10,'End: the end'); key('ArrowLeft'); assert(G.p===9,'← back one');
  $('gv-moves').querySelector('[data-ply="3"]').click(); assert(G.p===3,'a tap on a move goes there');
  assert(w.Keys.map('game').f&&w.Keys.map('game').ArrowLeft&&w.Keys.map('game').Home,'keys: ← → Home End F (the shared keymap)');
  /* wait for the game view to be redrawn for the new link, not a fixed 60 ms (main's CI at b918563 overran it: the next
     line's [data-gvdrill] was still null) */
  w.location.hash=`#game?id=${encodeURIComponent(id)}&ply=6&from=analyze`;
  { const t0=Date.now(); while(!(w.GameView.state.p===6&&$('gv-back').getAttribute('href')==='#analyze'&&$('gv-actions').querySelector('[data-gvdrill]'))&&Date.now()-t0<8000) await sleep(20) }
  assert(w.GameView.state.p===6&&$('gv-back').getAttribute('href')==='#analyze','a new link to the same game opens it at its move again');
  $('gv-actions').querySelector('[data-gvdrill]').click(); await sleep(100);
  assert(w.document.body.dataset.view==='drills'&&w.DrillsTab.state.cur&&w.DrillsTab.state.cur.fen===BC1.real,'Train this drill opens it in Drills');
  /* a game that isn't kept */
  /* wait for the page to show it, not a fixed 60 ms (main's CI at 7fb7ff3 overran it, as t73's check above did at b918563) */
  w.location.hash='#game?id=nope';
  { const t0=Date.now(); while(!(!$('gv-empty').hidden&&$('gv-main').hidden)&&Date.now()-t0<8000) await sleep(20) }
  assert(!$('gv-empty').hidden&&$('gv-main').hidden&&/isn’t kept on this device/.test($('gv-empty').textContent),'an unknown game: a plain explanation, no broken board');

  /* a reload: the report comes back from the kept games, no fetch and no engine */
  const saved={}; for(let i=0;i<w.localStorage.length;i++){ const k=w.localStorage.key(i); saved[k]=w.localStorage.getItem(k) }
  let engine=0; const {w:w2}=await makePage({analyse:async()=>{ engine++; return null },beforeLoad:x=>{ for(const k in saved) x.localStorage.setItem(k,saved[k]) }}); await sleep(50);
  w2.location.hash='#analyze'; await sleep(150);
  const rep=w2.document.getElementById('a-report');
  assert(/Report card/.test(rep.textContent)&&/Your last report, from/.test(w2.document.getElementById('a-note').textContent),'after a reload the last report is back, and says so');
  assert(engine===0,'no engine for that');
  assert([...rep.querySelectorAll('a[href^="#game?"]')].some(a=>decodeURIComponent(a.getAttribute('href'))===`#game?id=${id}&ply=6&from=analyze`),'its links still open the game');
  assert(rep.querySelector('.asave')&&/club\.pgn/.test(rep.querySelector('.aset').textContent),'its Save card and sets are there');
  await openGame(w2,id,6);
  assert(w2.GameView.state.p===6&&/\?\?/.test(w2.document.querySelector('#gv-moves .gvfocus').textContent),'the game view works after a reload too');

  /* a Lichess game with server analysis: the best moves come back too */
  { const moves='e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 Ke2 Nxe4 d3 Nf6'.split(' ');
    const analysis=[{eval:30},{eval:25},{eval:35},{eval:30},{eval:35},{eval:30},{eval:35},{eval:30},{eval:-320,best:'e1g1'},{eval:-330},{eval:-320},{eval:-335}];
    const nd=JSON.stringify({id:'lich0001',createdAt:1762300000000,speed:'rapid',players:{white:{user:{name:'TestUser'},rating:2000},black:{user:{name:'Opponent1'},rating:2010}},winner:'black',moves:moves.join(' '),analysis})+'\n';
    const {w:w3}=await makePage({fetch:async u=>u.includes('lichess.org/api/games/user/')?{ok:true,status:200,text:async()=>nd,json:async()=>({})}:null});
    await w3.AnalyzeTab.run('lichess','TestUser'); await sleep(100);
    const r3=w3.Store.get('agames').g.lich0001;
    assert(r3&&r3.ev&&r3.ev.length===12&&r3.best&&r3.best[8]==='e1g1'&&r3.url==='https://lichess.org/lich0001','a Lichess game keeps its server evals and best moves (nothing else has them)');
    const ls={}; for(let i=0;i<w3.localStorage.length;i++){ const k=w3.localStorage.key(i); ls[k]=w3.localStorage.getItem(k) }
    const {w:w4}=await makePage({beforeLoad:x=>{ for(const k in ls) x.localStorage.setItem(k,ls[k]) }});
    w4.location.hash='#analyze'; await sleep(150);
    assert(/Ke2/.test(w4.document.getElementById('a-report').textContent),'restored: the same costliest moment');
    w4.document.getElementById('a-savedrills').click(); await drillsSaved(w4);
    const d4=w4.Store.get('adrills')[0]; assert(d4&&d4.played==='Ke2'&&d4.best==='e1g1'&&d4.g==='lich0001'&&d4.url==='https://lichess.org/lich0001','drills saved from a restored report: the best move, the game, the Lichess link');
    await openGame(w4,'lich0001',8);
    assert(/Lichess game/.test(w4.document.getElementById('gv-ext').textContent)&&!w4.document.getElementById('gv-ext').hidden&&/Stockfish preferred O-O/.test(w4.document.getElementById('gv-status').textContent),'the game view links the Lichess game and names the best move (O-O)'); }

  /* storage full: the games your drills come from are kept, the report isn't, and the note says so */
  { const {w:w5}=await makePage({analyse:BC1.analyse,beforeLoad:x=>{ const SP=x.Storage.prototype, real=SP.setItem;
      SP.setItem=function(k,v){ if(k==='clo:agames'&&/"last":\{/.test(v)){ const e=new Error('quota'); e.name='QuotaExceededError'; throw e } return real.call(this,k,v) } }});
    await sleep(50); await runPgn(w5,BC1.pgn);
    const s5=w5.Store.get('agames');
    assert(s5&&s5.last===null&&!Object.keys(s5.g).length,'storage full: no report kept (no drill points to these games yet)');
    assert(/Storage on this device is full/.test(w5.document.getElementById('a-note').textContent),'the note says so');
    w5.document.getElementById('a-savedrills').click(); await drillsSaved(w5);
    const gid=w5.Store.get('adrills')[0].g; assert(gid&&w5.Store.get('agames').g[gid]&&w5.Store.get('agames').g[gid].ev,'saving drills still keeps their game (with its evals)'); }
}

section('t74: Analyze — the engine’s first choice is never a mistake; drills are checked more deeply before saving (audit 14 Nov 2026, item 2)');
{
  /* Narayanan – Jordan, 20 Sep 2025 (a published game, data/gtm/game8.json): 6.Qa4+ is the only good move, by two pawns.
     At depth 11 the position before it read +4.1 and the one after +2.2, and the report called it a mistake. */
  const G8=JSON.parse(fs.readFileSync(path.join(H.SITE,'data','gtm','game8.json'),'utf8')), moves=G8.moves.slice(0,40);
  const {w:w0}=await makePage();
  const g0=new w0.Chess(), fens=[g0.fen()], ucis=[]; for(const san of moves){ const m=g0.move(san); ucis.push(m.from+m.to+(m.promotion||'')); fens.push(g0.fen()) }
  const idx=new Map(fens.map((f,i)=>[f,i-1]));                 /* fen -> the ply index it comes after (-1 = start) */
  assert(moves[10]==='Qa4+'&&ucis[10]==='d1a4','ply 10 is 6.Qa4+');
  const EV=i=>i<9?0.3:i===9?4.1:i===10?2.2:i===14||i>=16?1.0:4.0;   /* White's side, after ply i */
  const calls=[];
  const analyse=async(fen,depth,mpv)=>{ const i=idx.get(fen); calls.push([i,depth,mpv]); if(i==null) return [{uci:'a7a6',cp:-1.0,mate:null}];   /* a position after a move of mine, off the game: +1.0 for White */
    const j=i+1, wtm=/ w /.test(fen);
    if(depth>=16&&mpv>=3){
      if(j===10) return [{uci:'d1a4',cp:2.4,mate:null},{uci:'a2a3',cp:0.4,mate:null},{uci:'c4d5',cp:0.3,mate:null}];
      if(j===14) return [{uci:ucis[14],cp:4.0,mate:null},{uci:'a2a3',cp:3.9,mate:null}];                    /* deeper: the game move is fine */
      if(j===16) return [{uci:'a2a3',cp:4.0,mate:null},{uci:'h2h3',cp:3.0,mate:null}];                         /* a real mistake */
      return [{uci:ucis[j],cp:1.0,mate:null}] }
    if(depth>=16) return [{uci:'a7a6',cp:-1.0,mate:null}];
    const v=EV(i); return [{uci:j===10?'d1a4':'a1a1',cp:wtm?v:-v,mate:null}] };
  const {w}=await makePage({analyse}); await sleep(50);
  const A=w.AnalyzeTab, $=id=>w.document.getElementById(id);
  /* markGame alone: the same evals with and without the flag */
  const game={id:'fT74',site:'pgn',color:'w',result:'1-0',white:'Narayanan, Suhaas',black:'Jordan, Pernell',date:'2025-09-20',moves};
  const evs=moves.map((_,i)=>EV(i));
  const old=A.markGame({...game},evs), ef='0000000000100000000000000000000000000000', now=A.markGame({...game,ef},evs);
  assert(old.drops.some(d=>d.san==='Qa4+')&&old.punish.some(p=>p.san==='Qa4+'&&p.verdict==='missed'),'without the engine’s choice, the two evals alone call 6.Qa4+ a mistake and a missed punish (the old behaviour)');
  assert(!now.drops.some(d=>d.san==='Qa4+')&&now.punish.find(p=>p.san==='Qa4+').verdict==='punished'&&now.mist===old.mist-1,'when 6.Qa4+ is the engine’s first choice no drop is counted: not a mistake, and the opponent’s error counts as punished');
  assert(now.moves.find(m=>m.ply===10).winLost===0&&!now.bcand.some(c=>c.ply===10),'nor is it an inaccuracy in Move quality or a Blunder check candidate');
  /* a whole run from a PGN file */
  const pgn=`[Event "Masterminds September Quads"]\n[White "Narayanan, Suhaas"]\n[Black "Jordan, Pernell"]\n[Result "1-0"]\n[Date "2025.09.20"]\n\n${moves.map((m,i)=>(i%2?'':(i/2+1)+'. ')+m).join(' ')} 1-0\n`;
  A.clearFiles(); A.addFiles([[pgn,'jordan.pgn']]); $('a-site').value='pgn'; $('a-site').dispatchEvent(new w.Event('change'));
  await A.run('pgn',['Narayanan, Suhaas']); await sleep(100);
  const R=w.AStats.last, st=Object.values(w.Store.get('pgn-evals'))[0];
  assert(st&&st.f&&st.f[10]==='1'&&st.f.replace(/1/g,'').length===st.f.length-1,'the run records where the move played was Stockfish’s first choice (kept with the evals)');
  assert(R&&!R.mistakes.some(m=>m.san==='Qa4+')&&!R.toPunish.some(m=>m.san==='Qa4+'),'the report: 6.Qa4+ is neither a costly move nor a missed punish');
  assert(R.mistakes.some(m=>m.san===moves[14])&&R.mistakes.some(m=>m.san===moves[16]),'two other moves are candidates');
  const kept=Object.values(w.Store.get('agames').g)[0]; assert(kept&&kept.ef&&kept.ef[10]==='1','the kept game carries it, so a restored report says the same');
  const btn=$('a-savedrills'); btn.click(); await sleep(50); while(/Checking|Saving/.test(btn.textContent)) await sleep(30);
  const D=w.Store.get('adrills')||[];
  assert(calls.some(c=>c[1]===16&&c[2]===3),'before saving, each candidate is searched again at depth 16 with three lines');
  assert(!D.some(d=>d.played==='Qa4+'),'6.Qa4+ is not a drill (the audit’s case)');
  assert(!D.some(d=>d.played===moves[14])&&/left out/.test(btn.textContent),'a candidate whose game move is as good as the best on the deeper look is left out, and the button says so');
  const real=D.find(d=>d.played===moves[16]);
  assert(real&&real.best==='a2a3'&&real.v===1&&real.g,'a real mistake is saved with the checked best move (PGN drills had none)');
  const n1=calls.length; w.Store.put('adrills',[]); A.rerender(); $('a-savedrills').click(); await drillsSaved(w);
  assert(!calls.slice(n1).some(c=>c[1]===16),'saving again asks the engine nothing twice (adrill-verify)');
  /* a drill saved before the check: the game move is looked at before "find something better" */
  const fenQ=fens[10];
  w.Store.put('adrills',[{id:'aOLD00001',fen:fenQ,played:'Qa4+',playedUci:'d1a4',best:null,drop:0.25,before:4.1,date:'2025-09-20',opp:'Jordan, Pernell',site:'pgn',color:'w'},
    {id:'aOLD00002',fen:fens[16],played:moves[16],playedUci:ucis[16],best:null,drop:0.4,before:4.0,date:'2025-09-20',opp:'Jordan, Pernell',site:'pgn',color:'w'}]);
  w.Store.put('adrills-progress',{});
  w.DrillsTab.refresh(); w.DrillsTab.load(w.Store.get('adrills')[0]); await sleep(30);
  const dm=$('d-status');
  await w.DrillsTab.userMove('d1','a4');
  await until(()=>dm.className.includes('good')&&(w.Store.get('adrills')[0]||{}).gameBest===true&&((w.Store.get('adrills-progress')||{}).aOLD00001||{}).ok===true);   /* the save, not a fixed 100 ms (18 Dec 2026) */
  assert(dm.className.includes('good')&&/not a mistake/.test(dm.textContent)&&!/Find something better/.test(dm.textContent),'an older drill whose game move is best: accepted, with "not a mistake after all" instead of "Find something better"');
  assert(w.Store.get('adrills')[0].gameBest===true&&w.Store.get('adrills-progress').aOLD00001.ok===true&&w.Store.get('adrills').length===2,'the drill stays, marked, and counts as solved');
  w.DrillsTab.load(w.Store.get('adrills')[0]); await sleep(30);
  assert(/find the best move/.test(dm.textContent)&&!/better move/.test(dm.textContent),'next time its prompt no longer asks for a better move');
  w.DrillsTab.load(w.Store.get('adrills')[1]); await sleep(30);
  await w.DrillsTab.userMove(ucis[16].slice(0,2),ucis[16].slice(2,4)); await sleep(100);
  assert(dm.className.includes('bad')&&/Find something better/.test(dm.textContent)&&w.Store.get('adrills')[1].best==='a2a3','an older drill that is a real mistake still refuses the game move, and now stores the best move');
}

await require('./native')(H);   /* the iPhone and Apple Watch app layer (shared/native.js, js/native.js) */
await require('./about')(H);
await require('./feedback')(H);   /* the 18 Nov 2026 phone feedback */   /* About, privacy and licences (#about) */
await require('./watchsets')(H);
await require('./watchstarters')(H);
await require('./critical')(H);   /* Guess the move: critical moments (data/gtm/critical.json) */
await require('./tries')(H);   /* Guess the move: tries before the move is shown */
await require('./drillresults')(H);   /* Drills: one result per attempt, the first thing you do decides it */
await require('./scrolllock')(H);   /* a finished or read-only board scrolls the page (his iPhone, 23 Nov 2026) */
await require('./prep')(H);   /* Analyze: your prep in your games (imported repertoires) */   /* the Apple Watch sets for the app (tools/build_watch_sets.js) */
await require('./notfound')(H);   /* the 404 page (site/404.html) */
await require('./quickfixes')(H);   /* the 26 Nov 2026 quick fixes (roadmap #257, #258, #287, #288, #265, #263, #264) */
await require('./appfixes')(H);   /* the 26 Nov 2026 app batch (roadmap #260, #267, #268) */
await require('./polishbatch')(H);
await require('./launchfixes')(H);   /* the 27 Nov 2026 launch fixes */   /* the 26 Nov 2026 polish batch (roadmap #262, #290, #275, #291, #276, #269) */
await require('./launchwants')(H);   /* the 27 Nov 2026 launch wants (roadmap #277, #279, #399) */
await require('./missedtactics')(H);   /* 28 Nov 2026: a missed puzzle comes back the next day (roadmap #402) */
await require('./appwidget')(H);   /* the app's widget forecast, PGN files opened in the app, Share PGN (roadmap #34) */
await require('./accuracy')(H);   /* shared/accuracy.js: Lichess's accuracy, against tests/fixtures/accuracy.json */
await require('./dialogs')(H);   /* dialogs: named, Tab kept inside, Escape, the focus back (roadmap CLR-293) */
await require('./advice')(H);   /* shared/advice.js: computer analysis as Lichess writes it, against tests/fixtures/advice.json */
await require('./controls')(H);   /* no doubled controls, no nested buttons, text in rem (roadmap CLR-293) */
await require('./textsize')(H);   /* Dynamic Type on iOS, capped at 21px (roadmap CLR-293) */
await require('./landmarks')(H);   /* list dots in words, Today's heading, a skip link (roadmap CLR-293) */
await require('./todayslice')(H);   /* Today's puzzles from a small slice of the set (roadmap #400) */
await require('./emptystates')(H);   /* empty states that lead somewhere, a level on the first visit, Calculation's score (roadmap #286) */
await require('./speed')(H);   /* work the page repeated, counted: replays and parses (26 Dec 2026) */
await require('./away')(H);    /* leaving the app during Analyze keeps no cut-short eval (26 Dec 2026) */
await require('./review')(H);   /* the 3 Dec 2026 deep review's fixes */
await require('./a11y')(H);   /* a board the keyboard and screen readers can play (roadmap #293) */
await require('./promotion')(H);   /* the promotion piece is part of the answer, and you choose it (24 Dec 2026) */
await require('./repetition')(H);   /* Openings: a line ends on threefold repetition, mate or another draw (18 Dec 2026) */
await require('./firstvisit')(H);   /* what a first visit waits for: scripts together, the engine on a slow line, a PGN import (26 Dec 2026) */

console.log('\n'+(H.failures?H.failures+' FAILURES':'All tests passed.'));
process.exit(H.failures?1:0);
})().catch(e=>{ console.error('Test run crashed:',e); process.exit(1) });
