import { World } from './world.js';
import { hands, startCamera, startMouse } from './input.js';
import { Effects } from './fx.js';
import { Shadows } from './shadows.js';
import { Powers } from './powers.js';
import { Hud } from './hud.js';
import { Sound } from './sound.js';

const $ = id => document.getElementById(id);
const status = text => { $('status').textContent = text; };
let world, poll = () => {}, mode = null, last = performance.now();

try { world = new World($('world')); }
catch (error) { console.error(error); status('Ton navigateur ne peut pas afficher la 3D. Essaie avec Chrome ou Edge à jour.'); $('start-camera').disabled = $('start-mouse').disabled = true; }

let fx, shadows, powers, hud; const sound = new Sound();
if (world) {
  fx = new Effects(world); shadows = new Shadows(world, fx, sound); powers = new Powers(world, fx, shadows, sound); hud = new Hud(powers, shadows);
  world.beforeRender = dt => { if (mode) { powers.update(dt, hands); shadows.update(dt); } fx.update(dt); };
}

// Chaque leçon s'arrête quand le geste est réussi ; les vagues commencent ensuite.
const LESSONS = [
  { camera: 'Ferme le poing pour charger ton pouvoir', mouse: 'Maintiens le clic pour charger ton pouvoir', done: () => powers.charge.some(c => c > .6) },
  { camera: 'Vise l\'ombre et ouvre la main d\'un coup', mouse: 'Vise l\'ombre et relâche', done: () => powers.casts > 0 },
  { camera: 'Fais ✌️ pour ouvrir l\'inventaire, bouge la main vers un pouvoir, puis ouvre la main', mouse: 'Maintiens E, bouge la souris vers un pouvoir, puis relâche', done: () => powers.opened },
  { camera: 'Plus rapide, les signes : ☝️ feu, 3 doigts glace, 🤘 foudre, auriculaire tornade', mouse: 'Plus rapide : les touches 1 à 5 changent de pouvoir', done: () => powers.signed },
];
let lesson = 0, shown = 0, ultimateHint = 0;

function teach(dt) {
  const hint = $('hint'), seen = hands.some(h => h.seen); let text = '';
  if (mode && lesson < LESSONS.length) {
    const step = LESSONS[lesson];
    if (lesson < 2 && !shadows.living.length) shadows.spawn(false, true);
    if (mode === 'camera' && !seen) text = 'Montre ta main à la caméra, avec un peu de lumière';
    else { text = step[mode]; shown += dt; }
    if (step.done() || shown > 25) { lesson++; shown = 0; powers.signed = false; if (lesson === LESSONS.length) shadows.begin(); }
  } else if (mode && shadows.energy >= 1 && !powers.ultimates && ultimateHint < 12) {
    ultimateHint += dt; text = mode === 'camera' ? 'Jauge pleine : charge les deux poings, puis ouvre les mains' : 'Jauge pleine : appuie sur Espace';
  }
  if (text && hint.textContent !== text) hint.textContent = text;
  hint.classList.toggle('on', !!text && !powers.wheel);
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, .25); last = now;
  poll(now); world.update(dt, hands); if (mode) { teach(dt); hud.update(); }
}
if (world) requestAnimationFrame(frame);

function enter(chosen) { mode = chosen; $('intro').classList.add('gone'); $('hud').hidden = false; document.activeElement?.blur(); }
addEventListener('keydown', e => {
  if (!mode || e.repeat) return;
  if (e.key >= '1' && e.key <= '5') { powers.select(e.key - 1); powers.signed = true; }
  if (e.code === 'Space' && e.target.tagName !== 'BUTTON' && shadows.energy >= 1) { e.preventDefault(); powers.meteors(); }
});
$('mute').onclick = () => { $('mute').textContent = sound.toggle() ? 'Remettre le son' : 'Couper le son'; $('mute').blur(); };

$('start-mouse').onclick = () => { sound.start(); poll = startMouse($('world')); enter('mouse'); };
$('start-camera').onclick = async () => {
  sound.start(); $('start-camera').disabled = $('start-mouse').disabled = true;
  try { poll = await startCamera(status); enter('camera'); }
  catch (error) {
    console.error(error);
    status(({
      NotAllowedError: 'La caméra est bloquée. Autorise-la dans la barre d\'adresse, puis réessaie.',
      NotFoundError: 'Aucune caméra trouvée. Tu peux essayer à la souris.',
      NotReadableError: 'La caméra est déjà utilisée par une autre application.',
    })[error.name] ?? (error.message === 'insecure' ? 'La caméra ne marche que sur une adresse https ou localhost.' : 'Le suivi des mains n\'a pas pu démarrer. Réessaie, ou utilise la souris.'));
    $('start-camera').disabled = $('start-mouse').disabled = false;
  }
};
window.valley = { world, hands, powers, shadows, fx }; // pratique pour déboguer dans la console
