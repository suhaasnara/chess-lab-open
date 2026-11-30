/* shared/accuracy.js: Lichess's accuracy, checked against tests/fixtures/accuracy.json (tools/build_accuracy_fixture.js).
   Three kinds of check: lila's own test targets, what Lichess printed for 50 public games, and the fixture's exact
   numbers (which keep the Workstation's and Proph's ports in step with this file). */
'use strict';
const path=require('path');

module.exports=async H=>{
  const {assert,section}=H;
  const A=require(path.join(__dirname,'..','site','shared','accuracy.js'));
  const F=require('./fixtures/accuracy.json');
  const close=(a,b)=>(a==null&&b==null)||(a!=null&&b!=null&&Math.abs(a-b)<1e-9);
  const sameMap=(a,b)=>{ const k=new Set([...Object.keys(a||{}),...Object.keys(b||{})]); return [...k].every(x=>close(a[x],b[x])) };
  /* every output of the reference against the fixture's expect */
  function matches(c){
    const e=c.expect, g=A.game(c.evals,c.firstWhite), p=A.acpl(c.evals,c.firstWhite), m=A.moves(c.evals,c.firstWhite);
    const adv=c.evals.slice(1).map((x,i)=>A.advice(c.evals[i],x,(i%2===0)===!!c.firstWhite,(c.bestPlayed||[]).includes(i)));
    let ok=close(g.white,e.game.white)&&close(g.black,e.game.black)&&close(p.white,e.acpl.white)&&close(p.black,e.acpl.black)
      &&m.length===e.moves.length&&m.every((x,i)=>x.ply===e.moves[i][0]&&close(x.accuracy,e.moves[i][1]))
      &&adv.join()===e.advice.join();
    if(c.div){ const ph=A.phases(c.evals,c.firstWhite,c.div); ok=ok&&sameMap(ph.white,e.phases.white)&&sameMap(ph.black,e.phases.black) }
    return ok;
  }

  section('t135: accuracy (shared/accuracy.js): Win% and one move, as Lichess');
  {
    assert(F.winPct.every(([cp,v])=>close(A.winPct(cp),v)),'Win% from centipawns matches the fixture, capped at ±1000 cp');
    assert(Math.abs(A.winPct(0)-50)<1e-12&&Math.abs(A.winPct(100)-59.1)<0.1&&A.winPct(2000)===A.winPct(1000),
      'Win%: 0 cp is 50, +1 pawn about 59, anything past +10 counts as +10');
    assert(F.move.every(([b,a,v])=>close(A.move(b,a),v)),'move accuracy matches the fixture');
    assert(A.move(50,50)===100&&A.move(50,60)===100,'a move that keeps or raises Win% scores 100');
    assert(Math.abs(A.move(50,40)-(103.1668100711649*Math.exp(-0.04354415386753951*10)-3.166924740191411+1))<1e-12,
      'a 10-point drop: Lichess’s curve plus its 1-point bonus');
  }

  section('t136: accuracy: lila’s own test cases (AccuracyPercentTest)');
  {
    let inTol=0, n=0;
    for(const c of F.lilaCases){
      const g=A.game(c.evals,c.firstWhite);
      for(const s of ['white','black']){
        const t=c.target[s]; if(!t) continue;
        n++; if(g[s]!=null&&Math.abs(g[s]-t[0])<=t[1]) inTol++; else console.log('   ',c.name,s,g[s],'target',t);
      }
    }
    assert(n>=30&&inTol===n,`every lila target is met within its tolerance (${inTol} of ${n})`);
    const empty=F.lilaCases.filter(c=>c.evals.length===1).every(c=>{ const g=A.game(c.evals,c.firstWhite); return g.white==null&&g.black==null });
    assert(empty,'an empty game has no accuracy for either side');
    const ph=F.edge[0], got=A.phases(ph.evals,ph.firstWhite,ph.div);
    assert(got.white.middlegame<20,'phase accuracy counts the eval before the phase (lila: White’s middlegame under 20)');
    assert(Object.keys(A.phases(F.edge[1].evals,true,{}).white).length===0,'no middlegame, no phase accuracies (as Lichess)');
  }

  section('t137: accuracy: 50 public Lichess games, against what Lichess printed');
  {
    let acc=0, acpl=0, n=0, jOk=0, jN=0; const off=[];
    for(const c of F.games){
      const g=A.game(c.evals,c.firstWhite), p=A.acpl(c.evals,c.firstWhite);
      const adv=c.evals.slice(1).map((x,i)=>A.advice(c.evals[i],x,(i%2===0)===!!c.firstWhite,c.bestPlayed.includes(i)));
      for(const s of ['white','black']){
        n++;
        if(Math.round(g[s])===c.lichess[s].accuracy) acc++; else off.push(`${c.id} ${s}`);
        if(Math.round(p[s])===c.lichess[s].acpl) acpl++;
      }
      for(const [ply,name] of c.lichess.judgments){ jN++; if(adv[ply]===name) jOk++ }
    }
    const known=Object.keys(F.knownOff||{});
    assert(F.games.length>=50,'the fixture holds at least 50 analysed games');
    assert(off.every(o=>known.includes(o.split(' ')[0]))&&acc>=n-known.length,
      `game accuracy rounds to Lichess’s figure (${acc} of ${n}; the rest are listed in knownOff: Lichess’s own start eval)`);
    assert(acpl===n,`average centipawn loss rounds to Lichess’s (${acpl} of ${n})`);
    assert(jN>=400&&jOk===jN,`every inaccuracy, mistake and blunder Lichess marked is marked the same here (${jOk} of ${jN})`);
    assert(F.games.reduce((k,c)=>k+c.bestPlayed.length,0)<=10,'only a few moves were the engine\u2019s own choice yet over a mark\u2019s drop (bestPlayed, inferred from the export)');
  }

  section('t138: accuracy: the reference output the ports check against');
  {
    const all=[...F.lilaCases,...F.edge,...F.games], bad=all.filter(c=>!matches(c)).map(c=>c.name||c.id);
    assert(bad.length===0,`every case matches the fixture exactly (game, ACPL, each move, advice, phases): ${all.length} cases`+(bad.length?' — off: '+bad.join(', '):''));
    const u=F.edge.find(c=>/unknown evals/.test(c.name)), m=A.moves(u.evals,true).map(x=>x.ply);
    assert(!m.includes(1)&&!m.includes(2)&&!m.includes(6)&&!m.includes(7)&&!m.includes(8),'a move next to an unknown eval gets no accuracy');
    const b=F.edge.find(c=>/Black to move/.test(c.name)), bm=A.moves(b.evals,false);
    assert(bm[0].white===false&&bm[1].white===true,'set up with Black to move: the first move is Black’s');
    assert(A.advice({mate:2},850,true)==='mistake'&&A.advice(-750,{mate:-3},true)==='mistake'&&A.advice(-1200,{mate:-3},true)==='inaccuracy'&&A.advice(-30,{mate:3},false)==='blunder'&&A.advice(-30,{mate:3},false,true)==='',
      'mate advice: losing a forced mate but staying above +7 is a mistake; allowing one from −7.5 is a mistake, from −12 an inaccuracy; allowing one from equal is a blunder, unless it was the engine\u2019s own move');
    assert(A.game([15,{eval:20},{mate:1},{mate:0}],true).black!=null&&A.norm({eval:20}).cp===20,'Lichess’s export shape ({eval}, {mate}) is read as is');
  }
};
