import test from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../functions/api/mama/[[path]].js";
import { parseMamaVoiceNote } from "../src/mama-voice-note.js";
import { buildMamaHighlights } from "../src/mama-summary.js";

const base="https://example.test";
const invoke=(path,method="GET",body=undefined,env={},cookie=undefined)=>{
 const opts={method,headers:{"Origin":base}};
 if(cookie)opts.headers.Cookie=cookie;
 if(body!==undefined){opts.body=JSON.stringify(body);opts.headers["Content-Type"]="application/json";}
 return onRequest({request:new Request(base+"/api/mama/"+path,opts),env});
};
const testDb={prepare(){return{bind(){return this;},async run(){return{success:true};},async first(){return{n:0};},async all(){return{results:[]};}};}};

test("seven-day highlights compare the same time window across days and separate recurring peaks",()=>{
 const records=[
  ["15","07:00",153],["15","18:00",132],["17","07:10",157],["17","18:30",140],
  ["19","07:00",141],["19","07:30",145],["19","20:00",130],
  ["21","07:00",147],["21","18:00",133]
 ].map(([day,time,sys])=>{
  const date="2026-12-"+day;
  return {kind:"vitals",created_at:new Date(date+"T"+time+":00+08:00").toISOString(),content:{entry:{date,time,sys,dia:76}}};
 });
 const highlights=Object.fromEntries(buildMamaHighlights(records,"2026-12-21").map(({label,detail})=>[label,detail]));
 assert.match(highlights["高点出现的时间"],/其中 4 天在 06:00–09:00/);
 assert.match(highlights["这几天的变化"],/近 3 天 145，前 4 天 155，低了 10/);
 assert.match(highlights["过去七天"],/4 天，9 次/);
 const sparse=buildMamaHighlights(records.slice(0,2),"2026-12-21");
 assert.equal(sparse.some(({label})=>label==="高点出现的时间"),false);
 assert.match(sparse.find(({label})=>label==="这几天的变化").detail,/暂时难判断/);
});

test("voice measurements accept natural Mandarin numbers and keep readings attached to their times",()=>{
 const stamp="2026-12-21T14:30";
 const read=text=>parseMamaVoiceNote(text,stamp,"test");
 assert.deepEqual(read("今早四点，量了血压，高压是一百四十二。低压八十。").entries,
  [{type:"bp",date:"2026-12-21",time:"04:00",sys:"142",dia:"80",voice:"test"}]);
 assert.deepEqual(read("刚才低压八十二，高压一三六。").entries,
  [{type:"bp",date:"2026-12-21",time:"14:30",sys:"136",dia:"82",voice:"test"}]);
 assert.deepEqual(read("早上六点量了血压。高压一百三十六，低压八十二。"),
  {entries:[{type:"bp",date:"2026-12-21",time:"06:00",sys:"136",dia:"82",voice:"test"}],incomplete:false});
 assert.deepEqual(read("昨天晚上九点半的血压一百零六比七十三。").entries,
  [{type:"bp",date:"2026-12-20",time:"21:30",sys:"106",dia:"73",voice:"test"}]);
 assert.deepEqual(read("上午八点服用了一片缬沙坦。午餐后血糖六点五。").entries,[
  {type:"med",date:"2026-12-21",time:"08:00",drug:"缬沙坦",dose:"一片",state:"已服",voice:"test"},
  {type:"glucose",date:"2026-12-21",time:"14:30",value:"6.5",phase:"after",voice:"test"}
 ]);
 assert.deepEqual(read("高压135低压80。高压138低压83。").entries.map(row=>row.sys),["135","138"]);
 assert.deepEqual(read("刚才吃了两片面包。"),{entries:[],incomplete:false});
 for(const text of ["刚才高压一百三十六","血压大概136比82","早上九点低压82高压一百四"]){
  assert.deepEqual(read(text),{entries:[],incomplete:true});
 }
});

test("home audio speaks the daily peak and groups 06:00 into the next three-hour period",async t=>{
 const host="https://feature-mama-voice-care-v1.jasminwang-site.pages.dev";
 const rows=[
  ["20","05:00","150"],["20","06:00","130"],["21","05:59","152"],["21","06:00","140"]
 ].map(([day,time,sys])=>{
  const date="2026-12-"+day;
  return {kind:"vitals",created_at:new Date(date+"T"+time+":00+08:00").toISOString(),
   content:JSON.stringify({entry:{date,time,sys,dia:"80"},text:"This full note must stay out of speech"})};
 });
 const env={MAMA_QWEN_API_KEY:"test-key",MAMA_QWEN_WORKSPACE_ID:"ws-test123",MAMA_SESSION_SECRET:"test-secret",MAMA_DB:{
  prepare(){return {bind(){return this;},async all(){return {results:rows};},async first(){return {n:1};},async run(){}};}
 }};
 t.mock.method(globalThis,"fetch",async (url,options)=>{
  assert.match(String(url),/\.maas\.aliyuncs\.com\//);
  assert.equal(options.headers["X-DashScope-SSE"],"enable");
  const {input}=JSON.parse(options.body);
  assert.match(input.text,/当天最高血压，5点59分，高压152，低压80/);
  assert.match(input.text,/清晨3点到6点的平均高压最高，约151/);
  assert.doesNotMatch(input.text,/full note/);
  return new Response('data: {"output":{"audio":{"data":"AAE="}}}\n\ndata: {"output":{"audio":{"data":"AgM="}}}\n\ndata: {"output":{"finish_reason":"stop"}}\n\n');
 });
 const endpoint=host+"/api/mama/summary-audio?end=2026-12-21";
 const response=await onRequest({request:new Request(endpoint),env});
 assert.equal(response.status,200);
 assert.equal(response.headers.get("Content-Type"),"audio/wav");
 const audio=new Uint8Array(await response.arrayBuffer());
 assert.equal(new TextDecoder().decode(audio.slice(0,4)),"RIFF");
 assert.equal(new DataView(audio.buffer).getUint32(24,true),24000);
 assert.deepEqual([...audio.slice(44)],[0,1,2,3]);
 const foreign=await onRequest({request:new Request(endpoint,{headers:{"Sec-Fetch-Site":"cross-site"}}),env});
 assert.equal(foreign.status,403);
 const streamed=await onRequest({request:new Request(endpoint+"&stream=1"),env});
 assert.equal(streamed.headers.get("Content-Type"),"application/octet-stream");
 const reader=streamed.body.getReader();
 assert.deepEqual([...(await reader.read()).value],[0,1]);
 assert.deepEqual([...(await reader.read()).value],[2,3]);
 assert.equal((await reader.read()).done,true);
});

test("a configured summary voice streams from its own model and falls back when unavailable",async t=>{
 const voice="qwen-audio-3.1-tts-flash-test-example";
 const endpoints=[];
 const env={MAMA_QWEN_API_KEY:"test-key",MAMA_QWEN_WORKSPACE_ID:"ws-test123",MAMA_SESSION_SECRET:"test-secret",MAMA_DB:{
  prepare(sql){return {bind(){return this;},async all(){return {results:[]};},
   async first(){return sql.includes("mama_family_voice")?{voice_id:voice}:{n:1};},async run(){}};}
 }};
 let rejectClone=false;
 t.mock.method(globalThis,"fetch",async (url,options)=>{
  const {model,input}=JSON.parse(options.body);
  endpoints.push(model);
  if(model==="qwen-audio-3.1-tts-flash"){
   assert.match(String(url),/SpeechSynthesizer$/);
   assert.deepEqual(input,{voice,format:"pcm",sample_rate:24000,language_hints:["zh"],text:"暂无重点记录。"});
   if(rejectClone)return Response.json({code:"ServiceUnavailable"},{status:503});
  }
  return new Response('data: {"output":{"audio":{"data":"AAE="}}}\n\ndata: {"output":{"finish_reason":"stop"}}\n\n');
 });
 const request=new Request("https://feature-mama-voice-care-v1.jasminwang-site.pages.dev/api/mama/summary-audio?end=2026-12-21&stream=1");
 const custom=await onRequest({request,env});
 assert.equal(custom.headers.get("X-Mama-Summary-Voice"),"jasmin");
 assert.deepEqual([...new Uint8Array(await custom.arrayBuffer())],[0,1]);
 rejectClone=true;
 const fallback=await onRequest({request,env});
 assert.equal(fallback.headers.get("X-Mama-Summary-Voice"),"standard");
 assert.deepEqual([...new Uint8Array(await fallback.arrayBuffer())],[0,1]);
 assert.deepEqual(endpoints,["qwen-audio-3.1-tts-flash","qwen-audio-3.1-tts-flash","qwen3-tts-flash"]);
});

test("empty setup reports unauthenticated without exposing private records",async()=>{
 const response=await invoke("auth");
 assert.equal(response.status,200);
 assert.deepEqual(await response.json(),{authenticated:false,role:null,ready:false,familyLoginReady:false});
});

test("login fails closed until the shared household password and database are configured",async()=>{
 const response=await invoke("auth","POST",{password:"example-not-a-real-secret",consent:true});
 assert.equal(response.status,503);
});

test("one shared household password authenticates members with full private access",async()=>{
 const env={MAMA_DB:testDb,MAMA_SESSION_SECRET:"test-session-secret-01234567890123456789",MAMA_MOTHER_PASSWORD:"example-not-a-real-secret",MAMA_QWEN_API_KEY:"test-key",MAMA_QWEN_WORKSPACE_ID:"ws-test123",CF_PAGES_BRANCH:"feature-mama-voice-care-v1"};
 const login=await invoke("auth","POST",{password:"example-not-a-real-secret",consent:true},env);
 assert.equal(login.status,200);
 assert.deepEqual(await login.json(),{ok:true,role:"member"});
 const cookie=login.headers.get("Set-Cookie").split(";")[0];
 const session=await invoke("auth","GET",undefined,env,cookie);
 assert.deepEqual(await session.json(),{authenticated:true,role:"member",ready:true,familyLoginReady:true});
 const saved=await invoke("records","POST",{kind:"feeling",text:"虚构测试：今天精神不错"},env,cookie);
 assert.equal(saved.status,201);
});

test("guest can enter voice chat without gaining health-record access",async()=>{
 const env={MAMA_DB:testDb,MAMA_SESSION_SECRET:"test-session-secret-01234567890123456789",MAMA_QWEN_API_KEY:"test-key",MAMA_QWEN_WORKSPACE_ID:"ws-test123"};
 const missingConsent=await invoke("auth","POST",{action:"guest"},env);
 assert.equal(missingConsent.status,400);
 const login=await invoke("auth","POST",{action:"guest",consent:true},env);
 assert.equal(login.status,200);
 assert.deepEqual(await login.json(),{ok:true,role:"guest"});
 const cookie=login.headers.get("Set-Cookie").split(";")[0];
 const session=await invoke("auth","GET",undefined,env,cookie);
 assert.deepEqual(await session.json(),{authenticated:true,role:"guest",ready:true,familyLoginReady:false});
 const records=await invoke("records","GET",undefined,env,cookie);
 assert.equal(records.status,403);
 const save=await invoke("records","POST",{kind:"feeling",text:"虚构测试"},env,cookie);
 assert.equal(save.status,403);
 const memory=await invoke("memory","GET",undefined,env,cookie);
 assert.equal(memory.status,403);
 const saveMemory=await invoke("memory","POST",{kind:"preference",content:"虚构资料",confirmed:true},env,cookie);
 assert.equal(saveMemory.status,403);
 const archive=await invoke("archive","POST",{text:"虚构的妈妈口述"},env,cookie);
 assert.equal(archive.status,403);
});

test("only a family member can save confirmed companion memory",async()=>{
 const env={MAMA_DB:testDb,MAMA_SESSION_SECRET:"test-session-secret-01234567890123456789",MAMA_MOTHER_PASSWORD:"example-not-a-real-secret",MAMA_QWEN_API_KEY:"test-key",MAMA_QWEN_WORKSPACE_ID:"ws-test123"};
 const login=await invoke("auth","POST",{password:"example-not-a-real-secret"},env);
 const cookie=login.headers.get("Set-Cookie").split(";")[0];
 const unconfirmed=await invoke("memory","POST",{kind:"life_story",content:"虚构的童年故事"},env,cookie);
 assert.equal(unconfirmed.status,422);
 const saved=await invoke("memory","POST",{kind:"life_story",content:"虚构的童年故事",confirmed:true},env,cookie);
 assert.equal(saved.status,201);
 assert.equal((await saved.json()).item.kind,"life_story");
 const listed=await invoke("memory","GET",undefined,env,cookie);
 assert.equal(listed.status,200);
 const deleted=await invoke("memory","DELETE",{id:"test-memory-id"},env,cookie);
 assert.equal(deleted.status,200);
 const invalid=await invoke("memory","POST",null,env,cookie);
 assert.equal(invalid.status,422);
});

test("family chat archive stores only recognized text and supports deletion",async()=>{
 const env={MAMA_DB:testDb,MAMA_SESSION_SECRET:"test-session-secret-01234567890123456789",MAMA_MOTHER_PASSWORD:"example-not-a-real-secret",MAMA_QWEN_API_KEY:"test-key",MAMA_QWEN_WORKSPACE_ID:"ws-test123",CF_PAGES_BRANCH:"feature-mama-voice-care-v1"};
 const login=await invoke("auth","POST",{password:"example-not-a-real-secret"},env);
 const cookie=login.headers.get("Set-Cookie").split(";")[0];
 const saved=await invoke("archive","POST",{text:"虚构测试：我喜欢在阳台养花"},env,cookie);
 assert.equal(saved.status,201);
 assert.equal((await saved.json()).item.source,"mama_voice_transcript");
 const listed=await invoke("archive","GET",undefined,env,cookie);
 assert.equal(listed.status,200);
 const deleted=await invoke("archive","DELETE",{id:"fake-archive-id"},env,cookie);
 assert.equal(deleted.status,200);
 const tooLong=await invoke("archive","POST",{text:"字".repeat(2001)},env,cookie);
 assert.equal(tooLong.status,422);
});

test("request-time archive schema setup is blocked outside the Preview branch",async()=>{
 const env={MAMA_DB:testDb,MAMA_SESSION_SECRET:"test-session-secret-01234567890123456789",MAMA_MOTHER_PASSWORD:"example-not-a-real-secret",MAMA_QWEN_API_KEY:"test-key",MAMA_QWEN_WORKSPACE_ID:"ws-test123",CF_PAGES_BRANCH:"main"};
 const login=await invoke("auth","POST",{password:"example-not-a-real-secret"},env);
 const cookie=login.headers.get("Set-Cookie").split(";")[0];
 const response=await invoke("archive","GET",undefined,env,cookie);
 assert.equal(response.status,503);
});

test("records cannot be accessed without authenticated signed cookie",async()=>{
 const response=await invoke("records");
 assert.equal(response.status,401);
});

test("daily water amounts and feeling ratings require explicit confirmation and valid values",async()=>{
 const env={MAMA_DB:testDb,MAMA_SESSION_SECRET:"test-session-secret-01234567890123456789",MAMA_MOTHER_PASSWORD:"example-not-a-real-secret",MAMA_QWEN_API_KEY:"test-key",MAMA_QWEN_WORKSPACE_ID:"ws-test123"};
 const login=await invoke("auth","POST",{password:env.MAMA_MOTHER_PASSWORD},env);
 const cookie=login.headers.get("Set-Cookie").split(";")[0];
 const save=body=>invoke("records","POST",body,env,cookie);
 for(const body of [
  {kind:"water",millilitres:250},
  {kind:"water",millilitres:0,confirmed:true},
  {kind:"water",millilitres:"250",confirmed:true},
  {kind:"feeling",rating:2,text:"还可以"},
  {kind:"feeling",rating:4,text:"未知",confirmed:true},
 ]){
  assert.equal((await save(body)).status,422);
 }
 const requestId="12345678-9012-3456-7890-123456789012";
 const water=await save({kind:"water",millilitres:250,confirmed:true,requestId});
 assert.equal(water.status,201);
 const {record}=await water.json();
 assert.equal(record.id,"water-"+requestId);
 assert.equal(record.content.millilitres,250);
 const feeling=await save({kind:"feeling",rating:2,text:"还可以",confirmed:true});
 assert.equal(feeling.status,201);
 assert.equal((await feeling.json()).record.content.rating,2);
 assert.equal((await invoke("records?view=trends")).status,401);
 const guest=await invoke("auth","POST",{action:"guest",consent:true},env);
 const guestCookie=guest.headers.get("Set-Cookie").split(";")[0];
 assert.equal((await invoke("records?view=trends","GET",undefined,env,guestCookie)).status,403);
 const trends=await invoke("records?view=trends","GET",undefined,env,cookie);
 assert.equal(trends.status,200);
 assert.deepEqual((await trends.json()).days,[]);
});

test("realtime model access cannot be used anonymously",async()=>{
 const response=await invoke("sdp","POST",{fake:true});
 assert.equal(response.status,401);
});

test("guest SDP exchange proxies the official Beijing WebRTC endpoint without exposing the key",async t=>{
 const env={MAMA_DB:testDb,MAMA_SESSION_SECRET:"test-session-secret-01234567890123456789",MAMA_QWEN_API_KEY:"server-only-test-key",MAMA_QWEN_WORKSPACE_ID:"ws-test123"};
 const login=await invoke("auth","POST",{action:"guest",consent:true},env);
 const cookie=login.headers.get("Set-Cookie").split(";")[0];
 const offer="v=0\r\n"+"o=- 123456789 2 IN IP4 127.0.0.1\r\n".repeat(8);
 let forwarded;
 t.mock.method(globalThis,"fetch",async(url,options)=>{
  forwarded={url:String(url),options};
  return new Response("v=0\r\nanswer-sdp\r\n",{status:200,headers:{"Content-Type":"application/sdp"}});
 });
 const response=await onRequest({request:new Request(base+"/api/mama/sdp",{
  method:"POST",headers:{Origin:base,Cookie:cookie,"Content-Type":"application/sdp"},body:offer
 }),env});
 assert.equal(response.status,200);
 assert.equal(response.headers.get("Content-Type"),"application/sdp");
 assert.equal(await response.text(),"v=0\r\nanswer-sdp\r\n");
 assert.equal(forwarded.url,"https://ws-test123.cn-beijing.maas.aliyuncs.com/api/v1/webrtc/realtime?model=qwen3.8-omni-flash-realtime");
 assert.equal(forwarded.options.method,"POST");
 assert.equal(forwarded.options.headers.Authorization,"Bearer server-only-test-key");
 assert.equal(forwarded.options.headers["Content-Type"],"application/sdp");
 assert.equal(forwarded.options.body,offer);
});

test("unsupported realtime model IDs are rejected before contacting the provider",async t=>{
 const env={MAMA_DB:testDb,MAMA_SESSION_SECRET:"test-session-secret-01234567890123456789",MAMA_QWEN_API_KEY:"server-only-test-key",MAMA_QWEN_WORKSPACE_ID:"ws-test123",MAMA_QWEN_MODEL_ID:"arbitrary-model"};
 const login=await invoke("auth","POST",{action:"guest",consent:true},env);
 const cookie=login.headers.get("Set-Cookie").split(";")[0];
 let called=false;
 t.mock.method(globalThis,"fetch",async()=>{called=true;return new Response("unexpected");});
 const response=await onRequest({request:new Request(base+"/api/mama/sdp",{method:"POST",headers:{Origin:base,Cookie:cookie,"Content-Type":"application/sdp"},body:"v=0\r\n"+"o=- 123456789 2 IN IP4 127.0.0.1\r\n".repeat(8)}),env});
 assert.equal(response.status,503);
 assert.equal(called,false);
});

test("only the family Preview on Qwen Omni receives the configured cloned voice",async t=>{
 const voice="qwen-omni-vc-localtest-voice-20261201000000000-aaaa";
 const env={MAMA_DB:testDb,MAMA_SESSION_SECRET:"test-session-secret-01234567890123456789",MAMA_MOTHER_PASSWORD:"example-not-a-real-secret",MAMA_QWEN_API_KEY:"server-only-test-key",MAMA_QWEN_WORKSPACE_ID:"ws-test123",MAMA_QWEN_FAMILY_VOICE:voice};
 const family="https://feature-mama-voice-care-v1.jasminwang-site.pages.dev";
 const cookieFor=async body=>(await invoke("auth","POST",body,env)).headers.get("Set-Cookie").split(";")[0];
 const member=await cookieFor({password:env.MAMA_MOTHER_PASSWORD});
 const guest=await cookieFor({action:"guest",consent:true});
 t.mock.method(globalThis,"fetch",async()=>new Response("v=0\r\nanswer-sdp"));
 const sdp=(host,cookie,settings=env)=>onRequest({env:settings,request:new Request(host+"/api/mama/sdp",{
  method:"POST",headers:{Origin:host,Cookie:cookie},body:"v=0\r\n"+"o=- 123456789 2 IN IP4 127.0.0.1\r\n".repeat(8)
 })});
 const enabled=await sdp(family,member);
 assert.equal(enabled.headers.get("X-Mama-Family-Voice"),voice);
 assert.equal(enabled.headers.get("X-Mama-Realtime-Model"),"qwen3.8-omni-flash-realtime");
 assert.equal((await sdp(family,guest)).headers.get("X-Mama-Family-Voice"),null);
 assert.equal((await sdp(base,member)).headers.get("X-Mama-Family-Voice"),null);
 assert.equal((await sdp(family,member,{...env,MAMA_QWEN_MODEL_ID:"qwen-audio-3.1-realtime-flash"})).headers.get("X-Mama-Family-Voice"),null);
 assert.equal((await sdp(family,member,{...env,MAMA_QWEN_FAMILY_VOICE:"invalid voice"})).headers.get("X-Mama-Family-Voice"),null);
});

test("provider free-tier exhaustion is reported separately from a generic connection error",async t=>{
 const env={MAMA_DB:testDb,MAMA_SESSION_SECRET:"test-session-secret-01234567890123456789",MAMA_QWEN_API_KEY:"server-only-test-key",MAMA_QWEN_WORKSPACE_ID:"ws-test123"};
 const login=await invoke("auth","POST",{action:"guest",consent:true},env);
 const cookie=login.headers.get("Set-Cookie").split(";")[0];
 t.mock.method(globalThis,"fetch",async()=>Response.json({code:"AllocationQuota.FreeTierOnly",message:"provider-only details"},{status:403}));
 const response=await onRequest({request:new Request(base+"/api/mama/sdp",{
  method:"POST",headers:{Origin:base,Cookie:cookie,"Content-Type":"application/sdp"},
  body:"v=0\r\n"+"o=- 123456789 2 IN IP4 127.0.0.1\r\n".repeat(8)
 }),env});
 assert.equal(response.status,403);
 const body=await response.json();
 assert.match(body.error,/免费额度已用完/);
 assert.doesNotMatch(body.error,/provider-only/);
});

test("daily voice connection guard allows up to 30 successful connections and then blocks",async t=>{
 const atLimitDb={prepare(){return{bind(){return this;},async first(){return{n:30};},async run(){return{success:true};},async all(){return{results:[]};}};}};
 const env={MAMA_DB:atLimitDb,MAMA_SESSION_SECRET:"test-session-secret-01234567890123456789",MAMA_QWEN_API_KEY:"server-only-test-key",MAMA_QWEN_WORKSPACE_ID:"ws-test123"};
 const login=await invoke("auth","POST",{action:"guest",consent:true},env);
 const cookie=login.headers.get("Set-Cookie").split(";")[0];
 let providerCalled=false;
 t.mock.method(globalThis,"fetch",async()=>{providerCalled=true;return new Response("unexpected");});
 const offer="v=0\r\n"+"o=- 123456789 2 IN IP4 127.0.0.1\r\n".repeat(8);
 const response=await onRequest({request:new Request(base+"/api/mama/sdp",{method:"POST",headers:{Origin:base,Cookie:cookie,"Content-Type":"application/sdp"},body:offer}),env});
 assert.equal(response.status,429);
 assert.match((await response.json()).error,/保护上限/);
 assert.equal(providerCalled,false);
});

test("cross-origin API posts are rejected",async()=>{
 const response=await onRequest({request:new Request(base+"/api/mama/auth",{
  method:"POST",headers:{Origin:"https://attacker.example","Content-Type":"application/json"},
  body:JSON.stringify({password:"whatever"})}),env:{}});
 assert.equal(response.status,403);
});

test("unrecognized API route remains private",async()=>{
 const response=await invoke("export");
 assert.equal(response.status,401);
});


test("review narration synthesizes only structured report records from the matching date windows",async t=>{
 const queries=[];
 const rows=[
  {type:"bp",date:"2026-12-10",time:"03:00",sys:"150",dia:"78"},
  {type:"bp",date:"2026-12-21",time:"03:00",sys:"140",dia:"70"},
  {type:"med",date:"2026-12-21",time:"17:00",drug:"沙库",dose:"UNVERIFIED_DOSE",state:"已服"}
 ].map(entry=>({kind:entry.type==="bp"?"vitals":"medication_taken",created_at:entry.date+"T00:00:00.000Z",content:JSON.stringify({entry,text:"PRIVATE_NOTE"})}));
 const env={MAMA_QWEN_API_KEY:"test-key",MAMA_QWEN_WORKSPACE_ID:"ws-test123",MAMA_SESSION_SECRET:"test-secret",MAMA_DB:{
  prepare(sql){let args=[];return {
   bind(...values){args=values;return this;},
   async all(){queries.push(args);return {results:rows.filter(r=>r.created_at>=args[0]&&r.created_at<args[1])};},
   async first(){return {n:1};},async run(){}
  };}
 }};
 const texts=[];
 t.mock.method(globalThis,"fetch",async (_,options)=>{
  const {input}=JSON.parse(options.body);texts.push(input.text);
  assert.doesNotMatch(input.text,/UNVERIFIED_DOSE|PRIVATE_NOTE/);
  return new Response('data: {"output":{"audio":{"data":"AAE="}}}\n\ndata: {"output":{"finish_reason":"stop"}}\n\n');
 });
 const endpoint="https://feature-mama-voice-care-v1.jasminwang-site.pages.dev/api/mama/summary-audio?kind=review&end=2026-12-21";
 const full=await onRequest({request:new Request(endpoint+"&stream=1"),env});
 assert.equal(full.status,200);assert.deepEqual([...new Uint8Array(await full.arrayBuffer())],[0,1]);
 assert.equal(queries[0][0],"2026-12-07T16:00:00.000Z");
 assert.match(texts[0],/平均高压分别是150和140/);
 assert.match(texts[0],/逐日对照/);
 const partial=await onRequest({request:new Request(endpoint+"&partial=1"),env});
 assert.equal(partial.status,200);assert.equal(partial.headers.get("Content-Type"),"audio/wav");
 assert.equal(queries[1][0],"2026-12-14T16:00:00.000Z");
 assert.match(texts[1],/只看最近七天/);assert.doesNotMatch(texts[1],/平均高压分别/);
 const foreign=await onRequest({request:new Request(endpoint,{headers:{"Sec-Fetch-Site":"cross-site"}}),env});
 assert.equal(foreign.status,403);
});
