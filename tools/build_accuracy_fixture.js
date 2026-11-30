/* Builds tests/fixtures/accuracy.json: the cases every port of shared/accuracy.js checks against (this site's tests,
   the Workstation's accuracy.ts, Proph's Accuracy.swift).
     node tools/build_accuracy_fixture.js games.ndjson > tests/fixtures/accuracy.json
   games.ndjson: Lichess's game export with computer analysis, e.g. (public games, CC0; no login)
     curl -H 'Accept: application/x-ndjson' \
       'https://lichess.org/api/games/user/DrNykterstein?max=50&analysed=true&evals=true&accuracy=true&division=true'
   Each case holds the inputs, what Lichess printed (games) or lila's own test target (lilaCases), and `expect`: this
   reference's exact output, which a port must match to 1e-9. From the games only ids, evals, the positions' piece
   placement (for Accuracy.divide) and what Lichess printed are kept. */
'use strict';
const fs=require('fs'), path=require('path');
const A=require(path.join(__dirname,'..','site','shared','accuracy.js'));
const {Chess}=require(path.join(__dirname,'..','site','vendor','chess.js'));

const r9=x=>x==null?null:Math.round(x*1e9)/1e9;
const both=o=>({white:r9(o.white),black:r9(o.black)});
function expectFor(evals,firstWhite,div,bestPlayed=[]){
  const e={game:both(A.game(evals,firstWhite)),acpl:both(A.acpl(evals,firstWhite)),
    moves:A.moves(evals,firstWhite).map(m=>[m.ply,r9(m.accuracy)]),
    advice:evals.slice(1).map((x,i)=>A.advice(evals[i],x,(i%2===0)===!!firstWhite,bestPlayed.includes(i)))};
  if(div){ const p=A.phases(evals,firstWhite,div), f=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,r9(v)]));
    e.phases={white:f(p.white),black:f(p.black)} }
  return e;
}

/* lila modules/analyse/src/test/AccuracyPercentTest.scala, 30 Nov 2026: [name, firstWhite, cps after the start
   position (the start is legacyInitial, +15), white target ± tolerance, black target ± tolerance] */
const fill=(n,x)=>Array.from({length:n},()=>x);
const flat=(n,a)=>[].concat(...fill(n,a));
const LILA=[
  ['empty game',true,[],null,null],
  ['single move',true,[15],null,null],   /* lila: None until both sides have moved; here White gets its 100 */
  ['two good moves',true,[15,15],[100,1],[100,1]],
  ['white blunders on first move',true,[-900,-900],[10,5],[100,1]],
  ['black blunders on first move',true,[15,900],[100,1],[10,5]],
  ['both blunder on first move',true,[-900,0],[10,5],[10,5]],
  ['20 perfect moves',true,fill(20,15),[100,1],[100,1]],
  ['20 perfect moves and a white blunder',true,[...fill(20,15),-900],[50,5],[100,1]],
  ['21 perfect moves and a black blunder',true,[...fill(21,15),900],[100,1],[50,5]],
  ['5 average moves (65 cpl) on each side',true,flat(5,[-50,15]),[76,8],[76,8]],
  ['50 average moves (65 cpl) on each side',true,flat(50,[-50,15]),[76,8],[76,8]],
  ['50 mediocre moves (150 cpl) on each side',true,flat(50,[-135,15]),[54,8],[54,8]],
  ['50 terrible moves (500 cpl) on each side',true,flat(50,[-435,15]),[20,8],[20,8]],
  ['black moves first, empty game',false,[],null,null],
  ['black moves first, single move',false,[15],null,null],
  ['black moves first, two good moves',false,[15,15],[100,1],[100,1]],
  ['black moves first, black blunders on first move',false,[900,900],[100,1],[10,5]],
  ['black moves first, white blunders on first move',false,[15,-900],[10,5],[100,1]],
  ['black moves first, both blunder on first move',false,[900,0],[10,5],[10,5]]
].map(([name,firstWhite,cps,white,black])=>{ const evals=[A.INITIAL,...cps];
  return {name,firstWhite,evals,target:{white,black},expect:expectFor(evals,firstWhite)} });

/* Shapes the games don't cover. Lichess's "phase accuracy uses previous phase eval": positions at plies 0–4 with
   evals 15, 15, 900, 0, 0 and a division of middle 3, end 4: White's middlegame accuracy is under 20. */
const EDGE=[
  {name:'phase accuracy uses previous phase eval (lila)',firstWhite:true,evals:[15,15,900,0,0],div:{middle:3,end:4},
    target:{phases:{white:{middlegame:['<',20]}}}},
  {name:'phases: no middlegame means no phases',firstWhite:true,evals:[15,20,10,30,-40,0],div:{}},
  {name:'phases: opening, middlegame and endgame',firstWhite:true,
    evals:[15,20,18,25,-60,-55,-50,-40,-300,-310,-290,-1000,-1000],div:{middle:4,end:9}},
  {name:'unknown evals: the move and its window drop out',firstWhite:true,evals:[15,20,null,30,25,-200,-180,null,null,-170]},
  {name:'mates count as ±1000; mate 0 at the end is the side to move mated',firstWhite:true,
    evals:[15,40,{cp:620},{mate:4},{mate:3},{mate:2},{mate:1},{mate:0}]},
  {name:'Black mates White; mate 0 with White to move',firstWhite:true,evals:[15,-30,-900,{mate:-2},{mate:-1},{mate:-1},{mate:0}]},
  {name:'mate advice: a forced mate allowed and one lost',firstWhite:true,
    evals:[15,-750,{mate:-3},-1200,{mate:2},850,{mate:-4},{mate:5},-20]},
  {name:'set up with Black to move',firstWhite:false,evals:[-40,-35,-30,-250,-240,60,55]}
].map(c=>({...c,expect:expectFor(c.evals,c.firstWhite,c.div)}));

const WINPCT=[-5000,-1000,-999,-500,-300,-100,-50,-15,0,15,50,100,300,500,999,1000,5000].map(cp=>[cp,r9(A.winPct(cp))]);
const MOVE=[[50,50],[50,60],[60,50],[50,45],[50,40],[50,30],[90,10],[100,0],[70,69.99]].map(([b,a])=>[b,a,r9(A.move(b,a))]);

const src=process.argv[2];
if(!src){ console.error('usage: node tools/build_accuracy_fixture.js games.ndjson'); process.exit(2) }
const GAMES=fs.readFileSync(src,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse)
  .filter(g=>g.variant==='standard'&&g.analysis&&g.players.white.analysis&&g.players.black.analysis)
  .map(g=>{
    const firstWhite=!g.initialFen||/ w /.test(g.initialFen);
    const evals=[A.INITIAL,...g.analysis.map(a=>a.mate!=null?{mate:a.mate}:a.eval!=null?a.eval:null)];
    const side=s=>{ const p=g.players[s].analysis; return {accuracy:p.accuracy,acpl:p.acpl,inaccuracy:p.inaccuracy,mistake:p.mistake,blunder:p.blunder} };
    const judgments=g.analysis.map((a,i)=>a.judgment?[i,a.judgment.name.toLowerCase()]:null).filter(Boolean);
    /* Lichess judges only moves where its engine had a better line, and its export carries a line only with a
       judgment. So a move the formula would mark that Lichess left unmarked was the engine's own choice: */
    const bestPlayed=g.analysis.map((a,i)=>!a.judgment&&A.advice(evals[i],evals[i+1],(i%2===0)===firstWhite)?i:null).filter(i=>i!=null);
    const c=new Chess(g.initialFen||undefined), fens=[c.fen().split(' ')[0]];
    for(const m of (g.moves||'').split(' ').filter(Boolean)){ if(!c.move(m)) break; fens.push(c.fen().split(' ')[0]) }
    const division=g.division?{middle:g.division.middle??null,end:g.division.end??null}:null;
    const ex=expectFor(evals,firstWhite,A.divide(fens),bestPlayed); ex.division=A.divide(fens);
    return {id:g.id,firstWhite,evals,fens,bestPlayed,lichess:{white:side('white'),black:side('black'),judgments,division},expect:ex};
  });

const out={
  about:'Parity cases for site/shared/accuracy.js (Lichess accuracy). Evals: one per position from White’s side, the start '+
    'position first (+15 when unknown, as Lichess); a number is centipawns, {mate} is moves to mate (+ White mates, 0 = '+
    'the side to move is mated), null unknown. expect = the reference output (match to 1e-9). Games: public Lichess '+
    'games (CC0) with the accuracy, ACPL and judgments Lichess printed; Lichess rounds accuracy and ACPL to integers. '+
    'Lichess now keeps the start position’s own eval but doesn’t export it, so a game can be off by one point '+
    'against Lichess (see knownOff). fens: each position\u2019s piece placement, the start first; lichess.division is '+
    'Lichess\u2019s own split (Accuracy.divide must match it). bestPlayed: plies where the move played was Lichess\u2019s engine\u2019s choice (it marks '+
    'only moves with a better line), inferred from the export: those get no mark.',
  built:'tools/build_accuracy_fixture.js',
  winPct:WINPCT, move:MOVE, lilaCases:LILA, edge:EDGE, games:GAMES,
  knownOff:{'6p6wZYne':'Black 60.46 here, 61 on Lichess: its stored start eval (about +0.25, not exported) gives 61'}
};
process.stdout.write(JSON.stringify(out)+'\n');
