/** Builds a place from its course: ground, water, everything standing on it, and what moves. */
import { type Course, makeRng, type PlaceId, type Prop } from "@khelghar/loopwright";
import * as THREE from "three";
import type { ModelSet } from "./assets";
import type { Quality } from "./quality";

export interface Mover {
  mesh: THREE.Object3D;
  /** t: seconds; d: how far along the course the train is. */
  move?: (t: number, s: number, dt: number) => void;
}

const CHUNK = 80;
/** Kinds with more than one model, or whose model has another name. */
const VARIANTS: Record<string, string[]> = {
  terrace: ["terrace-a", "terrace-b", "terrace-c"],
  hut: ["hut-a", "hut-b", "hut-c", "hut-d"],
  balloon: ["balloon-a", "balloon-b", "balloon-c"],
  buzzards: [],
  geese: [],
  gulls: [],
  cloudbank: [],
  spout: [],
  locomotive: [],
  palmette: [],
  gear: [],
  kite: [],
};

export class Merger {
  private parts: { g: THREE.BufferGeometry; m: THREE.Matrix4; tone: number }[] = [];
  add(g: THREE.BufferGeometry | undefined, m: THREE.Matrix4, tone = 1) {
    if (g) this.parts.push({ g, m, tone });
  }
  get empty() {
    return this.parts.length === 0;
  }
  build(): THREE.BufferGeometry | null {
    let nv = 0;
    let ni = 0;
    for (const { g } of this.parts) {
      nv += g.attributes.position.count;
      ni += g.index?.count ?? 0;
    }
    if (!nv) return null;
    const pos = new Float32Array(nv * 3);
    const nor = new Int8Array(nv * 4);
    const uv = new Float32Array(nv * 2);
    const tint = new Uint8Array(nv * 4);
    const mat = new Uint8Array(nv * 4);
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let v = 0;
    let k = 0;
    const p = new THREE.Vector3();
    const nm = new THREE.Matrix3();
    for (const { g, m, tone } of this.parts) {
      const { position, normal, uv: tile, aTint, aMat } = g.attributes;
      nm.getNormalMatrix(m);
      const flip = m.determinant() < 0;
      for (let i = 0; i < position.count; i++) {
        p.fromBufferAttribute(position, i).applyMatrix4(m);
        pos[(v + i) * 3] = p.x;
        pos[(v + i) * 3 + 1] = p.y;
        pos[(v + i) * 3 + 2] = p.z;
        p.fromBufferAttribute(normal, i).applyMatrix3(nm).normalize();
        nor[(v + i) * 4] = p.x * 127;
        nor[(v + i) * 4 + 1] = p.y * 127;
        nor[(v + i) * 4 + 2] = p.z * 127;
        uv[(v + i) * 2] = tile.getX(i);
        uv[(v + i) * 2 + 1] = tile.getY(i);
        for (let c = 0; c < 3; c++)
          tint[(v + i) * 4 + c] = Math.min(255, aTint.getComponent(i, c) * 255 * tone);
        tint[(v + i) * 4 + 3] = aTint.getW(i) * 255;
        for (let c = 0; c < 3; c++) mat[(v + i) * 4 + c] = aMat.getComponent(i, c);
      }
      const at = g.index as THREE.BufferAttribute;
      for (let i = 0; i < at.count; i += 3) {
        idx[k + i] = v + at.getX(i);
        idx[k + i + 1] = v + at.getX(i + (flip ? 2 : 1));
        idx[k + i + 2] = v + at.getX(i + (flip ? 1 : 2));
      }
      v += position.count;
      k += at.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(nor, 4, true));
    out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    out.setAttribute("aTint", new THREE.BufferAttribute(tint, 4, true));
    out.setAttribute("aMat", new THREE.BufferAttribute(mat, 4));
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    out.computeBoundingSphere();
    return out;
  }
}

interface Chunk {
  s: number;
  x: number;
  z: number;
  full: THREE.Mesh | null;
  mid: THREE.Mesh | null;
  far: THREE.Mesh | null;
  ground: THREE.Mesh | null;
}

export interface Weights {
  full: ModelSet[] | null;
  mid: ModelSet[];
  far: ModelSet[];
  common: ModelSet;
}

const find = (sets: ModelSet[] | null, name: string) => {
  for (const s of sets ?? []) {
    const g = s.get(name);
    if (g) return g;
  }
  return undefined;
};

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Shape of the land where nobody rides, so the world doesn't stop at the corridor. */
function beyond(id: PlaceId, s: number, l: number): number {
  const a = Math.abs(l);
  const wave = Math.sin(s * 0.013 + l * 0.007) + 0.6 * Math.sin(s * 0.031 - l * 0.011 + 2);
  switch (id) {
    case "seaside":
      return l < 0
        ? smooth(70, 330, a) * (34 + 14 * wave)
        : smooth(90, 330, a) * smooth(470, 560, s) * (1 - smooth(1240, 1330, s)) * (26 + 10 * wave);
    case "homecoming":
      return l < 0 || (s > 420 && s < 1300)
        ? smooth(70, 330, a) * smooth(380, 470, s) * (30 + 14 * wave)
        : 0;
    case "canyon":
      return smooth(80, 150, a) * (10 + 8 * wave) - smooth(210, 420, a) * 40;
    case "launchpad":
      return smooth(150, 400, a) * (7 + 5 * wave);
    default:
      return 0;
  }
}

type Paint = [a: number, b: number, mix: number, r: number, g: number, bl: number];
const LAYER = {
  sand: 11,
  grass: 12,
  cobble: 10,
  rock: 13,
  searock: 14,
  snow: 15,
  concrete: 9,
  asphalt: 18,
  dry: 19,
  gravel: 20,
  plate: 17,
};

/** What the ground is made of: two surfaces, how much of the second, and a tint. */
function paint(id: PlaceId, s: number, l: number, h: number, slope: number): Paint {
  const a = Math.abs(l);
  const n = 0.5 + 0.25 * Math.sin(s * 0.09 + l * 0.05) + 0.25 * Math.sin(l * 0.13 - s * 0.041);
  if (id === "seaside" || id === "homecoming") {
    const inTown =
      id === "seaside"
        ? smooth(430, 500, s) * (1 - smooth(1290, 1350, s))
        : smooth(330, 400, s) * (1 - smooth(1330, 1400, s));
    // The fair stands on worn grass; only the streets are cobbled.
    const fair =
      id === "seaside"
        ? smooth(870, 890, s) * (1 - smooth(1250, 1300, s))
        : smooth(790, 810, s) * (1 - smooth(1060, 1080, s));
    if (fair > 0.02 && a <= 56) {
      const worn = Math.min(1, smooth(0.35, 0.75, n) * 0.8 + smooth(10, 4, Math.abs(a - 7)) * 0.35);
      return [
        LAYER.grass,
        LAYER.gravel,
        Math.max(worn, 1 - fair),
        0.44 + 0.12 * worn,
        0.47 + 0.03 * worn,
        0.28 + 0.14 * worn,
      ];
    }
    if (a > 56)
      return [
        LAYER.sand,
        LAYER.grass,
        l > 0 ? inTown : Math.max(smooth(58, 66, a), inTown),
        0.42,
        0.47,
        0.27,
      ];
    const wet = smooth(1.4, 0.2, h);
    const k = Math.max(inTown, l < 0 ? smooth(-27, -31, l) : 0);
    const t = 1 - 0.35 * wet;
    return [
      LAYER.sand,
      LAYER.cobble,
      k,
      (0.85 * (1 - k) + 0.6 * k) * t,
      (0.74 * (1 - k) + 0.58 * k) * t,
      (0.56 * (1 - k) + 0.54 * k) * t,
    ];
  }
  if (id === "canyon") {
    const k = smooth(0.5, 1.1, slope);
    const river = smooth(6, 3, Math.abs(l - 10 - 6 * Math.sin(s * 0.017)));
    return [LAYER.dry, LAYER.rock, k, 0.72 - 0.2 * river, 0.52 - 0.12 * river, 0.36 - 0.02 * river];
  }
  if (id === "factory") {
    const inside = smooth(138, 144, s) * (1 - smooth(1324, 1330, s)) * (1 - smooth(34, 36, a));
    return [
      LAYER.concrete,
      LAYER.gravel,
      1 - inside,
      0.5 - 0.06 * n,
      0.49 - 0.06 * n,
      0.46 - 0.06 * n,
    ];
  }
  if (id === "launchpad") {
    const k = smooth(27, 34, a);
    return k < 0.999 || a < 40
      ? [LAYER.asphalt, LAYER.grass, k, 0.36 + 0.06 * k, 0.37 + 0.08 * k, 0.4 - 0.1 * k]
      : [LAYER.gravel, LAYER.grass, 1, 0.4, 0.42, 0.28];
  }
  if (id === "clouds")
    return [LAYER.searock, LAYER.snow, smooth(0.9, 0.35, slope), 0.86, 0.89, 0.93];
  return [LAYER.searock, LAYER.gravel, smooth(0.7, 0.2, slope), 0.42, 0.43, 0.42];
}

const SPREAD = [
  -420, -330, -250, -190, -150, -120, -98, -82, -70, -62, -56, -51, -47, -43, -39, -35, -31, -27,
  -23, -19, -15, -11, -7, -3.5, 0, 3.5, 7, 11, 15, 19, 23, 27, 31, 35, 39, 43, 47, 51, 56, 62, 70,
  82, 98, 120, 150, 190, 250, 330, 420,
];

export class Scenery {
  readonly group = new THREE.Group();
  readonly movers: Mover[] = [];
  /** Where banks of cloud lie, for the puffs to draw. */
  readonly banks: { x: number; y: number; z: number; r: number; tile: number; tone: number }[] = [];
  /** Waterspouts, steam and smoke: places that keep giving off puffs. */
  readonly vents: {
    x: number;
    y: number;
    z: number;
    kind: "spout" | "smoke" | "steam" | "rocket";
    s: number;
    from?: THREE.Object3D;
  }[] = [];
  readonly rocket: THREE.Mesh | null = null;
  private chunks: Chunk[] = [];
  private geometries: THREE.BufferGeometry[] = [];
  private q: Quality;
  private locomotive: THREE.Object3D | null = null;

  constructor(
    readonly course: Course,
    private w: Weights,
    private skin: THREE.Material,
    private land: THREE.Material,
    q: Quality,
  ) {
    this.q = q;
    const { place } = course;
    const n = Math.ceil((course.length + 200) / CHUNK) + 1;
    const make = () => ({ full: new Merger(), mid: new Merger(), far: new Merger() });
    const bins = Array.from({ length: n + 1 }, make);
    const m = new THREE.Matrix4();
    const rand = makeRng(99);
    const put = (name: string, p: Prop, extra?: THREE.Matrix4) => {
      const at = this.place(p, m);
      if (extra) at.multiply(extra);
      const bin = bins[Math.max(0, Math.min(n, Math.floor((p.s + CHUNK) / CHUNK)))];
      const tone = 0.93 + rand() * 0.12;
      const common = w.common.get(name);
      if (w.full) bin.full.add(find(w.full, name) ?? common, at.clone(), tone);
      bin.mid.add(find(w.mid, name) ?? common, at.clone(), tone);
      bin.far.add(find(w.far, name) ?? common, at.clone(), tone);
    };
    place.props.forEach((p, i) => {
      const v = VARIANTS[p.kind];
      if (v?.length && p.kind !== "balloon") put(v[Math.floor(rand() * v.length)], p);
      else if (!v && p.kind !== "trawler" && p.kind !== "buoy" && p.kind !== "lifeboat")
        put(p.kind, p);
      this.special(p, i, put);
    });
    const st = place.station;
    put("station", { kind: "station", s: st.s + 6, l: st.l, y: st.y, abs: true });
    for (const g of place.gates) put("gate", { kind: "gate", s: g.s, l: g.l, y: g.y, abs: true });
    for (const h of place.hoops)
      put("hoop", { kind: "hoop", s: h.s, l: h.l, y: h.y, abs: true, scale: h.r + 0.4 });
    for (const g of place.gaps) {
      put("leap", { kind: "leap", s: g.s0, l: g.l, y: g.y, abs: true });
      put("leap", { kind: "leap", s: g.s1, l: g.l, y: (g.lo + g.hi) / 2, abs: true, yaw: Math.PI });
    }
    for (const q of place.stops)
      put("perch", { kind: "perch", s: q.s, l: q.l + 2.6, y: q.y, abs: true });
    for (let i = 0; i <= n; i++) {
      const s = (i - 1) * CHUNK + CHUNK / 2;
      const at = course.world(s, 0);
      const b = bins[i];
      const mesh = (x: Merger, shade: boolean) => {
        const g = x.build();
        if (!g) return null;
        this.geometries.push(g);
        const o = new THREE.Mesh(g, skin);
        o.castShadow = shade;
        o.receiveShadow = shade;
        o.visible = false;
        o.matrixAutoUpdate = false;
        this.group.add(o);
        return o;
      };
      this.chunks.push({
        s,
        x: at.x,
        z: at.z,
        full: w.full ? mesh(b.full, q.shade) : null,
        mid: mesh(b.mid, q.shade),
        far: mesh(b.far, false),
        ground: this.earth((i - 1) * CHUNK),
      });
    }
  }

  /** Where a prop stands, as the rules say. */
  private place(p: Prop, m: THREE.Matrix4): THREE.Matrix4 {
    const w = this.course.world(p.s, p.l);
    const y = (p.abs ? 0 : this.course.floor(p.s, p.l)) + (p.y ?? 0);
    m.makeRotationY(-(w.h + (p.yaw ?? 0)));
    const k = p.scale ?? 1;
    m.scale(new THREE.Vector3(k, k, k));
    m.setPosition(w.x, y, w.z);
    return m;
  }

  private model(name: string): THREE.BufferGeometry | undefined {
    return (
      find(this.q.full ? this.w.full : null, name) ??
      find(this.w.mid, name) ??
      this.w.common.get(name)
    );
  }

  /** A separate, moving thing. */
  private stand(
    name: string,
    p: Prop,
    move?: (o: THREE.Mesh, t: number, s: number, dt: number) => void,
  ): THREE.Mesh | null {
    const g = this.model(name);
    if (!g) return null;
    const o = new THREE.Mesh(g, this.skin);
    this.place(p, o.matrix).decompose(o.position, o.quaternion, o.scale);
    o.castShadow = this.q.shade;
    this.group.add(o);
    this.movers.push({ mesh: o, move: move && ((t, s, dt) => move(o, t, s, dt)) });
    return o;
  }

  private special(p: Prop, i: number, put: (name: string, p: Prop, extra?: THREE.Matrix4) => void) {
    const { course } = this;
    const turnZ = new THREE.Quaternion();
    const Z = new THREE.Vector3(0, 0, 1);
    if (p.kind === "ferris") {
      const wheel = this.stand("ferris-wheel", p);
      if (!wheel) return;
      const q0 = wheel.quaternion.clone();
      wheel.position.y += 21;
      const cars = Array.from({ length: 16 }, () => this.stand("gondola", p));
      cars.forEach((c, k) => {});
      const side = new THREE.Vector3(1, 0, 0).applyQuaternion(q0);
      const c = wheel.position.clone();
      this.movers.push({
        mesh: wheel,
        move: (t) => {
          const a = t * 0.16;
          wheel.quaternion.copy(q0).multiply(turnZ.setFromAxisAngle(Z, a));
          cars.forEach((o, k) => {
            if (!o) return;
            const b = a + (k * Math.PI) / 8;
            o.position.copy(c).addScaledVector(side, Math.cos(b) * 17.2);
            o.position.y = c.y + Math.sin(b) * 17.2;
          });
        },
      });
    } else if (p.kind === "press") {
      const phase = i * 1.7;
      this.stand("press-ram", p, (o, t) => {
        const k = (((t * 0.42 + phase) % 1) + 1) % 1;
        const up = k < 0.12 ? 1 - k / 0.12 : k < 0.3 ? 0 : (k - 0.3) / 0.7;
        o.position.y = course.floor(p.s, p.l) + 14.2 + up * 1.7;
      });
    } else if (p.kind === "gear") {
      const o = this.stand("gear", p);
      if (!o) return;
      const q0 = o.quaternion.clone();
      const dir = i % 2 ? 1 : -1;
      this.movers.push({
        mesh: o,
        move: (t) => o.quaternion.copy(q0).multiply(turnZ.setFromAxisAngle(Z, dir * t * 0.55)),
      });
    } else if (p.kind === "piston") {
      const phase = i * 0.9;
      const y0 = (p.abs ? 0 : course.floor(p.s, p.l)) + (p.y ?? 0);
      this.stand("piston-rod", p, (o, t) => {
        o.position.y = y0 + 8.4 + 1.1 * Math.sin(t * 3.2 + phase);
      });
    } else if (p.kind === "crane") {
      this.stand("crane-hook", p, (o, t) => {
        o.position.y = 23.5 + Math.sin(t * 0.5) * 0.4;
        o.rotation.z = Math.sin(t * 0.9) * 0.05;
      });
    } else if (p.kind === "furnace" || p.kind === "chimney" || p.kind === "boiler") {
      const w = course.world(p.s, p.l);
      const top = { furnace: 37, chimney: 47, boiler: 14 }[p.kind];
      this.vents.push({
        x: w.x,
        y: course.floor(p.s, p.l) + top,
        z: w.z,
        kind: p.kind === "boiler" ? "steam" : "smoke",
        s: p.s,
      });
    } else if (p.kind === "trawler" || p.kind === "buoy" || p.kind === "lifeboat") {
      const o = this.stand(p.kind, p);
      if (!o) return;
      const y0 = o.position.y - (p.kind === "trawler" ? 1.8 : 0.6);
      const e = new THREE.Euler();
      const q0 = o.quaternion.clone();
      const q = new THREE.Quaternion();
      const rough = course.place.id === "storm" ? 2.2 : 1;
      this.movers.push({
        mesh: o,
        move: (t) => {
          o.position.y = y0 + Math.sin(t * 0.9 + i) * 0.35 * rough;
          o.quaternion
            .copy(q0)
            .multiply(
              q.setFromEuler(
                e.set(
                  Math.sin(t * 0.8 + i) * 0.05 * rough,
                  0,
                  Math.sin(t * 1.1 + i * 2) * 0.07 * rough,
                ),
              ),
            );
        },
      });
    } else if (p.kind === "balloon") {
      const o = this.stand(VARIANTS.balloon[i % 3], p);
      if (!o) return;
      const { x, y, z } = o.position;
      this.movers.push({
        mesh: o,
        move: (t) =>
          o.position.set(
            x + Math.sin(t * 0.3 + i) * 0.35,
            y + Math.sin(t * 0.5 + i * 2) * 0.5,
            z + Math.cos(t * 0.27 + i) * 0.35,
          ),
      });
    } else if (p.kind === "airship") {
      for (const side of [-1, 1]) {
        const o = this.stand("airship-prop", p);
        if (!o) continue;
        const q0 = o.quaternion.clone();
        o.position.add(new THREE.Vector3(side * 5.2, 1.4, 7).applyQuaternion(q0));
        this.movers.push({
          mesh: o,
          move: (t) => o.quaternion.copy(q0).multiply(turnZ.setFromAxisAngle(Z, side * t * 22)),
        });
      }
    } else if (p.kind === "locomotive") this.steam(p);
    else if (p.kind === "buzzards" || p.kind === "geese")
      this.birds(p, p.kind === "geese" ? "goose" : "buzzard");
    else if (p.kind === "lighthouse" && course.place.id !== "homecoming")
      this.birds({ ...p, y: 34 }, "gull");
    else if (p.kind === "pavilion") this.birds({ ...p, l: p.l - 14, y: 20 }, "gull");
    else if (p.kind === "cloudbank") {
      const w = course.world(p.s, p.l);
      this.banks.push({ x: w.x, y: p.y ?? 0, z: w.z, r: 34 + (i % 5) * 6, tile: i % 6, tone: 1 });
    } else if (p.kind === "spout") {
      const w = course.world(p.s, p.l);
      this.vents.push({ x: w.x, y: 0, z: w.z, kind: "spout", s: p.s });
    } else if (p.kind === "kite") {
      this.stand("kite", p, (o, t) => {
        o.rotation.z = Math.sin(t * 0.8) * 0.3;
        o.position.y += Math.cos(t * 0.7) * 0.004;
      });
    } else if (p.kind === "gantry") {
      // The rocket stands in the middle of the turn, beside its tower.
      const w = course.world(p.s, 66);
      const g = this.model("rocket");
      if (!g) return;
      const o = new THREE.Mesh(g, this.skin);
      o.position.set(w.x, 1.4, w.z);
      this.group.add(o);
      (this as { rocket: THREE.Mesh | null }).rocket = o;
      this.movers.push({ mesh: o });
      this.vents.push({ x: w.x, y: 1.5, z: w.z, kind: "rocket", s: p.s, from: o });
      put("gantry", { ...p, l: 78, yaw: Math.PI / 2 });
    }
  }

  /** The steam train on the next track: it runs level with you, then draws ahead. */
  private steam(p: Prop) {
    const { course } = this;
    const names = ["locomotive", "coach", "coach", "coach"];
    const back = [0, 19, 35, 51];
    const cars = names.map((n) => this.stand(n, p));
    if (!cars[0]) return;
    this.locomotive = cars[0];
    const s0 = 560;
    let at = s0;
    this.movers.push({
      mesh: cars[0],
      move: (_t, s, dt) => {
        // Matches the coaster while it is alongside.
        if (s < 380 && at > s0) at = s0;
        const want = s > 560 && s < 980 ? s + 26 : at;
        if (s > 540) at += Math.min(34, Math.max(12, (want - at) * 0.8 + 19)) * dt;
        cars.forEach((o, k) => {
          if (!o) return;
          const q = at - back[k];
          const w = course.world(q, p.l);
          o.visible = q > 625 && q < 978;
          o.position.set(w.x, course.floor(q, p.l) + 1.46, w.z);
          o.rotation.set(0, -w.h, 0);
        });
      },
    });
    this.vents.push({ x: 0, y: 0, z: 0, kind: "steam", s: 780, from: cars[0] });
  }

  private birds(p: Prop, name: string) {
    const g = this.model(name);
    if (!g) return;
    const n = name === "goose" ? 7 : 5;
    const w = this.course.world(p.s, p.l);
    const y = (p.abs ? 0 : this.course.floor(p.s, p.l)) + (p.y ?? 30);
    const flock = new THREE.InstancedMesh(g, this.skin, n);
    flock.frustumCulled = false;
    this.group.add(flock);
    const o = new THREE.Object3D();
    this.movers.push({
      mesh: flock,
      move: (t) => {
        for (let k = 0; k < n; k++) {
          if (name === "goose") {
            const row = Math.ceil(k / 2) * (k % 2 ? 1 : -1);
            const along = ((t * 9) % 260) - 130;
            const c = this.course.world(p.s + along - Math.abs(row) * 2.4, p.l + row * 2);
            o.position.set(c.x, y + Math.sin(t * 2 + k) * 0.3, c.z);
            o.rotation.set(0, -c.h, Math.sin(t * 7 + k) * 0.08);
          } else {
            const r = 9 + k * 3.5;
            const a = t * (0.32 - k * 0.02) + k * 1.9;
            o.position.set(
              w.x + Math.cos(a) * r,
              y + Math.sin(t * 0.6 + k) * 1.5 + k,
              w.z + Math.sin(a) * r,
            );
            o.rotation.set(0, -a - Math.PI, 0.35);
          }
          // A flap: the span squeezes as the wings beat.
          const beat = Math.sin(t * (name === "gull" ? 6 : name === "goose" ? 8 : 2.2) + k * 1.3);
          const k2 = name === "buzzard" ? 1.5 : 1.15;
          o.scale.set(k2 * (0.86 + 0.14 * beat), k2 * (1 + beat * 1.6), k2);
          o.updateMatrix();
          flock.setMatrixAt(k, o.matrix);
        }
        flock.instanceMatrix.needsUpdate = true;
      },
    });
  }

  /** One stretch of ground. */
  private earth(s0: number): THREE.Mesh | null {
    const { course } = this;
    const { place } = course;
    const ds = 5;
    const rows = CHUNK / ds + 1;
    const cols = SPREAD.length;
    const h = (s: number, l: number) => place.ground(s, l) + beyond(place.id, s, l);
    let top = -Infinity;
    const pos = new Float32Array(rows * cols * 3);
    const nor = new Int8Array(rows * cols * 4);
    const uv = new Float32Array(rows * cols * 2);
    const tint = new Uint8Array(rows * cols * 4);
    const mat = new Uint8Array(rows * cols * 4);
    const v = new THREE.Vector3();
    for (let i = 0; i < rows; i++) {
      const s = s0 + i * ds;
      const w = course.world(s, 0);
      for (let j = 0; j < cols; j++) {
        const l = SPREAD[j];
        const k = i * cols + j;
        // Far out, squeeze the inside of bends so the sheet doesn't fold over itself.
        const x = w.x + Math.cos(w.h) * l;
        const z = w.z + Math.sin(w.h) * l;
        const y = h(s, l) - (Math.abs(l) > 60 ? 0.02 * (j % 2) : 0);
        top = Math.max(top, y);
        pos[k * 3] = x;
        pos[k * 3 + 1] = y;
        pos[k * 3 + 2] = z;
        const e = 1.5;
        const dl = (h(s, l + e) - h(s, l - e)) / (2 * e);
        const dsl = (h(s + e, l) - h(s - e, l)) / (2 * e);
        v.set(
          -dl * Math.cos(w.h) - dsl * Math.sin(w.h),
          1,
          -dl * Math.sin(w.h) + dsl * Math.cos(w.h),
        ).normalize();
        nor[k * 4] = v.x * 127;
        nor[k * 4 + 1] = v.y * 127;
        nor[k * 4 + 2] = v.z * 127;
        const slope = Math.hypot(dl, dsl);
        const [a, b, mix, r, g, bl] = paint(place.id, s, l, y, slope);
        // Steep faces take their picture from the side.
        const size = place.id === "canyon" ? 8 : 3.2;
        uv[k * 2] = s / size;
        uv[k * 2 + 1] = (slope > 0.9 ? y * 1.02 + l * 0.3 : l) / size;
        const tone = 0.92 + 0.12 * Math.sin(s * 0.071 + l * 0.09) * Math.sin(l * 0.051 + 1);
        const bed =
          place.id === "canyon"
            ? 1 -
              0.28 * smooth(0.5, 1.2, slope) +
              0.14 * Math.sin(y * 0.8) * smooth(0.5, 1.2, slope)
            : 1;
        tint[k * 4] = Math.min(255, r * tone * bed * 255);
        tint[k * 4 + 1] = Math.min(255, g * tone * bed * 255);
        tint[k * 4 + 2] = Math.min(255, bl * tone * bed * 255);
        tint[k * 4 + 3] = 255 * (1 - 0.35 * smooth(0.4, 1.5, slope));
        mat[k * 4] = a;
        mat[k * 4 + 1] = b;
        mat[k * 4 + 2] = mix * 255;
      }
    }
    if (place.water !== null && top < place.water - 5) return null;
    const idx = new Uint16Array((rows - 1) * (cols - 1) * 6);
    let q = 0;
    for (let i = 0; i < rows - 1; i++)
      for (let j = 0; j < cols - 1; j++) {
        const a = i * cols + j;
        const b = a + cols;
        idx.set([a, a + 1, b, a + 1, b + 1, b], q);
        q += 6;
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nor, 4, true));
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setAttribute("aTint", new THREE.BufferAttribute(tint, 4, true));
    g.setAttribute("aMat", new THREE.BufferAttribute(mat, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    this.geometries.push(g);
    const o = new THREE.Mesh(g, this.land);
    o.receiveShadow = true;
    o.matrixAutoUpdate = false;
    this.group.add(o);
    return o;
  }

  setQuality(q: Quality) {
    this.q = q;
    for (const c of this.chunks)
      for (const o of [c.full, c.mid])
        if (o) {
          o.castShadow = q.shade;
          o.receiveShadow = q.shade;
        }
  }

  /** Choose what is drawn from here, and move what moves. */
  update(eye: THREE.Vector3, t: number, s: number, dt: number) {
    const { q } = this;
    for (const c of this.chunks) {
      const d = Math.max(0, Math.hypot(c.x - eye.x, c.z - eye.z) - CHUNK / 2);
      const full = c.full !== null && d < q.full;
      const mid = !full && d < q.mid;
      if (c.full) c.full.visible = full;
      if (c.mid) c.mid.visible = mid;
      if (c.far) c.far.visible = !full && !mid && d < q.sight;
      if (c.ground) c.ground.visible = d < q.sight + 80;
    }
    for (const m of this.movers) {
      const p = m.mesh.position;
      const near =
        p.x === 0 && p.z === 0 ? true : Math.hypot(p.x - eye.x, p.z - eye.z) < q.sight * 0.7;
      if (m.mesh !== this.locomotive) m.mesh.visible = near;
      if (near || m.mesh === this.locomotive) m.move?.(t, s, dt);
    }
  }

  dispose() {
    for (const g of this.geometries) g.dispose();
    this.group.traverse((o) => {
      if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
    });
    this.group.removeFromParent();
  }
}
