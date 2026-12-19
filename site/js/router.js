/* Think Ahead — router: which section is on screen (#openings, #tactics, ...). */
'use strict';
(function(){
const VIEWS=['today','openings','tactics','blind','calc','endgames','analyze','drills','play','guess','players','watch','blundercheck','game','progress','settings','help','about','scan'];
const TITLES={today:'Today',openings:'Openings',tactics:'Tactics',blind:'Blind tactics',calc:'Calculation',endgames:'Endgames',analyze:'Analyze my games',drills:'Drills',play:'Play',guess:'Guess the move',players:'Players',watch:'Watch',blundercheck:'Blunder check',game:'A game you analyzed',progress:'Progress',settings:'Settings',help:'Help',about:'About',scan:'From a picture'};
/* The header (shared/nav.js): the same main row and Extra menu as the private Chess Lab, plus Analyze my games. */
Nav.mount(document.getElementById('tabs'),SITE.tabs);   /* js/config.js */
/* how many reviews are due, in the Extra menu (js/shared.js DueTabs): now, after each change to progress, on every page change and
   when the page comes back into view (the day may have turned) */
DueTabs.paint();
for(const ev of ['store-change','hashchange']) addEventListener(ev,()=>DueTabs.paint());
document.addEventListener('visibilitychange',()=>{ if(!document.hidden) DueTabs.paint() });
/* The bottom bar on phones and iPads (14 Nov 2026; shared/trainview.js TV.bar, as on the private site): every board page's
   own button row becomes the bar. ‹ › (through the line on the board) are its corners, the page's main action sits beside ›,
   less-used buttons fold into ⋯ on phones. Endgames sets its own in js/endgames.js. */
TV.bar('#td-tools',{primary:['#td-go','#td-next'],host:'#today'});
TV.bar('#o-tools',{prev:'#o-prev',next:'#o-next',primary:'#o-newline',more:['#o-endhere','#o-flip','#o-type'],host:'#openings'});
TV.bar('#t-tools',{prev:'#t-prev',next:'#t-fwd',primary:'#t-next',more:['#t-flip','#t-lichess'],host:'#tactics'});   /* ‹ ›: through a shown solution; Flip under ⋯ on phones, so Hint and Solution fit (iPhone SE) */
TV.bar('#d-tools',{primary:'#d-next',more:['#d-lichess'],host:'#drills'});
TV.bar('#bc-tools',{primary:'#bc-next',more:['#bc-lichess'],host:'#blundercheck'});
TV.bar('#cc-tools',{prev:'#cc-prev',next:'#cc-fwd',primary:['#cc-submit','#cc-next'],note:'#cc-step',more:['#cc-reset','#cc-flip','#cc-lichess'],host:'#calc'});
TV.bar('#g-tools',{prev:'#g-prev',next:'#g-next',primary:'#g-nextgame',inner:'#g-nav',note:'#g-score',more:['#g-restart','#g-flip','#g-takeback'],host:'#guess'});   /* 18 Nov 2026: Read the game in the bar; Take back (also B) under ⋯, so the bar fits a 320 pt phone */
/* Phones and upright iPads: the board stays under the tab row while the status, moves and notes scroll beneath it (TV.pin) */
TV.pin('#cc-train','#cc-wrap'); TV.pin('#g-train','#g-wrap');
/* the section on screen: shared/router.js with this site's views; the rest is this site's own work for each view */
/* The engine (Stockfish, about 7 MB) is the biggest download, and each visit fetches it again, so it starts only where it
   is used (11 Nov 2026, as on the private site): at once on the tabs built on it (Drills, Play, Guess the move,
   Calculation); on Today, where you land, at your first touch of a board (14 Nov 2026: it used to start after 3 s
   there too, 7 MB for a visitor who only reads the page); elsewhere when something asks for it (a preset's off-book check, an eval, Analyze, an endgame off its stored
   lines: SharedEngine.analyse/play start it). Drilling an imported repertoire never needs it until the line ends with
   the eval bar on. */
const ENGINE_FIRST=['drills','play','guess','calc'];
function engineFor(v){ if(ENGINE_FIRST.includes(v)) SharedEngine.start() }
document.addEventListener('pointerdown',e=>{ const b=e.target.closest&&e.target.closest('#today .board'); if(b&&!b.closest('#o-board')) SharedEngine.start() },true);
function onShow(v){
  const h=$('view-title'); if(h){ h.textContent='Think Ahead: '+TITLES[v]; h.hidden=false }   /* on Today the CSS hides it while the hero's h1 shows (style.css) */
  engineFor(v);
  if(v==='calc') CalcTab.ensure();
  if(v==='blind') BlindTab.show();
  if(v==='scan') ScanTab.show();
  if(v==='endgames') EndgamesTab.show();   /* the tablebase trees (590 KB) load here, or when Today plays an ending */   /* the set (about 1 MB) loads on first use; no engine on this tab */
  if(v==='openings'||v==='analyze') Book.ready();   /* start the Elite book download as soon as it may be needed */
  if(v==='analyze') AnalyzeTab.restore();   /* the last report, from the kept games (js/agames.js); nothing if one is on screen */
  if(v==='game') GameView.show();   /* #game?id=&ply=: a game you analyzed, at a move (js/gameview.js) */
  if(v==='openings') OpeningsTab.openDefault();   /* as in Chess Lab: the page opens on an opening (your last one, else the top of your list) */
  if(v==='progress'){ ProgressTab.render(); CalcTab.ensure().then(()=>{ if(document.body.dataset.view==='progress') ProgressTab.render() }) }
  if(v==='tactics') TacticsTab.ensure();   /* the puzzle library: only on the pages that use it */
  if(v==='today') TodayTab.loadPuzzles();   /* Today: a small slice of it when that will do (roadmap #400) */
  if(v==='today') TodayTab.render();
  if(v==='drills') DrillsTab.refresh();
  if(v==='watch') WatchTab.render();
  if(v==='players'||v==='guess'||v==='game') Book.warm();   /* opening names for these pages */
  if(v==='players') PlayersTab.render();
  if(v==='blundercheck') BlunderCheckTab.refresh(true);
  if(v==='help') openHelp();
}
/* #help?winpct opens that answer and brings it into view (a "?" note's "More in Help" link) */
function openHelp(){ const t=String(location.hash).split('?')[1]; const d=t&&document.getElementById('h-'+t.replace(/[^a-z]/g,'')); if(!d) return;
  d.open=true; setTimeout(()=>{ const nav=(document.querySelector('.tabs')||{}).offsetHeight||0; scrollTo({top:scrollY+d.getBoundingClientRect().top-nav-12,behavior:'smooth'}) },80) }
addEventListener('hashchange',()=>{ if(document.body.dataset.view==='help') openHelp() });
/* Phones and tablets (one column, board on top): picking from the list below brings the board back into view. */
document.addEventListener('click',e=>{   /* capture phase: the list re-renders on click, so find the section first */
  if(innerWidth>860) return;
  const it=e.target.closest('section .list > button, section .list > .item, section .list > [role=button]');
  if(!it||it.closest('#today')||it.closest('.opop')) return;
  const s=it.closest('section');
  setTimeout(()=>{
    const b=s&&[...s.querySelectorAll('.board')].find(x=>x.offsetParent);
    if(!b) return;
    const top=b.getBoundingClientRect().top, nav=(document.querySelector('.tabs')||{}).offsetHeight||0;
    if(top<nav||top>innerHeight*0.5) scrollTo({top:scrollY+top-nav-8,behavior:'smooth'});
  },60);
},true);
OpeningsTab.init(); TacticsTab.init(); BlindTab.init(); ScanTab.init(); CalcTab.init(); EndgamesTab.init(); TodayTab.init(); AnalyzeTab.init(); DrillsTab.init(); PlayTab.init(); GtmTab.init(); PlayersTab.init(); WatchTab.init(); BlunderCheckTab.init(); GameView.init(); ProgressTab.init(); SettingsTab.init();
Router.start({views:Object.fromEntries(VIEWS.map(v=>[v,v==='game'?{el:v,nav:'analyze'}:{el:v}])),fallback:'today',scrollTop:true,onShow,
  title:v=>v==='today'?'Think Ahead: a free chess trainer':TITLES[v]+' · Think Ahead'});
})();

/* Skip to content (4 Dec 2026, roadmap CLR-293): the first Tab stop jumps past the header and the tab row. The hash is the
   router's, so the link moves the focus itself instead of following #main */
document.getElementById('skip')?.addEventListener('click',e=>{ e.preventDefault(); const m=document.getElementById('main'); if(m) m.focus() });
