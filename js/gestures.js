// Lit la pose d'une main à partir de ses 21 points en 3D (mètres).
const SIGNS = { '1000': 'index', '1100': 'victory', '1110': 'three', '1001': 'horns', '0001': 'pinky' };
const FINGERS = [[5, 6, 8], [9, 10, 12], [13, 14, 16], [17, 18, 20]];
const sub = (a, b) => [a.x - b.x, a.y - b.y, a.z - b.z], len = v => Math.hypot(...v) || 1e-6;

// 1 = doigt tendu, négatif = replié. L'angle reste juste même si la main penche vers la caméra.
export function extensions(p) {
  return FINGERS.map(([base, joint, tip]) => { const a = sub(p[joint], p[base]), b = sub(p[tip], p[joint]); return (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (len(a) * len(b)); });
}

export function readPose(p, current = 'open') {
  const e = extensions(p), mean = e.reduce((a, b) => a + b) / 4, up = e.filter(v => v > .6).length, down = e.filter(v => v < .2).length;
  if (down === 4) return 'fist';
  // Un signe doit être franc : au moindre doute, il est ignoré.
  if (e.every(v => v > .72 || v < .15)) { const sign = SIGNS[e.map(v => (v > .72 ? 1 : 0)).join('')]; if (sign) return sign; }
  const pinch = len(sub(p[4], p[8])) / len(sub(p[0], p[9]));
  if (pinch < (current === 'pinch' ? .4 : .2) && e[0] < .9 && e[1] > .3 && e[2] > .3) return 'pinch';
  if (up >= 3 || (up >= 2 && mean > .55)) return 'open';
  return current === 'fist' && mean < .35 ? 'fist' : 'unsure';
}

// Durées à tenir, en ms. Poing et ouverture sont immédiats ; un signe doit être tenu exprès.
const HOLD = { fist: 45, open: 25, pinch: 450, index: 420, three: 420, horns: 420, pinky: 420, victory: 550 };
const QUIET = 700; // après un sort, aucun signe n'est écouté pendant ce délai

export class GestureReader {
  constructor() { this.current = 'open'; this.candidate = 'open'; this.since = 0; this.quietUntil = 0; this.progress = 0; }
  update(pose, now) {
    if (pose !== this.candidate) { this.candidate = pose; this.since = now; }
    this.progress = 0;
    if (pose === 'fist' || this.current === 'fist') this.quietUntil = now + QUIET;
    if (pose === this.current || pose === 'unsure') return this.current;
    const sign = pose !== 'fist' && pose !== 'open';
    // Poing chargé : seule une main vraiment ouverte lance le sort, les poses de passage ne comptent pas.
    if (sign && (this.current === 'fist' || now < this.quietUntil)) { this.since = now; return this.current; }
    const held = now - this.since;
    if (sign) this.progress = Math.min(1, held / HOLD[pose]);
    if (held >= HOLD[pose]) { this.current = pose; this.progress = 0; }
    return this.current;
  }
}
