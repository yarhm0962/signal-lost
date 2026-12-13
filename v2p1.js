'use strict';
/* ============================== ENGINE ============================== */
const MW=48, MH=36;
const RES_LEVELS=[[320,180],[256,144],[208,117],[160,90]];
const IS_TOUCH=(navigator.maxTouchPoints|0)>0;
const SMALL_PHONE=IS_TOUCH&&Math.min(screen.width,screen.height)<440;
let resIdx=SMALL_PHONE?2:0, IW=320, IH=180;
let cv,hctx,hud,hctx2,off,offctx,img,F32,zbuf,coneF,coneD,rayX0,rayY0,rayDX,rayDY;
let fpsEma=60, adaptT=0, goodT=0, fpsDbg=location.search.indexOf('fps')>=0;
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const lerp=(a,b,t)=>a+(b-a)*t;
const dist2=(ax,ay,bx,by)=>{const dx=ax-bx,dy=ay-by;return Math.sqrt(dx*dx+dy*dy);};
function setRes(i){
  resIdx=clamp(i,0,3); const r=RES_LEVELS[resIdx]; IW=r[0]; IH=r[1];
  if(!off){ off=document.createElement('canvas'); offctx=off.getContext('2d',{alpha:false}); }
  off.width=IW; off.height=IH;
  img=offctx.createImageData(IW,IH);
  F32=new Uint32Array(img.data.buffer);
  zbuf=new Float32Array(IW);
  coneF=new Float32Array(IW); coneD=new Float32Array(IW);
  rayDX=new Float32Array(IW); rayDY=new Float32Array(IW);
  rayX0=new Float32Array(IW); rayY0=new Float32Array(IW);
  for(let x=0;x<IW;x++){
    const cx=2*x/IW-1;
    rayDX[x]=cx; // camera-space x, combined with dir/plane at render time
    const t=Math.abs(cx);
    const f=Math.pow(1-t*t*0.92,1.7); // flashlight cone profile across screen
    coneF[x]=0.12+0.88*f;
    coneD[x]=(coneF[x]-0.4);
  }
}
/* ============================== INPUT ============================== */
const keys={};
let mouseSens=0.0021, locked=false, touchLook=null;
const PREVENT=new Set(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Tab','ControlLeft','ControlRight','KeyF','KeyE','KeyC']);
function onKeyDown(e){
  const c=e.code;
  if(PREVENT.has(c)) e.preventDefault();
  if(keys[c]) return; keys[c]=true;
  if(GAME.state==='play'){
    if(c==='KeyF') toggleLight();
    else if(c==='KeyE') tryInteract();
    else if(c==='KeyM') toggleMute();
    else if(c==='BracketLeft'||c==='Minus') mouseSens=clamp(mouseSens/1.25,0.0006,0.008);
    else if(c==='BracketRight'||c==='Equal') mouseSens=clamp(mouseSens*1.25,0.0006,0.008);
    else if(c==='KeyG') toggleFullscreen();
    else if(c==='Escape') pauseGame();
    else if(c==='ControlLeft'||c==='ControlRight'||c==='KeyC') P.wantCrouch=true;
  } else if(GAME.state==='pause'){
    if(c==='Escape'||c==='KeyR'){ if(c==='KeyR') restartRun(); else resumeGame(); }
  } else if(GAME.state==='dead'||GAME.state==='win'){
    if(c==='KeyR'||c==='Enter'||c==='Space') restartRun();
  }
}
function onKeyUp(e){ keys[e.code]=false; if(e.code==='ControlLeft'||e.code==='ControlRight'||e.code==='KeyC') P.wantCrouch=false; }
function setupInput(){
  addEventListener('keydown',onKeyDown);
  addEventListener('keyup',onKeyUp);
  addEventListener('blur',()=>{for(const k in keys)keys[k]=false;});
  document.addEventListener('pointerlockchange',()=>{
    locked=(document.pointerLockElement===cv);
    if(!locked&&GAME.state==='play') pauseGame();
  });
  document.addEventListener('mousemove',e=>{
    if(!locked||GAME.state!=='play') return;
    P.yaw+=e.movementX*mouseSens;
    P.pitch=clamp(P.pitch-e.movementY*mouseSens*90,-0.42,0.42);
  });
  cv.addEventListener('mousedown',()=>{ if(GAME.state==='play'&&!locked) lockPointer(); });
  hud.addEventListener('mousedown',gameClick);
  hud.addEventListener('touchstart',(e)=>{ e.preventDefault(); gameClick(e); },{passive:false});
  hud.addEventListener('touchmove',(e)=>{ e.preventDefault();
    const t=e.touches[0];
    if(touchLook&&GAME.state==='play'){
      P.yaw+=(t.clientX-touchLook.x)*0.006;
      P.pitch=clamp(P.pitch-(t.clientY-touchLook.y)*0.09,-0.42,0.42);
    }
    touchLook={x:t.clientX,y:t.clientY};
  },{passive:false});
  hud.addEventListener('touchend',()=>{touchLook=null;});
  hud.addEventListener('contextmenu',e=>e.preventDefault());
  addEventListener('resize',resizeAll);
  document.addEventListener('visibilitychange',()=>{ if(document.hidden&&GAME.state==='play') pauseGame(); });
}
function lockPointer(){ if(cv.requestPointerLock) { const p=cv.requestPointerLock(); if(p&&p.catch)p.catch(()=>{}); } }
function toggleFullscreen(){
  try{
    if(!document.fullscreenElement){ (document.documentElement.requestFullscreen&&document.documentElement.requestFullscreen())||(document.documentElement.webkitRequestFullscreen&&document.documentElement.webkitRequestFullscreen()); }
    else document.exitFullscreen();
  }catch(e){}
}
function resizeAll(){
  const w=innerWidth,h=innerHeight;
  let dw=w,dh=w/(16/9);
  if(dh>h){ dh=h; dw=h*(16/9); }
  const wrap=document.getElementById('wrap');
  cv.style.width=dw+'px'; cv.style.height=dh+'px';
  hud.style.width=dw+'px'; hud.style.height=dh+'px';
  const cap=Math.min(devicePixelRatio||1,1.5);
  cv.width=Math.round(dw*cap); cv.height=Math.round(dh*cap);
  if(hctx) hctx.imageSmoothingEnabled=false;
  hud.width=Math.round(dw*cap); hud.height=Math.round(dh*cap);
  if(location.search.indexOf('irauto')>=0){ cv.style.imageRendering='auto'; hud.style.imageRendering='auto'; }
  if(hctx2) hctx2.imageSmoothingEnabled=false;
  vignette=null;
}
