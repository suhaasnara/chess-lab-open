/* Think Ahead — Play vs Stockfish at a chosen strength, with a blindfold option.
   Limited strength uses the engine's own UCI_LimitStrength / UCI_Elo (its scale,
   1320–3190); the limit is switched off right after each move so analysis stays
   full strength. Blindfold: no pieces, no move dots; moves by typing or tapping;
   Peek shows the pieces for 2 seconds (counted). Last 30 games stay in this browser. */
'use strict';
(function(){
let board=null;
const S={g:null,me:'w',elo:1800,blind:false,peeks:0,over:false,busy:false,resignArm:false,moves:[],start:null,goal:null,label:'',takebacks:0,hints:0,hintStage:0,view:null,gid:0};

function games(){ return Store.get('play-games')||[] }
function saveGame(result,reason){
  const list=games();
  list.unshift({t:Date.now(),me:S.me,elo:S.elo,blind:S.blind,peeks:S.peeks,takebacks:S.takebacks||undefined,hints:S.hints||undefined,result,reason,moves:S.moves.join(' '),fen:S.start||undefined,goal:S.goal||undefined,label:S.label||undefined});
  Store.put('play-games',list.slice(0,30)); renderGames();
}
/* The game in progress is kept after every move (27 Nov 2026, roadmap #277: only finished games were saved, so a game
   was gone when iOS dropped the app or the tab was closed). Coming back, Play offers to continue it; it is cleared when
   the game ends, and a new game replaces it. A game with no moves yet isn't kept. */
const CUR='play-current';
function keep(){
  if(!S.g||S.over) return;
  if(!S.moves.length){ Store.del(CUR); return }
  Store.put(CUR,{t:Date.now(),me:S.me,elo:S.elo,blind:S.blind,peeks:S.peeks,takebacks:S.takebacks,hints:S.hints,moves:S.moves.slice(),fen:S.start||undefined,goal:S.goal||undefined,label:S.label||undefined});
}
/* the kept game, replayed: null when there is none or it doesn't replay (then it is dropped) */
function kept(){
  const c=Store.get(CUR); if(!c) return null;
  try{
    if(!Array.isArray(c.moves)||!c.moves.length||(c.fen&&!new Chess().validate_fen(c.fen).valid)) throw 0;
    const g=new Chess(c.fen||undefined);
    for(const s of c.moves) if(!g.move(s)) throw 0;
    if(g.game_over()) throw 0;
    return {c,g};
  }catch(e){ Store.del(CUR); return null }
}
const vsBot=(me,elo)=>`${me==='w'?'White':'Black'} vs Stockfish${elo==='max'?' at full strength':' ('+elo+')'}`;
function offerResume(){
  const k=kept(); if(!k) return false;
  const c=k.c, n=Math.ceil(c.moves.length/2);
  status('','You have a game in progress.',` ${c.goal?'Play it out · ':''}${vsBot(c.me,c.elo)}${c.blind?' · blindfold':''}, ${Help.n(n,'move')} in, from ${localDay(c.t)===localDay(Date.now())?'today':localDay(c.t)}. Continue it, or start a new one.`);
  const b=document.createElement('button'); b.type='button'; b.className='btn sm primary'; b.id='pl-continue'; b.textContent='Continue your game'; b.style.display='block'; b.style.marginTop='8px';
  b.addEventListener('click',()=>resume()); $('pl-status').appendChild(b);
  return true;
}
function resume(){
  const k=kept(); if(!k) return false; const c=k.c;
  $('play').classList.remove('idle');
  S.g=k.g; S.start=c.fen||null; S.goal=c.goal||null; S.label=c.label||''; S.moves=c.moves.slice(); S.over=false; S.busy=false; S.resignArm=false;
  S.peeks=c.peeks|0; S.takebacks=c.takebacks|0; S.hints=c.hints|0; S.hintStage=0; S.view=null; S.result=null; S.gid++; { const b=$('pl-review'); if(b) b.hidden=true }
  S.elo=c.elo==='max'?'max':(+c.elo||1800); S.me=c.me==='b'?'b':'w'; S.blind=!!c.blind;
  $('pl-board').classList.toggle('blind',S.blind);
  const h=S.g.history({verbose:true}), m=h[h.length-1];
  board.set(S.g,{orient:S.me,last:m?{from:m.from,to:m.to}:null});
  renderMoves(); tools();
  const mine=S.g.turn()===S.me;
  status('','Game continued.',`${vsBot(S.me,S.elo)}${S.blind?' — blindfold':''}. ${mine?'Your move.':'Stockfish is thinking…'}`);
  if(!mine) botMove();
  return true;
}
function renderGames(){
  const list=games();
  const el=$('pl-games');
  const W=list.filter(g=>g.result==='win').length,D=list.filter(g=>g.result==='draw').length,L=list.length-W-D;
  el.innerHTML=(list.length?`<p class="note">${Help.n(W,'win')} · ${Help.n(D,'draw')} · ${Help.n(L,'loss','losses')}</p>`:'<p class="note">No games yet.</p>')+
    list.slice(0,12).map(g=>`<div class="gamerow"><span class="src">${localDay(g.t)}</span>
      <span>${g.goal?'Play it out ('+(g.goal==='win'?'convert':'hold')+') · ':''}${g.me==='w'?'White':'Black'} vs Stockfish${g.elo==='max'?'':' ('+g.elo+')'}${g.blind?' · blindfold'+(g.peeks?' ('+g.peeks+' peeks)':''):''}${g.takebacks?' · '+g.takebacks+' takeback'+(g.takebacks>1?'s':''):''}</span>
      <span class="pill ${g.result==='win'?'good':g.result==='draw'?'none':'bad'}">${{win:'Win',draw:'Draw',loss:'Loss'}[g.result]||esc(String(g.result))}</span>
      <a class="note" href="${g.fen?'https://lichess.org/analysis/'+encodeURIComponent(g.fen.replace(/ /g,'_')):'https://lichess.org/analysis/pgn/'+encodeURIComponent(g.moves)}" target="_blank" rel="noopener">Review ↗</a></div>`).join('');
}
function newGame(){
  $('play').classList.remove('idle');   /* phones: the game's buttons appear once there is a game */
  S.start=null; S.goal=null; S.label='';
  S.g=new Chess(); S.moves=[]; S.over=false; S.busy=false; S.resignArm=false; S.peeks=0; S.takebacks=0; S.hints=0; S.hintStage=0; S.view=null; S.result=null; S.gid++; { const b=$('pl-review'); if(b) b.hidden=true }
  S.elo=$('pl-elo').value==='max'?'max':+$('pl-elo').value;
  const c=$('pl-color').value; S.me=c==='random'?(Math.random()<0.5?'w':'b'):c;
  S.blind=$('pl-blind').checked;
  $('pl-board').classList.toggle('blind',S.blind);
  board.set(S.g,{orient:S.me,last:null});
  renderMoves(); tools(); keep();
  status('', 'New game.',`You are ${S.me==='w'?'White':'Black'} vs Stockfish${S.elo==='max'?' at full strength':' ('+S.elo+')'}${S.blind?' — blindfold':''}.`);
  if(S.g.turn()!==S.me) botMove();
}
/* From a drill: same strength setting, no blindfold; goal 'win' (convert) or 'hold' (don't lose). */
function fromPosition(fen,me,goal,label){
  $('play').classList.remove('idle');
  S.g=new Chess(fen); S.start=fen; S.goal=goal; S.label=label||''; S.moves=[]; S.over=false; S.busy=false; S.resignArm=false; S.peeks=0; S.takebacks=0; S.hints=0; S.hintStage=0; S.view=null; S.result=null; S.gid++; { const b=$('pl-review'); if(b) b.hidden=true }
  S.elo=$('pl-elo').value==='max'?'max':+$('pl-elo').value; S.me=me; S.blind=false;
  $('pl-board').classList.remove('blind');
  board.set(S.g,{orient:S.me,last:null});
  renderMoves(); tools(); keep();
  status('',goal==='win'?'Play it out: convert the advantage.':'Play it out: hold the position.',
    `${S.label?S.label+' · you':'You'} are ${S.me==='w'?'White':'Black'} vs Stockfish${S.elo==='max'?' at full strength':' ('+S.elo+')'}. ${goal==='win'?'Win it.':'Don’t lose it.'}`);
  if(S.g.turn()!==S.me) botMove();
}
async function botMove(){
  if(S.over) return;
  S.busy=true; tools(); const gid=S.gid;
  let uci=null;
  if(S.elo==='max'){ const a=await SharedEngine.analyse(S.g.fen(),14,1,12000).catch(()=>null); uci=a&&a[0]&&a[0].uci }
  else uci=await SharedEngine.play(S.g.fen(),S.elo,700).catch(()=>null);
  if(gid!==S.gid) return;   /* a take back or a new game while the engine thought */
  S.busy=false;
  if(S.over) return;
  /* no move: the game waits on the bot's turn, with a way to ask again (27 Nov 2026, roadmap #271: it stayed stuck) */
  if(!uci){ status('warn','Stockfish didn’t answer.',SharedEngine.failed?' It has stopped; asking again restarts it.':' Ask it again.');
    const b=document.createElement('button'); b.type='button'; b.className='btn sm'; b.id='pl-retry'; b.textContent='Ask Stockfish again'; b.style.marginLeft='8px';
    b.addEventListener('click',()=>{ if(SharedEngine.failed) SharedEngine.revive(); botMove() }); $('pl-status').appendChild(b); return }
  const m=S.g.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]||'q'});
  if(!m){ status('warn','Engine move failed.',''); return }
  S.moves.push(m.san);
  board.set(S.g,{last:{from:m.from,to:m.to},orient:S.me});
  renderMoves();
  if(!checkEnd()){ keep(); status('', 'Your move.',m.san+' played.'+(S.takebacks?` Takebacks: ${S.takebacks}.`:'')) }
  tools();
}
/* Take back your last move (and the engine's reply to it); counted on the saved game. */
const myMoveCount=()=>{ const first=S.start?new Chess(S.start).turn():'w'; return S.moves.filter((_,i)=>(i%2===0?first:(first==='w'?'b':'w'))===S.me).length };
const canTakeBack=()=>!!(S.g&&!S.over&&myMoveCount()>0);
function takeBack(){
  if(!canTakeBack()) return;
  S.gid++; S.busy=false; S.resignArm=false;
  do{ S.g.undo(); S.moves.pop() }while(S.moves.length&&S.g.turn()!==S.me);
  if(S.g.turn()!==S.me){ botMove(); }
  S.takebacks++;
  const h=S.g.history({verbose:true}), m=h[h.length-1];
  board.set(S.g,{last:m?{from:m.from,to:m.to}:null,orient:board.orient});
  renderMoves(); tools(); keep();
  status('warn','Taken back.',`Your move again. Takebacks this game: ${S.takebacks} (saved with the game).`);
}
/* 19 Nov 2026: the row shows only what applies: Hint, Take back and Resign while a game is on, Peek only blindfolded, and
   once it is over only Review on Lichess (they used to stay, so Resign wrapped onto its own line under a finished game). */
function tools(){ const b=$('pl-back'); if(b) b.disabled=!canTakeBack();
  const on=!!S.g&&!S.over, show=(id,v)=>{ const e=$(id); if(e) e.hidden=!v };
  show('pl-hint',on); show('pl-back',on); show('pl-resign',on); show('pl-peek',on&&S.blind); show('pl-review',!!S.g&&S.over); show('pl-moveform',on)
  show('pl-share',!!S.g&&S.over&&!!(window.Native&&Native.canShare&&Native.canShare())) }   /* in the app only (roadmap #34) */
function userMove(from,to,promo){
  if(!S.g||S.over||S.busy) return;
  if(S.g.turn()!==S.me) return;
  const m=S.g.move({from,to,promotion:promo||'q'});
  if(!m) return;
  S.moves.push(m.san); S.resignArm=false; S.hintStage=0; S.view=null;
  board.set(S.g,{last:{from:m.from,to:m.to},orient:S.me});
  renderMoves();
  if(!checkEnd()){ keep(); status('', 'Stockfish is thinking…',''); botMove() }
  tools();
}
function checkEnd(){
  const g=S.g; let result=null, reason='';
  if(g.in_checkmate()){ result=g.turn()===S.me?'loss':'win'; reason='checkmate' }
  else if(g.in_stalemate()){ result='draw'; reason='stalemate' }
  else if(g.in_threefold_repetition()){ result='draw'; reason='threefold repetition' }
  else if(g.insufficient_material()){ result='draw'; reason='insufficient material' }
  else if(g.in_draw()){ result='draw'; reason='fifty-move rule' }
  if(!result) return false;
  endGame(result,reason); return true;
}
function endGame(result,reason){
  S.over=true; Store.del(CUR);
  $('pl-board').classList.remove('blind');
  board.set(S.g,{last:null,orient:S.me,locked:true});
  const met=S.goal?(S.goal==='win'?result==='win':result!=='loss'):null;
  status(result==='win'||met?'good':result==='draw'?'':'bad',
    (reason==='resignation'?'You resigned.':(result==='win'?'You won by ':result==='draw'?'Draw by ':'Stockfish won by ')+({'fifty-move rule':'the fifty-move rule'}[reason]||reason)+'.')+(S.goal?(met?' Goal met ✓':' Goal missed.'):''),
    (S.blind?`Blindfold${S.peeks?', '+Help.n(S.peeks,'peek'):', no peeks'}. The pieces are back on the board. `:'')+(S.moves.length?'Step through the game with the moves below.':'Press New game to play again.'));
  S.result=result==='draw'?'1/2-1/2':(result==='win')===(S.me==='w')?'1-0':'0-1';
  saveGame(result,reason); tools();
  { const b=$('pl-review'); if(b) b.hidden=false }
}
/* Share PGN (in the app, roadmap #34): the finished game as a .pgn through iOS's share sheet: AirDrop, Messages, Mail,
   Save to Files, another chess app */
function sharePgn(){ if(S.g&&S.over&&window.Native&&Native.canShare()) return Native.share('think-ahead-game-'+localDay()+'.pgn',pgn()) }
function resign(){
  if(!S.g||S.over) return;
  if(!S.resignArm){ S.resignArm=true; status('warn','Resign?','Press Resign again to confirm.'); return }
  endGame('loss','resignation');
}
function peek(){
  if(!S.blind||S.over) return;
  S.peeks++; keep();
  const b=$('pl-board'); b.classList.remove('blind');
  status('warn','Peek '+S.peeks,'The pieces hide again in 2 seconds.');
  setTimeout(()=>{ if(S.blind&&!S.over) b.classList.add('blind') },2000);
}
function renderMoves(){
  const el=$('pl-moves'); let html=''; const cur=S.view==null?S.moves.length:S.view;
  S.moves.forEach((s,i)=>{ if(i%2===0) html+=`<span class="note">${i/2+1}.</span> `; html+=`<button type="button" class="omv${i+1===cur&&S.view!=null?' cur':''}" data-ply="${i+1}">${esc(s)}</button> ` });
  el.innerHTML=html||'<span class="note">No moves yet.</span>';
  /* the last few moves under the board, numbered as in a score sheet (19 Nov 2026: it was "Kg8 · Bc4+ · Kh7", no numbers) */
  const from=Math.max(0,S.moves.length-8), first=(S.start||'x w - - 0 1').split(' '), n0=+first[5]||1, b0=first[1]==='b';
  $('pl-strip').innerHTML=S.moves.slice(from).map((s,j)=>{ const i=from+j, k=i+(b0?1:0), no=n0+Math.floor(k/2), white=k%2===0;
    const t=i===S.moves.length-1?`<b>${esc(s)}</b>`:esc(s); return (white?no+'.\u00a0':j===0?no+'…\u00a0':'')+t }).join(' ');
}
/* ← → Home End: step through the game on the board (view only; your move again at the end) */
function viewAt(k){ if(!S.g||!S.moves.length) return false; const n=S.moves.length; k=Math.max(0,Math.min(n,k)); S.view=k===n?null:k;
  const g=new Chess(S.start||undefined); let last=null; for(let i=0;i<(S.view==null?n:k);i++){ const m=g.move(S.moves[i]); last=m?{from:m.from,to:m.to}:null }
  board.set(S.view==null?S.g:g,{last,orient:board.orient,locked:S.view!=null||S.over}); if(S.view==null) $('pl-board').classList.toggle('blind',S.blind&&!S.over); else $('pl-board').classList.remove('blind'); renderMoves() }
/* H: two-step hint (the piece, then the move), counted on the saved game like takebacks */
async function hint(){
  if(!S.g||S.over||S.busy||S.g.turn()!==S.me||S.view!=null) return false;
  const gid=S.gid, fen=S.g.fen();
  const a=await SharedEngine.analyse(fen,14,1,6000).catch(()=>null); const u=a&&a[0]&&a[0].uci; if(!u) return;
  if(gid!==S.gid||!S.g||S.g.fen()!==fen||S.view!=null) return;   /* a late answer: another game, a take back or a move since (roadmap #281) */
  if(!S.hintStage){ S.hints++; S.hintStage=1; keep(); board.setHint(u.slice(0,2)); status('warn','Hint: this piece.','Press Hint again for the move. Hints are saved with the game.') }
  else { board.setHint(u.slice(0,2),u.slice(2,4)); status('warn','Hint: '+sanOf(S.g.fen(),u),`Hints this game: ${S.hints}.`) }
}
const numbered=(fen,sans)=>{ const t=(fen||'x w - - 0 1').split(' '); let n=+t[5]||1, w=t[1]!=='b'; return sans.map((s,i)=>{ const x=w?n+'. '+s:(i===0?n+'... '+s:s); if(!w) n++; w=!w; return x }).join(' ') };
function pgn(){ const d=new Date(); const tags=[['Event','Think Ahead: Play'],['Site','Think Ahead'],['Date',localDay(d).replace(/-/g,'.')],
    ['White',S.me==='w'?'Me':'Stockfish '+S.elo],['Black',S.me==='b'?'Me':'Stockfish '+S.elo],['Result',S.result||'*']].concat(S.start?[['SetUp','1'],['FEN',S.start]]:[]);
  return tags.map(([k,v])=>`[${k} "${v}"]`).join('\n')+'\n\n'+numbered(S.start,S.moves)+' '+(S.result||'*') }
async function reviewLichess(){ const r=await Net.review(pgn()); if(!r.ok) status('warn','Lichess import didn’t work here.',(r.copied?'The PGN is copied: paste it on the page that opened. ':'Copy the PGN below and paste it on lichess.org/paste. ')+r.why) }
function status(tone,head,rest){ const el=$('pl-status'); el.className='status'+(tone?' '+tone:''); el.innerHTML=`<strong>${esc(head)}</strong>${esc(rest||'')}` }

function init(){
  board=makeBoard($('pl-board'),{onMove:withPromotion(userMove,()=>S.g&&!S.over&&!S.busy&&S.g.turn()===S.me?S.g.fen():null)});
  board.set(new Chess(),{locked:true});
  renderGames(); offerResume();
  $('pl-new').addEventListener('click',newGame);
  /* the setup as segmented rows (Chess Lab's look); they drive the form fields the game reads */
  const setup=()=>{ const seg=(id,opts,cur)=>`<div class="seg mini${opts.length>4?' pwrap':''}" role="group">${opts.map(([v,l])=>`<button type="button" data-f="${id}" data-v="${v}" aria-pressed="${String(cur)===String(v)}">${l}</button>`).join('')}</div>`;
    $('pl-setup').innerHTML=`<div class="prow"><span class="label">Bot</span>${seg('pl-elo',[...$('pl-elo').options].map(o=>[o.value,o.value==='max'?'Full':o.value]),$('pl-elo').value)}</div>
      <div class="prow"><span class="label">You play</span>${seg('pl-color',[['w','White'],['b','Black'],['random','Random']],$('pl-color').value)}</div>
      <div class="prow"><span class="label">Blindfold</span>${seg('pl-blind',[['true','On'],['false','Off']],$('pl-blind').checked)}</div>`; };
  $('pl-setup').addEventListener('click',e=>{ const b=e.target.closest('button[data-f]'); if(!b) return; const f=$(b.dataset.f);
    if(f.type==='checkbox') f.checked=b.dataset.v==='true'; else f.value=b.dataset.v; setup() });
  setup();
  $('pl-resign').addEventListener('click',resign);
  $('pl-back').addEventListener('click',takeBack);
  $('pl-moves').addEventListener('click',e=>{ const b=e.target.closest('[data-ply]'); if(b) viewAt(+b.dataset.ply) });
  $('pl-review').addEventListener('click',reviewLichess); if($('pl-share')) $('pl-share').addEventListener('click',sharePgn); $('pl-hint').addEventListener('click',()=>hint());
  Keys.on('play',{ArrowLeft:['Back a move (view only)',()=>viewAt((S.view==null?S.moves.length:S.view)-1)],ArrowRight:['Forward a move',()=>{ if(S.view==null) return false; viewAt(S.view+1) }],
    Home:['Start of the game',()=>viewAt(0)],End:['Back to the current move',()=>viewAt(S.moves.length)],
    b:['Take back your move and the reply',()=>takeBack()],h:['Hint (first the piece, then the move)',()=>hint()],f:['Flip the board',()=>board.flip()],p:['Peek (blindfold)',()=>peek()]});
  $('pl-peek').addEventListener('click',peek);
  $('pl-flip').addEventListener('click',()=>board.flip());
  $('pl-moveform').addEventListener('submit',e=>{
    e.preventDefault(); const txt=$('pl-movein').value; $('pl-moveerr').textContent='';
    if(!txt.trim()||!S.g||S.over) return;
    if(S.g.turn()!==S.me){ $('pl-moveerr').textContent='Wait for the engine.'; return }
    const mv=parseTyped(S.g,txt);
    if(!mv){ $('pl-moveerr').textContent=`${txt} isn’t legal here.`; return }
    $('pl-movein').value=''; userMove(mv.from,mv.to,mv.promotion);
  });
}
window.PlayTab={init,sharePgn,resume,offerResume,hint,viewAt,pgn,reviewLichess,newGame,fromPosition,userMove,resign,peek,takeBack,canTakeBack,get state(){return S}};
})();
