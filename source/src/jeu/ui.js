// Tout ce qui est écrit par-dessus l'image : cœurs, magie, vagues, roue des sorts, menus, main de lumière.
// Tout se choisit aussi à la main : on montre un bouton et on ferme le poing (ou on reste dessus).
import { COMBOS, DEFIS, HOW, garde } from './partie.js';
import { SPELLS } from '../spells.js';
import { spellBar } from '../hud.js';

const $ = (id) => document.getElementById(id);
const BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17]];
const el = (cls, html, to) => { const e = document.createElement('div'); e.className = cls; e.innerHTML = html; to?.appendChild(e); return e; };
const seal = (i) => (i < 9 ? `<img src="ui/${i + 1}.webp" alt="">` : '<em class="lame0"></em>');
const medals = (n) => `<span class="med">${[1, 2, 3].map((k) => `<i class="m${k}${n >= k ? ' eu' : ''}"></i>`).join('')}</span>`;

export function createUi({ camera, THREE, act }) {
  const bar = spellBar($('spells'), SPELLS), pages = $('pages'), cv = $('main'), c2 = cv.getContext('2d'), v = new THREE.Vector3(), roue = $('roue');
  let sayT = 0, shownPage = null, over = null, dwell = 0, wheel = null, manaShown = -1;
  const S = 260; cv.width = cv.height = S;
  const slots = SPELLS.map((s, i) => { const a = (i / SPELLS.length) * Math.PI * 2 - Math.PI / 2, e = el('case', `${seal(i)}<b>${s.name}</b>`, roue); e.style.setProperty('--c', s.colour); e.style.left = `${50 + 41 * Math.cos(a)}%`; e.style.top = `${50 + 41 * Math.sin(a)}%`; return e; });
  const button = (what, text, sub = '', off = false) => `<button data-act="${what}"${off ? ' disabled' : ''}><span>${text}</span>${sub ? `<small>${sub}</small>` : ''}</button>`;
  const PAGES = {
    accueil: () => `<h1>Les mains du mage</h1><p class="sous">Un village à défendre, ou à raser, avec tes mains</p>${button('camera', 'Jouer avec mes mains', 'par la caméra')}${button('souris', 'Jouer à la souris')}<p class="petit">L’image de ta caméra reste sur ton ordinateur : elle n’est ni affichée, ni enregistrée, ni envoyée.</p>`,
    menu: () => `<h1>Les mains du mage</h1><div class="grille">${button('aventure', 'Aventure', garde.vague > 1 ? `vague ${garde.vague} atteinte` : 'repousse les golems')}${button('defis', 'Défis', 'bats tes records')}${button('libre', 'Bac à sable', 'casse tout, tranquille')}${button('grimoire', 'Grimoire', `${garde.sorts.length}/${SPELLS.length} sorts, ${garde.combos.length}/${Object.keys(COMBOS).length} combos`)}${button('gestes', 'Les gestes')}${button('reglages', 'Réglages')}</div><p class="petit">Montre un choix, puis ferme le poing.</p>`,
    depart: () => { const from = [1, 4, 7, 10, 13, 16].filter((w) => w <= garde.vague); return `<h2>Aventure</h2><p>Neuf vagues, trois colosses, un sort gagné à chaque fois. Ensuite, ça ne s’arrête plus.</p><div class="grille">${from.map((w) => button(`vague:${w}`, `Vague ${w}`, w === 1 ? 'depuis le début' : '')).join('')}</div>${button('menu', 'Retour')}`; },
    defis: (o) => `<h2>Défis</h2><p>Tous les sorts te sont prêtés.</p><div class="grille">${Object.entries(DEFIS).map(([k, d]) => { const r = garde.defis[k]; return button(`defi:${k}`, d.nom, `${d.but}<br>${medals(r ? d.medailles.filter((m) => r >= m).length : 0)} ${r ? `record ${r}${d.unite}` : ''}`, k === 'chateau' && !o.murs); }).join('')}</div>${button('menu', 'Retour')}`,
    grimoire: () => `<h2>Grimoire</h2><div class="livre">${SPELLS.map((s, i) => { const eu = garde.sorts.includes(s.key); return `<div class="${eu ? 'eu' : ''}">${seal(i)}<p><b>${eu ? s.name : 'À gagner en aventure'}</b>${eu ? HOW[s.key] : ''}</p></div>`; }).join('')}</div><h3>Combos</h3><div class="livre combos">${Object.entries(COMBOS).map(([k, [n, how]]) => `<div class="${garde.combos.includes(k) ? 'eu' : ''}"><p><b>${garde.combos.includes(k) ? n : '? ? ?'}</b>${garde.combos.includes(k) ? how : 'Mélange deux sorts pour le découvrir'}</p></div>`).join('')}</div>${button('menu', 'Retour')}`,
    gestes: () => `<h2>Les gestes</h2><div class="cles"><i>Main ouverte</i><span>viser</span><i>Poing fermé</i><span>préparer le sort, ou le garder</span><i>Rouvrir la main</i><span>le lancer</span><i>Index levé, puis balayer</i><span>couper en deux tout ce que le trait croise</span><i>Deux doigts en V</i><span>la roue des sorts : va vers un sort, puis change de geste</span><i>Trois doigts</i><span>avancer vers ce que tu montres</span><i>Main au bord de l’écran</i><span>tourner la tête</span></div><p class="petit">À la souris : clic gauche pour les sorts, clic droit pour couper, E ou la molette pour changer, ZQSD pour marcher.</p>${button('menu', 'Retour')}`,
    reglages: (r) => `<h2>Réglages</h2>${button('qualite', 'Image', r.qualite)}${button('son', 'Son', r.son ? 'oui' : 'non')}${button('musique', 'Musique', r.musique ? 'oui' : 'non')}${button('regler', 'Régler la hauteur de ma main', '', r.souris)}${button('credits', 'Crédits')}${button('menu', 'Retour')}`,
    credits: () => `<h2>Crédits</h2><p>Le monde, les sorts et la physique viennent de <b>Small Magic 2.2.1</b>, de Blendi et Patch (licence MIT). Ce jeu en est une version modifiée, sans lien officiel avec eux.</p><p>Physique : three-avbd, de Steven Bobyn (MIT). Rendu : three.js (MIT). Suivi des mains : MediaPipe, de Google (Apache 2.0). Pas : Kenney (CC0).</p><p>Musique : « Achaidh Cheide » et « Enchanted Valley », de Kevin MacLeod (incompetech.com), licence Creative Commons Attribution 4.0.</p>${button('menu', 'Retour')}`,
    pause: (r) => `<h2>Pause</h2>${button('reprendre', 'Reprendre')}${r.libre ? button('reparer', 'Tout réparer') : button('refaire', 'Recommencer')}${button('menu', 'Quitter')}`,
    fin: (o) => `<h2>${o.titre}</h2>${o.medaille !== undefined ? `<div class="grandes">${medals(o.medaille)}</div>` : ''}${o.lignes.map((l) => `<p>${l}</p>`).join('')}${button(o.defi ? `defi:${o.defi}` : `vague:${o.vague}`, 'Rejouer', o.defi ? '' : `depuis la vague ${o.vague}`)}${button(o.defi ? 'defis' : 'menu', o.defi ? 'Autres défis' : 'Menu')}`,
    regle: (o) => `<h2>${o.titre}</h2><p>${o.texte}</p><div class="jauge"><i></i></div>${button('passer', 'Passer')}`,
    attente: (o) => `<h2>${o.texte}</h2>`,
  };
  addEventListener('click', (e) => { const b = e.target.closest?.('[data-act]'); if (b && !b.disabled) act(b.dataset.act); });
  const api = {
    bar, get shown() { return shownPage; }, get wheel() { return wheel; },
    page(name, data = {}) { shownPage = name; over = null; dwell = 0; pages.className = `p-${name}`; pages.innerHTML = name ? `<div class="feuille">${PAGES[name](data)}</div>` : ''; pages.hidden = !name; document.body.classList.toggle('page', Boolean(name)); },
    gauge(k) { const g = pages.querySelector('.jauge i'); if (g) g.style.transform = `scaleX(${k})`; },
    mode(m) { document.body.dataset.mode = m; if (m !== 'menu') api.page(null); $('boss').hidden = true; $('defi').hidden = m !== 'defi'; },
    say(t, sub = '', ms = 2500) { const e = $('dire'); clearTimeout(sayT); e.innerHTML = `<b>${t}</b>${sub ? `<span>${sub}</span>` : ''}`; e.classList.remove('la'); void e.offsetWidth; e.classList.add('la'); sayT = setTimeout(() => e.classList.remove('la'), ms); },
    toast(t) { const e = el('toast', t, $('toasts')); setTimeout(() => e.remove(), 1700); },
    combo(name, fresh) { const e = el('toast combo', `${fresh ? '<small>Combo découvert</small>' : '<small>Combo</small>'}${name}`, $('toasts')); setTimeout(() => e.remove(), 2600); },
    unlock(s, i, how) { const e = $('gain'); e.style.setProperty('--c', s.colour); e.innerHTML = `<div class="med0">${seal(i)}</div><div><small>Nouveau sort</small><b>${s.name}</b><p>${how}</p></div>`; e.classList.add('la'); setTimeout(() => e.classList.remove('la'), 6400); },
    hearts(n) { $('coeurs').innerHTML = Array.from({ length: 5 }, (_, i) => `<i class="${i < n ? 'plein' : ''}"></i>`).join(''); document.body.classList.toggle('danger', n === 1); },
    mana(m) { m = Math.round(m); if (m !== manaShown) { manaShown = m; $('magie').style.setProperty('--m', m / 100); } },
    empty() { const e = $('magie'); e.classList.remove('vide'); void e.offsetWidth; e.classList.add('vide'); },
    score(n) { $('score').textContent = n; }, wave(w) { $('vague').textContent = `Vague ${w}`; }, left(n) { const t = n ? `${n} golem${n > 1 ? 's' : ''}` : ''; if ($('reste').textContent !== t) $('reste').textContent = t; },
    boss(f) { const e = $('boss'); if (e.hidden !== !f) e.hidden = !f; if (!f) return; const k = f.state === 'broken' ? 0 : f.hp / f.max, t = `${f.hearts}/${f.full}`; e.style.setProperty('--v', k.toFixed(2)); if (e.dataset.t !== t) { e.dataset.t = t; e.querySelector('div').innerHTML = Array.from({ length: f.full }, (_, i) => `<i class="${i < f.hearts ? 'plein' : ''}"></i>`).join(''); } },
    defi(n, D, side = '') { $('defi').innerHTML = `<b>${side}</b><span>${n}${D.unite}</span>`; },
    ouch() { const e = $('aie'); e.classList.remove('la'); void e.offsetWidth; e.classList.add('la'); },
    pop(text, at) { if (!text) return; v.copy(at).project(camera); if (v.z > 1 || Math.abs(v.x) > 1) return; const e = el('pop', text, $('toasts')); e.style.left = `${(v.x * 0.5 + 0.5) * 100 + (Math.random() - 0.5) * 7}%`; e.style.top = `${(0.5 - v.y * 0.5) * 100 - Math.random() * 9}%`; setTimeout(() => e.remove(), 1100); },
    // ---- la roue ----
    openWheel(x, y, has) { wheel = { x: Math.min(0.78, Math.max(0.22, x)), y: Math.min(0.64, Math.max(0.36, y)), pick: -1 }; roue.style.left = `${wheel.x * 100}%`; roue.style.top = `${wheel.y * 100}%`; slots.forEach((e, i) => e.classList.toggle('ferme', !has(SPELLS[i].key))); roue.classList.add('la'); },
    moveWheel(x, y, has) { const dx = (x - wheel.x) * innerWidth, dy = (y - wheel.y) * innerHeight, d = Math.hypot(dx, dy); let p = -1; if (d > innerHeight * 0.085) { p = Math.round((Math.atan2(dy, dx) + Math.PI / 2) / (Math.PI * 2) * SPELLS.length); p = (p + SPELLS.length) % SPELLS.length; if (!has(SPELLS[p].key)) p = -1; } const fresh = p !== wheel.pick; if (fresh) { wheel.pick = p; slots.forEach((e, i) => e.classList.toggle('sur', i === p)); } return fresh && p >= 0; },
    closeWheel() { const p = wheel?.pick ?? -1; wheel = null; roue.classList.remove('la'); return p; },
    /** La main montre-t-elle un bouton ? press : le poing vient de se fermer. Dit s'il a pris le geste. */
    point(x, y, press, dt, byHand) {
      const b = document.elementFromPoint(Math.min(innerWidth - 1, x * innerWidth), Math.min(innerHeight - 1, y * innerHeight))?.closest?.('[data-act]') ?? null;
      if (b !== over) { over?.classList.remove('sur'); over = b; dwell = 0; b?.classList.add('sur'); }
      if (!b || b.disabled) return false;
      if (byHand) { dwell += dt; b.style.setProperty('--d', Math.min(1, dwell / 1.6)); if (press || dwell > 1.6) { dwell = -1; b.style.setProperty('--d', 0); over = null; b.classList.remove('sur'); act(b.dataset.act); } }
      return true;
    },
    /** La main de lumière et sa visée. */
    hand(h, o) {
      cv.hidden = !h; if (!h) return; cv.style.transform = `translate(${h.x * innerWidth - S / 2}px, ${h.y * innerHeight - S / 2}px)`; c2.clearRect(0, 0, S, S);
      const m = S / 2, k = o.fist ? 24 : 30, P = h.shape.map((p) => [m + p.x * k, m + p.y * k + 4]);
      c2.lineCap = c2.lineJoin = 'round'; c2.globalAlpha = o.alpha ?? 1;
      for (const [w, c] of [[9, 'rgba(12,8,28,.35)'], [5, o.colour], [2, '#fffdf0']]) { c2.lineWidth = w; c2.strokeStyle = c; c2.beginPath(); for (const b of BONES) b.forEach((i, j) => (j ? c2.lineTo(...P[i]) : c2.moveTo(...P[i]))); c2.stroke(); }
      c2.globalAlpha = 1; const r = 50 - 8 * o.charge; c2.lineWidth = 2; c2.strokeStyle = o.foe ? '#ff6a4a' : 'rgba(255,246,220,.75)'; c2.beginPath(); c2.arc(m, m, r, 0, 7); c2.stroke();
      if (o.foe) for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; c2.lineWidth = 4; c2.beginPath(); c2.arc(m, m, r + 5, a - 0.25, a + 0.25); c2.stroke(); }
      const ring = o.hold > 0 ? o.hold : o.charge; if (ring > 0.01) { c2.lineWidth = 5; c2.strokeStyle = o.hold > 0 ? '#fff6dc' : o.colour; c2.beginPath(); c2.arc(m, m, r, -Math.PI / 2, -Math.PI / 2 + ring * Math.PI * 2); c2.stroke(); }
      if (o.label) { c2.font = '600 17px Alegreya Sans, sans-serif'; c2.textAlign = 'center'; c2.lineWidth = 4; c2.strokeStyle = 'rgba(12,8,28,.8)'; c2.strokeText(o.label, m, m + 78); c2.fillStyle = '#fff6dc'; c2.fillText(o.label, m, m + 78); }
    },
  };
  return api;
}
