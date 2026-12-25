// Building blocks for the scenery: everything is made of bevelled solids like Caps himself, joined into a few
// big meshes with a colour per vertex, so that a phone only has to draw a handful of things.
import * as THREE from '../vendor/three.module.min.js';
import { ATLAS, drawAtlas } from './glyphs.js';

export function random(seed) {                            // mulberry32: the same level always looks the same
  let a = seed >>> 0;
  const r = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.range = (lo, hi) => lo + (hi - lo) * r(); r.pick = list => list[Math.floor(r() * list.length)]; r.chance = p => r() < p;
  return r;
}
const cache = new Map();
export function rgb(hex) { if (!cache.has(hex)) { const c = new THREE.Color(hex); cache.set(hex, [c.r, c.g, c.b]); } return cache.get(hex); }
/** The same colour, a little lighter or darker: k = 1 leaves it alone. */
export const shade = (hex, k) => { const c = new THREE.Color(hex), h = {}; c.getHSL(h); c.setHSL(h.h, h.s, Math.min(1, Math.max(0, h.l * k))); return `#${c.getHexString()}`; };

// ---- faces of a box with its 12 edges and 8 corners cut at 45 degrees, wound outwards
const TEMPLATE = (() => {
  const S = [-1, 1], at = {}, points = [];
  for (const x of S) for (const y of S) for (const z of S) for (const k of 'xyz') { at[`${x}${y}${z}${k}`] = points.length; points.push([x, y, z, k]); }
  const pos = ([x, y, z, k]) => [x * (k === 'x' ? 1 : 0.8), y * (k === 'y' ? 1 : 0.8), z * (k === 'z' ? 1 : 0.8)];
  const faces = [], add = (ids, n) => {
    const [a, b, c] = ids.map(i => pos(points[i])), u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]);
    const cr = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], len = Math.hypot(...n);
    faces.push({ ids: cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0 ? ids.reverse() : ids, n: n.map(v => v / len) });
  };
  const id = (x, y, z, k) => at[`${x}${y}${z}${k}`], ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const s of S) {
    add(ring.map(([a, b]) => id(s, a, b, 'x')), [s, 0, 0]); add(ring.map(([a, b]) => id(a, s, b, 'y')), [0, s, 0]); add(ring.map(([a, b]) => id(a, b, s, 'z')), [0, 0, s]);
    for (const t of S) {
      add([id(s, t, -1, 'x'), id(s, t, 1, 'x'), id(s, t, 1, 'y'), id(s, t, -1, 'y')], [s, t, 0]);
      add([id(s, -1, t, 'x'), id(s, 1, t, 'x'), id(s, 1, t, 'z'), id(s, -1, t, 'z')], [s, 0, t]);
      add([id(-1, s, t, 'y'), id(1, s, t, 'y'), id(1, s, t, 'z'), id(-1, s, t, 'z')], [0, s, t]);
      for (const u of S) add([id(s, t, u, 'x'), id(s, t, u, 'y'), id(s, t, u, 'z')], [s, t, u]);
    }
  }
  return { points, faces };
})();

export class Mesher {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; this.m = null; }
  /** Everything drawn inside `fn` is turned (x, then y, then z), scaled and moved as one piece. */
  within({ x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1 }, fn) {
    const before = this.m, m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(s, s, s));
    this.m = before ? before.clone().multiply(m) : m; fn(this); this.m = before; return this;
  }
  get empty() { return !this.p.length; }
  /** A flat polygon. `low` darkens the colour towards `y0` (a cheap contact shadow). */
  face(pts, n, col, low = 1, y0 = 0, y1 = 1) {
    const base = this.p.length / 3, e = this.m && this.m.elements;
    if (e) {
      const l = Math.hypot(e[0], e[1], e[2]);
      n = [(e[0] * n[0] + e[4] * n[1] + e[8] * n[2]) / l, (e[1] * n[0] + e[5] * n[1] + e[9] * n[2]) / l, (e[2] * n[0] + e[6] * n[1] + e[10] * n[2]) / l];
    }
    for (const q of pts) {
      const k = low === 1 ? 1 : low + (1 - low) * Math.max(0, Math.min(1, (q[1] - y0) / (y1 - y0 || 1)));
      if (e) this.p.push(e[0] * q[0] + e[4] * q[1] + e[8] * q[2] + e[12], e[1] * q[0] + e[5] * q[1] + e[9] * q[2] + e[13], e[2] * q[0] + e[6] * q[1] + e[10] * q[2] + e[14]);
      else this.p.push(q[0], q[1], q[2]);
      this.n.push(n[0], n[1], n[2]); this.c.push(col[0] * k, col[1] * k, col[2] * k);
    }
    for (let i = 2; i < pts.length; i++) this.i.push(base, base + i - 1, base + i);
  }
  /** Bevelled box from (x0,y0,z0) to (x1,y1,z1). Options: bevel, ry / rz (turn about its middle), low (darker foot). */
  box(x0, x1, y0, y1, z0, z1, hex, { bevel = 0.05, ry = 0, rz = 0, low = 1 } = {}) {
    const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], h = [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], b = Math.min(bevel, h[0] * 0.9, h[1] * 0.9, h[2] * 0.9), col = rgb(hex);
    const cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
    const turn = (x, y, z) => { const a = x * cz - y * sz, d = x * sz + y * cz; return [a * cy + z * sy, d, -a * sy + z * cy]; };
    const pts = TEMPLATE.points.map(([x, y, z, k]) => { const v = turn(x * (h[0] - (k === 'x' ? 0 : b)), y * (h[1] - (k === 'y' ? 0 : b)), z * (h[2] - (k === 'z' ? 0 : b))); return [v[0] + c[0], v[1] + c[1], v[2] + c[2]]; });
    for (const f of TEMPLATE.faces) this.face(f.ids.map(i => pts[i]), ry || rz ? turn(...f.n) : f.n, col, low, y0, y1);
    return this;
  }
  /** Plain box, for what is small or far. */
  brick(x0, x1, y0, y1, z0, z1, hex, low = 1) {
    const c = rgb(hex), f = (a, b, d, e, n) => this.face([a, b, d, e], n, c, low, y0, y1);
    f([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]); f([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]);
    f([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]); f([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
    f([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]); f([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]);
    return this;
  }
  /** Rings of points from bottom to top (or along any path), joined by flat faces and closed at the ends. */
  loft(rings, hex, { low = 1, capTop = true, capBottom = false } = {}) {
    const c = rgb(hex), y0 = rings[0][0][1], y1 = rings[rings.length - 1][0][1];
    const normal = (a, b, d) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1; return n.map(v => v / l); };
    for (let r = 1; r < rings.length; r++) {
      const A = rings[r - 1], B = rings[r], n = A.length;
      for (let i = 0; i < n; i++) { const j = (i + 1) % n, q = [A[i], A[j], B[j], B[i]]; this.face(q, normal(q[0], q[1], Math.hypot(B[j][0] - A[j][0], B[j][1] - A[j][1], B[j][2] - A[j][2]) > 1e-6 ? q[2] : q[3]), c, low, y0, y1); }
    }
    if (capTop) { const t = rings[rings.length - 1]; this.face(t, normal(t[0], t[1], t[2]), c); }
    if (capBottom) { const t = [...rings[0]].reverse(); this.face(t, normal(t[0], t[1], t[2]), c, low, y0, y1); }
    return this;
  }
  /** A keycap standing on y0: wider at the foot, soft edges on top. */
  key(cx, y0, cz, w, d, h, hex, { taper = 0.12, cut = 0.09, low = 0.7 } = {}) {
    const ring = (y, a, b, r) => [[-a + r, b], [a - r, b], [a, b - r], [a, -b + r], [a - r, -b], [-a + r, -b], [-a, -b + r], [-a, b - r]].map(([x, z]) => [cx + x, y, cz + z]);
    const t = Math.min(taper, w * 0.2, d * 0.2), e = Math.min(0.07, h * 0.3);
    return this.loft([ring(y0, w / 2, d / 2, cut), ring(y0 + h - e, w / 2 - t, d / 2 - t, cut), ring(y0 + h, w / 2 - t - e * 0.8, d / 2 - t - e * 0.8, cut * 0.8)], hex, { low });
  }
  /** Upright cylinder or cone. */
  cyl(cx, y0, y1, cz, r0, r1, hex, { sides = 12, low = 1, capBottom = false } = {}) {
    const ring = (y, r) => Array.from({ length: sides }, (_, i) => { const a = (-i / sides) * Math.PI * 2; return [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]; });
    return this.loft([ring(y0, r0), ring(y1, r1)], hex, { low, capBottom });
  }
  /** Lying cylinder along x, from x0 to x1: pencils and rods. */
  rod(x0, x1, cy, cz, r0, r1, hex, { sides = 6, turn = 0 } = {}) {
    const ring = (x, r) => Array.from({ length: sides }, (_, i) => { const a = (i / sides) * Math.PI * 2 + turn; return [x, cy + Math.cos(a) * r, cz + Math.sin(a) * r]; });
    return this.loft([ring(x0, r0), ring(x1, r1)], hex, { capBottom: true });
  }
  /** A coil spring from y0 to y1. */
  coil(cx, y0, y1, cz, radius, wire, turns, hex, { steps = 12, sides = 5 } = {}) {
    const n = Math.round(turns * steps), rings = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / steps) * Math.PI * 2, y = y0 + ((y1 - y0) * i) / n, ca = Math.cos(a), sa = Math.sin(a);
      rings.push(Array.from({ length: sides }, (_, k) => { const b = (k / sides) * Math.PI * 2, r = radius + Math.cos(b) * wire; return [cx + ca * r, y + Math.sin(b) * wire, cz - sa * r]; }));
    }
    return this.loft(rings, hex, { capTop: false });
  }
  /** A flat plate facing the viewer (+z). */
  sign(x0, x1, y0, y1, z, hex) { this.face([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], [0, 0, 1], rgb(hex)); return this; }
  geometry() {
    const g = new THREE.BufferGeometry(), count = this.p.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(count > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    return g;
  }
  mesh(material, { cast = true, receive = true } = {}) { const m = new THREE.Mesh(this.geometry(), material); m.castShadow = cast; m.receiveShadow = receive; return m; }
}

/** Splits scenery into slices along the level, so that what is off screen is not drawn. */
export class Slices {
  constructor(width = 22) { this.w = width; this.map = new Map(); }
  at(x) { const k = Math.floor(x / this.w); if (!this.map.has(k)) this.map.set(k, new Mesher()); return this.map.get(k); }
  addTo(group, material, options) { for (const m of this.map.values()) if (!m.empty) group.add(m.mesh(material, options)); }
}

// ---- materials shared by the whole game
// Deep below the path everything melts into one dark colour: `abyss` says from which height, and which colour.
export const abyss = { uAbyss: { value: new THREE.Vector3() }, uAbyssY: { value: -4 }, uAbyssDepth: { value: 5 } };
export const setAbyss = hex => { const c = new THREE.Color(hex), out = {}; c.getRGB(out, THREE.SRGBColorSpace); abyss.uAbyss.value.set(out.r, out.g, out.b); };
export function sunk(material) {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (sh, r) => {
    before?.call(material, sh, r); Object.assign(sh.uniforms, abyss);
    sh.vertexShader = `varying float vDeep;\n${sh.vertexShader}`.replace('#include <fog_vertex>', '#include <fog_vertex>\n vec4 deep = vec4(transformed, 1.0);\n #ifdef USE_INSTANCING\n deep = instanceMatrix * deep;\n #endif\n vDeep = (modelMatrix * deep).y;');
    sh.fragmentShader = `varying float vDeep;\nuniform vec3 uAbyss;\nuniform float uAbyssY;\nuniform float uAbyssDepth;\n${sh.fragmentShader}`
      .replace('#include <fog_fragment>', '#include <fog_fragment>\n gl_FragColor.rgb = mix(gl_FragColor.rgb, uAbyss, smoothstep(0.0, 1.0, (uAbyssY - vDeep) / uAbyssDepth));');
  };
  return material;
}
export const matte = sunk(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }));
export const gloss = sunk(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46 }));
export const glow = sunk(new THREE.MeshBasicMaterial({ vertexColors: true }));

// ---- letters on keys
let atlas = null;
const inks = new Map(), plates = new Map();
export function ink(hex) {
  if (!atlas) { atlas = new THREE.CanvasTexture(drawAtlas()); atlas.anisotropy = 4; }
  if (!inks.has(hex)) inks.set(hex, sunk(new THREE.MeshStandardMaterial({ color: hex, alphaMap: atlas, transparent: true, depthWrite: false, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 })));
  return inks.get(hex);
}
/** The same letters, but always bright: for signs. */
export function litInk(hex) { ink(hex); return new THREE.MeshBasicMaterial({ color: hex, alphaMap: atlas, transparent: true, depthWrite: false, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2 }); }
/** A letter lying flat (facing up), one unit tall. */
export function letterPlate(g) {
  if (!plates.has(g)) {
    const [i, j] = ATLAS[g] || ATLAS.dot, geo = new THREE.PlaneGeometry(1.6, 1.6), uv = geo.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (i + uv.getX(k)) / 8, 1 - (j + 1 - uv.getY(k)) / 8);
    geo.rotateX(-Math.PI / 2); plates.set(g, geo);
  }
  return plates.get(g);
}
export function letter(g, size, hex) { const m = new THREE.Mesh(letterPlate(g), ink(hex)); m.scale.setScalar(size); m.renderOrder = 2; return m; }

/** Many keycaps in one draw call, each with its own height, colour and letter. */
export class KeyField {
  constructor(list, { w = 0.95, d = 0.98, h = 0.55 } = {}) {        // list: [{ x, y, z, hex, g, inkHex }]
    this.list = list; this.group = new THREE.Group(); this.down = new Float32Array(list.length); this.want = new Float32Array(list.length); this.h = h;
    const cap = new Mesher().key(0, -h, 0, w, d, h, '#ffffff', { taper: 0.1, cut: 0.1, low: 0.55 }).geometry();
    this.caps = new THREE.InstancedMesh(cap, gloss, list.length); this.caps.castShadow = this.caps.receiveShadow = true;
    const plate = new THREE.PlaneGeometry(0.66, 0.66).rotateX(-Math.PI / 2), cells = new Float32Array(list.length * 2);
    list.forEach((k, i) => { const [a, b] = ATLAS[k.g] || ATLAS.dot; cells[i * 2] = a; cells[i * 2 + 1] = 7 - b; });
    plate.setAttribute('cell', new THREE.InstancedBufferAttribute(cells, 2));
    ink('#ffffff');
    const material = new THREE.MeshStandardMaterial({ alphaMap: atlas, transparent: true, depthWrite: false, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 });
    material.onBeforeCompile = sh => { sh.vertexShader = `attribute vec2 cell;\n${sh.vertexShader}`.replace('#include <uv_vertex>', '#include <uv_vertex>\n vAlphaMapUv = (vAlphaMapUv + cell) / 8.0;'); };
    this.marks = new THREE.InstancedMesh(plate, sunk(material), list.length); this.marks.receiveShadow = true; this.marks.renderOrder = 2;
    const c = new THREE.Color();
    list.forEach((k, i) => { this.place(i); this.caps.setColorAt(i, c.set(k.hex)); this.marks.setColorAt(i, c.set(k.inkHex)); });
    this.caps.frustumCulled = this.marks.frustumCulled = false;
    this.group.add(this.caps, this.marks);
  }
  place(i) {
    const k = this.list[i], y = k.y - this.down[i] * 0.14;
    KeyField.m.makeTranslation(k.x, y, k.z); this.caps.setMatrixAt(i, KeyField.m);
    KeyField.m.makeTranslation(k.x, y + 0.004, k.z); this.marks.setMatrixAt(i, KeyField.m);
  }
  update(dt) {
    let changed = false;
    for (let i = 0; i < this.list.length; i++) {
      const d = this.want[i] - this.down[i]; if (Math.abs(d) < 0.002) continue;
      this.down[i] += d * Math.min(1, dt * (d > 0 ? 40 : 14)); this.place(i); changed = true;
    }
    if (changed) this.caps.instanceMatrix.needsUpdate = this.marks.instanceMatrix.needsUpdate = true;
  }
}
KeyField.m = new THREE.Matrix4();
