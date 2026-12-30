// The levels, one per function key. Each one is laid out from left to right with a cursor:
// run/gap/up/down move it, and salt, roofs, letters and so on are placed on the last platform,
// measured from its left end. Units are "Caps widths" (he is about 1.5 long and 1.2 tall).
import { index, TUNE } from './physics.js';

class Layout {
  constructor(margin = 0) {
    // `margin` makes every gap wider and every hazard bigger: the checker uses it to see how much room for error a level leaves.
    this.m = margin;
    this.x = 0; this.y = 0; this.open = false; this.on = null;
    Object.assign(this, { solids: [], hazards: [], pads: [], letters: [], checks: [], tips: [], lessons: [], goal: null, chase: null });
  }
  solid(x0, x1, y0, y1, extra) {
    const b = { id: this.solids.length, x0, x1, y0, y1, kind: 'block', lift: null, sink: -1, light: -1, ...extra };
    this.solids.push(b); return b;
  }
  platform(len, extra = {}) {
    const m = this.m, x0 = this.x + (this.open ? m : 0), b = this.solid(x0, this.x + len, this.y - 30, this.y, { left: this.x, right: this.x + len, ...extra });
    if (!this.checks.length) this.checks.push({ x: this.x + 1.6, y: this.y, solid: b.id });
    this.on = b; this.x += len; this.open = false;
    return this;
  }
  // ---- the ground
  run(len) { return this.platform(len); }
  gap(len) { if (this.on) this.on.x1 = this.on.right - this.m; this.x += len; this.open = true; return this; }
  up(dy) { this.y += dy; return this; }
  down(dy) { this.y -= dy; return this; }
  // ---- special ground
  eraser(len = 1.8) { return this.platform(len, { kind: 'eraser' }); }
  sink(len = 2.2) { return this.platform(len, { kind: 'sink', sink: this.solids.filter(b => b.kind === 'sink').length }); }
  lift(len, amp, period, phase = 0) { return this.platform(len, { kind: 'lift', lift: { shape: 'wave', amp, period, phase } }); }
  key(len, amp, period, phase = 0) { return this.platform(len, { kind: 'key', lift: { shape: 'key', amp, period, phase } }); }
  /** A key of light: it is only there while its kind (0 the sun, 1 the moon) is on. */
  lamp(len, kind) { return this.platform(len, { kind: 'lamp', light: kind, y0: this.y - 0.8 }); }
  // ---- on the last platform
  at(dx) { return this.on.left + dx; }
  salt(dx, len = 1) {
    const x = this.at(dx), m = this.m;
    this.hazards.push({ kind: 'salt', x0: x + 0.08 - m, x1: x + len - 0.08 + m, y0: this.on.y1 - 0.1, y1: this.on.y1 + 0.42 + m / 2, x, len, y: this.on.y1 });
    return this;
  }
  roof(dx, len, clearance = 0.98, thick = 0.5) {
    const y = this.on.y1 + clearance;
    this.solid(this.at(dx), this.at(dx) + len, y, y + thick, { kind: 'roof', left: this.at(dx), right: this.at(dx) + len }); return this;
  }
  /** A roof that reaches far up: the only way past is under it. */
  gate(dx, len, clearance = 0.98) { return this.roof(dx, len, clearance, 7); }
  wall(dx, len, h) { this.solid(this.at(dx), this.at(dx) + len, this.on.y1 - 0.05, this.on.y1 + h, { kind: 'wall', left: this.at(dx), right: this.at(dx) + len }); return this; }
  /** A door of light: closed while its kind is on. */
  door(dx, kind, h = 5) { this.solid(this.at(dx), this.at(dx) + 1, this.on.y1 - 0.05, this.on.y1 + h, { kind: 'door', light: kind, left: this.at(dx), right: this.at(dx) + 1 }); return this; }
  /** One more key of light, over or under the way. */
  also(dx, dy, len, kind) { const x = this.at(dx), y = this.on.y1 + dy, m = this.m; this.solid(x + m, x + len - m, y - 0.8, y, { kind: 'lamp', light: kind, left: x, right: x + len }); return this; }
  stamp(dx, len, period, phase = 0, high = 3.4) {
    const x = this.at(dx), m = this.m;
    this.hazards.push({ kind: 'stamp', x0: x - m, x1: x + len + m, y0: this.on.y1, x, len, y: this.on.y1, stamp: { period, phase, high } }); return this;
  }
  boost(dx, len = 1.2) { this.pads.push({ x0: this.at(dx) - 0.2, x1: this.at(dx) + len + 0.2, x: this.at(dx), len, y: this.on.y1 }); return this; }
  letter(dx, dy, r = TUNE.letter) { this.letters.push({ x: this.at(dx), y: this.on.y1 + dy, r: r - this.m / 2 }); return this; }
  /** `lit` says which light is on when he starts again from here. */
  check(dx = 1.5, lit = 0) { this.checks.push({ x: this.at(dx), y: this.on.y1, solid: this.on.id, lit }); return this; }
  tip(dx, len, text) { this.tips.push({ x0: this.at(dx), x1: this.at(dx) + len, text }); return this; }
  /** Something to teach here (tutorial.js): `x` is where it starts, `at` the place that matters. */
  lesson(id, dx, at) { this.lessons.push({ id, x: this.at(dx), at: this.at(at) }); return this; }
  cat(speed, lead = 6.4, far = 6.4, wait = 1.2) { this.chase = { speed, lead, far, wait }; return this; }
  // ---- the Enter key at the end (or, in the last level, the empty place on the keyboard)
  enter() { this.platform(9, { kind: 'end' }); this.goal = { x: this.on.left + 3.6, y: this.on.y1 }; return this; }
}

/** The level where he gets home; what comes after it happens somewhere else. */
export const HOME = 11;
export const WORLDS = [
  { id: 'shelf', name: 'La repisa' },
  { id: 'desk', name: 'El escritorio' },
  { id: 'keys', name: 'El teclado' },
  { id: 'shop', name: 'El taller' },
];

const LEVELS = [
  // ---------------------------------------------------------------- La repisa
  { name: 'Suelta y salta', letters: 'QWE', build: l => l
    .run(13).tip(1, 10, 'Mantén pulsado y suelta para saltar')
    .gap(2.7).run(7.5)
    .gap(3).run(8).letter(-1.5, 2.3).tip(0, 7, 'Cuanto más mantienes, más alto salta')
    .up(3).run(8).letter(5, 3.9)
    .gap(3.2).down(1.5).run(9).check(1.2)
    .gap(4).run(6)
    .gap(2.8).run(3).gap(2.8).up(0.8).run(3).letter(1.4, 2.8).gap(2.8).up(0.8).run(6)
    .up(0.8).run(3).up(0.8).run(3).up(3.2).run(6)
    .gap(3.4).down(2).enter() },
  { name: 'Agáchate', letters: 'RTY', build: l => l
    .run(18).gate(8.5, 3).tip(2, 8, 'Mantén pulsado para pasar agachado')
    .gap(2.8).run(10).gate(4, 2.6)
    .gap(3).run(9).roof(3.2, 3).letter(4.7, 2.7)
    .up(2.8).run(6).gap(3).down(1).run(10).check(1.2).gate(4.6, 2.4)
    .gap(3.2).run(13).gate(3, 2).letter(6.5, 2.7).gate(8, 2)
    .gap(3).up(1.6).run(4.4).gap(3).up(1.6).run(11).gate(3, 5).letter(12.2, 3.5)
    .gap(3.6).down(1.6).run(6).enter() },
  { name: 'Un grano de sal', letters: 'UIO', build: l => l
    .run(16).salt(9.5, 1).tip(2, 7, 'La sal no es para caracoles: sáltala')
    .gap(2.8).run(10).salt(4.4, 1.6).letter(5.2, 3.3)
    .gap(3).run(11).gate(2.6, 2.4).salt(7.4, 1)
    .up(0.8).run(5).up(0.8).run(10).salt(3.4, 1.8).check(7.6)
    .gap(3.2).run(3.4).gap(3).run(8.5).salt(5, 1.2).letter(-1.5, 2.8)
    .gap(3).up(1).run(13).gate(3, 2.2).salt(8, 2.2)
    .gap(3).down(1).run(4).gap(3).down(1).run(4).gap(3).down(1).run(14.5).salt(4.2, 1).salt(10.4, 1).letter(7.8, 1.4)
    .gap(3).enter() },
  { name: 'El gato despierta', letters: 'PAS', build: l => l
    .run(17).tip(1, 9, '¡Que no te alcance la zarpa!')
    .gap(3).run(8.5).salt(4.6, 1)
    .gap(3).run(10).gate(3.4, 2.4)
    .up(2).run(7).gap(3).run(6).letter(-1.5, 2.9).gap(3).up(1).run(8).salt(3.8, 1.2)
    .gap(3.2).down(2).run(11).check(1.2).gate(5, 2.6)
    .gap(3).run(3.6).letter(1.8, 3.2).gap(3).run(3.6).gap(3).run(9.5).salt(4, 1.4)
    .up(2).run(6).up(0.8).run(6).gap(3.2).down(2).run(9).salt(4.6, 1).letter(5.1, 3.3)
    .gap(3).enter().cat(3.4) },
  // ---------------------------------------------------------------- El escritorio
  { name: 'Gomas de borrar', letters: 'DFG', build: l => l
    .run(13).tip(2, 9, 'Las gomas de borrar rebotan')
    .gap(1.4).eraser(2.4).gap(1.4).up(3.8).run(9).letter(-1.4, 1.6)
    .gap(3).down(2.8).run(9).salt(4, 1.4)
    .gap(1.4).eraser(2).gap(3.8).run(11).check(1.4).tip(2, 9, 'En el aire, mantén pulsado para bajar antes')
    .gap(1.4).eraser(2).run(14).salt(3.3, 1.9).letter(4.2, 3.1)
    .gap(1.4).eraser(2).gap(3).up(2).eraser(2).gap(3).up(2).run(9).letter(-1.6, 3.6)
    .gap(3).down(1.6).run(4).gap(1.4).eraser(2).gap(3.6).enter() },
  { name: 'Teclas sueltas', letters: 'HJK', build: l => l
    .run(14).tip(3, 9, 'Las teclas sueltas se caen: no te quedes')
    .gap(2.6).sink(2.6).gap(2.6).sink(2.6).gap(2.6).run(8).letter(-3.9, 2.6)
    .gap(2.7).sink(2.6).gap(2.7).up(0.8).sink(2.6).gap(2.7).up(0.8).sink(2.6).gap(2.7).up(0.8).run(10).check(1.4)
    .salt(5.4, 1.2)
    .gap(2.8).down(1).sink(2.6).gap(2.8).down(1).sink(2.6).gap(1.4).eraser(2).gap(3).up(2.4).run(8).letter(-2.2, 3.4)
    .gap(2.7).run(6.4).gate(2.2, 1.8).gap(2.7).sink(2.6).gap(2.7).run(7.5)
    .gap(2.8).sink(2.5).gap(2.8).sink(2.5).letter(1.2, 3.2).gap(2.8).sink(2.5).gap(2.8).enter() },
  { name: 'Sello urgente', letters: 'LZX', build: l => l
    .run(11.5).tip(1.5, 8.5, 'El sello cae de golpe: espera en el escalón y salta a tiempo')
    .up(1.5).run(10).stamp(3.8, 2, 2.8, 0.84)
    .gap(3).run(7.5).up(1.5).run(12.5).stamp(3.6, 2, 2.8, 0).letter(8.8, 2.9)
    .gap(1).lift(3.4, 4, 3.6).gap(0.6).up(4).run(9).check(1.4)
    .gap(3).run(8).gate(2.6, 2).up(1.5).run(9).stamp(3.6, 2, 2.6, 0)
    .gap(2.4).lift(3.2, 2.2, 3).gap(2.4).lift(3.2, 2.2, 3, 0.5).gap(2.4).run(8).letter(-1.4, 4.2)
    .down(2).run(9).salt(4.4, 1).up(1.5).run(15).stamp(3.6, 2, 2.6, 0).stamp(8.6, 2, 2.6, 0.5)
    .gap(3).run(6.5).letter(3.4, 3.9).gap(3).enter() },
  { name: '¡Corre, Caps!', letters: 'CVB', build: l => l
    .run(16)
    .gap(3).run(6).gap(2.7).sink(3).gap(2.7).sink(3).gap(2.7).run(8).salt(3.6, 1).letter(-1.4, 2.8)
    .gap(1.4).eraser(2).gap(2.4).up(2.8).run(10).gate(4.4, 2.4)
    .gap(3).down(1.6).run(9.5).check(1.2).salt(5.2, 1.3)
    .gap(3).run(3.6).gap(3).run(3.6).letter(1.8, 3.4).up(2).run(7)
    .gap(1.4).eraser(2).gap(3.8).run(9).salt(4.6, 1)
    .gap(2.7).sink(3).gap(2.7).sink(3).letter(1.5, 3.2).gap(2.7).run(7)
    .gap(3).enter().cat(3.4) },
  // ---------------------------------------------------------------- El teclado
  { name: 'Dictado', letters: 'NM1', build: l => l
    .run(14).tip(3, 9, 'Alguien escribe: las teclas suben y bajan')
    .key(2.2, 1.6, 2.8, 0.6).key(2.2, 1.6, 2.8, 0.35).key(2.2, 1.6, 2.8, 0.1).run(9).letter(4, 3.6)
    .gap(2.4).key(2.8, 2, 2.8, 0.55).gap(2.4).key(2.8, 2, 2.8, 0.2).gap(2.4).run(10).check(1.4).salt(5.4, 1.2)
    .key(2.2, 1.6, 2.6, 0.7).key(2.2, 1.6, 2.6, 0.5).key(2.2, 1.6, 2.6, 0.3).key(2.2, 1.6, 2.6, 0.1).letter(1.1, 3.6)
    .up(1.4).run(9).gate(3, 2.4)
    .gap(2.6).key(2.8, 2, 2.6, 0.2).gap(2.6).key(2.8, 2, 2.6, 0.8).letter(1.4, 3.3).gap(2.6).key(2.8, 2, 2.6, 0.4).gap(2.6).run(7.5)
    .gap(3).enter() },
  { name: 'Flecha derecha', letters: '234', build: l => l
    .run(17).boost(9.5).tip(2, 7, 'La flecha te lanza hacia delante')
    .gap(5.6).run(13).salt(7.6, 1.4)
    .gap(3).run(14).boost(6.4).gap(6).up(1.2).run(11).letter(-3, 3.6).check(4)
    .gate(6.4, 2.2)
    .gap(3).run(17).boost(3.4).salt(10.4, 3.4)
    .gap(3).run(13).boost(5.4).gap(5.4).sink(3.8).letter(-2.7, 3.4).gap(2.8).run(8)
    .gap(1.4).eraser(2).gap(2.6).up(2.8).run(13).boost(5.4).gap(6.6).down(2).run(11).letter(-3.4, 4.6)
    .gap(3).enter() },
  { name: 'Pantalla completa', letters: '567', build: l => l
    .run(14).salt(9, 1.2)
    .gap(3).run(11).gate(2.8, 2.2).salt(7.4, 1.2).letter(8, 3.2)
    .gap(1.4).eraser(2).gap(3.2).up(2.4).run(10).stamp(4.6, 2, 2.6, 0.7)
    .gap(2.7).sink(2.6).gap(2.7).sink(2.6).gap(2.7).run(10).check(1.4)
    .key(2.2, 1.6, 2.6, 0.6).key(2.2, 1.6, 2.6, 0.3).key(2.2, 1.6, 2.6, 0).run(10).salt(4.4, 1.5).letter(5.1, 3.4)
    .gap(2.6).lift(3.2, 3, 3.4).gap(2.4).up(2.8).run(13).boost(5.4)
    .gap(5.8).run(11).check(3).gate(6.4, 2.4)
    .gap(1.4).eraser(2).gap(3.2).eraser(2).gap(3.4).run(9).salt(4.6, 1.3).letter(-2.7, 5.3)
    .gap(2.8).sink(2.6).gap(2.8).key(2.8, 2, 2.6, 0.5).gap(2.8).run(7.5)
    .gap(3).enter() },
  { name: 'De vuelta a casa', letters: '890', build: l => l
    .run(17)
    .gap(3).run(8.5).salt(4.4, 1.2).gap(2.8).sink(3).gap(2.8).run(10).gate(3.4, 2.2).letter(8.6, 3.4)
    .key(2.2, 1.4, 2.6, 0.6).key(2.2, 1.4, 2.6, 0.3).run(9).salt(4, 1.2)
    .gap(1.4).eraser(2).gap(2.6).up(2.6).run(13).boost(5.4).gap(5.8).down(1).run(11).check(3).letter(-3, 4.2)
    .up(2).run(8).salt(3.8, 1)
    .gap(2.8).sink(3).gap(2.8).sink(3).letter(1.5, 3.3).gap(2.8).run(10).gate(3.6, 2.8)
    .gap(3).run(3.8).gap(3).run(3.8).up(2).run(13).boost(5.4)
    .gap(6).down(1.4).run(9.5).salt(4.6, 1.2)
    .gap(3).enter().cat(3.4) },
  // ---------------------------------------------------------------- El taller
  // After a door of light it is known which light is on, so what comes next can count on it.
  { name: 'Sol y luna', letters: '+-=', build: l => l
    .run(35).door(10, 0).door(17.5, 1).tip(1.5, 9, 'Una puerta de luz: salta y se apaga').tip(11.6, 8, 'Cada salto cambia: o sol o luna')
    .also(31, 2, 4, 1).also(31, 4, 4, 0).tip(24, 12, 'Sube de luz en luz')
    .up(6).run(11).letter(-1.6, 1.4).check(1.6)
    .lamp(3.4, 0).lamp(3.4, 1).lamp(3.4, 0).lamp(3.4, 1)
    .run(18).check(1.4).door(5, 0).tip(6.5, 11, 'Si ya brilla, al saltar se apagará: da antes otro salto')
    .gap(2.6).lamp(3.8, 1).gap(2.6).run(12).check(1.4).door(4.5, 1).tip(5.8, 8, 'Aquí no saltes: déjate caer')
    .down(1.5).lamp(4, 0).letter(2.4, 1).down(1.5).lamp(5, 0).gap(2.6).run(9).check(1.4)
    .gap(2.6).up(0.8).lamp(3.6, 0).gap(2.6).up(0.8).lamp(3.6, 1).gap(2.6).up(0.8).lamp(3.6, 0).letter(-1.2, 3.4).gap(2.6).up(0.8).lamp(3.6, 1).gap(2.8).enter() },
  { name: 'A media luz', letters: '¿?*', build: l => l
    .run(16).salt(9.5, 1.2).tip(2, 8, 'Saltar la sal también cambia la luz')
    .gap(2.6).lamp(3.6, 0).gap(2.6).up(0.9).lamp(3.6, 1).gap(2.6).up(0.9).lamp(3.6, 0).gap(2.6).up(0.9).run(12.5).check(1.4, 1).salt(6, 1.2)
    .down(1.9).lamp(4.6, 0).also(2.4, 3.1, 3.6, 1).letter(4.6, 5.3).gap(2.6).up(0.6).run(18).check(1.4).gate(4, 2.6).door(10.5, 0)
    .gap(2.6).lamp(3.6, 0).down(1.4).lamp(3.8, 0).gap(2.6).lamp(3.6, 1).letter(-1.2, 3).down(1.4).lamp(4, 1).gap(2.6).run(14).check(1.4)
    .also(9.8, 2, 4.2, 0).also(9.8, 4, 4.2, 1).also(9.8, 6, 4.2, 0).up(8).run(11).letter(-0.6, 2.2).salt(5.6, 1.4)
    .gap(3).enter() },
  { name: 'Cortocircuito', letters: '¡!#', build: l => l
    .run(13).tip(2, 9, 'Rebotar no cambia la luz: solo tus saltos')
    .gap(2.4).eraser(2.4).letter(4.6, 5.9).gap(2).up(3).lamp(4.4, 1).gap(2.6).run(15).check(1.4).door(4.4, 1).boost(8.4).tip(5.6, 8, 'La flecha ya te lanza: no hace falta saltar')
    .gap(3).down(3).lamp(6, 0).gap(2.6).run(9).check(1.4)
    .gap(2.6).sink(2.6).gap(2.6).lamp(3.6, 1).letter(5, 3.3).gap(2.6).sink(2.6).gap(2.6).lamp(3.6, 1).gap(2.6).run(12).check(1.4).door(5, 0)
    .gap(2.4).eraser(2).gap(3).up(2).eraser(2).letter(3.6, 5.9).gap(3).up(2).lamp(4, 0).gap(2.6).lamp(3.6, 1).gap(2.6).run(8)
    .gap(3).enter() },
  { name: 'Apaga y vámonos', letters: '%/@', build: l => l
    .run(19).door(11, 0)
    .gap(2.8).lamp(4, 0).letter(5.3, 3.2).gap(2.6).lamp(4, 1).gap(2.8).run(13).door(6, 0)
    .down(1.4).lamp(4, 1).down(1.4).lamp(4, 1).gap(2.8).run(10).check(1.2).salt(5, 1)
    .lamp(3.4, 0).lamp(3.4, 1).lamp(3.4, 0).letter(3.5, 2.9).lamp(3.4, 1).run(11)
    .gap(2.4).eraser(2).gap(2.4).up(2.8).lamp(4.4, 0).gap(2.8).run(9).check(1.2).door(4.6, 1)
    .gap(2.8).lamp(4, 1).down(1.4).lamp(4, 1).letter(5.4, 3.1).gap(2.8).lamp(4, 0).gap(2.8).run(8)
    .gap(3).enter().cat(3.4) },
];

// ---------------------------------------------------------------- before F1: his four moves, one at a time
/** The number of the tutorial. It is not one of the levels: they keep theirs, and what was won in them stays. */
export const TOUR = -1;
const FIRST = { name: 'Primeros pasos', letters: 'CAPS', build: l => l
  .run(12).lesson('tap', 8.8, 12)
  .gap(1.8).run(12.5).letter(1.3, 1.4, 2).check(3.4).lesson('hold', 5.4, 12.5)
  .up(3).run(24).letter(1.6, 1.4, 1.6).check(3.2).lesson('duck', 6.4, 11.5).gate(11.5, 3).letter(13, 0.55).check(19.4).lesson('dive', 20, 24)
  .gap(1.4).eraser(2.4).run(18).gate(2.1, 2.6).letter(3.5, 0.55).check(9.6).lesson('free', 10.4, 18)
  .gap(2.6).run(5).up(1.8).run(5.5).gap(2.8).down(0.8).enter() };

/** Builds a level's world. The same number always gives the same world. */
export function buildLevel(n, margin = 0) {
  const def = n === TOUR ? FIRST : LEVELS[n], l = new Layout(margin);
  def.build(l);
  const { solids, hazards, pads, letters, checks, tips, lessons, goal, chase } = l;
  letters.forEach((p, i) => { p.ch = def.letters[i]; });
  return index({ n, home: n === HOME, tour: n === TOUR, name: def.name, world: Math.max(0, Math.floor(n / 4)), solids, hazards, pads, letters, checks, tips, lessons, goal, chase, end: l.x });
}
export const LEVEL_LIST = LEVELS.map((d, n) => ({ n, key: `F${n + 1}`, name: d.name, letters: d.letters, world: Math.floor(n / 4) }));
/** What there is to say about a level, the tutorial included. */
export const levelInfo = n => (n === TOUR ? { n, key: 'F0', name: FIRST.name, letters: FIRST.letters, world: 0 } : LEVEL_LIST[n]);
