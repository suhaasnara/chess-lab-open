/* Dynamic Type (roadmap CLR-293): on iOS the root size is iOS's body text size, capped at 21px; elsewhere unchanged. */
'use strict';

module.exports=async H=>{
  const {makePage,sleep,assert,section}=H;

  section('t175: text follows iOS\'s text size (Dynamic Type), capped where the bars still fit');
  {
    const {w}=await makePage(); await sleep(100);
    const root=w.document.documentElement;
    assert(w.TextSize&&typeof w.TextSize.fit==='function','js/textsize.js is loaded');
    assert(!root.classList.contains('dt')&&!root.style.fontSize&&w.TextSize.fit()===null,'not on iOS: nothing changes (the browser\'s own font size applies through rem)');
    const real=w.getComputedStyle; let body=17;
    w.CSS=w.CSS||{}; w.CSS.supports=()=>true;
    w.getComputedStyle=(el,...a)=>el&&el.parentNode===root&&el.tagName==='SPAN'?{fontSize:body+'px'}:real.call(w,el,...a);   /* the probe: jsdom has no iOS body size */
    assert(w.TextSize.fit()===17&&root.style.fontSize==='17px'&&root.classList.contains('dt'),'iOS at its default size: the page is 17px');
    body=23; assert(w.TextSize.fit()===21&&root.style.fontSize==='21px','iOS at xxxL (23px): capped at 21px');
    body=53; assert(w.TextSize.fit()===21,'the largest accessibility size (53px): 21px, where every page still fits an iPhone SE');
    body=14; assert(w.TextSize.fit()===14&&root.style.fontSize==='14px','a smaller iOS setting (xS) makes the text smaller too');
    const css=require('fs').readFileSync(require('path').join(__dirname,'../site/style.css'),'utf8');
    assert(/html\.dt nav\.tabs a,html\.dt nav\.tabs \.xtab\{font-size:min\(\.84rem,14\.3px\)\}/.test(css),'the phone tab bar keeps its 17px size, so the six tabs fit');
    const html=require('fs').readFileSync(require('path').join(__dirname,'../site/index.html'),'utf8');
    assert(html.indexOf('js/textsize.js')>0&&html.indexOf('js/textsize.js')<html.indexOf('</head>'),'it runs in <head>, before the first paint');
  }
};
