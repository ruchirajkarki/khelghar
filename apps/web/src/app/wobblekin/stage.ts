/**
 * The living scene: camp, races, nest, clay wheel and meadow, all on one
 * canvas. React owns the voyage (who is in camp, which island); this owns
 * everything that moves, and tells React what the player's hands did.
 */
import {
  type Body,
  buildCourse,
  COLS,
  type Course,
  centre,
  type Genome,
  type Mood,
  makeBody,
  makeRng,
  type Result,
  resultOf,
  startTrial,
  stepBody,
  stepTrial,
  type Trial,
  top,
  traitsOf,
  WATER_LEVEL,
  zoneAt,
} from "@khelghar/wobblekin";
import {
  Color,
  DirectionalLight,
  DynamicDrawUsage,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  Plane,
  Raycaster,
  RingGeometry,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { Creature, type Face, restingFace } from "./creature";
import { coatOf } from "./palette";
import type { Props } from "./props";
import type { Footing, Sounds } from "./sounds";
import { GATE, NEST, SPOTS, WHEEL, World } from "./world";

const FLAT = buildCourse([]);
const STEP = 1 / 60;
const LIFT = 1.35;

export interface Member {
  id: number;
  genome: Genome;
  name: string;
  /** Someone else's creature, here for the race only. */
  guest?: boolean;
}

export interface StageEvents {
  onPick(id: number | null): void;
  onNest(mum: number, dad: number): void;
  /** One creature is waiting in the nest (or none). */
  onSitting(id: number | null): void;
  onClay(id: number): void;
  onRetire(id: number): void;
  onHatched(left: number): void;
  onRaceEnd(entries: { id: number; result: Result }[]): void;
  /** The runner out in front has come to something new. */
  onRelayLeg(leg: number): void;
  onRelayEnd(total: number | null): void;
}

type Mode = "camp" | "race" | "clay" | "meadow";

interface Actor extends Member {
  body: Body;
  skin: Creature;
  face: Face;
  mood: Mood;
  z: number;
  zTo: number;
  /** Raises it, for standing on the wheel. */
  base: number;
  /** 1 faces right. In the meadow they turn round. */
  dir: 1 | -1;
  ox: number;
  size: number;
  state: "idle" | "held" | "nest" | "leaving" | "arriving" | "racing";
  from: { x: number; z: number };
  /** Where it is being carried to. */
  toX: number;
  t: number;
  blinkAt: number;
  mouth: number;
  callAt: number;
  press: Float64Array;
  trial: Trial | null;
}

interface Egg {
  mesh: Mesh;
  member: Member;
  x: number;
  z: number;
  shake: number;
  hatched: boolean;
}

export type HandleId = "length" | "chest" | "rump" | "legFront" | "legRear" | "foot" | "tail";

export class Stage {
  readonly renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(36, 1, 0.3, 260);
  private world: World | null = null;
  private sun = new DirectionalLight(0xffffff, 2.6);
  private sky = new HemisphereLight(0xffffff, 0x8a7a5a, 1.5);
  private actors: Actor[] = [];
  private eggs: Egg[] = [];
  private mode: Mode = "camp";
  private raf = 0;
  private last = 0;
  private bank = 0;
  private time = 0;
  private rng = makeRng(1);
  private eye = new Vector3(-7.5, 9, 14);
  private aim = new Vector3(-7.5, 0, 0);
  private eyeTo = new Vector3();
  private aimTo = new Vector3();
  private held: {
    actor: Actor;
    x: number;
    z: number;
    pointer: number;
    moved: boolean;
    sx: number;
    sy: number;
  } | null = null;
  private ray = new Raycaster();
  private puffs: {
    mesh: InstancedMesh;
    list: {
      x: number;
      y: number;
      z: number;
      vx: number;
      vy: number;
      vz: number;
      age: number;
      life: number;
      size: number;
    }[];
  };
  private dust = new MeshStandardMaterial({ roughness: 1 });
  private halo: Mesh<RingGeometry, MeshBasicMaterial>;
  private eggSkin = new MeshStandardMaterial({ vertexColors: true, roughness: 0.45 });
  private trash: { dispose(): void }[] = [];
  private shells: { mesh: Mesh; vx: number; vy: number; vz: number; age: number }[] = [];
  private race: {
    course: Course;
    endAt: number | null;
    follow: number | null;
    startAt: number;
  } | null = null;
  private relay: {
    legs: { member: Member; course: Course; look: string; id: string }[];
    leg: number;
    total: number;
    lantern: Mesh | null;
  } | null = null;
  private clayId: number | null = null;
  private island: { id: string; look: string; course: Course } | null = null;
  private slow = { frames: 0, sum: 0, level: 0 };
  private size = { w: 1, h: 1 };
  private lookPan = 0;
  private shown = true;
  speed = 1;
  selected: number | null = null;
  /** Called after each drawn frame, to move name tags. */
  onFrame: (() => void) | null = null;

  constructor(
    private host: HTMLElement,
    private props: Props,
    private sounds: Sounds,
    private events: StageEvents,
    private calm: boolean,
  ) {
    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    const { renderer } = this;
    renderer.toneMapping = NeutralToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const el = renderer.domElement;
    el.style.display = "block";
    el.style.touchAction = "none";
    el.setAttribute("aria-hidden", "true");
    host.prepend(el);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target, this.sky);

    const ball = this.keep(new SphereGeometry(1, 7, 5));
    const mesh = new InstancedMesh(ball, this.keep(this.dust), 90);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    this.scene.add(mesh);
    this.puffs = { mesh, list: [] };

    this.halo = new Mesh(
      this.keep(new RingGeometry(0.9, 1.02, 40)),
      this.keep(
        new MeshBasicMaterial({
          color: 0xfff3cf,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        }),
      ),
    );
    this.halo.rotation.x = -Math.PI / 2;
    this.halo.visible = false;
    this.scene.add(this.halo);

    el.addEventListener("pointerdown", this.down);
    window.addEventListener("pointermove", this.move);
    window.addEventListener("pointerup", this.up);
    window.addEventListener("pointercancel", this.up);
    document.addEventListener("visibilitychange", this.hidden);
    window.addEventListener("resize", this.resize);
    this.resize();
    this.raf = requestAnimationFrame(this.frame);
  }

  private keep<T extends { dispose(): void }>(x: T): T {
    this.trash.push(x);
    return x;
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    const el = this.renderer.domElement;
    el.removeEventListener("pointerdown", this.down);
    window.removeEventListener("pointermove", this.move);
    window.removeEventListener("pointerup", this.up);
    window.removeEventListener("pointercancel", this.up);
    window.removeEventListener("resize", this.resize);
    document.removeEventListener("visibilitychange", this.hidden);
    for (const a of this.actors) a.skin.dispose();
    this.world?.dispose();
    this.puffs.mesh.dispose();
    for (const t of this.trash) t.dispose();
    this.eggSkin.dispose();
    this.sun.shadow.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    el.remove();
  }

  // ---------------------------------------------------------------- places

  private build(id: string, look: string, course: Course, kind: "island" | "meadow" = "island") {
    this.world?.dispose();
    this.world = new World(course, look, id, this.props, kind);
    this.world.addTo(this.scene);
    const l = this.world.look;
    this.sun.color.set(l.sun);
    this.sky.color.set(new Color(l.sky).lerp(new Color(0xffffff), 0.45));
    this.sky.groundColor.set(new Color(l.ground).lerp(new Color(l.cliff), 0.4));
    this.dust.color.set(new Color(l.path).lerp(new Color(0xffffff), 0.25));
    this.sounds.place(look);
  }

  /** Go to an island's camp. */
  setIsland(id: string, look: string, course: Course) {
    if (this.island?.id === id && this.mode !== "meadow") return;
    if (this.mode === "meadow") for (const a of [...this.actors]) this.remove(a);
    this.island = { id, look, course };
    this.build(id, look, course);
    this.mode = "camp";
  }

  /** Who is in camp. New ones listed in `eggs` lie in the nest until tapped. */
  setCamp(members: readonly Member[], eggs: readonly number[] = []) {
    this.mode = "camp";
    this.race = null;
    this.relay = null;
    this.clayId = null;
    this.selected = null;
    this.clearEggs();
    if (this.island && this.world?.course !== this.island.course)
      this.build(this.island.id, this.island.look, this.island.course);
    for (const a of [...this.actors]) {
      const stays = members.find((m) => m.id === a.id);
      if (a.state === "racing" || stays?.genome.some((g, i) => g !== a.genome[i])) this.remove(a);
      else if (!stays && a.state !== "leaving") {
        a.state = "leaving";
        a.t = 0;
        a.from = { x: centre(a.body).x, z: a.z };
      }
    }
    members.forEach((m, i) => {
      const spot = SPOTS[i % SPOTS.length];
      if (eggs.includes(m.id)) {
        this.addEgg(m, eggs.indexOf(m.id), eggs.length);
        return;
      }
      const here = this.actors.find((a) => a.id === m.id);
      if (here) {
        here.state = "idle";
        here.zTo = spot.z;
        here.toX = spot.x;
        this.arc(here, spot.x, spot.z);
      } else this.actors.push(this.make(m, spot.x, spot.z));
    });
    this.sitting();
  }

  /** The meadow, with up to eight of the retired wandering about. */
  setMeadow(members: readonly Member[], page: number) {
    for (const a of [...this.actors]) this.remove(a);
    this.clearEggs();
    if (this.mode !== "meadow") this.build(`meadow-${page % 3}`, "meadow", FLAT, "meadow");
    this.mode = "meadow";
    this.race = null;
    members.forEach((m, i) => {
      const a = this.make(m, -9.8 + (i % 3) * 2.4, 2.6 - Math.floor(i / 3) * 2.3 + (i % 2) * 0.4);
      a.dir = this.rng() < 0.5 ? 1 : -1;
      if (a.dir < 0) a.ox = 2 * centre(a.body).x;
      a.t = -this.rng() * 3;
      this.actors.push(a);
    });
  }

  private make(m: Member, x: number, z: number, egg = false): Actor {
    const body = makeBody(m.genome, x, 0.02, egg);
    body.mood = "rest";
    const skin = new Creature(body);
    this.scene.add(skin.mesh);
    return {
      ...m,
      body,
      skin,
      face: restingFace(),
      mood: "rest",
      z,
      zTo: z,
      base: 0,
      dir: 1,
      ox: 0,
      size: 1,
      state: "idle",
      from: { x, z },
      toX: x,
      t: 0,
      blinkAt: this.time + this.rng() * 4,
      mouth: 0,
      callAt: this.time + 3 + this.rng() * 12,
      press: new Float64Array(body.n),
      trial: null,
    };
  }

  private remove(a: Actor) {
    this.scene.remove(a.skin.mesh);
    a.skin.dispose();
    this.actors = this.actors.filter((b) => b !== a);
    if (this.held?.actor === a) this.held = null;
  }

  /** Carry a creature through the air to a place, as if by hand. */
  private arc(a: Actor, x: number, z: number) {
    const c = centre(a.body);
    if (Math.abs(c.x - x) < 0.7 && Math.abs(a.z - z) < 0.3) return;
    a.state = "arriving";
    a.t = 0;
    a.from = { x: c.x, z: a.z };
    a.zTo = z;
    a.body.grip = { node: top(1), x: c.x, y: a.body.y[top(1)] };
    a.toX = x;
  }

  // ---------------------------------------------------------------- eggs

  private nextHatch = Number.POSITIVE_INFINITY;

  private clearEggs() {
    this.nextHatch = Number.POSITIVE_INFINITY;
    for (const e of this.eggs) this.scene.remove(e.mesh);
    this.eggs = [];
  }

  private addEgg(member: Member, i: number, of: number) {
    const g = this.props.get("egg");
    if (!g) return;
    const coat = coatOf(traitsOf(member.genome));
    const m = this.keep(this.eggSkin.clone());
    m.color.set(new Color(coat.back).lerp(new Color(0xfff4e0), 0.42));
    const mesh = new Mesh(g, m);
    const a = (i / of) * Math.PI * 2 + 0.6;
    const x = NEST.x + Math.cos(a) * 0.34;
    const z = NEST.z + Math.sin(a) * 0.3;
    mesh.position.set(x, 0.1, z);
    mesh.scale.setScalar(1.12);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.eggs.push({ mesh, member, x, z, shake: 0, hatched: false });
  }

  get eggsLeft() {
    return this.eggs.filter((e) => !e.hatched).length;
  }

  /** Hatch every egg left, one after another. */
  hatchAll() {
    this.nextHatch = this.time;
  }

  /** Crack one egg, or the next one if none is named. */
  hatch(id?: number) {
    const egg = this.eggs.find((e) => !e.hatched && (id === undefined || e.member.id === id));
    if (!egg) return;
    egg.hatched = true;
    this.scene.remove(egg.mesh);
    this.sounds.crack();
    const g = this.props.get("shard");
    if (g)
      for (let i = 0; i < 6; i++) {
        const mesh = new Mesh(g, egg.mesh.material);
        mesh.position.set(egg.x, 0.4, egg.z);
        mesh.castShadow = true;
        this.scene.add(mesh);
        const a = (i / 6) * 6.28;
        this.shells.push({
          mesh,
          vx: Math.cos(a) * 1.3,
          vy: 2.4 + this.rng() * 1.4,
          vz: Math.sin(a) * 1.1,
          age: 0,
        });
      }
    const places = SPOTS.filter(
      (s) =>
        !this.actors.some((a) => {
          const x = a.state === "arriving" ? a.toX : centre(a.body).x;
          return a.state !== "leaving" && Math.abs(x - s.x) < 1 && Math.abs(a.zTo - s.z) < 0.8;
        }),
    );
    const spot = places[0] ?? SPOTS[2];
    const a = this.make(egg.member, egg.x, egg.z);
    a.size = 0.35;
    this.actors.push(a);
    this.arc(a, spot.x, spot.z);
    a.callAt = this.time + 0.45;
    this.events.onHatched(this.eggsLeft);
  }

  // ---------------------------------------------------------------- race

  startRace(members: readonly Member[]) {
    if (!this.island) return;
    const { course } = this.island;
    this.runRace(members, course);
  }

  private runRace(members: readonly Member[], course: Course) {
    this.mode = "race";
    this.held = null;
    this.halo.visible = false;
    for (const a of [...this.actors]) this.remove(a);
    this.clearEggs();
    const n = members.length;
    const gap = Math.min(1.02, 5.6 / Math.max(1, n - 1));
    members.forEach((m, i) => {
      const a = this.make(m, 0, (i - (n - 1) / 2) * -gap, course.egg);
      a.state = "racing";
      a.trial = startTrial(m.genome, course);
      a.body = a.trial.body;
      a.body.mood = "rest";
      a.mood = "walk";
      this.actors.push(a);
    });
    this.race = { course, endAt: null, follow: null, startAt: this.time + (this.calm ? 0.8 : 1.7) };
    this.frameCamera(true);
    this.sounds.ready();
  }

  /** Watch one runner instead of whoever is in front. */
  follow(id: number | null) {
    if (this.race) this.race.follow = id;
  }

  /** Finish the race at once: the rest is worked out without being shown. */
  skip() {
    if (!this.race) return;
    for (const a of this.actors) {
      const t = a.trial;
      if (!t) continue;
      t.body.mood = t.done ? t.body.mood : "walk";
      while (!t.done) stepTrial(t);
    }
    this.race.startAt = 0;
    this.race.endAt = this.time;
  }

  progress(): {
    id: number;
    far: number;
    done: string | null;
    time: number | null;
    order: number;
  }[] {
    const list = this.actors
      .filter((a) => a.trial)
      .map((a) => ({
        id: a.id,
        far: (a.trial as Trial).far / (a.trial as Trial).course.length,
        done: (a.trial as Trial).done,
        time: (a.trial as Trial).time,
        order: 0,
      }));
    [...list]
      .sort((a, b) => (a.time ?? 99) - (b.time ?? 99) || b.far - a.far)
      .forEach((p, i) => {
        p.order = i;
      });
    return list;
  }

  startRelay(legs: { member: Member; course: Course; look: string; id: string }[]) {
    this.relay = { legs, leg: 0, total: 0, lantern: null };
    this.nextLeg();
  }

  private nextLeg() {
    const r = this.relay;
    if (!r) return;
    const leg = r.legs[r.leg];
    this.build(leg.id, leg.look, leg.course);
    this.events.onRelayLeg(r.leg);
    this.runRace([leg.member], leg.course);
    const g = this.props.get("lantern");
    if (g) {
      if (r.lantern) this.scene.remove(r.lantern);
      const m = this.keep(this.eggSkin.clone());
      m.emissive.set(0xffb24a);
      m.emissiveIntensity = 0.7;
      r.lantern = new Mesh(g, m);
      r.lantern.scale.setScalar(0.8);
      this.scene.add(r.lantern);
    }
  }

  // ---------------------------------------------------------------- clay

  /** Put one on the wheel to be shaped. */
  startClay(id: number) {
    const a = this.actors.find((x) => x.id === id);
    if (!a) return;
    this.mode = "clay";
    this.clayId = id;
    this.selected = null;
    this.sitting();
    this.reshape(a.genome);
  }

  /** Show the creature on the wheel with these genes. */
  reshape(genome: Genome) {
    const old = this.actors.find((x) => x.id === this.clayId);
    if (!old) return;
    const fresh = this.make({ ...old, genome }, WHEEL.x, WHEEL.z);
    fresh.base = WHEEL.top;
    fresh.face = old.face;
    // A squash as the clay moves, so every pull is felt.
    for (let i = 0; i < COLS * 2; i++) fresh.body.vy[i] = i % 2 ? 0.5 : -0.9;
    this.remove(old);
    this.actors.push(fresh);
  }

  /** Where a handle sits, in the creature's own space. */
  private handleSpot(b: Body, h: HandleId): { x: number; y: number; z: number } | null {
    const front = b.legs[b.legs.length - 1];
    const rear = b.legs[1];
    const wide = 0.3;
    switch (h) {
      case "length":
        return {
          x: b.x[top(COLS - 1)] + 0.3,
          y: (b.y[top(COLS - 1)] + b.y[top(COLS - 1) + 1]) / 2,
          z: 0.1,
        };
      case "chest":
        return { x: b.x[top(2)] + 0.1, y: b.y[top(2)] + 0.14, z: 0 };
      case "rump":
        return { x: b.x[top(0)], y: b.y[top(0)] + 0.14, z: 0 };
      case "legFront":
        return { x: b.x[front.knee], y: b.y[front.knee], z: wide };
      case "legRear":
        return b.traits.legSets === 1 ? null : { x: b.x[rear.knee], y: b.y[rear.knee], z: wide };
      case "foot":
        return {
          x: b.x[front.foot] + b.r[front.foot] * 1.4,
          y: b.y[front.foot] - 0.02,
          z: wide + 0.1,
        };
      case "tail": {
        if (b.tail < 0) return { x: b.x[0] - 0.22, y: (b.y[0] + b.y[1]) / 2 + 0.05, z: 0 };
        return { x: b.x[b.tail + 1] - 0.05, y: b.y[b.tail + 1], z: 0 };
      }
    }
  }

  /** Screen place of a clay handle, or null if this body has none there. */
  handleAt(h: HandleId): { x: number; y: number } | null {
    const a = this.actors.find((x) => x.id === this.clayId);
    const p = a && this.handleSpot(a.body, h);
    return p ? this.project(p.x, p.y + a.base, p.z + a.z) : null;
  }

  // ---------------------------------------------------------------- hands

  private point(e: PointerEvent): Vector2 {
    const r = this.renderer.domElement.getBoundingClientRect();
    return new Vector2(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      -((e.clientY - r.top) / r.height) * 2 + 1,
    );
  }

  /** Whichever creature is nearest under the finger, judged on screen. */
  private under(e: PointerEvent): Actor | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;
    let best: Actor | null = null;
    let near = 1;
    for (const a of this.actors) {
      if (a.state === "leaving") continue;
      const c = centre(a.body);
      const x = this.worldX(a, c.x);
      const mid = this.project(x, c.y + a.base, a.z);
      const side = this.project(x + a.body.traits.length * 0.62 + 0.25, c.y + a.base, a.z);
      const topY = this.project(x, c.y + a.base + 0.75, a.z);
      const w = Math.max(26, Math.abs(side.x - mid.x));
      const h = Math.max(26, Math.abs(mid.y - topY.y));
      const d = Math.hypot((px - mid.x) / w, (py - mid.y) / h);
      if (d < near) {
        near = d;
        best = a;
      }
    }
    return best;
  }

  private worldX = (a: Actor, x: number) => a.ox + a.dir * x;

  private down = (e: PointerEvent) => {
    this.sounds.wake();
    if (this.held || this.mode === "clay") return;
    if (this.mode === "race") {
      const a = this.under(e);
      this.follow(a?.id ?? null);
      return;
    }
    if (this.eggsLeft) {
      const r = this.renderer.domElement.getBoundingClientRect();
      let best: Egg | null = null;
      let near = 60;
      for (const egg of this.eggs) {
        if (egg.hatched) continue;
        const p = this.project(egg.x, 0.35, egg.z);
        const d = Math.hypot(e.clientX - r.left - p.x, e.clientY - r.top - p.y);
        if (d < near) {
          near = d;
          best = egg;
        }
      }
      if (best) {
        this.hatch(best.member.id);
        return;
      }
    }
    const a = this.under(e);
    if (!a) {
      this.selected = null;
      this.events.onPick(null);
      return;
    }
    e.preventDefault();
    this.hold(a, e);
  };

  /** Also used by the name tags, so a creature can be dragged by its name. */
  grab(id: number, e: PointerEvent) {
    const a = this.actors.find((x) => x.id === id);
    if (a && !this.held && this.mode !== "race" && this.mode !== "clay") this.hold(a, e);
  }

  private hold(a: Actor, e: PointerEvent) {
    const c = centre(a.body);
    this.held = {
      actor: a,
      x: this.worldX(a, c.x),
      z: a.z,
      pointer: e.pointerId,
      moved: false,
      sx: e.clientX,
      sy: e.clientY,
    };
  }

  private move = (e: PointerEvent) => {
    const h = this.held;
    if (!h || e.pointerId !== h.pointer) return;
    if (!h.moved && Math.hypot(e.clientX - h.sx, e.clientY - h.sy) < 7) return;
    if (this.mode !== "camp") return;
    if (!h.moved) {
      h.moved = true;
      h.actor.state = "held";
      h.actor.body.mood = "held";
      this.call(h.actor, 0.35);
      this.sitting();
    }
    this.ray.setFromCamera(this.point(e), this.camera);
    const hit = this.ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -LIFT), new Vector3());
    if (!hit) return;
    h.x = Math.max(-12, Math.min(-2.6, hit.x));
    h.z = Math.max(-6, Math.min(5.8, hit.z));
  };

  private up = (e: PointerEvent) => {
    const h = this.held;
    if (!h || e.pointerId !== h.pointer) return;
    this.held = null;
    this.halo.visible = false;
    const a = h.actor;
    if (!h.moved) {
      this.selected = a.id;
      this.call(a, 0.4);
      this.events.onPick(a.id);
      return;
    }
    a.body.grip = null;
    a.body.mood = "rest";
    a.state = "idle";
    a.zTo = h.z;
    this.selected = null;
    this.events.onPick(null);
    const over = this.over(h.x, h.z);
    if (over === "nest") this.sit(a.id);
    else if (over === "wheel") this.events.onClay(a.id);
    else if (over === "gate") this.events.onRetire(a.id);
    else this.shuffle(a, h.x, h.z);
  };

  private over(x: number, z: number): "nest" | "wheel" | "gate" | null {
    if (this.mode !== "camp") return null;
    if (Math.hypot(x - NEST.x, (z - NEST.z) * 1.1) < 1.5) return "nest";
    if (Math.hypot(x - WHEEL.x, (z - WHEEL.z) * 1.1) < 1.4) return "wheel";
    if (Math.hypot((x - GATE.x) * 0.7, z - GATE.z) < 1.2) return "gate";
    return null;
  }

  /** Put down in the open: swap places if someone is standing there. */
  private shuffle(a: Actor, x: number, z: number) {
    const spot = [...SPOTS].sort(
      (p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z),
    )[0];
    const there = this.actors.find(
      (b) =>
        b !== a &&
        b.state === "idle" &&
        Math.hypot(centre(b.body).x - spot.x, b.zTo - spot.z) < 0.9,
    );
    a.zTo = spot.z;
    a.toX = spot.x;
    if (there) {
      const free = SPOTS.find(
        (s) =>
          !this.actors.some(
            (b) => b !== there && Math.hypot(centre(b.body).x - s.x, b.zTo - s.z) < 0.9,
          ) && s !== spot,
      );
      if (free) this.arc(there, free.x, free.z);
    }
  }

  /** Put one in the nest; the second one makes a pair. */
  sit(id: number) {
    const a = this.actors.find((x) => x.id === id);
    if (!a || this.eggsLeft) return;
    const waiting = this.actors.find((x) => x.state === "nest" && x !== a);
    if (waiting) {
      this.sounds.coo();
      this.puff(NEST.x, 0.7, NEST.z, 14, 0.09, 1.6);
      this.events.onNest(waiting.id, id);
      return;
    }
    a.state = "nest";
    a.toX = NEST.x;
    a.zTo = NEST.z;
    const c = centre(a.body);
    a.from = { x: c.x, z: a.z };
    a.t = 0;
    this.sounds.rustle();
    this.sitting();
  }

  /** Take whoever is waiting out of the nest again. */
  unsit() {
    const a = this.actors.find((x) => x.state === "nest");
    if (!a) return;
    const free =
      SPOTS.find(
        (s) =>
          !this.actors.some(
            (b) => b !== a && Math.hypot(centre(b.body).x - s.x, b.zTo - s.z) < 0.9,
          ),
      ) ?? SPOTS[0];
    a.body.grip = null;
    this.arc(a, free.x, free.z);
    this.sitting();
  }

  private sitting() {
    this.events.onSitting(this.actors.find((x) => x.state === "nest")?.id ?? null);
  }

  // ---------------------------------------------------------------- frame

  project(x: number, y: number, z: number) {
    const v = new Vector3(x, y, z).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h };
  }

  /** Where to hang a creature's name tag, or null when it can't be seen. */
  tagAt(id: number): { x: number; y: number } | null {
    const a = this.actors.find((x) => x.id === id);
    if (!a || a.state === "leaving" || a.size < 0.95) return null;
    const c = a.skin.crown;
    const mid = centre(a.body);
    const p = this.project(this.worldX(a, mid.x), Math.max(c.y, mid.y) + a.base + 0.42, a.z);
    if (p.x < -40 || p.x > this.size.w + 40) return null;
    return p;
  }

  eggAt(): { x: number; y: number } {
    return this.project(NEST.x, 0.9, NEST.z);
  }
  placeAt(what: "nest" | "wheel" | "gate") {
    if (what === "nest") return this.project(NEST.x, 0.3, NEST.z + 0.95);
    if (what === "wheel") return this.project(WHEEL.x, 0.2, WHEEL.z + 1);
    return this.project(GATE.x, 2.1, GATE.z);
  }

  private resize = () => {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.size = { w, h };
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.frameCamera(true);
  };

  private hidden = () => {
    if (document.hidden) {
      cancelAnimationFrame(this.raf);
      this.shown = false;
      this.sounds.pause(true);
    } else if (!this.shown) {
      this.shown = true;
      this.last = 0;
      this.sounds.pause(false);
      this.raf = requestAnimationFrame(this.frame);
    }
  };

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : STEP;
    this.watchSpeed(this.last ? now - this.last : 16);
    this.last = now;
    this.time += dt;
    this.bank = Math.min(
      this.bank + dt * (this.mode === "race" ? this.speed : 1),
      0.1 * this.speed,
    );
    let steps = 0;
    while (this.bank >= STEP && steps < 12) {
      this.bank -= STEP;
      steps++;
      this.step();
    }
    if (this.time >= this.nextHatch) {
      this.hatch();
      this.nextHatch = this.eggsLeft ? this.time + 0.4 : Number.POSITIVE_INFINITY;
    }
    this.world?.tick(this.calm ? dt * 0.35 : dt);
    for (const a of this.actors) this.pose(a, dt);
    this.moveBits(dt);
    this.frameCamera(false, dt);
    this.renderer.render(this.scene, this.camera);
    this.onFrame?.();
  };

  /** On a slow phone: fewer pixels first, then no shadows. */
  private watchSpeed(ms: number) {
    const s = this.slow;
    if (ms > 400) return;
    s.frames++;
    s.sum += ms;
    if (s.frames < 90) return;
    const mean = s.sum / s.frames;
    s.frames = 0;
    s.sum = 0;
    if (mean < 26 || s.level >= 3) return;
    s.level++;
    if (s.level === 3) this.renderer.shadowMap.enabled = false;
    else
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, s.level === 1 ? 1.4 : 1));
    this.sun.castShadow = s.level < 3;
    this.scene.traverse((o) => {
      const m = (o as Mesh).material;
      if (m && s.level === 3) for (const x of Array.isArray(m) ? m : [m]) x.needsUpdate = true;
    });
  }

  private step() {
    if (this.mode === "race") {
      this.raceStep();
      return;
    }
    for (const a of this.actors) {
      const b = a.body;
      a.t += STEP;
      // Down off the wheel once the shaping is done.
      if (this.mode === "camp") a.base = Math.max(0, a.base - STEP * 0.8);
      if (this.held?.actor === a && this.held.moved) {
        const h = this.held;
        const node = top(1);
        b.grip = { node, x: h.x, y: LIFT + 0.75 };
        a.z += (h.z - a.z) * 0.25;
      } else if (a.state === "arriving") {
        const to = a.toX;
        const s = Math.min(1, a.t / 0.75);
        const e = s * s * (3 - 2 * s);
        b.mood = "held";
        b.grip = {
          node: top(1),
          x: a.from.x + (to - a.from.x) * e,
          y: b.hip + 0.75 + Math.sin(Math.PI * s) * 1.5,
        };
        a.z = a.from.z + (a.zTo - a.from.z) * e;
        a.size = Math.min(1, a.size + STEP * 1.1);
        if (s >= 1) {
          b.grip = null;
          b.mood = "rest";
          a.state = "idle";
        }
      } else if (a.state === "nest") {
        const s = Math.min(1, a.t / 0.4);
        a.z += (a.zTo - a.z) * 0.2;
        b.grip = s < 1 ? { node: top(1), x: NEST.x, y: b.hip + 0.7 } : null;
        b.mood = s < 1 ? "held" : "rest";
      } else if (a.state === "leaving") {
        // Off through the gate, at its own pace.
        b.mood = "walk";
        const s = Math.min(1, a.t / 1.9);
        a.z = a.from.z + (GATE.z - 1.5 - a.from.z) * s;
        const c = centre(b).x;
        const pull = a.from.x + (GATE.x - a.from.x) * s - c;
        for (let i = 0; i < b.n; i++) b.x[i] += pull * 0.12;
        a.size = Math.min(1, (1 - s) * 3);
      } else {
        a.z += (a.zTo - a.z) * 0.12;
        a.size = Math.min(1, a.size + STEP * 1.6);
        if (this.mode === "meadow") this.wander(a);
        else {
          // Breathing makes a body creep; keep it near its own spot.
          const off = a.toX - centre(b).x;
          if (Math.abs(off) > 0.12) for (let i = 0; i < b.n; i++) b.vx[i] += off * STEP * 5;
        }
      }
      stepBody(b, FLAT);
      this.footfalls(a, FLAT);
    }
    for (const a of this.actors) if (a.state === "leaving" && a.t > 1.9) this.remove(a);
  }

  /** Meadow life: a little run, a rest, turn round, again. */
  private wander(a: Actor) {
    const b = a.body;
    const x = this.worldX(a, centre(b).x);
    if (a.t > 0 && b.mood !== "walk") {
      const out = x < -10.4 ? 1 : x > -4.4 ? -1 : 0;
      if (out && a.dir !== out) {
        // Turn on the spot: mirror the body about its own middle.
        a.ox = x + a.dir * centre(b).x;
        a.dir = out as 1 | -1;
      }
      b.mood = "walk";
      a.t = -(2.5 + this.rng() * 3.5);
    } else if (
      b.mood === "walk" &&
      (a.t > -0.05 || (x < -11 && a.dir < 0) || (x > -3.8 && a.dir > 0))
    ) {
      b.mood = "rest";
      a.t = -(1.5 + this.rng() * 4);
    }
  }

  private raceStep() {
    const r = this.race;
    if (!r) return;
    const going = this.time >= r.startAt;
    let busy = false;
    for (const a of this.actors) {
      const t = a.trial;
      if (!t) continue;
      if (!going) {
        // Waiting on the line: breathe, but keep the start fair.
        busy = true;
        continue;
      }
      const before = t.done;
      if (!before && t.steps === 0) t.body.mood = "walk";
      stepTrial(t);
      this.footfalls(a, r.course);
      if (!t.done) busy = true;
      else if (!before) {
        const c = centre(t.body);
        if (t.done === "home") {
          a.mouth = 1;
          a.callAt = this.time + 2;
          this.sounds.home();
          this.sounds.cheer(this.voice(a));
          this.puff(c.x, c.y + 0.6, a.z, this.calm ? 4 : 16, 0.07, 2.4);
        } else if (t.done === "egg") this.sounds.crack();
        else this.sounds.sigh(this.voice(a));
      }
    }
    if (!busy && r.endAt === null) r.endAt = this.time + (this.relay ? 1.2 : 2);
    if (r.endAt !== null && this.time >= r.endAt) this.finishRace();
  }

  private finishRace() {
    const entries = this.actors
      .filter((a) => a.trial)
      .map((a) => ({ id: a.id, result: resultOf(a.trial as Trial) }));
    this.race = null;
    const relay = this.relay;
    if (!relay) {
      this.events.onRaceEnd(entries);
      return;
    }
    const time = entries[0]?.result.time ?? null;
    if (time !== null) relay.total += time;
    relay.leg++;
    if (time === null || relay.leg >= relay.legs.length) {
      if (relay.lantern) this.scene.remove(relay.lantern);
      this.relay = null;
      this.events.onRelayEnd(time === null ? null : relay.total);
      return;
    }
    this.nextLeg();
  }

  private voice(a: Actor) {
    const t = a.body.traits;
    return { mass: a.body.totalMass, length: t.length, chest: t.chest, jelly: t.jelly, seed: a.id };
  }

  /** A squeak, with its mouth open. */
  private call(a: Actor, loud = 0.5) {
    a.mouth = 1;
    a.callAt = this.time + 6 + this.rng() * 14;
    this.sounds.call(this.voice(a), loud);
  }

  private footfalls(a: Actor, course: Course) {
    const b = a.body;
    for (const leg of b.legs) {
      const i = leg.foot;
      const now = b.press[i];
      const was = a.press[i];
      a.press[i] = now > 0 ? now : Math.max(0, was - 0.02);
      if (now <= 0 || was > 0.004) continue;
      const hard = Math.min(1, (now * 60) / (b.totalMass * 6));
      if (hard < 0.12) continue;
      const x = this.worldX(a, b.x[i]);
      const zone = zoneAt(course, b.x[i]);
      const wet = zone?.kind === "stream" && b.y[i] < WATER_LEVEL;
      const on: Footing =
        zone?.kind === "log"
          ? "wood"
          : zone?.kind === "dune"
            ? "sand"
            : zone?.kind === "rubble" || zone?.kind === "gap"
              ? "stone"
              : wet
                ? "water"
                : "grass";
      this.sounds.step(on, hard * (this.actors.length > 3 ? 0.6 : 1), b.traits.foot);
      if (hard > 0.3) this.puff(x, b.y[i] - b.r[i], a.z, 1, 0.05 + 0.05 * hard, 0.7);
    }
    // A splash when the body meets the water.
    const c = centre(b);
    if (
      zoneAt(course, c.x)?.kind === "stream" &&
      Math.abs(c.y - WATER_LEVEL) < 0.35 &&
      this.rng() < 0.05
    ) {
      this.puff(this.worldX(a, c.x), WATER_LEVEL, a.z, 2, 0.06, 1.4);
      this.sounds.step("water", 0.35, 0.12);
    }
  }

  private puff(x: number, y: number, z: number, n: number, size: number, up: number) {
    if (this.calm && n > 4) n = 4;
    const { list } = this.puffs;
    for (let i = 0; i < n && list.length < 88; i++) {
      const a = this.rng() * 6.28;
      const v = n > 3 ? 1.2 : 0.35;
      list.push({
        x,
        y,
        z,
        vx: Math.cos(a) * v * this.rng(),
        vy: up * (0.4 + 0.6 * this.rng()),
        vz: Math.sin(a) * v * this.rng(),
        age: 0,
        life: 0.45 + 0.4 * this.rng(),
        size,
      });
    }
  }

  private dummy = new Object3D();
  private moveBits(dt: number) {
    const { mesh } = this.puffs;
    const list = this.puffs.list.filter((p) => p.age < p.life);
    this.puffs.list = list;
    const d = this.dummy;
    list.forEach((p, i) => {
      p.age += dt;
      p.vy -= 4.5 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const s = Math.max(0.001, p.size * Math.sin(Math.PI * Math.min(1, 0.15 + p.age / p.life)));
      d.position.set(p.x, p.y, p.z);
      d.scale.setScalar(s);
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
    });
    mesh.count = list.length;
    mesh.instanceMatrix.needsUpdate = true;
    for (const s of this.shells) {
      s.age += dt;
      s.vy -= 9 * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.z += s.vz * dt;
      s.mesh.position.y = Math.max(0.05, s.mesh.position.y + s.vy * dt);
      if (s.mesh.position.y > 0.05) s.mesh.rotation.set(s.age * 5, s.vx * s.age * 3, 0);
      else s.vx = s.vz = 0;
      if (s.age > 2.4) s.mesh.scale.multiplyScalar(0.9);
      if (s.age > 3) this.scene.remove(s.mesh);
    }
    this.shells = this.shells.filter((s) => s.age <= 3);
    for (const e of this.eggs) {
      if (e.hatched) continue;
      // Eggs rock now and then: something in there wants out.
      const k = Math.sin(this.time * 1.3 + e.x * 40);
      const rock = this.calm ? 0 : Math.max(0, k - 0.55) * Math.sin(this.time * 26) * 0.35;
      e.mesh.rotation.set(rock * 0.5, 0, rock);
    }
    this.moveHalo();
    if (this.relay?.lantern) {
      const a = this.actors[0];
      if (a) {
        const b = a.body;
        const n = top(1);
        this.relay.lantern.position.set(b.x[n] - 0.05, b.y[n] + 0.1, a.z);
        this.relay.lantern.rotation.z = Math.atan2(b.y[top(2)] - b.y[n], b.x[top(2)] - b.x[n]);
      }
    }
  }

  private moveHalo() {
    const h = this.held;
    const { halo } = this;
    if (h?.moved) {
      const over = this.over(h.x, h.z);
      const p = over === "nest" ? NEST : over === "wheel" ? WHEEL : over === "gate" ? GATE : null;
      halo.visible = true;
      halo.position.set(p?.x ?? h.x, over === "wheel" ? 0.5 : 0.06, p?.z ?? h.z);
      halo.scale.setScalar(p ? 1.22 : 0.45);
      return;
    }
    const s = this.actors.find((a) => a.id === this.selected);
    halo.visible = Boolean(s && this.mode !== "race" && this.mode !== "clay");
    if (s) {
      halo.position.set(this.worldX(s, centre(s.body).x), 0.05, s.z);
      halo.scale.setScalar(0.7 + s.body.traits.length * 0.32);
    }
  }

  /** Faces, breathing, and putting the skin where the body is. */
  private pose(a: Actor, dt: number) {
    const { face, body: b } = a;
    if (this.time > a.blinkAt)
      a.blinkAt = this.time + (this.rng() < 0.15 ? 0.3 : 2 + this.rng() * 4);
    const blink = Math.max(0, 1 - Math.abs(a.blinkAt - this.time - 0.08) / 0.09);
    const c = centre(b);
    const t = a.trial;
    const tired = t?.done === "tired" || t?.done === "time" || t?.done === "egg";
    face.blink = tired ? Math.max(0.55, blink) : blink;
    if (this.time > a.callAt) this.call(a, this.mode === "race" ? 0.7 : 0.28);
    a.mouth = Math.max(0, a.mouth - dt * 2.4);
    face.mouth = Math.sin(Math.min(1, a.mouth) * Math.PI) * 0.9;
    face.smile = tired ? -0.6 : a.state === "held" ? -0.2 : t?.done === "home" ? 1 : 0.5;
    // Look where it's going; in camp, at whoever is being carried about.
    let lx = 1;
    let ly = -0.05;
    let lz = 0.45;
    if (this.held?.moved && this.held.actor !== a) {
      const o = centre(this.held.actor.body);
      lx = (o.x - c.x) * a.dir;
      ly = o.y - c.y;
      lz = this.held.actor.z - a.z;
    } else if (this.mode === "race" && !tired) {
      ly = -0.18 + 0.1 * Math.sin(this.time * 0.9 + a.id);
      lz = 0.25 + 0.2 * Math.sin(this.time * 0.6 + a.id * 2);
    } else {
      lx = 0.8 + 0.5 * Math.sin(this.time * 0.35 + a.id * 1.7);
      ly = 0.12 * Math.sin(this.time * 0.5 + a.id);
      lz = 0.9 + 0.5 * Math.sin(this.time * 0.27 + a.id);
    }
    const ease = Math.min(1, dt * 7);
    face.look.x += (lx - face.look.x) * ease;
    face.look.y += (ly - face.look.y) * ease;
    face.look.z += (lz - face.look.z) * ease;
    if (t?.done === "home" && a.state === "racing") {
      // A proud little hop and shimmy at the flag.
      if (this.rng() < dt * 1.1 && b.press.some((p) => p > 0))
        for (let i = 0; i < COLS * 2; i++) b.vy[i] += 1.9;
    }

    a.skin.draw(b, face, dt);
    const { mesh } = a.skin;
    mesh.geometry.getAttribute("position").needsUpdate = true;
    mesh.geometry.getAttribute("normal").needsUpdate = true;
    const s = Math.max(0.001, a.size);
    mesh.scale.set(s * a.dir, s, s);
    mesh.position.set(this.worldX(a, c.x) - c.x * s * a.dir, a.base, a.z);
    mesh.geometry.boundingSphere?.center.set(c.x, c.y, 0);
    if (b.egg) this.eggOnBack(a);
  }

  private carried = new Map<number, Mesh>();
  private eggOnBack(a: Actor) {
    let m = this.carried.get(a.id);
    const g = this.props.get("egg");
    if (!g) return;
    if (!m || m.parent !== a.skin.mesh) {
      m = new Mesh(g, this.eggSkin);
      m.castShadow = true;
      a.skin.mesh.add(m);
      this.carried.set(a.id, m);
    }
    const e = a.body.egg;
    if (!e) return;
    m.position.set(e.x, e.y - 0.24, 0);
    m.rotation.z = e.on ? (a.body.x[top(1)] - e.x) * 0.6 : e.x * -3;
  }

  // ---------------------------------------------------------------- camera

  private frameCamera(jump: boolean, dt = 0) {
    const { w, h } = this.size;
    const aspect = w / h;
    const tall = aspect < 0.95;
    this.camera.fov = tall ? 42 : 34;
    const half = Math.tan(((this.camera.fov / 2) * Math.PI) / 180);
    const e = this.eyeTo;
    const a = this.aimTo;
    if (this.mode === "race" && this.race) {
      const runners = this.actors.filter((x) => x.trial);
      const chosen = runners.find((x) => x.id === this.race?.follow);
      const still = runners.filter((x) => !x.trial?.done);
      const pool = chosen ? [chosen] : still.length ? still : runners;
      let lead = Number.NEGATIVE_INFINITY;
      for (const r of pool) lead = Math.max(lead, centre(r.body).x);
      if (!Number.isFinite(lead)) lead = 0;
      lead = Math.min(lead, this.race.course.length + 0.5);
      // Tall screens look along the path, wide ones look across it.
      if (tall) {
        const back = Math.max(9.4, 4 / (half * aspect));
        a.set(lead + 0.9, 0.5, 0.1);
        e.set(lead - back * 0.42, 1 + back * 0.55, back * 0.78);
      } else {
        const back = Math.max(9.8, 5.6 / (half * Math.min(aspect, 2)));
        a.set(lead + 0.9, 1.25, -0.3);
        e.set(lead - 1.6, 0.8 + back * 0.4, back);
      }
    } else if (this.mode === "clay") {
      const back = Math.max(4.6, 1.75 / (half * Math.min(1, aspect)));
      a.set(WHEEL.x, 1.02, WHEEL.z);
      e.set(WHEEL.x - 0.5, 1.5 + back * 0.12, WHEEL.z + back);
    } else {
      const wide = this.mode === "meadow" ? 4.3 : 3.9;
      const back = Math.max(tall ? 13 : 14.6, wide / (half * aspect));
      const x = this.mode === "meadow" ? -7.4 : -7.45 + (tall ? 0 : 0.9);
      a.set(x + this.lookPan, 0, tall ? 1.7 : 1.35);
      e.set(x + this.lookPan, back * 0.6, 1.4 + back * 0.8);
    }
    const k =
      jump || (this.calm && this.mode !== "race")
        ? 1
        : 1 - Math.exp(-dt * (this.mode === "race" ? 3.4 : 3));
    this.eye.lerp(e, k);
    this.aim.lerp(a, k);
    this.camera.position.copy(this.eye);
    this.camera.lookAt(this.aim);
    this.camera.updateProjectionMatrix();
    const s = this.sun;
    const span = this.mode === "clay" ? 4 : 8.5;
    // Whole steps, so the shadow edges don't shimmer as the view moves.
    const cx = Math.round(this.aim.x * 4) / 4;
    s.target.position.set(cx, 0, 0);
    s.position.set(cx - 7, 13, 7.5);
    const cam = s.shadow.camera;
    if (cam.right !== span) {
      cam.left = -span;
      cam.right = span;
      cam.top = span;
      cam.bottom = -span;
      cam.near = 2;
      cam.far = 34;
      cam.updateProjectionMatrix();
    }
  }
}
