/* Think Ahead — From a picture (#scan, shared/scan.js + shared/scan-core.js), in a real browser (Playwright).
     node tests/browser/scan.js <firefox|chromium|webkit> [outDir]
   Pictures of this site's own boards (cburnett on maple, drawn by shared/board.js, taken with a margin of page around
   them, as a screenshot would be) go in through the file chooser and through a paste, and must come back as the same
   position: from White's side and from Black's, with and without the last move tinted (which then decides whose move it
   is), and a pawnless ending where the pawns can't tell the sides apart (it must say so and "Black was at the bottom"
   must fix it). Also: the piece palette edits squares, a bad position switches the outside links off and says why, the
   Lichess / Chess.com links carry the FEN, nothing but the page's own files is fetched, the reader's weights only once.
   Screenshots: laptop light and dark, phone. */
'use strict';
const http=require('http'), fs=require('fs'), path=require('path');
const pw=require('playwright');
const BROWSER=process.argv[2]||'chromium';
const OUT=path.resolve(process.argv[3]||path.join(__dirname,'out',BROWSER,'scan'));
const SITE=path.join(__dirname,'..','..','site');
fs.mkdirSync(OUT,{recursive:true});
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.wasm':'application/wasm','.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png','.bin':'application/octet-stream'};
const SENT=[];
function serve(){ return new Promise(res=>{ const srv=http.createServer((req,rsp)=>{ let p=decodeURIComponent(req.url.split('?')[0].split('#')[0]); if(p.endsWith('/')) p+='index.html';
  const f=path.join(SITE,path.normalize(p).replace(/^(\.\.[/\\])+/,'')); if(!f.startsWith(SITE)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){ rsp.writeHead(404); rsp.end(); return }
  SENT.push(p); rsp.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'}); fs.createReadStream(f).pipe(rsp) }); srv.listen(0,'127.0.0.1',()=>res(srv)) }) }
let fails=0; const ok=(c,m)=>{ console.log((c?'  ok   ':'  FAIL ')+m); if(!c) fails++ };
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const until=async(pg,f,ms=8000,arg)=>{ const t=Date.now(); while(Date.now()-t<ms){ if(await pg.evaluate(f,arg)) return true; await sleep(100) } return false };

/* [fen, orient, last move or null, what the test expects] */
const CASES=[
  ['r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4','w',null],
  ['2R5/1p3rkp/p2p2p1/4p3/3qn1Q1/4N2P/PP3PP1/6K1 w - - 0 1','w',{from:'c5',to:'e4'}],
  ['r2q1rk1/pp2bppp/2n1bn2/2pp4/3P4/2PBPN2/PP1N1PPP/R1BQ1RK1 w - - 0 10','b',null],
  ['2kr3r/pbppqpp1/1pn1pn1p/8/2PP4/P1Q1PN2/1P1BBPPP/R4RK1 b - - 0 12','b',{from:'a5',to:'c3'}],
  ['r1bqkb1r/1ppp1ppp/p1n2n2/4p3/B3P3/5N2/PPPP1PPP/RNBQ1RK1 b kq - 3 5','w',{from:'e1',to:'g1'}],
  ['8/5pk1/6p1/8/3R4/6P1/5PK1/3r4 w - - 0 40','b',null],
  ['4r1k1/1b3pp1/p3p2p/1p1nP3/3N4/P1q1BQ2/5PPP/R5K1 w - - 0 25','w',null],
  ['8/8/8/3kp3/8/3KP3/8/8 w - - 0 1','b',null],
];

(async()=>{
  const srv=await serve(), base=`http://127.0.0.1:${srv.address().port}/`;
  const browser=await pw[BROWSER].launch(BROWSER==='chromium'&&process.env.CHROME?{executablePath:process.env.CHROME}:{});
  console.log(`== From a picture in ${BROWSER} ${browser.version()}`);
  const ctx=await browser.newContext({viewport:{width:1280,height:860}}); const pg=await ctx.newPage(); const errors=[];
  pg.on('pageerror',e=>errors.push(e.message)); pg.on('console',m=>{ if(m.type()==='error') errors.push(m.text()) });
  const outside=[]; pg.on('request',r=>{ const u=r.url(); if(!u.startsWith(base)&&!u.startsWith('data:')&&!u.startsWith('blob:')) outside.push(u) });
  await pg.goto(base+'index.html#scan');
  ok(await until(pg,()=>window.ScanTab&&ScanTab.api&&document.body.dataset.view==='scan',15000),'#scan opens From a picture');
  ok(await pg.evaluate(()=>!![...document.querySelectorAll('#x-menu a')].find(a=>a.dataset.view==='scan'&&/From a picture/.test(a.textContent))),'Extra lists From a picture');

  /* a picture of one of this site's boards: drawn off to the side, taken with page around it */
  async function picture(fen,orient,last){
    const box=await pg.evaluate(([fen,orient,last])=>{
      let h=document.getElementById('t-pic'); if(h) h.remove();
      h=document.createElement('div'); h.id='t-pic'; h.style.cssText='position:fixed;left:40px;top:40px;width:560px;padding:44px 30px 60px;background:var(--bg);z-index:99999';
      h.innerHTML='<p style="margin:0 0 10px;font:14px sans-serif;color:var(--text)">A board posted in a chat: what is best here?</p><div class="board" style="width:480px"></div>';
      document.body.appendChild(h);
      Board.draw(h.querySelector('.board'),new Chess(fen),{orient,last});
      const r=h.getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height} },[fen,orient,last]);
    await sleep(250);
    const buf=await pg.screenshot({clip:box,type:'png'});
    await pg.evaluate(()=>document.getElementById('t-pic').remove());
    return buf;
  }
  const readVia=async(buf,how)=>{
    const before=await pg.evaluate(()=>ScanTab.api.state.gen);
    if(how==='paste') await pg.evaluate(async b64=>{ const bin=atob(b64), u=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) u[i]=bin.charCodeAt(i);
        const f=new File([u],'shot.png',{type:'image/png'}); let dt=null; try{ dt=new DataTransfer(); dt.items.add(f) }catch(e){}
        let ev=null; try{ ev=new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}) }catch(e){}
        if(!ev||!ev.clipboardData||!ev.clipboardData.items.length){ ev=new Event('paste',{bubbles:true,cancelable:true}); Object.defineProperty(ev,'clipboardData',{value:{items:[{kind:'file',getAsFile:()=>f}],getData:()=>''}}) }
        document.body.dispatchEvent(ev) },buf.toString('base64'));
    else await pg.setInputFiles('#scan input[type=file]',{name:'shot.png',mimeType:'image/png',buffer:buf});
    await until(pg,g=>{ const s=ScanTab.api.state; return s.gen>g&&!s.reading },30000,before);
  };
  const st=()=>pg.evaluate(()=>{ const s=ScanTab.api.state; return {fen:ScanTab.api.fen(),bottom:s.bottom,sure:s.orientSure,unsure:s.unsure.size,why:s.turnWhy,status:document.querySelector('#scan [data-s="status"]').textContent} });

  let i=0, right=0;
  for(const [fen,orient,last] of CASES){
    const buf=await picture(fen,orient,last); fs.writeFileSync(path.join(OUT,`pic-${i}.png`),buf);
    const t0=Date.now(); await readVia(buf,i%2?'paste':'file'); const ms=Date.now()-t0;
    const s=await st(), want=fen.split(' '), got=s.fen.split(' ');
    const pawns=/P/.test(want[0])&&/p/.test(want[0]);
    if(!pawns&&orient==='b'){
      ok(!s.sure&&/can’t tell/.test(s.status),`#${i} no pawns on one side: says it can't tell which side was at the bottom`);
      if(got[0]!==want[0]) await pg.click('#scan [data-s="around"]');
    }
    const g2=(await st()).fen.split(' ');
    const placeOk=g2[0]===want[0]; if(placeOk) right++;
    ok(placeOk,`#${i} ${i%2?'pasted':'chosen'}, ${orient==='w'?'White':'Black'} at the bottom${last?', last move tinted':''}: ${g2[0]}${placeOk?'':' (want '+want[0]+')'} in ${ms} ms`);
    if(last) ok(g2[1]===want[1]&&/last move/.test(s.why),`#${i} whose move from the tinted squares: ${g2[1]==='w'?'White':'Black'} (${s.why})`);
    if(pawns) ok(s.bottom===orient&&s.sure,`#${i} the pawns tell which side was at the bottom (${s.bottom})`);
    i++;
  }
  ok(right===CASES.length,`${right} of ${CASES.length} positions read exactly`);
  ok(SENT.filter(p=>/scan-weights\.bin$/.test(p)).length===1,'the reader\'s weights were fetched once');
  ok(!outside.length,'nothing fetched from outside the site'+(outside.length?': '+outside.join(', '):''));

  /* links, copy, editing, a bad position */
  await pg.evaluate(()=>ScanTab.api.setFen('2R5/1p3rkp/p2p2p1/4p3/3qn1Q1/4N2P/PP3PP1/6K1 w - - 0 1'));
  const href=await pg.getAttribute('#scan [data-s="lichess"]','href');
  ok(href==='https://lichess.org/analysis/standard/2R5/1p3rkp/p2p2p1/4p3/3qn1Q1/4N2P/PP3PP1/6K1_w_-_-_0_1?color=white','Analyze on Lichess carries the FEN: '+href);
  ok(/chess\.com\/analysis\?fen=2R5%2F1p3rkp/.test(await pg.getAttribute('#scan [data-s="chesscom"]','href')),'Chess.com link carries the FEN');
  await pg.click('#scan .ps-pt[data-p="x"]'); await pg.click('#scan .board .sq[data-sq="g1"]');
  ok(await pg.evaluate(()=>!document.querySelector('#scan [data-s="err"]').hidden&&/White has no king/.test(document.querySelector('#scan [data-s="err"]').textContent)),'✕ on g1 empties it: "White has no king."');
  ok(await pg.evaluate(()=>!document.querySelector('#scan [data-s="lichess"]').hasAttribute('href')&&document.querySelector('#scan [data-s="lines"]').disabled),'… and the outside links and Best lines are off');
  await pg.click('#scan .ps-pt[data-p="K"]'); await pg.click('#scan .board .sq[data-sq="h1"]');
  ok((await st()).fen.startsWith('2R5/1p3rkp/p2p2p1/4p3/3qn1Q1/4N2P/PP3PP1/7K w'),'K, then h1: the king is on h1 and the error is gone');
  ok(await pg.evaluate(()=>document.querySelector('#scan [data-s="err"]').hidden),'no error left');
  await pg.click('#scan [data-s="tb"]');
  ok(/ b /.test((await st()).fen)&&/Black is in check|White is in check/.test(await pg.textContent('#scan [data-s="err"]'))===false,'Black to move');
  await pg.evaluate(()=>ScanTab.api.setFen('4k3/8/8/8/8/8/8/4K2R w K - 0 1')); await pg.click('#scan [data-s="tb"]');
  ok(await pg.evaluate(()=>document.querySelector('#scan [data-c="K"]').checked&&document.querySelector('#scan [data-c="q"]').disabled),'castling boxes: White O-O ticked, Black O-O-O impossible');
  await pg.evaluate(()=>ScanTab.api.setFen('4k3/8/8/8/8/8/4R3/4K3 w - - 0 1')); await pg.click('#scan [data-s="tb"]'); await pg.click('#scan [data-s="tw"]');
  ok(/Black is in check but it is White/.test(await pg.textContent('#scan [data-s="err"]')),'the side not to move in check: says so');
  ok(!errors.length,'no errors in the console'+(errors.length?': '+errors.join(' | '):''));

  /* screenshots: the chat picture read, laptop light and dark, then a phone */
  await readVia(await picture(CASES[1][0],'w',CASES[1][2]),'file');
  await pg.screenshot({path:path.join(OUT,'laptop-light.png'),fullPage:false});
  await pg.evaluate(()=>document.documentElement.setAttribute('data-theme','dark')); await sleep(200);
  await pg.screenshot({path:path.join(OUT,'laptop-dark.png'),fullPage:false});
  const ph=await (await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:BROWSER!=='firefox',hasTouch:true})).newPage();
  await ph.goto(base+'index.html#scan'); await until(ph,()=>window.ScanTab&&ScanTab.api,15000);
  const buf=await picture.call(null,CASES[3][0],'b',CASES[3][2]).catch(()=>null);
  if(buf){ await ph.setInputFiles('#scan input[type=file]',{name:'shot.png',mimeType:'image/png',buffer:buf}); await until(ph,()=>ScanTab.api.state.read&&!ScanTab.api.state.reading,30000) }
  ok(await ph.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'phone: no sideways scroll');
  ok(await ph.evaluate(()=>[...document.querySelectorAll('#scan .ps-pt')].every(b=>b.getBoundingClientRect().height>=44)),'phone: the palette\'s buttons are 44 px tall (two rows)');
  await ph.screenshot({path:path.join(OUT,'phone.png'),fullPage:true});
  await browser.close(); srv.close();
  console.log(fails?`${fails} FAILED`:'all passed'); process.exit(fails?1:0);
})().catch(e=>{ console.error(e); process.exit(1) });
