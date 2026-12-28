// Rooms for online battles: how the phones reach each other. Everyone joins a room by its code on a small relay (server/), and there the
// host's phone and each guest's set up a direct line (WebRTC), which is faster. Where two networks won't allow one, or while it is down,
// the relay carries the game itself, so there is always a way through.
//   Net.join({ url, room, id, key, host, on }) → { send(mark, text, sure), all(text, sure), peers, close() }
//   on: open() · peer(p) · left(p) · msg(p, text) · line(up) · no(why)
(() => {
'use strict';
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];   // they only tell a phone its own public address
const now = () => performance.now();

// renew: the relay hangs up at 5 minutes, so before that we call again, and hang up once the new call is in
function join({ url, room, id, key, host, on, renew = 235e3 }) {
  const peers = new Map();
  let ws = null, born = 0, spare = null, over = false, tries = 0, timer = 0, mark = null, beat = 0, next = 0, lone = 0;

  // ---- the relay ----
  function dial() {   // (a second call while the first one lasts is a spare: it takes over if it finds the same people)
    if (over || spare || (ws && ws.readyState === 0)) return;
    let s; try { s = new WebSocket(url); } catch (e) { lost(); return; }
    const cut = setTimeout(() => s.close(), 9000), old = ws;
    if (old) spare = s; else ws = s;
    s.onopen = () => s.send(JSON.stringify({ sala: room, yo: id, clave: key, rol: host ? 'h' : 'i' }));
    s.onmessage = e => {
      const m = e.data; if (typeof m !== 'string') return;
      if (m[0] !== '!') { if (m === '.') beat = 0; else hear(m[0], m.slice(1), false); return; }
      let c; try { c = JSON.parse(m.slice(1)); } catch (err) { return; }
      if (c.t === 'dentro') { clearTimeout(cut); inside(s, c); }
      else if (c.t === 'entra') { if (s === ws) arrive(c.i, c.id); }
      else if (c.t === 'sale') { const p = s === ws && peers.get(c.i); if (p) { p.relay = false; if (!p.direct) gone(p); } }
      else if (c.t === 'no') { clearTimeout(cut); if (s === spare) s.close(); else if (c.por === 'lleno') s.close(); else { close(); on.no(c.por); } }
    };
    s.onclose = e => {
      clearTimeout(cut); if (e.code === 4001 && s === ws) { close(); on.no('otra'); return; }   // the same player, from another window
      if (s === spare) { spare = null; next = now() + 4000; } else if (s === ws) { ws = null; lost(); }
    };
  }
  function inside(s, c) {
    if (s === spare) {
      const met = host ? c.con.length || ![...peers.values()].some(p => p.relay) : !peers.size || c.con.some(q => q[0] === '0');
      if (!met && ws && ws.readyState === 1 && now() - born < renew + 45e3) { s.close(); return; }   // it answered from somewhere else: the others are still on the first call
      const old = ws; spare = null; ws = s; if (old) { old.onclose = null; setTimeout(() => old.close(), 1000); }
    }
    born = now(); tries = 0; beat = 0; next = 0; mark = c.tu;
    const here = new Set(c.con.map(q => q[0]));
    for (const p of [...peers.values()]) if (!here.has(p.i)) { p.relay = false; if (!p.direct) gone(p); }
    for (const [i, pid] of c.con) arrive(i, pid);
    on.open(); on.line(true);
  }
  function lost() {
    if (over) return;
    if (tries++ === 0) for (const p of peers.values()) p.relay = false;
    if (![...peers.values()].some(p => p.direct)) on.line(false);
    clearTimeout(timer); timer = setTimeout(dial, Math.min(6000, 250 * 2 ** Math.min(tries, 5)) * (0.7 + Math.random() * 0.6));
  }
  function arrive(i, pid) {
    if (!host && i !== '0') return;   // guests only deal with the host
    let p = peers.get(i);
    if (p && p.id !== pid) { gone(p); p = null; }
    if (!p) peers.set(i, p = { i, id: pid, relay: true, direct: false, rtt: 0, seen: now(), heard: 0, n: 0, tries: 0, again: 0, ice: [] });
    p.relay = true; p.seen = now(); lone = 0;
    if (!host && !p.direct) { p.tries = 0; offer(p); }
    on.peer(p);
  }
  function gone(p) { hang(p); if (peers.get(p.i) === p) { peers.delete(p.i); on.left(p); } }

  // ---- the direct line: the guest offers, the host answers ----
  const sign = (p, m) => { if (ws && ws.readyState === 1) ws.send(p.i + '#' + JSON.stringify(m)); };
  function hang(p) { p.direct = false; const pc = p.pc; p.pc = p.r = p.u = null; p.ice = []; if (pc) { pc.onicecandidate = pc.onconnectionstatechange = pc.ondatachannel = null; try { pc.close(); } catch (e) { /* already closed */ } } }
  function line(p, n) {
    const pc = p.pc = new RTCPeerConnection({ iceServers: ICE }); p.n = n;
    pc.onicecandidate = e => { if (e.candidate) sign(p, { n, c: e.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => { if (p.pc === pc && ['failed', 'closed'].includes(pc.connectionState)) dropped(p); };
    return pc;
  }
  function wire(p, pc, ch) {
    if (ch.label === 'r') p.r = ch; else p.u = ch;
    ch.onopen = () => { if (p.pc === pc && p.r && p.u && p.r.readyState === 'open' && p.u.readyState === 'open') { p.direct = true; p.heard = now(); p.tries = 0; on.line(true); } };
    ch.onmessage = e => { if (p.pc === pc && typeof e.data === 'string') hear(p.i, e.data, true); };
    ch.onclose = () => { if (p.pc === pc) dropped(p); };
  }
  function dropped(p) { const was = p.direct; hang(p); if (!p.relay) gone(p); else if (!host) p.again = now() + Math.min(60e3, 1500 * 3 ** p.tries); if (was && !ws) on.line(false); }
  async function offer(p) {
    if (!window.RTCPeerConnection) return;
    hang(p); p.tries++; p.again = now() + 12e3;   // no answer by then: another try, later each time
    try {
      const pc = line(p, p.n + 1), n = p.n;
      wire(p, pc, pc.createDataChannel('r')); wire(p, pc, pc.createDataChannel('u', { ordered: false, maxRetransmits: 0 }));
      await pc.setLocalDescription(await pc.createOffer()); sign(p, { n, o: pc.localDescription.sdp });
    } catch (e) { hang(p); }
  }
  async function signal(p, m) {
    try {
      if (m.o && host) {
        hang(p); const pc = line(p, m.n); pc.ondatachannel = e => wire(p, pc, e.channel);
        await pc.setRemoteDescription({ type: 'offer', sdp: m.o }); await pc.setLocalDescription(await pc.createAnswer());
        sign(p, { n: m.n, a: pc.localDescription.sdp }); for (const c of p.ice.splice(0)) await pc.addIceCandidate(c);
      } else if (m.n !== p.n || !p.pc) return;
      else if (m.a) { await p.pc.setRemoteDescription({ type: 'answer', sdp: m.a }); for (const c of p.ice.splice(0)) await p.pc.addIceCandidate(c); }
      else if (m.c) { if (p.pc.remoteDescription) await p.pc.addIceCandidate(m.c); else p.ice.push(m.c); }
    } catch (e) { /* a stale or odd message: the next try starts clean */ }
  }

  // ---- messages: '=' must arrive, '~' the latest one is enough, '#' is ours ----
  function hear(i, s, direct) {
    const p = peers.get(i); if (!p || over) return;
    p.seen = now(); if (direct) p.heard = p.seen;
    const k = s[0];
    if (k === '=' || k === '~') { on.msg(p, s.slice(1)); return; }
    if (k !== '#') return;
    if (s[1] === 'p') carry(p, '#q' + s.slice(2), direct);
    else if (s[1] === 'q') { const r = p.seen - +s.slice(2); if (r >= 0 && r < 1e4) p.rtt = p.rtt ? p.rtt + (r - p.rtt) * 0.3 : r; }
    else { let m; try { m = JSON.parse(s.slice(1)); } catch (e) { return; } signal(p, m); }
  }
  function carry(p, s, direct, sure = true) {
    const ch = sure ? p.r : p.u;
    if (direct && ch && ch.readyState === 'open') { if (!sure && ch.bufferedAmount > 2e4) return; try { ch.send(s); return; } catch (e) { /* use the relay */ } }
    if (ws && ws.readyState === 1 && p.relay && (sure || ws.bufferedAmount < 3e4)) ws.send(p.i + s);
  }
  const send = (i, text, sure) => { const p = peers.get(i); if (p) carry(p, (sure ? '=' : '~') + text, p.direct, sure); };
  const all = (text, sure) => { for (const i of peers.keys()) send(i, text, sure); };

  const clock = setInterval(() => {
    const t = now();
    for (const p of [...peers.values()]) {
      carry(p, '#p' + t.toFixed(1), p.direct, false);
      if (p.direct && t - p.heard > 3500) dropped(p);   // silent for too long: the relay takes over until there is another line
      else if (!host && !p.direct && p.relay && p.tries < 6 && t > p.again && p.again) offer(p);
    }
    if (ws && ws.readyState === 1) {
      if (++beat % 8 === 0) ws.send('.'); if (beat > 20) ws.close();
      const alone = !host && !peers.size;   // the host isn't here: maybe on another machine of the relay's
      if (!spare && t > next && (t - born > renew || (alone && t - born > Math.min(6000, 900 * (lone + 1))))) { lone += alone; dial(); }
    }
  }, 1000);
  const wake = () => {   // back from another app: the calls may have died without a word
    if (document.hidden || over) return;
    if (!ws) { clearTimeout(timer); tries = 0; dial(); } else if (ws.readyState === 1) { ws.send('.'); beat = 17; }
  };
  document.addEventListener('visibilitychange', wake); window.addEventListener('online', wake);
  function close() {
    if (over) return; over = true; clearInterval(clock); clearTimeout(timer);
    document.removeEventListener('visibilitychange', wake); window.removeEventListener('online', wake);
    for (const s of [ws, spare]) if (s) { s.onclose = null; setTimeout(() => s.close(), 300); }   // (what was just sent still leaves)
    for (const p of peers.values()) setTimeout(() => hang(p), 300);
  }
  dial();
  return { send, all, peers, close, get mark() { return mark; }, get up() { return !!ws && ws.readyState === 1; }, debug: () => ({ ws, spare, born, drop: p => dropped(p), cut: () => ws && ws.close() }) };
}

window.Net = { join };
})();
