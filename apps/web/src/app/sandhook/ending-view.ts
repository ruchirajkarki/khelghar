/** The last picture: the desert opens its eye, looks at you, and lies down again. */
import { CELL, GRID, Land, WORLD } from "@khelghar/sandhook";
import {
  CircleGeometry,
  Group,
  Matrix4,
  Mesh,
  type MeshStandardMaterial,
  Quaternion,
  Vector3,
} from "three";
import { air } from "./air";
import { plain } from "./assets";
import { waterMaterial } from "./camp-view";
import { LOOKS } from "./look";
import { Person } from "./person";
import { skinned, type View } from "./view";

const X = WORLD / 2;
const Z = WORLD / 2;
const LAKE = { x: X + 50, z: Z + 34 };
const X_AXIS = new Vector3(1, 0, 0);
const a = new Vector3();
const b = new Vector3();
const c = new Vector3();
const d = new Vector3();
const m = new Matrix4();
const q = new Quaternion();

/** Seconds, and what is said then. */
export const LINES: readonly [at: number, text: string][] = [
  [3.2, "It was never a desert."],
  [8.2, "It had been lying very still, because it hurt to move."],
  [14.2, "It looks at you for a long time."],
  [20.4, "Then it lies down again, more comfortably."],
  [26, "Where its shoulder was, there is water."],
];
const LENGTH = 33;

const ease = (t: number) => t * t * (3 - 2 * t);
const part = (t: number, from: number, to: number) =>
  ease(Math.max(0, Math.min(1, (t - from) / (to - from))));

export class EndingView {
  time = 0;
  over = false;
  private done = false;
  private view: View;
  private group = new Group();
  private land: Land | null = null;
  private head: Mesh | null = null;
  private lids: Mesh[] = [];
  private person: Person | null = null;
  private lake: Mesh | null = null;

  constructor(view: View) {
    this.view = view;
  }

  async build(tell: (x: number) => void) {
    const { view } = this;
    await view.loadBasics();
    const [file, skin, rider, riderSkin] = await Promise.all([
      view.assets.file("sleeper"),
      view.assets.skin("sleeper"),
      view.assets.file("rider"),
      view.assets.skin("rider"),
    ]);
    const land = new Land({ style: "sleeper", seed: 113, tall: 0.55 });
    // A hollow for the water to find.
    for (let j = 0; j < GRID; j++) {
      for (let i = 0; i < GRID; i++) {
        const d = Math.hypot(i * CELL - LAKE.x, j * CELL - LAKE.z);
        if (d < 46) land.grid[j * GRID + i] -= 7 * (1 - d / 46) ** 0.8;
      }
    }
    this.land = land;
    await view.ground(land, LOOKS.gold, tell);
    const add = (name: string) => {
      const node = file.scene.getObjectByName(name);
      if (!node) throw new Error(`The sleeper has no ${name}`);
      const mesh = new Mesh(plain(node), skin as MeshStandardMaterial);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return mesh;
    };
    this.head = add("head");
    this.lids = [add("lid_top"), add("lid_low")];
    // You, standing on the sand in front of it.
    const person = new Person(skinned(rider.scene), riderSkin);
    const p = person.now;
    p.hips.set(0, 0.93, 0);
    p.footR.set(0.08, 0, 0.13);
    p.footL.set(-0.08, 0, -0.13);
    p.handR.set(0.05, 0.86, 0.32);
    p.handL.set(0.05, 0.86, -0.32);
    p.head.set(0, 0, -0.32);
    this.person = person;
    this.group.add(person.mesh);
    this.lake = new Mesh(new CircleGeometry(46, 56), waterMaterial());
    this.lake.rotation.x = -Math.PI / 2;
    this.lake.visible = false;
    this.group.add(this.lake);
    if (view.rider) {
      view.rider.person.mesh.visible = false;
      view.rider.board.visible = false;
    }
    view.scene.add(this.group);
    view.cut();
  }

  get line(): string {
    let s = "";
    for (const [at, text] of LINES) if (this.time >= at && this.time < at + 4.8) s = text;
    return s;
  }

  frame(dt: number) {
    const { view, land, head, person } = this;
    if (!land || !head || !person) return;
    this.time += dt;
    const t = this.time;
    air.uTime.value = t;
    const ground = land.height(X, Z);
    // It comes up through the sand, and later sinks back.
    const up = part(t, 0.4, 7) * (1 - part(t, 20, 28) * 0.55);
    const breath = Math.sin(t * 0.8) * 0.18;
    head.position.set(X, ground - 21 + up * 19 + breath, Z);
    head.rotation.set(0, 0, 0.03 * Math.sin(t * 0.3));
    const open =
      part(t, 7.4, 11.5) *
      (1 - part(t, 18.6, 21.5)) *
      (1 - 0.9 * Math.max(0, Math.sin(Math.min(Math.PI, Math.max(0, (t - 15.4) * 5)))));
    // The lids turn about the middle of the eye, which the model keeps at (0, 9, 11.2).
    for (const [i, lid] of this.lids.entries()) {
      const angle = i === 0 ? (1 - open) * 0.5 : -(1 - open) * 0.32;
      q.setFromAxisAngle(X_AXIS, angle);
      a.set(0, 9, 11.2);
      b.copy(a).applyQuaternion(q);
      lid.quaternion.copy(q);
      lid.position.copy(head.position).add(a).sub(b);
    }
    const px = X - 3;
    const pz = Z + 34;
    const py = land.height(px, pz);
    m.makeRotationY(Math.PI / 2 + 0.05).setPosition(px, py, pz);
    person.root.copy(m);
    person.apply();
    if (dt > 0 && t < 26) {
      const busy =
        part(t, 0.3, 2) * (1 - part(t, 7, 10)) + part(t, 19.5, 21) * (1 - part(t, 26, 28));
      for (let i = 0; i < 6; i++) {
        if (Math.random() > busy) continue;
        const k = Math.random() * 6.3;
        c.set(X + Math.cos(k) * 26, 0, Z + Math.sin(k) * 15);
        c.y = land.height(c.x, c.z) + 1;
        view.grains.puff(1, c, Math.cos(k) * 3, 2, Math.sin(k) * 3, 3, 5, 0.42, 3);
        // Sand pours off it as it rises.
        c.set(
          X + (Math.random() - 0.5) * 34,
          head.position.y + 9 + Math.random() * 8,
          Z + 6 + Math.random() * 6,
        );
        view.grains.throw(3, c, 0, -2, 2.5, 2, 0.5, 1.6);
      }
      if (busy > 0.4) view.shake(0.025);
    }
    if (this.lake) {
      const fill = part(t, 25, 31);
      this.lake.visible = fill > 0;
      this.lake.scale.setScalar(1);
      this.lake.position.set(LAKE.x, land.height(LAKE.x, LAKE.z) + fill * 4.4, LAKE.z);
    }
    // Camera: low behind you as it rises, in to the eye, then away over the dunes.
    const cam = view.camera;
    const tall = view.portrait ? 1.35 : 1;
    const near = part(t, 6.5, 13);
    const away = part(t, 19, 31);
    a.set(px + 1.7, py + 1.9, pz + 7.5 * tall);
    b.set(X + 5, head.position.y + 9, Z + 11.2 + 15 * tall);
    d.set(X + 66 * tall, ground + 40 * tall, Z + 96 * tall);
    a.lerp(b, near).lerp(d, away);
    cam.position.copy(a);
    cam.position.y = Math.max(cam.position.y, land.height(a.x, a.z) + 1.4);
    b.set(X, ground + 3 + up * 5, Z + 8);
    c.set(X, head.position.y + 9, Z + 11.2);
    d.set(X + 18, ground, Z + 14);
    b.lerp(c, near).lerp(d, away);
    cam.up.set(0, 1, 0);
    cam.lookAt(b);
    const fov = view.portrait ? 62 : 46;
    if (cam.fov !== fov) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    view.draw(land, X, ground, Z + 12, dt);
    if (t > LENGTH && !this.done) {
      this.done = true;
      this.over = true;
    }
  }

  dispose() {
    const { view } = this;
    view.scene.remove(this.group);
    this.person?.dispose();
    this.head?.geometry.dispose();
    for (const l of this.lids) l.geometry.dispose();
    if (this.lake) {
      this.lake.geometry.dispose();
      (this.lake.material as MeshStandardMaterial).dispose();
    }
    if (view.rider) {
      view.rider.person.mesh.visible = true;
      view.rider.board.visible = true;
    }
  }
}
