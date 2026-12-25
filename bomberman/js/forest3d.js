// ================= BOSQUE in sculpted 3D (WebGL · Three.js) =================
// World 1 built from real models: the props are sculpted and baked in Blender (tools/forest_kit.py →
// models/forest-*), and this module dresses the scene with generated turf, foliage, terrain and water.
// board3d.js hands over its helpers and keeps the camera, the lights and the decision of when to render; if this
// pack can't be loaded, it falls back to its own procedural forest.
//
// Breakable things are wood (firewood stacks), everything that stops a blast is stone or plant.
import * as THREE from '../vendor/three.module.min.js';
import { OBJS, DATA } from '../models/forest-kit.js';

const COLS = 15, ROWS = 13, TAU = Math.PI * 2;
const FILES = { s: ['forest-s-color.webp', 'forest-s-normal.webp'], d: ['forest-d-color.webp', 'forest-d-normal.webp'] };   // static scenery · props the fx layer draws too

// Load the models and their textures; resolves to { makeKit, buildWorld, buildLevel } for board3d.js.
export async function load(T) {
  const files = new THREE.TextureLoader(), sheet = {};
  await Promise.all(Object.entries(FILES).map(async ([id, names]) => {
    const [map, normalMap] = await Promise.all(names.map(f => files.loadAsync(new URL('../models/' + f, import.meta.url).href)));
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = normalMap.anisotropy = 8;
    sheet[id] = { map, normalMap };
  }));
  return forest(T, unpack(), sheet);
}

function unpack() {
  const bin = atob(DATA), buf = new Uint8Array(bin.length), geo = {};
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  for (const name in OBJS) {
    const { v, i, at, lo, hi } = OBJS[name], b = buf.buffer;
    const q = new Uint16Array(b, at, v * 3), uq = new Uint16Array(b, at + v * 6, v * 2), ix = new Uint16Array(b, at + v * 10, i), nq = new Int8Array(b, at + v * 10 + i * 2, v * 3);
    const g = geo[name] = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(q, (t, k) => lo[k % 3] + t / 65535 * (hi[k % 3] - lo[k % 3])), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(nq, t => t / 127), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(uq, t => t / 65535), 2));
    g.setIndex(new THREE.BufferAttribute(ix.slice(), 1));
  }
  return geo;
}

function forest(T, geo, sheet) {
  const { hsh, rng, lin, mixC, inst, put } = T;
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const X = V(), SIDE = V(), NL = V(), NR = V(), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = V(), C = new THREE.Color();
  const clamp = t => Math.max(0, Math.min(1, t)), smooth = (a, b, t) => { t = clamp((t - a) / (b - a)); return t * t * (3 - 2 * t); };
  const ramp = (cs, t) => { t = clamp(t) * (cs.length - 1); const i = Math.min(cs.length - 2, t | 0); return mixC(cs[i], cs[i + 1], t - i); };
  const pal = (...hex) => hex.map(lin);

  // ---------- mesh building ----------
  // Collects vertices (position, normal, colour, uv) and triangles into one geometry.
  function mesher() {
    const p = [], n = [], c = [], u = [], ix = [];
    return {
      v(a, m, col, k = 1) { p.push(a.x, a.y, a.z); n.push(m.x, m.y, m.z); c.push(col.r * k, col.g * k, col.b * k); u.push(a.x * 0.5, a.z * 0.5); return p.length / 3 - 1; },
      t(...i) { ix.push(...i); },
      add(g, color, m4) {   // append a ready-made geometry; color: a Color or (x, y, z, nx, ny, nz) => Color
        g = g.clone(); if (m4) g.applyMatrix4(m4);
        const P = g.attributes.position, N = g.attributes.normal, o = p.length / 3;
        for (let i = 0; i < P.count; i++) this.v(X.fromBufferAttribute(P, i), NL.fromBufferAttribute(N, i), typeof color === 'function' ? color(P.getX(i), P.getY(i), P.getZ(i), N.getX(i), N.getY(i), N.getZ(i)) : color);
        if (g.index) for (const i of g.index.array) ix.push(o + i); else for (let i = 0; i < P.count; i++) ix.push(o + i);
        g.dispose();
      },
      done() {
        const g = new THREE.BufferGeometry();
        for (const [k, a, s] of [['position', p, 3], ['normal', n, 3], ['color', c, 3], ['uv', u, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
        g.setIndex(ix); return g;
      },
    };
  }
  // One leaf: two triangles folded along the midrib, shaded with the normal of the crown it belongs to.
  function leaf(m, at, fwd, up, L, W, light, base, tip, fold = 0.25) {
    SIDE.crossVectors(fwd, up).normalize();
    const mid = mixC(base, tip, 0.55);
    NL.copy(light).addScaledVector(SIDE, -0.4).normalize(); NR.copy(light).addScaledVector(SIDE, 0.4).normalize();
    const a = m.v(X.copy(at).addScaledVector(fwd, -L / 2), light, base), b = m.v(X.copy(at).addScaledVector(fwd, L / 2), light, tip);
    const l = m.v(X.copy(at).addScaledVector(SIDE, -W / 2).addScaledVector(up, W * fold), NL, mid), r = m.v(X.copy(at).addScaledVector(SIDE, W / 2).addScaledVector(up, W * fold), NR, mid);
    m.t(a, r, b, a, b, l);
  }
  // A crown of leaves over a cluster of puffs [x, y, z, radius], with a dark core so no sky shows through.
  const CROWN = pal('#1f5120', '#357d28', '#5fa834', '#9ccb48', '#dcea7e');
  function crown(m, puffs, r, { L = 0.17, W = 0.1, dens = 1900, colors = CROWN } = {}) {
    const d = V(), at = V(), f = V(), up = V(), lit = V(), lo = Math.min(...puffs.map(q => q[1] - q[3])), hi = Math.max(...puffs.map(q => q[1] + q[3]));
    const cx = puffs.reduce((s, q) => s + q[0], 0) / puffs.length, cz = puffs.reduce((s, q) => s + q[2], 0) / puffs.length;
    for (const q of puffs) {
      m.add(new THREE.IcosahedronGeometry(q[3] * 0.84, 1), (x, y) => mixC(colors[0], colors[1], (y - lo) / (hi - lo) * 0.7).multiplyScalar(0.62), T.mat4(q[0], q[1], q[2]));
      const n = Math.round(dens * q[3] * q[3] * (0.017 / (L * W)));
      for (let i = 0; i < n; i++) {
        const y = 1 - 2 * (i + 0.5) / n, a = i * 2.39996 + r() * 0.7, s = Math.sqrt(1 - y * y);
        if (y < -0.7) continue;   // nobody looks at a crown from below
        d.set(Math.cos(a) * s, y, Math.sin(a) * s);
        at.set(q[0], q[1], q[2]).addScaledVector(d, q[3] * (0.86 + r() * 0.2));
        if (puffs.some(o => o !== q && Math.hypot(at.x - o[0], at.y - o[1], at.z - o[2]) < o[3] * 0.84)) continue;   // buried in the next puff
        f.set(r() - 0.5, -0.35 - r() * 0.5, r() - 0.5).addScaledVector(d, 0.35).normalize();      // leaves hang and point outwards
        up.copy(d).addScaledVector(f, -d.dot(f)).add(X.set(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(0.7)).normalize();
        lit.set(at.x - cx, 0, at.z - cz).multiplyScalar(0.45).add(d).add(X.set(0, 0.45, 0)).normalize();
        const t = 0.08 + 0.42 * (at.y - lo) / (hi - lo) + 0.24 * (d.y * 0.6 - d.x * 0.35 + d.z * 0.15) + r() * 0.34, k = 0.8 + r() * 0.4;
        leaf(m, at, f, up, L * k, W * k, lit, ramp(colors, t - 0.12), ramp(colors, t + 0.16));
      }
    }
  }
  const TREES = [
    [[0.02, 2.02, 0, 0.6], [-0.46, 1.66, 0.12, 0.44], [0.5, 1.76, -0.1, 0.46], [0.16, 1.5, 0.42, 0.36], [-0.08, 1.72, -0.46, 0.42], [0.1, 2.46, 0.05, 0.38], [-0.3, 2.24, -0.2, 0.36]],
    [[0.05, 2.22, 0.02, 0.52], [-0.42, 1.72, 0.1, 0.4], [0.44, 1.92, -0.08, 0.42], [0.22, 1.38, 0.36, 0.3], [-0.22, 2.02, -0.36, 0.4], [0.06, 2.7, 0, 0.36], [-0.14, 3.02, 0.02, 0.24], [0.36, 2.42, 0.2, 0.3]],
  ];
  // A fir: skirts of drooping boughs, brighter at the tips.
  function fir(r) {
    const m = mesher(), g = pal('#16402a', '#1f5d38', '#3b8a4a', '#86c25c'), bark = pal('#4a3220', '#7a5433'), at = V(), f = V(), up = V(), lit = V();
    m.add(new THREE.CylinderGeometry(0.05, 0.13, 0.9, 8), (x, y) => mixC(bark[0], bark[1], y), T.mat4(0, 0.42, 0));
    for (let t = 0; t < 8; t++) for (let lay = 0; lay < 2; lay++) {
      const y = 0.62 + t * 0.29 - lay * 0.07, R = (0.86 - t * 0.098) * (lay ? 1 : 0.8), n = 20 - t;
      for (let i = 0; i < n; i++) {
        const a = (i + lay * 0.5) / n * TAU + t * 0.37 + r() * 0.12, L = R * (0.88 + r() * 0.24), dr = 0.42 + r() * 0.1;
        f.set(Math.cos(a), -dr, Math.sin(a)).normalize(); up.set(Math.cos(a) * dr, 1, Math.sin(a) * dr).normalize();
        at.set(Math.cos(a) * L * 0.5, y - L * dr * 0.4 + 0.12, Math.sin(a) * L * 0.5); lit.set(Math.cos(a), 0.75, Math.sin(a)).normalize();
        leaf(m, at, f, up, L * 1.06, L * 0.42 + 0.06, lit, ramp(g, lay * 0.12), ramp(g, 0.55 + t * 0.03 + r() * 0.25 - lay * 0.1), -0.18);
      }
    }
    return m.done();
  }
  // Blades that rise and curl over: [height, reach] ranges; dir fixes the way they lean (a mown lawn) or null for a tuft.
  function blades(m, r, n, place, h0, hv, reach, w0, colors, dir) {
    const up = V(), b = V();
    for (let i = 0; i < n; i++) {
      const [bx, bz] = place(i), a = dir === null ? Math.atan2(bz, bx) + (r() - 0.5) * 0.9 : dir + (r() - 0.5) * 1.5, h = h0 + r() * hv, ln = reach * (0.5 + r()), dx = Math.cos(a), dz = Math.sin(a), tw = a + Math.PI / 2 + (r() - 0.5) * 1.2, w = w0 * (0.7 + r() * 0.6);
      const px = Math.cos(tw) * w, pz = Math.sin(tw) * w, t = r();
      up.set(dx * 0.35, 1, dz * 0.35).normalize();
      const lo = ramp(colors, t * 0.18), mid = ramp(colors, 0.34 + t * 0.2), hi = ramp(colors, 0.66 + t * 0.34);
      const q = [m.v(b.set(bx - px, 0, bz - pz), up, lo), m.v(b.set(bx + px, 0, bz + pz), up, lo), m.v(b.set(bx + dx * ln * 0.3 - px * 0.8, h * 0.6, bz + dz * ln * 0.3 - pz * 0.8), up, mid), m.v(b.set(bx + dx * ln * 0.3 + px * 0.8, h * 0.6, bz + dz * ln * 0.3 + pz * 0.8), up, mid), m.v(b.set(bx + dx * ln, h, bz + dz * ln), up, hi)];
      m.t(q[0], q[1], q[3], q[0], q[3], q[2], q[2], q[3], q[4]);
    }
  }
  function fern(r, n, L) {
    const m = mesher(), g = pal('#1f5a24', '#3f8f2e', '#83c13e', '#c3e36a'), a0 = r() * 6, p = V(), up = V(), q = V();
    for (let f = 0; f < n; f++) {
      const a = a0 + f / n * TAU + (r() - 0.5) * 0.4, len = L * (0.75 + r() * 0.45), dx = Math.cos(a), dz = Math.sin(a), k = 0.8 + r() * 0.35;
      const at = t => p.set(dx * len * t, (Math.sin(t * 2.1) * 0.62 - t * t * 0.32) * len * k, dz * len * t);
      for (let j = 0; j < 11; j++) {
        const t = 0.1 + j * 0.082, w = len * 0.3 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.86)), 0.8), c0 = ramp(g, t * 0.45), c1 = ramp(g, 0.45 + t * 0.5);
        for (const s of [-1, 1]) {
          up.set(dx * 0.3 - s * dz * 0.25, 1, dz * 0.3 + s * dx * 0.25).normalize();
          const i0 = m.v(q.copy(at(t - 0.035)), up, c0), i1 = m.v(q.copy(at(t + 0.045)), up, c0), i2 = m.v(q.copy(at(Math.min(1, t + 0.09))).add(X.set(-dz * s * w, -w * 0.18, dx * s * w)), up, c1);
          m.t(i0, i1, i2);
        }
      }
    }
    return m.done();
  }
  // A flower on its stem; the petals are white so each instance can be tinted.
  function flower(petals, R, W, h, cup) {
    const m = mesher(), white = lin('#ffffff'), shade = lin('#d9d4e6'), heart = pal('#e89a1c', '#ffd84a'), green = pal('#3f7f2a', '#6fae3c'), f = V(), up = V(), at = V(), y = V(0, 1, 0);
    leaf(m, at.set(0, h / 2, 0), y, V(0, 0, 1), h, 0.02, V(0, 1, 0.3).normalize(), green[0], green[1]);
    leaf(m, at.set(0.03, h * 0.32, 0), f.set(0.8, 0.6, 0), up.set(-0.6, 0.8, 0), 0.08, 0.03, y, green[0], green[1]);
    for (let i = 0; i < petals; i++) {
      const a = i / petals * TAU; f.set(Math.cos(a), cup, Math.sin(a)).normalize(); up.set(-Math.cos(a) * cup, 1, -Math.sin(a) * cup).normalize();
      leaf(m, at.set(0, h, 0).addScaledVector(f, R * 0.6), f, up, R, W, y, shade, white, 0.12);
    }
    m.add(new THREE.SphereGeometry(R * 0.32, 7, 4), (px, py) => mixC(heart[0], heart[1], (py - h) * 60), T.mat4(0, h + 0.004, 0, 1, 0.6, 1));
    return m.done();
  }
  // Ivy: strands that hang from a wall top (y = 0) with leaves on both sides.
  function ivy(r) {
    const m = mesher(), g = pal('#1f5b22', '#3d8a2c', '#7dbb3f'), out = V(0, 0.25, 1).normalize(), at = V(), f = V(), up = V();
    for (let s = 0; s < 5; s++) {
      const x0 = (s - 2) * 0.12 + (r() - 0.5) * 0.08, len = 0.24 + r() * 0.34, ph = r() * 6, n = Math.round(len / 0.045);
      for (let i = 0; i <= n; i++) {
        const t = i / n, side = i % 2 ? 1 : -1, x = x0 + Math.sin(t * 4 + ph) * 0.035, y = 0.02 - t * len, c = r();
        f.set(side * 0.8, -0.65, 0.25).normalize(); up.set(side * 0.1, 0.35, 0.95).normalize();
        leaf(m, at.set(x + side * 0.028, y, 0.035 + r() * 0.03), f, up, 0.082 * (1.1 - t * 0.35), 0.06 * (1.1 - t * 0.35), out, ramp(g, c * 0.4), ramp(g, 0.4 + c * 0.6));
      }
    }
    return m.done();
  }

  // ---------- flagstones: Voronoi cells shrunk, rounded and bevelled into slabs ----------
  function cut(poly, nx, nz, d) {   // keep the part of the polygon where n·p < d
    const o = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], da = a[0] * nx + a[1] * nz - d, db = b[0] * nx + b[1] * nz - d;
      if (da < 0) o.push(a);
      if (da < 0 !== db < 0) { const t = da / (da - db); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    return o;
  }
  // pts: [x, z, extra cuts [[nx, nz, d]…], own height]; every stone: a top, a worn rim and its sides
  function flagstones(m, pts, reach, gap, top, r, tones) {
    for (const p of pts) {
      let poly = [[p[0] - reach, p[1] - reach], [p[0] + reach, p[1] - reach], [p[0] + reach, p[1] + reach], [p[0] - reach, p[1] + reach]];
      for (const [nx, nz, d] of p[2] || []) poly = cut(poly, nx, nz, d - gap / 2);
      for (const o of pts) {
        const dx = o[0] - p[0], dz = o[1] - p[1], l = Math.hypot(dx, dz); if (o === p || l > reach * 2.4 || l < 1e-4) continue;
        poly = cut(poly, dx / l, dz / l, ((p[0] + o[0]) / 2 * dx + (p[1] + o[1]) / 2 * dz) / l - gap / 2);
      }
      slab(m, poly, (p[3] === undefined ? top : p[3]) + (r() - 0.5) * 0.02, ramp(tones, r()), r);
    }
  }
  function slab(m, poly, y, col, r, round = 2) {
    if (poly.length < 3) return;
    for (let k = 0; k < round; k++) poly = poly.flatMap((a, i) => { const b = poly[(i + 1) % poly.length], q = k ? 0.25 : 0.16; return [[a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q], [a[0] + (b[0] - a[0]) * (1 - q), a[1] + (b[1] - a[1]) * (1 - q)]]; });
    let cx = 0, cz = 0; for (const q of poly) { cx += q[0] / poly.length; cz += q[1] / poly.length; }
    const n = poly.length, up = V(0, 1, 0), nn = V(), pt = V(), rim = [], edge = [], foot = [], tilt = [(r() - 0.5) * 0.06, (r() - 0.5) * 0.06], h = (x, z) => y + (x - cx) * tilt[0] + (z - cz) * tilt[1];
    const c = m.v(pt.set(cx, h(cx, cz) + 0.004, cz), up, col, 1.06);
    for (const [x, z] of poly) {
      const l = Math.hypot(x - cx, z - cz) || 1, ox = (x - cx) / l, oz = (z - cz) / l, b = Math.min(0.03, l * 0.3), ix = x - ox * b, iz = z - oz * b;
      rim.push(m.v(pt.set(ix, h(ix, iz), iz), nn.set(ox * 0.25, 1, oz * 0.25).normalize(), col, 1));
      edge.push(m.v(pt.set(x, h(x, z) - 0.022, z), nn.set(ox * 0.9, 0.6, oz * 0.9).normalize(), col, 0.92));
      foot.push(m.v(pt.set(x, y - 0.1, z), nn.set(ox, 0, oz), col, 0.45));
    }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; m.t(c, rim[j], rim[i], rim[i], rim[j], edge[j], rim[i], edge[j], edge[i], edge[i], edge[j], foot[j], edge[i], foot[j], foot[i]); }
  }

  // ---------- the lie of the land ----------
  const curve = pts => new THREE.CatmullRomCurve3(pts.map(([x, z]) => V(x, 0, z)));
  const STREAM = curve([[22, -13], [19.8, -6.5], [18.7, -1], [19.2, 4], [18.5, 9], [17.9, 13], [15, 16], [11.2, 16.5], [7.3, 17.3], [3, 16.9], [-1, 17.9], [-7, 17.3], [-15, 19]]).getSpacedPoints(110);
  const TRAIL = curve([[7.5, 14], [7.3, 15.4], [7.35, 18.8], [7.9, 21], [7.6, 23.6], [8.3, 26.4], [7.6, 30], [7.4, 36]]).getSpacedPoints(66);
  const FIRE = [7.55, 23.5];   // the camp at the end of the trail: what a phone held upright shows below the arena
  const camped = (x, z) => Math.hypot(x - FIRE[0], z - FIRE[1]) < 1.75 || Math.hypot(x - 4.75, z - 22.6) < 1.55;
  const near = (line, x, z) => { let b = 1e9; for (const p of line) { const dx = p.x - x, dz = p.z - z, d = dx * dx + dz * dz; if (d < b) b = d; } return Math.sqrt(b); };
  const outside = (x, z) => Math.hypot(Math.max(-x, x - COLS, 0), Math.max(-z, z - ROWS, 0));   // distance from the arena
  const noise = (x, z, f, s) => T.vnoise(x * f + 64, z * f + 64, 4096, s);
  function land(x, z, s = near(STREAM, x, z)) {
    const d = outside(x, z), south = smooth(ROWS - 3, ROWS + 1, z);
    const hill = smooth(2, 8, d) * (0.85 - south * 0.72) * Math.max(0, 0.15 + 1.1 * noise(x, z, 0.3, 5)), bump = smooth(1.5, 2.6, d) * 0.1 * (noise(x, z, 1.1, 9) - 0.5);
    return -0.1 + (hill + bump) * smooth(0.7, 2.4, s) - 0.34 * (1 - smooth(0.4, 1.05, s));
  }

  // ---------- materials and shared geometry ----------
  // Foliage is shaded with its crown's normals from both sides: undo three's back-face flip.
  const steady = mat => { mat.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')); }; mat.customProgramCacheKey = () => 'steady'; return mat; };
  function makeKit(w) {
    const std = o => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.9, metalness: 0 }, o)), k = { mats: {}, geo: {}, theme: 'forest', sculpted: true }, Hh = w.scene3d.heights, r = rng(11), o = w.outside;
    const M = k.mats, G = k.geo;
    M.prop = std(Object.assign({ roughness: 0.82 }, sheet.s)); M.dyn = std(Object.assign({ roughness: 0.78 }, sheet.d));
    M.pillar = M.dyn; M.brick = M.dyn;
    M.shroom = std(Object.assign({ roughness: 0.42, emissive: lin('#ffffff'), emissiveMap: sheet.s.map, emissiveIntensity: 0.22 }, sheet.s));   // toadstools glow faintly
    M.leaf = steady(std({ vertexColors: true, roughness: 0.72, side: THREE.DoubleSide }));
    M.blade = steady(std({ vertexColors: true, roughness: 0.86, side: THREE.DoubleSide }));
    M.vc = std({ vertexColors: true, roughness: 0.85 });
    M.glass = std({ color: lin(o.lantern.light), emissive: lin(o.lantern.glow), emissiveIntensity: 5, roughness: 0.3 });
    M.eye = std({ color: lin('#ffcf6a'), emissive: lin('#ff9a1f'), emissiveIntensity: 1.6, roughness: 0.25 });
    M.base = std({ color: lin(w.scene3d.base), roughness: 1 });
    const [sa, sh] = T.stoneTex(['#ffffff', '#a8a8a8'], 47); M.stone = std({ vertexColors: true, map: T.tex(sa, true), normalMap: T.tex(T.normalFrom(sh, 2.6), false), roughness: 0.84 });
    M.ao = T.aoDecal(0.72); G.ao = T.aoPlane();
    M.halo = new THREE.MeshBasicMaterial({ map: T.softSpot(), color: lin('#39d8cf'), transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending });
    // the game places posts and blocks by their centre
    const centred = (g, h) => g.clone().translate(0, -h / 2, 0);
    G.pillar = centred(geo.pillarA, Hh.pillar); G.pillars = [G.pillar, centred(geo.pillarB, Hh.pillar), centred(geo.pillarC, Hh.pillar)];
    G.bricks = [centred(geo.logsA, Hh.brick), centred(geo.logsB, Hh.brick)]; G.brick = G.bricks[0];
    k.pickBrick = j => { const q = hsh(j, 7, 3); return [q < 0.5 ? 0 : 1, (q * 4 | 0) % 2 ? Math.PI : 0]; };   // which stack, and which way round
    // what flies when a stack breaks: half logs, splinters and leaves
    const sp = mesher(), wood = pal('#8a4a22', '#e0a562', '#ffe0a8'); sp.add(new THREE.BoxGeometry(0.05, 0.035, 0.3, 1, 1, 2), (x, y, z) => ramp(wood, Math.abs(z) * 5 + y * 4 + 0.2));
    const lf = mesher(); leaf(lf, V(), V(0, 0, 1), V(0, 1, 0), 0.15, 0.085, V(0, 1, 0), lin('#ffffff'), lin('#ffffff'));
    k.pieces = [{ geo: geo.logChunk, mat: M.dyn, r: 0.15 }, { geo: sp.done(), mat: M.vc, r: 0.02 }, { geo: G.leafBit = lf.done(), mat: M.leaf, r: 0.01 }];
    // low stand-ins that hide whatever walks behind a post
    const oc = mesher(); for (const [y, h, b] of [[0.055, 0.2, 0.9], [0.3, 0.3, 0.8], [0.53, 0.18, 0.885]]) oc.add(new THREE.BoxGeometry(b, h, b), C.set('#000'), T.mat4(0, y, 0)); G.pillarOcc = oc.done();
    // foliage
    G.crowns = TREES.map((p, i) => { const m = mesher(); crown(m, p, rng(21 + i)); return m.done(); }); G.fir = fir(rng(31));
    { const m = mesher(); crown(m, [[0, 0.2, 0, 0.3], [0.25, 0.14, 0.07, 0.22], [-0.23, 0.13, -0.02, 0.22], [0.04, 0.31, -0.08, 0.22]], rng(41), { L: 0.12, W: 0.075, dens: 2100 }); G.bush = m.done(); }
    const GRASS = pal('#2c6a1c', '#4c9a2c', '#7cc23e', '#b9e25c'), WILD = pal('#234f18', '#437f28', '#7eb23c', '#c6da66');
    G.turf = [0, 1, 2].map(i => { const m = mesher(), q = rng(51 + i), n = 21; blades(m, q, n * n, j => [((j % n) + q()) / n * 1.06 - 0.53, (((j / n) | 0) + q()) / n * 1.06 - 0.53], 0.04, 0.045, 0.05, 0.011, GRASS, 0); return m.done(); });
    G.tuft = [0, 1].map(i => { const m = mesher(), q = rng(61 + i); blades(m, q, 13, () => { const a = q() * TAU, d = 0.02 + q() * 0.06; return [Math.cos(a) * d, Math.sin(a) * d]; }, 0.13, 0.17, 0.12, 0.014, WILD, null); return m.done(); });
    G.reed = (() => { const m = mesher(), q = rng(71); blades(m, q, 11, () => [(q() - 0.5) * 0.22, (q() - 0.5) * 0.22], 0.4, 0.35, 0.1, 0.016, WILD, null); for (let i = 0; i < 3; i++) { const x = (q() - 0.5) * 0.2, z = (q() - 0.5) * 0.2, h = 0.6 + q() * 0.2; m.add(new THREE.CylinderGeometry(0.006, 0.008, h, 4), WILD[1], T.mat4(x, h / 2, z)); m.add(new THREE.CapsuleGeometry(0.026, 0.11, 3, 8), lin('#7a4a26'), T.mat4(x, h, z)); } return m.done(); })();
    G.ferns = [fern(rng(81), 9, 0.44), fern(rng(82), 12, 0.5)];
    G.daisy = flower(8, 0.045, 0.03, 0.085, 0.12); G.bell = flower(5, 0.07, 0.06, 0.2, 0.7);
    G.ivy = [ivy(rng(91)), ivy(rng(92))];
    { const m = mesher(), g = pal('#2f7a35', '#6fb648'), up = V(0, 1, 0), c = m.v(X.set(0, 0.006, 0), up, g[1]), ring = []; for (let i = 0; i <= 15; i++) { const a = 0.25 + i / 15 * (TAU - 0.5); ring.push(m.v(V(Math.cos(a) * 0.15, 0, Math.sin(a) * 0.15), up, mixC(g[0], g[1], 0.3 + 0.4 * (i % 2)))); } for (let i = 0; i < 15; i++) m.t(c, ring[i + 1], ring[i]); G.pad = m.done(); }
    G.pane = new THREE.BoxGeometry(0.15, 0.2, 0.15).translate(0.33, 0.965, 0); G.eyes = (() => { const m = mesher(); for (const s of [-1, 1]) m.add(new THREE.SphereGeometry(0.083, 14, 10), C.set('#fff'), T.mat4(s * 0.145, 0.9, 0.236)); return m.done(); })();
    return k;
  }

  // ---------- the clearing around the arena ----------
  function buildWorld(group, k, w) {   // dressed once: coming back to the forest reuses it
    const b = k.built || (k.built = dress(new THREE.Group(), k, w));
    group.add(b.group); return b;
  }
  function dress(group, k, w) {
    const M = k.mats, G = k.geo, r = rng(5), lamps = [], glints = [], add = (...m) => { group.add(...m); return m[0]; };
    const at = (mesh, x, z, s = 1, ry = r() * TAU, col = null, dy = 0, sy = s) => put(mesh, x, land(x, z) + dy, z, s, sy, s, ry, col);
    // terrain: rolling ground with a stream bed, painted by what grows on it
    {
      const g = new THREE.PlaneGeometry(46, 55, 150, 180).rotateX(-Math.PI / 2).translate(7.5, 0, 10), p = g.attributes.position, col = new Float32Array(p.count * 3), uv = g.attributes.uv;
      const turf = pal('#4c7a28', '#6f9c36', '#93b648'), soil = lin('#8d7448'), silt = lin('#5b6a4c');
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), s = near(STREAM, x, z), d = outside(x, z);
        p.setY(i, land(x, z, s)); uv.setXY(i, x / 2.6, z / 2.6);
        const c = ramp(turf, noise(x, z, 0.55, 3) * 1.1 - 0.05), bare = Math.max(1 - smooth(0.62, 1.15, s), (1 - smooth(1.2, 1.9, d)) * 0.75, smooth(0.62, 0.8, noise(x, z, 0.8, 21)) * 0.55, (1 - smooth(0.9, 2.3, Math.hypot(x - FIRE[0], z - FIRE[1]) + noise(x, z, 1.6, 23) * 0.5)) * 0.9);
        c.lerp(soil, bare); if (s < 0.75) c.lerp(silt, 1 - smooth(0.3, 0.75, s));
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
      const a = [90, 62, 40], [alb, hgt] = T.paint(256, (u, v, q) => { const n = T.fbm(u * 6, v * 6, 6, 41, 3), m = T.vnoise(u * 40, v * 40, 40, 43); q[0] = q[1] = q[2] = 178 + n * 70 + (m - 0.5) * 34; q[3] = a[0] + n * a[1] + m * a[2]; });
      const mesh = add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, map: T.tex(alb, true), normalMap: T.tex(T.normalFrom(hgt, 2), false), roughness: 1 }))); mesh.receiveShadow = true;
      const far = add(new THREE.Mesh(new THREE.PlaneGeometry(140, 140).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: lin('#5d8530'), roughness: 1 }))); far.position.set(7.5, -0.5, 6.5);
      const base = add(new THREE.Mesh(new THREE.BoxGeometry(COLS, 0.3, ROWS), M.base)); base.position.set(7.5, -0.2, 6.5); base.receiveShadow = true;
    }
    water(group, glints);
    // flagstones: a walk around the walls, and a trail that crosses the stream over a log bridge
    {
      const pts = [], m = mesher(), step = 0.43;
      for (let z = -1.55; z < ROWS + 1.6; z += step) for (let x = -1.55; x < COLS + 1.6; x += step) {
        const px = x + (r() - 0.5) * 0.26, pz = z + (r() - 0.5) * 0.26, d = outside(px, pz); if (d < 0.08 || d > 1.55 || r() < (d > 1.05 ? 0.4 : 0.05)) continue;
        pts.push([px, pz, [px < 0 ? [1, 0, 0] : px > COLS ? [-1, 0, -COLS] : null, pz < 0 ? [0, 1, 0] : pz > ROWS ? [0, -1, -ROWS] : null].filter(Boolean)]);
      }
      for (let i = 1; i < TRAIL.length - 1; i++) for (let e = -1; e <= 1; e++) { const p = TRAIL[i], px = p.x + e * 0.4 + (r() - 0.5) * 0.18, pz = p.z + (r() - 0.5) * 0.14; if (near(STREAM, px, pz) > 1 && outside(px, pz) > 1.6 && Math.hypot(px - FIRE[0], pz - FIRE[1]) > 1.9 && r() > 0.12) pts.push([px, pz, null, land(px, pz) + 0.05]); }
      flagstones(m, pts, 0.36, 0.055, -0.062, r, pal('#7b7564', '#a0977f', '#b8ad90', '#94968a'));
      const mesh = add(new THREE.Mesh(m.done(), M.stone)); mesh.castShadow = mesh.receiveShadow = true;
      const logs = inst(geo.logChunk, M.dyn, 40), c = STREAM.reduce((b, p) => Math.abs(p.x - 7.33) < Math.abs(b.x - 7.33) ? p : b);
      const beam = (x, y, z, len, rad, ry) => { M4.compose(X.set(x, y, z), Q.setFromEuler(new THREE.Euler(0, ry, r() * 6, 'YXZ')), S.set(rad / 0.15, rad / 0.15, len / 0.84)); logs.setMatrixAt(logs.count++, M4); };
      for (let i = -7; i <= 7; i++) beam(c.x + (r() - 0.5) * 0.06, 0.03 + 0.16 * Math.cos(i / 7 * 1.45), c.z + i * 0.165, 1.22 + r() * 0.1, 0.088, Math.PI / 2 + (r() - 0.5) * 0.08);
      for (const s of [-1, 1]) for (const e of [-1, 1]) beam(c.x + s * 0.5, 0.06, c.z + e * 0.6, 1.25, 0.075, 0);
      for (const [x, z, ry, len, rad] of [[9.0, 23.7, 0.18, 1.35, 0.17], [7.35, 24.95, 1.45, 1.5, 0.18], [6.1, 24.3, 0.75, 0.8, 0.15]]) beam(x, land(x, z) + rad * 0.82, z, len, rad, ry);   // seats round the fire
      add(logs);
    }
    camp(group, k, r); glints.push([FIRE[0], 0.3, FIRE[1], '#ff9a3c', 1.5, 0.42]); k.fires = [[FIRE[0], land(...FIRE) + 0.16, FIRE[1], 0.24]];
    // border wall: dry-stone modules, stone owls standing guard, ivy and small plants on top
    {
      const walls = ['wallA', 'wallB', 'wallC', 'wallD'].map(n => inst(geo[n], M.prop, 60)), owl = inst(geo.owl, M.prop, 8), eyes = inst(G.eyes, M.eye, 8, false), ivies = G.ivy.map(g => inst(g, M.leaf, 40)), tops = inst(G.ferns[0], M.leaf, 30), ao = inst(G.ao, M.ao, 60, false);
      const guard = { '0,0': 0.25, '14,0': -0.25, '0,12': 0.3, '14,12': -0.3, '4,0': 0.06, '10,0': -0.06 };
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        if (x > 0 && y > 0 && x < COLS - 1 && y < ROWS - 1) continue;
        const cx = x + 0.5, cz = y + 0.5, g = guard[x + ',' + y], alongZ = (x === 0 || x === COLS - 1) && y > 0 && y < ROWS - 1, t = 0.93 + hsh(x, y, 5) * 0.14;
        if (g !== undefined) { put(owl, cx, -0.02, cz, 1, 1, 1, g, C.setRGB(t, t, t)); put(eyes, cx, -0.02, cz, 1, 1, 1, g); glints.push([cx, 0.88, cz + 0.26, '#ffb545', 0.42, 0.3]); continue; }
        put(walls[(x * 3 + y * 5 + (hsh(x, y, 2) * 2 | 0)) % 4], cx, 0, cz, 1, 1, 1, (alongZ ? Math.PI / 2 : 0) + (hsh(x, y, 3) < 0.5 ? Math.PI : 0), C.setRGB(t, t, t * 0.98));
        if (y === 0 && hsh(x, y, 13) < 0.62) put(ivies[x & 1], cx + (hsh(x, 1, 1) - 0.5) * 0.3, 0.63, 0.95, 1, 1, 1);
        if (y === ROWS - 1 && hsh(x, y, 14) < 0.5) put(ivies[x & 1], cx + (hsh(x, 2, 2) - 0.5) * 0.3, 0.63, ROWS - 0.05, 1, 1, 1);
        if (hsh(x, y, 15) < 0.22) { const s = 0.42 + hsh(x, y, 16) * 0.2; put(tops, cx + (hsh(x, y, 17) - 0.5) * 0.5, 0.6, cz + (hsh(x, y, 18) - 0.5) * 0.4, s, s, s, hsh(x, y, 19) * 6); }
      }
      ao.renderOrder = 1;
      for (let x = 1; x < COLS - 1; x++) { put(ao, x + 0.5, 0.03, 0.85, 1.25, 1, 1); put(ao, x + 0.5, 0.03, ROWS - 0.85, 1.25, 1, 1); }
      for (let y = 1; y < ROWS - 1; y++) { put(ao, 0.85, 0.03, y + 0.5, 1, 1, 1.25); put(ao, COLS - 0.85, 0.03, y + 0.5, 1, 1, 1.25); }
      add(...walls, owl, eyes, ...ivies, tops, ao);
    }
    // the trees: a wall of green behind the arena, open toward the camera
    const spots = [];
    {
      const trunk = inst(geo.trunk, M.prop, 130), crowns = G.crowns.map(g => inst(g, M.leaf, 90)), firs = inst(G.fir, M.leaf, 70), tint = [[1, 1, 1], [1.12, 1.05, 0.82], [0.86, 1, 0.92], [1.3, 0.98, 0.6]];
      const tree = (x, z, s) => { const kind = r(), ry = r() * TAU, c = tint[r() < 0.12 ? 3 : (r() * 3) | 0]; if (kind < 0.24) return at(firs, x, z, s * 1.12, ry, C.setRGB(...tint[(r() * 3) | 0])); at(trunk, x, z, s, ry); at(crowns[kind < 0.64 ? 0 : 1], x, z, s, ry, C.setRGB(...c)); };
      const grow = (x, z, s, gap) => { if (near(STREAM, x, z) < 1.25 || near(TRAIL, x, z) < 1.6 || camped(x, z) || spots.some(q => Math.hypot(q[0] - x, q[1] - z) < gap)) return; spots.push([x, z, s]); tree(x, z, s); };
      for (const [x, z, s] of [[-2.9, -2.6, 1.2], [1.6, -3.1, 1.05], [5.7, -2.9, 1.15], [9.5, -3.2, 1.1], [13.3, -2.8, 1.2], [16.9, -3.4, 1.05], [-3.4, 2.2, 1.1], [-3.1, 7.2, 1.15], [-3.7, 11.8, 1.05], [21.2, 1.4, 1.15], [20.9, 6.6, 1.1], [20.6, 11.4, 1.1]]) grow(x, z, s, 1);
      for (let i = 0; i < 620; i++) {
        const x = -11 + r() * 37, z = -12 + r() * 48, d = outside(x, z), south = z > ROWS;
        if (d < 3 || (south && (z < ROWS + 5.6 || Math.abs(x - 7.5) < (z > 29.5 ? 1.8 : 5.4))) || (z > 25 && (x < -4 || x > 19))) continue;   // nothing tall in front of the arena
        grow(x, z, 0.95 + r() * 0.45, d < 7 ? 2.05 : 1.75);
      }
      add(trunk, ...crowns, firs);
    }
    // undergrowth
    {
      const bush = inst(G.bush, M.leaf, 180), ferns = G.ferns.map(g => inst(g, M.leaf, 200)), tufts = G.tuft.map(g => inst(g, M.blade, 3500, false)), daisy = inst(G.daisy, M.leaf, 700, false), bell = inst(G.bell, M.leaf, 420, false), reed = inst(G.reed, M.leaf, 60);
      const shroom = inst(geo.mushroom, M.shroom, 24), halo = inst(G.ao, M.halo, 24, false), stone = inst(geo.boulder, M.prop, 20), peb = inst(geo.rocks, M.prop, 90), fallen = inst(geo.fallen, M.prop, 6), pads = inst(G.pad, M.leaf, 40, false);
      const free = (x, z, m) => outside(x, z) > m && near(STREAM, x, z) > 0.85 && near(TRAIL, x, z) > 0.75 && !camped(x, z) && (z < 25 || (x > -4 && x < 19));
      for (const [x, z, s] of [[-2.35, 5, 1.35], [-2.2, -1.7, 1.5], [16.9, 11.6, 1.15], [3.7, -1.75, 0.95], [11.5, -1.8, 1.2], [3.3, 15.2, 0.95], [12.6, 14.95, 0.9], [10.3, 19.2, 1.5], [2.2, 19.1, 1.25], [17.2, 2.4, 1.1], [-3.3, 14.6, 1.4], [16.4, 18.6, 1.6], [10.7, 26.2, 1.45], [3.9, 26.6, 1.1]]) { at(shroom, x, z, s); put(halo, x, land(x, z) + 0.05, z, s * 1.8, 1, s * 1.8); glints.push([x, land(x, z) + 0.55 * s, z, '#4fe6e0', s * 0.9, 0.16]); }
      for (const [x, z, s] of [[-2.4, 9.6, 1.5], [17, 7.4, 1.35], [9.7, 15.15, 0.95], [5.2, 18.9, 1.25], [11.9, 22.3, 1.5], [2.1, 24.6, 1.3], [5.7, 28.3, 1.2], [14.7, 14.9, 1.2], [-1.9, 1.4, 1.1], [7.7, -2, 1.3], [12.2, 18.3, 1.4], [-4, 16.4, 1.6], [0.6, 15.4, 1.1], [15.2, -2, 1.3]]) at(stone, x, z, s, r() * TAU, null, -0.03);
      for (const [x, z, s, ry] of [[-2.6, 12.9, 1.15, 0.9], [13.6, 20, 1.3, -0.35], [17.1, -1, 1.1, 1.9], [0.9, 22.4, 1.35, 0.4], [10.6, 29, 1.3, -0.5], [6.9, -4.6, 1.2, 0.2]]) at(fallen, x, z, s, ry, null, -0.02);
      for (let i = 0; i < 1000 && bush.count < 170; i++) { const x = -8 + r() * 31, z = -8 + r() * 41, d = outside(x, z); if (!free(x, z, 1.95) || r() < 0.35 + (z > ROWS ? 0.3 : 0)) continue; const s = 0.8 + r() * 0.7, t = r(); at(bush, x, z, s, r() * TAU, C.setRGB(0.95 + t * 0.2, 1, 0.85 + (1 - t) * 0.15), -0.03); if (d > 9) i += 2; }
      for (let i = 0; i < 350; i++) { const x = -7 + r() * 29, z = -7 + r() * 39; if (free(x, z, 1.5)) at(ferns[i & 1], x, z, 0.8 + r() * 0.75); }
      for (let z = -9; z < 33; z += 0.47) for (let x = -9; x < 24.5; x += 0.47) { const px = x + (r() - 0.5) * 0.45, pz = z + (r() - 0.5) * 0.45; if (!free(px, pz, 1.42) || r() < 0.12) continue; const s = 0.7 + r() * 0.75, t = 0.85 + r() * 0.3; at(tufts[r() < 0.5 ? 0 : 1], px, pz, s, r() * TAU, C.setRGB(t * 1.02, t, t * 0.9)); }
      const petal = pal('#ffffff', '#fff3b8', '#ffd0dc', '#d9ccff', '#ffe066'), bells = pal('#b79bff', '#ff9ac2', '#8fb4ff', '#ffd35c');
      for (let i = 0; i < 230; i++) { const x = -5 + r() * 25, z = -5 + r() * 37; if (!free(x, z, 1.5)) continue; const c = (r() * 5) | 0, c2 = (r() * 4) | 0, blue = r() < 0.4; for (let j = 0; j < 5; j++) { const px = x + (r() - 0.5) * 0.9, pz = z + (r() - 0.5) * 0.9; if (free(px, pz, 1.45)) at(blue ? bell : daisy, px, pz, blue ? 0.9 + r() * 0.5 : 1.5 + r() * 0.7, r() * TAU, blue ? bells[c2] : petal[c]); } }
      for (let i = 2; i < STREAM.length - 2; i++) {   // stones and reeds along the banks
        const p = STREAM[i], q = STREAM[i + 1], l = Math.hypot(q.x - p.x, q.z - p.z), nx = -(q.z - p.z) / l, nz = (q.x - p.x) / l;
        for (const s of [-1, 1]) {
          const e = 0.62 + r() * 0.24, x = p.x + nx * s * e, z = p.z + nz * s * e; if (near(TRAIL, x, z) < 0.95) continue;
          if (r() < 0.36) at(peb, x, z, 0.45 + r() * 0.5, r() * TAU, null, -0.02); else if (r() < 0.32) at(reed, x, z, 0.75 + r() * 0.45);
        }
        if (r() < 0.16 && near(TRAIL, p.x, p.z) > 1) for (let j = 0; j < 3; j++) put(pads, p.x + (r() - 0.5) * 0.6, -0.232, p.z + (r() - 0.5) * 0.6, 0.6 + r() * 0.6, 1, 0.6 + r() * 0.6, r() * TAU);
      }
      add(bush, ...ferns, ...tufts, daisy, bell, reed, shroom, halo, stone, peb, fallen, pads);
    }
    // lanterns, each with a warm light
    {
      const post = inst(geo.lantern, M.prop, 10), pane = inst(G.pane, M.glass, 10, false), L = w.scene3d.lamp, s = 1.22;
      for (const [x, z, ry] of [[-0.95, 3.5, 0.15], [-0.95, 9.5, -0.1], [COLS + 0.95, 3.5, Math.PI - 0.1], [COLS + 0.95, 9.5, Math.PI + 0.12], [2.35, -0.85, 0.1], [12.65, -0.85, Math.PI - 0.1], [6.2, 15.6, 0.2], [8.5, 18.9, Math.PI]]) {
        put(post, x, -0.1, z, s, s, s, ry); put(pane, x, -0.1, z, s, s, s, ry);
        const lx = x + Math.cos(ry) * 0.33 * s, lz = z - Math.sin(ry) * 0.33 * s, ly = 0.965 * s - 0.1, pl = new THREE.PointLight(lin(L.color), L.intensity, L.distance, 1.6);
        pl.position.set(lx, ly + 0.02, lz + 0.12); add(pl); lamps.push(V(lx, ly, lz));
      }
      add(post, pane);
    }
    shafts(group); k.flow = current(spots);
    return { group, lamps, glints };
  }

  // The hero's camp: a striped tent, a ring of stones round the fire (its flames burn in the fx layer) and firewood.
  function camp(group, k, r) {
    const m = mesher(), cream = lin('#efe3c2'), teal = lin('#2f8f8c'), pole = lin('#8a5a30'), rope = lin('#d9c9a0'), dark = lin('#1c120b'), UPV = V(0, 1, 0);
    const W = 1.02, Hh = 1.5, D = 1.05, du = V(), dv = V(), nn = V(), P = V();
    // a point of the canvas: u along the ridge (0..1), t down the side s; it sags between the poles
    const cloth = (s, u, t, o) => o.set(s * (W * t + 0.07 * t * t * t - 0.09 * Math.sin(Math.PI * t)), Hh * (1 - t) - 0.05 * Math.sin(Math.PI * u) * (1 - t) - 0.06 * Math.sin(Math.PI * t), (u - 0.5) * 2 * D);
    for (const s of [-1, 1]) for (let b = 0; b < 7; b++) {
      const id = [];
      for (let i = 0; i <= 2; i++) for (let j = 0; j <= 8; j++) {
        const u = (b + i / 2) / 7, t = j / 8; cloth(s, u, t, P); cloth(s, u + 0.01, t, du).sub(P); cloth(s, u, t + 0.01, dv).sub(P); nn.crossVectors(dv, du).normalize(); if (nn.y < 0) nn.negate();
        id.push(m.v(P, nn, b % 2 ? teal : cream, 0.98 - 0.22 * t * t));
      }
      for (let i = 0; i < 2; i++) for (let j = 0; j < 8; j++) { const a = i * 9 + j; m.t(id[a], id[a + 1], id[a + 10], id[a], id[a + 10], id[a + 9]); }
    }
    const tri = (a, b, c, n, col, ka = 1, kb = 1, kc = 1) => m.t(m.v(a, n, col, ka), m.v(b, n, col, kb), m.v(c, n, col, kc));
    for (const s of [-1, 1]) { const n = V(s * 0.35, 0.1, 1).normalize(); tri(V(0, Hh, D), V(s * W * 1.05, 0, D), V(s * 0.62, 0, D + 0.3), n, cream, 0.95, 0.75, 0.8); tri(V(0, Hh, D), V(s * 0.62, 0, D + 0.3), V(s * 0.46, 0.02, D + 0.12), n, teal, 0.95, 0.8, 0.7); }   // the flaps, tied open
    tri(V(0, Hh * 0.97, D - 0.06), V(-W, 0, D - 0.3), V(W, 0, D - 0.3), V(0, 0, 1), dark); tri(V(0, Hh, -D), V(W, 0, -D), V(-W, 0, -D), V(0, 0, -1), cream, 0.9, 0.7, 0.7);
    const rod = (a, b, rad, col) => { const d = b.clone().sub(a), L = d.length(); m.add(new THREE.CylinderGeometry(rad, rad, L, 6), col, new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UPV, d.normalize()), V(1, 1, 1))); };
    for (const z of [-D, D]) { for (const s of [-1, 1]) rod(V(s * (W + 0.1), 0, z), V(-s * 0.16, Hh + 0.22, z), 0.032, pole); rod(V(0, Hh, z), V(0, 0, z * 1.75), 0.011, rope); rod(V(0, -0.05, z * 1.75), V(0, 0.12, z * 1.78), 0.022, pole); }
    k.mats.cloth = k.mats.cloth || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
    const tent = new THREE.Mesh(m.done(), k.mats.cloth); tent.position.set(4.75, land(4.75, 22.6), 22.6); tent.rotation.y = 0.62; tent.castShadow = tent.receiveShadow = true;
    // fire: stones, charred ground, crossed logs over the embers
    const f = mesher(), [fx, fz] = FIRE, fy = land(fx, fz), grey = pal('#6f6b62', '#a39d8e'), soot = lin('#1d1612');
    f.add(new THREE.CircleGeometry(0.42, 20).rotateX(-Math.PI / 2), (x, y, z) => mixC(soot, lin('#4a3a28'), Math.hypot(x - fx, z - fz) * 2.2), T.mat4(fx, fy + 0.03, fz));
    for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + r() * 0.2, c = ramp(grey, r()), z0 = 0.11 + r() * 0.04; f.add(new THREE.IcosahedronGeometry(z0, 1), (x, y) => c.clone().multiplyScalar(0.75 + (y - fy) * 2), T.mat4(fx + Math.cos(a) * 0.45, fy + 0.05, fz + Math.sin(a) * 0.45, 1.15, 0.8, 1, r() * 6)); }
    const ring = new THREE.Mesh(f.done(), k.mats.vc); ring.castShadow = ring.receiveShadow = true;
    const embers = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 6).scale(1, 0.35, 1), new THREE.MeshStandardMaterial({ color: '#2a0d04', emissive: lin('#ff5a14'), emissiveIntensity: 3 })); embers.position.set(fx, fy + 0.04, fz);
    const wood = inst(geo.logChunk, k.mats.dyn, 6);
    for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + 0.4; M4.compose(X.set(fx + Math.cos(a) * 0.15, fy + 0.17, fz + Math.sin(a) * 0.15), Q.setFromEuler(new THREE.Euler(0.95, Math.PI / 2 - a + Math.PI, 0, 'YXZ')), S.set(0.36, 0.36, 0.52)); wood.setMatrixAt(wood.count++, M4); }
    const pile = new THREE.Mesh(geo.logsA, k.mats.dyn); pile.position.set(3.0, land(3, 24.3), 24.3); pile.rotation.y = 0.5; pile.scale.setScalar(1.1); pile.castShadow = pile.receiveShadow = true;
    const glow = new THREE.PointLight(lin('#ff8a3a'), 9, 5.5, 1.5); glow.position.set(fx, fy + 0.7, fz);
    group.add(tent, ring, embers, wood, pile, glow);
  }

  // The stream: a ribbon of water over its carved bed, lit by a small sky so it reflects.
  function water(group, glints) {
    const m = [], uv = [], col = [], ix = [], n = STREAM.length, hw = 0.72, deep = lin('#1c7f8c'), pale = lin('#8fd8c8');
    for (let i = 0; i < n; i++) {
      const p = STREAM[i], a = STREAM[Math.max(0, i - 1)], b = STREAM[Math.min(n - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z), nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l;
      for (let e = 0; e < 5; e++) { const t = e / 2 - 1, c = mixC(deep, pale, Math.pow(Math.abs(t), 2.2)); m.push(p.x + nx * t * hw, -0.24, p.z + nz * t * hw); uv.push(e / 4, i * 0.16); col.push(c.r, c.g, c.b); }
      if (i < n - 1) for (let e = 0; e < 4; e++) { const q = i * 5 + e; ix.push(q, q + 1, q + 6, q, q + 6, q + 5); }
      if (i % 2 === 0) glints.push([p.x + (hsh(i, 1, 9) - 0.5) * 0.8, -0.22, p.z + (hsh(i, 2, 9) - 0.5) * 0.8, '#eafff2', 0.16, 0.85, 1.4 + hsh(i, 3, 9) * 2]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(m, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(ix); g.computeVertexNormals();
    if (g.attributes.normal.getY(0) < 0) { for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]]; g.setIndex(ix); g.computeVertexNormals(); }
    const [alb, hgt] = T.paint(256, (u, v, o) => {   // soft caustic lines drifting along the current
      const q = T.fbm(u * 3 + 0.35 * Math.sin(v * TAU), v * 6, 6, 17, 3), line = Math.pow(1 - Math.abs(q * 2 - 1), 4), c = 190 + line * 24; o[0] = c; o[1] = Math.min(255, c + 14); o[2] = Math.min(255, c + 18); o[3] = 110 + q * 90;
    });
    const env = new THREE.Scene(); env.add(new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 p; void main() { p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec3 p; void main() { vec3 sky = mix(vec3(1.6, 1.1, 0.62), vec3(0.5, 0.78, 1.05), smoothstep(0.1, 0.9, p.y)); float t = smoothstep(0.0, 0.42, p.y + 0.12 * sin(p.x * 9.0) + 0.09 * sin(p.z * 13.0)); gl_FragColor = vec4(mix(vec3(0.07, 0.16, 0.05), sky, t), 1.0); }' })));
    const pm = new THREE.PMREMGenerator(T.renderer()), envMap = pm.fromScene(env, 0, 0.1, 50).texture; pm.dispose();
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, map: T.tex(alb, true), normalMap: T.tex(T.normalFrom(hgt, 1.6), false), normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.07, metalness: 0.1, envMap, envMapIntensity: 0.85, transparent: true, opacity: 0.88 }));
    mesh.receiveShadow = true; group.add(mesh);
  }
  // The part of the stream the fx layer sets in motion (fx3d.js draws running ripples on it): a narrower ribbon with
  // [across, along, strength] per vertex. The strength drops at the bridge and wherever a crown stands in front.
  function current(trees) {
    const p = [], f = [], ix = [], eye = V(7.5, 21, 21), n = STREAM.length, hw = 0.6, d = V(), q = V(), e = 6;
    const hidden = (x, z) => trees.some(([tx, tz, s]) => { if (tz < z || tz > z + 5 || Math.abs(tx - x) > 4) return false; q.set(tx, land(tx, tz) + 1.95 * s, tz); d.copy(eye).sub(X.set(x, -0.24, z)).normalize(); const t = q.sub(X).dot(d); return q.addScaledVector(d, -t).length() < 1.05 * s; });
    for (let i = 0; i < n; i++) {
      const c = STREAM[i], a = STREAM[Math.max(0, i - 1)], b = STREAM[Math.min(n - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z), nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l;
      for (let j = 0; j <= e; j++) {
        const t = j / e * 2 - 1, x = c.x + nx * t * hw, z = c.z + nz * t * hw;
        p.push(x, -0.235, z); f.push(t, i * 0.55, hidden(x, z) ? 0 : (1 - t * t) * smooth(0.75, 1.15, Math.abs(x - 7.33) + (z < 14 ? 9 : 0)));
        if (i < n - 1 && j < e) { const o = i * (e + 1) + j; ix.push(o, o + e + 1, o + 1, o + 1, o + e + 1, o + e + 2); }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('flow', new THREE.Float32BufferAttribute(f, 3)); g.setIndex(ix);
    return g;
  }
  // Late sun slanting through the crowns: a few soft additive beams at the edges of the clearing.
  function shafts(group) {
    const c = T.cv(64), g = c.getContext('2d'), id = g.createImageData(64, 64);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const u = x / 63 * 2 - 1, v = y / 63, i = (y * 64 + x) * 4; id.data[i] = id.data[i + 1] = id.data[i + 2] = 255; id.data[i + 3] = 255 * Math.pow(Math.cos(u * Math.PI / 2), 1.6) * smooth(0, 0.3, v) * (1 - smooth(0.45, 1, v)); }
    g.putImageData(id, 0, 0);
    const mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: lin('#ffd48a'), transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    const dir = V(-0.42, 0.86, -0.3).normalize(), across = V(1, 0.45, 0).normalize();
    for (const [x, z, wd, len] of [[-0.6, 1.2, 1.5, 7], [2.6, 0.2, 0.9, 7], [-1.6, 6.6, 1.8, 7.5], [16.6, 1.6, 1.4, 7], [15.6, 8.4, 1.1, 6.5], [4.4, 15.6, 1.3, 6], [11.8, 16.6, 1.7, 6.5]]) {
      const q = new THREE.PlaneGeometry(1, 1), p = q.attributes.position, o = V(x, -0.3, z);
      for (let i = 0; i < 4; i++) { const u = p.getX(i), v = p.getY(i) + 0.5; X.copy(o).addScaledVector(across, u * wd * (1 - v * 0.35)).addScaledVector(dir, v * len); p.setXYZ(i, X.x, X.y, X.z); }
      const m = new THREE.Mesh(q, mat); m.renderOrder = 5; m.frustumCulled = false; group.add(m);
    }
  }

  // ---------- the arena for one level: turf, paving, carved posts and natural obstacles ----------
  function lawnMap() {   // the ground under the blades: a soft two-tone checker, so every tile still reads
    const [a] = T.paint(512, (u, v, o) => {
      const x = 1 + u * 13, z = 1 + v * 11, wob = (noise(x, z, 5, 31) - 0.5) * 0.07, wob2 = (noise(x, z, 5, 32) - 0.5) * 0.07, odd = (Math.floor(x + wob) + Math.floor(z + wob2)) & 1;
      const n = noise(x, z, 1.7, 33) * 0.6 + noise(x, z, 6, 34) * 0.4, k = 0.72 + n * 0.5; o[0] = (odd ? 74 : 104) * k; o[1] = (odd ? 128 : 156) * k; o[2] = (odd ? 40 : 46) * k; o[3] = 128;
    });
    return T.tex(a, true);
  }
  function buildLevel(group, st, k, w) {
    const { cols, rows, grid, HARD } = st, n = cols * rows, M = k.mats, G = k.geo, pl = st.plan, Hh = w.scene3d.heights;
    const skin = j => (pl && pl.skins[j]) || 'pillar', paved = j => pl && pl.decals[j] === 'paving', occ = { post: [], stump: [], rock: [] };
    G.lawn = G.lawn || new THREE.PlaneGeometry(13, 11).rotateX(-Math.PI / 2); M.lawn = M.lawn || new THREE.MeshStandardMaterial({ map: lawnMap(), roughness: 1 });
    const floor = new THREE.Mesh(G.lawn, M.lawn); floor.position.set(7.5, -0.012, 6.5); floor.receiveShadow = true;
    const turf = G.turf.map(g => inst(g, M.blade, n, false)), daisy = inst(G.daisy, M.leaf, n * 3, false), bits = inst(G.leafBit, M.leaf, n, false), ferns = inst(G.ferns[0], M.leaf, 40), petals = pal('#ffffff', '#fff0a0', '#ffd9e2', '#efe6ff');
    const autumn = pal('#e8a23a', '#d9702c', '#c9c24a', '#f0c860');
    const posts = G.pillars.map((g, i) => inst(g, i ? M.prop : M.dyn, n)), ao = inst(G.ao, M.ao, n, false), shroom = inst(geo.mushroom, M.shroom, 16), halo = inst(G.ao, M.halo, 16, false), rock = inst(geo.boulder, M.prop, 16); ao.renderOrder = 1; halo.renderOrder = 2;
    const cells = [], r = rng(77);
    for (let y = 1; y < rows - 1; y++) for (let x = 1; x < cols - 1; x++) {
      const j = y * cols + x, hard = grid[j] === HARD, s = hard ? skin(j) : '', odd = (x + y) & 1, cx = x + 0.5, cz = y + 0.5;
      if (paved(j)) cells.push([x, y]);
      else if (s !== 'pillar') {
        const t = 0.94 + hsh(x, y, 3) * 0.12; put(turf[(hsh(x, y, 1) * 3) | 0], cx, -0.012, cz, 1, 1, 1, odd ? Math.PI : 0, odd ? C.setRGB(0.74 * t, 0.86 * t, 0.72 * t) : C.setRGB(1.1 * t, 1.07 * t, 0.92 * t));
        if (hsh(x, y, 7) < w.floor.flowerRate * 1.5) for (let i = 0; i < 1 + (hsh(x, y, 8) * 3 | 0); i++) put(daisy, x + 0.18 + hsh(i, x, y) * 0.64, -0.01, y + 0.18 + hsh(x, i, y) * 0.64, 1.15, 1, 1.15, hsh(i, i, x) * 6, petals[(hsh(x, y, 9) * 4) | 0]);
      }
      if (!hard) { if (hsh(x, y, 21) < 0.3) put(bits, x + 0.15 + hsh(x, y, 22) * 0.7, paved(j) ? 0.02 : 0.066, y + 0.15 + hsh(x, y, 23) * 0.7, 0.62, 0.62, 0.62, hsh(x, y, 24) * 6, autumn[(hsh(x, y, 25) * 4) | 0]); continue; }
      const ry = hsh(x, y, 3) * TAU, big = s === 'pillar' ? 1.42 : 1.3; put(ao, cx, 0.03, cz, big, 1, big);
      if (s === 'pillar') {
        const v = [0, 1, 2, 0, 2][(x * 7 + y * 3 + (hsh(x, y, 6) * 3 | 0)) % 5], t = 0.93 + hsh(x, y, 5) * 0.14, q = ((hsh(x, y, 4) * 4) | 0) * Math.PI / 2;
        put(posts[v], cx, Hh.pillar / 2, cz, 1, 1, 1, q, C.setRGB(t, t, t)); occ.post.push([cx, cz, q]);
        if (hsh(x, y, 12) < 0.24) { const e = hsh(x, y, 13) < 0.5 ? -1 : 1; put(ferns, cx + e * 0.43, -0.01, cz + 0.4, 0.42, 0.42, 0.42, ry); }
      } else if (s === 'rock') { put(rock, cx, 0, cz, 1, 1, 1, ry); occ.rock.push([cx, cz, ry]); }
      else { put(shroom, cx, 0, cz, 1, 1, 1, ry); put(halo, cx, 0.05, cz, 1.6, 1, 1.6); occ.stump.push([cx, cz, ry]); }
    }
    group.add(floor, ...turf, daisy, bits, ferns, ...posts, ao, shroom, halo, rock);
    if (cells.length) plaza(group, cells, M, r);
    const list = (g, a, s = 0.985) => [g, a.map(([x, z, ry]) => T.mat4(x, 0, z, s, s, s, ry))];
    k.occluders = [list(G.pillarOcc, occ.post, 1), list(geo.mushroom, occ.stump), list(geo.boulder, occ.rock)];
    return { pillars: posts[0], hardAo: ao };
  }
  // The plaza: irregular paving that respects the tile grid, round a wheel of dressed stone.
  function plaza(group, cells, M, r) {
    const xs = cells.map(c => c[0]), ys = cells.map(c => c[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), x1 = Math.max(...xs) + 1, y1 = Math.max(...ys) + 1, cx = (x0 + x1) / 2, cz = (y0 + y1) / 2, R = 1.74, m = mesher();
    const tones = pal('#b7ab8c', '#d3c7a6', '#e4d9ba', '#c2bda8');
    for (const [x, y] of cells) {
      const pts = [];
      for (let i = 0; i < 4; i++) {
        const px = x + 0.27 + (i & 1) * 0.46 + (r() - 0.5) * 0.26, pz = y + 0.27 + (i >> 1) * 0.46 + (r() - 0.5) * 0.26, d = Math.hypot(px - cx, pz - cz), cuts = [[1, 0, x + 1], [-1, 0, -x], [0, 1, y + 1], [0, -1, -y]];
        if (d < R + 0.06) continue;
        cuts.push([(cx - px) / d, (cz - pz) / d, (cx * (cx - px) + cz * (cz - pz)) / d - R]); pts.push([px, pz, cuts]);
      }
      flagstones(m, pts, 0.7, 0.045, 0.004, r, tones);
    }
    const ring = (ra, rb, n, off, cs) => { for (let i = 0; i < n; i++) { const g = 0.022 / ((ra + rb) / 2), a0 = (i + off) / n * TAU + g, a1 = (i + 1 + off) / n * TAU - g, p = []; for (let q = 0; q <= 3; q++) { const a = a0 + (a1 - a0) * q / 3; p.push([cx + Math.cos(a) * rb, cz + Math.sin(a) * rb]); } for (let q = 3; q >= 0; q--) { const a = a0 + (a1 - a0) * q / 3; p.push([cx + Math.cos(a) * ra, cz + Math.sin(a) * ra]); } slab(m, p, 0.012, cs[i % cs.length], r, 1); } };
    ring(1.3, 1.71, 18, 0, pal('#cfc3a2', '#bdb194')); ring(0.62, 1.26, 9, 0.2, pal('#8fa08c', '#a7b39a', '#97a68f'));
    // in the middle, a round stone with the posts' carved leaf let into it
    const disc = []; for (let i = 0; i < 28; i++) disc.push([cx + Math.cos(i / 28 * TAU) * 0.585, cz + Math.sin(i / 28 * TAU) * 0.585]);
    slab(m, disc, 0.008, lin('#c9ae74'), r, 0);
    const seal = new THREE.Mesh(geo.pillarA, M.dyn); seal.scale.set(0.84, 1, 0.84); seal.position.set(cx, -0.59, cz); seal.receiveShadow = true; group.add(seal);
    const mesh = new THREE.Mesh(m.done(), M.stone); mesh.receiveShadow = true; group.add(mesh); M.bed = M.bed || new THREE.MeshStandardMaterial({ color: lin('#43602a'), roughness: 1 });
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, y1 - y0).rotateX(-Math.PI / 2), M.bed); mesh.userData.once = bed.userData.once = true; bed.position.set(cx, -0.008, cz); bed.receiveShadow = true; group.add(bed);
  }
  return { makeKit, buildWorld, buildLevel };
}
