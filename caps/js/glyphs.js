// The lettering on every key, in 3D and on the menus: a small stroke alphabet drawn for this game.
// Each glyph is an SVG path in a box 10 wide and 14 tall. `fill` glyphs are solid shapes.
const O = 'M5 0C1.8 0 0 2.6 0 7C0 11.4 1.8 14 5 14C8.2 14 10 11.4 10 7C10 2.6 8.2 0 5 0Z', P = 'M0 14V0H5.6C8.4 0 9.8 1.5 9.8 4C9.8 6.5 8.4 8 5.6 8H0';
export const GLYPHS = {
  A: 'M0 14L5 0L10 14M1.9 9H8.1', B: 'M0 0V14H5.4C8.2 14 9.8 12.6 9.8 10.3C9.8 8 8.2 6.7 5.4 6.7H0M5.2 6.7C7.6 6.7 8.9 5.5 8.9 3.3C8.9 1.2 7.6 0 5.2 0H0',
  C: 'M9.8 3.4C9 1.2 7.4 0 5.2 0C2 0 0 2.6 0 7C0 11.4 2 14 5.2 14C7.4 14 9 12.8 9.8 10.6', D: 'M0 0V14H3.8C8 14 10 11.4 10 7C10 2.6 8 0 3.8 0Z',
  E: 'M9 0H0V14H9M0 6.8H7.4', F: 'M9 0H0V14M0 6.8H7.4', G: 'M9.6 3.2C8.8 1.2 7.3 0 5.2 0C2 0 0 2.6 0 7C0 11.4 2 14 5.2 14C8 14 9.8 12.2 9.8 9V7.6H5.6',
  H: 'M0 0V14M10 0V14M0 6.8H10', I: 'M2 0H8M5 0V14M2 14H8', J: 'M8 0V9.6C8 12.6 6.6 14 4.2 14C2 14 0.6 12.6 0.4 10.4', K: 'M0 0V14M9.4 0L0 8.6M3.6 5.4L10 14',
  L: 'M0 0V14H8.8', M: 'M0 14V0L5 8.4L10 0V14', N: 'M0 14V0L10 14V0', 'Ñ': 'M0 14V3.6L10 14V3.6M2 1C3 -0.6 4.4 -0.4 5 0.4C5.7 1.2 7 1.3 8 0', O, P, Q: `${O}M6.2 9.8L10 14.8`,
  R: `${P}M5 8L9.8 14`, S: 'M9.2 2.8C8.4 1 7 0 4.9 0C2.3 0 0.6 1.3 0.6 3.5C0.6 8 9.6 5.6 9.6 10.3C9.6 12.7 7.8 14 5 14C2.6 14 0.9 12.9 0 10.8',
  T: 'M0 0H10M5 0V14', U: 'M0 0V9C0 12.4 1.8 14 5 14C8.2 14 10 12.4 10 9V0', V: 'M0 0L5 14L10 0', W: 'M-0.6 0L2.4 14L5 4L7.6 14L10.6 0', X: 'M0 0L10 14M10 0L0 14',
  Y: 'M0 0L5 7L10 0M5 7V14', Z: 'M0 0H10L0 14H10',
  0: 'M5 0C2 0 0.4 2.6 0.4 7C0.4 11.4 2 14 5 14C8 14 9.6 11.4 9.6 7C9.6 2.6 8 0 5 0ZM3.2 9.4L6.8 4.6', 1: 'M1.6 3L5.4 0V14M1.8 14H9',
  2: 'M0.6 3.6C0.8 1.3 2.5 0 5 0C7.6 0 9.3 1.4 9.3 3.8C9.3 7.4 0.6 9.4 0.4 14H9.6',
  3: 'M0.6 1.8C1.6 0.6 3 0 4.8 0C7.4 0 9 1.2 9 3.3C9 5.4 7.4 6.6 4.8 6.6C7.8 6.6 9.6 7.9 9.6 10.2C9.6 12.6 7.8 14 4.8 14C2.8 14 1.2 13.3 0.2 11.8',
  4: 'M7 14V0L0 9.8H10', 5: 'M8.8 0H1.6L0.9 6.4C2 5.6 3.3 5.2 4.8 5.2C7.8 5.2 9.6 6.9 9.6 9.5C9.6 12.2 7.8 14 4.8 14C2.6 14 1 13.1 0.1 11.4',
  6: 'M8.4 1.2C7.5 0.4 6.5 0 5.3 0C2.1 0 0.3 2.9 0.3 8C0.3 12 2 14 5 14C7.8 14 9.6 12.3 9.6 9.6C9.6 7 7.9 5.4 5.3 5.4C3 5.4 1.2 6.6 0.4 8.6', 7: 'M0 0H10L3.6 14',
  8: 'M5 6.4C2.4 6.4 0.9 5.2 0.9 3.2C0.9 1.2 2.5 0 5 0C7.5 0 9.1 1.2 9.1 3.2C9.1 5.2 7.6 6.4 5 6.4C2 6.4 0.2 7.8 0.2 10.2C0.2 12.6 2 14 5 14C8 14 9.8 12.6 9.8 10.2C9.8 7.8 8 6.4 5 6.4Z',
  9: 'M1.6 12.8C2.5 13.6 3.5 14 4.7 14C7.9 14 9.7 11.1 9.7 6C9.7 2 8 0 5 0C2.2 0 0.4 1.7 0.4 4.4C0.4 7 2.1 8.6 4.7 8.6C7 8.6 8.8 7.4 9.6 5.4',
  right: 'M0 7H9.6M5.2 2.4L10 7L5.2 11.6', left: 'M10 7H0.4M4.8 2.4L0 7L4.8 11.6', enter: 'M10 1.4V7.8H0.8M4.8 3.4L0.4 7.8L4.8 12.2',
  lift: 'M5 0.4V13.6M1.8 3.6L5 0.4L8.2 3.6M1.8 10.4L5 13.6L8.2 10.4', check: 'M0.4 7.6L3.8 11.2L9.8 3', pause: 'M2.6 1.6V12.4M7.4 1.6V12.4', cross: 'M1 3L9 11M9 3L1 11',
  redo: 'M9.6 3.4V7H6M9.4 7C8.6 4.6 7 3.2 4.8 3.2C2.2 3.2 0.4 5 0.4 7.6C0.4 10.2 2.2 12 4.8 12C6.6 12 8 11.2 8.8 9.8', dot: 'M4.9 7H5.1',
  '!': 'M5 0V8.6M5 13.6V13.8', '¡': 'M5 0.2V0.4M5 5.4V14', ',': 'M5 13L4 16', '.': 'M5 13.6V13.8', ':': 'M5 4V4.2M5 11.6V11.8', '-': 'M1.5 7.4H8.5', '/': 'M8.6 0L1.4 14',
  '?': 'M0.8 3.6C1 1.3 2.6 0 5 0C7.5 0 9.2 1.4 9.2 3.7C9.2 6.6 5 6.3 5 9.4M5 13.6V13.8', '¿': 'M9.2 10.4C9 12.7 7.4 14 5 14C2.5 14 0.8 12.6 0.8 10.3C0.8 7.4 5 7.7 5 4.6M5 0.4V0.2',
  '+': 'M5 2.4V11.6M0.4 7H9.6', '=': 'M0.8 4.5H9.2M0.8 9.5H9.2', '*': 'M5 2V12M0.7 4.5L9.3 9.5M9.3 4.5L0.7 9.5', '#': 'M3.9 0.8L2.3 13.2M7.7 0.8L6.1 13.2M0.7 4.8H9.7M0.3 9.2H9.3',
  '%': 'M8.9 0.8L1.1 13.2M2.4 1C1.1 1 0.1 2 0.1 3.4C0.1 4.8 1.1 5.8 2.4 5.8C3.7 5.8 4.7 4.8 4.7 3.4C4.7 2 3.7 1 2.4 1ZM7.6 8.2C6.3 8.2 5.3 9.2 5.3 10.6C5.3 12 6.3 13 7.6 13C8.9 13 9.9 12 9.9 10.6C9.9 9.2 8.9 8.2 7.6 8.2Z',
  '@': 'M7.3 7C7.3 8.7 6.4 9.8 5 9.8C3.6 9.8 2.7 8.7 2.7 7C2.7 5.3 3.6 4.2 5 4.2C6.4 4.2 7.3 5.3 7.3 7ZM7.3 4.4V8.2C7.3 10 10.4 10 10.4 6.8C10.4 3.1 8.1 0.8 5 0.8C1.7 0.8 -0.4 3.3 -0.4 7C-0.4 10.8 1.9 13.2 5.2 13.2C6.6 13.2 7.7 12.9 8.6 12.3',
};
const ACUTE = 'M6.2 -5L4.4 -2.7', PLAIN = { 'Á': 'A', 'É': 'E', 'Í': 'I', 'Ó': 'O', 'Ú': 'U' };
// how far each narrow glyph really reaches inside its box, for text
const REACH = { I: [2, 8], J: [0.4, 8], L: [0, 8.8], E: [0, 9], F: [0, 9], 1: [1.6, 9], '!': [4.6, 5.4], '¡': [4.6, 5.4], ',': [4, 5], '.': [4.6, 5.4], ':': [4.6, 5.4], M: [0, 10], W: [-0.6, 10.6], T: [0, 10] };

export const SOLID = { caps: 'M5 0L10 6H7V10H3V6H0ZM1 11.8H9V14H1Z', sun: 'M8.5 7.0L8.2 8.3L7.5 9.5L6.3 10.2L5.0 10.5L3.7 10.2L2.5 9.5L1.8 8.3L1.5 7.0L1.8 5.7L2.5 4.5L3.7 3.8L5.0 3.5L6.3 3.8L7.5 4.5L8.2 5.7ZM9.6 5.8L9.6 8.2L12.2 7.0ZM9.1 9.4L7.4 11.1L10.1 12.1ZM6.2 11.6L3.8 11.6L5.0 14.2ZM2.6 11.1L0.9 9.4L-0.1 12.1ZM0.4 8.2L0.4 5.8L-2.2 7.0ZM0.9 4.6L2.6 2.9L-0.1 1.9ZM3.7 2.4L6.2 2.4L5.0 -0.2ZM7.4 2.9L9.1 4.6L10.1 1.9Z', moon: 'M5.8 0.8C2.2 1.1 -0.6 3.8 -0.6 7.2C-0.6 10.8 2.4 13.6 6 13.6C8.4 13.6 10.4 12.5 11.4 10.6C7.4 11.2 4.2 8.9 4.2 5.6C4.2 3.7 4.8 2 5.8 0.8Z' };

/** An inline SVG with one or more glyphs in a row, coloured by `currentColor`. */
export function glyphSVG(text, { weight = 2, cls = '' } = {}) {
  const list = Array.isArray(text) ? text : [text], gap = 13.4, w = 10 + gap * (list.length - 1);
  const marks = list.map((g, i) => (SOLID[g]
    ? `<path d="${SOLID[g]}" transform="translate(${i * gap} 0)" fill="currentColor" stroke="currentColor" stroke-width="0.8" stroke-linejoin="round"/>`
    : `<path d="${GLYPHS[g]}" transform="translate(${i * gap} 0)" fill="none" stroke="currentColor" stroke-width="${weight}" stroke-linecap="round" stroke-linejoin="round"/>`)).join('');
  return `<svg class="glyph ${cls}" viewBox="-1.8 -1.8 ${w + 3.6} 17.6" aria-hidden="true">${marks}</svg>`;
}

/** Draws a glyph centred on (x, y), `size` tall, on a 2D canvas. */
export function drawGlyph(ctx, g, x, y, size, color, weight = 1.9) {
  const k = size / 14; ctx.save(); ctx.translate(x - 5 * k, y - 7 * k); ctx.scale(k, k);
  ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = ctx.fillStyle = color;
  if (SOLID[g]) { ctx.lineWidth = 0.8; const p = new Path2D(SOLID[g]); ctx.fill(p); ctx.stroke(p); } else { ctx.lineWidth = weight; ctx.stroke(new Path2D(GLYPHS[g])); }
  ctx.restore();
}

/** Where each glyph sits in the 8 x 8 atlas used on the 3D keys: [column, row]. */
export const ATLAS = Object.fromEntries([...'ABCDEFGHIJKLMNOPQRSTUVWXYZÑ0123456789', 'caps', 'right', 'left', 'enter', 'lift', 'check', 'dot', ...'+-=¿?*¡!#%/@', 'sun', 'moon'].map((g, i) => [g, [i % 8, Math.floor(i / 8)]]));
/** Every glyph, white on black: it says where there is ink. */
export function drawAtlas(size = 1024) {
  const c = document.createElement('canvas'); c.width = c.height = size; const ctx = c.getContext('2d'), cell = size / 8; ctx.fillRect(0, 0, size, size);
  for (const [g, [i, j]] of Object.entries(ATLAS)) drawGlyph(ctx, g, (i + 0.5) * cell, (j + 0.5) * cell, cell * 0.62, '#fff');
  return c;
}

// ---- words in the same lettering, for titles
const CLOSER = { LT: 3.4, LV: 2.9, LY: 3, TA: 2.6, AT: 2.6, AV: 2.6, VA: 2.6, AY: 2.4, YA: 2.4, FA: 2, PA: 1.6 };      // pairs that would look far apart
function setWord(word, gap = 4.1) {
  let x = 0, last = ''; const out = [];
  for (const ch of word) { const g = PLAIN[ch] || ch, [a, b] = REACH[g] || [0, 10]; x -= CLOSER[last + g] || 0; last = g; out.push({ d: GLYPHS[g] || GLYPHS.dot, x: x - a, up: ch in PLAIN }); x += b - a + gap; }
  return { list: out, w: Math.max(0, x - gap) };
}
/** Words as inline SVGs that wrap like text and take the size and colour of the text around them. */
export function lettering(text, { weight = 2.3 } = {}) {
  const words = text.toUpperCase().split(' ').map(w => {
    const { list, w: wide } = setWord(w), tall = list.some(g => g.up);
    return `<svg viewBox="-1.4 ${tall ? -6.4 : -1.4} ${(wide + 2.8).toFixed(1)} ${tall ? 24 : 19}" style="height:${tall ? 1.263 : 1}em;width:${((wide + 2.8) / 19).toFixed(3)}em">${list.map(g => `<g transform="translate(${g.x.toFixed(1)} 0)"><path d="${g.d}"/>${g.up ? `<path d="${ACUTE}"/>` : ''}</g>`).join('')}</svg>`;
  }).join('');
  return `<span class="lettering" role="img" aria-label="${text.replace(/"/g, '&quot;')}" style="--weight:${weight}">${words}</span>`;
}
/** The same words on a canvas, centred on (cx, cy); returns their width. */
export function drawWords(ctx, text, cx, cy, size, color, weight = 2.2) {
  const k = size / 14, words = text.toUpperCase().split(' ').map(w => setWord(w)), space = 9, total = words.reduce((n, w) => n + w.w, 0) + space * (words.length - 1);
  ctx.save(); ctx.translate(cx - (total * k) / 2, cy - 7 * k); ctx.scale(k, k); ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = color; ctx.lineWidth = weight; let x = 0;
  for (const w of words) { for (const g of w.list) { ctx.save(); ctx.translate(x + g.x, 0); ctx.stroke(new Path2D(g.d)); if (g.up) ctx.stroke(new Path2D(ACUTE)); ctx.restore(); } x += w.w + space; }
  ctx.restore(); return total * k;
}
