// Small effects shared by every level: light spots, flying bits, the dotted jump guide and Caps' trail.
// Each one is a single draw call however many pieces it has.
import * as THREE from '../vendor/three.module.min.js';
import { Mesher, matte } from './kit.js';

/**
 * A texture that only says how solid each point is, for `alphaMap`: draw in white on its black ground.
 * (A canvas with see-through parts used as a colour comes out speckled in Safari.)
 */
export const stencil = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillRect(0, 0, w, h); draw(g, w, h); return new THREE.CanvasTexture(c); };
let spot = null, fade = null;
/** A soft round spot, white in the middle. */
export const spotTexture = () => (spot ||= stencil(128, 128, (g, w) => {
  const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.55)'); r.addColorStop(0.6, 'rgba(255,255,255,.13)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, w, w);
}));
/** Bright near the top, nothing at the bottom, soft at the sides: beams of light. */
export const beamTexture = () => (fade ||= stencil(64, 128, (g, w, h) => {
  for (let x = 0; x < w; x++) { const a = Math.sin(((x + 0.5) / w) * Math.PI) ** 1.4, r = g.createLinearGradient(0, 0, 0, h); r.addColorStop(0, 'rgba(255,255,255,0)'); r.addColorStop(0.16, `rgba(255,255,255,${a})`); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(x, 0, 1, h); }
}));

export function glowSprite(hex, size, opacity = 0.6) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ alphaMap: spotTexture(), color: hex, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  s.scale.setScalar(size); return s;
}
/** The same glow lying flat, parallel to what it sits behind, so that it never cuts through it. */
export function glowDisc(hex, size, opacity = 0.6) { const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ alphaMap: spotTexture(), color: hex, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); return m; }
export function beam(hex, w, h, opacity) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ alphaMap: beamTexture(), color: hex, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }));
  m.renderOrder = 4; return m;
}
/** The soft shadow right under him: it tells where he will land. */
export function footShadow() {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ alphaMap: spotTexture(), color: '#000', transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
  m.renderOrder = 3; return m;
}

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler(), C = new THREE.Color();

/** Little cubes that fly about. */
export class Bits {
  constructor(n = 170) {
    this.n = n; this.next = 0; this.list = Array.from({ length: n }, () => ({ life: 0 }));
    this.mesh = new THREE.InstancedMesh(new Mesher().box(-0.5, 0.5, -0.5, 0.5, -0.5, 0.5, '#ffffff', { bevel: 0.14 }).geometry(), matte, n);
    this.mesh.frustumCulled = false; for (let i = 0; i < n; i++) this.mesh.setColorAt(i, C.set('#ffffff')); this.clear();
  }
  clear() { M.makeScale(0, 0, 0); for (let i = 0; i < this.n; i++) { this.list[i].life = 0; this.mesh.setMatrixAt(i, M); } this.mesh.instanceMatrix.needsUpdate = true; this.busy = false; }
  /** count bits from (x, y, z): `spread` is how fast they part, `up` a push upwards. */
  burst({ x, y, z = 0, count = 10, colors, size = 0.16, spread = 3, up = 3, life = 0.7, gravity = 14, wide = 0.2, push = 0 }) {
    for (let k = 0; k < count; k++) {
      const b = this.list[this.next], a = Math.random() * Math.PI * 2, v = spread * (0.35 + Math.random() * 0.65);
      Object.assign(b, { x: x + (Math.random() - 0.5) * wide * 2, y: y + Math.random() * wide, z: z + (Math.random() - 0.5) * wide * 2, vx: Math.cos(a) * v + push, vy: up * (0.4 + Math.random() * 0.8), vz: Math.sin(a) * v * 0.7, life: life * (0.6 + Math.random() * 0.6), size: size * (0.55 + Math.random() * 0.8), gravity, spin: (Math.random() - 0.5) * 16, turn: Math.random() * 6 });
      b.max = b.life; this.mesh.setColorAt(this.next, C.set(colors[Math.floor(Math.random() * colors.length)])); this.next = (this.next + 1) % this.n;
    }
    this.mesh.instanceColor.needsUpdate = true; this.busy = true;
  }
  update(dt) {
    if (!this.busy) return;
    this.busy = false;
    for (let i = 0; i < this.n; i++) {
      const b = this.list[i]; if (b.life <= 0) continue;
      b.life -= dt; b.vy -= b.gravity * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.turn += b.spin * dt;
      const k = b.life > 0 ? b.size * Math.min(1, (b.life / b.max) * 2.2) : 0;
      M.compose(P.set(b.x, b.y, b.z), Q.setFromEuler(E.set(b.turn, b.turn * 0.7, 0)), S.setScalar(k)); this.mesh.setMatrixAt(i, M); this.busy = true;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** The dotted line that shows where he would jump if he let go now. */
export class Guide {
  constructor(n = 30) {
    this.n = n; this.show = 0;
    this.mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.5, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthTest: false, depthWrite: false, fog: false }), n);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 8; for (let i = 0; i < n; i++) this.mesh.setColorAt(i, C.set('#fff')); this.mesh.visible = false;
  }
  set(points, dt, good = '#fff6e4', bad = '#ff8a6b') {
    this.show += ((points ? 1 : 0) - this.show) * Math.min(1, dt * (points ? 9 : 16));
    if (points) this.points = points;
    this.mesh.visible = this.show > 0.02 && !!this.points; if (!this.mesh.visible) return;
    const list = this.points, last = list[list.length - 1];
    for (let i = 0; i < this.n; i++) {
      const p = i < list.length ? list[i] : null, k = p ? (p.end ? 0.3 : 0.135 * (1 - (0.45 * i) / list.length)) * this.show : 0;
      M.makeScale(k, p && p.end ? k * 0.55 : k, k); if (p) M.setPosition(p.x, p.y + (p.end ? 0.1 : 0.5 * (1 - i / list.length) + 0.1), 0.1);
      this.mesh.setMatrixAt(i, M); if (p) this.mesh.setColorAt(i, C.set(last.bad ? bad : good));
    }
    this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor.needsUpdate = true;
  }
}

/** The shiny line a snail leaves behind. */
export class Trail {
  constructor(hex, n = 90) {
    this.n = n; this.next = 0; this.last = null; this.list = Array.from({ length: n }, () => ({ life: 0 }));
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.4, 0.5).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: hex, roughness: 0.15, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, emissive: hex, emissiveIntensity: 0.18 }), n);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.clear();
  }
  clear() { M.makeScale(0, 0, 0); this.last = null; for (let i = 0; i < this.n; i++) { this.list[i].life = 0; this.mesh.setMatrixAt(i, M); } this.mesh.instanceMatrix.needsUpdate = true; }
  update(dt, x, y, on) {
    if (on && (this.last === null || Math.abs(x - this.last) > 0.36)) { this.last = x; Object.assign(this.list[this.next], { x, y, life: 2.6, w: 0.8 + Math.random() * 0.4 }); this.next = (this.next + 1) % this.n; }
    if (!on) this.last = null;
    for (let i = 0; i < this.n; i++) {
      const b = this.list[i]; if (b.life <= 0) continue; b.life -= dt;
      M.makeScale(1, 1, b.life > 0 ? b.w * Math.min(1, b.life / 1.4) : 0); M.setPosition(b.x, b.y + 0.012, 0); this.mesh.setMatrixAt(i, M);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Dust hanging in the light, always around the camera. */
export class Motes {
  constructor(n = 70) {
    this.box = [40, 26, 16]; const at = new Float32Array(n * 3); this.speed = [];
    for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) at[i * 3 + k] = (Math.random() - 0.5) * this.box[k]; this.speed.push([0.1 + Math.random() * 0.25, (Math.random() - 0.4) * 0.2]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(at, 3));
    this.mesh = new THREE.Points(g, new THREE.PointsMaterial({ alphaMap: spotTexture(), size: 0.17, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); this.mesh.frustumCulled = false;
  }
  update(dt, x, y) {
    const a = this.mesh.geometry.attributes.position, wrap = (v, mid, size) => mid + ((((v - mid + size / 2) % size) + size) % size) - size / 2;
    for (let i = 0; i < a.count; i++) { a.setXYZ(i, wrap(a.getX(i) + this.speed[i][0] * dt, x, this.box[0]), wrap(a.getY(i) + this.speed[i][1] * dt, y, this.box[1]), a.getZ(i)); }
    a.needsUpdate = true;
  }
}
