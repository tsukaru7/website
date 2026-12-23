import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

const WATER = -1.1, FLOWERS = 420, GRASS = 10000, FLIES = 160;
export const WATER_LEVEL = WATER, WALL_Z = 3.4;
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const random = (() => { let s = 11; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
const bump = (x, z, cx, cz, rx, rz) => Math.exp(-(((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2));
export const roadX = z => Math.sin(z * .11) * 2.4;

export function height(x, z) {
  const field = smooth(7, 20, Math.abs(x - roadX(z)));
  const rolling = (Math.sin(x * .16 + 1) * .6 + Math.sin(z * .19 + x * .07) * .5 + Math.sin(x * .41 + z * .3) * .16) * (.18 + .82 * field);
  const castle = bump(x, z, -1, -72, 27, 17) * 7;
  const far = smooth(38, 85, Math.hypot(x * 1.15, z + 14)) * (1 - bump(x, z, -1, -50, 20, 34));
  const ridge = Math.abs(Math.sin(x * .07 + 1.3) + Math.sin(z * .06 + x * .04) * .7) * 11;
  const lake = bump(x, z, 21, -25, 9.5, 7) * 4;
  return rolling + castle + far * (ridge + 1) - lake;
}

const lerp3 = (out, night, dusk, day, t) => (t < .5 ? out.copy(night).lerp(dusk, t * 2) : out.copy(dusk).lerp(day, t * 2 - 1));
// Bruit rangé dans une texture : un seul accès au lieu d'un long calcul par pixel.
function noiseTexture() {
  const n = 256, data = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { const v = random() * 255; data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v; data[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(data, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
const c = (r, g, b) => new THREE.Color(r, g, b);

export class World {
  constructor(canvas, assets) {
    this.assets = assets;
    this.renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance', antialias: true });
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.autoUpdate = false; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(52, 1, .1, 420);
    this.shake = 0; this.attractors = []; this.beforeRender = () => {};
    this.time = 0; this.sky = this.skyTarget = .42; this.link = 0;
    this.u = {
      uTime: { value: 0 }, uSky: { value: this.sky }, uPixel: { value: 1 },
      uWave: { value: new THREE.Vector4(0, 0, 0, 99) }, uWaveColor: { value: c(1, .6, .2) }, uIce: { value: new THREE.Vector3() },
      uNoise: { value: noiseTexture() }, uLamps: { value: Array.from({ length: 5 }, () => new THREE.Vector4(0, -99, 0, 0)) }, uSpell: { value: new THREE.Vector4(0, -99, 0, 0) }, uSpellColor: { value: c(1, 1, 1) }, uDirect: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: c(1, 1, 1) }, uAmbient: { value: c(.3, .3, .4) },
    };
    this.common = `
      uniform float uTime, uSky, uPixel, uDirect; uniform vec4 uWave; uniform vec3 uWaveColor, uIce, uSunDir, uSunColor, uAmbient, uSpellColor; uniform vec4 uLamps[5], uSpell; uniform sampler2D uNoise;
      vec3 tri(vec3 night, vec3 dusk, vec3 day){ return uSky < .5 ? mix(night,dusk,uSky*2.) : mix(dusk,day,uSky*2.-1.); }
      vec3 horizon(){ return tri(vec3(.045,.075,.15), vec3(.98,.46,.2), vec3(.5,.66,.78)); }
      vec3 haze(){ return tri(vec3(.04,.065,.13), vec3(.27,.25,.33), vec3(.46,.6,.7)); }
      // En mode direct, les couleurs finales sont calculées ici, sans couche plein écran.
      vec3 finish(vec3 col){ if(uDirect<.5) return col; col=max(col,0.)*.98; col=clamp((col*(2.51*col+.03))/(col*(2.43*col+.59)+.14),0.,1.); return pow(col,vec3(1.04)); }
      float hash2(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float noise2(vec2 p){ return texture2D(uNoise,p/256.).r; }
      float fbm2(vec2 p){ float v=0.,a=.5; for(int i=0;i<3;i++){ v+=a*1.12*noise2(p); p=p*2.03+7.; a*=.5; } return v; }
      float wave(vec2 p){ float r=distance(p,uWave.xz)-uWave.w*15.; return exp(-r*r*.6)*exp(-uWave.w*1.7); }
      float frost(vec2 p){ return uIce.z<=.01?0.:1.-smoothstep(uIce.z*.55,uIce.z,distance(p,uIce.xy)+(noise2(p*2.)-.5)*1.4); }
      float road(vec2 p){ float d=abs(p.x-sin(p.y*.11)*2.4)+(noise2(p*1.3)-.5)*1.1+(noise2(p*4.)-.5)*.35; return 1.-smoothstep(1.15,1.75,d); }
      // Torches et sorts : une lueur calculée ici coûte bien moins cher qu'une vraie lampe.
      vec3 lamps(vec3 p){ vec3 l=vec3(0.); for(int i=0;i<5;i++){ vec3 d=p-uLamps[i].xyz; l+=vec3(1.,.45,.14)*uLamps[i].w/(1.+dot(d,d)*.28); } vec3 e=p-uSpell.xyz; return l+uSpellColor*uSpell.w/(1.+dot(e,e)*.09); }
      vec3 fog(vec3 col, vec3 p){ float d=distance(p,cameraPosition); vec3 v=(p-cameraPosition)/d;
        float f=1.-exp(-pow(d*.0076,2.)); f=max(f,(1.-exp(-max(d-16.,0.)*.02))*smoothstep(7.,-1.5,p.y)*.4);
        vec3 fc=haze()+uSunColor*pow(max(dot(v,uSunDir),0.),6.)*.09; return mix(col,fc,f); }`;
    this.buildLights(); this.buildSky(); this.buildGround(); this.buildWater(); this.buildVillage(); this.buildGrass(); this.buildFlowers(); this.buildFlies(); this.buildRampart();
    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .3, .5, 1.05));
    // Étalonnage, vignette et conversion finale réunis en une seule passe.
    this.composer.addPass(this.grade = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uHurt: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uHurt; varying vec2 vUv; void main(){ vec3 col=texture2D(tDiffuse,vUv).rgb*.98;
        float v=length((vUv-.5)*vec2(1.05,1.)); col*=1.-smoothstep(.38,.9,v)*.6; col=(col*(2.51*col+.03))/(col*(2.43*col+.59)+.14); float l=dot(col,vec3(.21,.72,.07));
        col=mix(mix(vec3(.9,.98,1.12),vec3(1.05,1.,.93),smoothstep(0.,.6,l))*col,col,.35); col=clamp(mix(vec3(l),col,1.08),0.,1.); col=mix(col,vec3(.4,.0,.0),uHurt*smoothstep(.25,.75,v)*.6);
        gl_FragColor=vec4(mix(col*12.92,1.055*pow(col,vec3(1./2.4))-.055,step(.0031308,col)),1.); }`,
    }));
    // Les puces graphiques intégrées démarrent un cran plus bas.
    const gl = this.renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info'), gpu = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
    this.gpu = gpu; this.auto = true; this.setQuality(/intel|uhd|iris|mali|adreno|swiftshader|llvmpipe/i.test(gpu) ? 1 : 2);
    addEventListener('resize', () => this.resize());
  }

  material(vertexShader, fragmentShader, options = {}) { return new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: this.common + vertexShader, fragmentShader: this.common + fragmentShader.trimEnd().replace(/\}$/, 'gl_FragColor.rgb=finish(gl_FragColor.rgb);\n#include <colorspace_fragment>\n}'), ...options }); }
  add(mesh) { mesh.frustumCulled = false; this.scene.add(mesh); return mesh; }

  // Ajoute à un matériau éclairé la brume, l'onde des sorts et le givre de ce monde.
  enchant(material, { vertexHead = '', vertex = '', color = '', glow = '', own = {}, key = '' } = {}) {
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, this.u, own);
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWorld;\n${this.common}\n${vertexHead}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex}`)
        .replace('#include <project_vertex>', `#include <project_vertex>\nvec4 wp=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nwp=instanceMatrix*wp;\n#endif\nvWorld=(modelMatrix*wp).xyz;`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWorld;\n${this.common}\n${Object.keys(own).map(k => `uniform ${own[k].value.isColor ? 'vec3' : 'float'} ${k};`).join('')}\n${vertexHead.match(/varying[^;]+;/g)?.join('') ?? ''}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${color}`)
        .replace('#include <opaque_fragment>', `outgoingLight+=diffuseColor.rgb*lamps(vWorld)+wave(vWorld.xz)*uWaveColor*.4;\n${glow}\noutgoingLight=finish(fog(outgoingLight,vWorld));\n#include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => 'monde' + key; return material;
  }

  buildLights() {
    this.sun = new THREE.DirectionalLight(0xffffff, 1); this.sun.castShadow = true;
    const s = this.sun.shadow; s.mapSize.set(2048, 2048); s.camera.left = -30; s.camera.right = 30; s.camera.top = 26; s.camera.bottom = -26; s.camera.near = 1; s.camera.far = 130; s.bias = -.0006; s.normalBias = .05;
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444422, 1); this.scene.add(this.sun, this.sun.target, this.hemi);
    this.sun.target.position.set(0, 0, -14);
    this.lampHome = [[-11, 2.4, -10, 1.5], [11.5, 2.4, -13, 1.7], [-17, 2.6, -24, 1.5]];
  }
  flash(at, color, power) { const top = Math.max(...color), s = this.u.uSpell.value; s.set(at.x, at.y + .6, at.z, Math.max(s.w, power * .09)); this.u.uSpellColor.value.setRGB(...color.map(v => v / top)); }

  updateLights(dt) {
    const s = this.sky, u = this.u, moon = s < .24, L = this.sun;
    const dir = moon ? new THREE.Vector3(-.55, .62, -.5) : new THREE.Vector3(.62 - s * .1, .2 + s * .62, -.62 + s * .75); dir.normalize();
    lerp3(L.color, c(.42, .56, 1), c(1, .6, .33), c(1, .94, .8), s); L.intensity = (moon ? 1.9 : 3) * smooth(0, .07, Math.abs(s - .24));
    L.position.copy(L.target.position).addScaledVector(dir, 60);
    lerp3(this.hemi.color, c(.3, .4, .75), c(.42, .54, .9), c(.65, .8, 1), s); lerp3(this.hemi.groundColor, c(.07, .08, .12), c(.2, .15, .15), c(.3, .32, .2), s); this.hemi.intensity = 1.25 + s * .6;
    u.uSunDir.value.copy(dir); u.uSunColor.value.copy(L.color).multiplyScalar(L.intensity); u.uAmbient.value.copy(this.hemi.color).multiplyScalar(this.hemi.intensity * .32);
    const lit = 1 - smooth(.55, .85, s) * .8, flick = k => .85 + .1 * Math.sin(this.time * 11 + k * 4) + .08 * Math.sin(this.time * 23 + k * 9);
    [...this.flames, ...this.lampHome].forEach((l, i) => { const v = this.u.uLamps.value[i]; if (i < 2) v.set(l.x, l.y, l.z + .3, .9 * flick(i) * lit); else v.set(l[0], l[1], l[2], l[3] * flick(i) * lit); });
    u.uSpell.value.w *= Math.exp(-dt * 5);
  }

  buildSky() {
    const mesh = this.add(new THREE.Mesh(new THREE.SphereGeometry(300, 48, 32), this.material(
      'varying vec3 vDir; void main(){ vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z=gl_Position.w*.99999; }',
      `varying vec3 vDir;
      float hash(vec3 p){ return fract(sin(dot(p,vec3(12.99,78.23,37.72)))*43758.5453); }
      void main(){ vec3 d=normalize(vDir); float h=max(d.y,0.); vec3 sun=normalize(vec3(uSunDir.x,uSunDir.y,uSunDir.z));
        vec3 col=mix(horizon(),tri(vec3(.012,.02,.06),vec3(.035,.085,.2),vec3(.12,.32,.62)),pow(smoothstep(0.,.62,h),.62));
        col=mix(col,tri(vec3(.03,.045,.1),vec3(.42,.2,.24),vec3(.3,.5,.72)),smoothstep(.0,.16,h)*(1.-smoothstep(.16,.42,h))*.6);
        float night=1.-smoothstep(.1,.34,uSky);
        vec3 q=d*190., cell=floor(q); float r=hash(cell); vec3 off=vec3(hash(cell+1.),hash(cell+2.),hash(cell+3.))*.5+.25;
        col+=step(.99,r)*smoothstep(.22,0.,length(fract(q)-off))*night*(.7+.4*sin(uTime*2.+r*900.))*vec3(.85,.9,1.)*1.6;
        vec3 m=normalize(vec3(-.42,.4,-1.)); float md=distance(d,m); float mare=md<.06?fbm2((d.xy-m.xy)*32.+3.):0.;
        col=mix(col,vec3(.95,.93,.82)*(.55+.6*mare),night*smoothstep(.05,.047,md)); col+=night*vec3(.1,.14,.22)*exp(-md*7.);
        vec3 s2=normalize(vec3(.42,-.02+max(uSky-.24,0.)*.9,-1.)); float sd=distance(d,s2); float up=smoothstep(.2,.4,uSky);
        col+=up*(smoothstep(.062,.05,sd)*vec3(3.,1.7,.8)+vec3(.8,.32,.1)*exp(-sd*3.6)*(1.-.7*smoothstep(.5,1.,uSky)));
        if(d.y>.01){ vec2 cp=d.xz/(d.y+.16)*1.25+vec2(uTime*.012,uTime*.004); float n=fbm2(cp*1.3),n2=fbm2(cp*1.3+vec2(.16,-.12)); float cover=smoothstep(.47,.74,n)*smoothstep(.015,.14,d.y);
          float lit=clamp((n-n2)*3.5+.5,0.,1.); vec3 dark=tri(vec3(.03,.04,.085),vec3(.09,.09,.17),vec3(.5,.58,.68)),bright=tri(vec3(.14,.18,.3),vec3(1.05,.42,.2),vec3(1.,.97,.93));
          col=mix(col,mix(dark,bright,lit)+up*vec3(1.,.4,.15)*exp(-sd*4.)*.6,cover*.88); }
        gl_FragColor=vec4(col,1.); }`, { side: THREE.BackSide, depthWrite: false })));
    mesh.renderOrder = 5; mesh.material.depthFunc = THREE.LessEqualDepth;
  }

  buildGround() {
    const geometry = new THREE.PlaneGeometry(260, 190, 208, 190).rotateX(-Math.PI / 2).translate(0, 0, -72), p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)));
    geometry.computeVertexNormals();
    const mesh = this.add(new THREE.Mesh(geometry, this.enchant(new THREE.MeshLambertMaterial(), { key: 'sol', color: `
      { vec2 p=vWorld.xz; float n=fbm2(p*.35),fine=noise2(p*5.); vec3 grass=mix(vec3(.05,.095,.03),vec3(.13,.16,.055),n)*(.8+.35*fine);
        vec3 dirt=mix(vec3(.12,.085,.06),vec3(.25,.19,.14),noise2(p*2.2))*(.75+.4*noise2(p*9.)); float stone=smoothstep(.72,.8,noise2(p*3.1+9.)); dirt=mix(dirt,vec3(.3,.28,.26),stone*.7);
        vec3 rock=mix(vec3(.13,.13,.14),vec3(.24,.22,.21),fbm2(p*.5)); vec3 g=mix(grass,rock,smoothstep(9.,16.,vWorld.y+n*5.)); g=mix(g,vec3(.2,.16,.1),smoothstep(-.35,-.9,vWorld.y));
        diffuseColor.rgb=mix(mix(g,dirt,road(p)),vec3(.62,.8,.95),frost(p)*.85); }` })));
    mesh.receiveShadow = true; mesh.renderOrder = 2; // après les bâtiments : rien n'est dessiné pour rien
  }

  buildWater() {
    this.add(new THREE.Mesh(new THREE.PlaneGeometry(34, 26).rotateX(-Math.PI / 2).translate(21, WATER, -25), this.material(
      'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }',
      `varying vec3 vP; void main(){ vec2 p=vP.xz; vec2 r=(vec2(noise2(p*1.6+uTime*.5),noise2(p*1.6-uTime*.4+9.))-.5)*.22;
        vec3 v=normalize(vP-cameraPosition), ref=normalize(reflect(v,normalize(vec3(r.x,1.,r.y))));
        vec3 col=mix(horizon()*.8,tri(vec3(.02,.035,.09),vec3(.2,.16,.34),vec3(.14,.34,.55)),smoothstep(0.,.5,ref.y))*.8; col+=uSunColor*pow(max(dot(ref,uSunDir),0.),60.)*.5;
        float ice=frost(p); col=mix(col,(uAmbient+uSunColor*.25)*vec3(.75,.95,1.1)+smoothstep(.9,1.,sin(p.x*2.3+sin(p.y*1.9)*2.))*.15,ice);
        col+=wave(p)*uWaveColor*.6; gl_FragColor=vec4(fog(col,vP),1.); }`)));
  }

  // Place des copies d'un modèle : [x, z, échelle, rotation, décalage vertical].
  place(name, spots, shadow = true) {
    const source = this.assets.props[name]; if (!source) throw new Error('modèle absent : ' + name);
    source.updateMatrixWorld(true); const inverse = source.matrixWorld.clone().invert();
    source.traverse(node => {
      if (!node.isMesh) return;
      const local = inverse.clone().multiply(node.matrixWorld), mesh = new THREE.InstancedMesh(node.geometry, this.stone(node.material), spots.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
      spots.forEach(([x, z, s, a = 0, dy = 0], i) => { m.compose(new THREE.Vector3(x, height(x, z) + dy, z), q.setFromAxisAngle(up, a), new THREE.Vector3(s, s, s)).multiply(local); mesh.setMatrixAt(i, m); });
      mesh.castShadow = shadow; mesh.receiveShadow = true; this.add(mesh);
    });
  }
  stone(material) {
    this.skins ??= new Map(); if (this.skins.has(material.map)) return this.skins.get(material.map);
    const m = this.enchant(new THREE.MeshLambertMaterial({ map: material.map }), { key: 'pierre', color: '{ vec3 t=diffuseColor.rgb; float l=dot(t,vec3(.3,.6,.1)); t=mix(vec3(l),t,.62); float roof=smoothstep(.12,.4,diffuseColor.r-max(diffuseColor.g,diffuseColor.b)); t=mix(t,vec3(.17,.075,.075)*(.6+l*2.2),roof*.75); float grain=noise2(vec2(vWorld.x+vWorld.z,vWorld.y*1.6)*3.)*.6+noise2(vec2(vWorld.x-vWorld.z,vWorld.y)*9.)*.4; diffuseColor.rgb=t*(.62+.5*grain); } diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.7,.88,1.),frost(vWorld.xz)*.6);' });
    this.skins.set(material.map, m); return m;
  }

  buildVillage() {
    const t = Math.PI;
    this.place('building_castle_red', [[-1, -74, 6.9, 0, -.6]], false);
    const row = []; for (const i of [-3, -2, -1, 1, 2, 3]) row.push([roadX(-50) + i * 9.6, -50 - Math.abs(i) ** 1.6, 4.8, 0, -.8]);
    this.place('wall_straight', row, false); this.place('wall_straight_gate', [[roadX(-50), -50, 4.8, 0, -.3]], false);
    this.place('building_tower_A_red', [[-33, -57, 6, 0, -.6], [33, -57, 6, 0, -.6]], false);
    this.place('building_home_A_red', [[-11.5, -7.5, 4.4, 1.15], [-19, -20, 4.4, .5], [13.2, -19.5, 4.2, -1.1], [-12.5, -30, 4.4, .6]]);
    this.place('building_home_B_red', [[-13.5, -14.5, 4.2, 1.2], [12.6, -7.6, 4.1, -1.2], [-24, -12, 4.2, .8]]);
    this.place('building_tavern_red', [[14.5, -13.6, 4.4, -1]]); this.place('building_church_red', [[-19, -29, 6.5, .5]]); this.place('building_blacksmith_red', [[-19.5, -9.8, 4, .9]]);
    this.place('building_market_red', [[20, -8.5, 3.6, -.8]]); this.place('building_well_red', [[-8.6, -18.5, 2.8, .4]]); this.place('building_tower_B_red', [[12.6, -32, 5, -.3], [-31, -24, 5.4, .3]]);
    this.place('building_destroyed', [[10.8, -26, 3.4, -.7]]);
    this.place('tent', [[8.9, -3, 4.5, .3]]); this.place('weaponrack', [[7.7, -.6, 5, -.5], [-7.9, -1.5, 5, .6]]); this.place('wheelbarrow', [[-8.4, -12, 4, 2.2]]);
    this.place('barrel', [[9.5, -10.5, 4], [10.2, -10, 4], [-9.4, -5, 4], [-10, -4.4, 4], [9.9, -11.2, 3.4]]); this.place('crate_A_big', [[-7.8, -21.2, 4, .4], [9.6, -16.6, 4, 1]]);
    const clear = (x, z) => Math.abs(x - roadX(z)) > 8.5 && height(x, z) > -.3 && Math.hypot(x - 21, z + 25) > 9 && !(x > -28 && x < 25 && z > -34 && z < -3 && Math.abs(x) < 24) && !(Math.abs(x) < 38 && z < -44 && z > -86);
    const scatter = (n, x0, z0, z1, s0, s1) => { const out = []; for (let k = 0; out.length < n && k < n * 30; k++) { const x = (random() - .5) * 2 * x0, z = z0 + random() * (z1 - z0); if (clear(x, z)) out.push([x, z, s0 + random() * (s1 - s0), random() * 6.3, -.1]); } return out; };
    this.place('tree_single_A', scatter(90, 48, -48, 1, 3.4, 6)); this.place('tree_single_B', scatter(50, 44, -46, 1, 3, 4.6));
    this.place('trees_A_large', scatter(46, 95, -95, -36, 5, 8), false); this.place('trees_B_large', scatter(16, 60, -60, -30, 4, 6), false);
    this.place('tree_single_A', [[-9.7, -1.8, 4.4, 1], [11, -1.2, 5, 2], [-10.4, -23.5, 4.6, 0], [9.4, -22.6, 4.8, 3], [-15.6, -3.4, 5.4, 2], [16.4, -3.6, 5.2, 1]]);
    this.place('mountain_B_grass', [[-60, -78, 10, .4, -2], [58, -84, 11, 2.2, -2]], false); this.place('mountain_A', [[-46, -112, 13, 1, -3], [42, -116, 14, 2.7, -3], [70, -104, 13, .4, -3], [-78, -104, 14, 2, -3]], false);
    this.place('rock_single_C', [...scatter(26, 40, -44, 0, 3, 8), [-5.7, -8, 3], [6.2, -14, 3.6, 2], [5.4, -24.5, 4, 1], [-6.4, -27, 4, 2.5]]);
    const fence = []; for (let z = -4; z > -30; z -= 3.6) for (const side of [-1, 1]) if (random() < .72) fence.push([roadX(z) + side * 7 + 2.95, z, 2.95, 0, .05]);
    this.place('fence_wood_straight', fence);
    // Moulin : seules les ailes tournent.
    const mill = this.assets.props.building_windmill_red.clone(); mill.position.set(27, height(27, -13) + 3.1, -13); mill.scale.setScalar(6); mill.rotation.y = -.9;
    mill.traverse(o => { if (o.isMesh) { o.material = this.stone(o.material); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; if (/fan|blade|top_fan/i.test(o.name)) this.sails = o; } }); this.scene.add(mill);
    // Lueurs chaudes aux portes et aux fenêtres.
    const lamps = [[-9.6, 1.7, -7], [-11.6, 1.7, -14], [10.8, 1.7, -7.2], [12, 1.8, -12.6], [11.4, 1.7, -19], [-17, 1.8, -19], [-17, 2.4, -26.4], [-1, 10.6, -65], [-4, 9.4, -65.5], [2, 9.4, -65.5], [-1, 19, -67], [-31, 10, -54], [31, 10, -54], [roadX(-50) - 3, 6, -47.4], [roadX(-50) + 3, 6, -47.4]].flat();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(lamps, 3));
    this.add(new THREE.Points(g, this.material('varying float vK; void main(){ vec4 p=viewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; vK=.85+.15*sin(uTime*9.+position.x*7.); gl_PointSize=uPixel*(position.z<-40.?2300.:1100.)/-p.z; }',
      'varying float vK; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=(exp(-d*d*9.)*.55+exp(-d*d*110.)*1.6)*(1.-smoothstep(.7,1.,d))*vK*(1.-.85*smoothstep(.55,.85,uSky)); gl_FragColor=vec4(vec3(1.5,.62,.2)*a,1.); }', { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
  }

  // Rempart du joueur, au premier plan : deux piliers à bannière et leurs torches.
  buildRampart() {
    const front = height(0, 4.6);
    this.place('wall_straight', [-2, -1, 0, 1, 2].map(i => [i * 6, 5.3, 3, Math.PI, 0]).map(s => [...s.slice(0, 4), -.95 + front - height(s[0], 5.3)]));
    this.flames = [new THREE.Vector3(), new THREE.Vector3()];
    this.pillars = [-1, 1].map(side => {
      const group = new THREE.Group(), pillar = this.assets.props.pillar_decorated.clone(), torch = this.assets.props.torch_mounted.clone(); torch.position.set(side * -.25, 2.55, .62); torch.rotation.y = side * -.35; torch.scale.setScalar(.9);
      group.add(pillar, torch); group.traverse(o => { if (o.isMesh) { o.material = this.stone(o.material); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; } }); group.scale.setScalar(.82); this.scene.add(group); return group;
    });
  }

  spot(depthMax, gap) {
    for (;;) { const depth = random() ** 1.35 * depthMax, x = (random() - .5) * (13 + depth * 1.75), z = 4 - depth, y = height(x, z); if (y > WATER + .5 && Math.abs(x - roadX(z)) > gap) return [x, y - .02, z]; }
  }
  instanced(base, count, depth, gap) {
    const geometry = new THREE.InstancedBufferGeometry(), spots = new Float32Array(count * 4); geometry.index = base.index;
    for (const name in base.attributes) geometry.setAttribute(name, base.attributes[name]);
    for (let i = 0; i < count; i++) spots.set([...this.spot(depth, gap), random()], i * 4);
    geometry.setAttribute('aSpot', new THREE.InstancedBufferAttribute(spots, 4)); geometry.instanceCount = count; return { geometry, spots };
  }

  buildGrass() {
    const base = new THREE.BufferGeometry(); // touffe de trois brins
    const pos = [], normal = [], index = [];
    [[0, 0, 0], [.09, .05, 1.9], [-.07, .08, 4]].forEach(([x, z, a], b) => { const cx = Math.cos(a) * .03, cz = Math.sin(a) * .03, lean = .12; for (const [w, h] of [[-1, 0], [1, 0], [-.7, .5], [.7, .5], [0, 1]]) { pos.push(x + cx * w + Math.sin(a) * lean * h * h, h, z + cz * w + Math.cos(a) * lean * h * h); normal.push(0, 1, 0); } const o = b * 5; index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4); });
    base.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); base.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)); base.setIndex(index);
    const { geometry } = this.instanced(base, GRASS, 40, 1.6);
    const mesh = this.grass = this.add(new THREE.Mesh(geometry, this.grassMaterial()));
    mesh.receiveShadow = true;
  }
  grassMaterial() {
    return this.enchant(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), { key: 'herbe', vertexHead: 'attribute vec4 aSpot; varying float vH; varying float vN2;',
      vertex: `{ vH=position.y; vN2=fbm2(aSpot.xz*.35); float r=aSpot.w,a=r*40.,k=vH*vH; vec3 p=position; p.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*p.xz; p.xz*=1.6; p.y*=.2+.26*r*r+.14*noise2(aSpot.xz*.5);
        float gust=noise2(aSpot.xz*.25+vec2(uTime*.7,uTime*.2)); p.x+=k*(.05*sin(uTime*2.+aSpot.x*2.)+.2*(gust-.4)); vec2 w=aSpot.xz-uWave.xz; p.xz+=w/(length(w)+.1)*k*wave(aSpot.xz)*.5; transformed=p+aSpot.xyz; }`,
      color: 'float n=vN2; diffuseColor.rgb=mix(mix(vec3(.05,.085,.025),vec3(.1,.12,.04),n),mix(vec3(.13,.22,.07),vec3(.3,.32,.12),n),vH); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.7,.9,1.),frost(vWorld.xz)*.8);' });
  }

  buildFlowers() {
    const pos = [], normal = [], index = []; // fleur des champs : tige et cinq pétales
    const push = (...v) => { pos.push(...v); normal.push(0, 1, 0); return pos.length / 3 - 1; };
    index.push(push(-.012, 0, 0), push(.012, 0, 0), push(0, 1, 0));
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2, at = (r, o, y) => push(Math.cos(a + o) * r, y, Math.sin(a + o) * r), o = push(0, 1, 0), l = at(.09, -.5, 1.03), r = at(.09, .5, 1.03), t = at(.13, 0, 1.05); index.push(o, r, l, l, r, t); }
    const base = new THREE.BufferGeometry(); base.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); base.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)); base.setIndex(index);
    const { geometry } = this.instanced(base, FLOWERS, 26, 1.9);
    this.add(new THREE.Mesh(geometry, this.enchant(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), { key: 'fleur', vertexHead: 'attribute vec4 aSpot; varying float vH; varying float vR; varying float vL;',
      vertex: '{ vH=position.y; vR=aSpot.w; vL=length(position.xz); vec3 p=position; float s=.85+aSpot.w*.7; p.xz*=s; p.y=p.y*(.26+.26*fract(aSpot.w*7.)); p.x+=vH*vH*.07*sin(uTime*1.7+aSpot.x*2.); transformed=p+aSpot.xyz; }',
      color: 'vec3 f=vR<.35?vec3(.85,.82,.72):vR<.6?vec3(.75,.1,.07):vR<.82?vec3(.85,.55,.07):vec3(.33,.27,.75); f=mix(vec3(.9,.6,.08),f,smoothstep(.025,.05,vL)); diffuseColor.rgb=vH>.99?f:vec3(.09,.17,.03);' })));
  }

  buildFlies() {
    this.flyPos = new Float32Array(FLIES * 3); this.flyVel = new Float32Array(FLIES * 3); this.flyHome = new Float32Array(FLIES * 3); this.flySeed = new Float32Array(FLIES);
    for (let i = 0; i < FLIES; i++) { const depth = 2 + random() * 26, x = (random() - .5) * (8 + depth * 1.6), z = 4 - depth; this.flyHome.set([x, height(x, z) + .4 + random() ** 1.6 * 3.4, z], i * 3); this.flySeed[i] = random(); }
    this.flyPos.set(this.flyHome); const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.flyAttribute = new THREE.BufferAttribute(this.flyPos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aSeed', new THREE.BufferAttribute(this.flySeed, 1));
    this.add(new THREE.Points(g, this.material(
      'attribute float aSeed; varying float vA; void main(){ vec4 p=viewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_PointSize=min(uPixel*(34.+30.*aSeed)/-p.z,uPixel*12.); vA=max(0.,.3+.7*sin(uTime*(.8+aSeed)+aSeed*80.))*(1.-.9*smoothstep(.5,.8,uSky)); }',
      'varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vec3(1.5,.95,.3)*exp(-d*d*5.)*(1.-smoothstep(.8,1.,d))*vA,1.); }', { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
  }

  resize() {
    const w = innerWidth, h = innerHeight, cam = this.camera; cam.aspect = w / h; cam.fov = w < h ? 68 : 52; cam.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(w, h, false); this.composer.setPixelRatio(this.ratio); this.composer.setSize(w, h); this.bloom.setSize(w * this.ratio * .5, h * this.ratio * .5); this.u.uPixel.value = this.ratio * h / 800;
    const half = Math.tan(cam.fov * Math.PI / 360) * 4.9 * cam.aspect;
    this.pillars.forEach((g, i) => { const side = i ? 1 : -1, x = side * Math.max(1.2, half * 1.02); g.position.set(x, -.15, 3.7); g.rotation.y = -side * .3; g.updateMatrixWorld(true); g.children[1].localToWorld(this.flames[i].set(0, .72, .35)); });
  }

  // Qualité : finesse de l'image, herbe, ombres, lissage. Baisse seule si l'ordinateur peine.
  setQuality(level) {
    const q = [[.75, .3, 1024, 0], [1, .6, 1024, 2], [1.25, 1, 2048, 4], [2, 1, 2048, 4]][this.quality = level];
    // Légère et moyenne : dessin direct à l'écran. Belle : halos lumineux en plus.
    this.direct = level < 2; this.u.uDirect.value = this.direct ? 1 : 0; document.documentElement.classList.toggle('direct', this.direct);
    this.ratio = Math.min(devicePixelRatio, q[0]); this.grass.geometry.instanceCount = Math.round(GRASS * q[1]);
    this.sun.castShadow = q[2] > 0; if (q[2] && this.sun.shadow.mapSize.x !== q[2]) { this.sun.shadow.mapSize.set(q[2], q[2]); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    for (const t of [this.composer.renderTarget1, this.composer.renderTarget2]) if (t.samples !== q[3]) { t.samples = q[3]; t.dispose(); }
    this.slow = .012; this.checkAt = this.time + 1.5; this.resize();
  }
  adapt(dt) {
    this.slow += (Math.min(dt, .1) - this.slow) * .04;
    if (this.auto && this.quality > 0 && this.time > this.checkAt && this.slow > .021) this.setQuality(this.quality - 1);
  }

  project(x, y, distance, out) { out.set(x * 2 - 1, 1 - y * 2, .5).unproject(this.camera).sub(this.camera.position).normalize(); return out.multiplyScalar(distance).add(this.camera.position); }
  explode(at, color = [1, .6, .2], shake = .25) { this.u.uWave.value.set(at.x, 0, at.z, 0); this.u.uWaveColor.value.setRGB(...color); this.blast = at.clone(); this.shake = Math.max(this.shake, shake); this.flash(at, color, 90); }

  update(dt, hands) {
    this.adapt(dt); dt = Math.min(dt, .05); this.time += dt; this.u.uTime.value = this.time; this.u.uWave.value.w += dt;
    let look = 0;
    hands.forEach(hand => {
      if (hand.seen) look += (hand.x - .5) * .5;
    });
    this.sky += (this.skyTarget - this.sky) * (1 - Math.exp(-dt * 3)); this.u.uSky.value = this.sky; this.updateLights(dt);
    this.turn = (this.turn ?? 0) + (look - (this.turn ?? 0)) * (1 - Math.exp(-dt * 1.5)); this.shake *= Math.exp(-dt * 5); this.grade.uniforms.uHurt.value *= Math.exp(-dt * 2.5);
    const cam = this.camera, s = this.shake * .2; cam.position.set(this.turn * .25 + Math.sin(this.time * 71) * s, 4.7 + Math.sin(this.time * .8) * .02 + Math.sin(this.time * 83) * s, 8.8); cam.lookAt(this.turn * 1.2, 2.9, -14); cam.updateMatrixWorld();
    if (this.sails) this.sails.rotation.z += dt * .6;
    this.updateFlies(dt); this.beforeRender(dt);
    // Le décor ne bouge pas : ses ombres ne sont redessinées que si le soleil bouge.
    this.frame = (this.frame ?? 0) + 1; if (this.frame < 4 || Math.abs(this.sky - this.shadowSky) > .012) { this.shadowSky = this.sky; this.renderer.shadowMap.needsUpdate = true; }
    if (this.direct) this.renderer.render(this.scene, this.camera); else this.composer.render();
    this.hurtLayer ??= document.getElementById('hurt'); if (this.hurtLayer) { const h = this.direct ? this.grade.uniforms.uHurt.value : 0; if (h > .01 || this.wasHurt) this.hurtLayer.style.opacity = h.toFixed(2); this.wasHurt = h > .01; }
  }

  updateFlies(dt) {
    const P = this.flyPos, V = this.flyVel, H = this.flyHome, t = this.time, drag = Math.exp(-dt * 1.8), blast = this.blast;
    for (let i = 0; i < FLIES; i++) {
      const k = i * 3, s = this.flySeed[i] * 60; let ax = (H[k] + Math.sin(t * .5 + s) * .8 - P[k]) * 1.1, ay = (H[k + 1] + Math.sin(t * .7 + s * 1.3) * .5 - P[k + 1]) * 1.1, az = (H[k + 2] + Math.cos(t * .4 + s) * .8 - P[k + 2]) * 1.1;
      for (const q of this.attractors) { const dx = q.x - P[k], dy = q.y - P[k + 1], dz = q.z - P[k + 2], d = Math.hypot(dx, dy, dz) + .4; if (d < 11) { const f = 30 / d; ax += dx * f - dz * f * .5; ay += dy * f; az += dz * f + dx * f * .5; } }
      if (blast) { const dx = P[k] - blast.x, dy = P[k + 1] - blast.y, dz = P[k + 2] - blast.z, d = Math.hypot(dx, dy, dz) + .2; if (d < 8) { const f = (8 - d) * 2.6 / d; V[k] += dx * f; V[k + 1] += dy * f + 2; V[k + 2] += dz * f; } }
      V[k] = (V[k] + ax * dt) * drag; V[k + 1] = (V[k + 1] + ay * dt) * drag; V[k + 2] = (V[k + 2] + az * dt) * drag; P[k] += V[k] * dt; P[k + 1] += V[k + 1] * dt; P[k + 2] += V[k + 2] * dt;
    }
    this.blast = null; this.flyAttribute.needsUpdate = true;
  }
}
