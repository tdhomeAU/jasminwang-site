function number(text){
 if(/^\d+$/.test(text))return Number(text);
 const digits="零一二三四五六七八九";
 const normalized=text.replace(/[〇两幺]/g,digit=>({"〇":"零","两":"二","幺":"一"})[digit]);
 if(/^[零一二三四五六七八九]+$/.test(normalized))return Number([...normalized].map(digit=>digits.indexOf(digit)).join(""));
 const scale=normalized.match(/^(?:([一二三四五六七八九])百)?(?:([一二三四五六七八九]?)十)?(零?[一二三四五六七八九])?$/);
 if(!scale)return NaN;
 const [,hundreds,tens,ones]=scale;
 if(hundreds&&tens===undefined&&ones&&!ones.startsWith("零"))return NaN;
 return (hundreds?digits.indexOf(hundreds)*100:0)+(tens===undefined?0:(tens?digits.indexOf(tens):1)*10)+(ones?digits.indexOf(ones.at(-1)):0);
}

const timePattern=/(?:(凌晨|早上|早晨|上午|中午|下午|傍晚|晚上)\s*)?([0-9零〇一二两三四五六七八九十]{1,3})(?:[:：](\d{2})|点(?:钟)?\s*(?:(半)|([0-9零〇一二两三四五六七八九十]{1,3})\s*分?)?)/g;
const quantity="[0-9零〇一二两三四五六七八九十百幺]{1,7}";
const readingLead="\\s*(?:(?:是|为|有|测到|量到|测得|量得|测的是|量的是|读数|:|，|,)\\s*)*";
const pressureValues=new RegExp("(?:高压|收缩压)"+readingLead+"("+quantity+")\\s*(?:毫米汞柱|mmHg)?[，,、。\\s]*[和及]?(?:低压|舒张压)"+readingLead+"("+quantity+")(?![0-9零〇一二两三四五六七八九十百幺.点])","i");
const pressureReversed=new RegExp("(?:低压|舒张压)"+readingLead+"("+quantity+")\\s*(?:毫米汞柱|mmHg)?[，,、。\\s]*[和及]?(?:高压|收缩压)"+readingLead+"("+quantity+")(?![0-9零〇一二两三四五六七八九十百幺.点])","i");
const pressureAcrossPause=new RegExp(pressureValues.source+"|"+pressureReversed.source,"gi");
const pressureRatio=new RegExp("血压"+readingLead+"("+quantity+")\\s*(?:/|比|杠|对|、|,|，|和|与|\\s)\\s*("+quantity+")(?![0-9零〇一二两三四五六七八九十百幺.点])");
const glucoseValue=new RegExp("血糖"+readingLead+"("+quantity+"(?:[.点]"+quantity+")?)");
const doseValue="(?:\\d+(?:\\.\\d+)?|"+quantity+"(?:[.点]"+quantity+")?|半)\\s*(?:毫克|毫升|微克|mg|ml|片|粒|克|单位|袋)";
const drugName="[\\p{Script=Han}A-Za-z][\\p{Script=Han}A-Za-z0-9·-]{0,29}?";
const doseFirst=new RegExp("(?:吃了|服用了|服了)\\s*("+doseValue+")\\s*(?:的)?("+drugName+")(?=[，,、。.!！；;\\s]|$)","iu");
const drugFirst=new RegExp("(?:吃了|服用了|服了)\\s*("+drugName+")[，,\\s]*("+doseValue+")","iu");

function decimal(text){
 const [whole,fraction]=text.split(/[.点]/);
 const value=number(whole);
 if(fraction===undefined)return String(value);
 return /^\d$|^[零〇一二两三四五六七八九]$/.test(fraction)?value+"."+number(fraction):"";
}

function when(segment,stamp){
 const today=stamp.slice(0,10);
 segment=segment.replace(/今早|今晨/g,"今天早上").replace(/昨早/g,"昨天早上").replace(/昨晚/g,"昨天晚上");
 let date=today;
 if(/前天|上周|上个月|去年|明天|后天|下周|以前|之前|那天/.test(segment))return {};
 if(/昨天/.test(segment))date=new Date(Date.parse(today)-86400000).toISOString().slice(0,10);
 const explicit=segment.match(/(?:(\d{4})年)?(\d{1,2})月(\d{1,2})[日号]/);
 if(explicit)date=(explicit[1]||today.slice(0,4))+"-"+explicit[2].padStart(2,"0")+"-"+explicit[3].padStart(2,"0");
 const times=[...segment.matchAll(timePattern)];
 if(times.length>1)return {date};
 const [clock]=times;
 if(!clock){
  const approximate=/\d+\s*点|早上|早晨|上午|中午|下午|傍晚|晚上|凌晨|昨|上次|小时[前后]|分钟[前后]|饭前|饭后/.test(segment);
  return date===today&&!explicit&&!approximate?{date,time:stamp.slice(11)}:{date};
 }
 let hours=number(clock[2]);
 if(/下午|傍晚|晚上/.test(clock[1]||"")&&hours<12)hours+=12;
 if(clock[1]==="凌晨"&&hours===12)hours=0;
 const minutes=clock[4]?30:number(clock[3]||clock[5]||"0");
 if(!Number.isInteger(hours)||!Number.isInteger(minutes)||hours<0||hours>=24||minutes<0||minutes>=60)return {date};
 const time=[hours,minutes].map(n=>String(n).padStart(2,"0")).join(":");
 return date+"T"+time<=stamp?{date,time}:{date};
}

export function parseMamaVoiceNote(transcript,stamp,id){
 const entries=[];
 let incomplete=false;
 const joined=transcript.normalize("NFKC")
  .replace(/(血压)[。；;]\s*(?=高压|低压|收缩压|舒张压)/g,"$1，")
  .replace(pressureAcrossPause,match=>match.replaceAll("。","，"));
 const sentences=joined.split(/[。；;]+|[，,\s]*(?:然后|接着)[，,\s]*/).filter(part=>part.trim());
 for(const raw of sentences){
  const sentence=raw.trim();
  const pressureSpoken=/血压|高压|低压|收缩压|舒张压/.test(sentence);
  const glucoseSpoken=/血糖/.test(sentence);
  const medsSpoken=/吃了|服药|服用|服了/.test(sentence);
  if(!pressureSpoken&&!glucoseSpoken&&!medsSpoken)continue;
  if(/没吃|未服|没服|还没|没有吃|要吃|打算|如果|能不能|要不要|应该|可以|大概|好像|可能|记不清|左右|还是|是不是|吗|不是|改成|[?？]/.test(sentence)){
   incomplete=true;continue;
  }
  if(glucoseSpoken){
   const tags=[
    ["wake",/(?:早上|刚)?(?:醒来|起床|起来)/],
    ["before",/(?:早餐|午餐|晚餐)前|餐前|吃饭前|饭前/],
    ["after",/(?:早餐|午餐|晚餐)后|餐后|吃完饭后|吃饭后|饭后/],
   ].filter(([,pattern])=>pattern.test(sentence));
   if(pressureSpoken||tags.length!==1||/mg\s*\/\s*dl|毫克(?:每|\/)分升/i.test(sentence)){
    incomplete=true;continue;
   }
   const [phase,tag]=tags[0];
   const tagged=sentence.replace(tag,"");
   const reading=tagged.match(glucoseValue);
   if(!reading){incomplete=true;continue;}
   const value=decimal(reading[1]);
   const dateTime=when(tagged.replace(reading[0],""),stamp);
   const explicitlyMmol=/mmol\s*\/\s*l|毫摩尔(?:每|\/)升/i.test(sentence);
   if(!dateTime.time||!/^\d{1,2}(?:\.\d)?$/.test(value)||Number(value)<=0||(!explicitlyMmol&&Number(value)>35)){
    incomplete=true;continue;
   }
   entries.push({type:"glucose",...dateTime,value,phase,voice:id});
   continue;
  }
  const reversed=sentence.match(pressureReversed);
  const pressure=sentence.match(pressureValues)||sentence.match(pressureRatio)||reversed;
  if(pressure){
   const sys=number(pressure===reversed?pressure[2]:pressure[1]),dia=number(pressure===reversed?pressure[1]:pressure[2]);
   const remainder=sentence.replace(pressure[0],"");
   const dateTime=when(remainder,stamp);
   if(!/(?:高压|低压|收缩压|舒张压)[\s,，:是为]*[0-9一二三四五六七八九十百]|血压[\s,，:是为]*[0-9一二三四五六七八九十百]/.test(remainder)&&
      dateTime.time&&sys>dia&&sys<=350&&dia>=20&&dia<=250)
    entries.push({type:"bp",...dateTime,sys:String(sys),dia:String(dia),voice:id});
   else incomplete=true;
  }else if(pressureSpoken)incomplete=true;
  if(medsSpoken){
   const forward=sentence.match(drugFirst),reverse=sentence.match(doseFirst);
   const match=forward||reverse;
   if(!match){if(/药|服/.test(sentence))incomplete=true;continue;}
   const [drug,dose]=forward?[match[1],match[2]]:[match[2],match[1]];
   if(/^(?:面包|蛋糕|饼干|水果|苹果)$/.test(drug))continue;
   const rest=sentence.replace(match[0],"");
   const dateTime=when(rest,stamp);
   if(!dateTime.time||/吃了|服用|服了/.test(rest)||/^(?:药|降压药|血压药|降糖药|这种药|那个药|降压片|药片)$/.test(drug)||
      (reverse&&/^吃/.test(match[0])&&!/药|毫克|微克|mg/i.test(match[0]))){
    incomplete=true;continue;
   }
   entries.push({type:"med",...dateTime,drug,dose,state:"已服",voice:id});
  }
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
  const state=saved?(parsed.incomplete?"partial":"saved"):parsed.incomplete?"incomplete":"ignored";
  await db.prepare("UPDATE mama_voice_receipts SET state=?,entries=? WHERE id=?").bind(state,saved,id).run();
  return json({state,entries:saved,date:recordedDays.size===1?[...recordedDays][0]:undefined});
 }catch{
  await db.prepare("UPDATE mama_voice_receipts SET state='error',entries=? WHERE id=?").bind(saved,id).run();
  return json({state:"error",entries:saved});
 }
}
