// Les sorts. Poing fermé : le sort se prépare ou reste tenu. Main ouverte : il part.
import * as THREE from 'three';
import { Hand } from './hand.js';
import { Sigil } from './sigil.js';
import { height, WATER } from './land.js';
import { KIND } from './build.js';

export const POWERS = [
  { id: 'fire', name: 'Feu', css: '#ff7a24', sides: 3 }, { id: 'boom', name: 'Explosion', css: '#ff3d2e', sides: 8 }, { id: 'hole', name: 'Trou noir', css: '#b678ff', sides: 5 },
  { id: 'wind', name: 'Tornade', css: '#a8f0dc', sides: 4 }, { id: 'grab', name: 'Attraper', css: '#8fd0ff', sides: 6 }, { id: 'time', name: 'Temps', css: '#ffd976', sides: 12 },
];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = s => (Math.random() - .5) * 2 * s, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), UP = V(0, 1, 0);
const GATHER = 2.3, HIGH = [2.5, 6, 10, 14.5, 19.5, 26], WIDE = [8, 4.4, 6.6, 3.6, 10, 2.8];

export class Spells {
  constructor(world, ruin, fire, fx, sound) {
    Object.assign(this, { world, ruin, fire, fx, sound }); this.index = 0; this.charge = [0, 0]; this.was = ['open', 'open']; this.act = [null, null]; this.block = [false, false]; this.trail = [[], []]; this.lead = 0; this.wheel = null; this.casts = 0; this.cuts = 0; this.rewinds = 0; this.shots = []; this.slow = 0; this.pace = 1;
    this.hands = [new Hand(world), new Hand(world)]; this.marks = [0, 1].map(() => new Sigil(world, 6, true)); this.rings = HIGH.map((_, i) => new Sigil(world, [8, 4, 6, 3, 5, 3][i])); this.dial = new Sigil(world, 12); this.lens = new Sigil(world, 8, true); this.buildHole(); this.buildTwister(); this.buildBall(); this.buildStroke();
    ruin.onImpact = (at, dv, n, kind) => { sound.knock(dv + n * .1, kind === KIND.wood); if (dv > 4 || n > 4) { fx.dust(at, Math.min(9, 1 + n * .15 + dv * .25), Math.min(3, .5 + n * .03 + dv * .06)); if (n > 25) world.shake = Math.max(world.shake, .7); } };
    ruin.onBreak = (at, n) => { sound.knock(8); fx.dust(at, Math.min(16, 3 + n * .5), Math.min(3, .8 + n * .06)); };
  }
  get power() { return POWERS[this.index]; }
  select(i) { if (this.act.some(a => a)) return; this.index = i; this.sound.select(); }

  // Où tombe le regard de la main : un mur, un arbre, le sol, ou loin dans le ciel.
  aim(hand, skip) {
    const from = this.world.camera.position, dir = this.world.project(hand.x, hand.y, 1, V()).sub(from), hit = this.ruin.ray(from, dir, 85, skip);
    return hit ? { ...hit, dir } : { point: from.clone().addScaledVector(dir, 45), normal: dir.clone().negate(), piece: null, dir, sky: true };
  }
  // Ouvrir la main la fait bouger : le sort part vers le point visé juste avant.
  remember(i, hand) { const log = this.trail[i], now = this.world.real; log.push({ at: now, ...this.aim(hand, this.act[i]?.chunk?.body) }); while (log.length > 2 && now - log[1].at > this.lead) log.shift(); return log.at(-1); }
  palm(hand) { return this.world.project(hand.x, hand.y + .1, 2.6, V()); }

  // real : temps de la vraie vie. Rend le temps du monde.
  update(real, hands) {
    const { world } = this; this.slow = Math.max(0, this.slow - real); let pace = this.slow > .55 ? .03 : this.slow > 0 ? .03 + .97 * (1 - this.slow / .55) ** 2 : 1; if (this.stroke.live) pace = .05; if (this.repair || this.act.some(a => a?.id === 'time')) pace = 0; this.pace = pace; const dt = real * pace;
    hands.forEach((hand, i) => {
      const g = hand.seen ? hand.gesture : 'lost', was = this.was[i]; this.was[i] = g; if (g === 'open' || g === 'lost') this.block[i] = false; const aim = hand.seen ? this.remember(i, hand) : null;
      if (this.wheel?.hand === i) this.spin(hand, g); else if (g === 'victory' && was !== 'victory' && !this.wheel && !this.act.some(a => a) && !this.stroke.live) { this.wheel = { hand: i, x: clamp(hand.x, .2, .8), y: clamp(hand.y, .32, .62), pick: this.index }; this.opened = true; this.sound.select(); }
      if (g === 'index' && !this.act.some(a => a) && !this.wheel && !this.stroke.live && !this.repair && this.slow <= 0) this.point(i, hand); if (this.stroke.live && this.stroke.hand === i) this.draw(hand, g, real);
      const free = !this.block[i] && !this.wheel && !this.stroke.live && !this.repair;
      if (g === 'fist' && was !== 'fist' && !this.act[i] && free) this.begin(i, hand, aim); const act = this.act[i];
      if (act) { if (g === 'fist') this.hold(act, hand, aim, real, dt); else { this.act[i] = null; this.release(act, hand, g === 'lost'); this.charge[i] = 0; this.trail[i] = []; } }
      this.mark(i, hand, aim, real); this.hands[i].update(real, hand, this.stroke.live && this.stroke.hand === i ? '#ffd27a' : this.power.css, Math.max(this.charge[i], this.stroke.live && this.stroke.hand === i ? .7 : 0));
    });
    if (this.repair) { const more = this.ruin.rewind(real * 2.2), soil = this.fire.heal(real * 2); this.turnBack(real, 1); if (!more && !soil) { this.ruin.release(); this.repair = false; } } else if (!this.act.some(a => a?.id === 'time')) this.dial.on = Math.max(0, this.dial.on - real * 3);
    this.fly(dt); this.runHole(dt, real); this.runTwister(dt); this.runBall(dt); this.runRings(real); this.fadeStroke(real); this.world.setMood(...this.moodNow()); return dt;
  }
  moodNow() { if (this.repair || this.act.some(a => a?.id === 'time')) return ['#ffe2a0', .55]; const boom = this.act.find(a => a?.id === 'boom'); if (this.stroke.live) return ['#8f86d8', .55]; if (this.vortex.on > .3) return ['#a58be8', .5]; if (boom && boom.t > .3) return ['#e8786a', .42]; return ['#ffffff', 0]; }

  spin(hand, g) {
    const w = this.wheel, dx = (hand.x - w.x) * this.world.camera.aspect, dy = hand.y - w.y, n = POWERS.length; if (Math.hypot(dx, dy) > .075) { const pick = (Math.round(Math.atan2(dx, -dy) / (Math.PI * 2 / n)) + n) % n; if (pick !== w.pick) { w.pick = pick; this.sound.cast('tick'); } }
    if (g === 'victory') return; this.wheel = null; this.block[w.hand] = g !== 'open'; if (g !== 'lost') { this.select(w.pick); this.signed = true; }
  }

  begin(i, hand, aim) {
    const id = this.power.id, act = { id, hand: i, t: 0, point: aim.point.clone(), power: this.power }; if (['boom', 'hole', 'wind', 'time'].includes(id) && this.act.some(a => a?.id === id)) return;
    if (id === 'boom' && this.ball.live) return; if (id === 'grab' && !this.take(act, aim)) { this.missed = this.world.real; this.block[i] = true; return; }
    if (id === 'hole') { Object.assign(this.vortex, { live: true, held: true, t: 0, at: act.point.clone() }); this.vortex.at.y = Math.max(height(act.point.x, act.point.z), act.point.y - 2) + 6.5; }
    if (id === 'wind') { const t = this.twister; Object.assign(t, { live: true, held: true, left: 3 }); if (t.on < .1) t.at.copy(aim.sky ? this.ground(aim.point) : act.point); }
    if (id === 'time') { this.ruin.freeze(); this.casts++; } this.sound.cast(id === 'boom' ? 'gather' : id === 'fire' ? 'select' : id); this.act[i] = act;
  }
  ground(p) { return p.clone().setY(Math.max(WATER, height(p.x, p.z))); }

  hold(act, hand, aim, real, dt) {
    act.t += real; const i = act.hand, { fx } = this, color = new THREE.Color(act.power.css), c = [color.r, color.g, color.b];
    this.charge[i] = act.id === 'fire' ? clamp(act.t / 1, .08, 1) : act.id === 'boom' ? clamp(act.t / GATHER, .05, 1) : 1; if (this.charge[i] === 1 && !act.full && (act.id === 'fire' || act.id === 'boom')) { act.full = true; this.sound.ready(); }
    if (act.id === 'fire' || act.id === 'boom') { const o = this.palm(hand); for (let k = 0; k < 2; k++) { const d = V(rnd(1), rnd(1), rnd(1)).normalize().multiplyScalar(.5); fx.spark(o.x + d.x, o.y + d.y, o.z + d.z, -d.x * 3, -d.y * 3, -d.z * 3, c, .05, .2); } this.world.lamp(o, c, .3 + this.charge[i] * .8); }
    if (act.id === 'boom') { if (act.t < .5) act.point.lerp(this.ground(aim.point), .35); const k = this.charge[i], r = 11 * (1 - k * .3); for (let n = 0; n < 5; n++) { const a = Math.random() * 6.283, y = Math.random() * 14; fx.spark(act.point.x + Math.cos(a) * r, act.point.y + y, act.point.z + Math.sin(a) * r, -Math.cos(a) * r * 1.5, (24 - y) * 1.1, -Math.sin(a) * r * 1.5, [1.6, .5, .15], .16, .7); } this.world.shake = Math.max(this.world.shake, k * .22); this.world.lamp(V(act.point.x, act.point.y + 5, act.point.z), [1, .3, .12], k * 5); }
    if (act.id === 'hole') { const a = this.ground(aim.point), v = this.vortex.at; v.x += clamp(a.x - v.x, -5, 5) * real * .8; v.z += clamp(a.z - v.z, -5, 5) * real * .8; if (act.t > 8) this.vortex.held = false; }
    if (act.id === 'wind') { const a = this.ground(aim.point), t = this.twister.at, d = Math.hypot(a.x - t.x, a.z - t.z), s = Math.min(1, 9 * real / (d || 1)); t.x += (a.x - t.x) * s; t.z += (a.z - t.z) * s; }
    if (act.id === 'grab') this.carry(act, hand, real);
    if (act.id === 'time') { this.ruin.rewind(real); this.fire.heal(real); this.rewinds += real; this.turnBack(real, act.t); }
  }
  turnBack(real, t) { this.world.time -= real * 1.6; const d = this.dial, cam = this.world.camera.position, f = -this.world.yaw; d.on = Math.min(1, d.on + real * 4); d.tint('#ffcf6a', 1.1); d.turn = this.world.real * -1.5; d.written = 1; d.mesh.position.set(cam.x + Math.sin(f) * 62, 40, cam.z - Math.cos(f) * 62); d.mesh.rotation.set(1.05, f * -1, 0, 'YXZ'); d.mesh.scale.setScalar(34); if ((this.tickAt = (this.tickAt ?? 0) - real) < 0) { this.tickAt = .2; this.sound.cast('tick'); } }

  release(act, hand, lost) {
    const i = act.hand, shot = this.trail[i][0] ?? this.aim(hand, act.chunk?.body), { ruin } = this;
    if (act.id === 'fire' && !lost) { const from = this.palm(hand), charge = clamp(act.t, .12, 1); this.last = shot.point.clone(); this.shots.push({ from, to: shot.point.clone(), pos: from.clone(), t: 0, span: .16 + from.distanceTo(shot.point) * .011, charge, sky: shot.sky, lift: 1 }); this.sound.cast('fire'); this.casts++; }
    if (act.id === 'boom') { if (act.t >= GATHER * .96 && !lost) { this.last = act.point.clone(); this.detonate(act.point); this.casts++; } else this.sound.tone(180, 60, .5, .15); }
    if (act.id === 'hole') { this.vortex.held = false; this.casts++; } if (act.id === 'wind') { this.twister.held = false; this.casts++; } if (act.id === 'time') ruin.release();
    if (act.id === 'grab' && ruin.chunks.has(act.chunk)) { const body = act.chunk.body, t = body.translation(); act.chunk.held = false; if (lost) return; const dir = shot.point.clone().sub(t), far = dir.length(), speed = 30; dir.normalize().multiplyScalar(speed); dir.y += 5.5 * far / speed; body.setLinvel(dir, true); act.chunk.last.copy(dir); body.setAngvel({ x: rnd(4), y: rnd(4), z: rnd(4) }, true); this.last = shot.point.clone(); this.sound.cast('throw'); this.casts++; }
  }

  // ---- feu ----
  fly(dt) {
    this.shots = this.shots.filter(s => {
      s.t += dt; const k = Math.min(1, s.t / s.span), old = s.pos.clone(); s.pos.lerpVectors(s.from, s.to, k); s.pos.y += Math.sin(k * Math.PI) * s.lift; const d = s.pos.clone().sub(old), size = (.35 + s.charge * .75) * (.22 + .78 * k), n = Math.min(12, 3 + d.length() * 3);
      for (let i = 0; i < n; i++) { const q = i / n; this.fx.spark(old.x + d.x * q + rnd(.1), old.y + d.y * q + rnd(.1), old.z + d.z * q + rnd(.1), rnd(.7), rnd(.7) + .4, rnd(.7), i % 3 ? [1.7, .5, .06] : [2, 1.3, .5], size * (.6 + Math.random() * .6), .2 + Math.random() * .25); } if (Math.random() < dt * 40) this.fx.puff(old.x, old.y, old.z, rnd(.3), .5, rnd(.3), [.2, .17, .17], size, 1.1, .35); this.world.lamp(s.pos, [1, .45, .12], 2.5);
      if (k < 1) return true; if (!s.sky) this.burst(s.to, s.charge); return false;
    });
  }
  burst(at, charge) {
    const { fx } = this, r = .8 + charge * 1.7; this.ruin.hit(at, r, 5 + charge * 9); this.fire.ignite(at, r * .8, 2 + Math.round(charge * 3)); this.fire.scorch(at, r * .8); fx.burst(at, 40 + charge * 70, 5 + charge * 7, [1.8, .6, .08], .4 + charge * .5, .6, 2); fx.burst(at, 26, 9, [2, 1.4, .7], .13, 1, 9);
    for (let i = 0; i < 6 + charge * 12; i++) fx.puff(at.x + rnd(r * .5), at.y + rnd(r * .4) + .4, at.z + rnd(r * .5), rnd(1.6), 1.4 + Math.random() * 2, rnd(1.6), [.24, .2, .19], .7 + Math.random() * r, 1.2 + Math.random() * 1.2, .55); this.world.lamp(at.clone().add(V(0, 1, 0)), [1, .5, .15], 7 + charge * 7); this.world.shock(at, .5 + charge * .7, .25 + charge * .5); this.sound.boom();
  }

  // ---- explosion ----
  runRings(real) { const act = this.act.find(a => a?.id === 'boom'); this.rings.forEach((s, i) => { const want = act ? clamp(this.charge[act.hand] * 7.5 - i * 1.05, 0, 1) : 0; if (act) { s.at = act.point; s.written = want; } s.on += ((act ? (want > 0 ? 1 : 0) : 0) - s.on) * Math.min(1, real * (act ? 8 : 5)); if (!s.at || s.on < .02) return; s.tint(act?.full ? '#ffd9a0' : '#ff6a3a', act?.full ? 2 : 1.4); s.turn = this.world.real * (i % 2 ? -.5 : .4); s.mesh.position.set(s.at.x, s.at.y + (i ? HIGH[i] : .35), s.at.z); s.mesh.scale.setScalar(WIDE[i]); }); }
  detonate(at) {
    const { fx, world } = this; this.ball.live = true; this.ball.t = 0; this.ball.at.copy(at); world.ink(.13); this.slow = .8; this.sound.big(); this.ruin.hit(at.clone().add(V(0, .6, 0)), 5.6, 21, .55); this.fire.scorch(at, 7); this.fire.ignite(at.clone().add(V(rnd(2), 0, rnd(2))), 6.2, 2); world.shock(at, 1.5, 2.4);
    for (let i = 0; i < 90; i++) { const a = Math.random() * 6.283, v = 6 + Math.random() * 12; fx.puff(at.x + Math.cos(a) * 2, at.y + .4 + Math.random(), at.z + Math.sin(a) * 2, Math.cos(a) * v, .4 + Math.random() * 2.5, Math.sin(a) * v, [.5, .42, .36], 1.6 + Math.random() * 2, 1.6 + Math.random() * 2, .55); } fx.burst(at.clone().add(V(0, 1.5, 0)), 240, 22, [2, .9, .2], .32, 1.5, 9);
  }
  buildBall() {
    this.ball = { live: false, t: 9, at: V() }; this.ball.own = { uAge: { value: 0 }, uFade: { value: 1 } };
    this.ball.mesh = this.world.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1, 24), this.world.material(`uniform float uAge; varying vec3 vP,vN,vW; varying float vB; float bumps(vec3 p){ return nz(p.xy*3.+p.z*5.)*.5+nz(p.yz*6.-p.x*7.+uAge*2.)*.32+nz(p.zx*13.+p.y*9.)*.18; } void main(){ vP=position; vB=bumps(position*1.3+vec3(0.,-uAge*.7,0.)); vec3 q=position*(.72+vB*.62); if(q.y<0.) q*=vec3(1.-.25*uAge*min(1.,-q.y*2.),1.,1.-.25*uAge*min(1.,-q.y*2.)); vec4 w=modelMatrix*vec4(q,1.); vW=w.xyz; vN=normalize(position); gl_Position=projectionMatrix*viewMatrix*w; }`,
      `uniform float uAge,uFade; varying vec3 vP,vN,vW; varying float vB; void main(){ float n=vB+nz(vP.xy*22.+vP.z*17.)*.16, heat=1.25-uAge*.62-n*.85+(.2-vP.y*.12); if(n+uFade*.0<1.-uFade*1.25) discard; vec3 smoke=lit(vec3(.2,.17,.17)*(.6+n),max(dot(vN,uSun),0.),.6); vec3 col=mix(smoke,vec3(1.1,.16,.02),smoothstep(.05,.3,heat)); col=mix(col,vec3(1.9,.8,.1),smoothstep(.28,.5,heat)); col=mix(col,vec3(2.2,1.9,1.3),smoothstep(.55,.85,heat)); gl_FragColor=vec4(finish(col),1.); }`, { uniforms: this.ball.own }))); this.ball.mesh.visible = false;
  }
  runBall(dt) { const b = this.ball; if (!b.live) return; b.t += dt; const t = b.t, s = 9 * (1 - Math.exp(-t * 3.4)) + t * .7; b.mesh.visible = t < 3; b.mesh.position.set(b.at.x, b.at.y + s * .35 + t * 3.2, b.at.z); b.mesh.scale.set(s, s * .9, s); b.own.uAge.value = t; b.own.uFade.value = clamp(1.7 - t * .62, 0, 1); if (t < .8) this.world.lamp(V(b.at.x, b.at.y + 6, b.at.z), [1, .5, .18], 26); if (t < 2.4 && Math.random() < dt * 40) this.fx.puff(b.at.x + rnd(2), b.at.y + 1 + Math.random() * 4, b.at.z + rnd(2), rnd(1), 4, rnd(1), [.2, .17, .17], 3, 2.6, .5); if (t > 3) b.live = false; }

  // ---- trou noir ----
  buildHole() {
    const v = this.vortex = { live: false, held: false, on: 0, t: 0, at: V(), own: { uOn: { value: 0 }, uAge: { value: 0 } } }, { world } = this;
    v.core = world.add(new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), world.material('varying vec3 vN,vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normal; gl_Position=projectionMatrix*viewMatrix*w; }', 'varying vec3 vN,vW; void main(){ float r=pow(1.-abs(dot(normalize(vN),normalize(cameraPosition-vW))),5.); gl_FragColor=vec4(finish(vec3(1.5,.85,1.9)*r),1.); }')));
    v.disc = world.add(new THREE.Mesh(new THREE.RingGeometry(1.1, 4.2, 96, 1).rotateX(-Math.PI / 2), world.material('varying vec3 vL; void main(){ vL=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      `uniform float uOn,uAge; varying vec3 vL; void main(){ float r=length(vL.xz),u=(r-1.1)/3.1,a=atan(vL.z,vL.x)+uAge*4./pow(r,1.4); vec2 k=vec2(cos(a),sin(a)); float n=nz(k*5.+r*6.)*.55+nz(k*13.+r*17.+40.)*.45, t=(1.-u)*(.3+1.4*n); vec3 col=mix(vec3(.3,.08,.9),vec3(1.1,.35,1.7),smoothstep(.22,.4,t)); col=mix(col,vec3(2.,1.1,.45),smoothstep(.42,.6,t)); col=mix(col,vec3(2.2,2.,1.6),smoothstep(.7,.95,t)); float al=smoothstep(.14,.34,t)*smoothstep(1.,.8,u)*uOn; gl_FragColor=vec4(finish(col),al); }`, { uniforms: v.own, side: THREE.DoubleSide, transparent: true, depthWrite: false }))); v.disc.renderOrder = 10; v.sigil = new Sigil(world, 5); v.core.visible = v.disc.visible = false;
  }
  runHole(dt, real) {
    const v = this.vortex, { ruin, fx, world } = this, H = world.u.uHole.value; if (!v.live) { H.w = 0; return; }
    v.t += dt; v.on += ((v.held ? 1 : 0) - v.on) * (1 - Math.exp(-real * (v.held ? 2.5 : 7))); v.own.uOn.value = Math.min(1, v.on * 1.5); v.own.uAge.value += dt * (1 + v.on); const s = 1.75 * v.on; v.core.visible = v.disc.visible = true; v.core.position.copy(v.at); v.core.scale.setScalar(Math.max(.01, s)); v.disc.position.copy(v.at); v.disc.scale.setScalar(Math.max(.01, s)); v.disc.rotation.set(.28, 0, .16); v.sigil.on = v.on * .9; v.sigil.tint('#c08aff', 1.2); v.sigil.turn = -world.real * .5; v.sigil.mesh.position.copy(v.at); v.sigil.mesh.rotation.copy(v.disc.rotation); v.sigil.mesh.scale.setScalar(s * 6); H.set(v.at.x, v.at.z, 24, v.on * 1.1); world.lamp(v.at, [.7, .35, 1], 4 * v.on);
    for (let i = 0; i < dt * 130; i++) { const a = Math.random() * 6.283, r = 5 + Math.random() * 9, y = -6 + Math.random() * 7; fx.spark(v.at.x + Math.cos(a) * r, v.at.y + y, v.at.z + Math.sin(a) * r, -Math.cos(a) * r * 1.6 - Math.sin(a) * 9, -y * 1.7, -Math.sin(a) * r * 1.6 + Math.cos(a) * 9, i % 3 ? [.8, .35, 1.5] : [1.6, .9, .4], .12, .42); }
    if (v.held) {
      this.rip(dt, v.at, 5 + Math.min(9, v.t * 2.6), .05, 7);
      for (const c of ruin.chunks) { const t = c.body.translation(), dx = v.at.x - t.x, dy = v.at.y - t.y, dz = v.at.z - t.z, d = Math.hypot(dx, dy, dz); if (d > 24) continue; c.held = d < 9; if (c.list.length > 1 && d < 12 && Math.random() < dt * 4) { ruin.shatter(c, ruin.pack(2)); continue; } const w = c.body.linvel(), near = Math.min(1, 5 / (d + .1)), pull = d < 4 ? -45 : 26 * near + 12, k = Math.exp(-dt * (d < 8 ? 1.6 : .3)); c.body.setLinvel({ x: w.x * k + (dx / d * pull + dz / d * 26 * near) * dt, y: w.y * k + (dy / d * pull * 1.4 + 11 * near) * dt, z: w.z * k + (dz / d * pull - dx / d * 26 * near) * dt }, true); }
    } else if (!v.burst && v.on < .25) {
      v.burst = true; for (const c of ruin.chunks) { const t = c.body.translation(), dx = t.x - v.at.x, dy = t.y - v.at.y, dz = t.z - v.at.z, d = Math.hypot(dx, dy, dz) || 1; c.held = false; if (d < 10) { const f = 17 + Math.random() * 9; c.body.setLinvel({ x: dx / d * f, y: dy / d * f * .3 + 4, z: dz / d * f }, true); } } fx.burst(v.at, 160, 24, [1.1, .6, 1.9], .3, .9); world.shock(v.at, 1.2, 1); world.ink(.06); this.sound.big();
    }
    if (!v.held && v.on < .02) { v.live = v.burst = false; v.core.visible = v.disc.visible = false; v.sigil.on = 0; for (const c of ruin.chunks) c.held = false; }
  }
  // Arrache peu à peu ce qui est encore debout, le plus proche d'abord.
  rip(dt, at, radius, every, many) {
    const { ruin } = this; this.ripIn = (this.ripIn ?? 0) - dt; if (this.ripIn > 0 || ruin.chunks.size > 300) return; this.ripIn = every; const near = []; for (const p of ruin.pieces) if (p.state === 'home') { const d = p.p.distanceTo(at); if (d < radius || (p.tree !== undefined && ruin.distance(p, at) < radius * .55)) near.push([d * (.7 + Math.random() * .5), p]); }
    near.sort((a, b) => a[0] - b[0]); for (const [, p] of near.slice(0, many)) ruin.loosen(p); if (near.length && (this.settleIn = (this.settleIn ?? 0) - every) < 0) { this.settleIn = .25; ruin.settle(); }
  }

  // ---- tornade ----
  buildTwister() {
    const t = this.twister = { live: false, held: false, on: 0, at: V(), left: 0, own: { uOn: { value: 0 } } }, pos = [], uv = [], index = [], n = 40, m = 28;
    for (let l = 0; l < 2; l++) for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const a = i / n * 6.2832, y = j / m, r = (.35 + y * y * 3.6 + y * .5) * (l ? .62 : 1), first = l * (m + 1) * (n + 1); pos.push(Math.cos(a) * r, y * 15, Math.sin(a) * r); uv.push(i / n, y + l * 3); if (i < n && j < m) { const k = first + j * (n + 1) + i; index.push(k, k + 1, k + n + 1, k + 1, k + n + 2, k + n + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index);
    t.mesh = this.world.add(new THREE.Mesh(g, this.world.material('uniform float uOn; varying vec2 vU; varying vec3 vW; void main(){ vU=uv; vec3 p=position; float y=p.y/15.; p.xz*=.5+.5*uOn; p.xz+=vec2(sin(uNow*2.1+y*4.),cos(uNow*1.7+y*3.4))*y*1.3; vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      `uniform float uOn; varying vec2 vU; varying vec3 vW; void main(){ float y=fract(vU.y+.0001), s=uNow*(vU.y>2.?3.4:2.3)*(1.5-y); vec2 q=vec2(vU.x*18.+s*9.,y*15.-vU.x*7.); q.x=mod(vU.x+s*.5,1.)*18.; float n=nz(vec2(q.x,q.y*2.))*.5+nz(vec2(q.x*2.,q.y*5.+30.))*.3+nz(vec2(q.x*.5,q.y*9.))*.2; float seam=smoothstep(0.,.08,mod(vU.x+s*.5,1.))*smoothstep(1.,.92,mod(vU.x+s*.5,1.)); n=mix(.5,n,seam); float a=(.22+.72*smoothstep(.36,.66,n))*smoothstep(1.,.75,y)*smoothstep(0.,.05,y); vec3 col=mix(vec3(.2,.21,.22),vec3(.62,.72,.72),smoothstep(.45,.75,n))*(uSunCol*.6+uSkyCol*.55); gl_FragColor=vec4(finish(air(col,vW)),a*uOn); }`, { uniforms: t.own, transparent: true, depthWrite: false, side: THREE.DoubleSide }))); t.mesh.renderOrder = 10; t.mesh.visible = false;
  }
  runTwister(dt) {
    const t = this.twister, U = this.world.u.uTwist.value, { ruin, fx } = this; if (!t.live) { U.w = 0; return; } if (!t.held) t.left -= dt; const want = t.held || t.left > 0 ? 1 : 0; t.on += (want - t.on) * (1 - Math.exp(-dt * 2.2)); if (!want && t.on < .03) { t.live = false; t.mesh.visible = false; for (const c of ruin.chunks) c.held = false; return; }
    t.at.y = Math.max(WATER, height(t.at.x, t.at.z)); t.mesh.visible = true; t.mesh.position.copy(t.at); t.own.uOn.value = t.on; U.set(t.at.x, t.at.z, 9, t.on * 1.6);
    this.rip(dt, t.at.clone().add(V(0, 2.2 + Math.random() * 6, 0)), 3.1 * t.on, .06, 4);
    for (const c of ruin.chunks) { const p = c.body.translation(), dx = t.at.x - p.x, dz = t.at.z - p.z, y = p.y - t.at.y, d = Math.hypot(dx, dz) || .1; if (d > 9 || y > 17) continue; if (c.list.length > 1 && d < 5 && Math.random() < dt * 5) { ruin.shatter(c, ruin.pack(2)); continue; } const v = c.body.linvel(), f = Math.min(1, 4.5 / d) * t.on, r = 1.2 + y * .28, k = Math.exp(-dt * 2.2 * f); c.held = f > .6; c.body.setLinvel({ x: v.x * k + (dz / d * 34 + dx / d * (d - r) * 16) * f * dt, y: v.y * k + (y < 13 ? 28 : 5) * f * dt, z: v.z * k + (-dx / d * 34 + dz / d * (d - r) * 16) * f * dt }, true); }
    for (let i = 0; i < dt * 60; i++) { const a = Math.random() * 6.283, r = .5 + Math.random() * 1.8; fx.puff(t.at.x + Math.cos(a) * r, t.at.y + .2, t.at.z + Math.sin(a) * r, -Math.sin(a) * 6, 1 + Math.random() * 3, Math.cos(a) * 6, [.55, .5, .4], .8 + Math.random(), 1, .4); const g = i % 2 ? [.18, .3, .05] : [.5, .4, .1]; fx.puff(t.at.x + Math.cos(a) * 2.4, t.at.y + Math.random() * 9, t.at.z + Math.sin(a) * 2.4, -Math.sin(a) * 9, 3, Math.cos(a) * 9, g, .13, .8, 1); }
  }

  // ---- attraper et lancer ----
  take(act, aim) {
    const { ruin } = this; let p = aim.piece; if (!p) { let best = 2.2; for (const q of ruin.pieces) if (q.state !== 'gone') { const d = ruin.distance(q, aim.point); if (d < best) { best = d; p = q; } } } if (!p || p.p.distanceTo(this.world.camera.position) > 60) return false;
    if (p.state === 'home') { ruin.loosen(p); ruin.settle(); ruin.onBreak(p.p, 3); } else if (p.chunk.list.length > 1) ruin.shatter(p.chunk, 1); act.chunk = p.chunk; act.piece = p; act.chunk.held = true; act.far = clamp(p.p.distanceTo(this.world.camera.position), 7, 40); return true;
  }
  carry(act, hand, real) {
    if (!this.ruin.chunks.has(act.chunk)) { act.chunk = act.piece.chunk; if (!act.chunk) return; } const body = act.chunk.body, near = act.piece.tree !== undefined ? 13 : 7 + act.piece.reach; act.chunk.held = true; act.far += (near - act.far) * (1 - Math.exp(-real * 3)); const at = this.world.project(hand.x, hand.y, act.far, V()), low = height(at.x, at.z) + act.piece.reach * .7; at.y = Math.max(at.y, low); const t = body.translation(), v = at.sub(t).multiplyScalar(9).clampLength(0, 34); body.setLinvel(v, true); const w = body.angvel(); body.setAngvel({ x: w.x * .9, y: w.y * .9 + .06, z: w.z * .9 }, true); act.chunk.last.copy(v);
    for (let i = 0; i < 2; i++) { const d = V(rnd(1), rnd(1), rnd(1)).normalize().multiplyScalar(act.piece.reach * .9 + .2); this.fx.spark(t.x + d.x, t.y + d.y, t.z + d.z, v.x * .5 - d.x, v.y * .5 - d.y, v.z * .5 - d.z, [.4, .8, 1.4], .1, .4); }
  }

  // ---- trancher ----
  buildStroke() {
    const s = this.stroke = { live: false, hand: 0, from: V(), to: V(), fade: 0, still: 0, own: { uFade: { value: 0 }, uFlash: { value: 0 } } }, g = new THREE.BufferGeometry(); s.pos = new THREE.BufferAttribute(new Float32Array(12), 3); g.setAttribute('position', s.pos); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, -1, 0, 1, 1, -1, 1, 1], 2)); g.setIndex([0, 2, 1, 1, 2, 3]);
    s.mesh = this.world.add(new THREE.Mesh(g, this.world.material('varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', `uniform float uFade,uFlash; varying vec2 vU; void main(){ float body=mix(.12,1.,smoothstep(0.,.4,vU.x))*smoothstep(1.,.97,vU.x), a=abs(vU.y)/max(body,.01); float heart=smoothstep(.22,.1,a),glow=exp(-a*a*5.)*(.8+.2*sin(vU.x*70.-uNow*400.)); vec3 col=mix(vec3(1.4,.75,.2),vec3(2.),heart+uFlash); float al=max(heart,glow*.8)*uFade*step(a,1.); gl_FragColor=vec4(finish(col)*al,al*.9); }`, { uniforms: s.own, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }))); s.mesh.renderOrder = 15; s.mesh.visible = false;
  }
  point(i, hand) { Object.assign(this.stroke, { live: true, hand: i, ax: hand.x, ay: hand.y, x: hand.x, y: hand.y, still: 0, t: 0, trail: [] }); this.sound.cast('draw'); this.pointed = true; }
  draw(hand, g, real) {
    const s = this.stroke, asp = this.world.camera.aspect; s.t += real; if (g === 'index') { const v = Math.hypot((hand.x - s.x) * asp, hand.y - s.y) / Math.max(real, .001); s.x = hand.x; s.y = hand.y; s.trail.push({ at: s.t, x: hand.x, y: hand.y }); while (s.trail.length > 2 && s.t - s.trail[1].at > this.lead * .7) s.trail.shift(); s.still = v < .16 ? s.still + real : 0; }
    const long = Math.hypot((s.x - s.ax) * asp, s.y - s.ay); // Doigt immobile : le trait repart d'ici s'il est court, il tranche s'il est long.
    if (s.still > .16 && long < .16) { s.ax = s.x; s.ay = s.y; }
    this.lay(s.ax, s.ay, s.x, s.y, 1);
    if (g === 'lost' && long < .3) { s.live = false; return; } if (g !== 'index' || (s.still > .3 && long > .22)) { const e = g === 'index' ? s : s.trail[0] ?? s; s.live = false; this.block[s.hand] = g !== 'open'; if (Math.hypot((e.x - s.ax) * asp, e.y - s.ay) > .14) this.cleave(s.ax, s.ay, e.x, e.y); }
  }
  lay(ax, ay, bx, by, fade) { const s = this.stroke, w = this.world, a = w.project(ax, ay, 4, V()), b = w.project(bx, by, 4, V()), d = b.clone().sub(a), side = d.clone().cross(w.camera.getWorldDirection(V())).normalize().multiplyScalar(.055); s.pos.setXYZ(0, a.x - side.x, a.y - side.y, a.z - side.z); s.pos.setXYZ(1, a.x + side.x, a.y + side.y, a.z + side.z); s.pos.setXYZ(2, b.x - side.x, b.y - side.y, b.z - side.z); s.pos.setXYZ(3, b.x + side.x, b.y + side.y, b.z + side.z); s.pos.needsUpdate = true; s.fade = fade; if (Math.random() < .6) this.fx.spark(b.x, b.y, b.z, rnd(.6), rnd(.6), rnd(.6), [2, 1.2, .4], .035, .3); }
  fadeStroke(real) {
    const s = this.stroke, l = this.lens; if (!s.live) s.fade = Math.max(0, s.fade - real * 1.6); s.own.uFade.value = Math.min(1, s.fade); s.own.uFlash.value = s.live ? 0 : s.fade; s.mesh.visible = s.fade > .01;
    l.on += ((s.live ? .3 : 0) - l.on) * (1 - Math.exp(-real * 7)); if (l.on > .02) { const cam = this.world.camera; l.tint('#ffc766', 1); l.written = clamp((s.t ?? 1) * 2.2, .05, 1); l.turn = this.world.real * .25; this.world.project(.5, .5, 5, l.mesh.position); l.mesh.quaternion.copy(cam.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2)); l.mesh.scale.setScalar(Math.tan(cam.fov * Math.PI / 360) * 5 * 1.02); }
  }
  // La coupe est le plan qui passe par l'œil et par le trait : ce qui est barré à l'écran est exactement ce qui est coupé.
  cleave(ax, ay, bx, by) {
    const { world, ruin, fx } = this, eye = world.camera.position.clone(), a = world.project(ax, ay, 1, V()).sub(eye), b = world.project(bx, by, 1, V()).sub(eye), n = a.clone().cross(b).normalize(); if (n.y < 0 || (Math.abs(n.y) < .02 && n.x < 0)) n.negate(); const across = b.clone().addScaledVector(a, -a.dot(b)).normalize(), wide = a.angleTo(b), way = b.clone().sub(a).normalize(), v = V();
    const inside = (p, reach) => { v.copy(p).sub(eye); const far = v.length(), t = Math.atan2(v.dot(across), v.dot(a)), pad = reach / far * .55; return far < 80 && t > -pad && t < wide + pad; };
    const slide = V(n.x, 0, n.z).addScaledVector(n, -(n.x * n.x + n.z * n.z)); if (Math.hypot(n.x, n.z) < .12) slide.copy(way); slide.normalize(); // vers le bas de la coupe
    this.plane = { n: n.clone(), d: n.dot(eye) }; const { count, made } = ruin.cut(n, n.dot(eye), inside, list => { const big = Math.min(1, 14 / list.length + .35); return { v: slide.clone().multiplyScalar(1.6 + 1.6 * big).addScaledVector(n, .5), slick: true }; });
    this.cuts++; this.last = { count, falls: made.length }; world.ink(.12); this.slow = 1.15; world.shake = Math.max(world.shake, .7); this.sound.cast('cut'); this.lay(ax, ay, bx, by, 1.15);
    for (let k = 0; k <= 46; k++) { const x = ax + (bx - ax) * k / 46, y = ay + (by - ay) * k / 46, hit = this.aim({ x, y }); if (hit.sky) continue; const p = hit.point; if (!hit.piece) this.fire.scorch(p, .55); for (let j = 0; j < 4; j++) fx.spark(p.x, p.y, p.z, rnd(3) + way.x * 5, 1 + Math.random() * 4, rnd(3) + way.z * 5, [2, 1.2, .4], .09 + Math.random() * .1, .5 + Math.random() * .6, 8); }
  }

  // Cercle posé sur ce qu'on vise : sol, mur ou toit.
  mark(i, hand, aim, real) {
    const m = this.marks[i], act = this.act[i], p = act?.power ?? this.power, on = hand.seen && aim && !this.wheel && !this.stroke.live && !this.repair && !aim.sky && !(act && ['boom', 'hole', 'wind', 'time'].includes(act.id)) && p.id !== 'time'; m.on += ((on ? (act ? 1 : .75) : 0) - m.on) * (1 - Math.exp(-real * 14)); if (!on || m.on < .02) return;
    const size = { fire: .75 + this.charge[i] * 1.1, boom: 1.2, hole: 1.2, wind: 1.2, grab: .8 }[p.id] * clamp(aim.distance / 16, .55, 1.8); m.tint(p.css, 1.5); m.turn = this.world.real * .5; m.fill = act?.id === 'fire' ? this.charge[i] : 0; m.mesh.position.copy(aim.point).addScaledVector(aim.normal, .06); m.mesh.quaternion.setFromUnitVectors(UP, aim.normal); m.mesh.scale.setScalar(size);
  }
}
