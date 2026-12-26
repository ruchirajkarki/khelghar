/** One place, drawn: what stands in it, what's underfoot, and the machinery the rules drive. */
import { type Fight, PLACES, type PlaceId, POUR, SIGNAL } from "@khelghar/scrapheart";
import * as THREE from "three";
import type { Assets } from "./assets";
import { beltMaterial, groundMaterial, moltenMaterial, seaMaterial } from "./ground";
import type { JunkBatch, Look } from "./junk-view";
import { type Item, layout, MOODS, type Mood } from "./layouts";

const e = new THREE.Euler();
const q = new THREE.Quaternion();
const LIT: Look = { glow: 1, heat: 0, worn: 0.25 };
const DULL: Look = { glow: 0, heat: 0, worn: 0.35 };
const TRAIN = 24;

export class PlaceView {
  group = new THREE.Group();
  mood: Mood;
  private items: { it: Item; q: THREE.Quaternion }[];
  private floor: THREE.Mesh | null = null;
  private belts: { mat: THREE.MeshStandardMaterial; v: number }[] = [];
  private molten: THREE.ShaderMaterial | null = null;
  private sea: THREE.MeshStandardMaterial | null = null;
  private bed: THREE.MeshStandardMaterial | null = null;
  private cable: THREE.Mesh | null = null;
  private things: { dispose(): void }[] = [];

  constructor(
    public id: PlaceId,
    private assets: Assets,
    far: number,
  ) {
    this.mood = MOODS[id];
    let n = 0;
    this.items = layout(id)
      .filter(
        (it) =>
          it.batch !== "heaps" || Math.hypot(it.x, it.z) < 24 || ((n += far) >= 1 && (n -= 1) >= 0),
      )
      .map((it) => ({
        it,
        q: new THREE.Quaternion().setFromEuler(e.set(it.pitch ?? 0, it.yaw, 0, "YXZ")),
      }));
  }

  private keep<T extends { dispose(): void }>(x: T): T {
    this.things.push(x);
    return x;
  }

  async build() {
    const place = PLACES[this.id];
    const [c, n] = await Promise.all([
      this.assets.texture(`ground-${this.mood.ground}-c`, true),
      this.assets.texture(`ground-${this.mood.ground}-n`, true),
    ]);
    const mat = this.keep(groundMaterial(c, n, this.mood));
    const big = place.open
      ? this.keep(new THREE.PlaneGeometry(place.hx * 2 + 0.1, place.hz * 2 + 0.2))
      : this.keep(new THREE.CircleGeometry(75, 48));
    this.floor = new THREE.Mesh(big.rotateX(-Math.PI / 2), mat);
    this.floor.receiveShadow = true;
    this.group.add(this.floor);

    if (place.open) {
      // The ground rushing by underneath.
      const mood = { ...this.mood, ground: "mud", wet: 0.1, groundTint: 0x55565c };
      const [bc, bn] = await Promise.all([
        this.assets.texture("ground-mud-c", true),
        this.assets.texture("ground-mud-n", true),
      ]);
      this.bed = this.keep(groundMaterial(bc, bn, mood));
      const bed = new THREE.Mesh(
        this.keep(new THREE.PlaneGeometry(160, 160).rotateX(-Math.PI / 2)),
        this.bed,
      );
      bed.position.y = -1.75;
      this.group.add(bed);
    }
    for (const b of place.belts ?? []) {
      const m = this.keep(beltMaterial(b.vx));
      m.map!.repeat.set((b.hx * 2) / 2.4, (b.hz * 2) / 3.4);
      this.keep(m.map!);
      const strip = new THREE.Mesh(
        this.keep(new THREE.PlaneGeometry(b.hx * 2 + 5, b.hz * 2).rotateX(-Math.PI / 2)),
        m,
      );
      strip.position.set(b.x, 0.035, b.z);
      strip.receiveShadow = true;
      this.belts.push({ mat: m, v: b.vx });
      this.group.add(strip);
    }
    if (place.pour) {
      this.molten = this.keep(moltenMaterial());
      const strip = new THREE.Mesh(
        this.keep(
          new THREE.PlaneGeometry(place.pour.hx * 2.5, place.pour.hz * 2, 1, 1).rotateX(
            -Math.PI / 2,
          ),
        ),
        this.molten,
      );
      strip.position.set(place.pour.x, 0.04, place.pour.z);
      strip.renderOrder = 2;
      this.group.add(strip);
    }
    if (place.tide) {
      this.sea = this.keep(seaMaterial());
      const w = new THREE.Mesh(
        this.keep(new THREE.PlaneGeometry(170, 110).rotateX(-Math.PI / 2)),
        this.sea,
      );
      w.position.set(0, 0.09, 50);
      w.renderOrder = 1;
      this.group.add(w);
    }
    if (place.crane) {
      this.cable = new THREE.Mesh(
        this.keep(new THREE.CylinderGeometry(0.05, 0.05, 1, 6)),
        this.keep(
          new THREE.MeshStandardMaterial({ color: 0x1c1a19, roughness: 0.7, metalness: 0.5 }),
        ),
      );
      this.group.add(this.cable);
    }
  }

  /** Everything that stands here, put in with the rest of the junk. */
  draw(g: Fight, time: number, batch: Record<Item["batch"], JunkBatch>) {
    for (const { it, q: turn } of this.items) {
      let z = it.z;
      if (it.passing) z = ((((it.z + time * TRAIN + 60) % 120) + 120) % 120) - 60;
      put.x = it.x;
      put.y = it.y;
      put.z = z;
      // Junk here is the light version. A car or a bus only comes in one, from the foes' own atlas.
      const light = it.batch === "junk" && batch.junk.has(`${it.name}~`);
      const from = it.batch === "junk" && !light ? "special" : it.batch;
      batch[from].put(
        light ? `${it.name}~` : it.name,
        put,
        turn,
        it.lit ? LIT : DULL,
        it.tint,
        it.s[0],
        it.s[1],
        it.s[2],
      );
    }
    const d = g.devices;
    const s = batch.scenery;
    const place = g.place;
    if (place.press) {
      const drop = d.press.y;
      const shake = d.press.warn > 0 && d.press.shut <= 0 ? Math.sin(time * 60) * 0.02 : 0;
      put.x = place.press.x + shake;
      put.y = 3.55 - drop * 3.15 - Math.min(0.25, d.press.warn * 0.25) * (d.press.shut > 0 ? 0 : 1);
      put.z = place.press.z;
      s.put("press_head", put, NONE, DULL, 0);
    }
    if (place.crane) {
      const c = d.crane;
      const y = c.t > 0 ? 6 - 2.7 * Math.sin(Math.min(1, (1.5 - c.t) / 1.1) * Math.PI * 0.5) : 5.2;
      put.x = c.x;
      put.z = c.z;
      put.y = y;
      s.put("liftmagnet", put, NONE, c.t > 0 ? LIT : DULL, 0);
      if (this.cable) {
        this.cable.position.set(c.x, y + 1.7 + 9, c.z);
        this.cable.scale.y = 18;
      }
    }
    if (place.signals && d.signal.live) {
      put.x = 0;
      put.y = -0.35;
      put.z = d.signal.z;
      s.put("gantry", put, NONE, LIT, 0);
    }
    if (place.open) {
      for (let i = 0; i < 34; i++) {
        put.x = -9.4;
        put.y = -1.55;
        put.z = -34 + i * 2 + ((time * TRAIN) % 2);
        s.put("rail", put, NONE, DULL, 0);
      }
    }
    if (this.molten) {
      const u = this.molten.uniforms;
      u.uTime.value = time;
      const flow = d.pour.flow;
      u.uFlow.value =
        flow > 0 ? Math.min(1, (POUR.flow - flow) * 1.6) * Math.min(1, flow * 1.6) : 0;
      u.uWarn.value = flow <= 0 && d.pour.t > POUR.every - POUR.warn ? 1 : 0;
    }
    if (this.sea) {
      const u = this.sea.userData.uniforms;
      u.uTime.value = time;
      u.uEdge.value = d.wave.z - 1.5 + Math.sin(time * 0.8) * 0.7;
    }
    if (this.bed) this.bed.userData.shift.value = -time * TRAIN;
    for (const b of this.belts) b.mat.map!.offset.x = -((time * b.v) / 2.4) % 1;
  }

  /** The signal bridge is coming: how close, 0 to 1. */
  warning(g: Fight) {
    const s = g.devices.signal;
    return g.place.signals && !s.live && s.t < SIGNAL.warn ? 1 - s.t / SIGNAL.warn : 0;
  }

  dispose() {
    for (const t of this.things) t.dispose();
    this.group.removeFromParent();
  }
}
const NONE = q.clone();
const put = { x: 0, y: 0, z: 0 };
