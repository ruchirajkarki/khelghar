/**
 * The cave as real rock. The rules know a flat map of how far the walls are;
 * this carves that map into a solid block: hollows sink back, ledges and
 * overhangs stand out, water has run down it and left folds. On the plane the
 * bat flies in, the carving follows the map exactly, so what you see there is
 * what you bump into.
 */
import {
  type Cave,
  clearance,
  normalAt,
  poolAt,
  type Random,
  sample,
  seeded,
} from "@khelghar/echolight";
import * as THREE from "three";
import type { Models } from "./assets";
import type { Quality } from "./quality";

/** The front of the block, and how deep its widest hollows go. */
const FRONT = 1.7;
const DEEP = 7.6;
const BACK = -DEEP - 1.3;
/** One mesh covers this many units each way, so whole pieces can be skipped. */
const CHUNK = 7.6;
/** Rock drawn past the map's edge. */
const MARGIN = 4;

// --- Noise -------------------------------------------------------------------

const N = 64;
const table = (() => {
  const t = new Float32Array(N * N * N);
  const r = seeded("rock");
  for (let i = 0; i < t.length; i++) t[i] = r() * 2 - 1;
  return t;
})();

/** Smooth noise, about -1 to 1. Fast: this runs millions of times a cave. */
function noise(x: number, y: number, z: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  const fx = x - i;
  const fy = y - j;
  const fz = z - k;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const w = fz * fz * (3 - 2 * fz);
  const i0 = i & 63;
  const i1 = (i + 1) & 63;
  const j0 = (j & 63) << 6;
  const j1 = ((j + 1) & 63) << 6;
  const k0 = (k & 63) << 12;
  const k1 = ((k + 1) & 63) << 12;
  const a = table[k0 + j0 + i0] * (1 - u) + table[k0 + j0 + i1] * u;
  const b = table[k0 + j1 + i0] * (1 - u) + table[k0 + j1 + i1] * u;
  const c = table[k1 + j0 + i0] * (1 - u) + table[k1 + j0 + i1] * u;
  const d = table[k1 + j1 + i0] * (1 - u) + table[k1 + j1 + i1] * u;
  return (a * (1 - v) + b * v) * (1 - w) + (c * (1 - v) + d * v) * w;
}

const step = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// --- The carving ---------------------------------------------------------------

/** How much running water has smoothed the rock here: 0 raw, 1 flowstone. */
export function flowAt(x: number, y: number, z: number): number {
  return step(
    0.12,
    0.42,
    noise(x * 0.17 + 9, y * 0.09, z * 0.2 + 4) + 0.25 * noise(x * 0.5, y * 0.2, z * 0.5),
  );
}

/** Room around a spot, from the map alone: positive in the open. */
function hollow(s: number, z: number): number {
  if (z <= 0) return s + 1.35 * Math.log(Math.max(1e-4, 1 + z / DEEP));
  // In front of the bat the rock curls away, so nothing hides the way through.
  return s + z * 0.42;
}

/** What wind, water and breakage did to it. */
function carve(x: number, y: number, z: number, bed: number): number {
  // Next to nothing on the bat's own plane.
  const free = step(0.2, 2.1, Math.abs(z)) * (z > 0 ? 0.6 : 1);
  const flow = flowAt(x, y, z);
  const raw = 1 - flow;
  let d =
    0.95 * noise(x * 0.27, y * 0.3, z * 0.33 + 7) + 0.5 * noise(x * 0.62 + 3, y * 0.7, z * 0.66);
  // Beds of harder rock stand out as ledges, undercut below.
  const lift = y * (0.62 + bed * 0.2) + 1.3 * noise(x * 0.11, 3.3, z * 0.13) + x * 0.07;
  const layer = Math.floor(lift);
  const t = lift - layer;
  const hard = table[(layer * 37) & 4095] * 0.5 + 0.5;
  d -= raw * (0.2 + 0.55 * hard) * bed * (step(0.0, 0.16, t) - step(0.52, 1, t) - 0.35);
  // Hollows licked out by slow water.
  const c1 = noise(x * 1.35, y * 1.5, z * 1.35 + 11);
  d += raw * 0.34 * Math.abs(c1) + 0.13 * noise(x * 2.7, y * 2.9, z * 2.7);
  // Folds of flowstone hang straight down.
  const q = noise(x * 0.35, y * 0.1, z * 0.35 + 21) * 2.6;
  const fold = Math.abs(Math.sin(x * 2.3 + z * 1.9 + q * 2.2 + 0.5 * noise(x, y * 0.35, z)));
  d -= flow * (0.42 * (1 - fold) + 0.12 * Math.sin(y * 3.1 + q * 3) - 0.1);
  // Cracks.
  const crack = Math.abs(noise(x * 0.75 + 31, y * 0.55, z * 0.75));
  d += raw * 0.42 * step(0.075, 0.0, crack);
  return d * (0.09 + 0.91 * free);
}

export interface Rock {
  /** Room around a spot in the carved rock: positive in the open. */
  room: (x: number, y: number, z: number) => number;
  /** The way out of the rock at a spot. */
  normal: (x: number, y: number, z: number) => THREE.Vector3;
}

const BEDS: Record<Cave["rock"], number> = { chalk: 0.75, slate: 1.15, rust: 1.35, deep: 0.85 };

export function makeRock(cave: Cave): Rock {
  const bed = BEDS[cave.rock];
  const edge = (x: number, y: number) => Math.max(-x, -y, x - cave.width, y - cave.height, 0);
  const room = (x: number, y: number, z: number) => {
    const s = clearance(cave, x, y) - edge(x, y);
    const h = hollow(s, z);
    const lip = z - FRONT - 0.35 * noise(x * 0.4, y * 0.4, 50);
    if (h < -2.2 || h > 2.6) return Math.max(h, lip);
    return Math.max(h + carve(x, y, z, bed), lip);
  };
  const normal = (x: number, y: number, z: number) => {
    const e = 0.12;
    return new THREE.Vector3(
      room(x + e, y, z) - room(x - e, y, z),
      room(x, y + e, z) - room(x, y - e, z),
      room(x, y, z + e) - room(x, y, z - e),
    ).normalize();
  };
  return { room, normal };
}

// --- Meshes --------------------------------------------------------------------

/** Positions, normals and four bytes a corner: moss, flowstone, thinness, shade. */
class Heap {
  position: number[] = [];
  normal: number[] = [];
  mix: number[] = [];
  uv: number[] = [];
  index: number[] = [];

  get count() {
    return this.position.length / 3;
  }

  add(
    g: THREE.BufferGeometry,
    m: THREE.Matrix4,
    mix: (
      x: number,
      y: number,
      z: number,
      shade: number,
      thin: number,
    ) => [number, number, number, number],
  ) {
    const base = this.count;
    const nm = NM.getNormalMatrix(m);
    const { position, normal, aShade, uv } = g.attributes;
    for (let i = 0; i < position.count; i++) {
      P.fromBufferAttribute(position, i).applyMatrix4(m);
      Q.fromBufferAttribute(normal, i).applyMatrix3(nm).normalize();
      this.position.push(P.x, P.y, P.z);
      this.normal.push(Q.x * 127, Q.y * 127, Q.z * 127, 0);
      const o = mix(P.x, P.y, P.z, aShade.getX(i), aShade.getY(i));
      this.mix.push(o[0] * 255, o[1] * 255, o[2] * 255, o[3] * 255);
      if (uv) this.uv.push(uv.getX(i), uv.getY(i));
    }
    if (g.index) for (const i of g.index.array) this.index.push(base + i);
  }

  build(cave: Cave, withUv = false): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(Int8Array.from(this.normal), 4, true));
    g.setAttribute("aMix", new THREE.BufferAttribute(Uint8Array.from(this.mix), 4, true));
    if (withUv) g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    if (cave.pools.length && !withUv) {
      // Water fills the open part of the cave, never the bank in front of it.
      const open = new Uint8Array(this.count * 4);
      for (let i = 0; i < this.count; i++)
        open[i * 4] =
          255 * step(-0.35, 0.2, clearance(cave, this.position[i * 3], this.position[i * 3 + 1]));
      g.setAttribute("aOpen", new THREE.BufferAttribute(open, 4, true));
    }
    g.setIndex(
      this.count > 65535
        ? new THREE.BufferAttribute(Uint32Array.from(this.index), 1)
        : new THREE.BufferAttribute(Uint16Array.from(this.index), 1),
    );
    g.computeBoundingSphere();
    return g;
  }
}

const P = new THREE.Vector3();
const Q = new THREE.Vector3();
const NM = new THREE.Matrix3();
const UP = new THREE.Vector3(0, 1, 0);
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** One block of rock, meshed with surface nets. */
function carveChunk(cave: Cave, rock: Rock, x0: number, y0: number, cell: number, into: Heap) {
  const n = Math.round(CHUNK / cell) + 2;
  const nz = Math.ceil((FRONT + 0.7 - BACK) / cell) + 1;
  const h = cell;
  const at = (i: number, j: number, k: number) => (k * n + j) * n + i;
  const f = new Float32Array(n * n * nz);
  let any = false;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = x0 + (i - 0.5) * h;
      const y = y0 + (j - 0.5) * h;
      for (let k = 0; k < nz; k++) {
        const v = rock.room(x, y, BACK + k * h);
        f[at(i, j, k)] = v;
        if (v > 0) any = true;
      }
    }
  }
  if (!any) return;
  const vert = new Int32Array(n * n * nz).fill(-1);
  const g = (i: number, j: number, k: number) =>
    f[
      at(
        Math.min(n - 1, Math.max(0, i)),
        Math.min(n - 1, Math.max(0, j)),
        Math.min(nz - 1, Math.max(0, k)),
      )
    ];
  /** The grid's own value between its nodes. */
  const inside = (x: number, y: number, z: number) => {
    const a = (x - x0) / h + 0.5;
    const b = (y - y0) / h + 0.5;
    const c = (z - BACK) / h;
    const i = Math.floor(a);
    const j = Math.floor(b);
    const k = Math.floor(c);
    const u = a - i;
    const v = b - j;
    const w = c - k;
    const s = (kk: number) =>
      (g(i, j, kk) * (1 - u) + g(i + 1, j, kk) * u) * (1 - v) +
      (g(i, j + 1, kk) * (1 - u) + g(i + 1, j + 1, kk) * u) * v;
    return s(k) * (1 - w) + s(k + 1) * w;
  };
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        let mask = 0;
        for (let q = 0; q < 8; q++) {
          if (f[at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))] > 0) mask |= 1 << q;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let c = 0;
        for (let e = 0; e < 12; e++) {
          const p = EDGES[e * 2];
          const r = EDGES[e * 2 + 1];
          if (((mask >> p) & 1) === ((mask >> r) & 1)) continue;
          const a = f[at(i + (p & 1), j + ((p >> 1) & 1), k + (p >> 2))];
          const b = f[at(i + (r & 1), j + ((r >> 1) & 1), k + (r >> 2))];
          const t = a / (a - b);
          sx += (p & 1) + ((r & 1) - (p & 1)) * t;
          sy += ((p >> 1) & 1) + (((r >> 1) & 1) - ((p >> 1) & 1)) * t;
          sz += (p >> 2) + ((r >> 2) - (p >> 2)) * t;
          c++;
        }
        const x = x0 + (i - 0.5 + sx / c) * h;
        const y = y0 + (j - 0.5 + sy / c) * h;
        const z = BACK + (k + sz / c) * h;
        vert[at(i, j, k)] = into.count;
        into.position.push(x, y, z);
        const e = h * 0.7;
        Q.set(
          inside(x + e, y, z) - inside(x - e, y, z),
          inside(x, y + e, z) - inside(x, y - e, z),
          inside(x, y, z + e) - inside(x, y, z - e),
        ).normalize();
        into.normal.push(Q.x * 127, Q.y * 127, Q.z * 127, 0);
        // Nooks are dark: how much less open it is than flat rock would be.
        let shade = 1;
        for (const [d, w] of NOOK) {
          shade -= w * Math.max(0, 1 - inside(x + Q.x * d, y + Q.y * d, z + Q.z * d) / (d * 0.8));
        }
        const s = clearance(cave, x, y) - Math.max(-x, -y, x - cave.width, y - cave.height, 0);
        // Sound only soaks a little way into rock, so its cut face fades out.
        const buried = (step(-1.65, -0.3, s) * (1 - step(0.9, FRONT, z) * 0.7)) ** 2;
        const moss =
          sample(cave, cave.moss, x, y) *
          step(-0.2, 0.5, noise(x * 0.8, y * 0.8, z * 0.8) + 0.45 + Q.y * 0.3);
        into.mix.push(
          moss * 255,
          flowAt(x, y, z) * 255,
          0,
          Math.max(0, Math.min(1, shade)) * buried * 255,
        );
      }
    }
  }
  // A face for every edge of the grid that passes through the surface.
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < n - 1; j++) {
      for (let i = 1; i < n - 1; i++) {
        const a = f[at(i, j, k)] > 0;
        for (let axis = 0; axis < 3; axis++) {
          const b =
            f[at(i + (axis === 0 ? 1 : 0), j + (axis === 1 ? 1 : 0), k + (axis === 2 ? 1 : 0))] > 0;
          if (a === b) continue;
          const [du, dv] = AROUND[axis];
          const p = vert[at(i, j, k)];
          const q = vert[at(i - du[0], j - du[1], k - du[2])];
          const r = vert[at(i - du[0] - dv[0], j - du[1] - dv[1], k - du[2] - dv[2])];
          const s = vert[at(i - dv[0], j - dv[1], k - dv[2])];
          if (p < 0 || q < 0 || r < 0 || s < 0) continue;
          // The black face at the front is one flat sheet, made elsewhere.
          const top = into.position[p * 3 + 2];
          if (
            top > FRONT - 0.5 &&
            clearance(cave, into.position[p * 3], into.position[p * 3 + 1]) < -2.3
          )
            continue;
          if (a) into.index.push(p, r, q, p, s, r);
          else into.index.push(p, q, r, p, r, s);
        }
      }
    }
  }
}

const NOOK = [
  [0.45, 0.22],
  [1.1, 0.28],
  [2.2, 0.26],
];
// prettier-ignore
const EDGES = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];
const AROUND: [number[], number[]][] = [
  [
    [0, 1, 0],
    [0, 0, 1],
  ],
  [
    [0, 0, 1],
    [1, 0, 0],
  ],
  [
    [1, 0, 0],
    [0, 1, 0],
  ],
];

/** Solid black over the uncut rock, so nothing shows through from behind. */
function face(cave: Cave): THREE.BufferGeometry {
  const s = 1.1;
  const position: number[] = [];
  const nx = Math.ceil((cave.width + MARGIN * 2) / s);
  const ny = Math.ceil((cave.height + MARGIN * 2) / s);
  const deep = (x: number, y: number) =>
    clearance(cave, x, y) - Math.max(-x, -y, x - cave.width, y - cave.height, 0) < -1.75;
  for (let j = 0; j < ny; j++) {
    let from = -1;
    const y = -MARGIN + j * s;
    for (let i = 0; i <= nx; i++) {
      const x = -MARGIN + i * s;
      const solid = i < nx && deep(x, y) && deep(x + s, y) && deep(x, y + s) && deep(x + s, y + s);
      if (solid && from < 0) from = x;
      if (!solid && from >= 0) {
        position.push(
          from,
          y,
          1.2,
          x,
          y,
          1.2,
          x,
          y + s,
          1.2,
          from,
          y,
          1.2,
          x,
          y + s,
          1.2,
          from,
          y + s,
          1.2,
        );
        from = -1;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  return g;
}

// --- What grows in it ------------------------------------------------------------

function stand(at: THREE.Vector3, up: THREE.Vector3, turn: number, size: THREE.Vector3 | number) {
  const q = new THREE.Quaternion()
    .setFromUnitVectors(UP, up.clone().normalize())
    .multiply(new THREE.Quaternion().setFromAxisAngle(UP, turn));
  return new THREE.Matrix4().compose(at, q, typeof size === "number" ? v3(size, size, size) : size);
}

interface Growth {
  /** Goes in with the rock, and wears its texture. */
  stone: (x: number, y: number) => Heap;
  /** Has a texture of its own. */
  props: (x: number, y: number) => Heap;
  crystal: (x: number, y: number) => Heap;
}

function dress(cave: Cave, rock: Rock, models: Models, random: Random, growth: number, to: Growth) {
  const { room, normal } = rock;
  /** From an open spot, how far to the rock straight up or down. */
  const reach = (x: number, y: number, z: number, dir: number) => {
    let d = 0;
    while (d < 14 && room(x, y + dir * d, z) > 0.04) d += 0.09;
    return d;
  };
  const keepClear = [
    cave.start,
    cave.exit,
    ...cave.pups,
    ...cave.perches,
    ...cave.crystals,
    ...cave.stones,
    ...cave.drips,
  ];
  const busy = (x: number, y: number, z: number, r: number) =>
    z > -1.6 && keepClear.some((p) => Math.hypot(p.x - x, p.y - y) < r);
  const stood: THREE.Vector4[] = [];
  const room4 = (p: THREE.Vector3, r: number) =>
    stood.every((s) => (s.x - p.x) ** 2 + (s.y - p.y) ** 2 + (s.z - p.z) ** 2 > (s.w + r) ** 2);
  const stone = (name: string, m: THREE.Matrix4, p: THREE.Vector3, flow: number, foot = 0) => {
    to.stone(p.x, p.y).add(models(name), m, (x, y, z, shade, thin) => {
      // Its foot sits in shadow, in the rock it grew from.
      const near = foot ? step(0, foot, Math.abs(y - p.y)) * 0.45 + 0.55 : 1;
      const wet = sample(cave, cave.moss, x, y);
      return [
        wet * 0.5,
        flow,
        thin,
        shade * near * step(-1.65, -0.4, clearance(cave, x, y)) * (z > 1.2 ? 0.6 : 1),
      ];
    });
  };
  const own = (h: Heap, name: string, m: THREE.Matrix4) =>
    h.add(models(name), m, (_x, _y, _z, shade, thin) => [0, 0, thin, shade]);

  const tries = Math.round(cave.width * cave.height * 1.5 * growth);
  for (let k = 0; k < tries; k++) {
    const x = random() * cave.width;
    const y = random() * cave.height;
    const pick = random();
    const spin = random() * 6.28;
    const back = random() ** 0.75;
    const s = clearance(cave, x, y);
    if (s < 0.3) continue;
    // Never on the plane the bat flies in: only behind it.
    const z = -1.15 - back * 5.6;
    if (room(x, y, z) < 0.25) continue;
    const up = reach(x, y, z, 1);
    const down = reach(x, y, z, -1);
    const gap = up + down;
    if (gap < 1.1 || gap > 13) continue;
    const roof = v3(x, y + up, z);
    const floor = v3(x, y - down, z);
    // Leave the way out open to the sky.
    if (cave.exit !== cave.start && Math.hypot(cave.exit.x - x, cave.exit.y - 1.6 - y) < 6.2)
      continue;
    if (busy(x, roof.y, z, 1.2) || busy(x, floor.y, z, 1.1)) continue;
    const mossy = sample(cave, cave.moss, x, roof.y - 0.3);
    const wetFloor = poolAt(cave, x, floor.y + 0.3) >= 0;
    // Dripstone gathers where water comes through.
    const drippy = noise(x * 0.33 + 5, roof.y * 0.33, z * 0.4) + 0.35;
    const big = z < -3.2 ? 1.45 : 1;
    if (mossy > 0.3) continue;
    if (pick < 0.5) {
      if (random() > drippy || !room4(roof, 0.42)) continue;
      if (gap > 2.4 && gap < 6.4 && z < -2.9 && random() < 0.16) {
        const w = 0.7 + random() * 0.5;
        const mid = v3(x, (roof.y + floor.y) / 2, z);
        stone("column", stand(mid, UP, spin, v3(w, gap / 4 + 0.05, w)), mid, 0.85);
        stood.push(
          new THREE.Vector4(roof.x, roof.y, roof.z, 0.9),
          new THREE.Vector4(floor.x, floor.y, floor.z, 0.9),
        );
        continue;
      }
      const kind = random();
      if (kind < 0.16) {
        const m = stand(
          roof.clone().add(v3(0, 0.12, 0)),
          UP,
          spin,
          v3(1, Math.min(1.4, (gap * 0.4) / 1.2), 1).multiplyScalar(0.9 + random() * 0.4),
        );
        stone("straws", m, roof, 0.7);
        stood.push(new THREE.Vector4(roof.x, roof.y, roof.z, 0.45));
        continue;
      }
      if (kind < 0.3 && gap > 2) {
        const size = Math.min(1.5, gap / 2.6) * (0.75 + random() * 0.45);
        // Curtains hang along the line the water took.
        stone(
          random() < 0.6 ? "curtain_a" : "curtain_b",
          stand(roof.clone().add(v3(0, 0.16, 0)), UP, -0.5 + random() * 1.5, size),
          roof,
          1,
        );
        stood.push(new THREE.Vector4(roof.x, roof.y, roof.z, 0.85));
        continue;
      }
      const name = kind < 0.5 ? "drip_a" : kind < 0.76 ? "drip_b" : "drip_c";
      const tall = name === "drip_a" ? 2.6 : name === "drip_b" ? 1.6 : 0.9;
      const long = Math.min((0.65 + random() * 0.85) * big, (gap * 0.62) / tall);
      const wide = (0.7 + random() * 0.6) * big * Math.min(1, 0.5 + long * 0.5);
      stone(
        name,
        stand(
          roof.clone().add(v3(0, 0.1 + 0.22 * wide, 0)),
          v3((random() - 0.5) * 0.08, 1, 0.04),
          spin,
          v3(wide, long, wide),
        ),
        roof,
        0.75,
        0.5,
      );
      stood.push(new THREE.Vector4(roof.x, roof.y, roof.z, 0.3 * wide));
      // What it dropped has built up underneath.
      if (!wetFloor && gap > 1.8 && random() < 0.6 && room4(floor, 0.35)) {
        const w = wide * (0.8 + random() * 0.4);
        const t = Math.min(1.2, ((gap - long * tall) * 0.6) / 1.7) * (0.6 + random() * 0.6);
        stone(
          random() < 0.55 ? "mound_a" : "mound_b",
          stand(floor.clone().add(v3(0, -0.12, 0)), UP, spin, v3(w, t, w)),
          floor,
          0.8,
          0.4,
        );
        stood.push(new THREE.Vector4(floor.x, floor.y, floor.z, 0.45 * w));
      }
    } else if (!wetFloor || pick < 0.62) {
      const n = normal(floor.x, floor.y + 0.05, floor.z);
      if (n.y < 0.45) continue;
      const lean = v3(n.x * 0.6, 1, n.z * 0.6);
      if (pick < 0.86) {
        // Rubble lies in drifts: a big one, with small ones about its feet.
        const size = 0.25 + random() ** 2.2 * 1.05;
        if (noise(x * 0.4, 9, z * 0.4) < -0.25 || !room4(floor, size * 0.45)) continue;
        const r = Math.floor(random() * 5);
        const m = stand(
          floor.clone().add(v3(0, -0.12 * size, 0)),
          lean,
          spin,
          v3(size, size * (0.7 + random() * 0.4), size),
        );
        stone(`rubble_${r}`, m, floor, 0.1, 0.12);
        stood.push(new THREE.Vector4(floor.x, floor.y, floor.z, size * 0.45));
      } else if (!wetFloor && pick < 0.94 && room4(floor, 0.3)) {
        own(to.props(x, floor.y), "mushrooms", stand(floor, lean, spin, 0.55 + random() * 0.65));
        stood.push(new THREE.Vector4(floor.x, floor.y, floor.z, 0.3));
      }
    }
  }
  // Moss wherever the map says the walls are soft with it.
  const cushions = Math.round(cave.width * cave.height * 1.5 * growth);
  for (let k = 0; k < cushions; k++) {
    const x = random() * cave.width;
    const y = random() * cave.height;
    const pick = random();
    const spin = random() * 6.28;
    const size = 0.75 + random() * 0.75;
    if (sample(cave, cave.moss, x, y) < 0.45 || clearance(cave, x, y) < 0) continue;
    // Out from the bat's plane to whatever rock is behind.
    let z = -0.5;
    while (z > BACK && room(x, y, z) > 0.05) z -= 0.12;
    const n = normal(x, y, z);
    const p = v3(x, y, z);
    if (!room4(p, 0.42 * size)) continue;
    to.stone(x, y).add(
      models(pick < 0.6 ? "moss_a" : "moss_b"),
      stand(p, n, spin, size),
      (_x, _y, _z, shade) => [1, 0, 0.35, shade * 0.9],
    );
    stood.push(new THREE.Vector4(x, y, z, 0.3 * size));
  }
  for (const c of cave.crystals) {
    const n = normalAt(cave, c.x, c.y);
    const p = v3(c.x - n.x * 0.42, c.y - n.y * 0.42, -0.75);
    const h = to.crystal(c.x, c.y);
    own(h, "crystal_a", stand(p, v3(n.x, n.y, 0.4), random() * 6, 1));
    own(
      h,
      "crystal_b",
      stand(
        p.clone().add(v3(n.y * 0.85, -n.x * 0.85, -0.8)),
        v3(n.x + n.y * 0.5, n.y - n.x * 0.5, 0.55),
        random() * 6,
        1,
      ),
    );
    for (let k = 0; k < 4; k++) {
      const a = (k - 1.5) * 0.7;
      const q = p.clone().add(v3(n.y * a, -n.x * a, 0.15 - Math.abs(a) * 0.5));
      own(
        h,
        "crystal_c",
        stand(
          q,
          v3(n.x - n.y * a * 0.5, n.y + n.x * a * 0.5, 0.35),
          random() * 6,
          0.7 + random() * 0.5,
        ),
      );
    }
  }
  for (const p of cave.perches)
    own(to.props(p.x, p.y), "perch", stand(v3(p.x, p.y + 0.12, -0.08), UP, 0, 1.05));
  for (const h of cave.hunters) {
    if (h.kind !== "snag") continue;
    // What it left on the nearest floor.
    const z = -1.6;
    const x = h.x + normalAt(cave, h.x, h.y).x * 0.9;
    const d = room(x, h.y, z) > 0 ? reach(x, h.y, z, -1) : 99;
    if (d < 9 && poolAt(cave, x, h.y - d + 0.3) < 0) {
      own(
        to.props(x, h.y - d),
        "bones",
        stand(v3(x, h.y - d + 0.02, z), normal(x, h.y - d + 0.05, z), random() * 6, 0.85),
      );
    }
  }
}

// --- All together ----------------------------------------------------------------

export interface RockMeshes {
  /** Pieces of cave, each with its own bounds. */
  stone: THREE.BufferGeometry[];
  props: THREE.BufferGeometry[];
  crystal: THREE.BufferGeometry[];
  face: THREE.BufferGeometry;
}

/** Build a cave a piece at a time. Each yield is a chance to let the page breathe. */
export function* buildRock(cave: Cave, models: Models, q: Quality): Generator<void, RockMeshes> {
  const rock = makeRock(cave);
  const nx = Math.ceil((cave.width + MARGIN * 2) / CHUNK);
  const ny = Math.ceil((cave.height + MARGIN * 2) / CHUNK);
  const heaps = () => Array.from({ length: nx * ny }, () => new Heap());
  const stone = heaps();
  const props = heaps();
  const crystal = heaps();
  const pick = (all: Heap[]) => (x: number, y: number) => {
    const i = Math.min(nx - 1, Math.max(0, Math.floor((x + MARGIN) / CHUNK)));
    const j = Math.min(ny - 1, Math.max(0, Math.floor((y + MARGIN) / CHUNK)));
    return all[j * nx + i];
  };
  // Cells that fit the pieces exactly, so neighbours meet without a gap.
  const cell = CHUNK / Math.round(CHUNK / q.cell);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      carveChunk(cave, rock, i * CHUNK - MARGIN, j * CHUNK - MARGIN, cell, stone[j * nx + i]);
      yield;
    }
  }
  dress(cave, rock, models, seeded(`dress:${cave.id}`), q.growth, {
    stone: pick(stone),
    props: pick(props),
    crystal: pick(crystal),
  });
  yield;
  const full = (all: Heap[], uv: boolean) =>
    all.filter((h) => h.index.length).map((h) => h.build(cave, uv));
  return {
    stone: full(stone, false),
    props: full(props, true),
    crystal: full(crystal, true),
    face: face(cave),
  };
}

/** Each pool's surface, and the face you look at it through. */
export function buildWater(cave: Cave): THREE.BufferGeometry | null {
  if (!cave.pools.length) return null;
  const position: number[] = [];
  const normal: number[] = [];
  const bank: number[] = [];
  const index: number[] = [];
  const sheet = (
    nx: number,
    ny: number,
    at: (u: number, v: number) => [number, number, number],
    n: number[],
  ) => {
    const base = position.length / 3;
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const [x, y, z] = at(i / nx, j / ny);
        position.push(x, y, z);
        normal.push(...n);
        // Water stops at the bank, not a little inside it.
        bank.push(Math.min(1, Math.max(0, clearance(cave, x, y - 0.1) * 2 + 0.55)));
      }
    }
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const a = base + j * (nx + 1) + i;
        index.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1);
      }
    }
  };
  for (const p of cave.pools) {
    const w = p.right - p.left;
    const low = p.bottom - 0.6;
    const nx = Math.ceil(w / 0.45);
    sheet(nx, 6, (u, v) => [p.left + u * w, low + v * (p.y - low), 0.9], [0, 0, 1]);
    sheet(nx, 18, (u, v) => [p.left + u * w, p.y, 0.9 - v * 8.2], [0, 1, 0]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute("aBank", new THREE.Float32BufferAttribute(bank, 1));
  g.setIndex(index);
  return g;
}

/** How far back the rock is behind a spot on the bat's plane. */
export function depthAt(rock: Rock, x: number, y: number, from = 0): number {
  let z = from;
  while (z > BACK && rock.room(x, y, z) > 0.03) z -= 0.14;
  return z;
}
