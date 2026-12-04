/* Accessibility (roadmap #293): a board you can play with the keyboard and a screen reader. */
'use strict';

module.exports=async H=>{
  const {makePage,sleep,assert,section}=H;

  section('t172: the board is one Tab stop, the arrows move between squares, Enter picks up and puts down, moves are said');
  {
    const {w}=await makePage(); await sleep(150);
    w.location.hash='#tactics'; await w.TacticsTab.ensure(); await sleep(40);
    const z=w.TacticsTab.lib.find(p=>p.moves.length>=4); w.TacticsTab.load(z); await sleep(700);
    const S=w.TacticsTab.state, bd=w.document.getElementById('t-board'), doc=w.document;
    const cells=()=>[...bd.querySelectorAll('.sq')];
    const stops=()=>cells().filter(c=>c.tabIndex===0);
    assert(cells().length===64&&cells().every(c=>c.hasAttribute('tabindex'))&&stops().length===1,'64 squares, exactly one of them in the Tab order');
    assert(bd.getAttribute('role')==='group'&&/Arrow keys/.test(bd.getAttribute('aria-label')),'the board is a group whose name says how to play it');
    const key=(k,t)=>{ const e=new w.KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}); (t||doc.activeElement).dispatchEvent(e); return e };
    stops()[0].focus();
    const go=sq=>{ for(let n=0;n<20;n++){ const a=doc.activeElement, cs=cells(), i=cs.indexOf(a), j=cs.findIndex(c=>c.dataset.sq===sq); if(i===j) return true;
      const dr=(j/8|0)-(i/8|0), dc=j%8-i%8; key(dr<0?'ArrowUp':dr>0?'ArrowDown':dc<0?'ArrowLeft':'ArrowRight') } return false };
    const live=()=>(doc.getElementById('board-live')||{}).textContent||'';
    const exp=z.moves[S.step], from=exp.slice(0,2), to=exp.slice(2,4), step=S.step;
    const kept=bd.querySelector(`.sq[data-sq="${from}"]`);
    const ev=(()=>{ const a=doc.activeElement; const e=new w.KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true,cancelable:true}); let reached=false; const f=()=>{ reached=true }; w.addEventListener('keydown',f); a.dispatchEvent(e); w.removeEventListener('keydown',f); return {e,reached} })();
    assert(ev.e.defaultPrevented&&!ev.reached,'an arrow key on the board stays on the board (the page\'s ← → don\'t also step)');
    assert(go(from)&&doc.activeElement.dataset.sq===from&&stops().length===1&&stops()[0]===doc.activeElement,'the arrows walk to the piece, and the Tab stop follows');
    key('Enter'); await sleep(90);
    assert(bd.querySelector('.sq.sel')&&bd.querySelector('.sq.sel').dataset.sq===from&&/picked up/.test(live())&&live().includes(to),'Enter picks the piece up, and its squares are said ('+live()+')');
    assert(/picked up/.test(doc.activeElement.getAttribute('aria-label'))&&bd.querySelector(`.sq[data-sq="${to}"]`).getAttribute('aria-label').match(/move here|capture here/),'the squares\' names say which piece is up and where it can go');
    assert(go(to),'… then walk to the square');
    key(' '); await sleep(900);
    assert(S.step>step||S.solved,'Space puts it down: the right move is played');
    assert(kept.isConnected&&bd.contains(doc.activeElement)&&doc.activeElement.classList.contains('sq'),'the squares are kept, so the focus stays on the board after the move and the reply');
    assert(/Correct/.test(live())||/White:|Black:/.test(live()),'the move and the reply are said ('+live()+')');
    const at=doc.activeElement.dataset.sq; key('f'); await sleep(30);
    assert(doc.activeElement.dataset.sq===at&&bd.contains(doc.activeElement),'F (flip) still works from the board, and the focus stays on the same square');
    /* Escape puts the piece back */
    const mine=cells().find(c=>c.classList.contains('mine')); mine.focus(); key('Enter'); await sleep(10);
    const esc=key('Escape');
    assert(esc.defaultPrevented&&!bd.querySelector('.sq.sel'),'Escape puts the piece back');
    /* a screen reader's activation is a click with no pointer press first */
    mine.dispatchEvent(new w.MouseEvent('click',{bubbles:true,detail:0}));
    assert(bd.querySelector('.sq.sel')&&bd.querySelector('.sq.sel')===mine,'VoiceOver\'s VO-Space (a click without a press) picks the piece up');
    assert(w.Board.speak({san:'Nxf3+',piece:'n',captured:'p',to:'f3',color:'w'})==='White: knight takes f3, check'&&w.Board.speak({san:'O-O-O#',color:'b',piece:'k',to:'c8'})==='Black: castles long, checkmate'&&w.Board.speak({san:'e8=Q',piece:'p',to:'e8',promotion:'q',color:'w'})==='White: pawn to e8, promotes to queen','moves are said in words');
    /* a board that only shows a game is not in the Tab order */
    const gv=doc.getElementById('td-board');
    assert(gv&&![...gv.querySelectorAll('.sq')].some(c=>c.hasAttribute('tabindex')),'a board that takes no moves (Today\'s preview) adds no Tab stops');
  }
};
