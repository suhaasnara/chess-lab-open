/* Think Ahead — this site's config (shared/site.js): its tabs, its pieces and where its data is served from.
   The private Chess Lab has its own (same shape); the shared code reads whichever site it is running on. */
'use strict';
Site.define({
  id:'open', name:'Think Ahead',
  tabs:{
    main:[['today','Today'],['openings','Openings'],['drills','Drills'],['tactics','Tactics'],['analyze','Analyze my games','Report card and drills from your own games','Games'],['progress','Progress']],
    extra:[   /* grouped, two columns (shared nav.js, 13 Nov 2026). Games (1 Dec 2026): on phones Analyze my games heads it, with
                 Blunder check (built from it) and Players, instead of sitting alone above the groups */
      ['blind','Blind tactics','Solve a puzzle from a position several moves back','Puzzles'],['calc','Calculation','Long puzzles, timed, with a free board','Puzzles'],
      ['guess','Guess the move','Master games and your own, move by move','Study and play'],['endgames','Endgames','Textbook endings against perfect defence','Study and play'],
      ['play','Play','Games against Stockfish, blindfold','Study and play'],['scan','From a picture','A screenshot of a board to an analysis board','Study and play'],['watch','Watch','Your video library: place, notes, bookmarks','Study and play'],
      ['blundercheck','Blunder check','Your blunders from Analyze my games: spot the threat, then your move','Games'],['players','Players','Any Lichess or Chess.com player: openings, pre-round sheet','Games'],
      ['help','Help','How Win%, ratings, drills and reviews work','Help']]},
  pieces:'cburnett',   /* GPLv2+ (CREDITS.md); style.css draws assets/pieces/cburnett */
  data:{
    tactics:'data/tactics.json', tacticsToday:'data/tactics-today.json', blind:'data/blind.json', scanWeights:'shared/scan-weights.bin', calc:'data/calc.json', endgames:'data/endgames.json', endgamesIndex:'data/endgames-index.json',
    gtmIndex:'data/gtm/index.json', gtmCrit:'data/gtm/critical.json', gtm:f=>'data/gtm/'+f,
  },
});
