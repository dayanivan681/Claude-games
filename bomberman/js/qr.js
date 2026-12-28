// A QR code from a short text (an invitation's link): QR(text) → rows of true (dark) and false. Byte mode, correction level L,
// versions 1 to 5, which hold up to 106 characters. Follows ISO/IEC 18004.
window.QR = text => {
  'use strict';
  const data = [...new TextEncoder().encode(text)], EC = [7, 10, 15, 20, 26], ALL = [26, 44, 70, 100, 134];
  const v = EC.findIndex((e, i) => ALL[i] - e - 2 >= data.length); if (v < 0) return null;
  const size = 21 + 4 * v, room = ALL[v] - EC[v];
  // the words: mode and length, the text, filling, and then the ones that correct errors (Reed–Solomon)
  const w = [0x40 | data.length >> 4]; let rest = data.length & 15;
  for (const b of data) { w.push(rest << 4 | b >> 4); rest = b & 15; } w.push(rest << 4);
  for (let p = 0xec; w.length < room; p ^= 0xfd) w.push(p);
  const mul = (a, b) => { let r = 0; for (; b; b >>= 1) { if (b & 1) r ^= a; a = a << 1 ^ (a >> 7) * 0x11d; } return r; };
  let gen = [1]; for (let i = 0, root = 1; i < EC[v]; i++, root = mul(root, 2)) gen = [...gen, 0].map((c, k) => c ^ mul(gen[k - 1] || 0, root));
  const ec = new Array(EC[v]).fill(0);
  for (const b of w) { const f = b ^ ec.shift(); ec.push(0); for (let k = 0; k < ec.length; k++) ec[k] ^= mul(gen[k + 1], f); }
  const words = [...w, ...ec];
  // the fixed parts: the three corner eyes, the small one, the dotted lines and the room for the format
  const m = Array.from({ length: size }, () => new Array(size).fill(false)), set = Array.from({ length: size }, () => new Array(size).fill(false));
  const put = (x, y, on) => { if (x >= 0 && y >= 0 && x < size && y < size) { m[y][x] = !!on; set[y][x] = true; } };
  for (let i = 0; i < size; i++) { put(6, i, i % 2 === 0); put(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); put(cx + dx, cy + dy, d !== 2 && d !== 4); }
  if (v) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) put(size - 7 + dx, size - 7 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  const format = mask => {
    const d = 1 << 3 | mask; let r = d; for (let i = 0; i < 10; i++) r = r << 1 ^ (r >> 9) * 0x537;
    const bits = (d << 10 | r) ^ 0x5412, bit = i => bits >> i & 1;
    for (let i = 0; i < 6; i++) put(8, i, bit(i)); put(8, 7, bit(6)); put(8, 8, bit(7)); put(7, 8, bit(8)); for (let i = 9; i < 15; i++) put(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) put(size - 1 - i, 8, bit(i)); for (let i = 8; i < 15; i++) put(8, size - 15 + i, bit(i));
    put(8, size - 8, true);
  };
  format(0);
  // the words, zigzagging up and down from the bottom right corner
  let n = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let k = 0; k < size; k++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = (right + 1 & 2) === 0 ? size - 1 - k : k;
      if (!set[y][x] && n < words.length * 8) { m[y][x] = !!(words[n >> 3] >> 7 - (n & 7) & 1); n++; }
    }
  }
  // the mask that leaves the evenest picture
  const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, x => x % 3, (x, y) => (x + y) % 3, (x, y) => ((x / 3 | 0) + (y / 2 | 0)) % 2, (x, y) => x * y % 2 + x * y % 3, (x, y) => (x * y % 2 + x * y % 3) % 2, (x, y) => ((x + y) % 2 + x * y % 3) % 2];
  const flip = f => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!set[y][x] && f(x, y) === 0) m[y][x] = !m[y][x]; };
  const cost = () => {
    let c = 0, dark = 0;
    for (let y = 0; y < size; y++) for (const at of [x => m[y][x], x => m[x][y]]) for (let x = 0, run = 0; x < size; x++) { run = x && at(x) === at(x - 1) ? run + 1 : 1; if (run === 5) c += 3; else if (run > 5) c++; }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { dark += m[y][x]; if (x && y && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) c += 3; }
    return c + Math.floor(Math.abs(dark / size / size - 0.5) * 20) * 10;
  };
  let best = 0, low = Infinity; MASKS.forEach((f, i) => { format(i); flip(f); const c = cost(); if (c < low) { low = c; best = i; } flip(f); });
  format(best); flip(MASKS[best]);
  return m;
};
