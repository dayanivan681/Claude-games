// The tutorial (F0): his four moves, one at a time, inside the game itself. Just before each one the world slows
// down until the finger does it, and a key on the screen shows what to do and answers to the real button.
// Nothing here can be lost: it waits, and a jump let go too soon is held until it is a good one.
import { EV, preview } from './physics.js';
import { glyphSVG } from './glyphs.js';

const $ = id => document.getElementById(id), clamp = v => Math.max(0, Math.min(1, v));
const finger = () => matchMedia('(pointer: coarse)').matches;

// what each move asks for: how the key on the screen moves (`act`), the order and what it is good for
const SAY = {
  tap: () => ['tap', finger() ? 'Toca la pantalla' : 'Pulsa espacio', 'un toque, un salto corto'],
  tapped: () => ['up', '¡Suelta!', 'salta al soltar'],
  hold: () => ['fill', 'Mantén pulsado', 'llena el aro: más carga, más alto'],
  more: () => ['fill', 'Un poco más', 'suelta cuando el aro esté lleno'],
  full: () => ['up', '¡Suelta!', ''],
  duck: () => ['stay', 'Mantén pulsado', 'se agacha y pasa sin frenar'],
  under: () => ['stay', 'No sueltes', ''],
  out: () => ['up', 'Ya puedes soltar', ''],
  eraser: () => ['', 'La goma te lanza', 'no toques nada…'],
  dive: () => ['stay', 'Mantén pulsado', 'en el aire, cae antes'],
  free: () => ['', 'Ahora tú', 'todo junto, hasta la tecla Enter'],
};
const PRAISE = { tap: '¡Bien!', hold: '¡Qué salto!', duck: '¡Eso es!', dive: '¡Perfecto!' };

export class Coach {
  constructor(world, noise) { Object.assign(this, { w: world, noise, i: 0, pace: 1, calm: 0, said: '', bounced: false, tries: 0, tried: false, cheer: 0 }); this.show(''); $('coach').querySelector('i').innerHTML = glyphSVG('caps'); }
  get lesson() { return this.w.lessons[this.i]; }
  /** From which lesson he goes on after starting again at x. */
  back(x) { const l = this.w.lessons, k = l.findIndex(q => q.at + 3 > x); this.i = k < 0 ? l.length : k; this.bounced = this.tried = false; this.pace = 1; this.tries = 0; this.cheer = 0; this.show(''); }

  /** Whether the button counts as held at this step: what would spoil the lesson is not listened to. */
  button(s, hold) {
    const l = this.lesson; if (l?.id === 'tap' && s.x > l.at - 4.6) return s.ground < 0 ? false : hold || (s.hold && !!preview(this.w, s).at(-1)?.bad);
    if (l?.id === 'dive' && s.x > l.x && !this.bounced && s.x < l.at + 1.4) return false;
    return hold;
  }

  /** What the rules say has just happened. */
  event(s) {
    const l = this.lesson; if (!l || s.x < l.x) return;
    if (s.ev & EV.BOUNCE) this.bounced = true;
    if (l.id === 'hold') { if (s.ev & EV.JUMP) this.tried = true; if (s.ev & EV.LAND && s.x < l.at && this.tried) this.tries++; }
  }

  /** One frame: says what it has to, and returns how fast the world goes (0, stopped, to 1). */
  update(dt, s, held) {
    const l = this.lesson, x = s.x; let want = 1, say = ''; this.cheer -= dt;
    if (l && x >= l.x && !s.dead) {
      if (l.id === 'tap') {                                // a gap: he waits for the finger, and then for it to let go
        if (s.ground >= 0) want = clamp((s.hold ? l.at + 0.2 - x : l.at - 1.15 - x) / (s.hold ? 0.8 : 1.7)); say = s.hold && s.charge > 0.42 ? 'tapped' : 'tap';
        if (x > l.at + 1.6 && s.ground >= 0) this.done(l);
      } else if (l.id === 'hold') {                        // a step too high for a tap; there he can take his time
        say = s.hold && s.charge > 0.8 ? 'full' : this.tries ? 'more' : 'hold'; if (x > l.at && s.ground >= 0) this.done(l);
      } else if (l.id === 'duck') {                        // a low shelf
        if (!s.hold && s.ground >= 0 && x < l.at) want = clamp((l.at - 1.3 - x) / 1.7); else if (s.hold && x > l.at + 4) want = clamp((l.at + 6.6 - x) / 1.6);
        say = x < l.at - 0.5 ? 'duck' : x < l.at + 3.4 ? 'under' : 'out'; if (x > l.at + 3.5 && !s.hold) this.done(l);
      } else if (l.id === 'dive') {                        // thrown up by the eraser: at the top, everything stops
        const high = this.bounced && s.ground < 0 && x < l.at + 6; if (high && !s.hold) want = clamp((s.vy - 0.6) / 7);
        say = !this.bounced ? 'eraser' : x > l.at + 9 ? 'out' : s.hold ? 'under' : s.ground >= 0 ? 'duck' : s.vy < 9 ? 'dive' : 'eraser'; if (x > l.at + 9 && !s.hold && s.ground >= 0) this.done(l);
      } else { say = 'free'; if (x > l.at + 2) this.i++; }
    }
    this.pace += (want - this.pace) * (1 - Math.exp(-(want > this.pace ? 16 : 13) * dt)); if (want === 0 && this.pace < 0.02) this.pace = 0;
    this.calm += ((want < 0.5 ? 1 : 0) - this.calm) * (1 - Math.exp(-6 * dt));
    if (this.cheer <= 0) this.show(say); $('coach').style.setProperty('--c', s.hold ? s.charge.toFixed(3) : 0); $('coach').classList.toggle('live', held);
    return this.pace;
  }
  done(l) { this.i++; this.bounced = false; this.tries = 0; this.cheer = 0.95; this.noise('good', this.i); this.said = '!'; const c = $('coach'); c.dataset.act = 'good'; c.querySelector('strong').textContent = PRAISE[l.id]; c.querySelector('span').textContent = ''; c.classList.add('on'); }
  show(id) {
    if (id === this.said) return; const was = this.said; this.said = id; const c = $('coach'); c.classList.toggle('on', !!id); if (!id) return;
    const [act, order, why] = SAY[id](); c.dataset.act = act; c.querySelector('strong').textContent = order; c.querySelector('span').textContent = why; if (was !== 'hold' || id !== 'more') this.noise('hint');
  }
  end() { this.show(''); }
}
