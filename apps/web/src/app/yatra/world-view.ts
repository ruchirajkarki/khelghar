/**
 * Three.js drawing for Yatra: the Bandipur-style ridge village in low-poly
 * 3D. Everything that never moves (ground, houses, trees, far hills) is
 * merged into a handful of meshes, one per colour, so cheap phones draw the
 * whole village in a few draw calls. People, gathering spots and your home
 * are small separate groups. No shadows, no textures, no files.
 * It reads the region and game state but knows no rules.
 */

import {
  type Building,
  HOUSE_SIZES,
  type HomeLevels,
  PART_INFO,
  PARTS,
  type Part,
  partPosition,
  type Region,
  type ResourceNode,
  ridgeZ,
  type Surface,
  type Tree,
  VALLEY_FLOOR,
  VILLAGERS,
  type VillagerDef,
} from "@khelghar/yatra";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { loadAtlas } from "@/lib/art/dom";
import type { YatraLook } from "./look";

export interface ViewFrame {
  player: { x: number; z: number; facing: number; moving: boolean; working: boolean };
  target: { x: number; z: number } | null;
  talkingTo: string | null;
  /** Villagers you haven't helped yet get a marker over their heads. */
  needsHelp: Set<string>;
}

const FLOOR_H = 2.4;

// ---------- small helpers ----------

function m4(x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz),
  );
}

function shade(c: number, f: number) {
  const r = Math.min(255, Math.round(((c >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((c >> 8) & 255) * f));
  const b = Math.min(255, Math.round((c & 255) * f));
  return (r << 16) | (g << 8) | b;
}

/** A gable roof: ridge along x, eaves at z = ±d/2, base at y = 0. */
function gable(w: number, d: number, h: number) {
  const A = [-w / 2, 0, -d / 2],
    B = [w / 2, 0, -d / 2],
    C = [w / 2, 0, d / 2],
    D = [-w / 2, 0, d / 2];
  const E = [-w / 2, h, 0],
    F = [w / 2, h, 0];
  const tris = [D, C, F, D, F, E, B, A, E, B, E, F, A, D, E, C, B, F, A, B, C, A, C, D];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(tris.flat(), 3));
  g.computeVertexNormals();
  return g;
}

/** A four-sided hip roof (or pagoda tier) over a w × d footprint. */
function hip(w: number, d: number, h: number) {
  const g = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1);
  g.rotateY(Math.PI / 4);
  g.scale(w, h, d);
  g.translate(0, h / 2, 0);
  return g;
}

/** Collects pieces and merges them into one mesh per colour. */
class Batch {
  private buckets = new Map<
    string,
    { color: number; emissive: number; geos: THREE.BufferGeometry[] }
  >();

  add(geo: THREE.BufferGeometry, color: number, m: THREE.Matrix4, emissive = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    geo.dispose();
    if (g.getAttribute("uv")) g.deleteAttribute("uv");
    if (g.getAttribute("normal")) g.deleteAttribute("normal");
    g.applyMatrix4(m);
    planarUV(g);
    const key = `${color}:${emissive}`;
    let b = this.buckets.get(key);
    if (!b) this.buckets.set(key, (b = { color, emissive, geos: [] }));
    b.geos.push(g);
  }

  build(): THREE.Group {
    const group = new THREE.Group();
    for (const b of this.buckets.values()) {
      const merged = mergeGeometries(b.geos, false);
      for (const g of b.geos) g.dispose();
      if (!merged) continue;
      const mat = new THREE.MeshLambertMaterial({
        color: b.color,
        flatShading: true,
        emissive: b.emissive,
      });
      const mesh = new THREE.Mesh(merged, mat);
      mesh.userData.baseColor = b.color;
      group.add(mesh);
    }
    return group;
  }
}

/**
 * World-space UVs from the side each face looks to (top, front or side), two
 * units to one repeat, so the seamless textures keep one size on every wall
 * and roof. Flat normals come with it, as the meshes are flat shaded anyway.
 */
function planarUV(g: THREE.BufferGeometry) {
  g.computeVertexNormals();
  const pos = g.getAttribute("position");
  const nor = g.getAttribute("normal");
  const uv = new Float32Array(pos.count * 2);
  const k = 0.5;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    const nx = Math.abs(nor.getX(i)),
      ny = Math.abs(nor.getY(i)),
      nz = Math.abs(nor.getZ(i));
    if (ny >= nx && ny >= nz) {
      uv[i * 2] = x * k;
      uv[i * 2 + 1] = z * k;
    } else if (nx >= nz) {
      uv[i * 2] = z * k;
      uv[i * 2 + 1] = y * k;
    } else {
      uv[i * 2] = x * k;
      uv[i * 2 + 1] = y * k;
    }
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

/** Seamless surface pictures from the Yatra atlas (lib/art), by frame name. */
type SurfaceName = "earth" | "plaster" | "slate" | "tiles" | "stone" | "thatch" | "wood";
const SURFACES: SurfaceName[] = ["earth", "plaster", "slate", "tiles", "stone", "thatch", "wood"];

async function loadSurfaces(): Promise<Map<SurfaceName, THREE.Texture>> {
  const out = new Map<SurfaceName, THREE.Texture>();
  const atlas = await loadAtlas("yatra");
  if (!atlas) return out;
  const img = new Image();
  img.src = atlas.url;
  try {
    await img.decode();
  } catch {
    return out;
  }
  for (const name of SURFACES) {
    const f = atlas.frames[name];
    if (!f) continue;
    // Trim the edge a little: the cut-out keeps a soft border.
    const inset = Math.round(Math.min(f.w, f.h) * 0.04);
    const size = 256;
    const c = document.createElement("canvas");
    c.width = c.height = size;
    c.getContext("2d")?.drawImage(
      img,
      f.x + inset,
      f.y + inset,
      f.w - inset * 2,
      f.h - inset * 2,
      0,
      0,
      size,
      size,
    );
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    out.set(name, t);
  }
  return out;
}

/** Which surface picture goes on which of the look's colours. */
function surfaceFor(L: YatraLook): Map<number, SurfaceName> {
  return new Map<number, SurfaceName>([
    [L.plaster, "plaster"],
    [L.tile, "tiles"],
    [L.slate, "slate"],
    [L.stoneWall, "stone"],
    [L.wood, "wood"],
    [L.woodDark, "wood"],
    [L.thatch, "thatch"],
    [L.mud, "earth"],
    [L.redClay, "earth"],
  ]);
}

/** Put the surface pictures on every batched mesh whose colour has one. */
function applySurfaces(root: THREE.Object3D, L: YatraLook, tex: Map<SurfaceName, THREE.Texture>) {
  if (!tex.size) return;
  const byColor = surfaceFor(L);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    const base = mesh.userData?.baseColor as number | undefined;
    if (base === undefined) return;
    const name = byColor.get(base);
    const t = name ? tex.get(name) : undefined;
    const mat = mesh.material as THREE.MeshLambertMaterial;
    if (!t || mat.map === t) return;
    mat.map = t;
    // Keep the theme's colour as a tint, lifted so the picture shows through.
    mat.color.setHex(base).lerp(new THREE.Color(0xffffff), 0.55);
    mat.needsUpdate = true;
  });
}

function disposeTree(obj: THREE.Object3D) {
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
    else mat?.dispose();
  });
}

// ---------- buildings ----------

/** Windows on one face of a box at local z = zFace (front when > 0). */
function windows(
  batch: Batch,
  L: YatraLook,
  parent: THREE.Matrix4,
  w: number,
  y: number,
  zFace: number,
  count: number,
  big = false,
) {
  const dir = Math.sign(zFace);
  const ww = big ? 1.3 : 0.75;
  const gap = w / count;
  for (let i = 0; i < count; i++) {
    const x = -w / 2 + gap * (i + 0.5);
    batch.add(
      new THREE.BoxGeometry(ww + 0.22, 1.1, 0.12),
      L.woodDark,
      parent.clone().multiply(m4(x, y, zFace + dir * 0.03)),
    );
    batch.add(
      new THREE.BoxGeometry(ww, 0.85, 0.08),
      L.windowLit,
      parent.clone().multiply(m4(x, y, zFace + dir * 0.08)),
      L.night ? L.windowLit : 0,
    );
    if (big) {
      // Carved lattice: a few thin bars and a little canopy.
      for (let k = -1; k <= 1; k++)
        batch.add(
          new THREE.BoxGeometry(0.05, 0.85, 0.05),
          L.wood,
          parent.clone().multiply(m4(x + k * 0.3, y, zFace + dir * 0.13)),
        );
      batch.add(
        new THREE.BoxGeometry(ww + 0.5, 0.12, 0.4),
        L.woodDark,
        parent.clone().multiply(m4(x, y + 0.65, zFace + dir * 0.2)),
      );
    }
  }
}

function townHouse(batch: Batch, L: YatraLook, b: Building, base: THREE.Matrix4) {
  const plaster = b.variant === 1 || b.variant === 3;
  const lower = plaster ? L.plaster : L.brick;
  // Stone plinth reaching into the ground, so slopes never show a gap.
  batch.add(
    new THREE.BoxGeometry(b.w + 0.2, 1.4, b.d + 0.2),
    L.stoneWall,
    base.clone().multiply(m4(0, -0.5, 0)),
  );
  for (let f = 0; f < b.floors; f++) {
    const y0 = 0.2 + f * FLOOR_H;
    const color = f === 0 ? lower : b.variant === 3 ? L.plaster : L.brick;
    batch.add(
      new THREE.BoxGeometry(b.w, FLOOR_H, b.d),
      color,
      base.clone().multiply(m4(0, y0 + FLOOR_H / 2, 0)),
    );
    batch.add(
      new THREE.BoxGeometry(b.w + 0.1, 0.14, b.d + 0.1),
      L.woodDark,
      base.clone().multiply(m4(0, y0 + FLOOR_H, 0)),
    );
    const wy = y0 + FLOOR_H * 0.55;
    if (f === 0) {
      if (b.kind === "shop" || b.kind === "teahouse") {
        // Open shop front with wooden shutters folded back.
        batch.add(
          new THREE.BoxGeometry(b.w * 0.78, 1.9, 0.1),
          L.window,
          base.clone().multiply(m4(0, y0 + 1.0, b.d / 2 + 0.02)),
          L.night ? shade(L.windowLit, 0.5) : 0,
        );
        batch.add(
          new THREE.BoxGeometry(b.w * 0.86, 0.16, 0.16),
          L.woodDark,
          base.clone().multiply(m4(0, y0 + 2.0, b.d / 2 + 0.06)),
        );
        for (const s of [-1, 1])
          batch.add(
            new THREE.BoxGeometry(0.12, 1.9, 0.5),
            L.wood,
            base.clone().multiply(m4(s * b.w * 0.42, y0 + 1.0, b.d / 2 + 0.25)),
          );
      } else {
        batch.add(
          new THREE.BoxGeometry(0.95, 1.85, 0.12),
          L.woodDark,
          base.clone().multiply(m4(0, y0 + 0.95, b.d / 2 + 0.03)),
        );
        windows(batch, L, base.clone().multiply(m4(0, 0, 0)), b.w * 0.75, wy, b.d / 2, 2);
      }
    } else {
      const top = f === b.floors - 1;
      windows(
        batch,
        L,
        base,
        b.w,
        wy,
        b.d / 2,
        top && b.variant % 2 === 0 ? 1 : 3,
        top && b.variant % 2 === 0,
      );
    }
    windows(batch, L, base, b.w, wy, -b.d / 2, 1);
  }
  const top = 0.2 + b.floors * FLOOR_H;
  batch.add(
    gable(b.w + 1.3, b.d + 1.6, 1.6),
    b.variant === 2 ? L.slate : L.tile,
    base.clone().multiply(m4(0, top, 0)),
  );
  if (b.kind === "teahouse") {
    // Benches out front and a sign board.
    for (const s of [-1, 1])
      batch.add(
        new THREE.BoxGeometry(1.6, 0.45, 0.4),
        L.wood,
        base.clone().multiply(m4(s * 1.6, 0.22, b.d / 2 + 1.1)),
      );
    batch.add(
      new THREE.BoxGeometry(2.2, 0.5, 0.08),
      L.plaster,
      base.clone().multiply(m4(0, 2.45, b.d / 2 + 0.12)),
    );
  }
}

function shrine(batch: Batch, L: YatraLook, b: Building, base: THREE.Matrix4) {
  batch.add(
    new THREE.BoxGeometry(b.w + 1.6, 0.6, b.d + 1.6),
    L.stoneWall,
    base.clone().multiply(m4(0, 0, 0)),
  );
  batch.add(
    new THREE.BoxGeometry(b.w + 0.8, 0.5, b.d + 0.8),
    L.stoneWall,
    base.clone().multiply(m4(0, 0.55, 0)),
  );
  batch.add(
    new THREE.BoxGeometry(b.w * 0.7, 2.2, b.d * 0.7),
    L.brick,
    base.clone().multiply(m4(0, 1.9, 0)),
  );
  batch.add(
    new THREE.BoxGeometry(0.8, 1.5, 0.1),
    L.woodDark,
    base.clone().multiply(m4(0, 1.55, b.d * 0.35 + 0.02)),
  );
  batch.add(hip(b.w + 1.2, b.d + 1.2, 1.1), L.tile, base.clone().multiply(m4(0, 3.0, 0)));
  batch.add(
    new THREE.BoxGeometry(b.w * 0.45, 1.0, b.d * 0.45),
    L.brick,
    base.clone().multiply(m4(0, 4.3, 0)),
  );
  batch.add(hip(b.w * 0.9, b.d * 0.9, 0.9), L.tile, base.clone().multiply(m4(0, 4.8, 0)));
  batch.add(new THREE.ConeGeometry(0.18, 0.8, 6), L.thatch, base.clone().multiply(m4(0, 6.0, 0)));
}

function chautari(batch: Batch, L: YatraLook, b: Building, base: THREE.Matrix4) {
  batch.add(
    new THREE.CylinderGeometry(b.w / 2 + 0.6, b.w / 2 + 0.7, 0.5, 10),
    L.stoneWall,
    base.clone().multiply(m4(0, 0.1, 0)),
  );
  batch.add(
    new THREE.CylinderGeometry(b.w / 2, b.w / 2 + 0.05, 0.55, 10),
    L.stoneWall,
    base.clone().multiply(m4(0, 0.6, 0)),
  );
}

function shed(batch: Batch, L: YatraLook, b: Building, base: THREE.Matrix4) {
  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    batch.add(
      new THREE.CylinderGeometry(0.08, 0.1, 2.2, 5),
      L.wood,
      base.clone().multiply(m4((sx * b.w) / 2.2, 1.1, (sz * b.d) / 2.2)),
    );
  }
  batch.add(
    new THREE.BoxGeometry(b.w, 1.2, 0.12),
    L.mud,
    base.clone().multiply(m4(0, 0.6, -b.d / 2.2)),
  );
  batch.add(gable(b.w + 0.8, b.d + 0.9, 1.1), L.thatch, base.clone().multiply(m4(0, 2.2, 0)));
  // A stack of pots drying.
  for (let i = 0; i < 5; i++) {
    batch.add(
      new THREE.SphereGeometry(0.26, 7, 5),
      L.redClay,
      base.clone().multiply(m4(-b.w / 2 + 0.5 + i * 0.55, 0.25, 0.3, 0, 1, 0.85, 1)),
    );
  }
  batch.add(
    new THREE.CylinderGeometry(0.45, 0.45, 0.25, 10),
    L.woodDark,
    base.clone().multiply(m4(0.8, 0.45, -0.3)),
  );
}

// ---------- trees and far hills ----------

function tree(batch: Batch, L: YatraLook, t: Tree, y: number) {
  const s = t.scale;
  const at = (dx: number, dy: number, dz: number, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) =>
    m4(t.x + dx * s, y + dy * s, t.z + dz * s, ry, sx * s, sy * s, sz * s, rx, rz);
  if (t.kind === "pine") {
    batch.add(new THREE.CylinderGeometry(0.12, 0.18, 1.4, 5), L.trunk, at(0, 0.7, 0));
    batch.add(new THREE.ConeGeometry(1.2, 1.9, 6), L.pine, at(0, 1.9, 0));
    batch.add(new THREE.ConeGeometry(0.95, 1.6, 6), L.pine, at(0, 2.8, 0, 0.5));
    batch.add(new THREE.ConeGeometry(0.6, 1.3, 6), shade(L.pine, 1.12), at(0, 3.6, 0));
  } else if (t.kind === "broadleaf") {
    batch.add(new THREE.CylinderGeometry(0.15, 0.22, 1.7, 5), L.trunk, at(0, 0.85, 0));
    batch.add(new THREE.IcosahedronGeometry(1.3, 0), L.leaf, at(0, 2.4, 0));
    batch.add(new THREE.IcosahedronGeometry(0.9, 0), L.leafDark, at(0.6, 2.0, 0.3));
  } else if (t.kind === "banana") {
    batch.add(new THREE.CylinderGeometry(0.1, 0.14, 1.6, 5), L.banana, at(0, 0.8, 0));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      batch.add(
        new THREE.BoxGeometry(0.35, 0.04, 1.5),
        L.banana,
        at(Math.sin(a) * 0.55, 1.75, Math.cos(a) * 0.55, a, 1, 1, 1, 0.5),
      );
    }
  } else {
    // The big pipal on the chautari.
    batch.add(new THREE.CylinderGeometry(0.45, 0.7, 3.2, 7), L.trunk, at(0, 1.6, 0));
    batch.add(new THREE.IcosahedronGeometry(2.3, 0), L.leaf, at(0, 4.2, 0));
    batch.add(new THREE.IcosahedronGeometry(1.8, 0), L.leafDark, at(1.7, 3.6, 0.6));
    batch.add(new THREE.IcosahedronGeometry(1.7, 0), L.leaf, at(-1.5, 3.7, -0.8));
  }
}

function farScenery(L: YatraLook): THREE.Group {
  const g = new THREE.Group();
  const hills = new Batch();
  // The valley floor all around the hill.
  hills.add(
    new THREE.CircleGeometry(520, 40),
    shade(L.grass, 0.82),
    m4(0, VALLEY_FLOOR - 0.15, 0, 0, 1, 1, 1, -Math.PI / 2),
  );
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + 0.13 * Math.sin(i * 7.1);
    const r = 115 + 35 * Math.abs(Math.sin(i * 3.3));
    const h = 26 + 18 * Math.abs(Math.cos(i * 2.1));
    hills.add(
      new THREE.ConeGeometry(38 + 10 * Math.sin(i), h, 6),
      shade(L.farHills, 0.9 + 0.15 * Math.sin(i * 5)),
      m4(Math.sin(a) * r, VALLEY_FLOOR - 4 + h / 2, Math.cos(a) * r, i),
    );
  }
  g.add(hills.build());
  // The snow range to the north, kept out of the fog so it always shows.
  const peaks = new Batch();
  const P = [
    [-220, 95, 60],
    [-150, 120, 70],
    [-80, 105, 55],
    [-20, 140, 60],
    [50, 115, 65],
    [120, 130, 70],
    [190, 100, 60],
    [250, 90, 55],
  ];
  for (const [x, h, r] of P) {
    const z = -300 + Math.abs(x) * 0.15;
    peaks.add(new THREE.ConeGeometry(r, h, 5), L.peaks, m4(x, h / 2 - 20, z, x));
    peaks.add(
      new THREE.ConeGeometry(r * 0.42, h * 0.42, 5),
      L.snow,
      m4(x, h - 20 - (h * 0.42) / 2 + 0.5, z, x),
    );
  }
  const pg = peaks.build();
  pg.traverse((o) => {
    const mat = (o as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined;
    if (mat) mat.fog = false;
  });
  g.add(pg);
  return g;
}

// ---------- the ground ----------

function surfaceColor(L: YatraLook, s: Surface) {
  switch (s) {
    case "street":
      return L.street;
    case "path":
      return L.path;
    case "yard":
      return L.yard;
    case "field":
      return L.field;
    case "fallow":
      return L.fallow;
    case "wall":
      return L.wall;
    case "water":
      return L.yard;
    default:
      return L.grass;
  }
}

function terrain(region: Region, L: YatraLook): THREE.Mesh {
  const size = region.half * 2;
  const segs = Math.round(size / 0.8);
  const plane = new THREE.PlaneGeometry(size, size, segs, segs);
  plane.rotateX(-Math.PI / 2);
  const pos = plane.getAttribute("position");
  for (let i = 0; i < pos.count; i++) pos.setY(i, region.height(pos.getX(i), pos.getZ(i)));
  const g = plane.toNonIndexed();
  plane.dispose();
  const p = g.getAttribute("position");
  const colors = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i += 3) {
    const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3;
    const cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    const s = region.surface(cx, cz);
    const n = Math.sin(cx * 12.9898 + cz * 78.233) * 43758.5453;
    const jitter = 1 + (n - Math.floor(n) - 0.5) * (s === "street" || s === "wall" ? 0.16 : 0.08);
    c.setHex(shade(surfaceColor(L, s), jitter));
    for (let k = 0; k < 3; k++) colors.set([c.r, c.g, c.b], (i + k) * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return new THREE.Mesh(
    g,
    new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
  );
}

// ---------- people ----------

interface Person {
  root: THREE.Group;
  body: THREE.Group;
  legL: THREE.Object3D;
  legR: THREE.Object3D;
  armL: THREE.Object3D;
  armR: THREE.Object3D;
  marker?: THREE.Mesh;
  facing: number;
  phase: number;
}

function person(
  L: YatraLook,
  cloth: number,
  scarf: number,
  opts: { height?: number; child?: boolean; elder?: boolean; shawl?: boolean; doko?: boolean },
): Person {
  const mat = (c: number) => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar((opts.child ? 0.68 : 1) * (opts.height ?? 1));
  root.add(body);
  const legs = 0x2d2a2e;
  const mkLimb = (w: number, h: number, c: number, x: number, y: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), mat(c));
    m.position.y = -h / 2;
    pivot.add(m);
    body.add(pivot);
    return pivot;
  };
  const legL = mkLimb(0.15, 0.78, legs, -0.11, 0.8);
  const legR = mkLimb(0.15, 0.78, legs, 0.11, 0.8);
  if (opts.shawl) {
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.7, 7), mat(cloth));
    skirt.position.y = 0.55;
    body.add(skirt);
  }
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.28, 0.72, 7), mat(cloth));
  torso.position.y = 1.15;
  body.add(torso);
  const armL = mkLimb(0.11, 0.62, cloth, -0.32, 1.46);
  const armR = mkLimb(0.11, 0.62, cloth, 0.32, 1.46);
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.19, 1), mat(L.skin));
  head.position.y = 1.72;
  body.add(head);
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2),
    mat(opts.elder ? 0xd6d0c4 : L.hair),
  );
  hair.position.set(0, 1.74, -0.02);
  body.add(hair);
  if (opts.shawl) {
    const cover = new THREE.Mesh(
      new THREE.SphereGeometry(0.23, 8, 4, 0, Math.PI * 2, 0, Math.PI / 1.8),
      mat(scarf),
    );
    cover.position.set(0, 1.72, -0.04);
    body.add(cover);
  } else {
    // A cap, tilted a little, like a topi.
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.17, 7), mat(scarf));
    cap.position.set(0, 1.9, 0);
    cap.rotation.z = 0.08;
    body.add(cap);
  }
  if (opts.doko) {
    const doko = new THREE.Mesh(
      new THREE.ConeGeometry(0.34, 0.75, 8, 1, true),
      new THREE.MeshLambertMaterial({ color: L.doko, flatShading: true, side: THREE.DoubleSide }),
    );
    doko.rotation.x = Math.PI;
    doko.position.set(0, 1.25, -0.36);
    body.add(doko);
  }
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 12),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.04;
  root.add(shadow);
  return { root, body, legL, legR, armL, armR, facing: 0, phase: 0 };
}

function animate(p: Person, dt: number, moving: boolean, working: boolean, t: number) {
  if (moving) {
    p.phase += dt * 9;
    const s = Math.sin(p.phase) * 0.6;
    p.legL.rotation.x = s;
    p.legR.rotation.x = -s;
    p.armL.rotation.x = -s * 0.8;
    p.armR.rotation.x = s * 0.8;
    p.body.position.y = Math.abs(Math.cos(p.phase)) * 0.05;
  } else if (working) {
    const s = Math.sin(t * 14);
    p.legL.rotation.x = p.legR.rotation.x = 0;
    p.armL.rotation.x = -1.2 + s * 0.5;
    p.armR.rotation.x = -1.2 - s * 0.5;
    p.body.position.y = 0;
  } else {
    const ease = Math.min(1, dt * 8);
    for (const limb of [p.legL, p.legR, p.armL, p.armR])
      limb.rotation.x += (0 - limb.rotation.x) * ease;
    p.body.position.y = Math.sin(t * 2 + p.phase) * 0.015;
  }
}

function turnToward(p: Person, target: number, dt: number) {
  let d = target - p.facing;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  p.facing += d * Math.min(1, dt * 10);
  p.root.rotation.y = p.facing;
}

// ---------- the view ----------

export class WorldView {
  readonly ok: boolean;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 1, 0.3, 700);
  private hemi = new THREE.HemisphereLight();
  private sun = new THREE.DirectionalLight();
  private staticGroup = new THREE.Group();
  private homeGroup = new THREE.Group();
  private nodeGroup = new THREE.Group();
  private peopleGroup = new THREE.Group();
  private nodes = new Map<
    string,
    { group: THREE.Group; items: THREE.Object3D[]; kind: ResourceNode["kind"] }
  >();
  private villagers = new Map<string, { p: Person; def: VillagerDef; home: number }>();
  private player: Person | null = null;
  private ring: THREE.Mesh;
  private look: YatraLook;
  private home: HomeLevels | null = null;
  private fills = new Map<string, number>();
  private camPos = new THREE.Vector3();
  private camReady = false;
  private time = 0;
  yaw = 0;
  distance = 9;

  constructor(
    private host: HTMLElement,
    private region: Region,
    look: YatraLook,
  ) {
    this.look = look;
    try {
      const mobile = window.matchMedia("(pointer: coarse)").matches;
      this.renderer = new THREE.WebGLRenderer({ antialias: !mobile, powerPreference: "default" });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.75));
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      host.appendChild(this.renderer.domElement);
      this.renderer.domElement.style.display = "block";
      this.renderer.domElement.style.touchAction = "none";
      this.ok = true;
    } catch {
      this.ok = false;
    }
    this.scene.add(
      this.hemi,
      this.sun,
      this.staticGroup,
      this.homeGroup,
      this.nodeGroup,
      this.peopleGroup,
    );
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.75, 0.92, 32),
      new THREE.MeshBasicMaterial({
        color: look.ring,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.scene.add(this.ring);
    this.buildAll();
    this.resize();
    void loadSurfaces().then((tex) => {
      this.surfaces = tex;
      applySurfaces(this.scene, this.look, tex);
    });
  }

  /** Seamless surface pictures, once loaded; applied again after each rebuild. */
  private surfaces = new Map<SurfaceName, THREE.Texture>();

  get canvas() {
    return this.renderer?.domElement ?? null;
  }

  setLook(look: YatraLook) {
    this.look = look;
    this.buildAll();
  }

  setHome(home: HomeLevels) {
    const same = this.home && PARTS.every((p) => this.home![p] === home[p]);
    if (same) return;
    this.home = { ...home };
    this.buildHome();
  }

  /** How full a gathering spot looks, 0 (empty) to 1. */
  setNodeFill(id: string, frac: number) {
    if (this.fills.get(id) === frac) return;
    this.fills.set(id, frac);
    const n = this.nodes.get(id);
    if (!n) return;
    if (n.kind === "wood" || n.kind === "stone") {
      const show = Math.ceil(frac * n.items.length);
      n.items.forEach((it, i) => (it.visible = i < show));
    } else {
      const s = 0.3 + 0.7 * frac;
      n.items.forEach((it) => it.scale.set(s, s, s));
    }
  }

  resize() {
    if (!this.renderer) return;
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  rotate(d: number) {
    this.yaw += d;
  }

  zoom(d: number) {
    this.distance = Math.min(16, Math.max(5, this.distance + d));
  }

  /** Draw one frame. */
  frame(f: ViewFrame, dt: number) {
    if (!this.renderer) return;
    this.time += dt;
    const t = this.time;
    const H = (x: number, z: number) => this.region.height(x, z);

    // Player.
    const pl = this.player!;
    pl.root.position.set(f.player.x, H(f.player.x, f.player.z), f.player.z);
    turnToward(pl, f.player.facing, dt);
    animate(pl, dt, f.player.moving, f.player.working, t);

    // Villagers: face you when you're close, bob, markers.
    for (const [id, v] of this.villagers) {
      const p = v.p;
      const dx = f.player.x - p.root.position.x,
        dz = f.player.z - p.root.position.z;
      const near = Math.hypot(dx, dz) < 5 || f.talkingTo === id;
      turnToward(p, near ? Math.atan2(dx, dz) : v.home, dt);
      const busy = !near && (id === "sita" || id === "ramesh");
      animate(p, dt, false, busy && Math.sin(t * 0.7 + p.phase) > 0.2, t);
      if (id === "bikash" && !near) p.body.position.y = Math.abs(Math.sin(t * 5)) * 0.18;
      if (p.marker) {
        p.marker.visible = f.needsHelp.has(id) && f.talkingTo !== id;
        p.marker.position.y = 2.35 * (v.def.look.child ? 0.68 : 1) + Math.sin(t * 3) * 0.08;
        p.marker.rotation.y = t * 1.5;
      }
    }

    // Target ring.
    if (f.target) {
      this.ring.visible = true;
      this.ring.position.set(f.target.x, H(f.target.x, f.target.z) + 0.06, f.target.z);
      const s = 1 + Math.sin(t * 4) * 0.06;
      this.ring.scale.set(s, s, s);
    } else this.ring.visible = false;

    // Camera follows from behind at `yaw`, never under the ground.
    const py = H(f.player.x, f.player.z);
    const want = new THREE.Vector3(
      f.player.x + Math.sin(this.yaw) * this.distance,
      py + this.distance * 0.68,
      f.player.z + Math.cos(this.yaw) * this.distance,
    );
    want.y = Math.max(want.y, H(want.x, want.z) + 1.8);
    if (!this.camReady) {
      this.camPos.copy(want);
      this.camReady = true;
    } else this.camPos.lerp(want, Math.min(1, dt * 6));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(f.player.x, py + 1.3, f.player.z);

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    for (const g of [this.staticGroup, this.homeGroup, this.nodeGroup, this.peopleGroup])
      disposeTree(g);
    disposeTree(this.ring);
    this.renderer?.dispose();
    this.renderer?.domElement.remove();
  }

  // ---- building the scene ----

  private buildAll() {
    const L = this.look;
    this.scene.background = new THREE.Color(L.sky);
    this.scene.fog = new THREE.Fog(L.fog, L.fogNear, L.fogFar);
    this.hemi.color.setHex(L.hemiSky);
    this.hemi.groundColor.setHex(L.hemiGround);
    this.hemi.intensity = L.hemiStrength;
    this.sun.color.setHex(L.sun);
    this.sun.intensity = L.sunStrength;
    this.sun.position.set(-40, 80, 30);
    (this.ring.material as THREE.MeshBasicMaterial).color.setHex(L.ring);
    this.buildStatic();
    this.buildNodes();
    this.buildPeople();
    if (this.home) this.buildHome();
  }

  private clear(g: THREE.Group) {
    disposeTree(g);
    g.clear();
  }

  private buildStatic() {
    const L = this.look;
    const R = this.region;
    this.clear(this.staticGroup);
    this.staticGroup.add(terrain(R, L));
    const batch = new Batch();
    for (const b of R.buildings) {
      const base = m4(b.x, R.height(b.x, b.z), b.z, b.rot);
      if (b.kind === "town-house" || b.kind === "shop" || b.kind === "teahouse")
        townHouse(batch, L, b, base);
      else if (b.kind === "shrine") shrine(batch, L, b, base);
      else if (b.kind === "chautari") chautari(batch, L, b, base);
      else shed(batch, L, b, base);
    }
    for (const t of R.trees) {
      const onPlatform = R.buildings.some(
        (b) => b.kind === "chautari" && Math.hypot(b.x - t.x, b.z - t.z) < 0.5,
      );
      tree(batch, L, t, R.height(t.x, t.z) + (onPlatform ? 0.85 : 0));
    }
    // Soft round shadows under trees, one merged mesh (cheap on phones; no real shadows).
    const blobs: THREE.BufferGeometry[] = [];
    for (const t of R.trees) {
      const r = (t.kind === "pipal" ? 2.6 : t.kind === "banana" ? 0.9 : 1.2) * t.scale;
      const geo = new THREE.CircleGeometry(r, 14);
      geo.rotateX(-Math.PI / 2);
      geo.translate(t.x + 0.25 * t.scale, R.height(t.x, t.z) + 0.05, t.z + 0.25 * t.scale);
      blobs.push(geo);
    }
    const mergedBlobs = blobs.length ? mergeGeometries(blobs, false) : null;
    for (const b of blobs) b.dispose();
    if (mergedBlobs) {
      const shadowMesh = new THREE.Mesh(
        mergedBlobs,
        new THREE.MeshBasicMaterial({
          color: 0x000000,
          transparent: true,
          opacity: 0.16,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
      );
      shadowMesh.renderOrder = 1;
      this.staticGroup.add(shadowMesh);
    }
    // Mini game props: a carrom table, a chungi on the ground, a potter's wheel.
    for (const s of R.spots) {
      const y = R.height(s.x, s.z);
      if (s.id === "carrom") {
        batch.add(new THREE.BoxGeometry(1.0, 0.08, 1.0), L.wood, m4(s.x, y + 0.72, s.z));
        batch.add(new THREE.BoxGeometry(0.86, 0.04, 0.86), L.plaster, m4(s.x, y + 0.77, s.z));
        batch.add(
          new THREE.CylinderGeometry(0.08, 0.1, 0.7, 5),
          L.woodDark,
          m4(s.x, y + 0.35, s.z),
        );
      } else if (s.id === "chungi") {
        batch.add(new THREE.IcosahedronGeometry(0.12, 0), L.scarf[2], m4(s.x, y + 0.12, s.z));
      } else if (s.id === "pottery") {
        batch.add(
          new THREE.CylinderGeometry(0.5, 0.5, 0.18, 12),
          L.woodDark,
          m4(s.x, y + 0.35, s.z),
        );
        batch.add(
          new THREE.CylinderGeometry(0.18, 0.28, 0.32, 8),
          L.redClay,
          m4(s.x, y + 0.6, s.z),
        );
      }
    }
    // Water.
    for (const w of R.water) {
      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(w.radius + 0.4, 24),
        new THREE.MeshLambertMaterial({ color: L.water, transparent: true, opacity: 0.88 }),
      );
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(w.x, w.level, w.z);
      this.staticGroup.add(disc);
    }
    this.staticGroup.add(batch.build());
    applySurfaces(this.staticGroup, this.look, this.surfaces);
    this.staticGroup.add(farScenery(L));
  }

  private buildNodes() {
    const L = this.look;
    const R = this.region;
    this.clear(this.nodeGroup);
    this.nodes.clear();
    const mat = (c: number) => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
    for (const n of R.nodes) {
      const g = new THREE.Group();
      g.position.set(n.x, R.height(n.x, n.z), n.z);
      g.rotation.y = (n.x * 7.3 + n.z) % (Math.PI * 2);
      const items: THREE.Object3D[] = [];
      if (n.kind === "wood") {
        const logs: [number, number, number][] = [
          [-0.18, 0.13, 0],
          [0.18, 0.13, 0.02],
          [0, 0.36, 0.01],
          [-0.36, 0.13, -0.02],
          [0.36, 0.13, 0],
          [0.18, 0.36, 0],
        ];
        for (const [x, y, z] of logs) {
          const m = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.13, 1.2, 6), mat(L.wood));
          m.rotation.x = Math.PI / 2;
          m.position.set(x, y, z);
          g.add(m);
          items.push(m);
        }
      } else if (n.kind === "stone") {
        const rocks: [number, number, number, number][] = [
          [0, 0.22, 0, 0.5],
          [0.55, 0.16, 0.2, 0.35],
          [-0.45, 0.14, 0.25, 0.32],
          [0.1, 0.14, -0.5, 0.3],
          [-0.3, 0.12, -0.35, 0.28],
          [0.45, 0.12, -0.3, 0.26],
        ];
        for (const [x, y, z, r] of rocks) {
          const m = new THREE.Mesh(
            new THREE.DodecahedronGeometry(r, 0),
            mat(shade(L.rock, 0.9 + r * 0.3)),
          );
          m.position.set(x, y, z);
          m.scale.y = 0.65;
          g.add(m);
          items.push(m);
        }
      } else if (n.kind === "clay") {
        const m = new THREE.Mesh(
          new THREE.SphereGeometry(0.75, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2),
          mat(L.redClay),
        );
        m.scale.y = 0.55;
        g.add(m);
        items.push(m);
        const hoe = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.1), mat(L.woodDark));
        hoe.position.set(0.7, 0.1, 0.2);
        hoe.rotation.y = 0.6;
        g.add(hoe);
      } else {
        // A straw stack wound round a pole, as on the terraces.
        const stack = new THREE.Group();
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.05, 0.05, 2.4, 5),
          mat(L.woodDark),
        );
        pole.position.y = 1.2;
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 0.9, 8), mat(L.thatch));
        body.position.y = 0.45;
        const top = new THREE.Mesh(
          new THREE.ConeGeometry(0.58, 0.9, 8),
          mat(shade(L.thatch, 0.92)),
        );
        top.position.y = 1.35;
        stack.add(pole, body, top);
        g.add(stack);
        items.push(stack);
      }
      this.nodeGroup.add(g);
      this.nodes.set(n.id, { group: g, items, kind: n.kind });
      const fill = this.fills.get(n.id);
      if (fill !== undefined) {
        this.fills.delete(n.id);
        this.setNodeFill(n.id, fill);
      }
    }
  }

  private buildPeople() {
    const L = this.look;
    const R = this.region;
    const keep = this.player
      ? { x: this.player.root.position.x, z: this.player.root.position.z, f: this.player.facing }
      : null;
    this.clear(this.peopleGroup);
    this.villagers.clear();
    this.player = person(L, L.player.cloth, L.player.scarf, { doko: true });
    if (keep) {
      this.player.root.position.set(keep.x, 0, keep.z);
      this.player.facing = keep.f;
    }
    this.peopleGroup.add(this.player.root);
    let i = 0;
    for (const v of R.villagers) {
      const def = VILLAGERS[v.id];
      if (!def) continue;
      const shawl = ["maya", "kanchi", "sita"].includes(def.id);
      const p = person(
        L,
        L.cloth[def.look.cloth % L.cloth.length],
        L.scarf[def.look.scarf % L.scarf.length],
        {
          height: def.look.height,
          child: def.look.child,
          elder: def.look.elder,
          shawl,
        },
      );
      p.root.position.set(v.x, R.height(v.x, v.z), v.z);
      const home = v.z < ridgeZ(v.x) ? 0 : Math.PI;
      p.facing = home;
      p.phase = i++ * 1.7;
      const marker = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.16, 0),
        new THREE.MeshBasicMaterial({ color: L.ring }),
      );
      p.root.add(marker);
      p.marker = marker;
      this.peopleGroup.add(p.root);
      this.villagers.set(v.id, { p, def, home });
    }
  }

  private buildHome() {
    const L = this.look;
    const R = this.region;
    const home = this.home!;
    this.clear(this.homeGroup);
    const batch = new Batch();
    const y = R.height(R.home.x, R.home.z);
    for (const part of PARTS) {
      const pos = partPosition(R, part);
      const level = home[part];
      // Facing -z: toward the path and the street above.
      const base = m4(pos.x, y, pos.z, Math.PI);
      if (level <= 0) {
        stakes(batch, L, base, PART_INFO[part].slot.w, PART_INFO[part].slot.d);
        continue;
      }
      homePart(batch, L, part, level, base);
    }
    this.homeGroup.add(batch.build());
    applySurfaces(this.homeGroup, this.look, this.surfaces);
  }
}

/** Four stakes marking where something can be built. */
function stakes(batch: Batch, L: YatraLook, base: THREE.Matrix4, w: number, d: number) {
  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    batch.add(
      new THREE.BoxGeometry(0.07, 0.5, 0.07),
      L.wood,
      base.clone().multiply(m4((sx * w) / 2, 0.25, (sz * d) / 2)),
    );
  }
}

function homePart(batch: Batch, L: YatraLook, part: Part, level: number, base: THREE.Matrix4) {
  const at = (x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1) =>
    base.clone().multiply(m4(x, y, z, ry, sx, sy, sz));
  if (part === "house") {
    const { w, d, floors } = HOUSE_SIZES[level];
    batch.add(new THREE.BoxGeometry(w + 0.3, 0.9, d + 0.3), L.stoneWall, at(0, -0.3, 0));
    const fh = level <= 2 ? 2.2 : FLOOR_H;
    for (let f = 0; f < floors; f++) {
      const y0 = 0.15 + f * fh;
      let wall = L.mud;
      if (level === 3) wall = L.stoneWall;
      if (level >= 4) wall = L.brick;
      batch.add(new THREE.BoxGeometry(w, fh, d), wall, at(0, y0 + fh / 2, 0));
      if (level <= 2) {
        // The red clay band round the bottom of a village mud house.
        batch.add(new THREE.BoxGeometry(w + 0.04, 0.8, d + 0.04), L.redClay, at(0, y0 + 0.4, 0));
      } else {
        batch.add(new THREE.BoxGeometry(w + 0.1, 0.14, d + 0.1), L.woodDark, at(0, y0 + fh, 0));
      }
      const wy = y0 + fh * 0.58;
      if (f === 0) {
        batch.add(
          new THREE.BoxGeometry(0.85, 1.75, 0.1),
          L.woodDark,
          at(0, y0 + 0.88, d / 2 + 0.03),
        );
        windows(batch, L, base, w * 0.8, wy, d / 2, 2);
      } else {
        const top = f === floors - 1;
        windows(batch, L, base, w, wy, d / 2, level === 5 && top ? 1 : 2, level === 5 && top);
      }
    }
    const top = 0.15 + floors * fh;
    if (level === 1) batch.add(hip(w + 1.0, d + 1.0, 1.5), L.thatch, at(0, top, 0));
    else if (level === 2) {
      batch.add(gable(w + 1.2, d + 1.6, 1.6), L.thatch, at(0, top, 0));
      // A porch on two posts.
      for (const s of [-1, 1])
        batch.add(
          new THREE.CylinderGeometry(0.07, 0.08, 2.0, 5),
          L.wood,
          at(s * (w / 2 - 0.2), 1.1, d / 2 + 0.7),
        );
    } else batch.add(gable(w + 1.3, d + 1.6, 1.5), level === 3 ? L.slate : L.tile, at(0, top, 0));
    if (level === 5) {
      // Carved roof struts.
      for (const s of [-1, 0, 1])
        batch.add(
          new THREE.BoxGeometry(0.1, 0.9, 0.1),
          L.woodDark,
          at(s * (w / 2 - 0.4), top - 0.4, d / 2 + 0.35, 0, 1, 1, 1),
        );
    }
  } else if (part === "garden") {
    batch.add(new THREE.BoxGeometry(3, 0.2, 3), L.redClay, at(0, 0.05, 0));
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        batch.add(
          new THREE.IcosahedronGeometry(0.2, 0),
          r % 2 ? L.leaf : L.banana,
          at(-1.1 + c * 0.73, 0.3, -1.1 + r * 0.73),
        );
      }
    }
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      batch.add(new THREE.BoxGeometry(0.06, 0.6, 0.06), L.wood, at(sx * 1.55, 0.3, sz * 1.55));
  } else if (part === "goth") {
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      batch.add(
        new THREE.CylinderGeometry(0.07, 0.08, 1.9, 5),
        L.wood,
        at(sx * 1.2, 0.95, sz * 1.1),
      );
    batch.add(new THREE.BoxGeometry(2.6, 1.0, 0.1), L.wood, at(0, 0.5, -1.15));
    batch.add(gable(3.1, 3.0, 1.0), L.thatch, at(0, 1.9, 0));
    // The cow.
    batch.add(new THREE.BoxGeometry(0.55, 0.55, 1.2), L.cow, at(0.2, 0.75, 0));
    batch.add(new THREE.BoxGeometry(0.35, 0.35, 0.45), L.cow, at(0.2, 1.0, 0.75));
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      batch.add(
        new THREE.BoxGeometry(0.1, 0.5, 0.1),
        shade(L.cow, 0.8),
        at(0.2 + sx * 0.18, 0.25, sz * 0.45),
      );
  } else if (part === "bhakari") {
    batch.add(new THREE.CylinderGeometry(0.75, 0.65, 1.5, 10), L.thatch, at(0, 0.8, 0));
    batch.add(new THREE.ConeGeometry(0.95, 0.7, 10), shade(L.thatch, 0.85), at(0, 1.9, 0));
    batch.add(new THREE.CylinderGeometry(0.7, 0.7, 0.12, 10), L.stoneWall, at(0, 0.06, 0));
  } else if (part === "dhara") {
    batch.add(new THREE.BoxGeometry(1.6, 1.0, 0.4), L.stoneWall, at(0, 0.5, -0.4));
    batch.add(new THREE.BoxGeometry(0.12, 0.12, 0.5), L.thatch, at(0, 0.75, -0.05));
    batch.add(new THREE.BoxGeometry(1.4, 0.2, 0.9), shade(L.stoneWall, 0.85), at(0, 0.1, 0.2));
    batch.add(new THREE.BoxGeometry(1.1, 0.04, 0.6), L.water, at(0, 0.22, 0.2));
  } else if (part === "chautari") {
    batch.add(new THREE.BoxGeometry(2.4, 0.45, 2.4), L.stoneWall, at(0, 0.22, 0));
    batch.add(new THREE.BoxGeometry(1.9, 0.4, 1.9), shade(L.stoneWall, 1.08), at(0, 0.62, 0));
    batch.add(new THREE.CylinderGeometry(0.14, 0.2, 1.6, 6), L.trunk, at(0, 1.6, 0));
    batch.add(new THREE.IcosahedronGeometry(1.0, 0), L.leaf, at(0, 2.7, 0));
  }
}
