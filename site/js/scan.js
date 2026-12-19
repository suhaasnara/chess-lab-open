/* Think Ahead — From a picture (Extra, 18 Dec 2026): the shared screen (shared/scan.js) with this site's engine and Play.
   Nothing is stored: the picture is read in the browser and the position lives on the screen until you leave it.
   The reader's weights: shared/scan-weights.bin (tools/scan, from fenshot's MIT model), fetched on the first picture. */
'use strict';
(function(){
let T=null;
function init(){
  T=PositionScan.mount($('ps-root'),{
    weights:()=>Site.url('scanWeights'),
    engine:{analyse:(fen,d,m,ms)=>SharedEngine.analyse(fen,d,m,ms)},
    /* play it out: you take the side to move; "convert" when the engine's top line here gives you a pawn or more */
    play:(fen,side,best)=>{ const good=best&&(best.mate!=null?best.mate>0:best.cp>=1);
      location.hash='#play'; setTimeout(()=>PlayTab.fromPosition(fen,side,good?'win':'hold','From a picture'),30) },
    active:()=>document.body.dataset.view==='scan'});
}
window.ScanTab={init,show:()=>{},get api(){ return T }};
})();
