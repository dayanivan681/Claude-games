// The meeting point for Bomblast's online battles: phones join a room by its code and this passes their messages on.
// It keeps nothing: a room lives in memory while someone is in it. The game itself runs on the host's phone (js/online.js) and,
// whenever two phones can reach each other directly (js/net.js), only the first messages go through here.
//
// First message in: {sala, yo, ven, clave, rol: 'h' | 'i', ya}; ven tells this player's windows apart. After that, one frame = [who][text]:
// who is '*' (everyone else) or one player's mark; what arrives carries the sender's mark instead. '!' + JSON is the server talking, '.' is a
// heartbeat, echoed back.
//
// Vercel may run several copies of this at once and puts each call on one of them: the copies don't know about each other, so every
// answer says which one it is (HERE), and a phone looking for the others (ya: the copies it is on) is told when it's one of those.
import http from 'node:http';
import { WebSocketServer } from 'ws';

const FROM = /^https:\/\/dayanivan681\.github\.io$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const MARKS = '123456789abcdefghijk', ROOMS = 400, PLAYERS = 6;   // the host is always '0'
const GRACE = 60e3;   // how long a dropped player's place is kept
const RATE = 250, BYTES = 300e3;   // per second and player
const HERE = Math.random().toString(36).slice(2, 8);
const rooms = new Map();   // code → { code, key, peers: Map(mark → { i, id, ven, ws, bye }) }

const tell = (p, m) => { if (p.ws && p.ws.readyState === 1) p.ws.send('!' + JSON.stringify(m)); };
const live = room => [...room.peers.values()].filter(p => p.ws);
function forget(room, p) { room.peers.delete(p.i); if (!room.peers.size) rooms.delete(room.code); }

function enter(ws, m) {
  const { sala, yo, ven, clave, rol, ya } = m, host = rol === 'h', no = por => { ws.send('!' + JSON.stringify({ t: 'no', por, en: HERE })); ws.close(4003, por); return null; };
  if (!/^[A-Z2-9]{4,6}$/.test(sala) || !/^[\w-]{8,24}$/.test(yo) || !/^\w{1,12}$/.test(ven) || (host && !/^[\w-]{8,40}$/.test(clave))) return no('mal');
  let room = rooms.get(sala);
  if (!room) { if (rooms.size >= ROOMS) return no('lleno'); rooms.set(sala, room = { code: sala, key: null, peers: new Map() }); }
  if (host) { if (room.key && room.key !== clave) return no('ocupada'); room.key = clave; }
  let p = host ? room.peers.get('0') : [...room.peers.values()].find(q => q.i !== '0' && q.id === yo);
  const back = p && p.ws;   // still connected: this is the same player calling again before the old call ends
  if (back && Array.isArray(ya) && ya.includes(HERE)) return no('aqui');
  if (!p) {
    const i = host ? '0' : live(room).length < PLAYERS && [...MARKS].find(c => !room.peers.has(c));
    if (!i) return no('llena');
    room.peers.set(i, p = { i, id: yo, ven, ws: null, bye: 0 });
  }
  const same = back && p.ven === ven && p.id === yo, old = p.ws;
  clearTimeout(p.bye); p.id = yo; p.ven = ven; p.ws = ws;
  if (back) setTimeout(() => old.close(...(same ? [4002, 'sigue'] : [4001, 'otra'])), 1500);
  tell(p, { t: 'dentro', en: HERE, tu: p.i, con: live(room).filter(q => q !== p).map(q => [q.i, q.id, q.ven]) });
  if (!same) for (const q of live(room)) if (q !== p) tell(q, { t: 'entra', i: p.i, id: p.id, ven });
  return { room, p };
}

const server = http.createServer((req, res) => {
  let people = 0; for (const r of rooms.values()) people += live(r).length;
  res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify({ ok: true, en: HERE, salas: rooms.size, gente: people }));
});
const wss = new WebSocketServer({ server, maxPayload: 32 * 1024, verifyClient: ({ origin }) => FROM.test(origin || '') });
wss.on('connection', ws => {
  let at = null, sec = 0, n = 0, bytes = 0;
  const hush = setTimeout(() => ws.close(4000, 'hola'), 8000);
  ws.on('error', () => {});
  ws.on('message', (data, binary) => {
    const now = Math.floor(Date.now() / 1000); if (now !== sec) { sec = now; n = bytes = 0; }
    if (binary || ++n > RATE || (bytes += data.length) > BYTES) { if (binary || n > RATE * 4) ws.close(4008, 'mucho'); return; }
    const s = data.toString();
    if (!at) { clearTimeout(hush); try { at = enter(ws, JSON.parse(s)); } catch { ws.close(4000, 'hola'); } return; }
    if (s === '.') { ws.send('.'); return; }
    const { room, p } = at, frame = p.i + s.slice(1), loose = s[1] === '~';   // '~': a newer one is on its way, so it is dropped rather than queued
    const pass = q => { if (q.ws && q.ws.readyState === 1 && !(loose && q.ws.bufferedAmount > 5e4)) q.ws.send(frame); };
    if (s[0] === '*') { for (const q of room.peers.values()) if (q !== p) pass(q); } else { const q = room.peers.get(s[0]); if (q) pass(q); }
  });
  ws.on('close', () => {
    clearTimeout(hush); if (!at || at.p.ws !== ws) return;
    const { room, p } = at; p.ws = null;
    for (const q of live(room)) tell(q, { t: 'sale', i: p.i });
    p.bye = setTimeout(() => forget(room, p), live(room).length ? GRACE : GRACE / 2);
  });
});
export default server;
