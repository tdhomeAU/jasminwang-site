// Historical records import. Never prescribe doses or infer missing dates/units.
export const MAX_IMPORT_ROWS=100;
const text=v=>typeof v==="string"?v.trim():"";
const collapse=v=>text(v).normalize("NFKC").replace(/\s+/g,"").toLowerCase();
export const drugKey=v=>/^(沙库|沙库巴曲|沙库巴曲缬沙坦钠片)$/.test(collapse(v))?"沙库巴曲缬沙坦钠片":collapse(v);
export function normalizeImport(raw,now=Date.now()){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
 const type=text(raw.type),date=text(raw.date),time=text(raw.time);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^\d{2}:\d{2}$/.test(time))return null;
 const stamp=Date.parse(date+"T"+time+":00+08:00");
 if(!Number.isFinite(stamp)||stamp>now||new Date(stamp+28800000).toISOString().slice(0,16)!==date+"T"+time)return null;
 const base={type,date,time};
 if(type==="bp"){
  const sys=text(String(raw.sys??"")),dia=text(String(raw.dia??""));
  if(!/^\d{2,3}$/.test(sys)||!/^\d{2,3}$/.test(dia)||+sys<30||+sys>350||+dia<20||+dia>250||+sys<=+dia)return null;
  return {...base,sys:String(+sys),dia:String(+dia)};
 }
 if(type==="med"){
  const drug=text(raw.drug),dose=text(raw.dose),state=text(raw.state);
  if(!drug||drug.length>100||!dose||dose.length>70||state!=="已服"||!/片|粒|毫克|微克|毫升|克|袋|单位|\b(?:mg|mcg|ml|g|iu)\b/i.test(dose)||/不明|待确认|疑似|未核对|\?/.test(drug+" "+dose))return null;
  return {...base,drug,dose,state};
 }
 if(type==="glucose"){
  const value=text(String(raw.value??"")),phase=text(raw.phase);
  if(!/^\d{1,2}(?:\.\d)?$/.test(value)||+value<=0||+value>=100||!["wake","before","after"].includes(phase))return null;
  return {...base,value,phase};
 }
 return null;
}
const stamp=x=>Date.parse(x.date+"T"+x.time+":00+08:00");
const group=x=>x.type==="med"?"med:"+drugKey(x.drug):x.type==="glucose"?"glucose:"+x.phase:x.type;
const val=x=>x.type==="bp"?String(+x.sys)+"/"+String(+x.dia):x.type==="med"?collapse(x.dose):String(+x.value);
const same=(a,b)=>a.date===b.date&&a.time===b.time&&group(a)===group(b)&&val(a)===val(b);
function maybeConflict(a,b){
 if(a.date!==b.date||group(a)!==group(b))return false;
 const delta=Math.abs(stamp(a)-stamp(b))/60000;
 if(delta===0)return true;
 if(a.type==="bp")return val(a)===val(b)||(delta<=30&&Math.abs(+a.sys-+b.sys)<=2&&Math.abs(+a.dia-+b.dia)<=2);
 return delta<=60;
}
const brief=x=>({date:x.date,time:x.time,value:x.type==="bp"?x.sys+"/"+x.dia:x.type==="med"?x.drug+" "+x.dose:x.value+" mmol/L"});
export function planImport(raw,existing,now=Date.now()){
 if(!Array.isArray(raw)||!raw.length||raw.length>MAX_IMPORT_ROWS)throw Error("每批最多 100 条");
 const input=raw.map(x=>normalizeImport(x,now));
 // Historical stored entries may include a dose without a unit; still check for potential matches.
 const validExisting=existing.filter(x=>x&&x.date&&x.time&&x.type&&Number.isFinite(stamp(x)));
 return input.map((entry,index)=>{
  const ret={index,entry};
  if(!entry)return {...ret,status:"review",reason:"请核对日期、时间、读数和药名剂量单位"};
  if(raw[index].needsReview===true)return {...ret,status:"review",reason:"来源标记待确认；请核对后重新预览"};
  let match=validExisting.find(x=>same(entry,x));
  if(match)return {...ret,status:"duplicate",reason:"已有相同记录",match:brief(match)};
  const earlier=input.slice(0,index).find(x=>x&&same(entry,x));
  if(earlier)return {...ret,status:"duplicate",reason:"本批次已出现相同记录"};
  match=validExisting.find(x=>maybeConflict(entry,x));
  if(match)return {...ret,status:"conflict",reason:"与已有记录可能重复或冲突",match:brief(match)};
  match=input.find((x,i)=>i!==index&&x&&!same(entry,x)&&maybeConflict(entry,x));
  if(match)return {...ret,status:"conflict",reason:"本批次存在相近或冲突记录",match:brief(match)};
  return {...ret,status:"ready",reason:"可导入"};
 });
}
export function bulkExisting(row){
 const c=row.content||{},entry=c.entry;
 if(entry)return entry;
 const t=new Date(Date.parse(row.created_at)+28800000).toISOString().slice(0,16);
 if(row.kind==="vitals")return {type:"bp",date:t.slice(0,10),time:t.slice(11),sys:c.systolic,dia:c.diastolic};
 if(row.kind==="glucose")return {type:"glucose",date:t.slice(0,10),time:t.slice(11),value:c.value,phase:c.phase||""};
 return null;
}
