// Les ennemis : des golems de pierre, faits de solides convexes que la Coupe tranche vraiment, au plan exact du trait.
//   caillou   petit, rapide, vient en bande          corbeau   vole, puis plonge
//   brute     quatre mètres, encaisse                colosse   quinze mètres : un géant qui marche sur le village,
//             lance des rochers, et se recolle tant qu'il lui reste un cœur
// Un golem brisé tombe en morceaux ; la tornade et le trou noir emportent ces morceaux.
import * as THREE from 'three';
import { shadowed } from '../air.js';
import { SITES } from '../structures.js';
import { boulder, clip } from './taille.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const KINDS = {
  caillou: { H: 1.9, speed: 3.1, hp: 34, hurt: 1, points: 10, tint: [0.42, 0.4, 0.44] },
  brute: { H: 4.4, speed: 2.3, hp: 130, hurt: 2, points: 40, tint: [0.36, 0.33, 0.36] },
  corbeau: { H: 1.7, speed: 7.5, hp: 20, hurt: 1, points: 20, tint: [0.3, 0.28, 0.38], fly: true },
  colosse: { H: 16, speed: 2.7, hp: 170, hurt: 2, points: 400, tint: [0.4, 0.38, 0.4], boss: true },
};
const THEMES = { pierre: { glow: [1, 0.55, 0.14], tint: [1, 1, 1] }, givre: { glow: [0.3, 0.8, 1], tint: [0.7, 0.95, 1.25] }, lave: { glow: [1, 0.24, 0.05], tint: [0.55, 0.42, 0.42] }, ombre: { glow: [0.7, 0.3, 1], tint: [0.62, 0.55, 0.85] } };

export function createGolems({ air, scene, world, fx, ruin, sons, walker }) {
  const R = Math.random, rnd = fx.rnd, foes = [], debris = [], shots = [], tmp = V(), tmp2 = V(), quat = new THREE.Quaternion(), group = new THREE.Group();
  scene.add(group);
  let hooks = {}, boomed = false, shake = 0;

  // ---- la pierre : peinte comme le reste du village ; la tranche rougeoie ; gelée, elle bleuit ----
  function skin(theme) {
    const own = { uFoe: { value: new THREE.Vector4(0, 0, 0, 0) }, uGlow: { value: new THREE.Vector3(...THEMES[theme].glow) } };
    const m = shadowed(air, {
      key: 'golem', side: THREE.DoubleSide,
      vertexPars: 'attribute vec4 aSkin; varying vec4 vSkin; varying vec3 vP; varying vec3 vWorld; varying vec3 vNw;',
      vertex: `#include <begin_vertex>
  vSkin = aSkin; vP = position * length(modelMatrix[0].xyz); vWorld = (modelMatrix * vec4(position, 1.0)).xyz; vNw = normalize(mat3(modelMatrix) * normal);`,
      fragmentPars: 'uniform vec4 uFoe; uniform vec3 uGlow; varying vec4 vSkin; varying vec3 vP; varying vec3 vWorld; varying vec3 vNw;',
      fragment: /* glsl */ `
  vec3 gN = normalize(vNw); float kind = vSkin.a, big = aNoise3(vP * 1.1 + 3.0), fine = aNoise3(vP * 4.3 + 11.0);
  vec3 gA = vSkin.rgb * (0.72 + 0.36 * big + 0.2 * smoothstep(0.35, 0.7, fine)); vec3 gE = vec3(0.0);
  if (kind < 0.5) {
    float moss = smoothstep(0.35, 0.85, gN.y) * smoothstep(0.38, 0.62, aNoise3(vWorld * 0.0 + vP * 1.7 + 7.0));
    gA = mix(gA, mix(uG4, uG2, fine) * 0.75, moss * 0.8);
    float vein = abs(aNoise3(vP * 0.9 + 21.0) - 0.5), line = 1.0 - smoothstep(0.004, 0.022, vein);
    gE += uGlow * line * (1.5 + 0.9 * sin(uNow * 2.2 + vP.y * 0.8)) * step(0.42, big);
    gA *= 1.0 - 0.45 * (1.0 - smoothstep(0.02, 0.07, vein));
  } else if (kind < 1.5) {
    float hot = aNoise3(vP * 2.4) * 0.7 + fine * 0.3; gA = vSkin.rgb * 0.5; gE += uGlow * (0.35 + 2.2 * smoothstep(0.35, 0.8, hot));
  } else gE += uGlow * (2.6 + 0.8 * sin(uNow * 5.0));
  float ice = uFoe.x * smoothstep(0.0, 0.5, uFoe.x * 1.3 - fine * 0.5);
  gA = mix(gA, vec3(0.55, 0.82, 1.0) * (0.75 + 0.4 * fine), ice * 0.9); gE *= 1.0 - 0.75 * ice; gE += vec3(0.1, 0.3, 0.5) * ice * pow(1.0 - abs(dot(normalize(cameraPosition - vWorld), gN)), 2.0);
  gE += (uGlow * 0.6 + 0.5) * uFoe.y;
  float gS = smoothstep(-0.08, 0.5, dot(gN, uSun)) * outgoingLight.g;
  gl_FragColor = vec4(air(lit(gA, gS, 0.5 + 0.5 * gN.y) + gA * lamps(vWorld) + gE + cutSeam(vWorld), vWorld), 1.0);`,
    });
    const first = m.onBeforeCompile;
    m.onBeforeCompile = (s) => { first(s); Object.assign(s.uniforms, own); };
    m.own = own; return m;
  }
  function mesh(solids, material) {
    let n = 0; for (const s of solids) for (const f of s.faces) n += (f.p.length - 2) * 3;
    const p = new Float32Array(n * 3), q = new Float32Array(n * 3), k = new Float32Array(n * 4); let i = 0;
    for (const s of solids) for (const f of s.faces) for (let t = 1; t + 1 < f.p.length; t++) for (const c of [0, t, t + 1]) {
      const a = f.p[c]; p.set([a[0], a[1], a[2]], i * 3); q.set(f.n, i * 3); k.set([s.tint[0], s.tint[1], s.tint[2], f.cap ? 1 : s.kind], i * 4); i++;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q, 3)); g.setAttribute('aSkin', new THREE.BufferAttribute(k, 4));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material); m.castShadow = m.receiveShadow = true; return m;
  }

  // ---- le corps : chaque membre pend à celui d'avant (mesures pour un golem d'un mètre) ----
  const at = (faces, x, y, z) => { for (const f of faces) f.p = f.p.map((q) => [q[0] + x, q[1] + y, q[2] + z, 9, 9]); return faces; };
  function limbs(kind, tint) {
    const rock = (sx, sy, sz, x = 0, y = 0, z = 0, cuts = 9) => { const k = 0.85 + 0.3 * R(); return { faces: at(boulder(sx, sy, sz, R, cuts), x, y, z), tint: tint.map((c) => c * k), kind: 0 }; };
    const gem = (s, x, y, z) => ({ faces: at(boulder(s, s * 1.2, s, R, 6), x, y, z), tint: [1, 1, 1], kind: 2 });
    if (kind === 'corbeau') return [
      ['torse', null, [0, 0, 0], [rock(0.3, 0.3, 0.75), rock(0.16, 0.1, 0.4, 0, 0.02, -0.5)]],
      ['tête', 'torse', [0, 0.1, 0.4], [rock(0.26, 0.24, 0.3, 0, 0.02, 0.1), rock(0.1, 0.09, 0.3, 0, -0.02, 0.32), gem(0.07, 0.09, 0.08, 0.2), gem(0.07, -0.09, 0.08, 0.2)]],
      ['aileG', 'torse', [0.12, 0.06, 0], [rock(0.62, 0.07, 0.42, 0.34, 0, 0), rock(0.5, 0.05, 0.28, 0.82, 0, -0.06)]],
      ['aileD', 'torse', [-0.12, 0.06, 0], [rock(0.62, 0.07, 0.42, -0.34, 0, 0), rock(0.5, 0.05, 0.28, -0.82, 0, -0.06)]],
    ];
    const chunky = kind === 'caillou' ? 1.25 : 1, big = kind === 'colosse';
    const parts = [
      ['bassin', null, [0, 0.42, 0], [rock(0.3 * chunky, 0.17, 0.24 * chunky)]],
      ['torse', 'bassin', [0, 0.07, 0], [rock(0.36 * chunky, 0.17, 0.27, 0, 0.07, 0), rock(0.52 * chunky, 0.28, 0.34, 0, 0.23, 0.01, 11), gem(0.085, 0, 0.22, 0.175), rock(0.2, 0.17, 0.2, 0.24 * chunky, 0.32, 0), rock(0.2, 0.17, 0.2, -0.24 * chunky, 0.32, 0)]],
      ['tête', 'torse', [0, 0.38, 0.05], [rock(0.21 * chunky, 0.2 * chunky, 0.22 * chunky, 0, 0.07, 0.02), rock(0.19 * chunky, 0.06, 0.1, 0, 0.115 * chunky, 0.1 * chunky), gem(0.036 * chunky, 0.052 * chunky, 0.078, 0.128 * chunky), gem(0.036 * chunky, -0.052 * chunky, 0.078, 0.128 * chunky)]],
    ];
    for (const [s, side] of [['G', 1], ['D', -1]]) parts.push(
      ['bras' + s, 'torse', [side * 0.29 * chunky, 0.3, 0], [rock(0.15, 0.27, 0.16, side * 0.03, -0.11, 0)]],
      ['main' + s, 'bras' + s, [side * 0.04, -0.23, 0], [rock(0.17, 0.25, 0.18, 0, -0.1, 0), rock(0.22, 0.19, 0.23, 0, -0.26, 0.02)]],
      ['cuisse' + s, 'bassin', [side * 0.11 * chunky, -0.05, 0], [rock(0.16, 0.22, 0.17, 0, -0.08, 0)]],
      ['pied' + s, 'cuisse' + s, [0, -0.18, 0], [rock(0.17, 0.2, 0.18, 0, -0.06, 0), rock(0.19, 0.08, 0.28, 0, -0.155, 0.04)]],
    );
    // (le colosse porte sur le dos un bout de prairie : des rochers, des piques)
    if (big) for (let i = 0; i < 4; i++) parts[1][3].push(rock(0.09, 0.2 + 0.1 * R(), 0.09, (i - 1.5) * 0.12, 0.38 + 0.03 * R(), -0.1));
    return parts;
  }

  function spawn(kind, x, z, { theme = 'pierre', hearts = 1, tough = 1 } = {}) {
    const K = KINDS[kind], T = THEMES[theme], material = skin(theme), root = new THREE.Group(), tint = K.tint.map((c, i) => c * T.tint[i]);
    const foe = { kind, K, theme, root, material, x, z, y: K.fly ? 9 + 4 * R() : 0, H: K.H * (K.boss ? 1 : 0.88 + 0.26 * R()), yaw: 0, hp: K.hp * tough, max: K.hp * tough, hearts, full: hearts, state: K.fly ? 'move' : 'rise', t: 0, cold: 0, frozen: 0, root_: 0, flash: 0, phase: R() * 6, shove: V(), hit: 0, wait: 3 + 3 * R(), burn: 0, slam: 0, armour: 0, side: R() < 0.5 ? -1 : 1, parts: [], by: {}, alive: true, last: null };
    for (const [name, parent, pivot, solids] of limbs(kind, tint)) {
      const g = new THREE.Group(), m = mesh(solids, material); g.position.set(...pivot); g.add(m);
      const p = { name, g, m, solids, lost: 0, c: V(), r: 1, parent: parent ? foe.by[parent] : null, bend: V() };
      (p.parent?.g ?? root).add(g); foe.parts.push(p); foe.by[name] = p;
    }
    root.scale.setScalar(foe.H); group.add(root); foes.push(foe); pose(foe, 0); measure(foe);
    if (!K.fly) hole(foe);
    return foe;
  }
  function hole(foe) {
    const g = world.ground(foe.x, foe.z), n = foe.K.boss ? 90 : 14, w = foe.H * 0.3;
    for (let i = 0; i < n; i++) { const a = R() * TAU, s = w * (0.6 + R()); fx.spawn({ kind: 4, x: foe.x + Math.cos(a) * w * R(), y: g + 0.2, z: foe.z + Math.sin(a) * w * R(), vx: Math.cos(a) * s, vy: 3 + (3 + foe.H * 0.6) * R(), vz: Math.sin(a) * s, life: 1.4, size: [0.1 + w * 0.05, 0.1 + w * 0.06], colour: R() < 0.5 ? [0.32, 0.2, 0.1] : [0.3, 0.5, 0.14], grav: -10, spin: rnd(9) }); if (i % 3 === 0) fx.spawn({ kind: 2, x: foe.x + rnd(w), y: g + 0.4, z: foe.z + rnd(w), vx: Math.cos(a) * s * 0.4, vy: 1, vz: Math.sin(a) * s * 0.4, life: 2, size: [w * 0.5, w * 1.6], colour: [0.72, 0.62, 0.48], alpha: 0.35, drag: 1 }); }
    if (foe.K.boss) { shake = 1.6; sons?.play('roar'); }
  }
  const measure = (foe) => { foe.root.updateMatrixWorld(true); for (const p of foe.parts) { const s = p.m.geometry.boundingSphere; p.c.copy(s.center).applyMatrix4(p.m.matrixWorld); p.r = s.radius * foe.H; } };

  function pose(foe, dt) {
    const b = foe.by, w = foe.phase, k = foe.walk ?? 0, s = Math.sin(w), S = foe.slam;
    if (foe.K.fly) {
      const f = Math.sin(foe.phase * 1.4) * 0.75 + 0.15; b.aileG.g.rotation.z = f; b.aileD.g.rotation.z = -f; b.torse.g.rotation.x = foe.dive ? 0.5 : 0.08; b['tête'].g.rotation.x = 0.1;
    } else {
      b.cuisseG.g.rotation.x = s * 0.62 * k; b.cuisseD.g.rotation.x = -s * 0.62 * k; b.piedG.g.rotation.x = Math.max(0, Math.cos(w)) * 0.75 * k; b.piedD.g.rotation.x = Math.max(0, -Math.cos(w)) * 0.75 * k;
      // (S : 0 au repos, 1 bras levés, 2 bras abattus)
      const up = S <= 1 ? S : 1 - (S - 1) * 1.25;
      b.brasG.g.rotation.x = -s * 0.5 * k * (1 - Math.min(1, S)) - 2.75 * up; b.brasD.g.rotation.x = s * 0.5 * k * (1 - Math.min(1, S)) - 2.75 * up; b.brasG.g.rotation.z = 0.14; b.brasD.g.rotation.z = -0.14;
      b.mainG.g.rotation.x = b.mainD.g.rotation.x = -0.28 - 0.3 * up; b.torse.g.rotation.x = 0.1 - 0.28 * up + (S > 1 ? 0.45 * (S - 1) : 0); b.torse.g.rotation.y = s * 0.12 * k; b['tête'].g.rotation.x = 0.05 - 0.1 * up; b['tête'].g.rotation.y = -s * 0.1 * k;
      b.bassin.g.position.y = 0.42 + Math.abs(Math.cos(w)) * 0.025 * k;
    }
    const g = foe.K.fly ? world.ground(foe.x, foe.z) + foe.y : world.ground(foe.x, foe.z), rise = foe.state === 'rise' ? Math.min(1, foe.t / foe.riseFor) : 1;
    foe.root.position.set(foe.x, g - foe.H * 1.05 * (1 - rise * (2 - rise)), foe.z); foe.root.rotation.set(0, foe.yaw, 0);
  }

  // ---- morceaux ----
  function shed(solids, matrix, material, v, spin, home = null, life = 5 + 3 * R()) {
    if (debris.length > 230) drop(debris[0]);
    const m = mesh(solids, material), c = m.geometry.boundingSphere.center.clone();
    m.geometry.translate(-c.x, -c.y, -c.z);
    matrix.decompose(m.position, m.quaternion, m.scale); m.position.copy(c.applyMatrix4(matrix)); group.add(m);
    const d = { m, v: v.clone(), w: V(rnd(spin), rnd(spin), rnd(spin)), r: m.geometry.boundingSphere.radius * m.scale.x, t: 0, life, home, rest: 0, s0: m.scale.x }; debris.push(d); return d;
  }
  function drop(d) { const i = debris.indexOf(d); if (i >= 0) debris.splice(i, 1); group.remove(d.m); d.m.geometry.dispose(); }
  const puff = (p, n, w, c = [0.7, 0.66, 0.6]) => { for (let i = 0; i < n; i++) fx.spawn({ kind: 2, x: p.x + rnd(w), y: p.y + rnd(w * 0.5), z: p.z + rnd(w), vx: rnd(w * 1.5), vy: 0.6 + R() * 1.5, vz: rnd(w * 1.5), life: 1 + R() * 1.4, size: [w * 0.5, w * 1.8], colour: c, alpha: 0.4, drag: 1.2, wind: 0.4 }); };
  function chips(p, glow, n, sp, w) { for (let i = 0; i < n; i++) { const a = R() * TAU, s = sp * (0.3 + R()); fx.spawn({ kind: 1, x: p.x + rnd(w), y: p.y + rnd(w), z: p.z + rnd(w), vx: Math.cos(a) * s, vy: sp * R(), vz: Math.sin(a) * s, life: 0.5 + R(), size: [0.05 + w * 0.02, 0.012], colour: glow, grav: -9, drag: 0.6 }); } }

  /** Il tombe en morceaux. velOf(centre, côté) dit comment part chacun ; plane : { n, d } si c'est un trait qui l'a fait. */
  function shatter(foe, velOf, plane = null, how = '') {
    const boss = foe.K.boss, again = boss && foe.hearts > 1; measure(foe);
    if (how !== 'reste') { sons?.play(boss ? 'slam' : 'crumble'); shake = Math.max(shake, boss ? 1.8 : 0.15); }
    foe.pieces = [];
    for (const p of foe.parts) {
      if (p.lost > 0) continue;
      const halves = plane ? split(p, plane) : null;
      for (const h of halves ?? [{ solids: p.solids, side: plane ? Math.sign(plane.n.dot(p.c) - plane.d) || 1 : 0 }]) {
        const d = shed(h.solids, p.m.matrixWorld, foe.material, velOf(p.c, h.side), boss ? 0.5 : 4, again ? { foe } : null);
        d.icy = foe.frozen > 0; foe.pieces.push(d);
      }
      puff(p.c, boss ? 3 : 1, p.r * 0.7, foe.frozen > 0 ? [0.8, 0.92, 1] : undefined);
    }
    const mid = (foe.by.torse ?? foe.parts[0]).c;
    chips(mid, THEMES[foe.theme].glow, boss ? 160 : 26, boss ? 22 : 8, foe.H * 0.15);
    fx.spawn({ kind: 6, x: mid.x, y: mid.y, z: mid.z, life: boss ? 0.7 : 0.3, size: [foe.H * 0.5, foe.H * 1.8], colour: THEMES[foe.theme].glow, alpha: 0.7 });
    if (foe.frozen > 0) { for (let i = 0; i < 40; i++) fx.spawn({ kind: 3, x: mid.x + rnd(foe.H * 0.3), y: mid.y + rnd(foe.H * 0.3), z: mid.z + rnd(foe.H * 0.3), vx: rnd(7), vy: 2 + 5 * R(), vz: rnd(7), life: 0.8 + R(), size: [0.2, 0.04], colour: [0.8, 0.95, 1], grav: -8 }); hooks.combo?.('glace'); }
    foe.root.visible = false; foe.hearts--;
    if (again) { foe.state = 'broken'; foe.t = 0; foe.frozen = foe.cold = 0; hooks.heart?.(foe); }
    else { foe.alive = false; foe.state = 'dead'; foe.t = 0; for (const p of foe.parts) p.m.geometry.dispose(); group.remove(foe.root); foes.splice(foes.indexOf(foe), 1); hooks.kill?.(foe, mid.clone(), how); }
  }
  /** Les deux moitiés d'un membre de part et d'autre du plan, ou null s'il n'est pas touché. */
  function split(p, { n, d }) {
    const M = p.m.matrixWorld, e = M.elements, nl = V(n.x * e[0] + n.y * e[1] + n.z * e[2], n.x * e[4] + n.y * e[5] + n.z * e[6], n.x * e[8] + n.y * e[9] + n.z * e[10]), l = nl.length(), dl = (d - (n.x * e[12] + n.y * e[13] + n.z * e[14])) / l;
    nl.divideScalar(l); const N = [nl.x, nl.y, nl.z], B = [-nl.x, -nl.y, -nl.z], up = [], down = [];
    for (const s of p.solids) { const a = clip(s.faces, N, dl), b = clip(s.faces, B, -dl); if (a) up.push({ ...s, faces: a }); if (b) down.push({ ...s, faces: b }); }
    return up.length && down.length ? [{ solids: up, side: 1 }, { solids: down, side: -1 }] : null;
  }
  function lose(foe, part, plane, v) {
    // le bout qui tient encore reste ; le reste, et tout ce qui y pendait, tombe
    const keep = Math.sign(-plane.d + plane.n.dot(tmp.setFromMatrixPosition(part.g.matrixWorld))) || 1;
    const fall = (p) => { if (p.lost > 0) return; shed(p.solids, p.m.matrixWorld, foe.material, v, foe.K.boss ? 0.6 : 3); p.lost = 6; p.m.visible = false; for (const c of foe.parts) if (c.parent === p) fall(c); };
    const halves = split(part, plane); if (!halves) return;
    for (const c of foe.parts) if (c.parent === part) fall(c);
    for (const h of halves) if (h.side !== keep) shed(h.solids, part.m.matrixWorld, foe.material, v, 1);
    part.stump?.removeFromParent(); part.stump = mesh(halves.find((h) => h.side === keep).solids, foe.material); part.g.add(part.stump); part.m.visible = false; part.lost = 6;
  }
  function hurt(foe, much, how, from = null) {
    if (!foe.alive || foe.state === 'broken' || foe.state === 'join' || foe.armour > 0) return;
    if (foe.frozen > 0) much *= 3;
    if ((foe.theme === 'lave' && how === 'fire')) much *= 0.25;
    foe.hp -= much; foe.flash = Math.min(1, foe.flash + 0.25 + much / 80);
    if (foe.hp > 0) { if (much > 8) sons?.play('hit'); return; }
    foe.hp = foe.max; const p = from ? from.clone() : V(foe.x, 0, foe.z), k = foe.K.boss ? 0.6 : 1;
    shatter(foe, (c) => { const a = tmp2.copy(c).sub(p).setY(0).normalize(); return V(a.x * (4 + 7 * R()) * k + rnd(2), 3 + 6 * R(), a.z * (4 + 7 * R()) * k + rnd(2)); }, null, how);
  }
  const near = (foe, p) => { let d = 1e9; for (const q of foe.parts) if (q.lost <= 0) d = Math.min(d, q.c.distanceTo(p) - q.r * 0.8); return d; };
  function crumbleShot(s, how) { const i = shots.indexOf(s); if (i < 0) return; shots.splice(i, 1); const M = s.m.matrixWorld; for (const N of [1, -1]) { const a = clip(s.solids[0].faces, [N, 0, 0], 0); if (a) shed([{ ...s.solids[0], faces: a }], M, s.material, V(s.v.x * 0.3 + N * 4, 3 + 3 * R(), s.v.z * 0.3 + rnd(3)), 3); } group.remove(s.m); s.m.geometry.dispose(); puff(s.m.position, 6, s.r); sons?.play('crumble'); hooks.parry?.(s, how); }

  const api = {
    list: foes, debris, shots, group, KINDS, spawn, set hooks(h) { hooks = h; },
    get count() { return foes.length; }, get boss() { return foes.find((f) => f.K.boss) ?? null; }, get shake() { return shake; },
    clear() { for (const f of [...foes]) { group.remove(f.root); for (const p of f.parts) p.m.geometry.dispose(); } foes.length = 0; while (debris.length) drop(debris[0]); for (const s of shots) group.remove(s.m); shots.length = 0; },
    /** Ce que montre un rayon : le golem ou le rocher le plus proche. Un peu plus large que nature, pour une main qui tremble. */
    ray(o, dir, max) {
      let best = null, dist = max + 0.01;
      const test = (c, r, foe) => { const s = tmp.copy(c).sub(o).dot(dir); if (s < 1) return; const off = tmp.copy(o).addScaledVector(dir, s).distanceTo(c), rr = r * 0.9 + s * 0.011; if (off < rr) { const d = Math.max(0.5, s - r * 0.7); if (d < dist) { dist = d; best = { dist: d, foe, point: V().copy(c).lerp(tmp, 0.35) }; } } };
      for (const f of foes) if (f.root.visible) for (const p of f.parts) if (p.lost <= 0) test(p.c, p.r, f);
      for (const s of shots) test(s.m.position, s.r * 1.3, null);
      return best;
    },
    touches(p, r) { for (const s of shots) if (s.m.position.distanceTo(p) < s.r + r + 0.5) return true; return foes.some((f) => f.root.visible && f.state !== 'broken' && near(f, p) < r); },
    blast(p, r, much, how) {
      for (const s of [...shots]) if (s.m.position.distanceTo(p) < r + s.r) crumbleShot(s, how);
      for (const f of [...foes]) { if (!f.root.visible) continue; const d = Math.max(0, near(f, p)); if (d < r) hurt(f, much * (1 - 0.6 * d / r), how, p); }
      for (const d of debris) { const g = d.m.position.distanceTo(p); if (g < r * 1.4 && !d.home) { d.v.addScaledVector(tmp.copy(d.m.position).sub(p).normalize(), 14 * (1 - g / (r * 1.4))); d.v.y += 3; d.rest = 0; } }
    },
    chill(p, r, dt) { for (const f of foes) { if (f.theme === 'givre' || near(f, tmp.copy(p).setY(p.y + 0.5)) > r) continue; f.cold = Math.min(1, f.cold + dt * (f.K.boss ? 0.28 : 1.1)); if (f.cold >= 1 && f.frozen <= 0) { f.frozen = f.K.boss ? 3.5 : 6; sons?.play('gem'); } } },
    root(p, r, dt) { for (const f of foes) if (!f.K.fly && Math.hypot(f.x - p.x, f.z - p.z) < r + f.H * 0.2) f.root_ = 1.5; },
    gust(g, fade, dt) {
      for (const f of foes) { const dx = f.x - g.x, dz = f.z - g.z, along = dx * g.dx + dz * g.dz, off = Math.abs(dx * g.dz - dz * g.dx); if (Math.abs(along) > 4 || off > g.wide + 1) continue; const k = (f.K.boss ? 5 : f.kind === 'brute' ? 34 : 85) * fade * dt; f.shove.x += g.dx * k; f.shove.z += g.dz * k; if (f.K.fly) hurt(f, 90 * dt, 'wind'); f.dive = false; }
      for (const s of shots) { const dx = s.m.position.x - g.x, dz = s.m.position.z - g.z; if (!s.back && Math.hypot(dx, dz) < g.wide + 3) { s.back = true; const b = s.from?.alive ? s.from.by.torse.c : tmp.set(g.x + g.dx * 40, 3, g.z + g.dz * 40), T = 1.1; s.v.set((b.x - s.m.position.x) / T, (b.y - s.m.position.y) / T + 0.5 * 9 * T, (b.z - s.m.position.z) / T); hooks.combo?.('retour'); } }
      for (const d of debris) if (Math.hypot(d.m.position.x - g.x, d.m.position.z - g.z) < g.wide && !d.home) { d.v.x += g.dx * 60 * dt; d.v.z += g.dz * 60 * dt; d.v.y += 12 * dt; d.rest = 0; }
    },
    /** Le trait : tout ce qu'il croise est tranché au plan exact. Dit combien de golems il a touchés. */
    cut({ eye, n, e1, e2, theta, reach, slide }) {
      const plane = { n: n.clone(), d: n.dot(eye) }; let got = 0;
      const inside = (c, r) => { const v = tmp2.copy(c).sub(eye), far = v.length(), a = Math.atan2(v.dot(e2), v.dot(e1)), m = r / Math.max(1, far) + 0.03; return far < reach && a > -m && a < theta + m && Math.abs(n.dot(c) - plane.d) < r; };
      for (const s of [...shots]) if (inside(s.m.position, s.r * 1.2)) { got++; crumbleShot(s, 'cut'); }
      for (const d of [...debris]) if (d.r > 0.5 && !d.home && inside(d.m.position, d.r)) { d.v.y += 4; d.v.addScaledVector(slide, 3); d.rest = 0; }
      for (const f of [...foes]) {
        if (!f.root.visible || f.armour > 0) continue;
        measure(f); const hit = f.parts.filter((p) => p.lost <= 0 && inside(p.c, p.r)); if (!hit.length) continue;
        const boss = f.K.boss, names = hit.map((p) => p.name), core = names.some((x) => x === 'torse' || x === 'bassin') || (!boss && names.some((x) => !/bras|main/.test(x)));
        const push = V(slide.x, 0, slide.z).normalize().multiplyScalar(boss ? 4.5 : 3.5);
        got++;
        if (core) { f.hp = f.max; shatter(f, (c, side) => (side > 0 ? V(push.x + rnd(0.4), 4.2 + rnd(0.5), push.z + rnd(0.4)) : V(-push.x * 0.25, 0.4, -push.z * 0.25)), plane, 'cut'); }
        else { for (const p of hit) if (p.lost <= 0) lose(f, p, plane, V(push.x, 3.4, push.z)); hurt(f, boss ? 55 : 24, 'cut', eye); }
      }
      return got;
    },
    /** La lame céleste : tout ce qui est sous elle, sur toute sa longueur. */
    line(from, way, long, wide, much) { const dx = Math.sin(way), dz = Math.cos(way); for (const f of [...foes]) { const ex = f.x - from.x, ez = f.z - from.z, a = ex * dx + ez * dz; if (a > 0 && a < long && Math.abs(ex * dz - ez * dx) < wide + f.H * 0.25) { f.armour = 0; hurt(f, much, 'blade', from); } } },
    update(dt, { twister, hole: hole_, blast, back = 0, fire }) {
      shake = Math.max(0, shake - (dt + 0.004) * 1.7);
      if (blast.phase === 'boom' && !boomed) api.blast(blast.centre, 19, 210, 'explosion'); boomed = blast.phase === 'boom';
      const P = walker.feet, spin = twister.down ? twister : null, pull = hole_.open || hole_.closing > 0 ? hole_ : null;
      for (const f of [...foes]) {
        if (!f.alive) continue;
        const K = f.K, boss = K.boss; f.t += dt; f.flash = Math.max(0, f.flash - dt * 3); f.armour = Math.max(0, f.armour - dt);
        f.riseFor = boss ? 3.2 : 1.1;
        if (f.frozen > 0) { f.frozen -= dt; if (f.frozen <= 0) f.cold = 0; } else f.cold = Math.max(0, f.cold - dt * 0.12);
        f.root_ = Math.max(0, f.root_ - dt);
        f.material.own.uFoe.value.set(f.frozen > 0 ? 1 : f.cold * 0.8, f.flash + (f.armour > 0 ? 0.35 * f.armour : 0), 0, 0);
        for (const p of f.parts) if (p.lost > 0) { p.lost -= dt; if (p.lost <= 0) { p.stump?.removeFromParent(); p.stump?.geometry.dispose(); p.stump = null; p.m.visible = true; f.flash = 1; } }
        const slow = f.frozen > 0 ? 0 : (1 - 0.7 * f.cold) * (f.root_ > 0 ? 0.12 : 1), go = dt * slow;
        let dx = P.x - f.x, dz = P.z - f.z; const far = Math.hypot(dx, dz) || 1; dx /= far; dz /= far;
        if (back > 0) { if (f.state !== 'broken' && f.state !== 'join') { f.x -= dx * K.speed * back * 1.6; f.z -= dz * K.speed * back * 1.6; f.phase -= back * 6; f.walk = 1; } }
        else if (f.state === 'broken') { if (f.t > 2.6) { f.state = 'join'; f.t = 0; f.hp = f.max; sons?.play('blade'); f.pieces.forEach((d) => { d.from = d.m.position.clone(); d.fromQ = d.m.quaternion.clone(); d.joining = true; }); } }
        else if (f.state === 'join') {
          // (il se recolle : chaque bloc revient à sa place, tiré par ce qui lui reste de cœurs)
          const u = clamp(f.t / 1.7, 0, 1), e = u * u * (3 - 2 * u), c = tmp2.set(f.x, world.ground(f.x, f.z) + f.H * 0.55, f.z);
          for (const d of f.pieces) if (d.from) { const a = d.r * 7 + u * 5; d.m.position.lerpVectors(d.from, c, e).add(tmp.set(Math.cos(a) * f.H * 0.3 * Math.sin(u * Math.PI), Math.sin(u * Math.PI) * f.H * 0.16, Math.sin(a) * f.H * 0.3 * Math.sin(u * Math.PI))); d.m.rotateY(dt * 4); if (R() < dt * 20) fx.spawn({ kind: 7, x: d.m.position.x, y: d.m.position.y, z: d.m.position.z, life: 0.8, size: [0.7, 0.3], colour: THEMES[f.theme].glow }); }
          if (u >= 1) { for (const d of f.pieces) drop(d); f.pieces = []; for (const p of f.parts) { p.lost = 0; p.stump?.removeFromParent(); p.stump = null; p.m.visible = true; } f.root.visible = true; f.state = 'move'; f.t = 0; f.armour = 1.6; f.flash = 1; f.wait = 2; shake = 1.4; sons?.play('roar'); chips(c, THEMES[f.theme].glow, 120, 20, f.H * 0.2); fx.spawn({ kind: 6, x: c.x, y: c.y, z: c.z, life: 0.6, size: [f.H, f.H * 2.4], colour: THEMES[f.theme].glow, alpha: 0.8 }); }
          continue;
        } else if (f.state === 'rise') { if (f.t > f.riseFor) { f.state = 'move'; f.t = 0; } if (boss && R() < dt * 20) hole2(f); }
        else if (K.fly) {
          // le corbeau : il tourne au-dessus, puis plonge
          f.phase += go * 9; const want = f.dive ? 1.4 : 7 + 2 * Math.sin(f.phase * 0.13);
          f.y += (want - f.y) * Math.min(1, go * (f.dive ? 1.9 : 0.8));
          if (!f.dive && far < 24) { const a = f.side; const sx = -dz * a, sz = dx * a; f.x += (sx * 0.9 + dx * (far > 18 ? 0.5 : -0.2)) * K.speed * 0.7 * go; f.z += (sz * 0.9 + dz * (far > 18 ? 0.5 : -0.2)) * K.speed * 0.7 * go; f.wait -= go; f.yaw = Math.atan2(sx, sz); if (f.wait < 0) { f.dive = true; f.wait = 4 + 3 * R(); } }
          else { f.x += dx * K.speed * (f.dive ? 1.35 : 1) * go; f.z += dz * K.speed * (f.dive ? 1.35 : 1) * go; f.yaw = Math.atan2(dx, dz); if (f.dive && far < 2.2) { f.dive = false; f.y = 4; f.shove.set(-dx * 16, 0, -dz * 16); hooks.hurt?.(K.hurt, f); } }
        } else {
          f.yaw += Math.atan2(Math.sin(Math.atan2(dx, dz) - f.yaw), Math.cos(Math.atan2(dx, dz) - f.yaw)) * Math.min(1, go * 3);
          const reach = boss ? 14 : 1.5 + f.H * 0.42;
          if (f.state === 'slam') {
            // (il lève les bras, on a le temps de le voir venir, et il les abat)
            const wind = boss ? 1.5 : 0.75; f.slam = f.t < wind ? Math.min(1, f.t / (wind * 0.7)) : Math.min(2, 1 + (f.t - wind) / 0.16); f.walk = 0;
            if (f.frozen > 0) f.t -= dt;
            if (f.slam >= 2 && !f.landed) { f.landed = true; const hx = f.x + Math.sin(f.yaw) * f.H * 0.55, hz = f.z + Math.cos(f.yaw) * f.H * 0.55, g = world.ground(hx, hz); puff(tmp.set(hx, g + 0.3, hz).clone(), boss ? 24 : 5, f.H * 0.16); shake = Math.max(shake, boss ? 2 : 0.3); sons?.play(boss ? 'slam' : 'hit'); if (boss) { ruin?.blast(V(hx, g + 1, hz), 6, 1.6); if (world.digs && g > world.water + 0.2) world.dig(hx, hz, 3.4, 1.1); } if (far < reach + 2.5) hooks.hurt?.(K.hurt, f); }
            if (f.slam >= 2 && f.t > wind + 0.9) { f.state = 'move'; f.slam = 0; f.landed = false; f.t = 0; f.wait = 3; if (!boss) f.shove.set(-dx * 7, 0, -dz * 7); else f.rest = 2.4; }
          } else if (f.state === 'throw') {
            f.walk = 0; f.slam = f.t < 1 ? f.t : Math.min(2, 1 + (f.t - 1) / 0.2);
            if (f.frozen > 0) f.t -= dt;
            if (f.slam >= 1.4 && !f.landed) { f.landed = true; hurl(f); }
            if (f.t > 1.9) { f.state = 'move'; f.slam = 0; f.landed = false; f.wait = 5.5 + 2 * R(); f.t = 0; }
          } else {
            f.rest = Math.max(0, (f.rest ?? 0) - go);
            if (far < reach) { f.walk = Math.max(0, (f.walk ?? 0) - go * 4); if (f.rest <= 0 && slow > 0.1) { f.state = 'slam'; f.t = 0; } }
            else {
              // il vient, contourne ce qui est construit (sauf le colosse, qui passe à travers), et ses voisins
              let sx = dx, sz = dz;
              if (!boss) {
                for (const k in SITES) { const [bx, bz] = SITES[k], ex = f.x - bx, ez = f.z - bz, d = Math.hypot(ex, ez), r = k === 'abbey' ? 13 : k === 'cottage' ? 11 : 8; if (d < r) { sx += (ex / d) * (1 - d / r) * 4 + (-ez / d) * f.side * 1.2; sz += (ez / d) * (1 - d / r) * 4 + (ex / d) * f.side * 1.2; } }
                for (const c of world.colliders) { if (c.tree?.down) continue; const ex = f.x - c.x, ez = f.z - c.z, d = Math.hypot(ex, ez), r = c.r + f.H * 0.4 + 0.4; if (d < r && d > 0.01) { sx += (ex / d) * 2.4 * (1 - d / r) + (-ez / d) * f.side; sz += (ez / d) * 2.4 * (1 - d / r) + (ex / d) * f.side; } }
                for (const o of foes) if (o !== f && !o.K.fly) { const ex = f.x - o.x, ez = f.z - o.z, d = Math.hypot(ex, ez), r = (f.H + o.H) * 0.42; if (d < r && d > 0.01) { sx += (ex / d) * 1.4 * (1 - d / r); sz += (ez / d) * 1.4 * (1 - d / r); } }
              }
              const l = Math.hypot(sx, sz) || 1, sp = K.speed * go; f.x += (sx / l) * sp; f.z += (sz / l) * sp; f.walk = Math.min(1, (f.walk ?? 0) + dt * 3); const was = Math.floor(f.phase / Math.PI); f.phase += sp / (f.H * 0.165);
              if (boss && Math.floor(f.phase / Math.PI) !== was) stomp(f, far);
              if (boss) { f.wait -= go; if (f.wait < 0 && far > 20 && far < 75) { f.state = 'throw'; f.t = 0; } }
            }
          }
        }
        f.x += f.shove.x * dt; f.z += f.shove.z * dt; f.shove.multiplyScalar(Math.exp(-dt * 2.6));
        // le feu au sol, la tornade, le trou noir
        f.burn -= dt; if (f.burn < 0) { f.burn = 0.3; if (!K.fly && f.theme !== 'lave' && fire.near(f.x, f.z, 0.8 + f.H * 0.12) > 1) hurt(f, boss ? 5 : 8, 'fire'); }
        if (f.alive && f.root.visible && spin) { const d = Math.hypot(f.x - spin.base.x, f.z - spin.base.z); if (boss) { if (d < 9) hurt(f, (18 + 22 * spin.fire) * dt, 'tornado'); } else if (d < 6.5) { hurt(f, 1e4, 'tornado'); } else if (d < 14) { f.shove.x += ((spin.base.x - f.x) / d) * 26 * dt; f.shove.z += ((spin.base.z - f.z) / d) * 26 * dt; } }
        if (f.alive && f.root.visible && pull) { const d = Math.hypot(f.x - pull.ground.x, f.z - pull.ground.z); if (boss) { if (d < 15) hurt(f, 34 * dt, 'hole'); } else if (d < 4) hurt(f, 1e4, 'hole'); else if (d < 24) { f.shove.x += ((pull.ground.x - f.x) / d) * 60 * dt; f.shove.z += ((pull.ground.z - f.z) / d) * 60 * dt; if (K.fly) f.y += (3 - f.y) * dt * 2; } }
        if (f.alive && f.state !== 'broken') { pose(f, dt); measure(f); }
      }
      // ---- les rochers lancés ----
      for (const s of [...shots]) {
        s.t += dt; if (back > 0) { s.m.position.addScaledVector(s.v, -back); continue; }
        s.v.y -= 9 * dt; s.m.position.addScaledVector(s.v, dt); s.m.rotateX(dt * 2.4); s.m.rotateY(dt * 1.3);
        if (R() < dt * 30) fx.spawn({ kind: 2, x: s.m.position.x, y: s.m.position.y, z: s.m.position.z, life: 0.9, size: [s.r * 0.6, s.r * 1.4], colour: [0.6, 0.55, 0.5], alpha: 0.3 });
        s.m.updateMatrixWorld(); const p = s.m.position;
        if (s.back && s.from?.alive && s.from.root.visible && near(s.from, p) < s.r + 1) { const f = s.from; crumbleShot(s, 'back'); hurt(f, 95, 'retour', p); continue; }
        if (spin && Math.hypot(p.x - spin.base.x, p.z - spin.base.z) < 6) { crumbleShot(s, 'tornado'); continue; }
        if (!s.back && Math.hypot(p.x - P.x, p.z - P.z) < s.r + 1 && p.y < P.y + 3) { crumbleShot(s, 'player'); hooks.hurt?.(1, null); continue; }
        if (p.y < world.ground(p.x, p.z) + s.r * 0.4 || s.t > 6) { ruin?.blast(p.clone(), 3, 1); crumbleShot(s, 'ground'); }
      }
      // ---- les morceaux ----
      for (const d of [...debris]) {
        if (d.joining) continue; d.t += dt; const p = d.m.position, v = d.v;
        if (spin) { const ex = p.x - spin.base.x, ez = p.z - spin.base.z, r = Math.hypot(ex, ez) || 1; if (r < 13 && p.y < spin.base.y + 30 && !d.home) { const k = Math.min(1, dt * 5), R0 = 3 + (p.y - spin.base.y) * 0.32; v.x += ((-ez / r) * 17 + (ex / r) * (R0 - r) * 2 - v.x) * k; v.z += ((ex / r) * 17 + (ez / r) * (R0 - r) * 2 - v.z) * k; v.y += (9 - v.y) * k; d.rest = 0; d.t = Math.min(d.t, d.life - 1.5); } }
        if (pull && !d.home) { tmp.copy(pull.centre).sub(p); const r = tmp.length(); if (r < 1.8) { drop(d); continue; } if (r < 26) { v.addScaledVector(tmp, (110 * dt) / r / (1 + r * 0.08)); v.multiplyScalar(Math.exp(-dt * 0.9)); d.rest = 0; d.t = Math.min(d.t, d.life - 1.5); } }
        if (!d.home && d.t > d.life) { const k = 1 - (d.t - d.life) / 0.8; if (k <= 0) { drop(d); continue; } d.m.scale.setScalar(d.s0 * k); }
        if (d.rest > 0.4) continue;
        v.y -= 12.5 * dt; p.addScaledVector(v, dt);
        const wl = d.w.length(); if (wl > 0.01) d.m.quaternion.premultiply(quat.setFromAxisAngle(tmp.copy(d.w).divideScalar(wl), wl * dt));
        const g = world.ground(p.x, p.z) + d.r * 0.48;
        if (p.y < g) { p.y = g; if (v.y < -3) { puff(p.clone(), d.r > 1.5 ? 6 : 1, d.r); if (d.r > 1.2) { shake = Math.max(shake, Math.min(1.2, d.r * 0.25)); sons?.play('step', 1); } } v.y = Math.abs(v.y) > 1.6 ? -v.y * 0.28 : 0; v.x *= Math.exp(-dt * 7) * 0.8; v.z *= Math.exp(-dt * 7) * 0.8; d.w.multiplyScalar(0.72); d.rest = v.lengthSq() < 0.3 ? d.rest + dt : 0; }
      }
    },
  };
  function hole2(f) { const w = f.H * 0.3, g = world.ground(f.x, f.z), a = R() * TAU; fx.spawn({ kind: 2, x: f.x + Math.cos(a) * w, y: g + 0.4, z: f.z + Math.sin(a) * w, vx: Math.cos(a) * 3, vy: 1.4, vz: Math.sin(a) * 3, life: 2, size: [w * 0.4, w * 1.3], colour: [0.7, 0.6, 0.46], alpha: 0.4, drag: 0.8 }); shake = Math.max(shake, 0.4); }
  function stomp(f, far) {
    const foot = Math.floor(f.phase / Math.PI) % 2 ? f.by.piedG : f.by.piedD, p = foot.c.clone(), g = world.ground(p.x, p.z), k = clamp(1.25 - far / 80, 0.25, 1);
    shake = Math.max(shake, 0.75 * k); sons?.play('step', k); puff(V(p.x, g + 0.3, p.z), 7, 1.6);
    const built = Object.values(SITES).some(([x, z]) => Math.hypot(p.x - x, p.z - z) < 15), wood = world.trees.some((t, i) => i && !t.down && Math.hypot(t.x - p.x, t.z - p.z) < 5);
    if (built || wood) ruin?.blast(V(p.x, g + 2.5, p.z), 5.2, 1.5);
  }
  function hurl(f) {
    const p = f.by.mainG.c.clone().add(f.by.mainD.c).multiplyScalar(0.5), P = walker.feet, T = clamp(Math.hypot(P.x - p.x, P.z - p.z) / 21, 1.7, 3), r = 1.25;
    const solids = [{ faces: at(boulder(r * 2, r * 1.8, r * 2, R, 11), 0, 0, 0), tint: f.K.tint, kind: 0 }], m = mesh(solids, f.material); m.position.copy(p); m.updateMatrixWorld(); group.add(m);
    shots.push({ m, solids, material: f.material, r, t: 0, from: f, back: false, v: V((P.x - p.x) / T, (P.y + 1.2 - p.y) / T + 0.5 * 9 * T, (P.z - p.z) / T) }); sons?.play('throw'); hooks.warn?.();
  }
  return api;
}
