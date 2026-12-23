// Les mains du mage : la prairie, les sorts et la physique de Small Magic 2.2.1 (Blendi et Patch, licence MIT),
// joués avec les mains devant la webcam, contre des golems. Version modifiée, sans lien officiel avec l'original.
//   ?capture   pas d'horloge : window.lab.step(dt, n) fait avancer le jeu (pour les essais)
//   ?slow      continue même si le navigateur dessine sans carte graphique
import * as THREE from 'three';
import { createAir, SUN } from './air.js';
import { createWorld } from './meadow/world.js';
import { createStaff } from './staff.js';
import { createPage } from './page.js';
import { Walker } from './player.js';
import { createFx } from './fx.js';
import { createFire } from './fire.js';
import { createFlames } from './flames.js';
import { createBeam } from './beam.js';
import { createRuin } from './ruin.js';
import { createBlast } from './blast.js';
import { createHole } from './hole.js';
import { createTwister } from './twister.js';
import { createSpells, SPELLS } from './spells.js';
import { createSound } from './sound.js';
import { createTime } from './time.js';
import { createMusic } from './music.js';
import { createCleave } from './cleave.js';
import { createGiant } from './giant.js';
import { createGolems } from './jeu/golems.js';
import { createPartie, PLACES } from './jeu/partie.js';
import { createUi } from './jeu/ui.js';
import { createSons } from './jeu/sons.js';
import { hands, range, setRange, startCamera, startMouse, stats } from './jeu/mains.js';

const q = new URLSearchParams(location.search), capture = q.has('capture'), $ = (id) => document.getElementById(id);
const title = $('title'), loading = $('loading');
let told = 0.02, ready = false;
const FR = { 'Raising the walls': 'On monte les murs…', 'Letting the light in': 'On fait entrer la lumière…', 'Taking up the staff': 'On prend le bâton…' };
const say = (text) => { told = Math.min(0.96, told + 0.08); if (loading) loading.textContent = FR[text] ?? 'On fait pousser la prairie…'; title?.style.setProperty('--p', told); };
const turn = () => new Promise((resolve) => setTimeout(resolve, 0));
const failed = (e) => { if (ready) return; loading.textContent = 'Le jeu n’a pas pu démarrer. Recharge la page, ou essaie avec Chrome ou Edge.'; console.error('chargement :', e?.reason ?? e?.error ?? e?.message ?? e); };
addEventListener('error', failed); addEventListener('unhandledrejection', failed);
const note = (text) => { const n = $('note'); n.textContent = text; n.hidden = false; };

// ---- réglages gardés ----
const SET = { qualite: 'auto', son: true, musique: true };
try { Object.assign(SET, JSON.parse(localStorage.getItem('mains.reglages') ?? '{}')); } catch { /* première visite */ }
const keep = () => { try { localStorage.setItem('mains.reglages', JSON.stringify(SET)); } catch { /* pas de mémoire */ } };

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight); renderer.autoClear = false;
{
  const gl = renderer.getContext(), named = gl.getExtension('WEBGL_debug_renderer_info'), card = named ? String(gl.getParameter(named.UNMASKED_RENDERER_WEBGL)) : '';
  if (!capture && !q.has('slow') && /swiftshader|llvmpipe|softpipe|software|basic render/i.test(card)) { loading.textContent = 'Ta carte graphique n’est pas utilisée. Active « l’accélération matérielle » dans les réglages du navigateur, puis recharge la page.'; await new Promise(() => {}); }
}
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
$('view').appendChild(renderer.domElement);
const fitting = []; let fitW = 0, fitH = 0;
function fitView() { fitW = innerWidth; fitH = innerHeight; renderer.setSize(innerWidth, innerHeight); for (const fit of fitting) fit(); }
addEventListener('resize', fitView);

const scene = new THREE.Scene(), air = createAir();
const world = await createWorld({ air, renderer, scene, say, turn });
const camera = new THREE.PerspectiveCamera(world.fov, innerWidth / innerHeight, 0.12, world.far);
fitting.push(() => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
say('Taking up the staff'); await turn();
const walker = new Walker(world), staff = createStaff({ air, atlas: world.atlas });
fitting.push(() => staff.resize(innerWidth / innerHeight)); staff.resize(innerWidth / innerHeight);
const post = createPage(renderer), fx = createFx(air); scene.add(fx.group);
say('Raising the walls'); await turn();
const ruin = await createRuin({ air, meadow: world, scene, fx, say, turn }).catch((e) => { console.warn('pas de bâtiments :', e); return null; });
if (ruin) world.blockers = (f) => { ruin.block(f); world.capBlock?.(f); };
else note('Les bâtiments à détruire manquent : ce navigateur n’a pas WebGPU. Essaie avec Chrome ou Edge à jour.');
const flames = createFlames(air); scene.add(flames.mesh);
const fire = createFire({ world, air, fx, flames }), beam = createBeam(air); scene.add(beam.mesh);
world.digs = true;
const sons = createSons();
const blast = createBlast({ air, world, fx, fire, ruin, scene }), hole = createHole({ air, world, fx, fire, ruin, scene }), twister = createTwister({ air, world, fx, fire, ruin, scene });
const time = createTime({ air, world, fx, fire, ruin, blast, hole, twister, scene });
fitting.push(() => time.resize(innerHeight * renderer.getPixelRatio()));
const sound = q.has('nosound') || capture ? null : (() => { try { return createSound({ offline: 0 }); } catch (e) { console.warn('pas de son :', e); return null; } })();
const golems = createGolems({ air, scene, world, fx, ruin, sons, walker });
const giant = createGiant({ air, world, ruin, fx, scene, wizards: null, heard: (what, o) => { if (o.what === 'rise') sons.play('blade'); if (o.what === 'hit') { sons.play('slam'); golems.line(o.from, o.way, 58, 6, 400); } } });
const cleave = createCleave({ air, world, ruin, fx, scene, camera, heard: (what, o) => { if (o.what === 'draw') sons.play('draw'); sound?.cue(what, o); } });
cleave.free = true;

// Où la main montre : x, y de 0 à 1 sur l'écran ; point : ce qu'elle montre dans le monde.
const aim = { x: 0.5, y: 0.5, point: new THREE.Vector3(), dist: 0, foe: false };
let partie = null;
const ui = createUi({ camera, THREE, act: (what) => act(what) });
const spells = createSpells({ world, air, fx, fire, staff, beam, ruin, blast, hole, twister, time, cleave, giant, camera, walker, dom: null, aim, foes: golems, may: (k) => partie.may(k), told: (w, dt) => partie.told(w, dt), onSelect: (i) => ui.bar.select(i) });
if (sound) spells.hear = (what, o) => sound.cue(what, o);
fitting.push(() => post.resize());

// ---- tout remettre comme avant ----
const state0 = world.state.data.slice(), woods0 = world.trees.map((t) => (t ? [t.burnt ?? 0, t.frost ?? 0] : null));
let touched = false;
function reset() {
  if (!touched) return; touched = false;
  spells.reset(); time.forget(); world.unbare(0); ruin?.reset(); fire.reset(); world.state.data.set(state0); world.state.touch();
  world.trees.forEach((t, i) => { if (!t || !woods0[i]) return; t.burnt = woods0[i][0]; t.frost = woods0[i][1]; t.burning = 0; t.warm = 0; t.shake = 0; world.treeChanged(t); });
}
const place = ([x, z, fx_, fz]) => { walker.place(x, z, Math.atan2(fx_ - x, fz - z)); walker.pitch = 0.05; };
partie = createPartie({ golems, world, ruin, spells, sons, ui, twister, reset, place });
cleave.onCut = (o) => { touched = true; partie.cut(o); };
place(PLACES.village); spells.select(0);

// ---- la qualité : moins d'herbe, des ombres plus grosses, moins de points, jusqu'à ce que ce soit fluide ----
const LEVELS = [{ px: 0.6, grass: 0.22, shadow: 1024 }, { px: 0.75, grass: 0.4, shadow: 2048 }, { px: 1, grass: 0.65, shadow: 2048 }, { px: 1.25, grass: 1, shadow: 4096 }], NAMES = ['légère', 'moyenne', 'belle', 'maximale'];
let level = 2, best = 3, spent = 0, frames = 0, calm = 0;
function quality(l) { level = l; const L = LEVELS[l]; renderer.setPixelRatio(l === 3 ? Math.min(Math.max(1, devicePixelRatio), 1.5) : L.px); world.detail?.(L.grass, L.shadow); fitView(); }
function watch(ms) {
  if (SET.qualite !== 'auto' || ms > 400) return; spent += ms; if (++frames < 50) return;
  const mean = spent / frames; spent = frames = 0;
  if (mean > 25 && level > 0) { best = Math.min(best, level - 1); quality(level - 1); calm = 0; } else if (mean < 17.5 && level < best) { if (++calm > 4) { quality(level + 1); calm = 0; } } else calm = 0;
}

// ---- les mains ----
let poll = null, byHand = false, lead = null, was = 'open', cut = null, held = 0, still = 0, lx = 0.5, ly = 0.5, walk = 0, turning = 0, tuning = null, repair = 0;
const keys = new Set();
const cleaveAt = SPELLS.findIndex((s) => s.key === 'cleave');
const letGo = () => { const k = SPELLS[spells.selected].key; if (k === 'explosion' && blast.phase === 'gather') partie.refund(k); spells.release(); };
function handle(dt) {
  if (poll) poll(performance.now(), dt);
  if (!lead?.seen) { const next = hands.find((h) => h.seen) ?? null; if (lead && !next) { if (cut) { cut = null; spells.drop(); } if (was === 'fist') spells.drop(); if (ui.wheel) ui.closeWheel(); was = 'open'; } lead = next ?? lead; }
  const h = lead?.seen ? lead : null, g = h?.gesture ?? 'open'; walk = 0; turning = 0;
  if (h) { aim.x = h.x; aim.y = h.y; staff.hand = { x: h.x, y: h.y }; }
  const speed = Math.hypot(aim.x - lx, aim.y - ly) / Math.max(dt, 1e-3); lx = aim.x; ly = aim.y;
  const over = h ? ui.point(h.x, h.y, g === 'fist' && was !== 'fist', dt, byHand && !cut && !spells.down) : false;
  const playing = partie.mode !== 'menu' && !ui.shown && !tuning;
  if (playing && h) {
    if (ui.wheel) {
      if (ui.moveWheel(h.x, h.y, partie.has)) sons.play('pick');
      if (g !== 'victory') { const i = ui.closeWheel(); if (i >= 0) { spells.select(i); sons.play('choose'); } }
    } else if (cut) {
      // (le trait finit quand la main s'arrête, ou quand l'index se replie)
      if (cut.live) { held += dt; still = speed < 0.1 && cleave.span > 0.16 ? still + dt : 0; if (still > 0.28 || g !== 'index' || held > 6) { cut.live = false; spells.release(); } }
      else if (cleave.phase === 'idle' && g !== 'index') { if (cut.from !== cleaveAt) spells.select(cut.from); cut = null; }
    } else if (g === 'victory' && was !== 'victory' && !spells.down) { ui.openWheel(h.x, h.y, partie.has); sons.play('pick'); }
    else if (g === 'index' && was !== 'index' && !spells.down && cleave.phase === 'idle' && time.phase === 'idle') { const from = spells.selected; spells.select(cleaveAt); spells.press(); if (spells.down) { cut = { from, live: true }; held = still = 0; touched = true; } else spells.select(from); }
    else if (g === 'fist' && was !== 'fist' && !over) { spells.press(); touched = true; }
    else if (g !== 'fist' && was === 'fist') letGo();
    if (g === 'three') walk = 1;
    // (tenir le petit doigt et l'index levés : tout réparer, au bac à sable)
    if (g === 'horns' && partie.mode === 'libre') { repair += dt; if (repair > 0.7) { repair = -3; reset(); sons.play('unlock'); ui.toast('Tout est réparé'); } } else repair = Math.min(0, repair + dt);
    // (au bord de l'écran, on tourne la tête ; en marchant, on va vers ce qu'on montre)
    if (!cut && !ui.wheel && !over) { const e = h.x - 0.5; turning = walk ? e * 1.9 : Math.sign(e) * Math.max(0, (Math.abs(e) - 0.4) / 0.1) ** 1.4 * 1.15; }
  }
  was = g;
}
const input = { move: { x: 0, y: 0 }, look: { x: 0, y: 0 }, sprint: false, jump: false, jumpHeld: false };
addEventListener('keydown', (e) => {
  keys.add(e.code); sons.wake(); sound?.wake();
  const n = e.code.startsWith('Digit') ? (Number(e.code.slice(5)) + 9) % 10 : -1;
  if (n >= 0 && partie.mode !== 'menu' && !cut) { if (partie.has(SPELLS[n]?.key)) spells.select(n); else sons.play('no'); }
  if (e.code === 'KeyR' && !e.repeat && partie.mode === 'libre') act('reparer');
  if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) { if (ui.shown === 'pause') act('reprendre'); else if (partie.mode !== 'menu' && !ui.shown) act('pause'); }
  if (e.code === 'KeyM') act('son');
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
addEventListener('wheel', (e) => { if (partie.mode === 'menu' || cut || ui.shown) return; let i = spells.selected; const d = Math.sign(e.deltaY); do i = (i + d + SPELLS.length) % SPELLS.length; while (!partie.has(SPELLS[i].key)); spells.select(i); });
addEventListener('pointerdown', () => { sons.wake(); sound?.wake(); music?.wake(); });

// ---- régler la hauteur de la main : la plus basse doit toucher le sol à tes pieds, la plus haute le ciel ----
function tune(then) { tuning = { step: 0, t: 0, y: 0.5, low: 0, then, all: 0 }; ui.page('regle', { titre: 'Baisse ta main', texte: 'Le plus bas possible sans forcer, et ne bouge plus. Elle doit rester visible par ta caméra.' }); }
function tuneStep(dt) {
  const T = tuning, h = lead?.seen ? lead : null; T.all += dt; if (!h) { T.t = 0; ui.gauge(0); return; }
  const calm_ = Math.abs(h.cy - T.y) < 0.02; T.y += (h.cy - T.y) * Math.min(1, dt * 5);
  const good = T.step === 0 ? h.cy > 0.42 : h.cy < T.low - 0.18; T.t = calm_ && good ? T.t + dt : Math.max(0, T.t - dt * 2); ui.gauge(Math.min(1, T.t / 1.1));
  if (T.t < 1.1) return; sons.play('gem');
  if (T.step === 0) { T.low = h.cy; T.step = 1; T.t = 0; ui.page('regle', { titre: 'Maintenant, lève-la', texte: 'Le plus haut possible sans forcer, et ne bouge plus.' }); }
  else { setRange(T.y + 0.01, T.low - 0.015); const then = T.then; tuning = null; then(); }
}

// ---- ce que font les boutons ----
let stopped = false, music = null;
const settings = () => ({ qualite: SET.qualite === 'auto' ? `automatique (${NAMES[level]})` : NAMES[SET.qualite], son: SET.son, musique: SET.musique, souris: !byHand });
const applySound = () => { if (sound) sound.quiet = !SET.son; sons.quiet = !SET.son; if (music) { music.quiet = !SET.son; music.off = !SET.musique; } };
async function act(what) {
  const [verb, arg] = what.split(':'); sons.wake(); sound?.wake(); music?.wake(); if (verb !== 'camera') sons.play('choose');
  if (verb === 'souris') { if (!poll) poll = startMouse(renderer.domElement); byHand = false; ui.page('menu'); }
  else if (verb === 'camera') {
    ui.page('attente', { texte: 'Autorise la caméra dans ton navigateur' });
    try { poll = await startCamera((t) => ui.page('attente', { texte: t })); byHand = true; if (range.set) ui.page('menu'); else tune(() => ui.page('menu')); }
    catch (e) { console.warn('caméra :', e); poll = null; ui.page('accueil'); note(/insecure|NotAllowed|Permission/.test(String(e.message ?? e) + e.name) ? 'La caméra n’est pas autorisée. Clique sur l’icône de caméra dans la barre d’adresse pour l’autoriser, puis réessaie.' : 'La caméra n’a pas démarré. Vérifie qu’elle est branchée et libre, puis réessaie.'); setTimeout(() => { $('note').hidden = true; }, 9000); }
  } else if (verb === 'menu') { stopped = false; partie.stop(); touched = true; reset(); place(PLACES.village); ui.page('menu'); }
  else if (verb === 'aventure') ui.page('depart');
  else if (verb === 'vague') { stopped = false; partie.begin('aventure', Number(arg)); }
  else if (verb === 'defi') { stopped = false; partie.begin('defi', arg); }
  else if (verb === 'libre') { stopped = false; partie.begin('libre'); }
  else if (verb === 'pause') { if (partie.mode === 'menu') return; stopped = true; spells.drop(); cut = null; ui.page('pause', { libre: partie.mode === 'libre' }); }
  else if (verb === 'reprendre') { stopped = false; was = 'open'; ui.page(null); }
  else if (verb === 'refaire') { stopped = false; if (partie.mode === 'defi') partie.begin('defi', partie.id); else partie.begin('aventure', Math.max(1, partie.wave)); }
  else if (verb === 'reparer') { stopped = false; ui.page(null); touched = true; reset(); sons.play('unlock'); ui.toast('Tout est réparé'); }
  else if (verb === 'passer') { const then = tuning?.then; tuning = null; then?.(); }
  else if (verb === 'regler') tune(() => ui.page('reglages', settings()));
  else if (verb === 'qualite') { const order = ['auto', 0, 1, 2, 3]; SET.qualite = order[(order.indexOf(SET.qualite) + 1) % order.length]; keep(); best = 3; if (SET.qualite !== 'auto') quality(SET.qualite); ui.page('reglages', settings()); }
  else if (verb === 'son' || verb === 'musique') { SET[verb] = !SET[verb]; keep(); applySound(); if (ui.shown === 'reglages') ui.page('reglages', settings()); }
  else if (verb === 'reglages') ui.page('reglages', settings());
  else ui.page(verb, { murs: Boolean(ruin) });
}

// ---- une image ----
let shaking = 0, pitch = 0.05;
const blastAt = new THREE.Vector3(), wideQ = new THREE.Quaternion(), wideM = new THREE.Matrix4();
function tick(dt) {
  const real = Math.min(dt, 1 / 20); dt = real; handle(real); if (tuning) tuneStep(real);
  if (stopped) dt = 0;
  const pace = blast.pace * hole.pace * time.pace * cleave.pace * giant.pace * (ui.wheel ? 0.12 : 1), back = time.back;
  const fov = world.fov + hole.fov + cleave.fov + giant.fov;
  if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  air.uniforms.uNow.value += dt * pace - dt * back;
  const down = (...k) => (k.some((x) => keys.has(x)) ? 1 : 0), free = !cleave.locked && !giant.locked && partie.mode !== 'menu' && !stopped;
  input.move.x = free ? down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft') : 0; input.move.y = free ? Math.max(walk, down('KeyW', 'ArrowUp')) - down('KeyS', 'ArrowDown') : 0; input.sprint = walk > 0 || keys.has('ShiftLeft');
  if (!free) turning = 0; input.look.x = turning * dt; input.look.y = 0;
  // (la tête suit un peu la main de haut en bas : montrer ses pieds, c'est aussi les regarder)
  if (!cleave.locked && partie.mode !== 'menu') pitch += (0.06 + (aim.y - 0.5) * 0.3 - pitch) * (1 - Math.exp(-dt * 5)); else if (partie.mode === 'menu') { pitch += (0.02 - pitch) * dt; walker.yaw += Math.sin(air.uniforms.uNow.value * 0.09) * 0.012 * dt; }
  walker.pitch = pitch;
  walker.update(dt * (cleave.pace ?? 1), input);
  walker.look(camera);
  const wide = giant.view.k; if (wide > 0) { camera.updateMatrixWorld(true); wideQ.setFromRotationMatrix(wideM.lookAt(giant.view.eye, giant.view.target, camera.up)); camera.position.lerp(giant.view.eye, wide); camera.quaternion.slerp(wideQ, wide); }
  const s = stopped ? 0 : blast.shake + hole.shake + twister.shake * 0.4 + cleave.shake * 0.8 + giant.shake * 0.6 + golems.shake * 0.5 + partie.shake * 0.8;
  if (s > 0.002) { shaking += dt; camera.rotateX(Math.sin(shaking * 61) * 0.012 * s); camera.rotateY(Math.sin(shaking * 47 + 1) * 0.01 * s); camera.rotateZ(Math.sin(shaking * 53 + 2) * 0.008 * s); }
  if (cleave.jolt.x || cleave.jolt.y || cleave.jolt.z) { camera.rotateX(cleave.jolt.x); camera.rotateY(cleave.jolt.y); camera.rotateZ(cleave.jolt.z); }
  camera.updateMatrixWorld(true);
  world.update(dt, walker.feet, camera, walker.speed);
  staff.update(dt, walker, camera, world.sunAt?.(camera.position) ?? 1);
  time.before(dt); ruin?.update(dt * pace); world.slide?.(dt * pace, dt, fx, ruin?.heave);
  golems.update(dt * pace, { twister, hole, blast, back: back * dt, fire });
  partie.update(dt * pace, dt);
  spells.update(dt * pace, dt);
  fire.step(dt * pace, camera.position);
  { const cp = cleave.pace; fx.update(dt * pace - time.went, cp > 0.02 ? (dt * pace) / cp - time.went : dt * pace - time.went); }
  time.after(dt * pace);
  sound?.update(real, { blast, hole, twister, time, ruin, camera, fire, cast: spells.cast, world, walker });
  const c = spells.cast, charge = time.phase !== 'idle' ? time.left : c.holding ? c.charge : blast.charge > 0 ? blast.charge : cleave.charge > 0 ? cleave.charge : giant.charge > 0 ? giant.charge : c.pour || hole.phase === 'open' || (twister.busy && spells.down) ? 1 : 0;
  ui.bar.charge(charge);
  const h = lead?.seen && !capture0 ? lead : null, SIGN = { victory: 'Roue des sorts', index: 'Couper', three: 'Avancer', horns: 'Réparer' };
  ui.hand(h, { colour: SPELLS[spells.selected].colour, charge: spells.down ? charge : 0, foe: aim.foe && partie.mode !== 'menu', fist: h?.gesture === 'fist', hold: h && partie.mode !== 'menu' ? (repair > 0 ? repair / 0.7 : h.progress > 0.15 ? h.progress : 0) : 0, label: h && h.progress > 0.15 && partie.mode !== 'menu' ? SIGN[h.sign] : '', alpha: cut ? 0.4 : 0.95 });
  // ---- la couleur du jour selon le sort ----
  post.doomWarm = time.dark > Math.max(twister.dark, hole.dark, blast.dark) ? 1 : 0;
  if (time.dark > Math.max(twister.dark, hole.dark, blast.dark)) { post.doom = time.dark; const t = time.tint; post.doomTint(t[0], t[1], t[2], t[3]); }
  else if (twister.dark > hole.dark && twister.dark > blast.dark) { post.doom = twister.dark; post.doomTint(0.2 + 0.3 * twister.fire, 0.25 - 0.08 * twister.fire, 0.34 - 0.24 * twister.fire, 0.3); }
  else if (hole.dark > blast.dark) { post.doom = hole.dark; const g = hole.gone; post.doomTint(0.07 * (1 - g), 0.035 * (1 - g), 0.3 * (1 - 0.9 * g), 0.22 * (1 - g)); } else { post.doom = blast.dark; post.doomTint(0.5, 0.06, 0.05); }
  post.ink = blast.ink !== 0 ? blast.ink : time.ink; post.wave = time.wave; post.rewind = time.streak; post.white = Math.max(blast.white, hole.white, twister.white, time.white); post.blaze = blast.blaze * (1 - 0.88 * time.on);
  if (time.shockP > 0) post.shock(camera, time.centre, time.shockR, time.shockP);
  else if (hole.shockP > 0) post.shock(camera, hole.centre, hole.shockR, hole.shockP); else post.shock(camera, blastAt.copy(blast.centre).setY(blast.centre.y + 3), blast.shockR, blast.shockP);
  post.hole(camera, hole.centre, hole.radius, hole.power, hole.blur, hole.reach * 1.05); post.cleave(cleave.post);
  post.heat = Math.min(1, fire.glare * 0.85 + spells.glare * 0.6) * (1 - 0.6 * time.on);
  post.render(scene, camera, giant.view.k > 0.03 || partie.mode === 'menu' ? null : staff, SUN);
}
let capture0 = false;
const lab = (window.lab = { THREE, post, scene, camera, renderer, world, walker, air, fx, fire, spells, ruin, blast, hole, twister, time, cleave, giant, golems, partie, ui, aim, hands, stats, range, act, reset, place, SPELLS, quality, get level() { return level; }, step(dt = 1 / 60, n = 1) { for (let i = 0; i < n; i++) tick(dt); } });

// ---- premières images : tout ce que la magie dessine est dessiné une fois, minuscule, avant de commencer ----
say('Letting the light in'); await turn();
if (!capture) await post.compile(scene, camera, staff);
const ahead = new THREE.Vector3();
function warmMagic() {
  camera.getWorldDirection(ahead).multiplyScalar(7).add(camera.position);
  for (let kind = 0; kind <= 7; kind++) fx.spawn({ kind, x: ahead.x + (kind - 3) * 0.2, y: ahead.y, z: ahead.z, vx: 0.1, life: 0.04, size: 0.05, alpha: 0.03 });
  flames.extra = [ahead.x, world.ground(ahead.x, ahead.z), ahead.z]; beam.warm(ahead.clone().setY(ahead.y - 0.6), ahead);
  const low = ahead.clone().setY(world.ground(ahead.x, ahead.z)); blast.warm(low.clone()); hole.warm(ahead.clone()); twister.warm(low.clone()); time.warm(); world.warm?.(true);
}
golems.spawn('caillou', walker.feet.x + Math.sin(walker.yaw) * 30, walker.feet.z + Math.cos(walker.yaw) * 30);
for (let i = 0; i < (capture ? 3 : 6); i++) { if (i) warmMagic(); tick(1 / 60); if (!capture) { renderer.getContext().finish(); say('Letting the light in'); await turn(); } }
world.warm?.(false); golems.clear();
quality(SET.qualite === 'auto' ? 2 : SET.qualite);
music = q.has('nosound') || capture ? null : createMusic(); applySound();
let last = performance.now(), shown = true;
function run() {
  last = performance.now(); if (sound) { if (shown) sound.wake(); else sound.sleep(); }
  renderer.setAnimationLoop(shown && !capture ? () => { if (innerWidth !== fitW || innerHeight !== fitH) fitView(); const now = performance.now(), ms = now - last; last = now; tick(ms / 1000); watch(ms); if (music) music.on = partie.mode === 'menu'; } : null);
}
document.addEventListener('visibilitychange', () => { shown = !document.hidden; if (music) music.hidden = document.hidden; if (document.hidden && partie.mode !== 'menu' && !ui.shown) act('pause'); run(); });
fitView(); run();
ready = true; lab.ready = true; title.style.setProperty('--p', 1); title.classList.add('gone'); setTimeout(() => title.remove(), 1100);
ui.page('accueil');
