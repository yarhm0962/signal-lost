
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
