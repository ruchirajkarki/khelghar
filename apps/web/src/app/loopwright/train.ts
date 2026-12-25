/** The cars, the driver's lever and mirror, and everyone aboard. */
import { DS, PEOPLE, type Track, TUNING } from "@khelghar/loopwright";
import * as THREE from "three";
import type { Assets, ModelSet, Rider3D } from "./assets";
import { type Feelings, Person } from "./person";

/** Things only the mirror and the outside cameras need to see, and things the mirror must not. */
export const LAYER_TRAIN = 1;

export class Train {
  readonly group = new THREE.Group();
  readonly cars: THREE.Group[] = [];
  readonly people: { who: number; person: Person; seat: THREE.Object3D }[] = [];
  readonly glass: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  readonly mirror = new THREE.Group();
  private lever: THREE.Mesh;
  private bars: THREE.Mesh[] = [];
  private skins = new Map<number, Promise<Person>>();
  private want: number[] = [];

  constructor(
    private common: ModelSet,
    private skin: THREE.Material,
    private assets: Assets,
    private env: { shadow: boolean },
  ) {
    const mesh = (n: string) => {
      const o = new THREE.Mesh(common.get(n), skin);
      o.castShadow = true;
      o.receiveShadow = true;
      o.layers.enable(LAYER_TRAIN);
      return o;
    };
    // A pane with rounded corners, to sit inside the frame.
    const pane = new THREE.Shape(
      Array.from({ length: 40 }, (_, i) => {
        const a = (i / 40) * Math.PI * 2;
        const round = (x: number) => Math.sign(x) * Math.abs(x) ** 0.4;
        return new THREE.Vector2(round(Math.cos(a)) * 0.5, round(Math.sin(a)) * 0.262);
      }),
    );
    const glass = new THREE.ShapeGeometry(pane);
    const at = glass.attributes.position;
    for (let i = 0; i < at.count; i++)
      glass.attributes.uv.setXY(i, at.getX(i) / 1.0 + 0.5, at.getY(i) / 0.524 + 0.5);
    for (let i = 0; i < 4; i++) {
      const c = new THREE.Group();
      const body = mesh(i ? "car" : "car-front");
      // Your own car is behind the mirror.
      if (!i) body.layers.disable(LAYER_TRAIN);
      c.add(body);
      const bar = mesh("lapbar");
      bar.position.set(0, 0.62, -0.32);
      c.add(bar);
      this.bars.push(bar);
      this.cars.push(c);
      this.group.add(c);
    }
    this.lever = mesh("lever");
    this.lever.position.set(0, 1.04, -1.1);
    this.cars[0].add(this.lever);
    const frame = mesh("mirror");
    frame.layers.disable(LAYER_TRAIN);
    this.glass = new THREE.Mesh(glass, new THREE.MeshBasicMaterial({ toneMapped: false }));
    this.glass.position.z = 0.012;
    this.mirror.add(frame, this.glass);
    this.mirror.position.set(0, 2.24, -1.2);
    this.cars[0].add(this.mirror);
  }

  /** Seat people: the first beside the driver, the rest behind. */
  async seat(who: number[], cars: number) {
    this.want = [...who];
    this.cars.forEach((c, i) => {
      c.visible = i < cars;
    });
    const made = await Promise.all(
      who.map((w) => {
        let p = this.skins.get(w);
        if (!p) {
          p = this.assets
            .rider(PEOPLE[w].id)
            .then(
              (r: Rider3D) => new Person(PEOPLE[w].id, r, this.common, this.skin, this.env.shadow),
            );
          this.skins.set(w, p);
          p.catch(() => this.skins.delete(w));
        }
        return p;
      }),
    );
    if (this.want.join() !== who.join()) return;
    for (const p of this.people) p.seat.removeFromParent();
    this.people.length = 0;
    who.forEach((w, i) => {
      const seat = new THREE.Object3D();
      const car = 1 + Math.floor(i / 2);
      seat.position.set(i % 2 ? 0.3 : -0.3, 0.6, 0.4);
      // An odd one out sits in the middle.
      if (i === who.length - 1 && i % 2 === 0) seat.position.x = 0;
      seat.add(made[i].root);
      made[i].reset();
      this.cars[Math.min(3, car)].add(seat);
      this.people.push({ who: w, person: made[i], seat });
    });
  }

  /** Put the cars on the rails at d. */
  place(track: Track, d: number) {
    for (let i = 0; i < this.cars.length; i++)
      setOn(this.cars[i], track, d - 1.2 - i * TUNING.carLength);
  }

  steer(x: number, y: number) {
    this.lever.rotation.set(y * 0.5, 0, -x * 0.5);
  }

  feel(f: Feelings, dt: number) {
    for (const p of this.people) p.person.update(f, dt);
  }

  dispose() {
    this.glass.geometry.dispose();
    this.glass.material.dispose();
    for (const p of this.skins.values()) void p.then((x) => x.dispose()).catch(() => {});
    this.group.removeFromParent();
  }
}

const M = new THREE.Matrix4();
const F = new THREE.Vector3();
const U = new THREE.Vector3();
const R = new THREE.Vector3();

/** Stand something on the rails, facing along them. Past the end it carries straight on. */
export function setOn(o: THREE.Object3D, t: Track, d: number) {
  const k = Math.max(0, d / DS);
  const a = Math.min(t.n - 2, Math.floor(k));
  const b = a + 1;
  const m = Math.min(1, k - a);
  const over = Math.max(0, k - (t.n - 1)) * DS;
  const mix = (f: Float64Array) => f[a] + (f[b] - f[a]) * m;
  F.set(mix(t.fx), mix(t.fy), mix(t.fz)).normalize();
  U.set(mix(t.ux), mix(t.uy), mix(t.uz));
  U.addScaledVector(F, -U.dot(F)).normalize();
  R.crossVectors(F, U);
  o.position.set(mix(t.x), mix(t.y), mix(t.z)).addScaledVector(F, over);
  M.makeBasis(R, U, F.negate());
  o.quaternion.setFromRotationMatrix(M);
}
