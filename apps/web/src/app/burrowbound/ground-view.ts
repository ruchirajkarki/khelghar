/** Draws the ground: asks a worker for blocks near the camera and keeps their surfaces up to date. */
import {
  BLOCK,
  type BlockSkin,
  blockAt,
  blockKey,
  CELL,
  type Ground,
  SIDE,
  SPAN,
  type V3,
} from "@khelghar/burrowbound";
import * as THREE from "three";
import { type GroundLook, groundMaterial, liquidMaterial } from "./ground-material";
import type { Answer, Ask } from "./ground-worker";
import type { Quality } from "./quality";
import { SCATTER, type Scatter, type ScatterKind, STRIDE } from "./scatter";

const HALF = SPAN / 2;
const BLOCK_M = BLOCK * CELL;

interface Shown {
  land: THREE.Mesh | null;
  water: THREE.Mesh | null;
  lava: THREE.Mesh | null;
  rev: number;
  asked: number;
  busy: boolean;
  scatter: Scatter | null;
  middle: THREE.Vector3;
}

export class GroundView {
  readonly group = new THREE.Group();
  shell: THREE.Mesh | null = null;
  private worker: Worker;
  private readonly shown = new Map<number, Shown>();
  private readonly waiting = new Set<number>();
  private readonly water: THREE.MeshStandardMaterial;
  private readonly lava: THREE.MeshStandardMaterial;
  private readonly plain = new Map<string, THREE.MeshStandardMaterial>();
  private order: { key: number; x: number; y: number; z: number; d: number }[] = [];
  private ground: Ground | null = null;
  private readonly pools = new Map<ScatterKind, THREE.InstancedMesh>();
  private growAt = new THREE.Vector3(1e9, 0, 0);
  private growStale = true;
  private rev = 1;
  private openedAt = 0;
  /** Told each time the first ring of ground is all there. */
  ready = false;
  onShell: ((m: THREE.Mesh) => void) | null = null;

  constructor(
    private readonly look: GroundLook,
    private quality: Quality,
    private readonly things: THREE.Material,
  ) {
    this.water = liquidMaterial(look, false);
    this.lava = liquidMaterial(look, true);
    this.worker = this.start();
  }

  private start() {
    const w = new Worker(new URL("./ground-worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<Answer>) => this.take(e.data);
    return w;
  }
  private ask(q: Ask, move: Transferable[] = []) {
    this.worker.postMessage(q, move);
  }

  /** Begin again on a planet. */
  open(ground: Ground, what: { chapter?: number; daily?: number }) {
    this.clear();
    // A fresh worker, so nothing half-done from the last planet turns up.
    this.worker.terminate();
    this.worker = this.start();
    this.ground = ground;
    this.ready = false;
    this.openedAt = performance.now();
    this.ask({ kind: "world", ...what, shell: this.quality.far < 70 ? 56 : 80 });
  }

  setQuality(q: Quality) {
    this.quality = q;
    this.order.length = 0;
    this.growStale = true;
    for (const m of this.plain.values()) m.dispose();
    this.plain.clear();
    for (const s of this.shown.values())
      if (s.land) s.land.material = this.material(s.land.userData.kinds);
  }

  private material(kinds: [number, number, number, number]) {
    const k = kinds.join();
    let m = this.plain.get(k);
    if (!m) {
      m = groundMaterial(this.look, "land", this.quality.detail, kinds);
      this.plain.set(k, m);
    }
    return m;
  }

  /** The small things that grow, one model each. */
  setGrowth(models: Map<string, THREE.BufferGeometry>) {
    const most: Partial<Record<ScatterKind, number>> = {
      s_grass: 1500,
      s_flower: 260,
      tree: 26,
      tree_b: 26,
      pine: 60,
    };
    for (const k of SCATTER) {
      const g = models.get(k);
      if (!g) continue;
      const m = new THREE.InstancedMesh(g, this.things, most[k] ?? 160);
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = k === "tree" || k === "tree_b" || k === "pine";
      m.receiveShadow = true;
      this.pools.set(k, m);
      this.group.add(m);
    }
    this.growStale = true;
  }

  private mesh(
    origin: V3,
    s: { position: Float32Array; normal: Int8Array; index: Uint16Array | Uint32Array },
    m: THREE.Material,
  ) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(s.position, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(s.normal, 4, true));
    g.setIndex(new THREE.BufferAttribute(s.index, 1));
    g.boundingSphere = new THREE.Sphere(
      new THREE.Vector3(BLOCK_M / 2, BLOCK_M / 2, BLOCK_M / 2),
      BLOCK_M * 0.9,
    );
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(...origin);
    mesh.updateMatrixWorld();
    mesh.matrixAutoUpdate = false;
    return mesh;
  }

  private take(a: Answer) {
    if (a.kind === "shell") {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(a.shell.position, 3));
      g.setAttribute("normal", new THREE.BufferAttribute(a.shell.normal, 4, true));
      g.setAttribute("mixture", new THREE.BufferAttribute(a.shell.mix, 4, true));
      g.setAttribute("shade", new THREE.BufferAttribute(a.shell.shade, 4, true));
      g.setIndex(new THREE.BufferAttribute(a.shell.index, 1));
      const m = new THREE.Mesh(g, groundMaterial(this.look, "shell", true, [12, 13, 0, 0]));
      m.scale.setScalar(0.9955);
      m.frustumCulled = false;
      this.shell = m;
      this.group.add(m);
      this.onShell?.(m);
      return;
    }
    if (a.kind === "block") {
      this.waiting.delete(a.block.key);
      this.ground?.put(a.block);
      return;
    }
    const s = this.shown.get(a.key);
    if (!s) return;
    s.busy = false;
    if (a.scatter) s.scatter = a.scatter;
    if (a.rev < s.rev) return;
    s.rev = a.rev;
    this.set(s, a.skin);
    this.growStale = true;
  }

  private set(s: Shown, k: BlockSkin) {
    for (const [name, skin, mat] of [
      ["land", k.ground, null],
      ["water", k.water, this.water],
      ["lava", k.lava, this.lava],
    ] as const) {
      const old = s[name];
      if (old) {
        this.group.remove(old);
        old.geometry.dispose();
        s[name] = null;
      }
      if (!skin) continue;
      const m = this.mesh(
        k.origin,
        skin,
        mat ?? this.material((skin as NonNullable<BlockSkin["ground"]>).kinds),
      );
      if (name === "land") {
        const g = skin as NonNullable<BlockSkin["ground"]>;
        m.geometry.setAttribute("mixture", new THREE.BufferAttribute(g.mix, 4, true));
        m.geometry.setAttribute("shade", new THREE.BufferAttribute(g.shade, 4, true));
        m.userData.kinds = g.kinds;
        m.receiveShadow = true;
        m.castShadow = true;
      } else m.renderOrder = name === "water" ? 2 : 0;
      s[name] = m;
      this.group.add(m);
    }
  }

  /** Once a frame. `eye` is the camera; `at` the machine. */
  update(eye: V3, at: V3) {
    const g = this.ground;
    if (!g) return;
    const far = this.quality.far;
    // The list of blocks is only made again after moving a little way.
    if (
      this.order.length === 0 ||
      Math.hypot(eye[0] - this.listAt[0], eye[1] - this.listAt[1], eye[2] - this.listAt[2]) > 3 ||
      Math.hypot(at[0] - this.listFor[0], at[1] - this.listFor[1], at[2] - this.listFor[2]) > 3
    ) {
      this.listAt = [eye[0], eye[1], eye[2]];
      this.listFor = [at[0], at[1], at[2]];
      this.list(eye, at, far);
    }
    // Ask for land that isn't there yet, nearest first.
    for (const o of this.order) {
      if (this.waiting.size >= 14) break;
      if (g.has(o.key) || this.waiting.has(o.key)) continue;
      this.waiting.add(o.key);
      this.ask({ kind: "block", key: o.key });
    }
    // Then draw what is new or has changed, nearest first.
    let sent = 0;
    let missing = 0;
    for (const o of this.order) {
      // The outermost blocks are only there for their neighbours' sake.
      if (edge(o.x) || edge(o.y) || edge(o.z)) continue;
      let s = this.shown.get(o.key);
      const dirty = g.dirty.has(o.key);
      if (s && !dirty) {
        if (o.d < 26 && s.rev === 0) missing++;
        continue;
      }
      if (o.d < 26 && !s) missing++;
      if (sent >= 7 || s?.busy) continue;
      if (!this.around(g, o.x, o.y, o.z)) continue;
      if (!s) {
        s = {
          land: null,
          water: null,
          lava: null,
          rev: 0,
          asked: 0,
          busy: false,
          scatter: null,
          middle: new THREE.Vector3(
            ((o.x + 0.5) * BLOCK - HALF) * CELL,
            ((o.y + 0.5) * BLOCK - HALF) * CELL,
            ((o.z + 0.5) * BLOCK - HALF) * CELL,
          ),
        };
        this.shown.set(o.key, s);
      }
      g.dirty.delete(o.key);
      const w = g.window(o.key);
      s.asked = this.rev++;
      if (!w) {
        // All ground or all air: nothing to draw.
        s.rev = s.asked;
        this.set(s, { key: o.key, origin: [0, 0, 0], ground: null, water: null, lava: null });
        continue;
      }
      s.busy = true;
      sent++;
      const first = !s.scatter;
      this.ask({ kind: "skin", window: w, rev: s.asked, first }, [
        w.d.buffer,
        w.m.buffer,
        w.w.buffer,
      ]);
    }
    // Better to start with a hole in the distance than to wait for ever.
    if ((missing === 0 && this.order.length > 0) || performance.now() - this.openedAt > 14000)
      this.ready = true;

    // Forget what is far behind.
    if (this.shown.size > this.order.length * 1.5 + 60) {
      const keep = new Set(this.order.map((o) => o.key));
      for (const [k, s] of this.shown) {
        if (keep.has(k) || s.busy) continue;
        this.set(s, { key: k, origin: [0, 0, 0], ground: null, water: null, lava: null });
        this.shown.delete(k);
      }
    }
    const limit = far + 4;
    for (const s of this.shown.values()) {
      const d = s.middle.distanceTo(tmp.set(eye[0], eye[1], eye[2]));
      const on = d < limit + BLOCK_M * 0.6;
      if (s.land) s.land.visible = on;
      if (s.water) s.water.visible = on;
      if (s.lava) s.lava.visible = on;
    }
    this.grow(eye);
  }

  private listAt: V3 = [1e9, 0, 0];
  private listFor: V3 = [1e9, 0, 0];
  private list(eye: V3, at: V3, far: number) {
    const cx = Math.floor((eye[0] / CELL + HALF) / BLOCK);
    const cy = Math.floor((eye[1] / CELL + HALF) / BLOCK);
    const cz = Math.floor((eye[2] / CELL + HALF) / BLOCK);
    const reach = Math.ceil(far / BLOCK_M);
    this.order.length = 0;
    for (let z = cz - reach; z <= cz + reach; z++)
      for (let y = cy - reach; y <= cy + reach; y++)
        for (let x = cx - reach; x <= cx + reach; x++) {
          if (x < 0 || y < 0 || z < 0 || x >= SIDE || y >= SIDE || z >= SIDE) continue;
          const mx = ((x + 0.5) * BLOCK - HALF) * CELL;
          const my = ((y + 0.5) * BLOCK - HALF) * CELL;
          const mz = ((z + 0.5) * BLOCK - HALF) * CELL;
          const d = Math.hypot(mx - eye[0], my - eye[1], mz - eye[2]);
          if (d > far + BLOCK_M * 0.6) continue;
          const e = Math.hypot(mx - at[0], my - at[1], mz - at[2]);
          this.order.push({ key: blockKey(x, y, z), x, y, z, d: Math.min(d, e) });
        }
    this.order.sort((a, b) => a.d - b.d);
  }

  private around(g: Ground, x: number, y: number, z: number) {
    for (let k = -1; k <= 1; k++)
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) if (!g.has(blockKey(x + i, y + j, z + k))) return false;
    return true;
  }

  /** Lay out the grass and small stones near the camera. */
  private grow(eye: V3) {
    if (this.pools.size === 0) return;
    tmp.set(...eye);
    if (!this.growStale && this.growAt.distanceTo(tmp) < 5) return;
    this.growStale = false;
    this.growAt.copy(tmp);
    const g = this.ground;
    if (!g) return;
    for (const m of this.pools.values()) m.count = 0;
    const share = this.quality.growth;
    for (const [key, s] of this.shown) {
      if (!s.scatter || !s.land) continue;
      const d = s.middle.distanceTo(tmp);
      if (d > this.quality.far) continue;
      void key;
      for (const kind of SCATTER) {
        const a = s.scatter[kind];
        const m = this.pools.get(kind);
        if (!a || !m) continue;
        const tall = kind.startsWith("tree") || kind === "pine";
        if (kind === "s_grass" && d > 44) continue;
        const most = tall ? m.instanceMatrix.count : m.instanceMatrix.count * share;
        for (let i = 0; i < a.length && m.count < most; i += STRIDE) {
          if (!tall && share < 1 && (i / STRIDE) % 10 >= share * 10) continue;
          const x = a[i];
          const y = a[i + 1];
          const z = a[i + 2];
          // Only where the ground it grew on is still there.
          const under = g.sample(x - a[i + 3] * 0.7, y - a[i + 4] * 0.7, z - a[i + 5] * 0.7);
          const over = g.sample(x + a[i + 3] * 0.9, y + a[i + 4] * 0.9, z + a[i + 5] * 0.9);
          if (under < 0.05 || over > 0.1) continue;
          up.set(a[i + 3], a[i + 4], a[i + 5]);
          if (tall || kind === "s_stalactite" || kind === "s_icicle") {
            // These stand and hang true, whatever the slope.
            up.set(x, y, z).normalize();
          }
          quat.setFromUnitVectors(Y, up);
          quat.multiply(turn.setFromAxisAngle(Y, a[i + 7]));
          const k = a[i + 6];
          mat.compose(tmp2.set(x, y, z), quat, size.set(k, k, k));
          m.setMatrixAt(m.count++, mat);
        }
      }
    }
    for (const m of this.pools.values()) m.instanceMatrix.needsUpdate = true;
  }

  /** Nothing left to fetch or draw round here. */
  get settled() {
    if (this.waiting.size > 0 || !this.order.length) return false;
    for (const o of this.order) {
      if (edge(o.x) || edge(o.y) || edge(o.z)) continue;
      const s = this.shown.get(o.key);
      if (!s || s.busy) return false;
    }
    return true;
  }
  get blocksDrawn() {
    let n = 0;
    for (const s of this.shown.values()) if (s.land?.visible) n++;
    return n;
  }

  clear() {
    for (const s of this.shown.values()) {
      for (const m of [s.land, s.water, s.lava]) {
        if (!m) continue;
        this.group.remove(m);
        m.geometry.dispose();
      }
    }
    this.shown.clear();
    this.waiting.clear();
    this.order.length = 0;
    this.growStale = true;
    for (const m of this.pools.values()) m.count = 0;
    if (this.shell) {
      this.group.remove(this.shell);
      this.shell.geometry.dispose();
      (this.shell.material as THREE.Material).dispose();
      this.shell = null;
    }
  }
  dispose() {
    this.clear();
    this.worker.terminate();
    for (const m of this.plain.values()) m.dispose();
    this.water.dispose();
    this.lava.dispose();
    for (const m of this.pools.values()) m.dispose();
  }
}
const edge = (i: number) => i < 1 || i >= SIDE - 1;
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const up = new THREE.Vector3();
const size = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);
const quat = new THREE.Quaternion();
const turn = new THREE.Quaternion();
const mat = new THREE.Matrix4();

export { blockAt };
