/* 24 Dec 2026: an answer is compared with its promotion piece (f8=R is not f8=Q), and a tap or drag to the last rank asks
   which piece instead of making a queen or quietly taking the answer's piece. */
'use strict';

module.exports=async H=>{
  const {makePage,sleep,until,assert,section}=H;
  const tap=(w,el,sq)=>{ const q=el.querySelector(`.sq[data-sq="${sq}"]`);
    q.dispatchEvent(new w.MouseEvent('pointerdown',{button:0,bubbles:true,clientX:1,clientY:1}));
    el.dispatchEvent(new w.MouseEvent('pointerup',{button:0,bubbles:true,clientX:1,clientY:1})) };
  /* go to a tab and wait for its hashchange: the chooser closes on one, and a loaded runner delivered it late, after the
     chooser was already up (PR #84) */
  const go=async(w,h)=>{ const seen=w.location.hash===h?Promise.resolve():new Promise(r=>w.addEventListener('hashchange',r,{once:true}));
    w.location.hash=h; await Promise.race([seen,sleep(4000)]); await sleep(60) };
  const box=w=>w.document.getElementById('promo');
  /* tap the pawn to the last rank and wait for the chooser, not a fixed time: a loaded runner overran 20 ms */
  const push=async(w,el,a='f7',b='f8')=>{ tap(w,el,a); tap(w,el,b); await until(()=>!!box(w),4000) };
  const pick=async(w,p)=>{ box(w).querySelector(`[data-promo="${p}"]`).click(); await sleep(40) };
  const fen='8/5P1k/8/8/8/8/8/K7 w - - 0 60';

  section('promo1: Drills — the promotion piece is part of the answer, and you choose it');
  {
    const {w}=await makePage({analyse:async(f,d,mpv)=>mpv>=3?[{uci:'f7f8r',cp:6,mate:null},{uci:'f7f8q',cp:0,mate:null}]:[{uci:'f7f8r',cp:6,mate:null}]});
    assert(w.eval("sameUci('f7f8r','f7f8r')&&!sameUci('f7f8r','f7f8q')&&sameUci('f7f8','f7f8q')&&sameUci('e2e4','e2e4')&&!sameUci('e2e4',null)"),'sameUci: the piece counts, no letter is a queen');
    const mk=(id,o)=>Object.assign({id,fen,drop:0.35,date:'2026-11-01',opp:'Opp',site:'lichess',color:'w',v:1,before:6},o);
    const list=[mk('p1',{played:'f8=Q',playedUci:'f7f8q',best:'f7f8r'}),mk('p2',{played:'Kb2',playedUci:'a1b2',best:'f7f8r'})];
    w.Store.put('adrills',list); await go(w,'#drills');
    const D=w.DrillsTab, S=D.state, el=w.document.getElementById('d-board'), rec=id=>(w.Store.get('adrills-progress')||{})[id];
    D.load(list[0]); await push(w,el); await sleep(20);
    assert(box(w)&&box(w).querySelectorAll('[data-promo]').length===4&&S.g.fen()===fen,'a pawn to the last rank asks for the piece; nothing is played yet');
    assert(box(w).querySelector('[data-promo]').dataset.promo==='q'&&box(w).contains(w.document.activeElement),'the same order every time, with the focus inside');
    w.document.activeElement.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})); await sleep(20);
    assert(!box(w)&&!rec('p1')&&!S.done,'Escape: no move, nothing recorded');
    await push(w,el); box(w).querySelector('[data-promo="q"]').dispatchEvent(new w.MouseEvent('click',{bubbles:true,detail:1})); await sleep(20);
    assert(!!box(w)&&!rec('p1'),'the end of the press that moved the pawn does not pick a piece');
    await pick(w,'r');
    assert(S.done&&rec('p1')&&rec('p1').ok===true&&S.g.get('f8').type==='r','f8=R is right when the game move was f8=Q');
    D.load(list[0]); await push(w,el); await pick(w,'q');
    assert(!S.done&&/f8=Q is the game move/.test(w.document.getElementById('d-status').textContent),'f8=Q is still the game move');
    D.load(list[1]); await push(w,el); await pick(w,'q');
    assert(!S.done&&rec('p2').ok===false,'a queen is not accepted for f8=R');
    D.load(list[0]); await push(w,el);
    box(w).querySelector('button').dispatchEvent(new w.KeyboardEvent('keydown',{key:'n',bubbles:true,cancelable:true})); await sleep(40);
    assert(!box(w)&&S.cur.id==='p1','N picks the knight, not the next drill');
    D.load(list[0]); await push(w,el); D.load(mk('p3',{fen:'8/5P2/7k/8/8/8/8/K7 w - - 0 60',played:'Kb2',playedUci:'a1b2',best:'f7f8r'})); await pick(w,'r');
    assert(!S.done&&!rec('p3'),'a piece picked after the position changed is dropped');
  }

  section('promo2: Blunder check — the same');
  {
    const {w}=await makePage(); const nul=fen.replace(' w ',' b ');
    const d={id:'k0000001',fen,null:nul,color:'white',opp:'Opp',moveNo:60,played:'f8=Q',playedUci:'f7f8q',reply:'',w0:90,w1:50,threat:'Kg7',threatUci:'h7g7',threats:['h7g7'],gain:1,best:'f8=R',bestUci:'f7f8r',goods:['f7f8r'],site:'lichess'};
    w.Store.put('abc',[d]); await go(w,'#blundercheck');
    const B=w.BlunderCheckTab, S=B.state, el=w.document.getElementById('bc-board');
    for(const [p,ok] of [['q',false],['r',true]]){
      B.open(d.id); B.move('h7','g7'); await sleep(1400);
      await push(w,el); await pick(w,p);
      assert(S.phase==='done'&&S.okMove===ok,`f8=${p.toUpperCase()}: ${ok?'right':'wrong (your game move)'}`);
    }
  }

  section('promo3: Guess the move — the same');
  {
    const {w}=await makePage(); await go(w,'#guess');
    const G=w.GtmTab, S=G.state, el=w.document.getElementById('g-board');
    const game={id:'promo-test',own:true,fen,white:'A',black:'B',date:'2026',result:'1-0',winner:'w',theory:0,moves:['f8=R','Kg7'],maxpts:1,m:{0:{pts:1,alts:['f7f8n']}}};
    for(const [p,k] of [['r','got'],['n','alsoGood'],['q','missed']]){
      await G.load(game); for(let i=0;i<60&&S.busy;i++) await sleep(25); await sleep(700);
      await push(w,el); await pick(w,p);
      assert(S.rows.length===1&&S[k]===1,`f8=${p.toUpperCase()} counts as ${k}`);
    }
  }

  section('promo4: Openings — a repertoire that promotes to a rook is not met by a queen');
  {
    const {w}=await makePage(); const pos={}; pos[w.posId(w.normKey(fen))]='f7f8r'; pos[w.posId(w.normKey(new w.Chess().fen()))]='e2e4';
    w.Store.put('reps-index',[{id:'rp',name:'Promotions',side:'white'}]); w.Store.put('rep-rp',{pos});
    const O=w.OpeningsTab, S=O.state; O.renderList(); O.selectOpening('rp'); await sleep(100);
    assert(S.op&&S.op.rep,'(the repertoire is open)');
    for(const [p,ok] of [['q',false],['r',true]]){
      S.g=new w.Chess(fen); S.phase='await'; S.busy=false; await O.userMove('f7','f8',p); await sleep(30);
      assert(/isn’t in your repertoire/.test(w.document.getElementById('o-status').textContent)===!ok&&(S.g.fen()===fen)===!ok,`f8=${p.toUpperCase()}: ${ok?'accepted':'not in your repertoire'}`);
    }
  }

  section('promo5: Players — a name with quotes and tags stays text in the score tooltip');
  {
    const game=JSON.stringify({id:'n1',variant:'standard',speed:'rapid',status:'mate',createdAt:Date.UTC(2026,9,1),players:{white:{user:{name:'Rival'},rating:1900},black:{user:{name:'Other'},rating:1900}},winner:'white',moves:'e4 e5 Nf3 Nc6'});
    const {w}=await makePage({fetch:async url=>/lichess\.org\/api\/games\/user\//.test(url)?{ok:true,status:200,text:async()=>game}:null});
    const P=w.PlayersTab, $=id=>w.document.getElementById(id), bad='A" data-x="1"><img src=x>';
    await go(w,'#players'); $('p-site').value='lichess'; $('p-user').value='Rival';
    $('p-form').dispatchEvent(new w.Event('submit',{cancelable:true})); await sleep(150);
    const p=w.Store.get('player-li-rival'); p.name=bad; w.Store.put('player-li-rival',p);
    $('p-view').querySelector('[data-col="w"]').click(); await sleep(20);
    const bar=$('p-moves').querySelector('.wdl');
    assert(bar&&bar.title===bad+"'s score after this move"&&!bar.hasAttribute('data-x')&&!$('p-moves').querySelector('img'),'the name is only ever text');
  }

  /* the pages below were left out on 24 Dec: Tactics, Calculation and Blind tactics quietly took the piece the answer
     wanted; Play, Endgames, Players and New position always made a queen. */
  const mv=u=>[u.slice(0,2),u.slice(2,4),u[4]];

  section('promo6: Tactics — you name the piece; a queen is a miss when the answer is a knight');
  {
    const {w}=await makePage(); await go(w,'#tactics'); const T=w.TacticsTab, S=T.state, el=w.document.getElementById('t-board');
    await T.ensure(); const z=T.lib.find(x=>x.id==='3UYYx'), rec=()=>(w.Store.get('tactics-progress')||{})[z.id];
    for(const [p,ok] of [['q',false],['n',true]]){
      w.Store.put('tactics-progress',{}); T.load(z);
      for(const i of [1,3]){ T.userMove(...mv(z.moves[i])); await until(()=>S.step===i+2&&!S.wait) }
      const at=S.g.fen(); await push(w,el,'e7','e8');
      assert(box(w)&&S.g.fen()===at&&!rec(),'it asks, and nothing is played or recorded yet');
      await pick(w,p);
      assert(S.solved===ok&&rec()&&rec().ok===ok,`e8=${p.toUpperCase()}: ${ok?'solved, first try':'a miss'}`);
      if(!ok) assert(S.g.fen()===at&&/e8=Q\S* isn’t it/.test(w.document.getElementById('t-status-box').textContent),'… the status names the queen, and the pawn is back on e7');
    }
  }

  section('promo7: Calculation — the piece is part of your line');
  {
    const {w}=await makePage(); await go(w,'#calc'); const C=w.CalcTab, S=C.state, el=w.document.getElementById('cc-board');
    const z=JSON.parse(require('fs').readFileSync(H.SITE+'/data/calc.json','utf8')); const x=(Array.isArray(z)?z:Object.values(z).find(Array.isArray)).find(q=>q.id==='vYtZ2');
    for(const [p,san,full] of [['q','f8=Q',false],['n','f8=N+',true]]){
      C.load(x); for(const u of x.moves.slice(1,7)) C.userMove(...mv(u));
      await push(w,el); assert(box(w)&&S.line.length===6,'it asks before the move joins your line');
      await pick(w,p); assert(S.line[6]==='f7f8'+p&&w.document.getElementById('cc-line').textContent.includes(san),`your line says ${san}`);
      if(full) for(const u of x.moves.slice(8)) C.userMove(...mv(u));
      await C.submit(); const sc=w.Store.get('calc-progress')[x.id].score;
      assert(S.sub&&(full?sc===1:sc<1),full?'with the knight the whole line is right':'with the queen the line is right only up to there');
    }
  }

  section('promo8: Blind tactics — tapped, it asks; typed, the piece you name counts');
  {
    const {w}=await makePage(); await go(w,'#blind'); await until(()=>w.BlindTab.api&&w.BlindTab.api.lib&&w.BlindTab.api.state.cur);
    const B=w.BlindTab.api, S=B.state, z=B.lib.find(x=>x.id==='bt-xwMvB'), rec=()=>(w.Store.get('blind-progress')||{})[z.id];
    const start=async()=>{ w.Store.put('blind-progress',{}); B.load(z); B.submit(z.sol[0]); await until(()=>S.step===2) };
    for(const [p,ok] of [['q',false],['n',true]]){
      await start(); B.clickSquare('c7'); B.clickSquare('c8'); await until(()=>!!box(w),4000);
      assert(box(w)&&!rec()&&S.step===2,'a tapped promotion asks; nothing is recorded yet');
      await pick(w,p); assert(S.solved===ok&&rec()&&rec().ok===ok,`tapped c8=${p.toUpperCase()}: ${ok?'solved':'a miss'}`);
    }
    for(const [t,ok] of [['c8=Q',false],['c7c8q',false],['c8=N',true],['c7c8n',true]]){
      await start(); B.submit(t); assert(!box(w)&&S.solved===ok&&rec().ok===ok,`typed ${t}: ${ok?'solved':'a miss'}, and no question`);
    }
    await start(); B.clickSquare('c7'); B.clickSquare('c8'); await until(()=>!!box(w),4000); B.load(z); await pick(w,'n');
    assert(S.step===0&&!rec(),'a piece picked after another puzzle opened is dropped');
  }

  section('promo9: Play — an underpromotion can be played');
  {
    const {w}=await makePage(); w.SharedEngine.play=async()=>'h7g7'; await go(w,'#play');
    const P=w.PlayTab, S=P.state, el=w.document.getElementById('pl-board');
    P.fromPosition(fen,'w','win'); await sleep(20);
    await push(w,el); assert(box(w)&&S.moves.length===0,'it asks before the move is played');
    w.document.getElementById('promo-cancel').dispatchEvent(new w.MouseEvent('click',{bubbles:true,detail:0})); await sleep(20);
    assert(!box(w)&&S.moves.length===0&&S.g.fen()===fen,'Cancel: the pawn stays, it is still your move');
    await push(w,el); await pick(w,'r'); await until(()=>S.moves.length===2);
    assert(S.moves[0]==='f8=R'&&S.g.get('f8').type==='r','f8=R is in the game, and Stockfish answers it');
  }

  section('promo10: Endgames — the Saavedra: only c8=R wins');
  {
    const {w}=await makePage(); await go(w,'#endgames'); const E=w.EndgamesTab, S=E.state, el=w.document.getElementById('eg-board');
    await E.ensure(); E.offline=true; const z=E.data.positions.find(x=>x.id==='r-saavedra'), rec=()=>(w.Store.get('endgame-progress')||{})[z.id];
    const at='8/2P5/8/8/3r4/8/2K5/k7 w - - 0 1';   /* the study's sixth move */
    for(const [p,ok] of [['q',false],['r',true]]){
      w.Store.put('endgame-progress',{}); E.load({...z,fen:at}); await until(()=>S.phase==='play');
      await push(w,el,'c7','c8'); assert(box(w)&&S.g.fen()===at&&!rec(),'it asks; nothing is graded yet');
      await pick(w,p); await until(()=>!!rec());
      assert(rec()&&rec().ok===ok&&S.phase===(ok?'done':'mistake'),`c8=${p.toUpperCase()}: ${ok?'wins':'lets the win slip'}`);
    }
  }

  section('promo11: Players and New position — the piece you pick goes into the line');
  {
    const game=JSON.stringify({id:'n1',variant:'standard',speed:'rapid',status:'mate',createdAt:Date.UTC(2026,9,1),players:{white:{user:{name:'Rival'},rating:1900},black:{user:{name:'Other'},rating:1900}},winner:'white',moves:'e4 e5 Nf3 Nc6'});
    const {w}=await makePage({fetch:async url=>/lichess\.org\/api\/games\/user\//.test(url)?{ok:true,status:200,text:async()=>game}:null});
    const $=id=>w.document.getElementById(id), P=w.PlayersTab;
    const line=['a4','b5','axb5','a6','bxa6','Bb7','a7','Bc6'];
    await go(w,'#players'); await P.addPlayer('lichess','Rival',['rapid']); P.select('li-rival'); P.state.line=line.slice(); P.render();
    await push(w,$('p-board'),'a7','b8'); assert(box(w)&&P.state.line.length===line.length,'Players: it asks before the move joins the line');
    await pick(w,'n'); assert(P.state.line[line.length]==='axb8=N','axb8=N is in the line');
    await go(w,'#openings'); w.OpeningsTab.renderList(); $('o-newpos').click(); await until(()=>!$('o-newmodal').hidden);
    $('o-npfen').value=fen; $('o-npfenload').click();
    await push(w,$('o-npboard')); assert(!!box(w),'New position asks too');
    w.document.activeElement.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})); await sleep(20);
    assert(!box(w)&&!$('o-newmodal').hidden,'Escape closes only the question, not New position');
    await push(w,$('o-npboard')); await pick(w,'b'); assert(/f8=B/.test($('o-npmoves').textContent),'f8=B is in its moves');
  }
};
