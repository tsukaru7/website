import { Vector3 } from 'three';
import { POWERS } from './powers.js';

const PATHS = {
  fire: 'M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 3 4 1-2 2-5 1-9z',
  ice: 'M11 2h2v5l3-2 1 2-4 3v1l5-3 1 2-5 2 5 2-1 2-5-3v1l4 3-1 2-3-2v5h-2v-5l-3 2-1-2 4-3v-1l-5 3-1-2 5-2-5-2 1-2 5 3v-1L7 7l1-2 3 2z',
  storm: 'M14 2 5 14h6l-2 8 10-13h-6z',
  wind: 'M3 4h18v2H3zM5 8h14v2H5zM8 12h10v2H8zM9 16h6v2H9zM11 20h3v2h-3z',
  hole: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM1 13c2-5 7-8 12-8l-1 1.500C8 7 5 9 4 12zM23 11c-2 5-7 8-12 8l1-1.500c4-.5 7-2.500 8-5.500z',
};
const icon = id => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[id]}"/></svg>`;

export class Hud {
  constructor(powers, enemies) {
    this.powers = powers; this.enemies = enemies; this.cache = {}; this.point = new Vector3();
    this.reticles = [0, 1].map(() => { const el = document.createElement('div'); el.className = 'reticle'; el.innerHTML = '<i></i><span></span>'; document.getElementById('hud').append(el); return el; });
    this.root = document.getElementById('hud'); this.wheel = document.getElementById('wheel'); this.banner = document.getElementById('banner');
    this.bar = document.getElementById('bar');
    this.bar.innerHTML = POWERS.map((p, i) => `<button style="--c:${p.css}" title="Touche ${i + 1}">${icon(p.id)}<b>${p.name}</b><small>${p.icon}</small></button>`).join('');
    [...this.bar.children].forEach((b, i) => { b.onclick = () => { powers.select(i); b.blur(); }; });
    this.wheel.innerHTML = POWERS.map((p, i) => `<div style="--c:${p.css};--a:${i * 72}deg">${icon(p.id)}<b>${p.name}</b></div>`).join('');
    enemies.onMessage = text => { this.banner.textContent = text; this.banner.classList.remove('show'); void this.banner.offsetWidth; this.banner.classList.add('show'); };
  }
  set(id, value) { if (this.cache[id] !== value) { this.cache[id] = value; document.getElementById(id).textContent = value; } }
  update(hands) {
    const { powers, enemies } = this;
    if (this.cache.power !== powers.index) { this.cache.power = powers.index; [...this.bar.children].forEach((b, i) => { b.classList.toggle('on', i === powers.index); b.setAttribute('aria-pressed', i === powers.index); }); }
    this.set('score', String(enemies.score)); this.set('best', enemies.best ? `Record ${enemies.best}` : ''); this.set('combo', enemies.combo > 1 ? `Série ×${Math.min(enemies.combo, 10)}` : '');
    const energy = Math.round(enemies.energy * 100);
    if (this.cache.energy !== energy) { this.cache.energy = energy; const el = document.getElementById('energy'); el.style.setProperty('--e', `${energy}%`); el.classList.toggle('full', energy === 100); }
    this.set('energy-label', energy === 100 ? 'Météores prêts : deux poings, puis ouvre' : 'Météores');
    const health = Math.ceil(enemies.health); if (this.cache.health !== health) { this.cache.health = health; document.getElementById('health').style.setProperty('--e', `${health}%`); }
    const king = enemies.list.find(s => s.boss), life = king?.alive ? Math.ceil(king.hp / king.maxHp * 100) : 0; if (this.cache.life !== life) { this.cache.life = life; const el = document.getElementById('boss'); el.hidden = !life; el.querySelector('div').style.setProperty('--e', `${life}%`); }
    const w = powers.wheel; this.wheel.classList.toggle('on', !!w);
    if (w) { this.wheel.style.left = `${w.x * 100}%`; this.wheel.style.top = `${w.y * 100}%`; [...this.wheel.children].forEach((d, i) => d.classList.toggle('on', i === w.pick)); }
    hands.forEach((hand, i) => this.aim(this.reticles[i], hand, powers.locks[i], powers.charge[i], !!w));
  }
  // Viseur : suit la main, s'accroche à la cible, se remplit pendant la charge ou un signe tenu.
  aim(el, hand, lock, charge, hidden) {
    el.classList.toggle('on', hand.seen && !hidden); if (!hand.seen) return; let { x, y } = hand;
    if (lock) { const p = this.point.copy(lock.pos).project(this.powers.world.camera); x = p.x / 2 + .5; y = .5 - p.y / 2; }
    el.style.transform = `translate(${x * innerWidth}px,${y * innerHeight}px)`; el.classList.toggle('lock', !!lock); el.classList.toggle('sign', hand.progress > .15 && !charge);
    el.style.setProperty('--p', `${Math.round((charge || hand.progress) * 100)}%`); el.style.setProperty('--c', POWERS[this.powers.index].css);
    const label = hand.progress > .15 && !charge ? hand.sign === 'victory' ? 'Inventaire' : hand.sign === 'pinch' ? 'Soleil' : POWERS.find(p => p.sign === hand.sign)?.name ?? '' : ''; if (el.dataset.label !== label) { el.dataset.label = label; el.lastChild.textContent = label; }
  }
}
