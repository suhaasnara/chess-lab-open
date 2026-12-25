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
  const push=async(w,el)=>{ tap(w,el,'f7'); tap(w,el,'f8'); await until(()=>!!box(w),4000) };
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
};
