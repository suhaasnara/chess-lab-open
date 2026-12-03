/* Think Ahead — your own PGN file as a source for Analyze my games (over-the-board games, or any export).
   Everything happens in this browser: the file is read here and never uploaded.

   PgnFile.parse(text)        -> {games:[{h (headers), sans (main line), evals (pawns, White's side, per ply, or null)}], skipped}
                                 side lines and comments are skipped; [%eval 0.31] / [%eval #-3] in the main line are kept
   PgnFile.players(parsed)    -> [[name, games]] most frequent first (who "you" are is the name in nearly every game)
   PgnFile.toGamesAsync(parsed, me, onProgress) -> the same, a few games at a time (the page stays responsive)
   PgnFile.toGames(parsed, me) -> Analyze's game records for the games "me" played (White or Black), oldest first:
                                 {site:'pgn'|'lichess'|'chesscom', id, date, ts, white, black, wr, br, wd, bd, wp, bp, color,
                                  result, moves, analysis, speed, url, file, sys}; games from a set position (FEN), bullet,
                                 without a result (*), very short or with an illegal move are counted in `skipped`, not analysed.
                                 me: one name or a list of names (a Lichess handle in one file, a full name in another).
   Several files (14 Nov 2026; Lichess studies stop at 64 chapters, so one player's games come as several exports):
   PgnFile.merge([{name, parsed, sys}]) -> one parsed set, each game tagged with its file and rating system; the same
                                 game in two files (same players, date and moves) is kept once: {games, dupes}
   PgnFile.detect(parsed)     -> {sys, why}: the rating system the file's ratings are in — Lichess / Chess.com by the Site
                                 tag, FIDE when the file carries FIDE ids, otherwise over the board = US Chess (assumed);
                                 no ratings at all: unspecified */
'use strict';
window.PgnFile=(()=>{
  const TOKEN=/\[\s*(\w+)\s+"((?:[^"\\]|\\.)*)"\s*\]|\{[^}]*\}|;[^\n]*|\(|\)|\$\d+|[^\s(){}[\];]+/g;
  const RESULTS=new Set(['1-0','0-1','1/2-1/2','*']);
  /* a move token as chess.js reads it (13 Nov 2026): move numbers (1. 1... 1…), marks and NAGs glued on (Nf3!? Nf3$1
     O-O+= Qh7+-), "e.p." and zero castling (0-0, 0-0-0: hand-typed and DGT files) — each used to make the game "illegal" */
  const cleanSan=t=>String(t).replace(/^\d+\s*(?:\.+|…)/,'').replace(/^(?:\.+|…)/,'').replace(/e\.p\.?$/i,'')
    .replace(/(?:\$\d+|[!?]+|\+\/?[-=]|=\/?\+|-\/?\+|[±∓⩲⩱∞□⨀]|=$)+$/,'').replace(/^0-0-0/,'O-O-O').replace(/^0-0/,'O-O');
  function evalOf(c){ const m=/\[%eval\s+(#?)(-?[\d.]+)/.exec(c); if(!m) return null; const v=parseFloat(m[2]); return m[1]?(v>0?99:v<0?-99:0):v }
  function parse(text){
    const games=[]; let cur=null, depth=0;
    const start=()=>{ cur={h:{},sans:[],evals:[],result:null}; games.push(cur); depth=0 };
    const src=String(text||'').replace(/^﻿/,'').replace(/\r/g,'');
    for(const m of src.matchAll(TOKEN)){
      const t=m[0];
      if(m[1]){ if(!cur||cur.sans.length||cur.result||(m[1]==='Event'&&'Event' in cur.h)) start(); cur.h[m[1]]=m[2].replace(/\\"/g,'"'); continue }
      if(!cur) start();
      if(t==='('){ depth++; continue } if(t===')'){ depth=Math.max(0,depth-1); continue }
      if(depth) continue;
      if(t[0]==='{'){ const e=evalOf(t); if(e!=null&&cur.sans.length) cur.evals[cur.sans.length-1]=e; continue }
      if(t[0]===';'||t[0]==='$') continue;
      if(RESULTS.has(t)){ cur.result=t; continue }
      if(/^\d+\.*$/.test(t)||/^e\.p\.?$/i.test(t)) continue;
      const san=cleanSan(t);
      if(!san) continue;
      cur.sans.push(san);
    }
    return {games:games.filter(g=>g.sans.length||Object.keys(g.h).length)};
  }
  const norm=s=>String(s||'').trim().replace(/\s+/g,' ');
  /* one player however the name is typed (13 Nov 2026: "Jane Q. Doe" and "Jane Q Doe" were two people, and
     the second's win was left out): case, dots, commas and spaces don't matter */
  const nameKey=s=>{ let v=norm(s).toLowerCase();
    /* "Doe, Jane Q." is "Jane Q. Doe" (one comma: last name first) */
    const c=v.split(','); if(c.length===2&&c[0].trim()&&c[1].trim()) v=c[1]+' '+c[0];
    return v.replace(/[.,]/g,' ').replace(/\s+/g,' ').trim() };
  /* Names in the files that look like the ones ticked as "you" but are written differently (13 Nov 2026): the same
     first and last name without (or with another) middle name, an initial and the last name, a short first name
     ("Nell" for Eleanor), the first or the last name alone, or a username made of the name ("nellhart").
     Never a name that plays against one of yours in any game: you can't play yourself. strong = first and last name
     agree; the rest are looser and say why. -> [{name, games, why, strong}] */
  function aliases(P,me){
    const mine=new Set((Array.isArray(me)?me:[me]).map(nameKey).filter(Boolean)); if(!mine.size) return [];
    const toks=[...mine].map(k=>k.split(' ')).filter(t=>t.length>=2);
    const against=new Set(), seen=new Map(), opp=new Map();
    for(const g of P.games){ const w=nameKey(g.h.White), b=nameKey(g.h.Black);
      if(w&&b){ (opp.get(w)||opp.set(w,new Set()).get(w)).add(b); (opp.get(b)||opp.set(b,new Set()).get(b)).add(w) }
      if(mine.has(w)&&b) against.add(b); if(mine.has(b)&&w) against.add(w);
      for(const v of [g.h.White,g.h.Black]){ const k=nameKey(v); if(!k||k==='?'||mine.has(k)) continue; const e=seen.get(k)||{name:norm(v),games:0}; e.games++; seen.set(k,e) } }
    const pre=(a,b)=>a.length>=3&&b.startsWith(a);
    const out=[];
    for(const [k,e] of seen){ if(against.has(k)) continue;
      const c=k.split(' '); let why='', strong=false;
      for(const t of toks){ const f=t[0], l=t[t.length-1];
        if(c.length>=2){ const cf=c[0], cl=c[c.length-1];
          if(cl===l&&cf===f){ why='the same first and last name'; strong=true }
          else if(cl===l&&cf.length===1&&cf===f[0]){ why='your initial and last name'; strong=true }
          else if(cl===l&&(pre(cf,f)||pre(f,cf))){ why='a short form of your first name and your last name'; strong=true }
          else if(cf===l&&cl===f){ why='your name, last name first'; strong=true }
          else if(cl===l&&cf.length>=3&&f.length>=3&&cf.slice(0,3)===f.slice(0,3)) why='your last name and a first name like yours' }
        else if(c.length===1){ const x=c[0];
          if(x===f) why='your first name alone';
          else if(x===l) why='your last name alone';
          else if(x.length>=5&&(x.includes(l)&&(x.startsWith(f.slice(0,3))||x.startsWith(f[0])))) why='a username made of your name';
          else if(pre(x,f)) why='a short form of your first name, alone' }
        if(strong) break }
      if(why) out.push({name:e.name,games:e.games,why,strong,k}) }
    out.sort((a,b)=>(b.strong-a.strong)||(b.games-a.games));
    /* two of them who played each other can't both be you (3 Dec 2026, deep review: both were ticked, and that game had
       no 'you'): the likelier one keeps its place, the other is marked clash and isn't ticked for you */
    const kept=[];
    for(const a of out){ const o=opp.get(a.k)||new Set(), c=kept.find(x=>o.has(x.k));
      if(c){ a.clash=c.name; a.why+=`; it played ${c.name} here, so it isn’t ticked` } else kept.push(a) }
    return out.map(({k,...a})=>a);
  }
  /* Games to look at again (13 Nov 2026), from the games of yours toGames returned:
     colour: you are Black in the tags, but White's first three moves are the ones you play in most of your White games
       and your "Black" moves are none you play as Black (or the other way round): White and Black swapped in the tags
       (a friend's chapter had her London under the opponent's name);
     result: the game ends in checkmate or stalemate and the result says otherwise, or the Result tag and the result at
       the end of the moves disagree. -> [{game, kind, text}] */
  function checks(games){
    const out=[], sig=(g,c)=>g.moves.filter((_,i)=>i%2===(c==='w'?0:1)).slice(0,3).join(' ');
    const by={w:new Map(),b:new Map()}, n={w:0,b:0};
    for(const g of games){ if(g.moves.length<6) continue; n[g.color]++; const k=sig(g,g.color); by[g.color].set(k,(by[g.color].get(k)||0)+1) }
    for(const g of games){ if(g.moves.length<6) continue;
      const me=g.color, other=me==='w'?'b':'w', theirs=sig(g,other), mine=sig(g,me);
      const asOther=by[other].get(theirs)||0, asMine=(by[me].get(mine)||0)-1;
      if(n[other]>=6&&asOther>=3&&asOther>=0.25*n[other]&&asMine<=0)
        out.push({game:g,kind:'colour',text:`${other==='w'?'White':'Black'}’s first moves (${theirs}) are the ones you play in ${asOther} of your ${n[other]} ${other==='w'?'White':'Black'} games, but you are ${me==='w'?'White':'Black'} here. If White and Black are swapped in this game’s tags, swap them back.`}) }
    for(const g of games){
      if(g.tagResult&&g.textResult&&g.tagResult!==g.textResult&&g.textResult!=='*') out.push({game:g,kind:'result',text:`the Result tag says ${g.tagResult}, the end of the moves says ${g.textResult} (the tag is used).`});
      if(g.end==='mate'||g.end==='stalemate'){ const want=g.end==='stalemate'?'1/2-1/2':g.moves.length%2?'1-0':'0-1';
        if(g.result!==want) out.push({game:g,kind:'result',text:`the game ends in ${g.end==='mate'?'checkmate':'stalemate'}, so the result should be ${want}, not ${g.result}.`}) } }
    return out;
  }
  function players(P){
    const n=new Map();
    for(const g of P.games) for(const k of ['White','Black']){ const v=norm(g.h[k]); if(!v||v==='?') continue;
      const key=nameKey(v); let e=n.get(key); if(!e){ e={n:0,sp:new Map()}; n.set(key,e) } e.n++; e.sp.set(v,(e.sp.get(v)||0)+1) }
    /* each player once, under the spelling used most */
    return [...n.values()].map(e=>[[...e.sp.entries()].sort((a,b)=>b[1]-a[1])[0][0],e.n]).sort((a,b)=>b[1]-a[1]);
  }
  const int=v=>{ const x=parseInt(String(v||'').replace(/^\+/,''),10); return isFinite(x)?x:null };
  function speedOf(h){
    const tc=h.TimeControl||'';
    let m=/^(\d+)(?:\+(\d+))?$/.exec(tc);   // seconds + increment: the clock decides
    if(m){ let base=+m[1]; const inc=+m[2]||0;
      /* over the board, "90+30" or "5+3" is minutes + seconds (they used to read as 90 or 5 seconds: rapid, or bullet and
         left out); online files keep seconds. 60+0 / 120+1 stay seconds (bullet) */
      if(siteOf(h)==='pgn'&&(base<60||base===90||(base<=120&&inc>=5))) base*=60;
      const t=base+40*inc; return t<180?'bullet':t<480?'blitz':t<1500?'rapid':'classical' }
    const ev=(h.Event||'').toLowerCase();
    for(const k of ['bullet','blitz','rapid','classical']) if(ev.includes(k)) return k;
    m=/^G\/?(\d+)/i.exec(tc)||/(?:^|;)(?:\d+\/)?(\d+)(?::|$)/.exec(tc);   // G/90;d5 (US Chess) or 40/5400:1800 (minutes or seconds)
    if(m){ let base=+m[1]; if(base>300) base=base/60; return base<5?'blitz':base<30?'rapid':'classical' }
    return 'classical';   // an over-the-board file without a time control: classical
  }
  function dateOf(h){
    const d=(h.Date||(studyOf(h)?'':h.UTCDate)||'').replace(/\?\?/g,'01');   /* a study's UTCDate is when the chapter was made, not the game */
    return /^\d{4}\.\d\d\.\d\d$/.test(d)&&!/^\?/.test(h.Date||'')?d.replace(/\./g,'-'):'';
  }
  /* toGamesAsync: the same, handing the browser back every few games so a big file never freezes the page
     (13 Nov 2026: a 208-game file locked Chrome while every move was checked), with onProgress(done, total) */
  async function toGamesAsync(P,me,onProgress){
    const all=P.games, out={games:[],skipped:{notYou:0,fen:0,bullet:0,noResult:0,unfinished:0,illegal:0,byFile:{}}};
    for(let i=0;i<all.length;i+=3){ const r=toGames({games:all.slice(i,i+3)},me,i);
      out.games.push(...r.games); for(const k in r.skipped) if(k!=='byFile') out.skipped[k]+=r.skipped[k];
      for(const [f,o] of Object.entries(r.skipped.byFile)){ const t=out.skipped.byFile[f]=out.skipped.byFile[f]||{}; for(const k in o) t[k]=(t[k]||0)+o[k] }
      onProgress&&onProgress(Math.min(all.length,i+3),all.length); await new Promise(res=>setTimeout(res,0)) }
    out.games.sort((a,b)=>a.ts-b.ts); return out }
  /* provisional ratings as US Chess writes them: 1450P, 1450P12, 1450/12 */
  const provOf=v=>/^\s*\d+\s*(P\d*|\/\d+)\s*$/i.test(String(v||''));
  /* an online game: a Lichess game link (not a study or broadcast — over-the-board games kept in a study carry the
     study's link as their Site, 13 Nov 2026), or Chess.com */
  const studyOf=h=>/lichess\.org\/(?:study|broadcast)\//i.test(h.Site||'')||!!h.StudyName;
  const siteOf=h=>studyOf(h)?'pgn':/lichess\.org\/[A-Za-z0-9]{8}(?![A-Za-z0-9])/i.test(h.Site||'')?'lichess':/chess\.com/i.test((h.Site||'')+(h.Link||''))?'chesscom':'pgn';
  function detect(P){
    const c={lichess:0,chesscom:0,fide:0,otb:0,rated:0};
    for(const x of P.games){ const h=x.h, s=siteOf(h);
      if(s!=='pgn'){ c[s]++; continue }
      if(int(h.WhiteElo)>0||int(h.BlackElo)>0) c.rated++;
      if(h.WhiteFideId||h.BlackFideId) c.fide++; else c.otb++ }
    const n=P.games.length||1;
    if(c.lichess>=n/2) return {sys:'lichess',why:'the games are from lichess.org'};
    if(c.chesscom>=n/2) return {sys:'chesscom',why:'the games are from Chess.com'};
    if(c.fide>=n/2) return {sys:'fide',why:'the file carries FIDE ids'};
    if(!c.rated) return {sys:'unspecified',why:'the file has no ratings'};
    return {sys:'uschess',why:'assumed: over-the-board games without FIDE ids',assumed:true};
  }
  function merge(files){
    const seen=new Set(), games=[]; let dupes=0;
    files.forEach((f,fi)=>{ for(const x of f.parsed.games){ const h=x.h;
      /* a long game is the same game on the same day whatever the names say (two spellings in two files) */
      const k=x.sans.length>=40?['*',(h.Date||h.UTCDate||'').replace(/\?/g,''),x.sans.join(' ')].join('|'):[nameKey(h.White),nameKey(h.Black),(h.Date||h.UTCDate||'').replace(/\?/g,''),x.sans.join(' ')].join('|');
      if(x.sans.length&&seen.has(k)){ dupes++; continue } seen.add(k);
      games.push(Object.assign({},x,{file:f.name,fileIdx:fi,sys:f.sys})) } });
    return {games,dupes};
  }
  function toGames(P,me,base=0){
    const fileSys=P.games.some(x=>!x.sys)?detect(P).sys:null;   /* one file read directly (not through merge): its own guess */
    const names=(Array.isArray(me)?me:[me]).map(nameKey).filter(Boolean), out=[]; const skipped={notYou:0,fen:0,bullet:0,noResult:0,unfinished:0,illegal:0,byFile:{}};
    P.games.forEach((x,j)=>{ const i=base+j;
      const sk=k=>{ skipped[k]++; if(x.file){ const f=skipped.byFile[x.file]=skipped.byFile[x.file]||{}; f[k]=(f[k]||0)+1 } };
      const h=x.h, w=nameKey(h.White), b=nameKey(h.Black);
      const iw=names.includes(w), ib=names.includes(b);
      if(!iw&&!ib||iw&&ib){ sk('notYou'); return }
      if(h.FEN||h.SetUp==='1'){ sk('fen'); return }
      if(!x.sans.length){ sk('unfinished'); return }   /* a chapter or game with tags only */
      const result=h.Result&&RESULTS.has(h.Result)&&h.Result!=='*'?h.Result:x.result&&x.result!=='*'?x.result:null;
      if(!result){ sk('noResult'); return }   /* Result "*": a study chapter whose result was never set, or an unfinished game */
      const speed=speedOf(h); if(speed==='bullet'){ sk('bullet'); return }
      const g=new Chess(), moves=[];
      for(const san of x.sans){ const m=g.move(san,{sloppy:true}); if(!m){ sk('illegal'); return } moves.push(m.san) }
      const end=g.in_checkmate()?'mate':g.in_stalemate()?'stalemate':'';
      if(moves.length<6){ sk('unfinished'); return }
      const site=siteOf(h);
      const date=dateOf(h), color=iw?'w':'b';
      /* the rating system: an online game's own site; otherwise the file's (chosen or detected) */
      const sys=site!=='pgn'?site:(x.sys||fileSys||'unspecified');
      /* stored evals: used when the file has them for most of the game (a Lichess study after its server analysis, ChessBase) */
      const n=x.evals.filter(v=>v!=null).length; let analysis=null;
      if(n>=0.7*moves.length){ let last=0; analysis=moves.map((_,k)=>{ const v=x.evals[k]; if(v!=null) last=v; return Math.abs(last)>=99?{mate:last>0?1:-1}:{eval:Math.round(last*100)} }) }
      const rnd=parseFloat(h.Round)||0;
      out.push({site,id:'f'+PGN.posId([h.White,h.Black,h.Date,h.Round,moves.join(' ')].join('|')),date,ts:(date?Date.parse(date):0)+rnd*60000+i,
        white:norm(h.White),black:norm(h.Black),wr:int(h.WhiteElo),br:int(h.BlackElo),wd:int(h.WhiteRatingDiff),bd:int(h.BlackRatingDiff),wp:provOf(h.WhiteElo),bp:provOf(h.BlackElo),file:x.file||'',sys,
        color,result,tagResult:RESULTS.has(h.Result)?h.Result:'',textResult:x.result||'',end,moves,analysis,speed,url:/^https?:\/\//.test(h.Site||'')?h.Site:/^https?:\/\//.test(h.Link||'')?h.Link:'',event:h.Event||''});
    });
    out.sort((a,b)=>a.ts-b.ts);
    return {games:out,skipped};
  }
  return {parse,players,toGames,toGamesAsync,speedOf,detect,merge,provOf,nameKey,aliases,checks};
})();
