import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const WATER = -.75, FLOWERS = 2600, GRASS = 14000, FLIES = 2600;
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const random = (() => { let s = 7; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();

export const WATER_LEVEL = WATER;
export function height(x, z) {
  const hills = Math.sin(x * .16 + 1) * .7 + Math.sin(z * .19 + x * .07) * .7 + Math.sin(x * .43 + z * .31) * .22;
  const lake = Math.exp(-(((x - 5) / 13) ** 2 + ((z + 17) / 9) ** 2)) * 3.4;
  const far = smooth(24, 70, Math.hypot(x, z + 4));
  const ridge = Math.abs(Math.sin(x * .085 + 1.3) + Math.sin(z * .07 + x * .045) * .7) * 9 + Math.abs(Math.sin(x * .23 + z * .13)) * 3;
  return hills - lake + far * (ridge + 2) + .5;
}

export class World {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, 1, .1, 400);
    this.shake = 0; this.attractors = []; this.beforeRender = () => {};
    this.time = 0; this.sky = 0; this.skyTarget = 0;
    this.pointers = [0, 1].map(() => ({ power: 0, ground: new THREE.Vector3(0, 0, -8), air: new THREE.Vector3(0, 3, -8), gesture: 'open', px: 0 }));
    // Uniformes partagés par tous les matériaux.
    this.u = {
      uTime: { value: 0 }, uSky: { value: 0 },
      uHands: { value: [new THREE.Vector4(), new THREE.Vector4()] },
      uWave: { value: new THREE.Vector4(0, 0, 0, 99) }, // x, y, z, âge
      uPixel: { value: 1 },
      uWaveColor: { value: new THREE.Color(.4, 1.3, 1.1) },
      uIce: { value: new THREE.Vector3(0, 0, 0) }, // x, z, rayon gelé
    };
    this.common = `
      uniform float uTime, uSky, uPixel; uniform vec4 uHands[2]; uniform vec4 uWave; uniform vec3 uWaveColor, uIce;
      vec3 tri(vec3 night, vec3 dawn, vec3 day){ vec3 c = uSky < .5 ? mix(night,dawn,uSky*2.) : mix(dawn,day,uSky*2.-1.); return pow(c, vec3(1.45)); }
      vec3 horizon(){ return tri(vec3(.035,.09,.19), vec3(.95,.4,.34), vec3(.55,.78,.86)); }
      float wave(vec2 p){ float r = distance(p,uWave.xz) - uWave.w*17.; return exp(-r*r*.45)*exp(-uWave.w*1.1); }
      float glow(vec2 p){ float g=0.; for(int i=0;i<2;i++){ vec2 d=p-uHands[i].xz; g+=uHands[i].w*exp(-dot(d,d)*.1);} return g; }
      vec3 fog(vec3 c, vec3 p){ return mix(c, horizon(), 1.-exp(-pow(distance(p,cameraPosition)*.0145,1.7))); }`;
    this.buildSky(); this.buildGround(); this.buildWater(); this.buildGrass(); this.buildFlowers(); this.buildFlies(); this.buildFingers(); this.buildArc();
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .6, .6, .5);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.ratio = Math.min(devicePixelRatio, 1.5); this.slow = 0;
    addEventListener('resize', () => this.resize()); this.resize();
  }

  material(vertexShader, fragmentShader, options = {}) {
    return new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: this.common + vertexShader, fragmentShader: this.common + fragmentShader, ...options });
  }

  add(mesh) { mesh.frustumCulled = false; this.scene.add(mesh); return mesh; }

  buildSky() {
    const mesh = this.add(new THREE.Mesh(new THREE.SphereGeometry(250, 48, 32), this.material(
      `varying vec3 vDir; void main(){ vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      `varying vec3 vDir;
      float hash(vec3 p){ return fract(sin(dot(p,vec3(12.99,78.23,37.72)))*43758.5453); }
      void main(){ vec3 d=normalize(vDir); float h=max(d.y,0.);
        vec3 c=mix(horizon(), tri(vec3(.006,.012,.055),vec3(.13,.12,.36),vec3(.1,.34,.68)), pow(smoothstep(0.,.65,h),.6));
        float night=1.-smoothstep(.15,.6,uSky);
        vec3 q=d*170., cell=floor(q); float r=hash(cell);
        vec3 off=vec3(hash(cell+1.),hash(cell+2.),hash(cell+3.))*.5+.25;
        float star=step(.988,r)*smoothstep(.24,.0,length(fract(q)-off));
        c+=star*night*(.7+.5*sin(uTime*2.+r*900.))*vec3(.8,.9,1.)*2.;
        float a=d.x/(.35+h); float curtain=.32+.09*sin(a*3.+uTime*.12)+.045*sin(a*8.-uTime*.2);
        float au=smoothstep(curtain-.03,curtain+.02,h)*exp(-max(h-curtain,0.)*8.);
        au*=(.55+.45*sin(a*30.+uTime*.35+sin(a*7.)*2.))*(.5+.5*sin(a*1.7+uTime*.1));
        c+=au*night*mix(vec3(.05,.8,.5),vec3(.5,.18,.8),smoothstep(0.,.25,h-curtain))*.7;
        vec3 m=normalize(vec3(-.42,.36,-1.)); float md=distance(d,m);
        c+=night*(smoothstep(.063,.059,md)*vec3(.8,.88,.95)*(.8-.2*smoothstep(-.03,.05,d.x-m.x))+vec3(.05,.1,.19)*exp(-md*6.));
        vec3 s=normalize(vec3(.3,-.12+uSky*.62,-1.)); float sd=distance(d,s);
        c+=smoothstep(.1,.5,uSky)*(smoothstep(.085,.075,sd)*vec3(1.6,1.15,.65)+vec3(.55,.24,.08)*(1.-.6*uSky)*exp(-sd*5.));
        gl_FragColor=vec4(c,1.); }`, { side: THREE.BackSide, depthWrite: false })));
    mesh.renderOrder = -1;
  }

  buildGround() {
    const geometry = new THREE.PlaneGeometry(200, 170, 200, 170).rotateX(-Math.PI / 2).translate(0, 0, -45);
    const p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)));
    geometry.computeVertexNormals();
    this.add(new THREE.Mesh(geometry, this.material(
      `varying vec3 vP,vN; void main(){ vP=position; vN=normal; vP.y+=wave(position.xz)*.7; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      `varying vec3 vP,vN; void main(){ vec3 n=normalize(vN);
        float light=.35+.65*max(dot(n,normalize(vec3(-.4,.7,-.35))),0.);
        vec3 c=mix(tri(vec3(.02,.075,.105),vec3(.2,.13,.22),vec3(.14,.32,.16)),tri(vec3(.07,.12,.24),vec3(.5,.25,.34),vec3(.42,.5,.5)),smoothstep(2.,12.,vP.y))*light*1.4;
        float shore=smoothstep(.35,.0,abs(vP.y+.72)); c+=shore*vec3(.02,.2,.2)*(1.-uSky);
        c+=glow(vP.xz)*vec3(.02,.24,.2); c+=wave(vP.xz)*uWaveColor;
        gl_FragColor=vec4(fog(c,vP),1.); }`)));
  }

  buildWater() {
    const water = this.add(new THREE.Mesh(new THREE.PlaneGeometry(60, 45).rotateX(-Math.PI / 2).translate(5, WATER, -18), this.material(
      `varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      `varying vec3 vP; void main(){ vec2 p=vP.xz; vec2 r=vec2(sin(p.x*2.1+uTime*.9+sin(p.y*1.7)),sin(p.y*3.1-uTime*1.1+sin(p.x*1.3)))*.05;
        for(int i=0;i<2;i++){ vec2 d=p-uHands[i].xz; float l=length(d); r+=d/(l+.1)*sin(l*5.-uTime*6.)*exp(-l*.5)*.12*uHands[i].w; }
        vec3 v=normalize(vP-cameraPosition); vec3 ref=normalize(reflect(v,normalize(vec3(r.x,1.,r.y))));
        vec3 c=mix(horizon(),tri(vec3(.01,.03,.09),vec3(.2,.15,.38),vec3(.12,.36,.6)),smoothstep(0.,.6,ref.y));
        vec3 m=normalize(vec3(-.42,.36,-1.)); c+=(1.-uSky)*pow(max(dot(ref,m),0.),90.)*vec3(.7,.9,1.)*1.5;
        vec3 s=normalize(vec3(.3,-.12+uSky*.62,-1.)); c+=smoothstep(.1,.5,uSky)*pow(max(dot(ref,s),0.),70.)*vec3(1.4,.8,.35);
        c+=glow(p)*vec3(.03,.35,.32)+wave(p)*uWaveColor;
        float ice=1.-smoothstep(uIce.z-.8,uIce.z,distance(p,uIce.xy)+sin(p.x*3.)*.25+sin(p.y*4.)*.25);
        float crack=smoothstep(.93,1.,sin(p.x*2.3+sin(p.y*1.9)*2.))+smoothstep(.95,1.,sin(p.y*2.9+sin(p.x*2.4)*2.));
        c=mix(c,tri(vec3(.3,.55,.72),vec3(.8,.62,.75),vec3(.8,.93,.98))+crack*.25,ice*.85);
        gl_FragColor=vec4(fog(c,vP),1.); }`)));
    water.renderOrder = 0;
  }

  // Tire au hasard un point de terre ferme, plus dense près de la caméra.
  spot(maxDepth) {
    for (;;) {
      const depth = random() ** 1.5 * maxDepth, x = (random() - .5) * (10 + depth * 1.7), z = 8 - depth, y = height(x, z);
      if (y > WATER + .12) return [x, y - .03, z];
    }
  }

  instanced(base, count, depth) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = base.index;
    for (const name in base.attributes) geometry.setAttribute(name, base.attributes[name]);
    const spots = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) spots.set([...this.spot(depth), random()], i * 4);
    geometry.setAttribute('aSpot', new THREE.InstancedBufferAttribute(spots, 4));
    geometry.instanceCount = count;
    return { geometry, spots };
  }

  buildGrass() {
    const base = new THREE.BufferGeometry();
    base.setAttribute('position', new THREE.Float32BufferAttribute([-.028, 0, 0, .028, 0, 0, -.018, .5, 0, .018, .5, 0, 0, 1, 0], 3));
    base.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
    const { geometry } = this.instanced(base, GRASS, 38);
    this.add(new THREE.Mesh(geometry, this.material(
      `attribute vec4 aSpot; varying float vH; varying vec3 vP; void main(){ vH=position.y; float r=aSpot.w, a=r*40.;
        vec3 p=vec3(position.x*cos(a),position.y*(.25+.5*r),position.x*sin(a));
        float k=vH*vH; p.x+=k*(.12*sin(uTime*1.3+aSpot.x*.6+aSpot.z*.4)+.2*(r-.5));
        for(int i=0;i<2;i++){ vec2 d=aSpot.xz-uHands[i].xz; float l=length(d); p.xz+=d/(l+.2)*k*.45*exp(-l*l*.3)*uHands[i].w; }
        vec2 w=aSpot.xz-uWave.xz; p.xz+=w/(length(w)+.1)*k*wave(aSpot.xz)*.9;
        vP=p+aSpot.xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      `varying float vH; varying vec3 vP; void main(){ vec3 c=mix(tri(vec3(.012,.05,.07),vec3(.12,.08,.15),vec3(.07,.2,.09)),tri(vec3(.04,.22,.24),vec3(.55,.28,.3),vec3(.36,.58,.24)),vH);
        c+=vH*(glow(vP.xz)*vec3(.05,.5,.36)+wave(vP.xz)*uWaveColor); gl_FragColor=vec4(fog(c,vP),1.); }`, { side: THREE.DoubleSide })));
  }

  buildFlowers() {
    // Tige + 6 pétales ; aPart vaut 0 sur la tige et 1 sur les pétales.
    const pos = [], part = [], tri = (...v) => { pos.push(...v.slice(0, 9)); for (let i = 0; i < 3; i++) part.push(v[9]); };
    tri(-.018, 0, 0, .018, 0, 0, 0, 1, 0, 0); tri(0, 0, -.018, 0, 0, .018, 0, 1, 0, 0);
    for (let i = 0; i < 6; i++) {
      const at = (r, off, y) => { const a = i / 6 * Math.PI * 2 + off; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
      const o = [0, 0, 0], l = at(.6, -.38, .3), r = at(.6, .38, .3), t = at(1, 0, .42);
      tri(...o, ...r, ...l, 1); tri(...l, ...r, ...t, 1);
    }
    const base = new THREE.BufferGeometry();
    base.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    base.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
    const { geometry, spots } = this.instanced(base, FLOWERS, 34);
    this.flowerSpots = spots; this.growth = new Float32Array(FLOWERS);
    this.growthAttribute = new THREE.InstancedBufferAttribute(this.growth, 1).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aGrow', this.growthAttribute);
    this.add(new THREE.Mesh(geometry, this.material(
      `attribute vec4 aSpot; attribute float aPart,aGrow; varying vec3 vC,vP; void main(){ float r=aSpot.w, g=.12+.88*aGrow;
        float tall=(.35+.65*fract(r*7.))*g; float open=smoothstep(.25,1.,aGrow); vec3 p=position;
        if(aPart>.5){ float s=(.13+.13*fract(r*13.))*(.35+.65*g); float a=r*30.; p.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*p.xz; p.xz*=mix(.22,1.,open); p.y=p.y*mix(2.4,.8,open); p=p*s+vec3(0.,tall*.98,0.); }
        else p.y*=tall;
        p.x+=p.y*p.y*.16*sin(uTime*1.1+aSpot.x+aSpot.z*.5); vP=p+aSpot.xyz;
        float hue=fract(r*3.7); vec3 col=hue<.4?vec3(.12,.95,.85):hue<.72?vec3(.75,.3,1.):hue<.9?vec3(1.,.32,.6):vec3(1.,.75,.3);
        float centre=1.-smoothstep(0.,.5,length(position.xz));
        vec3 petal=mix(col*.16,col*(.65+.25*sin(uTime*1.5+r*50.))+centre*.7,open)*mix(1.,.85,uSky)+col*wave(aSpot.xz);
        vC=mix(tri(vec3(.02,.12,.12),vec3(.2,.14,.16),vec3(.12,.3,.1)),petal,aPart); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      `varying vec3 vC,vP; void main(){ gl_FragColor=vec4(fog(vC,vP),1.); }`, { side: THREE.DoubleSide })));
  }

  buildFlies() {
    this.flyPos = new Float32Array(FLIES * 3); this.flyVel = new Float32Array(FLIES * 3); this.flyHome = new Float32Array(FLIES * 3);
    const seed = new Float32Array(FLIES);
    for (let i = 0; i < FLIES; i++) {
      const depth = 2 + random() * 26, x = (random() - .5) * (8 + depth * 1.5), z = 5 - depth;
      this.flyHome.set([x, Math.max(height(x, z), WATER) + .3 + random() ** 1.8 * 5, z], i * 3); seed[i] = random();
    }
    this.flyPos.set(this.flyHome);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', this.flyAttribute = new THREE.BufferAttribute(this.flyPos, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.flySeed = seed;
    this.add(new THREE.Points(geometry, this.material(
      `attribute float aSeed; varying vec3 vC; void main(){ vec4 p=viewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p;
        gl_PointSize=min(uPixel*(28.+34.*aSeed)/-p.z,uPixel*18.); vC=mix(vec3(1.,.72,.25),vec3(.3,1.,.75),step(.6,aSeed))*(.45+.55*sin(uTime*(1.+aSeed)+aSeed*80.))*mix(1.,.7,uSky); vC=max(vC,vec3(0.)); }`,
      `varying vec3 vC; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=exp(-d*d*5.)*(1.-smoothstep(.8,1.,d)); gl_FragColor=vec4(vC*a,1.); }`,
      { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
  }

  buildFingers() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', this.tipPos = new THREE.BufferAttribute(new Float32Array(30), 3));
    geometry.setAttribute('aPower', this.tipPower = new THREE.BufferAttribute(new Float32Array(10), 1));
    this.add(new THREE.Points(geometry, this.material(
      `attribute float aPower; varying float vA; void main(){ vA=aPower; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); gl_PointSize=uPixel*26.; }`,
      `varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4((vec3(.35,1.,.85)*exp(-d*d*7.)+exp(-d*d*50.))*vA*(1.-smoothstep(.8,1.,d)),1.); }`,
      { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false })));
  }

  buildArc() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', this.arcPos = new THREE.BufferAttribute(new Float32Array(3 * 48 * 3), 3));
    const index = []; for (let l = 0; l < 3; l++) for (let i = 0; i < 47; i++) index.push(l * 48 + i, l * 48 + i + 1);
    geometry.setIndex(index);
    this.arc = this.add(new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: new THREE.Color(1.2, 2.2, 3), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false })));
    this.arc.visible = false;
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.camera.aspect = w / h; this.camera.fov = w < h ? 70 : 55; this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.ratio); this.composer.setSize(w, h);
    this.u.uPixel.value = this.ratio * h / 800;
  }

  // Si l'ordinateur peine, on baisse la finesse de l'image plutôt que la fluidité.
  adapt(dt) {
    this.slow = this.slow * .97 + dt * .03;
    if (this.slow > .027 && this.ratio > .6 && this.time - (this.lastAdapt ?? 0) > 2) { this.ratio = Math.max(.6, this.ratio * .8); this.lastAdapt = this.time; this.resize(); }
  }

  project(x, y, distance, out) {
    out.set(x * 2 - 1, 1 - y * 2, .5).unproject(this.camera).sub(this.camera.position).normalize();
    return out.multiplyScalar(distance).add(this.camera.position);
  }

  // Onde colorée au sol : elle fait fleurir la vallée et souffle les lucioles.
  explode(at, color = [.4, 1.3, 1.1], shake = .25) {
    this.u.uWave.value.set(at.x, 0, at.z, 0); this.u.uWaveColor.value.setRGB(...color);
    this.blast = at.clone(); this.shake = Math.max(this.shake, shake);
  }

  update(dt, hands) {
    this.adapt(dt); dt = Math.min(dt, .05); this.time += dt;
    this.u.uTime.value = this.time; this.u.uWave.value.w += dt;
    let look = 0;
    const tmp = new THREE.Vector3();
    hands.forEach((hand, i) => {
      const p = this.pointers[i];
      p.power += ((hand.seen ? 1 : 0) - p.power) * (1 - Math.exp(-dt * 5));
      if (hand.seen) {
        const dir = this.project(hand.x, hand.y, 1, tmp).clone().sub(this.camera.position);
        const reach = dir.y < -.02 ? Math.min((this.camera.position.y - .2) / -dir.y, 30) : 30;
        p.ground.copy(dir).multiplyScalar(reach).add(this.camera.position);
        p.ground.y = Math.max(height(p.ground.x, p.ground.z), WATER);
        this.project(hand.x, hand.y, Math.min(reach * .8, 11), p.air);
        look += (hand.x - .5) * p.power;
        // Pincer et glisser de gauche à droite fait tourner la nuit vers le jour.
        if (hand.gesture === 'pinch') { if (p.gesture === 'pinch') this.skyTarget = Math.min(1, Math.max(0, this.skyTarget + (hand.x - p.px) * 1.6)); p.px = hand.x; }
      }
      p.gesture = hand.seen ? hand.gesture : 'open';
      this.u.uHands.value[i].set(p.ground.x, p.ground.y, p.ground.z, p.power);
      hand.tips.forEach((tip, t) => {
        this.project(tip.x, tip.y, 3, tmp);
        this.tipPos.setXYZ(i * 5 + t, tmp.x, tmp.y, tmp.z); this.tipPower.setX(i * 5 + t, p.power * (p.gesture === 'fist' ? .4 : 1));
      });
    });
    this.tipPos.needsUpdate = this.tipPower.needsUpdate = true;
    this.sky += (this.skyTarget - this.sky) * (1 - Math.exp(-dt * 4)); this.u.uSky.value = this.sky;
    this.bloom.strength = .6 - this.sky * .48; this.bloom.threshold = .5 + this.sky * .4;

    const c = this.camera; this.turn = (this.turn ?? 0) + (look - (this.turn ?? 0)) * (1 - Math.exp(-dt * 1.2));
    c.position.set(Math.sin(this.time * .1) * .4 + this.turn * 1.5, 3.4 + Math.sin(this.time * .17) * .12, 9);
    c.lookAt(this.turn * 5, 2.5, -12);

    this.shake *= Math.exp(-dt * 4);
    c.position.x += Math.sin(this.time * 71) * this.shake * .3; c.position.y += Math.sin(this.time * 83) * this.shake * .3;
    c.updateMatrixWorld();
    this.updateFlowers(dt); this.updateFlies(dt); this.updateArc(hands); this.beforeRender(dt);
    this.composer.render();
  }

  updateFlowers(dt) {
    const g = this.growth, s = this.flowerSpots, w = this.u.uWave.value;
    for (let i = 0; i < FLOWERS; i++) {
      const x = s[i * 4], z = s[i * 4 + 2]; let grow = -.018;
      for (const p of this.pointers) { const d = (x - p.ground.x) ** 2 + (z - p.ground.z) ** 2; if (p.power > .1 && d < 14) grow += p.power * (1 - d / 14) * 1.5; }
      if (w.w < 2.5 && Math.abs(Math.hypot(x - w.x, z - w.z) - w.w * 17) < 2) grow += 5 * Math.exp(-w.w);
      g[i] = Math.min(1, Math.max(0, g[i] + grow * dt));
    }
    this.growthAttribute.needsUpdate = true;
  }

  updateFlies(dt) {
    const P = this.flyPos, V = this.flyVel, H = this.flyHome, t = this.time, blast = this.blast, drag = Math.exp(-dt * 1.8);
    for (let i = 0; i < FLIES; i++) {
      const k = i * 3, s = this.flySeed[i] * 60; let home = 1.1;
      let ax = 0, ay = 0, az = 0;
      for (const p of this.pointers) {
        if (p.power < .1) continue;
        const dx = p.air.x - P[k], dy = p.air.y - P[k + 1], dz = p.air.z - P[k + 2], d = Math.hypot(dx, dy, dz) + .3;
        if (p.gesture === 'fist') { // trou noir : attraction + rotation
          const f = Math.min(34, 170 / d) * p.power / d; home = .1;
          ax += dx * f - dy * f * .25; ay += dy * f + dx * f * .25; az += dz * f;
        } else if (d < 3.2) { const f = (3.2 - d) * 9 * p.power / d; ax -= dx * f; ay -= dy * f; az -= dz * f; }
      }
      for (const q of this.attractors) {
        const dx = q.x - P[k], dy = q.y - P[k + 1], dz = q.z - P[k + 2], d = Math.hypot(dx, dy, dz) + .4;
        if (d < 11) { const f = 30 / d; ax += dx * f - dz * f * .5; ay += dy * f; az += dz * f + dx * f * .5; }
      }
      ax += (H[k] + Math.sin(t * .5 + s) * .8 - P[k]) * home; ay += (H[k + 1] + Math.sin(t * .7 + s * 1.3) * .5 - P[k + 1]) * home; az += (H[k + 2] + Math.cos(t * .4 + s) * .8 - P[k + 2]) * home;
      if (blast) {
        const dx = P[k] - blast.x, dy = P[k + 1] - blast.y, dz = P[k + 2] - blast.z, d = Math.hypot(dx, dy, dz) + .2;
        if (d < 9) { const f = (9 - d) * 3.2 / d; V[k] += dx * f; V[k + 1] += dy * f + 2; V[k + 2] += dz * f; }
      }
      V[k] = (V[k] + ax * dt) * drag; V[k + 1] = (V[k + 1] + ay * dt) * drag; V[k + 2] = (V[k + 2] + az * dt) * drag;
      P[k] += V[k] * dt; P[k + 1] += V[k + 1] * dt; P[k + 2] += V[k + 2] * dt;
    }
    this.blast = null; this.flyAttribute.needsUpdate = true;
  }

  updateArc(hands) {
    const [a, b] = this.pointers;
    const gap = Math.hypot(hands[0].x - hands[1].x, hands[0].y - hands[1].y), power = Math.min(a.power, b.power) * (1 - smooth(.25, .6, gap));
    this.arc.visible = power > .02; if (!this.arc.visible) return;
    this.arc.material.opacity = power;
    const p = new THREE.Vector3();
    for (let l = 0; l < 3; l++) for (let i = 0; i < 48; i++) {
      const k = i / 47, amp = Math.sin(k * Math.PI) * .07, q = this.time * 14 + l * 9;
      this.project(hands[0].x + (hands[1].x - hands[0].x) * k + Math.sin(k * 37 + q * 1.3) * amp * .3,
        hands[0].y + (hands[1].y - hands[0].y) * k + (Math.sin(k * 19 + q) + Math.sin(k * 53 - q * 1.7) * .5) * amp, 3, p);
      this.arcPos.setXYZ(l * 48 + i, p.x, p.y, p.z);
    }
    this.arcPos.needsUpdate = true;
  }
}
