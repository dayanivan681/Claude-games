// What happens to the picture between the 3D and the screen, as in a film: corners where light does not get in,
// a lens that only keeps the path sharp, bright things that spill their light, and the final colour.
// It is written by hand, and it knows how to do less on a phone that cannot keep up.
import * as THREE from '../vendor/three.module.min.js';

const TRI = new THREE.BufferGeometry(); TRI.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); TRI.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
const FLAT = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

/** The curve that brings light of any strength to what a screen can show: straight in the middle, soft at both ends. */
export const CURVE = /* glsl */`
  vec3 curve(vec3 x) {
    const float m = 0.22, a = 1.04, c = 1.28, l0 = 0.3, S0 = 0.52, S1 = 0.532, C2 = 2.2222;
    vec3 w0 = 1.0 - smoothstep(vec3(0.0), vec3(m), x), w2 = step(vec3(m + l0), x), w1 = 1.0 - w0 - w2;
    return m * pow(max(x, 0.0) / m, vec3(c)) * w0 + (m + a * (x - m)) * w1 + (1.0 - (1.0 - S1) * exp(-C2 * (x - S0))) * w2;
  }
`;
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\([\s\S]*?\}/, `${CURVE}\n vec3 CustomToneMapping(vec3 color) { return clamp(curve(color * toneMappingExposure), 0.0, 1.0); }`);

const HEAD = /* glsl */`
  varying vec2 vUv;
  float grit(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`;
/** How far from sharp a place is, by how far it is from the path: < 0 in front, > 0 behind. */
const LENS = /* glsl */`
  uniform sampler2D tDepth; uniform mat4 uBack; uniform vec4 uFocus;
  vec3 place(vec2 uv, float d) { vec4 p = uBack * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
  float lens(vec3 p) { return smoothstep(uFocus.x, uFocus.y, -p.z) - smoothstep(uFocus.z, uFocus.w, p.z); }
`;
class Pass {
  constructor(fragment, uniforms = {}, defines = {}) {
    this.u = Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }]));
    this.material = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: HEAD + fragment, uniforms: this.u, defines, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending });
    const m = new THREE.Mesh(TRI, this.material); m.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(m); this.scene.matrixWorldAutoUpdate = false;
  }
  to(renderer, target, set) { for (const k in set) this.u[k].value = set[k]; renderer.setRenderTarget(target); renderer.render(this.scene, FLAT); }
}
let TYPE = THREE.HalfFloatType;                              // light can be stronger than white, if the device knows how to keep it
const canvas = (w, h, format = THREE.RGBAFormat, options = {}) => new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: TYPE, format, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...options });
const LEVELS = 5;

export class Post {
  constructor(renderer) {
    this.renderer = renderer; this.made = []; this.size = new THREE.Vector2(); this.back = new THREE.Matrix4(); this.time = 0;
    this.eye = new THREE.Vector2(0.4, 0.5); this.calm = 0; this.hurt = 0; this.veil = 0; if (!renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float')) TYPE = THREE.UnsignedByteType;
    // ---- corners: how much of what surrounds each point is in the way of the light
    this.corners = new Pass(/* glsl */`
      uniform sampler2D tDepth; uniform vec4 uK; uniform vec2 uClip, uPix; uniform float uReach;
      vec3 at(vec2 uv) { float d = texture2D(tDepth, uv).x, z = uClip.x * uClip.y / (uClip.y - d * (uClip.y - uClip.x)); return vec3(((uv * 2.0 - 1.0) * uK.xy + uK.zw) * z, -z); }
      void main() {
        vec3 p = at(vUv); float z = -p.z; if (z > uClip.y * 0.6) { gl_FragColor = vec4(1.0, z, 0.0, 1.0); return; }
        vec3 l = p - at(vUv - vec2(uPix.x, 0.0)), r = at(vUv + vec2(uPix.x, 0.0)) - p, b = p - at(vUv - vec2(0.0, uPix.y)), t = at(vUv + vec2(0.0, uPix.y)) - p;
        vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(b.z) < abs(t.z) ? b : t));
        float turn = grit(gl_FragCoord.xy) * 6.2831853, R = uReach * uReach, sum = 0.0; vec2 reach = uReach / (z * uK.xy * 2.0);
        for (int i = 0; i < TAPS; i++) {
          float k = (float(i) + 0.6) / float(TAPS), a = float(i) * 2.39996323 + turn; vec3 v = at(vUv + vec2(cos(a), sin(a)) * k * reach) - p;
          float vv = dot(v, v), f = max(1.0 - vv / R, 0.0); sum += f * f * max(dot(v, n) - 0.02, 0.0) / (sqrt(vv) + 0.05);
        }
        gl_FragColor = vec4(1.0 - clamp(sum * 2.1 / float(TAPS), 0.0, 1.0), z, 0.0, 1.0);
      }`, { tDepth: null, uK: new THREE.Vector4(), uClip: new THREE.Vector2(), uPix: new THREE.Vector2(), uReach: 1.5 }, { TAPS: 10 });
    this.wipe = new Pass(/* glsl */`
      uniform sampler2D tMap; uniform vec2 uStep;
      void main() {
        vec2 c = texture2D(tMap, vUv).xy; float sum = c.x, all = 1.0;
        for (int i = 1; i <= 3; i++) for (int s = -1; s <= 1; s += 2) { vec2 q = texture2D(tMap, vUv + uStep * float(i * s)).xy; float w = (1.0 - float(i) * 0.2) * max(0.0, 1.0 - abs(q.y - c.y) * 3.0); sum += q.x * w; all += w; }
        gl_FragColor = vec4(sum / all, c.y, 0.0, 1.0);
      }`, { tMap: null, uStep: new THREE.Vector2() });
    // ---- half the size: the picture with its corners, and in the fourth channel how blurred each point goes
    this.half = new Pass(/* glsl */`${LENS}
      uniform sampler2D tScene, tShade; uniform vec3 uShade;
      void main() {
        vec3 c = min(texture2D(tScene, vUv).rgb, vec3(24.0)); float k = 0.0;
        #ifdef DEEP
          c *= mix(uShade, vec3(1.0), mix(texture2D(tShade, vUv).x, 1.0, smoothstep(1.0, 2.5, luma(c)))); k = lens(place(vUv, texture2D(tDepth, vUv).x));
        #endif
        gl_FragColor = vec4(c, k);
      }`, { tScene: null, tShade: null, tDepth: null, uBack: this.back, uFocus: new THREE.Vector4(), uShade: new THREE.Vector3() });
    // ---- the lens: each point gathers those around it whose blur gets there; what is in front may spill over what is sharp
    this.blur = new Pass(/* glsl */`
      uniform sampler2D tMap; uniform vec2 uPix; uniform float uMost, uFront;
      void main() {
        vec4 c = texture2D(tMap, vUv); float own = abs(c.a) * uMost; if (own < 0.4 && uFront < 0.5) { gl_FragColor = vec4(c.rgb, 0.0); return; }
        vec3 sum = c.rgb; float all = 1.0, near = 0.0, turn = grit(gl_FragCoord.xy) * 6.2831853;
        for (int i = 0; i < TAPS; i++) {
          float k = (float(i) + 0.5) / float(TAPS), r = sqrt(k) * uMost, a = float(i) * 2.39996323 + turn; vec4 s = texture2D(tMap, vUv + vec2(cos(a), sin(a)) * r * uPix);
          float reach = abs(s.a) * uMost; if (s.a > c.a) reach = min(reach, own * 2.0); float m = smoothstep(r - 1.0, r + 1.0, reach); sum += mix(sum / all, s.rgb, m); all += 1.0; near += m * step(s.a, -0.06);
        }
        gl_FragColor = vec4(sum / all, clamp(near / float(TAPS) * 2.2, 0.0, 1.0));
      }`, { tMap: null, uPix: new THREE.Vector2(), uMost: 6, uFront: 0 }, { TAPS: 24 });
    this.smooth = new Pass(/* glsl */`uniform sampler2D tMap; uniform vec2 uPix; void main() { vec2 p = uPix * 0.9; gl_FragColor = 0.25 * (texture2D(tMap, vUv + vec2(p.x, p.y)) + texture2D(tMap, vUv + vec2(-p.x, p.y)) + texture2D(tMap, vUv + vec2(p.x, -p.y)) + texture2D(tMap, vUv - p)); }`, { tMap: null, uPix: new THREE.Vector2() });
    // ---- light that spills: down to a tiny picture step by step, and back up
    this.down = new Pass(/* glsl */`
      uniform sampler2D tMap; uniform vec2 uPix; uniform float uFirst;
      vec3 at(float x, float y) { return texture2D(tMap, vUv + vec2(x, y) * uPix).rgb; }
      vec3 four(vec3 a, vec3 b, vec3 c, vec3 d) { if (uFirst < 0.5) return (a + b + c + d) * 0.25; vec4 w = 1.0 / (1.0 + vec4(luma(a), luma(b), luma(c), luma(d))); return (a * w.x + b * w.y + c * w.z + d * w.w) / (w.x + w.y + w.z + w.w); }
      void main() {
        vec3 a = at(-2.0, 2.0), b = at(0.0, 2.0), c = at(2.0, 2.0), d = at(-2.0, 0.0), e = at(0.0, 0.0), f = at(2.0, 0.0), g = at(-2.0, -2.0), h = at(0.0, -2.0), i = at(2.0, -2.0), j = at(-1.0, 1.0), k = at(1.0, 1.0), l = at(-1.0, -1.0), m = at(1.0, -1.0);
        vec3 o = four(j, k, l, m) * 0.5 + (four(a, b, d, e) + four(b, c, e, f) + four(d, e, g, h) + four(e, f, h, i)) * 0.125;
        if (uFirst > 0.5) { float v = max(o.r, max(o.g, o.b)), s = clamp(v - 0.85, 0.0, 0.7); o *= max(s * s / 1.4, v - 1.2) / max(v, 1e-4); }
        gl_FragColor = vec4(o, 1.0);
      }`, { tMap: null, uPix: new THREE.Vector2(), uFirst: 0 });
    this.up = new Pass(/* glsl */`
      uniform sampler2D tMap, tOver; uniform vec2 uPix; uniform float uWide;
      vec3 at(float x, float y) { return texture2D(tMap, vUv + vec2(x, y) * uPix).rgb; }
      void main() { vec3 s = at(0.0, 0.0) * 4.0 + (at(-1.0, 0.0) + at(1.0, 0.0) + at(0.0, -1.0) + at(0.0, 1.0)) * 2.0 + at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0); gl_FragColor = vec4(texture2D(tOver, vUv).rgb + s / 16.0 * uWide, 1.0); }`, { tMap: null, tOver: null, uPix: new THREE.Vector2(), uWide: 0.9 });
    // ---- rays: what shines behind everything, drawn out away from the sun
    this.rays = new Pass(/* glsl */`
      uniform sampler2D tMap; uniform vec3 uSun; uniform float uLong, uAspect;
      void main() {
        vec2 way = (uSun.xy - vUv) * uLong / 10.0, uv = vUv + way * grit(gl_FragCoord.xy); vec3 sum = vec3(0.0); float fade = 1.0, all = 0.0;
        for (int i = 0; i < 10; i++) { vec4 s = texture2D(tMap, uv); sum += s.rgb * fade * PICK; all += fade; fade *= 0.9; uv += way; }
        vec2 far = (uSun.xy - vUv) * vec2(min(uAspect, 1.0), 1.0 / max(uAspect, 1.0)); gl_FragColor = vec4(sum / all * (1.0 - smoothstep(0.04, 0.5, length(far))), 1.0);
      }`, { tMap: null, uSun: new THREE.Vector3(), uLong: 0.9, uAspect: 1 }, { PICK: '1.0' });
    this.source = new Pass(this.rays.material.fragmentShader.slice(HEAD.length), { tMap: null, uSun: this.rays.u.uSun.value, uLong: 0.9, uAspect: 1 }, { PICK: 'smoothstep(0.9, 1.0, s.a) * smoothstep(0.55, 1.4, luma(s.rgb))' });
    // ---- everything together
    this.last = new Pass(/* glsl */`${LENS}${CURVE}
      uniform sampler2D tScene, tShade, tSoft, tGlow, tRays; uniform vec2 uPix, uEye; uniform vec3 uShade, uCool, uWarm, uRayTint, uVeil; uniform vec4 uTone, uMood; uniform float uAspect, uTime, uBloom, uRays;
      void main() {
        vec3 c = texture2D(tScene, vUv).rgb;
        #ifdef DEEP
          float z = 0.0; for (int i = 0; i < 5; i++) { vec2 o = vUv + (i == 0 ? vec2(0.0) : i == 1 ? vec2(1.0, 0.4) : i == 2 ? vec2(-0.4, 1.0) : i == 3 ? vec2(-1.0, -0.4) : vec2(0.4, -1.0)) * uPix * 0.8; z += smoothstep(0.02, 0.16, abs(lens(place(o, texture2D(tDepth, o).x)))); }
          vec4 soft = texture2D(tSoft, vUv);
          c *= mix(uShade, vec3(1.0), mix(texture2D(tShade, vUv).x, 1.0, smoothstep(1.0, 2.5, luma(c)))); c = mix(c, soft.rgb, max(z * 0.2, soft.a));
        #endif
        c += texture2D(tGlow, vUv).rgb * uBloom * 0.3;
        #ifdef RAYS
          vec2 r = uPix * 4.0; c += (texture2D(tRays, vUv + r).rgb + texture2D(tRays, vUv - r).rgb + texture2D(tRays, vUv + vec2(r.x, -r.y)).rgb + texture2D(tRays, vUv + vec2(-r.x, r.y)).rgb) * 0.25 * uRayTint * uRays;
        #endif
        // the corners of the picture go dark, and more so when the game holds its breath to teach something
        vec2 q = (vUv - uEye) * vec2(min(uAspect, 1.0), min(1.0 / uAspect, 1.0)) * mix(1.0, 1.5, uMood.x); float out_ = smoothstep(0.18, 0.95, length(q));
        c *= mix(1.0, uTone.z, out_); c = curve(c * uTone.x);
        float l = luma(c), dark = (1.0 - l) * (1.0 - l); c = mix(vec3(l), c, uTone.y * (1.0 - 0.55 * uMood.x * out_)); c = c * mix(vec3(1.0), uWarm, smoothstep(0.1, 0.9, l)) + uCool * dark * 0.5 * smoothstep(0.0, 0.12, l);
        c = mix(c, vec3(l * 1.1, l * 0.32, l * 0.3), uMood.y * out_);
        // while the name of a level is up, the sky behind it is dimmed: a sun or a moon may be right there
        float low = uAspect < 1.0 ? 0.5 : 0.2; c = clamp(c, 0.0, 1.0) * mix(vec3(1.0), uVeil, uMood.z * smoothstep(low, low + 0.28, vUv.y));
        c = mix(c * 12.92, 1.055 * pow(c, vec3(0.41666)) - 0.055, step(0.0031308, c));
        gl_FragColor = vec4(c + (grit(gl_FragCoord.xy + uTime) - 0.5) * uTone.w, 1.0);
      }`, { tScene: null, tShade: null, tSoft: null, tGlow: null, tRays: null, tDepth: null, uBack: this.back, uFocus: this.half.u.uFocus.value, uPix: new THREE.Vector2(), uEye: this.eye, uShade: this.half.u.uShade.value, uCool: new THREE.Vector3(), uWarm: new THREE.Vector3(), uRayTint: new THREE.Vector3(1, 1, 1), uVeil: new THREE.Vector3(1, 1, 1), uTone: new THREE.Vector4(1, 1, 0.6, 0.02), uMood: new THREE.Vector4(), uAspect: 1, uTime: 0, uBloom: 0.5, uRays: 0 });
    this.tier = -1; this.sun = null; this.front = false; this.setTier(3);
  }
  /** 3: everything. 2: the same with fewer samples. 1: only light that spills and colour. 0: only colour. */
  setTier(n) {
    if (n === this.tier) return; this.tier = n; this.free(); const deep = n >= 2;
    for (const p of [this.half, this.last]) { p.material.defines = { ...(deep && { DEEP: 1 }), ...(deep && p === this.last && { RAYS: 1 }) }; p.material.needsUpdate = true; }
    this.corners.material.defines.TAPS = n >= 3 ? 12 : 8; this.blur.material.defines.TAPS = n >= 3 ? 28 : 16; this.corners.material.needsUpdate = this.blur.material.needsUpdate = true;
  }
  free() { this.made.forEach(t => t.dispose()); this.made = []; this.main = null; }
  build() {
    const r = this.renderer, { x: w, y: h } = r.getDrawingBufferSize(this.size), keep = t => (this.made.push(t), t), hw = Math.ceil(w / 2), hh = Math.ceil(h / 2), deep = this.tier >= 2; this.free();
    this.main = keep(canvas(w, h, THREE.RGBAFormat, { depthBuffer: true, samples: Math.min(4, r.capabilities.maxSamples) })); this.main.resolveDepthBuffer = deep;
    if (deep) { const d = this.main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); d.minFilter = d.magFilter = THREE.NearestFilter; this.shadeA = keep(canvas(hw, hh, THREE.RGFormat)); this.shadeB = keep(canvas(hw, hh, THREE.RGFormat)); this.softA = keep(canvas(hw, hh)); this.softB = keep(canvas(hw, hh)); }
    this.downs = []; this.ups = []; if (!this.tier) return; this.small = keep(canvas(hw, hh)); let bw = hw, bh = hh;
    for (let i = 0; i < LEVELS; i++) { bw = Math.ceil(bw / 2); bh = Math.ceil(bh / 2); this.downs.push(keep(canvas(bw, bh))); if (i < LEVELS - 1) this.ups.push(keep(canvas(bw, bh))); }
    if (deep) { this.rayA = keep(canvas(Math.ceil(w / 4), Math.ceil(h / 4))); this.rayB = keep(canvas(Math.ceil(w / 4), Math.ceil(h / 4))); }
  }
  /** Where the scene is drawn, made again if the size has changed. */
  ready() { const size = this.renderer.getDrawingBufferSize(this.size); if (!this.main || this.main.width !== size.x || this.main.height !== size.y) this.build(); return this.main; }
  /** Draws the scene and develops the picture. `unit`: how many points of the screen one unit of the game takes. */
  render(scene, camera, look, unit) {
    const r = this.renderer, m = this.ready(), { x: w, y: h } = this.size, deep = this.tier >= 2, P = camera.projectionMatrix.elements, set = (t, x, y) => t.set(1 / x, 1 / y), hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    r.setRenderTarget(m); r.render(scene, camera); this.back.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse); const depth = m.depthTexture, focus = this.half.u.uFocus.value.set(4, 13, 2.6, 7);
    if (deep) {
      this.corners.u.uK.value.set(1 / P[0], 1 / P[5], P[8] / P[0], P[9] / P[5]); this.corners.u.uClip.value.set(camera.near, camera.far); set(this.corners.u.uPix.value, w, h); this.corners.to(r, this.shadeA, { tDepth: depth });
      this.wipe.u.uStep.value.set(1 / hw, 0); this.wipe.to(r, this.shadeB, { tMap: this.shadeA.texture }); this.wipe.u.uStep.value.set(0, 1 / hh); this.wipe.to(r, this.shadeA, { tMap: this.shadeB.texture });
    }
    this.half.u.uShade.value.fromArray(look.shade); if (this.tier) this.half.to(r, this.small, { tScene: m.texture, tShade: this.shadeA?.texture || null, tDepth: depth });
    if (deep) { set(this.blur.u.uPix.value, hw, hh); this.blur.to(r, this.softA, { tMap: this.small.texture, uMost: Math.max(2, unit * r.getPixelRatio() * 0.5 * 0.2), uFront: this.front ? 1 : 0 }); set(this.smooth.u.uPix.value, hw, hh); this.smooth.to(r, this.softB, { tMap: this.softA.texture }); }
    let from = this.small; if (this.tier) this.downs.forEach((t, i) => { set(this.down.u.uPix.value, from.width, from.height); this.down.to(r, t, { tMap: from.texture, uFirst: i ? 0 : 1 }); from = t; });
    if (this.tier) for (let i = LEVELS - 2; i >= 0; i--) { set(this.up.u.uPix.value, from.width, from.height); this.up.to(r, this.ups[i], { tMap: from.texture, tOver: this.downs[i].texture }); from = this.ups[i]; }
    const rays = deep && this.sun; if (rays) { this.rays.u.uSun.value.copy(this.sun); this.source.to(r, this.rayA, { tMap: this.small.texture, uLong: 0.55, uAspect: w / h }); this.rays.to(r, this.rayB, { tMap: this.rayA.texture, uLong: 0.5, uAspect: w / h }); }
    const u = this.last.u; u.uCool.value.fromArray(look.cool); u.uWarm.value.fromArray(look.warm); u.uVeil.value.fromArray(look.veil); u.uTone.value.set(look.exposure, look.sat, look.corner, 0.016); u.uMood.value.set(this.calm, this.hurt, this.veil, 0); set(u.uPix.value, w, h);
    this.last.to(r, null, { tScene: m.texture, tShade: this.shadeA?.texture || null, tSoft: this.softB?.texture || null, tGlow: this.ups[0]?.texture || null, tRays: rays ? this.rayB.texture : null, tDepth: depth, uAspect: w / h, uTime: (this.time = (this.time + 5.588238) % 640), uBloom: look.bloom, uRays: rays ? this.sun.z : 0 });
  }
}
