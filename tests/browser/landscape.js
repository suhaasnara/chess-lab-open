/* Think Ahead — a phone on its side (roadmap CLR-395), checked in a real browser (Playwright; Firefox, Chromium and WebKit in CI).
     node tests/browser/landscape.js <firefox|chromium|webkit> [outDir]
   1  At 852x393 (an iPhone 15 on its side) and 667x375 (an SE): on every board page the board is a left column, at least
      220 px, below the tab row and above the bottom bar, with the page's other parts beside it; it stays put while they
      scroll; nothing scrolls sideways.
   2  Upright (390x844) the layout is the old one: the board full width.
   3  iPads (1024x768, 1180x820 and upright) are untouched: the short-window rules are off and the board is at least 400 px.
   Exit code 1 when a check fails. Screenshots: out/<browser>/landscape/. */
'use strict';
const http=require('http'), fs=require('fs'), path=require('path');
const {chromium,firefox,webkit}=require('playwright');
const BROWSER=process.argv[2]||'chromium';
const OUT=path.resolve(process.argv[3]||path.join(__dirname,'out',BROWSER,'landscape'));
const SITE=path.join(__dirname,'..','..','site');
fs.mkdirSync(OUT,{recursive:true});
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json',
  '.wasm':'application/wasm','.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8'};
function serve(){ return new Promise(res=>{ const srv=http.createServer((req,rsp)=>{
  let p=decodeURIComponent(req.url.split('?')[0].split('#')[0]); if(p.endsWith('/')) p+='index.html';
  const f=path.join(SITE,path.normalize(p).replace(/^(\.\.[/\\])+/,''));
  if(!f.startsWith(SITE)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){ rsp.writeHead(404); rsp.end('not found'); return }
  rsp.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'}); fs.createReadStream(f).pipe(rsp) });
  srv.listen(0,'127.0.0.1',()=>res(srv)) }) }
let failed=0; const check=(name,ok,detail='')=>{ if(!ok) failed++; console.log((ok?'  ok   ':'  FAIL ')+name+(detail?' — '+detail:'')) };
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

/* every board page, and how to get a position on its board */
const PAGES=[['Today','#today'],['Openings','#openings'],['Tactics','#tactics'],['Drills','#drills'],['Blunder check','#blundercheck'],['Play','#play'],
  ['Guess the move','#guess',async p=>{ await p.click('#g-start'); await sleep(1500) }],['Calculation','#calc',async p=>{ await p.click('#cc-start'); await sleep(1500) }],
  ['Blind tactics','#blind'],['Endgames','#endgames']];
/* Runs in the page: where the board is, the bar's top, the right column's left edge, any sideways scroll */
const MEASURE=`(()=>{ const sec=document.querySelector('main section:not([hidden])'); const b=sec&&[...sec.querySelectorAll('.board')].find(x=>x.offsetParent); if(!b) return null;
  const r=b.getBoundingClientRect(), wrap=b.closest('.boardwrap'), nav=document.documentElement.classList.contains('navhid')?{bottom:0}:document.querySelector('nav.tabs').getBoundingClientRect();
  const bar=[...document.querySelectorAll('.bbar')].find(x=>x.offsetParent&&getComputedStyle(x).position==='fixed'), br=bar&&bar.getBoundingClientRect();
  const right=[...sec.querySelectorAll('.side>*,.tvleft>*,.list,.opick,#o-side,.oright')].filter(e=>e.offsetParent&&e.getBoundingClientRect().width>40&&!e.contains(b)).map(e=>e.getBoundingClientRect());
  return {left:r.left,top:r.top,w:r.width,bottom:r.bottom,barTop:br?br.top:innerHeight,navBottom:nav.bottom,sticky:wrap?getComputedStyle(wrap).position:'',
    rightMin:right.length?Math.min(...right.map(q=>q.left)):null,over:document.documentElement.scrollWidth-document.documentElement.clientWidth,H:innerHeight} })()`;

(async()=>{
  const srv=await serve(), base=`http://127.0.0.1:${srv.address().port}/`;
  const browser=await ({chromium,firefox,webkit})[BROWSER].launch(); const errors=[];
  const open=async(vw,vh,hash)=>{ const ctx=await browser.newContext({viewport:{width:vw,height:vh},hasTouch:true,isMobile:BROWSER!=='firefox'});
    const page=await ctx.newPage(); page.on('pageerror',e=>errors.push('pageerror: '+(e&&e.message||e)));
    await page.goto(base+hash,{waitUntil:'load'}); await page.evaluate(()=>document.body.classList.add('welcomed')); await sleep(900); return page };
  console.log(`== landscape in ${BROWSER} ${browser.version()}`);

  /* 1: a phone on its side (roadmap CLR-395): the board is a left column sized to the height, never under the bottom bar,
        the rest beside it, and it stays put while that scrolls */
  for(const [size,vw,vh] of [['iPhone 15 on its side',852,393],['iPhone SE on its side',667,375]]){
    for(const [name,hash,prep] of PAGES){
      const page=await open(vw,vh,hash); if(prep){ await prep(page); await page.evaluate(()=>scrollTo(0,0)); await sleep(300) }
      if(hash==='#today') await page.evaluate(()=>{ const b=document.querySelector('#today .board'); b&&b.scrollIntoView({block:'start'}) });
      await sleep(300); const m=await page.evaluate(MEASURE); const p=[];
      if(!m) p.push('no board');
      else { if(m.left>40) p.push('board not on the left ('+Math.round(m.left)+')'); if(m.w<220) p.push('board only '+Math.round(m.w)+' px');
        if(m.bottom>m.barTop+0.5) p.push('board runs under the bar ('+Math.round(m.bottom)+' > '+Math.round(m.barTop)+')'); if(m.top<m.navBottom-0.5) p.push('board under the tab row');
        if(m.sticky!=='sticky') p.push('board column is '+m.sticky); if(m.rightMin==null||m.rightMin<m.left+m.w) p.push('nothing beside the board ('+m.rightMin+')');
        if(m.over>1) p.push('page scrolls sideways by '+m.over) }
      await page.screenshot({path:path.join(OUT,`${vw}x${vh}-${hash.slice(1)}.png`)});
      /* scrolled within the page's own grid (further down, the footer takes it away, as any page's end does) */
      const room=m?await page.evaluate(()=>{ const b=[...document.querySelectorAll('main section:not([hidden]) .board')].find(x=>x.offsetParent), g=b&&b.closest('.tv,.tv3,.tvplay,.otrain');
        const c=b.closest('.boardwrap')||b; return g?Math.min(360,g.getBoundingClientRect().bottom-c.getBoundingClientRect().bottom-4,document.documentElement.scrollHeight-innerHeight-scrollY):0 }):0;
      if(m&&room>40){ await page.evaluate(y=>scrollBy(0,y),room); await sleep(350); const n=await page.evaluate(MEASURE);
        if(n&&(n.top<n.navBottom-0.5||n.top>m.top+1)) p.push('board moved when the page scrolled ('+Math.round(m.top)+' → '+Math.round(n.top)+')') }
      check(`${size} (${vw}x${vh}): ${name}`,!p.length,p.join('; ')); await page.context().close() } }

  /* 2: upright, nothing changes: the board is full width, above the rest */
  for(const [name,hash] of [['Tactics','#tactics'],['Openings','#openings']]){
    const page=await open(390,844,hash); const m=await page.evaluate(MEASURE);
    check(`upright phone (390x844): ${name} keeps the one-column layout`,m&&m.w>330&&m.sticky!=='sticky'||m&&m.sticky==='sticky'&&m.w>330,m&&JSON.stringify({w:Math.round(m.w),sticky:m.sticky}));
    await page.context().close() }

  /* 3: iPads (768 px tall and more, either way up) keep their own layouts: the short-window rules are off, the board is big */
  for(const [vw,vh] of [[1024,768],[1180,820],[768,1024],[820,1180]]){
    const page=await open(vw,vh,'#tactics'); const m=await page.evaluate(MEASURE), on=await page.evaluate(()=>matchMedia('(orientation:landscape) and (max-height:499.98px)').matches);
    check(`iPad (${vw}x${vh}): Tactics keeps the iPad layout`,!on&&m&&m.w>=400,JSON.stringify({short:on,w:m&&Math.round(m.w)})); await page.context().close() }

  check('no page errors',!errors.length,errors.slice(0,3).join(' | '));
  await browser.close(); srv.close();
  console.log(failed?`\n${failed} check(s) FAILED`:'\nAll landscape checks passed.'); process.exit(failed?1:0);
})();
