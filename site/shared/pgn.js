/* Shared (Chess Lab and Think Ahead). Home: chess-lab-open/site/shared/ (MIT); the private kit pulls a pinned copy.
   PGN reading and position ids. Needs only chess.js (0.10.x API) and TextEncoder. Everything is on window.PGN; each
   site keeps its own names for these (e.g. `function posId(k){ return PGN.posId(k) }`), so no global is declared twice.

   PGN.normKey(fen)  'board side castling ep', the en passant square kept only when the capture is legal
   PGN.posId(key)    53-bit FNV-1a pair of the key, base 36. NEVER change these two: opening progress, repertoires,
                     books and stored notes are all keyed by them (drill ids are separate: prefix + sha1(fen|uci)[:8]).
   PGN.NAGS          $n -> sign: !, ?, !!, ??, !?, ?!, □, =, ∞, ⩲, ⩱, ±, ∓, +−, −+, ⨀, ⟳, →, ↑, ⇆, ⊕, ∆, N
   PGN.shapes(c)     a comment's [%cal Ge2e4,Rd4d5] / [%csl Yd4] as "Ge2e4 Rd4d5 Yd4" (Shapes.auto's format)
   PGN.cleanNote(c)  a comment as plain text: no [%clk]/[%eval]/[%cal] tags, Lichess diagram/bracket markers or Chessable links
   PGN.read(text)    every game, nested variations, comments, NAGs and move marks -> one position -> move graph:
     { edges: Map(normKey -> [uci, ...]) both sides' moves, in the order first met,
       notes: {"<posId>|<uci>": {mk, text, sh}}  marks (!? ⩲ ...), note text, arrows/circles for that move,
       games, bad (moves that were not legal: the rest of that line is skipped), starts: [fen or '' per game] }
     A [FEN "..."] header starts that game there ('' in starts when it has none or it is invalid). A comment before
     a game's first move (or a variation's) goes to the next move: a chapter's intro is on its own first move, and the
     text of a chapter with no moves (or only a null move) goes on the next chapter's first move (at the end of the
     file, on the last move read). A side line before a game's first move ("( 1. c4 … )", a chapter written as one side
     line) is read from the game's start. A null move (-- or Z0) ends its line. */
window.PGN=(()=>{
  /* is a pawn of the side to move beside the pawn that just went two squares? */
  function beside(f){
    const up=f[3][1]==='6', row=(f[0].split('/')[up?3:4]||'').replace(/\d/g,n=>'.'.repeat(+n)), x=f[3].charCodeAt(0)-97, p=f[1]==='w'?'P':'p';
    return row[x-1]===p||row[x+1]===p;
  }
  function normKey(fen){
    const f=fen.split(' ');
    if(f[3]&&f[3]!=='-'&&!beside(f)) f[3]='-';   /* no pawn next to it: no capture, and no need to ask chess.js (26 Dec 2026; the same key) */
    if(f[3]&&f[3]!=='-'){ const g=new Chess(fen); if(!g.moves({verbose:true}).some(m=>m.flags.includes('e'))) f[3]='-' }
    return f.slice(0,4).join(' ');
  }
  function posId(k){
    let h1=0x811c9dc5, h2=(0x01000193^0x9e3779b9)>>>0;
    for(const ch of new TextEncoder().encode(k)){ h1=Math.imul((h1^ch)>>>0,0x01000193)>>>0; h2=Math.imul((h2^ch)>>>0,0x01000193)>>>0 }
    return ((h1&0x1fffff)*4294967296+h2).toString(36);
  }
  const NAGS={1:'!',2:'?',3:'!!',4:'??',5:'!?',6:'?!',7:'□',8:'□',10:'=',11:'=',12:'=',13:'∞',14:'⩲',15:'⩱',16:'±',17:'∓',18:'+−',19:'−+',22:'⨀',23:'⨀',32:'⟳',33:'⟳',36:'→',37:'→',40:'↑',41:'↑',132:'⇆',133:'⇆',138:'⊕',139:'⊕',140:'∆',146:'N'};
  function shapes(c){ const out=[]; String(c).replace(/\[%c(?:al|sl)\s+([^\]]*)\]/g,(_,l)=>{ for(const x of l.split(/[\s,]+/)) if(/^[GRBY][a-h][1-8]([a-h][1-8])?$/.test(x)) out.push(x); return '' }); return [...new Set(out)].join(' ') }
  function cleanNote(c){ return String(c).replace(/\[%[^\]]*\]/g,'').replace(/StartFEN[\s\S]*?EndFEN/g,' ').replace(/StartBracket/g,'(').replace(/EndBracket/g,')')
    .replace(/\[\/(?:course|variation)\/[^\]]*\]/g,'').replace(/[\uE000-\uF8FF\uFFFD]/g,'').replace(/\s+/g,' ').replace(/\(\s+/g,'(').replace(/\s+\)/g,')').trim().replace(/^[()\s]*$/,'') }
  /* A move in ordinary notation (Nf3, exd5, Rad1, O-O, e8=Q+), made on g: the same result as g.move(san,{sloppy:true}),
     several times faster (26 Dec 2026, roadmap CLR-193). chess.js finds a move by writing the notation of every legal
     move, twice. This finds the piece that can reach the square, plays it by its squares, and keeps it only when
     chess.js's own notation for it is the one in the file; anything else (long notation, an illegal or unclear move) is
     left to chess.js as before. */
  const SAN=/^(?:([KQRBN])([a-h])?([1-8])?x?([a-h])([1-8])|(?:([a-h])x)?([a-h])([1-8])(?:=?([QRBN]))?)[+#]?$/;
  const bare=s=>s.replace(/=/,'').replace(/[+#]?[?!]*$/,'');   /* as chess.js compares them */
  const DIAG=[[1,1],[1,-1],[-1,1],[-1,-1]], ROOK=[[1,0],[-1,0],[0,1],[0,-1]], ALL=DIAG.concat(ROOK);
  const STEPS={N:[[1,2],[2,1],[2,-1],[1,-2],[-1,-2],[-2,-1],[-2,1],[-1,2]],B:DIAG,R:ROOK,Q:ALL,K:ALL};
  const sq=(f,r)=>String.fromCharCode(97+f)+(r+1), on=(f,r)=>f>=0&&f<8&&r>=0&&r<8;
  function play(g,san){
    const c=g.turn(), want=bare(san);
    const tryIt=(from,to,promotion)=>{ const r=g.move(promotion?{from,to,promotion}:{from,to}); if(!r) return null; if(bare(r.san)===want) return r; g.undo(); return null };
    let r=null, m;
    if(want==='O-O'||want==='O-O-O'){ const rank=c==='w'?'1':'8'; r=tryIt('e'+rank,(want==='O-O'?'g':'c')+rank) }
    else if((m=SAN.exec(san))){
      if(m[1]){ const f=m[4].charCodeAt(0)-97, k=+m[5]-1, type=m[1].toLowerCase(), slide=m[1]!=='N'&&m[1]!=='K', to=m[4]+m[5];
        for(const [df,dr] of STEPS[m[1]]){ let x=f+df, y=k+dr;
          for(;on(x,y);x+=df,y+=dr){ const p=g.get(sq(x,y));
            if(p){ if(p.type===type&&p.color===c&&(!m[2]||m[2]===sq(x,y)[0])&&(!m[3]||m[3]===sq(x,y)[1])) r=tryIt(sq(x,y),to); break }
            if(!slide) break }
          if(r) break } }
      else { const to=m[7]+m[8], back=c==='w'?-1:1, k=+m[8]-1, promo=m[9]&&m[9].toLowerCase();
        const from=m[6]?(on(0,k+back)?m[6]+(k+back+1):null):[k+back,k+2*back].filter(y=>on(0,y)).map(y=>m[7]+(y+1)).find(q=>g.get(q));
        const p=from&&g.get(from); if(p&&p.type==='p'&&p.color===c) r=tryIt(from,to,promo) } }
    return r||g.move(san,{sloppy:true});
  }
  const TOKEN=/\[\s*(\w+)\s+"((?:[^"\\]|\\.)*)"\s*\]|\{[^}]*\}|;[^\n]*|\(|\)|\$\d+|[^\s(){}[\];]+/g;
  function read(text){
    const edges=new Map(), notes={}, starts=[]; let games=0, bad=0;
    const add=(k,uci)=>{ let a=edges.get(k); if(!a){ a=[]; edges.set(k,a) } if(!a.includes(uci)) a.push(uci) };
    const note=k=>notes[k]||(notes[k]={mk:'',text:'',sh:''});
    const addText=(k,txt)=>{ const e=note(k); if(!e.text.includes(txt)) e.text=e.text?e.text+'\n\n'+txt:txt };
    const addMark=(k,mk)=>{ const e=note(k); if(!e.mk.includes(mk)) e.mk+=mk };
    const re=new RegExp(TOKEN.source,'g');
    const src=String(text).replace(/^﻿/,'').replace(/\r/g,'');
    let start=null, g=null, before=null, stack=[], broken=false, inGame=false, lastKey=null, pre='', carry=[], placed=false, prevKey=null, quiet=false, m;
    const begin=()=>{ let ok=false; if(start){ try{ ok=new Chess().validate_fen(start).valid }catch(e){} }
      g=ok?new Chess(start):new Chess(); before=null; stack=[]; broken=false; inGame=true; games++; starts.push(ok?g.fen():''); lastKey=null; placed=false; quiet=false };
    while((m=re.exec(src))){
      const t=m[0];
      /* a header ends the last game's moves: a comment from here on is the next chapter's (lastKey kept "the last move"
         across a header, so a chapter's intro went on the previous chapter's last move; 1,513 chapters, CLR-122) */
      if(m[1]){ if(inGame){ inGame=false; start=null; if(!placed&&pre) carry.push(pre); pre='' } if(lastKey) prevKey=lastKey; lastKey=null; placed=false; if(m[1].toLowerCase()==='fen') start=m[2].trim(); continue }
      if(t[0]==='{'){ const c=cleanNote(t.slice(1,-1)), sh=shapes(t);
        if(lastKey&&!broken){ if(c) addText(lastKey,c); if(sh){ const e=note(lastKey); e.sh=e.sh?e.sh+' '+sh:sh } }
        else if(c) pre=pre?pre+' '+c:c;
        continue }
      if(t[0]==='$'){ const mk=NAGS[+t.slice(1)]; if(mk&&lastKey&&!broken) addMark(lastKey,mk); continue }
      if(t[0]===';') continue;
      /* a chapter with no moves (or only a null move: a diagram with text) keeps its text for the next chapter's first move */
      if(/^(1-0|0-1|1\/2-1\/2|½-½|\*)$/.test(t)){ if(inGame){ inGame=false; start=null } if(pre&&!placed) carry.push(pre); pre=''; continue }
      if(!inGame) begin();
      /* a side line before the game's first move (nothing to be an alternative to) is read from the start: three course
         chapters are written entirely this way (it was skipped). One that opens inside another side line before any move
         is still skipped. Until the game has placed a move, a side line keeps the intro for its own first move (also
         "{intro} 1. -- {…} ( 1. e4 … )", a course chapter that opens with a null move) */
      /* A leading side line that can't be played ("( 1... c3 …)" for the side not to move) is skipped as before, without
         counting as illegal, and the intro waits for the main line. */
      if(t==='('){ const lead=!before&&!broken&&!stack.length, keep=!placed&&!stack.length; stack.push({fen:g.fen(),before,broken,lastKey,keep,pre});
        if(before){ g=new Chess(before); broken=false } else if(!lead) broken=true; before=null; lastKey=null; if(!keep) pre=''; quiet=lead; continue }
      if(t===')'){ const s=stack.pop(); if(s){ g=new Chess(s.fen); before=s.before; broken=s.broken; lastKey=s.lastKey } pre=s&&s.keep&&!placed?s.pre:''; quiet=false; continue }
      /* marks and NAGs glued on (Nf3$1, O-O+=, Qh7+-) and the ellipsis move number (3…a6) are read too (13 Nov 2026):
         they used to make the move "not legal" and drop the rest of the line */
      const glued=(t.match(/\$(\d+)$/)||[])[1], t2=t.replace(/\$\d+$/,'');
      const mk=(t2.match(/[!?]+$/)||[''])[0]||(glued&&NAGS[+glued])||'';
      const san=t2.replace(/^\d+\s*(?:\.+|…)/,'').replace(/^(?:\.+|…)/,'').replace(/[!?]+$/,'').replace(/(?:\+\/?[-=]|=\/?\+|-\/?\+|[±∓⩲⩱∞□⨀])+$/,'').replace(/^0-0-0/,'O-O-O').replace(/^0-0/,'O-O');
      if(!san||(/^\d+$/.test(san)&&san!=='0000')||san==='e.p.') continue;
      /* a move of a line that already broke: a variation after it is an alternative to a move that was never placed,
         so it is skipped too (it used to start from the last real move's position: wrong side to move, or wrong moves) */
      if(broken){ before=null; continue }
      /* a null move (--, Z0, or 0000 as converted files write it) ends its line; a variation right after it is an
         alternative to the null move, from this position */
      if(san==='--'||san==='Z0'||san==='0000'){ before=g.fen(); lastKey=null; broken=true; continue }
      const fb=g.fen(); const r=play(g,san);
      if(!r){ if(!quiet) bad++; broken=true; continue }
      const uci=r.from+r.to+(r.promotion||'');
      const key=normKey(fb); add(key,uci); before=fb; placed=true; quiet=false;
      lastKey=posId(key)+'|'+uci;
      if(mk) addMark(lastKey,mk); if(carry.length){ for(const c of carry) addText(lastKey,c); carry=[] } if(pre){ addText(lastKey,pre); pre='' }
    }
    /* text from moveless chapters at the end of the file (a "Conclusion") has no next chapter: it stays on the last move read */
    if(pre&&!placed) carry.push(pre); if(carry.length&&(lastKey||prevKey)) for(const c of carry) addText(lastKey||prevKey,c);
    for(const k in notes) if(!notes[k].mk&&!notes[k].text&&!notes[k].sh) delete notes[k];
    return {edges,notes,games,bad,starts};
  }
  return {normKey,posId,NAGS,shapes,cleanNote,read};
})();
