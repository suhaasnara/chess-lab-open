/* shared/advice.js: computer analysis as Lichess writes it (the sign, its sentence, the engine's line and the line's
   eval), checked against tests/fixtures/advice.json (tools/build_advice_fixture.js), which the kit, the Workstation and
   Proph check their own code against. Then the pieces around it: the engine wrapper keeps the whole line, Analyze my
   games keeps the line of each marked move, and the game view shows it. */
'use strict';
const path=require('path');

module.exports=async H=>{
  const {assert,section,makePage,sleep}=H;
  const A=require(path.join(__dirname,'..','site','shared','advice.js'));
  const Acc=require(path.join(__dirname,'..','site','shared','accuracy.js'));
  const F=require('./fixtures/advice.json');
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const by=name=>F.cases.find(c=>c.name.startsWith(name));

  section('t147: computer analysis (shared/advice.js): every fixture case, in plain Node');
  {
    const bad=F.cases.filter(c=>!same(A.annotate(c.input),c.expect)).map(c=>c.name);
    assert(F.cases.length>=40&&bad.length===0,`every case matches the fixture exactly (${F.cases.length} cases)`+(bad.length?' — off: '+bad.join('; '):''));
    assert(F.evalText.every(([e,t])=>A.evalText(e)===t),'eval text matches the fixture');
    assert(F.parse.every(([c,p])=>same(A.parse(c),p))&&F.recognise.every(([c,s,r])=>A.recognise(c,s)===r),'recognising the annotation again matches the fixture');
    assert(F.mateSequence.every(([p,n,w,s])=>Acc.mateSequence(p,n,w)===s),'which mate sentence (Accuracy.mateSequence) matches the fixture');
    assert(F.cases.filter(c=>c.expect).every(c=>A.pgn(c.expect)===c.expect.pgn&&A.recognise(c.expect.comment,c.expect.lineSan[0])),
      'every annotation prints as its PGN text and is recognised again');
    assert(F.cases.filter(c=>c.expect).every(c=>same(A.cut(c.input.fen,c.expect.lineUci),{uci:c.expect.lineUci,san:c.expect.lineSan})),
      'cutting a cut line changes nothing (so a kept line can be shown as it is)');
  }

  section('t148: computer analysis: the agreed form, the sentences and the cut, written out by hand');
  {
    const form='19. Be2?! { Inaccuracy. Bc4 was best. } (19. Bc4 Rfd8 20. d5 Bf8 { +0.6 })';
    assert(F.form===form&&A.pgn({moveNumber:19,white:true,san:'Be2',glyph:'?!',comment:A.sentence('inaccuracy','','Bc4'),lineSan:['Bc4','Rfd8','d5','Bf8'],evalText:A.evalText(60)})===form,
      'the form he chose: '+form);
    assert(A.pgn({moveNumber:19,white:false,san:'Rfd8',glyph:'?',comment:'Mistake. Qc7 was best.',lineSan:['Qc7','Rac1','Qb6'],evalText:'-0.3'})==='19... Rfd8? { Mistake. Qc7 was best. } (19... Qc7 20. Rac1 Qb6 { -0.3 })',
      'Black’s move and Black’s line are numbered 19...');
    assert(A.sentence('blunder','','Qd2')==='Blunder. Qd2 was best.'&&A.sentence('blunder','created','g6')==='Checkmate is now unavoidable. g6 was best.'
      &&A.sentence('mistake','lost','Qxf7#')==='Lost forced checkmate sequence. Qxf7# was best.','Lichess’s sentences, the best move on the mate ones too');
    const e=n=>by(n).expect;
    assert(e('White inaccuracy').pgn==='4. h3?! { Inaccuracy. c3 was best. } (4. c3 Nf6 5. d3 d6 { +0.3 })','a quiet line stops at 4 plies (the pv had 6)');
    assert(e('Black blunder').pgn==='3... Qh4?? { Blunder. Nf6 was best. } (3... Nf6 4. d3 Bc5 5. c3 { -1.3 })','Black: the sign ??, a negative eval');
    assert(e('extended through captures').lineSan.join(' ')==='e3 O-O Nf3 h6 Bxf6 Bxf6 cxd5 exd5','it runs on through the captures and stops at the first quiet move');
    assert(e('a quiet check and a quiet answer').lineSan.join(' ')==='h3 h6 Kh2 Kh7 Qd3+ g6','a check and the answer to a check keep it going');
    assert(e('the 12-ply cap').lineUci.length===12&&e('a pv of exactly 12').lineUci.length===12,'never more than 12 plies');
    assert(e('a pv shorter than 4').lineUci.length===2&&e('a pv of 1 ply').lineUci.length===1,'a short pv is shown as far as it goes');
    assert(e('a promotion without check').lineSan.join(' ')==='a6 Ke4 a7 Ke5 a8=Q'&&e('an underpromotion').lineUci[0]==='a7a8n'&&e('en passant').lineSan[4]==='exd6','promotions (a8=Q, a8=N) and en passant');
    assert(e('castling short').lineSan.slice(0,2).join(' ')==='O-O O-O'&&e('castling long').lineSan.slice(0,2).join(' ')==='O-O-O O-O-O','castling in the line');
    assert(e('an illegal move at ply 3').lineUci.length===2&&e('a token that is not a move').lineUci.length===3&&e('castling written king-takes-rook').lineUci.length===2,'an illegal or missing move ends the line: never an invented move');
    assert(e('White misses mate in 1').pgn==='4. d3?? { Lost forced checkmate sequence. Qxf7# was best. } (4. Qxf7# { #1 })'&&e('Black misses mate in 1').pgn==='2... d5? { Lost forced checkmate sequence. Qh4# was best. } (2... Qh4# { #-1 })',
      'a missed mate: the line ends in the mate, the eval is #1 / #-1');
    assert(e('Black allows mate').comment==='Checkmate is now unavoidable. g6 was best.'&&e('a mate in 4 lost').lineSan.slice(-1)[0]==='Rb8#'&&e('a mate in 4 lost').evalText==='#4','allowing a mate, and a longer mate lost');
    assert(A.evalText(4)==='0.0'&&A.evalText(-5)==='-0.1'&&A.evalText(0)==='0.0'&&A.evalText(60)==='+0.6'&&A.evalText(-130)==='-1.3'&&A.evalText({mate:3})==='#3'&&A.evalText({mate:-3})==='#-3'&&A.evalText(null)==='',
      'evals: one decimal with a sign, 0.0 bare, mates as #3 / #-3');
    assert(e('no eval').pgn==='4. h3?! { Inaccuracy. c3 was best. } (4. c3 Nf6 5. d3 d6)','no eval known: the line has no eval comment');
    assert(F.cases.filter(c=>/^null:/.test(c.name)).length>=8&&F.cases.filter(c=>/^null:/.test(c.name)).every(c=>c.expect===null),'no annotation when the move was the engine’s own, or there is no line, judgement or legal move');
    assert(A.recognise('Inaccuracy. Bc4 was best.','Bc4')&&!A.recognise('Inaccuracy. Bc4 was best.','Bd3')&&!A.recognise('My own note about Bc4.','Bc4')&&A.recognise('(0.31 → -0.50) Mistake. Qc7 was best.','Qc7'),
      'recognised again by the sentence and a side line that starts with its move (Lichess’s own export too); a comment of his is not');
  }

  section('t149: the engine wrapper keeps the whole line (shared/engine.js)');
  {
    const {w}=await makePage();
    w.URL.createObjectURL=()=>'blob:sf';
    let goes=0;
    /* The stand-in worker answers in microtasks, which always run before any timer, so the 500 ms limit below can
       never cut the search short however busy the machine is (roadmap CLR-535: with timers, a blocked event loop let
       the limit fire before a nested bestmove timer, the answer came back partial and uncached, and goes was 2) */
    w.Worker=class{ postMessage(m){ const say=l=>queueMicrotask(()=>this.onmessage&&this.onmessage({data:l}));
        if(m==='uci') say('uciok');
        else if(/^go /.test(m)){ goes++; say('info depth 7 multipv 1 score cp 20 pv e2e4'); say('info depth 8 multipv 1 score cp 25 nodes 900 pv e2e4 e7e5 g1f3 b8c6');
          say('info depth 8 multipv 2 score mate 3 pv d2d4 d7d5'); say('bestmove e2e4 ponder e7e5') } }
      terminate(){} };
    const E=w.EngineKit.create([['Test','sf.js',null,1000]]);
    const a=await E.analyse('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',8,2,500);
    assert(a.length===2&&a[0].uci==='e2e4'&&a[0].cp===0.25&&a[0].mate===null&&a[1].uci==='d2d4'&&a[1].mate===3,'uci, cp and mate are what they were (every caller is unchanged)');
    assert(a[0].pv.join(' ')==='e2e4 e7e5 g1f3 b8c6'&&a[1].pv.join(' ')==='d2d4 d7d5','each line now carries its whole pv, the deepest one printed');
    const b=await E.analyse('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',8,2,500);
    assert(!a.partial,'the first search finished (not cut by the time limit), so it may be cached');
    assert(goes===1&&b[0].pv.length===4,'a cached answer has it too, and no second search');
  }

  section('t150: Analyze my games keeps the engine’s line for marked moves only; the game view shows it');
  {
    const ITALIAN='r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
    /* 4.h3 loses 1.8 pawns here (made up): before it the engine wants c3 with a six-move line; elsewhere it is level */
    const analyse=async fen=>{ const g=new w.Chess(fen), white=g.turn()==='w';
      if(fen===ITALIAN) return [{uci:'c2c3',cp:0.3,mate:null,pv:['c2c3','g8f6','d2d3','d7d6','e1g1','a7a6']}];
      const after=/2B1P3\/5N1P\//.test(fen), m=g.moves({verbose:true})[0];
      return [{uci:m.from+m.to,cp:(after?-1.5:0.3)*(white?1:-1),mate:null,pv:[m.from+m.to]}] };
    const {w}=await makePage({analyse}); const $=id=>w.document.getElementById(id), S=w.Store;
    const game={id:'t150',site:'pgn',color:'w',result:'0-1',white:'Doe, Jane',black:'Example, Pat',date:'2026-10-02',file:'club.pgn',moves:'e4 e5 Nf3 Nc6 Bc4 Bc5 h3 Nf6 d3 d6'.split(' ')};
    const evs=await w.AnalyzeTab.evalsFor(game,{games:5,cache:true,mode:'standard'});
    assert(evs.length===10&&w.gameMarks(evs,null,game.ef)[6]==='blun','the made-up game: 4.h3 is a blunder');
    assert(same(game.pv,{6:'c2c3 g8f6 d2d3 d7d6'}),'the line is kept for the marked move only, already cut (4 quiet plies of 6): '+JSON.stringify(game.pv));
    assert(same(S.get('pgn-evals').t150.p,game.pv)&&S.get('pgn-evals').t150.e.length===10&&S.get('pgn-evals').t150.f.length===10,'it rides with Stockfish’s evals (pgn-evals: e, f and now p)');
    const again={...game}; delete again.pv; await w.AnalyzeTab.evalsFor(again,{games:0,cache:true,mode:'standard'});
    assert(same(again.pv,game.pv),'a later run reads it back from the cache, no engine');
    assert(w.AGames.saveRun({site:'pgn',user:'',games:[game]},new Map([['t150',evs]]))==='ok'&&!S.get('agames').g.t150.pv&&same(w.AGames.lines(w.AGames.get('t150')),game.pv),
      'the kept game doesn’t repeat it: AGames.lines reads it from pgn-evals');

    w.location.hash='#game?id=t150&ply=6'; await sleep(80);
    const G=w.GameView.state, st=()=>$('gv-status');
    assert(/4\.h3\?\?/.test(st().textContent)&&/Blunder\. c3 was best\./.test(st().textContent)&&!/Stockfish preferred/.test(st().textContent),'the moment says Lichess’s sentence: '+st().textContent.replace(/\s+/g,' ').slice(0,150));
    const lm=()=>[...st().querySelectorAll('.gvline .gvlm')];
    assert(lm().map(b=>b.textContent).join(' ')==='c3 Nf6 d3 d6'&&st().querySelector('.gvline').textContent.replace(/\s+/g,' ')==='(4.c3 Nf6 5.d3 d6 +0.3)','and the engine’s line with its eval: '+st().querySelector('.gvline').textContent);
    const boardFen=()=>{ const g=new w.Chess(G.fens[6]); for(let k=0;k<=G.side.k;k++){ const u=G.marks[6].adv.lineUci[k]; g.move({from:u.slice(0,2),to:u.slice(2,4)}) } return g.fen() };
    lm()[1].click();
    assert(G.side&&G.side.i===6&&G.side.k===1&&G.p===6&&lm()[1].classList.contains('cur')&&/\/2P2N2\//.test(boardFen())&&$('gv-lichess').href.includes(encodeURIComponent(boardFen().replace(/ /g,'_'))),
      'a tap on a move of the line puts that position on the board (the game stays where it was)');
    const key=k=>w.dispatchEvent(new w.KeyboardEvent('keydown',{key:k,bubbles:true}));
    key('ArrowRight'); assert(G.side.k===2&&lm()[2].classList.contains('cur'),'→ steps along the line');
    key('ArrowRight'); key('ArrowRight'); assert(G.side.k===3&&$('gv-next').disabled,'and stops at its end');
    key('ArrowLeft'); key('ArrowLeft'); key('ArrowLeft'); assert(G.side.k===0,'← steps back along it');
    key('ArrowLeft'); assert(G.side===null&&G.p===6&&!st().querySelector('.gvlm.cur'),'← from its first move goes back to the game');
    lm()[3].click(); $('gv-moves').querySelector('[data-ply="7"]').click();
    assert(G.side===null&&G.p===7&&/After 4\.h3/.test(st().textContent)&&/Blunder\. c3 was best\./.test(st().textContent),'a tap on a move of the game leaves the line; after the move the box says the same');
    lm()[0].click(); $('gv-next').click(); assert(G.side.k===1,'the › button steps along the line too'); $('gv-start').click(); assert(G.side===null&&G.p===0,'Start leaves it');

    /* a drill points to the game: the line moves into the game's record, so it outlives the evals cache */
    S.put('adrills',[{id:'d1',g:'t150',ply:6,fen:ITALIAN,played:'h3'}]); w.AGames.pin([{game,evs}]);
    assert(same(S.get('agames').g.t150.pv,game.pv),'a game a drill points to keeps its line with it');
    S.del('pgn-evals'); w.location.hash='#game?id=t150&ply=6&from=drills'; await sleep(60);
    assert(/Blunder\. c3 was best\./.test(st().textContent)&&lm().length===4,'so it is still shown after the caches are cleared');

    /* a game analysed before this: no line kept */
    const rec=S.get('agames'); delete rec.g.t150.pv; rec.g.t150.best={6:'c2c3'}; S.put('agames',rec);
    w.location.hash='#game?id=t150&ply=6&from=analyze'; await sleep(60);
    assert(!st().querySelector('.gvline')&&/blunder/.test(st().textContent)&&/Stockfish preferred c3/.test(st().textContent.replace(/\s+/g,' ')),'a game analysed before this reads as it did: "Stockfish preferred c3"');

    /* storage full: nothing new can fail a run */
    const real=w.Storage.prototype.setItem; let refuse=k=>k==='clo:pgn-evals';
    w.Storage.prototype.setItem=function(k,v){ if(refuse(k,v)) throw new w.DOMException('full','QuotaExceededError'); return real.call(this,k,v) };
    const g2={...game,id:'t150b'}; delete g2.pv; delete g2.ef;
    const e2=await w.AnalyzeTab.evalsFor(g2,{games:5,cache:true,mode:'standard'});
    assert(e2&&e2.length===10&&same(g2.pv,game.pv)&&!S.get('pgn-evals'),'storage full, the evals cache can’t be written: the game is still analysed, with its line, and nothing breaks');
    refuse=(k,v)=>k==='clo:agames'&&/"last":\{/.test(v);
    assert(w.AGames.saveRun({site:'pgn',user:'',games:[g2]},new Map([['t150b',e2]]))==='partial'&&same(S.get('agames').g.t150.pv||null,null)&&!S.get('agames').g.t150b,
      'storage full when the run is kept: as before, only the games drills point to stay (saveRun says "partial")');
    w.Storage.prototype.setItem=real;
  }

  section('t151: a Lichess game with server analysis: Lichess’s own line is kept and shown');
  {
    const {w}=await makePage(); const $=id=>w.document.getElementById(id), S=w.Store;
    const an=(e,x)=>({eval:e,...x});
    const game={id:'t151',site:'lichess',color:'w',result:'0-1',white:'made_up_me',black:'made_up_opp',moves:'e4 e5 Nf3 Nc6 Bc4 Bc5 h3 Nf6'.split(' '),
      analysis:[an(30),an(30),an(30),an(30),an(34),an(34),an(-150,{best:'c2c3',variation:'c3 Nf6 d3 d6 O-O a6',judgment:{name:'Blunder',comment:'Blunder. c3 was best.'}}),an(-150)]};
    const mate={id:'t151m',site:'lichess',color:'w',result:'0-1',white:'made_up_me',black:'made_up_opp',moves:'e4 e5 Bc4 Nc6 Qh5 Nf6 d3 g6'.split(' '),
      analysis:[an(30),an(30),an(20),an(20),an(0),{mate:1,best:'g7g6',judgment:{name:'Blunder'}},an(-50,{best:'h5f7',variation:'Qxf7#',judgment:{name:'Blunder'}}),an(-50)]};
    const evs=await w.AnalyzeTab.evalsFor(game,{games:0}), mevs=await w.AnalyzeTab.evalsFor(mate,{games:0});
    w.AGames.saveRun({site:'lichess',user:'made_up_me',games:[game,mate]},new Map([['t151',evs],['t151m',mevs]]));
    assert(same(S.get('agames').g.t151.pv,{6:'c2c3 g8f6 d2d3 d7d6'})&&same(S.get('agames').g.t151m.pv,{6:'h5f7 #1'}),'Lichess’s line on the move it judged is kept with the game, cut the same way; a mate’s length rides along');
    w.location.hash='#game?id=t151&ply=6'; await sleep(80);
    const t=()=>$('gv-status').textContent.replace(/\s+/g,' ');
    assert(/Blunder\. c3 was best\./.test(t())&&/\(4\.c3 Nf6 5\.d3 d6 \+0\.3\)/.test(t()),'shown the same way: '+t().slice(0,160));
    w.location.hash='#game?id=t151m&ply=6'; await sleep(80);
    assert(/4\.d3\?\?/.test(t())&&/Lost forced checkmate sequence\. Qxf7# was best\./.test(t())&&/\(4\.Qxf7# #1\)/.test(t()),'a missed mate: Lichess’s mate sentence, the mate as the line, #1: '+t().slice(0,170));
    w.location.hash='#game?id=t151m&ply=5'; await sleep(80);
    assert(/3…Nf6\?\?/.test(t())&&!$('gv-status').querySelector('.gvline'),'a marked move with no line kept (3...Nf6 here) reads as before');
  }
};
