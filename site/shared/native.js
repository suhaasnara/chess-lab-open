/* Shared. Home: chess-lab-open/site/shared/ (MIT). The iPhone and Apple Watch app around this site (the public app,
   suhaasnara/chess-lab-open-app; design in its docs/01-design.md) runs the site inside a native shell (Capacitor).

   How the page and the app meet: inside the app, Capacitor puts window.Capacitor.Plugins on the page, one entry per
   native plugin (Haptics, LocalNotifications, Filesystem, WatchBridge). A call like Plugins.Haptics.impact() crosses
   from JavaScript into Swift and back as a Promise. Everywhere else (any browser) Native.app is false and every function
   here does nothing, so the website is unchanged.

   This file is the generic machinery; each site registers its own parts (Open: js/native.js):
     Due.add(key, at => how many items are due at time `at`,        counters for the review reminder and the widget
             () => [the time each item comes due])                  (read-only); the second function is optional
     WatchSets.add(type, {apply(result), state()})                  the sets on the Apple Watch: how a result from the
                                                                    watch is recorded, and what the watch should know;
                                                                    merge(history, dry) (optional): brings in the watch's
                                                                    history, returns how many records it adds or updates
     Native.start(site)                                             names, storage and backup hooks (see start())
   Nothing here writes progress itself: results are recorded by each section's own code (WatchSets.apply). */
'use strict';
window.Due={ src:{}, froms:{},
  add(k,f,from){ this.src[k]=f; if(typeof from==='function') this.froms[k]=from; else delete this.froms[k] },
  count(at){ const o={}; for(const k in this.src){ try{ o[k]=Math.max(0,+this.src[k](at)||0) }catch(e){ o[k]=0 } } return o },
  day(at){ const d=new Date(at); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0') },
  sod(at){ return new Date(at).setHours(0,0,0,0) },
  /* the review rule of Drills, Blunder check, Endgames and Blind tactics: a miss is due from the next day; a solve
     comes back 3, 7, then 21 days after the last try */
  spaced(r,at){ const REVIEW=[3,7,21]; return !!r&&(r.ok?at-r.t>=REVIEW[Math.min(REVIEW.length-1,Math.max(1,r.okN||1)-1)]*864e5:r.t<Due.sod(at)) },
  /* the moment a record of that rule comes due (spaced(r,at) is true from then on, until it is tried again): a miss at
     the start of the next day, a solve 3, 7 or 21 days after it (28 Nov 2026, roadmap #34: the widget's forecast) */
  from(r){ if(!r) return null; const REVIEW=[3,7,21];
    if(r.ok) return r.t+REVIEW[Math.min(REVIEW.length-1,Math.max(1,r.okN||1)-1)]*864e5;
    const d=new Date(r.t); d.setHours(0,0,0,0); d.setDate(d.getDate()+1); return d.getTime() }
};

window.WatchSets={ src:{}, add(k,o){ this.src[k]=o } };

window.Native=(()=>{
  const cap=window.Capacitor, P=(cap&&cap.Plugins)||{};
  const app=!!(cap&&typeof cap.isNativePlatform==='function'&&cap.isNativePlatform());
  let site=null, cfg=null, offerRestoreDone=Promise.resolve();
  /* the device the app runs on (22 Nov 2026): the app's WatchBridge.status() says "phone" or "pad". Until it answers, and
     with an older app, this is an iPhone. An iPad has no Apple Watch and no Taptic Engine: those rows are hidden there. */
  let dev={kind:'phone',name:'iPhone',watch:true,vibrate:true};
  const DEF={haptics:true,remind:true,time:'19:00',asked:false,welcomed:false};
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const save=()=>{ try{ localStorage.setItem(site.cfgKey,JSON.stringify(cfg)) }catch(e){} };
  const clock=at=>new Date(at).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
  const plural=(n,a,b)=>n+' '+(n===1?a:b);

  /* ---- haptics: a light tap for a right move, iOS's error buzz for a wrong one, a firmer tap for "right, but" ---- */
  let lastBuzz=0;
  function verdict(tone){
    if(!app||!cfg||!cfg.haptics||!P.Haptics||!dev.vibrate) return;
    const now=Date.now(); if(now-lastBuzz<250) return; lastBuzz=now;   // one move, one buzz (a flash covers two squares)
    try{
      if(tone==='good') P.Haptics.impact({style:'LIGHT'});
      else if(tone==='bad') P.Haptics.notification({type:'ERROR'});
      else if(tone==='warn') P.Haptics.impact({style:'MEDIUM'});
    }catch(e){}
  }

  /* ---- the review reminder: a local notification at the chosen time on each of the next 7 days with something due,
     and one more on the first day after that with something due (27 Nov 2026, roadmap #280: a 21-day review that came
     due after a week away was never announced). iOS keeps the scheduled notifications; no server. The plan is redone
     whenever the app is opened or left. ---- */
  const IDS=[7100,7101,7102,7103,7104,7105,7106], LATER=7107, AHEAD=30, TEST=7199;   // AHEAD: days looked at (the longest review gap is 21)
  /* the message for the counts at a time: {total, title, body, hash (the page a tap opens)} */
  function message(c){
    const parts=site.reminder.map(p=>[p,c[p.k]||0]).filter(x=>x[1]>0), total=parts.reduce((s,x)=>s+x[1],0);
    const top=parts.slice().sort((a,b)=>b[1]-a[1])[0];
    /* 23 Nov 2026 (his device test): written as sentences, not lowercase fragments: "Time for your reviews" /
       "2 drills, 1 Blind tactic and 1 endgame are due." */
    const items=parts.map(([p,n])=>plural(n,p.one,p.many));
    const list=items.length>1?items.slice(0,-1).join(', ')+' and '+items[items.length-1]:(items[0]||'');
    /* lines: the widget's (roadmap #34), most first: "2 drills", "1 Blind tactic" */
    const lines=parts.slice().sort((a,b)=>b[1]-a[1]).map(([p,n])=>plural(n,p.one,p.many));
    return {total,title:total===1?'Time for your review':'Time for your reviews',body:total?list+(total===1?' is due.':' are due.'):'',hash:top?top[0].hash:'#today',lines};
  }

  /* ---- the home-screen widget (28 Nov 2026, roadmap #34): a widget is a separate small program that can't read this
     page's storage, so the page writes a forecast for it through WatchBridge.setGlance (the app keeps it in a folder the
     widget can read): the counts now, then a point at each moment one comes due, so the widget changes on time without
     the app (a 3-day review on Thursday afternoon shows then). The counts are the reminder's. A counter that can't say
     when its items come due (no Due.add `from`) is looked at once a day for 35 days instead. At most 60 points. ---- */
  const GLANCE_MAX=60, GLANCE_DAYS=35;
  function glance(now=Date.now()){
    const lists={};
    for(const k in Due.froms){ try{ lists[k]=(Due.froms[k]()||[]).map(Number).filter(Number.isFinite).sort((a,b)=>a-b) }catch(e){ delete lists[k] } }
    const times=new Set();
    for(const k in lists) for(const t of lists[k]) if(t>now) times.add(t);
    if(Object.keys(Due.src).some(k=>!lists[k])) for(let d=1;d<=GLANCE_DAYS;d++){ const x=new Date(now); x.setHours(0,0,0,0); x.setDate(x.getDate()+d); times.add(x.getTime()) }
    const le=(a,t)=>{ let lo=0,hi=a.length; while(lo<hi){ const m=(lo+hi)>>1; if(a[m]<=t) lo=m+1; else hi=m } return lo };
    const counts=at=>{ const c=Due.count(at); for(const k in lists) if(k in c) c[k]=le(lists[k],at); return c };
    const points=[];
    for(const at of [now].concat([...times].sort((a,b)=>a-b).slice(0,GLANCE_MAX-1))){
      const m=message(counts(at)), p={at,n:m.total,lines:m.lines,hash:m.total?m.hash:null}, q=points[points.length-1];
      if(q&&q.n===p.n&&q.hash===p.hash&&q.lines.join('|')===p.lines.join('|')) continue;
      points.push(p) }
    /* the puzzle widget (roadmap #479): the site's next puzzle (Today's first not yet solved), or none */
    let puzzle=null; try{ puzzle=site&&typeof site.puzzle==='function'?site.puzzle()||null:null }catch(e){}
    return puzzle?{v:1,made:now,points,puzzle}:{v:1,made:now,points} }
  async function sendGlance(){
    if(!app||!WB||typeof WB.setGlance!=='function'||!site) return;
    try{ await WB.setGlance({json:JSON.stringify(glance())}) }catch(e){ console.error('[native] glance',e) } }
  const atOn=(d,time)=>{ const [h,m]=String(time||'19:00').split(':').map(Number), x=new Date(); x.setDate(x.getDate()+d); x.setHours(h||0,m||0,0,0); return x.getTime() };
  /* iOS asks the user once; after that the answer is 'granted' or 'denied' (changeable only in the device's Settings) */
  async function permission(ask){
    if(!app||!P.LocalNotifications) return 'unavailable';
    try{ let p=await P.LocalNotifications.checkPermissions(); if(p.display==='prompt'||p.display==='prompt-with-rationale'){ if(!ask) return 'prompt'; p=await P.LocalNotifications.requestPermissions() } return p.display }catch(e){ return 'unavailable' }
  }
  let next=null, perm='unknown';
  async function plan(){
    if(!app||!P.LocalNotifications) return;
    const LN=P.LocalNotifications;
    sendGlance();                                       /* the widget, whether or not the reminder is on (roadmap #34) */
    try{ await LN.cancel({notifications:IDS.concat(LATER).map(id=>({id}))}) }catch(e){}
    next=null; perm=await permission(false);
    if(!cfg.remind||perm!=='granted'){ render(); return }
    const now=Date.now(), list=[];
    for(let d=0;d<IDS.length;d++){ const at=atOn(d,cfg.time); if(at<now+60e3) continue;
      const m=message(Due.count(at)); if(!m.total) continue;
      list.push({id:IDS[d],title:m.title,body:m.body,schedule:{at:new Date(at)},extra:{hash:m.hash}});
      if(!next) next={at,m} }
    for(let d=IDS.length;d<=AHEAD;d++){ const at=atOn(d,cfg.time), m=message(Due.count(at)); if(!m.total) continue;
      list.push({id:LATER,title:m.title,body:m.body,schedule:{at:new Date(at)},extra:{hash:m.hash}});
      if(!next) next={at,m}; break }
    if(list.length) try{ await LN.schedule({notifications:list}) }catch(e){}
    render();
  }
  let timer=0; const soon=(ms=1500)=>{ clearTimeout(timer); timer=setTimeout(plan,ms) };
  async function test(){
    if(await permission(true)!=='granted'){ perm='denied'; render(); return }
    const m=message(Due.count(Date.now()));
    try{ await P.LocalNotifications.schedule({notifications:[{id:TEST,title:m.total?m.title:site.name,body:(m.total?m.body:'Nothing is due right now.')+' This is a test.',schedule:{at:new Date(Date.now()+5000)},extra:{hash:m.hash}}]}) }catch(e){}
  }

  /* ---- the Apple Watch (docs/01-design.md §2.3). The watch keeps its own progress and sends each result; the app's
     WatchBridge plugin keeps them in a file until this page has recorded them. Delivery is "at least once" (the watch
     sends again what isn't confirmed), recording is "exactly once": every result has an id (rid), and the ids already
     recorded are kept in the progress store (key watch-applied), so a result that arrives twice is recorded once, and
     the list travels with the export and the backup. Then a state goes back: the merged progress, the ratings and the
     recorded ids, so the watch can drop what is confirmed and show the same numbers as the phone. ---- */
  const WB=P.WatchBridge, LEDGER=5000;
  let wbusy=false, wagain=false, wstate=null, wlast=null;
  async function buildState(){
    const st={kind:'state',v:2,made:Date.now(),applied:(site.store.get('watch-applied')||[]).slice(-LEDGER),recs:{}};
    for(const k in WatchSets.src){ try{ const s=await WatchSets.src[k].state(); if(s){ const {recs,...rest}=s; if(recs) st.recs[k]=recs; Object.assign(st,rest) } }catch(e){ console.error('[native] watch state',k,e) } }
    return st }
  async function watchSync(){
    if(!app||!WB) return; if(wbusy){ wagain=true; return } wbusy=true;
    try{
      wstate=await WB.status();
      /* nothing is recorded or acknowledged while "Restore your progress?" is open (deep review, 3 Dec 2026: a watch
         result applied then was acked, so the watch dropped it, and Restore it wrote the backup over it); it is read
         once the question is answered */
      const res=offered?[]:((await WB.getPending())||{}).results||[];
      const done=site.store.get('watch-applied')||[], seen=new Set(done), ack=[]; let n=0;
      for(const r of res.slice().sort((a,b)=>(a.at||0)-(b.at||0))){            // oldest first, as they were solved
        if(!r||!r.rid) continue;
        if(!seen.has(r.rid)){ const s=WatchSets.src[r.type]; if(!s) continue;   // a type this site doesn't know stays pending
          try{ await s.apply(r) }catch(e){ console.error('[native] watch result',r,e); continue }   // tried again next time
          /* the id is kept at once, result by result (27 Nov 2026, roadmap #272: it was kept after the whole batch, so a
             page killed mid-way recorded those results again the next time) */
          seen.add(r.rid); done.push(r.rid); n++; site.store.put('watch-applied',done.slice(-LEDGER)) }
        ack.push(r.rid) }
      if(ack.length) await WB.ack({rids:ack});
      let sent=false;
      /* no state from an empty iPhone (27 Nov 2026, roadmap #272): the app reinstalled, or the storage cleared with the
         restore offer still open, sent an empty state and the watch's confirmed progress was replaced by nothing */
      if(wstate&&wstate.paired&&wstate.installed&&!offered&&!site.isEmpty()){ const r=await WB.sendState({json:JSON.stringify(await buildState())}); sent=!!(r&&r.sent) }
      wlast={at:Date.now(),recorded:n,sent,recAt:n?Date.now():(wlast&&wlast.recAt)||null,recN:n||(wlast&&wlast.recN)||0};
      if(n){ dirty=true; soon(2000) }
    }catch(e){ console.error('[native] watch sync',e) }
    finally{ wbusy=false; render(); if(wagain){ wagain=false; setTimeout(watchSync,1000) } }
  }
  /* ---- the watch's history (option B, his call, 3 Dec 2026). A state with fewer rated games than the watch has (this
     device's app reinstalled, its progress reset, or an older backup restored) makes the watch keep a copy and send its
     whole progress back (WatchBridge: a "history" event, getHistory, clearHistory). Nothing is taken without asking:
     "Bring them in" merges each set's records (a record this device lacks, or has older, becomes the watch's; nothing
     newer is touched) and takes the watch's rating where it counts more games (each set's WatchSets merge); "No" forgets
     it, as a Reset means to, and the watch takes this device's progress at the next sync. ---- */
  let hbusy=false;
  function mergeHistory(h,dry){ let n=0;
    for(const k in WatchSets.src){ const s=WatchSets.src[k]; if(typeof s.merge==='function') try{ n+=s.merge(h,dry)||0 }catch(e){ console.error('[native] watch history',k,e) } }
    return n }
  async function watchHistory(){
    if(!app||!WB||typeof WB.getHistory!=='function'||hbusy||offered) return; hbusy=true;
    try{
      const h=((await WB.getHistory())||{}).history;
      if(!h||h.kind!=='history'||!h.recs) return;
      const n=mergeHistory(h,true);
      if(!n){ await WB.clearHistory(); return }
      await new Promise(done=>whenFree(()=>sheet(`<h2>Bring in your watch’s progress?</h2><p>Your Apple Watch has ${esc(plural(n,'result','results'))} this ${esc(dev.name)} doesn’t. Was the app reinstalled, or its progress reset?</p><p class="note">Bring them in: they join your progress here, and the watch keeps them. No: this ${esc(dev.name)}’s progress stays as it is, and the watch follows it (it keeps a copy).</p>`,
        [['Bring them in','yes'],['No','no']],async a=>{
          try{ if(a==='yes'){ mergeHistory(h,false); dirty=true; soon(2000) } await WB.clearHistory() }catch(e){ console.error('[native] watch history',e) }
          done(); watchSync() })));
    }catch(e){ console.error('[native] watch history',e) }
    finally{ hbusy=false }
  }
  /* which device: asked once at start, before the first card names it */
  async function detect(){
    if(!WB) return;
    try{ const s=await WB.status(); if(s) wstate=s;
      if(s&&s.device==='pad') dev={kind:'pad',name:'iPad',watch:false,vibrate:false} }catch(e){}
    document.documentElement.classList.toggle('on-ipad',dev.kind==='pad') }
  function watchLine(){
    if(!WB||!dev.watch||(wstate&&wstate.supported===false)) return '';
    const s=wstate, l=wlast;
    const st=!s?'Checking…':!s.paired?'No Apple Watch is paired with this iPhone.':!s.installed?`${esc(site.name)} isn’t on your Apple Watch yet: install it from the Watch app on this iPhone.`
      :[l&&l.recN?`Recorded ${plural(l.recN,'result','results')} from the watch at ${clock(l.recAt)}.`:'',l&&l.sent?`Sent your progress at ${clock(l.at)}.`:'Ready.'].filter(Boolean).join(' ');
    return `<div class="setrow"><div><div class="setname">Apple Watch</div><div class="note" id="ap-watch">${st}</div></div>
      <div><button type="button" class="btn sm" id="ap-wsync">Sync now</button></div></div>` }

  /* ---- the backup (docs/01-design.md §2.6): iOS may clear a web view's storage when the phone is short of space, so
     after each session the whole progress export is written to the app's Documents folder, which shows in the Files app
     (On My iPhone, or On My iPad → the app) and goes into the device's own backups. Never written while the progress is empty, so an
     emptied store can't overwrite a good backup. ---- */
  /* 27 Nov 2026 (roadmap #270): the one file was overwritten in place (the plugin doesn't write atomically), so the app
     killed mid-write left a backup that couldn't be read, and damaged progress overwrote the good copy. Now:
       1. the export is written to a hidden file next to it (".… backup.tmp") and read back: it must parse and match;
       2. once a day, the file it replaces is kept as a dated copy ("… backup (2026-11-26).json"), the last 5 kept;
       3. then the old file is removed and the new one takes its name.
     Reading tries the backup, then the hidden file (a write that stopped between 3's two steps), then the newest dated
     copy. The name is fixed by the site (site.backupFile), so renaming the app later won't lose it. It is also written
     every 5 minutes while the app is open and something changed, not only when the app is left. */
  const FS=P.Filesystem, DOCS='DOCUMENTS', KEEP=5;
  let dirty=false, lastBackup=0, backupAt=null, offered=false, writing=false;
  const backupName=()=>site.backupFile||site.name+' backup.json';
  const stem=()=>backupName().replace(/\.json$/,'');
  const tmpName=()=>'.'+stem()+'.tmp';
  const dayName=d=>`${stem()} (${d}).json`;
  const DAYRX=()=>new RegExp('^'+stem().replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+' \\((\\d{4}-\\d\\d-\\d\\d)\\)\\.json$');
  async function listDays(){ try{ const r=await FS.readdir({path:'',directory:DOCS}); const rx=DAYRX();
    return ((r&&r.files)||[]).map(f=>typeof f==='string'?f:f.name).map(n=>{ const m=rx.exec(n||''); return m?{n,d:m[1]}:null }).filter(Boolean).sort((a,b)=>a.d<b.d?1:-1) }catch(e){ return [] } }
  async function readJson(path){ try{ const r=await FS.readFile({path,directory:DOCS,encoding:'utf8'}); const j=JSON.parse(r.data); return j&&typeof j==='object'?j:null }catch(e){ return null } }
  async function backup(force){
    if(!app||!FS||site.isEmpty()||offered||writing) return false;
    if(!force&&(!dirty||Date.now()-lastBackup<60e3)) return false;
    writing=true;
    try{
      const data=JSON.stringify(site.exportAll()), main=backupName(), tmp=tmpName();
      await FS.writeFile({path:tmp,data,directory:DOCS,encoding:'utf8'});
      const back=await FS.readFile({path:tmp,directory:DOCS,encoding:'utf8'}).catch(()=>null);
      if(!back||back.data!==data) throw new Error('the backup did not read back the same');
      const today=Due.day(Date.now()), old=await readJson(main), days=await listDays();
      if(old&&!days.some(x=>x.d===today)){ const d=old._t?Due.day(old._t):today;
        if(!days.some(x=>x.d===d)) await FS.copy({from:main,to:dayName(d),directory:DOCS,toDirectory:DOCS}).catch(()=>{}) }
      for(const x of (await listDays()).slice(KEEP)) await FS.deleteFile({path:x.n,directory:DOCS}).catch(()=>{});
      if(old) await FS.deleteFile({path:main,directory:DOCS}).catch(()=>{});
      await FS.rename({from:tmp,to:main,directory:DOCS,toDirectory:DOCS});
      dirty=false; lastBackup=Date.now(); backupAt=lastBackup; render(); return true
    }catch(e){ console.error('[native] backup',e); return false }
    finally{ writing=false }
  }
  async function readBackup(){
    if(!FS) return null;
    const a=await readJson(backupName()); if(a) return a;
    const b=await readJson(tmpName()); if(b) return b;
    for(const x of await listDays()){ const c=await readJson(x.n); if(c) return c }
    return null;
  }
  /* at start: an empty store and a backup on disk -> offer to restore it (sketch P4). "Start fresh" keeps the old backup
     under a dated name instead of letting the next backup overwrite it. */
  async function offerRestore(){
    if(!site.isEmpty()) return;
    const b=await readBackup(); if(!b) return;
    offered=true;
    const when=b._t?new Date(b._t):null;
    sheet(`<h2>Restore your progress?</h2><p>Your progress on this ${dev.name} is empty, but there is a backup${when?` from ${esc(when.toLocaleDateString([], {weekday:'short',day:'numeric',month:'short'}))}, ${esc(clock(when))}`:''} (${esc(site.describe(b))}).</p>`,
      [['Restore it','restore'],['Start fresh','fresh']],async a=>{
        if(a==='restore'){ offered=false; put(b); return }
        const stamp=Due.day(b._t||Date.now());
        try{ await FS.rename({from:backupName(),to:`${site.name} backup (before ${stamp}).json`,directory:DOCS,toDirectory:DOCS}) }catch(e){}
        offered=false; watchSync() });
  }

  /* ---- restoring a backup someone picked (Settings → Restore from a backup…, Progress → Import progress), 26 Nov 2026,
     roadmap #268: it replaced the progress key by key at once, with no question and no way back, so an old file silently
     replaced newer results. Now it asks first, saying when the backup was made and what it holds next to what is here;
     a copy of what is here is saved to Files before anything is replaced ("Think Ahead backup (before restore …).json");
     keys that could not be written are named; then the page reloads, so every tab reads the restored progress. ---- */
  const when=b=>{ const d=b&&b._t?new Date(b._t):null; return d&&!isNaN(d)?`${d.toLocaleDateString([], {day:'numeric',month:'short',year:'numeric'})}, ${clock(d)}`:'' };
  const fileStamp=()=>{ const d=new Date(), p=n=>String(n).padStart(2,'0'); return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}` };
  /* writes the backup's keys (site.restore -> {n, failed}, or importAll for an older site), then reloads */
  function put(b){
    let r; try{ r=site.restore?site.restore(b):{n:site.importAll(b),failed:[]} }catch(e){ alertSheet('That file is not a progress backup.'); return false }
    if(!r.failed.length){ api.reloadPage(); return true }
    sheet(`<p>Restored ${esc(plural(r.n,'entry','entries'))}, but ${esc(plural(r.failed.length,'entry','entries'))} could not be written (the ${esc(dev.name)}’s storage for the app may be full): ${esc(r.failed.join(', '))}.</p>`,
      [['OK','ok']],()=>api.reloadPage());
    return true }
  async function restore(b){
    if(!app||!site) return false;
    if(!b||typeof b!=='object'||Array.isArray(b)){ alertSheet('That file is not a progress backup.'); return false }
    const empty=site.isEmpty(), now=empty?null:site.exportAll(), copy=`${site.name} backup (before restore ${fileStamp()}).json`;
    return new Promise(res=>{
      sheet(`<h2>Restore this backup?</h2><p>The backup${when(b)?` is from ${esc(when(b))} and`:''} holds ${esc(site.describe(b))}.</p>
        <p>On this ${esc(dev.name)} now: ${empty?'no progress yet':esc(site.describe(now))}.${empty?'':` A copy of it is saved to Files first (${esc(copy)}).`}</p>
        <p class="note">Restoring replaces what is here with what is in the backup.</p>`,
        [['Restore','restore'],['Cancel','cancel']],async a=>{
          if(a!=='restore') return res(false);
          if(now){ try{ await FS.writeFile({path:copy,data:JSON.stringify(now),directory:DOCS,encoding:'utf8'}) }
            catch(e){ alertSheet('Your progress could not be copied to Files first, so nothing was restored.'); return res(false) } }
          res(put(b)) }) }) }

  /* ---- files and pages the web view can't handle by itself (26 Nov 2026, roadmap #267) ----
     saveFile: a download (a Blob and <a download>) does nothing in the app: the web view has no downloads. The file is
     written to the app's Documents folder instead, which the Files app shows (On My iPhone → Think Ahead); returns where.
     openExternal: a window opened after an await (Review on Lichess imports the game first) is blocked in the app; a
     plain navigation to another site is handed to Safari by Capacitor, so that is used instead.
     print: window.print() does nothing in the app's web view; the app's WatchBridge.print() shows iOS's print sheet
     (AirPrint, or Save to Files as a PDF) for the page as it prints. canPrint says whether this app has it. */
  async function saveFile(name,text){
    if(!app||!FS) return null;
    await FS.writeFile({path:name,data:text,directory:DOCS,encoding:'utf8'});
    return `Files → On My ${dev.name} → ${site?site.name:''}` }
  function openExternal(url){
    if(!app||!/^https:\/\//.test(String(url))) return false;
    api.go(url); return true }
  const canPrint=()=>!!(app&&WB&&typeof WB.print==='function');
  /* share (28 Nov 2026, roadmap #34): iOS's share sheet for a file the page made (a game's PGN): AirDrop, Messages,
     Mail, Save to Files, another chess app. canShare says whether this app has it. */
  const canShare=()=>!!(app&&WB&&typeof WB.share==='function');
  async function share(name,text){ if(!canShare()) return false; try{ const r=await WB.share({name,text:String(text)}); return !!(r&&r.shared) }catch(e){ console.error('[native] share',e); return false } }

  /* ---- what iOS hands the app (28 Nov 2026, roadmap #34): a .pgn opened from Files, Mail, AirDrop or another app's
     share sheet, and the widget's links (thinkahead://open#drills). The app keeps them until this page takes them
     (WatchBridge.incoming), so a file that started the app waits for the page. A PGN asks where it goes: the site's
     site.pgn targets ({label, open(text, name)}); the page itself reads it there as it reads a chosen file. ---- */
  const gamesIn=t=>{ const n=(String(t).match(/^\s*\[Event\s/gm)||[]).length; return n>1?plural(n,'game','games'):'one game' };
  function whenFree(f,tries=40){ if(!document.getElementById('app-sheet')||tries<=0) f(); else setTimeout(()=>whenFree(f,tries-1),500) }
  function openPgn(text,name){
    const to=(site&&site.pgn)||[];
    if(!to.length) return;
    whenFree(()=>sheet(`<h2>Open ${esc(name||'this PGN file')}?</h2><p>It holds ${esc(gamesIn(text))}. Where should it go?</p><p class="note">It stays on this ${esc(dev.name)}.</p>`,
      to.map((t,i)=>[t.label,'t'+i]).concat([['Cancel','cancel']]),a=>{
        const t=to[+String(a).slice(1)]; if(!t||a==='cancel') return;
        try{ t.open(text,name||'file.pgn') }catch(e){ console.error('[native] pgn',e); alertSheet('That file could not be opened there.') } })) }
  function take(items){
    for(const it of items||[]){
      if(!it||typeof it!=='object') continue;
      if(it.kind==='open'&&/^#[a-z]+$/.test(it.hash||'')) location.hash=it.hash;
      else if(it.kind==='puzzle'&&/^[A-Za-z0-9]{1,16}$/.test(it.id||'')&&site&&typeof site.openPuzzle==='function') site.openPuzzle(it.id);
      else if(it.kind==='pgn'&&typeof it.text==='string') openPgn(it.text,String(it.name||'').slice(0,120));
      else if(it.kind==='pgn-error') whenFree(()=>alertSheet(`${it.name?it.name+' could':'That file could'}n’t be read as a PGN file.`)) } }
  async function incoming(){ if(!app||!WB||typeof WB.incoming!=='function') return; try{ const r=await WB.incoming(); take(r&&r.items) }catch(e){ console.error('[native] incoming',e) } }
  async function print(){ if(!canPrint()) return false; try{ const r=await WB.print(); return !!(r&&r.printed) }catch(e){ console.error('[native] print',e); return false } }

  /* ---- sheets: the first-launch card, the reminder question, the restore offer (in the app only) ---- */
  function sheet(html,buttons,done){
    const m=document.createElement('div'); m.className='modal'; m.id='app-sheet'; m.setAttribute('role','dialog'); m.setAttribute('aria-modal','true');
    m.innerHTML=`<div class="card">${html}<div class="btns" style="margin-top:14px">${buttons.map(([l,a],i)=>`<button type="button" class="btn${i?'':' primary'}" data-a="${a}">${esc(l)}</button>`).join('')}</div></div>`;
    m.addEventListener('click',e=>{ const b=e.target.closest('button[data-a]'); if(!b) return; m.remove(); done&&done(b.dataset.a) });
    document.body.appendChild(m); const f=m.querySelector('button'); if(f) f.focus();
    return m }
  const alertSheet=t=>sheet(`<p>${esc(t)}</p>`,[['OK','ok']]);
  function welcome(){
    if(cfg.welcomed) return; cfg.welcomed=true; save();
    const lines=typeof site.welcome==='function'?site.welcome(Object.assign({},dev)):site.welcome;
    /* a site with a welcome of its own on the page shows the lines there (site.welcomeInline(lines) -> true): one welcome, not two */
    if(typeof site.welcomeInline==='function'&&site.welcomeInline(lines)) return;
    sheet(`<h2>Welcome to ${esc(site.name)}</h2><ul style="padding-left:18px;margin:8px 0">${lines.map(t=>`<li>${esc(t)}</li>`).join('')}</ul>`,[['Get started','ok']]) }
  /* the notification permission is asked in context, once: after the first few results (or when the reminder is turned
     on in Settings), never at launch */
  let changes=0;
  function changed(){
    dirty=true; changes++;
    if(changes===3&&!cfg.asked&&cfg.remind&&!document.getElementById('app-sheet')) setTimeout(askReminder,1500) }
  async function askReminder(){
    if(cfg.asked||document.getElementById('app-sheet')) return;
    if(await permission(false)!=='prompt'){ cfg.asked=true; save(); soon(0); return }
    sheet(`<p>Want a reminder at ${esc(clockOf(cfg.time))} on days when reviews are due?</p>`,[['Remind me','yes'],['Not now','no']],async a=>{
      cfg.asked=true; if(a==='yes') perm=await permission(true); else cfg.remind=false; save(); render(); soon(0) }) }
  const clockOf=t=>{ const [h,m]=String(t).split(':').map(Number), d=new Date(); d.setHours(h||0,m||0,0,0); return clock(d) };

  /* ---- the Settings card (only in the app; sketch P2) ---- */
  const fmt=at=>{ const d=new Date(at), days=Math.round((Due.sod(at)-Due.sod(Date.now()))/864e5);
    return (days===0?'today':days===1?'tomorrow':d.toLocaleDateString([], {weekday:'long'}))+' at '+clock(at) };
  function render(){
    const box=document.getElementById('appbox'); if(!box||!app||!site) return; box.hidden=false;
    const seg=(k,opts)=>`<div class="seg" role="group" aria-labelledby="ap-${k}">${opts.map(([v,l])=>`<button type="button" data-ak="${k}" data-v='${JSON.stringify(v)}' aria-pressed="${cfg[k]===v}">${l}</button>`).join('')}</div>`;
    const state=!cfg.remind?'Off.':perm==='denied'?`Notifications are off for ${esc(site.name)}: turn them on in Settings → Notifications → ${esc(site.name)}.`:perm!=='granted'?'You’ll be asked to allow notifications.'
      :next?`Next: ${fmt(next.at)}. ${esc(next.m.title)}: ${esc(next.m.body)}.`:'Nothing comes due in the next 7 days, so no reminder is set.';
    box.innerHTML=`<h2>${dev.name} app</h2><p class="note">These stay on this ${dev.name}.</p>
      ${dev.vibrate?`<div class="setrow"><div><div class="setname" id="ap-haptics">Vibrate on right and wrong moves</div><div class="note">A light tap for a right move, a buzz for a wrong one.</div></div>${seg('haptics',[[true,'On'],[false,'Off']])}</div>`:''}
      <div class="setrow"><div><div class="setname" id="ap-remind">Review reminder</div><div class="note" id="ap-state">${state}</div></div>
        <div>${seg('remind',[[true,'On'],[false,'Off']])}<input type="time" id="ap-time" value="${esc(cfg.time)}" aria-label="Reminder time" style="margin-top:8px;border:1px solid var(--line);border-radius:var(--radius);padding:7px 9px;background:var(--white);color:inherit;font:inherit"${cfg.remind?'':' disabled'}></div></div>
      <div class="btns" style="margin-top:12px"><button type="button" class="btn" id="ap-test">Send a test reminder in 5 seconds</button></div>
      ${watchLine()}
      ${FS?`<div class="setrow"><div><div class="setname">Backup</div><div class="note" id="ap-backup">${backupAt?`Saved to Files at ${clock(backupAt)}.`:'Saved to Files after each session (On My '+dev.name+' → '+esc(site.name)+').'}${canSaveTo()?' Back up now also lets you save a copy where you choose, such as iCloud Drive.':''}</div></div>
        <div class="btns"><button type="button" class="btn sm" id="ap-bnow">Back up now</button><button type="button" class="btn sm" id="ap-brestore">Restore from a backup…</button></div></div>`:''}
      ${site.about?`<p class="note" style="margin-top:12px"><a href="${esc(site.about)}">About, privacy and licences</a></p>`:''}`;
  }
  /* Back up now (roadmap #199, his device test: he copied the backup to iCloud Drive by hand): the usual backup in the
     app's own Files folder, then iOS's Save to sheet for a copy wherever he picks (iCloud Drive, another app's folder).
     Cancel keeps just the usual backup. An older app without WatchBridge.saveTo makes the usual backup only. */
  const canSaveTo=()=>!!(app&&WB&&typeof WB.saveTo==='function');
  async function backupNow(){
    await backup(true);
    if(!canSaveTo()||site.isEmpty()) return;
    try{
      const r=await WB.saveTo({name:backupName(),text:JSON.stringify(site.exportAll())});
      const note=document.getElementById('ap-backup');
      if(r&&r.saved&&note) note.textContent=`Saved to Files at ${clock(Date.now())}, and a copy to ${r.folder||'the place you picked'}.`;
    }catch(e){ console.error('[native] saveTo',e) }
  }
  /* asking for an App Store rating (roadmap #481): after the 5th day whose whole Today session got done (the site calls
     sessionDone() when it does), a moment after, never mid-puzzle. iOS decides whether the prompt shows (at most 3 times
     a year, never in TestFlight); this asks again only 120 days after the last time. Counted on this device only. */
  const RATE_DAYS=5, RATE_AGAIN=120*864e5;
  function sessionDone(){
    if(!app||!cfg||!WB||typeof WB.requestReview!=='function') return false;
    const day=Due.day(Date.now());
    if(cfg.doneLast===day) return false;
    cfg.doneLast=day; cfg.doneDays=(cfg.doneDays|0)+1; save();
    if(cfg.doneDays<RATE_DAYS||(cfg.rateAsked&&Date.now()-cfg.rateAsked<RATE_AGAIN)) return false;
    cfg.rateAsked=Date.now(); save();
    setTimeout(()=>{ if(!document.hidden){ try{ WB.requestReview() }catch(e){} } },1500);
    return true }
  function pickBackup(){
    const f=document.createElement('input'); f.type='file'; f.accept='application/json,.json';
    f.onchange=()=>{ const x=f.files&&f.files[0]; if(!x) return; x.text().then(t=>restore(JSON.parse(t))).catch(()=>alertSheet('That file is not a progress backup.')) };
    f.click() }
  function wire(){
    const box=document.getElementById('appbox'); if(!box) return;
    box.addEventListener('click',async e=>{
      const b=e.target.closest('button[data-ak]');
      if(b){ cfg[b.dataset.ak]=JSON.parse(b.dataset.v); save(); if(b.dataset.ak==='haptics'&&cfg.haptics){ lastBuzz=0; verdict('good') }
        if(b.dataset.ak==='remind'&&cfg.remind){ cfg.asked=true; save(); perm=await permission(true) } render(); soon(0); return }
      if(e.target.id==='ap-test') test();
      if(e.target.id==='ap-wsync') watchSync();
      if(e.target.id==='ap-bnow') backupNow();
      if(e.target.id==='ap-brestore') pickBackup() });
    box.addEventListener('change',e=>{ if(e.target.id==='ap-time'&&/^\d\d:\d\d$/.test(e.target.value)){ cfg.time=e.target.value; save(); soon(0) } });
  }

  /* site = {
       name        the app's name ('Think Ahead')
       cfgKey      localStorage key for these device settings (not part of the progress export: they are about this phone)
       store       {get(key), put(key, value)}: the progress store (the ledger of recorded watch results lives there)
       exportAll() -> the progress export; importAll(obj) -> entries restored; isEmpty() -> no progress yet;
       restore(obj) -> {n, failed: [keys not written]} (optional; else importAll, and nothing is reported);
       describe(export) -> a short summary for the restore offer ('512 puzzles, 3 repertoires')
       reminder    [{k: a Due key, one, many, hash}]: the parts of the reminder, in order
       welcome     the first-launch card's lines, or a function (device) -> lines; device = {kind: 'phone' | 'pad',
                   name: 'iPhone' | 'iPad', watch, vibrate}
       welcomeInline(lines) -> true when the site showed them in its own welcome on the page (optional; else a sheet)
       about       the link to the About page (optional)
       pgn         [{label, open(text, name)}]: where a .pgn opened in the app can go, in order (optional; roadmap #34) } */
  function start(s){
    site=s; cfg=Object.assign({},DEF);
    try{ Object.assign(cfg,JSON.parse(localStorage.getItem(site.cfgKey)||'{}')) }catch(e){}
    if(!app) return;
    document.documentElement.classList.add('in-app');
    const go=async()=>{
      wire(); await detect(); render();
      /* a tap on a reminder opens the page it names (iOS keeps the tap until this listener is added: a cold start works) */
      try{ P.LocalNotifications&&P.LocalNotifications.addListener('localNotificationActionPerformed',a=>{ const h=a&&a.notification&&a.notification.extra&&a.notification.extra.hash; if(h&&/^#[a-z]+$/.test(h)) location.hash=h }) }catch(e){}
      offerRestoreDone=offerRestore().then(()=>{ if(!offered) welcome() });
      setTimeout(plan,3000);
      /* leaving the app (a session ends): back up and redo the reminder plan; coming back: redo it a little later */
      document.addEventListener('visibilitychange',()=>{ if(document.hidden){ clearTimeout(timer); backup(); plan() } else soon(5000) });
      setInterval(()=>{ if(!document.hidden&&dirty) backup() },5*60e3);   /* every 5 minutes too, while something changed (roadmap #270) */
      if(WB){ let wt=0; const wsoon=ms=>{ clearTimeout(wt); wt=setTimeout(watchSync,ms) };
        setTimeout(watchSync,4000);
        document.addEventListener('visibilitychange',()=>{ if(!document.hidden) wsoon(3000) });
        try{ WB.addListener('results',()=>wsoon(1000)) }catch(e){}
        try{ WB.addListener('watch',a=>{ if(a&&a.installed) wsoon(1000) }) }catch(e){}   // a watch app just installed: send it the progress (app 23 Nov 2026)
        /* a file or a widget's link (roadmap #34): what waited from the start, after the restore offer, then each new one */
        offerRestoreDone.then(incoming);
        offerRestoreDone.then(watchHistory);   // a history that came while the app was closed (option B)
        try{ WB.addListener('history',()=>watchHistory()) }catch(e){}
        try{ WB.addListener('incoming',()=>incoming()) }catch(e){} }
    };
    if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',go); else go();
  }
  const api={app,start,verdict,plan,message,watchSync,watchHistory,buildState,backup,backupNow,sessionDone,changed,askReminder,restore,saveFile,openExternal,print,canPrint,
    glance,sendGlance,share,canShare,incoming,take,get cfg(){ return Object.assign({},cfg) },
    get device(){ return dev.kind },
    reloadPage:()=>location.reload(), go:u=>{ location.href=u }};   /* replaceable in tests (jsdom can't reload or navigate) */
  return api;
})();
