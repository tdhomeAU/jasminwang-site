function number(text){
 if(/^\d+$/.test(text))return Number(text);
 const digits="零一二三四五六七八九";
 const normalized=text.replace(/两/g,"二");
 if(!normalized.includes("十"))return digits.indexOf(normalized);
 const [tens,ones]=normalized.split("十");
 return (tens?digits.indexOf(tens):1)*10+(ones?digits.indexOf(ones):0);
}

const timePattern=/(?:(凌晨|早上|上午|中午|下午|傍晚|晚上)\s*)?([0-9零一二两三四五六七八九十]{1,3})(?:[:：](\d{2})|点\s*(?:(半)|([0-9零一二三四五六七八九十]{1,3})\s*分?)?)/g;

function when(segment,stamp){
 const today=stamp.slice(0,10);
 let date=today;
 if(/前天|上周|上个月|去年|明天|后天|下周|以前|之前|那天/.test(segment))return {};
 if(/昨天/.test(segment))date=new Date(Date.parse(today)-86400000).toISOString().slice(0,10);
 const explicit=segment.match(/(?:(\d{4})年)?(\d{1,2})月(\d{1,2})[日号]/);
 if(explicit)date=(explicit[1]||today.slice(0,4))+"-"+explicit[2].padStart(2,"0")+"-"+explicit[3].padStart(2,"0");
 const times=[...segment.matchAll(timePattern)];
 if(times.length>1)return {date};
 const [clock]=times;
 if(!clock){
  const approximate=/\d+\s*点|早上|上午|中午|下午|傍晚|晚上|凌晨|昨|上次|小时[前后]|分钟[前后]|饭前|饭后/.test(segment);
  return date===today&&!explicit&&!approximate?{date,time:stamp.slice(11)}:{date};
 }
 let hours=number(clock[2]);
 if(/下午|傍晚|晚上/.test(clock[1]||"")&&hours<12)hours+=12;
 if(clock[1]==="凌晨"&&hours===12)hours=0;
 const minutes=clock[4]?30:number(clock[3]||clock[5]||"0");
 if(hours<0||hours>=24||minutes<0||minutes>=60)return {date};
 const time=[hours,minutes].map(n=>String(n).padStart(2,"0")).join(":");
 return date+"T"+time<=stamp?{date,time}:{date};
}

export function parseMamaVoiceNote(transcript,stamp,id){
 const entries=[];
 let incomplete=false;
 const sentences=transcript.normalize("NFKC").split(/(?:[。；;]+|[，,\s]*(?:然后|接着)[，,\s]*|[，,]\s*(?=(?:(?:今天|昨天)\s*)?(?:早上|上午|中午|下午|傍晚|晚上|凌晨|刚刚|刚才|现在|[0-9一二三四五六七八九十]{1,3}(?:点|:))))/).filter(part=>part.trim());
 for(const sentence of sentences){
  if(!/血压|高压|低压|血糖|吃|服药|服用|服了/.test(sentence))continue;
  if(/没吃|未服|没服|还没|没有吃|要吃|打算|如果|能不能|要不要|应该|可以|大概|好像|可能|记不清|左右|还是|是不是|吗|不是|改成|[?？]/.test(sentence)){
   incomplete=true;continue;
  }
  if(/血糖/.test(sentence)){
   const tags=[
    ["wake",/(?:早上|刚)?(?:醒来|起床|起来)/],
    ["before",/餐前|饭前|吃饭前/],
    ["after",/餐后|饭后|吃饭后|吃完饭后/],
   ].filter(([,pattern])=>pattern.test(sentence));
   const value=sentence.match(/血糖\s*(?:(?:早餐|午餐|晚餐)?(?:餐前|餐后|饭前|饭后)\s*)?(?:(?:是|为|测到)\s*)?[:：]?\s*(\d{1,2}(?:\.\d)?)(?![\d.])/);
   if(tags.length!==1||!value||/mg\s*\/\s*dl|毫克(?:每|\/)分升/i.test(sentence)){
    incomplete=true;continue;
   }
   const [phase,tag]=tags[0];
   const dateTime=when(sentence.replace(tag,""),stamp);
   const explicitlyMmol=/mmol\s*\/\s*l|毫摩尔(?:每|\/)升/i.test(sentence);
   if(!dateTime.time||(!explicitlyMmol&&Number(value[1])>35)){incomplete=true;continue;}
   entries.push({type:"glucose",...dateTime,value:value[1],phase,voice:id});
   continue;
  }
  const dateTime=when(sentence,stamp);
  if(!dateTime.time){incomplete=true;continue;}
  const pressure=sentence.match(/高压\s*(?:是|为|[:：])?\s*(\d{2,3})\s*[，,、\s]*低压\s*(?:是|为|[:：])?\s*(\d{2,3})/)
   ||sentence.match(/血压\s*(?:测到|是|为|[:：])?\s*(\d{2,3})\s*(?:[\/、，,比]|与)\s*(\d{2,3})/);
  const drugs=[...sentence.matchAll(/(?:吃了|服用了|服了)\s*([^\d，。！？、；]{1,25}?)\s*((?:\d+(?:\.\d+)?|半|[一二两三四五六七八九十])\s*(?:毫克|mg|片|粒|毫升|ml|克))/gi)];
  if(pressure){
   const [,sys,dia]=pressure;
   if(Number(sys)>Number(dia)&&Number(sys)<=350&&Number(dia)>=20&&Number(dia)<=250)
    entries.push({type:"bp",...dateTime,sys,dia,voice:id});
   else incomplete=true;
  }else if(/血压|高压|低压/.test(sentence))incomplete=true;
  for(const [,drug,dose] of drugs)entries.push({type:"med",...dateTime,drug:drug.trim(),dose,state:"已服",voice:id});
  if(/吃|服药|服用|服了/.test(sentence)&&drugs.length===0)incomplete=true;
 }
 return {entries:entries.slice(0,30),incomplete:incomplete||entries.length>30};
}

export async function transcribeCareVoice(db,env,id,today,wav,saveEntry,json){
 const now=Date.now();
 await db.prepare(`CREATE TABLE IF NOT EXISTS mama_voice_receipts(
  id TEXT PRIMARY KEY, stamp TEXT NOT NULL, state TEXT NOT NULL,
  entries INTEGER NOT NULL DEFAULT 0, attempted INTEGER NOT NULL
 )`).run();
 // Keep only short-lived request metadata for retries. Never store audio or the transcript.
 await db.prepare("DELETE FROM mama_voice_receipts WHERE attempted<?").bind(now-2*86400000).run();
 const lock=await db.prepare(`INSERT INTO mama_voice_receipts(id,stamp,state,attempted) VALUES(?,?,'processing',?)
  ON CONFLICT(id) DO UPDATE SET state='processing',attempted=excluded.attempted
  WHERE state='error' OR (state='processing' AND attempted<?)
  RETURNING stamp`).bind(id,today,now,now-90000).first();
 if(!lock){
  const row=await db.prepare("SELECT state,entries FROM mama_voice_receipts WHERE id=?").bind(id).first();
  return json({state:row?.state||"processing",entries:row?.entries||0});
 }
 let saved=0;
 const recordedDays=new Set();
 try{
  await db.prepare("CREATE TABLE IF NOT EXISTS mama_voice_note_usage(day TEXT PRIMARY KEY,n INTEGER)").run();
  const quota=await db.prepare("INSERT INTO mama_voice_note_usage VALUES(?,1) ON CONFLICT(day) DO UPDATE SET n=n+1 WHERE n<40 RETURNING n").bind(today.slice(0,10)).first();
  if(!quota)throw new Error("Daily limit");
  const response=await fetch("https://"+env.MAMA_QWEN_WORKSPACE_ID+".cn-beijing.maas.aliyuncs.com/compatible-mode/v1/chat/completions",{
   method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+env.MAMA_QWEN_API_KEY},
   body:JSON.stringify({model:"qwen3-asr-flash",stream:false,asr_options:{language:"zh",enable_itn:true},
    messages:[{role:"user",content:[{type:"input_audio",input_audio:{data:"data:audio/wav;base64,"+wav}}]}]}),
   signal:AbortSignal.timeout(28000)
  });
  if(!response.ok)throw new Error("Transcription failed");
  const text=(await response.json()).choices?.[0]?.message?.content;
  if(typeof text!=="string")throw new Error("No transcript");
  const parsed=parseMamaVoiceNote(text.trim().slice(0,2000),lock.stamp,id);
  for(const [index,entry] of parsed.entries.entries()){
   const result=await saveEntry(db,id+"-"+index,entry);
   if(result){
    saved++;
    recordedDays.add(entry.date);
   }else parsed.incomplete=true;
  }
  const state=saved?(parsed.incomplete?"partial":"saved"):"ignored";
  await db.prepare("UPDATE mama_voice_receipts SET state=?,entries=? WHERE id=?").bind(state,saved,id).run();
  return json({state,entries:saved,date:recordedDays.size===1?[...recordedDays][0]:undefined});
 }catch{
  await db.prepare("UPDATE mama_voice_receipts SET state='error',entries=? WHERE id=?").bind(saved,id).run();
  return json({state:"error",entries:saved});
 }
}
