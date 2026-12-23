import * as THREE from 'three';
import { height, WATER_LEVEL } from './world.js';
import { Gauntlet } from './gauntlet.js';

export const POWERS = [
  { id: 'fire', name: 'Feu', color: [1.9, .55, .1], css: '#ff8a3d', sign: 'index', icon: '☝️' },
  { id: 'ice', name: 'Glace', color: [.35, 1, 1.6], css: '#7fdcff', sign: 'three', icon: '3 doigts' },
  { id: 'storm', name: 'Foudre', color: [1.1, 1, 2.2], css: '#b9a8ff', sign: 'horns', icon: '🤘' },
  { id: 'wind', name: 'Tornade', color: [.35, 1.2, .75], css: '#7dffc0', sign: 'pinky', icon: 'petit doigt' },
  { id: 'hole', name: 'Trou noir', color: [1.4, .25, 1.3], css: '#ff79ec', sign: null, icon: 'inventaire' },
];
const v = () => new THREE.Vector3();

export class Powers {
  constructor(world, fx, enemies, sound) {
    Object.assign(this, { world, fx, enemies, sound });
    this.index = 0; this.charge = [0, 0]; this.was = ['open', 'open']; this.shots = []; this.fields = []; this.rain = 0; this.casts = 0; this.wheel = null; this.ice = 0; this.locks = [null, null]; this.trail = [[], []]; this.lead = 0; this.buildMarkers(); this.gauntlets = [0, 1].map(() => new Gauntlet(world));
    this.hole = world.add(new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), new THREE.MeshBasicMaterial({ color: 0 }))); this.hole.visible = false;
    this.shards = Array.from({ length: 24 }, () => {
      const m = world.add(new THREE.Mesh(new THREE.OctahedronGeometry(.2).scale(.6, .6, 3), new THREE.MeshBasicMaterial({ color: new THREE.Color(.55, 1.1, 1.5) }))); m.visible = false; return m;
    });
  }

  // Cercle au sol : montre où le sort va tomber et sa taille. L'arc pointillé part de la main.
  buildMarkers() {
    this.markers = [0, 1].map(() => {
      const own = { uTint: { value: new THREE.Color() }, uCharge: { value: 0 }, uShow: { value: 0 } }, geometry = new THREE.PlaneGeometry(2, 2, 14, 14).rotateX(-Math.PI / 2);
      const m = new THREE.ShaderMaterial({ uniforms: { ...this.world.u, ...own }, transparent: true, depthTest: false, depthWrite: false, vertexShader: 'attribute vec2 aQ; varying vec2 vQ; void main(){ vQ=aQ; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
        fragmentShader: `uniform vec3 uTint; uniform float uCharge,uShow,uTime; varying vec2 vQ; void main(){ float r=length(vQ),a=atan(vQ.y,vQ.x); float ring=smoothstep(.07,.03,abs(r-.9)); float turn=fract(a/6.2832+.25);
          float fill=step(turn,uCharge)*smoothstep(.09,.05,abs(r-.74)); float ticks=smoothstep(.5,.6,cos(a*8.+uTime*1.5))*smoothstep(.05,.03,abs(r-.58)); float dot_=smoothstep(.12,.07,r);
          float k=max(max(ring,fill),max(ticks*.6,dot_)); float dark=smoothstep(1.,.0,r)*.22; gl_FragColor=vec4(mix(vec3(0.),mix(uTint,vec3(1.),.35),k/(k+dark+.001)),max(k,dark)*uShow); }` });
      geometry.setAttribute('aQ', new THREE.Float32BufferAttribute(Array.from({ length: geometry.attributes.position.count }, (_, i) => [geometry.attributes.position.getX(i), geometry.attributes.position.getZ(i)]).flat(), 2));
      const mesh = this.world.add(new THREE.Mesh(geometry, m)); mesh.renderOrder = 8; return { mesh, own, show: 0 };
    });
  }
  mark(i, dt, hand, aim) {
    const m = this.markers[i], power = this.power, on = hand.seen && !this.wheel; m.show += ((on ? 1 : 0) - m.show) * Math.min(1, dt * 12); m.mesh.visible = m.show > .02; m.own.uShow.value = m.show * (this.charge[i] ? 1 : .7); if (!on) return;
    const size = { fire: 1.6 + this.charge[i] * 2, ice: 2.1, storm: 1.5, wind: 2.6, hole: 2.8 }[power.id] * .8, at = aim.target ? aim.target.pos : aim.point, p = m.mesh.geometry.attributes.position, q = m.mesh.geometry.attributes.aQ;
    for (let k = 0; k < p.count; k++) { const x = at.x + q.getX(k) * size, z = at.z + q.getY(k) * size; p.setXYZ(k, x, Math.max(height(x, z), WATER_LEVEL) + .12, z); } p.needsUpdate = true;
    m.own.uTint.value.set(power.css); m.own.uCharge.value = this.charge[i];
    if (this.charge[i] > .1) { const from = this.palm(hand); for (let k = 1; k < 12; k++) { const t = (k + (this.world.time * 2 % 1)) / 12; if (t < 1) this.fx.spark(from.x + (at.x - from.x) * t, from.y + (at.y - from.y) * t + Math.sin(t * Math.PI) * 1.6, from.z + (at.z - from.z) * t, 0, 0, 0, power.color.map(c => c * .7), .03 + t * .13, .03 + dt); } }
  }

  get power() { return POWERS[this.index]; }
  select(i) { if (i === this.index || !POWERS[i]) return; this.index = i; this.sound.select(); }

  // Le point visé est toujours au sol, exactement sous le curseur. Un squelette sous le curseur devient la cible.
  aim(hand) {
    const cam = this.world.camera.position, dir = this.world.project(hand.x, hand.y, 1, v()).sub(cam), point = v(); let d = 5;
    for (; d < 46; d += .25) { point.copy(cam).addScaledVector(dir, d); if (point.y < Math.max(height(point.x, point.z), WATER_LEVEL)) break; }
    point.y = Math.max(height(point.x, point.z), WATER_LEVEL);
    let target = null, best = 1; const p = v(), edge = v(), aspect = this.world.camera.aspect;
    for (const s of this.enemies.living) {
      p.copy(s.pos).project(this.world.camera); if (p.z > 1) continue; edge.copy(s.pos).setY(s.pos.y + s.size).project(this.world.camera); const tall = Math.abs(edge.y - p.y) / 2 + .022;
      const e = Math.hypot((p.x / 2 + .5 - hand.x) * aspect / tall, (.5 - p.y / 2 - hand.y) / (tall * 1.35)); if (e < best) { best = e; target = s; }
    }
    return { target, point };
  }

  // Ouvrir la main la fait bouger : le sort part vers le point visé juste avant l'ouverture.
  remember(i, hand) { const log = this.trail[i], now = this.world.time; log.push({ at: now, ...this.aim(hand) }); while (log.length > 2 && now - log[1].at > this.lead) log.shift(); return log.at(-1); }
  settled(i) { const shot = this.trail[i][0]; if (shot.target?.alive) return { target: shot.target, point: shot.target.pos.clone() }; return { target: null, point: shot.point.clone() }; }

  // Vol en cloche jusqu'au point visé : rien ne l'arrête en route, il arrive toujours là.
  shoot(kind, from, point, target, charge, time, lift = 1.6) {
    const shot = { kind, from: from.clone(), pos: from.clone(), old: from.clone(), point: point.clone(), target, charge, age: 0, time, lift };
    if (kind === 'ice') { shot.mesh = this.shards.find(m => !m.visible); if (shot.mesh) shot.mesh.visible = true; } this.shots.push(shot);
  }

  palm(hand) { return this.world.project(hand.x, hand.y + .11, 2.8, v()); }

  cast(hand, charge, i) {
    this.casts++; const { target, point } = this.settled(i), from = this.palm(hand), { id, color } = this.power, time = .22 + from.distanceTo(point) * .012; this.last = point.clone();
    this.sound.cast(id); this.fx.burst(from, 14, 2.5, color, .035, .35); this.world.flash(from, color, 5);
    if (id === 'fire') this.shoot('fire', from, point, target, charge, time);
    if (id === 'ice') for (let k = 0; k < 5; k++) { const a = k * 1.571, d = k ? 1.1 : 0; this.shoot('ice', from, point.clone().add(v().set(Math.cos(a) * d, 0, Math.sin(a) * d)), k ? null : target, charge, time + k * .035, 1); }
    if (id === 'storm') this.strike(point, target, charge);
    if (id === 'wind') this.fields.push({ kind: 'wind', pos: point.clone(), home: point.clone(), life: 4.5, charge });
    if (id === 'hole') { this.fields = this.fields.filter(f => f.kind !== 'hole'); this.fields.push({ kind: 'hole', pos: point.clone().setY(Math.max(point.y, height(point.x, point.z) + 1.1)), life: 3.4, charge }); }
  }

  strike(point, target, charge) {
    const color = this.world.sky > .5 ? [1.2, .9, 2.4] : [1.5, 1.6, 2.8], top = v().set(point.x + (Math.random() - .5) * 5, 24, point.z - 2);
    this.fx.bolt(top, point, .13 + charge * .12, color, .45); this.fx.bolt(top, point, .06, color, .3);
    this.fx.burst(point, 60, 9, [1, .9, 2.2], .16, .7, 6); this.world.explode(point, [.9, .8, 2], .5);
    const hit = new Set(); let from = point;
    if (target) { hit.add(target); this.enemies.hurt(target, 1.3 + charge * 2, [1, .9, 2]); }
    // L'éclair rebondit sur les squelettes voisins.
    for (let i = 0; i < 2 + Math.round(charge * 2); i++) {
      const next = this.enemies.living.filter(s => !hit.has(s) && s.pos.distanceTo(from) < 9).sort((a, b) => a.pos.distanceTo(from) - b.pos.distanceTo(from))[0]; if (!next) break;
      this.fx.bolt(from, next.pos, .07, color, .4); hit.add(next); from = next.pos.clone(); this.enemies.hurt(next, 1 + charge, [1, .9, 2]);
    }
  }

  meteors() { this.enemies.energy = 0; this.rain = 16; this.rainTimer = 0; this.casts++; this.ultimates = (this.ultimates ?? 0) + 1; this.sound.cast('meteors'); this.world.shake = .5; }

  impact(shot) {
    const at = shot.pos;
    if (shot.kind === 'ice') {
      this.enemies.damageArea(at, 1.1, .5 + shot.charge * .6, [.5, 1.1, 1.6], 3.5); this.fx.burst(at, 26, 5, [.4, 1, 1.5], .13, .9, 7); this.sound.shatter();
      if (at.y < WATER_LEVEL + .8) { this.world.u.uIce.value.x = at.x; this.world.u.uIce.value.y = at.z; this.ice = 4 + shot.charge * 5; }
      return;
    }
    const big = shot.kind === 'meteor' ? 1 : shot.charge;
    this.enemies.damageArea(at, 2 + big * 2.4, 1.2 + big * 2.2, [2, .8, .2]);
    this.fx.burst(at, 90 + big * 90, 7 + big * 7, [1.8, .5, .08], .3 + big * .15, .9, 4); this.fx.burst(at, 30, 3, [2, 1.3, .5], .9, .35);
    this.world.explode(at, [1.7, .6, .12], .3 + big * .5); this.sound.boom();
  }

  updateHands(dt, hands) {
    const wheelHand = hands.find(h => h.seen && h.gesture === 'victory');
    if (wheelHand) {
      // La roue s'ouvre autour de la main ; seul le déplacement depuis l'ouverture compte.
      const w = this.wheel ??= { hand: wheelHand, ox: wheelHand.x, oy: wheelHand.y, x: Math.min(.75, Math.max(.25, wheelHand.x)), y: Math.min(.6, Math.max(.4, wheelHand.y)), pick: this.index };
      const dx = (wheelHand.x - w.ox) * innerWidth, dy = (wheelHand.y - w.oy) * innerHeight;
      if (Math.hypot(dx, dy) > Math.min(innerWidth, innerHeight) * .065) w.pick = Math.round(((Math.atan2(dy, dx) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * 5) % 5;
    } else if (this.wheel) { if (this.wheel.hand.seen) { this.select(this.wheel.pick); this.opened = true; } this.wheel = null; }

    const both = hands.every(h => h.seen && h.gesture === 'fist') && this.enemies.energy >= 1;
    for (const s of this.enemies.list) s.own.uAim.value = this.locks.includes(s) ? 1 : 0;
    hands.forEach((hand, i) => {
      const gesture = hand.seen ? hand.gesture : 'lost', before = this.was[i];
      if (gesture === 'fist') {
        const old = this.charge[i]; this.charge[i] = Math.min(1, old + dt / 1.3);
        if (old < 1 && this.charge[i] === 1) this.sound.ready();
        this.gather(hand, this.charge[i], both ? [2, .5, .1] : this.power.color, dt);
        if (both && this.charge.every(c => c === 1)) this.armed = true;
      } else if (before === 'fist') {
        // Deux poings chargés puis ouverts, jauge pleine : pluie de météores.
        if (gesture === 'open') { if (this.armed) { this.meteors(); this.charge = [0, 0]; } else if (this.charge[i] > .12) this.cast(hand, this.charge[i], i); }
        this.armed = false; this.charge[i] = 0;
      } else if (gesture !== before) { const p = POWERS.findIndex(q => q.sign === gesture); if (p >= 0) { this.select(p); this.signed = true; } }
      this.was[i] = gesture; const aim = hand.seen ? this.remember(i, hand) : null; this.locks[i] = aim?.target ?? null; this.mark(i, dt, hand, aim);
      this.gauntlets[i].update(dt, hand, this.power.color, this.charge[i]);
    });
  }

  // Énergie qui converge dans le poing pendant la charge.
  gather(hand, charge, color, dt) {
    const at = this.palm(hand);
    this.fx.spark(at.x, at.y, at.z, 0, 0, 0, color.map(c => c * .55), .1 + charge * .24 + Math.random() * .04, .05 + dt * 2);
    for (let n = Math.min(6, dt * (60 + charge * 160)); n > Math.random(); n--) {
      const a = Math.random() * Math.PI * 2, r = .2 + Math.random() * .3, s = 2.4;
      this.fx.spark(at.x + Math.cos(a) * r, at.y + Math.sin(a) * r, at.z, -Math.cos(a) * r * s - Math.sin(a) * .5, -Math.sin(a) * r * s + Math.cos(a) * .5, 0, color, .06, .45);
    }
  }

  update(dt, hands) {
    this.updateHands(dt, hands); this.enemies.ultimate = this.rain > 0;
    if (this.rain > 0 && (this.rainTimer -= dt) <= 0) {
      this.rain--; this.rainTimer = .14; const prey = this.enemies.living, target = prey.length && Math.random() < .75 ? prey[Math.floor(Math.random() * prey.length)] : null;
      const x = (Math.random() - .5) * 24, z = -5 - Math.random() * 22, point = target ? target.pos.clone() : v().set(x, Math.max(height(x, z), WATER_LEVEL), z);
      this.shoot('meteor', point.clone().add(v().set(9 + Math.random() * 6, 24, -6)), point, target, 1, .8, 0);
    }
    this.shots = this.shots.filter(shot => {
      shot.age += dt; if (shot.target?.alive) shot.point.copy(shot.target.pos);
      const t = Math.min(1, shot.age / shot.time); shot.old.copy(shot.pos); shot.pos.lerpVectors(shot.from, shot.point, t); shot.pos.y += Math.sin(t * Math.PI) * shot.lift; shot.vel = shot.pos.clone().sub(shot.old).divideScalar(Math.max(dt, .001));
      if (shot.kind === 'ice') { if (shot.mesh) { shot.mesh.position.copy(shot.pos); shot.mesh.lookAt(shot.pos.clone().add(shot.vel)); } this.fx.spark(shot.pos.x, shot.pos.y, shot.pos.z, 0, 0, 0, [.25, .7, 1.1], .12, .35); }
      else {
        const size = shot.kind === 'meteor' ? .75 : .35 + shot.charge * .5;
        this.fx.spark(shot.pos.x, shot.pos.y, shot.pos.z, 0, 0, 0, [2, 1, .35], size * 1.5, .1);
        for (let i = 0; i < 6; i++) { const back = Math.random() * dt; this.fx.spark(shot.pos.x - shot.vel.x * back, shot.pos.y - shot.vel.y * back, shot.pos.z - shot.vel.z * back, (Math.random() - .5) * 2, (Math.random() - .3) * 2, (Math.random() - .5) * 2, [1.5, .4, .06], size * .7, .5); }
      }
      if (t < 1) return true;
      if (shot.mesh) shot.mesh.visible = false; this.impact(shot); return false;
    });

    this.world.attractors.length = 0; this.hole.visible = false;
    this.fields = this.fields.filter(f => {
      f.life -= dt;
      if (f.kind === 'wind') {
        f.pos.x = f.home.x + Math.sin(f.life * 2.2) * .5 * (1 - f.life / 4.5); f.pos.y = Math.max(height(f.pos.x, f.pos.z), WATER_LEVEL);
        for (let n = 0; n < 26; n++) {
          const h = Math.random() ** .8 * 7, r = .25 + h * .28, a = Math.random() * Math.PI * 2, s = 7;
          this.fx.spark(f.pos.x + Math.cos(a) * r, f.pos.y + h, f.pos.z + Math.sin(a) * r, -Math.sin(a) * s, 1.8, Math.cos(a) * s, [.22, .8, .55], .3 + h * .05, .5);
        }
        this.world.attractors.push({ x: f.pos.x, y: f.pos.y + 3, z: f.pos.z });
        this.pull(f, 5.5, 9, (1 + f.charge * 1.5) * dt, dt);
      } else {
        const size = Math.min(1, (3.6 - f.life) * 3) * Math.min(1, f.life * 5) * (.9 + f.charge * .7);
        this.hole.visible = true; this.hole.position.copy(f.pos); this.hole.scale.setScalar(Math.max(.01, size));
        for (let n = 0; n < 16; n++) {
          const a = Math.random() * Math.PI * 2, r = size * (1.4 + Math.random() * 1.6), s = 6;
          this.fx.spark(f.pos.x + Math.cos(a) * r, f.pos.y + Math.sin(a) * r * .32, f.pos.z + Math.sin(a) * r, -Math.sin(a) * s - Math.cos(a) * 2, Math.cos(a) * s * .32, Math.cos(a) * s - Math.sin(a) * 2, Math.random() < .5 ? [1.5, .3, 1.2] : [1.6, .8, .3], .34, .4);
        }
        this.world.attractors.push(f.pos); this.pull(f, 8 + f.charge * 4, 13, .7 * dt, dt);
        if (f.life <= 0) { this.enemies.damageArea(f.pos, 3.5 + f.charge * 2, 2.5 + f.charge * 3, [1.5, .4, 1.3]); this.fx.burst(f.pos, 220, 15, [1.5, .3, 1.4], .28, 1.1); this.world.explode(f.pos, [1.5, .3, 1.4], .9); this.sound.boom(); }
      }
      return f.life > 0;
    });
    this.ice = Math.max(0, this.ice - dt * .35); this.world.u.uIce.value.z += (this.ice - this.world.u.uIce.value.z) * Math.min(1, dt * 4);
  }

  pull(field, radius, force, damage, dt) {
    for (const s of this.enemies.living) {
      const d = s.pos.distanceTo(field.pos); if (d > radius + s.size) continue;
      s.pos.addScaledVector(field.pos.clone().sub(s.pos).normalize(), Math.min(d, force * dt * (s.boss ? .15 : 1) * .6)); this.enemies.hurt(s, damage);
    }
  }
}
