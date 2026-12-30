// El taller: the place where keyboards are made, at night. The benches, what hangs on the wall, and the keys of
// light that come on and go off with every jump. scene.js puts it together with the rest.
import * as THREE from '../vendor/three.module.min.js';
import { Mesher, shade, rgb, made, letterPlate, litInk, cutout } from './kit.js';
import { surface } from './surface.js';
import { spotTexture, glowSprite, beam } from './fx.js';
import { floorAt } from './physics.js';

const BENCH = made('wood', '#b8703f', '#8a5238', '#7d4a30', '#d9a26a', '#5e4038', '#ead7b2', '#f3e4c4'), BOARD = '#2b4a86', GOLD = made('metal', '#e9b95a'), STEEL = made('metal', '#c3ced8'), DARK = '#26323f', IVORY = '#f4ecd8', PAPER = made('card', '#f0e4cd'), CORAL = '#ee7a5f', TEAL = '#2f8f8a', MUSTARD = '#e3a53c';
const PARTS = [CORAL, MUSTARD, '#5f9ecb', '#f4ecd8', '#d9b98a', '#c87a9a'];
const follow = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

// ==================================================================== the keys of light: 0, the sun, and 1, the moon
export const HUES = ['#ffb52e', '#9b84ff'];
const DEEP = ['#6b3500', '#22125e'], SIGNS = ['sun', 'moon'], RIMS = HUES.map(h => new THREE.Color(h).lerp(new THREE.Color('#ffffff'), 0.25));
let kinds = null;
/** All the lights of a kind share their materials: they come on and go off together. */
const lights = () => (kinds ||= HUES.map((hex, i) => ({
  hue: new THREE.Color(hex),
  cap: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, emissive: hex, emissiveIntensity: 0.5, transparent: true }),
  pane: new THREE.MeshBasicMaterial({ color: hex, transparent: true, depthWrite: false, fog: false }),
  core: new THREE.MeshBasicMaterial({ color: new THREE.Color(i ? '#cfc2ff' : '#ffe2a0').multiplyScalar(3), transparent: true, fog: false }),
  frame: new THREE.MeshBasicMaterial({ color: hex, fog: false }),
  sign: litInk(DEEP[i]), ghost: cutout(litInk(hex).alphaMap, hex),
  halo: new THREE.SpriteMaterial({ alphaMap: spotTexture(), color: hex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  bulb: surface(new THREE.MeshBasicMaterial({ color: hex })),
  spark: new THREE.PointsMaterial({ alphaMap: spotTexture(), color: hex, size: 2.3, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
})));

/** Brings one kind of light up and the other down, and with them the whole room. `lit` is the kind that is on. */
export function shine(stage, lit, dt) {
  const p = stage.power; stage.flash *= Math.exp(-6 * dt); const f = stage.still ? 0 : stage.flash;
  lights().forEach((k, i) => {
    p[i] = follow(p[i], i === lit ? 1 : 0, 26, dt); const v = p[i];
    k.cap.opacity = v; k.cap.emissiveIntensity = 0.46 + f * 0.7; k.pane.opacity = v * (0.5 + f * 0.25); k.core.opacity = v; k.frame.color.copy(k.hue).multiplyScalar(1.15 + 0.5 * v + f); k.sign.opacity = v; k.ghost.color.copy(k.hue).multiplyScalar(0.15 + 1.1 * (1 - v)); k.halo.opacity = v * (0.42 + f * 0.4);
    k.bulb.color.copy(k.hue).multiplyScalar(0.16 + 2.8 * v + f); k.spark.opacity = v * (0.5 + f * 0.3);
  });
  stage.rim.color.lerpColors(RIMS[0], RIMS[1], p[1]);
}
const flat = (g, size, material) => { const s = new THREE.Mesh(letterPlate(g), material); s.scale.setScalar(size); s.renderOrder = 3; return s; };
/** The edges of a box, as thin bars: what is left of a light when it is off. */
function edges(m, x0, x1, y0, y1, z0, z1, t = 0.034) {
  for (const y of [y0, y1]) { for (const z of [z0, z1]) m.brick(x0 - t, x1 + t, y - t, y + t, z - t, z + t, '#ffffff'); for (const x of [x0, x1]) m.brick(x - t, x + t, y - t, y + t, z0, z1, '#ffffff'); }
  for (const x of [x0, x1]) for (const z of [z0, z1]) m.brick(x - t, x + t, y0, y1, z - t, z + t, '#ffffff'); return m;
}
const bare = (mesh, order = 0) => { mesh.castShadow = mesh.receiveShadow = false; mesh.renderOrder = order; return mesh; };

export function lamp({ stage }, b) {
  const k = lights()[b.light], len = b.x1 - b.x0, cx = (b.x0 + b.x1) / 2, h = b.y1 - b.y0, group = new THREE.Group(), lit = new THREE.Group(), ghost = new THREE.Group(), n = Math.max(1, Math.round(len / 3.3));
  lit.add(new Mesher().key(0, -h, 0, len, 2.05, h, HUES[b.light], { taper: 0.15, cut: 0.16, low: 0.8 }).mesh(k.cap));
  for (let i = 0; i < n; i++) for (const [home, ink] of [[lit, k.sign], [ghost, k.ghost]]) {
    const x = ((i + 0.5) / n - 0.5) * len, front = flat(SIGNS[b.light], 0.56, ink), top = flat(SIGNS[b.light], 1, ink);
    front.position.set(x, -h * 0.52, 0.965); front.rotation.x = Math.PI / 2 - 0.19; top.position.set(x, 0.008, 0); home.add(front, top);
  }
  const frame = bare(edges(new Mesher(), -len / 2 + 0.08, len / 2 - 0.08, -h + 0.02, -0.02, -0.94, 0.94).mesh(k.frame), 2), halo = new THREE.Sprite(k.halo); halo.scale.set(len + 2.6, 4, 1); halo.position.set(0, -h / 2, -1.05);
  group.add(lit, ghost, frame, halo); group.position.set(cx, b.y1, 0); stage.level.add(group); let press = 0, was = false;
  return { id: b.id, x: cx, update(tick, s, dt) {
    const p = stage.power[b.light], on = s.ground === b.id && !s.dead; press = follow(press, on ? 1 : 0, on ? 40 : 16, dt);
    lit.visible = halo.visible = p > 0.02; ghost.visible = p < 0.98; lit.scale.setScalar(0.86 + 0.14 * p); group.position.y = b.y1 - press * 0.1;
    if (on !== was && (on || p > 0.5)) stage.noise?.('tread', { voice: b.id, side: ((cx - stage.focus.x) / stage.wide) * 2, hard: stage.thud, up: !on }); was = on;
  } };
}
/** A door made of light, between a plate on the floor and a lamp held up from behind. */
export function door({ stage, solid }, b) {
  const k = lights()[b.light], cx = (b.x0 + b.x1) / 2, y = b.y0 + 0.05, h = b.y1 - y, m = solid.at(cx), lit = new THREE.Group(), ghost = new THREE.Group(), group = new THREE.Group();
  m.box(cx - 0.6, cx + 0.6, y - 0.04, y + 0.045, -1.06, 1.02, DARK, { bevel: 0.03 }).box(cx - 0.62, cx + 0.62, b.y1, b.y1 + 0.34, -1.3, 1.02, IVORY, { bevel: 0.1 }).box(cx - 0.4, cx + 0.4, b.y1 + 0.3, b.y1 + 0.62, -1.1, 0.6, CORAL, { bevel: 0.1 })
    .box(cx - 0.17, cx + 0.17, y - 7, b.y1 + 0.3, -1.98, -1.64, shade(BENCH, 0.72), { bevel: 0.05 }).box(cx - 0.17, cx + 0.17, b.y1 + 0.02, b.y1 + 0.3, -1.9, -1.1, shade(BENCH, 0.72), { bevel: 0.05 });
  const pane = bare(new Mesher().brick(-0.4, 0.4, 0.05, h, -0.88, 0.88, '#ffffff').mesh(k.pane), 1), core = bare(new Mesher().box(-0.1, 0.1, 0.05, h, -0.1, 0.1, '#ffffff', { bevel: 0.05 }).mesh(k.core), 1), halo = new THREE.Sprite(k.halo); halo.scale.set(4.4, h + 3, 1); halo.position.set(0, h / 2, -1.1);
  const frame = new Mesher(); for (const x of [-0.4, 0.4]) for (const z of [-0.88, 0.88]) frame.brick(x - 0.03, x + 0.03, 0.05, h, z - 0.03, z + 0.03, '#ffffff');
  for (const at of [1.5, 3.6]) {                           // its sign, on a key turned towards us
    lit.add(new Mesher().within({ y: at, z: 0.9, rx: Math.PI / 2 }, q => q.key(0, 0, 0, 0.92, 0.92, 0.24, HUES[b.light], { taper: 0.09, cut: 0.1, low: 0.85 })).mesh(k.cap)); edges(frame, -0.4, 0.4, at - 0.4, at + 0.4, 0.92, 1.1, 0.026);
    for (const [home, ink] of [[lit, k.sign], [ghost, k.ghost]]) { const s = flat(SIGNS[b.light], 0.56, ink); s.rotation.x = Math.PI / 2; s.position.set(0, at, 1.15); home.add(s); }
  }
  lit.add(pane, core); group.add(lit, ghost, halo, bare(frame.mesh(k.frame), 2)); group.position.set(cx, y, 0); stage.level.add(group);
  return { id: b.id, x: cx, update() { const p = stage.power[b.light]; lit.visible = halo.visible = p > 0.02; ghost.visible = p < 0.98; pane.scale.x = core.scale.x = Math.max(0.05, p); } };
}

// ==================================================================== the benches
const strip = (m, ax, az, bx, bz, w, y, hex) => { const l = Math.hypot(bx - ax, bz - az) || 1, nx = (-(bz - az) / l) * w / 2, nz = ((bx - ax) / l) * w / 2; m.face([[ax + nx, y, az + nz], [bx + nx, y, bz + nz], [bx - nx, y, bz - nz], [ax - nx, y, az - nz]], [0, 1, 0], rgb(hex)); };
const disc = (m, x, z, r, y, hex, sides = 8) => m.face(Array.from({ length: sides }, (_, i) => { const a = (i / sides) * Math.PI * 2; return [x + Math.cos(a) * r, y, z - Math.sin(a) * r]; }), [0, 1, 0], rgb(hex));
/** Copper lines, holes and a few parts: the top of every bench is a big circuit board. */
function circuit(solid, x0, x1, y, rnd, free) {
  const top = y + 0.006;
  for (const lane of [-1.28, -0.84, -0.4, 0.06, 0.48, 0.86]) {
    let x = x0 + 0.3 + rnd() * 1.4, z = lane;
    while (x < x1 - 1.2) {
      const m = solid.at(x), end = Math.min(x1 - 0.3, x + 1.4 + rnd() * 4.2), mid = x + (end - x) * (0.25 + rnd() * 0.5), to = Math.max(-1.36, Math.min(0.9, z + rnd.pick([-0.22, 0, 0.22]))), bend = Math.abs(to - z);
      strip(m, x, z, mid, z, 0.07, top, GOLD); if (bend) strip(m, mid - 0.02, z, mid + bend + 0.02, to, 0.07, top, GOLD); strip(m, mid + bend, to, end, to, 0.07, top, GOLD);
      for (const [px, pz] of [[x, z], [end, to]]) { disc(m, px, pz, 0.13, top + 0.002, GOLD); disc(m, px, pz, 0.055, top + 0.004, '#142544'); }
      x = end + 0.5 + rnd() * 1.6; z = lane;
    }
  }
  for (let x = x0 + 1 + rnd() * 2; x < x1 - 1.2; x += 2.6 + rnd() * 3.4) {     // parts, low and at the back: nothing to trip over
    if (!free(x)) continue; const m = solid.at(x), kind = rnd();
    if (kind < 0.42) { m.box(x - 0.5, x + 0.5, y, y + 0.2, -1.5, -1.12, '#1b222c', { bevel: 0.04 }); for (let i = 0; i < 5; i++) for (const z of [-1.12, -1.56]) m.brick(x - 0.42 + i * 0.2, x - 0.34 + i * 0.2, y, y + 0.09, z, z + 0.07, STEEL); m.brick(x - 0.36, x + 0.1, y + 0.2, y + 0.204, -1.36, -1.3, '#8d99a6'); }
    else if (kind < 0.75) for (const [dx, hex] of [[-0.28, rnd.pick([CORAL, MUSTARD, '#5f9ecb'])], [0.28, rnd.pick([TEAL, MUSTARD, '#c87a9a'])]]) m.cyl(x + dx, y, y + 0.34, -1.32, 0.2, 0.2, hex, { sides: 10 }).cyl(x + dx, y + 0.34, y + 0.36, -1.32, 0.16, 0.16, STEEL, { sides: 10 });
    else { m.rod(x - 0.3, x + 0.3, y + 0.11, -1.3, 0.1, 0.1, '#ecd2a4', { sides: 8 }).brick(x - 0.55, x + 0.55, y + 0.08, y + 0.13, -1.32, -1.28, STEEL); for (const [i, hex] of ['#c8584a', '#1b222c', MUSTARD].entries()) m.rod(x - 0.18 + i * 0.15, x - 0.11 + i * 0.15, y + 0.11, -1.3, 0.108, 0.108, hex, { sides: 8 }); }
  }
}
/** Rows of little drawers full of parts. */
function drawers(solid, x0, x1, y, rnd) {
  const n = Math.max(1, Math.round((x1 - x0) / 1.3)), w = (x1 - x0) / n, base = rnd.pick(['#e7d5b0', '#d99a55', '#5f8fae']);
  for (let r = 0; r < 6; r++) for (let i = 0; i < n; i++) {
    const a = x0 + i * w + 0.06, b = a + w - 0.12, t = y - 0.7 - r * 0.96, cx = (a + b) / 2, out = rnd() < 0.07 ? 0.34 : 0, k = rnd(), hex = k < 0.06 ? CORAL : k < 0.12 ? MUSTARD : shade(base, 0.94 + rnd() * 0.12), z = 1.12 + out;
    solid.at(a).box(a, b, t - 0.86, t, 0.86, z, hex, { bevel: 0.06, low: 0.72 }).brick(cx - w * 0.25, cx + w * 0.25, t - 0.33, t - 0.14, z - 0.02, z + 0.014, k < 0.12 ? IVORY : '#fbf4e4').box(cx - 0.13, cx + 0.13, t - 0.68, t - 0.5, z - 0.02, z + 0.14, base === '#e7d5b0' ? CORAL : IVORY, { bevel: 0.05 });
  }
}
/** Big bins, each with a different kind of key in it. */
function bins(solid, x0, x1, y, rnd) {
  const n = Math.max(1, Math.round((x1 - x0) / 2.1)), w = (x1 - x0) / n;
  for (let r = 0; r < 4; r++) for (let i = 0; i < n; i++) {
    const cx = x0 + (i + 0.5) * w, t = y - 0.62 - r * 1.62, m = solid.at(cx), hex = rnd.pick([CORAL, MUSTARD, '#4f86b8', '#4d9c8f']), keys = rnd.pick(PARTS);
    for (let k = 0; k < 4; k++) { const kx = cx + (k - 1.5) * w * 0.19, kz = 0.6 + (k % 2) * 0.22; m.within({ x: kx, y: t - 0.66 + (k % 3) * 0.05, z: kz, rx: 0.2 + rnd() * 0.5, ry: rnd() * 0.8, rz: (rnd() - 0.5) * 0.7 }, () => m.key(0, 0, 0, 0.46, 0.46, 0.34, keys, { taper: 0.07, cut: 0.06, low: 0.66 })); }
    m.box(cx - w / 2 + 0.07, cx + w / 2 - 0.07, t - 1.44, t - 0.58, 0.9, 1.2, hex, { bevel: 0.08, low: 0.74 }).brick(cx - w * 0.22, cx + w * 0.22, t - 1.16, t - 0.86, 1.19, 1.214, PAPER).brick(cx - w * 0.14, cx + w * 0.08, t - 1.04, t - 0.98, 1.21, 1.222, '#8a8178');
    m.brick(cx - w / 2, cx + w / 2, t - 1.56, t - 1.44, 0.2, 1.1, shade(BENCH, 0.72)).brick(cx - w / 2 + 0.05, cx + w / 2 - 0.05, t - 1.44, t, 0.3, 0.42, '#173039');
  }
}
export function shopBlock({ solid, rnd, w }, b) {
  const y = b.y1, m = solid.at(b.x0), free = x => !w.checks.some(c => Math.abs(c.x - x) < 1.1) && !w.hazards.some(z => x > z.x0 - 0.7 && x < z.x1 + 0.7) && !w.solids.some(q => q.kind === 'door' && Math.abs(q.x0 + 0.5 - x) < 1.3);
  m.box(b.x0, b.x1, y - 0.5, y - 0.1, -1.95, 1.34, shade(BENCH, 1.12), { bevel: 0.09 }).box(b.x0 + 0.12, b.x1 - 0.12, y - 0.13, y, -1.7, 1.12, BOARD, { bevel: 0.03 });
  circuit(solid, b.x0 + 0.12, b.x1 - 0.12, y, rnd, free);
  for (const x of [b.x0 + 0.42, b.x1 - 0.42]) for (const z of [-1.42, 0.84]) solid.at(x).cyl(x, y - 0.01, y + 0.035, z, 0.17, 0.15, STEEL, { sides: 8 });
  // under it, sections of drawers and bins between posts
  const n = Math.max(1, Math.round((b.x1 - b.x0) / 7.4)), wide = (b.x1 - b.x0 - 0.2) / n; let kind = Math.floor(rnd() * 2);
  for (let i = 0; i < n; i++) {
    const x0 = b.x0 + 0.1 + i * wide, x1 = x0 + wide, q = solid.at(x0); q.box(x0 + 0.02, x1 - 0.02, y - 13, y - 0.48, -1.8, 0.88, shade(BENCH, 0.62), { bevel: 0.05 });
    for (const x of [x0 + 0.13, x1 - 0.13]) q.box(x - 0.13, x + 0.13, y - 13, y - 0.48, 0.6, 1.2, BENCH, { bevel: 0.05 });
    (kind++ % 2 ? bins : drawers)(solid, x0 + 0.3, x1 - 0.3, y, rnd);
  }
}
export function shopRoof({ solid, lamp: bright, rnd }, b) {
  const m = solid.at(b.x0), len = b.x1 - b.x0; for (const x of [b.x0 + 0.2, b.x1 - 0.2]) m.brick(x - 0.13, x + 0.13, b.y0 - 6, b.y1, -2.1, -1.8, shade(BENCH, 0.6));
  m.box(b.x0 - 0.05, b.x1 + 0.05, b.y0, b.y0 + 0.3, -1.75, 0.36, BENCH, { bevel: 0.06 }); if (b.y1 - b.y0 <= 2) return;
  // an oscilloscope, switched on, and boxes of parts up to the top
  const y = b.y0 + 0.3, h = Math.min(2.3, b.y1 - y - 0.4), cx = (b.x0 + b.x1) / 2, sx = len * 0.31;
  m.box(b.x0 + 0.06, b.x1 - 0.06, y, y + h, -1.6, 0.28, '#e7d5b0', { bevel: 0.12, low: 0.8 }).box(cx - sx, cx + sx, y + h * 0.42, y + h - 0.2, 0.2, 0.34, DARK, { bevel: 0.05 });
  bright.sign(cx - sx + 0.07, cx + sx - 0.07, y + h * 0.42 + 0.07, y + h - 0.27, 0.345, '#0f3b3a'); for (let i = 0, k = 22; i < k; i++) { const at = u => y + h * 0.7 + Math.sin(u * Math.PI * 4) * h * 0.15, a = i / k, x = cx - sx + 0.12 + a * (sx * 2 - 0.24); bright.sign(x, x + (sx * 2 - 0.24) / k + 0.01, at(a) - 0.035, at(a) + 0.035, 0.35, '#8dffd0'); }
  for (let i = 0; i < 3; i++) m.within({ x: cx + (i - 1) * sx * 0.75, y: y + h * 0.2, z: 0.27, rx: Math.PI / 2 }, () => m.cyl(0, 0, 0.16, 0, 0.17, 0.14, [CORAL, DARK, MUSTARD][i], { sides: 10 }));
  for (let top = y + h, i = 0; top < b.y1 - 0.3; i++) { const t = Math.min(1.5 + rnd() * 0.4, b.y1 - top), o = rnd() * 0.16; m.box(b.x0 + 0.1 + o, b.x1 - 0.1 - o * 0.6, top, top + t - 0.02, -1.55, 0.26, rnd.pick(['#c89a72', '#4f86b8', '#d9705a', '#4d9c8f']), { bevel: 0.07 }).brick(cx - len * 0.2, cx + len * 0.2, top + t * 0.3, top + t * 0.66, 0.25, 0.275, PAPER).brick(cx - len * 0.13, cx + len * 0.09, top + t * 0.45, top + t * 0.51, 0.27, 0.282, '#8a8178'); top += t; }
}
/** A spool of wire standing up. */
function spool(m, x, y, z, r, h, hex) { return m.cyl(x, y, y + h * 0.13, z, r, r, '#ead7b2', { sides: 18, capBottom: true }).cyl(x, y + h * 0.12, y + h * 0.88, z, r * 0.8, r * 0.8, hex, { sides: 18, low: 0.7 }).cyl(x, y + h * 0.87, y + h, z, r, r, '#f3e4c4', { sides: 18, capBottom: true }).cyl(x, y + h, y + h + 0.01, z, r * 0.3, r * 0.3, DARK, { sides: 10 }); }
/** What small things stand on here: spools of wire, one on top of another. */
export function spools(m, cx, top, len, rnd) { for (let y = top, i = 0; y > top - 9; i++) { const h = 1.25 + rnd() * 0.5; spool(m, cx + (i ? (rnd() - 0.5) * 0.16 : 0), y - h, 0, len / 2 + 0.16, h, rnd.pick([CORAL, MUSTARD, '#4f86b8', '#4d9c8f', '#c87a9a'])); y -= h + 0.01; } }

// ==================================================================== the room behind
let board = null;
/** A wall full of little holes to hang tools from. */
function pegboard() {
  if (board) return board;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#7f9a9c'; g.beginPath(); g.arc(32, 32, 6.5, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (board = surface(new THREE.MeshStandardMaterial({ map: t, color: '#2a7a80', roughness: 0.95 })));
}
const WALL = -15, TOOLS = [
  (m, r) => { const hex = r.pick([CORAL, MUSTARD, '#5f9ecb']); m.cyl(0, -2.4, 0, 0, 0.62, 0.5, hex, { sides: 8, low: 0.8 }).cyl(0, -2.62, -2.38, 0, 0.44, 0.62, IVORY, { sides: 8 }).cyl(0, -5.9, -2.6, 0, 0.16, 0.16, STEEL, { sides: 8 }).box(-0.26, 0.26, -6.5, -5.8, -0.07, 0.07, STEEL, { bevel: 0.04 }); },       // a screwdriver
  (m, r) => { const hex = r.pick([CORAL, '#4d9c8f', MUSTARD]); for (const s of [-1, 1]) { m.box(-0.3 + s * 0.62, 0.3 + s * 0.62, -4.9, -1.7, -0.22, 0.22, hex, { bevel: 0.18, rz: s * 0.13 }).box(-0.22 + s * 0.24, 0.22 + s * 0.24, -1.2, 0.5, -0.2, 0.2, STEEL, { bevel: 0.1, rz: -s * 0.1 }); } m.box(-0.62, 0.62, -1.9, -0.8, -0.26, 0.26, shade(STEEL, 0.85), { bevel: 0.2 }).cyl(0, -1.4, -1.3, 0.2, 0.2, 0.2, DARK, { sides: 8 }); },                            // pliers
  (m, r) => { m.box(-0.36, 0.36, -4.6, -0.6, -0.12, 0.12, STEEL, { bevel: 0.08 }).box(-0.8, 0.8, -5.6, -4.4, -0.16, 0.16, STEEL, { bevel: 0.14 }).box(-0.3, 0.3, -5.8, -4.95, -0.2, 0.2, '#1f5a60', { bevel: 0.04 }).box(-0.72, 0.72, -1, 0.2, -0.16, 0.16, STEEL, { bevel: 0.2 }).box(-0.27, 0.27, -0.66, -0.12, -0.2, 0.2, '#1f5a60', { bevel: 0.08 }); },                                                    // a spanner
  (m, r) => { m.box(-0.95, 0.95, -1.5, 0.1, -0.24, 0.24, r.pick([CORAL, '#5f9ecb']), { bevel: 0.2 }).box(-0.42, 0.42, -1.02, -0.34, -0.3, 0.3, '#1f5a60', { bevel: 0.1 }); for (const s of [-1, 1]) m.box(s * 0.8 - 0.06, s * 0.8 + 0.06, -4.3, -1.3, -0.06, 0.06, STEEL, { bevel: 0.03 }); for (const z of [-0.2, 0.2]) m.box(-0.8, 0.8, -4.36, -4.24, z - 0.05, z + 0.05, STEEL, { bevel: 0.03 }); },                                    // a keycap puller, with its two wires
  (m, r) => { m.box(-0.5, 0.5, -7.4, 0, -0.07, 0.07, MUSTARD, { bevel: 0.04 }); for (let i = 0; i < 14; i++) m.brick(-0.5, i % 5 ? -0.18 : 0.08, -0.5 - i * 0.5, -0.45 - i * 0.5, 0.06, 0.085, DARK); },                                                                                                                                                                                             // a ruler
  (m, r) => { m.cyl(0, -2.9, -0.4, 0, 0.42, 0.5, '#4f86b8', { sides: 10 }).cyl(0, -3.3, -2.9, 0, 0.62, 0.62, CORAL, { sides: 10 }).cyl(0, -5.1, -3.3, 0, 0.15, 0.24, STEEL, { sides: 8 }).cyl(0, -5.8, -5.1, 0, 0.03, 0.15, GOLD, { sides: 8 }); for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI, x = Math.sin(a) * 0.9, y = -0.4 + (1 - Math.cos(a)) * 0.9; m.box(x - 0.17, x + 0.17, y - 0.2, y + 0.2, -0.1, 0.1, DARK, { bevel: 0.06 }); } },   // a soldering iron and the start of its cable
  (m, r) => ringOf(m, r.pick([CORAL, MUSTARD, '#4d9c8f', '#c87a9a'])),                                                                                                                                                                                                                                                                                                              // a coil of cable
];
function ringOf(m, hex) { for (const [r, k] of [[1.75, 1], [1.45, 0.86], [1.18, 1.05]]) for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; m.within({ x: Math.cos(a) * r, y: -1.9 + Math.sin(a) * r, rz: a }, () => m.box(-0.13, 0.13, -r * 0.22, r * 0.22, -0.13, 0.13, shade(hex, k), { bevel: 0.05 })); } m.box(-0.16, 0.16, -0.55, 0.05, -0.2, 0.2, IVORY, { bevel: 0.05 }); }

function jar(m, x, y, z, s, rnd) {
  const hex = rnd.pick(PARTS), h = 2.5 * s, r = 0.85 * s; m.cyl(x, y, y + h, z, r, r, '#5d8f9b', { sides: 14, low: 0.84 }).cyl(x, y + 0.1 * s, y + h * (0.45 + rnd() * 0.35), z, r * 1.015, r * 1.015, hex, { sides: 14, low: 0.74 }).cyl(x, y + h, y + h + 0.42 * s, z, r * 0.94, r * 0.94, rnd.pick([MUSTARD, CORAL, '#e7d5b0']), { sides: 14 });
  m.brick(x - r * 0.5, x - r * 0.3, y + h * 0.2, y + h * 0.86, z + r * 0.88, z + r * 0.93, '#d8f2ec');
}
/** A mechanical switch, as big as he is small. */
function bigSwitch(m, x, y, z, s, hex) {
  m.within({ x, y, z, ry: -0.32, s }, () => m.box(-1.3, 1.3, 0, 1.05, -1.3, 1.3, DARK, { bevel: 0.14, low: 0.8 }).loft([[[-1.4, 1.02, 1.4], [1.4, 1.02, 1.4], [1.4, 1.02, -1.4], [-1.4, 1.02, -1.4]], [[-0.95, 2.1, 0.95], [0.95, 2.1, 0.95], [0.95, 2.1, -0.95], [-0.95, 2.1, -0.95]]], '#dfe9ea', { low: 0.86 }).box(-0.62, 0.62, 2.05, 2.3, -0.5, 0.5, hex, { bevel: 0.06 }).box(-0.14, 0.14, 2.25, 3, -0.42, 0.42, hex, { bevel: 0.04 }).box(-0.42, 0.42, 2.25, 3, -0.12, 0.12, hex, { bevel: 0.04 }));
}
function meter(m, x, y, z, s) {                             // a multimeter
  m.within({ x, y, z, rx: -0.14, s }, () => { m.box(-1.25, 1.25, 0, 4, -0.5, 0.5, MUSTARD, { bevel: 0.3 }).box(-0.95, 0.95, 2.6, 3.6, 0.4, 0.56, DARK, { bevel: 0.08 }).brick(-0.8, 0.8, 2.74, 3.46, 0.55, 0.575, '#bfe0bd'); for (const [a, b] of [[-0.62, -0.5], [-0.3, -0.05], [0.15, 0.4], [0.5, 0.62]]) m.brick(a, b, 2.9, 3.3, 0.57, 0.585, DARK); m.within({ y: 1.5, z: 0.5, rx: Math.PI / 2 }, () => m.cyl(0, 0, 0.2, 0, 0.72, 0.66, DARK, { sides: 16 }).box(-0.09, 0.09, 0.18, 0.28, -0.55, 0.3, IVORY, { bevel: 0.03 })); for (const s2 of [-0.55, 0.55]) m.within({ x: s2, y: 0.42, z: 0.5, rx: Math.PI / 2 }, () => m.cyl(0, 0, 0.1, 0, 0.18, 0.18, s2 < 0 ? DARK : CORAL, { sides: 10 })); });
}
function heap(m, x, y, z, rnd) {                             // a crate of keys
  const keys = rnd.pick([IVORY, CORAL, '#5f9ecb']); for (let i = 0; i < 9; i++) m.within({ x: x + (i % 3 - 1) * 0.95 + rnd() * 0.2, y: y + 1.35 + (i % 2) * 0.3 + (i > 5 ? 0.35 : 0), z: z + (Math.floor(i / 3) - 1) * 0.7, rx: rnd() * 0.7, ry: rnd() * 3, rz: (rnd() - 0.5) }, () => m.key(0, 0, 0, 0.95, 0.95, 0.62, i === 4 ? MUSTARD : keys, { taper: 0.12, cut: 0.1, low: 0.68 }));
  for (let k = 0; k < 3; k++) m.box(x - 1.8, x + 1.8, y + 0.08 + k * 0.56, y + 0.54 + k * 0.56, z + 1.1, z + 1.28, shade('#d9a26a', 0.92 + (k % 2) * 0.12), { bevel: 0.05 }); m.box(x - 1.85, x - 1.55, y, y + 1.75, z - 1.2, z + 1.32, '#b57a49', { bevel: 0.05 }).box(x + 1.55, x + 1.85, y, y + 1.75, z - 1.2, z + 1.32, '#b57a49', { bevel: 0.05 }).brick(x - 1.7, x + 1.7, y + 0.05, y + 1.3, z - 1.1, z + 1, '#3a2a26');
}
/** Bulbs on a wire between the hooks of the wall: suns and moons by turns, each with its own switch. */
function garland(stage, solid, hooks) {
  const bulbs = [new Mesher(), new Mesher()], at = [[], []]; let n = 0;
  for (let h = 1; h < hooks.length; h++) {
    const [ax, ay] = hooks[h - 1], [bx, by] = hooks[h], parts = 9, p = i => { const f = i / parts; return [ax + (bx - ax) * f, ay + (by - ay) * f - Math.sin(f * Math.PI) * 1.5]; }, m = solid.at(ax);
    for (let i = 0; i < parts; i++) { const [x0, y0] = p(i), [x1, y1] = p(i + 1); m.within({ x: x0, y: y0, z: WALL + 2.2, rz: Math.atan2(y1 - y0, x1 - x0) }, () => m.brick(0, Math.hypot(x1 - x0, y1 - y0), -0.045, 0.045, -0.045, 0.045, DARK)); if (i % 2) { const k = n++ % 2, [x, y] = p(i); m.box(x - 0.15, x + 0.15, y - 0.36, y + 0.04, WALL + 2.05, WALL + 2.35, IVORY, { bevel: 0.05 }); bulbs[k].box(x - 0.27, x + 0.27, y - 0.95, y - 0.33, WALL + 1.93, WALL + 2.47, '#ffffff', { bevel: 0.14 }); at[k].push(x, y - 0.64, WALL + 2.6); } }
  }
  bulbs.forEach((m, k) => { if (m.empty) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at[k], 3)); const glows = new THREE.Points(g, lights()[k].spark); stage.level.add(bare(m.mesh(lights()[k].bulb)), glows); });
}
function pendant(stage, m, x, y, z, hex) {
  m.brick(x - 0.05, x + 0.05, y + 1.8, y + 26, z - 0.05, z + 0.05, DARK).cyl(x, y, y + 1.5, z, 2.3, 0.62, hex, { sides: 20, low: 0.82, capBottom: true }).cyl(x, y + 1.5, y + 2, z, 0.62, 0.4, shade(hex, 0.8), { sides: 14 });
  const bulb = glowSprite('#ffe1a0', 7.5, 0.85), cone = beam('#ffd694', 13, 16, 0.24); bulb.position.set(x, y - 0.2, z + 0.7); cone.position.set(x, y - 7.4, z + 0.5); stage.level.add(bulb, cone);
}
/** Machines under the wall that are never switched off: rows of tiny lights in the dark. */
function racks(far, x0, x1, w, rnd) {
  for (let x = x0; x < x1; x += 5.4 + rnd() * 5) {
    const y = floorAt(w, x), z = WALL + 1.2, wide = 1.5 + rnd() * 1.2, rows = 5 + Math.floor(rnd() * 6), top = y - 8 - rnd() * 5, hue = rnd.pick(['#54ffb4', '#ffb347', '#a18bff', '#5fd0ff']);
    for (let r = 0; r < rows; r++) for (let i = 0, n = 2 + Math.floor(rnd() * 5); i < n; i++) if (rnd() < 0.72) { const cx = x - wide + (i + 0.5) * wide * 2 / n, cy = top - r * 1.15; far.sign(cx - 0.12, cx + 0.12, cy - 0.12, cy + 0.12, z, rnd() < 0.82 ? hue : '#ff6a55', 0.7 + rnd() ** 2 * 5); }
  }
}
export function shopPlace(kit, first, last) {
  const { solid, far, rnd, stage, w } = kit, x0 = first.x0 - 18, x1 = last.x1 + 24, wide = x1 - x0 + 50, low = Math.min(...w.floor), high = Math.max(...w.floor), tall = high - low + 74, hole = 1.25;
  if (!w.title) shopBlock(kit, { x0: first.x0 - 13, x1: first.x0 - 1.4, y1: first.y1 + 2.2 }); shopBlock(kit, { x0: last.x1 + 1.6, x1: last.x1 + 13, y1: last.y1 + 1.5 });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(wide, tall), pegboard()), uv = wall.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * wide / hole, uv.getY(i) * tall / hole); wall.position.set((x0 + x1) / 2, low + tall / 2 - 30, WALL - 0.3); stage.level.add(wall);
  for (let x = x0 + 5; x < x1; x += 21) { const y = floorAt(w, x); solid.at(x).box(x - 0.4, x + 0.4, y - 26, y + 40, WALL - 0.4, WALL + 0.35, '#8a5238', { bevel: 0.08 }); }
  // on the wall: tools in a loose row, shelves with jars above and below, and the bulbs
  const bag = []; for (let x = x0 + 1; x < x1; x += 3.4 + rnd() * 2.6) { if (!bag.length) bag.push(...TOOLS.map((_, i) => i).sort(() => rnd() - 0.5)); const m = solid.at(x), y = floorAt(w, x) + 7.4 + rnd() * 1.6; m.within({ x, y, z: WALL + 0.45, rz: (rnd() - 0.5) * 0.1 }, () => TOOLS[bag.pop()](m, rnd)); m.box(x - 0.1, x + 0.1, y - 0.12, y + 0.1, WALL - 0.2, WALL + 0.9, IVORY, { bevel: 0.03 }); }
  for (const [up, from] of [[11.6, 3], [19.5, 12], [-3.6, 8]]) for (let x = x0 + from; x < x1; x += 13 + rnd() * 6) {
    const m = solid.at(x), y = floorAt(w, x) + up + rnd() * 1.4, len = 6.5 + rnd() * 2.5, z = WALL + 1.5; m.box(x, x + len, y - 0.34, y, WALL, WALL + 3, '#b8703f', { bevel: 0.06 }); for (const bx of [x + 0.7, x + len - 0.7]) m.box(bx - 0.14, bx + 0.14, y - 1.5, y - 0.3, WALL, WALL + 0.4, '#7d4a30', { bevel: 0.05 });
    for (let at = x + 1.1; at < x + len - 0.8;) { const k = rnd(); if (k < 0.5) { const s = 0.8 + rnd() * 0.4; jar(m, at, y, z, s, rnd); at += 2.1 * s; } else if (k < 0.72) { spool(m, at + 0.3, y, z, 1, 1.3 + rnd() * 0.5, rnd.pick([CORAL, MUSTARD, '#4f86b8'])); at += 2.6; } else if (k < 0.88) { const h = 1.3 + rnd() * 1.2; m.box(at - 0.7, at + 1, y, y + h, z - 0.9, z + 0.9, rnd.pick(['#c89a72', '#4f86b8', '#d9705a']), { bevel: 0.07 }).brick(at - 0.3, at + 0.6, y + h * 0.35, y + h * 0.7, z + 0.89, z + 0.92, PAPER); at += 2.2; } else at += 1.4; }
  }
  const hooks = []; for (let x = x0 - 4; x < x1 + 10; x += 10.5) hooks.push([x, floorAt(w, x) + 8.9 + (hooks.length % 2) * 0.7]); garland(stage, solid, hooks); racks(far, x0, x1, w, rnd);
  // nearer: things on stands, and lamps hanging from the ceiling
  for (let x = x0 + 2; x < x1; x += 8 + rnd() * 6) {
    const m = solid.at(x), y = floorAt(w, x) - 1.5 - rnd() * 1.4, z = -6.6 - rnd() * 2.2, k = rnd(); m.box(x - 2.4, x + 2.4, y - 0.4, y, z - 1.7, z + 1.7, '#b57a49', { bevel: 0.08 }).brick(x - 0.6, x + 0.6, y - 20, y - 0.4, z - 0.6, z + 0.6, '#5e4038');
    if (k < 0.3) bigSwitch(m, x, y, z, 1.05 + rnd() * 0.25, rnd.pick(['#4f86d8', CORAL, '#9a6b48', '#4d9c8f'])); else if (k < 0.52) { spool(m, x - 0.7, y, z, 1.35, 2.2, rnd.pick([CORAL, MUSTARD, '#4d9c8f', '#c87a9a'])); spool(m, x + 1.5, y, z + 0.4, 0.8, 1.2, rnd.pick(['#4f86b8', MUSTARD, IVORY])); } else if (k < 0.72) meter(m, x, y, z, 0.95); else if (k < 0.88) heap(m, x, y, z, rnd); else { jar(m, x - 0.9, y, z, 1.15, rnd); jar(m, x + 1.2, y, z + 0.2, 0.85, rnd); }
  }
  if (w.title) pendant(stage, solid.at(0), stage.tall ? -3.6 : -7.4, 8.6, -7, CORAL); else for (let x = x0 + 24; x < x1; x += 34 + rnd() * 10) pendant(stage, solid.at(x), x, floorAt(w, x) + 7.2, -8.4, rnd.pick([CORAL, MUSTARD, '#e7d5b0']));
}
