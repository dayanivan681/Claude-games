// Everything you see around Caps: the places (a bookshelf at night, a desk at midnight, a keyboard at dawn, and the
// workshop, which has its own file, shop.js), the things that move, the camera and the light. The rules live in physics.js; this file only draws them.
import * as THREE from '../vendor/three.module.min.js';
import { Mesher, Slices, KeyField, random, rgb, shade, made, matte, gloss, glow, beyond, letter, cutout } from './kit.js';
import { surface, shared, skinned, setAbyss } from './surface.js';
import { LOOKS, studio } from './look.js';
import { Post } from './post.js';
import { Bits, Puffs, Guide, Trail, Motes, glowSprite, glowDisc, beam, fairy, footShadow, clock } from './fx.js';
import { shopBlock, shopRoof, shopPlace, spools, lamp, door, shine } from './shop.js';
import { liftOffset, stampOffset, sinkOffset, isOff, TICK, TUNE, EV, floorAt } from './physics.js';

const PAPER = made('pages', '#f0e4cc'), LABEL = '#f0e4cd', IVORY = '#f4ecd8', KEY = '#4d6c91', CORAL = '#ee7a5f', MINT = '#8ed1b9', DARK = '#2c3642';
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), mix = (a, b, k) => a + (b - a) * k;
const follow = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

export const BOOKS = ['#b8513e', '#dba24b', '#e9d5ae', '#3b6075', '#94405a', '#c98560', '#6d5b84', '#8a9a5e', '#d06f5a', '#50465f'];
const NOTES = ['#f5d77a', '#f3a48f', '#f0e4cd', '#e98a72', '#f7e6b4', '#c9b6d8'];
made('cover', ...BOOKS); made('card', ...NOTES, '#c89a72', '#b9785c', '#8895b3', '#d9ae86'); made('metal', '#c8d2de');
const ROWS = ['ZXCVBNM', 'ASDFGHJKLÑ', 'QWERTYUIOP', '1234567890'], SIGNS = ['¡!¿?', '+-=*', '#%/@', '¿?¡!'];

/** A crystal of salt glitters a little by itself, so that it reads as danger in any light. */
const crystal = surface(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, emissive: '#9fc4ee', emissiveIntensity: 0.3 }));

const SPOT = new THREE.Vector3();
export class Stage {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: location.hash === '#debug' });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; this.post = new Post(r);
    this.scene = new THREE.Scene(); this.scene.fog = new THREE.Fog('#000', 10, 60);
    this.camera = new THREE.PerspectiveCamera(34, 1, 1, 160);
    this.hemi = new THREE.HemisphereLight('#fff', '#888', 1); this.sun = new THREE.DirectionalLight('#fff', 2.5); this.rim = new THREE.DirectionalLight('#fff', 1);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0005; this.sun.shadow.normalBias = 0.035; this.sun.shadow.radius = 13;
    this.scene.add(this.hemi, this.sun, this.sun.target, this.rim, this.rim.target);
    this.bits = new Bits(); this.puffs = new Puffs(); this.guide = new Guide(); this.trail = new Trail('#a7ecd2'); this.motes = new Motes(); this.foot = footShadow();
    this.scene.add(this.bits.mesh, this.puffs.mesh, this.guide.mesh, this.trail.mesh, this.motes.mesh, this.foot);
    this.world = null; this.level = new THREE.Group(); this.scene.add(this.level);
    this.focus = { x: 0, y: 0, ground: 0 }; this.thud = 0; this.rolled = 0; this.power = [1, 0]; this.flash = 0; this.shake = 0; this.zoom = 1; this.time = 0; this.size = [1, 1];
    this.sag = 0; this.sagging = 0; this.rush = 0; this.pain = 0; this.glare = null; this.front = null; this.ray = new THREE.Vector3();
    this.skies = LOOKS.map(l => skyTexture(l.sky)); this.still = false;
    // a phone may take the graphics away from a page that is not seen: what was drawn once has to be drawn again
    canvas.addEventListener('webglcontextrestored', () => { for (const l of LOOKS) l.env = null; this.post.free(); if (this.look) this.dress(this.look); });
  }

  // ------------------------------------------------------------------ size and camera
  resize(w, h, ratio) {
    this.size = [w, h]; this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false); this.lens();
  }
  /** How much of the level fits in the picture. With the cat behind, a bit more, and Caps is nearer the middle. */
  lens() {
    const [w, h] = this.size, c = this.camera, aspect = w / h, tall = aspect < 1, chase = !!this.world?.chase; this.slid = 0; c.clearViewOffset();
    c.aspect = aspect; c.fov = tall ? 44 : 32; c.updateProjectionMatrix();
    this.wide = tall ? (chase ? 11.8 : 10.8) : Math.max(17, 9 * aspect); this.high = this.wide / aspect; this.tall = tall; this.lead = this.wide * (tall ? (chase ? 0.13 : 0.23) : chase ? 0.155 : 0.2);
    this.dist = this.wide / (2 * Math.tan((c.fov * Math.PI) / 360) * aspect);
    this.fogRange();
  }
  fogRange() { if (this.look) { this.scene.fog.near = this.dist + this.look.near; this.scene.fog.far = this.dist + this.look.far; } }

  /** Puts the camera where it should be at once (true) or lets it glide there. */
  aim(dt, x, y, ground, now = false, fast = false) {
    const f = this.focus, lead = this.lead, rise = this.tall ? 2.1 : 1.35;
    if (now) { f.x = x; f.y = f.ground = y; this.sag = this.sagging = this.rush = 0; } else {
      // it gives a little when he lands, opens up when he is thrown forward, and breathes
      for (let i = 0; i < 4; i++) { this.sagging += (-this.sag * 300 - this.sagging * 21) * dt / 4; this.sag += this.sagging * dt / 4; } this.rush = follow(this.rush, fast && !this.still ? 1 : 0, fast ? 7 : 2.2, dt);
      f.x = follow(f.x, x, 14, dt);
      if (ground) f.ground = y; else if (y < f.ground) f.ground = y; else if (y > f.ground + this.high * 0.4) f.ground = y - this.high * 0.4;
      f.y = follow(f.y, f.ground, y < f.y - 0.4 ? 7 : 3.6, dt);
    }
    this.shake = Math.max(0, this.shake - dt * 3.2); const s = this.still ? 0 : this.shake * this.shake * 0.35, t = this.time * 38, sway = this.still ? 0 : 1;
    const d = this.dist * this.zoom * (1 + 0.07 * this.rush), pitch = this.tall ? 0.33 : 0.3, tx = f.x + lead * this.zoom, ty = f.y + rise + this.sag * sway;
    this.camera.position.set(tx - 0.045 * d + Math.sin(t) * s + Math.sin(this.time * 0.43) * 0.22 * sway, ty + Math.sin(pitch) * d + Math.cos(t * 1.3) * s + Math.sin(this.time * 0.31) * 0.16 * sway, Math.cos(pitch) * d); this.camera.lookAt(tx + Math.sin(t) * s, ty, 0); if (s) this.camera.rotateZ(Math.sin(t * 0.7) * s * 0.03);
    if (this.front) this.front.position.y = f.y + (this.tall ? -6.1 : -2.3);
    this.lightAt(tx, ty); shared.uDeep.value.set(f.y - this.look.sink[0], this.look.sink[1]); this.light(x, y + 0.6, dt, now);
  }
  /** Slides the whole picture, little by little, until the point (x, y) of the level is seen at `spot`: how far across the screen and how far down, from 0 to 1. */
  slide(dt, x, y, spot) {
    const c = this.camera, [w, h] = this.size; this.slid = this.still ? 1 : follow(this.slid, 1, 4.5, dt); c.clearViewOffset(); c.updateMatrixWorld();
    const at = SPOT.set(x, y, 0).project(c); c.setViewOffset(w, h, ((at.x + 1) / 2 - spot[0]) * w * this.slid, ((1 - at.y) / 2 - spot[1]) * h * this.slid, w, h);
  }
  /** A fixed view, for the title: centred on (x, y). */
  frameOn(x, y, zoom, sway = 0) {
    const d = this.dist * zoom, pitch = this.tall ? 0.26 : 0.2; this.focus.x = x; this.focus.y = this.focus.ground = y - 1.2;
    this.camera.position.set(x + sway * d * 0.06, y + Math.sin(pitch) * d, Math.cos(pitch) * d); this.camera.lookAt(x, y, 0); this.lightAt(x, y); shared.uDeep.value.set(y - 1.2 - this.look.sink[0], this.look.sink[1]); this.light(x, y, 0, true);
  }
  /** The light gathers around (x, y), and so do our eyes: the picture gets darker away from there. */
  light(x, y, dt, now) {
    const p = shared.uPool.value, l = this.look, at = SPOT.set(x, y, 0).project(this.camera), e = this.post.eye, k = now ? 1 : 1 - Math.exp(-5 * dt); p.set(p.x + (x - p.x) * k, p.y + (y - p.y) * k, l.pool[0], l.pool[1]);
    e.set(e.x + (clamp(at.x * 0.5 + 0.5, 0.2, 0.8) * 0.6 + 0.2 - e.x) * k, e.y + (clamp(at.y * 0.5 + 0.5, 0.3, 0.7) - e.y) * k);
  }
  lightAt(x, y) {
    const l = this.look, step = 0.5, sx = Math.round(x / step) * step, sy = Math.round(y / step) * step;   // whole steps: shadows do not shimmer
    this.sun.target.position.set(sx, sy, 0); this.sun.position.set(sx + l.from[0] * 1.6, sy + l.from[1] * 1.6, l.from[2] * 1.6);
    this.rim.target.position.set(sx, sy, 0); this.rim.position.set(sx + 7, sy + 7, -12);
    const c = this.sun.shadow.camera, w = this.wide * 0.72 + 2, h = Math.min(13, this.high * 0.75) + 2;
    if (c.right !== w || c.top !== h) { c.left = -w; c.right = w; c.top = h; c.bottom = -h; c.near = 1; c.far = 60; c.updateProjectionMatrix(); }
  }
  dress(look) {
    const l = this.look = look, c = this.sun.color.set(l.sun), k = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722, back = v => Math.pow(k / v, 0.6);
    this.scene.background = this.skies[LOOKS.indexOf(look)]; this.scene.fog.color.set(l.fog); setAbyss(l.deep, true); this.scene.environment = l.env ||= studio(this.renderer, l); skinned.uEdge.value.set(l.edge); skinned.uTrue.value.set(back(c.r), back(c.g), back(c.b));
    this.sun.intensity = l.power; this.hemi.color.set(l.above); this.hemi.groundColor.set(l.below); this.hemi.intensity = l.fill; this.rim.color.set(l.rim); this.rim.intensity = l.rimPower;
    this.motes.mesh.material.color.set(l.dust); this.trail.hue.set(l.trail); this.fogRange();
  }

  // ------------------------------------------------------------------ building a level
  clear() {
    this.scene.remove(this.level);
    this.level.traverse(o => { if (o.geometry && !o.userData.shared) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); });
    this.level = new THREE.Group(); this.scene.add(this.level); this.moving = []; this.keys = null; this.cat = null; this.glare = this.front = null; this.puffs.clear(); this.bits.clear(); this.trail.clear(); this.guide.set(null, 1);
  }
  begin(w) {
    this.clear(); this.world = w; this.dress(LOOKS[w.world]); this.lens();
    return { rnd: random(w.n * 97 + 11), solid: new Slices(), shiny: new Slices(), salt: new Slices(), lamp: new Mesher(), far: new Mesher(), keys: [], stage: this, w };
  }
  finish({ solid, shiny, salt, lamp, far, keys }) {
    solid.addTo(this.level, matte); shiny.addTo(this.level, gloss); salt.addTo(this.level, crystal, { cast: true, receive: false });
    if (!lamp.empty) this.level.add(lamp.mesh(glow, { cast: false, receive: false })); if (!far.empty) this.level.add(far.mesh(beyond, { cast: false, receive: false }));
    if (keys.length) { this.keys = new KeyField(keys); this.level.add(this.keys.group); }
  }
  load(w) {
    const kit = this.begin(w), { rnd, salt } = kit, first = w.solids[0], last = w.solids.find(b => b.kind === 'end');
    for (const b of w.solids) {
      const draw = b.kind === 'roof' ? [shelfRoof, deskRoof, keyRoof, shopRoof] : b.kind === 'end' ? [endKeys, endKeys, endKeys, endKeys] : b.kind === 'block' ? [shelfBlock, deskBlock, keyBlock, shopBlock] : null;
      if (draw) draw[w.world](kit, b);
    }
    PLACES[w.world](kit, first, last);
    for (const b of w.solids) if (MOVERS[b.kind]) this.moving.push(MOVERS[b.kind](kit, b));
    for (const z of w.hazards) if (z.kind === 'salt') saltHeap(salt.at(z.x), z, rnd); else this.moving.push(stamp(kit, z));
    for (const p of w.pads) this.moving.push(arrowKey(kit, p));
    this.letters = w.letters.map((l, i) => floatingKey(this, l, i));
    this.lights = w.checks.map((c, i) => (i ? checkLight(kit, c) : null));
    this.goal = goalKey(kit, w.goal, w.home);
    if (w.chase) this.cat = new Cat(this); else if (rnd() < 0.75 || w.n === 0) sleepingCat(this, mix(first.x1, last.x0, 0.35 + rnd() * 0.3), w);
    this.finish(kit); this.nearby(w, kit.rnd, first.x0 - 6, last.x1 + 8); this.reset({ check: 0, mask: 0, sink: [] }); this.warm();
  }
  /** Things right in front of the lens, at the foot of the picture: they go by fast and out of focus, and give it depth. */
  nearby(w, rnd, x0, x1) {
    const group = this.front = new THREE.Group(), slices = new Slices(); for (let x = x0 + rnd() * 6; x < x1; x += 10 + rnd() * 13) CLOSE[w.world](slices.at(x), x, 5.6 + rnd() * 1.6, rnd);
    slices.addTo(group, matte, { cast: false, receive: false }); this.level.add(group);
  }
  /** Gets every material ready while the curtain is down, so that nothing stutters the first time it is seen. */
  warm() { const r = this.renderer; r.setRenderTarget(this.post.ready()); r.compile(this.scene, this.camera); r.setRenderTarget(null); }
  /** A new try from a checkpoint: what fell comes back. */
  reset(s) {
    this.trail.clear(); this.guide.set(null, 1); this.letters.forEach((l, i) => { l.gone = !!(s.mask & (1 << i)); l.group.visible = !l.gone; l.pop = 0; });
    this.lights.forEach((l, i) => l && l.set(i <= s.check)); this.goal.set(0); this.power = s.lit ? [0, 1] : [1, 0]; this.flash = 0;
  }

  // ------------------------------------------------------------------ what happens while playing
  /** Reacts to what the rules say has just happened. */
  event(s, x, y) {
    const e = s.ev, b = this.bits, p = this.puffs, ground = this.ground, { mote, spark } = this.look; if (e & EV.LAND) { this.thud = s.impact; this.sagging -= Math.min(14, s.impact) * 0.42; }
    if (e & EV.SWAP) this.flash = 1;
    if (e & EV.JUMP) { b.burst({ x: x - 0.3, y, count: 5, colors: ground, size: 0.1, spread: 2.2, up: 1.8, life: 0.45, push: -1 }); p.dust({ x: x - 0.2, y, count: 6, hex: mote, spread: 1.7, push: -1.2, up: 0.9 }); p.ring({ x, y, hex: spark, power: 0.7, to: 1.05, alpha: 0.4, life: 0.3 }); }
    if (e & EV.LAND && s.impact > 5) { const hard = Math.min(1, s.impact / 15); b.burst({ x, y, count: 2 + Math.round(6 * hard), colors: ground, size: 0.1, spread: 3, up: 1.7, life: 0.45 }); p.dust({ x, y, count: 6 + Math.round(8 * hard), hex: mote, spread: 2.2 + 2.2 * hard, size: 0.36 + 0.24 * hard, alpha: 0.3 + 0.2 * hard }); p.ring({ x, y, hex: spark, power: 0.8, to: 1.1 + 0.9 * hard, alpha: 0.35 + 0.3 * hard }); }
    if (e & EV.BOUNCE) { this.moving.find(m => m.id === s.hit)?.hit(); this.sagging -= 5; p.ring({ x, y, hex: '#ffd0c4', power: 1.4, to: 2.1, alpha: 0.7, life: 0.5 }); p.dust({ x, y, count: 8, hex: '#f0b4a8', spread: 3, up: 1.4 }); b.burst({ x, y, count: 12, colors: ['#f7b7ae', '#f4ecd8'], size: 0.14, spread: 3.4, up: 3.2, life: 0.6 }); }
    if (e & EV.LETTER) this.letters.forEach((l, i) => { if (s.mask & (1 << i) && !l.gone) { l.gone = true; l.pop = 0.001; b.burst({ x: l.x, y: l.y, count: 16, colors: [MINT, IVORY, '#ffd98a'], size: 0.13, spread: 3.6, up: 4, life: 0.8 }); p.sparks({ x: l.x, y: l.y, count: 20, hex: ['#ffe0a0', '#c8ffe8', '#ffffff'], power: 3.4, speed: 7, up: 1.5, life: 0.7 }); p.add({ kind: 1, x: l.x, y: l.y, z: 0.4, from: 0.6, to: 3.4, alpha: 0.9, rise: 0.02, life: 0.34, hex: '#ffe6b4', power: 1.6 }); } });
    if (e & EV.CHECK) { this.lights[s.check]?.set(true); const c = this.world.checks[s.check]; b.burst({ x: c.x, y: c.y + 0.6, z: -1.2, count: 6, colors: ['#b9ffe2', MINT], size: 0.1, spread: 1.8, up: 4, life: 0.8 }); p.sparks({ x: c.x, y: c.y + 1.5, z: -1, count: 14, hex: '#8dffd2', power: 2.6, speed: 2.6, up: 3, gravity: 2, life: 0.9 }); }
    if (e & EV.BOOST) { b.burst({ x: x - 0.4, y, count: 10, colors: [CORAL, '#ffd98a', IVORY], size: 0.12, spread: 1.6, up: 2.2, push: -4, life: 0.6 }); p.sparks({ x: x - 0.3, y: y + 0.4, count: 18, hex: ['#ffb27a', '#ffe0a0'], power: 3, speed: 2.4, push: -5, up: 0.8, life: 0.6, gravity: 2 }); p.dust({ x, y, count: 9, hex: mote, spread: 1.4, push: -4, up: 0.9 }); }
    if (e & EV.SINK) { b.burst({ x, y: y - 0.1, count: 6, colors: [KEY, DARK], size: 0.09, spread: 2.4, up: 0.8, life: 0.5 }); p.dust({ x, y: y - 0.5, count: 8, hex: mote, spread: 2.6, up: -0.4 }); }
    if (e & EV.FAIL) {
      this.pain = s.dead === 'fall' ? 0.45 : 1; if (s.dead !== 'fall') p.add({ kind: 1, x, y: y + 0.6, z: 0.6, from: 0.5, to: 3.6, alpha: 1, rise: 0.02, life: 0.22, hex: '#fff2e0', power: 1.8 });
      if (s.dead === 'salt') { b.burst({ x, y: y + 0.4, count: 20, colors: [MINT, '#d6fff0', '#ffffff'], size: 0.15, spread: 3.6, up: 5, life: 0.9, wide: 0.4 }); p.dust({ x, y: y + 0.4, count: 12, hex: '#e8fff6', spread: 1.6, up: 2.6, size: 0.6, alpha: 0.55, life: 0.9 }); }
      if (s.dead === 'stamp' || s.dead === 'cat') p.dust({ x, y, count: 14, hex: mote, spread: 5, size: 0.55, alpha: 0.5 }), b.burst({ x, y: y + 0.1, count: 16, colors: [MINT, ...ground], size: 0.15, spread: 5, up: 2, life: 0.6 });
      this.shake = Math.max(this.shake, s.dead === 'fall' ? 0.3 : 0.9);
    }
    if (e & EV.WIN) {
      this.shake = 0.5; p.ring({ x, y, hex: '#ffd6b0', power: 2, to: 4.5, alpha: 0.9, life: 0.7 }); p.sparks({ x, y: y + 0.5, count: 30, hex: ['#ffd98a', '#ffb08f', '#b9ffe2'], power: 3.6, speed: 9, up: 3, size: 0.2, life: 1, gravity: 7 }); if (this.still) return;
      for (let i = 0; i < 5; i++) b.burst({ x: x + (i - 2) * 1.1, y: y + 0.3, count: 34, colors: [CORAL, MINT, '#6d93c4', IVORY, '#ffd98a', '#f3a48f'], size: 0.27, spread: 5.5, up: 15, gravity: 15, life: 3.4, wide: 0.5, flat: true });
    }
  }
  /** The keys around x go down one after another, like a wave; with `light` their letters stay lit. */
  ripple(x, light) {
    const k = this.keys, from = this.time; if (!k) return; const c = new THREE.Color('#b9ffe2');
    k.list.forEach((q, i) => { const d = Math.hypot(q.x - x, q.z); q.wave = t => { const p = (t - from) * 9 - d; if (light && p > 0 && !q.lit) { q.lit = true; k.marks.setColorAt(i, c); k.marks.instanceColor.needsUpdate = true; } if (p > 30) q.wave = null; return p > 0 && p < 1.4 ? 1 : 0; }; });
  }
  get ground() { return [['#e9d5ae', '#c98560', '#8a5a44'], ['#f0e4cc', '#d9a066', '#f5d77a'], ['#6e8fb8', '#f4ecd8', '#4d6c91'], ['#e9b95a', '#5b86c9', '#f4ecd8']][this.world.world]; }

  /** Moves everything that moves. s is the state of the rules, x/y/tick the smoothed position and clock. */
  update(dt, s, x, y, tick) {
    this.time += dt; clock.uNow.value = this.time; const w = this.world, still = this.still ? 0 : 1;
    if (!w) return;
    if (w.world === 3) shine(this, s.lit || 0, dt);
    for (const m of this.moving) if (Math.abs(m.x - x) < this.wide + 6) m.update(tick, s, dt, x);
    const t = this.time;
    for (const l of this.letters) {
      if (l.gone && !l.pop) continue;
      if (l.pop) { l.pop += dt * 2.6; l.group.position.y = l.y + l.pop * 1.6; l.group.rotation.y += dt * 16; l.group.scale.setScalar(Math.max(0.001, 1 - l.pop)); if (l.pop >= 1) { l.pop = 0; l.group.visible = false; } }
      else { l.group.scale.setScalar(1); l.group.position.y = l.y + Math.sin(t * 2.2 + l.x) * 0.1 * still; l.group.rotation.y = Math.sin(t * 1.5 + l.x) * 0.5; }
    }
    this.goal.update(dt, t, x);
    if (this.keys) {
      const k = this.keys, on = s.ground >= 0 && !s.dead;
      for (let i = 0; i < k.list.length; i++) {
        const q = k.list[i], was = k.want[i], now = k.want[i] = q.wave ? q.wave(t) : on && q.step && Math.abs(q.x - x) < 0.72 && Math.abs(q.y - y) < 0.4 ? 1 : 0;
        if (now === was || (q.wave && (!now || t - this.rolled < 0.034))) continue;      // a wave is many keys: one sound every so often is enough
        if (q.wave) this.rolled = t; this.noise?.('tread', { voice: i, side: ((q.x - this.focus.x) / this.wide) * 2, hard: this.thud, up: !now });
      }
      k.update(dt);
    }
    this.thud = 0;
    if (this.cat) this.cat.update(dt, s, x, y);
    // the shadow under him
    const top = this.under(s, x, y, tick), gap = y - top;
    this.foot.visible = top > -90 && !s.dead; if (this.foot.visible) { this.foot.position.set(x, top + 0.015, 0); const k = clamp(1 - gap / 7, 0.25, 1); this.foot.scale.set(1.75 * k, 1, 1.25 * k); this.foot.material.opacity = 0.55 * k; }
    this.trail.update(dt, x - 0.55, y, s.ground >= 0 && !s.dead && !w.solids[s.ground].lift && w.solids[s.ground].sink < 0 && w.solids[s.ground].kind !== 'lamp');
    this.bits.update(dt); this.puffs.update(dt); this.pain = follow(this.pain, 0, 4.2, dt); if (still) this.motes.update(dt, this.focus.x + this.wide * 0.2, this.focus.y + 3);
  }
  under(s, x, y, tick) {
    let top = -99;
    for (const b of this.world.near[Math.max(0, Math.min(this.world.near.length - 1, Math.floor(x) - this.world.nearFrom))] || []) {
      if (b.x0 > x + 0.3 || b.x1 < x - 0.3 || isOff(s, b)) continue;
      const t = b.lift ? b.y1 + liftOffset(b.lift, tick) : b.sink >= 0 ? b.y1 + sinkOffset(s, b, tick) : b.y1;
      if (t <= y + 0.05 && t > top) top = t;
    }
    return top;
  }
  render() {
    const g = this.glare, post = this.post; post.sun = null; post.hurt = this.pain; post.front = !!this.front;
    if (g) { const at = SPOT.setFromMatrixPosition(g.disc.matrixWorld).project(this.camera), out = Math.max(Math.abs(at.x), Math.abs(at.y)); if (out < 1.7) post.sun = this.ray.set(at.x * 0.5 + 0.5, at.y * 0.5 + 0.5, g.power * clamp((1.7 - out) / 0.7, 0, 1)); }
    post.render(this.scene, this.camera, this.look, this.size[0] / this.wide / this.zoom); }
}

function skyTexture(stops) {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256; const g = c.getContext('2d'), f = g.createLinearGradient(0, 0, 0, 256);
  stops.forEach((s, i) => f.addColorStop(i / (stops.length - 1), s)); g.fillStyle = f; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ==================================================================== pieces used in several places
/** A book standing up, spine towards us: covers around a block of paper. */
export function standingBook(m, x0, x1, y0, y1, z0, z1, hex, rnd, plain) {
  const w = x1 - x0, t = Math.min(0.07, w * 0.16);
  m.box(x0 + 0.01, x1 - 0.01, y0, y1, z1 - 0.2, z1, hex, { bevel: 0.07, low: 0.62 });
  m.brick(x0 + 0.01, x0 + t, y0, y1, z0, z1 - 0.12, shade(hex, 0.86), 0.62); m.brick(x1 - t, x1 - 0.01, y0, y1, z0, z1 - 0.12, shade(hex, 0.86), 0.62);
  m.brick(x0 + t, x1 - t, y0, y1 - 0.06, z0 + 0.05, z1 - 0.14, PAPER, 0.62);
  if (plain) return;
  const band = shade(hex, rnd() < 0.5 ? 1.35 : 0.68), h = y1 - y0, kind = rnd();
  if (kind < 0.45) for (const f of [0.86, 0.8, 0.2]) m.brick(x0 + 0.05, x1 - 0.05, y0 + h * f, y0 + h * f + 0.06, z1 - 0.05, z1 + 0.012, band);
  else if (kind < 0.8 && w > 0.5) m.brick(x0 + w * 0.22, x1 - w * 0.22, y0 + h * 0.52, y0 + h * 0.8, z1 - 0.05, z1 + 0.014, shade(LABEL, 0.94));
  else m.brick(x0 + 0.05, x1 - 0.05, y0 + h * 0.62, y0 + h * 0.74, z1 - 0.05, z1 + 0.012, band);
}
/** A book lying down, spine towards us or pages towards us. */
export function lyingBook(m, x0, x1, y0, y1, z0, z1, hex, spine) {
  const t = Math.min(0.08, (y1 - y0) * 0.2);
  m.box(x0, x1, y1 - t, y1, z0, z1, hex, { bevel: 0.03 }); m.box(x0, x1, y0, y0 + t, z0, z1, shade(hex, 0.8), { bevel: 0.03 });
  if (spine) { m.box(x0, x1, y0, y1, z1 - 0.16, z1 + 0.02, hex, { bevel: 0.06 }); for (const f of [0.12, 0.88]) m.brick(mix(x0, x1, f) - 0.05, mix(x0, x1, f) + 0.05, y0 + 0.03, y1 - 0.03, z1 - 0.05, z1 + 0.035, shade(hex, 1.3)); }
  else m.box(x0, x0 + 0.12, y0, y1, z0, z1, hex, { bevel: 0.05 });
  m.brick(x0 + 0.08, x1 - 0.1, y0 + t, y1 - t, z0 + 0.06, z1 - 0.1, PAPER, 0.86);
}
/** Slab with rows of keys on top. `free` says which columns stay empty. */
function keySlab({ solid, keys, rnd }, b, { rows = [1.02, 0, -1.02, -2.04], free = () => false, tint = KEY, body = '#d9c6ae', set = ROWS } = {}) {
  const len = b.x1 - b.x0, n = Math.max(1, Math.round(len / 1.02)), pitch = len / n, m = solid.at(b.x0), y = b.y1, front = rows[0] + 0.72, back = rows[rows.length - 1] - 0.72, shift = Math.floor(rnd() * 5);
  m.box(b.x0, b.x1, y - 1.25, y - 0.46, back, front, body, { bevel: 0.16, low: 0.72 }); m.box(b.x0 + 0.1, b.x1 - 0.1, y - 0.5, y - 0.36, back + 0.12, front - 0.12, DARK, { bevel: 0.04 });
  m.box(b.x0 + 0.35, b.x1 - 0.35, y - 1.6, y - 1.2, back + 0.4, front - 0.35, shade(body, 0.72), { bevel: 0.1 });
  rows.forEach((z, r) => { for (let i = 0; i < n; i++) {
    const x = b.x0 + (i + 0.5) * pitch; if (free(x, z)) continue;
    const row = set[r % set.length], accent = rnd() < 0.045, hex = accent ? CORAL : shade(tint, 0.93 + rnd() * 0.14);
    keys.push({ x, y, z, hex, g: row[(i + shift) % row.length], inkHex: IVORY, step: Math.abs(z) < 0.6 });
  } });
}
const legs = (m, b, z, hex, w = 0.5, drop = 16) => { for (const x of b.x1 - b.x0 > 3.5 ? [b.x0 + 0.7, b.x1 - 0.7] : [(b.x0 + b.x1) / 2]) m.brick(x - w / 2, x + w / 2, b.y1 - drop, b.y1 - 0.8, z - w / 2, z + w / 2, hex); };

// ==================================================================== 1. La repisa
const WOOD = made('wood', '#a4674a', '#7b4a3c', '#6c3f35', '#8a5442', '#a06c42', '#c98d7c', '#8a5238');
function shelfBlock({ solid, rnd }, b) {
  const len = b.x1 - b.x0, y = b.y1;
  if (len < 4.7) {                                         // a pile of lying books
    let top = y, n = 0;
    while (top > y - 8) {
      const h = 0.46 + rnd() * 0.42, over = n ? (rnd() - 0.45) * 0.34 : 0, hex = BOOKS[Math.floor(rnd() * BOOKS.length)], m = solid.at(b.x0);
      m.within({ x: (b.x0 + b.x1) / 2, y: top - h, ry: n ? (rnd() - 0.5) * 0.12 : 0 }, () => lyingBook(m, -len / 2 - over, len / 2 + over, 0, h, -1.45, 1.2, hex, rnd() < 0.7));
      top -= h + 0.01; n++;
    }
    return;
  }
  const h = 3.9 + rnd() * 0.5, base = y - h, m0 = solid.at(b.x0); let x = b.x0, last = '';
  while (x < b.x1 - 0.01) {
    let w = 0.42 + rnd() * 0.5; if (b.x1 - x - w < 0.4) w = b.x1 - x;
    if (w > 1.05) w /= 2;
    let hex; do hex = rnd.pick(BOOKS); while (hex === last); last = hex;
    standingBook(solid.at(x), x, x + w, base, y, -1.6, 1.16 + (rnd() - 0.5) * 0.16, hex, rnd); x += w;
  }
  m0.box(b.x0 - 0.12, b.x1 + 0.12, base - 0.38, base, -1.75, 1.45, WOOD, { bevel: 0.07 });
  for (const px of [b.x0 + 0.5, b.x1 - 0.5]) m0.box(px - 0.16, px + 0.16, base - 14, base - 0.36, -1.6, -1.2, shade(WOOD, 0.7), { bevel: 0.05 });
  for (const px of [b.x0 + 0.5, b.x1 - 0.5]) m0.box(px - 0.12, px + 0.12, base - 1.3, base - 0.36, -1.2, 0.5, shade(WOOD, 0.82), { bevel: 0.05 });
}
function shelfRoof({ solid, rnd }, b) {
  const m = solid.at(b.x0), tall = b.y1 - b.y0 > 2;
  if (!tall) { lyingBook(m, b.x0, b.x1, b.y0, b.y1, -1.6, 0.3, rnd.pick(BOOKS), true); hang(m, b, WOOD); return; }
  let y = b.y0;
  while (y < b.y1 - 0.5) {                                 // a low bookcase: he has to go under it
    const h = Math.min(3, b.y1 - y - 0.28); m.box(b.x0 - 0.06, b.x1 + 0.06, y, y + 0.28, -1.75, 0.32, WOOD, { bevel: 0.05 });
    let x = b.x0 + 0.16; while (x < b.x1 - 0.2) { let w = 0.34 + rnd() * 0.36; if (b.x1 - 0.16 - x - w < 0.32) w = b.x1 - 0.16 - x; const top = h * (0.72 + rnd() * 0.2); standingBook(m, x, x + w, y + 0.28, y + 0.28 + top, -1.5, 0.14 - rnd() * 0.12, rnd.pick(BOOKS), rnd); x += w; }
    y += h + 0.28;
  }
  for (const x of [b.x0, b.x1]) m.box(x - 0.1, x + 0.1, b.y0, b.y1, -1.75, 0.32, shade(WOOD, 0.9), { bevel: 0.04 });
  hang(m, b, WOOD);
}
/** What holds a roof up: two posts behind the path. */
const hang = (m, b, hex) => { for (const x of [b.x0 + 0.2, b.x1 - 0.2]) m.brick(x - 0.13, x + 0.13, b.y0 - 6, b.y1, -2.1, -1.8, shade(hex, 0.62)); };

// ==================================================================== 2. El escritorio
const HONEY = made('wood', '#cf9058', '#b57a49', '#7d5a48', '#8a5a3c', '#ecc99a');
function deskBlock({ solid, rnd }, b) {
  const len = b.x1 - b.x0, y = b.y1, m = solid.at(b.x0);
  if (len < 5.2) {                                         // a stack of notepads
    let top = y, n = 0;
    while (top > y - 8) { const h = 0.24 + rnd() * 0.5, o = n ? (rnd() - 0.45) * 0.3 : 0; m.within({ x: (b.x0 + b.x1) / 2, ry: n ? (rnd() - 0.5) * 0.14 : 0 }, () => { m.box(-len / 2 - o, len / 2 + o, top - h, top, -1.35, 1.2, NOTES[Math.floor(rnd() * NOTES.length)], { bevel: 0.035 }); if (h > 0.45) m.brick(-len / 2 - o + 0.02, len / 2 + o - 0.02, top - h * 0.62, top - h * 0.55, 1.18, 1.215, shade(PAPER, 0.8)); }); top -= h + 0.012; n++; }
    return;
  }
  const mat = rnd() < 0.42, wood = shade(HONEY, 0.94 + rnd() * 0.12);
  m.box(b.x0, b.x1, y - 0.42, y - (mat ? 0.07 : 0), -1.9, 1.3, shade(wood, 1.1), { bevel: 0.08 });
  if (mat) { m.box(b.x0 + 0.12, b.x1 - 0.12, y - 0.08, y, -1.7, 1.12, '#51617f', { bevel: 0.03 }); for (let x = Math.ceil(b.x0 + 0.6); x < b.x1 - 0.4; x++) m.brick(x - 0.015, x + 0.015, y, y + 0.006, -1.6, 1.02, '#8397b8'); for (const z of [-1.2, -0.2, 0.8]) m.brick(b.x0 + 0.25, b.x1 - 0.25, y, y + 0.006, z - 0.015, z + 0.015, '#8397b8'); }
  m.box(b.x0 + 0.14, b.x1 - 0.14, y - 13, y - 0.4, -1.75, 1.02, wood, { bevel: 0.05 });
  const n = Math.max(1, Math.round(len / 3.6)), w = (len - 0.5) / n;
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
    const x0 = b.x0 + 0.25 + i * w + 0.1, x1 = x0 + w - 0.2, t = y - 0.62 - k * 1.62, face = shade(wood, 1.06);
    solid.at(x0).box(x0, x1, t - 1.42, t, 0.94, 1.16, face, { bevel: 0.07 }).brick(x0 + 0.16, x1 - 0.16, t - 1.24, t - 0.18, 1.15, 1.168, shade(wood, 0.93));
    const cx = (x0 + x1) / 2; if (k % 2 === (n > 2 ? i % 2 : 0)) solid.at(x0).box(cx - 0.16, cx + 0.16, t - 0.86, t - 0.56, 1.14, 1.42, IVORY, { bevel: 0.08 }); else solid.at(x0).box(cx - 0.42, cx + 0.42, t - 0.8, t - 0.62, 1.14, 1.36, CORAL, { bevel: 0.06 });
  }
}
function deskRoof({ solid, rnd }, b) {
  const m = solid.at(b.x0), tall = b.y1 - b.y0 > 2, len = b.x1 - b.x0;
  hang(m, b, HONEY);
  if (!tall) { m.box(b.x0, b.x1, b.y0, b.y1, -1.5, 0.3, '#f5d77a', { bevel: 0.05 }); for (let i = 1, n = Math.floor(len / 0.2); i < n; i++) m.brick(b.x0 + i * 0.2 - 0.012, b.x0 + i * 0.2 + 0.012, b.y1 - (i % 5 ? 0.16 : 0.3), b.y1 - 0.02, 0.29, 0.306, DARK); return; }
  let y = b.y0, k = 0;
  while (y < b.y1 - 0.4) {                                 // card boxes piled on a board
    const h = Math.min(1.9 + rnd() * 0.5, b.y1 - y), hex = rnd.pick(['#c89a72', '#b9785c', '#8895b3', '#d9ae86']), o = k ? rnd() * 0.18 : 0;
    m.box(b.x0 + o, b.x1 - o * 0.6, y, y + h - 0.02, -1.6, 0.32, hex, { bevel: 0.06 }).box(b.x0 + o - 0.04, b.x1 - o * 0.6 + 0.04, y + h - 0.5, y + h - 0.02, -1.64, 0.36, shade(hex, 1.1), { bevel: 0.05 });
    const cx = (b.x0 + b.x1) / 2; m.brick(cx - len * 0.24, cx + len * 0.24, y + 0.3, y + h - 0.75, 0.31, 0.335, LABEL); m.brick(cx - len * 0.18, cx + len * 0.12, y + 0.55, y + 0.62, 0.33, 0.342, '#8a8178'); m.brick(cx - len * 0.18, cx + len * 0.18, y + 0.78, y + 0.85, 0.33, 0.342, '#8a8178');
    y += h; k++;
  }
}

// ==================================================================== 3. El teclado
function keyBlock(kit, b) { keySlab(kit, b, { body: '#e6d2ba' }); legs(kit.solid.at(b.x0), b, -0.6, '#c98d7c', 0.6); }
function keyRoof({ solid, rnd }, b) {
  const m = solid.at(b.x0), len = b.x1 - b.x0, tall = b.y1 - b.y0 > 2, n = Math.max(1, Math.round(len / 1.05)), w = len / n;
  hang(m, b, '#c98d7c');
  if (!tall) { m.box(b.x0, b.x1, b.y0, b.y1, -1.5, 0.3, '#e6d2ba', { bevel: 0.1 }); return; }
  m.box(b.x0, b.x1, b.y0, b.y1, -1.6, 0.02, '#e6d2ba', { bevel: 0.12 });          // a keyboard standing on its side, keys towards us
  for (let y = b.y0 + 0.08, r = 0; y < b.y1 - 0.9; y += 1.04, r++) for (let i = 0; i < n; i++) m.within({ x: b.x0 + (i + 0.5) * w, y: y + 0.52, rx: Math.PI / 2 }, () => m.key(0, 0, 0, w * 0.93, 0.97, 0.34, rnd() < 0.08 ? CORAL : shade(KEY, 0.9 + rnd() * 0.16), { taper: 0.09, low: 0.6 }));
}

// ==================================================================== the end of every level: a big Enter key (or, at last, the empty place)
function endKeys(kit, b) {
  const g = kit.w.goal, home = kit.w.home;
  keySlab(kit, b, { body: '#e6d2ba', set: kit.w.world === 3 ? SIGNS : ROWS, free: (x, z) => (home ? Math.abs(x - g.x - 0.1) < 0.95 && Math.abs(z) < 0.6 : x > g.x - 1.35 && x < g.x + 2 && z > -1.6 && z < 1.6) }); legs(kit.solid.at(b.x0), b, -0.6, ['#7b4a3c', '#a06c42', '#c98d7c', '#8a5238'][kit.w.world], 0.6);
}
function goalKey({ stage, solid }, g, home) {
  const group = new THREE.Group(), m = new Mesher(), sign = new THREE.Group(); let light = 0, press = 0;
  if (home) {                                              // a dark socket with the switch still in it
    const s = solid.at(g.x); s.box(g.x - 0.72, g.x + 0.92, g.y - 0.44, g.y - 0.3, -0.62, 0.62, '#1f2732', { bevel: 0.03 }).box(g.x - 0.22, g.x + 0.42, g.y - 0.32, g.y - 0.12, -0.32, 0.32, '#f4ecd8', { bevel: 0.06 }).box(g.x - 0.02, g.x + 0.22, g.y - 0.14, g.y + 0.04, -0.12, 0.12, CORAL, { bevel: 0.04 });
  } else {
    m.key(0, -0.55, 0, 3.05, 2.95, 0.55, CORAL, { taper: 0.14, cut: 0.16, low: 0.6 }); const cap = m.mesh(gloss); const ink = letter('enter', 1.75, IVORY); ink.position.set(0, 0.006, 0); group.add(cap, ink); group.position.set(g.x + 0.3, g.y, 0); stage.level.add(group);
  }
  // the same sign floating above, turned towards us, to be seen from far away
  const plate = new Mesher().key(0, -0.2, 0, 1.5, 1.5, 0.34, home ? KEY : CORAL, { taper: 0.12, low: 0.7 }).mesh(gloss), mark = letter(home ? 'caps' : 'enter', 0.92, IVORY); mark.position.y = 0.146; sign.add(plate, mark); sign.rotation.x = Math.PI / 2 - 0.12;
  const holder = new THREE.Group(), halo = glowSprite(home ? MINT : '#ffb08f', 4.6, 0.4); holder.add(sign, halo); holder.position.set(g.x + 0.3, g.y + 3.1, -0.4); stage.level.add(holder);
  return {
    set(v) { light = v; press = 0; holder.visible = true; group.position.y = g.y; },
    push() { light = 1; },
    get depth() { return press * 0.26; },
    update(dt, t) { press = follow(press, light, 16, dt); if (!home) group.position.y = g.y - press * 0.26; holder.position.y = g.y + 3.1 + Math.sin(t * 2) * 0.14 + press * 1.2; holder.rotation.y = Math.sin(t * 1.3) * 0.3; const k = Math.max(0.001, 1 - press); holder.scale.setScalar(k); halo.material.opacity = 0.36 + Math.sin(t * 3) * 0.08; },
  };
}

// ==================================================================== things that move
const MOVERS = {
  lamp, door,
  eraser({ solid, stage, rnd, w }, b) {
    const len = b.x1 - b.x0, cx = (b.x0 + b.x1) / 2, group = new THREE.Group(), m = new Mesher(), h = 1.15; let sq = 0, v = 0;
    m.box(-len / 2, len / 2, -h, 0, -0.95, 0.95, '#f0968a', { bevel: 0.13 }).box(-len * 0.3, len * 0.3, -h - 0.02, 0.025, -0.98, 0.98, IVORY, { bevel: 0.05 }).box(-len * 0.3, -len * 0.12, -h - 0.03, 0.03, -0.985, 0.985, KEY, { bevel: 0.04 }).box(len * 0.12, len * 0.3, -h - 0.03, 0.03, -0.985, 0.985, KEY, { bevel: 0.04 });
    group.add(m.mesh(matte)); group.position.set(cx, b.y1, 0); stage.level.add(group);
    pedestal(solid.at(cx), cx, b.y1 - h - 0.02, len, rnd, w.world);
    return { id: b.id, x: cx, hit() { v = -9; }, update(tick, s, dt) { for (let i = 0; i < 4; i++) { v += (-sq * 620 - v * 13) * dt / 4; sq += v * dt / 4; } sq = clamp(sq, -0.5, 0.35); group.scale.set(1 - sq * 0.35, 1 + sq, 1 - sq * 0.35); group.position.y = b.y1 + h * sq; } };
  },
  sink({ solid, stage, rnd }, b) {
    const len = b.x1 - b.x0, cx = (b.x0 + b.x1) / 2, group = new THREE.Group(), g = rnd.pick([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']), ch = letter(g, 0.95, IVORY), tilt = (rnd() - 0.5) * 1.4;
    group.add(new Mesher().key(0, -0.72, 0, len, 2.1, 0.72, shade('#c25f6f', 0.96 + rnd() * 0.1), { taper: 0.17, cut: 0.15, low: 0.62 }).mesh(gloss)); ch.position.y = 0.006; group.add(ch); group.position.set(cx, b.y1, 0); stage.level.add(group);
    const m = solid.at(cx); m.box(cx - 0.42, cx + 0.42, b.y1 - 1.75, b.y1 - 1.25, -0.42, 0.42, IVORY, { bevel: 0.07 }).box(cx - 0.75, cx + 0.75, b.y1 - 2.7, b.y1 - 1.7, -0.75, 0.75, DARK, { bevel: 0.1 }).brick(cx - 0.4, cx + 0.4, b.y1 - 16, b.y1 - 2.6, -0.4, 0.4, shade(DARK, 0.8));
    m.coil(cx, b.y1 - 1.7, b.y1 - 0.66, 0, 0.56, 0.055, 4, '#c8d2de');
    return { id: b.id, x: cx, update(tick, s) { const at = s.sink[b.sink], age = at >= 0 ? (tick - at) * TICK : -1, o = sinkOffset(s, b, tick), shaking = age >= 0 && o === 0 ? Math.sin(tick * 1.9) * 0.035 * (0.4 + age / TUNE.sinkDelay) : 0; group.visible = o > -14; group.position.set(cx + shaking, b.y1 + o - (age >= 0 ? Math.min(0.06, age) : 0), 0); group.rotation.z = -tilt * Math.min(1, -o / 6); } };
  },
  lift({ solid, stage, rnd, w }, b) {
    const len = b.x1 - b.x0, cx = (b.x0 + b.x1) / 2, group = new THREE.Group(), m = new Mesher(), low = b.y1 - 5.2, tint = ['#dba24b', '#f3a48f', CORAL, '#e3a53c'][w.world];
    m.box(-len / 2, len / 2, -0.34, 0, -1.25, 1.2, tint, { bevel: 0.08 }).box(-len / 2 + 0.12, len / 2 - 0.12, -0.62, -0.32, -1.1, 1.05, PAPER, { bevel: 0.04 }); const arrows = letter('lift', 1.15, DARK); arrows.position.y = 0.006; arrows.rotation.y = 0; group.add(m.mesh(matte), arrows);
    const coil = new Mesher().coil(0, 0, 1, 0, 0.78, 0.09, 7, '#c8d2de', { steps: 12, sides: 6 }).mesh(gloss); stage.level.add(group, coil); coil.position.set(cx, low, 0); group.position.x = cx;
    pedestal(solid.at(cx), cx, low, 2.4, rnd, w.world);
    return { id: b.id, x: cx, update(tick) { const y = b.y1 + liftOffset(b.lift, tick); group.position.y = y; coil.scale.y = y - 0.6 - low; } };
  },
  key({ solid, stage, rnd }, b) {
    const len = b.x1 - b.x0, cx = (b.x0 + b.x1) / 2, group = new THREE.Group(), g = rnd.pick([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']), ch = letter(g, 1.05, IVORY);
    group.add(new Mesher().key(0, -0.95, 0, len - 0.04, 2.3, 0.95, shade('#6d86ad', 0.96 + rnd() * 0.1), { taper: 0.18, cut: 0.16, low: 0.55 }).box(-0.4, 0.4, -4.5, -0.9, -0.4, 0.4, IVORY, { bevel: 0.05 }).mesh(gloss)); ch.position.y = 0.006; group.add(ch); group.position.x = cx; stage.level.add(group);
    const m = solid.at(cx), base = b.y1 - b.lift.amp - 1.1; m.box(b.x0 + 0.02, b.x1 - 0.02, base - 1.1, base, -1.5, 1.35, '#e6d2ba', { bevel: 0.12, low: 0.7 }).brick(cx - 0.35, cx + 0.35, base - 14, base - 1, -0.9, -0.3, '#c98d7c');
    let down = false; return { id: b.id, x: cx, update(tick, s, dt, x) { const o = liftOffset(b.lift, tick); group.position.y = b.y1 + o; const now = o < -b.lift.amp * 0.8, far = Math.abs(x - cx); if (now !== down && far < stage.wide * 0.8) stage.noise?.('type', { far, voice: b.id, side: ((cx - x) / stage.wide) * 2, up: down }); down = now; } };
  },
};
/** What small things stand on. */
function pedestal(m, cx, top, len, rnd, world) {
  if (world === 3) return spools(m, cx, top, len, rnd);
  if (world === 2) { m.box(cx - len / 2 - 0.1, cx + len / 2 + 0.1, top - 0.8, top, -1.2, 1.15, '#e6d2ba', { bevel: 0.12 }).brick(cx - 0.35, cx + 0.35, top - 14, top - 0.7, -0.6, 0.1, '#c98d7c'); return; }
  let y = top; for (let n = 0; y > top - 7; n++) { const h = 0.3 + rnd() * 0.5, o = rnd() * 0.24; m.within({ x: cx, ry: (rnd() - 0.5) * 0.16 }, () => m.box(-len / 2 - o, len / 2 + o, y - h, y, -1.15, 1.1, NOTES[Math.floor(rnd() * NOTES.length)], { bevel: 0.035 })); y -= h + 0.012; }
}

/** A rubber stamp that slams down by the clock, and its mark on the table: do not stand there. */
function stamp({ stage, solid }, z) {
  const cx = z.x + z.len / 2, half = z.len / 2, group = new THREE.Group(), m = new Mesher();
  m.box(-half, half, 0, 0.34, -1.15, 1.1, '#c8454f', { bevel: 0.05 }).box(-half + 0.04, half - 0.04, 0.32, 0.9, -1.1, 1.05, '#8a4b33', { bevel: 0.1 }).cyl(0, 0.88, 1.25, 0, 0.62, 0.34, '#a45c3e', { sides: 10 }).cyl(0, 1.24, 2.1, 0, 0.3, 0.44, '#a45c3e', { sides: 10 }).cyl(0, 2.08, 2.5, 0, 0.62, 0.62, '#8a4b33', { sides: 10 }).cyl(0, 2.49, 2.72, 0, 0.62, 0.36, '#8a4b33', { sides: 10 });
  group.add(m.mesh(gloss)); group.position.set(cx, z.y, 0); stage.level.add(group);
  const s = solid.at(cx), y = z.y + 0.008, line = (x0, x1, z0, z1) => s.brick(x0, x1, y - 0.01, y, z0, z1, '#c8454f');
  line(cx - half, cx + half, 0.98, 1.08); line(cx - half, cx + half, -1.08, -0.98); line(cx - half, cx - half + 0.1, -1, 1); line(cx + half - 0.1, cx + half, -1, 1);
  for (let i = -2; i <= 2; i++) s.within({ x: cx + i * half * 0.36, y: 0, ry: 0.7 }, () => s.brick(-0.07, 0.07, y - 0.01, y, -0.72, 0.72, '#d9737a'));
  let was = 1; return { x: cx, update(tick, st, dt, x) {
    const o = stampOffset(z.stamp, tick), t = (tick * TICK) / z.stamp.period + z.stamp.phase, f = t - Math.floor(t), warn = f > 0.4 && f < 0.52 ? (f - 0.4) / 0.12 : 0;
    group.position.set(cx + Math.sin(tick * 1.7) * 0.045 * warn, z.y + o + warn * 0.12, 0); group.rotation.z = Math.sin(tick * 1.3) * 0.012 * warn;
    if (o < 0.02 && was > 0.02) { const far = Math.abs(x - cx); if (far < stage.wide * 0.8) { stage.noise?.('stamp', far); stage.shake = Math.max(stage.shake, 0.62 * (1 - far / (stage.wide * 0.8))); stage.bits.burst({ x: cx, y: z.y + 0.05, count: 12, colors: ['#f0e4cc', '#d9737a'], size: 0.13, spread: 6, up: 1.6, life: 0.4, wide: half * 0.8 }); } } was = o;
  } };
}

function saltHeap(m, z, rnd) {
  const n = Math.round(9 * z.len) + 4;
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n, mid = 1 - Math.abs(f - 0.5) * 1.1, s = (0.2 + rnd() * 0.26) * (0.7 + mid * 0.5), x = z.x + 0.14 + f * (z.len - 0.28), zz = (rnd() - 0.5) * 1.5;
    m.within({ x, y: z.y + s * 0.3, z: zz, rx: rnd() * 1.2, ry: rnd() * 3, rz: rnd() * 1.2 }, () => m.box(-s / 2, s / 2, -s / 2, s / 2, -s / 2, s / 2, rnd() < 0.3 ? '#cfe2f7' : '#ffffff', { bevel: s * 0.13 }));
  }
  for (let i = 0; i < 4; i++) { const s = 0.4 + rnd() * 0.16; m.within({ x: z.x + z.len * (0.2 + 0.2 * i), y: z.y + s * 0.42, z: (rnd() - 0.4) * 0.6, rx: rnd(), ry: rnd() * 3, rz: 0.5 + rnd() * 0.5 }, () => m.box(-s / 2, s / 2, -s / 2, s / 2, -s / 2, s / 2, '#ffffff', { bevel: s * 0.12 })); }
}

function arrowKey({ stage }, p) {
  const cx = p.x + p.len / 2, group = new THREE.Group(), cap = new Mesher().key(0, -0.3, 0, p.len + 0.3, 1.7, 0.42, CORAL, { taper: 0.1, cut: 0.12, low: 0.7 }).mesh(gloss), mark = letter('right', 0.95, IVORY); mark.position.y = 0.126; group.add(cap, mark); group.position.set(cx, p.y - 0.06, 0);
  const halo = glowSprite('#ff9a73', 3.4, 0.35); halo.position.set(cx, p.y + 0.4, 0.2);
  const signs = [0, 1, 2].map(i => { const s = letter('right', 0.62, '#ff9a73'); s.material = cutout(s.material.alphaMap, '#ff9a6e'); s.rotation.x = Math.PI / 2; s.position.set(cx + 0.9 + i * 0.85, p.y + 1.5, -1); return s; });
  stage.level.add(group, halo, ...signs); let press = 0;
  return { x: cx, update(tick, s, dt, x) { const on = s.ground >= 0 && Math.abs(x - cx) < p.len / 2 + 0.5 && Math.abs(s.y - p.y) < 0.3; press = follow(press, on ? 1 : 0, on ? 40 : 8, dt); group.position.y = p.y - 0.06 - press * 0.13; halo.material.opacity = 0.3 + 0.14 * Math.sin(tick * 0.06) + press * 0.4; signs.forEach((g, i) => { const v = Math.max(0, Math.sin(tick * 0.055 - i * 0.9)); g.material.color.set('#ff9a6e').multiplyScalar(0.35 + 2.4 * v * v); g.scale.setScalar(0.62 * (0.92 + 0.16 * v)); }); } };
}

/** One of the lost keys, turned towards us. */
function floatingKey(stage, l, i) {
  const group = new THREE.Group(), face = new THREE.Group(), cap = new Mesher().key(0, -0.26, 0, 0.98, 0.98, 0.46, IVORY, { taper: 0.11, cut: 0.12, low: 0.62 }).mesh(gloss), mark = letter(l.ch, 0.62, '#c25a45'); mark.position.y = 0.206;
  face.add(cap, mark); face.rotation.x = Math.PI / 2 - 0.1; const halo = glowSprite('#ffe9b8', 2.9, 0.5); halo.position.z = -0.5; group.add(face, halo); group.position.set(l.x, l.y, 0); stage.level.add(group);
  return { group, x: l.x, y: l.y, i, gone: false, pop: 0 };
}

/** The little light of a keyboard: green once he has been here. */
function checkLight({ stage, solid }, c) {
  const x = c.x, y = c.y, m = solid.at(x); m.box(x - 0.42, x + 0.42, y - 0.02, y + 0.16, -1.62, -0.98, IVORY, { bevel: 0.05 }).box(x - 0.09, x + 0.09, y + 0.1, y + 1.25, -1.39, -1.21, IVORY, { bevel: 0.03 }).box(x - 0.36, x + 0.36, y + 1.2, y + 1.78, -1.5, -1.1, IVORY, { bevel: 0.09 });
  const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.1), new THREE.MeshBasicMaterial({ color: '#3a4a48' })), halo = glowSprite('#7dffce', 3.2, 0); bulb.position.set(x, y + 1.49, -1.08); halo.position.set(x, y + 1.49, -0.9); stage.level.add(bulb, halo);
  return { set(on) { bulb.material.color.set(on ? '#8dffd2' : '#55423f').multiplyScalar(on ? 3.2 : 1); halo.material.opacity = on ? 0.5 : 0; } };
}

// ==================================================================== the cat
const FUR = made('fur', '#3a3744'), FUR2 = made('fur', '#4a4655');
function catHead(m, asleep) {
  m.box(-2.6, 2.6, -1.9, 1.9, -1.7, 1.7, FUR, { bevel: 0.5 });
  for (const s of [-1, 1]) { m.within({ x: s * 1.75, y: 1.6, z: -0.2, rz: -s * 0.16 }, () => m.loft([[[-0.85, 0, 0.55], [0.85, 0, 0.55], [0.85, 0, -0.55], [-0.85, 0, -0.55]], [[-0.12, 1.65, 0.14], [0.12, 1.65, 0.14], [0.12, 1.65, -0.14], [-0.12, 1.65, -0.14]]], FUR)); m.within({ x: s * 1.75, y: 1.75, z: 0.16, rz: -s * 0.16 }, () => m.loft([[[-0.5, 0, 0.45], [0.5, 0, 0.45], [0.5, 0, 0.2], [-0.5, 0, 0.2]], [[-0.06, 1.05, 0.16], [0.06, 1.05, 0.16], [0.06, 1.05, 0.1], [-0.06, 1.05, 0.1]]], '#d98d8d')); }
  m.box(-1.15, 1.15, -1.45, -0.3, 1.4, 2.1, IVORY, { bevel: 0.28 }).box(-0.3, 0.3, -0.62, -0.3, 1.95, 2.24, '#d98d8d', { bevel: 0.08 });
  for (const s of [-1, 1]) for (const k of [0, 1]) m.within({ x: s * 1.1, y: -0.75 - k * 0.28, z: 1.95, rz: s * (0.12 - k * 0.2) }, () => m.brick(s > 0 ? 0 : -1.7, s > 0 ? 1.7 : 0, -0.02, 0.02, -0.02, 0.02, IVORY));
  if (asleep) for (const s of [-1, 1]) m.box(s * 1.25 - 0.55, s * 1.25 + 0.55, 0.28, 0.42, 1.66, 1.76, '#1d1a24', { bevel: 0.03 });
}
function sleepingCat(stage, x, w) {
  const m = new Mesher(), group = new THREE.Group(), y = floorAt(w, x) + 0.4;
  m.box(-4.2, 3.6, -2.2, 1.5, -2, 1.6, FUR, { bevel: 0.9 }).box(-3.4, 2.6, 1.1, 2.1, -1.6, 1.2, FUR2, { bevel: 0.5 }); m.within({ x: 3.4, y: -0.5, z: 1.2, ry: -0.25, s: 0.86 }, () => catHead(m, true)); m.box(-4.6, 1.2, -2.2, -1.2, 1.5, 2.5, FUR2, { bevel: 0.4 }).box(0.9, 2, -2.2, -1.15, 1.45, 2.55, IVORY, { bevel: 0.4 });
  const mesh = m.mesh(matte), base = new Mesher().box(-6, 7, -3.1, -2.2, -3, 3.2, ['#7b4a3c', '#a06c42', '#e6d2ba', '#8a5238'][w.world], { bevel: 0.14 }).brick(-5, -4.4, -22, -3, -1, 0, '#5a3a35').brick(5.4, 6, -22, -3, -1, 0, '#5a3a35').mesh(matte); group.add(mesh, base); group.position.set(x, y, -7.5); stage.level.add(group);
  stage.moving.push({ x, update() { const k = 1 + Math.sin(stage.time * 1.4) * 0.018; mesh.scale.set(1, k, 1); mesh.position.y = 2.2 * (k - 1); } });
}
class Cat {
  constructor(stage) {
    this.stage = stage; this.step = 0; this.pawX = -20; this.pawY = 0; this.headX = -30; this.headY = 4; this.pat = 0;
    const h = new Mesher(); catHead(h, false); this.head = h.mesh(matte); this.eyes = new THREE.Group();
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.95, 0.12), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd560').multiplyScalar(2.6), fog: false })), p = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.86, 0.06), new THREE.MeshBasicMaterial({ color: '#1d1a24', fog: false })), g = glowSprite('#ffd76a', 3.4, 0.35); e.position.set(s * 1.25, 0.42, 1.72); p.position.set(s * 1.25 + 0.12, 0.42, 1.8); g.position.set(s * 1.25, 0.42, 2); this.eyes.add(e, p, g); }
    this.head.add(this.eyes); this.head.scale.setScalar(1.12);
    const p = new Mesher(); p.box(-1.9, 0, 0, 1.35, -0.95, 0.95, IVORY, { bevel: 0.32 }).box(-2.5, -1.5, 0.15, 1.5, -0.85, 0.85, FUR, { bevel: 0.24 }); for (const z of [-0.62, 0, 0.62]) p.box(-0.5, 0.14, 0, 0.72, z - 0.27, z + 0.27, IVORY, { bevel: 0.15 }); this.paw = p.mesh(matte);
    this.arm = new Mesher().box(-0.62, 0.62, 0, 1, -0.62, 0.62, FUR, { bevel: 0.2 }).mesh(matte); this.arm.castShadow = false;
    stage.level.add(this.head, this.paw, this.arm);
  }
  reset(s) { this.pawX = s.paw - 3; this.headX = s.x - 14; this.headY = s.y + 4; this.pat = 0; }
  update(dt, s, x, y) {
    if (s.paw < -1e8) return; const w = this.stage.world;
    this.pawX = follow(this.pawX, s.dead === 'cat' ? x + 0.75 : s.paw, 18, dt); this.step += dt * 5.2;
    const g = groundAt(w, this.pawX - 0.6), up = Math.max(0, Math.sin(this.step)) * 1.1; this.pawY = follow(this.pawY, s.dead === 'cat' ? y + 0.42 : g + up, 12, dt);
    this.paw.position.set(this.pawX, this.pawY, 0); this.paw.rotation.z = s.dead === 'cat' ? 0 : 0.1 + up * 0.2;
    this.headX = follow(this.headX, this.pawX - (this.stage.tall ? 3.4 : 5.4), 3.2, dt); this.headY = follow(this.headY, g + 3.7 + Math.sin(this.step * 0.5) * 0.3, 2.6, dt); this.head.position.set(this.headX, this.headY, -4.6); this.head.rotation.set(0.12, 0.42, Math.sin(this.step * 0.5) * 0.05);
    const a = this.arm, ax = this.pawX - 1.9, ay = this.pawY + 0.75, bx = this.headX - 1.6, by = this.headY - 3.4, bz = -4, len = Math.hypot(bx - ax, by - ay, bz); a.position.set(ax, ay, 0); a.scale.set(1, len, 1); a.quaternion.setFromUnitVectors(UP, V.set((bx - ax) / len, (by - ay) / len, bz / len));
  }
}
const UP = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3();
/** The top of what there is under a place. */
export function groundAt(w, x) { let top = -99; for (const b of w.solids) if (b.kind !== 'roof' && b.kind !== 'door' && b.x0 - 0.8 < x && b.x1 + 0.8 > x && b.y1 > top) top = b.y1; return top > -90 ? top : floorAt(w, x); }

// ==================================================================== the room behind
export const PLACES = [
  ({ solid, lamp, rnd, stage, w }, first, last) => {       // La repisa: more shelves, and a window with the moon
    const x0 = first.x0 - 16, x1 = last.x1 + 22, windows = w.title ? [0.4] : []; if (!w.title) for (let x = x0 + 22; x < x1; x += 46 + rnd() * 10) windows.push(x);
    if (!w.title) shelfBlock({ solid, rnd }, { x0: first.x0 - 13, x1: first.x0 - 1.4, y1: first.y1 + 2.4 }); shelfBlock({ solid, rnd }, { x0: last.x1 + 1.6, x1: last.x1 + 13, y1: last.y1 + 1.6 });
    for (let x = x0; x < x1; x += 11.5) {
      const near = windows.some(v => Math.abs(v - x - 5.5) < 10.5), mid = floorAt(w, x + 5);
      if (near) continue;
      for (let r = -2; r < 5; r++) {
        const y = Math.round(mid) + r * 5.1 - 3.4, z = -8.6, m = solid.at(x), wood = '#7b4a3c'; m.box(x, x + 11.4, y - 0.34, y, z - 1.4, z + 1.4, wood, { bevel: 0.05 });
        let bx = x + 0.3; const end = x + 11.1; while (bx < end - 0.4) { const run = 1.2 + rnd() * 4.2, stop = Math.min(end, bx + run); while (bx < stop - 0.3) { const bw = 0.34 + rnd() * 0.5, bh = 2.3 + rnd() * 1.6, hex = shade(rnd.pick(BOOKS), 0.8); m.brick(bx, bx + bw - 0.02, y, y + bh, z - 1.1, z + 0.75 + rnd() * 0.3, hex, 0.7); if (rnd() < 0.4) m.brick(bx + 0.04, bx + bw - 0.06, y + bh * 0.78, y + bh * 0.84, z + 1.05, z + 1.07, shade(hex, 1.4)); bx += bw; } bx += 0.5 + rnd() * 1.7; if (rnd() < 0.42 && bx < end - 2.2) { ornament(m, bx + 0.6, y, z + 0.3, rnd); bx += 2; } }
      }
      for (const px of [x - 0.1]) solid.at(x).box(px - 0.2, px + 0.2, mid - 20, mid + 26, -10, -7.1, '#6c3f35', { bevel: 0.05 });
    }
    const hooks = []; for (let x = x0 - 3; x < x1 + 8; x += 6.4 + rnd() * 2.2) hooks.push([x, floorAt(w, x + 3) + 6.6 + rnd() * 1.3]); fairy(x => solid.at(x), lamp, hooks, -6.9, ['#ffb04a', '#ff8f3a', '#ffc872']);
    for (let x = x0 + 12; x < x1; x += 27 + rnd() * 8) if (!windows.some(v => Math.abs(v - x) < 12)) nightLamp(stage, solid.at(x), lamp, x, Math.round(floorAt(w, x + 5)) + 1.7, -6.7);
    for (let x = x0 + 4; x < x1; x += 21 + rnd() * 9) if (!windows.some(v => Math.abs(v - x) < 12)) nightLamp(stage, solid.at(x), lamp, x, Math.round(floorAt(w, x + 5)) - 8.5, -6.7);
    for (const x of windows) if (w.title) moonWindow(stage, solid.at(x), lamp, x, 5.6, rnd, [stage.tall ? 2.6 : -4.3, stage.tall ? 5 : 1.6, 1.25], 7, 9); else moonWindow(stage, solid.at(x), lamp, x, floorAt(w, x) + 5.6, rnd);
  },
  ({ solid, lamp, far, rnd, stage, w }, first, last) => {  // El escritorio: a forest of pencils, and the lamp
    const x0 = first.x0 - 16, x1 = last.x1 + 22;
    if (!w.title) deskBlock({ solid, rnd }, { x0: first.x0 - 13, x1: first.x0 - 1.4, y1: first.y1 + 2.2 }); deskBlock({ solid, rnd }, { x0: last.x1 + 1.6, x1: last.x1 + 13, y1: last.y1 + 1.4 });
    for (let x = x0; x < x1; x += 7 + rnd() * 6) { const y = floorAt(w, x); (rnd() < 0.62 ? pencilCup : rnd() < 0.6 ? tapeAndClips : mug)(solid.at(x), x, y - 1.6 - rnd() * 1.6, -6.4 - rnd() * 2.4, rnd); }
    for (let x = x0; x < x1; x += 2.1 + rnd() * 3.4) { const y = floorAt(w, x), z = -13 - rnd() * 5, h = 1.5 + rnd() * 10, r = 0.42 + rnd() * 0.3; solid.at(x).within({ x, y: y - 12, z, rz: (rnd() - 0.5) * 0.22 }, () => pencil(solid.at(x), 0, 0, 12 + h, 0, r, rnd.pick(['#d9a24b', '#c8584a', '#3f5f8f', '#8a9a5e', '#e8d5ae', '#b06a84']), rnd)); }
    for (let x = x0 + 14; x < x1; x += 44 + rnd() * 12) deskLamp(stage, solid.at(x), lamp, x, floorAt(w, x), rnd);
    for (let x = x0 + 40; x < x1; x += 52 + rnd() * 14) pinboard(solid.at(x), x, floorAt(w, x) + 8, rnd);
    for (let x = x0 + 16; x < x1; x += 52 + rnd() * 10) screen(stage, solid.at(x), lamp, x, floorAt(w, x) + 6.4, rnd); city(far, x0, x1, w, rnd);
  },
  (kit, first, last) => {                                  // El teclado: a big window at dawn, block clouds, the sun
    const { solid, rnd, stage, w } = kit, x0 = first.x0 - 18, x1 = last.x1 + 24, day = (w.n - 8) / 3;
    if (!w.title) keyBlock(kit, { x0: first.x0 - 13, x1: first.x0 - 1.2, y1: first.y1 + 1.8 });
    for (let x = x0; x < x1; x += 6 + rnd() * 7) { const y = floorAt(w, x) + 2 + rnd() * 13, z = -14 - rnd() * 14; cloud(solid.at(x), x, y, z, 0.8 + rnd() * 1.1, rnd); }
    for (let x = x0; x < x1; x += 5 + rnd() * 5) { const y = floorAt(w, x) - 5.4 - rnd() * 2; cloud(solid.at(x), x, y, -5 - rnd() * 12, 1.1 + rnd() * 1.2, rnd); }
    for (let x = x0 + 10; x < x1; x += 26) { const m = solid.at(x), y = floorAt(w, x); m.box(x - 0.45, x + 0.45, y - 24, y + 34, -34, -33.2, '#f7d9c0', { bevel: 0.1 }); }
    const sun = new THREE.Group(), disc = new THREE.Mesh(new THREE.CircleGeometry(4.6, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe9b0').multiplyScalar(3.4), fog: false })), halo = glowDisc('#ffc070', 40, w.title ? 0.42 : 0.7); sun.add(disc, halo); halo.position.z = -0.5; stage.level.add(sun); stage.glare = { disc, power: w.title ? 0.16 : 0.5 }; if (w.title) disc.scale.setScalar(0.72);
    stage.moving.push({ get x() { return stage.focus.x; }, update() { sun.position.set(stage.focus.x + stage.wide * (stage.tall ? 0.34 : 0.62), stage.focus.y + mix(1.5, 9, day) + (stage.tall ? 5 : 0), -44); } });
  },
  shopPlace,                                               // El taller
];

/** What goes by in front of the lens in each place: (mesher, x, z, dice). Zero is a bit below the foot of the picture. */
const CLOSE = [
  (m, x, z, rnd) => { if (rnd() < 0.55) plant(m, x, -0.5, z, 1.7, rnd); else for (let i = 0, y = -0.4, n = 2 + Math.floor(rnd() * 3); i < n; i++) { const w = 1.7 + rnd() * 0.5, h = 0.5 + rnd() * 0.25; m.within({ x, y, z, ry: (rnd() - 0.5) * 0.5 }, () => lyingBook(m, -w, w, 0, h, -0.8, 0.8, shade(rnd.pick(BOOKS), 0.6), true)); y += h; } },
  (m, x, z, rnd) => { for (let i = 0, n = 2 + Math.floor(rnd() * 3); i < n; i++) m.within({ x: x + i * 1.1, y: -4, z, rz: (rnd() - 0.5) * 0.5 }, () => pencil(m, 0, 0, 5.2 + rnd() * 1.6, 0, 0.42, shade(rnd.pick(['#d9a24b', '#c8584a', '#3f5f8f', '#8a9a5e', '#b06a84']), 0.7), rnd)); },
  (m, x, z, rnd) => cloud(m, x, 0.1, z, 0.62 + rnd() * 0.4, rnd),
  (m, x, z, rnd) => { const r = 1 + rnd() * 0.5, h = 1.5 + rnd() * 0.7, hex = rnd.pick(['#c8584a', '#d9a24b', '#3f7f8a', '#5b6fb0']); m.cyl(x, -0.6, h, z, r * 0.78, r * 0.78, shade(hex, 0.7), { sides: 16 }).cyl(x, h, h + 0.24, z, r, r, '#8f8066', { sides: 18 }); },
];
/** A small lamp left on, on one of the shelves behind. */
function nightLamp(stage, m, lamp, x, y, z) {
  m.cyl(x, y, y + 0.16, z, 0.62, 0.56, '#d9a24b', { sides: 14 }).cyl(x, y + 0.16, y + 1.2, z, 0.09, 0.09, '#d9a24b', { sides: 8 }); const s = lamp; s.sign(x - 0.74, x + 0.74, y + 1.12, y + 1.3, z + 0.76, '#ffd08a', 5);
  for (let i = 0; i < 5; i++) { const f = i / 5, g = (i + 1) / 5, a = 0.95 - f * 0.4, b = 0.95 - g * 0.4; s.face([[x - a, y + 1.2 + f * 1.3, z + 0.7], [x + a, y + 1.2 + f * 1.3, z + 0.7], [x + b, y + 1.2 + g * 1.3, z + 0.7], [x - b, y + 1.2 + g * 1.3, z + 0.7]], [0, 0, 1], [2.6 - f * 1.5, 1.15 - f * 0.75, 0.36 - f * 0.26]); }
  const glow = glowDisc('#ff9a45', 13, 0.5); glow.position.set(x, y + 1.6, z - 0.9); stage.level.add(glow);
}
/** Out of the window and far below, a city that has not gone to bed yet: out of focus, only its lights are left. */
function city(far, x0, x1, w, rnd) {
  const lights = ['#ffb14e', '#ffcf86', '#ff8a4a', '#ffc46b', '#ffbe62', '#ffe6bd', '#8fd0ff'];
  for (const [z, top, foot, step, most] of [[-60, '#26406f', '#4a5f92', 6.5, 3], [-46, '#1a2b55', '#2c4274', 8.5, -3]]) for (let x = x0 - 40; x < x1 + 40; x += step * (0.72 + rnd() * 0.6)) {
    const y = floorAt(w, x), bw = step * (0.34 + rnd() * 0.22), roof = y + most - rnd() * 11, c = rgb(top), d = rgb(foot), low = Math.max(d[0] / c[0], d[2] / c[2]);
    far.face([[x - bw, y - 60, z], [x + bw, y - 60, z], [x + bw, roof, z], [x - bw, roof, z]], [0, 0, 1], c, low, y - 34, roof); if (rnd() < 0.3) far.sign(x - 0.13, x + 0.13, roof, roof + 2.6, z, top).sign(x - 0.3, x + 0.3, roof + 2.5, roof + 3.1, z + 0.1, '#ff5a4a', 5);
    const cols = Math.max(2, Math.round(bw * 2 / 1.75)), warm = 0.08 + rnd() * 0.17; for (let r = 0; r < 26; r++) for (let q = 0; q < cols; q++) if (rnd() < warm) { const cx = x + ((q + 0.5) / cols - 0.5) * bw * 1.8, cy = roof - 1.3 - r * 1.55; far.sign(cx - 0.36, cx + 0.36, cy - 0.44, cy + 0.44, z + 0.1, rnd.pick(lights), 0.5 + rnd() ** 3 * 4); }
  }
}
/** A computer that somebody left on: the only blue light in the room. */
function screen(stage, m, lamp, x, y, rnd) {
  const z = -15, w = 6.6, h = 4; m.box(x - w - 0.4, x + w + 0.4, y - h - 0.4, y + h + 0.4, z - 0.7, z, '#26303c', { bevel: 0.16 }).box(x - 0.9, x + 0.9, y - h - 4, y - h, z - 0.6, z - 0.2, '#3a4552', { bevel: 0.1 }).box(x - 3, x + 3, y - h - 4.2, y - h - 3.8, z - 1.6, z + 1.2, '#3a4552', { bevel: 0.12 });
  lamp.sign(x - w, x + w, y - h, y + h, z + 0.02, '#12304a', 1.3).sign(x - w, x - w + 2.6, y - h, y + h, z + 0.03, '#1b4260', 1.3);
  for (let r = 0, by = y + h - 0.8; by > y - h + 0.5; r++, by -= 0.62) { let at = x - w + 3.2 + (r % 5) * 0.4; while (at < x + w - 1.6 && rnd() < 0.8) { const len = 0.5 + rnd() * 1.7; lamp.sign(at, Math.min(at + len, x + w - 0.4), by - 0.13, by + 0.13, z + 0.05, rnd.pick(['#7fe0c8', '#f4a58c', '#9cc4ff', '#ffd98a', '#e8f0ff']), 2); at += len + 0.3; } if (rnd() < 0.7) lamp.sign(x - w + 0.4, x - w + 0.9 + rnd() * 1.4, by - 0.1, by + 0.1, z + 0.05, '#7ba7cc', 1.4); }
  const glow = glowDisc('#4a9ad8', 26, 0.34); glow.position.set(x, y, z - 1); stage.level.add(glow);
}
function ornament(m, x, y, z, rnd) {
  const k = rnd(); if (k < 0.4) plant(m, x, y, z, 1, rnd);
  else if (k < 0.7) { m.box(x - 0.8, x + 0.8, y, y + 2.1, z - 0.1, z + 0.12, '#d9a24b', { bevel: 0.05 }).brick(x - 0.6, x + 0.6, y + 0.2, y + 1.9, z + 0.11, z + 0.14, '#efe3cb').brick(x - 0.35, x + 0.1, y + 0.45, y + 0.85, z + 0.14, z + 0.16, '#b8513e').brick(x - 0.05, x + 0.35, y + 0.45, y + 1.25, z + 0.14, z + 0.16, '#3b6075'); }
  else m.cyl(x, y, y + 0.2, z, 0.6, 0.6, '#d9a24b').cyl(x, y + 0.2, y + 0.95, z, 0.5, 0.12, '#efe3cb').cyl(x, y + 0.95, y + 1.7, z, 0.12, 0.5, '#efe3cb').cyl(x, y + 1.7, y + 1.9, z, 0.6, 0.6, '#d9a24b');
}
export function plant(m, x, y, z, s, rnd) {
  m.cyl(x, y, y + 0.9 * s, z, 0.45 * s, 0.62 * s, '#c96f4f', { sides: 8 });
  for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2 + rnd(), h = (1.3 + rnd() * 1.3) * s, r = (0.6 + rnd() * 0.5) * s, w = 0.17 * s, c = Math.cos(a), d = Math.sin(a), at = (f, side) => [x + c * r * f * f - d * w * side * (1 - f * 0.9), y + 0.8 * s + h * f, z + d * r * f * f + c * w * side * (1 - f * 0.9)], hex = i % 2 ? '#6f8f52' : '#8aa860'; for (let k = 0; k < 3; k++) { const f0 = k / 3, f1 = (k + 1) / 3, q = [at(f0, -1), at(f0, 1), at(f1, 1), at(f1, -1)]; m.face(q, [d, 0.4, c].map(v => v * 0.9), [0.3 + k * 0.06, 0.45 + k * 0.08, 0.16].map((v, j) => v * (i % 2 ? 0.55 : 0.7) * (j === 1 ? 1 : 0.9))); m.face([...q].reverse(), [d, 0.6, 1], [0.24, 0.36, 0.13].map(v => v * (i % 2 ? 0.55 : 0.7))); } }
}
export function moonWindow(stage, m, lamp, x, y, rnd, [mx, my, size] = [2.6, 3.4, 1.75], w = 7.4, h = 9.4) {
  const z = -9.6, wood = '#8a5442';
  lamp.sign(x - w, x + w, y - h, y + h, z - 0.4, '#33407a'); for (let i = 0; i < 26; i++) { const sx = x + (rnd() - 0.5) * w * 1.85, sy = y + (rnd() - 0.4) * h * 1.6, s = 0.05 + rnd() * 0.07; lamp.sign(sx - s, sx + s, sy - s, sy + s, z - 0.36, '#cdd8ff', 2 + rnd() * 5); }
  for (let i = 0; i < 5; i++) lamp.sign(x - w, x + w, y - h + i * 1.1, y - h + (i + 1) * 1.1, z - 0.38, ['#5a4a86', '#504684', '#484382', '#404180', '#39407c'][i]);
  const moon = new THREE.Mesh(new THREE.CircleGeometry(size, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff1d2').multiplyScalar(2.2), fog: false })), halo = glowDisc('#a9bfff', size * 6.2, 0.3); moon.position.set(x + mx, y + my, z - 0.32); halo.position.set(x + mx, y + my, z - 0.35); stage.level.add(moon, halo);
  for (const s of [-1, 1]) m.box(x + s * w - 0.4, x + s * w + 0.4, y - h, y + h, z - 0.4, z + 0.5, wood, { bevel: 0.1 }); for (const s of [-1, 1]) m.box(x - w - 0.4, x + w + 0.4, y + s * h - 0.4, y + s * h + 0.4, z - 0.4, z + (s < 0 ? 1.4 : 0.5), wood, { bevel: 0.1 });
  m.box(x - 0.16, x + 0.16, y - h, y + h, z - 0.3, z + 0.1, wood, { bevel: 0.05 }).box(x - w, x + w, y - 0.16, y + 0.16, z - 0.3, z + 0.1, wood, { bevel: 0.05 });
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const cx = x + s * (w + 0.9 - i * 0.62), len = i === 4 ? 0.7 : 1; m.box(cx - 0.36, cx + 0.36, y - h * 1.05 * len, y + h + 1, z + 0.5 + (i % 2) * 0.24, z + 1 + (i % 2) * 0.24, i % 2 ? '#a5455a' : '#93394f', { bevel: 0.14, low: 0.7 }); }
  m.box(x - w - 2.6, x + w + 2.6, y + h + 0.9, y + h + 1.2, z + 0.7, z + 1, '#d9a24b', { bevel: 0.08 });
  const ray = beam('#a9bfff', 9, 22, 0.15); ray.position.set(x + 4.5, y - 6, -4.2); ray.rotation.z = 0.42; stage.level.add(ray);
}
/** A pencil standing up from y0 to y1, point upwards. */
function pencil(m, x, y0, y1, z, r, hex) {
  const ring = (y, k) => Array.from({ length: 6 }, (_, i) => { const a = (-i / 6) * Math.PI * 2; return [x + Math.cos(a) * k, y, z + Math.sin(a) * k]; }), cone = r * 3.4;
  m.loft([ring(y0, r), ring(y1 - cone, r)], hex, { low: 0.7, capTop: false }).loft([ring(y1 - cone, r), ring(y1 - cone * 0.28, r * 0.28)], '#ecc99a', { capTop: false }).loft([ring(y1 - cone * 0.28, r * 0.28), ring(y1, r * 0.04)], hex);
}
function pencilCup(m, x, y, z, rnd) {
  const hex = rnd.pick(['#c8584a', '#e8d5ae', '#b06a84', '#d9a24b']), r = 1.7;
  for (let i = 0; i < 6; i++) { const a = i * 1.05 + rnd(), rr = 0.75 + rnd() * 0.4; m.within({ x: x + Math.cos(a) * rr, y: y + 0.5, z: z + Math.sin(a) * rr * 0.8, rz: -Math.cos(a) * 0.17, rx: Math.sin(a) * 0.12 }, () => pencil(m, 0, 0, 4.4 + rnd() * 2.4, 0, 0.23 + rnd() * 0.09, rnd.pick(['#d9a24b', '#c8584a', '#3f5f8f', '#8a9a5e', '#f0e4cc', '#b06a84']))); }
  m.cyl(x, y, y + 3.5, z, r * 0.92, r, hex, { sides: 14, low: 0.72 }).cyl(x, y + 2.1, y + 2.7, z, r * 0.99, r * 1.005, shade(hex, 1.25), { sides: 14 }).cyl(x, y + 3.4, y + 3.52, z, r * 1.04, r * 1.04, shade(hex, 1.15), { sides: 14 }).cyl(x, y + 3.5, y + 3.53, z, r * 0.9, r * 0.9, DARK, { sides: 14 });
  m.box(x - 3, x + 3, y - 0.4, y, z - 2.2, z + 2.2, '#b57a49', { bevel: 0.08 }).brick(x - 0.6, x + 0.6, y - 20, y - 0.4, z - 0.6, z + 0.6, '#7d5a48');
}
function mug(m, x, y, z, rnd) {
  const hex = rnd.pick(['#e8d5ae', '#c8584a', '#f3a48f']); m.cyl(x, y, y + 2.8, z, 1.35, 1.5, hex, { sides: 16, low: 0.74 }).cyl(x, y + 2.76, y + 2.79, z, 1.34, 1.34, '#5d3a2e', { sides: 16 }).box(x + 1.4, x + 2.3, y + 2, y + 2.35, z - 0.2, z + 0.2, hex, { bevel: 0.08 }).box(x + 2.05, x + 2.4, y + 0.7, y + 2.3, z - 0.2, z + 0.2, hex, { bevel: 0.08 }).box(x + 1.35, x + 2.3, y + 0.6, y + 0.95, z - 0.2, z + 0.2, hex, { bevel: 0.08 });
  m.box(x - 2.4, x + 3, y - 0.4, y, z - 2, z + 2, '#b57a49', { bevel: 0.08 }).brick(x - 0.6, x + 0.6, y - 20, y - 0.4, z - 0.6, z + 0.6, '#7d5a48');
}
function tapeAndClips(m, x, y, z, rnd) {
  m.box(x - 2.6, x + 2.8, y - 0.4, y, z - 1.8, z + 1.8, '#b57a49', { bevel: 0.08 }).brick(x - 0.6, x + 0.6, y - 20, y - 0.4, z - 0.6, z + 0.6, '#7d5a48');
  const ring = (cx, cy, r0, r1, z0, z1, hex) => { for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2, b = ((i + 1) / 18) * Math.PI * 2, p = (q, r, zz) => [cx + Math.cos(q) * r, cy + Math.sin(q) * r, zz], c = [0, 2, 4].map(k => parseInt(hex.slice(1 + k, 3 + k), 16) / 255).map(v => v ** 2.2), mid = (a + b) / 2; m.face([p(a, r1, z1), p(b, r1, z1), p(b, r1, z0), p(a, r1, z0)].reverse(), [Math.cos(mid), Math.sin(mid), 0], c); m.face([p(a, r0, z1), p(b, r0, z1), p(b, r1, z1), p(a, r1, z1)].reverse(), [0, 0, 1], c); m.face([p(a, r0, z0), p(b, r0, z0), p(b, r0, z1), p(a, r0, z1)].reverse(), [-Math.cos(mid), -Math.sin(mid), 0], c.map(v => v * 0.8)); } };
  ring(x - 0.5, y + 1.55, 0.95, 1.55, z - 0.5, z + 0.5, '#f5d77a'); ring(x - 0.5, y + 1.55, 0.86, 0.97, z - 0.52, z + 0.52, '#f4ecd8');
  for (let i = 0; i < 3; i++) m.box(x + 1.1, x + 2.5, y + i * 0.42, y + 0.4 + i * 0.42, z - 0.8, z + 0.8, NOTES[(i + Math.floor(rnd() * 6)) % 6], { bevel: 0.03, ry: (rnd() - 0.5) * 0.3 });
}
function deskLamp(stage, m, lamp, x, y, rnd) {
  const z = -5.6, hex = '#c8584a'; m.cyl(x, y - 1.4, y - 0.9, z, 1.9, 1.7, hex, { sides: 18 }).brick(x - 0.7, x + 0.7, y - 20, y - 1.4, z - 0.6, z + 0.6, '#7d5a48');
  const bar = (ax, ay, bx, by) => m.within({ x: ax, y: ay, z, rz: Math.atan2(by - ay, bx - ax) }, () => m.box(0, Math.hypot(bx - ax, by - ay), -0.15, 0.15, -0.15, 0.15, IVORY, { bevel: 0.04 }));
  bar(x, y - 0.9, x - 2.4, y + 4.6); bar(x - 2.4, y + 4.6, x + 3, y + 9); m.box(x - 2.75, x - 2.05, y + 4.25, y + 4.95, z - 0.3, z + 0.3, hex, { bevel: 0.1 });
  m.within({ x: x + 3.6, y: y + 8.6, z, rz: 0.36 }, () => m.cyl(0, -0.9, 0.9, 0, 2.1, 0.75, hex, { sides: 18 }).cyl(0, 0.9, 1.4, 0, 0.75, 0.6, shade(hex, 0.85), { sides: 18 }));
  const bulb = glowSprite('#ffe6ac', 7, 0.85), cone = beam('#ffe2a4', 11, 15, 0.3); bulb.position.set(x + 4, y + 7.7, z + 0.5); cone.position.set(x + 6.2, y + 0.6, z + 0.6); cone.rotation.z = 0.3; stage.level.add(bulb, cone);
}
function pinboard(m, x, y, rnd) {
  const z = -19; m.box(x - 8, x + 8, y - 4.6, y + 4.6, z - 0.3, z, '#c89a72', { bevel: 0.08 }); for (const s of [-1, 1]) m.box(x - 8.3, x + 8.3, y + s * 4.6 - 0.3, y + s * 4.6 + 0.3, z - 0.3, z + 0.3, '#8a5a3c', { bevel: 0.08 }).box(x + s * 8 - 0.3, x + s * 8 + 0.3, y - 4.6, y + 4.6, z - 0.3, z + 0.3, '#8a5a3c', { bevel: 0.08 });
  for (let i = 0; i < 8; i++) { const cx = x - 6 + (i % 4) * 4 + rnd(), cy = y + (i < 4 ? 2 : -2) + (rnd() - 0.5), w = 1.1 + rnd() * 0.5; m.within({ x: cx, y: cy, z: z + 0.06, rz: (rnd() - 0.5) * 0.24 }, () => m.brick(-w, w, -1.2, 1.2, 0, 0.05, NOTES[Math.floor(rnd() * 6)]).brick(-w * 0.7, w * 0.5, 0.3, 0.42, 0.05, 0.07, '#9a8f86').brick(-w * 0.7, w * 0.7, -0.2, -0.08, 0.05, 0.07, '#9a8f86').box(-0.14, 0.14, 0.86, 1.14, 0.05, 0.3, CORAL, { bevel: 0.05 })); }
}
function cloud(m, x, y, z, s, rnd) {
  const hex = rnd.pick(['#fff1e4', '#ffe3d2', '#ffd8c8']), n = 3 + Math.floor(rnd() * 3); m.box(x - 2.6 * s, x + 2.6 * s, y - 0.6 * s, y + 0.6 * s, z - s, z + s, hex, { bevel: 0.35 * s });
  for (let i = 0; i < n; i++) { const cx = x + ((i + 0.5) / n - 0.5) * 3.8 * s, r = (0.7 + rnd() * 0.7) * s; m.box(cx - r, cx + r, y - 0.2 * s, y + r * 1.25, z - r * 0.8, z + r * 0.8, hex, { bevel: r * 0.34 }); }
}
