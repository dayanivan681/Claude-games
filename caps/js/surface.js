// What things look like up close: the grain of wood, paper, cloth and metal, shadows that get softer with distance,
// the light that gathers around Caps and the way it goes through his skin. Everything is worked out in the shader
// from the place of each point, so there is not a single picture to download.
import * as THREE from '../vendor/three.module.min.js';

// ==================================================================== the grain
/** One small picture that repeats, with a pattern in each channel: wood, fibres, stains and cloth. */
function drawGrain(n = 256) {
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const noise = (cx, cy) => {                                // soft noise on a grid of cx by cy cells, and it repeats
    const at = Float32Array.from({ length: cx * cy }, rnd), out = new Float32Array(n * n), ease = t => t * t * (3 - 2 * t);
    for (let y = 0; y < n; y++) {
      const v = (y / n) * cy, y0 = Math.floor(v), y1 = (y0 + 1) % cy, fy = ease(v - y0);
      for (let x = 0; x < n; x++) { const u = (x / n) * cx, x0 = Math.floor(u), x1 = (x0 + 1) % cx, fx = ease(u - x0), a = at[y0 * cx + x0], b = at[y0 * cx + x1], c = at[y1 * cx + x0], d = at[y1 * cx + x1]; out[y * n + x] = a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy; }
    }
    return out;
  };
  const wide = noise(3, 13), veins = noise(5, 46), hairs = noise(12, 128), specks = noise(128, 128), clouds = [noise(4, 4), noise(9, 9), noise(20, 20)], data = new Uint8Array(n * n * 4), byte = v => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let i = 0; i < n * n; i++) {
    const x = i % n, y = (i - x) / n, thread = Math.sin((x / n) * Math.PI * 2 * 48) * ((Math.floor((y / n) * 48) % 2) * 2 - 1);
    data[i * 4] = byte(0.42 * wide[i] + 0.38 * veins[i] + 0.2 * hairs[i]); data[i * 4 + 1] = byte(0.65 * specks[i] + 0.35 * rnd());
    data[i * 4 + 2] = byte(0.5 * clouds[0][i] + 0.32 * clouds[1][i] + 0.18 * clouds[2][i]); data[i * 4 + 3] = byte(0.5 + 0.3 * thread + 0.4 * (specks[i] - 0.5));
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

// ==================================================================== what every surface shares
/**
 * uAbyss, uDeep: far below the path everything melts into one dark colour, from the height uDeep.x on, within uDeep.y.
 * uPool: the light gathers around a point (x, y), reaches as far as z, and leaves the rest at w of its strength.
 */
export const shared = { uGrain: { value: null }, uAbyss: { value: new THREE.Vector3() }, uDeep: { value: new THREE.Vector2(-4, 5) }, uPool: { value: new THREE.Vector4(0, 0, 20, 1) } };
const DARK = new THREE.Color();
/** `linear`: the picture is still going to be treated (see post.js), so its colours are plain light. */
export const setAbyss = (hex, linear) => { const out = DARK.set(hex); if (!linear) out.convertLinearToSRGB(); shared.uAbyss.value.set(out.r, out.g, out.b); };

const GRAIN = /* glsl */`
  vec3 way = abs(vWay); float kind = floor(vStuff + 0.02), along = vStuff - kind;
  vec2 face = way.y > max(way.x, way.z) ? vSpot.xz : way.x > way.z ? vSpot.zy : vSpot.xy;
  vec2 run = along > 0.1 && !(along > 0.4 && way.x > way.y) ? face.yx : face;
  vec2 cut = way.y > max(way.x, way.z) ? face.yx : face;
  if (kind == 1.0) run.y += 0.16 * sin(run.x * 0.55 + run.y * 0.4) + 0.05 * sin(run.x * 1.7);
  vec4 g = texture2D(uGrain, kind == 1.0 ? run * vec2(0.06, 0.23) : kind == 2.0 ? cut * vec2(0.09, 0.74) : kind == 5.0 ? face.yx * vec2(0.35, 0.8) : face * 0.27);
  vec4 stain = texture2D(uGrain, face * 0.055 + 0.37); float tone, coarse, lift, metal = 0.0;
  if (kind == 1.0) { tone = mix(0.66, 1.26, g.r) * (0.86 + 0.28 * stain.b); coarse = 0.1 - 0.3 * g.r; lift = g.r * 0.035; }
  else if (kind == 2.0) { tone = mix(0.7, 1.08, smoothstep(0.25, 0.6, g.r)); coarse = 0.12; lift = g.r * 0.03; }
  else if (kind == 3.0) { tone = 0.9 + 0.2 * stain.b; coarse = -0.5 + 0.2 * g.r + 0.16 * stain.b; lift = 0.0; metal = 0.86; }
  else if (kind == 4.0) { tone = (0.8 + 0.4 * stain.b) * (0.97 + 0.06 * g.g); coarse = -0.18 + 0.26 * stain.b; lift = g.g * 0.0032; }
  else if (kind == 5.0) { tone = 0.72 + 0.56 * g.r; coarse = 0.1; lift = g.r * 0.05; }
  else if (kind == 6.0) { tone = 0.92 + 0.1 * stain.b + 0.06 * g.g; coarse = 0.14; lift = g.g * 0.006; }
  else { tone = 0.95 + 0.07 * stain.b + 0.02 * g.g; coarse = -0.1 + 0.26 * stain.b; lift = g.g * 0.0012; }
`;
const BUMP = /* glsl */`
  { vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), rx = cross(sy, normal), ry = cross(normal, sx); float det = dot(sx, rx); normal = normalize(abs(det) * normal - sign(det) * (dFdx(lift) * rx + dFdy(lift) * ry)); }
`;
/** Gives a material the abyss, the pool of light and, if it is one that takes light, the grain of what it is made of. */
export function surface(material) {
  const before = material.onBeforeCompile, lit = !!material.isMeshStandardMaterial;
  material.onBeforeCompile = (sh, r) => {
    before?.call(material, sh, r); shared.uGrain.value ||= drawGrain(); Object.assign(sh.uniforms, shared);
    const pass = 'varying float vStuff;\nvarying vec3 vSpot;\nvarying vec3 vWay;\nvarying vec3 vAt;\n';
    sh.vertexShader = `attribute float stuff;\n${pass}${sh.vertexShader}`.replace('#include <fog_vertex>', `#include <fog_vertex>
      vec4 spot = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        spot = instanceMatrix * spot;
      #endif
      vSpot = spot.xyz; vAt = (modelMatrix * spot).xyz; vStuff = stuff; vWay = ${lit ? 'objectNormal' : 'vec3(0.0)'};`);
    let f = `${pass}uniform sampler2D uGrain;\nuniform vec3 uAbyss;\nuniform vec2 uDeep;\nuniform vec4 uPool;\n${sh.fragmentShader}`;
    if (lit) f = f.replace('#include <color_fragment>', `#include <color_fragment>\n${GRAIN} diffuseColor.rgb *= tone;`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = clamp(roughnessFactor + coarse, 0.08, 1.0);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = max(metalnessFactor, metal);').replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${BUMP}`)
      .replace('#include <opaque_fragment>', 'vec2 off = (vAt.xy - uPool.xy) / uPool.z; outgoingLight *= mix(uPool.w, 1.0, exp(-dot(off, off)));\n#include <opaque_fragment>');
    sh.fragmentShader = f.replace('#include <fog_fragment>', '#include <fog_fragment>\n gl_FragColor.rgb = mix(gl_FragColor.rgb, uAbyss, smoothstep(0.0, 1.0, (uDeep.x - vAt.y) / uDeep.y));');
  };
  return material;
}

// ==================================================================== Caps' skin
/** Light goes a little way into him and comes out warmer, and the one from behind draws his edge: he stands out anywhere. */
/** uTrue: his own colour has to survive the light of each place, so part of its tint is taken back. */
export const skinned = { uTrue: { value: new THREE.Vector3(1, 1, 1) }, uEdge: { value: new THREE.Color('#bfe8ff') }, uEdgeFrom: { value: new THREE.Vector3(0.5, 0.6, -0.62) } };
export function skin(material, { soft = 0, edge = 1 } = {}) {
  material.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, skinned, { uSoft: { value: soft }, uEdgeBy: { value: edge } });
    sh.fragmentShader = `uniform vec3 uTrue;\nuniform vec3 uEdge;\nuniform vec3 uEdgeFrom;\nuniform float uSoft;\nuniform float uEdgeBy;\n${sh.fragmentShader}`.replace('#include <opaque_fragment>', /* glsl */`
      { float facing = clamp(dot(normal, geometryViewDir), 0.0, 1.0); vec3 from = normalize((viewMatrix * vec4(uEdgeFrom, 0.0)).xyz); outgoingLight *= uTrue;
        outgoingLight += uEdge * uEdgeBy * pow(1.0 - facing, 2.6) * smoothstep(-0.25, 0.7, dot(normal, from));
        #if NUM_DIR_LIGHTS > 0
          float into = dot(normal, directionalLights[0].direction), through = smoothstep(-0.75, 0.15, into) * (1.0 - smoothstep(0.05, 0.7, into));
          outgoingLight += diffuseColor.rgb * mix(vec3(1.0), vec3(1.0, 0.72, 0.5), 0.55) * directionalLights[0].color * through * uSoft;
        #endif
      }
      #include <opaque_fragment>`);
  };
  return material;
}

// ==================================================================== shadows
// Sharp where a thing touches its shadow and softer the further away it falls. First it looks for what is in the way,
// to know how far it is, and then it blurs in proportion. Every pixel turns the pattern, so there are no bands.
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace(/float getShadow\([\s\S]*?(?=vec2 cubeToUV)/, /* glsl */`
  float getShadow(sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord) {
    vec3 at = shadowCoord.xyz / shadowCoord.w; at.z += shadowBias;
    vec3 ax = dFdx(at), ay = dFdy(at); float area = ax.x * ay.y - ax.y * ay.x;
    vec2 tilt = abs(area) > 1e-12 ? clamp(vec2(ay.y * ax.z - ax.y * ay.z, ax.x * ay.z - ay.x * ax.z) / area, vec2(-1.2), vec2(1.2)) : vec2(0.0);
    float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853; vec2 px = 1.0 / shadowMapSize;
    float sum = 0.0, count = 0.0;
    for (int i = 0; i < 5; i++) {
      float k = float(i), a = k * 2.39996323 + turn; vec2 o = vec2(cos(a), sin(a)) * sqrt((k + 0.5) / 5.0) * shadowRadius * px;
      float d = unpackRGBAToDepth(texture2D(shadowMap, at.xy + o)); if (d < at.z + dot(o, tilt)) { sum += d; count += 1.0; }
    }
    float light = 1.0; bool inside = at.x > 0.0 && at.x < 1.0 && at.y > 0.0 && at.y < 1.0 && at.z < 1.0;
    if (inside && count > 0.5) { float reach = clamp((at.z - sum / count) * 59.0 * shadowRadius * 0.16, 1.1, shadowRadius); light = 0.0;
    for (int i = 0; i < 9; i++) {
      float k = float(i), a = k * 2.39996323 + turn; vec2 o = vec2(cos(a), sin(a)) * sqrt((k + 0.5) / 9.0) * reach * px;
      light += step(at.z + dot(o, tilt), unpackRGBAToDepth(texture2D(shadowMap, at.xy + o))) / 9.0;
    } }
    // the four pixels of each little square have tried different spots: they share what they have found
    vec2 odd = 0.5 - mod(floor(gl_FragCoord.xy), 2.0); light += dFdx(light) * odd.x; light += dFdy(light) * odd.y;
    return mix(1.0, clamp(light, 0.0, 1.0), shadowIntensity);
  }
  `);
