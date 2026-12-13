var _mkCtx=function(){return {
  createImageData:function(w,h){return {data:new Uint8ClampedArray(w*h*4),buffer:new ArrayBuffer(w*h*4),width:w,height:h};},
  putImageData:function(){},drawImage:function(){},fillRect:function(){},clearRect:function(){},
  fillText:function(){},strokeRect:function(){},beginPath:function(){},moveTo:function(){},lineTo:function(){},stroke:function(){},fill:function(){},arc:function(){},save:function(){},restore:function(){},setTransform:function(){},translate:function(){},scale:function(){},createLinearGradient:function(){return {addColorStop:function(){}};},createRadialGradient:function(){return {addColorStop:function(){}};},createPattern:function(){return {};},getImageData:function(x,y,w,h){return {data:new Uint8ClampedArray(w*h*4),width:w,height:h};},measureText:function(){return {width:0};},set fillStyle(v){},set strokeStyle(v){},set font(v){},set globalAlpha(v){},set imageSmoothingEnabled(v){},set lineWidth(v){}
};};
var _mkCanvas=function(){var c={width:300,height:150,style:{},addEventListener:function(){},removeEventListener:function(){},getBoundingClientRect:function(){return {left:0,top:0,width:300,height:150};}};c.getContext=function(){if(!c._ctx)c._ctx=_mkCtx();return c._ctx;};return c;};
var document={createElement:function(t){return _mkCanvas();},getElementById:function(){return _mkCanvas();},addEventListener:function(){},body:_mkCanvas(),documentElement:_mkCanvas(),title:''};
var window={addEventListener:function(){},devicePixelRatio:1,innerWidth:1280,innerHeight:720,location:{search:''}};
var navigator={maxTouchPoints:0,userAgent:'x'};
var location={search:''};
var screen={width:1280,height:720};
var addEventListener=function(){};
var innerWidth=1280, innerHeight=720, devicePixelRatio=1;
var requestAnimationFrame=function(f){return 1;};
var localStorage={getItem:function(){return null;},setItem:function(){}};
var performance={now:function(){return 0;}};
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
/* ============================== MAP ============================== */
const MAPSRC=[
'################################################',
'################################################',
'################################################',
'#PPPPPPPPPPPPPPPPP##############SSSSSSSSSSSSSS##',
'#P....P........PPP##############S............S##',
'#P.b..D.2.......................D............S##',
'#P....P.........................S............S##',
'#PPPPPP........PPP##############S............S##',
'#PPPPPP........PPP##############S.........3..S##',
'#MMMMMM........PPP##############S............S##',
'#MM.......MMMPPPPP##############S............S##',
'#MM.b.....MMMPPPPP##############SSSSDSSSSSSSSS##',
'#MM.......MMMPPPPP############....##..##########',
'#MM.....MMMMMPPPPTTTTTTTTTTTTT.b..D...##########',
'#MMMDMMMMMMMM####T................##G.##########',
'#MMM.MMMMMMMM####T............T#####.G##########',
'#MM........MM####T...T....T...T####WG.WWWWWWWWWW',
'#MM........MM####T....~~~~....T####W..WW......WW',
'#MM........MM####T....~~~~....T####W..D.......VW',
'#MM........D.........T....T...D.......W.......VW',
'#MM........M..................T.......WW......WW',
'#MM......1.MM###..............T####W..WWWWWWWWWW',
'#MM........MM###..TTTTTTTDTTTTT#################',
'#MMMMMMMMMMMMMMM..M#MMMMM.MMM###################',
'#MMMMMMMMMMM......M#MM......M###################',
'##~~~~~~###M......M#MM..G...M###################',
'##~~~~~~###M......M#MM...G..M###################',
'##~~~~~~###M......M#MM......M###################',
'#####D#####MMMDM..M#MMMMMMMMM###################',
'##.......##MMMMT..TTTTTTTTTTTTTTTTTTTTTTTTTTT###',
'##...........................................###',
'##..@........................................###',
'##.......######TTTTTTTTTTTTTTTTTTTTTTTTTTTTTT###',
'##.......#######################################',
'################################################',
'################################################'
];
const WALL=new Uint8Array(MW*MH), FLR=new Uint8Array(MW*MH);
const DOORS=[]; let startPos=[4.5,31.5], entSpawn=[43.5,19.5];
const FUSES=[], BREAKERS=[], ELEV_CELLS=[];
function parseMap(){
  for(let y=0;y<MH;y++){
    const row=MAPSRC[y];
    for(let x=0;x<MW;x++){
      const c=row[x], i=y*MW+x;
      if(c==='#') WALL[i]=1;
      else if(c==='M') WALL[i]=2;
      else if(c==='S') WALL[i]=3;
      else if(c==='T') WALL[i]=4;
      else if(c==='P') WALL[i]=5;
      else if(c==='W') WALL[i]=6;
      else if(c==='D'){ WALL[i]=7; DOORS.push({x:x,y:y,open:false}); }
      else if(c==='V'){ WALL[i]=8; ELEV_CELLS.push(i); }
      else {
        if(c==='~') FLR[i]=1;
        else if(c==='G') FLR[i]=2;
        if(c==='1') FUSES.push({x:x+0.5,y:y+0.5,taken:false,placed:false});
        if(c==='2') FUSES.push({x:x+0.5,y:y+0.5,taken:false,placed:false});
        if(c==='3') FUSES.push({x:x+0.5,y:y+0.5,taken:false,placed:false});
        if(c==='b') BREAKERS.push({x:x+0.5,y:y+0.5,done:false});
        if(c==='@') startPos=[x+0.5,y+0.5];
      }
    }
  }
  // anchor each breaker panel to the nearest wall face
  for(const b of BREAKERS){
    const dirs=[[0,-1],[0,1],[-1,0],[1,0]];
    let best=null,bd=99;
    for(const d of dirs){
      let steps=1;
      while(steps<4){
        const cx=(b.x-0.5+d[0]*steps)|0, cy=(b.y-0.5+d[1]*steps)|0;
        if(WALL[cy*MW+cx]>0){ const dd=d[1]!==0?Math.abs(d[1])*steps:Math.abs(d[0])*steps; if(dd<bd){bd=dd;best=d;} break; }
        steps++;
      }
    }
    b.dir=best||[0,-1];
    b.sx=b.x-0.5+0.5+b.dir[0]*0.42; b.sy=b.y-0.5+0.5+b.dir[1]*0.42;
  }
}
const isWall=(x,y)=>{ if(x<0||y<0||x>=MW||y>=MH) return true; return WALL[(y|0)*MW+(x|0)]>0; };
const walkable=(x,y)=>{ if(x<0||y<0||x>=MW||y>=MH) return false; const w=WALL[(y|0)*MW+(x|0)]; return w===0; };
const floorTypeAt=(x,y)=>{ if(x<0||y<0||x>=MW||y>=MH) return 0; return FLR[(y|0)*MW+(x|0)]; };
function lineOfSight(x0,y0,x1,y1){
  const dx=x1-x0, dy=y1-y0, n=Math.ceil(Math.sqrt(dx*dx+dy*dy)*3);
  for(let i=1;i<n;i++){
    const t=i/n;
    if(isWall(x0+dx*t,y0+dy*t)) return false;
  }
  return true;
}
/* ============================== TEXTURES ============================== */
const TS=64, TL=16;
function h2(x,y){ let n=(x*374761393+y*668265263)|0; n=((n^(n>>13))*1274126175)|0; return ((n^(n>>16))>>>0)/4294967295; }
function texNew(){ return new Uint32Array(TS*TS); }
function px(t,x,y,r,g,b,a){ t[((y&63)<<6)+(x&63)]=(a===undefined?255:a)<<24|(b<<16)|(g<<8)|r; }
function gb(x,y,s){ return h2((x/s)|0,(y/s)|0); }
function fillNoise(t,base,vary,sc){ for(let y=0;y<TS;y++)for(let x=0;x<TS;x++){ const n=h2(x,y)*0.6+gb(x,y,sc)*0.4; const v=base+ (n-0.5)*2*vary; px(t,x,y,v,v,v);} }
function crack(t,sx,sy,len,w){ let x=sx,y=sy; for(let i=0;i<len;i++){ for(let k=0;k<w;k++) px(t,(x+k)|0,y|0,14,14,16); x+=(h2(x*3,y*7+i,1)-0.4)*3; y+=1; if(y>63)break; } }
function rustPatch(t,cx,cy,r,s){ for(let y=-r;y<=r;y++)for(let x=-r;x<=r;x++){ if(x*x+y*y>r*r)continue; const n=h2(cx+x,cy+y); if(n<0.45)continue; const i=t[((cy+y&63)<<6)+((cx+x)&63)]; const b=i&255,g=(i>>8)&255; const rr=(i>>16)&255; const m=n*s; px(t,cx+x,cy+y,clamp(rr+m*90,0,255),clamp(g+m*40,0,255),clamp(b-m*10,0,255)); } }
function buildShades(base){
  const out=new Uint32Array(TL*TS*TS);
  for(let l=0;l<TL;l++){
    const k=Math.pow((l+1)/TL,0.92);
    const off=l<<12;
    for(let i=0;i<TS*TS;i++){
      const c=base[i]; const r=(c&255)*k, g=((c>>8)&255)*k, b=((c>>16)&255)*k;
      out[off+i]=255<<24|(b<<16)|(g<<8)|r;
    }
  }
  return out;
}
const TXW={}, SH=[];
let texCount=0;
function regTex(arr){ TXW[texCount]=arr; SH[texCount]=buildShades(arr); return texCount++; }
function genTextures(){
  // 0 concrete wall
  let t=texNew(); fillNoise(t,94,17,6);
  for(let i=0;i<5;i++) crack(t,(h2(i,7)*64)|0,(h2(i,3)*40)|0,30+(h2(i,9)*20|0),1);
  for(let y=0;y<TS;y++)for(let x=0;x<TS;x++){ const s=gb(x,y,10); if(s>0.72){ const i=(y<<6)+x; const b=t[i]&255; px(t,x,y,b-8,b-6,b-4); } if(y>50){ const i=(y<<6)+x; const b=t[i]&255; px(t,x,y,b*0.8,b*0.82,b*0.78);} }
  regTex(t);
  // 1 metal panels
  t=texNew(); fillNoise(t,98,12,5);
  for(let y=0;y<TS;y++)for(let x=0;x<TS;x++){
    if(x%16===0||y%16===0) px(t,x,y,26,27,29);
    if((x%16===8)&&(y%16===8)) px(t,x,y,88,90,94);
    if((x%16===8)&&(y%16===9)||(x%16===9)&&(y%16===8)) px(t,x,y,20,20,22);
  }
  for(let i=0;i<10;i++){ const sx=(h2(i,1)*64)|0, sy=(h2(i,2)*64)|0, l=4+(h2(i,3)*14|0); for(let k=0;k<l;k++) px(t,sx+k,sy,92,94,98); }
  rustPatch(t,12,52,7,0.9); rustPatch(t,44,56,9,0.7); rustPatch(t,30,60,5,0.5);
  regTex(t);
  // 2 server racks
  t=texNew(); fillNoise(t,30,6,4);
  for(let s=0;s<8;s++){
    const x0=2+s*8;
    for(let y=4;y<60;y++)for(let x=x0;x<x0+6;x++) px(t,x,y,18+(h2(x,y*0.5)*10),20,24);
    for(let y=6;y<60;y+=6)for(let x=x0;x<x0+6;x++) px(t,x,y,8,9,11);
    const led=h2(s,5); const ly=8+(h2(s,6)*40|0);
    if(led<0.55) px(t,x0+1,ly,70,215,110); else if(led<0.8) px(t,x0+1,ly,225,70,50); else px(t,x0+1,ly,60,65,70);
    if(h2(s,8)>0.6) px(t,x0+4,ly+2,50,180,90);
  }
  regTex(t);
  // 3 grimy tiles
  t=texNew();
  for(let y=0;y<TS;y++)for(let x=0;x<TS;x++){
    const tv=(h2((x/16)|0,(y/16)|0)-0.5)*18;
    const n=h2(x,y)*0.5+gb(x,y,7)*0.5;
    let v=112+tv+(n-0.5)*14;
    if(x%16===0||y%16===0) v=30;
    px(t,x,y,v,v,v-2);
  }
  for(let i=0;i<6;i++){ const cx=(h2(i,4)*64)|0, cy=(h2(i,5)*64)|0; for(let r=0;r<14;r++)for(let dx=-3;dx<=3;dx++){ const v=(h2(cx+dx,cy+r)-0.3)*30; if(v>0) px(t,cx+dx,cy+r,70-v,72-v,66-v); } }
  regTex(t);
  // 4 concrete + pipes
  t=texNew(); fillNoise(t,88,13,6);
  for(const py of [[14,22],[40,46]]){
    for(let y=py[0];y<=py[1];y++)for(let x=0;x<TS;x++){
      const d=Math.abs(y-(py[0]+py[1])/2)/((py[1]-py[0])/2);
      let v=98-d*40+(h2(x,y)-0.5)*8;
      if(x%16<2) v+=14;
      px(t,x,y,v*0.95,v*0.9,v*0.88);
    }
    for(let x=0;x<TS;x++){ const n=h2(x,91); if(n>0.86) for(let y=py[1]+1;y<py[1]+1+n*14;y++) px(t,x,y,30,28,24); }
  }
  crack(t,20,4,20,1);
  regTex(t);
  // 5 hazard stripes
  t=texNew(); fillNoise(t,94,11,5);
  for(let y=24;y<40;y++)for(let x=0;x<TS;x++){
    const s=(((x+y)>>3)&1)===0;
    const wear=h2(x,y);
    if(s) px(t,x,y,wear>0.75?90:138,wear>0.75?82:120,wear>0.75?40:34);
    else px(t,x,y,20,20,22);
  }
  for(let y=22;y<24;y++)for(let x=0;x<TS;x++) px(t,x,y,30,30,32);
  for(let y=40;y<42;y++)for(let x=0;x<TS;x++) px(t,x,y,30,30,32);
  rustPatch(t,8,50,6,0.6);
  regTex(t);
  // 6 door
  t=texNew(); fillNoise(t,94,10,5);
  for(let y=0;y<TS;y++)for(let x=0;x<TS;x++){
    if(x<4||x>59||y<2||y>61) px(t,x,y,30,30,33);
    else if(x<8||x>55||y<5||y>58) px(t,x,y,38,38,42);
  }
  for(let y=10;y<19;y++)for(let x=24;x<40;x++) px(t,x,y,8+h2(x,y)*4,9,12);
  for(let x=24;x<40;x++){ px(t,x,9,44,44,48); px(t,x,19,44,44,48); }
  for(let x=38;x<54;x++)for(let y=37;y<41;y++) px(t,x,y,96,98,102);
  for(let y=26;y<34;y++)for(let x=10;x<20;x++) px(t,x,y,44,44,47);
  regTex(t);
  // 7 elevator closed
  t=texNew();
  for(let y=0;y<TS;y++)for(let x=0;x<TS;x++){
    const brush=(h2(x*7,y)-0.5)*10;
    let v=96+brush;
    if(x===31||x===32) v=22;
    if(x<4||x>59) v=30;
    px(t,x,y,v,v,v+3);
  }
  for(let x=0;x<TS;x++)for(let y=2;y<6;y++){ const s=(((x+y)>>2)&1)===0; px(t,x,y,s?120:25,s?105:25,s?30:25); }
  for(let y=28;y<38;y++)for(let x=52;x<60;x++) px(t,x,y,34,34,38);
  px(t,55,31,180,150,40); px(t,56,31,180,150,40); px(t,55,34,60,60,64);
  regTex(t);
  // 8 elevator open (bright interior)
  t=texNew();
  for(let y=0;y<TS;y++)for(let x=0;x<TS;x++){
    const d=Math.abs(x-32)/32;
    let v=200-d*150;
    v=clamp(v+(h2(x,y)-0.5)*14,0,255);
    if(x<3||x>60) v=26;
    px(t,x,y,v*0.92,v*0.96,v);
  }
  for(let y=40;y<64;y++)for(let x=10;x<54;x++){ const v=90-(y-40); if(v>0) px(t,x,y,v*0.85,v*0.95,v); }
  regTex(t);
  // 9 floor concrete
  t=texNew(); fillNoise(t,86,12,5);
  for(let i=0;i<6;i++) crack(t,(h2(i,11)*64)|0,(h2(i,12)*64)|0,26,1);
  for(let y=0;y<TS;y++)for(let x=0;x<TS;x++){ const s=gb(x,y,12); if(s>0.7){ const i=(y<<6)+x; const b=t[i]&255; px(t,x,y,b-7,b-7,b-6);} }
  regTex(t);
  // 10 water
  t=texNew();
  for(let y=0;y<TS;y++)for(let x=0;x<TS;x++){
    const w=Math.sin(x*0.55+y*0.32)+Math.sin(y*0.9-x*0.2)*0.6+ (h2(x,y)-0.5)*1.2;
    let r=22+w*5, g=40+w*9, b=48+w*10;
    if(w>1.15){ r=66; g=96; b=106; }
    px(t,x,y,clamp(r,0,255),clamp(g,0,255),clamp(b,0,255));
  }
  regTex(t);
  // 11 grate
  t=texNew();
  for(let y=0;y<TS;y++)for(let x=0;x<TS;x++){
    const hx=x%8, hy=y%8;
    if(hx<5&&hy<5) px(t,x,y,3,4,5);
    else { let v=92+(h2(x,y)-0.5)*10; if(hx===5||hy===5) v=128; px(t,x,y,v,v,v+2); }
  }
  regTex(t);
  // 12 ceiling concrete (dark)
  t=texNew(); fillNoise(t,26,7,7);
  for(let y=0;y<TS;y++)for(let x=0;x<TS;x++){ if(gb(x,y,16)>0.62){ const i=(y<<6)+x; const b=t[i]&255; px(t,x,y,b-6,b-6,b-5);} }
  regTex(t);
  return TXW;
}
/* ============================== AUDIO ============================== */
let AC=null, muted=false;
const A={};
function noiseBuf(sec,brown){
  const n=(AC.sampleRate*sec)|0, b=AC.createBuffer(2,n,AC.sampleRate);
  for(let c=0;c<2;c++){
    const d=b.getChannelData(c); let l=0;
    for(let i=0;i<n;i++){ const w=Math.random()*2-1; if(brown){ l=(l+0.02*w)/1.02; d[i]=l*3.5; } else d[i]=w; }
  }
  return b;
}
function aInit(){
  if(AC) { if(AC.state==='suspended') AC.resume(); return; }
  const Ctor=window.AudioContext||window.webkitAudioContext; if(!Ctor) return;
  AC=new Ctor();
  A.master=AC.createGain(); A.master.gain.value=1;
  A.lp=AC.createBiquadFilter(); A.lp.type='lowpass'; A.lp.frequency.value=20000; A.lp.Q.value=0.4;
  A.comp=AC.createDynamicsCompressor();
  A.master.connect(A.lp); A.lp.connect(A.comp); A.comp.connect(AC.destination);
  A.dry=AC.createGain(); A.dry.gain.value=0.82; A.dry.connect(A.master);
  A.conv=AC.createConvolver(); A.conv.buffer=makeIR(1.8,2.6);
  A.wet=AC.createGain(); A.wet.gain.value=0.35;
  A.conv.connect(A.wet); A.wet.connect(A.master);
  A.noiseS=noiseBuf(2,false); A.noiseL=noiseBuf(4,true);
  // ambient rumble
  A.rumble=src(A.noiseL,true); const rf=AC.createBiquadFilter(); rf.type='lowpass'; rf.frequency.value=85;
  A.rumbleG=AC.createGain(); A.rumbleG.gain.value=0.10;
  A.rumble.connect(rf); rf.connect(A.rumbleG); A.rumbleG.connect(A.dry); A.rumbleG.connect(A.conv);
  // water lap
  A.lap=src(A.noiseS,true); const lf=AC.createBiquadFilter(); lf.type='bandpass'; lf.frequency.value=420; lf.Q.value=0.8;
  const lg=AC.createGain(); lg.gain.value=0.012;
  const lfo=AC.createOscillator(); lfo.frequency.value=0.13; const lg2=AC.createGain(); lg2.gain.value=0.008;
  lfo.connect(lg2); lg2.connect(lg.gain); lfo.start();
  A.lap.connect(lf); lf.connect(lg); lg.connect(A.dry);
  // power hum (rises as breakers come online)
  A.hum=AC.createOscillator(); A.hum.type='sine'; A.hum.frequency.value=100;
  A.hum2=AC.createOscillator(); A.hum2.type='sine'; A.hum2.frequency.value=150;
  A.humG=AC.createGain(); A.humG.gain.value=0;
  A.hum.connect(A.humG); A.hum2.connect(A.humG); A.hum.start(); A.hum2.start();
  A.humG.connect(A.dry); A.humG.connect(A.conv);
  // radio static
  A.rad=src(A.noiseS,true); const rbf=AC.createBiquadFilter(); rbf.type='bandpass'; rbf.frequency.value=1750; rbf.Q.value=0.6;
  A.radG=AC.createGain(); A.radG.gain.value=0.012;
  A.rad.connect(rbf); rbf.connect(A.radG); A.radG.connect(A.dry);
  // entity drone
  A.d1=AC.createOscillator(); A.d1.type='sawtooth'; A.d1.frequency.value=36;
  A.d2=AC.createOscillator(); A.d2.type='sawtooth'; A.d2.frequency.value=37.4;
  const df=AC.createBiquadFilter(); df.type='lowpass'; df.frequency.value=130;
  A.droneG=AC.createGain(); A.droneG.gain.value=0;
  A.d1.connect(df); A.d2.connect(df); df.connect(A.droneG); A.d1.start(); A.d2.start();
  A.droneG.connect(A.dry); A.droneG.connect(A.conv);
  // entity breath
  A.ebr=src(A.noiseS,true); const ebF=AC.createBiquadFilter(); ebF.type='bandpass'; ebF.frequency.value=310; ebF.Q.value=1.4;
  const ebL=AC.createOscillator(); ebL.frequency.value=0.42; const ebLG=AC.createGain(); ebLG.gain.value=0.5;
  const ebBase=AC.createGain(); ebBase.gain.value=0.5; ebL.connect(ebLG); ebLG.connect(ebBase.gain); ebL.start();
  A.ebrG=AC.createGain(); A.ebrG.gain.value=0;
  A.ebr.connect(ebF); ebF.connect(ebBase); ebBase.connect(A.ebrG); A.ebrG.connect(A.dry);
  // player breath
  A.pbr=src(A.noiseS,true); const pbF=AC.createBiquadFilter(); pbF.type='bandpass'; pbF.frequency.value=560; pbF.Q.value=1.1;
  const pbL=AC.createOscillator(); pbL.frequency.value=0.55; const pbLG=AC.createGain(); pbLG.gain.value=0.6;
  const pbBase=AC.createGain(); pbBase.gain.value=0.4; pbL.connect(pbLG); pbLG.connect(pbBase.gain); pbL.start();
  A.pbrG=AC.createGain(); A.pbrG.gain.value=0;
  A.pbr.connect(pbF); pbF.connect(pbBase); pbBase.connect(A.pbrG); A.pbrG.connect(A.dry);
}
function makeIR(sec,decay){
  const n=(AC.sampleRate*sec)|0, b=AC.createBuffer(2,n,AC.sampleRate);
  for(let c=0;c<2;c++){ const d=b.getChannelData(c);
    for(let i=0;i<n;i++){ d[i]=(Math.random()*2-1)*Math.pow(1-i/n,decay); } }
  return b;
}
function src(buf,loop){ const s=AC.createBufferSource(); s.buffer=buf; s.loop=!!loop; s.start(); return s; }
function env(g,t0,a,peak,dec,end){ g.gain.cancelScheduledValues(t0); g.gain.setValueAtTime(end,t0); g.gain.linearRampToValueAtTime(peak,t0+a); g.gain.exponentialRampToValueAtTime(Math.max(end,0.0001),t0+a+dec); }
function route(n,d,w){ if(d>0){ const g=AC.createGain(); g.gain.value=d; n.connect(g); g.connect(A.dry);} if(w>0){ const g=AC.createGain(); g.gain.value=w; n.connect(g); g.connect(A.conv);} }
function oneNoise(dur,filterType,f0,f1,q,vol,pan,wet){
  const s=AC.createBufferSource(); s.buffer=A.noiseS;
  const f=AC.createBiquadFilter(); f.type=filterType; f.frequency.setValueAtTime(f0,AC.currentTime);
  if(f1) f.frequency.exponentialRampToValueAtTime(f1,AC.currentTime+dur);
  f.Q.value=q||1;
  const g=AC.createGain(); env(g,AC.currentTime,0.005,vol,dur,0.0001);
  const p=AC.createStereoPanner?AC.createStereoPanner():null;
  s.connect(f); f.connect(g);
  if(p){ p.pan.value=clamp(pan||0,-1,1); g.connect(p); route(p,1-((wet||0)),(wet||0)); } else route(g,1-(wet||0),(wet||0));
  s.start(); s.stop(AC.currentTime+dur+0.1);
}
function oneTone(type,f0,f1,dur,vol,pan,wet){
  const o=AC.createOscillator(); o.type=type; o.frequency.setValueAtTime(f0,AC.currentTime);
  if(f1) o.frequency.exponentialRampToValueAtTime(Math.max(f1,1),AC.currentTime+dur);
  const g=AC.createGain(); env(g,AC.currentTime,0.008,vol,dur,0.0001);
  o.connect(g);
  const p=AC.createStereoPanner?AC.createStereoPanner():null;
  if(p){ p.pan.value=clamp(pan||0,-1,1); g.connect(p); route(p,1-(wet||0)*0.5,(wet||0)); } else route(g,1-(wet||0)*0.5,(wet||0));
  o.start(); o.stop(AC.currentTime+dur+0.1);
}
function sfxStep(vol,surface){
  if(!AC) return;
  if(surface===1){ oneNoise(0.22,'bandpass',700,300,0.8,vol*1.3,0,0.5); oneNoise(0.08,'highpass',2400,0,1,vol*0.5,0,0.3); }
  else if(surface===2){ oneNoise(0.05,'highpass',1800,0,2,vol*0.9,0,0.6); oneTone('square',1300+Math.random()*500,900,0.07,vol*0.35,0,0.6); }
  else { oneNoise(0.09,'lowpass',420,180,1,vol,0,0.35); }
}
function sfxEntStep(vol,pan){
  if(!AC) return;
  oneTone('sine',74+Math.random()*22,40,0.16,vol*1.5,pan,0.55);
  oneNoise(0.13,'bandpass',380,140,1.2,vol*0.8,pan,0.7);
}
function sfxKnock(pan){ if(!AC)return; oneTone('sine',62,34,0.2,0.5,pan,0.8); oneNoise(0.06,'lowpass',300,0,1,0.3,pan,0.6); }
function sfxHeart(vol){ if(!AC)return; oneTone('sine',54,40,0.1,vol,0,0.1); setTimeout(()=>{ if(AC) oneTone('sine',47,36,0.12,vol*0.8,0,0.1); },180); }
function sfxWhisper(){ if(!AC)return; for(let i=0;i<4;i++) setTimeout(()=>{ if(AC) oneNoise(0.14,'bandpass',900+Math.random()*1400,0,3,0.05+Math.random()*0.05,Math.random()*2-1,0.8); },i*(90+Math.random()*140)); }
function sfxClang(pan,far){ if(!AC)return; const v=far?0.09:0.2; oneTone('square',210+Math.random()*160,90,0.5,v,pan||0,0.85); oneNoise(0.4,'bandpass',1200,300,2,v*0.5,pan||0,0.85); }
function sfxGroan(){ if(!AC)return; oneTone('sawtooth',44,28,2.4,0.12,Math.random()-0.5,0.9); }
function sfxDrip(){ if(!AC)return; oneTone('sine',900,300,0.09,0.06,Math.random()*2-1,0.6); }
function sfxGeiger(){ if(!AC)return; oneNoise(0.02,'highpass',3200,0,1,0.11,0,0.2); }
function sfxSquelch(){ if(!AC)return; oneNoise(0.09,'bandpass',2000,900,2,0.09,0,0.3); }
function sfxDoor(){ if(!AC)return; oneTone('sawtooth',70,130,0.7,0.14,0,0.8); oneNoise(0.6,'bandpass',500,240,1,0.1,0,0.7); }
function sfxPickup(){ if(!AC)return; oneNoise(0.05,'highpass',2000,0,1,0.2,0,0.3); oneTone('sine',880,1320,0.16,0.12,0,0.3); }
function sfxInsert(){ if(!AC)return; oneNoise(0.08,'lowpass',300,0,1,0.4,0,0.4); oneTone('sine',52,40,0.3,0.5,0,0.6); oneTone('sine',100,100,1.6,0.06,0,0.5); }
function sfxPower(){ if(!AC)return; oneNoise(0.1,'lowpass',200,0,1,0.5,0,0.3); oneTone('sine',60,120,2.2,0.14,0,0.7); }
function sfxChime(){ if(!AC)return; oneTone('sine',660,660,0.35,0.1,0,0.5); setTimeout(()=>{if(AC)oneTone('sine',880,880,0.5,0.1,0,0.5);},380); }
function sfxCharge(){ if(!AC)return; oneTone('sawtooth',170,680,0.5,0.5,0,0.7); oneNoise(1.1,'bandpass',500,2200,1.5,0.5,0,0.6); oneTone('sawtooth',680,110,0.9,0.45,0,0.7); }
function sfxDeath(){ if(!AC)return; oneTone('sine',42,30,1.6,0.9,0,0.4); oneNoise(0.5,'highpass',900,200,0.7,0.6,0,0.5); oneTone('sawtooth',900,60,1.2,0.35,0,0.8); }
function sfxClick(){ if(!AC)return; oneNoise(0.02,'highpass',2500,0,1,0.08,0,0); }
function sfxGasp(){ if(!AC)return; oneNoise(0.3,'bandpass',700,1400,1.2,0.16,0,0.3); }
function updateAudioMute(){ if(AC) A.master.gain.value=muted?0:1; }
/* ============================== ENTITY AI ============================== */
const E={
  x:0,y:0,state:'dormant',path:[],pi:0,speed:0.55,
  target:null,searchT:0,idleT:0,stepT:0,gait:0.9,
  lastKnown:null,loseT:0,repathT:0,stuckT:0,lx:0,ly:0,
  hearMul:1,dormantT:75,knockT:20+Math.random()*25
};
let aggression=0; // rises as power returns
function bfsSound(sx,sy){
  // bucket-queue Dijkstra: open floor cost 1, closed door cost 7
  const dist=new Int16Array(MW*MH).fill(-1);
  const BQ=[]; for(let i=0;i<80;i++) BQ.push([]);
  const sxI=sx|0, syI=sy|0;
  dist[syI*MW+sxI]=0; BQ[0].push(syI*MW+sxI);
  for(let c=0;c<80;c++){
    const q=BQ[c]; if(!q.length) continue;
    for(let qi=0;qi<q.length;qi++){
      const ci=q[qi], cx=ci%MW, cy=(ci/MW)|0, dc=dist[ci]; if(dc!==c) continue;
      for(let d=0;d<4;d++){
        const nx=cx+(d===0?1:d===1?-1:0), ny=cy+(d===2?1:d===3?-1:0);
        if(nx<0||ny<0||nx>=MW||ny>=MH) continue;
        const ni=ny*MW+nx, w=WALL[ni];
        if(w===0||w===7||w===8){
          const cost=(w===7&&!doorAt(nx,ny).open)?7:1;
          const nd=dc+cost;
          if(dist[ni]<0||nd<dist[ni]){ dist[ni]=nd; if(nd<80) BQ[nd].push(ni); }
        }
      }
    }
  }
  return dist;
}
function doorAt(x,y){ for(const d of DOORS) if(d.x===x&&d.y===y) return d; return null; }
const doorMap=new Map();
function buildDoorMap(){ for(const d of DOORS) doorMap.set(d.y*MW+d.x,d); }
function doorCell(x,y){ return doorMap.get(y*MW+x); }
function bfsSound2(sx,sy){ return bfsSound(sx,sy); }
function emitNoise(x,y,rad){
  if(GAME.state!=='play') return;
  const d=bfsSound(x,y);
  const ei=((E.y|0)*MW+(E.x|0));
  const dd=d[ei];
  const eff=rad*E.hearMul*(E.state==='dormant'?0.35:1);
  if(dd>=0&&dd<=eff){
    heardNoise(x,y,dd<=eff*0.55);
  }
  // player hearing: distant rumbles of its movement are handled by sfx directly
}
function heardNoise(x,y,urgent){
  E.lastKnown=[x,y];
  E.loseT=0;
  if(E.state==='charge') return;
  E.state=urgent?'hunt':'investigate';
  E.speed=urgent?1.55:0.95;
  E.path=findPath(E.x,E.y,x,y);
  E.pi=0;
  E.searchT=0;
}
function findPath(x0,y0,x1,y1){
  // A* on grid
  const start=(y0|0)*MW+(x0|0), goal=(y1|0)*MW+(x1|0);
  if(start===goal) return [[x1,y1]];
  const gScore=new Float32Array(MW*MH).fill(1e9);
  const came=new Int32Array(MW*MH).fill(-1);
  const open=[]; // {i,f}
  const h=(i)=>{ const ix=i%MW,iy=(i/MW)|0; return Math.abs(ix-(x1|0))+Math.abs(iy-(y1|0)); };
  gScore[start]=0; open.push({i:start,f:h(start)});
  const closed=new Uint8Array(MW*MH);
  let found=false, guard=0;
  while(open.length&&guard++<4000){
    let bi=0; for(let k=1;k<open.length;k++) if(open[k].f<open[bi].f) bi=k;
    const cur=open.splice(bi,1)[0].i;
    if(cur===goal){ found=true; break; }
    if(closed[cur]) continue; closed[cur]=1;
    const cx=cur%MW, cy=(cur/MW)|0;
    for(let d=0;d<4;d++){
      const nx=cx+(d===0?1:d===1?-1:0), ny=cy+(d===2?1:d===3?-1:0);
      if(nx<0||ny<0||nx>=MW||ny>=MH) continue;
      const ni=ny*MW+nx, w=WALL[ni];
      if(!(w===0||(w===7&&doorCell(nx,ny).open)||(w===8&&GAME.powered))) continue;
      const ng=gScore[cur]+1;
      if(ng<gScore[ni]){ gScore[ni]=ng; came[ni]=cur; open.push({i:ni,f:ng+h(ni)}); }
    }
  }
  if(!found) return null;
  const path=[]; let c=goal;
  while(c!==start&&c>=0){ path.push([c%MW+0.5,((c/MW)|0)+0.5]); c=came[c]; }
  path.reverse();
  if(path.length) path[path.length-1]=[x1,y1];
  return path;
}
function randomCellFar(minD){
  for(let t=0;t<40;t++){
    const x=1+((Math.random()*(MW-2))|0), y=1+((Math.random()*(MH-2))|0);
    if(!walkable(x,y)) continue;
    const d=Math.abs(x-E.x)+Math.abs(y-E.y);
    if(d>=minD) return [x+0.5,y+0.5];
  }
  return [E.x,E.y];
}
function entityUpdate(dt){
  if(E.dormantT>0){ E.dormantT-=dt; if(E.dormantT<=0){ E.state='wander'; } }
  const px=P.x, py=P.y;
  const dToP=dist2(E.x,E.y,px,py);
  // beam proximity triggers charge
  if(P.light&&dToP<7.5&&E.state!=='charge'){
    const ang=Math.atan2(E.y-py,E.x-px)-P.yaw;
    let a=ang; while(a>Math.PI)a-=2*Math.PI; while(a<-Math.PI)a+=2*Math.PI;
    if(Math.abs(a)<0.42&&lineOfSight(px,py,E.x,E.y)){
      E.state='charge'; E.speed=2.95; sfxCharge(); GAME.flashT=1.4;
      E.path=findPath(E.x,E.y,px,py); E.pi=0; E.repathT=0;
    }
  }
  // charging maintenance
  if(E.state==='charge'){
    E.repathT-=dt;
    const noisy=P.stepNoise>0||P.light;
    if(noisy||lineOfSight(E.x,E.y,px,py)) E.loseT=0; else E.loseT+=dt;
    if(E.loseT>2.6||dToP>11){ E.state='search'; E.searchT=6; E.path=null; }
    else if(E.repathT<=0){ E.path=findPath(E.x,E.y,px,py); E.pi=0; E.repathT=0.35; }
  }
  // hearing when very close (breathing) unless holding breath
  if(dToP<2.2&&!P.holding&&E.state!=='charge') heardNoise(px,py,false);
  // movement along path
  if(E.path&&E.pi<E.path.length){
    const t=E.path[E.pi];
    const dx=t[0]-E.x, dy=t[1]-E.y, d=Math.sqrt(dx*dx+dy*dy);
    if(d<0.08){ E.pi++; }
    else{
      const sp=E.speed*(E.state==='charge'?1:1)*(0.9+aggression*0.25);
      E.x+=dx/d*sp*dt; E.y+=dy/d*sp*dt;
      E.gait+=sp*dt;
      E.stepT-=dt;
      if(E.stepT<=0){
        E.stepT=E.state==='charge'?0.34:0.52;
        const dd=dist2(E.x,E.y,px,py);
        if(dd<14&&AC){
          const ang=Math.atan2(E.y-py,E.x-px)-P.yaw;
          sfxEntStep(clamp(1-dd/14,0.05,1)*(E.state==='charge'?1.2:0.8),Math.sin(ang));
        }
      }
    }
    E.stuckT+=dt;
    if(Math.abs(E.x-E.lx)<0.02&&Math.abs(E.y-E.ly)<0.02){ if(E.stuckT>2){ const rt=randomCellFar(4); E.path=findPath(E.x,E.y,rt[0],rt[1]); E.pi=0; E.stuckT=0; } }
    else { E.stuckT=0; E.lx=E.x; E.ly=E.y; }
  } else {
    // arrived
    if(E.state==='investigate'||E.state==='hunt'){
      E.state='search'; E.searchT=8+Math.random()*6;
    } else if(E.state==='search'){
      E.searchT-=dt;
      if(E.searchT<=0){ E.state='wander'; E.speed=0.55+aggression*0.2; }
      else if(!E.path||E.pi>=E.path.length){
        const t=randomCellFar(2);
        E.path=findPath(E.x,E.y,t[0],t[1]); E.pi=0;
      }
    } else if(E.state==='wander'||E.state==='dormant'){
      E.idleT-=dt;
      if(E.idleT<=0){
        E.idleT=2+Math.random()*5;
        const far=Math.random()<0.7?10:4;
        const t=randomCellFar(far);
        E.path=findPath(E.x,E.y,t[0],t[1]); E.pi=0;
        if(Math.random()<0.3) E.speed=0.4;
        else E.speed=0.55+aggression*0.2;
      }
    }
  }
  // idle knock in the dark
  E.knockT-=dt;
  if(E.knockT<=0){
    E.knockT=22+Math.random()*35;
    const dd=dist2(E.x,E.y,px,py);
    if(dd<18&&AC){ const ang=Math.atan2(E.y-py,E.x-px)-P.yaw; sfxKnock(clamp(Math.sin(ang),-1,1)); }
  }
  // kill
  if(dToP<0.55&&GAME.state==='play') killPlayer();
}
/* ============================== PLAYER ============================== */
const P={
  x:4.5,y:31.5,yaw:0.6,pitch:0,vx:0,vy:0,
  stamina:100,battery:100,light:true,lightI:1,
  crouch:false,wantCrouch:false,holding:false,breath:100,
  carrying:false,carryCount:0,bob:0,stepAcc:0,stepNoise:0,
  sprintLock:0,exhaust:0,fuseTicks:0
};
function resetPlayer(){
  P.x=startPos[0]; P.y=startPos[1]; P.yaw=0.6; P.pitch=0; P.vx=0; P.vy=0;
  P.stamina=100; P.battery=100; P.light=true; P.lightI=1;
  P.crouch=false; P.wantCrouch=false; P.holding=false; P.breath=100;
  P.carrying=false; P.carryCount=0; P.bob=0; P.stepAcc=0; P.stepNoise=0; P.sprintLock=0; P.exhaust=0;
}
function toggleLight(){
  if(P.battery<=0&&!P.light) { hint('the flashlight is dead'); return; }
  P.light=!P.light;
  if(AC) oneNoise(0.04,'highpass',3000,0,1,0.06,0,0.1);
}
function collide(nx,ny){
  const r=0.26;
  if(isWall(nx-r,P.y-r)||isWall(nx+r,P.y-r)||isWall(nx-r,P.y+r)||isWall(nx+r,P.y+r)) return true;
  return false;
}
function playerUpdate(dt){
  // crouch
  P.crouch=!!P.wantCrouch;
  // input vector
  let mx=0,my=0;
  if(keys.KeyW||keys.ArrowUp) my+=1;
  if(keys.KeyS||keys.ArrowDown) my-=1;
  if(keys.KeyA) mx-=1;
  if(keys.KeyD) mx+=1;
  if(keys.ArrowLeft) P.yaw-=1.9*dt;
  if(keys.ArrowRight) P.yaw+=1.9*dt;
  const wantSprint=(keys.ShiftLeft||keys.ShiftRight)&&my>0&&!P.crouch&&P.stamina>4&&P.exhaust<=0;
  let speed=P.crouch?1.05:(wantSprint?3.35:2.05);
  if(P.holding) speed*=0.75;
  const moving=(mx!==0||my!==0);
  // stamina
  if(wantSprint&&moving){ P.stamina-=20*dt; P.sprintLock=0.7; if(P.stamina<=0){ P.stamina=0; P.exhaust=2.5; } }
  else { P.sprintLock=Math.max(0,P.sprintLock-dt); if(P.sprintLock<=0) P.stamina=Math.min(100,P.stamina+13*dt); }
  if(P.exhaust>0) P.exhaust-=dt;
  // breath
  if(P.holding){ P.breath-=26*dt; if(P.breath<=0){ P.breath=0; P.holding=false; if(AC) sfxGasp(); emitNoise(P.x,P.y,7); } }
  else P.breath=Math.min(100,P.breath+14*dt);
  // move
  const dirX=Math.cos(P.yaw), dirY=Math.sin(P.yaw);
  let vx=0,vy=0;
  if(moving){
    const len=Math.sqrt(mx*mx+my*my)||1;
    const f=my/len, s=mx/len;
    vx=(dirX*f+Math.cos(P.yaw+Math.PI/2)*s)*speed;
    vy=(dirY*f+Math.sin(P.yaw+Math.PI/2)*s)*speed;
  }
  P.vx=lerp(P.vx,vx,1-Math.pow(0.0001,dt));
  P.vy=lerp(P.vy,vy,1-Math.pow(0.0001,dt));
  const nx=P.x+P.vx*dt, ny=P.y+P.vy*dt;
  if(!collide(nx,P.y)) P.x=nx; else P.vx=0;
  if(!collide(P.x,ny)) P.y=ny; else P.vy=0;
  // footsteps + noise
  const spd=Math.sqrt(P.vx*P.vx+P.vy*P.vy);
  if(spd>0.3){
    P.bob+=spd*dt*(P.crouch?2.4:3.4);
    P.stepAcc+=spd*dt;
    const stride=P.crouch?0.75:(wantSprint?0.62:0.7);
    if(P.stepAcc>=stride){
      P.stepAcc=0;
      const ft=floorTypeAt(P.x,P.y);
      let vol=P.crouch?0.05:(wantSprint?0.34:0.16);
      if(ft===1) vol*=2.1; if(ft===2) vol*=1.5;
      if(AC) sfxStep(Math.min(vol,0.5),ft);
      let rad=P.crouch?(P.holding?0.7:2):(wantSprint?13:7);
      if(ft===1) rad+=6; if(ft===2) rad+=4;
      emitNoise(P.x,P.y,rad);
      P.stepNoise=rad;
      GAME.stepFlash=0.12;
    }
  } else P.stepNoise=0;
  // flashlight battery + flicker
  if(P.light){
    P.battery=Math.max(0,P.battery-dt*0.46);
    if(P.battery<=0){ P.light=false; hint('the flashlight is dead'); }
  }
  let flick=1;
  if(P.battery<25) flick*=0.75+0.25*Math.sin(GAME.t*31+Math.sin(GAME.t*7)*4)*(P.battery/25);
  const dE=dist2(P.x,P.y,E.x,E.y);
  if(dE<6) flick*=0.6+0.4*Math.random();
  P.lightI=clamp(flick,0.05,1)*(P.battery>0?1:0);
  // flashlight hum noise
  GAME.flNoiseT-=dt;
  if(P.light&&GAME.flNoiseT<=0){ GAME.flNoiseT=1.7; emitNoise(P.x,P.y,3.2); }
  // interact prompt target
  GAME.prompt=null;
  if(!P.carrying){
    for(const f of FUSES) if(!f.taken&&dist2(P.x,P.y,f.x,f.y)<1.25){ GAME.prompt={t:'TAKE FUSE',act:'fuse',o:f}; break; }
  }
  if(!GAME.prompt&&P.carrying){
    for(const b of BREAKERS) if(!b.done&&dist2(P.x,P.y,b.x,b.y)<1.35){ GAME.prompt={t:'INSERT FUSE',act:'breaker',o:b}; break; }
  }
  if(!GAME.prompt){
    for(const d of DOORS) if(!d.open&&dist2(P.x,P.y,d.x+0.5,d.y+0.5)<1.25){ GAME.prompt={t:'OPEN DOOR',act:'door',o:d}; break; }
  }
  // geiger near fuses
  let fd=99; for(const f of FUSES) if(!f.taken){ const d=dist2(P.x,P.y,f.x,f.y); if(d<fd) fd=d; }
  P.fuseTicks-=dt;
  if(P.fuseTicks<=0&&AC&&fd<7){
    P.fuseTicks=clamp(fd/7,0,1)*0.9+0.05;
    sfxGeiger();
  }
}
function tryInteract(){
  if(GAME.state!=='play') return;
  const pr=GAME.prompt;
  if(!pr) return;
  if(pr.act==='fuse'){
    pr.o.taken=true; P.carrying=true;
    sfxPickup(); emitNoise(P.x,P.y,9);
    hint('fuse taken - find a breaker panel');
  } else if(pr.act==='breaker'){
    pr.o.done=true; P.carrying=false;
    GAME.fusesIn++;
    sfxInsert(); emitNoise(P.x,P.y,12);
    if(GAME.fusesIn>=3) powerOn();
    else hint('power restored '+GAME.fusesIn+'/3');
  } else if(pr.act==='door'){
    pr.o.open=true;
    WALL[pr.o.y*MW+pr.o.x]=0;
    sfxDoor(); emitNoise(P.x,P.y,10);
  }
}
function powerOn(){
  GAME.powered=true;
  for(const i of ELEV_CELLS) WALL[i]=0;
  sfxPower(); setTimeout(()=>sfxChime(),900);
  hint('the elevator has power');
  aggression=1; E.hearMul=1.3;
  emitNoise(46,18,60); // the whole facility hears the grid come alive
}
function killPlayer(){
  if(GAME.state!=='play') return;
  GAME.state='dead'; GAME.deadT=0;
  sfxDeath();
  if(document.pointerLockElement) document.exitPointerLock();
}
function winGame(){
  if(GAME.state!=='play') return;
  GAME.state='win'; GAME.winT=0;
  sfxChime();
  if(document.pointerLockElement) document.exitPointerLock();
  const t=GAME.runT|0;
  try{
    const best=+localStorage.getItem('sl_best')||0;
    if(!best||t<best) localStorage.setItem('sl_best',t);
  }catch(e){}
}
/* ============================== RENDER ============================== */
let SPX={};
function g0(){ return (Math.random()*10)|0; }
function C(r,g,b){ return (255<<24)|(b<<16)|(g<<8)|r; }
function genSprites(){
  const w=64,h=96,d=new Uint32Array(w*h);
  for(let y=0;y<h;y++){
    let half=0,cx=32;
    if(y<13){ const t=y/13; half=6+Math.sin(t*Math.PI)*7; cx=33+Math.sin(y*0.35)*1.4; }
    else if(y<18){ half=13; cx=32; }
    else if(y<56){ half=13-((y-18)/38)*4; cx=32; }
    else if(y<72){ half=9-((y-56)/16)*2; cx=32; }
    else { half=6-((y-72)/24)*2; cx=32; }
    for(let x=0;x<w;x++){
      const edge=half-Math.abs(x-cx);
      let a=0;
      if(edge>1.2) a=255;
      else if(edge>-0.6&&h2(x*7,y*3)>0.45) a=255;
      if(y>16&&y<74){
        const sway=Math.sin(y*0.09)*2.5;
        if(Math.abs(x-(14+sway))<3.2) a=255;
        if(Math.abs(x-(50+sway))<3.2) a=255;
      }
      if(a){
        let r=5,gg=5,b=7;
        if(h2(x,y*0.31)>0.94){ r=22+g0(); gg=26; b=32; }
        if(y<4||y>92){ r=2; gg=2; b=3; }
        d[y*w+x]=(255<<24)|(b<<16)|(gg<<8)|r;
      }
    }
  }
  SPX.ent={w:w,h:h,d:d};
  const fw=32,fh=32,fd=new Uint32Array(fh*fw);
  for(let y=0;y<fh;y++)for(let x=0;x<fw;x++){
    const dx=x-16,dy=y-16,r=Math.sqrt(dx*dx+dy*dy);
    if(r<5) fd[y*fw+x]=C(250,215,90);
    else if(r<7) fd[y*fw+x]=C(200,160,50);
    else if(r<11){ const k=1-(r-7)/4; if(k>0.25) fd[y*fw+x]=C(90*k+20,70*k+16,18*k+6); }
  }
  SPX.fuse={w:fw,h:fh,d:fd};
  SPX.brkOff=genBrk(0); SPX.brkOn=genBrk(1);
}
function genBrk(on){
  const w=48,h=64,d=new Uint32Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    if(x<3||x>44||y<3||y>60) continue;
    let v=52+(h2(x,y)-0.5)*8;
    if(x<6||x>41||y<6||y>57) v=34;
    if(y>10&&y<14&&x>8&&x<39) v=26;
    d[y*w+x]=C(v,v,v+2);
  }
  for(let i=0;i<3;i++){
    const sx=10+i*12;
    for(let y=20;y<34;y++)for(let x=sx;x<sx+7;x++) d[y*w+x]=C(30,30,33);
    const top=on?22:28;
    for(let y=top;y<32;y++)for(let x=sx+1;x<sx+6;x++) d[y*w+x]=C(120,110,90);
    const col=on?C(90,230,120):C(120,30,26);
    d[17*w+sx+3]=col; d[17*w+sx+4]=col;
  }
  for(let x=14;x<34;x++){ d[44*w+x]=C(70,66,40); d[45*w+x]=C(70,66,40); d[46*w+x]=C(60,56,36); }
  return {w:w,h:h,d:d};
}
function atten(d){ const a=1-d/10; return a<=0?0:Math.pow(a,1.1); }
const spriteList=new Array(16); let spriteCount=0;
function buildSprites(){
  spriteCount=0;
  spriteList[spriteCount++]={sp:SPX.ent,x:E.x,y:E.y,hf:1.28,em:0};
  for(const f of FUSES) if(!f.taken) spriteList[spriteCount++]={sp:SPX.fuse,x:f.x,y:f.y,hf:0.34,em:7,bob:true};
  for(const b of BREAKERS) spriteList[spriteCount++]={sp:b.done?SPX.brkOn:SPX.brkOff,x:b.sx,y:b.sy,hf:0.78,em:b.done?3:2};
}
const DBG=(typeof location!=='undefined'&&location.search.match(/dbg=(\w+)/)||[])[1]||'';
function render(){
  const dirX=Math.cos(P.yaw), dirY=Math.sin(P.yaw);
  const planeX=-dirY*0.66, planeY=dirX*0.66;
  const bobY=Math.sin(P.bob)*IH*0.012*(P.crouch?0.5:1);
  const centerY=(IH*0.5+P.pitch*IH*0.85+bobY)|0;
  const amb=GAME.powered?0.09:0.062;
  const beamBase=P.light?1.45*P.lightI:0;
  const fogK=d=>{ const f=Math.min(1,1.22-d/10.5); return f<=0?0:Math.pow(f,1.4); };
  // ---- walls first (records spans for floor masking) ----
  for(let x=0;x<IW;x++){
    const rdx=dirX+planeX*rayDX[x], rdy=dirY+planeY*rayDX[x];
    let mapX=P.x|0, mapY=P.y|0;
    const ddx=rdx===0?1e30:Math.abs(1/rdx), ddy=rdy===0?1e30:Math.abs(1/rdy);
    let stepXs,stepYs,sdx,sdy;
    if(rdx<0){ stepXs=-1; sdx=(P.x-mapX)*ddx; } else { stepXs=1; sdx=(mapX+1-P.x)*ddx; }
    if(rdy<0){ stepYs=-1; sdy=(P.y-mapY)*ddy; } else { stepYs=1; sdy=(mapY+1-P.y)*ddy; }
    let side=0,type=0,guard=0;
    while(guard++<128){
      if(sdx<sdy){ sdx+=ddx; mapX+=stepXs; side=0; } else { sdy+=ddy; mapY+=stepYs; side=1; }
      if(mapX<0||mapY<0||mapX>=MW||mapY>=MH){ type=1; break; }
      const w=WALL[mapY*MW+mapX];
      if(w>0){ type=w; break; }
    }
    const perp=Math.max(0.02,side===0?sdx-ddx:sdy-ddy);
    zbuf[x]=perp;
    const lineH=IH/perp;
    const wt=centerY-lineH*0.5;
    wallTopF[x]=wt; wallBotF[x]=wt+lineH;
    if(type===0) continue;
    let wallX=side===0?P.y+perp*rdy:P.x+perp*rdx;
    wallX-=Math.floor(wallX);
    let texX=(wallX*TS)|0;
    if((side===0&&rdx>0)||(side===1&&rdy<0)) texX=TS-1-texX;
    let b=amb+beamBase*coneF[x]*atten(perp);
    let lvl=(b*16)|0; if(lvl<0)lvl=0; else if(lvl>15)lvl=15;
    if(side===1) lvl=(lvl*0.8)|0;
    if(type===3&&lvl<1) lvl=1;
    const ti=type===7?6:type===8?(GAME.powered?8:7):type-1;
    const sh=SH[ti];
    const y0=Math.max(0,Math.ceil(wt)), y1=Math.min(IH-1,(wt+lineH)|0);
    const step=TS/lineH;
    let texPos=(y0-wt)*step;
    let o=y0*IW+x;
    for(let y=y0;y<=y1;y++){
      const ty=texPos|0; texPos+=step;
      F32[o]=sh[(lvl<<12)|((ty&63)<<6)|texX];
      o+=IW;
    }
  }
  // ---- floor & ceiling rows (outside wall spans only) ----
  const leftX=dirX-planeX, leftY=dirY-planeY;
  const stepBX=2*planeX/IW, stepBY=2*planeY/IW;
  const wOffU=(GAME.t*3.1)|0, wOffV=(GAME.t*1.9)|0;
  for(let y=0;y<IH;y++){
    if(DBG==='nofloor'&&y!==((centerY|0))){ for(let x=0;x<IW;x++){ if(y<=wallBotF[x]||y>=wallTopF[x]) F32[y*IW+x]=0; } continue; }
    const dy=y-centerY;
    const rowOff=y*IW;
    const isFloor=dy>0;
    if(dy===0) continue;
    const rowDist=(0.5*IH)/Math.abs(dy);
    const fg=fogK(rowDist)*16;
    if(amb*fg+beamBase*atten(rowDist)*fg<0.05){ 
      for(let x=0;x<IW;x++){ if(isFloor){ if(y<=wallBotF[x]) F32[rowOff+x]=0; } else { if(y>=wallTopF[x]) F32[rowOff+x]=0; } }
      continue; 
    }
    const base=amb*fg;
    let vc=rowDist/2.4; if(vc>1)vc=1; vc=vc*vc;
    const beamK=beamBase*atten(rowDist)*fg*vc;
    let fx=P.x+rowDist*leftX, fy=P.y+rowDist*leftY;
    const sx=rowDist*stepBX, sy=rowDist*stepBY;
    for(let x=0;x<IW;x++,fx+=sx,fy+=sy){
      if(isFloor){ if(y<=wallBotF[x]) continue; } else { if(y>=wallTopF[x]) continue; }
      const cxi=fx|0, cyi=fy|0;
      if(cxi<0||cyi<0||cxi>=MW||cyi>=MH){ F32[rowOff+x]=0; continue; }
      let l=(base+beamK*coneF[x])|0; if(l<0)l=0; else if(l>15)l=15;
      if(l===0){ F32[rowOff+x]=0; continue; }
      const ft=FLR[cyi*MW+cxi];
      const tI=isFloor?(ft===1?10:ft===2?11:9):12;
      let u=((fx*TS)|0)&63, v=((fy*TS)|0)&63;
      if(ft===1){ u=(u+wOffU)&63; v=(v+wOffV)&63; }
      F32[rowOff+x]=SH[tI][(l<<12)|(v<<6)|u];
    }
  }
  // ---- sprites ----
  if(DBG!=='nospr'){
  buildSprites();
  const invDet=1/(planeX*dirY-dirX*planeY);
  for(let s=0;s<spriteCount;s++){
    const sp=spriteList[s];
    const rx=sp.x-P.x, ry=sp.y-P.y;
    const tX=invDet*(dirY*rx-dirX*ry);
    const tY=invDet*(-planeY*rx+planeX*ry);
    if(tY<0.12) continue;
    const scrX=((IW*0.5)*(1+tX/tY));
    const floorY=centerY+IH/(2*tY);
    const dh=IH/tY*sp.hf;
    const dw=dh*(sp.sp.w/sp.sp.h);
    const top=floorY-dh;
    const x0=Math.max(0,Math.ceil(scrX-dw*0.5)), x1=Math.min(IW-1,(scrX+dw*0.5)|0);
    if(x1<x0) continue;
    const y0=Math.max(0,Math.ceil(top)), y1=Math.min(IH-1,floorY|0);
    if(y1<y0) continue;
    const shim=(sp.bob||sp.sp===SPX.ent)?((Math.sin(GAME.t*2.1)*1.5)|0):0;
    for(let x=x0;x<=x1;x++){
      if(tY>=zbuf[x]) continue;
      let b=amb+beamBase*coneF[x]*atten(tY);
      let lvl=(b*16)|0; if(lvl<0)lvl=0; else if(lvl>15)lvl=15;
      if(sp.em&&lvl<sp.em) lvl=sp.em;
      const u=(((x-(scrX-dw*0.5))/dw)*sp.sp.w+shim)|0;
      if(u<0||u>=sp.sp.w) continue;
      const vScale=sp.sp.h/dh;
      for(let y=y0;y<=y1;y++){
        const v=((y-top)*vScale)|0;
        if(v<0||v>=sp.sp.h) continue;
        const c=sp.sp.d[v*sp.sp.w+u];
        if((c>>>24)<150) continue;
        const k=(lvl+1)/16;
        const r=((c&255)*k)|0, g=(((c>>8)&255)*k)|0, bb=(((c>>16)&255)*k)|0;
        F32[y*IW+x]=(255<<24)|(bb<<16)|(g<<8)|r;
      }
    }
  }
  }
  offctx.putImageData(img,0,0);
  hctx.imageSmoothingEnabled=false;
  hctx.drawImage(off,0,0,cv.width,cv.height);
}
const wallTopF=new Float32Array(320), wallBotF=new Float32Array(320);
/* ============================== UI ============================== */
let vignette=null, grainC=[], scanPat=null;
const GAME={state:'menu',t:0,runT:0,introT:99,fusesIn:0,powered:false,deadT:0,winT:0,flashT:0,stepFlash:0,flNoiseT:0,hintMsg:'',hintT:0,prox:0,dreadT:8,heartT:0,menuT:0};
const INTRO=[[1,'cold. wet. dark.'],[5,'find the fuses. feed the breakers.'],[10,'the facility listens.']];
function makeGrain(){
  for(let i=0;i<3;i++){
    const c=document.createElement('canvas'); c.width=160; c.height=90;
    const g=c.getContext('2d'); const im=g.createImageData(160,90);
    for(let p=0;p<160*90;p++){ const v=(Math.random()*255)|0; im.data[p*4]=v; im.data[p*4+1]=v; im.data[p*4+2]=v; im.data[p*4+3]=255; }
    g.putImageData(im,0,0); grainC.push(c);
  }
}
function makeScan(){
  const c=document.createElement('canvas'); c.width=4; c.height=3;
  const g=c.getContext('2d');
  g.fillStyle='rgba(0,0,0,0.16)'; g.fillRect(0,2,4,1);
  scanPat=hctx2.createPattern(c,'repeat');
}
function resetGame(){
  resetPlayer();
  E.x=entSpawn[0]; E.y=entSpawn[1]; E.state='dormant'; E.path=null; E.pi=0; E.speed=0.55;
  E.target=null; E.searchT=0; E.idleT=1+Math.random()*3; E.lastKnown=null; E.loseT=0; E.repathT=0;
  E.stuckT=0; E.hearMul=1; E.dormantT=70+Math.random()*25; E.knockT=25+Math.random()*30; E.gait=0;
  aggression=0;
  for(const f of FUSES){ f.taken=false; }
  for(const b of BREAKERS){ b.done=false; }
  for(const d of DOORS){ d.open=false; WALL[d.y*MW+d.x]=7; }
  for(const i of ELEV_CELLS) WALL[i]=8;
  GAME.runT=0; GAME.fusesIn=0; GAME.powered=false; GAME.deadT=0; GAME.winT=0;
  GAME.introT=99; GAME.flashT=0; GAME.stepFlash=0; GAME.flNoiseT=0; GAME.hintT=0; GAME.prox=0; GAME.dreadT=6; GAME.heartT=0;
  if(AC){ A.droneG.gain.value=0; A.ebrG.gain.value=0; A.humG.gain.value=0; A.pbrG.gain.value=0; }
}
function gameClick(e){
  e.preventDefault&&e.preventDefault();
  if(GAME.state==='menu'){ startRun(); }
  else if(GAME.state==='pause'){ resumeGame(); }
  else if(GAME.state==='dead'){ if(GAME.deadT>0.8) restartRun(); }
  else if(GAME.state==='win'){ if(GAME.winT>0.8) restartRun(); }
  else if(GAME.state==='play'&&!locked){ lockPointer(); }
}
function startRun(){ aInit(); resetGame(); GAME.state='play'; GAME.introT=0; lockPointer(); sfxClick(); }
function restartRun(){ resetGame(); GAME.state='play'; GAME.introT=0; lockPointer(); sfxClick(); }
function pauseGame(){ if(GAME.state==='play'){ GAME.state='pause'; if(document.pointerLockElement) document.exitPointerLock(); } }
function resumeGame(){ GAME.state='play'; lockPointer(); }
function hint(m){ GAME.hintMsg=m; GAME.hintT=5; }
/* ============================== DREAD / AUDIO DIRECTOR ============================== */
function updateDread(dt){
  let d=dist2(P.x,P.y,E.x,E.y);
  if(!isFinite(d)){ d=99; window._badD=true; }
  GAME.prox=clamp(1-d/11,0,1);
  window._dbg={px:P.x,py:P.y,ex:E.x,ey:E.y,d:d,prox:GAME.prox,st:E.state,li:P.lightI,bat:P.battery};
  if(E.state==='charge') GAME.prox=Math.max(GAME.prox,0.7);
  if(AC){
    const tgt=lerp(20000,520,GAME.prox*GAME.prox);
    A.lp.frequency.value=lerp(A.lp.frequency.value,tgt,clamp(dt*4,0,1));
    A.droneG.gain.value=lerp(A.droneG.gain.value,GAME.prox*GAME.prox*0.2,clamp(dt*3,0,1));
    A.ebrG.gain.value=lerp(A.ebrG.gain.value,GAME.prox*0.045,clamp(dt*3,0,1));
    A.radG.gain.value=0.011+GAME.prox*0.05+(E.state==='charge'?0.04:0);
    const spd=Math.sqrt(P.vx*P.vx+P.vy*P.vy);
    let pb=(spd/3.3)*0.05+(P.stamina<30?0.03:0);
    if(P.holding) pb=0;
    A.pbrG.gain.value=lerp(A.pbrG.gain.value,pb,clamp(dt*2,0,1));
    A.humG.gain.value=lerp(A.humG.gain.value,GAME.fusesIn*0.008,clamp(dt,0,1));
    // heartbeat
    GAME.heartT-=dt;
    if(GAME.prox>0.3&&GAME.heartT<=0){ GAME.heartT=60/(64+95*GAME.prox); sfxHeart(0.1+GAME.prox*0.25); }
    // dread one-shots
    GAME.dreadT-=dt;
    if(GAME.dreadT<=0){
      GAME.dreadT=11+Math.random()*26;
      const r=Math.random();
      const pan=Math.random()*2-1;
      if(r<0.3) sfxClang(pan,true);
      else if(r<0.5) sfxGroan();
      else if(r<0.75) sfxDrip();
      else sfxWhisper();
    }
    if(Math.random()<dt*0.05) sfxSquelch();
  }
  // breathing hold
  if(keys.Space&&!P.holding&&P.breath>10){ P.holding=true; }
  if(!keys.Space&&P.holding){ P.holding=false; }
  // flashlight beam flash feedback
  GAME.flashT=Math.max(0,GAME.flashT-dt);
  GAME.stepFlash=Math.max(0,GAME.stepFlash-dt);
  // shake
  if(GAME.prox>0.75&&GAME.state==='play'){
    const s=(GAME.prox-0.75)*8;
    cv.style.transform='translate('+((Math.random()-0.5)*s)+'px,'+((Math.random()-0.5)*s)+'px)';
  } else cv.style.transform='';
}
/* ============================== HUD DRAW ============================== */
function drawHUD(){
  const g=hctx2, W=hud.width, H=hud.height;
  const u=W/1280;
  g.setTransform(1,0,0,1,0,Math.round(10*u));
  g.clearRect(0,0,W,H);
  g.imageSmoothingEnabled=false;
  // danger vignette
  const vg=clamp(0.22+GAME.prox*0.6+(GAME.state==='dead'?0.8:0),0,1);
  if(DBG!=='novig'&&DBG!=='nohud'){ if(!vignette){
    vignette=g.createRadialGradient(W/2,H/2,H*0.32,W/2,H/2,H*0.78);
    vignette.addColorStop(0,'rgba(0,0,0,0)'); vignette.addColorStop(1,'rgba(0,0,0,1)');
  }
  g.globalAlpha=vg; g.fillStyle=vignette; g.fillRect(0,0,W,H); g.globalAlpha=1; }
  // grain
  const ga=clamp(GAME.state==='menu'?0.13:0.05+GAME.prox*0.12+(P.light?0:0.04),0,1);
  g.globalAlpha=ga;
  if(DBG!=='nograin'&&DBG!=='nohud') g.drawImage(grainC[(GAME.t*13|0)%3],0,0,W,H);
  g.globalAlpha=1;
  // scanlines
  if(DBG!=='noscan'&&DBG!=='nohud') { g.fillStyle=scanPat; g.fillRect(0,0,W,H); }
  const st=GAME.state;
  if(st==='menu'){ drawMenu(g,W,H,u); return; }
  if(st==='pause'){ drawCenter(g,W,H,'PAUSED','click to resume   R restart   sens '+mouseSens.toFixed(4),u); return; }
  if(st==='dead'){ drawDead(g,W,H,u); return; }
  if(st==='win'){ drawWin(g,W,H,u); return; }
  // play HUD
  g.font=(10*u*2|0)+'px monospace'; g.textBaseline='top';
  // battery
  const bw=150*u, bh=10*u, bx=24*u, by=H-24*u-bh;
  g.fillStyle='rgba(255,255,255,0.25)'; g.fillText(P.battery>0?'LIGHT':'LIGHT DEAD',bx,by-14*u);
  g.strokeStyle='rgba(255,255,255,0.5)'; g.strokeRect(bx,by,bw,bh);
  g.fillStyle=P.battery<25?'rgba(255,120,90,0.9)':'rgba(230,230,220,0.85)';
  g.fillRect(bx+2,by+2,(bw-4)*P.battery/100,bh-4);
  // stamina
  g.fillStyle='rgba(255,255,255,0.3)'; g.fillRect(bx,by-bh-6*u,bw*P.stamina/100,3*u);
  // breath
  if(P.breath<99){ g.fillStyle='rgba(150,200,255,0.5)'; g.fillRect(bx,by+bh+4*u,bw*P.breath/100,2*u); }
  // fuses
  g.fillStyle='rgba(255,255,255,0.6)'; g.textAlign='right';
  g.fillText('POWER '+GAME.fusesIn+'/3',W-24*u,24*u);
  for(let i=0;i<3;i++){
    g.fillStyle=i<GAME.fusesIn?'rgba(140,230,150,0.9)':'rgba(255,255,255,0.25)';
    g.fillRect(W-24*u-(3-i)*18*u,40*u,10*u,10*u);
  }
  if(P.carrying){ g.fillStyle='rgba(250,215,90,0.9)'; g.fillText('CARRYING FUSE',W-24*u,58*u); }
  g.textAlign='left';
  // prompt
  if(GAME.prompt){
    g.textAlign='center'; g.fillStyle='rgba(240,240,235,0.9)';
    g.font=(11*u*2|0)+'px monospace';
    g.fillText('[E] '+GAME.prompt.t,W/2,H*0.72);
    g.textAlign='left';
  }
  // hint
  if(GAME.hintT>0){
    g.textAlign='center'; g.globalAlpha=Math.min(1,GAME.hintT);
    g.fillStyle='rgba(220,220,215,0.8)'; g.font=(10*u*2|0)+'px monospace';
    g.fillText(GAME.hintMsg,W/2,H*0.2);
    g.globalAlpha=1; g.textAlign='left';
  }
  // intro
  if(GAME.introT!==undefined){
    for(const it of INTRO){
      const a=GAME.introT-it[0];
      if(a>0&&a<4.5){ g.textAlign='center'; g.globalAlpha=clamp(Math.min(1,4.5-a)*0.85,0,1); g.fillStyle='rgba(210,210,205,0.9)'; g.font=(10*u*2|0)+'px monospace'; g.fillText(it[1],W/2,H*0.32+(it[0]*14*u)); g.globalAlpha=1; g.textAlign='left'; }
    }
  }
  if(GAME.flashT>0){ g.fillStyle='rgba(255,255,255,'+(GAME.flashT*0.25)+')'; g.fillRect(0,0,W,H); }
}
function drawCenter(g,W,H,a,b,u){
  g.textAlign='center'; g.textBaseline='middle';
  g.fillStyle='rgba(235,235,230,0.95)';
  g.font=(26*u*2|0)+'px monospace'; g.fillText(a,W/2,H*0.42);
  g.font=(10*u*2|0)+'px monospace'; g.fillStyle='rgba(200,200,195,0.8)';
  g.fillText(b,W/2,H*0.52);
  g.textAlign='left'; g.textBaseline='top';
}
function drawMenu(g,W,H,u){
  g.textAlign='center'; g.textBaseline='middle';
  const fl=0.8+0.2*Math.sin(GAME.t*2.3)+0.06*Math.random();
  g.globalAlpha=clamp(fl,0,1);
  g.fillStyle='rgba(240,240,235,0.95)';
  g.font=(34*u*2|0)+'px monospace';
  g.fillText('SIGNAL LOST',W/2,H*0.30);
  g.globalAlpha=1;
  g.font=(11*u*2|0)+'px monospace'; g.fillStyle='rgba(190,190,185,0.75)';
  g.fillText('the facility listens',W/2,H*0.38);
  g.font=(9*u*2|0)+'px monospace'; g.fillStyle='rgba(170,170,165,0.65)';
  g.fillText('WASD move   MOUSE look   SHIFT sprint   C crouch',W/2,H*0.52);
  g.fillText('F light   E interact   SPACE hold breath   M mute   G fullscreen',W/2,H*0.57);
  g.fillText('it is blind. it hears everything. walk soft.',W/2,H*0.64);
  let best=0; try{ best=+localStorage.getItem('sl_best')||0; }catch(e){}
  if(best) g.fillText('best escape: '+fmtT(best),W/2,H*0.68);
  g.fillStyle='rgba(240,240,235,'+(0.55+0.45*Math.sin(GAME.t*3))+')';
  g.font=(12*u*2|0)+'px monospace';
  g.fillText('CLICK TO BEGIN',W/2,H*0.8);
  g.textAlign='left'; g.textBaseline='top';
}
function drawDead(g,W,H,u){
  GAME.deadT+=0; // advanced in loop
  const a=clamp(GAME.deadT/1.2,0,1);
  g.fillStyle='rgba(0,0,0,'+a+')'; g.fillRect(0,0,W,H);
  if(GAME.deadT>1){
    g.textAlign='center'; g.textBaseline='middle';
    g.fillStyle='rgba(235,235,230,'+clamp((GAME.deadT-1)/1,0,1)+')';
    g.font=(30*u*2|0)+'px monospace';
    g.fillText('SIGNAL LOST',W/2,H*0.42);
    g.font=(11*u*2|0)+'px monospace'; g.fillStyle='rgba(180,180,175,'+clamp((GAME.deadT-1.6)/1,0,1)+')';
    g.fillText('it heard you. '+fmtT(GAME.runT|0)+' in the dark.',W/2,H*0.5);
    if(GAME.deadT>2.2){
      g.fillStyle='rgba(240,240,235,'+(0.5+0.4*Math.sin(GAME.t*3))*clamp((GAME.deadT-2.2),0,1)+')';
      g.font=(12*u*2|0)+'px monospace';
      g.fillText('CLICK TO TRY AGAIN',W/2,H*0.62);
    }
    g.textAlign='left'; g.textBaseline='top';
  }
}
function drawWin(g,W,H,u){
  const a=clamp(GAME.winT/1.5,0,1);
  g.fillStyle='rgba(10,12,14,'+a+')'; g.fillRect(0,0,W,H);
  if(GAME.winT>1.5){
    g.textAlign='center'; g.textBaseline='middle';
    g.fillStyle='rgba(240,240,235,'+clamp((GAME.winT-1.5)/1,0,1)+')';
    g.font=(30*u*2|0)+'px monospace';
    g.fillText('POWER RESTORED',W/2,H*0.42);
    let best=0; try{ best=+localStorage.getItem('sl_best')||0; }catch(e){}
    g.font=(11*u*2|0)+'px monospace'; g.fillStyle='rgba(190,190,185,'+clamp((GAME.winT-2)/1,0,1)+')';
    g.fillText('you escaped in '+fmtT(GAME.runT|0)+(best?'   best '+fmtT(best):''),W/2,H*0.5);
    if(GAME.winT>2.6){
      g.fillStyle='rgba(240,240,235,'+(0.5+0.4*Math.sin(GAME.t*3))*clamp((GAME.winT-2.6),0,1)+')';
      g.fillText('CLICK TO PLAY AGAIN',W/2,H*0.62);
    }
    g.textAlign='left'; g.textBaseline='top';
  }
}
function fmtT(s){ return (s/60|0)+':'+('0'+(s%60)).slice(-2); }
/* ============================== LOOP ============================== */
let lastT=0, lowT=0, highT=0;
function loop(ts){
  requestAnimationFrame(loop);
  if(!lastT) lastT=ts;
  let dt=(ts-lastT)/1000; lastT=ts;
  if(dt>0.1) dt=0.1;
  GAME.t+=dt;
  // perf ema + adaptive resolution
  fpsEma=lerp(fpsEma,1/Math.max(dt,0.001),0.05);
  adaptT+=dt;
  if(adaptT>2.5){
    adaptT=0;
    if(fpsEma<38&&resIdx<3){ setRes(resIdx+1); lowT=0; }
    else if(fpsEma>52){ highT+=2.5; if(highT>7&&resIdx>0){ setRes(resIdx-1); highT=0; } }
    else highT=0;
  }
  if(fpsDbg&&location.search.indexOf('hud')<0&&((GAME.t*2)|0)!==loop._lt){ loop._lt=(GAME.t*2)|0; document.title='SIGNAL LOST '+fpsEma.toFixed(0)+'fps r'+resIdx; }
  if(DBG==='freeze'&&GAME.state==='play'&&(GAME._fc=(GAME._fc||0)+1)>2) GAME.state='__frozen';
  const st=GAME.state;
  if(st==='play'){
    GAME.runT+=dt; GAME.introT+=dt;
    playerUpdate(dt);
    entityUpdate(dt);
    updateDread(dt);
    if(GAME.powered){
      const cx=P.x|0, cy=P.y|0;
      if(cx===46&&(cy===18||cy===19)) winGame();
    }
    render();
  } else if(st==='dead'){
    GAME.deadT+=dt; updateDread(0.0001);
  } else if(st==='win'){
    GAME.winT+=dt;
  } else if(st==='menu'){
    GAME.menuT+=dt;
  }
  if(DBG!=='nohud') drawHUD();
    if(DBG==='copy'){ hctx2.imageSmoothingEnabled=false; hctx2.clearRect(0,0,hud.width,hud.height); hctx2.drawImage(cv,0,0,hud.width,hud.height); }
  if(fpsDbg&&location.search.indexOf('hud')>=0){
    GAME._hp=(GAME._hp||0)+1;
    if(GAME._hp%18===0){
      try{
        const W=hud.width,H=hud.height;
        const d=hctx2.getImageData(0,0,W,H).data;
        let hr='';
        const HR=[330,360,390,547,568,590,655,676]; for(let k=0;k<HR.length;k++){ const yy=HR[k]; let mx=0,sg=0,n=0; for(let xx=0;xx<W;xx+=6){ const i=(yy*W+xx)*4; const l=(d[i]+d[i+1]+d[i+2])/3; if(l>mx)mx=l; sg+=l; n++; } hr+=yy+':'+(mx|0)+'/'+((sg/n)|0)+' '; }
        const cd=offctx.getImageData(0,0,IW,IH).data; let top2=[];
        for(let yy=0;yy<IH;yy++){ let mx=0; for(let xx=0;xx<IW;xx+=2){ const i=(yy*IW+xx)*4; const l=(cd[i]+cd[i+1]+cd[i+2])/3; if(l>mx)mx=l; } top2.push([mx,yy]); }
        top2.sort(function(a,b){return b[0]-a[0];}); let gr='';
        for(let k=0;k<5;k++) gr+=(top2[k][0]|0)+'@'+top2[k][1]+' ';
        const dd=hctx.getImageData(0,0,cv.width,cv.height).data; let top=[];
        for(let yy=0;yy<cv.height;yy+=2){ let mx=0; for(let xx=0;xx<cv.width;xx+=4){ const i=(yy*cv.width+xx)*4; const l=(dd[i]+dd[i+1]+dd[i+2])/3; if(l>mx)mx=l; } top.push([mx,yy]); }
        top.sort(function(a,b){return b[0]-a[0];}); let dr='';
        for(let k=0;k<5;k++) dr+=(top[k][0]|0)+'@'+top[k][1]+' ';
        const cs=getComputedStyle(cv),cs2=getComputedStyle(hud);
        const rc=cv.getBoundingClientRect(),rh=hud.getBoundingClientRect();
        document.title='HUD['+hr+']DISP['+dr+']CV['+gr+']gcss'+cs.width+'x'+cs.height+'|ir'+cs.imageRendering+'|hcss'+cs2.width+'x'+cs2.height+'|dpr'+(window.devicePixelRatio||1)+'|rect'+Math.round(rc.width)+'x'+Math.round(rc.height)+'@'+Math.round(rc.top)+'|hr'+Math.round(rh.width)+'x'+Math.round(rh.height)+'@'+Math.round(rh.top);
      }catch(e){ document.title='HPERR '+String(e).slice(0,60); }
    }
  }
}
/* ============================== BOOT ============================== */
let errShown=false;
addEventListener('error',function(e){ if(!errShown){ errShown=true; try{document.title='ERR: '+String(e.message).slice(0,60);}catch(x){} } });
function boot(){
  cv=document.getElementById('game');
  hud=document.getElementById('hud');
  hctx=cv.getContext('2d',{alpha:false});
  hctx2=hud.getContext('2d');
  parseMap(); buildDoorMap();
  genTextures(); genSprites();
  makeGrain();
  setRes(resIdx);
  resizeAll(); makeScan();
  setupInput();
  resetGame();
  if(location.search.indexOf('autostart')>=0){ GAME.state='play'; GAME.introT=0; }
  GAME.state='menu';
  requestAnimationFrame(loop);
}
boot();
