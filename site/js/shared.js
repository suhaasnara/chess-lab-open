/* Think Ahead — shared helpers: settings, storage, position ids, winning chances,
   the Stockfish worker and the board component.
   Code by Suhaas Narayanan (with Claude), MIT. Engine: Stockfish (GPL-3.0), see sf/Copying.txt. */
'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

/* ---------- Settings (per browser) ---------- */
window.Settings=(()=>{
  const DEF={ptheme:false,board:'maple',input:'both',omistakes:'all',ocaptured:false,anim:'normal',sound:false,shapeColor:'G',olevel:'masters',olen:'long',omode:'rated',sfDepth:'auto',oshare:3,theme:'auto',
    ovariety:'balanced',ominshare:0,otrappy:false,evalCol:true,osfinfo:false,coords:true,lastMove:true,dests:true,autoNext:false,gtries:'1'};
  let cur={};
  try{ cur=JSON.parse(localStorage.getItem('clo-settings')||'{}') }catch(e){}
  const get=k=>cur[k]!==undefined?cur[k]:DEF[k];
  /* Theme: light, dark or auto (match the device). Only the colour variables in style.css change; the board keeps its own.
     The small script in index.html's head sets it before the first paint, so a dark page never flashes light. */
  const theme=()=>{ const t=get('theme'); document.documentElement.dataset.theme=t==='light'||t==='dark'?t:'auto' };
  theme();
  /* board display toggles: coordinates, last-move highlight, move dots */
  const classes=()=>{ const b=document.body; if(!b) return; b.classList.toggle('no-coords',get('coords')===false||get('coords')==='false');
    b.classList.toggle('no-last',get('lastMove')===false||get('lastMove')==='false'); b.classList.toggle('no-dests',get('dests')===false||get('dests')==='false') };
  /* a setting that can't be written (storage full) makes room or says so, as progress does (Store.room) */
  const set=(k,v)=>{ cur[k]=v; const w=()=>localStorage.setItem('clo-settings',JSON.stringify(cur));
    try{ w() }catch(e){ if(window.Store&&Store.room) Store.room(w,'settings') }
    if(k==='board') document.body.dataset.board=v==='maple'?'':v;
    if(k==='theme') theme();
    classes();
    dispatchEvent(new Event('settings-change')) };
  const boot=()=>{ const b=get('board'); if(b!=='maple') document.body.dataset.board=b; classes() };
  if(document.body) boot(); else document.addEventListener('DOMContentLoaded',boot);
  /* the settings you changed, for a backup, and a backup's written back (3 Dec 2026, deep review: Backup said it kept
     your settings, but they live under clo-settings, outside the clo: keys it exported) */
  const mine=()=>({...cur});
  const load=o=>{ if(!o||typeof o!=='object'||Array.isArray(o)) return false; const keep=cur;
    cur={...cur}; for(const k of Object.keys(o)) if(k in DEF) cur[k]=o[k];
    try{ localStorage.setItem('clo-settings',JSON.stringify(cur)) }catch(e){ cur=keep; return false }
    const b=document.body; if(b) b.dataset.board=get('board')==='maple'?'':get('board');
    theme(); classes(); dispatchEvent(new Event('settings-change')); return true };
  return {DEF,get,set,all:()=>({...DEF,...cur}),mine,load};
})();

/* ---------- Progress store (localStorage, with export/import) ---------- */
/* The date on this device's calendar, YYYY-MM-DD (27 Nov 2026, roadmap #281: toISOString() is UTC, so in the evening in
   America "today" was already tomorrow: the daily order changed and "Last trained" read a day late). */
window.localDay=t=>{ const d=t==null?new Date():new Date(t); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0') };
window.Store=(()=>{
  const PRE='clo:';
  const get=k=>{ try{ const v=localStorage.getItem(PRE+k); return v?JSON.parse(v):null }catch(e){ return null } };
  /* every write is announced once the current task ends ('store-change'), so counts shown elsewhere (the due badges on the
     tabs) follow it */
  let told=0; const tell=()=>{ if(told) return; told=setTimeout(()=>{ told=0; dispatchEvent(new Event('store-change')) },0) };
  /* Storage full is never silent (26 Nov 2026, roadmap #269: put swallowed every error, so once this browser's storage was
     full a result showed as saved and wasn't, and settings went back after a reload). put returns whether it was written.
     When it can't be, the caches go first (Stockfish's evals of analyzed games, Blunder check's searches, the drill
     checks, and the analyzed games no drill points to: all of it is rebuilt when needed) and it is tried once more; if
     it still can't be written, a banner says so (once until it is closed). A write to a cache itself just fails. */
  const CACHES=['pgn-evals','bc-evals','adrill-verify'];
  const write=(k,s)=>localStorage.setItem(PRE+k,s);
  function freeCaches(){ let n=0;
    /* every step in try: where storage itself throws (blocked cookies, storage switched off) this ran outside one and the
       page stopped loading at the first write (deep review, 3 Dec 2026) */
    for(const k of CACHES){ try{ if(localStorage.getItem(PRE+k)!=null){ localStorage.removeItem(PRE+k); n++ } }catch(e){} }
    try{ if(window.AGames&&AGames.trim&&AGames.trim()) n++ }catch(e){}
    return n }
  function room(w,what){
    if(freeCaches()){ try{ w(); banner('freed'); tell(); return true }catch(e){} }
    banner('full',what); return false }
  function banner(kind,what){
    if(typeof document==='undefined'||!document.body) return;
    let b=document.getElementById('store-full');
    if(kind==='freed'&&b&&!b.hidden) return;
    if(!b){ b=document.createElement('div'); b.id='store-full'; b.className='storefull'; b.setAttribute('role','alert'); document.body.appendChild(b) }
    b.dataset.kind=kind;
    b.innerHTML=(kind==='freed'
      ?'<p><b>Storage on this device was full.</b> The analysis caches were cleared to make room, and your progress was saved. They are rebuilt when needed.</p>'
      :`<p><b>Storage on this device is full: ${what==='settings'?'that setting':'your last result'} wasn’t saved.</b> In <a href="#progress">Progress</a>, export your progress, then remove what you no longer need (games in Guess the move, saved drills or opponents).</p>`)
      +'<button type="button" class="btn sm" id="store-full-x">Close</button>';
    b.hidden=false; b.querySelector('#store-full-x').onclick=()=>{ b.hidden=true };
    dispatchEvent(new Event('store-full')) }
  const put=(k,v)=>{ const s=JSON.stringify(v);
    try{ write(k,s); tell(); return true }catch(e){}
    if(CACHES.includes(k)) return false;
    return room(()=>write(k,s)) };
  /* how much this site keeps, in characters (what browsers count against their limit), and how much of it is caches */
  const usage=()=>{ let all=0, cache=0; try{ for(let i=0;i<localStorage.length;i++){ const k=localStorage.key(i), n=(k.length+(localStorage.getItem(k)||'').length);
      if(k.startsWith(PRE)||k.startsWith('clo-')){ all+=n; if(CACHES.includes(k.slice(PRE.length))) cache+=n } } }catch(e){}
    try{ if(window.AGames&&AGames.spare) cache+=AGames.spare() }catch(e){}
    return {all,cache} };
  /* Progress → Clear analysis caches */
  const clearCaches=()=>{ const n=freeCaches(); tell(); return n };
  const del=k=>{ try{ localStorage.removeItem(PRE+k) }catch(e){} };
  const keys=()=>{ const out=[]; try{ for(let i=0;i<localStorage.length;i++){ const k=localStorage.key(i); if(k&&k.startsWith(PRE)) out.push(k.slice(PRE.length)) } }catch(e){} return out };
  const exportAll=()=>{ const o={_app:'chess-lab-open',_v:1,_t:new Date().toISOString()}; if(window.Settings&&Settings.mine) o._settings=Settings.mine(); for(const k of keys()) o[k]=get(k); return o };
  /* put that says whether it worked (false when this browser's storage is full) */
  const tryPut=(k,v)=>{ try{ localStorage.setItem(PRE+k,JSON.stringify(v)); tell(); return true }catch(e){ return false } };
  /* an export's keys written back: {n written, failed: keys that could not be (storage full)}; 26 Nov 2026, roadmap #268 */
  /* Deep review, 3 Dec 2026: progress goes in before the analysis caches (written first, a large pgn-evals could leave no
     room for tactics-progress), a key that can't be written frees the caches and is tried once more, and a key whose
     value has the wrong shape (a hand-edited or foreign file: adrills as {} broke five tabs) is left out and named in
     `skipped`; what is here already for that key is kept. */
  const SHAPE={adrills:'a',abc:'a','adrill-sets':'a','reps-index':'a',ohidden:'a','tac-history':'a','players-index':'a','play-games':'a',
    'pgn-not-me':'a','pgn-me':'a','gtm-own':'a','eg-custom':'a','watch-applied':'a',
    'tactics-progress':'o','adrills-progress':'o','endgame-progress':'o','bc-progress':'o',oas:'o','calc-progress':'o','pgn-sys':'o',
    orecent:'o',olist:'o','blind-progress':'o',olevels:'o','gtm-results':'o','blind-rating':'o'};
  const shapeOk=(k,v)=>{ const t=SHAPE[k]; if(!t||v==null) return true; return t==='a'?Array.isArray(v):typeof v==='object'&&!Array.isArray(v) };
  const restore=o=>{ if(!o||o._app!=='chess-lab-open') throw new Error('Not a Think Ahead export.');
    let n=0; const failed=[], skipped=[];
    const ks=Object.keys(o).filter(k=>k[0]!=='_'), order=[...ks.filter(k=>!CACHES.includes(k)),...ks.filter(k=>CACHES.includes(k))];
    for(const k of order){
      if(!shapeOk(k,o[k])){ skipped.push(k); continue }
      if(tryPut(k,o[k])||!CACHES.includes(k)&&freeCaches()&&tryPut(k,o[k])) n++; else failed.push(k) }
    if(o._settings&&window.Settings&&Settings.load){ if(Settings.load(o._settings)) n++; else if(typeof o._settings==='object') failed.push('settings') }
    migrate(); return {n,failed,skipped} };   /* an old export can hold a pack's keys */
  const importAll=o=>restore(o).n;
  /* what an export holds, in a few words ("640 puzzles, 3 drills"), for the restore question */
  const describe=b=>{ const n=k=>Object.keys((b&&b[k])||{}).length, puz=n('tactics-progress')+n('calc-progress')+n('blind-progress'), dr=((b&&b.adrills)||[]).length,
      eg=n('endgame-progress'), op=Object.keys(b||{}).filter(k=>/^stats-/.test(k)).length;
    return [puz?puz+(puz===1?' puzzle':' puzzles'):'',dr?dr+(dr===1?' drill':' drills'):'',eg?eg+(eg===1?' endgame':' endgames'):'',op?op+(op===1?' opening':' openings')+' trained':''].filter(Boolean).join(', ')||'your settings and lists' };
  /* Chess Lab packs are retired (13 Nov 2026): a friend's own games now go through Analyze my games. A browser that loaded
     one keeps everything it brought: its drills (in adrills, marked pack:1) join a drill set "From your Chess Lab pack"
     (removable like any saved set), its Blunder check positions join abc (your blunder checks) in the same set, results
     untouched (adrills-progress, bc-progress; same ids). Then the pack-* keys go. Runs at start-up and after an import
     (an old progress export can still hold pack-* keys); nothing is deleted unless the new keys were written. */
  const PACK_KEYS=['pack-player','pack-meta','pack-report','pack-bc','pack-prep','pack-view'];
  const migrate=()=>{
    if(!PACK_KEYS.some(k=>get(k)!=null)) return null;
    const meta=get('pack-meta')||{}, bc=(get('pack-bc')||[]).filter(d=>d&&typeof d.id==='string'&&/^k[0-9a-f]{8}$/.test(d.id));
    const D=get('adrills')||[], mine=D.filter(d=>d&&d.pack);
    let ok=true;
    if(mine.length||bc.length){
      const sets=get('adrill-sets')||[];
      if(!sets.some(s=>s.id==='pack')) sets.push({id:'pack',t:Date.parse(meta.loaded||'')||Date.now(),label:'From your Chess Lab pack'});
      for(const d of mine) d.b=[...new Set([...(d.b||[]),'pack'])];
      const A=get('abc')||[], at=new Map(A.map((d,i)=>[d.id,i]));
      for(const d of bc){ const r={...d,site:d.site||d.src||'',b:['pack']};
        if(at.has(d.id)){ const o=A[at.get(d.id)]; o.b=[...new Set([...(o.b||[]),'pack'])] } else { at.set(d.id,A.length); A.push(r) } }
      ok=tryPut('adrills',D)&&tryPut('abc',A)&&tryPut('adrill-sets',sets);
    }
    if(ok) for(const k of PACK_KEYS) del(k);
    return ok?{drills:mine.length,bc:bc.length}:null;
  };
  return {get,put,tryPut,del,keys,exportAll,importAll,restore,describe,migrate,PACK_KEYS,room,usage,clearCaches,CACHES};
})();
Store.migrate();
const deep=o=>o==null?o:JSON.parse(JSON.stringify(o));
/* Lichess puzzle theme ids as words: hangingPiece -> Hanging piece, mateIn4 -> Mate in 4, backRankMate -> Back rank mate. */
const themeName=t=>{ if(!t) return ''; if(t==='attackingF2F7') return 'Attacking f2/f7'; const w=String(t).replace(/([a-z])([A-Z0-9])/g,'$1 $2').replace(/([0-9])([A-Za-z])/g,'$1 $2').toLowerCase(); return w[0].toUpperCase()+w.slice(1) };

/* ---------- Position ids (same scheme as the private kit: progress stays compatible) ---------- */
/* Key: 'board side castling ep' with the en passant square kept only when the capture is legal. */
function normKey(fen){ return PGN.normKey(fen) }   /* shared/pgn.js */
/* 53-bit FNV of the key, base 36. */
function posId(k){ return PGN.posId(k) }
/* Drill ids: prefix + sha1(fen|playedUci)[:8] — never change this; progress is keyed by it. */
async function drillId(prefix,fen,uci){
  const data=new TextEncoder().encode(fen+'|'+uci);
  const buf=await crypto.subtle.digest('SHA-1',data);
  return prefix+[...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,8);
}

/* ---------- Evals ---------- */
/* Lichess winning chances, p in pawns, result -1..1 from the mover's side of the sign. */
const wc=p=>2/(1+Math.exp(-0.368208*Math.max(-15,Math.min(15,p))))-1;
/* Lichess's marks for a game (shared/accuracy.js, 30 Nov 2026: the same rules as the Workstation and the app).
   evs[i]: pawns from White's side after ply i (±99 = mate); analysis: Lichess's own per-ply evals ({eval} / {mate})
   where the game has them; ef: '1' where the move was the engine's first choice (no mark there, as Lichess).
   accEvals: one eval per position, the start (+0.15, Lichess's) first. gameMarks: per ply 'inacc' | 'mist' | 'blun' | ''. */
function accEvals(evs,analysis){
  const out=[Accuracy.INITIAL];
  for(let i=0;i<evs.length;i++){ const a=analysis&&analysis[i];
    if(a&&a.mate!=null) out.push({mate:a.mate});
    else if(a&&a.eval!=null) out.push(a.eval);
    else{ const v=evs[i]; out.push(v==null?null:Math.abs(v)>=99?{mate:v>0?1:-1}:Math.round(v*100)) } }
  return out;
}
const MARK={inaccuracy:'inacc',mistake:'mist',blunder:'blun'};
/* Lichess's server analysis judges a move only where its engine wanted another one: those plies carry best / variation /
   judgment. Where a game has that analysis (and no Stockfish ef of ours), a ply without them is the move Lichess's engine
   would have played, so it gets no mark, as on Lichess (deep review, 3 Dec 2026: 7 of the fixture games' own best moves
   were marked ?! or ?). Returns null when the analysis judges nothing (evals from a PGN file). */
function lichessBest(analysis){
  const j=a=>!!(a&&(a.best||a.variation||a.judgment));
  if(!Array.isArray(analysis)||!analysis.some(j)) return null;
  return i=>!!analysis[i]&&!j(analysis[i]) }
function gameMarks(evs,analysis,ef){
  const E=accEvals(evs,analysis), lb=ef?null:lichessBest(analysis);
  return E.slice(1).map((e,i)=>MARK[Accuracy.advice(E[i],e,i%2===0,ef?ef[i]==='1':!!lb&&lb(i))]||'');
}
/* When a reviewed item comes back (Drills, Endgames, Blunder check: solved 3, 7, then 21 days later; a miss the next day),
   in words for the result strip (26 Nov 2026, roadmap #258: say what was recorded and when it comes back).
   okN: how many solves in a row, counting this one. */
/* okN after this attempt (deep review, 3 Dec 2026): a solve moves the 3/7/21-day streak on only when the item was due (or
   new, or last missed); solving it again before then keeps its step (solving one drill three times in a row sent it
   21 days away within a minute). A miss starts it again. prev: the stored record before this attempt. */
const nextOkN=(prev,ok,now=Date.now())=>{ if(!ok) return 0; if(!prev||!prev.ok) return 1;
  const n=Math.max(1,prev.okN||1), due=now-(prev.t||0)>=[3,7,21][Math.min(2,n-1)]*864e5; return due?n+1:n };
window.nextOkN=nextOkN;
const backWhen=(ok,okN)=>ok?`back in ${[3,7,21][Math.min(2,Math.max(1,okN||1)-1)]} days`:'back tomorrow';
const cpPawns=cp=>Math.abs(cp)>=9900?(cp>0?99:-99):cp/100;
const fmtEval=p=>p==null?'':(p>0?'+':'')+p.toFixed(1);

/* ---------- One Stockfish worker for the whole app (shared/engine.js) ---------- */
/* The lite WebAssembly build is served with this site (sf/), and it is the only one. Since the deep review (3 Dec 2026)
   nothing is loaded from unpkg or cdnjs: the unpkg entry only repeated the local .wasm, and the cdnjs Stockfish 10 (for
   a browser without WebAssembly, such as Safari in Lockdown Mode) was outside code with no integrity check; his call was
   to drop it, so such a browser gets the engine's plain "couldn't start" state. The app has always used only this build
   (App Review 2.5.2: an app must not download code). */
window.SharedEngine=(()=>{
  const HERE=(p=>{ try{ return new URL(p,location.href).href }catch(e){ return p } });
  /* How long the engine may take to answer the first time, its download (5.5 MB) included. It was 12 s, so on a line under
     about 4 Mbit/s the download was cut off, thrown away, and the engine never started (26 Dec 2026). An engine that
     can't run in this browser says so at once and doesn't wait for this; 3 minutes covers a line of 0.25 Mbit/s. */
  const START_MS=180000;
  const all=[
    ['Stockfish 18 lite',HERE('sf/stockfish-18-lite-single.js'),HERE('sf/stockfish-18-lite-single.wasm'),START_MS]];
  const use=all;
  const e=EngineKit.create(use); e.sources=use.map(x=>x[0]); return e;
})();

/* The board (Board.draw / Board.bind, makeBoard, endBanner): shared/board.js. */

/* Parse a typed move: SAN (Qd3, exd5, O-O) or squares (e2e4). Returns {from,to,promotion} or null. */
function parseTyped(game,txt){
  let t=txt.trim().replace(/0-0-0/g,'O-O-O').replace(/0-0/g,'O-O').replace(/o-o-o/gi,'O-O-O').replace(/o-o/gi,'O-O');
  if(/^[a-h][1-8]-?[a-h][1-8][qrbn]?$/i.test(t)){
    const lo=t.toLowerCase().replace('-',''); const mv=game.moves({square:lo.slice(0,2),verbose:true}).find(m=>m.to===lo.slice(2,4));
    return mv?{from:lo.slice(0,2),to:lo.slice(2,4),promotion:lo[4]||mv.promotion&&'q'}:null;
  }
  t=t.replace(/^([kqrn])(?=[a-h1-8x])/,c=>c.toUpperCase());
  const g=new Chess(game.fen()); const m=g.move(t,{sloppy:true});
  return m?{from:m.from,to:m.to,promotion:m.promotion}:null;
}

/* SAN of a uci move from a fen, or the uci itself when illegal. */
function sanOf(fen,uci){
  const g=new Chess(fen); const m=g.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]||'q'});
  return m?m.san:uci;
}

/* The same move? Compares the promotion piece too (f7f8r is not f7f8q); a uci with no letter means a queen. */
const sameUci=(a,b)=>!!a&&!!b&&a.slice(0,4)===b.slice(0,4)&&(a[4]||'q')===(b[4]||'q');

/* The promotion chooser: a tap or drag can't say which piece, so the board hands over 'q'. Every board that
   takes moves asks instead (24 Dec 2026): picking the answer's piece for the visitor would give it away, and always
   making a queen left no way to underpromote.
   askPromotion(color,done): a small dialog, Queen first; done('q'|'r'|'b'|'n'), and nothing at all on Cancel. The Tab
   loop, Escape and the focus going back are shared/keys.js's (Dialogs). Q R B N pick; no other key reaches the page. */
function askPromotion(color,done){
  const old=document.getElementById('promo'); if(old) old.remove();
  const d=document.createElement('div'); d.className='modal'; d.id='promo';
  d.setAttribute('role','dialog'); d.setAttribute('aria-modal','true'); d.setAttribute('aria-labelledby','promo-title');
  d.innerHTML=`<div class="card promocard"><h2 id="promo-title">Promote to</h2><div class="promorow">${[['q','Queen'],['r','Rook'],['b','Bishop'],['n','Knight']]
    .map(([p,n])=>`<button type="button" class="promopc" data-promo="${p}" aria-label="${n}" title="${n}"><span class="pc ${color}${p.toUpperCase()}"></span></button>`).join('')}</div><button type="button" class="btn" id="promo-cancel">Cancel</button></div>`;
  const close=()=>{ removeEventListener('hashchange',close); d.remove() };
  const pick=p=>{ close(); done(p) };
  /* the press that moved the pawn can end as a click on this dialog: only a press that started here counts (or a click
     with no pointer at all: the keyboard, a screen reader) */
  let pressed=false; d.addEventListener('pointerdown',()=>{ pressed=true });
  d.addEventListener('click',e=>{ if(!pressed&&e.detail!==0) return; pressed=false;
    const b=e.target.closest('[data-promo]'); if(b) pick(b.dataset.promo); else if(e.target===d||e.target.id==='promo-cancel') close() });
  d.addEventListener('keydown',e=>{ if(e.ctrlKey||e.metaKey||e.altKey||['Tab','Escape','Enter',' '].includes(e.key)) return;
    e.stopPropagation(); const k=e.key.toLowerCase(); if(!e.repeat&&/^[qrbn]$/.test(k)){ e.preventDefault(); pick(k) } });
  addEventListener('hashchange',close);
  document.body.appendChild(d);
}
/* A board's onMove that asks for the piece first. fenNow() -> the position on the board: an answer given after it
   changed belongs to nothing and is dropped. */
const withPromotion=(onMove,fenNow)=>(from,to,promo)=>{
  if(!promo) return onMove(from,to,promo);
  const fen=fenNow(); if(!fen) return;
  askPromotion(fen.split(' ')[1],p=>{ if(fenNow()===fen) onMove(from,to,p) }) };

/* Arrows and circles (window.Shapes): shared/shapes.js. */

/* ---------- PGN move marks and evaluation signs ($1 = !, $14 = ⩲, ...) ---------- */
const NAGS=PGN.NAGS;   /* shared/pgn.js: $n -> sign */
/* a comment's [%cal Ge2e4,Rd4d5] / [%csl Yd4] shapes as "Ge2e4 Rd4d5 Yd4" (Shapes.auto's format) */
function pgnShapes(c){ return PGN.shapes(c) }
/* a PGN comment as plain text: no [%clk]/[%eval]/[%cal] tags, no Lichess or Chessable export markers */
function cleanNote(c){ return PGN.cleanNote(c) }
/* move marks (!, ?, ...) and evaluation signs (⩲, ±, ...) as styled spans: good marks green, mistakes red, signs muted */
const MARK_NAMES={'!':'good move','?':'mistake','!!':'brilliant move','??':'blunder','!?':'interesting move','?!':'dubious move','□':'only move','=':'equal position','∞':'unclear position','⩲':'White is slightly better','⩱':'Black is slightly better','±':'White is better','∓':'Black is better','+−':'White is winning','−+':'Black is winning','N':'novelty','⟳':'development advantage','→':'with an attack','↑':'with the initiative','⇆':'with counterplay','∆':'with the idea','⊕':'time trouble','⨀':'zugzwang'};
const MARK_CLS={'!':'mk-good','!!':'mk-good','!?':'mk-int','?!':'mk-warn','?':'mk-bad','??':'mk-bad','□':'mk-good'};
const markTokens=mk=>String(mk||'').match(/!!|\?\?|!\?|\?!|[!?]|\+−|−\+|\S/g)||[];
function markHtml(mk){ return markTokens(mk).map(t=>`<span class="mk ${MARK_CLS[t]||'mk-sign'}" title="${esc(MARK_NAMES[t]||t)}">${esc(t)}</span>`).join('') }

/* ---------- Reviews due (26 Nov 2026, roadmap #275) ----------
   The four sections with a review schedule (a miss comes back the next day, a solve after 3, 7 and 21 days): how many are
   due now, as "3 due" beside the section's name in the Extra menu, on Today and in each section's own list. The counts
   are the app's reminder counters (Due, registered in js/native.js), so the website and the app agree.
   18 Dec 2026 (his ask): no counts on the tab row any more, neither on a tab nor on the Extra button ("annoying UI"), and
   the count in Extra is plain text, not a navy pill. */
window.DueTabs={
  LIST:[['drills','Drills','drill','drills'],['blind','Blind tactics','Blind tactic','Blind tactics'],['endgames','Endgames','endgame','endgames'],
    ['blundercheck','Blunder check','Blunder check','Blunder checks']],
  counts(){ return window.Due?Due.count(Date.now()):{} },
  paint(){
    const c=this.counts();
    for(const [k] of this.LIST){ const n=c[k]||0, el=document.querySelector(`#x-menu a[data-view="${k}"] > b`); if(!el) continue;
      let b=el.querySelector(':scope > .duebadge');
      if(!n){ if(b) b.remove(); continue }
      if(!b){ b=document.createElement('span'); b.className='duebadge'; el.appendChild(b) }
      b.textContent=`${n} due`; b.title=`${n} due for review` }
  }
};
