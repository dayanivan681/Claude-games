// ================= 3D bombs, explosions and power-ups (WebGL · Three.js) =================
// Presentation only: a light transparent layer between the 3D board and the game's 2D layer. It reads the
// game's bombs, blasts and items each frame and draws them as lit 3D models seen through the board's camera,
// so the static diorama (board3d.js) never has to re-render for them. Nothing here changes game state.
//
// World space matches board3d.js: one unit per tile; tile (x, y) is centred at (x + 0.5, 0, y + 0.5).
import * as THREE from '../vendor/three.module.min.js';
import { makeChars } from './chars3d.js';
import { load as loadBombers } from './bombers3d.js';
import { clouds } from './air3d.js';

const Fx3D = (() => {
  let renderer = null, scene, camera, hemi, sun, fill, key, canvas = null, onLost = null, world = null, light = null;
  let W = 1, H = 1, pr = 1, drawn = false, shakeCss = '', lastT = 0, warm = false;
  const bombs = new Map(), cards = new Map(), icons = {}, sparks = [], lights = [];
  let catcher = null, air = null;
  const V = new THREE.Vector3(), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), C = new THREE.Color();
  const UP = new THREE.Vector3(0, 1, 0), AX = new THREE.Vector3();
  const frac = v => v - Math.floor(v), h1 = (i, k) => frac(Math.sin(i * 127.1 + k * 311.7) * 43758.5453);   // the same "random" number for the same (i, k)
  let K = null, chars = null;   // shared geometries and materials; the 3D characters (chars3d.js)
  // The characters' models. The page opens with the bombers' (bombers3d.js); the enemies' (enemies3d.js) download once
  // the board is up, so they never delay the opening. Models that come later step in at a quiet moment, behind the title
  // or in a level's intro, because it takes compiling their shaders. What didn't arrive is asked for again when a game starts.
  let troupe = null, foes = null, fresh = false, foesWarm = false;   // the bombers'; the enemies'; has either just arrived?; are the enemies' shaders compiled?
  let coming = null, tries = 0, held = false;   // the download under way
  const fetchBombers = again => loadBombers(again).then(p => { troupe = p; fresh = true; }).catch(() => {});
  const fetchFoes = again => import('./enemies3d.js' + (again ? '?again=' + again : '')).then(m => m.load(again)).then(p => { foes = p; fresh = true; }).catch(() => {});
  const fetchCast = () => { coming = Promise.all([troupe || (tries && fetchBombers(tries)), foes || fetchFoes(tries)]).finally(() => { coming = null; }); tries++; };
  // On a first visit the player can be faster than the download: a promise to hold a game's start for (ms at most, and
  // only once), so it doesn't open with the stand-ins; null when there is nothing to wait for. level: with enemies in it.
  const awaitCast = (ms, level) => {
    if (!coming && !(troupe && foes)) fetchCast();
    return coming && !held && (level || !troupe) ? Promise.race([coming, new Promise(r => setTimeout(r, ms))]).then(() => { held = true; }) : null;
  };
  const castHere = () => coming || Promise.resolve();
  const ICON_R = 0.32;   // half-size of the board area an item icon canvas covers (the card face is ±0.3)

  // Soft round blob used for contact shadows and floor glows.
  function blobTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.5, 'rgba(255,255,255,0.55)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }
  // A small studio environment (warm sky, dark forest floor, two soft boxes) for glossy reflections.
  function studioEnv() {
    const env = new THREE.Scene(), geo = new THREE.SphereGeometry(10, 32, 16), col = [];
    const top = new THREE.Color('#ffe9c8'), mid = new THREE.Color('#6f7d5c'), bot = new THREE.Color('#141c0e');
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 10; C.copy(y > 0 ? mid : bot).lerp(y > 0 ? top : mid, y > 0 ? y : 1 + y); col.push(C.r, C.g, C.b); }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    env.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const box = (x, y, z, w, h, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k * 0.92, k * 0.8), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m); };
    box(-5, 7, -4, 5, 3, 7); box(6, 4, 5, 3, 2, 2.5);
    const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(env, 0.02);
    pm.dispose(); geo.dispose();
    return rt.texture;
  }
  // Rounded square (power-up card outline).
  function roundRect(s, r) {
    const h = s / 2, sh = new THREE.Shape();
    sh.moveTo(-h + r, -h); sh.lineTo(h - r, -h); sh.quadraticCurveTo(h, -h, h, -h + r); sh.lineTo(h, h - r); sh.quadraticCurveTo(h, h, h - r, h);
    sh.lineTo(-h + r, h); sh.quadraticCurveTo(-h, h, -h, h - r); sh.lineTo(-h, -h + r); sh.quadraticCurveTo(-h, -h, -h + r, -h);
    return sh;
  }

  const NOISE = `
    float h(vec3 p) { return fract(sin(dot(p, vec3(17.1, 113.7, 41.3))) * 43758.5453); }
    float n3(vec3 p) {
      vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z);
    }`;
  // Flames: additive shells shaded like real fire — a blackbody ramp (deep red → orange → yellow → pale core),
  // turbulent tongues licking upward, cooling to dull red as the blast dies. instanceColor: r = strength, g = age.
  // Alpha is left untouched (custom blending), so on the transparent canvas the fire adds light to the board.
  function flameMaterial(core) {
    return new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, core: { value: core } },
      vertexShader: `
        uniform float time; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec3 vC;
        ${NOISE}
        void main() {
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vec3 n = normalize(mat3(modelMatrix * instanceMatrix) * normal);
          float sc = length(instanceMatrix[1].xyz);
          float t = n3(wp.xyz * 2.6 + vec3(0.0, -time * 4.0, 0.0));
          wp.xyz += n * (t - 0.4) * 0.22 * sc;                       // boiling surface
          wp.y += max(0.0, n.y) * t * t * 0.55 * sc * (1.0 + instanceColor.g);   // tongues lick upward, taller as it burns out
          vP = wp.xyz; vC = instanceColor; vN = n;
          vV = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        uniform float time; uniform float core; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec3 vC;
        ${NOISE}
        vec3 blackbody(float t) {
          vec3 c = mix(vec3(0.22, 0.015, 0.0), vec3(0.78, 0.12, 0.01), smoothstep(0.0, 0.25, t));
          c = mix(c, vec3(1.0, 0.3, 0.03), smoothstep(0.2, 0.5, t));
          c = mix(c, vec3(1.0, 0.56, 0.12), smoothstep(0.5, 0.8, t));
          return mix(c, vec3(1.0, 0.84, 0.55), smoothstep(0.84, 1.0, t));
        }
        void main() {
          float fr = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
          vec3 q = vP * vec3(3.0, 1.6, 3.0) - vec3(0.0, time * 3.2, 0.0);
          float n = n3(q) * 0.55 + n3(q * 2.3 + 7.1) * 0.3 + n3(q * 5.1 - 3.3) * 0.15;
          float heat = pow(fr, 1.6) * (0.36 + core * 0.46) + (n - 0.5) * 1.15 + 0.06;
          heat *= 1.0 - vC.g * 0.55;                                  // cools as the blast fades
          heat = clamp(heat, 0.0, 1.0);
          float a = smoothstep(0.0, 0.35, fr) * smoothstep(0.18, 0.5, n + fr * 0.3);
          gl_FragColor = vec4(blackbody(heat) * a * vC.r * (0.66 - core * 0.24), 1.0);   // layers add up: keep each one dim so the sum stays orange, not clipped yellow
        }`,
      transparent: true, depthWrite: false, depthTest: true,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
  }
  // Soft billowing smoke and dust. instanceColor: r = brightness, g = opacity, b = warmth (lit from below by fire); tint: its hue.
  function smokeMaterial() {
    return new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 } },
      vertexShader: `
        attribute vec3 tint; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec3 vC; varying vec3 vT;
        void main() {
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vP = wp.xyz; vC = instanceColor; vT = tint; vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
          vV = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        uniform float time; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec3 vC; varying vec3 vT;
        ${NOISE}
        void main() {
          float fr = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
          float n = n3(vP * 4.0 + vec3(0.0, -time * 0.6, time * 0.3)) * 0.6 + n3(vP * 9.0) * 0.4;
          float lit = 0.62 + 0.38 * clamp(vN.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 col = vec3(vC.r * lit) * vec3(1.0, 0.96, 0.92) * vT + vec3(0.9, 0.35, 0.08) * vC.b * (1.0 - vN.y) * 0.5;
          float a = smoothstep(0.05, 0.75, fr) * (0.55 + 0.6 * n) * vC.g;
          gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
        }`,
      transparent: true, depthWrite: false,
    });
  }

  function makeKit() {
    const blob = blobTexture(), envMap = studioEnv();
    const k = { env: envMap };
    // bomb
    k.body = new THREE.SphereGeometry(0.33, 36, 24);
    k.bodyMat = () => new THREE.MeshPhysicalMaterial({ color: '#161a2c', roughness: 0.3, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.06, envMap, envMapIntensity: 1.5, sheen: 0.3, sheenColor: '#5363a8', emissive: '#ff2a10', emissiveIntensity: 0 });
    k.seam = new THREE.TorusGeometry(0.332, 0.012, 8, 48, Math.PI * 0.9);
    k.cap = new THREE.CylinderGeometry(0.105, 0.13, 0.12, 24);
    k.metal = new THREE.MeshStandardMaterial({ color: '#d8b06a', roughness: 0.28, metalness: 1, envMap, envMapIntensity: 1.3 });
    const fc = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.04, 0.17, -0.02), new THREE.Vector3(0.22, 0.15, -0.05));
    k.fuse = new THREE.TubeGeometry(fc, 14, 0.033, 7, false); k.fuseEnd = fc.getPoint(1);
    k.rope = new THREE.MeshStandardMaterial({ color: '#f0cf96', roughness: 0.85 });
    k.spark = new THREE.SphereGeometry(0.055, 10, 8);
    k.sparkMat = new THREE.MeshBasicMaterial({ color: '#fff6c8' });
    k.led = new THREE.SphereGeometry(0.035, 10, 8);
    // contact shadow and floor glow
    k.plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    k.shadowMat = new THREE.MeshBasicMaterial({ color: '#000', map: blob, transparent: true, opacity: 0.5, depthWrite: false });
    k.glowMat = new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    // power-up card: bevelled rounded square, the icon on its face
    k.card = new THREE.ExtrudeGeometry(roundRect(0.6, 0.13), { depth: 0.08, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.06, bevelSegments: 3, curveSegments: 8 });
    k.card.translate(0, 0, -0.04);
    // flames: spheres (core, puffs, tips) and open cylinders (arms), two shells each
    k.puffGeo = new THREE.IcosahedronGeometry(1, 3);
    k.armGeo = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true).rotateZ(Math.PI / 2);   // along x
    k.flameOut = flameMaterial(0); k.flameIn = flameMaterial(1);
    k.shade = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); k.shadeOne = k.shade.clone();   // the sun's shadow of instanced and of single meshes: one shader each, so drawing them never swaps shaders back and forth
    const inst = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.count = 0; m.visible = false; m.frustumCulled = false; m.customDepthMaterial = k.shade; m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m; };
    k.puffOut = inst(k.puffGeo, k.flameOut, 320); k.puffIn = inst(k.puffGeo, k.flameIn, 320);
    k.armOut = inst(k.armGeo, k.flameOut, 96); k.armIn = inst(k.armGeo, k.flameIn, 96);
    k.puffIn.renderOrder = k.armIn.renderOrder = 2;
    // crumbling blocks: the brick model while it heats, then textured fragments (three UV crops of the brick face)
    k.chunks = [0, 1, 2].map(v => {
      const g = new THREE.BoxGeometry(1, 0.8, 0.9), uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.12 + v * 0.27 + uv.getX(i) * 0.3, 0.2 + v * 0.2 + uv.getY(i) * 0.3);
      return g;
    });
    k.ember = new THREE.IcosahedronGeometry(1, 1);
    k.emberMat = new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    k.smokeMat = smokeMaterial();
    k.ashGeo = new THREE.BoxGeometry(1, 0.35, 1);
    k.ashMat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
    k.embers = inst(k.ember, k.emberMat, 600); k.embers.renderOrder = 3;
    k.smoke = inst(k.puffGeo.clone(), k.smokeMat, 160); k.smoke.geometry.setAttribute('tint', new THREE.InstancedBufferAttribute(new Float32Array(480).fill(1), 3)); k.smoke.renderOrder = 4;
    k.ash = inst(k.ashGeo, k.ashMat, 400);
    k.inst = inst;
    return k;
  }

  // The instances an instanced mesh has now go to the graphics chip: just those, and nothing at all while it has none.
  const part = (a, n) => { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; };
  function send(m, extra) {
    m.visible = m.count > 0; if (!m.visible) return;
    part(m.instanceMatrix, m.count); part(m.instanceColor, m.count); if (extra) part(extra, m.count);
  }

  // ---------- bombs ----------
  function makeBomb() {
    const g = new THREE.Group(), tilt = new THREE.Group(), roll = new THREE.Group(), mat = K.bodyMat();
    const body = new THREE.Mesh(K.body, mat); roll.add(body);
    const seam = new THREE.Mesh(K.seam, K.metal); seam.rotation.z = 0.5; roll.add(seam);   // a riveted seam shows the bomb rolling
    roll.position.y = 0.33; tilt.add(roll);
    const top = new THREE.Group(); top.position.y = 0.33 + 0.3; tilt.add(top);   // cap + fuse ride on top of the body (they don't roll)
    const cap = new THREE.Mesh(K.cap, K.metal); cap.position.y = 0.02; top.add(cap);
    const fuse = new THREE.Group(); fuse.position.y = 0.075; top.add(fuse);
    fuse.add(new THREE.Mesh(K.fuse, K.rope));
    const spark = new THREE.Mesh(K.spark, K.sparkMat); spark.position.copy(K.fuseEnd); fuse.add(spark);
    const led = new THREE.Mesh(K.led, new THREE.MeshBasicMaterial({ color: '#ff3b3b' })); led.position.set(0, 0.085, 0); top.add(led);
    const shadow = new THREE.Mesh(K.plane, K.shadowMat); shadow.position.y = 0.012; g.add(shadow);
    body.castShadow = seam.castShadow = cap.castShadow = true; body.customDepthMaterial = seam.customDepthMaterial = cap.customDepthMaterial = K.shadeOne;
    g.add(tilt); scene.add(g);
    return { g, tilt, roll, top, fuse, spark, led, shadow, mat, px: null, py: 0 };
  }
  function updateBombs(st) {
    const seen = new Set();
    for (const b of st.bombs) {
      let o = bombs.get(b); if (!o) { o = makeBomb(); bombs.set(b, o); }
      seen.add(b);
      const age = st.t - b.born, armed = st.armed(b), urg = armed ? 1 - b.timer / st.bombTime : 0.2;
      const pulse = 1 + Math.sin(st.t * (8 + urg * 20)) * (0.04 + urg * 0.05);
      const pop = age < 0.2 ? 1 + 0.3 * Math.sin(age / 0.2 * Math.PI) : 1;
      o.g.position.set(b.x + 0.5, 0, b.y + 0.5); o.tilt.position.y = b.z || 0;   // a thrown bomb arcs through the air
      o.tilt.scale.set(pulse * pop, pulse / pop, pulse * pop);
      // kicked bombs roll along the ground
      if (o.px !== null) {
        const dx = b.x - o.px, dz = b.y - o.py, d = Math.hypot(dx, dz);
        if (d > 1e-5) { AX.set(dz, 0, -dx).normalize(); Q.setFromAxisAngle(AX, d / 0.33); o.roll.quaternion.premultiply(Q); }
      }
      o.px = b.x; o.py = b.y;
      const hot = urg > 0.62 ? (urg - 0.62) * 1.3 * (0.55 + 0.45 * Math.sin(st.t * 32)) : 0;
      o.mat.emissiveIntensity = hot * 2.2;
      const fl = armed ? Math.max(0.25, b.timer / st.bombTime) : 1;
      o.fuse.scale.set(fl, 0.4 + 0.6 * fl, fl);
      o.spark.visible = armed; o.led.visible = !armed;
      if (!armed) o.led.material.color.set(Math.sin(st.t * 10) > 0 ? '#ff3b3b' : '#4a0d0d');
      o.shadow.scale.setScalar(0.78 * pulse);
      if (armed) {
        o.spark.scale.setScalar(0.8 + Math.random() * 0.7);
        o.spark.getWorldPosition(V); sparks.push([V.x, V.y, V.z, 1]);
      } else if (Math.sin(st.t * 10) > 0) { o.led.getWorldPosition(V); sparks.push([V.x, V.y, V.z, 2]); }
    }
    for (const [b, o] of bombs) if (!seen.has(b)) { scene.remove(o.g); o.mat.dispose(); o.led.material.dispose(); bombs.delete(b); }
  }

  // ---------- power-ups ----------
  function iconMat(type, st) {
    if (icons[type]) return icons[type];
    const tex = new THREE.CanvasTexture(st.icon(type, 256));
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    tex.repeat.set(1 / (2 * ICON_R), 1 / (2 * ICON_R)); tex.offset.set(0.5, 0.5);   // the face's UVs are its outline coordinates
    const d = st.itemDefs[type];
    return (icons[type] = [
      new THREE.MeshLambertMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 0.38 }),   // matte face: a flat glossy face would flash white as it sways
      new THREE.MeshPhysicalMaterial({ color: d.color, roughness: 0.28, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.1, envMap: K.env, envMapIntensity: 0.9 }),
      new THREE.Color(d.color),
    ]);
  }
  function makeCard(type, st) {
    const m = iconMat(type, st), g = new THREE.Group();
    const card = new THREE.Mesh(K.card, [m[0], m[1]]); card.castShadow = true; card.customDepthMaterial = K.shadeOne; g.add(card);
    const shadow = new THREE.Mesh(K.plane, K.shadowMat), halo = new THREE.Mesh(K.plane, K.glowMat.clone());
    halo.material.color.copy(m[2]); shadow.position.y = 0.011; halo.position.y = 0.013;
    scene.add(g, shadow, halo);
    return { g, card, shadow, halo, type };
  }
  function updateCards(st, tilt) {
    const seen = new Set(), { items, grid, EMPTY, cols } = st;
    for (let j = 0; j < items.length; j++) {
      const it = items[j]; if (!it || grid[j] !== EMPTY) continue;
      let o = cards.get(j);
      if (o && o.type !== it) { dropCard(j, o); o = null; }
      if (!o) { o = makeCard(it, st); cards.set(j, o); }
      seen.add(j);
      const x = j % cols, y = (j / cols) | 0, ph = st.t * 4 + x + y, bob = Math.sin(ph) * 0.05;
      o.g.position.set(x + 0.5, 0.42 + bob, y + 0.5 + 0.06);
      o.g.rotation.set(-tilt, Math.sin(st.t * 1.6 + x * 0.7 + y) * 0.42, 0, 'YXZ');
      o.shadow.position.set(x + 0.5, 0.011, y + 0.5); o.shadow.scale.setScalar(0.72 - bob * 1.2);
      o.halo.position.set(x + 0.5, 0.013, y + 0.5); o.halo.scale.setScalar(1.15); o.halo.material.opacity = 0.35 + 0.2 * Math.sin(st.t * 5 + x);
    }
    for (const [j, o] of cards) if (!seen.has(j)) {
      // picked up (a bomber on its tile): a fountain of glints in the card's colour
      const x = j % cols, y = (j / cols) | 0;
      if (st.players.some(p => p.alive && Math.abs(p.x - x) < 0.75 && Math.abs(p.y - y) < 0.75)) { glints(x + 0.5, y + 0.5, '#' + o.halo.material.color.getHexString(), 16); glints(x + 0.5, y + 0.5, '#ffffff', 6); }
      dropCard(j, o);
    }
  }
  // A knocked-out bomber bursts into glints of its helmet colour.
  const wasAlive = new WeakMap();
  function updateBursts(st) {
    for (const p of st.players) {
      if (wasAlive.get(p) && !p.alive) { const pal = p.pal || {}; glints(p.x + 0.5, p.y + 0.5, pal.helm || '#ffb21f', 22, 1.2); glints(p.x + 0.5, p.y + 0.5, pal.eye || '#ffffff', 12, 1.4); }
      wasAlive.set(p, p.alive);
    }
  }
  // ---------- the exit portal: a disc on the floor with spinning arms, so characters walk over it ----------
  let portal = null; const portalTexs = {};
  const portalTex = (st, accent, open, sw) => { const key = accent + open + sw; return portalTexs[key] || (portalTexs[key] = (() => { const t = new THREE.CanvasTexture(st.portalTex(open, sw, accent, 256)); t.colorSpace = THREE.SRGBColorSpace; return t; })()); };
  function makePortal() {
    if (!portal) {
      const flat = new THREE.CircleGeometry(0.5, 40).rotateX(-Math.PI / 2), mat = () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false });
      const g = new THREE.Group(), disc = new THREE.Mesh(flat, mat()), swirl = new THREE.Mesh(flat, mat());
      disc.position.y = 0.012; swirl.position.y = 0.016; disc.renderOrder = swirl.renderOrder = -1; g.add(disc, swirl); scene.add(g);
      portal = { g, disc, swirl, key: '' };
    }
    return portal;
  }
  function facePortal(st, accent, open) {
    const key = accent + open; if (key === portal.key) return;
    for (const [m, sw] of [[portal.disc.material, false], [portal.swirl.material, true]]) { if (!m.map) m.needsUpdate = true; m.map = portalTex(st, accent, open, sw); }
    portal.key = key;
  }
  function updatePortal(st) {
    const e = st.exit;
    if (!e) { if (portal) portal.g.visible = false; return; }
    makePortal(); facePortal(st, e.accent, e.open);
    portal.g.visible = true; portal.g.position.set(e.x + 0.5, 0, e.y + 0.5);
    portal.swirl.rotation.y = -st.t * (e.open ? 5 : 1.2);
    const pulse = e.open ? 1 + 0.04 * Math.sin(st.t * 6) : 1; portal.g.scale.set(pulse, 1, pulse);
  }
  function dropCard(j, o) { scene.remove(o.g, o.shadow, o.halo); o.halo.material.dispose(); cards.delete(j); }

  // ---------- floor decals ----------
  // Flat quads a hair above the floor, drawn under the characters: the world's floor mechanics (ice, quicksand,
  // lava vents), tiles a boss or a vent is about to hit, the yeti's frost, scorch marks that fade after a blast and
  // the shockwave ring each blast sends across the floor. One instanced mesh per look, per-instance tint and fade.
  const DEC = {}, rings = [];
  const DECAL_VS = 'attribute float fade; varying vec2 vUv; varying vec3 vCol; varying float vFade; void main() { vUv = uv; vCol = instanceColor; vFade = fade; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }';
  const DECAL_FS = 'uniform sampler2D map; varying vec2 vUv; varying vec3 vCol; varying float vFade; void main() { vec4 t = texture2D(map, vUv); gl_FragColor = vec4(t.rgb * vCol, t.a * vFade); }';
  function decalTex(draw, n = 128) {
    const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d');
    g.translate(n / 2, n / 2); g.scale(n / 2, n / 2); draw(g); return new THREE.CanvasTexture(c);
  }
  const radial = (g, stops, r = 1) => { const gr = g.createRadialGradient(0, 0, 0, 0, 0, r); for (const [k, c] of stops) gr.addColorStop(k, c); g.fillStyle = gr; g.fillRect(-1, -1, 2, 2); };
  const DRAW = {
    scorch: g => { radial(g, [[0, 'rgba(18,10,6,0.85)'], [0.45, 'rgba(26,16,10,0.6)'], [0.8, 'rgba(30,20,14,0.18)'], [1, 'rgba(30,20,14,0)']]);
      for (let i = 0; i < 7; i++) { const a = i * 2.39, d = 0.35 + (i % 3) * 0.14; g.fillStyle = 'rgba(12,8,6,0.35)'; g.beginPath(); g.arc(Math.cos(a) * d, Math.sin(a) * d, 0.16 + (i % 2) * 0.08, 0, 7); g.fill(); } },
    ice: g => {   // a frozen puddle: dark sea-blue glass with a rim of frost, a star where it once cracked and the gleam of the sky
      const rim = k => { g.beginPath(); for (let i = 0; i <= 72; i++) { const a = i / 72 * 6.2832, r = k * (0.905 + 0.045 * Math.sin(3 * a + 1) + 0.03 * Math.sin(5 * a + 2.2) + 0.02 * Math.sin(8 * a)), q = Math.pow(Math.abs(Math.cos(a)), 4) + Math.pow(Math.abs(Math.sin(a)), 4), R = r / Math.pow(q, 0.17); g.lineTo(Math.cos(a) * R, Math.sin(a) * R); } g.closePath(); };
      rim(1.02); g.fillStyle = 'rgba(240,250,255,0.95)'; g.fill(); g.save(); rim(0.93); g.clip();
      const gr = g.createLinearGradient(-0.7, -1, 0.7, 1); gr.addColorStop(0, '#2a9ab4'); gr.addColorStop(0.5, '#0f6690'); gr.addColorStop(1, '#083f6c'); g.fillStyle = gr; g.fillRect(-1, -1, 2, 2);
      for (let i = 0; i < 8; i++) { const x = h1(i, 1) * 2 - 1, y = h1(i, 2) * 2 - 1, r = 0.2 + h1(i, 3) * 0.4, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, i & 1 ? 'rgba(4,32,66,0.4)' : 'rgba(92,206,224,0.32)'); q.addColorStop(1, 'rgba(16,100,140,0)'); g.fillStyle = q; g.fillRect(-1, -1, 2, 2); }
      const line = (w, c, ...p) => { g.strokeStyle = c; g.lineWidth = w; g.lineJoin = 'round'; g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); }, cx = 0.16, cy = 0.2;
      for (const [w, c] of [[0.09, 'rgba(150,226,244,0.22)'], [0.026, 'rgba(240,252,255,0.9)']]) for (let i = 0; i < 6; i++) { const a = i * 1.05 + h1(i, 7) * 0.5, b = a + (h1(i, 8) - 0.5) * 0.5, d = 0.34 + h1(i, 9) * 0.22; line(w, c, [cx, cy], [cx + Math.cos(a) * d, cy + Math.sin(a) * d], [cx + Math.cos(b) * 1.4, cy + Math.sin(b) * 1.4]); if (i & 1) line(w * 0.8, c, [cx + Math.cos(a) * d, cy + Math.sin(a) * d], [cx + Math.cos(a + 0.5) * (d + 0.3), cy + Math.sin(a + 0.5) * (d + 0.3)]); }
      g.lineCap = 'round'; line(0.12, 'rgba(255,255,255,0.7)', [-0.62, -0.12], [-0.1, -0.64]); line(0.06, 'rgba(255,255,255,0.55)', [-0.44, -0.02], [-0.12, -0.34]); g.restore(); },
    frost: g => {   // what a yeti's stomp leaves (slow going, not slippery): hoarfrost, a pale bloom of feathery crystals
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1); [[0, 'rgba(188,226,255,0.62)'], [0.55, 'rgba(206,236,255,0.6)'], [0.82, 'rgba(236,249,255,0.5)'], [1, 'rgba(255,255,255,0)']].forEach(([o, c]) => gr.addColorStop(o, c)); g.fillStyle = gr; g.fillRect(-1, -1, 2, 2);
      g.lineCap = 'round'; g.strokeStyle = 'rgba(255,255,255,0.95)';
      for (let i = 0; i < 9; i++) {
        const a = i * 0.698 + h1(i, 1) * 0.3, L = 0.66 + h1(i, 2) * 0.28, cx = Math.cos(a), cy = Math.sin(a); g.lineWidth = 0.034; g.beginPath(); g.moveTo(cx * 0.05, cy * 0.05); g.lineTo(cx * L, cy * L); g.stroke();
        g.lineWidth = 0.022; for (let k = 2; k < 7; k++) for (const s of [-1, 1]) { const d = L * k / 7, b = 0.05 + (L - d) * 0.42, c = a + s * 0.95; g.beginPath(); g.moveTo(cx * d, cy * d); g.lineTo(cx * d + Math.cos(c) * b, cy * d + Math.sin(c) * b); g.stroke(); }
      } },
    sand: g => {   // quicksand: a funnel with its left side in shade, as the sun falls on the board
      radial(g, [[0, 'rgba(34,19,8,1)'], [0.14, 'rgba(58,34,15,1)'], [0.45, 'rgba(142,94,48,0.96)'], [0.8, 'rgba(190,138,78,0.66)'], [1, 'rgba(200,150,90,0)']]);
      const lit = g.createLinearGradient(-0.8, 0.15, 0.8, -0.15); lit.addColorStop(0, 'rgba(48,26,10,0.62)'); lit.addColorStop(0.48, 'rgba(70,40,16,0.05)'); lit.addColorStop(1, 'rgba(255,224,164,0.6)');
      g.globalCompositeOperation = 'source-atop'; g.fillStyle = lit; g.fillRect(-1, -1, 2, 2); g.globalCompositeOperation = 'source-over'; },
    whirl: g => {   // spiral ridges: turning them makes the sand run down the throat
      g.lineCap = 'round';
      for (const [off, w, col] of [[0.16, 0.1, '64,36,14'], [0, 0.075, '250,214,150']]) for (let a = 0; a < 3; a++) for (let i = 0; i < 40; i++) {
        const at = q => { const r = 0.13 + 0.8 * q, t = a * 2.094 + off + 2.6 * Math.log(r); return [Math.cos(t) * r, Math.sin(t) * r]; }, q = i / 40, [x0, y0] = at(q), [x1, y1] = at(q + 0.027);
        g.strokeStyle = `rgba(${col},${(0.75 * Math.sin(Math.PI * Math.min(1, q * 1.1 + 0.04))).toFixed(3)})`; g.lineWidth = w * (0.45 + q); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      } },
    wisp: g => {   // sand in the wind: soft streaks, thickest in the middle
      for (let i = 0; i < 30; i++) {
        g.save(); g.translate(h1(i, 4) * 1.1 - 0.55, (h1(i, 1) + h1(i, 2) + h1(i, 3)) * 0.58 - 0.87); g.scale(0.25 + h1(i, 5) * 0.4, 0.035 + 0.07 * h1(i, 7));
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1); gr.addColorStop(0, `rgba(255,238,204,${(0.25 + 0.4 * h1(i, 6)).toFixed(2)})`); gr.addColorStop(1, 'rgba(255,238,204,0)'); g.fillStyle = gr; g.fillRect(-1, -1, 2, 2); g.restore();
      } },
    shade: g => radial(g, [[0, 'rgba(70,36,12,0.6)'], [0.5, 'rgba(70,36,12,0.34)'], [1, 'rgba(70,36,12,0)']]),
    crater: g => {   // a lava vent: six blocks of basalt round a pool of melt with plates of crust adrift
      const at = (a, r) => [Math.cos(a) * r, Math.sin(a) * r], poly = p => { g.beginPath(); p.forEach(q => g.lineTo(...q)); g.closePath(); }, hex = r => poly([0, 1, 2, 3, 4, 5].map(i => at((i + 0.5) * Math.PI / 3, r)));
      radial(g, [[0, 'rgba(16,8,10,0.95)'], [0.8, 'rgba(16,8,10,0.8)'], [1, 'rgba(16,8,10,0)']]); g.save(); hex(0.70); g.clip();
      const m = g.createRadialGradient(0, 0, 0, 0, 0, 0.72); [[0, '#ffd45a'], [0.45, '#ff8a1e'], [0.8, '#d83a08'], [1, '#6a1406']].forEach(([o, c]) => m.addColorStop(o, c)); g.fillStyle = m; g.fillRect(-1, -1, 2, 2);
      for (let i = 0; i < 19; i++) { const d = 0.19 * Math.sqrt(i + 0.6), a = i * 2.4, [x, y] = at(a, d), R = 0.115 + 0.03 * h1(i, 3); if (i < 3) continue; poly([0, 1, 2, 3, 4, 5].map(j => { const b = j * 1.047 + i, e = R * (0.78 + 0.4 * h1(i * 7 + j, 5)); return [x + Math.cos(b) * e, y + Math.sin(b) * e]; })); g.fillStyle = `rgba(${40 + 50 * h1(i, 4) | 0},${14 + 12 * h1(i, 4) | 0},12,${(0.55 + 0.4 * d).toFixed(2)})`; g.fill(); }
      hex(0.70); g.lineWidth = 0.2; g.strokeStyle = 'rgba(20,6,6,0.55)'; g.stroke(); g.restore();
      for (let i = 0; i < 6; i++) {   // the sun falls from the left; the melt lights them from within
        const a = i * Math.PI / 3, w = 0.485, lit = 0.5 - 0.5 * Math.cos(a) * 0.82 + 0.28 * Math.sin(a), k = 0.72 + 0.7 * Math.max(0, lit), tone = q => `rgb(${86 * k * q | 0},${74 * k * q | 0},${84 * k * q | 0})`;
        poly([at(a - w, 1.0), at(a + w, 1.0), at(a + w * 0.94, 0.68), at(a - w * 0.94, 0.68)]); g.fillStyle = tone(0.55); g.fill(); poly([at(a - w * 0.93, 0.945), at(a + w * 0.93, 0.945), at(a + w * 0.86, 0.755), at(a - w * 0.86, 0.755)]); g.fillStyle = tone(1.1); g.fill();
        g.beginPath(); g.moveTo(...at(a - w * 0.92, 0.70)); g.lineTo(...at(a + w * 0.92, 0.70)); g.lineWidth = 0.045; g.strokeStyle = 'rgba(255,132,40,0.9)'; g.stroke();
      } },
    glow: g => radial(g, [[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,0.55)'], [1, 'rgba(255,255,255,0)']]),
    warn: g => { g.beginPath(); g.roundRect(-0.9, -0.9, 1.8, 1.8, 0.28); g.fillStyle = 'rgba(255,255,255,0.45)'; g.fill(); g.lineWidth = 0.12; g.strokeStyle = 'rgba(255,255,255,1)'; g.stroke(); },
    ring: g => radial(g, [[0, 'rgba(255,255,255,0)'], [0.62, 'rgba(255,255,255,0)'], [0.84, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']]),
  };
  function decalKit() {
    const base = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mk = (name, cap, additive, order, px) => {
      const geo = base.clone(); geo.setAttribute('fade', new THREE.InstancedBufferAttribute(new Float32Array(cap), 1));
      const mat = new THREE.ShaderMaterial({ uniforms: { map: { value: decalTex(DRAW[name], px) } }, vertexShader: DECAL_VS, fragmentShader: DECAL_FS, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
      const m = new THREE.InstancedMesh(geo, mat, cap); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      m.count = 0; m.frustumCulled = false; m.renderOrder = order; scene.add(m); DEC[name] = m;
    };
    mk('scorch', 200, false, -5); mk('ice', 120, false, -4, 256); mk('frost', 60, false, -4, 256); mk('sand', 60, false, -4, 256); mk('whirl', 60, false, -4, 256); mk('crater', 8, false, -4, 256); mk('shade', 2, false, -3); mk('wisp', 12, false, -3, 256);
    mk('glow', 60, true, -3); mk('warn', 80, true, -3); mk('ring', 24, true, -3);
  }
  const hexRGB = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  function putDecal(m, x, z, size, rot, r, g, b, fade, y) {
    if (m.count >= m.instanceMatrix.count) return;
    Q.setFromAxisAngle(UP, rot); M4.compose(V.set(x, y, z), Q, S.set(size, 1, size));
    m.setMatrixAt(m.count, M4); m.instanceColor.setXYZ(m.count, r, g, b); m.geometry.attributes.fade.setX(m.count, fade); m.count++;
  }
  function updateDecals(st, dt, view) {
    if (!DEC.ice) decalKit();
    for (const k in DEC) DEC[k].count = 0;
    const cols = st.cols, E = st.EMPTY, t = st.t, X = j => j % cols + 0.5, Z = j => ((j / cols) | 0) + 0.5;
    if (st.scorch) for (let j = 0; j < st.scorch.length; j++) { const v = st.scorch[j]; if (v > 0 && st.grid[j] === E) putDecal(DEC.scorch, X(j), Z(j), 1.08, j * 2.4, 1, 1, 1, Math.min(1, v * 1.6) * 0.9, 0.011); }
    if (st.tile) for (let j = 0; j < st.tile.length; j++) {
      const k = st.tile[j]; if (!k || st.grid[j] !== E) continue;
      if (k === 1) putDecal(DEC.ice, X(j), Z(j), 0.97, h1(j, 3) < 0.5 ? 0 : Math.PI, 1, 1, 1, 1, 0.013);
      else if (k === 2) { putDecal(DEC.sand, X(j), Z(j), 1.04, 0, 1, 1, 1, 1, 0.013); putDecal(DEC.whirl, X(j), Z(j), 0.98, j - t * (0.9 + (j % 3) * 0.25), 1, 1, 1, 1, 0.015); }
      else if (k === 3) {
        const v = st.vents && st.vents.find(v => v.j === j), hot = v && v.t < 1.2 ? 1 - v.t / 1.2 : 0, pulse = 0.5 + 0.2 * Math.sin(t * 3 + j) + hot * 1.2;
        putDecal(DEC.crater, X(j), Z(j), 0.97, 0, 1, 1, 1, 1, 0.013);
        putDecal(DEC.glow, X(j), Z(j), 0.8 + hot * 1.1, 0, pulse, 0.42 * pulse, 0.08 * pulse, 1, 0.02);
      }
    }
    if (st.ice) for (let j = 0; j < st.ice.length; j++) { const v = st.ice[j]; if (v > 0 && st.grid[j] === E) putDecal(DEC.frost, X(j), Z(j), 1.12, j * 2.4, 1, 1, 1, Math.min(1, v), 0.016); }
    if (st.warns) for (const w of st.warns) { const [r, g, b] = hexRGB(w.col), p = 0.55 + 0.45 * Math.sin(t * 22); putDecal(DEC.warn, X(w.j), Z(w.j), 0.92, 0, r * p, g * p, b * p, 1, 0.021); }
    if (st.marks) for (const m of st.marks) { const [r, g, b] = hexRGB(m.col), p = 0.6 + 0.25 * Math.sin(t * 5); putDecal(DEC.warn, X(m.j), Z(m.j), 0.92, 0, r * p, g * p, b * p, 1, 0.021); }   // the tutorial's lit tiles
    for (let i = rings.length - 1; i >= 0; i--) {
      const rg = rings[i]; rg.t += dt; const k = rg.t / rg.max;
      if (k >= 1) { rings.splice(i, 1); continue; }
      const f = (1 - k) * (1 - k) * 1.5; putDecal(DEC.ring, rg.x, rg.z, 0.6 + rg.r * 2 * Math.sqrt(k), 0, f, 0.75 * f, 0.42 * f, 1, 0.024);
    }
    updateWind(st, view);
    for (const k in DEC) send(DEC[k], DEC[k].geometry.attributes.fade);
  }
  // A burst of coloured glints (a power-up picked up, a bomber knocked out).
  function glints(x, z, col, n, up = 1) {
    const [r, g, b] = hexRGB(col);
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, sp = 0.6 + Math.random() * 1.8; parts.push({ kind: 'glint', x, y: 0.35 + Math.random() * 0.3, z, vx: Math.cos(a) * sp, vy: (1.5 + Math.random() * 2.5) * up, vz: Math.sin(a) * sp, life: 0.6 + Math.random() * 0.5, max: 1.1, s: 0.06 + Math.random() * 0.05, ph: Math.random() * 6, col: [r, g, b] }); }
  }

  // ---------- explosions ----------
  const DIRS = [[0, 1], [-1, 0], [1, 0], [0, -1]];
  function updateFlames(st, view) {
    const P = [K.puffOut, K.puffIn], A = [K.armOut, K.armIn], RAD = [0.44, 0.25], HY = 0.36;
    for (const m of P) m.count = 0; for (const m of A) m.count = 0;
    let li = 0;
    for (const ex of st.explosions) {
      const k = ex.t / ex.dur, w = Math.max(0, k < 0.1 ? 1 - Math.pow(1 - k / 0.1, 3) : k > 0.5 ? 1 - (k - 0.5) / 0.5 : 1);
      if (w <= 0) continue;
      const cx = ex.x + 0.5, cz = ex.y + 0.5, a = ex.arms, rise = k * 0.22;
      blastFx(ex, cx, cz, k);
      if (li < lights.length) { const L = lights[li++]; L.position.set(cx, 0.9, cz); L.intensity = 3.4 * w * (0.85 + 0.3 * Math.random()); L.distance = 3 + ex.power * 0.6; }
      for (let s = 0; s < 2; s++) {
        const R = RAD[s] * w, pm = P[s], am = A[s], fade = 0.35 + 0.65 * w;
        const puff = (x, y, z, r) => { if (pm.count >= pm.instanceMatrix.count) return; M4.compose(V.set(x, y + rise, z), Q.identity(), S.set(r, r * 0.9, r)); pm.setMatrixAt(pm.count, M4); pm.setColorAt(pm.count, C.setRGB(fade, k, 0)); pm.count++; };
        puff(cx, HY + 0.05, cz, R * (1.3 + 0.08 * Math.sin(st.t * 40)));
        for (let d = 0; d < 4; d++) {
          const L = a[d]; if (L <= 0) continue;
          const dx = DIRS[d][0], dz = DIRS[d][1];
          if (am.count < am.instanceMatrix.count) {
            Q.setFromUnitVectors(V.set(1, 0, 0), S.set(dx, 0, dz));
            M4.compose(V.set(cx + dx * L / 2, HY, cz + dz * L / 2), Q, S.set(L, R * 0.92, R * 0.92));
            am.setMatrixAt(am.count, M4); am.setColorAt(am.count, C.setRGB(fade, k, 0)); am.count++;
          }
          for (let i = 1; i <= Math.ceil(L); i++) {
            const f = Math.min(i, L), r = R * (1.02 + 0.13 * Math.sin(st.t * 30 + i * 2.1 + d + s));
            puff(cx + dx * f, HY, cz + dz * f, r);
          }
        }
      }
    }
    // fires that burn all the time: a few tongues over the embers, and now and then a spark. `small`: a brazier's, one tall lick
    for (const [x, y, z, r, small] of view.fires || []) {
      const ph = small ? x * 3.1 + z : 0, tall = small ? 2.5 : 1.5;
      for (let s = 0; s < 2; s++) for (let i = 0; i < (small ? 3 - s : 4); i++) {
        const pm = P[s], a = i * 2.1 + st.t * 0.7 + ph, w = i ? 0.55 + 0.2 * Math.sin(st.t * (7 + i) + i * 2 + ph) : 1; if (pm.count >= pm.instanceMatrix.count) continue;
        const q = r * w * (s ? 0.62 : 1); M4.compose(V.set(x + (i ? Math.cos(a) * r * 0.55 : 0), y + q * tall * 0.47, z + (i ? Math.sin(a) * r * 0.55 : 0)), Q.identity(), S.set(q, q * tall, q)); pm.setMatrixAt(pm.count, M4); pm.setColorAt(pm.count++, C.setRGB(small ? 0.62 : 0.72, small ? 0.55 : 0.3, 0));
      }
      if (Math.random() < st.dt * (small ? 1.2 : 5)) ember(x + R3() * 0.1, y + 0.2, z + R3() * 0.1, R3() * 0.35, 1.1 + Math.random() * 1.1, R3() * 0.35, 0.8 + Math.random() * 0.8);
    }
    for (const [x, y, z] of view.smokes || []) if (Math.random() < st.dt * 2.2) smoke(x, y, z, 0.13, 0.92, 0.55, 0.06, 2.6 + Math.random());   // a chimney drawing
    li = updateBurns(st, li);
    for (let i = li; i < lights.length; i++) lights[i].intensity = 0;
    for (const m of P) send(m); for (const m of A) send(m);
    K.flameOut.uniforms.time.value = K.flameIn.uniforms.time.value = K.smokeMat.uniforms.time.value = st.t;
  }
  // One-off effects for a blast: a burst of embers as it goes off, a dark smoke plume as it dies.
  const blasts = new WeakMap();
  function blastFx(ex, cx, cz, k) {
    let o = blasts.get(ex); if (!o) { o = { boom: false, smoke: false }; blasts.set(ex, o); }
    if (!o.boom) {
      o.boom = true; rings.push({ x: cx, z: cz, t: 0, max: 0.5, r: 1.5 + Math.min(6, ex.power || 1) * 0.35 });
      for (let i = 0; i < 18; i++) { const a = Math.random() * 6.283, sp = 1.5 + Math.random() * 3.5; ember(cx, 0.4, cz, Math.cos(a) * sp, 1 + Math.random() * 3, Math.sin(a) * sp, 0.5 + Math.random() * 0.6); }
    }
    if (!o.smoke && k > 0.45) {
      o.smoke = true;
      const tiles = [[cx, cz]];
      for (let d = 0; d < 4; d++) for (let i = 1; i <= Math.ceil(ex.arms[d]); i++) { const f = Math.min(i, ex.arms[d]); tiles.push([cx + DIRS[d][0] * f, cz + DIRS[d][1] * f]); }
      for (const [x, z] of tiles) if (Math.random() < 0.7) smoke(x, 0.45, z, 0.22, 0.16, 0.75, 0.3, 1.2 + Math.random() * 0.6);
    }
  }

  // ---------- particles: block fragments, embers, smoke, ash ----------
  const parts = [];   // { kind, x, y, z, vx, vy, vz, life, max, s, q, ax, w, v, ... }
  const R3 = () => Math.random() * 2 - 1, WHITE = [1, 1, 1];
  function ember(x, y, z, vx, vy, vz, life) { parts.push({ kind: 'ember', x, y, z, vx, vy, vz, life, max: life, s: 0.02 + Math.random() * 0.025, ph: Math.random() * 6 }); }
  function smoke(x, y, z, s0, shade, alpha, warm, life, delay = 0, tint = WHITE) { parts.push({ kind: 'smoke', x: x + R3() * 0.15, y, z: z + R3() * 0.15, vx: R3() * 0.15, vy: 0.45 + Math.random() * 0.4, vz: R3() * 0.15, life, max: life, s: s0, shade, alpha, warm, delay, tint }); }
  function solid(kind, x, y, z, vx, vy, vz, s, life, v = 0, r = kind === 'ash' ? 0.18 : 0.4) {   // r: how high it rests, per unit of size
    const ax = new THREE.Vector3(R3(), R3(), R3()).normalize();
    parts.push({ kind, x, y, z, vx, vy, vz, s, r, life, max: life, v, q: new THREE.Quaternion().setFromAxisAngle(ax, Math.random() * 6), ax, w: 6 + Math.random() * 12, sx: 0.8 + Math.random() * 0.4, sz: 0.8 + Math.random() * 0.4 });
  }
  // A block shatters: textured fragments burst out and tumble, glowing at first and cooling to dusty brick, then
  // settle and sink away; dust and a few embers rise.
  function shatter(x, z, h, pieces, mix) {
    if (pieces) splinter(x, z, h, pieces, mix);
    else for (let i = 0; i < 14; i++) {
      const ox = R3() * 0.32, oz = R3() * 0.32, sp = 1.4 + Math.random() * 2.2, l = Math.hypot(ox, oz) || 1;
      solid('chunk', x + ox, 0.1 + Math.random() * h * 0.8, z + oz, ox / l * sp, 2.2 + Math.random() * 3.4, oz / l * sp, 0.13 + Math.random() * 0.13, 1.0 + Math.random() * 0.6, i % 3);
    }
    for (let i = 0; i < 9; i++) ember(x + R3() * 0.3, 0.3, z + R3() * 0.3, R3() * 0.6, 0.8 + Math.random() * 1.4, R3() * 0.6, 0.6 + Math.random() * 0.7);
    const [shade, warm] = (mix && mix.dust) || [0.55, 0.35]; for (let i = 0; i < 4; i++) smoke(x, 0.3, z, 0.2, shade, 0.8, warm, 1.1 + Math.random() * 0.6, 0.04 + i * 0.07);
  }
  // A sculpted block bursts: its big pieces are thrown clear and roll, splinters scatter around them. What else flies
  // depends on the block (view.brick.debris): leaves from a stack of firewood, shards from jars, powder from spices, or
  // whatever a block of ice held (prize: which piece) leaping out whole.
  const FIREWOOD = { logs: 6, chips: 16, leaves: 5 };
  function splinter(x, z, h, pieces, { logs, chips, leaves = 0, shards = 0, powder = [], prize } = FIREWOOD) {
    const a0 = Math.random() * 6.28, [log, chip, third] = pieces;
    if (prize) solid('chunk', x, h, z, R3() * 0.7, 5.2 + Math.random(), 0.3 + R3() * 0.6, 1.1, 1.7, prize, pieces[prize].r);
    for (let i = 0; i < logs; i++) {
      const a = a0 + i * 6.3 / logs + R3() * 0.3, sp = 1.1 + Math.random() * 1.5;
      solid('chunk', x + Math.cos(a) * 0.2, 0.18 + (i % 3) * 0.16, z + Math.sin(a) * 0.2, Math.cos(a) * sp, 2.4 + Math.random() * 2.2, Math.sin(a) * sp, 0.5 + Math.random() * 0.16, 0.85 + Math.random() * 0.45, 0, log.r);
    }
    const burst = (n, v, r, s0, s1) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, sp = 1.6 + Math.random() * 3; solid('chunk', x + Math.cos(a) * 0.2, 0.1 + Math.random() * h, z + Math.sin(a) * 0.2, Math.cos(a) * sp, 2 + Math.random() * 4, Math.sin(a) * sp, s0 + Math.random() * s1, 0.7 + Math.random() * 0.6, v, r); } };
    burst(chips, 1, chip.r, 0.45, 0.75); burst(shards, 2, third.r, 0.7, 0.7);
    for (let i = 0; i < leaves; i++) solid('ash', x + R3() * 0.3, h, z + R3() * 0.3, R3() * 1.4, 1.6 + Math.random() * 1.6, R3() * 1.4, 0.8 + Math.random() * 0.4, 1.3 + Math.random() * 0.9, 2, third.r);
    powder.forEach((hex, i) => {   // each heap goes up in a cloud of its own colour
      const px = x + (i & 1 ? 0.2 : -0.2), pz = z + (i & 2 ? 0.2 : -0.2), tint = hexRGB(hex), a = Math.atan2(pz - z, px - x);
      for (let n = 0; n < 8; n++) { solid('ash', px, h, pz, Math.cos(a) * 1.2 + R3() * 1.3, 1.6 + Math.random() * 2.2, Math.sin(a) * 1.2 + R3() * 1.3, 0.035 + Math.random() * 0.035, 0.8 + Math.random() * 0.8); parts[parts.length - 1].hex = hex; }
      for (let n = 0; n < 2; n++) smoke(px + Math.cos(a) * 0.12 * n, h + n * 0.1, pz + Math.sin(a) * 0.12 * n, 0.15, 1, 0.85, 0, 0.8 + Math.random() * 0.5, n * 0.06, tint);
    });
  }
  function stepParts(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.life -= dt; if (p.life <= 0) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
      if (p.kind === 'smoke') { const d = Math.exp(-1.2 * dt); p.vx *= d; p.vz *= d; p.vy *= Math.exp(-0.5 * dt); }
      else if (p.kind === 'glint') { p.vy -= 6 * dt; const d = Math.exp(-1.5 * dt); p.vx *= d; p.vz *= d; if (p.y < 0.05) { p.y = 0.05; p.vy *= -0.4; } }
      else if (p.kind === 'ember') { p.vy += (1.2 - p.vy) * dt * 1.5; const d = Math.exp(-2 * dt); p.vx *= d; p.vz *= d; p.vx += Math.sin(p.ph + p.life * 9) * dt * 1.2; }
      else {
        const ash = p.kind === 'ash';
        p.vy -= (ash ? 3.5 : 15) * dt;
        if (ash) { const d = Math.exp(-2.5 * dt); p.vx *= d; p.vz *= d; p.vx += Math.sin(p.life * 11 + p.w) * dt * 1.5; }
        const floor = p.s * p.r;
        if (p.y < floor) { p.y = floor; if (p.vy < 0) p.vy *= -0.28; p.vx *= 0.55; p.vz *= 0.55; p.w *= 0.5; }
        Q.setFromAxisAngle(p.ax, p.w * dt); p.q.premultiply(Q);
      }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    }
  }
  function drawParts() {
    const ch = K.chunkMeshes, em = K.embers, sm = K.smoke, as = K.ash;
    for (const m of ch) m.count = 0; em.count = sm.count = as.count = 0;
    for (const p of parts) {
      if (p.delay > 0) continue;
      const k = 1 - p.life / p.max;   // 0 → 1 over the particle's life
      if (p.kind === 'chunk' || p.kind === 'ash') {
        const leaf = p.kind === 'ash' && p.v === 2, m = p.kind === 'ash' && !leaf ? as : ch[p.v]; if (!m || m.count >= m.instanceMatrix.count) continue;
        const sink = p.life < 0.35 ? p.life / 0.35 : 1, s = p.s * sink;
        M4.compose(V.set(p.x, p.y - (1 - sink) * p.s * 0.5, p.z), p.q, S.set(s * p.sx, s, s * p.sz));
        m.setMatrixAt(m.count, M4);
        if (leaf) m.setColorAt(m.count, C.setRGB(0.32 + 0.3 * p.sx * p.sx, 0.5, 0.1));
        else if (p.hex) m.setColorAt(m.count, C.set(p.hex));
        else if (p.kind === 'ash') { const c = 0.16 + 0.1 * (1 - k); m.setColorAt(m.count, C.setRGB(c * 1.1, c, c * 0.95)); }
        else { const heat = Math.pow(Math.max(0, 1 - k * 2.6), 1.6), dust = 0.62 + 0.38 * (1 - k); m.setColorAt(m.count, C.setRGB(dust + heat * 2.6, dust * 0.92 + heat * 1.1, dust * 0.85 + heat * 0.25)); }
        m.count++;
      } else if (p.kind === 'glint') {
        if (em.count >= em.instanceMatrix.count) continue;
        const f = Math.min(1, (1 - k) * 1.6) * (0.65 + 0.35 * Math.sin(p.ph + p.life * 30)) * 2.2, s = p.s * (0.5 + 0.5 * (1 - k));
        M4.compose(V.set(p.x, p.y, p.z), Q.identity(), S.set(s, s, s)); em.setMatrixAt(em.count, M4); em.setColorAt(em.count, C.setRGB(p.col[0] * f, p.col[1] * f, p.col[2] * f)); em.count++;
      } else if (p.kind === 'ember') {
        if (em.count >= em.instanceMatrix.count) continue;
        const f = (1 - k) * (0.6 + 0.4 * Math.sin(p.ph + p.life * 25)), s = p.s * (0.6 + 0.4 * (1 - k));
        M4.compose(V.set(p.x, p.y, p.z), Q.identity(), S.set(s, s, s)); em.setMatrixAt(em.count, M4);
        em.setColorAt(em.count, C.setRGB(1.0 * f, (0.55 - k * 0.35) * f, 0.12 * f * (1 - k))); em.count++;
      } else {
        if (sm.count >= sm.instanceMatrix.count) continue;
        const s = p.s * (1 + k * 2.4), a = p.alpha * Math.min(1, k * 6) * (1 - k);
        M4.compose(V.set(p.x, p.y, p.z), Q.identity(), S.set(s, s * 0.85, s)); sm.setMatrixAt(sm.count, M4);
        sm.setColorAt(sm.count, C.setRGB(p.shade, a, p.warm * (1 - k))); sm.geometry.attributes.tint.setXYZ(sm.count++, ...p.tint);
      }
    }
    for (const m of ch) send(m); send(em); send(as); send(sm, sm.geometry.attributes.tint);
  }

  // ---------- breaking blocks ----------
  const burning = new WeakMap();
  function updateBlocks(st, view) {
    const bms = brickMesh(view); if (!bms) return;
    for (const m of bms) m.count = 0;
    const h = view.brick.h;
    for (const b of st.burning) {
      let o = burning.get(b); if (!o) { o = { done: false }; burning.set(b, o); }
      if (o.done) continue;
      const x = b.x + 0.5, z = b.y + 0.5;
      const [v, ry] = pickOf(view)(b.y * st.cols + b.x), bm = bms[v];
      if (b.t >= 0.12) { o.done = true; shatter(x, z, h, view.brick.pieces, view.brick.debris && view.brick.debris[v]); continue; }
      const k = b.t / 0.12, sw = 1 + k * 0.08;   // heats up and swells for a moment before it bursts
      if (bm.count >= bm.instanceMatrix.count) continue;
      M4.compose(V.set(x, h / 2 * sw, z), Q.setFromAxisAngle(UP, ry), S.set(sw, sw, sw)); bm.setMatrixAt(bm.count, M4);
      bm.setColorAt(bm.count, C.setRGB(1 + 0.9 * k, 1 + 0.25 * k, 1 - 0.15 * k)); bm.count++;
    }
    for (const m of bms) send(m);
  }
  // A world may have several block models: pick(cell) → [model, rotation], the same for a cell every time.
  const plain = () => [0, 0], pickOf = view => view.brick.pick || plain;
  // The standing breakable blocks and their soft shadow decals (the board hands them over, see Board3D.view):
  // rebuilt only when the set of blocks changes.
  let walls = null, wallsAo = null, wallSoft = null;
  function updateWalls(st, view) {
    if (!view || !view.brick) return;
    if (!walls || walls[0].geometry !== view.brick.geos[0]) {
      if (walls) scene.remove(...walls, wallsAo);
      walls = view.brick.geos.map(g => { const m = K.inst(g, view.brick.mat, 200); m.castShadow = !!view.brick.pieces; return m; });   // sculpted stacks cast real shadows
      wallsAo = K.inst(view.ao.geo, view.ao.mat, 200); wallsAo.renderOrder = -1; wallSoft = null;
    }
    const g = st.grid, n = g.length;
    let changed = !wallSoft || wallSoft.length !== n;
    if (!changed) for (let j = 0; j < n; j++) if ((g[j] === st.SOFT) !== !!wallSoft[j]) { changed = true; break; }
    if (!changed) return;
    wallSoft = wallSoft && wallSoft.length === n ? wallSoft : new Uint8Array(n);
    for (const m of walls) m.count = 0; wallsAo.count = 0;
    const h = view.brick.h, [ox, oz] = view.ao.off, pick = pickOf(view);
    for (let j = 0; j < n; j++) {
      wallSoft[j] = g[j] === st.SOFT ? 1 : 0; if (!wallSoft[j] || wallsAo.count >= 200) continue;
      const x = j % st.cols + 0.5, z = ((j / st.cols) | 0) + 0.5;
      const [v, ry] = pick(j), m = walls[v], t = view.brick.pick ? 0.94 + ((j * 37) % 11) / 90 : 1;
      M4.compose(V.set(x, h / 2, z), Q.setFromAxisAngle(UP, ry), S.set(1, 1, 1)); m.setMatrixAt(m.count, M4); m.setColorAt(m.count++, C.setRGB(t, t, t));
      M4.compose(V.set(x + ox, 0.014, z + oz), Q.identity(), S.set(1.55, 1.55, 1.55)); wallsAo.setMatrixAt(wallsAo.count, M4); wallsAo.setColorAt(wallsAo.count++, C.setRGB(1, 1, 1));
    }
    for (const m of walls) send(m); send(wallsAo);
  }
  // Invisible stand-ins for the board's posts and border walls: they only write depth, so whatever this layer
  // draws (blocks, bombers, enemies, bombs) is hidden behind them exactly as if it stood in the board.
  let occ = null, occWall = null, occPlan = null, occList = null, occMore = null;
  const occMat = new THREE.MeshBasicMaterial({ colorWrite: false }), occBox = new THREE.BoxGeometry(1, 1, 1);
  function updateOccluders(st, view) {
    if (!view || !view.pillar || !st.plan) return;
    if (!occ || occ.geometry !== view.pillar.geo) { if (occ) scene.remove(occ); occ = K.inst(view.pillar.geo, occMat, 200); occ.renderOrder = -10; occPlan = null; }
    if (occList !== view.occluders) {   // a sculpted world lists its own stand-ins: [geometry, matrices] (posts, toadstools, boulders)
      if (occMore) { scene.remove(...occMore); for (const m of occMore) m.dispose(); }
      occList = view.occluders; occMore = (occList || []).filter(([, a]) => a.length).map(([g, a]) => { const m = K.inst(g, occMat, a.length); m.renderOrder = -10; a.forEach((q, i) => m.setMatrixAt(i, q)); m.count = a.length; m.visible = true; return m; });
    }
    if (!occWall) { occWall = K.inst(occBox, occMat, 200); occWall.renderOrder = -10; }
    if (occPlan === st.plan) return;
    occPlan = st.plan; occ.count = occWall.count = 0;
    const { grid, cols } = st, rows = grid.length / cols, ph = view.pillar.h, wh = view.wall.h;
    for (let j = 0; j < grid.length; j++) {
      if (grid[j] !== st.HARD) continue;
      const x = j % cols, y = (j / cols) | 0;
      if (x === 0 || y === 0 || x === cols - 1 || y === rows - 1) { M4.compose(V.set(x + 0.5, wh / 2 - 0.04, y + 0.5), Q.identity(), S.set(1, wh - 0.06, 0.88)); occWall.setMatrixAt(occWall.count++, M4); }
      else if (!occList && (st.plan.skins[j] || 'pillar') === 'pillar') { M4.compose(V.set(x + 0.5, ph / 2, y + 0.5), Q.identity(), S.set(0.98, 0.98, 0.98)); occ.setMatrixAt(occ.count++, M4); }
    }
    send(occ); send(occWall);
  }
  let bricks = null, chunkMat = null;
  function brickMesh(view) {
    if (!view.brick) return null;
    if (!bricks || bricks[0].geometry !== view.brick.geos[0]) {
      if (bricks) { scene.remove(...bricks, ...K.chunkMeshes); warm = false; }   // a new world: compile its block shaders too
      bricks = view.brick.geos.map(g => K.inst(g, view.brick.mat, 48));
      K.chunkMeshes = view.brick.pieces ? view.brick.pieces.map(p => { const m = K.inst(p.geo, p.mat, 260); m.castShadow = true; return m; }) : K.chunks.map(g => K.inst(g, view.brick.mat, 160));
    }
    return bricks;
  }

  // ---------- enemies burning up ----------
  // A burning enemy: flames lick up around it, embers stream off, and as it crumbles it bursts into ash and smoke.
  const burns = new WeakMap();
  function updateBurns(st, li) {
    const P = [K.puffOut, K.puffIn];
    for (const e of st.burns) {
      let o = burns.get(e); if (!o) { o = { ash: false, last: e.deadT }; burns.set(e, o); }
      const big = e.burnBig || 1, x = e.x + 0.5, z = e.y + 0.5, t = e.deadT, dt = Math.max(0, t - o.last); o.last = t;
      if (t < 0.7) {
        const w = t < 0.08 ? t / 0.08 : 1 - (t - 0.08) / 0.62;
        for (let s = 0; s < 2; s++) {
          const pm = P[s];
          for (let i = 0; i < 3; i++) {
            if (pm.count >= pm.instanceMatrix.count) break;
            const a = i * 2.1 + t * 3, r = (s ? 0.14 : 0.24) * big * w * (0.85 + 0.25 * Math.sin(t * 30 + i));
            M4.compose(V.set(x + Math.cos(a) * 0.12 * big, (0.3 + i * 0.12) * big, z + Math.sin(a) * 0.1 * big), Q.identity(), S.set(r, r * 1.3, r));
            pm.setMatrixAt(pm.count, M4); pm.setColorAt(pm.count, C.setRGB(0.9, Math.min(1, t * 1.2), 0)); pm.count++;
          }
        }
        if (li < lights.length) { const L = lights[li++]; L.position.set(x, 0.8, z); L.intensity = 1.8 * w; L.distance = 2.2; }
        if (Math.random() < dt * 40) ember(x + R3() * 0.2 * big, 0.4 * big, z + R3() * 0.2 * big, R3() * 0.5, 0.8 + Math.random(), R3() * 0.5, 0.5 + Math.random() * 0.5);
      }
      if (!o.ash && t > 0.55) {
        o.ash = true;
        for (let i = 0; i < 18 * big; i++) solid('ash', x + R3() * 0.2 * big, (0.2 + Math.random() * 0.5) * big, z + R3() * 0.2 * big, R3() * 1.2, 0.4 + Math.random() * 1.6, R3() * 1.2, (0.04 + Math.random() * 0.05) * big, 0.9 + Math.random() * 0.7);
        for (let i = 0; i < 3; i++) smoke(x, 0.35 * big, z, 0.2 * big, 0.22, 0.85, 0.4, 1.2 + Math.random() * 0.5, i * 0.06);
      }
    }
    return li;
  }

  // ---------- glows and other small things, placed in screen pixels ----------
  // One draw call of flat quads over everything: glows, sparks, dust, stars, confetti. They used to be painted one by
  // one on the 2D canvas, a second full screen for the phone to redraw and blend in every frame.
  const QN = 1000, GLOW = 0, DISC = 1, BOX = 2, STAR = 3, RING = 4; let quads = null, ink = null, qn = 0;
  function quadMesh() {
    const g = new THREE.InstancedBufferGeometry(), b = new THREE.InstancedInterleavedBuffer(new Float32Array(QN * 11), 11, 1); b.setUsage(THREE.DynamicDrawUsage); ink = b;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('box', new THREE.InterleavedBufferAttribute(b, 4, 0)); g.setAttribute('ink', new THREE.InterleavedBufferAttribute(b, 4, 4)); g.setAttribute('how', new THREE.InterleavedBufferAttribute(b, 3, 8));
    quads = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { screen: { value: new THREE.Vector2(W, H) }, top: { value: 1e4 } }, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `
        attribute vec4 box; attribute vec4 ink; attribute vec3 how; uniform vec2 screen; varying vec2 p; varying vec4 c; varying vec2 h;
        void main() {
          p = position.xy; c = ink; h = how.xz; float s = sin(how.y), k = cos(how.y); vec2 q = p * box.zw;
          q = (box.xy + vec2(q.x * k - q.y * s, q.x * s + q.y * k)) / screen * 2.0 - 1.0; gl_Position = vec4(q.x, -q.y, 0.0, 1.0);
        }`,
      fragmentShader: `
        uniform float top; varying vec2 p; varying vec4 c; varying vec2 h;
        void main() {
          float r = length(p), a = 1.0;
          if (h.x < 0.5) a = r < 0.3 ? 1.0 - r / 0.6 : max(0.0, 0.5 - (r - 0.3) / 1.4);
          else if (h.x < 1.5 || h.x > 2.5) {
            vec2 q = abs(p); if (q.y > q.x) q = q.yx;
            float d = h.x < 1.5 ? 1.0 - r : h.x < 3.5 ? 0.3124 * (1.0 - q.x) - 0.9499 * q.y : h.y - abs(r - 1.0 + h.y);
            a = clamp(d / fwidth(d) + 0.5, 0.0, 1.0);
          }
          gl_FragColor = vec4(c.rgb, 1.0) * (c.a * a * step(gl_FragCoord.y, top));
        }` }));
    quads.frustumCulled = false; quads.renderOrder = 99; quads.visible = false; scene.add(quads);
  }
  // x, y: its centre; hw, hh: half its size (pixels of the page, y down); [r, g, b]: 0–1; how: its shape, turn and, for a ring, how thick (0–1)
  function quad(x, y, hw, hh, col, a, shape = GLOW, rot = 0, thick = 0) {
    if (qn >= QN || a <= 0.004 || x + hw < 0 || x - hw > W || y + hh < 0 || y - hh > H) return;
    const d = ink.array, o = qn++ * 11; d[o] = x; d[o + 1] = y; d[o + 2] = hw; d[o + 3] = hh; d[o + 4] = col[0]; d[o + 5] = col[1]; d[o + 6] = col[2]; d[o + 7] = a > 1 ? 1 : a; d[o + 8] = shape; d[o + 9] = rot; d[o + 10] = thick;
  }

  // ---------- public API ----------
  function init(cv, lost) {
    try {
      renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
    } catch (e) { renderer = null; return false; }
    canvas = cv; onLost = lost;
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(30, 1, 0.5, 200);
    hemi = new THREE.HemisphereLight('#fff', '#000', 1); sun = new THREE.DirectionalLight('#fff', 3); fill = new THREE.DirectionalLight('#fff', 0.4);
    key = new THREE.DirectionalLight('#fff4e0', 1.6); key.position.set(3, 14, 18); key.target.position.set(7.5, 0, 6.5);   // studio key from the camera side: glossy highlights
    scene.add(hemi, sun, sun.target, fill, fill.target, key, key.target);
    for (let i = 0; i < 4; i++) { const L = new THREE.PointLight('#ff9a3a', 0, 4, 1.6); lights.push(L); scene.add(L); }
    // Real sun shadows for what moves (bombers, enemies, bombs, cards), cast along the same sun as the board's
    // own shadows and caught by an invisible floor that only darkens the board underneath.
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
    sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.02; sun.shadow.radius = 2.5;
    Object.assign(sun.shadow.camera, { left: -10.5, right: 10.5, top: 10.5, bottom: -10.5, near: 2, far: 40 }); sun.shadow.camera.updateProjectionMatrix();
    catcher = new THREE.Mesh(new THREE.PlaneGeometry(15, 13).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.32, depthWrite: false }));
    catcher.position.set(7.5, 0.006, 6.5); catcher.receiveShadow = true; catcher.renderOrder = -6; scene.add(catcher);
    K = makeKit(); chars = makeChars(scene, K.env); quadMesh(); air = clouds(renderer); scene.add(air.mesh); fetchCast();
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); renderer = null; if (onLost) onLost(); }, false);
    return true;
  }
  function setWorld(w, sc = w.scene3d) {   // sc: the lighting the board is using
    if (!renderer || (w === world && sc === light)) return;
    world = w; light = sc;
    renderer.toneMappingExposure = sc.exposure;
    hemi.color.set(sc.sky.color); hemi.groundColor.set(sc.sky.ground); hemi.intensity = sc.sky.intensity * 1.1;
    sun.color.set(sc.sun.color); sun.intensity = sc.sun.intensity; sun.position.set(7.5 + sc.sun.from[0], sc.sun.from[1], 6.5 + sc.sun.from[2]); sun.target.position.set(7.5, 0, 6.5);
    fill.color.set(sc.fill.color); fill.intensity = sc.fill.intensity + 0.25; fill.position.set(14, 6, 22); fill.target.position.set(7.5, 0, 6.5);
    air.set(sc.clouds, sun.position.clone().sub(sun.target.position));
    const sh = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec((w.light && w.light.shadow && w.light.shadow.color) || '');   // the world's shadow tint
    if (sh) { catcher.material.color.setRGB(sh[1] / 255, sh[2] / 255, sh[3] / 255, THREE.SRGBColorSpace); catcher.material.opacity = Math.min(0.55, 0.2 + (+sh[4] || 0.5) * 0.45); }
  }
  // Battery saver turns the cast shadows off (the soft contact blobs under everyone stay).
  function setShadows(on) {
    if (!renderer || sun.castShadow === !!on) return;
    sun.castShadow = !!on; catcher.visible = !!on; chars.contact(!!on); air.enable(on);
  }
  function resize(w, h, dpr) {
    if (!renderer) return;
    W = w; H = h; pr = dpr; quads.material.uniforms.screen.value.set(W, H);
    renderer.setPixelRatio(pr); renderer.setSize(W, H, false);
    drawn = true;   // force a clear on the next frame
  }
  // st: { t, bombs, bombTime, armed(b), explosions, items, grid, EMPTY, cols, icon(type, px), itemDefs,
  //       burning (breaking blocks: x, y, t), burns (enemies burning up: x, y, deadT, burnBig),
  //       players, enemies, phase, mode, pals, enemyDefs (3D characters, chars3d.js) }
  // view: the board camera and current lens pan (Board3D.view()). paint(quad): called last, for the game to place its
  // glows and small things on top, in screen pixels.
  function frame(st, view, shx, shy, paint) {
    sparks.length = 0;
    if (!renderer || !view) return;
    if (view.world) setWorld(view.world, view.light);
    const bc = view.camera;
    camera.position.copy(bc.position); camera.quaternion.copy(bc.quaternion);
    camera.fov = bc.fov; camera.aspect = W / H; camera.near = bc.near; camera.far = bc.far;
    camera.setViewOffset(W, H, -view.panX, -view.panY, W, H); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    const css = shx || shy ? `translate3d(${shx.toFixed(2)}px,${shy.toFixed(2)}px,0)` : '';
    if (css !== shakeCss) { canvas.style.transform = css; shakeCss = css; }
    const dt = st.dt = Math.min(0.05, Math.max(0, st.t - lastT)); lastT = st.t;
    if (fresh && (st.phase !== 'play' || st.mode === 'demo' || !warm)) { chars.use(troupe, foes); fresh = warm = false; }
    if (!warm || (!foesWarm && st.enemies.length)) { updateBlocks(st, view); prewarm(st, view); }
    let busy = !!st.exit || !!(wallsAo && wallsAo.count) || st.players.length > 0 || st.enemies.length > 0 || st.bombs.length > 0 || st.explosions.length > 0 || st.burning.length > 0 || st.burns.length > 0 || parts.length > 0;
    if (!busy) for (let j = 0; j < st.items.length; j++) if (st.items[j] && st.grid[j] === st.EMPTY) { busy = true; break; }
    if (!busy) {
      if (bombs.size || cards.size || parts.length) { chars.update(st, dt); updateBombs(st); updateCards(st, 0); updateFlames(st, view); drawParts(); if (bricks) for (const m of bricks) m.visible = false; }
      updatePortal(st); if (pillars) pillars.visible = false;
      if (drawn) { renderer.clear(); drawn = false; }
      return;
    }
    // cards lean back toward the camera, a little less than facing it so their bevel catches the light
    const el = Math.atan2(bc.position.y, Math.hypot(bc.position.z - 6.5, bc.position.x - 7.5));
    updateOccluders(st, view); chars.update(st, dt); updateWalls(st, view); updateBombs(st); updateCards(st, el - 0.22); updateBlocks(st, view); updateFlames(st, view); updatePortal(st); updateFalling(st, view); updateDecals(st, dt, view); updateBursts(st); updateCritters(st, view); updateFlow(st, view);
    for (const [kind, x, y, z] of chars.out) { if (kind === 'spark') sparks.push([x, y, z, 1]); else if (kind === 'smoke') smoke(x, y, z, 0.07, 0.35, 0.55, 0.2, 0.9); else ember(x, y, z, R3() * 0.6, 0.6 + Math.random() * 0.8, 0.6 + Math.random() * 0.8, 0.4 + Math.random() * 0.4); }
    stepParts(dt); drawParts();
    qn = 0; if (paint) paint(quad); quads.material.uniforms.top.value = (H - st.top) * pr;
    quads.visible = qn > 0; quads.geometry.instanceCount = qn; if (qn) { ink.clearUpdateRanges(); ink.addUpdateRange(0, qn * 11); ink.needsUpdate = true; }
    air.draw(camera, st.t, view.land, W, H, pr); renderer.render(scene, camera); drawn = true;
  }
  // Compile every shader variant once (a bomb, a card, the portal, flames, fragments, smoke, the world's blocks) and
  // upload every texture they will need (each power-up's face, the portal shut and open) so the first bomb, blast,
  // power-up or portal never stalls a frame on it. The samples are taken out of the scene but
  // their materials are kept alive: three.js frees a compiled program as soon as the last material using it is
  // disposed, so without them the next bomb after the last one exploded (or the next enemy, card…) would
  // recompile its shader mid-game — a visible hitch on phones.
  let warmKeep = null;
  function prewarm(st, view) {
    warm = true; foesWarm = !coming || st.enemies.length > 0;   // behind the title there are no enemies: theirs can wait for the models
    const b = makeBomb(), c = makeCard('bomb', st), cs = chars.samples(st.pals, foesWarm ? st.enemyDefs : []), pm = pillarMesh(view);
    if (!DEC.ice) decalKit();
    makePortal(); facePortal(st, st.accent, true); portal.g.visible = true; quads.visible = true; quads.geometry.instanceCount = 1;
    const texs = [...chars.textures(), ...Object.keys(st.itemDefs).map(type => iconMat(type, st)[0].map)]; for (const open of [false, true]) for (const sw of [false, true]) texs.push(portalTex(st, st.accent, open, sw));
    const all = [K.puffOut, K.puffIn, K.armOut, K.armIn, K.embers, K.smoke, K.ash, ...(K.chunkMeshes || []), ...Object.values(DEC), ...(bricks || []), ...critterMeshes(view), pm].filter(Boolean), keep = all.map(m => [m.count, m.visible]);
    all.forEach(m => { m.count = Math.max(1, m.count); m.visible = true; });
    // compile, upload every face, then really draw it all once: drivers (Safari's included) finish compiling a
    // shader only at its first draw. This frame's normal render paints over it before it is ever shown.
    try { renderer.compile(scene, camera); for (const t of texs) renderer.initTexture(t); const culled = []; scene.traverse(o => { if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; } }); renderer.render(scene, camera); for (const o of culled) o.frustumCulled = true; } catch (e) { /* only an optimisation */ }
    all.forEach((m, i) => { [m.count, m.visible] = keep[i]; });
    scene.remove(b.g, c.g, c.shadow, c.halo); cs.remove();
    if (warmKeep) warmKeep();   // the previous samples' programs are now held by the new ones
    warmKeep = () => { b.mat.dispose(); b.led.material.dispose(); c.halo.material.dispose(); cs.dispose(); };
  }
  // Sudden death: pillars dropping from the sky, and the ones already landed, are drawn here (this layer redraws
  // every frame anyway), so the heavy board never re-renders while the arena closes in.
  let pillars = null;
  function pillarMesh(view) {
    if (!view || !view.pillar) return null;
    if (!pillars || pillars.geometry !== view.pillar.geo) { if (pillars) scene.remove(pillars); pillars = K.inst(view.pillar.geo, view.pillar.mat, 200); }
    return pillars;
  }
  function updateFalling(st, view) {
    const pm = pillarMesh(view); if (!pm) return;
    pm.count = 0;
    const at = (j, drop) => { if (pm.count >= 200) return; M4.compose(V.set(j % st.cols + 0.5, view.pillar.h / 2 + drop, ((j / st.cols) | 0) + 0.5), Q.identity(), S.set(1, 1, 1)); pm.setMatrixAt(pm.count, M4); pm.setColorAt(pm.count++, C.setRGB(0.95, 0.95, 0.95)); };
    for (const j of st.landed || []) at(j, 0);
    for (const f of st.falling || []) { const k = Math.min(1, f.t / 0.35); at(f.j, (1 - k * k) * 5); }
    send(pm);
  }
  // ---------- what the wind and the wild bring: leaves and butterflies, blown sand and a tumbleweed ----------
  // Pure functions of time, so they cost no state: leaves tumble down from the crowns, butterflies wander over the
  // clearing. They cast real shadows, which is what makes them read as being up in the air.
  const critters = {};
  const LEAF_TINT = [[0.55, 0.19, 0.02], [0.42, 0.08, 0.015], [0.3, 0.3, 0.03], [0.58, 0.3, 0.03], [0.14, 0.28, 0.03]], WING_TINT = [[1, 0.36, 0.03], [0.13, 0.4, 1], [1, 0.82, 0.25], [0.95, 0.2, 0.42]], EU = new THREE.Euler();
  function critterMeshes(view) {   // the ones this world has, made the first time they are needed
    const has = view && view.light && view.light.critters; if (!has) return [];
    const quad = (pts, col) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col.flat(), 3)); g.setIndex(pts.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5]); g.computeVertexNormals(); return g; };
    const mk = (name, geo, mat, cap) => { const m = critters[name] = K.inst(geo, mat, cap); m.castShadow = true; };
    if (has.leaves && !critters.leaf) {
      const w = [1, 1, 1], d = [0.3, 0.22, 0.2], m = [0.75, 0.75, 0.75];
      mk('leaf', quad([[0, 0, -0.085], [0.045, 0.012, 0], [0, 0, 0.085], [-0.045, 0.012, 0]], [m, w, w, w]), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 24);
      mk('wing', quad([[0, 0, 0], [0.02, 0, -0.1], [0.12, 0, -0.12], [0.13, 0, -0.02], [0.09, 0, 0.07], [0.015, 0, 0.06]], [d, m, d, w, d, m]), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), 16);
    }
    if (has.weeds && !critters.weed) mk('weed', tumbleweed(), new THREE.MeshLambertMaterial({ vertexColors: true }), 2);
    return [has.leaves && critters.leaf, has.leaves && critters.wing, has.weeds && critters.weed].filter(Boolean);
  }
  // A ball of dry twigs: arcs round a common centre, each a thin three-sided tube.
  function tumbleweed() {
    const p = [], c = [], ix = [], A = new THREE.Vector3(), B = new THREE.Vector3(), N = new THREE.Vector3(), P = new THREE.Vector3(), T = new THREE.Vector3();
    for (let i = 0; i < 26; i++) {
      N.set(h1(i, 1) - 0.5, h1(i, 2) - 0.5, h1(i, 3) - 0.5).normalize(); A.set(-N.z, 0, N.x).normalize(); B.crossVectors(N, A);
      const r = 0.17 + 0.12 * Math.sqrt(h1(i, 4)), off = (h1(i, 5) - 0.5) * 0.16, a0 = h1(i, 6) * 6.28, a1 = a0 + 1.8 + h1(i, 7) * 2.6, t = 0.35 + 0.65 * h1(i, 8), o = p.length / 3, n = 9;
      for (let j = 0; j <= n; j++) {
        const a = a0 + (a1 - a0) * j / n, q = r * (0.9 + 0.16 * h1(i * 11 + j, 9)); T.copy(A).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a)); P.copy(T).multiplyScalar(q).addScaledVector(N, off);
        for (let e = 0; e < 3; e++) { const b = e * 2.094, w = 0.011; p.push(P.x + (T.x * Math.cos(b) + N.x * Math.sin(b)) * w, P.y + (T.y * Math.cos(b) + N.y * Math.sin(b)) * w, P.z + (T.z * Math.cos(b) + N.z * Math.sin(b)) * w); c.push(0.62 * t, 0.36 * t, 0.13 * t); }
        if (j < n) for (let e = 0; e < 3; e++) { const v = o + j * 3 + e, u = o + j * 3 + (e + 1) % 3; ix.push(v, u, v + 3, u, u + 3, v + 3); }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
  }
  // Streaks of sand or snow slide over the arena's floor (decals, so whatever stands on it hides them); every now and then a
  // tumbleweed bowls along one of the world's lanes (view.lanes: points on the ground, from left to right).
  function updateWind(st, view) {
    const has = view.light && view.light.critters, t = st.t, wd = critters.weed; if (wd) { wd.count = 0; wd.visible = false; }
    if (!has) return;
    const [wr, wg, wb] = has.drift || WHITE;   // the streaks are sand unless the world tints them
    for (let i = 0; i < (has.wisps || 0); i++) {
      const m = DEC.wisp, cyc = t * (0.12 + h1(i, 1) * 0.07) + h1(i, 2), k = frac(cyc), n = Math.floor(cyc) * 13 + i, a = -0.09 + (h1(n, 8) - 0.5) * 0.16, x = h1(n, 3) * 14 - 1.5 + k * 4.6;
      M4.compose(V.set(x, 0.028, 1 + h1(n, 4) * 11 - (k - 0.5) * 4.6 * Math.sin(-a) + 0.1 * Math.sin(t * 0.9 + i)), Q.setFromAxisAngle(UP, a), S.set(1.7 + h1(n, 5) * 1.5, 1, 0.5 + h1(n, 6) * 0.4));
      m.setMatrixAt(m.count, M4); m.instanceColor.setXYZ(m.count, wr, wg, wb); m.geometry.attributes.fade.setX(m.count++, Math.sin(Math.PI * k) * (0.65 + 0.35 * h1(n, 7)));
    }
    if (!wd || !has.weeds || !view.lanes) return;
    const cyc = t / 21 + 0.55, n = Math.floor(cyc), k = frac(cyc) * 21 / 8.5; if (k >= 1) return;   // on its way for 8.5 s out of every 21
    const lane = view.lanes[n % view.lanes.length], q = k * (lane.length - 1), i = Math.min(lane.length - 2, Math.floor(q)), f = q - i, L = e => lane[i][e] + (lane[i + 1][e] - lane[i][e]) * f, x = L(0), hop = Math.abs(Math.sin(x * 1.15 + n)) * 0.34 * (0.55 + 0.45 * Math.sin(x * 0.7));
    M4.compose(V.set(x, L(1) + 0.27 + hop, L(2)), Q.setFromEuler(EU.set(x * 0.5, 0, -x / 0.3, 'ZYX')), S.set(1.1, 1.1, 1.1)); wd.setMatrixAt(0, M4); wd.setColorAt(0, C.setRGB(1, 1, 1)); wd.count = 1; send(wd);
    putDecal(DEC.shade, x + 0.12 + hop * 0.5, L(2) - hop * 0.25, 0.85 + hop * 0.5, 0, 1, 1, 1, 0.95 - hop, L(1) + 0.05);
  }
  function updateCritters(st, view) {
    critterMeshes(view);
    const { leaf: lv, wing: wg } = critters, t = st.t, { leaves = 0, butterflies = 0 } = (view.light && view.light.critters) || {}; if (!lv) return;
    lv.count = wg.count = 0; if (!leaves) { lv.visible = wg.visible = false; return; }
    for (let i = 0; i < leaves; i++) {
      const sp = 0.075 + h1(i, 1) * 0.05, cyc = t * sp + h1(i, 2), k = frac(cyc), n = Math.floor(cyc) * 7 + i, y = 0.05 + 3.4 * Math.pow(1 - Math.min(1, k / 0.86), 0.9), air = y > 0.06 ? 1 : 0;
      const s = Math.min(1, k * 12, (1 - k) * 9), sway = Math.sin(t * 1.7 + i * 2.1) * 0.35 * air;
      M4.compose(V.set(h1(n, 3) * 15 + k * 1.6 + (air ? sway : 0), y, h1(n, 4) * 13 + Math.cos(t * 1.1 + i) * 0.18 * air), Q.setFromEuler(EU.set(air * Math.sin(t * 2.3 + i) * 1.1, n + t * 0.9 * air, air * Math.cos(t * 1.9 + i * 3) * 0.9)), S.set(s, s, s));
      lv.setMatrixAt(lv.count, M4); lv.setColorAt(lv.count++, C.setRGB(...LEAF_TINT[(h1(n, 5) * 5) | 0]));
    }
    for (let i = 0; i < butterflies; i++) {
      const a = t * (0.2 + h1(i, 6) * 0.1) + i * 1.9, path = q => [7.5 + Math.sin(q * 1.3 + i) * 6.2 + Math.sin(q * 3.7 + i * 2) * 0.8, 6.5 + Math.cos(q * 0.9 + i * 1.4) * 5.2 + Math.cos(q * 4.1 + i) * 0.7];
      const [x, z] = path(a), [x2, z2] = path(a + 0.02), y = 0.95 + 0.22 * Math.sin(t * 2.6 + i * 2) + 0.12 * Math.sin(t * 5.3 + i), flap = 0.35 + 0.95 * Math.sin(t * 21 + i * 1.3), head = Math.atan2(x2 - x, z2 - z) + Math.PI;
      for (const side of [1, -1]) { Q.setFromEuler(EU.set(0.25, head, side * flap, 'YXZ')); M4.compose(V.set(x, y, z), Q, S.set(side * 1.25, 1.25, 1.25)); wg.setMatrixAt(wg.count, M4); wg.setColorAt(wg.count++, C.setRGB(...WING_TINT[i % 4])); }
    }
    send(lv); send(wg);
  }
  // ---------- running water ----------
  // The board is a still picture; ripples of light sliding over its stream (view.flow) make it run.
  let flow = null;
  function flowMesh(view) {
    if (flow) flow.visible = !!view.flow;
    if (!view.flow) return flow;
    if (flow) { if (flow.geometry !== view.flow) { flow.geometry = view.flow; flow.material.uniforms.drift.value = view.flow.userData.drift || 0.5; flow.material.uniforms.lava.value = view.flow.userData.lava ? 1 : 0; } return flow; }
    flow = new THREE.Mesh(view.flow, new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, drift: { value: view.flow.userData.drift || 0.5 }, lava: { value: view.flow.userData.lava ? 1 : 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: 'attribute vec3 flow; varying vec3 f; void main() { f = flow; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float time; uniform float drift; uniform float lava; varying vec3 f; ${NOISE}
        void main() {
          vec2 p = vec2(f.x * 0.6 + 0.12 * sin(f.y * 1.7 + time * 0.8), f.y - time * drift);
          float a = n3(vec3(p * vec2(3.4, 1.9), time * 0.35)), b = n3(vec3(p * vec2(7.0, 3.6) + 9.0, time * 0.6));
          float line = pow(max(0.0, 1.0 - abs(a * 0.7 + b * 0.3 - 0.5) * 3.6), 9.0), spark = pow(max(0.0, b * a * 1.7 - 0.6), 2.0) * 2.0;
          vec3 c = vec3(0.62, 0.92, 0.86) * (line * 0.2 + spark);
          if (lava > 0.5) {   // the melt wells up between the plates and dims again
            float w = n3(vec3(f.x * 0.9, (f.y - time * drift) * 0.7, time * 0.16)), v = n3(vec3(f.x * 2.6 + w * 2.0, (f.y - time * drift) * 2.1, time * 0.22 + 4.0));
            c = mix(vec3(0.9, 0.16, 0.02), vec3(1.0, 0.52, 0.12), v) * (pow(max(0.0, 1.0 - abs(w * 0.6 + v * 0.4 - 0.5) * 4.2), 2.0) * 0.42 + smoothstep(0.56, 0.8, w) * 0.3);
          }
          gl_FragColor = vec4(c * f.z, 0.0);
        }` }));
    flow.frustumCulled = false; flow.renderOrder = -5; scene.add(flow);
    return flow;
  }
  function updateFlow(st, view) { const m = flowMesh(view); if (m && m.visible) m.material.uniforms.time.value = st.t; }
  // Screen points of lit fuses (kind 1) and blinking detonator lights (kind 2) from the last frame.
  const SP = new THREE.Vector3();
  function eachSpark(cb) {
    for (const s of sparks) { SP.set(s[0], s[1], s[2]).project(camera); cb((SP.x + 1) / 2 * W, (1 - SP.y) / 2 * H, s[3]); }
  }
  return { ready: fetchBombers(0), init, resize, frame, eachSpark, SHAPE: { GLOW, DISC, BOX, STAR, RING }, setShadows, awaitCast, castHere, ICON_R, debug: () => ({ scene, renderer, camera, sun, catcher, chars, parts, cards, coming }) };
})();

// The layer opens with the bombers on it: their models come first (without them, plain figures stand in).
Fx3D.ready.then(() => { window.Fx3D = Fx3D; window.dispatchEvent(new Event('fx3d-ready')); });
