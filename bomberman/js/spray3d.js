// ================= Everything small that flies (WebGL · Three.js) =================
// Fire, embers, sparks, glitter, smoke, dust, snow and ash: thousands of specks moved by the graphics card. Each is written
// down once, when it is born (where, how fast, for how long, what it is); from those few numbers the vertex shader works out
// where it is at any moment, so a frame only sends the newborn. The fast ones are stretched along their path, the way a camera
// blurs them. Some live for ever: they start over every time they end (a camp fire, a chimney, falling snow) and cost nothing.
import * as THREE from '../vendor/three.module.min.js';
import { FullScreenQuad } from '../vendor/postprocessing/Pass.js';
import { QUAD_VS, TILED } from './air3d.js';

export const FIRE = 0, EMBER = 1, SPARK = 2, GLINT = 3, FLASH = 4, TONGUE = 5, SMOKE = 6, FLAKE = 7;
const N = 16, SHUTTER = 0.03;   // numbers per speck; how long the shutter of our camera stays open (s)

const VERTEX = `
  attribute vec4 a, b, c, d;   // a: where and when it is born · b: its speed, how long it lives (below 0: over and over) · c: colour, strength · d: size at first and at last, kind, chance
  uniform float time; uniform vec2 wind; uniform vec4 area; uniform vec3 sun;
  varying vec2 p; varying vec4 ink; varying vec4 how; varying vec3 light;   // how: kind, age 0…1, chance, half the length of its streak
  vec3 dice(float n) { return fract(sin(n * vec3(127.1, 311.7, 74.7) + 1.7) * 43758.5453); }
  vec3 path(vec3 o, float t, float k, float r) {   // where it is t seconds after its birth
    vec3 v = b.xyz;
    if (k == 2.0 || k == 3.0) {   // thrown: it falls, bounces once and rolls to a stop
      float e = (1.0 - exp(-1.4 * t)) / 1.4, G = k == 2.0 ? 9.5 : 6.0, h = max(0.0, o.y - d.x), u = (v.y + sqrt(v.y * v.y + 2.0 * G * h)) / G, s = t - u; o.xz += v.xz * e;
      if (s < 0.0) o.y += v.y * t - 0.5 * G * t * t; else o.y = d.x + max(0.0, 0.4 * (G * u - v.y) * s - 0.5 * G * s * s);
    } else if (k == 7.0) { o += v * t; o.xz += vec2(sin(t * 1.7 + r * 40.0) - sin(r * 40.0), cos(t * 1.3 + r * 71.0) - cos(r * 71.0)) * 0.28; }   // it drifts
    else if (k != 4.0 && k != 5.0) {   // slowed by the air and lifted by its heat
      float g = k == 0.0 ? 3.4 : k == 1.0 ? 2.0 : 1.5, e = (1.0 - exp(-g * t)) / g; o += v * e; o.y += (k == 0.0 ? 1.1 : k == 1.0 ? 1.2 : 0.42) * (t - e);
      o.xz += vec2(sin(t * 6.0 + r * 50.0) - sin(r * 50.0), cos(t * 5.0 + r * 83.0) - cos(r * 83.0)) * (k == 1.0 ? 0.13 : 0.05) * min(1.0, t * 2.0);
      if (k == 6.0) o.xz += wind * t * t / (1.5 + t);
    }
    return o;
  }
  void main() {
    float k = d.z, r = d.w, L = abs(b.w), t = time - a.w, turn = 0.0; bool ever = b.w < 0.0; vec3 o = a.xyz;
    if (ever) { turn = floor(t / L); t -= turn * L; r = fract(r + turn * 0.618034); vec3 j = dice(r + 0.37) - 0.5; if (k == 7.0) o.xz = area.xy + (j.xz + 0.5) * area.zw; else if (k != 5.0) o.xz += j.xz * d.x * (k == 0.0 ? 1.5 : 0.8); }
    float q = t / L; if (t < 0.0 || q >= 1.0 || L == 0.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
    float s = k == 0.0 ? mix(d.x, d.y, 1.0 - (1.0 - q) * (1.0 - q)) * smoothstep(-0.1, 0.12, q) : k == 1.0 || k == 2.0 ? d.x * (1.0 - 0.45 * q) : k == 3.0 ? d.x * (1.0 - 0.5 * q) : k == 4.0 ? mix(d.x, d.y, sqrt(q)) : k == 6.0 ? mix(d.x, d.y, 1.0 - (1.0 - q) * (1.0 - q)) : d.x;
    vec3 P = path(o, t, k, r); vec4 m = viewMatrix * vec4(P, 1.0); vec2 e = position.xy; ink = c; how = vec4(k, q, r, 0.0); light = sun;
    if (k >= 1.0 && k <= 3.0) {   // stretched from where it was when the shutter opened to where it is now
      vec4 m0 = viewMatrix * vec4(path(o, max(0.0, t - ${SHUTTER.toFixed(3)}), k, r), 1.0); vec2 w = m.xy - m0.xy; float l = length(w), z = s * 3.0; w = l > 1e-5 ? w / l : vec2(1.0, 0.0); m.xyz = mix(m.xyz, m0.xyz, 0.5);
      how.w = 0.5 * l / z; p = vec2(e.x * (how.w + 1.0), e.y); m.xy += (w * p.x + vec2(-w.y, w.x) * p.y) * z;
    } else if (k == 5.0) {   // a tongue of flame: a tall card standing on its foot
      p = e; m.xy += vec2(e.x, (e.y + 0.86) * 1.75) * s; m.z += s; how.y = 0.0;
    } else {
      float g = k == 7.0 ? 0.0 : r * 6.2832 + (r - 0.5) * t * (k == 0.0 ? 5.0 : 1.4), n = sin(g), f = cos(g); p = e; m.xy += vec2(e.x * f - e.y * n, e.x * n + e.y * f) * s; m.z += s * 0.7; light.xy = vec2(sun.x * f + sun.y * n, sun.y * f - sun.x * n);
    }
    gl_Position = projectionMatrix * m;
  }`;
// What glows: colours as they reach the screen; the second number of each is how much it hides what's behind.
const HOT = `
  uniform sampler2D noise; uniform float time; varying vec2 p; varying vec4 ink; varying vec4 how; varying vec3 light;
  vec3 burn(float t) {   // dull red, orange, yellow, nearly white
    vec3 c = mix(vec3(0.16, 0.012, 0.0), vec3(0.80, 0.11, 0.01), smoothstep(0.0, 0.28, t)); c = mix(c, vec3(1.0, 0.36, 0.03), smoothstep(0.22, 0.52, t)); c = mix(c, vec3(1.0, 0.70, 0.16), smoothstep(0.48, 0.78, t)); return mix(c, vec3(1.0, 0.95, 0.74), smoothstep(0.76, 1.0, t));
  }
  void main() {
    float k = how.x, q = how.y, r2 = dot(p, p);
    if (k < 0.5) {   // a lick of flame: a ball of billows the fire eats away as it cools
      if (r2 > 1.0) discard; vec2 u = p * 0.17 + how.z * vec2(7.31, 3.17);
      float n = texture2D(noise, u - vec2(0.0, q * 0.10)).r * 0.6 + texture2D(noise, u * 2.6 + vec2(q * 0.12, -q * 0.2)).g * 0.4, d = clamp((1.0 - r2) * 1.35 + (n - 0.62) * 2.1 - q * q * 1.25, 0.0, 1.0);
      float f = smoothstep(0.0, 0.3, d) * ink.a; gl_FragColor = vec4(burn(clamp(d * 0.95 + n * 0.3 - 0.12 - q * 0.5, 0.0, 1.0)) * ink.rgb * f, f * mix(0.78, 0.35, q)); return;
    }
    if (k > 4.5) {   // a tongue of a steady fire: it rises, sways and tears at the tip
      float y = p.y * 0.5 + 0.5, a = texture2D(noise, vec2(p.x * 0.13 + how.z * 3.7, y * 0.24 - time * 0.42 + how.z)).r, b = texture2D(noise, vec2(p.x * 0.34 - how.z * 5.1, y * 0.5 - time * 0.95)).g, x = p.x + (a - 0.62) * y * 2.6;
      float w = 0.66 * sqrt(min(1.0, y * 7.0)) * pow(1.0 - y, 0.62), d = clamp((1.0 - abs(x) / max(w, 0.02)) * 1.15 + (b - 0.60) * 2.4 * y + 0.08, 0.0, 1.0), f = smoothstep(0.0, 0.34, d) * smoothstep(1.0, 0.86, y) * ink.a;
      gl_FragColor = vec4(burn(clamp(0.10 + d * 0.86 - y * 0.34 + (b - 0.6) * 0.5, 0.0, 1.0)) * ink.rgb * f, f * 0.72); return;
    }
    if (k > 3.5) { float f = max(0.0, 1.0 - sqrt(r2)); f *= f * ink.a * (1.0 - q) * (1.0 - q); gl_FragColor = vec4(ink.rgb * f, 0.0); return; }
    vec2 e = vec2(max(abs(p.x) - how.w, 0.0), p.y); float r = length(e), tail = mix(0.15, 1.0, smoothstep(-1.0, 1.0, p.x / (how.w + 1.0))), body = smoothstep(0.42, 0.2, r), halo = max(0.0, 1.0 - r); halo *= halo * halo * 0.55;
    if (k > 2.5) {   // glitter: a little star in its own colour
      float blink = 0.6 + 0.4 * sin(how.z * 60.0 + time * 26.0), f = ink.a * min(1.0, (1.0 - q) * 1.8) * tail * blink, star = max(0.0, 1.0 - abs(p.x) * 1.1) * smoothstep(0.11, 0.0, abs(p.y)) + max(0.0, 1.0 - abs(p.y) * 1.1) * smoothstep(0.11, 0.0, abs(e.x));
      gl_FragColor = vec4(mix(ink.rgb, vec3(1.0), body * 0.75) * (body + halo + star * 0.8) * f, body * f * 0.6); return;
    }
    float f = ink.a * tail * (k < 1.5 ? (1.0 - q) * (0.65 + 0.35 * sin(how.z * 60.0 + time * 25.0)) : min(1.0, (1.0 - q) * 2.0)); vec3 col = burn(1.0 - q * 0.75) * ink.rgb;
    gl_FragColor = vec4((mix(col, vec3(1.0, 0.95, 0.8), body * (1.0 - q) * 0.7) * body + col * halo) * f, body * f * 0.55);
  }`;
const SOFT = `
  uniform sampler2D noise; uniform vec3 shade; varying vec2 p; varying vec4 ink; varying vec4 how; varying vec3 light;
  void main() {
    float q = how.y, r2 = dot(p, p), more = (fract(ink.a) - 0.02) / 0.46; if (r2 > 1.0) discard;
    if (how.x > 6.5) { float f = smoothstep(1.0, 0.25, sqrt(r2)) * min(1.0, min(q, 1.0 - q) * 9.0), add = more; f *= floor(ink.a) * 0.01; gl_FragColor = vec4(ink.rgb * f, f * (1.0 - add)); return; }   // a flake (more: how much it glows)
    vec2 u = p * 0.16 + how.z * vec2(5.71, 9.13); vec4 x = texture2D(noise, u - vec2(0.0, q * 0.05)), y = texture2D(noise, u * 2.7 + vec2(0.0, q * 0.12)); float n = x.r * 0.62 + y.g * 0.38, d = 1.0 - r2;
    float warm = more, f = smoothstep(0.0, 0.5, d * 1.15 + (n - 0.62) * 2.2 - q * 0.6) * smoothstep(0.0, 0.07, q) * (1.0 - q * q) * floor(ink.a) * 0.01;
    vec3 N = normalize(vec3(p + (x.ba - 0.5) * 3.2 + (y.ba - 0.5) * 1.8, sqrt(d) + 0.2)); float l = clamp(dot(N, light) * 0.75 + 0.36 + (n - 0.62) * 0.5, 0.0, 1.0);
    vec3 col = ink.rgb * mix(shade, vec3(1.3, 1.26, 1.2), l) + vec3(1.0, 0.36, 0.07) * warm * pow(1.0 - q, 5.0) * n * 0.8; gl_FragColor = vec4(col * f, f);
  }`;

export function spray(renderer, scene) {
  // billows, small curls, and which way their surface leans: once, by the graphics card
  const noise = new THREE.WebGLRenderTarget(256, 256, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  {
    const page = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: QUAD_VS, depthTest: false, depthWrite: false, fragmentShader: `varying vec2 vUv; ${TILED}
      float big(vec2 q) { vec3 v = vec3(q, 0.31); return cells(v, 5.0) * 0.7 + cells(v, 11.0) * 0.3; }
      void main() { float h = big(vUv), s = 1.0 / 128.0; gl_FragColor = vec4(h, cells(vec3(vUv, 0.77), 9.0) * 0.65 + cells(vec3(vUv, 0.77), 19.0) * 0.35, clamp(0.5 + (h - big(vUv + vec2(s, 0.0))) * 5.0, 0.0, 1.0), clamp(0.5 + (h - big(vUv + vec2(0.0, s))) * 5.0, 0.0, 1.0)); }` }));
    const was = renderer.getRenderTarget(); renderer.setRenderTarget(noise); page.render(renderer); renderer.setRenderTarget(was); page.material.dispose();
  }
  const shared = { time: { value: 0 }, wind: { value: new THREE.Vector2() }, area: { value: new THREE.Vector4(-6, -7, 27, 37) }, sun: { value: new THREE.Vector3(0, 0, 1) }, noise: { value: noise.texture }, shade: { value: new THREE.Color(0.42, 0.44, 0.52) } };
  let now = 0;
  // One draw call: `ever` places for those that start over, then a ring of `ring` for the rest (the oldest give way).
  function flock(ever, ring, fragmentShader, order) {
    const data = new Float32Array((ever + ring) * N), buf = new THREE.InstancedInterleavedBuffer(data, N, 1), g = new THREE.InstancedBufferGeometry(); buf.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); ['a', 'b', 'c', 'd'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: shared, vertexShader: VERTEX, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor }));
    mesh.frustumCulled = false; mesh.renderOrder = order; mesh.visible = false; g.instanceCount = 0; scene.add(mesh);
    const f = { mesh, stay: 0, next: 0, used: 0, born: 0, end: 0, whole: true };
    const write = (i, kind, x, y, z, vx, vy, vz, life, s0, s1, r, g, b, al, at) => { const o = i * N; data[o] = x; data[o + 1] = y; data[o + 2] = z; data[o + 3] = at; data[o + 4] = vx; data[o + 5] = vy; data[o + 6] = vz; data[o + 7] = life; data[o + 8] = r; data[o + 9] = g; data[o + 10] = b; data[o + 11] = al; data[o + 12] = s0; data[o + 13] = s1; data[o + 14] = kind; data[o + 15] = Math.random(); };
    f.add = (kind, x, y, z, vx, vy, vz, life, s0, s1, r, g, b, al, wait = 0) => {
      write(ever + f.next, kind, x, y, z, vx, vy, vz, life, s0, s1, r, g, b, al, now + wait); if (++f.next > f.used) f.used = f.next; if (f.next === ring) f.next = 0; f.born++; if (now + wait + life > f.end) f.end = now + wait + life;
    };
    f.keep = list => { f.stay = Math.min(ever, list.length); for (let i = 0; i < f.stay; i++) { const [k, x, y, z, vx, vy, vz, life, s0, s1, r, g, b, al] = list[i]; write(i, k, x, y, z, vx, vy, vz, -life, s0, s1, r, g, b, al, -life * (i * 0.618034 % 1) - 60); } for (let i = f.stay; i < ever; i++) data[i * N + 7] = 0; f.whole = true; };
    f.none = () => { f.next = f.used = f.born = 0; f.end = 0; };
    f.send = () => {
      if (f.used && now > f.end) f.none();
      if (f.whole || f.born) {
        buf.clearUpdateRanges();
        if (!f.whole && f.born < ring) { const a = f.next - f.born; if (a >= 0) buf.addUpdateRange((ever + a) * N, f.born * N); else { buf.addUpdateRange(ever * N, f.next * N); buf.addUpdateRange((ever + ring + a) * N, -a * N); } }
        buf.needsUpdate = true; f.whole = false; f.born = 0;
      }
      g.instanceCount = f.used ? ever + f.used : f.stay; mesh.visible = g.instanceCount > 0;
    };
    return f;
  }
  const soft = flock(520, 900, SOFT, 5), hot = flock(420, 3600, HOT, 6), of = k => k >= SMOKE ? soft : hot, S = new THREE.Vector3(), R = Math.random, R3 = () => R() * 2 - 1;
  // kind, place, speed, life (s), size at first and at last, colour, strength, how long until it's born
  const add = (kind, ...q) => of(kind).add(kind, ...q);
  // Smoke and flakes: their strength (0…1) carries a second number, the fire that lights the smoke from inside or how much the flake glows.
  const body = (strength, warm = 0) => Math.max(1, Math.round(strength * 100)) + 0.02 + 0.46 * Math.min(1, warm);
  const rgb = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }, chance = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
  let home = null;
  return {
    meshes: [soft.mesh, hot.mesh], add, body,
    // All a blast throws, written down as it goes off (each speck waits for its turn): a flash; flames rolling out along the
    // arms, licking up for as long as they burn; sparks; dust swept over the floor; dark smoke once the fire has eaten itself.
    blast(cx, cz, arms, dirs, power, dur, dust) {
      const tiles = [[cx, cz, 0, 0, 0]]; dirs.forEach(([dx, dz], d) => { for (let i = 1; i <= Math.ceil(arms[d]); i++) { const f = Math.min(i, arms[d]); tiles.push([cx + dx * f, cz + dz * f, dx, dz, i]); } });
      add(FLASH, cx, 0.5, cz, 0, 0, 0, 0.2, 0.8, 2.2 + power * 0.2, 1, 0.86, 0.55, 1);
      for (const [x, z, dx, dz, i] of tiles) {
        const n = i ? 10 : 16, out = i ? 1.2 : 0;
        for (let k = 0; k < n; k++) {   // born over the first half of the blast, gone by its end; along an arm they stand shoulder to shoulder
          const wait = i * 0.014 + (k < n * 0.6 ? 0 : R() * dur * 0.42), life = Math.min(dur - wait, 0.3 + R() * 0.3), s = (i ? 0.21 : 0.26) + R() * 0.12, u = i ? ((k * 0.618) % 1 - 0.62) * 0.95 : R3() * 0.24, w = R3() * (i ? 0.2 : 0.24); if (life < 0.08) continue;
          add(FIRE, x + (i ? dx * u + dz * w : u), 0.14 + R() * 0.3, z + (i ? dz * u + dx * w : w), dx * out + R3() * 0.45, 0.5 + R() * 1.4, dz * out + R3() * 0.45, life, s, s * 1.5, 1, 1, 1, 0.95, wait);
        }
        if (R() < 0.8) add(EMBER, x + R3() * 0.3, 0.3, z + R3() * 0.3, dx * 1.5 + R3(), 1 + R() * 2.4, dz * 1.5 + R3(), 0.7 + R() * 0.9, 0.018 + R() * 0.018, 0, 1, 1, 1, 1, R() * 0.3);
        for (let k = 0; k < 3; k++) if (R() < 0.75) { const s = 0.16 + R() * 0.12, c = 0.15 + R() * 0.16; add(SMOKE, x + R3() * 0.32, 0.36 + R() * 0.3, z + R3() * 0.32, dx * 0.4 + R3() * 0.25, 0.6 + R() * 0.8, dz * 0.4 + R3() * 0.25, 0.9 + R() * 1.1, s, s * 2.6, c, c * 0.95, c * 0.95, body(0.78, 0.8), dur * 0.4 + R() * 0.24); }
      }
      for (let k = 0; k < 34 + power * 5; k++) { const a = R() * 6.283, v = 1.5 + R() * 6; add(SPARK, cx, 0.4, cz, Math.cos(a) * v, 1.5 + R() * 5, Math.sin(a) * v, 0.4 + R() * 0.6, 0.016 + R() * 0.016, 0, 1, 1, 1, 1, 0.03 + R() * 0.05); }
      for (let k = 0; k < 22; k++) { const a = k / 22 * 6.283 + R3() * 0.12, v = 2.6 + R() * 2.2; add(SMOKE, cx + Math.cos(a) * 0.35, 0.1, cz + Math.sin(a) * 0.35, Math.cos(a) * v, 0.25, Math.sin(a) * v, 0.6 + R() * 0.45, 0.12, 0.44, ...dust, body(0.55, 0.15)); }
    },
    // What never stops, from the place itself (Board3D.view): its fires, its chimneys, and what drifts through its air.
    settle(view) {
      if (home === view.light) return; home = view.light;
      const list = [], sc = view.light, h = chance, smoke = sc.smoke || ['#e8e6e2', 0.5, 0], grey = rgb(smoke[0]);
      for (const [x, y, z, r, small] of view.fires || []) {
        const T = small ? [[0, 0, 1.25]] : [[-0.42, -0.2, 1.0], [0.45, -0.1, 0.95], [0.02, 0.12, 1.45], [-0.2, 0.34, 0.8], [0.3, 0.4, 0.75]];   // its tongues: where, how big
        for (const [tx, tz, ts] of T) list.push([TONGUE, x + tx * r, y - r * 0.35, z + tz * r, 0, 0, 0, 1e6, r * ts * (small ? 1.5 : 1.15), 0, 1, 1, 1, 1]);
        for (let i = 0; i < (small ? 2 : 7); i++) list.push([EMBER, x, y + 0.15, z, (h(i, 3) - 0.5) * 0.9, 1 + h(i, 4) * 1.2, (h(i, 5) - 0.5) * 0.9, 1 + h(i, 6) * 1.1, 0.014 + 0.012 * h(i, 7), 0, 1, 1, 1, 1]);
        if (!small) for (let i = 0; i < 6; i++) list.push([SMOKE, x, y + 0.45, z, 0, 0.8, 0, 2.6, 0.12, 0.6, 0.62, 0.6, 0.6, body(0.2, 0.3)]);
      }
      for (const [x, y, z] of view.smokes || []) for (let i = 0; i < 9; i++) list.push([SMOKE, x, y, z, 0, 0.8 + 0.3 * h(i, 1), 0, 3.4 + 0.5 * h(i, 2), 0.13, 0.7 + 0.3 * h(i, 3), ...grey, body(smoke[1], smoke[2])]);
      for (const [n, hex, size, [vx, vy, vz], high, life, strong, glow] of sc.flakes || []) { const c = rgb(hex); for (let i = 0; i < n; i++) { const q = 0.75 + 0.5 * h(i, 1); list.push([FLAKE, 0, high * (vy < 0 ? 1 : h(i, 2)), 0, vx * q, vy * q, vz * q, life / (vy < 0 ? q : 1), size * (0.7 + 0.6 * h(i, 3)), 0, ...c, body(strong * (0.6 + 0.4 * h(i, 4)), glow)]); } }
      soft.keep(list.filter(q => q[0] >= SMOKE)); hot.keep(list.filter(q => q[0] < SMOKE)); shared.wind.value.set(...(sc.clouds ? sc.clouds.wind : [0, 0]));
    },
    clock(t) { if (t < now - 0.2) { soft.none(); hot.none(); } now = t; },   // before anything is born this frame. The clock going back: a new game
    update(t, camera, sun) { shared.time.value = t; shared.sun.value.copy(S.copy(sun).normalize().transformDirection(camera.matrixWorldInverse)); soft.send(); hot.send(); },
    alive: () => soft.used + hot.used,
    debug: () => ({ soft, hot, noise }),
  };
}
