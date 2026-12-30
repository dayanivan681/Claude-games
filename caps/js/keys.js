// The sound of a mechanical key, worked out from the parts that hit each other. No recordings.
//
// A clicky key makes two noises each way, far enough apart for the ear to tell them: cl-ack. Going down, a small collar
// jumps past the leaf of the switch, the click, and 13 to 17 ms later the cap hits the bottom: a low body (the case and
// the desk) with a brighter one on top (the plastic). Coming back up, the collar jumps again and the stem hits the lid
// of the switch: shorter, lighter and higher. Each blow is a handful of modes, frequencies at which that part rings
// and dies in a few milliseconds, plus a dense crowd of them that the ear takes for noise.
// No DOM and no audio context here: sound.js turns these waves into something that plays.

export const RATE = 44100;

// [frequency in Hz, milliseconds until it is gone (-60 dB), how loud]
const CASE = [[176, 62, 0.5], [251, 66, 0.8], [366, 54, 1], [521, 46, 1], [748, 36, 0.86]];
const CAP = [[1050, 27, 0.78], [1490, 21, 0.7], [2130, 16, 0.54], [2960, 12, 0.4], [3910, 9, 0.27]];
const LID = [[430, 30, 0.34], [705, 28, 0.52], [1190, 23, 0.74], [1740, 18, 0.8], [2480, 14, 0.7], [3400, 11, 0.52], [4620, 8, 0.32]];
// the collar of a clicky switch and its leaf: next to no weight and very hard, so nearly all of it is above 2.5 kHz
const LEAF = [[2380, 12, 0.3], [3110, 12, 0.78], [4040, 10, 1], [5260, 8, 0.9], [6830, 6, 0.62], [8900, 4, 0.36]];
const LONG = [[98, 100, 0.55], [141, 104, 0.85], [205, 90, 1], [297, 76, 1], [428, 58, 0.96], [618, 44, 0.8], [890, 32, 0.58], [1280, 23, 0.4], [1870, 16, 0.27], [2720, 11, 0.16]];

/** The kinds of switch to choose from: how much it clicks, how long before the bottom (ms), how hard the parts are (ms of contact), its pitch, and how much of the very top is left. */
export const SWITCHES = {
  click: { tick: 1, gap: 13, touch: 0.21, pitch: 1.05, cap: 1.3, crowd: 0.62, body: 0.8, air: 0.9 },
  soft: { tick: 0, gap: 6.6, touch: 0.62, pitch: 0.94, cap: 0.62, crowd: 0.26, body: 1, air: 0.72 },
  deep: { tick: 0.05, gap: 6.6, touch: 0.5, pitch: 0.76, cap: 0.7, crowd: 0.34, body: 1, air: 0.72 },
};

function dice(seed) { let a = (seed * 2654435761) >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** What is left of a frequency when two things touch for `ms`: soft, long contacts have no highs. */
const contact = (f, ms) => { const u = 2 * f * ms / 1000; return Math.abs(u - 1) < 0.02 ? 0.785 : Math.abs(Math.cos(Math.PI * u / 2) / (1 - u * u)); };

/** Adds one mode to the wave: a sine that starts at once and dies away (`at` and `gone` in ms). */
function ring(wave, at, f, gone, loud, phase, rise = 10) {
  const from = Math.round(at / 1000 * RATE), n = Math.min(wave.length - from, Math.ceil(gone / 1000 * RATE * 1.15)), fall = Math.exp(-6.908 / (gone / 1000 * RATE)), w = 2 * Math.PI * f / RATE, c = 2 * Math.cos(w);
  let a = Math.sin(phase - w), b = Math.sin(phase), k = loud;
  for (let i = 0; i < n; i++) { wave[from + i] += b * k * (i < rise ? (i + 1) / rise : 1); const next = c * b - a; a = b; b = next; k *= fall; }
}
function blow(wave, rnd, at, modes, { loud = 1, touch = 0.3, pitch = 1, crowd = 0.4, from = 1000, to = 6500, count = 26, gone = [6, 15] }) {
  for (const [f, ms, a] of modes) ring(wave, at, f * pitch * (0.975 + rnd() * 0.05), ms * (0.9 + rnd() * 0.2), loud * a * contact(f * pitch, touch) * (0.78 + rnd() * 0.44), rnd() * 6.283);
  for (let i = 0; i < count; i++) { const f = from * (to / from) ** ((i + rnd()) / count); ring(wave, at + rnd() * 0.35, f * pitch, gone[0] + (gone[1] - gone[0]) * rnd(), loud * crowd * 0.42 * contact(f, touch * 0.7) * (0.4 + rnd()), rnd() * 6.283); }
}
/** The desk and the room answering: a few early echoes, each one duller. */
function room(wave, much) {
  const dry = wave.slice(); for (const [ms, g] of [[3.1, 0.2], [5.9, -0.16], [9.2, 0.12], [14.3, -0.08], [21.1, 0.055]]) { const d = Math.round(ms / 1000 * RATE); let low = 0; for (let i = d; i < wave.length; i++) { low += (dry[i - d] - low) * 0.42; wave[i] += low * g * much; } }
}
/** Rounds off the peaks, which makes it denser, and leaves the highest point at `top`. */
function finish(wave, top = 0.92, air = 0.72) {
  let most = 0, low = 0; for (let i = 0; i < wave.length; i++) { low += (wave[i] - low) * air; wave[i] = low; most = Math.max(most, Math.abs(low)); }
  const end = Math.round(RATE * 0.012); for (let i = 0; i < wave.length; i++) wave[i] = Math.tanh(1.7 * wave[i] / most) / Math.tanh(1.7) * top * Math.min(1, (wave.length - i) / end);
  return wave;
}

/**
 * One wave. what: 'down', 'up', 'long' (the space bar and Enter going down) or 'longup'. The same seed always gives the same key:
 * on a real keyboard no two of them sound alike, and each one always sounds like itself.
 */
export function keyWave(what, seed = 1, kind = 'click') {
  const k = SWITCHES[kind] || SWITCHES.click, rnd = dice(seed * 13 + { down: 1, up: 2, long: 3, longup: 4 }[what]), pitch = k.pitch * (0.955 + rnd() * 0.09), wave = new Float32Array(Math.round(RATE * (what === 'long' ? 0.2 : 0.13)));
  // one click: the collar lands, and a moment later settles
  const click = (at, loud) => { if (loud) for (const [ms, g] of [[0, 1], [1.2 + rnd() * 0.5, 0.5]]) { for (const [f, gone, a] of LEAF) ring(wave, at + ms, f * (0.96 + rnd() * 0.08), gone, loud * g * a * (0.8 + rnd() * 0.4), rnd() * 6.283, 3); blow(wave, rnd, at + ms, [], { loud: loud * g, touch: 0.04, crowd: 1, from: 3000, to: 11500, count: 28, gone: [1.6, 5] }); } };
  if (what === 'down') {
    const hit = k.gap + rnd() * (k.tick === 1 ? 4 : 2.6); click(0, k.tick);
    blow(wave, rnd, hit, CASE, { loud: k.body, touch: k.touch, pitch, crowd: 0, count: 0 }); blow(wave, rnd, hit, CAP, { loud: k.cap * k.body, touch: k.touch, pitch, crowd: k.crowd });
    room(wave, 1);
  } else if (what === 'up') {
    const lid = k.tick === 1 ? 6.5 + rnd() * 2.5 : 0; click(0, k.tick * 0.8);
    blow(wave, rnd, lid, LID, { loud: 0.9 * (0.5 + 0.5 * k.cap) * k.body, touch: k.touch * 0.55, pitch, crowd: k.crowd * 1.15, from: 1400, to: 7400, gone: [5, 11] });
    for (const f of [2210, 3480, 5130]) ring(wave, lid + 0.4, f * pitch * (0.98 + rnd() * 0.04), 74, 0.009, rnd() * 6.283);      // the spring, very far away
    room(wave, 0.8);
  } else {
    const down = what === 'long', hit = (down ? k.gap : 0) + (k.tick === 1 && !down ? 7 : 0.4); click(0, k.tick * (down ? 1.1 : 0.8));
    blow(wave, rnd, hit, down ? LONG : LONG.slice(3).map(([f, ms, a]) => [f * 1.35, ms * 0.6, a]), { loud: 1, touch: k.touch * (down ? 1.25 : 0.7), pitch: 0.6 + 0.4 * pitch, crowd: k.crowd * 0.75, from: 650, to: 4600, gone: [7, 17] });
    for (const [ms, g] of [[6.4, 0.2], [12.1, 0.13]]) blow(wave, rnd, hit + ms + rnd(), [], { loud: g, touch: 0.16, crowd: 1, from: 1500, to: 5200, count: 14, gone: [5, 12] });      // the wire that keeps a long key level
    room(wave, 1.3);
  }
  return finish(wave, what === 'up' || what === 'longup' ? 0.84 : 0.92, k.air);
}
