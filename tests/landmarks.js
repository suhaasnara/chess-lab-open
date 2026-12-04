/* Accessibility 5 (roadmap CLR-293): list dots not colour only, a page heading on Today, a skip link. */
'use strict';

module.exports=async H=>{
  const {makePage,sleep,assert,section}=H;

  section('t176: list dots say their state, Today has a heading, a skip link past the header');
  {
    const fs=require('fs'), path=require('path');
    const {w}=await makePage(); await sleep(150);
    const d=w.document;
    const html=w.TV.dots([['good','Puzzle'],['bad','Find the move'],['warn','Play it out'],['','Both steps']]);
    const box=d.createElement('div'); box.innerHTML=html;
    const dots=[...box.querySelectorAll('.dot')], words=[...box.querySelectorAll('.vh')].map(x=>x.textContent);
    assert(dots.length===4&&dots.every(x=>x.getAttribute('aria-hidden')==='true'),'the dots themselves are hidden from screen readers');
    assert(words.join('|')==='Puzzle: done|Find the move: missed|Play it out: partly done|Both steps: not done yet','each dot\'s state in words ('+words.join('|')+')');
    const css=fs.readFileSync(path.join(__dirname,'../site/shared/trainview.css'),'utf8');
    assert(/\.tv \.dot\.good::before\{content:"\\2713"\}\.tv \.dot\.bad::before\{content:"\\2717"\}\.tv \.dot\.warn::before\{content:"!"\}/.test(css),'on screen too: ✓ done, ✗ missed, ! partly, an empty ring not yet (not colour alone)');
    w.location.hash='#today'; await sleep(200);
    const h=d.getElementById('view-title');
    assert(h&&!h.hidden&&h.textContent==='Think Ahead: Today','Today has a page heading (the hero, which has its own h1, hides for returning visitors and in the app)');
    const st=fs.readFileSync(path.join(__dirname,'../site/style.css'),'utf8');
    assert(st.includes('html:not(.in-app) body:not(.welcomed)[data-view=today] #view-title{display:none}'),'while the hero shows, its h1 is the only one');
    const skip=d.body.firstElementChild, main=d.getElementById('main');
    assert(skip&&skip.id==='skip'&&skip.tagName==='A'&&main&&main.tagName==='MAIN'&&main.getAttribute('tabindex')==='-1','the first thing on the page is a Skip to content link, to <main>');
    const before=w.location.hash; skip.click(); await sleep(30);
    assert(d.activeElement===main&&w.location.hash===before,'it moves the focus to the content and leaves the router\'s hash alone');
  }
};
