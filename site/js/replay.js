/* Think Ahead — a game's moves played through once (26 Dec 2026). Analyze's report asked chess.js to replay every game
   again for each of its parts (marks, phases, opening names, leaving the book), and redrew all of it every 1.5 s while
   Stockfish worked: the page stood still for seconds at a time on a phone. chess.js is also slow at reading a move in
   SAN ("Nbd7"): it writes out every legal move, each of which lists the legal moves again.

     Replay.of(moves) -> {fens: [the position before each move, and the last], moves: [{from, to, promotion, san, ...}],
                          strict: how many of them chess.js reads without its sloppy parser}
     moves: a game's SAN list. Stops at the first move that can't be played. Kept per list for as long as the list lives.

   The moves come from chess.js itself, so they are the same: play() only guesses which square the piece comes from, lets
   chess.js make that move, and takes it when chess.js writes it exactly as the game does; anything else goes to
   chess.js's own reader. */
'use strict';
window.Replay=(()=>{
  const SAN=/^(?:([KQRBN])([a-h])?([1-8])?x?|([a-h])x)?([a-h][1-8])(?:=([QRBN]))?$/;
  const bare=s=>s.replace(/=/,'').replace(/[+#]?[?!]*$/,'');   /* as chess.js compares two moves */
  function guess(g,san){
    const s=san.replace(/[+#]?[?!]*$/,''), white=g.turn()==='w', tries=[];
    if(s==='O-O'||s==='O-O-O') tries.push({from:white?'e1':'e8',to:(s==='O-O'?'g':'c')+(white?'1':'8')});
    else{ const m=SAN.exec(s); if(!m) return null; const to=m[5];
      if(m[1]){ const f=to.charCodeAt(0), r=+to[1], t=m[1].toLowerCase();
        for(let c=97;c<105;c++){ if(m[2]&&m[2].charCodeAt(0)!==c) continue;
          for(let k=1;k<9;k++){ if(m[3]&&+m[3]!==k) continue;
            const a=Math.abs(c-f), b=Math.abs(k-r), line=!a||!b, diag=a===b; if(!a&&!b) continue;
            if(!(t==='n'?a*b===2:t==='k'?a<2&&b<2:t==='r'?line:t==='b'?diag:line||diag)) continue;
            const from=String.fromCharCode(c)+k, p=g.get(from); if(p&&p.type===t&&p.color===g.turn()) tries.push({from,to}) } } }
      else{ const c=m[4]||to[0], r=+to[1], d=white?-1:1;
        for(const k of m[4]?[r+d]:[r+d,r+2*d]){ const from=c+k, p=k>0&&k<9&&g.get(from); if(p&&p.type==='p'&&p.color===g.turn()){ tries.push({from,to,promotion:m[6]?m[6].toLowerCase():undefined}); break } } } }
    for(const t of tries){ const m=g.move(t); if(!m) continue; if(bare(m.san)===bare(san)) return m; g.undo() }
    return null }
  const play=(g,san)=>guess(g,san)||g.move(san);
  const kept=new WeakMap();
  function of(list){
    let o=kept.get(list); if(o&&o.n===list.length) return o;
    const g=new Chess(); o={n:list.length,fens:[g.fen()],moves:[],strict:0}; let strict=true;
    for(const san of list){ let m=play(g,san); if(!m){ strict=false; m=g.move(san,{sloppy:true}) } if(!m) break;
      o.moves.push(m); o.fens.push(g.fen()); if(strict) o.strict++ }
    kept.set(list,o); return o }
  return {of,play};
})();
