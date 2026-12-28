// ================= Sculpted characters: what bombers3d.js and enemies3d.js share (Three.js) =================
// A cast is an atlas (colour, normals and a finish: glow, roughness, metal) plus the meshes and bones baked in Blender
// (tools/clay.py). Each character is one skinned mesh, so one draw call, and all of them use the same shader.
//
// Model space: feet at y = 0, facing +z, its left side at +x. Bones ending in L have a mirrored R.
import * as THREE from '../vendor/three.module.min.js';
import { unpack } from './kit3d.js';

// Bones travel to the shader as uniforms, not in the texture three.js makes for each skeleton: rewriting a texture the
// graphics chip may still be reading makes a phone wait for the frame before, or cuts the drawing pass in two, once
// for every character and frame.
const BONES = 16;   // the most any of them has (tools/clay.py)
const SKIN = `#ifdef USE_SKINNING
  uniform mat4 bindMatrix; uniform mat4 bindMatrixInverse; uniform mat4 uBones[ ${BONES} ];
  mat4 getBoneMatrix( const in float i ) { return uBones[ int( i ) ]; }
#endif`;
const skin = sh => { sh.vertexShader = sh.vertexShader.replace('#include <skinning_pars_vertex>', SKIN); };
// The same bones, for the sun's shadow.
function shade(bones) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = sh => { sh.uniforms.uBones = bones; skin(sh); }; m.customProgramCacheKey = () => 'cast-shadow';
  return m;
}

// Loads ../models/<name>-{color,normal,finish}.webp and unpacks its kit ({ OBJS, DATA }). again: 0, or which new attempt
// this is, for the browser to ask the network anew (it never requests twice a module that failed to load).
export async function cast(name, module, again) {
  const files = new THREE.TextureLoader(), at = file => new URL(`../models/${file}${again ? '?again=' + again : ''}`, import.meta.url).href;
  const [kit, map, normalMap, finish] = await Promise.all([import(at(module)), ...['color', 'normal', 'finish'].map(k => files.loadAsync(at(`${name}-${k}.webp`)))]);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const geo = unpack(kit), inverses = {};
  for (const id in geo) geo[id].userData.keep = true;   // shared by every one of its kind

  // Baked colour, normals and finish; a glow that can pulse, a rim light so they stand out from the board, a coat of
  // varnish only where the surface is smooth, a coat of ice, a hem that can dissolve (spirits), heat (the dragon's
  // throat), and nothing drawn below the floor (the scorpion digs in).
  // L: { coat, rim, glow, op, fade }; bones: the uniform they come in
  function material(L, env, bones) {
    const m = new THREE.MeshPhysicalMaterial({ map, normalMap, roughnessMap: finish, metalnessMap: finish, roughness: 1, metalness: 1,
      clearcoat: Math.max(0.01, L.coat), clearcoatRoughness: 0.14, envMap: env, envMapIntensity: 0.85, transparent: !!L.op, opacity: L.op || 1 });
    const u = m.userData.u = { uGlow: { value: L.glow || 1 }, uRim: { value: new THREE.Color(L.rim).multiplyScalar(0.55) }, uFade: { value: new THREE.Vector2(...(L.fade || [-9, -8])) }, uIce: { value: 0 }, uHeat: { value: 0 }, uBones: bones };
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, u); skin(sh);
      sh.vertexShader = 'uniform vec2 uFade; varying float vFade; varying float vHigh;\n' + sh.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = smoothstep( uFade.x, uFade.y, position.y );')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvHigh = ( modelMatrix * vec4( transformed, 1.0 ) ).y;');
      sh.fragmentShader = 'uniform float uGlow; uniform float uIce; uniform float uHeat; uniform vec3 uRim; varying float vFade; varying float vHigh;\n' + sh.fragmentShader
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif ( vHigh < - 0.01 ) discard;')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = max( vec3( 0.0 ), mix( vec3( dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) ), diffuseColor.rgb, 1.22 ) ) * 0.70;\ndiffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.10, 0.44, 0.92 ) * ( 0.20 + 1.20 * sqrt( dot( diffuseColor.rgb, vec3( 0.3, 0.55, 0.15 ) ) ) ), uIce * 0.86 );')   // the board's bright exposure washes colours out
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * mix( vec3( 1.0 ), vec3( 1.7, 0.42, 0.05 ), uHeat ) * texelRoughness.r * uGlow;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.16, uIce );')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1.0 - smoothstep( 0.34, 0.60, roughnessFactor );')
        .replace('#include <opaque_fragment>', 'float rim = 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) );\noutgoingLight += ( uRim * rim * rim * rim + vec3( 0.28, 0.66, 1.05 ) * rim * rim * uIce ) * ( 0.3 + 0.7 * saturate( normal.y * 0.5 + 0.5 ) );\ndiffuseColor.a *= vFade;\n#include <opaque_fragment>');
    };
    m.customProgramCacheKey = () => 'cast';
    return m;
  }

  // One of them: { mesh, mat, b (its bones by name; each keeps where it rests in userData.at), u (the shader's knobs) }
  function rig(id, L, env) {
    const list = kit.OBJS[id].bones, bones = list.map(() => new THREE.Bone()), b = {};
    list.forEach(([name, up, x, y, z], i) => {
      const q = up < 0 ? [0, 0, 0] : list[up].slice(2), j = bones[i];
      j.position.set(x - q[0], y - q[1], z - q[2]); j.userData.at = j.position.clone(); j.userData.rest = new THREE.Vector3(x, y, z);
      if (up >= 0) bones[up].add(j); b[name] = j;
    });
    bones[0].updateMatrixWorld(true);
    if (!inverses[id]) inverses[id] = bones.map(j => j.matrixWorld.clone().invert());
    const skeleton = new THREE.Skeleton(bones, inverses[id]); skeleton.computeBoneTexture();   // (it moves the matrices to an array of its own; nothing ever uploads the texture)
    const pose = { value: skeleton.boneMatrices }, mat = material(L, env, pose), mesh = new THREE.SkinnedMesh(geo[id], mat);
    mesh.add(bones[0]); mesh.bind(skeleton, new THREE.Matrix4()); mesh.frustumCulled = false; mesh.customDepthMaterial = shade(pose);
    return { mesh, mat, b, u: mat.userData.u };
  }
  return { has: id => !!kit.OBJS[id], info: id => kit.OBJS[id], rig, textures: [map, normalMap, finish] };
}

// Moves a tail or a ribbon made of a chain of bones: the axis that lifts it, from where it points at rest.
const D = new THREE.Vector3();
export function lifter(b, names) {
  const c = names.map(n => b[n]); D.copy(c[c.length - 1].userData.rest).sub(c[0].userData.rest).setY(0).normalize();
  return { c, ax: new THREE.Vector3(-D.z, 0, D.x) };   // a positive turn about it raises the chain
}
