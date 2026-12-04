/* Accessibility (roadmap CLR-293): no control read twice, no button inside a button, text that follows the browser's size. */
'use strict';

module.exports=async H=>{
  const {makePage,sleep,assert,section}=H;

  section('t174: no doubled controls, no nested buttons, text sizes in rem');
  {
    const fs=require('fs'), path=require('path');
    const {w}=await makePage(); await sleep(150);
    const d=w.document;
    w.location.hash='#settings'; await sleep(200);
    const sels=[...d.querySelectorAll('.setrow select')];
    assert(sels.length>3&&sels.every(s=>s.getAttribute('aria-hidden')==='true'&&s.tabIndex===-1),'Settings: the hidden drop-down behind each row of buttons is hidden from screen readers too (read once, as the buttons)');
    const elo=d.getElementById('pl-elo');
    assert(elo&&elo.closest('[aria-hidden="true"]')&&elo.tabIndex===-1,'Play: the hidden strength drop-down is hidden from screen readers and Tab');
    w.location.hash='#guess'; await sleep(400);
    d.querySelector('#g-src input[value="own"]').click(); await sleep(60);
    d.getElementById('g-add').click(); await sleep(20);
    d.getElementById('g-addbox').value='[White "Key, Test"]\n[Black "Side, Lines"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 1-0';
    d.getElementById('g-addsave').click(); await sleep(400);
    w.GtmTab.render?w.GtmTab.render():null; d.querySelector('#g-src input[value="own"]').click(); await sleep(60);
    const del=d.querySelector('#g-list .gdel');
    assert(del&&del.tagName==='BUTTON'&&!del.closest('button.drill')&&!d.querySelector('#g-list button button, #g-list button [role="button"], #g-list button [tabindex]'),'Guess the move: a game\'s ✕ is its own button beside the row, not inside the row\'s button');
    const css=['site/style.css','site/shared/shared.css','site/shared/trainview.css'].map(f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8')).join('\n');
    assert(/body\{[^}]*font-size:1rem/.test(css),'the page\'s text is 1rem, so the browser\'s font-size setting applies (it was 16px)');
    const px=(css.match(/[^{}]+\{[^}]*font-size:[0-9.]+px[^}]*\}/g)||[]).filter(r=>!/\.(pchart|achart)\b/.test(r));
    assert(!px.length,'no text size in px outside the charts\' SVG labels ('+px.map(r=>r.trim().slice(0,40)).join(' | ')+')');
  }
};
