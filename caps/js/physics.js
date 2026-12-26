// The rules of the game in two dimensions, with no DOM and no three.js: the game and
// tools/check-levels.mjs run exactly this code, at a fixed 120 steps per second.
//
// One button. Press = down: Caps ducks, brakes and winds up the spring in his shell (in the air he drops
// sooner). Release = up: he jumps, higher the longer the key was held.
//
// In the workshop there are keys of light, of two kinds: 0, the sun, and 1, the moon. Only one kind is on, and every
// jump of his (not a bounce) switches to the other. What is off neither holds him up nor stops him. A key of light only holds up his feet: he goes
// through it from below.

export const TICK = 1 / 120;

export const TUNE = {
  run: 4.5, slow: 0.72, slowest: 0.3, tunnel: 0.86,      // ground speed, and its factors while holding (start, fully wound) and under a roof
  groundAccel: 24, airAccel: 40, airSpeed: 4.6,
  gravity: 34, dive: 2.3, fallMax: 24,
  hopLow: 1.2, hopHigh: 3.6, charge: 0.62,               // jump heights for a tap and a full hold, and the seconds to get there
  width: 1.2, height: 1.15, crouch: 0.76, rear: 0.42,    // his box; `rear` is how far behind his middle still holds him up
  lip: 0.16, ledge: 0.95, climb: 3.2,                    // steps he ignores, steps he crawls up by himself, crawling speed
  coyote: 0.1, buffer: 0.13,
  bounce: 4.9, boostRun: 7.8, boostAir: 7.8, boostTime: 0.9,
  sinkDelay: 0.45, sinkFall: 26,
  letter: 0.95, fall: 5,
};

export const EV = { PRESS: 1, JUMP: 2, LAND: 4, BOUNCE: 8, BUMP: 16, LETTER: 32, CHECK: 64, FAIL: 128, WIN: 256, BOOST: 512, SINK: 1024, CLIMB: 2048, STAND: 4096, SWAP: 8192 };

const NONE = Object.freeze([]);
const EPS = 1e-6;

// ---- things that move by the clock ----

/** Height of a lift above its base, or of a typed key below its rest, at a given tick. */
export function liftOffset(lift, tick) {
  const t = (tick * TICK) / lift.period + lift.phase, f = t - Math.floor(t);
  if (lift.shape === 'key') {                             // down fast, a moment below, up fast, a moment above
    if (f < 0.1) return -lift.amp * smooth(f / 0.1);
    if (f < 0.45) return -lift.amp;
    if (f < 0.57) return -lift.amp * (1 - smooth((f - 0.45) / 0.12));
    return 0;
  }
  return lift.amp * (0.5 - 0.5 * Math.cos(2 * Math.PI * f));
}

/** Gap between a stamp's face and the table: waits up high, trembles, slams, rests, rises. */
export function stampOffset(stamp, tick) {
  const t = (tick * TICK) / stamp.period + stamp.phase, f = t - Math.floor(t);
  if (f < 0.52) return stamp.high;
  if (f < 0.58) return stamp.high * (1 - ((f - 0.52) / 0.06) ** 2);
  if (f < 0.74) return 0;
  return stamp.high * smooth((f - 0.74) / 0.26);
}
const smooth = f => f * f * (3 - 2 * f);

export function sinkOffset(s, b, tick = s.tick) {
  const at = s.sink[b.sink];
  if (at === undefined || at < 0) return 0;
  const t = (tick - at) * TICK - TUNE.sinkDelay;
  return t <= 0 ? 0 : -0.5 * TUNE.sinkFall * t * t;
}

export function topOf(s, b, tick = s.tick) {
  if (b.lift) return b.y1 + liftOffset(b.lift, tick);
  if (b.sink >= 0) return b.y1 + sinkOffset(s, b, tick);
  return b.y1;
}
/** Something made of light that is switched off now. */
export const isOff = (s, b) => b.light >= 0 && b.light !== s.lit;
const gone = (s, b) => isOff(s, b) || (b.sink >= 0 && sinkOffset(s, b) < -TUNE.fall - 1);

// ---- the state of a try ----

export function spawn(w, check = 0, mask = 0) {
  const c = w.checks[check];
  return {
    tick: 0, x: c.x, y: c.y, vx: 0, vy: 0, ground: c.solid, air: 0,
    hold: false, charge: 0, stored: 0, buffer: 0, crouched: false, roofed: false, climb: false, wall: false,
    boost: 0, paw: w.chase ? c.x - w.chase.lead : -1e9, mask, check, sink: NONE, lit: c.lit || 0, impact: 0, dead: '', won: false, ev: 0,
  };
}

const bucket = (w, x) => w.near[Math.max(0, Math.min(w.near.length - 1, Math.floor(x) - w.nearFrom))];

function clear(s, near, x0, x1, y0, y1) {
  for (const b of near) if (b.x1 > x0 + EPS && b.x0 < x1 - EPS && b.y0 < y1 - EPS && b.kind !== 'lamp' && topOf(s, b) > y0 + EPS && !gone(s, b)) return false;
  return true;
}
const holdsUp = (b, x) => x + TUNE.width / 2 > b.x0 + EPS && x - TUNE.rear < b.x1 - EPS;

/** One step of 1/120 s. `hold` is whether the button is down. Changes and returns `s`. */
export function step(w, s, hold) {
  if (s.dead || s.won) { s.ev = 0; return s; }
  const T = TUNE, half = T.width / 2, near = bucket(w, s.x);
  s.tick++; s.ev = 0;

  // ---- the button
  if (hold) {
    if (!s.hold) { s.charge = 0; s.buffer = 0; s.ev |= EV.PRESS; }
    s.charge = Math.min(1, s.charge + TICK / T.charge);
    s.crouched = true;
  } else if (s.hold) { s.stored = s.charge; s.charge = 0; s.buffer = T.buffer; }
  s.hold = hold;

  s.roofed = s.crouched && s.ground >= 0 && !clear(s, near, s.x - half, s.x + half, s.y + 0.05, s.y + T.height);
  if (!hold && s.crouched && !s.roofed && (s.ground >= 0 || clear(s, near, s.x - half, s.x + half, s.y + 0.05, s.y + T.height))) { s.crouched = false; s.ev |= EV.STAND; }

  if (s.buffer > 0) {
    if (s.roofed) s.buffer = 0;                            // no room to jump: he just keeps his head down
    else if (s.ground >= 0 || s.climb || s.air < T.coyote) {
      s.vy = Math.sqrt(2 * T.gravity * (T.hopLow + (T.hopHigh - T.hopLow) * s.stored));
      s.ground = -1; s.climb = false; s.air = 9; s.buffer = 0; s.ev |= EV.JUMP;
      if (w.lights) { s.lit = 1 - s.lit; s.ev |= EV.SWAP; }
    } else s.buffer -= TICK;
  }

  // ---- forward, always forward
  const grounded = s.ground >= 0, h = s.crouched ? T.crouch : T.height;
  const want = grounded
    ? (s.boost > 0 ? T.boostRun : T.run * (s.roofed ? T.tunnel : hold ? T.slow + (T.slowest - T.slow) * s.charge : 1))
    : (s.boost > 0 ? T.boostAir : T.airSpeed);
  const pull = (grounded ? T.groundAccel : T.airAccel) * TICK;
  s.vx += Math.max(-pull, Math.min(pull, want - s.vx));
  if (grounded && s.boost > 0) s.boost -= TICK;

  let nx = s.x + s.vx * TICK, face = Infinity;
  for (const b of near) {
    if (b.x0 < s.x + half - EPS || nx + half <= b.x0 || gone(s, b)) continue;     // only what is in front of him now
    const top = topOf(s, b);
    if (top <= s.y + EPS || b.y0 >= s.y + h - EPS || (b.kind === 'lamp' && top - s.y > T.ledge)) continue;
    if (top - s.y <= T.lip && clear(s, near, b.x0, b.x0 + 0.4, top, top + h)) { s.y = top; if (grounded) s.ground = b.id; continue; }
    face = Math.min(face, b.x0);
  }
  // a stamp squashes only while it comes down: standing still it is a wall, or a ceiling when it waits up high
  let lid = Infinity;
  for (const z of w.stamps) {
    if (z.x0 > nx + half || z.x1 < s.x - half) continue;
    const y0 = z.y0 + stampOffset(z.stamp, s.tick);
    if (z.x0 > s.x + 0.42 - EPS && s.y + h > y0 + EPS) { face = Math.min(face, Math.max(z.x0, s.x + half)); continue; }
    if (z.x0 < nx + half - 0.02 && z.x1 > nx - half + 0.05) lid = Math.min(lid, y0);
  }
  const wasClimbing = s.climb;
  s.climb = false;
  if (face < Infinity) {
    let ledge = null, top = -Infinity;
    for (const b of near) {
      if (Math.abs(b.x0 - face) > 0.02 || b.y0 > s.y + 0.35 || gone(s, b)) continue;
      const t = topOf(s, b);
      if (t > s.y + EPS && t - s.y <= T.ledge && t > top && clear(s, near, face, face + 0.5, t, t + T.crouch)) { ledge = b; top = t; }
    }
    nx = face - half;
    if (ledge && s.vy > T.climb) { s.vx = 0; s.wall = false; }   // jumping up along the face: nothing to crawl
    else if (ledge) {                                      // a low step, or the rim of a ledge he almost cleared: he crawls up
      if (!wasClimbing) s.ev |= EV.CLIMB;
      s.climb = true; s.wall = false; s.ground = -1; s.air = 0; s.vx = 0;
      s.vy = Math.max(s.vy, T.climb);
      s.y += s.vy * TICK;
      if (s.y >= top) { s.y = top; s.vy = 0; s.climb = false; s.ground = ledge.id; s.vx = T.run * 0.5; nx += 0.02; }
    } else {
      if (!s.wall && s.vx > 1) s.ev |= EV.BUMP;
      s.wall = true; s.vx = 0;
    }
  } else s.wall = false;

  // ---- up and down
  if (s.ground >= 0) {
    const b = w.solids[s.ground];
    if (holdsUp(b, nx) && !gone(s, b)) s.y = topOf(s, b);
    else {
      let next = null, top = -Infinity;
      for (const c of near) { const t = topOf(s, c); if (holdsUp(c, nx) && !gone(s, c) && Math.abs(t - s.y) <= T.lip && t > top) { next = c; top = t; } }
      if (next) { s.ground = next.id; s.y = top; } else { s.ground = -1; s.air = 0; s.vy = 0; }
    }
  }
  if (s.ground < 0 && !s.climb) {
    s.air += TICK;
    s.vy = Math.max(-T.fallMax, s.vy - T.gravity * (hold ? T.dive : 1) * TICK);
    let ny = s.y + s.vy * TICK;
    if (s.vy > 0) {
      for (const b of near) if (b.x1 > nx - half + 0.05 && b.x0 < nx + half - 0.02 && b.y0 >= s.y + h - 0.02 && ny + h > b.y0 && b.kind !== 'lamp' && !gone(s, b)) { ny = b.y0 - h; s.vy = 0; s.ev |= EV.BUMP; }
      if (ny + h > lid) { ny = Math.max(s.y, lid - h); s.vy = 0; s.ev |= EV.BUMP; }
    } else {
      let on = null, top = -Infinity;
      for (const b of near) {
        if (!holdsUp(b, nx) || gone(s, b)) continue;
        const t = topOf(s, b);
        if (s.y >= topOf(s, b, s.tick - 1) - 0.02 && ny <= t && t > top) { on = b; top = t; }
      }
      if (on) {
        s.impact = -s.vy; s.vy = 0; ny = top; s.boost = 0;
        if (on.kind === 'eraser') { s.vy = Math.sqrt(2 * T.gravity * T.bounce); s.air = 9; s.buffer = 0; s.ev |= EV.BOUNCE; s.hit = on.id; }
        else { s.ground = on.id; s.ev |= EV.LAND; }
      }
    }
    s.y = ny;
  }
  s.x = nx;

  // ---- what he touches
  if (s.ground >= 0) {
    const b = w.solids[s.ground];
    if (b.sink >= 0 && !(s.sink[b.sink] >= 0)) { s.sink = s.sink.slice(); s.sink[b.sink] = s.tick; s.ev |= EV.SINK; }
    for (const p of w.pads) if (s.x > p.x0 && s.x < p.x1 && Math.abs(s.y - p.y) < 0.2) { if (s.boost < T.boostTime - 0.1) s.ev |= EV.BOOST; s.boost = T.boostTime; s.vx = Math.max(s.vx, T.boostRun); }
  }
  for (let i = 0; i < w.letters.length; i++) {
    const l = w.letters[i];
    if (!(s.mask & (1 << i)) && Math.abs(l.x - s.x) < l.r && Math.abs(l.y - s.y - 0.55) < l.r) { s.mask |= 1 << i; s.ev |= EV.LETTER; }
  }
  const next = w.checks[s.check + 1];
  if (next && s.x >= next.x && s.ground >= 0) { s.check++; s.ev |= EV.CHECK; }
  if (s.x >= w.goal.x && s.ground >= 0) { s.won = true; s.ev |= EV.WIN; return s; }

  for (const z of w.hazards) {
    if (z.x0 > s.x + 0.42 || z.x1 < s.x - 0.42) continue;
    if (z.stamp) {
      const gap = stampOffset(z.stamp, s.tick), coming = gap < stampOffset(z.stamp, s.tick - 1) - EPS;
      if (coming && s.y + h * 0.85 > z.y0 + gap) s.dead = z.kind;
    } else if (s.y + h * 0.85 > z.y0 && s.y < z.y1) s.dead = z.kind;
  }
  if (s.y < floorAt(w, s.x) - T.fall) s.dead = 'fall';
  if (w.chase) {
    if (s.tick * TICK > w.chase.wait) s.paw = Math.max(s.paw + w.chase.speed * TICK, s.x - w.chase.far);
    if (s.paw > s.x - 0.5) s.dead = 'cat';
  }
  if (s.dead) s.ev |= EV.FAIL;
  return s;
}

/** Lowest ground around a place: falling well below it ends the try. */
export const floorAt = (w, x) => w.floor[Math.max(0, Math.min(w.floor.length - 1, Math.floor(x) - w.nearFrom))];

/** Where he would go if the button were released now: points every few ticks, until he touches something. */
export function preview(w, s, every = 6, max = 170) {
  const c = { ...s }, points = [];
  for (let i = 1; i <= max; i++) {
    step(w, c, false);
    if (i % every === 0) points.push({ x: c.x, y: c.y });
    if (c.dead || c.won || (i > 2 && c.ev & (EV.LAND | EV.BOUNCE | EV.CLIMB))) { points.push({ x: c.x, y: c.y, end: true, bad: !!c.dead }); break; }
  }
  return points;
}

/** Finishes a level made by levels.js: lookup tables by column, so that a step only looks at what is close. */
export function index(w) {
  const xs = w.solids.flatMap(b => [b.x0, b.x1]);
  w.nearFrom = Math.floor(Math.min(...xs)) - 6;
  const n = Math.ceil(Math.max(...xs)) + 12 - w.nearFrom;
  w.near = []; w.floor = []; w.stamps = w.hazards.filter(z => z.stamp); w.lights = w.solids.some(b => b.light >= 0);
  for (let i = 0; i < n; i++) {
    const x = i + w.nearFrom;
    w.near.push(w.solids.filter(b => b.x1 > x - 2 && b.x0 < x + 3));
    const around = w.solids.filter(b => b.x1 > x - 5 && b.x0 < x + 6 && b.kind !== 'roof' && b.kind !== 'door').map(b => b.y1);
    w.floor.push(around.length ? Math.min(...around) : (w.floor[i - 1] ?? 0));
  }
  return w;
}
