// ================= Sculpted worlds: the shared workshop (Three.js) =================
// What forest3d.js, desert3d.js and snow3d.js have in common: loading the models baked in Blender (tools/*_kit.py →
// models/*) and building the rest of a scene out of vertex-coloured meshes: leaves, blades, flowers, flagstones, water.
import * as THREE from '../vendor/three.module.min.js';

const TAU = Math.PI * 2, { abs } = Math;

// The textures of a kit: { id: [colour, normal, finish?] } → { id: the maps of its material }. The finish keeps glow, roughness
// and metal in its three channels: three.js reads the last two by itself, finished() below adds the glow and the reflections.
export async function sheets(files) {
  const loader = new THREE.TextureLoader(), sheet = {};
  await Promise.all(Object.entries(files).map(async ([id, names]) => {
    const [map, normalMap, finish] = await Promise.all(names.map(f => loader.loadAsync(new URL('../models/' + f, import.meta.url).href)));
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = normalMap.anisotropy = 8;
    sheet[id] = Object.assign({ map, normalMap }, finish && { roughnessMap: finish, metalnessMap: finish, roughness: 1, metalness: 1 });
  }));
  return sheet;
}

// The meshes travel as differences between neighbours, which compress far better (tools/clay.py, squeeze). Those of
// creatures (OBJS[…].bones) also carry two bones per vertex and the weight of the second.
export function unpack({ OBJS, DATA }) {
  const bin = atob(DATA), buf = new Uint8Array(bin.length), geo = {};
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  for (const name in OBJS) {
    const { v, i, at, lo, hi, bones } = OBJS[name]; let p = at;
    const wide = n => { const a = new Uint16Array(n); for (let k = 0; k < n; k++) a[k] = buf[p + k] | buf[p + n + k] << 8; p += 2 * n; return a; };
    const track = bits => { const a = wide(v), top = (1 << bits) - 1; for (let k = 0, x = 0; k < v; k++) a[k] = x = x + (a[k] >> 1 ^ -(a[k] & 1)) & top; return a; };
    const bytes = () => buf.subarray(p, p += v), signed = () => { const a = Int8Array.from(bytes()); for (let k = 1; k < v; k++) a[k] += a[k - 1]; return a; };
    const ix = wide(i), pos = [track(12), track(12), track(12)], uv = [track(13), track(13)], oct = [signed(), signed()];
    for (let k = 0, next = 0; k < i; k++) ix[k] = ix[k] ? next - ix[k] : next++;
    const P = new Float32Array(v * 3), N = new Float32Array(v * 3), U = new Float32Array(v * 2), attrs = [['position', P, 3], ['normal', N, 3], ['uv', U, 2]];
    for (let k = 0; k < v; k++) {
      for (let c = 0; c < 3; c++) P[k * 3 + c] = lo[c] + pos[c][k] / 4095 * (hi[c] - lo[c]);
      U[k * 2] = uv[0][k] / 8191; U[k * 2 + 1] = uv[1][k] / 8191;
      let x = oct[0][k] / 127, y = oct[1][k] / 127; const z = 1 - abs(x) - abs(y), t = Math.max(-z, 0); x += x >= 0 ? -t : t; y += y >= 0 ? -t : t; const l = 1 / Math.hypot(x, y, z);
      N[k * 3] = x * l; N[k * 3 + 1] = y * l; N[k * 3 + 2] = z * l;
    }
    if (bones) {
      const bn = [bytes(), bytes()], wt = bytes(), si = new Uint8Array(v * 4), sw = new Float32Array(v * 4); attrs.push(['skinIndex', si, 4], ['skinWeight', sw, 4]);
      for (let k = 0; k < v; k++) { si[k * 4] = bn[0][k]; si[k * 4 + 1] = bn[1][k]; sw[k * 4] = 1 - (sw[k * 4 + 1] = wt[k] / 255); }
    }
    const g = geo[name] = new THREE.BufferGeometry();
    for (const [n, a, size] of attrs) g.setAttribute(n, new THREE.BufferAttribute(a, size));
    g.setIndex(new THREE.BufferAttribute(ix, 1));
  }
  return geo;
}

// T: what board3d.js lends (its random numbers, colours, texture painters and instancing).
export function workshop(T) {
  const { lin, mixC } = T;
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const X = V(), SIDE = V(), NL = V(), NR = V(), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = V(), C = new THREE.Color();
  const clamp = t => Math.max(0, Math.min(1, t)), smooth = (a, b, t) => { t = clamp((t - a) / (b - a)); return t * t * (3 - 2 * t); };
  const ramp = (cs, t) => { t = clamp(t) * (cs.length - 1); const i = Math.min(cs.length - 2, t | 0); return mixC(cs[i], cs[i + 1], t - i); };
  const pal = (...hex) => hex.map(lin);

  // ---------- mesh building ----------
  // Collects vertices (position, normal, colour, uv) and triangles into one geometry.
  function mesher() {
    const p = [], n = [], c = [], u = [], ix = [];
    return {
      v(a, m, col, k = 1) { p.push(a.x, a.y, a.z); n.push(m.x, m.y, m.z); c.push(col.r * k, col.g * k, col.b * k); u.push(a.x * 0.5, a.z * 0.5); return p.length / 3 - 1; },
      t(...i) { ix.push(...i); },
      add(g, color, m4) {   // append a ready-made geometry; color: a Color or (x, y, z, nx, ny, nz) => Color
        g = g.clone(); if (m4) g.applyMatrix4(m4);
        const P = g.attributes.position, N = g.attributes.normal, o = p.length / 3;
        for (let i = 0; i < P.count; i++) this.v(X.fromBufferAttribute(P, i), NL.fromBufferAttribute(N, i), typeof color === 'function' ? color(P.getX(i), P.getY(i), P.getZ(i), N.getX(i), N.getY(i), N.getZ(i)) : color);
        if (g.index) for (const i of g.index.array) ix.push(o + i); else for (let i = 0; i < P.count; i++) ix.push(o + i);
        g.dispose();
      },
      done() {
        const g = new THREE.BufferGeometry();
        for (const [k, a, s] of [['position', p, 3], ['normal', n, 3], ['color', c, 3], ['uv', u, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
        g.setIndex(ix); return g;
      },
    };
  }
  // One leaf: two triangles folded along the midrib, shaded with the normal of the crown it belongs to.
  function leaf(m, at, fwd, up, L, W, light, base, tip, fold = 0.25) {
    SIDE.crossVectors(fwd, up).normalize();
    const mid = mixC(base, tip, 0.55);
    NL.copy(light).addScaledVector(SIDE, -0.4).normalize(); NR.copy(light).addScaledVector(SIDE, 0.4).normalize();
    const a = m.v(X.copy(at).addScaledVector(fwd, -L / 2), light, base), b = m.v(X.copy(at).addScaledVector(fwd, L / 2), light, tip);
    const l = m.v(X.copy(at).addScaledVector(SIDE, -W / 2).addScaledVector(up, W * fold), NL, mid), r = m.v(X.copy(at).addScaledVector(SIDE, W / 2).addScaledVector(up, W * fold), NR, mid);
    m.t(a, r, b, a, b, l);
  }
  // Blades that rise and curl over: [height, reach] ranges; dir fixes the way they lean (a mown lawn) or null for a tuft.
  function blades(m, r, n, place, h0, hv, reach, w0, colors, dir) {
    const up = V(), b = V();
    for (let i = 0; i < n; i++) {
      const [bx, bz] = place(i), a = dir === null ? Math.atan2(bz, bx) + (r() - 0.5) * 0.9 : dir + (r() - 0.5) * 1.5, h = h0 + r() * hv, ln = reach * (0.5 + r()), dx = Math.cos(a), dz = Math.sin(a), tw = a + Math.PI / 2 + (r() - 0.5) * 1.2, w = w0 * (0.7 + r() * 0.6);
      const px = Math.cos(tw) * w, pz = Math.sin(tw) * w, t = r();
      up.set(dx * 0.35, 1, dz * 0.35).normalize();
      const lo = ramp(colors, t * 0.18), mid = ramp(colors, 0.34 + t * 0.2), hi = ramp(colors, 0.66 + t * 0.34);
      const q = [m.v(b.set(bx - px, 0, bz - pz), up, lo), m.v(b.set(bx + px, 0, bz + pz), up, lo), m.v(b.set(bx + dx * ln * 0.3 - px * 0.8, h * 0.6, bz + dz * ln * 0.3 - pz * 0.8), up, mid), m.v(b.set(bx + dx * ln * 0.3 + px * 0.8, h * 0.6, bz + dz * ln * 0.3 + pz * 0.8), up, mid), m.v(b.set(bx + dx * ln, h, bz + dz * ln), up, hi)];
      m.t(q[0], q[1], q[3], q[0], q[3], q[2], q[2], q[3], q[4]);
    }
  }
  // A flower on its stem; the petals are white so each instance can be tinted.
  function flower(petals, R, W, h, cup) {
    const m = mesher(), white = lin('#ffffff'), shade = lin('#d9d4e6'), heart = pal('#e89a1c', '#ffd84a'), green = pal('#3f7f2a', '#6fae3c'), f = V(), up = V(), at = V(), y = V(0, 1, 0);
    leaf(m, at.set(0, h / 2, 0), y, V(0, 0, 1), h, 0.02, V(0, 1, 0.3).normalize(), green[0], green[1]);
    leaf(m, at.set(0.03, h * 0.32, 0), f.set(0.8, 0.6, 0), up.set(-0.6, 0.8, 0), 0.08, 0.03, y, green[0], green[1]);
    for (let i = 0; i < petals; i++) {
      const a = i / petals * TAU; f.set(Math.cos(a), cup, Math.sin(a)).normalize(); up.set(-Math.cos(a) * cup, 1, -Math.sin(a) * cup).normalize();
      leaf(m, at.set(0, h, 0).addScaledVector(f, R * 0.6), f, up, R, W, y, shade, white, 0.12);
    }
    m.add(new THREE.SphereGeometry(R * 0.32, 7, 4), (px, py) => mixC(heart[0], heart[1], (py - h) * 60), T.mat4(0, h + 0.004, 0, 1, 0.6, 1));
    return m.done();
  }
  // A straight pole, rope or peg from a to b.
  function rod(m, a, b, rad, col, sides = 6) {
    const d = b.clone().sub(a), L = d.length();
    m.add(new THREE.CylinderGeometry(rad, rad, L, sides), col, new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), V(1, 1, 1)));
  }
  // A leaf floating on the water, with its notch.
  function lilyPad() {
    const m = mesher(), g = pal('#2f7a35', '#6fb648'), up = V(0, 1, 0), c = m.v(X.set(0, 0.006, 0), up, g[1]), ring = [];
    for (let i = 0; i <= 15; i++) { const a = 0.25 + i / 15 * (TAU - 0.5); ring.push(m.v(V(Math.cos(a) * 0.15, 0, Math.sin(a) * 0.15), up, mixC(g[0], g[1], 0.3 + 0.4 * (i % 2)))); }
    for (let i = 0; i < 15; i++) m.t(c, ring[i + 1], ring[i]);
    return m.done();
  }
  // What water mirrors: a small sky that fades from the horizon up, over a ragged line of land. Colours as [r, g, b].
  function mirror(land, horizon, zenith) {
    const env = new THREE.Scene(), sky = new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { a: { value: V(...land) }, b: { value: V(...horizon) }, c: { value: V(...zenith) } },
      vertexShader: 'varying vec3 p; void main() { p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 a; uniform vec3 b; uniform vec3 c; varying vec3 p; void main() { vec3 sky = mix(b, c, smoothstep(0.1, 0.9, p.y)); float t = smoothstep(0.0, 0.42, p.y + 0.12 * sin(p.x * 9.0) + 0.09 * sin(p.z * 13.0)); gl_FragColor = vec4(mix(a, sky, t), 1.0); }' }));
    env.add(sky);
    const pm = new THREE.PMREMGenerator(T.renderer()), map = pm.fromScene(env, 0, 0.1, 50).texture; pm.dispose(); sky.geometry.dispose(); sky.material.dispose(); return map;
  }
  // ---------- flagstones: Voronoi cells shrunk, rounded and bevelled into slabs ----------
  function cut(poly, nx, nz, d) {   // keep the part of the polygon where n·p < d
    const o = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], da = a[0] * nx + a[1] * nz - d, db = b[0] * nx + b[1] * nz - d;
      if (da < 0) o.push(a);
      if (da < 0 !== db < 0) { const t = da / (da - db); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    return o;
  }
  // pts: [x, z, extra cuts [[nx, nz, d]…], own height]; every stone: a top, a worn rim and its sides
  function flagstones(m, pts, reach, gap, top, r, tones) {
    for (const p of pts) {
      let poly = [[p[0] - reach, p[1] - reach], [p[0] + reach, p[1] - reach], [p[0] + reach, p[1] + reach], [p[0] - reach, p[1] + reach]];
      for (const [nx, nz, d] of p[2] || []) poly = cut(poly, nx, nz, d - gap / 2);
      for (const o of pts) {
        const dx = o[0] - p[0], dz = o[1] - p[1], l = Math.hypot(dx, dz); if (o === p || l > reach * 2.4 || l < 1e-4) continue;
        poly = cut(poly, dx / l, dz / l, ((p[0] + o[0]) / 2 * dx + (p[1] + o[1]) / 2 * dz) / l - gap / 2);
      }
      slab(m, poly, (p[3] === undefined ? top : p[3]) + (r() - 0.5) * 0.02, ramp(tones, r()), r);
    }
  }
  function slab(m, poly, y, col, r, round = 2) {
    if (poly.length < 3) return;
    for (let k = 0; k < round; k++) poly = poly.flatMap((a, i) => { const b = poly[(i + 1) % poly.length], q = k ? 0.25 : 0.16; return [[a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q], [a[0] + (b[0] - a[0]) * (1 - q), a[1] + (b[1] - a[1]) * (1 - q)]]; });
    let cx = 0, cz = 0; for (const q of poly) { cx += q[0] / poly.length; cz += q[1] / poly.length; }
    const n = poly.length, up = V(0, 1, 0), nn = V(), pt = V(), rim = [], edge = [], foot = [], tilt = [(r() - 0.5) * 0.06, (r() - 0.5) * 0.06], h = (x, z) => y + (x - cx) * tilt[0] + (z - cz) * tilt[1];
    const c = m.v(pt.set(cx, h(cx, cz) + 0.004, cz), up, col, 1.06);
    for (const [x, z] of poly) {
      const l = Math.hypot(x - cx, z - cz) || 1, ox = (x - cx) / l, oz = (z - cz) / l, b = Math.min(0.03, l * 0.3), ix = x - ox * b, iz = z - oz * b;
      rim.push(m.v(pt.set(ix, h(ix, iz), iz), nn.set(ox * 0.25, 1, oz * 0.25).normalize(), col, 1));
      edge.push(m.v(pt.set(x, h(x, z) - 0.022, z), nn.set(ox * 0.9, 0.6, oz * 0.9).normalize(), col, 0.92));
      foot.push(m.v(pt.set(x, y - 0.1, z), nn.set(ox, 0, oz), col, 0.45));
    }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; m.t(c, rim[j], rim[i], rim[i], rim[j], edge[j], rim[i], edge[j], edge[i], edge[i], edge[j], foot[j], edge[i], foot[j], foot[i]); }
  }

  // ---------- water ----------
  // A sheet of water in rings: `edge(angle)` gives its rim, `tone(t)` its colour from the middle (0) to the rim (1),
  // `soft` how much of it thins out toward the shore.
  function sheetOf(cx, cz, y, edge, tone, soft = 0, rings = 8, n = 56) {
    const p = [], c = [], uv = [], ix = [];
    for (let i = 0; i <= rings; i++) for (let j = 0; j < n; j++) { const a = j / n * TAU, [ex, ez] = edge(a), t = i / rings, x = cx + ex * t, z = cz + ez * t, q = tone(t); p.push(x, y, z); c.push(q.r, q.g, q.b, soft ? 1 - smooth(1 - soft, 1, t) : 1); uv.push(x / 3, z / 3); if (i < rings) { const o = i * n + j, e = i * n + (j + 1) % n; ix.push(o, e, o + n, e, e + n, o + n); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
  }
  const flip = g => { const a = g.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 1]; a[i + 1] = t; } g.computeVertexNormals(); };
  // What the fx layer sets in motion on the water: [across, along, strength] per vertex, fading at the rim.
  function ripples(sheets) {
    const p = [], f = [], ix = [], n = 40, rings = 6;
    for (const [cx, cz, y, edge, k] of sheets) { const o0 = p.length / 3; for (let i = 0; i <= rings; i++) for (let j = 0; j < n; j++) { const a = j / n * TAU, [ex, ez] = edge(a), t = i / rings, x = cx + ex * t, z = cz + ez * t; p.push(x, y, z); f.push(x * 1.7, z * 2.6, k * (1 - smooth(0.6, 1, t))); if (i < rings) { const o = o0 + i * n + j, e = o0 + i * n + (j + 1) % n; ix.push(o, e, o + n, e, e + n, o + n); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('flow', new THREE.Float32BufferAttribute(f, 3)); g.setIndex(ix); g.userData.drift = 0.14; return g;
  }

  // ---------- materials ----------
  // Foliage is shaded with its crown's normals from both sides: undo three's back-face flip.
  const steady = mat => { mat.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')); }; mat.customProgramCacheKey = () => 'steady'; return mat; };
  const std = o => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.9, metalness: 0 }, o));
  // A baked finish: what glows gives light of its own; metal and glass mirror a small sky ([land, horizon, zenith] as [r, g, b]).
  // It is worked out in the shader, so the same material serves both layers of the game.
  const v3 = c => `vec3(${c.map(q => q.toFixed(3))})`;
  const finished = (mat, glow, [land, horizon, zenith]) => {
    mat.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec3 eye = normalize(vViewPosition); float h = dot(reflect(-eye, normal), normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)), gloss = 1.0 - roughnessFactor;
        vec3 sky = mix(${v3(land)}, mix(${v3(horizon)}, ${v3(zenith)}, smoothstep(0.1, 0.85, h)), smoothstep(-0.3, 0.12, h)), f0 = mix(vec3(0.04), diffuseColor.rgb, metalnessFactor);
        totalEmissiveRadiance += sky * (f0 + (1.0 - f0) * 0.6 * pow(1.0 - clamp(dot(eye, normal), 0.0, 1.0), 4.0)) * gloss * gloss + diffuseColor.rgb * texelRoughness.r * ${glow.toFixed(2)}; }`); };
    mat.customProgramCacheKey = () => 'finished' + glow + land + horizon + zenith; return mat;
  };
  // A box with its edges rounded off by b.
  function dressed(w, h, d, b) {
    const g = new THREE.BoxGeometry(w, h, d, 3, 3, 3), p = g.attributes.position, n = g.attributes.normal, q = V(), e = V(), hold = (v, s) => Math.max(b - s / 2, Math.min(s / 2 - b, v));
    for (let i = 0; i < p.count; i++) {
      q.fromBufferAttribute(p, i); const snap = (v, s) => abs(v) > s * 0.49 ? v : Math.sign(v) * (s / 2 - b); q.set(snap(q.x, w), snap(q.y, h), snap(q.z, d));
      e.set(hold(q.x, w), hold(q.y, h), hold(q.z, d)); q.sub(e); if (q.lengthSq() < 1e-9) q.fromBufferAttribute(n, i); q.normalize(); n.setXYZ(i, q.x, q.y, q.z); q.multiplyScalar(b).add(e); p.setXYZ(i, q.x, q.y, q.z);
    }
    return g;
  }
  const centred = (g, h) => g.clone().translate(0, -h / 2, 0);   // the game places posts and blocks by their centre
  return { V, X, SIDE, NL, NR, M4, Q, S, C, clamp, smooth, ramp, pal, mesher, leaf, blades, flower, rod, lilyPad, mirror, cut, flagstones, slab, steady, std, finished, dressed, centred, sheetOf, flip, ripples };
}
