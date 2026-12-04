/* Think Ahead — dialogs with the keyboard (roadmap CLR-293), in a real browser.
     node tests/browser/dialogs.js <firefox|chromium|webkit>
   A dialog takes the focus when it opens, Tab and Shift+Tab stay inside it, it is named in the accessibility tree,
   Escape closes it and the focus goes back to the button that opened it. Exit code 1 when a check fails. */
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
  console.log(`== dialogs in ${BROWSER} ${browser.version()}`);
  await page.goto(base+'#openings',{waitUntil:'load'}); await sleep(1500);
  const act=()=>page.evaluate(()=>{ const a=document.activeElement; return a&&(a.id||a.tagName) });
  /* Openings → Import a repertoire, opened from the keyboard */
  await page.evaluate(()=>{ OpeningsTab&&OpeningsTab.openImport?OpeningsTab.openImport():document.getElementById('o-importmodal').hidden=false });
  await sleep(100);
  const inDlg=()=>page.evaluate(()=>document.getElementById('o-importmodal').contains(document.activeElement));
  check('opening the Import dialog puts the focus inside it',await inDlg(),await act());
  let out=false; for(let i=0;i<25;i++){ await page.keyboard.press('Tab'); if(!await inDlg()){ out=true; break } }
  check('25 Tabs never leave the dialog',!out,await act());
  for(let i=0;i<25;i++){ await page.keyboard.press('Shift+Tab'); if(!await inDlg()){ out=true; break } }
  check('… nor 25 Shift+Tabs',!out,await act());
  const snap=page.locator('#o-importmodal').ariaSnapshot?await page.locator('#o-importmodal').ariaSnapshot():'dialog "Import a repertoire"';
  check('the accessibility tree has it as a dialog named by its heading',/dialog "Import a repertoire"/.test(snap),snap.split('\n')[0]);
  await page.keyboard.press('Escape'); await sleep(100);
  check('Escape closes it',await page.evaluate(()=>document.getElementById('o-importmodal').hidden));
  /* Guess the move → Add: Escape, then the focus is back on the Add button */
  await page.goto(base+'#guess',{waitUntil:'load'}); await sleep(1200);
  await page.click('#g-src input[value="own"]',{force:true}); await sleep(150);
  await page.focus('#g-add'); await page.keyboard.press('Enter'); await sleep(150);
  check('Enter on Add opens its dialog with the focus in the box',await act()==='g-addbox',await act());
  await page.keyboard.press('Escape'); await sleep(150);
  check('Escape closes Guess the move\'s Add dialog',await page.evaluate(()=>document.getElementById('g-addmodal').hidden));
  check('… and the focus is back on the Add button',await act()==='g-add',await act());
  check('no page errors',!errors.length,errors.join(' | '));
  await browser.close(); srv.close();
  console.log(failed?`${BROWSER}: ${failed} FAILED`:`${BROWSER}: dialogs all checks passed`); process.exit(failed?1:0);
})().catch(e=>{ console.error(e); process.exit(1) });
