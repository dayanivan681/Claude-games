// ================= VOLCÁN in sculpted 3D (WebGL · Three.js) =================
// World 4 built from real models: a dragon's stronghold on a field of basalt columns. Posts of pale tuff held by obsidian
// claws, blocks of crust that are still molten inside (with a geode or a handful of gold in them), dragons on guard with a
// bowl of fire… sculpted and baked in Blender (tools/volcano_kit.py → models/volcano-*), with a third texture for what
// glows, shines or is metal. This module sets them round a lake of lava where an old dragon lies, next to its forge, its
// treasure and its nest. Same contract as forest3d.js: board3d.js keeps the camera, the lights and the decision of when to
// render, and falls back to its procedural volcano if this pack can't be loaded.
//
// Breakable things are brown crust with fire in the seams; everything that stops a blast is pale tuff, black basalt or iron.
import * as THREE from '../vendor/three.module.min.js';
import { sheets, unpack, workshop } from './kit3d.js';
import { OBJS, DATA } from '../models/volcano-kit.js';

const COLS = 15, ROWS = 13, TAU = Math.PI * 2;
const files = id => ['color', 'normal', 'finish'].map(n => `volcano-${id}-${n}.webp`), FILES = { s: files('s'), d: files('d') };   // static scenery · props the fx layer draws too

// Load the models and their textures; resolves to { makeKit, buildWorld, buildLevel } for board3d.js.
export async function load(T) {
  const sheet = await sheets(FILES);
  return volcano(T, unpack({ OBJS, DATA }), sheet);
}

function volcano(T, geo, sheet) {
  const { hsh, rng, lin, mixC, inst, put } = T;
  const { V, X, Q, S, M4, C, clamp, smooth, ramp, pal, mesher, rod, std, finished, dressed, centred } = workshop(T);
  const ASH = pal('#241e29', '#3d353d', '#5b4f55', '#85766f'), TUFF = pal('#8d796c', '#b9a698', '#dccfc0'), LAVA = pal('#1b0a0a', '#43100a', '#b5260a', '#ff6a14', '#ffb03a', '#ffe48a'), BONE = pal('#a88560', '#e6d2ac', '#fffaec');
  const tint = (cs, t, o) => { t = clamp(t) * (cs.length - 1); const i = Math.min(cs.length - 2, t | 0); return o.copy(cs[i]).lerp(cs[i + 1], t - i); };   // ramp() without a new colour each time
  const SKY = [[0.62, 0.16, 0.05], [1.5, 0.78, 0.42], [0.42, 0.36, 0.66]];   // what metal and glass mirror: lava below, a burning horizon, violet smoke

  // ---------- the lie of the land ----------
  const curve = pts => new THREE.CatmullRomCurve3(pts.map(([x, z]) => V(x, 0, z)));
  const TRAIL = curve([[7.5, 14], [7.7, 16], [8.0, 18.2], [8.0, 20.4], [7.8, 22.6], [7.1, 25.2], [7.7, 28.8], [7.4, 36]]).getSpacedPoints(66);
  const LAKE = [2.3, 18.1, 4.4, 2.45], MOLT = -0.2, BRIDGE = [8.0, 20.3], FORGE = [12.05, 17.75], HOARD = [10.55, -2.35], NEST = [3.6, 24.5], SKULL = [4.75, 21.15];
  const RIVERS = [[curve([[4.6, 18.9], [6.2, 19.9], [8.0, 20.3], [10.2, 20.75], [12.6, 21.7], [15.4, 21.6], [20, 22.6]]).getSpacedPoints(70), 0.62], [curve([[-9, -2.2], [-5, -3.0], [-1.6, -3.1], [1.8, -4.3], [5.2, -4.2], [8.6, -5.6], [14, -6.2], [22, -5.4]]).getSpacedPoints(80), 0.66]];
  const SPINE = curve([[-2.2, 15.6], [-0.4, 16.7], [1.5, 17.3], [3.2, 18.4], [4.1, 19.7], [4.6, 20.7]]);   // the old dragon, from its tail to its neck
  const near = (line, x, z) => { let b = 1e9; for (const p of line) { const dx = p.x - x, dz = p.z - z, d = dx * dx + dz * dz; if (d < b) b = d; } return Math.sqrt(b); };
  const outside = (x, z) => Math.hypot(Math.max(-x, x - COLS, 0), Math.max(-z, z - ROWS, 0));   // distance from the arena
  const noise = (x, z, f, s) => T.vnoise(x * f + 64, z * f + 64, 4096, s);
  const mound = (x, z, cx, cz, s) => Math.exp(-((x - cx) * (x - cx) + (z - cz) * (z - cz)) / (s * s));
  function melt(x, z) {   // how far from the lava: 0 in the middle of it, 1 at its shore
    const w = (noise(x, z, 0.7, 61) - 0.5) * 0.34 + (noise(x, z, 2.1, 62) - 0.5) * 0.1; let q = Math.hypot((x - LAKE[0]) / LAKE[2], (z - LAKE[1]) / LAKE[3]) + w;
    for (const [line, r] of RIVERS) if (z > 13 === line[0].z > 13) q = Math.min(q, near(line, x, z) / r * 0.9 + w * 0.8 + 0.1);
    return q;
  }
  function land(x, z, q = melt(x, z)) {
    if (x > 0.5 && x < COLS - 0.5 && z > 0.5 && z < ROWS - 0.5) return -0.4;   // under the arena
    const d = outside(x, z), path = z > 13 ? near(TRAIL, x, z) : 9, flat = Math.max(mound(x, z, ...FORGE, 2.7), mound(x, z, ...NEST, 1.7), mound(x, z, ...SKULL, 1.3), 1 - smooth(0.7, 1.9, path));
    // old flows that wrinkled as they set, and the bank the lava left along its shore
    const fold = 1 - Math.abs(noise(x + 1.4 * noise(x, z, 0.4, 5), z, 0.36, 7) - 0.5) * 2, hill = smooth(1.2, 5, d) * (1.25 * Math.pow(noise(x, z, 0.26, 8), 1.6) + 0.5 * Math.pow(fold, 5)) * (z > ROWS ? 0.6 * (1 - 0.92 * flat) : 1) * smooth(1.05, 2.0, q);
    const bump = smooth(0.35, 1.3, d) * 0.12 * (noise(x, z, 1.2, 9) - 0.4) + 0.05 * (noise(x, z, 3.1, 10) - 0.5) * smooth(0.2, 0.9, d), bank = 0.13 * Math.exp(-Math.pow((q - 1.22) / 0.2, 2)), bed = -0.52 * (1 - smooth(0.84, 1.06, q));
    return -0.08 + (bump + hill) * smooth(0.95, 1.4, q) + bank + bed;
  }

  // ---------- textures ----------
  // Distance to the nearest edge of a tiling cell pattern (n cells a side): 0 on a crack.
  function cracks(n, s) {
    const px = new Float32Array(n * n), py = new Float32Array(n * n); for (let i = 0; i < n * n; i++) { px[i] = 0.15 + 0.7 * hsh(i % n, i / n | 0, s); py[i] = 0.15 + 0.7 * hsh(i % n, i / n | 0, s + 1); }
    return (u, v) => {
      const x = u * n + n, y = v * n + n, xi = Math.floor(x), yi = Math.floor(y); let a = 9, b = 9;
      for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const c = (yi + j) % n * n + (xi + i) % n, dx = xi + i + px[c] - x, dy = yi + j + py[c] - y, d = dx * dx + dy * dy; if (d < a) { b = a; a = d; } else if (d < b) b = d; }
      return Math.sqrt(b) - Math.sqrt(a);
    };
  }
  // Soft tiling noise worked out once on a coarse grid; reading it back is far cheaper than fbm() at every pixel.
  function field(period, seed, oct, n = 96) {
    const a = new Float32Array(n * n); for (let i = 0; i < n * n; i++) a[i] = T.fbm((i % n) / n * period, (i / n | 0) / n * period, period, seed, oct);
    return (u, v) => { const x = (u - Math.floor(u)) * n, y = (v - Math.floor(v)) * n, i = Math.min(n - 1, x | 0), j = Math.min(n - 1, y | 0), k = (i + 1) % n, l = (j + 1) % n * n, m = j * n, fx = x - i, fy = y - j; return (a[m + i] * (1 - fx) + a[m + k] * fx) * (1 - fy) + (a[l + i] * (1 - fx) + a[l + k] * fx) * fy; };
  }
  // A canvas beside the ones paint() makes, for a layer worked out in the same pass.
  function layer(n) { const c = T.cv(n), g = c.getContext('2d'), id = g.createImageData(n, n); return { at: (u, v, r, a, b) => { const i = ((v * n + 0.5 | 0) * n + (u * n + 0.5 | 0)) * 4; id.data[i] = r; id.data[i + 1] = a; id.data[i + 2] = b; id.data[i + 3] = 255; }, done: () => { g.putImageData(id, 0, 0); return c; } }; }
  function cinder() {   // the ground: ropes of cold lava, grit, and a net of cracks that glow where the ground is hot
    const n = 512, fire = layer(n), wx = field(4, 41, 3), wy = field(4, 46, 3), net = cracks(7, 47), cloud = field(6, 42, 4), twist = field(5, 43, 3), [a, h] = T.paint(n, (u, v, o) => {
      const e = net(u + (wx(u, v) - 0.5) * 0.12, v + (wy(u, v) - 0.5) * 0.12), soft = cloud(u, v), grain = T.vnoise(u * 190, v * 190, 190, 44) - 0.5, rope = Math.pow(0.5 + 0.5 * Math.sin(TAU * (9 * u + 5 * v) + (twist(u, v) - 0.5) * 22), 1.4), gap = 1 - smooth(0.02, 0.09, e), pit = T.vnoise(u * 60, v * 60, 60, 45) > 0.84 ? 1 : 0;
      const c = 196 + (soft - 0.5) * 90 + (rope - 0.5) * 26 + grain * 34 - gap * 42 - pit * 30; o[0] = c; o[1] = c * 0.985; o[2] = c * 0.99; o[3] = 120 + (soft - 0.5) * 110 + rope * 46 + grain * 26 - gap * 46 - pit * 40;
      const k = 1 - smooth(0.0, 0.045, e), q = 255 * Math.min(1, k * 0.95 + 0.16 * (1 - smooth(0.02, 0.2, e))); fire.at(u, v, q, q * (0.22 + 0.26 * k * k), q * 0.05);
    });
    return { map: T.tex(a, true), normalMap: T.tex(T.normalFrom(h, 2.6), false), emissiveMap: T.tex(fire.done(), true) };
  }
  function magma() {   // lava: plates of crust adrift, wrinkled where they push together, with the melt showing between them
    const n = 512, wx = field(4, 81, 3), wy = field(4, 86, 3), plates = cracks(5, 83), chips = cracks(13, 84), pools = field(3, 86, 3), cloud = field(9, 87, 3), [a, h] = T.paint(n, (u, v, o) => {
      const wu = u + (wx(u, v) - 0.5) * 0.2, wv = v + (wy(u, v) - 0.5) * 0.2, e = plates(wu, wv), f = chips(wu, wv), open = smooth(0.52, 0.66, pools(u, v)), soft = cloud(u, v), k = clamp(Math.max(0.86 * (1 - smooth(0.0, 0.15, e)), 0.5 * (1 - smooth(0, 0.13, f)), open * 0.60) + (soft - 0.5) * 0.30);
      tint(LAVA, 0.10 + 0.86 * k + (soft - 0.5) * 0.12, C).convertLinearToSRGB(); o[0] = C.r * 255; o[1] = C.g * 255; o[2] = C.b * 255; o[3] = 190 * (1 - k) + soft * 60;
    });
    return { map: T.tex(a, true), normalMap: T.tex(T.normalFrom(h, 2.2), false) };
  }
  // The plaza's seal: a dragon's eye in a ring of flames, gold let into obsidian.
  function seal() {
    const n = 512, fin = layer(n), cloud = field(6, 71, 4), eye = (x, y, a, b) => { const r = (a * a + b * b) / (2 * b); return Math.hypot(x, Math.abs(y) + r - b) - r; };   // a lens a wide, b high (half sizes)
    const [a, h] = T.paint(n, (u, v, o) => {
      const x = u * 2 - 1, y = 1 - v * 2, d = Math.hypot(x, y), an = Math.atan2(y, x), N = 16, sa = (an / TAU + 1) * N, c = sa - Math.floor(sa) - 0.5, big = Math.floor(sa) & 1;
      const lens = eye(x, y, 0.40, 0.215), iris = Math.hypot(x, y), slit = eye(y, x, 0.17, 0.052); let q = Math.min(Math.abs(lens) - 0.016, Math.abs(iris - 0.165) - 0.012, slit);
      const t = clamp((d - 0.50) / (big ? 0.27 : 0.17)), w = (0.155 - 0.02 * big) * Math.pow(1 - t, 0.8) * (0.6 + 0.8 * Math.sin(Math.PI * Math.min(1, t * 1.25 + 0.2))), fl = Math.abs((c - 0.10 * Math.sin(t * 4.2) * (1 - 0.3 * t)) * TAU / N * d) - w * 0.62; if (d > 0.49 && d < 0.79) q = Math.min(q, Math.max(fl, 0.50 - d));
      q = Math.min(q, Math.abs(d - 0.475) - 0.010, Math.abs(d - 0.815) - 0.009, Math.abs(d - 0.945) - 0.012); const M = 48, sb = (an / TAU + 1) * M, cb = sb - Math.floor(sb) - 0.5; if (d > 0.82 && d < 0.94) q = Math.min(q, Math.hypot(cb * TAU / M * d, (d - 0.88) * 0.8) - 0.020);
      const g = 1 - smooth(-0.004, 0.005, q), rim = (1 - smooth(0.0, 0.03, Math.abs(q))) * (1 - g), m = cloud(u, v), s = T.vnoise(u * 70, v * 70, 70, 72), amber = lens < -0.018 && iris < 0.15 && slit > 0 ? 1 : 0;
      tint(amber ? AMBER : JET, amber ? 1 - iris / 0.16 : 0.2 + (m - 0.5) * 1.4, C).lerp(tint(GOLD, 0.45 + (m - 0.5) * 0.9 + (s - 0.5) * 0.25, C2), g).multiplyScalar(1 - 0.45 * rim).convertLinearToSRGB();
      o[0] = C.r * 255; o[1] = C.g * 255; o[2] = C.b * 255; o[3] = 130 + g * 70 - rim * 60 + (m - 0.5) * 30 + (s - 0.5) * 14; fin.at(u, v, amber * (90 + 90 * (1 - iris / 0.16)), (g ? 70 : 64) + s * 60 + rim * 60, g * 255);
    });
    const finish = T.tex(fin.done(), false); return { map: T.tex(a, true), normalMap: T.tex(T.normalFrom(h, 2.4), false), roughnessMap: finish, metalnessMap: finish, roughness: 1, metalness: 1 };
  }
  const GOLD = pal('#8a4c0a', '#f0a428', '#fff0a8'), AMBER = LAVA.slice(2, 5), JET = pal('#241e29', '#3d3150'), C2 = new THREE.Color();

  // ---------- the kit ----------
  // Hexagons of basalt that fit the tiles: seven to every two tiles across, four rows to a tile.
  const HX = 2 / 7, HZ = 0.25, HR = HX / Math.sqrt(3), HEX = Array.from({ length: 6 }, (_, i) => [Math.sin(i * TAU / 6), -Math.cos(i * TAU / 6)]);
  function hexes(list) {   // [[x, z]…] → one geometry; each takes 13 vertices: its middle, its worn rim and its foot
    const n = list.length, p = new Float32Array(n * 39), nr = new Float32Array(n * 39), uv = new Float32Array(n * 26), ix = [];
    list.forEach(([x, z], k) => {
      const o = k * 13, set = (i, dx, y, dz, nx, ny, nz) => { const l = Math.hypot(nx, ny, nz); p.set([x + dx, y, z + dz], (o + i) * 3); nr.set([nx / l, ny / l, nz / l], (o + i) * 3); uv.set([(x + dx) / 2.2, (z + dz) / 2.2], (o + i) * 2); };
      set(0, 0, 0, 0, 0, 1, 0);
      HEX.forEach(([hx, hz], i) => { const a = HR * 0.85, b = HR * 0.955; set(1 + i, hx * a, 0, hz * a, hx * 0.22, 1, hz * 0.22); set(7 + i, hx * b, -0.028, hz * b, hx, 0.55, hz); const j = (i + 1) % 6; ix.push(o, o + 1 + j, o + 1 + i, o + 1 + i, o + 1 + j, o + 7 + j, o + 1 + i, o + 7 + j, o + 7 + i); });
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nr, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 39), 3)); g.setIndex(ix); return g;
  }
  function lay(g, k, y, tx, tz, c, dim) {   // set one of them: its height, how it leans, its colour
    const p = g.attributes.position, col = g.attributes.color, o = k * 13;
    for (let i = 0; i < 13; i++) { const j = o + i, h = i ? HEX[(i - 1) % 6] : [0, 0], s = i > 6 ? dim * 0.5 : i ? dim * 1.12 : dim; p.setY(j, y - (i > 6 ? 0.028 : 0) + (h[0] * tx + h[1] * tz)); col.setXYZ(j, c.r * s, c.g * s, c.b * s); }
  }

  function makeKit(w) {
    const k = { mats: {}, geo: {}, theme: 'volcano', sculpted: true }, Hh = w.scene3d.heights, M = k.mats, G = k.geo;
    M.prop = finished(std(sheet.s), 1.5, SKY); M.dyn = finished(std(sheet.d), 1.5, SKY); M.pillar = M.dyn; M.brick = M.dyn;
    M.vc = std({ vertexColors: true, roughness: 0.88 });
    M.ash = std(Object.assign({ vertexColors: true, roughness: 0.94, emissive: C.set('#ffffff'), emissiveIntensity: 1.7 }, cinder()));   // `heat` (0…1) says where the ground still glows in its cracks
    M.ash.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float heat; varying float vHeat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHeat = heat;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHeat;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vHeat;'); };
    M.ash.customProgramCacheKey = () => 'ash';
    { const t = magma(); M.lava = std(Object.assign({ vertexColors: true, roughness: 0.7, emissive: C.set('#ffffff'), emissiveIntensity: 0.85, emissiveMap: t.map }, t)); M.lava.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor;'); }; M.lava.customProgramCacheKey = () => 'lava'; }
    const [sa, sh] = T.stoneTex(['#ffffff', '#a9a3ae'], 47); M.stone = std({ vertexColors: true, map: T.tex(sa, true), normalMap: T.tex(T.normalFrom(sh, 2.4), false), roughness: 0.72 });
    M.base = std({ color: lin('#0d0a10'), roughness: 1 }); M.ao = T.aoDecal(0.62); G.ao = T.aoPlane();
    G.pillar = centred(geo.pillarA, Hh.pillar); G.pillars = [G.pillar, centred(geo.pillarB, Hh.pillar), centred(geo.pillarC, Hh.pillar)];
    G.bricks = [centred(geo.crustA, Hh.brick), centred(geo.crustB, Hh.brick)]; G.brick = G.bricks[0];
    k.pickBrick = j => { const q = hsh(j, 7, 3); return [q < 0.5 ? 0 : 1, ((q * 16 | 0) % 4) * Math.PI / 2]; };   // a geode or gold, and which way round
    // what flies when a block breaks: crust, hot splinters, slag… and whatever it had inside
    const slag = mesher(); slag.add(new THREE.IcosahedronGeometry(0.05, 0), (x, y) => ramp(ASH, 0.3 + 6 * y));
    k.pieces = [{ geo: geo.chunk, mat: M.dyn, r: 0.17 }, { geo: geo.splinter, mat: M.dyn, r: 0.06 }, { geo: slag.done(), mat: M.vc, r: 0.045 }, { geo: geo.gem, mat: M.dyn, r: 0.12 }, { geo: geo.nugget, mat: M.dyn, r: 0.1 }];
    k.debris = [3, 4].map(p => ({ logs: 6, chips: 12, shards: 9, prize: p, dust: [0.34, 0.7] }));
    const oc = mesher(); for (const [y, h, b] of [[0.05, 0.2, 0.92], [0.27, 0.26, 0.8], [0.44, 0.12, 0.86], [0.56, 0.2, 0.93]]) oc.add(new THREE.BoxGeometry(b, h, b), C.set('#000'), T.mat4(0, y, 0)); G.postOcc = oc.done();   // a low stand-in that hides whatever walks behind a post
    // the floor's hexagons
    { const list = []; for (let r = 0; r < 11 / HZ; r++) for (let c = 0; c < 13 / HX + 1; c++) { const x = 1 + (c + (r & 1 ? 0.5 : 0)) * HX; if (x < 14.05) list.push([x, 1 + (r + 0.5) * HZ]); } G.floor = hexes(list); G.floor.userData.at = list; }
    G.gems = [0, 1].map(i => { const m = mesher(), q = rng(61 + i); for (let j = 0; j < 5; j++) { const a = j * 2.4 + i, d = j ? 0.10 + q() * 0.07 : 0; m.add(new THREE.CylinderGeometry(0, 1, 1, 6), (x, y, z, nx, ny, nz) => ramp(GEM, 0.1 + y * 2.2 + 0.35 * nx), T.mat4(Math.cos(a) * d, 0.10 + (j ? 0.03 : 0.10), Math.sin(a) * d, 0.055 + q() * 0.03, j ? 0.24 + q() * 0.12 : 0.44, 0.055 + q() * 0.03, 0, Math.sin(a) * d * 3.4, -Math.cos(a) * d * 3.4)); } return m.done(); });
    M.gem = std({ vertexColors: true, roughness: 0.12, flatShading: true, emissive: lin('#7a2ad0'), emissiveIntensity: 0.35 });
    return k;
  }
  const GEM = pal('#3a1470', '#8a35d0', '#d98aff', '#fbe6ff'), plain = () => plain.t || (plain.t = (() => { const t = new THREE.DataTexture(new Uint8Array([0, 255, 255, 255]), 1, 1); t.needsUpdate = true; return t; })());   // no map of its own: a white pixel

  // ---------- the land around the arena ----------
  function buildWorld(group, k, w) {   // dressed once: coming back to the volcano reuses it
    const b = k.built || (k.built = dress(new THREE.Group(), k, w));
    group.add(b.group); return b;
  }
  function dress(group, k, w) {
    const M = k.mats, G = k.geo, r = rng(5), lamps = [], glints = [], add = (...m) => { group.add(...m); return m[0]; }, fires = k.fires = [], smokes = k.smokes = [], L = w.scene3d.lamp;
    const at = (mesh, x, z, s = 1, ry = r() * TAU, col = null, dy = 0, sy = s) => put(mesh, x, land(x, z) + dy, z, s, sy, s, ry, col);
    const lone = (g, mat, x, z, s, ry, dy = 0, rx = 0, rz = 0) => { const m = new THREE.Mesh(g, mat); m.position.set(x, land(x, z) + dy, z); m.rotation.set(rx, ry, rz, 'YXZ'); m.scale.setScalar(s); m.castShadow = m.receiveShadow = true; return add(m); };
    const light = (x, y, z, i = L.intensity, d = L.distance, c = L.color) => { const l = new THREE.PointLight(lin(c), i, d, 1.6); l.position.set(x, y, z); add(l); };
    // terrain: wrinkled flows of ash and slag, rusty and stained with sulphur, cracked where the heat is near
    {
      const g = new THREE.PlaneGeometry(46, 55, 184, 220).rotateX(-Math.PI / 2).translate(7.5, 0, 10), p = g.attributes.position, n = p.count, col = new Float32Array(n * 3), heat = new Float32Array(n), uv = g.attributes.uv, rust = lin('#7a3f2c'), sulphur = lin('#a88f3e'), soot = lin('#120d14'), q = new Float32Array(n);
      for (let i = 0; i < n; i++) { const x = p.getX(i), z = p.getZ(i); q[i] = melt(x, z); p.setY(i, land(x, z, q[i])); }
      g.computeVertexNormals(); const nr = g.attributes.normal;
      for (let i = 0; i < n; i++) {
        const x = p.getX(i), z = p.getZ(i), y = p.getY(i), path = z > 13 ? near(TRAIL, x, z) : 9; uv.setXY(i, x / 3.6, z / 3.6);
        const bend = i % 185 && i % 185 < 184 && i > 184 && i < n - 185 ? y - (p.getY(i - 1) + p.getY(i + 1) + p.getY(i - 185) + p.getY(i + 185)) / 4 : 0;   // a crest (+) or a hollow (-)
        const c = ramp(ASH, 0.42 + y * 0.18 + (noise(x, z, 0.5, 3) - 0.5) * 0.4 + bend * 5 + nr.getX(i) * -0.35 + 0.28 * (1 - smooth(0.3, 0.9, path)));
        c.lerp(rust, 0.55 * smooth(0.55, 0.8, noise(x, z, 0.42, 21))).lerp(sulphur, 0.5 * smooth(0.70, 0.86, noise(x, z, 0.62, 22)) * smooth(1.1, 1.6, q[i])).lerp(soot, 0.75 * (1 - smooth(0.98, 1.22, q[i])));
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
        heat[i] = Math.min(1, Math.max(1 - smooth(1.0, 1.55, q[i]), 0.8 * smooth(0.74, 0.86, noise(x, z, 0.4, 23)))) * smooth(0.5, 1.4, outside(x, z)) * smooth(0.6, 1.2, path);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('heat', new THREE.BufferAttribute(heat, 1));
      const mesh = add(new THREE.Mesh(g, M.ash)); mesh.castShadow = mesh.receiveShadow = true;
      const far = add(new THREE.Mesh(new THREE.PlaneGeometry(140, 140).rotateX(-Math.PI / 2), std({ color: lin('#3a3038'), roughness: 1 }))); far.position.set(7.5, -0.7, 6.5);
      const base = add(new THREE.Mesh(new THREE.BoxGeometry(COLS, 0.3, ROWS), M.base)); base.position.set(7.5, -0.24, 6.5); base.receiveShadow = true;
    }
    // lava: two sheets that show wherever the ground dips below them, hottest in midstream
    k.flow = molten(group, M);
    // the causeway: a walk of basalt hexagons round the walls, broken here and there, and down the trail
    {
      const list = [], y = [], s = 1.72; for (let i = -3; i < 44; i++) for (let j = -4; j < 74; j++) {
        const x = -1.7 + (i + (j & 1 ? 0.5 : 0)) * HX * s, z = -1.7 + j * HZ * s, d = outside(x, z), path = z > 14 ? near(TRAIL, x, z) : 9; if (x > 0.1 && x < COLS - 0.1 && z > 0.1 && z < ROWS - 0.1) continue;
        const wall = d < 1.5 && noise(x, z, 0.8, 71) < 0.74 - 0.22 * d, walk = path < 0.62 && hsh(i, j, 5) > 0.1 && Math.abs(z - BRIDGE[1]) > 1.4; if (!wall && !walk) continue;
        list.push([x / s, z / s]); y.push([wall ? -0.015 + 0.09 * (hsh(i, j, 6) - 0.5) * (0.4 + d) : land(x, z) + 0.05, walk && !wall ? 0.34 : 0]);
      }
      const g = hexes(list); list.forEach((e, i) => lay(g, i, y[i][0] / s, (hsh(i, 1, 7) - 0.5) * 0.012, (hsh(i, 2, 7) - 0.5) * 0.012, tint(ASH, 0.62 + 0.3 * hsh(i, 3, 7) + y[i][1], C), 1)); g.scale(s, s, s);
      const mesh = add(new THREE.Mesh(g, M.stone)); mesh.castShadow = mesh.receiveShadow = true;
    }
    // border wall: columns of basalt bound in iron and bronze; dragons on guard, each with its bowl of fire
    {
      const walls = ['wallA', 'wallB', 'wallC', 'wallD'].map(n => inst(geo[n], M.prop, 60)), drake = inst(geo.drake, M.prop, 8), ao = inst(G.ao, M.ao, 60, false);
      const guard = { '0,0': 0.3, '14,0': -0.3, '0,12': 0.35, '14,12': -0.35, '4,0': 0.08, '10,0': -0.08 };
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        if (x > 0 && y > 0 && x < COLS - 1 && y < ROWS - 1) continue;
        const cx = x + 0.5, cz = y + 0.5, g = guard[x + ',' + y], t = 0.95 + hsh(x, y, 5) * 0.1;
        if (g !== undefined) { put(drake, cx, -0.02, cz, 1, 1, 1, g, C.setRGB(t, t, t)); const bx = cx + Math.sin(g) * 0.375, bz = cz + Math.cos(g) * 0.375; fires.push([bx, 0.52, bz, 0.13, 1]); if (y === 0 && x % 10) light(bx, 1.2, bz + 0.2, L.intensity * 0.8); lamps.push(V(bx, 0.62, bz)); continue; }
        put(walls[[0, 1, 0, 2, 3, 0, 2, 1, 3][(x * 4 + y * 5 + (hsh(x, y, 2) * 2 | 0)) % 9]], cx, 0, cz, 1, 1, 1, x === 0 ? Math.PI / 2 : x === COLS - 1 ? -Math.PI / 2 : y === 0 ? 0 : Math.PI);
      }
      ao.renderOrder = 1;
      for (let x = 1; x < COLS - 1; x++) { put(ao, x + 0.5, 0.03, 0.88, 1.25, 1, 1); put(ao, x + 0.5, 0.03, ROWS - 0.88, 1.25, 1, 1); }
      for (let y = 1; y < ROWS - 1; y++) { put(ao, 0.88, 0.03, y + 0.5, 1, 1, 1.25); put(ao, COLS - 0.88, 0.03, y + 0.5, 1, 1, 1.25); }
      add(...walls, drake, ao);
    }
    // behind the wall, the treasure the dragons guard
    lone(geo.hoard, M.prop, HOARD[0], HOARD[1], 1.3, -0.3, -0.04);
    for (const [x, y, z, c] of [[-0.5, 0.75, 0.5, '#5a8aff'], [0.1, 0.72, 0.7, '#2ad0a0'], [1.0, 0.35, 0.7, '#ff4a60'], [-0.7, 1.3, -0.1, '#ff4a60'], [-0.1, 0.9, 0.3, '#ffe9a0'], [0.6, 0.6, 0.5, '#ffe9a0'], [0.35, 1.25, -0.3, '#ffe9a0'], [-0.9, 0.5, 0.3, '#ffe9a0']]) glints.push([HOARD[0] + x, land(...HOARD) + y, HOARD[1] + z, c, 0.36, 0.55, 0.7 + hsh(x * 9, z * 9, 3)]);
    // stands of columns, like a wood turned to stone; hills of slag that spit lava; burnt trees
    {
      const cols = inst(geo.columns, M.prop, 60), snag = inst(geo.snag, M.prop, 24), vent = inst(geo.vent, M.prop, 10);
      for (const [x, z, s, h] of [[-1.7, -2.0, 0.95, 1.1], [-3.4, -1.0, 1.3, 1.25], [0.9, -2.2, 0.85, 0.8], [5.9, -2.2, 0.9, 1.0], [7.6, -3.2, 1.1, 1.3], [13.6, -2.6, 1.15, 1.2], [15.9, -2.2, 1.2, 1.35], [17.9, -0.9, 1.35, 1.2], [4.2, -6.4, 1.6, 1.4], [0.4, -6.8, 1.5, 1.3], [11.6, -8.2, 1.7, 1.4], [17.6, -7.6, 1.6, 1.3], [-4.9, -5.2, 1.6, 1.4],
        [-2.6, 5.2, 1.05, 1.1], [-3.9, 7.0, 1.35, 1.35], [-2.3, 11.0, 0.95, 0.9], [-4.2, 12.4, 1.4, 1.3], [17.7, 6.9, 1.15, 1.2], [19.4, 8.4, 1.4, 1.4], [17.3, 11.4, 1.0, 0.95], [19.0, 12.8, 1.35, 1.3], [18.9, 3.0, 1.2, 1.2],
        [-3.2, 20.9, 1.25, 1.2], [-1.4, 22.8, 1.1, 1.0], [-3.1, 25.4, 1.4, 1.3], [0.2, 27.2, 1.15, 1.1], [16.1, 16.4, 1.15, 1.15], [17.9, 18.7, 1.35, 1.3], [16.4, 24.0, 1.2, 1.15], [18.2, 26.4, 1.4, 1.3], [14.5, 28.4, 1.15, 1.05], [-1.7, 30.4, 1.4, 1.3], [17.0, 31.4, 1.5, 1.3], [4.6, 31.6, 1.3, 1.2], [11.2, 33.2, 1.4, 1.2], [2.4, 14.9, 0.55, 0.5], [13.9, 14.9, 0.5, 0.45]]) { const t = 0.92 + r() * 0.18; at(cols, x, z, s, r() * TAU, C.setRGB(t, t, t), -0.06, s * h); }
      for (const [x, z, s] of [[-1.9, 3.0, 1.05], [16.7, 9.2, 1.0], [3.0, -2.4, 0.95], [15.2, 19.4, 1.15], [10.4, 23.4, 1.05], [5.4, 27.8, 1.2], [0.4, 21.6, 1.1], [12.9, 30.0, 1.25], [18.6, 15.4, 1.3], [-4.6, 9.6, 1.2], [6.0, 15.6, 0.62], [14.9, -4.6, 1.2], [9.4, 29.6, 1.0]]) at(snag, x, z, s, r() * TAU, null, -0.05);
      for (const [x, z, s] of [[-2.6, 1.0, 0.95], [17.2, 1.9, 1.05], [13.1, 25.2, 1.5], [-2.7, 14.9, 1.3], [4.9, -7.6, 1.6]]) { at(vent, x, z, s, r() * TAU, null, -0.05); const y = land(x, z) + 0.68 * s; smokes.push([x, y + 0.2, z]); glints.push([x, y, z, '#ff7a2a', 1.5 * s, 0.42]); fires.push([x, y - 0.1, z, 0.12 * s, 1]); }
      add(cols, snag, vent);
    }
    // small things: slag, blades of obsidian, amethyst
    {
      const rock = inst(geo.rocks, M.prop, 90), big = inst(geo.boulder, M.prop, 12), glass = inst(geo.shards, M.prop, 34), gems = G.gems.map(g => inst(g, M.gem, 16));
      const free = (x, z, m) => outside(x, z) > m && melt(x, z) > 1.25 && near(TRAIL, x, z) > 0.8 && Math.hypot(x - FORGE[0], z - FORGE[1]) > 2.6 && Math.hypot(x - NEST[0], z - NEST[1]) > 1.7 && Math.hypot(x - SKULL[0], z - SKULL[1]) > 1.9 && Math.hypot(x - HOARD[0], z - HOARD[1]) > 1.8;
      for (const [x, z, s] of [[-1.6, 8.6, 1.0], [16.6, 4.4, 1.1], [5.2, 15.9, 0.8], [15.0, 15.0, 0.95], [10.7, 26.8, 1.2], [1.0, 26.0, 1.1], [6.2, 30.0, 1.2]]) at(big, x, z, s, r() * TAU, null, -0.05);
      for (const [x, z, s] of [[-1.5, 6.8, 1.1], [16.6, 6.2, 1.15], [4.5, -1.7, 0.9], [8.4, -1.8, 0.95], [12.6, -1.8, 0.95], [14.2, 23.6, 1.3], [6.0, 23.6, 1.0], [1.3, 23.6, 1.15], [9.7, 15.4, 0.75], [15.0, 26.6, 1.3], [-0.6, 13.9, 0.9], [15.7, 13.6, 0.95], [2.7, 28.6, 1.2], [10.0, 31.4, 1.3], [-1.7, 1.9, 0.85]]) { at(glass, x, z, s, r() * TAU, null, -0.04); glints.push([x, land(x, z) + 0.6 * s, z, '#c9b6ff', 0.3, 0.5, 0.9 + r()]); }
      for (const [x, z, s, v] of [[-1.4, 4.4, 1.1, 0], [16.4, 7.8, 1.15, 1], [6.9, -1.7, 1.0, 0], [2.0, -1.8, 1.0, 1], [6.1, 17.0, 0.95, 0], [9.9, 16.4, 0.9, 1], [5.6, 25.6, 1.15, 1], [11.6, 23.6, 1.1, 0], [14.6, 17.2, 0.9, 1], [8.9, 27.6, 1.15, 0]]) { at(gems[v], x, z, s, r() * TAU, null, -0.06); glints.push([x, land(x, z) + 0.3 * s, z, '#c06aff', 0.8 * s, 0.24], [x + 0.05, land(x, z) + 0.42 * s, z, '#f3d8ff', 0.22, 0.6, 1.2 + r()]); }
      for (let i = 0; i < 420 && rock.count < 70; i++) { const x = -5 + r() * 25, z = -5 + r() * 38; if (free(x, z, 0.5)) at(rock, x, z, 0.35 + r() * r() * 0.9, r() * TAU, null, -0.03); }
      add(rock, big, glass, ...gems);
    }
    bones(group, k); smithy(group, k, { lone, light, fires, smokes, lamps, glints });
    lone(geo.nest, M.prop, NEST[0], NEST[1], 1.2, 0.5, -0.02); glints.push([NEST[0], land(...NEST) + 0.5, NEST[1], '#ff8a4a', 1.5, 0.16]);
    // braziers along the walls and at the bridge
    {
      const pan = inst(geo.brazier, M.prop, 16);
      for (const [x, z, s, lit] of [[-0.95, 3.5, 0.95, 1], [-0.95, 9.5, 0.95, 1], [COLS + 0.95, 3.5, 0.95, 1], [COLS + 0.95, 9.5, 0.95, 1], [2.5, -0.95, 0.9, 0], [12.5, -0.95, 0.9, 0], [5.95, 14.4, 0.95, 1], [9.05, 14.4, 0.95, 1], [7.1, 21.75, 0.72, 0], [8.95, 18.85, 0.72, 0]]) {
        const y = Math.max(land(x, z), -0.06); put(pan, x, y, z, s, s, s, hsh(x, z, 3) * TAU); fires.push([x, y + 0.86 * s, z, 0.17 * s, 1]); lamps.push(V(x, y + 0.95 * s, z)); if (lit) light(x, y + 1.6 * s, z + 0.3);
      }
      add(pan);
    }
    light(2.6, 1.1, 18.2, 15, 7, '#ff6a26');   // the lake lights whatever stands around it
    return { group, lamps, glints };
  }

  // Lava, and the geometry the fx layer makes glow and crawl on top of the picture.
  function molten(group, M) {
    const p = [], f = [], ix = [], sheet = (x0, z0, x1, z1, step, line) => {
      const nx = Math.round((x1 - x0) / step), nz = Math.round((z1 - z0) / step), g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, MOLT, (z0 + z1) / 2), a = g.attributes.position, uv = g.attributes.uv, col = new Float32Array(a.count * 3), o = p.length / 3, keep = new Uint8Array(a.count);
      for (let i = 0; i < a.count; i++) {
        const x = a.getX(i), z = a.getZ(i), q = melt(x, z), hot = 1.05 - 0.75 * smooth(0.2, 1.0, q) + (noise(x, z, 0.6, 66) - 0.5) * 0.5; uv.setXY(i, x / 3.1, z / 3.1); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = Math.max(0.22, hot);
        let along = x, across = z; if (q < 1.2) { let b = 1e9, j = 0; line.forEach((e, n) => { const d = (e.x - x) * (e.x - x) + (e.z - z) * (e.z - z); if (d < b) { b = d; j = n; } }); along = j * 0.27; across = Math.sqrt(b); }
        p.push(x, MOLT + 0.01, z); f.push(z + 0.3 * across, x, 1 - smooth(0.62, 0.98, q)); keep[i] = q < 1.0 ? 1 : 0;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); const m = new THREE.Mesh(g, M.lava); m.receiveShadow = true; group.add(m);
      const b = g.index.array; for (let i = 0; i < b.length; i += 3) if (keep[b[i]] || keep[b[i + 1]] || keep[b[i + 2]]) ix.push(o + b[i], o + b[i + 1], o + b[i + 2]);
    };
    sheet(-6, 14.6, 20, 24.4, 0.25, RIVERS[0][0]); sheet(-9, -8, 21, -1.4, 0.3, RIVERS[1][0]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('flow', new THREE.Float32BufferAttribute(f, 3)); g.setIndex(ix); g.userData = { drift: 0.22, lava: true }; return g;
  }

  // The old dragon: its ribs stand out of the lava, its skull rests on the shore.
  function bones(group, k) {
    const M = k.mats, n = 8, ribs = inst(geo.ribs, M.prop, 14), r = rng(37), E = new THREE.Euler(), m = mesher(); k.stand = [];
    for (let i = 0; i < n; i++) {
      const t = 0.12 + 0.82 * i / (n - 1), p = SPINE.getPointAt(t), d = SPINE.getTangentAt(t), s = 0.72 + 0.78 * Math.sin(Math.PI * Math.min(1, t * 1.08)), y = MOLT - 0.42 * s + 0.12 * Math.sin(t * 3);
      M4.compose(X.set(p.x, y, p.z), Q.setFromEuler(E.set((r() - 0.5) * 0.24, Math.atan2(d.x, d.z), (r() - 0.5) * 0.16, 'YXZ')), S.set(s, s, s)); ribs.setMatrixAt(ribs.count, M4); ribs.setColorAt(ribs.count++, C.setRGB(1, 1, 1)); k.stand.push(M4.clone());
    }
    for (let i = 0; i < 19; i++) {   // the vertebrae between the ribs and up the neck: a block, a spine and two wings each
      const t = 0.01 + 0.99 * i / 18, p = SPINE.getPointAt(t), d = SPINE.getTangentAt(t), s = 0.5 + 0.5 * Math.sin(Math.PI * Math.min(1, t * 1.05)), y = Math.max(MOLT + 0.04 + 0.66 * Math.sin(Math.PI * t), land(p.x, p.z) + 0.10), tone = (x, py, z, nx, ny) => ramp(BONE, 0.10 + 0.35 * ny + 0.2 * r()).multiplyScalar(0.8);
      const at = new THREE.Matrix4().makeRotationY(Math.atan2(d.x, d.z)).setPosition(p.x, y, p.z), one = (g, x, py, z, rx, rz) => m.add(g, tone, at.clone().multiply(T.mat4(x * s, py * s, z * s, s, s, s, 0, rx, rz)));
      one(dressed(0.30, 0.25, 0.27, 0.07), 0, 0, 0, 0, 0); one(new THREE.ConeGeometry(0.075, 0.42, 5), 0, 0.26, -0.05, -0.45, 0); for (const e of [-1, 1]) one(new THREE.ConeGeometry(0.06, 0.32, 5), e * 0.22, 0.03, 0, 0, -e * 1.35);
    }
    const [sx, sz] = SKULL, sk = new THREE.Mesh(geo.skull, M.prop); sk.position.set(sx, land(sx, sz) - 0.02, sz); sk.rotation.set(0.05, 0.42, 0.05, 'YXZ'); sk.scale.setScalar(1.22); sk.castShadow = sk.receiveShadow = true; group.add(sk);
    const mesh = new THREE.Mesh(m.done(), M.vc); mesh.castShadow = mesh.receiveShadow = true; ribs.castShadow = true; group.add(ribs, mesh);
  }

  // The forge with its fire roaring, the anvil, crucibles of metal, blades cooling; and the bridge over the river.
  function smithy(group, k, { lone, light, fires, smokes, lamps, glints }) {
    const M = k.mats, r = rng(17), P = V(), ry = -0.22, sc = 1.16, cy = land(...FORGE) - 0.03, own = m => { m.castShadow = m.receiveShadow = true; group.add(m); return m; };
    const f = own(new THREE.Mesh(geo.forge, M.prop)); f.position.set(FORGE[0], cy, FORGE[1]); f.rotation.y = ry; f.scale.setScalar(sc);
    const spot = (x, y, z) => P.set(x, y, z).multiplyScalar(sc).applyAxisAngle(V(0, 1, 0), ry).add(V(FORGE[0], cy, FORGE[1])).clone(), mouth = spot(0, -0.02, 1.02), top = spot(0, 2.3, -0.42);
    fires.push([mouth.x, mouth.y, mouth.z, 0.2]); smokes.push([top.x, top.y, top.z], [top.x, top.y + 0.1, top.z]); { const l = spot(0, 0.7, 1.75); light(l.x, l.y, l.z, 13, 5, '#ff7a2a'); lamps.push(spot(0, 0.45, 0.9)); }
    lone(geo.anvil, M.prop, 10.1, 18.75, 0.95, 0.5, -0.01); glints.push([10.0, land(10.1, 18.75) + 0.75, 18.7, '#ffffff', 0.26, 0.5, 1.1]);
    for (const [x, z, s] of [[13.95, 19.05, 1.0], [14.55, 18.35, 0.8]]) { lone(geo.crucible, M.prop, x, z, s, r() * 6, -0.02); const y = land(x, z) + 0.48 * s; glints.push([x, y, z, '#ff9a3a', 1.1 * s, 0.4]); fires.push([x, y - 0.03, z, 0.07 * s, 1]); }
    const m = mesher(), g = mesher();
    for (let i = 0; i < 46; i++) { const a = r() * TAU, e = Math.sqrt(r()) * 0.55, x = 9.75 + Math.cos(a) * e, z = 17.25 + Math.sin(a) * e * 0.8, hot = r() < 0.14; m.add(new THREE.IcosahedronGeometry(0.07 + r() * 0.05, 0), hot ? lin('#ff6a1a') : ramp(ASH, r() * 0.4), T.mat4(x, land(x, z) + 0.02 + (0.55 - e) * 0.42, z, 1, 0.85, 1, r() * 6, r() * 6)); }   // coal
    for (let i = 0; i < 9; i++) { const j = i % 3, l = i / 3 | 0; g.add(dressed(0.34, 0.09, 0.15, 0.022), ramp(GOLD, 0.35 + 0.4 * r()), T.mat4(13.45 + (j - 1) * 0.02 + (l & 1 ? 0 : (j - 1) * 0.19), land(13.4, 20.1) + 0.05 + l * 0.095, 20.1 + (l & 1 ? (j - 1) * 0.19 : 0), 1, 1, 1, l & 1 ? 0.3 : 0.3 + Math.PI / 2)); }   // ingots
    // the bridge: an arch of worn tuff in running bond, between two rows of basalt posts with their bronze caps
    const [bx, bz] = BRIDGE, N = 13, span = 2.9, rise = 0.46, arch = t => rise * (1 - t * t) + 0.02, bronze = lin('#d08a3a'), b = mesher();
    for (let i = 0; i < N; i++) {
      const t = (i + 0.5) / N * 2 - 1, z = bz + t * span / 2, y = arch(t), a = Math.atan2(-2 * rise * t, span / 2), L = span / N / Math.cos(a), cut = i & 1 ? [-0.64, -0.46, -0.04, 0.42, 0.64] : [-0.64, -0.20, 0.24, 0.64];
      for (let j = 0; j + 1 < cut.length; j++) { const w = cut[j + 1] - cut[j], q = hsh(i, j, 9); b.add(dressed(w * 0.94, 0.2, L * 0.92, 0.035), (x, py, pz, nx, ny) => ramp(TUFF, 0.02 + 0.5 * q + 0.12 * ny), T.mat4(bx + (cut[j] + cut[j + 1]) / 2, y - 0.05 + 0.018 * (hsh(i, j, 4) - 0.5), z, 1, 1, 1, 0.03 * (hsh(i, j, 5) - 0.5), -a)); }
    }
    for (const s of [-1, 1]) {
      for (let i = 0; i < 6; i++) { const t = (i + 0.5) / 6 * 2 - 1, z = bz + t * span / 2, y = arch(t), e = 0.92 + 0.16 * hsh(i, s + 2, 3); b.add(new THREE.CylinderGeometry(0.115, 0.125, 0.62 * e, 6), (x, py, pz, nx, ny) => ramp(ASH, 0.35 + 0.35 * hsh(i, s + 3, 8) + 0.4 * Math.max(0, ny)), T.mat4(bx + s * 0.74, y + 0.03, z)); if (i % 5 === 0) g.add(new THREE.SphereGeometry(0.105, 10, 7), bronze, T.mat4(bx + s * 0.74, y + 0.42 * e, z, 1, 1.05, 1)); }
      for (let i = 0; i < 5; i++) { const t = (i + 1) / 6 * 2 - 1, z = bz + t * span / 2, a = Math.atan2(-2 * rise * t, span / 2); b.add(dressed(0.12, 0.11, span / 6 * 0.62, 0.03), ramp(ASH, 0.7 + 0.25 * hsh(i, s + 5, 8)), T.mat4(bx + s * 0.74, arch(t) + 0.2, z, 1, 1, 1, 0, -a)); }
      for (let i = 0; i < 7; i++) { const t = i / 6 * 2 - 1, z = bz + t * 1.12, h = arch(t * 0.8) + 0.32; b.add(dressed(0.10, h, 0.34, 0.02), ramp(ASH, 0.55 + 0.3 * r()), T.mat4(bx + s * 0.63, arch(t * 0.8) - 0.16 - h / 2 + (1 - Math.abs(t)) * 0.10, z)); }   // spandrels
    }
    own(new THREE.Mesh(b.done(), M.stone));
    own(new THREE.Mesh(m.done(), M.vc)); M.wares = M.wares || finished(std({ vertexColors: true, roughness: 0.3, metalness: 1, roughnessMap: plain(), metalnessMap: plain() }), 0, SKY); own(new THREE.Mesh(g.done(), M.wares));
    const deck = mesher(); for (let i = 0; i < 9; i++) { const t = (i + 0.5) / 9 * 2 - 1; deck.add(new THREE.BoxGeometry(1.7, 0.42, span / 9 * 1.05), C.set('#000'), T.mat4(bx, arch(t) - 0.02, bz + t * span / 2)); } k.bridge = deck.done();
  }

  // ---------- the arena for one level: a floor of basalt hexagons, posts, stumps of columns and anvils ----------
  const CHECK = [pal('#4d434d', '#5d525a'), pal('#766a70', '#8a7d80')];   // the two tones of its tiles
  function buildLevel(group, st, k, w) {
    const { cols, rows, grid, HARD } = st, n = cols * rows, M = k.mats, G = k.geo, pl = st.plan, Hh = w.scene3d.heights;
    const skin = j => (pl && pl.skins[j]) || 'pillar', paved = (x, y) => !!pl && pl.decals[y * cols + x] === 'paving', hard = (x, y) => grid[y * cols + x] === HARD, occ = { post: [], rock: [], anvil: [] };
    const cells = []; for (let y = 1; y < rows - 1; y++) for (let x = 1; x < cols - 1; x++) if (paved(x, y)) cells.push([x, y]);
    const mid = cells.length ? [cells.reduce((s, c) => s + c[0] + 0.5, 0) / cells.length, cells.reduce((s, c) => s + c[1] + 0.5, 0) / cells.length] : null;
    {
      const g = G.floor;
      g.userData.at.forEach(([x, z], i) => {
        const cx = Math.min(cols - 2, Math.max(1, x | 0)), cz = Math.min(rows - 2, Math.max(1, z | 0)); let d = 9;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (hard(cx + a, cz + b)) d = Math.min(d, Math.hypot(Math.max(Math.abs(x - cx - a - 0.5) - 0.44, 0), Math.max(Math.abs(z - cz - b - 0.5) - 0.44, 0)));
        const pale = paved(cx, cz), m = mid ? Math.hypot(x - mid[0], z - mid[1]) : 9, h = hsh(i, 1, 81), sink = m < 1.66 ? -0.25 : -0.012 * h - 0.02 * (hsh(i, 5, 81) > 0.93);
        const c = pale ? tint(TUFF, 0.12 + 0.55 * h, C) : tint(CHECK[(cx + cz) & 1], h + (noise(x, z, 0.9, 33) - 0.5) * 0.8, C); lay(g, i, 0.004 + sink, (hsh(i, 2, 81) - 0.5) * 0.016, (hsh(i, 3, 81) - 0.5) * 0.016, c, (0.72 + 0.28 * smooth(0, 0.3, d)) * (0.94 + 0.12 * hsh(i, 4, 81)));
      });
      g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
      const floor = new THREE.Mesh(g, M.stone); floor.receiveShadow = true; group.add(floor);
    }
    const posts = G.pillars.map((g, i) => inst(g, i ? M.prop : M.dyn, n)), ao = inst(G.ao, M.ao, n, false), rock = inst(geo.boulder, M.prop, 16), anvil = inst(geo.anvil, M.prop, 16), peb = inst(geo.rocks, M.prop, 40, false); ao.renderOrder = 1;
    for (let y = 1; y < rows - 1; y++) for (let x = 1; x < cols - 1; x++) {
      const j = y * cols + x, cx = x + 0.5, cz = y + 0.5;
      if (!hard(x, y)) { if (!paved(x, y) && hsh(x, y, 24) < 0.14) put(peb, x + 0.15 + hsh(x, y, 25) * 0.7, -0.01, y + 0.15 + hsh(x, y, 26) * 0.7, 0.2, 0.16, 0.2, hsh(x, y, 27) * 6); continue; }
      const s = skin(j), ry = hsh(x, y, 3) * TAU, big = s === 'pillar' ? 1.42 : 1.3; put(ao, cx, 0.03, cz, big, 1, big);
      if (s === 'pillar') { const v = [0, 1, 2, 1, 2][(x * 7 + y * 3 + (hsh(x, y, 6) * 3 | 0)) % 5], t = 1.1 + hsh(x, y, 5) * 0.08; put(posts[v], cx, Hh.pillar / 2, cz, 1, 1, 1, 0, C.setRGB(t, t, t)); occ.post.push([cx, cz, 0]); }
      else if (s === 'rock') { put(rock, cx, -0.02, cz, 1, 1, 1, ry); occ.rock.push([cx, cz, ry]); } else { const a = (hsh(x, y, 3) - 0.5) * 1.1; put(anvil, cx, 0, cz, 0.98, 0.98, 0.98, a); occ.anvil.push([cx, cz, a]); }
    }
    group.add(...posts, ao, rock, anvil, peb);
    k.sparkle = [];
    if (mid) plaza(group, mid, k);
    const list = (g, a, s = 0.985) => [g, a.map(([x, z, ry]) => T.mat4(x, 0, z, s, s, s, ry))];
    k.occluders = [list(G.postOcc, occ.post, 1), list(geo.boulder, occ.rock), list(geo.anvil, occ.anvil, 0.965), [geo.ribs, k.stand || []], [k.bridge || G.postOcc, k.bridge ? [T.mat4(0, 0, 0)] : []]];   // …and what stands over the lava
    return { pillars: posts[0], hardAo: ao, glints: k.sparkle };
  }
  // The plaza: tuff round the great seal; it is walked over like any tile.
  function plaza(group, [cx, cz], k) {
    const M = k.mats, G = k.geo, n = 24, ra = 1.56, rb = 1.80;
    G.kerb = G.kerb || (() => { const m = mesher(); for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU, L = TAU * (ra + rb) / 2 / n * 0.95; m.add(dressed(L, 0.09, rb - ra, 0.025), ramp(TUFF, i & 1 ? 0.85 : 0.45), T.mat4(Math.cos(a) * (ra + rb) / 2, -0.035, Math.sin(a) * (ra + rb) / 2, 1, 1, 1, Math.PI / 2 - a)); } return m.done(); })();
    M.seal = M.seal || finished(std(seal()), 1.6, SKY); G.seal = G.seal || new THREE.CircleGeometry(1.575, 72).rotateX(-Math.PI / 2);
    const kerb = new THREE.Mesh(G.kerb, M.vc), disc = new THREE.Mesh(G.seal, M.seal); kerb.position.set(cx, 0, cz); disc.position.set(cx, 0.002, cz); kerb.receiveShadow = disc.receiveShadow = true; group.add(kerb, disc);
    k.sparkle.push([cx, 0.02, cz, '#ff9a3a', 1.1, 0.2]);
  }
  return { makeKit, buildWorld, buildLevel };
}
