'use strict';
// Procedural sprites: everything is painted once into offscreen canvases at start.
// Blender renders in img/ (when present) replace the heroes and bosses.

const Art = (() => {
  const RES = 3.2;          // canvas px per world unit (crisp on 3x phone screens)
  const S = {};
  const INK = '#1b1030';

  function make(id, w, h, ay, draw) {
    const c = document.createElement('canvas');
    c.width = Math.ceil(w * RES); c.height = Math.ceil(h * RES);
    const g = c.getContext('2d');
    g.scale(RES, RES); g.translate(w / 2, h * ay);
    g.lineJoin = 'round'; g.lineCap = 'round';
    draw(g);
    S[id] = finish(c, w, h, ay);
    return S[id];
  }
  // walking sprite: frame 0 as id, frame 1 as id + '_1'
  function anim(id, w, h, ay, draw) { make(id, w, h, ay, g => draw(g, 0)); make(id + '_1', w, h, ay, g => draw(g, 1)); }
  function finish(c, w, h, ay) {
    const wc = document.createElement('canvas'); wc.width = c.width; wc.height = c.height;
    const wg = wc.getContext('2d'); wg.drawImage(c, 0, 0); wg.globalCompositeOperation = 'source-in'; wg.fillStyle = '#fff'; wg.fillRect(0, 0, wc.width, wc.height);
    return { c, white: wc, w, h, ay };
  }

  // ---------- drawing helpers
  function ell(g, x, y, rx, ry, fill, stroke = INK, lw = 1.6, rot = 0) {
    g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, Math.PI * 2);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  }
  function shade(g, x, y, r, base, light) {
    const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.45, r * 0.1, x, y, r * 1.15);
    gr.addColorStop(0, light); gr.addColorStop(0.55, base); gr.addColorStop(1, darken(base, 0.35));
    return gr;
  }
  function darken(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    const r = (n >> 16) & 255, gg = (n >> 8) & 255, b = n & 255;
    const f = v => Math.max(0, Math.round(v * (1 - k))).toString(16).padStart(2, '0');
    return '#' + f(r) + f(gg) + f(b);
  }
  function lighten(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    const r = (n >> 16) & 255, gg = (n >> 8) & 255, b = n & 255;
    const f = v => Math.min(255, Math.round(v + (255 - v) * k)).toString(16).padStart(2, '0');
    return '#' + f(r) + f(gg) + f(b);
  }
  function poly(g, pts, fill, stroke = INK, lw = 1.6) {
    g.beginPath(); g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  }
  function rrect(g, x, y, w, h, r, fill, stroke = INK, lw = 1.6) {
    g.beginPath(); g.roundRect(x, y, w, h, r);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  }

  // A gremlin: round spotted body, big veined leaf ears, slit-pupil eyes under heavy lids,
  // jagged grin, clawed hands and feet. o.f = walk frame (0/1): one foot lifts, arms swing.
  function gremlin(g, o) {
    const s = o.s || 1, body = o.body || '#62c24e', belly = o.belly || lighten(body, 0.45), dark = darken(body, 0.3);
    const f = o.f || 0, eu = o.earUp || 0, wd = o.wide || 1, bw = 12.5 * wd, bh = 12.5, claw = o.claw || '#fff6dc';
    const earIn = o.earIn || '#f29bb0', pupil = o.pupil || '#d81e3c';
    g.save(); g.scale(s, s);
    if (o.behind) o.behind(g, f);
    // feet with toe claws
    for (const sd of [-1, 1]) {
      const lift = f ? (sd < 0 ? -2.4 : 0.4) : (sd < 0 ? 0.4 : -0.6), fx = sd * (5.6 + (f ? 0.8 : 0)), fy = 11 + lift;
      ell(g, fx, fy, 4.7, 3.1, dark, INK, 1.4);
      ell(g, fx - 1, fy - 1, 2.2, 1, lighten(dark, 0.25), null);
      for (let k = -1; k <= 1; k++) poly(g, [fx + k * 2.3 - 0.9, fy + 2.2, fx + k * 2.3 + 0.9, fy + 2.2, fx + k * 2.5, fy + 4], claw, INK, 0.6);
    }
    // ears: leaf shape, inner skin with veins, fur tuft on the tip
    for (const sd of [-1, 1]) {
      const tx = sd * 27, ty = -17 - eu;
      g.beginPath(); g.moveTo(sd * 7, -7);
      g.quadraticCurveTo(sd * 21, -9 - eu, tx, ty); g.quadraticCurveTo(sd * 17, -1, sd * 8, 1); g.closePath();
      g.fillStyle = body; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.6; g.stroke();
      g.beginPath(); g.moveTo(sd * 9, -5); g.quadraticCurveTo(sd * 19, -7 - eu, sd * 23, -14 - eu); g.quadraticCurveTo(sd * 16, -2, sd * 9, -1); g.closePath();
      const eg = g.createLinearGradient(sd * 9, -3, sd * 23, -14 - eu); eg.addColorStop(0, darken(earIn, 0.2)); eg.addColorStop(1, lighten(earIn, 0.25));
      g.fillStyle = eg; g.fill();
      g.strokeStyle = darken(earIn, 0.3); g.lineWidth = 0.6; g.beginPath();
      g.moveTo(sd * 10.5, -3); g.quadraticCurveTo(sd * 16, -5 - eu * 0.5, sd * 21, -11.5 - eu * 0.85);
      g.moveTo(sd * 14, -3.6); g.lineTo(sd * 17.5, -2.6); g.moveTo(sd * 17, -6 - eu * 0.6); g.lineTo(sd * 18.5, -9 - eu * 0.7);
      g.stroke();
      g.strokeStyle = INK; g.lineWidth = 0.9; g.beginPath();
      g.moveTo(tx, ty); g.lineTo(tx + sd * 2.6, ty - 2.4); g.moveTo(tx - sd * 1.2, ty + 0.6); g.lineTo(tx + sd * 0.8, ty - 3.2); g.moveTo(tx - sd * 2.6, ty + 1.6); g.lineTo(tx - sd * 1.6, ty - 1.6);
      g.stroke();
    }
    // arms with claws (swing with the walk frame)
    for (const sd of [-1, 1]) {
      const ax = sd * 11.6, ay = 3 + (f ? (sd > 0 ? -1.6 : 1.3) : (sd > 0 ? 0.6 : -0.4));
      ell(g, ax, ay, 3.3, 4.5, body, INK, 1.4, -sd * 0.5);
      const hx = ax + sd * 1.8, hy = ay + 3.6;
      for (let k = -1; k <= 1; k++) poly(g, [hx + k * 1.5 - 0.65, hy, hx + k * 1.5 + 0.65, hy, hx + k * 1.7 + sd * 0.4, hy + 2.4], claw, INK, 0.55);
    }
    // body: shaded, spotted, furry belly, rim light
    g.beginPath(); g.ellipse(0, 0, bw, bh, 0, 0, Math.PI * 2);
    g.fillStyle = shade(g, 0, 0, bh, body, lighten(body, 0.4)); g.fill();
    g.save(); g.clip();
    g.fillStyle = darken(body, 0.17);
    for (const [x, y, r] of o.spots || [[-8, -8, 2.3], [8.6, -8.6, 1.6], [-10, 3, 1.9], [10.4, 1.4, 1.4], [-5.6, -11, 1.1]]) { g.beginPath(); g.ellipse(x * wd, y, r, r * 0.8, 0.4, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = 'rgba(20,10,40,0.2)'; g.beginPath(); g.ellipse(0, bh * 0.95, bw * 1.1, bh * 0.45, 0, 0, Math.PI * 2); g.fill();
    ell(g, 0, 5.5, bw * 0.62, 6, belly, null);
    g.strokeStyle = darken(belly, 0.2); g.lineWidth = 0.6; g.beginPath();
    for (const [x, y] of [[-4.5, 3.5], [0, 2.6], [4.5, 3.5], [-2.4, 7], [2.4, 7], [0, 10]]) { g.moveTo(x * wd - 1, y); g.lineTo(x * wd, y + 1.1); g.lineTo(x * wd + 1, y); }
    g.stroke();
    g.restore();
    g.beginPath(); g.ellipse(0, 0, bw, bh, 0, 0, Math.PI * 2); g.strokeStyle = INK; g.lineWidth = 1.8; g.stroke();
    g.beginPath(); g.ellipse(0, 0, bw * 0.84, bh * 0.84, 0, 3.55, 4.55); g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = 1.3; g.stroke();
    // spiky head tuft
    if (o.tuft !== false) {
      const tc = o.tuftCol || dark;
      poly(g, [-4, -11.2, -3.6, -16.5, -1.6, -12.6, 0.2, -18.2, 1.8, -12.4, 4.2, -15.8, 4, -11.2], tc, INK, 1.1);
    }
    if (o.pattern) o.pattern(g, f);
    // eyes: iris + slit pupil, double highlight, angry lid
    const ey = -3.5, ex = 4.8, er = o.eyeR || 4.4, lid = o.lid === undefined ? 0.32 : o.lid;
    for (const sd of [-1, 1]) {
      const cx = sd * ex;
      ell(g, cx, ey, er, er * 1.08, o.eye || '#fff4b0', INK, 1.3);
      const px = cx + sd * 0.6, py = ey + 0.6;
      const ig = g.createRadialGradient(px, py, 0.2, px, py, er * 0.66); ig.addColorStop(0, lighten(pupil, 0.35)); ig.addColorStop(1, darken(pupil, 0.25));
      g.beginPath(); g.ellipse(px, py, er * 0.55, er * 0.66, 0, 0, Math.PI * 2); g.fillStyle = ig; g.fill();
      ell(g, px, py, er * 0.14, er * 0.46, INK, null);
      ell(g, cx - 1.1, ey - 1.6, er * 0.24, er * 0.24, '#ffffff', null);
      ell(g, cx + 1.2, ey + 1.5, er * 0.1, er * 0.1, '#ffffff', null);
      if (lid > 0) {
        g.save(); g.beginPath(); g.ellipse(cx, ey, er, er * 1.08, 0, 0, Math.PI * 2); g.clip();
        g.translate(cx, ey); g.rotate(-sd * 0.32);
        g.fillStyle = darken(body, 0.08); g.fillRect(-er * 1.6, -er * 2, er * 3.2, er * (2 - 1 + lid * 2) - er * 0.05);
        g.strokeStyle = INK; g.lineWidth = 1.1; g.beginPath(); g.moveTo(-er * 1.4, -er + lid * 2 * er - er * 0.05); g.lineTo(er * 1.4, -er + lid * 2 * er - er * 0.05); g.stroke();
        g.restore();
      }
    }
    // bushy brows
    g.strokeStyle = INK; g.lineWidth = 2.1;
    g.beginPath(); g.moveTo(-ex - 4.2, ey - 5.6 + (o.brow || 0)); g.lineTo(-ex + 3, ey - 4); g.moveTo(ex + 4.2, ey - 5.6 + (o.brow || 0)); g.lineTo(ex - 3, ey - 4); g.stroke();
    // nose: bump + nostrils
    g.strokeStyle = darken(body, 0.35); g.lineWidth = 0.8; g.beginPath(); g.moveTo(-1.8, 1.4); g.quadraticCurveTo(0, -0.4, 1.8, 1.4); g.stroke();
    ell(g, -1.2, 1.9, 0.55, 0.42, INK, null); ell(g, 1.2, 1.9, 0.55, 0.42, INK, null);
    // wide grin: tongue, jagged upper teeth, lower fangs, cheek creases
    g.beginPath(); g.moveTo(-7, 4.2); g.quadraticCurveTo(0, 11.5, 7, 4.2); g.quadraticCurveTo(0, 6.4, -7, 4.2);
    g.fillStyle = '#4a0c1c'; g.fill();
    g.save(); g.clip(); ell(g, 1.4, 9.4, 3.4, 2.2, '#e8587a', null); g.restore();
    g.strokeStyle = INK; g.lineWidth = 1.3; g.stroke();
    const up = x => 4.2 + 1.1 * (1 - (x / 7) ** 2), lo = x => 4.2 + 3.65 * (1 - (x / 7) ** 2);
    for (const x of [-5, -2.5, 0, 2.5, 5]) { const y = up(x); poly(g, [x - 1.15, y - 0.3, x + 1.15, y - 0.3, x, y + (Math.abs(x) > 4 ? 2.6 : 1.7)], '#fffbe8', INK, 0.5); }
    for (const x of [-3.6, 3.6]) { const y = lo(x); poly(g, [x - 0.95, y + 0.3, x + 0.95, y + 0.3, x, y - 1.8], '#fffbe8', INK, 0.5); }
    g.strokeStyle = INK; g.lineWidth = 0.8; g.beginPath(); g.moveTo(-7.6, 3); g.quadraticCurveTo(-8.6, 4.4, -7.6, 5.6); g.moveTo(7.6, 3); g.quadraticCurveTo(8.6, 4.4, 7.6, 5.6); g.stroke();
    if (o.front) o.front(g, f);
    g.restore();
  }

  // A chibi human: big head, small body.
  function human(g, o) {
    // legs + shoes
    rrect(g, -6, 6, 4.5, 8, 2, o.pants, INK, 1.3); rrect(g, 1.5, 6, 4.5, 8, 2, o.pants, INK, 1.3);
    ell(g, -4, 14.5, 4, 2.4, o.shoes || '#3a2a20', INK, 1.3); ell(g, 4, 14.5, 4, 2.4, o.shoes || '#3a2a20', INK, 1.3);
    // body
    rrect(g, -8.5, -4, 17, 13, 5, o.shirt, INK, 1.6);
    if (o.torso) o.torso(g);
    // arms
    ell(g, -10, 2.5, 3, 4.6, o.shirt, INK, 1.3, 0.35);
    ell(g, 10, 2.5, 3, 4.6, o.shirt, INK, 1.3, -0.35);
    ell(g, -11.5, 6.5, 2.4, 2.4, o.skin, INK, 1.2); ell(g, 11.5, 6.5, 2.4, 2.4, o.skin, INK, 1.2);
    // head
    if (o.hairBack) o.hairBack(g);
    g.beginPath(); g.ellipse(0, -13, 11, 10.5, 0, 0, Math.PI * 2);
    g.fillStyle = shade(g, 0, -13, 11, o.skin, lighten(o.skin, 0.35)); g.fill(); g.strokeStyle = INK; g.lineWidth = 1.7; g.stroke();
    // face
    ell(g, -4, -12, 1.8, 2.4, INK, null); ell(g, 4, -12, 1.8, 2.4, INK, null);
    ell(g, -3.5, -12.8, 0.6, 0.6, '#fff', null); ell(g, 4.5, -12.8, 0.6, 0.6, '#fff', null);
    ell(g, -6.5, -8.5, 2, 1.2, '#ff8a8a', null); ell(g, 6.5, -8.5, 2, 1.2, '#ff8a8a', null);
    g.beginPath(); g.moveTo(-2, -7.5); g.quadraticCurveTo(0, -5.5, 2, -7.5); g.strokeStyle = INK; g.lineWidth = 1.2; g.stroke();
    if (o.hair) o.hair(g);
    if (o.hand) o.hand(g);
  }

  function wrenchShape(g, len) {
    const L = len / 2;
    g.save();
    rrect(g, -L + 5, -2, len - 10, 4, 2, '#b8c2d6', INK, 1.4);
    for (const sd of [-1, 1]) {
      g.beginPath(); g.arc(sd * (L - 4), 0, 5, 0, Math.PI * 2); g.fillStyle = '#c9d3e6'; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.4; g.stroke();
      g.beginPath(); g.rect(sd * (L - 4) + (sd > 0 ? 0 : -6), -2, 6, 4); g.fillStyle = '#1b1030'; g.fill();
    }
    g.restore();
  }
  function paperPlane(g, k = 1) {
    g.save(); g.scale(k, k);
    poly(g, [10, 0, -8, -8, -4, 0], '#ffffff', INK, 1.3);
    poly(g, [10, 0, -8, 7, -4, 0], '#dfe6f5', INK, 1.3);
    g.beginPath(); g.moveTo(10, 0); g.lineTo(-4, 0); g.strokeStyle = '#8aa0c8'; g.lineWidth = 0.8; g.stroke();
    g.restore();
  }

  function build() {
    // ---------- heroes
    make('pip', 40, 46, 0.7, g => human(g, {
      skin: '#ffd2a8', shirt: '#ff8a1f', pants: '#e0701a', shoes: '#4a3020',
      torso: g => { rrect(g, -4, -2, 8, 5, 1.5, '#ffb04a', INK, 1); ell(g, 0, 6, 1.2, 1.2, '#ffd23f', null); },
      hair: g => {
        g.beginPath(); g.moveTo(-11, -15); g.quadraticCurveTo(-9, -27, 0, -25); g.quadraticCurveTo(10, -27, 11, -15); g.quadraticCurveTo(4, -20, -2, -18); g.quadraticCurveTo(-7, -20, -11, -15);
        g.fillStyle = '#c2461d'; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.5; g.stroke();
        rrect(g, -11, -20, 22, 3.6, 1.5, '#3d2a50', INK, 1.1);
        ell(g, -4.5, -18.5, 3.6, 3.3, '#7fd6ff', INK, 1.4); ell(g, 4.5, -18.5, 3.6, 3.3, '#7fd6ff', INK, 1.4);
        ell(g, -5.5, -19.5, 1, 1, '#fff', null); ell(g, 3.5, -19.5, 1, 1, '#fff', null);
      },
      hand: g => { g.save(); g.translate(14, 2); g.rotate(-0.9); wrenchShape(g, 16); g.restore(); },
    }));
    make('lola', 40, 48, 0.7, g => human(g, {
      skin: '#f3c39a', shirt: '#24356e', pants: '#24356e', shoes: '#1b1030',
      hairBack: g => { ell(g, 0, -11, 12.5, 11, '#3a2018', INK, 1.5); ell(g, 0, -24, 5, 4, '#3a2018', INK, 1.4); },
      torso: g => { poly(g, [-5, -4, 5, -4, 0, 2], '#e8263c', INK, 1.1); rrect(g, 2.5, 0, 4, 2.4, 0.8, '#ffd23f', INK, 0.8); },
      hair: g => {
        g.beginPath(); g.moveTo(-11, -12); g.quadraticCurveTo(-10, -24, 0, -23); g.quadraticCurveTo(10, -24, 11, -12); g.quadraticCurveTo(4, -19, -11, -12);
        g.fillStyle = '#3a2018'; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.4; g.stroke();
        rrect(g, -6, -26, 12, 4.5, 2, '#24356e', INK, 1.2); rrect(g, -6, -23, 12, 1.4, 0.5, '#e8263c', null);
      },
      hand: g => { rrect(g, 9, 3, 8, 6, 1.4, '#e7ecf5', INK, 1.1); ell(g, 11.5, 2.6, 1.3, 2, '#5ec26a', INK, 0.8); ell(g, 14.5, 2.6, 1.3, 2, '#e8263c', INK, 0.8); },
    }));
    make('michi', 42, 46, 0.7, g => {
      // tail
      g.beginPath(); g.moveTo(8, 8); g.quadraticCurveTo(22, 6, 18, -6); g.strokeStyle = INK; g.lineWidth = 6.5; g.stroke();
      g.beginPath(); g.moveTo(8, 8); g.quadraticCurveTo(22, 6, 18, -6); g.strokeStyle = '#ff9a3c'; g.lineWidth = 4; g.stroke();
      ell(g, -5, 13.5, 4, 2.6, '#ffe8cc', INK, 1.3); ell(g, 5, 13.5, 4, 2.6, '#ffe8cc', INK, 1.3);
      ell(g, 0, 4, 10, 10, '#ff9a3c', INK, 1.7); ell(g, 0, 6.5, 6, 6.5, '#fff1de', null);
      for (const sd of [-1, 1]) poly(g, [sd * 10, -16, sd * 12, -29, sd * 3, -21], '#ff9a3c', INK, 1.5);
      for (const sd of [-1, 1]) poly(g, [sd * 9.6, -18, sd * 10.8, -26, sd * 5, -21], '#f7a8b8', null);
      g.beginPath(); g.ellipse(0, -12, 12.5, 10.5, 0, 0, Math.PI * 2); g.fillStyle = shade(g, 0, -12, 12, '#ff9a3c', '#ffd09a'); g.fill(); g.strokeStyle = INK; g.lineWidth = 1.7; g.stroke();
      g.strokeStyle = '#c8641a'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(-3, -21); g.lineTo(-2, -17); g.moveTo(0, -22); g.lineTo(0, -17.5); g.moveTo(3, -21); g.lineTo(2, -17); g.stroke();
      ell(g, -4.5, -11, 2.4, 3, '#7ee07a', INK, 1.1); ell(g, 4.5, -11, 2.4, 3, '#7ee07a', INK, 1.1);
      ell(g, -4.5, -11, 0.8, 2.4, INK, null); ell(g, 4.5, -11, 0.8, 2.4, INK, null);
      poly(g, [-1.4, -7, 1.4, -7, 0, -5.6], '#ff6f91', INK, 0.8);
      g.strokeStyle = INK; g.lineWidth = 0.8; g.beginPath();
      for (const sd of [-1, 1]) { g.moveTo(sd * 6, -6); g.lineTo(sd * 14, -7.5); g.moveTo(sd * 6, -5); g.lineTo(sd * 14, -4); }
      g.stroke();
      // captain hat
      g.beginPath(); g.moveTo(-12, -21); g.quadraticCurveTo(0, -32, 12, -21); g.closePath(); g.fillStyle = '#ffffff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.5; g.stroke();
      rrect(g, -13, -22, 26, 3.4, 1.6, '#1b1030', INK, 1); ell(g, 0, -25, 2.6, 2, '#ffd23f', INK, 0.9);
    });
    make('leo', 40, 46, 0.7, g => human(g, {
      skin: '#e8b48a', shirt: '#ffd23f', pants: '#3a6fd8', shoes: '#e8263c',
      torso: g => { g.fillStyle = '#ff8a1f'; g.fillRect(-8, 0, 16, 2); g.fillRect(-8, 4, 16, 2); g.strokeStyle = INK; g.lineWidth = 1.6; g.strokeRect(-8.5, -4, 17, 13); },
      hair: g => {
        g.beginPath(); g.moveTo(-11, -14); g.quadraticCurveTo(-11, -25, 0, -25); g.quadraticCurveTo(11, -25, 11, -14); g.closePath();
        g.fillStyle = '#2f80ff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.5; g.stroke();
        rrect(g, -15, -16, 9, 3.5, 1.6, '#2f80ff', INK, 1.3);
        ell(g, 0, -24.5, 1.6, 1.6, '#ffd23f', INK, 0.8);
      },
      hand: g => { g.save(); g.translate(15, 0); g.rotate(-0.4); paperPlane(g, 0.7); g.restore(); },
    }));

    // ---------- enemies (two walk frames each)
    anim('comun', 60, 40, 0.6, (g, f) => gremlin(g, { f,
      pattern: g => { rrect(g, -6.5, 8.6, 13, 3, 1.2, '#2a4ea8', INK, 0.8); g.fillStyle = '#ffd23f'; g.fillRect(-1.6, 9.2, 3.2, 1.8); } }));
    anim('veloz', 60, 40, 0.6, (g, f) => gremlin(g, { f, s: 0.85, body: '#ef7a2a', wide: 0.85, eye: '#ffffff', pupil: '#1b1030', brow: 2, earUp: 4, lid: 0.42, tuft: false,
      behind: (g, f) => { poly(g, [-11, -9, -20, -13 + f * 3, -19, -7 + f * 2], '#e8263c', INK, 1); poly(g, [-11, -8, -18, -4 - f * 2, -14, -3], '#e8263c', INK, 1); },
      front: g => { rrect(g, -11, -10.5, 22, 3.6, 1.6, '#e8263c', INK, 1); g.fillStyle = '#ffffff'; g.fillRect(-10, -9.4, 20, 1); } }));
    anim('gordo', 90, 60, 0.6, (g, f) => gremlin(g, { f, s: 1.45, body: '#7a9a3a', wide: 1.25, eyeR: 3.4, pupil: '#ff3b1f', lid: 0.45,
      spots: [[-8, -8, 2.6], [9, -7, 2], [-10.5, 2, 2.2], [10, 3, 1.8], [-3, -10.5, 1.2], [4, -10, 1]],
      pattern: g => {
        rrect(g, 3, -9, 7, 3, 1.2, '#ffe0b0', INK, 0.8); g.strokeStyle = '#c9a070'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(5, -9); g.lineTo(5, -6); g.moveTo(8, -9); g.lineTo(8, -6); g.stroke();
        g.beginPath(); g.moveTo(-8, 1.5); g.lineTo(8, 1.5); g.lineTo(5.5, 11); g.lineTo(-5.5, 11); g.closePath(); g.fillStyle = '#ffffff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 0.9; g.stroke();
        g.strokeStyle = '#e8263c'; g.lineWidth = 0.7; g.beginPath(); for (let x = -5; x <= 5; x += 2.5) { g.moveTo(x, 2.5); g.lineTo(x * 0.75, 10.5); } g.stroke();
        ell(g, 2, 7, 1.5, 1, '#f2b05a', null); ell(g, -2.5, 5, 1, 0.8, '#e8263c', null);
      },
      front: (g, f) => { g.save(); g.translate(16, 4 + (f ? -1.6 : 0.6)); g.rotate(-0.5); rrect(g, -0.8, -2, 1.6, 9, 0.6, '#c9d3e6', INK, 0.7); for (const x of [-1.6, 0, 1.6]) rrect(g, x - 0.4, -6, 0.8, 4.5, 0.3, '#c9d3e6', INK, 0.5); g.restore(); } }));
    anim('murcielago', 66, 42, 0.55, (g, f) => gremlin(g, { f, s: 0.9, body: '#6a4ab0', eye: '#ffe14a', pupil: '#ff2a6a', earUp: 3, lid: 0.4,
      behind: (g, f) => { for (const sd of [-1, 1]) { const w = f ? -5 : 0;
        poly(g, [sd * 8, -2, sd * 30, -14 + w, sd * 26, -4 + w * 0.6, sd * 33, 2 + w * 0.4, sd * 22, 4, sd * 24, 10, sd * 10, 6], '#3d2a70', INK, 1.4);
        g.strokeStyle = '#7a5ac0'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(sd * 9, 0); g.lineTo(sd * 30, -14 + w); g.moveTo(sd * 9, 1); g.lineTo(sd * 33, 2 + w * 0.4); g.moveTo(sd * 9, 2); g.lineTo(sd * 24, 10); g.stroke(); } } }));
    anim('tirador', 60, 44, 0.62, (g, f) => gremlin(g, { f, body: '#2fa8a0', tuft: false,
      front: (g, f) => { g.beginPath(); g.moveTo(-12, -10); g.quadraticCurveTo(0, -20, 12, -10); g.closePath(); g.fillStyle = '#e8263c'; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.4; g.stroke(); rrect(g, -2, -12, 16, 3, 1.4, '#e8263c', INK, 1.2);
        g.fillStyle = '#ffffff'; g.beginPath(); g.arc(0, -13.5, 2, 0, Math.PI * 2); g.fill(); g.fillStyle = '#e8263c'; g.font = 'bold 3px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('404', 0, -13.4);
        g.save(); g.translate(13, 4 + (f ? -1.6 : 0.6)); g.rotate(0.3); rrect(g, -1.6, -6, 3.2, 10, 1, '#c9d3e6', INK, 1); rrect(g, -3.5, -7, 7, 3, 1, '#9aa6be', INK, 1); ell(g, 0, -8.6, 1.6, 1.2, '#d8a860', INK, 0.6); g.restore(); } }));
    anim('bomba', 60, 46, 0.6, (g, f) => {
      g.beginPath(); g.moveTo(2, -12); g.quadraticCurveTo(8, -20, 4, -24); g.strokeStyle = '#8a6a40'; g.lineWidth = 2; g.stroke();
      ell(g, 4, -24, 3.4 + f, 3.4 + f, '#ff8a1f', null); ell(g, 4, -24, 2, 2, '#ffd23f', null); ell(g, 4, -24, 1, 1, '#fff', null);
      gremlin(g, { f, body: '#3a3550', belly: '#4a4566', eye: '#ffef6a', pupil: '#ff3b1f', earIn: '#ff8a1f', tuft: false, lid: 0.45,
        pattern: g => { g.strokeStyle = '#ff8a1f'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(-9, -2); g.lineTo(-7, 0); g.lineTo(-9.5, 2); g.lineTo(-7.5, 4.5); g.moveTo(8, -6); g.lineTo(10, -4); g.lineTo(8.6, -2); g.stroke();
          ell(g, -6, 9, 2.6, 2.6, '#1b1030', '#ff8a1f', 0.6); g.fillStyle = '#ffd23f'; g.font = 'bold 3px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('!', -6, 9.2); } });
    });
    make('tornillo', 26, 26, 0.5, g => {
      g.save(); g.rotate(-0.6);
      rrect(g, -3, -2, 14, 4, 1, '#b8c2d6', INK, 1.2);
      g.strokeStyle = INK; g.lineWidth = 0.8; for (let x = -1; x < 10; x += 2.5) { g.beginPath(); g.moveTo(x, -2); g.lineTo(x + 1.5, 2); g.stroke(); }
      ell(g, -4, 0, 5.5, 5.5, '#d6deee', INK, 1.3); g.strokeStyle = '#8a94aa'; g.lineWidth = 1; g.beginPath(); g.moveTo(-6.5, 2.5); g.lineTo(-1.5, -2.5); g.stroke(); g.restore();
      ell(g, -4.6, -1.2, 1.7, 1.7, '#fff', INK, 0.8); ell(g, -1.4, 1, 1.7, 1.7, '#fff', INK, 0.8);
      ell(g, -4.3, -1, 0.8, 0.8, '#d81e3c', null); ell(g, -1.1, 1.2, 0.8, 0.8, '#d81e3c', null);
      g.strokeStyle = INK; g.lineWidth = 0.7; g.beginPath(); g.moveTo(-5.4, 2.6); g.lineTo(-3.2, 3.6); g.stroke();
    });
    anim('divisor', 72, 48, 0.6, (g, f) => gremlin(g, { f, s: 1.15, body: '#3fb07a', spots: [],
      pattern: g => { g.save(); g.beginPath(); g.ellipse(0, 0, 12.5, 12.5, 0, 0, Math.PI * 2); g.clip(); g.fillStyle = 'rgba(60,110,230,0.6)'; g.fillRect(0, -14, 14, 28); g.restore();
        g.strokeStyle = INK; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, -12); g.lineTo(0, 12); g.stroke();
        g.lineWidth = 0.9; for (let y = -10; y < 11; y += 3) { g.beginPath(); g.moveTo(-1.6, y); g.lineTo(1.6, y); g.stroke(); } } }));
    anim('mini', 44, 30, 0.6, (g, f) => gremlin(g, { f, s: 0.65, body: '#5a9ef0', eye: '#ffffff', pupil: '#d81e3c', eyeR: 5, lid: 0.12, spots: [[-8, -8, 2], [9, -7, 1.4]] }));
    anim('chispa', 64, 46, 0.6, (g, f) => gremlin(g, { f, body: '#f2d22a', belly: '#fff3a0', pupil: '#2a6aff', eye: '#ffffff', earIn: '#ff8a1f', tuftCol: '#ffffff', lid: 0.2,
      front: (g, f) => { poly(g, [-3, -12, 0, -20, -1, -15, 4, -22, 2, -14, 5, -15, 1, -10], '#ffffff', INK, 1);
        g.strokeStyle = '#7fe0ff'; g.lineWidth = 1; g.beginPath(); const o = f ? 1 : -1;
        g.moveTo(-15, -4 * o); g.lineTo(-18, -1 * o); g.lineTo(-16, 1 * o); g.lineTo(-20, 4 * o); g.moveTo(15, 2 * o); g.lineTo(18, -1 * o); g.lineTo(16.5, -3 * o); g.lineTo(20, -6 * o); g.stroke(); } }));
    anim('ladron', 64, 46, 0.6, (g, f) => gremlin(g, { f, body: '#8a8fa8', pupil: '#ffd23f', eye: '#1b1030', lid: 0,
      behind: (g, f) => { ell(g, -12, 4 + (f ? -1 : 0), 8, 9, '#c9a46a', INK, 1.4); g.strokeStyle = INK; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-16, -3); g.lineTo(-8, -3); g.stroke(); g.fillStyle = '#7a5a2a'; g.font = 'bold 7px sans-serif'; g.textAlign = 'center'; g.fillText('$', -12, 7); },
      front: g => { rrect(g, -11, -7.5, 22, 6.5, 3, 'rgba(27,16,48,0.88)', null); ell(g, -4.8, -3.8, 2.2, 2.2, '#fff', null); ell(g, 4.8, -3.8, 2.2, 2.2, '#fff', null); ell(g, -4.8, -3.6, 1, 1, '#ffd23f', null); ell(g, 4.8, -3.6, 1, 1, '#ffd23f', null);
        poly(g, [10, -6, 15, -8, 14, -4], 'rgba(27,16,48,0.88)', null); poly(g, [10, -3, 15, -2, 13, 0], 'rgba(27,16,48,0.88)', null); } }));

    // ---------- bosses (s ~ 3)
    make('reclinable', 150, 130, 0.62, g => {
      rrect(g, -42, -52, 84, 80, 16, '#2a4ea8', INK, 2.4); rrect(g, -34, -46, 68, 14, 6, '#e8ecf5', INK, 1.6);
      rrect(g, -52, -6, 14, 34, 5, '#22408c', INK, 2); rrect(g, 38, -6, 14, 34, 5, '#22408c', INK, 2);
      gremlin(g, { s: 2.6 });
      rrect(g, -46, 26, 92, 14, 6, '#22408c', INK, 2.2);
    });
    anim('chef', 140, 140, 0.62, (g, f) => gremlin(g, { f, s: 2.7, body: '#5aa84a', tuft: false,
      pattern: g => { poly(g, [-9, 8, 9, 8, 0, 13], '#e8263c', INK, 0.9); ell(g, 0, 8.6, 2, 1.6, '#c81e30', INK, 0.7); },
      front: g => { g.beginPath(); g.moveTo(-8, -12); g.lineTo(8, -12); g.lineTo(9, -18); g.arc(6, -21, 4.2, 0.4, -2.6, true); g.arc(0, -24, 5.5, 0.3, -2.9, true); g.arc(-6, -21, 4.2, 0.2, -2.8, true); g.closePath();
        g.fillStyle = '#ffffff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.2; g.stroke();
        g.beginPath(); g.moveTo(0, 2.5); g.quadraticCurveTo(-5, 0.5, -9, 3.5); g.quadraticCurveTo(-5, 2.5, 0, 4); g.quadraticCurveTo(5, 2.5, 9, 3.5); g.quadraticCurveTo(5, 0.5, 0, 2.5); g.fillStyle = '#3a2018'; g.fill(); } }));
    make('maleta', 140, 130, 0.6, g => {
      rrect(g, -14, -56, 28, 14, 6, null, INK, 5); rrect(g, -14, -56, 28, 14, 6, null, '#5a3a1a', 2.6);
      rrect(g, -50, -46, 100, 78, 12, '#a0582a', INK, 2.6);
      g.fillStyle = '#7a4018'; g.fillRect(-50, -12, 100, 6); g.strokeStyle = INK; g.lineWidth = 1.4; g.strokeRect(-50, -12, 100, 6);
      rrect(g, 18, -40, 22, 14, 3, '#ffd23f', INK, 1.4); rrect(g, -42, 10, 20, 12, 3, '#5ec2ff', INK, 1.4); ell(g, 30, 18, 8, 8, '#e8263c', INK, 1.4);
      // mouth
      g.beginPath(); g.moveTo(-36, -6); g.quadraticCurveTo(0, 30, 36, -6); g.quadraticCurveTo(0, 6, -36, -6); g.fillStyle = '#5a1020'; g.fill(); g.strokeStyle = INK; g.lineWidth = 2; g.stroke();
      for (let i = 0; i < 7; i++) { const x = -27 + i * 9; poly(g, [x - 3.5, -2 + Math.abs(x) * 0.08, x + 3.5, -2 + Math.abs(x) * 0.08, x, 5], '#fffbe8', INK, 1); }
      for (const sd of [-1, 1]) { ell(g, sd * 20, -26, 10, 9, '#fff4b0', INK, 1.8); ell(g, sd * 20 + sd * 2, -25, 5, 5.5, '#d81e3c', null); ell(g, sd * 18, -28, 2, 2, '#fff', null); }
      g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(-32, -40); g.lineTo(-10, -33); g.moveTo(32, -40); g.lineTo(10, -33); g.stroke();
    });
    anim('turbo', 150, 140, 0.62, (g, f) => gremlin(g, { f, s: 2.7, body: '#d8452a', eye: '#ffffff', pupil: '#1b1030', earUp: 3, tuft: false,
      front: g => {
        rrect(g, -12, -9, 24, 4, 2, '#5a3a1a', INK, 0.9); ell(g, -5, -7, 4, 3.4, '#7fd6ff', INK, 1); ell(g, 5, -7, 4, 3.4, '#7fd6ff', INK, 1);
        rrect(g, -1, -20, 2, 7, 0.8, '#c9d3e6', INK, 0.8);
        ell(g, -6, -21, 6, 1.6, '#c9d3e6', INK, 0.9); ell(g, 6, -21, 6, 1.6, '#c9d3e6', INK, 0.9); ell(g, 0, -21, 1.8, 1.8, '#ffd23f', INK, 0.8);
      } }));
    anim('rey', 160, 150, 0.62, (g, f) => gremlin(g, { f, s: 3, body: '#4fb04a', pupil: '#ff2a2a', eye: '#ffe86a', tuft: false,
      behind: g => { poly(g, [-10, -6, 10, -6, 18, 14, -18, 14], '#7a2aa8', INK, 1.3); },
      front: g => {
        poly(g, [-9, -11, -9, -19, -5, -15, 0, -21, 5, -15, 9, -19, 9, -11], '#ffd23f', INK, 1.1);
        ell(g, 0, -15, 1.4, 1.4, '#e8263c', INK, 0.6); ell(g, -6, -14, 1, 1, '#2f80ff', null); ell(g, 6, -14, 1, 1, '#2f80ff', null);
        g.fillStyle = '#ffffff'; g.fillRect(-10, -11, 20, 1.8);
      } }));

    // ---------- projectiles and items
    make('wrench', 26, 12, 0.5, g => wrenchShape(g, 24));
    make('peanut', 12, 8, 0.5, g => { ell(g, -2.2, 0, 3.4, 3, '#d8a860', INK, 1); ell(g, 2.2, 0, 3.4, 3, '#d8a860', INK, 1); ell(g, 0, 0, 2, 2.2, '#d8a860', null); });
    make('pretzel', 16, 14, 0.5, g => { g.strokeStyle = INK; g.lineWidth = 4.4; g.beginPath(); g.arc(-2.5, 0, 4, 0, 6.3); g.arc(2.5, 0, 4, 3.2, 9.4); g.stroke(); g.strokeStyle = '#b8682a'; g.lineWidth = 2.6; g.beginPath(); g.arc(-2.5, 0, 4, 0, 6.3); g.arc(2.5, 0, 4, 3.2, 9.4); g.stroke(); });
    make('cart', 40, 30, 0.5, g => {
      rrect(g, -17, -11, 34, 22, 3, '#c9d3e6', INK, 1.8); rrect(g, -14, -8, 28, 16, 2, '#9aa6be', INK, 1);
      const cols = ['#e8263c', '#5ec26a', '#ffd23f', '#2f80ff', '#ff8a1f', '#ffffff'];
      for (let i = 0; i < 6; i++) ell(g, -10 + (i % 3) * 10, -3.5 + Math.floor(i / 3) * 7, 3, 3, cols[i], INK, 0.8);
      rrect(g, -19, -3, 3, 6, 1, '#5a5f78', INK, 1);
    });
    make('cup', 16, 18, 0.55, g => { poly(g, [-6, -5, 6, -5, 4.5, 7, -4.5, 7], '#ffffff', INK, 1.3); ell(g, 0, -5, 6, 2, '#7a4018', INK, 1.1); g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-1.5, -8); g.quadraticCurveTo(-3, -10, -1.5, -12); g.moveTo(2, -8); g.quadraticCurveTo(0.5, -10, 2, -12); g.stroke(); });
    make('blade', 30, 30, 0.5, g => { for (let i = 0; i < 3; i++) { g.save(); g.rotate(i * 2.094); ell(g, 7, 0, 7.5, 2.8, '#d6deee', INK, 1.2, 0.25); g.restore(); } ell(g, 0, 0, 3, 3, '#ffd23f', INK, 1); });
    make('mask', 22, 22, 0.5, g => { g.strokeStyle = '#ffffff'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(0, -4); g.quadraticCurveTo(3, -9, 0, -11); g.stroke(); poly(g, [-6, -4, 6, -4, 7, 4, 0, 8, -7, 4], '#ffd23f', INK, 1.3); ell(g, 0, 1, 3, 3, '#ffb000', INK, 0.8); });
    make('plane', 24, 18, 0.5, g => paperPlane(g, 1));
    make('pillow', 30, 26, 0.5, g => { g.beginPath(); g.arc(0, 0, 9, 0.35 * Math.PI, 2.65 * Math.PI); g.strokeStyle = INK; g.lineWidth = 9.4; g.stroke(); g.strokeStyle = '#7aa8ff'; g.lineWidth = 6.6; g.stroke(); g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1.6; g.beginPath(); g.arc(0, 0, 9, 0.9 * Math.PI, 1.6 * Math.PI); g.stroke(); });
    make('bolt', 14, 14, 0.5, g => { poly(g, [5, 0, 2.5, 4.3, -2.5, 4.3, -5, 0, -2.5, -4.3, 2.5, -4.3], '#c9d3e6', INK, 1.2); ell(g, 0, 0, 1.8, 1.8, '#5a5f78', null); });
    make('pot', 22, 18, 0.5, g => { rrect(g, -7, -4, 14, 10, 3, '#5a5f78', INK, 1.3); rrect(g, -9, -6, 18, 3, 1.4, '#8a90a8', INK, 1.1); rrect(g, 7, -5, 5, 2, 1, '#3a2a20', INK, 0.8); });
    make('luggage', 26, 22, 0.5, g => { rrect(g, -9, -6, 18, 13, 3, '#2f80ff', INK, 1.3); rrect(g, -3, -9, 6, 4, 1.5, null, INK, 1.3); rrect(g, 3, -3, 5, 3, 1, '#ffd23f', INK, 0.8); });
    for (const [id, col, hi] of [['gemB', '#4aa8ff', '#c8e8ff'], ['gemG', '#3fdc6a', '#c8ffd8'], ['gemR', '#ff3b5c', '#ffd0d8']]) {
      make(id, 12, 14, 0.5, g => { poly(g, [0, -6, 5, 0, 0, 6, -5, 0], col, INK, 1.1); poly(g, [0, -6, 2.5, -1, 0, 0, -2.5, -1], hi, null); });
    }
    make('coin', 14, 14, 0.5, g => { ell(g, 0, 0, 5.6, 5.6, '#ffd23f', INK, 1.2); ell(g, 0, 0, 3.8, 3.8, null, '#d89a10', 0.9); g.fillStyle = '#b07a00'; g.font = 'bold 6px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('M', 0, 0.4); });
    make('food', 22, 18, 0.5, g => { poly(g, [-9, 5, 9, 5, 0, -7], '#f2d29a', INK, 1.3); poly(g, [-7, 3.5, 7, 3.5, 6, 1.8, -6, 1.8], '#5ec26a', null); poly(g, [-6, 1.8, 6, 1.8, 4.5, 0, -4.5, 0], '#e8263c', null); poly(g, [-9, 5, 9, 5, 0, -7], null, INK, 1.3); });
    make('vacuum', 20, 20, 0.5, g => { g.beginPath(); g.arc(0, -1, 6, Math.PI, 0); g.strokeStyle = INK; g.lineWidth = 6.4; g.stroke(); g.strokeStyle = '#e8263c'; g.lineWidth = 4; g.stroke(); rrect(g, -8.4, -1, 4.8, 6, 1, '#d6deee', INK, 1.1); rrect(g, 3.6, -1, 4.8, 6, 1, '#d6deee', INK, 1.1); });
    make('bombitem', 20, 20, 0.5, g => { ell(g, 0, 3, 8, 4, '#3a3550', INK, 1.3); ell(g, 0, 0, 6.5, 4.5, '#e8263c', INK, 1.3); ell(g, -2, -1.5, 2, 1.2, '#ff9aa8', null); });
    make('chest', 34, 30, 0.6, g => { rrect(g, -13, -6, 26, 16, 3, '#c8781a', INK, 1.6); g.beginPath(); g.moveTo(-13, -5); g.quadraticCurveTo(0, -18, 13, -5); g.closePath(); g.fillStyle = '#e8962a'; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.6; g.stroke(); rrect(g, -14, -7, 28, 3.4, 1.2, '#ffd23f', INK, 1.1); rrect(g, -3, -6, 6, 7, 1.5, '#ffd23f', INK, 1.1); ell(g, 0, -2, 1, 1.4, INK, null); });
    make('suitcase', 32, 28, 0.6, g => { rrect(g, -5, -15, 10, 6, 3, null, INK, 3.4); rrect(g, -5, -15, 10, 6, 3, null, '#3a2a20', 1.6); rrect(g, -13, -11, 26, 19, 4, '#7a4ab0', INK, 1.6); g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(-12, -10, 24, 4); rrect(g, 4, -2, 7, 5, 1, '#ffffff', INK, 0.9); g.strokeStyle = INK; g.lineWidth = 1; g.beginPath(); g.moveTo(-6, -11); g.lineTo(-6, 8); g.moveTo(6, -11); g.lineTo(6, 8); g.stroke(); });
    make('door', 50, 70, 0.85, g => {
      rrect(g, -20, -52, 40, 60, 6, '#3a4058', INK, 2); rrect(g, -15, -46, 30, 50, 4, '#5a6080', INK, 1.4);
      ell(g, 0, -30, 7, 7, '#9fd8ff', INK, 1.4); ell(g, -2, -32, 2, 2, '#fff', null); ell(g, 10, -14, 1.8, 1.8, '#ffd23f', INK, 0.9);
      rrect(g, -16, -66, 32, 11, 2, '#18b85a', INK, 1.4); g.fillStyle = '#fff'; g.font = 'bold 7.5px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('SALIDA', 0, -60.3);
    });
  }

  // Replace a procedural sprite with a rendered image (same world size and anchor).
  function useImage(id, img, w, h, ay) {
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    S[id] = finish(c, w, h, ay);
  }
  function loadImages(list) {
    return Promise.all(list.map(([id, src, w, h, ay]) => new Promise(res => {
      const im = new Image(); im.onload = () => { try { useImage(id, im, w, h, ay); } catch (e) { /* keep procedural */ } res(); }; im.onerror = () => res(); im.src = src;
    })));
  }

  return { S, build, loadImages, lighten, darken, INK };
})();
