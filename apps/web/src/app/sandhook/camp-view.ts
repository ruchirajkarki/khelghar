/**
 * The oasis. It grows with what you bring home: each beast's iron builds one
 * thing, and the beast itself comes and lies in the sand near the water.
 */
import {
  BEASTS,
  Beast,
  type BeastId,
  Land,
  ORDER,
  type Progress,
  QUESTS,
  random,
  type V3,
  WORLD,
} from "@khelghar/sandhook";
import {
  type Box3,
  type BufferGeometry,
  CircleGeometry,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  Quaternion,
  RepeatWrapping,
  ShaderMaterial,
  Vector3,
} from "three";
import { AIR_HEAD, air } from "./air";
import { Creature } from "./creature";
import { LOOKS } from "./look";
import { Person } from "./person";
import { clothMaterial, type Shapes, shapesOf } from "./things";
import { skinned, type View } from "./view";

const MID = WORLD / 2;
/** Leaves to a palm. */
const FRONDS = 7;
const m = new Matrix4();
const q = new Quaternion();
const a = new Vector3();
const b = new Vector3();
const Y = new Vector3(0, 1, 0);
const one = new Vector3(1, 1, 1);

/** Things you can tap. */
export type Spot = "ride" | "boards" | "relics" | "daily";
export const SPOTS: Record<Spot, V3> = {
  ride: { x: MID + 13, y: 0, z: MID + 9 },
  boards: { x: MID + 4.5, y: 0, z: MID + 15 },
  relics: { x: MID - 7.5, y: 0, z: MID + 14 },
  daily: { x: MID + 17, y: 0, z: MID - 5 },
};

/** Where each freed beast likes to lie: angle round the water, and how far out. */
const BEDS: Record<BeastId, [angle: number, out: number, facing: number]> = {
  moller: [-0.55, 34, 2.4],
  kesh: [-1.45, 40, 1.2],
  tarrow: [-2.35, 36, 0.4],
  grindle: [2.75, 42, -0.5],
  wen: [2.0, 58, -1.0],
};

export class CampView {
  private view: View;
  private group = new Group();
  private beasts: { beast: Beast; creature: Creature }[] = [];
  private person: Person | null = null;
  private palms: {
    trunks: InstancedMesh;
    fronds: InstancedMesh;
    blades: InstancedMesh;
    trunk: Float32Array;
    frond: Float32Array;
  } | null = null;
  private fire: PointLight | null = null;
  private water: Mesh<CircleGeometry, ShaderMaterial> | null = null;
  private time = 0;
  /** Turned by hand. */
  turn = 0.55;
  private swing = 0.55;
  private land: Land | null = null;
  private progress: Progress;

  constructor(view: View, progress: Progress) {
    this.view = view;
    this.progress = progress;
  }

  async build(tell?: (x: number) => void) {
    const { view, progress } = this;
    const done = (id: string) => !!progress.best[id];
    await view.loadBasics();
    const [camp, skin, rider, riderSkin] = await Promise.all([
      shapesOf(view.assets, "camp"),
      view.assets.skin("camp"),
      view.assets.file("rider"),
      view.assets.skin("rider"),
    ]);
    const { shapes: stone, skin: stoneSkin } = await view.stones();
    const freed = ORDER.filter(done);
    await Promise.all(freed.map((id) => view.beastOf(id, true)));
    const land = new Land({ style: "camp", seed: 5 });
    this.land = land;
    await view.ground(land, LOOKS.camp, tell);
    const gear = view.gear as Shapes;
    const gearSkin = view.gearSkin as MeshStandardMaterial;
    const at = (x: number, z: number) => land.height(MID + x, MID + z);
    const put = (
      shapes: Shapes,
      material: MeshStandardMaterial,
      name: string,
      x: number,
      z: number,
      yaw = 0,
      size = 1,
      sink = 0,
    ) => {
      const g = shapes.get(name);
      if (!g) return null;
      const mesh = new Mesh(g, material);
      mesh.position.set(MID + x, at(x, z) - sink, MID + z);
      mesh.rotation.y = -yaw;
      mesh.scale.setScalar(size);
      // Small things on the ground needn't be drawn twice.
      mesh.castShadow =
        !/^(spike|bowl|comb|lens|bell|flute|spur|tooth|tile|chime|eyelash|jar|cairn)$/.test(name);
      mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    };

    // Water: a pool to begin with, a lake once the desert has woken.
    const lake = progress.ended;
    const water = new Mesh(new CircleGeometry(lake ? 27 : 13, 56), waterMaterial());
    water.rotation.x = -Math.PI / 2;
    water.position.set(MID, land.height(MID, MID) + (lake ? 2.15 : 1.15), MID);
    water.renderOrder = 5;
    this.water = water;
    this.group.add(water);

    put(camp, skin, "tent", -3, 21, 1.5);
    put(camp, skin, "fire", 5, 21.5, 0, 1);
    put(camp, skin, "rack", 4.5, 15, 0.2);
    for (const [x, z, k] of [
      [-6.5, 17.5, 1],
      [-7.1, 18.2, 0.8],
      [0.8, 17, 0.9],
    ])
      put(camp, skin, "jar", x, z, x, k);
    // More tents and more people as word gets round.
    const count = Object.keys(progress.best).length;
    if (count >= 2) put(camp, skin, "tent_b", 12.5, 23, 2.2);
    if (count >= 4) put(camp, skin, "tent_b", -15, 17, 0.9);
    if (count >= 6) put(camp, skin, "tent_b", -21, 6, 0.2);
    if (count >= 8) put(camp, skin, "tent_b", 21, 15, 2.7);
    // What the iron became.
    if (done("moller")) put(camp, skin, "well", 11, 13, 0.4);
    if (done("kesh")) put(camp, skin, "forge", -12, 11.5, -0.6);
    if (done("tarrow")) {
      for (let i = 0; i < 9; i++) {
        const t = 0.35 + i * 0.32;
        put(camp, skin, "lantern", Math.cos(t) * 16.5, Math.sin(t) * 16.5, t + Math.PI);
      }
    }
    if (done("grindle"))
      for (let i = 0; i < 4; i++)
        put(
          stone,
          stoneSkin,
          "wall",
          -34 + Math.abs(i - 1.5) * 2,
          -16 + i * 12.5,
          Math.PI / 2,
          1.05,
          1.5,
        );
    if (done("wen")) put(camp, skin, "harp", 17, 6, 0.9, 1.15);
    if (done("sleeper")) put(gear, gearSkin, "great", 0, -34, 0.4, 0.75, 3)?.rotateZ(1.22);
    // A stack of the smaller iron, waiting its turn.
    const spikes = Math.min(7, 1 + progress.scrap + count);
    for (let i = 0; i < spikes; i++) {
      const s = put(
        gear,
        gearSkin,
        "spike",
        -10.5 + (i % 5) * 0.32,
        14.2 + Math.floor(i / 5) * 0.2,
        0.2 + (i % 3) * 0.14,
        1,
      );
      s?.rotateZ(1.5);
      s?.position.setY(at(-10.5, 14.2) + 0.12 + Math.floor(i / 5) * 0.22);
    }
    // Boards on the rack, relics on a cloth.
    ["plank", "keel", "feather", "runner"].forEach((id, i) => {
      const need = [0, 2, 5, 8][i];
      if (progress.relics.length < need) return;
      const s = put(gear, gearSkin, id, 3.5 + i * 0.68, 15.1, 0.2);
      s?.rotateZ(1.42);
      s?.position.setY(at(4.5, 15) + 0.92);
    });
    progress.relics.forEach((id, i) => {
      const s = put(
        gear,
        gearSkin,
        id,
        -8.6 + (i % 5) * 0.52,
        13.6 + Math.floor(i / 5) * 0.6,
        i,
        1.3,
      );
      s?.position.setY(at(-7.5, 14) + 0.22);
    });
    const rug = new Mesh(new PlaneGeometry(3.4, 2.1, 1, 1), clothMaterial("#26656a", "#ecd9a0"));
    rug.rotation.set(-Math.PI / 2, 0, 0.1);
    rug.position.set(MID - 7.5, at(-7.5, 14) + 0.05, MID + 14);
    rug.receiveShadow = true;
    this.group.add(rug);
    // The way out: a gap between two poles with flags.
    for (const z of [6.6, 11.4]) {
      put(gear, gearSkin, "pole", 13.6, z, z, 1.1);
      const flag = new Mesh(
        new PlaneGeometry(1.7, 0.72, 10, 3).translate(0.85, 0, 0),
        clothMaterial("#b7392b", "#f0d9a0"),
      );
      flag.position.set(MID + 13.7, at(13.6, z) + 3.9, MID + z);
      flag.rotation.y = -0.5;
      this.group.add(flag);
    }
    put(gear, gearSkin, "cairn", 17, -5, 0, 1.2);

    // Palms, thicker each time you come home.
    const r = random(77);
    const palms = 5 + Math.min(5, count) + (progress.ended ? 4 : 0);
    const trunks = new InstancedMesh(camp.get("palm") as never, skin, palms);
    const fronds = new InstancedMesh(camp.get("frond") as never, skin, palms * FRONDS);
    let k = 0;
    for (let i = 0; i < palms; i++) {
      const t = i * 2.399 + 3.4;
      const d = (progress.ended ? 29 : 15) + r() * 6;
      // Never between you and the fire.
      const shy = Math.cos(t - 1.05) > 0.62 ? Math.PI : 0;
      const x = Math.cos(t + shy) * d;
      const z = Math.sin(t + shy) * d;
      const size = 0.75 + r() * 0.5;
      const yaw = r() * 6;
      a.set(MID + x, 0, MID + z);
      a.y = land.height(a.x, a.z);
      q.setFromAxisAngle(Y, yaw);
      m.compose(a, q, b.setScalar(size));
      trunks.setMatrixAt(i, m);
      const crown = new Vector3(1.35, 6.6, 0.1).applyMatrix4(m);
      for (let j = 0; j < FRONDS; j++) {
        q.setFromAxisAngle(Y, (j / FRONDS) * Math.PI * 2 + yaw + (j % 2) * 0.2);
        const droop = new Quaternion().setFromAxisAngle(b.set(0, 0, 1), 0.25 - (j % 3) * 0.3);
        m.compose(crown, q.multiply(droop), b.setScalar(size * (0.95 + r() * 0.25)));
        fronds.setMatrixAt(k++, m);
      }
    }
    // Leaves throw the shadow of a plain blade; nobody can count leaflets in it.
    const blades = new InstancedMesh(blade(fronds.geometry), unseen, palms * FRONDS);
    blades.instanceMatrix = fronds.instanceMatrix;
    trunks.castShadow = blades.castShadow = true;
    for (const o of [trunks, fronds, blades]) o.frustumCulled = false;
    this.group.add(trunks, fronds, blades);
    this.palms = {
      trunks,
      fronds,
      blades,
      trunk: trunks.instanceMatrix.array.slice() as Float32Array,
      frond: fronds.instanceMatrix.array.slice() as Float32Array,
    };

    // Your friends.
    for (const id of freed) {
      const got = await view.beastOf(id, true);
      const [t, out, face] = BEDS[id];
      const beast = new Beast(
        { ...BEASTS[id], spikes: [], float: BEASTS[id].float - 0.9 },
        random(id.length * 31),
      );
      beast.put(land, MID + Math.cos(t) * out, MID + Math.sin(t) * out, face, 0);
      beast.mood = "free";
      const creature = new Creature(got.source, got.material, id);
      // Too far off for the shadow map, which stays close round the camp.
      creature.mesh.castShadow = out < 35;
      this.beasts.push({ beast, creature });
      this.group.add(creature.mesh);
    }
    // You, by the fire.
    const person = new Person(skinned(rider.scene), riderSkin);
    const px = MID + 6.6;
    const pz = MID + 22.6;
    person.root.makeRotationY(2.3).setPosition(px, land.height(px, pz), pz);
    const p = person.now;
    p.hips.set(0, 0.2, 0);
    p.footR.set(0.5, 0, 0.22);
    p.footL.set(0.42, 0, -0.24);
    p.handR.set(0.42, 0.52, 0.2);
    p.handL.set(0.4, 0.5, -0.2);
    p.chest.set(0, 0, 0.3);
    p.head.set(0, 0, -0.2);
    person.apply();
    this.person = person;
    this.group.add(person.mesh);
    if (view.rider) {
      view.rider.person.mesh.visible = false;
      view.rider.board.visible = false;
    }
    view.scarf.mesh.visible = false;
    this.fire = new PointLight(new Color("#ff8a3c"), 26, 22, 1.8);
    this.fire.position.set(MID + 5, at(5, 21.5) + 0.9, MID + 21.5);
    this.group.add(this.fire);
    view.scene.add(this.group);
    for (const s of Object.values(SPOTS)) s.y = land.height(s.x, s.z) + 2.4;
    view.cut();
  }

  frame(dt: number) {
    const { view, land } = this;
    if (!land) return;
    this.time += dt;
    air.uTime.value = this.time;
    for (const { beast, creature } of this.beasts) {
      beast.breath += dt;
      beast.puff = 1;
      creature.pose(beast, dt * 0.25, view.camera.position, 1, this.time);
    }
    if (this.fire)
      this.fire.intensity = 24 + Math.sin(this.time * 11) * 4 + Math.sin(this.time * 23.7) * 3;
    if (Math.random() < dt * 7) {
      const f = this.fire?.position;
      if (f) view.grains.spark(1, f, 0.9, 0.035);
    }
    this.swing += (this.turn - this.swing) * (1 - Math.exp(-dt * 4));
    const t = this.swing + (view.reduced ? 0 : Math.sin(this.time * 0.09) * 0.07);
    const out = view.portrait ? 47 : 37;
    const cam = view.camera;
    cam.position.set(MID + 1 + Math.cos(t + 0.55) * out, 0, MID + 4 + Math.sin(t + 0.55) * out);
    cam.position.y = Math.max(
      land.height(cam.position.x, cam.position.z) + 1.8,
      land.height(MID, MID) + (view.portrait ? 11.5 : 8.6),
    );
    cam.up.set(0, 1, 0);
    cam.lookAt(MID + 0.5, land.height(MID, MID) + (view.portrait ? 1.2 : 2.6), MID + 5);
    const fov = view.portrait ? 62 : 46;
    if (cam.fov !== fov) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
    this.thin();
    view.renderer.toneMappingExposure = LOOKS.camp.exposure;
    view.draw(land, MID + 2, land.height(MID, MID), MID + 8, dt);
  }

  /** Only the palms in the picture, or close to its edge, are drawn. */
  private thin() {
    const { palms, view } = this;
    if (!palms) return;
    const cam = view.camera;
    const look = cam.getWorldDirection(a);
    const flat = Math.hypot(look.x, look.z);
    const half = view.half + 0.12;
    let n = 0;
    for (let i = 0; i * 16 < palms.trunk.length; i++) {
      const x = palms.trunk[i * 16 + 12] - cam.position.x;
      const z = palms.trunk[i * 16 + 14] - cam.position.z;
      const far = Math.hypot(x, z);
      const off = Math.acos(Math.min(1, (x * look.x + z * look.z) / (far * flat)));
      if (off > half + 5 / Math.max(8, far)) continue;
      palms.trunks.instanceMatrix.array.set(palms.trunk.subarray(i * 16, i * 16 + 16), n * 16);
      palms.fronds.instanceMatrix.array.set(
        palms.frond.subarray(i * 16 * FRONDS, (i + 1) * 16 * FRONDS),
        n * 16 * FRONDS,
      );
      n++;
    }
    for (const { beast, creature } of this.beasts) {
      const middle = beast.spine(b, beast.shape.length / 2);
      const x = middle.x - cam.position.x;
      const z = middle.z - cam.position.z;
      const far = Math.hypot(x, z);
      const off = Math.acos(Math.min(1, (x * look.x + z * look.z) / (far * flat)));
      creature.mesh.visible = off < half + Math.atan(24 / Math.max(8, far));
    }
    palms.trunks.count = n;
    palms.fronds.count = palms.blades.count = n * FRONDS;
    palms.trunks.instanceMatrix.needsUpdate = palms.fronds.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.view.scene.remove(this.group);
    for (const c of this.beasts) c.creature.dispose();
    this.person?.dispose();
    this.palms?.blades.geometry.dispose();
    this.water?.geometry.dispose();
    this.water?.material.dispose();
    this.group.traverse(
      (o) => (o as InstancedMesh).isInstancedMesh && (o as InstancedMesh).dispose(),
    );
    const { rider } = this.view;
    if (rider) {
      rider.person.mesh.visible = true;
      rider.board.visible = true;
    }
    this.view.scarf.mesh.visible = true;
  }
}

/** Seen only by the sun. */
const unseen = new MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: DoubleSide });

/** The outline of a leaf as a strip of a few flat pieces along its length. */
function blade(leaf: BufferGeometry): BufferGeometry {
  const at = leaf.getAttribute("position");
  leaf.computeBoundingBox();
  const { min, max } = leaf.boundingBox as Box3;
  const g = new PlaneGeometry(1, 2, 6, 1);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = min.x + (p.getX(i) + 0.5) * (max.x - min.x);
    const reach = (max.x - min.x) / 11;
    let y = 0;
    let n = 0;
    let wide = 0;
    for (let k = 0; k < at.count; k++) {
      if (Math.abs(at.getX(k) - x) > reach) continue;
      y += at.getY(k);
      wide = Math.max(wide, Math.abs(at.getZ(k)));
      n++;
    }
    p.setXYZ(i, x, n ? y / n : 0, Math.sign(p.getY(i)) * wide * 0.72);
  }
  return g;
}

/** Still water: the sky in it, a warm streak under the sun, clear at the edge. */
export function waterMaterial() {
  return new ShaderMaterial({
    transparent: true,
    uniforms: { ...air },
    vertexShader: `varying vec3 vAt; varying vec2 vUv; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vAt = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying vec3 vAt; varying vec2 vUv; uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uSunLight; ${AIR_HEAD}
      float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float nn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      float wave(vec2 p){ return nn(p * 1.3 + uTime * 0.35) + nn(p * 2.9 - uTime * 0.5) * 0.5 + nn(p * 7.0 + uTime * 0.9) * 0.18; }
      void main(){
        vec2 p = vAt.xz; float e = 0.08;
        float w0 = wave(p);
        vec3 n = normalize(vec3((w0 - wave(p + vec2(e, 0.0))) * 0.42, 1.0, (w0 - wave(p + vec2(0.0, e))) * 0.42));
        vec3 look = normalize(vAt - cameraPosition);
        vec3 r = reflect(look, n); r.y = abs(r.y);
        vec3 sky = mix(uLow, uMid, smoothstep(0.0, 0.3, r.y)); sky = mix(sky, uTop, smoothstep(0.2, 0.9, r.y));
        float s = max(dot(r, uSun), 0.0);
        sky += uGlow * pow(s, 24.0) * 0.8 + uSunLight * pow(s, 700.0) * 14.0;
        float f = 0.06 + 0.94 * pow(1.0 - max(dot(-look, n), 0.0), 5.0);
        float edge = 1.0 - length(vUv * 2.0 - 1.0);
        vec3 deep = mix(vec3(0.16, 0.34, 0.30), vec3(0.03, 0.14, 0.16), smoothstep(0.0, 0.5, edge));
        vec3 col = mix(deep, sky, clamp(f + 0.12, 0.0, 1.0));
        gl_FragColor = vec4(throughAir(col, vAt, cameraPosition), smoothstep(0.0, 0.16, edge) * 0.55 + 0.4 * smoothstep(0.03, 0.3, edge));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export const builtBy = (id: string) => QUESTS.find((x) => x.id === id)?.builds;
void RepeatWrapping;
void one;
