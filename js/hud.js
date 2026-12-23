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
  constructor(powers, shadows) {
    this.powers = powers; this.shadows = shadows; this.cache = {};
    this.root = document.getElementById('hud'); this.wheel = document.getElementById('wheel'); this.banner = document.getElementById('banner');
    this.bar = document.getElementById('bar');
    this.bar.innerHTML = POWERS.map((p, i) => `<button style="--c:${p.css}" title="Touche ${i + 1}">${icon(p.id)}<b>${p.name}</b><small>${p.icon}</small></button>`).join('');
    [...this.bar.children].forEach((b, i) => { b.onclick = () => { powers.select(i); b.blur(); }; });
    this.wheel.innerHTML = POWERS.map((p, i) => `<div style="--c:${p.css};--a:${i * 72}deg">${icon(p.id)}<b>${p.name}</b></div>`).join('');
    shadows.onMessage = text => { this.banner.textContent = text; this.banner.classList.remove('show'); void this.banner.offsetWidth; this.banner.classList.add('show'); };
  }
  set(id, value) { if (this.cache[id] !== value) { this.cache[id] = value; document.getElementById(id).textContent = value; } }
  update() {
    const { powers, shadows } = this;
    if (this.cache.power !== powers.index) { this.cache.power = powers.index; [...this.bar.children].forEach((b, i) => { b.classList.toggle('on', i === powers.index); b.setAttribute('aria-pressed', i === powers.index); }); }
    this.set('score', String(shadows.score)); this.set('best', shadows.best ? `Record ${shadows.best}` : ''); this.set('combo', shadows.combo > 1 ? `Série ×${Math.min(shadows.combo, 10)}` : '');
    const energy = Math.round(shadows.energy * 100);
    if (this.cache.energy !== energy) { this.cache.energy = energy; const el = document.getElementById('energy'); el.style.setProperty('--e', `${energy}%`); el.classList.toggle('full', energy === 100); }
    this.set('energy-label', energy === 100 ? 'Météores prêts : deux poings, puis ouvre' : 'Météores');
    const w = powers.wheel; this.wheel.classList.toggle('on', !!w);
    if (w) { this.wheel.style.left = `${w.x * 100}%`; this.wheel.style.top = `${w.y * 100}%`; [...this.wheel.children].forEach((d, i) => d.classList.toggle('on', i === w.pick)); }
  }
}
