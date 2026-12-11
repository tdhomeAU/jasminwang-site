import { chapters, pages } from './magazine-content.js?v=two-lines';

const page = document.querySelector('#page');
const previous = document.querySelector('#prev');
const next = document.querySelector('#next');
const number = document.querySelector('#number');
const progress = document.querySelector('#progress');
const present = document.querySelector('#present');
const homeTitle = document.title;
const aliases = {"overview":3,"chapters":2,"research":4,"competitors":11,"icp":22,"acquisition-audit":18,"growth":30,"money":46,"launch":28,"salon-model":44};
const pad = value => String(value).padStart(2,'0');
const pageHref = value => '#p' + pad(value);
let current = 1;
let touched = null;
const scenario = {cost:1300, margin:400, orders:4};
const dollars = new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD',currencyDisplay:'narrowSymbol',maximumFractionDigits:0});
const esc = text => String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const link = pair => pair ? '<a href="'+esc(pair[1])+'">'+esc(pair[0])+'</a>' : '';

function pageNumber(){
  const hash = location.hash.slice(1);
  const found = /^p(\d+)$/.exec(hash);
  if (found) return Math.max(1,Math.min(Number(found[1]),pages.length));
  return Object.hasOwn(aliases,hash) ? aliases[hash] : 1;
}

function cards(data){
  if(!data) return '';
  return '<div class="cards" style="--cards:'+data.length+'">'+data.map(([title,body,reference])=>'<section class="card"><h2>'+esc(title)+'</h2><p>'+esc(body)+'</p>'+(reference?'<a class="card-source" href="'+esc(reference)+'" target="_blank" rel="noopener">官网 ↗</a>':'')+'</section>').join('')+'</div>';
}

function projectGlance(data){
  if(!data) return '';
  const topics=data.map(([title,body,destination])=>{
    const start=chapters.find(([name])=>name===destination)?.[1] ?? pages.findIndex(item=>item.title===destination)+1;
    return '<div><dt><a href="'+pageHref(start)+'">'+esc(title)+' <span aria-hidden="true">→</span></a></dt><dd>'+esc(body)+'</dd></div>';
  });
  return '<section class="project-glance" aria-labelledby="glance-title"><h2 id="glance-title">项目一览 <span lang="en">At a glance</span></h2><dl>'+topics.join('')+'</dl></section>';
}

function bars(data,caption){
  const max = Math.max(...data.map(([,value])=>Math.abs(value)));
  return '<figure class="bars"><figcaption>'+esc(caption)+'</figcaption>'+data.map(([label,value,amount])=>{
    const width = Math.abs(value)/max*50;
    const left = value < 0 ? 50-width : 50;
    return '<div class="bar"><span>'+esc(label)+'</span><span class="track" aria-hidden="true"><i class="'+(value<0?'negative':'')+'" style="left:'+left+'%;width:'+width+'%"></i></span><strong>'+esc(amount)+'</strong></div>';
  }).join('')+'</figure>';
}

function calculator(){
  return '<form class="calculator"><label>固定投入 A$<input id="cost" type="number" min="0" max="1000000" step="1" inputmode="numeric" value="'+scenario.cost+'"></label><label>每单贡献 A$<input id="margin" type="number" min="0" max="1000000" step="1" inputmode="numeric" value="'+scenario.margin+'"></label><label>付款单数<input id="orders" type="number" min="0" max="10000" step="1" inputmode="numeric" value="'+scenario.orders+'"></label><output aria-live="polite" for="cost margin orders"></output></form>';
}

function displayScenario(){
  const form = page.querySelector('.calculator');
  if (!form) return;
  for(const key of ['cost','margin','orders']){
    const input=form.querySelector('#'+key);
    scenario[key]=Math.max(0,Math.min(Number(input.max),Math.floor(input.valueAsNumber||0)));
  }
  const net=scenario.orders*scenario.margin-scenario.cost;
  const summary=scenario.cost===0?'无固定投入待覆盖':scenario.margin===0?'每单贡献为零，无法覆盖固定投入':'卖出 '+Math.ceil(scenario.cost/scenario.margin)+' 单覆盖固定投入';
  form.querySelector('output').textContent=summary+' · 当前情景 '+(net>0?'+':'')+dollars.format(net);
}

function readerGuide(){
  const before = current>1
    ? '<a class="guide-back" href="'+pageHref(current-1)+'"><span>← 上一页 · '+pad(current-1)+'</span><strong>'+esc(pages[current-2].title)+'</strong></a>'
    : '';
  const after = current<pages.length
    ? '<a class="guide-next" href="'+pageHref(current+1)+'"><span>下一页 · '+pad(current+1)+' →</span><strong>'+esc(pages[current].title)+'</strong></a>'
    : '<a class="guide-next" href="#p02"><span>全书读完</span><strong>返回战略提案导览 →</strong></a>';
  return '<nav class="page-guide" aria-label="本页阅读导引">'+before+after+'</nav>';
}

function render(focus){
  current=pageNumber();
  const data=pages[current-1];
  const [chapter,chapterStart,chapterEnd]=chapters.find(([,start,end])=>current>=start&&current<=end);
  const type=data.type||'editorial';
  const contents=type==='contents'?'<ol class="toc">'+chapters.map(([title,start,end])=>'<li><a href="'+pageHref(start)+'"><span>'+pad(start)+'–'+pad(end)+'</span><strong>'+esc(title)+'</strong></a></li>').join('')+'</ol>':'';
  page.className='sheet type-'+type;
  const picture=type==='cover'?'<img class="cover-img" src="luvia-cover.jpg" alt="暖色阔幅发型造型示意" fetchpriority="high">':'';
  const deck=data.deck?'<p class="cover-deck">'+esc(data.deck)+'</p>':'';
  const locationLabel=type==='cover'
    ? '市场进入与商业验证 · 2026 年 12 月'
    : '<a href="'+pageHref(chapterStart)+'">'+esc(chapter)+'</a><span>本章 '+(current-chapterStart+1)+' / '+(chapterEnd-chapterStart+1)+'</span>';
  page.innerHTML=picture+'<p class="kicker chapter-position">'+locationLabel+'</p><div class="sheet-content"><h1 id="page-title">'+esc(data.title)+'</h1>'+deck+'<p class="intro">'+esc(data.intro)+'</p>'+projectGlance(data.glance)+contents+(type==='triangle'?"<figure class=\"triangle-diagram\"><svg viewBox=\"0 0 480 218\" role=\"img\" aria-label=\"供应链、Jeffrey 门店技术与 Jasmine 营销共同支持 Luvia 单店试卖\"><path d=\"M240 24 415 180H65Z\" fill=\"#f1e7db\" stroke=\"#704858\" stroke-width=\"2\"/><path d=\"M240 24v101M65 180l175-55 175 55\" fill=\"none\" stroke=\"#a98587\" stroke-width=\"2\"/><circle cx=\"240\" cy=\"24\" r=\"7\" fill=\"#704858\"/><circle cx=\"65\" cy=\"180\" r=\"7\" fill=\"#704858\"/><circle cx=\"415\" cy=\"180\" r=\"7\" fill=\"#704858\"/><circle cx=\"240\" cy=\"125\" r=\"38\" fill=\"#3d252b\"/><g text-anchor=\"middle\" font-size=\"16\" font-weight=\"700\" fill=\"#3d252b\"><text x=\"240\" y=\"15\">供应链</text><text x=\"95\" y=\"208\">Jeffrey · 门店技术</text><text x=\"387\" y=\"208\">Jasmine · 营销获客</text></g><text x=\"240\" y=\"130\" fill=\"#fcf7ef\" text-anchor=\"middle\" font-size=\"15\" font-weight=\"700\">试卖</text></svg></figure>":'')+cards(data.cards)+(data.bars?bars(data.bars,data.caption):'')+(type==='calculator'?calculator():'')+(data.note?'<p class="note">'+esc(data.note)+'</p>':'')+'</div><div>'+readerGuide()+'<footer class="folio"><div>'+link(data.source)+link(data.extra)+'</div><strong>'+pad(current)+' / '+pad(pages.length)+'</strong></footer></div>';
  number.value=current;
  previous.disabled=current===1;
  next.disabled=current===pages.length;
  progress.setAttribute('aria-valuenow',current);
  progress.setAttribute('aria-valuetext','第 '+current+' 页，共 '+pages.length+' 页');
  progress.firstElementChild.style.width=100*current/pages.length+'%';
  document.title=type==='cover'?homeTitle:pad(current)+' '+data.title+'｜Luvia';
  document.querySelector('#announce').textContent='第 '+current+' 页，共 '+pages.length+' 页。'+data.title;
  if(type==='calculator'){
    const form=page.querySelector('.calculator');
    form.addEventListener('input',displayScenario);
    form.addEventListener('submit',event=>event.preventDefault());
    displayScenario();
  }
  if(focus){
    window.scrollTo(0,0);
    page.focus({preventScroll:true});
  }
}

function go(value){
  if(!Number.isFinite(value)) return;
  const target=Math.max(1,Math.min(pages.length,Math.round(value)));
  if(target!==current) location.hash=pageHref(target);
  else number.value=current;
}

number.max=pages.length;
document.querySelector('#total').textContent='/ '+pad(pages.length);
progress.setAttribute('aria-valuemax',pages.length);
previous.addEventListener('click',()=>go(current-1));
next.addEventListener('click',()=>go(current+1));
number.addEventListener('change',()=>go(number.valueAsNumber));
number.addEventListener('keydown',event=>{
  if(event.key==='Enter'){
    go(number.valueAsNumber);
    number.blur();
  }
});
window.addEventListener('hashchange',()=>render(true));
window.addEventListener('keydown',event=>{
  if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.target.closest?.('input,select,textarea,[contenteditable]')) return;
  if(['ArrowLeft','ArrowRight','PageUp','PageDown','Home','End'].includes(event.key)){
    event.preventDefault();
    go(event.key==='Home'?1:event.key==='End'?pages.length:current+(['ArrowLeft','PageUp'].includes(event.key)?-1:1));
  }
});
page.addEventListener('touchstart',event=>{
  if(event.touches.length!==1||event.target.closest('a,button,input,label')){ touched=null; return; }
  touched=[event.touches[0].clientX,event.touches[0].clientY];
},{passive:true});
page.addEventListener('touchend',event=>{
  if(!touched) return;
  const dx=event.changedTouches[0].clientX-touched[0];
  const dy=event.changedTouches[0].clientY-touched[1];
  touched=null;
  if(Math.abs(dx)>70&&Math.abs(dx)>2*Math.abs(dy)) go(current+Math.sign(-dx));
},{passive:true});
if(document.fullscreenEnabled && document.documentElement.requestFullscreen){
  present.hidden=false;
  present.addEventListener('click',async()=>{
    try {
      if(document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      document.querySelector('#announce').textContent='当前浏览器无法切换全屏。';
    }
  });
  document.addEventListener('fullscreenchange',()=>{
    present.textContent=document.fullscreenElement?'退出全屏':'全屏';
  });
}
render(false);
document.querySelector('#controls').hidden=false;

