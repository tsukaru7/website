import { POWERS } from './spells.js';

const PATHS = {
  fire: 'M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 3 4 1-2 2-5 1-9z',
  boom: 'M12 1l2.200 6.300L20 4l-2.600 6 6 2-6 2L20 20l-5.800-3.300L12 23l-2.200-6.300L4 20l2.600-6-6-2 6-2L4 4l5.800 3.300z',
  hole: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM1 13c2-5 7-8 12-8l-1 1.500C8 7 5 9 4 12zM23 11c-2 5-7 8-12 8l1-1.500c4-.5 7-2.500 8-5.500z',
  wind: 'M3 4h18v2H3zM5 8h14v2H5zM8 12h10v2H8zM9 16h6v2H9zM11 20h3v2h-3z',
  grab: 'M7 11V6a1.500 1.500 0 0 1 3 0V4a1.500 1.500 0 0 1 3 0v1a1.500 1.500 0 0 1 3 0v2a1.500 1.500 0 0 1 3 0v8c0 4-3 7-7 7-3 0-5-2-6-4l-3-5c-1-2 1.500-3 2.500-1.500z',
  time: 'M5 2h14v3l-5 7 5 7v3H5v-3l5-7-5-7zM8 5l4 5.500L16 5zM12 14l-4 5h8z',
};
const icon = id => `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="${PATHS[id]}"/></svg>`, $ = id => document.getElementById(id);

export class Hud {
  constructor(spells) {
    this.spells = spells; this.wheel = $('wheel'); this.bar = $('bar');
    this.holds = [0, 1].map(() => { const el = document.createElement('div'); el.className = 'hold'; el.innerHTML = '<i></i><span></span>'; $('hud').append(el); return el; });
    this.bar.innerHTML = POWERS.map((p, i) => `<button style="--c:${p.css}" title="${p.name}, touche ${i + 1}">${icon(p.id)}<b>${p.name}</b></button>`).join('');
    [...this.bar.children].forEach((b, i) => { b.onclick = () => { spells.select(i); b.blur(); }; });
    this.wheel.innerHTML = POWERS.map((p, i) => `<div style="--c:${p.css};--a:${i * 360 / POWERS.length}deg">${icon(p.id)}<b>${p.name}</b></div>`).join('');
  }
  update(hands) {
    const { spells } = this; if (this.shown !== spells.index) { this.shown = spells.index; [...this.bar.children].forEach((b, i) => { b.classList.toggle('on', i === spells.index); b.setAttribute('aria-pressed', i === spells.index); }); }
    const w = spells.wheel; this.wheel.classList.toggle('on', !!w); if (w) { this.wheel.style.left = `${w.x * 100}%`; this.wheel.style.top = `${w.y * 100}%`; [...this.wheel.children].forEach((d, i) => d.classList.toggle('on', i === w.pick)); }
    // Anneau près de la main pendant qu'un signe est tenu.
    hands.forEach((hand, i) => { const el = this.holds[i], name = { victory: 'Sorts', three: 'Avancer', index: 'Trancher' }[hand.sign], on = hand.seen && !w && !!name && hand.progress > .15; el.classList.toggle('on', on); if (!on) return; el.style.transform = `translate(${hand.x * innerWidth}px,${(hand.y - .06) * innerHeight}px)`; el.style.setProperty('--p', `${Math.round(hand.progress * 100)}%`); if (el.lastChild.textContent !== name) el.lastChild.textContent = name; });
  }
}
