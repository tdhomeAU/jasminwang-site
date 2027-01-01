// Family review. Work exclusively from the existing care records in memory.
const DAY=86400000;
export const shift=(date,n)=>new Date(Date.parse(date+'T00:00:00Z')+n*DAY).toISOString().slice(0,10);
const avg=nums=>nums.reduce((sum,n)=>sum+n,0)/nums.length;
const md=d=>d.slice(5).replace('-','/');
const bp=r=>r?Math.round(r.sys)+'/'+Math.round(r.dia):'—';
const stamp=r=>md(r.date)+' '+r.time;
const mean=rs=>({sys:avg(rs.map(x=>x.sys)),dia:avg(rs.map(x=>x.dia))});
const byDay=rs=>Map.groupBy ? Map.groupBy(rs,x=>x.date) : rs.reduce((m,r)=>{if(!m.has(r.date))m.set(r.date,[]);m.get(r.date).push(r);return m},new Map());
function stats(rs){
 const days=[...byDay(rs).values()].map(mean);
 return {days:days.length,count:rs.length,value:days.length?mean(days):null,rows:rs};
}
const highest=rs=>rs.reduce((best,r)=>!best||r.sys>best.sys?r:best,null);
const isDrug=x=>/沙库|诺欣妥|sacubitril|entresto/i.test(x.drug||'');
const windows=[
 ['凌晨','02:30','03:31','02:30–03:30'],
 ['清晨','05:00','07:00','05:00–06:59'],
 ['上午','09:00','12:00','09:00–11:59'],
 ['中午','12:00','15:00','12:00–14:59'],
 ['下午','15:00','18:00','15:00–17:59'],
 ['晚上','18:00','21:00','18:00–20:59']
];
export function buildReview(items,end,split=shift(end,-6)){
 const start=shift(end,-13),week=shift(end,-6);
 if(split<=start||split>end)throw Error('日期范围有误');
 const all=items.filter(x=>!x.legacy&&x.date>=start&&x.date<=end&&/^([01]\d|2[0-3]):[0-5]\d$/.test(x.time))
 .sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
 const readings=all.filter(x=>x.type==='bp'&&+x.sys>+x.dia&&+x.dia>0&&Number.isFinite(+x.sys))
 .map(x=>({...x,sys:+x.sys,dia:+x.dia}));
 const meds=all.filter(x=>x.type==='med'&&x.state==='已服'&&isDrug(x));
 const slots=windows.map(([label,a,b,period])=>{
   const rows=readings.filter(x=>x.time>=a&&x.time<b);
   return {label,period,earlier:stats(rows.filter(x=>x.date<split)),later:stats(rows.filter(x=>x.date>=split)),recent:stats(rows.filter(x=>x.date>=week))};
 });
 const last=readings.filter(x=>x.date>=week);
 const days=Array.from({length:14},(_,i)=>{
   const date=shift(start,i),rs=readings.filter(x=>x.date===date),doses=meds.filter(x=>x.date===date);
   const evening=rs.filter(x=>x.time>='18:00'&&x.time<'21:00');
   return {date,doses,peak:highest(rs),evening:highest(evening),rs};
 }).filter(d=>d.rs.length||d.doses.length);
 const low=readings.filter(x=>x.dia<60);
 const paired=days.filter(d=>d.date>=week).map(d=>[slots[1],slots[3]].map(g=>g.recent.rows.filter(x=>x.date===d.date))).filter(([a,b])=>a.length&&b.length);
 const differences=paired.map(([a,b])=>mean(a).sys-mean(b).sys);
 return {start,end,week,split,slots,days,low,meds,recent:stats(last),peak:highest(last),
  matched:paired.length,gap:paired.length?Math.round(avg(differences)):null,
  amAbove:differences.filter(n=>n>0).length,
  highEvenings:days.filter(d=>d.evening?.sys>=150&&d.date>=week)};
}
// Use the same date windows and statistics for the visible and spoken report.
export const reviewSplit=end=>shift(end,end==='2027-01-01'?-8:-6);
const spokenDate=d=>Number(d.slice(5,7))+'月'+Number(d.slice(8))+'日';
const spokenTime=t=>Number(t.slice(0,2))+'点'+(Number(t.slice(3))?Number(t.slice(3))+'分':'');
const spokenBP=r=>'高压'+Math.round(r.sys)+'，低压'+Math.round(r.dia);
export function reviewNarration(r,partial=false){
 const {end,slots,recent,peak,matched,gap,amAbove,highEvenings,low,meds,days}=r;
 const parts=['爸妈，我来读一下截至'+spokenDate(end)+'的血压评估报告。'];
 if(partial)parts.push('前一周暂时没有读取成功，这次只看最近七天。');
 if(!days.some(d=>d.rs.length))return parts.join('')+'这段时间没有准确的血压测量记录，请补充记录后再听。';
 if(recent.count){
  parts.push('最近七天，记录了'+recent.days+'天，平均'+spokenBP(recent.value)+'。最高的一次在'+spokenDate(peak.date)+spokenTime(peak.time)+'，'+spokenBP(peak)+'。');
  if(matched>=2)parts.push('清晨和中午都有测量的'+matched+'天里，'+amAbove+'天清晨更高。清晨平均'+(gap===0?'和中午相近':'比中午'+(gap>0?'高':'低')+Math.abs(gap))+'。');
  else parts.push('清晨与中午的配对记录还不够，暂时看不出规律。');
  const ev=slots[5].recent;
  if(ev.days)parts.push('晚上平均'+spokenBP(ev.value)+'，'+(highEvenings.length?highEvenings.length+'天测到高压150或更高。':'没有测到高压150或更高。'));
  else parts.push('这周缺少晚间测量。');
 }else parts.push('最近七天没有有效血压记录，只有较早的记录。');
 if(!partial){
  const night=slots[0],ev=slots[5];
  if(night.earlier.days&&night.later.days)
   parts.push('凌晨三点左右，前后两段各测了'+night.earlier.days+'天和'+night.later.days+'天，平均高压分别是'+Math.round(night.earlier.value.sys)+'和'+Math.round(night.later.value.sys)+'。');
  else parts.push('凌晨三点左右的对照记录不全。');
  if(ev.earlier.days&&ev.later.days)parts.push('晚间测到的最高高压，前段是'+highest(ev.earlier.rows).sys+'，后段是'+highest(ev.later.rows).sys+'。');
  parts.push('想看具体数字，请看报告里的相同时段血压对比。');
 }
 if(low.length)parts.push('还要留意低压。有'+low.length+'次低于60，最低是'+Math.min(...low.map(x=>x.dia))+'。如果头晕或站起不舒服，请告诉主管医生。');
 if(meds.length){
  const late=days.filter(d=>d.doses.some(x=>x.time>='12:00')).length;
  parts.push('沙库用药记录里，有'+late+'天记了午后或晚间服药。想核对每天吃药和血压高点，请点开逐日对照。');
 }else parts.push('目前没有可核对的沙库已服记录。');
 parts.push('以上只是记录里的变化，不能确认换药或加量的效果。复诊时，请和医生讨论二十四小时动态血压、个人血压目标，核对药量和时间。'+(meds.length?'也问问是否需要复查肾功能和血钾。':'')+'药量和服药时间请按医嘱，不要自己调整。');
 return parts.join('');
}
function node(tag,text,cls){
 const e=document.createElement(tag);
 if(text!==undefined)e.textContent=text;
 if(cls)e.className=cls;
 return e;
}
function note(s){return node('p',s,'rv-note')}
function group(root,title){
 const e=node('div',undefined,'rv-section');e.append(node('h4',title));root.append(e);return e;
}
function readingsText(rs){return rs.map(x=>stamp(x)+'  '+bp(x)).join('、')}
const fmt=x=>bp(x.value)+(x.days?'（'+x.days+'天）':'');
function detail(title){
 const d=node('details');d.append(node('summary',title));return d;
}
function summaryLine(root,label,body){
 const p=node('p');p.append(node('strong',label+'　'),document.createTextNode(body));root.append(p);
}
function metric(label,value,caption){
 const part=node('div');part.append(node('span',label),node('b',value),node('small',caption));return part;
}
export function renderReview(root,r,partial=false){
 const {start,end,week,split,slots,days,low,meds,recent,peak,matched,gap,amAbove,highEvenings}=r;
 root.replaceChildren();
 root.append(node('h3','血压与用药评估报告'),note((partial?week:start)+' 至 '+end+' · 北京时间 · mmHg'));
 if(partial)root.append(node('p','较早一周暂时未能读取，仅显示最近 7 天。','rv-caution'));
 if(!days.length||!days.some(d=>d.rs.length)){
  root.append(node('p','这段时间没有带准确测量时间的血压记录。请换一个记录日期或补充血压。'));return;
 }
 if(recent.count){
  const metrics=node('div',undefined,'rv-metrics');
  metrics.append(metric('近7天平均血压',bp(recent.value),recent.days+' 天 · '+recent.count+' 次'),
  metric('高压最高的一次',bp(peak),stamp(peak)));root.append(metrics);
  const focus=group(root,'这周值得留意的变化');
  if(matched>=2)summaryLine(focus,'清晨和中午',matched+' 天两个时段都测过，其中 '+amAbove+' 天清晨高压更高。按同一天比较，清晨平均'+(gap===0?'与中午相近。':'比中午'+(gap>0?'高 ':'低 ')+Math.abs(gap)+' mmHg。'));
  else summaryLine(focus,'清晨和中午','能在同一天对照的记录太少，还看不出稳定规律。');
  const ev=slots[5].recent;
  if(ev.days)summaryLine(focus,'晚上',ev.days+' 天有记录，平均 '+bp(ev.value)+'。'+(highEvenings.length?'其中 '+highEvenings.length+' 天测到高压至少 150，分别是 '+highEvenings.map(d=>stamp(d.evening)+'（'+bp(d.evening)+'）').join('、')+'。':''));
  else summaryLine(focus,'晚上','这周没有该时段记录。');
 }else root.append(note('最近 7 天没有有效血压记录。以下仅展示较早记录。'));
 if(!partial){
  const compare=group(root,'相同时段的血压对比');
  const table=node('table'),head=node('thead'),hr=node('tr'),body=node('tbody');
  const dates=[md(start)+'–'+md(shift(split,-1)),md(split)+'–'+md(end)];
  for(const name of ['时段',...dates]){const th=node('th',name);th.scope='col';hr.append(th)}
  head.append(hr);table.append(head,body);compare.append(table);
  for(const g of slots){
   const tr=node('tr'),h=node('th',g.label);h.scope='row';h.append(node('small',g.period));tr.append(h);
   for(const stat of [g.earlier,g.later]){
    const cell=node('td',bp(stat.value));cell.append(node('small',stat.days?stat.days+'天 · '+stat.count+'次':'无记录'));tr.append(cell);
   }
   body.append(tr);
  }
  compare.append(note('同一天同一时段先取平均，再按天平均。两栏按日期分组，用药记录不完整，不能当作两种服药方案的疗效对照。'));
  const evening=slots[5];
  if(evening.earlier.days&&evening.later.days)
   summaryLine(compare,'晚间高点','前段最高 '+bp(highest(evening.earlier.rows))+'，后段最高 '+bp(highest(evening.later.rows))+'。只比较实际测到的高点，测量次数会影响结果。');
  const g=slots[0];
  summaryLine(compare,'凌晨3点左右','前段 '+fmt(g.earlier)+'，后段 '+fmt(g.later)+'。零散测量不能说明整夜血压，也无法确认药效。');
  const nights=[...g.earlier.rows,...g.later.rows];
  if(nights.length){
   const detailBox=detail('查看凌晨的每次测量');
   for(const x of nights)detailBox.append(node('p',stamp(x)+'　'+bp(x)));
   compare.append(detailBox);
  }
 }
 const lower=group(root,'同时看低压和身体感受');
 if(low.length)lower.append(node('p','低压低于 60 的记录有 '+low.length+' 次。'+readingsText(low)+'。'));
 else lower.append(node('p','这段记录中没有测到低压低于 60 的情况。'));
 lower.append(note('如有头晕、乏力、站起时不舒服，记下时间、当时血压和康复训练情况，告诉主管医生。'));
 const drug=group(root,'服药时间与当天高点');
 if(meds.length){
  const late=days.filter(d=>d.doses.some(x=>x.time>='12:00'));
  drug.append(node('p','含“沙库”等名称的药物有 '+meds.length+' 次已服记录，'+late.length+' 天记录了午后或晚间服药。'));
  const matches=late.filter(d=>d.evening);
  if(matches.length)drug.append(node('p','其中 '+matches.length+' 天也测了晚间血压。各次测量与服药相隔时间不同，无法据此判断服药太早或太晚。'));
 }else drug.append(node('p','这段时间没有可核对的沙库巴曲缬沙坦已服记录。'));
 drug.append(note('只统计已录入的服药时间。未记录不等于没吃药。纸表和小棉袄有出入时，请先核对原表。'));
 const daily=detail('逐日对照服药、全天高点和晚间高点');
 for(const d of [...days].reverse()){
   const item=node('div',undefined,'rv-day');
   item.append(node('strong',md(d.date)+'　'+(d.doses.length?d.doses.map(x=>x.time+' '+(x.dose||'剂量待核对')).join('、'):'沙库未记录')));
   const show=x=>x?x.time+'  '+bp(x):'无记录';
   item.append(node('div','全天最高　'+show(d.peak)),node('div','晚间最高　'+show(d.evening)));daily.append(item);
 }
 drug.append(daily);
 const visit=group(root,'复诊时和医生讨论');
 const questions=node('ul');
 for(const q of [
  '是否做一次 24 小时动态血压监测，核实睡眠中、起床前后及晚间的变化？',
  '结合脑血管检查结果和站起时的感受，适合自己的血压目标是多少？',
  '带上药盒和医嘱，核对每片多少毫克、每次几片、实际服药时间和最近调整日期。'+(meds.length?'服用沙库巴曲缬沙坦期间，是否需要复查肾功能和血钾？':'')
 ])questions.append(node('li',q));
 visit.append(questions,node('p','这是家庭记录回顾，不能替代医生诊断。请按医嘱服药，不要自行调整药量或时间。','rv-caution'));
}
