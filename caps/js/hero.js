// Caps himself: the model from 3D Builds, brought to life by moving its real parts (head, eyes, pupils and the
// key on his back, which goes down like a real key while the button is held).
import * as THREE from '../vendor/three.module.min.js';
import { TUNE } from './physics.js';
import { skin } from './surface.js';
import MODEL from './caps-model.js';

/** How each of his colours feels: roughness, how far light goes into it, and how much light its edge catches from behind. */
const FEEL = { '#8ed1b9': [0.46, 0.34, 0.9], '#2c3642': [0.1, 0, 0.25], '#f4ecd8': [0.24, 0.16, 0.6], '#4d6c91': [0.32, 0, 0.8] };
const SCALE = 1000 / 70;                                   // one unit of the game is 70 mm of the printed Caps
const MM = 0.001;                                          // the model is in metres
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ease = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

/** A value on a spring: it overshoots a little and settles. */
class Spring {
  constructor(stiff, damp, at = 0) { this.k = stiff; this.d = damp; this.x = at; this.v = 0; }
  to(target, dt) { for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 240) { const h = Math.min(left, 1 / 240); this.v += ((target - this.x) * this.k - this.v * this.d) * h; this.x += this.v * h; } return this.x; }
  set(x) { this.x = x; this.v = 0; }
}

const ARRAYS = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array };
/** Reads the model as tools/build-model.mjs writes it: named nodes with plain meshes in flat colours, and nothing else. */
export function loadCaps() {
  const { buffer } = Uint8Array.from(atob(MODEL), c => c.charCodeAt(0)), size = new DataView(buffer).getUint32(12, true), bin = 28 + size;
  const { nodes, meshes, materials, accessors, bufferViews } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, size)));
  const list = i => { const a = accessors[i], per = a.type === 'VEC3' ? 3 : 1; return new THREE.BufferAttribute(new ARRAYS[a.componentType](buffer, bin + bufferViews[a.bufferView].byteOffset, a.count * per), per); };
  const paints = materials.map(({ name, pbrMetallicRoughness: p }) => { const m = new THREE.MeshStandardMaterial({ roughness: p.roughnessFactor, metalness: p.metallicFactor }); m.name = name; m.color.setRGB(...p.baseColorFactor.slice(0, 3)); return m; });
  const solid = p => { const g = new THREE.BufferGeometry(); g.setAttribute('position', list(p.attributes.POSITION)); g.setAttribute('normal', list(p.attributes.NORMAL)); g.setIndex(list(p.indices)); return new THREE.Mesh(g, paints[p.material]); };
  const build = i => {
    const n = nodes[i], o = new THREE.Group(); o.name = n.name;
    if (n.translation) o.position.fromArray(n.translation); if (n.rotation) o.quaternion.fromArray(n.rotation);
    if (n.mesh !== undefined) o.add(...meshes[n.mesh].primitives.map(solid)); if (n.children) o.add(...n.children.map(build)); return o;
  };
  return build(0);
}

export class Hero {
  constructor(model) {
    this.root = new THREE.Group(); this.lean = new THREE.Group(); this.squash = new THREE.Group(); this.turn = new THREE.Group();
    this.root.add(this.lean); this.lean.add(this.squash); this.squash.add(this.turn); this.turn.add(model);
    model.scale.setScalar(SCALE); model.position.z = 4 * MM * SCALE;
    const part = n => model.getObjectByName(n);
    this.body = part('body'); this.head = part('head'); this.shell = part('shell'); this.eyes = [part('eye_l'), part('eye_r')]; this.pupils = [part('pupil_l'), part('pupil_r')];
    this.rest = new Map([this.head, this.shell, ...this.eyes, ...this.pupils].map(o => [o, o.position.clone()]));
    this.press = new THREE.Vector3(0, 1, 0).applyQuaternion(this.shell.quaternion);   // the key slides along its own axis
    this.materials = new Set();
    model.traverse(o => { if (!o.isMesh) return; o.castShadow = true; o.receiveShadow = true; o.material.envMapIntensity = 1; this.materials.add(o.material); });
    for (const m of this.materials) { const [rough, soft, edge] = FEEL[m.name] || [0.5, 0, 0.6]; m.roughness = rough; skin(m, { soft, edge }); }
    this.key = [...this.materials].find(m => m.name === '#4d6c91');
    this.duck = new Spring(420, 30); this.down = new Spring(900, 26); this.tall = new Spring(520, 17, 1); this.bob = new Spring(260, 11); this.pitch = new Spring(190, 20); this.yaw = new Spring(90, 17, 1.12); this.nod = new Spring(170, 12); this.size = new Spring(330, 19, 1);
    this.step = 0; this.blink = 2; this.look = { x: 0.3, y: 0, tx: 0.3, ty: 0, wait: 1 }; this.time = 0; this.glow = 0;
  }

  /** Puts him back in his resting pose, popping in from nothing. */
  appear() { this.root.scale.setScalar(1); this.size.set(0.05); this.tall.set(1); this.duck.set(0); this.down.set(0); this.pitch.set(0); this.nod.set(0); this.bob.set(0); this.spin = 0; this.squash.visible = true; }

  jumped(power) { this.down.v = 34 + 20 * power; this.tall.v = 7 + 5 * power; this.nod.v = -5; }
  landed(impact) { this.tall.v = -clamp(impact * 0.62, 1.5, 10); this.nod.v = clamp(impact * 0.35, 1, 5); this.down.v = clamp(impact, 3, 16); }
  bounced() { this.tall.x = 0.62; this.tall.v = 9; this.down.v = 30; }
  bumped() { this.nod.v = 8; this.tall.v = -3; }
  cheer() { this.tall.v = 6; this.down.v = 20; }

  /**
   * pose: { x, y, vx, vy, ground, hold, charge, crouched, roofed, climb, wall, boost, dead, deadFor, yaw, lookAt, calm }
   */
  update(dt, p) {
    this.time += dt; const calm = p.calm ? 0.35 : 1;
    this.root.position.set(p.x, p.y, 0);

    // ---- ducking, and the key on his back going down
    const duck = p.dead ? 1 : p.crouched ? (p.roofed ? 1 : 0.62 + 0.38 * p.charge) : 0;
    this.duck.to(duck, dt); this.down.to(p.dead ? 0.8 : p.hold ? 0.42 + 0.58 * p.charge : 0, dt);
    const d = clamp(this.duck.x, -0.25, 1.12), k = clamp(this.down.x, -0.5, 1.1);

    // ---- squash and stretch, and leaning with the jump
    let tall = p.dead === 'stamp' ? 0.16 : p.dead === 'cat' ? 0.5 : p.ground ? 1 - 0.13 * (p.hold ? p.charge : 0) : clamp(1 + p.vy * 0.012, 0.9, 1.16);
    this.tall.to(tall, dt); tall = clamp(this.tall.x, 0.14, 1.4);
    const wide = 1 / Math.sqrt(Math.max(0.3, tall)), size = Math.max(0.001, this.size.to(p.dead === 'salt' ? clamp(1 - (p.deadFor - 0.18) * 3.2, 0, 1) : 1, dt));
    this.squash.scale.set(size * wide, size * tall, size * wide);
    const pitch = p.climb ? 0.62 : p.ground ? 0 : p.dead === 'fall' ? -0.9 : clamp(p.vy * 0.045, -0.5, 0.5);
    this.pitch.to(pitch, dt); this.lean.rotation.z = this.pitch.x + (this.spin || 0);
    this.lean.position.y = 0.45 * (1 - Math.cos(this.pitch.x)); this.lean.position.x = 0.35 * Math.sin(this.pitch.x) * (p.ground ? 0 : 1);

    // ---- crawling: he stretches and gathers, one ripple after another
    const going = p.ground && !p.dead ? clamp(p.vx / TUNE.run, 0, 1.7) : 0; this.step += p.vx * dt * 3.1 * (p.ground ? 1 : 0);
    const wave = Math.sin(this.step), ripple = going * calm;
    this.body.scale.set(1, 1 - 0.03 * wave * ripple, 1 + 0.055 * wave * ripple);
    this.turn.position.y = Math.abs(Math.sin(this.step / 2)) * 0.035 * ripple;

    // ---- where he looks: ahead and a little towards us
    const look = this.look; look.wait -= dt;
    if (p.lookAt) { look.tx = p.lookAt.x; look.ty = p.lookAt.y; look.wait = 0.4; } else if (look.wait <= 0) { look.wait = 0.8 + Math.random() * 2; look.tx = p.vx > 1 ? 0.35 + Math.random() * 0.4 : Math.random() * 1.8 - 0.9; look.ty = Math.random() * 0.7 - 0.25; }
    const ty = p.ground || p.climb ? look.ty : clamp(p.vy * 0.12, -1, 1);
    look.x = ease(look.x, look.tx, 12, dt); look.y = ease(look.y, ty, 12, dt);
    this.turn.rotation.y = this.yaw.to(p.yaw ?? 1.12, dt);
    this.nod.to(p.climb ? -0.35 : p.ground ? 0 : clamp(-p.vy * 0.02, -0.25, 0.3), dt);
    const idle = Math.sin(this.time * 2.1) * (1 - Math.min(1, going)) * calm;
    this.head.rotation.set(clamp(this.nod.x, -0.6, 0.6) * 0.8 + 0.02 * idle, -look.x * 0.16 - 0.16, 0.03 * wave * ripple);
    const h = this.rest.get(this.head); this.head.position.set(h.x, h.y + (-20 * d + 1.2 * wave * ripple + 0.9 * idle) * MM, h.z + (2.5 * d + 1.6 * wave * ripple) * MM);
    const s = this.rest.get(this.shell); this.shell.position.copy(s).addScaledVector(this.press, (-13 * k + 0.5 * idle) * MM);

    // ---- eyes: they lag behind the head, blink, and shut tight when something hits him
    this.blink -= dt; if (this.blink < -0.13) this.blink = 1.6 + Math.random() * 3.4;
    const shut = p.dead ? 0.12 : this.blink < 0 ? 0.12 : 1, wide2 = p.charge > 0.05 && p.hold ? 1 + 0.12 * p.charge : 1;
    this.bob.to(clamp(-p.vy * 0.016, -0.22, 0.22), dt);
    this.eyes.forEach((e, i) => {
      const r = this.rest.get(e), side = i ? 1 : -1;
      e.position.set(r.x, r.y - 5.5 * clamp(d, 0, 1) * MM, r.z); e.rotation.set(this.bob.x + 0.05 * wave * ripple, 0, side * 0.03 * wave * ripple);
      const q = this.pupils[i], o = this.rest.get(q);
      q.scale.y = ease(q.scale.y, shut * wide2, 38, dt); q.scale.x = ease(q.scale.x, wide2, 20, dt);
      q.position.set(o.x + look.x * 2.1 * MM, o.y + (look.y * 1.7 + 9 * (1 - q.scale.y)) * MM, o.z);
    });
    this.glow = ease(this.glow, p.hold ? p.charge : 0, 14, dt);
    if (this.key) { this.key.emissive.set('#5c8fd0'); this.key.emissiveIntensity = this.glow * 0.42 + (p.boost > 0 ? 0.35 : 0); }
  }
}
