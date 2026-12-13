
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
