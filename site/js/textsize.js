/* Think Ahead — text that follows iOS's text size (Dynamic Type), loaded in <head> before the first paint.
   4 Dec 2026, roadmap CLR-293 (his call: option a, the site and the app the same). On iOS (Safari, any iPhone browser and
   the app's web view) the page's root size becomes iOS's body text size: 17px at the default setting (16px before), up to
   CAP. The two largest settings would ask for 47 and 53px, where the tab bar and the bottom bar no longer fit an iPhone;
   21px (iOS's xxL) is the largest at which every page still fits an iPhone SE, so the accessibility sizes stop there.
   Elsewhere nothing changes: the page is in rem, so a desktop browser's font-size setting already applies.
   html.dt marks it, for the few rules that keep the phone tab bar on one screen (style.css). Read again when the page
   comes back to the front, since the setting can change while it is open. */
(function(){
  'use strict';
  var CAP=21, root=document.documentElement;
  function ios(){ try{ return !!(window.CSS&&CSS.supports&&CSS.supports('font','-apple-system-body')&&CSS.supports('-webkit-touch-callout','none')) }catch(e){ return false } }
  function fit(){
    if(!ios()) return null;
    var p=document.createElement('span'); p.textContent='x';
    p.style.cssText='font:-apple-system-body;position:absolute;visibility:hidden;pointer-events:none';
    root.appendChild(p); var px=parseFloat(getComputedStyle(p).fontSize); p.remove();
    if(!(px>0)) return null;
    var use=Math.min(px,CAP); root.style.fontSize=use+'px'; root.classList.add('dt'); return use;
  }
  fit();
  document.addEventListener('visibilitychange',function(){ if(!document.hidden) fit() });
  window.TextSize={fit:fit,CAP:CAP};
})();
