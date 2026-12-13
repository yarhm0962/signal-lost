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
