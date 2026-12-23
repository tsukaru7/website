// Les bâtiments, montés pièce par pièce comme pour de vrai : c'est ce qui les fait s'écrouler juste.
import { box, prism, boulder, clip } from './shape.js';
import { SITES, TREES, height, streamZ, pathX, seeded } from './land.js';

export const KIND = { stone: 0, plaster: 1, wood: 2, roof: 3, bark: 4, rock: 5, window: 6, cloth: 7 };
const STONE = [[.4, .37, .35], [.47, .43, .38], [.34, .33, .35], [.5, .44, .36]], WOOD = [.27, .16, .09], PLASTER = [.86, .78, .63];

export function plan() {
  const R = seeded(29), pieces = [], pick = a => a[Math.floor(R() * a.length)];
  let site = null;
  // Position en mètres depuis le pied du bâtiment. turn : angles [x, y, z].
  const add = (kind, tint, faces, x, y, z, turn = [0, 0, 0], more = {}) => { const k = .92 + R() * .16; pieces.push({ kind: KIND[kind], tint: tint.map(v => v * k), faces, x: x + site.x, y: y + site.y, z: z + site.z, turn, group: site.name, ...more }); };
  const block = (kind, tint, x, y, z, sx, sy, sz, turn, more) => add(kind, tint, box(sx, sy, sz), x, y, z, turn, { size: [sx, sy, sz], ...more });
  const start = (name, x, z, y = height(x, z)) => { site = { name, x, z, y }; };

  // Le donjon : un appareil de pierres décalées, rang après rang.
  start('keep', SITES.keep.x, SITES.keep.z);
  { const half = 3.3, T = .85, H = .72, rows = 15;
    for (let j = 0; j < rows; j++) {
      const y = (j + .5) * H, swap = j % 2, long = half * 2, short = half * 2 - T * 2;
      for (const side of [-1, 1]) for (const across of [0, 1]) {
        const length = across === swap ? long : short, n = across === swap ? 5 : 3; let at = -length / 2;
        const cuts = Array.from({ length: n }, () => 1 + (R() - .5) * .3), total = cuts.reduce((a, b) => a + b);
        for (const c of cuts) {
          const l = c / total * length, m = at + l / 2; at += l;
          if (!across && side > 0 && j < 4 && Math.abs(m) < .95) continue; // la porte
          if (Math.abs(m) < .6 && (j === 7 || j === 11) && n === 5) continue; // les meurtrières
          const o = side * (half - T / 2); block('stone', pick(STONE), across ? o : m, y, across ? m : o, across ? T : l, H, across ? l : T);
        }
      }
      if (j === 6 || j === 13) for (let k = 0; k < 5; k++) block('wood', WOOD, 0, y, (k - 2) * 1.08, short + .1, .16, 1.02);
    }
    const top = rows * H;
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { const m = (k - 1.5) * 1.85; block('stone', pick(STONE), m, top - .1, s * (half + .16), 1.85, .5, .34); block('stone', pick(STONE), s * (half + .16), top - .1, m * .92, .34, .5, 1.7); }
    block('wood', WOOD, 0, 3.6 * H, half - T / 2, 2.6, .5, T + .06);
    for (const side of [-1, 1]) for (let k = 0; k < 4; k++) { const m = (k - 1.5) * 1.82; block('stone', pick(STONE), m, top + .42, side * (half - T / 2), .95, .84, T); if (k && k < 3) block('stone', pick(STONE), side * (half - T / 2), top + .42, m, T, .84, .95); }
    block('wood', WOOD, 2.2, top + 1.9, -2.2, .16, 5.4, .16); block('cloth', [.72, .1, .1], 1.2, top + 3.9, -2.2, 1.9, 1.15, .06);
  }

  // Une maison à colombages, son toit de tuiles et sa cheminée.
  const house = (name, sx, sz, wall, { panel, tile, chimney }) => {
    start(name, SITES[name].x, SITES[name].z);
    const X = sx / 2, Z = sz / 2, base = .5, n = Math.round(sx / 1.35), m = Math.round(sz / 1.35), top = base + wall;
    for (const s of [-1, 1]) { for (let k = 0; k < 3; k++) block('stone', pick(STONE), (k - 1) * (sx / 3), base / 2, s * Z, sx / 3, base, .42); for (let k = 0; k < 2; k++) block('stone', pick(STONE), s * X, base / 2, (k - .5) * (sz / 2 - .2), .42, base, sz / 2 - .22); }
    const side = (count, length, place, face) => {
      const step = length / count;
      for (let i = 0; i <= count; i++) if (face < 2 || (i && i < count)) place('wood', WOOD, -length / 2 + i * step, base + wall / 2, .24, wall, .26);
      for (let i = 0; i < count; i++) {
        const c = -length / 2 + (i + .5) * step, w = step - .24, door = face === 0 && i === Math.floor(count / 2), window = !door && (i + face) % 2 === (face === 0 ? 0 : 1) && w > .6;
        if (door) { place('wood', [.36, .2, .1], c, base + wall * .4, w, wall * .8, .12); place('plaster', panel, c, base + wall * .9, w, wall * .2, .16); continue; }
        place('plaster', panel, c, base + wall * .23, w, wall * .4, .16); place('wood', WOOD, c, base + wall * .455, w, .13, .2);
        if (window) place('window', [1, .78, .4], c, base + wall * .73, w, wall * .48, .1); else place('plaster', panel, c, base + wall * .76, w, wall * .48, .16);
      }
    };
    for (const s of [1, -1]) { side(n, sx, (k, t, a, y, w, h, d) => block(k, t, a, y, s * Z, w, h, d), s > 0 ? 0 : 1); side(m, sz, (k, t, a, y, w, h, d) => block(k, t, s * X, y, a, d, h, w), 2); }
    for (const s of [-1, 1]) { for (const e of [-1, 1]) block('wood', WOOD, e * sx / 4, top + .11, s * Z, sx / 2 + .14, .22, .3); block('wood', WOOD, s * X, top + .11, 0, .3, .22, sz - .3); }
    const slope = .8, rise = Math.tan(slope) * Z, eave = top + .22;
    for (const s of [-1, 1]) { // pignons en triangle, coupés en trois
      let f = box(.18, rise, sz); const c = Math.cos(slope), v = Math.sin(slope); f = clip(clip(f, [0, -c, -v], -c * rise / 2, false), [0, -c, v], -c * rise / 2, false);
      const cut = sz * .18, parts = [clip(f, [0, 0, 1], cut, false), clip(f, [0, 0, -1], cut, false), clip(clip(f, [0, 0, 1], -cut, false), [0, 0, -1], -cut, false)];
      for (const p of parts) add('plaster', panel, p, s * X, eave + rise / 2, 0);
    }
    const length = (Z + .55) / Math.cos(slope), rows = 5, cols = Math.round(sx / 1.25), over = sx + .9;
    for (const s of [-1, 1]) for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
      const d = (r + .5) / rows * length, l = length / rows; // du faîte vers le bas
      block('roof', tile, (k + .5) / cols * over - over / 2, eave + rise + .12 - Math.sin(slope) * d, s * Math.cos(slope) * d, over / cols, .17, l + .1, [s * (slope + .05), 0, 0]);
    }
    for (let k = 0; k < 3; k++) block('wood', WOOD, (k - 1) * over / 3, eave + rise + .2, 0, over / 3, .24, .26);
    if (chimney) for (let k = 0; k < 9; k++) block('rock', [.5, .3, .24], -X - .52, (k + .5) * .72, .4, .8 - (k > 5 ? .16 : 0), .72, .95 - (k > 5 ? .2 : 0));
  };
  house('cottage', 7.2, 5.2, 2.7, { panel: PLASTER, tile: [.62, .2, .12], chimney: true });
  house('barn', 6, 4.6, 2.3, { panel: [.5, .33, .19], tile: [.3, .33, .42], chimney: false });

  // Le cercle de pierres sur la colline.
  start('stones', SITES.stones.x, SITES.stones.z);
  const around = (a, r) => [Math.cos(a) * r, Math.sin(a) * r];
  for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283, [x, z] = around(a, 5), h = 3.3 + (i % 3 === 2 ? R() * 1.2 : 0); const f = boulder(1.15, h, .85, R, 5); add('rock', [.36, .36, .4], f, x, h / 2 - .05, z, [0, -a + 1.571, 0], { ground: true }); }
  for (const i of [0, 3, 6]) { const a = (i + .5) / 9 * 6.283, [x, z] = around(a, 4.75); block('rock', [.38, .38, .42], x, 3.5, z, 4.1, .55, .95, [0, -a + 1.571, 0]); }

  // Le pont : deux poutres et des planches.
  { const x = pathX(-2), z = streamZ(x); start('bridge', x, z, .02);
    for (const s of [-1, 1]) { block('wood', WOOD, s * .85, .1, 0, .24, .24, 7, [0, 0, 0], { ground: true }); for (const e of [-1, 0, 1]) block('wood', WOOD, s * 1.02, .62, e * 2.7, .16, 1, .16); block('wood', [.33, .2, .11], s * 1.02, 1.16, 0, .16, .13, 6.2); }
    for (let k = 0; k < 13; k++) block('wood', [.4, .26, .15], 0, .27, (k - 6) * .5, 2.2, .1, .46); }

  // Clôtures.
  const fence = (x0, z0, x1, z1) => {
    const length = Math.hypot(x1 - x0, z1 - z0), n = Math.round(length / 1.8), a = -Math.atan2(z1 - z0, x1 - x0);
    for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; start('fence' + x0 + i, x, z); block('wood', WOOD, 0, .5, 0, .16, 1.1, .16, [0, a, 0], { ground: true });
      if (i < n) { const ex = (x1 - x0) / n / 2, ez = (z1 - z0) / n / 2, y2 = height(x + ex * 2, z + ez * 2), dy = y2 - site.y; for (const h of [.45, .85]) block('wood', [.36, .23, .13], ex, h + dy / 2, ez, length / n, .12, .07, [0, a, Math.atan2(dy, length / n)]); } }
  };
  fence(-21, -11, -9.5, -9.8); fence(15, -5.5, 27, -7); fence(-9.3, 1.5, -4, 3.6);

  // Rochers à attraper.
  for (const [x, z, s] of [[-3.4, 5.4, 1], [5.6, 4.2, 1.25], [7.4, 5.6, .8], [-6.8, -4.6, 1.4], [10, -11.5, 1.2], [-2.2, -13.6, .9], [-1.4, -14.6, .7], [13, -16, 1.5], [-17, -10, 1.1], [3.4, 6.7, .6]]) { start('rock' + x, x, z); add('rock', [.33, .32, .34], boulder(1.5 * s, .95 * s, 1.2 * s, R), 0, .34 * s, 0, [0, R() * 6, 0], { ground: true }); }

  // Les troncs. La cime est peinte à part et suit son tronc.
  TREES.forEach(([x, z, s, sort], i) => { start('tree' + i, x, z); const pine = sort === 2, h = (pine ? 9 : 5.2) * s; add('bark', pine ? [.3, .19, .14] : [.32, .2, .15], prism(9, .36 * s, (pine ? .06 : .2) * s, h), 0, h / 2 - .12, 0, [0, i, 0], { ground: true, tree: i, height: h }); });
  return pieces;
}
