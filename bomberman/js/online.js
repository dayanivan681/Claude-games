// Online battles: friends in the same arena, each on their own phone. The host's phone runs the battle with the rules in index.html;
// the guests' phones send it what their player does and replay what it says happens. So that it feels immediate for everyone:
//  · a guest's own bomber moves on their phone at once, and their bombs and pick-ups show at once too; the host confirms them a blink later
//  · each phone decides whether the blast caught its own player, by what that player saw
//  · everybody else is shown a moment late, as little as the connection allows, so that they glide instead of jumping
// js/net.js carries the messages. No accounts: a name and the room's code is all there is. In the game, `NET` is what this returns.
window.Online = game => {
'use strict';
const { G, PALS, ITEMS, AVATARS, COLS, ROWS, EMPTY, HARD, SOFT, DIRS, BUILD, store, $, show, banner, toast, Sound, haptic } = game;
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname), ASKED = new URLSearchParams(location.search), OTHER = LOCAL && ASKED.get('relay');
const RELAY = OTHER || 'wss://bomblast-salas.vercel.app/api/ws', HOME = 'https://dayanivan681.github.io/Claude-games/bomberman/';
const WEB = LOCAL || location.hostname.endsWith('.github.io');   // inside a Claude artifact nothing outside can be reached
const PHASES = ['intro', 'play', 'roundEnd', 'results'], TYPES = Object.keys(ITEMS), N = COLS * ROWS, TICK = 1000 / 30;
const CPU = ['EXPLORADOR', 'PUNK', 'NINJA', 'REY'], WORLDS = { random: 'al azar', forest: 'bosque', desert: 'desierto', snow: 'nieve', volcano: 'volcán' };
const now = () => performance.now(), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), cent = v => Math.round(v * 100), bit = (on, n) => on ? n : 0;
const LETTERS = 'BCDFGHJKMNPQRSTVWXYZ23456789';   // no vowels (no words) and nothing that looks like something else
const rand = n => [...crypto.getRandomValues(new Uint8Array(n))].map(v => LETTERS[v % LETTERS.length]).join('');
const clean = s => String(s || '').replace(/[^\p{L}\p{N} ._!?-]/gu, '').trim().slice(0, 10).toUpperCase();   // names come from other phones: nothing that could be markup
const toCode = s => String(s || '').toUpperCase().replace(/[^A-Z2-9]/g, '').slice(0, 4);
let pid = store.get('pid', ''); if (!pid) store.set('pid', pid = rand(16));   // who this phone is, for its place to be kept
const session = rand(6);

let net = null, boss = false, room = null, seat = -1, match = 0, version = 0;   // room: what everybody in it sees; the host's copy is the good one
let clock = 0, secs = 0, stirred = 0, offline = false, status = '', busy = false, code = '', sentAt = 0, seatsHtml = '';
const O = {
  on: false,       // an online battle is being played
  hold: false,     // the round is dealt and waits for every phone to have it ready
  frozen: false,   // a guest: this player can't move, because the host can't be heard or the CPU has the controls
  still: false,    // a guest: nothing moves, the host can't be heard
  get host() { return O.on && boss; }, get guest() { return O.on && !boss; }, get room() { return !!net; }, get world() { return room.world; },
};

// What another phone sends is played back a little late: just enough to have the next step in hand when it is needed, which depends on
// how unevenly it arrives. Its items carry `t`, that phone's clock.
function reel() {
  const lags = []; let late = null, odd = 0;
  const R = {
    buf: [], cur: null,
    add(it) {
      const lag = now() - it.t;
      if (late !== null && Math.abs(lag - late) > 900) { if (++odd < 6) return; lags.length = 0; late = null; R.clear(); }   // its clock jumped (it was asleep): start over
      odd = 0; lags.push(lag); if (lags.length > 45) lags.shift();
      const s = lags.slice().sort((a, b) => a - b), want = s[Math.floor((s.length - 1) * 0.92)] + TICK + 5;
      late = late === null ? want : late + clamp(want - late, -1, 4);
      if (R.cur && it.t <= R.cur.t) return;
      let k = R.buf.length; while (k && R.buf[k - 1].t > it.t) k--;
      if (!k || R.buf[k - 1].t !== it.t) R.buf.splice(k, 0, it);
    },
    run(step) {   // → how far we are from the current item to the next, 0 to 1
      const t = now() - late;
      while (R.buf.length && R.buf[0].t <= t) { R.cur = R.buf.shift(); if (step) step(R.cur); }
      const a = R.cur, b = R.buf[0]; return a && b ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 0;
    },
    clear() { R.buf.length = 0; R.cur = null; }, get late() { return late; },
  };
  return R;
}
function glide(p, a, b, k) {   // a and b: { x, y, f (facing), m (moving) }
  if (!b || Math.abs(b.x - a.x) + Math.abs(b.y - a.y) > 1.5) b = a;
  p.x = a.x + (b.x - a.x) * k; p.y = a.y + (b.y - a.y) * k; p.face = a.f; p.nm = a.m;
}
const packGrid = g => { let s = ''; for (let j = 0; j < N; j += 3) s += String.fromCharCode(35 + (g[j] | (g[j + 1] || 0) << 2 | (g[j + 2] || 0) << 4)); return s; };
const cellOf = (s, j) => s.charCodeAt(j / 3 | 0) - 35 >> j % 3 * 2 & 3;
const packItems = () => { const out = []; G.items.forEach((it, j) => { if (it) out.push(j * 16 + TYPES.indexOf(it)); }); return out; };
const byId = id => G.players.find(p => p.id === id) || null;

// ================= the host =================
const guests = new Map();   // by how js/net.js calls them → { mark, id, seat, k (its page), reel, ack, skip, ready, epoch, last, saw, rtt }
const out = new Set();      // who was shown the door
let evs = [], evId = 0, bombId = 0, deal = null, dealtAt = 0, shots = 0, endAt = 0;
const guestAt = s => s && s.on && [...guests.values()].find(g => g.id === s.id) || null, playerOf = g => G.players.find(p => p.g === g);
function say() {
  room.v = version = Math.max(version + 1, Date.now()); room.ms = room.seats.map(s => { const g = guestAt(s); return g ? Math.round(g.rtt) : 0; });
  net.all(JSON.stringify({ t: 'sala', ...room }), true); draw();
}
const people = () => room ? room.seats.filter(s => s && s.on).length : 0;

function hello(p, m) {
  const no = por => net.send(p.i, JSON.stringify({ t: 'no', por, b: BUILD }), true);
  if (out.has(p.id)) return no('fuera');
  if (m.b !== BUILD) return no('version');
  const S = room.seats, name = clean(m.n) || 'AMIGO'; let k = S.findIndex(s => s && s.id === p.id);
  const fresh = k < 0; if (fresh) { k = [1, 2, 3, 0].find(i => !S[i]) ?? [1, 2, 3, 0].find(i => !S[i].on) ?? -1; if (k < 0) return no('llena'); }
  const back = !fresh && !S[k].on;
  if (!O.on && Number.isInteger(m.s) && m.s >= 0 && m.s < 4 && !S[m.s]) { S[k] = null; k = m.s; }
  S[k] = { id: p.id, n: name, on: true };
  let g = guests.get(p.i);
  if (!g || g.id !== p.id || g.k !== m.k) {
    for (const [i, q] of guests) if (q.id === p.id) guests.delete(i);
    guests.set(p.i, g = { mark: p.i, id: p.id, k: m.k, reel: reel(), ack: 0, skip: true, ready: 0, epoch: 1, last: now(), saw: 0, rtt: 0 });
  }
  g.seat = k; g.rtt = p.rtt;
  const q = O.on && byId(k); if (q && !q.human && q.g !== g) { q.g = g; q.name = name; hand(q); }   // the CPU was keeping the seat
  if (fresh || back) { stirred = now(); toast(`${name} ${back ? 'volvió' : 'entró'}`); Sound.play.reveal(); haptic('light'); }
  say();
}
function parted(p, left) {   // left: on purpose
  const g = guests.get(p.i); if (!g) return;
  guests.delete(p.i); const s = room.seats[g.seat]; if (!s || s.id !== g.id) return;
  if (left && !O.on) room.seats[g.seat] = null; else { s.on = false; s.since = now(); }
  const q = playerOf(g); if (q) { q.g = null; toCpu(q); }
  toast(`${s.n} ${left ? 'salió' : 'se desconectó'}`, O.on ? 'Sigue la CPU por ahora' : ''); say();
}
const toCpu = p => { p.far = false; p.path = null; p.think = 0; };
function hand(p) { const g = p.g; g.epoch++; g.reel.clear(); g.last = g.saw = now(); p.far = true; p.nm = false; }   // this player's phone has the controls, from where the bomber is now
function fromGuest(p, m) {
  const g = guests.get(p.i);
  if (Array.isArray(m)) { if (g) packet(g, m); }
  else if (m.t === 'yo') hello(p, m);
  else if (m.t === 'falta') { if (g && O.on && deal) net.send(p.i, dealText(), true); }
  else if (m.t === 'ausente') { const q = g && playerOf(g); if (q && q.far && !O.hold) { toCpu(q); g.gone = m.at; } }
  else if (m.t === 'chao') parted(p, true);
}
// One guest's news: where they are, and what they did since the last one we confirmed (each thing is repeated until we do).
function packet(g, [mt, r, e, t, x, y, bits, saw, acts]) {
  if (!O.on || mt !== match || t <= g.gone) return;   // (gone: sent before leaving the app, and late)
  g.last = now(); if (saw > g.saw) g.saw = saw;
  const p = playerOf(g); if (!p || r !== G.round) return;
  g.ready = r; const list = Array.isArray(acts) ? acts : [];
  if (!p.far) { hand(p); g.skip = true; }   // back after a silence
  if (g.skip) { g.skip = false; if (list.length) g.ack = list[list.length - 1][0]; }   // whatever they tried meanwhile came to nothing
  if (e === g.epoch && Number.isFinite(x + y + t)) g.reel.add({ t, x: clamp(x / 100, 1, COLS - 2), y: clamp(y / 100, 1, ROWS - 2), f: bits & 3, m: !!(bits & 4) });
  for (const a of list) if (a[0] > g.ack) { g.ack = a[0]; perform(p, a); }
}
function perform(p, [, k, a, b, c]) {
  if (G.phase !== 'play' && G.phase !== 'roundEnd') return;
  const near = (x, y) => Math.abs(p.x - x) + Math.abs(p.y - y) < 3;
  if (k === 'b') {   // the bomb button, pressed at (a, b) facing c
    const { x, y, face } = p; if (near(a / 100, b / 100)) { p.x = clamp(a / 100, 1, COLS - 2); p.y = clamp(b / 100, 1, ROWS - 2); } p.face = c & 3;
    (p.throw && game.gloveBomb(p) && game.throwBomb(p)) || game.placeBomb(p);
    p.x = x; p.y = y; p.face = face;
  } else if (k === 't') game.detonate(p);
  else if (k === 'k') { const q = G.bombs.find(q => q.nid === a), d = DIRS[b & 3]; if (q && p.kick && !q.mv && !q.fly && near(q.x, q.y)) game.tryKick(q, d[0], d[1]); }
  else if (k === 'i') { const it = G.items[a]; if (it && G.grid[a] === EMPTY && near(a % COLS, a / COLS | 0)) { G.items[a] = null; game.applyItem(p, it); O.took(p, it, a); } }
  else if (k === 'd') game.killPlayer(p, byId(a), b >= 0 && b < N ? b : -1);
}
// What the guests' phones must replay goes in every message for a while, so a lost one doesn't matter.
function happened(...e) { if (O.host) evs.push({ t: now(), e: [++evId, ...e] }); }
O.took = (p, type, j) => happened('i', p.id, TYPES.indexOf(type), j);
O.blast = (b, cx, cy, arms) => happened('x', b.nid || 0, cx, cy, ...arms.map(a => a * 2), b.power, b.owner.id);
O.fell = j => happened('f', j);
O.rolled = () => happened('k');
O.deal = (w, s) => {   // a round begins: everything the others need to build the same arena
  evs = []; dealtAt = now(); endAt = 0; O.hold = true; deal = { t: 'ronda', m: match, r: G.round, w, s, it: packItems(), to: G.target };
  for (const p of G.players) if (p.g) hand(p);
  net.all(dealText(), true);
};
const dealText = () => JSON.stringify({ ...deal, v: version, c: G.players.map(p => [p.id, p.name, p.wins]) });
const cast = () => room.seats.map((s, k) => { const g = guestAt(s); return s ? { seat: k, me: k === seat, name: s.n, g, far: !!g } : room.cpu ? { seat: k, me: false, name: CPU[k], g: null, far: false } : null; }).filter(Boolean);
async function launch() {
  if (!net || busy) return;
  room.seats = room.seats.map(s => s && s.on ? s : null);
  if (cast().length < 2) { tell('Falta un rival: invita a alguien o pon la CPU.'); return; }
  busy = true; tell(''); await game.ready(room.world); busy = false; if (!net) return;
  match = room.playing = Date.now() % 1e9; O.on = true; O.frozen = O.still = false; say();
  game.newBattle(Math.max(0, room.cpu - 1), room.rounds, false, cast());
}
const over = () => G.players.some(p => p.winner && p.wins >= G.target);
function nextRound() {
  if (!O.host || G.phase !== 'results' || over()) return;
  if (cast().length < 2) { toast('Ya no quedan rivales'); rest(); return; }
  game.cast(cast()); game.startRound();
}
function hostFrame(t, gap) {
  if (gap > 1) for (const g of guests.values()) g.last = g.saw = t;   // it was this phone that slept
  if (O.hold && (t - dealtAt > 9000 || G.players.every(p => !p.far || p.g.ready === G.round))) begin();
  for (const p of G.players) {
    if (!p.far) continue; const g = p.g;
    if (!O.hold && t - g.last > 4000) { toCpu(p); toast(`${p.name} no responde`, 'Sigue la CPU por ahora'); continue; }
    const k = g.reel.run(), a = g.reel.cur;
    if (a && p.alive) glide(p, a, g.reel.buf[0], k); else p.nm = false;
  }
  note(O.hold && t - dealtAt > 700 ? 'Esperando a los demás…' : '');
  if (G.phase !== 'results' || over()) return;
  if (!endAt) endAt = t; const left = Math.ceil((endAt + 6000 - t) / 1000), el = $('rmIn');   // the next round starts by itself
  if (left <= 0) nextRound(); else if (el && el.textContent !== `EN ${left}…`) el.textContent = `EN ${left}…`;
}
function shoot(t) {   // this moment of the battle, for the guests
  const full = ++shots % 6 === 0 || G.phase === 'results';
  while (evs.length && t - evs[0].t > 800) evs.shift();
  const s = [match, G.round, Math.round(t), PHASES.indexOf(G.phase), Math.round(G.phaseT * 1000), cent(G.timeLeft), bit(G.fast, 1) | bit(O.hold, 2),
    G.players.map(p => [p.id, cent(p.x), cent(p.y), p.face | bit(p.moving, 4) | bit(p.alive, 8) | bit(p.winner, 16) | bit(p.g && !p.far, 32), p.g ? p.g.epoch : 0, p.g ? p.g.ack : 0]),
    G.bombs.map(b => [b.nid || (b.nid = ++bombId), b.owner.id, cent(b.x), cent(b.y), cent(b.z || 0), cent(b.timer), bit(b.remote, 1) | bit(b.chain, 2) | bit(b.pierce, 4) | bit(b.fly, 8), b.power]),
    evs.map(q => q.e)];
  if (full) s.push([packGrid(G.grid), packItems(), G.players.map(p => [Math.round(p.shieldT * 10), p.bombs, p.power, cent(p.speed), bit(p.kick, 1) | bit(p.remote, 2) | bit(p.bpass, 4) | bit(p.wpass, 8) | bit(p.pierce, 16) | bit(p.throw, 32), p.wins, p.active])]);
  net.all(JSON.stringify(s), false);
}

// ================= a guest =================
let film = reel(), ready = 0, readyAt = 0, loading = '', lastEv = 0, epoch = 0, heard = 0, shot = 0, askedAt = 0, actId = 0, acked = true;
const acts = [], claimed = new Map();   // what this player did that the host hasn't confirmed; the power-ups they took as far as this phone can tell
const did = (...a) => { acts.push([++actId, ...a]); acked = false; if (acts.length > 30) acts.shift(); };
const greet = s => net.send('0', JSON.stringify({ t: 'yo', n: store.get('nick', ''), b: BUILD, k: session, s }), true);
const ask = () => { if (now() - askedAt > 500) { askedAt = now(); net.send('0', '{"t":"falta"}', true); } };

function fromHost(m) {
  heard = now();
  if (Array.isArray(m)) { shot = heard; film.add({ t: m[2], m }); }
  else if (m.t === 'sala') {
    if (!(m.v > version) || !Array.isArray(m.seats)) return;
    version = m.v; room = { ...m, host: clean(m.host), seats: [0, 1, 2, 3].map(k => { const s = m.seats[k]; return s ? { id: String(s.id), n: clean(s.n), on: !!s.on } : null; }) };
    const at = room.seats.findIndex(s => s && s.id === pid); if (at >= 0 && seat < 0) { status = ''; Sound.play.reveal(); } seat = at;
    if (seat < 0) greet();
    if (!O.on) game.want(room.world);   // so that the arena is here when it starts
    if (O.on) for (const p of G.players) { const s = room.seats[p.id]; if (s && !p.human) p.name = s.n; }
    if (!room.playing) { match = 0; loading = ''; if (O.on) rest(); } else if (seat >= 0 && room.playing !== match) ask();
    draw();
  } else if (m.t === 'ronda') dealt(m);
  else if (m.t === 'no') refused(m.por, m.b);
  else if (m.t === 'chao') leave(`${room ? room.host : 'El anfitrión'} cerró la sala.`);
}
async function dealt(d) {
  const key = d.m + '/' + d.r; if (loading === key || (O.on && d.m === match && d.r === ready) || seat < 0) return;
  loading = key; match = d.m; tell('Preparando la arena…');
  await game.ready(d.w); if (!net || loading !== key) return;
  loading = ''; tell(''); O.on = O.hold = true; O.frozen = O.still = false; ready = d.r; epoch = 0; acts.length = 0; acked = true; claimed.clear(); shot = readyAt = now();
  game.joinRound({ ...d, to: d.to | 0, r: d.r | 0, it: d.it.map(v => [v >> 4, TYPES[v & 15]]).filter(q => q[0] < N && q[1]), c: d.c.map(([k, n, w]) => ({ seat: k, me: k === seat, name: clean(n), wins: w | 0, far: k !== seat, auto: false })).filter(q => PALS[q.seat]) });
}
function apply({ m: [mt, r, , ph, pt, tl, flags, P, B, E, F] }) {
  if (mt !== match || r !== ready) { if (!loading && seat >= 0 && (mt !== match || r > ready)) ask(); return; }
  const phase = PHASES[ph], h = G.hero;
  G.fast = !!(flags & 1); if (O.hold && !(flags & 2)) begin();
  if (phase === G.phase) { if (phase === 'intro') G.phaseT = pt / 1000; }
  else if (phase !== 'results') {
    if (phase === 'play') { banner('¡YA!', '', 0.6, 'white'); Sound.play.go(); } else if (phase === 'roundEnd') game.cineSlow(0.4, 0.9);
    G.phase = phase; G.phaseT = pt / 1000;
  }
  if (Math.abs(G.timeLeft - tl / 100) > 0.12) G.timeLeft = tl / 100;
  for (const e of E) if (e[0] > lastEv) { lastEv = e[0]; replay(e); }
  // the bombers: this phone's is where it says, unless the host has just placed it; the others are moved in guestFrame
  P.forEach(([id, x, y, bits, e, ack], i) => {
    const p = byId(id), live = !!(bits & 8); if (!p) return;
    p.winner = !!(bits & 16);
    if (p.human) {
      while (acts.length && acts[0][0] <= ack) acts.shift(); acked = !acts.length;
      p.auto = !!(bits & 32); if (e !== epoch) { epoch = e; p.x = x / 100; p.y = y / 100; }
    }
    if (live !== p.alive && (!p.human || acked)) { p.alive = live; p.deadT = live ? 0 : 2; }
    if (!F) return;
    const [sh, bombs, power, speed, pw, wins, active] = F[2][i]; p.wins = wins;
    if (p.human && !acked) return;
    if (Math.abs(p.shieldT - sh / 10) > 0.6) p.shieldT = sh / 10;
    Object.assign(p, { bombs, power, speed: speed / 100, kick: !!(pw & 1), remote: !!(pw & 2), bpass: !!(pw & 4), wpass: !!(pw & 8), pierce: !!(pw & 16), throw: !!(pw & 32), active });
  });
  // the bombs
  const seen = new Set();
  for (const [nid, id, x, y, z, timer, bits, power] of B) {
    const owner = byId(id), cx = Math.round(x / 100), cy = Math.round(y / 100), fly = !!(bits & 8); if (!owner) continue;
    seen.add(nid); let b = G.bombs.find(b => b.nid === nid);
    if (!b && owner.human && (b = G.bombs.find(b => !b.nid && b.tx === cx && b.ty === cy))) b.nid = nid;   // the one put down here before the host knew
    if (!b) {
      b = { nid, tx: cx, ty: cy, x: cx, y: cy, z: 0, timer: timer / 100, power, owner, passers: new Set(), mv: null, chain: 0, born: G.t, dead: false, fly };
      if (h && h.alive && game.overlapTile(h, cx, cy)) b.passers.add(h);
      G.bombs.push(b); if (!fly) G.bombGrid[cy * COLS + cx] = b; owner.placeT = 0.22; Sound.play.place();
    }
    b.remote = !!(bits & 1); b.pierce = !!(bits & 4); if (bits & 2) b.chain = b.chain || 1;
    if (Math.abs(b.timer - timer / 100) > 0.1) b.timer = timer / 100;
    move(b, x / 100, y / 100, z / 100, fly);
  }
  for (const b of G.bombs.slice()) if (b.nid ? !seen.has(b.nid) : now() - b.at > 700 + 2 * (net.peers.get('0') || { rtt: 0 }).rtt) { drop(b); if (!b.nid) b.owner.active = Math.max(0, b.owner.active - 1); }
  if (F) mend(F[0], F[1]);
  if (phase === 'results' && G.phase !== 'results') { G.phase = phase; G.fast = false; game.showResults(G.players.find(p => p.winner) || null); }
}
function move(b, x, y, z, fly) {
  const cx = Math.round(x), cy = Math.round(y), at = b.ty * COLS + b.tx, to = cy * COLS + cx;
  if ((fly || to !== at) && G.bombGrid[at] === b) G.bombGrid[at] = null;
  b.x = x; b.y = y; b.z = z; b.tx = cx; b.ty = cy; b.fly = fly;
  if (!fly && !G.bombGrid[to]) { G.bombGrid[to] = b; const h = G.hero; if (h && h.alive && game.overlapTile(h, cx, cy)) b.passers.add(h); }
}
function drop(b) { b.dead = true; const i = G.bombs.indexOf(b), at = b.ty * COLS + b.tx; if (i >= 0) G.bombs.splice(i, 1); if (G.bombGrid[at] === b) G.bombGrid[at] = null; }
function replay([, k, a, b, c, ...rest]) {
  if (k === 'x') {
    const [a0, a1, a2, a3, power, id] = rest, q = G.bombs.find(q => a && q.nid === a) || G.bombs.find(q => !q.nid && q.tx === b && q.ty === c);
    if (q) { drop(q); q.owner.active = Math.max(0, q.owner.active - 1); }
    game.replayBlast(b, c, [a0 / 2, a1 / 2, a2 / 2, a3 / 2], power, byId(id));
  } else if (k === 'i') { const p = byId(a), mine = p && p.human && claimed.has(c); claimed.delete(c); G.items[c] = null; if (p && !mine) game.applyItem(p, TYPES[b]); }
  else if (k === 'd') { const p = byId(a); if (p) game.killPlayer(p, byId(b)); }
  else if (k === 'f') G.falling.push({ j: a, t: 0 });
  else if (k === 'k') Sound.play.kick();
}
function mend(grid, items) {   // whatever a gap in the connection may have left out
  const falling = new Set(G.falling.map(f => f.j)), t = now(), there = new Map(items.map(v => [v >> 4, TYPES[v & 15]]));
  for (let j = 0; j < N; j++) {
    const is = cellOf(grid, j), was = G.grid[j];
    if (is === HARD && was !== HARD && !falling.has(j)) { G.grid[j] = HARD; G.landed.push(j); game.paintHardToBg(j % COLS, j / COLS | 0); }
    else if (is !== SOFT && is !== HARD && was === SOFT) G.grid[j] = EMPTY; else if (is === SOFT && was === EMPTY) G.grid[j] = SOFT;
    if (!claimed.has(j)) G.items[j] = there.get(j) || null; else if (t - claimed.get(j) > 1500) claimed.delete(j);
  }
}
function guestFrame(t) {
  const k = film.run(apply), fits = q => q && q.m[0] === match && q.m[1] === ready ? q.m : null, a = fits(film.cur), b = a && fits(film.buf[0]); if (!O.on) return;
  if (a) {
    const spot = (m, id) => { const q = m && m[7].find(q => q[0] === id); return q && { x: q[1] / 100, y: q[2] / 100, f: q[3] & 3, m: !!(q[3] & 4) }; };
    for (const p of G.players) if ((!p.human || p.auto) && p.alive) { const s = spot(a, p.id); if (s) glide(p, s, spot(b, p.id), k); }
    if (b) for (const q of a[8]) {   // and the bombs that roll or fly
      const n = b[8].find(n => n[0] === q[0]), o = n && (n[2] !== q[2] || n[3] !== q[3] || n[4] !== q[4]) && G.bombs.find(o => o.nid === q[0]);
      if (o) { const mix = i => (q[i] + (n[i] - q[i]) * k) / 100; move(o, mix(2), mix(3), mix(4), !!(q[6] & 8)); }
    }
  }
  const quiet = t - shot, h = G.hero;
  O.still = quiet > 1500; O.frozen = O.still || !!(h && h.auto);
  note(O.still ? `Esperando a ${room.host}…` : O.hold ? quiet < 300 && t - readyAt > 700 ? 'Esperando a los demás…' : '' : h ? '' : 'Estás mirando: entras en la siguiente ronda');
  if (t - heard > 45e3) leave(`Se perdió la conexión con ${room.host}.`);
}
function report(t) {   // this player's news, for the host
  const p = G.hero; if (!p) return;
  net.send('0', JSON.stringify([match, ready, epoch, Math.round(t), cent(p.x), cent(p.y), p.face | bit(p.moving, 4) | bit(p.alive, 8), film.cur ? film.cur.t : 0, acts]), false);
}
// What this player does, as far as this phone can tell; the host has the last word.
const at = v => { const c = cent(v); return Math.round(c / 100) === Math.round(v) ? c : c - 1; };   // never rounded into the next tile
O.press = p => {
  if (p.throw && game.gloveBomb(p)) did('b', at(p.x), at(p.y), p.face);
  else if (game.placeBomb(p)) { G.bombs[G.bombs.length - 1].at = now(); did('b', at(p.x), at(p.y), p.face); } else return;
  haptic('light');
};
O.trigger = () => did('t');
O.kick = (b, dx, dy) => { const t = now(); if (b.nid && !(t - b.kickT < 400)) { b.kickT = t; did('k', b.nid, dy > 0 ? 0 : dx < 0 ? 1 : dx > 0 ? 2 : 3); } };
O.grab = (p, type, j) => { claimed.set(j, now()); did('i', j); game.applyItem(p, type); };

// ================= both =================
O.died = (p, by, wall) => { if (O.host) happened('d', p.id, by ? by.id : -1); else if (O.guest && p.human) did('d', by ? by.id : -1, wall); };
// Whose phone decides if a blast caught this player: their own, by what it showed them. The host steps in when they can't have seen it.
O.judge = p => !O.on || (boss ? !p.far || now() - p.g.saw > 1500 : p.human && !p.auto);
O.person = p => !!(room && room.seats[p.id]);
O.friends = () => O.on && G.players.some(p => p.far && p.alive);   // someone else still playing: no fast-forward
O.frame = gap => { if (!O.on) return; if (boss) hostFrame(now(), gap); else guestFrame(now()); };
O.flush = () => {
  if (!O.on) return; tags(); const t = now();
  if (t - sentAt < (G.phase === 'results' ? 200 : TICK - 4)) return; sentAt = t;
  if (boss) shoot(t); else report(t);
};
O.away = () => { if (O.guest) net.send('0', JSON.stringify({ t: 'ausente', at: now() }), true); };   // off to another app: the CPU plays meanwhile
function begin() { O.hold = false; banner(`RONDA ${G.round}`, `Primero en ganar ${G.target}`, 1.4); }

// Names over the heads: plain elements that the browser moves on its own, so the 2D canvas can stay off.
let tagKey = '', noted = '';
function tags() {
  const box = $('names'), list = O.on ? G.players.filter(p => !p.human && O.person(p)) : [], key = list.map(p => p.id + p.name).join();
  if (key !== tagKey) { tagKey = key; box.innerHTML = list.map(p => `<b style="color:${PALS[p.id].trim}">${p.name}</b>`).join(''); }
  list.forEach((p, i) => {
    const el = box.children[i], up = p.alive && G.phase !== 'results'; if (el.hidden === up) el.hidden = !up; if (!up) return;
    const [x, y, s] = game.pt(p.x, p.y); el.style.transform = `translate(${x.toFixed(1)}px,${(y - game.tile() * s * 1.18).toFixed(1)}px) translate(-50%,-100%)`;
  });
}
function note(text) { if (noted === text) return; noted = text; const el = $('netnote'); el.textContent = text; el.hidden = !text; }

// ---- the room ----
function connect(key) {
  offline = true; secs = 0; heard = stirred = now(); seatsHtml = '';
  net = Net.join({ url: RELAY, room: code, id: pid, key, host: boss, on: {
    open: () => { offline = false; if (boss) say(); draw(); }, peer: () => { if (!boss) greet(); }, line: up => { offline = !up; if (up) secs = 0; draw(); },
    left: p => { if (boss) parted(p); }, no: why => refused(why),
    msg: (p, text) => { let m; try { m = JSON.parse(text); if (net && m && typeof m === 'object') { if (boss) fromGuest(p, m); else fromHost(m); } } catch (e) { if (LOCAL) console.error(e); } },   // someone else's bad message never stops this game
  } });
  clearInterval(clock); clock = setInterval(pulse, 1000); game.wake();
}
function pulse() {
  if (!net) return; secs++;
  if (O.on && G.phase !== 'results') stirred = now();   // a room left open and forgotten would use up the free server's hours
  else if (now() - stirred > 18e5) { leave(boss ? 'Tu sala llevaba media hora sin batallas y se cerró. Ábrela cuando quieras: el enlace es el mismo.' : 'Pasó media hora sin batalla. Vuelve a entrar cuando quieras.', true); return; }
  if (boss) {
    for (const g of guests.values()) { const p = net.peers.get(g.mark); if (p) g.rtt = p.rtt; }
    if (!O.on) room.seats.forEach((s, k) => { if (s && !s.on && now() - s.since > 60e3) room.seats[k] = null; });
    if (secs % 2 === 0) say(); return;
  }
  if (net.peers.has('0') && (!room || seat < 0) && secs % 2 === 0) greet();
  if (!O.on && room && now() - heard > 180e3) leave(`Se perdió la conexión con ${room.host}.`); else draw();
}
const setUrl = c => { const q = [OTHER && 'relay=' + encodeURIComponent(OTHER), c && 'sala=' + c].filter(Boolean).join('&'); try { history.replaceState(null, '', location.pathname + (q && '?' + q)); } catch (e) { /* not allowed here */ } };
function named() { const el = $('frName'), n = el.value = clean(el.value); if (!n) { $('frMsg').textContent = 'Escribe tu nombre para que te reconozcan.'; el.focus(); return ''; } store.set('nick', n); return n; }
function create() {
  const name = named(); if (!name) return; let mine = store.get('sala', null);
  if (!mine || !mine.code) store.set('sala', mine = { code: rand(4), key: rand(24) });   // yours to keep: the same link always leads to your room
  boss = true; seat = 0; match = 0; guests.clear(); out.clear(); status = ''; code = mine.code;
  room = { host: name, hid: pid, seats: [{ id: pid, n: name, on: true }, null, null, null], rounds: store.get('rounds', 3), world: store.get('bworld', 'random'), cpu: store.get('ncpu', 2), playing: 0 };
  connect(mine.key); show('sRoom'); draw(); game.want(room.world);
}
function enter(c) {
  const name = named(); if (!name) return; if (c.length !== 4) { $('frMsg').textContent = 'El código tiene 4 letras o números.'; return; }
  const mine = store.get('sala', null); if (mine && mine.code === c) { create(); return; }   // your own link: you are the host
  boss = false; seat = -1; room = null; match = version = ready = 0; film = reel(); acts.length = 0; status = ''; code = c; setUrl(c);
  connect(); show('sRoom'); draw();
}
function refused(why, b) {
  const num = s => parseInt(String(s).replace(/\D/g, ''), 10) || 0;
  if (why === 'ocupada' && boss) { const c = { code: rand(4), key: rand(24) }; store.set('sala', c); net.close(); code = c.code; connect(c.key); draw(); }   // someone else has that code
  else if (why === 'version' && num(b) > num(BUILD)) { leave('Hay una versión nueva del juego. Actualizando…', true); game.checkUpdate(); }
  else leave({ llena: 'La sala está llena.', fuera: 'El anfitrión te sacó de la sala.', mal: 'Ese código no es válido.', otra: 'Abriste la sala en otra ventana.', version: 'Quien te invita tiene una versión anterior del juego: que lo cierre y lo vuelva a abrir.' }[why] || 'No se pudo entrar a la sala.');
}
function rest() {   // the battle is over: back to the room
  O.on = O.hold = O.frozen = O.still = false; note(''); tags(); if (boss) { room.playing = match = 0; say(); }
  for (const g of guests.values()) g.ready = 0;
  game.backdrop(); show('sRoom'); draw();
}
function leave(why, stay) {   // why: what to tell this player; nothing if they chose to go. stay: keep the invitation in the address
  if (!net) return;
  net.all('{"t":"chao"}', true); net.close(); net = null; clearInterval(clock); O.on = O.hold = O.frozen = O.still = false; note(''); tags();
  const own = boss; room = null; boss = false; seat = -1; match = 0; guests.clear(); loading = status = ''; if (!stay) setUrl('');
  if (why) { game.toTitle(); lobby(own ? '' : code); $('frMsg').textContent = why; }
}
function lobby(c) {
  $('frName').value = store.get('nick', ''); $('frCode').value = c || ''; $('sFriends').classList.toggle('invited', !!c); $('sFriends').classList.toggle('shut', !WEB);
  $('frTitle').textContent = c ? 'TE INVITARON' : 'CON AMIGOS';
  $('frMsg').textContent = !WEB ? 'Aquí dentro el juego no puede conectarse con otros teléfonos. Para jugar con amigos, ábrelo en esta dirección:' : c ? `Pon tu nombre y entra a la sala ${c}.` : 'Cada quien en su teléfono, estén donde estén.';
  $('frUrl').textContent = HOME.slice(8); $('frUrl').href = HOME; show('sFriends');
}
const link = () => (WEB ? location.origin + location.pathname.replace(/index\.html$/, '') : HOME) + '?sala=' + code;
async function share() {
  const url = link(), text = `¡Te reto a una batalla en Bomblast! Entra a mi sala ${code}:`;
  if (navigator.share) { try { await navigator.share({ title: 'Bomblast', text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(`${text} ${url}`); toast('Enlace copiado', 'Pégalo en un mensaje para tus amigos'); } catch (e) { prompt('Copia este enlace y mándaselo a tus amigos:', url); }
}
function qr() {
  const c = $('rmQr'); if (!c.hidden) { c.hidden = true; return; }
  const m = window.QR(link()), u = 8, q = 3, n = (m.length + 2 * q) * u, x = c.getContext('2d'); c.width = c.height = n;
  x.fillStyle = '#fff'; x.fillRect(0, 0, n, n); x.fillStyle = '#0a0c1c'; m.forEach((r, j) => r.forEach((on, i) => { if (on) x.fillRect((i + q) * u, (j + q) * u, u, u); }));
  c.hidden = false; c.scrollIntoView({ block: 'nearest' });
}
const tell = text => { status = text; draw(); };
function draw() {
  if (!net) return;
  $('rmCode').textContent = code; $('rmOf').textContent = !room ? 'SALA' : boss ? 'TU SALA' : `SALA DE ${room.host}`;
  $('sRoom').classList.toggle('guest', !boss); $('sRoom').classList.toggle('waiting', !room);
  const html = (room ? room.seats : []).map((s, k) => {
    const me = k === seat, ms = room.ms ? room.ms[k] : 0, dot = s && s.on && ms ? `<i class="${ms < 110 ? 'good' : ms < 220 ? 'fair' : 'poor'}"></i>` : '';
    const what = s ? me ? 'TÚ' : !s.on ? 'VOLVIENDO…' : s.id === room.hid ? 'ANFITRIÓN' : 'LISTO' : room.cpu ? 'CPU' : 'LIBRE';
    return `<div class="seat${s ? s.on ? '' : ' off' : ' free'}${me ? ' me' : ''}"><button data-act="o:seat" data-v="${k}" aria-label="${CPU[k]}"><img src="${AVATARS[k]}" alt=""></button><b${s && s.n.length > 8 ? ' class="long"' : ''}>${s ? s.n : '—'}</b><small>${dot}${what}</small>${boss && s && !me ? `<button class="x" data-act="o:kick" data-v="${k}" aria-label="Sacar a ${s.n}">✕</button>` : ''}</div>`;
  }).join('');
  if (html !== seatsHtml) $('rmSeats').innerHTML = seatsHtml = html;
  for (const [seg, v] of room ? [['rmRounds', room.rounds], ['rmWorld', room.world], ['rmCpu', room.cpu]] : []) for (const b of $(seg).children) b.classList.toggle('on', b.dataset.v === String(v));
  if (room && !boss) $('rmRules').textContent = `Gana quien llegue a ${room.rounds} ${room.rounds > 1 ? 'rondas' : 'ronda'}\nMundo ${WORLDS[room.world] || ''} · ${room.cpu ? 'Con' : 'Sin'} CPU`;
  $('rmGo').classList.toggle('busy', busy); $('rmGo').disabled = offline && boss;
  $('rmMsg').textContent = status || (offline ? secs > 12 ? 'Sin conexión con la sala. Revisa tu internet: sigo intentando…' : 'Conectando con la sala…' : !room ? secs < 8 ? `Buscando la sala ${code}…` : `La sala ${code} no está abierta todavía. En cuanto la abran, entras.`
    : boss ? people() > 1 ? '' : 'Entran con el enlace o con el código. El enlace es siempre el mismo.' : now() - heard > 6000 ? `Esperando a ${room.host}…` : room.playing ? 'La batalla ya empezó: entras enseguida.' : `Esperando a que ${room.host} empiece…`);
}
O.after = done => boss   // the buttons under the results
  ? done ? '<button class="btn primary" data-act="o:go">REVANCHA</button><div class="pair"><button class="btn" data-act="o:room">IR A LA SALA</button><button class="btn ghost" data-act="title">SALIR</button></div>'
    : '<button class="btn primary" data-act="o:next">SIGUIENTE RONDA<span class="sub" id="rmIn"></span></button><button class="btn ghost" data-act="title">SALIR</button>'
  : `<div class="foot">${done ? `Si ${room.host} pide la revancha, entras solo.` : 'La siguiente ronda empieza en unos segundos.'}</div><button class="btn ghost" data-act="title">SALIR</button>`;
O.sure = el => {   // leaving a battle, or closing a room with people in it, takes a second tap
  if (!net || !el || el.dataset.sure || !(boss ? people() > 1 : O.on && G.phase !== 'results')) return true;
  const was = el.innerHTML; el.dataset.sure = 1; el.textContent = boss ? '¿CERRAR LA SALA?' : '¿SEGURO?';
  setTimeout(() => { delete el.dataset.sure; el.innerHTML = was; }, 3000); return false;
};
O.act = (a, el) => {
  const v = el && el.dataset.v;
  if (a === 'friends') lobby(); else if (a === 'new') create(); else if (a === 'join') enter(toCode($('frCode').value));
  if (!net || !room) return;
  if (a === 'share') share(); else if (a === 'qr') qr();
  else if (a === 'seat') { if (O.on || room.seats[+v]) return; if (boss) { room.seats[+v] = room.seats[seat]; room.seats[seat] = null; seat = +v; say(); } else greet(+v); }
  if (!boss) return;
  if (a === 'go') launch(); else if (a === 'next') nextRound(); else if (a === 'room') rest();
  else if (a === 'kick') { const s = room.seats[+v], g = guestAt(s); if (!s) return; out.add(s.id); room.seats[+v] = null; if (g) { net.send(g.mark, '{"t":"no","por":"fuera"}', true); guests.delete(g.mark); } say(); }
  else if (a === 'rounds') { store.set('rounds', room.rounds = +v); say(); }
  else if (a === 'world') { store.set('bworld', room.world = v); say(); game.want(v); }
  else if (a === 'cpu') { store.set('ncpu', room.cpu = +v); say(); }
};
O.leave = leave;
O.invited = () => { const c = toCode(ASKED.get('sala')); if (c.length === 4) lobby(code = c); };
$('frCode').addEventListener('input', e => { e.target.value = toCode(e.target.value); });
for (const id of ['frName', 'frCode']) {
  $(id).addEventListener('keydown', e => { if (e.key === 'Enter') { e.target.blur(); if ($('frCode').value) O.act('join'); } });
  $(id).addEventListener('blur', () => window.scrollTo(0, 0));   // the phone's keyboard leaves the page pushed up
}
window.addEventListener('pagehide', () => { if (net) net.all('{"t":"chao"}', true); });
O.debug = () => ({ net, room, seat, code, guests, film, acts, evs, match, ready, epoch, version, claimed });
return O;
};
