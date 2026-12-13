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
