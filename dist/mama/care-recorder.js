function writeAscii(view,offset,text){
 for(let index=0;index<text.length;index++)view.setUint8(offset+index,text.charCodeAt(index));
}

async function wavFromRecording(blob){
 const AudioContextClass=window.AudioContext||window.webkitAudioContext;
 const context=new AudioContextClass();
 let decoded;
 try{decoded=await context.decodeAudioData(await blob.arrayBuffer());}
 finally{await context.close().catch(()=>{});}
 const sampleRate=16000;
 const length=Math.min(Math.ceil(decoded.duration*sampleRate),24*sampleRate);
 const OfflineContext=window.OfflineAudioContext||window.webkitOfflineAudioContext;
 const offline=new OfflineContext(1,length,sampleRate);
 const source=offline.createBufferSource();
 source.buffer=decoded;
 source.connect(offline.destination);
 source.start();
 const samples=(await offline.startRendering()).getChannelData(0);
 const wav=new DataView(new ArrayBuffer(44+samples.length*2));
 writeAscii(wav,0,"RIFF");wav.setUint32(4,wav.byteLength-8,true);
 writeAscii(wav,8,"WAVEfmt ");wav.setUint32(16,16,true);
 wav.setUint16(20,1,true);wav.setUint16(22,1,true);
 wav.setUint32(24,sampleRate,true);wav.setUint32(28,sampleRate*2,true);
 wav.setUint16(32,2,true);wav.setUint16(34,16,true);
 writeAscii(wav,36,"data");wav.setUint32(40,samples.length*2,true);
 for(let index=0;index<samples.length;index++){
  const sample=Math.max(-1,Math.min(1,samples[index]));
  wav.setInt16(44+index*2,sample*(sample<0?32768:32767),true);
 }
 return new Blob([wav],{type:"audio/wav"});
}

export function setUpCareRecorder(button,{onAudio,onStatus,onError,canRecord}){
 let current=null,starting=false;
 const defaultLabel="录一条语音";
 async function toggle(){
  if(current?.recorder.state==="recording"){current.recorder.stop();return;}
  if(starting||current||!canRecord())return;
  starting=true;
  let stream;
  try{
   if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error("这台设备暂时无法录音，可以手填。");
   onStatus("等待麦克风…");
   stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true},video:false});
   const type=["audio/webm;codecs=opus","audio/mp4","audio/webm"].find(value=>MediaRecorder.isTypeSupported(value));
   const recorder=type?new MediaRecorder(stream,{mimeType:type}):new MediaRecorder(stream);
   const session={recorder,stream,chunks:[],cancelled:false,timer:0,started:Date.now()};
   current=session;
   recorder.ondataavailable=event=>{if(event.data.size)session.chunks.push(event.data);};
   recorder.onerror=()=>{
    session.cancelled=true;
    if(recorder.state==="recording")recorder.stop();
    onError("录音中断，请再试一次。");
   };
   recorder.onstop=async()=>{
    clearTimeout(session.timer);
    stream.getTracks().forEach(track=>track.stop());
    button.textContent=defaultLabel;
    button.setAttribute("aria-pressed","false");
    try{
     if(session.cancelled)return;
     if(Date.now()-session.started<400||!session.chunks.length)throw Error("录音太短，可以再录一次。");
     onStatus("正在整理…");
     const wav=await wavFromRecording(new Blob(session.chunks,{type:recorder.mimeType}));
     await onAudio(wav);
    }catch(error){onError(error.message||"录音没有保存，请再试一次。");}
    finally{current=null;}
   };
   recorder.start();
   session.timer=setTimeout(()=>{if(recorder.state==="recording")recorder.stop();},24000);
   button.textContent="结束并保存";
   button.setAttribute("aria-pressed","true");
   onStatus("正在录音");
  }catch(error){
   stream?.getTracks().forEach(track=>track.stop());
   current=null;
   onError(error.name==="NotAllowedError"?"需要允许麦克风才能录音。":error.message);
  }finally{starting=false;}
 }
 button.addEventListener("click",toggle);
 window.addEventListener("pagehide",()=>{
  if(current?.recorder.state==="recording"){
   current.cancelled=true;
   current.recorder.stop();
  }
 });
}
