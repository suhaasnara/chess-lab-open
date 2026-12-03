/* Shared (Chess Lab, Think Ahead, the Workstation and Proph check against it). Home: chess-lab-open/site/shared/ (MIT).
   "Computer analysis" as Lichess writes it into a game, 3 Dec 2026: on a judged move the sign, Lichess's sentence, and
   the engine's line as a side line with its eval after the last move:

     19. Be2?! { Inaccuracy. Bc4 was best. } (19. Bc4 Rfd8 20. d5 Bf8 { +0.6 }) 19... Rfd8

   Which moves are judged, and how, is shared/accuracy.js (Accuracy.advice, Accuracy.mateSequence). This file writes
   the words and cuts the line. Written from scratch; lila's source was read for the exact sentences, not copied
   (lila is AGPL-3.0; see CREDITS.md). Read 3 Dec 2026:
     lila modules/tree/src/main/Advice.scala      makeComment: "<Judgement>." or the mate sentence + "." and then
                                                  " <best move> was best." (on the mate sentences too)
     lila modules/tree/src/main/Info.scala        LineMaxPlies = 12: Lichess keeps at most 12 plies of the line
     lila modules/analyse/src/main/Annotator.scala  the sign, the comment and the line go on the move played
   Different from Lichess on purpose: Lichess prints the whole line it kept (up to 12 plies); here the line is cut to
   4 plies and runs on only while it is forcing (rule below), still never past 12. And the eval goes after the line's
   last move, not in front of the sentence as "(0.31 → -0.5)".
   Checked by tests/advice.js against tests/fixtures/advice.json (tools/build_advice_fixture.js), which the ports use.

     Advice.annotate({fen, played, judgement, sequence, pv, eval}) -> null or
         {glyph, comment, san, best, lineUci, lineSan, evalText, moveNumber, white, pgn}
       fen        the position before the move
       played     the move played, UCI (e2e4, e7e8q); SAN is accepted here too
       judgement  'inaccuracy' | 'mistake' | 'blunder' (Accuracy.advice); anything else: null
       sequence   'created' | 'lost' | '' (Accuracy.mateSequence): which sentence
       pv         the engine's line from fen, UCI moves (SharedEngine.analyse(...)[0].pv)
       eval       that line's eval from White's side: centipawns (a number or {cp}) or {mate: n} (+ White mates)
     Advice.cut(fen, pv)            {uci: [...], san: [...]}: the line, cut (rule at cut() below)
     Advice.evalText(eval)          '+0.6' | '-1.3' | '0.0' | '#3' | '#-3' | '' (unknown)
     Advice.sentence(judgement, sequence, bestSan)   Lichess's comment
     Advice.pgn(a)                  one annotated move as PGN text (a = what annotate returned)
     Advice.parse(comment)          {judgement, sequence, best} when the comment is one of these sentences, else null
     Advice.recognise(comment, firstSanOfSideLine)   true when a move's comment and side line are this annotation
     Advice.Chess                   the rules library (vendor/chess.js); found by itself in a page and in Node */
'use strict';
(function(root){
  const GLYPH={inaccuracy:'?!',mistake:'?',blunder:'??'};
  const NAME={inaccuracy:'Inaccuracy',mistake:'Mistake',blunder:'Blunder'};
  const MATE={created:'Checkmate is now unavoidable',lost:'Lost forced checkmate sequence'};
  const MIN=4, MAX=12;
  const UCI=/^[a-h][1-8][a-h][1-8][qrbn]?$/;

  const api={GLYPH,MIN,MAX,Chess:null};
  function lib(){
    if(api.Chess) return api.Chess;
    if(root&&root.Chess) return api.Chess=root.Chess;
    if(typeof require==='function'){ try{ const m=require('../vendor/chess.js'); return api.Chess=m.Chess||m }catch(e){} }
    throw new Error('Advice needs chess.js: set Advice.Chess');
  }
  function board(fen){ const C=lib(), g=new C(); return typeof fen==='string'&&g.load(fen)?g:null }
  /* the legal move a UCI string names, exactly: a promotion needs its letter, any other move must not have one */
  function legal(g,uci){
    if(typeof uci!=='string'||!UCI.test(uci)) return null;
    return g.moves({verbose:true}).find(m=>m.from+m.to+(m.promotion||'')===uci)||null;
  }

  /* The line, cut. For each move of the pv in turn, stop (before it) at the first of:
       1. 12 moves are already kept;
       2. the move is missing, not a UCI move, or not legal in the position reached (never an invented move);
       3. 4 or more moves are already kept and the move is quiet: not a capture (en passant counts), not a promotion,
          not a check (mate counts), and not played out of check.
     Otherwise keep it and play it. So: at least 4 plies when the pv has them, then on while the line stays forcing. */
  function cut(fen,pv){
    const out={uci:[],san:[]}, g=board(fen);
    if(!g||!Array.isArray(pv)) return out;
    for(const u of pv){
      if(out.uci.length>=MAX) break;
      const m=legal(g,u); if(!m) break;
      const inCheck=g.in_check(), capture=/[ce]/.test(m.flags), promo=!!m.promotion;
      const done=g.move(m.san);
      if(out.uci.length>=MIN&&!capture&&!promo&&!inCheck&&!g.in_check()){ g.undo(); break }
      out.uci.push(u); out.san.push(done.san);
    }
    return out;
  }

  /* The eval as text, from White's side. Centipawns are rounded to a whole number, then to tenths of a pawn, both half
     away from zero (done on whole numbers, so every port agrees): 4 -> 0.0, 5 -> +0.1, -5 -> -0.1, 14 -> +0.1,
     15 -> +0.2. Zero has no sign. Mate: #3 (White mates in 3), #-3 (Black does). Unknown, or mate 0: ''. */
  function evalText(e){
    if(e==null) return '';
    if(typeof e==='object'&&e.mate!=null){ const n=Math.trunc(+e.mate); return Number.isFinite(n)&&n!==0?'#'+n:'' }
    const v=typeof e==='object'?e.cp:e;
    if(v==null||!Number.isFinite(+v)) return '';
    const half=x=>Math.floor(x+0.5);                       /* x >= 0 */
    const cp=half(Math.abs(+v)), t=Math.floor((cp+5)/10);  /* tenths of a pawn */
    if(t===0) return '0.0';
    return (+v<0?'-':'+')+Math.floor(t/10)+'.'+(t%10);
  }

  const sentence=(judgement,sequence,best)=>(MATE[sequence]||NAME[judgement])+'. '+best+' was best.';

  /* One annotated move as PGN text. Numbers: the move played and the line's first move always carry theirs
     ("19." for White, "19..." for Black); after that only White's moves do. */
  function numbered(sans,moveNumber,white){
    let n=moveNumber, w=white; const out=[];
    sans.forEach((s,i)=>{ if(w) out.push(n+'. '+s); else out.push(i===0?n+'... '+s:s); if(!w) n++; w=!w });
    return out.join(' ');
  }
  function pgn(a){
    const no=a.moveNumber+(a.white?'. ':'... ');
    return no+a.san+a.glyph+' { '+a.comment+' } ('+numbered(a.lineSan,a.moveNumber,a.white)+(a.evalText?' { '+a.evalText+' }':'')+')';
  }

  function annotate(o){
    if(!o||!GLYPH[o.judgement]) return null;
    const g=board(o.fen); if(!g) return null;
    if(!Array.isArray(o.pv)||!o.pv.length) return null;
    let mv=legal(g,o.played);
    if(!mv&&typeof o.played==='string'&&!UCI.test(o.played)){ const t=g.move(o.played,{sloppy:true}); if(t){ g.undo(); mv=t } }
    if(!mv) return null;
    if(mv.from+mv.to+(mv.promotion||'')===o.pv[0]) return null;   /* the engine's own move: nothing to say */
    const line=cut(o.fen,o.pv); if(!line.uci.length) return null;
    const parts=String(o.fen).split(' ');
    const a={glyph:GLYPH[o.judgement],comment:sentence(o.judgement,o.sequence,line.san[0]),san:mv.san,best:line.san[0],
      lineUci:line.uci,lineSan:line.san,evalText:evalText(o.eval),moveNumber:parseInt(parts[5],10)||1,white:parts[1]!=='b'};
    a.pgn=pgn(a);
    return a;
  }

  /* Recognising the annotation again (for "Remove computer analysis", and so a second run adds nothing). A comment is
     one of ours when, trimmed, it is exactly "<S>. <move> was best." with S one of the five sentences. Lichess's own
     export puts "(0.31 → -0.5) " in front: that is accepted too, so a game annotated on Lichess isn't annotated twice.
     The move and its side line are the annotation when the comment parses and the side line's first move is that
     move (compared without trailing + # ! ?). To remove it: drop that comment, that side line, and a ?!, ? or ?? on
     the move. */
  const RE=/^(?:\([^()]*\) )?(Inaccuracy|Mistake|Blunder|Checkmate is now unavoidable|Lost forced checkmate sequence)\. (\S+) was best\.$/;
  const bare=s=>String(s==null?'':s).trim().replace(/[+#!?]+$/,'');
  function parse(comment){
    const m=RE.exec(String(comment==null?'':comment).trim()); if(!m) return null;
    const judgement={Inaccuracy:'inaccuracy',Mistake:'mistake',Blunder:'blunder'}[m[1]]||'';
    return {judgement,sequence:m[1]===MATE.created?'created':m[1]===MATE.lost?'lost':'',best:m[2]};
  }
  function recognise(comment,firstSan){ const p=parse(comment); return !!p&&bare(firstSan)!==''&&bare(p.best)===bare(firstSan) }

  Object.assign(api,{annotate,cut,evalText,sentence,pgn,parse,recognise});
  if(typeof module==='object'&&module.exports) module.exports=api;
  if(root) root.Advice=api;
})(typeof window!=='undefined'?window:null);
