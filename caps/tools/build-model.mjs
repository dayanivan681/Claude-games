// Turns the 3D Builds export of Caps into models/caps.glb, with the moving parts as separate nodes, and writes
// js/caps-model.js: the same file as text, which is what the game loads (some hosts will not serve a .glb).
// node tools/build-model.mjs <caps-built.json> [models/caps.glb]
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const [, , src, out = fileURLToPath(new URL('../models/caps.glb', import.meta.url))] = process.argv;
if (!src) { console.error('usage: node tools/build-model.mjs <caps-built.json> [out.glb]'); process.exit(1); }
const built = JSON.parse(readFileSync(src, 'utf8'));

// The export is in mm with Z up and the face towards -Y. glTF wants metres, Y up and the face towards +Z.
const MM = 0.001;
const TILT = -Math.asin(0.10452846326765347);          // the key leans back 6 degrees on its press axis
const turn = (x, y, z) => [x, z, -y];
const NODES = {
  body:  { at: [0, 0, 0], parts: ['body'] },
  head:  { at: turn(0, -31, 40), parts: ['head', 'smile'] },
  eye_l: { at: turn(-13, -37, 71), parent: 'head', parts: ['left_eye'] },
  eye_r: { at: turn(13, -37, 71), parent: 'head', parts: ['right_eye'] },
  pupil_l: { at: turn(-13, -44.2, 71), parent: 'eye_l', parts: ['left_pupil'] },
  pupil_r: { at: turn(13, -44.2, 71), parent: 'eye_r', parts: ['right_pupil'] },
  shell: { at: turn(0, 15, 19), tilt: TILT, parts: ['key', 'arrow', 'bar'] },
};
const floats = b64 => { const b = Buffer.from(b64, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const ints = b64 => { const b = Buffer.from(b64, 'base64'); return new Uint32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const linear = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

const gltf = {
  asset: { version: '2.0', generator: 'caps/tools/build-model.mjs' },
  scene: 0, scenes: [{ name: 'Caps', nodes: [0] }],
  nodes: [{ name: 'caps', children: [] }], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [],
};
const chunks = []; let bytes = 0;
const view = (typed, target) => {
  const buf = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength), pad = (4 - (buf.length % 4)) % 4;
  gltf.bufferViews.push({ buffer: 0, byteOffset: bytes, byteLength: buf.length, target });
  chunks.push(buf, Buffer.alloc(pad)); bytes += buf.length + pad;
  return gltf.bufferViews.length - 1;
};
const materials = new Map();
const material = hex => {
  if (!materials.has(hex)) {
    const rgb = [1, 3, 5].map(i => linear(parseInt(hex.slice(i, i + 2), 16) / 255));
    gltf.materials.push({ name: hex, pbrMetallicRoughness: { baseColorFactor: [...rgb, 1], metallicFactor: 0, roughnessFactor: 0.55 } });
    materials.set(hex, gltf.materials.length - 1);
  }
  return materials.get(hex);
};

const index = {}; let triangles = 0;
for (const [name, node] of Object.entries(NODES)) {
  const primitives = [];
  for (const part of node.parts) {
    const body = built.bodies.find(b => b.id === `main.asm#${part}`), shape = built.shapes[body.shape], m = body.matrix;
    const P = floats(shape.positions), N = floats(shape.normals), I = ints(shape.indices);
    const pos = new Float32Array(P.length), nor = new Float32Array(N.length);
    const c = Math.cos(-(node.tilt || 0)), s = Math.sin(-(node.tilt || 0));
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < P.length; i += 3) {
      const place = (x, y, z, w) => turn(m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w);
      const p = place(P[i], P[i + 1], P[i + 2], 1).map((v, k) => v - node.at[k]), n = place(N[i], N[i + 1], N[i + 2], 0);
      const untilt = v => [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c];
      const q = untilt(p).map(v => v * MM), r = untilt(n);
      for (let k = 0; k < 3; k++) { pos[i + k] = q[k]; nor[i + k] = r[k]; lo[k] = Math.min(lo[k], pos[i + k]); hi[k] = Math.max(hi[k], pos[i + k]); }
    }
    const count = P.length / 3;
    const base = gltf.accessors.length;
    gltf.accessors.push(
      { bufferView: view(pos, 34962), componentType: 5126, count, type: 'VEC3', min: lo, max: hi },
      { bufferView: view(nor, 34962), componentType: 5126, count, type: 'VEC3' },
      { bufferView: view(count < 65536 ? new Uint16Array(I) : I, 34963), componentType: count < 65536 ? 5123 : 5125, count: I.length, type: 'SCALAR' });
    primitives.push({ attributes: { POSITION: base, NORMAL: base + 1 }, indices: base + 2, material: material(body.color) });
    triangles += I.length / 3;
  }
  gltf.meshes.push({ name, primitives });
  const from = node.parent ? NODES[node.parent].at : [0, 0, 0];
  const entry = { name, mesh: gltf.meshes.length - 1, translation: node.at.map((v, k) => (v - from[k]) * MM) };
  if (node.tilt) entry.rotation = [Math.sin(node.tilt / 2), 0, 0, Math.cos(node.tilt / 2)];
  gltf.nodes.push(entry); index[name] = gltf.nodes.length - 1;
  const parent = gltf.nodes[node.parent ? index[node.parent] : 0];
  (parent.children ||= []).push(index[name]);
}
gltf.buffers.push({ byteLength: bytes });

const pad = (buf, fill) => Buffer.concat([buf, Buffer.alloc((4 - (buf.length % 4)) % 4, fill)]);
const json = pad(Buffer.from(JSON.stringify(gltf)), 0x20), bin = Buffer.concat(chunks);
const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
const chunk = (type, data) => { const h = Buffer.alloc(8); h.writeUInt32LE(data.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, data]); };
const glb = Buffer.concat([head, chunk(0x4e4f534a, json), chunk(0x004e4942, bin)]);
writeFileSync(out, glb);
writeFileSync(fileURLToPath(new URL('../js/caps-model.js', import.meta.url)), `// Written by tools/build-model.mjs from models/caps.glb. Do not edit by hand.\nexport default '${glb.toString('base64')}';\n`);
console.log(`${out}: ${triangles} triangles, ${Math.round((28 + json.length + bin.length) / 1024)} KB, ${gltf.nodes.length} nodes`);
