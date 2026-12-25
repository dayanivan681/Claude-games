// All the sound, made on the spot with Web Audio: no files. Keys click, springs boing, and three small loops
// of music in which the percussion is somebody typing.
let ctx = null, out, fxBus, musicBus, noiseBuffer;
const wants = { music: true, fx: true };

/** Browsers only allow sound after a touch or a key: call this from one. */
export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch { return; }
    if (navigator.audioSession) { try { navigator.audioSession.type = 'playback'; } catch { /* older Safari */ } }
    const squeeze = ctx.createDynamicsCompressor(); squeeze.threshold.value = -14; squeeze.ratio.value = 5; squeeze.release.value = 0.18;
    out = ctx.createGain(); out.gain.value = 1.65; out.connect(squeeze); squeeze.connect(ctx.destination);
    fxBus = ctx.createGain(); fxBus.gain.value = wants.fx ? 1 : 0; fxBus.connect(out);
    musicBus = ctx.createGain(); musicBus.gain.value = wants.music ? 0.5 : 0; musicBus.connect(out);
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noiseBuffer.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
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
/** The sound of a key: a thump from the board and a click from the plastic. */
function clack(vol = 0.25, pitch = 1, at = 0, bus = fxBus) { hiss({ at, len: 0.028, vol: vol * 0.9, f: 3400 * pitch, q: 1.4, bus }); hiss({ at: at + 0.004, len: 0.05, vol, f: 950 * pitch, q: 2.2, bus }); tone({ at, f: 210 * pitch, to: 120 * pitch, len: 0.05, vol: vol * 0.7, type: 'triangle', bus }); }

const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const hz = n => { const k = n.length === 3 ? (n[1] === '#' ? 1 : -1) : 0; return 440 * 2 ** ((NOTE[n[0]] + k + (+n[n.length - 1] + 1) * 12 - 69) / 12); };

const FX = {
  press: () => clack(0.3, 0.86),
  jump: (power = 0) => { clack(0.18, 1.25); tone({ f: 190 + 60 * power, to: 520 + 420 * power, len: 0.15 + 0.07 * power, type: 'triangle', vol: 0.19 }); tone({ f: 380 + 120 * power, to: 1040 + 840 * power, at: 0.012, len: 0.12 + 0.05 * power, vol: 0.06 }); },
  land: (hard = 5) => { const v = Math.min(0.26, 0.05 + hard * 0.012); tone({ f: 170, to: 65, len: 0.1, vol: v * 1.2 }); hiss({ len: 0.05, vol: v * 0.5, f: 500, q: 0.8 }); },
  bounce: () => { tone({ f: 130, to: 480, len: 0.22, type: 'triangle', vol: 0.26 }); tone({ f: 260, to: 900, at: 0.03, len: 0.2, vol: 0.12 }); hiss({ len: 0.06, vol: 0.1, f: 700 }); },
  bump: () => { tone({ f: 120, to: 70, len: 0.09, vol: 0.22 }); hiss({ len: 0.04, vol: 0.1, f: 900 }); },
  letter: (i = 0) => { const s = [['E5', 'G5', 'C6'], ['G5', 'B5', 'E6'], ['C6', 'E6', 'G6']][Math.min(2, i)]; s.forEach((n, k) => { tone({ f: hz(n), at: k * 0.065, len: 0.42, type: 'triangle', vol: 0.15 }); tone({ f: hz(n) * 2, at: k * 0.065, len: 0.25, vol: 0.05 }); }); clack(0.1, 1.6); },
  check: () => { clack(0.2, 1.1); tone({ f: hz('G5'), at: 0.04, len: 0.16, vol: 0.13 }); tone({ f: hz('D6'), at: 0.14, len: 0.3, vol: 0.13 }); },
  boost: () => { hiss({ len: 0.5, vol: 0.2, f: 500, to: 3800, q: 0.8 }); tone({ f: 220, to: 880, len: 0.32, type: 'sawtooth', vol: 0.09, cut: 1800 }); clack(0.2, 1); },
  sink: () => { clack(0.22, 0.7); tone({ f: 300, to: 190, at: 0.06, len: 0.2, type: 'square', vol: 0.035, cut: 900 }); },
  type: near => { clack(0.22 * near, 0.8 + Math.random() * 0.35); },
  stamp: near => { tone({ f: 105, to: 42, len: 0.2, vol: 0.5 * near }); hiss({ len: 0.09, vol: 0.25 * near, f: 420, q: 0.7 }); },
  fail: () => { tone({ f: 420, to: 110, len: 0.34, type: 'triangle', vol: 0.22 }); tone({ f: 300, to: 74, at: 0.07, len: 0.4, vol: 0.14 }); hiss({ len: 0.12, vol: 0.12, f: 900 }); },
  fizz: () => { hiss({ len: 0.5, vol: 0.16, f: 6200, kind: 'highpass' }); },
  paw: () => { tone({ f: 90, to: 45, len: 0.22, vol: 0.4 }); tone({ f: 620, to: 980, at: 0.12, len: 0.16, type: 'triangle', vol: 0.09 }); tone({ f: 980, to: 520, at: 0.28, len: 0.24, type: 'triangle', vol: 0.09 }); },
  win: () => { tone({ f: 130, to: 60, len: 0.18, vol: 0.28 }); clack(0.32, 0.6); ['C5', 'E5', 'G5', 'C6', 'E6'].forEach((n, i) => { tone({ f: hz(n), at: 0.1 + i * 0.085, len: 0.5, type: 'triangle', vol: 0.15 }); tone({ f: hz(n) / 2, at: 0.1 + i * 0.085, len: 0.3, vol: 0.08 }); }); ['C5', 'G5', 'C6'].forEach(n => tone({ f: hz(n), at: 0.62, len: 1.1, type: 'triangle', vol: 0.09 })); },
  home: () => { ['C4', 'G4', 'C5', 'E5', 'G5', 'B5', 'C6', 'E6', 'G6'].forEach((n, i) => { tone({ f: hz(n), at: i * 0.12, len: 1.4, type: 'triangle', vol: 0.12 }); clack(0.12, 0.8 + i * 0.06, i * 0.12); }); },
  tap: () => clack(0.3, 1.05), back: () => clack(0.28, 0.78),
  piano: (i = 0) => { const d = (3 - Math.floor(i / 10)) * 3 + (i % 10), f = 131 * 2 ** (Math.floor(d / 5) + [0, 2, 4, 7, 9][d % 5] / 12); tone({ f, len: 0.6, type: 'triangle', vol: 0.19 }); tone({ f: f * 2, len: 0.28, vol: 0.05 }); clack(0.16, 1.2); },
};
export function play(name, value) { if (ctx && ctx.state === 'running' && wants.fx) FX[name]?.(value); }

// ---- music: patterns of 16 steps; one letter of the melody per step, bars separated by spaces
const chords = { F: ['F3', 'A3', 'C4', 'E4'], Dm: ['D3', 'F3', 'A3', 'C4'], Gm: ['G3', 'Bb3', 'D4', 'F4'], C7: ['C3', 'E3', 'G3', 'Bb3'], Bb: ['Bb2', 'D3', 'F3', 'A3'], Am: ['A2', 'C3', 'E3', 'G3'], D: ['D3', 'F#3', 'A3', 'C4'], G: ['G2', 'B2', 'D3', 'F#3'], C: ['C3', 'E3', 'G3', 'B3'], Em: ['E3', 'G3', 'B3', 'D4'], Fm: ['F3', 'A3', 'C4', 'E4'], A7: ['A2', 'C#3', 'E3', 'G3'] };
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
    if (s.keys[i] === 'x') clack((i % 4 === 0 ? 0.075 : 0.045) * loud, 1.1 + ((step * 7) % 5) * 0.09, at, musicBus);
    if (i === 12 && bar % 4 === 3) { tone({ f: 2093, at, len: 0.5, vol: 0.03 * loud, bus: musicBus }); hiss({ at: at + beat * 2, len: 0.12, vol: 0.04 * loud, f: 2600, to: 1200, bus: musicBus }); }   // the bell and the carriage of a typewriter
    step++; nextAt += beat;
  }
}
