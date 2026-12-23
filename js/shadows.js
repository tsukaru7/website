import * as THREE from 'three';
import { height, WATER_LEVEL } from './world.js';

const MAX = 14;

// Les ombres traversent la vallée vers le joueur, par vagues.
export class Shadows {
  constructor(world, fx, sound) {
    this.world = world; this.fx = fx; this.sound = sound;
    this.active = false; this.wave = 0; this.toSpawn = 0; this.pause = 0; this.timer = 0;
    this.score = 0; this.combo = 0; this.comboTime = 0; this.energy = 0; this.onMessage = () => {};
    try { this.best = Number(localStorage.getItem('vallee-record')) || 0; } catch { this.best = 0; }
    const geometry = new THREE.IcosahedronGeometry(1, 5);
    this.list = Array.from({ length: MAX }, () => {
      const own = { uHit: { value: 0 }, uFrozen: { value: 0 }, uSeed: { value: Math.random() * 50 } };
      const material = world.material(
        `uniform float uSeed; varying vec3 vN,vP,vO; void main(){ vec3 p=position; vO=p; float t=uTime*1.6+uSeed;
          float n=sin(p.x*3.+t)*sin(p.y*4.-t*1.3)*sin(p.z*3.+t*.7); float tail=smoothstep(.2,-1.,p.y);
          p*=1.+n*.16; p.y-=tail*.7; p.x+=tail*sin(t*2.+p.y*4.)*.3; p.xz*=1.-tail*.45;
          vec4 w=modelMatrix*vec4(p,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
        `uniform float uHit,uFrozen; varying vec3 vN,vP,vO; void main(){ vec3 v=normalize(cameraPosition-vP); float rim=pow(1.-abs(dot(normalize(vN),v)),2.2);
          vec3 c=vec3(.012,.004,.03)+rim*vec3(.75,.12,1.1);
          vec2 e=vec2(abs(vO.x)-.34,vO.y-.18-abs(vO.x)*.25); float eye=vO.z>0.?1.-smoothstep(.1,.16,length(e*vec2(.75,1.5))):0.;
          c=mix(c,vec3(.25,.6,.85)+rim*vec3(.6,.9,1.),uFrozen*.65); c+=eye*mix(vec3(2.6,.5,.25),vec3(.4,1.,1.4),uFrozen); c+=uHit*vec3(.75,.5,.45);
          gl_FragColor=vec4(c,1.); }`);
      material.uniforms = { ...world.u, ...own };
      const mesh = world.add(new THREE.Mesh(geometry, material)); mesh.visible = false;
      return { mesh, own, alive: false, pos: new THREE.Vector3(), push: new THREE.Vector3() };
    });
  }

  get living() { return this.list.filter(s => s.alive); }

  spawn(boss = false, near = false) {
    const s = this.list.find(o => !o.alive); if (!s) return;
    const z = near ? -13 : -34 - Math.random() * 6;
    s.alive = true; s.boss = boss; s.hp = s.maxHp = boss ? 14 + this.wave : near ? 1 : 1.6 + this.wave * .25; s.size = boss ? 2.6 : .85 + Math.random() * .4;
    s.speed = near ? 0 : (boss ? .75 : Math.min(2.4, 1.2 + this.wave * .1)) * (.85 + Math.random() * .3);
    s.frozen = 0; s.phase = Math.random() * 9; s.grow = 0; s.lane = near ? 0 : (Math.random() - .5) * 17; s.pos.set(near ? 0 : s.lane * 1.6, 2, z); s.push.set(0, 0, 0);
    s.mesh.visible = true;
  }

  begin() { if (this.active) return; this.active = true; this.nextWave(); }
  nextWave() {
    this.wave++; const boss = this.wave % 4 === 0;
    this.toSpawn = Math.min(3 + this.wave * 2, 22); this.timer = 1.5;
    if (boss) this.spawn(true);
    this.onMessage(boss ? `Vague ${this.wave} : le Colosse arrive` : `Vague ${this.wave}`); this.sound.wave();
  }

  hurt(s, amount, color = [1, .6, 1]) {
    if (!s.alive) return;
    s.hp -= amount; s.own.uHit.value = Math.min(1, s.own.uHit.value + amount * .7);
    if (s.hp > 0) return;
    s.alive = false; s.mesh.visible = false;
    this.fx.burst(s.pos, s.boss ? 260 : 70, s.boss ? 13 : 7, [.7, .2, 1], .22, 1.3);
    this.fx.burst(s.pos, s.boss ? 160 : 45, s.boss ? 9 : 5, color, .16, 1.7, -1);
    if (s.boss) this.world.explode(s.pos, [1.4, .5, 1.6], 1);
    this.combo++; this.comboTime = 5; this.score += (s.boss ? 100 : 10) * Math.min(this.combo, 10);
    if (!this.ultimate) this.energy = Math.min(1, this.energy + (s.boss ? .5 : .1)); this.sound.kill(this.combo);
    if (this.score > this.best) { this.best = this.score; try { localStorage.setItem('vallee-record', this.best); } catch { /* stockage indisponible */ } }
  }

  damageArea(at, radius, amount, color, freeze = 0) {
    for (const s of this.living) if (s.pos.distanceTo(at) < radius + s.size) {
      if (freeze) s.frozen = Math.max(s.frozen, s.boss ? freeze * .4 : freeze);
      if (!s.boss) s.push.add(s.pos.clone().sub(at).setY(0).normalize().multiplyScalar(4));
      this.hurt(s, amount, color);
    }
  }

  update(dt) {
    this.comboTime -= dt; if (this.comboTime <= 0) this.combo = 0;
    if (this.active) {
      this.timer -= dt;
      if (this.toSpawn > 0 && this.timer <= 0) { this.spawn(); this.toSpawn--; this.timer = Math.max(.7, 2.4 - this.wave * .15); }
      if (this.toSpawn === 0 && !this.living.length) { this.pause += dt; if (this.pause > 2.5) { this.pause = 0; this.nextWave(); } }
    }
    for (const s of this.list) {
      if (!s.alive) continue;
      s.frozen = Math.max(0, s.frozen - dt); s.grow = Math.min(1, s.grow + dt * 1.5); s.phase += dt * (s.frozen ? 0 : 1);
      const close = Math.max(0, Math.min(1, -s.pos.z / 38));
      if (!s.frozen) { s.pos.z += s.speed * dt; s.pos.x += (s.lane * (.35 + close) + Math.sin(s.phase * .9) * (s.speed ? 1.3 : .4) - s.pos.x) * dt * .9; }
      s.pos.addScaledVector(s.push, dt); s.push.multiplyScalar(Math.exp(-dt * 3));
      const floor = Math.max(height(s.pos.x, s.pos.z), WATER_LEVEL) + s.size * 1.35 + .4;
      s.pos.y += (floor + Math.sin(s.phase * 1.7) * .25 - s.pos.y) * Math.min(1, dt * 3);
      s.mesh.position.copy(s.pos); s.mesh.scale.setScalar(s.size * s.grow); s.mesh.lookAt(this.world.camera.position);
      s.own.uHit.value *= Math.exp(-dt * 7); s.own.uFrozen.value += ((s.frozen ? 1 : 0) - s.own.uFrozen.value) * Math.min(1, dt * 9);
      if (Math.random() < dt * 14) this.fx.spark(s.pos.x + (Math.random() - .5) * s.size, s.pos.y - s.size, s.pos.z, 0, .5, -.6, [.32, .06, .5], .16 * s.size, 1.1);
      if (s.pos.z > 3.5) { // L'ombre a atteint le joueur : série perdue et fleurs fanées.
        s.alive = false; s.mesh.visible = false; this.combo = 0; this.world.shake = .9; this.energy = Math.max(0, this.energy - .25);
        this.world.growth.forEach((g, i, all) => { all[i] = g * .35; });
        this.fx.burst(s.pos, 90, 9, [.6, .05, .5], .3, 1); this.sound.hit(); this.onMessage('Une ombre est passée');
      }
    }
  }
}
