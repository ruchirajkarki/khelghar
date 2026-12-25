/** A cloth-covered cord: a chain of points that hang, swing and lie on the board. */

import * as THREE from "three";

const NODES = 15;
const RINGS = 32;
const SIDES = 7;
const RADIUS = 0.042;
const STEP = 1 / 90;

/** Straight out of the shelf. */
const RISE = new THREE.Vector3(0, 0.743, 0.669);

const V = () => new THREE.Vector3();

export class CordRope {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private now = Array.from({ length: NODES }, V);
  private old = Array.from({ length: NODES }, V);
  private spare = 0;
  private length = 0;

  /** `layer` keeps cords that cross from running through each other. */
  constructor(
    cloth: THREE.Texture,
    private layer: number,
  ) {
    const geo = new THREE.BufferGeometry();
    const count = (RINGS + 1) * (SIDES + 1);
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    const uv = new Float32Array(count * 2);
    const index: number[] = [];
    for (let i = 0; i <= RINGS; i++)
      for (let k = 0; k <= SIDES; k++) {
        const n = i * (SIDES + 1) + k;
        uv.set([k / SIDES, i * 0.62], n * 2);
        if (i < RINGS && k < SIDES)
          index.push(n, n + SIDES + 1, n + 1, n + 1, n + SIDES + 1, n + SIDES + 2);
      }
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geo.setIndex(index);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: cloth, roughness: 0.9 }));
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  reset(from: THREE.Vector3, to: THREE.Vector3) {
    for (let i = 0; i < NODES; i++) {
      this.now[i].lerpVectors(from, to, i / (NODES - 1));
      this.old[i].copy(this.now[i]);
    }
    this.length = from.distanceTo(to);
  }

  /** Move on. True while it's still swinging. */
  step(
    from: THREE.Vector3,
    to: THREE.Vector3,
    /** Which way the cord leaves the plug. */
    out: THREE.Vector3,
    dt: number,
    calm: boolean,
  ): boolean {
    // A weight under the shelf takes up the slack, but not all of it.
    const want = from.distanceTo(to) * 1.05 + 0.3;
    this.length += (want - this.length) * (1 - Math.exp(-12 * dt));
    const link = this.length / (NODES - 1);
    const { now, old } = this;
    const keep = calm ? 0.8 : 0.965;
    const v = V();
    this.spare = Math.min(this.spare + dt, 0.1);
    while (this.spare >= STEP) {
      this.spare -= STEP;
      for (let i = 1; i < NODES - 1; i++) {
        v.subVectors(now[i], old[i]).multiplyScalar(keep);
        old[i].copy(now[i]);
        now[i].add(v);
        now[i].y -= 14 * STEP * STEP;
      }
      now[0].copy(from);
      now[NODES - 1].copy(to);
      for (let round = 0; round < 9; round++) {
        for (let i = 0; i < NODES - 1; i++) {
          v.subVectors(now[i + 1], now[i]);
          const far = v.length() || 1e-6;
          v.multiplyScalar((far - link) / far);
          const a = i === 0 ? 0 : i + 1 === NODES - 1 ? 1 : 0.5;
          const b = i + 1 === NODES - 1 ? 0 : i === 0 ? 1 : 0.5;
          now[i].addScaledVector(v, a);
          now[i + 1].addScaledVector(v, -b);
        }
        // It comes up out of the hole, and is stiff where it leaves the handle.
        now[1].lerp(v.copy(from).addScaledVector(RISE, link), 0.6);
        now[NODES - 2].lerp(v.copy(to).addScaledVector(out, link), 0.5);
        for (let i = 1; i < NODES - 1; i++) {
          const p = now[i];
          p.z = Math.max(p.z, 0.1 + this.layer * 0.045);
          // The sloping shelf: 42 degrees, from (y 0.06, z 0.14).
          const deep = (p.y - 0.06) * 0.743 + (p.z - 0.14) * 0.669 - 0.05;
          if (deep < 0 && p.z > 0.14) {
            p.y -= deep * 0.743;
            p.z -= deep * 0.669;
          }
        }
      }
    }
    now[0].copy(from);
    now[NODES - 1].copy(to);
    this.skin();
    let speed = 0;
    for (let i = 0; i < NODES; i++) speed = Math.max(speed, now[i].distanceToSquared(old[i]));
    return speed > 1e-7;
  }

  private skin() {
    const at = this.mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
    const nor = this.mesh.geometry.getAttribute("normal") as THREE.BufferAttribute;
    const { now } = this;
    const p = V();
    const next = V();
    const along = V();
    const side = new THREE.Vector3(1, 0, 0);
    const up = V();
    const where = (t: number, out: THREE.Vector3) => {
      const x = Math.min(NODES - 1.0001, t * (NODES - 1));
      const i = Math.floor(x);
      const f = x - i;
      const a = now[Math.max(0, i - 1)];
      const b = now[i];
      const c = now[i + 1];
      const d = now[Math.min(NODES - 1, i + 2)];
      const f2 = f * f;
      const f3 = f2 * f;
      const w = [-f3 + 2 * f2 - f, 3 * f3 - 5 * f2 + 2, -3 * f3 + 4 * f2 + f, f3 - f2];
      out.set(0, 0, 0);
      for (const [k, q] of [a, b, c, d].entries()) out.addScaledVector(q, w[k] / 2);
      return out;
    };
    for (let i = 0; i <= RINGS; i++) {
      where(i / RINGS, p);
      if (i < RINGS) where((i + 1) / RINGS, next).sub(p);
      if (next.lengthSq() > 1e-10) along.copy(next).normalize();
      side.addScaledVector(along, -side.dot(along)).normalize();
      up.crossVectors(along, side);
      for (let k = 0; k <= SIDES; k++) {
        const a = (k / SIDES) * Math.PI * 2;
        const n = i * (SIDES + 1) + k;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        const [x, y, z] = [side.x * c + up.x * s, side.y * c + up.y * s, side.z * c + up.z * s];
        nor.setXYZ(n, x, y, z);
        at.setXYZ(n, p.x + x * RADIUS, p.y + y * RADIUS, p.z + z * RADIUS);
      }
    }
    at.needsUpdate = true;
    nor.needsUpdate = true;
  }
}
