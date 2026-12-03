/* Think Ahead — the Content-Security-Policy in a real browser (3 Dec 2026, deep review).
     node tests/browser/csp.js <chromium|firefox|webkit>
   Opens every tab and records any securitypolicyviolation; runs the engine (Stockfish 18, WebAssembly) under the policy; fetches each outside service the
   Privacy answer names, so a host missing from connect-src shows up. Exit code 1 when a check fails. */
'use strict';
const http=require('http'), fs=require('fs'), path=require('path');
const {chromium,firefox,webkit}=require('playwright');
const BROWSER=process.argv[2]||'chromium', SITE=path.join(__dirname,'..','..','site');
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.wasm':'application/wasm','.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png','.woff2':'font/woff2'};
const srv=http.createServer((q,r)=>{ let p=decodeURIComponent(q.url.split('?')[0]); if(p.endsWith('/')) p+='index.html'; const f=path.join(SITE,path.normalize(p));
  if(!f.startsWith(SITE)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){ r.writeHead(404); r.end(); return } r.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'}); fs.createReadStream(f).pipe(r) });
let failed=0; const check=(n,ok,d='')=>{ if(!ok) failed++; console.log((ok?'  ok   ':'  FAIL ')+n+(d?' — '+d:'')) };
(async()=>{
  await new Promise(r=>srv.listen(0,'127.0.0.1',r)); const base=`http://127.0.0.1:${srv.address().port}/`;
  const browser=await {chromium,firefox,webkit}[BROWSER].launch(), page=await browser.newPage();
  const viol=[]; page.on('console',m=>{ if(/Content Security Policy|Refused to/i.test(m.text())) viol.push(m.text().slice(0,200)) });
  await page.addInitScript(()=>{ window.__v=[]; document.addEventListener('securitypolicyviolation',e=>window.__v.push(e.violatedDirective+' '+e.blockedURI)) });
  await page.goto(base); await page.waitForTimeout(1500);
  check('the theme script ran (its hash is allowed)',await page.evaluate(()=>!!document.documentElement.dataset.theme));
  for(const t of ['today','openings','tactics','blind','calc','endgames','analyze','drills','blundercheck','gtm','play','players','watch','progress','settings','help']){
    await page.evaluate(v=>{ location.hash='#'+v },t); await page.waitForTimeout(700) }
  const run=async build=>page.evaluate(async b=>{ const e=EngineKit.create([b]); const r=await e.analyse('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',10,1,15000); return {name:e.name,why:e.why,move:r&&r[0]&&r[0].uci} },build);
  const a=await run(['Stockfish 18 lite',base+'sf/stockfish-18-lite-single.js',base+'sf/stockfish-18-lite-single.wasm',12000]);
  check('Stockfish 18 (WebAssembly) answers under the policy',!!a.move,JSON.stringify(a));
  const nets=await page.evaluate(async()=>{ const out={}; for(const u of ['https://lichess.org/api/user/lichess','https://tablebase.lichess.ovh/standard?fen=4k3/8/8/8/8/8/8/4K2R_w_K_-_0_1','https://api.chess.com/pub/player/hikaru','https://www.youtube.com/oembed?format=json&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DdQw4w9WgXcQ']){
    try{ const r=await fetch(u); out[u]=r.status }catch(e){ out[u]='blocked: '+e.message } } return out });
  /* judged by the policy, not the service: api.chess.com refuses headless browsers (it fails the same from a page with no
     policy), so a failed fetch only fails here when the browser reports a violation for that host */
  const v=await page.evaluate(()=>window.__v);
  for(const [u,s] of Object.entries(nets)){ const h=new URL(u).host, hit=[...v,...viol].some(x=>x.includes(h));
    check('connect-src allows '+h,!hit,typeof s==='number'?String(s):s+' (not the policy: the service refused)') }
  check('no policy violation on any tab',!v.length&&!viol.length,[...v,...viol].slice(0,6).join(' | '));
  await browser.close(); srv.close(); console.log(failed?`${failed} FAILED`:'All CSP checks passed'); process.exit(failed?1:0);
})().catch(e=>{ console.error(e); process.exit(2) });
