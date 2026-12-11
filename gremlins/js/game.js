'use strict';
// Core simulation and rendering. UI, menus, input and the main loop are in ui.js.

const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = a => a[(Math.random() * a.length) | 0];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const TX = window.TEXTS;

let S = null;            // current run
let P = null;            // player of the current run
const E = [], PR = [], EB = [], GEMS = [], ITEMS = [], BRK = [], FX = [], NUM = [], HZ = [];
let eid = 1;

// ---------- spatial grid for enemies
const CELL = 64, GN = Math.ceil(ARENA / CELL);
const gHead = new Int32Array(GN * GN);
let gNext = new Int32Array(2048);
function gridBuild() {
  gHead.fill(-1);
  if (E.length > gNext.length) gNext = new Int32Array(E.length * 2);
  for (let i = 0; i < E.length; i++) {
    const e = E[i]; if (e.dead) continue;
    const c = clamp((e.y / CELL) | 0, 0, GN - 1) * GN + clamp((e.x / CELL) | 0, 0, GN - 1);
    gNext[i] = gHead[c]; gHead[c] = i;
  }
}
function forNear(x, y, r, fn) {
  const x0 = clamp(((x - r) / CELL) | 0, 0, GN - 1), x1 = clamp(((x + r) / CELL) | 0, 0, GN - 1);
  const y0 = clamp(((y - r) / CELL) | 0, 0, GN - 1), y1 = clamp(((y + r) / CELL) | 0, 0, GN - 1);
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
    for (let i = gHead[cy * GN + cx]; i !== -1; i = gNext[i]) {
      const e = E[i]; if (!e.dead && fn(e) === true) return;
    }
  }
}

// ---------- view / camera
const view = { w: 400, h: 800, dpr: 2, scale: 1, ww: 400, wh: 800, K: 2, ox: 0, oy: 0 };
const cam = { x: ARENA / 2, y: ARENA / 2, shake: 0, sx: 0, sy: 0 };
function inView(x, y, m = 40) { return Math.abs(x - cam.x) < view.ww / 2 + m && Math.abs(y - cam.y) < view.wh / 2 + m; }

// ---------- run setup
function newRun(char, turb, endless) {
  S = {
    char, turb, endless, zi: 0, loop: 0, zt: 0, time: 0, phase: 'waves',
    weapons: [], passives: {}, pOrder: [], xp: 0, lvl: 1, next: xpNeed(1), pending: 0,
    kills: 0, millas: 0, coins: 0, chests: [], boss: null, door: null, spawnAcc: 0, events: {},
    rerolls: 0, skips: 0, revives: 0, bossHit: false, cleared: 0, evolved: 0, hazT: 0, push: { x: 0, y: 0 }, turbEv: null, flash: 0, hurtFlash: 0, wind: 0,
    hpMul: 1 + turb * 0.15, spdMul: 1 + turb * 0.03, spawnMul: 1 + turb * 0.08, dmgTurb: 1 + turb * 0.06,
  };
  P = S.p = { x: ARENA / 2, y: ARENA / 2, r: 12, hp: 100, maxHp: 100, inv: 0, fx: 1, fy: 0, flip: 1, anim: 0, moving: false };
  addWeapon(CHARS[char].weapon);
  recalc(true);
  S.rerolls = S.st.rerolls; S.skips = S.st.skips; S.revives = S.st.revive;
}

function recalc(heal) {
  const st = { maxHp: 1, speed: 1, might: 1, area: 1, cd: 1, amount: 0, dur: 1, magnet: 1, growth: 1, regen: 0, armor: 0, greed: 1, revive: 0, rerolls: 0, skips: 0 };
  const add = (k, v) => { st[k] = (st[k] || 0) + v; };
  const cm = CHARS[S.char].mods; for (const k in cm) add(k, cm[k]);
  for (const it of SHOP) { const l = (Save.d.shop[it.id] || 0); if (l) add(it.st, it.per * l); }
  for (const id in S.passives) add(PASSIVES[id].st, PASSIVES[id].per * S.passives[id]);
  st.cd = Math.max(0.4, st.cd);
  S.st = st;
  const old = P.maxHp; P.maxHp = Math.round(100 * st.maxHp);
  if (heal) P.hp = P.maxHp; else if (P.maxHp > old) P.hp += P.maxHp - old;
  P.speed = 112 * st.speed; P.magnet = 58 * st.magnet;
  for (const w of S.weapons) w.s = weaponStats(w);
}

function weaponStats(w) {
  const d = WEAPONS[w.id], s = Object.assign({}, d.base), st = S.st;
  for (let i = 0; i < w.lvl - 1; i++) for (const k in d.up[i]) s[k] = (s[k] || 0) + d.up[i][k];
  if (w.evo) for (const k in d.evoB) s[k] = (s[k] || 0) + d.evoB[k];
  s.dmg *= st.might; s.cd = Math.max(0.15, s.cd * st.cd); s.amount = (s.amount || 1) + st.amount; s.area *= st.area; s.dur *= st.dur;
  return s;
}
function addWeapon(id) { const w = { id, lvl: 1, evo: false, t: 0.3, s: null }; S.weapons.push(w); if (S.st) w.s = weaponStats(w); return w; }
function weaponOf(id) { return S.weapons.find(w => w.id === id); }

// ---------- zones
let floorPat = null, zoneDef = null;
function startZone(zi) {
  S.zi = zi; S.zt = 0; S.phase = 'waves'; S.boss = null; S.door = null; S.events = {}; S.hazT = 0; S.push.x = S.push.y = 0; S.turbEv = null; S.wind = 0;
  zoneDef = ZONES[zi];
  E.length = PR.length = EB.length = GEMS.length = ITEMS.length = BRK.length = FX.length = NUM.length = HZ.length = 0;
  P.x = ARENA / 2; P.y = ARENA / 2; cam.x = P.x; cam.y = P.y;
  floorPat = null;
  const L = S.loop;
  S.hpZone = (1 + 0.5 * zi + L * 1.6) * S.hpMul;
  S.dmgMult = (1 + 0.22 * zi + L * 0.5) * S.dmgTurb;
  S.xpZone = 1 + 0.35 * zi + L * 0.5;
  for (let i = 0; i < 3; i++) spawnBreakable();
}

function spawnBreakable() {
  for (let k = 0; k < 10; k++) {
    const a = rand(0, TAU), d = rand(220, 520);
    const x = P.x + Math.cos(a) * d, y = P.y + Math.sin(a) * d;
    if (x > 60 && y > 60 && x < ARENA - 60 && y < ARENA - 60) { BRK.push({ x, y, hp: 1, wob: 0 }); return; }
  }
}

// ---------- spawning
function spawnPos(margin = 50) {
  const hw = view.ww / 2 + margin, hh = view.wh / 2 + margin;
  for (let k = 0; k < 12; k++) {
    const per = 2 * (hw + hh), r = Math.random() * per * 2;
    let x, y;
    if (r < 2 * hw) { x = cam.x - hw + r; y = cam.y - hh; }
    else if (r < 2 * hw + 2 * hh) { x = cam.x + hw; y = cam.y - hh + (r - 2 * hw); }
    else if (r < 4 * hw + 2 * hh) { x = cam.x - hw + (r - 2 * hw - 2 * hh); y = cam.y + hh; }
    else { x = cam.x - hw; y = cam.y - hh + (r - 4 * hw - 2 * hh); }
    if (x > 20 && y > 20 && x < ARENA - 20 && y < ARENA - 20) return [x, y];
  }
  const a = rand(0, TAU); return [clamp(P.x + Math.cos(a) * 400, 30, ARENA - 30), clamp(P.y + Math.sin(a) * 400, 30, ARENA - 30)];
}

function spawnEnemy(type, x, y, opt) {
  const d = ENEMIES[type], f = S.zt / ZONE_TIME;
  const elite = opt && opt.elite;
  const hp = d.hp * S.hpZone * (1 + 0.35 * f) * (elite ? 14 : 1);
  const e = {
    id: eid++, type, x, y, r: d.r * (elite ? 1.6 : 1), hp, maxHp: hp, spd: d.spd * S.spdMul * (1 + 0.03 * S.zi) * (elite ? 0.85 : 1) * rand(0.92, 1.08),
    dmg: d.dmg * (elite ? 1.5 : 1), xp: d.xp * (elite ? 10 : 1), kbr: elite ? 0.8 : d.kbr, ai: d.ai, elite: !!elite, boss: false,
    kx: 0, ky: 0, flash: 0, stun: 0, slowT: 0, slowF: 1, t: rand(0, 3), anim: rand(0, 6), dead: false, vx: 0, vy: 0, stolen: 0,
  };
  if (opt) Object.assign(e, opt.set || {});
  E.push(e); return e;
}

function spawnBoss() {
  const id = zoneDef.boss, d = BOSSES[id];
  const [x, y] = [clamp(P.x, 200, ARENA - 200), clamp(P.y - 320, 120, ARENA - 120)];
  const hp = d.hp * (1 + S.loop * 1.8) * S.hpMul;
  const e = { id: eid++, type: id, x, y: y < P.y - 100 ? y : clamp(P.y + 320, 120, ARENA - 120), r: d.r, hp, maxHp: hp, spd: d.spd * S.spdMul, dmg: d.dmg, xp: 0, kbr: 1, ai: d.ai, boss: true, elite: false,
    kx: 0, ky: 0, flash: 0, stun: 0, slowT: 0, slowF: 1, t: 0, anim: 0, dead: false, st: 'walk', st_t: 0, a: 0, sa: 0, air: 0 };
  E.push(e); S.boss = e; S.phase = 'boss'; S.bossHit = false;
  UI.banner(TX.bosses[id].name, TX.bosses[id].taunt, 'boss');
  Sound.play.roar(); Sound.music('boss'); shake(10); haptic('heavy');
}

function spawner(dt) {
  const z = zoneDef, f = Math.min(1, S.zt / ZONE_TIME);
  let target = (22 + 70 * f) * (1 + 0.2 * S.zi + S.loop * 0.4) * S.spawnMul;
  if (S.phase === 'boss') target *= 0.3; else if (S.phase === 'door') target = 0;
  target = Math.min(target, 250);
  let alive = 0; for (const e of E) if (!e.dead && e.ai !== 'swarm' && !e.boss) alive++;
  if (alive < target) {
    S.spawnAcc += dt * (6 + target * 0.12);
    const pool = z.pool.filter(p => S.zt >= p[1]);
    while (S.spawnAcc >= 1 && alive < target) {
      S.spawnAcc -= 1;
      const r = Math.random(); let type = pool[0][0];
      if (r > 0.45) type = pick(pool)[0]; if (r > 0.85 && pool.length > 1) type = pool[pool.length - 1][0];
      const [x, y] = spawnPos(); spawnEnemy(type, x, y); alive++;
    }
  }
  if (S.phase !== 'waves') return;
  const ev = (key, t, fn) => { if (S.zt >= t && !S.events[key]) { S.events[key] = 1; fn(); } };
  ev('sw1', 45, () => swarm(14 + S.zi * 4));
  ev('sw2', 115, () => swarm(20 + S.zi * 5));
  ev('ring', 78, () => ringWave(pool0(), 22 + S.zi * 4));
  ev('thief', 62, () => { const [x, y] = spawnPos(); spawnEnemy('ladron', x, y); UI.banner('', '¡' + TX.enemies.ladron + '!', 'small'); });
  ev('el1', 96, () => { const [x, y] = spawnPos(); spawnEnemy(z.elite, x, y, { elite: true }); });
  ev('el2', 150, () => { const [x, y] = spawnPos(); spawnEnemy(z.elite, x, y, { elite: true }); });
  if (S.zt >= ZONE_TIME) spawnBoss();
}
function pool0() { return zoneDef.pool[0][0]; }
function swarm(n) {
  const side = (Math.random() * 4) | 0, dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]], [dx, dy] = dirs[side];
  const hw = view.ww / 2 + 60, hh = view.wh / 2 + 60;
  const cx = cam.x - dx * hw, cy = cam.y - dy * hh;
  for (let i = 0; i < n; i++) {
    const off = rand(-1, 1);
    const x = clamp(cx + (dy ? off * hw : rand(-40, 0) * dx), 10, ARENA - 10), y = clamp(cy + (dx ? off * hh : rand(-40, 0) * dy), 10, ARENA - 10);
    spawnEnemy('tornillo', x, y, { set: { vx: dx, vy: dy, life: 0 } });
  }
}
function ringWave(type, n) {
  const R = Math.max(view.ww, view.wh) * 0.55;
  for (let i = 0; i < n; i++) { const a = i / n * TAU; spawnEnemy(type, clamp(P.x + Math.cos(a) * R, 20, ARENA - 20), clamp(P.y + Math.sin(a) * R, 20, ARENA - 20)); }
}

// ---------- projectiles
function proj(o) { o.dead = false; o.t = 0; o.rot = o.rot || 0; if (o.pierce === undefined) o.pierce = Infinity; PR.push(o); return o; }
function faceAng() { return Math.atan2(P.fy, P.fx); }
function nearest(x, y, maxD) {
  let best = null, bd = maxD * maxD;
  for (const e of E) { if (e.dead || e.air) continue; const dx = e.x - x, dy = e.y - y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = e; } }
  return best;
}
function randomInView() {
  let n = 0; for (let k = 0; k < 14 && E.length; k++) { const e = E[(Math.random() * E.length) | 0]; if (!e.dead && !e.air && inView(e.x, e.y, -10)) return e; n++; }
  return null;
}

const FIRE = {
  llave(w, s) {
    const t = nearest(P.x, P.y, 420), base = t ? Math.atan2(t.y - P.y, t.x - P.x) : faceAng();
    for (let i = 0; i < s.amount; i++) {
      const a = base + (i - (s.amount - 1) / 2) * 0.42 + (i ? rand(-0.1, 0.1) : 0);
      proj({ kind: 'boom', spr: 'wrench', x: P.x, y: P.y, dx: Math.cos(a), dy: Math.sin(a), sp: s.speed, r: 11 * s.area, sc: s.area * (w.evo ? 1.35 : 1), dmg: s.dmg, kb: s.kb, out: 0.55, rehit: 0.45, hm: new Map(), spin: 16, evo: w.evo });
    }
    Sound.play.throwIt();
  },
  cacahuates(w, s) {
    const t = nearest(P.x, P.y, 320), base = t ? Math.atan2(t.y - P.y, t.x - P.x) : faceAng();
    const n = s.amount;
    for (let i = 0; i < n; i++) {
      const a = w.evo ? base + i / n * TAU : base + (n > 1 ? (i / (n - 1) - 0.5) * Math.min(1.3, 0.16 * n) : 0) + rand(-0.05, 0.05);
      const sp = s.speed * rand(0.9, 1.1);
      proj({ kind: 'bullet', spr: w.evo ? 'pretzel' : 'peanut', x: P.x, y: P.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 5 * s.area + 1, sc: s.area, dmg: s.dmg, kb: s.kb, life: s.dur, pierce: s.pierce || 0, once: new Set(), spin: 12 });
    }
    Sound.play.shoot();
  },
  carrito(w, s) {
    const t = nearest(P.x, P.y, 360), base = t ? Math.atan2(t.y - P.y, t.x - P.x) : faceAng();
    for (let i = 0; i < s.amount; i++) {
      const a = base + (i - (s.amount - 1) / 2) * 0.55;
      const o = { kind: 'cart', spr: 'cart', x: P.x - Math.cos(a) * 16, y: P.y - Math.sin(a) * 16, vx: Math.cos(a) * s.speed, vy: Math.sin(a) * s.speed, r: 17 * s.area, sc: s.area * 1.1, dmg: s.dmg, kb: s.kb, life: s.dur, bounce: w.evo };
      if (w.evo) { o.rehit = 0.5; o.hm = new Map(); } else o.once = new Set();
      proj(o);
    }
    Sound.play.throwIt();
  },
  cafe(w, s) {
    for (let i = 0; i < s.amount; i++) {
      const t = randomInView();
      const tx = t ? t.x + rand(-10, 10) : P.x + rand(-140, 140), ty = t ? t.y + rand(-10, 10) : P.y + rand(-140, 140);
      proj({ kind: 'lob', spr: 'cup', x: P.x, y: P.y, sx: P.x, sy: P.y, tx, ty, T: 0.55, sc: 1, dmg: s.dmg, r: 34 * s.area, life: s.dur, evo: w.evo, noHit: true });
    }
    Sound.play.throwIt();
  },
  cinta(w, s) {
    for (let i = 0; i < s.amount; i++) {
      const a = rand(0, TAU), d = i === 0 ? rand(0, 30) : rand(50, 130);
      proj({ kind: 'zone', zt: 'tape', ground: true, x: clamp(P.x + Math.cos(a) * d, 20, ARENA - 20), y: clamp(P.y + Math.sin(a) * d, 20, ARENA - 20), r: 26 * s.area, dmg: s.dmg, kb: 0, life: s.dur, rehit: 0.5, hm: new Map(), slow: 0.45, pull: w.evo ? 90 : 0, rot: rand(0, TAU) });
    }
  },
  extintor(w, s) {
    const t = nearest(P.x, P.y, 140 * s.area);
    proj({ kind: 'cone', x: P.x, y: P.y, a: t ? Math.atan2(t.y - P.y, t.x - P.x) : faceAng(), r: 95 * s.area, ang: 0.5, dmg: s.dmg, kb: s.kb, life: s.dur, rehit: 0.22, hm: new Map(), stun: w.evo ? 0.6 : 0, noBreak: false });
    Sound.play.foam();
  },
  helice(w, s) {
    const cur = PR.filter(q => q.wid === 'helice' && !q.dead);
    if (w.evo) {
      if (cur.length === s.amount && cur[0].life > 1e6 && cur[0].dmg === s.dmg && cur[0].rad === 64 * s.area) return;
      for (const q of cur) q.dead = true;
    }
    const life = w.evo ? 1e9 : s.dur, a0 = cur.length ? cur[0].a : 0;
    for (let i = 0; i < s.amount; i++) proj({ kind: 'orbit', wid: 'helice', spr: 'blade', a: a0 + i / s.amount * TAU, rad: 64 * s.area, sp: s.speed, x: P.x, y: P.y, r: 13 * s.area, sc: s.area, dmg: s.dmg, kb: s.kb, life, rehit: 0.4, hm: new Map(), spin: 14 });
    w.t += w.evo ? 0 : s.dur;
  },
  cinturon(w, s) {
    proj({ kind: 'ring', x: P.x, y: P.y, R: 105 * s.area, life: 0.45, dmg: s.dmg, kb: s.kb, once: new Set(), heal: w.evo ? 8 : 0, evo: w.evo });
    Sound.play.ding();
  },
  mascarilla(w, s) {
    for (let i = 0; i < s.amount; i++) {
      const t = randomInView();
      const x = t ? t.x : P.x + rand(-160, 160), y = t ? t.y : P.y + rand(-160, 160);
      proj({ kind: 'fall', spr: 'mask', x, y, delay: 0.45 + i * 0.06, r: 32 * s.area, sc: 1 + (s.area - 1) * 0.6, dmg: s.dmg, kb: s.kb, stun: w.evo ? 0.5 : 0, noHit: true });
    }
  },
  avion(w, s) {
    for (let i = 0; i < s.amount; i++) {
      const a = faceAng() + rand(-0.7, 0.7) + (i - (s.amount - 1) / 2) * 0.4;
      proj({ kind: 'homing', spr: 'plane', x: P.x, y: P.y, a, sp: s.speed * rand(0.9, 1.1), turn: 10, life: s.dur, r: 10 * s.area + 1, sc: s.area * (w.evo ? 1.2 : 1), dmg: s.dmg, kb: s.kb, pierce: s.pierce || 0, once: new Set(), tgt: null });
    }
  },
  almohada(w, s) {
    for (let i = 0; i < s.amount; i++) {
      const t = nearest(P.x, P.y, 400), a = (t ? Math.atan2(t.y - P.y, t.x - P.x) : rand(0, TAU)) + i * 1.3;
      proj({ kind: 'bounce', spr: 'pillow', x: P.x, y: P.y, vx: Math.cos(a) * s.speed, vy: Math.sin(a) * s.speed, r: 13 * s.area, sc: s.area, dmg: s.dmg, kb: s.kb, life: s.dur, rehit: 0.3, hm: new Map(), spin: 5 });
    }
    Sound.play.throwIt();
  },
  garras(w, s) {
    const dirs = w.evo ? [[P.flip, 0], [-P.flip, 0], [0, -1], [0, 1]] : [[P.flip, 0], [-P.flip, 0], [P.flip, 0], [-P.flip, 0]];
    for (let i = 0; i < Math.min(s.amount, 4); i++) {
      const [dx, dy] = dirs[i];
      proj({ kind: 'swipe', x: P.x + dx * 34 * s.area, y: P.y + dy * 30 * s.area - 4, dx, dy, w: 72 * s.area, h: 38 * s.area, life: 0.2, delay: i * 0.08, dmg: s.dmg, kb: s.kb, once: new Set(), evo: w.evo });
    }
    Sound.play.throwIt();
  },
};

function updateWeapons(dt) {
  for (const w of S.weapons) {
    w.t -= dt;
    if (w.t <= 0) { w.t += w.s.cd; if (w.t < 0) w.t = w.s.cd; FIRE[w.id](w, w.s); }
  }
}

function tryHit(p, e) {
  if (p.once) { if (p.once.has(e.id)) return false; p.once.add(e.id); }
  else if (p.hm) { const nt = p.hm.get(e.id); if (nt !== undefined && nt > S.time) return false; p.hm.set(e.id, S.time + p.rehit); }
  const ox = p.kox !== undefined ? p.kox : p.x, oy = p.koy !== undefined ? p.koy : p.y;
  hurtEnemy(e, p.dmg, e.x - ox, e.y - oy, p.kb);
  if (p.stun && !e.boss) e.stun = Math.max(e.stun, p.stun);
  if (p.heal && (p.healed || 0) < p.heal) { p.healed = (p.healed || 0) + 1; P.hp = Math.min(P.maxHp, P.hp + 0.5); }
  if (p.pierce !== Infinity) { p.pierce--; if (p.pierce < 0) { p.dead = true; return true; } }
  return false;
}

function hitCircle(p, x, y, r) {
  forNear(x, y, r + 44, e => {
    const dx = e.x - x, dy = e.y - y, rr = r + e.r;
    if (dx * dx + dy * dy < rr * rr && !e.air) return tryHit(p, e);
  });
}
function hitBreakables(x, y, r) {
  for (const b of BRK) { if (b.hp <= 0) continue; const dx = b.x - x, dy = b.y - y; if (dx * dx + dy * dy < (r + 13) * (r + 13)) breakIt(b); }
}

function updateProjectiles(dt) {
  const hw = view.ww / 2, hh = view.wh / 2;
  for (const p of PR) {
    if (p.dead) continue;
    p.t += dt;
    if (p.spin) p.rot += p.spin * dt;
    switch (p.kind) {
      case 'boom': {
        if (p.t < p.out) { const f = 1 - (p.t / p.out) * 0.85; p.x += p.dx * p.sp * f * dt; p.y += p.dy * p.sp * f * dt; }
        else {
          const dx = P.x - p.x, dy = P.y - p.y, d = Math.hypot(dx, dy) || 1, sp = p.sp * Math.min(1.6, (p.t - p.out) * 3 + 0.3);
          p.x += dx / d * sp * dt; p.y += dy / d * sp * dt;
          if (d < 16 || p.t > 4) p.dead = true;
        }
        hitCircle(p, p.x, p.y, p.r); hitBreakables(p.x, p.y, p.r);
        break;
      }
      case 'bullet': case 'cart':
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.kind === 'cart') {
          p.rot = Math.atan2(p.vy, p.vx);
          if (p.bounce) {
            if ((p.x < cam.x - hw && p.vx < 0) || (p.x > cam.x + hw && p.vx > 0)) p.vx *= -1;
            if ((p.y < cam.y - hh && p.vy < 0) || (p.y > cam.y + hh && p.vy > 0)) p.vy *= -1;
          }
          if (Math.random() < 0.3) fx(p.x - p.vx * 0.05, p.y - p.vy * 0.05, rand(-20, 20), rand(-20, 20), 0.3, '#ffffff', 2.5);
        }
        if (p.t > p.life) p.dead = true;
        hitCircle(p, p.x, p.y, p.r); hitBreakables(p.x, p.y, p.r);
        break;
      case 'homing': {
        if (!p.tgt || p.tgt.dead || p.t % 0.5 < dt) p.tgt = nearest(p.x, p.y, 380);
        if (p.tgt) { const ta = Math.atan2(p.tgt.y - p.y, p.tgt.x - p.x); let da = ta - p.a; da = Math.atan2(Math.sin(da), Math.cos(da)); p.a += clamp(da, -p.turn * dt, p.turn * dt); }
        p.x += Math.cos(p.a) * p.sp * dt; p.y += Math.sin(p.a) * p.sp * dt; p.rot = p.a;
        if (p.t > p.life) p.dead = true;
        hitCircle(p, p.x, p.y, p.r); hitBreakables(p.x, p.y, p.r);
        break;
      }
      case 'bounce':
        p.x += p.vx * dt; p.y += p.vy * dt;
        if ((p.x < cam.x - hw + p.r && p.vx < 0) || (p.x > cam.x + hw - p.r && p.vx > 0)) p.vx *= -1;
        if ((p.y < cam.y - hh + p.r && p.vy < 0) || (p.y > cam.y + hh - p.r && p.vy > 0)) p.vy *= -1;
        if (p.t > p.life) p.dead = true;
        hitCircle(p, p.x, p.y, p.r); hitBreakables(p.x, p.y, p.r);
        break;
      case 'orbit':
        p.a += p.sp * dt; p.x = P.x + Math.cos(p.a) * p.rad; p.y = P.y + Math.sin(p.a) * p.rad; p.kox = P.x; p.koy = P.y;
        if (p.t > p.life) p.dead = true;
        hitCircle(p, p.x, p.y, p.r); hitBreakables(p.x, p.y, p.r);
        break;
      case 'lob': {
        const f = Math.min(1, p.t / p.T);
        p.x = p.sx + (p.tx - p.sx) * f; p.y = p.sy + (p.ty - p.sy) * f; p.z = Math.sin(f * Math.PI) * 70; p.rot += dt * 10;
        if (f >= 1) {
          p.dead = true;
          proj({ kind: 'zone', zt: p.evo ? 'lava' : 'coffee', ground: true, x: p.tx, y: p.ty, r: p.r, dmg: p.dmg, kb: 0, life: p.life, rehit: 0.35, hm: new Map(), slow: 0.8 });
          for (let i = 0; i < 10; i++) fx(p.tx, p.ty, rand(-90, 90), rand(-90, 90), 0.4, p.evo ? '#ff7a2a' : '#8a5a2a', 3);
        }
        break;
      }
      case 'zone':
        if (p.t > p.life) { p.dead = true; break; }
        forNear(p.x, p.y, p.r + 44, e => {
          const dx = e.x - p.x, dy = e.y - p.y, d2 = dx * dx + dy * dy, rr = p.r + e.r;
          if (d2 < rr * rr && !e.air) {
            if (p.slow && !e.boss) { e.slowT = 0.15; e.slowF = Math.min(e.slowF, p.slow); }
            if (p.pull && !e.boss) { const d = Math.sqrt(d2) || 1; e.x -= dx / d * p.pull * dt; e.y -= dy / d * p.pull * dt; }
            tryHit(p, e);
          }
        });
        break;
      case 'cone': {
        p.x = P.x; p.y = P.y; p.kox = P.x; p.koy = P.y;
        const fa = p.a;
        if (p.t > p.life) { p.dead = true; break; }
        for (let i = 0; i < 3; i++) { const a = fa + rand(-p.ang, p.ang), sp = rand(200, 380); fx(P.x + Math.cos(a) * 12, P.y + Math.sin(a) * 12, Math.cos(a) * sp, Math.sin(a) * sp, p.r / sp, '#ffffff', rand(3, 6), 'foam'); }
        forNear(P.x, P.y, p.r + 44, e => {
          const dx = e.x - P.x, dy = e.y - P.y, d = Math.hypot(dx, dy);
          if (d < p.r + e.r) { let da = Math.atan2(dy, dx) - fa; da = Math.atan2(Math.sin(da), Math.cos(da)); if (Math.abs(da) < p.ang + e.r / Math.max(d, 1)) return tryHit(p, e); }
        });
        for (const b of BRK) { const dx = b.x - P.x, dy = b.y - P.y, d = Math.hypot(dx, dy); if (b.hp > 0 && d < p.r) { let da = Math.atan2(dy, dx) - fa; da = Math.atan2(Math.sin(da), Math.cos(da)); if (Math.abs(da) < p.ang) breakIt(b); } }
        break;
      }
      case 'ring': {
        p.x = P.x; p.y = P.y;
        const rad = p.R * Math.min(1, p.t / 0.4);
        if (p.t > p.life) { p.dead = true; break; }
        forNear(P.x, P.y, rad + 44, e => { const d = Math.hypot(e.x - P.x, e.y - P.y); if (d < rad + e.r && d > rad - 24 - e.r) tryHit(p, e); });
        for (const b of BRK) if (b.hp > 0 && Math.hypot(b.x - P.x, b.y - P.y) < rad) breakIt(b);
        break;
      }
      case 'fall':
        if (p.t >= p.delay) {
          p.dead = true;
          const q = { dmg: p.dmg, kb: p.kb, x: p.x, y: p.y, once: new Set(), stun: p.stun, pierce: Infinity };
          hitCircle(q, p.x, p.y, p.r); hitBreakables(p.x, p.y, p.r);
          for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; fx(p.x, p.y, Math.cos(a) * 140, Math.sin(a) * 140, 0.3, '#ffd23f', 3); }
          fx(p.x, p.y, 0, 0, 0.25, 'rgba(255,255,255,0.8)', p.r, 'ring');
          if (Math.random() < 0.3) Sound.play.hit();
        }
        break;
      case 'swipe':
        if (p.t < p.delay) break;
        if (p.t > p.delay + p.life) { p.dead = true; break; }
        p.x += P.x - (p.px || P.x); p.y += P.y - (p.py || P.y);
        p.kox = P.x; p.koy = P.y;
        forNear(p.x, p.y, Math.max(p.w, p.h) / 2 + 44, e => {
          const ex = (e.x - p.x) / (p.w / 2 + e.r), ey = (e.y - p.y) / (p.h / 2 + e.r);
          if (ex * ex + ey * ey < 1) tryHit(p, e);
        });
        hitBreakables(p.x, p.y, p.h / 2);
        break;
    }
    if (p.kind === 'swipe') { p.px = P.x; p.py = P.y; }
  }
}

// ---------- damage
function hurtEnemy(e, dmg, dx, dy, kb) {
  if (e.dead) return;
  dmg = dmg * rand(0.9, 1.1);
  e.hp -= dmg; e.flash = 0.09;
  if (kb && !e.boss) { const d = Math.hypot(dx, dy) || 1, k = kb * 32 * (1 - e.kbr); e.kx += dx / d * k; e.ky += dy / d * k; }
  num(e.x, e.y - e.r - 4, dmg, e.boss ? '#ffd23f' : '#ffffff');
  Sound.play.hit();
  if (e.hp <= 0) killEnemy(e);
}

function killEnemy(e) {
  e.dead = true;
  if (e.boss) { bossDown(e); return; }
  S.kills++;
  const col = e.type === 'chispa' ? '#ffe14a' : e.type === 'bomba' ? '#3a3550' : e.type === 'murcielago' ? '#6a4ab0' : e.type === 'tornillo' ? '#c9d3e6' : '#62c24e';
  for (let i = 0; i < (e.elite ? 18 : 5); i++) fx(e.x, e.y, rand(-80, 80), rand(-80, 80), rand(0.2, 0.45), col, rand(2, 4));
  Sound.play.kill();
  if (e.type === 'ladron') {
    Save.d.stats.ladrones++; checkAch();
    dropGem(e.x, e.y, 30 * S.xpZone + e.stolen);
    for (let i = 0; i < 6; i++) dropItem(e.x + rand(-20, 20), e.y + rand(-20, 20), 'coin');
    if (Math.random() < 0.5) dropItem(e.x, e.y + 14, 'vacuum');
  } else if (e.xp) dropGem(e.x, e.y, e.xp * S.xpZone);
  if (e.stolen && e.type !== 'ladron') dropGem(e.x + 6, e.y, e.stolen);
  if (e.elite) S.chests.push(dropItem(e.x, e.y, 'chest', { size: 1 }));
  else if (Math.random() < 0.025) dropItem(e.x, e.y, 'coin');
  else if (Math.random() < 0.004) dropItem(e.x, e.y, 'food');
  if (e.ai === 'splitter' && !e.elite) for (let i = 0; i < 2; i++) spawnEnemy('mini', e.x + rand(-8, 8), e.y + rand(-8, 8), { set: { kx: rand(-120, 120), ky: rand(-120, 120) } });
  if (e.ai === 'splitter' && e.elite) for (let i = 0; i < 6; i++) spawnEnemy('mini', e.x + rand(-20, 20), e.y + rand(-20, 20));
  if (e.ai === 'bomber' && !e.exploded) explode(e, false);
}

function explode(e, hurtsPlayer) {
  e.exploded = true;
  const R = 62;
  for (let i = 0; i < 18; i++) { const a = rand(0, TAU), sp = rand(40, 200); fx(e.x, e.y, Math.cos(a) * sp, Math.sin(a) * sp, rand(0.3, 0.6), pick(['#ffd23f', '#ff7a2a', '#e8263c']), rand(3, 6)); }
  fx(e.x, e.y, 0, 0, 0.3, 'rgba(255,200,80,0.9)', R, 'ring');
  Sound.play.boom(); shake(5);
  if (hurtsPlayer && Math.hypot(P.x - e.x, P.y - e.y) < R + P.r) hurtPlayer(16);
  forNear(e.x, e.y, R + 30, o => { if (o !== e && !o.boss && Math.hypot(o.x - e.x, o.y - e.y) < R) hurtEnemy(o, 40 * S.hpZone, o.x - e.x, o.y - e.y, 6); });
}

function hurtPlayer(dmg) {
  if (P.inv > 0 || S.phase === 'dead') return;
  dmg = Math.max(1, dmg * S.dmgMult - S.st.armor);
  P.hp -= dmg; P.inv = 0.5; S.hurtFlash = 1; S.bossHit = true;
  num(P.x, P.y - 26, dmg, '#ff4a5a');
  shake(4); haptic('medium'); Sound.play.hurt();
  if (P.hp <= 0) playerDown();
}

function playerDown() {
  if (S.revives > 0) {
    S.revives--; P.hp = P.maxHp * 0.5; P.inv = 2.5;
    UI.banner('', '¡Segunda oportunidad!', 'small'); Sound.play.evo(); haptic('heavy');
    forNear(P.x, P.y, 260, e => { if (!e.boss) hurtEnemy(e, 9999, e.x - P.x, e.y - P.y, 20); });
    fx(P.x, P.y, 0, 0, 0.5, 'rgba(255,255,255,0.9)', 220, 'ring');
    return;
  }
  P.hp = 0; S.phase = 'dead';
  Sound.play.boom(); haptic('heavy');
  for (let i = 0; i < 30; i++) fx(P.x, P.y, rand(-150, 150), rand(-150, 150), rand(0.4, 0.9), pick(['#ff8a1f', '#ffd23f', '#ffffff']), rand(3, 6));
  setTimeout(() => UI.gameOver(false), 1100);
}

// ---------- enemies
function updateEnemies(dt) {
  const decay = Math.exp(-9 * dt);
  const maxD = Math.max(view.ww, view.wh) * 0.95 + 120;
  for (const e of E) {
    if (e.dead) continue;
    e.t += dt; e.anim += dt * 9; if (e.flash > 0) e.flash -= dt;
    const dx = P.x - e.x, dy = P.y - e.y, d = Math.hypot(dx, dy) || 1;
    let mx = 0, my = 0;
    let sp = e.spd; if (e.slowT > 0) { e.slowT -= dt; sp *= e.slowF; } else e.slowF = 1;
    if (e.stun > 0) { e.stun -= dt; sp = 0; }
    if (e.boss) { bossAI(e, dt, dx, dy, d); }
    else switch (e.ai) {
      case 'flutter': { const w = Math.sin(e.t * 5) * 0.9; mx = (dx / d - dy / d * w) * sp; my = (dy / d + dx / d * w) * sp; break; }
      case 'shooter':
        if (d > 210) { mx = dx / d * sp; my = dy / d * sp; } else if (d < 150) { mx = -dx / d * sp * 0.6; my = -dy / d * sp * 0.6; }
        if (e.t > 2.4 && inView(e.x, e.y, -10)) { e.t = rand(0, 0.6); ebullet(e.x, e.y, Math.atan2(dy, dx), 150, 'bolt', e.dmg); }
        break;
      case 'bomber':
        if (e.fuse !== undefined) { e.fuse -= dt; if (e.fuse <= 0) { e.dead = true; S.kills++; explode(e, true); } }
        else { mx = dx / d * sp; my = dy / d * sp; if (d < 46) { e.fuse = 0.55; Sound.play.zap(); } }
        break;
      case 'swarm':
        mx = e.vx * sp; my = e.vy * sp; e.life += dt;
        if (e.life > 9 || e.x < -40 || e.y < -40 || e.x > ARENA + 40 || e.y > ARENA + 40) e.dead = true;
        break;
      case 'spark':
        mx = dx / d * sp; my = dy / d * sp;
        if (e.t > 1.1) { e.t = 0; EB.push({ x: e.x, y: e.y, vx: 0, vy: 0, r: 8, dmg: 6, life: 2.2, spr: 'spark', rot: 0, t: 0 }); }
        break;
      case 'thief': {
        mx = -dx / d * sp; my = -dy / d * sp;
        if (d > 420) { mx = dx / d * sp * 0.4; my = dy / d * sp * 0.4; }
        mx += Math.cos(e.t * 1.3) * sp * 0.5; my += Math.sin(e.t * 1.7) * sp * 0.5;
        for (const g of GEMS) if (!g.dead && Math.abs(g.x - e.x) < 18 && Math.abs(g.y - e.y) < 18) { g.dead = true; e.stolen += g.v; }
        if (e.t > 22) { e.dead = true; for (let i = 0; i < 10; i++) fx(e.x, e.y, rand(-60, 60), rand(-60, 60), 0.4, '#8a8fa8', 3); }
        break;
      }
      default: mx = dx / d * sp; my = dy / d * sp;
    }
    if (!e.boss) {
      e.x += (mx + e.kx + S.push.x * 0.8) * dt; e.y += (my + e.ky + S.push.y * 0.8) * dt;
      e.kx *= decay; e.ky *= decay;
      if (e.ai !== 'swarm') { e.x = clamp(e.x, 8, ARENA - 8); e.y = clamp(e.y, 8, ARENA - 8); }
      e.flip = dx < 0 ? -1 : 1;
      if (d > maxD && e.ai !== 'swarm' && e.ai !== 'thief') {
        const a = Math.atan2(P.fy, P.fx) + rand(-0.8, 0.8), R = Math.max(view.ww, view.wh) * 0.6;
        e.x = clamp(P.x + Math.cos(a) * R, 10, ARENA - 10); e.y = clamp(P.y + Math.sin(a) * R, 10, ARENA - 10);
      }
    }
    if (e.dmg > 0 && !e.air && d < e.r + P.r - 2) hurtPlayer(e.dmg);
  }
  // soft separation
  for (let i = 0; i < E.length; i++) {
    const e = E[i]; if (e.dead || e.boss) continue;
    const cx = clamp((e.x / CELL) | 0, 0, GN - 1), cy = clamp((e.y / CELL) | 0, 0, GN - 1);
    for (let yy = Math.max(0, cy - 1); yy <= Math.min(GN - 1, cy + 1); yy++) for (let xx = Math.max(0, cx - 1); xx <= Math.min(GN - 1, cx + 1); xx++) {
      for (let j = gHead[yy * GN + xx]; j !== -1; j = gNext[j]) {
        if (j <= i) continue;
        const o = E[j]; if (o.dead || o.boss) continue;
        const dx = o.x - e.x, dy = o.y - e.y, rr = (e.r + o.r) * 0.85, d2 = dx * dx + dy * dy;
        if (d2 < rr * rr && d2 > 0.01) { const d = Math.sqrt(d2), push = (rr - d) * 0.25 / d; e.x -= dx * push; e.y -= dy * push; o.x += dx * push; o.y += dy * push; }
      }
    }
  }
}

function ebullet(x, y, a, sp, spr, dmg, r = 7) { EB.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r, dmg, life: 6, spr, rot: 0, t: 0 }); }
function ringShot(x, y, n, sp, spr, dmg, off = 0) { for (let i = 0; i < n; i++) ebullet(x, y, off + i / n * TAU, sp, spr, dmg); }

// ---------- bosses
function bossAI(e, dt, dx, dy, d) {
  e.st_t += dt; e.anim += dt * 4;
  const ph = e.hp / e.maxHp;
  let ai = e.ai;
  if (ai === 'king') ai = ph > 0.66 ? 'charger' : ph > 0.33 ? 'leaper' : 'spinner';
  const walk = (k = 1) => { e.x += dx / d * e.spd * k * dt; e.y += dy / d * e.spd * k * dt; };
  e.flip = dx < 0 ? -1 : 1; e.tele = null;
  switch (ai) {
    case 'charger':
      if (e.st === 'walk') { walk(); if (e.st_t > (e.ai === 'king' ? 2.2 : 3)) { e.st = 'aim'; e.st_t = 0; e.a = Math.atan2(dy, dx); Sound.play.alarm(); } }
      else if (e.st === 'aim') { e.tele = { k: 'line', a: e.a, len: 420 }; if (e.st_t > 0.75) { e.st = 'dash'; e.st_t = 0; shake(6); if (ph < 0.6 || e.ai === 'king') for (let i = 0; i < 6; i++) spawnEnemy('comun', e.x + rand(-40, 40), e.y + rand(-40, 40)); } }
      else if (e.st === 'dash') {
        e.x += Math.cos(e.a) * 440 * dt; e.y += Math.sin(e.a) * 440 * dt;
        if (Math.random() < 0.5) fx(e.x, e.y + 20, rand(-40, 40), rand(-40, 40), 0.4, '#c9d3e6', 4);
        if (e.st_t > 0.9) { e.st = 'walk'; e.st_t = 0; if (e.ai === 'king') ringShot(e.x, e.y, 16, 130, 'bolt', 12, rand(0, 1)); }
      }
      break;
    case 'potter':
      if (d > 280) walk(); else if (d < 190) walk(-0.8); else { e.x += -dy / d * e.spd * 0.8 * dt; e.y += dx / d * e.spd * 0.8 * dt; }
      e.t += dt;
      if (e.t > 2.3) { e.t = 0; e.sa = (e.sa || 0) + 0.3; ringShot(e.x, e.y, ph < 0.5 ? 14 : 10, 120, 'pot', 12, e.sa); Sound.play.throwIt(); }
      if (e.st_t > 3.4) { e.st_t = 0; const a = Math.atan2(dy, dx); for (let k = -1; k <= 1; k++) ebullet(e.x, e.y, a + k * 0.22, 190, 'pot', 12); }
      e.a += dt; if (e.a > 7) { e.a = 0; for (let i = 0; i < 6; i++) spawnEnemy('bomba', e.x + rand(-50, 50), e.y + rand(-50, 50)); }
      break;
    case 'leaper':
      if (e.st === 'walk') {
        walk(0.6); e.t += dt;
        if (e.t > 1.2) { e.t = 0; const a = Math.atan2(dy, dx); for (let k = -1; k <= 1; k++) ebullet(e.x, e.y, a + k * 0.25, 170, 'bolt', 11); }
        if (e.st_t > 2.6) { e.st = 'crouch'; e.st_t = 0; e.jx = e.x; e.jy = e.y; }
      } else if (e.st === 'crouch') { if (e.st_t > 0.45) { e.st = 'air'; e.st_t = 0; e.air = 1; e.tx = P.x; e.ty = P.y; } }
      else if (e.st === 'air') {
        const f = Math.min(1, e.st_t / 0.9); e.x = e.jx + (e.tx - e.jx) * f; e.y = e.jy + (e.ty - e.jy) * f; e.z = Math.sin(f * Math.PI) * 140;
        e.tele = { k: 'circle', x: e.tx, y: e.ty, r: 75 };
        if (f >= 1) {
          e.air = 0; e.z = 0; e.st = 'walk'; e.st_t = 0; shake(12); Sound.play.boom(); haptic('heavy');
          ringShot(e.x, e.y, ph < 0.5 ? 20 : 14, 140, 'bolt', 12, rand(0, 1));
          if (Math.hypot(P.x - e.x, P.y - e.y) < 75 + P.r) hurtPlayer(e.dmg);
          fx(e.x, e.y, 0, 0, 0.35, 'rgba(255,255,255,0.8)', 80, 'ring');
          if (e.ai === 'king') for (let i = 0; i < 8; i++) spawnEnemy('comun', e.x + rand(-60, 60), e.y + rand(-60, 60));
        }
      }
      break;
    case 'spinner': {
      e.a += dt * 0.6;
      const R = 230, txp = P.x + Math.cos(e.a) * R, typ = P.y + Math.sin(e.a) * R;
      const ddx = txp - e.x, ddy = typ - e.y, dd = Math.hypot(ddx, ddy) || 1, sp = Math.min(dd * 3, 260);
      e.x += ddx / dd * sp * dt; e.y += ddy / dd * sp * dt;
      e.t += dt;
      const rate = e.ai === 'king' ? 0.07 : 0.085;
      while (e.t > rate) { e.t -= rate; e.sa += 0.33; ebullet(e.x, e.y, e.sa, 135, 'spark', 10, 6); if (ph < 0.5) ebullet(e.x, e.y, e.sa + Math.PI, 135, 'spark', 10, 6); }
      if (e.st_t > 6) { e.st_t = 0; const a = Math.atan2(dy, dx); S.gust = { t: 1.6, x: -Math.cos(a) * 120, y: -Math.sin(a) * 120 }; UI.banner('', '¡Ráfaga!', 'small'); }
      break;
    }
  }
  e.x = clamp(e.x, 30, ARENA - 30); e.y = clamp(e.y, 30, ARENA - 30);
}

function bossDown(e) {
  S.boss = null; S.phase = 'door'; S.cleared++;
  Sound.play.bossDie(); shake(16); haptic('heavy');
  for (let i = 0; i < 60; i++) { const a = rand(0, TAU), sp = rand(60, 320); fx(e.x, e.y, Math.cos(a) * sp, Math.sin(a) * sp, rand(0.5, 1.1), pick(['#ffd23f', '#ff7a2a', '#62c24e', '#ffffff']), rand(3, 7)); }
  for (const o of E) if (!o.dead && o !== e) { o.dead = true; if (o.xp) dropGem(o.x, o.y, o.xp * S.xpZone); fx(o.x, o.y, 0, -30, 0.4, '#62c24e', 5); }
  S.chests.push(dropItem(e.x, e.y, 'chest', { size: 3 }));
  for (let i = 0; i < 8; i++) dropItem(e.x + rand(-50, 50), e.y + rand(-50, 50), 'coin');
  if (!S.bossHit) unlock('intacto');
  if (e.type === 'chef') unlock('cocinero');
  EB.length = 0;
  const dy = P.y > 300 ? -170 : 170;
  S.door = dropItem(clamp(P.x, 80, ARENA - 80), clamp(P.y + dy, 90, ARENA - 60), 'door');
  UI.banner(pick(TX.bossDown), TX.zones[zoneDef.id].clear, 'clear');
  Sound.music(zoneDef.id);
}

// ---------- pickups
function dropGem(x, y, v) {
  if (GEMS.length > 320) { const g = GEMS[(Math.random() * GEMS.length) | 0]; g.v += v; g.spr = gemSpr(g.v); return; }
  GEMS.push({ x: x + rand(-4, 4), y: y + rand(-4, 4), v, spr: gemSpr(v), fly: false, sp: 0, dead: false });
}
function gemSpr(v) { return v < 4 ? 'gemB' : v < 20 ? 'gemG' : 'gemR'; }
function dropItem(x, y, type, extra) { const it = Object.assign({ x, y, type, dead: false, t: 0, fly: false, sp: 0 }, extra || {}); ITEMS.push(it); return it; }
function breakIt(b) {
  b.hp = 0; Save.d.stats.maletas++; checkAch();
  for (let i = 0; i < 10; i++) fx(b.x, b.y, rand(-90, 90), rand(-90, 90), 0.4, pick(['#7a4ab0', '#ffffff', '#ffd23f']), 3);
  const r = Math.random();
  if (r < 0.3) dropItem(b.x, b.y, 'food'); else if (r < 0.66) { dropItem(b.x - 6, b.y, 'coin'); dropItem(b.x + 6, b.y, 'coin'); }
  else if (r < 0.76) dropItem(b.x, b.y, 'vacuum'); else if (r < 0.85) dropItem(b.x, b.y, 'bombitem'); else dropGem(b.x, b.y, 10 * S.xpZone);
  Sound.play.hit();
}

function updatePickups(dt) {
  const mg = P.magnet, mg2 = mg * mg;
  for (const g of GEMS) {
    if (g.dead) continue;
    const dx = P.x - g.x, dy = P.y - g.y, d2 = dx * dx + dy * dy;
    if (!g.fly && d2 < mg2) g.fly = true;
    if (g.fly) {
      g.sp = Math.min(700, g.sp + 1400 * dt); const d = Math.sqrt(d2) || 1;
      g.x += dx / d * g.sp * dt; g.y += dy / d * g.sp * dt;
      if (d < P.r + 6) { g.dead = true; gainXp(g.v); Sound.play.gem(); }
    }
  }
  for (const it of ITEMS) {
    if (it.dead) continue;
    it.t += dt;
    const dx = P.x - it.x, dy = P.y - it.y, d = Math.hypot(dx, dy);
    if (it.type === 'coin' && (d < mg || it.fly)) { it.fly = true; it.sp = Math.min(600, it.sp + 1200 * dt); it.x += dx / (d || 1) * it.sp * dt; it.y += dy / (d || 1) * it.sp * dt; }
    const reach = it.type === 'door' ? 30 : it.type === 'chest' ? 22 : P.r + 10;
    if (d < reach) collect(it);
  }
  for (const b of BRK) if (b.wob > 0) b.wob -= dt;
}

function collect(it) {
  switch (it.type) {
    case 'coin': it.dead = true; S.coins += 1; Sound.play.coin(); break;
    case 'food': it.dead = true; P.hp = Math.min(P.maxHp, P.hp + 30); say(P.x, P.y - 34, '+30 vida', '#5ef08a'); Sound.play.heal(); break;
    case 'vacuum': it.dead = true; say(P.x, P.y - 34, '¡Imán!', '#7fe0ff'); for (const g of GEMS) g.fly = true; for (const c of ITEMS) if (c.type === 'coin') c.fly = true; Sound.play.chest(); break;
    case 'bombitem':
      it.dead = true; S.flash = 1; Sound.play.boom(); shake(10); haptic('heavy'); say(P.x, P.y - 34, '¡Despresurización!', '#ffd23f');
      for (const e of E) if (!e.dead && inView(e.x, e.y, 0)) { if (e.boss) hurtEnemy(e, e.maxHp * 0.06, 0, 0, 0); else hurtEnemy(e, 9999, e.x - P.x, e.y - P.y, 10); }
      break;
    case 'chest': it.dead = true; S.chests = S.chests.filter(c => c !== it); UI.openChest(it.size || 1); break;
    case 'door': if (S.phase === 'door') { it.dead = true; Sound.play.door(); UI.nextZone(); } break;
  }
}

function gainXp(v) {
  S.xp += v * S.st.growth;
  while (S.xp >= S.next) { S.xp -= S.next; S.lvl++; S.next = xpNeed(S.lvl); S.pending++; }
}

// ---------- hazards per zone
function hazards(dt) {
  const z = zoneDef.hazard;
  S.push.x *= Math.exp(-3 * dt); S.push.y *= Math.exp(-3 * dt);
  if (S.gust) { S.gust.t -= dt; const k = Math.min(1, dt * 4); S.push.x += (S.gust.x * 0.5 - S.push.x) * k; S.push.y += (S.gust.y * 0.5 - S.push.y) * k; if (S.gust.t <= 0) S.gust = null; }
  if (S.flash > 0) S.flash -= dt * 2; if (S.hurtFlash > 0) S.hurtFlash -= dt * 4;
  if (S.phase === 'door') return;
  S.hazT += dt;
  if (z === 'turbulencia') {
    if (S.hazT > 38 && !S.turbEv) { S.hazT = 0; const a = rand(0, TAU); S.turbEv = { t: 3.2, x: Math.cos(a) * 42, y: Math.sin(a) * 42 }; UI.banner('', '¡Turbulencia! Abróchense los cinturones', 'small'); Sound.play.ding(); haptic('medium'); }
    if (S.turbEv) { S.turbEv.t -= dt; S.push.x = S.turbEv.x * (0.6 + 0.4 * Math.sin(S.time * 9)); S.push.y = S.turbEv.y; cam.shake = Math.max(cam.shake, 2.5); if (S.turbEv.t <= 0) S.turbEv = null; }
  } else if (z === 'carritos') {
    if (S.hazT > 13) {
      S.hazT = 0; const dir = Math.random() < 0.5 ? 1 : -1;
      HZ.push({ k: 'lane', y: clamp(P.y + rand(-80, 80), 40, ARENA - 40), dir, t: 0, x: 0, hitP: false, once: new Set() });
      Sound.play.alarm();
    }
  } else if (z === 'viento') {
    S.wind = -22 + Math.sin(S.time * 0.4) * 12;
    S.push.x += (S.wind - S.push.x) * Math.min(1, dt * 2);
    if (S.hazT > 11) { S.hazT = 0; S.flash = 0.8; Sound.play.thunder(); }
  } else if (z === 'alarma') {
    if (S.hazT > 12) { S.hazT = 0; Sound.play.alarm(); }
  }
  const pm = Math.hypot(S.push.x, S.push.y), cap = P.speed * 0.4;   // never stronger than 40% of the player's own speed
  if (pm > cap) { S.push.x *= cap / pm; S.push.y *= cap / pm; }
  for (const h of HZ) {
    h.t += dt;
    if (h.k === 'lane') {
      if (h.t > 1.3) {
        if (h.x === 0) { h.x = cam.x - h.dir * (view.ww / 2 + 60); Sound.play.foam(); }
        h.x += h.dir * 820 * dt;
        if (!h.hitP && Math.abs(P.y - h.y) < 22 && Math.abs(P.x - h.x) < 34) { h.hitP = true; hurtPlayer(20); }
        forNear(h.x, h.y, 70, e => { if (!e.boss && Math.abs(e.y - h.y) < 24 && Math.abs(e.x - h.x) < 34 && !h.once.has(e.id)) { h.once.add(e.id); hurtEnemy(e, 300 * S.hpZone, 0, rand(-1, 1), 0); } });
        if (Math.abs(h.x - cam.x) > view.ww / 2 + 120) h.dead = true;
      }
    }
  }
}

// ---------- particles and numbers
function fx(x, y, vx, vy, life, color, size, kind) {
  if (FX.length > 600) return;
  FX.push({ x, y, vx, vy, life, max: life, color, size, kind: kind || 'dot' });
}
let numOn = true;
function num(x, y, v, color) {
  if (!numOn || NUM.length > 45) return;
  NUM.push({ x: x + rand(-6, 6), y, v: Math.max(1, Math.round(v)), color, life: 0.6 });
}
function say(x, y, text, color) { NUM.push({ x, y, v: text, color, life: 1.1, big: true }); }
function shake(a) { cam.shake = Math.max(cam.shake, a); }

function updateFX(dt) {
  for (const f of FX) { f.life -= dt; f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= 0.92; f.vy *= 0.92; }
  for (const n of NUM) { n.life -= dt; n.y -= 30 * dt; }
}

function compact(a, test) { let j = 0; for (let i = 0; i < a.length; i++) if (!test(a[i])) a[j++] = a[i]; a.length = j; }

// ---------- player
const input = { x: 0, y: 0 };
function updatePlayer(dt) {
  let ix = input.x, iy = input.y;
  const m = Math.hypot(ix, iy); if (m > 1) { ix /= m; iy /= m; }
  P.moving = m > 0.1;
  if (P.moving) { const n = Math.hypot(ix, iy); P.fx = ix / n; P.fy = iy / n; if (Math.abs(ix) > 0.15) P.flip = ix < 0 ? -1 : 1; }
  P.x = clamp(P.x + (ix * P.speed + S.push.x) * dt, 18, ARENA - 18);
  P.y = clamp(P.y + (iy * P.speed + S.push.y) * dt, 18, ARENA - 18);
  P.anim += dt * (P.moving ? 12 : 3);
  if (P.inv > 0) P.inv -= dt;
  if (S.st.regen) P.hp = Math.min(P.maxHp, P.hp + S.st.regen * dt);
}

// ---------- main update
function update(dt) {
  if (S.phase === 'dead') { updateFX(dt); compact(FX, f => f.life <= 0); return; }
  S.time += dt; if (S.phase !== 'door') S.zt += dt;
  updatePlayer(dt);
  gridBuild();
  updateWeapons(dt);
  updateProjectiles(dt);
  updateEnemies(dt);
  for (const b of EB) {
    b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.rot += dt * 8;
    if (b.t > b.life || b.x < -20 || b.y < -20 || b.x > ARENA + 20 || b.y > ARENA + 20) { b.dead = true; continue; }
    const dx = b.x - P.x, dy = b.y - P.y, rr = b.r + P.r - 4;
    if (dx * dx + dy * dy < rr * rr) { b.dead = true; hurtPlayer(b.dmg); }
  }
  updatePickups(dt);
  if (S.phase !== 'door' && S.time % 7 < dt) { let near = 0; for (const b of BRK) if (b.hp > 0 && Math.hypot(b.x - P.x, b.y - P.y) < 700) near++; if (near < 3) spawnBreakable(); }
  spawner(dt);
  hazards(dt);
  updateFX(dt);
  compact(E, e => e.dead); compact(PR, p => p.dead); compact(EB, b => b.dead); compact(GEMS, g => g.dead);
  compact(ITEMS, i => i.dead); compact(BRK, b => b.hp <= 0 || Math.hypot(b.x - P.x, b.y - P.y) > 1600); compact(FX, f => f.life <= 0); compact(NUM, n => n.life <= 0); compact(HZ, h => h.dead);
  if (S.kills >= 1000) unlock('mil');
  if (S.lvl >= 30) unlock('nivel30');
  if (S.endless && S.time >= 1800) unlock('sinfin');
}

function updateCamera(dt) {
  const hw = view.ww / 2, hh = view.wh / 2;
  let tx = P.x, ty = P.y;
  if (ARENA > view.ww) tx = clamp(tx, hw - 40, ARENA - hw + 40); else tx = ARENA / 2;
  if (ARENA > view.wh) ty = clamp(ty, hh - 40, ARENA - hh + 40); else ty = ARENA / 2;
  cam.x += (tx - cam.x) * Math.min(1, dt * 10); cam.y += (ty - cam.y) * Math.min(1, dt * 10);
  if (cam.shake > 0) { cam.sx = rand(-cam.shake, cam.shake); cam.sy = rand(-cam.shake, cam.shake); cam.shake = Math.max(0, cam.shake - dt * 30); } else cam.sx = cam.sy = 0;
}
