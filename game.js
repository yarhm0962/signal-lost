'use strict';
/* ====================================================================
   SIGNAL LOST - single-file survival horror
   Sections: CONFIG / ENGINE / MAP / TEXTURES / AUDIO / ENTITY AI /
             PLAYER / LIGHTING+RENDER / SPRITES / UI / EFFECTS / LOOP
   ==================================================================== */

/* ============================== CONFIG ============================== */
const FOV = Math.PI / 3;
const PLANE = Math.tan(FOV / 2);
const FOG_D = 5.5, FOG_W = 3.2;
const FLASH_HALF = 0.42;
let RW = 400, RH = 225;
const VERSION = 'r1';

/* ============================== ENGINE ============================== */
const cv = document.getElementById('game');
const g2 = cv.getContext('2d', { alpha: false });
let img = null, buf = null, zbuf = null, coneF = null;
let perf = { ema: 16, slowT: 0 };

function allocBuffers() {
  cv.width = RW; cv.height = RH;
  img = g2.createImageData(RW, RH);
  buf = new Uint32Array(img.data.buffer);
  zbuf = new Float32Array(RW);
  coneF = new Float32Array(RW);
  for (let x = 0; x < RW; x++) {
    const c = (2 * x / RW - 1) * PLANE;
    const a = Math.abs(Math.atan(c));
    let f = 1 - a / FLASH_HALF;
    f = f < 0 ? 0 : f * f * (3 - 2 * f);
    coneF[x] = f;
  }
  resize();
}
function resize() {
  const w = innerWidth, h = innerHeight;
  const s = Math.min(w / RW, h / RH);
  cv.style.width = Math.max(1, Math.floor(RW * s)) + 'px';
  cv.style.height = Math.max(1, Math.floor(RH * s)) + 'px';
}
addEventListener('resize', resize);

/* =============================== MAP ================================ */
const MW = 32, MH = 24;
const MAPS = [
"################################",
"#..............................#",
"#..............................#",
"#..###d########..#######d####..#",
"#..#....#xxxxx#..#..........#..#",
"#..#.S..#xxxxx#..#....##....#..#",
"#..d....dxxxxF#..d....##....#..#",
"#..#....#xxxxx#..#.###.####.#..#",
"#..######xxxxx#..#..........d..#",
"#..######xxxxxd..#...#####..#..#",
"#..######xxxBx#..#..........#..#",
"#..#########d##..###d########..#",
"#..............................#",
"#..............................#",
"#..############..##d#########..#",
"#..#wwwww#....#..#gggFg#...##..#",
"#..#wwwwwd..B.#..#gggggd.E.##..#",
"#..dwwggw#....d..#ggggg#...##..#",
"#..#wwwww#....#..#ggggg######..#",
"#..#wFwww#....#..#ggggg######..#",
"#..#######....#..#ggBgg######..#",
"#..####d#######..####d#######..#",
"#..............................#",
"################################"];
const T_WALL = 0, T_FLOOR = 1, T_WATER = 2, T_GRATE = 3, T_SERV = 4;
const T_DOOR = 5, T_ELEV = 6;
let map = new Uint8Array(MW * MH);
let wallVar = new Uint8Array(MW * MH);
let doors = [];                 // {x,y,open,tgt,type,hold,passT}
let doorMap = {};               // key -> door obj
let spawn = { x: 5.5, y: 5.5, a: 0.35 };
let fuses = [], breakers = [], props = [], elevPos = { x: 25.5, y: 16.5 };
let elevDoor = null;

function parseMap() {
  map = new Uint8Array(MW * MH);
  wallVar = new Uint8Array(MW * MH);
  doors = []; doorMap = {};
  fuses = []; breakers = []; props = [];
  elevDoor = null;
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const c = MAPS[y][x], i = y * MW + x;
    let t = T_WALL;
    if (c === '.') t = T_FLOOR;
    else if (c === 'w') t = T_WATER;
    else if (c === 'g') t = T_GRATE;
    else if (c === 'x') t = T_SERV;
    else if (c === 'S') { t = T_FLOOR; spawn = { x: x + 0.5, y: y + 0.5, a: 0.36 }; }
    else if (c === 'F') { t = T_FLOOR; fuses.push({ x: x + 0.5, y: y + 0.5, taken: false }); }
    else if (c === 'B') { t = T_FLOOR; breakers.push({ x: x + 0.5, y: y + 0.5, on: false }); }
    else if (c === 'E') { t = T_FLOOR; elevPos = { x: x + 0.5, y: y + 0.5 }; }
    else if (c === 'd') {
      t = T_DOOR;
      const uw = MAPS[y - 1][x] === '#' || MAPS[y - 1][x] === 'd', dw = MAPS[y + 1][x] === '#' || MAPS[y + 1][x] === 'd';
      const d = { x, y, open: (x === 8 && y === 6) ? 1 : 0, tgt: (x === 8 && y === 6) ? 1 : 0, type: 'door', hold: 0, axis: (uw && dw) ? 0 : 1 };
      doors.push(d); doorMap[y * MW + x] = d;
    }
    map[i] = t;
    wallVar[i] = ((x * 7 + y * 13) & 3);
  }
  // elevator door: the d at (23,16) is special
  elevDoor = doorMap[16 * MW + 23];
  elevDoor.type = 'elev';
  elevDoor.open = 0; elevDoor.tgt = 0;
  // props (visual clutter, non-blocking)
  const P = [[11, 5, 0], [4, 6, 1], [10, 9, 0], [19, 5, 1], [26, 9, 0], [25, 5, 1],
             [12, 18, 1], [4, 16, 0], [19, 17, 0], [26, 16, 1], [21, 12, 0], [8, 13, 1]];
  props = [];
  for (const p of P) {
    const x = p[0], y = p[1], i = y * MW + x;
    if (MAPS[y][x] === '.' || MAPS[y][x] === 'x' || MAPS[y][x] === 'g' || MAPS[y][x] === 'w')
      props.push({ x: x + 0.35 + ((x * 31 + y * 17) % 30) / 100, y: y + 0.35 + ((x * 13 + y * 7) % 30) / 100, k: p[2] });
  }
}
function tileAt(x, y) {
  if (x < 0 || y < 0 || x >= MW || y >= MH) return T_WALL;
  return map[(y | 0) * MW + (x | 0)];
}
function solidAt(x, y, forEnt) {
  const t = tileAt(x, y);
  if (t === T_WALL) return true;
  if (t === T_DOOR || t === T_ELEV) {
    const d = doorMap[(y | 0) * MW + (x | 0)];
    if (!d) return true;
    if (d.open > 0.82) return false;
    if (forEnt && d.type === 'elev' && !elevPowered) return true;
    return true;
  }
  return false;
}
function losClear(x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0;
  const n = Math.ceil(Math.sqrt(dx * dx + dy * dy) * 3);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    if (solidAt(x0 + dx * t, y0 + dy * t, true)) return false;
  }
  return true;
}
/* BFS path on grid, 4-dir; returns list of {x,y} cell centers (excluding start) */
function bfsPath(sx, sy, tx, ty) {
  const N = MW * MH;
  const prev = new Int16Array(N).fill(-1);
  const qq = new Int16Array(N); let qh = 0, qt = 0;
  const si = (sy | 0) * MW + (sx | 0), ti = (ty | 0) * MW + (tx | 0);
  if (si === ti) return [];
  prev[si] = si; qq[qt++] = si;
  const passable = (i) => {
    const t = map[i]; if (t === T_WALL) return false;
    if (t === T_DOOR || t === T_ELEV) { const d = doorMap[i]; if (!d) return false; if (d.type === 'elev' && !elevPowered) return false; }
    return true;
  };
  if (!passable(ti)) return null;
  while (qh < qt) {
    const c = qq[qh++]; if (c === ti) break;
    const cx = c % MW, cy = (c / MW) | 0;
    const nb = [c - 1, c + 1, c - MW, c + MW];
    if (cx === 0) nb[0] = -1; if (cx === MW - 1) nb[1] = -1;
    for (const n of nb) {
      if (n < 0 || n >= N || prev[n] !== -1 || !passable(n)) continue;
      prev[n] = c; qq[qt++] = n;
    }
  }
  if (prev[ti] === -1) return null;
  const path = []; let c = ti;
  while (c !== si) { path.push({ x: c % MW + 0.5, y: ((c / MW) | 0) + 0.5 }); c = prev[c]; }
  path.reverse();
  return path;
}

/* ============================= TEXTURES ============================= */
function mulberry(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const TS = 64;
function mkTex(fn) {
  const c = document.createElement('canvas'); c.width = TS; c.height = TS;
  const x = c.getContext('2d');
  fn(x);
  const d = x.getImageData(0, 0, TS, TS);
  return new Uint32Array(d.data.buffer.slice(0));
}
let TEX = {};
function genTextures() {
  const mk = (w, h, fn) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); fn(x, w, h);
    return new Uint32Array(x.getImageData(0, 0, w, h).data.buffer.slice(0));
  };
  const noiseTex = (base, amp, seed) => mk(TS, TS, (x) => {
    const r = mulberry(seed); const im = x.createImageData(TS, TS); const b = new Uint32Array(im.data.buffer);
    for (let i = 0; i < TS * TS; i++) {
      const n = (r() - 0.5) * 2 * amp;
      const v = base + n;
      b[i] = 0xff000000 | (((v * 0.82) & 255) << 16) | (((v * 0.92) & 255) << 8) | ((v & 255));
    }
    x.putImageData(im, 0, 0);
  });
  const wallA = mk(TS, TS, (x) => {
    x.drawImage(texCanvas(noiseTex(96, 26, 11)), 0, 0);
    x.strokeStyle = 'rgba(20,24,30,0.8)'; x.lineWidth = 1;
    for (let i = 0; i <= TS; i += 16) { x.beginPath(); x.moveTo(0, i + 0.5); x.lineTo(TS, i + 0.5); x.stroke(); }
    const r = mulberry(77);
    for (let i = 0; i < 9; i++) {
      x.fillStyle = 'rgba(30,34,40,' + (0.15 + r() * 0.25) + ')';
      const w = 6 + r() * 20, h = 4 + r() * 14;
      x.fillRect(r() * TS, r() * TS, w, h);
    }
    for (let i = 0; i < 5; i++) {
      x.strokeStyle = 'rgba(10,12,16,0.5)'; x.beginPath();
      const sx = r() * TS, sy = r() * TS;
      x.moveTo(sx, sy); x.lineTo(sx + (r() - 0.5) * 30, sy + (r() - 0.5) * 30); x.stroke();
    }
  });
  const wallB = mk(TS, TS, (x) => {
    x.drawImage(texCanvas(noiseTex(88, 22, 23)), 0, 0);
    x.fillStyle = 'rgba(40,46,54,0.55)';
    x.fillRect(0, 26, TS, 3); x.fillRect(0, 58, TS, 2);
    x.fillStyle = 'rgba(14,16,20,0.6)';
    x.fillRect(8, 30, 20, 10); x.fillRect(40, 32, 14, 8);
    const r = mulberry(31);
    for (let i = 0; i < 6; i++) { x.fillStyle = 'rgba(52,40,30,' + (0.2 + r() * 0.2) + ')'; x.fillRect(r() * TS, 40 + r() * 20, 3 + r() * 8, 20); }
  });
  const doorT = mk(TS, TS, (x) => {
    x.drawImage(texCanvas(noiseTex(78, 14, 41)), 0, 0);
    x.fillStyle = 'rgba(20,22,26,0.9)';
    x.fillRect(0, 0, 2, TS); x.fillRect(TS - 2, 0, 2, TS);
    x.fillStyle = 'rgba(120,126,134,0.25)';
    for (let i = 4; i < TS; i += 7) x.fillRect(i, 4, 1, TS - 8);
    x.fillStyle = 'rgba(12,14,18,0.85)'; x.fillRect(24, 14, 16, 10);
    x.fillStyle = 'rgba(90,110,120,0.35)'; x.fillRect(25, 15, 14, 8);
    x.fillStyle = 'rgba(160,150,60,0.5)';
    for (let i = 0; i < TS; i += 8) x.fillRect(i, TS - 10, 4, 6);
    x.fillStyle = 'rgba(16,18,22,0.9)'; x.fillRect(30, 36, 4, 10);
  });
  const elevT = mk(TS, TS, (x) => {
    x.drawImage(texCanvas(noiseTex(84, 12, 53)), 0, 0);
    x.fillStyle = 'rgba(10,12,16,0.95)'; x.fillRect(30, 0, 4, TS);
    x.fillStyle = 'rgba(130,138,148,0.22)';
    for (let i = 3; i < 30; i += 6) x.fillRect(i, 2, 1, TS - 4);
    for (let i = 35; i < TS; i += 6) x.fillRect(i, 2, 1, TS - 4);
    x.fillStyle = 'rgba(140,120,60,0.6)'; x.fillRect(12, 30, 8, 2); x.fillRect(44, 30, 8, 2);
  });
  const floorT = mk(TS, TS, (x) => {
    const r = mulberry(91); const im = x.createImageData(TS, TS); const b = new Uint32Array(im.data.buffer);
    for (let i = 0; i < TS * TS; i++) {
      const n = (r() - 0.5) * 30;
      let v = 58 + n;
      const px = i % TS, py = (i / TS) | 0;
      if ((px % 32 === 0) || (py % 32 === 0)) v *= 0.72;
      b[i] = 0xff000000 | (((v * 0.8) & 255) << 16) | (((v * 0.9) & 255) << 8) | (v & 255);
    }
    x.putImageData(im, 0, 0);
    x.fillStyle = 'rgba(20,24,30,0.35)';
    for (let i = 0; i < 5; i++) { const r2 = mulberry(200 + i); x.fillRect(r2() * TS, r2() * TS, 4 + r2() * 16, 3 + r2() * 10); }
  });
  const grateT = mk(TS, TS, (x) => {
    x.fillStyle = 'rgb(24,26,30)'; x.fillRect(0, 0, TS, TS);
    x.fillStyle = 'rgb(74,80,88)';
    for (let i = 0; i < TS; i += 8) { x.fillRect(i, 0, 3, TS); x.fillRect(0, i, TS, 3); }
    x.fillStyle = 'rgba(120,90,40,0.25)';
    const r = mulberry(5); for (let i = 0; i < 12; i++) x.fillRect(r() * TS, r() * TS, 2 + r() * 5, 2 + r() * 5);
  });
  const servT = mk(TS, TS, (x) => {
    x.fillStyle = 'rgb(30,33,38)'; x.fillRect(0, 0, TS, TS);
    x.fillStyle = 'rgb(44,48,55)';
    for (let i = 0; i < TS; i += 16) x.fillRect(i, 0, 14, TS);
    x.fillStyle = 'rgba(10,12,14,0.9)';
    for (let i = 0; i < TS; i += 16) x.fillRect(i + 3, 6 + (i % 3) * 5, 8, 3);
    x.fillStyle = 'rgba(80,140,160,0.5)';
    x.fillRect(2, 2, 1, 1); x.fillRect(18, 20, 1, 1); x.fillRect(34, 8, 1, 1);
  });
  const entT = mk(48, 96, (x) => {
    x.clearRect(0, 0, 48, 96);
    const grd = x.createLinearGradient(0, 0, 0, 96);
    grd.addColorStop(0, 'rgb(14,15,18)'); grd.addColorStop(1, 'rgb(6,7,9)');
    x.fillStyle = grd;
    x.beginPath();
    x.moveTo(24, 2); x.quadraticCurveTo(36, 8, 34, 26);
    x.quadraticCurveTo(40, 30, 38, 44);
    x.quadraticCurveTo(44, 46, 43, 60);
    x.quadraticCurveTo(46, 62, 44, 70);
    x.lineTo(40, 94); x.lineTo(34, 94); x.lineTo(32, 62); x.lineTo(28, 62);
    x.lineTo(26, 94); x.lineTo(20, 94); x.lineTo(18, 64);
    x.quadraticCurveTo(10, 60, 12, 48);
    x.quadraticCurveTo(4, 44, 8, 34);
    x.quadraticCurveTo(6, 24, 14, 20);
    x.quadraticCurveTo(14, 6, 24, 2);
    x.fill();
    x.fillStyle = 'rgba(90,100,110,0.35)';
    x.fillRect(14, 20, 2, 14); x.fillRect(32, 22, 2, 12);
    x.fillStyle = 'rgba(120,130,140,0.5)';
    x.fillRect(20, 8, 2, 2); x.fillRect(27, 8, 2, 2);
  });
  const fuseT = mk(24, 32, (x) => {
    x.clearRect(0, 0, 24, 32);
    x.fillStyle = 'rgb(210,170,60)'; x.fillRect(8, 8, 8, 16);
    x.fillStyle = 'rgb(240,220,140)'; x.fillRect(10, 10, 4, 12);
    x.fillStyle = 'rgb(140,140,150)'; x.fillRect(6, 5, 12, 4); x.fillRect(6, 23, 12, 4);
    const gd = x.createRadialGradient(12, 16, 2, 12, 16, 14);
    gd.addColorStop(0, 'rgba(255,200,80,0.55)'); gd.addColorStop(1, 'rgba(255,180,60,0)');
    x.fillStyle = gd; x.fillRect(0, 0, 24, 32);
  });
  const brkT = mk(40, 56, (x) => {
    x.clearRect(0, 0, 40, 56);
    x.fillStyle = 'rgb(58,62,70)'; x.fillRect(2, 4, 36, 48);
    x.fillStyle = 'rgb(30,33,38)'; x.fillRect(5, 8, 30, 20);
    x.fillStyle = 'rgb(90,96,104)'; x.fillRect(8, 32, 24, 6);
    x.fillStyle = 'rgb(200,40,40)'; x.fillRect(10, 42, 5, 5);
    x.fillStyle = 'rgb(40,160,80)'; x.fillRect(25, 42, 5, 5);
    x.strokeStyle = 'rgb(20,22,26)'; x.lineWidth = 2; x.strokeRect(2, 4, 36, 48);
    x.fillStyle = 'rgb(150,156,164)'; x.fillRect(16, 12, 8, 12);
  });
  const barrelT = mk(36, 48, (x) => {
    x.clearRect(0, 0, 36, 48);
    x.fillStyle = 'rgb(52,58,64)'; x.fillRect(4, 4, 28, 40);
    x.fillStyle = 'rgb(70,60,50)'; x.fillRect(4, 12, 28, 3); x.fillRect(4, 32, 28, 3);
    x.fillStyle = 'rgb(30,34,38)'; x.fillRect(4, 4, 4, 40); x.fillRect(28, 4, 4, 40);
    x.fillStyle = 'rgba(110,70,30,0.5)';
    const r = mulberry(9); for (let i = 0; i < 8; i++) x.fillRect(4 + r() * 24, 4 + r() * 36, 2 + r() * 5, 2 + r() * 3);
  });
  const crateT = mk(40, 40, (x) => {
    x.clearRect(0, 0, 40, 40);
    x.fillStyle = 'rgb(66,56,44)'; x.fillRect(2, 2, 36, 36);
    x.strokeStyle = 'rgb(40,34,26)'; x.lineWidth = 2;
    x.strokeRect(3, 3, 34, 34); x.beginPath(); x.moveTo(3, 3); x.lineTo(37, 37); x.moveTo(37, 3); x.lineTo(3, 37); x.stroke();
  });
  TEX = { wallA, wallB, door: doorT, elev: elevT, floor: floorT, grate: grateT, serv: servT, ent: entT, fuse: fuseT, brk: brkT, barrel: barrelT, crate: crateT };
}
function texCanvas(u32) {
  // helper: wrap Uint32Array back into a canvas for compositing
  const c = document.createElement('canvas'); c.width = TS; c.height = TS;
  const x = c.getContext('2d'); const im = x.createImageData(TS, TS);
  new Uint32Array(im.data.buffer).set(u32); x.putImageData(im, 0, 0);
  return c;
}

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

/* ============================== NOISE ================================ */
/* The entity is blind. Everything it knows about you passes through here. */
const NOISES = [];
function emitNoise(x, y, loud) {
  // server room damps whatever you emit from inside it
  if (tileAt(x, y) === T_SERV) loud *= 0.45;
  NOISES.push({ x, y, loud, t: 0 });
}

/* ============================ ENTITY AI ============================== */
const E = {
  x: 30.5, y: 12.5, state: 'wander', speed: 1.15,
  path: null, pi: 0, repathT: 0,
  target: { x: 30.5, y: 12.5 },
  searchT: 0, idleT: 0,
  lastHeard: { x: 0, y: 0, t: -99 },
  chargeLoseT: 0, doorT: 0, stuckT: 0, lastX: 0, lastY: 0,
  clickT: 2, visT: 0
};
let hotspots = [];   // {x,y,w} where the player likes to hide
let prox = 0, fear = 0, caught = false;

function entReset() {
  E.x = 30.5; E.y = 12.5; E.state = 'wander'; E.speed = 1.15;
  E.path = null; E.pi = 0; E.target = { x: 30.5, y: 12.5 };
  E.searchT = 0; E.idleT = 1.5; E.lastHeard = { x: 0, y: 0, t: -99 };
  E.chargeLoseT = 0; E.doorT = 0; E.clickT = 2;
  hotspots = []; prox = 0; fear = 0; caught = false;
}
function entHearCheck(dt) {
  for (const n of NOISES) {
    n.t += dt;
    const dx = n.x - E.x, dy = n.y - E.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    const eff = n.loud / (1 + d * 0.13);
    if (eff < 0.22) continue;
    E.lastHeard = { x: n.x, y: n.y, t: GAME.t };
    if (E.state === 'charge') continue;
    if (eff > 1.1 && d < 6.5) { entCharge(n.x, n.y); continue; }
    E.state = 'investigate';
    E.target = { x: n.x + (Math.random() * 2 - 1), y: n.y + (Math.random() * 2 - 1) };
    E.path = null; E.repathT = 0;
  }
  NOISES.length = 0;
}
function entCharge(x, y) {
  E.state = 'charge';
  E.target = { x, y }; E.path = null; E.chargeLoseT = 3.6;
}
function entPickWander() {
  // sometimes drift toward remembered hiding spots, mostly random roam
  for (let tries = 0; tries < 24; tries++) {
    let tx, ty;
    if (hotspots.length && Math.random() < 0.3) {
      const h = hotspots[(Math.random() * hotspots.length) | 0];
      tx = h.x + ((Math.random() * 5) | 0) - 2; ty = h.y + ((Math.random() * 5) | 0) - 2;
    } else {
      tx = E.x + ((Math.random() * 17) | 0) - 8; ty = E.y + ((Math.random() * 17) | 0) - 8;
    }
    tx |= 0; ty |= 0;
    if (tx < 1 || ty < 1 || tx >= MW - 1 || ty >= MH - 1) continue;
    const t = map[ty * MW + tx];
    if (t === T_FLOOR || t === T_WATER || t === T_GRATE || t === T_SERV) { E.target = { x: tx + 0.5, y: ty + 0.5 }; E.path = null; return; }
  }
  E.target = { x: 15.5, y: 12.5 }; E.path = null;
}
function entSearchPick() {
  // biased toward spots the player keeps returning to
  const near = hotspots.filter(h => Math.hypot(h.x - E.x, h.y - E.y) < 8);
  if (near.length && Math.random() < 0.6) {
    let tot = 0; for (const h of near) tot += h.w;
    let r = Math.random() * tot;
    for (const h of near) { r -= h.w; if (r <= 0) { E.target = { x: h.x, y: h.y }; E.path = null; return; } }
  }
  for (let tries = 0; tries < 24; tries++) {
    const tx = (E.x + ((Math.random() * 9) | 0) - 4) | 0, ty = (E.y + ((Math.random() * 9) | 0) - 4) | 0;
    if (tx < 1 || ty < 1 || tx >= MW - 1 || ty >= MH - 1) continue;
    const t = map[ty * MW + tx];
    if (t === T_FLOOR || t === T_WATER || t === T_GRATE || t === T_SERV) { E.target = { x: tx + 0.5, y: ty + 0.5 }; E.path = null; return; }
  }
  entPickWander();
}
function entMoveAlong(dt, speed) {
  if (!E.path || E.pi >= E.path.length) return true;
  // smooth: skip waypoints we can see past
  while (E.pi + 1 < E.path.length && losClear(E.x, E.y, E.path[E.pi + 1].x, E.path[E.pi + 1].y)) E.pi++;
  const wp = E.path[E.pi];
  const dx = wp.x - E.x, dy = wp.y - E.y;
  const d = Math.hypot(dx, dy);
  if (d < 0.18) { E.pi++; return E.pi >= E.path.length; }
  // door in the way? open it (loudly)
  const aheadX = E.x + (dx / d) * 0.5, aheadY = E.y + (dy / d) * 0.5;
  const t = tileAt(aheadX, aheadY);
  if ((t === T_DOOR || t === T_ELEV) && !elevPowered) {
    const dr = doorMap[(aheadY | 0) * MW + (aheadX | 0)];
    if (dr && dr.open < 0.8) {
      E.doorT += dt;
      if (E.doorT > 0.55) { E.doorT = 0; dr.tgt = 1; dr.hold = 5; sfxDoor(true); }
      return false;
    }
  }
  const nx = E.x + (dx / d) * speed * dt, ny = E.y + (dy / d) * speed * dt;
  if (!moveCollide(E, nx, ny, 0.3, true)) { E.path = null; E.stuckT += dt; if (E.stuckT > 1) { E.stuckT = 0; E.path = null; E.pi = 0; if (E.state === 'wander') entPickWander(); } return false; }
  return false;
}
function entUpdate(dt) {
  entHearCheck(dt);
  const dP = Math.hypot(P.x - E.x, P.y - E.y);
  prox = Math.max(0, Math.min(1, 1 - dP / 11));
  // fear spikes when it is close, decays otherwise
  const targetFear = Math.max(prox * 0.85, fear - dt * 0.12);
  fear += (targetFear - fear) * Math.min(1, dt * 2.2);
  // flashlight beam contact at close range: it charges
  if (P.flashOn && P.battery > 0 && dP < 5.6 && losClear(P.x, P.y, E.x, E.y)) {
    const ang = Math.atan2(E.y - P.y, E.x - P.x);
    let da = ang - P.a; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    if (Math.abs(da) < FLASH_HALF * 0.8 && E.state !== 'charge') entCharge(E.x, E.y);
  }
  if (E.state === 'charge') {
    E.speed = 3.05;
    E.repathT -= dt;
    if (E.repathT <= 0) { E.path = bfsPath(E.x, E.y, P.x, P.y); E.pi = 0; E.repathT = 0.45; }
    E.chargeLoseT -= dt;
    // loses the trail if you go silent and dark long enough
    if (GAME.t - E.lastHeard.t > 3.2 && (!P.flashOn || P.battery <= 0) && P.quietT > 2.2) {
      E.state = 'search'; E.searchT = 12 + Math.random() * 6;
      E.target = { x: E.lastHeard.x, y: E.lastHeard.y }; E.path = null;
    }
    if (E.chargeLoseT < -8) { E.state = 'search'; E.searchT = 10; E.path = null; }
  } else if (E.state === 'investigate') {
    E.speed = 1.95;
    E.repathT -= dt;
    if (!E.path || E.repathT <= 0) { E.path = bfsPath(E.x, E.y, E.target.x, E.target.y); E.pi = 0; E.repathT = 1.2; }
    if (E.path === null) { E.state = 'wander'; entPickWander(); }
    else if (entMoveAlong(dt, E.speed)) { E.state = 'search'; E.searchT = 13 + Math.random() * 7; }
  } else if (E.state === 'search') {
    E.speed = 1.55;
    E.searchT -= dt;
    E.repathT -= dt;
    if (!E.path || E.repathT <= 0) { E.path = bfsPath(E.x, E.y, E.target.x, E.target.y); E.pi = 0; E.repathT = 1.5; }
    if (E.path === null) { E.state = 'wander'; entPickWander(); }
    else if (entMoveAlong(dt, E.speed)) entSearchPick();
    if (E.searchT <= 0) { E.state = 'wander'; E.path = null; }
  } else { // wander
    E.speed = 1.15;
    E.idleT -= dt;
    if (E.idleT > 0) { /* stands still, listening */ }
    else {
      E.repathT -= dt;
      if (!E.path || E.repathT <= 0) { E.path = bfsPath(E.x, E.y, E.target.x, E.target.y); E.pi = 0; E.repathT = 2.0; }
      if (E.path === null || E.path.length === 0) { entPickWander(); E.idleT = 0.5; }
      else if (entMoveAlong(dt, E.speed)) { entPickWander(); if (Math.random() < 0.4) E.idleT = 1.5 + Math.random() * 3; }
    }
  }
  // hide-spot memory: learns where you cower when it is near
  if (dP < 9 && (P.crouch || P.quietT > 2)) {
    E.memT = (E.memT || 0) + dt;
    if (E.memT > 3) {
      E.memT = 0;
      let hit = hotspots.find(h => Math.hypot(h.x - P.x, h.y - P.y) < 2.2);
      if (hit) hit.w = Math.min(6, hit.w + 1);
      else { hotspots.push({ x: P.x | 0, y: P.y | 0, w: 1 }); if (hotspots.length > 14) hotspots.shift(); }
    }
  } else E.memT = 0;
  // stuck watchdog
  const moved = Math.hypot(E.x - E.lastX, E.y - E.lastY);
  if (moved < 0.01 && E.idleT <= 0) { E.stuckT += dt; if (E.stuckT > 1.2) { E.stuckT = 0; E.path = null; E.repathT = 0; if (E.state === 'wander') entPickWander(); } }
  else E.stuckT = 0;
  E.lastX = E.x; E.lastY = E.y;
  // wet clicks
  E.clickT -= dt;
  if (E.clickT <= 0) { entityClick(); E.clickT = 1.2 + Math.random() * 3.4; }
  // catch
  if (dP < 0.62 && !caught && GAME.state === 'play') killPlayer();
  // audio: breathing + rumble + radio react to proximity
  if (AU.ok) {
    const vis = 1 - Math.min(1, dP / 14);
    const mask = tileAt(P.x, P.y) === T_SERV ? 0.3 : 1;
    AU.breathG.gain.setTargetAtTime(0.65 * vis * vis * mask, AC.currentTime, 0.2);
    AU.rumbleG.gain.setTargetAtTime(0.14 * prox * prox, AC.currentTime, 0.25);
    AU.radioG.gain.setTargetAtTime(0.014 + 0.2 * prox * prox, AC.currentTime, 0.3);
    AU.radioF.frequency.setTargetAtTime(1500 + 900 * prox, AC.currentTime, 0.3);
    AU.droneG.gain.setTargetAtTime(0.016 + 0.05 * fear, AC.currentTime, 0.4);
    AU.droneF.frequency.setTargetAtTime(130 + 260 * fear, AC.currentTime, 0.4);
    for (const o of AU.droneOsc) o.frequency.setTargetAtTime(o === AU.droneOsc[2] ? 92.5 + 60 * fear : (o.frequency.value < 50 ? 46 + 22 * fear : 46.8 + 22 * fear), AC.currentTime, 0.5);
  }
}

/* ============================== PLAYER =============================== */
const P = {
  x: 5.5, y: 5.5, a: 0.36, pitch: 0,
  vx: 0, vy: 0, bob: 0, bobY: 0, stepAcc: 0,
  stam: 1, battery: 1, flashOn: true,
  crouch: false, sprint: false, breath: false, quietT: 0,
  fuses: 0, dead: false
};
function moveCollide(o, nx, ny, r, forEnt) {
  // axis-separated slide
  if (!hitsSolid(nx, o.y, r, forEnt)) o.x = nx;
  if (!hitsSolid(o.x, ny, r, forEnt)) o.y = ny;
  if (!isFinite(o.x) || !isFinite(o.y)) { o.x = spawn.x; o.y = spawn.y; }
  return true;
}
function hitsSolid(x, y, r, forEnt) {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const cx = (x + dx * r) | 0, cy = (y + dy * r) | 0;
    if (solidAt(cx, cy, forEnt)) {
      const nx2 = Math.max(cx, Math.min(x, cx + 1));
      const ny2 = Math.max(cy, Math.min(y, cy + 1));
      const ddx = x - nx2, ddy = y - ny2;
      if (ddx * ddx + ddy * ddy < r * r) return true;
    }
  }
  return false;
}
function playerUpdate(dt) {
  const k = KEYS;
  let fw = (k['KeyW'] ? 1 : 0) - (k['KeyS'] ? 1 : 0);
  let st = (k['KeyD'] ? 1 : 0) - (k['KeyA'] ? 1 : 0);
  if (k['ArrowUp']) fw = 1; if (k['ArrowDown']) fw = -1;
  if (k['ArrowLeft']) P.a -= 2.2 * dt; if (k['ArrowRight']) P.a += 2.2 * dt;
  const wantSprint = !!k['ShiftLeft'] || !!k['ShiftRight'];
  P.crouch = !!k['ControlLeft'] || !!k['ControlRight'] || !!k['KeyC'];
  P.breath = !!k['Space'];
  P.sprint = wantSprint && fw > 0 && P.stam > 0.04 && !P.crouch && !P.breath;
  const tile = tileAt(P.x, P.y);
  let spd = P.crouch ? 1.05 : (P.sprint ? 3.3 : 2.1);
  if (tile === T_WATER) spd *= 0.55;
  else if (tile === T_GRATE) spd *= 0.92;
  const len = Math.hypot(fw, st) || 1;
  const dirX = Math.cos(P.a), dirY = Math.sin(P.a);
  const wishX = (dirX * fw + -dirY * st) / len * spd;
  const wishY = (dirY * fw + dirX * st) / len * spd;
  const acc = 10;
  P.vx += (wishX - P.vx) * Math.min(1, dt * acc);
  P.vy += (wishY - P.vy) * Math.min(1, dt * acc);
  moveCollide(P, P.x + P.vx * dt, P.y + P.vy * dt, 0.28, false);
  const speed = Math.hypot(P.vx, P.vy);
  // stamina
  if (P.sprint) P.stam = Math.max(0, P.stam - dt * 0.23);
  else P.stam = Math.min(1, P.stam + dt * 0.13);
  // breath
  if (P.breath) {
    P.stam = Math.max(0, P.stam - dt * 0.30);
    if (P.stam <= 0) { KEYS['Space'] = false; sfxGasp(); emitNoise(P.x, P.y, 0.65); }
  }
  // flashlight battery
  if (P.flashOn && P.battery > 0) {
    P.battery = Math.max(0, P.battery - dt / 240);
    if (P.battery === 0) P.flashOn = false;
  }
  // head bob + steps
  const bobRate = speed * 3.1;
  const prev = P.bob;
  P.bob += bobRate * dt;
  P.bobY = Math.sin(P.bob) * (2.5 + speed * 1.6);
  const prevPhase = Math.floor(prev / Math.PI), curPhase = Math.floor(P.bob / Math.PI);
  const moving = speed > 0.35;
  if (moving && curPhase !== prevPhase) {
    let vol = P.crouch ? 0.35 : (P.sprint ? 1 : 0.7);
    let kind = tile === T_WATER ? 'water' : (tile === T_GRATE ? 'grate' : 'concrete');
    if (kind === 'water') vol *= 1.9;
    if (kind === 'grate') vol *= 1.35;
    if (P.breath) vol = 0;
    if (vol > 0.01) {
      sfxStep(kind, vol * 0.8);
      let loud = P.crouch ? 0.06 : (P.sprint ? 0.95 : 0.4);
      if (kind === 'water') loud *= 2.2;
      if (kind === 'grate') loud *= 1.5;
      if (P.breath) loud = 0;
      if (loud > 0) emitNoise(P.x, P.y, loud);
    }
  }
  // quiet timer (used by the entity to lose your trail)
  if (moving && speed > 0.5 && !P.crouch) P.quietT = 0;
  else P.quietT += dt;
  // flashlight passive hum the thing can hear
  P.flT = (P.flT || 0) - dt;
  if (P.flashOn && P.flT <= 0) { emitNoise(P.x, P.y, 0.15); P.flT = 0.6; }
  // heartbeat pace
  GAME.beatT -= dt;
  const bpm = 42 + fear * 85 + (P.sprint ? 22 : 0);
  if (GAME.beatT <= 0 && prox > 0.08) { heartBeat(0.25 + prox * 0.75); GAME.beatT = 60 / bpm; }
}
function killPlayer() {
  caught = true;
  GAME.state = 'dying'; GAME.t2 = 0;
  sfxSting();
  if (AU.ok) {
    AU.droneG.gain.setTargetAtTime(0.001, AC.currentTime, 0.3);
    AU.radioG.gain.setTargetAtTime(0.0, AC.currentTime, 0.2);
  }
}

/* ========================= LIGHTING + RENDER ========================= */
const AMB0 = 0.055;
let ambBoost = 0;
let flashPow = 1;
function fogF(d) {
  let f = 1 - (d - FOG_D) / FOG_W;
  if (f < 0) f = 0;
  if (f > 1) f = 1;
  return f * f;
}
function flickerVal(t) {
  let f = 1;
  if (P.flashOn && P.battery < 0.28 && P.battery > 0) {
    if (Math.sin(t * 37.3) + Math.sin(t * 23.7 + 1.7) > 1.25) f *= 0.2 + Math.random() * 0.35;
  }
  if (prox > 0.45) {
    const i = (prox - 0.45) / 0.55;
    if (Math.sin(t * 53) + Math.sin(t * 41.2 + 2.1) > 1.65 - i * 0.85) f *= 0.08;
  }
  return f;
}
function render(t) {
  const W = RW, H = RH;
  const dirX = Math.cos(P.a), dirY = Math.sin(P.a);
  const plX = -dirY * PLANE, plY = dirX * PLANE;
  const horizon = H / 2 + P.pitch + P.bobY * 0.55;
  const amb = AMB0 + ambBoost;
  const flick = flickerVal(t);
  flashPow = (P.flashOn && P.battery > 0) ? flick : 0;

  /* ---- ceiling + floor cast ---- */
  const posZ = P.eyeZ * H;
  const rdx0 = dirX - plX, rdy0 = dirY - plY;
  const rdxs = (dirX + plX - rdx0) / W, rdys = (dirY + plY - rdy0) / W;
  const FT = TEX.floor, GT = TEX.grate, ST = TEX.serv;
  for (let y = 0; y < H; y++) {
    const p = y - horizon;
    const rowOff = y * W;
    if (p > -0.6 && p < 0.6) { // horizon line: near-infinite distance = black
      for (let x = 0; x < W; x++) buf[rowOff + x] = 0xff000000;
      continue;
    }
    let rowDist, isFloor;
    if (p > 0) { rowDist = posZ / p; isFloor = true; }
    else { rowDist = ((1 - P.eyeZ) * H) / (-p); isFloor = false; }
    const fog = fogF(rowDist);
    const stepX = rowDist * rdxs, stepY = rowDist * rdys;
    let fx = P.x + rowDist * rdx0, fy = P.y + rowDist * rdy0;
    if (fog <= 0.001) { for (let x = 0; x < W; x++) buf[rowOff + x] = 0xff000000; continue; }
    const flBase = flashPow * fog;
    for (let x = 0; x < W; x++) {
      let cf = coneF[x] * flBase;
      if (!isFloor) cf *= 0.5;
      let li = amb + cf;
      const cx = fx | 0, cy = fy | 0;
      let c = 0;
      if (cx >= 0 && cy >= 0 && cx < MW && cy < MH) {
        const ti = cy * MW + cx, tt = map[ti];
        if (isFloor) {
          if (tt === T_WATER) {
            const wv = Math.sin(fx * 5.1 + t * 2.4) + Math.sin(fy * 3.9 - t * 1.9) + Math.sin((fx + fy) * 2.3 + t * 3.1);
            li += (0.02 + 0.045 * (wv * 0.33 + 0.5)) * fog;
            const r = (26 * li) | 0, g2c = (40 * li + 8 * cf) | 0, b = (58 * li + 18 * cf) | 0;
            buf[rowOff + x] = 0xff000000 | (Math.min(255, b) << 16) | (Math.min(255, g2c) << 8) | Math.min(255, r);
            fx += stepX; fy += stepY;
            continue;
          } else if (tt === T_GRATE) c = GT[((((fy - cy) * 64) & 63) << 6) | (((fx - cx) * 64) & 63)];
          else if (tt === T_SERV) c = ST[((((fy - cy) * 64) & 63) << 6) | (((fx - cx) * 64) & 63)];
          else c = FT[((((fy - cy) * 64) & 63) << 6) | (((fx - cx) * 64) & 63)];
        } else {
          c = 0xff000000 | (0x16 << 16) | (0x14 << 8) | 0x12; // dark ceiling tint
        }
      } else c = 0xff000000;
      const warm = cf > 0.004 ? cf : 0;
      let r = (c & 255) * li * (1 + 0.22 * warm);
      let g2 = ((c >> 8) & 255) * li;
      let b = ((c >> 16) & 255) * li * (1 - 0.16 * warm);
      if (r > 255) r = 255; if (g2 > 255) g2 = 255; if (b > 255) b = 255;
      buf[rowOff + x] = 0xff000000 | ((b | 0) << 16) | ((g2 | 0) << 8) | (r | 0);
      fx += stepX; fy += stepY;
    }
  }

  /* ---- walls (DDA with sliding doors) ---- */
  for (let x = 0; x < W; x++) {
    const camX = 2 * x / W - 1;
    const rdx = dirX + plX * camX, rdy = dirY + plY * camX;
    let mx = P.x | 0, my = P.y | 0;
    const ddx = Math.abs(1 / rdx), ddy = Math.abs(1 / rdy);
    let sdx, sdy, stpx, stpy;
    if (rdx < 0) { stpx = -1; sdx = (P.x - mx) * ddx; } else { stpx = 1; sdx = (mx + 1 - P.x) * ddx; }
    if (rdy < 0) { stpy = -1; sdy = (P.y - my) * ddy; } else { stpy = 1; sdy = (my + 1 - P.y) * ddy; }
    let side = 0, hit = false, dist = 0, wallX = 0, tex = TEX.wallA, dark = false;
    for (let i = 0; i < 80 && !hit; i++) {
      if (sdx < sdy) { sdx += ddx; mx += stpx; side = 0; } else { sdy += ddy; my += stpy; side = 1; }
      if (mx < 0 || my < 0 || mx >= MW || my >= MH) { hit = true; dist = 64; tex = TEX.wallA; break; }
      const tt = map[my * MW + mx];
      if (tt === T_WALL) {
        hit = true;
        dist = side === 0 ? sdx - ddx : sdy - ddy;
        tex = wallVar[my * MW + mx] < 2 ? TEX.wallA : TEX.wallB;
      } else if (tt === T_DOOR || tt === T_ELEV) {
        const d = doorMap[my * MW + mx];
        if (d) {
          let s, fr;
          if (d.axis === 0) {
            s = (mx + 0.5 - P.x) / rdx;
            if (s > 0) {
              const hy = P.y + s * rdy;
              if ((hy | 0) === my) {
                fr = hy - my;
                if (fr >= d.open) { hit = true; side = 0; dist = s; wallX = fr; tex = d.type === 'elev' ? TEX.elev : TEX.door; }
              }
            }
          } else {
            s = (my + 0.5 - P.y) / rdy;
            if (s > 0) {
              const hx = P.x + s * rdx;
              if ((hx | 0) === mx) {
                fr = hx - mx;
                if (fr >= d.open) { hit = true; side = 1; dist = s; wallX = fr; tex = d.type === 'elev' ? TEX.elev : TEX.door; }
              }
            }
          }
        }
      }
    }
    if (!hit) { zbuf[x] = 64; continue; }
    zbuf[x] = dist;
    if (dist > FOG_D + FOG_W) continue;
    const lineH = H / dist;
    let ds = Math.ceil(horizon - lineH * (1 - P.eyeZ));
    let de = Math.floor(horizon + lineH * P.eyeZ);
    const texX = ((wallX * 64) & 63) | 0;
    const step = 64 / lineH;
    let texPos = (ds - (horizon - lineH * (1 - P.eyeZ))) * step;
    const fog = fogF(dist) * (side === 1 ? 0.72 : 1);
    const cf = coneF[x] * flashPow * fog;
    const li = amb + cf;
    if (ds < 0) ds = 0;
    if (de >= H) de = H - 1;
    const warm = cf > 0.004 ? cf : 0;
    const colMulR = li * (1 + 0.22 * warm), colMulG = li, colMulB = li * (1 - 0.16 * warm);
    for (let y = ds; y <= de; y++) {
      const v = (texPos | 0) & 63; texPos += step;
      const c = tex[(v << 6) | texX];
      let r = (c & 255) * colMulR;
      let g2 = ((c >> 8) & 255) * colMulG;
      let b = ((c >> 16) & 255) * colMulB;
      if (r > 255) r = 255; if (g2 > 255) g2 = 255; if (b > 255) b = 255;
      buf[y * W + x] = 0xff000000 | ((b | 0) << 16) | ((g2 | 0) << 8) | (r | 0);
    }
  }

  /* ---- sprites ---- */
  const list = [];
  for (const f of fuses) if (!f.taken) list.push({ x: f.x, y: f.y, tex: TEX.fuse, tw: 24, th: 32, hs: 0.34, voff: 0.02, glow: true });
  for (const b of breakers) list.push({ x: b.x, y: b.y, tex: TEX.brk, tw: 40, th: 56, hs: 0.78, voff: 0.18, glow: b.on });
  for (const pr of props) list.push({ x: pr.x, y: pr.y, tex: pr.k ? TEX.crate : TEX.barrel, tw: pr.k ? 40 : 36, th: pr.k ? 40 : 48, hs: pr.k ? 0.42 : 0.55, voff: 0 });
  list.push({ x: E.x, y: E.y, tex: TEX.ent, tw: 48, th: 96, hs: 0.98, voff: 0, ent: true });
  for (const s of list) { const dx2 = s.x - P.x, dy2 = s.y - P.y; s.d = dx2 * dx2 + dy2 * dy2; }
  list.sort((a, b) => b.d - a.d);
  const invDet = 1 / (plX * dirY - dirX * plY);
  for (const s of list) {
    const sx = s.x - P.x, sy = s.y - P.y;
    const tx = invDet * (dirY * sx - dirX * sy);
    const ty = invDet * (-plY * sx + plX * sy);
    if (ty <= 0.1 || ty > FOG_D + FOG_W) continue;
    const scr = (W / 2) * (1 + tx / ty);
    const bottom = horizon + (P.eyeZ - s.voff) * H / ty;
    const top = bottom - s.hs * H / ty;
    const wpx = s.hs * (s.tw / s.th) * H / ty;
    let x0 = Math.ceil(scr - wpx / 2), x1 = Math.floor(scr + wpx / 2);
    if (x1 < 0 || x0 >= W) continue;
    if (x0 < 0) x0 = 0; if (x1 >= W) x1 = W - 1;
    const fog = fogF(ty);
    const y0 = Math.max(0, Math.ceil(top)), y1 = Math.min(H - 1, Math.floor(bottom));
    if (y1 < y0) continue;
    const th = s.th, tw = s.tw;
    for (let x = x0; x <= x1; x++) {
      if (ty >= zbuf[x]) continue;
      const u = (((x - (scr - wpx / 2)) / wpx) * tw) | 0;
      if (u < 0 || u >= tw) continue;
      const cf = coneF[x] * flashPow * fog;
      let li = amb + cf;
      if (s.glow) li = Math.max(li, 0.6 * fog);
      if (s.ent) li *= 1.0;
      const warm = cf > 0.004 ? cf : 0;
      const mR = li * (1 + 0.22 * warm), mG = li, mB = li * (1 - 0.16 * warm);
      const vStep = th / (bottom - top);
      let vPos = (y0 - top) * vStep;
      for (let y = y0; y <= y1; y++) {
        const v = vPos | 0; vPos += vStep;
        if (v < 0 || v >= th) continue;
        const c = s.tex[v * tw + u];
        const a = (c >>> 24) & 255;
        if (a < 8) continue;
        let r = (c & 255) * mR, g2 = ((c >> 8) & 255) * mG, b = ((c >> 16) & 255) * mB;
        if (s.ent) { r += 10 * mR * 0.2; }
        if (r > 255) r = 255; if (g2 > 255) g2 = 255; if (b > 255) b = 255;
        buf[y * W + x] = 0xff000000 | ((b | 0) << 16) | ((g2 | 0) << 8) | (r | 0);
      }
    }
  }
  g2.putImageData(img, 0, 0);
}

/* ============================== EFFECTS ============================== */
let grain = [], grainI = 0, motes = [];
function initFX() {
  grain = [];
  for (let k = 0; k < 4; k++) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 72;
    const x = c.getContext('2d'); const im = x.createImageData(128, 72);
    for (let i = 0; i < 128 * 72; i++) {
      const v = (Math.random() * 255) | 0;
      im.data[i * 4] = v; im.data[i * 4 + 1] = v; im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255;
    }
    x.putImageData(im, 0, 0); grain.push(c);
  }
  motes = [];
  for (let i = 0; i < 34; i++) motes.push({ x: Math.random(), y: Math.random(), z: 0.6 + Math.random() * 5.5, ph: Math.random() * 7 });
}
let scanPat = null;
function makeScan() {
  const c = document.createElement('canvas'); c.width = 4; c.height = 3;
  const x = c.getContext('2d');
  x.fillStyle = 'rgba(0,0,0,0.15)'; x.fillRect(0, 2, 4, 1);
  scanPat = g2.createPattern(c, 'repeat');
}
function drawFX(t, dt) {
  const W = RW, H = RH;
  // dust motes in the beam
  if (flashPow > 0.1) {
    g2.fillStyle = 'rgba(255,235,190,0.5)';
    for (const m of motes) {
      m.ph += dt * 0.7;
      const mx = (m.x * W + Math.sin(m.ph) * 8) | 0, my = (m.y * H + Math.cos(m.ph * 0.8) * 6) | 0;
      if (mx < 0 || mx >= W || my < 0 || my >= H) continue;
      const zf = zbuf[mx];
      if (zf < m.z) continue;
      const cf = coneF[mx] * flashPow * fogF(m.z);
      if (cf < 0.25) continue;
      g2.globalAlpha = Math.min(0.5, cf * 0.55);
      g2.fillRect(mx, my, 1, 1);
    }
    g2.globalAlpha = 1;
  }
  // film grain
  grainI = (grainI + 1) & 3;
  g2.globalAlpha = 0.05 + fear * 0.09;
  g2.drawImage(grain[grainI], (Math.random() * 8) | 0, (Math.random() * 8) | 0, W + 8, H + 8);
  g2.globalAlpha = 1;
  // scanlines
  if (!scanPat) makeScan();
  g2.fillStyle = scanPat;
  g2.fillRect(0, 0, W, H);
  // breathing vignette + fear vignette
  const breathe = Math.sin(t * 0.9) * 0.02;
  const vr = Math.max(0.32, 0.62 - fear * 0.34 + breathe);
  const grd = g2.createRadialGradient(W / 2, H / 2, H * vr * 0.55, W / 2, H / 2, H * vr * 1.35);
  grd.addColorStop(0, 'rgba(0,0,0,0)');
  grd.addColorStop(1, 'rgba(0,0,0,' + (0.55 + fear * 0.4) + ')');
  g2.fillStyle = grd; g2.fillRect(0, 0, W, H);
  // chromatic ghosting when terrified
  if (fear > 0.55) {
    g2.globalCompositeOperation = 'lighter';
    g2.globalAlpha = 0.03 + (fear - 0.55) * 0.08;
    g2.drawImage(cv, 2.2, 0);
    g2.drawImage(cv, -2.2, 0.6);
    g2.globalAlpha = 1;
    g2.globalCompositeOperation = 'source-over';
  }
}

/* ================================ UI ================================= */
const GAME = {
  state: 'menu',   // menu | play | dying | dead | ending | win
  t: 0, t2: 0, paused: false, endT: 0, beatT: 1,
  msg: '', msgT: 0, endAngle: 0
};
let breakersPowered = 0, elevPowered = false;
let breakersHumT = 0;
function setMsg(s) { GAME.msg = s; GAME.msgT = 2.2; }
function fontPx(n) { return n + 'px "Courier New",Courier,monospace'; }
function drawHUD(t) {
  const W = RW, H = RH;
  g2.font = fontPx(8);
  // stamina arc
  const cx0 = 14, cy0 = 15, r = 9;
  g2.lineWidth = 3;
  g2.strokeStyle = 'rgba(120,130,140,0.35)';
  g2.beginPath(); g2.arc(cx0, cy0, r, Math.PI * 0.75, Math.PI * 2.25); g2.stroke();
  const sf = P.stam;
  g2.strokeStyle = sf < 0.25 ? 'rgba(200,60,50,0.9)' : 'rgba(190,200,210,0.85)';
  g2.beginPath(); g2.arc(cx0, cy0, r, Math.PI * 0.75, Math.PI * (0.75 + 1.5 * sf)); g2.stroke();
  // battery
  const bx = 8, by = H - 14, bw = 30, bh = 5;
  g2.strokeStyle = 'rgba(140,148,156,0.5)'; g2.lineWidth = 1;
  g2.strokeRect(bx - 0.5, by - 0.5, bw + 1, bh + 1);
  let bcol = P.flashOn ? 'rgba(220,180,90,0.9)' : 'rgba(90,96,104,0.5)';
  if (P.flashOn && P.battery < 0.2 && Math.sin(t * 30) > 0) bcol = 'rgba(220,60,50,0.9)';
  g2.fillStyle = bcol;
  g2.fillRect(bx, by, Math.max(0, bw * P.battery), bh);
  if (P.breath) { g2.fillStyle = 'rgba(150,170,190,0.8)'; g2.fillRect(bx, by - 8, bw * Math.min(1, P.stam * 2), 3); }
  // fuses
  let cx1 = W - 10;
  for (let i = 2; i >= 0; i--) {
    let col = 'rgba(90,96,104,0.5)';
    if (i < breakersPowered) col = 'rgba(230,230,235,0.9)';
    else if (i < breakersPowered + P.fuses) col = (Math.sin(t * 5) > 0 ? 'rgba(230,180,70,0.95)' : 'rgba(150,110,40,0.8)');
    g2.fillStyle = col;
    g2.beginPath(); g2.arc(cx1, 14, 3, 0, 7); g2.fill();
    cx1 -= 10;
  }
  // interact prompt
  if (GAME.msgT > 0) {
    g2.fillStyle = 'rgba(200,210,220,0.85)';
    g2.fillText(GAME.msg, W / 2 - GAME.msg.length * 2.4, H - 26);
  } else {
    const pr = interactPrompt();
    if (pr) {
      g2.fillStyle = 'rgba(170,180,190,0.75)';
      g2.fillText(pr, W / 2 - pr.length * 2.4, H - 26);
    }
  }
}
function interactPrompt() {
  const r = interactTarget();
  if (!r) return '';
  if (r.k === 'fuse') return 'E - TAKE FUSE';
  if (r.k === 'brk') return P.fuses > 0 ? 'E - INSERT FUSE' : 'BREAKER - NEEDS FUSE';
  if (r.k === 'elev') return elevPowered ? 'E - CALL ELEVATOR' : 'ELEVATOR - NO POWER';
  if (r.k === 'door') return r.d.open > 0.5 ? 'E - CLOSE DOOR' : 'E - OPEN DOOR';
  return '';
}
function interactTarget() {
  let best = null, bd = 1e9;
  const consider = (x, y, k, extra) => {
    const d = Math.hypot(x - P.x, y - P.y);
    if (d < 1.5 && d < bd) { bd = d; best = Object.assign({ x, y, k }, extra || {}); }
  };
  for (const f of fuses) if (!f.taken) consider(f.x, f.y, 'fuse');
  for (const b of breakers) consider(b.x, b.y, 'brk');
  consider(elevDoor.x + 0.5, elevDoor.y + 0.5, 'elev', { d: elevDoor });
  for (const d of doors) if (d.type !== 'elev') consider(d.x + 0.5, d.y + 0.5, 'door', { d });
  return best;
}
function doInteract() {
  const r = interactTarget();
  if (!r) return;
  if (r.k === 'fuse') {
    for (const f of fuses) if (!f.taken && Math.hypot(f.x - P.x, f.y - P.y) < 1.5) {
      f.taken = true; P.fuses++; sfxPickup(); emitNoise(P.x, P.y, 0.5); setMsg('FUSE TAKEN');
    }
  } else if (r.k === 'brk') {
    for (const b of breakers) if (Math.hypot(b.x - P.x, b.y - P.y) < 1.5) {
      if (b.on) { setMsg('PANEL LIVE'); return; }
      if (P.fuses > 0) {
        P.fuses--; b.on = true; breakersPowered++;
        sfxBreaker(b.x, b.y); emitNoise(b.x, b.y, 2.6);
        ambBoost += 0.012;
        setMsg('POWER RESTORED ' + breakersPowered + '/3');
        if (breakersPowered === 3) {
          elevPowered = true;
          setTimeout(() => { sfxDing(); }, 1500);
          setMsg('ELEVATOR POWERED');
        }
      } else { sfxDeny(); setMsg('NO FUSE'); }
    }
  } else if (r.k === 'elev') {
    if (elevPowered) { elevDoor.tgt = 1; elevDoor.hold = 999; sfxDoor(true); emitNoise(elevDoor.x, elevDoor.y, 1.7); }
    else { sfxDeny(); setMsg('NO POWER'); emitNoise(P.x, P.y, 0.7); }
  } else if (r.k === 'door') {
    if (r.d.tgt > 0.5) { r.d.tgt = 0; r.d.hold = 0; sfxDoor(false); }
    else { r.d.tgt = 1; r.d.hold = 7; sfxDoor(true); }
    emitNoise(r.d.x + 0.5, r.d.y + 0.5, 1.7);
  }
}
function drawOverlayStatic(a) {
  g2.globalAlpha = a;
  grainI = (grainI + 1) & 3;
  g2.drawImage(grain[grainI], 0, 0, RW, RH);
  g2.globalAlpha = 1;
}
function drawMenu(t) {
  g2.fillStyle = '#000'; g2.fillRect(0, 0, RW, RH);
  drawOverlayStatic(0.09);
  g2.textAlign = 'center';
  g2.fillStyle = 'rgba(200,210,220,0.92)';
  g2.font = fontPx(30);
  g2.fillText('SIGNAL LOST', RW / 2, 74);
  g2.font = fontPx(9);
  g2.fillStyle = 'rgba(140,152,164,0.8)';
  g2.fillText('the facility listens', RW / 2, 92);
  g2.fillStyle = 'rgba(150,160,170,0.85)';
  g2.fillText('Move WASD   Look MOUSE   Light F   Hold breath SPACE', RW / 2, 128);
  g2.fillText('Crouch CTRL   Interact E   Mute M', RW / 2, 142);
  if (Math.sin(t * 2.4) > -0.2) {
    g2.fillStyle = 'rgba(220,226,232,0.9)';
    g2.fillText('CLICK TO BEGIN', RW / 2, 172);
  }
  g2.textAlign = 'left';
}
function drawDead(t) {
  g2.fillStyle = '#000'; g2.fillRect(0, 0, RW, RH);
  drawOverlayStatic(0.16);
  g2.textAlign = 'center';
  g2.fillStyle = 'rgba(190,198,206,0.9)';
  g2.font = fontPx(26);
  g2.fillText('SIGNAL LOST', RW / 2, 96);
  g2.font = fontPx(9);
  g2.fillStyle = 'rgba(130,140,150,0.75)';
  g2.fillText('it heard everything', RW / 2, 116);
  if (Math.sin(t * 2.2) > 0) {
    g2.fillStyle = 'rgba(200,208,216,0.85)';
    g2.fillText('CLICK TO RESTART', RW / 2, 156);
  }
  g2.textAlign = 'left';
}
function drawWin(t) {
  g2.fillStyle = '#000'; g2.fillRect(0, 0, RW, RH);
  g2.textAlign = 'center';
  g2.fillStyle = 'rgba(210,218,226,0.95)';
  g2.font = fontPx(24);
  g2.fillText('SIGNAL RESTORED', RW / 2, 82);
  g2.font = fontPx(9);
  g2.fillStyle = 'rgba(150,160,170,0.85)';
  const mins = (GAME.runTime / 60) | 0, secs = (GAME.runTime % 60) | 0;
  g2.fillText('escaped in ' + mins + 'm ' + (secs < 10 ? '0' : '') + secs + 's', RW / 2, 102);
  g2.fillText('power restored to all three panels', RW / 2, 118);
  g2.fillText('the corridor behind you was empty', RW / 2, 134);
  if (Math.sin(t * 2.2) > 0) {
    g2.fillStyle = 'rgba(200,208,216,0.85)';
    g2.fillText('CLICK TO PLAY AGAIN', RW / 2, 166);
  }
  g2.textAlign = 'left';
}
function drawPause(t) {
  g2.fillStyle = 'rgba(0,0,0,0.72)'; g2.fillRect(0, 0, RW, RH);
  g2.textAlign = 'center';
  g2.fillStyle = 'rgba(200,210,220,0.9)';
  g2.font = fontPx(18);
  g2.fillText('PAUSED', RW / 2, RH / 2 - 6);
  g2.font = fontPx(9);
  g2.fillText('CLICK TO RESUME', RW / 2, RH / 2 + 12);
  g2.textAlign = 'left';
}

/* ============================ INPUT / BOOT ============================ */
const KEYS = {};
let locked = false;
addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'Tab' || e.code.indexOf('Arrow') === 0) e.preventDefault();
  if (e.repeat) return;
  KEYS[e.code] = true;
  if (GAME.state !== 'play' && GAME.state !== 'ending') {
    if (e.code === 'KeyR' && (GAME.state === 'dead' || GAME.state === 'win')) { restart(); }
    return;
  }
  if (GAME.paused) return;
  if (e.code === 'KeyF') {
    if (P.battery > 0) {
      P.flashOn = !P.flashOn;
      if (AU.ok) tone('square', 1400, 900, 0.05, 0.08, 0.2);
      emitNoise(P.x, P.y, 0.25);
    }
  } else if (e.code === 'KeyE') doInteract();
  else if (e.code === 'KeyM') {
    AU.muted = !AU.muted;
    if (AU.ok) AU.master.gain.setTargetAtTime(AU.muted ? 0 : 0.9, AC.currentTime, 0.05);
  } else if (e.code === 'KeyR') restart();
});
addEventListener('keyup', (e) => { KEYS[e.code] = false; });
cv.addEventListener('mousemove', (e) => {
  if (!locked || GAME.state === 'menu') return;
  P.a += e.movementX * 0.0021;
  P.pitch -= e.movementY * 0.5;
  if (P.pitch < -48) P.pitch = -48;
  if (P.pitch > 48) P.pitch = 48;
  if (!isFinite(P.a)) P.a = 0;
});
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === cv;
  if (!locked && GAME.state === 'play') { GAME.paused = true; if (AC && AC.state === 'running') AC.suspend(); }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && GAME.state === 'play' && !GAME.paused) { GAME.paused = true; if (AC && AC.state === 'running') AC.suspend(); }
});
function requestLock() { if (cv.requestPointerLock) cv.requestPointerLock(); }
function gameClick() {
  if (GAME.state === 'menu') {
    aInit();
    resetGame();
    GAME.state = 'play';
    requestLock();
  } else if (GAME.state === 'dead' || GAME.state === 'win') {
    restart(); requestLock();
  } else if (GAME.state === 'play' && GAME.paused) {
    GAME.paused = false;
    if (AC && AC.state === 'suspended') AC.resume();
    requestLock();
  }
}
cv.addEventListener('mousedown', gameClick);
function restart() {
  resetGame();
  GAME.state = 'play';
  GAME.paused = false;
  aInit();
}
function resetGame() {
  parseMap();
  P.x = spawn.x; P.y = spawn.y; P.a = spawn.a;
  P.pitch = 0; P.vx = 0; P.vy = 0; P.bob = 0; P.bobY = 0;
  P.stam = 1; P.battery = 1; P.flashOn = true;
  P.crouch = false; P.sprint = false; P.breath = false; P.quietT = 0;
  P.fuses = 0; P.eyeZ = 0.5; P.flT = 0;
  entReset();
  breakersPowered = 0; elevPowered = false; ambBoost = 0;
  NOISES.length = 0;
  GAME.t = 0; GAME.t2 = 0; GAME.endT = 0; GAME.paused = false; GAME.msgT = 0; GAME.beatT = 1;
  GAME.msg = '';
  initFX();
  if (AU.ok) {
    AU.radioG.gain.value = 0.014; AU.droneG.gain.value = 0.016;
    AU.rumbleG.gain.value = 0; AU.breathG.gain.value = 0;
  }
}
function updateDoors(dt) {
  for (const d of doors) {
    const wasOpen = d.open >= 0.85;
    if (d.open < d.tgt) { d.open = Math.min(d.tgt, d.open + dt * 1.6); }
    else if (d.open > d.tgt) { d.open = Math.max(d.tgt, d.open - dt * 1.6); }
    if (d.type !== 'elev' && d.tgt > 0.5 && d.open >= 0.85 && d.hold > 0) {
      d.hold -= dt;
      if (d.hold <= 0) {
        // do not crush anyone standing in the frame
        const pn = Math.hypot(P.x - d.x - 0.5, P.y - d.y - 0.5) > 0.9;
        const en = Math.hypot(E.x - d.x - 0.5, E.y - d.y - 0.5) > 0.9;
        if (pn && en) { d.tgt = 0; sfxDoor(false); }
        else d.hold = 1.5;
      }
    }
  }
}
function checkEnding(dt) {
  if (GAME.state !== 'play') return;
  if (elevPowered && elevDoor.open > 0.8 && Math.hypot(P.x - elevPos.x, P.y - elevPos.y) < 0.75) {
    GAME.state = 'ending'; GAME.endT = 0;
    GAME.endAngle = Math.atan2(elevDoor.y + 0.5 - P.y, elevDoor.x + 0.5 - P.x);
    GAME.runTime = GAME.t;
    if (AU.ok) {
      AU.breathG.gain.setTargetAtTime(0, AC.currentTime, 0.2);
      AU.rumbleG.gain.setTargetAtTime(0, AC.currentTime, 0.2);
      AU.radioG.gain.setTargetAtTime(0.014, AC.currentTime, 0.3);
    }
    E.state = 'wander'; E.path = null; E.idleT = 999;
    sfxDing();
  }
}
function updateEnding(dt) {
  GAME.endT += dt;
  // look back down the corridor while the lights come up
  let da = GAME.endAngle - P.a;
  while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
  P.a += da * Math.min(1, dt * 2.5);
  ambBoost = Math.min(0.3, GAME.endT * 0.25);
  if (GAME.endT > 1.6 && elevDoor.tgt !== 0) { elevDoor.tgt = 0; }
  if (GAME.endT > 2.6 && AU.ok) {
    AU.radioG.gain.setTargetAtTime(0, AC.currentTime, 0.8);
    AU.droneG.gain.setTargetAtTime(0, AC.currentTime, 1.2);
    for (const o of AU.droneOsc) o.frequency.setTargetAtTime(30, AC.currentTime, 2);
  }
  if (GAME.endT > 3.6) { GAME.state = 'win'; GAME.runTime = GAME.t; if (document.exitPointerLock) document.exitPointerLock(); }
}

/* ================================ LOOP ================================ */
let lastT = 0, dripT = 4;
function loop(ts) {
  requestAnimationFrame(loop);
  const dtRaw = (ts - lastT) / 1000; lastT = ts;
  if (!isFinite(dtRaw) || dtRaw <= 0) return;
  const dt = Math.min(0.05, dtRaw);
  perf.ema = perf.ema * 0.95 + (dtRaw * 1000) * 0.05;
  const t = ts / 1000;
  if (GAME.state === 'menu') { drawMenu(t); return; }
  if (GAME.state === 'dead') { drawDead(t); return; }
  if (GAME.state === 'win') { drawWin(t); return; }
  if (GAME.paused) { render(t); drawFX(t, dt); drawPause(t); return; }

  if (GAME.state === 'play') {
    GAME.t += dt;
    playerUpdate(dt);
    entUpdate(dt);
    updateDoors(dt);
    checkEnding(dt);
    // ambient drips, sparse
    dripT -= dt;
    if (dripT <= 0) { sfxDrip(); dripT = 6 + Math.random() * 9; }
    listenerUpdate();
  } else if (GAME.state === 'dying') {
    GAME.t2 += dt;
    if (GAME.t2 > 0.55) { GAME.state = 'dead'; if (document.exitPointerLock) document.exitPointerLock(); }
  } else if (GAME.state === 'ending') {
    GAME.t += dt;
    updateEnding(dt);
    updateDoors(dt);
    listenerUpdate();
  }
  // crouch eye height
  const wantEye = P.crouch ? 0.34 : 0.5;
  P.eyeZ += (wantEye - P.eyeZ) * Math.min(1, dt * 8);
  render(t);
  drawFX(t, dt);
  if (GAME.state === 'play' || GAME.state === 'ending') drawHUD(t);
  if (GAME.state === 'dying') {
    const a = Math.min(1, GAME.t2 / 0.45);
    g2.fillStyle = 'rgba(0,0,0,' + a + ')'; g2.fillRect(0, 0, RW, RH);
  }
  if (GAME.msgT > 0) GAME.msgT -= dt;
  // adaptive resolution: drop once if this device is struggling
  if (perf.ema > 40 && RW > 320) {
    perf.slowT += dt;
    if (perf.slowT > 3) { RW = 320; RH = 180; allocBuffers(); perf.slowT = -1e9; }
  } else perf.slowT = 0;
}
/* boot */
window.onerror = function (m, s, l, c) {
  try { document.title = 'ERR ' + m + ' @' + l + ':' + c; } catch (e) { }
};
genTextures();
allocBuffers();
parseMap();
initFX();
makeScan();
requestAnimationFrame(loop);
