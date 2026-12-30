// The game: one button and a level for each function key. This file joins the rules (physics.js), the picture (scene.js, hero.js),
// the sound and the menus, and keeps what has been won.
import { TICK, EV, spawn, step, preview } from './physics.js';
import { buildLevel, levelInfo, HOME, LEVEL_LIST, TOUR, WORLDS } from './levels.js';
import { Stage, groundAt } from './scene.js';
import { Hero, loadCaps } from './hero.js';
import { Title } from './title.js';
import { Coach } from './tutorial.js';
import { glyphSVG, lettering } from './glyphs.js';
import * as sound from './sound.js';

const $ = id => document.getElementById(id), LAST = LEVEL_LIST.length - 1;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// ---------------------------------------------------------------- what is remembered
const SAVE = 'caps.save';
const save = { done: {}, opts: { music: true, fx: true, buzz: true, guide: true, keys: 'click' }, last: 0, over: false, tour: false };
try { const old = JSON.parse(localStorage.getItem(SAVE) || 'null'); if (old) { Object.assign(save, old, { opts: { ...save.opts, ...old.opts }, done: { ...old.done } }); } } catch { /* private window: it just will not remember */ }
const keep = () => { try { localStorage.setItem(SAVE, JSON.stringify(save)); } catch { /* same */ } };
const open = n => n === 0 || !!save.done[n - 1] || !!save.done[n];
/** What the big button of the title opens: the tutorial, until it has been seen or skipped once. */
const upNext = () => (save.tour ? nextLevel() : TOUR);
const nextLevel = () => { const n = LEVEL_LIST.findIndex(l => !save.done[l.n]); return n < 0 ? LAST : n; };
// up to the level where he gets home the lost keys are letters and numbers; after it, signs
const LETTERS = LEVEL_LIST.slice(0, HOME + 1), SIGNS = LEVEL_LIST.slice(HOME + 1);
const rescued = list => list.reduce((n, l) => n + [1, 2, 4].filter(b => save.done[l.n]?.mask & b).length, 0), missing = list => list.length * 3 - rescued(list);
const time = t => { const m = Math.floor(t / 60), s = t - m * 60; return m ? `${m}:${s.toFixed(1).padStart(4, '0')}` : `${s.toFixed(1)} s`; };

// ---------------------------------------------------------------- the state of the game
const game = { mode: 'load', n: 0, w: null, s: null, before: { x: 0, y: 0 }, acc: 0, mask: 0, fresh: 0, tries: 1, clock: 0, wait: 0, deadFor: 0, wonFor: 0, jolt: 0, fallV: 0, fallY: 0, spot: null, tip: '', shown: -1, busy: false };
let stage, hero, title = null, coach = null;

// ---------------------------------------------------------------- one button
const held = new Set(), queue = [];
const holding = () => held.size > 0;
function press(id) { sound.unlock(); if (!held.size) { queue.push(true); if (game.mode === 'title' || game.mode === 'play') { sound.play('press'); buzz(6); } if (game.mode === 'title') { title?.press(true); $('titlehint').classList.toggle('off', (title?.jumps || 0) > 1); } } held.add(id); }
function release(id) { if (held.delete(id) && !held.size) { queue.push(false); if (game.mode === 'title' || game.mode === 'play') sound.play('up'); if (game.mode === 'title') title?.press(false); } }
function letGo() { if (held.size) { held.clear(); queue.push(false); title?.press(false); } }
const onControl = e => e.target.closest?.('button, input, label, .plate, .panel');

addEventListener('pointerdown', e => { if (e.button > 0 || onControl(e)) { sound.unlock(); if (!(e.button > 0) && e.target.closest('button:not([disabled]), .toggles > label') && !e.target.closest('#board')) sound.play('down'); return; } e.preventDefault(); press(`p${e.pointerId}`); }, { passive: false });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => release(`p${e.pointerId}`));
for (const t of ['pointerup', 'touchend', 'click']) addEventListener(t, () => sound.unlock(), { passive: true });   // iPhones let sound start when the finger goes up
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('touchmove', e => { if (!onControl(e) || !e.target.closest('.panel, #card')) e.preventDefault(); }, { passive: false });
addEventListener('dblclick', e => e.preventDefault());
const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab', 'Fn', 'Dead', 'AltGraph', 'ContextMenu']);
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || MODIFIERS.has(e.key) || /^F\d+$/.test(e.key)) { if (e.key === 'CapsLock' && !e.repeat && (game.mode === 'title' || game.mode === 'play')) { press('caps'); setTimeout(() => release('caps'), 260); } return; }
  if (e.key === 'Escape' || ((e.key === 'p' || e.key === 'P') && game.mode === 'play')) { e.preventDefault(); if (!e.repeat) escape(); return; }
  if (game.mode === 'play' && (e.key === 'r' || e.key === 'R')) { if (!e.repeat) respawn(true); return; }
  const onButton = document.activeElement?.matches?.('button, input');
  if (game.mode === 'title' && e.key === 'Enter' && !onButton) { if (!e.repeat) $('go').click(); return; }
  if (game.mode === 'title' && onButton && (e.key === ' ' || e.key === 'Enter')) return;
  if (game.mode !== 'title' && game.mode !== 'play') return;
  e.preventDefault(); if (!e.repeat) press(`k${e.code}`);
});
addEventListener('keyup', e => release(`k${e.code}`));
addEventListener('blur', letGo);
document.addEventListener('visibilitychange', () => { letGo(); sound.pauseSound(document.hidden); if (document.hidden && game.mode === 'play') pause(); });
// a gamepad: any face button plays, Start pauses
let padWas = 0, padStart = false, noPads = !navigator.getGamepads;
function pads() {
  if (noPads) return; let list, on = 0, start = false;
  try { list = navigator.getGamepads(); } catch { noPads = true; return; }     // a page inside a frame may not be allowed to look
  for (const p of list) if (p) { if ([0, 1, 2, 3, 4, 5, 6, 7].some(i => p.buttons[i]?.pressed)) on = 1; if (p.buttons[9]?.pressed) start = true; }
  if (on !== padWas) { if (game.mode === 'title' || game.mode === 'play') { if (on) press('pad'); else release('pad'); } else if (on) (document.activeElement?.matches?.('button') ? document.activeElement : document.querySelector('#card:not([hidden]) .key, #map:not([hidden]) .next'))?.click(); padWas = on; }
  if (start && !padStart) { if (game.mode === 'title') $('go').click(); else escape(); } padStart = start;
}

/** A small tap you can feel. iPhones have no vibration for web pages, but a switch that flips gives one. */
function buzz(ms) { if (!save.opts.buzz || navigator.userActivation?.hasBeenActive === false) return; if (navigator.vibrate) { try { navigator.vibrate(ms); } catch { /* not allowed yet */ } } else $('buzz').click(); }

// ---------------------------------------------------------------- moving between screens
function show(...ids) { for (const el of document.querySelectorAll('.screen')) el.hidden = !ids.includes(el.id); }
const wait = ms => new Promise(r => setTimeout(r, ms));
async function curtain(fn) { if (game.busy) return; game.busy = true; $('fade').classList.add('on'); await wait(calm.matches ? 0 : 170); try { fn(); } finally { await wait(40); $('fade').classList.remove('on'); game.busy = false; } }

/** How much of the height is free above the title's buttons. */
const room = () => { if (title && !$('title').hidden) title.room = Math.max(0.5, Math.min(1, $('titlehint').getBoundingClientRect().top / innerHeight)); };
function toTitle() {
  curtain(() => {
    game.mode = 'title'; show('title'); title = new Title(stage, LEVEL_LIST[nextLevel()].world, noise); hero.appear(); stage.zoom = 1; $('go').textContent = Object.keys(save.done).length ? 'Seguir' : 'Jugar'; $('titlehint').classList.remove('off'); room();
    sound.music('shelf'); sound.duckMusic(false); document.activeElement?.blur();
  });
}
function start(n, from = {}) {
  curtain(() => {
    title = null; coach?.end(); game.n = n; game.w = buildLevel(n); coach = n === TOUR ? new Coach(game.w, noise) : null; $('hud').classList.toggle('tour', !!coach); $('skip').hidden = !coach; stage.load(game.w); save.last = n; keep();
    Object.assign(game, { mode: 'play', mask: from.mask || 0, fresh: 0, tries: from.tries || 1, clock: from.clock || 0, tip: null, shown: -1 }); begin(from.check || 0, 1.05);
    show('hud'); hud(); $('bar').querySelector('u').hidden = !game.w.chase; const l = levelInfo(n); $('name').innerHTML = `<b class="fkey">${l.key}</b>${lettering(l.name, { weight: 2.5 })}`; named(true); stage.post.veil = 1; clearTimeout(game.nameOff); game.nameOff = setTimeout(named, 2100, false);
    sound.music(game.w.chase ? 'cat' : WORLDS[game.w.world].id); sound.duckMusic(false); document.activeElement?.blur();
  });
}
const named = on => $('name').classList.toggle('on', on);
const go = n => { sound.play('tap'); start(n); };
/** Puts Caps at a checkpoint. */
function begin(check, pause) {
  const s = game.s = spawn(game.w, check, game.mask); game.before.x = s.x; game.before.y = s.y; game.acc = 0; game.wait = pause; game.deadFor = 0; game.wonFor = 0; game.jolt = 0; game.fallY = 0; game.spot = null; queue.length = 0;
  stage.zoom = 1; stage.reset(s); stage.cat?.reset(s); stage.aim(0, s.x, s.y, true, true); hero.appear(); coach?.back(s.x);
}
function respawn(byHand) { if (game.s?.won || game.busy) return; if (byHand && game.s.dead) return; const c = game.s.check; game.mask = game.s.mask; game.tries++; curtain(() => { if (game.mode === 'play') begin(c, 0.32); }); }
function escape() {
  if (game.busy) return;
  if (game.mode === 'play') pause(); else if (game.mode === 'pause') resume(); else if (game.mode === 'map') { sound.play('back'); toTitle(); } else if (game.mode === 'set') { sound.play('back'); game.mode = 'title'; show('title'); }
}
function pause() { if (game.s.won) return; letGo(); coach?.end(); game.mode = 'pause'; sound.play('back'); sound.duckMusic(true); card('Pausa', toggles(), [['Seguir', resume, 'big coral'], [coach ? 'Desde el principio' : 'Reiniciar nivel', () => go(game.n)], ['Niveles', toMap]]); }
function resume() { sound.play('tap'); sound.duckMusic(false); game.mode = 'play'; show('hud'); document.activeElement?.blur(); if (!game.s.dead) game.wait = Math.max(game.wait, 0.35); }
function settings() { game.mode = 'set'; card('Ajustes', toggles(), [['Listo', () => { sound.play('back'); game.mode = 'title'; show('title'); }, 'big coral']]); }

// ---------------------------------------------------------------- cards
/** The middle of what the result card leaves free: Caps goes there to celebrate. */
function freeSpot() { const p = $('card').querySelector('.plate'); return innerWidth > innerHeight ? [p.offsetLeft / innerWidth / 2, 0.6] : [0.5, p.offsetTop / innerHeight / 2 + 0.05]; }
function card(name, body, buttons) {
  $('cardtitle').innerHTML = lettering(name, { weight: 2.5 }); $('cardbody').replaceChildren(body); const since = performance.now();
  $('cardkeys').replaceChildren(...buttons.map(([label, fn, cls = '']) => { const b = document.createElement('button'); b.className = `key ${cls}`; b.textContent = label; b.onclick = () => { if (performance.now() - since > 260) fn(); }; return b; }));
  $('card').classList.toggle('win', game.mode === 'card'); show(...(game.mode === 'pause' ? ['hud', 'card'] : ['card'])); const p = $('card').querySelector('.plate'); p.style.animation = 'none'; void p.offsetWidth; p.style.animation = ''; $('cardkeys').firstChild.focus({ preventScroll: true });
}
const OPTIONS = [['music', 'Música'], ['fx', 'Efectos'], ['guide', 'Guía de salto'], ['buzz', 'Vibración']], KEYS = [['click', 'Clic'], ['soft', 'Suave'], ['deep', 'Grave']];
function toggles() {
  const box = document.createElement('div'); box.className = 'toggles';
  for (const [id, label] of OPTIONS) {
    const l = document.createElement('label'), i = document.createElement('input'); i.type = 'checkbox'; i.id = `opt-${id}`; i.checked = save.opts[id];
    i.onchange = () => { save.opts[id] = i.checked; keep(); if (id === 'music' || id === 'fx') sound.setSound(id, i.checked); if (id === 'fx') mute(); sound.play('tap'); if (id === 'buzz' && i.checked) buzz(20); }; l.append(label, i); box.append(l);
  }
  // which switch the keys have: each one is heard as it is chosen
  const pick = document.createElement('div'); pick.className = 'pick'; pick.innerHTML = `<span id="keysname">Teclas</span><div role="radiogroup" aria-labelledby="keysname">${KEYS.map(([id, name]) => `<label><input type="radio" name="keys" value="${id}" ${save.opts.keys === id ? 'checked' : ''}><b>${name}</b></label>`).join('')}</div>`;
  const mute = () => pick.querySelectorAll('input').forEach(i => { i.disabled = !save.opts.fx; }); mute();
  pick.onchange = e => { save.opts.keys = e.target.value; keep(); sound.setKeys(save.opts.keys); sound.play('sample'); buzz(12); }; box.append(pick);
  return box;
}
/** The end of the tutorial: his four moves, each one beside the key that was won with it. */
const MOVES = ['Toca y suelta: salto corto', 'Carga y suelta: salto alto', 'Mantén: se agacha', 'En el aire, mantén: cae antes'];
function learnt() {
  save.tour = true; keep(); const n = nextLevel(), box = document.createElement('div'); box.style.display = 'contents';
  box.innerHTML = `<ul class="moves">${game.w.letters.map((l, i) => `<li><span class="slot ${game.s.mask & (1 << i) ? 'got' : ''}">${glyphSVG(l.ch, { weight: 2.3 })}</span>${MOVES[i]}</li>`).join('')}</ul>`;
  game.mode = 'card'; sound.music(WORLDS[game.w.world].id); sound.duckMusic(true); card('¡Listo!', box, [[`Empezar ${levelInfo(n).key}`, () => go(n), 'big coral'], ['Repetir', () => go(TOUR)], ['Niveles', toMap]]); game.spot = freeSpot();
}
function result() {
  if (coach) return learnt();
  const l = LEVEL_LIST[game.n], s = game.s, old = save.done[game.n], best = old ? Math.min(old.time, game.clock) : game.clock, record = old && game.clock < old.time;
  save.done[game.n] = { time: best, mask: (old?.mask || 0) | s.mask }; const home = game.n === HOME, last = game.n === LAST; if (home) save.over = true; keep();
  const box = document.createElement('div'); box.style.display = 'contents';
  const got = [...l.letters].map((c, i) => `<span class="slot ${s.mask & (1 << i) ? 'got' : ''}">${glyphSVG(c, { weight: 2.3 })}</span>`).join('');
  const left = missing(home ? LETTERS : SIGNS), words = !home && !last ? '' : home ? `${left ? `${left === 1 ? 'Queda una tecla' : `Quedan ${left} teclas`} por rescatar` : 'Ha vuelto la Ñ: mírala en el teclado'}. Los signos siguen en el taller.` : left ? `${left === 1 ? 'Queda un signo' : `Quedan ${left} signos`} por rescatar.` : 'Ya están todos los signos. Mira el teclado: se ha encendido.';
  box.innerHTML = `<div class="got3">${got}</div><dl class="facts"><div><dt>${record ? 'Nuevo récord' : 'Tiempo'}</dt><dd>${time(game.clock)}</dd></div><div><dt>${game.tries === 1 ? 'Intento' : 'Intentos'}</dt><dd>${game.tries}</dd></div>${old && !record ? `<div><dt>Mejor</dt><dd>${time(best)}</dd></div>` : ''}</dl>${words ? `<p>${words}</p>` : ''}`;
  game.mode = 'card'; sound.music(WORLDS[game.w.world].id); sound.duckMusic(true); const again = ['Repetir', () => go(game.n)], levels = ['Niveles', toMap], board = ['Ver el teclado', toMap];
  card(home ? 'Caps está en casa' : last ? 'Taller cerrado' : 'Nivel superado', box, home ? [['Ir al taller', () => go(game.n + 1), 'big coral'], board, again] : last ? [[...board, 'big coral'], again] : [['Siguiente', () => go(game.n + 1), 'big coral'], again, levels]);
  game.spot = freeSpot();
}

// ---------------------------------------------------------------- the levels, on a keyboard
const BOARD = ['¡!¿?+-=*#%/@', '1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
function toMap() { sound.play('tap'); const open = () => { game.mode = 'map'; drawMap(); show('map'); $('map').scrollTop = 0; showNext(); }; if (game.mode === 'title') open(); else curtain(() => { open(); sound.duckMusic(true); }); }
function drawMap() {
  const have = new Set(), next = upNext(), whole = !missing(LETTERS); for (const l of LEVEL_LIST) [...l.letters].forEach((c, i) => { if (save.done[l.n]?.mask & (1 << i)) have.add(c); });
  $('maptitle').innerHTML = lettering('Niveles', { weight: 2.4 }); $('count').textContent = `${rescued(LEVEL_LIST)} de ${LEVEL_LIST.length * 3} teclas rescatadas`;
  $('worlds').innerHTML = `<button class="key first ${next === TOUR ? 'next' : ''}" data-n="${TOUR}"><b class="fkey">F0</b>Primeros pasos<small>${save.tour ? 'Repasa los cuatro movimientos' : 'Aprende los cuatro movimientos'}</small></button>` + WORLDS.map((w, i) => `<section><h3>${w.name}</h3><div>${LEVEL_LIST.filter(l => l.world === i).map(l => `<button class="key level w${i} ${l.n === next && open(l.n) ? 'next' : ''}" data-n="${l.n}" ${open(l.n) ? '' : 'disabled'} aria-label="${l.key}, ${l.name}${open(l.n) ? '' : ', cerrado'}">${l.key}<span>${[0, 1, 2].map(k => `<i class="${save.done[l.n]?.mask & (1 << k) ? 'got' : ''}"></i>`).join('')}</span></button>`).join('')}</div></section>`).join('');
  // the signs have a row of their own, of smaller keys; data-key is the note each one gives
  $('board').innerHTML = BOARD.map((row, r) => { const list = [...row], signs = r === 0; if (r === 3 && whole) list.push('Ñ'); const pad = signs ? 0 : (20 - list.length * 2) / 2; return `<div${signs ? ' class="signs"' : ''}>${list.map((c, i) => `${have.has(c) || c === 'Ñ' ? `<button class="${c === 'Ñ' ? 'enye' : ''}" data-key="${signs ? 8 + i : (4 - r) * 3 + i}" aria-label="${c}"` : '<span'}${i === 0 && pad ? ` style="grid-column:${pad + 1} / span 2"` : ''}>${glyphSVG(c, { weight: 1.9 })}</${have.has(c) || c === 'Ñ' ? 'button' : 'span'}>`).join('')}</div>`; }).join('');
  $('board').classList.toggle('lit', !missing(SIGNS));
}
const showNext = () => $('worlds').querySelector('.next')?.scrollIntoView({ block: 'nearest' });
$('worlds').onclick = e => { const b = e.target.closest('[data-n]'); if (b && !b.disabled) go(+b.dataset.n); };
// each key of the board goes down with a finger and comes up when that finger leaves, or when it turns out to be scrolling
const fingers = new Map(), pluck = (i, up) => sound.play('pluck', { i, up }), keyOf = e => +(e.target.closest('[data-key]')?.dataset.key ?? -1), lift = e => { if (fingers.has(e.pointerId)) pluck(fingers.get(e.pointerId), true); fingers.delete(e.pointerId); };
$('board').onpointerdown = e => { const i = keyOf(e); if (i < 0) return; sound.unlock(); lift(e); fingers.set(e.pointerId, i); pluck(i); };
$('board').onclick = e => { const i = keyOf(e); if (i < 0 || e.detail) return; sound.unlock(); pluck(i); setTimeout(pluck, 90, i, true); };      // Enter or the space bar: no finger
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, lift);
$('mapback').onclick = () => escape();
$('go').onclick = () => { sound.unlock(); go(upNext()); };
$('skip').onclick = () => { save.tour = true; keep(); go(nextLevel()); };
$('tomap').onclick = toMap; $('toset').onclick = () => { sound.play('tap'); settings(); }; $('pause').onclick = () => escape();

// ---------------------------------------------------------------- while playing
function hud() {
  const w = game.w; $('slots').innerHTML = w.letters.map((l, i) => `<span class="slot ${game.s.mask & (1 << i) ? 'got' : ''} ${game.fresh & (1 << i) ? 'new' : ''}">${glyphSVG(l.ch, { weight: 2.3 })}</span>`).join('');
  if (!$('bar').dataset.n || +$('bar').dataset.n !== game.n) { $('bar').dataset.n = game.n; $('bar').querySelectorAll('s').forEach(e => e.remove()); for (const c of w.checks.slice(1)) { const s = document.createElement('s'); s.style.left = `${(c.x / w.goal.x) * 100}%`; $('bar').append(s); } }
}
function tips(x) { const t = game.s.dead ? game.tip : game.w.tips.find(t => x >= t.x0 && x <= t.x1)?.text || ''; if (t !== game.tip) { game.tip = t; if (t) $('tip').textContent = t; $('tip').classList.toggle('on', !!t); } }
function noise(name, v) {
  const near = far => Math.max(0, 1 - far / (stage.wide * 0.8));
  if (name === 'note') { sound.play('note', v); buzz(12); } else if (name === 'all') sound.play('win');
  else if (name === 'type') sound.play('type', { ...v, near: near(v.far) });
  else if (name === 'stamp') { sound.play('stamp', near(v)); if (near(v) > 0.6) buzz(14); } else sound.play(name, v);
}
function happen(s) {
  const e = s.ev; if (!e) return;
  if (e & EV.SWAP) sound.play('swap', s.lit);
  if (e & EV.JUMP) { sound.play('jump', s.stored); hero.jumped(s.stored); buzz(8); }
  if (e & EV.LAND) { sound.play('land', s.impact); hero.landed(s.impact); }
  if (e & EV.BOUNCE) { sound.play('bounce'); hero.bounced(); buzz(14); }
  if (e & EV.BUMP) { sound.play('bump'); hero.bumped(); }
  if (e & EV.LETTER) { game.fresh = s.mask & ~game.mask; game.mask = s.mask; sound.play('letter', [1, 2, 4].filter(b => s.mask & b).length - 1); buzz(18); hud(); game.fresh = 0; }
  if (e & EV.CHECK) sound.play('check');
  if (e & EV.BOOST) { sound.play('boost'); buzz(20); }
  if (e & EV.SINK) sound.play('sink');
  if (e & EV.FAIL) { sound.play(s.dead === 'cat' ? 'paw' : 'fail'); if (s.dead === 'salt') sound.play('fizz'); buzz(40); game.fallV = Math.min(0, s.vy); game.jolt = s.dead === 'fall' ? 0 : 0.075; }
  if (e & EV.WIN) { const home = game.w.home; sound.music(null); sound.play(home ? 'home' : 'win'); buzz([20, 60, 20, 60, 40]); stage.goal.push(); stage.ripple(s.x, home); hero.cheer(); }
}
function play(dt) {
  const s = game.s, w = game.w, pace = coach ? coach.update(dt, s, holding()) : 1, real = dt; let a = 1;
  if (game.jolt > 0) { game.jolt -= dt; dt *= 0.05; } else if (s.won && game.wonFor < 0.2 && !calm.matches) dt *= 0.4;      // a blow holds the picture for a moment, and so does getting there
  if (game.wait > 0) { game.wait -= dt; if (queue.length && queue[0]) game.wait = 0; else queue.length = 0; }
  else if (!s.dead && !s.won) {
    game.acc += dt * pace; game.clock += dt * pace; if (coach && queue.length) game.acc = Math.max(game.acc, TICK);      // time may be standing still: the finger always counts
    while (game.acc >= TICK) {
      game.acc -= TICK; game.before.x = s.x; game.before.y = s.y; const hold = queue.length ? queue.shift() : holding(); step(w, s, coach ? coach.button(s, hold) : hold);
      if (s.ev) { happen(s); coach?.event(s); stage.event(s, s.x, s.y); } if (s.dead || s.won) break;
    }
    a = s.dead || s.won ? 1 : game.acc / TICK;
  }
  let x = game.before.x + (s.x - game.before.x) * a, y = game.before.y + (s.y - game.before.y) * a; const tick = s.tick + a - 1 + (game.deadFor + game.wonFor) / TICK, pose = { vx: s.vx, vy: s.vy, ground: s.ground >= 0, hold: s.hold, charge: s.charge, crouched: s.crouched, roofed: s.roofed, climb: s.climb, boost: s.boost, dead: s.dead, deadFor: game.deadFor };
  if (game.wait > 0) pose.vx = 0; if (pace < 1) { pose.vx *= pace; dt *= 0.15 + 0.85 * pace; }      // from here on, everything that moves by itself goes at the world's pace
  if (s.dead) {
    game.deadFor += dt; if (s.dead === 'fall') { game.fallV -= 30 * dt; game.fallY += game.fallV * dt; y += game.fallY; pose.vy = game.fallV; } else if (s.dead !== 'cat') { game.fallV -= 40 * dt; game.fallY += game.fallV * dt; y = Math.max(groundAt(w, x), y + game.fallY); pose.vy = 0; }
    if (game.deadFor > (s.dead === 'fall' ? 0.42 : 0.72)) respawn();
  } else if (s.won) {
    const was = game.wonFor; game.wonFor += dt; const t = game.wonFor, home = game.w.home; pose.vx = 0; pose.hold = t < 0.3; pose.charge = t < 0.3 ? 1 : 0; pose.crouched = t < 0.3; pose.yaw = home ? 0.25 : 0.42; stage.zoom += ((stage.tall ? 0.66 : home ? 0.72 : 0.8) - stage.zoom) * Math.min(1, dt * 2.4);
    if (home) { x += Math.min(1, t * 3) * (w.goal.x + 0.1 - x); y -= Math.min(1, t * 4) * 0.16; if (Math.floor(t / 1.3) !== Math.floor(was / 1.3) && t < 4.4) stage.ripple(w.goal.x, true); } else { y -= stage.goal.depth; }
    const again = game.mode === 'card' && !home && !calm.matches ? (t - 0.5) % 2.75 : 9, hop = t > 0.5 && t < (home ? 1.2 : 1.6) ? Math.abs(Math.sin((t - 0.5) * 5.7)) * 0.75 : again < 1.1 ? Math.abs(Math.sin(again * 5.7)) * 0.5 : 0; y += hop; pose.ground = hop < 0.05; pose.vy = 0;
    if (was < (home ? 3.6 : 1.75) && t >= (home ? 3.6 : 1.75)) result();
  }
  const seek = w.letters.find((l, i) => !(s.mask & (1 << i)) && l.x > x - 0.5 && l.x < x + 6); if (seek && !s.dead) pose.lookAt = { x: 0.8, y: Math.max(-1, Math.min(1, (seek.y - y - 1) / 2.5)) };
  hero.update(dt, { x, y, ...pose }); stage.guide.set(save.opts.guide && s.hold && s.ground >= 0 && !s.roofed && !s.dead && !s.won ? preview(w, s) : null, dt);
  stage.update(dt, s, x, y, tick); stage.aim(real, x, s.dead === 'fall' ? stage.focus.y : s.won ? s.y : y, s.ground >= 0 || s.climb, false, s.boost > 0 && !s.dead && !s.won); if (game.spot) stage.slide(dt, x, s.y + 0.6, game.spot);
  const part = Math.max(0, Math.min(1, s.x / w.goal.x)), px = Math.round(part * 1000); if (px !== game.shown) { game.shown = px; $('bar').querySelector('i').style.width = `calc(${part * 100}% - 6px)`; $('bar').querySelector('b').style.left = `${part * 100}%`; if (px % 50 === 0) $('bar').setAttribute('aria-valuenow', Math.round(part * 100)); }
  if (w.chase) $('bar').querySelector('u').style.left = `calc(${part * 100}% - ${(9 + 17 * Math.max(0, Math.min(1, (s.x - s.paw - 0.5) / 5.9))).toFixed(1)}px)`;
  tips(s.x);
}

// ---------------------------------------------------------------- frames
let then = 0, ratio = 1;
/**
 * From the best picture to the lightest: how much is done to it (see post.js) and how many points per pixel. If the device cannot keep up it goes
 * down a step, and if three steps change nothing it is not the picture: the device wants few frames (to save battery, say), so it goes back up.
 */
const STEPS = [[3, 2], [2, 2], [2, 1.6], [1, 1.6], [1, 1.25], [0, 1.25], [0, 1]], today = new Date().toDateString(), pace = { step: 0, gaps: [], from: null, fixed: false };
function setStep(i) { pace.step = Math.max(0, Math.min(STEPS.length - 1, i)); pace.gaps.length = 0; const [tier, points] = STEPS[pace.step]; stage.post.setTier(tier); ratio = Math.min(points, devicePixelRatio || 1); size(); }
function judge(gap) {
  if (pace.fixed || gap > 0.2 || pace.gaps.push(gap) < 80) return; const mid = pace.gaps.sort((a, b) => a - b)[40], from = pace.from; pace.gaps.length = 0;
  if (mid < 0.0215) { if (from) { pace.from = null; save.draw = { step: pace.step, day: today }; keep(); } return; }
  if (from && pace.step - from.step >= 3 && mid > from.mid * 0.88) { pace.fixed = true; setStep(from.step); save.draw = { step: from.step, day: today, fixed: true }; keep(); return; }
  if (pace.step === STEPS.length - 1) { pace.fixed = true; save.draw = { step: pace.step, day: today }; keep(); return; }
  if (!from) pace.from = { step: pace.step, mid }; setStep(pace.step + 1);
}
function size() { stage.resize(innerWidth, innerHeight, ratio); room(); if (game.spot) game.spot = freeSpot(); if (game.s) stage.aim(0, game.s.x, game.s.y, true, true); }
function frame(now) {
  requestAnimationFrame(frame); const gap = (now - then) / 1000; then = now; if (document.hidden) return; const dt = Math.min(0.05, Math.max(0, gap));
  pads(); if (!stage.paused) { draw(dt); judge(gap); }
}
function draw(dt) {
  if (game.mode === 'title' || ((game.mode === 'map' || game.mode === 'set') && title)) title?.update(dt, hero);
  else if (game.mode === 'play') play(dt);
  else if (game.mode === 'card') play(dt);
  const post = stage.post; post.calm = coach ? coach.calm : 0; post.veil += (($('name').classList.contains('on') && !title ? 1 : 0) - post.veil) * (1 - Math.exp(-dt * 6)); stage.render();
}

async function boot(data = {}) {
  const done = p => $('load').querySelector('.cap').style.setProperty('--done', `${p}%`);
  try {
    done(40); stage = new Stage($('view')); stage.noise = noise; stage.still = calm.matches; calm.onchange = () => { stage.still = calm.matches; };
    const model = loadCaps(); done(85); hero = new Hero(model); stage.scene.add(hero.root);
  } catch (err) { console.error(err); $('load').querySelector('p').textContent = 'No se ha podido abrir el juego. Hace falta un navegador con 3D (WebGL).'; return; }
  for (const k of ['music', 'fx']) sound.setSound(k, save.opts[k]); sound.setKeys(save.opts.keys);
  const was = save.draw, first = matchMedia('(pointer: coarse)').matches ? 1 : 0; pace.fixed = !!was?.fixed && was.day === today;
  setStep(was ? Math.max(first, was.step - (was.day === today ? 0 : 1)) : first); addEventListener('resize', size); done(100);      // another day it tries a step better
  if (Number.isInteger(data.n) && data.n >= TOUR && data.n <= LAST) { game.mode = 'title'; start(data.n, data); } else toTitle();
  // one picture even if the page opens out of sight, where frames do not run: with Caps full size, since he only pops in once they do
  await wait(260); hero.size.set(1); draw(0.016);
  document.body.classList.remove('loading'); setTimeout(() => $('load')?.remove(), 700); requestAnimationFrame(t => { then = t; hero.size.set(0.05); frame(t); });
  if (location.hash === '#debug') window.caps = { game, pace, setStep, stage, hero, save, start, step, spawn, play, draw, begin, happen, get title() { return title; }, queue, held, get coach() { return coach; } };
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => (game.mode === 'play' || game.mode === 'pause' ? { n: game.n, check: game.s.check, mask: game.s.mask, tries: game.tries, clock: game.clock } : {}));
if (hot?.ready) hot.ready(boot); else boot(hot?.data ?? {});
if ('serviceWorker' in navigator && window.top === window && (location.protocol === 'https:' || location.hostname === 'localhost') && location.hash !== '#debug') navigator.serviceWorker.register('sw.js').catch(() => {});
