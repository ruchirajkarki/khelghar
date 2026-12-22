/**
 * The telephone exchange in 3D (Three.js): the board, its cords, the room and
 * the town outside the window. Models come from
 * apps/web/scripts/art/party-line-models.py. This file draws a night and turns
 * fingers into plugs, pulls and keys; the rules live in @khelghar/party-line.
 *
 * The room keeps its own look in every site theme: it is a lamplit place.
 */

import {
  away,
  crossness,
  LINES,
  type LineId,
  lampLit,
  MAX_CORDS,
  pairAt,
  type Shift,
  speaking,
  TOWN,
} from "@khelghar/party-line";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { CordRope } from "./rope";

const MODELS = "/models/party-line/";

// The same sizes as party-line-models.py.
const COL = 1.06;
const ROW = 0.88;
const TOP = 3.42;
const SLOPE = (42 * Math.PI) / 180;
const PAIR = 1.12;
const HALF = 0.25;
const PLUG_AT = 0.42;
const LAMP_AT = 0.86;
const KEY_AT = 1.38;

/** Each cord has its own colour and its own weave. */
export const CORDS = [
  { name: "red", cloth: "#a8321f", fleck: "#e9c9a0", weave: "fleck" },
  { name: "yellow", cloth: "#cf9a2b", fleck: "#4a2f12", weave: "twist" },
  { name: "green", cloth: "#2f6d5a", fleck: "#dfe3c4", weave: "band" },
  { name: "white", cloth: "#d8cdb4", fleck: "#3b3630", weave: "check" },
] as const;

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const damp = (from: number, to: number, rate: number, dt: number) =>
  from + (to - from) * (1 - Math.exp(-rate * dt));
const ease = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

const DOWN = V(0, -Math.sin(SLOPE), Math.cos(SLOPE));
const OUT = V(0, Math.cos(SLOPE), Math.sin(SLOPE));
const onShelf = (x: number, along: number, out = 0) =>
  V(x, 0.06, 0.14).addScaledVector(DOWN, along).addScaledVector(OUT, out);
const pairX = (pair: number) => (pair - (MAX_CORDS - 1) / 2) * PAIR;
const cell = (line: LineId) => {
  const i = LINES.indexOf(line);
  return V(((i % 4) - 1.5) * COL, TOP - Math.floor(i / 4) * ROW, 0);
};
const jackAt = (line: LineId) => cell(line).add(V(0.17, -0.14, 0));
const FORWARD = V(0, 0, 1);
/** Tip in the hole, handle towards you, sagging a little under its cord. */
const PLUGGED = new THREE.Quaternion().setFromUnitVectors(FORWARD, V(0, 0.05, -1).normalize());
/** Models stand along +y once glTF has turned them. */
const STAND = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), FORWARD);
const RESTING = new THREE.Quaternion().setFromUnitVectors(FORWARD, OUT);
const HELD = new THREE.Quaternion().setFromUnitVectors(FORWARD, V(0, 0.55, -0.85).normalize());

interface Plug {
  pair: number;
  end: 0 | 1;
  root: THREE.Group;
  rope: CordRope;
  home: THREE.Vector3;
  /** Where it was put, to notice a landing. */
  seated: LineId | null;
}

export type Hit =
  | { kind: "jack"; line: LineId }
  | { kind: "plug"; pair: number; end: 0 | 1 }
  | { kind: "key"; pair: number };

export type Look = "board" | "window";

export interface Scene {
  shift: Shift | null;
  look: Look;
  /** 0 the dead of night, 1 first light. */
  dawn: number;
  /** 0 a few flakes, 1 a blizzard. */
  snow: number;
  /** A plug picked up with a tap or a key, waiting for a hole. */
  armed: { pair: number; end: 0 | 1 } | null;
  /** Show how it's done: a ghost of a plug going from here to there. */
  guide: { pair: number; end: 0 | 1; to: LineId } | null;
  /** Which key to point at. */
  guideKey: number | null;
  /** Nothing moves: paused. */
  still: boolean;
}

export interface Spots {
  /** Where each cord's paper goes, in CSS pixels. */
  pairs: { x: number; width: number }[];
  /** The near edge of the shelf. */
  edge: number;
  jacks: Record<LineId, { x: number; y: number; w: number; h: number }>;
}

/** How much of the bottom of the picture is covered by paper, in CSS pixels. */
const PAPER = 156;

export class BoardView {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 90);
  private clock = new THREE.Timer();
  private plugs: Plug[] = [];
  private keys: THREE.Object3D[] = [];
  private bulbs!: THREE.InstancedMesh;
  private halos!: THREE.InstancedMesh;
  private lids!: THREE.InstancedMesh;
  private dots!: THREE.InstancedMesh;
  /** gltfpack keeps a part's size on its node. */
  private lidBase = new THREE.Matrix4();
  private glow = new Float32Array(LINES.length);
  private lift = new Float32Array(LINES.length);
  private dotGlow = new Float32Array(MAX_CORDS);
  private panes = new Map<LineId, THREE.Mesh>();
  private spill: THREE.InstancedMesh | null = null;
  private paneGlow = new Map<LineId, number>();
  private ghost: THREE.Group | null = null;
  private ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private flakes: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private sky: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private key: THREE.SpotLight;
  private fire: THREE.PointLight;
  private moon: THREE.DirectionalLight;
  private fill: THREE.HemisphereLight;
  private labels: THREE.CanvasTexture;
  private map: THREE.CanvasTexture;
  private resize: ResizeObserver;
  private time = 0;
  private moving = 1;
  private at = { board: { eye: V(), to: V() }, window: { eye: V(), to: V() } };
  private swing = 0;
  private started = false;
  private jolt = 0;
  private dead = false;
  private calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  private hand: {
    id: number;
    x: number;
    y: number;
    startX: number;
    startY: number;
    touch: boolean;
    pair: number;
    end: 0 | 1;
    dragging: boolean;
    from: Hit;
  } | null = null;
  private over: LineId | null = null;
  private hold: ReturnType<typeof setTimeout> | null = null;

  state: Scene = {
    shift: null,
    look: "window",
    dawn: 0,
    snow: 0.2,
    armed: null,
    guide: null,
    guideKey: null,
    still: false,
  };
  /** A plug let go: over a hole, or over nothing. */
  onDrop: (pair: number, end: 0 | 1, line: LineId | null) => void = () => {};
  onTap: (hit: Hit) => void = () => {};
  /** Pointing at a label (or resting a finger on it). */
  onLook: (line: LineId | null) => void = () => {};
  onLayout: (spots: Spots) => void = () => {};
  /** Moves the game on. Called before every frame. */
  onStep: (dt: number) => void = () => {};

  constructor(private host: HTMLElement) {
    const phone = matchMedia("(pointer: coarse)").matches;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, phone ? 1.75 : 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Only redrawn while something on the board is moving.
    this.renderer.shadowMap.autoUpdate = false;
    const { domElement } = this.renderer;
    domElement.setAttribute("aria-hidden", "true");
    domElement.style.cssText = "display:block;width:100%;height:100%;touch-action:none";
    host.prepend(domElement);

    this.scene.background = new THREE.Color("#0b0a09");
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const box = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(box, 0.04).texture;
    this.scene.environmentIntensity = 0.22;
    box.dispose();
    pmrem.dispose();

    this.key = new THREE.SpotLight("#ffd29a", 95, 17, 0.78, 0.75, 1.5);
    this.key.position.set(1.5, 6.4, 6.2);
    this.key.target.position.set(-0.1, 1.2, 0);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048);
    this.key.shadow.bias = -0.0005;
    this.key.shadow.normalBias = 0.025;
    this.key.shadow.radius = 4;
    this.fire = new THREE.PointLight("#ff8b3d", 14, 9, 1.6);
    this.fire.position.set(4.9, -1.2, 1.9);
    const lamp = new THREE.PointLight("#ffcf8f", 5, 6, 1.7);
    lamp.position.set(1.35, 4.7, 1.75);
    this.moon = new THREE.DirectionalLight("#9db8dc", 1.4);
    this.moon.position.set(-22, 7, -9);
    this.moon.target.position.set(-5, 0, -10);
    this.fill = new THREE.HemisphereLight("#8fa0b8", "#2a1c12", 0.42);
    this.scene.add(this.key, this.key.target, this.fire, lamp);
    this.scene.add(this.moon, this.moon.target, this.fill);

    this.sky = this.makeSky();
    this.flakes = this.makeSnow();
    this.ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.2, 0.022, 10, 40),
      new THREE.MeshBasicMaterial({ color: "#ffe2a6", transparent: true, opacity: 0 }),
    );
    this.labels = new THREE.CanvasTexture(document.createElement("canvas"));
    this.labels.colorSpace = THREE.SRGBColorSpace;
    this.labels.anisotropy = 4;
    this.map = new THREE.CanvasTexture(document.createElement("canvas"));
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.scene.add(this.sky, this.flakes, this.ring);

    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(host);
    this.fit();
    domElement.addEventListener("pointerdown", this.onDown);
    domElement.addEventListener("pointermove", this.onMove);
    domElement.addEventListener("pointerup", this.onUp);
    domElement.addEventListener("pointercancel", this.onCancel);
    domElement.addEventListener("pointerleave", this.onLeave);
  }

  async load() {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const get = (name: string) => loader.loadAsync(`${MODELS}${name}.glb`);
    const pen = Promise.all([
      document.fonts.load("700 30px Kalam"),
      document.fonts.load("400 30px Kalam"),
    ]).catch(() => null);
    const [board, room, town] = await Promise.all([get("board"), get("room"), get("town"), pen]);
    if (this.dead) return;
    this.addBoard(board.scene);
    this.addRoom(room.scene);
    this.addTown(town.scene);
    this.fit();
    this.renderer.setAnimationLoop(this.draw);
  }

  dispose() {
    this.dead = true;
    if (this.hold) clearTimeout(this.hold);
    this.renderer.setAnimationLoop(null);
    this.resize.disconnect();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Points)) return;
      if (o instanceof THREE.InstancedMesh) o.dispose();
      o.geometry.dispose();
      for (const m of [o.material].flat()) {
        (m as THREE.MeshStandardMaterial).map?.dispose();
        m.dispose();
      }
    });
    this.key.dispose();
    this.scene.environment?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  /** The hill moved. */
  shake() {
    this.jolt = 1;
  }

  // ---------- building ----------

  /** Swap each named material for a real one; the baked shade multiplies it. */
  private dress(
    root: THREE.Object3D,
    looks: Record<string, THREE.MeshStandardMaterialParameters>,
    shadows = true,
    shaded = true,
  ) {
    const made: Record<string, THREE.MeshStandardMaterial> = {};
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const { name } = o.material as THREE.Material;
      made[name] ??= new THREE.MeshStandardMaterial({
        roughness: 0.8,
        vertexColors: shaded,
        ...looks[name],
      });
      o.material = made[name];
      o.castShadow = shadows;
      o.receiveShadow = shadows;
    });
    return made;
  }

  private addBoard(root: THREE.Group) {
    const brass = { color: "#c99a4e", roughness: 0.32, metalness: 0.9 };
    const part = (name: string) => {
      const o = root.getObjectByName(name);
      if (!o) throw new Error(`board.glb has no ${name}`);
      return o;
    };
    const cabinet = part("cabinet");
    const wood = this.dress(cabinet, {
      wood: { color: "#6e4022", roughness: 0.55 },
      panel: { color: "#26302b", roughness: 0.5, metalness: 0.1 },
      leather: { color: "#4a2c1e", roughness: 0.85 },
      dark: { color: "#050403", roughness: 1 },
      brass,
    });
    // Grain, without a texture: long streaks from the position.
    wood.wood.onBeforeCompile = grain;
    this.scene.add(cabinet);

    this.scene.add(this.makeLabels());

    // Plugs and their cords.
    const plug = part("plug");
    const key = part("key");
    for (let pair = 0; pair < MAX_CORDS; pair++) {
      const { cloth, fleck, weave } = CORDS[pair];
      for (const end of [0, 1] as const) {
        const root = new THREE.Group();
        const body = standing(plug);
        const loose = {
          handle: { color: cloth, roughness: 0.38 },
          band: { color: fleck, roughness: 0.5 },
          brass: { ...brass, color: "#e0b768", roughness: 0.24 },
        };
        this.dress(body, loose, true, false);
        root.add(body);
        const home = onShelf(pairX(pair) + (end ? HALF : -HALF), PLUG_AT, -0.02);
        root.position.copy(home);
        root.quaternion.copy(RESTING);
        const rope = new CordRope(weaveTexture(cloth, fleck, weave), pair);
        rope.reset(home, home);
        this.scene.add(root, rope.mesh);
        this.plugs.push({ pair, end, root, rope, home, seated: null });
      }
      const lever = new THREE.Group();
      const stick = standing(key);
      this.dress(stick, { ivory: { color: "#e9dcc0", roughness: 0.35 }, brass }, true, false);
      const rock = new THREE.Group();
      rock.add(stick);
      lever.add(rock);
      lever.position.copy(onShelf(pairX(pair), KEY_AT, 0.03));
      lever.quaternion.copy(RESTING);
      this.scene.add(lever);
      this.keys.push(rock);
    }

    // Sixteen lamps, sixteen shutters, four cord lamps: one draw each.
    root.updateMatrixWorld(true);
    const mesh = (name: string) => {
      const found: THREE.Mesh[] = [];
      part(name).traverse((o) => {
        if (o instanceof THREE.Mesh) found.push(o);
      });
      return found[0];
    };
    const [bulb, dot, lid] = [mesh("bulb"), mesh("dot"), mesh("lid")];
    this.lidBase.copy(lid.matrixWorld);
    const glass = () => new THREE.MeshBasicMaterial({ color: "#ffffff" });
    this.bulbs = new THREE.InstancedMesh(bulb.geometry, glass(), LINES.length);
    this.dots = new THREE.InstancedMesh(dot.geometry, glass(), MAX_CORDS);
    this.lids = new THREE.InstancedMesh(
      lid.geometry,
      new THREE.MeshStandardMaterial({ ...brass, color: "#b78a45" }),
      LINES.length,
    );
    this.lids.castShadow = true;
    const soft = glowTexture();
    this.halos = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.95, 0.95),
      new THREE.MeshBasicMaterial({
        map: soft,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
      LINES.length + MAX_CORDS,
    );
    const m = new THREE.Matrix4();
    for (const [i, line] of LINES.entries()) {
      const at = cell(line).add(V(-0.27, -0.14, 0.01));
      this.bulbs.setMatrixAt(i, m.makeTranslation(at).multiply(bulb.matrixWorld));
      this.halos.setMatrixAt(i, m.makeTranslation(at.clone().setZ(0.13)));
    }
    for (let p = 0; p < MAX_CORDS; p++) {
      const at = onShelf(pairX(p), LAMP_AT, 0.02);
      const face = new THREE.Quaternion().setFromUnitVectors(FORWARD, OUT);
      this.dots.setMatrixAt(
        p,
        m
          .compose(at, new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), OUT), V(1, 1, 1))
          .multiply(dot.matrixWorld),
      );
      this.halos.setMatrixAt(
        LINES.length + p,
        m.compose(at.addScaledVector(OUT, 0.1), face, V(0.7, 0.7, 0.7)),
      );
    }
    for (const x of [this.bulbs, this.halos, this.lids, this.dots]) {
      x.frustumCulled = false;
      this.scene.add(x);
    }

    const ghost = standing(plug);
    const pale = new THREE.MeshBasicMaterial({
      color: "#ffe2a6",
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    ghost.traverse((o) => {
      if (o instanceof THREE.Mesh) o.material = pale;
    });
    this.ghost = new THREE.Group();
    this.ghost.add(ghost);
    this.ghost.visible = false;
    this.scene.add(this.ghost);
  }

  /** Sixteen paper strips, written on one canvas. */
  private makeLabels() {
    const w = 256;
    const h = 72;
    const c = this.labels.image as HTMLCanvasElement;
    c.width = w * 4;
    c.height = h * 4;
    const g = c.getContext("2d");
    const geo = new THREE.BufferGeometry();
    const at: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    const letters = matchMedia("(pointer: fine)").matches;
    for (const [i, line] of LINES.entries()) {
      const col = i % 4;
      const row = Math.floor(i / 4);
      if (g) {
        const x = col * w;
        const y = row * h;
        g.fillStyle = ["#e8dcc0", "#e4d6b6", "#ebe1c8", "#e6d9ba"][(i * 7) % 4];
        g.fillRect(x, y, w, h);
        // A little foxing, so they weren't all cut yesterday.
        g.fillStyle = "rgba(120, 84, 40, 0.10)";
        for (let k = 0; k < 9; k++)
          g.fillRect(x + ((i * 53 + k * 97) % w), y + ((i * 31 + k * 41) % h), 3 + (k % 4) * 5, 2);
        g.fillStyle = "#2b2119";
        g.textBaseline = "middle";
        g.textAlign = "center";
        g.font = "700 43px Kalam, Mukta, sans-serif";
        g.save();
        g.translate(x + w / 2 - (letters ? 10 : 0), y + h / 2 + 5);
        g.rotate((((i * 37) % 7) - 3) * 0.006);
        g.fillText(TOWN[line].label, 0, 0, w - (letters ? 46 : 16));
        g.restore();
        if (letters) {
          g.fillStyle = "#8a2f1c";
          g.font = "700 27px Mukta, sans-serif";
          g.textAlign = "right";
          g.fillText("1234QWERASDFZXCV"[i], x + w - 10, y + 21);
        }
      }
      const p = cell(line);
      const n = at.length / 3;
      const [hw, hh] = [0.48, 0.13];
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        at.push(p.x + sx * hw, p.y + 0.2 + sy * hh, 0.006);
        uv.push((col + (sx + 1) / 2) / 4, 1 - (row + (1 - sy) / 2) / 4);
      }
      index.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
    this.labels.needsUpdate = true;
    geo.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(index);
    geo.computeVertexNormals();
    const paper = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ map: this.labels, roughness: 0.9 }),
    );
    paper.receiveShadow = true;
    return paper;
  }

  private addRoom(root: THREE.Group) {
    const made = this.dress(root, {
      wall: { color: "#5d6b5c", roughness: 0.95 },
      dado: { color: "#3d4a40", roughness: 0.8 },
      frame: { color: "#cfc4aa", roughness: 0.7 },
      snow: { color: "#dfe8f4", roughness: 0.95 },
      enamel: { color: "#dcdccf", roughness: 0.28 },
      clay: { color: "#a4552f", roughness: 0.85 },
      leaf: { color: "#4d6b35", roughness: 0.8, side: THREE.DoubleSide },
      petal: { color: "#c33a2c", roughness: 0.7, side: THREE.DoubleSide },
      brass: { color: "#c99a4e", roughness: 0.32, metalness: 0.9 },
      shade: { color: "#23584a", roughness: 0.3 },
      shadein: { color: "#fff0cf", emissive: "#ffd699", emissiveIntensity: 1.6 },
      iron: { color: "#26241f", roughness: 0.6, metalness: 0.6 },
      ember: { color: "#200", emissive: "#ff6a1f", emissiveIntensity: 2.6 },
      wood: { color: "#5f3a21", roughness: 0.7 },
      cork: { color: "#a87b4a", roughness: 1 },
      coat: { color: "#59463a", roughness: 1 },
    });
    made.wall.shadowSide = THREE.FrontSide;
    root.traverse((o) => {
      // The board's lamp stands in front of the wall lamp, not in its own way.
      if (o instanceof THREE.Mesh) o.castShadow = o.material !== made.wall;
      if (o instanceof THREE.Mesh && [made.brass, made.shade, made.shadein].includes(o.material))
        o.castShadow = false;
    });
    this.scene.add(root);
    const map = new THREE.Mesh(
      new THREE.PlaneGeometry(1.08, 1.6),
      new THREE.MeshStandardMaterial({ map: this.map, roughness: 0.95 }),
    );
    map.position.set(4.35, 2.36, -1.19);
    map.rotation.z = -0.03;
    drawMap(this.map.image as HTMLCanvasElement);
    this.map.needsUpdate = true;
    map.receiveShadow = true;
    this.scene.add(map);
  }

  private addTown(root: THREE.Group) {
    this.dress(
      root,
      {
        snow: { color: "#a9bfdd", roughness: 1 },
        peak: { color: "#42587d", roughness: 1 },
        track: { color: "#5f7497", roughness: 1 },
        plank: { color: "#5a4636", roughness: 1 },
        stone: { color: "#6b6a68", roughness: 1 },
        plaster: { color: "#8f8674", roughness: 1 },
        pine: { color: "#1d3532", roughness: 1 },
        iron: { color: "#1c1f24", roughness: 0.9 },
      },
      false,
    );
    const spills: THREE.Mesh[] = [];
    for (const line of LINES) {
      const o = root.getObjectByName(`win_${line}`);
      o?.traverse((m) => {
        if (!(m instanceof THREE.Mesh)) return;
        m.material = new THREE.MeshBasicMaterial({ color: "#ffb14d" });
        this.panes.set(line, m);
        this.paneGlow.set(line, 0.3);
        spills.push(m);
      });
    }
    root.position.set(-6.1, -1.5, -5.6);
    root.scale.multiplyScalar(0.6);
    root.rotation.y = 0.06;
    this.scene.add(root);
    // Lamplight on the snow outside each window.
    root.updateMatrixWorld(true);
    this.spill = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1.5, 1.1),
      new THREE.MeshBasicMaterial({
        map: glowTexture(),
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
      spills.length,
    );
    const m = new THREE.Matrix4();
    for (const [i, pane] of spills.entries()) {
      const at = new THREE.Box3().setFromObject(pane).getCenter(V());
      this.spill.setMatrixAt(i, m.makeTranslation(at.add(V(0, -0.1, 0.16))));
    }
    this.spill.frustumCulled = false;
    this.scene.add(this.spill);
  }

  private makeSky() {
    const sky = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 36),
      new THREE.ShaderMaterial({
        uniforms: { dawn: { value: 0 }, storm: { value: 0 } },
        depthWrite: false,
        vertexShader:
          "varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: `
          varying vec2 at; uniform float dawn; uniform float storm;
          float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
          void main() {
            float h = clamp((at.y - 0.42) * 2.4, 0.0, 1.0);
            vec3 night = mix(vec3(0.055, 0.10, 0.20), vec3(0.008, 0.016, 0.045), h);
            vec3 day = mix(vec3(0.95, 0.60, 0.42), vec3(0.22, 0.34, 0.52), smoothstep(0.0, 0.75, h));
            vec2 grid = at * vec2(190.0, 114.0);
            vec2 id = floor(grid);
            float r = hash(id);
            float star = step(0.93, r) * smoothstep(0.32, 0.0, length(fract(grid) - 0.5)) * (r - 0.9) * 9.0;
            vec3 grey = vec3(0.07, 0.085, 0.11);
            vec3 c = mix(mix(night + star * vec3(0.8, 0.85, 1.0), grey, storm), day, dawn);
            gl_FragColor = vec4(c, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    );
    sky.position.set(-6, 4, -26);
    return sky;
  }

  private makeSnow() {
    const n = 420;
    const at = new Float32Array(n * 3);
    for (let i = 0; i < n; i++)
      at.set([-14 + Math.random() * 17, -3 + Math.random() * 10, -2 - Math.random() * 8], i * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(at, 3));
    const flakes = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        color: "#e8f0ff",
        size: 0.055,
        map: glowTexture(),
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      }),
    );
    flakes.frustumCulled = false;
    return flakes;
  }

  // ---------- fitting ----------

  private fit() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    const half = Math.tan(((this.camera.fov / 2) * Math.PI) / 180);
    // The whole board above the paper: 4.75 across, 6 up and down.
    const share = Math.max(0.5, (h - PAPER) / h);
    const back = Math.max(4.75 / 2 / (half * this.camera.aspect), 6.05 / 2 / (half * share));
    // Phones have height to spare, so look further down on the shelf.
    const pitch = w < h ? 0.3 : 0.2;
    const mid = V(0, 1.42, 0.3);
    this.at.board.to.copy(mid);
    this.at.board.eye.copy(mid).add(V(0, Math.sin(pitch) * back, Math.cos(pitch) * back + 0.4));
    // The window, filling the picture.
    const pane = V(-5.47, 2.55, -1.2);
    const near = 4.9 / 2 / half;
    // On a wide screen the page beside it covers the right.
    const aside = Math.max(0, near * half * this.camera.aspect - 2.4) * 0.55;
    this.at.window.to.copy(pane).add(V(aside, 0, 0));
    this.at.window.eye.copy(pane).add(V(aside, 0.3, near));
    this.moving = 1;
    this.place(0);
  }

  private place(dt: number) {
    const want = this.state.look === "board" ? 1 : 0;
    if (!this.started || this.calm) this.swing = want;
    else this.swing = damp(this.swing, want, 2.6, dt);
    if (Math.abs(this.swing - want) < 0.0005) this.swing = want;
    const k = ease(this.swing);
    const { board, window: pane } = this.at;
    this.camera.position.lerpVectors(pane.eye, board.eye, k);
    // A step back on the way across.
    this.camera.position.z += Math.sin(Math.PI * k) * 0.8;
    const to = V().lerpVectors(pane.to, board.to, k);
    if (this.jolt > 0 && !this.calm) {
      this.camera.position.x += Math.sin(this.time * 61) * 0.06 * this.jolt;
      this.camera.position.y += Math.sin(this.time * 47) * 0.05 * this.jolt;
    }
    this.camera.lookAt(to);
    const { clientWidth: w, clientHeight: h } = this.host;
    // Phones show the page over the lower half: lift the town clear of it.
    const under = w < h ? h * 0.24 : 0;
    this.camera.setViewOffset(w, h, 0, under * (1 - k) + (PAPER / 2) * k, w, h);
    this.camera.updateMatrixWorld();
  }

  /** Where a point is on the page, in CSS pixels from the picture's corner. */
  private spot(p: THREE.Vector3) {
    const q = p.clone().project(this.camera);
    return {
      x: (q.x * 0.5 + 0.5) * this.host.clientWidth,
      y: (0.5 - q.y * 0.5) * this.host.clientHeight,
    };
  }

  private layout() {
    const jacks = {} as Spots["jacks"];
    for (const line of LINES) {
      const c = cell(line);
      const a = this.spot(c.clone().add(V(-COL / 2, ROW / 2 + 0.03, 0)));
      const b = this.spot(c.clone().add(V(COL / 2, -ROW / 2 + 0.03, 0)));
      jacks[line] = { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
    }
    const pairs = CORDS.map((_, i) => {
      const a = this.spot(onShelf(pairX(i) - PAIR / 2, 1.9)).x;
      const b = this.spot(onShelf(pairX(i) + PAIR / 2, 1.9)).x;
      return { x: (a + b) / 2, width: b - a };
    });
    this.onLayout({ pairs, edge: this.spot(onShelf(0, 1.98)).y, jacks });
  }

  // ---------- hands ----------

  private point(e: PointerEvent) {
    const box = this.renderer.domElement.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  }

  private cords() {
    return this.state.shift?.pairs.length ?? 0;
  }

  /** What's under this point. Generous, for thumbs. */
  hit(x: number, y: number): Hit | null {
    const shelfTop = this.spot(onShelf(0, 0, 0.55)).y;
    if (y < shelfTop) {
      for (const line of LINES) {
        const c = cell(line);
        const a = this.spot(c.clone().add(V(-COL / 2, ROW / 2 + 0.03, 0)));
        const b = this.spot(c.clone().add(V(COL / 2, -ROW / 2 + 0.03, 0)));
        if (x >= a.x && x < b.x && y >= a.y && y < b.y) return { kind: "jack", line };
      }
    }
    const split = this.spot(onShelf(0, LAMP_AT + 0.02)).y;
    for (let pair = 0; pair < this.cords(); pair++) {
      const mid = this.spot(onShelf(pairX(pair), y < split ? PLUG_AT : KEY_AT));
      const wide = this.spot(onShelf(pairX(pair) + PAIR / 2, y < split ? PLUG_AT : KEY_AT)).x;
      if (Math.abs(x - mid.x) > wide - mid.x) continue;
      if (y < split) return { kind: "plug", pair, end: x < mid.x ? 0 : 1 };
      if (y < this.spot(onShelf(0, 2.1)).y) return { kind: "key", pair };
    }
    return null;
  }

  private onDown = (e: PointerEvent) => {
    if (this.hand || this.state.look !== "board" || this.state.still || e.button > 0) return;
    if (this.hold) clearTimeout(this.hold);
    this.onLook(null);
    const { x, y } = this.point(e);
    const from = this.hit(x, y);
    const { shift } = this.state;
    if (!from || !shift) return;
    if (from.kind === "key") return this.onTap(from);
    let pair = -1;
    let end: 0 | 1 = 0;
    if (from.kind === "plug") {
      ({ pair, end } = from);
      // Its plug is up on the board: this end of the shelf is an empty hole.
      if (shift.pairs[pair].ends[end]) return this.onTap(from);
    } else {
      pair = pairAt(shift, from.line);
      if (pair >= 0) end = shift.pairs[pair].ends[0] === from.line ? 0 : 1;
    }
    this.renderer.domElement.setPointerCapture(e.pointerId);
    this.hand = {
      id: e.pointerId,
      x,
      y,
      startX: x,
      startY: y,
      touch: e.pointerType !== "mouse",
      pair,
      end,
      dragging: false,
      from,
    };
    if (from.kind === "jack") {
      const { line } = from;
      this.hold = setTimeout(() => {
        if (this.hand && !this.hand.dragging) {
          this.hand = null;
          this.onLook(line);
        }
      }, 480);
    }
  };

  private onMove = (e: PointerEvent) => {
    const { x, y } = this.point(e);
    const { hand } = this;
    if (!hand) {
      if (e.pointerType !== "mouse" || this.state.look !== "board") return;
      const over = this.hit(x, y);
      this.renderer.domElement.style.cursor = over && !this.state.still ? "pointer" : "";
      const line = over?.kind === "jack" ? over.line : null;
      if (line === this.over) return;
      this.over = line;
      this.onLook(null);
      if (this.hold) clearTimeout(this.hold);
      if (line) this.hold = setTimeout(() => this.onLook(line), 650);
      return;
    }
    if (hand.id !== e.pointerId) return;
    hand.x = x;
    hand.y = y;
    if (!hand.dragging && hand.pair >= 0 && Math.hypot(x - hand.startX, y - hand.startY) > 9) {
      hand.dragging = true;
      if (this.hold) clearTimeout(this.hold);
    }
  };

  private onUp = (e: PointerEvent) => {
    const { hand } = this;
    if (this.hold) clearTimeout(this.hold);
    if (!hand) return this.onLook(null);
    if (hand.id !== e.pointerId) return;
    this.hand = null;
    if (!hand.dragging) return this.onTap(hand.from);
    const over = this.under(hand);
    this.onDrop(hand.pair, hand.end, over);
  };

  private onCancel = () => {
    if (this.hold) clearTimeout(this.hold);
    this.hand = null;
    this.onLook(null);
  };

  private onLeave = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && !this.hand) this.onLook(null);
  };

  /** The hole the plug in hand would go into. A finger holds it a little below the tip. */
  private under(hand: { x: number; y: number; touch: boolean }): LineId | null {
    const hit = this.hit(hand.x, hand.y - (hand.touch ? 40 : 0));
    return hit?.kind === "jack" ? hit.line : null;
  }

  // ---------- drawing ----------

  private draw = () => {
    this.clock.update();
    const passed = this.clock.getDelta();
    // A slow device still keeps time; only the drawing takes smaller steps.
    if (!this.state.still) this.onStep(Math.min(1, passed));
    const dt = Math.min(0.1, passed);
    this.time += dt;
    const { shift } = this.state;
    const wasSwing = this.swing;
    this.place(dt);
    if (!this.started) this.started = true;
    if (this.swing !== wasSwing) this.moving = 1;
    this.jolt = Math.max(0, this.jolt - dt * 0.7);
    this.movePlugs(shift, dt);
    this.moveKeys(shift, dt);
    this.light(shift, dt);
    this.weather(dt);
    if (this.moving > 0) this.renderer.shadowMap.needsUpdate = true;
    this.moving = Math.max(0, this.moving - dt * 2);
    this.renderer.render(this.scene, this.camera);
    this.layout();
  };

  private movePlugs(shift: Shift | null, dt: number) {
    const { hand } = this;
    const { armed } = this.state;
    const cords = shift ? shift.pairs.length : MAX_CORDS;
    let target: LineId | null = null;
    for (const plug of this.plugs) {
      const { root, rope } = plug;
      const shown = plug.pair < cords;
      root.visible = shown;
      const line = shift?.pairs[plug.pair]?.ends[plug.end] ?? null;
      const held = hand?.dragging && hand.pair === plug.pair && hand.end === plug.end;
      const up = armed?.pair === plug.pair && armed.end === plug.end;
      const want = plug.home.clone();
      let turn = RESTING;
      if (held && hand) {
        const hole = this.under(hand);
        target = hole;
        want.copy(this.reach(hand.x, hand.y - (hand.touch ? 40 : 0), 0.95));
        // It leans in when there's a hole under it.
        if (hole) want.lerp(jackAt(hole).setZ(0.95), 0.55);
        turn = hole ? PLUGGED : HELD;
      } else if (line) {
        want.copy(jackAt(line));
        const off = Math.hypot(root.position.x - want.x, root.position.y - want.y);
        // Line it up first, then push it home.
        want.z = 0.5 + Math.min(1, off * 3) * 0.5;
        turn = PLUGGED;
      } else if (up) want.addScaledVector(OUT, 0.32 + 0.03 * Math.sin(this.time * 4));
      plug.seated = line;
      const before = root.position.clone();
      const rate = held ? 26 : line ? 15 : 11;
      const k = 1 - Math.exp(-rate * dt);
      root.position.lerp(want, k);
      root.quaternion.slerp(turn, 1 - Math.exp(-14 * dt));
      const out = root.position.distanceTo(plug.home);
      if (before.distanceToSquared(root.position) > 1e-7) this.moving = 1;
      rope.mesh.visible = shown && out > 0.04;
      if (rope.mesh.visible) {
        // The cord leaves the back of the handle.
        const back = V(0, 0, -1).applyQuaternion(root.quaternion);
        if (rope.step(plug.home, root.position, back, dt, this.calm)) this.moving = 1;
      } else rope.reset(plug.home, root.position);
    }
    this.ring.material.opacity = damp(this.ring.material.opacity, target ? 0.95 : 0, 18, dt);
    if (target) this.ring.position.copy(jackAt(target).setZ(0.09));

    const { guide } = this.state;
    const show = !!guide && !hand?.dragging;
    if (this.ghost) {
      this.ghost.visible = show;
      if (show && guide) {
        const from = onShelf(pairX(guide.pair) + (guide.end ? HALF : -HALF), PLUG_AT);
        const to = jackAt(guide.to).setZ(0.55);
        const t = this.calm ? 1 : ease(((this.time % 2.2) / 2.2) * 1.5);
        this.ghost.position.lerpVectors(from, to, t);
        this.ghost.position.z += Math.sin(Math.PI * t) * 0.9;
        this.ghost.quaternion.slerpQuaternions(RESTING, PLUGGED, t);
      }
    }
  }

  /** The point under these pixels, this far in front of the board. */
  private reach(x: number, y: number, z: number) {
    const { clientWidth: w, clientHeight: h } = this.host;
    const p = V((x / w) * 2 - 1, 1 - (y / h) * 2, 0.5).unproject(this.camera);
    const eye = this.camera.position;
    const t = (z - eye.z) / (p.z - eye.z);
    const at = eye.clone().lerp(p, t);
    // Never through the shelf.
    at.y = Math.max(at.y, -0.55);
    return at;
  }

  private moveKeys(shift: Shift | null, dt: number) {
    const cords = shift ? shift.pairs.length : MAX_CORDS;
    for (const [i, key] of this.keys.entries()) {
      const p = shift?.pairs[i];
      key.visible = i < cords;
      const nudge = this.state.guideKey === i && !this.calm ? Math.sin(this.time * 6) * 0.14 : 0;
      const want = (p?.key ? 0.5 : -0.42) + (p?.key ? 0 : nudge);
      const next = damp(key.rotation.x, want, 22, dt);
      if (Math.abs(next - key.rotation.x) > 1e-4) this.moving = 1;
      key.rotation.x = next;
    }
  }

  private light(shift: Shift | null, dt: number) {
    const c = new THREE.Color();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const { time } = this;
    let moved = false;
    for (const [i, line] of LINES.entries()) {
      const lit = !!shift && lampLit(shift, line);
      const cross = shift ? crossness(shift, line) : 0;
      // The longer they wait, the faster it blinks.
      const beat = this.calm ? 1 : 0.78 + 0.22 * Math.sin(time * (3 + cross * 15));
      this.glow[i] = damp(this.glow[i], lit ? beat : 0, lit ? 18 : 9, dt);
      const g = this.glow[i];
      this.bulbs.setColorAt(i, c.setRGB(0.05 + g * 2.6, 0.035 + g * 1.5, 0.02 + g * 0.5));
      this.halos.setColorAt(i, c.setRGB(g * 0.5, g * 0.26, g * 0.08));
      const before = this.lift[i];
      this.lift[i] = damp(before, lit ? 1 : 0, lit ? 16 : 10, dt);
      if (Math.abs(before - this.lift[i]) > 1e-4) moved = true;
      const rattle = lit && cross > 0.55 && !this.calm ? Math.sin(time * 38) * 0.07 : 0;
      const at = cell(line).add(V(-0.27, 0.01, 0.05));
      q.setFromAxisAngle(V(1, 0, 0), -(this.lift[i] * 1.95 + rattle));
      this.lids.setMatrixAt(i, m.compose(at, q, V(1, 1, 1)).multiply(this.lidBase));
    }
    if (moved) this.moving = 1;
    for (let i = 0; i < MAX_CORDS; i++) {
      const p = shift?.pairs[i];
      let want = 0;
      if (p && shift) {
        if (p.phase === "asking") want = 0.9;
        else if (p.phase === "ringing") want = time % 1 < 0.5 ? 0.8 : 0.1;
        else if (p.phase === "talking")
          want = speaking(shift, i) ? 0.45 + 0.35 * Math.abs(Math.sin(time * 11 + i)) : 0.08;
        else if (p.phase === "done") want = 1;
        else if (shift.party && p.ends.some(Boolean))
          want = p.key ? (speaking(shift, i) ? 1 : 0.5) : 0.15;
      }
      this.dotGlow[i] = damp(this.dotGlow[i], want, 20, dt);
      const g = this.dotGlow[i];
      const done = p?.phase === "done";
      this.dots.setColorAt(
        i,
        done ? c.setRGB(g * 2, g * 0.42, g * 0.2) : c.setRGB(0.05 + g * 2, 0.04 + g * 1.4, g * 0.6),
      );
      this.halos.setColorAt(
        LINES.length + i,
        done ? c.setRGB(g * 0.5, g * 0.08, 0.02) : c.setRGB(g * 0.4, g * 0.26, g * 0.08),
      );
    }
    for (const x of [this.bulbs, this.halos, this.dots])
      if (x.instanceColor) x.instanceColor.needsUpdate = true;
    this.lids.instanceMatrix.needsUpdate = true;

    // Windows in town: whoever is on the telephone has their light on.
    let lamp = 0;
    for (const [line, pane] of this.panes) {
      let want = 0.32;
      if (shift) {
        const on = pairAt(shift, line) >= 0 || lampLit(shift, line);
        want = on ? 1 : shift.world.night * 7 + LINES.indexOf(line) * 5 > 60 ? 0.12 : 0.32;
        if (shift.party) want = shift.party.spoke.includes(line) ? 1.2 : 0.02;
        if (away(shift.world, line) && !on) want = 0.02;
      }
      const g = damp(this.paneGlow.get(line) ?? 0, want, 5, dt);
      this.paneGlow.set(line, g);
      (pane.material as THREE.MeshBasicMaterial).color.setRGB(
        0.02 + g * 2.1,
        0.02 + g * 1.05,
        0.03 + g * 0.3,
      );
      this.spill?.setColorAt(lamp++, c.setRGB(g * 0.42, g * 0.2, g * 0.05));
    }
    if (this.spill?.instanceColor) this.spill.instanceColor.needsUpdate = true;
    this.fire.intensity = 13 + (this.calm ? 0 : Math.sin(time * 9) + Math.sin(time * 5.3) * 1.4);
  }

  private weather(dt: number) {
    const { dawn, snow } = this.state;
    const u = this.sky.material.uniforms;
    u.dawn.value = damp(u.dawn.value, dawn, 1.6, dt);
    u.storm.value = damp(u.storm.value, Math.max(0, snow - 0.4) * 1.5, 1.6, dt);
    const d = u.dawn.value;
    this.moon.intensity = 1.5 + d * 1.6;
    this.moon.color.set("#9db8dc").lerp(new THREE.Color("#ffb98a"), d);
    this.fill.intensity = 0.42 + d * 0.9;
    const { geometry, material } = this.flakes;
    const n = Math.round(60 + snow * 360);
    geometry.setDrawRange(0, n);
    material.size = 0.05 + snow * 0.02;
    if (this.calm) return;
    const at = geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < n; i++) {
      const y = at.getY(i) - dt * (0.45 + (i % 7) * 0.08 + snow * 1.3);
      let x = at.getX(i) + dt * (Math.sin(this.time * 0.7 + i) * 0.14 + snow * snow * 2.2);
      if (x > 3) x -= 17;
      at.setXYZ(i, x, y < -3 ? y + 10 : y, at.getZ(i));
    }
    at.needsUpdate = true;
  }
}

/** A copy of a model that points along +z instead of standing on +y. */
function standing(model: THREE.Object3D) {
  const g = new THREE.Group();
  g.add(model.clone());
  g.quaternion.copy(STAND);
  return g;
}

/** Streaks along the wood, worked out from where each point is. */
function grain(shader: { vertexShader: string; fragmentShader: string }) {
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vAt;")
    .replace(
      "#include <project_vertex>",
      "#include <project_vertex>\nvAt = (modelMatrix * vec4(transformed, 1.0)).xyz;",
    );
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vAt;")
    .replace(
      "#include <color_fragment>",
      `#include <color_fragment>
      bool upright = abs(vAt.x) > 2.3 && vAt.y > 0.2;
      vec2 run = upright ? vAt.yx : vAt.xy + vec2(0.0, vAt.z);
      float wave = run.y * 34.0 + 1.6 * sin(run.x * 1.3) + 0.7 * sin(run.x * 3.7 + run.y * 9.0);
      float streak = 0.5 + 0.5 * sin(wave + 2.2 * sin(run.y * 7.0));
      float fine = 0.5 + 0.5 * sin(run.y * 190.0 + 3.0 * sin(run.x * 2.1));
      diffuseColor.rgb *= 0.84 + 0.13 * streak + 0.08 * fine;`,
    );
}

function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  if (g) {
    const round = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    round.addColorStop(0, "rgba(255,255,255,1)");
    round.addColorStop(0.25, "rgba(255,255,255,0.45)");
    round.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = round;
    g.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(c);
}

/** Woven cloth for a cord. */
function weaveTexture(cloth: string, fleck: string, weave: (typeof CORDS)[number]["weave"]) {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d");
  if (g) {
    g.fillStyle = cloth;
    g.fillRect(0, 0, 32, 32);
    // Threads.
    for (let i = 0; i < 32; i += 4) {
      g.fillStyle = i % 8 ? "rgba(0,0,0,0.16)" : "rgba(255,255,255,0.08)";
      for (let y = 0; y < 32; y++) g.fillRect((i + y) % 32, y, 2, 1);
    }
    g.fillStyle = fleck;
    if (weave === "fleck")
      for (const [x, y] of [
        [4, 6],
        [20, 22],
      ])
        g.fillRect(x, y, 7, 5);
    if (weave === "twist") for (let y = 0; y < 32; y++) g.fillRect(y, y, 6, 1);
    if (weave === "band") g.fillRect(0, 12, 32, 7);
    if (weave === "check") {
      g.fillRect(0, 0, 16, 8);
      g.fillRect(16, 16, 16, 8);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Somebody's pencil map of the town, pinned to the corkboard. */
function drawMap(c: HTMLCanvasElement) {
  c.width = 270;
  c.height = 400;
  const g = c.getContext("2d");
  if (!g) return;
  g.fillStyle = "#e9dfc6";
  g.fillRect(0, 0, 270, 400);
  g.strokeStyle = "#4a3a2b";
  g.fillStyle = "#4a3a2b";
  g.lineWidth = 2.2;
  g.lineJoin = "round";
  g.font = "700 24px Kalam, sans-serif";
  g.fillText("Kettle Gap", 18, 32);
  g.beginPath();
  g.moveTo(8, 118);
  for (const [x, y] of [
    [48, 62],
    [84, 96],
    [128, 46],
    [170, 98],
    [196, 84],
    [214, 104],
    [262, 56],
  ])
    g.lineTo(x, y);
  g.stroke();
  g.setLineDash([7, 5]);
  g.beginPath();
  g.moveTo(28, 372);
  g.bezierCurveTo(170, 372, 190, 300, 90, 262);
  g.bezierCurveTo(40, 230, 210, 210, 180, 160);
  g.lineTo(204, 96);
  g.stroke();
  g.setLineDash([]);
  g.font = "400 15px Kalam, sans-serif";
  for (const [text, x, y] of [
    ["Pass hut", 196, 126],
    ["Mine", 74, 152],
    ["Bunks", 24, 184],
    ["Farm", 192, 196],
    ["School", 176, 246],
    ["Church", 128, 296],
    ["Stag", 24, 344],
    ["Bakery", 98, 346],
    ["Depot", 188, 352],
  ] as const) {
    g.strokeRect(x, y, 15, 12);
    g.beginPath();
    g.moveTo(x - 2, y);
    g.lineTo(x + 7.5, y - 9);
    g.lineTo(x + 17, y);
    g.stroke();
    g.fillText(text, x + 20, y + 12);
  }
}
