/* Shared (Chess Lab and Think Ahead). Home: chess-lab-open/site/shared/ (MIT); the private kit pulls a pinned copy.
   One keymap for the whole site. Each tab registers what the standard keys do there; one listener dispatches.

     ← →   step through the moves (every notation list)      Home / End   first / last position
     ↓ ↑   where side lines branch: pick which line → follows (VarLine.nav)
     B     take back                                         R            reset / retry
     H     hint (first press: the piece, second: the move)    F            flip the board
     N     next (line, puzzle, drill, game)                   E            end the line here
     P     peek (blindfold)                                   ?            this list of keys
     M     the page's main view (the board under the tab bar; also: tap the tab you are on)

   Keys.on(view, {key: [label, fn]}, note?)   key = 'ArrowLeft', 'ArrowRight', 'Home', 'End', or a lower-case letter.
     fn(e) returning false means "not now" (the key does nothing and the browser keeps it).
   Keys.view = () => the current view's name (default: document.body.dataset.view).
   Keys never fire while typing in a field, and never with Ctrl / Cmd / Alt (browser shortcuts stay the browser's).
   An arrow key a page uses never scrolls the page; after a drop-down changes, focus leaves it, so the arrows are the
   board's again (a focused drop-down would take them). */
window.Keys=(()=>{
  const MAPS={}, NOTES={};
  const ORDER=['ArrowLeft','ArrowRight','ArrowDown','ArrowUp','Home','End','b','r','h','f','n','e','p'];
  const NAME={ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓',Home:'Home',End:'End'};
  const typing=e=>{ const t=e.target; return !!t&&t.nodeType===1&&(/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName||'')||!!t.isContentEditable) };
  const api={view:()=>document.body&&document.body.dataset.view,
    on(view,map,note){ MAPS[view]=Object.assign(MAPS[view]||{},map); if(note) NOTES[view]=note },
    off(view){ delete MAPS[view] },
    map:view=>MAPS[view]||{},
    overlay, close};
  function close(){ const o=document.getElementById('keys-overlay'); if(o) o.remove() }
  function overlay(){
    if(document.getElementById('keys-overlay')){ close(); return }
    const v=api.view(), m=MAPS[v]||{};
    const rows=[...ORDER.filter(k=>m[k]),...Object.keys(m).filter(k=>!ORDER.includes(k))].map(k=>`<tr><td><kbd>${NAME[k]||k.toUpperCase()}</kbd></td><td>${String(m[k][0]).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))}</td></tr>`).join('');
    const d=document.createElement('div'); d.id='keys-overlay'; d.className='keysmodal'; d.setAttribute('role','dialog'); d.setAttribute('aria-modal','true'); d.setAttribute('aria-label','Keyboard shortcuts');
    d.innerHTML=`<div class="card"><h2>Keys on this page</h2>${rows?`<table class="keystable">${rows}</table>`:'<p class="note">No board keys on this page.</p>'}${NOTES[v]?`<p class="note">${NOTES[v]}</p>`:''}<p class="note"><kbd>M</kbd> brings back the main view (the board under the tab bar); tapping the tab you are on does the same. <kbd>?</kbd> shows or hides this list. Keys don't work while you type in a box.</p><div class="btns"><button type="button" class="btn sm" id="keys-close">Close</button></div></div>`;
    d.addEventListener('click',e=>{ if(e.target===d||e.target.id==='keys-close') close() });
    document.body.appendChild(d); d.querySelector('#keys-close').focus();
  }
  addEventListener('keydown',e=>{   /* on window: every key press reaches it */
    if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||e.isComposing||typing(e)) return;
    if(e.key==='Escape'&&document.getElementById('keys-overlay')){ close(); return }
    if(e.key==='?'){ e.preventDefault(); overlay(); return }
    if((e.key==='m'||e.key==='M')&&!(MAPS[api.view()]||{}).m&&window.Nav&&Nav.snap){ e.preventDefault(); Nav.snap(); return }   /* M: the page's main view (13 Nov 2026) */
    if(document.getElementById('keys-overlay')) return;
    const k=e.key&&e.key.length===1?e.key.toLowerCase():e.key;
    const a=(MAPS[api.view()]||{})[k]; if(!a) return;
    if(e.repeat&&k.length===1){ e.preventDefault(); return }   /* a held letter key acts once (27 Nov 2026, roadmap #274: a held H used both hint stages, a held N skipped puzzles); held arrows still step */
    if(a[1](e)!==false) e.preventDefault();
  });
  addEventListener('change',e=>{ const t=e.target;   /* a drop-down keeps focus after a pick and would take the arrow keys */
    if(t&&t.tagName==='SELECT'&&!t.multiple){ const m=MAPS[api.view()]||{}; if(m.ArrowLeft||m.ArrowRight||m.ArrowUp||m.ArrowDown) setTimeout(()=>{ if(document.activeElement===t) t.blur() },0) } },true);
  return api;
})();

/* Dialogs (4 Dec 2026, roadmap CLR-293), for every page of every site that loads this file: while a dialog is open
   (a .modal that isn't hidden, the keys list, any [aria-modal="true"]), Tab and Shift+Tab stay inside it, the focus goes
   into it when it opens (its own choice if it already moved it there, else the first field or button), and goes back to
   where it was when it closes. Escape closes one that has a Close or Cancel button (by pressing that button, so the page
   does its own tidying); one without (the app's sheets) waits for its own buttons. */
window.Dialogs=(()=>{
  const SEL='.modal:not([hidden]), #keys-overlay, [aria-modal="true"]:not([hidden])';
  const FOC='a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), summary';
  const shown=e=>!!e&&e.isConnected&&!e.hidden&&!e.closest('[hidden]')&&(!e.getClientRects||e.getClientRects().length>0||typeof navigator!=='undefined'&&/jsdom/.test(navigator.userAgent));
  const open=()=>[...document.querySelectorAll(SEL)].filter(shown);
  const top=()=>{ const l=open(); return l[l.length-1]||null };
  const focusables=d=>[...d.querySelectorAll(FOC)].filter(x=>shown(x)&&x.tabIndex>=0);
  let back=null, was=new Set();
  addEventListener('focusin',e=>{ const t=e.target; if(t&&t.nodeType===1&&!t.closest(SEL)) back=t },true);
  function check(){
    if(typeof document==='undefined'||!document||!document.body) return;   // the page is gone (a closed window)
    const now=new Set(open());
    for(const d of now) if(!was.has(d)&&!d.contains(document.activeElement)){
      const f=d.querySelector('[autofocus]')||focusables(d).find(x=>/^(INPUT|TEXTAREA|SELECT)$/.test(x.tagName))||focusables(d)[0];
      if(f) f.focus(); else { if(!d.hasAttribute('tabindex')) d.tabIndex=-1; d.focus() } }
    const closed=[...was].some(d=>!now.has(d));
    was=now;
    if(closed&&!now.size){ const a=document.activeElement; if((!a||a===document.body||!a.isConnected||!shown(a))&&back&&back.isConnected&&shown(back)) back.focus({preventScroll:true}) }
  }
  let q=false; const later=()=>{ if(q) return; q=true; Promise.resolve().then(()=>{ q=false; check() }) };
  const start=()=>new MutationObserver(later).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
  if(document.body) start(); else document.addEventListener('DOMContentLoaded',start);
  addEventListener('keydown',e=>{
    const d=top(); if(!d) return;
    if(e.key==='Tab'){ const l=focusables(d); if(!l.length){ e.preventDefault(); return }
      /* every Tab is moved here, not only at the ends: Safari's Tab skips buttons unless a setting is on, so it would step
         from the last field straight out of the dialog */
      const i=l.indexOf(document.activeElement), n=l.length; e.preventDefault();
      l[i<0?(e.shiftKey?n-1:0):(i+(e.shiftKey?n-1:1))%n].focus(); return }
    if(e.key==='Escape'&&!e.defaultPrevented){ const c=d.querySelector('[aria-label="Close"], [id$="cancel"], [id$="close"], [data-close]'); if(c&&shown(c)){ e.preventDefault(); c.click() } }
  });
  return {open,top,check};
})();
