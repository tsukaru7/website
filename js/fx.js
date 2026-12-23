import * as THREE from 'three';

const MAX = 4200, POINTS = 26, BOLTS = 14;

// Réserve commune d'étincelles et d'éclairs : rien n'est créé en cours de jeu.
export class Effects {
  constructor(world) {
    this.world = world; this.next = 0;
    this.pos = new Float32Array(MAX * 3); this.vel = new Float32Array(MAX * 3); this.color = new Float32Array(MAX * 3);
    this.size = new Float32Array(MAX); this.life = new Float32Array(MAX); this.span = new Float32Array(MAX).fill(1); this.fall = new Float32Array(MAX); this.show = new Float32Array(MAX); this.solid = new Float32Array(MAX); this.grow = new Float32Array(MAX);
    const geometry = new THREE.BufferGeometry();
    const attribute = (name, array, n) => { const a = new THREE.BufferAttribute(array, n).setUsage(THREE.DynamicDrawUsage); geometry.setAttribute(name, a); return a; };
    this.attributes = [attribute('position', this.pos, 3), attribute('aColor', this.color, 3), attribute('aSize', this.show, 1), attribute('aSolid', this.solid, 1)];
    world.add(new THREE.Points(geometry, world.material(
      `attribute vec3 aColor; attribute float aSize,aSolid; varying vec4 vC; void main(){ vec4 p=viewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; vC=vec4(aColor,aSolid);
        gl_PointSize=aSize<=0.?0.:min(uPixel*aSize*700./max(-p.z,.5),uPixel*420.); if(aSize<=0.) gl_Position=vec4(2.,2.,2.,1.); }`,
      `varying vec4 vC; void main(){ vec2 q=gl_PointCoord-.5; float d=length(q)*2.; if(d>1.) discard; vec3 col; float a; if(vC.w>.01){ a=smoothstep(1.,.45,d+(nz(gl_FragCoord.xy*.09)-.5)*.5)*vC.w; col=vC.rgb*(uSunCol*(.3-q.y*.42-q.x*.18)+uSkyCol*.3)*a; } else { a=0.; float g=exp(-d*d*4.5)*(1.-smoothstep(.75,1.,d)); col=(vC.rgb+vC.rgb*exp(-d*d*25.))*g; a=min(.85,max(col.r,max(col.g,col.b))*.55); } gl_FragColor=vec4(finish(col),a); }`,
      { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthWrite: false }))).renderOrder = 12;

    this.bolts = Array.from({ length: BOLTS }, () => {
      const g = new THREE.BufferGeometry(), index = [];
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(POINTS * 6), 3).setUsage(THREE.DynamicDrawUsage));
      for (let i = 0; i < POINTS - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      g.setIndex(index);
      const mesh = world.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
      mesh.visible = false; return { mesh, life: 0 };
    });
  }

  spark(x, y, z, vx, vy, vz, color, size, life, fall = 0) {
    const i = this.next, k = i * 3; this.next = (i + 1) % MAX;
    this.pos[k] = x; this.pos[k + 1] = y; this.pos[k + 2] = z; this.vel[k] = vx; this.vel[k + 1] = vy; this.vel[k + 2] = vz;
    this.color.set(color, k); this.size[i] = size; this.life[i] = this.span[i] = life; this.fall[i] = fall; this.solid[i] = 0; this.grow[i] = 0; return i;
  }
  // Fumée ou poussière : opaque, éclairée par le soleil, elle gonfle et s'efface.
  puff(x, y, z, vx, vy, vz, color, size, life, thick = .7) { const i = this.spark(x, y, z, vx, vy, vz, color, size, life, -.4); this.solid[i] = thick; this.thick ??= new Float32Array(MAX); this.thick[i] = thick; this.grow[i] = 1; }
  dust(at, count, spread, color = [.62, .56, .48]) { for (let i = 0; i < count; i++) { const a = Math.random() * 6.283, r = Math.random() * spread; this.puff(at.x + Math.cos(a) * r, at.y + Math.random() * spread * .5, at.z + Math.sin(a) * r, Math.cos(a) * spread * .8, .5 + Math.random(), Math.sin(a) * spread * .8, color, .5 + Math.random() * spread * .5, 1 + Math.random() * 1.4, .55); } }

  burst(at, count, speed, color, size, life, fall = 0) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, r = Math.sqrt(1 - u * u), v = speed * (.3 + Math.random() * .7);
      this.spark(at.x, at.y, at.z, Math.cos(a) * r * v, u * v + speed * .2, Math.sin(a) * r * v, color, size * (.5 + Math.random()), life * (.5 + Math.random() * .5), fall);
    }
  }

  bolt(from, to, width, color, life = .28) {
    const slot = this.bolts.reduce((a, b) => (b.life < a.life ? b : a)), p = slot.mesh.geometry.attributes.position;
    const length = from.distanceTo(to); let ox = 0, oy = 0;
    for (let i = 0; i < POINTS; i++) {
      const t = i / (POINTS - 1), edge = Math.sin(t * Math.PI);
      ox = ox * .7 + (Math.random() - .5) * length * .11; oy = oy * .7 + (Math.random() - .5) * length * .06;
      const x = from.x + (to.x - from.x) * t + ox * edge, y = from.y + (to.y - from.y) * t + oy * edge, z = from.z + (to.z - from.z) * t, w = width * (1 - t * .5);
      p.setXYZ(i * 2, x - w, y - w * .5, z); p.setXYZ(i * 2 + 1, x + w, y + w * .5, z);
    }
    p.needsUpdate = true; slot.life = slot.span = life; slot.mesh.material.color.setRGB(...color); slot.mesh.visible = true;
  }

  update(dt) {
    const { pos, vel, life } = this, drag = Math.exp(-dt * 1.4);
    for (let i = 0; i < MAX; i++) {
      if (life[i] <= 0) { this.show[i] = 0; continue; }
      life[i] -= dt; const k = i * 3;
      vel[k] *= drag; vel[k + 1] = vel[k + 1] * drag - this.fall[i] * dt; vel[k + 2] *= drag;
      pos[k] += vel[k] * dt; pos[k + 1] += vel[k + 1] * dt; pos[k + 2] += vel[k + 2] * dt;
      const t = Math.max(0, life[i] / this.span[i]); if (this.grow[i]) { this.show[i] = this.size[i] * (1.6 - t); this.solid[i] = this.thick[i] * Math.min(1, t * 2.2) * Math.min(1, (1 - t) * 8); } else this.show[i] = this.size[i] * t;
    }
    for (const a of this.attributes) a.needsUpdate = true;
    for (const b of this.bolts) if (b.life > 0) { b.life -= dt; b.mesh.material.opacity = Math.max(0, b.life / b.span) * (.6 + Math.random() * .4); b.mesh.visible = b.life > 0; }
  }
}
