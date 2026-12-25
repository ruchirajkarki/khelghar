/** Many copies of the same model in one go, each with its own place. */
import * as THREE from "three";

export class Placed {
  private readonly parts: THREE.InstancedMesh[] = [];
  readonly group = new THREE.Group();
  readonly count: number;
  constructor(
    parts: { geometry: THREE.BufferGeometry; material: THREE.Material }[],
    count: number,
    shadow = true,
  ) {
    this.count = count;
    for (const p of parts) {
      const m = new THREE.InstancedMesh(p.geometry, p.material, count);
      m.frustumCulled = false;
      m.castShadow = shadow && !(p.material as THREE.MeshStandardMaterial).emissiveIntensity;
      m.receiveShadow = true;
      for (let i = 0; i < count; i++) m.setMatrixAt(i, HIDE);
      this.parts.push(m);
      this.group.add(m);
    }
  }
  set(i: number, m: THREE.Matrix4) {
    for (const p of this.parts) {
      p.setMatrixAt(i, m);
      p.instanceMatrix.needsUpdate = true;
    }
  }
  private n = 0;
  /** Lay out only the copies that can be seen: begin, add each, end. */
  begin() {
    this.n = 0;
  }
  add(m: THREE.Matrix4) {
    if (this.n >= this.count) return;
    for (const p of this.parts) p.setMatrixAt(this.n, m);
    this.n++;
  }
  end() {
    for (const p of this.parts) {
      p.count = this.n;
      p.instanceMatrix.needsUpdate = true;
    }
    this.group.visible = this.n > 0;
  }
  hide(i: number) {
    this.set(i, HIDE);
  }
  dispose() {
    this.group.removeFromParent();
    for (const p of this.parts) p.dispose();
  }
}
const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);

const x = new THREE.Vector3();
const y = new THREE.Vector3();
const z = new THREE.Vector3();
const s = new THREE.Vector3();
/** Stand something at a place: y along `up`, its front (-z) towards `ahead`. */
export function stand(
  out: THREE.Matrix4,
  at: readonly number[],
  up: readonly number[],
  ahead: readonly number[],
  size = 1,
): THREE.Matrix4 {
  y.set(up[0], up[1], up[2]).normalize();
  z.set(-ahead[0], -ahead[1], -ahead[2]);
  z.addScaledVector(y, -z.dot(y));
  if (z.lengthSq() < 1e-6)
    z.set(Math.abs(y.x) < 0.9 ? 1 : 0, 0, Math.abs(y.x) < 0.9 ? 0 : 1).addScaledVector(
      y,
      -(Math.abs(y.x) < 0.9 ? y.x : y.z),
    );
  z.normalize();
  x.crossVectors(y, z);
  out.makeBasis(x, y, z);
  out.scale(s.set(size, size, size));
  out.setPosition(at[0], at[1], at[2]);
  return out;
}
