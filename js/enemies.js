import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { height, roadX } from './world.js';

const TYPES = {
  minion: { hp: 1.3, speed: 1.15, scale: 1.05, walk: 'Walking_D_Skeletons', pace: 1.1, right: 'Skeleton_Blade', count: 5, points: 10, hit: 4 },
  rogue: { hp: 1, speed: 2.7, scale: 1, walk: 'Running_A', pace: .95, right: 'Skeleton_Blade', count: 3, points: 15, hit: 4 },
  warrior: { hp: 3, speed: .95, scale: 1.2, walk: 'Walking_D_Skeletons', pace: .95, right: 'Skeleton_Axe', left: 'Skeleton_Shield_Large_A', count: 3, points: 25, hit: 7 },
  mage: { hp: 2, speed: 1.05, scale: 1.1, walk: 'Walking_D_Skeletons', pace: 1, right: 'Skeleton_Staff', count: 2, points: 20, hit: 6 },
  king: { hp: 16, speed: .7, scale: 2.7, walk: 'Walking_D_Skeletons', pace: .6, right: 'Skeleton_Axe', left: 'Skeleton_Shield_Large_A', count: 1, points: 150, hit: 16, model: 'warrior' },
};
const REACH = 1; // là où les squelettes frappent le rempart

export class Enemies {
  constructor(world, fx, sound) {
    Object.assign(this, { world, fx, sound }); this.onMessage = () => {}; this.onFall = () => {};
    try { this.best = Number(localStorage.getItem('rempart-record')) || 0; } catch { this.best = 0; }
    this.list = Object.entries(TYPES).flatMap(([name, type]) => Array.from({ length: type.count }, () => this.build(name, type)));
    this.reset();
  }
  reset() { this.active = this.over = false; this.wave = 0; this.queue = []; this.timer = 0; this.pause = 0; this.score = 0; this.combo = 0; this.comboTime = 0; this.energy = 0; this.health = 100; for (const s of this.list) this.hide(s); }
  hide(s) { s.alive = false; s.state = 'off'; s.root.visible = false; }

  // Fusionne les morceaux d'un squelette : 3 dessins par ennemi au lieu de 10.
  template(name) {
    this.templates ??= {}; if (this.templates[name]) return this.templates[name];
    const root = this.world.assets.characters[name], parts = []; root.traverse(o => { if (o.isSkinnedMesh && !/Eyes/.test(o.name)) parts.push(o); });
    const keep = parts[0], attributes = ['position', 'normal', 'uv', 'skinIndex', 'skinWeight'];
    const merged = mergeGeometries(parts.map(p => { const g = p.geometry.clone(); for (const a of Object.keys(g.attributes)) if (!attributes.includes(a)) g.deleteAttribute(a); return g; }));
    if (merged) { keep.geometry = merged; for (const p of parts.slice(1)) p.removeFromParent(); }
    return this.templates[name] = root;
  }

  build(name, type) {
    const { world } = this, root = clone(this.template(type.model ?? name)), own = { uHit: { value: 0 }, uFrozen: { value: 0 }, uGone: { value: 0 } };
    const skin = map => world.enchant(new THREE.MeshLambertMaterial({ map }), { key: 'mort', own,
      color: 'if(noise2(vWorld.xy*7.+vWorld.z*5.)<uGone*1.05) discard; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.45,.8,1.)*(.5+dot(diffuseColor.rgb,vec3(.4))),uFrozen*.8);',
      glow: `outgoingLight+=uHit*vec3(.9,.45,.25)+smoothstep(.18,0.,abs(noise2(vWorld.xy*7.+vWorld.z*5.)-uGone*1.05))*step(.01,uGone)*vec3(1.6,.5,.12);${name === 'king' ? 'outgoingLight+=vec3(.03,.1,.07);' : ''}` });
    for (const [slot, prop] of [['handslotr', type.right], ['handslotl', type.left]]) if (prop) { const w = this.world.assets.props[prop].clone(); w.position.set(0, 0, 0); root.getObjectByName(slot)?.add(w); }
    const eyes = new THREE.MeshBasicMaterial({ color: name === 'king' ? new THREE.Color(.3, 2.6, 1.5) : name === 'mage' ? new THREE.Color(1.6, .5, 2.6) : new THREE.Color(2.8, .7, .15) }); let body;
    root.traverse(o => { if (!o.isMesh) return; o.frustumCulled = false; o.material = /Eyes/.test(o.name) || o.material.name === 'Glow' ? eyes : (body ??= skin(o.material.map)); o.castShadow = o.material !== eyes; });
    if (name === 'king') { // Couronne d'or
      const gold = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .62, .12) }), crown = new THREE.Group(); crown.add(new THREE.Mesh(new THREE.CylinderGeometry(.42, .38, .16, 16, 1, true), gold));
      gold.side = THREE.DoubleSide; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, spike = new THREE.Mesh(new THREE.ConeGeometry(.07, .24, 4), gold); spike.position.set(Math.cos(a) * .41, .18, Math.sin(a) * .41); crown.add(spike); }
      crown.position.y = .92; root.getObjectByName('head')?.add(crown);
    }
    root.scale.setScalar(type.scale); this.world.scene.add(root); const mixer = new THREE.AnimationMixer(root), actions = {};
    for (const clip of this.world.assets.clips) actions[clip.name] = mixer.clipAction(clip);
    return { name, type, root, own, mixer, actions, boss: name === 'king', scale: type.scale, size: .75 * type.scale, pos: new THREE.Vector3(), push: new THREE.Vector3() };
  }

  play(s, name, { once = false, speed = 1, fade = .18 } = {}) {
    const next = s.actions[name]; if (!next || (s.playing === next && !once)) return;
    next.reset(); next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat); next.clampWhenFinished = once; next.timeScale = speed; next.play(); if (s.playing && s.playing !== next) s.playing.crossFadeTo(next, fade); s.playing = next; return next.getClip().duration / speed;
  }

  get living() { return this.list.filter(s => s.alive); }

  spawn(name = 'minion', near = false) {
    const s = this.list.find(o => o.name === name && o.state === 'off') ?? (name === 'king' ? null : this.list.find(o => o.state === 'off' && !o.boss)); if (!s) return null;
    const z = near ? -9 : s.boss ? -30 : -20 - Math.random() * 10, x = roadX(z) + (near ? 0 : (Math.random() - .5) * (s.boss ? 1 : 11));
    Object.assign(s, { alive: true, state: 'rise', hp: s.type.hp * (1 + Math.max(0, this.wave - 1) * .09), frozen: 0, dummy: near, lane: near ? x : (Math.random() - .5) * 8.5, fall: 0, playing: null, clock: 0 }); s.maxHp = s.hp;
    s.pos.set(x, height(x, z) + 1.15 * s.scale, z); s.push.set(0, 0, 0); s.own.uGone.value = s.own.uHit.value = s.own.uFrozen.value = 0; s.mixer.stopAllAction(); s.mixer.timeScale = 1; s.root.visible = true; s.root.rotation.set(0, 0, 0);
    s.clock = Math.min(2.2, this.play(s, 'Spawn_Ground_Skeletons', { once: true, speed: 1.3 })); this.fx.burst(new THREE.Vector3(x, height(x, z) + .2, z), 26, 3.4, [.5, .3, .12], .2, .9, 5); return s;
  }

  begin() { if (!this.active) { this.active = true; this.nextWave(); } }
  nextWave() {
    this.wave++; const w = this.wave, boss = w % 4 === 0, n = Math.min(3 + w * 2, 24); this.queue = [];
    for (let i = 0; i < n; i++) { const r = Math.random(); this.queue.push(w > 2 && r < .2 ? 'warrior' : w > 1 && r < .42 ? 'rogue' : w > 2 && r < .56 ? 'mage' : 'minion'); }
    if (boss) this.queue.unshift('king'); if (w > 1) this.health = Math.min(100, this.health + 20);
    this.timer = 1.4; this.onMessage(boss ? 'Le Roi des morts' : `Vague ${w}`); this.sound.wave();
  }

  hurt(s, amount, color = [1.4, .8, .3]) {
    if (!s.alive) return; s.hp -= amount; s.own.uHit.value = Math.min(1, s.own.uHit.value + amount * .5);
    if (s.hp > 0) { if (amount > .4 && !s.boss && s.state === 'walk' && !s.frozen) { this.play(s, 'Hit_A', { once: true, speed: 1.4, fade: .06 }); s.state = 'hit'; s.clock = .45; } return; }
    s.alive = false; s.state = 'dead'; s.clock = 0; s.frozen = 0; s.mixer.timeScale = 1; this.play(s, 'Death_C_Skeletons', { once: true, speed: 1.3, fade: .06 });
    this.fx.burst(s.pos, s.boss ? 200 : 36, s.boss ? 11 : 5, color, .15, .9, 5); if (s.boss) this.world.explode(s.pos, [.3, 1.5, .9], 1);
    this.combo++; this.comboTime = 5; this.score += s.type.points * Math.min(this.combo, 10); if (!this.ultimate) this.energy = Math.min(1, this.energy + (s.boss ? .5 : .09)); this.sound.kill(this.combo);
    if (this.score > this.best) { this.best = this.score; try { localStorage.setItem('rempart-record', this.best); } catch { /* stockage indisponible */ } }
  }

  damageArea(at, radius, amount, color, freeze = 0) {
    for (const s of this.living) if (s.pos.distanceTo(at) < radius + s.size) {
      if (freeze) s.frozen = Math.max(s.frozen, s.boss ? freeze * .35 : freeze); if (!s.boss) s.push.add(s.pos.clone().sub(at).setY(0).normalize().multiplyScalar(3.5)); this.hurt(s, amount, color);
    }
  }

  strike(s) {
    if (this.over || !this.active) return; this.health = Math.max(0, this.health - s.type.hit); this.world.shake = Math.max(this.world.shake, s.boss ? 1 : .4); this.world.grade.uniforms.uHurt.value = 1; this.sound.hit();
    this.fx.burst(new THREE.Vector3(s.pos.x, 2.2, 3.9), 14, 3, [.7, .55, .4], .09, .5, 8);
    if (this.health <= 0) { this.over = true; this.active = false; this.queue = []; for (const o of this.living) { o.state = 'cheer'; this.play(o, 'Taunt'); } this.onFall(); }
  }

  update(dt) {
    this.comboTime -= dt; if (this.comboTime <= 0) this.combo = 0;
    if (this.active) {
      this.timer -= dt; if (this.queue.length && this.timer <= 0) { if (this.spawn(this.queue[0])) this.queue.shift(); this.timer = Math.max(.65, 2.3 - this.wave * .14); }
      if (!this.queue.length && !this.living.length) { this.pause += dt; if (this.pause > 2.2) { this.pause = 0; this.nextWave(); } }
    }
    for (const s of this.list) {
      if (s.state === 'off') continue; s.clock -= dt; s.frozen = Math.max(0, s.frozen - dt); if (s.alive) s.mixer.timeScale = s.frozen ? 0 : 1; s.mixer.update(dt);
      s.own.uHit.value *= Math.exp(-dt * 8); s.own.uFrozen.value += ((s.frozen ? 1 : 0) - s.own.uFrozen.value) * Math.min(1, dt * 9);
      const ground = height(s.pos.x, s.pos.z) + 1.15 * s.scale;
      if (s.state === 'dead') { if (s.clock < -1.1) s.own.uGone.value = Math.min(1, (-s.clock - 1.1) / .8); if (s.clock < -2) { this.hide(s); continue; } }
      else if (!s.frozen) {
        if ((s.state === 'rise' || s.state === 'hit') && s.clock <= 0) s.state = 'walk';
        if (s.state === 'walk') {
          if (s.dummy) this.play(s, 'Idle_Combat');
          else {
            this.play(s, s.type.walk, { speed: s.type.pace }); const goal = s.pos.z > -11 ? s.lane : roadX(s.pos.z) + s.lane * .55, dx = Math.max(-1, Math.min(1, (goal - s.pos.x) * .5)), dz = Math.max(.35, 1 - Math.abs(dx) * .4);
            if (s.pos.y < ground + .5) { s.pos.x += dx * s.type.speed * dt; s.pos.z += dz * s.type.speed * dt; } s.root.rotation.y += (Math.atan2(dx, dz) - s.root.rotation.y) * Math.min(1, dt * 5);
            if (s.pos.z > REACH - (s.boss ? 1.4 : 0)) { s.state = 'attack'; s.clock = .3; s.struck = true; }
          }
        } else if (s.state === 'attack') {
          s.root.rotation.y *= Math.exp(-dt * 6);
          if (s.clock <= 0) { this.play(s, s.boss ? '2H_Melee_Attack_Chop' : '1H_Melee_Attack_Chop', { once: true, speed: s.boss ? .8 : 1 }); s.clock = s.boss ? 2.8 : 1.9; s.struck = false; }
          else if (!s.struck && s.clock < (s.boss ? 1.8 : 1.4)) { s.struck = true; this.strike(s); }
          if (s.pos.z < REACH - 2) s.state = 'walk';
        }
      }
      s.pos.addScaledVector(s.push, dt); s.push.multiplyScalar(Math.exp(-dt * 3)); s.pos.z = Math.min(s.pos.z, REACH + .1);
      // Soulevé par un sort, puis rattrapé par la gravité.
      if (s.pos.y > ground) { s.fall += 14 * dt; s.pos.y = Math.max(ground, s.pos.y - s.fall * dt); } else { s.fall = 0; s.pos.y = ground; }
      s.root.position.set(s.pos.x, s.pos.y - 1.15 * s.scale, s.pos.z);
    }
    // Les vivants ne se marchent pas dessus.
    const living = this.living; for (const a of living) for (const b of living) if (a !== b && !b.boss) { const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz) || .01, gap = a.size + b.size; if (d < gap) b.pos.x += dx / d * (gap - d) * Math.min(1, dt * 4); }
  }
}
