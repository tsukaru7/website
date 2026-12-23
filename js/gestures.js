// Transforme les 21 points d'une main en geste.
// Doigts levés, dans l'ordre index, majeur, annulaire, auriculaire.
const SIGNS = { '0000': 'fist', '1000': 'index', '1100': 'victory', '1110': 'three', '1001': 'horns', '0001': 'pinky' };
// Nombre d'images identiques exigées : un signe est plus long à valider,
// car la main passe par des poses intermédiaires quand elle s'ouvre.
const FRAMES = { open: 2, fist: 3, pinch: 3 };

export function classify(points, aspect, previous = 'open') {
  const d = (i, j) => Math.hypot((points[i].x - points[j].x) * aspect, points[i].y - points[j].y);
  const palm = Math.max(d(0, 9), d(5, 17), 1e-4);
  const up = [[8, 6], [12, 10], [16, 14], [20, 18]].map(([tip, joint]) => (d(tip, 0) > d(joint, 0) * 1.05 ? 1 : 0)).join('');
  if (up === '0000') return 'fist';
  // Seuil plus large pour relâcher que pour pincer : évite le clignotement.
  if (d(4, 8) / palm < (previous === 'pinch' ? .45 : .28)) return 'pinch';
  return SIGNS[up] ?? 'open';
}

export class GestureFilter {
  constructor() { this.current = this.candidate = 'open'; this.count = 0; }
  update(points, aspect) {
    const next = classify(points, aspect, this.current);
    this.count = next === this.candidate ? this.count + 1 : 1;
    this.candidate = next;
    if (next !== this.current && this.count >= (FRAMES[next] ?? 7)) this.current = next;
    return this.current;
  }
}
