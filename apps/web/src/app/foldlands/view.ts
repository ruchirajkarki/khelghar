/**
 * The map on the mapmaker's desk, in Three.js: draws the sheet, its pop-ups and
 * the courier, and turns drags into folds. It asks the rules package which folds
 * are allowed, but the game decides what happens: the view only reports.
 */

import {
  type Dir,
  E,
  type Fold,
  type FoldMap,
  flapOf,
  fold as foldRule,
  isDelivered,
  isLit,
  type Journey,
  landsOn,
  N,
  S,
  sideUp,
  spotKey,
  trailingEdge,
  W,
} from "@khelghar/foldlands";
import * as THREE from "three";
import { cardMaterial, loadModels, type ModelName, type Models } from "./models";
import { printDesk, printSide } from "./print";
import { type Prop, sceneryOf } from "./scenery";
import { type Bend, type Lay, layOf, Sheet, type Spot, spotOn, THICK } from "./sheet";
import type { Sounds } from "./sounds";

export interface ViewEvents {
  /** The player let go on a fold line; the paper is already there. */
  onFold(move: Fold): void;
  /** The player tapped a cell that lies on top. */
  onTap(cell: number): void;
  /** The paper wouldn't go: the courier is standing on it, or it would land on them. */
  onBlocked(why: "standing" | "covered" | "thick"): void;
  onGrab(): void;
}

interface Drag {
  pointer: number;
  /** Where the finger went down, on the table. */
  from: THREE.Vector2;
  down: { x: number; y: number };
  cell: number | null;
  pull: Pull | null;
}

/** One pull on an edge: every line it could fold on, and how far the paper gives. */
interface Pull {
  dir: Dir;
  pinch: number;
  /** The edge's place along the pull, and the finger's place across it. */
  edge: number;
  across: number;
  gain: number;
  lines: number[];
  /** The paper can lift up to here, but not where the courier stands. */
  give: number;
  why: "standing" | "covered" | "thick" | null;
  flaps: Map<number, number[]>;
  line: number | null;
  /** Where the crease is now, along the pull, and the lean of the crease. */
  crease: number;
  lean: number;
  radius: number;
}

interface Copy {
  prop: Prop;
  slot: number;
  /** 0 pressed flat, 1 standing. */
  stand: number;
  speed: number;
  wait: number;
}

const VEC: Record<Dir, [number, number]> = {
  [N]: [0, -1],
  [E]: [1, 0],
  [S]: [0, 1],
  [W]: [-1, 0],
} as Record<Dir, [number, number]>;
const FOV = 30;
const UP = new THREE.Vector3(0, 1, 0);
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export class FoldView {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 60);
  private readonly sun = new THREE.DirectionalLight(0xffffff, 2);
  private readonly sky = new THREE.HemisphereLight(0xffffff, 0x8a6a50, 1.5);
  private readonly light = { through: { value: 0.5 }, sun: { value: new THREE.Vector3() } };
  /** Holds the sheet and all that stands on it; turned over to look at the back. */
  private readonly page = new THREE.Group();
  private readonly pivot = new THREE.Group();
  private readonly desk: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial>;
  private readonly deskThings: {
    mesh: THREE.Mesh;
    side: [number, number];
    off: [number, number];
  }[] = [];
  private readonly flat: THREE.MeshLambertMaterial;
  private readonly card: THREE.MeshLambertMaterial;
  private readonly guide: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly courier = new THREE.Group();
  private readonly legs: THREE.Mesh[] = [];
  private readonly boat: THREE.Mesh;
  private readonly letters: THREE.Mesh[] = [];
  private readonly resize: ResizeObserver;

  private map: FoldMap | null = null;
  private journey: Journey | null = null;
  private lay: Lay | null = null;
  private sheet: Sheet | null = null;
  private bend: Bend | null = null;
  private copies: Copy[] = [];
  private instanced = new Map<ModelName, THREE.InstancedMesh>();

  private drag: Drag | null = null;
  /** While something plays, pulls and taps wait. */
  private get busy() {
    return this.playingNow;
  }
  private set busy(on: boolean) {
    this.playingNow = on;
    // For the browser checks, like data-view and data-line: wait for the paper to rest.
    this.renderer.domElement.dataset.busy = on ? "1" : "";
  }
  private playingNow = false;
  private run = 0;
  private frame = 0;
  private last = 0;
  private idle = 0;
  private dirty = true;
  private paperMoved = true;
  private clock = 0;
  private target = { x: 0, z: 0, far: 10, shift: 0 };
  private at = { x: 0, z: 0, far: 10, shift: 0 };
  /** Height in pixels of the words and buttons lying along the bottom. */
  private foot = 84;
  private fresh = true;
  private walker = { x: 0, z: 0, y: 0, facing: 0, aim: 0, stride: 0, swing: 0, hop: 0, sail: 0 };
  private carried = false;
  private underneath = 0;
  private night = 0;
  private glow = 0;
  private cheer = 0;

  static async create(host: HTMLElement, sounds: Sounds, events: ViewEvents, signal: AbortSignal) {
    const models = await loadModels(signal);
    signal.throwIfAborted();
    return new FoldView(host, models, sounds, events);
  }

  private constructor(
    private readonly host: HTMLElement,
    private readonly models: Models,
    private readonly sounds: Sounds,
    private readonly events: ViewEvents,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "low-power" });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const canvas = this.renderer.domElement;
    canvas.className = "absolute inset-0 h-full w-full touch-none select-none outline-none";
    canvas.setAttribute("aria-hidden", "true");
    host.prepend(canvas);

    this.scene.background = new THREE.Color(0x2a1a12);
    this.scene.add(this.sun, this.sun.target, this.sky, this.pivot);
    this.pivot.add(this.page);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.012;
    this.sun.shadow.radius = 3;

    this.flat = cardMaterial(false);
    this.card = cardMaterial(true);
    const boards = new THREE.CanvasTexture(printDesk());
    boards.colorSpace = THREE.SRGBColorSpace;
    boards.wrapS = boards.wrapT = THREE.RepeatWrapping;
    boards.repeat.set(5, 5);
    this.desk = new THREE.Mesh(
      new THREE.PlaneGeometry(44, 44).rotateX(-Math.PI / 2),
      new THREE.MeshLambertMaterial({ map: boards }),
    );
    this.desk.position.y = -0.012;
    this.desk.receiveShadow = true;
    this.scene.add(this.desk);
    const thing = (
      name: ModelName,
      side: [number, number],
      off: [number, number],
      turn: number,
      scale = 1,
    ) => {
      const mesh = new THREE.Mesh(this.models[name], this.flat);
      mesh.rotation.y = turn;
      mesh.scale.setScalar(scale);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.deskThings.push({ mesh, side, off });
    };
    thing("inkpot", [-1, -1], [-0.95, -0.15], 0.3, 1.15);
    thing("pencil", [1, 0], [0.5, -1.3], 0.09);
    thing("envelopes", [1, 1], [1.05, -0.35], -0.35, 1.1);
    thing("dividers", [-1, 1], [-0.7, -0.1], 0.5, 1.1);
    thing("envelopes", [-1, 0], [-1.3, -0.3], 1.3, 1.1);

    this.guide = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xd8432f,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    this.guide.visible = false;
    this.page.add(this.guide);

    const body = new THREE.Mesh(this.models.courier, this.flat);
    this.courier.add(body);
    for (const x of [-0.024, 0.024]) {
      const leg = new THREE.Mesh(this.models.leg, this.flat);
      leg.position.set(x, 0.095, 0);
      this.legs.push(leg);
      this.courier.add(leg);
    }
    this.boat = new THREE.Mesh(this.models.boat, this.flat);
    this.courier.add(this.boat);
    this.courier.traverse((o) => {
      o.castShadow = true;
    });
    this.page.add(this.courier);

    canvas.addEventListener("pointerdown", this.onDown);
    canvas.addEventListener("pointermove", this.onMove);
    canvas.addEventListener("pointerup", this.onUp);
    canvas.addEventListener("pointercancel", this.onCancel);
    canvas.addEventListener("contextmenu", this.onMenu);
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(host);
    this.fit();
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  private readonly onMenu = (e: Event) => e.preventDefault();

  private get calm() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  // ---------- setting the scene ----------

  /** Lay out a new map. */
  setMap(map: FoldMap, journey: Journey) {
    this.run++;
    this.busy = false;
    this.drag = null;
    this.bend = null;
    this.clearMap();
    this.map = map;
    const scenery = sceneryOf(map);
    const px = Math.min(
      256,
      Math.floor(this.renderer.capabilities.maxTextureSize / Math.max(map.w, map.h)),
    );
    this.sheet = new Sheet(
      map,
      [printSide(map, 0, scenery, px), printSide(map, 1, scenery, px)],
      this.light,
      Math.min(4, this.renderer.capabilities.getMaxAnisotropy()),
    );
    this.page.add(this.sheet.group);
    const counts = new Map<ModelName, number>();
    this.copies = scenery.props.map((prop) => {
      const slot = counts.get(prop.model) ?? 0;
      counts.set(prop.model, slot + 1);
      return { prop, slot, stand: 0, speed: 0, wait: 0 };
    });
    for (const [name, count] of counts) {
      const geometry = this.models[name].clone();
      geometry.setAttribute("aLit", new THREE.InstancedBufferAttribute(new Float32Array(count), 1));
      const mesh = new THREE.InstancedMesh(geometry, this.card, count);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.instanced.set(name, mesh);
      this.page.add(mesh);
    }
    const tint = new THREE.Color();
    for (const { prop, slot } of this.copies)
      this.instanced.get(prop.model)?.setColorAt(slot, tint.set(prop.tint));
    for (const { prop } of this.copies)
      if (prop.house !== undefined) {
        const letter = new THREE.Mesh(this.models.letter, this.flat);
        letter.castShadow = true;
        letter.userData.cell = prop.cell;
        letter.userData.side = prop.side;
        letter.userData.house = prop.house;
        this.letters.push(letter);
        this.page.add(letter);
      }
    this.night = map.start.side;
    this.fresh = true;
    this.cheer = 0;
    this.underneath = 0;
    this.walker.aim = this.walker.facing = 0;
    this.setJourney(journey, true);
    this.aimCamera();
  }

  private clearMap() {
    if (this.sheet) this.page.remove(this.sheet.group);
    this.sheet?.dispose();
    this.sheet = null;
    for (const mesh of this.instanced.values()) {
      this.page.remove(mesh);
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.instanced.clear();
    for (const l of this.letters) this.page.remove(l);
    this.letters.length = 0;
    this.copies = [];
  }

  /** Show a journey as it stands, with no movement. */
  setJourney(journey: Journey, rise = false) {
    const { map, sheet } = this;
    if (!map || !sheet) return;
    this.journey = journey;
    this.bend = null;
    this.marked = false;
    this.lay = layOf(map, journey.paper);
    sheet.crease(journey.paper);
    const lit = new Set<number>();
    for (let c = 0; c < journey.paper.x.length; c++) if (isLit(map, journey.paper, c)) lit.add(c);
    sheet.shade(this.lay, (c) =>
      lit.has(c)
        ? 1
        : map.faces[0][c].thing === "lamp" || map.faces[1][c].thing === "lamp"
          ? 0.35
          : 0,
    );
    this.placeWalker(journey.at, 0.5, 0.5);
    this.walker.sail = this.onWater(journey.at) ? 1 : 0;
    if (rise)
      this.copies.forEach((c, i) => {
        c.stand = this.calm ? this.standOf(c) : 0;
        c.wait = this.calm ? 0 : 0.15 + (i % 12) * 0.035;
      });
    this.aimCamera();
    this.touch(true);
  }

  /** The same paper, with the courier further along or a letter delivered. */
  follow(journey: Journey) {
    this.journey = journey;
    this.touch();
  }

  /** Hold a fold half up, for choosing with the keyboard. Null lets it down again. */
  hold(move: Fold | null) {
    if (!this.map || !this.journey || this.isBusy) return;
    this.bend = null;
    if (move) {
      const pull = this.startPull(move.pinch, move.dir, this.middleOf(move));
      const sign = VEC[move.dir][0] + VEC[move.dir][1];
      pull.line = move.line * sign;
      pull.crease = pull.edge + Math.min(0.55, (pull.line - pull.edge) * 0.55);
      pull.radius = 0.16;
      this.applyPull(pull, 0);
    }
    this.sounds.play("crease", 0.3, 1.2);
    this.touch(true);
  }

  /** Show the line of a fold on the map until the next thing happens. */
  mark(move: Fold) {
    if (!this.map || !this.journey || this.isBusy) return;
    const pull = this.startPull(move.pinch, move.dir, this.middleOf(move));
    pull.line = move.line * (VEC[move.dir][0] + VEC[move.dir][1]);
    this.applyPull(pull, 0);
    this.bend = null;
    this.marked = true;
    this.touch(true);
  }
  private marked = false;

  /** Halfway along the edge a fold is pulled by. */
  private middleOf(move: Fold): { x: number; y: number } {
    const { map, journey } = this;
    if (!map || !journey) return { x: 0, y: 0 };
    const { paper } = journey;
    const across = move.dir === E || move.dir === W;
    const flap = flapOf(map, paper, move);
    const mid =
      flap.reduce((sum, c) => sum + (across ? paper.y[c] : paper.x[c]) + 0.5, 0) / flap.length;
    return across ? { x: 0, y: mid } : { x: mid, y: 0 };
  }

  private onWater(cell: number) {
    const { map, journey } = this;
    if (!map || !journey) return false;
    const f = map.faces[sideUp(journey.paper, cell)][cell];
    return f.river !== 0 && f.road === 0;
  }

  private placeWalker(cell: number, u: number, v: number) {
    if (!this.lay) return;
    const { position } = spotOn(this.lay, this.bend, cell, u, v);
    Object.assign(this.walker, { x: position.x, y: position.y, z: position.z });
  }

  private touch(paper = false) {
    this.dirty = true;
    if (paper) this.paperMoved = true;
  }

  /** Frame the whole sheet, wherever its flaps reach. */
  private aimCamera() {
    const { lay } = this;
    if (!lay) return;
    const { x, y } = lay.paper;
    const x0 = Math.min(...x);
    const x1 = Math.max(...x) + 1;
    const z0 = Math.min(...y);
    const z1 = Math.max(...y) + 1;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const { width, height } = this.host.getBoundingClientRect();
    if (!width || !height) return;
    const tan = Math.tan((FOV * Math.PI) / 360);
    const wide = width / height;
    this.placeCamera(0, 0, 10);
    const right = new THREE.Vector3(1, 0, 0);
    const forward = this.camera.getWorldDirection(new THREE.Vector3());
    const up = right.clone().cross(forward);
    let far = 5;
    // Room for the words along the top and the buttons along the bottom.
    const head = 58;
    const free = Math.max(0.25, 1 - (head + this.foot) / height);
    for (const px of [x0 - 0.12, x1 + 0.12])
      for (const pz of [z0 - 0.1, z1 + 0.1])
        for (const py of [0, 0.55]) {
          const v = new THREE.Vector3(px - cx, py, pz - cz);
          const deep = v.dot(forward);
          far = Math.max(far, Math.abs(v.dot(right)) / (tan * wide * 0.96) - deep);
          const h = v.dot(up);
          far = Math.max(far, Math.abs(h) / (tan * free) - deep);
        }
    this.target = { x: cx, z: cz, far: Math.min(far, 34), shift: (this.foot - head) / 2 };
    this.renderer.domElement.dataset.view = `${cx},${cz},${this.target.far},${this.target.shift}`;
    if (this.fresh) {
      this.at = { ...this.target };
      this.fresh = false;
    }
    this.touch(true);
  }

  private placeCamera(x: number, z: number, far: number) {
    const tilt = 0.93;
    this.camera.position.set(x, Math.sin(tilt) * far, z + Math.cos(tilt) * far);
    this.camera.lookAt(x, 0, z);
    this.camera.updateMatrixWorld();
  }

  /** Keep the map in the middle of the space the words and buttons leave free. */
  private centre() {
    const { width, height } = this.size;
    this.camera.setViewOffset(width, height, 0, this.at.shift, width, height);
  }

  /** The panel along the bottom changed height: make room for it. */
  setFoot(px: number) {
    if (Math.abs(px - this.foot) < 2) return;
    this.foot = Math.min(px, this.size.height * 0.33);
    this.aimCamera();
  }

  private size = { width: 1, height: 1 };

  private fit() {
    const { width, height } = this.host.getBoundingClientRect();
    if (!width || !height) return;
    this.size = { width, height };
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.fresh = true;
    this.aimCamera();
    this.touch(true);
  }

  // ---------- hands on the paper ----------

  /** The point of the desk under the pointer, a little above it, in sheet coordinates. */
  private ground(e: { clientX: number; clientY: number }, height = 0.03): THREE.Vector2 | null {
    const box = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - box.left) / box.width) * 2 - 1,
      1 - ((e.clientY - box.top) / box.height) * 2,
    );
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const hit = ray.ray.intersectPlane(new THREE.Plane(UP, -height), new THREE.Vector3());
    return hit && new THREE.Vector2(hit.x + this.at.x, hit.z + this.at.z);
  }

  private cellAt(p: THREE.Vector2): number | null {
    const { lay } = this;
    if (!lay) return null;
    const direct = lay.top.get(spotKey(Math.floor(p.x), Math.floor(p.y)));
    if (direct !== undefined) return direct;
    // Fingers often start just off the paper's edge.
    let best: number | null = null;
    let near = 0.55;
    for (const c of lay.top.values()) {
      const dx = Math.max(lay.paper.x[c] - p.x, 0, p.x - lay.paper.x[c] - 1);
      const dz = Math.max(lay.paper.y[c] - p.y, 0, p.y - lay.paper.y[c] - 1);
      const d = Math.hypot(dx, dz);
      if (d < near) {
        near = d;
        best = c;
      }
    }
    return best;
  }

  private readonly onDown = (e: PointerEvent) => {
    if (this.drag || !e.isPrimary || e.button > 0) return;
    this.events.onGrab();
    if (this.busy || this.underneath || this.cheer) return;
    const from = this.ground(e);
    if (!from) return;
    const cell = this.cellAt(from);
    if (cell === null) return;
    this.drag = {
      pointer: e.pointerId,
      from,
      down: { x: e.clientX, y: e.clientY },
      cell,
      pull: null,
    };
    this.renderer.domElement.setPointerCapture(e.pointerId);
  };

  private readonly onMove = (e: PointerEvent) => {
    const { drag } = this;
    if (!drag || e.pointerId !== drag.pointer || drag.cell === null) {
      if (!drag && e.pointerType === "mouse") {
        const p = this.ground(e);
        this.renderer.domElement.style.cursor = p && this.cellAt(p) !== null ? "grab" : "default";
      }
      return;
    }
    const now = this.ground(e, drag.pull ? 0.12 : 0.03);
    if (!now) return;
    if (!drag.pull) {
      const moved = Math.hypot(e.clientX - drag.down.x, e.clientY - drag.down.y);
      if (moved < 9) return;
      const dx = now.x - drag.from.x;
      const dz = now.y - drag.from.y;
      const dir: Dir = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? E : W) : dz > 0 ? S : N;
      drag.pull = this.startPull(drag.cell, dir, drag.from);
      this.renderer.domElement.style.cursor = "grabbing";
    }
    this.movePull(drag.pull, now, drag.from);
  };

  private readonly onUp = (e: PointerEvent) => {
    const { drag } = this;
    if (!drag || e.pointerId !== drag.pointer) return;
    this.drag = null;
    this.renderer.domElement.style.cursor = "";
    if (!drag.pull) {
      if (drag.cell !== null) this.events.onTap(drag.cell);
      return;
    }
    const { pull } = drag;
    if (pull.line === null) {
      if (pull.why && pull.crease - pull.edge > 0.12) this.events.onBlocked(pull.why);
      void this.settle(pull, null);
    } else void this.settle(pull, pull.line);
  };

  private readonly onCancel = (e: PointerEvent) => {
    const { drag } = this;
    if (!drag || e.pointerId !== drag.pointer) return;
    this.drag = null;
    if (drag.pull) void this.settle(drag.pull, null);
  };

  /**
   * Take hold of the sheet under the finger by the edge that trails behind the
   * pull. Everything is measured along the pull, so all four ways are one.
   */
  private startPull(cell: number, dir: Dir, finger: { x: number; y: number }): Pull {
    const map = this.map as FoldMap;
    const j = this.journey as Journey;
    this.marked = false;
    const p = j.paper;
    const [vx, vz] = VEC[dir];
    const sign = vx + vz;
    const pinch = trailingEdge(map, p, cell, dir);
    const place = (c: number) => (vx ? p.x[c] : p.y[c]);
    const edge = sign > 0 ? place(pinch) : -(place(pinch) + 1);
    const hold = vx ? finger.x * sign : finger.y * sign;
    const flaps = new Map<number, number[]>();
    const lines: number[] = [];
    let why: Pull["why"] = null;
    let give = edge + 0.3;
    // Lines count away from the edge: 1 is the first that could crease.
    for (let k = 1; k <= map.w + map.h; k++) {
      const move: Fold = { pinch, dir, line: (edge + k) * sign };
      const flap = flapOf(map, p, move);
      if (flap.includes(j.at)) {
        why ??= "standing";
        break;
      }
      flaps.set(edge + k, flap);
      give = edge + k;
      const tried = foldRule(map, j, move);
      if (tried.ok) lines.push(edge + k);
      else if (landsOn(p, flap, move, j.at)) why ??= "covered";
      else if (tried.why === "thick") why ??= "thick";
      if (flap.length === (flaps.get(edge + k - 1)?.length ?? -1)) {
        // Nothing more to lift past here.
        flaps.delete(edge + k);
        const at = lines.indexOf(edge + k);
        if (at >= 0) lines.splice(at, 1);
        give = edge + k - 1;
        break;
      }
    }
    // Pulling an edge over moves it twice as far as its crease. Where the finger would run out of
    // screen before the last line, the paper runs a little ahead of it.
    const spots = [...(this.lay as Lay).top.values()].map(place);
    const end = sign > 0 ? Math.max(...spots) + 1 : -Math.min(...spots);
    const travel = Math.max(1, (end - hold) * 0.86);
    const gain = clamp(
      (2 * ((lines.at(-1) ?? edge) - edge)) / travel,
      1 + 0.2 * clamp(hold - edge, 0, 3),
      4,
    );
    return {
      dir,
      pinch,
      edge,
      across: vx ? finger.y : finger.x,
      gain,
      lines,
      give,
      why,
      flaps,
      line: null,
      crease: edge,
      lean: 0,
      radius: 0,
    };
  }

  private movePull(pull: Pull, now: THREE.Vector2, from: THREE.Vector2) {
    const [vx, vz] = VEC[pull.dir];
    const along = ((now.x - from.x) * vx + (now.y - from.y) * vz) * pull.gain;
    const aside = vx ? now.y - from.y : now.x - from.x;
    const furthest = pull.lines.length ? pull.lines[pull.lines.length - 1] : pull.edge + 0.22;
    const wanted = pull.edge + Math.max(0, along) / 2;
    // Past the last line the paper only gives a little.
    const crease = wanted > furthest ? furthest + 0.1 * (1 - Math.exp(furthest - wanted)) : wanted;
    const before = pull.crease;
    pull.crease = Math.min(crease, pull.give);
    pull.lean =
      clamp((aside / Math.max(0.7, along)) * 0.5, -0.32, 0.32) *
      clamp((pull.crease - pull.edge) * 2, 0, 1);
    pull.radius = 0.02 + 0.2 * (1 - Math.exp(-(pull.crease - pull.edge) * 2.2));
    // Snap to the nearest line, holding on to the last one a little.
    let line: number | null = null;
    let near = pull.crease - pull.edge < 0.32 ? 0 : 9;
    for (const l of pull.lines) {
      const d = Math.abs(l - pull.crease) - (l === pull.line ? 0.12 : 0);
      if (d < near) {
        near = d;
        line = l;
      }
    }
    if (line !== pull.line && line !== null) {
      this.sounds.play("crease", 0.35, 1.25);
      if ("vibrate" in navigator) navigator.vibrate(6);
    }
    pull.line = line;
    // For the browser checks: which line the paper would crease on now.
    this.renderer.domElement.dataset.line = line === null ? "" : String(line * (vx + vz));
    this.sounds.bend(Math.abs(pull.crease - before) * 9);
    this.applyPull(pull, 0);
    this.touch(true);
  }

  /** Bend the sheet the way this pull has it. */
  private applyPull(pull: Pull, drop: number, after: Lay | null = null) {
    const { lay, map } = this;
    if (!lay || !map) return;
    const [vx, vz] = VEC[pull.dir];
    const sign = vx + vz;
    const { paper } = lay;
    const lean = pull.lean;
    const size = Math.hypot(1, lean);
    const dx = (vx ? vx : lean) / size;
    const dz = (vz ? vz : lean) / size;
    // Across the flap the leaning crease reaches further on one side: keep all of it within `give`.
    const wide = [...(pull.flaps.get(pull.give) ?? pull.flaps.get(pull.edge + 1) ?? [])];
    let reach = 0;
    for (const c of wide) {
      const a = vx ? paper.y[c] : paper.x[c];
      reach = Math.max(reach, -lean * (a - pull.across), -lean * (a + 1 - pull.across));
    }
    const room = Math.max(0, pull.give - pull.crease - reach);
    const radius = Math.min(pull.radius, (room * 2) / Math.PI);
    const crease = Math.min(pull.crease, pull.give - reach);
    const lift = crease + (Math.PI * radius) / 2;
    const deepest = clamp(
      Math.ceil(lift + reach - 1e-6),
      pull.edge + 1,
      Math.max(pull.edge + 1, pull.give),
    );
    const moving = new Uint8Array(paper.x.length);
    for (const c of pull.flaps.get(deepest) ?? []) moving[c] = 1;
    const px = vx ? lift * sign : pull.across;
    const pz = vx ? pull.across : lift * sign;
    this.bend = {
      moving,
      dx,
      dz,
      lift: px * dx + pz * dz,
      radius: Math.max(radius, 0.004),
      after,
      drop,
      gripX: vx ? pull.edge * sign : pull.across,
      gripZ: vx ? pull.across : pull.edge * sign,
      grip: 0.1 * (1 - drop) * clamp((pull.crease - pull.edge) * 3, 0, 1),
    };
    const show = pull.line !== null && !drop;
    this.guide.visible = show;
    if (show && pull.line !== null) {
      const cells = pull.flaps.get(pull.line) ?? [];
      const spots = cells.map((c) => (vx ? paper.y[c] : paper.x[c]));
      const a0 = Math.min(...spots);
      const a1 = Math.max(...spots) + 1;
      this.guide.scale.set(vx ? 0.035 : a1 - a0, 1, vx ? a1 - a0 : 0.035);
      this.guide.position.set(
        vx ? pull.line * sign : (a0 + a1) / 2,
        0.035,
        vx ? (a0 + a1) / 2 : pull.line * sign,
      );
      this.guide.material.opacity = 0.7;
      this.guide.material.depthTest = false;
      this.guide.renderOrder = 5;
    }
  }

  /** Let go: crease on the line, or spring back. */
  private async settle(pull: Pull, line: number | null) {
    const { map, journey } = this;
    if (!map || !journey) return;
    const run = this.run;
    this.busy = true;
    const from = { crease: pull.crease, lean: pull.lean, radius: pull.radius };
    const sign = VEC[pull.dir][0] + VEC[pull.dir][1];
    const move: Fold = { pinch: pull.pinch, dir: pull.dir, line: (line ?? 0) * sign };
    const result = line === null ? null : foldRule(map, journey, move);
    const after = result?.ok ? layOf(map, result.journey.paper) : null;
    const to = line !== null && after ? line : pull.edge;
    const time = this.calm ? 0.12 : 0.22 + 0.16 * Math.abs(to - from.crease);
    if (after) this.sounds.play("land", 0.9, 1, time * 0.45);
    await this.play(time, (t) => {
      const e = ease(t);
      pull.crease = from.crease + (to - from.crease) * e;
      pull.lean = from.lean * (1 - e);
      pull.radius = from.radius * (1 - e) + 0.004 * e;
      pull.line = null;
      this.sounds.bend(t < 0.8 ? 0.4 * (1 - t) : 0);
      this.applyPull(pull, after ? clamp((t - 0.3) / 0.7, 0, 1) ** 2 : 0, after);
    });
    if (run !== this.run) return;
    this.sounds.bend(0);
    this.busy = false;
    if (result?.ok) {
      this.sounds.play("crease", 0.9);
      this.arrive(result.journey);
      this.events.onFold(move);
    } else this.setJourney(journey);
  }

  /** The paper has come to rest somewhere new: show it, and let things stand up. */
  private arrive(next: Journey) {
    const before = this.journey;
    if (before && next.pressed !== before.pressed) this.sounds.play("press", 0.9);
    let rising = 0;
    for (const c of this.copies) {
      const was = c.stand;
      if (was < 0.1) c.wait = this.calm ? 0 : 0.05 + (rising++ % 9) * 0.03;
    }
    if (rising) this.sounds.play("pop", 0.5, 1, 0.12);
    this.setJourney(next);
  }

  // ---------- things that play ----------

  /** Run something over time; ends early if a newer map or a skip takes over. */
  private play(seconds: number, each: (t: number) => void): Promise<void> {
    const { run } = this;
    return new Promise((done) => {
      this.playing.push({ run, seconds, age: 0, each, done });
      this.touch(true);
    });
  }
  private playing: {
    run: number;
    seconds: number;
    age: number;
    each: (t: number) => void;
    done: () => void;
  }[] = [];

  get isBusy() {
    return this.busy || this.drag !== null;
  }

  /** Fold by itself, for the keyboard and for hints. With `part` it only lifts the paper there and lets go. */
  async playFold(move: Fold, part = false): Promise<boolean> {
    const { map, journey } = this;
    if (!map || !journey || this.isBusy) return false;
    this.busy = true;
    const { run } = this;
    const [vx, vz] = VEC[move.dir];
    const sign = vx + vz;
    const pull = this.startPull(move.pinch, move.dir, this.middleOf(move));
    const line = move.line * sign;
    const goal = part ? pull.edge + (line - pull.edge) * 0.8 : line;
    await this.play(this.calm ? 0.1 : 0.45 + 0.15 * (goal - pull.edge), (t) => {
      const before = pull.crease;
      pull.crease = pull.edge + (goal - pull.edge) * ease(t) * 0.92;
      pull.radius = 0.02 + 0.2 * (1 - Math.exp(-(pull.crease - pull.edge) * 2.2));
      pull.line = line;
      this.sounds.bend(Math.abs(pull.crease - before) * 7);
      this.applyPull(pull, 0);
    });
    if (run !== this.run) return false;
    if (part) await this.play(this.calm ? 0.8 : 0.5, () => {});
    if (run !== this.run) return false;
    await this.settle(pull, part ? null : line);
    return true;
  }

  /** Take a fold back: the same movement, backwards. */
  async playUnfold(move: Fold, before: Journey) {
    const { map } = this;
    if (!map || this.isBusy) return this.setJourney(before);
    const { run } = this;
    this.busy = true;
    const after = this.lay;
    this.journey = before;
    this.lay = layOf(map, before.paper);
    const sign = VEC[move.dir][0] + VEC[move.dir][1];
    const pull = this.startPull(move.pinch, move.dir, { x: 0, y: 0 });
    pull.across = 0;
    const line = move.line * sign;
    this.sounds.play("turn", 0.5, 1.2);
    await this.play(this.calm ? 0.1 : 0.34, (t) => {
      const e = easeOut(t);
      pull.crease = line + (pull.edge - line) * e;
      pull.radius = 0.004 + 0.18 * Math.sin(Math.PI * e);
      this.applyPull(pull, clamp(1 - t * 3, 0, 1), after);
    });
    if (run !== this.run) return;
    this.busy = false;
    this.sounds.play("land", 0.4, 1.15);
    this.arrive(before);
  }

  /** Spread the sheet: lift it, undo its folds in the air, and lay it down the courier's side up. */
  async playOpen(next: Journey, folds: readonly { before: Journey; move: Fold }[]) {
    const { map, journey } = this;
    if (!map || !journey || this.isBusy) return this.setJourney(next);
    const { run } = this;
    this.busy = true;
    this.carried = true;
    this.sounds.play("open", 0.9);
    const first = folds.length ? folds[0].before : journey;
    const turnOver = sideUp(first.paper, 0) !== sideUp(next.paper, 0);
    const each = this.calm ? 0.05 : Math.max(0.16, 0.5 / Math.max(1, folds.length));
    const total = each * folds.length;
    let spent = 0;
    // The view swings to the flat sheet while the paper is in the air.
    for (const { before, move } of [...folds].reverse()) {
      const after = this.lay;
      this.journey = { ...before, at: journey.at };
      this.lay = layOf(map, before.paper);
      const sign = VEC[move.dir][0] + VEC[move.dir][1];
      const held = this.journey;
      this.journey = before;
      const pull = this.startPull(move.pinch, move.dir, { x: 0, y: 0 });
      this.journey = held;
      pull.across = 0;
      const line = move.line * sign;
      this.aimCamera();
      await this.play(each, (t) => {
        pull.crease = line + (pull.edge - line) * t;
        pull.radius = 0.004 + 0.2 * Math.sin(Math.PI * t);
        this.applyPull(pull, clamp(1 - t * 3, 0, 1), after);
        const all = (spent + t * each) / total;
        this.page.position.y = Math.sin(Math.PI * all) * 0.7;
        if (turnOver) this.turnPage(ease(all));
      });
      if (run !== this.run) return;
      spent += each;
    }
    this.carried = false;
    this.busy = false;
    this.page.position.y = 0;
    this.turnPage(0);
    // The sheet may land a little aside from where it was: move the view with it, unseen.
    if (this.lay) {
      const was = this.lay.paper;
      const x0 = Math.min(...was.x) - Math.min(...next.paper.x);
      const z0 = Math.min(...was.y) - Math.min(...next.paper.y);
      this.at.x -= x0;
      this.at.z -= z0;
    }
    this.sounds.play("land", 0.6);
    this.arrive(next);
  }

  /** Turn the whole page about the middle of what you see, 0 to 1. */
  private turnPage(t: number) {
    this.pivot.rotation.z = -Math.PI * t;
    this.pivot.position.y = Math.sin(Math.PI * t) * 1.6 + (t > 0.5 ? this.thickness() : 0);
    this.touch(true);
  }

  private thickness() {
    return this.lay ? (Math.max(...this.lay.paper.z) + 1) * THICK + 0.03 : 0;
  }

  get lookingUnderneath() {
    return this.underneath > 0;
  }

  /** Turn the page to look at the back, or back again. Nothing moves on the map. */
  async lookUnderneath(on: boolean) {
    if (this.isBusy || on === this.underneath > 0) return;
    const { run } = this;
    this.busy = true;
    this.sounds.play("turn", 0.8);
    if (on) this.underneath = 0.01;
    await this.play(this.calm ? 0.1 : 0.6, (t) => {
      const e = ease(on ? t : 1 - t);
      this.underneath = Math.max(0.01, e);
      this.turnPage(e);
    });
    if (run !== this.run) return;
    this.busy = false;
    this.underneath = on ? 1 : 0;
    this.sounds.play("land", 0.4);
    this.touch(true);
  }

  /** Walk along the road, cell by cell. `onCell` hears of each one reached. */
  async playWalk(path: readonly number[], onCell: (cell: number) => void) {
    const { map, lay, journey } = this;
    if (!map || !lay || !journey || !path.length || this.isBusy) return;
    const { run } = this;
    this.busy = true;
    const { paper } = lay;
    const mid = (c: number) => new THREE.Vector2(paper.x[c] + 0.5, paper.y[c] + 0.5);
    const cells = [journey.at, ...path];
    // From the middle of each cell to its edge, round the bend, and on.
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const here = mid(c);
      const back = i
        ? mid(cells[i - 1])
            .add(here)
            .multiplyScalar(0.5)
        : here;
      const on =
        i < cells.length - 1
          ? mid(cells[i + 1])
              .add(here)
              .multiplyScalar(0.5)
          : here;
      const wet = this.onWater(c);
      const half = !i || i === cells.length - 1;
      if (wet) this.sounds.play("oar", 0.8);
      let stepped = 0;
      await this.play((this.calm ? 0.12 : half ? 0.2 : 0.4) * (wet ? 1.5 : 1), (t) => {
        const a = back.clone().lerp(here, t);
        const b = here.clone().lerp(on, t);
        const p = a.lerp(b, t);
        const w = this.walker;
        const dx = p.x - w.x;
        const dz = p.y - w.z;
        if (Math.hypot(dx, dz) > 1e-4) w.aim = Math.atan2(dx, dz);
        w.x = p.x;
        w.z = p.y;
        w.y = this.heightAt(p.x, p.y);
        w.stride += Math.hypot(dx, dz);
        w.swing = 1;
        w.sail += ((wet ? 1 : 0) - w.sail) * 0.25;
        if (!wet && w.stride - stepped > 0.24) {
          stepped = w.stride;
          this.sounds.play("step", 0.7);
        }
        this.touch();
      });
      if (run !== this.run) return;
      this.walker.sail = wet ? 1 : 0;
      if (i) onCell(c);
    }
    this.walker.swing = 0;
    this.busy = false;
  }

  private heightAt(x: number, z: number): number {
    const { lay } = this;
    if (!lay) return 0;
    const c = lay.top.get(spotKey(Math.floor(x), Math.floor(z)));
    if (c === undefined) return this.walker.y;
    const turn = lay.paper.turn[c];
    const u = x - Math.floor(x);
    const v = z - Math.floor(z);
    return spotOn(lay, null, c, turn & 1 ? 1 - u : u, turn & 2 ? 1 - v : v).position.y;
  }

  /** The courier can't, and shows it. */
  shrug() {
    this.walker.hop = 1;
    this.touch();
  }

  /** The last letter is delivered. */
  celebrate() {
    this.cheer = 1;
    this.touch();
  }

  /** Where the courier can go from here, for tests and for the keyboard. */
  screenOf(x: number, z: number): { x: number; y: number } {
    const box = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector3(x - this.at.x, 0.03, z - this.at.z).project(this.camera);
    return { x: box.left + ((v.x + 1) / 2) * box.width, y: box.top + ((1 - v.y) / 2) * box.height };
  }

  // ---------- every frame ----------

  private readonly tick = (now: number) => {
    this.frame = requestAnimationFrame(this.tick);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    const real = Math.min(0.5, (now - this.last) / 1000);
    this.last = now;
    for (const p of this.playing.splice(0)) {
      if (p.run !== this.run) {
        p.done();
        continue;
      }
      p.age += real;
      p.each(Math.min(1, p.age / p.seconds));
      if (p.age >= p.seconds) p.done();
      else this.playing.push(p);
    }
    const moving = this.animate(dt);
    // Nothing is happening: only the letters bob, and that needs few frames.
    this.idle = moving || this.dirty || this.playing.length ? 0 : this.idle + 1;
    if (this.idle > 0 && (this.calm || this.idle % 3)) return;
    this.dirty = false;
    this.draw();
  };

  private animate(dt: number): boolean {
    this.clock += dt;
    let moving = false;
    const near = (from: number, to: number, speed: number) => {
      const next = from + (to - from) * (1 - Math.exp(-dt * speed));
      if (Math.abs(next - to) < 0.0015) return to;
      moving = true;
      return next;
    };
    for (const k of ["x", "z", "far", "shift"] as const)
      this.at[k] = near(this.at[k], this.target[k], 5);
    const { map, journey, walker } = this;
    if (!map || !journey) return moving;
    let side: number = sideUp(journey.paper, journey.at);
    if (this.underneath > 0.5) side = 1 - side;
    this.night = near(this.night, side, 3.5);
    walker.hop = Math.max(0, walker.hop - dt * 2.6);
    if (walker.hop > 0) moving = true;
    let turn = walker.aim - walker.facing;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    if (Math.abs(turn) > 0.01) {
      walker.facing += turn * (1 - Math.exp(-dt * 12));
      moving = true;
    }
    this.glow = near(this.glow, isDelivered(map, journey) ? 1 : 0, 3);
    for (const c of this.copies) {
      const goal = this.standOf(c);
      if (c.stand === goal && !c.speed) continue;
      moving = true;
      if (c.wait > 0 && goal > c.stand) {
        c.wait -= dt;
        continue;
      }
      if (this.calm) {
        c.stand = goal;
        c.speed = 0;
        continue;
      }
      // Card with a little spring: down at once, up with one small overshoot.
      const stiff = goal ? 190 : 420;
      c.speed += (goal - c.stand) * stiff * dt - c.speed * (goal ? 17 : 36) * dt;
      c.stand += c.speed * dt;
      if (Math.abs(c.stand - goal) < 0.004 && Math.abs(c.speed) < 0.05) {
        c.stand = goal;
        c.speed = 0;
      }
      if (c.stand < 0) {
        c.stand = 0;
        c.speed = 0;
      }
    }
    return moving;
  }

  /** Should this pop-up be standing now? Only when nothing lies on it and its page isn't bending. */
  private standOf({ prop }: Copy): number {
    const { lay, bend, journey } = this;
    if (!lay || !journey || this.carried) return 0;
    const { paper } = lay;
    const { cell, side } = prop;
    if (prop.rock !== undefined && journey.pressed & (1 << prop.rock)) return 0;
    if (this.underneath > 0.5) return sideUp(paper, cell) !== side && paper.z[cell] === 0 ? 1 : 0;
    if (sideUp(paper, cell) !== side || lay.top.get(spotKey(paper.x[cell], paper.y[cell])) !== cell)
      return 0;
    if (!bend) return 1;
    const x = paper.x[cell] + 0.5;
    const z = paper.y[cell] + 0.5;
    const s = x * bend.dx + z * bend.dz - bend.lift;
    if (bend.moving[cell] && s < 0.35) return 0;
    // Bow down before the flap comes over.
    for (let c = 0; c < paper.x.length; c++) {
      if (!bend.moving[c]) continue;
      const cx = paper.x[c] + 0.5;
      const cz = paper.y[c] + 0.5;
      const cs = cx * bend.dx + cz * bend.dz - bend.lift;
      if (cs > 0.4) continue;
      const beyond = Math.max(0, -cs - Math.PI * bend.radius) - cs;
      const lx = cx + bend.dx * beyond;
      const lz = cz + bend.dz * beyond;
      if (Math.abs(lx - x) < 0.95 && Math.abs(lz - z) < 0.95) return 0;
    }
    return 1;
  }

  private draw() {
    const { map, lay, sheet, journey, scene, walker } = this;
    this.placeCamera(0, 0, this.at.far);
    this.centre();
    if (!map || !lay || !sheet || !journey) return;
    if (this.paperMoved) {
      sheet.update(lay, this.bend);
      this.paperMoved = false;
    }
    if (!this.bend && !this.marked) this.guide.visible = false;
    // The view stays at the origin and the page slides under it.
    this.page.position.x = -this.at.x;
    this.page.position.z = -this.at.z;
    this.lighting();

    const matrix = new THREE.Matrix4();
    const right = new THREE.Vector3();
    const up = new THREE.Vector3();
    const back = new THREE.Vector3();
    const place = new THREE.Vector3();
    const spot: Spot = { position: new THREE.Vector3(), normal: new THREE.Vector3(), over: 0 };
    const under = this.underneath > 0.5;
    const { paper } = lay;
    for (const c of this.copies) {
      const { prop, slot } = c;
      const mesh = this.instanced.get(prop.model);
      if (!mesh) continue;
      const turn = paper.turn[prop.cell];
      let { u, v } = prop;
      // Upright things are placed as seen on the table, whichever way the paper is turned.
      if (prop.upright) {
        if (turn & 1) u = -u;
        if (turn & 2) v = -v;
        if (under) u = -u;
      }
      spotOn(lay, this.bend, prop.cell, 0.5 + u, 0.5 + v, spot);
      const showing = sideUp(paper, prop.cell) === prop.side;
      const rubble =
        prop.rock !== undefined &&
        showing &&
        !under &&
        lay.top.get(spotKey(paper.x[prop.cell], paper.y[prop.cell])) === prop.cell;
      const seen = rubble || c.stand > 0.03;
      if (!seen) {
        mesh.setMatrixAt(slot, matrix.makeScale(0, 0, 0));
        continue;
      }
      up.copy(spot.normal).multiplyScalar(showing ? 1 : -1);
      const lying = 1 - clamp(c.stand, 0, 1);
      // Stand facing the viewer; lie back along the paper when pressed.
      right.set(under ? -1 : 1, 0, 0);
      right.addScaledVector(up, -right.dot(up));
      if (right.lengthSq() < 0.02) right.set(0, 0, -1).addScaledVector(up, up.z);
      right.normalize();
      back.crossVectors(right, up).normalize();
      const spin = prop.spin;
      const sx = right.clone().multiplyScalar(Math.cos(spin)).addScaledVector(back, Math.sin(spin));
      const sz = right
        .clone()
        .multiplyScalar(-Math.sin(spin))
        .addScaledVector(back, Math.cos(spin));
      const tip = lying * 1.5;
      const tall = Math.max(c.stand, 1);
      const rise = up
        .clone()
        .multiplyScalar(Math.cos(tip) * tall)
        .addScaledVector(back, -Math.sin(tip) * 0.45);
      const squash = Math.max(0.02, Math.cos(tip));
      // Closing, it folds away into the paper.
      const s = prop.scale * (rubble ? 1 : 0.4 + 0.6 * Math.min(1, c.stand));
      // Depth collapses towards the paper as a pop-up closes.
      sz.multiplyScalar(squash * 0.7 + 0.3);
      place.copy(spot.position).addScaledVector(up, 0.004);
      matrix.makeBasis(sx.multiplyScalar(s), rise.multiplyScalar(s), sz.multiplyScalar(s));
      matrix.setPosition(place);
      mesh.setMatrixAt(slot, matrix);
      const lit = mesh.geometry.getAttribute("aLit") as THREE.InstancedBufferAttribute;
      const on = prop.lit || (prop.house !== undefined && journey.delivered & (1 << prop.house));
      lit.setX(slot, on ? 1 : 0);
    }
    for (const mesh of this.instanced.values()) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.geometry.getAttribute("aLit").needsUpdate = true;
    }

    const bob = this.calm ? 0 : Math.sin(this.clock * 2.2);
    for (const letter of this.letters) {
      const { cell, side, house } = letter.userData as {
        cell: number;
        side: number;
        house: number;
      };
      const up1 = sideUp(paper, cell) === side;
      const shown = under
        ? !up1 && paper.z[cell] === 0
        : up1 &&
          lay.top.get(spotKey(paper.x[cell], paper.y[cell])) === cell &&
          !this.bend?.moving[cell];
      letter.visible = shown && !(journey.delivered & (1 << house)) && !this.carried;
      if (!letter.visible) continue;
      const tower = side === 1 ? 1.22 : 0.86;
      const h = tower + 0.03 * bob;
      letter.position.set(paper.x[cell] + 0.5, under ? -h : h, paper.y[cell] + 0.3);
      letter.rotation.set(
        under ? Math.PI - 0.25 : -0.25,
        this.calm ? 0 : Math.sin(this.clock * 1.1) * 0.35,
        0,
      );
      if (under) letter.rotation.z = Math.PI;
      letter.scale.setScalar(1.25);
    }

    const { courier } = this;
    courier.visible = !under;
    if (this.carried) {
      // In the air the courier hangs on to the sheet.
      spotOn(lay, this.bend, journey.at, 0.5, 0.5, spot);
      const flip = this.pivot.rotation.z < -Math.PI / 2 ? -1 : 1;
      up.copy(spot.normal).multiplyScalar(spot.normal.y * flip < 0 ? -1 : 1);
      courier.position.copy(spot.position);
      courier.quaternion.setFromUnitVectors(UP, up);
    } else {
      const jump = Math.sin(walker.hop * Math.PI * 3) * walker.hop * 0.05;
      const party =
        this.cheer && !this.calm ? Math.abs(Math.sin(this.clock * 7)) * 0.09 * this.glow : 0;
      courier.position.set(
        walker.x,
        walker.y + Math.abs(jump) + party + walker.sail * 0.055,
        walker.z,
      );
      courier.quaternion.setFromAxisAngle(UP, walker.facing);
      const step = Math.sin(walker.stride * 21) * walker.swing * (1 - walker.sail);
      this.legs[0].rotation.x = step * 0.75;
      this.legs[1].rotation.x = -step * 0.75;
      courier.rotateZ(step * 0.07 + Math.sin(walker.hop * 25) * walker.hop * 0.12);
      if (walker.sail > 0.5 && !this.calm) courier.rotateZ(Math.sin(this.clock * 1.9) * 0.05);
    }
    courier.scale.setScalar(1.3);
    this.boat.visible = walker.sail > 0.4 && !this.carried;
    this.boat.rotation.y = Math.PI / 2;
    this.boat.position.y = -0.035;
    for (const leg of this.legs) leg.visible = walker.sail < 0.4;

    for (const { mesh, side, off } of this.deskThings) {
      const halfW = this.deskHalf.x;
      const halfH = this.deskHalf.z;
      mesh.position.set(side[0] * halfW + off[0], 0, side[1] * halfH + off[1]);
    }
    this.renderer.render(scene, this.camera);
  }

  private get deskHalf() {
    const { lay } = this;
    if (!lay) return { x: 2, z: 2 };
    const { x, y } = lay.paper;
    const wide = Math.max(Math.max(...x) + 1 - this.at.x, this.at.x - Math.min(...x));
    const tall = Math.max(Math.max(...y) + 1 - this.at.z, this.at.z - Math.min(...y));
    return { x: wide, z: tall };
  }

  private readonly dayTone = {
    sun: new THREE.Color(0xfff0d2),
    sky: new THREE.Color(0xf4f1e6),
    low: new THREE.Color(0xa88462),
    desk: new THREE.Color(0xffffff),
  };
  private readonly nightTone = {
    sun: new THREE.Color(0xbfcaff),
    sky: new THREE.Color(0xb9c3f2),
    low: new THREE.Color(0x6d6390),
    desk: new THREE.Color(0x8486b4),
  };

  private lighting() {
    const n = this.night;
    this.sun.color.lerpColors(this.dayTone.sun, this.nightTone.sun, n);
    this.sun.intensity = 2.5 - 0.7 * n;
    this.sky.color.lerpColors(this.dayTone.sky, this.nightTone.sky, n);
    this.sky.groundColor.lerpColors(this.dayTone.low, this.nightTone.low, n);
    this.sky.intensity = 1.55 + 0.25 * n;
    this.desk.material.color.lerpColors(this.dayTone.desk, this.nightTone.desk, n);
    this.light.through.value = 0.55 - 0.2 * n;
    // Low light from the left, a little in front, so folds and pop-ups throw shadows across the page.
    const reach = Math.max(3.2, this.at.far * 0.34);
    this.sun.position.set(-4.4, 7.2, 2.4);
    this.sun.target.position.set(0, 0, 0);
    const s = this.sun.shadow.camera;
    if (Math.abs(s.right - reach) > 0.2) {
      s.left = s.bottom = -reach;
      s.right = s.top = reach;
      s.near = 1;
      s.far = 18;
      s.updateProjectionMatrix();
    }
    this.light.sun.value
      .copy(this.sun.position)
      .normalize()
      .transformDirection(this.camera.matrixWorldInverse);
  }

  dispose() {
    this.run++;
    cancelAnimationFrame(this.frame);
    for (const p of this.playing.splice(0)) p.done();
    this.resize.disconnect();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener("pointerdown", this.onDown);
    canvas.removeEventListener("pointermove", this.onMove);
    canvas.removeEventListener("pointerup", this.onUp);
    canvas.removeEventListener("pointercancel", this.onCancel);
    canvas.removeEventListener("contextmenu", this.onMenu);
    this.clearMap();
    for (const g of Object.values(this.models)) g.dispose();
    this.flat.dispose();
    this.card.dispose();
    this.desk.geometry.dispose();
    this.desk.material.map?.dispose();
    this.desk.material.dispose();
    this.guide.geometry.dispose();
    this.guide.material.dispose();
    this.sun.shadow.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    canvas.remove();
  }
}
