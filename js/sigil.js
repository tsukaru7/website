// Les cercles de runes, dessinés une fois à la plume puis réutilisés partout.
import * as THREE from 'three';
import { seeded } from './land.js';

const SIZE = 512, cache = new Map();
// Runes faites de traits : [x1, y1, x2, y2] dans un carré de 1.
const RUNES = [[.3, 0, .3, 1, .3, 0, .75, .35, .3, .35, .75, .7], [.25, 1, .25, 0, .25, 0, .75, .3, .75, .3, .75, 1], [.4, 0, .4, 1, .4, .25, .8, .5, .8, .5, .4, .72], [.5, 0, .5, 1, .5, 0, .15, .35, .5, 0, .85, .35], [.2, 0, .2, 1, .8, 0, .8, 1, .2, .35, .8, .65], [.75, 0, .25, .5, .25, .5, .75, 1], [.5, 0, .5, 1, .2, .3, .8, .7], [.25, 0, .75, 1, .75, 0, .25, 1], [.3, 0, .3, 1, .3, 0, .8, .25, .8, .25, .3, .5, .3, .5, .8, 1], [.5, 0, .5, 1, .5, .5, .15, .15, .5, .5, .85, .15], [.5, 0, .85, .4, .85, .4, .5, .8, .5, .8, .15, .4, .15, .4, .5, 0], [.2, 1, .2, 0, .2, 0, .5, .45, .5, .45, .8, 0, .8, 0, .8, 1]];

export function sigilTexture(sides) {
  if (cache.has(sides)) return cache.get(sides);
  const el = document.createElement('canvas'); el.width = el.height = SIZE; const g = el.getContext('2d'), R = seeded(sides * 131 + 7), T = Math.PI * 2; g.translate(SIZE / 2, SIZE / 2); g.scale(SIZE / 2, SIZE / 2); g.strokeStyle = '#fff'; g.lineCap = 'round';
  const ring = (r, w, dash) => { g.lineWidth = w; g.setLineDash(dash ?? []); g.beginPath(); g.arc(0, 0, r, 0, T); g.stroke(); g.setLineDash([]); };
  const line = (a, b, w) => { g.lineWidth = w; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); }, at = (a, r) => [Math.cos(a) * r, Math.sin(a) * r];
  const rune = (a, r, s) => { g.save(); g.rotate(a); g.translate(0, -r); g.lineWidth = s * .12; const k = RUNES[Math.floor(R() * RUNES.length)]; g.beginPath(); for (let i = 0; i < k.length; i += 4) { g.moveTo((k[i] - .5) * s * .8, (k[i + 1] - .5) * s); g.lineTo((k[i + 2] - .5) * s * .8, (k[i + 3] - .5) * s); } g.stroke(); g.restore(); };
  ring(.97, .022); ring(.9, .007); for (let i = 0; i < 96; i++) line(at(i / 96 * T, .905), at(i / 96 * T, i % 8 ? .925 : .95), .004);
  for (let i = 0; i < 22; i++) rune(i / 22 * T, .82, .105); ring(.74, .007); ring(.705, .006, [.09, .05]);
  const corner = i => i / sides * T - T / 4, far = sides > 4 ? 2 : 1; for (let i = 0; i < sides; i++) { line(at(corner(i), .69), at(corner(i + far), .69), .009); line(at(corner(i) + T / sides / 2, .69), at(corner(i + far) + T / sides / 2, .69), .005); }
  for (let i = 0; i < sides; i++) { const [x, y] = at(corner(i), .69); g.save(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(x, y, .085, 0, T); g.fill(); g.restore(); g.lineWidth = .009; g.beginPath(); g.arc(x, y, .085, 0, T); g.stroke(); g.save(); g.translate(x, y); rune(corner(i) + T / 4, 0, .09); g.restore(); }
  ring(.36, .011); ring(.33, .005); for (let i = 0; i < 10; i++) rune(i / 10 * T, .27, .07); ring(.2, .006); ring(.07, .012); g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, .035, 0, T); g.fill();
  const t = new THREE.CanvasTexture(el); t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; cache.set(sides, t); return t;
}

const flat = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
// Un cercle de lumière. on : opacité. written : part déjà écrite (0 à 1). La plume tourne en l'écrivant.
export class Sigil {
  constructor(world, sides, over = false) {
    this.own = { tSigil: { value: sigilTexture(sides) }, uTint: { value: new THREE.Color(1, 1, 1) }, uOn: { value: 0 }, uWritten: { value: 1 }, uTurn: { value: 0 }, uFill: { value: 0 } };
    this.mesh = world.add(new THREE.Mesh(flat, world.material('varying vec2 vC; void main(){ vC=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      `uniform sampler2D tSigil; uniform vec3 uTint; uniform float uOn,uWritten,uTurn,uFill; varying vec2 vC; void main(){ float r=length(vC); if(r>1.) discard; float s=sin(uTurn),k=cos(uTurn); vec2 q=mat2(k,-s,s,k)*vC; float I=texture2D(tSigil,q*.5+.5).a, a=fract(atan(vC.y,vC.x)/6.2832+.5), w=smoothstep(uWritten+.001,uWritten-.03,a*.96);
        I=I*w; float glow=smoothstep(.12,0.,abs(r-.94))*.22*w+(1.-r)*.05; float fill=step(a,uFill)*smoothstep(.02,.008,abs(r-.955)); vec3 col=uTint*(I*1.15+glow)+vec3(1.)*I*I*.12+vec3(1.)*fill; float al=min(1.,max(I,fill)*.95+glow)*uOn; gl_FragColor=vec4(finish(col)*uOn,al); }`,
      { uniforms: this.own, transparent: true, depthWrite: false, depthTest: !over, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }))); this.mesh.renderOrder = over ? 14 : 11; this.mesh.visible = false;
  }
  tint(css, k = 1.5) { this.own.uTint.value.set(css).multiplyScalar(k); }
  set on(v) { this.own.uOn.value = v; this.mesh.visible = v > .01; } get on() { return this.own.uOn.value; }
  set turn(v) { this.own.uTurn.value = v; } set written(v) { this.own.uWritten.value = v; } set fill(v) { this.own.uFill.value = v; }
}
