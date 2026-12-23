// Transforme les 21 points d'une main en geste : 'open', 'pinch' ou 'fist'.
const dist = (a, b, aspect) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);

export function classify(points, aspect, previous = 'open') {
  const d = (i, j) => dist(points[i], points[j], aspect);
  const palm = Math.max(d(0, 9), d(5, 17), 1e-4);
  // Doigt replié : son bout est plus près du poignet que son articulation.
  const curled = [[8, 6], [12, 10], [16, 14], [20, 18]].filter(([tip, joint]) => d(tip, 0) < d(joint, 0)).length;
  if (curled >= (previous === 'fist' ? 3 : 4)) return 'fist';
  // Seuil plus large pour relâcher que pour pincer : évite le clignotement.
  if (d(4, 8) / palm < (previous === 'pinch' ? 0.45 : 0.28)) return 'pinch';
  return 'open';
}

// Un geste n'est accepté qu'après plusieurs images identiques.
export class GestureFilter {
  constructor(frames = 3) { this.frames = frames; this.current = 'open'; this.candidate = 'open'; this.count = 0; }
  update(points, aspect) {
    const next = classify(points, aspect, this.current);
    if (next === this.current) { this.count = 0; this.candidate = next; return this.current; }
    this.count = next === this.candidate ? this.count + 1 : 1;
    this.candidate = next;
    if (this.count >= this.frames) { this.current = next; this.count = 0; }
    return this.current;
  }
}
