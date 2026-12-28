// ================= The air of the diorama (WebGL · Three.js) =================
// What the light meets on its way to the camera. haze() works out how the board's picture fades into the air: the sun's light
// scattered by a low mist (thicker in the hollows, thin over the arena), the shafts it breaks into where something stands in
// its way, and the halos of the lamps and of the lava. It is part of the still picture, so it costs nothing per frame.
// clouds() is the air that moves: low clouds with volume (light on one side, shade inside), their shadows, mist over the
// water and beams of sun. They drift over the land, between its trees and rocks, and leave the arena clear.
import * as THREE from '../vendor/three.module.min.js';
import { FullScreenQuad } from '../vendor/postprocessing/Pass.js';

export const NOISE3 = `
  float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float noise3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x), mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y), mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x), mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
// noise that repeats every unit: random points, round cells (1 at their middle), soft drifts
export const TILED = `
  vec3 h33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
  float cells(vec3 p, float n) { p *= n; vec3 i = floor(p), f = fract(p); float d = 1.0; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 g = vec3(x, y, z), o = g + h33(mod(i + g, n)) - f; d = min(d, dot(o, o)); } return 1.0 - sqrt(d); }
  float value(vec3 p, float n) { p *= n; vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float r = 0.0; for (int k = 0; k < 8; k++) { vec3 g = vec3(k & 1, (k >> 1) & 1, k >> 2), w = mix(1.0 - f, f, g); r += h33(mod(i + g, n) + 7.0).x * w.x * w.y * w.z; } return r; }`;
export const QUAD_VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const LAMPS = 16, MAP = { x: -9, z: -9, w: 33, d: 41, low: -1, tall: 6, px: 4 };   // the land seen from above: where it starts, its size, the heights it tells apart, points per tile

// Draw only what has a body (no decals, glows or shadows painted on the floor), all in one material.
function bodies(renderer, scene, camera, mat, to) {
  const hidden = []; scene.traverse(o => { if (o.isMesh && o.visible && [o.material].flat().every(m => !m.depthWrite)) { o.visible = false; hidden.push(o); } });
  const bg = scene.background; scene.background = null; scene.overrideMaterial = mat; renderer.setRenderTarget(to); renderer.render(scene, camera); scene.overrideMaterial = null; scene.background = bg; for (const o of hidden) o.visible = true;
}

// The board's haze: draw(…) returns a texture (light scattered towards the camera; how much of what's behind gets through).
export function haze(renderer) {
  const v3 = () => new THREE.Vector3(), to = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }), seen = new THREE.WebGLRenderTarget(1, 1, { depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
  const solid = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false }), page = new FullScreenQuad();
  const u = { tDepth: { value: seen.depthTexture }, tSun: { value: null }, toWorld: { value: new THREE.Matrix4() }, toSun: { value: new THREE.Matrix4() }, eye: { value: v3() }, sunDir: { value: v3() }, sunCol: { value: new THREE.Color() }, skyCol: { value: new THREE.Color() },
    air: { value: new THREE.Vector4() }, beams: { value: 0 }, lamp: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4()) }, glow: { value: Array.from({ length: LAMPS }, v3) }, lamps: { value: 0 } };
  const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: QUAD_VS, depthTest: false, depthWrite: false, fragmentShader: `
    #include <packing>
    #define STEPS 40
    uniform sampler2D tDepth, tSun; uniform mat4 toWorld, toSun; uniform vec3 eye, sunDir, sunCol, skyCol; uniform vec4 air; uniform float beams; uniform vec4 lamp[${LAMPS}]; uniform vec3 glow[${LAMPS}]; uniform int lamps; varying vec2 vUv;
    ${NOISE3}
    // Does the sun reach p? What stands on the board is in its shadow map; above it, a broken canopy of leaves, cloud or smoke.
    float sunny(vec3 p, vec3 a, vec3 b) {
      vec3 q = (toSun * vec4(p, 1.0)).xyz; float s = q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0 ? 1.0 : step(q.z, unpackRGBAToDepth(texture2D(tSun, q.xy)) + 0.002);
      vec2 g = vec2(dot(p, a), dot(p, b)); return s * mix(1.0, smoothstep(0.42, 0.62, noise3(vec3(g * 0.62, 3.0)) * 0.7 + noise3(vec3(g * 1.9, 8.0)) * 0.3) * 1.9, beams);
    }
    float thick(vec3 p) {   // haze at p: it lies low, in drifts, gathers with distance and keeps out of the arena
      vec2 o = max(vec2(0.0), max(-p.xz, p.xz - vec2(15.0, 13.0)));
      return air.x * exp(-max(0.0, p.y + 0.1) / air.y) * mix(air.z, 1.0, smoothstep(0.1, 2.8, length(o))) * (0.3 + 1.9 * smoothstep(2.0, -7.0, p.z)) * (0.35 + 1.3 * noise3(p * vec3(0.42, 0.9, 0.42)));
    }
    void main() {
      float z = texture2D(tDepth, vUv).x; vec4 q = toWorld * vec4(vec3(vUv, z) * 2.0 - 1.0, 1.0); vec3 P = q.xyz / q.w, V = eye - P; float D = length(V); V /= D;
      vec3 a = normalize(cross(sunDir, vec3(0.0, 1.0, 0.0))), b = cross(a, sunDir), S = vec3(0.0); float T = 1.0, L = clamp((air.y * 3.5 - P.y) / V.y, 0.0, D), dt = L / float(STEPS), j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      float c = -dot(V, sunDir), phase = 0.75 * (1.0 + c * c) * 0.6 + 0.4 * pow(max(0.0, 0.5 + 0.5 * c), 3.0) * 4.0;
      for (int i = 0; i < STEPS; i++) {
        vec3 p = P + V * (float(i) + j) * dt; float w = exp(-thick(p) * dt);
        S = S * w + (sunCol * phase * sunny(p, a, b) + skyCol) * (1.0 - w); T *= w;
      }
      for (int i = 0; i < ${LAMPS}; i++) {   // light from a lamp gathered along the whole line of sight: ∫ 1 / d²
        if (i >= lamps) break; vec3 w = lamp[i].xyz - P; float s = dot(w, V), h = max(0.22, length(w - V * s)); S += glow[i] * (atan((D - s) / h) + atan(s / h)) / h * smoothstep(lamp[i].w, 0.0, h);
      }
      gl_FragColor = vec4(S, T);
    }` });
  return {
    texture: to.texture,
    // cfg: { sun, sky (colour, strength), density, height, inside (share of it over the arena), beams 0…1, lamps (their halos) }
    draw(scene, camera, sun, w, h, cfg) {
      const lights = []; scene.traverse(o => { if (o.isPointLight) lights.push(o); }); seen.setSize(w, h); to.setSize(w, h); bodies(renderer, scene, camera, solid, seen);
      u.tSun.value = sun.shadow.map.texture; u.toSun.value.copy(sun.shadow.matrix); u.toWorld.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse); u.eye.value.setFromMatrixPosition(camera.matrixWorld); u.sunDir.value.copy(sun.position).sub(sun.target.position).normalize();
      u.sunCol.value.set(cfg.sun[0]).multiplyScalar(cfg.sun[1]); u.skyCol.value.set(cfg.sky[0]).multiplyScalar(cfg.sky[1]); u.air.value.set(cfg.density, cfg.height, cfg.inside, 0); u.beams.value = cfg.beams;
      u.lamps.value = Math.min(LAMPS, lights.length); lights.slice(0, LAMPS).forEach((l, i) => { u.lamp.value[i].set(l.position.x, l.position.y, l.position.z, l.distance * 0.8); const c = l.color, k = l.intensity * cfg.lamps * 0.01; u.glow.value[i].set(c.r * k, c.g * k, c.b * k); });
      renderer.autoClear = false; renderer.setRenderTarget(to); page.material = mat; page.render(renderer); renderer.autoClear = true;
    },
    dispose() { to.dispose(); seen.dispose(); },
  };
}

// The land as a map for the clouds: how high it stands (red), where its water or lava lies (green; blue: the same, blurred).
// chart(…) draws it from above and fills the texture as soon as the graphics card hands it over.
export function relief(renderer) {
  const w = MAP.w * MAP.px, h = MAP.d * MAP.px, data = new Uint8Array(w * h * 4), texture = new THREE.DataTexture(data, w, h); texture.minFilter = texture.magFilter = THREE.LinearFilter;
  const cam = new THREE.OrthographicCamera(-MAP.w / 2, MAP.w / 2, MAP.d / 2, -MAP.d / 2, 0, 40); cam.position.set(MAP.x + MAP.w / 2, 20, MAP.z + MAP.d / 2); cam.up.set(0, 0, -1); cam.lookAt(cam.position.x, 0, cam.position.z);
  const tall = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: `varying float y; void main() { vec4 p = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      p = instanceMatrix * p;
    #endif
    p = modelMatrix * p; y = p.y; gl_Position = projectionMatrix * viewMatrix * p; }`, fragmentShader: `varying float y; void main() { gl_FragColor = vec4((y - float(${MAP.low})) / float(${MAP.tall}), 0.0, 0.0, 1.0); }` });
  const wet = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ side: THREE.DoubleSide, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true,
    vertexShader: 'attribute vec3 flow; varying float k; void main() { k = flow.z; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying float k; void main() { gl_FragColor = vec4(0.0, k, 0.0, 0.0); }' })), pond = new THREE.Scene(); wet.frustumCulled = false; pond.add(wet);
  let turn = 0;
  return {
    texture,
    chart(scene, flow) {
      const to = new THREE.WebGLRenderTarget(w, h), mine = ++turn, raw = new Uint8Array(w * h * 4); bodies(renderer, scene, cam, tall, to);
      if (flow) { wet.geometry = flow; renderer.autoClear = false; renderer.render(pond, cam); renderer.autoClear = true; } renderer.setRenderTarget(null);
      renderer.readRenderTargetPixelsAsync(to, 0, 0, w, h, raw).then(() => {
        to.dispose(); if (mine !== turn) return; const a = new Float32Array(w * h), b = new Float32Array(w * h), R = 5;
        for (let i = 0; i < w * h; i++) a[i] = raw[i * 4 + 1];
        for (const [step, len, n] of [[1, w, h], [w, h, w]]) { for (let j = 0; j < n; j++) { const o = j * (step === 1 ? w : 1); let q = 0; for (let i = -R; i < len + R; i++) { if (i + R < len) q += a[o + (i + R) * step]; if (i - R - 1 >= 0) q -= a[o + (i - R - 1) * step]; if (i >= 0 && i < len) b[o + i * step] = q / (2 * R + 1); } } a.set(b); }
        for (let i = 0; i < w * h; i++) { data[i * 4] = raw[i * 4]; data[i * 4 + 1] = raw[i * 4 + 1]; data[i * 4 + 2] = Math.min(255, a[i] * 1.2); data[i * 4 + 3] = 255; } texture.needsUpdate = true;
      }).catch(() => { to.dispose(); });
    },
  };
}

// The air that moves. draw(…) marches through it for a small picture (it is all soft: nobody can tell) and `mesh`, drawn last
// by the layer of moving things, lays that picture over the screen.
export function clouds(renderer) {
  // a block of tiling noise, computed once by the graphics card: round billows (red), the curls on them (green), soft drifts (blue)
  const N = 48, t3 = new THREE.Data3DTexture(new Uint8Array(N * N * N * 4), N, N, N); Object.assign(t3, { format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping });
  const page = new FullScreenQuad(), bake = new THREE.ShaderMaterial({ vertexShader: QUAD_VS, depthTest: false, depthWrite: false, fragmentShader: `
    ${TILED}
    void main() { float y = floor(gl_FragCoord.y); vec3 p = (vec3(floor(gl_FragCoord.x), mod(y, 48.0), floor(y / 48.0)) + 0.5) / 48.0; float v = value(p, 4.0) * 0.6 + value(p, 8.0) * 0.27 + value(p, 16.0) * 0.13; gl_FragColor = vec4(cells(p, 5.0), cells(p, 12.0), v, 1.0); }` });
  let baked = 0, born = -1; const raw = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }), to = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const soften = new THREE.ShaderMaterial({ uniforms: { map: { value: raw.texture }, px: { value: new THREE.Vector2() } }, vertexShader: QUAD_VS, depthTest: false, depthWrite: false, fragmentShader: `uniform sampler2D map; uniform vec2 px; varying vec2 vUv;
    void main() { gl_FragColor = 0.25 * (texture2D(map, vUv + px) + texture2D(map, vUv - px) + texture2D(map, vUv + vec2(px.x, -px.y)) + texture2D(map, vUv + vec2(-px.x, px.y))); }` });   // evens out the grain of the march
  const c3 = () => ({ value: new THREE.Color() }), u = { tVol: { value: t3 }, tLand: { value: null }, toWorld: { value: new THREE.Matrix4() }, eye: { value: new THREE.Vector3() }, sunDir: { value: new THREE.Vector3() }, time: { value: 0 }, lit: c3(), dim: c3(), glow: c3(), ray: c3(), dark: c3(), here: { value: 0 }, body: { value: new THREE.Vector4() }, wind: { value: new THREE.Vector2() }, more: { value: new THREE.Vector4() }, from: { value: new THREE.Vector3() } };
  const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: QUAD_VS, depthTest: false, depthWrite: false, fragmentShader: `
    #define STEPS 22
    precision highp sampler3D; uniform sampler3D tVol; uniform sampler2D tLand; uniform mat4 toWorld; uniform vec3 eye, sunDir, lit, dim, glow, ray, dark, from; uniform vec4 body, more; uniform vec2 wind; uniform float time, here; varying vec2 vUv;
    // body: cover 0…1, base and top of the clouds, thickness. more: mist over the water, their shadow, beams outside and inside the arena
    vec4 land(vec2 q) { vec4 m = texture2D(tLand, vec2((q.x - float(${MAP.x})) / float(${MAP.w}), 1.0 - (q.y - float(${MAP.z})) / float(${MAP.d}))); m.r = m.r * float(${MAP.tall}) + float(${MAP.low}); return m; }
    float outside(vec2 q) { return length(max(vec2(0.0), max(-q, q - vec2(15.0, 13.0)))); }
    float puff;   // how deep in a crease of the cloud the last sample was
    float cloud(vec3 p, float far) {   // a heap of round billows, flat below, with smaller ones curling out of them
      vec2 g = p.xz - wind * time; float m = far * smoothstep(1.0 - body.x, 1.16 - body.x, texture(tVol, vec3(mat2(0.036, 0.027, -0.027, 0.036) * g + 0.06 * sin(g.yx * 0.55), 0.37)).b), h = (p.y - body.y) / (body.z - body.y); if (m <= 0.0 || h <= 0.0 || h >= 1.0) return 0.0;
      vec3 q = vec3(g.x, p.y * 1.1 - time * 0.02, g.y); float n = texture(tVol, q * 0.092).r * 0.64 + texture(tVol, q * 0.125 + 0.3).g * 0.36; puff = n;
      return clamp((n - 1.06 + m * (0.35 + 0.65 * m) * smoothstep(0.0, 0.14, h) * (1.0 - h * h)) * 5.0, 0.0, 1.0);
    }
    void main() {
      vec4 a = toWorld * vec4(vUv * 2.0 - 1.0, -1.0, 1.0); vec3 V = normalize(a.xyz / a.w - eye); float t0 = (body.z - eye.y) / V.y, t1 = (-0.3 - eye.y) / V.y, dt = (t1 - t0) / float(STEPS), j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      vec3 S = vec3(0.0), p = eye + V * t0; float T = 1.0, beam = 0.0; vec4 L = land(p.xz);
      for (int i = 0; i < STEPS; i++) {
        vec3 q = eye + V * (t0 + dt * (float(i) + j)); L = land(q.xz); if (q.y < L.r || T < 0.02) break; p = q;
        float far = smoothstep(0.7, 3.4, outside(p.xz)), d = far > 0.0 ? cloud(p, far) : 0.0, fold = puff, mist = L.b * more.x * exp(-(p.y - L.r) * 2.6) * smoothstep(0.35, 0.75, texture(tVol, vec3(p.x * 0.11 - wind.x * time * 0.13, time * 0.014, p.z * 0.11)).b), w = d * body.w + mist;
        if (w > 0.004) {
          float s = d > 0.0 ? cloud(p + sunDir * 0.28, far) * 0.6 + cloud(p + sunDir * 0.62, far) + cloud(p + sunDir * 1.15, far) : 0.35, al = 1.0 - exp(-w * dt); vec3 c = mix(dim, lit, clamp(exp(-s * 1.1) * (0.45 + 0.75 * smoothstep(0.35, 0.8, fold)) + 0.12 * smoothstep(body.y, body.z, p.y), 0.0, 1.0)) + glow * L.b * exp(-(p.y - L.r) * 0.45);
          S += T * al * c; T *= 1.0 - al;
        }
        vec2 b = p.xz - from.xz / from.y * p.y; beam += T * smoothstep(0.50, 0.68, texture(tVol, vec3(b * 0.07, 0.3 + time * 0.006)).b * 0.7 + texture(tVol, vec3(b * 0.19 + 0.4, 0.7 - time * 0.008)).b * 0.3);
      }
      float o = outside(p.xz), sh = smoothstep(0.7, 3.4, o); p.y = max(-0.3, L.r); vec3 up = p + sunDir * ((body.y * 0.65 + body.z * 0.35 - p.y) / sunDir.y);
      float su = smoothstep(0.7, 3.4, outside(up.xz)); float under = max(sh > 0.0 ? smoothstep(0.0, 1.0, (cloud(up, su) + cloud(up + vec3(0.32, 0.35, 0.1), su) + cloud(up + vec3(-0.25, -0.3, 0.3), su)) / 2.4) : 0.0, 0.5 * smoothstep(0.50, 0.66, texture(tVol, vec3((p.xz - wind * time * 1.6) * 0.05, 0.1)).b) * (0.45 + 0.55 * sh)) * more.y;
      vec2 e = (vUv - vec2(from.x < 0.0 ? 0.0 : 1.0, 1.0)); float fade = smoothstep(1.35, 0.1, length(e)); S += ray * beam / float(STEPS) * fade * mix(more.w, more.z, sh) + dark * T * under;
      gl_FragColor = vec4(S, 1.0 - T * (1.0 - under)) * here;
    }` });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { map: { value: to.texture }, size: { value: new THREE.Vector2(1, 1) } }, vertexShader: QUAD_VS, fragmentShader: `
    uniform sampler2D map; uniform vec2 size; varying vec2 vUv;
    void main() {   // the small picture enlarged with a smooth curve through its dots (cubic B-spline in four reads), so no steps show on the edges
      vec2 p = vUv * size - 0.5, f = fract(p), c = p - f + 0.5, r = 1.0 - f, a = r * r * r / 6.0, d = f * f * f / 6.0, b = 2.0 / 3.0 - f * f * (1.0 - 0.5 * f), e = 1.0 - a - b - d, g = a + b, h = e + d; vec4 q = vec4(c - 1.0 + b / g, c + 1.0 + d / h) / size.xyxy;
      gl_FragColor = g.y * (g.x * texture2D(map, q.xy) + h.x * texture2D(map, q.zy)) + h.y * (g.x * texture2D(map, q.xw) + h.x * texture2D(map, q.zw));
    }`, depthTest: false, depthWrite: false, transparent: true,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor })); mesh.frustumCulled = false; mesh.renderOrder = 98; mesh.visible = false;
  // colours as they reach the screen (this layer is painted after tone mapping)
  const flat = (c, hex) => { const n = parseInt(hex.slice(1), 16); c.setRGB((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255, THREE.LinearSRGBColorSpace); };
  let cfg = null, on = true;
  return {
    mesh, texture: to.texture, enable(v) { on = !!v; },
    set(c, sun) {   // c: { lit, dim, cover, low, high, thick, wind, mist, shadow, ray: [colour, outside, over the arena], glow }
      cfg = c; born = -1; if (!c) return; flat(u.lit.value, c.lit); flat(u.dim.value, c.dim); flat(u.glow.value, c.glow || '#000000'); flat(u.ray.value, c.ray[0]); flat(u.dark.value, c.dark); u.body.value.set(c.cover, c.low, c.high, c.thick); u.wind.value.set(...c.wind); u.more.value.set(c.mist, c.shadow, c.ray[1], c.ray[2]);
      u.sunDir.value.copy(sun).normalize(); u.from.value.set(Math.sign(sun.x) * 0.62, 0.7, -0.38);
    },
    // sharp: how fine the layer of moving things is being drawn (1…3): a phone that has trouble keeping up gets coarser clouds
    draw(camera, t, land, w, h, sharp = 2) {
      if (!cfg || !land || !on) { mesh.visible = false; return; }
      if (!baked) {   // painted flat by the graphics card, read back when it's done and stacked into a block
        baked = 1; const flat = new THREE.WebGLRenderTarget(N, N * N, { depthBuffer: false }); page.material = bake; renderer.setRenderTarget(flat); page.render(renderer); renderer.setRenderTarget(null);
        renderer.readRenderTargetPixelsAsync(flat, 0, 0, N, N * N, t3.image.data).then(() => { t3.needsUpdate = true; baked = 2; }).catch(() => {}).finally(() => flat.dispose());
      }
      if (baked < 2) return; if (born < 0 || t < born) born = t; mesh.visible = true; u.here.value = Math.min(1, (t - born) / 2.5);
      const s = Math.min(0.46, Math.sqrt(7.5e4 * Math.min(1, sharp / 2) / (w * h))), W = Math.ceil(w * s), H = Math.ceil(h * s); if (to.width !== W || to.height !== H) { raw.setSize(W, H); to.setSize(W, H); soften.uniforms.px.value.set(0.7 / W, 0.7 / H); mesh.material.uniforms.size.value.set(W, H); }
      u.tLand.value = land; u.time.value = t % 3600; u.toWorld.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse); u.eye.value.setFromMatrixPosition(camera.matrixWorld);
      renderer.autoClear = false; page.material = mat; renderer.setRenderTarget(raw); page.render(renderer); page.material = soften; renderer.setRenderTarget(to); page.render(renderer); renderer.setRenderTarget(null); renderer.autoClear = true;
    },
  };
}
