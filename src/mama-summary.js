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

export function createMamaSummary(records,end){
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
 const spoken=[];
 const high=bp.filter(row=>row.sys>180||row.dia>120).at(-1);
 if(high)spoken.push("优先留意，"+dateLabel(high.date)+clock(high.time)+(high.legacy?"的记录":"测到")+
  "，高压"+high.sys+"，低压"+high.dia+"。");
 const peak=bp.filter(row=>row.date===end).reduce((best,row)=>!best||row.sys>best.sys?row:best,null);
 if(peak)spoken.push("当天最高血压，"+clock(peak.time)+(peak.legacy?"的记录":"")+
  "，高压"+peak.sys+"，低压"+peak.dia+"。");
 const averages=periods.map((label,index)=>{
  const means=dayAverages(bp.filter(row=>!row.legacy&&Math.floor(Number(row.time.slice(0,2))/3)===index),"sys");
  return {label,days:means.length,average:mean(means),hour:index*3};
 }).filter(group=>group.days>=2).sort((a,b)=>b.average-a.average);
 if(averages.length>=2){
  const [top,second]=averages;
  spoken.push(Math.round(top.average)===Math.round(second.average)
   ?"过去七天，记录较多的两个最高时段，平均高压接近。"
   :"过去七天，"+top.label+top.hour+"点到"+(top.hour+3)+"点的平均高压最高，约"+Math.round(top.average)+"毫米汞柱。");
 }
 const latest=glucose.filter(row=>row.date===end).at(-1);
 if(latest)spoken.push("当天最近一次血糖，"+phases[latest.phase]+clock(latest.time)+"，"+latest.value.toFixed(1)+"毫摩尔每升。");
 const glucoseAverages=Object.entries(phases).flatMap(([phase,label])=>{
  const means=dayAverages(glucose.filter(row=>row.phase===phase),"value");
  return means.length?[label+mean(means).toFixed(1)]:[];
 });
 if(glucoseAverages.length)spoken.push("七天血糖均值，"+glucoseAverages.join("，")+"。单位是毫摩尔每升。");
 return spoken.join("")||"暂无重点记录。";
}
