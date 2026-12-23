// La prairie, peinte par le code : aucune image ni modèle à charger.
import * as THREE from 'three';
import { height, streamZ, pathAt, yardAt, smooth, seeded, TREES, SITES, WATER, START } from './land.js';

const MAP = { x: -80, z: -90, size: 160, n: 320 }, CELLS = 160, TABLE = 64, ROWS = 64, CROWN = 1920;
const random = seeded(77), c = hex => new THREE.Color(hex), lerp = THREE.MathUtils.lerp;
export { CELLS, MAP };

// Les trois heures du jour. Le soleil est chaud, l'ombre est bleue, et le lointain pâlit.
const HOURS = [
  { sun: ['#fff0d0', 1.3], shade: ['#8096ff', .7], haze: '#a5c8f2', top: '#2f6fd6', low: '#b8d8f4', cloud: '#fff4ea', dim: '#93a6d6', glow: .25 },
  { sun: ['#ff9a62', 1.2], shade: ['#7a68d8', .62], haze: '#a07cb8', top: '#3d3a86', low: '#e08a86', cloud: '#ffa78c', dim: '#6a4f96', glow: 1 },
  { sun: ['#8fa8ff', .5], shade: ['#3a4ba0', .5], haze: '#24386e', top: '#0a1236', low: '#2c4784', cloud: '#51689f', dim: '#18244e', glow: 1.6 },
];

const COMMON = /* glsl */ `
uniform float uNow, uGlow, uInk, uPixel; uniform vec3 uSun, uSunCol, uSkyCol, uHaze, uSkyTop, uSkyLow, uCloud, uCloudDim, uLampCol[3]; uniform vec4 uMood, uMap, uShock, uTwist, uHole, uLamp[3]; uniform sampler2D tNoise, tLand, tState, tTable;
float nz(vec2 p){ return texture2D(tNoise,p/256.).r; }
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
vec3 lamps(vec3 p){ vec3 s=vec3(0.); for(int i=0;i<3;i++){ vec3 d=p-uLamp[i].xyz; s+=uLampCol[i]*uLamp[i].w/(1.+dot(d,d)*.16); } return s; }
vec3 lit(vec3 a,float sun,float sky){ return a*(uSunCol*sun+uSkyCol*(.42+.58*sky)); }
vec3 air(vec3 col,vec3 w){ vec3 v=w-cameraPosition; float d=length(v), f=(1.-exp(-max(d-9.,0.)*.0078))*.96; return mix(col,mix(uHaze,uSunCol*.75,pow(max(dot(v/d,uSun),0.),4.)*.35),f); }
// Ambiance des grands sorts, puis conversion douce vers ce qu'un écran peut montrer.
vec3 finish(vec3 col){ col=max(col,0.); float l=dot(col,vec3(.25,.65,.1)); col=mix(col,(col*.4+l*.6)*uMood.rgb,uMood.a);
  col=mix(col,mix(vec3(.02,.01,.09),vec3(1.,.72,.3),smoothstep(.16,.34,l)),uInk); vec3 o=max(col-.68,0.); return min(col,.68)+.32*(1.-exp(-o/.32)); }
vec2 mapUv(vec2 p){ return (p-uMap.xy)*uMap.z; }
void meadow(vec2 p,out vec3 root,out vec3 tip){ float a=nz(p*.11+3.)*.6+nz(p*.31+31.)*.4,b=nz(p*.17+90.),d=nz(p*.05+140.);
  tip=mix(vec3(.1,.42,.055),vec3(.27,.56,.05),smoothstep(.3,.7,a)); tip=mix(tip,vec3(.55,.6,.12),smoothstep(.6,.85,d)*.45); tip=mix(tip,vec3(.03,.27,.075),smoothstep(.55,.85,b)*.55); root=tip*vec3(.22,.42,.5); }
vec4 row(float i,float k){ return texelFetch(tTable,ivec2(int(mod(i,64.))*2+int(k),int(i/64.)),0); }
vec3 turn(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
`;
const NONE = 'gl_Position=vec4(2.,2.,2.,1.);';

export class World {
  constructor(canvas) {
    const R = this.renderer = new THREE.WebGLRenderer({ canvas, context: canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance' }) }); R.shadowMap.enabled = true; R.shadowMap.autoUpdate = false; R.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(58, 1, .1, 700); this.time = 0; this.real = 0; this.pace = 1; this.shake = 0; this.yaw = 0; this.pitch = .05; this.at = new THREE.Vector3(START.x, 0, START.z); this.speed = new THREE.Vector3();
    const v4 = (...a) => ({ value: new THREE.Vector4(...a) }), col = () => ({ value: new THREE.Color() });
    this.table = new Table();
    this.u = { uNow: { value: 0 }, uGlow: { value: .2 }, uInk: { value: 0 }, uPixel: { value: 1 }, uSun: { value: new THREE.Vector3(-.62, .62, .36).normalize() }, uSunCol: col(), uSkyCol: col(), uHaze: col(), uSkyTop: col(), uSkyLow: col(), uCloud: col(), uCloudDim: col(),
      uLamp: { value: [0, 1, 2].map(() => new THREE.Vector4(0, -99, 0, 0)) }, uLampCol: { value: [0, 1, 2].map(() => new THREE.Vector3()) }, uMood: v4(1, 1, 1, 0), uMap: v4(MAP.x, MAP.z, 1 / MAP.size, 0), uShock: v4(0, 0, 99, 0), uTwist: v4(0, 0, 1, 0), uHole: v4(0, 0, 0, 0),
      tNoise: { value: noiseTexture() }, tLand: { value: landTexture() }, tState: { value: null }, tTable: { value: this.table.texture } };
    this.state = new Uint8Array(CELLS * CELLS * 4); const st = this.u.tState.value = new THREE.DataTexture(this.state, CELLS, CELLS); st.magFilter = st.minFilter = THREE.LinearFilter; st.needsUpdate = true;
    this.hour = 0; this.light = null; this.setHour(0, true); this.mood = { color: new THREE.Color(1, 1, 1), k: 0, target: 0 };
    const sun = this.sun = new THREE.DirectionalLight(0xffffff, Math.PI); sun.castShadow = true; const s = sun.shadow.camera; s.left = -42; s.right = 42; s.top = 34; s.bottom = -34; s.near = 20; s.far = 170; sun.shadow.bias = -.0006; sun.shadow.normalBias = .05; sun.position.set(2, 0, -15).addScaledVector(this.u.uSun.value, 90); sun.target.position.set(2, 0, -15); this.scene.add(sun, sun.target);
    this.buildSky(); this.buildLand(); this.buildWater(); this.buildGrass(); this.buildFlowers(); this.buildTrees();
    const gl = R.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info'); this.gpu = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
    this.auto = true; this.setQuality(/intel|uhd|iris|mali|adreno|swiftshader|llvmpipe/i.test(this.gpu) ? 1 : 2); addEventListener('resize', () => this.resize()); this.moveCamera(0);
  }

  add(mesh) { mesh.frustumCulled = false; this.scene.add(mesh); return mesh; }
  material(vertexShader, fragmentShader, options = {}) { const { uniforms, ...rest } = options; return new THREE.ShaderMaterial({ uniforms: { ...this.u, ...uniforms }, vertexShader: COMMON + vertexShader, fragmentShader: COMMON + fragmentShader.trimEnd().replace(/\}$/, '\n#include <colorspace_fragment>\n}'), ...rest }); }

  // Peinture qui reçoit les ombres. `shadow` (0 à 1) dit si le soleil arrive ; le reste est à nous.
  painted(key, { pars, vertex, varyings, fragment, uniforms, ...options }) {
    const m = new THREE.MeshLambertMaterial(options);
    m.onBeforeCompile = s => { Object.assign(s.uniforms, this.u, uniforms);
      s.vertexShader = COMMON + pars + varyings + '\n' + s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);').replace('#include <begin_vertex>', vertex);
      s.fragmentShader = COMMON + varyings + '\n' + s.fragmentShader.replace('#include <normal_fragment_maps>', 'normal=directionalLights[0].direction;').replace('#include <opaque_fragment>', `float shadow=clamp(outgoingLight.g,0.,1.); vec4 paint; ${fragment} gl_FragColor=vec4(finish(paint.rgb),paint.a);`); };
    m.customProgramCacheKey = () => key; return m;
  }
  depth(pars, vertex, fragment = '') {
    const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    m.onBeforeCompile = s => { Object.assign(s.uniforms, this.u); s.vertexShader = COMMON + pars + '\n' + s.vertexShader.replace('#include <begin_vertex>', vertex); if (fragment) s.fragmentShader = COMMON + pars.replace(/attribute[^;]+;/g, '') + '\n' + s.fragmentShader.replace('void main() {', `void main() { ${fragment}`); };
    m.customProgramCacheKey = () => 'depth' + pars; return m;
  }

  buildSky() {
    const sky = this.add(new THREE.Mesh(new THREE.SphereGeometry(500, 24, 16), this.material('varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.); gl_Position.z=gl_Position.w*.99999; }',
      `varying vec3 vD; void main(){ vec3 d=normalize(vD); float h=max(d.y,0.); vec3 col=mix(uSkyLow,uSkyTop,pow(smoothstep(-.02,.75,h),.62)); float s=max(dot(d,uSun),0.); col+=uSunCol*(pow(s,600.)*3.+pow(s,9.)*.16);
        vec2 p=d.xz/(d.y+.42)*3.2+uNow*vec2(.03,.01)+vec2(3.,11.); float w=nz(p*4.+70.)*.35; float a=nz(p+w)*.58+nz(p*2.1+9.+w)*.26+nz(p*5.3+40.)*.11+nz(p*13.+3.)*.05; vec2 o=p-uSun.xz*.7; float b=nz(o+w)*.58+nz(o*2.1+9.+w)*.26+.08;
        float cloud=smoothstep(.535,.68,a)*smoothstep(.04,.2,h); vec3 body=mix(uCloudDim,uCloud,smoothstep(-.1,.13,a-b+.05)); col=mix(col,body,cloud*.93);
        if(uGlow>1.3){ vec2 q=floor(d.xz/(d.y+.3)*150.); col+=step(.9965,hash(q))*(1.-cloud)*smoothstep(.05,.3,h); } gl_FragColor=vec4(finish(col),1.); }`, { side: THREE.BackSide, depthWrite: false }))); sky.renderOrder = 6;
    // Montagnes : deux chaînes qui pâlissent, et un grand sommet enneigé.
    const pos = [], tall = [], index = [];
    [[430, 95, 1], [330, 48, .55]].forEach(([r, h, far], k) => { const n = 220, first = pos.length / 3; for (let i = 0; i <= n; i++) { const a = i / n * 6.2832, peak = k ? 0 : 120 * Math.max(0, 1 - Math.abs(a - 5.08) / .27) ** 1.2; const y = h * (.28 + .3 * Math.abs(Math.sin(a * 5 + k)) + .2 * Math.abs(Math.sin(a * 11.3 + 2)) + .08 * Math.sin(a * 37)) + peak; pos.push(Math.cos(a) * r, -20, Math.sin(a) * r, Math.cos(a) * r, y, Math.sin(a) * r); tall.push(far, 0, far, y); if (i < n) { const q = first + i * 2; index.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); } } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aTall', new THREE.Float32BufferAttribute(tall, 2)); g.setIndex(index);
    this.add(new THREE.Mesh(g, this.material('attribute vec2 aTall; varying vec2 vT; varying vec3 vP; void main(){ vT=aTall; vP=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
      `varying vec2 vT; varying vec3 vP; void main(){ float a=atan(vP.z,vP.x)*60., n=nz(vec2(a,vP.y*.35))*.6+nz(vec2(a*2.7,vP.y*.8))*.4; vec3 rock=mix(uSkyCol*.45,uHaze,.45+.22*vT.x); rock*=.93+.14*smoothstep(.45,.6,n); float snow=smoothstep(84.,96.,vP.y+n*34.)*step(.8,vT.x); rock=mix(rock,mix(uHaze,uCloud,.75),snow*(.6+.4*smoothstep(.4,.55,n)));
        gl_FragColor=vec4(finish(mix(rock,mix(uHaze,uSkyLow,.5),smoothstep(30.,-6.,vP.y)*.85)),1.); }`, { side: THREE.DoubleSide }))).renderOrder = 5;
  }

  buildLand() {
    const n = 170, pos = new Float32Array((n + 1) ** 2 * 3), index = [], bend = t => (Math.abs(t) * .32 + Math.abs(t) ** 4 * .68) * Math.sign(t) * 300;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = bend(i / n * 2 - 1), z = bend(j / n * 2 - 1) - 8; pos.set([x, height(x, z), z], (j * (n + 1) + i) * 3); }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * (n + 1) + i; index.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(index);
    const mesh = this.add(new THREE.Mesh(g, this.painted('land', { pars: '', varyings: 'varying vec3 vW;', vertex: 'vec3 transformed=position; vW=position;',
      fragment: `vec2 p=vW.xz,uv=mapUv(p); vec4 L=texture2D(tLand,uv); vec2 in2=step(abs(uv-.5),vec2(.495)); float inside=in2.x*in2.y; if(inside<.5) L=vec4(vW.y,1.,0.,1.); float n=nz(p*2.3)*.6+nz(p*6.)*.4; vec3 root,tip; meadow(p,root,tip);
        float far=smoothstep(8.,40.,distance(p,cameraPosition.xz)); vec3 g=mix(mix(root,tip,.45),tip*.86,far)*(.88+.24*n); vec3 earth=mix(vec3(.5,.29,.13),vec3(.68,.44,.22),n); earth=mix(earth,vec3(.62,.52,.33)*(.8+.4*n),smoothstep(-.1,-.45,vW.y));
        vec3 col=mix(earth,g,smoothstep(.3,.62,L.g+(n-.5)*.35)); vec4 S=inside>.5?texture2D(tState,uv+(n-.5)*.004):vec4(0.); col=mix(col,vec3(.045,.035,.04)*(.6+n),smoothstep(.15,.7,S.r+(n-.5)*.3)); col=lit(col,shadow*(.55+.45*L.a),.8*L.a+.2)+col*lamps(vW)+vec3(1.9,.5,.05)*S.g*smoothstep(.4,.7,n); paint=vec4(air(col,vW),1.);` })));
    mesh.receiveShadow = true; mesh.renderOrder = 2;
  }

  buildWater() {
    const pos = [], uv = [], index = []; for (let i = 0; i <= 120; i++) { const x = (i / 120 - .5) * 170, z = streamZ(x); pos.push(x, WATER, z - 3, x, WATER, z + 3); uv.push(x, -1, x, 1); if (i < 120) { const k = i * 2; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index);
    this.add(new THREE.Mesh(g, this.painted('water', { pars: 'attribute vec2 aUv;', varyings: 'varying vec3 vW; varying vec2 vS;', vertex: 'vec3 transformed=position; vW=position; vS=aUv;',
      fragment: `float t=uNow*1.1; vec2 q=vec2(vS.x-t,vS.y*3.); float n=nz(q*vec2(1.6,2.2))*.6+nz(q*vec2(4.,5.)+t)*.4; vec3 v=normalize(cameraPosition-vW); float fr=.25+.75*pow(1.-max(v.y,0.),3.); vec3 col=mix(vec3(.05,.24,.3),mix(uSkyLow,uSkyTop,.35),fr)*(.6+.4*shadow)*(.86+.24*n); float bank=smoothstep(.36,.6,abs(vS.y)+(n-.5)*.22); col=mix(col,vec3(.75,.86,.9)*(.55+.45*shadow)*(uSunCol*.5+uSkyCol*.5),max(bank*.35,smoothstep(.63,.69,n)*.65)); col+=lamps(vW)*.25; paint=vec4(air(col,vW),1.);` }))).receiveShadow = true;
  }

  // Les brins sont rangés dans un carré qui suit le regard : l'herbe est dense devant, inexistante derrière.
  buildGrass() {
    const place = `vec2 cell=aSeed.xy*uTile.x, p=cell+floor((uTile.yz-cell)/uTile.x+.5)*uTile.x; vec2 uv=mapUv(p); vec4 L=texture2D(tLand,uv),S=texture2D(tState,uv); float dist=distance(p,cameraPosition.xz); vec2 off=abs(p-uTile.yz)/uTile.x;
      float keep=(1.-smoothstep(.36,.49,max(off.x,off.y)+(aSeed.z-.5)*.1))*smoothstep(uFade.x-1.5,uFade.x+1.5,dist+(aSeed.w-.5)*3.); vec2 in2=step(abs(uv-.5),vec2(.49)); keep*=in2.x*in2.y;
      float gust=nz(p*.45-uNow*vec2(2.2,1.2)); gust*=gust; float a=aSeed.z*18.85; vec2 own=vec2(cos(a),sin(a)), lean=own*(.14+.3*aSeed.w)+vec2(.8,.45)*(.1+.75*gust)+own.yx*sin(uNow*(2.+aSeed.w*2.)+aSeed.z*40.)*.05;
      vec2 sv=p-uShock.xy; float sl=length(sv); lean+=sv/max(sl,.1)*uShock.w*exp(-pow((sl-uShock.z)/2.2,2.)); if(uTwist.w>0.){ vec2 tv=p-uTwist.xy; float tl=length(tv); lean+=(vec2(-tv.y,tv.x)-tv*.4)/max(tl,.1)*uTwist.w*(1.-smoothstep(1.,uTwist.z,tl)); } if(uHole.w>0.){ vec2 hv=uHole.xy-p; float hl=length(hv); lean+=hv/max(hl,.1)*uHole.w*(1.-smoothstep(4.,uHole.z,hl)); }
      float ll=length(lean); if(ll>1.4){ lean*=1.4/ll; ll=1.4; }`; this.place = place;
    const layer = (count, tile, from, half, tall, segs, grow) => {
      const pos = [], index = []; for (let j = 0; j < segs; j++) pos.push(-1, j / segs, 0, 1, j / segs, 0); pos.push(0, 1, 0); for (let j = 0; j < segs - 1; j++) { const k = j * 2; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } const k = segs * 2 - 2; index.push(k, k + 1, k + 2);
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(count * 4).map(random), 4)); g.instanceCount = count;
      const uniforms = { uTile: { value: new THREE.Vector3(tile, 0, 0) }, uFade: { value: new THREE.Vector4(from, half, tall, grow) } };
      const mesh = this.add(new THREE.Mesh(g, this.painted('grass', { uniforms, side: THREE.DoubleSide, pars: 'attribute vec4 aSeed; uniform vec3 uTile; uniform vec4 uFade;', varyings: 'varying vec3 vTip,vRoot,vW; varying vec4 vG;',
        vertex: `${place} float grass=smoothstep(.42,.7,L.g); float tall=uFade.z*(.5+.75*aSeed.w*aSeed.w+.25*aSeed.z)*(.7+.6*nz(p*.2+9.))*grass*keep*(1.-.8*S.r), t=position.y; vec2 eye=normalize(cameraPosition.xz-p), sq=vec2(-eye.y,eye.x), ac=normalize(mix(own*sign(dot(own,sq)+.001),sq,.6));
          vec3 transformed=vec3(p.x,L.r-.04,p.y); transformed.xz+=lean*t*t*tall+ac*position.x*uFade.y*(.7+.6*aSeed.z)*(1.+dist*uFade.w)*pow(1.-t,.7)*step(.01,tall); transformed.y+=tall*t*(1.-.3*ll*ll*t);
          meadow(p,vRoot,vTip); vTip*=.8+.42*aSeed.w; vTip=mix(vTip,vec3(.62,.66,.16),step(.94,aSeed.z)*.7); float ch=max(S.r,min(1.,S.g*1.7)); vTip=mix(vTip,vec3(.05,.04,.04),ch); vRoot=mix(vRoot,vec3(.03),ch); vW=transformed; vG=vec4(t,gust,S.g*step(.45,fract(aSeed.z*7.)),L.a); if(tall<.01) transformed=vec3(0.,-999.,0.);`,
        fragment: `float t=vG.x, sh=shadow*(.55+.45*vG.w); vec3 al=mix(vRoot,vTip,smoothstep(0.,.85,t)); vec3 col=lit(al,sh*(.5+.55*t),.3+.7*t); col+=al*uSunCol*vec3(.85,1.,.3)*pow(max(dot(normalize(vW-cameraPosition),uSun),0.),2.)*sh*t*.4+uSunCol*.07*sh*vG.y*t*t*3.; col+=al*lamps(vW)*(.3+.7*t)+vec3(2.4,.6,.06)*vG.z*t*t; paint=vec4(air(col,vW),1.);` }))); mesh.receiveShadow = true; mesh.count = count; mesh.tile = uniforms.uTile; mesh.renderOrder = 1; return mesh;
    };
    this.grass = [layer(26000, 24, -9, .021, .5, 3, .035), layer(26000, 70, 9, .05, .52, 2, .03)];
  }

  buildFlowers() {
    const count = 5200, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(count * 4).map(random), 4)); g.instanceCount = count;
    const uTile = { value: new THREE.Vector3(46, 0, 0) }, mesh = this.add(new THREE.Mesh(g, this.painted('flowers', { uniforms: { uTile, uFade: { value: new THREE.Vector4(-9, 0, 0, 0) } }, side: THREE.DoubleSide, pars: 'attribute vec4 aSeed; uniform vec3 uTile; uniform vec4 uFade;', varyings: 'varying vec3 vCol,vW; varying vec4 vF;',
      vertex: `${this.place} float zone=nz(p*.16+70.), pick=fract(aSeed.z*7.13+aSeed.w*3.7), kind=zone<.42?(pick<.75?0.:2.):zone<.52?(pick<.75?1.:2.):zone<.62?(pick<.6?2.:3.):(pick<.6?3.:1.); float there=step(aSeed.w,L.b)*step(.6,L.g)*step(S.r+S.g,.2)*keep, size=(kind<.5?.085:kind<1.5?.08:kind<2.5?.06:.05)*(.8+.4*aSeed.z)*(1.+dist*.022)*there;
        vec3 top=vec3(p.x,L.r+(.36+.2*aSeed.z)*there,p.y); top.xz+=lean*.2; vec3 rt=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),up=normalize(vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1])+vec3(0.,.25,0.)); vec3 transformed=top+(rt*position.x+up*position.y)*size; if(there<.5) transformed=vec3(0.,-999.,0.);
        vCol=kind<.5?vec3(.86,.07,.05):kind<1.5?vec3(.07,.17,.86):kind<2.5?vec3(.95,.92,.8):vec3(.9,.36,.66); vCol*=.85+.3*aSeed.z; vW=transformed; vF=vec4(position.xy,kind,aSeed.z*6.);`,
      fragment: `float r=length(vF.xy),n=vF.z<.5?4.:vF.z<1.5?8.:vF.z<2.5?13.:5.; float k=abs(fract(atan(vF.y,vF.x)/6.2832*n+vF.w)-.5)*2.; if(r>.66+.34*sqrt(max(0.,1.-k*k))*(vF.z>1.5&&vF.z<2.5?1.2-k*.5:1.)) discard; vec3 al=vCol*(.8+.3*r-.12*k); if(r<.27) al=vF.z<.5?vec3(.03,.02,.03):vF.z<1.5?vec3(.05,.04,.3):vec3(.95,.6,.05); paint=vec4(air(lit(al,shadow,1.)+al*lamps(vW),vW),1.);` })));
    mesh.receiveShadow = true; mesh.count = count; mesh.tile = uTile; mesh.renderOrder = 1; this.flowers = mesh;
  }

  // Les cimes : des milliers de touches de pinceau tournées vers l'œil, éclairées comme une boule.
  buildTrees() {
    const D = [], leafs = (tree, sort, s, h, ox, oy, oz, many, big) => {
      const greens = [['#4c9a24', '#74bd2c', '#2f7a30'], ['#c9b23a', '#a8b436', '#d99a34'], ['#24563f', '#2f6b46', '#1c4a3c']][sort], at = (x, y, z, n, size, inner, kind) => { const k = c(greens[Math.floor(random() * 3)]).multiplyScalar(.85 + random() * .3); D.push(ox + x, oy + y, oz + z, tree, ...n, inner, k.r, k.g, k.b, size, random() * 6.28, random(), kind, 0); };
      if (sort === 2) { const tiers = 11; for (let i = 0; i < many; i++) { const t = Math.sqrt(random()), a = random() * 6.283, tier = (Math.floor(t * tiers) + .4 + random() * .5) / tiers, r = (.25 + tier * 2.7) * s * (.55 + random() * .45), y = h * (.56 - tier * .86) - r * .22; at(Math.cos(a) * r, y, Math.sin(a) * r, [Math.cos(a) * .8, .55, Math.sin(a) * .8], (.55 + random() * .3) * s * big, .45 + .55 * r / ((.25 + tier * 2.7) * s), 1); } return; }
      const boughs = [[0, .62, 0, 1.5]]; for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283 + random(), r = 1.35 + random() * .5; boughs.push([Math.cos(a) * r, .36 + (i % 2) * .16 + random() * .08, Math.sin(a) * r, 1.05 + random() * .35]); }
      for (let i = 0; i < many; i++) { const [bx, by, bz, br] = boughs[i % boughs.length], a = random() * 6.283, u = random() * 1.75 - .75, r = Math.sqrt(1 - u * u), inner = i % 5 === 0, k = br * s * (inner ? .55 : .86 + random() * .24), n = [Math.cos(a) * r, u, Math.sin(a) * r], y = by * h + n[1] * k * .82, m = new THREE.Vector3(n[0] + bx * .5, n[1] + .15, n[2] + bz * .5).normalize(); at(bx * s + n[0] * k, y, bz * s + n[2] * k, m.toArray(), (inner ? .75 : .36 + random() * .2) * s * big, inner ? .22 : .55 + .45 * smooth(-.6, .5, u), 0); }
    };
    TREES.forEach(([, , s, sort], i) => leafs(CROWN + i, sort, s, (sort === 2 ? 9 : 5.2) * s, 0, 0, 0, 1500, 1));
    // La forêt au loin ne bouge pas : une seule ligne de la table pour tout le monde.
    this.table.set(CROWN + 100, new THREE.Vector3(), new THREE.Quaternion(), 0); const bark = [];
    for (let i = 0; i < 120; i++) { const a = random() * 6.283, r = 41 + random() * 48, x = Math.cos(a) * r, z = Math.sin(a) * r - 10; if (Math.abs(a - 5.1) < .17 || Math.abs(z - streamZ(x)) < 4 || Object.values(SITES).some(o => Math.hypot(x - o.x, z - o.z) < 13)) continue; const sort = random() < .45 ? 2 : random() < .3 ? 1 : 0, s = 1.1 + random() * .7, h = (sort === 2 ? 9 : 5.2) * s, y = height(x, z); leafs(CROWN + 100, sort, s, h, x, y + h / 2, z, 130, 2.3); bark.push([x, y, z, s, h]); }
    const quad = new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3), buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(D), 16), near = TREES.length * 1500;
    const pars = 'attribute vec4 aA,aB,aC,aD;', tint = 'varying vec2 vC; varying vec4 vN; varying vec4 vCol;', body = `vec4 T=row(aA.w,0.),Q=row(aA.w,1.); float gone=smoothstep(.3,.9,T.w*1.6-aD.y*.6); vec3 cen=turn(Q,aA.xyz)+T.xyz; float g=nz(cen.xz*.35-uNow*vec2(2.2,1.2)); cen.xz+=vec2(.8,.45)*(g*g*.45+.04*sin(uNow*1.7+aD.y*30.)); if(uTwist.w>0.){ vec2 tv=cen.xz-uTwist.xy; float tl=length(tv); cen.xz+=(vec2(-tv.y,tv.x)-tv*.5)/max(tl,.1)*uTwist.w*.8*(1.-smoothstep(3.,uTwist.z*1.4,tl)); } vec2 hv=uHole.xy-cen.xz; cen.xz+=hv/max(length(hv),.1)*uHole.w*1.1*(1.-smoothstep(4.,uHole.z,length(hv)));
      float ra=aD.x+.14*sin(uNow*1.7+aD.y*30.); vec2 o=position.xy*aC.w*(1.-gone); o=vec2(cos(ra)*o.x-sin(ra)*o.y,sin(ra)*o.x+cos(ra)*o.y);`;
    const geometry = (first, count) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', quad); g.setIndex([0, 1, 2, 0, 2, 3]); ['aA', 'aB', 'aC', 'aD'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4))); if (first) { const b = new THREE.InstancedInterleavedBuffer(new Float32Array(D).slice(first * 16, (first + count) * 16), 16); ['aA', 'aB', 'aC', 'aD'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(b, 4, i * 4))); } g.instanceCount = count; return g; };
    const tLeaf = { value: leafTexture() }; this.u.tLeaf = tLeaf;
    const material = this.painted('leaf', { side: THREE.DoubleSide, alphaToCoverage: true, pars, varyings: `${tint} varying vec3 vW; uniform sampler2D tLeaf;`,
      vertex: `${body} vec3 rt=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); vec3 transformed=cen+rt*o.x+up*o.y; vC=vec2((position.x*.5+.5+aD.z)*.5,position.y*.5+.5); vN=vec4(turn(Q,aB.xyz),aB.w); vCol=vec4(mix(mix(aC.rgb,vec3(.2,.08,.02),smoothstep(0.,.2,T.w)),vec3(.02),smoothstep(.2,.5,T.w)),step(.02,T.w)*step(T.w,.98)*smoothstep(.55,.9,aD.y)); vW=cen;`,
      fragment: `vec4 tx=texture2D(tLeaf,vC); float al=clamp((tx.a-.5)/max(fwidth(tx.a),.05)+.5,0.,1.); if(al<.1) discard; float l=smoothstep(-.45,.7,dot(normalize(vN.xyz),uSun))*mix(.5,1.,shadow)*(.35+.65*vN.w); vec3 a=vCol.rgb*(.75+.5*tx.r); vec3 col=lit(a,l,(.3+.7*(vN.y*.5+.5))*vN.w); col+=a*uSunCol*vec3(1.,.92,.3)*pow(max(dot(normalize(vW-cameraPosition),uSun),0.),3.)*vN.w*vN.w; col+=a*lamps(vW)+vec3(2.4,.6,.06)*vCol.a; paint=vec4(air(col,vW),al);` });
    const near1 = this.add(new THREE.Mesh(geometry(0, near), material)), far = this.add(new THREE.Mesh(geometry(near, D.length / 16 - near), material)); near1.castShadow = near1.receiveShadow = true; this.leaves = near1;
    near1.customDepthMaterial = this.depth(`${pars} varying vec2 vC; uniform sampler2D tLeaf;`, `${body} vec3 rt=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); vec3 transformed=cen+rt*o.x+up*o.y; vC=vec2((position.x*.5+.5+aD.z)*.5,position.y*.5+.5);`, 'if(texture2D(tLeaf,vC).a<.5) discard;');
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(.16, .34, 1, 6), this.material('varying vec3 vW,vN; void main(){ vec4 w=instanceMatrix*vec4(position,1.); vW=w.xyz; vN=normal; gl_Position=projectionMatrix*viewMatrix*w; }', 'varying vec3 vW,vN; void main(){ vec3 col=lit(vec3(.26,.16,.13),max(dot(vN,uSun),0.)*.8,.5); gl_FragColor=vec4(finish(air(col,vW)),1.); }'), bark.length), m = new THREE.Matrix4(); bark.forEach(([x, y, z, s, h], i) => trunk.setMatrixAt(i, m.makeScale(s, h * .8, s).setPosition(x, y + h * .36, z))); this.add(trunk);
  }

  // Pierre, bois, tuiles : le maillage unique tenu par ruin.js.
  addSolids(geometry) {
    const pars = 'attribute vec3 aTint; attribute vec4 aInfo,aFace;', place = 'vec4 T=row(aInfo.x,0.),Q=row(aInfo.x,1.); vec3 transformed=T.w<-.5?vec3(0.,-999.,0.):turn(Q,position)+T.xyz;';
    const mesh = this.add(new THREE.Mesh(geometry, this.painted('solid', { side: THREE.DoubleSide, pars, varyings: 'varying vec3 vL,vW,vN,vTint; varying vec4 vI,vFace; varying float vBurn;', vertex: `${place} vL=position+aInfo.x*vec3(1.7,2.3,.9); vW=transformed; vN=turn(Q,normal); vTint=aTint; vI=aInfo; vFace=aFace; vBurn=max(T.w,0.);`,
      fragment: `vec3 N=normalize(vN); float k=floor(vI.y+.5), e=min(min(vFace.x,vFace.z-vFace.x),min(vFace.y,vFace.w-vFace.y)); vec2 q=abs(N.y)>.6?vL.xz:vec2(vL.x+vL.z,vL.y); float n=nz(q*3.+vI.x)*.6+nz(q*9.)*.4; vec3 a=vTint; bool cap=vI.z>.5;
        if(k<.5){ a*=.82+.34*smoothstep(.35,.65,n); a=mix(a,vec3(.16,.27,.07),smoothstep(.58,.75,nz(vW.xz*1.7+vW.y))*smoothstep(1.8,.1,vW.y)*.55); }
        else if(k<1.5) a*=.9+.18*n; else if(k<2.5){ float s=nz(vec2((abs(N.y)>.6?vL.x+vL.z:vL.x-vL.z)*14.,vL.y*2.)); a*=cap?.9+.3*nz(vL.xy*12.):.78+.44*s; if(cap) a=mix(a,vec3(.72,.47,.24),.75); }
        else if(k<3.5) a*=(.75+.5*n)*(.8+.35*smoothstep(0.,.3,vFace.y)); else if(k<4.5){ float s=nz(vec2(atan(vL.z,vL.x)*14.,vL.y*1.6)); a*=.6+.8*smoothstep(.35,.65,s); if(cap) a=mix(vec3(.75,.5,.27),vec3(.55,.33,.17),smoothstep(.4,.6,nz(vec2(length(position0.xz)*60.,3.)))); }
        else if(k<5.5){ a*=.8+.36*smoothstep(.4,.62,n); a=mix(a,vec3(.14,.28,.06),smoothstep(.45,.85,N.y+(n-.5))*.6); }
        if(k<4.4&&k!=1.){ a*=.42+.58*smoothstep(.0,.035,e); a*=1.+.28*smoothstep(.1,.04,e)*step(.035,e)*(N.y+.45); }
        if(cap&&k<1.5) a=vTint*(1.02+.12*n);
        a=mix(a,vec3(.03,.025,.03)*(.6+n),smoothstep(0.,.6,vBurn)); float l=smoothstep(-.05,.55,dot(N,uSun))*shadow; vec3 col=lit(a,l,.35+.65*(N.y*.5+.5))+a*vec3(.07,.08,.02)*(1.-N.y); col+=a*lamps(vW)*1.2;
        if(k>5.5&&k<6.5&&!cap){ float bar=smoothstep(.02,.05,abs(vFace.x-vFace.z*.5))*smoothstep(.02,.05,abs(vFace.y-vFace.w*.5))*smoothstep(.02,.06,e); col=mix(vec3(.12,.07,.04),mix(vec3(.4,.5,.6),vec3(1.5,.86,.32),clamp(uGlow,.3,1.)),bar)*(1.-vBurn); }
        col+=vec3(2.6,.65,.07)*smoothstep(.02,.1,vBurn)*smoothstep(1.,.75,vBurn)*smoothstep(.52,.7,nz(q*4.+uNow*2.)); if(vI.w>-50.) col+=vec3(2.6,1.35,.35)*exp(-(uNow-vI.w)*1.3)*(cap?1.:0.); paint=vec4(air(col,vW),1.);`.replace('position0', 'vL') })));
    mesh.castShadow = mesh.receiveShadow = true; mesh.customDepthMaterial = this.depth(pars, place); this.solids = mesh;
  }

  // ---- lumière et ambiance ----
  setHour(i, now) { this.hour = i; const h = HOURS[i], t = this.light = { uSunCol: c(h.sun[0]).multiplyScalar(h.sun[1]), uSkyCol: c(h.shade[0]).multiplyScalar(h.shade[1]), uHaze: c(h.haze), uSkyTop: c(h.top), uSkyLow: c(h.low), uCloud: c(h.cloud), uCloudDim: c(h.dim) }; this.glow = h.glow; if (now) { for (const k in t) this.u[k].value.copy(t[k]); this.u.uGlow.value = h.glow; } }
  setMood(hex, k) { this.mood.target = k; if (k > 0) this.mood.color.set(hex); }
  lamp(at, color, power) { const L = this.u.uLamp.value; let i = 0; for (let k = 1; k < 3; k++) if (L[k].w < L[i].w) i = k; if (L[i].w > power) return; L[i].set(at.x, at.y, at.z, power); this.u.uLampCol.value[i].set(...color); }
  shock(at, power, shake = 0) { this.u.uShock.value.set(at.x, at.z, 0, power); this.shake = Math.max(this.shake, shake); }
  ink(seconds) { this.inkLeft = seconds; }

  setQuality(level) {
    const [ratio, grass, map] = [[.75, .3, 1024], [1, .6, 1536], [1.25, .85, 2048], [2, 1, 3072]][this.quality = level]; this.ratio = Math.min(devicePixelRatio, ratio);
    for (const g of [...this.grass, this.flowers]) g.geometry.instanceCount = Math.round(g.count * grass); const s = this.sun.shadow; if (s.mapSize.x !== map) { s.mapSize.set(map, map); s.map?.dispose(); s.map = null; } this.dirty = 3; this.slow = .012; this.checkAt = this.real + 2; this.resize();
  }
  resize() { const w = innerWidth, h = innerHeight; this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.fov = w < h ? 74 : 58; this.camera.updateProjectionMatrix(); this.u.uPixel.value = h * this.ratio / 900; }
  adapt(dt) { this.slow += (Math.min(dt, .1) - this.slow) * .04; if (this.auto && this.quality > 0 && this.real > this.checkAt && this.slow > .024) this.setQuality(this.quality - 1); }

  project(x, y, distance, out) { out.set(x * 2 - 1, 1 - y * 2, .5).unproject(this.camera).sub(this.camera.position).normalize(); return out.multiplyScalar(distance).add(this.camera.position); }

  // Marcher : avant et côté, de -1 à 1.
  walk(forward, side, dt) {
    const s = Math.sin(this.yaw), k = Math.cos(this.yaw), want = new THREE.Vector3(-s * forward + k * side, 0, -k * forward - s * side); if (want.length() > 1) want.normalize(); this.speed.lerp(want.multiplyScalar(5.2), 1 - Math.exp(-dt * 7));
    const x = this.at.x + this.speed.x * dt, z = this.at.z + this.speed.z * dt; if (Math.hypot(x, z + 12) < 52 && !this.blocked?.(x, z)) { this.at.x = x; this.at.z = z; } else this.speed.multiplyScalar(.5); this.bob = (this.bob ?? 0) + this.speed.length() * dt;
  }
  moveCamera(dt) {
    const y = Math.max(height(this.at.x, this.at.z), WATER - .1, this.floor?.(this.at.x, this.at.z) ?? -9) + 2.05; this.at.y = dt ? lerp(this.at.y, y, 1 - Math.exp(-dt * 9)) : y; const s = this.shake * .16, t = this.real, cam = this.camera; this.shake *= Math.exp(-dt * 3.2);
    cam.position.set(this.at.x + Math.sin(t * 71) * s, this.at.y + Math.sin((this.bob ?? 0) * 1.9) * .05 + Math.sin(t * 83) * s, this.at.z); cam.rotation.set(this.pitch + Math.sin(t * 61) * s * .1, this.yaw, Math.sin(t * 53) * s * .08, 'YXZ'); cam.updateMatrixWorld();
  }

  // dt : temps du monde, ralenti ou figé par les sorts. real : temps de la vraie vie.
  update(dt, real, moved) {
    this.adapt(real); real = Math.min(real, .05); this.real += real; this.time += dt; const u = this.u; u.uNow.value = this.time;
    const k = 1 - Math.exp(-real * 1.6); for (const n in this.light) u[n].value.lerp(this.light[n], k); u.uGlow.value = lerp(u.uGlow.value, this.glow, k); const M = this.mood; M.k += (M.target - M.k) * (1 - Math.exp(-real * (M.target > M.k ? 3 : 2))); u.uMood.value.set(M.color.r, M.color.g, M.color.b, M.k);
    this.inkLeft = Math.max(0, (this.inkLeft ?? 0) - real); u.uInk.value = this.inkLeft > 0 ? 1 : 0; for (const l of u.uLamp.value) l.w *= Math.exp(-dt * 5); const S = u.uShock.value; S.z += dt * 24; S.w *= Math.exp(-dt * 1.6);
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), p = this.camera.position; for (const g of [...this.grass, this.flowers]) { const t = g.tile.value; t.y = p.x + fx * t.x * .38; t.z = p.z + fz * t.x * .38; }
    this.frame = (this.frame ?? 0) + 1; if (moved) this.dirty = Math.max(this.dirty, 1); if (this.dirty > 0 && (this.dirty > 1 || this.frame % 3 === 0)) { this.dirty--; this.renderer.shadowMap.needsUpdate = true; }
    this.renderer.render(this.scene, this.camera);
  }
}

// Position, rotation et état de chaque pièce, lus par la carte graphique.
class Table {
  constructor() { this.data = new Float32Array(TABLE * 2 * ROWS * 4); this.texture = new THREE.DataTexture(this.data, TABLE * 2, ROWS, THREE.RGBAFormat, THREE.FloatType); this.texture.needsUpdate = true; }
  set(i, p, q, w) { const k = i * 8, d = this.data; d[k] = p.x; d[k + 1] = p.y; d[k + 2] = p.z; d[k + 3] = w; d[k + 4] = q.x; d[k + 5] = q.y; d[k + 6] = q.z; d[k + 7] = q.w; }
  clear(from, to) { for (let i = from; i < to; i++) this.data[i * 8 + 3] = -1; }
}

function noiseTexture() {
  // Bruit déjà lissé : une valeur tous les 1, relue sans calcul par la carte graphique.
  const n = 256, data = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = random() * 255; data[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(data, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

// Carte du sol : hauteur, herbe, fleurs, ouverture au ciel.
function landTexture() {
  const { n, size } = MAP, data = new Uint16Array(n * n * 4), half = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = MAP.x + (i + .5) / n * size, z = MAP.z + (j + .5) / n * size, k = (j * n + i) * 4, bank = smooth(1.8, 2.7, Math.abs(z - streamZ(x))); let grass = Math.min(bank, 1 - pathAt(x, z), 1 - yardAt(x, z)), open = 1;
    for (const s of ['keep', 'cottage', 'barn']) { const o = SITES[s], w = s === 'keep' ? 3.4 : s === 'cottage' ? 3.7 : 3.1, d = s === 'keep' ? 3.4 : s === 'cottage' ? 2.8 : 2.5; if (Math.abs(x - o.x) < w && Math.abs(z - o.z) < d) grass = 0; }
    for (const [tx, tz, s] of TREES) open = Math.min(open, .55 + .45 * smooth(.5, 3 * s, Math.hypot(x - tx, z - tz)));
    const drift = Math.sin(x * .21 + Math.sin(z * .17) * 2) * Math.sin(z * .24 + 1 + Math.sin(x * .13) * 2), flowers = Math.max(.05, smooth(.12, .75, drift)) * smooth(.5, 1.6, Math.hypot(x, z - 12)) * .9;
    data[k] = half(height(x, z)); data[k + 1] = half(grass); data[k + 2] = half(flowers); data[k + 3] = half(open);
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

// Une touche de feuillage à gauche, une branche d'aiguilles à droite.
function leafTexture() {
  const S = 128, el = document.createElement('canvas'); el.width = S * 2; el.height = S; const g = el.getContext('2d');
  for (let i = 0; i < 9; i++) { const v = Math.floor(120 + random() * 135), a = i / 9 * 6.283 + random(), r = i ? 30 + random() * 10 : 0; g.save(); g.translate(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r); g.rotate(random() * 6.283); g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.moveTo(0, -23); g.quadraticCurveTo(17, -2, 0, 23); g.quadraticCurveTo(-17, -2, 0, -23); g.fill(); g.restore(); }
  g.lineCap = 'round'; g.lineWidth = 6; for (let i = 0; i < 15; i++) { const v = Math.floor(120 + random() * 135), y = 12 + i * 7, s = i % 2 ? 1 : -1, l = 26 + random() * 24; g.strokeStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.moveTo(S * 1.5, y); g.lineTo(S * 1.5 + s * l, y + 20 + random() * 8); g.stroke(); }
  const t = new THREE.CanvasTexture(el); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; return t;
}
