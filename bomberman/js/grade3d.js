// ================= Colour grading (WebGL · Three.js) =================
// The last touch of a film: every world leans its shadows towards one colour and its lights towards another, with a little more
// contrast. It goes into three.js's own tone mapping step, so the still board, the characters, the blocks and the bombs are all
// graded by the same few numbers and keep matching each other. Whatever is painted after that step (glows, fire) stays as it is.
import * as THREE from '../vendor/three.module.min.js';

export const GRADE = [new THREE.Vector3(1, 1, 1), new THREE.Vector3(1, 1, 1), new THREE.Vector3(0, 1, 0)];   // tint of the shadows, of the lights; contrast 0…1, saturation
const C = THREE.ShaderChunk;
C.tonemapping_pars_fragment += `
  uniform vec3 grade[3];
  vec3 graded(vec3 c) {
    c = clamp(c, 0.0, 1.0); float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = max(vec3(0.0), mix(vec3(l), c, grade[2].y)) * mix(grade[0], grade[1], smoothstep(0.02, 0.5, l));
    c = sqrt(min(c, vec3(1.0))); c = mix(c, c * c * (3.0 - 2.0 * c), grade[2].x); return c * c;
  }`;
C.tonemapping_fragment = C.tonemapping_fragment.replace('toneMapping( gl_FragColor.rgb )', 'graded( toneMapping( gl_FragColor.rgb ) )');
for (const k in THREE.ShaderLib) THREE.ShaderLib[k].uniforms.grade = { value: GRADE };   // materials copy the list, not the vectors in it: they all read the same numbers
export function setGrade(g) {   // { shadows: [r, g, b], lights: [r, g, b], contrast, saturation }
  const { shadows = [1, 1, 1], lights = [1, 1, 1], contrast = 0, saturation = 1 } = g || {}; GRADE[0].set(...shadows); GRADE[1].set(...lights); GRADE[2].set(contrast, saturation, 0);
}
