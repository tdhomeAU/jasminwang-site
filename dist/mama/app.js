import { habitSlots, morningTime, setupMorningMeditation } from "./morning.js";
const $=id=>document.getElementById(id);
const el={private:$("privateArea"),recordsLogin:$("recordsLogin"),status:$("status"),start:$("start"),stop:$("stop"),role:$("roleText"),pending:$("pendingSection"),pendingText:$("pendingText"),conversation:$("conversation"),records:$("records"),audio:$("remoteAudio"),manual:$("manualPanel"),consent:$("consent"),memoryItems:$("memoryItems"),memoryForm:$("memoryForm"),memoryText:$("memoryText"),memoryKind:$("memoryKind"),memoryPreview:$("memoryPreview"),memorySave:$("memorySave"),memoryCancel:$("memoryCancel"),chatArchiveItems:$("chatArchiveItems")};
let role=null,active=null,pending=null,memoryDraft=null,saving=false,audioContext=null;
const tz=new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false});
const localClock=new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const calendarDate=new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",month:"long",day:"numeric",weekday:"long"});
const englishDate=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Shanghai",month:"long",day:"numeric",weekday:"long"});
const greetedDayKey="mama_voice_greeted_day";
let greetedDay="";
try{greetedDay=localStorage.getItem(greetedDayKey)||"";}catch{}

function greetingFor(now=new Date()){
 const {day,hour}=morningTime(now);
 const salutation=hour<5?"你好":hour<12?"早上好":hour<18?"下午好":"晚上好";
 return {day,salutation,date:calendarDate.format(now)};
}
function renderDailyWelcome(){
 const now=new Date(),{salutation,day}=greetingFor(now);
 const part=Object.fromEntries(calendarDate.formatToParts(now).map(({type,value})=>[type,value]));
 $("dailyWelcome").textContent=salutation+"，郑妈妈。";
 $("todayWeekday").textContent=part.weekday;
 $("todayChinese").textContent=part.month+"月"+part.day+"日";
 $("todayEnglish").textContent=englishDate.format(now);
 $("todayDate").dateTime=day;
}
function status(text,bad=false){el.status.textContent=text;el.status.className=bad?"error":"success";}
async function api(path,method="GET",body){
 const options={method,credentials:"same-origin",headers:{}};
 if(body!==undefined){options.headers["Content-Type"]="application/json";options.body=JSON.stringify(body);}
 const response=await fetch("/api/mama/"+path,options);
 const data=await response.json().catch(()=>({error:"服务器没有返回可用内容"}));
 if(!response.ok)throw new Error(data.error||"暂时连接失败");
 return data;
}
async function init(){
 try{el.consent.checked=localStorage.getItem("mama_voice_consent_v2")==="yes";}catch{}
 try{const session=await api("auth");
  if(session.ready&&session.familyLoginReady===false)$("loginMessage").textContent="家庭资料库的口令还没配置好，冥想和喝水可以先用。";
  if(session.authenticated&&session.role==="member")await showPrivate(session.role);
  else if(session.authenticated&&session.role==="guest"){role="guest";el.consent.checked=true;}
  else if(!session.ready)status("语音服务还没有配置好，请稍后联系家人。",true);
 }catch{status("还不能连接到家庭服务，请稍后再试。",true);}
}
async function showPrivate(userRole){
 role=userRole;el.private.hidden=false;el.recordsLogin.hidden=true;
 $("dailyLoginHint").hidden=true;
 $("dailyControls").hidden=false;
 $("recordMedication").hidden=false;
 $("openDailyLogin").textContent="查看家庭资料库";
 $("openDailyLogin").href="#privateArea";
 el.role.textContent="家庭共享空间";
 await Promise.all([refresh(),refreshMemory(),refreshArchive(),refreshAndSyncDaily()]);
}
$("loginForm").addEventListener("submit",async event=>{
 event.preventDefault();
 $("loginMessage").textContent="正在验证…";
 try{const res=await api("auth","POST",{password:$("password").value});$("password").value="";await showPrivate(res.role);}
 catch(error){$("loginMessage").textContent=error.message;}
});
$("logout").addEventListener("click",async()=>{
 stopVoice();
 await api("auth","POST",{action:"logout"}).catch(()=>{});
 location.reload();
});
$("refresh").addEventListener("click",refresh);
$("refreshArchive")?.addEventListener("click",refreshArchive);
async function refreshArchive(){
 if(!el.chatArchiveItems)return;
 try{
  const data=await api("archive");el.chatArchiveItems.replaceChildren();
  $("chatMemoryStatus").textContent="家庭资料库已连接。聊天文字会保存，下次聊天可以接着聊。";
  if(!data.items?.length){el.chatArchiveItems.textContent="还没有聊天归档。登录后妈妈说的话会自动存到这里。";return;}
  data.items.forEach(item=>{
   const card=document.createElement("article");card.className="record";
   const stamp=document.createElement("small");stamp.textContent=tz.format(new Date(item.created_at))+"（北京时间） · 妈妈口述（语音识别文字）";
   const content=document.createElement("div");content.textContent=item.content;
   const remove=document.createElement("button");remove.type="button";remove.className="secondary";remove.textContent="删除这句话";
   remove.addEventListener("click",async()=>{if(!confirm("从家庭资料库删除这句话吗？"))return;try{await api("archive","DELETE",{id:item.id});await refreshArchive();}catch(error){status("删除失败："+error.message,true);}});
   card.append(stamp,content,remove);el.chatArchiveItems.append(card);
  });
 }catch(error){
  $("chatMemoryStatus").textContent="暂时打不开聊天记录，稍后可以在家庭资料库刷新。";
  el.chatArchiveItems.textContent=error.message;
 }
}
const memoryLabels={preference:"聊天偏好",life_story:"生活经历",family_context:"家庭信息"};
async function refreshMemory(){
 if(!el.memoryItems)return;
 try{
  const data=await api("memory");el.memoryItems.replaceChildren();
  if(!data.items?.length){el.memoryItems.textContent="还没有已确认的陪伴档案。";return;}
  data.items.forEach(item=>{
   const card=document.createElement("article");card.className="record";
   const label=document.createElement("strong");label.textContent=memoryLabels[item.kind]||"家庭档案";
   const content=document.createElement("div");content.textContent=item.content;
   const remove=document.createElement("button");remove.type="button";remove.className="secondary";remove.textContent="删除这条";remove.setAttribute("aria-label","删除这条已确认档案");
   remove.addEventListener("click",async()=>{if(!confirm("删除这条家庭确认的档案吗？"))return;try{await api("memory","DELETE",{id:item.id});await refreshMemory();status("已删除这条档案。");}catch(error){status("删除失败："+error.message,true);}});
   card.append(label,content,remove);el.memoryItems.append(card);
  });
 }catch(error){el.memoryItems.textContent=error.message;}
}
function cancelMemoryDraft(){memoryDraft=null;el.memoryPreview.hidden=true;el.memoryCancel.hidden=true;el.memorySave.textContent="检查并确认保存";}
el.memoryForm?.addEventListener("submit",async event=>{
 event.preventDefault();
 if(!memoryDraft){
  const content=el.memoryText.value.trim();if(!content)return;
  memoryDraft={kind:el.memoryKind.value,content};
  el.memoryPreview.textContent="请核对这条内容：［"+(memoryLabels[memoryDraft.kind]||"家庭档案")+"］"+content+"。确认后它会保存在家庭档案中，并在家庭成员发起语音聊天时提供给 AI。";
  el.memoryPreview.hidden=false;el.memoryCancel.hidden=false;el.memorySave.textContent="确认并保存这条档案";return;
 }
 el.memorySave.disabled=true;
 try{await api("memory","POST",{...memoryDraft,confirmed:true});el.memoryText.value="";cancelMemoryDraft();await refreshMemory();status("已保存这条家庭确认的档案。");}
 catch(error){status("档案没有保存："+error.message,true);}
 finally{el.memorySave.disabled=false;}
});
el.memoryCancel?.addEventListener("click",cancelMemoryDraft);
function titleFor(record){
 const c=record.content||{};
 if(record.kind==="vitals")return `血压 ${c.systolic}/${c.diastolic} mmHg${c.pulse?"，心率 "+c.pulse+" 次/分":""}`;
 if(record.kind==="medication_taken")return "本人报告：已服药";
 if(record.kind==="medication_missed")return "本人报告：尚未服药／漏服";
 if(record.kind==="medication_draft")return "用药清单草稿 · 未经医生核对";
 if(record.kind==="glucose")return `血糖 ${c.value} mmol/L`;
 if(record.kind==="lipids")return "血脂化验情况";
 if(record.kind==="daily_note")return "当天情况 · 自述";
 if(record.kind==="water")return "本人报告：今天喝过水";
 if(record.kind==="meditation")return "冥想打卡";
 return "今天的感受";
}

const dailyStatus=$("dailyStatus"), dailyNoteForm=$("dailyNoteForm"), dailyNoteText=$("dailyNoteText");
const waterButton=$("recordWater"), meditationRetry=$("retryMeditationCheckIn"), dailyMeditation=$("dailyMeditation");
let dailyReadVersion=0, dailyFetchedWindow="", waterSaving=false, meditationSyncing=false, dailyNoteSaving=false;
const periods=Object.keys(habitSlots);
const windowKey=({day,slot})=>day+"-"+slot;
const waterStorageKey="mama_water_checkins_v1_";
const localWater={};
let todayHabits={day:"",water:{},meditation:{}};
function waterTime(day,slot){
 if(localWater[slot]?.day===day)return localWater[slot].timestamp;
 try{
  const timestamp=Number(localStorage.getItem(waterStorageKey+slot));
  if(timestamp>0&&morningTime(new Date(timestamp)).day===day)return timestamp;
 }catch{}
 return 0;
}
function drawDailyTasks(time=morningTime()){
 const {day,slot}=time;
 const water=period=>Boolean((todayHabits.day===day&&todayHabits.water[period])||waterTime(day,period));
 const heard=period=>Boolean((todayHabits.day===day&&todayHabits.meditation[period])||meditation.hasCheckIn(day,period));
 $("dailyWater").textContent=periods.map(period=>habitSlots[period]+(water(period)?"已记录":"待记录")).join(" · ");
 dailyMeditation.textContent=periods.map(period=>habitSlots[period]+(heard(period)?"已打卡":"待打卡")).join(" · ");
 waterButton.textContent=!slot?"记下喝过水":water(slot)?"✓ "+habitSlots[slot]+"已记录":"记下"+habitSlots[slot]+"喝过水";
 waterButton.disabled=waterSaving||!slot||water(slot);
 const note=$("dailyWaterStatus");
 if(!slot&&note.textContent==="")note.textContent="记录时间是北京时间早上 5 点到中午 12 点前、晚上 6 点到午夜前。";
 if(slot&&note.textContent.startsWith("记录时间是"))note.textContent="";
}

async function refreshDaily(){
 const version=++dailyReadVersion;
 const time=morningTime(), {day,slot}=time;
 dailyFetchedWindow=windowKey(time);
 drawDailyTasks(time);
 try{
  const {latest,habits}=await api("records?view=today");
  if(version!==dailyReadVersion)return null;
  todayHabits={day,...habits};
  meditation.setCloudCheckIns(day,habits.meditation);
  drawDailyTasks();
  meditationRetry.hidden=periods.every(period=>habits.meditation[period]||!meditation.hasCheckIn(day,period));
  $("dailyMedication").textContent=latest.medication_taken?
   "最近一次服药自述记于 "+localClock.format(new Date(latest.medication_taken))+"。":
   "今天还没有服药自述。每次可单独记录。";
  $("writeDailyNote").textContent=latest.daily_note?"再记一条今天的情况":"记一下今天的情况";
  return habits;
 }catch{
  if(version===dailyReadVersion){
   dailyStatus.textContent="暂时读不到家庭资料库，本机打卡仍可使用。";
  }
  return null;
 }
}
async function syncMeditation(day,slot){
 if(role!=="member"||meditationSyncing||day!==morningTime().day||!meditation.hasCheckIn(day,slot))return;
 meditationSyncing=true;
 meditationRetry.disabled=true;
 try{
  await api("records","POST",{kind:"meditation",confirmed:true,day,slot});
  await Promise.all([refreshDaily(),refresh()]);
 }catch{
  dailyStatus.textContent=habitSlots[slot]+"的冥想已打卡，等网络恢复后可以同步。";
  meditationRetry.hidden=false;
 }finally{
  meditationSyncing=false;
  meditationRetry.disabled=false;
 }
}
async function refreshAndSyncDaily(){
 if(role!=="member")return;
 const day=morningTime().day;
 const habits=await refreshDaily();
 if(!habits)return;
 for(const slot of periods){
  if(!habits.meditation[slot]&&meditation.hasCheckIn(day,slot))await syncMeditation(day,slot);
  if(!habits.water[slot]&&waterTime(day,slot))await syncWater(day,slot);
 }
}
function jumpTo(target){
 target.scrollIntoView({block:"start"});
}
for(const link of document.querySelectorAll("[data-jump]")){
 link.addEventListener("click",event=>{
  event.preventDefault();
  jumpTo($(link.hash.slice(1)));
 });
}
$("openDailyLogin").addEventListener("click",event=>{
 event.preventDefault();
 if(role==="member"){jumpTo(el.private);return;}
 el.recordsLogin.open=true;
 jumpTo(el.recordsLogin);
 $("password").focus({preventScroll:true});
});
meditationRetry.addEventListener("click",refreshAndSyncDaily);
async function syncWater(day,slot){
 const recordedAt=waterTime(day,slot);
 if(role!=="member"||waterSaving||!recordedAt||day!==morningTime().day)return;
 waterSaving=true;
 waterButton.disabled=true;
 try{
  await api("records","POST",{kind:"water",confirmed:true,day,slot,recordedAt});
  $("dailyWaterStatus").textContent=habitSlots[slot]+"喝水记录已同步。";
 }catch{
  $("dailyWaterStatus").textContent="先记在这部手机上，稍后会尝试同步。";
 }
 finally{waterSaving=false;}
 await Promise.all([refreshDaily(),refresh()]);
}
waterButton.addEventListener("click",()=>{
 const {day,slot}=morningTime();
 if(!slot||waterSaving||waterTime(day,slot)||(todayHabits.day===day&&todayHabits.water[slot]))return;
 const timestamp=Date.now();
 localWater[slot]={day,timestamp};
 const note=$("dailyWaterStatus");
 try{
  localStorage.setItem(waterStorageKey+slot,String(timestamp));
  note.textContent="已在这部手机记下"+habitSlots[slot]+"的喝水打卡。";
 }catch{
  note.textContent="这次喝水已打卡。浏览器未能保存，刷新后可能不显示。";
 }
 drawDailyTasks();
 syncWater(day,slot);
});
$("recordMedication").addEventListener("click",()=>{
 if(role!=="member")return;
 if(pending){el.pending.scrollIntoView({block:"nearest"});return;}
 showPending({kind:"medication_taken",text:"本人报告已服用这一次的药。"},"请确认自己刚才确实服过这次的药，再保存。");
});
function showDailyNote(lines=[],moveToForm=true){
 if(role!=="member")return;
 if(!dailyNoteText.value.trim()&&lines.length){
  dailyNoteText.value=lines.join("\n").slice(0,1000);
  $("dailyNoteSource").textContent="这是这次聊天里听到的几句话。请检查识别文字，留下想记的内容再保存。";
 }
 dailyNoteForm.hidden=false;
 if(moveToForm){dailyNoteForm.scrollIntoView({block:"nearest"});}
}
$("writeDailyNote").addEventListener("click",()=>showDailyNote());
$("discardDailyNote").addEventListener("click",()=>{dailyNoteForm.hidden=true;});
dailyNoteForm.addEventListener("submit",async event=>{
 event.preventDefault();
 const text=dailyNoteText.value.trim();
 if(role!=="member"||dailyNoteSaving||!text)return;
 dailyNoteSaving=true;
 $("saveDailyNote").disabled=true;
 try{
  await api("records","POST",{kind:"daily_note",text,confirmed:true});
  dailyNoteText.value="";
  dailyNoteForm.hidden=true;
  $("dailyNoteSource").textContent="请先核对内容，再保存到家庭资料库。";
  dailyStatus.textContent="今天的情况已保存。";
  await Promise.all([refresh(),refreshDaily()]);
 }catch(error){dailyStatus.textContent="今天的情况没有存好。"+error.message;}
 finally{
  dailyNoteSaving=false;
  $("saveDailyNote").disabled=false;
 }
});

async function refresh(){
 try{
  const data=await api("records");el.records.replaceChildren();
  if(!data.records?.length){el.records.textContent="还没有记录。";return;}
  data.records.forEach(r=>{
   const item=document.createElement("article");item.className="record";
   const heading=document.createElement("strong");heading.textContent=titleFor(r);
   const small=document.createElement("small");small.textContent=tz.format(new Date(r.created_at))+"（北京时间） · 自述，已确认录入";
   const detail=document.createElement("div");detail.textContent=r.content?.text||"";
   if(r.kind==="daily_note")detail.style.whiteSpace="pre-wrap";
   item.append(heading,small,detail);el.records.append(item);
  });
 }catch(error){el.records.textContent=error.message;}
}
function showPending(next,help="这是根据语音识别的草稿，可能有错。请核对后再确认，也可以说“确认记录”或“取消记录”。"){
 pending=next;el.pending.hidden=false;
 const titles={vitals:`血压：${next.systolic}/${next.diastolic} mmHg${next.pulse?"；心率："+next.pulse:""}`,
 glucose:`血糖：${next.value} mmol/L`,medication_taken:"本人报告已服药",medication_missed:"本人报告漏服或未服药",
 medication_draft:"用药清单草稿（需医生核对）",feeling:"今天的感受",lipids:"血脂检查相关记录"};
 el.pendingText.textContent=(titles[next.kind]||"健康记录")+"\n"+next.text;
 $("pendingHelp").textContent=help;
 el.pending.scrollIntoView({behavior:"smooth",block:"nearest"});
}
async function savePending(){
 if(!pending||saving)return;
 saving=true;$("confirm").disabled=true;
 try{
  await api("records","POST",pending);pending=null;el.pending.hidden=true;
  status("已确认并保存到健康日记。");
  dailyStatus.textContent="已确认并保存到健康日记。";
  await Promise.all([refresh(),refreshDaily()]);
 }
 catch(error){status("没有保存成功："+error.message,true);$("pendingHelp").textContent="没有保存成功。"+error.message;}
 finally{saving=false;$("confirm").disabled=false;}
}
$("confirm").addEventListener("click",savePending);
$("discard").addEventListener("click",()=>{pending=null;el.pending.hidden=true;status("这条记录已取消，不会保存。");});
$("manualForm").addEventListener("submit",event=>{
 event.preventDefault();const text=$("manualText").value.trim();if(!text)return;
 showPending({kind:$("kind").value,text},"请检查你刚填写的内容，再确认保存。");
 $("manualText").value="";
});
function proposalFromSpeech(heard){
 const text=String(heard||"").trim().slice(0,800);
 if(!text)return null;
 // Only measurable blood-pressure formats are converted to structured values.
 // Unclear numbers are not guessed; all candidate records need confirmation.
 let m=text.match(/血压(?:是|为|有|测了|测到|：|:|\s)*([1-3]?\d{2})\s*(?:[\/、，,比和]|到|\s+低压\s*|\s+)(\d{2,3})/);
 if(!m)m=text.match(/高压(?:是|：|:|\s)*([1-3]?\d{2}).{0,12}?低压(?:是|：|:|\s)*(\d{2,3})/);
 if(m){
  const systolic=Number(m[1]),diastolic=Number(m[2]);
  if(systolic>=30&&systolic<=350&&diastolic>=20&&diastolic<=250){
   const pulse=text.match(/(?:心率|心跳|脉搏)(?:是|：|:|\s)*(\d{2,3})/);
   return {kind:"vitals",systolic,diastolic,pulse:pulse?Number(pulse[1]):undefined,text};
  }
 }
 if(/血糖/.test(text)){
  const reading=text.match(/血糖(?:是|为|有|：|:|\s)*(\d{1,2}(?:\.\d{1,2})?)\s*(?:毫摩尔|mmol)/i);
  if(reading)return {kind:"glucose",value:Number(reading[1]),text};
  return {kind:"feeling",text:"血糖测量（单位待核对）："+text};
 }
 if(/药|服药|吃药/.test(text)){
  if(/(?:没吃|没有吃|未吃|忘记吃|漏服|没服|未服)/.test(text))return {kind:"medication_missed",text};
  if(/(?:吃的药|药的名字|药名|药单|用药清单|每天吃.*(?:片|粒|毫克|mg)|医生开.*药)/.test(text))return {kind:"medication_draft",text};
  if(/(?:吃过药|药吃了|药吃过|已经吃|刚吃了|服了药|按时服药|已经服药|服用过)/.test(text))return {kind:"medication_taken",text};
 }
 if(/血脂|胆固醇|甘油三酯/.test(text))return {kind:"lipids",text};
 if(/(?:今天|昨晚|昨天|现在).{0,15}(?:感觉|心情|睡|走路|精神|腿|手|累|舒服|疼)/.test(text))return {kind:"feeling",text};
 return null;
}
function addTranscript(speaker,text){
 const div=document.createElement("div");div.style.padding="6px 0";
 div.textContent=(speaker==="user"?"你：":"小棉袄：")+text;
 if(el.conversation.dataset.empty==="true"){el.conversation.replaceChildren();el.conversation.dataset.empty="false";}
 el.conversation.prepend(div);
 while(el.conversation.children.length>8)el.conversation.lastChild.remove();
}
function handleSpeech(text){
 addTranscript("user",text);
 if(role!=="member")return;
 if(/^(?:好|嗯|好的)?(?:确认记录|确认保存|可以保存|保存吧|就这样保存)/.test(text)&&pending){savePending();return;}
 if(/^(?:取消记录|不要保存|不保存)/.test(text)&&pending){pending=null;el.pending.hidden=true;status("已取消待保存内容。");return;}
 if(active&&/睡|胃口|吃饭|喝水|嗓|吞咽|心情|精神|康复|练习|走路|排便|大便|肚子|头晕|疲倦|今天.*(?:左手|右手|腿|脚)/.test(text)){
  active.dailyLines.push(text.trim().slice(0,165));
  if(active.dailyLines.length>6)active.dailyLines.shift();
 }
 // Save only recognized words in a family-member session, never raw audio.
 api("archive","POST",{text}).then(()=>refreshArchive()).catch(error=>{
  console.warn("Mama speech archive unavailable",error.message);
  $("chatMemoryStatus").textContent="刚才这句话没有存好。";
  status("刚才这句话没有存进资料库，请稍后刷新再检查。",true);
 });
 // A pending health record pauses new proposals, while ordinary conversation continues.
 if(pending)return;
 const candidate=proposalFromSpeech(text);
 if(candidate)showPending(candidate);
}
const INSTRUCTIONS="你叫小棉袄，是郑妈妈亲切、熟悉的中文聊天伙伴，像家人一样温暖自然，不像客服。用普通话，直接回应她刚说的内容。平时简短自然，郑妈妈想听个故事、问细节或想多聊一会儿时，请把话说完整。不要反复说‘我听得到’‘我一直在’等空话，不要把谈话变成问卷。可以聊家常、心情、睡眠、散步和生活。妈妈说得慢时耐心听完；她插话就停下倾听。只把提供给你的已确认家庭档案当作事实，不要编造家庭情况；没有相关信息时自然地一次问一个问题。你是陪伴和自我记录工具，不是医生；不诊断、不把异常结果说成安全、不提供药物剂量、不建议停药或补服，所有药物以医生医嘱为准。不能说数据已保存；如果识别到血压、心率等记录，提醒她检查草稿并明确确认后才能保存。出现新发一侧无力、言语困难、胸痛、呼吸困难等急症迹象，建议立即拨打中国120。";

function archiveContext(items, today){
 const latest=items.slice(0,6);
 const earlier=items.filter(item=>item.created_at&&morningTime(new Date(item.created_at)).day!==today).slice(0,2);
 const selected=[...new Map([...latest,...earlier].map(item=>[item.id,item])).values()];
 return selected.map(item=>"［妈妈口述，"+tz.format(new Date(item.created_at))+"］"+item.content.slice(0,120)).join("；").slice(0,1200);
}
function stopVoice(message="聊天结束了，明天再来聊也可以。",bad=false){
 const ctx=active;if(!ctx)return;active=null;
 clearTimeout(ctx.handshakeTimer);clearTimeout(ctx.disconnectTimer);ctx.controller.abort();
 ctx.stream?.getTracks().forEach(t=>t.stop());
 ctx.channels.forEach(c=>{try{c.close();}catch{}});
 ctx.peer.close();el.audio.srcObject=null;el.audio.pause();
 audioContext?.suspend().catch(()=>{});
 el.start.disabled=false;el.start.setAttribute("aria-busy","false");el.stop.disabled=true;
 status(message,bad);
 meditation.setChatBusy(false);
}
async function startVoice(){
 if(active)return;
 if(!el.consent.checked){status("请先勾选上方的知情说明，再开始语音。",true);el.consent.focus();return;}
 // Unlock the phone's audio output during the same tap that starts the call.
 let audioUnlock=null;
 try{
  const AudioContextClass=window.AudioContext||window.webkitAudioContext;
  if(AudioContextClass){
   if(!audioContext){audioContext=new AudioContextClass();audioContext.createMediaElementSource(el.audio).connect(audioContext.destination);}
   audioUnlock=audioContext.resume();
  }
 }catch(error){console.info("Web Audio output unlock unavailable",error?.name);}
 if(!role){
  try{const session=await api("auth","POST",{action:"guest",consent:true});role=session.role;try{localStorage.setItem("mama_voice_consent_v2","yes");}catch{}}
  catch(error){status("暂时不能开始聊天："+error.message,true);return;}
 }
 try{localStorage.setItem("mama_voice_consent_v2","yes");}catch{}
 if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection){status("当前浏览器不支持实时语音，请用最新版手机浏览器。",true);return;}
 el.start.disabled=true;el.stop.disabled=false;el.start.setAttribute("aria-busy","true");status("正在申请麦克风并连接语音…");
  const ctx={peer:new RTCPeerConnection({iceServers:[]}),channels:new Set(),controller:new AbortController(),ready:false,updated:false,created:false,stream:null,channel:null,timeout:null,audioUnlock,dailyLines:[]};
 active=ctx;const pc=ctx.peer;
 function sendEvent(evt){
  if(ctx.channel?.readyState!=="open")return "";
  const eventId="event_"+crypto.randomUUID();
  ctx.channel.send(JSON.stringify({event_id:eventId,...evt}));
  return eventId;
 }
 async function handleEvent(evt,channel){
  if(active!==ctx)return;
  if(evt.type==="session.created"){ctx.created=true;ctx.channel=channel;tryInitialize();}
  if(evt.type==="session.updated"&&!ctx.ready){
   ctx.ready=true;
   if(ctx.greeting&&greetedDay!==ctx.greeting.day){
    ctx.greeting.eventId=sendEvent({
     type:"response.create",
     response:{
      modalities:["text","audio"],
      instructions:"你是郑妈妈的小棉袄。请用亲切的普通话说「郑妈妈，"+ctx.greeting.salutation+"。今天是"+ctx.greeting.date+"。」然后问一句她今天感觉怎么样，等她回答。"
     }
    });
   }
   const track=ctx.stream?.getAudioTracks()[0];
   if(track)await ctx.sender.replaceTrack(track);
   if(active!==ctx)return;
   clearTimeout(ctx.handshakeTimer);ctx.handshakeTimer=null;
    status("已经接通啦，直接说话就可以。说完停一停，我会用语音回答。");
  }
  if(evt.type==="response.created"&&ctx.greeting&&!ctx.greeting.responseId){
   ctx.greeting.responseId=evt.response?.id;
  }
  if(evt.type==="response.done"&&ctx.greeting?.responseId&&evt.response?.id===ctx.greeting.responseId){
   if(evt.response.status==="completed"){
    greetedDay=ctx.greeting.day;
    try{localStorage.setItem(greetedDayKey,greetedDay);}catch{}
   }
   ctx.greeting=null;
  }
  if(evt.type==="conversation.item.input_audio_transcription.completed"&&evt.transcript)handleSpeech(evt.transcript);
   if(evt.type==="response.audio_transcript.done"&&evt.transcript){addTranscript("ai",evt.transcript);if(active===ctx&&ctx.audioTrack)status("小棉袄正在用语音回答…");}
   if(evt.type==="response.audio.done"&&active===ctx){
    if(!ctx.audioTrack)status("收到语音回复，但手机没有接到播放声音。请点下方播放器的播放键，或检查媒体音量。",true);
    else if(el.audio.paused||audioContext?.state==="suspended")status("小棉袄的语音回复准备好了，请点下方播放器播放。",true);
    else status("小棉袄刚才用语音回答了。你可以接着说。");
   }
  if(evt.type==="error"){
   const code=String(evt.error?.code||evt.error?.type||"连接错误").slice(0,100);
   const detail=String(evt.error?.message||"").replace(/Bearer\s+\S+/gi,"Bearer [已隐藏]").replace(/sk-[A-Za-z0-9_-]+/g,"[已隐藏]").slice(0,180);
   const quota=/quota|allocation|free.?tier|billing|insufficient|overdue/i.test(code+" "+detail);
   const emptyGreeting=/cannot create response without input, history, or instructions/i.test(detail);
   const rejectedGreeting=/invalid|unsupported/i.test(code)&&
    (evt.error?.event_id===ctx.greeting?.eventId||/^response(?:\.|$)/.test(evt.error?.param||""));
   if(ctx.ready&&ctx.greeting?.eventId&&!quota&&(emptyGreeting||rejectedGreeting)){
    // A proactive greeting is optional. Keep the microphone and VAD active for a normal first turn.
    ctx.greeting.eventId="";
    ctx.greeting.responseId=null;
    status("已经接通啦。先跟小棉袄说声你好吧。");
    return;
   }
   console.warn("Mama realtime provider error",{code,detail,param:String(evt.error?.param||"").slice(0,80)});
   const message=quota?"百炼报告了额度或用量问题，请家人到百炼控制台核对。":"语音服务暂时无法回应（"+code+(detail?"："+detail:"")+"）。请重新开始；如反复出现，请把这条提示告诉家人。";
   stopVoice(message,true);
  }
 }
 function bindChannel(channel){
  ctx.channels.add(channel);
  channel.onopen=()=>{if(active===ctx)tryInitialize();};
  channel.onmessage=message=>{let evt;try{evt=JSON.parse(message.data);}catch{return;}handleEvent(evt,channel).catch(()=>stopVoice("语音连接有问题，请重新试一次。"));};
 }
 async function tryInitialize(){
  if(active!==ctx||ctx.updated||!ctx.created||pc.connectionState!=="connected"||ctx.channel?.readyState!=="open")return;
  ctx.updated=true;
  const greeting=greetingFor();
  if(greetedDay!==greeting.day)ctx.greeting=greeting;
  let memory="";
  if(role==="member"){
   const [recordsResult,profileResult,archiveResult]=await Promise.all([api("records").catch(()=>({records:[]})),api("memory").catch(()=>({items:[]})),api("archive").catch(()=>({items:[]}))]);
   const records=(recordsResult.records||[]).filter(r=>["vitals","feeling","daily_note","medication_taken","medication_missed"].includes(r.kind))
    .slice(0,5).map(r=>"（"+tz.format(new Date(r.created_at))+"）"+(r.content?.text||"")).join("；").slice(0,700);
   const profile=(profileResult.items||[]).slice(0,8).map(i=>"［"+(memoryLabels[i.kind]||"家庭档案")+"］"+i.content).join("；").slice(0,1000);
   const archive=archiveContext(archiveResult.items||[],greeting.day);
   memory=[records&&"已确认健康日记（本人自述，不是医生诊断）："+records,profile&&"家人已确认的郑妈妈档案："+profile,archive&&"最近聊天中的妈妈原话（语音识别可能有误，只作理解上下文，不作为已核实医疗事实）："+archive].filter(Boolean).join("。 ");
  }
  if(active!==ctx)return;
  const dateInstruction=" 北京时间今天是"+greeting.date+"。";
  const firstReply=ctx.greeting?" 在第一次语音回应中，先自然地问候并报一次北京时间的日期，然后接她的话。如果这轮还没有听到她说话，可以问她今天感觉怎么样。后续回应不用重复报日期。":"";
  sendEvent({type:"session.update",session:{modalities:["text","audio"],audio:{output:{voice:"Tina"}},
   instructions:INSTRUCTIONS+" 聊到恢复情况时，可以自然问一句睡眠、胃口、排便、心情，或她今天做过的医生安排的康复练习。由她选想说的事。饮水、用药和训练按她的实际医嘱，不自行给出饮水目标、练习处方或服药时间。"+dateInstruction+firstReply+(memory?" 下列资料仅供追问和陪伴："+memory:""),
   input_audio_transcription:{model:"qwen3-asr-flash-realtime"},
   turn_detection:{type:"server_vad",silence_duration_ms:1600}}});
 }
 pc.ondatachannel=event=>bindChannel(event.channel);
 bindChannel(pc.createDataChannel("oai-events"));
 pc.ontrack=event=>{
  if(active!==ctx||event.track.kind!=="audio")return;
   ctx.audioTrack=event.track;
  const stream=new MediaStream([event.track]);el.audio.srcObject=stream;
   Promise.resolve(ctx.audioUnlock).then(()=>el.audio.play()).catch(()=>{
    if(active===ctx)status("手机暂时没有自动播放语音。请点下方播放器的播放键听回复。",true);
   });
 };
 pc.onconnectionstatechange=()=>{
  if(active!==ctx)return;
  if(pc.connectionState==="connected"){
   if(ctx.disconnectTimer){
    clearTimeout(ctx.disconnectTimer);
    ctx.disconnectTimer=null;
    if(ctx.ready)status("连接恢复了，可以接着聊。");
   }
   tryInitialize();
  }
  if(pc.connectionState==="failed")stopVoice("网络连接失败了。请检查网络后，再点“开始聊天”重试。",true);
  if(pc.connectionState==="disconnected"&&!ctx.disconnectTimer){
   status("网络暂时不稳，等一下，正在尝试恢复…");
   ctx.disconnectTimer=setTimeout(()=>{
    if(active===ctx&&pc.connectionState!=="connected")stopVoice("网络还没有恢复。请检查网络，再点“开始聊天”。",true);
   },10000);
  }
 };
 try{
  ctx.sender=pc.addTransceiver("audio",{direction:"sendrecv"}).sender;
  ctx.stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});
  if(active!==ctx){ctx.stream.getTracks().forEach(t=>t.stop());return;}
  const offer=await pc.createOffer();await pc.setLocalDescription(offer);
  if(pc.iceGatheringState!=="complete")await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{cleanup();reject(new Error("网络握手超时"));},15000);
   const cleanup=()=>{clearTimeout(timer);pc.removeEventListener("icegatheringstatechange",check);};
   const check=()=>{if(pc.iceGatheringState==="complete"){cleanup();resolve();}};
   pc.addEventListener("icegatheringstatechange",check);check();
  });
  const response=await fetch("/api/mama/sdp",{method:"POST",body:pc.localDescription.sdp,
   headers:{"Content-Type":"application/sdp"},credentials:"same-origin",signal:ctx.controller.signal});
  if(!response.ok){const detail=await response.json().catch(()=>({error:"接口不可用"}));throw new Error(detail.error||"语音连接失败");}
  const sdp=(await response.text()).trim().replace(/\r?\n/g,"\r\n")+"\r\n";
  await pc.setRemoteDescription({type:"answer",sdp});
  const handshakeTimer=setTimeout(()=>{if(active===ctx&&!ctx.ready)stopVoice("连接等待太久了。请检查网络和麦克风权限，再点“开始聊天”重试。",true);},30000);
  ctx.handshakeTimer=handshakeTimer;
 }catch(error){
  if(active===ctx){
   let message="连接没有成功。请检查网络和麦克风权限，再点“开始聊天”重试。";
   if(error?.name==="NotAllowedError"||error?.name==="SecurityError")message="还没有麦克风权限。请在浏览器设置中允许本网站使用麦克风，再重新开始。";
   else if(error?.name==="NotFoundError")message="没有找到可用的麦克风，请检查手机麦克风后重试。";
   else if(error?.message)message="连接没有成功："+error.message+"。请检查网络后重新开始。";
   stopVoice(message,true);
  }
 }
}
const meditation = setupMorningMeditation({onCheckIn(day,slot){
 drawDailyTasks();
 syncMeditation(day,slot);
}});
renderDailyWelcome();
drawDailyTasks();
function refreshHome(){
 renderDailyWelcome();
 drawDailyTasks();
 refreshAndSyncDaily();
}
window.addEventListener("pageshow",refreshHome);
window.addEventListener("focus",refreshHome);
window.addEventListener("storage",event=>{
 if(!event.key||/^mama_(?:water_checkins|morning_checked_in)/.test(event.key))drawDailyTasks();
});
window.setInterval(()=>{
 renderDailyWelcome();
 drawDailyTasks();
 if(dailyFetchedWindow!==windowKey(morningTime()))refreshAndSyncDaily();
},60000);
let startingVoice=false;
el.start.addEventListener("click",async () => {
 if(startingVoice||active)return;
 startingVoice=true;
 el.start.disabled=true;
 meditation.setChatBusy(true);
 try { await startVoice(); }
 finally{
  startingVoice=false;
  if(!active)el.start.disabled=false;
  meditation.setChatBusy(Boolean(active));
 }
});
el.stop.addEventListener("click",()=>{
 const lines=active?.dailyLines||[];
 stopVoice();
 if(lines.length)showDailyNote(lines,!pending);
});
window.addEventListener("pagehide",()=>stopVoice("已结束。"));
init();
