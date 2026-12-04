/* Think Ahead — Settings page. */
'use strict';
(function(){
const ROWS=[
  {k:'theme',label:'Theme',note:'Dark redraws the page in dark colours; the board keeps its own. Match device follows your device’s light or dark setting.',
   opts:[['auto','Match device'],['light','Light'],['dark','Dark']]},
  {k:'board',label:'Board colour',opts:[['maple','Maple (Lichess image)'],['brown','Brown'],['blue','Blue'],['green','Green'],['grey','Grey']]},
  {k:'anim',label:'Piece animation',opts:[['none','None'],['fast','Fast'],['normal','Normal'],['slow','Slow']]},
  {k:'sound',label:'Move sounds',opts:[['false','Off'],['true','On']]},
  {k:'input',label:'How you move pieces',opts:[['both','Tap or drag'],['click','Tap two squares'],['drag','Drag only']]},
  {k:'shapeColor',label:'Arrow colour (plain right-click)',note:'Right-click a square for a circle, right-drag for an arrow. Shift = red, Alt = blue, Shift+Alt = yellow. Firefox opens its own menu on Shift+right-click, so pick red here instead.',
   opts:[['G','Green'],['R','Red'],['B','Blue'],['Y','Yellow']]},
  {k:'ptheme',label:'Show theme in puzzle titles',note:'Off: Today, Tactics and Calculation name a puzzle by its id, and its themes show once it is done, so the title doesn’t give the idea away.',opts:[['false','No'],['true','Yes']]},
  {k:'coords',label:'Board coordinates',opts:[['true','Show'],['false','Hide']]},
  {k:'lastMove',label:'Highlight the last move',opts:[['true','Yes'],['false','No']]},
  {k:'dests',label:'Show where a piece can go',opts:[['true','Yes'],['false','No']]},
  {k:'autoNext',label:'Next line by itself',note:'After a line with no misses, the next one starts after 2.5 seconds.',opts:[['false','No'],['true','Yes']]},
  {k:'olevel',label:'Opponent level (openings)',note:'Lichess Elite games (2500+ vs 2300+), or Lichess rapid and classical games by rating band, 1000 to 2200+. All books are built in; no account needed. Also on the Openings tab.',
   opts:Book.ORDER.slice().reverse().map(k=>[k,Book.levelLabel(k)])},
  {k:'olen',label:'Line length',note:'How many of your moves an opening line lasts.',
   opts:[['short','Short (5)'],['medium','Medium (8)'],['long','Long (12)'],['vlong','Very long (20)'],['max','Max (30)']]},
  {k:'omode',label:'Openings mode',opts:[['rated','Rated'],['training','Training (no rating)']]},
  {k:'ovariety',label:'Sidelines in repertoires',note:'How often your imported repertoire’s sidelines come up. More trainer settings: the ⚙ on the Openings tab.',
   opts:[['realistic','Realistic (as often as played)'],['balanced','Balanced'],['sidelines','Sidelines first']]},
  {k:'oshare',label:'Book move threshold',note:'A preset move below this share of elite games counts as rare (half credit).',
   opts:[['1','1%'],['3','3%'],['5','5%'],['10','10%']]},
  {k:'gtries',label:'Tries before the move is shown',note:'Guess the move: a weaker guess lets you try again before the game move is shown. Only your first try scores.',
   opts:[['1','1 (show it at once)'],['2','2'],['3','3']]},
  {k:'sfDepth',label:'Stockfish depth for checks',opts:[['auto','Auto'],['12','12'],['14','14'],['16','16'],['18','18']]},
];
const GROUPS=[['Look',['theme','board']],['Board',['anim','coords','lastMove','dests','sound']],['Moving pieces',['input','shapeColor']],
  ['Puzzles',['ptheme']],['Openings',['omode','olevel','olen','ovariety','oshare','autoNext']],['Guess the move',['gtries']],['Engine',['sfDepth']]];
/* Groups of rows with segmented buttons (shared screens: Chess Lab's Settings). Each row keeps its <select> (hidden) as the
   value the rest of the page reads and the tests drive; the buttons set it and fire its change. */
let prev=null;
function preview(){ if(!prev) return; const g=new Chess(); g.move('e4'); g.move('e5'); prev.set(g,{locked:true,last:{from:'e7',to:'e5'}}) }
function init(){
  const el=$('s-rows'); el.innerHTML='';
  const byK=Object.fromEntries(ROWS.map(r=>[r.k,r])), order=GROUPS.flatMap(([g,ks])=>ks.map((k,i)=>[i?null:g,byK[k]])).filter(x=>x[1]);
  for(const r of ROWS) if(!order.some(x=>x[1]===r)) order.push([null,r]);
  for(const [group,r] of order){
    if(group){ const h=document.createElement('h3'); h.className='setgroup'; h.id='sg-'+group.toLowerCase().replace(/[^a-z]+/g,'-'); h.textContent=group; el.appendChild(h) }
    const row=document.createElement('div'); row.className='setrow'+(r.k==='shapeColor'?' mouseonly':'');
    const sel=document.createElement('select');
    for(const [v,name] of r.opts){ const o=document.createElement('option'); o.value=v; o.textContent=name; sel.appendChild(o) }
    sel.value=String(Settings.get(r.k));
    sel.dataset.k=r.k; sel.setAttribute('aria-label',r.label);
    sel.addEventListener('change',()=>{ Settings.set(r.k,sel.value==='true'?true:sel.value==='false'?false:sel.value); if(r.k==='olevel'&&window.OpeningsTab&&OpeningsTab.syncLevel) OpeningsTab.syncLevel() });
    row.innerHTML=`<div><div class="setname" id="sl-${r.k}">${esc(r.label)}</div>${r.note?`<div class="note">${esc(r.note)}</div>`:''}</div>`;
    const seg=document.createElement('div'); seg.className='seg'; seg.setAttribute('role','group'); seg.setAttribute('aria-labelledby','sl-'+r.k);
    seg.innerHTML=r.opts.map(([v,name])=>`<button type="button" data-v="${esc(v)}" aria-pressed="${String(Settings.get(r.k))===String(v)}">${esc(name)}</button>`).join('');
    seg.addEventListener('click',e=>{ const b=e.target.closest('button[data-v]'); if(!b) return; sel.value=b.dataset.v; sel.dispatchEvent(new Event('change')) });
    sel.addEventListener('change',()=>{ seg.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.v===sel.value))); preview() });
    sel.classList.add('vh'); sel.tabIndex=-1; sel.setAttribute('aria-hidden','true');   // the buttons are the control; a screen reader read both (roadmap CLR-293)
    const box=document.createElement('div'); box.appendChild(seg); box.appendChild(sel);
    row.appendChild(box); el.appendChild(row);
  }
  hiddenRow(); engineRow(); jumps();
  if($('s-board')){ prev=makeBoard($('s-board'),{}); preview() }
}
/* A row of jump buttons under the title (his recheck, 23 Nov 2026: the app card at the bottom was easy to miss). One per
   group, and the app's own card (iPhone app / iPad app) first while it shows; it is filled in by shared/native.js after
   the page is built, so the row follows its hidden attribute. */
let jumpObs=null;
function jumps(){
  const rows=$('s-rows'); if(!rows) return;
  let nav=document.getElementById('s-jump');
  if(!nav){ nav=document.createElement('nav'); nav.id='s-jump'; nav.className='setjump'; nav.setAttribute('aria-label','Jump to a group of settings'); rows.parentNode.insertBefore(nav,rows)
    nav.addEventListener('click',e=>{ const b=e.target.closest('button[data-to]'); const t=b&&document.getElementById(b.dataset.to); if(!t) return;
      const calm=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches; t.scrollIntoView({behavior:calm?'auto':'smooth',block:'start'}) }) }
  const app=document.getElementById('appbox'), h=app&&!app.hidden&&app.querySelector('h2');
  const items=(h?[['appbox',h.textContent]]:[]).concat([...rows.querySelectorAll('h3.setgroup')].map(x=>[x.id,x.textContent]));
  nav.innerHTML=items.map(([id,t])=>`<button type="button" class="btn sm" data-to="${esc(id)}">${esc(t)}</button>`).join('');
  if(app&&!jumpObs&&window.MutationObserver){ jumpObs=new MutationObserver(()=>{ const now=!app.hidden&&app.querySelector('h2'); if(!!now!==!!nav.querySelector('[data-to="appbox"]')) jumps() });
    jumpObs.observe(app,{attributes:true,attributeFilter:['hidden'],childList:true}) }
}
/* Settings → Engine: what Stockfish is doing, and Restart (27 Nov 2026, roadmap #271: once it stopped, only a reload
   brought it back). Under the depth row; follows 'engine-change'. */
let engL=false;
function engineRow(){
  const dep=document.querySelector('#s-rows select[data-k="sfDepth"]'), after=dep&&dep.closest('.setrow'); if(!after) return;
  let row=document.getElementById('s-engine');
  if(!row){ row=document.createElement('div'); row.className='setrow'; row.id='s-engine'; after.insertAdjacentElement('afterend',row)
    row.addEventListener('click',e=>{ if(e.target.closest('#s-sfrestart')){ SharedEngine.revive(); draw() } });
    if(!engL){ engL=true; addEventListener('engine-change',()=>engineRow()) } }
  function draw(){ const E=window.SharedEngine; if(!E) return;
    const st=E.failed?`Stopped${E.why?': '+E.why:''}.`:E.ready?`Ready${E.name?' ('+E.name+')':''}.`:E.started?'Starting…':'Not started yet: it starts when a page needs it.';
    row.innerHTML=`<div><div class="setname">Stockfish</div><div class="note" id="s-sfstate">${esc(st)}</div></div>`+(E.failed||E.ready?'<button type="button" class="btn sm" id="s-sfrestart">Restart Stockfish</button>':'') }
  draw();
}
/* Restore hidden openings (Openings → Hide this opening keeps their progress) */
function hiddenRow(){ const el=$('s-rows'); let row=document.getElementById('s-hidden'); if(!row){ row=document.createElement('div'); row.className='setrow'; row.id='s-hidden'; el.appendChild(row) }
  const ids=Store.get('ohidden')||[], names=ids.map(id=>(OpeningsTab.PRESETS.find(o=>o.id===id)||{}).name).filter(Boolean);
  row.innerHTML=`<div><div class="setname">Hidden openings</div><div class="note">${names.length?esc(names.join(', ')):'None. Hide one from its panel on the Openings tab.'}</div></div>`+(names.length?'<button type="button" class="btn sm" id="s-unhide">Restore hidden openings</button>':'');
  const b=row.querySelector('#s-unhide'); if(b) b.onclick=()=>{ Store.del('ohidden'); hiddenRow(); if(window.OpeningsTab&&OpeningsTab.renderList) OpeningsTab.renderList() } }
function refresh(){ hiddenRow(); jumps(); document.querySelectorAll('#s-rows select[data-k]').forEach(s=>{ s.value=String(Settings.get(s.dataset.k));
  s.parentNode.querySelectorAll('.seg button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.v===s.value))) }); preview() }
window.SettingsTab={init,refresh};
})();
