'use strict';
// Canvas rendering: world, entities, overlays, title scene and comic panels.

const cv = document.getElementById('cv');
const ctx = cv.getContext('2d', { alpha: false });

const ZSTYLE = {
  economica: { out: '#141833', wall: '#d9dce6', wall2: '#b8bccb', win: true },
  cocina:    { out: '#141833', wall: '#c9ced9', wall2: '#a7adbd', win: true },
  bodega:    { out: '#07060c', wall: '#3a332e', wall2: '#2a2420', win: false },
  ala:       { out: '#0b1238', wall: null, win: false },
  cabina:    { out: '#100c18', wall: '#3a3448', wall2: '#2a2436', win: true },
};

function seeded(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

function makeFloor(zid) {
  const U = 256, R = 2, c = document.createElement('canvas'); c.width = c.height = U * R;
  const g = c.getContext('2d'); g.scale(R, R);
  const r = seeded(zid.length * 977 + 13);
  if (zid === 'economica') {
    g.fillStyle = '#2b3463'; g.fillRect(0, 0, U, U);
    g.fillStyle = '#323c70';
    for (let y = 0; y < U; y += 16) for (let x = (y / 16) % 2 ? 8 : 0; x < U; x += 16) { g.beginPath(); g.moveTo(x, y + 4); g.lineTo(x + 4, y); g.lineTo(x + 8, y + 4); g.lineTo(x + 4, y + 8); g.fill(); }
    g.fillStyle = '#e8263c'; g.globalAlpha = 0.35; for (let i = 0; i < 40; i++) g.fillRect(r() * U, r() * U, 2, 2); g.globalAlpha = 1;
    for (const y of [70, 198]) { g.fillStyle = '#1b1f3e'; g.fillRect(0, y - 1, U, 10); g.fillStyle = '#8a90a8'; g.fillRect(0, y, U, 7); g.fillStyle = '#4a4f68'; for (let x = 4; x < U; x += 12) g.fillRect(x, y + 2, 5, 3); }
  } else if (zid === 'cocina') {
    for (let y = 0; y < U; y += 32) for (let x = 0; x < U; x += 32) { g.fillStyle = ((x + y) / 32) % 2 ? '#d9dde8' : '#b9c0d2'; g.fillRect(x, y, 32, 32); }
    g.strokeStyle = 'rgba(40,40,70,0.25)'; g.lineWidth = 1; for (let i = 0; i <= U; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, U); g.moveTo(0, i); g.lineTo(U, i); g.stroke(); }
    for (let i = 0; i < 3; i++) { g.fillStyle = pick(['rgba(140,80,30,0.18)', 'rgba(230,60,40,0.12)', 'rgba(255,255,255,0.4)']); g.beginPath(); g.ellipse(r() * U, r() * U, 8 + r() * 12, 6 + r() * 8, r() * 3, 0, TAU); g.fill(); }
  } else if (zid === 'bodega') {
    for (let x = 0; x < U; x += 32) { g.fillStyle = (x / 32) % 2 ? '#5a4030' : '#4e3828'; g.fillRect(x, 0, 32, U); g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x, 0, 1.5, U); g.fillStyle = 'rgba(255,220,170,0.06)'; for (let k = 0; k < 6; k++) g.fillRect(x + 4 + r() * 22, 0, 1, U); }
    g.fillStyle = 'rgba(0,0,0,0.3)'; for (let x = 0; x < U; x += 32) for (const y of [40, 168]) g.fillRect(x + 2, y + (x % 64 ? 64 : 0), 28, 1.5);
    g.fillStyle = '#6a6f80'; g.fillRect(0, 120, U, 12); g.fillStyle = '#2a2830'; for (let x = 6; x < U; x += 16) { g.beginPath(); g.arc(x, 126, 2.6, 0, TAU); g.fill(); }
  } else if (zid === 'ala') {
    g.fillStyle = '#8f9ab3'; g.fillRect(0, 0, U, U);
    for (let y = 0; y < U; y += 64) for (let x = 0; x < U; x += 128) { g.fillStyle = r() < 0.5 ? '#97a2ba' : '#8894ae'; g.fillRect(x + 1, y + 1, 126, 62); }
    g.strokeStyle = '#6a7590'; g.lineWidth = 1.5; for (let y = 0; y <= U; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(U, y); g.stroke(); } for (let x = 0; x <= U; x += 128) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, U); g.stroke(); }
    g.fillStyle = '#5a6480'; for (let y = 0; y <= U; y += 64) for (let x = 4; x < U; x += 10) { g.beginPath(); g.arc(x, y + 4, 1.1, 0, TAU); g.fill(); }
    g.fillStyle = 'rgba(255,255,255,0.08)'; for (let i = 0; i < 6; i++) g.fillRect(r() * U, r() * U, 40 + r() * 40, 1.5);
  } else {
    g.fillStyle = '#262033'; g.fillRect(0, 0, U, U);
    g.strokeStyle = '#30293f'; g.lineWidth = 2;
    for (let y = 0; y < U; y += 22) for (let x = (y / 22) % 2 ? 13 : 0; x < U + 26; x += 26) { g.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + 0.52; g.lineTo(x + Math.cos(a) * 12, y + Math.sin(a) * 12); } g.closePath(); g.stroke(); }
    for (let i = 0; i < 10; i++) { g.fillStyle = pick(['#18b85a', '#e8263c', '#ffd23f', '#2f80ff']); g.globalAlpha = 0.6; g.fillRect(r() * U, r() * U, 2.4, 2.4); } g.globalAlpha = 1;
  }
  const pat = ctx.createPattern(c, 'repeat');
  pat.setTransform(new DOMMatrix().scale(1 / R));
  return pat;
}

function setWorld() { ctx.setTransform(view.K, 0, 0, view.K, view.ox, view.oy); }
function dspr(id, x, y, sx, sy, rot, white, alpha) {
  const s = Art.S[id]; if (!s) return;
  const k = view.K, X = view.ox + x * k, Y = view.oy + y * k;
  if (rot) { const c = Math.cos(rot) * k, n = Math.sin(rot) * k; ctx.setTransform(c * sx, n * sx, -n * sy, c * sy, X, Y); }
  else ctx.setTransform(k * sx, 0, 0, k * sy, X, Y);
  if (alpha !== undefined) ctx.globalAlpha = alpha;
  ctx.drawImage(white ? s.white : s.c, -s.w / 2, -s.h * s.ay, s.w, s.h);
  if (alpha !== undefined) ctx.globalAlpha = 1;
}

function drawWalls(zs) {
  const T = 90;
  if (!zs.wall) {
    // the wing: hazard stripes along the edge
    ctx.fillStyle = '#ffd23f'; ctx.fillRect(0, 0, ARENA, 10); ctx.fillRect(0, ARENA - 10, ARENA, 10); ctx.fillRect(0, 0, 10, ARENA); ctx.fillRect(ARENA - 10, 0, 10, ARENA);
    ctx.fillStyle = '#1b1030';
    const x0 = Math.max(0, cam.x - view.ww), x1 = Math.min(ARENA, cam.x + view.ww);
    for (let x = Math.floor(x0 / 30) * 30; x < x1; x += 30) { ctx.fillRect(x, 0, 12, 10); ctx.fillRect(x, ARENA - 10, 12, 10); }
    const y0 = Math.max(0, cam.y - view.wh), y1 = Math.min(ARENA, cam.y + view.wh);
    for (let y = Math.floor(y0 / 30) * 30; y < y1; y += 30) { ctx.fillRect(0, y, 10, 12); ctx.fillRect(ARENA - 10, y, 10, 12); }
    return;
  }
  ctx.fillStyle = zs.wall;
  ctx.fillRect(-T, -T, ARENA + 2 * T, T); ctx.fillRect(-T, ARENA, ARENA + 2 * T, T); ctx.fillRect(-T, 0, T, ARENA); ctx.fillRect(ARENA, 0, T, ARENA);
  ctx.fillStyle = zs.wall2; ctx.fillRect(0, -14, ARENA, 14); ctx.fillRect(0, ARENA, ARENA, 14); ctx.fillRect(-14, 0, 14, ARENA); ctx.fillRect(ARENA, 0, 14, ARENA);
  if (zs.win) {
    const x0 = Math.max(0, cam.x - view.ww), x1 = Math.min(ARENA, cam.x + view.ww);
    for (let x = Math.floor(x0 / 150) * 150 + 75; x < x1; x += 150) for (const y of [-52, ARENA + 52]) {
      if (!inView(x, y, 60)) continue;
      ctx.beginPath(); ctx.ellipse(x, y, 24, 30, 0, 0, TAU); ctx.fillStyle = '#7a8098'; ctx.fill();
      ctx.beginPath(); ctx.ellipse(x, y, 17, 23, 0, 0, TAU); ctx.fillStyle = zoneDef.id === 'cabina' ? '#ff9a5a' : '#0c1236'; ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.7; ctx.fillRect(x - 7, y - 10, 1.5, 1.5); ctx.fillRect(x + 5, y + 4, 1.5, 1.5); ctx.globalAlpha = 1;
    }
  }
}

function drawGround(p) {
  const a = Math.min(1, (p.life - p.t) * 2, p.t * 6);
  ctx.globalAlpha = a;
  if (p.zt === 'tape') {
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
    ctx.fillStyle = p.pull ? 'rgba(200,160,255,0.85)' : 'rgba(210,214,228,0.85)'; ctx.strokeStyle = '#1b1030'; ctx.lineWidth = 1.2;
    for (const r of [0, 1.1, 2.2]) { ctx.save(); ctx.rotate(r); ctx.beginPath(); ctx.roundRect(-p.r, -4, p.r * 2, 8, 2); ctx.fill(); ctx.stroke(); ctx.restore(); }
    if (p.pull) { ctx.strokeStyle = 'rgba(190,120,255,0.6)'; ctx.beginPath(); ctx.arc(0, 0, p.r * (1 - (p.t * 2 % 1)), 0, TAU); ctx.stroke(); }
    ctx.restore();
  } else {
    const lava = p.zt === 'lava';
    const g = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, p.r);
    g.addColorStop(0, lava ? 'rgba(255,200,60,0.85)' : 'rgba(150,90,40,0.85)'); g.addColorStop(0.8, lava ? 'rgba(255,90,30,0.7)' : 'rgba(110,60,25,0.7)'); g.addColorStop(1, 'rgba(80,40,20,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(p.x, p.y, p.r, p.r * 0.8, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = lava ? 'rgba(255,240,150,0.6)' : 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5;
    const k = (p.t * 1.5) % 1; ctx.beginPath(); ctx.ellipse(p.x, p.y, p.r * k, p.r * 0.8 * k, 0, 0, TAU); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function edgeArrow(x, y, color, label) {
  if (inView(x, y, -30)) return;
  const dx = x - cam.x, dy = y - cam.y, hw = view.ww / 2 - 28, hh = view.wh / 2 - 28;
  const f = Math.min(hw / Math.abs(dx || 1e-6), hh / Math.abs(dy || 1e-6));
  const ax = cam.x + dx * f, ay = cam.y + dy * f, a = Math.atan2(dy, dx);
  setWorld();
  ctx.save(); ctx.translate(ax, ay); ctx.rotate(a);
  ctx.fillStyle = color; ctx.strokeStyle = '#1b1030'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-8, -10); ctx.lineTo(-4, 0); ctx.lineTo(-8, 10); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  if (label) { ctx.font = 'bold 14px system-ui'; ctx.textAlign = 'center'; ctx.fillStyle = color; ctx.fillText(label, ax - Math.cos(a) * 22, ay - Math.sin(a) * 22 + 5); }
}

const rainDrops = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), s: 0.6 + Math.random() * 0.6 }));

function render(dt) {
  const zs = ZSTYLE[zoneDef.id];
  if (!floorPat) floorPat = makeFloor(zoneDef.id);
  view.K = view.scale * view.dpr;
  view.ox = (view.w / 2 - (cam.x + cam.sx) * view.scale) * view.dpr;
  view.oy = (view.h / 2 - (cam.y + cam.sy) * view.scale) * view.dpr;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
  ctx.fillStyle = zs.out; ctx.fillRect(0, 0, cv.width, cv.height);
  setWorld();
  if (zoneDef.id === 'ala') {
    ctx.fillStyle = 'rgba(160,180,230,0.08)';
    for (let i = 0; i < 9; i++) { const cx = ((i * 733 + S.time * 40) % (ARENA + 1200)) - 600, cy = (i * 397) % ARENA; ctx.beginPath(); ctx.ellipse(cx, cy < ARENA / 2 ? -260 + cy * 0.1 : ARENA + 200 + cy * 0.05, 200, 60, 0, 0, TAU); ctx.fill(); }
  }
  const x0 = Math.max(0, cam.x - view.ww / 2 - 20), x1 = Math.min(ARENA, cam.x + view.ww / 2 + 20);
  const y0 = Math.max(0, cam.y - view.wh / 2 - 20), y1 = Math.min(ARENA, cam.y + view.wh / 2 + 20);
  ctx.fillStyle = floorPat; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  drawWalls(zs);

  for (const p of PR) if (p.ground && inView(p.x, p.y, p.r)) drawGround(p);

  // hazard lanes and boss telegraphs
  for (const h of HZ) {
    if (h.k !== 'lane') continue;
    setWorld();
    if (h.t < 1.3) {
      ctx.fillStyle = `rgba(255,40,60,${0.15 + 0.15 * Math.sin(h.t * 18)})`; ctx.fillRect(cam.x - view.ww, h.y - 24, view.ww * 2, 48);
      ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.font = 'bold 22px system-ui'; ctx.textAlign = 'center';
      for (let i = -2; i <= 2; i++) ctx.fillText(h.dir > 0 ? '›' : '‹', cam.x + i * 70, h.y + 8);
    } else dspr('cart', h.x, h.y, 2.2 * h.dir, 2.2, 0);
  }
  const boss = S.boss;
  if (boss && boss.tele) {
    setWorld();
    const tl = boss.tele, pulse = 0.25 + 0.2 * Math.sin(S.time * 20);
    ctx.fillStyle = `rgba(255,40,60,${pulse})`;
    if (tl.k === 'line') { ctx.save(); ctx.translate(boss.x, boss.y); ctx.rotate(tl.a); ctx.fillRect(0, -boss.r, tl.len, boss.r * 2); ctx.restore(); }
    else { ctx.beginPath(); ctx.arc(tl.x, tl.y, tl.r, 0, TAU); ctx.fill(); }
  }

  // breakables, gems, items
  for (const b of BRK) if (b.hp > 0 && inView(b.x, b.y)) dspr('suitcase', b.x, b.y, 1, 1, 0);
  for (const g of GEMS) if (inView(g.x, g.y, 10)) dspr(g.spr, g.x, g.y, 1, 1, 0);
  for (const it of ITEMS) {
    if (!inView(it.x, it.y, 40)) continue;
    const bob = Math.sin(it.t * 4) * 2;
    if (it.type === 'chest' || it.type === 'door') {
      setWorld(); const gl = ctx.createRadialGradient(it.x, it.y, 2, it.x, it.y, 46); gl.addColorStop(0, it.type === 'door' ? 'rgba(80,255,140,0.45)' : 'rgba(255,210,63,0.5)'); gl.addColorStop(1, 'rgba(255,210,63,0)');
      ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(it.x, it.y, 46, 0, TAU); ctx.fill();
      dspr(it.type, it.x, it.y + bob, it.size === 3 ? 1.4 : 1, it.size === 3 ? 1.4 : 1, 0);
    } else dspr(it.type, it.x, it.y + bob, 1, 1, 0);
  }

  // shadows
  setWorld(); ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath();
  for (const e of E) { if (!inView(e.x, e.y)) continue; const sr = e.r * (e.air ? 0.7 + 0.3 * (1 - (e.z || 0) / 140) : 1); ctx.moveTo(e.x + sr, e.y + e.r * 0.85); ctx.ellipse(e.x, e.y + e.r * 0.85, sr, sr * 0.38, 0, 0, TAU); }
  ctx.moveTo(P.x + 11, P.y + 14); ctx.ellipse(P.x, P.y + 14, 11, 4, 0, 0, TAU);
  ctx.fill();

  // enemies
  for (const e of E) {
    if (!inView(e.x, e.y, e.r + 30) || e.boss) continue;
    const b = Math.sin(e.anim) * 0.07, sc = e.elite ? 1.6 : 1;
    if (e.elite) { setWorld(); ctx.fillStyle = `rgba(255,210,63,${0.25 + 0.1 * Math.sin(e.t * 6)})`; ctx.beginPath(); ctx.arc(e.x, e.y, e.r * 1.5, 0, TAU); ctx.fill(); }
    const white = e.flash > 0 || (e.fuse !== undefined && Math.sin(e.fuse * 40) > 0);
    const fr = Math.sin(e.anim) > 0 && Art.S[e.type + '_1'] ? e.type + '_1' : e.type;
    dspr(fr, e.x, e.y, sc * (1 - b * 0.4) * e.flip, sc * (1 + b * 0.6), e.ai === 'swarm' ? Math.atan2(e.vy, e.vx) + 0.6 : 0, white);
  }
  if (boss) {
    const b = Math.sin(boss.anim) * 0.04, z = boss.z || 0;
    const crouch = boss.st === 'crouch' ? 0.85 : 1;
    const bf = boss.st !== 'crouch' && Math.sin(boss.anim * 1.5) > 0 && Art.S[boss.type + '_1'] ? boss.type + '_1' : boss.type;
    dspr(bf, boss.x, boss.y - z, (1 - b) * boss.flip * (2 - crouch), (1 + b) * crouch, boss.st === 'dash' ? Math.sin(S.time * 30) * 0.08 : 0, boss.flash > 0);
  }

  // player
  if (S.phase !== 'dead') {
    const b = P.moving ? Math.abs(Math.sin(P.anim)) * 0.08 : Math.sin(P.anim) * 0.03;
    const blink = P.inv > 0 && Math.sin(P.inv * 40) > 0;
    dspr(S.char, P.x, P.y - (P.moving ? Math.abs(Math.sin(P.anim)) * 2 : 0), P.flip * (1 - b * 0.5), 1 + b, P.moving ? P.fx * 0.06 : 0, false, blink ? 0.4 : undefined);
    if (P.hp < P.maxHp) { setWorld(); ctx.fillStyle = '#1b1030'; ctx.fillRect(P.x - 17, P.y + 20, 34, 5); ctx.fillStyle = P.hp / P.maxHp < 0.3 ? '#ff4a5a' : '#5ef08a'; ctx.fillRect(P.x - 16, P.y + 21, 32 * Math.max(0, P.hp / P.maxHp), 3); }
  }

  // projectiles
  for (const p of PR) {
    if (p.ground) continue;
    switch (p.kind) {
      case 'boom': case 'bullet': case 'homing': case 'bounce': case 'orbit': case 'cart':
        if (inView(p.x, p.y)) dspr(p.spr, p.x, p.y, p.sc || 1, p.sc || 1, p.rot);
        if (p.evo && p.kind === 'boom' && Math.random() < 0.5) fx(p.x, p.y, 0, 0, 0.2, '#ffd23f', 3);
        break;
      case 'lob':
        setWorld(); ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 6, 2.5, 0, 0, TAU); ctx.fill();
        dspr('cup', p.x, p.y - (p.z || 0), 1, 1, p.rot); break;
      case 'fall': {
        const f = Math.min(1, p.t / p.delay);
        setWorld(); ctx.fillStyle = `rgba(255,210,63,${0.15 + 0.25 * f})`; ctx.beginPath(); ctx.ellipse(p.x, p.y, p.r * f, p.r * f * 0.6, 0, 0, TAU); ctx.fill();
        dspr('mask', p.x, p.y - 220 * (1 - f), p.sc, p.sc, Math.sin(p.t * 20) * 0.3); break;
      }
      case 'ring': {
        const rad = p.R * Math.min(1, p.t / 0.4);
        setWorld(); ctx.strokeStyle = p.evo ? '#ff5a6a' : '#ffd23f'; ctx.globalAlpha = Math.max(0, 1 - p.t / p.life); ctx.lineWidth = 7;
        ctx.beginPath(); ctx.arc(p.x, p.y, rad, 0, TAU); ctx.stroke(); ctx.lineWidth = 2; ctx.strokeStyle = '#ffffff'; ctx.stroke(); ctx.globalAlpha = 1; break;
      }
      case 'swipe': {
        if (p.t < p.delay) break;
        const f = (p.t - p.delay) / p.life; setWorld();
        ctx.save(); ctx.translate(p.x, p.y); if (p.dy) ctx.rotate(p.dy * Math.PI / 2); else if (p.dx < 0) ctx.scale(-1, 1);
        ctx.globalAlpha = 1 - f; ctx.strokeStyle = p.evo ? '#ff8a1f' : '#ffffff'; ctx.lineWidth = 4; ctx.lineCap = 'round';
        const w = p.dy ? p.h : p.w, h = p.dy ? p.w : p.h;
        for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.ellipse(-w * 0.1, k * h * 0.22, w * 0.45, h * 0.35, 0, -1.2 + f * 0.6, 0.9 + f * 0.6); ctx.stroke(); }
        ctx.restore(); ctx.globalAlpha = 1; break;
      }
    }
  }

  // enemy bullets
  for (const b of EB) {
    if (!inView(b.x, b.y, 10)) continue;
    if (b.spr === 'spark') {
      setWorld(); ctx.fillStyle = `rgba(255,230,80,${0.35 + 0.25 * Math.sin(b.t * 30)})`; ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 3, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 0.5, 0, TAU); ctx.fill();
    } else dspr(b.spr, b.x, b.y, 1.2, 1.2, b.rot);
  }

  // particles
  setWorld();
  for (const f of FX) {
    const a = Math.max(0, f.life / f.max);
    ctx.globalAlpha = a;
    if (f.kind === 'ring') { ctx.strokeStyle = f.color; ctx.lineWidth = 4 * a + 1; ctx.beginPath(); ctx.arc(f.x, f.y, f.size * (0.3 + 0.7 * (1 - a)), 0, TAU); ctx.stroke(); }
    else if (f.kind === 'foam') { ctx.fillStyle = f.color; ctx.beginPath(); ctx.arc(f.x, f.y, f.size * (0.6 + 0.6 * (1 - a)), 0, TAU); ctx.fill(); }
    else { ctx.fillStyle = f.color; const s = f.size * (0.4 + 0.6 * a); ctx.fillRect(f.x - s / 2, f.y - s / 2, s, s); }
  }
  ctx.globalAlpha = 1;
  // damage numbers
  ctx.font = 'bold 12px system-ui, sans-serif'; ctx.textAlign = 'center';
  for (const n of NUM) { if (n.big) ctx.font = 'bold 17px system-ui, sans-serif'; ctx.globalAlpha = Math.min(1, n.life * 3); ctx.fillStyle = '#1b1030'; ctx.fillText(n.v, n.x + 1.2, n.y + 1.2); ctx.fillStyle = n.color; ctx.fillText(n.v, n.x, n.y); if (n.big) ctx.font = 'bold 12px system-ui, sans-serif'; }
  ctx.globalAlpha = 1;

  // overlays in screen space
  const W = cv.width, H = cv.height, d = view.dpr;
  const psx = view.ox + P.x * view.K, psy = view.oy + P.y * view.K;
  if (zoneDef.hazard === 'oscuridad') {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const r0 = 110 * view.K, r1 = 250 * view.K;
    const gr = ctx.createRadialGradient(psx, psy, r0, psx, psy, r1);
    gr.addColorStop(0, 'rgba(4,3,10,0)'); gr.addColorStop(1, 'rgba(4,3,10,0.94)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
    setWorld(); ctx.fillStyle = '#ff3b3b';
    for (const e of E) { if (e.dead || !inView(e.x, e.y)) continue; const dd = Math.hypot(e.x - P.x, e.y - P.y); if (dd < 160) continue; const s = e.boss ? 3.4 : 1.8, ox = e.boss ? 14 : 5; ctx.globalAlpha = Math.min(1, (dd - 160) / 80); ctx.fillRect(e.x - ox - s / 2, e.y - (e.boss ? 20 : 5), s, s); ctx.fillRect(e.x + ox - s / 2, e.y - (e.boss ? 20 : 5), s, s); }
    ctx.globalAlpha = 1;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (zoneDef.hazard === 'viento') {
    ctx.strokeStyle = 'rgba(190,210,255,0.35)'; ctx.lineWidth = 1.2 * d; ctx.beginPath();
    for (const r of rainDrops) { r.y += dt * 1.6 * r.s; r.x += dt * (S.wind / 400) * r.s; if (r.y > 1) { r.y -= 1; r.x = Math.random(); } if (r.x < 0) r.x += 1; const x = r.x * W, y = r.y * H; ctx.moveTo(x, y); ctx.lineTo(x + S.wind * 0.15 * d, y + 14 * d); }
    ctx.stroke();
  }
  if (zoneDef.hazard === 'alarma') { ctx.fillStyle = `rgba(255,20,50,${0.05 + 0.05 * Math.sin(S.time * 4)})`; ctx.fillRect(0, 0, W, H); }
  if (S.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${Math.min(0.7, S.flash * 0.6)})`; ctx.fillRect(0, 0, W, H); }
  const low = P.hp / P.maxHp < 0.3 ? 0.25 + 0.15 * Math.sin(S.time * 6) : 0, hv = Math.max(low, S.hurtFlash * 0.45);
  if (hv > 0.01) {
    const gr = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    gr.addColorStop(0, 'rgba(255,30,50,0)'); gr.addColorStop(1, `rgba(255,30,50,${hv})`); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  }
  // off-screen pointers
  if (S.door) edgeArrow(S.door.x, S.door.y, '#5ef08a', 'SALIDA');
  for (const c of S.chests) if (!c.dead) edgeArrow(c.x, c.y, '#ffd23f');
  if (boss) edgeArrow(boss.x, boss.y, '#ff4a5a');
}

// ---------- title scene and comic art
const STARS = Array.from({ length: 90 }, () => [Math.random(), Math.random() * 0.75, Math.random() * 1.4 + 0.4, Math.random() * 6]);
function drawPlane(g, x, y, s, t, lights = true) {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.lineJoin = 'round';
  g.fillStyle = '#2a3160'; g.beginPath(); g.moveTo(-20, 4); g.lineTo(30, 4); g.lineTo(-30, 38); g.lineTo(-48, 38); g.closePath(); g.fill();
  g.fillStyle = '#dfe6f5'; g.strokeStyle = '#1b1030'; g.lineWidth = 2.5;
  g.beginPath(); g.moveTo(-110, -6); g.lineTo(-128, -44); g.lineTo(-108, -44); g.lineTo(-80, -10); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#e8263c'; g.beginPath(); g.moveTo(-117, -26); g.lineTo(-124, -40); g.lineTo(-110, -40); g.lineTo(-99, -26); g.closePath(); g.fill();
  g.fillStyle = '#dfe6f5'; g.beginPath(); g.moveTo(-120, -10); g.quadraticCurveTo(-130, 6, -110, 12); g.lineTo(90, 12); g.quadraticCurveTo(124, 8, 124, -2); g.quadraticCurveTo(118, -16, 88, -16); g.lineTo(-100, -16); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#2f80ff'; g.fillRect(-112, 4, 214, 3);
  for (let i = 0; i < 16; i++) { g.fillStyle = (i * 7 + 3) % 5 === 0 ? '#1b2050' : '#ffd86a'; g.beginPath(); g.ellipse(-82 + i * 11, -6, 2.6, 3.4, 0, 0, TAU); g.fill(); }
  g.fillStyle = '#1b2050'; g.beginPath(); g.moveTo(104, -12); g.lineTo(116, -12); g.lineTo(120, -5); g.lineTo(104, -6); g.closePath(); g.fill();
  g.fillStyle = '#3a4678'; g.beginPath(); g.moveTo(-10, 2); g.lineTo(40, 2); g.lineTo(-24, 44); g.lineTo(-44, 44); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#c9d3e6'; g.beginPath(); g.roundRect(-6, 16, 34, 13, 6); g.fill(); g.stroke(); g.fillStyle = '#1b1030'; g.beginPath(); g.ellipse(28, 22.5, 2.6, 5.5, 0, 0, TAU); g.fill();
  if (lights) {
    if (Math.sin(t * 6) > 0.6) { g.fillStyle = '#ff3b3b'; g.beginPath(); g.arc(-124, -44, 3.5, 0, TAU); g.fill(); }
    if (Math.sin(t * 6 + 2) > 0.6) { g.fillStyle = '#5ef08a'; g.beginPath(); g.arc(-40, 44, 3.5, 0, TAU); g.fill(); }
  }
  g.restore();
}
function drawSky(g, w, h, t, top = '#05071a', bot = '#1b2a6b', moon = true) {
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, top); gr.addColorStop(1, bot); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  for (const [sx, sy, sr, ph] of STARS) { g.globalAlpha = 0.5 + 0.5 * Math.sin(t * 2 + ph); g.fillStyle = '#ffffff'; g.fillRect(sx * w, sy * h, sr, sr); }
  g.globalAlpha = 1;
  if (moon) { g.fillStyle = '#fff4c8'; g.beginPath(); g.arc(w * 0.8, h * 0.2, Math.min(w, h) * 0.07, 0, TAU); g.fill(); g.fillStyle = top; g.beginPath(); g.arc(w * 0.8 + Math.min(w, h) * 0.03, h * 0.2 - Math.min(w, h) * 0.02, Math.min(w, h) * 0.06, 0, TAU); g.fill(); }
}
function drawClouds(g, w, h, t, y0, alpha, speed) {
  g.fillStyle = `rgba(150,170,230,${alpha})`;
  for (let i = 0; i < 7; i++) { const x = ((i * 0.23 * w + t * speed) % (w + 300)) - 150, y = y0 + Math.sin(i * 2.1) * 30; g.beginPath(); g.ellipse(x, y, 110, 26, 0, 0, TAU); g.ellipse(x + 60, y - 14, 60, 24, 0, 0, TAU); g.ellipse(x - 50, y - 8, 50, 18, 0, 0, TAU); g.fill(); }
}
function renderTitle(t) {
  const W = cv.width, H = cv.height, d = view.dpr;
  ctx.setTransform(d, 0, 0, d, 0, 0);
  const w = view.w, h = view.h;
  drawSky(ctx, w, h, t);
  drawClouds(ctx, w, h, t, h * 0.62, 0.12, 12);
  const land = w > h * 1.3;
  const s = land ? Math.min(w / 700, h / 300) * 0.8 : Math.min(w / 360, h / 520) * 0.95;
  const px = (land ? w * 0.26 : w * 0.5) + Math.sin(t * 0.4) * 12, py = (land ? h * 0.66 : h * 0.47) + Math.sin(t * 0.9) * 8;
  drawPlane(ctx, px, py, s, t);
  // a gremlin riding the wing
  const gs = Art.S.comun;
  if (gs) { ctx.save(); ctx.translate(px - 18 * s, py + 2 * s + Math.sin(t * 5) * 2); ctx.scale(0.75 * s, 0.75 * s); ctx.drawImage(gs.c, -gs.w / 2, -gs.h * gs.ay, gs.w, gs.h); ctx.restore(); }
  drawClouds(ctx, w, h, t, h * 0.82, 0.2, 30);
}

// comic panels: kind 'intro' | 'ending', index 0-3
function drawPanel(g, kind, i, w, h, t) {
  const S2 = (id, x, y, sc, flip = 1) => { const s = Art.S[id]; if (!s) return; g.save(); g.translate(x, y); g.scale(sc * flip, sc); g.drawImage(s.c, -s.w / 2, -s.h * s.ay, s.w, s.h); g.restore(); };
  const k = Math.min(w / 320, h / 200);
  if (kind === 'intro') {
    if (i === 0) { drawSky(g, w, h, t); drawClouds(g, w, h, t, h * 0.8, 0.2, 20); drawPlane(g, w / 2, h * 0.5, k * 0.9, t); }
    else if (i === 1) {
      g.fillStyle = '#2a2018'; g.fillRect(0, 0, w, h); g.fillStyle = '#5a4030'; g.fillRect(0, h * 0.7, w, h * 0.3);
      g.fillStyle = '#8a6a40'; g.fillRect(w * 0.12, h * 0.38, w * 0.3, h * 0.34); g.strokeStyle = '#1b1030'; g.lineWidth = 3; g.strokeRect(w * 0.12, h * 0.38, w * 0.3, h * 0.34);
      g.fillStyle = '#1b1030'; g.font = `bold ${12 * k}px system-ui`; g.fillText('FRÁGIL', w * 0.17, h * 0.58);
      S2('comun', w * 0.52, h * 0.55, 1.6 * k); S2('veloz', w * 0.7, h * 0.5, 1.4 * k, -1); S2('murcielago', w * 0.82, h * 0.3, 1.3 * k); S2('mini', w * 0.36, h * 0.34, 1.4 * k);
    } else if (i === 2) {
      g.fillStyle = '#3a4058'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#5a6080'; g.beginPath(); g.ellipse(w * 0.2, h * 0.5, w * 0.25, h * 0.45, 0, 0, TAU); g.fill();
      g.strokeStyle = '#8a90a8'; g.lineWidth = 6; for (let a = 0; a < 6; a++) { g.beginPath(); g.moveTo(w * 0.2, h * 0.5); g.lineTo(w * 0.2 + Math.cos(a + t) * w * 0.2, h * 0.5 + Math.sin(a + t) * h * 0.38); g.stroke(); }
      S2('pip', w * 0.62, h * 0.72, 2.6 * k);
    } else {
      g.fillStyle = '#1b1426'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#3a3448'; g.fillRect(w * 0.3, h * 0.1, w * 0.4, h * 0.9); g.fillStyle = '#18b85a'; g.fillRect(w * 0.38, h * 0.14, w * 0.24, h * 0.1);
      g.fillStyle = 'rgba(0,0,0,0.65)'; g.fillRect(w * 0.3, h * 0.1, w * 0.4, h * 0.9);
      S2('rey', w * 0.5, h * 0.8, 1.1 * k); g.fillStyle = 'rgba(10,6,20,0.55)'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ff3b3b'; g.fillRect(w * 0.47, h * 0.52, 4 * k, 4 * k); g.fillRect(w * 0.52, h * 0.52, 4 * k, 4 * k);
    }
  } else {
    if (i === 0) { g.fillStyle = '#262033'; g.fillRect(0, 0, w, h); S2('rey', w * 0.33, h * 0.85, 1.0 * k); S2('pip', w * 0.72, h * 0.85, 2.2 * k, -1); }
    else if (i === 1) {
      drawSky(g, w, h, t, '#2a3a8a', '#ffb070', false);
      g.fillStyle = '#ffe08a'; g.beginPath(); g.arc(w * 0.5, h * 0.95, h * 0.28, Math.PI, 0); g.fill();
      g.fillStyle = '#1b1426'; g.fillRect(0, 0, w, h * 0.08); g.fillRect(0, h * 0.92, w, h * 0.08); g.fillRect(0, 0, w * 0.06, h); g.fillRect(w * 0.94, 0, w * 0.06, h);
      S2('rey', w * 0.5, h * 1.02, 0.8 * k);
    } else if (i === 2) { g.fillStyle = '#3a4058'; g.fillRect(0, 0, w, h); S2('comun', w * 0.25, h * 0.7, 1.5 * k); S2('mini', w * 0.45, h * 0.75, 1.6 * k); S2('tirador', w * 0.65, h * 0.7, 1.5 * k, -1); S2('pip', w * 0.84, h * 0.78, 1.8 * k, -1); }
    else { drawSky(g, w, h, t, '#5a8ae8', '#ffd0a0', false); g.fillStyle = '#4a5a3a'; g.fillRect(0, h * 0.82, w, h * 0.18); g.fillStyle = '#3a3a40'; g.fillRect(0, h * 0.86, w, h * 0.06); drawPlane(g, w * 0.5, h * 0.66, k * 0.8, t, false); }
  }
}
