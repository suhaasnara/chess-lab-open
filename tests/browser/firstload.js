/* Think Ahead — what a first visit to Today costs (roadmap #400, 1 Dec 2026).
     node tests/browser/firstload.js [runs] [Mbps] [rttMs]
   Serves site/ gzipped (as GitHub Pages does), opens Today in a fresh Chromium profile on a throttled line (default
   40 Mbit/s down, 20 ms round trip), and reports, as the median of the runs: requests, bytes over the wire (gzipped),
   bytes unpacked, first contentful paint, and the time until Today lists its puzzles. Exit code 1 if Today shows no
   puzzle within 30 s. Not a pass/fail budget: a number to compare before and after a change. */
'use strict';
const http=require('http'), fs=require('fs'), path=require('path'), zlib=require('zlib');
const {chromium}=require('playwright');

const RUNS=+process.argv[2]||3, MBPS=+process.argv[3]||40, RTT=+process.argv[4]||20;
const SITE=path.join(__dirname,'..','..','site');
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json',
  '.wasm':'application/wasm','.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png','.txt':'text/plain; charset=utf-8'};
const ZIP=new Set(['.html','.js','.css','.json','.svg','.txt','.wasm']);
const cache=new Map();
function serve(){
  return new Promise(res=>{
    const srv=http.createServer((req,rsp)=>{
      let p=decodeURIComponent(req.url.split('?')[0].split('#')[0]); if(p.endsWith('/')) p+='index.html';
      const f=path.join(SITE,path.normalize(p).replace(/^(\.\.[/\\])+/,''));
      if(!f.startsWith(SITE)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){ rsp.writeHead(404); rsp.end('not found'); return }
      const ext=path.extname(f), h={'Content-Type':MIME[ext]||'application/octet-stream','Cache-Control':'no-store'};
      let body=fs.readFileSync(f);
      if(ZIP.has(ext)&&/gzip/.test(req.headers['accept-encoding']||'')){ if(!cache.has(f)) cache.set(f,zlib.gzipSync(body,{level:6})); body=cache.get(f); h['Content-Encoding']='gzip' }
      h['Content-Length']=body.length; rsp.writeHead(200,h); rsp.end(body);
    });
    srv.listen(0,'127.0.0.1',()=>res(srv));
  });
}
const med=a=>{ const s=[...a].sort((x,y)=>x-y); return s[Math.floor(s.length/2)] };
const kb=n=>(n/1024).toFixed(0)+' KB';

(async()=>{
  const srv=await serve(), base=`http://127.0.0.1:${srv.address().port}/`;
  const browser=await chromium.launch();
  const rows=[]; let bad=0;
  for(let i=0;i<RUNS;i++){
    const ctx=await browser.newContext({viewport:{width:1280,height:900}}), page=await ctx.newPage();
    const cdp=await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:RTT,downloadThroughput:MBPS*125000,uploadThroughput:MBPS*125000/4});
    const reqs=new Map(); let wire=0, raw=0;
    cdp.on('Network.requestWillBeSent',e=>reqs.set(e.requestId,e.request.url));
    cdp.on('Network.dataReceived',e=>{ raw+=e.dataLength });
    cdp.on('Network.loadingFinished',e=>{ wire+=e.encodedDataLength });
    const t0=Date.now();
    await page.goto(base,{waitUntil:'load'});
    const ok=await page.waitForFunction(()=>document.querySelectorAll('#td-list .drill[data-k^="puzzle:"]').length>0,null,{timeout:30000,polling:20}).then(()=>true,()=>false);
    const tPuz=Date.now()-t0;
    if(!ok) bad++;
    await page.waitForLoadState('networkidle').catch(()=>{});
    await new Promise(r=>setTimeout(r,500));
    const fcp=await page.evaluate(()=>{ const e=performance.getEntriesByName('first-contentful-paint')[0]; return e?Math.round(e.startTime):null });
    const big=[...reqs.values()].filter(u=>/\/data\//.test(u)).map(u=>u.replace(base,''));
    rows.push({requests:reqs.size,wire,raw,fcp,puzzles:ok?tPuz:null,data:big});
    console.log(`  run ${i+1}: ${reqs.size} requests, ${kb(wire)} over the wire (${kb(raw)} unpacked), first paint ${fcp} ms, puzzles listed ${ok?tPuz+' ms':'never'}`);
    await ctx.close();
  }
  await browser.close(); srv.close();
  const m=k=>med(rows.map(r=>r[k]).filter(v=>v!=null));
  console.log(`\nFirst visit to Today, ${MBPS} Mbit/s, ${RTT} ms RTT, median of ${RUNS}:`);
  console.log(`  requests ${m('requests')} · ${kb(m('wire'))} over the wire · ${kb(m('raw'))} unpacked · first paint ${m('fcp')} ms · puzzles listed ${m('puzzles')} ms`);
  console.log(`  data files: ${rows[0].data.join(', ')}`);
  process.exit(bad?1:0);
})();
