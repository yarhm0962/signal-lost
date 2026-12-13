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
    if(Math.abs(E.x-E.lx)<0.02&&Math.abs(E.y-E.ly)<0.02){ if(E.stuckT>2){ E.path=findPath(E.x,E.y,randomCellFar(4)[0],randomCellFar(4)[1]); E.pi=0; E.stuckT=0; } }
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
