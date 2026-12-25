/** Builds what stands still in a place: walls, roofs, furniture, houses round about. */
import { type Game, type Place, type PropDef, type Solid, vec } from "@khelghar/high-pressure";
import * as THREE from "three";
import type { Assets } from "./assets";
import { Bag, KEEP } from "./bag";
import { GLOW, LAYERS, layerOf, linear, TILE } from "./surfaces";

const CHUNK = 18;
const WHITE = [1, 1, 1] as const;
const L = (n: (typeof LAYERS)[number]) => LAYERS.indexOf(n);

interface BoxLook {
  layer: number;
  code: number;
  c: readonly number[];
  bevel: number;
  /** Lay the surface on by where it is in the world, so joined walls match. */
  world: boolean;
  shade?: number;
}

/** A box (turned any way) with its edges eased. m is row by row, as in Solid. */
export function putBox(
  bag: Bag,
  c: { x: number; y: number; z: number },
  h: { x: number; y: number; z: number },
  m: readonly number[],
  look: BoxLook,
) {
  const tile = TILE[LAYERS[look.layer]];
  const H = [h.x, h.y, h.z];
  const b = Math.min(look.bevel, h.x * 0.4, h.y * 0.4, h.z * 0.4);
  const at: number[][] = [];
  const corner = (axis: number, s: number[]) =>
    at[axis][(s[0] > 0 ? 1 : 0) + (s[1] > 0 ? 2 : 0) + (s[2] > 0 ? 4 : 0)];
  for (let a = 0; a < 3; a++) {
    at.push([]);
    const u = (a + 1) % 3;
    const v = (a + 2) % 3;
    for (let k = 0; k < 8; k++) {
      const s = [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1];
      const p = [0, 0, 0];
      p[a] = s[a] * H[a];
      p[u] = s[u] * (H[u] - b);
      p[v] = s[v] * (H[v] - b);
      const wx = c.x + m[0] * p[0] + m[1] * p[1] + m[2] * p[2];
      const wy = c.y + m[3] * p[0] + m[4] * p[1] + m[5] * p[2];
      const wz = c.z + m[6] * p[0] + m[7] * p[1] + m[8] * p[2];
      const q = look.world ? [wx, wy, wz] : [p[0] + H[0], p[1] + H[1], p[2] + H[2]];
      // Across, then up. Floors run their boards the long way.
      let U = a === 0 ? q[2] : q[0];
      let V = a === 1 ? q[2] : q[1];
      if (a === 1 && H[2] > H[0]) {
        U = q[2];
        V = q[0];
      }
      at[a].push(
        bag.vertex(
          wx,
          wy,
          wz,
          m[a] * s[a],
          m[3 + a] * s[a],
          m[6 + a] * s[a],
          U / tile,
          V / tile,
          look.c,
          look.shade ?? 1,
          look.layer,
          look.code,
        ),
      );
    }
  }
  const face = (q: number[], n: number[]) => {
    // Wind it to face outwards.
    const xyz = (i: number) => [bag.p[i * 3], bag.p[i * 3 + 1], bag.p[i * 3 + 2]];
    const [p0, p1, p2] = [xyz(q[0]), xyz(q[1]), xyz(q[2])];
    const e = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const f = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
    const w =
      (e[1] * f[2] - e[2] * f[1]) * n[0] +
      (e[2] * f[0] - e[0] * f[2]) * n[1] +
      (e[0] * f[1] - e[1] * f[0]) * n[2];
    const o = w < 0 ? [...q].reverse() : q;
    bag.tri(o[0], o[1], o[2]);
    if (o.length === 4) bag.tri(o[0], o[2], o[3]);
  };
  const dir = (s: number[]) => [
    m[0] * s[0] + m[1] * s[1] + m[2] * s[2],
    m[3] * s[0] + m[4] * s[1] + m[5] * s[2],
    m[6] * s[0] + m[7] * s[1] + m[8] * s[2],
  ];
  for (let a = 0; a < 3; a++)
    for (const s of [-1, 1]) {
      const u = (a + 1) % 3;
      const v = (a + 2) % 3;
      const n = [0, 0, 0];
      n[a] = s;
      const q = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([i, j]) => {
        const g = [0, 0, 0];
        g[a] = s;
        g[u] = i;
        g[v] = j;
        return corner(a, g);
      });
      face(q, dir(n));
    }
  if (b <= 0) return;
  for (let a = 0; a < 3; a++) {
    const u = (a + 1) % 3;
    const v = (a + 2) % 3;
    for (const i of [-1, 1])
      for (const j of [-1, 1]) {
        const g0 = [0, 0, 0];
        g0[u] = i;
        g0[v] = j;
        const g1 = [...g0];
        g0[a] = -1;
        g1[a] = 1;
        face(
          [corner(u, g0), corner(v, g0), corner(v, g1), corner(u, g1)],
          dir([...g0.map((x, k) => (k === a ? 0 : x))]),
        );
      }
  }
  for (const i of [-1, 1])
    for (const j of [-1, 1])
      for (const k of [-1, 1]) {
        const g = [i, j, k];
        face([corner(0, g), corner(1, g), corner(2, g)], dir(g));
      }
}

const UPRIGHT = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const turned = (yaw: number) => {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return [c, 0, s, 0, 1, 0, -s, 0, c];
};

function putCyl(bag: Bag, s: Solid, look: BoxLook) {
  const { c, h } = s;
  const seg = Math.max(14, Math.min(40, Math.round(h.x * 12)));
  const tile = TILE[LAYERS[look.layer]];
  const b = Math.min(0.06, h.x * 0.2, h.y * 0.3);
  const rows: [number, number, number, number][] = [
    [h.x, -h.y, 1, 0],
    [h.x, h.y - b, 1, 0],
    [h.x - b, h.y, 0, 1],
  ];
  const base = bag.size;
  for (const [r, y, nr, ny] of rows)
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const x = Math.cos(a);
      const z = Math.sin(a);
      const u = ny ? (c.x + x * r) / tile : (a * h.x) / tile;
      const v = ny ? (c.z + z * r) / tile : (c.y + y) / tile;
      bag.vertex(
        c.x + x * r,
        c.y + y,
        c.z + z * r,
        x * nr,
        ny,
        z * nr,
        u,
        v,
        look.c,
        1,
        look.layer,
        look.code,
      );
    }
  const mid = bag.vertex(
    c.x,
    c.y + h.y,
    c.z,
    0,
    1,
    0,
    c.x / tile,
    c.z / tile,
    look.c,
    1,
    look.layer,
    look.code,
  );
  const w = seg + 1;
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < seg; i++) {
      const q = base + j * w + i;
      bag.tri(q, q + w, q + w + 1);
      bag.tri(q, q + w + 1, q + 1);
    }
  for (let i = 0; i < seg; i++) bag.tri(base + 2 * w + i, mid, base + 2 * w + i + 1);
}

export interface Pane {
  solid: Solid;
}

export interface Built {
  group: THREE.Group;
  /** Glass that can break: one instance each. */
  glass: THREE.InstancedMesh;
  panes: Solid[];
  /** Floors that can fall, each its own mesh. */
  floors: Map<number, THREE.Mesh>;
  signs: THREE.Mesh[];
}

const SIGNS: Record<string, string> = {
  bakery: "CRUMB & DAUGHTER",
  toys: "PUDDINGSTONE TOYS",
  gaiety: "THE OLD GAIETY",
  bang: "BANG & SONS",
};

/** Procedural bits named in the props: window frames, stairs, gable ends. */
function madeUp(bag: Bag, d: PropDef) {
  const [kind, ...a] = d.model.split(":");
  const M = turned(d.yaw);
  const put = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    t: number,
    layer: number,
    c: readonly number[],
    code = 0,
    bevel = 0.012,
  ) =>
    putBox(
      bag,
      {
        x: d.at.x + M[0] * x + M[2] * z,
        y: d.at.y + y,
        z: d.at.z + M[6] * x + M[8] * z,
      },
      { x: w / 2, y: h / 2, z: t / 2 },
      M,
      { layer, code, c, bevel, world: false },
    );
  if (kind === "frame") {
    const [fill, W, T] = [a[0], Number(a[1]), Number(a[2])];
    const paint = linear(fill === "glass" ? "#ece5d4" : "#7a5a42");
    const lay = fill === "glass" ? L("painted") : L("planks");
    const deep = 0.36;
    const b = 0.09;
    put(-W / 2 + b / 2, T / 2, 0, b, T, deep, lay, paint);
    put(W / 2 - b / 2, T / 2, 0, b, T, deep, lay, paint);
    put(0, T - b / 2, 0, W - b * 2, b, deep, lay, paint);
    // A lintel over it, and a sill under a window.
    put(0, T + 0.09, 0, W + 0.3, 0.2, 0.42, L("stone"), linear("#c4b8a4"), 0, 0.02);
    if (fill === "glass") {
      put(0, b / 2, 0, W - b * 2, b, deep, lay, paint);
      put(0, -0.05, 0, W + 0.24, 0.1, 0.5, L("stone"), linear("#c4b8a4"), 0, 0.02);
      const nx = Math.max(1, Math.round(W / 0.75));
      const ny = Math.max(1, Math.round(T / 0.8));
      for (let i = 1; i < nx; i++)
        put(-W / 2 + (i / nx) * W, T / 2, 0, 0.045, T - b, 0.07, lay, paint);
      for (let j = 1; j < ny; j++) put(0, (j / ny) * T, 0, W - b, 0.045, 0.07, lay, paint);
    } else put(0, -0.02, 0, W, 0.06, 0.4, L("stone"), linear("#a89c8a"));
    return;
  }
  if (kind === "stairs") {
    const [mat, W, run, rise] = [a[0], Number(a[1]), Number(a[2]), Number(a[3])];
    const { layer } = layerOf(mat as never);
    const c = d.tint ? linear(d.tint) : WHITE;
    const n = Math.max(2, Math.round(rise / 0.27));
    const dark = c.map((v) => v * 0.6);
    const open = mat === "steel";
    for (let i = 0; i < n; i++) {
      const y = ((i + 1) / n) * rise;
      const z = -((i + 0.5) / n) * run;
      put(0, y - 0.03, z, W, 0.06, run / n + 0.05, layer, c);
      if (!open)
        put(
          0,
          y - rise / n / 2 - 0.03,
          z - run / n / 2,
          W - 0.04,
          rise / n - 0.05,
          0.03,
          layer,
          dark,
          0,
          0.004,
        );
    }
    // Strings and a rail each side.
    const len = Math.hypot(run, rise);
    const tip = Math.atan2(rise, run);
    const cx = Math.cos(tip);
    const sx = Math.sin(tip);
    const cy = Math.cos(d.yaw);
    const sy = Math.sin(d.yaw);
    const R = [cy, sy * sx, sy * cx, 0, cx, -sx, -sy, cy * sx, cy * cx];
    for (const s of [-1, 1]) {
      const bar = (up: number, w: number, h: number, colour: readonly number[]) => {
        const x = (s * W) / 2;
        const y = rise / 2 + up;
        const z = -run / 2;
        putBox(
          bag,
          { x: d.at.x + M[0] * x + M[2] * z, y: d.at.y + y, z: d.at.z + M[6] * x + M[8] * z },
          { x: w / 2, y: h / 2, z: len / 2 },
          R,
          { layer, code: 0, c: colour, bevel: 0.012, world: false },
        );
      };
      bar(-0.06, 0.06, 0.3, dark);
      bar(0.92, 0.055, 0.06, c);
      for (let i = 0; i < n; i += 2)
        put(
          (s * W) / 2,
          ((i + 0.5) / n) * rise + 0.45,
          -((i + 0.5) / n) * run,
          0.03,
          0.95,
          0.03,
          layer,
          dark,
          0,
          0.006,
        );
    }
    return;
  }
  if (kind === "gable") {
    const [mat, W, rise] = [a[0], Number(a[1]), Number(a[2])];
    const { layer } = layerOf(mat as never);
    const tile = TILE[LAYERS[layer]];
    const c = d.tint ? linear(d.tint) : WHITE;
    for (const s of [-1, 1]) {
      const v = [
        [-W / 2, 0],
        [W / 2, 0],
        [0, rise - 0.05],
      ].map(([x, y]) =>
        bag.vertex(
          d.at.x + M[0] * x + M[2] * s * 0.15,
          d.at.y + y,
          d.at.z + M[6] * x + M[8] * s * 0.15,
          M[2] * s,
          0,
          M[8] * s,
          x / tile,
          (d.at.y + y) / tile,
          c,
          1,
          layer,
          0,
        ),
      );
      if (s > 0) bag.tri(v[0], v[1], v[2]);
      else bag.tri(v[0], v[2], v[1]);
    }
    // A round window under the point.
    for (let i = 0; i < 14; i++) {
      const t = ((i + 0.5) / 14) * Math.PI * 2;
      put(
        Math.cos(t) * 0.34,
        rise * 0.42 + Math.sin(t) * 0.34,
        0,
        0.12,
        0.12,
        0.4,
        L("stone"),
        linear("#c4b8a4"),
        0,
        0.02,
      );
    }
    put(0, rise * 0.42, 0, 0.5, 0.5, 0.33, L("tiles"), linear("#ffb050"), GLOW, 0.02);
    return;
  }
  throw new Error(`Don't know how to make ${d.model}`);
}

/** Models drawn as part of something that moves, not baked into the scene. */
const MOVES = new Set(["watertank-none"]);

export function build(
  game: Game,
  assets: Assets,
  material: THREE.Material,
  glassMaterial: THREE.Material,
  font: string,
): Built {
  const place: Place = game.place;
  const group = new THREE.Group();
  const bags = new Map<string, Bag>();
  const bagAt = (x: number, z: number) => {
    const k = `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
    let b = bags.get(k);
    if (!b) {
      b = new Bag();
      bags.set(k, b);
    }
    return b;
  };
  const weak = new Set(game.weak.map((w) => w.solid.id));
  const floors = new Map<number, THREE.Mesh>();
  const panes: Solid[] = [];
  const add = (geometry: THREE.BufferGeometry) => {
    const m = new THREE.Mesh(geometry, material);
    m.layers.enable(1);
    m.matrixAutoUpdate = false;
    group.add(m);
    return m;
  };

  place.solids.forEach((d, id) => {
    const s = game.solids.list[id];
    if (game.glass.has(id)) panes.push(s);
    if (d.look.unseen || game.glass.has(id)) return;
    const { layer, code } = layerOf(d.look.mat);
    const plain = d.yaw === 0 && d.tip === 0;
    const wall = Math.min(s.h.x, s.h.z) < 0.26 && s.h.y > 0.4 && plain;
    const look: BoxLook = {
      layer,
      // Floors and the ground never melt away.
      code: code | (s.h.y < 0.35 && s.c.y < 0.6 ? KEEP : 0),
      c: d.look.tint ? linear(d.look.tint) : WHITE,
      bevel: wall ? 0 : Math.max(s.h.x, s.h.z) > 3 ? 0.03 : 0.022,
      world: plain,
    };
    // Paint is laid over a mid grey surface: lift it so the tint is what you see.
    const bag = weak.has(id) ? new Bag() : bagAt(s.c.x, s.c.z);
    if (d.shape === "cyl") putCyl(bag, s, look);
    else putBox(bag, s.c, s.h, s.m, look);
    if (weak.has(id)) floors.set(id, add(bag.geometry()));
  });

  const signs: THREE.Mesh[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const at = new THREE.Vector3();
  const size = new THREE.Vector3();
  for (const d of place.props) {
    const bag = bagAt(d.at.x, d.at.z);
    if (/^(frame|stairs|gable):/.test(d.model)) {
      madeUp(bag, d);
      continue;
    }
    if (MOVES.has(d.model)) continue;
    q.setFromAxisAngle(up, d.yaw);
    m.compose(at.set(d.at.x, d.at.y, d.at.z), q, size.setScalar(d.scale));
    bag.model(
      assets.part(d.model),
      m,
      d.tint?.startsWith("#") ? linear(d.tint) : undefined,
      0,
      d.model.startsWith("front") &&
        Math.abs(Math.sin(d.at.x * 12.9 + d.at.y * 78.2 + d.at.z * 37.7) * 43758.5) % 1 < 0.42,
    );
    if (d.model === "sign" && d.tint && SIGNS[d.tint])
      signs.push(lettering(SIGNS[d.tint], font, m));
  }
  for (const w of place.wheels) {
    q.setFromAxisAngle(up, w.yaw);
    m.compose(at.set(w.at.x, w.at.y, w.at.z), q, size.setScalar(1));
    bagAt(w.at.x, w.at.z).model(assets.part("valve"), m);
  }
  for (const b of bags.values()) if (b.size > 0) add(b.geometry());
  for (const s of signs) group.add(s);

  // Panes.
  const glass = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    glassMaterial,
    Math.max(1, panes.length),
  );
  panes.forEach((s, i) => {
    glass.setMatrixAt(
      i,
      m.compose(
        at.set(s.c.x, s.c.y, s.c.z),
        q.identity(),
        size.set(s.h.x * 2, s.h.y * 2, s.h.z * 2),
      ),
    );
  });
  glass.count = panes.length;
  glass.frustumCulled = false;
  glass.renderOrder = 3;
  group.add(glass);
  return { group, glass, panes, floors, signs };
}

function lettering(text: string, font: string, at: THREE.Matrix4): THREE.Mesh {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 104;
  const x = c.getContext("2d")!;
  x.font = `64px ${font}`;
  const w = x.measureText(text).width;
  x.font = `${Math.min(70, (64 * 470) / w)}px ${font}`;
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillStyle = "#3a2a14";
  x.fillText(text, 258, 57);
  x.fillStyle = "#f0c878";
  x.fillText(text, 256, 54);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(3.0, 0.61),
    new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }),
  );
  m.applyMatrix4(
    new THREE.Matrix4().multiplyMatrices(at, new THREE.Matrix4().makeTranslation(0, 0.39, 0.05)),
  );
  return m;
}

/** What lies beyond: rooftops, or forest, or open sea. */
export function surroundings(
  place: Place,
  assets: Assets,
  material: THREE.ShaderMaterial,
  plain = false,
): { group: THREE.Group; drift?: (t: number) => void } {
  const group = new THREE.Group();
  const mid = vec((place.lo.x + place.hi.x) / 2, 0, (place.lo.z + place.hi.z) / 2);
  const reach = Math.max(place.hi.x - place.lo.x, place.hi.z - place.lo.z) / 2;
  const rng = (i: number) => {
    const v = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const instanced = (g: THREE.BufferGeometry, n: number) => {
    const im = new THREE.InstancedMesh(g, material, n);
    g.setAttribute("aTint", new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3));
    im.frustumCulled = false;
    group.add(im);
    return im;
  };
  const M = new THREE.Matrix4();
  const Q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const P = new THREE.Vector3();
  const S = new THREE.Vector3();

  if (place.id === "railway") {
    // The forest goes by. Everything hangs on one long loop.
    const bag = new Bag();
    putBox(bag, { x: 0, y: -0.62, z: 0 }, { x: 130, y: 0.3, z: 60 }, UPRIGHT, {
      layer: L("forest"),
      code: KEEP,
      c: [0.42, 0.55, 0.36],
      bevel: 0,
      world: true,
    });
    const LOOP = 240;
    const ground = new THREE.Mesh(bag.geometry(), material);
    ground.frustumCulled = false;
    group.add(ground);
    const bed = new Bag();
    for (const z of [0, 6.5]) {
      putBox(bed, { x: 0, y: -0.24, z }, { x: 130, y: 0.12, z: 1.9 }, UPRIGHT, {
        layer: L("gravel"),
        code: KEEP,
        c: [0.7, 0.68, 0.66],
        bevel: 0.05,
        world: true,
      });
      for (const s of [-0.75, 0.75])
        putBox(bed, { x: 0, y: 0.0, z: z + s }, { x: 130, y: 0.07, z: 0.035 }, UPRIGHT, {
          layer: L("steel"),
          code: KEEP | 1,
          c: [0.5, 0.5, 0.52],
          bevel: 0.01,
          world: true,
        });
    }
    const track = new THREE.Mesh(bed.geometry(), material);
    track.frustumCulled = false;
    group.add(track);
    const sb = new Bag();
    putBox(sb, { x: 0, y: -0.1, z: 0 }, { x: 0.13, y: 0.06, z: 1.25 }, UPRIGHT, {
      layer: L("crate"),
      code: KEEP,
      c: [0.35, 0.28, 0.22],
      bevel: 0.01,
      world: false,
    });
    const step = 0.9;
    const ns = Math.floor(LOOP / step) * 2;
    const sleepers = instanced(sb.geometry(), ns);
    const n = plain ? 90 : 150;
    const pine = new Bag();
    pine.model(assets.part("pine"), M.identity());
    const pines = instanced(pine.geometry(), n);
    const trees = Array.from({ length: n }, (_, i) => ({
      x: rng(i) * LOOP,
      z: (i % 2 ? -1 : 1) * (i % 2 ? 5 + rng(i + 900) ** 1.5 * 38 : 13 + rng(i + 900) ** 1.5 * 34),
      s: 0.75 + rng(i + 500) * 0.75,
      a: rng(i + 700) * 6.28,
    }));
    const drift = (t: number) => {
      const run = (t * 17) % LOOP;
      for (let i = 0; i < n; i++) {
        const q = trees[i];
        const x = ((((q.x - run) % LOOP) + LOOP) % LOOP) - LOOP / 2;
        pines.setMatrixAt(
          i,
          M.compose(P.set(x, -0.35, q.z), Q.setFromAxisAngle(up, q.a), S.setScalar(q.s)),
        );
      }
      pines.instanceMatrix.needsUpdate = true;
      const half = ns / 2;
      const off = run % step;
      for (let i = 0; i < half; i++)
        for (const k of [0, 1])
          sleepers.setMatrixAt(i * 2 + k, M.makeTranslation(i * step - LOOP / 2 - off, 0, k * 6.5));
      sleepers.instanceMatrix.needsUpdate = true;
      ground.position.x = -(run % TILE.forest);
    };
    drift(0);
    return { group, drift };
  }

  const sea = place.sea !== undefined;
  // Town: three houses, many times over.
  if (place.id !== "lighthouse") {
    const kinds = [0, 1, 2].map((k) => {
      const b = new Bag();
      const w = 4 + k * 1.2;
      const tall = 7 + k * 2.6;
      const deep = 4.2;
      const wall: BoxLook = {
        layer: k === 1 ? L("brick") : L("plaster"),
        code: 2,
        c: [0.92, 0.88, 0.8],
        bevel: 0.03,
        world: false,
      };
      putBox(b, { x: 0, y: tall / 2, z: 0 }, { x: w, y: tall / 2, z: deep }, UPRIGHT, wall);
      const rise = 2.6;
      const tip = Math.atan2(rise, deep);
      const len = Math.hypot(rise, deep) / 2 + 0.3;
      for (const s of [-1, 1]) {
        const c = Math.cos(tip);
        const si = Math.sin(tip) * s;
        putBox(
          b,
          { x: 0, y: tall + rise / 2 - 0.1, z: (s * deep) / 2 },
          { x: w + 0.3, y: 0.1, z: len },
          [1, 0, 0, 0, c, -si, 0, si, c],
          {
            layer: L("slate"),
            code: 0,
            c: k === 0 ? [0.42, 0.2, 0.13] : [0.2, 0.23, 0.27],
            bevel: 0.02,
            world: false,
          },
        );
      }
      for (const s of [-1, 1]) {
        const v = [
          [-deep, tall],
          [deep, tall],
          [0, tall + rise],
        ].map(([z, y]) =>
          b.vertex(s * w, y, z, s, 0, 0, z / 2.2, y / 2.2, wall.c, 1, wall.layer, 2),
        );
        if (s > 0) b.tri(v[0], v[2], v[1]);
        else b.tri(v[0], v[1], v[2]);
      }
      for (let f = 0; f < Math.floor(tall / 3.2); f++)
        for (let i = 0; i < 3 + k; i++)
          for (const s of [-1, 1]) {
            const x = (((i + 0.5) / (3 + k)) * 2 - 1) * w;
            const on = rng(f * 7 + i * 3 + k * 11 + s) > 0.45;
            putBox(b, { x, y: 1.9 + f * 3.1, z: s * deep }, { x: 0.52, y: 0.8, z: 0.05 }, UPRIGHT, {
              layer: L("tiles"),
              code: on ? GLOW : 0,
              c: on ? [0.6, 0.3, 0.08] : [0.03, 0.04, 0.05],
              bevel: 0,
              world: false,
            });
            putBox(
              b,
              { x, y: 1.05 + f * 3.1, z: s * (deep + 0.06) },
              { x: 0.68, y: 0.06, z: 0.12 },
              UPRIGHT,
              {
                layer: L("stone"),
                code: 0,
                c: [0.6, 0.56, 0.5],
                bevel: 0,
                world: false,
              },
            );
          }
      M.makeTranslation(w * 0.5, tall + 1.0, 0.8);
      b.model(assets.part("chimney"), M);
      return b.geometry();
    });
    const spots: { x: number; z: number; a: number; s: number; t: number[] }[][] = [[], [], []];
    const paint = ["#e9d9b8", "#d8b79a", "#c4cfc6", "#e2c7b4", "#b9c4cc", "#efe6cf"].map(linear);
    let i = 0;
    for (let ring = 0; ring < 3; ring++) {
      const r = reach + 15 + ring * 15;
      const n = Math.floor((r * 6.28) / 13);
      for (let k = 0; k < n; k++) {
        i++;
        const a = ((k + rng(i) * 0.4) / n) * Math.PI * 2;
        const x = mid.x + Math.cos(a) * r * 1.08;
        const z = mid.z + Math.sin(a) * r * 0.92;
        // Leave the water open, and the street.
        if (sea && z < 14) continue;
        if (!sea && Math.abs(z - 6) < 7 && r < reach + 40) continue;
        if (
          x > place.lo.x - 7 &&
          x < place.hi.x + 7 &&
          z > place.lo.z - 6 &&
          z < place.hi.z + (sea ? 10 : 9)
        )
          continue;
        spots[i % 3].push({
          x,
          z,
          a:
            Math.round((a / Math.PI) * 2) * (Math.PI / 2) + Math.PI / 2 + (rng(i + 50) - 0.5) * 0.3,
          s: 0.85 + rng(i + 90) * 0.4,
          t: paint[i % 6],
        });
      }
    }
    kinds.forEach((g, k) => {
      if (spots[k].length === 0) return;
      const im = instanced(g, spots[k].length);
      const tint = g.attributes.aTint as THREE.InstancedBufferAttribute;
      spots[k].forEach((q, j) => {
        im.setMatrixAt(
          j,
          M.compose(
            P.set(q.x, -0.5, q.z),
            Q.setFromAxisAngle(up, q.a),
            S.set(q.s, 0.85 + (q.s - 0.8) * 0.8, q.s),
          ),
        );
        tint.setXYZ(j, q.t[0], q.t[1], q.t[2]);
      });
    });
  }
  if (!sea) {
    const b = new Bag();
    putBox(b, { x: mid.x, y: -0.95, z: mid.z }, { x: 170, y: 0.3, z: 170 }, UPRIGHT, {
      layer: L("cobble"),
      code: KEEP,
      c: [0.62, 0.6, 0.56],
      bevel: 0,
      world: true,
    });
    const g = new THREE.Mesh(b.geometry(), material);
    g.frustumCulled = false;
    group.add(g);
  } else if (place.id === "ship") {
    const b = new Bag();
    putBox(b, { x: mid.x, y: -1.5, z: 104 }, { x: 170, y: 1.44, z: 90 }, UPRIGHT, {
      layer: L("cobble"),
      code: KEEP,
      c: [0.62, 0.6, 0.56],
      bevel: 0,
      world: true,
    });
    group.add(new THREE.Mesh(b.geometry(), material));
  }
  return { group };
}
