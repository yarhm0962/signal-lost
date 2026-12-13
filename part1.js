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
