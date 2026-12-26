// ================= 3D characters (WebGL · Three.js) =================
// Presentation only: puts the bombers (bombers3d.js) and the enemies (enemies3d.js) on the board, sculpted models both,
// drawn by fx3d.js in its layer through the board camera. The game's player and enemy objects are read each frame:
// where they are, which way they turn, when they blink, freeze, dig, burn or burst. Nothing here changes game state
// (except winding down the cosmetic bomb-placing crouch timer).
//
// A plain figure with two eyes stands in for a model that hasn't arrived (or can't).
//
// Local model space: one unit per tile, feet on y = 0, the model faces +z (toward the camera) before yaw.
import * as THREE from '../vendor/three.module.min.js';

export function makeChars(scene, env) {
  const C = new THREE.Color(), C2 = new THREE.Color(), V = new THREE.Vector3(), ICE = new THREE.Color('#9fd8ff');
  let troupe = null, pack = null;   // the models of the bombers (bombers3d.js) and of the enemies (enemies3d.js), once loaded
  const TILT = -0.28, SCALE = 1.12;   // they lean back, looking up at the camera, so their faces read from above
  const keep = g => { g.userData.keep = true; return g; };
  const sph = keep(new THREE.SphereGeometry(1, 24, 16)), flat = keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), hoop = keep(new THREE.RingGeometry(0.33, 0.37, 40).rotateX(-Math.PI / 2));
  const mats = {}, M = (key, make) => mats[key] || (mats[key] = make());
  const shadowMat = (() => {   // a soft contact shadow
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, 'rgba(0,0,0,0.6)'); rg.addColorStop(0.6, 'rgba(0,0,0,0.3)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 64, 64); return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false });
  })();

  // The shield: a bubble of light, bright at its edge and clear in the middle.
  function bubble() {
    const m = new THREE.MeshStandardMaterial({ color: '#3df5ff', emissive: '#3df5ff', emissiveIntensity: 0.6, roughness: 0.1, envMap: env, transparent: true, depthWrite: false });
    m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'float edge = 1.0 - abs( dot( normal, normalize( vViewPosition ) ) );\ndiffuseColor.a = 0.05 + 0.80 * edge * edge * edge;\n#include <opaque_fragment>'); };
    return m;
  }

  // The groups every character hangs from: root (place and size) → tilt → yaw → body.
  function figure() {
    const [root, tilt, yaw, body] = [0, 1, 2, 3].map(() => new THREE.Group());
    root.add(tilt); tilt.add(yaw); yaw.add(body); tilt.rotation.x = TILT;
    const o = { root, yaw, body, mats: [], float: 0, yawNow: 0 };
    o.shadow = new THREE.Mesh(flat, shadowMat); o.shadow.position.y = 0.012; o.shadow.scale.setScalar(0.6); root.add(o.shadow); scene.add(root);
    o.own = m => { o.mats.push(m); m.userData.base = m.color.clone(); m.userData.op = m.opacity; return m; };   // a material of its own, so it can burn or freeze
    return o;
  }
  function standIn(o, color, eye = '#ffffff') {
    const add = (mat, x, y, z, sx, sy, sz) => { const m = new THREE.Mesh(sph, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = mat === skin; o.body.add(m); };
    const skin = o.own(new THREE.MeshPhysicalMaterial({ color, roughness: 0.4, clearcoat: 0.5, envMap: env, envMapIntensity: 0.8 })); skin.color.multiplyScalar(0.7);
    add(skin, 0, 0.36, 0, 0.29, 0.31, 0.27);
    for (const s of [-1, 1]) add(M('eye' + eye, () => new THREE.MeshBasicMaterial({ color: eye })), s * 0.1, 0.43, 0.235, 0.05, 0.075, 0.035);
    o.plain = true; return o;
  }
  // Models cast the sun's shadow (fx3d) when they are solid.
  const casts = o => { if (o.model) o.model.mesh.castShadow = !o.model.mat.transparent; return o; };
  // With real cast shadows on, the round contact shadow under each character is fainter.
  function contact(on) { shadowMat.opacity = on ? 0.6 : 1; }
  // Frees what a character built for itself; the parts all of them share stay loaded.
  function dispose(o) {
    scene.remove(o.root); if (o.model) { o.model.dispose(); for (const m of o.model.mats || []) m.dispose(); } for (const m of o.mats) m.dispose();
    o.root.traverse(m => { if (m.geometry && !m.geometry.userData.keep) m.geometry.dispose(); });
  }
  const FACE_YAW = [0, -Math.PI / 2, Math.PI / 2, Math.PI];   // DIRS order: down (+z), left, right, up
  const cheat = a => a * (0.6 + 0.4 * Math.pow(Math.abs(a) / Math.PI, 3));   // like actors on a stage, they keep their face in view when they turn sideways
  const turn = (o, target, dt) => { let d = target - o.yawNow; d = Math.atan2(Math.sin(d), Math.cos(d)); o.yawNow += d * Math.min(1, dt * 14); o.yaw.rotation.y = o.yawNow; };

  // ---------- bombers ----------
  function makeBomber(pal) {
    const o = figure(); o.pal = pal; o.lx = null;
    if (troupe) { o.model = troupe.make(pal, env); o.body.add(o.model.mesh); } else standIn(o, pal.helm, pal.eye);
    o.shield = new THREE.Mesh(sph, M('shield', bubble));
    o.shield.position.y = 0.62; o.shield.visible = false; o.body.add(o.shield);
    o.ring = new THREE.Mesh(hoop, M('ring' + pal.trim, () => new THREE.MeshBasicMaterial({ color: pal.trim, transparent: true, opacity: 0.6, toneMapped: false, depthWrite: false })));
    o.ring.position.y = 0.015; o.root.add(o.ring);
    return casts(o);
  }
  function poseBomber(o, p, st, dt) {
    const t = st.t;
    o.root.position.set(p.x + 0.5, 0, p.y + 0.5);
    const speed = o.lx === null || dt <= 0 ? 0 : Math.hypot(p.x - o.lx, p.y - o.ly) / dt; o.lx = p.x; o.ly = p.y;
    const crouch = p.placeT > 0 ? Math.sin(p.placeT / 0.22 * Math.PI) : 0; if (p.placeT > 0) p.placeT -= dt;
    const dance = p.alive && !!(p.winner || (st.phase === 'clear' && p.human));
    if (p.alive) turn(o, dance ? 0 : cheat(FACE_YAW[p.face || 0]), dt);
    let scared = false;   // standing in the path of a blast about to happen
    if (p.alive && st.danger) { const j = Math.round(p.y) * st.cols + Math.round(p.x); scared = j >= 0 && j < st.danger.length && st.danger[j] < 1.2; }
    if (o.model) o.model.pose({ t, dt, moving: !!p.moving && p.alive, walk: p.walk || 0, speed, crouch, dance, dead: !p.alive, scared });
    else o.body.position.y = p.moving ? Math.abs(Math.cos(p.walk * Math.PI)) * 0.05 : dance ? Math.abs(Math.sin(t * 8)) * 0.2 : 0;
    // death: spins up and shrinks away; blinks while invincible; the shield's bubble
    let vis = true, sc = SCALE;
    if (!p.alive) { const k = p.deadT; if (k > 1.4) vis = false; o.yawNow += dt * 14; o.yaw.rotation.y = o.yawNow; sc = SCALE * Math.max(0, 1 - Math.max(0, k - 0.45) / 0.95); o.yaw.position.y = k * 0.5; } else { o.yaw.position.y = 0; if (p.inv > 0 && Math.floor(t * 20) % 2) vis = false; }
    o.root.visible = vis; o.root.scale.setScalar(Math.max(0.0001, sc));
    o.shield.visible = p.alive && p.shieldT > 0 && (p.shieldT > 3 || Math.floor(t * 10) % 2 === 0);
    if (o.shield.visible) o.shield.scale.setScalar(0.74 + Math.sin(t * 8) * 0.02);
    o.ring.visible = p.alive && p.human && st.mode !== 'demo'; o.ring.material.opacity = 0.45 + 0.2 * Math.sin(t * 4);
  }

  // ---------- enemies ----------
  function makeEnemy(e) {
    const def = e.def, o = figure(), real = pack && pack.has(def.id);
    if (real) { o.model = pack.make(def.id, env); o.body.add(o.model.mesh); o.own(o.model.mat); o.float = o.model.look.float; } else standIn(o, def.col);
    o.big = (def.boss ? 1.75 : 1) * SCALE * (real ? o.model.look.size : 1); o.root.scale.setScalar(o.big);
    return casts(o);
  }
  function poseEnemy(o, e, st, dt) {
    const t = st.t;
    o.root.position.set(e.x + 0.5, 0, e.y + 0.5);
    // hunting: a player close by → turn on them, lean in and lunge (snapping when very close)
    let near = null, nd = 9;
    if (e.alive) for (const p of st.players) if (p.alive) { const d = Math.hypot(p.x - e.x, p.y - e.y); if (d < nd) { nd = d; near = p; } }
    o.hunt = (o.hunt || 0) + ((nd < 2.6 ? 1 : 0) - (o.hunt || 0)) * Math.min(1, dt * 6);
    const P = o.model, aim = near ? Math.atan2(near.x - e.x, near.y - e.y) : 0, snap = nd < 1.4 ? Math.max(0, Math.sin(t * 11 + e.bob)) : 0, hit = e.hitT > 0 ? Math.min(1, e.hitT / 0.5) : 0;
    if (e.alive) turn(o, cheat(o.hunt > 0.5 && near ? aim : FACE_YAW[e.di || 0]), dt);
    if (P) {
      P.pose({ t, e, yaw: o.yawNow, hunt: o.hunt, snap, look: near ? Math.atan2(Math.sin(aim - o.yawNow), Math.cos(aim - o.yawNow)) : 0, charge: e.alive ? e.charge || 0 : 0, hit, dead: !e.alive }, dt);
      if (P.out.length && e.alive && !e.under && !e.frozen && !(e.spawnT > 0)) { o.root.updateMatrixWorld(true); for (const [kind, bone, x, y, z] of P.out) { V.set(x, y, z).applyMatrix4(bone.matrixWorld); out.push([kind, V.x, V.y, V.z]); } }
    } else o.body.position.y = Math.abs(Math.sin(t * 4 + e.bob)) * 0.06;
    o.body.rotation.x = (o.hunt * 0.26 + snap * 0.2) * 0.35 - hit * 0.45;   // a hit knocks the boss back
    o.body.position.z = o.hunt * 0.04 + snap * 0.08;
    // frozen by the clock power-up (the models turn to ice themselves); a boss that takes a hit flashes red-hot
    const tint = !e.alive ? '' : e.frozen && !P ? 'ice' : hit && Math.floor(t * 20) % 2 ? 'hot' : '';
    if (e.alive && tint !== (o.tint || '')) { o.tint = tint; for (const m of o.mats) { m.color.copy(m.userData.base); if (tint === 'ice') m.color.lerp(ICE, 0.55); else if (tint) m.color.setRGB(2.6, 0.9, 0.7); } }
    let vis = true, sc = o.big;
    o.dig = (o.dig || 0) + ((e.under ? 1 : 0) - (o.dig || 0)) * Math.min(1, dt * 8);   // the scorpion sinks into the sand and climbs back out
    if (o.dig > 0.01) { o.root.position.y = -o.dig * o.big; if (o.dig > 0.97) vis = false; }
    o.shadow.visible = o.dig < 0.4; o.yaw.position.y = 0;
    if (e.spawnT > 0) {
      if (P && P.look.falls) o.yaw.position.y = Math.pow(e.spawnT / 0.6, 1.4) * 7;   // meteors come down from the sky
      else { sc *= Math.max(0.05, 1 - e.spawnT / 0.9); vis = Math.sin(t * 30) > -0.3; }
    }
    // burning up: flash white, scorch orange → charcoal, shudder, then slump and crumble (fx3d adds fire and ash)
    if (!e.alive) {
      const k = e.deadT, flash = Math.max(0, 1 - k / 0.1), scorch = Math.min(1, Math.max(0, (k - 0.05) / 0.4)), crumble = Math.max(0, (k - 0.55) / 0.6);
      for (const m of o.mats) {
        C.copy(m.userData.base).lerp(C2.set(scorch < 0.5 ? '#ff6a14' : '#2a1d18'), scorch < 0.5 ? scorch * 1.6 : 0.8 + (scorch - 0.5) * 0.4);
        m.color.copy(C).lerp(C2.setRGB(3, 2.8, 2.4), flash);
        m.emissive.set('#ff4a0a'); m.emissiveIntensity = scorch > 0.1 && scorch < 0.9 ? Math.sin(scorch * Math.PI) * 0.6 : 0;
        if (crumble > 0.3) { if (!m.transparent) m.needsUpdate = true; m.transparent = true; m.opacity = (m.userData.op ?? 1) * Math.max(0, 1 - (crumble - 0.3) / 0.7); }
      }
      if (P) P.u.uGlow.value *= 1 - scorch;
      o.body.position.x = k > 0.08 && k < 0.6 ? Math.sin(k * 70) * 0.025 : 0;
      o.yaw.position.y = k < 0.3 ? Math.sin(k / 0.3 * Math.PI) * 0.18 : 0;   // jolts up as the blast hits
      o.body.scale.set(1 + crumble * 0.3, (1 - Math.min(0.1, k * 0.2)) * (1 - crumble * 0.85), 1 + crumble * 0.3);
      if (k > 1.15) vis = false;
    }
    o.root.visible = vis; o.root.scale.setScalar(Math.max(0.0001, sc));
    o.shadow.scale.setScalar(0.6 / Math.max(1, 1 + o.float));
  }

  // ---------- frame ----------
  const bombers = new Map(), enemies = new Map(), out = [];   // out: sparks, smoke and embers the models give off this frame, for fx3d
  // Hand over the models, the bombers' and the enemies' (null: not here yet): whoever stood in for the new ones is rebuilt.
  function use(b, e) {
    const swap = map => { for (const [k, o] of map) { dispose(o); map.delete(k); } };
    if (b !== troupe) { troupe = b; swap(bombers); }
    if (e !== pack) { pack = e; swap(enemies); }
  }
  function update(st, dt) {
    out.length = 0;
    const seenP = new Set(), seenE = new Set();
    for (const p of st.players) {
      let o = bombers.get(p); if (!o || o.pal !== p.pal) { if (o) dispose(o); o = makeBomber(p.pal); bombers.set(p, o); }
      seenP.add(p); poseBomber(o, p, st, dt);
    }
    for (const e of st.enemies) {
      let o = enemies.get(e); if (!o) { o = makeEnemy(e); enemies.set(e, o); }
      seenE.add(e); poseEnemy(o, e, st, dt);
    }
    for (const [p, o] of bombers) if (!seenP.has(p)) { dispose(o); bombers.delete(p); }
    for (const [e, o] of enemies) if (!seenE.has(e)) { dispose(o); enemies.delete(e); }
    return bombers.size + enemies.size > 0;
  }
  // One of each model, for shader warm-up (fx3d compiles them at stage start).
  function samples(pals, defs) {
    const all = [...pals.map(makeBomber), ...defs.map(def => makeEnemy({ def, bob: 0 }))];
    if (troupe) pals.forEach(troupe.warm);   // paint every expression up front
    return { remove: () => all.forEach(o => scene.remove(o.root)), dispose: () => all.forEach(dispose) };
  }
  contact(true);
  return { update, samples, contact, use, out, textures: () => [...(troupe ? troupe.textures() : []), ...(pack ? pack.textures : [])] };
}
