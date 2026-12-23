// Solides convexes : une liste de faces, chaque face étant une boucle de points [x, y, z, u, v].
// u, v : distance en mètres aux bords de la face, pour peindre les arêtes. w, h : taille de la face.
export function box(sx, sy, sz) {
  const x = sx / 2, y = sy / 2, z = sz / 2;
  const face = (n, w, h, ...p) => ({ n, w, h, cap: false, p: p.map((q, i) => [...q, i === 1 || i === 2 ? w : 0, i > 1 ? h : 0]) });
  return [
    face([0, 0, 1], sx, sy, [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]), face([0, 0, -1], sx, sy, [x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]),
    face([1, 0, 0], sz, sy, [x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z]), face([-1, 0, 0], sz, sy, [-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z]),
    face([0, 1, 0], sx, sz, [-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]), face([0, -1, 0], sx, sz, [-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]),
  ];
}

// Prisme à n côtés, plus étroit en haut : un tronc.
export function prism(sides, bottom, top, height) {
  const ring = (r, y) => Array.from({ length: sides }, (_, i) => { const a = i / sides * Math.PI * 2; return [Math.cos(a) * r, y, -Math.sin(a) * r]; });
  const a = ring(bottom, -height / 2), b = ring(top, height / 2), flat = q => [...q, 9, 9], out = [];
  for (let i = 0; i < sides; i++) { const j = (i + 1) % sides, m = (i + .5) / sides * Math.PI * 2; out.push({ n: [Math.cos(m), 0, -Math.sin(m)], w: 18, h: 18, cap: false, p: [a[i], a[j], b[j], b[i]].map(flat) }); }
  out.push({ n: [0, 1, 0], w: 18, h: 18, cap: true, p: b.map(flat) }, { n: [0, -1, 0], w: 18, h: 18, cap: true, p: [...a].reverse().map(flat) });
  return out;
}

const dot = (n, p) => n[0] * p[0] + n[1] * p[1] + n[2] * p[2];

// Garde la partie où n·p >= d. La tranche est une nouvelle face plate. null s'il ne reste rien.
export function clip(faces, n, d, cap = true) {
  const out = [], rim = [];
  for (const f of faces) {
    const p = [], count = f.p.length;
    for (let i = 0; i < count; i++) {
      const a = f.p[i], b = f.p[(i + 1) % count], da = dot(n, a) - d, db = dot(n, b) - d;
      if (da >= 0) p.push(a);
      if (da >= 0 !== db >= 0) { const t = da / (da - db), q = a.map((v, k) => v + (b[k] - v) * t); p.push(q); rim.push(q); }
    }
    if (p.length > 2) out.push({ ...f, p });
  }
  if (!out.length) return null;
  if (rim.length > 2) {
    const c = [0, 1, 2].map(k => rim.reduce((s, q) => s + q[k], 0) / rim.length), m = n.map(v => -v);
    const t = Math.abs(m[0]) < .8 ? [1, 0, 0] : [0, 1, 0], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    let e = cross(t, m); const l = Math.hypot(...e); e = e.map(v => v / l); const g = cross(m, e), rel = q => [q[0] - c[0], q[1] - c[1], q[2] - c[2]];
    const loop = rim.map(q => ({ q, a: Math.atan2(dot(g, rel(q)), dot(e, rel(q))) })).sort((a, b) => a.a - b.a).filter((o, i, all) => !i || o.a - all[i - 1].a > 1e-4);
    if (loop.length > 2) out.push({ n: m, w: 18, h: 18, cap, p: loop.map(o => [o.q[0], o.q[1], o.q[2], 9, 9]) });
  }
  return out;
}

// Rocher : un bloc taillé par des plans au hasard.
export function boulder(sx, sy, sz, random, cuts = 9) {
  let f = box(sx, sy, sz);
  for (let i = 0; i < cuts; i++) {
    const a = random() * Math.PI * 2, y = random() * 1.7 - .6, r = Math.sqrt(Math.max(.05, 1 - Math.min(1, y * y))), n = [-Math.cos(a) * r, -y, -Math.sin(a) * r], l = Math.hypot(...n), m = n.map(v => v / l);
    const reach = Math.abs(m[0]) * sx / 2 + Math.abs(m[1]) * sy / 2 + Math.abs(m[2]) * sz / 2; f = clip(f, m, -reach * (.62 + random() * .2), false) ?? f;
  }
  for (const s of f) { s.w = s.h = 18; for (const q of s.p) q[3] = q[4] = 9; } return f;
}

export function bounds(faces) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const f of faces) for (const q of f.p) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); }
  return { lo, hi, size: Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) };
}
export const corners = faces => new Float32Array(faces.flatMap(f => f.p.flatMap(q => [q[0], q[1], q[2]])));
