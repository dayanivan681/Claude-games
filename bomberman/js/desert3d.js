// ================= DESIERTO in sculpted 3D (WebGL · Three.js) =================
// World 2 built from real models: sandstone posts and frieze, crates of jars and spices, foxes on guard, a camel, a
// buried colossus… sculpted and baked in Blender (tools/desert_kit.py → models/desert-*). This module sets them in
// generated dunes round an oasis and a nomad camp. Same contract as forest3d.js: board3d.js keeps the camera, the
// lights and the decision of when to render, and falls back to its procedural desert if this pack can't be loaded.
//
// Breakable things are wooden crates, everything that stops a blast is stone or cactus.
import * as THREE from '../vendor/three.module.min.js';
import { sheets, unpack, workshop } from './kit3d.js';
import { OBJS, DATA } from '../models/desert-kit.js';

const COLS = 15, ROWS = 13, TAU = Math.PI * 2;
const FILES = { s: ['desert-s-color.webp', 'desert-s-normal.webp'], d: ['desert-d-color.webp', 'desert-d-normal.webp'] };   // static scenery · props the fx layer draws too

// Load the models and their textures; resolves to { makeKit, buildWorld, buildLevel } for board3d.js.
export async function load(T) {
  const sheet = await sheets(FILES);
  return desert(T, unpack({ OBJS, DATA }), sheet);
}

function desert(T, geo, sheet) {
  const { hsh, rng, lin, mixC, inst, put } = T;
  const { V, X, Q, S, M4, C, clamp, smooth, ramp, pal, mesher, leaf, blades, flower, rod, lilyPad, mirror, flagstones, slab, steady, std, centred } = workshop(T);

  // ---------- plants and small things ----------
  const PALM = pal('#2b5a20', '#4f8c2c', '#86b83c', '#d3dc6e'), DRY = pal('#6e4a20', '#b98f4c', '#e6c988'), STRAW = pal('#8a6a30', '#c9a050', '#ecd08a');
  // The head of a palm: fronds that rise, arch and hang, each a spine with folded leaflets; the lowest have dried.
  function palmHead(r) {
    const m = mesher(), at = V(), to = V(), fw = V(), side = V(), up = V(), dir = V(), lit = V(), n = 15, J = 12;
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996 + r() * 0.35, q = i / (n - 1), dry = i < 2, L = (dry ? 0.8 : 1.12) + r() * 0.24, rise = dry ? -0.3 : 0.22 + q * 1.1, sag = 0.74 + 0.22 * q, dx = Math.cos(a), dz = Math.sin(a), cols = dry ? DRY : PALM;
      const spine = (t, o) => o.set(dx * L * t * (1 - 0.22 * q), L * (rise * t - sag * t * t), dz * L * t * (1 - 0.22 * q));
      for (let j = 0; j < J; j++) {
        const t = (j + 0.6) / J; spine(t, at); fw.copy(spine(t + 0.03, to)).sub(at).normalize(); side.crossVectors(fw, up.set(0, 1, 0)).normalize(); up.crossVectors(side, fw);
        lit.set(dx * (0.25 + t * 0.4), 0.9, dz * (0.25 + t * 0.4)).normalize();
        const ln = 0.4 * Math.sin(Math.PI * (0.16 + 0.76 * t)) + 0.05, tone = 0.12 + 0.42 * t + r() * 0.3;
        for (const s of [-1, 1]) { dir.copy(side).multiplyScalar(s * 0.84).addScaledVector(fw, 0.66).addScaledVector(up, -0.2).normalize(); leaf(m, to.copy(at).addScaledVector(dir, ln / 2), dir, up, ln, 0.085, lit, ramp(cols, tone - 0.1), ramp(cols, tone + 0.28), 0.2); }
        spine(t, at); leaf(m, at, fw, up, L / J * 1.35, 0.03, lit, ramp(cols, 0.5), ramp(cols, 0.62), 0.1);
      }
    }
    const date = pal('#6e2c10', '#c2621e', '#eba23c');
    for (let c = 0; c < 4; c++) { const a = c / 4 * TAU + 0.5; for (let i = 0; i < 9; i++) m.add(new THREE.IcosahedronGeometry(0.036, 0), ramp(date, r()), T.mat4(Math.cos(a) * 0.19 + (r() - 0.5) * 0.13, -0.16 - r() * 0.19, Math.sin(a) * 0.19 + (r() - 0.5) * 0.13)); }
    return m.done();
  }
  // Papyrus: stems that open into a burst of threads.
  function papyrus(r) {
    const m = mesher(), g = pal('#3c6e2c', '#6fa03c', '#c3d26a'), up = V(0, 1, 0), at = V(), d = V(), u = V();
    for (let i = 0; i < 7; i++) {
      const x = (r() - 0.5) * 0.34, z = (r() - 0.5) * 0.26, h = 0.5 + r() * 0.42, lx = (r() - 0.5) * 0.16, lz = (r() - 0.5) * 0.16;
      rod(m, V(x, -0.05, z), V(x + lx, h, z + lz), 0.011, g[0], 4);
      for (let k = 0; k < 11; k++) { const a = k * 2.4 + r(), e = 0.25 + r() * 0.75; d.set(Math.cos(a), e, Math.sin(a)).normalize(); u.set(-Math.cos(a) * e, 1, -Math.sin(a) * e).normalize(); leaf(m, at.set(x + lx, h, z + lz).addScaledVector(d, 0.085), d, u, 0.17, 0.022, up, ramp(g, 0.35), ramp(g, 0.7 + r() * 0.3), 0.1); }
    }
    return m.done();
  }
  function agave(r) {
    const m = mesher(), g = pal('#3f7468', '#79ab8d', '#c4dab0'), at = V(), d = V(), u = V(), lit = V();
    for (let i = 0; i < 19; i++) { const a = i * 2.39996, e = 0.12 + i / 19 * 1.5, L = 0.4 - i * 0.008 + r() * 0.05; d.set(Math.cos(a), e, Math.sin(a)).normalize(); u.set(-Math.cos(a) * e, 1, -Math.sin(a) * e).normalize(); lit.set(d.x * 0.5, 0.85, d.z * 0.5).normalize(); leaf(m, at.copy(d).multiplyScalar(L * 0.52), d, u, L, 0.115, lit, ramp(g, 0.12 + r() * 0.2), ramp(g, 0.7 + r() * 0.3), 0.38); }
    return m.done();
  }
  // Prickly pear: flat pads growing out of each other, with fruit along their edges.
  function nopal(r) {
    const m = mesher(), g = pal('#2f7040', '#58a04c', '#9ccb62'), fruit = pal('#c22a4e', '#ff7a5e'), E = new THREE.Euler();
    const pad = (x, y, z, s, ry, rz, depth) => {
      const M = new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(E.set(0, ry, rz, 'YZX')), V(s, s, s));
      m.add(new THREE.SphereGeometry(0.5, 14, 10).scale(0.86, 1, 0.24).translate(0, 0.5, 0), (px, py, pz, nx, ny) => ramp(g, 0.2 + (py - y) / s * 0.4 + ny * 0.2 + (Math.sin(px * 60) * Math.sin(py * 60) > 0.55 ? 0.35 : 0)), M);
      for (let i = 0; i < 3; i++) if (depth < 2 && r() < 0.8) { const a = (i - 1) * 0.55, p = V(Math.sin(a) * 0.45, 0.5 + Math.cos(a) * 0.52, 0).applyMatrix4(M); m.add(new THREE.SphereGeometry(0.045, 7, 6).scale(1, 1.4, 1), ramp(fruit, r()), T.mat4(p.x, p.y, p.z)); }
      if (depth) for (const e of depth > 1 ? [-1, 1] : [r() < 0.5 ? -1 : 1]) { const p = V(e * 0.3, 0.84, 0).applyMatrix4(M); pad(p.x, p.y, p.z, s * (0.7 + r() * 0.12), ry + (r() - 0.5) * 1.1, rz - e * (0.45 + r() * 0.3), depth - 1); }
    };
    pad(0, -0.04, 0, 0.46, 0.2, 0.08, 2); pad(0.2, -0.05, 0.12, 0.34, -0.5, -0.4, 1); return m.done();
  }
  // What a giant left behind: ribs that rise out of the sand on both sides of a buried spine.
  function ribs(r) {
    const m = mesher(), bone = pal('#b99a6c', '#eadbb6', '#fff6de');
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) {
      const k = 0.72 + 0.4 * Math.sin((i + 0.8) / 6.4 * Math.PI), x = i * 0.6 + (r() - 0.5) * 0.05, cut = i === 4 && s > 0 ? 0.55 : 1, curve = new THREE.CatmullRomCurve3([V(x, -0.2, s * 0.62 * k), V(x + 0.03, 0.42 * k, s * 0.84 * k), V(x + 0.1, 1.0 * k, s * 0.72 * k), V(x + 0.2, 1.36 * k, s * 0.2 * k)]);
      const seg = 14, g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curve.getPoints(20).slice(0, Math.round(20 * cut) + 1)), seg, 0.085, 7, false), p = g.attributes.position, c = V();
      for (let j = 0; j <= seg; j++) {   // thick at the root, thin at the tip
        c.set(0, 0, 0); for (let e = 0; e < 7; e++) c.add(X.fromBufferAttribute(p, j * 8 + e)); c.multiplyScalar(1 / 7); const w = (1 - Math.pow(j / seg * cut, 2) * 0.75) * k;
        for (let e = 0; e < 8; e++) { X.fromBufferAttribute(p, j * 8 + e).sub(c).multiplyScalar(w).add(c); p.setXYZ(j * 8 + e, X.x, X.y, X.z); }
      }
      m.add(g, (px, py) => ramp(bone, 0.25 + py * 0.55 + 0.12 * Math.sin(px * 90 + py * 30)));
    }
    return m.done();
  }

  // ---------- the lie of the land ----------
  const curve = pts => new THREE.CatmullRomCurve3(pts.map(([x, z]) => V(x, 0, z)));
  const TRAIL = curve([[7.5, 14], [7.55, 16], [7.3, 18.6], [7.5, 21], [7.9, 23.6], [7.2, 26.4], [7.8, 30], [7.4, 36]]).getSpacedPoints(66);
  const POND = [1.9, 17.75, 4.15, 2.0], HEAD = [10.7, -3.0], TENT = [11.65, 19.2], FIRE = [7.55, 22.7], WATER = -0.2;
  const near = (line, x, z) => { let b = 1e9; for (const p of line) { const dx = p.x - x, dz = p.z - z, d = dx * dx + dz * dz; if (d < b) b = d; } return Math.sqrt(b); };
  const outside = (x, z) => Math.hypot(Math.max(-x, x - COLS, 0), Math.max(-z, z - ROWS, 0));   // distance from the arena
  const noise = (x, z, f, s) => T.vnoise(x * f + 64, z * f + 64, 4096, s);
  const pond = (x, z) => Math.hypot((x - POND[0]) / POND[2], (z - POND[1]) / POND[3]) + (noise(x, z, 0.55, 61) - 0.5) * 0.3;   // 1 at the shore
  const crest = t => { t -= Math.floor(t); return t < 0.7 ? Math.pow(t / 0.7, 1.5) : Math.pow((1 - t) / 0.3, 1.2); };   // a dune cut across: a long back and a steep lee
  const mound = (x, z, cx, cz, s) => Math.exp(-((x - cx) * (x - cx) + (z - cz) * (z - cz)) / (s * s));
  function land(x, z) {
    if (x > 0.5 && x < COLS - 0.5 && z > 0.5 && z < ROWS - 0.5) return -0.4;   // under the arena
    const d = outside(x, z), south = smooth(ROWS - 2, ROWS + 2, z), q = pond(x, z), flat = Math.max(mound(x, z, TENT[0], TENT[1], 2.3), mound(x, z, FIRE[0], FIRE[1], 1.9), 1 - smooth(1, 2.1, near(TRAIL, x, z)) * smooth(0, 1, z - 12));
    // the wind blows from the left: long backs climb to the right and drop behind their crest
    const a = crest((x * 0.92 + z * 0.4 + 3.6 * noise(x, z, 0.15, 7)) / 5.8 + 0.12) * (0.35 + 0.9 * noise(x, z, 0.19, 12)), b = crest((x * 0.8 - z * 0.62 + 1.6 * noise(x, z, 0.35, 8)) / 2.7) * noise(x, z, 0.4, 13);
    const dune = smooth(1.3, 5.5, d) * (a * (1.55 - 1.05 * south) + b * 0.34) * (1 - 0.92 * (z > ROWS ? flat : 0)) * smooth(0.95, 1.7, q);
    const drift = (1 - smooth(0, 0.75, d)) * 0.3 * smooth(0.35, 0.8, noise(x, z, 0.7, 14)), bump = smooth(0.4, 1.4, d) * 0.07 * (noise(x, z, 1.2, 9) - 0.4);   // sand blown against the walls
    return -0.1 + (bump + dune) * smooth(0.9, 1.35, q) + drift + 0.62 * mound(x, z, HEAD[0], HEAD[1], 1.55) * smooth(0.6, 1.8, d) - 0.42 * (1 - smooth(0.62, 1.1, q));
  }

  // ---------- materials and shared geometry ----------
  function rippled() {   // wind ripples that tile: crest lines that wander, split and fade
    const [alb, hgt] = T.paint(512, (u, v, o) => {
      const w = (T.fbm(u * 5, v * 5, 5, 41, 3) - 0.5) * 9 + (T.vnoise(u * 18, v * 18, 18, 42) - 0.5) * 1.8, ph = TAU * (27 * u + 8 * v) + w, amp = smooth(0.4, 0.66, T.fbm(u * 4, v * 4, 4, 43, 2)), h = Math.pow(0.5 + 0.5 * Math.sin(ph + 0.55 * Math.sin(ph)), 1.2);
      const grain = T.vnoise(u * 150, v * 150, 150, 44) - 0.5, soft = T.fbm(u * 7, v * 7, 7, 45, 3), c = 214 + (h - 0.5) * 16 * amp + grain * 18 + (soft - 0.5) * 30; o[0] = Math.min(255, c + 4); o[1] = Math.min(255, c); o[2] = Math.min(255, c - 5); o[3] = 70 + h * 80 * amp + soft * 50 + grain * 14;
    });
    return { map: T.tex(alb, true), normalMap: T.tex(T.normalFrom(hgt, 2.4), false) };
  }
  // The pool's floor: rings of glazed tesserae round a sun.
  function mosaic() {
    const teal = [[22, 118, 130], [36, 150, 152], [92, 196, 184]], gold = [[214, 150, 44], [246, 200, 92]], cream = [[232, 214, 172], [250, 238, 206]], red = [[176, 62, 40], [206, 92, 52]], N = 21;
    const [a, h] = T.paint(512, (u, v, o) => {
      const x = u * 2 - 1, y = v * 2 - 1, d = Math.hypot(x, y), ring = Math.min(N - 1, Math.floor(d * N)), n = Math.max(6, Math.round(TAU * (ring + 0.5))), t = Math.atan2(y, x) / TAU + 1, seg = (t * n) % n, c = Math.floor(seg), f = [d * N - ring, seg - c];
      const mid = (c + 0.5) / n * TAU, q = hsh(ring, c, 7), ray = Math.abs(((mid * 12 / TAU) % 1 + 1) % 1 - 0.5) * 2, wave = Math.sin(mid * 16) * 1.3;
      const kind = ring < 4 ? gold : ring < 9 ? (ray > (ring - 3) / 6.2 ? gold : teal) : ring === 9 ? cream : ring < 15 ? (Math.abs(ring - 12 - wave) < 0.8 ? cream : teal) : ring === 15 ? red : ring === 16 ? cream : ring < 20 ? ((c + ring) % 4 < 2 ? teal : cream) : red;
      const col = kind[(q * kind.length) | 0], edge = Math.min(f[0], 1 - f[0], (f[1] < 0.5 ? f[1] : 1 - f[1]) * (ring + 0.5) / n * TAU), k = smooth(0.02, 0.14, edge), lit = 0.86 + hsh(c, ring, 9) * 0.28;
      for (let i = 0; i < 3; i++) o[i] = Math.min(255, (150 - i * 26) * (1 - k) * 0.6 + col[i] * lit * k); o[3] = 60 + k * 120 + q * 30;
    });
    return { map: T.tex(a, true), normalMap: T.tex(T.normalFrom(h, 2), false) };
  }
  function rugTex() {
    const c = T.cv(256), g = c.getContext('2d'), R = '#a5222e', B = '#1f4f6b', Y = '#e8b04a', K = '#f3e3bd', box = (x, y, w, h, f) => { g.fillStyle = f; g.fillRect(x, y, w, h); };
    box(0, 0, 256, 256, R); box(10, 14, 236, 228, Y); box(14, 20, 228, 216, B);
    for (let i = 0; i < 15; i++) for (const y of [26, 214]) { g.fillStyle = i % 2 ? K : Y; g.beginPath(); g.moveTo(18 + i * 15, y + 16); g.lineTo(25 + i * 15, y); g.lineTo(32 + i * 15, y + 16); g.fill(); }
    box(18, 46, 220, 164, R);
    for (let i = 0; i < 3; i++) for (const [s, f] of [[44, Y], [34, B], [24, K], [14, R]]) { const x = 55 + i * 73, y = 128; g.fillStyle = f; g.beginPath(); g.moveTo(x - s * 0.8, y); g.lineTo(x, y - s * 1.6); g.lineTo(x + s * 0.8, y); g.lineTo(x, y + s * 1.6); g.fill(); }
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${hsh(i, 1, 1) < 0.5 ? '0,0,0' : '255,240,200'},.07)`; g.fillRect(hsh(i, 2, 1) * 256, hsh(i, 3, 1) * 256, 9, 1.4); }
    return T.tex(c, true);
  }
  function makeKit(w) {
    const k = { mats: {}, geo: {}, theme: 'desert', sculpted: true }, Hh = w.scene3d.heights, M = k.mats, G = k.geo;
    M.prop = std(Object.assign({ roughness: 0.88 }, sheet.s)); M.dyn = std(Object.assign({ roughness: 0.8 }, sheet.d)); M.pillar = M.dyn; M.brick = M.dyn;
    M.leaf = steady(std({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide })); M.blade = steady(std({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));
    M.vc = std({ vertexColors: true, roughness: 0.86 }); M.cloth = std({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
    M.sand = std(Object.assign({ vertexColors: true, roughness: 0.96, normalScale: new THREE.Vector2(0.8, 0.8) }, rippled()));
    M.eye = std({ color: lin('#39e0d0'), emissive: lin('#1fd6c4'), emissiveIntensity: 1.9, roughness: 0.2 }); M.coal = std({ color: '#2a0d04', emissive: lin('#ff5a14'), emissiveIntensity: 2.6 });
    const [sa, sh] = T.stoneTex(['#ffffff', '#b4aca0'], 47); M.stone = std({ vertexColors: true, map: T.tex(sa, true), normalMap: T.tex(T.normalFrom(sh, 2.2), false), roughness: 0.88 });
    M.base = std({ color: lin(w.scene3d.base), roughness: 1 }); M.ao = T.aoDecal(0.55); G.ao = T.aoPlane();
    G.pillar = centred(geo.pillarA, Hh.pillar); G.pillars = [G.pillar, centred(geo.pillarB, Hh.pillar), centred(geo.pillarC, Hh.pillar)];
    G.bricks = [centred(geo.crateA, Hh.brick), centred(geo.crateB, Hh.brick)]; G.brick = G.bricks[0];
    k.pickBrick = j => { const q = hsh(j, 7, 3); return [q < 0.52 ? 0 : 1, ((q * 16 | 0) % 4) * Math.PI / 2]; };   // jars or spices, and which way round
    // what flies when a crate breaks: planks, splinters and shards of the jars
    const sp = mesher(), wood = pal('#7a4a20', '#cf9552', '#f7d79c'); sp.add(new THREE.BoxGeometry(0.05, 0.035, 0.28, 1, 1, 2), (x, y, z) => ramp(wood, Math.abs(z) * 5 + y * 4 + 0.2));
    k.pieces = [{ geo: geo.plank, mat: M.dyn, r: 0.05 }, { geo: sp.done(), mat: M.vc, r: 0.02 }, { geo: geo.shard, mat: M.dyn, r: 0.02 }];
    k.debris = [{ logs: 5, chips: 9, shards: 11 }, { logs: 5, chips: 9, powder: ['#d8402a', '#f0b432', '#c4407e', '#2aa7a0'] }];   // jars · spices
    k.lanes = [ROWS + 0.72, -1.55, ROWS + 0.86].map(z => Array.from({ length: 28 }, (_, i) => [i - 6, land(i - 6, z), z]));   // where a tumbleweed rolls by
    // low stand-ins that hide whatever walks behind a post, or rolls behind a brazier
    const oc = mesher(); for (const [y, h, b] of [[-0.05, 0.27, 0.9], [0.17, 0.2, 0.82], [0.36, 0.18, 0.775], [0.49, 0.08, 0.77], [0.56, 0.12, 0.89]]) oc.add(new THREE.BoxGeometry(b, h, b), C.set('#000'), T.mat4(0, y, 0)); G.pillarOcc = oc.done();
    const bo = mesher(); bo.add(new THREE.CylinderGeometry(0.32, 0.2, 0.26, 10), C.set('#000'), T.mat4(0, 0.67, 0)); bo.add(new THREE.CylinderGeometry(0.15, 0.24, 0.56, 6), C.set('#000'), T.mat4(0, 0.27, 0)); G.brazierOcc = bo.done();
    G.heads = [palmHead(rng(21)), palmHead(rng(22))]; G.papyrus = [papyrus(rng(31)), papyrus(rng(32))]; G.agave = agave(rng(41)); G.nopal = [nopal(rng(51)), nopal(rng(57))]; G.ribs = ribs(rng(61));
    G.straw = [0, 1].map(i => { const m = mesher(), q = rng(71 + i); blades(m, q, 15, () => { const a = q() * TAU, d = 0.015 + q() * 0.05; return [Math.cos(a) * d, Math.sin(a) * d]; }, 0.1, 0.17, 0.12, 0.012, STRAW, null); return m.done(); });
    G.grass = (() => { const m = mesher(), q = rng(81); blades(m, q, 17, () => { const a = q() * TAU, d = 0.02 + q() * 0.08; return [Math.cos(a) * d, Math.sin(a) * d]; }, 0.14, 0.2, 0.13, 0.015, PALM, null); return m.done(); })();
    G.pad = lilyPad(); G.lotus = flower(11, 0.085, 0.05, 0.05, 0.75);
    G.eyes = (() => { const m = mesher(); for (const s of [-1, 1]) m.add(new THREE.SphereGeometry(1, 14, 10), C.set('#fff'), T.mat4(s * 0.092, 0.955, 0.243, 0.05, 0.027, 0.03, s * 0.42, 0, s * 0.22)); return m.done(); })();
    G.gaze = (() => {   // the colossus' eyes, set in its leaning visor (the pose it was sculpted in)
      const m = mesher(), tl = -11 * Math.PI / 180, bk = -9 * Math.PI / 180, ct = Math.cos(tl), st = Math.sin(tl), cb = Math.cos(bk), sb = Math.sin(bk), pose = new THREE.Matrix4().makeBasis(V(ct, st, 0), V(-cb * st, cb * ct, sb), V(sb * st, -sb * ct, cb)).setPosition(0, 0.1, 0);
      for (const e of [-1, 1]) m.add(new THREE.CapsuleGeometry(0.06, 0.13, 4, 12), C.set('#fff'), pose.clone().multiply(T.mat4(e * 0.165, 0.505, 0.405, 1.05, 1, 0.75))); return m.done();
    })();
    // broken paving that shows through the sand, one tile each, sinking to one side
    G.relic = [0, 1, 2, 3].map(i => {
      const m = mesher(), q = rng(91 + i), pts = []; for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) if (!(i > 1 && a === 1 && b === i - 2)) pts.push([-0.21 + a * 0.42 + (q() - 0.5) * 0.12, -0.21 + b * 0.42 + (q() - 0.5) * 0.12, [[1, 0, 0.42], [-1, 0, 0.42], [0, 1, 0.42], [0, -1, 0.42]]]);
      flagstones(m, pts, 0.7, 0.03, 0.006, q, pal('#c9a878', '#e6cda0', '#d6b98c')); return m.done().rotateX((q() - 0.5) * 0.05).rotateZ(i % 2 ? 0.035 : -0.035);
    });
    return k;
  }

  // ---------- the land around the arena ----------
  function buildWorld(group, k, w) {   // dressed once: coming back to the desert reuses it
    const b = k.built || (k.built = dress(new THREE.Group(), k, w));
    group.add(b.group); return b;
  }
  const SAND = pal('#b9793c', '#d99c54', '#ecbd78', '#f6d79c');
  function dress(group, k, w) {
    const M = k.mats, G = k.geo, r = rng(5), lamps = [], glints = [], add = (...m) => { group.add(...m); return m[0]; }, fires = k.fires = [];
    const at = (mesh, x, z, s = 1, ry = r() * TAU, col = null, dy = 0, sy = s) => put(mesh, x, land(x, z) + dy, z, s, sy, s, ry, col);
    const lone = (g, mat, x, z, s, ry, dy = 0, rx = 0, rz = 0) => { const m = new THREE.Mesh(g, mat); m.position.set(x, land(x, z) + dy, z); m.rotation.set(rx, ry, rz, 'YXZ'); m.scale.setScalar(s); m.castShadow = m.receiveShadow = true; return add(m); };
    // terrain: dunes, darker in their hollows, and the green ring the oasis keeps alive
    {
      const g = new THREE.PlaneGeometry(46, 55, 184, 220).rotateX(-Math.PI / 2).translate(7.5, 0, 10), p = g.attributes.position, col = new Float32Array(p.count * 3), uv = g.attributes.uv, moss = lin('#7c9440'), damp = lin('#8a6236'), bed = lin('#3f7f6c');
      for (let i = 0; i < p.count; i++) p.setY(i, land(p.getX(i), p.getZ(i)));
      g.computeVertexNormals(); const nr = g.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), q = pond(x, z), y = p.getY(i); uv.setXY(i, x / 4.3, z / 4.3);
        const bend = i % 185 && i % 185 < 184 && i > 184 && i < p.count - 185 ? y - (p.getY(i - 1) + p.getY(i + 1) + p.getY(i - 185) + p.getY(i + 185)) / 4 : 0;   // a crest (+) or a hollow (-)
        const c = ramp(SAND, 0.42 + y * 0.18 + (noise(x, z, 0.5, 3) - 0.5) * 0.4 - Math.max(0, nr.getX(i)) * 0.85 + bend * 5);
        if (q < 1.75) { c.lerp(moss, (1 - smooth(1.12, 1.62 , q + (noise(x, z, 1.4, 63) - 0.5) * 0.5)) * 0.85); c.lerp(damp, 1 - smooth(1.0, 1.2, q)); c.lerp(bed, 1 - smooth(0.75, 1.0, q)); }
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const mesh = add(new THREE.Mesh(g, M.sand)); mesh.castShadow = mesh.receiveShadow = true;
      const far = add(new THREE.Mesh(new THREE.PlaneGeometry(140, 140).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: lin('#d9a05c'), roughness: 1 }))); far.position.set(7.5, -0.6, 6.5);
      const base = add(new THREE.Mesh(new THREE.BoxGeometry(COLS, 0.3, ROWS), M.base)); base.position.set(7.5, -0.32, 6.5); base.receiveShadow = true;
    }
    water(group, k, glints);
    // paving: a walk around the walls, half swallowed by the sand, a trail to the camp and a terrace for the columns
    {
      const pts = [], m = mesher(), step = 0.52;
      for (let z = -1.5; z < ROWS + 1.6; z += step) for (let x = -1.5; x < COLS + 1.6; x += step) {
        const px = x + (r() - 0.5) * 0.24, pz = z + (r() - 0.5) * 0.24, d = outside(px, pz); if (d < 0.1 || d > 1.5 || r() < (d > 1.0 ? 0.5 : 0.12) || noise(px, pz, 0.6, 71) > 0.62) continue;
        pts.push([px, pz, [px < 0 ? [1, 0, 0] : px > COLS ? [-1, 0, -COLS] : null, pz < 0 ? [0, 1, 0] : pz > ROWS ? [0, -1, -ROWS] : null].filter(Boolean)]);
      }
      for (let i = 1; i < TRAIL.length - 1; i++) for (let e = -1; e <= 1; e++) { const p = TRAIL[i], px = p.x + e * 0.46 + (r() - 0.5) * 0.18, pz = p.z + (r() - 0.5) * 0.14; if (outside(px, pz) > 1.6 && pond(px, pz) > 1.2 && Math.hypot(px - FIRE[0], pz - FIRE[1]) > 1.5 && r() > 0.2) pts.push([px, pz, null, land(px, pz) + 0.045]); }
      for (let z = -0.6; z < 10.4; z += 0.62) for (let x = -3.1; x < -1.6; x += 0.62) { const px = x + (r() - 0.5) * 0.12, pz = z + (r() - 0.5) * 0.12; if (r() > 0.22) pts.push([px, pz, null, land(px, pz) + 0.05]); }
      flagstones(m, pts, 0.42, 0.05, -0.066, r, pal('#b08c5c', '#d8bb8a', '#e9d2a4', '#c4a678'));
      const mesh = add(new THREE.Mesh(m.done(), M.stone)); mesh.castShadow = mesh.receiveShadow = true;
    }
    // border wall: painted frieze inside, battlements outside, foxes on guard
    {
      const walls = ['wallA', 'wallB', 'wallC', 'wallD'].map(n => inst(geo[n], M.prop, 60)), fox = inst(geo.fennec, M.prop, 8), eyes = inst(G.eyes, M.eye, 8, false), ao = inst(G.ao, M.ao, 60, false);
      const guard = { '0,0': 0.3, '14,0': -0.3, '0,12': 0.35, '14,12': -0.35, '4,0': 0.08, '10,0': -0.08 };
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        if (x > 0 && y > 0 && x < COLS - 1 && y < ROWS - 1) continue;
        const cx = x + 0.5, cz = y + 0.5, g = guard[x + ',' + y], t = 0.95 + hsh(x, y, 5) * 0.1;
        if (g !== undefined) { put(fox, cx, -0.02, cz, 1, 1, 1, g, C.setRGB(t, t, t)); put(eyes, cx, -0.02, cz, 1, 1, 1, g); glints.push([cx + Math.sin(g) * 0.3, 0.95, cz + 0.3, '#5ff0e0', 0.36, 0.26]); continue; }
        put(walls[(x * 3 + y * 5 + (hsh(x, y, 2) * 2 | 0)) % 4], cx, 0, cz, 1, 1, 1, x === 0 ? Math.PI / 2 : x === COLS - 1 ? -Math.PI / 2 : y === 0 ? 0 : Math.PI, C.setRGB(t, t, t));
      }
      ao.renderOrder = 1;
      for (let x = 1; x < COLS - 1; x++) { put(ao, x + 0.5, 0.03, 0.85, 1.25, 1, 1); put(ao, x + 0.5, 0.03, ROWS - 0.85, 1.25, 1, 1); }
      for (let y = 1; y < ROWS - 1; y++) { put(ao, 0.85, 0.03, y + 0.5, 1, 1, 1.25); put(ao, COLS - 0.85, 0.03, y + 0.5, 1, 1, 1.25); }
      add(...walls, fox, eyes, ao);
    }
    // ruins: the colossus buried to the chin, a colonnade on the left, an obelisk on the right
    {
      const king = lone(geo.colossus, M.prop, HEAD[0], HEAD[1], 1.5, -0.12, -0.5, -0.3), gaze = new THREE.Mesh(G.gaze, M.eye); king.add(gaze);
      for (const e of [-1, 1]) glints.push([HEAD[0] + e * 0.27, land(...HEAD) + 0.75, HEAD[1] + 0.75, '#5ff0e0', 0.7, 0.3]);
      lone(geo.obelisk, M.prop, 17.5, 1.7, 1.18, 0.12, -0.04); glints.push([17.5, 3.0, 1.7, '#ffe9a0', 0.5, 0.5, 1.1]);
      const col = inst(geo.column, M.prop, 14), cap = inst(geo.capital, M.prop, 10);
      for (const [x, z, s, q] of [[-2.35, 0.2, 1.2, 0], [-2.35, 2.9, 1.28, 1], [-2.35, 8.2, 1.15, 3], [6.5, -2.6, 1.2, 2], [8.3, -2.9, 1.05, 1], [17.1, 11.2, 1.1, 2]]) at(col, x, z, s, q * Math.PI / 2 + (r() - 0.5) * 0.1, null, -0.03);
      for (const [x, z, s, rx, ry, rz] of [[-2.0, 5.6, 1.2, 1.25, 0.5, 0], [-1.7, 9.9, 1, 0.3, 1.9, 0.2], [7.4, -1.9, 0.9, 1.35, 2.6, 0], [16.6, 10.0, 0.95, 0.9, 0.2, 0.4]]) { M4.compose(X.set(x, land(x, z) + 0.14 * s, z), Q.setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), S.set(s, s, s)); cap.setMatrixAt(cap.count++, M4); }
      M4.compose(X.set(-2.6, land(-2.6, 6.1) + 0.27, 6.2), Q.setFromEuler(new THREE.Euler(Math.PI / 2, 0.35, 0, 'YXZ')), S.set(1.15, 1.15, 1.15)); col.setMatrixAt(col.count++, M4);   // the one that fell
      add(col, cap); lone(G.ribs, M.vc, 2.75, -1.75, 1.0, 1.25, -0.05);
    }
    // palms: round the oasis and behind the walls
    {
      const trunk = inst(geo.palm, M.prop, 40), heads = G.heads.map(g => inst(g, M.leaf, 30));
      const palm = (x, z, s, a) => { const y = land(x, z), v = (trunk.count & 1), t = 0.9 + r() * 0.25; put(trunk, x, y, z, s, s, s, a, C.setRGB(t, t, t)); put(heads[v], x + 0.5 * s * Math.cos(a), y + 2.16 * s, z - 0.5 * s * Math.sin(a), s * 1.05, s * 1.05, s * 1.05, r() * TAU, C.setRGB(0.95 + r() * 0.2, 1, 0.9)); };
      for (const [x, z, s, a] of [[-2.7, 16.2, 1.25, 0.5], [-3.4, 18.4, 1.45, 2.6], [-1.7, 20.3, 1.3, -0.6], [0.6, 20.7, 1.05, 2.2], [5.2, 20.5, 1.2, 0.9], [-4.6, 14.4, 1.2, 0.2],
        [-2.9, -2.0, 1.3, 2.7], [-1.2, -3.4, 1.45, 0.4], [0.7, -4.4, 1.2, 1.8], [14.0, -2.7, 1.25, 2.4], [15.7, -3.6, 1.45, 0.3], [17.6, -2.3, 1.15, -0.5], [6.6, -5.6, 1.3, 1.2],
        [-4.2, 3.6, 1.35, 2.9], [-3.9, 11.4, 1.3, 0.8], [19.4, 4.9, 1.35, 0.2], [18.9, 12.2, 1.3, 2.7], [16.8, 21.4, 1.35, 2.0], [15.0, 24.8, 1.25, 0.4], [-0.6, 27.4, 1.35, 1.1], [16.6, 28.6, 1.4, 2.8]]) palm(x, z, s, a);
      add(trunk, ...heads);
    }
    // everything small: cacti, agaves, rocks, jars, dry grass; reeds and flowers by the water
    {
      const sag = inst(geo.saguaro, M.prop, 16), nop = G.nopal.map(g => inst(g, M.vc, 14)), aga = inst(G.agave, M.leaf, 40), strata = inst(geo.strata, M.prop, 16), rock = inst(geo.rocks, M.prop, 60), jar = inst(geo.jar, M.prop, 24), straw = G.straw.map(g => inst(g, M.blade, 500)), grass = inst(G.grass, M.leaf, 260), reed = G.papyrus.map(g => inst(g, M.leaf, 40)), pads = inst(G.pad, M.leaf, 60, false), lotus = inst(G.lotus, M.leaf, 24, false);
      const free = (x, z, m) => outside(x, z) > m && pond(x, z) > 1.3 && near(TRAIL, x, z) > 0.9 && Math.hypot(x - TENT[0], z - TENT[1]) > 2.4 && Math.hypot(x - FIRE[0], z - FIRE[1]) > 1.6 && Math.hypot(x - HEAD[0], z - HEAD[1]) > 1.9;
      for (const [x, z, s] of [[17.0, 5.9, 1.15], [18.4, 8.9, 1.35], [-3.6, 6.0, 1.25], [12.9, -1.9, 0.9], [2.6, 24.9, 1.3], [12.6, 26.4, 1.35], [20.4, 1.2, 1.2], [5.6, 29.0, 1.2]]) at(sag, x, z, s, r() * TAU, null, -0.04);
      for (const [x, z, s, v] of [[16.7, 3.9, 1.05, 0], [-1.9, 11.9, 1.1, 1], [4.9, -1.7, 0.9, 1], [14.2, 14.9, 1.15, 0], [10.5, 23.9, 1.2, 1], [3.9, 22.4, 1.2, 0], [16.9, 16.4, 1.3, 1], [9.6, 28.6, 1.25, 0]]) at(nop[v], x, z, s, (r() - 0.5) * 1.1);
      for (const [x, z, s] of [[-3.3, 9.6, 1.35], [17.5, 7.4, 1.2], [13.0, 15.6, 0.9], [15.4, 18.4, 1.3], [5.0, 26.2, 1.35], [11.0, 30.2, 1.4], [-3.4, -4.1, 1.5], [4.7, -5.6, 1.6], [13.6, -5.4, 1.7], [18.4, 14.6, 1.4], [8.9, 26.0, 0.9]]) at(strata, x, z, s, r() * TAU, null, -0.06);
      for (const [x, z, s, tip] of [[16.3, 7.2, 1, 0], [16.75, 7.55, 0.8, 0], [-1.35, 3.9, 0.95, 0], [-1.5, 1.3, 0.9, 0], [9.3, 17.75, 1.0, 0], [9.62, 18.2, 0.78, 0], [13.75, 21.0, 1, 0], [14.15, 20.5, 0.8, 0], [9.2, -1.45, 0.85, 0], [8.9, 21.3, 0.8, 0]]) at(jar, x, z, s, r() * TAU, null, -0.02 - tip);
      for (let i = 0; i < 260 && aga.count < 34; i++) { const x = -5 + r() * 25, z = -5 + r() * 36; if (free(x, z, 1.5)) at(aga, x, z, 0.75 + r() * 0.6, r() * TAU, C.setRGB(0.95 + r() * 0.15, 1, 0.95)); }
      for (let i = 0; i < 260 && rock.count < 56; i++) { const x = -5 + r() * 25, z = -5 + r() * 36; if (free(x, z, 0.45)) at(rock, x, z, 0.5 + r() * 0.7, r() * TAU, null, -0.03); }
      for (let i = 0; i < 1500 && straw[0].count + straw[1].count < 620; i++) { const x = -6 + r() * 27, z = -6 + r() * 38; if (noise(x, z, 0.8, 91) < 0.5 || !free(x, z, 0.3)) continue; const t = 0.85 + r() * 0.3; at(straw[i & 1], x, z, 0.8 + r() * 0.8, r() * TAU, C.setRGB(t, t, t * 0.95), -0.01); }
      for (let i = 0; i < 900; i++) {   // the shore: grass, papyrus, then lilies on the water
        const a = r() * TAU, e = 0.4 + r() * 1.25, x = POND[0] + Math.cos(a) * POND[2] * e, z = POND[1] + Math.sin(a) * POND[3] * e, q = pond(x, z); if (outside(x, z) < 0.5 || near(TRAIL, x, z) < 0.8) continue;
        if (q > 1.06 && q < 1.55) { if (r() < 0.75) at(grass, x, z, 0.8 + r() * 0.7, r() * TAU, C.setRGB(0.95 + r() * 0.25, 1, 0.8)); }
        else if (q > 0.86 && q <= 1.06 && r() < 0.42 && reed[0].count + reed[1].count < 46 && (z > POND[1] + 0.3 || x < 0.4 || r() < 0.3)) at(reed[i & 1], x, z, 0.85 + r() * 0.5, r() * TAU, null, 0.03);
        else if (q > 0.45 && q < 0.84 && noise(x, z, 0.9, 65) > 0.52 && pads.count < 46) { const s = 0.9 + r() * 0.9; put(pads, x, WATER + 0.012, z, s, 1, s, r() * TAU); if (r() < 0.28) put(lotus, x + 0.05, WATER, z + 0.04, 1.35, 1.35, 1.35, r() * 6, C.setRGB(1, 0.5 + r() * 0.2, 0.72)); }
      }
      add(sag, ...nop, aga, strata, rock, jar, ...straw, grass, ...reed, pads, lotus);
      lone(geo.camel, M.prop, 11.3, 15.75, 1.1, Math.PI + 0.45, -0.03);
    }
    camp(group, k, fires);
    // braziers along the walls, each with its flame (drawn by the fx layer) and a warm light
    {
      k.posts = []; const post = inst(geo.brazier, M.prop, 10), coal = inst(new THREE.SphereGeometry(0.2, 12, 6).scale(1, 0.3, 1), M.coal, 10, false), L = w.scene3d.lamp;
      for (const [x, z, s] of [[-0.95, 3.5, 1.1], [-0.95, 9.5, 1.1], [COLS + 0.95, 3.5, 1.1], [COLS + 0.95, 9.5, 1.1], [2.5, -0.95, 1.1], [12.5, -0.95, 1.1], [5.9, 14.5, 1.0], [9.1, 14.5, 1.0]]) {
        const y = land(x, z) - 0.02; put(post, x, y, z, s, s, s, (hsh(x, z, 3) * 4 | 0) * Math.PI / 2); k.posts.push(T.mat4(x, y, z, s, s, s)); put(coal, x, y + 0.735 * s, z, s, s, s);
        const pl = new THREE.PointLight(lin(L.color), L.intensity, L.distance, 1.6); pl.position.set(x, y + 1.4 * s, z + 0.35); add(pl); lamps.push(V(x, y + 0.95 * s, z)); fires.push([x, y + 0.78 * s, z, 0.2 * s, 1]);
      }
      add(post, coal);
    }
    return { group, lamps, glints };
  }

  // The nomads' camp: a long tent on two poles, a rug with cushions, and a fire on the trail.
  function camp(group, k, fires) {
    const m = mesher(), r = rng(17), W = 1.95, D = 1.3, P = V(), du = V(), dv = V(), nn = V(), cream = lin('#f0e0b8'), wine = lin('#a62a30'), teal = lin('#1f8a88'), ochre = lin('#e0a03a'), pole = lin('#6e4a28'), rope = lin('#dcc894'), up = V(0, 1, 0);
    // the canvas: hung from two peaks, tied out at its edges; low behind, open in front. u, v from -1 to 1
    const peak = (u, v, pu) => Math.pow(clamp(1 - Math.hypot((u - pu) * W, (v + 0.1) * D) / 1.7), 1.7);
    const cloth = (u, v, o) => { const a = peak(u, v, -0.42), b = peak(u, v, 0.42), e = 0.3 + 0.62 * smooth(-1, 0.9, v) - 0.05 * Math.pow(Math.sin(u * Math.PI * 1.5), 2) * v * v, h = Math.max(a, b) + 0.35 * Math.min(a, b) + 0.014 * Math.sin(u * 26) * (0.4 + 0.6 * Math.abs(v)); return o.set(u * W * (1 - 0.06 * v * v), e + (1.72 - e) * Math.min(1, h), v * D * (1 - 0.07 * u * u)); };
    const bands = [wine, wine, cream, teal, cream, wine, wine, wine, cream, ochre, cream, wine, wine, wine, cream, teal, cream, wine, wine], nb = bands.length, nu = 60;
    for (let b = 0; b < nb; b++) {
      const id = []; for (let e = 0; e < 2; e++) for (let i = 0; i <= nu; i++) { const u = i / nu * 2 - 1, v = (b + e) / nb * 2 - 1; cloth(u, v, P); cloth(u + 0.01, v, du).sub(P); cloth(u, v + 0.01, dv).sub(P); nn.crossVectors(dv, du).normalize(); if (nn.y < 0) nn.negate(); id.push(m.v(P, nn, bands[b], 0.84 + 0.16 * P.y / 1.7 + 0.07 * Math.sin(u * 26 + 0.8))); }
      for (let i = 0; i < nu; i++) { const a = i, c = i + nu + 1; m.t(id[a], id[c], id[a + 1], id[a + 1], id[c], id[c + 1]); }
    }
    const tri = (a, b, c, n, col, ka = 1) => m.t(m.v(a, n, col, ka), m.v(b, n, col, ka), m.v(c, n, col, ka * 0.85));
    for (let i = 0; i < 17; i++) { const u0 = i / 17 * 2 - 1, u1 = (i + 1) / 17 * 2 - 1, a = cloth(u0, 1, V()).clone(), b = cloth(u1, 1, V()).clone(), c = a.clone().add(b).multiplyScalar(0.5).add(V(0, -0.2, 0.03)); tri(a, c, b, V(0, 0.55, 1).normalize(), i % 2 ? cream : teal); }   // the fringe
    for (const s of [-1, 1]) { const a = cloth(s, -1, V()).clone(), b = cloth(s, 1, V()).clone(), n = V(s, 0.2, 0.2).normalize(), foot = V(s * W * 1.02, 0, -D), foot2 = V(s * W * 1.02, 0, 0.35); m.t(m.v(a, n, wine, 0.8), m.v(cloth(s, 0, V()), n, wine, 0.85), m.v(foot, n, wine, 0.6), m.v(cloth(s, 0, V()), n, wine, 0.85), m.v(foot2, n, wine, 0.6), m.v(foot, n, wine, 0.6)); rod(m, V(s * W * 0.94, 0, D), b, 0.035, pole); rod(m, b, V(s * (W + 0.75), 0, D + 0.7), 0.012, rope); rod(m, V(s * (W + 0.75), -0.05, D + 0.7), V(s * (W + 0.8), 0.13, D + 0.74), 0.024, pole); }
    { const a = cloth(-1, -1, V()).clone(), b = cloth(1, -1, V()).clone(), n = V(0, 0.2, 1); m.t(m.v(a, n, wine, 0.35), m.v(b, n, wine, 0.35), m.v(V(-W, 0, -D), n, wine, 0.25), m.v(b, n, wine, 0.35), m.v(V(W, 0, -D), n, wine, 0.25), m.v(V(-W, 0, -D), n, wine, 0.25)); }
    for (const s of [-0.42, 0.42]) { rod(m, V(s * W, 0, -0.13), V(s * W, 1.95, -0.13), 0.034, pole); m.add(new THREE.SphereGeometry(0.06, 10, 8), ochre, T.mat4(s * W, 1.97, -0.13)); const f = V(s * W, 1.93, -0.13); m.t(m.v(f, up, ochre), m.v(V(f.x + 0.46, 1.79, f.z + 0.05), up, wine), m.v(V(f.x, 1.66, f.z), up, ochre)); }
    const tent = new THREE.Mesh(m.done(), k.mats.cloth); tent.position.set(TENT[0], land(...TENT) - 0.02, TENT[1]); tent.rotation.y = -0.14; tent.castShadow = tent.receiveShadow = true; group.add(tent);
    // rug, cushions and a brass tray with its pot
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.15, 8, 6).rotateX(-Math.PI / 2), std({ map: rugTex(), roughness: 1 })), rx = 9.1, rz = 19.75; { const p = rug.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, 0.03 + 0.012 * Math.sin(p.getX(i) * 7 + p.getZ(i) * 5)); rug.geometry.computeVertexNormals(); }
    rug.position.set(rx, land(rx, rz) + 0.02, rz); rug.rotation.y = 0.16; rug.receiveShadow = true; group.add(rug);
    const f = mesher(), pillow = (x, z, a, col, trim) => { const y = land(x, z) + 0.13; f.add(new THREE.SphereGeometry(1, 16, 10), (px, py, pz, nx, ny, nz) => (Math.abs(ny) < 0.16 ? trim : col).clone().multiplyScalar(0.82 + 0.25 * ny), new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromAxisAngle(up, a), V(0.25, 0.105, 0.19))); };
    pillow(8.3, 19.3, 0.5, teal, ochre); pillow(8.9, 19.1, 0.1, ochre, wine); pillow(9.85, 20.15, 1.2, wine, ochre);
    const brass = pal('#8a5a1c', '#e2a83e', '#ffe39a'), ty = land(rx, rz) + 0.05; f.add(new THREE.CylinderGeometry(0.2, 0.17, 0.03, 20), brass[1], T.mat4(9.17, ty + 0.02, 19.78)); f.add(new THREE.SphereGeometry(0.085, 14, 10), (x, y) => ramp(brass, 0.2 + (y - ty) * 4), T.mat4(9.17, ty + 0.12, 19.78, 1, 1.05, 1)); f.add(new THREE.ConeGeometry(0.045, 0.1, 12), brass[2], T.mat4(9.17, ty + 0.25, 19.78)); rod(f, V(9.23, ty + 0.1, 19.8), V(9.33, ty + 0.19, 19.84), 0.012, brass[1]);
    // fire: stones, charred ground, crossed sticks over the embers
    const [fx, fz] = FIRE, fy = land(fx, fz), grey = pal('#8a6f50', '#c9ab7c'), soot = lin('#2a1a10');
    f.add(new THREE.CircleGeometry(0.42, 20).rotateX(-Math.PI / 2), (x, y, z) => mixC(soot, lin('#8a6238'), Math.hypot(x - fx, z - fz) * 2.2), T.mat4(fx, fy + 0.03, fz));
    for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + r() * 0.2, c = ramp(grey, r()), s = 0.11 + r() * 0.04; f.add(new THREE.IcosahedronGeometry(s, 1), (x, y) => c.clone().multiplyScalar(0.75 + (y - fy) * 2), T.mat4(fx + Math.cos(a) * 0.45, fy + 0.05, fz + Math.sin(a) * 0.45, 1.15, 0.8, 1, r() * 6)); }
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.4; rod(f, V(fx + Math.cos(a) * 0.3, fy + 0.04, fz + Math.sin(a) * 0.3), V(fx - Math.cos(a) * 0.05, fy + 0.36, fz - Math.sin(a) * 0.05), 0.032, lin('#5a3418')); }
    for (const [x, z, a] of [[5.95, 23.1, -0.75], [8.2, 24.35, 0.55]]) { const log = new THREE.Mesh(geo.palm, k.mats.prop); log.position.set(x, land(x, z) + 0.07, z); log.rotation.set(0, a, -1.17, 'YXZ'); log.scale.set(0.95, 0.5, 0.95); log.castShadow = log.receiveShadow = true; group.add(log); }   // seats: two lengths of palm trunk
    const bits = new THREE.Mesh(f.done(), k.mats.vc); bits.castShadow = bits.receiveShadow = true;
    const embers = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 6).scale(1, 0.35, 1), k.mats.coal); embers.position.set(fx, fy + 0.04, fz);
    const glow = new THREE.PointLight(lin('#ff8a3a'), 9, 5.5, 1.5); glow.position.set(fx, fy + 0.7, fz); group.add(bits, embers, glow); fires.push([fx, fy + 0.16, fz, 0.24]);
  }

  // ---------- water ----------
  function waterMat(k, opacity, repeat) {
    const M = k.mats; M.sky = M.sky || mirror([0.5, 0.3, 0.12], [1.5, 1.05, 0.62], [0.32, 0.72, 1.2]);
    const [alb, hgt] = k.ripple || (k.ripple = T.paint(256, (u, v, o) => { const q = T.fbm(u * 5 + 0.3 * Math.sin(v * TAU), v * 5, 5, 17, 3), line = Math.pow(1 - Math.abs(q * 2 - 1), 4), c = 196 + line * 34; o[0] = c; o[1] = Math.min(255, c + 12); o[2] = Math.min(255, c + 14); o[3] = 110 + q * 90; }));
    return new THREE.MeshStandardMaterial({ vertexColors: true, map: T.tex(alb, true, repeat), normalMap: T.tex(T.normalFrom(hgt, 1.5), false, repeat), normalScale: new THREE.Vector2(0.45, 0.45), roughness: 0.06, metalness: 0.1, envMap: M.sky, envMapIntensity: 0.8, transparent: true, opacity });
  }
  // A sheet of water in rings: `edge(angle)` gives its rim, `tone(t)` its colour from the middle (0) to the rim (1),
  // `soft` how much of it thins out toward the shore.
  function sheetOf(cx, cz, y, edge, tone, soft = 0, rings = 8, n = 56) {
    const p = [], c = [], uv = [], ix = [];
    for (let i = 0; i <= rings; i++) for (let j = 0; j < n; j++) { const a = j / n * TAU, [ex, ez] = edge(a), t = i / rings, x = cx + ex * t, z = cz + ez * t, q = tone(t); p.push(x, y, z); c.push(q.r, q.g, q.b, soft ? 1 - smooth(1 - soft, 1, t) : 1); uv.push(x / 3, z / 3); if (i < rings) { const o = i * n + j, e = i * n + (j + 1) % n; ix.push(o, e, o + n, e, e + n, o + n); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
  }
  function water(group, k, glints) {
    const edge = a => { let e = 1.1; for (let i = 0; i < 12; i++) e += (1.0 - pond(POND[0] + Math.cos(a) * POND[2] * e, POND[1] + Math.sin(a) * POND[3] * e)) * 0.7; e += 0.05; return [Math.cos(a) * POND[2] * e, Math.sin(a) * POND[3] * e]; }, tones = pal('#0f6f86', '#1b93a0', '#4fc0b4', '#b9e6c8');
    const g = sheetOf(POND[0], POND[1], WATER, edge, t => ramp(tones, t * t), 0.16); if (g.attributes.normal.getY(0) < 0) flip(g);
    const mesh = new THREE.Mesh(g, waterMat(k, 0.9, 1)); mesh.receiveShadow = true; group.add(mesh); k.geo.flowPond = ripples([[POND[0], POND[1], WATER + 0.006, edge, 0.8]]);
    for (let i = 0; i < 34; i++) { const a = hsh(i, 1, 9) * TAU, e = Math.sqrt(hsh(i, 2, 9)) * 0.86; glints.push([POND[0] + Math.cos(a) * POND[2] * e, WATER + 0.02, POND[1] + Math.sin(a) * POND[3] * e, '#f4fff4', 0.17, 0.9, 1.3 + hsh(i, 3, 9) * 2]); }
  }
  const flip = g => { const a = g.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 1]; a[i + 1] = t; } g.computeVertexNormals(); };
  // What the fx layer sets in motion on the water: [across, along, strength] per vertex, fading at the rim.
  function ripples(sheets) {
    const p = [], f = [], ix = [], n = 40, rings = 6;
    for (const [cx, cz, y, edge, k] of sheets) { const o0 = p.length / 3; for (let i = 0; i <= rings; i++) for (let j = 0; j < n; j++) { const a = j / n * TAU, [ex, ez] = edge(a), t = i / rings, x = cx + ex * t, z = cz + ez * t; p.push(x, y, z); f.push(x * 1.7, z * 2.6, k * (1 - smooth(0.6, 1, t))); if (i < rings) { const o = o0 + i * n + j, e = o0 + i * n + (j + 1) % n; ix.push(o, e, o + n, e, e + n, o + n); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('flow', new THREE.Float32BufferAttribute(f, 3)); g.setIndex(ix); g.userData.drift = 0.14; return g;
  }

  // ---------- the arena for one level: sand, paving, carved posts and natural obstacles ----------
  const FN = 12, CHECK = [pal('#bd7f42', '#cf9554'), pal('#dda762', '#ecbf7e')];   // the sand's steps per tile, and the two tones of its tiles
  function buildLevel(group, st, k, w) {
    const { cols, rows, grid, HARD } = st, n = cols * rows, M = k.mats, G = k.geo, pl = st.plan, Hh = w.scene3d.heights;
    const skin = j => (pl && pl.skins[j]) || 'pillar', paved = (x, y) => !!pl && pl.decals[y * cols + x] === 'paving', hard = (x, y) => grid[y * cols + x] === HARD, occ = { post: [], cactus: [], rock: [] };
    const cells = []; for (let y = 1; y < rows - 1; y++) for (let x = 1; x < cols - 1; x++) if (paved(x, y)) cells.push([x, y]);
    const mid = cells.length ? [cells.reduce((s, c) => s + c[0] + 0.5, 0) / cells.length, cells.reduce((s, c) => s + c[1] + 0.5, 0) / cells.length] : null;
    // sand: one sheet, heaped against whatever stands in it and scooped out for the pool
    {
      const g = G.sand || (G.sand = new THREE.PlaneGeometry(13, 11, 13 * FN, 11 * FN).rotateX(-Math.PI / 2).translate(7.5, 0, 6.5)), p = g.attributes.position, uv = g.attributes.uv, col = g.attributes.color || g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.count * 3), 3)).attributes.color;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), cx = Math.min(cols - 2, Math.max(1, x | 0)), cz = Math.min(rows - 2, Math.max(1, z | 0)); let d = 9;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (hard(cx + a, cz + b)) { const s = skin((cz + b) * cols + cx + a), ex = Math.abs(x - cx - a - 0.5), ez = Math.abs(z - cz - b - 0.5); d = Math.min(d, s === 'pillar' || s === 'wall' ? Math.hypot(Math.max(ex - 0.45, 0), Math.max(ez - 0.45, 0)) : Math.max(0, Math.hypot(ex, ez) - 0.36)); }
        const heap = Math.pow(clamp(1 - d / (0.09 + 0.27 * noise(x, z, 1.4, 81))), 1.5) * (0.05 + 0.13 * smooth(0.2, 0.9, noise(x, z, 0.8, 82))), tile = paved(cx, cz) && Math.abs(x - mid[0]) < 2.5 && Math.abs(z - mid[1]) < 2.5;
        let y = -0.014 + (noise(x, z, 2.1, 83) - 0.5) * 0.014 + heap; if (tile) y = -0.05 + 0.07 * smooth(0.52, 0.8, noise(x, z, 1.1, 84)) + heap;
        if (mid && Math.hypot(x - mid[0], z - mid[1]) < 1.7) y = -0.16;
        p.setY(i, y); uv.setXY(i, x / 4.3, z / 4.3);
        const wx = x + (noise(x, z, 3.1, 31) - 0.5) * 0.12, wz = z + (noise(x, z, 3.1, 32) - 0.5) * 0.12, odd = (Math.floor(wx) + Math.floor(wz)) & 1, e = Math.min(Math.abs(wx - Math.round(wx)), Math.abs(wz - Math.round(wz))), t = noise(x, z, 0.9, 33) * 0.8 + heap * 3;
        const c = ramp(CHECK[odd], t).lerp(ramp(CHECK[1 - odd], t), 0.5 * (1 - smooth(0, 0.09, e))), s = 0.72 + 0.28 * smooth(0, 0.26, d + heap); col.setXYZ(i, c.r * s, c.g * s, c.b * s);
      }
      p.needsUpdate = uv.needsUpdate = col.needsUpdate = true; g.computeVertexNormals(); g.attributes.normal.needsUpdate = true;
      const floor = new THREE.Mesh(g, M.sand); floor.receiveShadow = true; group.add(floor);
    }
    const posts = G.pillars.map((g, i) => inst(g, i ? M.prop : M.dyn, n)), ao = inst(G.ao, M.ao, n, false), cactus = inst(geo.cactus, M.prop, 16), rock = inst(geo.strata, M.prop, 16), relics = G.relic.map(g => inst(g, M.stone, 24, false)), straw = G.straw.map(g => inst(g, M.blade, 40, false)), peb = inst(geo.rocks, M.prop, 40, false); ao.renderOrder = 1;
    for (let y = 1; y < rows - 1; y++) for (let x = 1; x < cols - 1; x++) {
      const j = y * cols + x, cx = x + 0.5, cz = y + 0.5;
      if (!hard(x, y)) {
        if (paved(x, y)) continue;
        if (hsh(x, y, 21) < 0.13) put(relics[(hsh(x, y, 22) * 4) | 0], cx, -0.002, cz, 1, 1, 1, ((hsh(x, y, 23) * 4) | 0) * Math.PI / 2);
        else if (hsh(x, y, 24) < 0.14) put(peb, x + 0.2 + hsh(x, y, 25) * 0.6, -0.02, y + 0.2 + hsh(x, y, 26) * 0.6, 0.24, 0.2, 0.24, hsh(x, y, 27) * 6);
        continue;
      }
      const s = skin(j), ry = hsh(x, y, 3) * TAU, big = s === 'pillar' ? 1.42 : 1.25; put(ao, cx, 0.03, cz, big, 1, big);
      if (s === 'pillar') {
        const v = [0, 1, 2, 1, 2][(x * 7 + y * 3 + (hsh(x, y, 6) * 3 | 0)) % 5], t = 1.3 + hsh(x, y, 5) * 0.12, q = ((hsh(x, y, 4) * 4) | 0) * Math.PI / 2;
        put(posts[v], cx, Hh.pillar / 2, cz, 1, 1, 1, q, C.setRGB(t, t * 0.97, t * 0.9)); occ.post.push([cx, cz, q]);
        if (hsh(x, y, 12) < 0.26) { const e = hsh(x, y, 13) < 0.5 ? -1 : 1; put(straw[x & 1], cx + e * 0.45, 0, cz + 0.42, 0.8, 0.7, 0.8, ry); }
      } else if (s === 'rock') { put(rock, cx, -0.02, cz, 1, 1, 1, ry); occ.rock.push([cx, cz, ry]); } else { put(cactus, cx, 0, cz, 1, 1, 1, ry); occ.cactus.push([cx, cz, ry]); }
    }
    group.add(...posts, ao, cactus, rock, ...relics, ...straw, peb);
    k.flow = G.flowPond; k.sparkle = [];
    if (mid) plaza(group, cells, mid, k);
    const list = (g, a, s = 0.985) => [g, a.map(([x, z, ry]) => T.mat4(x, 0, z, s, s, s, ry))];
    k.occluders = [[G.brazierOcc, k.posts], list(G.pillarOcc, occ.post, 1), list(geo.cactus, occ.cactus), list(geo.strata, occ.rock)];
    return { pillars: posts[0], hardAo: ao, glints: k.sparkle };
  }
  // The plaza: sandstone paving round a shallow pool with a mosaic floor; it is walked through like any tile.
  function plaza(group, cells, [cx, cz], k) {
    const M = k.mats, G = k.geo, R = 1.84, m = mesher(), r = rng(77), tones = pal('#c7a472', '#e2c692', '#f0dcb0', '#d2b484');
    for (const [x, y] of cells) {
      const pts = [];
      for (let i = 0; i < 4; i++) {
        const px = x + 0.26 + (i & 1) * 0.48 + (r() - 0.5) * 0.2, pz = y + 0.26 + (i >> 1) * 0.48 + (r() - 0.5) * 0.2, d = Math.hypot(px - cx, pz - cz); if (d < R + 0.06) continue;
        pts.push([px, pz, [[1, 0, x + 1], [-1, 0, -x], [0, 1, y + 1], [0, -1, -y], [(cx - px) / d, (cz - pz) / d, (cx * (cx - px) + cz * (cz - pz)) / d - R]]]);
      }
      flagstones(m, pts, 0.7, 0.04, 0.004, r, tones);
    }
    const n = 20, ra = 1.54, rim = pal('#fbeccb', '#ecd6a8'), glaze = lin('#16908c');   // the coping: dressed blocks and a glazed line
    for (let i = 0; i < n; i++) { const g = 0.014, a0 = i / n * TAU + g, a1 = (i + 1) / n * TAU - g, p = []; for (let q = 0; q <= 3; q++) { const a = a0 + (a1 - a0) * q / 3; p.push([cx + Math.cos(a) * (R - 0.02), cz + Math.sin(a) * (R - 0.02)]); } for (let q = 3; q >= 0; q--) { const a = a0 + (a1 - a0) * q / 3; p.push([cx + Math.cos(a) * ra, cz + Math.sin(a) * ra]); } slab(m, p, 0.014, rim[i & 1], r, 1); }
    m.add(new THREE.RingGeometry(ra - 0.045, ra + 0.012, 72).rotateX(-Math.PI / 2), glaze, T.mat4(cx, 0.004, cz));
    const mesh = new THREE.Mesh(m.done(), M.stone); mesh.userData.once = true; mesh.receiveShadow = true; group.add(mesh);
    M.mosaic = M.mosaic || std(Object.assign({ roughness: 0.4 }, mosaic())); G.tiles = G.tiles || new THREE.CircleGeometry(1.64, 48).rotateX(-Math.PI / 2);
    const bed = new THREE.Mesh(G.tiles, M.mosaic); bed.position.set(cx, -0.085, cz); bed.receiveShadow = true; group.add(bed);
    const edge = a => [Math.cos(a) * 1.6, Math.sin(a) * 1.6];
    if (!G.pool) { const tone = pal('#2fa7ae', '#58c4bf', '#a5e6d6'); G.pool = sheetOf(0, 0, 0, edge, t => ramp(tone, t * t), 0, 4, 48); if (G.pool.attributes.normal.getY(0) < 0) flip(G.pool); M.pool = waterMat(k, 0.3, 1); M.pool.envMapIntensity = 0.45; }
    const pool = new THREE.Mesh(G.pool, M.pool); pool.position.set(cx, -0.012, cz); pool.receiveShadow = true; group.add(pool);
    const pads = inst(G.pad, M.leaf, 12, false), lotus = inst(G.lotus, M.leaf, 6, false);
    for (let i = 0; i < 9; i++) { const a = (i * 0.7 + (i / 3 | 0) * 4.4) % TAU, d = 1.24 + hsh(i, 4, 4) * 0.16, s = 0.8 + hsh(i, 5, 4) * 0.5; put(pads, cx + Math.cos(a) * d, -0.004, cz + Math.sin(a) * d, s, 1, s, i * 2); if (i % 3 === 1) put(lotus, cx + Math.cos(a) * d, -0.02, cz + Math.sin(a) * d, 1.1, 0.8, 1.1, i, C.setRGB(1, 0.6, 0.78)); }
    group.add(pads, lotus);
    k.flow = G.flowBoth = G.flowBoth || (() => { const a = G.flowPond, b = ripples([[cx, cz, -0.006, edge, 0.55]]), o = a.attributes.position.count, g = new THREE.BufferGeometry(); for (const t of ['position', 'flow']) g.setAttribute(t, new THREE.Float32BufferAttribute([...a.attributes[t].array, ...b.attributes[t].array], 3)); g.setIndex([...a.index.array, ...Array.from(b.index.array, i => i + o)]); g.userData.drift = a.userData.drift; return g; })();
    for (let i = 0; i < 14; i++) { const a = hsh(i, 1, 19) * TAU, e = Math.sqrt(hsh(i, 2, 19)) * 1.4; k.sparkle.push([cx + Math.cos(a) * e, 0.0, cz + Math.sin(a) * e, '#f4fff4', 0.15, 0.85, 1.4 + hsh(i, 3, 19) * 2]); }
  }
  return { makeKit, buildWorld, buildLevel };
}
