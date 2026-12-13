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
