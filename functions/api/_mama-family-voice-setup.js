// Temporary reconciliation and guarded retry after both provider lists reported no existing voice.
const preview="feature-mama-voice-care-v1.jasminwang-site.pages.dev";
const deadline=Date.parse("2026-12-01T01:30:00Z");
const tokenHash="612d7dcc4f5603f26a0348b9f219d66b075cbd45ba016594734eff1a910379ef";
const sampleHash="cc07b22cf1b6e3a55ece342b77ec354be70a4165508f8122636d02376d85ff64";
const sampleLength=1008060;
const voiceId=/^qwen-omni-vc-mamafamily-[A-Za-z0-9_-]{1,100}$/i;
const model="qwen3.8-omni-flash-realtime";
const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
async function matchesDigest(text,expected){
 const bytes=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text)));
 const actual=Array.from(bytes,byte=>byte.toString(16).padStart(2,"0")).join("");
 let mismatch=0;
 for(let i=0;i<expected.length;i++)mismatch|=actual.charCodeAt(i)^expected.charCodeAt(i);
 return mismatch===0;
}
async function authorized(request){
 const url=new URL(request.url);
 const token=request.headers.get("Authorization")?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
 if(!["GET","POST"].includes(request.method)||url.hostname!==preview||url.protocol!=="https:"||Date.now()>deadline||!token)return false;
 return matchesDigest(token,tokenHash);
}
async function listVoices(host,key){
 try{
  const response=await fetch("https://"+host+"/api/v1/services/audio/tts/customization",{
   method:"POST",redirect:"manual",
   headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},
   body:JSON.stringify({model:"qwen-voice-enrollment",input:{action:"list",page_size:100,page_index:0}}),
   signal:AbortSignal.timeout(11000)
  });
  const data=await response.json().catch(()=>null);
  if(!response.ok){
   const value=data?.code||data?.error?.code;
   return {status:response.status,code:typeof value==="string"&&/^[A-Za-z0-9_.-]{1,100}$/.test(value)?value:null};
  }
  const entries=data?.output?.voice_list;
  if(!Array.isArray(entries))return {status:response.status,code:"unexpected_provider_response"};
  return {status:response.status,available:true,matches:entries.filter(entry=>entry?.target_model===model&&voiceId.test(entry.voice))};
 }catch(error){
  const safeMessage=String(error?.message||"").replace(/https?:\/\/[^\s)"']+/gi,"[域名]").replace(/sk-[\w-]+/gi,"[隐藏]").slice(0,160);
  return {name:error?.name||"Error",message:safeMessage};
 }
}
export async function onRequest({request,env}){
 if(!await authorized(request))return json({error:"not_found"},404);
 const db=env.MAMA_DB, workspace=env.MAMA_QWEN_WORKSPACE_ID;
 if(!db||!env.MAMA_QWEN_API_KEY||!/^[a-zA-Z0-9_-]{6,100}$/.test(workspace||""))return json({error:"preview_voice_configuration"},503);
 const row=await db.prepare("SELECT state, provider_code, usage_count FROM mama_family_voice WHERE id='family'").first();
 if(row?.state!=="attempted")return json(row||{state:"none"});
 const hosts=[workspace+".cn-beijing.maas.aliyuncs.com","dashscope.aliyuncs.com"];
 const replies=await Promise.all(hosts.map(host=>listVoices(host,env.MAMA_QWEN_API_KEY)));
 const voices=[...new Set(replies.flatMap(result=>(result.matches||[]).map(item=>item.voice)))];
 if(voices.length===1){
  await db.prepare("UPDATE mama_family_voice SET state='active', voice_id=? WHERE id='family' AND state='attempted'").bind(voices[0]).run();
  return json({state:"active",recovered:true});
 }
 if(request.method==="POST"){
  if(voices.length||!replies.every(result=>result.available)||row.provider_code){
   return json({state:"attempted",error:"retry_not_confirmed"},409);
  }
  if(Number(request.headers.get("Content-Length"))!==sampleLength)return json({error:"sample_format"},422);
  const sample=await request.text();
  if(sample.length!==sampleLength||!await matchesDigest(sample,sampleHash))return json({error:"sample_mismatch"},422);
  const claim=await db.prepare("UPDATE mama_family_voice SET provider_code='retry_sent' WHERE id='family' AND state='attempted' AND provider_code IS NULL").run();
  if(claim.meta?.changes!==1)return json({error:"retry_already_sent"},409);
  try{
   const response=await fetch("https://dashscope.aliyuncs.com/api/v1/services/audio/tts/customization",{
    method:"POST",redirect:"manual",
    headers:{Authorization:"Bearer "+env.MAMA_QWEN_API_KEY,"Content-Type":"application/json"},
    body:JSON.stringify({
     model:"qwen-voice-enrollment",
     input:{action:"create",target_model:model,preferred_name:"mamafamily",language:"zh",audio:{data:"data:audio/wav;base64,"+sample}},
     parameters:{voice_clone_mode:"normal"}
    }),
    signal:AbortSignal.timeout(55000)
   });
   const result=await response.json().catch(()=>null);
   const value=result?.output?.voice;
   if(response.ok&&typeof value==="string"&&voiceId.test(value)){
    const count=Number.isSafeInteger(result.usage?.count)?result.usage.count:null;
    await db.prepare("UPDATE mama_family_voice SET state='active', voice_id=?, provider_code=NULL, usage_count=? WHERE id='family'").bind(value,count).run();
    return json({state:"active",usage_count:count},201);
   }
   const received=result?.code||result?.error?.code;
   const code=typeof received==="string"&&/^[A-Za-z0-9_.-]{1,100}$/.test(received)?received:"HTTP_"+response.status;
   await db.prepare("UPDATE mama_family_voice SET provider_code=? WHERE id='family'").bind(code).run();
   return json({state:"attempted",provider_code:code,status:response.status},502);
  }catch(error){
   const message=String(error?.message||"").replace(/https?:\/\/[^\s)"']+/gi,"[域名]").replace(/sk-[\w-]+/gi,"[隐藏]").slice(0,160);
   return json({state:"attempted",name:error?.name||"Error",message},502);
  }
 }
 return json({state:"attempted",matches:voices.length,checks:replies.map(({matches,...result})=>result)});
}
