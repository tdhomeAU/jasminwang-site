// Private family prototype. No medical data may be processed until deployment,
// consent, and storage-location/privacy review are complete.
const JSON_HEADERS = {"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
const json=(body,status=200,headers={})=>new Response(JSON.stringify(body),{status,headers:{...JSON_HEADERS,...headers}});
const enc=new TextEncoder();
const byteEqual=(a,b)=>{if(a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i++)mismatch|=a[i]^b[i];return mismatch===0;};
async function digest(s){return new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(s)));}
const familyPreviewHost="feature-mama-voice-care-v1.jasminwang-site.pages.dev";
const familyVoiceId=/^qwen-omni-vc-[A-Za-z0-9_-]{1,100}$/;
// Only the digest of the randomly generated 32-byte invitation belongs in source.
const familyPreviewInviteHash=enc.encode("95b5617ad249b33ac2b7fa761ca7a7e68efd6e387544ec674f83925dbd2de92d");
const b64url=(s)=>btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
async function sign(data,secret){
 const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const sig=await crypto.subtle.sign("HMAC",key,enc.encode(data));
 return b64url(String.fromCharCode(...new Uint8Array(sig)));
}
function sharedPassword(env){return env.MAMA_SHARED_PASSWORD||env.MAMA_MOTHER_PASSWORD||"";}
function householdPasswordReady(env){
 const length=sharedPassword(env).length;
 return length>=12&&length<=180;
}
function sessionReady(env){return Boolean(env.MAMA_DB && env.MAMA_SESSION_SECRET);}
function voiceReady(env){return Boolean(sessionReady(env)&&env.MAMA_QWEN_API_KEY&&env.MAMA_QWEN_WORKSPACE_ID);}
function config(env){return voiceReady(env);}
async function identity(request,env){
 const raw=(request.headers.get("Cookie")||"").split(";").map(s=>s.trim()).find(s=>s.startsWith("mama_session="))?.slice(13);
 if(!raw||!env.MAMA_SESSION_SECRET||raw.length>400)return null;
 const pieces=raw.split(".");
 if(pieces.length!==4)return null;
 const [role,expiry,nonce,signature]=pieces;
 if(!["member","guest"].includes(role)||!/^\d{13}$/.test(expiry)||!raw||Date.now()>Number(expiry)||!/^[-_A-Za-z0-9]{10,80}$/.test(nonce))return null;
 const expected=await sign([role,expiry,nonce].join("."),env.MAMA_SESSION_SECRET);
 if(!byteEqual(enc.encode(signature),enc.encode(expected)))return null;
 return role;
}
const cookie=(value,maxAge)=>`mama_session=${value}; Path=/api/mama; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
async function issueSession(env,role){
 const maxAge=30*86400;
 const expiry=String(Date.now()+maxAge*1000),nonce=crypto.randomUUID().replace(/-/g,"");
 const payload=[role,expiry,nonce].join(".");
 const token=payload+"."+await sign(payload,env.MAMA_SESSION_SECRET);
 return json({ok:true,role},200,{"Set-Cookie":cookie(token,maxAge)});
}
const sameOrigin=(request)=>{const origin=request.headers.get("Origin");return !origin||origin===new URL(request.url).origin;};
async function getBody(request,max=4000){
 const raw=await request.text();
 if(raw.length>max)throw new Error("内容过长");
 return JSON.parse(raw);
}
async function recordAuth({request,env},method){
 if(method==="GET"){
  const role=await identity(request,env);
  return json({authenticated:!!role,role,ready:config(env),familyLoginReady:householdPasswordReady(env)});
 }
 if(method!=="POST")return json({error:"请求方式不支持"},405);
 let body;try{body=await getBody(request,1000);}catch{return json({error:"请求内容无效"},400);}
 if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"请求内容无效"},400);
 if(body.action==="logout")return json({ok:true},200,{"Set-Cookie":cookie("",0)});
 if(body.action==="family_link"){
  const {hostname,protocol}=new URL(request.url);
  if(hostname!==familyPreviewHost||protocol!=="https:")return json({error:"请使用家庭专属测试链接"},403);
  if(!sessionReady(env))return json({error:"家庭资料库暂时连不上"},503);
  if(typeof body.invite!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(body.invite))return json({error:"家庭链接无效"},401);
  const hash=Array.from(await digest(body.invite),byte=>byte.toString(16).padStart(2,"0")).join("");
  if(!byteEqual(enc.encode(hash),familyPreviewInviteHash))return json({error:"家庭链接无效"},401);
  return issueSession(env,"member");
 }
 if(!config(env))return json({error:"家庭专属功能尚未配置"},503);
 if(body.action==="guest"){
  if(body.consent!==true)return json({error:"请先确认语音隐私告知"},400);
  return issueSession(env,"guest");
 }
 if(!householdPasswordReady(env))return json({error:"家庭资料库需要配置至少 12 个字符的口令"},503);
 const ip=request.headers.get("CF-Connecting-IP")||"unknown";
 const keyhash=Array.from(await digest(env.MAMA_SESSION_SECRET+"|"+ip),x=>x.toString(16).padStart(2,"0")).join("");
 try{
  const oneHourAgo=new Date(Date.now()-3600e3).toISOString();
  await env.MAMA_DB.prepare("DELETE FROM mama_login_failures WHERE occurred_at < ?").bind(oneHourAgo).run();
  const row=await env.MAMA_DB.prepare("SELECT count(*) AS n FROM mama_login_failures WHERE ip_hash=?").bind(keyhash).first();
  if(Number(row?.n||0)>=6)return json({error:"尝试过多，请一小时后再试"},429);
  const submitted=typeof body.password==="string"?body.password:"";
  let role=null;
  if(submitted.length>=12&&submitted.length<=180){
   const val=await digest(submitted);
   const shared=await digest(sharedPassword(env));
   if(byteEqual(val,shared))role="member";
  }
  if(!role){
   await env.MAMA_DB.prepare("INSERT INTO mama_login_failures(ip_hash,occurred_at) VALUES (?,?)").bind(keyhash,new Date().toISOString()).run();
   return json({error:"口令不正确"},401);
  }
  await env.MAMA_DB.prepare("DELETE FROM mama_login_failures WHERE ip_hash=?").bind(keyhash).run();
  return await issueSession(env,role);
 }catch(e){console.error("Mama auth database unavailable",e?.name);return json({error:"登录服务尚未就绪"},503);}
}
const VALID_KINDS=new Set(["vitals","feeling","glucose","lipids","medication_draft","medication_taken","medication_missed","daily_note","water","meditation"]);
const DAILY_CHECK_INS=Object.freeze({water:"本人报告喝过水。",meditation:"听完冥想并主动打卡。"});
const SLOT_LABELS=Object.freeze({morning:"上午",evening:"晚上"});
const beijingDay=timestamp=>new Date(timestamp+8*60*60*1000).toISOString().slice(0,10);
const beijingDayStart=timestamp=>new Date(beijingDay(timestamp)+"T00:00:00+08:00").toISOString();
function validateRecord(body){
 if(!body||!VALID_KINDS.has(body.kind)||typeof body.text!=="string")return null;
 if((body.kind==="daily_note"||Object.hasOwn(DAILY_CHECK_INS,body.kind))&&body.confirmed!==true)return null;
 const text=body.text.trim();
 if(!text||text.length>1000)return null;
 const payload={text,confirmed:true,source:"self_report",notes:"非医学诊断；未经医护核实"};
 if(body.kind==="water"&&body.millilitres!==undefined){
  if(!Number.isInteger(body.millilitres)||body.millilitres<1||body.millilitres>5000)return null;
  payload.millilitres=body.millilitres;
 }
 if(body.kind==="feeling"&&body.rating!==undefined){
  if(!Number.isInteger(body.rating)||body.rating<1||body.rating>3||body.confirmed!==true)return null;
  payload.rating=body.rating;
 }
 if(body.kind==="vitals"){
  const sys=Number(body.systolic),dia=Number(body.diastolic);
  if(!Number.isInteger(sys)||!Number.isInteger(dia)||sys<30||sys>350||dia<20||dia>250)return null;
  payload.systolic=sys;payload.diastolic=dia;
  if(body.pulse!==undefined&&body.pulse!==null&&body.pulse!==""){
   const pulse=Number(body.pulse);
   if(!Number.isInteger(pulse)||pulse<20||pulse>300)return null;
   payload.pulse=pulse;
  }
 }
 if(body.kind==="glucose"){
  const reading=Number(body.value);
  if(!(reading>0&&reading<100))return null;
  payload.value=reading;payload.unit="mmol/L";
 }
 return payload;
}
async function recordTrends(db,timestamp){
 const {results}=await db.prepare(`
   WITH recent AS (
     SELECT id, created_at, kind, date(created_at, '+8 hours') AS day,
       CASE WHEN kind = 'water' AND json_type(content, '$.millilitres') = 'integer'
         THEN json_extract(content, '$.millilitres') END AS amount,
       CASE WHEN kind = 'feeling' AND json_type(content, '$.rating') = 'integer'
         THEN json_extract(content, '$.rating') END AS rating
     FROM mama_health_records
     WHERE created_at >= ? AND created_at < ?
       AND kind IN ('water','meditation','medication_taken','medication_missed','feeling')
   ), ratings AS (
     SELECT day, rating, ROW_NUMBER() OVER (PARTITION BY day ORDER BY created_at DESC, id DESC) AS position
     FROM recent WHERE rating BETWEEN 1 AND 3
   )
   SELECT recent.day, SUM(amount) AS water,
     SUM(CASE WHEN kind = 'meditation' THEN 1 END) AS meditation,
     SUM(CASE WHEN kind = 'medication_taken' THEN 1 WHEN kind = 'medication_missed' THEN 0 END) AS medication,
     SUM(CASE WHEN kind = 'medication_missed' THEN 1 END) AS missed,
     MAX(ratings.rating) AS feeling
   FROM recent LEFT JOIN ratings ON ratings.day = recent.day AND ratings.position = 1
   GROUP BY recent.day ORDER BY recent.day
 `).bind(beijingDayStart(timestamp-29*86400000),beijingDayStart(timestamp+86400000)).all();
 return json({day:beijingDay(timestamp),days:results||[]});
}
async function recordRecords({request,env},method,role){
 if(!env.MAMA_DB)return json({error:"健康数据存储尚未配置"},503);
 if(role!=="member")return json({error:"请用家庭专属链接打开记录"},403);
 if(method==="GET"){
  try{
   const view=new URL(request.url).searchParams.get("view");
   if(view==="trends")return await recordTrends(env.MAMA_DB,Date.now());
   if(view==="today"){
    const rows=await env.MAMA_DB.prepare(`
      SELECT kind, CASE
        WHEN kind NOT IN ('water','meditation') THEN NULL
        WHEN id LIKE '%-morning' THEN 'morning'
        WHEN id LIKE '%-evening' THEN 'evening'
        WHEN kind = 'meditation' THEN 'morning'
        WHEN strftime('%H', created_at, '+8 hours') >= '18' THEN 'evening'
        WHEN strftime('%H', created_at, '+8 hours') BETWEEN '05' AND '11' THEN 'morning'
      END AS slot, MAX(created_at) AS created_at
      FROM mama_health_records
      WHERE created_at >= ? AND kind IN ('water','meditation','medication_taken','daily_note')
        AND (kind <> 'water' OR json_type(content, '$.millilitres') IS NULL)
      GROUP BY kind, slot`).bind(beijingDayStart(Date.now())).all();
    const latest={}, habits={water:{},meditation:{}};
    for(const row of rows.results||[]){
     if(!latest[row.kind]||row.created_at>latest[row.kind])latest[row.kind]=row.created_at;
     if(row.slot&&Object.hasOwn(habits,row.kind))habits[row.kind][row.slot]=row.created_at;
    }
    return json({latest,habits});
   }
   const rows=await env.MAMA_DB.prepare("SELECT id,kind,content,created_at FROM mama_health_records ORDER BY created_at DESC LIMIT 100").all();
   return json({records:(rows.results||[]).map(r=>({...r,content:JSON.parse(r.content)}))});
  }catch{return json({error:"记录尚不可读取"},503);}
 }
 if(method!=="POST"||role!=="member")return json({error:"此账号没有记录权限"},403);
 let body;try{body=await getBody(request);}catch{return json({error:"记录格式无效"},400);}
 const measuredWater=body?.kind==="water"&&body.millilitres!==undefined;
 const habit=Object.hasOwn(DAILY_CHECK_INS,body?.kind)&&!measuredWater;
 if(measuredWater)body={...body,text:"自述饮水 "+body.millilitres+" 毫升。"};
 if(habit){
  if(!Object.hasOwn(SLOT_LABELS,body.slot))return json({error:"请选择上午或晚上"},422);
  body={...body,text:SLOT_LABELS[body.slot]+" · "+DAILY_CHECK_INS[body.kind]};
 }
 const payload=validateRecord(body);
 if(!payload)return json({error:"数据需要再次核对"},422);
 try{
  const timestamp=Date.now();
  const now=new Date(timestamp).toISOString();
  if(habit){
   const day=beijingDay(timestamp);
   if(body.day!==day)return json({error:"日期已经变化，请刷新后再记录"},409);
   let occurredAt=timestamp;
   if(body.kind==="water"&&body.recordedAt!==undefined){
    if(!Number.isSafeInteger(body.recordedAt)||body.recordedAt<0||body.recordedAt>timestamp+60_000||
     beijingDay(body.recordedAt)!==day)return json({error:"这条喝水记录的时间无效"},422);
    occurredAt=Math.min(body.recordedAt,timestamp);
   }
   const hour=new Date(occurredAt+8*60*60*1000).getUTCHours();
   const morning=body.slot==="morning";
   if(hour<(morning?5:18)||(body.kind==="water"&&morning&&hour>=12)){
    return json({error:"现在还不能记录这个时段"},409);
   }
   payload.slot=body.slot;
   const previousId=body.kind+"-"+day;
   const id=previousId+"-"+body.slot;
   // A check-in from the previous one-slot version still counts for its original slot.
   await env.MAMA_DB.prepare(`
     INSERT INTO mama_health_records(id,kind,content,created_at)
     SELECT ?,?,?,?
     WHERE NOT EXISTS (
       SELECT 1 FROM mama_health_records
       WHERE id = ? AND ? = CASE
         WHEN kind = 'meditation' THEN 'morning'
         WHEN strftime('%H', created_at, '+8 hours') >= '18' THEN 'evening'
         WHEN strftime('%H', created_at, '+8 hours') BETWEEN '05' AND '11' THEN 'morning'
       END
     ) ON CONFLICT(id) DO NOTHING
   `).bind(id,body.kind,JSON.stringify(payload),new Date(occurredAt).toISOString(),previousId,body.slot).run();
   return json({ok:true});
  }
  if(body.requestId!==undefined&&(typeof body.requestId!=="string"||
   !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(body.requestId))){
   return json({error:"记录编号无效"},422);
  }
  const id=body.requestId?body.kind+"-"+body.requestId:crypto.randomUUID();
  const result=await env.MAMA_DB.prepare("INSERT INTO mama_health_records(id,kind,content,created_at) VALUES (?,?,?,?) ON CONFLICT(id) DO NOTHING").bind(id,body.kind,JSON.stringify(payload),now).run();
  if(result.meta?.changes===0)return json({ok:true});
  return json({ok:true,record:{id,kind:body.kind,content:payload,created_at:now}},201);
 }catch{return json({error:"保存失败，请重试"},503);}
}
const archiveSchemaBindings=new WeakSet();
async function ensureChatArchiveSchema(env){
 // Apply this small additive schema only to the explicitly authorized Preview branch.
 // Production deployments must use reviewed migrations, never request-time DDL.
 if(env.CF_PAGES_BRANCH&&env.CF_PAGES_BRANCH!=="feature-mama-voice-care-v1")throw new Error("archive schema is Preview-only");
 if(archiveSchemaBindings.has(env.MAMA_DB))return;
 await env.MAMA_DB.prepare("CREATE TABLE IF NOT EXISTS mama_chat_archive (id TEXT PRIMARY KEY, content TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 2000), source TEXT NOT NULL CHECK (source = 'mama_voice_transcript'), created_at TEXT NOT NULL)").run();
 await env.MAMA_DB.prepare("CREATE INDEX IF NOT EXISTS idx_mama_chat_archive_created ON mama_chat_archive(created_at DESC)").run();
 archiveSchemaBindings.add(env.MAMA_DB);
}
async function recordChatArchive({request,env},method,role){
 if(!env.MAMA_DB)return json({error:"聊天资料库尚未配置"},503);
 if(role!=="member")return json({error:"请用家庭专属链接打开聊天记录",archive:false},403);
 try{await ensureChatArchiveSchema(env);}catch{return json({error:"聊天资料库尚未就绪，请稍后重试"},503);}
 if(method==="GET"){
  try{
   const rows=await env.MAMA_DB.prepare("SELECT id,content,created_at FROM mama_chat_archive ORDER BY created_at DESC LIMIT 100").all();
   return json({items:rows.results||[]});
  }catch{return json({error:"聊天资料库尚未就绪"},503);}
 }
 let body;try{body=await getBody(request,2500);}catch{return json({error:"聊天内容格式无效"},400);}
 if(method==="POST"){
  if(!body||typeof body.text!=="string")return json({error:"聊天内容无效"},422);
  const content=body.text.trim();
  if(!content||content.length>2000)return json({error:"单条聊天内容需在 2000 字以内"},422);
  const id=crypto.randomUUID(),now=new Date().toISOString();
  try{
   await env.MAMA_DB.prepare("INSERT INTO mama_chat_archive(id,content,source,created_at) VALUES (?,?,?,?)").bind(id,content,"mama_voice_transcript",now).run();
   return json({ok:true,item:{id,content,source:"mama_voice_transcript",created_at:now}},201);
  }catch{return json({error:"聊天内容暂时没有存好"},503);}
 }
 if(method==="DELETE"){
  if(!body||typeof body.id!=="string"||body.id.length>80)return json({error:"聊天记录编号无效"},400);
  try{
   await env.MAMA_DB.prepare("DELETE FROM mama_chat_archive WHERE id=?").bind(body.id).run();
   return json({ok:true});
  }catch{return json({error:"删除失败，请重试"},503);}
 }
 return json({error:"不支持此请求"},405);
}
const MEMORY_KINDS=new Set(["preference","life_story","family_context"]);
const DAILY_VOICE_CONNECTION_LIMIT=30;
async function recordMemory({request,env},method,role){
 if(!env.MAMA_DB)return json({error:"陪伴档案存储尚未配置"},503);
 if(role!=="member")return json({error:"陪伴档案需要家庭口令验证"},403);
 if(method==="GET"){
  try{
   const rows=await env.MAMA_DB.prepare("SELECT id,kind,content,created_at,updated_at FROM mama_companion_memory ORDER BY updated_at DESC LIMIT 100").all();
   return json({items:rows.results||[]});
  }catch{return json({error:"陪伴档案尚未就绪"},503);}
 }
 let body;try{body=await getBody(request,3000);}catch{return json({error:"档案内容无效"},400);}
 if(method==="POST"){
  if(!body||body.confirmed!==true||!MEMORY_KINDS.has(body.kind)||typeof body.content!=="string")return json({error:"请先核对并确认这条档案"},422);
  const content=body.content.trim();
  if(!content||content.length>800)return json({error:"档案内容需在 800 字以内"},422);
  const id=crypto.randomUUID(),now=new Date().toISOString();
  try{
   await env.MAMA_DB.prepare("INSERT INTO mama_companion_memory(id,kind,content,created_at,updated_at) VALUES (?,?,?,?,?)").bind(id,body.kind,content,now,now).run();
   return json({ok:true,item:{id,kind:body.kind,content,created_at:now,updated_at:now}},201);
  }catch{return json({error:"档案还没有准备好，请稍后重试"},503);}
 }
 if(method==="DELETE"){
  if(!body||typeof body.id!=="string"||body.id.length>80)return json({error:"档案编号无效"},400);
  try{
   await env.MAMA_DB.prepare("DELETE FROM mama_companion_memory WHERE id=?").bind(body.id).run();
   return json({ok:true});
  }catch{return json({error:"删除失败，请重试"},503);}
 }
 return json({error:"不支持此请求"},405);
}
async function loadFamilyVoice(env){
 if(env.MAMA_QWEN_FAMILY_VOICE)return env.MAMA_QWEN_FAMILY_VOICE;
 try{
  const row=await env.MAMA_DB.prepare("SELECT voice_id FROM mama_family_voice WHERE id='family' AND state='active'").first();
  return row?.voice_id;
 }catch{return null;}
}
async function realtimeSdp({request,env},role){
 if(!["member","guest"].includes(role))return json({error:"请先进入家庭聊天"},403);
 if(!env.MAMA_QWEN_API_KEY||!env.MAMA_QWEN_WORKSPACE_ID||!env.MAMA_DB)return json({error:"语音接口尚未配置"},503);
 if(!/^[a-zA-Z0-9_-]{6,100}$/.test(env.MAMA_QWEN_WORKSPACE_ID))return json({error:"工作空间设置不正确"},503);
 const model=env.MAMA_QWEN_MODEL_ID||"qwen3.8-omni-flash-realtime";
 if(!["qwen3.8-omni-flash-realtime","qwen-audio-3.1-realtime-flash"].includes(model))return json({error:"实时语音模型设置不受支持"},503);
 const offer=await request.text();
 if(offer.length<100||offer.length>110000||!offer.startsWith("v=0"))return json({error:"语音握手格式错误"},400);
 try{
  const today=new Date().toISOString().slice(0,10);
  const previous=await env.MAMA_DB.prepare("SELECT count(*) AS n FROM mama_voice_sessions WHERE day=?").bind(today).first();
  if(Number(previous?.n||0)>=DAILY_VOICE_CONNECTION_LIMIT)return json({error:"今天语音连接次数已达保护上限，请明天再试"},429);
  const url=`https://${env.MAMA_QWEN_WORKSPACE_ID}.cn-beijing.maas.aliyuncs.com/api/v1/webrtc/realtime?model=${encodeURIComponent(model)}`;
  const answer=await fetch(url,{method:"POST",headers:{"Authorization":"Bearer "+env.MAMA_QWEN_API_KEY,"Content-Type":"application/sdp"},body:offer,signal:AbortSignal.timeout(25000)});
  if(!answer.ok){
   const error=await answer.json().catch(()=>null);
   const code=error?.code??error?.error?.code;
   if(code==="AllocationQuota.FreeTierOnly"){
    return json({error:"这个模型的免费额度已用完，请家人查看百炼模型用量"},403);
   }
   if(code==="AccountOverdue"){
    return json({error:"百炼报告账号欠费，请家人查看阿里云账单"},403);
   }
   if(answer.status===429){
    return json({error:"百炼语音请求暂时受限，请稍后再试"},429);
   }
   console.error("Mama model SDP failed with status",answer.status);
   return json({error:"语音服务连接失败，请检查配置或稍后重试"},502);
  }
  const sdp=await answer.text();
  await env.MAMA_DB.prepare("INSERT INTO mama_voice_sessions(id,day,created_at) VALUES (?,?,?)").bind(crypto.randomUUID(),today,new Date().toISOString()).run();
  const headers={"Content-Type":"application/sdp","Cache-Control":"no-store","X-Mama-Realtime-Model":model};
  if(role==="member"&&model==="qwen3.8-omni-flash-realtime"&&new URL(request.url).hostname===familyPreviewHost){
   const voice=await loadFamilyVoice(env);
   if(typeof voice==="string"&&familyVoiceId.test(voice))headers["X-Mama-Family-Voice"]=voice;
  }
  return new Response(sdp,{headers});
 }catch(e){console.error("Mama SDP unavailable",e?.name);return json({error:"语音服务暂时无法连接"},503);}
}
export async function onRequest(context){
 const {request,env}=context,method=request.method,path=new URL(request.url).pathname.slice("/api/mama/".length);
 if(!sameOrigin(request))return json({error:"请求来源不允许"},403);
 if(path==="auth")return recordAuth(context,method);
 if(!["GET","POST","DELETE"].includes(method))return json({error:"不支持此请求"},405);
 const role=await identity(request,env);
 if(!role)return json({error:"请先进入家庭聊天"},401);
 if(path==="records")return recordRecords(context,method,role);
 if(path==="archive")return recordChatArchive(context,method,role);
 if(path==="memory")return recordMemory(context,method,role);
 if(path==="sdp"&&method==="POST")return realtimeSdp(context,role);
 return json({error:"没有此接口"},404);
}
