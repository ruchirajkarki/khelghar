/**
 * Builds a place around its course: the giant's back swept along the way, the
 * trees and bones that carry every hold, and everything that grows between.
 * Things that repeat are drawn as instances, topped up as you move.
 */
import {
  type Course,
  type Game,
  type Hold,
  hash,
  lerp,
  type Rng,
  rng,
  slideAlong,
  smooth,
  vec,
} from "@khelghar/swingback";
import * as THREE from "three";
import type { Assets } from "./assets";
import type { Quality } from "./quality";
import { SCENERY, type Scenery } from "./scenery";
import { type Air, leafy, ripe, type Stack, solid } from "./surfaces";

const UP = new THREE.Vector3(0, 1, 0);

/** Something that repeats. Plain numbers, sorted along the way. */
interface Spot {
  s: number;
  x: number;
  y: number;
  z: number;
  r: number;
  m: Float32Array;
}

/** One prop, in however many places it stands. Only those near and in view are drawn. */
class Crowd {
  readonly spots: Spot[] = [];
  readonly meshes: THREE.InstancedMesh[] = [];
  count = 0;

  constructor(
    readonly name: string,
    parts: { geometry: THREE.BufferGeometry; material: THREE.Material }[],
    readonly most: number,
    readonly min: number,
    readonly max: number,
    shadow: boolean,
    parent: THREE.Object3D,
  ) {
    for (const p of parts) {
      const m = new THREE.InstancedMesh(p.geometry, p.material, most);
      m.frustumCulled = false;
      m.castShadow = shadow;
      m.receiveShadow = true;
      m.count = 0;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.meshes.push(m);
      parent.add(m);
    }
  }

  fill(eye: THREE.Vector3, s: number, back: number, frustum: THREE.Frustum) {
    let n = 0;
    const to = this.meshes[0].instanceMatrix.array as Float32Array;
    const { spots } = this;
    let lo = 0;
    let hi = spots.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (spots[m].s < s - back) lo = m + 1;
      else hi = m;
    }
    for (let i = lo; i < spots.length && n < this.most; i++) {
      const q = spots[i];
      if (q.s > s + this.max + 20) break;
      const d = Math.hypot(q.x - eye.x, q.y - eye.y, q.z - eye.z) - q.r;
      if (d > this.max || d + q.r < this.min) continue;
      ball.center.set(q.x, q.y, q.z);
      ball.radius = q.r;
      if (!frustum.intersectsSphere(ball)) continue;
      to.set(q.m, n * 16);
      n++;
    }
    this.count = n;
    for (const m of this.meshes) {
      if (m !== this.meshes[0])
        (m.instanceMatrix.array as Float32Array).set(to.subarray(0, n * 16));
      m.count = n;
      m.visible = n > 0;
      m.instanceMatrix.clearUpdateRanges();
      m.instanceMatrix.addUpdateRange(0, n * 16);
      m.instanceMatrix.needsUpdate = true;
    }
  }
}
const ball = new THREE.Sphere();

/** A hold's picture: which prop, where it sits at rest, and what it turns about when it gives. */
interface Shown {
  hold: Hold;
  prop: string;
  rest: THREE.Matrix4;
  base: THREE.Vector3;
  span: number;
}

export class World {
  readonly group = new THREE.Group();
  readonly scenery: Scenery;
  private crowds: Crowd[] = [];
  private holds = new Map<string, { crowd: Crowd; list: Shown[] }>();
  private fruit: { kind: string; meshes: THREE.InstancedMesh[]; ids: number[] }[] = [];
  private materials: THREE.Material[] = [];
  private made: THREE.BufferGeometry[] = [];
  private mats = new Map<string, THREE.Material>();
  private lastFill = new THREE.Vector3(1e9, 0, 0);
  private lastLook = new THREE.Vector3();
  waters: THREE.Mesh[] = [];
  private waterMaterial: THREE.ShaderMaterial | null = null;
  sea: THREE.Mesh | null = null;

  constructor(
    readonly course: Course,
    place: string,
    private assets: Assets,
    private stack: Stack,
    leaves: THREE.Texture,
    private air: Air,
    private quality: Quality,
  ) {
    this.scenery = SCENERY[place];
    const sc = this.scenery;
    const r = rng(hash(`${course.id} ground`));
    this.leaf = (tint = "#ffffff") => {
      const t = new THREE.Color(tint).multiply(new THREE.Color(sc.leaf));
      return this.shared(`leaf ${t.getHexString()}`, () => leafy(leaves, air, t));
    };
    this.ground();
    this.plant(r);
    this.setHolds();
    this.setSlides();
    this.setFruit();
    this.setWater();
  }

  private leaf: (tint?: string) => THREE.Material;

  private shared(key: string, make: () => THREE.Material): THREE.Material {
    let m = this.mats.get(key);
    if (!m) {
      m = make();
      this.mats.set(key, m);
      this.materials.push(m);
    }
    return m;
  }

  private solid(surface: string, tint = "#ffffff", clear: boolean | "lens" = true) {
    return this.shared(`${surface} ${tint} ${clear}`, () =>
      solid(surface, this.stack, this.air, this.quality.relief, {
        tint,
        clear,
        lift: surface.startsWith("bone") ? 1.7 : 1.25,
      }),
    );
  }

  private parts(name: string, tint?: string) {
    return this.assets.part(name).map((p) => ({
      geometry: p.geometry,
      material:
        p.surface === "leaves"
          ? this.leaf(tint)
          : p.surface === "fig" || p.surface === "sun" || p.surface === "glow"
            ? this.shared(p.surface, () => ripe(p.surface as "fig", this.air))
            : this.solid(p.surface, tint),
    }));
  }

  // --- The ground --------------------------------------------------------------------

  /** The ground's outline at s: across and up, from far left to far right. */
  private outline(s: number, out: { u: number; h: number }[]) {
    const { right, left = right } = this.scenery;
    const n = right.length;
    let k = 0;
    for (const side of [-1, 1] as const) {
      const pts = side < 0 ? left : right;
      let bias = 0;
      let wall = null;
      for (const w of this.course.walls) {
        if (w.side !== side) continue;
        const q = smooth(w.from - 11, w.from, s) * (1 - smooth(w.to, w.to + 11, s));
        if (q > bias) {
          bias = q;
          wall = w;
        }
      }
      for (let j = 0; j < n; j++) {
        const i = side < 0 ? n - 1 - j : j;
        let [u, h] = pts[i];
        if (wall) {
          // A face to run along: up from the floor just outside where the feet go.
          const f = Math.abs(wall.u) + 0.35;
          const top = wall.high + 7;
          const rows: [number, number][] =
            this.scenery.outside === "none"
              ? [
                  // In a cave it goes on up into the roof.
                  [0, -15],
                  [f + 0.9, -13],
                  [f + 0.35, -7],
                  [f + 0.05, -1],
                  [f + 0.1, 5],
                  [f + 0.5, 11],
                  [f + 0.2, 15.5],
                  [f * 0.75, 18.5],
                  [f * 0.35, 19.8],
                  [0, 20],
                ]
              : [
                  [Math.min(f - 0.5, 0), -15],
                  [f + 0.9, -13],
                  [f + 0.35, -8],
                  [f + 0.05, -4],
                  [f, 0],
                  [f + 0.1, 4],
                  [f + 0.9, top - 7],
                  [f + 3.4, top - 3],
                  [f + 9, top - 0.8],
                  [f + 24, top - 6],
                ];
          const [wu, wh] = rows[Math.min(i, 9)];
          u = lerp(u, wu, bias);
          h = lerp(h, wh, bias);
        }
        if (side > 0 && j === 0) continue;
        out[k].u = u * side;
        out[k].h = h;
        k++;
      }
    }
    return k;
  }

  /** Where the ground is under a spot, for planting. */
  private heights = new Map<number, { u: number; h: number }[]>();
  groundAt(s: number, u: number): number {
    const key = Math.round(s / 3) * 3;
    let o = this.heights.get(key);
    if (!o) {
      o = Array.from({ length: 24 }, () => ({ u: 0, h: 0 }));
      o.length = this.outline(key, o);
      this.heights.set(key, o);
    }
    let best = -1e9;
    for (let i = 0; i < o.length - 1; i++) {
      const [a, b] = [o[i], o[i + 1]];
      if ((a.u - u) * (b.u - u) > 0 || a.u === b.u) continue;
      const h = lerp(a.h, b.h, (u - a.u) / (b.u - a.u));
      // In a tunnel, the floor rather than the roof.
      if (best < -1e8 || h < best) best = h;
    }
    return best < -1e8 ? -90 : best;
  }

  private ground() {
    const { path, end } = this.course;
    const sc = this.scenery;
    const line = Array.from({ length: 24 }, () => ({ u: 0, h: 0 }));
    const n = this.outline(0, line);
    // Finer across than the outline: each stretch cut in three.
    const cut = 3;
    const cols = (n - 1) * cut + 1;
    const ds = 2.6;
    const rows = 17;
    // Measured out from the middle, so one side changing shape doesn't drag the other's surface along.
    const middle = (cols - 1) / 2;
    const p = vec();
    const material = this.shared("ground", () =>
      solid(sc.ground.surface, this.stack, this.air, this.quality.relief, {
        tint: sc.ground.tint,
        clear: false,
        lift: 1.9,
      }),
    );
    for (let from = -34; from < end + 46; from += ds * (rows - 1)) {
      const at = new Float32Array(rows * cols * 3);
      const uv = new Float32Array(rows * cols * 2);
      const look = new Float32Array(rows * cols * 3);
      for (let i = 0; i < rows; i++) {
        const s = from + i * ds;
        this.outline(s, line);
        const base = path.lineAt(Math.max(0, s)) - path.yAt(Math.max(0, s));
        let run = 0;
        let runMid = 0;
        let pu = 0;
        let ph = 0;
        for (let j = 0; j < cols; j++) {
          const a = Math.min(Math.floor(j / cut), n - 2);
          const t = j / cut - a;
          // A smooth curve through the outline.
          const g = (k: "u" | "h") => {
            const [q0, q1, q2, q3] = [
              line[Math.max(0, a - 1)][k],
              line[a][k],
              line[a + 1][k],
              line[Math.min(n - 1, a + 2)][k],
            ];
            return (
              0.5 *
              (2 * q1 +
                (q2 - q0) * t +
                (2 * q0 - 5 * q1 + 4 * q2 - q3) * t * t +
                (3 * q1 - q0 - 3 * q2 + q3) * t * t * t)
            );
          };
          let u = g("u");
          let h = g("h");
          if (j) run += Math.hypot(u - pu, h - ph);
          if (j === middle) runMid = run;
          pu = u;
          ph = h;
          // Rolls, folds and lumps, less where feet run along a wall.
          let calm = 1;
          for (const w of this.course.walls)
            if (s > w.from - 3 && s < w.to + 3 && Math.abs(u - w.u) < 1.5) calm = 0.45;
          const lump =
            (wave(s * 0.09, u * 0.12, 1) +
              0.5 * wave(s * 0.27, u * 0.3 + h * 0.2, 2) +
              0.28 * wave(s * 0.7, u * 0.6 + h * 0.5, 3)) *
            sc.rough *
            calm;
          const steep = sc.outside === "none" || Math.abs(u) > 8 ? 0.6 : 0.1;
          h += lump * (1 - steep * 0.5);
          u += lump * steep * Math.sign(u || 1);
          path.place(p, s, u, h + base);
          const o = i * cols + j;
          at.set([p.x, p.y, p.z], o * 3);
          uv.set([s / 5.2, run / 5.2], o * 2);
          const dip = Math.max(0, -lump) * 0.16;
          look.set([1 - dip - 0.1 * (0.5 + 0.5 * wave(s * 0.05, u * 0.07, 9)), 0, 0], o * 3);
        }
        for (let j = 0; j < cols; j++) uv[(i * cols + j) * 2 + 1] -= runMid / 5.2;
      }
      const index: number[] = [];
      for (let i = 0; i < rows - 1; i++)
        for (let j = 0; j < cols - 1; j++) {
          const a = i * cols + j;
          index.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(at, 3));
      g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      g.setAttribute("aLook", new THREE.BufferAttribute(look, 3));
      g.setIndex(index);
      g.computeVertexNormals();
      // Moss lies on what faces up, in drifts.
      const nn = g.attributes.normal;
      for (let o = 0; o < rows * cols; o++) {
        const drift = 0.5 + 0.5 * wave(uv[o * 2] * 1.1, uv[o * 2 + 1] * 1.1, 5);
        const up = Math.max(0, nn.getY(o));
        look[o * 3 + 1] = Math.min(
          1,
          Math.max(0, sc.ground.moss * (up * 0.75 + drift * 0.65 - 0.12)),
        );
      }
      g.computeBoundingSphere();
      this.made.push(g);
      const m = new THREE.Mesh(g, material);
      m.receiveShadow = true;
      this.group.add(m);
    }
  }

  // --- What grows ----------------------------------------------------------------------

  private crowd(
    name: string,
    tint: string | undefined,
    most: number,
    min: number,
    max: number,
    shadow = false,
  ) {
    const c = new Crowd(
      name,
      this.parts(name, tint),
      most,
      min,
      max,
      shadow && this.quality.shadow > 0,
      this.group,
    );
    this.crowds.push(c);
    return c;
  }

  private spot(
    s: number,
    u: number,
    y: number,
    size: number,
    turn: number,
    tip: THREE.Vector3 | null,
    r: number,
    stretch = 1,
  ): Spot {
    this.course.path.place(p0, s, u, 0);
    at.set(p0.x, y, p0.z);
    q.setFromAxisAngle(UP, turn);
    if (tip) q.premultiply(q2.setFromUnitVectors(UP, tip));
    m4.compose(at, q, sz.set(size, size * stretch, size));
    return {
      s,
      x: at.x,
      y: at.y + r * 0.4,
      z: at.z,
      r: r * size,
      m: Float32Array.from(m4.elements),
    };
  }

  private plant(r: Rng) {
    const { path, end } = this.course;
    const { far, growth } = this.quality;
    const sc = this.scenery;
    const big: Record<string, number> = {
      trunk_a: 20,
      trunk_b: 22,
      crown_a: 7,
      crown_b: 7,
      spur: 9,
      antler: 9,
      fur: 13,
    };
    const tops: { s: number; x: number; y: number; z: number; size: number; turn: number }[] = [];
    for (const g of sc.growth) {
      const tree = g.prop.startsWith("trunk");
      const crown = g.prop.startsWith("crown");
      const reach =
        tree || crown
          ? far
          : g.prop === "rock_a" || g.prop === "rock_b" || g.prop === "mushrooms"
            ? far * 0.8
            : far * 0.52;
      const near = this.crowd(
        g.prop,
        g.tint,
        tree ? 40 : crown ? 60 : 130,
        0,
        tree || crown ? Math.min(reach, 62) : reach,
        tree || crown,
      );
      const away =
        tree || crown ? this.crowd(tree ? "trunk_far" : "crown_far", g.tint, 90, 62, reach) : null;
      const n = Math.round(((end + 80) / 10) * g.per * (tree || crown ? 1 : growth));
      for (let i = 0; i < n; i++) {
        const s = -30 + ((i + r()) / n) * (end + 80);
        const side = r() < 0.5 ? -1 : 1;
        const u = side * lerp(g.near, g.far, r() ** (tree || crown ? 0.8 : 1.35));
        const size = lerp(g.size[0], g.size[1], r());
        // Keep the way itself open.
        if (this.blocked(s, u, tree ? 3.2 : crown ? 7.5 * size : 0)) continue;
        const line = path.lineAt(Math.max(0, s));
        let y = line + this.groundAt(s, u);
        let tip: THREE.Vector3 | null = null;
        if (g.on === "high") {
          if (g.prop === "fur") y = line + this.roofAt(s, u) + 1;
          else {
            y = Math.max(y + lerp(18, 30, r()), line + lerp(3, 17, r()));
            if (Math.abs(u) < 17 && y < line + 9) y = line + lerp(9, 17, r());
          }
        } else if (g.on === "side") {
          const h = lerp(-8, 8, r());
          const out = this.sideAt(s, side, h);
          y = line + h;
          path.right(p1, s);
          tip = new THREE.Vector3(-side * p1.x, 0.55, -side * p1.z).normalize();
          const spot = this.spot(s, out * side, y, size, r() * 6.28, tip, 2);
          near.spots.push(spot);
          continue;
        } else if (y < line - 60) continue;
        if (!tree && !crown) y -= 0.12;
        const spot = this.spot(
          s,
          u,
          y,
          size,
          r() * 6.28,
          tip,
          big[g.prop] ?? 2.2,
          tree ? lerp(0.9, 1.2, r()) : 1,
        );
        near.spots.push(spot);
        away?.spots.push(spot);
        // Every tree carries a head of leaves over its cut top.
        if (tree) {
          const top = spot.m[13] + 31 * spot.m[5];
          for (let k = 0; k < 2; k++) {
            const a = r() * 6.28;
            const o = k * 3.4 * size;
            const wide = lerp(1.0, 1.4, r()) * size;
            tops.push({
              s,
              x: spot.x + Math.cos(a) * o,
              y: top - k * 3.5,
              z: spot.z + Math.sin(a) * o,
              size: wide,
              turn: r() * 6.28,
            });
          }
        }
      }
    }
    if (tops.length) {
      const tint = sc.growth.find((g) => g.prop.startsWith("crown"))?.tint;
      const heads = this.crowd("crown_a", tint, 60, 0, Math.min(far, 62), true);
      const away = this.crowd("crown_far", tint, 90, 62, far);
      for (const t of tops) {
        q.setFromAxisAngle(UP, t.turn);
        m4.compose(at.set(t.x, t.y, t.z), q, sz.setScalar(t.size));
        const spot = {
          s: t.s,
          x: t.x,
          y: t.y,
          z: t.z,
          r: 7 * t.size,
          m: Float32Array.from(m4.elements),
        };
        heads.spots.push(spot);
        away.spots.push(spot);
      }
    }
    for (const c of this.crowds) c.spots.sort((a, b) => a.s - b.s);
  }

  /** How far out the side of the ground is at a height. */
  private sideAt(s: number, side: 1 | -1, h: number): number {
    this.groundAt(s, 0);
    const o = this.heights.get(Math.round(s / 3) * 3)!;
    let best = 16;
    for (let i = 0; i < o.length - 1; i++) {
      const [a, b] = [o[i], o[i + 1]];
      if (a.u * side < 0 || b.u * side < 0 || (a.h - h) * (b.h - h) > 0 || a.h === b.h) continue;
      best = Math.min(best, Math.abs(lerp(a.u, b.u, (h - a.h) / (b.h - a.h))));
    }
    return best;
  }

  /** Whether something this wide would stand in the way (with room for the camera behind). */
  private blocked(s: number, u: number, room: number): boolean {
    if (!room) return false;
    const { holds, slides } = this.course;
    for (const h of holds) {
      if (h.s < s - 16) continue;
      if (h.s > s + 14) break;
      if (Math.abs(h.u - u) < room + 4.5) return true;
    }
    for (const sl of slides)
      if (s > sl.s - 8 && s < sl.to + 10 && Math.abs(u) < room + 5) return true;
    for (const w of this.course.walls)
      if (s > w.from - 6 && s < w.to + 6 && Math.abs(u) < room + 6) return true;
    return false;
  }

  // --- Holds -------------------------------------------------------------------------------

  private extra: Spot[] = [];

  /** How high the roof is over a spot, in a cave. */
  private roofAt(s: number, u: number): number {
    this.groundAt(s, u);
    const o = this.heights.get(Math.round(s / 3) * 3) ?? [];
    let best = 14;
    for (let i = 0; i < o.length - 1; i++) {
      const [a, b] = [o[i], o[i + 1]];
      if ((a.u - u) * (b.u - u) > 0 || a.u === b.u) continue;
      best = Math.max(best, lerp(a.h, b.h, (u - a.u) / (b.u - a.u)));
    }
    return best;
  }

  private setHolds() {
    const { holds, path } = this.course;
    const trunks: Spot[] = [];
    const { bone } = this.scenery;
    const add = (prop: string, x: Shown) => {
      let g = this.holds.get(prop);
      if (!g) {
        const c = new Crowd(
          prop,
          this.parts(prop),
          26,
          0,
          999,
          this.quality.shadow > 0,
          this.group,
        );
        g = { crowd: c, list: [] };
        this.holds.set(prop, g);
      }
      g.list.push(x);
    };
    holds.forEach((h, i) => {
      if (h.kind === "bird" || h.kind === "claw") return;
      const a = new THREE.Vector3(h.a.x, h.a.y, h.a.z);
      const b = new THREE.Vector3(h.b.x, h.b.y, h.b.z);
      const mid = a.clone().add(b).multiplyScalar(0.5);
      path.right(p0, h.s);
      const right = new THREE.Vector3(p0.x, 0, p0.z);
      // Stand its trunk on the side the way doesn't go.
      let lean = 0;
      for (const d of [-2, -1, 1, 2]) {
        const o = holds[i + d];
        if (o && Math.abs(o.s - h.s) < 24) lean += o.u - h.u;
      }
      const wall = this.course.walls.find((w) => h.s > w.from - 14 && h.s < w.to + 14);
      let side = wall ? -wall.side : Math.abs(lean) > 0.3 ? -Math.sign(lean) : h.seed % 2 ? 1 : -1;
      if (this.scenery.left && !wall) side = h.u > 2 ? 1 : -1;
      if (h.way !== "main") side = Math.sign(h.u) || side;
      const wide = Math.max(4.4, a.distanceTo(b));
      if (h.kind === "liana" || h.kind === "fur") {
        const cave = this.scenery.outside === "none";
        const roof = path.lineAt(h.s) + this.roofAt(h.s, h.u) + 1;
        const long =
          h.kind === "liana" ? h.a.y - h.b.y : cave ? Math.max(8, roof - mid.y + 1.8) : 13;
        const top = h.kind === "liana" ? a : mid.clone().add(new THREE.Vector3(0, long - 1.8, 0));
        const k = h.kind === "liana" ? long / 10 : long / 13;
        const m = new THREE.Matrix4().compose(
          top,
          new THREE.Quaternion().setFromAxisAngle(UP, h.seed * 1.7),
          new THREE.Vector3(1, k, 1),
        );
        add(h.kind, { hold: h, prop: h.kind, rest: m, base: top, span: long });
        if (cave && h.kind === "liana" && roof > top.y) {
          // It comes on down from the roof.
          const up = new THREE.Matrix4().makeScale(1, (roof - top.y) / 10, 1);
          up.setPosition(top.x, roof, top.z);
          this.extra.push({
            s: h.s,
            x: top.x,
            y: roof - 3,
            z: top.z,
            r: 6,
            m: Float32Array.from(up.elements),
          });
        }
        if (!cave) {
          // Something for it to be tied to.
          const y = top.y + 0.15;
          const from = top
            .clone()
            .addScaledVector(right, side * 6.4)
            .setY(y);
          this.beam("bough_b", h, from, top, 1.15, add);
          trunks.push(this.trunkFor(h.s, from, side, 1.1));
        }
        return;
      }
      if (h.kind === "bone") {
        const across = b.clone().sub(a).normalize();
        if (bone === "rib") {
          const k = Math.max(0.85, wide / 10);
          const y = path.lineAt(h.s) + this.groundAt(h.s, h.u) - 2;
          const m = new THREE.Matrix4().makeBasis(
            across,
            UP,
            new THREE.Vector3().crossVectors(across, UP),
          );
          m.scale(new THREE.Vector3(k, Math.max(0.8, (mid.y - y) / 16.5), 1));
          m.setPosition(mid);
          add("rib", { hold: h, prop: "rib", rest: m, base: mid, span: 999 });
        } else {
          const k = Math.max(1, wide / 6.5);
          const d = across.clone().multiplyScalar(-side);
          const m = new THREE.Matrix4().makeBasis(d, UP, new THREE.Vector3().crossVectors(d, UP));
          m.scale(new THREE.Vector3(k, bone === "spur" ? 1.5 : 1.4, 1.1));
          m.setPosition(mid.clone().addScaledVector(d, -5.5 * k));
          add(bone, {
            hold: h,
            prop: bone,
            rest: m,
            base: mid.clone().addScaledVector(d, -8 * k),
            span: 14,
          });
        }
        return;
      }
      const prop =
        h.kind === "springy"
          ? "springy"
          : h.kind === "dead"
            ? "dead"
            : h.seed % 2
              ? "bough_a"
              : "bough_b";
      const from = side > 0 ? b : a;
      const to = side > 0 ? a : b;
      const d = to.clone().sub(from).normalize();
      const k = Math.max(0.9, wide / 5);
      const base = mid.clone().addScaledVector(d, -5.5 * k);
      this.beam(prop, h, base, mid, k, add);
      trunks.push(this.trunkFor(h.s, base, side, h.kind === "springy" ? 0.62 : 0.95));
    });
    // One more, past the last: the bough where the way ends and somebody may be waiting.
    const end = holds[holds.length - 1];
    if (this.scenery.outside !== "none") {
      const side = end.u > 0 ? 1 : -1;
      path.right(p0, end.s + 8);
      const r = new THREE.Vector3(p0.x, 0, p0.z);
      path.place(p1, end.s + 8, 0, end.h);
      const mid = new THREE.Vector3(p1.x, p1.y, p1.z);
      const base = mid.clone().addScaledVector(r, side * 5.5 * 1.5);
      this.beam("bough_a", { ...end, id: -1, s: end.s + 8, kind: "branch" }, base, mid, 1.5, add);
      trunks.push(this.trunkFor(end.s + 8, base, side, 1.3));
    }
    const mine = this.crowd("trunk_c", undefined, 26, 0, this.quality.far, true);
    mine.spots.push(...trunks);
    // Each with a head of leaves.
    const heads = this.crowd("crown_b", undefined, 30, 0, this.quality.far, false);
    const r = rng(hash(`${this.course.id} heads`));
    if (this.extra.length)
      this.crowd("liana", undefined, 20, 0, this.quality.far).spots.push(...this.extra);
    if (this.scenery.outside !== "none")
      for (const t of trunks) {
        // Right over the cut top, then a couple more about it.
        const cap = new THREE.Matrix4().makeRotationY(t.s).scale(sz.setScalar(0.85));
        cap.setPosition(t.m[12], t.m[13] + 32 * t.m[5], t.m[14]);
        heads.spots.push({
          ...t,
          y: t.m[13] + 32 * t.m[5],
          r: 6,
          m: Float32Array.from(cap.elements),
        });
        path.place(p0, t.s, 0, 0);
        const u = path.across({ x: t.m[12], y: 0, z: t.m[14] }, t.s);
        for (let i = 0; i < 2; i++) {
          const o = u + Math.sign(u || 1) * lerp(1, 6, r());
          heads.spots.push(
            this.spot(
              t.s + lerp(-3, 4, r()),
              o,
              path.lineAt(t.s) + lerp(10, 16, r()),
              lerp(0.7, 1.05, r()),
              r() * 6,
              null,
              7,
            ),
          );
        }
      }
    for (const c of [mine, heads]) c.spots.sort((a, b) => a.s - b.s);
    for (const g of this.holds.values()) g.list.sort((a, b) => a.hold.s - b.hold.s);
  }

  /** A bough from its trunk through the place to hold. */
  private beam(
    prop: string,
    h: Hold,
    base: THREE.Vector3,
    mid: THREE.Vector3,
    k: number,
    add: (p: string, x: Shown) => void,
  ) {
    const d = mid.clone().sub(base).normalize();
    const z = new THREE.Vector3().crossVectors(d, UP).normalize();
    const y = new THREE.Vector3().crossVectors(z, d);
    const m = new THREE.Matrix4().makeBasis(d, y, z);
    m.scale(new THREE.Vector3(k, 1.05, 1.05));
    m.setPosition(base);
    add(prop, { hold: h, prop, rest: m, base, span: 5.5 * k });
  }

  private trunkFor(s: number, base: THREE.Vector3, side: number, size: number): Spot {
    const { path } = this.course;
    const u = path.across(base, s) + side * 0.5 * size;
    const line = path.lineAt(Math.max(0, s));
    const y = Math.max(line - 34, line + this.groundAt(s, u)) - 0.3;
    // Tall enough to stand well above the bough.
    const tall = Math.max(0.6, (base.y + 11 - y) / 34);
    return this.spot(s, u, y, size, s * 1.3, null, 20, tall / size);
  }

  private setSlides() {
    for (const sl of this.course.slides) {
      const n = Math.ceil(sl.at[sl.at.length - 1] / 1.4);
      const sides = 14;
      const thick = sl.kind === "tusk" ? 1.35 : 0.8;
      const at: number[] = [];
      const uv: number[] = [];
      const look: number[] = [];
      const index: number[] = [];
      const o = vec();
      const d = vec();
      for (let i = -3; i <= n + (sl.kind === "tusk" ? 3 : 1); i++) {
        const t = i / n;
        slideAlong(o, d, sl, Math.max(0, Math.min(1, t)) * sl.at[sl.at.length - 1]);
        const over = t < 0 ? i * 1.4 : t > 1 ? (i - n) * 1.4 : 0;
        const dir = new THREE.Vector3(d.x, d.y, d.z);
        const c = new THREE.Vector3(o.x, o.y, o.z).addScaledVector(dir, over);
        const z = new THREE.Vector3().crossVectors(dir, UP).normalize();
        const y = new THREE.Vector3().crossVectors(z, dir);
        const r =
          thick *
          (sl.kind === "tusk"
            ? lerp(1.35, 0.25, Math.max(0, t) ** 1.6)
            : lerp(1.2, 0.75, Math.max(0, t))) *
          (1 + 0.07 * wave(i * 0.5, 0, 4));
        c.addScaledVector(y, -r + 0.05);
        for (let j = 0; j <= sides; j++) {
          const a = (j / sides) * Math.PI * 2;
          const v = c
            .clone()
            .addScaledVector(z, Math.cos(a) * r)
            .addScaledVector(
              y,
              Math.sin(a) * r * (1 + (sl.kind === "tusk" ? 0 : 0.06 * wave(i * 0.6, j * 1.3, 7))),
            );
          at.push(v.x, v.y, v.z);
          uv.push((j / sides) * Math.max(1, Math.round(thick * 3)), (i * 1.4) / 2.6);
          look.push(
            1,
            sl.kind === "tusk"
              ? 0.1
              : Math.max(0, 0.35 + Math.sin(a) * 0.35 + 0.3 * wave(i * 0.35, j, 3)),
            0,
          );
        }
      }
      const rows = at.length / 3 / (sides + 1);
      for (let i = 0; i < rows - 1; i++)
        for (let j = 0; j < sides; j++) {
          const a = i * (sides + 1) + j;
          index.push(a, a + sides + 1, a + 1, a + 1, a + sides + 1, a + sides + 2);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute("aLook", new THREE.Float32BufferAttribute(look, 3));
      g.setIndex(index);
      g.computeVertexNormals();
      const nn = g.attributes.normal;
      const mid = (Math.floor(rows / 2) * (sides + 1) + Math.floor(sides / 4)) | 0;
      if (nn.getY(mid) < 0) {
        g.setIndex(index.flatMap((_, i) => (i % 3 ? [] : [index[i], index[i + 2], index[i + 1]])));
        g.computeVertexNormals();
      }
      this.made.push(g);
      const m = new THREE.Mesh(
        g,
        this.solid(
          sl.kind === "tusk" ? "bone.moss" : sl.kind === "root" ? "vine.moss" : "bark.moss",
          sl.kind === "tusk" ? "#b8ab94" : "#ffffff",
          "lens",
        ),
      );
      m.castShadow = m.receiveShadow = true;
      this.group.add(m);
    }
  }

  // --- Fruit and water -------------------------------------------------------------------------

  private setFruit() {
    for (const [kind, prop] of [
      ["fig", "figs"],
      ["sun", "sun"],
      ["leaf", "leaf"],
    ]) {
      const ids = this.course.fruit.filter((f) => f.kind === kind).map((f) => f.id);
      if (!ids.length) continue;
      const meshes = this.parts(prop).map((p) => {
        const m = new THREE.InstancedMesh(p.geometry, p.material, Math.min(24, ids.length));
        m.frustumCulled = false;
        m.count = 0;
        this.group.add(m);
        return m;
      });
      this.fruit.push({ kind, meshes, ids });
    }
  }

  private setWater() {
    if (!this.course.waters.length) return;
    this.waterMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uFlow: { value: 1 },
        uTint: { value: new THREE.Color("#cfe3e6") },
      },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
varying vec2 vUv; uniform float uTime; uniform float uFlow; uniform vec3 uTint;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float y = vUv.y * 34.0;
  float x = vUv.x * 18.0;
  float a = n(vec2(x * 1.6, y * 0.16 + uTime * 3.4)) * 0.55 + n(vec2(x * 4.5, y * 0.34 + uTime * 5.2)) * 0.3 + n(vec2(x * 11.0, y * 0.8 + uTime * 8.0)) * 0.2;
  float gap = n(vec2(x * 0.7, uTime * 0.8 + y * 0.05));
  float edge = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
  float body = smoothstep(0.32 + (1.0 - uFlow) * 0.55, 0.8 + (1.0 - uFlow) * 0.35, a + gap * 0.18);
  float foam = smoothstep(0.62, 0.86, a);
  gl_FragColor = vec4(mix(uTint * 0.62, vec3(0.96, 0.99, 1.0), foam), (body * 0.72 + 0.06 * uFlow) * edge);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    this.materials.push(this.waterMaterial);
    for (const w of this.course.waters) {
      const g = new THREE.PlaneGeometry(w.wide + 2, 36, 10, 1);
      // Bowed, so it has depth as you pass.
      const a = g.attributes.position;
      for (let i = 0; i < a.count; i++) a.setZ(i, Math.cos((a.getX(i) / w.wide) * Math.PI) * 0.9);
      this.made.push(g);
      const m = new THREE.Mesh(g, this.waterMaterial);
      this.course.path.place(p0, w.s, w.u, 0);
      m.position.set(p0.x, this.course.path.lineAt(w.s) + 3, p0.z);
      m.rotation.y = -this.course.path.yawAt(w.s);
      m.renderOrder = 5;
      this.waters.push(m);
      this.group.add(m);
    }
  }

  // --- Each frame ---------------------------------------------------------------------------------

  update(game: Game, eye: THREE.PerspectiveCamera, time: number, flow: number, fruit: boolean) {
    m4.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
    frustum.setFromProjectionMatrix(m4);
    eye.getWorldDirection(look);
    // Standing things: only when the view has moved enough to matter. Their margins cover the rest.
    if (this.lastFill.distanceToSquared(eye.position) > 1.5 || this.lastLook.dot(look) < 0.9995) {
      this.lastFill.copy(eye.position);
      this.lastLook.copy(look);
      for (const c of this.crowds) c.fill(eye.position, game.s, 24, frustum);
    }
    for (const g of this.holds.values()) this.showHolds(g.crowd, g.list, game);
    this.showFruit(game, fruit ? time : -1);
    if (this.waterMaterial) {
      this.waterMaterial.uniforms.uTime.value = time;
      this.waterMaterial.uniforms.uFlow.value = flow;
      for (const w of this.waters)
        w.visible = w.position.distanceToSquared(eye.position) < 120 * 120;
    }
  }

  private showHolds(crowd: Crowd, list: Shown[], game: Game) {
    let n = 0;
    const [first] = crowd.meshes;
    for (const x of list) {
      if (x.hold.s < game.s - 26) continue;
      if (x.hold.s > game.s + this.quality.far || n >= 26) break;
      if (game.gone(x.hold)) continue;
      m4.copy(x.rest);
      if (x.prop === "liana" || x.prop === "fur") {
        if (game.hold === x.hold && x.hold.kind === "liana") game.handOnVine(p0);
        else if (x.hold.kind === "liana") game.vineEnd(p0, x.hold);
        else {
          p0.x = x.base.x;
          p0.y = x.base.y - 1;
          p0.z = x.base.z;
          const b = game.bends.get(x.hold.id);
          if (b) {
            p0.x += b.x / 11;
            p0.z += b.z / 11;
          }
        }
        dir.set(x.base.x - p0.x, x.base.y - p0.y, x.base.z - p0.z).normalize();
        q.setFromUnitVectors(UP, dir);
        turnAbout(x.base);
      } else {
        const b =
          x.hold.kind === "liana" || x.hold.kind === "fur" ? undefined : game.bends.get(x.hold.id);
        if (b && x.span < 900) {
          // Turned about its root by as much as the hold has moved.
          at.setFromMatrixPosition(x.rest);
          dir
            .set(x.hold.a.x + x.hold.b.x, x.hold.a.y + x.hold.b.y, x.hold.a.z + x.hold.b.z)
            .multiplyScalar(0.5)
            .sub(x.base)
            .normalize();
          sz.copy(dir).multiplyScalar(x.span);
          sz.x += b.x;
          sz.y += b.y;
          sz.z += b.z;
          q.setFromUnitVectors(dir, sz.normalize());
          turnAbout(x.base);
        } else if (b) {
          m4.elements[13] += b.y;
          m4.elements[12] += b.x;
          m4.elements[14] += b.z;
        }
      }
      first.setMatrixAt(n++, m4);
    }
    for (const m of crowd.meshes) {
      if (m !== first)
        (m.instanceMatrix.array as Float32Array).set(
          (first.instanceMatrix.array as Float32Array).subarray(0, n * 16),
        );
      m.count = n;
      m.visible = n > 0;
      m.instanceMatrix.needsUpdate = true;
    }
  }

  private showFruit(game: Game, time: number) {
    const { fruit } = this.course;
    for (const g of this.fruit) {
      let n = 0;
      const most = g.meshes[0].instanceMatrix.count;
      for (const id of g.ids) {
        const f = fruit[id];
        if (time < 0 || f.s < game.s - 3 || game.eaten[id]) continue;
        if (f.s > game.s + 75 || n >= most) break;
        const bob = Math.sin(time * 1.6 + id) * 0.12;
        q.setFromAxisAngle(UP, g.kind === "fig" ? id : time * 0.9 + id);
        const k = g.kind === "leaf" ? 0.8 : g.kind === "sun" ? 1.05 : 0.55;
        m4.compose(at.set(f.at.x, f.at.y + bob, f.at.z), q, sz.set(k, k, k));
        for (const m of g.meshes) m.setMatrixAt(n, m4);
        n++;
      }
      for (const m of g.meshes) {
        m.count = n;
        m.visible = n > 0;
        m.instanceMatrix.needsUpdate = true;
      }
    }
  }

  dispose() {
    for (const g of this.made) g.dispose();
    for (const m of this.materials) m.dispose();
    this.group.traverse((o) => {
      if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
    });
    this.group.removeFromParent();
  }
}

/** Smooth made-up lumps, -1 to 1. */
export function wave(x: number, y: number, seed: number): number {
  const v = (i: number, j: number) => {
    const n = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453;
    return (n - Math.floor(n)) * 2 - 1;
  };
  const i = Math.floor(x);
  const j = Math.floor(y);
  const fx = x - i;
  const fy = y - j;
  const a = fx * fx * (3 - 2 * fx);
  const b = fy * fy * (3 - 2 * fy);
  return lerp(lerp(v(i, j), v(i + 1, j), a), lerp(v(i, j + 1), v(i + 1, j + 1), a), b);
}

const m4 = new THREE.Matrix4();
const m5 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const at = new THREE.Vector3();
const sz = new THREE.Vector3();
const dir = new THREE.Vector3();
const look = new THREE.Vector3();
const p0 = vec();
const p1 = vec();
const frustum = new THREE.Frustum();

/** m4, turned by q about a point. */
function turnAbout(c: THREE.Vector3) {
  m5.makeRotationFromQuaternion(q);
  m4.elements[12] -= c.x;
  m4.elements[13] -= c.y;
  m4.elements[14] -= c.z;
  m4.premultiply(m5);
  m4.elements[12] += c.x;
  m4.elements[13] += c.y;
  m4.elements[14] += c.z;
}
