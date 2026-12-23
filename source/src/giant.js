// The Colossus: a giant written in light behind whoever casts it, who does as they do.
//
// Held, he is written up out of the ground behind you, your own shape many times your size, his arms going up as
// yours do, and a staff of light as long as a tower comes to be between his hands. He turns as you turn. Let go, he
// brings it down the way you face, and where its head lands the ground is broken: a hole, and a rent running on
// from it, the earth of both thrown up, and whatever stood under the staff's length crushed. Then he goes as he
// came, from the ground up.
//
// While he stands the eye is taken back and up behind him, so that he, you and what is struck are all in it.
import * as THREE from 'three';
import { AIR, GROUND } from './air.js';

const V = () => new THREE.Vector3();
/** His size (yours, so many times); how far behind you he stands; his staff's length, and how much of it is behind his hands (m). */
const SCALE = 14, BACK = 3, LONG = 33, BUTT = 5;
/** Seconds: to write him; for the staff to come down; that he stands after; and how long before he is done he begins to go. */
const RISE = 1.3, SWING = 0.4, AFTER = 2.4, GO = 1.5;
/** How the staff stands before the blow: degrees up from level, past upright. */
const RAISED = 112;

export function createGiant({ air, world, scene, fx, ruin, wizards, heard }) {
  const U = air.uniforms, figure = wizards?.giant?.(SCALE) ?? null, B = figure?.moment ?? { low: 0.25, high: 1.05, to: 2.25 };
  const tall = 1.8 * SCALE;

  // ---- his staff: a line of light from its foot to its head, always turned to the eye; and the sweep of it as it comes down ----
  const SEG = 24, sp = [], si = [];
  for (let i = 0; i <= SEG; i++) sp.push(i / SEG, -1, 0, i / SEG, 1, 0);
  for (let i = 0; i < SEG; i++) { const a = i * 2; si.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setIndex(si);
  const own = { uA: { value: V() }, uB: { value: V() }, uPower: { value: 0 }, uShown: { value: 1 } };
  const shaft = new THREE.Mesh(sg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { ...Object.fromEntries(Object.keys(U).map((k) => [k, U[k]])), ...own },
    vertexShader: AIR + /* glsl */ `
      uniform vec3 uA; uniform vec3 uB; varying vec2 vUv;
      void main() {
        float t = position.x; vec3 p = mix(uA, uB, t), along = normalize(uB - uA), across = normalize(cross(along, cameraPosition - p) + vec3(0.0, 1e-5, 0.0));
        // (broadest at its head, where it is a great knot of light)
        float wide = 0.85 + 1.6 * smoothstep(0.86, 0.97, t) * (1.0 - smoothstep(0.97, 1.0, t));
        p += across * position.y * wide;
        vUv = vec2(position.y, t);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: AIR + GROUND + /* glsl */ `
      uniform float uPower; uniform float uShown; varying vec2 vUv;
      void main() {
        float u = abs(vUv.x), v = vUv.y;
        // (it comes to be from his hands outward, both ways)
        if (abs(v - ${(BUTT / LONG).toFixed(3)}) > uShown) discard;
        float heart = 1.0 - smoothstep(0.1, 0.19, u), glow = exp(-u * u * 9.0);
        // runes written along it, and beads of light that run to its head
        float g = v * ${(LONG / 1.5).toFixed(1)}, id = floor(aHash(vec2(floor(g), 3.0)) * 31.99);
        float rune = u < 0.34 ? 0.0 : texture2D(tRunes, (vec2(mod(id, 8.0), 3.0 - floor(id / 8.0)) + vec2(fract(g), fract((u - 0.34) * 2.3))) / vec2(8.0, 4.0)).r * step(u, 0.77);
        float bead = pow(0.5 + 0.5 * sin(v * 60.0 - uNow * 22.0), 12.0);
        vec3 gold = vec3(1.0, 0.6, 0.13), pale = vec3(1.0, 0.92, 0.66);
        float light = max(max(heart, glow * 0.75), rune * 0.9), shade = (1.0 - smoothstep(0.42, 0.62, u)) * 0.55;
        vec3 c = mix(gold * 1.2, pale * (2.0 + 1.6 * bead), heart);
        c = mix(vec3(0.11, 0.06, 0.15), c, clamp(light * 1.6, 0.0, 1.0));
        float ends = smoothstep(0.0, 0.03, v) * (1.0 - smoothstep(0.985, 1.0, v));
        gl_FragColor = vec4(c, max(light, shade) * ends * clamp(uPower, 0.0, 1.0));
      }`,
  }));
  shaft.frustumCulled = false; shaft.renderOrder = 33; shaft.visible = false;
  // (the sweep: the sheet of air the staff has just come down through, from where it was a moment ago to where it is)
  const FAN = 18, fanPos = new Float32Array((FAN + 1) * 2 * 3), fanUv = new Float32Array((FAN + 1) * 2 * 2), fi = [];
  for (let i = 0; i <= FAN; i++) { fanUv.set([i / FAN, 0, i / FAN, 1], i * 4); if (i < FAN) { const a = i * 2; fi.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.BufferAttribute(fanPos, 3)); fg.setAttribute('uv', new THREE.BufferAttribute(fanUv, 2)); fg.setIndex(fi);
  const fanOwn = { uPower: { value: 0 } };
  const fan = new THREE.Mesh(fg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...Object.fromEntries(Object.keys(U).map((k) => [k, U[k]])), ...fanOwn },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: AIR + /* glsl */ `
      uniform float uPower; varying vec2 vUv;
      void main() {
        // (brightest where the staff is now and toward its head; streaked along the way it went)
        float lead = pow(max(vUv.x, 0.0), 2.6), out_ = smoothstep(0.05, 1.0, vUv.y);
        float streak = 0.5 + 0.5 * smoothstep(0.3, 0.7, aNoise(vec2(vUv.y * 30.0, vUv.x * 1.2 + uNow * 0.4)));
        vec3 c = mix(vec3(1.0, 0.58, 0.14), vec3(1.0, 0.93, 0.7) * 1.6, lead * lead);
        gl_FragColor = vec4(c, clamp(lead * out_ * streak * (1.0 - smoothstep(0.93, 1.0, vUv.y)) * 0.8 * uPower, 0.0, 1.0));
      }`,
  }));
  fan.frustumCulled = false; fan.renderOrder = 32; fan.visible = false;
  scene.add(shaft, fan);

  // ---- where it lands, worked out once: where his hands are (ahead of his feet, and above them) when the blow is struck ----
  const hands = V(), tmp = V(), fwd = V(), right = V(), tip = V(), foot = V(), dirv = V();
  let handsEnd = [0.35 * SCALE, 1.2 * SCALE];
  if (figure) { figure.set({ x: 0, y: 0, z: 0, yaw: 0, t: B.high + 0.5, rise: 1e3 }); figure.hands(hands); handsEnd = [hands.z, hands.y]; figure.body.visible = false; }

  let phase = 'idle', t = 0, charge = 0, yaw = 0, cool = 0, hit = false, since = 9, shakeNow = 0, slow = 0, viewK = 0, swungFrom = RAISED, kickNow = 0, shockR = 0, shockOn = false;
  const base = V(), aim = V(), mark = V(), view = { k: 0, eye: V(), target: V() }, trail = [];
  // (how far behind him, how far to his right, and how high: from his quarter first, where the staff is seen to come down, then from further round or higher)
  const SIDES = [[19, 22, 9], [19, -22, 9], [26, 15, 12], [26, -15, 12], [10, 30, 11], [10, -30, 11], [30, 8, 16], [30, -8, 16], [38, 0, 22]], want3 = V();
  let side = null, sideYaw = 99;
  const ahead = () => fwd.set(Math.sin(yaw), 0, Math.cos(yaw));
  /** Where the staff's head will land, as he now stands: as far ahead of his hands as it reaches down to the ground there. */
  function land(out) {
    ahead();
    const hx = base.x + fwd.x * handsEnd[0], hz = base.z + fwd.z * handsEnd[0], hy = base.y + handsEnd[1], reach = LONG - BUTT;
    let far = Math.sqrt(Math.max(1, reach * reach - handsEnd[1] * handsEnd[1]));
    for (let k = 0; k < 4; k++) { const gy = Math.max(world.ground(hx + fwd.x * far, hz + fwd.z * far), world.water), drop = hy - gy; far = Math.sqrt(Math.max(1, reach * reach - drop * drop)); }
    return out.set(hx + fwd.x * far, Math.max(world.ground(hx + fwd.x * far, hz + fwd.z * far), world.water), hz + fwd.z * far);
  }

  function strike() {
    hit = true; since = 0; shakeNow = 2.6; slow = 0.16; shockR = 0; shockOn = true;
    mark.copy(tip); mark.y = Math.max(world.ground(tip.x, tip.z), world.water);
    const wet = world.ground(mark.x, mark.z) < world.water;
    heard?.('giant', { what: 'hit', p: mark, from: hands, way: yaw });
    // what stood under the length of it is crushed, from his hands to its head
    if (ruin) {
      for (let d = 6; d < LONG - BUTT - 3; d += 4) { tmp.copy(hands).addScaledVector(dirv, d); const g = world.ground(tmp.x, tmp.z); if (tmp.y - g < 15) ruin.blast(tmp.setY(Math.max(g + 1, tmp.y - 2)), 5.5, 1.9); }
      ruin.blast(tmp.copy(mark).setY(mark.y + 1), 15, 3.2);
    }
    // the ground: a hole where its head came down, and a rent running on from it the way it was struck
    if (world.digs && !wet) {
      world.dig(mark.x, mark.z, 5.2, 2.3);
      const line = [], s0 = mark.x * 0.31 + mark.z * 0.17;
      for (let d = 3.5; d <= 30; d += 1.5) { const w = Math.sin(d * 0.45 + s0) * 0.9 + Math.sin(d * 1.3 + s0 * 2) * 0.35, x = mark.x + fwd.x * d + fwd.z * w, z = mark.z + fwd.z * d - fwd.x * w; if (world.ground(x, z) < world.water + 0.3) break; line.push([x, z]); }
      if (line.length > 1) world.gash(line, 1.25, 1.5);
      ruin?.heave?.(mark.x, mark.z, 5.2, { sods: 16, clods: 34, power: 0.95 });
      for (let i = 1; i < line.length; i += 2) { ruin?.heave?.(line[i][0], line[i][1], 1.3, { sods: 1, clods: 2, power: 0.65 }); if (i % 4 === 1) ruin?.blast(tmp.set(line[i][0], world.ground(line[i][0], line[i][1]) + 0.6, line[i][1]), 4.2, 1.3); }
      for (const [x, z] of line) for (let q = 0; q < 4; q++) fx.spawn({ kind: 4, x: x + fx.rnd(0.8), y: world.ground(x, z) + 0.3, z: z + fx.rnd(0.8), vx: fx.rnd(5), vy: 5 + 9 * Math.random(), vz: fx.rnd(5), life: 1.4 + Math.random(), size: [0.1, 0.12], colour: Math.random() < 0.5 ? [0.32, 0.2, 0.1] : [0.16, 0.1, 0.06], grav: -14, drag: 0.4, rot: Math.random() * 6.283, spin: fx.rnd(10) });
    }
    world.mark(mark.x, mark.z, 9, 1, -1);
    // light, dust and earth out of the place
    fx.spawn({ kind: 6, x: mark.x, y: mark.y + 3, z: mark.z, life: 0.45, size: [14, 60], colour: [1, 0.9, 0.65], alpha: 1.1 });
    fx.spawn({ kind: 6, x: mark.x, y: mark.y + 5, z: mark.z, life: 1.6, size: [14, 34], colour: [1, 0.62, 0.2], alpha: 0.3 });
    for (let i = 0; i < 90; i++) { const a = Math.random() * 6.283, s = 8 + 22 * Math.random(); fx.spawn({ kind: 1, x: mark.x, y: mark.y + 0.6, z: mark.z, vx: Math.cos(a) * s, vy: 6 + 26 * Math.random(), vz: Math.sin(a) * s, life: 1 + 1.6 * Math.random(), size: [0.12, 0.035], colour: [1, 0.8, 0.4], grav: -14, drag: 0.4 }); }
    for (let i = 0; i < 40; i++) { const a = Math.random() * 6.283, s = 3 + 9 * Math.random(); fx.spawn({ kind: 7, x: mark.x + Math.cos(a) * 2, y: mark.y + 1 + 3 * Math.random(), z: mark.z + Math.sin(a) * 2, vx: Math.cos(a) * s, vy: 2 + 7 * Math.random(), vz: Math.sin(a) * s, life: 1.2 + Math.random(), size: [0.7, 0.9], colour: [1, 0.78, 0.36], drag: 1.1, rot: 0 }); }
    for (let i = 0; i < 46; i++) { const a = (i / 46) * 6.283, s = 9 + 6 * Math.random(); fx.spawn({ kind: 2, x: mark.x + Math.cos(a) * 3, y: mark.y + 0.8, z: mark.z + Math.sin(a) * 3, vx: Math.cos(a) * s, vy: 1.5 + 3 * Math.random(), vz: Math.sin(a) * s, life: 2 + 1.4 * Math.random(), size: [1.8, 7.5], colour: wet ? [0.9, 0.94, 1] : [0.5, 0.4, 0.3], alpha: 0.42, drag: 1.1 }); }
    if (!wet) for (let i = 0; i < 130; i++) { const a = Math.random() * 6.283, s = 4 + 17 * Math.random(), r0 = 4 * Math.random(); fx.spawn({ kind: 4, x: mark.x + Math.cos(a) * r0, y: mark.y + 0.3, z: mark.z + Math.sin(a) * r0, vx: Math.cos(a) * s, vy: 8 + 20 * Math.random(), vz: Math.sin(a) * s, life: 2 + 1.5 * Math.random(), size: [0.1 + 0.12 * Math.random(), 0.1 + 0.1 * Math.random()], colour: Math.random() < 0.5 ? [0.32, 0.2, 0.1] : [0.16, 0.1, 0.06], grav: -16, drag: 0.35, rot: Math.random() * 6.283, spin: fx.rnd(12) }); }
    // (the trees near it are shaken)
    for (let i = 1; i < world.trees.length; i++) { const tr = world.trees[i]; if (Math.hypot(tr.x - mark.x, tr.z - mark.z) < 34) { tr.shake = 1; world.treeChanged(tr); } }
  }

  function clear() { phase = 'idle'; t = 0; charge = 0; hit = false; shaft.visible = fan.visible = false; if (figure) figure.body.visible = false; if (shockOn) { U.uShock.value.w = 0; shockOn = false; } trail.length = 0; }

  const api = {
    get phase() { return phase; },
    get busy() { return phase !== 'idle'; },
    /** While he stands, whoever cast him stands where they are: they turn, and he turns. */
    get locked() { return phase === 'rise' || phase === 'held' || phase === 'strike'; },
    /** How far he is written (0 to 1), for the rim of the spell and for the caster's own arms. */
    get charge() { return phase === 'rise' || phase === 'held' ? charge : 0; },
    /** How hard the caster's own staff is thrown down, at the instant theirs and his go. */
    get kick() { return kickNow; },
    /** Where the blow will land (for the circle on the ground), and whether there is one to show. */
    get aim() { return aim; }, get aiming() { return phase === 'rise' || phase === 'held'; },
    /** How fast the world goes (stopped for an instant as the blow lands), how much the eye is shaken, and how much wider it sees. */
    get pace() { return slow > 0 ? 0.06 : since < 0.6 ? 0.06 + 0.94 * (since / 0.6) ** 2 : 1; },
    get shake() { return shakeNow; },
    get fov() { return 7 * Math.exp(-since * 2.4) * (hit ? 1 : 0) - 3 * (phase === 'strike' && !hit ? t / SWING : 0); },
    /** Where the eye is taken to, and how much of the way (0: left where it is). */
    view,
    /** The button is down (or not): `feet` and `way` (radians) are whoever casts it. */
    hold(down, feet, way) {
      if (phase === 'idle') {
        if (!down || cool > 0) return;
        // (he is written where he will stand until he is done: behind them, on the ground there)
        phase = 'rise'; t = 0; charge = 0; hit = false; yaw = way; ahead(); side = null;
        base.set(feet.x - fwd.x * BACK, 0, feet.z - fwd.z * BACK); base.y = Math.max(world.ground(base.x, base.z), world.water);
        heard?.('giant', { what: 'rise' });
      }
      if (phase === 'rise' || phase === 'held') {
        // (he turns about them as they turn)
        yaw = way; ahead();
        base.set(feet.x - fwd.x * BACK, 0, feet.z - fwd.z * BACK); base.y = Math.max(world.ground(base.x, base.z), world.water);
        if (!down) {
          if (phase === 'held') { phase = 'strike'; t = 0; kickNow = 1.7; swungFrom = RAISED; trail.length = 0; heard?.('giant', { what: 'swing' }); }
          else { phase = 'fade'; t = 0; }
        }
      }
    },
    /** It comes to nothing (the world is being put back). */
    clear,
    update(dt) {
      cool = Math.max(0, cool - dt); kickNow = Math.max(0, kickNow - dt * 5); since += dt; slow = Math.max(0, slow - dt);
      shakeNow = hit ? 2.6 * Math.exp(-since * 3.2) + 0.35 * Math.exp(-since * 0.9) : phase === 'strike' ? 0.25 * (t / SWING) : phase === 'held' ? 0.05 : 0;
      if (shockOn) { shockR += (70 * Math.exp(-since * 1.6) + 14) * dt; const p = Math.max(0, 1 - shockR / 70); U.uShock.value.set(mark.x, mark.z, shockR, 2.8 * p); if (p <= 0) { U.uShock.value.w = 0; shockOn = false; } }
      // the eye: back and up behind him, a little to one side, looking past him at what is struck
      const want = phase === 'rise' || phase === 'held' || phase === 'strike' || (phase === 'after' && t < AFTER - 0.9) ? 1 : 0;
      viewK += (want - viewK) * Math.min(1, dt * (want ? 3.2 : 2.4));
      view.k = viewK < 0.002 ? 0 : viewK * viewK * (3 - 2 * viewK);
      if (phase === 'idle') return;
      t += dt;
      ahead(); right.set(fwd.z, 0, -fwd.x);
      view.target.copy(base).addScaledVector(fwd, 11); view.target.y = base.y + 0.44 * tall;
      // (to one side of him or the other, further back or higher: the first of them from which no tree stands between the eye and him)
      if (Math.abs(yaw - sideYaw) > 0.45 || side === null) {
        sideYaw = yaw; side = SIDES[0];
        for (const c of SIDES) { want3.copy(base).addScaledVector(fwd, -c[0]).addScaledVector(right, c[1]); want3.y = Math.max(world.ground(want3.x, want3.z) + 2.5, base.y + c[2]); tmp.copy(base).setY(base.y + 0.55 * tall).sub(want3); const far = tmp.length(), h = world.aim(want3, tmp.normalize(), far); if (!h.tree && !h.ground && !world.trees.some((tr) => tr && tr.clumps.some(([cx, cy, cz, cr]) => Math.hypot(cx - want3.x, cy - want3.y, cz - want3.z) < cr + 5))) { side = c; break; } }
      }
      want3.copy(base).addScaledVector(fwd, -side[0]).addScaledVector(right, side[1]); want3.y = Math.max(world.ground(want3.x, want3.z) + 2.5, base.y + side[2]);
      if (phase === 'rise' && t < 0.05) view.eye.copy(want3); else view.eye.lerp(want3, Math.min(1, dt * 4));

      // his move, how far he is written, and how his staff lies
      let clip = B.low, rise = tall * 1.1, gone = -1e3, power = 1, struck = 0, ang = RAISED, shown = 1, shaftPower = 0;
      if (phase === 'rise') {
        charge = Math.min(1, t / RISE);
        const e = charge * charge * (3 - 2 * charge);
        clip = B.low + (B.high - B.low) * e; rise = tall * 1.12 * charge; shown = Math.max(0, (charge - 0.55) / 0.45) * 1.05; shaftPower = shown > 0 ? 1 : 0;
        if (charge >= 1) { phase = 'held'; t = 0; }
        // (sparks along the line he is being written at)
        const n = 60 * dt;
        for (let q = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); q > 0; q--) { const a = Math.random() * 6.283, r = (0.12 + 0.2 * Math.random()) * tall * 0.5; fx.spawn({ kind: Math.random() < 0.3 ? 7 : 3, x: base.x + Math.cos(a) * r, y: base.y + rise, z: base.z + Math.sin(a) * r, vx: fx.rnd(1), vy: 2 + 3 * Math.random(), vz: fx.rnd(1), life: 0.6 + 0.5 * Math.random(), size: [0.5, 0.6], colour: [1, 0.8, 0.4] }); }
      } else if (phase === 'held') {
        charge = 1; clip = B.high + 0.02 * Math.sin(t * 2.2); power = 1 + 0.12 * Math.sin(t * 5); shaftPower = 1.1 + 0.15 * Math.sin(t * 9);
      } else if (phase === 'strike') {
        const u = Math.min(1, t / SWING);
        clip = B.high + 0.5 * u ** 1.6; power = 1.3; struck = u; shaftPower = 1.6 + 1.2 * u;
        ang = RAISED; // (set below, once his hands are known)
      } else if (phase === 'after') {
        clip = Math.min(B.to, B.high + 0.5 + t * 0.35); power = 1.3 * Math.max(0, 1 - t / AFTER) + 0.25; struck = Math.exp(-t * 3);
        gone = t > AFTER - GO ? tall * 1.15 * ((t - (AFTER - GO)) / GO) ** 1.4 : -1e3;
        shaftPower = 1.6 * Math.max(0, 1 - t / 0.9);
        if (t >= AFTER) { clear(); cool = 1.2; return; }
      } else if (phase === 'fade') {
        // (let go before he was written: he goes out as he came)
        charge = Math.max(0, charge - dt * 2.4); clip = B.low + (B.high - B.low) * charge; rise = tall * 1.12 * charge; power = charge;
        if (charge <= 0) { clear(); cool = 0.3; return; }
      }
      if (figure) { figure.body.visible = true; figure.set({ x: base.x, y: base.y, z: base.z, yaw, t: clip, rise, gone, power, struck }); figure.hands(hands); }
      else hands.set(base.x + fwd.x * handsEnd[0], base.y + handsEnd[1] * 1.25, base.z + fwd.z * handsEnd[0]);
      land(aim);

      // the staff: about his hands, from raised behind him down to where its head meets the ground
      if (phase === 'strike' || phase === 'after') {
        const reach = LONG - BUTT, gy = Math.max(world.ground(aim.x, aim.z), world.water), down = -Math.asin(Math.min(0.98, Math.max(-0.98, (hands.y - gy) / reach))) * 180 / Math.PI;
        const u = phase === 'strike' ? Math.min(1, t / SWING) : 1;
        ang = RAISED + (down - RAISED) * u ** 2.3;
      }
      const ar = ang * Math.PI / 180;
      dirv.set(fwd.x * Math.cos(ar), Math.sin(ar), fwd.z * Math.cos(ar));
      foot.copy(hands).addScaledVector(dirv, -BUTT); tip.copy(hands).addScaledVector(dirv, LONG - BUTT);
      own.uA.value.copy(foot); own.uB.value.copy(tip); own.uPower.value = shaftPower; own.uShown.value = shown;
      shaft.visible = shaftPower > 0.01;
      // (its head is a light: a glow there each frame, and runes shed from it)
      if (shaft.visible && shown > 0.9) { fx.spawn({ kind: 6, x: tip.x, y: tip.y, z: tip.z, life: 0.08, size: [4, 4], colour: [1, 0.55, 0.12], alpha: 0.3 * Math.min(1.6, shaftPower) }); if (Math.random() < 30 * dt) fx.spawn({ kind: 7, x: tip.x + fx.rnd(1.2), y: tip.y + fx.rnd(1.2), z: tip.z + fx.rnd(1.2), vx: fx.rnd(1), vy: -1 - 2 * Math.random(), vz: fx.rnd(1), life: 0.9 + 0.6 * Math.random(), size: [0.6, 0.8], colour: [1, 0.8, 0.4] }); }
      // the sweep behind it
      if (phase === 'strike' || (phase === 'after' && t < 0.35)) {
        trail.push(ang); if (trail.length > 7) trail.shift();
        const from = Math.min(RAISED, trail[0] + 6), p = fg.attributes.position;
        for (let i = 0; i <= FAN; i++) { const a = (from + (ang - from) * (i / FAN)) * Math.PI / 180, cx = Math.cos(a), sy = Math.sin(a); p.setXYZ(i * 2, hands.x + fwd.x * cx * 3, hands.y + sy * 3, hands.z + fwd.z * cx * 3); p.setXYZ(i * 2 + 1, hands.x + fwd.x * cx * (LONG - BUTT), hands.y + sy * (LONG - BUTT), hands.z + fwd.z * cx * (LONG - BUTT)); }
        p.needsUpdate = true;
        fan.visible = true; fanOwn.uPower.value = phase === 'strike' ? 0.5 + 0.5 * (t / SWING) : Math.max(0, 1 - t / 0.35);
      } else fan.visible = false;
      if (phase === 'strike' && t >= SWING) { strike(); phase = 'after'; t = 0; }
    },
  };
  return api;
}
