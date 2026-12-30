// All the sound, made on the spot with Web Audio: no files. Keys sound like those of a mechanical keyboard (keys.js),
// springs boing, and in the small loops of music the percussion is somebody typing.
import { keyWave, RATE, SWITCHES } from './keys.js';
let ctx = null, out, fxBus, musicBus, dip, noiseBuffer, missed = null;
const wants = { music: true, fx: true };

/** Browsers only allow sound after a touch or a key: call this from one. */
export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch { return; }
    if (navigator.audioSession) { try { navigator.audioSession.type = 'playback'; } catch { /* older Safari */ } }
    const squeeze = ctx.createDynamicsCompressor(); squeeze.threshold.value = -14; squeeze.ratio.value = 5; squeeze.release.value = 0.18;
    out = ctx.createGain(); out.gain.value = 1.65; out.connect(squeeze);
    // a key is all attack, faster than the compressor: the last stage rounds off what sticks out, so that nothing crackles
    const half = ctx.createGain(), round = ctx.createWaveShaper(); half.gain.value = 0.5; round.curve = Float32Array.from({ length: 1025 }, (_, i) => { const v = i / 256 - 2, a = Math.abs(v); return a < 0.72 ? v : Math.sign(v) * (0.72 + 0.25 * Math.tanh((a - 0.72) / 0.25)); });
    squeeze.connect(half); half.connect(round); round.connect(ctx.destination);
    fxBus = ctx.createGain(); fxBus.gain.value = wants.fx ? 1 : 0; fxBus.connect(out);
    musicBus = ctx.createGain(); musicBus.gain.value = wants.music ? 0.5 : 0; dip = ctx.createGain(); musicBus.connect(dip); dip.connect(out);
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noiseBuffer.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  // the very first touch comes before there can be any sound: what it asked for is played as soon as there is
  if (ctx.state !== 'running') ctx.resume().then(() => { const m = missed; missed = null; if (m && performance.now() - m.at < 350) play(m.name, m.value); }, () => {});
}
export function setSound(kind, on) { wants[kind] = on; if (!ctx) return; const bus = kind === 'fx' ? fxBus : musicBus; bus.gain.setTargetAtTime(on ? (kind === 'fx' ? 1 : 0.5) : 0, ctx.currentTime, 0.05); }
export function pauseSound(hidden) { if (!ctx) return; if (hidden) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {}); }

// ---- the two voices everything is built from
function tone({ f, to, at = 0, len = 0.2, type = 'sine', vol = 0.2, attack = 0.003, bus = fxBus, cut = 0, curve = 'exp' }) {
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
  if (to) { if (curve === 'exp') o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len); else o.frequency.linearRampToValueAtTime(to, t + len); }
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  if (cut) { const l = ctx.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = cut; o.connect(l); l.connect(g); } else o.connect(g);
  g.connect(bus); o.start(t); o.stop(t + len + 0.03);
}
function hiss({ at = 0, len = 0.08, vol = 0.2, f = 2000, q = 1, kind = 'bandpass', to = 0, bus = fxBus }) {
  const t = ctx.currentTime + at, n = ctx.createBufferSource(), l = ctx.createBiquadFilter(), g = ctx.createGain(); n.buffer = noiseBuffer; l.type = kind; l.frequency.setValueAtTime(f, t); if (to) l.frequency.exponentialRampToValueAtTime(to, t + len); l.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); n.connect(l); l.connect(g); g.connect(bus); n.start(t, Math.random() * 0.8, len + 0.02);
}

// ---- the keys: a few different ones of each sort, as on a real keyboard, for the switch chosen in the settings
const MANY = { down: 10, up: 10, long: 3, longup: 3 }, waves = {}, ready = {};
let kind = 'click', pressed = -9;
const wavesOf = what => (waves[`${kind} ${what}`] ||= Array.from({ length: MANY[what] }, (_, i) => keyWave(what, i + 1, kind)));
const buffersOf = what => (ready[`${kind} ${what}`] ||= wavesOf(what).map(d => { const b = ctx.createBuffer(1, d.length, RATE); b.copyToChannel(d, 0); return b; }));
/** Which switch the keys have. Works their waves out at once, so that the first press does not have to wait. */
export function setKeys(name) { kind = SWITCHES[name] ? name : 'click'; for (const what in MANY) wavesOf(what); }
/** A key going down or coming up. `voice` says which one of the keyboard; without it, any. `side` goes from -1 (left) to 1. */
function key(what, { vol = 0.5, at = 0, voice = Math.floor(Math.random() * 99), pitch = 1, side = 0, bus = fxBus } = {}) {
  const list = buffersOf(what), t = ctx.currentTime + at, b = ctx.createBufferSource(), g = ctx.createGain(); b.buffer = list[Math.abs(voice) % list.length];
  b.playbackRate.value = pitch * (0.985 + Math.random() * 0.03); g.gain.value = vol * (0.92 + Math.random() * 0.16); b.connect(g);
  if (side && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-0.7, Math.min(0.7, side * 0.7)); g.connect(p); p.connect(bus); } else g.connect(bus);
  b.start(t);
}
/** The music steps back for a moment, so that the click of his key is heard over it whatever is playing. */
function makeWay(to = 0.5, len = 0.06) { const t = ctx.currentTime, g = dip.gain; g.cancelScheduledValues(t); g.setTargetAtTime(to, t, 0.002); g.setTargetAtTime(1, t + len, 0.05); }
/** Down and up again. */
const stroke = (o = {}, gap = 0.085) => { key('down', o); key('up', { ...o, vol: (o.vol ?? 0.5) * 0.75, at: (o.at || 0) + gap }); };

const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const hz = n => { const k = n.length === 3 ? (n[1] === '#' ? 1 : -1) : 0; return 440 * 2 ** ((NOTE[n[0]] + k + (+n[n.length - 1] + 1) * 12 - 69) / 12); };

const FX = {
  // the game's one button is the key on his back: always the same one
  press: () => { makeWay(); key('down', { vol: 0.82, voice: 2 }); },
  up: () => { makeWay(0.6); key('up', { vol: 0.74, voice: 2 }); },
  jump: (power = 0) => { tone({ f: 190 + 60 * power, to: 520 + 420 * power, len: 0.15 + 0.07 * power, type: 'triangle', vol: 0.15 }); tone({ f: 380 + 120 * power, to: 1040 + 840 * power, at: 0.012, len: 0.12 + 0.05 * power, vol: 0.05 }); },
  // keys he walks on, and keys somebody else is typing: each one has its own voice
  tread: ({ voice, side, hard = 0, up }) => key(up ? 'up' : 'down', { vol: up ? 0.16 : 0.27 + Math.min(0.28, hard * 0.024), voice, side }),
  type: ({ near, voice, side, up }) => key(up ? 'up' : 'down', { vol: (up ? 0.36 : 0.52) * near, voice, side, pitch: 0.9 }),
  /** The keys of light change over: a small relay, and a note for each kind. */
  swap: moon => { key('down', { vol: 0.13, voice: moon ? 4 : 9, pitch: 1.55 }); tone({ f: moon ? 587 : 880, at: 0.012, len: 0.2, type: 'triangle', vol: 0.055 }); tone({ f: moon ? 1174 : 1760, at: 0.012, len: 0.1, vol: 0.02 }); },
  land: (hard = 5) => { const v = Math.min(0.26, 0.05 + hard * 0.012); tone({ f: 170, to: 65, len: 0.1, vol: v * 1.2 }); hiss({ len: 0.05, vol: v * 0.5, f: 500, q: 0.8 }); },
  bounce: () => { tone({ f: 130, to: 480, len: 0.22, type: 'triangle', vol: 0.26 }); tone({ f: 260, to: 900, at: 0.03, len: 0.2, vol: 0.12 }); hiss({ len: 0.06, vol: 0.1, f: 700 }); },
  bump: () => { tone({ f: 120, to: 70, len: 0.09, vol: 0.22 }); hiss({ len: 0.04, vol: 0.1, f: 900 }); },
  letter: (i = 0) => { const s = [['E5', 'G5', 'C6'], ['G5', 'B5', 'E6'], ['C6', 'E6', 'G6']][Math.min(2, i)]; s.forEach((n, k) => { tone({ f: hz(n), at: k * 0.065, len: 0.42, type: 'triangle', vol: 0.15 }); tone({ f: hz(n) * 2, at: k * 0.065, len: 0.25, vol: 0.05 }); }); key('up', { vol: 0.3, pitch: 1.2 }); },
  check: () => { stroke({ vol: 0.42 }, 0.07); tone({ f: hz('G5'), at: 0.04, len: 0.16, vol: 0.13 }); tone({ f: hz('D6'), at: 0.14, len: 0.3, vol: 0.13 }); },
  /** The tutorial: something new to read, and something well done. */
  hint: () => { tone({ f: 740, len: 0.09, type: 'triangle', vol: 0.05 }); tone({ f: 988, at: 0.06, len: 0.14, type: 'triangle', vol: 0.05 }); },
  good: (i = 1) => { stroke({ vol: 0.4, voice: i + 2 }, 0.07); ['G5', 'C6', 'E6'].forEach((n, k) => tone({ f: hz(n), at: 0.03 + k * 0.07, len: 0.36, type: 'triangle', vol: 0.12 })); },
  boost: () => { hiss({ len: 0.5, vol: 0.2, f: 500, to: 3800, q: 0.8 }); tone({ f: 220, to: 880, len: 0.32, type: 'sawtooth', vol: 0.09, cut: 1800 }); key('long', { vol: 0.5, pitch: 1.15 }); },
  sink: () => { key('down', { vol: 0.5, pitch: 0.82 }); tone({ f: 300, to: 190, at: 0.06, len: 0.2, type: 'square', vol: 0.035, cut: 900 }); },
  stamp: near => { tone({ f: 105, to: 42, len: 0.2, vol: 0.5 * near }); hiss({ len: 0.09, vol: 0.25 * near, f: 420, q: 0.7 }); },
  fail: () => { tone({ f: 420, to: 110, len: 0.34, type: 'triangle', vol: 0.22 }); tone({ f: 300, to: 74, at: 0.07, len: 0.4, vol: 0.14 }); hiss({ len: 0.12, vol: 0.12, f: 900 }); },
  fizz: () => { hiss({ len: 0.5, vol: 0.16, f: 6200, kind: 'highpass' }); },
  paw: () => { tone({ f: 90, to: 45, len: 0.22, vol: 0.4 }); tone({ f: 620, to: 980, at: 0.12, len: 0.16, type: 'triangle', vol: 0.09 }); tone({ f: 980, to: 520, at: 0.28, len: 0.24, type: 'triangle', vol: 0.09 }); },
  win: () => { tone({ f: 130, to: 60, len: 0.18, vol: 0.2 }); key('long', { vol: 0.85 }); key('longup', { vol: 0.5, at: 0.3 }); ['C5', 'E5', 'G5', 'C6', 'E6'].forEach((n, i) => { tone({ f: hz(n), at: 0.1 + i * 0.085, len: 0.5, type: 'triangle', vol: 0.15 }); tone({ f: hz(n) / 2, at: 0.1 + i * 0.085, len: 0.3, vol: 0.08 }); }); ['C5', 'G5', 'C6'].forEach(n => tone({ f: hz(n), at: 0.62, len: 1.1, type: 'triangle', vol: 0.09 })); },
  home: () => { ['C4', 'G4', 'C5', 'E5', 'G5', 'B5', 'C6', 'E6', 'G6'].forEach((n, i) => { tone({ f: hz(n), at: i * 0.12, len: 1.4, type: 'triangle', vol: 0.12 }); stroke({ vol: 0.36, voice: i, at: i * 0.12 }, 0.07); }); },
  // buttons are keys too: down with the finger, up when it lets go. Without a finger (a keyboard, the first touch of all), both at once
  down: (voice = 5) => { pressed = ctx.currentTime; key('down', { vol: 0.74, voice }); },
  tap: () => { if (ctx.currentTime - pressed < 8) key('up', { vol: 0.64, voice: 5 }); else stroke({ vol: 0.74, voice: 5 }); pressed = -9; },
  back: () => FX.tap(),
  /** A few keys and the space bar, to hear the switch that has just been chosen. */
  sample: () => { pressed = -9; [[0, 3], [0.12, 7], [0.21, 1], [0.34, 8]].forEach(([at, voice]) => stroke({ vol: 0.74, voice, at }, 0.065)); key('long', { vol: 0.8, at: 0.5 }); key('longup', { vol: 0.56, at: 0.6 }); },
  // keys that also give a note: the four of the title, and the rescued ones on the map
  note: (i = 0) => { stroke({ vol: 0.6, voice: i + 6 }, 0.11); FX.piano(6 + i * 2); },
  pluck: ({ i, up }) => { if (up) key('up', { vol: 0.56, voice: i }); else { key('down', { vol: 0.68, voice: i }); FX.piano(i); } },
  /** d counts steps of a scale of five notes, from low to high. */
  piano: (d = 0) => { const f = 131 * 2 ** (Math.floor(d / 5) + [0, 2, 4, 7, 9][d % 5] / 12); tone({ f, len: 0.6, type: 'triangle', vol: 0.19 }); tone({ f: f * 2, len: 0.28, vol: 0.05 }); },
};
export function play(name, value) { if (!ctx || !wants.fx) return; if (ctx.state === 'running') FX[name]?.(value); else missed = { name, value, at: performance.now() }; }

// ---- music: patterns of 16 steps; one letter of the melody per step, bars separated by spaces
const chords = { G7: ['G2', 'B2', 'D3', 'F3'], F: ['F3', 'A3', 'C4', 'E4'], Dm: ['D3', 'F3', 'A3', 'C4'], Gm: ['G3', 'Bb3', 'D4', 'F4'], C7: ['C3', 'E3', 'G3', 'Bb3'], Bb: ['Bb2', 'D3', 'F3', 'A3'], Am: ['A2', 'C3', 'E3', 'G3'], D: ['D3', 'F#3', 'A3', 'C4'], G: ['G2', 'B2', 'D3', 'F#3'], C: ['C3', 'E3', 'G3', 'B3'], Em: ['E3', 'G3', 'B3', 'D4'], Fm: ['F3', 'A3', 'C4', 'E4'], A7: ['A2', 'C#3', 'E3', 'G3'] };
const SONGS = {
  shelf: { bpm: 90, swing: 0.16, chords: ['F', 'Dm', 'Gm', 'C7', 'F', 'Dm', 'Bb', 'C7'],
    tune: ['A4 . . C5 . . D5 . C5 . . A4 . . . .', 'F4 . . A4 . . C5 . A4 . . . . . . .', 'Bb4 . . D5 . . F5 . D5 . . Bb4 . . . .', 'G4 . . Bb4 . . C5 . E5 . . . . . . .', 'F5 . . E5 . . C5 . A4 . . C5 . . . .', 'D5 . . C5 . . A4 . F4 . . . . . . .', 'D5 . . F5 . . D5 . Bb4 . . D5 . . . .', 'C5 . . Bb4 . . G4 . C5 . . . . . . .'],
    keys: 'x..x..x.x..x.xx.', kick: 'x.......x..x....', bass: 'x..x....x...x...' },
  desk: { bpm: 102, swing: 0.08, chords: ['Am', 'D', 'G', 'C', 'Am', 'D', 'Em', 'Em'],
    tune: ['E5 . D5 . C5 . . A4 . . C5 . . . . .', 'F#5 . E5 . D5 . . A4 . . D5 . . . . .', 'B4 . . D5 . . G5 . F#5 . D5 . . . . .', 'E5 . . G4 . . C5 . E5 . . . . . . .', 'A5 . G5 . E5 . . C5 . . E5 . . . . .', 'F#5 . . A5 . . F#5 . D5 . . . . . . .', 'G5 . . F#5 . . E5 . B4 . . D5 . . . .', 'E5 . . . . . B4 . E5 . . . . . . .'],
    keys: 'x.x.xx.xx.x.x.xx', kick: 'x...x...x...x...', bass: 'x..x..x.x..x..x.' },
  keys: { bpm: 114, swing: 0, chords: ['C', 'G', 'Am', 'F', 'C', 'G', 'F', 'G'],
    tune: ['G5 . E5 . C5 . E5 . G5 . . . A5 . G5 .', 'D5 . . B4 . . D5 . G5 . . . . . . .', 'E5 . C5 . A4 . C5 . E5 . . . G5 . E5 .', 'A5 . . G5 . . F5 . C5 . . . . . . .', 'G5 . E5 . C5 . E5 . C6 . . . B5 . G5 .', 'D5 . . G5 . . B5 . G5 . . . . . . .', 'A5 . . C6 . . A5 . F5 . . A5 . . . .', 'G5 . . F5 . . D5 . G5 . . . . . . .'],
    keys: 'x.xxx.x.x.xxx.xx', kick: 'x...x...x...x.x.', bass: 'x.x..x.xx.x..x.x' },
  shop: { bpm: 106, swing: 0.1, chords: ['Dm', 'G7', 'Dm', 'G7', 'Bb', 'F', 'Gm', 'A7'],
    tune: ['D5 . . F5 . . A5 . G5 . F5 . D5 . . .', 'G5 . . F5 . . D5 . B4 . . . . . . .', 'D5 . . F5 . . A5 . C6 . . A5 . . G5 .', 'B5 . . G5 . . F5 . D5 . . . . . . .', 'F5 . . D5 . . Bb5 . A5 . . F5 . . . .', 'A5 . . G5 . . F5 . C5 . . . . . . .', 'Bb5 . . A5 . . G5 . D5 . . G5 . . . .', 'E5 . . G5 . . E5 . C#5 . . . . . . .'],
    keys: 'x.xxx.x.x.xx.xxx', kick: 'x.....x.x.....x.', bass: 'x..x..x.x.....x.' },
  cat: { bpm: 128, swing: 0, chords: ['Dm', 'Dm', 'Bb', 'A7', 'Dm', 'Gm', 'Bb', 'A7'],
    tune: ['D5 . . F5 . . D5 . A4 . . D5 . . F5 .', 'E5 . . D5 . . A4 . . . . . . . . .', 'D5 . . F5 . . Bb5 . A5 . . F5 . . D5 .', 'C#5 . . E5 . . A5 . . . . . . . . .', 'D5 . . F5 . . A5 . D6 . . A5 . . F5 .', 'G5 . . Bb5 . . G5 . D5 . . . . . . .', 'F5 . . D5 . . Bb4 . D5 . . F5 . . . .', 'E5 . . C#5 . . E5 . A4 . . . . . . .'],
    keys: 'xxx.xxx.xxx.xxxx', kick: 'x..xx...x..xx.x.', bass: 'x.xxx.xxx.xxx.xx' },
};
let song = null, step = 0, nextAt = 0, timer = 0, hush = 1;
/** Starts a loop, or null for silence. The same song goes on where it was. */
export function music(name) {
  if (song === name) return; song = name; step = 0; if (ctx) nextAt = ctx.currentTime + 0.08;
  clearInterval(timer); if (name) timer = setInterval(schedule, 40);
}
/** Quieter while a menu is open. */
export function duckMusic(on) { hush = on ? 0.42 : 1; }
function schedule() {
  if (!ctx || ctx.state !== 'running' || !song || !wants.music) { if (ctx) nextAt = ctx.currentTime + 0.08; return; }
  const s = SONGS[song], beat = 60 / s.bpm / 4; if (nextAt < ctx.currentTime - 0.3) nextAt = ctx.currentTime + 0.05;
  while (nextAt < ctx.currentTime + 0.18) {
    const bar = Math.floor(step / 16) % s.chords.length, i = step % 16, round = Math.floor(step / (16 * s.chords.length)), at = nextAt - ctx.currentTime + (i % 2 ? beat * s.swing * 2 : 0), chord = chords[s.chords[bar]], loud = hush * 0.85;
    s.notes ||= s.tune.map(b => b.split(' ')); const n = s.notes[bar][i];
    if (n !== '.' && round % 3 !== 2) { tone({ f: hz(n), at, len: 0.5, type: 'triangle', vol: 0.15 * loud, bus: musicBus, cut: 2600 }); tone({ f: hz(n) * 2, at, len: 0.18, vol: 0.035 * loud, bus: musicBus }); }
    if (i % 4 === 2 || (round % 3 === 2 && i % 2 === 0)) { const c = chord[(i / 2 + bar) % 4 | 0]; tone({ f: hz(c) * 2, at, len: 0.3, type: 'triangle', vol: 0.055 * loud, bus: musicBus, cut: 1500 }); }
    if (i === 0) for (const c of chord.slice(1)) tone({ f: hz(c), at, len: beat * 15, type: 'sine', vol: 0.035 * loud, attack: 0.12, bus: musicBus });
    if (s.bass[i] === 'x') tone({ f: hz(chord[i === 8 || i === 11 ? 2 : 0]) / 2, at, len: 0.24, type: 'triangle', vol: 0.26 * loud, bus: musicBus, cut: 700 });
    if (s.kick[i] === 'x') tone({ f: 125, to: 46, at, len: 0.13, vol: 0.3 * loud, bus: musicBus });
    if (s.keys[i] === 'x') key(i % 4 === 3 ? 'up' : 'down', { vol: (i % 4 === 0 ? 0.24 : 0.15) * loud, voice: step * 7, pitch: 1.06, side: ((step * 5) % 7) / 6 - 0.5, at, bus: musicBus });
    if (i === 12 && bar % 4 === 3) { tone({ f: 2093, at, len: 0.5, vol: 0.03 * loud, bus: musicBus }); hiss({ at: at + beat * 2, len: 0.12, vol: 0.04 * loud, f: 2600, to: 1200, bus: musicBus }); }   // the bell and the carriage of a typewriter
    step++; nextAt += beat;
  }
}
