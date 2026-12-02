/* 1 Dec 2026: Watch's starter videos. Every one is a real YouTube video, checked by hand against YouTube's oEmbed
   (id, title, channel); this test checks what can be checked offline: a well-formed 11-character id, no video twice,
   the fields the page needs, an opening only when Openings has it, and the grouped card with "Add all". */
'use strict';

module.exports=async H=>{
  const {makePage,sleep,assert,section}=H;

  section('t146: Watch — the starter videos are well formed, grouped by series, and a whole group adds in one click');
  {
    const {w}=await makePage(); const W=w.WatchTab, $=id=>w.document.getElementById(id), S=W.STARTERS;
    w.location.hash='#watch'; await sleep(100); W.render();
    assert(S.length>=20&&S.length<=40,`between 20 and 40 starters (${S.length})`);
    const bad=S.filter(v=>!/^[A-Za-z0-9_-]{11}$/.test(v.id)).map(v=>v.id);
    assert(!bad.length,'every id is 11 characters of A–Z, a–z, 0–9, _ or -'+(bad.length?' (not: '+bad.join(', ')+')':''));
    const ids=S.map(v=>v.id), dup=ids.filter((id,i)=>ids.indexOf(id)!==i);
    assert(!dup.length,'no video twice'+(dup.length?' ('+dup.join(', ')+')':''));
    const str=x=>typeof x==='string'&&x.trim()===x&&x.length>0;
    const missing=S.filter(v=>!(str(v.title)&&str(v.channel)&&str(v.series)&&str(v.topic)&&(v.kind==='lecture'||v.kind==='fun'))).map(v=>v.id);
    assert(!missing.length,'every starter has a title, channel, series, topic and a kind of lecture or fun'+(missing.length?' (not: '+missing.join(', ')+')':''));
    assert(S.every(v=>v.t==null||Number.isInteger(v.t)&&v.t>0),'a start time, when there is one, is whole seconds');
    const ops=w.OpeningsTab.openings().map(o=>o.name.toLowerCase());
    const orphan=S.filter(v=>v.opening&&!ops.some(n=>n.includes(v.opening.toLowerCase())||v.opening.toLowerCase().includes(n))).map(v=>v.opening);
    assert(!orphan.length,'every opening named is one Openings has, so "Train this" works'+(orphan.length?' (not: '+orphan.join(', ')+')':''));
    const series=[...new Set(S.map(v=>v.series))];
    assert(series.every(s=>S.filter(v=>v.series===s).length>=3),'each series has at least three videos ('+series.join(', ')+')');

    const card=$('watch').querySelector('.wstarters'), groups=card.querySelectorAll('.wstgroup');
    assert(groups.length===series.length&&[...groups].every(g=>!g.open),'the card has one folded group per series');
    const first=S[0].series, n=S.filter(v=>v.series===first).length;
    const btn=card.querySelector(`[data-starter-all="${first}"]`);
    assert(btn&&btn.textContent==='Add all '+n,`"Add all ${n}" on ${first}`);
    btn.click(); await sleep(20);
    assert(W.all.length===n&&W.all.every(v=>v.series===first),'Add all puts that whole series in the library');
    assert(/[?&]t=1200/.test(W.url(W.all.find(v=>v.id===S[0].id))),'with a starter\'s start time kept');
    assert(!$('watch').querySelector(`[data-starter-all="${first}"]`)&&$('watch').querySelectorAll('[data-starter]').length===S.length-n,'that group leaves the card; the others stay');
    assert(W.addSeries(first)===0&&W.all.length===n,'adding it again adds nothing');
    assert($('watch').querySelectorAll('details.waser').length===1,'and the library shows it as one series');
  }
};
