
/* =============================== AUDIO =============================== */
/* Everything is synthesized at runtime. One AudioContext per session,
   the graph is rebuilt on every restart so nothing stacks. */
let AC = null;
const AU = {
  ok: false, muted: false,
  master: null, lpf: null, dryG: null, conv: null, revG: null,
  loops: [], radioG: null, radioF: null,
  droneOsc: [], droneF: null, droneG: null,
  rumbleOsc: null, rumbleG: null,
  entPan: null, entG: null, breathG: null,
  fear: 0
};
function noiseBuffer(sec) {
  const n = (AC.sampleRate * sec) | 0;
  const b = AC.createBuffer(2, n, AC.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  }
  return b;
}
function makeIR(sec, decay) {
  const n = (AC.sampleRate * sec) | 0;
  const b = AC.createBuffer(2, n, AC.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * (i < 400 ? 0.4 : 1);
    }
  }
  return b;
}
function route(node, rev) {
  node.connect(AU.dryG);
  if (rev > 0) { const g = AC.createGain(); g.gain.value = rev; node.connect(g); g.connect(AU.conv); }
}
function loopSrc(buf) { const s = AC.createBufferSource(); s.buffer = buf; s.loop = true; AU.loops.push(s); return s; }

function aInit() {
  aTeardown();
  if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
  if (AC.state === 'suspended') AC.resume();
  AU.master = AC.createGain(); AU.master.gain.value = AU.muted ? 0 : 0.9;
  AU.lpf = AC.createBiquadFilter(); AU.lpf.type = 'lowpass'; AU.lpf.frequency.value = 19500; AU.lpf.Q.value = 0.4;
  const comp = AC.createDynamicsCompressor();
  comp.threshold.value = -18; comp.ratio.value = 8;
  AU.master.connect(AU.lpf); AU.lpf.connect(comp); comp.connect(AC.destination);
  AU.conv = AC.createConvolver(); AU.conv.buffer = makeIR(2.4, 2.8);
  AU.revG = AC.createGain(); AU.revG.gain.value = 0.55;
  AU.conv.connect(AU.revG); AU.revG.connect(AU.master);
  AU.dryG = AC.createGain(); AU.dryG.gain.value = 1; AU.dryG.connect(AU.master);

  // radio static (always present, swells with entity proximity)
  const r = loopSrc(noiseBuffer(2));
  AU.radioF = AC.createBiquadFilter(); AU.radioF.type = 'bandpass'; AU.radioF.frequency.value = 1500; AU.radioF.Q.value = 0.7;
  AU.radioG = AC.createGain(); AU.radioG.gain.value = 0.014;
  r.connect(AU.radioF); AU.radioF.connect(AU.radioG); AU.radioG.connect(AU.dryG);
  r.start();

  // fear drone
  AU.droneF = AC.createBiquadFilter(); AU.droneF.type = 'lowpass'; AU.droneF.frequency.value = 130; AU.droneF.Q.value = 2;
  AU.droneG = AC.createGain(); AU.droneG.gain.value = 0.016;
  for (const f of [46, 46.8, 92.5]) {
    const o = AC.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
    o.connect(AU.droneF); o.start(); AU.droneOsc.push(o); AU.loops.push(o);
  }
  AU.droneF.connect(AU.droneG); AU.droneG.connect(AU.dryG);

  // sub-bass rumble (entity proximity)
  AU.rumbleOsc = AC.createOscillator(); AU.rumbleOsc.type = 'sine'; AU.rumbleOsc.frequency.value = 33;
  AU.rumbleG = AC.createGain(); AU.rumbleG.gain.value = 0;
  AU.rumbleOsc.connect(AU.rumbleG); AU.rumbleG.connect(AU.dryG);
  AU.rumbleOsc.start(); AU.loops.push(AU.rumbleOsc);

  // entity body: panned wet breathing
  AU.entPan = AC.createPanner(); AU.entPan.panningModel = 'HRTF';
  AU.entPan.distanceModel = 'exponential'; AU.entPan.refDistance = 1.2; AU.entPan.rolloffFactor = 1.4;
  AU.entG = AC.createGain(); AU.entG.gain.value = 0;
  const br = loopSrc(noiseBuffer(3));
  const bf = AC.createBiquadFilter(); bf.type = 'lowpass'; bf.frequency.value = 300; bf.Q.value = 1.4;
  AU.breathG = AC.createGain(); AU.breathG.gain.value = 0;
  const lfo = AC.createOscillator(); lfo.frequency.value = 0.34;
  const lfoG = AC.createGain(); lfoG.gain.value = 0.5;
  lfo.connect(lfoG); lfoG.connect(AU.breathG.gain);
  br.connect(bf); bf.connect(AU.breathG); AU.breathG.connect(AU.entG);
  AU.entG.connect(AU.entPan); route(AU.entPan, 0.8);
  br.start(); lfo.start(); AU.loops.push(lfo);

  // server room electrical hum (world fixture)
  const hp = AC.createPanner(); hp.panningModel = 'HRTF'; hp.setPosition(11.5, 0, 7.5);
  const h1 = AC.createOscillator(); h1.type = 'sawtooth'; h1.frequency.value = 119;
  const h2 = AC.createOscillator(); h2.type = 'sine'; h2.frequency.value = 59.5;
  const hg = AC.createGain(); hg.gain.value = 0.028;
  const hf = AC.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 400;
  h1.connect(hf); h2.connect(hf); hf.connect(hg); hg.connect(hp); route(hp, 0.4);
  h1.start(); h2.start(); AU.loops.push(h1, h2);

  SHARED_NOISE = noiseBuffer(2.5);
  AU.ok = true;
}
function aTeardown() {
  if (!AU.ok) return;
  for (const n of AU.loops) { try { n.stop(); } catch (e) { } try { n.disconnect(); } catch (e) { } }
  AU.loops.length = 0;
  for (const k of ['master', 'lpf', 'dryG', 'conv', 'revG', 'radioG', 'radioF', 'droneF', 'droneG', 'rumbleG', 'entPan', 'entG', 'breathG']) {
    const n = AU[k]; if (n) { try { n.disconnect(); } catch (e) { } }
  }
  AU.ok = false;
}
function listenerUpdate() {
  if (!AU.ok) return;
  const L = AC.listener;
  const fx = Math.cos(P.a), fy = Math.sin(P.a);
  if (L.positionX) {
    const t = AC.currentTime;
    L.positionX.setTargetAtTime(P.x, t, 0.02); L.positionY.setTargetAtTime(0, t, 0.02); L.positionZ.setTargetAtTime(P.y, t, 0.02);
    L.forwardX.setTargetAtTime(fx, t, 0.02); L.forwardY.setTargetAtTime(0, t, 0.02); L.forwardZ.setTargetAtTime(fy, t, 0.02);
    L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
  } else {
    L.setPosition(P.x, 0, P.y); L.setOrientation(fx, 0, fy, 0, 1, 0);
  }
  if (AU.entPan) {
    if (AU.entPan.positionX) {
      const t = AC.currentTime;
      AU.entPan.positionX.setTargetAtTime(E.x, t, 0.03); AU.entPan.positionY.setTargetAtTime(0, t, 0.03); AU.entPan.positionZ.setTargetAtTime(E.y, t, 0.03);
    } else AU.entPan.setPosition(E.x, 0, E.y);
  }
}
function burst(dur, vol, filt, rev, when) {
  // generic noise one-shot
  const t = when || AC.currentTime;
  const s = AC.createBufferSource(); s.buffer = SHARED_NOISE;
  const g = AC.createGain(); const f = filt;
  s.connect(f); f.connect(g); route(g, rev === undefined ? 0.35 : rev);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.start(t, Math.random() * 2); s.stop(t + dur + 0.05);
  return g;
}
let SHARED_NOISE = null;
function tone(type, f0, f1, dur, vol, rev, when) {
  const t = when || AC.currentTime;
  const o = AC.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  const g = AC.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); route(g, rev === undefined ? 0.3 : rev);
  o.start(t); o.stop(t + dur + 0.05);
}
function sfxStep(kind, vol) {
  if (!AU.ok) return;
  const t = AC.currentTime;
  if (kind === 'water') {
    const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
    burst(0.22, 0.5 * vol, f, 0.45, t);
    const f2 = AC.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 2400; f2.Q.value = 1;
    burst(0.1, 0.14 * vol, f2, 0.4, t + 0.07);
  } else if (kind === 'grate') {
    const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 950; f.Q.value = 2;
    burst(0.09, 0.32 * vol, f, 0.5, t);
    tone('triangle', 310, 300, 0.16, 0.05 * vol, 0.6, t);
  } else {
    const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 210; f.Q.value = 1.1;
    burst(0.09, 0.4 * vol, f, 0.4, t);
  }
}
function sfxDoor(open) {
  if (!AU.ok) return;
  const t = AC.currentTime;
  tone('square', 64, 40, 0.3, 0.4, 0.8, t);
  const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
  burst(0.35, 0.5, f, 0.9, t);
  tone('sawtooth', open ? 700 : 500, open ? 980 : 320, 0.45, 0.05, 0.7, t + 0.05);
  tone('sine', 130, 60, 0.5, 0.18, 0.9, t + 0.1);
}
function sfxBreaker(x, y) {
  if (!AU.ok) return;
  const t = AC.currentTime;
  const p = AC.createPanner(); p.panningModel = 'HRTF'; p.setPosition(x, 0, y);
  const o = AC.createOscillator(); o.type = 'sawtooth';
  o.frequency.setValueAtTime(55, t); o.frequency.exponentialRampToValueAtTime(190, t + 1.1);
  const g = AC.createGain(); g.gain.setValueAtTime(0.001, t);
  g.gain.exponentialRampToValueAtTime(0.5, t + 0.15); g.gain.exponentialRampToValueAtTime(0.12, t + 1.2);
  const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
  o.connect(f); f.connect(g); g.connect(p); route(p, 0.9);
  o.start(t); o.stop(t + 1.4);
  for (let i = 0; i < 5; i++) {
    const cf = AC.createBiquadFilter(); cf.type = 'highpass'; cf.frequency.value = 2000;
    burst(0.05, 0.2, cf, 0.6, t + i * 0.14 + Math.random() * 0.05);
  }
  // persistent hum voice for this panel
  const ho = AC.createOscillator(); ho.type = 'sawtooth'; ho.frequency.value = 100 + breakersPowered * 15;
  const hg = AC.createGain(); hg.gain.value = 0.0;
  ho.connect(hg); hg.connect(p);
  hg.gain.setTargetAtTime(0.02, t + 1.2, 0.5);
  ho.start(t); AU.loops.push(ho);
  // punchy clunk
  tone('square', 90, 55, 0.18, 0.5, 0.9, t + 1.15);
}
function sfxPickup() {
  if (!AU.ok) return;
  const t = AC.currentTime;
  tone('sine', 520, 660, 0.12, 0.12, 0.3, t);
  tone('sine', 660, 660, 0.2, 0.07, 0.4, t + 0.1);
}
function sfxDeny() {
  if (!AU.ok) return;
  tone('square', 110, 90, 0.25, 0.2, 0.3);
  tone('square', 82, 70, 0.3, 0.15, 0.3, AC.currentTime + 0.12);
}
function sfxDing() {
  if (!AU.ok) return;
  tone('sine', 1040, 1040, 0.7, 0.16, 0.8);
  tone('sine', 1560, 1560, 0.5, 0.08, 0.8, AC.currentTime + 0.08);
  const o = AC.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 88;
  const g = AC.createGain(); g.gain.value = 0.06;
  o.connect(g); route(g, 0.4); o.start(); o.stop(AC.currentTime + 2.5);
}
function sfxSting() {
  if (!AU.ok) return;
  const t = AC.currentTime;
  for (const f of [112, 118.5, 224, 57]) {
    const o = AC.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(28, t + 1.9);
    const g = AC.createGain(); g.gain.setValueAtTime(0.34, t); g.gain.exponentialRampToValueAtTime(0.001, t + 2.1);
    o.connect(g); route(g, 0.6); o.start(t); o.stop(t + 2.2);
  }
  const f = AC.createBiquadFilter(); f.type = 'lowpass';
  f.frequency.setValueAtTime(7000, t); f.frequency.exponentialRampToValueAtTime(160, t + 1.4);
  burst(1.6, 0.8, f, 0.5, t);
}
function sfxGasp() {
  if (!AU.ok) return;
  const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 800; f.Q.value = 0.8;
  burst(0.3, 0.2, f, 0.3);
}
function sfxDrip() {
  if (!AU.ok) return;
  const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800 + Math.random() * 1200; f.Q.value = 6;
  burst(0.08, 0.1 + Math.random() * 0.08, f, 0.85);
}
function entityClick() {
  if (!AU.ok) return;
  const t = AC.currentTime;
  const f1 = AC.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 2300; f1.Q.value = 3;
  const g1 = burst(0.04, 0.5, f1, 0.55, t);
  const f2 = AC.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1700; f2.Q.value = 3;
  burst(0.05, 0.4, f2, 0.55, t + 0.06 + Math.random() * 0.04);
  tone('sine', 420, 180, 0.09, 0.12, 0.5, t);
}
function heartBeat(vol) {
  if (!AU.ok) return;
  const t = AC.currentTime;
  tone('sine', 58, 40, 0.14, 0.55 * vol, 0.1, t);
  tone('sine', 50, 36, 0.12, 0.4 * vol, 0.1, t + 0.16);
}
