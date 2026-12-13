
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
