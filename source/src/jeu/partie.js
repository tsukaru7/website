// La partie : ce qui donne envie de rejouer. Vagues et géants, magie à gagner, sorts à débloquer, combos à
// découvrir, défis avec records. Tout ce qui est gagné est gardé sur l'ordinateur du joueur (localStorage).
import { SPELLS } from '../spells.js';
import { SITES } from '../structures.js';

/** Où l'on se tient : devant tout le village, la montagne au fond. */
export const PLACES = { village: [8, -10, 2, 50], chateau: [-9, -2, -22, 17], montagne: [3, 23, 4, 72] };
const ORDER = ['fire', 'cleave', 'wind', 'frost', 'tornado', 'growth', 'explosion', 'singularity', 'time', 'colossus'];
export const HOW = {
  fire: 'Ferme le poing, vise, ouvre la main. Plus tu attends, plus c’est gros.',
  cleave: 'Lève l’index et trace un trait : tout ce qu’il croise est coupé en deux.',
  wind: 'Poing, puis ouvre : une bourrasque. Elle renvoie les rochers des géants.',
  frost: 'Garde le poing fermé : le froid gèle les golems. Gelés, ils se brisent en éclats.',
  tornado: 'Garde le poing fermé et promène-la. Lâchée, elle reste un moment : jette-lui du feu.',
  growth: 'Garde le poing fermé : la prairie repousse, retient les golems, et te rend des cœurs.',
  explosion: 'Garde le poing fermé jusqu’à ce que ça parte tout seul. Ne reste pas à côté.',
  singularity: 'Garde le poing fermé : tout est aspiré. Un feu dedans le fait exploser.',
  time: 'Poing : le temps s’arrête. Garde-le fermé : il repart en arrière.',
  colossus: 'Garde le poing fermé, puis ouvre : une lame de lumière haute comme une tour s’abat.',
};
export const COMBOS = {
  feu: ['Tornade de feu', 'Une boule de feu dans une tornade'],
  givre: ['Blizzard', 'Du givre dans une tornade'],
  supernova: ['Supernova', 'Du feu ou une explosion dans un trou noir'],
  mur: ['Mur de flammes', 'Du vent sur un feu qui brûle'],
  glace: ['Éclats de glace', 'Briser un golem gelé'],
  retour: ['Retour à l’envoyeur', 'Du vent sur un rocher lancé par un géant'],
};
const COST = { fire: 7, wind: 10, cleave: 22, explosion: 40, singularity: 38, tornado: 14, time: 8, colossus: 55, frost: 3, growth: 3 };
const DRAIN = { frost: 13, growth: 13, tornado: 9, singularity: 9, time: 9 };
export const DEFIS = {
  chateau: { nom: 'Le château', but: 'Rase la tour en 45 secondes', unite: '%', temps: 45, medailles: [35, 65, 90] },
  montagne: { nom: 'La montagne', but: 'Trois coups pour la décapiter', unite: ' t', coups: 3, medailles: [4000, 9000, 15000] },
  ruee: { nom: 'La ruée', but: 'Une minute, un maximum de golems', unite: ' golems', temps: 60, medailles: [12, 22, 32] },
};

const FRESH = { sorts: ['fire', 'cleave'], combos: [], vague: 1, record: 0, defis: {}, vu: false };
export const garde = { ...FRESH };
try { Object.assign(garde, JSON.parse(localStorage.getItem('mains.partie') ?? '{}')); } catch { /* première visite */ }
export const save = () => { try { localStorage.setItem('mains.partie', JSON.stringify(garde)); } catch { /* pas de mémoire */ } };

export function createPartie({ golems, world, ruin, spells, sons, ui, twister, reset, place }) {
  let mode = 'menu', wave = 0, hearts = 5, mana = 100, score = 0, chain = 0, chainT = 0, rest = 0, queue = [], total = 0, killed = 0, safe = 0, heal = 0, time = 0, left = 0, sum = 0, ending = 0, said = {}, over = false, shown = -1;
  const lent = () => mode === 'defi', has = (k) => lent() || garde.sorts.includes(k);
  const say = (t, sub, ms) => ui.say(t, sub, ms);
  const combo = (id) => {
    if (said[id] > 0) return; said[id] = 7; const [name] = COMBOS[id], fresh = !garde.combos.includes(id);
    if (fresh) { garde.combos.push(id); save(); }
    ui.combo(name, fresh); sons.play('combo'); if (mode === 'aventure') { gain(fresh ? 150 : 60); mana = Math.min(100, mana + 30); }
  };
  const gain = (n) => { score += Math.round(n); ui.score(score); };

  golems.hooks = {
    kill(foe, at) {
      killed++; chain = chainT > 0 ? chain + 1 : 1; chainT = 3.2; const k = Math.min(8, chain);
      if (mode === 'aventure') { gain(foe.K.points * k); mana = Math.min(100, mana + (foe.K.boss ? 60 : 9)); }
      if (mode === 'defi' && left > 0) { sum++; ui.defi(sum, DEFIS.ruee); }
      ui.pop(`${mode === 'aventure' ? `+${foe.K.points * k}` : ''}${k > 1 ? `  ×${k}` : ''}`, at);
      if (foe.K.boss) { say('Colosse abattu', '', 2600); }
    },
    heart(foe) { say(foe.hearts > 1 ? `Encore ${foe.hearts} cœurs` : 'Encore un cœur !', 'Il va se recoller', 2200); sons.play('gem'); },
    hurt(n) {
      if (safe > 0 || mode === 'menu' || over) return; safe = 1.3; ui.ouch(); sons.play('hurt'); shake = 1.2;
      if (mode !== 'aventure') return; hearts = Math.max(0, hearts - n); chain = 0; ui.hearts(hearts);
      if (hearts <= 0) finish();
    },
    warn() { if (!said.rocher) { said.rocher = 60; say('Un rocher !', 'Coupe-le, brûle-le ou souffle-le', 2200); } },
    parry(s, how) { if (how !== 'player' && how !== 'ground' && mode === 'aventure') gain(15); },
    combo,
  };
  let shake = 0;
  function finish() {
    over = true; const best = score > garde.record; if (best) garde.record = score; save();
    setTimeout(() => ui.page('fin', { titre: 'Les golems ont gagné', lignes: [`Vague ${wave}`, `${score} points`, best ? 'Nouveau record !' : `Record : ${garde.record}`], vague: wave }), 900);
  }

  // ---- d'où ils viennent : en éventail devant soi, hors de l'eau et des maisons ----
  function spot(far, wide = 0.5) {
    const P = PLACES.village, yaw = Math.atan2(P[2] - P[0], P[3] - P[1]);
    for (let i = 0; i < 40; i++) {
      const a = yaw + (Math.random() - 0.5) * 2 * wide, d = far * (0.85 + 0.3 * Math.random()), x = P[0] + Math.sin(a) * d, z = P[1] + Math.cos(a) * d;
      if (Math.hypot(x - world.home[0], z - world.home[1]) > world.edge - 4 || world.ground(x, z) < world.water + 0.2) continue;
      if (Object.values(SITES).some(([sx, sz]) => Math.hypot(x - sx, z - sz) < 12)) continue;
      return [x, z];
    }
    return [6, 30];
  }
  const theme = (w) => (w >= 7 ? (w % 3 ? 'ombre' : 'lave') : w >= 4 ? 'givre' : 'pierre');
  function start(w) {
    wave = w; queue = []; killed = 0; const T = theme(w), boss = w % 3 === 0;
    const add = (kind, n, from, every, o = {}) => { for (let i = 0; i < n; i++) queue.push({ kind, at: from + i * every, theme: T, tough: 1 + w * 0.05, ...o }); };
    if (boss) { if (w > 3) { reset(); } add('colosse', 1, 0.5, 0, { hearts: Math.min(5, 1 + w / 3), theme: w === 3 ? 'pierre' : w === 6 ? 'givre' : 'lave' }); add('caillou', 2 + Math.floor(w / 2), 9, 5); if (w >= 6) add('corbeau', Math.floor(w / 3), 16, 6); if (w >= 12) add('colosse', 1, 35, 0, { hearts: 2 }); }
    else { add('caillou', 3 + w, 0.4, Math.max(0.7, 2.6 - w * 0.2)); if (w >= 4) add('corbeau', w - 2, 4, 3.2); if (w >= 5) add('brute', Math.floor((w - 2) / 2), 6, 7); if (w >= 8) add('brute', 2, 2, 5); }
    queue.sort((a, b) => a.at - b.at); total = queue.length; time = 0; rest = 0;
    say(boss ? 'Un colosse approche' : `Vague ${w}`, w === 1 ? 'Poing fermé puis ouvert : feu. Index levé : coupe.' : boss ? 'Coupe-le en deux, autant de fois qu’il a de cœurs' : '', 3600); sons.play('wave'); ui.wave(w, total);
  }
  function cleared() {
    const next = ORDER.find((k) => !garde.sorts.includes(k)); hearts = Math.min(5, hearts + 1); ui.hearts(hearts); mana = 100;
    garde.vague = Math.max(garde.vague, wave + 1); if (score > garde.record) garde.record = score;
    if (next && wave >= garde.sorts.length - 1) { garde.sorts.push(next); const i = SPELLS.findIndex((s) => s.key === next); ui.unlock(SPELLS[i], i, HOW[next]); sons.play('unlock'); ui.bar.lock(has); spells.select(i); rest = 7; } else { say('Vague repoussée', '', 2200); sons.play('gem'); rest = 4; }
    save();
  }
  function medal(id, v) { return DEFIS[id].medailles.filter((m) => v >= m).length; }
  function result(id, v) {
    over = true; v = Math.round(v); const was = garde.defis[id] ?? 0, best = v > was; if (best) garde.defis[id] = v; save(); const m = medal(id, v), D = DEFIS[id];
    sons.play(m ? 'unlock' : 'gem');
    ui.page('fin', { titre: `${v}${D.unite}`, medaille: m, lignes: [D.nom, best ? 'Nouveau record !' : `Record : ${was}${D.unite}`, m < 3 ? `Médaille suivante : ${D.medailles[m]}${D.unite}` : 'Médaille d’or !'], defi: id });
  }

  const api = {
    get mode() { return mode; }, get over() { return over; }, get mana() { return mana; }, get score() { return score; }, get wave() { return wave; }, get hearts() { return hearts; }, get shake() { return shake; }, get sum() { return sum; },
    has, combo, id: null,
    /** Peut-on lancer ce sort maintenant ? (débloqué, et assez de magie) */
    may(key) {
      if (mode === 'menu' || over) return false;
      if (!has(key)) { sons.play('no'); return false; }
      if (mode === 'defi' && api.id === 'montagne' && (key !== 'cleave' || left <= 0)) { say('Seulement la Coupe', 'Lève l’index et tranche', 1500); return false; }
      if (mode !== 'aventure') return true;
      if (mana < COST[key]) { sons.play('no'); ui.empty(); return false; }
      if (!spells.ready) return true;
      mana -= COST[key]; return true;
    },
    refund(key) { if (mode === 'aventure') mana = Math.min(100, mana + COST[key]); },
    /** Ce que raconte spells.js pendant qu'un sort agit. */
    told(what, dt) { if (what !== 'growth') return combo(what); if (mode === 'aventure' && hearts < 5) { heal += dt; if (heal > 2) { heal = 0; hearts++; ui.hearts(hearts); sons.play('gem'); } } },
    cut(o) {
      const n = golems.cut(o); sons.play('cut');
      if (n > 1) ui.toast(`${n} d’un coup !`);
      if (mode === 'defi' && api.id === 'montagne' && left > 0) { left--; const t = (o.cap?.bulk ?? 0) * 2; sum += t; ui.defi(Math.round(sum), DEFIS.montagne, `${left} coup${left > 1 ? 's' : ''}`); ui.toast(t > 0 ? `${Math.round(t)} tonnes` : 'Raté'); if (left <= 0) ending = 5; }
    },
    begin(m, arg) {
      golems.clear(); reset(); spells.reset(); said = {}; over = false; mode = m; hearts = 5; mana = 100; score = 0; chain = 0; safe = 0; ending = 0; sum = 0; queue = []; rest = 0; time = 0; api.id = null;
      ui.mode(m); ui.hearts(hearts); ui.score(0); ui.bar.lock(has);
      if (m === 'aventure') { place(PLACES.village); spells.select(0); rest = 0; start(arg ?? 1); }
      else if (m === 'libre') { place(PLACES.village); say('À toi de jouer', 'Le village est là pour ça', 2500); }
      else if (m === 'defi') { api.id = arg; const D = DEFIS[arg]; place(PLACES[arg] ?? PLACES.village); time = D.temps ?? 0; left = D.coups ?? 1; say(D.nom, D.but, 3200); sons.play('wave'); ui.defi(0, D, D.coups ? `${D.coups} coups` : `${D.temps}`); rest = 1.5; shown = -1; if (arg === 'montagne') spells.select(SPELLS.findIndex((s) => s.key === 'cleave')); }
    },
    stop() { mode = 'menu'; over = false; queue = []; golems.clear(); spells.drop(); ui.mode('menu'); },
    update(dt, real) {
      for (const k in said) said[k] -= real; safe = Math.max(0, safe - real); chainT -= dt; shake = Math.max(0, shake - real * 2.2);
      if (twister.down) { if (twister.fire > 0.55) combo('feu'); else if (twister.frost > 0.5) combo('givre'); }
      if (mode === 'menu' || over) return;
      const key = SPELLS[spells.selected].key, busy = spells.down;
      if (mode === 'aventure') {
        if (busy && DRAIN[key]) { mana -= DRAIN[key] * real; if (mana <= 0) { mana = 0; spells.release(); ui.empty(); } } else mana = Math.min(100, mana + 10 * real);
        ui.mana(mana);
        while (queue.length && time > queue[0].at) { const q = queue.shift(), [x, z] = q.kind === 'colosse' ? spot(62, 0.22) : spot(q.kind === 'corbeau' ? 55 : 44); golems.spawn(q.kind, x, z, q); }
        time += dt; ui.left(golems.count + queue.length); ui.boss(golems.boss);
        if (rest > 0) { rest -= real; if (rest <= 0) start(wave + 1); } else if (!queue.length && !golems.count) cleared();
      } else if (mode === 'defi') {
        const D = DEFIS[api.id];
        if (rest > 0) { rest -= real; return; }
        if (D.temps) {
          time -= real; const s = Math.max(0, Math.ceil(time)); if (s !== shown) { shown = s; if (s <= 5 && s > 0) sons.play('tick'); }
          if (api.id === 'ruee') { if (golems.count < 9 && Math.random() < real * 2.4 && time > 2) { const [x, z] = spot(30, 0.55); golems.spawn(Math.random() < 0.16 ? 'corbeau' : 'caillou', x, z, { tough: 0.6 }); } ui.defi(sum, D, `${s}`); }
          else if (ruin) { const [f, n] = ruin.fallenAt(SITES.keep[0], SITES.keep[1], 7.5); sum = (100 * f) / Math.max(1, n); ui.defi(Math.round(sum), D, `${s}`); }
          if (time <= (api.id === 'chateau' ? -2.5 : 0) || (api.id === 'chateau' && sum >= 99.5)) result(api.id, sum);
        } else if (ending > 0) { ending -= real; if (ending <= 0) result(api.id, sum); }
      }
    },
  };
  return api;
}
