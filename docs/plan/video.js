/* 動画を、保存する前に小さくする部品。docs/index.html が読みこむ。
   目安は、1分あたり約15MB（メガバイト）。長い辺を1280ピクセル（ハイビジョンの大きさ）までにして、
   映像を1秒あたり1.8メガビット、音を1秒あたり96キロビットで、作り直す。合わせて1分あたり約14.2MBになる。

   使い方
   - インタビュー動画のように、この画面で録画する時は、MediaRecorder に window.__flVideo.BITS を渡す。
     録画した時から1分あたり約15MBより小さいので、作り直さなくてよい。
   - スマホに入っている動画を選んで入れる時は、window.__flVideo.needsShrink(file.size, 秒) を聞き、
     true なら window.__flVideo.shrink(file, {onProgress, signal}) で作り直してから保存する。
     作り直しは、動画の長さと同じだけ時間がかかる（5分の動画なら約5分）。途中でやめる時は、signal（AbortController）を使う。
   - 入れる前に、window.__flPlan.allow('video', 秒, retry) で、残りの量が足りるかを聞く。 */
(function(){
'use strict';
const BITS={videoBitsPerSecond:1800000,audioBitsPerSecond:96000};
const MB_PER_MIN=15,MAX_SIDE=1280;
const TYPES=['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'];
function pickType(){
  if(!window.MediaRecorder||!MediaRecorder.isTypeSupported)return '';
  for(const t of TYPES)if(MediaRecorder.isTypeSupported(t))return t;
  return '';
}
const cancelErr=()=>Object.assign(new Error('cancel'),{code:'cancel'});
/* 動画の長さ（秒）。録画したばかりの WebM は長さが分からないことがあるので、いちばん後ろまで動かして調べる */
function seconds(blob){
  return new Promise((res,rej)=>{
    const v=document.createElement('video');v.preload='metadata';v.muted=true;
    const url=URL.createObjectURL(blob);const done=x=>{URL.revokeObjectURL(url);res(x);};
    v.onerror=()=>{URL.revokeObjectURL(url);const e=new Error('read');e.code='video-unreadable';rej(e);};
    v.onloadedmetadata=()=>{
      if(isFinite(v.duration)&&v.duration>0)return done(v.duration);
      v.ontimeupdate=()=>{v.ontimeupdate=null;done(isFinite(v.duration)?v.duration:v.currentTime);};
      v.currentTime=1e7;
    };
    v.src=url;
  });
}
/* 1分あたり15.5MBより大きい時は、作り直す */
function needsShrink(size,sec){return sec>0&&size/(sec/60)>(MB_PER_MIN+0.5)*1024*1024;}
async function shrink(file,opt){
  opt=opt||{};const signal=opt.signal,onProgress=opt.onProgress||function(){};
  if(!window.MediaRecorder){const e=new Error('no-recorder');e.code='no-recorder';throw e;}
  if(signal&&signal.aborted)throw cancelErr();
  const v=document.createElement('video');v.playsInline=true;v.preload='auto';
  const url=URL.createObjectURL(file);v.src=url;
  await new Promise((res,rej)=>{v.onloadedmetadata=res;v.onerror=()=>{const e=new Error('read');e.code='video-unreadable';rej(e);};});
  const sc=Math.min(1,MAX_SIDE/Math.max(v.videoWidth||1,v.videoHeight||1));
  const W=Math.max(2,Math.round((v.videoWidth||640)*sc/2)*2),H=Math.max(2,Math.round((v.videoHeight||360)*sc/2)*2);
  const cv=document.createElement('canvas');cv.width=W;cv.height=H;const g=cv.getContext('2d');
  const stream=cv.captureStream(30);
  /* 音は、スピーカーには出さずに、作り直す動画にだけ入れる */
  let ac=null;
  try{const AC=window.AudioContext||window.webkitAudioContext;ac=new AC();const src=ac.createMediaElementSource(v);const dst=ac.createMediaStreamDestination();src.connect(dst);
    dst.stream.getAudioTracks().forEach(t=>stream.addTrack(t));if(ac.state==='suspended')await ac.resume();}catch(e){v.muted=true;}
  const type=pickType();
  const rec=new MediaRecorder(stream,Object.assign({},BITS,type?{mimeType:type}:{}));
  const chunks=[];rec.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data);};
  let stopDraw=false;
  const draw=()=>{if(stopDraw)return;g.drawImage(v,0,0,W,H);
    if(v.requestVideoFrameCallback)v.requestVideoFrameCallback(draw);else requestAnimationFrame(draw);};
  const total=v.duration;
  const finished=new Promise((res,rej)=>{
    rec.onstop=res;
    v.onended=()=>{if(rec.state!=='inactive')rec.stop();};
    v.ontimeupdate=()=>{if(isFinite(total)&&total>0)onProgress(Math.min(1,v.currentTime/total));};
    if(signal)signal.addEventListener('abort',()=>{try{v.pause();}catch(e){}if(rec.state!=='inactive')rec.stop();rej(cancelErr());},{once:true});
  });
  rec.start(1000);
  await v.play();draw();
  try{await finished;}
  finally{stopDraw=true;try{v.pause();}catch(e){}URL.revokeObjectURL(url);stream.getTracks().forEach(t=>t.stop());if(ac)try{ac.close();}catch(e){}}
  const outType=((rec.mimeType||type||'video/webm').split(';')[0]);
  const blob=new Blob(chunks,{type:outType});
  onProgress(1);
  return {blob:blob,type:outType,seconds:isFinite(total)?total:await seconds(blob)};
}
window.__flVideo={BITS:BITS,MB_PER_MIN:MB_PER_MIN,MAX_SIDE:MAX_SIDE,pickType:pickType,seconds:seconds,needsShrink:needsShrink,shrink:shrink};
})();
