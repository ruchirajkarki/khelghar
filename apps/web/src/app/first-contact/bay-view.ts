/**
 * The docking bay in 3D (Three.js). Models come from
 * apps/web/scripts/art/first-contact-models.py; this file lights them, poses
 * the visitor and the station arm, and plays out what happens to the things on
 * the counter. It knows no rules: the game tells it what to show.
 *
 * The bay keeps its own dark palette in every site theme. It is a window onto
 * a dark room, and the visitor's writing is made of light.
 */

import {
  type Colour,
  type Command,
  type Noun,
  seededRandom,
  type Verb,
} from "@khelghar/first-contact";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { type GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { Voice } from "./sounds";

export type Mood = "calm" | "pleased" | "recoil" | "puzzled" | "gone";
export type ThingId = `${Colour} ${Noun}`;

/** Something being done to one of the things. */
export interface Action extends Command {
  /** The visitor uses its hands. You use the station arm. */
  by: "visitor" | "you";
  /** It starts, stops, and covers the thing instead. */
  refused: boolean;
  /** Play it again and again, so it can be studied. */
  repeat: boolean;
}

export interface BayState {
  action: Action | null;
  /** The arm is coming down on this by itself. */
  threat: Command | null;
  mood: Mood;
  /** Things that can be tapped. */
  selected: ThingId | null;
}

/** Left to right along the counter. */
export const THINGS: { id: ThingId; colour: Colour; noun: Noun; x: number }[] = [
  { id: "red crate", colour: "red", noun: "crate", x: -2.4 },
  { id: "blue jar", colour: "blue", noun: "jar", x: -0.8 },
  { id: "red jar", colour: "red", noun: "jar", x: 0.8 },
  { id: "blue crate", colour: "blue", noun: "crate", x: 2.4 },
];
export const thingId = (c: { colour: Colour; noun: Noun }): ThingId => `${c.colour} ${c.noun}`;

/** Seconds before the arm touches down, if nobody stops it. */
export const ARM_SECONDS = 25;

const MODELS = "/models/first-contact/";
const PAINT: Record<Colour, { paint: string; mark: string }> = {
  red: { paint: "#a63a24", mark: "#f0c9b0" },
  blue: { paint: "#2f6487", mark: "#cfe2ea" },
};
const TOP: Record<Noun, number> = { crate: 0.86, jar: 1.1 };
const LIMB = 1.45;
const LAMP = "#ffb65c";

/** Each visitor's own colours: [main, second, light]. */
const SKINS: Record<Voice, [string, string, string][]> = {
  elder: [
    ["#d9c7a3", "#7a3b26", "#ffbe5c"],
    ["#b9b79a", "#3f4a35", "#ffd98a"],
    ["#c9a08a", "#4d2b2b", "#ffb27a"],
    ["#a9b2ad", "#5b4a2c", "#ffe2a6"],
  ],
  crystal: [
    ["#c2701c", "#7a4a1c", "#ffc766"],
    ["#2f8f6b", "#27493f", "#d3f2a8"],
    ["#b8433f", "#5a2c30", "#ffc09a"],
    ["#5d8f9c", "#33525a", "#ffe9b8"],
  ],
};

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const ease = (n: number) => {
  const t = clamp01(n);
  return t * t * (3 - 2 * t);
};
/** Move towards a target at a rate that doesn't depend on the frame rate. */
const damp = (from: number, to: number, rate: number, dt: number) =>
  from + (to - from) * (1 - Math.exp(-rate * dt));

interface Thing {
  id: ThingId;
  x: number;
  noun: Noun;
  root: THREE.Group;
  lid: THREE.Object3D;
  paint: THREE.MeshStandardMaterial;
  glow: number;
}

interface Limb {
  side: 1 | -1;
  upper: THREE.Object3D;
  fore: THREE.Object3D;
  hand: THREE.Object3D;
  at: THREE.Vector3;
}

interface Visitor {
  root: THREE.Group;
  body: THREE.Object3D;
  head: THREE.Object3D;
  eye: THREE.Object3D;
  light: THREE.PointLight;
  /** Materials that brighten as it speaks, and how much. */
  lit: [THREE.MeshStandardMaterial, number, number][];
  limbs: Limb[];
}

/** What an action looks like `t` seconds in. */
function pose(verb: Verb, refused: boolean, t: number) {
  const reach = ease(t / 0.9);
  const amount = refused
    ? 0.28 * ease((t - 0.9) / 0.5) * (1 - ease((t - 1.7) / 0.4))
    : ease((t - 0.9) / 1);
  const cover = refused ? ease((t - 1.7) / 0.6) : 0;
  return {
    reach,
    cover,
    give: verb === "give" ? amount : 0,
    open: verb === "open" ? amount : 0,
    light: verb === "light" ? amount : 0,
  };
}

export class BayView {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(34, 1, 0.1, 80);
  private clock = new THREE.Timer();
  private things: Thing[] = [];
  private visitor: Visitor | null = null;
  private trolley = new THREE.Group();
  private slides: THREE.Object3D[] = [];
  private palm = new THREE.Group();
  private fingers: THREE.Object3D[] = [];
  private armLamp = new THREE.SpotLight(LAMP, 0, 7, 0.32, 0.6, 1.2);
  private beam: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private thingLight = new THREE.PointLight(LAMP, 0, 4, 1.6);
  private motes: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private planet: THREE.Mesh;
  private marker: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

  private state: BayState = { action: null, threat: null, mood: "calm", selected: null };
  private since = 0;
  private time = 0;
  private threat = 0;
  private landed = false;
  private speaking = 0;
  private speakingTo = 0;
  private arm = { x: 3.5, y: 2.95, open: 0.5 };
  private drift = { x: 0, y: 0 };
  private pointer = { x: 0, y: 0 };
  private presence = 0;
  private look = V(0, 1.5, 3);
  private resize: ResizeObserver;
  private frame = 0;
  private dead = false;
  private calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /** The arm waits while the player is busy with the notebook. */
  hold = false;
  onPick: (id: ThingId) => void = () => {};
  /** Called every frame with where to put each thing's label, in CSS pixels. */
  onLayout: (spots: Record<ThingId, { x: number; y: number; top: number }>) => void = () => {};
  /** How far down the arm is, 0 to 1. */
  onThreat: (progress: number) => void = () => {};
  /** Nobody stopped the arm. */
  onLand: () => void = () => {};

  constructor(private host: HTMLElement) {
    const phone = matchMedia("(pointer: coarse)").matches;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "default" });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, phone ? 1.75 : 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const { domElement } = this.renderer;
    domElement.setAttribute("aria-hidden", "true");
    domElement.style.cssText = "display:block;width:100%;height:100%";
    host.prepend(domElement);

    this.scene.background = new THREE.Color("#070605");
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(room, 0.04).texture;
    this.scene.environmentIntensity = 0.16;
    room.dispose();
    pmrem.dispose();

    const key = new THREE.SpotLight("#ffd9a8", 120, 16, 0.62, 0.7, 1.7);
    key.position.set(-2.6, 6, 5);
    key.target.position.set(0.2, 0.6, -0.4);
    key.castShadow = true;
    key.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.03;
    key.shadow.radius = 5;
    // Cool light from the planet picks the visitor out against the window.
    const rim = new THREE.DirectionalLight("#9fc0cf", 1.5);
    rim.position.set(3, 0.7, -7);
    const fill = new THREE.HemisphereLight("#8f8574", "#1c140d", 0.3);
    this.scene.add(key, key.target, rim, fill);
    for (const s of [-1, 1]) {
      const lamp = new THREE.PointLight(LAMP, 9, 5, 2);
      lamp.position.set(s * 1.9, 4, -1.7);
      this.scene.add(lamp);
    }

    this.planet = this.makeSky();
    const cone = new THREE.CylinderGeometry(0.12, 0.62, 1, 40, 1, true).translate(0, -0.5, 0);
    this.beam = new THREE.Mesh(
      cone,
      new THREE.MeshBasicMaterial({
        color: LAMP,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.motes = this.makeMotes();
    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(0.72, 0.78, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: "#ffe0a0", transparent: true, opacity: 0 }),
    );
    this.marker.position.y = 0.05;
    this.scene.add(this.beam, this.motes, this.marker, this.thingLight);
    this.scene.add(this.armLamp, this.armLamp.target);

    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(host);
    this.fit();
    domElement.addEventListener("pointermove", this.onMove);
    domElement.addEventListener("click", this.onClick);
  }

  /** Fetch the models and start drawing. */
  async load(seed: string, voice: Voice) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const get = (name: string) => loader.loadAsync(`${MODELS}${name}.glb`);
    const [bay, things, arm, visitor] = await Promise.all([
      get("bay"),
      get("things"),
      get("arm"),
      get(voice),
    ]);
    if (this.dead) return;
    this.dress(bay.scene, {
      wall: { color: "#4a4037", roughness: 0.95, side: THREE.DoubleSide },
      panel: { color: "#54483b", roughness: 0.72, metalness: 0.25 },
      metal: { color: "#8d8069", roughness: 0.42, metalness: 0.75 },
      trim: { color: "#3a322a", roughness: 0.55, metalness: 0.5 },
      counter: { color: "#5e4029", roughness: 0.62, metalness: 0.05 },
      lamp: { color: "#000", emissive: LAMP, emissiveIntensity: 1.5 },
    });
    this.scene.add(bay.scene);
    this.addThings(things);
    this.addArm(arm);
    this.addVisitor(visitor, seed, voice);
    this.renderer.setAnimationLoop(this.draw);
  }

  show(state: BayState) {
    const { action, threat } = this.state;
    if (JSON.stringify(action) !== JSON.stringify(state.action)) this.since = this.time;
    if (JSON.stringify(threat) !== JSON.stringify(state.threat)) {
      this.threat = 0;
      this.landed = false;
    }
    this.state = state;
  }

  /** Its light flares with each word. */
  speak(on: boolean) {
    this.speakingTo = on ? 1 : 0;
  }

  dispose() {
    this.dead = true;
    this.renderer.setAnimationLoop(null);
    this.resize.disconnect();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Points)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat()) {
        (m as THREE.MeshBasicMaterial).map?.dispose();
        m.dispose();
      }
    });
    this.scene.environment?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  // ---------- building ----------

  /** Swap each named material for a real one; the baked shade multiplies it. */
  private dress(
    root: THREE.Object3D,
    looks: Record<string, THREE.MeshPhysicalMaterialParameters>,
    shadows = true,
  ): Record<string, THREE.MeshPhysicalMaterial> {
    const made: Record<string, THREE.MeshPhysicalMaterial> = {};
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const { name } = o.material as THREE.Material;
      made[name] ??= new THREE.MeshPhysicalMaterial({
        roughness: 0.8,
        vertexColors: true,
        ...looks[name],
      });
      o.material = made[name];
      o.castShadow = shadows;
      o.receiveShadow = true;
    });
    return made;
  }

  private makeSky() {
    const rand = seededRandom("stars");
    const spots = new Float32Array(500 * 3);
    for (let i = 0; i < 500; i++)
      spots.set([(rand() - 0.5) * 34, rand() * 22 - 8, -22 - rand() * 6], i * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(spots, 3));
    this.scene.add(
      new THREE.Points(
        geo,
        new THREE.PointsMaterial({ color: "#d9cdb6", size: 1.6, sizeAttenuation: false }),
      ),
    );
    // A banded planet, painted once onto a small canvas.
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 256;
    const g = c.getContext("2d");
    if (g)
      for (let y = 0; y < 256; y++) {
        const n = Math.sin(y * 0.11) + 0.6 * Math.sin(y * 0.29 + 1) + 0.3 * Math.sin(y * 0.83);
        g.fillStyle = `hsl(${26 + n * 6} ${34 + n * 6}% ${38 + n * 9}%)`;
        g.fillRect(0, y, 64, 1);
      }
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const planet = new THREE.Mesh(
      new THREE.SphereGeometry(4.6, 64, 48),
      new THREE.MeshStandardMaterial({ map, roughness: 1, envMapIntensity: 0 }),
    );
    planet.position.set(-3.6, -1.2, -17);
    planet.rotation.z = 0.35;
    // Falls off before it reaches the bay.
    const sun = new THREE.PointLight("#ffe7c4", 5, 15, 0);
    sun.position.set(-11, 6, -10);
    this.scene.add(planet, sun);
    return planet;
  }

  private makeMotes() {
    const rand = seededRandom("motes");
    const at = new Float32Array(26 * 3);
    for (let i = 0; i < 26; i++) at.set([rand() - 0.5, rand(), rand() - 0.5], i * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(at, 3));
    geo.setAttribute("home", new THREE.BufferAttribute(at.slice(), 3));
    const motes = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        color: "#ffd89a",
        size: 0.045,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    motes.frustumCulled = false;
    return motes;
  }

  private addThings(gltf: GLTF) {
    const part = (name: string) => {
      const o = gltf.scene.getObjectByName(name);
      if (!o) throw new Error(`things.glb has no ${name}`);
      return o;
    };
    for (const { id, colour, noun, x } of THINGS) {
      const root = new THREE.Group();
      const base = part(noun);
      const at = base.position;
      const body = base.clone();
      const lid = part(`${noun}_lid`).clone();
      const mark = part(`${noun}_${colour === "red" ? "slash" : "ring"}`).clone();
      body.position.set(0, 0, 0);
      lid.position.x -= at.x;
      mark.position.x = 0;
      root.add(body, lid, mark);
      const made = this.dress(root, {
        paint: { color: PAINT[colour].paint, roughness: noun === "jar" ? 0.42 : 0.55 },
        trim: { color: "#4b4239", roughness: 0.45, metalness: 0.55 },
        metal: { color: "#a89a80", roughness: 0.35, metalness: 0.8 },
        mark: { color: PAINT[colour].mark, roughness: 0.6 },
      });
      // Jars are glazed.
      if (noun === "jar") made.paint.clearcoat = 0.5;
      // It glows in its own colour, so a lit red thing is still plainly red.
      made.paint.emissive.set(PAINT[colour].paint);
      made.paint.emissiveIntensity = 0;
      root.position.set(x, 0.02, 0);
      root.userData.id = id;
      this.scene.add(root);
      this.things.push({ id, x, noun, root, lid, paint: made.paint, glow: 0 });
    }
  }

  private addArm(gltf: GLTF) {
    this.dress(gltf.scene, {
      warning: { color: "#c48a2c", roughness: 0.5, metalness: 0.2 },
      metal: { color: "#a39882", roughness: 0.32, metalness: 0.85 },
      trim: { color: "#3b352e", roughness: 0.45, metalness: 0.6 },
      lamp: { color: "#000", emissive: LAMP, emissiveIntensity: 1.2 },
    });
    const part = (name: string) => {
      const o = gltf.scene.getObjectByName(name);
      if (!o) throw new Error(`arm.glb has no ${name}`);
      o.position.set(0, 0, 0);
      return o;
    };
    this.trolley.add(part("trolley"));
    this.trolley.position.y = 4.3;
    this.slides = [part("slide1"), part("slide2"), part("slide3")];
    this.palm.add(part("palm"));
    const finger = part("finger");
    for (let i = 0; i < 3; i++) {
      const socket = new THREE.Group();
      socket.rotation.y = (i / 3) * Math.PI * 2 + Math.PI / 2;
      const f = finger.clone();
      f.position.set(0.24, -0.08, 0);
      socket.add(f);
      this.palm.add(socket);
      this.fingers.push(f);
    }
    this.scene.add(this.trolley, ...this.slides, this.palm);
  }

  private addVisitor(gltf: GLTF, seed: string, voice: Voice) {
    const rand = seededRandom(`${seed}:skin`);
    const [main, second, light] = SKINS[voice][Math.floor(rand() * SKINS[voice].length)];
    const made = this.dress(gltf.scene, {
      cloth: { color: main, roughness: 0.86, side: THREE.DoubleSide, emissive: light },
      leaf: { color: second, roughness: 0.8, side: THREE.DoubleSide },
      trim: { color: second, roughness: 0.5, metalness: 0.15 },
      skin: { color: new THREE.Color(second).lerp(new THREE.Color(main), 0.35), roughness: 0.55 },
      dark: { color: "#0b0806", roughness: 1, envMapIntensity: 0 },
      glass: {
        color: main,
        roughness: 0.1,
        flatShading: true,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        emissive: light,
        envMapIntensity: 1.6,
        specularIntensity: 1,
      },
      eye: { color: "#000", emissive: light, emissiveIntensity: 2 },
    });
    // Glass catches the light along its edges.
    if (made.glass)
      made.glass.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          float edge = 1.0 - abs(dot(normalize(vViewPosition), normal));
          totalEmissiveRadiance += diffuseColor.rgb * (0.25 + 2.4 * pow(edge, 2.0));`,
        );
      };
    const part = (name: string) => {
      const o = gltf.scene.getObjectByName(name);
      if (!o) throw new Error(`${voice}.glb has no ${name}`);
      return o;
    };
    const root = new THREE.Group();
    const [body, head, eye] = [part("body"), part("head"), part("eye")];
    // The eye turns with the head.
    eye.position.sub(head.position);
    head.add(eye);
    root.add(body, head);
    if (voice === "crystal") body.add(part("core"));
    const glow = new THREE.PointLight(light, 2, 5, 1.7);
    glow.position.set(0, 2.3, 0.7);
    root.add(glow);
    const limbs = ([-1, 1] as const).map((side): Limb => {
      const [upper, fore, hand] = ["upper", "fore", "hand"].map((n) => {
        const o = part(n).clone();
        o.position.set(0, 0, 0);
        this.scene.add(o);
        return o;
      });
      hand.scale.x = side;
      return { side, upper, fore, hand, at: V(side * 0.8, 0.1, -1.05) };
    });
    // A little taller or shorter, broader or thinner.
    root.scale.set(1.08 + rand() * 0.14, 1.1 + rand() * 0.1, 1.08 + rand() * 0.12);
    this.scene.add(root);
    const lit: Visitor["lit"] = [[made.eye, 1.3, 4]];
    if (made.cloth) lit.push([made.cloth, 0.02, 0.22]);
    if (made.glass) lit.push([made.glass, 0.05, 0.4]);
    this.visitor = { root, body, head, eye, light: glow, lit, limbs };
  }

  // ---------- drawing ----------

  private fit() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Fit all four things across, and the visitor from counter to hood.
    const half = Math.tan(((this.camera.fov / 2) * Math.PI) / 180);
    this.frame = Math.max(3.15 / (half * this.camera.aspect), 2.15 / half) + 0.5;
    this.camera.updateProjectionMatrix();
  }

  private onMove = (e: PointerEvent) => {
    const box = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - box.left) / box.width) * 2 - 1;
    this.pointer.y = 1 - ((e.clientY - box.top) / box.height) * 2;
  };

  private onClick = (e: MouseEvent) => {
    this.onMove(e as PointerEvent);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(this.pointer.x, this.pointer.y), this.camera);
    const [hit] = ray.intersectObjects(
      this.things.map((t) => t.root),
      true,
    );
    for (let o: THREE.Object3D | null = hit?.object ?? null; o; o = o.parent)
      if (o.userData.id) return this.onPick(o.userData.id);
  };

  private draw = () => {
    this.clock.update();
    this.step(Math.min(0.05, this.clock.getDelta()));
    this.renderer.render(this.scene, this.camera);
    this.layout();
  };

  private step(dt: number) {
    this.time += dt;
    const { action, threat } = this.state;
    let t = this.time - this.since;
    if (action?.repeat && !this.calm) t %= 6;

    if (threat && !this.landed && !this.hold && !this.calm) {
      this.threat += dt / ARM_SECONDS;
      this.onThreat(this.threat);
      if (this.threat >= 1) {
        this.landed = true;
        this.onLand();
      }
    }
    const act = action ? { ...action, ...pose(action.verb, action.refused, t) } : null;
    const target = this.things.find((x) => act && x.id === thingId(act)) ?? null;
    this.moveThings(act, target, dt);
    this.moveArm(act?.by === "you" ? act : null, target, dt);
    this.moveVisitor(act, target, dt);
    this.moveCamera(target, dt);
    this.planet.rotation.y += dt * 0.01;
  }

  private moveThings(
    act: (Action & ReturnType<typeof pose>) | null,
    target: Thing | null,
    dt: number,
  ) {
    for (const thing of this.things) {
      const on = act && thing === target ? act : null;
      // Lift it over the counter: towards you, or towards the visitor.
      const g = on?.give ?? 0;
      const z = g * (on?.by === "visitor" ? 0.75 : -0.7);
      const y = 0.02 + Math.sin(Math.PI * g) * 0.45 + (on?.refused ? g * 0.3 : 0);
      thing.root.position.z = damp(thing.root.position.z, z, 14, dt);
      thing.root.position.y = damp(thing.root.position.y, y, 14, dt);
      const open = on?.open ?? 0;
      if (thing.noun === "crate")
        thing.lid.rotation.x = damp(thing.lid.rotation.x, -1.9 * open, 12, dt);
      else {
        // The arm lifts the stopper straight out; a hand tips it back.
        const tip = on?.by === "you" ? 0 : -1.1;
        const up = on?.by === "you" ? 0.6 : 0.3;
        thing.lid.rotation.x = damp(thing.lid.rotation.x, tip * open, 12, dt);
        thing.lid.position.y = damp(thing.lid.position.y, 0.87 + up * open, 12, dt);
      }
      thing.glow = damp(thing.glow, on?.light ?? 0, 9, dt);
      thing.paint.emissiveIntensity = thing.glow * 1.5;
    }
    const lit = this.things.reduce((a, b) => (b.glow > a.glow ? b : a), this.things[0]);
    this.thingLight.position.set(lit.x, 1.5, 0.7);
    this.thingLight.intensity = lit.glow * 5;

    const opened = act && target && !act.refused ? act.open : 0;
    this.motes.material.opacity = damp(this.motes.material.opacity, opened * 0.9, 4, dt);
    if (target && opened > 0) {
      this.motes.position.set(target.x, target.noun === "crate" ? 0.35 : 0.6, 0);
      const at = this.motes.geometry.getAttribute("position") as THREE.BufferAttribute;
      const home = this.motes.geometry.getAttribute("home");
      const wide = target.noun === "crate" ? 0.7 : 0.3;
      for (let i = 0; i < at.count; i++) {
        const up = (home.getY(i) + this.time * 0.16) % 1;
        const sway = Math.sin(this.time * 1.3 + i) * 0.08;
        at.setXYZ(i, home.getX(i) * wide + sway, up * 1.25, home.getZ(i) * wide);
      }
      at.needsUpdate = true;
    }

    const chosen = this.things.find((x) => x.id === this.state.selected);
    this.marker.material.opacity = damp(this.marker.material.opacity, chosen ? 0.9 : 0, 14, dt);
    if (chosen) this.marker.position.x = chosen.x;
  }

  private moveArm(
    act: (Action & ReturnType<typeof pose>) | null,
    target: Thing | null,
    dt: number,
  ) {
    const { threat } = this.state;
    const menaced = threat ? this.things.find((x) => x.id === thingId(threat)) : null;
    // Parked out of the way, over to the right.
    const want = { x: 3.5, y: 2.95, open: 0.12, z: 0 };
    let lamp = 0;
    if (menaced && threat) {
      const near = TOP[menaced.noun] + 0.85;
      want.x = menaced.x;
      want.y = 3 + (near - 3) * ease(this.threat * 0.92 + 0.08);
      want.open = 0.5 + 0.06 * Math.sin(this.time * 5);
      lamp = threat.verb === "light" ? 0.25 : 0;
    } else if (act && target) {
      const top = TOP[target.noun];
      const grip = top + (act.verb === "light" ? 1.1 : 0.5);
      want.x = target.x;
      want.y = 3 + (grip - 3) * act.reach;
      want.open = act.verb === "light" ? 0.15 : 0.55 - 0.5 * ease(act.reach * 3 - 2);
      if (act.verb === "give") want.y += target.root.position.y;
      if (act.verb === "open") want.y += act.open * 0.6;
      want.z = target.root.position.z;
      lamp = act.light;
    }
    const { arm } = this;
    arm.x = damp(arm.x, want.x, 7, dt);
    arm.y = damp(arm.y, want.y, threat ? 6 : 10, dt);
    arm.open = damp(arm.open, want.open, 10, dt);
    this.trolley.position.x = arm.x;
    this.trolley.position.z = this.palm.position.z;
    const top = 3.95;
    const step = Math.max(0, (top - arm.y - 1.1) / 2);
    this.slides.forEach((s, i) => {
      s.position.set(arm.x, top - i * step, this.palm.position.z);
    });
    this.palm.position.set(arm.x, arm.y - 0.08, damp(this.palm.position.z, want.z, 14, dt));
    for (const f of this.fingers) f.rotation.z = arm.open;
    this.armLamp.position.copy(this.palm.position);
    this.armLamp.target.position.set(arm.x, 0, 0);
    this.armLamp.intensity = lamp * 30;
    this.beam.position.set(arm.x, arm.y - 0.28, this.palm.position.z);
    this.beam.scale.y = Math.max(0.2, arm.y - 0.3);
    this.beam.material.opacity = lamp * 0.16;
  }

  private moveVisitor(
    act: (Action & ReturnType<typeof pose>) | null,
    target: Thing | null,
    dt: number,
  ) {
    const v = this.visitor;
    if (!v) return;
    const { mood } = this.state;
    const { time } = this;
    this.presence = damp(this.presence, mood === "gone" ? 0 : 1, mood === "gone" ? 1.4 : 2.2, dt);
    this.speaking = damp(this.speaking, this.speakingTo, 16, dt);
    const away = 1 - this.presence;
    const mine = act?.by === "visitor" ? act : null;

    // Lean towards what it's doing; back away when upset.
    const lean = mine && target ? target.x * 0.2 * mine.reach : 0;
    const back = mood === "recoil" ? 0.55 : 0;
    const root = v.root.position;
    root.x = damp(root.x, lean, 5, dt);
    root.z = damp(root.z, -2.15 - back - away * 0.9, 5, dt);
    root.y = damp(root.y, mood === "recoil" ? -0.22 : 0, 6, dt) - 0;
    v.root.visible = this.presence > 0.02;
    const sink = -3.6 * ease(away);
    v.body.position.y = sink;
    v.body.rotation.z = Math.sin(time * 0.7) * 0.012;
    v.body.scale.set(
      1 + Math.sin(time * 1.4) * 0.008,
      1 + Math.sin(time * 1.4 + 1) * 0.006,
      1 + Math.sin(time * 1.4) * 0.008,
    );

    // It looks at the thing in hand, then up at you.
    const gaze = V(0, 1.9, 6);
    const threat = this.state.threat;
    const watched = target ?? this.things.find((x) => threat && x.id === thingId(threat)) ?? null;
    if (watched && !(mine && mine.cover > 0.5)) gaze.set(watched.x, 0.7, 0.4);
    if (this.speaking > 0.4) gaze.set(0, 1.9, 6);
    this.look.lerp(gaze, 1 - Math.exp(-4 * dt));
    const headAt = V(root.x, 2.2, root.z);
    const to = this.look.clone().sub(headAt);
    v.head.rotation.y = Math.atan2(to.x, to.z) * 0.8;
    v.head.rotation.x = -Math.atan2(to.y, Math.hypot(to.x, to.z)) * 0.55;
    const nod = mood === "pleased" ? Math.sin(time * 5) * 0.06 : 0;
    const shake = mine ? mine.cover * Math.sin(time * 6) * 0.16 : 0;
    v.head.rotation.x += nod;
    v.head.rotation.y += shake;
    v.head.rotation.z = damp(v.head.rotation.z, mood === "puzzled" ? 0.3 : 0, 5, dt);
    const base = (v.head.userData.y ??= v.head.position.y) as number;
    v.head.position.y = base + sink + Math.sin(time * 1.4 + 0.5) * 0.015;

    const eye = mood === "recoil" ? 0.35 : mood === "pleased" ? 1.15 : 1;
    // Blink now and then.
    const blink = time % 5.3 < 0.13 ? 0.1 : 1;
    const wide = 1 + this.speaking * 0.45;
    v.eye.scale.set(wide, damp(v.eye.scale.y, eye * blink * (1 + this.speaking * 0.2), 22, dt), 1);
    const flicker = this.speaking * (0.85 + 0.15 * Math.sin(time * 31));
    for (const [m, rest, more] of v.lit)
      m.emissiveIntensity = (rest + more * flicker) * (mood === "recoil" ? 0.6 : 1);
    v.light.intensity = (1.6 + 9 * flicker) * this.presence;

    for (const limb of v.limbs) this.moveLimb(limb, mine, act, target, sink, dt);
  }

  private moveLimb(
    limb: Limb,
    mine: (Action & ReturnType<typeof pose>) | null,
    act: (Action & ReturnType<typeof pose>) | null,
    target: Thing | null,
    sink: number,
    dt: number,
  ) {
    const v = this.visitor;
    if (!v) return;
    const { side } = limb;
    const { mood } = this.state;
    const idle = Math.sin(this.time * 1.1 + side) * 0.02;
    const want = V(root(v).x + side * 0.72, 0.1 + idle, -1.0);
    let palmDown = 1;
    if (mood === "recoil") want.set(root(v).x + side * 0.38, 1.35, root(v).z + 0.95);
    else if (mood === "pleased" && !target) want.set(side * 0.95, 1.5 + idle * 4, -1.0);
    else if (mine && target && side === (target.x < 0 ? -1 : 1)) {
      const top = TOP[target.noun];
      const over = V(target.x - side * 0.05, top + 0.34 + target.root.position.y, -0.3);
      over.z += target.root.position.z;
      if (mine.verb === "open") over.add(V(0, 0.3 * mine.open, -0.35 * mine.open));
      if (mine.verb === "light") over.y += 0.35;
      // Refusing: the hand comes down flat over the thing.
      over.lerp(V(target.x, top + 0.12, -0.18), mine.cover);
      want.lerp(over, mine.reach);
    } else if (act?.by === "you" && act.verb === "give" && target && !act.refused) {
      // Both hands come up to take what you give it.
      want.lerp(V(target.x + side * 0.55, 0.45, -1.05), act.give);
      palmDown = 0.4;
    }
    want.y += sink;
    limb.at.lerp(want, 1 - Math.exp(-(mood === "recoil" ? 9 : 6) * dt));

    // Two bones from shoulder to wrist, elbow out and up.
    const shoulder = V(
      root(v).x + side * 0.4 * v.root.scale.x,
      1.42 * v.root.scale.y + root(v).y + sink,
      root(v).z + 0.12,
    );
    const line = limb.at.clone().sub(shoulder);
    const far = Math.min(line.length(), LIMB * 2 - 0.02);
    line.normalize();
    const wrist = shoulder.clone().addScaledVector(line, far);
    const pole = V(side * 0.9, 0.35, -0.25);
    pole.addScaledVector(line, -pole.dot(line)).normalize();
    const elbow = shoulder
      .clone()
      .addScaledVector(line, far / 2)
      .addScaledVector(pole, Math.sqrt(Math.max(0, LIMB * LIMB - (far * far) / 4)));
    aim(limb.upper, shoulder, elbow);
    aim(limb.fore, elbow, wrist);
    // The hand flattens out from the forearm.
    const out = wrist.clone().sub(elbow);
    out.y *= 1 - 0.8 * palmDown;
    aim(limb.hand, wrist, wrist.clone().add(out));
    for (const o of [limb.upper, limb.fore, limb.hand]) o.visible = v.root.visible;
  }

  private moveCamera(target: Thing | null, dt: number) {
    const reach = this.calm ? 0 : 1;
    this.drift.x = damp(this.drift.x, this.pointer.x * 0.35 * reach, 3, dt);
    this.drift.y = damp(this.drift.y, this.pointer.y * 0.18 * reach, 3, dt);
    const side = target ? target.x * 0.06 * reach : 0;
    this.camera.position.set(this.drift.x + side, 2.55 + this.drift.y, this.frame);
    this.camera.lookAt(side, 1.5, 0);
  }

  private layout() {
    const { clientWidth: w, clientHeight: h } = this.host;
    const spots = {} as Record<ThingId, { x: number; y: number; top: number }>;
    const p = new THREE.Vector3();
    for (const t of THINGS) {
      p.set(t.x, 0, 0.78).project(this.camera);
      const x = (p.x * 0.5 + 0.5) * w;
      const y = (0.5 - p.y * 0.5) * h;
      p.set(t.x, TOP[t.noun] + 0.15, 0).project(this.camera);
      spots[t.id] = { x, y, top: (0.5 - p.y * 0.5) * h };
    }
    this.onLayout(spots);
  }
}

const root = (v: Visitor) => v.root.position;

const UP = V(0, 1, 0);
const turn = new THREE.Matrix4();
/** Put a limb at `from`, pointing its -z axis at `to`. */
function aim(o: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) {
  o.position.copy(from);
  o.quaternion.setFromRotationMatrix(turn.lookAt(from, to, UP));
}
