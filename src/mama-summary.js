const periods=["凌晨","清晨","早上","上午","中午","下午","晚上","深夜"];
const phases={wake:"早上醒来",before:"餐前",after:"餐后"};
const mean=values=>values.reduce((sum,value)=>sum+value,0)/values.length;
const clock=time=>Number(time.slice(0,2))+"点"+(time.slice(3)==="00"?"":Number(time.slice(3))+"分");
const dateLabel=date=>Number(date.slice(5,7))+"月"+Number(date.slice(8))+"日";

function dayAverages(rows,field){
 const byDay=new Map();
 for(const row of rows){
  if(!byDay.has(row.date))byDay.set(row.date,[]);
  byDay.get(row.date).push(row[field]);
 }
 return [...byDay.values()].map(mean);
}

export function buildMamaHighlights(records,end){
 const bp=[],glucose=[];
 for(const {kind,content,created_at} of records){
  if(kind!=="vitals"&&kind!=="glucose")continue;
  const stamp=new Date(Date.parse(created_at)+28800000).toISOString().slice(0,16);
  const {entry}=content;
  const date=entry?.date||stamp.slice(0,10),time=entry?.time||stamp.slice(11);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))continue;
  if(kind==="vitals"){
   const sys=Number(entry?.sys??content.systolic),dia=Number(entry?.dia??content.diastolic);
   if(sys>0&&dia>0&&Number.isFinite(sys)&&Number.isFinite(dia))bp.push({date,time,sys,dia,legacy:!entry});
  }else if(Object.hasOwn(phases,entry?.phase)){
   const value=Number(entry.value);
   if(value>0&&Number.isFinite(value))glucose.push({date,time,value,phase:entry.phase});
  }
 }
 bp.sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
 glucose.sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
 const highlights=[];
 const add=(label,detail,spoken=detail)=>highlights.push({label,detail,spoken});
 const high=bp.filter(row=>row.sys>180||row.dia>120).at(-1);
 if(high)add("优先留意",dateLabel(high.date)+" "+high.time+(high.legacy?" 记录":"")+"，"+high.sys+" / "+high.dia+" mmHg。",
  dateLabel(high.date)+clock(high.time)+(high.legacy?"的记录":"测到")+"，高压"+high.sys+"，低压"+high.dia+"。");
 const peak=bp.filter(row=>row.date===end).reduce((best,row)=>!best||row.sys>best.sys?row:best,null);
 if(peak)add("当天最高血压",peak.time+(peak.legacy?" 记录":"")+"，"+peak.sys+" / "+peak.dia+" mmHg。",
  clock(peak.time)+(peak.legacy?"的记录":"")+"，高压"+peak.sys+"，低压"+peak.dia+"。");
 const sysDays=dayAverages(bp,"sys"),diaDays=dayAverages(bp,"dia");
 if(sysDays.length){
  const sys=Math.round(mean(sysDays)),dia=Math.round(mean(diaDays));
  add("过去七天",sys+" / "+dia+" mmHg · "+sysDays.length+" 天，"+bp.length+" 次",
   "按天平均，高压"+sys+"，低压"+dia+"。有"+sysDays.length+"天记录，共"+bp.length+"次。");
 }
 const timed=bp.filter(row=>!row.legacy);
 const timeSlot=row=>Math.floor(Number(row.time.slice(0,2))/3);
 const range=index=>String(index*3).padStart(2,"0")+":00–"+String(index*3+3).padStart(2,"0")+":00";
 const sayRange=index=>periods[index]+index*3+"点到"+(index*3+3)+"点";
 const averages=periods.map((label,index)=>{
  const rows=timed.filter(row=>timeSlot(row)===index);
  const means=dayAverages(rows,"sys");
  return {label,index,rows,days:means.length,average:mean(means)};
 }).filter(group=>group.days>=2).sort((a,b)=>b.average-a.average);
 if(averages.length>=2){
  const [top,second]=averages;
  if(Math.round(top.average)!==Math.round(second.average))add("哪个时段偏高",
   top.label+" "+range(top.index)+" 的平均高压最高，约 "+Math.round(top.average)+"（"+top.days+" 天有记录）。",
   sayRange(top.index)+"的平均高压最高，约"+Math.round(top.average)+"。");
 }
 const measurementsByDate=new Map();
 for(const row of timed){
  if(!measurementsByDate.has(row.date))measurementsByDate.set(row.date,[]);
  measurementsByDate.get(row.date).push(row);
 }
 const peakCounts=new Map();
 let comparableDays=0;
 for(const readings of measurementsByDate.values()){
  if(new Set(readings.map(timeSlot)).size<2)continue;
  comparableDays++;
  const max=Math.max(...readings.map(row=>row.sys));
  for(const index of new Set(readings.filter(row=>row.sys===max).map(timeSlot)))
   peakCounts.set(index,(peakCounts.get(index)||0)+1);
 }
 const [common,runnerUp]=[...peakCounts].sort((a,b)=>b[1]-a[1]);
 if(common?.[1]>=2&&common[1]>(runnerUp?.[1]||0)){
  const [index,count]=common;
  add("高点出现的时间",
   "有 "+comparableDays+" 天在多个时段量过，其中 "+count+" 天在 "+range(index)+" 测到当天最高高压。",
   comparableDays+"天在不同时段都有测量，其中"+count+"天的最高高压出现在"+sayRange(index)+"。");
 }
 const recentStart=new Date(Date.parse(end)-2*86400000).toISOString().slice(0,10);
 const trends=averages.map(group=>({
  ...group,recent:dayAverages(group.rows.filter(row=>row.date>=recentStart),"sys"),
  earlier:dayAverages(group.rows.filter(row=>row.date<recentStart),"sys")
 })).filter(group=>group.recent.length>=2&&group.earlier.length>=2);
 const trend=trends.find(group=>group.index===common?.[0])||trends[0];
 if(trend){
  const old=Math.round(mean(trend.earlier)),now=Math.round(mean(trend.recent)),diff=now-old;
  const change=diff===0?"基本持平":(diff>0?"高了 ":"低了 ")+Math.abs(diff);
  add("这几天的变化",trend.label+" "+range(trend.index)+" 的平均高压，近 3 天 "+now+"，前 4 天 "+old+"，"+change+"。",
   sayRange(trend.index)+"，最近三天的平均高压是"+now+"，前四天是"+old+"，"+change+"。");
 }else if(timed.length){
  add("这几天的变化","同一时段的记录还少，暂时难判断这几天是升还是降。");
 }
 const latest=glucose.filter(row=>row.date===end).at(-1);
 if(latest)add("当天最近血糖",phases[latest.phase]+" "+latest.time+"，"+latest.value.toFixed(1)+" mmol/L。",
  phases[latest.phase]+clock(latest.time)+"，"+latest.value.toFixed(1)+"毫摩尔每升。");
 const glucoseAverages=Object.entries(phases).flatMap(([phase,label])=>{
  const means=dayAverages(glucose.filter(row=>row.phase===phase),"value");
  return means.length?[label+mean(means).toFixed(1)]:[];
 });
 if(glucoseAverages.length)add("七天血糖均值",glucoseAverages.join("，")+" mmol/L。",glucoseAverages.join("，")+"。单位是毫摩尔每升。");
 return highlights;
}

export function createMamaSummary(records,end){
 return buildMamaHighlights(records,end).map(({label,spoken})=>label+"，"+spoken).join("")||"暂无重点记录。";
}
