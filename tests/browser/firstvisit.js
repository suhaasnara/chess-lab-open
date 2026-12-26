/* Think Ahead — a first visit on a slow line (26 Dec 2026).
     node tests/browser/firstvisit.js <firefox|chromium|webkit>      (CHROME=<path> uses a local Chrome for chromium)
   Serves site/ itself, as slowly as each check needs, so it works in every engine (Chromium's own throttling doesn't
   reach the engine's worker):
   1. the page's scripts are asked for together, not one after the other (the Content-Security-Policy meta tag stops
      Chromium reading ahead; index.html preloads them);
   2. Today has a puzzle on the board, and a move on it counts;
   3. the engine starts although its download takes longer than the 12 s it used to be given. */
'use strict';
const http=require('http'), fs=require('fs'), path=require('path');
const pw=require('playwright');
const BR=process.argv[2]||'chromium', SITE=path.join(__dirname,'..','..','site');
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.wasm':'application/wasm','.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png','.woff2':'font/woff2'};
let bad=0; const ok=(c,t)=>{ console.log((c?'  ok   ':'  FAIL ')+t); if(!c) bad++ };
const WASM_S=15, DELAY=100;
let open=0, most=0, scripts=0;
const srv=http.createServer((q,r)=>{
  let p=decodeURIComponent(q.url.split('?')[0]); if(p.endsWith('/')) p+='index.html';
  const f=path.join(SITE,path.normalize(p)); if(!f.startsWith(SITE)||!fs.existsSync(f)){ r.writeHead(404); r.end(); return }
  const b=fs.readFileSync(f), ext=path.extname(f), head={'Content-Type':MIME[ext]||'application/octet-stream','Content-Length':b.length,'Cache-Control':'max-age=600'};
  if(ext==='.wasm'){ r.writeHead(200,head); let i=0; const n=WASM_S*10, step=Math.ceil(b.length/n);   /* evenly, over WASM_S seconds */
    const t=setInterval(()=>{ if(r.destroyed||i>=n){ clearInterval(t); if(!r.destroyed) r.end(); return } r.write(b.subarray(i*step,(i+1)*step)); i++ },100); return }
  const js=ext==='.js'&&!p.startsWith('/sf/')&&!/textsize/.test(p); if(js){ scripts++; open++; most=Math.max(most,open) }
  setTimeout(()=>{ if(js) open--; r.writeHead(200,head); r.end(b) },DELAY);
});
(async()=>{
  await new Promise(r=>srv.listen(0,'127.0.0.1',r)); const base=`http://127.0.0.1:${srv.address().port}/`;
  const br=await pw[BR].launch(process.env.CHROME&&BR==='chromium'?{executablePath:process.env.CHROME}:{});
  const pg=await (await br.newContext({viewport:{width:1280,height:900}})).newPage(); const errs=[]; pg.on('pageerror',e=>errs.push(String(e)));
  console.log(`${BR}: a first visit, every file ${DELAY} ms away`);
  await pg.goto(base,{waitUntil:'load'});
  ok(most>=4,`scripts download together (${most} at once, ${scripts} in all; one at a time before)`);
  const names=await pg.evaluate(()=>{ const n=performance.getEntriesByType('resource').map(e=>e.name).filter(x=>/\.js/.test(x)); return n.length-new Set(n).size });
  ok(names===0,'none of them twice');
  await pg.waitForFunction(()=>window.TacticsTab&&TacticsTab.state.cur&&[...document.querySelectorAll('#today .board')].some(b=>b.offsetParent&&b.querySelector('.sq')),null,{timeout:20000});
  const m=await pg.evaluate(()=>{ const s=TacticsTab.state, b=[...document.querySelectorAll('#today .board')].find(x=>x.offsetParent); b.id=b.id||'fv-board'; b.scrollIntoView({block:'center'}); return {u:s.cur.moves[s.step],f:s.g.fen(),id:b.id} });
  await pg.click(`#${m.id} [data-sq="${m.u.slice(0,2)}"]`); await pg.click(`#${m.id} [data-sq="${m.u.slice(2,4)}"]`);
  ok(await pg.waitForFunction(f=>TacticsTab.state.g.fen()!==f,m.f,{timeout:5000}).then(()=>true,()=>false),'Today\'s puzzle takes a move');
  const t0=Date.now(); await pg.evaluate(()=>{ location.hash='#play' });
  const st=await pg.waitForFunction(()=>SharedEngine.ready||SharedEngine.failed,null,{timeout:60000,polling:200}).then(()=>pg.evaluate(()=>({ready:SharedEngine.ready,why:SharedEngine.why})),()=>({ready:false,why:'nothing after 60 s'}));
  ok(st.ready,`the engine starts on a slow line (${((Date.now()-t0)/1000).toFixed(0)} s, a ${WASM_S} s download)${st.why?': '+st.why:''}`);
  const a=await pg.evaluate(()=>SharedEngine.analyse('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',8)); ok(!!(a&&a[0]&&a[0].uci),'and answers');
  ok(!errs.length,'no page errors'+(errs.length?': '+errs.join(' | '):''));
  await br.close(); srv.close(); console.log(bad?`${bad} FAILED`:'All passed.'); process.exit(bad?1:0);
})().catch(e=>{ console.error(e); process.exit(1) });
