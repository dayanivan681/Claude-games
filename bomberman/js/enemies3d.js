// ================= Enemies in sculpted 3D (WebGL · Three.js) =================
// The eight enemies and the four bosses as real models: sculpted, rigged and baked in Blender
// (tools/enemy_kit.py → models/enem*). One skinned mesh each, so an enemy is one draw call. This module builds
// them and moves their bones; chars3d.js decides where they are, when they burn, freeze or dig, and keeps its own
// simpler models for when this pack can't be loaded.
//
// Model space: feet at y = 0, facing +z, its left side at +x. Bones ending in L have a mirrored R.
import * as THREE from '../vendor/three.module.min.js';
import { OBJS, DATA } from '../models/enemy-kit.js';

const FILES = ['enemies-color.webp', 'enemies-normal.webp', 'enemies-finish.webp'];   // finish: glow, roughness, metal
const { sin, cos, abs, max, min, PI } = Math;
const smooth = t => { t = max(0, min(1, t)); return t * t * (3 - 2 * t); };

// size: scale on screen · float: height it hovers at · coat: gloss · rim: colour of the light that outlines it ·
// lean: how far it looks up at the camera · eye: how far its eyes turn · shut: how far a lid must turn to close
const LOOK = {
  globo: { size: 0.98, float: 0.27, coat: 1, rim: '#ffd9b0', eye: 0.42 },
  gota: { size: 1, float: 0, coat: 1, rim: '#bdf0ff', eye: 0.42 },
  murci: { size: 1, float: 0.2, coat: 0.12, rim: '#d9b0ff', eye: 0.34 },
  chispa: { size: 1.02, float: 0.14, coat: 0.6, rim: '#fff3a0', eye: 0.4, glow: 1.1 },
  fantasma: { size: 0.98, float: 0.1, coat: 0, rim: '#b8d4ff', eye: 0.16, op: 0.93, fade: [0.0, 0.34], glow: 1.7 },
  ojo: { size: 1.02, float: 0.08, coat: 1, rim: '#c8ffd8', eye: 0.5, shut: 0.95 },
  diablo: { size: 0.98, float: 0, coat: 0.35, rim: '#ffc0a0', eye: 0.36 },
  calavera: { size: 1.02, float: 0.1, coat: 0.5, rim: '#ffd0f0', eye: 0.42, lean: 0.12, glow: 1.9 },
  jefe: { size: 0.86, float: 0, coat: 0.7, rim: '#d8b8ff', eye: 0.36, glow: 1.5 },
  escorpion: { size: 0.9, float: 0, coat: 0.6, rim: '#ffd8a0', eye: 0.36, glow: 1.4 },
  yeti: { size: 0.86, float: 0, coat: 0, rim: '#d0f0ff', eye: 0.36, glow: 1.2 },
  dragon: { size: 0.84, float: 0, coat: 0.35, rim: '#ffb080', eye: 0.34, glow: 1.3 },
};

// Load the models and their textures, once; resolves to { has(id), look(id), make(id, env), textures }.
let once = null;
export const load = () => once || (once = open());
async function open() {
  const files = new THREE.TextureLoader();
  const [map, normalMap, finish] = await Promise.all(FILES.map(f => files.loadAsync(new URL('../models/' + f, import.meta.url).href)));
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const geo = unpack(), inverses = {};
  const V = new THREE.Vector3();

  // ---------- material ----------
  // One shader for all of them: baked colour, normals and finish, a glow that can pulse, a rim light so they stand
  // out from the board, a coat of ice, a hem that can dissolve (the wraith), and nothing drawn below the floor (the scorpion digs in).
  function material(L, env) {
    const m = new THREE.MeshPhysicalMaterial({ map, normalMap, roughnessMap: finish, metalnessMap: finish, roughness: 1, metalness: 1, color: L.color || '#ffffff',
      clearcoat: Math.max(0.01, L.coat), clearcoatRoughness: 0.14, envMap: env, envMapIntensity: 0.85, transparent: !!L.op, opacity: L.op || 1 });
    const u = m.userData.u = { uGlow: { value: L.glow || 1 }, uRim: { value: new THREE.Color(L.rim).multiplyScalar(0.55) }, uFade: { value: new THREE.Vector2(...(L.fade || [-9, -8])) }, uIce: { value: 0 }, uHeat: { value: 0 } };
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = 'uniform vec2 uFade; varying float vFade; varying float vHigh;\n' + sh.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = smoothstep( uFade.x, uFade.y, position.y );')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvHigh = ( modelMatrix * vec4( transformed, 1.0 ) ).y;');
      sh.fragmentShader = 'uniform float uGlow; uniform float uIce; uniform float uHeat; uniform vec3 uRim; varying float vFade; varying float vHigh;\n' + sh.fragmentShader
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif ( vHigh < - 0.01 ) discard;')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = max( vec3( 0.0 ), mix( vec3( dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) ), diffuseColor.rgb, 1.22 ) ) * 0.70;\ndiffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.10, 0.44, 0.92 ) * ( 0.20 + 1.20 * sqrt( dot( diffuseColor.rgb, vec3( 0.3, 0.55, 0.15 ) ) ) ), uIce * 0.86 );')   // the board\'s bright exposure washes colours out
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * mix( vec3( 1.0 ), vec3( 1.7, 0.42, 0.05 ), uHeat ) * texelRoughness.r * uGlow;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.16, uIce );')
        .replace('#include <opaque_fragment>', 'float rim = 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) );\noutgoingLight += ( uRim * rim * rim * rim + vec3( 0.28, 0.66, 1.05 ) * rim * rim * uIce ) * ( 0.3 + 0.7 * saturate( normal.y * 0.5 + 0.5 ) );\ndiffuseColor.a *= vFade;\n#include <opaque_fragment>');
    };
    m.customProgramCacheKey = () => 'enemy';
    return m;
  }

  // ---------- rig ----------
  function make(id, env) {
    const L = LOOK[id], list = OBJS[id].bones, bones = list.map(() => new THREE.Bone()), b = {};
    list.forEach(([name, up, x, y, z], i) => {
      const q = up < 0 ? [0, 0, 0] : list[up].slice(2), j = bones[i];
      j.position.set(x - q[0], y - q[1], z - q[2]); j.userData.at = j.position.clone(); j.userData.rest = new THREE.Vector3(x, y, z);
      if (up >= 0) bones[up].add(j); b[name] = j;
    });
    bones[0].updateMatrixWorld(true);
    if (!inverses[id]) inverses[id] = bones.map(j => j.matrixWorld.clone().invert());
    const mat = material(L, env), mesh = new THREE.SkinnedMesh(geo[id], mat);
    mesh.add(bones[0]); mesh.bind(new THREE.Skeleton(bones, inverses[id]), new THREE.Matrix4()); mesh.frustumCulled = false;
    const m = { id, look: L, mesh, mat, b, u: mat.userData.u, t: 0, step: 0, go: 0, side: 0, fwd: 0, lift: 0, blow: 0, spin: 0, lx: 0, ly: 0, tx: 0, ty: 0, next: 0, blink: 1 + Math.random() * 3, wide: 0, mad: 0, out: [] };
    m.chains = CHAINS[id] ? CHAINS[id].map(names => { const c = names.map(n => b[n]), d = V.copy(c[c.length - 1].userData.rest).sub(c[0].userData.rest).setY(0).normalize(); return { c, ax: new THREE.Vector3(d.z, 0, -d.x) }; }) : [];
    if (id === 'chispa') { m.arcs = arcs(); mesh.add(m.arcs); }
    m.pose = (s, dt) => pose(m, s, dt);
    m.dispose = () => { mesh.skeleton.dispose(); if (m.arcs) m.arcs.geometry.dispose(); };
    return m;
  }
  const CHAINS = { ojo: [['k1L', 'k2L', 'k3L'], ['k1R', 'k2R', 'k3R'], ['m1L', 'm2L', 'm3L'], ['m1R', 'm2R', 'm3R'], ['b1', 'b2', 'b3']] };

  // Electricity: three jagged ribbons that jump somewhere else many times a second.
  const arcMat = new THREE.MeshBasicMaterial({ color: '#fff9c8', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }), ARC = 6;
  function arcs() {
    const g = new THREE.BufferGeometry(), ix = [];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * (ARC + 1) * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    for (let k = 0; k < 3; k++) for (let i = 0; i < ARC; i++) { const a = (k * (ARC + 1) + i) * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(ix); const o = new THREE.Mesh(g, arcMat); o.frustumCulled = false; o.renderOrder = 4; o.userData.at = 0; return o;
  }
  function jump(o, t) {
    if (t < o.userData.at) return;
    o.userData.at = t + 0.045 + Math.random() * 0.05;
    const p = o.geometry.attributes.position, R = Math.random;
    for (let k = 0; k < 3; k++) {
      const a0 = R() * 6.28, a1 = a0 + (R() < 0.5 ? -1 : 1) * (0.45 + R() * 0.55), r0 = 0.28 + R() * 0.08, r1 = 0.36 + R() * 0.14, z0 = -0.06 - R() * 0.06, w = R() < 0.25 ? 0 : 0.014;
      for (let i = 0; i <= ARC; i++) {
        const u = i / ARC, a = a0 + (a1 - a0) * u, r = r0 + (r1 - r0) * u + sin(u * PI) * 0.07 + (i % 2 ? 1 : -1) * 0.03 * (i > 0 && i < ARC), h = w * (1 - abs(u * 2 - 1) * 0.7), j = (k * (ARC + 1) + i) * 2;
        p.setXYZ(j, cos(a) * (r - h), 0.42 + m0(o) + sin(a) * (r - h), z0); p.setXYZ(j + 1, cos(a) * (r + h), 0.42 + m0(o) + sin(a) * (r + h), z0 + 0.01);
      }
    }
    p.needsUpdate = true;
  }
  const m0 = o => o.userData.y || 0;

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
    if (b.eye) { b.eye.rotation.set(-m.ly * L.eye * 0.7, m.lx * L.eye, 0); b.lid.rotation.x = -0.16 + 0.12 * m.mad + shut * L.shut - m.wide * 0.35; b.lidD.rotation.x = -shut * 0.55 + m.wide * 0.25; }
  }
  const spin = (j, x, y, z) => j.rotation.set(x, y, z);
  const both = (b, name, fn) => { fn(b[name + 'L'], 1); fn(b[name + 'R'], -1); };   // the same move on both sides: g flips y and z

  const MOVE = {
    globo(m, t, k, s) {   // bobs on the wind, swells with rage; its string trails behind
      const b = m.b, w = sin(t * 1.7) * 0.10 - m.side * 0.2, p = 1 + 0.02 * sin(t * 5) + k * 0.05 + s.snap * 0.05;
      b.body.position.y += sin(t * 2.6) * 0.04; b.body.rotation.z = w; b.body.rotation.x += m.fwd * 0.10 + cos(t * 1.3) * 0.04; b.body.scale.set(p, 2 - p, p);
      spin(b.s1, m.fwd * 0.7 + cos(t * 2.1) * 0.12, 0, -w + sin(t * 2.6 - 0.8) * 0.30); spin(b.s2, m.fwd * 0.4, 0, sin(t * 2.6 - 1.7) * 0.42); spin(b.s3, m.fwd * 0.2, 0, sin(t * 2.6 - 2.6) * 0.5);
      b.jaw.rotation.x = 0.03 + 0.03 * sin(t * 2.3) + k * (0.08 + 0.07 * sin(t * 12)) + s.snap * 0.10;
    },
    gota(m, t, k, s) {   // squashes and stretches along in little hops, its tip whipping after it
      const b = m.b, q = m.step * 2 * PI, up = abs(sin(q / 2 * 1.6)) * m.go, y = 1 + (up - 0.45) * 0.30 * m.go + sin(t * 3.4) * 0.035 * (1 - m.go) + s.snap * 0.10, x = 1 / Math.sqrt(y);
      b.body.position.y += up * 0.13; b.body.scale.set(x, y, x);
      const wag = cos(q * 0.8) * m.go; spin(b.mid, m.fwd * 0.10, 0, -m.side * 0.12); spin(b.t1, -m.fwd * 0.30 + wag * 0.16 + sin(t * 3.4 - 1) * 0.07, 0, m.side * 0.3 + sin(t * 2.2) * 0.07); spin(b.t2, -m.fwd * 0.45 + wag * 0.32 + sin(t * 3.4 - 1.8) * 0.16, 0, m.side * 0.4 + sin(t * 2.2 - 0.8) * 0.15);
      b.jaw.rotation.x = 0.03 * sin(t * 3.4) + k * (0.07 + 0.05 * sin(t * 9)) + s.snap * 0.10;
    },
    murci(m, t, k, s) {   // beats its wings; the tips lag behind, the ears fold back to attack
      const b = m.b, w = t * 14, up = sin(w), lag = sin(w - 1.1);
      b.body.position.y += -up * 0.045 + sin(t * 2.3) * 0.03; b.body.rotation.x += m.fwd * 0.12; b.body.rotation.z = -m.side * 0.25;
      both(b, 'wing', (j, g) => spin(j, 0, g * (0.20 - 0.25 * cos(w)), g * (0.08 + up * 0.62))); both(b, 'tip', (j, g) => spin(j, 0, g * 0.2, g * lag * 0.55));
      both(b, 'ear', (j, g) => spin(j, -0.35 * k + 0.05 * sin(t * 6 + g), 0, -g * (0.22 * k + 0.05 * sin(t * 2.7 + g * 2))));
      b.jaw.rotation.x = 0.06 + 0.04 * sin(t * 4) + k * 0.18 + s.snap * 0.22;
    },
    chispa(m, t, k, s, dt) {   // its bolts wheel around it, faster when it smells you
      const b = m.b, z = sin(t * 23) * sin(t * 7.3);
      if (!s.e.frozen && !s.dead) m.spin -= dt * (1.5 + k * 5);
      b.spin.rotation.z = m.spin; const p = 1 + 0.03 * sin(t * 9) + s.snap * 0.08; b.body.scale.setScalar(p); b.spin.scale.setScalar(1 + 0.07 * z);
      b.body.position.y += sin(t * 5) * 0.035; b.body.position.x += sin(t * 47) * 0.006; b.body.rotation.z = -m.side * 0.15; b.body.rotation.x += m.fwd * 0.08;
      m.u.uGlow.value *= 1 + 0.4 * z + 0.35 * k;
      m.arcs.visible = !s.e.frozen && !s.dead; m.arcs.userData.y = b.body.position.y - 0.42; if (m.arcs.visible) jump(m.arcs, s.t);
    },
    fantasma(m, t, k, s) {   // drifts; its rags stream after it and its hands rise to grab
      const b = m.b;
      b.body.position.y += sin(t * 1.9) * 0.05; b.body.rotation.z = sin(t * 1.3) * 0.05 - m.side * 0.15; b.body.rotation.x += m.fwd * 0.10;
      spin(b.hem1, -m.fwd * 0.28 + sin(t * 2.3) * 0.07, sin(t * 1.1) * 0.10, sin(t * 1.7) * 0.07 + m.side * 0.2); spin(b.hem2, -m.fwd * 0.34 + sin(t * 2.3 - 0.9) * 0.13, sin(t * 1.1 - 0.8) * 0.16, sin(t * 1.7 - 0.9) * 0.12 + m.side * 0.25);
      spin(b.tip, -0.1 + sin(t * 2.1 - 1) * 0.16 - m.fwd * 0.2, sin(t * 1.6) * 0.22 + m.side * 0.3, 0);
      both(b, 'arm', (j, g) => spin(j, -0.10 + sin(t * 1.9 + g * 0.6) * 0.14 - k * 0.75 - s.snap * 0.35, g * (0.12 - k * 0.25), g * 0.1 * sin(t * 1.4)));
      m.u.uGlow.value *= 0.95 + 0.15 * sin(t * 3.1) + k * 0.3; m.mat.opacity = s.dead ? m.mat.opacity : m.look.op - 0.08 + 0.08 * sin(t * 2.7);
    },
    ojo(m, t, k, s) {   // swims on its tentacles without ever looking away
      const b = m.b; b.body.position.y += sin(t * 2.2) * 0.035 + 0.02; b.body.rotation.z = sin(t * 1.5) * 0.05 - m.side * 0.18; b.body.rotation.x += m.fwd * 0.08 - 0.05;
      const p = 1 + 0.02 * sin(t * 4.4) + s.snap * 0.06; b.body.scale.set(p, p, p);
      m.chains.forEach(({ c, ax }, i) => c.forEach((j, n) => j.quaternion.setFromAxisAngle(ax, sin(t * (3 + m.go) + i * 1.9 - n * 0.95) * (0.15 + n * 0.10) - n * 0.05 - k * 0.12 * (i < 2 ? 1 : 0))));
    },
    diablo(m, t, k, s) {   // struts, swishes its tail, cackles and throws up its claws
      const b = m.b, q = m.step * 2 * PI * 1.15, w = sin(q) * m.go;
      b.body.position.y += abs(w) * 0.05 + sin(t * 3) * 0.006; b.body.rotation.z = w * 0.07; b.body.rotation.x += m.fwd * 0.05;
      spin(b.legL, w * 0.75, 0, 0); spin(b.legR, -w * 0.75, 0, 0);
      both(b, 'arm', (j, g) => spin(j, -g * w * 0.6 - k * 1.15 - s.snap * 0.5 + sin(t * 2.4 + g) * 0.06, 0, g * (0.05 + k * 0.45)));
      spin(b.head, -0.04 + sin(t * 2.4) * 0.03 - k * 0.05, sin(t * 0.9) * 0.10 * (1 - k), sin(t * 1.6) * 0.05 - w * 0.05);
      ['t1', 't2', 't3'].forEach((n, i) => spin(b[n], 0, sin(t * 3 - i * 0.9) * (0.14 + i * 0.07), sin(t * 2.2 - i * 0.8) * (0.08 + i * 0.08)));
      b.jaw.rotation.x = 0.02 + k * (0.06 + 0.06 * abs(sin(t * 8))) + s.snap * 0.10;
    },
    calavera(m, t, k, s) {   // chatters its teeth, wobbling on a tail of ghost fire
      const b = m.b;
      b.body.position.y += sin(t * 2.6) * 0.045; b.body.rotation.z = sin(t * 2.1) * 0.08 - m.side * 0.22; b.body.rotation.x += m.fwd * 0.10 - s.snap * 0.15;
      b.jaw.rotation.x = abs(sin(t * (6 + (k > 0.5 ? 6 : 0)))) * (0.07 + 0.13 * k) + s.snap * 0.18;
      spin(b.f1, -m.fwd * 0.2 + sin(t * 3.7) * 0.12, sin(t * 4.3) * 0.30, 0); spin(b.f2, sin(t * 3.7 - 1) * 0.22, sin(t * 4.3 - 1.1) * 0.5, 0); const z = 1 + 0.12 * sin(t * 11) + m.go * 0.12; b.f1.scale.set(1, 1, z);
      m.u.uGlow.value *= 0.95 + 0.2 * sin(t * 13) * sin(t * 5) + k * 0.35;
    },
    jefe(m, t, k, s) {   // waddles, pumping its iron fists; the crown hops, the furnace roars and the pipes smoke
      const b = m.b, q = m.step * 2 * PI * 0.9, w = sin(q) * m.go;
      b.body.position.y += abs(w) * 0.05; b.body.rotation.z = w * 0.10 + sin(t * 1.6) * 0.015; spin(b.head, sin(t * 1.9) * 0.025 - s.hit * 0.1, sin(q) * 0.08 * m.go, 0);
      spin(b.legL, w * 0.7, 0, 0); spin(b.legR, -w * 0.7, 0, 0);
      both(b, 'arm', (j, g) => spin(j, -g * w * 0.55 - k * 0.55 - k * max(0, sin(t * 7 + g * PI / 2)) * 0.5 + sin(t * 1.9 + g) * 0.05, 0, g * (0.04 + 0.16 * k)));
      const hop = max(0, sin(q * 2 - 0.9)) * m.go; b.crown.position.copy(b.crown.userData.at).setY(b.crown.userData.at.y + hop * 0.035); spin(b.crown, 0, 0, sin(q - 0.6) * 0.07 * m.go);
      spin(b.fuse, sin(t * 2.7) * 0.08, 0, sin(t * 3.3) * 0.12); b.jaw.rotation.x = 0.03 + 0.03 * sin(t * 5) + k * (0.05 + 0.05 * sin(t * 10)) + s.hit * 0.12;
      m.u.uGlow.value *= 1 + 0.2 * sin(t * 11) * sin(t * 7.3) + k * 0.25;
      m.out.push(['spark', b.fuse, 0.118, 0.172, 0]); if (Math.random() < 0.05) m.out.push(['smoke', b.head, Math.random() < 0.5 ? 0.24 : -0.24, 0.50, -0.32]);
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
      spin(b.head, 0.03 * sin(t * 2.4) - l * 0.45 + z * 0.28 - k * 0.04, sin(t * 1.1) * 0.08 * (1 - k) * (1 - l), sin(t * 1.7) * 0.03); ['t1', 't2', 't3'].forEach((n, i) => spin(b[n], 0, sin(t * 2 - i * 0.8) * (0.10 + i * 0.07), sin(t * 1.6 - i * 0.7) * 0.06));
      b.jaw.rotation.x = 0.05 + 0.03 * sin(t * 2.4) + k * (0.08 + 0.05 * sin(t * 8)) + s.snap * 0.15 + l * 0.42 + z * 0.5 + s.hit * 0.2;
      m.u.uHeat.value = max(l, z); m.u.uGlow.value *= 0.9 + 0.15 * sin(t * 9) + l * 2.2 + z * 2;
      if (Math.random() < 0.03 + l * 0.3) m.out.push([l > 0.2 ? 'ember' : 'smoke', b.head, Math.random() < 0.5 ? 0.07 : -0.07, 0.17, 0.40]);
    },
  };

  return { has: id => !!OBJS[id] && !!LOOK[id], look: id => LOOK[id], make, textures: [map, normalMap, finish] };
}

// The meshes travel as differences between neighbours, which compress far better (tools/enemy_kit.py, squeeze).
function unpack() {
  const bin = atob(DATA), buf = new Uint8Array(bin.length), geo = {};
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  for (const name in OBJS) {
    const { v, i, at, lo, hi } = OBJS[name]; let p = at;
    const wide = n => { const a = new Uint16Array(n); for (let k = 0; k < n; k++) a[k] = buf[p + k] | buf[p + n + k] << 8; p += 2 * n; return a; };
    const track = bits => { const a = wide(v), top = (1 << bits) - 1; for (let k = 0, x = 0; k < v; k++) a[k] = x = x + (a[k] >> 1 ^ -(a[k] & 1)) & top; return a; };
    const bytes = () => buf.subarray(p, p += v), signed = () => { const a = Int8Array.from(bytes()); for (let k = 1; k < v; k++) a[k] += a[k - 1]; return a; };
    const ix = wide(i), pos = [track(12), track(12), track(12)], uv = [track(13), track(13)], oct = [signed(), signed()], bn = [bytes(), bytes()], wt = bytes();
    for (let k = 0, next = 0; k < i; k++) ix[k] = ix[k] ? next - ix[k] : next++;
    const P = new Float32Array(v * 3), N = new Float32Array(v * 3), U = new Float32Array(v * 2), si = new Uint8Array(v * 4), sw = new Float32Array(v * 4);
    for (let k = 0; k < v; k++) {
      for (let c = 0; c < 3; c++) P[k * 3 + c] = lo[c] + pos[c][k] / 4095 * (hi[c] - lo[c]);
      U[k * 2] = uv[0][k] / 8191; U[k * 2 + 1] = uv[1][k] / 8191;
      let x = oct[0][k] / 127, y = oct[1][k] / 127; const z = 1 - abs(x) - abs(y), t = max(-z, 0); x += x >= 0 ? -t : t; y += y >= 0 ? -t : t; const l = 1 / Math.hypot(x, y, z);
      N[k * 3] = x * l; N[k * 3 + 1] = y * l; N[k * 3 + 2] = z * l;
      si[k * 4] = bn[0][k]; si[k * 4 + 1] = bn[1][k]; sw[k * 4] = 1 - (sw[k * 4 + 1] = wt[k] / 255);
    }
    const g = geo[name] = new THREE.BufferGeometry(); g.userData.keep = true;
    for (const [n, a, size] of [['position', P, 3], ['normal', N, 3], ['uv', U, 2], ['skinIndex', si, 4], ['skinWeight', sw, 4]]) g.setAttribute(n, new THREE.BufferAttribute(a, size));
    g.setIndex(new THREE.BufferAttribute(ix, 1));
  }
  return geo;
}
