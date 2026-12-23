import { World } from './world.js';
import { loadAssets } from './assets.js';
import { hands, stats, startCamera, startMouse } from './input.js';
import { Effects } from './fx.js';
import { Enemies } from './enemies.js';
import { Powers } from './powers.js';
import { Hud } from './hud.js';
import { Sound } from './sound.js';

const $ = id => document.getElementById(id), status = text => { $('status').textContent = text; };
const sound = new Sound(); let world, fx, enemies, powers, hud, poll = () => {}, mode = null, last = performance.now();
const enable = on => { $('start-camera').disabled = $('start-mouse').disabled = !on; };

enable(false);
try {
  const assets = await loadAssets(p => status(`Chargement du royaume… ${Math.round(p * 100)} %`));
  world = new World($('world'), assets); fx = new Effects(world); enemies = new Enemies(world, fx, sound); powers = new Powers(world, fx, enemies, sound); hud = new Hud(powers, enemies);
  // Prépare tous les effets d'avance pour éviter les saccades en jeu.
  for (const s of enemies.list) s.root.visible = true; world.renderer.compile(world.scene, world.camera); for (const s of enemies.list) s.root.visible = false;
  enemies.onFall = () => { $('final').textContent = `Vague ${enemies.wave}, ${enemies.score} points`; $('restart-hint').textContent = mode === 'camera' ? 'Ferme le poing pour recommencer' : 'Clique pour recommencer'; $('over').hidden = false; overTime = 0; };
  world.beforeRender = dt => {
    world.flames.forEach(f => { for (let i = 0; i < 2; i++) fx.spark(f.x + (Math.random() - .5) * .1, f.y, f.z + (Math.random() - .5) * .1, (Math.random() - .5) * .2, .9 + Math.random() * .6, 0, [1.1, .42, .08], .11 + Math.random() * .06, .35 + Math.random() * .2); });
    if (mode) { if (!enemies.over) powers.update(dt, hands); enemies.update(dt); } fx.update(dt);
  };
  status(''); enable(true); requestAnimationFrame(frame);
} catch (error) { console.error(error); status('Le royaume n\'a pas pu se charger. Recharge la page, avec Chrome ou Edge à jour.'); }

// Chaque leçon s'arrête quand le geste est réussi ; les vagues commencent ensuite.
const LESSONS = [
  { camera: 'Le cercle au sol suit ta main. Ferme le poing pour charger', mouse: 'Le cercle au sol suit la souris. Maintiens le clic pour charger', done: () => powers.charge.some(c => c > .6) },
  { camera: 'Garde le cercle sur le squelette et ouvre grand la main', mouse: 'Garde le cercle sur le squelette et relâche', done: () => powers.casts > 0 },
];
let lesson = 0, shown = 0, ultimateHint = 0, extraHint = 0, overTime = 0;

function teach(dt) {
  const hint = $('hint'), seen = hands.some(h => h.seen); let text = '';
  if (lesson < LESSONS.length) {
    if (lesson < 2 && !enemies.list.some(s => s.state !== 'off')) enemies.spawn('minion', true);
    if (mode === 'camera' && !seen) text = 'Montre ta main ouverte à la caméra'; else { text = LESSONS[lesson][mode]; shown += dt; }
    if (LESSONS[lesson].done() || shown > 22) { lesson++; shown = 0; if (lesson === LESSONS.length) enemies.begin(); }
  } else if (mode === 'camera' && !seen) text = 'Je ne vois plus ta main';
  else if (enemies.wave === 1 && !powers.opened && !powers.signed && extraHint < 9) { extraHint += dt; text = mode === 'camera' ? 'Pour changer de sort, tiens ✌️ puis va vers celui que tu veux' : 'Pour changer de sort, maintiens E ou appuie sur 1 à 5'; }
  else if (enemies.energy >= 1 && !powers.ultimates && ultimateHint < 12) { ultimateHint += dt; text = mode === 'camera' ? 'Jauge pleine : charge les deux poings, puis ouvre les mains' : 'Jauge pleine : appuie sur Espace'; }
  if (text && hint.textContent !== text) hint.textContent = text; hint.classList.toggle('on', !!text && !powers.wheel && !enemies.over);
}

function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min((now - last) / 1000, .25); last = now; frames++;
  poll(now, dt); world.update(dt, hands); if (!mode) return;
  teach(dt); hud.update(hands);
  if (enemies.over && (overTime += dt) > 2 && hands.some(h => h.seen && h.gesture === 'fist')) { $('over').hidden = true; enemies.reset(); powers.charge = [0, 0]; powers.was = ['open', 'open']; enemies.begin(); }
}

function enter(chosen) { mode = chosen; powers.lead = chosen === 'camera' ? .13 : 0; $('intro').classList.add('gone'); $('hud').hidden = false; document.activeElement?.blur(); }
addEventListener('keydown', e => {
  if (!mode || e.repeat || enemies.over) return;
  if (e.key >= '1' && e.key <= '5') { powers.select(e.key - 1); powers.signed = true; }
  if (e.code === 'Space' && e.target.tagName !== 'BUTTON' && enemies.energy >= 1) { e.preventDefault(); powers.meteors(); }
});
$('mute').onclick = () => { $('mute').textContent = sound.toggle() ? 'Remettre le son' : 'Couper le son'; $('mute').blur(); };
const QUALITIES = [['auto', null], ['légère', 0], ['moyenne', 1], ['belle', 3]]; let quality = 0;
$('quality').onclick = () => { const [name, level] = QUALITIES[quality = (quality + 1) % QUALITIES.length]; world.auto = level === null; world.setQuality(level ?? 2); $('quality').textContent = `Qualité ${name}`; $('quality').blur(); };

const TIMES = [['Crépuscule', .42], ['Nuit', .06], ['Jour', .9]]; let hour = 0;
$('hour').onclick = () => { const [name, sky] = TIMES[hour = (hour + 1) % TIMES.length]; world.skyTarget = sky; $('hour').textContent = name; $('hour').blur(); };
// Chiffres utiles pour comprendre un ralentissement.
let frames = 0; $('diag').onclick = () => { $('numbers').hidden = !$('numbers').hidden; $('diag').blur(); };
setInterval(() => { if (!$('numbers').hidden && world) $('numbers').textContent = `${frames} images/s, qualité ${world.quality}/3, ${innerWidth}×${innerHeight}\nmain : ${stats.mode ? `${Math.round(stats.fps)}/s, ${Math.round(stats.delay)} ms, ${stats.engine}` : 'souris'}\n${world.gpu}`; frames = 0; }, 1000);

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
window.valley = { world, hands, stats, powers, enemies, fx }; // pratique pour déboguer dans la console
