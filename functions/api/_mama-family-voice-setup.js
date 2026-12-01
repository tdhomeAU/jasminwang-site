// Quietly reconcile the single creation attempt with the provider; never create on this route.
const preview="feature-mama-voice-care-v1.jasminwang-site.pages.dev";
const deadline=Date.parse("2026-12-01T01:30:00Z");
const tokenHash="612d7dcc4f5603f26a0348b9f219d66b075cbd45ba016594734eff1a910379ef";
const voiceId=/^qwen-omni-vc-mamafamily-[A-Za-z0-9_-]{1,100}$/i;
const model="qwen3.8-omni-flash-realtime";
const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
async function authorized(request){
 const url=new URL(request.url);
 const token=request.headers.get("Authorization")?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
 if(request.method!=="GET"||url.hostname!==preview||url.protocol!=="https:"||Date.now()>deadline||!token)return false;
 const bytes=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)));
 const actual=Array.from(bytes,byte=>byte.toString(16).padStart(2,"0")).join("");
 let mismatch=0;
 for(let i=0;i<tokenHash.length;i++)mismatch|=actual.charCodeAt(i)^tokenHash.charCodeAt(i);
 return mismatch===0;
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
 const row=await db.prepare("SELECT state FROM mama_family_voice WHERE id='family'").first();
 if(row?.state!=="attempted")return json({state:row?.state||"none"});
 const hosts=[workspace+".cn-beijing.maas.aliyuncs.com","dashscope.aliyuncs.com"];
 const replies=await Promise.all(hosts.map(host=>listVoices(host,env.MAMA_QWEN_API_KEY)));
 const voices=[...new Set(replies.flatMap(result=>(result.matches||[]).map(item=>item.voice)))];
 if(voices.length===1){
  await db.prepare("UPDATE mama_family_voice SET state='active', voice_id=? WHERE id='family' AND state='attempted'").bind(voices[0]).run();
  return json({state:"active",recovered:true});
 }
 return json({state:"attempted",matches:voices.length,checks:replies.map(({matches,...result})=>result)});
}
