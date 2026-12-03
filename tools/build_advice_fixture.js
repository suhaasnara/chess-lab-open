/* Builds tests/fixtures/advice.json: the cases every port of shared/advice.js checks against (this site's tests, the
   private kit through its pin, the Workstation's TypeScript and Proph's Swift).
     node tools/build_advice_fixture.js > tests/fixtures/advice.json
   Each case holds the inputs of Advice.annotate and `expect`: this reference's exact output (null = no annotation), so
   a port is tested without running JavaScript. All positions are made up here or are book openings; no game of anyone's. */
'use strict';
const path=require('path');
const A=require(path.join(__dirname,'..','site','shared','advice.js'));
const Acc=require(path.join(__dirname,'..','site','shared','accuracy.js'));
const {Chess}=require(path.join(__dirname,'..','site','vendor','chess.js'));

/* helpers for writing the cases in SAN: a position after some moves, and a SAN line as UCI (throws on an illegal move) */
const START='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
function after(sans,fen=START){ const g=new Chess(fen); for(const s of sans.split(' ')){ if(!g.move(s)) throw new Error('illegal '+s+' in '+sans) } return g.fen() }
function uci(fen,sans){ const g=new Chess(fen); return sans.split(' ').map(s=>{ const m=g.move(s); if(!m) throw new Error('illegal '+s+' in '+sans+' from '+fen); return m.from+m.to+(m.promotion||'') }) }
const one=(fen,san)=>uci(fen,san)[0];

const ITALIAN=after('e4 e5 Nf3 Nc6 Bc4 Bc5');            /* White, move 4 */
const ITALIAN_B=after('e4 e5 Nf3 Nc6 Bc4');              /* Black, move 3 */
const QGD=after('d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7');          /* White, move 5 */
const CENTRE=after('e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4');   /* Black, move 5 */
const QUIET_Q='6k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 30';
const PERPETUAL='4Q3/6pk/7p/8/8/8/qr3PPP/6K1 w - - 0 40';
const PAWN='8/8/8/P7/8/5k2/8/K7 w - - 0 60';
const PAWN7='8/P7/8/8/8/5k2/8/K7 w - - 0 62';
const KSIDE=after('e4 e5 Nf3 Nc6 Bc4 Bc5 d3 Nf6');       /* White, move 5: both sides can castle short */
const QSIDE=after('d4 d5 Nc3 Nc6 Bf4 Bf5 Qd2 Qd7');      /* White, move 5: both sides can castle long */
const SCHOLAR_B=after('e4 e5 Bc4 Nc6 Qh5');              /* Black, move 3 */
const SCHOLAR_W=after('e4 e5 Bc4 Nc6 Qh5 Nf6');          /* White, move 4: Qxf7 mates */
const FOOL_W=after('f3 e5');                             /* White, move 2 */
const FOOL_B=after('f3 e5 g4');                          /* Black, move 2: Qh4 mates */
const LADDER='8/8/7k/8/R7/1R6/8/6K1 w - - 0 50';
const perp='Qe4+ Kg8 Qe8+ Kh7 Qe4+ Kg8 Qe8+ Kh7 Qe4+ Kg8 Qe8+ Kh7 Qe4+ Kg8 Qe8+ Kh7';

const C=(name,fen,playedSan,judgement,sequence,pv,ev)=>({name,input:{fen,played:one(fen,playedSan),judgement,sequence,pv,eval:ev}});
const raw=(name,input)=>({name,input});
const CASES=[
  /* each judgement, both colours, quiet lines that stop at 4 plies */
  C('White inaccuracy: a quiet line stops at 4 plies',ITALIAN,'h3','inaccuracy','',uci(ITALIAN,'c3 Nf6 d3 d6 O-O a6'),34),
  C('White mistake',ITALIAN,'Ng5','mistake','',uci(ITALIAN,'c3 Nf6 d3 d6 O-O a6'),{cp:34}),
  C('White blunder',ITALIAN,'Bxf7+','blunder','',uci(ITALIAN,'c3 Nf6 d3 d6 O-O a6'),28),
  C('Black inaccuracy: the line is numbered 3...',ITALIAN_B,'h6','inaccuracy','',uci(ITALIAN_B,'Bc5 c3 Nf6 d3 d6'),25),
  C('Black mistake',ITALIAN_B,'f6','mistake','',uci(ITALIAN_B,'Bc5 c3 Nf6 d3 d6'),25),
  C('Black blunder, Black is better: the eval is negative',ITALIAN_B,'Qh4','blunder','',uci(ITALIAN_B,'Nf6 d3 Bc5 c3 d6'),-130),
  /* the cut */
  C('a pv of exactly 4 plies',ITALIAN,'h3','inaccuracy','',uci(ITALIAN,'c3 Nf6 d3 d6'),30),
  C('a pv shorter than 4: 2 plies',ITALIAN,'h3','inaccuracy','',uci(ITALIAN,'c3 Nf6'),30),
  C('a pv of 1 ply',ITALIAN,'h3','inaccuracy','',uci(ITALIAN,'c3'),30),
  C('extended through captures: 4 quiet plies, 4 captures, then a quiet move ends it (8)',QGD,'c5','inaccuracy','',uci(QGD,'e3 O-O Nf3 h6 Bxf6 Bxf6 cxd5 exd5 Bd3 c6'),41),
  C('captures and checks inside the first 4, then a capture with check and the recapture (6)',CENTRE,'Bb6','mistake','',uci(CENTRE,'exd4 cxd4 Bb4+ Bd2 Bxd2+ Nbxd2 d5 exd5 Nxd5 O-O'),10),
  C('a quiet check and a quiet answer to it extend the line (6)',QUIET_Q,'Qd2','inaccuracy','',uci(QUIET_Q,'h3 h6 Kh2 Kh7 Qd3+ g6 Qd4 Kg8'),910),
  C('the 12-ply cap: a perpetual check of 16 plies',PERPETUAL,'Qe5','blunder','',uci(PERPETUAL,perp),0),
  C('a pv of exactly 12 forcing plies',PERPETUAL,'Qe5','blunder','',uci(PERPETUAL,perp).slice(0,12),0),
  C('en passant counts as a capture (6)',START,'a3','inaccuracy','',uci(START,'e4 a6 e5 d5 exd6 Qxd6 Nf3 Nc6'),30),
  C('a promotion with check, the king steps out, then a quiet move ends it (6)',PAWN,'Kb2','blunder','',uci(PAWN,'a6 Ke4 a7 Kd5 a8=Q+ Kd6 Kb2'),880),
  C('a promotion without check extends the line by itself (5)',PAWN,'Kb2','blunder','',uci(PAWN,'a6 Ke4 a7 Ke5 a8=Q Kf5 Kb2'),880),
  C('an underpromotion in the line',PAWN7,'Kb2','mistake','',uci(PAWN7,'a8=N Ke4 Nb6 Kd4 Kb2'),0),
  C('played a8=Q, the engine wanted a8=N: a different move, so annotated',PAWN7,'a8=Q','inaccuracy','',uci(PAWN7,'a8=N Ke4 Nb6 Kd4'),120),
  C('castling short, both sides',KSIDE,'h3','inaccuracy','',uci(KSIDE,'O-O O-O Nc3 d6 Bg5'),22),
  C('castling long, both sides',QSIDE,'h3','inaccuracy','',uci(QSIDE,'O-O-O O-O-O f3 f6 e4'),18),
  /* never an invented move */
  raw('an illegal move at ply 3 ends the line at 2',{fen:ITALIAN,played:one(ITALIAN,'h3'),judgement:'inaccuracy',sequence:'',pv:[...uci(ITALIAN,'c3 Nf6'),'e1e5','d7d6'],eval:30}),
  raw('an illegal move inside the forcing run ends the line there (5)',{fen:QGD,played:one(QGD,'c5'),judgement:'inaccuracy',sequence:'',pv:[...uci(QGD,'e3 O-O Nf3 h6 Bxf6'),'a8a1','c4d5'],eval:41}),
  raw('a token that is not a move ends the line',{fen:ITALIAN,played:one(ITALIAN,'h3'),judgement:'inaccuracy',sequence:'',pv:[...uci(ITALIAN,'c3 Nf6 d3'),'(none)','e1g1'],eval:30}),
  raw('castling written king-takes-rook (e1h1) is not a legal UCI move here: the line ends before it',{fen:KSIDE,played:one(KSIDE,'h3'),judgement:'inaccuracy',sequence:'',pv:[...uci(KSIDE,'Nc3 d6'),'e1h1','e8g8'],eval:22}),
  raw('a promotion without its letter is not a move: the line ends before it',{fen:PAWN,played:one(PAWN,'Kb2'),judgement:'blunder',sequence:'',pv:[...uci(PAWN,'a6 Ke4 a7 Kd5'),'a7a8','d5d6'],eval:880}),
  /* mates */
  C('Black allows mate: "Checkmate is now unavoidable", with the best move',SCHOLAR_B,'Nf6','blunder','created',uci(SCHOLAR_B,'g6 Qf3 Nf6 Ne2 Bg7'),-20),
  raw('White misses mate in 1: "Lost forced checkmate sequence"; the line is the mate and the pv runs on past it',{fen:SCHOLAR_W,played:one(SCHOLAR_W,'d3'),judgement:'blunder',sequence:'lost',pv:[one(SCHOLAR_W,'Qxf7#'),'e8f7','c4f7'],eval:{mate:1}}),
  C('White allows mate',FOOL_W,'g4','blunder','created',uci(FOOL_W,'e4 Nf6 Nc3 Bc5 Na4'),-40),
  C('Black misses mate in 1: the eval is #-1',FOOL_B,'d5','mistake','lost',uci(FOOL_B,'Qh4#'),{mate:-1}),
  C('a mate in 4 lost: the line runs through the checks to the mate (7), eval #4',LADDER,'Kf2','inaccuracy','lost',uci(LADDER,'Ra5 Kg6 Rb6+ Kf7 Ra7+ Ke8 Rb8#'),{mate:4}),
  C('the mate sentence with a mistake’s sign',ITALIAN_B,'f6','mistake','created',uci(ITALIAN_B,'Bc5 c3 Nf6 d3'),-760),
  C('the mate sentence with an inaccuracy’s sign, from a lost position',ITALIAN_B,'f6','inaccuracy','created',uci(ITALIAN_B,'Bc5 c3 Nf6 d3'),-1250),
  C('Black to move with a mate for White in the line’s eval',ITALIAN_B,'f6','blunder','',uci(ITALIAN_B,'Bc5 c3 Nf6 d3'),{mate:3}),
  C('White to move with a mate for Black in the line’s eval',ITALIAN,'h3','blunder','',uci(ITALIAN,'c3 Nf6 d3 d6'),{mate:-3}),
  /* eval text */
  C('eval 0.04 prints 0.0',ITALIAN,'h3','inaccuracy','',uci(ITALIAN,'c3 Nf6 d3 d6'),4),
  C('eval -0.05 prints -0.1',ITALIAN,'h3','inaccuracy','',uci(ITALIAN,'c3 Nf6 d3 d6'),-5),
  C('eval 0 prints 0.0',ITALIAN,'h3','inaccuracy','',uci(ITALIAN,'c3 Nf6 d3 d6'),0),
  C('no eval: the line has no eval comment',ITALIAN,'h3','inaccuracy','',uci(ITALIAN,'c3 Nf6 d3 d6'),null),
  /* no annotation */
  C('null: the move played is the engine’s first move',ITALIAN,'c3','inaccuracy','',uci(ITALIAN,'c3 Nf6 d3 d6'),30),
  C('null: the same promotion, the same piece',PAWN7,'a8=N','inaccuracy','',uci(PAWN7,'a8=N Ke4 Nb6 Kd4'),0),
  raw('null: an empty pv',{fen:ITALIAN,played:one(ITALIAN,'h3'),judgement:'inaccuracy',sequence:'',pv:[],eval:30}),
  raw('null: no pv',{fen:ITALIAN,played:one(ITALIAN,'h3'),judgement:'inaccuracy',sequence:'',pv:null,eval:30}),
  raw('null: no judgement',{fen:ITALIAN,played:one(ITALIAN,'h3'),judgement:'',sequence:'',pv:uci(ITALIAN,'c3 Nf6 d3 d6'),eval:30}),
  raw('null: the pv’s first move is illegal',{fen:ITALIAN,played:one(ITALIAN,'h3'),judgement:'inaccuracy',sequence:'',pv:['e1e5','c2c3'],eval:30}),
  raw('null: the move played is illegal',{fen:ITALIAN,played:'e1e5',judgement:'inaccuracy',sequence:'',pv:uci(ITALIAN,'c3 Nf6 d3 d6'),eval:30}),
  raw('null: not a position',{fen:'not a fen',played:'e2e4',judgement:'inaccuracy',sequence:'',pv:['e2e4'],eval:30})
].map(c=>({...c,expect:A.annotate(c.input)}));

const EVALS=[0,4,-4,5,-5,14,15,-15,60,-130,95,96,-99,100,999,1234,-2050,34.4,34.5,-34.5,{cp:60},{cp:-5},{mate:3},{mate:-3},{mate:1},{mate:-12},{mate:0},null]
  .map(e=>[e,A.evalText(e)]);

const COMMENTS=['Inaccuracy. Bc4 was best.','Mistake. Qc7 was best.','Blunder. O-O was best.','Checkmate is now unavoidable. g6 was best.',
  'Lost forced checkmate sequence. Qxf7# was best.','  Inaccuracy. Bc4 was best.  ','(0.31 → -0.50) Inaccuracy. Bc4 was best.',
  '(Mate in 2 → 0.00) Lost forced checkmate sequence. Rd8+ was best.','Inaccuracy. Bc4 was best. I had seen it.','I think: Inaccuracy. Bc4 was best.',
  'Inaccuracy.','Bc4 was best.','inaccuracy. Bc4 was best.','Not the best checkmate sequence. Qh5 was best.','Inaccuracy. Bc4 was best','A fine move.','',null]
  .map(c=>[c,A.parse(c)]);
const RECOGNISE=[['Inaccuracy. Bc4 was best.','Bc4'],['Inaccuracy. Bc4 was best.','Bc4!'],['Inaccuracy. Bc4 was best.','Bd3'],
  ['Lost forced checkmate sequence. Qxf7# was best.','Qxf7#'],['Lost forced checkmate sequence. Qxf7# was best.','Qxf7'],
  ['Blunder. Rd8+ was best.','Rd8+'],['Blunder. Rd8+ was best.','Rd1'],['(0.31 → -0.50) Mistake. Qc7 was best.','Qc7'],
  ['Inaccuracy. Bc4 was best.',''],['Inaccuracy. Bc4 was best.',null],['My own note about Bc4.','Bc4'],['Mistake. O-O was best.','O-O-O'],['Mistake. O-O was best.','O-O']]
  .map(([c,s])=>[c,s,A.recognise(c,s)]);

/* which sentence: Accuracy.mateSequence(prev, next, moverWhite), evals from White's side as in accuracy.json */
const SEQUENCE=[[30,{mate:-3},true],[-30,{mate:3},false],[30,{mate:3},true],[{mate:2},850,true],[{mate:-2},-850,false],[{mate:2},{mate:-4},true],
  [{mate:-2},{mate:4},false],[{mate:3},{mate:2},true],[{mate:3},{mate:5},true],[{mate:-3},{mate:-9},true],[30,-400,true],[-750,{mate:-3},true],
  [{mate:1},{mate:0},true],[30,{mate:0},false],[null,{mate:-3},true],[{mate:2},null,true]]
  .map(([p,n,w])=>[p,n,w,Acc.mateSequence(p,n,w)]);

const out={
  about:'Parity cases for site/shared/advice.js (the "computer analysis" annotation, 3 Dec 2026). cases: input = the '+
    'arguments of Advice.annotate (fen before the move; played and pv in UCI; judgement from Accuracy.advice; sequence '+
    'from Accuracy.mateSequence; eval = the line’s eval from White’s side, a number or {cp} in centipawns, or '+
    '{mate: n}, + White mates), expect = the exact output, null when there is no annotation. evalText: [eval, text]. '+
    'parse: [comment, {judgement, sequence, best} or null]. recognise: [comment, first move of the side line, true or '+
    'false]. mateSequence: [eval before, eval after, mover is White, "created" | "lost" | ""]. Positions are made up or '+
    'book openings.',
  built:'tools/build_advice_fixture.js',
  form:'19. Be2?! { Inaccuracy. Bc4 was best. } (19. Bc4 Rfd8 20. d5 Bf8 { +0.6 })',
  minPlies:A.MIN, maxPlies:A.MAX,
  cases:CASES, evalText:EVALS, parse:COMMENTS, recognise:RECOGNISE, mateSequence:SEQUENCE
};
process.stdout.write(JSON.stringify(out,null,1)+'\n');
