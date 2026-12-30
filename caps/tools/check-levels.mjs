// Plays every level with the game's own physics and proves that it can be won, with all three keys.
// It also measures how much room for error a level leaves: the "margin" is how far every gap can be widened
// (on both sides) and every hazard swollen with the level still winnable. 0.3 is roughly ±70 ms on each jump.
//
//   node tools/check-levels.mjs            all levels
//   node tools/check-levels.mjs 3 7        only F3 and F7 (0 is the tutorial)
//   node tools/check-levels.mjs --map DIR  also draws each level with the winning run (needs ffmpeg)
import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { cpus } from 'node:os';
import { spawn, step, TUNE, TICK, topOf, floorAt, isOff } from '../js/physics.js';
import { buildLevel, levelInfo, LEVEL_LIST, TOUR } from '../js/levels.js';

const EVERY = 5;                                          // the button can change every 5 steps (42 ms)
const args = process.argv.slice(2), mapAt = args.indexOf('--map');
const mapDir = mapAt >= 0 ? args.splice(mapAt, 2)[1] : null;
const quick = args.includes('--quick') && args.splice(args.indexOf('--quick'), 1);
const picked = args.length ? args.map(a => +a - 1) : [TOUR, ...LEVEL_LIST.map(l => l.n)];

// States already visited are never visited again, even later in time. Where something moves by the clock (lifts,
// typed keys, stamps close ahead) its phase is part of the state. Skipping too much could only miss a way to win:
// every "won" below is a real run, replayed step by step.
const stateKey = (w, s, grain) => {
  let clock = 0;
  const ahead = grain > 1 ? 13 : 7, bins = grain > 1 ? 14 : 7;
  for (const c of w.clocks) if (c.x1 > s.x - 2 && c.x0 < s.x + ahead) { const t = (s.tick * TICK) / c.period + c.phase; clock = clock * bins + Math.floor((t - Math.floor(t)) * bins); }
  let sink = 0;
  if (s.sink.length) for (const b of w.near[Math.max(0, Math.floor(s.x) - w.nearFrom)] || []) if (b.sink >= 0) sink = sink * 8 + (s.sink[b.sink] >= 0 ? 1 + Math.min(6, Math.floor((s.tick - s.sink[b.sink]) / 12)) : 0);
  let k = Math.round((s.x + 4) * 7 * grain);
  k = k * 700 * grain + Math.round((s.y + 40) * 7 * grain);
  k = k * 60 + Math.round((s.vy + 25) * (grain > 1 ? 1.2 : 0.8));
  k = k * 20 + Math.round(s.charge * 9 * grain);
  k = k * 2 + (s.hold ? 1 : 0);
  k = k * 16 + s.mask;
  k = k * 4 + (s.ground >= 0 ? 2 : 0) + (s.boost > 0 ? 1 : 0);
  k = k * 64 + (sink % 64);
  if (w.lights) k = k * 2 + s.lit;
  return clock ? `${k},${clock}` : k;
};
const clocksOf = w => [
  ...w.solids.filter(b => b.lift).map(b => ({ x0: b.x0, x1: b.x1, period: b.lift.period, phase: b.lift.phase })),
  ...w.hazards.filter(z => z.stamp).map(z => ({ x0: z.x0, x1: z.x1, period: z.stamp.period, phase: z.stamp.phase })),
];

/** In the air with nothing left to land on: lights only change with a jump, so what is off stays off until he lands. */
const doomed = (w, s) => {
  if (s.ground >= 0 || s.climb) return false;
  const g = TUNE.gravity, drop = s.y - (Math.min(floorAt(w, s.x), floorAt(w, s.x + 5)) - TUNE.fall), far = s.x + (s.boost > 0 ? TUNE.boostAir : TUNE.airSpeed) * (s.vy + Math.sqrt(Math.max(0, s.vy * s.vy + 2 * g * drop))) / g + 1.2, high = s.y + Math.max(0, s.vy) ** 2 / (2 * g) + TUNE.ledge + 0.1;
  for (const b of w.solids) if (b.x1 > s.x - 0.6 && b.x0 < far && b.kind !== 'roof' && b.kind !== 'door' && b.kind !== 'wall' && b.y1 - (b.lift ? b.lift.amp : 0) < high && !isOff(s, b)) return false;
  return true;
};

/**
 * Looks for a way to win by always going on from the farthest place reached so far. Like a person, it holds or lets go
 * for at least 83 ms at a time. Returns the list of button states (one every 42 ms), or path: null.
 */
export function solve(w, { check = 0, wantAll = true, most = 1500000, from = null, until = Infinity } = {}) {
  w.clocks ||= clocksOf(w);
  const full = wantAll ? (1 << w.letters.length) - 1 : 0, seen = new Map(), shelves = [];
  let top = 0, tried = 0, farthest = 0;
  const put = node => { const i = Math.max(0, Math.floor(node.s.x * 3) + 30); (shelves[i] ||= []).push(node); if (i > top) top = i; };
  put({ s: from || spawn(w, check, 0), prev: null, a: 0, since: 2 });
  while (tried < most) {
    while (top >= 0 && !(shelves[top] && shelves[top].length)) top--;
    if (top < 0) break;
    const node = shelves[top].pop();
    for (let a = 0; a < 2; a++) {
      if (a !== node.a && node.since < 2) continue;
      const s = { ...node.s }; tried++;
      for (let k = 0; k < EVERY && !s.dead && !s.won; k++) step(w, s, a === 1);
      if (s.dead || (w.lights && doomed(w, s))) continue;
      if (s.x > farthest) farthest = s.x;
      const next = { s, prev: node, a, since: a === node.a ? Math.min(2, node.since + 1) : 1 };
      if (s.won || (s.x > until && s.ground >= 0)) {
        if ((s.mask & full) !== full) continue;
        const path = []; for (let q = next; q.prev; q = q.prev) path.push(q.a);
        return { path: path.reverse(), time: s.tick * TICK, tried, farthest };
      }
      // a key left behind for good cannot be collected any more: drop that branch
      if (wantAll && w.letters.some((l, j) => !(s.mask & (1 << j)) && l.x < s.x - 1.2)) continue;
      // with the cat behind, the same place with more of a lead is always at least as good
      const k = `${stateKey(w, s, 2)}${next.since}`, lead = w.chase ? s.x - s.paw : 0, before = seen.get(k);
      if (before !== undefined && before >= lead - 0.05) continue;
      seen.set(k, lead); put(next);
    }
  }
  return { path: null, tried, farthest };
}

/** Replays a run and returns where he was at every step. */
export function replay(w, path, check = 0) {
  const s = spawn(w, check, 0), track = [];
  for (const a of path) for (let k = 0; k < EVERY && !s.dead && !s.won; k++) { step(w, s, a === 1); track.push({ x: s.x, y: s.y, hold: a === 1, lit: s.lit, crouched: s.crouched, ev: s.ev, tick: s.tick }); }
  return { s, track };
}

function draw(w, track, file) {
  const S = 13, x0 = -3, x1 = w.end + 3, ys = w.solids.map(b => b.y1), lo = Math.min(...ys) - 4, hi = Math.max(...ys) + 7;
  const W = Math.ceil((x1 - x0) * S / 2) * 2, H = Math.ceil((hi - lo) * S / 2) * 2, px = Buffer.alloc(W * H * 3, 0x22);
  const rect = (ax, ay, bx, by, [r, g, b]) => {
    for (let y = Math.max(0, Math.round((hi - by) * S)); y < Math.min(H, Math.round((hi - ay) * S)); y++)
      for (let x = Math.max(0, Math.round((ax - x0) * S)); x < Math.min(W, Math.round((bx - x0) * S)); x++) { const i = (y * W + x) * 3; px[i] = r; px[i + 1] = g; px[i + 2] = b; }
  };
  const C = { block: [120, 90, 80], roof: [200, 150, 90], wall: [150, 110, 90], eraser: [240, 120, 140], sink: [90, 120, 170], lift: [90, 160, 120], key: [140, 140, 190], end: [90, 200, 160] }, L = [[255, 196, 77], [157, 140, 255]];
  for (const b of w.solids) { rect(b.x0, b.y0, b.x1, b.y1, b.light >= 0 ? L[b.light] : C[b.kind]); if (b.lift) rect(b.x0, b.y1 + (b.lift.shape === 'key' ? -b.lift.amp : b.lift.amp) - 0.1, b.x1, b.y1 + (b.lift.shape === 'key' ? -b.lift.amp : b.lift.amp), [255, 255, 160]); }
  for (const z of w.hazards) z.kind === 'salt' ? rect(z.x0, z.y0, z.x1, z.y1, [255, 255, 255]) : rect(z.x0, z.y + z.stamp.high, z.x1, z.y + z.stamp.high + 1, [255, 60, 60]);
  for (const p of w.pads) rect(p.x, p.y - 0.25, p.x + p.len, p.y, [255, 160, 40]);
  for (const c of w.checks) rect(c.x - 0.08, c.y, c.x + 0.08, c.y + 2, [80, 220, 255]);
  for (const l of w.letters) rect(l.x - 0.4, l.y - 0.4, l.x + 0.4, l.y + 0.4, [255, 220, 60]);
  for (const p of track || []) { const h = p.crouched ? TUNE.crouch : TUNE.height; rect(p.x - 0.07, p.y + h / 2 - 0.07, p.x + 0.07, p.y + h / 2 + 0.07, p.hold ? [255, 90, 220] : [120, 255, 200]); if (w.lights) rect(p.x - 0.04, hi - 0.5, p.x + 0.04, hi - 0.1, L[p.lit]); }
  const ppm = `${file}.ppm`; writeFileSync(ppm, Buffer.concat([Buffer.from(`P6\n${W} ${H}\n255\n`), px]));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', ppm, `${file}.png`]);
}

/** Every place where he can stand pushing against a wall too high to crawl: there must be a way on from there. */
function deadEnds(w) {
  const out = [];
  for (const b of w.solids) {
    if (b.kind === 'roof' || b.kind === 'lamp') continue;
    const x = b.x0 - TUNE.width / 2;
    for (const g of w.solids) {
      if (g === b || g.kind === 'roof' || g.kind === 'eraser' || g.kind === 'door' || g.sink >= 0 || g.x1 + TUNE.rear <= x || g.x0 >= x + TUNE.width / 2 || g.y1 > b.y1 - TUNE.ledge) continue;
      const s = { ...spawn(w, 0, 0), x, y: g.y1, ground: g.id, paw: w.chase ? x - w.chase.far : -1e9 };
      s.y = topOf(s, g);
      for (const lit of w.lights ? [0, 1] : [0]) if (g.light < 0 || g.light === lit) if (!solve(w, { from: { ...s, lit }, wantAll: false, until: b.x0 + 3 }).path) out.push(`${b.x0.toFixed(1)}${w.lights ? ` (${lit ? 'moon' : 'sun'})` : ''}`);
    }
  }
  return out;
}

function check(n) {
  const t0 = Date.now(), w = buildLevel(n), info = levelInfo(n), name = `${info.key} ${w.name}`.padEnd(24);
  const all = solve(w), any = all.path ? all : solve(w, { wantAll: false });
  let line = `${name} ${Math.round(w.end)} long `, bad = 0;
  if (w.letters.length !== info.letters.length) { line += `HAS ${w.letters.length} OF ITS ${info.letters.length} KEYS; `; bad++; }
  if (!any.path) { line += `CANNOT BE WON: he gets as far as ${any.farthest.toFixed(1)}`; bad++; }
  else if (!all.path) { line += `won in ${any.time.toFixed(1)} s, but NOT with every key (reached ${all.farthest.toFixed(1)})`; bad++; }
  else line += `won with every key in ${all.time.toFixed(1)} s`;
  if (any.path && !quick) {
    // he may get to a checkpoint with either light on: both must be good
    const from = w.checks.map((_, c) => c).slice(1).filter(c => (w.lights ? [0, 1] : [0]).some(lit => !solve(w, { from: { ...spawn(w, c), lit }, wantAll: false }).path));
    if (from.length) { line += `; STUCK from checkpoint ${from.join(', ')}`; bad++; }
    const traps = deadEnds(w);
    if (traps.length) { line += `; NO WAY OUT in front of the wall at ${traps.join(', ')}`; bad++; }
    const margins = [0.1, 0.2, 0.3, 0.4, 0.5]; let plain = 0, keys = 0, tight = '';
    for (const m of margins) { const r = solve(buildLevel(n, m), { wantAll: false }); if (!r.path) { tight = `, tightest near ${r.farthest.toFixed(0)}`; break; } plain = m; }
    for (const m of margins) { if (m > plain) break; const r = solve(buildLevel(n, m), {}); if (!r.path) { tight = tight || `, tightest with the keys near ${r.farthest.toFixed(0)}`; break; } keys = m; }
    line += `; margin ${plain} (${keys} with the keys${tight})`;
  }
  if (mapDir) draw(w, any.path ? replay(w, any.path).track : null, `${mapDir}/F${n + 1}`);
  return { n, bad, line: `${line}  [${((Date.now() - t0) / 1000).toFixed(1)} s, ${Math.round(any.tried / 1000)}k tried]` };
}

if (!isMainThread) parentPort.on('message', n => parentPort.postMessage(check(n)));
else if (process.argv[1].endsWith('check-levels.mjs')) {
  if (mapDir) mkdirSync(mapDir, { recursive: true });
  const results = [], queue = [...picked];
  await Promise.all(Array.from({ length: Math.min(queue.length, Math.max(1, cpus().length - 2)) }, () => new Promise((done, fail) => {
    const worker = new Worker(new URL(import.meta.url), { argv: process.argv.slice(2) });
    const feed = () => { if (queue.length) worker.postMessage(queue.shift()); else { worker.terminate(); done(); } };
    worker.on('message', r => { results.push(r); feed(); }); worker.on('error', fail); feed();
  })));
  results.sort((a, b) => a.n - b.n).forEach(r => console.log(r.line));
  const bad = results.reduce((t, r) => t + r.bad, 0);
  if (bad) { console.log(`${bad} problem(s)`); process.exit(1); }
}
