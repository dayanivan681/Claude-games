// Small effects shared by every level: light spots, flying bits, the dotted jump guide and Caps' trail.
// Each one is a single draw call however many pieces it has.
import * as THREE from '../vendor/three.module.min.js';
import { Mesher, matte } from './kit.js';

/**
 * A texture that only says how solid each point is, for `alphaMap`: draw in white on its black ground.
 * (A canvas with see-through parts used as a colour comes out speckled in Safari.)
 */
export const stencil = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillRect(0, 0, w, h); draw(g, w, h); return new THREE.CanvasTexture(c); };
let spot = null;
/** A soft round spot, white in the middle. */
export const spotTexture = () => (spot ||= stencil(128, 128, (g, w) => {
  const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.55)'); r.addColorStop(0.6, 'rgba(255,255,255,.13)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, w, w);
}));
export function glowSprite(hex, size, opacity = 0.6) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ alphaMap: spotTexture(), color: hex, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  s.scale.setScalar(size); return s;
}
/** The same glow lying flat, parallel to what it sits behind, so that it never cuts through it. */
export function glowDisc(hex, size, opacity = 0.6) { const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ alphaMap: spotTexture(), color: hex, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); return m; }
/** What moves by itself in the shaders goes by this clock (the stage sets it). */
export const clock = { uNow: { value: 0 } };
/** Light you can see in the air: bright where it comes from, and with dust that drifts across it. */
export function beam(hex, w, h, opacity) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({
    uniforms: { ...clock, uHue: { value: new THREE.Color(hex).multiplyScalar(opacity * 1.6) }, uWide: { value: w / h } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform vec3 uHue; uniform float uNow, uWide;${NOISE}
      void main() {
        float side = pow(max(sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265), 0.0), 1.5), fall = smoothstep(0.0, 0.75, vUv.y) * smoothstep(1.0, 0.86, vUv.y); vec2 p = vec2((vUv.x - 0.5) * uWide, vUv.y) * 7.0;
        float air = 0.55 * mist(p + vec2(uNow * 0.11, uNow * 0.05)) + 0.45 * mist(p * 2.3 - vec2(uNow * 0.07, uNow * 0.13)), rays = 0.72 + 0.28 * sin(vUv.x * 23.0 + sin(uNow * 0.21) * 2.0) * sin(vUv.x * 9.0 - uNow * 0.13);
        gl_FragColor = vec4(uHue * side * fall * rays * (0.45 + 0.9 * air), 1.0);
      }`,
  }));
  m.renderOrder = 4; return m;
}
/** Little lamps on a wire that hangs from one hook to the next: [[x, y], ...]. They come out as soft discs in the background. */
export function fairy(m, light, hooks, z, hues, { drop = 1.3, parts = 7, size = 0.13, power = 5 } = {}) {
  let n = 0;
  for (let h = 1; h < hooks.length; h++) {
    const [ax, ay] = hooks[h - 1], [bx, by] = hooks[h], p = i => { const f = i / parts; return [ax + (bx - ax) * f, ay + (by - ay) * f - Math.sin(f * Math.PI) * drop]; }, q = m(ax);
    for (let i = 0; i < parts; i++) {
      const [x0, y0] = p(i), [x1, y1] = p(i + 1); q.within({ x: x0, y: y0, z, rz: Math.atan2(y1 - y0, x1 - x0) }, () => q.brick(0, Math.hypot(x1 - x0, y1 - y0), -0.03, 0.03, -0.03, 0.03, '#2a1a22'));
      const [x, y] = p(i + 0.5), s = size, c = hues[n++ % hues.length]; light.sign(x - s, x + s, y - s * 2.4, y - s * 0.3, z + s, c, power); light.sign(x - s * 0.5, x + s * 0.5, y - s * 2.9, y - s * 2.4, z + s, c, power * 0.7);
    }
  }
}
/** The soft shadow right under him: it tells where he will land. */
export function footShadow() {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ alphaMap: spotTexture(), color: '#000', transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
  m.renderOrder = 3; return m;
}

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler(), C = new THREE.Color();

const NOISE = /* glsl */`
      float dice(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float mist(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(dice(i), dice(i + vec2(1.0, 0.0)), f.x), mix(dice(i + vec2(0.0, 1.0)), dice(i + vec2(1.0, 1.0)), f.x), f.y); }`;
/**
 * Soft things that are born, grow and fade: dust (it covers), sparks (they add light) and rings that open on the ground.
 * They are all in one draw call: the colour comes already multiplied, and how much it covers is told apart.
 */
export class Puffs {
  constructor(n = 150) {
    this.n = n; this.next = 0; this.busy = false; this.list = Array.from({ length: n }, () => ({ life: 0 })); const g = new THREE.InstancedBufferGeometry(), each = (name, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = n; this.at = each('at', 4); this.hue = each('hue', 4); this.way = each('way', 4);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 at, hue, way; varying vec2 vAt; varying vec4 vHue; varying vec2 vWay;
        void main() { vAt = position.xy; vHue = hue; vWay = way.xy; vec2 q = vec2(position.x * way.z, position.y) * at.w; float c = cos(way.w), s = sin(way.w); q = vec2(q.x * c - q.y * s, q.x * s + q.y * c);
          vec4 p = way.x > 1.5 ? viewMatrix * vec4(at.xyz + vec3(q.x, 0.0, -q.y), 1.0) : viewMatrix * vec4(at.xyz, 1.0) + vec4(q, 0.0, 0.0); gl_Position = projectionMatrix * p; }`,
      fragmentShader: `varying vec2 vAt; varying vec4 vHue; varying vec2 vWay;${NOISE}
        void main() { float r = length(vAt), a; if (r > 1.0) discard;
          if (vWay.x > 1.5) { a = smoothstep(0.5, 0.88, r) * smoothstep(1.0, 0.92, r) * vHue.a; gl_FragColor = vec4(vHue.rgb * a, a * 0.25); }
          else if (vWay.x > 0.5) { a = (exp(-r * r * 18.0) + 0.16 * (1.0 - r) * (1.0 - r)) * vHue.a; gl_FragColor = vec4(vHue.rgb * a, 0.0); }
          else { a = smoothstep(1.0, 0.15, r + (mist(vAt * 1.7 + vWay.y * 40.0) - 0.4) * 0.8) * vHue.a; gl_FragColor = vec4(vHue.rgb * (0.86 + 0.3 * vAt.y) * a, a); } }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.clear();
  }
  clear() { this.list.forEach((b, i) => { b.life = 0; this.at.setW(i, 0); this.hue.setW(i, 0); }); this.at.needsUpdate = this.hue.needsUpdate = true; this.mesh.visible = this.busy = false; }
  add(o) {
    const b = this.list[this.next]; Object.assign(b, { vx: 0, vy: 0, vz: 0, drag: 3, gravity: 0, kind: 0, long: 1, turn: 0, alpha: 0.5, from: 0.2, to: 0.6, rise: 0.12 }, o); b.max = b.life; C.set(b.hex).multiplyScalar(b.power || 1);
    this.hue.setXYZW(this.next, C.r, C.g, C.b, 0); this.way.setXYZW(this.next, b.kind, Math.random(), b.long, b.turn); this.way.needsUpdate = true; this.next = (this.next + 1) % this.n; this.mesh.visible = this.busy = true;
  }
  /** Dust that parts to both sides from where he touches the ground. */
  dust({ x, y, z = 0, count = 6, hex, spread = 2, up = 0.7, size = 0.42, alpha = 0.4, life = 0.6, push = 0 }) {
    for (let i = 0; i < count; i++) { const s = i % 2 ? 1 : -1, v = 0.35 + Math.random() * 0.75; this.add({ x: x + s * 0.2, y: y + 0.08, z: z + (Math.random() - 0.4) * 0.9, vx: s * v * spread + push, vy: up * (0.3 + Math.random()), vz: (Math.random() - 0.3) * 0.8, drag: 4.2, from: size * 0.35, to: size * (0.8 + Math.random() * 0.7), alpha: alpha * (0.6 + Math.random() * 0.5), life: life * (0.7 + Math.random() * 0.6), hex }); }
  }
  /** Sparks: points of light that shoot out and go out. */
  sparks({ x, y, z = 0.2, count = 10, hex, power = 3, speed = 5, up = 1, size = 0.16, life = 0.5, gravity = 6, push = 0, drag = 3 }) {
    for (let i = 0; i < count; i++) { const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.7), vx = Math.cos(a) * v + push, vy = Math.sin(a) * v + up; this.add({ kind: 1, x, y, z: z + (Math.random() - 0.5) * 0.5, vx, vy, drag, gravity, from: size * (0.7 + Math.random() * 0.9), to: size * 0.3, alpha: 1, rise: 0.02, life: life * (0.5 + Math.random() * 0.8), hex: Array.isArray(hex) ? hex[i % hex.length] : hex, power, long: push ? 3.2 : 1 }); }
  }
  ring({ x, y, z = 0, hex, power = 1, to = 1.6, alpha = 0.5, life = 0.42 }) { this.add({ kind: 2, x, y: y + 0.03, z, from: 0.25, to, alpha, rise: 0.02, life, hex, power }); }
  update(dt) {
    if (!this.busy) return; this.busy = false;
    for (let i = 0; i < this.n; i++) {
      const b = this.list[i]; if (b.life <= 0) continue; b.life -= dt; if (b.life <= 0) { this.at.setW(i, 0); this.hue.setW(i, 0); continue; }
      const q = Math.exp(-b.drag * dt), t = 1 - b.life / b.max, open = 1 - (1 - t) * (1 - t); b.vx *= q; b.vy = b.vy * q - b.gravity * dt; b.vz *= q; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      this.at.setXYZW(i, b.x, b.y, b.z, b.from + (b.to - b.from) * open); this.hue.setW(i, b.alpha * Math.min(1, t / b.rise) * (1 - t) ** 1.4); this.busy = true;
    }
    this.at.needsUpdate = this.hue.needsUpdate = true; this.mesh.visible = this.busy;
  }
}

/** Little cubes that fly about, or paper that flutters down if they are `flat`. */
export class Bits {
  constructor(n = 230) {
    this.n = n; this.next = 0; this.list = Array.from({ length: n }, () => ({ life: 0 }));
    this.mesh = new THREE.InstancedMesh(new Mesher().box(-0.5, 0.5, -0.5, 0.5, -0.5, 0.5, '#ffffff', { bevel: 0.14 }).geometry(), matte, n);
    this.mesh.frustumCulled = false; for (let i = 0; i < n; i++) this.mesh.setColorAt(i, C.set('#ffffff')); this.clear();
  }
  clear() { M.makeScale(0, 0, 0); for (let i = 0; i < this.n; i++) { this.list[i].life = 0; this.mesh.setMatrixAt(i, M); } this.mesh.instanceMatrix.needsUpdate = true; this.busy = false; }
  /** count bits from (x, y, z): `spread` is how fast they part, `up` a push upwards. */
  burst({ x, y, z = 0, count = 10, colors, size = 0.16, spread = 3, up = 3, life = 0.7, gravity = 14, wide = 0.2, push = 0, flat = false }) {
    for (let k = 0; k < count; k++) {
      const b = this.list[this.next], a = Math.random() * Math.PI * 2, v = spread * (0.35 + Math.random() * 0.65);
      Object.assign(b, { x: x + (Math.random() - 0.5) * wide * 2, y: y + Math.random() * wide, z: z + (Math.random() - 0.5) * wide * 2, vx: Math.cos(a) * v + push, vy: up * (0.4 + Math.random() * 0.8), vz: Math.sin(a) * v * 0.7, life: life * (0.6 + Math.random() * 0.6), size: size * (0.55 + Math.random() * 0.8), gravity, flat, spin: (Math.random() - 0.5) * 16, turn: Math.random() * 6 });
      b.max = b.life; this.mesh.setColorAt(this.next, C.set(colors[Math.floor(Math.random() * colors.length)])); this.next = (this.next + 1) % this.n;
    }
    this.mesh.instanceColor.needsUpdate = true; this.busy = true;
  }
  update(dt) {
    if (!this.busy) return;
    this.busy = false;
    for (let i = 0; i < this.n; i++) {
      const b = this.list[i]; if (b.life <= 0) continue;
      b.life -= dt; b.vy -= b.gravity * dt; if (b.flat) { const q = Math.exp(-2.2 * dt); b.vx *= q; b.vz *= q; b.vy = Math.max(b.vy, -2.4 - Math.sin(b.turn * 0.6) * 0.9); b.x += Math.cos(b.turn * 0.6) * 1.1 * dt; } b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.turn += b.spin * dt;
      const k = b.life > 0 ? b.size * Math.min(1, (b.life / b.max) * 2.2) : 0;
      M.compose(P.set(b.x, b.y, b.z), Q.setFromEuler(E.set(b.turn, b.turn * 0.7, 0)), b.flat ? S.set(k * 1.3, k * 0.14, k * 0.8) : S.setScalar(k)); this.mesh.setMatrixAt(i, M); this.busy = true;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** The dotted line that shows where he would jump if he let go now. */
export class Guide {
  constructor(n = 30) {
    this.n = n; this.show = 0;
    this.mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.5, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.92, depthFunc: THREE.AlwaysDepth, fog: false }), n);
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

/** The shiny line a snail leaves behind: a wet ribbon with uneven edges that dries up from its far end. */
export class Trail {
  constructor(hex, n = 72) {
    this.n = n; this.list = []; this.open = false; this.hue = new THREE.Color(hex); const g = new THREE.BufferGeometry(), put = name => { const a = new THREE.BufferAttribute(new Float32Array(n * 6), 3); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
    this.at = put('position'); this.way = put('way'); this.order = new THREE.BufferAttribute(new Uint16Array(n * 6), 1); this.order.setUsage(THREE.DynamicDrawUsage); g.setIndex(this.order);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...clock, uHue: { value: this.hue } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'attribute vec3 way; varying vec3 vWay; void main() { vWay = way; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vWay; uniform vec3 uHue; uniform float uNow;${NOISE}
        void main() {
          float n = mist(vec2(vWay.x * 2.4, vWay.y * 0.9 + 7.0)), wet = smoothstep(1.0, 0.5, abs(vWay.y) + (n - 0.5) * 0.9) * vWay.z, streak = exp(-pow((vWay.y + 0.3 + (n - 0.5) * 0.5) * 4.6, 2.0));
          float glint = smoothstep(0.66, 0.9, mist(vec2(vWay.x * 6.0 + sin(uNow * 0.7) * 0.4, vWay.y * 2.6))); gl_FragColor = vec4(uHue * wet * (0.22 + 0.32 * streak + 0.55 * glint), wet * 0.4);
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.clear();
  }
  clear() { this.list.length = 0; this.open = false; this.mesh.visible = false; }
  update(dt, x, y, on) {
    const l = this.list, life = 2.6; for (const p of l) p.life -= dt; while (l.length && l[0].life <= 0) l.shift();
    if (on) {                                                // its last point goes with him; every so often it stays there and a new one is born
      const a = l[l.length - 1], b = l[l.length - 2]; if (!a || !b || !this.open || Math.abs(a.y - y) > 0.04) l.push({ x, y, life, join: false }, { x, y, life, join: true });
      else { a.x = x; a.life = life; if (Math.abs(x - b.x) > 0.3) l.push({ x, y, life, join: true }); } while (l.length > this.n) l.shift();
    }
    this.open = on; let q = 0;
    l.forEach((p, i) => { const w = 0.27 * Math.min(1, 0.35 + p.life / 1.5), fade = Math.min(1, p.life / 1.5); for (const k of [0, 1]) { this.at.setXYZ(i * 2 + k, p.x, p.y + 0.012, k ? w : -w); this.way.setXYZ(i * 2 + k, p.x, k ? 1 : -1, fade); } if (i && p.join) { const v = i * 2; [v - 2, v - 1, v, v, v - 1, v + 1].forEach((e, o) => this.order.setX(q * 6 + o, e)); q++; } });
    this.mesh.visible = q > 0; this.mesh.geometry.setDrawRange(0, q * 6); this.at.needsUpdate = this.way.needsUpdate = this.order.needsUpdate = true;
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
