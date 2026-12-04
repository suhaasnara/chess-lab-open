/* Think Ahead — the board with the keyboard (roadmap #293), in a real browser.
     node tests/browser/a11y.js <firefox|chromium|webkit>
   Tab reaches the board as one stop, the arrows walk the squares, Enter picks up and Space puts down, the focus stays on
   the board through the move and the reply, the live region says what happened, a mouse click doesn't take the arrows
   away from the page, and the squares' accessible names say what is on them. Exit code 1 when a check fails. */
'use strict';
const http=require('http'), fs=require('fs'), path=require('path');
const pw=require('playwright');
const BROWSER=process.argv[2]||'chromium';
const SITE=path.join(__dirname,'..','..','site');
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.wasm':'application/wasm','.png':'image/png'};
function serve(){ return new Promise(res=>{ const srv=http.createServer((req,rsp)=>{
    let p=decodeURIComponent(req.url.split('?')[0].split('#')[0]); if(p.endsWith('/')) p+='index.html';
    const f=path.join(SITE,path.normalize(p).replace(/^(\.\.[/\\])+/,''));
    if(!f.startsWith(SITE)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){ rsp.writeHead(404); rsp.end('not found'); return }
    rsp.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'}); fs.createReadStream(f).pipe(rsp) });
  srv.listen(0,'127.0.0.1',()=>res(srv)) }) }
let failed=0; const check=(name,ok,detail='')=>{ if(!ok) failed++; console.log((ok?'  ok   ':'  FAIL ')+name+(detail?' — '+detail:'')) };
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

(async()=>{
  const srv=await serve(), base=`http://127.0.0.1:${srv.address().port}/`;
  const browser=await pw[BROWSER].launch();
  const page=await (await browser.newContext({viewport:{width:1280,height:800}})).newPage();
  const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  console.log(`== a11y in ${BROWSER} ${browser.version()}`);
  await page.goto(base+'#tactics',{waitUntil:'load'}); await sleep(1500);
  await page.evaluate(async()=>{ await TacticsTab.ensure(); TacticsTab.load(TacticsTab.lib.find(p=>p.moves.length>=4)) }); await sleep(1200);
  const st=()=>page.evaluate(()=>{ const a=document.activeElement, bd=document.getElementById('t-board');
    return {on:bd.contains(a)&&a.classList.contains('sq'),sq:a&&a.dataset&&a.dataset.sq,stops:[...bd.querySelectorAll('.sq')].filter(c=>c.tabIndex===0).length,
      sel:(bd.querySelector('.sq.sel')||{dataset:{}}).dataset.sq||null,live:(document.getElementById('board-live')||{}).textContent||'',step:TacticsTab.state.step,solved:!!TacticsTab.state.solved} });
  const exp=await page.evaluate(()=>TacticsTab.state.cur.moves[TacticsTab.state.step]);
  /* Tab from the element just before the board reaches the board in one press, and the next Tab leaves it */
  await page.evaluate(()=>{ const b=document.createElement('button'); b.id='a11y-before'; b.textContent='x'; const bd=document.getElementById('t-board'); bd.parentNode.insertBefore(b,bd); b.focus() });
  await page.keyboard.press('Tab'); let s=await st();
  check('Tab reaches the board, on one square',s.on&&s.stops===1,JSON.stringify(s));
  await page.keyboard.press('Tab'); const left=await page.evaluate(()=>!document.getElementById('t-board').contains(document.activeElement));
  check('the next Tab leaves the board (one Tab stop, not 64)',left);
  await page.keyboard.press('Shift+Tab'); await page.evaluate(()=>document.getElementById('a11y-before').remove());
  const walk=async sq=>{ for(let n=0;n<20;n++){ const d=await page.evaluate(t=>{ const cs=[...document.querySelectorAll('#t-board .sq')], i=cs.indexOf(document.activeElement), j=cs.findIndex(c=>c.dataset.sq===t); return [(j/8|0)-(i/8|0),j%8-i%8] },sq);
      if(!d[0]&&!d[1]) return true; await page.keyboard.press(d[0]<0?'ArrowUp':d[0]>0?'ArrowDown':d[1]<0?'ArrowLeft':'ArrowRight') } return false };
  check('the arrow keys walk to the piece',await walk(exp.slice(0,2)));
  const y0=await page.evaluate(()=>scrollY);
  await page.keyboard.press('Enter'); await sleep(150); s=await st();
  check('Enter picks it up, and the live region says where it can go',s.sel===exp.slice(0,2)&&/picked up/.test(s.live),s.live);
  await walk(exp.slice(2,4)); await page.keyboard.press('Space'); await sleep(1800); s=await st();
  check('Space puts it down: the right move is played',s.step>=2||s.solved,JSON.stringify(s));
  check('the focus is still on the board after the move and the reply',s.on,JSON.stringify(s));
  check('Space and the arrows never scroll the page',y0===await page.evaluate(()=>scrollY));
  check('something was said',s.live.length>0,s.live);
  const names=await page.evaluate(()=>[...document.querySelectorAll('#t-board .sq')].map(c=>c.getAttribute('aria-label')));
  check('every square has a name, with its piece',names.every(Boolean)&&names.some(n=>/white|black/.test(n)),names.slice(0,3).join(' | '));
  if(page.locator('#t-board').ariaSnapshot){ const snap=await page.locator('#t-board').ariaSnapshot(); check('the accessibility tree has the board group and named square buttons',/group "Chess board\. Arrow keys/.test(snap)&&/button "[a-h][1-8]/.test(snap),snap.split('\n').slice(0,3).join(' / ')) }
  /* a mouse click on a square leaves the arrows to the page */
  await page.evaluate(()=>document.activeElement.blur());
  const box=await page.locator('#t-board .sq').nth(20).boundingBox(); await page.mouse.click(box.x+box.width/2,box.y+box.height/2); await sleep(100);
  const after=await page.evaluate(()=>document.activeElement===document.body);
  check('a mouse click on the board doesn\'t put the focus on a square',after);
  check('no page errors',!errors.length,errors.join(' | '));
  await browser.close(); srv.close();
  console.log(failed?`${BROWSER}: ${failed} FAILED`:`${BROWSER}: a11y all checks passed`); process.exit(failed?1:0);
})().catch(e=>{ console.error(e); process.exit(1) });
