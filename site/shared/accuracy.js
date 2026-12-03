/* Shared (Chess Lab, Think Ahead, the Workstation and Proph check against it). Home: chess-lab-open/site/shared/ (MIT).
   Lichess's accuracy method (https://lichess.org/page/accuracy), written here from scratch. Its source was read for the
   exact constants and rules, not copied (lila is AGPL-3.0, scalachess MIT; see CREDITS.md). Read 30 Nov 2026:
     lila modules/analyse/src/main/AccuracyPercent.scala   move and game accuracy, phase accuracy
     lila modules/analyse/src/main/AccuracyCP.scala        average centipawn loss
     lila modules/tree/src/main/Advice.scala               inaccuracy / mistake / blunder, mate rules
     scalachess core/src/main/scala/eval.scala             Win% and the ±1000 cp ceiling
   Checked by tests/accuracy.js against tests/fixtures/accuracy.json (lila's own test cases and 50 public Lichess games
   with the accuracy, ACPL and judgments Lichess printed for them).

   Evals: one per position, from White's side, the start position first, so a game of n moves has n + 1 evals. Each is a
   number (centipawns), {cp}, {mate} (moves to mate, + White mates, − Black mates; 0 = the side to move is mated) or
   null (unknown). `firstWhite` says whether White plays the first move (false for a game set up with Black to move).
   When a game report has no eval for the start position, Lichess uses +15 cp (Accuracy.INITIAL).

     Accuracy.winPct(cp)                       White's Win% (0–100) from centipawns, capped at ±1000 cp
     Accuracy.move(before, after)              one move's accuracy from the mover's Win% before and after
     Accuracy.moves(evals, firstWhite)         [{ply, white, accuracy, before, after}] for each move with both evals
     Accuracy.game(evals, firstWhite)          {white, black}: Lichess's game accuracy (null for a side with no moves)
     Accuracy.divide(fens)                     {middle, end}: Lichess's Divider (scalachess Divider.scala) over the
                                               positions, the start first; each is a ply index or null
     Accuracy.phases(evals, firstWhite, div)   {white: {opening, middlegame, endgame}, black: …}; div = {middle, end}
                                               as plies (Accuracy.divide), startPly 0 unless div.start says otherwise
     Accuracy.acpl(evals, firstWhite)          {white, black}: average centipawn loss (unrounded; Lichess rounds)
     Accuracy.advice(prev, next, moverWhite, playedBest)
                                               'inaccuracy' | 'mistake' | 'blunder' | '' for one move. Lichess marks
                                               a move only when its engine has a better line, so pass playedBest =
                                               true when the move played was the engine's first choice (no mark)
     Accuracy.mateSequence(prev, next, moverWhite)
                                               'created' | 'lost' | '': which of Lichess's two mate sentences a marked
                                               move gets (shared/advice.js writes the sentence and the engine's line) */
'use strict';
(function(root){
  const CEILING=1000, INITIAL=15, MULT=-0.00368208;
  const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));

  /* an eval as {cp} or {mate} (or null), whatever shape it came in */
  function norm(e){
    if(e==null) return null;
    if(typeof e==='number') return Number.isFinite(e)?{cp:e}:null;
    if(e.mate!=null&&Number.isFinite(+e.mate)) return {mate:+e.mate};
    if(e.cp!=null&&Number.isFinite(+e.cp)) return {cp:+e.cp};
    if(e.eval!=null&&Number.isFinite(+e.eval)) return {cp:+e.eval};   /* Lichess's export: {eval} or {mate} */
    return null;
  }
  /* lila's forceAsCp then the ceiling: a mate counts as ±1000. Mate 0 means the side to move is mated. */
  function forcedCp(e,whiteToMove){
    if(!e) return null;
    if(e.cp!=null) return clamp(e.cp,-CEILING,CEILING);
    if(e.mate>0) return CEILING;
    if(e.mate<0) return -CEILING;
    return whiteToMove?-CEILING:CEILING;
  }
  /* winningChances on −1..1 (no ceiling here: Advice uses it raw) */
  const winningChances=cp=>clamp(2/(1+Math.exp(MULT*cp))-1,-1,1);
  const winPct=cp=>50+50*winningChances(clamp(cp,-CEILING,CEILING));

  function move(before,after){
    if(after>=before) return 100;
    const raw=103.1668100711649*Math.exp(-0.04354415386753951*(before-after))+-3.166924740191411;
    return clamp(raw+1,0,100);   /* +1: Lichess's "uncertainty bonus (due to imperfect analysis)" */
  }

  /* White to move at position i? */
  const whiteAt=(i,firstWhite)=>(i%2===0)===!!firstWhite;
  const winPcts=(evals,firstWhite)=>evals.map((e,i)=>{ const c=forcedCp(norm(e),whiteAt(i,firstWhite)); return c==null?null:winPct(c) });

  function moves(evals,firstWhite=true){
    const w=winPcts(evals,firstWhite), out=[];
    for(let i=0;i+1<w.length;i++){
      if(w[i]==null||w[i+1]==null) continue;
      const white=whiteAt(i,firstWhite), b=white?w[i]:100-w[i], a=white?w[i+1]:100-w[i+1];
      out.push({ply:i,white,accuracy:move(b,a),before:b,after:a});
    }
    return out;
  }

  /* population standard deviation, as scalalib's Maths.standardDeviation */
  function sd(a){ const m=a.reduce((s,x)=>s+x,0)/a.length; return Math.sqrt(a.reduce((s,x)=>s+(x-m)**2,0)/a.length) }
  /* harmonic mean with each value floored at 1 (Maths.harmonicMean) */
  const harmonic=a=>a.length?a.length/a.reduce((s,v)=>s+1/Math.max(1,v),0):null;
  function weightedMean(pairs){
    if(!pairs.length) return null;
    let v=0,w=0; for(const [x,k] of pairs){ v+=x*k; w+=k }
    return w!==0?v/w:null;
  }

  /* gameAccuracy: the mean of a volatility-weighted mean and a harmonic mean, per side */
  function game(evals,firstWhite=true){
    const w=winPcts(evals,firstWhite), n=w.length;
    const size=clamp(Math.floor((n-1)/10),2,8);
    const windows=[];
    for(let k=0;k<Math.min(size,n)-2;k++) windows.push(w.slice(0,size));
    if(n<=size){ if(n) windows.push(w.slice()) }        /* Scala's sliding on a short list: one partial window */
    else for(let i=0;i+size<=n;i++) windows.push(w.slice(i,i+size));
    const weights=windows.map(x=>x.some(v=>v==null)?null:clamp(sd(x),0.5,12));
    const by={white:{weighted:[],plain:[]},black:{weighted:[],plain:[]}};
    for(let i=0;i+1<n&&i<weights.length;i++){
      const p=w[i], q=w[i+1], k=weights[i];
      if(p==null||q==null||k==null) continue;
      const white=whiteAt(i,firstWhite);
      const acc=white?move(p,q):move(q,p);
      const s=by[white?'white':'black']; s.weighted.push([acc,k]); s.plain.push(acc);
    }
    const side=s=>{ const a=weightedMean(s.weighted), h=harmonic(s.plain); return a==null||h==null?null:(a+h)/2 };
    return {white:side(by.white),black:side(by.black)};
  }

  /* phaseAccuracies: gameAccuracy on each phase's positions, plus the one before it. No middlegame, no phases. */
  function phases(evals,firstWhite=true,div={}){
    const start=div.start||0, middle=div.middle, end=div.end;
    const empty={white:{},black:{}};
    if(middle==null) return empty;
    const phaseOf=ply=>ply<middle?'opening':(end!=null&&end<=ply)?'endgame':'middlegame';
    /* position i is at ply start + i; White moves first exactly when the start ply is even (Lichess) … */
    const out={white:{},black:{}};
    for(const ph of ['opening','middlegame','endgame']){
      const idx=evals.map((_,i)=>i).filter(i=>phaseOf(start+i)===ph||phaseOf(start+i+1)===ph);
      if(!idx.length) continue;
      /* … and here from the slice's first position: White to move there if that position's ply is even */
      const fw=whiteAt(idx[0],firstWhite);
      const a=game(idx.map(i=>evals[i]),fw);
      if(a.white!=null) out.white[ph]=a.white;
      if(a.black!=null) out.black[ph]=a.black;
    }
    return out;
  }

  /* Divider: the middlegame starts at the first position with 10 or fewer pieces (not kings or pawns), a sparse back
     rank (fewer than 4 of a side's own pieces on it) or "mixedness" over 150; the endgame at the first with 6 or
     fewer. Lichess keeps the middlegame only when it starts before the endgame. */
  function squares(fen){   /* 64 entries, a1 = 0 … h8 = 63: 'w' / 'b' / 'wk' / 'wp' … or '' */
    const out=new Array(64).fill(null), rows=String(fen).split(' ')[0].split('/');
    for(let r=0;r<8&&r<rows.length;r++){ let f=0;
      for(const ch of rows[r]){ if(/\d/.test(ch)){ f+=+ch; continue }
        const sq=f+8*(7-r); if(sq>=0&&sq<64&&f<8) out[sq]={white:ch===ch.toUpperCase(),type:ch.toLowerCase()}; f++ } }
    return out;
  }
  function mixScore(y,w,b){
    switch(w){
      case 0: return b===1?1+y:b===2?(y<6?2+(6-y):0):(b===3||b===4)?(y<7?3+(7-y):0):0;
      case 1: return b===0?1+(8-y):b===1?5+Math.abs(4-y):b===2?4+(7-y):b===3?5+(7-y):0;
      case 2: return b===0?(y>2?2+(y-2):0):b===1?4+(y-1):b===2?7:0;
      case 3: return b===0?(y>1?3+(y-1):0):b===1?5+(y-1):0;
      case 4: return b===0?(y>1?3+(y-1):0):0;
      default: return 0;
    }
  }
  function divide(fens){
    let middle=null, end=null;
    fens.forEach((fen,i)=>{
      const sq=squares(fen);
      const mm=sq.filter(p=>p&&p.type!=='k'&&p.type!=='p').length;
      if(middle==null){
        let wb=0,bb=0; for(let f=0;f<8;f++){ if(sq[f]&&sq[f].white) wb++; if(sq[56+f]&&!sq[56+f].white) bb++ }
        let mix=0;
        for(let y=0;y<7;y++) for(let x=0;x<7;x++){ let w=0,b=0;
          for(const d of [0,1,8,9]){ const p=sq[x+8*y+d]; if(p){ if(p.white) w++; else b++ } }
          mix+=mixScore(y+1,w,b) }
        if(mm<=10||wb<4||bb<4||mix>150) middle=i;
      }
      if(end==null&&mm<=6) end=i;
    });
    if(middle==null) end=null;               /* no middlegame found: no endgame either */
    if(middle!=null&&end!=null&&!(middle<end)) middle=null;
    return {middle,end};
  }

  /* AccuracyCP: each side's moves paired (before, after), the loss clamped at 0, the mean */
  function acpl(evals,firstWhite=true){
    const res={};
    for(const white of [true,false]){
      const off=white===!!firstWhite?0:1, losses=[];
      for(let i=off;i+1<evals.length;i+=2){
        const a=forcedCp(norm(evals[i]),whiteAt(i,firstWhite)), b=forcedCp(norm(evals[i+1]),whiteAt(i+1,firstWhite));
        if(a==null||b==null) continue;
        losses.push(Math.max(0,white?a-b:b-a));
      }
      res[white?'white':'black']=losses.length?losses.reduce((s,x)=>s+x,0)/losses.length:null;
    }
    return res;
  }

  /* Advice: CpAdvice (winning-chance drop 0.1 / 0.2 / 0.3), else MateAdvice. Both from the mover's side. */
  function advice(prev,next,moverWhite,playedBest=false){
    const p=norm(prev), q=norm(next);
    if(playedBest||!p||!q) return '';   /* lila: info.hasVariation, i.e. the engine had a better move */
    if(p.cp!=null&&q.cp!=null){
      const d=winningChances(q.cp)-winningChances(p.cp), delta=moverWhite?-d:d;
      return delta>=0.3?'blunder':delta>=0.2?'mistake':delta>=0.1?'inaccuracy':'';
    }
    const seq=mateSequence(p,q,moverWhite);
    if(!seq) return '';
    const before=p.cp!=null?(moverWhite?p.cp:-p.cp):0, after=q.cp!=null?(moverWhite?q.cp:-q.cp):0;
    if(seq==='created') return before< -999?'inaccuracy':before< -700?'mistake':'blunder';
    return after>999?'inaccuracy':after>700?'mistake':'blunder';
  }
  /* MateSequence: 'created' (the mover had no mate against them and now has: "Checkmate is now unavoidable"), 'lost'
     (the mover had a forced mate and no longer has: "Lost forced checkmate sequence") or ''. shared/advice.js words it. */
  function mateSequence(prev,next,moverWhite){
    const p=norm(prev), q=norm(next); if(!p||!q) return '';
    /* from the mover's side: a mate number, + the mover mates. Before the move the mover is to move; after it, the
       opponent is, so mate 0 there means the opponent is mated (a mate given). */
    const pov=(e,moverToMove)=>{
      if(e.cp!=null) return {cp:moverWhite?e.cp:-e.cp};
      if(e.mate===0) return moverToMove?{mated:true}:{given:true};
      return {mate:moverWhite?e.mate:-e.mate};
    };
    const a=pov(p,true), b=pov(q,false);
    const isMated=x=>x.mated||(x.mate!=null&&x.mate===0);
    if(a.cp!=null&&((b.mate!=null&&b.mate<0)||isMated(b))) return 'created';
    if(a.mate>0&&(b.cp!=null||(b.mate!=null&&b.mate<0)||isMated(b))) return 'lost';
    return '';
  }

  const api={CEILING,INITIAL,winPct,winningChances,move,moves,game,phases,divide,acpl,advice,mateSequence,norm};
  if(typeof module==='object'&&module.exports) module.exports=api;
  if(root) root.Accuracy=api;
})(typeof window!=='undefined'?window:null);
