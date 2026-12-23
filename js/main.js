import { World } from './world.js';
import { Ruin } from './ruin.js';
import { Fire } from './fire.js';
import { Effects } from './fx.js';
import { Spells } from './spells.js';
import { Hud } from './hud.js';
import { Sound } from './sound.js';
import { hands, stats, startCamera, startMouse } from './input.js';
import { height } from './land.js';

const $ = id => document.getElementById(id), status = text => { $('status').textContent = text; };
const sound = new Sound(), keys = new Set(); let world, ruin, fire, fx, spells, hud, poll = () => {}, mode = null, last = performance.now(), frames = 0;
const enable = on => { $('start-camera').disabled = $('start-mouse').disabled = !on; };

enable(false); status('La prairie se prépare…');
try {
  world = new World($('world')); ruin = await Ruin.create(world); fx = new Effects(world); fire = new Fire(world, ruin, fx); spells = new Spells(world, ruin, fire, fx, sound); hud = new Hud(spells);
  // Le pont porte, les murs arrêtent.
  const bridge = ruin.pieces.filter(p => p.group === 'bridge' && p.size[0] > 2), solid = ruin.pieces.filter(p => ['keep', 'cottage', 'barn'].includes(p.group) || p.tree !== undefined);
  world.floor = (x, z) => bridge.reduce((y, p) => (p.state === 'home' && Math.abs(p.p.x - x) < 1.2 && Math.abs(p.p.z - z) < .5 ? Math.max(y, p.p.y + .05) : y), -9);
  world.blocked = (x, z) => { const at = { x, y: height(x, z) + 1.1, z }; return solid.some(p => p.state === 'home' && Math.abs(p.p.x - x) < 3 && Math.abs(p.p.z - z) < 3 && ruin.distance(p, world.camera.position.clone().set(at.x, at.y, at.z)) < .55); };
  // Prépare tous les effets d'avance pour éviter les saccades au premier sort.
  const hidden = []; world.scene.traverse(o => { if (!o.visible) { hidden.push(o); o.visible = true; } }); world.renderer.compile(world.scene, world.camera); for (const o of hidden) o.visible = false;
  status(''); enable(true); requestAnimationFrame(frame);
} catch (error) { console.error(error); status('La prairie n\'a pas pu se charger. Recharge la page, avec Chrome ou Edge à jour.'); }

// Chaque leçon disparaît dès que le geste est réussi.
const LESSONS = [
  { camera: 'Vise le donjon et ferme le poing', mouse: 'Vise le donjon et maintiens le clic', done: () => spells.charge.some(c => c > .6) || spells.casts > 0 },
  { camera: 'Ouvre grand la main pour lancer', mouse: 'Relâche pour lancer', done: () => spells.casts > 0 },
  { camera: 'Lève l\'index seul, puis tranche le donjon d\'un geste', mouse: 'Maintiens le clic droit et tranche le donjon', done: () => spells.cuts > 0 },
  { camera: 'Tiens ✌️ pour choisir un autre sort, puis ouvre la main', mouse: 'Maintiens E pour choisir un autre sort', done: () => spells.signed },
  { camera: 'Avec le sort Temps, garde le poing fermé : tout se répare', mouse: 'Avec le sort Temps, maintiens le clic : tout se répare', done: () => spells.rewinds > 1.5 },
];
let lesson = 0, shown = 0;
function teach(dt) {
  const hint = $('hint'), seen = hands.some(h => h.seen); let text = '';
  if (mode === 'camera' && !seen) text = lesson ? 'Je ne vois plus ta main' : 'Montre ta main ouverte à la caméra';
  else if (spells.missed && world.real - spells.missed < 2) text = 'Rien à attraper ici, vise une pierre ou un arbre';
  else if (lesson < LESSONS.length) { text = LESSONS[lesson][mode]; shown += dt; if (LESSONS[lesson].done() || shown > 24) { lesson++; shown = 0; } }
  if (text && hint.textContent !== text) hint.textContent = text; hint.classList.toggle('on', !!text && !spells.wheel && !spells.stroke.live);
}

// Main tenue tout au bord : le regard tourne de ce côté. Trois doigts levés : on avance.
function move(dt) {
  const has = (...codes) => (codes.some(c => keys.has(c)) ? 1 : 0); let forward = has('KeyW', 'ArrowUp') - has('KeyS', 'ArrowDown'), turn = has('ArrowRight') - has('ArrowLeft');
  for (const h of hands) { if (!h.seen || spells.stroke.live || spells.wheel) continue; if (h.gesture === 'three') forward = 1; const e = Math.abs(h.x - .5) - .36; if (e > 0) turn += Math.sign(h.x - .5) * Math.min(1, e / .1); }
  world.turning = (world.turning ?? 0) + (Math.max(-1, Math.min(1, turn)) - (world.turning ?? 0)) * (1 - Math.exp(-dt * 6)); if (Math.abs(world.turning) > .01) world.yaw -= world.turning * dt * 1.05; world.walk(forward, has('KeyD') - has('KeyA'), dt); world.moveCamera(dt);
}

function frame(now) {
  requestAnimationFrame(frame); const real = Math.min((now - last) / 1000, .25); last = now; frames++; step(real, now);
}
function step(real, now) {
  poll(now, real); const dt = Math.min(real, .05); let world_dt = dt;
  if (mode) { move(dt); world_dt = spells.update(dt, hands); }
  fire.update(world_dt); ruin.update(world_dt); fx.update(ruin.rewinding ? dt : world_dt); const moved = ruin.write(); world.update(world_dt, real, moved); if (mode) { teach(dt); hud.update(hands); }
}

function enter(chosen) { mode = chosen; spells.lead = chosen === 'camera' ? .13 : 0; $('intro').classList.add('gone'); $('hud').hidden = false; document.activeElement?.blur(); }
function repair() { if (spells.repair || spells.act.some(a => a) || spells.vortex.live || spells.twister.live) return; ruin.freeze(); spells.repair = true; sound.cast('time'); }
addEventListener('keydown', e => { if (!mode || e.ctrlKey || e.metaKey) return; keys.add(e.code); if (e.repeat) return; const n = +e.key || +(e.code.match(/^Digit(\d)$/)?.[1] ?? 0); if (n >= 1 && n <= 6) spells.select(n - 1); if (e.code === 'KeyR') repair(); });
addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => keys.clear());

const button = (id, action) => { $(id).onclick = () => { action($(id)); $(id).blur(); }; };
button('repair', repair); button('mute', b => { b.textContent = sound.toggle() ? 'Remettre le son' : 'Couper le son'; }); button('help', () => { $('gestures').hidden = !$('gestures').hidden; });
const HOURS = ['Jour', 'Soir', 'Nuit']; button('hour', b => { const h = (world.hour + 1) % 3; world.setHour(h); b.textContent = HOURS[h]; });
const QUALITIES = [['auto', null], ['légère', 0], ['moyenne', 1], ['belle', 3]]; let quality = 0;
button('quality', b => { const [name, level] = QUALITIES[quality = (quality + 1) % QUALITIES.length]; world.auto = level === null; world.setQuality(level ?? 2); b.textContent = `Qualité ${name}`; });
// Chiffres utiles pour comprendre un ralentissement.
button('diag', () => { $('numbers').hidden = !$('numbers').hidden; });
setInterval(() => { if (!$('numbers').hidden && world) $('numbers').textContent = `${frames} images/s, qualité ${world.quality}/3, ${innerWidth}×${innerHeight}\n${ruin.chunks.size} morceaux en mouvement\nmain : ${stats.mode ? `${Math.round(stats.fps)}/s, ${Math.round(stats.delay)} ms, ${stats.engine}` : 'souris'}\n${world.gpu}`; frames = 0; }, 1000);

$('start-mouse').onclick = () => { sound.start(); poll = startMouse($('world')); enter('mouse'); };
$('start-camera').onclick = async () => {
  sound.start(); enable(false);
  try { poll = await startCamera(status); enter('camera'); }
  catch (error) {
    console.error(error);
    status(({ NotAllowedError: 'La caméra est bloquée. Autorise-la dans la barre d\'adresse, puis réessaie.', NotFoundError: 'Aucune caméra trouvée. Tu peux jouer à la souris.', NotReadableError: 'La caméra est déjà utilisée par une autre application.' })[error.name]
      ?? (error.message === 'insecure' ? 'La caméra ne marche que sur une adresse https ou localhost.' : 'Le suivi des mains n\'a pas pu démarrer. Réessaie, ou joue à la souris.'));
    enable(true);
  }
};
window.magie = { world, hands, stats, spells, ruin, fire, fx, step }; // pratique pour déboguer dans la console
