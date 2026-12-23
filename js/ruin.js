// Tout ce qui se casse. Chaque pièce tient aux voisines ; ce qui n'est plus relié au sol tombe d'un bloc,
// et ce bloc éclate en touchant terre. Tout est noté au fil du temps, pour pouvoir revenir en arrière.
import * as THREE from 'three';
import RAPIER from '../vendor/rapier/rapier.mjs';
import { clip, bounds, corners } from './shape.js';
import { plan, KIND } from './build.js';
import { height, WATER } from './land.js';

export const PIECES = 1920, ROW = 64, CROWNS = PIECES; // les cimes occupent la fin de la table
const VERTS = 96000, BUSY = 340, RATE = 1 / 20;
const V = (x, y, z) => new THREE.Vector3(x, y, z), a = V(), b = V(), qa = new THREE.Quaternion(), up = V(0, 1, 0);
const BURNS = new Set([KIND.wood, KIND.roof, KIND.cloth, KIND.window, KIND.plaster]);

export class Ruin {
  static async create(world) { await RAPIER.init(); return new Ruin(world); }

  constructor(world) {
    this.world = world; this.pieces = []; this.chunks = new Set(); this.byCollider = new Map(); this.log = []; this.sinceLog = 0; this.checks = new Map(); this.fires = new Map(); this.rewinding = false; this.clock = 0;
    this.onImpact = () => {}; this.onBreak = () => {}; this.moved = true;
    this.physics = new RAPIER.World({ x: 0, y: -11, z: 0 }); this.physics.numSolverIterations = 3;
    this.earth = this.physics.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.buildGround(); this.buildMesh();
    for (const p of plan()) this.born(p);
    this.crowns = this.pieces.filter(p => p.tree !== undefined).map(p => { p.crown = p.tree; return { piece: p, burn: 0, burning: false, x: p.p.x, z: p.p.z }; });
    this.link(); this.count = this.pieces.length; this.logged = this.pieces.map(() => new Float32Array(7)); this.pieces.forEach(p => this.note(p)); this.physics.step(); this.write(true);
  }

  buildGround() {
    const n = 92, size = 150, points = new Float32Array((n + 1) ** 2 * 3), index = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = (i / n - .5) * size, z = (j / n - .5) * size - 10; points.set([x, height(x, z), z], (j * (n + 1) + i) * 3); }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * (n + 1) + i; index.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2); }
    this.ground = this.physics.createCollider(RAPIER.ColliderDesc.trimesh(points, new Uint32Array(index)).setFriction(1), this.earth);
  }

  // Un seul maillage pour toutes les pièces : leur position est lue dans une texture. Un seul dessin par image.
  buildMesh() {
    const g = this.geometry = new THREE.BufferGeometry(), attribute = (name, n) => { const at = new THREE.BufferAttribute(new Float32Array(VERTS * n), n); g.setAttribute(name, at); return at; };
    this.at = { position: attribute('position', 3), normal: attribute('normal', 3), tint: attribute('aTint', 3), info: attribute('aInfo', 4), face: attribute('aFace', 4) };
    this.used = 0; g.setDrawRange(0, 0); this.table = this.world.table; this.world.addSolids(g);
  }

  born(o) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.turn ?? [0, 0, 0]), 'YXZ')), box = bounds(o.faces);
    const p = { id: this.pieces.length, faces: o.faces, kind: o.kind, tint: o.tint, size: o.size, group: o.group, tree: o.tree, height: o.height, box, reach: box.size * .87, p: V(o.x, o.y, o.z), q, state: 'home', bonds: new Set(), ground: !!o.ground, burn: 0, cutAt: -99 };
    this.pieces.push(p); this.emit(p); this.fix(p); return p;
  }

  // Écrit les triangles d'une pièce dans le maillage commun.
  emit(p) {
    const { position, normal, tint, info, face } = this.at, first = this.used;
    for (const f of p.faces) for (let i = 1; i < f.p.length - 1; i++) for (const q of [f.p[0], f.p[i], f.p[i + 1]]) {
      if (this.used >= VERTS) return; const k = this.used++;
      position.setXYZ(k, q[0], q[1], q[2]); normal.setXYZ(k, ...f.n); tint.setXYZ(k, ...p.tint); info.setXYZW(k, p.id, p.kind, f.cap ? 1 : 0, f.cap ? p.cutAt : -99); face.setXYZW(k, q[3], q[4], f.w, f.h);
    }
    for (const at of Object.values(this.at)) { at.addUpdateRange(first * at.itemSize, (this.used - first) * at.itemSize); at.needsUpdate = true; } this.geometry.setDrawRange(0, this.used);
  }

  collider(p) {
    const s = p.size, m = .012; let d = s && !p.cut ? RAPIER.ColliderDesc.cuboid(Math.max(.02, s[0] / 2 - m), Math.max(.02, s[1] / 2 - m), Math.max(.02, s[2] / 2 - m)) : RAPIER.ColliderDesc.convexHull(corners(p.faces));
    d ??= RAPIER.ColliderDesc.ball(.12); return d.setFriction(.75).setRestitution(.05).setDensity([2.2, 1, .7, 1, .8, 2.4, .6, .2][p.kind]);
  }
  fix(p) { const c = this.physics.createCollider(this.collider(p).setTranslation(p.p.x, p.p.y, p.p.z).setRotation(p.q), this.earth); p.collider = c; this.byCollider.set(c.handle, p); }
  unfix(p) { if (p.collider) { this.byCollider.delete(p.collider.handle); this.physics.removeCollider(p.collider, false); p.collider = null; } }

  // Relie entre elles les pièces qui se touchent.
  link() {
    const groups = Map.groupBy ? Map.groupBy(this.pieces, p => p.group) : this.pieces.reduce((m, p) => m.set(p.group, [...(m.get(p.group) ?? []), p]), new Map()), pad = .05;
    this.groups = groups;
    for (const list of groups.values()) {
      for (const p of list) { const lo = V(1e9, 1e9, 1e9), hi = V(-1e9, -1e9, -1e9); for (const f of p.faces) for (const q of f.p) { a.set(q[0], q[1], q[2]).applyQuaternion(p.q).add(p.p); lo.min(a); hi.max(a); } p.lo = lo; p.hi = hi; }
      const floor = Math.min(...list.map(p => p.lo.y)); for (const p of list) if (p.lo.y < floor + .1 && list.length > 40) p.ground = true;
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const p = list[i], q = list[j]; if (p.lo.x - pad < q.hi.x && q.lo.x - pad < p.hi.x && p.lo.y - pad < q.hi.y && q.lo.y - pad < p.hi.y && p.lo.z - pad < q.hi.z && q.lo.z - pad < p.hi.z) { p.bonds.add(q.id); q.bonds.add(p.id); } }
      // section de chaque étage intact, pour savoir quand un mur est trop entamé
      if (list.length > 40) { const top = Math.max(...list.map(p => p.hi.y)); list.levels = []; for (let y = floor + .5; y < top - 1; y += .72) list.levels.push({ y, area: this.section(list, y).area }); }
    }
    // Une pièce qui flotte d'un cheveu (drapeau, volet) s'accroche à sa plus proche voisine tenue.
    for (const list of groups.values()) for (;;) {
      const held = new Set(), queue = list.filter(p => p.ground); for (const p of queue) held.add(p.id); while (queue.length) for (const id of queue.pop().bonds) if (!held.has(id)) { held.add(id); queue.push(this.pieces[id]); }
      const loose = list.filter(p => !held.has(p.id)); if (!loose.length) break; let best = null, far = 1e9;
      const gap = (p, q) => Math.hypot(...['x', 'y', 'z'].map(k => Math.max(0, p.lo[k] - q.hi[k], q.lo[k] - p.hi[k]))); for (const p of loose) for (const q of list) if (held.has(q.id)) { const d = gap(p, q); if (d < far) { far = d; best = [p, q]; } }
      if (!best) { loose[0].ground = true; continue; } best[0].bonds.add(best[1].id); best[1].bonds.add(best[0].id); this.glued = (this.glued ?? 0) + 1;
    }
    for (const p of this.pieces) p.bonds0 = new Set(p.bonds);
  }
  section(list, y) { let area = 0, x = 0, z = 0; for (const p of list) if (p.state === 'home' && p.lo && p.lo.y < y && p.hi.y > y && !p.thin) { const s = (p.hi.x - p.lo.x) * (p.hi.z - p.lo.z); area += s; x += p.p.x * s; z += p.p.z * s; } return { area, x: x / (area || 1), z: z / (area || 1) }; }

  distance(p, at) { a.copy(at).sub(p.p).applyQuaternion(qa.copy(p.q).invert()); const { lo, hi } = p.box; return Math.hypot(Math.max(lo[0] - a.x, 0, a.x - hi[0]), Math.max(lo[1] - a.y, 0, a.y - hi[1]), Math.max(lo[2] - a.z, 0, a.z - hi[2])); }

  // Un corps physique fait d'une ou plusieurs pièces soudées.
  body(list, velocity, spin) {
    const c = V(); for (const p of list) c.add(p.p); c.multiplyScalar(1 / list.length);
    const body = this.physics.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(c.x, c.y, c.z).setLinvel(velocity.x, velocity.y, velocity.z).setAngvel(spin ?? { x: 0, y: 0, z: 0 }).setAngularDamping(.35).setLinearDamping(.04));
    const chunk = { body, list, rel: [], last: velocity.clone(), age: 0 }; body.chunk = chunk;
    for (const p of list) {
      this.unfix(p); p.state = 'loose'; p.chunk = chunk; const r = p.p.clone().sub(c); chunk.rel.push({ p: r, q: p.q.clone() });
      const col = this.physics.createCollider(this.collider(p).setTranslation(r.x, r.y, r.z).setRotation(p.q), body); this.byCollider.set(col.handle, p); p.collider = col;
      if (p.crown !== undefined) { const at = V(0, p.height * .42, 0).applyQuaternion(p.q).add(r); this.physics.createCollider(RAPIER.ColliderDesc.ball(p.height * .22).setTranslation(at.x, at.y, at.z).setDensity(.04).setFriction(1), body); }
    }
    this.chunks.add(chunk); this.moved = true; return chunk;
  }
  drop(chunk) { for (const p of chunk.list) { if (p.collider) this.byCollider.delete(p.collider.handle); p.collider = null; p.chunk = null; } this.physics.removeRigidBody(chunk.body); this.chunks.delete(chunk); }

  // Regroupe des pièces voisines en paquets d'au plus `most`.
  clusters(list, most) {
    const left = new Set(list.map(p => p.id)), out = [];
    for (const p of list) { if (!left.has(p.id)) continue; const pack = [], queue = [p.id]; left.delete(p.id); while (queue.length) { const q = this.pieces[queue.shift()]; pack.push(q); for (const id of q.bonds) if (left.has(id) && pack.length + queue.length < most) { left.delete(id); queue.push(id); } } out.push(pack); }
    return out;
  }
  shatter(chunk, most) {
    const v = chunk.body.linvel(), w = chunk.body.angvel(), t = chunk.body.translation(), list = chunk.list; this.pull(chunk); this.drop(chunk); const spin = V(w.x, w.y, w.z), made = [];
    for (const pack of this.clusters(list, most)) { b.set(0, 0, 0); for (const p of pack) b.add(p.p); b.multiplyScalar(1 / pack.length).sub(t); const speed = spin.clone().cross(b).add(v); made.push(this.body(pack, speed, spin.clone().multiplyScalar(.6))); } return made;
  }

  // Ce qui n'est plus tenu par le sol se détache d'un bloc.
  settle(push) {
    const seen = new Set(), walk = first => { const out = [], queue = [first]; seen.add(first.id); while (queue.length) { const p = queue.pop(); out.push(p); for (const id of p.bonds) { const q = this.pieces[id]; if (q.state === 'home' && !seen.has(id) && q.bonds.has(p.id)) { seen.add(id); queue.push(q); } } } return out; };
    for (const p of this.pieces) if (p.ground && p.state === 'home' && !seen.has(p.id)) walk(p);
    const made = []; for (const p of this.pieces) if (p.state === 'home' && !seen.has(p.id)) { const list = walk(p), m = push?.(list) ?? {}; const c = this.body(list, m.v ?? V(), m.w); if (m.slick) { c.slick = true; for (let i = 0; i < c.body.numColliders(); i++) { const k = c.body.collider(i); k.setFriction(.02); k.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min); } } made.push(c); }
    return made;
  }
  loosen(p) { if (p.state !== 'home') return; if (p.group) this.checks.set(p.group, this.clock + .35); this.body([p], V()); }

  // Un choc : tout ce qui est dans le rayon part, le reste est secoué.
  hit(at, radius, power, lift = .35) {
    const list = this.pieces.filter(p => p.state === 'home' && this.distance(p, at) < radius * (.8 + Math.random() * .4));
    for (const p of list) this.loosen(p);
    for (const chunk of [...this.chunks]) if (chunk.list.length > 1 && chunk.list.some(p => this.distance(p, at) < radius * 1.2)) this.shatter(chunk, this.pack(2));
    this.push(at, radius * 2.2, power, lift); this.settle(() => ({ v: V(0, -.2, 0) })); if (list.length) this.onBreak(at, list.length); return list.length;
  }
  push(at, radius, power, lift) {
    for (const { body, list } of this.chunks) {
      const t = body.translation(); a.set(t.x, t.y, t.z).sub(at); let d = a.length(); if (list.length > 1 || list[0].tree !== undefined) d = Math.min(...list.map(p => this.distance(p, at))) + .3, a.set(t.x, t.y, t.z).sub(at);
      if (d > radius) continue; const k = power * (1 - d / radius) ** .7 / (1 + list.length * .02) * (.7 + Math.random() * .5); a.normalize(); a.y = Math.max(a.y, 0) + lift; a.multiplyScalar(k); const v = body.linvel();
      body.setLinvel({ x: v.x + a.x, y: v.y + a.y, z: v.z + a.z }, true); const s = Math.min(8, k * .5); body.setAngvel({ x: (Math.random() - .5) * s, y: (Math.random() - .5) * s, z: (Math.random() - .5) * s }, true);
      if (list[0].tree !== undefined) { const l = Math.hypot(a.x, a.z) || 1; body.setAngvel({ x: a.z / l * 1.6, y: 0, z: -a.x / l * 1.6 }, true); body.setLinvel({ x: a.x * .35, y: 1, z: a.z * .35 }, true); }
    }
  }
  pack(n) { const load = this.chunks.size / BUSY; return load > 1 ? 40 : load > .6 ? n * 4 : n; }

  // Tranche tout ce que le plan traverse. inside(point) dit si l'endroit est bien sous le trait.
  cut(n, d, inside, push) {
    const sides = new Map(), born = [], list = this.pieces.filter(p => p.state === 'home' || p.state === 'loose'), broken = new Set(); let count = 0;
    for (const p of list) { if (!inside(p.p, p.reach)) continue; const s = n.dot(p.p) - d; sides.set(p.id, s > 0 ? 1 : -1); if (Math.abs(s) > p.reach || this.pieces.length > PIECES - 24 || this.used > VERTS - 900) continue;
      const m = n.clone().applyQuaternion(qa.copy(p.q).invert()), l = [m.x, m.y, m.z], over = clip(p.faces, l, -s), under = clip(p.faces, l.map(v => -v), s); if (!over || !under) continue;
      const depth = f => { let k = 0; for (const g of f) for (const q of g.p) k = Math.max(k, Math.abs(q[0] * l[0] + q[1] * l[1] + q[2] * l[2] + s)); return k; }; if (depth(over) < .05 || depth(under) < .05) continue;
      if (p.chunk) broken.add(p.chunk); const kids = [over, under].map((faces, i) => this.half(p, faces, i ? -1 : 1, m, s)); sides.set(p.id, 0); p.kids = kids; born.push({ parent: p, kids }); count++;
    }
    for (const chunk of [...this.chunks]) if (chunk.list.some(p => sides.has(p.id)) && (broken.has(chunk) || new Set(chunk.list.map(p => sides.get(p.id) ?? 9)).size > 1)) {
      const v = chunk.body.linvel(), speed = V(v.x, v.y, v.z), parts = [[], []]; for (const p of chunk.list) for (const q of p.kids && sides.get(p.id) === 0 ? p.kids : [p]) parts[(q.side ?? (sides.get(q.id) || (n.dot(q.p) - d > 0 ? 1 : -1))) > 0 ? 0 : 1].push(q);
      this.drop(chunk); for (const k of [0, 1]) if (parts[k].length) this.body(parts[k], speed.clone().addScaledVector(n, k ? 0 : 1.5 * Math.sign(n.y || 1)));
    }
    // Rien ne tient plus à travers la coupe ; de chaque côté, chaque moitié garde ses voisines.
    for (const { parent: p, kids } of born) if (p.wasHome) for (const k of kids) for (const id of p.bonds) { const q = this.pieces[id], t = sides.get(id); for (const o of t === 0 && q.kids ? q.kids : [q]) if (o.state === 'home' && (o.side ?? t ?? k.side) === k.side) { k.bonds.add(o.id); o.bonds.add(k.id); } }
    for (const [id, s] of sides) if (s) { const p = this.pieces[id]; for (const o of [...p.bonds]) { const t = sides.get(o) ?? this.pieces[o].side; if (t && t !== s) { p.bonds.delete(o); this.pieces[o].bonds.delete(id); } } }
    for (const { kids } of born) for (const k of kids) { k.bonds0 = new Set(k.bonds); this.checks.set(k.group, this.clock + .9); }
    for (const { parent } of born) { this.pending.push({ parent, kids: parent.kids }); parent.kids = null; for (const k of [parent]) k.side = undefined; }
    const made = this.settle(push); for (const { kids } of born) for (const k of kids) k.side = undefined; this.moved = true; return { count, made };
  }
  half(p, faces, side, m, s) {
    const k = { ...p, id: this.pieces.length, faces, box: bounds(faces), cut: true, bonds: new Set(), cutAt: this.world.time, state: p.state, chunk: null, collider: null, side, p: p.p.clone(), q: p.q.clone(), crown: undefined, thin: true }; k.reach = Math.hypot(...[0, 1, 2].map(i => Math.max(-k.box.lo[i], k.box.hi[i])));
    if (side === 1) { p.wasHome = p.state === 'home'; if (p.wasHome) this.unfix(p); p.state = 'gone'; }
    if (p.wasHome) { k.state = 'home'; if (p.ground) { let low = 1e9, all = 1e9; const y = f => { for (const g of f) for (const q of g.p) all = Math.min(all, a.set(q[0], q[1], q[2]).applyQuaternion(p.q).y); return all; }; low = y(p.faces); all = 1e9; k.ground = y(faces) < low + .06; } }
    else k.state = 'loose';
    if (p.crown !== undefined && (m.y * p.height * .3 + s > 0 ? 1 : -1) === side) { k.crown = p.crown; this.crowns[p.crown].piece = k; }
    this.pieces.push(k); this.logged.push(new Float32Array(7)); this.logged[p.id].forEach((v, i) => { this.logged[k.id][i] = v; }); this.emit(k); if (k.state === 'home') this.fix(k); return k;
  }
  pending = [];

  // Un étage trop entamé cède, et tout ce qu'il portait bascule du côté du trou.
  check(name) {
    const list = this.groups.get(name); if (!list?.levels) return; const home = list.filter(p => p.state === 'home');
    for (const l of list.levels) {
      const s = this.section(home, l.y), above = home.filter(p => p.p.y > l.y); if (above.length < 6 || !l.area) continue; let x = 0, z = 0; for (const p of above) { x += p.p.x; z += p.p.z; } x = x / above.length - s.x; z = z / above.length - s.z; const off = Math.hypot(x, z);
      if (s.area / l.area > .42 && off < 1.5) continue;
      for (const p of above) for (const id of [...p.bonds]) if (this.pieces[id].p.y <= l.y) { p.bonds.delete(id); this.pieces[id].bonds.delete(p.id); }
      const k = off > .05 ? .5 / off : 0; this.settle(() => ({ v: V(x * k, 0, z * k), w: { x: z * k * .5, y: 0, z: -x * k * .5 } })); this.onBreak(above[0].p, above.length); return;
    }
  }

  ignite(p) { if (!BURNS.has(p.kind) || p.state === 'gone' || this.fires.has(p.id) || p.burn > .9 || this.fires.size > 70) return; this.fires.set(p.id, 0); }
  igniteNear(at, r) { for (const p of this.pieces) if (BURNS.has(p.kind) && p.state !== 'gone' && this.distance(p, at) < r) this.ignite(p); for (const c of this.crowns) if (c.piece.state !== 'gone' && c.burn < .05 && Math.hypot(at.x - c.piece.p.x, at.z - c.piece.p.z) < r + 1 && at.y < c.piece.p.y + c.piece.height) c.burning = true; }
  burn(dt) {
    for (const [id, t] of this.fires) { const p = this.pieces[id]; if (p.state === 'gone') { this.fires.delete(id); continue; } p.burn = Math.min(1, p.burn + dt / 5); this.fires.set(id, t + dt); if (Math.random() < dt * .4) for (const o of p.bonds) if (Math.random() < .45) this.ignite(this.pieces[o]); if (t > 6) { this.fires.delete(id); if (p.state === 'home' && p.kind !== KIND.plaster) { this.loosen(p); this.settle(); } } }
    for (const c of this.crowns) if (c.burning) { c.burn = Math.min(1, c.burn + dt / 8); if (c.burn >= 1) c.burning = false; }
  }

  ray(from, dir, far = 90, skip) {
    const r = this.physics.castRayAndGetNormal(new RAPIER.Ray(from, dir), far, true, undefined, undefined, undefined, skip); if (!r) return null; const t = r.timeOfImpact ?? r.toi;
    return { point: V(from.x + dir.x * t, from.y + dir.y * t, from.z + dir.z * t), normal: V(r.normal.x, r.normal.y, r.normal.z), piece: this.byCollider.get(r.collider.handle) ?? null, distance: t };
  }

  pull(chunk) { const t = chunk.body.translation(), r = chunk.body.rotation(); qa.set(r.x, r.y, r.z, r.w); chunk.list.forEach((p, i) => { p.p.copy(chunk.rel[i].p).applyQuaternion(qa).add(t); p.q.copy(qa).multiply(chunk.rel[i].q); }); }

  update(dt) {
    if (this.rewinding) return; this.clock += dt;
    for (const [name, at] of this.checks) if (this.clock > at) { this.checks.delete(name); this.check(name); }
    if (this.fires.size || this.crowns.some(c => c.burning)) this.burn(dt);
    if (dt > 0 && this.chunks.size) {
      this.physics.timestep = Math.min(dt, .034); this.physics.step(); const burst = [];
      for (const c of this.chunks) {
        if (c.body.isSleeping()) continue; this.moved = true; c.age += dt; this.pull(c); const v = c.body.linvel(), t = c.body.translation(), dv = Math.hypot(v.x - c.last.x, v.y - c.last.y + 11 * dt, v.z - c.last.z), speed = c.last.length(); c.last.set(v.x, v.y, v.z);
        if (t.y < height(t.x, t.z) - 1.5) { c.body.setTranslation({ x: t.x, y: height(t.x, t.z) + 1, z: t.z }, true); c.body.setLinvel({ x: 0, y: 0, z: 0 }, true); }
        if (t.y < WATER) c.body.setLinvel({ x: v.x * .94, y: v.y * .94, z: v.z * .94 }, false);
        if (dv > 2 && c.age > .08) { this.onImpact(t, dv, c.list.length, c.list[0].kind); if (c.list.length > 1 && dv > 2.6 && !c.held && !(c.slick && c.age < .3)) burst.push([c, dv]); if (c.held !== true && speed > 11) this.smash(c, t); }
        // Un gros bloc amorti par les débris éclate quand même en fin de chute.
        if (c.list.length > 1 && !c.held) { if (-v.y > (c.fall ?? 0)) c.fall = -v.y; else if (c.fall > 2.6 && -v.y < c.fall * .4 && !burst.some(b => b[0] === c)) { this.onImpact(t, c.fall, c.list.length, c.list[0].kind); burst.push([c, c.fall]); } }
      }
      for (const [c, dv] of burst) if (this.chunks.has(c)) this.shatter(c, this.pack(Math.max(1, Math.ceil(c.list.length / (dv * 1.6)))));
    }
    if (this.moved && (this.sinceLog += dt) >= RATE) this.record();
  }
  // Une pièce lancée vite casse ce qu'elle touche.
  smash(c, t) { if (this.clock - (this.smashed ?? -1) < .05) return; const at = V(t.x, t.y, t.z), mass = Math.min(1.7, c.list[0].reach * .8 + c.list.length * .04); if (!this.pieces.some(p => p.state === 'home' && this.distance(p, at) < mass + .5)) return; this.smashed = this.clock; this.hit(at, mass + .45, 5, .15); }

  // ---- le temps ----
  note(p) { this.logged[p.id].set([p.p.x, p.p.y, p.p.z, p.q.x, p.q.y, p.q.z, p.q.w]); p.loggedHome = p.state === 'home'; p.loggedBurn = p.burn; }
  record() {
    this.sinceLog = 0; const ids = [], data = [];
    for (const p of this.pieces) { if (p.state === 'gone') continue; const l = this.logged[p.id], moved = Math.abs(l[0] - p.p.x) + Math.abs(l[1] - p.p.y) + Math.abs(l[2] - p.p.z) > .004 || Math.abs(l[3] - p.q.x) + Math.abs(l[4] - p.q.y) + Math.abs(l[5] - p.q.z) > .003; if (moved || p.loggedHome !== (p.state === 'home') || p.burn - (p.loggedBurn ?? 0) > .08) { ids.push(p.id); data.push(...l, p.loggedHome === false ? 0 : 1, p.loggedBurn ?? 0); this.note(p); } }
    const crowns = this.crowns.some(c => c.burning) ? this.crowns.map(c => c.burn) : null;
    if (ids.length || this.pending.length || crowns) this.log.push({ ids: new Uint16Array(ids), data: new Float32Array(data), cuts: this.pending, crowns }); this.pending = [];
  }
  get past() { return this.log.length; }
  freeze() { this.record(); this.rewinding = true; this.fires.clear(); this.checks.clear(); this.crowns.forEach(c => { c.burning = false; }); for (const c of [...this.chunks]) this.drop(c); this.back = 0; }
  rewind(dt) {
    this.back += dt * (28 + Math.min(80, this.log.length * .16)); this.moved = true;
    while (this.back >= 1 && this.log.length) {
      this.back--; const e = this.log.pop();
      e.ids.forEach((id, i) => { const p = this.pieces[id], k = i * 9, d = e.data; if (p.state === 'gone') return; p.p.set(d[k], d[k + 1], d[k + 2]); p.q.set(d[k + 3], d[k + 4], d[k + 5], d[k + 6]); p.burn = d[k + 8]; const home = d[k + 7] === 1; if (home && p.state !== 'home') { p.state = 'home'; p.bonds = new Set(p.bonds0); this.fix(p); } this.note(p); });
      for (const { parent, kids } of e.cuts) { for (const k of kids) { this.unfix(k); k.state = 'gone'; if (k.crown !== undefined) this.crowns[k.crown].piece = parent; } parent.p.copy(kids[0].p); parent.q.copy(kids[0].q); parent.state = parent.wasHome ? 'home' : 'loose'; if (parent.wasHome) { parent.bonds = new Set(parent.bonds0); this.fix(parent); } this.note(parent); }
      if (e.crowns) e.crowns.forEach((v, i) => { this.crowns[i].burn = v; });
    }
    if (!this.log.length) { this.crowns.forEach(c => { c.burn = 0; }); this.trim(); return false; } return true;
  }
  // Revenu au tout début : on rend la place prise par les morceaux coupés.
  trim() { if (this.pieces.length === this.count || this.pieces.some((p, i) => i < this.count && p.state !== 'home')) return; const old = this.pieces.splice(this.count); this.logged.length = this.count; this.table.clear(this.count, this.count + old.length); for (const p of this.pieces) { p.bonds0 = new Set([...p.bonds0].filter(id => id < this.count)); p.bonds = new Set(p.bonds0); } this.used = this.intact ?? this.used; this.geometry.setDrawRange(0, this.used); }
  release() { this.rewinding = false; for (const p of this.pieces) if (p.state === 'loose') this.body([p], V()); }

  write(all) {
    if (!all && !this.moved && !this.fires.size && !this.crowns.some(c => c.burning)) return false; if (all) this.intact = this.used;
    for (const p of this.pieces) this.table.set(p.id, p.p, p.q, p.state === 'gone' ? -1 : p.burn);
    this.crowns.forEach((c, i) => this.table.set(CROWNS + i, c.piece.p, c.piece.q, c.burn)); this.table.texture.needsUpdate = true; const moved = this.moved; this.moved = false; return moved || all;
  }
}
