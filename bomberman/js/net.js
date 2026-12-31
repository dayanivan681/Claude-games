// Rooms for online battles: how the phones reach each other. Everyone joins a room by its code on a small relay (server/), and there the
// host's phone and each guest's set up a direct line (WebRTC), which is faster. Where two networks won't allow one, or while it is down,
// the relay carries the game itself, so there is always a way through.
// The relay can be running on several machines at once, which know nothing of each other, and a call lands on any of them. So the host keeps
// a call on every machine it comes across, and a guest who lands where the host isn't waits there and tries others too, until they meet.
//   Net.join({ url, room, id, key, host, on }) → { send(who, text, sure), all(text, sure), peers, close() }   who: '0' is the host; guests go by their id
//   on: open() · peer(p) · left(p) · msg(p, text) · line(up) · no(why)
(() => {
'use strict';
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];   // they only tell a phone its own public address
const now = () => performance.now(), IDLE = 6e5;   // out of sight for this long: hang up until they come back

// renew: the relay hangs up at 5 minutes, so before that we call again, and hang up once the new call is in
function join({ url, room, id, key, host, on, renew = 235e3 }) {
  const peers = new Map(), lines = new Map(), ven = Math.random().toString(36).slice(2, 10);   // lines: the calls we are in, by machine · ven: this window of the player's
  let call = null, over = false, up = false, tries = 0, next = 0, short = 0, chores = 0, hid = 0;   // call: the one being made · short: since when we need another one

  // ---- the relay ----
  // ask: a heartbeat still unanswered. Neither the browser nor the relay notices at once that a call has died, so nobody takes their word for it
  const open = l => l.s.readyState === 1, lasting = l => open(l) && !(l.ask && now() - l.ask > 1500) && now() - l.born < renew;
  // Which call to reach this player by. The guest picks: one the host has been heard on, with time ahead, the last one where they met;
  // the host answers by the one it last heard them on.
  function way(p) {
    const t = now(); let best = null, top = -Infinity;
    for (const w of p.ways.values()) if (open(w.l)) {
      const v = host ? w.seen > 0 ? w.seen : w.at - 1e9 : w.at + (t - w.seen < 2500 ? 2e9 : 0) + (lasting(w.l) ? 1e9 : 0); if (v > top) { best = w; top = v; }
    }
    return best;
  }
  const kept = p => [...p.ways.values()].some(w => lasting(w.l) && (w.seen > 0 || now() - w.at < 1500) && (w.at > p.old || now() - p.asked > 3e4));
  const lacking = () => ![...lines.values()].some(lasting) || (!host && !peers.size) || [...peers.values()].some(p => !kept(p) || now() - p.seen > 3000);
  function pause() {   // until the next call. One at a time and not too close: calls at once are what makes the relay open more machines
    next = now() + (host && !lacking() ? tries < 5 ? 400 : 5000 : Math.min(5000, 250 * 1.4 ** tries) * (0.7 + Math.random() * 0.6)); tries++;
  }
  const seek = (ms = 300) => { tries = 0; next = Math.min(next, now() + ms); };   // someone came, left or is missing: look around quickly
  const state = () => { const v = lines.size > 0 || [...peers.values()].some(p => p.direct); if (v !== up) { up = v; on.line(v); } };

  function dial() {
    const ya = [...lines.values()].filter(lasting).map(l => l.en); let s, l = null;   // ya: if it lands on one of these there is nothing to do
    try { s = call = new WebSocket(url); } catch (e) { pause(); return; }
    const done = () => { clearTimeout(cut); if (call === s) { call = null; pause(); } }, cut = setTimeout(() => { done(); s.close(); }, 9000);
    s.onopen = () => s.send(JSON.stringify({ sala: room, yo: id, ven, clave: key, rol: host ? 'h' : 'i', ya }));
    s.onmessage = e => {
      const m = e.data; if (typeof m !== 'string' || over) return; if (l) { l.heard = now(); l.ask = 0; }
      if (m[0] !== '!') { if (l && m !== '.') heard(l, m[0], m.slice(1)); return; }
      let c; try { c = JSON.parse(m.slice(1)); } catch (err) { return; }
      if (c.t === 'dentro') { l = inside(s, c); done(); }
      else if (c.t === 'no') { done(); s.close(); if (c.por !== 'aqui' && c.por !== 'lleno' && !lines.size) { close(); on.no(c.por); } }
      else if (l && c.t === 'entra') arrive(l, c.i, c.id, c.ven);
      else if (l && c.t === 'sale') parted(l, c.i);
    };
    s.onclose = e => { done(); if (l && lines.get(l.en) === l) { if (e.code === 4001) { close(); on.no('otra'); } else lost(l); } };   // 4001: this player opened the room in another window
  }
  function inside(s, c) {
    const t = now(), was = lines.get(c.en), first = !lines.size, l = { s, en: c.en, born: t, heard: t, ask: 0, who: new Map() };
    if (first) for (const p of peers.values()) p.lost = t;   // it was us who were missing
    lines.set(l.en, l); for (const q of c.con) arrive(l, ...q);
    if (was) { part(was); setTimeout(() => was.s.close(), 1000); }   // the same machine: this call takes over, and the old one is still heard until it ends
    if (first) on.open(); state(); return l;
  }
  function part(l) { let n = 0; for (const p of peers.values()) { const w = p.ways.get(l.en); if (w && w.l === l) { p.ways.delete(l.en); p.lost = now(); n++; } } return n; }
  function lost(l) { if (lines.get(l.en) === l) lines.delete(l.en); if (part(l) || !lines.size) seek(host ? 50 : 100 + Math.random() * 500); state(); }
  function drop(l) { lines.delete(l.en); lost(l); l.s.close(); }
  function arrive(l, i, pid, v) {
    if (!host && i !== '0') return;   // guests only deal with the host
    const k = host ? pid : i; let p = peers.get(k); l.who.set(i, k);
    if (p && host && p.ven !== v) {   // the same player from another window: the last one to come in stays (on the same machine the relay has told the other one)
      for (const w of p.ways.values()) if (w.l.en !== l.en && open(w.l)) w.l.s.send(w.i + '#x');
      hang(p); p.ways.clear(); p.ven = v;
    } else if (p && (p.id !== pid || p.ven !== v)) { gone(p); p = null; }
    if (!p) peers.set(k, p = { i: k, id: pid, ven: v, ways: new Map(), direct: false, rtt: 0, seen: 0, heard: 0, n: 0, tries: 0, again: 0, ice: [], lost: 0, old: 0, asked: -1e9, told: 0 });
    const was = p.ways.get(l.en), first = !p.ways.size; p.seen = now(); p.ways.set(l.en, was ? { ...was, l, i } : { l, i, at: p.seen, seen: -1e9 }); seek();
    if (!host) { l.s.send('0#p' + p.seen.toFixed(1)); if (!p.direct && (first || p.tries > 5)) { p.tries = 0; offer(p); } }   // (are they really there? the answer comes the same way)
    on.peer(p);
  }
  function parted(l, i) {
    const p = peers.get(l.who.get(i)), w = p && p.ways.get(l.en); l.who.delete(i); if (!w || w.l !== l) return;
    p.ways.delete(l.en); p.lost = now(); if (!p.ways.size && !p.direct) gone(p); seek();
  }
  function gone(p) { hang(p); if (peers.get(p.i) === p) { peers.delete(p.i); on.left(p); } }

  // ---- the direct line: the guest offers, the host answers ----
  const post = (p, s) => { const w = way(p); if (w) w.l.s.send(w.i + s); }, sign = (p, m) => post(p, '#' + JSON.stringify(m));
  function hang(p) { p.direct = false; const pc = p.pc; p.pc = p.r = p.u = null; p.ice = []; if (pc) { pc.onicecandidate = pc.onconnectionstatechange = pc.ondatachannel = null; try { pc.close(); } catch (e) { /* already closed */ } } }
  function line(p, n) {
    const pc = p.pc = new RTCPeerConnection({ iceServers: ICE }); p.n = n;
    pc.onicecandidate = e => { if (e.candidate) sign(p, { n, c: e.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => { if (p.pc === pc && ['failed', 'closed'].includes(pc.connectionState)) dropped(p); };
    return pc;
  }
  function wire(p, pc, ch) {
    if (ch.label === 'r') p.r = ch; else p.u = ch;
    ch.onopen = () => { if (p.pc === pc && p.r && p.u && p.r.readyState === 'open' && p.u.readyState === 'open') { p.direct = true; p.heard = now(); p.tries = 0; state(); } };
    ch.onmessage = e => { if (p.pc === pc && typeof e.data === 'string') hear(p, e.data); };
    ch.onclose = () => { if (p.pc === pc) dropped(p); };
  }
  function dropped(p) { hang(p); p.lost = now(); if (!host) p.again = p.lost + Math.min(60e3, 1500 * 3 ** p.tries); state(); }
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
  function heard(l, i, s) { const p = peers.get(l.who.get(i)), w = p && p.ways.get(l.en); if (w) { w.seen = now(); hear(p, s, w); } }
  function hear(p, s, w) {   // w: the way it came; none if it was the direct line
    if (over || peers.get(p.i) !== p) return;
    p.seen = now(); if (!w) p.heard = p.seen;
    const k = s[0], q = s[1];
    if (k === '=' || k === '~') { on.msg(p, s.slice(1)); return; }
    if (k !== '#') return;
    if (q === 'p') { const r = '#q' + s.slice(2); if (!w) carry(p, r, true); else if (open(w.l)) w.l.s.send(w.i + r); }
    else if (q === 'q') { const r = p.seen - +s.slice(2); if (r >= 0 && r < 1e4) p.rtt = p.rtt ? p.rtt + (r - p.rtt) * 0.3 : r; }
    else if (q === 'm') { if (w) { p.old = w.at; p.asked = p.seen; seek(); } }   // they can't call this machine again: let's meet on another one
    else if (q === 'x') { if (!host && w) { close(); on.no('otra'); } }
    else { let m; try { m = JSON.parse(s.slice(1)); } catch (e) { return; } signal(p, m); }
  }
  function carry(p, s, direct, sure = true) {
    const ch = sure ? p.r : p.u;
    if (direct && ch && ch.readyState === 'open') { if (!sure && ch.bufferedAmount > 2e4) return; try { ch.send(s); return; } catch (e) { /* use the relay */ } }
    const w = way(p); if (w && (sure || w.l.s.bufferedAmount < 3e4)) w.l.s.send(w.i + s);
  }
  const send = (i, text, sure) => { const p = peers.get(i); if (p) carry(p, (sure ? '=' : '~') + text, p.direct, sure); };
  const all = (text, sure) => { for (const i of peers.keys()) send(i, text, sure); };

  const clock = setInterval(() => {
    const t = now(); if (hid && t - hid > IDLE) { for (const l of [...lines.values()]) drop(l); return; }
    const lack = lacking(); if (lack !== !!short) { short = lack ? t : 0; if (lack) seek(0); }
    if (!call && t >= next && (lack || (host && lines.size < 8))) dial();
    if (t - chores < 950) return; chores = t;   // the rest, once a second
    for (const p of [...peers.values()]) {
      carry(p, '#p' + t.toFixed(1), p.direct, false);
      if (p.direct && t - p.heard > 3500) dropped(p);   // silent for too long: the relay takes over until there is another line
      else if (!p.direct && !p.ways.size) { if (lines.size && t - p.lost > 6000) gone(p); }
      else if (!host && !p.direct && p.tries < 6 && t > p.again && p.again) offer(p);
      if (short && t - short > 8000 && t - p.told > 4000 && t - p.asked > 3e4 && !kept(p)) { p.told = t; post(p, '#m'); }
    }
    const h = host || lack ? null : peers.get('0'), best = h && way(h);
    for (const l of [...lines.values()]) {
      const spare = host ? t - l.born > renew && !lack && ![...peers.values()].some(p => p.ways.has(l.en)) : best && best.l !== l && t - best.at > 2000;
      if (spare || (l.ask && t - l.ask > 12e3)) drop(l);
      else if (!l.ask && t - l.heard > 1500 && open(l)) { l.ask = t; l.s.send('.'); }
    }
  }, 250);
  const wake = () => {   // back from another app: the calls may have died without a word
    if (over) return; if (document.hidden) { hid = hid || now(); return; } hid = 0;
    if (call) { const s = call; call = null; s.close(); }
    for (const l of lines.values()) if (open(l)) { l.ask = now() - 1200; l.s.send('.'); }
    seek(lines.size ? 350 : 0);
  };
  document.addEventListener('visibilitychange', wake); window.addEventListener('online', wake);
  function close() {
    if (over) return; over = true; clearInterval(clock);
    document.removeEventListener('visibilitychange', wake); window.removeEventListener('online', wake);
    if (call) call.onopen = null;
    for (const s of [call, ...[...lines.values()].map(l => l.s)]) if (s) { s.onclose = null; setTimeout(() => s.close(), 300); }   // (what was just sent still leaves)
    for (const p of peers.values()) setTimeout(() => hang(p), 300);
  }
  dial();
  return { send, all, peers, close, get up() { return lines.size > 0; }, debug: () => ({ lines, call, short, tries, drop: p => dropped(p), cut: () => { for (const l of lines.values()) l.s.close(); } }) };
}

window.Net = { join };
})();
