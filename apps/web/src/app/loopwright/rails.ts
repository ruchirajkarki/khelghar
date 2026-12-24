/** The coaster itself: rails, ties and legs, drawn from the laid track in a few calls. */
import { type Course, DS, FLAG, type Track } from "@khelghar/loopwright";
import * as THREE from "three";
import type { ModelSet } from "./assets";
import { type SurfaceShared, shadowMaterial, surfaceMaterial } from "./surface";

/** Metres of track in one near and one far piece. */
const NEAR = 1;
const FAR = 3;
const NEAR_BACK = 26;
const NEAR_AHEAD = 84;
const FIELDS = 20;
const LEG = 8;

/** A buffer of pieces, each a start and an end frame. */
class Pieces {
  readonly data: Float32Array;
  readonly buffer: THREE.InstancedInterleavedBuffer;
  readonly geometry: THREE.InstancedBufferGeometry;
  constructor(
    base: THREE.BufferGeometry,
    readonly room: number,
  ) {
    this.data = new Float32Array(room * FIELDS);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, FIELDS);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    for (const [k, a] of Object.entries(base.attributes)) g.setAttribute(k, a);
    ["iA", "iB", "iFa", "iFb", "iUa", "iUb"].forEach((n, i) => {
      g.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buffer, 3, i * 3));
    });
    g.setAttribute("iInfo", new THREE.InterleavedBufferAttribute(this.buffer, 2, 18));
    g.instanceCount = 0;
    this.geometry = g;
  }
  write(at: number, t: Track, a: number, b: number, born: number, id: number) {
    const d = this.data;
    const o = at * FIELDS;
    d[o] = t.x[a];
    d[o + 1] = t.y[a];
    d[o + 2] = t.z[a];
    d[o + 3] = t.x[b];
    d[o + 4] = t.y[b];
    d[o + 5] = t.z[b];
    d[o + 6] = t.fx[a];
    d[o + 7] = t.fy[a];
    d[o + 8] = t.fz[a];
    d[o + 9] = t.fx[b];
    d[o + 10] = t.fy[b];
    d[o + 11] = t.fz[b];
    d[o + 12] = t.ux[a];
    d[o + 13] = t.uy[a];
    d[o + 14] = t.uz[a];
    d[o + 15] = t.ux[b];
    d[o + 16] = t.uy[b];
    d[o + 17] = t.uz[b];
    d[o + 18] = born;
    d[o + 19] = id;
  }
}

export class Rails {
  readonly group = new THREE.Group();
  private near: Pieces;
  private wood: Pieces;
  private far: Pieces;
  private legs: THREE.InstancedBufferGeometry;
  private legData: Float32Array;
  private legBuffer: THREE.InstancedInterleavedBuffer;
  private feet: THREE.InstancedMesh;
  private joints: THREE.InstancedMesh;
  private uniforms = {
    uSkip: { value: new THREE.Vector2(0, 0) },
    uCalm: { value: 0 },
    uCoat: { value: new THREE.Color() },
  };
  private legUniforms = { uCalm: this.uniforms.uCalm, uCoat: { value: new THREE.Color() } };
  /** When each half metre was laid. */
  private born = new Float32Array(12000);
  private seen = 0;
  private farDone = 0;
  private legAt: { i: number; first: number; n: number; foot: number }[] = [];
  private nextLeg = 10;
  private legCount = 0;
  private footCount = 0;
  private materials: THREE.Material[] = [];
  private clip = 12000;

  constructor(common: ModelSet, u: SurfaceShared, plain: THREE.Material, relief: boolean) {
    const base = (n: string) => common.get(n) as THREE.BufferGeometry;
    this.near = new Pieces(base("rails"), 130);
    this.wood = new Pieces(base("rails-wood"), 90);
    this.far = new Pieces(base("rails-far"), 1300);
    const bend = surfaceMaterial(u, "bend", relief, this.uniforms);
    const bendAll = surfaceMaterial(u, "bend", false, { ...this.uniforms });
    const shadow = shadowMaterial(u, "bend", this.uniforms);
    const noSkip = { ...this.uniforms, uSkip: { value: new THREE.Vector2(-9, -9) } };
    const bendNear = surfaceMaterial(u, "bend", relief, noSkip);
    this.materials.push(bend, bendAll, shadow, bendNear);
    for (const [p, m, cast] of [
      [this.near, bendNear, false],
      [this.wood, bendNear, true],
      [this.far, bendAll, true],
    ] as const) {
      const o = new THREE.Mesh(p.geometry, m);
      o.frustumCulled = false;
      o.castShadow = cast;
      o.receiveShadow = true;
      o.customDepthMaterial = shadow;
      this.group.add(o);
    }
    // Legs.
    const leg = base("leg");
    this.legData = new Float32Array(1500 * 8);
    this.legBuffer = new THREE.InstancedInterleavedBuffer(this.legData, 8);
    this.legBuffer.setUsage(THREE.DynamicDrawUsage);
    this.legs = new THREE.InstancedBufferGeometry();
    this.legs.index = leg.index;
    for (const [k, a] of Object.entries(leg.attributes)) this.legs.setAttribute(k, a);
    this.legs.setAttribute("iA", new THREE.InterleavedBufferAttribute(this.legBuffer, 3, 0));
    this.legs.setAttribute("iB", new THREE.InterleavedBufferAttribute(this.legBuffer, 3, 3));
    this.legs.setAttribute("iInfo", new THREE.InterleavedBufferAttribute(this.legBuffer, 2, 6));
    this.legs.instanceCount = 0;
    const legSkin = surfaceMaterial(u, "leg", relief, this.legUniforms);
    const legShadow = shadowMaterial(u, "leg", this.legUniforms);
    this.materials.push(legSkin, legShadow);
    const legs = new THREE.Mesh(this.legs, legSkin);
    legs.frustumCulled = false;
    legs.castShadow = true;
    legs.customDepthMaterial = legShadow;
    this.group.add(legs);
    this.feet = new THREE.InstancedMesh(base("foot"), plain, 600);
    this.joints = new THREE.InstancedMesh(base("joint"), plain, 600);
    for (const o of [this.feet, this.joints]) {
      o.count = 0;
      o.frustumCulled = false;
      this.group.add(o);
    }
  }

  /** Start again with an empty track, in a place's colours. */
  reset(rails: string, posts: string, calm: boolean) {
    this.uniforms.uCoat.value.set(rails).convertLinearToSRGB();
    this.legUniforms.uCoat.value.set(posts).convertLinearToSRGB();
    this.uniforms.uCalm.value = calm ? 1 : 0;
    this.seen = 0;
    this.farDone = 0;
    this.nextLeg = 10;
    this.legAt = [];
    this.legCount = 0;
    this.footCount = 0;
    this.far.geometry.instanceCount = 0;
    this.legs.instanceCount = 0;
    this.feet.count = 0;
    this.joints.count = 0;
  }

  /** Bring the drawing up to date with the track. now: seconds; d: where the train is. */
  update(track: Track, course: Course, d: number, now: number, instant = false) {
    if (track.n < this.seen) {
      // Rails were torn up.
      this.seen = track.n;
      this.farDone = Math.min(this.farDone, Math.floor((track.n - 1) / (FAR / DS)));
      while (this.legAt.length && this.legAt[this.legAt.length - 1].i >= track.n - 1) {
        const gone = this.legAt.pop();
        if (!gone) break;
        this.legCount = gone.first;
        this.footCount = gone.foot;
        this.nextLeg = gone.i;
      }
    }
    for (let i = this.seen; i < track.n; i++) this.born[i] = instant ? now - 9 : now;
    this.seen = track.n;

    // Far pieces, whole ones only; the near ones cover the end.
    const step = FAR / DS;
    const whole = Math.floor((track.n - 1) / step);
    if (whole !== this.far.geometry.instanceCount || this.farDone < whole) {
      const from = this.farDone;
      let count = 0;
      for (let k = from; k < Math.min(whole, this.far.room); k++) {
        const a = k * step;
        const b = a + step;
        const hidden =
          track.flag[a] & FLAG.AIR || track.flag[b] & FLAG.AIR || track.flag[a] & FLAG.OLD;
        this.far.write(k, track, a, hidden ? a : b, this.born[b] - 9, k);
        count++;
      }
      if (count) {
        this.far.buffer.clearUpdateRanges();
        this.far.buffer.addUpdateRange(from * FIELDS, count * FIELDS);
        this.far.buffer.needsUpdate = true;
      }
      this.farDone = Math.min(whole, this.far.room);
      this.far.geometry.instanceCount = this.farDone;
    }

    // Near pieces in a window round the train.
    const one = NEAR / DS;
    const last = Math.floor((track.n - 1) / one);
    const a0 = Math.max(0, Math.floor((d - NEAR_BACK) / FAR) * FAR);
    let a1 = Math.min(last, Math.ceil((d + NEAR_AHEAD) / FAR) * FAR);
    let n = 0;
    let w = 0;
    for (let k = a0; k < a1; k++) {
      const a = k * one;
      const b = a + one;
      if (track.flag[a] & FLAG.OLD && w < this.wood.room) {
        this.wood.write(w++, track, a, b, -99, k);
        continue;
      }
      if (track.flag[b] & FLAG.AIR || n >= this.near.room) continue;
      this.near.write(n++, track, a, b, this.born[b], k);
    }
    this.near.geometry.instanceCount = n;
    this.wood.geometry.instanceCount = w;
    this.near.buffer.needsUpdate = true;
    if (w) this.wood.buffer.needsUpdate = true;
    if (a1 === last) a1 = 99999;
    this.uniforms.uSkip.value.set(a0 / FAR, a1 / FAR);

    this.plant(track, course, now, instant);
  }

  /** Stand legs under new rails wherever there is a clear way down. */
  private plant(track: Track, course: Course, now: number, instant: boolean) {
    const from = this.legCount;
    const footFrom = this.footCount;
    const o = new THREE.Object3D();
    // Leave the last few metres until the rails there are settled.
    while (this.nextLeg < track.n - 6) {
      const i = this.nextLeg;
      this.nextLeg += LEG / DS;
      const keep = { i, first: this.legCount, n: 0, foot: this.footCount };
      this.legAt.push(keep);
      const f = track.flag[i];
      if (f & (FLAG.AIR | FLAG.OLD | FLAG.LOST | FLAG.STATION)) continue;
      const high = track.y[i] - track.base[i];
      if (high < 1.4 || track.uy[i] < -0.2) continue;
      const deep = course.place.water !== null && track.base[i] <= course.place.water + 0.05;
      const foot = deep ? (course.place.water ?? 0) : track.base[i];
      // From the spine, splayed to both sides.
      const rx = track.fy[i] * track.uz[i] - track.fz[i] * track.uy[i];
      const rz = track.fx[i] * track.uy[i] - track.fy[i] * track.ux[i];
      const m = Math.hypot(rx, rz) || 1;
      const px = track.x[i] - track.ux[i] * 0.6;
      const py = track.y[i] - track.uy[i] * 0.6;
      const pz = track.z[i] - track.uz[i] * 0.6;
      for (const side of high > 5 ? [-1, 1] : [0]) {
        if (this.legCount >= 1490 || this.footCount >= 595) break;
        const out = side * Math.min(4.2, 0.6 + high * 0.13);
        const fx = px + (rx / m) * out;
        const fz = pz + (rz / m) * out;
        const at = course.locate(fx, fz, track.s[i]);
        const fy = deep ? foot - 4 : course.floor(at.s, at.l);
        if (!this.clearWay(course, track, i, px, py, pz, fx, fy, fz)) continue;
        this.leg(fx, fy, fz, px, py, pz, instant ? now - 9 : now);
        keep.n++;
        if (!deep) {
          o.position.set(fx, fy, fz);
          o.rotation.set(0, 0, 0);
          o.scale.setScalar(1);
          o.updateMatrix();
          this.feet.setMatrixAt(this.footCount, o.matrix);
          this.joints.setMatrixAt(
            this.footCount,
            o.matrix.setPosition(
              px * 0.35 + fx * 0.65,
              py * 0.35 + fy * 0.65,
              pz * 0.35 + fz * 0.65,
            ),
          );
          this.footCount++;
        }
      }
      // A tie between tall legs.
      if (keep.n === 2 && high > 9 && this.legCount < 1490) {
        const d = this.legData;
        const a = (this.legCount - 2) * 8;
        const b = a + 8;
        for (let k = 0.3; k < 0.8 && this.legCount < 1490; k += Math.max(0.2, 7 / high)) {
          const q = (o2: number, c: number) => d[o2 + c] + (d[o2 + 3 + c] - d[o2 + c]) * k;
          this.leg(
            q(a, 0),
            q(a, 1),
            q(a, 2),
            q(b, 0),
            q(b, 1),
            q(b, 2),
            instant ? now - 9 : now + 0.15,
          );
          keep.n++;
        }
      }
    }
    if (this.legCount !== from || this.legs.instanceCount !== this.legCount) {
      this.legBuffer.needsUpdate = true;
      this.legs.instanceCount = this.legCount;
    }
    if (this.footCount !== footFrom || this.feet.count !== this.footCount) {
      this.feet.count = this.footCount;
      this.joints.count = this.footCount;
      this.feet.instanceMatrix.needsUpdate = true;
      this.joints.instanceMatrix.needsUpdate = true;
    }
  }

  private leg(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    born: number,
  ) {
    this.legData.set([ax, ay, az, bx, by, bz, born, this.legCount], this.legCount * 8);
    this.legCount++;
  }

  private clearWay(
    course: Course,
    track: Track,
    i: number,
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
  ): boolean {
    const L = Math.max(1, Math.hypot(ax - bx, ay - by, az - bz));
    for (let q = 2.5; q < L - 1; q += 2.5) {
      const k = q / L;
      const x = ax + (bx - ax) * k;
      const y = ay + (by - ay) * k;
      const z = az + (bz - az) * k;
      if (course.clear(x, y, z, track.s[i]) < 0.7) return false;
      // Not through rails already laid below.
      for (let j = Math.max(0, i - 260); j < i - 14; j += 5)
        if (
          Math.abs(track.x[j] - x) < 2.2 &&
          Math.abs(track.z[j] - z) < 2.2 &&
          y - track.y[j] > -1.5 &&
          y - track.y[j] < 3.2
        )
          return false;
    }
    return true;
  }

  dispose() {
    for (const m of this.materials) m.dispose();
    for (const p of [this.near, this.wood, this.far]) p.geometry.dispose();
    this.legs.dispose();
    this.feet.dispose();
    this.joints.dispose();
    this.group.removeFromParent();
  }
}
