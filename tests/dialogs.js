/* Accessibility (roadmap CLR-293): dialogs are named, keep Tab inside, close on Escape and give the focus back. */
'use strict';

module.exports=async H=>{
  const {makePage,sleep,assert,section}=H;

  section('t173: dialogs: named, Tab stays inside, Escape closes, the focus goes back');
  {
    const {w}=await makePage(); await sleep(150);
    const d=w.document, key=(k,o={})=>{ const e=new w.KeyboardEvent('keydown',Object.assign({key:k,bubbles:true,cancelable:true},o)); (d.activeElement||d.body).dispatchEvent(e); return e };
    const modals=[...d.querySelectorAll('.modal')];
    assert(modals.length>=5&&modals.every(m=>m.getAttribute('role')==='dialog'&&m.getAttribute('aria-modal')==='true'&&(m.getAttribute('aria-labelledby')&&d.getElementById(m.getAttribute('aria-labelledby'))||m.getAttribute('aria-label'))),'every dialog on the page is a named, modal dialog ('+modals.filter(m=>m.getAttribute('role')!=='dialog').map(m=>m.id).join(' ')+')');
    /* Guess the move's Add dialog: opened from its button, Escape closes it and the focus goes back to the button */
    w.location.hash='#guess'; await sleep(400);
    d.querySelector('#g-src input[value="own"]').click(); await sleep(60);
    const add=d.getElementById('g-add'); assert(!add.closest('[hidden]'),'(the Add button shows for your own games)'); add.focus(); add.click(); await sleep(30);
    const m=d.getElementById('g-addmodal');
    assert(!m.hidden&&m.contains(d.activeElement),'opening a dialog puts the focus inside it');
    const inside=[...m.querySelectorAll('button:not([disabled]),textarea,select,input:not([type="hidden"])')].filter(x=>x.tabIndex>=0);
    inside[inside.length-1].focus(); const t1=key('Tab');
    assert(t1.defaultPrevented&&d.activeElement===inside[0],'Tab from the last control goes round to the first ('+(d.activeElement&&d.activeElement.id)+')');
    const t2=key('Tab',{shiftKey:true});
    assert(t2.defaultPrevented&&d.activeElement===inside[inside.length-1],'Shift+Tab from the first goes to the last');
    key('Escape'); await sleep(30);
    assert(m.hidden,'Escape closes Guess the move\'s Add dialog (it had no Escape)');
    assert(d.activeElement===add,'… and the focus goes back to the Add button ('+(d.activeElement&&(d.activeElement.id||d.activeElement.tagName))+')');
    /* the keys list (?) is a modal dialog too */
    d.body.dispatchEvent(new w.KeyboardEvent('keydown',{key:'?',bubbles:true,cancelable:true})); await sleep(20);
    const ko=d.getElementById('keys-overlay');
    assert(ko&&ko.getAttribute('aria-modal')==='true'&&ko.contains(d.activeElement),'the keys list is a modal dialog with the focus inside');
    key('Escape'); await sleep(20);
    assert(!d.getElementById('keys-overlay'),'Escape closes the keys list');
    /* a dialog without a Close or Cancel button (the app's sheets) isn't closed by Escape */
    const s=d.createElement('div'); s.className='modal'; s.setAttribute('role','dialog'); s.setAttribute('aria-modal','true'); s.setAttribute('aria-label','Sheet'); s.innerHTML='<div class="card"><button data-a="ok">OK</button></div>';
    d.body.appendChild(s); await sleep(20); key('Escape'); await sleep(20);
    assert(s.isConnected&&!s.hidden&&s.contains(d.activeElement),'a sheet with no Close button waits for its own buttons, with the focus on them'); s.remove();
  }
};
