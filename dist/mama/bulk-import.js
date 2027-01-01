const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
const clean=v=>v==null?"":String(v).trim();
const medKey=v=>/^(沙库|沙库巴曲|沙库巴曲缬沙坦钠片)$/.test(clean(v).replace(/\s/g,""))?"沙库巴曲缬沙坦钠片":clean(v);
const reading=x=>x.type==="bp"?x.sys+"/"+x.dia:x.type==="med"?[x.drug,x.dose].join(" "):x.value+" mmol/L";
const labels={ready:"可导入",review:"待核对",conflict:"有冲突",duplicate:"已存在",saved:"已保存",pending:"待下一批"};
const phaseLabels={wake:"早上醒来",before:"餐前",after:"餐后"};
function parseCsv(raw){
 const cells=[];let row=[],field="",quoted=false;
 for(let i=0;i<raw.length;i++){
  const c=raw[i];if(quoted){if(c==='"'&&raw[i+1]==='"'){field+='"';i++}else if(c==='"')quoted=false;else field+=c;}
  else if(c==='"'&&!field)quoted=true;
  else if(c===','){row.push(field);field=""}
  else if(c==='\n'){row.push(field.replace(/\r$/,""));cells.push(row);row=[];field=""}
  else field+=c;
 }
 if(quoted)throw Error("CSV 格式不完整");
 if(field||row.length){row.push(field);cells.push(row)}
 const header=cells.shift()?.map(x=>x.trim().replace(/^\uFEFF/,""))||[];
 const get=(o,...names)=>names.map(n=>o[n]).find(v=>v!==undefined&&clean(v)!=="")||"";
 return cells.filter(r=>r.some(x=>clean(x))).map(row=>{
  const o=Object.fromEntries(header.map((h,i)=>[h,row[i]||""]));
  const date=get(o,"date","日期"),time=get(o,"time","时间","时间（北京）"),sys=get(o,"sys","高压","高压 mmHg"),dia=get(o,"dia","低压","低压 mmHg"),drug=get(o,"drug","药名"),dose=get(o,"dose","用量","剂量");
  const value=get(o,"value","血糖 mmol/L"),phase=get(o,"phase","血糖时段");
  const type=get(o,"type")||(sys||dia?"bp":drug?"med":value?"glucose":"");
  if(type==="bp")return {type,date,time,sys,dia};
  if(type==="med")return {type,date,time,drug,dose,state:get(o,"state","服药情况")};
  if(type==="glucose")return {type,date,time,value,phase:Object.keys(phaseLabels).find(k=>phaseLabels[k]===phase)||phase};
  return {type,date,time,needsReview:true};
 });
}
export function parseHistory(raw){
 raw=raw.trim().replace(/^\uFEFF/,"");if(!raw)throw Error("请先选择文件或粘贴记录");
 if(!/^[\[{]/.test(raw))return parseCsv(raw);
 const obj=JSON.parse(raw);
 if(Array.isArray(obj))return obj;
 if(Array.isArray(obj.entries))return obj.entries;
 if(!Array.isArray(obj.blood_pressure_records)&&!Array.isArray(obj.medication_records))throw Error("不支持这个 JSON 格式");
 return [
  ...(obj.blood_pressure_records||[]).map(x=>({type:"bp",date:x.date,time:x.time??"",sys:x.systolic_mmHg,dia:x.diastolic_mmHg,needsReview:x.verification==="needs_review"||!x.time,sourceNote:[x.note,x.time===null?"原表时间："+clean(x.time_as_written):""].filter(Boolean).join("；")})),
  ...(obj.medication_records||[]).map(x=>({type:"med",date:x.date,time:x.time??"",drug:x.medication_name_as_written,dose:[x.dose_quantity_as_written,x.dose_unit].filter(y=>y!=null&&y!=="").join(""),state:"已服",needsReview:x.verification==="needs_review"||!x.dose_unit||!x.time,sourceNote:[x.note,!x.dose_unit?"原记录剂量单位未确认":""].filter(Boolean).join("；")}))
 ];
}
function normalizeRow(x){
 const type=["bp","med","glucose"].includes(x.type)?x.type:"";
 const row={type,date:clean(x.date),time:clean(x.time),needsReview:x.needsReview===true,sourceNote:clean(x.sourceNote)};
 for(const f of ({bp:["sys","dia"],med:["drug","dose","state"],glucose:["value","phase"]}[type]||[]))row[f]=clean(x[f]);
 // Do not guess missing medication dose or confirmation from OCR.
 if(type==="med"&&!row.state){row.state="已服";row.needsReview=true;}
 return row;
}
export function setupHistory({reload,reportDate,closeOther}){
 let rows=[],plan=[],authorized=false,working=false;
 const panel=$("historyImport"),auth=$("historyAuth"),body=$("historyBody"),notice=$("historyNotice"),result=$("historyRows"),preview=$("historyPreview"),commit=$("historyCommit");
 const say=s=>notice.textContent=s;
 async function call(path,payload){
  const res=await fetch("/api/mama/"+path,{method:payload?"POST":"GET",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:payload?JSON.stringify(payload):undefined,cache:"no-store"});
  const data=await res.json().catch(()=>null);if(!res.ok||!data)throw Error(data?.error||"暂时连不上，请稍后再试");return data;
 }
 function lock(on){working=on;panel.querySelectorAll("button,input,textarea,select").forEach(n=>n.disabled=on);if(!on)commit.disabled=!authorized||!plan.some(r=>r.status==="ready");}
 async function act(fn){if(working)return;lock(true);try{await fn()}catch(e){say(e.message||"操作未完成")}finally{lock(false);}}
 async function access(){
  const status=await call("auth");authorized=status.authenticated&&status.role==="member";
  auth.hidden=authorized;body.hidden=!authorized;
  if(!authorized)say(status.familyLoginReady?"为保护健康资料，批量导入须用原有家庭口令登录。":"批量导入需要原有家庭成员登录，请从家庭登录入口进入。");
 }
 function open(initial){
  closeOther();panel.hidden=false;panel.scrollIntoView({block:"start"});
  return act(async()=>{if(initial){if(initial.length>100)throw Error("照片记录超过100条，请拆分后再导入。");rows=initial.map(normalizeRow);plan=[];render();}await access();if(authorized)say(rows.length?"已加载 "+rows.length+" 条草稿，请核对。":"选择 JSON / CSV 文件，或粘贴整理好的历史记录。");});
 }
 $("historyOpen").onclick=()=>open();
 $("historyClose").onclick=()=>{if(!working){panel.hidden=true;rows=[];plan=[];result.replaceChildren();$("historyText").value="";$("historyFile").value="";$("historyPassword").value="";}};
 $("historyLogin").onclick=()=>act(async()=>{
  const password=$("historyPassword").value;
  if(!password)throw Error("请输入家庭口令");
  try{await call("auth",{password});await access();if(!authorized)throw Error("未取得家庭成员权限");say("已登录，可以批量导入。");}finally{$("historyPassword").value="";}
 });
 function load(raw){rows=parseHistory(raw).map(normalizeRow);if(!rows.length||rows.length>100){rows=[];throw Error("每批须为 1–100 条记录，请分批导入。")}plan=[];render();say("已加载 "+rows.length+" 条草稿。请预览并核对。");}
 $("historyFile").onchange=()=>act(async()=>{
  const f=$("historyFile").files[0];if(!f)return;if(f.size>250000)throw Error("文件过大，请分批上传。");load(await f.text());
 });
 $("historyParse").onclick=()=>act(async()=>load($("historyText").value));
 function payload(){return rows.map(({sourceNote,...row})=>row);}
 function field(label,value,type,onchange){
  const wrap=el("label",label),input=el("input");input.type=type;input.value=value;input.onchange=()=>{onchange(input.value);invalidate();};wrap.append(input);return wrap;
 }
 function invalidate(){plan=[];commit.disabled=true;for(const badge of result.querySelectorAll("[data-import-status]"))badge.textContent="待重新预览";say("记录有修改，请重新预览。");}
 function render(){
  result.replaceChildren();rows.forEach((x,i)=>{
   const info=plan[i],status=info?.status;
   const item=el("details",null,"history-row");if(status==="review"||status==="conflict")item.open=true;
   const sum=el("summary");sum.append(el("span",[(i+1)+".",x.date,x.time,reading(x)].filter(Boolean).join(" ")));
   const badge=el("strong",status?labels[status]:"待预览","history-status");badge.dataset.importStatus="1";sum.append(badge);item.append(sum);
   if(info?.reason)item.append(el("p",info.reason+(info.match?" · "+info.match.date+" "+info.match.time+" "+info.match.value:""),"hint"));
   if(x.sourceNote)item.append(el("p",x.sourceNote,"hint"));
   if(!["duplicate","saved"].includes(status)){
    const grid=el("div",null,"grid");
    grid.append(field("日期",x.date,"date",v=>x.date=v),field("时间",x.time,"time",v=>x.time=v));
    if(x.type==="bp")grid.append(field("高压",x.sys,"number",v=>x.sys=v),field("低压",x.dia,"number",v=>x.dia=v));
    if(x.type==="med")grid.append(field("药名",x.drug,"text",v=>x.drug=v),field("实际用量（含单位）",x.dose,"text",v=>x.dose=v));
    if(x.type==="glucose")grid.append(field("血糖 mmol/L",x.value,"number",v=>x.value=v),field("时段 wake / before / after",x.phase,"text",v=>x.phase=v));
    item.append(grid);
    const check=el("input");check.type="checkbox";check.checked=!x.needsReview;check.onchange=()=>{x.needsReview=!check.checked;invalidate();};const label=el("label",null,"history-check");label.append(check,document.createTextNode("我已经核对这条原始记录"));item.append(label);
   }
   result.append(item);
  });
  commit.disabled=!authorized||!plan.some(r=>r.status==="ready");
 }
 preview.onclick=()=>act(async()=>{
  if(!rows.length)throw Error("请先加载历史记录");
  const data=await call("import",{action:"preview",entries:payload()});
  plan=data.plan;render();const total=s=>plan.filter(r=>r.status===s).length;
  say("可导入 "+total("ready")+" 条 · 已存在 "+total("duplicate")+" 条 · 待核对 "+total("review")+" 条 · 冲突 "+total("conflict")+" 条。");
 });
 commit.onclick=()=>act(async()=>{
  const ready=plan.filter(r=>r.status==="ready");if(!ready.length)throw Error("请先预览");
  if(!confirm("确认已逐条核对？只保存可导入的 "+Math.min(40,ready.length)+" 条，不覆盖原记录。"))return;
  const selected=ready.slice(0,40).map(r=>rows[r.index]);
  const data=await call("import",{action:"commit",confirmed:true,entries:selected.map(({sourceNote,...row})=>row)});
  // Re-preview everything so repeat imports remain idempotent.
  const refreshed=await call("import",{action:"preview",entries:payload()});plan=refreshed.plan;render();
  const dates=selected.map(x=>x.date).sort();if(data.saved)reportDate.value=dates.at(-1);
  await reload();
  say("本次成功保存 "+data.saved+" 条。剩余可导入 "+plan.filter(r=>r.status==="ready").length+" 条；冲突和待确认记录未修改。");
 });
 return {openPhoto:drafts=>open(drafts)};
}
const timeMs=x=>Date.parse(x.date+"T"+x.time+":00+08:00");
const change=n=>n>0?"+"+n:String(n);
export function medicationPairs(items,drug,windowHours=6){
 const bp=items.filter(x=>x.type==="bp"&&!x.legacy&&Number.isFinite(timeMs(x))&&Number.isFinite(+x.sys)&&Number.isFinite(+x.dia)).sort((a,b)=>timeMs(a)-timeMs(b));
 return items.filter(x=>x.type==="med"&&!x.legacy&&x.state==="已服"&&medKey(x.drug)===drug&&Number.isFinite(timeMs(x))).sort((a,b)=>timeMs(b)-timeMs(a)).map(med=>{
  const t=timeMs(med),limit=windowHours*3600000;
  const before=bp.filter(x=>timeMs(x)<t&&t-timeMs(x)<=limit).at(-1);
  const after=bp.find(x=>timeMs(x)>t&&timeMs(x)-t<=limit);
  return {med,before,after,delta:before&&after?+after.sys-+before.sys:null};
 });
}
export function renderMedicationTimeline(items){
 const section=$("medCompare"),select=$("medCompareDrug"),list=$("medCompareList"),summary=$("medCompareSummary");
 const meds=[...new Set(items.filter(x=>x.type==="med"&&!x.legacy&&x.state==="已服"&&x.drug).map(x=>medKey(x.drug)))].sort((a,b)=>Number(b.includes("沙库"))-Number(a.includes("沙库"))||a.localeCompare(b,"zh"));
 let current=select.value;if(!meds.includes(current))current=meds[0]||"";
 select.replaceChildren(...meds.map(m=>{const opt=el("option",m);opt.value=m;return opt;}));select.value=current;
 function draw(){
  list.replaceChildren();const pairs=medicationPairs(items,select.value);const paired=pairs.filter(p=>p.delta!==null);
  const down=paired.filter(p=>p.delta<0).length,up=paired.filter(p=>p.delta>0).length,same=paired.length-down-up;
  summary.textContent=!pairs.length?"近7天没有该药的已服记录。":`近7天记录 ${pairs.length} 次服药，${paired.length} 次有前后6小时内的血压读数。`+(paired.length?`配对读数中高压下降 ${down} 次、升高 ${up} 次、持平 ${same} 次；仅描述读数变化，不代表药物造成。`:"");
  const label=(x,med)=>{if(!x)return "无测量";const mins=Math.round((timeMs(x)-timeMs(med))/60000);return (x.date!==med.date?x.date.slice(5)+" ":"")+x.time+" · "+x.sys+"/"+x.dia+"（"+(mins<0?"前":"后")+Math.floor(Math.abs(mins)/60)+"h"+Math.abs(mins)%60+"m）";};
  for(const {med,before,after,delta} of pairs){
   const r=el("div",null,"med-compare-row");
   const title=el("strong",med.date.slice(5)+" "+med.time+" 服药 · "+med.dose);
   const grid=el("div",null,"med-compare-grid");for(const [name,x] of [["服药前最近",before],["服药后最近",after]]){const cell=el("div");cell.append(el("small",name),el("div",label(x,med)));grid.append(cell);}
   r.append(title,grid);if(delta!==null)r.append(el("small","两次测量之间：高压 "+change(delta)+"，低压 "+change(+after.dia-+before.dia)+" mmHg（时间间隔不同）","hint"));list.append(r);
  }
 }
 select.disabled=!meds.length;select.onchange=draw;draw();section.hidden=false;
}
