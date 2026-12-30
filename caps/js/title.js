// The title: Caps walks along a shelf under four big keys. The game's one button already works here,
// and a good jump switches a key on.
import * as THREE from '../vendor/three.module.min.js';
import { Mesher, shade, gloss, letterPlate, litInk } from './kit.js';
import { drawWords } from './glyphs.js';
import { index, TICK, TUNE } from './physics.js';
import { PLACES, BOOKS, standingBook, lyingBook, plant } from './scene.js';
import { glowSprite, stencil } from './fx.js';

const WOOD = ['#a4674a', '#cf9058', '#b5806a', '#b8703f'], KEY = '#4d6c91', UNDER = 3.0, BIG = 1.32, TALL = 1.2 * BIG;

export class Title {
  constructor(stage, world, noise) {
    this.room = 0.78;
    const w = index({ n: world * 4, title: true, world, solids: [{ id: 0, x0: -9, x1: 9, y0: -30, y1: 0, kind: 'block', lift: null, sink: -1 }], hazards: [], pads: [], letters: [], checks: [], tips: [], goal: { x: 99, y: 0 }, chase: null });
    Object.assign(this, { stage, noise, x: -1.6, y: 0, vx: 1.5, vy: 0, dir: 1, hold: false, charge: 0, ground: true, stop: 0, squeeze: 0, acc: 0, lit: 0, jumps: 0, power: 0 });
    const kit = stage.begin(w), { solid, rnd } = kit; PLACES[world](kit, { x0: -9, x1: 9, y1: 0 }, { x0: -9, x1: 9, y1: 0 });
    stage.letters = []; stage.lights = []; stage.goal = { set() {}, update() {} };
    // the shelf, with the rest of the title on its edge
    const m = solid.at(0), wood = WOOD[world];
    m.box(-10.5, 10.5, -0.42, 0, -2.6, 1.6, wood, { bevel: 0.08 }).box(-10.4, 10.4, -1.62, -0.36, 1.0, 1.42, shade(wood, 0.86), { bevel: 0.07 }).box(-10, 10, -3.4, -0.4, -2.5, -2.1, shade(wood, 0.55), { bevel: 0.05 });
    for (const x of [-7.6, 7.6]) m.box(x - 0.2, x + 0.2, -3.8, -0.4, -2.1, 0.8, shade(wood, 0.7), { bevel: 0.06 });
    let bx = -9.4; while (bx < -4.7) { const bw = 0.5 + rnd() * 0.42; standingBook(m, bx, bx + bw, 0, 2.6 + rnd() * 1.2, -2.2, 0.55 + rnd() * 0.2, rnd.pick(BOOKS), rnd); bx += bw; }
    lyingBook(m, 4.75, 7.75, 0, 0.62, -1.9, 0.7, '#94405a', true); lyingBook(m, 5.05, 7.5, 0.63, 1.12, -1.7, 0.6, '#dba24b', true); plant(m, 6.1, 1.13, -0.5, 0.95, rnd);
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 0.825), new THREE.MeshBasicMaterial({ alphaMap: words('vuelve a casa'), color: '#fbf1dc', transparent: true, toneMapped: false })); plaque.position.set(0, -0.99, 1.43); stage.level.add(plaque);
    // the four keys, on a bar that stands on the shelf
    m.box(-3.92, 3.92, UNDER + 0.02, UNDER + 2.02, -0.95, -0.05, '#e6d2ba', { bevel: 0.14 }); for (const x of [-3.3, 3.3]) m.box(x - 0.15, x + 0.15, -0.05, UNDER + 0.3, -1.25, -0.9, '#c7ae90', { bevel: 0.05 });
    const lit = litInk('#fff3dc'); this.keys = [...'CAPS'].map((ch, i) => {
      const g = new THREE.Group(), x = (i - 1.5) * 1.87, cap = new Mesher().key(0, 0, 0, 1.76, 1.76, 0.55, '#ffffff', { taper: 0.17, cut: 0.16, low: 0.66 }).mesh(gloss.clone()), mark = new THREE.Mesh(letterPlate(ch), lit), halo = glowSprite('#ffb08f', 4.6, 0);
      cap.material.onBeforeCompile = gloss.onBeforeCompile; cap.material.color.set(KEY); mark.scale.setScalar(1.2); mark.renderOrder = 2; mark.position.y = 0.556; g.add(cap, mark); g.rotation.x = Math.PI / 2; g.position.set(x, UNDER + 1.02, -0.05); halo.position.set(x, UNDER + 1.02, 0.9); stage.level.add(g, halo);
      return { g, cap, halo, x, on: false, push: 0, v: 0, k: 0 };
    });
    stage.finish(kit); stage.warm();
  }
  press(on) { if (on === this.hold) return; this.hold = on; if (on) this.charge = 0; else if (this.ground) { this.vy = Math.sqrt(2 * TUNE.gravity * (TUNE.hopLow + (TUNE.hopHigh - TUNE.hopLow) * this.charge)); this.ground = false; this.jumps++; this.power = this.charge; this.stage.flash = 1; this.hero.jumped(this.charge); this.noise('jump', this.charge); } }
  update(dt, hero) {
    this.hero = hero; const stage = this.stage; this.acc += dt;
    while (this.acc > TICK) {
      this.acc -= TICK; if (this.hold) this.charge = Math.min(1, this.charge + TICK / TUNE.charge);
      this.stop -= TICK; if (this.stop < -5) this.stop = 1 + Math.random() * 1.6;
      const want = this.stop > 0 && this.ground && !this.hold ? 0 : 1.7 * this.dir; this.vx += Math.max(-12 * TICK, Math.min(12 * TICK, want - this.vx)); this.x += this.vx * TICK;
      if (this.x > 3.1) this.dir = -1; if (this.x < -3.1) this.dir = 1;
      if (!this.ground) {
        this.vy -= TUNE.gravity * TICK; this.y += this.vy * TICK;
        if (this.vy > 0 && this.y + TALL > UNDER) { this.vy = -2; this.y = UNDER - TALL; this.strike(); }
        if (this.y <= 0) { const hard = -this.vy; this.y = 0; this.vy = 0; this.ground = true; hero.landed(hard); this.noise('land', hard); }
      }
    }
    this.keys.forEach((k, i) => {
      for (let n = 0; n < 4; n++) { k.v += (-k.push * 420 - k.v * 15) * dt / 4; k.push += k.v * dt / 4; }
      k.k += ((k.on ? 1 : 0) - k.k) * Math.min(1, dt * 10); k.g.position.y = UNDER + 1.02 + k.push; k.g.position.z = -0.05 - Math.max(0, k.push) * 0.7 + 0; k.halo.material.opacity = k.k * 0.42;
      k.cap.material.color.set(KEY).lerp(C.set('#ee7a5f'), k.k); k.cap.material.emissive.set('#ee7a5f'); k.cap.material.emissiveIntensity = k.k * 0.22;
    });
    hero.update(dt, { x: this.x, y: this.y, vx: Math.abs(this.vx), vy: this.vy, ground: this.ground, hold: this.hold, charge: this.charge, crouched: this.hold, yaw: this.dir * (this.stop > 0 && !this.hold ? 0.42 : 0.95), dead: '' });
    const s = { ground: this.ground ? 0 : -1, dead: '', sink: [], paw: -1e9, y: this.y, lit: this.jumps % 2 }; stage.update(dt, s, this.x, this.y, 0);
    // the sign and the shelf (7 units) go in what the buttons leave free: `room` is how much of the height that is
    const sway = stage.still ? 0 : Math.sin(stage.time * 0.35), zoom = Math.max(stage.tall ? 0.79 : 0.88, 7 / (this.room - 0.09) / stage.high); stage.frameOn(0, (this.room - 0.55) * stage.high * zoom - 1.7, zoom, sway); hero.root.scale.setScalar(BIG);
  }
  /** His shell has hit the bar: the nearest key goes in and switches on or off. */
  strike() {
    const k = this.keys.reduce((a, b) => (Math.abs(a.x - this.x) < Math.abs(b.x - this.x) ? a : b)); k.on = !k.on; k.v = 7; this.hero.bumped(); this.noise('note', this.keys.indexOf(k));
    this.stage.bits.burst({ x: k.x, y: UNDER + 0.2, z: 0.4, count: 12, colors: ['#f4ecd8', '#ee7a5f', '#8ed1b9'], size: 0.15, spread: 3, up: 1.5, life: 0.7 });
    if (this.keys.every(q => q.on)) { this.noise('all'); this.keys.forEach((q, i) => { q.v = 6 + i * 2; this.stage.bits.burst({ x: q.x, y: UNDER + 1.9, z: 0.3, count: 12, colors: ['#f4ecd8', '#ee7a5f', '#8ed1b9', '#ffd98a'], size: 0.2, spread: 3, up: 7, life: 1.3 }); }); }
  }
}
const C = new THREE.Color();
function words(text) { const t = stencil(1344, 168, g => drawWords(g, text, 672, 84, 92, '#fff', 2.5)); t.anisotropy = 8; return t; }
