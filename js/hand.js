import * as THREE from 'three';
import { Sigil } from './sigil.js';

// La main du mage : gant de cuir, manche brodée d'or. Elle reprend les 21 points suivis.
const LINKS = [[0, 1], [1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [7, 8], [9, 10], [10, 11], [11, 12], [13, 14], [14, 15], [15, 16], [17, 18], [18, 19], [19, 20], [0, 5], [0, 9], [0, 13], [0, 17], [5, 9], [9, 13], [13, 17], [1, 5]];
const THICK = [.24, .2, .155, .13, .115, .17, .13, .118, .105, .175, .135, .12, .107, .165, .128, .114, .1, .15, .115, .102, .09];
const SIZE = .21, DEPTH = 3, DROP = .13, up = new THREE.Vector3(0, 1, 0);

export class Hand {
  constructor(world) {
    this.world = world; this.shown = 0; const own = { uTint: { value: new THREE.Color() }, uCharge: { value: 0 } }; this.own = own;
    const make = (cloth, instanced) => world.material(
      `varying vec3 vN,vP; varying float vY; void main(){ mat4 m=modelMatrix${instanced ? '*instanceMatrix' : ''}; vec4 w=m*vec4(position,1.); vP=w.xyz; vY=position.y; vN=normalize(mat3(m)*(normal/vec3(dot(m[0].xyz,m[0].xyz),dot(m[1].xyz,m[1].xyz),dot(m[2].xyz,m[2].xyz)))); gl_Position=projectionMatrix*viewMatrix*w; gl_Position.z=mix(-gl_Position.w,gl_Position.z,.03); }`,
      `uniform vec3 uTint; uniform float uCharge; varying vec3 vN,vP; varying float vY; void main(){ vec3 n=normalize(vN),v=normalize(cameraPosition-vP); float l=smoothstep(-.25,.75,dot(n,normalize(uSun+v*.5))), rim=pow(1.-max(dot(n,v),0.),3.); vec3 a=${cloth ? 'mix(vec3(.13,.09,.36),vec3(.95,.62,.16),step(.4,vY)+step(abs(vY+.05),.035)*.9); a*=.85+.3*smoothstep(-.2,.6,sin(atan(vN.z,vN.x)*7.))' : 'vec3(.3,.13,.075)'};
        vec3 col=lit(a,l,.6+.4*n.y)*1.25+rim*uSkyCol*.35+uTint*(rim*(.25+uCharge*1.5)+uCharge*.1); gl_FragColor=vec4(finish(col),1.); }`, { uniforms: own });
    const skin = make(false, true); this.bones = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 12, 1, true), skin, LINKS.length); this.joints = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), skin, 21);
    const sleeve = new THREE.CylinderGeometry(.36, .72, 1.1, 20, 1, true); this.cuff = new THREE.Mesh(sleeve, make(true, false)); this.cuff.material.side = THREE.DoubleSide; this.meshes = [this.bones, this.joints, this.cuff]; for (const m of this.meshes) world.add(m).renderOrder = 9;
    this.sigil = new Sigil(world, 6, true); this.points = Array.from({ length: 21 }, () => new THREE.Vector3()); this.center = new THREE.Vector3();
  }

  update(dt, hand, css, charge) {
    this.shown += ((hand.seen ? 1 : 0) - this.shown) * (1 - Math.exp(-dt * 12)); const on = this.shown > .04; for (const m of this.meshes) m.visible = on; if (!on) { this.sigil.on = 0; return; }
    this.own.uTint.value.set(css); this.own.uCharge.value = charge; const { camera } = this.world, right = new THREE.Vector3(), top = new THREE.Vector3(), back = new THREE.Vector3(), o = this.world.project(hand.x, hand.y + DROP + (1 - this.shown) * .5, DEPTH, this.center); camera.matrixWorld.extractBasis(right, top, back);
    const P = this.points, S = SIZE, m = new THREE.Matrix4(), q = new THREE.Quaternion(), d = new THREE.Vector3(), mid = new THREE.Vector3(), s = new THREE.Vector3(); hand.shape.forEach((p, i) => P[i].copy(o).addScaledVector(right, p.x * S).addScaledVector(top, -p.y * S).addScaledVector(back, -p.z * S));
    LINKS.forEach(([a, b], i) => { d.subVectors(P[b], P[a]); const l = Math.max(.001, d.length()), r = S * (i > 15 ? .165 : (THICK[a] + THICK[b]) / 2 * .97); this.bones.setMatrixAt(i, m.compose(mid.addVectors(P[a], P[b]).multiplyScalar(.5), q.setFromUnitVectors(up, d.multiplyScalar(1 / l)), s.set(r, l, r))); });
    q.identity(); P.forEach((p, i) => { const r = S * THICK[i]; this.joints.setMatrixAt(i, m.compose(p, q, s.set(r, r, r))); }); this.bones.instanceMatrix.needsUpdate = this.joints.instanceMatrix.needsUpdate = true;
    d.subVectors(P[0], P[9]).normalize(); this.cuff.position.copy(P[0]).addScaledVector(d, S * .42); this.cuff.quaternion.setFromUnitVectors(up, d.negate()); this.cuff.scale.setScalar(S);
    const c = this.sigil; c.on = Math.min(.8, charge * 3); c.tint(css, 1.1); c.written = Math.min(1, charge * 1.6 + .1); c.turn = this.world.real * 1.4; c.mesh.position.copy(o).addScaledVector(top, .05).addScaledVector(back, .25); c.mesh.quaternion.copy(camera.quaternion).multiply(FACE); c.mesh.scale.setScalar(.27 + charge * .07);
  }
}
const FACE = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
