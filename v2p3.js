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
