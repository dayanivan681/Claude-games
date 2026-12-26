// ================= NIEVE in sculpted 3D (WebGL · Three.js) =================
// World 3 built from real models: ramparts and posts of dark slate with signs that shine like ice, blocks sawn from the
// lake with something caught inside, walruses on guard, a mammoth the glacier kept… sculpted and baked in Blender
// (tools/snow_kit.py → models/snow-*). This module sets them in generated snowdrifts round a frozen lake, where a
// longship is held fast, and a cabin with its fire lit. Same contract as forest3d.js: board3d.js keeps the camera, the
// lights and the decision of when to render, and falls back to its procedural snowfield if this pack can't be loaded.
//
// Breakable things are blue ice, everything that stops a blast is slate, rock or a snowman.
import * as THREE from '../vendor/three.module.min.js';
import { sheets, unpack, workshop } from './kit3d.js';
import { OBJS, DATA } from '../models/snow-kit.js';

const COLS = 15, ROWS = 13, TAU = Math.PI * 2;
const FILES = { s: ['snow-s-color.webp', 'snow-s-normal.webp'], d: ['snow-d-color.webp', 'snow-d-normal.webp'] };   // static scenery · props the fx layer draws too

// Load the models and their textures; resolves to { makeKit, buildWorld, buildLevel } for board3d.js.
export async function load(T) {
  const sheet = await sheets(FILES);
  return snow(T, unpack({ OBJS, DATA }), sheet);
}

function snow(T, geo, sheet) {
  const { hsh, rng, lin, mixC, inst, put } = T;
  const { V, X, Q, S, M4, C, clamp, smooth, ramp, pal, mesher, blades, rod, mirror, flagstones, slab, steady, std, centred, sheetOf, flip } = workshop(T);
  const SNOW = pal('#7f9fcb', '#a9c3e6', '#d6e5f7', '#fbfdff'), SLATE = pal('#59677f', '#7e8da8', '#9fadc6'), OAK = pal('#4a2a1a', '#8a5834', '#c4905c'), DRY = pal('#6e5530', '#b0905a', '#dcc592');
  const white = (x, y, z, nx, ny) => ramp(SNOW, 0.62 + 0.4 * ny);
  const mirrored = g => {   // the same model seen in a mirror (the ice blocks are baked for the camera's angle, so they can't be turned round)
    g = g.clone(); const p = g.attributes.position, n = g.attributes.normal, a = g.index.array; for (let i = 0; i < p.count; i++) { p.setX(i, -p.getX(i)); n.setX(i, -n.getX(i)); }
    for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 1]; a[i + 1] = t; } return g;
  };

  // ---------- plants and small things ----------
  // Cattails: brown heads on dry stems, each with its cap of snow.
  function cattails(r) {
    const m = mesher(), up = V(0, 1, 0), head = pal('#5c3218', '#8f5428');
    blades(m, r, 9, () => { const a = r() * TAU, d = 0.02 + r() * 0.07; return [Math.cos(a) * d, Math.sin(a) * d]; }, 0.3, 0.3, 0.2, 0.014, DRY, null);
    for (let i = 0; i < 5; i++) {
      const x = (r() - 0.5) * 0.2, z = (r() - 0.5) * 0.2, h = 0.5 + r() * 0.3, lx = x + (r() - 0.5) * 0.2, lz = z + (r() - 0.5) * 0.14;
      rod(m, V(x, -0.05, z), V(lx, h, lz), 0.008, DRY[1], 4); m.add(new THREE.CapsuleGeometry(0.027, 0.11, 3, 7), (px, py) => ramp(head, (py - h) * 6), T.mat4(lx, h + 0.06, lz)); m.add(new THREE.SphereGeometry(0.034, 7, 4), white, T.mat4(lx, h + 0.135, lz, 1, 0.7, 1));
    }
    return m.done();
  }
  // A rowan: bare twigs, red berries, snow in the forks.
  function rowan(r) {
    const m = mesher(), red = pal('#a3141f', '#e8303a'), bark = lin('#5a3a2a');
    for (let i = 0; i < 15; i++) {
      const a = i * 2.39996 + r() * 0.5, e = 0.15 + 0.75 * i / 15, L = 0.34 + r() * 0.2, x = Math.cos(a) * L * e, z = Math.sin(a) * L * e, y = L * 1.05; rod(m, V(0, -0.05, 0), V(x, y, z), 0.012, bark, 4);
      for (let k = 0; k < 7; k++) m.add(new THREE.IcosahedronGeometry(0.03 + r() * 0.01, 0), ramp(red, r()), T.mat4(x + (r() - 0.5) * 0.17, y - r() * 0.12, z + (r() - 0.5) * 0.17));
      if (r() < 0.45) m.add(new THREE.SphereGeometry(0.055, 7, 5), white, T.mat4(x, y + 0.03, z, 1.2, 0.5, 1.1));
    }
    return m.done();
  }
  // A pile of split logs under the snow.
  function logs(r) {
    const m = mesher(), end = pal('#b98a55', '#e8c48c');
    for (let row = 0; row < 3; row++) for (let i = 0; i < 5 - row; i++) {
      const x = (i - (4 - row) / 2) * 0.2 + (r() - 0.5) * 0.02, y = 0.09 + row * 0.165, tone = ramp(OAK, 0.3 + r() * 0.5), cap = ramp(end, r());
      m.add(new THREE.CylinderGeometry(0.096, 0.096, 0.72 + r() * 0.06, 9).rotateX(Math.PI / 2), (px, py, pz, nx, ny, nz) => Math.abs(nz) > 0.7 ? cap : tone, T.mat4(x, y, (r() - 0.5) * 0.06));
    }
    for (const [x, y, z, a, b] of [[0.02, 0.5, 0.06, 0.2, 0.2], [-0.31, 0.34, -0.14, 0.12, 0.17], [0.36, 0.33, 0.12, 0.11, 0.19]]) m.add(new THREE.SphereGeometry(1, 12, 7, 0, TAU, 0, Math.PI / 2), white, T.mat4(x, y, z, a, 0.07, b)); return m.done();
  }

  // ---------- the longship ----------
  // Planked hull, benches, a row of shields and a sail nobody had time to lower. Along x, its bow to the right.
  const HULL = { L: 2.7, B: 0.72 };
  const beam = t => HULL.B * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 2.5)), 0.8), sheer = t => 0.42 + 0.60 * Math.pow(Math.abs(t), 2.8), keel = t => -0.42 + 0.72 * Math.pow(Math.abs(t), 4.5);
  function longship(r) {
    const m = mesher(), N = 30, P = 6, p = V(), q = V(), w = V(), n = V(), id = [];
    const skin = (t, u, s, o) => { const y0 = keel(t), y1 = sheer(t); return o.set(t * HULL.L, y0 + (y1 - y0) * Math.pow(u, 1.5), s * beam(t) * Math.pow(Math.sin(u * Math.PI / 2), 0.75)); };
    for (const s of [-1, 1]) for (let k = 0; k < P; k++) {   // strakes, each lapping over the one below
      const tone = 0.25 + 0.5 * hsh(k, s + 1, 41); id.length = 0;
      for (let i = 0; i <= N; i++) for (const e of [0, 1]) {
        const t = (i / N * 2 - 1) * 0.998, u = (k + e) / P; skin(t, u, s, p); skin(t + 0.01, u, s, q).sub(p); skin(t, Math.min(1, u + 0.02), s, w).sub(p); if (u >= 1) skin(t, 0.98, s, w).sub(p).negate();
        n.crossVectors(q, w).multiplyScalar(-s).normalize(); if (n.z * s < 0) n.negate(); p.addScaledVector(n, e ? 0 : 0.022);
        id.push(m.v(p, n, ramp(OAK, tone + 0.25 * (T.vnoise(t * 14 + 40, k * 3 + s + 9, 4096, 7) - 0.5) + 0.2 * e), 0.55 + 0.5 * u));
      }
      for (let i = 0; i < N; i++) { const a = i * 2; m.t(id[a], id[a + 1], id[a + 2], id[a + 2], id[a + 1], id[a + 3]); }
    }
    const rail = (s, lift, rad, col) => { const c = []; for (let i = 0; i <= 26; i++) c.push(skin((i / 26 * 2 - 1) * 0.985, 1, s, V()).clone().add(V(0, lift, 0))); m.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(c), 40, rad, 6), col); };
    for (const s of [-1, 1]) { rail(s, 0, 0.045, OAK[1]); rail(s, 0.045, 0.047, white); }
    // deck, benches, sea chests
    for (let k = 0; k < 9; k++) { const z0 = (k / 9 * 2 - 1) * 0.6, z1 = z0 + 0.128, tone = ramp(OAK, 0.35 + 0.5 * r()), reach = z => { let t = 0.92; while (t > 0 && beam(t) * 0.86 < Math.abs(z)) t -= 0.02; return t * HULL.L; }, a = Math.min(reach(z0), reach(z1)); if (a > 0.2) m.add(new THREE.BoxGeometry(a * 2, 0.03, 0.122), tone, T.mat4(0, 0.02, (z0 + z1) / 2)); }
    for (const t of [-0.62, -0.4, -0.18, 0.2, 0.42, 0.62]) { m.add(new THREE.BoxGeometry(0.17, 0.045, beam(t) * 1.86), ramp(OAK, 0.8), T.mat4(t * HULL.L, 0.22, 0)); if (r() < 0.7) m.add(new THREE.SphereGeometry(1, 12, 6, 0, TAU, 0, Math.PI / 2), white, T.mat4(t * HULL.L, 0.235, (r() - 0.5) * 0.3, 0.115, 0.05, beam(t) * (0.45 + r() * 0.35))); }
    for (const [x, z, a] of [[-0.82, 0.22, 0.2], [0.86, -0.2, -0.1]]) { const f = T.mat4(x, 0.13, z, 1, 1, 1, a); m.add(new THREE.BoxGeometry(0.34, 0.2, 0.22), ramp(OAK, 0.1), f); m.add(new THREE.BoxGeometry(0.05, 0.21, 0.23), lin('#e0a83e'), f); }
    for (const [t, s, h] of [[-0.8, 0.62, 0.42], [0.74, 0.6, 0.36], [0.02, 0.5, 0.14]]) m.add(new THREE.SphereGeometry(1, 16, 8, 0, TAU, 0, Math.PI / 2), white, T.mat4(t * HULL.L, 0.0, -0.06, s, h, beam(t) * 0.92));   // snow in the bow and the stern
    // the stern curls over like a wave
    { const c = [V(-HULL.L * 0.95, 0.5, 0), V(-HULL.L * 1.06, 0.95, 0), V(-HULL.L * 1.08, 1.38, 0), V(-HULL.L * 0.98, 1.68, 0), V(-HULL.L * 0.86, 1.66, 0), V(-HULL.L * 0.83, 1.5, 0), V(-HULL.L * 0.89, 1.44, 0)], g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(c), 34, 0.085, 8), a = g.attributes.position, mid = V();
      for (let j = 0; j <= 34; j++) { mid.set(0, 0, 0); for (let e = 0; e < 8; e++) mid.add(X.fromBufferAttribute(a, j * 9 + e)); mid.multiplyScalar(1 / 8); const k = 1.25 - 0.8 * j / 34; for (let e = 0; e < 9; e++) { X.fromBufferAttribute(a, j * 9 + e).sub(mid).multiplyScalar(k).add(mid); a.setXYZ(j * 9 + e, X.x, X.y, X.z); } }
      m.add(g, (x, y, z, nx, ny) => ny > 0.55 ? white(x, y, z, nx, ny) : ramp(OAK, 0.45 + 0.3 * ny)); }
    // mast, yard and stays
    const yd = V(Math.cos(0.18), 0, Math.sin(0.18)), top = 2.38; rod(m, V(0, 0, 0), V(0, top + 0.26, 0), 0.05, OAK[1], 9); m.add(new THREE.SphereGeometry(0.085, 12, 9), lin('#f0b83e'), T.mat4(0, top + 0.3, 0));
    rod(m, V(0, top, 0.07).addScaledVector(yd, -1.42), V(0, top, 0.07).addScaledVector(yd, 1.42), 0.036, OAK[2], 8); { const f = new THREE.Matrix4().makeRotationY(-0.18).setPosition(0, top + 0.035, 0.07); m.add(new THREE.CapsuleGeometry(0.036, 2.7, 3, 8).rotateZ(Math.PI / 2).scale(1, 0.7, 1.15), white, f); }
    const rope = lin('#d8c69a'); for (const [x, z] of [[-HULL.L * 0.94, 0], [HULL.L * 0.9, 0], [-0.42, -beam(0.15)], [0.42, -beam(0.15)]]) rod(m, V(0, top + 0.1, 0), V(x, sheer(x / HULL.L), z), 0.011, rope, 4);
    // the sail: striped, stiff with frost, torn along the foot
    const cream = lin('#f3e6c8'), red = lin('#c2303a'), bands = 9, U = 36, W = 9, foot = u => 1.36 + 0.16 * T.vnoise(u * 9 + 5, 3, 4096, 5) - 0.42 * smooth(0.62, 0.7, u) * (1 - smooth(0.76, 0.84, u)) - 0.24 * smooth(0.1, 0.16, u) * (1 - smooth(0.2, 0.28, u));
    const cloth = (u, v, o) => { const b = Math.sin(Math.PI * v * 0.92) * (0.36 + 0.10 * Math.sin(u * 17)) * (0.35 + 0.65 * Math.sin(Math.PI * clamp(u))); return o.set(0, top - 0.02 - v * foot(u), 0.1 + b).addScaledVector(yd, (u * 2 - 1) * 1.34 * (1 - 0.05 * v)); };
    for (let k = 0; k < bands; k++) { const s = []; for (let j = 0; j <= W; j++) for (let i = 0; i <= U / bands; i++) { const u = (k + i / (U / bands)) / bands, v = j / W; cloth(u, v, p); cloth(u + 0.01, v, q).sub(p); cloth(u, v + 0.01, w).sub(p); n.crossVectors(w, q).normalize(); if (n.z < 0) n.negate(); const frost = smooth(0.72, 1, v + 0.25 * (T.vnoise(u * 12, v * 6 + 3, 4096, 8) - 0.5)); s.push(m.v(p, n, mixC(k % 2 ? cream : red, SNOW[2], frost * 0.75), 0.78 + 0.24 * Math.sin(u * 17 + 0.5) * v)); }
      const c = U / bands + 1; for (let j = 0; j < W; j++) for (let i = 0; i < c - 1; i++) { const a = j * c + i; m.t(s[a], s[a + c], s[a + 1], s[a + 1], s[a + c], s[a + c + 1]); } }
    return m.done();
  }

  // ---------- the lie of the land ----------
  const curve = pts => new THREE.CatmullRomCurve3(pts.map(([x, z]) => V(x, 0, z)));
  const TRAIL = curve([[7.5, 14], [7.8, 16], [8.05, 18.6], [7.8, 21], [7.9, 23.6], [7.2, 26.4], [7.8, 30], [7.4, 36]]).getSpacedPoints(66);
  const LAKE = [2.7, 18.6, 4.6, 2.95], ICE = -0.17, SHIP = [3.0, 18.45], KEEL = 0.84, YAW = 0.32, BERG = [10.6, -2.3], CABIN = [11.7, 18.75], FIRE = [7.55, 22.7], HOLE = [5.75, 19.65];
  const near = (line, x, z) => { let b = 1e9; for (const p of line) { const dx = p.x - x, dz = p.z - z, d = dx * dx + dz * dz; if (d < b) b = d; } return Math.sqrt(b); };
  const outside = (x, z) => Math.hypot(Math.max(-x, x - COLS, 0), Math.max(-z, z - ROWS, 0));   // distance from the arena
  const noise = (x, z, f, s) => T.vnoise(x * f + 64, z * f + 64, 4096, s);
  const lake = (x, z) => Math.hypot((x - LAKE[0]) / LAKE[2], (z - LAKE[1]) / LAKE[3]) + (noise(x, z, 0.55, 61) - 0.5) * 0.3;   // 1 at the shore
  const mound = (x, z, cx, cz, s) => Math.exp(-((x - cx) * (x - cx) + (z - cz) * (z - cz)) / (s * s));
  function land(x, z) {
    if (x > 0.5 && x < COLS - 0.5 && z > 0.5 && z < ROWS - 0.5) return -0.4;   // under the arena
    const d = outside(x, z), q = lake(x, z), path = z > 13 ? near(TRAIL, x, z) : 9, flat = Math.max(mound(x, z, CABIN[0], CABIN[1], 2.5), mound(x, z, FIRE[0], FIRE[1], 1.9), 1 - smooth(0.8, 2.0, path));
    // round-backed drifts, steeper on their lee
    const lee = noise(x + 0.9 * noise(x, z, 0.5, 5), z, 0.27, 7), hill = smooth(1.2, 5, d) * (1.5 * Math.pow(lee, 1.7) + 0.32 * noise(x, z, 0.7, 12)) * (z > ROWS ? 0.62 * (1 - 0.92 * flat) : 1) * smooth(0.98, 1.6, q);
    const drift = (1 - smooth(0, 0.85, d)) * 0.36 * smooth(0.3, 0.8, noise(x, z, 0.7, 14)), bump = smooth(0.4, 1.4, d) * 0.09 * (noise(x, z, 1.2, 9) - 0.4), trod = -0.075 * (1 - smooth(0.22, 0.55, path));
    const bed = -0.44 * (1 - smooth(0.86, 1.06, q)), blown = q < 1.05 ? 0.36 * smooth(0.6, 0.78, noise(x, z, 0.85, 66)) * smooth(0.2, 0.6, q) : 0;   // snow blown in tongues over the ice
    return -0.08 + (bump + hill) * smooth(0.9, 1.3, q) + drift + trod + bed + blown + 0.5 * mound(x, z, BERG[0], BERG[1], 1.7) * smooth(0.6, 1.8, d);
  }

  // ---------- materials and shared geometry ----------
  // Ice, wherever a baked sheet shows it (it is told by its colour), is smooth, lit from within and mirrors a winter sky;
  // snow, slate and wood stay matt.
  const glaze = (mat, lit = 0.16) => {
    mat.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      float blue = max(diffuseColor.b, 0.02), ice = smoothstep(0.26, 0.42, (diffuseColor.g - diffuseColor.r) / blue) * smoothstep(0.02, 0.12, (diffuseColor.b - diffuseColor.g) / blue);
      roughnessFactor = mix(roughnessFactor, 0.16, ice);`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec3 eye = normalize(vViewPosition); float h = dot(reflect(-eye, normal), normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)), rim = pow(1.0 - clamp(dot(eye, normal), 0.0, 1.0), 3.0);
        totalEmissiveRadiance += ice * (diffuseColor.rgb * ${lit.toFixed(3)} + mix(vec3(1.25, 1.1, 0.95), vec3(0.34, 0.58, 1.0), smoothstep(0.05, 0.8, h)) * smoothstep(-0.1, 0.25, h) * (0.05 + 0.6 * rim)); }`); };
    mat.customProgramCacheKey = () => 'glaze' + lit; return mat;
  };
  function powder() {   // wind-packed snow that tiles: soft lumps, faint ripples, grain
    const [alb, hgt] = T.paint(512, (u, v, o) => {
      const soft = T.fbm(u * 6, v * 6, 6, 41, 4), w = (T.fbm(u * 4, v * 4, 4, 42, 2) - 0.5) * 9, amp = smooth(0.42, 0.68, T.fbm(u * 3, v * 3, 3, 43, 2)), rip = Math.pow(0.5 + 0.5 * Math.sin(TAU * (7 * u + 19 * v) + w), 1.5) * amp, grain = T.vnoise(u * 170, v * 170, 170, 44) - 0.5;
      const c = 234 + (soft - 0.5) * 36 + rip * 8 + grain * 12; o[0] = Math.min(255, c - 4); o[1] = Math.min(255, c); o[2] = Math.min(255, c + 6); o[3] = 60 + soft * 110 + rip * 46 + grain * 18;
    });
    return { map: T.tex(alb, true), normalMap: T.tex(T.normalFrom(hgt, 2.2), false) };
  }
  function glass() {   // the lake: deep blue, crossed by white cracks and strings of bubbles; tiles
    const n = 512, c = T.cv(n), g = c.getContext('2d'), r = rng(7); g.fillStyle = '#4f9dcb'; g.fillRect(0, 0, n, n);
    const wrap = (x, y, R, f) => { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const X0 = x + i * n, Y0 = y + j * n; if (X0 > -R && X0 < n + R && Y0 > -R && Y0 < n + R) { g.save(); g.translate(X0, Y0); f(); g.restore(); } } };
    for (let i = 0; i < 26; i++) { const R = 50 + r() * 110, dark = r() < 0.5, k = 0.5 + r() * 0.8; wrap(r() * n, r() * n, R, () => { g.scale(1, k); const q = g.createRadialGradient(0, 0, 0, 0, 0, R); q.addColorStop(0, dark ? 'rgba(22,84,140,.5)' : 'rgba(150,216,238,.42)'); q.addColorStop(1, dark ? 'rgba(22,84,140,0)' : 'rgba(150,216,238,0)'); g.fillStyle = q; g.fillRect(-R, -R, 2 * R, 2 * R); }); }
    const crack = (x, y, a, L, w, d) => { const P = [[0, 0]]; let cx = 0, cy = 0; for (let s = 0; s < L; s += 16) { a += r() < 0.3 ? (r() - 0.5) * 1.3 : 0; cx += Math.cos(a) * 16; cy += Math.sin(a) * 16; P.push([cx, cy]); if (d && r() < 0.16) crack(x + cx, y + cy, a + (r() < 0.5 ? 1 : -1) * (0.5 + r() * 0.7), L * 0.45, w * 0.6, d - 1); }
      wrap(x, y, L + 20, () => { for (const [lw, st] of [[w * 5, 'rgba(190,236,250,.16)'], [w, 'rgba(240,253,255,.85)']]) { g.strokeStyle = st; g.lineWidth = lw; g.lineJoin = 'round'; g.beginPath(); P.forEach(([px, py], i) => i ? g.lineTo(px, py) : g.moveTo(px, py)); g.stroke(); } }); };
    for (let i = 0; i < 6; i++) crack(r() * n, r() * n, i * 1.1 + r() * 0.5, 240 + r() * 240, 1.3 + r() * 1.5, 1);
    for (let i = 0; i < 7; i++) { const x = r() * n, y = r() * n; for (let k = 0; k < 6; k++) { const R = 1.5 + r() * 4, ox = (r() - 0.5) * 26, oy = (r() - 0.5) * 26; wrap(x + ox, y + oy, R + 2, () => { g.strokeStyle = 'rgba(232,250,255,.7)'; g.lineWidth = 1.2; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.stroke(); }); } }
    return T.tex(c, true, 0.55);
  }
  // The plaza's round slab: a snowflake let into the slate in ice, inside a ring of runes.
  const seg = (x, y, [ax, ay, bx, by]) => { const vx = bx - ax, vy = by - ay, t = clamp(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy)); return Math.hypot(x - ax - vx * t, y - ay - vy * t); };
  const RUNES = [[[0, -1, 0, 1], [0, 1, 0.6, 0.5], [0, 0.2, 0.6, -0.3]], [[-0.4, -1, -0.4, 1], [-0.4, 1, 0.4, 0.3], [0.4, 0.3, 0.4, -1]], [[0, -1, 0, 1], [0, 0.9, 0.55, 0.45], [0.55, 0.45, 0, 0]], [[-0.4, -1, -0.4, 1], [0.4, -1, 0.4, 1], [-0.4, 0.3, 0.4, -0.3]], [[0, -1, 0, 1], [-0.5, 0.35, 0.5, -0.35]], [[0.35, 1, -0.35, 0.25], [-0.35, 0.25, 0.35, -0.25], [0.35, -0.25, -0.35, -1]], [[0, -1, 0, 1], [0, 0.35, 0.5, 0.95], [0, 0.35, -0.5, 0.95]], [[0, 1, 0.5, 0.35], [0.5, 0.35, 0, -0.3], [0, -0.3, -0.5, 0.35], [-0.5, 0.35, 0, 1], [0, -0.3, 0.45, -1], [0, -0.3, -0.45, -1]]];
  const FLAKE = [[0.05, 0, 0.6, 0], [0.2, 0, 0.3, 0.1], [0.33, 0, 0.47, 0.14], [0.47, 0, 0.57, 0.1]];
  function calendar() {
    const [a, h] = T.paint(512, (u, v, o) => {
      const x = u * 2 - 1, y = 1 - v * 2, d = Math.hypot(x, y), an = Math.atan2(y, x), f = Math.PI / 3, fa = Math.abs(((an + f / 2) % f + f) % f - f / 2), fx = Math.cos(fa) * d, fy = Math.sin(fa) * d;
      let q = 9; for (const s of FLAKE) q = Math.min(q, seg(fx, fy, s)); q = Math.min(q, Math.abs(d - 0.1)) - 0.021 + 0.006 * d;
      const N = 20, sa = ((an / TAU + 1) * N) % N, c = Math.floor(sa), lx = -(sa - c - 0.5) / N * TAU * d / 0.055, ly = (d - 0.8) / 0.085; let ru = 9; if (Math.abs(ly) < 1.5) for (const s of RUNES[(c * 5 + 3) % 8]) ru = Math.min(ru, seg(lx, ly, s)); q = Math.min(q, ru * 0.055 - 0.0095);
      const ring = Math.min(Math.abs(d - 0.665), Math.abs(d - 0.935)) - 0.008, ice = 1 - smooth(-0.004, 0.006, q), cut = 1 - smooth(-0.002, 0.008, ring), n = T.fbm(u * 5, v * 5, 5, 71, 4), g = T.fbm(u * 22, v * 22, 22, 72, 2), tone = 0.95 + (n - 0.5) * 0.5 + (g - 0.5) * 0.22 - cut * 0.34 - 0.1 * (d > 0.665) * (1 - cut);
      o[0] = Math.min(255, 126 * tone * (1 - ice) + ice * (58 + 60 * n)); o[1] = Math.min(255, 142 * tone * (1 - ice) + ice * (184 + 50 * n)); o[2] = Math.min(255, 170 * tone * (1 - ice) + ice * 245); o[3] = 150 + (n - 0.5) * 60 + (g - 0.5) * 36 - ice * 52 - cut * 70;
    });
    return { map: T.tex(a, true), normalMap: T.tex(T.normalFrom(h, 2.4), false) };
  }

  function makeKit(w) {
    const k = { mats: {}, geo: {}, theme: 'snow', sculpted: true }, Hh = w.scene3d.heights, M = k.mats, G = k.geo;
    M.prop = glaze(std(Object.assign({ roughness: 0.86 }, sheet.s))); M.dyn = glaze(std(Object.assign({ roughness: 0.82 }, sheet.d))); M.pillar = M.dyn; M.brick = M.dyn;
    M.blade = steady(std({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })); M.vc = std({ vertexColors: true, roughness: 0.86 }); M.wood = std({ vertexColors: true, roughness: 0.84, side: THREE.DoubleSide });
    M.snow = std(Object.assign({ vertexColors: true, roughness: 0.9, normalScale: new THREE.Vector2(0.75, 0.75) }, powder()));
    M.eye = std({ color: lin('#39c8ff'), emissive: lin('#22b4ff'), emissiveIntensity: 2.4, roughness: 0.2 }); M.warm = std({ color: lin('#ffd27a'), emissive: lin('#ffae3e'), emissiveIntensity: 2.0 }); M.coal = std({ color: '#2a0d04', emissive: lin('#ff5a14'), emissiveIntensity: 2.6 });
    const [sa, sh] = T.stoneTex(['#ffffff', '#aeb4c2'], 47); M.stone = std({ vertexColors: true, map: T.tex(sa, true), normalMap: T.tex(T.normalFrom(sh, 2.2), false), roughness: 0.88 });
    M.base = std({ color: lin(w.scene3d.base), roughness: 1 }); M.ao = T.aoDecal(0.5); G.ao = T.aoPlane();
    G.pillar = centred(geo.pillarA, Hh.pillar); G.pillars = [G.pillar, centred(geo.pillarB, Hh.pillar), centred(geo.pillarC, Hh.pillar)];
    G.bricks = [geo.iceA, geo.iceB].flatMap(g => { const c = centred(g, Hh.brick); return [c, mirrored(c)]; }); G.brick = G.bricks[0];
    k.pickBrick = j => [(hsh(j, 7, 3) * 4) | 0, 0];   // a fish or a sprig of fir, and which way it faces
    // what flies when a block breaks: lumps of ice, splinters, snow… and whatever was frozen inside
    const ball = mesher(); ball.add(new THREE.IcosahedronGeometry(0.06, 1), white);
    k.pieces = [{ geo: geo.chunk.clone().scale(1.35, 1.35, 1.35), mat: M.dyn, r: 0.2 }, { geo: geo.splinter, mat: M.dyn, r: 0.06 }, { geo: ball.done(), mat: M.vc, r: 0.05 }, { geo: geo.fish, mat: M.dyn, r: 0.1 }, { geo: geo.berries, mat: M.dyn, r: 0.08 }];
    k.debris = [3, 3, 4, 4].map(p => ({ logs: 6, chips: 12, shards: 9, prize: p, dust: [0.95, 0] }));
    const oc = mesher(); for (const [y, h, b] of [[0.06, 0.22, 0.92], [0.27, 0.24, 0.84], [0.42, 0.14, 0.88], [0.56, 0.2, 0.95]]) oc.add(new THREE.BoxGeometry(b, h, b), C.set('#000'), T.mat4(0, y, 0)); G.postOcc = oc.done();   // a low stand-in that hides whatever walks behind a post
    G.reeds = [cattails(rng(31)), cattails(rng(32))]; G.rowan = [rowan(rng(41)), rowan(rng(43))]; G.logs = logs(rng(51)); G.ship = longship(rng(61));
    G.straw = [0, 1].map(i => { const m = mesher(), q = rng(71 + i); blades(m, q, 11, () => { const a = q() * TAU, d = 0.015 + q() * 0.05; return [Math.cos(a) * d, Math.sin(a) * d]; }, 0.12, 0.2, 0.12, 0.012, DRY, null); return m.done(); });
    G.eyes = (() => { const m = mesher(); for (const s of [-1, 1]) m.add(new THREE.SphereGeometry(1, 14, 10), C.set('#fff'), T.mat4(s * 0.108, 1.080, 0.222, 0.040, 0.030, 0.026, s * 0.35, 0, s * 0.2)); return m.done(); })();
    // paving that shows through the snow, one tile each, sinking to one side
    G.relic = [0, 1, 2, 3].map(i => {
      const m = mesher(), q = rng(91 + i), pts = []; for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) if (!(i > 1 && a === 1 && b === i - 2)) pts.push([-0.21 + a * 0.42 + (q() - 0.5) * 0.12, -0.21 + b * 0.42 + (q() - 0.5) * 0.12, [[1, 0, 0.42], [-1, 0, 0.42], [0, 1, 0.42], [0, -1, 0.42]]]);
      flagstones(m, pts, 0.7, 0.03, 0.006, q, SLATE); return m.done().rotateX((q() - 0.5) * 0.05).rotateZ(i % 2 ? 0.035 : -0.035);
    });
    return k;
  }

  // ---------- the land around the arena ----------
  function buildWorld(group, k, w) {   // dressed once: coming back to the snow reuses it
    const b = k.built || (k.built = dress(new THREE.Group(), k, w));
    group.add(b.group); return b;
  }
  function dress(group, k, w) {
    const M = k.mats, G = k.geo, r = rng(5), lamps = [], glints = [], add = (...m) => { group.add(...m); return m[0]; }, fires = k.fires = [], smokes = k.smokes = [];
    const at = (mesh, x, z, s = 1, ry = r() * TAU, col = null, dy = 0, sy = s) => put(mesh, x, land(x, z) + dy, z, s, sy, s, ry, col);
    const lone = (g, mat, x, z, s, ry, dy = 0, rx = 0, rz = 0) => { const m = new THREE.Mesh(g, mat); m.position.set(x, land(x, z) + dy, z); m.rotation.set(rx, ry, rz, 'YXZ'); m.scale.setScalar(s); m.castShadow = m.receiveShadow = true; return add(m); };
    // terrain: snowdrifts, blue in their hollows, trodden along the trail
    {
      const g = new THREE.PlaneGeometry(46, 55, 184, 220).rotateX(-Math.PI / 2).translate(7.5, 0, 10), p = g.attributes.position, col = new Float32Array(p.count * 3), uv = g.attributes.uv, bed = lin('#86bfe0');
      for (let i = 0; i < p.count; i++) p.setY(i, land(p.getX(i), p.getZ(i)));
      g.computeVertexNormals(); const nr = g.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), q = lake(x, z), y = p.getY(i); uv.setXY(i, x / 4.3, z / 4.3);
        const bend = i % 185 && i % 185 < 184 && i > 184 && i < p.count - 185 ? y - (p.getY(i - 1) + p.getY(i + 1) + p.getY(i - 185) + p.getY(i + 185)) / 4 : 0;   // a crest (+) or a hollow (-)
        const c = ramp(SNOW, 0.6 + y * 0.12 + (noise(x, z, 0.5, 3) - 0.5) * 0.22 + nr.getX(i) * 0.5 + bend * 6 - (z > 13 ? 0.2 * (1 - smooth(0.25, 0.65, near(TRAIL, x, z))) : 0));
        if (q < 1.1) c.lerp(bed, (1 - smooth(0.86, 1.04, q)) * (1 - smooth(ICE - 0.06, ICE + 0.04, y)));
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const mesh = add(new THREE.Mesh(g, M.snow)); mesh.castShadow = mesh.receiveShadow = true;
      const far = add(new THREE.Mesh(new THREE.PlaneGeometry(140, 140).rotateX(-Math.PI / 2), std({ color: lin('#c3d6ee'), roughness: 1 }))); far.position.set(7.5, -0.6, 6.5);
      const base = add(new THREE.Mesh(new THREE.BoxGeometry(COLS, 0.3, ROWS), M.base)); base.position.set(7.5, -0.32, 6.5); base.receiveShadow = true;
    }
    frozenLake(group, k, glints);
    // paving: a walk around the walls, half buried, and stepping stones down the trail
    {
      const pts = [], m = mesher(), step = 0.52;
      for (let z = -1.5; z < ROWS + 1.6; z += step) for (let x = -1.5; x < COLS + 1.6; x += step) {
        const px = x + (r() - 0.5) * 0.24, pz = z + (r() - 0.5) * 0.24, d = outside(px, pz); if (d < 0.1 || d > 1.4 || r() < (d > 0.95 ? 0.6 : 0.2) || noise(px, pz, 0.6, 71) > 0.56) continue;
        pts.push([px, pz, [px < 0 ? [1, 0, 0] : px > COLS ? [-1, 0, -COLS] : null, pz < 0 ? [0, 1, 0] : pz > ROWS ? [0, -1, -ROWS] : null].filter(Boolean)]);
      }
      for (let i = 1; i < TRAIL.length - 1; i++) for (let e = -1; e <= 1; e += 2) { const p = TRAIL[i], px = p.x + e * 0.24 + (r() - 0.5) * 0.18, pz = p.z + (r() - 0.5) * 0.14; if (outside(px, pz) > 1.5 && Math.hypot(px - FIRE[0], pz - FIRE[1]) > 1.5 && r() > 0.42) pts.push([px, pz, null, land(px, pz) + 0.035]); }
      flagstones(m, pts, 0.42, 0.05, -0.05, r, SLATE);
      const mesh = add(new THREE.Mesh(m.done(), M.stone)); mesh.castShadow = mesh.receiveShadow = true;
    }
    // border wall: slate under a cornice of snow, shields and knotwork on it, walruses on guard
    {
      const walls = ['wallA', 'wallB', 'wallC', 'wallD'].map(n => inst(geo[n], M.prop, 60)), wal = inst(geo.walrus, M.prop, 8), eyes = inst(G.eyes, M.eye, 8, false), ao = inst(G.ao, M.ao, 60, false);
      const guard = { '0,0': 0.3, '14,0': -0.3, '0,12': 0.35, '14,12': -0.35, '4,0': 0.08, '10,0': -0.08 };
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        if (x > 0 && y > 0 && x < COLS - 1 && y < ROWS - 1) continue;
        const cx = x + 0.5, cz = y + 0.5, g = guard[x + ',' + y], t = 0.95 + hsh(x, y, 5) * 0.1;
        if (g !== undefined) { put(wal, cx, -0.02, cz, 1, 1, 1, g, C.setRGB(t, t, t)); put(eyes, cx, -0.02, cz, 1, 1, 1, g); glints.push([cx + Math.sin(g) * 0.26, 1.06, cz + 0.28, '#5fd0ff', 0.4, 0.3]); continue; }
        put(walls[(x * 3 + y * 5 + (hsh(x, y, 2) * 2 | 0)) % 4], cx, 0, cz, 1, 1, 1, x === 0 ? Math.PI / 2 : x === COLS - 1 ? -Math.PI / 2 : y === 0 ? 0 : Math.PI, C.setRGB(t, t, t));
      }
      ao.renderOrder = 1;
      for (let x = 1; x < COLS - 1; x++) { put(ao, x + 0.5, 0.03, 0.85, 1.25, 1, 1); put(ao, x + 0.5, 0.03, ROWS - 0.85, 1.25, 1, 1); }
      for (let y = 1; y < ROWS - 1; y++) { put(ao, 0.85, 0.03, y + 0.5, 1, 1, 1.25); put(ao, COLS - 0.85, 0.03, y + 0.5, 1, 1, 1.25); }
      add(...walls, wal, eyes, ao);
    }
    // the mammoth in its block of ice; standing stones on the left, crystals on the right
    {
      lone(geo.berg, M.prop, BERG[0], BERG[1], 1.12, -0.06, -0.3, -0.3);
      const stone = inst(geo.runestone, M.prop, 12), cry = inst(geo.crystals, M.prop, 24);
      for (const [x, z, s, a] of [[-2.3, 0.7, 1.35, 0.5], [-2.75, 2.75, 1.5, 0.62], [-2.55, 5.0, 1.3, 0.7], [-2.35, 7.4, 1.45, 0.8], [17.4, 5.0, 1.45, -0.6], [6.2, -2.6, 1.3, 0.1], [2.7, 23.9, 1.3, 0.3], [12.9, 24.6, 1.35, -0.3]]) { at(stone, x, z, s, a, null, -0.05); glints.push([x + Math.sin(a) * 0.2, land(x, z) + 0.75 * s, z + 0.2, '#5fd0ff', 0.75, 0.2]); }
      for (const [x, z, s] of [[17.2, 2.2, 1.7], [18.3, 3.1, 1.15], [16.9, 9.4, 1.35], [8.5, -3.1, 1.5], [12.9, -2.6, 1.25], [-2.1, 10.9, 1.4], [-3.3, 12.0, 1.0], [15.2, 16.4, 1.5], [0.9, 25.2, 1.5], [15.4, 22.6, 1.6], [9.9, 26.6, 1.3], [-1.7, 15.2, 1.3]]) { at(cry, x, z, s, r() * TAU, null, -0.04); glints.push([x, land(x, z) + 0.6 * s, z, '#7fe0ff', 0.9 * s, 0.22]); }
      add(stone, cry);
    }
    // firs: behind the walls and down both sides of the trail
    {
      const A = inst(geo.firA, M.prop, 40), B = inst(geo.firB, M.prop, 40);
      const fir = (x, z, s, tall) => { const t = 0.92 + r() * 0.14; at(tall ? A : B, x, z, s, r() * TAU, C.setRGB(t, t, t), -0.05); };
      for (const [x, z, s, tall] of [[-1.5, -2.7, 1.25, 1], [0.6, -3.7, 1.5, 1], [-3.7, -1.2, 1.4, 1], [2.6, -2.7, 1.1, 0], [4.4, -4.0, 1.45, 1], [14.4, -3.0, 1.35, 1], [16.4, -2.0, 1.15, 0], [16.6, -4.2, 1.6, 1], [18.8, -0.6, 1.4, 1], [7.4, -5.2, 1.5, 1], [12.6, -5.6, 1.6, 1],
        [-4.3, 4.3, 1.4, 1], [-4.1, 8.7, 1.45, 1], [-2.3, 12.9, 1.1, 0], [-4.6, 12.0, 1.4, 1], [19.6, 6.6, 1.5, 1], [18.2, 7.7, 1.1, 0], [18.6, 11.4, 1.4, 1], [17.0, 13.2, 1.15, 0], [20.4, 9.8, 1.3, 1],
        [-3.6, 16.4, 1.4, 1], [-3.4, 19.6, 1.5, 1], [-1.2, 22.3, 1.3, 1], [0.9, 22.9, 1.1, 0], [15.9, 19.2, 1.45, 1], [14.3, 21.2, 1.15, 0], [14.7, 15.3, 1.0, 0], [16.9, 24.0, 1.5, 1], [4.5, 25.9, 1.3, 1], [-1.0, 27.6, 1.5, 1], [11.4, 27.7, 1.4, 1], [15.2, 28.8, 1.5, 1], [5.2, 30.4, 1.4, 1], [10.6, 32.5, 1.5, 1]]) fir(x, z, s, tall);
      add(A, B);
    }
    // everything small: rocks, berries, dry grass; cattails round the ice
    {
      const rock = inst(geo.rocks, M.prop, 60), big = inst(geo.boulder, M.prop, 10), straw = G.straw.map(g => inst(g, M.blade, 300)), reed = G.reeds.map(g => inst(g, M.blade, 40)), bush = G.rowan.map(g => inst(g, M.vc, 16));
      const free = (x, z, m) => outside(x, z) > m && lake(x, z) > 1.15 && near(TRAIL, x, z) > 0.8 && Math.hypot(x - CABIN[0], z - CABIN[1]) > 2.5 && Math.hypot(x - FIRE[0], z - FIRE[1]) > 1.6 && Math.hypot(x - BERG[0], z - BERG[1]) > 2.1;
      for (const [x, z, s] of [[-3.3, 9.9, 1.4], [18.4, 5.6, 1.35], [3.2, -2.0, 1.2], [15.6, 17.8, 1.2], [5.4, 27.6, 1.4], [13.7, 26.4, 1.3], [5.7, 16.1, 0.8]]) at(big, x, z, s, r() * TAU, null, -0.08);
      for (const [x, z, s, v] of [[-1.5, 6.3, 1.2, 0], [16.6, 6.6, 1.25, 1], [4.6, -1.7, 1.1, 1], [14.6, -1.5, 1.1, 0], [9.0, 16.2, 1.1, 1], [14.0, 17.0, 1.15, 0], [5.0, 23.4, 1.2, 0], [10.3, 22.2, 1.2, 1], [6.0, 29.2, 1.2, 0], [-0.6, 14.6, 1.05, 1]]) at(bush[v], x, z, s);
      for (let i = 0; i < 260 && rock.count < 40; i++) { const x = -5 + r() * 25, z = -5 + r() * 36; if (free(x, z, 0.5)) at(rock, x, z, 0.5 + r() * 0.7, r() * TAU, null, -0.03); }
      for (let i = 0; i < 1200 && straw[0].count + straw[1].count < 260; i++) { const x = -6 + r() * 27, z = -6 + r() * 38; if (noise(x, z, 0.8, 91) < 0.62 || !free(x, z, 0.35)) continue; const t = 0.85 + r() * 0.3; at(straw[i & 1], x, z, 0.8 + r() * 0.8, r() * TAU, C.setRGB(t, t, t * 0.95), -0.01); }
      for (let i = 0; i < 300; i++) { const a = r() * TAU, e = 0.95 + r() * 0.3, x = LAKE[0] + Math.cos(a) * LAKE[2] * e, z = LAKE[1] + Math.sin(a) * LAKE[3] * e, q = lake(x, z); if (outside(x, z) > 0.8 && q > 0.94 && q < 1.12 && reed[0].count + reed[1].count < 34 && near(TRAIL, x, z) > 0.8) at(reed[i & 1], x, z, 0.85 + r() * 0.5); }
      add(rock, big, ...straw, ...reed, ...bush);
      lone(geo.sled, M.prop, 12.55, 15.35, 1.15, 0.42);
    }
    camp(group, k, fires, smokes, lamps);
    // snow lanterns along the walls, each with its candle (drawn by the fx layer) and a warm light
    {
      const post = inst(geo.lantern, M.prop, 10), core = inst(new THREE.SphereGeometry(0.1, 10, 6), M.warm, 10, false), L = w.scene3d.lamp;
      for (const [x, z, s] of [[-0.95, 3.5, 1.15], [-0.95, 9.5, 1.15], [COLS + 0.95, 3.5, 1.15], [COLS + 0.95, 9.5, 1.15], [2.5, -0.95, 1.15], [12.5, -0.95, 1.15], [5.9, 14.5, 1.05], [9.1, 14.5, 1.05]]) {
        const y = land(x, z) - 0.02; put(post, x, y, z, s, s, s, hsh(x, z, 3) * TAU); put(core, x, y + 0.36 * s, z, s, s * 1.5, s);
        const pl = new THREE.PointLight(lin(L.color), L.intensity, L.distance, 1.6); pl.position.set(x, y + 1.15 * s, z + 0.3); add(pl); lamps.push(V(x, y + 0.6 * s, z)); fires.push([x, y + 0.55 * s, z, 0.1 * s, 1]);
      }
      add(post, core);
    }
    return { group, lamps, glints };
  }

  // The lake: a sheet of ice with the longship fast in it, slabs heaved up around the hull, and a hole someone fishes through.
  function frozenLake(group, k, glints) {
    const M = k.mats, G = k.geo, r = rng(23), add = m => { m.castShadow = m.receiveShadow = true; group.add(m); return m; };
    const edge = a => { let e = 1.1; for (let i = 0; i < 12; i++) e += (1.0 - lake(LAKE[0] + Math.cos(a) * LAKE[2] * e, LAKE[1] + Math.sin(a) * LAKE[3] * e)) * 0.7; e += 0.06; return [Math.cos(a) * LAKE[2] * e, Math.sin(a) * LAKE[3] * e]; }, tones = pal('#ffffff', '#ffffff', '#f2fbff');
    const g = sheetOf(LAKE[0], LAKE[1], ICE, edge, t => ramp(tones, t), 0.12); if (g.attributes.normal.getY(0) < 0) flip(g);
    M.lake = std({ vertexColors: true, map: glass(), roughness: 0.1, metalness: 0.05, envMap: mirror([0.24, 0.32, 0.46], [1.5, 1.25, 1.0], [0.3, 0.55, 1.05]), envMapIntensity: 0.55, transparent: true });
    const sheetIce = new THREE.Mesh(g, M.lake); sheetIce.receiveShadow = true; group.add(sheetIce);
    // the ship: heeled over, its mast leaning away
    const ship = new THREE.Group(); ship.position.set(SHIP[0], ICE + 0.02, SHIP[1]); ship.rotation.set(-0.3, YAW, 0.05, 'YXZ'); ship.scale.setScalar(KEEL); group.add(ship);
    const own = m => { m.castShadow = m.receiveShadow = true; ship.add(m); return m; }; own(new THREE.Mesh(G.ship, M.wood));
    const prow = own(new THREE.Mesh(geo.prow, M.prop)); prow.position.set(HULL.L * 0.955, 0.52, 0); prow.scale.setScalar(0.95); prow.rotation.z = -0.1;
    const sh = own(inst(geo.shield, M.prop, 14)), paint = ['#d2333c', '#f0b63c', '#2f74c0', '#f4ecd8', '#2a9d8f', '#d2333c', '#f0b63c'].map(lin), E = new THREE.Euler();
    for (const s of [1, -1]) for (let i = 0; i < 7; i++) { const t = -0.56 + i * 0.187; M4.compose(X.set(t * HULL.L, sheer(t) - 0.02, s * (beam(t) + 0.05)), Q.setFromEuler(E.set(s * 1.36, 0, 0)), S.set(0.92, 0.92, 0.92)); sh.setMatrixAt(sh.count, M4); sh.setColorAt(sh.count++, paint[(i + (s > 0 ? 0 : 3)) % 7]); }
    // pressure ice
    const slabs = add(inst(geo.chunk, M.dyn, 90)); for (let i = 0; i < 74; i++) { const t = (i % 37) / 18 - 1, s = i < 37 ? 1 : -1, x0 = t * HULL.L * KEEL * 1.04, z0 = s * (beam(Math.min(0.99, Math.abs(t))) * KEEL * 0.92 + 0.12 + r() * 0.16), c = Math.cos(YAW), n = Math.sin(YAW), x = SHIP[0] + x0 * c + z0 * n, z = SHIP[1] - x0 * n + z0 * c, q = 0.75 + r() * 1.15; M4.compose(X.set(x, ICE + 0.03 + r() * 0.05, z), Q.setFromEuler(E.set(r() * 1.2 - 0.6, r() * TAU, r() * 1.2 - 0.6)), S.set(q, q * (0.7 + r() * 0.5), q)); slabs.setMatrixAt(slabs.count++, M4); }
    // the fishing hole: dark water, a rim of slush, today's catch, a stool and a seal with an eye on it
    const [hx, hz] = HOLE, water = new THREE.Mesh(new THREE.CircleGeometry(0.52, 30).rotateX(-Math.PI / 2), std({ color: lin('#0c3350'), roughness: 0.05, metalness: 0.2, envMap: M.lake.envMap, envMapIntensity: 0.7 })); water.position.set(hx, ICE + 0.012, hz); water.receiveShadow = true; group.add(water);
    const m = mesher(); for (let i = 0; i < 30; i++) { const a = i / 30 * TAU + r() * 0.1, d = 0.53 + r() * 0.06, s = 0.07 + r() * 0.05; m.add(new THREE.IcosahedronGeometry(s, 1), white, T.mat4(hx + Math.cos(a) * d, ICE + 0.015, hz + Math.sin(a) * d, 1.25, 0.7, 1.1, r() * 6)); }
    const sx = hx + 0.95, sz = hz - 0.45; m.add(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 14), ramp(OAK, 0.85), T.mat4(sx, ICE + 0.3, sz)); for (let i = 0; i < 3; i++) { const a = i * 2.094; rod(m, V(sx + Math.cos(a) * 0.1, ICE + 0.28, sz + Math.sin(a) * 0.1), V(sx + Math.cos(a) * 0.17, ICE, sz + Math.sin(a) * 0.17), 0.018, OAK[1], 5); }
    rod(m, V(hx + 0.78, ICE, hz + 0.2), V(hx + 0.1, ICE + 0.75, hz - 0.02), 0.014, OAK[2], 5); rod(m, V(hx + 0.1, ICE + 0.75, hz - 0.02), V(hx + 0.08, ICE, hz), 0.004, lin('#f2f6ff'), 3); add(new THREE.Mesh(m.done(), M.vc));
    const seal = add(new THREE.Mesh(geo.seal, M.prop)); seal.position.set(hx - 0.1, ICE - 0.1, hz + 0.02); seal.rotation.y = 0.35; seal.scale.setScalar(1.05);
    const fish = add(inst(geo.fish, M.dyn, 6)); for (const [x, z, a] of [[0.62, 0.55, 0.4], [0.9, 0.42, 0.2], [0.78, 0.78, 0.7]]) put(fish, hx + x, ICE + 0.06, hz + z, 0.72, 0.72, 0.72, a);
    for (let i = 0; i < 18; i++) { const a = hsh(i, 1, 9) * TAU, e = Math.sqrt(hsh(i, 2, 9)) * 0.86; glints.push([LAKE[0] + Math.cos(a) * LAKE[2] * e, ICE + 0.02, LAKE[1] + Math.sin(a) * LAKE[3] * e, '#f4fbff', 0.17, 0.8, 0.9 + hsh(i, 3, 9) * 1.4]); }
  }

  // The cabin with its lights on and its chimney drawing, the woodpile, and a fire on the trail with supper on sticks.
  function camp(group, k, fires, smokes, lamps) {
    const M = k.mats, G = k.geo, r = rng(17), P = V(), ry = -0.24, sc = 1.3, add = (g, mat, x, y, z, a = 0, s = 1) => { const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.rotation.y = a; m.scale.setScalar(s); m.castShadow = m.receiveShadow = true; group.add(m); return m; };
    const cy = land(...CABIN) - 0.03, hut = add(geo.cabin, M.prop, CABIN[0], cy, CABIN[1], ry, sc), spot = (x, y, z) => P.set(x, y, z).multiplyScalar(sc).applyAxisAngle(V(0, 1, 0), ry).add(V(CABIN[0], cy, CABIN[1])).clone();
    const panes = mesher(); for (const [cx, y, a, b] of [[-0.56, 0.4, 0.135, 0.145], [0.56, 0.4, 0.135, 0.145], [0, 1.13, 0.115, 0.115]]) for (const i of [-1, 1]) for (const j of [-1, 1]) panes.add(new THREE.PlaneGeometry(a - 0.016, b - 0.016), C.set('#fff'), T.mat4(cx + i * (a + 0.012) / 2, y + j * (b + 0.012) / 2, 0.898));
    const lit = new THREE.Mesh(panes.done(), M.warm); hut.add(lit);
    const door = spot(0, 0.75, 1.75), glow = new THREE.PointLight(lin('#ffb45a'), 7, 4.6, 1.6); glow.position.copy(door); group.add(glow); lamps.push(spot(-0.56, 0.4, 0.95), spot(0.56, 0.4, 0.95));
    const top = spot(0.46, 2.06, -0.38); smokes.push([top.x, top.y, top.z]);
    const pile = spot(-1.72, 0, 0.35); add(G.logs, M.vc, pile.x, land(pile.x, pile.z) - 0.02, pile.z, ry + 1.35, 1.15);
    // fire: stones, charred ground, crossed sticks over the embers, fish roasting around it
    const f = mesher(), [fx, fz] = FIRE, fy = land(fx, fz), soot = lin('#2a2024');
    f.add(new THREE.CircleGeometry(0.62, 24).rotateX(-Math.PI / 2), (x, y, z) => mixC(soot, lin('#9db4d2'), Math.pow(Math.hypot(x - fx, z - fz) * 1.6, 1.5)), T.mat4(fx, fy + 0.03, fz));
    for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + r() * 0.2, c = ramp(SLATE, r()), s = 0.11 + r() * 0.04; f.add(new THREE.IcosahedronGeometry(s, 1), (x, y) => c.clone().multiplyScalar(0.75 + (y - fy) * 2), T.mat4(fx + Math.cos(a) * 0.45, fy + 0.05, fz + Math.sin(a) * 0.45, 1.15, 0.8, 1, r() * 6)); }
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.4; rod(f, V(fx + Math.cos(a) * 0.3, fy + 0.04, fz + Math.sin(a) * 0.3), V(fx - Math.cos(a) * 0.05, fy + 0.36, fz - Math.sin(a) * 0.05), 0.032, OAK[0]); }
    const fish = inst(geo.fish, M.dyn, 4), E = new THREE.Euler(); for (const a of [0.5, 2.5, 4.4]) { const x = fx + Math.cos(a) * 0.72, z = fz + Math.sin(a) * 0.72; rod(f, V(x, fy - 0.03, z), V(x - Math.cos(a) * 0.22, fy + 0.62, z - Math.sin(a) * 0.22), 0.012, OAK[2], 5); M4.compose(X.set(x - Math.cos(a) * 0.18, fy + 0.5, z - Math.sin(a) * 0.18), Q.setFromEuler(E.set(0, -a, 1.25, 'YXZ')), S.set(0.62, 0.62, 0.62)); fish.setMatrixAt(fish.count, M4); fish.setColorAt(fish.count++, C.setRGB(0.95, 0.8, 0.66)); } fish.castShadow = true; group.add(fish);
    for (const [x, z, a] of [[6.1, 23.3, 0.55], [8.75, 23.75, -0.75]]) { const y = land(x, z), tone = ramp(OAK, 0.4); f.add(new THREE.CylinderGeometry(0.17, 0.18, 1.25, 12).rotateZ(Math.PI / 2), (px, py, pz, nx, ny, nz) => ny > 0.35 ? white(px, py, pz, nx, ny) : tone.clone().multiplyScalar(0.8 + 0.3 * ny), T.mat4(x, y + 0.14, z, 1, 1, 1, a)); }
    add(f.done(), M.vc, 0, 0, 0);
    const embers = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 6).scale(1, 0.35, 1), M.coal); embers.position.set(fx, fy + 0.04, fz);
    const warm = new THREE.PointLight(lin('#ff8a3a'), 9, 5.5, 1.5); warm.position.set(fx, fy + 0.7, fz); group.add(embers, warm); fires.push([fx, fy + 0.16, fz, 0.24]);
    // footprints: from the door to the fire, and down to the ice
    const step = inst(G.ao, M.ao, 120, false); step.renderOrder = 1;
    for (const line of [[[spot(0, 0, 1.25).x, spot(0, 0, 1.25).z], [10.4, 21.2], [9.2, 22.0], [8.4, 22.4]], [[spot(0, 0, 1.3).x, spot(0, 0, 1.3).z], [9.6, 20.7], [8.3, 20.1], [7.0, 19.5], [6.55, 19.3]], [[-1.9, 1.7], [-1.7, 3.4], [-1.9, 5.6], [-1.6, 7.6], [-1.9, 10.0]], [[8.3, -1.7], [7.2, -1.9], [5.6, -1.5], [4.2, -1.9], [2.9, -1.6]]]) {
      const c = curve(line), n = Math.round(c.getLength() / 0.24); for (let i = 1; i < n; i++) { const p = c.getPointAt(i / n), t = c.getTangentAt(i / n), s = i & 1 ? 0.075 : -0.075, x = p.x + t.z * s, z = p.z - t.x * s; put(step, x, Math.max(land(x, z), lake(x, z) < 1 ? ICE : -9) + 0.03, z, 0.15, 1, 0.25, Math.atan2(t.x, t.z)); }
    }
    group.add(step);
  }

  // ---------- the arena for one level: packed snow, paving, posts, boulders and snowmen ----------
  const FN = 12, CHECK = [pal('#84a3cf', '#9bb8de'), pal('#abc6e9', '#c3d9f2')];   // the snow's steps per tile, and the two tones of its tiles
  function buildLevel(group, st, k, w) {
    const { cols, rows, grid, HARD } = st, n = cols * rows, M = k.mats, G = k.geo, pl = st.plan, Hh = w.scene3d.heights;
    const skin = j => (pl && pl.skins[j]) || 'pillar', paved = (x, y) => !!pl && pl.decals[y * cols + x] === 'paving', hard = (x, y) => grid[y * cols + x] === HARD, occ = { post: [], man: [], rock: [] };
    const cells = []; for (let y = 1; y < rows - 1; y++) for (let x = 1; x < cols - 1; x++) if (paved(x, y)) cells.push([x, y]);
    const mid = cells.length ? [cells.reduce((s, c) => s + c[0] + 0.5, 0) / cells.length, cells.reduce((s, c) => s + c[1] + 0.5, 0) / cells.length] : null;
    // snow: one sheet, drifted against whatever stands in it and swept off the round slab
    {
      const g = G.floor || (G.floor = new THREE.PlaneGeometry(13, 11, 13 * FN, 11 * FN).rotateX(-Math.PI / 2).translate(7.5, 0, 6.5)), p = g.attributes.position, uv = g.attributes.uv, col = g.attributes.color || g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.count * 3), 3)).attributes.color;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), cx = Math.min(cols - 2, Math.max(1, x | 0)), cz = Math.min(rows - 2, Math.max(1, z | 0)); let d = 9;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (hard(cx + a, cz + b)) { const s = skin((cz + b) * cols + cx + a), ex = Math.abs(x - cx - a - 0.5), ez = Math.abs(z - cz - b - 0.5); d = Math.min(d, s === 'pillar' || s === 'wall' ? Math.hypot(Math.max(ex - 0.45, 0), Math.max(ez - 0.45, 0)) : Math.max(0, Math.hypot(ex, ez) - 0.36)); }
        const heap = Math.pow(clamp(1 - d / (0.10 + 0.26 * noise(x, z, 1.4, 81))), 1.6) * (0.05 + 0.14 * smooth(0.2, 0.9, noise(x, z, 0.8, 82))), tile = paved(cx, cz) && Math.abs(x - mid[0]) < 2.5 && Math.abs(z - mid[1]) < 2.5;
        let y = -0.014 + (noise(x, z, 2.1, 83) - 0.5) * 0.016 + heap; if (tile) y = -0.05 + 0.07 * smooth(0.52, 0.8, noise(x, z, 1.1, 84)) + heap;
        if (mid && Math.hypot(x - mid[0], z - mid[1]) < 1.7) y = -0.16;
        p.setY(i, y); uv.setXY(i, x / 4.3, z / 4.3);
        const wx = x + (noise(x, z, 3.1, 31) - 0.5) * 0.12, wz = z + (noise(x, z, 3.1, 32) - 0.5) * 0.12, odd = (Math.floor(wx) + Math.floor(wz)) & 1, e = Math.min(Math.abs(wx - Math.round(wx)), Math.abs(wz - Math.round(wz))), t = noise(x, z, 0.9, 33) * 0.8 + heap * 6;
        const c = ramp(CHECK[odd], t).lerp(ramp(CHECK[1 - odd], t), 0.5 * (1 - smooth(0, 0.09, e))).lerp(SNOW[2], clamp(heap * 7) * 0.6), s = 0.74 + 0.26 * smooth(0, 0.24, d + heap); col.setXYZ(i, c.r * s, c.g * s, c.b * (s + 1) / 2);
      }
      p.needsUpdate = uv.needsUpdate = col.needsUpdate = true; g.computeVertexNormals(); g.attributes.normal.needsUpdate = true;
      const floor = new THREE.Mesh(g, M.snow); floor.receiveShadow = true; group.add(floor);
    }
    const posts = G.pillars.map((g, i) => inst(g, i ? M.prop : M.dyn, n)), ao = inst(G.ao, M.ao, n, false), man = inst(geo.snowman, M.prop, 16), rock = inst(geo.boulder, M.prop, 16), relics = G.relic.map(g => inst(g, M.stone, 24, false)), straw = G.straw.map(g => inst(g, M.blade, 40, false)), peb = inst(geo.rocks, M.prop, 40, false); ao.renderOrder = 1;
    for (let y = 1; y < rows - 1; y++) for (let x = 1; x < cols - 1; x++) {
      const j = y * cols + x, cx = x + 0.5, cz = y + 0.5;
      if (!hard(x, y)) {
        if (paved(x, y)) continue;
        if (hsh(x, y, 21) < 0.12) put(relics[(hsh(x, y, 22) * 4) | 0], cx, -0.002, cz, 1, 1, 1, ((hsh(x, y, 23) * 4) | 0) * Math.PI / 2);
        else if (hsh(x, y, 24) < 0.1) put(peb, x + 0.2 + hsh(x, y, 25) * 0.6, -0.02, y + 0.2 + hsh(x, y, 26) * 0.6, 0.26, 0.2, 0.26, hsh(x, y, 27) * 6);
        continue;
      }
      const s = skin(j), ry = hsh(x, y, 3) * TAU, big = s === 'pillar' ? 1.42 : 1.25; put(ao, cx, 0.03, cz, big, 1, big);
      if (s === 'pillar') {
        const v = [0, 1, 2, 1, 2][(x * 7 + y * 3 + (hsh(x, y, 6) * 3 | 0)) % 5], t = 1.0 + hsh(x, y, 5) * 0.1;
        put(posts[v], cx, Hh.pillar / 2, cz, 1, 1, 1, 0, C.setRGB(t, t, t)); occ.post.push([cx, cz, 0]);
        if (hsh(x, y, 12) < 0.2) { const e = hsh(x, y, 13) < 0.5 ? -1 : 1; put(straw[x & 1], cx + e * 0.45, 0, cz + 0.42, 0.7, 0.6, 0.7, ry); }
      } else if (s === 'rock') { put(rock, cx, -0.02, cz, 1, 1, 1, ry); occ.rock.push([cx, cz, ry]); } else { const a = (hsh(x, y, 3) - 0.5) * 0.9; put(man, cx, 0, cz, 1, 1, 1, a); occ.man.push([cx, cz, a]); }
    }
    group.add(...posts, ao, man, rock, ...relics, ...straw, peb);
    k.sparkle = [];
    if (mid) plaza(group, cells, mid, k);
    const list = (g, a, s = 0.985) => [g, a.map(([x, z, ry]) => T.mat4(x, 0, z, s, s, s, ry))];
    k.occluders = [list(G.postOcc, occ.post, 1), list(geo.snowman, occ.man), list(geo.boulder, occ.rock)];
    return { pillars: posts[0], hardAo: ao, glints: k.sparkle };
  }
  // The plaza: slate paving round the calendar stone; it is walked over like any tile.
  function plaza(group, cells, [cx, cz], k) {
    const M = k.mats, G = k.geo, R = 1.84, m = mesher(), r = rng(77);
    for (const [x, y] of cells) {
      const pts = [];
      for (let i = 0; i < 4; i++) {
        const px = x + 0.26 + (i & 1) * 0.48 + (r() - 0.5) * 0.2, pz = y + 0.26 + (i >> 1) * 0.48 + (r() - 0.5) * 0.2, d = Math.hypot(px - cx, pz - cz); if (d < R + 0.06) continue;
        pts.push([px, pz, [[1, 0, x + 1], [-1, 0, -x], [0, 1, y + 1], [0, -1, -y], [(cx - px) / d, (cz - pz) / d, (cx * (cx - px) + cz * (cz - pz)) / d - R]]]);
      }
      flagstones(m, pts, 0.7, 0.04, 0.004, r, SLATE);
    }
    const n = 20, ra = 1.58, rim = pal('#aebbd2', '#94a3bd');   // the kerb: dressed blocks
    for (let i = 0; i < n; i++) { const g = 0.014, a0 = i / n * TAU + g, a1 = (i + 1) / n * TAU - g, p = []; for (let q = 0; q <= 3; q++) { const a = a0 + (a1 - a0) * q / 3; p.push([cx + Math.cos(a) * (R - 0.02), cz + Math.sin(a) * (R - 0.02)]); } for (let q = 3; q >= 0; q--) { const a = a0 + (a1 - a0) * q / 3; p.push([cx + Math.cos(a) * ra, cz + Math.sin(a) * ra]); } slab(m, p, 0.014, rim[i & 1], r, 1); }
    const mesh = new THREE.Mesh(m.done(), M.stone); mesh.userData.once = true; mesh.receiveShadow = true; group.add(mesh);
    M.disc = M.disc || glaze(std(Object.assign({ roughness: 0.75 }, calendar())), 0.5); G.disc = G.disc || new THREE.CircleGeometry(1.6, 64).rotateX(-Math.PI / 2);
    const disc = new THREE.Mesh(G.disc, M.disc); disc.position.set(cx, 0.002, cz); disc.receiveShadow = true; group.add(disc);
    k.sparkle.push([cx, 0.02, cz, '#5fd0ff', 1.6, 0.22]);
  }
  return { makeKit, buildWorld, buildLevel };
}
