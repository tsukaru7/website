// La forme du pays : relief, ruisseau, chemin, et l'emplacement de chaque chose.
export const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export const seeded = s => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
export const WATER = -.55, START = { x: 0, z: 12 };
export const SITES = { keep: { x: 5, z: -21, r: 6.5 }, cottage: { x: -13, z: -17, r: 6.5 }, barn: { x: 21, z: -13, r: 6 }, stones: { x: -27, z: -38, r: 9 } };
export const streamZ = x => -3.2 + Math.sin(x * .075 + .6) * 3.4 + x * .1;
export const pathX = z => Math.sin(z * .13 + .3) * 1.7 + 1.2 + smooth(-4, -17, z) * 3;
export const TREES = [ // x, z, taille, sorte (0 feuillu, 1 doré, 2 sapin)
  [-6.5, -9.5, 1.25, 0], [15.5, -7, 1.15, 1], [-20, -7, 1.1, 0], [-19.5, -25, 1.2, 2], [12.5, -31, 1.15, 0], [-5, -31, 1.3, 2], [-1.5, -36, 1.1, 1], [29, -22, 1.25, 0], [27, -4, 1.1, 2], [-30, -17, 1.2, 1], [19, -27, 1.2, 2], [-13, 4, 1.2, 1], [14.5, 6, 1.25, 0], [-24, 3, 1.2, 2],
];

export function height(x, z) {
  const d = Math.abs(z - streamZ(x)), dist = Math.hypot(x, z + 10);
  let y = (Math.sin(x * .13 + 1) * .5 + Math.sin(z * .16 + x * .06) * .5 + .35) * smooth(2.5, 11, d);
  y += Math.exp(-(((x + 27) / 15) ** 2 + ((z + 40) / 13) ** 2)) * 4.2 + smooth(44, 110, dist) * (5 + Math.sin(x * .045) * 5 + Math.sin(z * .05 + 2) * 4);
  for (const s of Object.values(SITES)) { const k = 1 - smooth(s.r, s.r + 6, Math.hypot(x - s.x, z - s.z)); if (k > 0) y += (level(s) - y) * k; }
  return y - 1.25 * (1 - smooth(.9, 2.9, d)) * (1 - smooth(60, 80, dist));
}
const level = s => (s.level ??= s === SITES.stones ? 3.6 : .35);
export const pathAt = (x, z) => (z > -18.5 ? 1 - smooth(.75, 1.35, Math.abs(x - pathX(z)) + Math.sin(z * 1.9) * .12) : 0);
export const yardAt = (x, z) => Math.max(1 - smooth(1.2, 2.2, Math.hypot((x + 13) / 1.6, z + 12.6)), 1 - smooth(1, 2, Math.hypot((x - 21) / 1.5, z + 8.4)));
