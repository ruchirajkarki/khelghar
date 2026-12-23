/**
 * The sheet itself: one mesh that lies in its folded shape and can bend. A fold
 * in progress rolls the flap round an invisible rod: flat on the table, up round
 * the rod, then flat again on its back. Pull and the rod follows your finger;
 * let go and it shrinks to nothing, which leaves a crease.
 */

import {
  type FoldMap,
  type Paper,
  type Side,
  sheetNeighbour,
  sideUp,
  spotKey,
  topCells,
} from "@khelghar/foldlands";
import * as THREE from "three";

/** Squares along each edge of a cell. */
const FINE = 8;
const ROW = FINE + 1;
const PER_CELL = ROW * ROW;
/** How thick each layer of paper lies. Thicker than life, so you can see the layers. */
export const THICK = 0.014;

export interface Bend {
  /** Cells that move. */
  moving: Uint8Array;
  /** The way the flap travels, on the table (unit length). */
  dx: number;
  dz: number;
  /** Where the paper starts to lift, measured along (dx, dz). */
  lift: number;
  /** Radius of the roll. */
  radius: number;
  /** How the sheet will lie once folded; its heights are where the flap comes down. */
  after: Lay | null;
  /** 0 while held, 1 once it lies flat on what's below. */
  drop: number;
  /** The corner being held, and how far it is pinched up. */
  gripX: number;
  gripZ: number;
  grip: number;
}

/** Where every cell lies, with heights smoothed where one layer drapes over another. */
export interface Lay {
  paper: Paper;
  height: Float32Array;
  top: Map<number, number>;
}

export interface Spot {
  position: THREE.Vector3;
  normal: THREE.Vector3;
  /** 0 lying as it was, 1 turned right over. */
  over: number;
}

export function layOf(map: FoldMap, paper: Paper): Lay {
  const cells = map.w * map.h;
  const height = new Float32Array(cells * 4 * 3);
  // Heights at a cell's corners and edge middles would do, but whole edges keep it simple:
  // nine values per cell, for the middle, four edges and four corners.
  const at = (c: number) => paper.z[c] * THICK;
  for (let c = 0; c < cells; c++) {
    const n = sheetNeighbour(map, c, 1);
    const e = sheetNeighbour(map, c, 2);
    const s = sheetNeighbour(map, c, 4);
    const w = sheetNeighbour(map, c, 8);
    const mean = (...list: number[]) => {
      const real = list.filter((x) => x >= 0);
      return real.reduce((sum, x) => sum + at(x), 0) / real.length;
    };
    const corner = (a: number, b: number, d: 1 | 4) =>
      mean(c, a, b, b >= 0 ? sheetNeighbour(map, b, d) : -1);
    const h = height.subarray(c * 12);
    h[0] = at(c);
    h[1] = mean(c, n);
    h[2] = mean(c, e);
    h[3] = mean(c, s);
    h[4] = mean(c, w);
    h[5] = corner(n, w, 1);
    h[6] = corner(n, e, 1);
    h[7] = corner(s, e, 4);
    h[8] = corner(s, w, 4);
  }
  return { paper, height, top: topCells(paper) };
}

/** Height inside a cell: level, with a short slope to each edge. */
function heightIn(lay: Lay, cell: number, u: number, v: number): number {
  const h = lay.height;
  const o = cell * 12;
  const slope = 1 / FINE;
  const ku = Math.max(0, Math.abs(u - 0.5) - (0.5 - slope)) / slope;
  const kv = Math.max(0, Math.abs(v - 0.5) - (0.5 - slope)) / slope;
  if (!ku && !kv) return h[o];
  const edgeU = h[o + (u < 0.5 ? 4 : 2)];
  const edgeV = h[o + (v < 0.5 ? 1 : 3)];
  const corner = h[o + (v < 0.5 ? (u < 0.5 ? 5 : 6) : u < 0.5 ? 8 : 7)];
  const level = h[o] * (1 - ku) + edgeU * ku;
  const edge = edgeV * (1 - ku) + corner * ku;
  return level * (1 - kv) + edge * kv;
}

/** Real paper never lies quite flat. The same everywhere on the table, so layers don't cross. */
const wavy = (x: number, z: number) =>
  0.011 * (Math.sin(x * 1.9 + 0.7) * Math.sin(z * 1.55 + 0.2) + 0.5 * Math.sin(x * 3.7 - z * 2.9)) +
  0.016;

const scratch: Spot = { position: new THREE.Vector3(), normal: new THREE.Vector3(), over: 0 };

/** Where a point of the sheet is right now. `u`, `v` run across the cell as seen on the day side. */
export function spotOn(
  lay: Lay,
  bend: Bend | null,
  cell: number,
  u: number,
  v: number,
  out: Spot = scratch,
): Spot {
  const { paper } = lay;
  const turn = paper.turn[cell];
  let x = paper.x[cell] + (turn & 1 ? 1 - u : u);
  let z = paper.y[cell] + (turn & 2 ? 1 - v : v);
  const h = heightIn(lay, cell, u, v);
  let y = h;
  let nx = 0;
  let ny = 1;
  let nz = 0;
  let over = 0;
  if (bend?.moving[cell]) {
    const s = x * bend.dx + z * bend.dz - bend.lift;
    if (s < 0) {
      const { radius: r } = bend;
      const round = Math.PI * r;
      const angle = -s < round ? -s / r : Math.PI;
      const along = -s < round ? -(r - h) * Math.sin(angle) : -s - round;
      over = angle / Math.PI;
      const land = bend.after ? heightIn(bend.after, cell, u, v) : h;
      const held = r * (1 - Math.cos(angle)) + h * Math.cos(angle) + over * (land + h);
      y = held + (land - held) * bend.drop * over;
      const grip = bend.grip * Math.exp(-((x - bend.gripX) ** 2 + (z - bend.gripZ) ** 2) / 0.35);
      y += grip * Math.sin(angle * 0.5);
      x += (along - s) * bend.dx;
      z += (along - s) * bend.dz;
      nx = Math.sin(angle) * bend.dx;
      nz = Math.sin(angle) * bend.dz;
      ny = Math.cos(angle);
    }
  }
  out.position.set(x, y + wavy(x, z), z);
  out.normal.set(nx, ny, nz);
  out.over = over;
  return out;
}

export interface SheetLight {
  through: { value: number };
  sun: { value: THREE.Vector3 };
}

/** The mesh. Day and night share points but not their picture or which way they face. */
export class Sheet {
  readonly group = new THREE.Group();
  private readonly position: THREE.BufferAttribute;
  private readonly normal: THREE.BufferAttribute;
  private readonly tone: THREE.BufferAttribute;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.MeshLambertMaterial[] = [];
  private readonly textures: THREE.CanvasTexture[] = [];
  /** Creases stay in the paper: one mark per cell edge, N E S W. */
  private readonly creased: Uint8Array;

  constructor(
    private readonly map: FoldMap,
    pictures: [HTMLCanvasElement, HTMLCanvasElement],
    light: SheetLight,
    sharp: number,
  ) {
    const cells = map.w * map.h;
    const count = cells * PER_CELL;
    this.creased = new Uint8Array(cells * 4);
    this.position = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    this.normal = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    // Shade from paper lying higher beside it, and lamplight from below.
    this.tone = new THREE.BufferAttribute(new Float32Array(count * 2), 2);
    for (const a of [this.position, this.normal, this.tone]) a.setUsage(THREE.DynamicDrawUsage);
    const corners = [
      new Uint16Array(cells * FINE * FINE * 6),
      new Uint16Array(cells * FINE * FINE * 6),
    ];
    let k = 0;
    for (let c = 0; c < cells; c++)
      for (let j = 0; j < FINE; j++)
        for (let i = 0; i < FINE; i++) {
          const a = c * PER_CELL + j * ROW + i;
          const [b, d, e] = [a + 1, a + ROW, a + ROW + 1];
          corners[0].set([a, d, b, b, d, e], k);
          corners[1].set([a, b, d, b, e, d], k);
          k += 6;
        }
    for (const side of [0, 1] as const) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", this.position);
      geometry.setAttribute("normal", this.normal);
      geometry.setAttribute("tone", this.tone);
      const uv = new Float32Array(count * 2);
      for (let c = 0; c < cells; c++)
        for (let j = 0; j < ROW; j++)
          for (let i = 0; i < ROW; i++) {
            const u = ((c % map.w) + i / FINE) / map.w;
            const v = (Math.floor(c / map.w) + j / FINE) / map.h;
            uv.set([side ? 1 - u : u, 1 - v], (c * PER_CELL + j * ROW + i) * 2);
          }
      geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      geometry.setIndex(new THREE.BufferAttribute(corners[side], 1));
      const texture = new THREE.CanvasTexture(pictures[side]);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = sharp;
      const material = paperMaterial(texture, side, light);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.geometries.push(geometry);
      this.materials.push(material);
      this.textures.push(texture);
    }
  }

  /** Remember the creases of the way the paper lies now. */
  crease(paper: Paper) {
    for (let c = 0; c < paper.x.length; c++)
      [1, 2, 4, 8].forEach((d, i) => {
        const n = sheetNeighbour(this.map, c, d as 1 | 2 | 4 | 8);
        if (n >= 0 && paper.turn[n] !== paper.turn[c]) this.creased[c * 4 + i] = 1;
      });
  }

  /** Light that depends only on how the paper lies: shade beside piles, lamps underneath. */
  shade(lay: Lay, lampAt: (cell: number) => number) {
    const { paper, top } = lay;
    const tone = this.tone.array as Float32Array;
    for (let c = 0; c < paper.x.length; c++) {
      const turn = paper.turn[c];
      const onTop = top.get(spotKey(paper.x[c], paper.y[c])) === c;
      const rise = (ox: number, oy: number) => {
        const t = top.get(spotKey(paper.x[c] + ox, paper.y[c] + oy));
        return t === undefined ? 0 : Math.min(3, Math.max(0, paper.z[t] - paper.z[c]));
      };
      const around = onTop ? [rise(0, -1), rise(1, 0), rise(0, 1), rise(-1, 0)] : [0, 0, 0, 0];
      const lamp = lampAt(c);
      for (let j = 0; j < ROW; j++)
        for (let i = 0; i < ROW; i++) {
          const x = turn & 1 ? 1 - i / FINE : i / FINE;
          const y = turn & 2 ? 1 - j / FINE : j / FINE;
          const near = (d: number, k: number) => (k ? Math.exp(-d * 9) * (0.3 + 0.12 * k) : 0);
          const dark =
            near(y, around[0]) +
            near(1 - x, around[1]) +
            near(1 - y, around[2]) +
            near(x, around[3]);
          const far = Math.hypot(x - 0.5, y - 0.5);
          const o = (c * PER_CELL + j * ROW + i) * 2;
          tone[o] = 1 - Math.min(0.6, dark);
          tone[o + 1] = lamp * Math.max(0, 1 - far / 0.68) ** 1.5;
        }
    }
    this.tone.needsUpdate = true;
  }

  /** Put every point of the mesh where the paper is now. */
  update(lay: Lay, bend: Bend | null) {
    const { map } = this;
    const { paper } = lay;
    const p = this.position.array as Float32Array;
    const nrm = this.normal.array as Float32Array;
    const cells = map.w * map.h;
    for (let c = 0; c < cells; c++) {
      const ridgeOn = lay.top.get(spotKey(paper.x[c], paper.y[c])) === c && !bend?.moving[c];
      for (let j = 0; j < ROW; j++)
        for (let i = 0; i < ROW; i++) {
          const at = spotOn(lay, bend, c, i / FINE, j / FINE).position;
          const o = (c * PER_CELL + j * ROW + i) * 3;
          p[o] = at.x;
          p[o + 1] = at.y;
          p[o + 2] = at.z;
          if (!ridgeOn) continue;
          // An old crease stands up a little.
          const k = c * 4;
          const lift =
            (j === 0 ? this.creased[k] : 0) +
            (i === FINE ? this.creased[k + 1] : 0) +
            (j === FINE ? this.creased[k + 2] : 0) +
            (i === 0 ? this.creased[k + 3] : 0);
          if (lift) p[o + 1] += 0.011;
        }
    }
    // Slopes from the points around, reaching into the next cell unless a crease is between.
    const point = (c: number, i: number, j: number): number => {
      let cell = c;
      let a = i;
      let b = j;
      if (a < 0 || a > FINE) {
        const n = sheetNeighbour(map, c, a < 0 ? 8 : 2);
        if (n < 0 || paper.turn[n] !== paper.turn[c]) a = Math.min(FINE, Math.max(0, a));
        else {
          cell = n;
          a = a < 0 ? FINE - 1 : 1;
        }
      }
      if (b < 0 || b > FINE) {
        const n = sheetNeighbour(map, cell, b < 0 ? 1 : 4);
        if (n < 0 || paper.turn[n] !== paper.turn[cell]) b = Math.min(FINE, Math.max(0, b));
        else {
          cell = n;
          b = b < 0 ? FINE - 1 : 1;
        }
      }
      return (cell * PER_CELL + b * ROW + a) * 3;
    };
    for (let c = 0; c < cells; c++)
      for (let j = 0; j < ROW; j++)
        for (let i = 0; i < ROW; i++) {
          const a = point(c, i - 1, j);
          const b = point(c, i + 1, j);
          const d = point(c, i, j - 1);
          const e = point(c, i, j + 1);
          const ux = p[b] - p[a];
          const uy = p[b + 1] - p[a + 1];
          const uz = p[b + 2] - p[a + 2];
          const vx = p[e] - p[d];
          const vy = p[e + 1] - p[d + 1];
          const vz = p[e + 2] - p[d + 2];
          // The day side's normal: south crossed with east points up on a flat sheet.
          let nx = vy * uz - vz * uy;
          let ny = vz * ux - vx * uz;
          let nz = vx * uy - vy * ux;
          const l = Math.hypot(nx, ny, nz) || 1;
          nx /= l;
          ny /= l;
          nz /= l;
          const o = (c * PER_CELL + j * ROW + i) * 3;
          nrm[o] = nx;
          nrm[o + 1] = ny;
          nrm[o + 2] = nz;
        }
    this.position.needsUpdate = true;
    this.normal.needsUpdate = true;
  }

  dispose() {
    for (const x of [...this.geometries, ...this.materials, ...this.textures]) x.dispose();
  }
}

function paperMaterial(
  map: THREE.Texture,
  side: Side,
  light: SheetLight,
): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ map });
  material.shadowSide = THREE.DoubleSide;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uThrough = light.through;
    shader.uniforms.uSun = light.sun;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 tone;\nvarying vec2 vTone;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTone = tone;")
      // The mesh carries the day side's normals; the night side faces the other way.
      .replace(
        "#include <beginnormal_vertex>",
        `#include <beginnormal_vertex>\n${side ? "objectNormal = -objectNormal;" : ""}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec2 vTone;\nuniform float uThrough;\nuniform vec3 uSun;",
      )
      .replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb *= vTone.x;")
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        // Light coming through the sheet from behind, and lamplight from a layer below.
        float behind = max(0.0, -dot(normal, uSun));
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.86, 0.66) * behind * uThrough;
        totalEmissiveRadiance += (diffuseColor.rgb * 0.75 + 0.2) * vec3(1.0, 0.6, 0.2) * vTone.y;`,
      );
  };
  material.customProgramCacheKey = () => `foldlands-paper-${side}`;
  return material;
}

export const faceUp = (paper: Paper, cell: number): Side => sideUp(paper, cell);
