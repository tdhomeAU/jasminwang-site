const tokenHash="d2cd3f08d15c3babbdf1b8aeceeeeb3f31a6cab515cc94de4b5e8f3e44aa8242";
const sampleHash="5fee62e23b8e75a499ea2f8980f14eb681769466733bb0f37b4431032709ec83";
const deadline=Date.parse("2026-12-01T02:08:15.000Z");
const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
async function hash(text){
 return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,"0")).join("");
}
export async function onRequest({request,env}){
 const url=new URL(request.url),token=request.headers.get("Authorization")?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
 if(url.hostname!=="feature-mama-voice-care-v1.jasminwang-site.pages.dev"||url.protocol!=="https:"||Date.now()>deadline||!token||await hash(token)!==tokenHash)return json({error:"not_found"},404);
 const db=env.MAMA_DB;
 if(!db||!env.MAMA_QWEN_API_KEY||!/^[\w-]{6,100}$/.test(env.MAMA_QWEN_WORKSPACE_ID||""))return json({error:"configuration"},503);
 if(request.method==="GET"){
  const row=await db.prepare("SELECT state,provider_code,usage_count FROM mama_family_voice WHERE id='replacement'").first();
  return json(row||{state:"ready"});
 }
 if(request.method!=="POST"||Number(request.headers.get("Content-Length"))!==647272)return json({error:"request"},400);
 const sample=await request.text();
 if(sample.length!==647272||await hash(sample)!==sampleHash)return json({error:"sample"},422);
 const lock=await db.prepare("INSERT INTO mama_family_voice(id,state) VALUES ('replacement','attempted') ON CONFLICT(id) DO NOTHING").run();
 if(lock.meta?.changes!==1)return json({error:"already_attempted"},409);
 try{
  const response=await fetch("https://dashscope.aliyuncs.com/api/v1/services/audio/tts/customization",{
   method:"POST",redirect:"manual",headers:{Authorization:"Bearer "+env.MAMA_QWEN_API_KEY,"Content-Type":"application/json"},
   body:JSON.stringify({model:"qwen-voice-enrollment",input:{action:"create",target_model:"qwen3.8-omni-flash-realtime",preferred_name:"jasmineDaily",language:"zh",audio:{data:"data:audio/mp4;base64,"+sample}},parameters:{voice_clone_mode:"normal"}}),
   signal:AbortSignal.timeout(55000)
  });
  const data=await response.json().catch(()=>null),voice=data?.output?.voice;
  if(!response.ok||typeof voice!=="string"||!/^qwen-omni-vc-[A-Za-z0-9_-]{1,100}$/.test(voice)){
   const value=data?.code||data?.error?.code;
   const code=typeof value==="string"&&/^[A-Za-z0-9_.-]{1,100}$/.test(value)?value:"HTTP_"+response.status;
   await db.prepare("UPDATE mama_family_voice SET state='failed',provider_code=? WHERE id='replacement'").bind(code).run();
   return json({state:"failed",provider_code:code},502);
  }
  const count=Number.isSafeInteger(data.usage?.count)?data.usage.count:null;
  await db.prepare("UPDATE mama_family_voice SET state='active',voice_id=?,usage_count=? WHERE id='replacement'").bind(voice,count).run();
  await db.prepare("UPDATE mama_family_voice SET state='active',voice_id=?,provider_code=NULL,usage_count=? WHERE id='family'").bind(voice,count).run();
  return json({state:"active",usage_count:count},201);
 }catch{return json({state:"attempted",error:"outcome_unknown"},502);}
}
