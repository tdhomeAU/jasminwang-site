// Temporary, single-use route for the approved Preview audio sample.
const preview="feature-mama-voice-care-v1.jasminwang-site.pages.dev";
const deadline=Date.parse("2026-12-01T00:53:27.000Z");
const tokenHash="612d7dcc4f5603f26a0348b9f219d66b075cbd45ba016594734eff1a910379ef";
const sampleHash="b9e7ff898373feee78d65e2fd9d64ae4009b8c4956f80c05e04cbe53dfa70155";
const sampleBytes=1512044;
const model="qwen3.8-omni-flash-realtime";
const voiceId=/^qwen-omni-vc-[A-Za-z0-9_-]{1,100}$/;
const table=`CREATE TABLE IF NOT EXISTS mama_family_voice (
 id TEXT PRIMARY KEY, voice_id TEXT,
 state TEXT NOT NULL CHECK (state IN ('attempted','active','failed')),
 provider_code TEXT, usage_count INTEGER
)`;
const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
async function hash(data){
 return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data)),byte=>byte.toString(16).padStart(2,"0")).join("");
}
function equal(actual,expected){
 let mismatch=0;
 for(let i=0;i<expected.length;i++)mismatch|=actual.charCodeAt(i)^expected.charCodeAt(i);
 return mismatch===0;
}
function dataUri(buffer){
 const bytes=new Uint8Array(buffer), pieces=[];
 for(let i=0;i<bytes.length;i+=16000)pieces.push(String.fromCharCode(...bytes.subarray(i,i+16000)));
 return "data:audio/wav;base64,"+btoa(pieces.join(""));
}
export async function onRequest({request,env}){
 const host=new URL(request.url);
 const token=request.headers.get("Authorization")?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
 if(host.hostname!==preview||host.protocol!=="https:"||Date.now()>deadline||!token||
  !equal(await hash(new TextEncoder().encode(token)),tokenHash))return json({error:"not_found"},404);
 const db=env.MAMA_DB, workspace=env.MAMA_QWEN_WORKSPACE_ID;
 if(!db||!env.MAMA_QWEN_API_KEY||!/^[a-zA-Z0-9_-]{6,100}$/.test(workspace||"")||
  (env.MAMA_QWEN_MODEL_ID&&env.MAMA_QWEN_MODEL_ID!==model))return json({error:"preview_voice_configuration"},503);
 await db.prepare(table).run();
 if(request.method==="GET"){
  const row=await db.prepare("SELECT state, provider_code, usage_count FROM mama_family_voice WHERE id='family'").first();
  return json(row||{state:"ready"});
 }
 if(request.method!=="POST")return json({error:"method"},405);
 if(request.headers.get("Content-Type")!=="audio/wav"||Number(request.headers.get("Content-Length"))!==sampleBytes){
  return json({error:"sample_format"},422);
 }
 const sample=await request.arrayBuffer();
 if(sample.byteLength!==sampleBytes||!equal(await hash(sample),sampleHash))return json({error:"sample_mismatch"},422);
 const reservation=await db.prepare("INSERT INTO mama_family_voice(id,state) VALUES ('family','attempted') ON CONFLICT(id) DO NOTHING").run();
 if(reservation.meta?.changes!==1)return json({error:"already_attempted"},409);
 try{
  const provider=await fetch("https://"+workspace+".cn-beijing.maas.aliyuncs.com/api/v1/services/audio/tts/customization",{
   method:"POST",
   redirect:"error",
   headers:{Authorization:"Bearer "+env.MAMA_QWEN_API_KEY,"Content-Type":"application/json"},
   body:JSON.stringify({
    model:"qwen-voice-enrollment",
    input:{action:"create",target_model:model,preferred_name:"mamaFamily",language:"zh",audio:{data:dataUri(sample)}},
    parameters:{voice_clone_mode:"normal"}
   }),
   signal:AbortSignal.timeout(55000)
  });
  const result=await provider.json().catch(()=>null);
  if(!provider.ok){
   const received=result?.code||result?.error?.code;
   const code=typeof received==="string"&&/^[A-Za-z0-9_.-]{1,100}$/.test(received)?received:"HTTP_"+provider.status;
   await db.prepare("UPDATE mama_family_voice SET state='failed', provider_code=? WHERE id='family'").bind(code).run();
   return json({state:"failed",provider_code:code},502);
  }
  const voice=result?.output?.voice;
  if(typeof voice!=="string"||!voiceId.test(voice))return json({state:"attempted",error:"unexpected_provider_response"},502);
  const count=Number.isSafeInteger(result.usage?.count)?result.usage.count:null;
  await db.prepare("UPDATE mama_family_voice SET state='active', voice_id=?, usage_count=? WHERE id='family'").bind(voice,count).run();
  return json({state:"active",usage_count:count},201);
 }catch{
  return json({state:"attempted",error:"provider_outcome_unknown"},502);
 }
}
