// ================= Bombers in sculpted 3D (WebGL · Three.js) =================
// The hero and the three rivals of Battle: explorers in bomb-shaped helmets, sculpted, rigged and baked in Blender
// (tools/bomber_kit.py → models/bomber*). This module builds them, lights the faces inside their visors and moves their
// bones; chars3d.js decides where they stand, which way they turn and when they blink out, burst or carry a shield.
import * as THREE from '../vendor/three.module.min.js';
import { cast, lifter } from './rig3d.js';

const { sin, cos, abs, max, min, PI } = Math, RAD = PI / 180;

// the style of a palette (PALS in index.html) → who it is · rim: the colour of the light that outlines them
const WHO = { classic: 'hero', punk: 'punk', ninja: 'ninja', king: 'king' };
const LOOK = { hero: { coat: 1, rim: '#ffd9b0' }, punk: { coat: 1, rim: '#d9b0ff' }, ninja: { coat: 0.7, rim: '#b8ffd8' }, king: { coat: 1, rim: '#ffe9b0' } };

// ---------- faces ----------
// A visor shows a glowing face, one canvas per expression, painted once. Units: 1 = the helmet's radius × 3.3, x to the
// right and y down from the middle of the opening; `half` is how high it reaches from there.
const MODES = ['normal', 'blink', 'worried', 'happy', 'dead'], W = 256, H = 128, OVER = 5;   // OVER: degrees the glass goes on under its frame
function drawFace(g, who, mode, col, half) {
  const eye = who === 'ninja' ? 0.098 : 0.094, ey = who === 'king' ? -0.030 : who === 'ninja' ? 0.004 : 0.006;
  const poly = pts => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
  const line = (pts, w) => { g.lineWidth = w; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
  g.lineCap = g.lineJoin = 'round'; g.fillStyle = g.strokeStyle = col;
  for (const s of [-1, 1]) {
    const x = s * eye, h = g.createRadialGradient(x, ey, 0, x, ey, 0.13);   // the light it throws on the glass
    h.addColorStop(0, col + '66'); h.addColorStop(1, col + '00'); g.fillStyle = h; g.fillRect(x - 0.13, ey - 0.13, 0.26, 0.26); g.fillStyle = col;
    if (mode === 'blink') line([[x - 0.040, ey + 0.012], [x + 0.040, ey + 0.012]], 0.022);
    else if (mode === 'dead') { line([[x - 0.036, ey - 0.036], [x + 0.036, ey + 0.036]], 0.026); line([[x + 0.036, ey - 0.036], [x - 0.036, ey + 0.036]], 0.026); }
    else if (mode === 'happy') { g.lineWidth = 0.030; g.beginPath(); g.arc(x, ey + 0.026, 0.044, PI * 1.08, PI * 1.92); g.stroke(); }
    else if (mode === 'worried') {
      g.beginPath(); g.ellipse(x, ey + 0.012, 0.044, min(0.056, half * 0.62), 0, 0, PI * 2); g.fill();
      if (half > 0.09) line([[x - s * 0.046, ey - 0.090], [x + s * 0.040, ey - 0.062]], 0.018);
    } else {
      if (who === 'hero') { g.beginPath(); g.roundRect(x - 0.045, ey - 0.056, 0.090, 0.128, 0.042); g.fill(); line([[x - s * 0.040, ey - 0.082], [x + s * 0.050, ey - 0.102]], 0.021); }
      else if (who === 'punk') poly([[x + s * 0.062, ey - 0.064], [x - s * 0.056, ey - 0.012], [x - s * 0.044, ey + 0.050], [x + s * 0.050, ey + 0.050]]);
      else if (who === 'ninja') poly([[x + s * 0.074, ey - 0.040], [x - s * 0.060, ey - 0.004], [x - s * 0.050, ey + 0.028], [x + s * 0.058, ey + 0.022]]);
      else { g.beginPath(); g.arc(x, ey - 0.006, 0.054, PI * 0.02, PI * 0.98); g.closePath(); g.fill(); line([[x - 0.058, ey - 0.024], [x + 0.058, ey - 0.024]], 0.018); }   // half-lidded: nothing impresses the king
      g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(x - 0.018, ey + (who === 'hero' ? -0.028 : 0.012), 0.011, who === 'hero' ? 0.014 : 0.009, 0, 0, PI * 2); g.fill();
    }
  }
  g.fillStyle = g.strokeStyle = col;
  if (who === 'king') {   // a waxed moustache of light
    const up = mode === 'happy' ? 0.016 : mode === 'worried' ? -0.014 : 0; g.lineWidth = 0.021;
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 0.008, 0.054); g.bezierCurveTo(s * 0.045, 0.050, s * 0.060, 0.094, s * 0.100, 0.072 - up); g.bezierCurveTo(s * 0.118, 0.062 - up, s * 0.112, 0.040 - up, s * 0.096, 0.046 - up); g.stroke(); }
  } else if (mode === 'happy' && half > 0.09) { g.lineWidth = 0.022; g.beginPath(); g.arc(0, 0.056, 0.040, PI * 0.12, PI * 0.88); g.stroke(); }
  else if (mode === 'worried' && half > 0.09) line([[-0.042, 0.088], [-0.014, 0.074], [0.014, 0.088], [0.042, 0.074]], 0.017);
}

// Load the models and their textures; resolves to { make(pal, env), warm(pal), textures() }. again: see cast() in rig3d.js.
export async function load(again) {
  const pack = await cast('bombers', 'bomber-kit.js', again), visors = {}, faces = {};

  function face(who, col, mode) {   // the glowing part only: the glass itself is the material
    const key = who + col + mode; if (faces[key]) return faces[key];
    const [A, B] = pack.info(who).visor, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    g.setTransform(W / (2 * (A + OVER) * RAD * 0.30), 0, 0, H / (2 * (B + OVER) * RAD * 0.29), W / 2, H / 2); drawFace(g, who, mode, col, B * RAD * 0.29);
    const t = faces[key] = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }
  function visor(who) {   // the glass: a patch of the helmet's inner ellipsoid, reaching under the frame
    if (visors[who]) return visors[who];
    const { visor: [A, B, mid], glass: [cx, cy, cz, rx, ry, rz], bones } = pack.info(who), head = bones.find(b => b[0] === 'head');
    const g = visors[who] = new THREE.PlaneGeometry(2, 2, 22, 12), p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const a = p.getX(i) * (A + OVER) * RAD, b = (mid + p.getY(i) * (B + OVER)) * RAD, x = sin(a) * cos(b), y = sin(b), z = cos(a) * cos(b), r = 1.017 / Math.hypot(x / rx, y / ry, z / rz);
      p.setXYZ(i, cx + x * r - head[2], cy + y * r - head[3], cz + z * r - head[4]);
      const nx = x / rx / rx, ny = y / ry / ry, nz = z / rz / rz, l = Math.hypot(nx, ny, nz); n.setXYZ(i, nx / l, ny / l, nz / l);
    }
    g.userData.keep = true; return g;
  }
  const flareMat = (() => {   // the light of the hero's fuse
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, '#fffbe0'); rg.addColorStop(0.18, '#ffd23f'); rg.addColorStop(0.45, 'rgba(255,120,20,0.45)'); rg.addColorStop(1, 'rgba(255,80,0,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 64, 64); const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
    return new THREE.SpriteMaterial({ map, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, depthWrite: false, toneMapped: false });   // adds light, whatever the canvas has behind
  })();

  function make(pal, env) {
    const who = WHO[pal.style] || 'hero', col = pal.eye, m = pack.rig(who, LOOK[who], env), b = m.b;
    const glass = new THREE.MeshPhysicalMaterial({ color: '#070c20', roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.03, envMap: env, envMapIntensity: 0.9, emissive: '#ffffff', emissiveMap: face(who, col, 'normal'), emissiveIntensity: 1.5 });
    b.head.add(new THREE.Mesh(visor(who), glass));
    if (b.fuse) { m.flare = new THREE.Sprite(flareMat); m.flare.position.set(0.105, 0.175, -0.03); b.fuse.add(m.flare); }
    if (b.s1) m.tail = lifter(b, ['s1', 's2']);
    Object.assign(m, { who, glass, mats: [m.mat, glass], mode: 'normal', ph: 0, run: 0, lag: 0, lagV: 0, gx: 0, gy: 0, next: 0, tx: 0, idle: Math.random() * 9 });
    m.pose = s => pose(m, s, col);
    m.dispose = () => m.mesh.skeleton.dispose();
    return m;
  }

  // s: { t, dt, moving, walk (tiles walked), speed (tiles/s), crouch (0..1, setting a bomb down), dance, dead, scared }
  function pose(m, s, col) {
    const b = m.b, { t, dt } = s, T = t + m.idle, f = min(1, dt * 9);
    m.run += ((s.moving ? 1 : 0) - m.run) * f; if (s.moving) m.ph = s.walk * PI;
    m.lagV += ((-min(6, s.speed) * 0.07 - m.lag) * 170 - m.lagV * 9) * dt; m.lag = max(-0.5, min(0.5, m.lag + m.lagV * dt));   // what hangs loose trails behind, on a spring
    const r = m.run, sw = sin(m.ph) * r, cw = cos(m.ph), c = s.crouch, d = s.dance ? 1 : 0, k = s.dead ? 1 : 0, air = d * abs(sin(T * 7)), rest = (1 - r) * (1 - d);
    const spin = (j, x, y, z) => j.rotation.set(x, y, z);

    // body: bounces along, leans into the run, breathes when it stands; crouches to set a bomb down
    const q = 1 + 0.014 * sin(T * 2.6) * rest - c * 0.10 + air * 0.05 - r * 0.03 * cos(m.ph * 2);
    b.body.position.copy(b.body.userData.at); b.body.position.y += abs(cw) * 0.045 * r + air * 0.24 - c * 0.07;
    b.body.scale.set(1 / Math.sqrt(q), q, 1 / Math.sqrt(q)); spin(b.body, 0.15 * r + c * 0.22, sw * 0.12 + d * sin(T * 3.5) * 0.35, sw * 0.05 + d * sin(T * 7) * 0.06);
    // legs swing, the one coming forward lifts; the boot rolls
    for (const [n, g] of [['L', 1], ['R', -1]]) {
      const leg = b['leg' + n], a = g * sw * 0.85, up = max(0, -g * cw) * r;
      leg.position.copy(leg.userData.at); leg.position.y += c * 0.07 + up * 0.045 + air * 0.03;
      spin(leg, a - c * 0.15 + (air * 0.30 + k * 0.55) * g, 0, g * (0.02 * r + 0.16 * air + 0.20 * k)); spin(b['foot' + n], -a * 0.45 + up * 0.35 + air * 0.4, 0, 0);
      const arm = b['arm' + n], wave = sin(T * 7 + g) * 0.25;
      spin(arm, -g * sw * 0.95 + rest * 0.05 * sin(T * 2.6 + 0.6) - c * 1.15 - (d + k) * (2.55 + wave), g * c * 0.15, g * (0.02 + 0.10 * r + 0.42 * (d + k) - 0.10 * c));
      spin(b['fore' + n], -0.10 - 0.95 * r - 0.35 * c - 0.30 * d, 0, 0);
    }
    // head: looks around when idle, down at the bomb it sets
    if (t > m.next) { m.next = t + 0.9 + Math.random() * 2.6; m.tx = Math.random() < 0.45 ? 0 : Math.random() * 2 - 1; }
    const gx = rest && !s.scared ? m.tx : 0; m.gx += (gx - m.gx) * min(1, dt * 7);
    b.head.position.copy(b.head.userData.at); b.head.position.y += -abs(sin(m.ph)) * 0.012 * r; spin(b.head, -0.10 * r + c * 0.22 - air * 0.12, m.gx * 0.32 - sw * 0.10, -sw * 0.05 + d * sin(T * 7 + 0.5) * 0.10 + rest * 0.02 * sin(T * 1.3));
    if (b.pack) spin(b.pack, m.lag * 0.25 - 0.05 * r * cos(m.ph * 2), 0, -sw * 0.05);
    // what hangs loose: fuse, crest, crown, scarf, ribbons, cape
    if (b.fuse) { spin(b.fuse, m.lag * 0.8 + sin(T * 2.9) * 0.04, 0, sin(T * 3.7) * 0.05 - sw * 0.10); m.flare.scale.setScalar(s.dead ? 0.0001 : 0.27 + 0.10 * sin(t * 37 + m.idle) * sin(t * 23)); }
    if (m.who === 'punk') { spin(b.crest, m.lag * 0.35 + sin(m.ph * 2) * 0.05 * r, 0, -sw * 0.06); m.u.uGlow.value = 1 + 0.35 * sin(T * 9) * sin(T * 5.3); }
    if (m.who === 'king') {
      b.crest.position.copy(b.crest.userData.at); b.crest.position.y += max(0, sin(m.ph * 2 - 0.9)) * 0.030 * r + air * 0.05; spin(b.crest, m.lag * 0.12, 0, sin(m.ph - 0.6) * 0.07 * r);
      const w = sin(T * 10) * 0.07 * r + sin(T * 1.9) * 0.02; spin(b.c1, 0.42 * r + w + air * 0.5, 0, -sw * 0.10); spin(b.c2, 0.30 * r + sin(T * 10 - 1.1) * 0.13 * r + sin(T * 1.9 - 0.8) * 0.03 + air * 0.4, 0, -sw * 0.08);
    }
    if (m.tail) {
      const hang = m.who === 'hero' ? -0.95 : -0.55, k = max(r, air);
      m.tail.c.forEach((j, i) => { j.quaternion.setFromAxisAngle(m.tail.ax, (hang * (i ? 0.35 : 1)) * (1 - k) + k * (0.18 * (1 - i) + sin(T * 15 - i * 1.3) * (0.12 + 0.12 * i)) + (1 - k) * sin(T * 1.7 - i) * 0.05); });
    }
    // face
    m.blink = (m.blink ?? 2) - dt; if (m.blink < -0.12) m.blink = 1.6 + Math.random() * 3.4;
    const mode = s.dead ? 'dead' : d ? 'happy' : s.scared ? 'worried' : m.blink < 0 ? 'blink' : 'normal';
    if (mode !== m.mode) { m.mode = mode; m.glass.emissiveMap = face(m.who, col, mode); }
    m.glass.emissiveMap.offset.set(-m.gx * 0.045, (c - 0.3 * air) * 0.09);   // the eyes slide inside the glass towards what they look at
    m.glass.emissiveIntensity = s.dead ? 0.7 : 1.5;
  }

  return { make, warm: pal => { for (const mode of MODES) face(WHO[pal.style] || 'hero', pal.eye, mode); }, textures: () => [...pack.textures, ...Object.values(faces)] };
}
