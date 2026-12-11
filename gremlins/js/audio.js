'use strict';
// Synthesised sound effects and music (no audio files: works offline, tiny).

const Sound = (() => {
  let ctx = null, master, sfxG, musG, noiseBuf;
  const st = { music: true, sfx: true };
  const lastPlay = {};

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    // Without this, iOS mutes Web Audio whenever the ringer switch is on silent.
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* older iOS */ }
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6; comp.connect(master);
    sfxG = ctx.createGain(); sfxG.gain.value = st.sfx ? 0.55 : 0; sfxG.connect(comp);
    musG = ctx.createGain(); musG.gain.value = st.music ? 0.32 : 0; musG.connect(comp);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  function set(k, v) { st[k] = v; if (!ctx) return; if (k === 'sfx') sfxG.gain.value = v ? 0.55 : 0; if (k === 'music') musG.gain.value = v ? 0.32 : 0; }
  function suspend(on) { if (!ctx) return; if (on) ctx.suspend(); else ctx.resume(); }

  function throttle(name, ms) { const n = performance.now(); if (lastPlay[name] && n - lastPlay[name] < ms) return false; lastPlay[name] = n; return true; }

  function tone(freq, dur, type = 'square', vol = 0.2, slide = 0, out = sfxG, t0 = 0) {
    if (!ctx || (out === sfxG && !st.sfx)) return;
    const t = ctx.currentTime + t0, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol = 0.2, freq = 1200, type = 'lowpass', out = sfxG, t0 = 0, q = 0.8) {
    if (!ctx || (out === sfxG && !st.sfx)) return;
    const t = ctx.currentTime + t0, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }

  let gemCombo = 0, gemT = 0;
  const play = {
    hit() { if (throttle('hit', 45)) noise(0.05, 0.12, 2400, 'bandpass', sfxG, 0, 1.5); },
    kill() { if (throttle('kill', 40)) tone(520 + Math.random() * 160, 0.08, 'triangle', 0.13, 0.4); },
    gem() {
      if (!throttle('gem', 30)) return;
      const n = performance.now(); gemCombo = n - gemT < 350 ? Math.min(gemCombo + 1, 14) : 0; gemT = n;
      tone(880 * Math.pow(2, gemCombo / 12), 0.07, 'sine', 0.1);
    },
    coin() { tone(1320, 0.06, 'square', 0.07); tone(1760, 0.12, 'square', 0.07, 0, sfxG, 0.06); },
    shoot() { if (throttle('shoot', 70)) tone(340, 0.06, 'triangle', 0.06, 1.6); },
    throwIt() { if (throttle('throw', 90)) noise(0.1, 0.08, 900, 'bandpass', sfxG, 0, 2); },
    ding() { tone(1318, 0.5, 'sine', 0.13); tone(1046, 0.7, 'sine', 0.13, 0, sfxG, 0.16); },
    foam() { if (throttle('foam', 200)) noise(0.45, 0.12, 2800, 'highpass'); },
    boom() { noise(0.45, 0.35, 380); tone(110, 0.35, 'sine', 0.3, 0.4); },
    hurt() { tone(220, 0.18, 'sawtooth', 0.16, 0.5); noise(0.12, 0.12, 700); },
    level() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.16, 'square', 0.09, 0, sfxG, i * 0.07)); },
    chest() { [784, 988, 1175, 1568, 1976].forEach((f, i) => tone(f, 0.22, 'triangle', 0.1, 0, sfxG, i * 0.09)); },
    evo() { [392, 523, 659, 784, 1046, 1318].forEach((f, i) => { tone(f, 0.3, 'square', 0.07, 0, sfxG, i * 0.08); tone(f / 2, 0.3, 'triangle', 0.08, 0, sfxG, i * 0.08); }); },
    roar() { tone(90, 1.0, 'sawtooth', 0.25, 0.6); tone(95, 1.0, 'square', 0.12, 0.55); noise(0.9, 0.18, 500); },
    bossDie() { for (let i = 0; i < 6; i++) { noise(0.4, 0.3, 300 + i * 120, 'lowpass', sfxG, i * 0.12); } tone(220, 1.2, 'triangle', 0.2, 0.25); },
    door() { tone(440, 0.15, 'sine', 0.12); tone(660, 0.25, 'sine', 0.12, 0, sfxG, 0.12); },
    click() { tone(900, 0.04, 'square', 0.05); },
    alarm() { tone(660, 0.25, 'square', 0.07); tone(520, 0.25, 'square', 0.07, 0, sfxG, 0.25); },
    zap() { if (throttle('zap', 120)) tone(1800, 0.08, 'sawtooth', 0.05, 0.3); },
    thunder() { noise(1.4, 0.25, 220); },
    heal() { tone(660, 0.12, 'sine', 0.12); tone(990, 0.2, 'sine', 0.12, 0, sfxG, 0.08); },
  };

  // ---------- music: tiny step sequencer, one theme per zone
  const N = (n) => 440 * Math.pow(2, (n - 69) / 12);
  const THEMES = {
    title:     { bpm: 92, root: 50, scale: [0, 3, 5, 7, 10], prog: [0, 3, 4, 3], lead: [0, 2, 4, 2, 3, 1, 2, -1], drums: 0 },
    economica: { bpm: 122, root: 48, scale: [0, 2, 3, 5, 7, 8, 10], prog: [0, 5, 3, 4], lead: [0, 2, 4, 2, 5, 4, 2, 1], drums: 1 },
    cocina:    { bpm: 132, root: 50, scale: [0, 2, 4, 5, 7, 9, 10], prog: [0, 3, 4, 0], lead: [4, 2, 0, 2, 4, 4, 4, -1], drums: 2 },
    bodega:    { bpm: 110, root: 45, scale: [0, 1, 3, 5, 7, 8, 10], prog: [0, 0, 5, 4], lead: [0, -1, 1, -1, 2, 1, 0, -1], drums: 1 },
    ala:       { bpm: 140, root: 52, scale: [0, 2, 3, 5, 7, 8, 11], prog: [0, 5, 6, 4], lead: [0, 4, 2, 4, 6, 4, 5, 3], drums: 2 },
    cabina:    { bpm: 146, root: 47, scale: [0, 1, 3, 5, 6, 8, 10], prog: [0, 1, 0, 5], lead: [0, 2, 1, 3, 2, 4, 3, 1], drums: 2 },
    boss:      { bpm: 156, root: 45, scale: [0, 1, 3, 5, 7, 8, 10], prog: [0, 1, 5, 4], lead: [0, 0, 3, 0, 5, 4, 3, 1], drums: 3 },
    win:       { bpm: 100, root: 53, scale: [0, 2, 4, 5, 7, 9, 11], prog: [0, 5, 3, 4], lead: [2, 4, 6, 4, 5, 4, 2, 0], drums: 0 },
  };
  let cur = null, step = 0, nextT = 0, timer = null;
  function deg(th, d, oct = 0) { const sc = th.scale, L = sc.length; const o = Math.floor(d / L); const i = ((d % L) + L) % L; return th.root + sc[i] + 12 * (o + oct); }
  function sched() {
    if (!ctx || !cur) return;
    const th = THEMES[cur], sp = 60 / th.bpm / 4;
    while (nextT < ctx.currentTime + 0.12) {
      const s = step % 64, bar = Math.floor(s / 16), b = s % 16, ch = th.prog[bar];
      if (st.music) {
        // bass
        if (b % 4 === 0 || (th.drums >= 2 && b % 4 === 3)) tone(N(deg(th, ch, -1)), sp * 1.8, 'triangle', 0.32, 0, musG, nextT - ctx.currentTime);
        // arpeggio
        if (b % 2 === 0) { const a = [0, 2, 4, 2][(b / 2) % 4]; tone(N(deg(th, ch + a, 1)), sp * 1.2, 'square', 0.045, 0, musG, nextT - ctx.currentTime); }
        // lead every other loop for variation
        if (Math.floor(step / 64) % 2 === 1 && b % 4 === 0) { const l = th.lead[(bar * 4 + b / 4) % 8]; if (l >= 0) tone(N(deg(th, ch + l, 1)), sp * 3.4, 'sawtooth', 0.04, 0, musG, nextT - ctx.currentTime); }
        // drums
        if (th.drums) {
          if (b % 8 === 0 || (th.drums >= 3 && b % 8 === 6)) tone(130, 0.12, 'sine', 0.42, 0.35, musG, nextT - ctx.currentTime);
          if (b % 8 === 4) noise(0.12, 0.16, 1800, 'bandpass', musG, nextT - ctx.currentTime, 0.7);
          if (b % 2 === 0) noise(0.03, th.drums >= 2 ? 0.06 : 0.04, 7000, 'highpass', musG, nextT - ctx.currentTime);
        }
      }
      nextT += sp; step++;
    }
  }
  function music(name) {
    if (!ctx) return;
    if (name === cur) return;
    cur = name || null; step = 0; nextT = ctx.currentTime + 0.05;
    if (!timer) timer = setInterval(sched, 30);
  }
  return { init, set, play, music, suspend, st };
})();
