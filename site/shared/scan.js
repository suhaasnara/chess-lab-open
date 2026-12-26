/* Shared (Chess Lab and Think Ahead). Home: chess-lab-open/site/shared/ (MIT); the private kit pulls a pinned copy.
   From a picture (18 Dec 2026): a screenshot or photo of a chess board in, the position out, on an analysis board.
   Paste it (Ctrl+V / Cmd+V), drop it, or choose it; the board is read on this device (shared/scan-core.js, fenshot's board
   finder and tile classifier, the weights in shared/scan-weights.bin), never uploaded. You check the board against your
   picture (squares the reader was unsure of are outlined), fix any square with the piece palette, set whose move it is
   (taken from the last move's tinted squares when the picture shows them), then open it on Lichess or Chess.com, copy the
   FEN, see the engine's best lines here, or play it out against the engine.

   PositionScan.mount(root, site) builds the screen in root (an empty element; the site shows and hides it). site = {
     weights:  URL of scan-weights.bin (fetched on the first picture; 1.3 MB)
     engine?:  {analyse(fen, depth, multipv, limitMs)} (SharedEngine): "Best lines" shows its lines, evals from White's side
     play?(fen, side, best): play the position out against the engine, `side` = the side you take (the side to move);
               best = the engine's top line here if "Best lines" ran ({cp, mate} from the side to move), else null
     active?(): is the screen on view (a paste anywhere on the page is read only then; default: root is visible) }
   Returns {read(file|blob), state, fen(), setFen(fen), setSquare(sq, piece|''), setTurn('w'|'b'), turnAround(), urls()}.

   Squares are kept in a8..h1 order (index = (8 - rank) * 8 + file), pieces as FEN letters, '' for empty. The board is drawn
   with the picture's bottom side at the bottom, so it looks like the picture whichever side that is. When the pawns can't
   tell which side was at the bottom (one side has none), it says so: "Black was at the bottom" turns the position round
   without changing how it looks. Evals are from White's side (+ favours White). Nothing here is stored. */
'use strict';
window.PositionScan=(()=>{
  const FLOOR=0.7, FILES='abcdefgh', NAME={k:'king',q:'queen',r:'rook',b:'bishop',n:'knight',p:'pawn'};
  const PALETTE=['K','Q','R','B','N','P','k','q','r','b','n','p'];
  const START='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const sqName=i=>FILES[i&7]+(8-(i>>3)), sqIndex=n=>(8-(+n[1]))*8+FILES.indexOf(n[0]);
  const isWhite=p=>!!p&&p===p.toUpperCase();
  const pieceWords=p=>p?(isWhite(p)?'white ':'black ')+NAME[p.toLowerCase()]:'empty';
  const core=()=>window.PositionScanCore;
  let reader=null, readerP=null;   /* one reader per page: the weights are fetched once */

  /* which side the pawns say was at the bottom can be told only when both sides have pawns and they sit apart */
  function pawnsTell(sq){
    let w=0,wn=0,b=0,bn=0;
    sq.forEach((p,i)=>{ const rank=8-(i>>3); if(p==='P'){ w+=rank; wn++ } else if(p==='p'){ b+=rank; bn++ } });
    return wn>0&&bn>0&&b/bn!==w/wn;
  }
  /* what is wrong with a position (null if nothing): the things that stop an analysis board from taking it */
  function problems(sq,turn){
    const n=c=>sq.filter(p=>p===c).length, out=[];
    if(n('K')!==1) out.push(n('K')?'White has '+n('K')+' kings.':'White has no king.');
    if(n('k')!==1) out.push(n('k')?'Black has '+n('k')+' kings.':'Black has no king.');
    for(let f=0;f<8;f++){ if(/p/i.test(sq[f]||'')) out.push('A pawn on '+FILES[f]+'8.'); if(/p/i.test(sq[56+f]||'')) out.push('A pawn on '+FILES[f]+'1.') }
    if(!out.length&&window.Chess){
      const other=turn==='w'?'b':'w', g=new Chess();
      if(g.load(core().placementOf(sq)+' '+other+' - - 0 1')&&g.in_check()) out.push((other==='w'?'White':'Black')+' is in check but it is '+(turn==='w'?'White':'Black')+'’s move: check whose move it is.');
    }
    return out.length?out:null;
  }
  /* castling rights the placement allows (king and rook on their home squares) */
  function castleAllowed(sq){ return {K:sq[60]==='K'&&sq[63]==='R',Q:sq[60]==='K'&&sq[56]==='R',k:sq[4]==='k'&&sq[7]==='r',q:sq[4]==='k'&&sq[0]==='r'} }

  function mount(root,site){
    site=site||{};
    const S={sq:core().squares(START).map(()=>''),turn:'w',turnWhy:'',bottom:'w',orientSure:true,castle:{K:false,Q:false,k:false,q:false},
      unsure:new Set(),tool:null,pic:null,reading:false,gen:0,lgen:0,read:false,lines:null,linesFor:''};
    const q=id=>root.querySelector('[data-s="'+id+'"]');
    root.innerHTML=`<div class="grid tv ps">
  <div class="ps-left">
    <div class="card ps-drop" data-s="drop" tabindex="-1">
      <p class="ps-droptitle"><b>Paste a screenshot of a board</b> (<kbd class="ps-k">Ctrl</kbd>+<kbd class="ps-k">V</kbd>, on a Mac <kbd class="ps-k">⌘</kbd>+<kbd class="ps-k">V</kbd>) or drop a picture here.</p>
      <p class="ps-droptouch"><b>Choose a screenshot or photo of a board.</b></p>
      <div class="ps-row"><button type="button" class="btn primary" data-s="choose">Choose a picture</button>
        <input type="file" accept="image/*" data-s="file" hidden aria-label="Choose a picture of a chess board"></div>
      <p class="note ps-private">Read on this device: the picture is never uploaded.</p>
    </div>
    <div class="card ps-pic" data-s="piccard" hidden><span class="label">Your picture</span>
      <div class="ps-picbox" data-s="picbox"><img alt="The picture you gave" data-s="img"><div class="ps-found" data-s="found" hidden></div></div>
      <p class="note" data-s="picnote"></p>
    </div>
  </div>
  <div class="panel">
    <div class="boardwrap" data-s="wrap">
      <div class="board ps-board" data-s="board" role="group" aria-label="The position read from your picture"></div>
      <div class="ps-palette" data-s="palette" role="toolbar" aria-label="Pieces: pick one, then tap squares to put it there">
        ${PALETTE.map(p=>`<button type="button" class="ps-pt" data-p="${p}" aria-pressed="false" aria-label="Put a ${pieceWords(p)}" title="Put a ${pieceWords(p)}"><span class="pc ${isWhite(p)?'w':'b'}${p.toUpperCase()}"></span></button>`).join('')}
        <button type="button" class="ps-pt ps-erase" data-p="x" aria-pressed="false" aria-label="Empty a square" title="Empty a square">✕</button>
      </div>
      <div class="boardtools ps-tools" data-s="tools">
        <button type="button" class="btn sm" data-s="around" title="Use this when the pawns couldn't tell: the board looks the same, but a1 moves to the other corner">Black was at the bottom</button>
        <button type="button" class="btn sm" data-s="start">Starting position</button>
        <button type="button" class="btn sm" data-s="clear">Clear board</button>
      </div>
    </div>
    <div class="side">
      <div class="status" data-s="status" aria-live="polite"><strong>No picture yet.</strong> Paste, drop or choose a screenshot of a board, or set up a position with the pieces under the board.</div>
      <div class="card ps-set">
        <div class="ps-turn" role="group" aria-label="Whose move">
          <button type="button" class="btn sm" data-s="tw" aria-pressed="true">White to move</button><button type="button" class="btn sm" data-s="tb" aria-pressed="false">Black to move</button>
        </div>
        <p class="note ps-why" data-s="why"></p>
        <div class="ps-castle" data-s="castle"><span class="label">Castling</span>
          ${[['K','White O-O'],['Q','White O-O-O'],['k','Black O-O'],['q','Black O-O-O']].map(([k,l])=>`<label><input type="checkbox" data-c="${k}"> ${l}</label>`).join('')}
        </div>
        <label class="ps-fenrow"><span class="label">FEN</span>
          <input type="text" data-s="fen" spellcheck="false" autocapitalize="off" autocorrect="off" autocomplete="off" aria-label="FEN of the position (type or paste one to set the board)"></label>
        <p class="note err" data-s="err" hidden></p>
      </div>
      <div class="card ps-go">
        <div class="ps-row">
          <a class="btn primary" data-s="lichess" target="_blank" rel="noopener">Analyze on Lichess ↗</a>
          <button type="button" class="btn" data-s="copy">Copy FEN</button>
        </div>
        <div class="ps-row">
          <button type="button" class="btn sm" data-s="lines"${site.engine?'':' hidden'}>Best lines here</button>
          <button type="button" class="btn sm" data-s="play"${site.play?'':' hidden'}>Play it out vs the engine</button>
          <a class="btn sm" data-s="editor" target="_blank" rel="noopener">Lichess board editor ↗</a>
          <a class="btn sm" data-s="chesscom" target="_blank" rel="noopener">Chess.com ↗</a>
        </div>
        <div class="ps-lines" data-s="linesbox" aria-live="polite" hidden></div>
      </div>
    </div>
  </div>
</div>`;
    if(window.TV&&TV.pin) TV.pin(root.querySelector('.panel'),q('wrap'));
    const boardEl=q('board');

    /* ---------- drawing ---------- */
    const view={get:n=>{ const p=S.sq[sqIndex(n)]; return p?{type:p.toLowerCase(),color:isWhite(p)?'w':'b'}:null },turn:()=>S.turn,moves:()=>[]};
    const fen=()=>core().placementOf(S.sq)+' '+S.turn+' '+(['K','Q','k','q'].filter(k=>S.castle[k]).join('')||'-')+' - 0 1';
    function urls(){ const f=fen(), col=S.bottom==='b'?'black':'white';
      return {lichess:'https://lichess.org/analysis/standard/'+f.replace(/ /g,'_')+'?color='+col,
        editor:'https://lichess.org/editor/'+f.replace(/ /g,'_')+'?color='+col,
        chesscom:'https://www.chess.com/analysis?fen='+encodeURIComponent(f)+'&flip='+(S.bottom==='b')} }
    function draw(){
      Board.draw(boardEl,view,{orient:S.bottom});
      for(const d of boardEl.querySelectorAll('.sq')){ const i=sqIndex(d.dataset.sq), p=S.sq[i];
        d.classList.toggle('ps-unsure',S.unsure.has(i));
        d.setAttribute('aria-label',d.dataset.sq+' '+pieceWords(p)+(S.unsure.has(i)?', uncertain: check it':'')) }
      const allow=castleAllowed(S.sq);
      for(const k of ['K','Q','k','q']){ if(!allow[k]) S.castle[k]=false; const c=root.querySelector(`[data-c="${k}"]`); c.disabled=!allow[k]; c.checked=!!S.castle[k] }
      q('tw').setAttribute('aria-pressed',String(S.turn==='w')); q('tb').setAttribute('aria-pressed',String(S.turn==='b'));
      q('tw').classList.toggle('primary',S.turn==='w'); q('tb').classList.toggle('primary',S.turn==='b');
      q('why').textContent=S.turnWhy;
      const f=fen(); if(document.activeElement!==q('fen')) q('fen').value=f;
      const bad=problems(S.sq,S.turn), err=q('err');
      err.hidden=!bad; err.textContent=bad?bad.join(' ')+' Fix it on the board or in the FEN.':'';
      const u=urls();
      for(const k of ['lichess','editor','chesscom']){ const a=q(k);
        if(bad&&k!=='editor'){ a.removeAttribute('href'); a.setAttribute('aria-disabled','true'); a.classList.add('off') }
        else { a.href=u[k]; a.removeAttribute('aria-disabled'); a.classList.remove('off') } }
      q('lines').disabled=!!bad; q('play').disabled=!!bad;
      q('around').textContent=S.bottom==='w'?'Black was at the bottom':'White was at the bottom';
      q('around').classList.toggle('ps-ask',!S.orientSure);
      if(S.linesFor&&S.linesFor!==f){ S.lines=null; S.linesFor=''; q('linesbox').hidden=true; q('linesbox').innerHTML='' }
      for(const b of q('palette').querySelectorAll('.ps-pt')) b.setAttribute('aria-pressed',String(b.dataset.p===S.tool));
      boardEl.classList.toggle('ps-tool',!!S.tool);
    }
    function status(html){ q('status').innerHTML=html }

    /* ---------- editing ---------- */
    function setSquare(n,p){ const i=sqIndex(n); S.sq[i]=p||''; S.unsure.delete(i); draw() }
    boardEl.addEventListener('click',e=>{
      const d=e.target.closest&&e.target.closest('.sq'); if(!d) return;
      if(!S.tool){ const p=S.sq[sqIndex(d.dataset.sq)];
        if(S.unsure.has(sqIndex(d.dataset.sq))){ S.unsure.delete(sqIndex(d.dataset.sq)); draw(); Board.say&&Board.say(d.dataset.sq+' marked as checked') }
        else status('<strong>Pick a piece under the board</strong> (or ✕ to empty a square), then tap the squares to change. '+esc(d.dataset.sq)+' has '+(p?'a '+pieceWords(p):'nothing')+'.');
        return }
      const cur=S.sq[sqIndex(d.dataset.sq)], put=S.tool==='x'?'':(cur===S.tool?'':S.tool);   /* the same piece again empties the square, as Lichess's editor */
      setSquare(d.dataset.sq,put); Board.say&&Board.say(d.dataset.sq+': '+pieceWords(put));
    });
    q('palette').addEventListener('click',e=>{ const b=e.target.closest('.ps-pt'); if(!b) return; S.tool=S.tool===b.dataset.p?null:b.dataset.p; draw() });
    q('tw').onclick=()=>{ S.turn='w'; S.turnWhy=''; draw() };
    q('tb').onclick=()=>{ S.turn='b'; S.turnWhy=''; draw() };
    q('castle').addEventListener('change',e=>{ const k=e.target.dataset.c; if(k){ S.castle[k]=e.target.checked; draw() } });
    function turnAround(){ S.sq=S.sq.slice().reverse(); S.unsure=new Set([...S.unsure].map(i=>63-i)); S.bottom=S.bottom==='w'?'b':'w'; S.orientSure=true;
      S.castle=Object.assign({},S.castle,inferred()); draw();
      status(`<strong>Turned round: ${S.bottom==='w'?'White':'Black'} at the bottom.</strong> The board looks the same; a1 is now in the ${S.bottom==='w'?'bottom left':'top right'} corner.`) }
    q('around').onclick=turnAround;
    q('start').onclick=()=>{ S.sq=core().squares(START); S.bottom='w'; S.turn='w'; S.turnWhy=''; S.unsure.clear(); S.orientSure=true; S.castle={K:true,Q:true,k:true,q:true}; draw() };
    q('clear').onclick=()=>{ S.sq=S.sq.map(()=>''); S.unsure.clear(); S.castle={K:false,Q:false,k:false,q:false}; S.tool=S.tool||'K'; draw();
      status('<strong>Empty board.</strong> Pick a piece under the board, then tap the squares.') };
    const inferred=()=>{ const c=core().inferCastling(core().placementOf(S.sq)); return {K:c.includes('K'),Q:c.includes('Q'),k:c.includes('k'),q:c.includes('q')} };
    function setFen(text){
      const t=String(text||'').trim().split(/\s+/), sq=core().squares(t[0]||'');
      if(!sq||sq.some(p=>p&&!/^[KQRBNPkqrbnp]$/.test(p))){ const err=q('err'); err.hidden=false; err.textContent='That isn’t a FEN: it should start like rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR.'; return false }
      S.sq=sq; S.turn=t[1]==='b'?'b':'w'; S.turnWhy=''; S.unsure.clear(); S.orientSure=true; S.bottom='w';
      const c=t[2]&&/^(-|[KQkq]+)$/.test(t[2])?t[2]:core().inferCastling(t[0]); S.castle={K:c.includes('K'),Q:c.includes('Q'),k:c.includes('k'),q:c.includes('q')};
      draw(); return true }
    q('fen').addEventListener('change',e=>setFen(e.target.value));
    q('fen').addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); setFen(e.target.value); e.target.blur() } });

    /* ---------- going on from here ---------- */
    q('copy').onclick=async()=>{ const f=fen(), b=q('copy');
      try{ await navigator.clipboard.writeText(f); b.textContent='Copied' }
      catch(e){ const i=q('fen'); i.value=f; i.focus(); i.select(); try{ document.execCommand('copy'); b.textContent='Copied' }catch(x){ b.textContent='Select and copy' } }
      setTimeout(()=>{ b.textContent='Copy FEN' },1600) };
    q('play').onclick=()=>{ if(site.play&&!problems(S.sq,S.turn)) site.play(fen(),S.turn,S.linesFor===fen()&&S.lines?S.lines[0]:null) };
    for(const k of ['lichess','chesscom']) q(k).addEventListener('click',e=>{ if(q(k).getAttribute('aria-disabled')==='true') e.preventDefault() });
    q('lines').onclick=async()=>{
      if(!site.engine||problems(S.sq,S.turn)) return;
      const f=fen(), box=q('linesbox'), my=++S.lgen; box.hidden=false; box.innerHTML='<p class="note">The engine is thinking…</p>';
      let res=null; try{ res=await site.engine.analyse(f,18,3,15000) }catch(e){}
      if(my!==S.lgen||fen()!==f) return;
      if(!res||!res.length){ box.innerHTML='<p class="note">'+(new Chess(f).game_over()?'No moves: the game is over in this position.':'The engine didn’t answer. Try again, or use Lichess.')+'</p>'; return }
      S.lines=res; S.linesFor=f;
      box.innerHTML='<span class="label">Best lines (depth 18, + favours White)</span>'+res.map(l=>{
        const g=new Chess(f), sans=[]; for(const u of (l.pv&&l.pv.length?l.pv:[l.uci]).slice(0,10)){ const m=g.move({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]}); if(!m) break; sans.push(m.san) }
        const t=f.split(' '), num=+t[5]||1, w=t[1]==='w', words=sans.map((s,i)=>{ const ply=i+(w?0:1), n=num+Math.floor(ply/2); return (ply%2===0?n+'. ':(i===0?n+'… ':''))+s }).join(' ');
        const sign=S.turn==='w'?1:-1, ev=l.mate!=null?'#'+(l.mate*sign>0?'':'-')+Math.abs(l.mate):((l.cp*sign>0?'+':'')+(l.cp*sign).toFixed(2));
        return `<p class="ps-line"><b class="mono">${esc(ev)}</b> ${esc(words)}</p>` }).join('');
    };

    /* ---------- reading a picture ---------- */
    function loadReader(){
      if(reader) return Promise.resolve(reader);
      if(!readerP) readerP=fetch(typeof site.weights==='function'?site.weights():site.weights)
        .then(r=>{ if(!r.ok) throw new Error('HTTP '+r.status); return r.arrayBuffer() })
        .then(b=>(reader=core().reader(b)))
        .catch(e=>{ readerP=null; throw e });
      return readerP;
    }
    function showPicture(file,pic,corners){
      const img=q('img'); if(S.pic&&S.pic.url) URL.revokeObjectURL(S.pic.url);
      const url=URL.createObjectURL(file); S.pic={url}; img.src=url; q('piccard').hidden=false;
      const box=q('found');
      if(corners&&pic){ const k=1/pic.scale, W=pic.width, H=pic.height;
        box.style.left=(corners.x0*k/W*100)+'%'; box.style.top=(corners.y0*k/H*100)+'%';
        box.style.width=((corners.x1-corners.x0)*k/W*100)+'%'; box.style.height=((corners.y1-corners.y0)*k/H*100)+'%'; box.hidden=false }
      else box.hidden=true;
    }
    async function read(file){
      if(!file||!/^image\//.test(file.type||'image/')){ status('<strong>That isn’t a picture.</strong> Paste or choose a screenshot (PNG or JPEG).'); return null }
      const my=++S.gen; S.reading=true; root.classList.add('ps-reading');
      status('<strong>Reading the board…</strong> on this device; the first picture also loads the reader (1.3 MB).');
      try{
        const R=await loadReader(), pic=await core().grayOf(file), scan=await R.read(pic.gray);
        if(my!==S.gen) return null;
        showPicture(file,pic,scan&&scan.corners);
        if(!scan){ q('picnote').textContent='';
          status('<strong>No chess board found in that picture.</strong> Try a screenshot that shows the whole board, the board filling most of it, or set the position up by hand with the pieces under the board.'); return null }
        let sq=core().squares(scan.placement), conf=core().confidenceGrid(scan.confidences);
        const res=core().resolveOrientation(scan.placement), flip=res.orientation==='black';
        let tint=core().tintedSquares(pic.rgba,pic.gray.width,pic.gray.height,scan.corners);
        let tinted=tint?tint.tinted.slice():[];
        if(flip){ sq=sq.reverse(); conf=conf.reverse(); tinted=tinted.map(i=>63-i) }
        S.sq=sq; S.bottom=flip?'b':'w'; S.orientSure=pawnsTell(sq); S.tool=null; S.read=true; root.querySelector('.ps').classList.add('ps-has');
        S.unsure=new Set(conf.map((c,i)=>c<FLOOR?i:-1).filter(i=>i>=0));
        S.castle=inferred();
        const movers=tinted.filter(i=>S.sq[i]);
        if(tinted.length===2&&movers.length===1){ const p=S.sq[movers[0]], mover=isWhite(p)?'w':'b', from=tinted.find(i=>i!==movers[0]);
          S.turn=mover==='w'?'b':'w'; S.turnWhy=`From the last move in your picture (${pieceWords(p).replace(/^\w/,c=>c.toUpperCase())} ${sqName(from)}–${sqName(movers[0])}).` }
        else { S.turn='w'; S.turnWhy='A guess: your picture doesn’t show whose move it is.' }
        draw();
        q('picnote').textContent='The outline shows where the board was found.';
        const n=S.unsure.size, sure=scan.reliable&&!n;
        const side=S.bottom==='w'?'White':'Black';
        status((sure?'<strong>Read.</strong> Check it against your picture, then whose move it is.'
            :n?`<strong>Read, but ${n===1?'1 square is':n+' squares are'} uncertain</strong> (outlined): check ${n===1?'it':'them'} against your picture. Pick a piece under the board to change a square; tapping an outlined square marks it checked.`
            :'<strong>Read, but not with certainty.</strong> Check the whole board against your picture.')
          +(S.orientSure?'':` <br><strong>Which side was at the bottom?</strong> The pawns can’t tell, so this reads it with ${side} at the bottom. If the a1 corner in your picture is elsewhere, use “${S.bottom==='w'?'Black':'White'} was at the bottom”.`));
        return {fen:fen(),reliable:sure};
      }catch(e){
        if(my!==S.gen) return null;
        status('<strong>Couldn’t read that picture.</strong> '+(readerP===null&&!reader?'The board reader didn’t load: are you offline? ':'')+esc(e&&e.message||''));
        return null;
      }finally{ if(my===S.gen){ S.reading=false; root.classList.remove('ps-reading') } }
    }
    const fileIn=q('file');
    q('choose').onclick=()=>fileIn.click();
    fileIn.addEventListener('change',()=>{ const f=fileIn.files&&fileIn.files[0]; if(f) read(f); fileIn.value='' });
    const active=()=>site.active?site.active():!!root.offsetParent;
    const fromList=items=>{ for(const it of items||[]){ const f=it.kind==='file'?it.getAsFile():it; if(f&&/^image\//.test(f.type)) return f } return null };
    document.addEventListener('paste',e=>{
      if(!active()) return;
      const t=e.target; if(t&&t.closest&&t.closest('input,textarea,[contenteditable="true"]')&&t!==q('fen')) return;
      const f=fromList(e.clipboardData&&e.clipboardData.items);
      if(f){ e.preventDefault(); read(f); return }
      if(t!==q('fen')){ const txt=e.clipboardData&&e.clipboardData.getData('text'); if(txt&&/^\s*[1-8KQRBNPkqrbnp]+(\/[1-8KQRBNPkqrbnp]+){7}/.test(txt)){ e.preventDefault(); setFen(txt) } }
    });
    root.addEventListener('dragover',e=>{ if(e.dataTransfer&&[...e.dataTransfer.types].includes('Files')){ e.preventDefault(); root.classList.add('ps-over') } });
    root.addEventListener('dragleave',e=>{ if(e.target===root||!root.contains(e.relatedTarget)) root.classList.remove('ps-over') });
    root.addEventListener('drop',e=>{ root.classList.remove('ps-over'); const f=e.dataTransfer&&(fromList(e.dataTransfer.files)); if(f){ e.preventDefault(); read(f) } });

    draw();
    return {read,setFen,turnAround,fen,urls,setSquare,setTurn:t=>{ S.turn=t==='b'?'b':'w'; S.turnWhy=''; draw() },get state(){ return S },problems:()=>problems(S.sq,S.turn)};
  }
  return {mount,problems,pawnsTell};
})();
