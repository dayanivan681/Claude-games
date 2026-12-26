// Every still picture of the cast, taken from the game itself: its models, poses and light, over a clear background.
//
//   npx http-server bomberman -p 8765 &  then  node pictures.mjs [url] [flat|icons]
//
//   ../models/flat.webp          the cast for devices without WebGL (castPic in index.html): 132 × 154 px cells, 88 px per
//                                tile, feet 24 px above the bottom. Rows 0–3: the bombers facing down, left and up (still,
//                                left step, right step) and cheering; rows 4–7: two enemies a row, same three views × 2;
//                                then the bosses, 8 a row, in cells 1.5 times as big at 72 px per tile
//   ../icons/bomber-0..3.webp    portraits, in the order of PALS
//   ../icons/hero.webp           the hero jumping for joy on the title
//   ../icons/icon-*.png          the app's icons
//
// Needs Playwright and its Chromium.
import { createRequire } from 'module';
import { writeFileSync } from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright');

const url = process.argv[2] || 'http://localhost:8765/', only = process.argv[3], out = new URL('../', import.meta.url);
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 500, height: 400 }, serviceWorkers: 'block' })).newPage();
page.on('pageerror', e => { console.error(e.message); process.exitCode = 1; });
await page.goto(url);
await page.waitForFunction(() => document.getElementById('app').classList.contains('fx') && !Fx3D.debug().coming, null, { timeout: 60000 });
await page.evaluate(() => { localStorage.setItem('bomblast_lastStage', '2'); BOMBLAST.act('title'); BOMBLAST.act('continue'); });
await page.waitForTimeout(500);

await page.evaluate(async () => {
  // take the 3D layer over: the last state the game drew, with only the characters asked for in it
  const st0 = await new Promise(done => { const f = Fx3D.frame; Fx3D.frame = (st, ...a) => { const o = f(st, ...a); Fx3D.frame = () => {}; done(st); return o; }; });
  const THREE = await import(new URL('vendor/three.module.min.js', location.href).href), { scene, renderer, chars } = Fx3D.debug();
  await new Promise(r => setTimeout(r, 300));
  Math.random = () => 0.3;   // the same picture every time
  const st = { ...st0, danger: null, phase: 'play', mode: 'adventure', players: [], enemies: [], t: 3 }, HALF = Math.PI / 180;
  chars.update(st, 0.016); for (const o of scene.children) if (!o.isLight) o.visible = false;

  // j: { pal (number) or foe (id), face, steps (tiles walked), from, win, frames, turn, up (camera's height, degrees), w, h, and
  //      ppu + foot (seen flat) or far + at (through a lens) }. Returns a canvas of w × h.
  window.shot = j => {
    const n = j.frames || 40, dt = 1 / 60, me = { x: 7, y: 6, alive: true };
    if (j.foe) Object.assign(me, { def: st0.enemyDefs.find(d => d.id === j.foe), di: j.face || 0, deadT: 0, spawnT: 0, hitT: 0, charge: 0, bob: 0 });
    else Object.assign(me, { pal: st0.pals[j.pal], face: j.face || 0, moving: !!j.steps, walk: 0, placeT: 0, inv: 0, shieldT: 0, winner: !!j.win, human: false });
    st.players = j.foe ? [] : [me]; st.enemies = j.foe ? [me] : []; st.t = 3;
    const had = new Set(scene.children), [dx, dy] = [[0, 1], [-1, 0], [1, 0], [0, -1]][j.face || 0], step = (j.steps || 0) / n;
    for (let i = 1; i <= n; i++) { me.x += dx * step; me.y += dy * step; st.t += dt; if (me.pal) me.walk = (j.from || 0) + step * i; chars.update(st, dt); }
    const root = scene.children.find(o => !had.has(o)), [tilt, shadow, ring] = root.children;
    shadow.visible = false; if (ring) ring.visible = false; root.visible = true; if (j.turn) tilt.children[0].rotation.y += j.turn;
    const up = (j.up ?? 42) * HALF, at = root.position.clone().add(new THREE.Vector3(...(j.at || [0, 0, 0]))), away = new THREE.Vector3(0, Math.sin(up), Math.cos(up));
    const cam = j.far ? new THREE.PerspectiveCamera(17, j.w / j.h, 0.1, 100) : new THREE.OrthographicCamera(-j.w / 2 / j.ppu, j.w / 2 / j.ppu, (j.h - j.foot) / j.ppu, -j.foot / j.ppu, 0.1, 100);
    cam.position.copy(at).addScaledVector(away, j.far || 20); cam.lookAt(at);
    const k = j.w > 600 ? 1 : 2; renderer.setPixelRatio(1); renderer.setSize(j.w * k, j.h * k, false); renderer.render(scene, cam);
    const c = canvas(j.w, j.h); c.g.drawImage(renderer.domElement, 0, 0, j.w, j.h);
    st.players = []; st.enemies = []; chars.update(st, dt); return c;
  };
  window.canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.g = c.getContext('2d'); c.g.imageSmoothingQuality = 'high'; return c; };
  window.file = (c, type, q) => new Promise(r => c.toBlob(b => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(b); }, 'image/' + type, q));
});
const save = async (name, data) => { const b = Buffer.from(data, 'base64'); writeFileSync(new URL(name, out), b); console.log(name, Math.round(b.length / 1024), 'KB'); };

if (only !== 'icons') await save('models/flat.webp', await page.evaluate(() => {
  const FOES = ['globo', 'gota', 'murci', 'chispa', 'fantasma', 'ojo', 'diablo', 'calavera'], BOSSES = ['jefe', 'escorpion', 'yeti', 'dragon'], W = 132, H = 154;
  const STRIDE = { globo: 0.45, gota: 0.67, diablo: 0.48, jefe: 0.56, escorpion: 0.38, yeti: 0.59, dragon: 0.5 };   // tiles from one step to the next (enemies3d.js)
  const c = canvas(12 * W, 8 * H + 3 * 1.5 * H), small = { w: W, h: H, ppu: 88, foot: 24 }, large = { w: W * 1.5, h: H * 1.5, ppu: 72, foot: 36 };
  for (let i = 0; i < 4; i++) {
    [0, 1, 3].forEach((face, v) => { for (let k = 0; k < 3; k++) c.g.drawImage(shot({ ...small, pal: i, face, steps: k ? 2.5 : 0, from: k - 1 }), (v * 3 + k) * W, i * H); });
    c.g.drawImage(shot({ ...small, pal: i, win: true, frames: 27 }), 9 * W, i * H);
  }
  const pair = (foe, cell, put) => [0, 1, 3].forEach((face, v) => { for (let k = 0; k < 2; k++) put(shot({ ...cell, foe, face, frames: 34 + k * 9, steps: 1 + k * (STRIDE[foe] || 0.4) }), v * 2 + k); });
  FOES.forEach((id, i) => pair(id, small, (s, n) => c.g.drawImage(s, ((i & 1) * 6 + n) * W, (4 + (i >> 1)) * H)));
  BOSSES.forEach((id, i) => pair(id, large, (s, n) => { const q = i * 6 + n; c.g.drawImage(s, (q % 8) * large.w, 8 * H + (q >> 3) * large.h); }));
  return file(c, 'webp', 0.8);
}));

if (only !== 'flat') {
  for (let i = 0; i < 4; i++) await save(`icons/bomber-${i}.webp`, await page.evaluate(i => file(shot({ pal: i, w: 192, h: 192, far: 4.0, up: 13, turn: 0.24, at: [0, 1.02, 0.02], frames: 50 }), 'webp', 0.88), i));
  await save('icons/hero.webp', await page.evaluate(() => file(shot({ pal: 0, w: 400, h: 560, far: 6.2, up: 10, win: true, frames: 27, at: [0.02, 0.86, 0] }), 'webp', 0.88)));
  // the icon: the hero in close-up over a burst of light; `fit` leaves the margin that round masks need
  for (const [name, px, fit] of [['icon-180', 180, 1], ['icon-192', 192, 1], ['icon-512', 512, 1], ['icon-512-maskable', 512, 0.82]]) await save(`icons/${name}.png`, await page.evaluate(([px, fit]) => {
    const N = 1024, c = canvas(N, N), g = c.g, bg = g.createRadialGradient(N / 2, N * 0.52, 0, N / 2, N * 0.52, N * 0.72);
    bg.addColorStop(0, '#ffe27a'); bg.addColorStop(0.22, '#c86bff'); bg.addColorStop(0.5, '#7a34dc'); bg.addColorStop(1, '#1a0a48'); g.fillStyle = bg; g.fillRect(0, 0, N, N);
    g.fillStyle = 'rgba(255,255,255,0.13)';
    for (let i = 0; i < 12; i++) { const a = (i + 0.25) * Math.PI / 6; g.beginPath(); g.moveTo(N / 2, N * 0.52); g.lineTo(N / 2 + Math.cos(a) * N, N * 0.52 + Math.sin(a) * N); g.lineTo(N / 2 + Math.cos(a + Math.PI / 12) * N, N * 0.52 + Math.sin(a + Math.PI / 12) * N); g.fill(); }
    g.shadowColor = 'rgba(24,4,60,0.75)'; g.shadowBlur = 46; g.shadowOffsetY = 20;
    g.drawImage(shot({ pal: 0, w: N, h: N, far: 3.35 / fit, up: 11, turn: 0.26, at: [0, fit < 1 ? 1.04 : 1.085, 0.02], frames: 50 }), 0, 0);
    let s = c; while (s.width > px * 2) { const h = canvas(s.width / 2, s.height / 2); h.g.drawImage(s, 0, 0, h.width, h.height); s = h; }
    const last = canvas(px, px); last.g.drawImage(s, 0, 0, px, px); return file(last, 'png');
  }, [px, fit]));
}
await browser.close();
