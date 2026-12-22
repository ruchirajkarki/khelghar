/**
 * The cave as one mesh. The rules know only a flat map of how far the rock is;
 * here that map is given depth: hollows sink away from you, walls bulge
 * forward, and dripstone, boulders, moss and crystal grow where they would.
 */
import {
  type Cave,
  clearance,
  noise2,
  normalAt,
  poolAt,
  type Random,
  sample,
  seeded,
} from "@khelghar/echolight";
import * as THREE from "three";
import type { Models } from "./models";

const GRID = 0.4;
const DEEP = 5.8;
/** Black rock drawn past the map's edge, to hide what's behind it. */
const MARGIN = 4;

/** How far back the rock is behind this spot. 0 is the plane the bat flies in. */
export function rockDepth(cave: Cave, x: number, y: number): number {
  const s = clearance(cave, x, y);
  const wide = Math.min(1, Math.max(0, (s + 0.4) / 1.2));
  const rough = (0.34 * noise2(x * 0.7, y * 0.9, 5) + 0.16 * noise2(x * 1.9, y * 2.2, 9)) * wide;
  const t = s + rough;
  if (t < 0) return Math.min(1.8, -t * 2.6);
  // Buttresses and folds of flowstone stand out from the back wall.
  const fold =
    1 - Math.abs(noise2(x * 0.42 + 0.5 * noise2(x * 0.3, y * 0.22, 6), y * 0.13, 2)) * 2.2;
  const shelf = 0.7 * noise2(x * 0.32, y * 0.55, 3) + 0.28 * noise2(x * 1.2, y * 1.6, 4);
  return (
    -DEEP * (1 - Math.exp(-t / 1.25)) + (shelf + Math.max(0, fold) * 1.7) * Math.min(1, t * 0.7)
  );
}

class Builder {
  position: number[] = [];
  normal: number[] = [];
  shade: number[] = [];
  look: number[] = [];
  index: number[] = [];

  add(g: THREE.BufferGeometry, m: THREE.Matrix4, look: [number, number, number, number], dim = 1) {
    const base = this.position.length / 3;
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const { position, normal, aShade } = g.attributes;
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(m);
      n.fromBufferAttribute(normal, i).applyMatrix3(nm).normalize();
      this.position.push(p.x, p.y, p.z);
      this.normal.push(n.x, n.y, n.z);
      this.shade.push(aShade.getX(i) * dim);
      this.look.push(...look);
    }
    if (g.index) for (const i of g.index.array) this.index.push(base + i);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute("aShade", new THREE.Float32BufferAttribute(this.shade, 1));
    g.setAttribute("aLook", new THREE.Float32BufferAttribute(this.look, 4));
    g.setIndex(this.index);
    return g;
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Stand a model up along `up`, spun by `turn`. */
function place(at: THREE.Vector3, up: THREE.Vector3, turn: number, size: THREE.Vector3 | number) {
  const q = new THREE.Quaternion()
    .setFromUnitVectors(UP, up.clone().normalize())
    .multiply(new THREE.Quaternion().setFromAxisAngle(UP, turn));
  return new THREE.Matrix4().compose(at, q, typeof size === "number" ? v3(size, size, size) : size);
}

/** The hollow's surface: mostly the back wall, curling forward into its edges. */
function shell(cave: Cave, into: Builder) {
  const w = Math.ceil((cave.width + MARGIN * 2) / GRID) + 1;
  const h = Math.ceil((cave.height + MARGIN * 2) / GRID) + 1;
  const z = new Float32Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      z[j * w + i] = rockDepth(cave, i * GRID - MARGIN, j * GRID - MARGIN);
    }
  }
  const at = (i: number, j: number) =>
    z[Math.min(h - 1, Math.max(0, j)) * w + Math.min(w - 1, Math.max(0, i))];
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const x = i * GRID - MARGIN;
      const y = j * GRID - MARGIN;
      const here = at(i, j);
      into.position.push(x, y, here);
      const nx = at(i - 1, j) - at(i + 1, j);
      const ny = at(i, j - 1) - at(i, j + 1);
      const l = Math.hypot(nx, ny, GRID * 2);
      into.normal.push(nx / l, ny / l, (GRID * 2) / l);
      // Hollows are darker than what stands proud of them.
      const round = (at(i - 2, j) + at(i + 2, j) + at(i, j - 2) + at(i, j + 2)) / 4 - here;
      // Sound only soaks a little way into rock, so its cut face fades out.
      const outside = Math.max(-x, -y, x - cave.width, y - cave.height, 0);
      const buried = Math.min(1, Math.max(0, (clearance(cave, x, y) - outside + 2.5) / 1.7));
      into.shade.push(Math.max(0.35, Math.min(1, 0.95 - round * 0.35)) * buried ** 1.5);
      const moss = sample(cave, cave.moss, x, y);
      into.look.push(moss, 0, 0, 0.12 * noise2(x * 0.13, y * 0.13, 11));
      if (i < w - 1 && j < h - 1) {
        // Nothing deep inside solid rock is ever seen.
        if (clearance(cave, x + GRID / 2, y + GRID / 2) < -4) continue;
        const a = j * w + i;
        into.index.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
      }
    }
  }
}

/** A spot on the roof or floor, `back` units behind the bat's plane. */
function ledge(cave: Cave, x: number, y: number, back: number): THREE.Vector3 {
  const n = normalAt(cave, x, y);
  const s = clearance(cave, x, y);
  const want = -1.25 * Math.log(1 - Math.min(0.9, back / DEEP));
  return v3(x + n.x * (want - s), y + n.y * (want - s), -back);
}

function dress(cave: Cave, models: Models, into: Builder, random: Random) {
  const near = (x: number, y: number, r: number) =>
    [
      cave.start,
      cave.exit,
      ...cave.pups,
      ...cave.perches,
      ...cave.crystals,
      ...cave.stones,
      ...cave.drips,
    ].some((p) => Math.hypot(p.x - x, p.y - y) < r);
  const tries = Math.round(cave.width * cave.height * 2.6);
  const stood: THREE.Vector3[] = [];
  let placed = 0;
  for (let k = 0; k < tries && placed < 210; k++) {
    const x = random() * cave.width;
    const y = random() * cave.height;
    const s = clearance(cave, x, y);
    if (s < 0.05 || s > 0.7) continue;
    const n = normalAt(cave, x, y);
    const moss = sample(cave, cave.moss, x, y);
    const back = 1 + random() ** 0.8 * 3.6;
    const at = ledge(cave, x, y, back);
    if (clearance(cave, at.x, at.y) < 0.1 || stood.some((p) => p.distanceTo(at) < 0.95)) continue;
    const turn = random() * 6.28;
    const lean = v3((random() - 0.5) * 0.16, 1, 0.12 + random() * 0.1);
    if (moss > 0.35) {
      const face = v3(n.x, n.y, 0.55);
      into.add(
        models(random() < 0.6 ? "moss_a" : "moss_b"),
        place(at, face, turn, 0.8 + random() * 0.7),
        [1, 0, 0, 0],
      );
    } else if (n.y < -0.72 && !near(x, y, 1.3)) {
      // Never longer than the drop beneath it.
      let gap = 0;
      while (gap < 7 && clearance(cave, at.x, at.y - gap - 0.5) > 0.2) gap += 0.5;
      if (gap < 1.4) continue;
      const pick = random();
      const name = pick < 0.35 ? "drip_a" : pick < 0.7 ? "drip_b" : "drip_c";
      // The ones at the back can be giants.
      const far = back > 3 ? 1.5 : 1;
      const long = Math.min((0.7 + random() * 0.9) * far, (gap * 0.6) / 2.4 + 0.25);
      const wide = (0.8 + random() * 0.7) * far;
      into.add(
        models(name),
        place(at.setY(at.y + 0.3), lean, turn, v3(wide, long, wide)),
        [0, 0, 0, 0.1],
      );
    } else if (n.y > 0.72 && poolAt(cave, x, y - 0.5) < 0) {
      const pick = random();
      if (pick < 0.42) {
        const wide = 0.7 + random() * 0.6;
        const flip = lean.multiplyScalar(-1);
        into.add(
          models(random() < 0.4 ? "drip_a" : "drip_b"),
          place(at.setY(at.y - 0.3), flip, turn, v3(wide, 0.5 + random() * 0.6, wide)),
          [0, 0, 0, 0.1],
        );
      } else if (pick < 0.75) {
        into.add(
          models(random() < 0.5 ? "rock_a" : "rock_b"),
          place(at, lean, turn, 0.7 + random() * 0.8),
          [0, 0, 0, -0.05],
        );
      } else {
        into.add(models("mushrooms"), place(at, lean, turn, 0.8 + random() * 0.6), [0, 0, 1, 0]);
      }
    } else continue;
    stood.push(at);
    placed++;
  }
  for (const c of cave.crystals) {
    const n = normalAt(cave, c.x, c.y);
    const at = v3(c.x - n.x * 0.5, c.y - n.y * 0.5, -0.7);
    into.add(models("crystal_a"), place(at, v3(n.x, n.y, 0.35), random() * 6, 1.15), [0, 1, 0, 0]);
    into.add(
      models("crystal_b"),
      place(
        at.clone().add(v3(n.y * 0.9, -n.x * 0.9, -0.9)),
        v3(n.x + n.y * 0.5, n.y - n.x * 0.5, 0.5),
        random() * 6,
        0.85,
      ),
      [0, 1, 0, 0],
    );
  }
  for (const p of cave.perches) {
    into.add(models("perch"), place(v3(p.x, p.y + 0.42, -0.1), UP, 0, 1), [0, 0, 1, 0]);
  }
  for (const h of cave.hunters) {
    if (h.kind !== "snag") continue;
    // What it left on the nearest floor.
    let y = h.y;
    while (y > 0 && clearance(cave, h.x, y) > 0.3) y -= 0.2;
    const at = ledge(cave, h.x, y + 0.2, 2.2);
    into.add(models("bones"), place(at, v3(0.1, 1, 0.25), random() * 6, 0.75), [0, 0, 1, 0]);
  }
}

export function buildRock(cave: Cave, models: Models): THREE.BufferGeometry {
  const into = new Builder();
  shell(cave, into);
  dress(cave, models, into, seeded(`dress:${cave.id}`));
  return into.build();
}

/** Each pool's surface and the face you look at it through. */
export function buildWater(cave: Cave): THREE.BufferGeometry | null {
  if (!cave.pools.length) return null;
  const into = new Builder();
  const m = new THREE.Matrix4();
  for (const p of cave.pools) {
    const w = p.right - p.left;
    const low = p.bottom - 0.6;
    const across = Math.ceil(w / 0.7);
    const top = new THREE.PlaneGeometry(w, 8, across, 5).rotateX(-Math.PI / 2);
    top.translate((p.left + p.right) / 2, p.y, -2.6);
    const front = new THREE.PlaneGeometry(w, p.y - low, across, Math.ceil((p.y - low) / 0.6));
    front.translate((p.left + p.right) / 2, (p.y + low) / 2, 0.9);
    for (const g of [front, top]) {
      // Water stops at the bank, not a little inside it.
      const { position } = g.attributes;
      const shade = Float32Array.from({ length: position.count }, (_, i) =>
        Math.min(1, Math.max(0, clearance(cave, position.getX(i), position.getY(i)) * 2 + 0.55)),
      );
      g.setAttribute("aShade", new THREE.Float32BufferAttribute(shade, 1));
      into.add(g, m, [0, 0, 0, 0]);
      g.dispose();
    }
  }
  return into.build();
}
