import * as THREE from 'three';

// La main du joueur : un gantelet d'armure qui reprend les 21 points suivis.
const BONES = [[1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [7, 8], [9, 10], [10, 11], [11, 12], [13, 14], [14, 15], [15, 16], [17, 18], [18, 19], [19, 20], [0, 1]];
const PALM = [[0, 1, 5], [0, 5, 9], [0, 9, 13], [0, 13, 17]], SIZE = .27, DEPTH = 3, DROP = .125;
const up = new THREE.Vector3(0, 1, 0);

export class Gauntlet {
  constructor(world) {
    this.world = world; this.power = 0; this.tint = { value: new THREE.Color(1, .5, .1) }; this.charge = { value: 0 }; this.alpha = { value: 0 };
    const material = world.material(
      `varying vec3 vN,vP; varying float vT; void main(){ vT=position.y; mat4 m=modelMatrix;
        #ifdef USE_INSTANCING
        m=m*instanceMatrix;
        #endif
        vec4 w=m*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(m)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
      `uniform vec3 uTint; uniform float uCharge,uAlpha; varying vec3 vN,vP; varying float vT; void main(){ vec3 n=normalize(vN),v=normalize(cameraPosition-vP); if(dot(n,v)<0.) n=-n;
        if(hash2(floor(gl_FragCoord.xy))>uAlpha) discard; float lit=max(dot(n,normalize(vec3(-.35,.8,.6))),0.),spec=pow(max(dot(reflect(-v,n),normalize(vec3(-.3,.75,.4))),0.),14.);
        float rim=pow(1.-max(dot(n,v),0.),2.5); vec3 steel=vec3(.12,.125,.15)*(uAmbient*1.3+lit*(.5+uSunColor*.13))+spec*(vec3(.12)+uSunColor*.05);
        steel*=.75+.25*smoothstep(.5,.35,abs(vT)); gl_FragColor=vec4(steel+uTint*(rim*(.22+uCharge*1.1)+uCharge*.12),1.); }`);
    material.uniforms = { ...world.u, uTint: this.tint, uCharge: this.charge, uAlpha: this.alpha };
    this.bones = new THREE.InstancedMesh(new THREE.CylinderGeometry(.8, 1, 1, 8), material, BONES.length); this.joints = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), material, 21);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', this.palmPos = new THREE.BufferAttribute(new Float32Array(PALM.length * 6 * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', this.palmNormal = new THREE.BufferAttribute(new Float32Array(PALM.length * 6 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.palm = new THREE.Mesh(g, material.clone()); this.palm.material.uniforms = material.uniforms; this.palm.material.side = THREE.DoubleSide;
    this.cuff = new THREE.Mesh(new THREE.CylinderGeometry(.44, .62, .8, 10, 1, false), material); this.meshes = [this.bones, this.joints, this.palm, this.cuff]; for (const m of this.meshes) world.add(m);
    this.points = Array.from({ length: 21 }, () => new THREE.Vector3()); this.center = new THREE.Vector3();
  }

  update(dt, hand, color, charge) {
    this.power += ((hand.seen ? 1 : 0) - this.power) * (1 - Math.exp(-dt * 10)); this.alpha.value = this.power; const shown = this.power > .03; for (const m of this.meshes) m.visible = shown; if (!shown) return;
    this.tint.value.setRGB(...color); this.charge.value = charge; const { camera } = this.world, o = this.world.project(hand.x, hand.y + DROP, DEPTH, this.center), right = new THREE.Vector3(), top = new THREE.Vector3(), back = new THREE.Vector3(); camera.matrixWorld.extractBasis(right, top, back);
    const S = SIZE, P = this.points, m = new THREE.Matrix4(), q = new THREE.Quaternion(), d = new THREE.Vector3(), mid = new THREE.Vector3(), s = new THREE.Vector3();
    hand.shape.forEach((p, i) => P[i].copy(o).addScaledVector(right, p.x * S).addScaledVector(top, -p.y * S).addScaledVector(back, -p.z * S));
    BONES.forEach(([a, b], i) => { d.subVectors(P[b], P[a]); const l = Math.max(.001, d.length()), r = S * (i === 15 ? .17 : i < 3 ? .105 : .1 - (i % 3) * .013); this.bones.setMatrixAt(i, m.compose(mid.addVectors(P[a], P[b]).multiplyScalar(.5), q.setFromUnitVectors(up, d.multiplyScalar(1 / l)), s.set(r, l * .92, r))); });
    q.identity(); P.forEach((p, i) => { const r = S * (i === 0 ? .2 : [5, 9, 13, 17].includes(i) ? .14 : i % 4 === 0 ? .078 : .103); this.joints.setMatrixAt(i, m.compose(p, q, s.set(r, r, r))); });
    this.bones.instanceMatrix.needsUpdate = this.joints.instanceMatrix.needsUpdate = true;
    // Paume : deux couches de plaques, devant et derrière.
    let k = 0; const n = new THREE.Vector3(), e = new THREE.Vector3(); for (const side of [1, -1]) for (const [a, b, c] of PALM) { n.subVectors(P[b], P[a]).cross(e.subVectors(P[c], P[a])).normalize().multiplyScalar(side); for (const j of side > 0 ? [a, b, c] : [a, c, b]) { this.palmPos.setXYZ(k, P[j].x + n.x * S * .11, P[j].y + n.y * S * .11, P[j].z + n.z * S * .11); this.palmNormal.setXYZ(k++, n.x, n.y, n.z); } }
    this.palmPos.needsUpdate = this.palmNormal.needsUpdate = true;
    d.subVectors(P[0], P[9]).normalize(); this.cuff.position.copy(P[0]).addScaledVector(d, S * .42); this.cuff.quaternion.setFromUnitVectors(up, d.negate()); this.cuff.scale.setScalar(S * .82);
  }
}
