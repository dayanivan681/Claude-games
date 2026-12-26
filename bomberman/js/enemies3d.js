// ================= Enemies in sculpted 3D (WebGL · Three.js) =================
// The eight enemies and the four bosses as real models: two of the enemies and one boss belong to each world and are
// made of what it is made of (tools/enemy_kit.py → models/enem*). One skinned mesh each, so an enemy is one draw call.
// This module builds them and moves their bones; chars3d.js decides where they are and when they burn, freeze or dig.
//
//   forest   globo Hojarasca (a heap of leaves) · gota Musgo (a mossy hump) · jefe Rey Bomba (a bomb of burl wood)
//   desert   murci Escarabajo (a winged jewel) · chispa Espíritu de arena (a dust devil) · escorpion Escorpión (a temple guardian)
//   snow     fantasma Ventisca (a blizzard in a cloak) · ojo Geoda (a stone that opens to look) · yeti Yeti (snow and ice)
//   volcano  diablo Basalto (an imp of basalt) · calavera Meteoro (a burning rock) · dragon Dragón (lava rock)
//
// Model space: feet at y = 0, facing +z, its left side at +x. Bones ending in L have a mirrored R.
import * as THREE from '../vendor/three.module.min.js';
import { cast, lifter } from './rig3d.js';

const { sin, cos, abs, max, min, PI } = Math;
const smooth = t => { t = max(0, min(1, t)); return t * t * (3 - 2 * t); };

// size: scale on screen · float: height it hovers at · coat: gloss · rim: colour of the light that outlines it ·
// lean: how far it looks up at the camera · eye: how far its eyes turn · shut: how far a lid must turn to close ·
// falls: it drops from the sky instead of rising from the ground
const LOOK = {
  globo: { size: 1, float: 0, coat: 0.3, rim: '#ffd9a0', eye: 0.40 },
  gota: { size: 1, float: 0, coat: 0.3, rim: '#c8ffd8', eye: 0.14, glow: 1.2 },
  murci: { size: 1.04, float: 0.10, coat: 1, rim: '#c8fff4', eye: 0.36 },
  chispa: { size: 1, float: 0, coat: 0.3, rim: '#ffe0a0', eye: 0.12, glow: 1.4 },
  fantasma: { size: 1, float: 0.10, coat: 0.6, rim: '#c0d8ff', eye: 0.12, op: 0.94, fade: [0.0, 0.16], glow: 1.4 },
  ojo: { size: 1, float: 0.08, coat: 1, rim: '#f0c8ff', eye: 0.44, shut: 0.58, glow: 1.2 },
  diablo: { size: 1.02, float: 0, coat: 0.3, rim: '#ffc0a0', eye: 0.34, glow: 1.2 },
  calavera: { size: 1, float: 0.10, coat: 0.3, rim: '#ffc080', eye: 0.14, lean: 0.10, glow: 1.3, falls: true },
  jefe: { size: 0.86, float: 0, coat: 0.6, rim: '#ffe0b0', eye: 0.34, glow: 1.4 },
  escorpion: { size: 0.9, float: 0, coat: 0.8, rim: '#ffd8a0', eye: 0.34, glow: 1.4 },
  yeti: { size: 0.88, float: 0, coat: 0.8, rim: '#d0f0ff', eye: 0.34, glow: 1.2 },
  dragon: { size: 0.86, float: 0, coat: 0.5, rim: '#ffb080', eye: 0.32, glow: 1.3 },
};

// Load the models and their textures; resolves to { has(id), look(id), make(id, env), textures }. again: see cast() in rig3d.js.
export async function load(again) {
  const pack = await cast('enemies', 'enemy-kit.js', again);
  function make(id, env) {
    const L = LOOK[id], m = Object.assign(pack.rig(id, L, env), { id, look: L, t: 0, step: 0, go: 0, side: 0, fwd: 0, lift: 0, blow: 0, spin: Math.random() * 6, lx: 0, ly: 0, tx: 0, ty: 0, next: 0, blink: 1 + Math.random() * 3, wide: 0, mad: 0, out: [] }), mesh = m.mesh;
    m.pose = (s, dt) => pose(m, s, dt);
    m.dispose = () => mesh.skeleton.dispose();
    return m;
  }

  // ---------- movement ----------
  // s: { t (seconds), e (the enemy), hunt (0..1: a player is near), snap (0..1: biting), look (angle to that player from
  // where it faces), charge (0..1 while winding up a power), hit, dead }
  function pose(m, s, dt) {
    const { b, e, u } = { b: m.b, e: s.e, u: m.u }, L = m.look;
    if (!e.frozen && !s.dead) m.t += dt;
    const t = m.t + (e.bob || 0), k = s.hunt;
    // how fast it goes, along where it faces and to its side
    const vx = dt > 0 && m.px !== undefined ? (e.x - m.px) / dt : 0, vz = dt > 0 && m.px !== undefined ? (e.y - m.pz) / dt : 0; m.px = e.x; m.pz = e.y;
    const v = min(4, Math.hypot(vx, vz)), f = min(1, dt * 9), c = cos(s.yaw || 0), n = sin(s.yaw || 0);
    m.go += ((v > 0.15 ? 1 : 0) - m.go) * f; m.fwd += (max(-1, min(1, (vx * n + vz * c) / 2.5)) - m.fwd) * f; m.side += (max(-1, min(1, (vx * c - vz * n) / 2.5)) - m.side) * f; m.step += v * dt;
    if (s.charge > 0) { m.lift += (1 - m.lift) * min(1, dt * 7); m.wound = true; } else { if (m.wound) { m.wound = false; m.blow = 1; } m.lift *= max(0, 1 - dt * 16); }
    m.blow = max(0, m.blow - dt * 1.8);
    u.uIce.value += ((e.frozen && !s.dead ? 1 : 0) - u.uIce.value) * min(1, dt * 7);   // frozen: turns to ice, and thaws when time runs again
    u.uGlow.value = (L.glow || 1) * (e.frozen ? 0.35 : 1);
    m.out.length = 0;
    const j = b.body; j.position.copy(j.userData.at); j.position.y += L.float; j.scale.set(1, 1, 1); j.rotation.set(-(L.lean || 0), 0, 0);
    MOVE[m.id](m, t, k, s, dt);
    face(m, t, s, dt);
  }

  // Eyes and lids: glances around, locks on whoever it hunts, blinks, scowls, and opens wide when it hurts.
  function face(m, t, s, dt) {
    const b = m.b, L = m.look, e = s.e;
    if (t > m.next) { m.next = t + 0.5 + Math.random() * 1.9; m.tx = (Math.random() * 2 - 1) * (Math.random() < 0.4 ? 0.1 : 0.9); m.ty = 0.1 + Math.random() * 0.5; }
    const q = min(1, dt * 20), ax = s.hunt > 0.5 ? max(-1, min(1, s.look / 0.9)) : m.tx, ay = s.hunt > 0.5 ? 0.12 : m.ty;
    if (!e.frozen) { m.lx += (ax - m.lx) * q; m.ly += (ay - m.ly) * q; m.blink -= dt; if (m.blink < -0.2) m.blink = 1.4 + Math.random() * 3.6; }
    m.wide += ((s.hit || s.dead ? 1 : 0) - m.wide) * min(1, dt * 25); m.mad += (s.hunt - m.mad) * min(1, dt * 8);
    const shut = m.blink < 0 ? (m.blink > -0.07 ? -m.blink / 0.07 : max(0, 1 - (-m.blink - 0.07) / 0.13)) * (1 - m.wide) : 0;
    for (const [n, g] of [['L', 1], ['R', -1]]) {
      const E = b['eye' + n], D = b['lid' + n];
      if (E) { E.rotation.set(-m.ly * L.eye * 0.8, m.lx * L.eye, 0); if (!D) E.scale.y = max(0.05, 1 - shut) * (1 + 0.25 * m.wide); }
      if (D) D.rotation.set(-0.36 + 0.18 * m.mad + shut * (L.shut || 1.4) - m.wide * 0.35, 0, g * (0.16 * m.mad - 0.12 * m.wide));
    }
    if (b.eye) { const up = (-0.20 - 0.22 * m.mad) * (1 - shut) + shut * L.shut - m.wide * 0.2; b.eye.rotation.set(-0.30 - m.ly * L.eye * 0.4, m.lx * L.eye, 0); b.lid.rotation.x = up; b.lidD.rotation.x = 0.10 * m.mad - shut * 0.44 + m.wide * 0.2; }   // the geode: half open, wide open when it has found you
  }
  const spin = (j, x, y, z) => j.rotation.set(x, y, z);
  const both = (b, name, fn) => { fn(b[name + 'L'], 1); fn(b[name + 'R'], -1); };   // the same move on both sides: g flips y and z

  const MOVE = {
    globo(m, t, k, s) {   // waddles on its twig legs, its crest swaying like a branch; runs at you with its arms up
      const b = m.b, q = m.step * 2 * PI * 1.1, w = sin(q) * m.go, p = 1 + 0.022 * sin(t * 3.6) * (1 - m.go);
      b.body.position.y += abs(w) * 0.07; b.body.rotation.z = w * 0.15 - m.side * 0.06; b.body.rotation.x += m.fwd * 0.08; b.body.scale.set(2 - p, p, 2 - p);
      spin(b.legL, w * 0.85, 0, 0); spin(b.legR, -w * 0.85, 0, 0);
      both(b, 'arm', (j, g) => spin(j, -g * w * 0.4 * (1 - k), 0, g * (0.05 * sin(t * 2.4 + g) - 0.10 + k * (0.42 + 0.30 * sin(t * 15 + g)))));
      spin(b.crest, sin(t * 2.2) * 0.05 - m.fwd * 0.22 + abs(w) * 0.12, 0, sin(t * 1.7) * 0.06 - w * 0.22);
      b.jaw.rotation.x = 0.03 * sin(t * 2.4) + k * (0.06 + 0.06 * abs(sin(t * 9))) + s.snap * 0.12;
    },
    gota(m, t, k, s) {   // travels in heavy hops, tipping from side to side; its antlers wobble when it lands
      const b = m.b, q = m.step * PI * 1.5, up = abs(sin(q)) * m.go, y = 1 + (up - 0.45) * 0.20 * m.go + sin(t * 2.6) * 0.022 * (1 - m.go) + s.snap * 0.08, x = 1 / Math.sqrt(y);
      b.body.position.y += up * 0.16; b.body.scale.set(x, y, x); b.body.rotation.z = sin(q) * 0.09 * m.go; spin(b.mid, m.fwd * 0.06 + 0.02 * sin(t * 2.6), sin(t * 0.8) * 0.05, -m.side * 0.08);
      both(b, 'ant', (j, g) => spin(j, cos(q * 2) * 0.12 * m.go - m.fwd * 0.10 + k * 0.20 + sin(t * 1.9 + g) * 0.03, 0, g * (sin(t * 2.6 - 0.8) * 0.05 - up * 0.10 + k * 0.05 * sin(t * 17))));
      m.u.uGlow.value *= 0.9 + 0.15 * sin(t * 2.7) + k * 0.6;
    },
    murci(m, t, k, s) {   // wing cases up, gauze wings a blur, legs dangling behind; dips its head to ram you
      const b = m.b, w = t * 40, fly = 0.5 + 0.5 * sin(t * 2.4);
      b.body.position.y += fly * 0.07 + sin(w * 0.5) * 0.004; b.body.rotation.x += m.fwd * 0.16 + k * 0.08 + s.snap * 0.10 - 0.04; b.body.rotation.z = sin(t * 1.6) * 0.05 - m.side * 0.28;
      both(b, 'wing', (j, g) => spin(j, -0.05 * sin(t * 2.4) - 0.08 * k, 0, g * (0.05 * sin(t * 2.4 + 0.6) + 0.02 * sin(w) + 0.10 * k))); both(b, 'tip', (j, g) => spin(j, 0, g * 0.10 * cos(w), g * (0.16 + sin(w) * 0.42)));
      for (let i = 1; i < 4; i++) both(b, 'l' + i, (j, g) => spin(j, 0.10 + m.fwd * 0.30 + sin(t * 5 + i * 1.1 + g) * 0.10, 0, g * (sin(t * 3.1 + i + g) * 0.07 - 0.05)));
    },
    chispa(m, t, k, s, dt) {   // the funnel screws itself along, bending as it goes; mask, hands and shards float around it
      const b = m.b; if (!s.e.frozen && !s.dead) m.spin -= dt * (7 + k * 6 + m.go * 3);
      const c = cos(m.spin), n = sin(m.spin), lean = (j, x, z) => { j.rotation.set(x * c - z * n, 0, x * n + z * c); };   // a lean in the room, seen from a turning bone
      b.body.position.y += 0.02 + 0.025 * sin(t * 2.6); b.body.rotation.z = -m.side * 0.18; b.body.rotation.x += m.fwd * 0.12;
      b.w1.rotation.set(0, m.spin, 0); b.w2.rotation.set(sin(t * 3.1) * 0.10 - m.fwd * 0.16, m.spin, cos(t * 2.7) * 0.10 + m.side * 0.2, 'XZY'); lean(b.w3, sin(t * 3.1 - 1) * 0.20 - m.fwd * 0.25, cos(t * 2.7 - 1) * 0.20 + m.side * 0.3);
      b.head.position.copy(b.head.userData.at); b.head.position.y += sin(t * 2.6 - 0.7) * 0.018; b.head.position.z += s.snap * 0.06 + k * 0.02; spin(b.head, sin(t * 1.9) * 0.05 + k * 0.05, sin(t * 1.3) * 0.08 * (1 - k), sin(t * 2.1) * 0.05);
      both(b, 'arm', (j, g) => { j.position.copy(j.userData.at); j.position.y += sin(t * 2.6 + g * 0.9) * 0.045 + k * 0.06; j.position.z += k * (0.05 + 0.05 * sin(t * 8 + g)) + s.snap * 0.08; spin(j, sin(t * 2.2 + g) * 0.12 - k * 0.45 - s.snap * 0.4, g * 0.10 * sin(t * 1.7), g * 0.12 * sin(t * 2.4)); });
      b.spin.rotation.y = -t * (2.2 + k); m.u.uGlow.value *= 0.95 + 0.2 * sin(t * 5) + k * 0.4;
    },
    fantasma(m, t, k, s) {   // drifts, cloak and hood streaming behind; its crown bristles and its claws rise to grab
      const b = m.b, z = 1 + 0.02 * sin(t * 3) + k * 0.10;
      b.body.position.y += sin(t * 1.9) * 0.05; b.body.rotation.z = sin(t * 1.3) * 0.05 - m.side * 0.15; b.body.rotation.x += m.fwd * 0.10;
      spin(b.hem1, -m.fwd * 0.25 + sin(t * 2.3) * 0.06, sin(t * 1.1) * 0.12, sin(t * 1.7) * 0.06 + m.side * 0.2); spin(b.hem2, -m.fwd * 0.30 + sin(t * 2.3 - 0.9) * 0.11, sin(t * 1.1 - 0.8) * 0.22, sin(t * 1.7 - 0.9) * 0.10 + m.side * 0.25);
      spin(b.tip, sin(t * 2.1 - 1) * 0.14 - m.fwd * 0.2, sin(t * 1.6) * 0.22 + m.side * 0.3, 0); spin(b.crown, -0.03 * sin(t * 1.9 - 0.6), 0, sin(t * 1.3 - 0.8) * 0.06); b.crown.scale.set(z, z, 1);
      both(b, 'arm', (j, g) => spin(j, sin(t * 1.9 + g * 0.6) * 0.14 - k * 0.55 - s.snap * 0.35, g * (0.08 - k * 0.22), g * (0.08 * sin(t * 1.4) + k * 0.10)));
      m.u.uGlow.value *= 0.95 + 0.15 * sin(t * 3.1) + k * 0.3; m.mat.opacity = s.dead ? m.mat.opacity : m.look.op - 0.06 + 0.06 * sin(t * 2.7);
    },
    ojo(m, t, k, s, dt) {   // hangs in the air above a ring of splinters, and opens up when it finds you
      const b = m.b, p = 1 + s.snap * 0.05; if (!s.e.frozen && !s.dead) m.spin += dt * (0.9 + k * 2.6 + m.go * 0.8);
      b.body.position.y += sin(t * 2.0) * 0.04 + 0.02; b.body.rotation.z = sin(t * 1.4) * 0.06 - m.side * 0.20; b.body.rotation.x += m.fwd * 0.10; b.body.scale.set(p, p, p);
      spin(b.spin, -b.body.rotation.x * 0.8, m.spin, 0); b.spin.position.y = b.spin.userData.at.y + sin(t * 2.0 - 0.9) * 0.02;
      m.u.uGlow.value *= 0.75 + 0.2 * sin(t * 2.4) + k * 0.7;
    },
    diablo(m, t, k, s) {   // stomps about on stone feet, tail swaying; cackles and throws up its fists
      const b = m.b, q = m.step * 2 * PI * 1.05, w = sin(q) * m.go;
      b.body.position.y += abs(w) * 0.05 + sin(t * 3) * 0.005; b.body.rotation.z = w * 0.09; b.body.rotation.x += m.fwd * 0.05;
      spin(b.legL, w * 0.75, 0, 0); spin(b.legR, -w * 0.75, 0, 0);
      both(b, 'arm', (j, g) => spin(j, -g * w * 0.6 - k * (0.85 + 0.25 * sin(t * 9 + g * PI / 2)) - s.snap * 0.5 + sin(t * 2.4 + g) * 0.06, 0, g * (0.05 + k * 0.30)));
      spin(b.head, sin(t * 2.4) * 0.03 - k * 0.05, sin(t * 0.9) * 0.10 * (1 - k), sin(t * 1.6) * 0.05 - w * 0.05);
      ['t1', 't2', 't3'].forEach((n, i) => spin(b[n], 0, sin(t * 3 - i * 0.9) * (0.14 + i * 0.07), sin(t * 2.2 - i * 0.8) * (0.08 + i * 0.08)));
      b.jaw.rotation.x = 0.02 + k * (0.06 + 0.06 * abs(sin(t * 8))) + s.snap * 0.10; m.u.uGlow.value *= 0.85 + 0.2 * sin(t * 3.3) + k * 0.35;
    },
    calavera(m, t, k, s) {   // roars along with its mane of fire streaming behind, shedding embers
      const b = m.b, fall = s.e.spawnT > 0 ? 1 : 0, z = 1 + 0.08 * sin(t * 11) + m.go * 0.10 + fall * 0.5;
      b.body.position.y += sin(t * 2.6) * 0.045; b.body.rotation.z = sin(t * 2.1) * 0.08 - m.side * 0.22; b.body.rotation.x += m.fwd * 0.10 - s.snap * 0.12;
      b.jaw.rotation.x = 0.03 + abs(sin(t * (5 + (k > 0.5 ? 6 : 0)))) * (0.05 + 0.12 * k) + s.snap * 0.18;
      spin(b.f1, sin(t * 4.7) * 0.09 - m.fwd * 0.1 + fall * 0.7, sin(t * 5.3) * 0.10, sin(t * 6.1) * 0.07); b.f1.scale.set(1 + 0.04 * sin(t * 13), 1 + 0.05 * sin(t * 9.7), z); spin(b.f2, sin(t * 4.7 - 1) * 0.20 + fall * 0.5, sin(t * 5.3 - 1.1) * 0.34 + m.side * 0.3, 0);
      m.u.uGlow.value *= 0.95 + 0.15 * sin(t * 13) * sin(t * 5) + k * 0.3; if (Math.random() < 0.05 + fall * 0.5) m.out.push(['ember', b.f2, Math.random() * 0.2 - 0.1, 0.05, -0.1]);
    },
    jefe(m, t, k, s) {   // waddles, pumping its knotted fists; the crown hops, the furnace roars and the stumps smoke
      const b = m.b, q = m.step * 2 * PI * 0.9, w = sin(q) * m.go;
      b.body.position.y += abs(w) * 0.05; b.body.rotation.z = w * 0.10 + sin(t * 1.6) * 0.015; spin(b.head, sin(t * 1.9) * 0.025 - s.hit * 0.1, sin(q) * 0.08 * m.go, 0);
      spin(b.legL, w * 0.7, 0, 0); spin(b.legR, -w * 0.7, 0, 0);
      both(b, 'arm', (j, g) => spin(j, -g * w * 0.55 - k * 0.55 - k * max(0, sin(t * 7 + g * PI / 2)) * 0.5 + sin(t * 1.9 + g) * 0.05, 0, g * (0.04 + 0.16 * k)));
      const hop = max(0, sin(q * 2 - 0.9)) * m.go; b.crown.position.copy(b.crown.userData.at).setY(b.crown.userData.at.y + hop * 0.035); spin(b.crown, 0, 0, sin(q - 0.6) * 0.07 * m.go);
      spin(b.fuse, sin(t * 2.7) * 0.08, 0, sin(t * 3.3) * 0.12); b.jaw.rotation.x = 0.03 + 0.03 * sin(t * 5) + k * (0.05 + 0.05 * sin(t * 10)) + s.hit * 0.12;
      m.u.uGlow.value *= 1 + 0.2 * sin(t * 11) * sin(t * 7.3) + k * 0.25;
      m.out.push(['spark', b.fuse, 0.115, 0.170, 0]); if (Math.random() < 0.05) m.out.push(['smoke', b.head, Math.random() < 0.5 ? 0.24 : -0.24, 0.47, -0.32]);
    },
    escorpion(m, t, k, s) {   // six legs in step, claws snipping, the sting swaying until it strikes
      const b = m.b, q = m.step * 2 * PI * 1.3; b.body.position.y += 0.012 * sin(t * 2.4); b.body.rotation.z = sin(q) * 0.03 * m.go;
      ['l1', 'l2', 'l3'].forEach((n, i) => both(b, n, (j, g) => { const h = q + (i + (g > 0 ? 0 : 1)) * PI; spin(j, 0, g * sin(h) * 0.30 * m.go, g * (max(0, cos(h)) * 0.28 * m.go + 0.03 * sin(t * 2.4 + i))); }));
      both(b, 'arm', (j, g) => spin(j, -0.05 - k * 0.32 - 0.05 * sin(t * 2 + g), g * (sin(t * 1.7 + g) * 0.08 + k * 0.22), 0)); both(b, 'claw', (j, g) => j.rotation.y = -g * (0.10 + 0.42 * Math.pow(max(0, sin(t * (3.1 + k * 3) + g)), 2)));
      both(b, 'fang', (j, g) => j.rotation.y = g * (0.06 + 0.12 * sin(t * 5 + g)));
      for (let i = 1; i <= 5; i++) spin(b['t' + i], (i < 4 ? -0.02 : 0.03) + sin(t * 1.9 - i * 0.5) * 0.045 + s.snap * 0.17 - k * 0.05, 0, sin(t * 1.4 - i * 0.55) * 0.07 + m.side * 0.05);
      m.u.uGlow.value *= 0.95 + 0.25 * sin(t * 3.7) + s.snap * 0.5;
    },
    yeti(m, t, k, s) {   // walks on its knuckles; winds up with both arms overhead and slams the ground
      const b = m.b, q = m.step * 2 * PI * 0.85, w = sin(q) * m.go, l = smooth(m.lift), z = m.blow;
      b.body.position.y += abs(w) * 0.04 + l * 0.16; b.body.rotation.z = w * 0.09; b.body.rotation.x += -l * 0.22 + z * 0.22; const y = 1 + sin(t * 2.2) * 0.015 + l * 0.05 - z * 0.12; b.body.scale.set(1 / Math.sqrt(y), y, 1 / Math.sqrt(y));
      spin(b.head, 0.02 * sin(t * 2.2) - l * 0.12, -w * 0.10, 0); spin(b.legL, w * 0.6 + l * 0.2, 0, 0); spin(b.legR, -w * 0.6 + l * 0.2, 0, 0);
      both(b, 'arm', (j, g) => spin(j, (-g * w * 0.55 - k * 0.25 - s.snap * 0.4) * (1 - l) - l * 2.5 + z * 0.35, 0, g * (0.03 * sin(t * 2.2) + 0.10 * k + l * 0.25))); both(b, 'fore', (j, g) => spin(j, -0.10 - max(0, g * w) * 0.4 - l * 0.35 - k * 0.2, 0, 0));
      b.jaw.rotation.x = 0.02 * sin(t * 2.2) + k * (0.05 + 0.04 * sin(t * 7)) + l * 0.20 + s.hit * 0.12;
    },
    dragon(m, t, k, s) {   // beats its wings; rears its head, fills its throat with fire and spits it out
      const b = m.b, q = m.step * 2 * PI, w = sin(q) * m.go, f = t * (4.6 + m.go * 2), l = smooth(m.lift), z = m.blow;
      b.body.position.y += abs(w) * 0.045 + 0.01 * sin(f); b.body.rotation.z = w * 0.06; b.body.rotation.x += -l * 0.12 + z * 0.10; const y = 1 + sin(t * 2.4) * 0.012 + l * 0.05; b.body.scale.set(y, y, y);
      both(b, 'wing', (j, g) => spin(j, 0, g * (0.42 - 0.22 * cos(f) - l * 0.25), g * (0.05 + sin(f) * 0.24 + l * 0.35))); both(b, 'tip', (j, g) => spin(j, 0, g * 0.3, g * sin(f - 1) * 0.28));
      spin(b.legL, w * 0.6, 0, 0); spin(b.legR, -w * 0.6, 0, 0); both(b, 'arm', (j, g) => spin(j, -g * w * 0.45 - k * 0.4 - s.snap * 0.4 - l * 0.4, 0, g * 0.1 * k));
      spin(b.head, 0.03 * sin(t * 2.4) - l * 0.45 + z * 0.28 - k * 0.04, sin(t * 1.1) * 0.08 * (1 - k) * (1 - l), sin(t * 1.7) * 0.03); m.tail = m.tail || lifter(b, ['t1', 't2', 't3']); b.t1.position.y = b.t1.userData.at.y + 0.05;   // held clear of the floor, because all of them lean back
      m.tail.c.forEach((j, i) => { spin(j, 0, sin(t * 2 - i * 0.8) * (0.10 + i * 0.07), sin(t * 1.6 - i * 0.7) * 0.06); j.rotateOnAxis(m.tail.ax, i ? -0.10 : 0.40 + l * 0.30); });
      b.jaw.rotation.x = 0.05 + 0.03 * sin(t * 2.4) + k * (0.08 + 0.05 * sin(t * 8)) + s.snap * 0.15 + l * 0.42 + z * 0.5 + s.hit * 0.2;
      m.u.uHeat.value = max(l, z); m.u.uGlow.value *= 0.9 + 0.15 * sin(t * 9) + l * 2.2 + z * 2;
      if (Math.random() < 0.03 + l * 0.3) m.out.push([l > 0.2 ? 'ember' : 'smoke', b.head, Math.random() < 0.5 ? 0.074 : -0.074, 0.172, 0.40]);
    },
  };

  return { has: id => pack.has(id) && !!LOOK[id], look: id => LOOK[id], make, textures: pack.textures };
}
