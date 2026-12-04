/* Think Ahead — Guess the move: instructive games played from the winner's side.
   Scoring data is precomputed (MultiPV 3, depth 14, the private kit's rule):
   2 pts = key move, 1 = other, 0 = forced; a guess within 0.1 winning chances of the
   game move ("alts", or judged live by Stockfish) counts as "just as good" (1 pt).
   Theory plies auto-play. First answer keeps its score.
   Your own games: paste or upload a PGN (notes in braces, side lines in brackets, move marks and Lichess arrows kept);
   they stay in this browser, every guess after the opening is worth 1 point, and Stockfish judges other moves live.
   Critical moments (23 Nov 2026): data/gtm/critical.json lists, by game id, the plies where the player should slow
   down (tools/pick_critical.py picks them; "hand" entries are Suhaas's own). At one, the board gets a brass ring and the
   status says so; afterwards the move carries a ★ in the move list, the table and the graph.
   Tries (23 Nov 2026, his ask): Settings → Guess the move → 1, 2 or 3 tries. A weaker guess with a try left says so
   without showing the game move and puts the piece back; only the first try scores (later tries go the Take back way). */
'use strict';
(function(){
let board=null, INDEX=null, CRIT=null, endbar=null;
const S={src:null,game:null,g:null,ply:0,pts:0,got:0,missed:0,alsoGood:0,done:false,busy:false,hintStage:0,rows:[],answered:false,view:null,read:false};
/* view: the ply shown while reading the finished game (null = the live game); read: "Read the game" (no guessing, no score) */

/* the critical plies of a game (a Set; empty when the game has none or critical.json didn't load) */
function critOf(g){ const e=g&&!g.own&&CRIT&&CRIT[g.id]; return new Set(e&&Array.isArray(e.plies)?e.plies.map(Number):[]) }
function tries(){ const n=parseInt(Settings.get('gtries'),10); return n>=1&&n<=3?n:1 }
function critRing(on){ const b=$('g-board'); if(b) b.classList.toggle('crit',!!on) }
function results(){ return Store.get('gtm-results')||{} }
function saveResult(){ const r=results(); r[S.game.id]={pts:S.pts,max:S.game.maxpts,t:Date.now()}; Store.put('gtm-results',r) }

/* The lobby (shared screens: Chess Lab's Guess-the-move start page): where the games come from | the list */
function sources(){
  const rows=INDEX||[], own=ownGames().map(o=>({id:o.game.id,own:o.game.id,title:o.title,meta:o.meta}));
  return [['own','Your own PGN','Games you add, with your notes',own],['mine','Suhaas’s games','The author’s own games, annotated',rows.filter(e=>e.set!=='masters')],
    ['masters','Master games','Famous games from the Lichess broadcasts',rows.filter(e=>e.set==='masters')]];
}
function renderList(){
  const src=sources(), res=results();
  if(!S.src||!src.some(x=>x[0]===S.src)) S.src=src[0][3].length?'own':'mine';
  $('g-src').innerHTML=src.map(([k,l,sub,list])=>`<label class="gmopt${S.src===k?' on':''}"><input type="radio" name="g-src" value="${k}" ${S.src===k?'checked':''}><span><b>${esc(l)}</b><span class="note">${esc(sub)} · ${list.length}</span></span></label>`).join('');
  const list=src.find(x=>x[0]===S.src)[3], played=list.filter(e=>res[e.id]).length;
  $('g-count').textContent=`${Help.n(list.length,'game')} · ${played} played`;
  $('g-add').hidden=S.src!=='own';
  $('g-srcnote').textContent=S.src==='own'?(list.length?'Your games stay on this device.':'Add a game: paste a PGN with your notes, side lines and arrows, and guess your way through it.'):'';
  const yr=e=>(String(e.title+' '+e.meta).match(/\b(1[89]\d\d|20\d\d)\b/)||[])[1];
  const nxt=list.find(e=>!res[e.id]);
  $('g-start').disabled=!list.length; $('g-start').textContent=nxt?'Start · next unplayed':'Start · first game';
  $('g-list').innerHTML=list.map(e=>{ const r=res[e.id];
    /* the ✕ is its own button beside the row, not a button inside a button (4 Dec 2026, roadmap CLR-293) */
    const row=`<button type="button" class="drill" data-id="${esc(e.id)}" aria-current="${!!(S.game&&S.game.id===e.id)}"><span class="evalchip mono">${yr(e)||'—'}</span><span><div class="opp">${esc(e.title)}</div><div class="meta">${metaHtml(e,r)}</div></span><span${e.own?' class="gdelgap"':''}></span></button>`;
    return e.own?`<div class="gownrow">${row}<button type="button" class="evalchip gdel" data-del="${esc(e.own)}" title="Remove this game" aria-label="Remove ${esc(e.title)}">✕</button></div>`:row }).join('')
    ||`<p class="note">${S.src==='own'?'No games of yours yet.':INDEX?'No games here.':'Loading the games…'}</p>`;
}
/* a list row's second line: the index's meta, then "2 critical moments", then your score once played ("12 of 43 pts",
   in place of the bare "43 pts"). 23 Nov 2026: the score used to sit in the year's chip, which read as a date. */
function metaHtml(e,r){
  const nb=t=>esc(t).replace(/\b(1|0)-(0|1)\b|1\/2-1\/2/g,m=>m.replace(/-/g,"\u2011"));
  let meta=String(e.meta||''); const nc=e.own?0:critOf({id:e.id}).size;
  if(r) meta=/ · \d+ pts$/.test(meta)?meta.replace(/ · \d+ pts$/,''):meta;
  return nb(meta).replace(/(\d) pts\b/g,'$1\u00a0pts')+(nc?` · <span class="gcritn">★ ${Help.n(nc,'critical moment')}</span>`:'')+(r?` · <b class="gscored">${r.pts} of ${r.max} pts</b>`:'');
}
function entry(id){ const own=ownGame(id); if(own) return own; const e=(INDEX||[]).find(x=>x.id===id); return e?e.file:null }
function showTrain(on){ $('g-lobby').hidden=on; $('g-train').hidden=!on }
function lobby(){ S.gen=(S.gen||0)+1; S.tick=(S.tick||0)+1; S.game=null; critRing(false); if(endbar) endbar.hide(); showTrain(false); renderList(); scrollTo(0,0) }

async function load(file){
  const game=typeof file==='object'&&file?deep(file):await fetch(Site.url('gtm',file)).then(r=>r.json()).catch(()=>null);
  if(!game){ status('bad','Could not load the game.',''); return }
  if(endbar) endbar.hide();
  S.game=game; S.g=new Chess(game.fen||undefined); S.ply=0; S.pts=0; S.got=0; S.missed=0; S.alsoGood=0; S.done=false; S.busy=false; S.hintStage=0; S.rows=[]; S.retry=null; S.view=null; S.vr=null; S.read=false; S.gen=(S.gen||0)+1; S.tick=(S.tick||0)+1; S.crit=critOf(game);   /* tick: a 'next move' timer left by the game before must not run on this one */
   critRing(false);
  readTools(); showTrain(true);
  const me=game.winner;
  $('g-head').innerHTML=TV.head({kicker:game.own?'Your game':(INDEX||[]).some(e=>e.id===game.id&&e.set==='masters')?'Master game':'Suhaas’s game',
    title:`${esc(game.white)} – ${esc(game.black)}`,chips:[esc([game.event,game.date].filter(Boolean).join(' · ')),game.opening?esc(game.opening[1]):'',esc(game.result),`You play ${me==='w'?'White':'Black'}`]});
  $('g-graphcard').hidden=true; $('g-tablewrap').hidden=true;
  board.set(S.g,{orient:me,last:null});
  $('g-facts').innerHTML=`<dt>White</dt><dd>${esc(game.white)}${game.we?' ('+esc(game.we)+')':''}</dd>
    <dt>Black</dt><dd>${esc(game.black)}${game.be?' ('+esc(game.be)+')':''}</dd>
    <dt>Event</dt><dd>${esc(game.event||'—')} · ${esc(game.date)}</dd>
    <dt>Opening</dt><dd>${game.opening?esc(game.opening[1])+' <span class="note">('+esc(game.opening[0])+')</span>':'—'}</dd>
    <dt>Result</dt><dd>${esc(game.result)}</dd>${game.own?'<dt>Scoring</dt><dd>1 point a move after the opening; Stockfish judges other moves</dd>':''}`;
  status('','Loading the opening…',`You play ${game.own?'':'the winner’s side '}(${me==='w'?'White':'Black'}). The opening, up to move ${Math.ceil(game.theory/2)}, is known theory and plays itself.${tries()>1?` You get ${tries()} tries a move; the first one scores.`:''}${S.crit.size?` ★ marks ${S.crit.size===1?'a critical moment':S.crit.size+' critical moments'}: take your time there.`:''}`);
  renderList(); renderScore(); renderMoves();
  playTheory();
}
function playTheory(){
  const g=S.game;
  const gen=S.gen;
  const step=()=>{
    if(gen!==S.gen||S.read) return;
    if(S.ply<g.theory){ applyMove(g.moves[S.ply],'book'); S.ply++; setTimeout(step,340); return }
    next();
  };
  setTimeout(step,400);
}
function applyMove(san,who){
  const m=S.g.move(san);
  if(m) board.set(S.g,{last:{from:m.from,to:m.to},orient:board.orient});
  setTimeout(renderMoves,0);
  return m;
}
/* advance to the next decision: opponent moves auto-play; the winner's move waits for a guess */
function next(){
  const g=S.game;
  if(S.read||S.done) return;
  if(S.ply>=g.moves.length) return endGame();
  const mover=moverAt(g,S.ply);
  if(mover!==g.winner){ const gen=S.gen; setTimeout(()=>{ if(gen!==S.gen||S.read) return; applyMove(g.moves[S.ply],'opp'); S.ply++; next() },520); return }
  S.answered=false; S.hintStage=0; S.left=tries()-1;
  const n=moveNo(g,S.ply);
  askNow(n);
  backBtn();
}
/* "your move", or at a critical moment the brass ring and a slower prompt */
function askNow(n){
  const c=S.crit&&S.crit.has(S.ply); critRing(c);
  if(c) status('crit','★ Critical moment: take your time.',`Move ${n}. Look at checks, captures and threats, for you and for them, before you move.`);
  else status('',`Move ${n}: your move.`,'Guess what was played.');
}
/* Take back (B), as on the private site: back to your last guess to try another move. The first answer keeps its
   score: a retry changes no points and no row of the table. Only while it is your move (the reply has been played). */
/* who moves at a ply, and its move number, from the game's start (deep review, 3 Dec 2026: your own PGN from a FEN with
   Black to move was played as if White moved first, so your moves went to the opponent and the numbers were off) */
const offB=g=>g&&g.fen&&g.fen.split(' ')[1]==='b'?1:0;
const moverAt=(g,ply)=>(ply+offB(g))%2===0?'w':'b';
const moveNo=(g,ply)=>Math.floor((ply+offB(g))/2)+(g&&g.fen&&parseInt(g.fen.split(' ')[5],10)||1);
function canBack(){ const g=S.game; return !!(g&&!S.done&&!S.busy&&!S.read&&S.rows.length&&moverAt(g,S.ply)===g.winner&&S.rows[S.rows.length-1].ply<S.ply) }
function backBtn(){ const b=$('g-takeback'); if(b){ b.hidden=!S.game||S.done||S.read; b.disabled=!canBack() } }
function takeBack(){
  if(!canBack()) return false;
  const last=S.rows[S.rows.length-1];
  while(S.ply>last.ply){ S.g.undo(); S.ply-- }
  S.retry=last.ply; S.left=0; S.hintStage=0; S.tick=(S.tick||0)+1; board.setHint(null);
  const h=S.g.history({verbose:true}), m=h[h.length-1];
  board.set(S.g,{last:m?{from:m.from,to:m.to}:null,orient:board.orient}); renderMoves();
  critRing(S.crit&&S.crit.has(S.ply));
  status(S.crit&&S.crit.has(S.ply)?'crit':'',`Move ${moveNo(S.game,S.ply)}: try another move.`,`A retry: your first answer (${last.guess}) is what counts.`);
  backBtn();
}
/* Next game: from your own games, the next of yours (27 Nov 2026, roadmap #281: it opened a built-in game) */
function nextGame(){
  if(S.game&&S.game.own){ const L=ownGames(); if(!L.length) return false; const i=L.findIndex(x=>x.game.id===S.game.id); load(L[(i+1)%L.length].game); return }
  if(!INDEX||!INDEX.length) return false; const i=INDEX.findIndex(e=>S.game&&e.id===S.game.id); const e=INDEX[(i+1)%INDEX.length]; if(e) load(e.file) }
function restart(){ if(!S.game) return false; if(S.game.own) load(ownGame(S.game.id)); else load(INDEX.find(e=>e.id===S.game.id).file) }
async function userMove(from,to,promo){
  const g=S.game;
  if(!g||S.done||S.busy||S.read) return;
  const mover=moverAt(g,S.ply);
  if(mover!==g.winner) return;
  const test=new Chess(S.g.fen()); const m=test.move({from,to,promotion:promo||'q'}); if(!m) return;
  const uci=from+to+(m.promotion||'');
  const info=g.m[String(S.ply)]||{pts:1,alts:[]};
  const played=S.g.fen(); /* position before */
  const gameMove=new Chess(S.g.fen()).move(g.moves[S.ply]);
  const gameUci=gameMove.from+gameMove.to+(gameMove.promotion||'');
  S.busy=true; critRing(false);
  const gen=S.gen;   /* the engine check below takes a second or two: another game (or the list, or Read the game) may be opened meanwhile */
  let verdict, earned=0;
  if(uci.slice(0,4)===gameUci.slice(0,4)){
    earned=info.pts; S.got++;
    verdict=['good',`${m.san} — the game move${info.pts===2?' (key move, 2 points)':info.pts===0?' (forced)':''}.`];
  }else if((info.alts||[]).some(u=>u.slice(0,4)===uci.slice(0,4))){
    earned=Math.min(1,info.pts||1); S.alsoGood++;
    verdict=['good',`${m.san} is just as good — the game went ${esc(g.moves[S.ply])}.`];
  }else if((info.ev!=null||info.live)&&!SharedEngine.failed){
    status('','Checking your idea…','');
    const cpAfter=async f=>{ const a=await SharedEngine.analyse(f,12,1,8000).catch(()=>null); return a&&a.length?-(a[0].mate!=null?(a[0].mate>0?9900:-9900):Math.round(a[0].cp*100)):null };
    const t2=new Chess(S.g.fen()); t2.move(g.moves[S.ply]);
    const gev=info.ev!=null?info.ev:(t2.in_checkmate()?9900:await cpAfter(t2.fen()));
    const mineCp=test.in_checkmate()?9900:await cpAfter(test.fen());
    if(gen!==S.gen) return;   /* the game was left during the check: this guess belongs to nothing now */
    if(gev!=null&&mineCp!=null){
      const drop=wc(gev/100)-wc(mineCp/100);   /* wc takes pawns; ev is stored in centipawns */
      if(drop<=0.1){ earned=Math.min(1,info.pts||1); S.alsoGood++; verdict=['good',`${m.san} is about as good — the game went ${esc(g.moves[S.ply])}.`] }
      else{ S.missed++; verdict=['warn',`${m.san} is weaker. The game went ${esc(g.moves[S.ply])}.`] }
    }else{ S.missed++; verdict=['warn',`The game went ${esc(g.moves[S.ply])}.`] }
  }else{ S.missed++; verdict=['warn',`The game went ${esc(g.moves[S.ply])}.`] }
  const retry=S.retry===S.ply; S.retry=null;
  if(retry){ const v=verdict[0]; if(uci.slice(0,4)===gameUci.slice(0,4)) S.got--; else if(v==='good') S.alsoGood--; else S.missed--; earned=0 }   /* a retry: nothing is counted again */
  else{ S.pts+=earned;
    S.rows.push({ply:S.ply,n:moveNo(g,S.ply),game:g.moves[S.ply],guess:m.san,earned,max:info.pts}) }
  /* a weaker guess with a try left: the piece goes back, the game move stays hidden, and the next try goes the retry way */
  if(verdict[0]==='warn'&&(S.left||0)>0){
    S.left--; S.retry=S.ply; S.hintStage=0;
    const h=S.g.history({verbose:true}), lm=h[h.length-1];
    board.set(S.g,{last:lm?{from:lm.from,to:lm.to}:null,orient:board.orient}); board.flash([from,to],'bad');
    critRing(S.crit&&S.crit.has(S.ply));
    status('warn',`${m.san} isn’t it. Try again.`,`${S.left?S.left+1+' tries left':'Last try'}${retry?'':` · +0 · ${S.pts} points so far`}. Your first try is what scores.`);
    renderScore(); S.busy=false; backBtn(); return }
  /* the game move is what stays on the board */
  applyMove(g.moves[S.ply],'me'); S.ply++;
  board.flash([gameMove.from,gameMove.to],earned>0?'good':'bad');
  status(verdict[0],verdict[1],retry?'A retry: your first answer is what counts.':`+${earned} · ${S.pts} points so far`);
  renderScore();
  S.busy=false; backBtn();
  { const tk=S.tick=(S.tick||0)+1; setTimeout(()=>{ if(tk===S.tick) next() },900) }   /* a Take back in between cancels it */
}
function hint(){
  const g=S.game;
  if(!g||S.done||S.busy||S.read) return;
  const mover=moverAt(g,S.ply); if(mover!==g.winner) return;
  const gm=new Chess(S.g.fen()).move(g.moves[S.ply]); if(!gm) return;
  if(S.hintStage===0){ S.hintStage=1; board.setHint(gm.from); status('warn','Hint: this piece moves.','Press Hint again to see the move (it then earns nothing).') }
  else{
    board.setHint(gm.from,gm.to); critRing(false); status('warn','It was '+g.moves[S.ply]+'.','No points for this one.');
    if(S.retry===S.ply) S.retry=null;
    else{ S.missed++; S.rows.push({ply:S.ply,n:moveNo(g,S.ply),game:g.moves[S.ply],guess:'(shown)',earned:0,max:(g.m[String(S.ply)]||{}).pts||1}) }
    applyMove(g.moves[S.ply],'me'); S.ply++; renderScore(); { const tk=S.tick=(S.tick||0)+1; setTimeout(()=>{ if(tk===S.tick) next() },900) }
  }
}
function endGame(){
  S.done=true; critRing(false); board.lock(); saveResult();
  const g=S.game;
  const pct=g.maxpts?S.pts/g.maxpts:0;
  endbar.show(pct>=0.8?'good':pct>=0.5?'warn':'bad',`Game over · ${S.pts} of ${g.maxpts} points (${Math.round(pct*100)}%)`,'Next game');
  status('good',`Game over: ${g.result}. ${S.pts} of ${g.maxpts} points.`,
    `${S.got} matched · ${S.alsoGood} just as good · ${S.missed} missed.`);
  const t=$('g-table');
  t.innerHTML='<tr><th>#</th><th>Game</th><th>You</th><th>Pts</th></tr>'+
    S.rows.map(r=>`<tr><td>${r.n}${S.crit.has(r.ply)?' <span class="gcrit" title="Critical moment">★</span>':''}</td><td>${esc(r.game)}</td><td>${esc(r.guess)}</td><td>${r.earned}/${r.max}</td></tr>`).join('');
  $('g-tablewrap').hidden=false;
  drawGraph(); if(g.own&&!(g.evs||[]).length) ownEvals(g);
  renderList();
  S.view=g.moves.length; readTools(); renderMoves();
}
/* Eval graph, shown after the game so it can't give moves away.
   y = winning chances from White's side (the kit's -1..1 scale), x = ply.
   Dots mark the winner's moves after theory: green = full points, amber = partial, red = missed. */
function drawGraph(){
  const g=S.game, ev=g.evs||[]; if(!ev.length) return;
  const W=320,H=140,P=6, n=ev.length;
  const X=i=>P+(W-2*P)*(n>1?i/(n-1):0), Y=v=>H/2-(H/2-P)*v;
  const c=i=>wc((ev[i]||0)/100);
  const pts=ev.map((_,i)=>[X(i),Y(c(i))]);
  const line=pts.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+' '+p[1].toFixed(1)).join(' ');
  const area=`M${X(0)} ${H/2} `+pts.map(p=>'L'+p[0].toFixed(1)+' '+p[1].toFixed(1)).join(' ')+` L${X(n-1)} ${H/2} Z`;
  const pawns=cp=>Math.abs(cp)>=9000?(cp>0?'#M':'-#M'):(cp>=0?'+':'')+(cp/100).toFixed(2);
  const byPly={}; for(const r of S.rows) byPly[r.ply]=r;
  let dots='';
  for(const k in byPly){
    const r=byPly[k], i=+k; if(i>=n) continue;
    const col=r.earned>=r.max&&r.max>0?'var(--good)':r.earned>0?'var(--warn)':(r.max===0?'var(--muted)':'var(--bad)');
    if(S.crit&&S.crit.has(i)) dots+=`<circle cx="${X(i).toFixed(1)}" cy="${Y(c(i)).toFixed(1)}" r="7" fill="none" stroke="var(--brass)" stroke-width="2"/>`;
    dots+=`<circle cx="${X(i).toFixed(1)}" cy="${Y(c(i)).toFixed(1)}" r="${r.max===2?4.2:3}" fill="${col}" stroke="var(--white)" stroke-width="1"><title>${r.n}${moverAt(g,i)==='b'?'…':'.'}${esc(r.game)} (${pawns(ev[i])}) — you: ${esc(r.guess)}, ${r.earned}/${r.max}</title></circle>`;
  }
  const th=g.theory>0?`<rect x="${P}" y="${P}" width="${Math.max(0,X(g.theory-1)-P).toFixed(1)}" height="${H-2*P}" fill="var(--band)"/>`:'';
  $('g-graph').innerHTML=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Evaluation through the game, White's side">
    <rect x="0" y="0" width="${W}" height="${H}" fill="var(--white)"/>${th}
    <path d="${area}" fill="var(--callout)"/>
    <line x1="${P}" y1="${H/2}" x2="${W-P}" y2="${H/2}" stroke="var(--line)" stroke-width="1"/>
    <path d="${line}" fill="none" stroke="var(--chart)" stroke-width="1.6" vector-effect="non-scaling-stroke"/>
    ${dots}</svg>`;
  const fin=ev.filter(v=>Math.abs(v)<9000), lo=fin.length?Math.min(...fin):0, hi=fin.length?Math.max(...fin):0;
  $('g-graphnote').textContent=`Above the line favours White, below favours Black (engine, depth 20+). Range ${pawns(lo)} to ${pawns(hi)}. Shaded: theory. Dots: your guesses (green full points, amber partial, red missed; bigger = key move${S.crit&&S.crit.size?'; ringed = critical moment':''}).`;
  $('g-graphcard').hidden=false;
}
/* The game so far (never past the current move): your moves marked ✓ (game move) / ≈ (just as good) / ✗ (missed), "book" for theory.
   Annotated games (game.notes {ply: {t: text, v: [side lines]}}, game.intro) show each move's note right after it, side lines
   folded. Once the game is over (or "Read the game"), every move can be clicked, and ← → Home End step through it. */
/* side lines: each move a button (shared/varline.js), played from the position before the move it replaces (fen) */
let NAV=null;   // the arrow keys through the lines (set up with the keys)
function noteHtml(n,fen,prefix,after){
  if(!n) return '';
  const v=VarLine.stack(fen,n.v,prefix,after&&after.fen);   // v115: the side lines in one block, stacked (Lichess's move list)
  return `<div class="gnote">${n.t?`<p>${VarLine.prose(n.t,{fen,prefix},after||null)}</p>`:''}${v}</div>`;   // moves written in the note are buttons too
}
function renderMoves(){
  const el=$('g-moves'); if(!el) return;
  const g=S.game; if(!g){ el.innerHTML=''; return }
  const byPly={}; for(const r of S.rows) byPly[r.ply]=r;
  const notes=g.notes||{}, upto=S.done?g.moves.length:S.ply, cur=S.vr?-2:S.view==null?upto-1:S.view-1;
  const vg=new Chess(g.fen||undefined), vfen=[]; for(let i=0;i<upto;i++){ vfen.push(vg.fen()); vg.move(g.moves[i],{sloppy:true}) } vfen.push(vg.fen());
  let html=g.intro?`<div class="gnote gintro"><p>${esc(g.intro)}</p></div>`:'';
  for(let i=0;i<upto;i++){
    if(moverAt(g,i)==='w'||i===0||notes[i-1]) html+=`<span class="note">${moveNo(g,i)}${moverAt(g,i)==='b'?'…':'.'}</span> `;
    const r=byPly[i], mine=moverAt(g,i)===g.winner;
    let mark='', cls='';
    if(i<g.theory) mark=mine&&!S.read?' <span class="note">book</span>':'';
    else if(r){ if(r.guess===g.moves[i]){ mark=' ✓'; cls='ok' } else if(r.earned>0){ mark=' ≈'; cls='inacc' } else { mark=' ✗'; cls='miss' } }
    const tag=S.done?'button':'b';
    const mk=(notes[i]&&notes[i].mk?markHtml(notes[i].mk):'')+(S.crit&&S.crit.has(i)?'<span class="gcrit" title="Critical moment"> ★</span>':'');
    html+=`<${tag} class="gmv ${cls}${i===cur&&S.done?' cur':''}" data-ply="${i+1}"${S.done?' type="button"':''} title="${r&&r.guess!==g.moves[i]?'you: '+esc(r.guess):''}">${esc(g.moves[i])}${mk}</${tag}>${mark} `;
    if(notes[i]&&(notes[i].t||(notes[i].v||[]).length)) html+=noteHtml(notes[i],vfen[i],g.moves.slice(0,i),vfen[i+1]?{fen:vfen[i+1],prefix:g.moves.slice(0,i+1)}:null);
  }
  el.innerHTML=html||'<span class="note">The moves appear as the game goes.</span>';
  el.classList.toggle('vread',!!S.done);
  if(NAV) NAV.paint();
  const vc=S.vr?VarLine.mark(el,S.vr.path.slice(0,S.vr.at)):null;
  if(vc){ VarLine.follow(vc,el); return }   /* a tapped side-line move goes to the top of the panel (shared VarLine.follow) */
  const c=el.querySelector('.gmv.cur');
  if(c&&S.done){   // keep the current move (and its note) in view inside the panel, without scrolling the page
    const n=c.nextElementSibling&&c.nextElementSibling.classList.contains('gnote')?c.nextElementSibling:c;
    const top=c.offsetTop, bot=n.offsetTop+n.offsetHeight;   // .gmoves is position:relative, so offsets are inside the panel
    if(VarLine.clicked()||top<el.scrollTop||bot>el.scrollTop+el.clientHeight) el.scrollTop=top-6 }   /* a tapped move, or one past the bottom: at the top, its note under it */
  else el.scrollTop=el.scrollHeight;
}
/* reading a finished game: show the position after `ply` plies */
function viewAt(ply){
  const g=S.game; if(!g||!S.done) return;
  ply=Math.max(0,Math.min(g.moves.length,ply)); S.view=ply; S.vr=null;
  const c=new Chess(g.fen||undefined); let m=null; for(let i=0;i<ply;i++) m=c.move(g.moves[i]);
  board.set(c,{last:m?{from:m.from,to:m.to}:null,orient:board.orient,locked:true});
  Shapes.auto($('g-board'),ply>0&&g.notes&&g.notes[ply-1]&&g.notes[ply-1].sh||'');   /* the note's own arrows, when reading */
  readSlot();
  renderMoves(); readTools();
}
/* reading a finished game: a side line from the notes on the board (path = SAN from the start; k = the move it replaces);
   ← → step along it, back past its first move returns to the game */
function viewVar(path,at){
  const g=S.game; if(!g||!S.done||!path) return;
  let k=0; while(k<path.length&&k<g.moves.length&&g.moves[k]===path[k]) k++;
  if(k===path.length){ viewAt(k); return }
  at=Math.max(k,Math.min(path.length,at)); if(at===k){ viewAt(k); return }
  S.vr={path,at,k}; S.view=k;
  const c=new Chess(g.fen||undefined); let m=null; for(let i=0;i<at;i++){ m=c.move(path[i],{sloppy:true}); if(!m) break }
  board.set(c,{last:m?{from:m.from,to:m.to}:null,orient:board.orient,locked:true});
  Shapes.auto($('g-board'),'');
  renderMoves(); readTools();
}
function readTools(){
  const on=!!(S.game&&S.done), g=S.game;
  $('g-nav').hidden=!on;
  $('g-show').hidden=!S.game||S.done;
  $('g-hint').hidden=on; backBtn();
  if(on){ $('g-prev').disabled=!S.vr&&S.view<=0; $('g-next').disabled=S.vr?S.vr.at>=S.vr.path.length:S.view>=g.moves.length }
}
/* "Read the game": skip the guessing and read the annotated game from the start (no score is saved) */
function showGame(){
  const g=S.game; if(!g||S.done) return;
  S.gen++; S.read=true; S.done=true; S.busy=false; critRing(false);
  if(endbar) endbar.hide();
  status('','Reading the game.',`‹ and › under the board step through the moves${g.notes&&Object.keys(g.notes).length?' and the notes':''}. No score is kept; Restart game plays it as a quiz.`);
  drawGraph(); renderScore(); viewAt(0);
}
function renderScore(){
  $('g-score').innerHTML=S.game&&!S.read?`<b>${S.pts}</b><span class="note"> / ${S.game.maxpts} points</span>`:'';
  $('g-score').hidden=!S.game||S.read;
}
function status(tone,head,rest){ const el=$('g-status'); el.className='status'+(tone?' '+tone:''); el.innerHTML=`<strong>${esc(head)}</strong>${rest||''}` }

function init(){
  board=makeBoard($('g-board'),{onMove:userMove,expect:()=>{ const g=S.game; if(!g||S.done||S.read) return null; try{ const m=new Chess(S.g.fen()).move(g.moves[S.ply]); return m?m.from+m.to+(m.promotion||''):null }catch(e){ return null } }});
  endbar=endBanner($('g-board'),nextGame,'Next game');
  board.set(new Chess(),{locked:true});
  fetch(Site.url('gtmIndex')).then(r=>r.json()).then(j=>{ INDEX=j; renderList() }).catch(()=>{ INDEX=[]; renderList() });
  fetch(Site.url('gtmCrit')).then(r=>r.json()).then(j=>{ CRIT=j||{}; renderList();
    if(S.game&&!S.game.own&&!S.done){ S.crit=critOf(S.game); if(!S.busy&&moverAt(S.game,S.ply)===S.game.winner&&S.ply>=S.game.theory) askNow(moveNo(S.game,S.ply)) } }).catch(()=>{ CRIT={} });
  $('g-src').addEventListener('change',e=>{ if(e.target.name==='g-src'){ S.src=e.target.value; renderList() } });
  $('g-list').addEventListener('click',ev=>{ const d=ev.target.closest('[data-del]'); if(d){ ev.stopPropagation(); removeOwn(d.dataset.del); return }
    const b=ev.target.closest('.drill[data-id]'); if(b){ const f=entry(b.dataset.id); if(f) load(f) } });
  $('g-add').addEventListener('click',openAdd);
  $('g-start').addEventListener('click',()=>{ const res=results(), list=sources().find(x=>x[0]===S.src)[3]; const e=list.find(x=>!res[x.id])||list[0]; if(e) load(e.own?ownGame(e.own):e.file) });
  $('g-back').addEventListener('click',lobby);
  TV.fitBoard('#g-wrap','#g-tools');
  $('g-hint').addEventListener('click',hint);
  $('g-flip').addEventListener('click',()=>board.flip());
  $('g-restart').addEventListener('click',restart);
  $('g-takeback').addEventListener('click',takeBack); $('g-nextgame').addEventListener('click',nextGame);
  $('g-addsave').addEventListener('click',addGames);
  $('g-addcancel').addEventListener('click',()=>{ $('g-addmodal').hidden=true });
  $('g-addmodal').addEventListener('click',e=>{ if(e.target.id==='g-addmodal') $('g-addmodal').hidden=true });
  $('g-addfile').addEventListener('change',async e=>{ const f=e.target.files&&e.target.files[0]; if(!f) return;
    if(f.size>3e6){ $('g-adderr').textContent='That file is over 3 MB. Paste the games you want instead.'; return }
    readPgn(await f.text(),f.name); e.target.value='' });
  $('g-show').addEventListener('click',showGame);
  $('g-prev').addEventListener('click',()=>S.vr?viewVar(S.vr.path,S.vr.at-1):viewAt(S.view-1));
  $('g-next').addEventListener('click',()=>S.vr?viewVar(S.vr.path,S.vr.at+1):viewAt(S.view+1));
  $('g-moves').addEventListener('click',e=>{ const vp=VarLine.path(e.target); if(vp){ if(S.done) viewVar(vp,vp.length); return }
    const b=e.target.closest('.gmv'); if(b&&S.done) viewAt(+b.dataset.ply) });
  const done=()=>S.done&&S.game;
  /* ← → along the game or the side line on the board, ↓ ↑ pick the line where lines branch (shared VarLine.nav) */
  NAV=VarLine.nav({active:done,root:()=>$('g-moves'),main:()=>S.game.moves,
    cur:()=>S.vr?S.vr.path.slice(0,S.vr.at):S.game.moves.slice(0,S.view==null?S.game.moves.length:S.view),
    go:p=>viewVar(p,p.length),mainEl:i=>$('g-moves').querySelector(`.gmv[data-ply="${i+1}"]`),
    left:()=>viewAt(S.view-1),right:()=>viewAt(S.view+1),
    leftLabel:'Back through the game (after it ends)',rightLabel:'Forward (the picked line where lines branch)'});
  Keys.on('guess',Object.assign({},NAV.keys,{
    Home:['Start of the game',()=>{ if(!done()) return false; viewAt(0) }], End:['End of the game',()=>{ if(!done()) return false; viewAt(S.game.moves.length) }],
    /* B / R / N as on the private site (one keymap, 14 Nov 2026) */
    b:['Take back (try another move; the first answer counts)',()=>takeBack()], r:['Restart the game',()=>{ if($('g-train').hidden) return false; restart() }],
    n:['Next game',()=>{ if($('g-train').hidden) return false; nextGame() }],
    h:['Hint',()=>hint()], f:['Flip the board',()=>board.flip()]}));
}
/* ---------- Your own games ---------- */
function ownGames(){ return Store.get('gtm-own')||[] }
const OWN_MAX_ADD=100, OWN_MAX_CHARS=1500000;
function ownGame(id){ const o=ownGames().find(x=>x.game.id===id); return o?o.game:null }
function removeOwn(id){ if(!confirm('Remove this game from this device?')) return; Store.put('gtm-own',ownGames().filter(x=>x.game.id!==id));
  const r=results(); delete r[id]; Store.put('gtm-results',r); renderList() }
function openAdd(){ $('g-addmodal').hidden=false; $('g-adderr').textContent=''; $('g-addbox').focus() }
/* a PGN read into Add your own game: from its file button, or a file opened in the app (roadmap #34) */
function readPgn(text,name){ $('g-addbox').value=text; $('g-adderr').textContent=`Read ${name}. Pick the side, then Add.` }
function addPgn(text,name){ openAdd(); readPgn(text,name) }
/* A PGN (one or more games) -> Guess-the-move games: the main line's moves; each move's comment, side lines (as text),
   move marks ($1, !, ?, ⩲ ...) and Lichess arrows ([%cal]/[%csl]); a comment before the first move is the intro. */
/* the mobile reader (shared/reader.js): the game with its notes and side lines, once it is being read */
function readerLines(g){ return g.moves.map((san,i)=>{ const n=(g.notes&&g.notes[i])||{};   // side lines as written (the reader shows them inline)
  return {san,note:n.t,marks:n.mk,shapes:n.sh,vtext:n.v||[]} }) }
function readSlot(){ const slot=$('g-readslot'); if(!slot) return; slot.innerHTML=''; if(!S.game||!(S.done||S.read)) return;
  slot.appendChild(Reader.button(()=>Reader.open({title:`${S.game.white} – ${S.game.black}`,chapter:S.game.event||'',fen:S.game.fen||undefined,orient:board.orient,lines:readerLines(S.game),at:S.view==null?S.game.moves.length:S.view}))) }
function parseGames(text){
  const out=[]; const re=/\[\s*(\w+)\s+"((?:[^"\\]|\\.)*)"\s*\]|\{[^}]*\}|;[^\n]*|\(|\)|\$\d+|[^\s(){}[\];]+/g;
  const src=String(text).replace(/^\uFEFF/,'').replace(/\r/g,'');
  let cur=null, depth=0, vbuf=[], m;
  const fresh=()=>({h:{},moves:[],notes:{},intro:'',g:null,bad:false});
  const note=i=>cur.notes[i]||(cur.notes[i]={});
  const finish=()=>{ if(cur&&cur.moves.length) out.push(cur); cur=null; depth=0 };
  while((m=re.exec(src))){
    const t=m[0];
    if(m[1]){ if(cur&&cur.moves.length) finish(); if(!cur) cur=fresh(); cur.h[m[1]]=m[2]; continue }
    if(!cur) cur=fresh();
    if(depth>0){ if(t==='(') depth++; else if(t===')') depth--;
      if(depth===0){ const txt=vbuf.join(' ').replace(/\s+/g,' ').replace(/\(\s+/g,'(').replace(/\s+\)/g,')').trim(); vbuf=[]; if(txt&&cur.moves.length){ const n=note(cur.moves.length-1); (n.v=n.v||[]).push(txt) } }
      else if(t[0]==='{'){ const c=cleanNote(t.slice(1,-1)); if(c) vbuf.push('{'+c+'}') }
      else if(t[0]==='$'){ const k=NAGS[+t.slice(1)]; if(k) vbuf.push(k) }
      else if(t[0]!==';') vbuf.push(t);
      continue }
    if(t==='('){ depth=1; vbuf=[]; continue }
    if(t===')') continue;
    if(/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)){ cur.h.Result=cur.h.Result||t; finish(); continue }
    if(!cur.g){ let fen=cur.h.FEN; let ok=false; if(fen){ try{ ok=new Chess().validate_fen(fen).valid }catch(e){} } cur.g=ok?new Chess(fen):new Chess(); cur.fen=ok?fen:null }
    if(t[0]==='{'){ const c=cleanNote(t.slice(1,-1)), sh=pgnShapes(t);
      if(!cur.moves.length){ if(c) cur.intro=cur.intro?cur.intro+' '+c:c }
      else { const n=note(cur.moves.length-1); if(c) n.t=n.t?n.t+'\n\n'+c:c; if(sh) n.sh=n.sh?n.sh+' '+sh:sh }
      continue }
    if(t[0]==='$'){ const k=NAGS[+t.slice(1)]; if(k&&cur.moves.length){ const n=note(cur.moves.length-1); n.mk=(n.mk||'')+k } continue }
    if(t[0]===';'||cur.bad) continue;
    const mk=(t.match(/[!?]+$/)||[''])[0];
    const san=t.replace(/^\d+\.+/,'').replace(/^\.+/,'').replace(/[!?]+$/,'').replace(/^0-0-0/,'O-O-O').replace(/^0-0/,'O-O');
    if(!san||/^\d+$/.test(san)) continue;
    const r=cur.g.move(san,{sloppy:true}); if(!r){ cur.bad=true; continue }
    cur.moves.push(r.san); if(mk){ const n=note(cur.moves.length-1); n.mk=(n.mk||'')+mk }
  }
  finish();
  return out;
}
const fnv=s=>{ let h=2166136261; for(const c of s) h=Math.imul(h^c.charCodeAt(0),16777619); return (h>>>0).toString(36) };
async function addGames(){
  const err=$('g-adderr'), txt=$('g-addbox').value; let list;
  try{ list=parseGames(txt) }catch(e){ list=[] }
  if(!list.length){ err.textContent='No moves found. Paste a PGN: 1. e4 e5 2. Nf3 {a note} Nc6 …'; return }
  const want=$('g-addside').value, own=ownGames(); let added=0, skipped=0, last=null, capped=0;
  /* a cap on what one paste adds, and on all your games together (26 Nov 2026, roadmap #269: a 3 MB PGN became a
     2.66 M-character value, about half of what a browser allows the whole site) */
  let size=JSON.stringify(own).length;
  for(const p of list){
    if(added>=OWN_MAX_ADD||size>=OWN_MAX_CHARS){ capped++; continue }
    const h=p.h, res=h.Result||'*';
    const side=want==='white'?'w':want==='black'?'b':res==='1-0'?'w':res==='0-1'?'b':'w';
    const id='u-'+fnv((h.White||'')+'|'+(h.Black||'')+'|'+(h.Date||'')+'|'+p.moves.join(' ')+'|'+side);
    if(own.some(x=>x.game.id===id)){ skipped++; continue }
    /* theory: the leading plies the elite book (or the named lines) knows, at most 16 */
    let theory=0; const g=new Chess(p.fen||undefined), fens=[g.fen()];
    for(let i=0;i<p.moves.length&&i<16;i++){ const fen=g.fen(); const bk=await Book.moves(fen,'masters').catch(()=>null); const mv=new Chess(fen).move(p.moves[i]);
      const row=bk&&mv&&bk.rows.find(r=>r.uci.slice(0,4)===mv.from+mv.to); if(row&&(bk.demo||(bk.total>=50&&row.share>=0.05))&&!p.notes[i-1]){ theory++; g.move(p.moves[i]); fens.push(g.fen()) } else break }
    const mm={}; const c=new Chess(p.fen||undefined);
    p.moves.forEach((san,i)=>{ const mover=c.turn(); if(i>=theory&&mover===side) mm[String(i)]={pts:c.moves().length>1?1:0,live:true,alts:[]}; c.move(san) });
    const name=v=>String(v||'?').replace(/,\s*/,', ');
    const opening=p.fen?null:Book.nameOf((()=>{ const x=new Chess(), f=[]; for(const s of p.moves.slice(0,20)){ x.move(s); f.push(x.fen()) } return f })());
    const notes={}; for(const k in p.notes){ const n=p.notes[k]; if(n.t||n.v||n.mk||n.sh) notes[k]=n }
    const game={id,own:true,white:name(h.White),black:name(h.Black),we:h.WhiteElo||'',be:h.BlackElo||'',date:h.Date||'',event:h.Event&&h.Event!=='?'?h.Event:'',result:res,winner:side,
      opening:opening||null,theory,moves:p.moves,fen:p.fen||undefined,evs:[],m:mm,maxpts:Object.values(mm).reduce((a,x)=>a+x.pts,0),notes,intro:p.intro||undefined};
    const last2=s=>String(s).split(',')[0].trim();
    own.push({title:`${last2(game.white)} – ${last2(game.black)}${game.date&&/^\d{4}/.test(game.date)?', '+game.date.slice(0,4):''}`,meta:`${opening?opening[1]+' · ':''}${res} · you play ${side==='w'?'White':'Black'}${Object.keys(notes).length?' · '+Object.keys(notes).length+' notes':''}`,game});
    added++; last=game; size+=JSON.stringify(own[own.length-1]).length;
  }
  if(added&&!Store.put('gtm-own',own)){ err.textContent='This browser has no room left to store those games. Remove some of your games here (or other saved data), then try again.'; return }
  const why=capped?(added>=OWN_MAX_ADD?`Added the first ${added} games: one paste adds up to ${OWN_MAX_ADD}. Paste the rest again to add more.`
    :`Added ${added} of ${added+capped} games: your games here are at their limit (about ${OWN_MAX_CHARS/1e6} million characters). Remove some to add more.`):'';
  err.textContent=added?why:capped?why||'Your games here are at their limit. Remove some to add more.':skipped?'Those games are already in your list.':'';
  if(added){ if(!capped) $('g-addmodal').hidden=true; $('g-addbox').value=''; S.src='own'; renderList(); load(last) }   /* capped: the box stays open with why */
}
/* evals for the graph of your own game, after you finish it (depth 10, White's side; stored with the game) */
async function ownEvals(g){
  if(SharedEngine.failed) return; const c=new Chess(g.fen||undefined), evs=[];
  for(const san of g.moves){ c.move(san);
    if(c.in_checkmate()){ evs.push(c.turn()==='b'?9900:-9900); continue } if(c.game_over()){ evs.push(0); continue }
    const a=await SharedEngine.analyse(c.fen(),10,1,3000).catch(()=>null); if(!a||!a.length) return;
    const cp=a[0].mate!=null?(a[0].mate>0?9900:-9900):Math.round(a[0].cp*100); evs.push(c.turn()==='w'?cp:-cp) }
  const own=ownGames(), o=own.find(x=>x.game.id===g.id); if(o){ o.game.evs=evs; Store.put('gtm-own',own) }
  if(S.game&&S.game.id===g.id){ S.game.evs=evs; drawGraph() }
}
window.GtmTab={init,addPgn,critOf,next,load,lobby,userMove,hint,takeBack,nextGame,restart,drawGraph,showGame,viewAt,parseGames,addGames,ownGames,get state(){return S}};
})();
