import { morningTime, setupMorningMeditation } from "./morning.js?v=20261220-zheng-meditation";
import { setupDashboard } from "./dashboard.js?v=20261201-trends";
const $=id=>document.getElementById(id);
const el={private:$("privateArea"),status:$("status"),start:$("start"),stop:$("stop"),pending:$("pendingSection"),pendingText:$("pendingText"),conversation:$("conversation"),records:$("records"),audio:$("remoteAudio"),chatArchiveItems:$("chatArchiveItems")};
let role=null,active=null,pending=null,saving=false,audioContext=null;
let recentRecords=[],recentArchive=[];
const tz=new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false});
const calendarDate=new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",month:"long",day:"numeric",weekday:"long"});
const englishDate=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Shanghai",month:"long",day:"numeric",weekday:"long"});
let homeCareReady=false, voiceCareHandoff=null, homeCareJump="";
let publicHome=true;
let careVoiceMode=new URLSearchParams(location.search).has("careVoice");
const textTurns=[];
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
async function api(path,method="GET",body,signal){
 const options={method,credentials:"same-origin",headers:{}};
 if(body!==undefined){options.headers["Content-Type"]="application/json";options.body=JSON.stringify(body);}
 const timeout=["auth","chat-text"].includes(path)?new AbortController():null;
 const timer=timeout?setTimeout(()=>timeout.abort(),path==="chat-text"?17000:10000):null;
 const cancel=()=>timeout.abort(signal.reason);
 if(timeout){
  options.signal=timeout.signal;
  if(signal?.aborted)cancel();
  else signal?.addEventListener("abort",cancel,{once:true});
 }else if(signal)options.signal=signal;
 let response;
 try{response=await fetch("/api/mama/"+path,options);}
 finally{
  if(timer!==null)clearTimeout(timer);
  signal?.removeEventListener("abort",cancel);
 }
 const data=await response.json().catch(()=>({error:"服务器没有返回可用内容"}));
 if(!response.ok){
  const error=new Error(data.error||"暂时连接失败");
  error.status=response.status;
  throw error;
 }
 return data;
}
function openHomeChat(forCare){
 careVoiceMode=forCare;
 $("chatPanel").hidden=false;
 $("chatToggle").setAttribute("aria-expanded","true");
 $("careVoiceGuide").hidden=!forCare;
 $("careVoiceProvider").hidden=!forCare;
 resetTextChat();
 $("chatPanel").classList.toggle("care-voice",forCare);
 $("start").textContent=forCare?"开始语音记录":"开始聊天";
 $("stop").textContent=forCare?"结束记录":"结束聊天";
 if(!active)status("");
 $("chatPanel").scrollIntoView({block:"start"});
}

async function init(){
 const linkOptions=new URLSearchParams(location.hash.slice(1));
 const connection=linkOptions.get("connect");
 const invite=connection||linkOptions.get("family");
 const action=connection?"family_connect":"family_link";
 if(!careVoiceMode)showPublicRecords();
 if(invite===null&&!careVoiceMode)return;
 try{
  const session=await api("auth");
  if(session.authenticated&&session.role==="member"){
   if(invite!==null)removeFamilyFragment(linkOptions);
   if(careVoiceMode)showPrivate();
   return;
  }
  if(invite===null){showPublicRecords();return;}
  await api("auth","POST",{action,invite});
  const verified=await api("auth");
  if(!verified.authenticated||verified.role!=="member"){
   if(careVoiceMode)showPublicRecords();
   return;
  }
  removeFamilyFragment(linkOptions);
  if(careVoiceMode)showPrivate();
 }catch{
  if(careVoiceMode)showPublicRecords();
 }
}

function removeFamilyFragment(options){
 options.delete("family");
 options.delete("connect");
 const remaining=options.toString();
 history.replaceState(history.state,"",location.pathname+location.search+(remaining?"#"+remaining:""));
}
function revealHomeLayout(){
 $("familyGate").hidden=true;
 $("familyApp").hidden=false;
 $("familyHero").hidden=false;
 const portrait=$("familyApp").querySelector("img[data-src]");
 if(!portrait.hasAttribute("src"))portrait.src=portrait.dataset.src;
 for(const icon of document.querySelectorAll("link[data-family-icon]"))icon.href=icon.dataset.familyIcon;
}

function showPublicRecords(){
 role=null;
 publicHome=true;
 revealHomeLayout();
 $("chatPanel").hidden=false;
 $("chatToggle").hidden=true;
 resetTextChat();
 const trends=$("homeCareTrends");
 trends.src="./care.html?home=1&mode=shared&v=summary-insights";
 trends.hidden=false;
}

function showPrivate(){
 role="member";
 publicHome=false;
 revealHomeLayout();
 $("chatToggle").hidden=false;
 el.private.hidden=false;
 $("chatMemoryStatus").hidden=false;
 const trends=$("homeCareTrends");
 trends.src="./care.html?home=1&layout=inline&v=summary-insights";
 trends.hidden=false;
 dashboard.enableFamily();
 if(careVoiceMode)openHomeChat(true);
 refresh();
 refreshArchive();
}
$("logout").addEventListener("click",async()=>{
 stopVoice();
 await api("auth","POST",{action:"logout"}).catch(()=>{});
 location.reload();
});
async function refreshArchive(){
 if(!el.chatArchiveItems)return;
 try{
  const data=await api("archive");recentArchive=data.items||[];el.chatArchiveItems.replaceChildren();
  $("chatMemoryStatus").textContent="家庭资料库已连接。聊天文字会保存，下次聊天可以接着聊。";
  if(!recentArchive.length){el.chatArchiveItems.textContent="还没有聊天记录。";return;}
  recentArchive.forEach(item=>{
   const card=document.createElement("article");card.className="record";
   const stamp=document.createElement("small");stamp.textContent=tz.format(new Date(item.created_at))+"（北京时间） · 妈妈口述（语音识别文字）";
   const content=document.createElement("div");content.textContent=item.content;
   const remove=document.createElement("button");remove.type="button";remove.className="secondary";remove.textContent="删除这句话";
   remove.addEventListener("click",async()=>{if(!confirm("从家庭资料库删除这句话吗？"))return;try{await api("archive","DELETE",{id:item.id});await refreshArchive();}catch(error){status("删除失败："+error.message,true);}});
   card.append(stamp,content,remove);el.chatArchiveItems.append(card);
  });
 }catch(error){
  $("chatMemoryStatus").textContent="暂时打不开聊天记录，请稍后再试。";
  el.chatArchiveItems.textContent=error.message;
 }
}
function titleFor(record){
 const c=record.content||{};
 if(record.kind==="vitals")return `血压 ${c.systolic}/${c.diastolic} mmHg${c.pulse?"，心率 "+c.pulse+" 次/分":""}`;
 if(record.kind==="medication_taken")return "本人报告：已服药";
 if(record.kind==="medication_missed")return "本人报告：尚未服药／漏服";
 if(record.kind==="medication_draft")return "用药清单草稿 · 未经医生核对";
 if(record.kind==="glucose")return `血糖 ${c.value} mmol/L`;
 if(record.kind==="lipids")return "血脂化验情况";
 if(record.kind==="daily_note")return "当天情况 · 自述";
 if(record.kind==="water")return "本人报告：饮水";
 if(record.kind==="meditation")return "冥想打卡";
 return "今天的感受";
}

async function refresh(){
 try{
  const data=await api("records");recentRecords=data.records||[];el.records.replaceChildren();
  if(!recentRecords.length){el.records.textContent="还没有记录。";return;}
  recentRecords.forEach(r=>{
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
 $("reviewVoiceCare").hidden=!next.entry;
 $("confirm").hidden=Boolean(next.entry&&!completeCareSpeech(next.entry));
 $("pendingHelp").textContent=help;
 el.pending.scrollIntoView({behavior:"smooth",block:"nearest"});
}
function sendHomeCare(type,data){
 $("homeCareTrends").contentWindow?.postMessage({type,data},location.origin);
}
function closeHomeChat(){
 if(active)stopVoice();
 $("chatPanel").hidden=true;
 $("chatToggle").setAttribute("aria-expanded","false");
}
function reviewVoiceCare(){
 if(!pending?.entry)return;
 voiceCareHandoff=pending.entry;
 pending=null;
 el.pending.hidden=true;
 closeHomeChat();
 $("homeCareTrends").scrollIntoView({block:"start"});
 if(homeCareReady){
  sendHomeCare("mama:editVoiceDraft",voiceCareHandoff);
  voiceCareHandoff=null;
 }
}
$("reviewVoiceCare").addEventListener("click",reviewVoiceCare);

async function savePending(){
 if(!pending||saving)return;
 saving=true;$("confirm").disabled=true;
 try{
  if(pending.entry){
   if(!completeCareSpeech(pending.entry)){reviewVoiceCare();return;}
   const result=await api("care","POST",{id:pending.id,entry:pending.entry,confirmed:true});
   status(result.duplicate?"这条记录已存在。":"已保存到血压与用药记录。");
   sendHomeCare("mama:refreshCare");
  }else{
   await api("records","POST",pending);
   status("已确认并保存到健康日记。");
  }
  pending=null;el.pending.hidden=true;
  await Promise.all([refresh(),dashboard.refresh()]);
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
 $("wordsSection").hidden=false;
 el.conversation.prepend(div);
 while(el.conversation.children.length>8)el.conversation.lastChild.remove();
}
function resetTextChat(){
 $("textChat").hidden=true;
 $("switchToTextChat").hidden=!publicHome||careVoiceMode;
}
function showTextChat(){
 if(!publicHome||careVoiceMode)return;
 $("switchToTextChat").hidden=true;
 $("textChat").hidden=false;
}
$("switchToTextChat").addEventListener("click",()=>{
 if(active)stopVoice("");
 else status("");
 showTextChat();
 $("chatMessage").focus();
});
$("textChat").addEventListener("submit",async event=>{
 event.preventDefault();
 const input=$("chatMessage"),button=$("sendChatMessage"),feedback=$("textChatStatus");
 const content=input.value.trim();
 if(!content||button.disabled)return;
 const turns=[...textTurns,{role:"user",content}];
 input.readOnly=true;
 button.disabled=true;
 feedback.textContent="小棉袄正在回复…";
 try{
  const {reply}=await api("chat-text","POST",{turns});
  textTurns.push({role:"user",content},{role:"assistant",content:reply});
  if(textTurns.length>6)textTurns.splice(0,2);
  input.value="";
  addTranscript("user",content);
  addTranscript("assistant",reply);
  feedback.textContent="";
 }catch{
  feedback.textContent="这次没发出去，可以再试一次。";
 }finally{
  input.readOnly=false;
  button.disabled=false;
 }
});
function speechClock(text,now){
 if(/昨天|前天|上周|明天|下周|(?:\d{1,2}月\d{1,2}(?:日|号))/.test(text))return "";
 const clock=text.match(/(?:(凌晨|早上|上午|中午|下午|傍晚|晚上)\s*)?(\d{1,2})(?:[:：](\d{2})|点\s*(?:(半)|(\d{1,2})\s*分?)?)/);
 if(!clock)return /刚刚|刚才|现在/.test(text)?now.slice(11):"";
 let hour=Number(clock[2]);
 if(/下午|傍晚|晚上/.test(clock[1]||"")&&hour<12)hour+=12;
 const minute=clock[4]?30:Number(clock[3]||clock[5]||0);
 return hour<24&&minute<60?[hour,minute].map(n=>String(n).padStart(2,"0")).join(":"):"";
}
function structuredCareSpeech(transcript){
 const text=transcript.normalize("NFKC");
 const now=new Date(Date.now()+28800000).toISOString().slice(0,16);
 const time=speechClock(text,now);
 const date=/昨天|前天|上周|明天|下周|\d+月\d+日/.test(text)?"":now.slice(0,10);
 const common={date,time,voice:"yes"};
 const candidate=proposalFromSpeech(text);
 if(candidate?.kind==="vitals"){
  const entry={...common,type:"bp",sys:String(candidate.systolic),dia:String(candidate.diastolic)};
  return {entry,text:`${date||"日期待填"} ${time||"时间待填"} · 高压 ${entry.sys} / 低压 ${entry.dia}`};
 }
 if(!/没吃|没有吃|未服|要吃|打算|如果|能不能|要不要|可以|应该|吗|[?？]/.test(text)){
  const medication=text.match(/(?:吃了|服用了|服了)\s*([^\d，。！？、；]{1,30}?)\s*((?:\d+(?:\.\d+)?|半|[一二两三四五六七八九十])\s*(?:毫克|mg|片|粒|毫升|ml|克))/i);
  if(medication){
   const [,drug,dose]=medication;
   const entry={...common,type:"med",drug:drug.trim(),dose,state:"已服"};
   return {entry,text:`${date||"日期待填"} ${time||"时间待填"} · ${entry.drug} ${dose}`};
  }
 }
 return null;
}
function completeCareSpeech(entry){
 return Boolean(entry.date&&entry.time&&(entry.type==="med"?entry.drug&&entry.dose:Number(entry.sys)>Number(entry.dia)));
}
function handleSpeech(text){
 addTranscript("user",text);
 if(publicHome||role!=="member")return;
 if(/^(?:好|嗯|好的)?(?:确认记录|确认保存|可以保存|保存吧|就这样保存)/.test(text)&&pending){savePending();return;}
 if(/^(?:取消记录|不要保存|不保存)/.test(text)&&pending){pending=null;el.pending.hidden=true;status("已取消待保存内容。");return;}
 if(careVoiceMode){
  if(pending)return;
  const draft=structuredCareSpeech(text);
  if(draft)showPending({...draft,id:"care-"+crypto.randomUUID()},
   completeCareSpeech(draft.entry)?"请核对后说“确认记录”，也可以点下方按钮修改。":"请打开表单补全日期或时间，再确认保存。");
  else status("可以说“刚刚量血压 136、82”，或“今天早上 8 点吃了某药 5 毫克”。");
  return;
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
const INSTRUCTIONS="你是郑妈妈的 AI 聊天伙伴小棉袄。说自然、亲切的普通话，像坐在她身边聊天。先接住她刚说的一件具体小事或感受，通常用一两句就好；她想听细节或故事时可以多说。问题只在聊得上时问，一次一个，别每句都追问。妈妈慢慢说或插话时，先听她把话说完。以前的聊天只供参考，不编造家里的事，也不冒充家人。聊恢复时可以顺着她的话聊睡眠、胃口、心情或康复练习。你只陪伴和帮助记录，不能诊断、判断异常是否安全、开药、调整剂量或建议补服；饮水、服药和练习按实际医嘱。健康数字需请她核对和确认，由网页保存。出现新发一侧无力、言语困难、胸痛或呼吸困难等急症迹象，建议立即拨打中国120。";
const DEFAULT_VOICE="Tina";
const TURN_PAUSE_MS=1050;

function archiveContext(items, today){
 const latest=items.slice(0,6);
 const earlier=items.filter(item=>item.created_at&&morningTime(new Date(item.created_at)).day!==today).slice(0,2);
 const selected=[...new Map([...latest,...earlier].map(item=>[item.id,item])).values()];
 return selected.map(item=>"［妈妈口述，"+tz.format(new Date(item.created_at))+"］"+item.content.slice(0,120)).join("；").slice(0,1200);
}
function stopVoice(message="聊天结束了。",bad=false){
 const ctx=active;if(!ctx)return;active=null;
 clearTimeout(ctx.micTimer);clearTimeout(ctx.handshakeTimer);clearTimeout(ctx.disconnectTimer);ctx.controller.abort();
 ctx.stream?.getTracks().forEach(t=>t.stop());
 ctx.channels.forEach(c=>{try{c.close();}catch{}});
 ctx.peer.close();el.audio.srcObject=null;el.audio.pause();el.audio.hidden=true;
 audioContext?.suspend().catch(()=>{});
 el.start.disabled=false;el.start.setAttribute("aria-busy","false");el.stop.disabled=true;el.stop.hidden=true;
 $("dailyChat").textContent="和小棉袄聊天";
 $("familyVoiceIdentity").hidden=true;
 status(message,bad);
 if(bad)showTextChat();
 meditation.setChatBusy(false);
}
async function requestMic(ctx){
 const signal=ctx.controller.signal;
 let cancel;
 const aborted=new Promise((_,reject)=>{
  cancel=()=>reject(signal.reason);
  signal.addEventListener("abort",cancel,{once:true});
 });
 try{
  const pending=navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});
  return await Promise.race([aborted,pending.then(stream=>{
   if(signal.aborted)stream.getTracks().forEach(track=>track.stop());
   return stream;
  })]);
 }finally{signal.removeEventListener("abort",cancel);}
}
async function startVoice(){
 if(active)return;
 if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection){
  status("这台手机暂时不能语音聊天。",true);showTextChat();return;
 }
 const ctx={peer:new RTCPeerConnection({iceServers:[]}),channels:new Set(),controller:new AbortController(),ready:false,updated:false,created:false,stream:null,channel:null,audioUnlock:null};
 active=ctx;const pc=ctx.peer;
 el.start.disabled=true;el.stop.disabled=false;el.stop.hidden=false;el.start.setAttribute("aria-busy","true");
 resetTextChat();
 status("请点手机弹出的「允许」。");
 $("dailyChat").textContent="通话中";
 meditation.setChatBusy(true);
 // Request the microphone from the tap, before any session or network waits.
 ctx.micTimer=setTimeout(()=>{
  if(active===ctx)stopVoice("麦克风没打开，可以重试。",true);
 },10000);
 const mic=requestMic(ctx);
 mic.catch(()=>{});
 const authorization=(async()=>{
  await initialSession;
  if(ctx.controller.signal.aborted)return;
  if(!publicHome)return role;
  const signal=ctx.controller.signal;
  const session=await api("auth","GET",undefined,signal);
  const signedIn=session.authenticated?session:await api("auth","POST",{action:"guest",consent:true},signal);
  return signedIn.role;
 })();
 authorization.catch(()=>{});
 // Unlock the phone's audio output during the same tap that starts the call.
 try{
  const AudioContextClass=window.AudioContext||window.webkitAudioContext;
  if(AudioContextClass){
   if(!audioContext){audioContext=new AudioContextClass();audioContext.createMediaElementSource(el.audio).connect(audioContext.destination);}
   ctx.audioUnlock=audioContext.resume();
  }
 }catch(error){console.info("Web Audio output unlock unavailable",error?.name);}
 ctx.audioUnlock?.catch(()=>{});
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
   const confirmedVoice=evt.session?.audio?.output?.voice||evt.session?.voice;
   $("familyVoiceIdentity").hidden=!ctx.familyVoice||Boolean(confirmedVoice&&confirmedVoice!==ctx.familyVoice);
   if(ctx.greeting&&greetedDay!==ctx.greeting.day){
    ctx.greeting.eventId=sendEvent({
     type:"response.create",
     response:{
      modalities:["text","audio"],
      instructions:"你是郑妈妈的小棉袄。用温暖、轻快的普通话说「郑妈妈，"+ctx.greeting.salutation+"。今天是"+ctx.greeting.date+"。」像平常聊家常那样问候她，语速比冥想朗读稍快，问一句她今天感觉怎么样，等她回答。"
     }
    });
   }
   const track=ctx.stream?.getAudioTracks()[0];
   if(track)await ctx.sender.replaceTrack(track);
   if(active!==ctx)return;
   clearTimeout(ctx.handshakeTimer);ctx.handshakeTimer=null;
    status("已经接通啦，直接说话就可以。说完停一停，我会用语音回答。");
  }
  if(ctx.ready&&evt.type==="input_audio_buffer.speech_started"){
   ctx.userSpeaking=true;
   status("我在听，慢慢说。");
  }
  if(ctx.ready&&evt.type==="input_audio_buffer.speech_stopped"){
   ctx.userSpeaking=false;
   status("听到啦，等我一下。");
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
   if(evt.type==="response.audio_transcript.done"&&evt.transcript)addTranscript("ai",evt.transcript);
   if(evt.type==="response.audio_transcript.delta"&&!ctx.userSpeaking&&ctx.audioTrack&&el.status.textContent!=="小棉袄正在回答…"){
    status("小棉袄正在回答…");
   }
   if(evt.type==="response.audio.done"&&!ctx.userSpeaking){
    if(!ctx.audioTrack)status("收到语音回复，但手机没有接到播放声音。请点下方播放器的播放键，或检查媒体音量。",true);
    else if(el.audio.paused||audioContext?.state==="suspended"){el.audio.hidden=false;status("请点播放键听回复。",true);}
    else status("小棉袄刚才用语音回答了。你可以接着说。");
   }
  if(evt.type==="error"){
   const code=String(evt.error?.code||evt.error?.type||"连接错误").slice(0,100);
   const detail=String(evt.error?.message||"").replace(/Bearer\s+\S+/gi,"Bearer [已隐藏]").replace(/sk-[A-Za-z0-9_-]+/g,"[已隐藏]").slice(0,180);
   const quota=/quota|allocation|free.?tier|billing|insufficient|overdue/i.test(code+" "+detail);
   const configError=!ctx.ready&&!quota&&ctx.updateEventId&&
    (!evt.error?.event_id||evt.error.event_id===ctx.updateEventId);
   const field=(evt.error?.param||"")+" "+code+" "+detail;
   if(configError&&ctx.familyVoice&&/voice|音色/i.test(field)){
    ctx.familyVoice="";
    ctx.session.audio.output.voice=DEFAULT_VOICE;
    ctx.updateEventId=sendEvent({type:"session.update",session:ctx.session});
    return;
   }
   if(configError&&ctx.session.turn_detection.type==="semantic_vad"&&/turn_detection|semantic_vad/i.test(field)){
    ctx.session.turn_detection.type="server_vad";
    ctx.updateEventId=sendEvent({type:"session.update",session:ctx.session});
    return;
   }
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
  channel.onmessage=message=>{let evt;try{evt=JSON.parse(message.data);}catch{return;}handleEvent(evt,channel).catch(()=>{
   if(active===ctx)stopVoice("语音连不上，可以重试。",true);
  });};
 }
 function tryInitialize(){
  if(active!==ctx||ctx.updated||!ctx.created||pc.connectionState!=="connected"||ctx.channel?.readyState!=="open")return;
  ctx.updated=true;
  const greeting=greetingFor();
  if(greetedDay!==greeting.day)ctx.greeting=greeting;
  let memory="";
  if(!publicHome&&role==="member"){
   const records=recentRecords.filter(r=>!r.content?.care&&["vitals","feeling","daily_note","medication_taken","medication_missed"].includes(r.kind))
    .slice(0,5).map(r=>"（"+tz.format(new Date(r.created_at))+"）"+(r.content?.text||"")).join("；").slice(0,700);
   const archive=archiveContext(recentArchive,greeting.day);
   memory=[records&&"已确认健康日记（本人自述，不是医生诊断）："+records,archive&&"最近聊天中的妈妈原话（语音识别可能有误，只作理解上下文，不作为已核实医疗事实）："+archive].filter(Boolean).join("。 ");
  }
  const dateInstruction=" 北京时间今天是"+greeting.date+"。"+(ctx.greeting?"今天第一次开口时简短问候，并报一次日期。":"");
  ctx.session={modalities:["text","audio"],audio:{output:{voice:ctx.familyVoice||DEFAULT_VOICE}},
   instructions:INSTRUCTIONS+" 语气有笑意，积极、轻快，像家人平时聊天。用清楚的日常语速，比冥想朗读稍快，少拖长字音。妈妈说到不舒服或心情不好时，先体谅她，再自然地接话。"+dateInstruction+(memory?" 下列资料仅供理解背景："+memory:""),
   input_audio_transcription:{model:"qwen3-asr-flash-realtime"},
   turn_detection:{type:ctx.model==="qwen3.8-omni-flash-realtime"?"semantic_vad":"server_vad",silence_duration_ms:TURN_PAUSE_MS}};
  ctx.updateEventId=sendEvent({type:"session.update",session:ctx.session});
 }
 pc.ondatachannel=event=>bindChannel(event.channel);
 pc.ontrack=event=>{
  if(active!==ctx||event.track.kind!=="audio")return;
   ctx.audioTrack=event.track;
  const stream=new MediaStream([event.track]);el.audio.srcObject=stream;
   Promise.resolve(ctx.audioUnlock).then(()=>el.audio.play()).catch(()=>{
    if(active===ctx){el.audio.hidden=false;status("请点播放键听回复。",true);}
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
  ctx.stream=await mic;
  clearTimeout(ctx.micTimer);
  if(active!==ctx){ctx.stream.getTracks().forEach(t=>t.stop());return;}
  status("正在接通语音…");
  ctx.handshakeTimer=setTimeout(()=>{
   if(active===ctx)stopVoice("语音连接超时，可以重试。",true);
  },30000);
  const signedInRole=await authorization;
  if(active!==ctx)return;
  if(!publicHome&&signedInRole!=="member"){
   stopVoice("请从家庭专属链接打开。",true);
   return;
  }
  role=signedInRole;
  bindChannel(pc.createDataChannel("oai-events"));
  ctx.sender=pc.addTransceiver("audio",{direction:"sendrecv"}).sender;
  const offer=await pc.createOffer();await pc.setLocalDescription(offer);
  if(pc.iceGatheringState!=="complete")await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{cleanup();reject(new Error("网络握手超时"));},15000);
   const cleanup=()=>{clearTimeout(timer);pc.removeEventListener("icegatheringstatechange",check);ctx.controller.signal.removeEventListener("abort",abort);};
   const abort=()=>{cleanup();reject(ctx.controller.signal.reason);};
   const check=()=>{if(pc.iceGatheringState==="complete"){cleanup();resolve();}};
   ctx.controller.signal.addEventListener("abort",abort,{once:true});
   pc.addEventListener("icegatheringstatechange",check);check();
  });
  const response=await fetch("/api/mama/sdp",{method:"POST",body:pc.localDescription.sdp,
   headers:{"Content-Type":"application/sdp"},credentials:"same-origin",signal:ctx.controller.signal});
  if(!response.ok){const detail=await response.json().catch(()=>({error:"接口不可用"}));throw new Error(detail.error||"语音连接失败");}
  ctx.model=response.headers.get("X-Mama-Realtime-Model");
  ctx.familyVoice=response.headers.get("X-Mama-Family-Voice")||"";
  const sdp=(await response.text()).trim().replace(/\r?\n/g,"\r\n")+"\r\n";
  await pc.setRemoteDescription({type:"answer",sdp});
 }catch(error){
  if(active===ctx){
   let message="语音连不上，可以重试。";
   if(error?.name==="NotAllowedError"||error?.name==="SecurityError")message="麦克风还没打开，可以重试。";
   else if(error?.name==="NotFoundError")message="这台手机暂时找不到麦克风。";
   stopVoice(message,true);
  }
 }
}
const meditation = setupMorningMeditation({onCheckIn(day){dashboard.checkIn(day);}});
const dashboard = setupDashboard({api,meditation,isMember:()=>role==="member"&&!publicHome,onRecord:refresh});
renderDailyWelcome();
dashboard.render();
function refreshHome(){
 renderDailyWelcome();
 dashboard.render();
 if(!publicHome&&role==="member")dashboard.syncMeditation();
}
window.addEventListener("pageshow",refreshHome);
window.addEventListener("focus",refreshHome);
window.addEventListener("storage",event=>{
 if(!event.key||event.key.startsWith("mama_morning_checked_in"))dashboard.render();
});
let lastRenderedDay=morningTime().day;
window.setInterval(()=>{
 renderDailyWelcome();
 const {day}=morningTime();
 if(day!==lastRenderedDay){lastRenderedDay=day;refreshHome();}
},60000);
el.start.addEventListener("click",async () => {
 try { await startVoice(); }
 catch{
  if(active)stopVoice("语音连不上，可以重试。",true);
  else{status("语音连不上，可以重试。",true);showTextChat();}
 }
});
el.stop.addEventListener("click",()=>stopVoice());
window.addEventListener("pagehide",()=>stopVoice("已结束。"));
$("chatToggle").addEventListener("click",()=>{
 if($("chatPanel").hidden){openHomeChat(false);return;}
 closeHomeChat();
});
$("backToHomeCare").addEventListener("click",()=>{
 closeHomeChat();
 $("homeCareTrends").scrollIntoView({block:"start"});
});
for(const shortcut of document.querySelectorAll("[data-care-jump]")){
 shortcut.addEventListener("click",()=>{
  const target=shortcut.dataset.careJump;
  if(homeCareReady)sendHomeCare("mama:jumpCare",target);
  else{
   homeCareJump=target;
   $("healthRecords").scrollIntoView({block:"start"});
  }
 });
}
window.addEventListener("message",event=>{
 const trends=$("homeCareTrends");
 if(event.origin!==location.origin||event.source!==trends.contentWindow)return;
 const {type,data}=event.data||{};
 if(type==="mama:pauseMeditation")$("morningAudio").pause();
 if(type==="mama:careHeight"&&Number.isFinite(data)&&data>0&&data<=10000)trends.style.height=Math.ceil(data)+"px";
 if(type==="mama:openCareVoice"){
  if(active&&!careVoiceMode)stopVoice();
  openHomeChat(true);
 }
 if(type==="mama:careReady"){
  homeCareReady=true;
  if(homeCareJump){
   sendHomeCare("mama:jumpCare",homeCareJump);
   homeCareJump="";
  }
  if(voiceCareHandoff){
   sendHomeCare("mama:editVoiceDraft",voiceCareHandoff);
   voiceCareHandoff=null;
  }
 }
});
const initialSession=init();
window.addEventListener("hashchange",async()=>{
 await initialSession;
 const options=new URLSearchParams(location.hash.slice(1));
 if((options.has("family")||options.has("connect"))&&role!=="member")await init();
});
