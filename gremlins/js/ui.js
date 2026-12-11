'use strict';
// Menus, HUD, saving, achievements, input and the main loop.

const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);
const STEP = 1 / 60;
const params = new URLSearchParams(location.search);
const BOT = params.has('bot'), BOT_SPEED = Math.max(1, +params.get('speed') || 1);

// ---------- persistent profile
const Save = {
  key: 'gremlins-v1', runKey: 'gremlins-run', d: null,
  load() {
    let d = null; try { d = JSON.parse(localStorage.getItem(this.key)); } catch (e) { d = null; }
    const def = { millas: 0, shop: {}, ach: {}, stats: { kills: 0, runs: 0, maletas: 0, ladrones: 0, millasTotal: 0, wins: {}, bestTime: 0, bestKills: 0 }, settings: { music: true, sfx: true, haptics: true, saver: false, numbers: true }, seenIntro: false, turbMax: 0 };
    d = Object.assign(def, d || {}); d.stats = Object.assign(def.stats, d.stats || {}); d.settings = Object.assign({ music: true, sfx: true, haptics: true, saver: false, numbers: true }, d.settings || {});
    this.d = d;
  },
  write() { try { localStorage.setItem(this.key, JSON.stringify(this.d)); } catch (e) { /* storage full or private mode */ } },
  run() { try { return JSON.parse(localStorage.getItem(this.runKey)); } catch (e) { return null; } },
  clearRun() { try { localStorage.removeItem(this.runKey); } catch (e) { /* ignore */ } },
};

// ---------- haptics (iOS has no Vibration API; a native switch toggle triggers the system haptic on iOS 18+)
let hapticEl = null;
function haptic(kind) {
  if (!Save.d.settings.haptics || BOT) return;
  try {
    if (navigator.vibrate) { navigator.vibrate(kind === 'heavy' ? 45 : kind === 'medium' ? 22 : 10); return; }
    if (!hapticEl) {
      hapticEl = document.createElement('label'); hapticEl.setAttribute('aria-hidden', 'true'); hapticEl.style.display = 'none';
      const inp = document.createElement('input'); inp.type = 'checkbox'; inp.setAttribute('switch', ''); hapticEl.appendChild(inp);
      document.body.appendChild(hapticEl);
    }
    hapticEl.click();
  } catch (e) { /* no haptics */ }
}

// ---------- achievements
function unlock(id) {
  if (!Save.d.ach || Save.d.ach[id] || !TX.achievements[id]) return;
  Save.d.ach[id] = Date.now(); Save.write();
  UI.toast('🏆 ' + TX.achievements[id].name);
  for (const c in CHARS) if (CHARS[c].unlock === id) setTimeout(() => UI.toast('🎉 Nuevo personaje: ' + TX.chars[c].name), 1400);
}
function checkAch() {
  const st = Save.d.stats;
  if (st.kills + (S ? S.kills : 0) >= 10000) unlock('cien_mil');
  if (st.ladrones >= 10) unlock('ladron');
  if (st.maletas >= 50) unlock('maletas');
  if (st.millasTotal >= 5000) unlock('millonario');
  if (S) { let n = 0; for (const w of S.weapons) if (w.evo) n++; if (n >= 1) unlock('evolucion'); if (n >= 3) unlock('tres_evos'); }
}

// ---------- level-up options
function rollOptions(n, chest) {
  const pool = [];
  for (const w of S.weapons) if (w.lvl < W_MAX) pool.push({ k: 'w', id: w.id, up: true, wt: 3 });
  const pn = Object.keys(S.passives).length;
  for (const id in S.passives) if (S.passives[id] < (PASSIVES[id].max || P_MAX)) pool.push({ k: 'p', id, up: true, wt: 2 });
  if (!chest || pool.length === 0) {
    if (S.weapons.length < SLOTS) for (const id in WEAPONS) if (!weaponOf(id)) pool.push({ k: 'w', id, up: false, wt: S.weapons.length < 3 ? 2.4 : 1 });
    if (pn < SLOTS) for (const id in PASSIVES) if (!S.passives[id]) pool.push({ k: 'p', id, up: false, wt: 1.1 });
  }
  const out = [];
  while (out.length < n && pool.length) {
    let tot = 0; for (const o of pool) tot += o.wt;
    let r = Math.random() * tot, i = 0;
    for (; i < pool.length - 1; i++) { r -= pool[i].wt; if (r <= 0) break; }
    out.push(pool.splice(i, 1)[0]);
  }
  if (!out.length) { out.push({ k: 'heal' }); if (!chest) out.push({ k: 'coins' }); }
  return out;
}
function applyOption(o) {
  if (o.k === 'w') { if (o.up) weaponOf(o.id).lvl++; else addWeapon(o.id); }
  else if (o.k === 'p') { if (o.up) S.passives[o.id]++; else { S.passives[o.id] = 1; S.pOrder.push(o.id); } }
  else if (o.k === 'heal') P.hp = Math.min(P.maxHp, P.hp + 30);
  else if (o.k === 'coins') S.coins += 20;
  recalc(false); UI.side();
}
function optionInfo(o) {
  if (o.k === 'heal') return { icon: '🥪', name: 'Sándwich', tag: '', desc: 'Recupera 30 de vida.' };
  if (o.k === 'coins') return { icon: '🪙', name: 'Bolsa de millas', tag: '', desc: '+20 millas.' };
  if (o.k === 'evo') return { icon: WEAPONS[o.id].icon, name: TX.evolutions[o.id].name, tag: '¡EVOLUCIÓN!', desc: TX.evolutions[o.id].desc };
  if (o.k === 'w') {
    const d = WEAPONS[o.id], w = weaponOf(o.id), pi = PASSIVES[d.evo];
    if (!o.up && !w) return { icon: d.icon, name: TX.weapons[o.id].name, tag: '¡Nuevo!', desc: TX.weapons[o.id].desc, hint: 'Evoluciona con ' + pi.icon + ' ' + TX.passives[d.evo].name };
    const l = w ? w.lvl : 1;
    return { icon: d.icon, name: TX.weapons[o.id].name, tag: 'Nv ' + l + ' → ' + (l + 1) + (l + 1 === W_MAX ? ' · MÁX' : ''), desc: upgradeText(d.up[l - 1]), hint: l + 1 === W_MAX ? 'Al máximo: evoluciona con ' + pi.icon + ' + cofre' : '' };
  }
  const d = PASSIVES[o.id], l = S.passives[o.id] || 0;
  return { icon: d.icon, name: TX.passives[o.id].name, tag: l ? 'Nv ' + l + ' → ' + (l + 1) : '¡Nuevo!', desc: d.label + ' · ' + TX.passives[o.id].desc };
}

// ---------- UI
let mode = 'menu';            // menu | play | modal
let shownAt = 0;
const UI = {
  show(id) {
    for (const s of $$('.screen')) s.classList.toggle('on', s.id === id);
    shownAt = performance.now();
    input.x = input.y = 0;
  },
  guard() { return performance.now() - shownAt < 260; },
  toast(txt) {
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = txt; $('#toasts').appendChild(t);
    Sound.play.chest(); setTimeout(() => t.remove(), 3200);
  },
  banner(title, text, kind) {
    const b = $('#banner'); b.className = 'banner ' + (kind || ''); b.innerHTML = (title ? '<h2></h2>' : '') + (text ? '<p></p>' : '');
    if (title) b.querySelector('h2').textContent = title; if (text) b.querySelector('p').textContent = text;
    void b.offsetWidth; b.classList.add('on'); clearTimeout(UI._bt); UI._bt = setTimeout(() => b.classList.remove('on'), kind === 'small' ? 2200 : 3600);
  },

  title() {
    toMenu();
    const run = Save.run();
    $('#btn-continue').hidden = !run;
    $('#title-millas').textContent = Save.d.millas;
    $('#btn-install').hidden = !canInstall();
    checkOffline();
    UI.show('title'); Sound.music('title');
  },

  chars() {
    toMenu();
    const box = $('#char-list'); box.innerHTML = '';
    let sel = UI._char && UI.charOpen(UI._char) ? UI._char : 'pip';
    for (const c in CHARS) {
      const open = UI.charOpen(c);
      const b = document.createElement('button'); b.className = 'card char' + (open ? '' : ' locked') + (c === sel ? ' sel' : '');
      const cv2 = document.createElement('canvas'); cv2.width = 96; cv2.height = 96;
      const g = cv2.getContext('2d'), s = Art.S[c]; const k = 76 / Math.max(s.w, s.h); g.translate(48, 50 + s.h * k * (s.ay - 0.5)); g.scale(k, k);
      if (!open) g.filter = 'brightness(0)'; g.drawImage(s.c, -s.w / 2, -s.h * s.ay, s.w, s.h);
      b.appendChild(cv2);
      const info = document.createElement('div');
      const w = CHARS[c].weapon;
      info.innerHTML = `<b></b><small class="perk"></small><span></span>`;
      info.querySelector('b').textContent = TX.chars[c].name;
      info.querySelector('span').textContent = open ? TX.chars[c].bio : '🔒 ' + TX.achievements[CHARS[c].unlock].desc;
      info.querySelector('.perk').textContent = open ? WEAPONS[w].icon + ' ' + TX.weapons[w].name + ' · ' + CHARS[c].perk : '';
      b.appendChild(info);
      b.onclick = () => { if (!open) { Sound.play.click(); return; } UI._char = c; for (const x of $$('.char')) x.classList.remove('sel'); b.classList.add('sel'); Sound.play.click(); };
      box.appendChild(b);
    }
    UI._char = sel;
    UI._turb = Math.min(UI._turb || 0, Save.d.turbMax);
    UI._endless = UI._endless && !!Save.d.ach.aterrizaje;
    UI.turbView();
    $('#mode-row').hidden = !Save.d.ach.aterrizaje;
    UI.show('chars');
  },
  charOpen(c) { const u = CHARS[c].unlock; return !u || !!Save.d.ach[u]; },
  turbView() {
    $('#turb-val').textContent = UI._turb;
    $('#turb-note').textContent = UI._turb ? `Enemigos +${UI._turb * 15}% vida · +${UI._turb * 15}% millas` : 'Vuelo tranquilo';
    $('#turb-row').hidden = Save.d.turbMax === 0;
    $('#btn-mode').textContent = UI._endless ? '♾️ Vuelo Sin Fin' : '🛬 Vuelo normal';
  },

  start() {
    Save.clearRun();
    newRun(UI._char, UI._turb || 0, !!UI._endless);
    startZone(0);
    if (!Save.d.seenIntro) { Save.d.seenIntro = true; Save.write(); UI.comic('intro', () => UI.zoneIntro()); }
    else UI.zoneIntro();
  },

  resume() {
    const r = Save.run(); if (!r) return UI.title();
    newRun(r.char, r.turb, r.endless);
    for (const w of r.weapons) { const x = weaponOf(w.id) || addWeapon(w.id); x.lvl = w.lvl; x.evo = w.evo; }
    S.passives = r.passives; S.pOrder = r.pOrder; recalc(false);
    Object.assign(S, { xp: r.xp, lvl: r.lvl, next: r.next, kills: r.kills, coins: r.coins, rerolls: r.rerolls, skips: r.skips, revives: r.revives, cleared: r.cleared, time: r.time, loop: r.loop || 0 });
    let zi = r.zi;
    if (r.door) { if (zi === 4) { S.loop++; zi = 0; } else zi++; }
    startZone(zi);
    if (!r.door) { S.zt = r.zt; S.events = r.events || {}; }
    P.hp = Math.max(1, Math.min(P.maxHp, r.hp));
    UI.zoneIntro(true);
  },

  zoneIntro(resumed) {
    mode = 'modal'; setRun(true);
    const z = ZONES[S.zi];
    $('#zone-num').textContent = (S.loop ? 'Vuelta ' + (S.loop + 1) + ' · ' : '') + 'Zona ' + (S.zi + 1) + ' de 5';
    $('#zone-name').textContent = TX.zones[z.id].name;
    $('#zone-msg').textContent = resumed ? 'Bienvenido de vuelta a bordo. Retomamos el vuelo donde lo dejaste.' : TX.zones[z.id].intro;
    $('#zone-tip').textContent = '💡 ' + pick(TX.tips);
    UI.route($('#zone-route'));
    UI.show('zone'); UI.side(); Sound.music(z.id);
    render(0);
  },
  play() { UI.show(null); mode = 'play'; lastT = performance.now(); acc = 0; joyApply(); },

  route(el) {
    el.innerHTML = '';
    ZONES.forEach((z, i) => {
      const d = document.createElement('div'); d.className = 'stop' + (i < S.zi ? ' done' : i === S.zi ? ' now' : '');
      d.innerHTML = `<i>${i < S.zi ? '✓' : i + 1}</i><span></span>`; d.querySelector('span').textContent = TX.zones[z.id].name; el.appendChild(d);
    });
  },

  levelUp() {
    mode = 'modal'; Sound.play.level(); haptic('light');
    $('#lv-title').textContent = '¡Nivel ' + (S.lvl - S.pending + 1) + '!';
    UI._opts = rollOptions(3, false);
    UI.cards($('#lv-cards'), UI._opts, o => { applyOption(o); UI.afterLevel(); });
    $('#btn-reroll').hidden = S.rerolls <= 0; $('#btn-reroll').textContent = '🔄 Cambiar (' + S.rerolls + ')';
    $('#btn-skip').hidden = S.skips <= 0; $('#btn-skip').textContent = '⏭️ Saltar (' + S.skips + ')';
    UI.show('levelup');
  },
  cards(box, opts, onPick) {
    box.innerHTML = '';
    for (const o of opts) {
      const inf = optionInfo(o), b = document.createElement('button'); b.className = 'card opt' + (o.k === 'evo' ? ' evo' : '');
      b.innerHTML = '<em></em><div><b></b><small></small><span></span><i></i></div>';
      b.querySelector('em').textContent = inf.icon; b.querySelector('b').textContent = inf.name; b.querySelector('small').textContent = inf.tag;
      b.querySelector('span').textContent = inf.desc; b.querySelector('i').textContent = inf.hint || '';
      if (onPick) b.onclick = () => { if (UI.guard()) return; Sound.play.click(); onPick(o); };
      box.appendChild(b);
    }
  },
  afterLevel() { S.pending--; if (S.pending > 0) UI.levelUp(); else UI.play(); },

  openChest(size) {
    mode = 'modal'; Sound.play.chest(); haptic('medium');
    const res = [];
    for (let i = 0; i < size; i++) {
      const ev = S.weapons.find(w => !w.evo && w.lvl >= W_MAX && S.passives[WEAPONS[w.id].evo]);
      if (ev) { ev.evo = true; res.push({ k: 'evo', id: ev.id }); recalc(false); continue; }
      const o = rollOptions(1, true)[0]; res.push(o); applyOption(o);
    }
    if (res.some(r => r.k === 'evo')) { Sound.play.evo(); haptic('heavy'); }
    checkAch(); UI.side();
    $('#chest-title').textContent = res.some(r => r.k === 'evo') ? '¡Evolución!' : size > 1 ? '¡Cofre del jefe!' : '¡Cofre!';
    UI.cards($('#chest-cards'), res, null);
    UI.show('chest');
  },

  pause() {
    if (mode !== 'play' || !S || S.phase === 'dead') return;
    mode = 'modal'; saveRun();
    const box = $('#pause-build'); box.innerHTML = '';
    UI.buildList(box);
    const st = S.st;
    $('#pause-stats').innerHTML = [
      ['❤️ Vida', Math.ceil(P.hp) + '/' + P.maxHp], ['💪 Daño', Math.round(st.might * 100) + '%'], ['📐 Área', Math.round(st.area * 100) + '%'],
      ['⚡ Recarga', Math.round(st.cd * 100) + '%'], ['👟 Velocidad', Math.round(st.speed * 100) + '%'], ['🛡️ Armadura', st.armor],
      ['🧲 Atracción', Math.round(st.magnet * 100) + '%'], ['📘 Exp.', Math.round(st.growth * 100) + '%'], ['🪂 Revivir', S.revives],
    ].map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('');
    UI.settingsInto($('#pause-settings'));
    UI.show('pause');
  },
  buildList(box) {
    for (const w of S.weapons) {
      const d = document.createElement('div'); d.className = 'bi' + (w.evo ? ' evo' : '');
      d.innerHTML = `<em>${WEAPONS[w.id].icon}</em><div><b></b><small></small></div>`;
      d.querySelector('b').textContent = w.evo ? TX.evolutions[w.id].name : TX.weapons[w.id].name;
      d.querySelector('small').textContent = w.evo ? '★ Evolucionada' : '●'.repeat(w.lvl) + '○'.repeat(W_MAX - w.lvl) + '  ' + PASSIVES[WEAPONS[w.id].evo].icon;
      box.appendChild(d);
    }
    for (const id of S.pOrder) {
      const d = document.createElement('div'); d.className = 'bi p';
      d.innerHTML = `<em>${PASSIVES[id].icon}</em><div><b></b><small></small></div>`;
      d.querySelector('b').textContent = TX.passives[id].name; const mx = PASSIVES[id].max || P_MAX;
      d.querySelector('small').textContent = '●'.repeat(S.passives[id]) + '○'.repeat(mx - S.passives[id]);
      box.appendChild(d);
    }
  },
  side() {
    if (!S || !document.body.classList.contains('wide')) return;
    UI.route($('#side-route'));
    const b = $('#side-build'); b.innerHTML = ''; UI.buildList(b);
  },

  nextZone() {
    mode = 'modal';
    if (S.zi === 0 && S.loop === 0) unlock('primer_vuelo');
    if (S.zi === 4 && !S.endless) return UI.finish();
    let nz = S.zi + 1; if (nz > 4) { nz = 0; S.loop++; }
    P.hp = Math.min(P.maxHp, P.hp + P.maxHp * 0.3);
    startZone(nz); saveRun(); UI.zoneIntro();
  },

  finish() {
    unlock('aterrizaje');
    if (S.turb >= 5) unlock('turbulencia5'); if (S.turb >= 10) unlock('turbulencia10');
    Save.d.stats.wins[S.char] = true; if (Object.keys(CHARS).every(c => Save.d.stats.wins[c])) unlock('todos');
    Save.d.turbMax = Math.max(Save.d.turbMax, Math.min(10, S.turb + 1)); Save.write();
    Sound.music('win');
    UI.comic('ending', () => UI.gameOver(true));
  },

  gameOver(win) {
    mode = 'modal';
    const bonus = S.cleared * 40 + Math.floor(S.kills / 25) + S.lvl * 2 + (win ? 150 : 0);
    const total = Math.round((S.coins + bonus) * (1 + S.turb * 0.15) * S.st.greed);
    const st = Save.d.stats;
    Save.d.millas += total; st.millasTotal += total; st.kills += S.kills; st.runs++;
    st.bestTime = Math.max(st.bestTime, Math.floor(S.time)); st.bestKills = Math.max(st.bestKills, S.kills);
    checkAch(); Save.clearRun(); Save.write();
    $('#over-title').textContent = win ? '¡Aterrizaje perfecto!' : 'Vuelo interrumpido';
    $('#over-msg').textContent = win ? 'Pasajeros a salvo. Los gremlins ahora trabajan para la aerolínea.' : pick(TX.gameOver);
    $('#over-stats').innerHTML = [
      ['⏱️ Tiempo', fmtTime(S.time)], ['🗺️ Zona', TX.zones[ZONES[S.zi].id].name + (S.loop ? ' (vuelta ' + (S.loop + 1) + ')' : '')],
      ['⭐ Nivel', S.lvl], ['💀 Gremlins', S.kills], ['🪙 Millas ganadas', '+' + total],
    ].map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('');
    UI.show('over'); if (!win) Sound.music(null);
  },

  comic(kind, done) {
    mode = 'modal';
    const panels = kind === 'intro' ? TX.intro : TX.ending;
    UI._comic = { kind, i: 0, panels, done };
    UI.comicView(); UI.show('comic');
  },
  comicView() {
    const c = UI._comic, p = c.panels[c.i];
    $('#comic-t').textContent = p.t; $('#comic-d').textContent = p.d;
    $('#comic-next').textContent = c.i < c.panels.length - 1 ? 'Siguiente ›' : (c.kind === 'intro' ? '¡A volar!' : 'Ver resultados');
  },
  comicNext(skip) {
    const c = UI._comic; Sound.play.click();
    if (!skip && c.i < c.panels.length - 1) { c.i++; UI.comicView(); return; }
    UI._comic = null; c.done();
  },

  shop() {
    toMenu();
    $('#shop-millas').textContent = Save.d.millas;
    const box = $('#shop-list'); box.innerHTML = '';
    for (const it of SHOP) {
      const l = Save.d.shop[it.id] || 0, cost = Math.round(it.cost * (1 + l * 0.75) / 10) * 10, max = l >= it.max;
      const b = document.createElement('button'); b.className = 'card shop' + (max ? ' max' : Save.d.millas < cost ? ' poor' : '');
      b.innerHTML = `<em>${it.icon}</em><div><b></b><span></span><small></small></div><strong></strong>`;
      b.querySelector('b').textContent = it.name; b.querySelector('span').textContent = it.desc;
      b.querySelector('small').textContent = '●'.repeat(l) + '○'.repeat(it.max - l);
      b.querySelector('strong').textContent = max ? 'MÁX' : '🪙 ' + cost;
      b.onclick = () => {
        if (max || Save.d.millas < cost) { Sound.play.click(); return; }
        Save.d.millas -= cost; Save.d.shop[it.id] = l + 1; Save.write(); Sound.play.coin(); haptic('light'); UI.shop();
      };
      box.appendChild(b);
    }
    UI.show('shop');
  },

  log() {
    toMenu();
    const box = $('#log-list'); box.innerHTML = ''; let n = 0;
    for (const id in TX.achievements) {
      const a = TX.achievements[id], got = !!Save.d.ach[id]; if (got) n++;
      const d = document.createElement('div'); d.className = 'ach' + (got ? ' got' : '');
      d.innerHTML = `<em>${got ? '🏆' : '🔒'}</em><div><b></b><span></span></div>`;
      d.querySelector('b').textContent = got ? a.name : '???'; d.querySelector('span').textContent = a.desc; box.appendChild(d);
    }
    const st = Save.d.stats;
    $('#log-head').textContent = `${n} de ${Object.keys(TX.achievements).length} logros`;
    $('#log-stats').innerHTML = [['Vuelos', st.runs], ['Gremlins derrotados', st.kills], ['Mejor tiempo', fmtTime(st.bestTime)], ['Más gremlins en un vuelo', st.bestKills], ['Maletas rotas', st.maletas], ['Millas totales', st.millasTotal], ['Turbulencia máxima', Save.d.turbMax]]
      .map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('');
    UI.show('log');
  },

  settingsInto(box) {
    const s = Save.d.settings;
    const rows = [['music', '🎵 Música'], ['sfx', '🔊 Efectos'], ['haptics', '📳 Vibración'], ['saver', '🔋 Ahorro de batería (30 fps)'], ['numbers', '🔢 Números de daño']];
    box.innerHTML = '';
    for (const [k, label] of rows) {
      const b = document.createElement('button'); b.className = 'tog' + (s[k] ? ' on' : '');
      b.innerHTML = `<span></span><b>${s[k] ? 'SÍ' : 'NO'}</b>`; b.querySelector('span').textContent = label;
      b.onclick = () => { s[k] = !s[k]; Save.write(); applySettings(); Sound.play.click(); UI.settingsInto(box); };
      box.appendChild(b);
    }
  },
  settings() { toMenu(); UI.settingsInto($('#set-list')); UI.show('settings'); },
};

function setRun(on) {
  const was = document.body.classList.contains('run');
  document.body.classList.toggle('run', on); document.body.classList.toggle('menu', !on);
  if (was !== on) layout();
}
function toMenu() { mode = 'menu'; S = null; P = null; setRun(false); }
// install hint: Safari on iPhone/iPad, top-level page (not the Claude artifact frame), not yet opened from the home screen
const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
function canInstall() {
  let top = true; try { top = window.top === window; } catch (e) { top = false; }
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return ios && top && !standalone && location.protocol === 'https:';
}
// "ready offline" badge: every game file is in the service worker's cache
const OFFLINE_FILES = ['index.html', 'js/texts.js', 'js/data.js', 'js/art.js', 'js/audio.js', 'js/game.js', 'js/render.js', 'js/ui.js'];
function checkOffline() {
  if (!('caches' in window) || !navigator.serviceWorker || !navigator.serviceWorker.controller) return;
  Promise.all(OFFLINE_FILES.map(f => caches.match(new URL(f, location.href).href, { ignoreSearch: true })))
    .then(r => { $('#offline-ok').hidden = !r.every(Boolean); }).catch(() => {});
}
function applySettings() {
  const s = Save.d.settings;
  Sound.set('music', s.music); Sound.set('sfx', s.sfx); numOn = s.numbers; layout();
}
function fmtTime(t) { t = Math.floor(t); return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); }

function saveRun() {
  if (!S || S.phase === 'dead' || BOT) return;
  const snap = {
    char: S.char, turb: S.turb, endless: S.endless, zi: S.zi, loop: S.loop, zt: S.phase === 'boss' ? ZONE_TIME - 4 : S.zt, door: S.phase === 'door', events: S.events,
    time: S.time, hp: P.hp, weapons: S.weapons.map(w => ({ id: w.id, lvl: w.lvl, evo: w.evo })), passives: S.passives, pOrder: S.pOrder,
    xp: S.xp, lvl: S.lvl, next: S.next, kills: S.kills, coins: S.coins, rerolls: S.rerolls, skips: S.skips, revives: S.revives, cleared: S.cleared,
  };
  try { localStorage.setItem(Save.runKey, JSON.stringify(snap)); } catch (e) { /* ignore */ }
}

// ---------- HUD
const hudCache = {};
function hudSet(id, v, prop = 'textContent') { if (hudCache[id] === v) return; hudCache[id] = v; const el = document.getElementById(id); if (prop === 'width' || prop === 'left') el.style[prop] = v; else el[prop] = v; }
function hudTick() {
  hudSet('h-lv', 'Nv ' + S.lvl);
  hudSet('h-xp', (Math.min(1, S.xp / S.next) * 100).toFixed(1) + '%', 'width');
  hudSet('h-time', fmtTime(S.time));
  hudSet('h-kills', '💀 ' + S.kills);
  hudSet('h-coins', '🪙 ' + S.coins);
  const zf = S.phase === 'waves' ? Math.min(1, S.zt / ZONE_TIME) : 1;
  hudSet('h-plane', ((S.zi + zf) / 5 * 100).toFixed(1) + '%', 'left');
  const b = S.boss;
  hudSet('h-boss-on', b ? 'on' : '', 'className');
  if (b) { hudSet('h-boss-name', TX.bosses[b.type].name); hudSet('h-boss-hp', (Math.max(0, b.hp / b.maxHp) * 100).toFixed(1) + '%', 'width'); }
  const icons = S.weapons.map(w => WEAPONS[w.id].icon + (w.evo ? '★' : '<sub>' + w.lvl + '</sub>')).join('') + ' ' + S.pOrder.map(id => PASSIVES[id].icon).join('');
  hudSet('h-build', icons, 'innerHTML');
}

// ---------- layout
function layout() {
  const wide = innerWidth >= 700 && innerHeight >= 500;
  document.body.classList.toggle('wide', wide);
  const st = $('#stage').getBoundingClientRect();
  view.w = Math.max(100, st.width); view.h = Math.max(100, st.height);
  view.dpr = Math.min(window.devicePixelRatio || 1, Save.d.settings.saver ? 1.25 : 2);
  cv.width = Math.round(view.w * view.dpr); cv.height = Math.round(view.h * view.dpr);
  view.scale = clamp(Math.sqrt(view.w * view.h / 280000), 0.72, 2.2);
  view.ww = view.w / view.scale; view.wh = view.h / view.scale;
  if (S) { UI.side(); if (mode !== 'play' && zoneDef) render(0); }
}

// ---------- input: floating joystick + keyboard
const joy = { id: null, bx: 0, by: 0, x: 0, y: 0 };
const JR = 56;
function stageXY(e) { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
cv.addEventListener('pointerdown', e => {
  Sound.init();
  if (mode !== 'play') return;
  if (joy.id !== null && joy.id !== e.pointerId && cv.hasPointerCapture(joy.id)) return;   // a second finger never steals the stick
  const [x, y] = stageXY(e); joy.id = e.pointerId; joy.bx = x; joy.by = y; joy.x = x; joy.y = y;
  try { cv.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
});
cv.addEventListener('pointermove', e => {
  if (e.pointerId !== joy.id) return;
  const [x, y] = stageXY(e); let dx = x - joy.bx, dy = y - joy.by; const d = Math.hypot(dx, dy);
  if (d > JR) { joy.bx = x - dx / d * JR; joy.by = y - dy / d * JR; dx = x - joy.bx; dy = y - joy.by; }
  joy.x = x; joy.y = y;
  joyApply();
});
function joyApply() {
  if (joy.id === null || mode !== 'play') return;
  const dx = joy.x - joy.bx, dy = joy.y - joy.by, m = Math.hypot(dx, dy);
  const f = m < 4 ? 0 : Math.min(1, 0.25 + 0.75 * (m - 4) / (JR * 0.6));   // small dead zone, full speed at 60 % of the ring
  input.x = m ? dx / m * f : 0; input.y = m ? dy / m * f : 0;
}
const joyEnd = e => { if (e.pointerId !== joy.id) return; joy.id = null; input.x = input.y = 0; };
// iOS: never let a drag during play scroll, zoom or rubber-band the page
for (const t of ['touchstart', 'touchmove']) document.addEventListener(t, e => { if (mode === 'play' && e.target === cv) e.preventDefault(); }, { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault());
cv.addEventListener('pointerup', joyEnd); cv.addEventListener('pointercancel', joyEnd);
const keys = {};
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code === 'Escape' || e.code === 'KeyP') { if (mode === 'play') UI.pause(); else if ($('#pause').classList.contains('on')) UI.play(); }
  keyInput();
});
addEventListener('keyup', e => { keys[e.code] = false; keyInput(); });
function keyInput() {
  if (joy.id !== null) return;
  input.x = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  input.y = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
}
function drawJoystick() {
  if (joy.id === null || mode !== 'play') return;
  const d = view.dpr; ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(joy.bx, joy.by, JR, 0, TAU); ctx.fill(); ctx.stroke();
  const dx = joy.x - joy.bx, dy = joy.y - joy.by, m = Math.hypot(dx, dy), k = m > JR ? JR / m : 1;
  ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.beginPath(); ctx.arc(joy.bx + dx * k, joy.by + dy * k, 24, 0, TAU); ctx.fill();
}

// ---------- bot (automated play for testing: ?bot&speed=8)
function botThink() {
  let vx = 0, vy = 0;
  for (const e of E) { if (e.dead) continue; const dx = P.x - e.x, dy = P.y - e.y, d2 = dx * dx + dy * dy; const R = e.boss ? 260 : 130; if (d2 < R * R) { const w = (e.boss ? 9 : 1) / Math.max(d2, 100); vx += dx * w; vy += dy * w; } }
  for (const b of EB) { const dx = P.x - b.x, dy = P.y - b.y, d2 = dx * dx + dy * dy; if (d2 < 120 * 120) { vx += dx * 2 / Math.max(d2, 50); vy += dy * 2 / Math.max(d2, 50); } }
  let goal = S.door || S.chests.find(c => !c.dead) || ITEMS.find(i => i.type === 'food' && P.hp < P.maxHp * 0.6) || null;
  if (!goal) { let bd = 1e9; for (const g of GEMS) { const d = Math.hypot(g.x - P.x, g.y - P.y); if (d < bd && d < 450) { bd = d; goal = g; } } }
  if (goal) { const dx = goal.x - P.x, dy = goal.y - P.y, d = Math.hypot(dx, dy) || 1; const w = S.door || goal.type === 'chest' ? 0.05 : 0.025; vx += dx / d * w; vy += dy / d * w; }
  const c = ARENA / 2; vx += (c - P.x) * 0.00002; vy += (c - P.y) * 0.00002;
  const m = Math.hypot(vx, vy); input.x = m > 1e-4 ? vx / m : 0; input.y = m > 1e-4 ? vy / m : 0;
}
function botModal() {
  const on = [...$$('.screen.on')].map(s => s.id)[0];
  if (performance.now() - shownAt < 50) return;
  if (on === 'levelup') {
    shownAt = 0;
    const score = o => o.k === 'w' && o.up ? 3 : o.k === 'p' && S.weapons.some(w => WEAPONS[w.id].evo === o.id) ? 2.5 : o.k === 'w' && S.weapons.length < 4 ? 2 : 1;
    const o = UI._opts.slice().sort((a, b) => score(b) - score(a))[0]; applyOption(o); UI.afterLevel();
  }
  else if (on === 'chest' || on === 'zone') UI.play();
  else if (on === 'comic') UI.comicNext(true);
}

// ---------- main loop
let lastT = performance.now(), acc = 0, frameN = 0;
const perf = { u: 0, n: 0, r: 0, f: 0 };
function loop(ts) {
  requestAnimationFrame(loop);
  frameN++;
  const slow = Save.d.settings.saver || mode !== 'play';
  if (slow && (frameN & 1)) return;
  let dt = Math.min(0.1, (ts - lastT) / 1000); lastT = ts;
  if (BOT && S && mode !== 'play') botModal();
  if (mode === 'play' && S) {
    if (BOT) botThink();
    acc += dt * BOT_SPEED; let n = 0;
    const t0 = performance.now();
    while (acc >= STEP && n < 6 * BOT_SPEED) { update(STEP); acc -= STEP; n++; if (S.pending > 0 || mode !== 'play') break; }
    perf.u += performance.now() - t0; perf.n += n;
    if (acc > STEP * 6) acc = 0;
    updateCamera(dt);
    hudTick();
    const t1 = performance.now(); render(dt); drawJoystick(); perf.r += performance.now() - t1; perf.f++;
    if (S.pending > 0 && S.phase !== 'dead' && mode === 'play') UI.levelUp();
    if (S.time % 30 < STEP * BOT_SPEED * 2) saveRun();
  } else if (mode === 'menu') renderTitle(ts / 1000);
  if (UI._comic) { const c = $('#comic-cv'), g = c.getContext('2d'); const r = c.getBoundingClientRect(); const d = Math.min(2, devicePixelRatio || 1); if (c.width !== Math.round(r.width * d)) { c.width = Math.round(r.width * d); c.height = Math.round(r.height * d); } g.setTransform(d, 0, 0, d, 0, 0); drawPanel(g, UI._comic.kind, UI._comic.i, r.width, r.height, ts / 1000); }
}

// ---------- wiring
// in-page confirmation: the first tap arms the button, a second tap within 3 s confirms
function sure(btn, fn) {
  if (btn.dataset.armed) { delete btn.dataset.armed; btn.textContent = btn.dataset.label; fn(); return; }
  btn.dataset.label = btn.textContent; btn.dataset.armed = '1'; btn.textContent = '¿Seguro? Toca otra vez';
  setTimeout(() => { if (btn.dataset.armed) { delete btn.dataset.armed; btn.textContent = btn.dataset.label; } }, 3000);
}
function bind(id, fn) { $(id).addEventListener('click', e => { Sound.init(); if (UI.guard()) return; Sound.play.click(); fn(e); }); }
function boot() {
  Save.load();
  Art.build();
  applySettings();
  bind('#btn-play', () => UI.chars());
  bind('#btn-continue', () => UI.resume());
  bind('#btn-shop', () => UI.shop());
  bind('#btn-log', () => UI.log());
  bind('#btn-settings', () => UI.settings());
  bind('#btn-install', () => UI.show('install'));
  for (const b of $$('.back')) b.addEventListener('click', () => { if (UI.guard()) return; Sound.play.click(); UI.title(); });
  bind('#btn-go', () => UI.start());
  bind('#turb-minus', () => { UI._turb = Math.max(0, (UI._turb || 0) - 1); UI.turbView(); });
  bind('#turb-plus', () => { UI._turb = Math.min(Save.d.turbMax, (UI._turb || 0) + 1); UI.turbView(); });
  bind('#btn-mode', () => { UI._endless = !UI._endless; UI.turbView(); });
  bind('#zone-go', () => UI.play());
  bind('#chest-go', () => UI.play());
  bind('#btn-reroll', () => { S.rerolls--; UI.levelUp(); });
  bind('#btn-skip', () => { S.skips--; S.coins += 5; UI.afterLevel(); });
  bind('#btn-pause', () => UI.pause());
  bind('#pause-go', () => UI.play());
  bind('#pause-quit', e => sure(e.currentTarget, () => UI.gameOver(false)));
  bind('#over-again', () => UI.chars());
  bind('#over-shop', () => UI.shop());
  bind('#over-menu', () => UI.title());
  bind('#comic-next', () => UI.comicNext(false));
  bind('#comic-skip', () => UI.comicNext(true));
  bind('#set-reset', e => sure(e.currentTarget, () => { try { localStorage.removeItem(Save.key); } catch (er) { /* ignore */ } Save.clearRun(); Save.load(); applySettings(); UI.title(); }));

  addEventListener('resize', layout);
  if (window.visualViewport) visualViewport.addEventListener('resize', layout);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (mode === 'play') UI.pause(); else saveRun(); Sound.suspend(true); }
    else Sound.suspend(false);
  });
  addEventListener('pagehide', saveRun);
  document.addEventListener('gesturestart', e => e.preventDefault());
  document.addEventListener('dblclick', e => e.preventDefault());

  layout();
  UI.title();
  requestAnimationFrame(loop);
  // Blender renders of heroes and bosses replace the procedural sprites when present
  Art.loadImages(IMG_LIST).then(() => { if (mode === 'menu' && $('#chars').classList.contains('on')) UI.chars(); });
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => setTimeout(checkOffline, 1500));
    navigator.serviceWorker.ready.then(() => setTimeout(checkOffline, 1500)).catch(() => {});
  }
  if (BOT || params.has('zone')) {
    if (BOT) { Save.d.settings.sfx = false; Save.d.settings.music = false; applySettings(); }
    UI._char = params.get('char') || 'pip'; UI._turb = +params.get('turb') || 0; Save.d.seenIntro = true; UI.start();
    const z = +params.get('zone') || 0;
    if (z) { for (let i = 0; i < z * 9; i++) applyOption(rollOptions(1, false)[0]); S.lvl = 1 + z * 9; S.next = xpNeed(S.lvl); startZone(z); UI.zoneIntro(); }
    if (params.get('zt')) S.zt = +params.get('zt');
  }
  window.__g = { get S() { return S; }, get mode() { return mode; }, E, PR, UI, perf };
}
const IMG_LIST = [];
boot();
