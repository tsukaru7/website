import { World } from './world.js';
import { hands, startCamera, startMouse } from './input.js';

const $ = id => document.getElementById(id);
const status = text => { $('status').textContent = text; };
let world, poll = () => {}, mode = null, last = performance.now();

try { world = new World($('world')); }
catch (error) { console.error(error); status('Ton navigateur ne peut pas afficher la 3D. Essaie avec Chrome ou Edge à jour.'); $('start-camera').disabled = $('start-mouse').disabled = true; }

const LESSONS = {
  camera: [['open', 'Passe ta main ouverte au-dessus du sol'], ['fist', 'Ferme le poing pour attirer les lucioles'], ['release', 'Rouvre la main d\'un coup'], ['pinch', 'Pince et glisse vers la droite pour lever le jour']],
  mouse: [['open', 'Promène la souris au-dessus du sol'], ['fist', 'Maintiens le clic pour attirer les lucioles'], ['release', 'Relâche'], ['pinch', 'Maintiens le clic droit et glisse vers la droite pour lever le jour']],
};
let lesson = 0, held = 0, wasFist = false;

// Les consignes avancent quand le geste est réussi.
function teach(dt) {
  const step = LESSONS[mode]?.[lesson], hint = $('hint');
  if (!step) { hint.classList.remove('on'); return; }
  const active = hands.filter(h => h.seen), fist = active.some(h => h.gesture === 'fist');
  const text = active.length || mode === 'mouse' ? step[1] : 'Montre ta main à la caméra, avec un peu de lumière';
  if (hint.textContent !== text) hint.textContent = text;
  hint.classList.add('on');
  const done = step[0] === 'release' ? active.length > 0 && !fist : active.some(h => h.gesture === step[0]);
  held = done ? held + dt : 0;
  if (held > { open: 4, fist: 1.2, release: 1.5, pinch: 2 }[step[0]]) { lesson++; held = 0; }
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, .25); last = now;
  poll(now); world.update(dt, hands); teach(dt);
}
if (world) requestAnimationFrame(frame);

$('start-mouse').onclick = () => { mode = 'mouse'; poll = startMouse($('world')); $('intro').classList.add('gone'); };
$('start-camera').onclick = async () => {
  $('start-camera').disabled = $('start-mouse').disabled = true;
  try {
    poll = await startCamera(status);
    mode = 'camera'; $('intro').classList.add('gone');
  } catch (error) {
    console.error(error);
    status(({
      NotAllowedError: 'La caméra est bloquée. Autorise-la dans la barre d\'adresse, puis réessaie.',
      NotFoundError: 'Aucune caméra trouvée. Tu peux essayer à la souris.',
      NotReadableError: 'La caméra est déjà utilisée par une autre application.',
    })[error.name] ?? (error.message === 'insecure' ? 'La caméra ne marche que sur une adresse https ou localhost.' : 'Le suivi des mains n\'a pas pu démarrer. Réessaie, ou utilise la souris.'));
    $('start-camera').disabled = $('start-mouse').disabled = false;
  }
};
window.valley = { world, hands }; // pratique pour déboguer dans la console
