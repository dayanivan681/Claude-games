// The light, the colours and the lens of each place: what a director of photography would write down.
import * as THREE from '../vendor/three.module.min.js';

/**
 * sun, power, from: the main light. rim: the one from behind. fill: a little of everything, from above and from below.
 * dust: what floats in the light. mote, spark: what he raises when he lands.
 * deep, sink: the colour everything melts into below, how far under the path that starts and how long it takes.
 * room: what is around and is seen in shiny things: [ceiling, walls, floor] and lamps [x, y, z, width, height, colour, strength].
 * grade: exposure; saturation; colour that the shadows lean to, and the lights; how dark the corners get and their colour.
 * shade: the colour of the corners where light hardly gets in. bloom: how much bright things spill. pool: reach and rest of the light around Caps.
 */
export const LOOKS = [
  { // La repisa: a library at night, a warm lamp in front and the moon behind
    sky: ['#5a2440', '#3a1730', '#1d0b1c'], fog: '#35142c', deep: '#1d0a1f', sink: [5, 11], near: 1.5, far: 34,
    sun: '#ffe0bd', power: 3.7, from: [-6.5, 12, 10], above: '#c79aa8', below: '#6a3a58', fill: 0.75, rim: '#8fb2ff', rimPower: 2.4, edge: '#9dbcff', dust: '#ffcf9e', mote: '#f0d2bd', spark: '#ffd9ac', trail: '#a7ecd2',
    room: { walls: ['#6b3a4e', '#3a1a30', '#170a18'], lamps: [[-6, 6, 6, 6, 4, '#ffd9b0', 5], [7, 4, -6, 4, 8, '#7ea4ff', 4], [-9, 1, -2, 2, 7, '#ff9a6a', 1.5]] },
    exposure: 1.05, sat: 1.08, cool: [0.05, 0.0, 0.1], warm: [1.05, 1.0, 0.93], corner: 0.62, veil: [0.3, 0.19, 0.38], shade: [0.2, 0.07, 0.16], bloom: 0.5, pool: [17, 0.62],
  },
  { // El escritorio: the blue hour outside, a lamp inside
    sky: ['#1d3160', '#36528c', '#6674a6'], fog: '#2c4579', deep: '#101a3a', sink: [4.5, 11], near: 2, far: 38,
    sun: '#ffe6c8', power: 3.6, from: [-5, 13, 9], above: '#a9bde8', below: '#4a5a8a', fill: 0.85, rim: '#ffb27a', rimPower: 1.9, edge: '#ffc59a', dust: '#ffe7bd', mote: '#dfe6f7', spark: '#ffe4bd', trail: '#a7ecd2',
    room: { walls: ['#5a77b4', '#2c4273', '#141f3d'], lamps: [[-6, 7, 5, 6, 4, '#ffe0b8', 5], [8, 3, -5, 6, 7, '#6f9bff', 2.6], [2, -4, 7, 8, 1.5, '#ffb277', 0.8]] },
    exposure: 1.08, sat: 1.05, cool: [0.0, 0.03, 0.11], warm: [1.04, 1.0, 0.94], corner: 0.6, veil: [0.3, 0.25, 0.36], shade: [0.08, 0.1, 0.22], bloom: 0.5, pool: [18, 0.62],
  },
  { // El teclado: the sun comes up behind the keys
    sky: ['#e8776f', '#ffb27e', '#d98f9a'], fog: '#f7a98a', deep: '#b9637c', sink: [3.4, 10], near: 4, far: 52,
    sun: '#fff0dc', power: 2.5, from: [-8, 11, 9], above: '#ffd9cc', below: '#c97f8a', fill: 0.8, rim: '#ffb45e', rimPower: 2.4, edge: '#ffdba8', dust: '#fff2d8', mote: '#fff3e6', spark: '#fff0cf', trail: '#c4f5e2',
    room: { walls: ['#e8a894', '#c97a72', '#8a4a58'], lamps: [[8, 3, -7, 7, 6, '#ffc878', 6], [-7, 7, 6, 6, 4, '#fff0da', 3]] },
    exposure: 0.92, sat: 1.1, cool: [0.03, 0.01, 0.05], warm: [1.03, 1.0, 0.95], corner: 0.78, veil: [0.6, 0.19, 0.08], shade: [0.42, 0.16, 0.2], bloom: 0.55, pool: [26, 0.86],
  },
  { // El taller: teal walls late at night, lamps that hang low, and the keys of light
    sky: ['#175258', '#0f3a42', '#07202a'], fog: '#124650', deep: '#07161f', sink: [5, 9], near: 1.5, far: 32,
    sun: '#ffe6c6', power: 3.6, from: [-6, 13, 10], above: '#a4d6cf', below: '#3a6064', fill: 0.75, rim: '#ffc67a', rimPower: 2.1, edge: '#ffd9a0', dust: '#ffe0a6', mote: '#dcebe2', spark: '#ffe2b0', trail: '#a7ecd2',
    room: { walls: ['#3f8488', '#1b4a50', '#0a2026'], lamps: [[-6, 7, 5, 6, 4, '#ffe2b8', 5], [7, 5, -5, 5, 5, '#ffb765', 3], [9, 0, 3, 2, 8, '#8f7bff', 1.4]] },
    exposure: 1.08, sat: 1.06, cool: [0.0, 0.05, 0.07], warm: [1.05, 1.0, 0.92], corner: 0.6, veil: [0.3, 0.24, 0.2], shade: [0.05, 0.14, 0.17], bloom: 0.55, pool: [17, 0.62],
  },
];

/** The room as shiny things see it, drawn once with real lamps in it. */
export function studio(renderer, { room }) {
  const scene = new THREE.Scene(), ball = new THREE.SphereGeometry(12, 32, 20), at = ball.attributes.position, colour = new Float32Array(at.count * 3), [top, side, floor] = room.walls.map(h => new THREE.Color(h)), c = new THREE.Color();
  for (let i = 0; i < at.count; i++) { const h = at.getY(i) / 12; c.copy(side).lerp(h > 0 ? top : floor, Math.min(1, Math.abs(h) * 1.5)); c.toArray(colour, i * 3); }
  ball.setAttribute('color', new THREE.BufferAttribute(colour, 3)); scene.add(new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  for (const [x, y, z, w, h, hex, power] of room.lamps) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(power), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); scene.add(m); }
  const maker = new THREE.PMREMGenerator(renderer), out = maker.fromScene(scene, 0.025, 0.1, 40); maker.dispose(); scene.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  return out.texture;
}
