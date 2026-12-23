// Le feu court dans l'herbe, grimpe aux arbres et mange le bois. Le sol garde la trace de ce qu'on lui fait.
import * as THREE from 'three';
import { height, WATER, streamZ } from './land.js';
import { CELLS, MAP } from './world.js';
import { PIECES } from './ruin.js';

const STEP = MAP.size / CELLS, TURN = .16;
export class Fire {
  constructor(world, ruin, fx) { this.world = world; this.ruin = ruin; this.fx = fx; this.live = new Map(); this.clock = 0; this.past = []; this.sinceSaved = 0; }
  cell(x, z) { const i = Math.floor((x - MAP.x) / STEP), j = Math.floor((z - MAP.z) / STEP); return i < 1 || j < 1 || i >= CELLS - 1 || j >= CELLS - 1 ? -1 : j * CELLS + i; }
  place(k) { return [MAP.x + (k % CELLS + .5) * STEP, MAP.z + (Math.floor(k / CELLS) + .5) * STEP]; }
  // reach : combien de cases le feu peut encore gagner.
  ignite(at, r, reach = 4) {
    for (let x = -r; x <= r; x += STEP) for (let z = -r; z <= r; z += STEP) if (x * x + z * z <= r * r) this.light(this.cell(at.x + x, at.z + z), reach);
    this.ruin.igniteNear(at, r * .8);
  }
  light(k, reach) { const S = this.world.state; if (k < 0 || this.live.has(k) || S[k * 4] > 90 || this.live.size > 420) return; const [x, z] = this.place(k); if (Math.abs(z - streamZ(x)) < 2.4 || height(x, z) < WATER) return; this.live.set(k, { t: 0, reach }); }
  scorch(at, r) { const S = this.world.state; for (let x = -r; x <= r; x += STEP) for (let z = -r; z <= r; z += STEP) { const d = Math.hypot(x, z); if (d > r) continue; const k = this.cell(at.x + x, at.z + z); if (k >= 0) S[k * 4] = Math.max(S[k * 4], 255 * Math.min(1, (1 - d / r) * 2.2)); } this.dirty = true; }
  save() { this.past.push({ n: this.ruin.past, state: this.world.state.slice() }); if (this.past.length > 90) this.past.splice(1, 1); }

  // Le sol guérit pendant que le temps recule.
  heal(dt) { this.live.clear(); const S = this.world.state; let left = 0; const k = Math.max(1, dt * 230); for (let i = 0; i < S.length; i++) if (S[i]) { S[i] = Math.max(0, S[i] - k); left++; } if (left) this.world.u.tState.value.needsUpdate = true; return left > 0; }

  update(dt) {
    const { fx, world, ruin } = this, S = world.state;
    if ((this.clock += dt) > TURN && this.live.size) {
      const step = this.clock; this.clock = 0; this.dirty = true;
      for (const [k, f] of [...this.live]) {
        f.t += step; S[k * 4 + 1] = 255 * Math.min(1, f.t * 1.5) * Math.min(1, (3.4 - f.t) * 1.5); S[k * 4] = Math.max(S[k * 4], Math.min(255, f.t * 105));
        if (f.t > .7 && !f.spread && f.reach > 0) { f.spread = true; for (const o of [1, -1, CELLS, -CELLS]) if (Math.random() < .72) this.light(k + o, f.reach - 1 - (Math.random() < .3 ? 1 : 0)); if (Math.random() < .3) { const [x, z] = this.place(k); ruin.igniteNear(new THREE.Vector3(x, height(x, z) + .3, z), .8); } }
        if (f.t > 3.4) { this.live.delete(k); S[k * 4 + 1] = 0; }
      }
    } else if (this.clock > 1) this.clock = 0;
    if (this.dirty) { this.dirty = false; world.u.tState.value.needsUpdate = true; }
    const flame = (x, y, z, s) => { const r = Math.random(); fx.spark(x, y, z, (Math.random() - .5) * .6 + .4, 1.2 + Math.random() * 1.8 * s, (Math.random() - .5) * .6, r < .3 ? [1.9, .95, .25] : [1.6, .42, .05], (.6 + Math.random() * .8) * s, .4 + Math.random() * .4); if (r > .93) fx.puff(x, y + s, z, .5, 1.6, .2, [.16, .14, .15], .7 * s, 2, .4); };
    const cells = [...this.live.keys()], n = Math.min(cells.length, dt * 520); for (let i = 0; i < n; i++) { const k = cells[Math.floor(Math.random() * cells.length)], [x, z] = this.place(k), X = x + (Math.random() - .5), Z = z + (Math.random() - .5); flame(X, height(X, Z) + .2, Z, .8); }
    if (cells.length && Math.random() < .3) { const [x, z] = this.place(cells[Math.floor(Math.random() * cells.length)]); world.lamp({ x, y: height(x, z) + 1, z }, [1, .42, .1], 1.1); }
    const burning = [...ruin.fires.keys()]; for (let i = 0; i < Math.min(burning.length, dt * 300); i++) { const p = ruin.pieces[burning[Math.floor(Math.random() * burning.length)]], b = p.box, q = new THREE.Vector3(...[0, 1, 2].map(k => b.lo[k] + (b.hi[k] - b.lo[k]) * Math.random())).applyQuaternion(p.q).add(p.p); flame(q.x, q.y, q.z, 1); }
    for (const c of ruin.crowns) if (c.burning && c.burn < .85) for (let i = 0; i < dt * 70; i++) { const a = Math.random() * 6.283, r = Math.random() * 2.2, q = new THREE.Vector3(Math.cos(a) * r, c.piece.height * (.3 + Math.random() * .35), Math.sin(a) * r).applyQuaternion(c.piece.q).add(c.piece.p); flame(q.x, q.y, q.z, 1.5); }
  }
}
export { PIECES };
