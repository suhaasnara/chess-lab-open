/* Think Ahead — its parts of the iPhone and Apple Watch app (the machinery: shared/native.js). On the website
   Native.app is false and nothing below changes anything: no board, store or page is touched.

   Reminder counters (read only): Drills, Blunder check, Endgames and Blind tactics, the four sections with a review
   schedule (Due.spaced: a miss the next day, a solve after 3, 7, 21 days). Openings' review queue has no due dates (its
   positions wait until replayed), so it is not counted; Tactics and Calculation have no reviews.

   The Apple Watch sets (docs/01-design.md in the app repo): 'tactic', 'calc', 'blind'. A result from the watch is
   recorded by the tab's own code, as if it had been solved on this page: TacticsTab.saveResult, CalcTab.record,
   BlindTactics.record. state() is what the watch should know: the records of the three sets and the ratings. */
'use strict';
(function(){
const progress=k=>Store.get(k)||{};
const spacedCount=(prog,at,ids)=>Object.entries(prog).filter(([id,r])=>(!ids||ids.has(id))&&Due.spaced(r,at)).length;
/* when each of them comes due (Due.from), for the widget's forecast (roadmap #34): the same records as the count */
const spacedFrom=(prog,ids)=>Object.entries(prog).filter(([id,r])=>(!ids||ids.has(id))&&r).map(([,r])=>Due.from(r)).filter(Number.isFinite);
const drillIds=()=>new Set((Store.get('adrills')||[]).filter(d=>d.kind!=='punish').map(d=>d.id));
const bcIds=()=>new Set((Store.get('abc')||[]).map(d=>d.id));

Due.add('drills',at=>spacedCount(progress('adrills-progress'),at,drillIds()),()=>spacedFrom(progress('adrills-progress'),drillIds()));
Due.add('blundercheck',at=>spacedCount(progress('bc-progress'),at,bcIds()),()=>spacedFrom(progress('bc-progress'),bcIds()));
Due.add('endgames',at=>spacedCount(progress('endgame-progress'),at),()=>spacedFrom(progress('endgame-progress')));
Due.add('blind',at=>spacedCount(progress('blind-progress'),at),()=>spacedFrom(progress('blind-progress')));

/* ---- the watch ---- */
const clamp01=x=>Math.max(0,Math.min(1,+x||0));
/* merge(h, dry): the watch's history (option B, 3 Dec 2026; shared/native.js asks first). A record this device lacks, or
   has older (by its time t), becomes the watch's; the rating is the watch's when it counts more games. dry: only count. */
const takeRating=(key,w,def)=>{ const rt=Store.get(key)||def; if(w&&+w.n>(+rt.n||0)) Store.put(key,Object.assign({},rt,{r:Math.round(+w.r)||rt.r,n:Math.round(+w.n)})) };
function mergeRecs(key,w,dry,make){ const p=progress(key); let n=0;
  for(const id in w||{}){ const rec=w[id]; if(!Array.isArray(rec)) continue; const prev=p[id], t=+rec[make.t]||0;
    if(prev&&t<=(+prev.t||0)) continue; n++; if(!dry) p[id]=make.rec(rec,prev,t) }
  if(!dry&&n) Store.put(key,p);
  return n }
WatchSets.add('tactic',{
  async apply(r){ await TacticsTab.ensure(); TacticsTab.saveResult(String(r.id),!!r.ok,+r.at||Date.now()) },
  merge(h,dry){ const n=mergeRecs('tactics-progress',(h.recs||{}).tactic,dry,{t:1,rec:(r,prev,t)=>({ok:!!r[0],t})});
    if(!dry) takeRating('tac-rating',h.tac,{r:1500,n:0}); return n },
  state(){ const p=progress('tactics-progress'), recs={}; for(const id in p) recs[id]=[p[id].ok?1:0,p[id].t||0];
    const rt=Store.get('tac-rating')||{r:1500,n:0}; return {recs,tac:{r:rt.r,n:rt.n}} }
});
WatchSets.add('calc',{
  async apply(r){ CalcTab.record(String(r.id),clamp01(r.score),r.secs,+r.at||Date.now()) },
  merge(h,dry){ return mergeRecs('calc-progress',(h.recs||{}).calc,dry,{t:1,rec:(r,prev,t)=>({score:Math.max(clamp01(r[0]),prev?+prev.score||0:0),t,
    secs:prev?prev.secs||0:0,tries:Math.max(Math.round(+r[2]||0),prev?+prev.tries||0:0)})}) },
  state(){ const p=progress('calc-progress'), recs={}; for(const id in p) recs[id]=[p[id].score||0,p[id].t||0,p[id].tries||0]; return {recs} }
});
let blindLib=null;
const blindPuzzle=async id=>{ if(!blindLib) blindLib=fetch(Site.url('blind')).then(r=>r.json()).then(l=>new Map(l.map(z=>[z.id,z]))).catch(e=>{ blindLib=null; throw e });
  return (await blindLib).get(id)||{id} };
WatchSets.add('blind',{
  /* Peek on the watch counts as on this page: assisted, scored as a miss */
  async apply(r){ const z=await blindPuzzle(String(r.id));
    BlindTactics.record({get:k=>Store.get(k),put:(k,v)=>Store.put(k,v)},z,!!r.ok&&!r.peek&&!r.gaveUp,{h:+r.plies||0,assisted:!!r.peek,at:+r.at||Date.now()});
    if(document.body.dataset.view==='progress') ProgressTab.render() },
  merge(h,dry){ const n=mergeRecs('blind-progress',(h.recs||{}).blind,dry,{t:3,rec:(r,prev,t)=>Object.assign({},prev||{},
      {n:Math.max(Math.round(+r[0]||0),prev?+prev.n||0:0),ok:!!r[1],okN:Math.max(Math.round(+r[2]||0),prev?+prev.okN||0:0),t})});
    if(!dry) takeRating('blind-rating',h.blind,{}); return n },
  state(){ const p=progress('blind-progress'), recs={}; for(const id in p) recs[id]=[p[id].n||0,p[id].ok?1:0,p[id].okN||0,p[id].t||0];
    const rt=Store.get('blind-rating')||{}, s=Object.assign({},BlindTactics.DEF,Settings.get('blind')||{});
    return {recs,blind:{r:rt.r||1500,n:rt.n||0},settings:{plies:s.plies,auto:!!s.auto}} }
});

/* ---- the app's name, storage, backup and first-launch card ---- */
const EPHEMERAL=new Set(['today','watch-applied']);   /* written on every visit, or bookkeeping: not "progress" */
const hasProgress=o=>Object.keys(o).some(k=>k[0]!=='_'&&!EPHEMERAL.has(k));
Native.start({
  name:'Think Ahead', cfgKey:'clo-app',
  store:{get:k=>Store.get(k),put:(k,v)=>Store.put(k,v)},
  exportAll:()=>Store.exportAll(), importAll:o=>Store.importAll(o), restore:o=>Store.restore(o),
  isEmpty:()=>!hasProgress(Store.exportAll()),
  describe:b=>Store.describe(b),
  about:'#about',
  /* a .pgn opened in the app (roadmap #34): where it can go; each page reads it as it reads a file chosen there */
  pgn:[{label:'Analyze my games',open:(text,name)=>{ location.hash='#analyze'; AnalyzeTab.readFiles([{name,text:async()=>text}]) }},
    {label:'Import as a repertoire',open:(text,name)=>{ location.hash='#openings'; OpeningsTab.importPgn(text,name) }},
    {label:'Add to Guess the move',open:(text,name)=>{ location.hash='#guess'; GtmTab.addPgn(text,name) }}],
  reminder:[{k:'drills',one:'drill',many:'drills',hash:'#drills'},{k:'blind',one:'Blind tactic',many:'Blind tactics',hash:'#blind'},
    {k:'endgames',one:'endgame',many:'endgames',hash:'#endgames'},{k:'blundercheck',one:'Blunder check',many:'Blunder checks',hash:'#blundercheck'}],
  /* the puzzle widget (roadmap #479): Today's first puzzle not yet solved, as stored (the app plays the setup move);
     a tap on it opens that puzzle in Tactics, as Today's own row does */
  puzzle:()=>{ if(!window.TodayTab) return null;
    const it=TodayTab.items().find(x=>x.kind==='puzzle'&&!x.done), z=it&&it.obj; if(!z||!z.fen) return null;
    const p={id:z.id,fen:z.fen,title:it.title};
    if(z.pre!==false&&Array.isArray(z.moves)&&z.moves.length>1) p.pre=z.moves[0];
    if(z.rating) p.rating=z.rating;
    return p },
  openPuzzle:id=>{ const find=()=>(TacticsTab.lib||[]).find(x=>x.id===id);
    const go=z=>{ if(!z){ location.hash='#today'; return } location.hash='#tactics'; setTimeout(()=>TacticsTab.load(z),30) };
    if(find()) return go(find());
    Promise.resolve(TodayTab.loadPuzzles()).then(()=>find()?find():Promise.resolve(TacticsTab.ensure()).then(find)).then(go,()=>go(null)) },
  welcome:d=>['Everything works offline.',`Your progress stays on this ${d.name}${d.watch?' (and your Apple Watch)':''} and is backed up in Files.`,
    'Nothing is sent anywhere, except what you fetch yourself: your games from Lichess or Chess.com.'],
  /* one welcome (26 Nov 2026, roadmap #288): the lines go into Today's "New here?" card, when it is showing, instead of a
     sheet on top of it */
  welcomeInline:lines=>{ const el=document.getElementById('welcome-app'); if(!el||!window.TodayTab||!TodayTab.isNew()) return false;
    el.textContent=lines.join(' '); el.hidden=false; return true },
});

/* in the app only: every board's right / wrong flash also taps or buzzes (Openings, Tactics, Drills, Endgames, Blunder
   check, Guess the move all judge moves through board.flash), and any change to progress counts toward "a session" (the
   backup when the app is left, and the one-time reminder question) */
if(Native.app){
  const mb=window.makeBoard;
  window.makeBoard=function(el,opts){ const b=mb(el,opts), f=b.flash;
    b.flash=function(squares,tone){ Native.verdict(tone); return f.apply(this,arguments) }; return b };
  const put=Store.put;
  Store.put=(k,v)=>{ const ok=put(k,v); if(!EPHEMERAL.has(k)) Native.changed(); return ok };   /* put says whether it wrote (Guess the move's Add read undefined as storage full) */
}
})();
