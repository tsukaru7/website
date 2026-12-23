// The Cleave: a line of light is drawn across the world with the staff, and everything it crossed comes apart along it.
//
// A press takes the staff's point out: the world all but stops, the view is held and opens wide, dark at its edges,
// and the point (a glint of light) is free to be carried anywhere over it. Pressed again and held, it draws: a seam
// of gold light is opened from where the point is to where it is carried. Let go, and the cut is the flat sheet
// through the eye and both ends of the seam: what was drawn across on the screen is exactly what is cut.
//
// The instant is the spell, and it is written in the game's own hand: the circle every spell here writes (sigil.js)
// is written round the view; the seam flares and is written over with runes; the day goes to indigo and gold, and
// light spills from the line; then the dark, in which the picture itself is parted along the line, slivers of gold
// thrown from it; and the day comes back through gold. Only then does time come back: the circle's rims go out in
// the cut's own sheet, a shell of bending air with them, a glowing seam on every cut face, and what was above the
// cut is thrown up off it. Each beat is held for whole thirtieths of a second: the holding is its weight.
//
//   hold(down, eye, dir, tip, dt)   each frame while the Cleave is in hand (dt as the world goes)
//   update(realDt, camera)          each frame, whatever is in hand (the instant runs on, and the stroke is drawn)
//   pace                            how fast the world goes (0 while the instant is frozen)
//   post                            what the finishing pass is to do this frame (page.js `cleave`)
import * as THREE from 'three';

// How far it reaches (m), how far before the eye the stroke is laid (m), and how wide it is drawn (radians each side).
// (INK: half the breadth of the seam's ribbon, 6 m before the eye: its light is the middle third of that, the rest its glow and a rim of shade)
const REACH = 95, LAY = 6, INK = 0.078, THIN = 0.0032;
// The shortest stroke that cuts (radians). Anything less is let go of.
const SHORTEST = 0.07;
// The instant, in beats of whole thirtieths of a second (each held, whatever the screen draws: the holding is its
// weight), in seconds of real time from letting go:
//   0-1    the game's circle is written round the view; the seam of light flares and is written over with runes
//   2-3    the day in two colours, indigo and gold, frozen; light spills from the line, wider on the second
//   4      a blink of light: all that is dark in indigo
//   5-8    the dark: the world in indigo, edged in gold, PARTED along the line, further each frame; slivers of gold
//   9      a blink of light again: the cut is made
//   10-11  the day comes back through gold, its halves closing
//   then the world is held still a frame more, and comes back slowly; the rings go out from frame 13.
const F = 1 / 30;
// (three frames first in which a charge runs the length of the seam, from where it was begun to the staff's point: then the instant)
const T = { write: 3 * F, duo: 5 * F, flash: 6 * F, dark: 10 * F, flash2: 11 * F, back: 13 * F, still: 14 * F, rings: 14 * F };
// How long the seam glows (s), how wide its band is (m), and how long the rings go out (s).
// (the line of light stays where the cut was, in the world: full while what was cut hangs above it, then out in SEAM_OUT, gone before anything falls back through it)
const SEAM = 1.2, SEAM_OUT = 0.45, SEAM_W = 0.07, RINGS = 0.9;
// Time while it is drawn slows to SLOW of itself; after the cut it comes back from AFTER over BACK seconds, so the halves are seen thrown up.
// (Aimed: the world all but stops, SLOW of itself, as in the reel, where it is held for as long as the brush is out.)
// (after the cut the world is all but stopped while what was cut hangs in the air, HANG seconds from the cut; then it comes back)
const SLOW = 0.05, AFTER = 0.16, HANG = 0.8, BACK = 0.45;
// The view opens by WIDE degrees while it is aimed, and after the cut is PUNCH degrees narrower than it should be, easing back.
const WIDE = 14, PUNCH = 15;
// How far the rings' sheet is tipped from the cut's (radians): the eye is that much over it.

const V = () => new THREE.Vector3();

export function createCleave({ air, world, ruin, fx, scene, camera, heard }) {
  const U = air.uniforms;
  U.uCut.value.set(0, 1, 0, -1e4); U.uCutGlow.value.set(0, SEAM_W, 0, 0);

  // ---- the stroke: a ribbon laid along the great circle between its ends, before the eye ----
  const N = 64, ribbon = new THREE.BufferGeometry();
  const posA = new Float32Array((N + 1) * 2 * 3), uvA = new Float32Array((N + 1) * 2 * 2), idx = [];
  for (let i = 0; i <= N; i++) { uvA.set([i / N, -1, i / N, 1], i * 4); if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  ribbon.setAttribute('position', new THREE.BufferAttribute(posA, 3));
  ribbon.setAttribute('uv', new THREE.BufferAttribute(uvA, 2));
  ribbon.setIndex(idx);
  // The stroke is a seam of light, as if the air had been opened: white at its heart, gold about it, pointed where it
  // began and fullest at the staff's point, with a shimmer running along it. Let go, it flares and is written over
  // with the runes of the game's circles, end to end.
  const inkMat = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uFade: { value: 1 }, uT: { value: 0 }, uSeed: { value: 0 }, uFlare: { value: 0 }, uSurge: { value: -1 }, uCount: { value: 12 }, tRunes: { value: world.atlas ?? null } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; uniform float uFade; uniform float uT; uniform float uSeed; uniform float uFlare; uniform float uSurge; uniform float uCount; uniform sampler2D tRunes;
      void main() {
        float u = vUv.x, a = abs(vUv.y);
        float body = mix(0.08, 1.0, smoothstep(0.0, 0.32, u)) * (1.0 - 0.3 * smoothstep(0.94, 1.0, u));
        float aa = a / max(body, 1e-3), ends = smoothstep(0.0, 0.02, u) * smoothstep(1.0, 0.99, u);
        // (bold: a heart of white light a third of its breadth, gold about that, and outside it a rim of shade, so that it
        // is read against a bright day as well as a dark wall. Beads of light run along it toward the staff's point.)
        float heart = 1.0 - smoothstep(0.1, 0.19, aa);
        float shimmer = 0.78 + 0.22 * sin(u * 80.0 - uT * 26.0 + uSeed) * sin(u * 27.0 + uT * 9.0);
        float bead = pow(0.5 + 0.5 * sin(u * 30.0 - uT * 34.0), 10.0);
        float glow = exp(-aa * aa * 5.5) * shimmer;
        vec3 col = mix(vec3(1.0, 0.7, 0.26), vec3(1.0, 0.96, 0.86), heart) * (1.1 + 1.6 * heart + 1.6 * bead * heart);
        float light = max(heart, glow * 0.62), shade = (1.0 - smoothstep(0.5, 1.0, aa)) * 0.6;
        // (let go: a charge runs the length of it. Where it has passed the seam is drawn thin and white hot; at its head it swells.)
        if (uSurge >= 0.0) {
          float behind = step(u, uSurge), head = exp(-pow((u - uSurge) / 0.06, 2.0));
          float wire = 1.0 - smoothstep(0.07, 0.13, aa);
          light = mix(light, max(wire, glow * 0.3), behind);
          col = mix(col, vec3(1.0, 0.98, 0.92) * 3.2, behind * wire);
          float lobe = head * exp(-aa * aa * 1.6);
          col += vec3(1.0, 0.92, 0.7) * 3.0 * lobe; light = max(light, lobe);
        }
        col = mix(vec3(0.055, 0.04, 0.12), col, clamp(light * 1.5, 0.0, 1.0));
        float alpha = max(light, shade) * ends;
        if (uFlare > 0.0) {
          // (runes, one after another along it, standing across it)
          float k = u * uCount, g = floor(k) * 5.0 + 3.0 + floor(uSeed);
          vec2 gv = vec2(fract(k) * 1.2 - 0.1, vUv.y * 0.62 + 0.5);
          float rune = (gv.x < 0.0 || gv.x > 1.0 || gv.y < 0.0 || gv.y > 1.0) ? 0.0 : texture2D(tRunes, (vec2(mod(mod(g, 32.0), 8.0), 3.0 - floor(mod(g, 32.0) / 8.0)) + gv) / vec2(8.0, 4.0)).r;
          rune *= step(u, uFlare * 1.05) * ends;
          col = mix(col, vec3(1.0, 0.95, 0.8) * 2.6, rune);
          alpha = max(alpha * (1.0 + uFlare), rune);
          col *= 1.0 + 0.8 * uFlare;
        }
        gl_FragColor = vec4(col, min(alpha, 1.0) * uFade);
      }`,
  });
  const stroke = new THREE.Mesh(ribbon, inkMat);
  stroke.frustumCulled = false; stroke.renderOrder = 20; stroke.visible = false;
  scene.add(stroke);

  // ---- state ----
  const d0 = V(), d1 = V(), eye = V(), n = V(), e1 = V(), e2 = V(), tmp = V(), tmp2 = V(), side = V(), q = new THREE.Quaternion();
  let phase = 'idle', t = 0, theta = 0, drawn = 0, seam = 0, rings = -1, cutDone = false, lastDown = false, seed = 0, drawT = 0, since = -1, shake = 0;
  // what the finishing pass is told: the line on the screen (two ends, 0 to 1), which beat of the instant and how far
  // into it, the ring round the view as it is let go, the colours parting, and the rings going out from the line
  const post = { a: new THREE.Vector2(), b: new THREE.Vector2(), mode: 0, k: 0, lens: 0, fringe: 0, ring: 0, ringPower: 0, focus: 0, pulse: 0, written: 0, split: 0, atlas: world.atlas ?? null, C: new THREE.Vector3(), N: new THREE.Vector3(0, 1, 0), M: new THREE.Vector3(0, 0, 1), age: 0, haze: 0, frame: 0, circle: 0, camera };
  let ringAge = -1, haze = 0;
  const RING_HOLD = 0.1;
  // The rings are a blast of air as well, going out from the middle of the cut over the ground: fast at first, as
  // they are, then rolling on across the meadow. Where its front is, the grass is thrown flat away from the cut,
  // every tree it reaches shakes and sheds leaves that way, dust and blades of grass fly, and what lies loose is thrown.
  let quake = 0, gasp = 0;
  const wind = { on: false, x: 0, y: 0, z: 0, R: 0, P: 0, age: 0, trees: [], bent: [], said: 0, eye: false };
  const WIND_FAR = 190, wr = (a) => (Math.random() - 0.5) * 2 * a;
  function blow() {
    Object.assign(wind, { on: true, x: post.C.x, y: post.C.y, z: post.C.z, R: 0, P: 1, age: 0, said: 0, eye: false });
    // (what stands right by the cut is thrown down by it, away from it)
    ruin?.flatten?.(wind, 13);
    wind.trees.length = 0; wind.bent.length = 0;
    for (let t = 1; t < world.trees.length; t++) { const tree = world.trees[t]; if (!tree || tree.gone) continue; const d = Math.max(0, Math.hypot(tree.x - wind.x, tree.z - wind.z) - tree.r); if (d < 170) wind.trees.push({ d, tree }); }
  }
  function blown(dt) {
    if (!wind.on) return;
    const was = wind.R;
    wind.age += dt; wind.R += (45 + 330 * Math.exp(-wind.age * 3.2)) * dt; wind.P = Math.max(0, 1 - wind.R / WIND_FAR);
    // (a tree it has struck is held bent over for a second, not let spring back at once)
    for (let i = wind.bent.length - 1; i >= 0; i--) { const b = wind.bent[i]; b.t -= dt; if (b.t <= 0 || b.tree.gone) { wind.bent.splice(i, 1); continue; } b.tree.shake = 1; world.treeChanged(b.tree); }
    if (wind.P <= 0) { wind.on = false; wind.bent.length = 0; return; }
    // (the grass: an explosion's ring is drawn the same way, and has it first if both are going. Laid as flat as
    // grass goes, for most of the way out.)
    if (U.uShock.value.w <= 0) U.uShock.value.set(wind.x, wind.z, wind.R, Math.min(4, 9 * wind.P));
    // (the crowns of the trees lean away from the cut: one way for all of them, the way it blows past whoever watches)
    if (U.uGust.value.w <= 0) { const gx = camera.position.x - wind.x, gz = camera.position.z - wind.z, gl = Math.hypot(gx, gz) || 1; U.uGustDir.value.set(gx / gl, gz / gl); }
    // (it reaches the eye: a blow)
    // (it reaches the eye: a great blow, and the ground goes on shaking under it, as when a bomb's wave arrives; harder the nearer the cut)
    if (!wind.eye && wind.R >= Math.hypot(camera.position.x - wind.x, camera.position.z - wind.z)) { wind.eye = true; const near = Math.max(0.4, Math.min(1, 1.3 - Math.hypot(camera.position.x - wind.x, camera.position.z - wind.z) / 110)); kick(4.2 * near); quake = 2.4 * near; gasp = 1; }
    for (let i = wind.trees.length - 1; i >= 0; i--) {
      const { d, tree } = wind.trees[i];
      if (d > wind.R) continue;
      wind.trees.splice(i, 1);
      if (tree.gone || !tree.clumps?.length) continue;
      tree.shake = 1; world.treeChanged(tree); wind.bent.push({ tree, t: 1.6 * Math.max(0.3, 1 - d / 170) });
      if (wind.said++ < 6) heard?.('treeShake', { x: tree.x, z: tree.z });
      const dx = tree.x - wind.x, dz = tree.z - wind.z, l = Math.hypot(dx, dz) || 1, n = 70 + 190 * Math.max(0, 1 - d / 90);
      for (let q = 0; q < n; q++) {
        const [x, y, z, r] = tree.clumps[Math.floor(Math.random() * tree.clumps.length)], sp = 22 + 40 * Math.random();
        fx.spawn({ quick: true, kind: 4, x: x + wr(r), y: y + wr(r * 0.6), z: z + wr(r), vx: (dx / l) * sp + wr(6), vy: 1 + 8 * Math.random(), vz: (dz / l) * sp + wr(6), life: 2.2 + 2 * Math.random(), size: [0.13, 0.13], colour: [0.3 + 0.3 * Math.random(), 0.62, 0.12], grav: -3, drag: 0.6, rot: Math.random() * 6.283, spin: wr(11) });
      }
    }
    if (wind.R < 130) {
      const n = Math.min(170, 260 * (wind.R - was) / 3 * (wind.R / 20 + 0.5) * (0.35 + 0.65 * wind.P));
      for (let q = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); q > 0; q--) {
        const a = Math.random() * 6.283, x = wind.x + Math.cos(a) * wind.R, z = wind.z + Math.sin(a) * wind.R, y = Math.max(world.ground(x, z), world.water);
        if (Math.random() < 0.45) fx.spawn({ quick: true, kind: 2, x, y: y + 0.6, z, vx: Math.cos(a) * 26, vy: 0.8 + 2.6 * Math.random(), vz: Math.sin(a) * 26, life: 1.2 + Math.random(), size: [1.1, 4.6], colour: [0.8, 0.76, 0.66], alpha: 0.2, drag: 1.3 });
        else if (world.grassAt(x, z) > 0.4) fx.spawn({ quick: true, kind: 4, x, y: y + 0.3, z, vx: Math.cos(a) * (26 + 34 * Math.random()), vy: 3 + 9 * Math.random(), vz: Math.sin(a) * (26 + 34 * Math.random()), life: 1.6 + Math.random(), size: [0.08, 0.08], colour: Math.random() < 0.25 ? [1, 0.9, 0.85] : [0.3, 0.62, 0.12], grav: -5, drag: 0.8, rot: Math.random() * 6.283, spin: wr(11) });
      }
    }
    ruin?.puff?.(wind, was, wind.R, 42, 120);
  }
  // While it is drawn the view holds still and the brush moves over it: where it is, as turns from the middle of the
  // view (right, up), and the view's own turn when drawing began.
  const brush = { x: 0, y: 0, yaw: 0, pitch: 0 }, euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const dirOf = (yaw, pitch, out) => out.set(0, 0, -1).applyEuler(euler.set(-pitch, yaw + Math.PI, 0, 'YXZ'));
  // The eye is struck: kicks, each a jolt that dies away, shaken at the reel's 30 a second; and the view narrows for an instant.
  const jolt = new THREE.Vector3(), kicks = [];
  let fovKick = 0, shakeT = 0;
  const kick = (power) => kicks.push({ t: 0, power });
  // the brush's point, a small hot light at the end of the stroke
  // (the staff's point, where the seam is being opened: a four-pointed glint of light)
  const dotTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    let gr = g.createRadialGradient(64, 64, 0, 64, 64, 62); gr.addColorStop(0, 'rgba(255,240,200,0.9)'); gr.addColorStop(0.18, 'rgba(255,214,140,0.42)'); gr.addColorStop(1, 'rgba(255,190,110,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    g.fillStyle = 'rgba(255,252,240,1)';
    for (const [lx, ly] of [[60, 5], [5, 60]]) { g.beginPath(); g.moveTo(64 - lx, 64); g.quadraticCurveTo(64, 64 - ly * 0.08 - 2, 64 + lx, 64); g.quadraticCurveTo(64, 64 + ly * 0.08 + 2, 64 - lx, 64); g.fill(); g.beginPath(); g.moveTo(64, 64 - lx); g.quadraticCurveTo(64 - ly * 0.08 - 2, 64, 64, 64 + lx); g.quadraticCurveTo(64 + ly * 0.08 + 2, 64, 64, 64 - lx); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const dot = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex, depthTest: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending }));
  dot.renderOrder = 21; dot.visible = false; dot.scale.setScalar(LAY * 0.2); scene.add(dot);
  let realT = 0;
  // the stroke as it was really drawn: the ways the brush has pointed, in order (the cut is the straight of it, end to end)
  const path = [], cur = V();
  let aimT = 0, focusK = 0, punch = 0, landed = null;
  const stats = { welds: 0, pieces: 0, trees: 0 };

  /** The direction from the eye at u (0 to 1) along the stroke: the great circle from d0 to d1. */
  const along = (u, out) => out.copy(e1).applyAxisAngle(n, theta * u);
  /** The sheet the cut lies in, and the angle the stroke spans, from its two ends (and the eye). */
  const sheet = () => {
    n.crossVectors(d0, d1);
    const l = n.length();
    if (l < 1e-5) { theta = 0; return false; }
    n.multiplyScalar(1 / l);
    e1.copy(d0).normalize(); e2.crossVectors(n, e1).normalize();
    theta = Math.atan2(d1.dot(e2), d1.dot(e1));
    return true;
  };

  function layRibbon(width) {
    // (laid before wherever the eye is now, along the directions it was drawn in: so it stays over what it crosses as the view turns)
    const ex = camera.position, last = path.length - 1;
    for (let i = 0; i <= N; i++) {
      // (along the way the brush went, where it has been written down; else along the straight of it)
      if (last >= 2) { const f = (i / N) * last, k = Math.min(last - 1, Math.floor(f)); tmp.copy(path[k]).lerp(path[k + 1], f - k).normalize(); side.copy(path[Math.min(last, k + 2)]).sub(path[Math.max(0, k - 1)]); side.crossVectors(tmp, side); if (side.lengthSq() < 1e-10) side.copy(n); else side.normalize(); }
      else { along(i / N, tmp); side.copy(n); }
      const c = tmp2.copy(ex).addScaledVector(tmp, LAY), w = LAY * width;
      posA.set([c.x - side.x * w, c.y - side.y * w, c.z - side.z * w, c.x + side.x * w, c.y + side.y * w, c.z + side.z * w], i * 6);
    }
    ribbon.attributes.position.needsUpdate = true;
    ribbon.computeBoundingSphere();
  }

  // ---- the cut ----
  function cut() {
    cutDone = true;
    // (the sheet faces up, so that what is above it is what slides)
    const up = n.y < 0 ? -1 : 1, nu = tmp.copy(n).multiplyScalar(up);
    U.uCut.value.set(nu.x, nu.y, nu.z, nu.dot(eye));
    U.uCutO.value.set(eye.x, eye.y, eye.z, REACH);
    U.uCutA.value.set(e1.x, e1.y, e1.z, theta);
    U.uCutB.value.set(e2.x, e2.y, e2.z, 0);
    seam = SEAM; since = 0; shake = 0; haze = 1;
    // (the rings: round the middle of the cut, as far off as the first thing it crossed there, in the cut's own sheet
    // tipped a little about the line of the cut, so that the eye is just over it: they hug the cut, come at the eye
    // and pass under it, and far out lie along the cut itself)
    const mid = along(0.5, V()), hit = world.aim(eye, mid, REACH), block = ruin ? ruin.ray(eye, mid, hit.dist) : null;
    const D = Math.min(55, Math.max(9, block ?? (hit.none ? 30 : hit.dist)));
    post.C.copy(eye).addScaledVector(mid, D);
    // (the page is given the cut's own sheet, and the way to its middle: it turns each ring about the line of the cut by its own slant)
    post.N.copy(nu); post.M.copy(mid).normalize();
    post.D = D;
    // which way the halves go: down the sheet if it slopes; along the stroke if it lies flat
    const down = tmp2.set(0, -1, 0).addScaledVector(nu, nu.y);
    const slide = down.length() > 0.3 ? down.normalize() : along(1, V()).sub(along(0, V())).addScaledVector(nu, -0).normalize();
    const r = ruin?.cleave?.({ eye, n: nu, e1, e2, theta, reach: REACH, slide }) ?? { welds: 0, pieces: 0, trees: 0 };
    // (the sheet and the way down it, kept: what they were worked out in is used again below)
    const sheetN = nu.clone(), sheetWay = slide.clone();
    Object.assign(stats, r);
    // the ground: a burnt seam where the sheet meets it, and the grass along it torn
    let marked = 0;
    const line = [];
    for (let i = 0; i <= 120; i++) {
      along(i / 120, tmp);
      if (tmp.y > -0.002) continue;
      const hit = world.aim(eye, tmp, REACH);
      if (!hit.ground || hit.water) continue;
      line.push([hit.point.x, hit.point.z]);
      world.mark(hit.point.x, hit.point.z, 0.35 + 0.004 * hit.dist, 0, 0.9);
      marked++;
      if (fx && i % 3 === 0) {
        for (let k = 0; k < 3; k++) fx.spawn({ kind: 4, x: hit.point.x, y: hit.point.y + 0.15, z: hit.point.z, vx: fx.rnd(1.2), vy: 1 + 2 * Math.random(), vz: fx.rnd(1.2), life: 1.2 + Math.random(), size: [0.05, 0.11], colour: [0.42, 0.6, 0.16], grav: -4, drag: 0.8 });
        fx.spawn({ kind: 3, x: hit.point.x, y: hit.point.y + 0.1, z: hit.point.z, life: 0.5, size: [0.22, 0.06], colour: [1, 0.85, 0.5] });
      }
    }
    // (and the ground itself is cut: a furrow along that line, and its turf thrown up out of it in sods)
    // (a rise or the top of a hill that stood above the sheet is taken off whole, and slides: then there is no furrow, the cut is the whole face)
    const capped = world.digs ? world.cap?.({ eye, n: sheetN, e1, e2, theta, reach: REACH, slide: sheetWay }) : false;
    if (capped) stats.cap = capped;
    // (anywhere on the meadow: a small ravine along the line, not a piece of the land taken off; that is the hill's alone, world.onHill)
    const furrow = world.digs && !capped ? line : [];
    if (furrow.length > 1) {
      world.gash(furrow, 1.2, 1.5);
      if (ruin?.heave) for (let i = 2; i < furrow.length; i += 4) ruin.heave(furrow[i][0], furrow[i][1], 1.1, { sods: 1, clods: 2, power: 0.5 });
    }
    api.onCut?.({ eye, n: sheetN, e1, e2, theta, reach: REACH, slide: sheetWay, welds: r.welds, pieces: r.pieces, trees: r.trees, cap: capped });
    landed = { what: 'hit', welds: r.welds, pieces: r.pieces, trees: r.trees, ground: marked, p: along(0.5, V()).multiplyScalar(30).add(eye) };
  }

  const api = {
    /** Led by a hand: `dir` is where it points, and there is no brush to take out first. */
    free: false, onCut: null,
    get span() { return phase === 'draw' ? Math.abs(theta) : 0; },
    get phase() { return phase; },
    get busy() { return phase !== 'idle'; },
    /** How fast the world goes: stopped for the instant, and eased back. */
    get pace() {
      if (phase === 'aim' || phase === 'draw') return 1 - (1 - SLOW) * Math.min(1, aimT / 0.22) ** 0.6;
      // (stopped until the first blink of light; from there the cut is made and the world goes on, slowly, so that
      // what is seen parting in the dark is the thing itself)
      if (phase === 'strike' && t < T.duo) return 0;
      if (phase === 'strike' && t < T.still) return 0.3;
      return since >= 0 && since < HANG + BACK ? AFTER + (1 - AFTER) * (Math.max(0, since - HANG) / BACK) ** 2 : 1;
    },
    /** How hard the eye is shaken (for the others' shaking: the Cleave's own is `jolt`). */
    get shake() { return quake; },
    /** How the eye is turned by the blows (pitch, yaw, roll), and how much narrower the view is (degrees). */
    get jolt() { return jolt; },
    get fov() { return WIDE * focusK - PUNCH * punch + 9 * gasp; },
    /** Aimed or being drawn: the view is held, and the look and the stick move the brush. */
    get locked() { return phase === 'aim' || phase === 'draw'; },
    /** While it is drawn: the look moves the brush, not the view (returns true: the view is to stay still). */
    steer(dx, dy) {
      if (phase !== 'aim' && phase !== 'draw') return false;
      const half = (camera.fov * Math.PI) / 360, wide = Math.atan(Math.tan(half) * camera.aspect);
      brush.x = THREE.MathUtils.clamp(brush.x + dx, -wide * 0.92, wide * 0.92);
      brush.y = THREE.MathUtils.clamp(brush.y + dy, -half * 0.88, half * 0.88);
      return true;
    },
    /** How far the staff's light is gathered (0 to 1), for the bar and the staff. */
    get charge() { return phase === 'draw' ? Math.min(1, Math.abs(theta) / 0.8) : phase === 'aim' ? 0.06 : 0; },
    post, stats,
    /** The button: held, it draws; let go, it cuts (if enough was drawn). */
    hold(down, eyeAt, dir) {
      if (phase === 'strike') { lastDown = down; return; }
      const pressed = down && !lastDown;
      // (led by a hand: the stroke is drawn at once, from where the hand is to where it goes)
      if (pressed && api.free && phase === 'idle') {
        phase = 'draw'; aimT = 0; drawT = 0; d0.copy(dir); d1.copy(dir); theta = 0; path.length = 0; path.push(d0.clone());
        seed = Math.random() * 100; inkMat.uniforms.uSeed.value = seed;
        heard?.('cleave', { what: 'draw' });
      } else if (pressed && phase === 'idle') {
        // the first press takes the brush out: the world stops, the view is held where it is, and the brush is free
        phase = 'aim'; aimT = 0; theta = 0; path.length = 0;
        euler.setFromQuaternion(camera.quaternion, 'YXZ'); brush.yaw = euler.y - Math.PI; brush.pitch = -euler.x; brush.x = 0; brush.y = 0;
        heard?.('cleave', { what: 'aim' });
      } else if (pressed && phase === 'aim') {
        // pressed again, it draws, from wherever the brush is
        phase = 'draw'; drawT = 0; dirOf(brush.yaw - brush.x, brush.pitch + brush.y, d0); d1.copy(d0); theta = 0; path.length = 0; path.push(d0.clone());
        seed = Math.random() * 100; inkMat.uniforms.uSeed.value = seed;
        heard?.('cleave', { what: 'draw' });
      }
      if (phase === 'draw') {
        eye.copy(eyeAt);
        if (down) { if (api.free) d1.copy(dir); else dirOf(brush.yaw - brush.x, brush.pitch + brush.y, d1); sheet(); drawn = Math.abs(theta); if (path[path.length - 1].angleTo(d1) > 0.006 && path.length < 400) path.push(d1.clone()); }
        else if (sheet() && Math.abs(theta) >= SHORTEST) { path.push(d1.clone()); phase = 'strike'; t = 0; cutDone = false; heard?.('cleave', { what: 'release', span: Math.abs(theta) }); }
        // (too short a stroke is nothing: the brush is still out)
        else { phase = api.free ? 'idle' : 'aim'; theta = 0; path.length = 0; stroke.visible = false; heard?.('cleave', { what: 'cancel' }); }
      }
      lastDown = down;
    },
    /** Nothing of it is left: the point put away, the seam on what was cut gone out, its rings gone. */
    clear() { api.cancel(); seam = 0; ringAge = -1; haze = 0; wind.on = false; wind.P = 0; wind.bent.length = 0; quake = 0; gasp = 0; kicks.length = 0; U.uCutGlow.value.x = 0; },
    /** Something else is taken in hand while it is being drawn: nothing comes of it. */
    cancel() { if (phase === 'draw' || phase === 'aim') { phase = 'idle'; stroke.visible = false; lastDown = true; heard?.('cleave', { what: 'cancel' }); } },
    update(dt) {
      // the seam and the rings run on after the instant, in the world's time
      if (seam > 0) { seam = Math.max(0, seam - dt); const s = Math.min(1, seam / SEAM_OUT); U.uCutGlow.value.set(s * s * (3 - 2 * s) * 1.3, SEAM_W * (1 + 0.6 * (1 - s)), 0, 0); }
      else U.uCutGlow.value.x = 0;
      post.mode = 0; post.k = 0; post.lens = 0; post.circle = 0; post.split = 0; post.written = 0;
      realT += dt; inkMat.uniforms.uT.value = realT;
      if (since >= 0) { since += dt; if (since > HANG + BACK + 0.5) since = -1; }
      ruin?.hang?.(dt);
      // (the rings, from frame 13; the day pale after, for a second)
      if (ringAge >= 0) { ringAge += dt; post.age = ringAge; if (ringAge > RINGS) { ringAge = -1; post.age = 0; } } else post.age = 0;
      blown(dt);
      quake *= Math.exp(-dt * 1.7); if (quake < 0.004) quake = 0;
      gasp *= Math.exp(-dt * 5); if (gasp < 0.004) gasp = 0;
      haze = Math.max(0, haze - dt * 0.7); post.haze = haze * haze;
      // (the blows: each dies away fast; the eye is moved to new places 30 times a second, not smoothly)
      for (const k of kicks) k.t += dt;
      while (kicks.length && kicks[0].t > 1.2) kicks.shift();
      const amp = 0.6 * kicks.reduce((a, k) => a + k.power * Math.exp(-k.t * 5.5) * Math.min(1, k.t * 60), 0);
      shakeT += dt;
      if (Math.floor(shakeT * 30) !== Math.floor((shakeT - dt) * 30)) jolt.set((Math.random() - 0.5) * 0.07 * amp, (Math.random() - 0.5) * 0.06 * amp, (Math.random() - 0.5) * 0.09 * amp);
      if (amp < 0.004) jolt.set(0, 0, 0);
      // (the view: open wide while it is aimed; after the cut snapped close, and let back slowly)
      // (The view is snapped close under the first blink of light, before the dark: so the cut is seen in the dark
      // exactly where, and as large as, it is seen when the day comes back.)
      if (phase === 'aim' || phase === 'draw' || (phase === 'strike' && t < T.duo)) { aimT += dt; focusK += (1 - focusK) * Math.min(1, dt * 10); }
      else if (phase === 'strike' && t < T.still) { focusK = 0; punch = 1; }
      else { focusK += (0 - focusK) * Math.min(1, dt * 14); punch *= Math.exp(-dt * 2.4); if (punch < 0.003) punch = 0; }
      // (the shell of glass reaches the eye: a second blow)
      // (the rings stand for three frames, RING_HOLD, before they burst: the wind goes with the burst, and the shell reaches the eye a little after)
      if (ringAge >= RING_HOLD && !post.burst) { post.burst = true; blow(); }
      if (ringAge > RING_HOLD + 0.09 && !post.reached) { post.reached = true; kick(1.6); }
      post.pulse = 0;
      shake = Math.max(0, shake - dt * 1.6);
      post.focus = phase === 'aim' ? 0.62 * Math.min(1, aimT / 0.2) : phase === 'draw' ? 0.62 + 0.38 * Math.min(1, Math.abs(theta) / 0.45) : phase === 'strike' && t < T.duo ? 1 : phase === 'strike' ? 0 : Math.max(0, post.focus - dt * 6);
      post.fringe = ringAge >= 0 ? Math.max(0, 1 - ringAge / 0.7) * 0.7 : 0; post.ringPower = 0;
      if (phase !== 'draw' && phase !== 'aim') dot.visible = false;
      if (phase === 'idle') stroke.visible = false;
      else if (phase === 'aim') { stroke.visible = false; dirOf(brush.yaw - brush.x, brush.pitch + brush.y, cur); dot.visible = true; dot.position.copy(camera.position).addScaledVector(cur, LAY); dot.material.opacity = 0.85 + 0.15 * Math.sin(realT * 9); dot.material.rotation = realT * 0.6; }
      else if (phase === 'draw') {
        drawT += dt;
        stroke.visible = Math.abs(theta) > 0.004;
        inkMat.uniforms.uFlare.value = 0; inkMat.uniforms.uSurge.value = -1; inkMat.uniforms.uFade.value = 1;
        if (stroke.visible) layRibbon(INK);
        dot.visible = true; dot.position.copy(camera.position).addScaledVector(d1, LAY); dot.material.opacity = 1; dot.material.rotation = realT * 2.4;
      } else {
        // (the instant runs in real time: it is the world that is stopped)
        t += dt > 0 ? dt : 1 / 60;
        // (whole frames of the reel's: everything below steps on them)
        const f = Math.floor(t / F), ft = f * F;
        post.frame = f;
        // (the charge: smoothly, by the clock, not in steps; the runes are written behind its head)
        const flare = Math.min(1, t / (T.write - F * 0.5)), fb = f - 1;
        inkMat.uniforms.uFlare.value = flare; inkMat.uniforms.uSurge.value = ft < T.write ? flare : -1; inkMat.uniforms.uFade.value = 1; inkMat.uniforms.uCount.value = Math.max(4, Math.round(Math.abs(theta) / (INK * 2.6)));
        layRibbon(INK * (1 + 0.35 * flare));
        stroke.visible = ft < T.write;
        if (ft < T.write) { post.circle = 1; post.written = flare; }
        else if (ft < T.duo) { post.mode = 1; post.k = fb - 2; post.circle = 2; }
        else if (ft < T.flash) { post.mode = 2; post.k = 0.1; post.circle = 3; }
        else if (ft < T.dark) { post.mode = 3; post.k = (fb - 4) / 4; post.circle = 2; }
        else if (ft < T.flash2) { post.mode = 2; post.k = 1.1; post.circle = 3; }
        else if (ft < T.back) { post.mode = 4; post.k = fb === 10 ? 0.35 : 0.72; }
        if (ft >= T.duo && !cutDone) cut();
        if (ft >= T.dark && landed) { heard?.('cleave', landed); landed = null; }
        if (ft >= T.rings && ringAge < 0 && cutDone && t < T.rings + F * 2) { ringAge = 0; post.reached = false; post.burst = false; kick(1); }
        if (t > T.still + 0.4) { phase = 'idle'; stroke.visible = false; }
      }
      // the line on the screen: its two ends, laid before the eye (while it is drawn, struck, and its rings go out)
      if (phase === 'idle' && ringAge < 0) return;
      const ex = camera.position;
      const pa = tmp.copy(ex).addScaledVector(along(0, tmp2), LAY).project(camera);
      post.a.set(pa.x * 0.5 + 0.5, pa.y * 0.5 + 0.5);
      const pb = tmp.copy(ex).addScaledVector(along(1, tmp2), LAY).project(camera);
      post.b.set(pb.x * 0.5 + 0.5, pb.y * 0.5 + 0.5);
      // (which side of the line, on the screen, is above the cut)
      const nuY = n.y < 0 ? -1 : 1, pm = tmp.copy(ex).addScaledVector(along(0.5, tmp2), LAY).project(camera), mx = pm.x, my = pm.y;
      const pn = tmp.copy(ex).addScaledVector(along(0.5, tmp2), LAY).addScaledVector(n, 0.05 * nuY).project(camera);
      const lx = (post.b.x - post.a.x) * camera.aspect, ly = post.b.y - post.a.y;
      post.up = ((pn.x - mx) * camera.aspect * -ly + (pn.y - my) * lx) < 0 ? -1 : 1;
    },
    /** For checks: draw a stroke from one direction to another and let go, as a player would. */
    strike(eyeAt, from, to) {
      phase = 'draw'; lastDown = true; drawT = 0; eye.copy(eyeAt); d0.copy(from).normalize(); d1.copy(to).normalize(); path.length = 0; path.push(d0.clone(), d1.clone()); sheet();
      phase = 'strike'; t = 0; cutDone = false; lastDown = false;
    },
  };
  return api;
}
