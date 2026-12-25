/** Puts it all on screen: loads, lights, runs the game's clock and draws it. */
import {
  type Course,
  DT,
  flowing,
  type Game,
  type GameEvent,
  type Input,
  rise,
  TUNING,
  vec,
} from "@khelghar/swingback";
import * as THREE from "three";
import { Ape } from "./ape";
import { Assets } from "./assets";
import { Birds, Claws, Giant } from "./beasts";
import { Eye } from "./camera";
import { Effects } from "./effects";
import { GiantEye } from "./eyeball";
import { Outside } from "./outside";
import { type Level, QUALITY } from "./quality";
import { SCENERY } from "./scenery";
import { leafy, newAir, type Stack, solid } from "./surfaces";
import { World } from "./world";

export const COAT = {
  you: "#e9c793",
  mother: "#c9a06a",
  father: "#3a3029",
  little: "#e7cb98",
  ghost: "#8fb4c4",
};
/** Where on the giant each place is: along its back at the start and end, and how high. In the model's units. */
const ON: Record<string, [number, number, number]> = {
  tail: [-10.5, -4.5, 0.2],
  ribs: [-3.4, 0.4, 2.2],
  flank: [0, 2.4, 1.2],
  spine: [1.6, 5, 2.4],
};
/** How much bigger than its model the giant ahead is, seen from each place. */
const BIG: Record<string, number> = { tail: 44, ribs: 48, flank: 70, spine: 95 };

export interface StageEvents {
  onEvent(e: GameEvent, game: Game): void;
  /** Once a frame while playing. */
  onFrame(game: Game): void;
  onLost(lost: boolean): void;
  /** Frames were slow: drawing less now. */
  onLevel(l: Level): void;
}

interface Set {
  id: string;
  course: Course;
  world: World;
  outside: Outside;
  effects: Effects;
  birds: Birds;
  claws: Claws;
  eye: GiantEye | null;
  giant: Giant | null;
  /** Made just for this place. */
  extra: THREE.Material[];
  family: Ape[];
  root: THREE.Group;
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly eye = new Eye();
  private scene = new THREE.Scene();
  private assets: Assets;
  private air = newAir();
  private sun = new THREE.DirectionalLight(0xffffff, 3);
  private lamp = new THREE.PointLight(0xffe0b0, 0, 46, 1.4);
  private stack: Stack | null = null;
  private ape: Ape | null = null;
  private ghostApe: Ape | null = null;
  private set: Set | null = null;
  private env: THREE.WebGLRenderTarget | null = null;
  private pmrem: THREE.PMREMGenerator;
  private turn = 0;
  private raf = 0;
  private last = 0;
  private time = 0;
  private owed = 0;
  private slow: number[] = [];
  private gone = false;
  private watch: ResizeObserver;
  game: Game | null = null;
  input: Input = { hold: false, x: 0, y: 0 };
  paused = true;
  /** Slower than life, for the last moments. */
  pace = 1;
  private pacing = 1;
  /** Another run to race: where it was, by seconds. */
  ghost: ((t: number, out: { x: number; y: number; z: number }) => boolean) | null = null;
  /** Looks round instead of following. */
  view: "play" | "title" | "family" = "play";
  auto = true;
  private hands = [new THREE.Vector3(), new THREE.Vector3()];
  /** What the last frame took. */
  numbers = { calls: 0, triangles: 0, texture: 0, step: 0 };

  constructor(
    private host: HTMLElement,
    private level: Level,
    private on: StageEvents,
  ) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: level !== "low",
      powerPreference: "high-performance",
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.info.autoReset = false;
    this.renderer.domElement.style.cssText =
      "display:block;width:100%;height:100%;touch-action:none";
    host.appendChild(this.renderer.domElement);
    this.assets = new Assets(this.renderer);
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.add(this.sun, this.sun.target, this.lamp);
    this.watch = new ResizeObserver(() => this.fit());
    this.watch.observe(host);
    this.renderer.domElement.addEventListener("webglcontextlost", this.lost);
    this.renderer.domElement.addEventListener("webglcontextrestored", this.found);
    this.setShadows();
    this.fit();
    this.raf = requestAnimationFrame(this.frame);
  }

  private lost = (e: Event) => {
    e.preventDefault();
    this.on.onLost(true);
  };
  private found = () => this.on.onLost(false);

  private get quality() {
    return QUALITY[this.level];
  }

  private setShadows() {
    const n = this.quality.shadow;
    this.renderer.shadowMap.enabled = n > 0;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.sun.castShadow = n > 0;
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.sun.shadow.mapSize.set(n || 512, n || 512);
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -30;
    c.right = c.top = 30;
    c.near = 1;
    c.far = 150;
    c.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.06;
  }

  private fit() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, this.quality.ratio));
    this.renderer.setSize(w, h, false);
    this.eye.camera.aspect = w / h;
    this.eye.camera.updateProjectionMatrix();
    this.set?.effects.size(this.renderer.domElement.height * 0.9);
  }

  /** The gibbon and the surfaces: needed for anything at all. */
  async load(progress?: (k: number) => void) {
    let n = 0;
    const jobs = [
      this.assets.loadProps(),
      this.assets.file(this.quality.fur === "near" ? "gibbon" : "gibbon-far"),
      this.assets.skin("gibbon"),
      this.assets.texture("surfaces-512-colour"),
      this.assets.texture("surfaces-512-relief"),
      this.assets.texture("leaves"),
    ];
    const tick = () => progress?.(++n / jobs.length);
    for (const j of jobs) void (j as Promise<unknown>).then(tick, () => {});
    await Promise.all(jobs);
    this.stack = {
      colour: { value: await this.assets.texture("surfaces-512-colour") },
      relief: { value: await this.assets.texture("surfaces-512-relief") },
    };
    if (this.quality.fine) void this.finer();
  }

  /** The big surface pictures, once there's time for them. */
  private async finer() {
    await new Promise((r) => setTimeout(r, 4000));
    if (this.gone || !this.stack) return;
    try {
      const [c, r] = await Promise.all([
        this.assets.texture("surfaces-1024-colour"),
        this.assets.texture("surfaces-1024-relief"),
      ]);
      if (this.gone || !this.stack || !this.quality.fine) return;
      this.stack.colour.value = c;
      this.stack.relief.value = r;
      this.assets.drop("surfaces-512-colour");
      this.assets.drop("surfaces-512-relief");
    } catch {
      // The small ones do.
    }
  }

  private async makeApe(tint: string, far: boolean) {
    const [g, skin] = await Promise.all([
      this.assets.file(far ? "gibbon-far" : this.quality.fur === "near" ? "gibbon" : "gibbon-far"),
      this.assets.skin("gibbon"),
    ]);
    return new Ape(g.scene, skin, this.air, tint, this.quality.relief && !far);
  }

  /** Build a place. `look` is whose scenery to use, for the daily run. */
  async open(course: Course, look: string) {
    // Asked for another place meanwhile: only the last one gets built.
    const turn = ++this.turn;
    const sc = SCENERY[look];
    const birds = course.holds.some((h) => h.kind === "bird");
    const [photo, light, leaves, birdFile, birdSkin, giantFile, giantSkin] = await Promise.all([
      this.assets.sky(sc.sky),
      this.assets.light(sc.sky),
      this.assets.texture("leaves"),
      birds ? this.assets.file("bird") : null,
      birds ? this.assets.skin("bird") : null,
      sc.giant ? this.assets.file("giant") : null,
      sc.giant ? this.assets.skin("giant") : null,
    ]);
    this.ape ??= await this.makeApe(COAT.you, false);
    const family: Ape[] = [];
    if (course.moments.some((m) => m.what === "family"))
      for (const t of [COAT.father, COAT.mother, COAT.little]) {
        const f = await this.makeApe(t, true);
        if (t === COAT.little) f.group.scale.setScalar(0.62);
        // Three more shadows would cost more than they show.
        f.group.traverse((o) => {
          o.castShadow = false;
        });
        family.push(f);
      }
    if (this.gone || turn !== this.turn) {
      for (const f of family) f.dispose();
      return;
    }
    this.close();
    const extra: THREE.Material[] = [];
    const { air, quality } = this;
    this.pmrem.compileEquirectangularShader();
    const env = this.pmrem.fromEquirectangular(light);
    this.env?.dispose();
    this.env = env;
    this.scene.environment = env.texture;
    this.scene.environmentIntensity = sc.ambient;
    // Where nothing is drawn, as at a cave's far end, there is only its air.
    this.scene.background = new THREE.Color(sc.haze);
    this.renderer.toneMappingExposure = sc.exposure;
    air.uHaze.value.set(sc.haze);
    air.uSunHaze.value.set(sc.sunHaze);
    air.uWet.value = sc.ground.wet && sc.rain ? 0.8 : 0;
    this.sun.color.set(sc.sun.colour);
    this.sun.intensity = sc.sun.power;
    const az = THREE.MathUtils.degToRad(sc.sun.azimuth);
    const el = THREE.MathUtils.degToRad(sc.sun.height);
    air.uSunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    this.lamp.intensity = sc.outside === "none" ? 130 : 0;
    // Hills behind the lamp's own sun: haze where the picture's sun is.
    const root = new THREE.Group();
    const world = new World(course, look, this.assets, this.stack!, leaves, air, quality);
    root.add(world.group);
    const outside = new Outside(sc, photo, air, root);
    const effects = new Effects(root, air, quality.motes, sc.rain ?? 0, sc.outside === "none");
    const flying =
      birdFile && birdSkin
        ? new Birds(course, birdFile.scene, birdSkin, air, root)
        : new Birds(
            { ...course, holds: [] } as Course,
            new THREE.Group(),
            null as never,
            air,
            root,
          );
    const horn = course.holds.some((h) => h.kind === "claw")
      ? this.assets.part("claw").map((p) => ({
          geometry: p.geometry,
          material: solid(p.surface, this.stack!, air, quality.relief),
        }))
      : [];
    extra.push(...horn.map((h) => h.material));
    const claws = new Claws(course, horn, root);
    let giant: Giant | null = null;
    if (giantFile && giantSkin) {
      const woods = leafy(leaves, air, "#b8c79a", 0.3);
      extra.push(woods);
      giant = new Giant(giantFile.scene, giantSkin, woods, air, 0.3);
      giant.group.scale.setScalar(BIG[look] ?? 50);
      root.add(giant.group);
    }
    let eye: GiantEye | null = null;
    if (course.moments.some((m) => m.what === "eye")) {
      const lid = solid("hide.moss", this.stack!, air, quality.relief, { tint: "#b9a48c" });
      extra.push(lid);
      eye = new GiantEye(course, lid, root);
    }
    for (const f of family) root.add(f.group);
    this.scene.add(root);
    if (!this.ape.group.parent) this.scene.add(this.ape.group);
    this.set = {
      id: look,
      course,
      world,
      outside,
      effects,
      birds: flying,
      claws,
      eye,
      giant,
      extra,
      family,
      root,
    };
    this.fit();
    this.eye.cut();
  }

  async wantGhost(on: boolean) {
    if (on && !this.ghostApe) {
      const g = await this.makeApe(COAT.ghost, true);
      g.group.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | undefined;
        if (!m) return;
        m.transparent = true;
        m.opacity = 0.35;
        m.depthWrite = false;
        (o as THREE.Mesh).castShadow = false;
      });
      this.ghostApe = g;
      this.scene.add(g.group);
    }
    if (this.ghostApe) this.ghostApe.visible = on;
  }

  private close() {
    const { set } = this;
    if (!set) return;
    set.world.dispose();
    set.outside.dispose();
    set.effects.dispose();
    set.birds.dispose();
    set.eye?.dispose();
    set.giant?.dispose();
    for (const m of set.extra) m.dispose();
    for (const f of set.family) f.dispose();
    set.root.removeFromParent();
    this.set = null;
  }

  begin(game: Game) {
    this.game = game;
    this.owed = 0;
    this.pace = this.pacing = 1;
    this.eye.cut();
  }

  setLevel(l: Level) {
    if (l === this.level) return;
    const fur = this.quality.fur;
    this.level = l;
    this.setShadows();
    this.fit();
    if (fur !== this.quality.fur && this.ape) {
      const old = this.ape;
      void this.makeApe(COAT.you, false).then((a) => {
        if (this.gone) return a.dispose();
        this.ape = a;
        this.scene.add(a.group);
        old.dispose();
      });
    }
    // The forest is planted for a level: plant it again.
    if (this.set) {
      const { course, id } = this.set;
      void this.open(course, id);
    }
  }

  call(seconds: number) {
    this.ape?.call(seconds);
  }
  familyCalls(seconds: number) {
    for (const f of this.set?.family ?? []) f.call(seconds);
  }
  burst(...a: Parameters<Effects["burst"]>) {
    this.set?.effects.burst(...a);
  }
  flash() {
    if (this.set) this.set.outside.flash.value = this.eye.calm ? 0.25 : 1;
  }

  private frame = (now: number) => {
    if (this.gone) return;
    this.raf = requestAnimationFrame(this.frame);
    const real = Math.min(0.25, (now - this.last) / 1000 || 0);
    this.last = now;
    const { game, set } = this;
    if (!game || !set) return;
    if (this.paused) return;
    this.measure(real);
    this.pacing += (this.pace - this.pacing) * (1 - Math.exp(-real * 5));
    // Never more than a tenth of a second at once: slow machines play slowly, not blindly.
    const dt = Math.min(0.1, real) * this.pacing;
    this.advance(dt);
    this.draw(dt);
  };

  /** Let the game run on. Also what browser checks use to skip ahead. */
  advance(dt: number) {
    const { game } = this;
    if (!game) return;
    this.owed += dt;
    const t = performance.now();
    let n = 0;
    while (this.owed >= DT) {
      this.owed -= DT;
      game.step(this.input);
      n++;
      if (game.events.length) {
        for (const e of game.events) this.on.onEvent(e, game);
        game.events.length = 0;
      }
    }
    if (n) this.numbers.step = (performance.now() - t) / n;
  }

  draw(dt: number) {
    const { game, set, air } = this;
    if (!game || !set || !this.ape) return;
    this.time += dt;
    const { time } = this;
    const { path } = game.course;
    const { gait } = game;
    const heave = rise(game.sinceStep, gait.every, gait.heave);
    air.uTime.value = time;
    air.uWind.value.set(
      game.wind.x * 0.05,
      0,
      game.wind.z * 0.05,
      Math.min(1.2, 0.25 + Math.hypot(game.wind.x, game.wind.z) * 0.12),
    );
    air.uThick.value.set(
      set.world.scenery.air[0],
      set.world.scenery.air[1],
      path.lineAt(game.s) + set.world.scenery.air[2],
    );
    // The footfall runs through the forest from behind.
    air.uRipple.value.set(
      -20 + game.sinceStep * 95,
      gait.every ? gait.heave * 0.9 * Math.exp(-game.sinceStep * 0.9) : 0,
    );

    if (game.mode === "done") {
      this.home += dt;
      const last = game.course.holds[game.course.holds.length - 1];
      path.place(v0, last.s + 8, 0, last.h + 0.15);
      // It lands, then can't sit still.
      if (this.home > 0.55) {
        t0.set(v0.x, v0.y, v0.z);
        t1.set(game.fwd.x, 0, game.fwd.z);
        if (this.view === "family") t1.negate();
        this.ape.rest(t0, t1, "cheer", time, dt, 0.7);
      } else this.ape.update(game, dt, false);
    } else {
      this.home = 0;
      this.ape.update(game, dt, this.input.hold);
    }
    if (this.view === "play")
      this.eye.update(game, dt, time, heave, (s, u) => set.world.groundAt(s, u));
    else this.around(game, dt);
    const cam = this.eye.camera;
    com.set(game.p.x, game.p.y, game.p.z);
    air.uApe.value.set(com.x, com.y, com.z, 2.5);

    const flow = set.world.waters.length ? flowing(game.sinceStep, gait.every) : 1;
    set.world.update(game, cam, time, flow, this.view === "play");
    set.birds.update(game, dt);
    set.claws.update(game);
    set.eye?.update(com, game.s, dt);
    this.showFamily(dt);

    // Sun and shadow go along with the gibbon.
    path.place(v0, game.s + 9, 0, 0);
    this.sun.target.position.set(v0.x, com.y - 3, v0.z);
    this.sun.position.copy(this.sun.target.position).addScaledVector(air.uSunDir.value, 75);
    this.lamp.position.copy(com).add(t0.set(game.fwd.x * 5, 3.5, game.fwd.z * 5));

    fwd.set(game.fwd.x, 0, game.fwd.z);
    set.outside.update(
      cam.position,
      fwd,
      game.lean,
      heave,
      9 + (gait.every ? 22 * Math.exp(-game.sinceStep) : -9),
      dt,
      this.eye.calm,
    );
    this.tide(game, dt);
    this.placeGiant(game, dt);

    const [r, l] = this.hands;
    r.copy(com).add(t0.set(game.right.x * 0.35, 1.2, game.right.z * 0.35));
    l.copy(com).add(t0.set(-game.right.x * 0.35, 1.2, -game.right.z * 0.35));
    set.effects.update(
      time,
      dt,
      cam,
      this.hands,
      game.mode === "air" ? Math.max(0, game.flow - 0.25) : 0,
      game.wind.y,
    );
    if (game.target && game.mode === "air") {
      game.handhold(v0, game.target, game.p);
      set.effects.aim(
        v0,
        Math.max(0, Math.hypot(v0.x - com.x, v0.y - com.y, v0.z - com.z) - TUNING.arm),
        cam,
        dt,
      );
    } else set.effects.aim(null, 0, cam, dt);
    if (!this.quality.shadow) {
      const g = path.lineAt(game.s) + set.world.groundAt(game.s, path.across(game.p, game.s));
      set.effects.shade(com.x, g + 0.4, com.z, 0.45);
    } else set.effects.shade(0, -999, 0, 0);
    if (this.ghost && this.ghostApe) this.showGhost(game, dt);

    this.renderer.info.reset();
    this.renderer.render(this.scene, cam);
    this.numbers.calls = this.renderer.info.render.calls;
    this.numbers.triangles = this.renderer.info.render.triangles;
    this.numbers.texture = this.assets.bytes;
    this.on.onFrame(game);
  }

  /** The sea comes up as it wades in, and drains off after. */
  private tide(game: Game, dt: number) {
    const { outside } = this.set!;
    const { moments } = game.course;
    const inAt = moments.find((m) => m.what === "sea")?.s;
    if (inAt === undefined) return;
    const outAt = moments.find((m) => m.what === "shake")?.s ?? 1e9;
    const line = game.course.path.lineAt(game.s);
    const wet = game.s > inAt - 40 && game.s < outAt;
    const want = wet ? line - 11.6 : line - 190;
    if (outside.seaLevel < -900) outside.seaLevel = line - 190;
    outside.seaLevel += (want - outside.seaLevel) * (1 - Math.exp(-dt * (wet ? 0.75 : 0.5)));
  }

  private placeGiant(game: Game, dt: number) {
    const { giant, id } = this.set!;
    if (!giant) return;
    const [from, to, high] = ON[id] ?? ON.spine;
    const x = from + (to - from) * Math.min(1, game.s / game.course.end);
    const big = BIG[id] ?? 50;
    this.stride = (this.stride + (game.gait.every ? dt / (game.gait.every * 2) : 0)) % 1;
    giant.walk(this.stride, game.gait.every ? 1 : 0.1, this.time);
    // It walks toward -z, whichever way the path on its back winds.
    giant.group.rotation.set(0, Math.PI / 2, 0);
    giant.group.position.set(
      game.p.x,
      game.course.path.lineAt(game.s) - 30 - high * big,
      game.p.z + x * big,
    );
  }
  private stride = 0;
  private home = 0;

  private showFamily(dt: number) {
    const { family, course } = this.set!;
    if (!family.length || !this.game) return;
    const last = course.holds[course.holds.length - 1];
    const near = this.game.s > course.end - 95;
    family.forEach((f, i) => {
      f.visible = near;
      if (!near) return;
      const k = [0.16, 0.84, 0.66][i];
      course.path.place(v0, last.s + 8, (k - 0.5) * 9, last.h + (i === 2 ? 0.1 : 0));
      t0.set(v0.x, v0.y, v0.z);
      t1.set(-this.game!.fwd.x, 0, -this.game!.fwd.z);
      f.rest(
        t0,
        t1,
        this.game!.s > course.end - 40 || i === 2 ? "cheer" : "sit",
        this.time,
        dt,
        i * 2.1,
        com,
      );
    });
  }

  private ghostWas = new THREE.Vector3();
  private showGhost(game: Game, dt: number) {
    const g = this.ghostApe!;
    const there = this.ghost!(game.clock, v0);
    g.visible = there;
    if (!there) return;
    t0.set(v0.x, v0.y, v0.z);
    // Too close to you, it would only be in the way.
    if (t0.distanceTo(com) < 4) g.visible = false;
    t1.copy(t0).sub(this.ghostWas);
    this.ghostWas.copy(t0);
    if (t1.lengthSq() < 1e-5) t1.set(game.fwd.x, 0, game.fwd.z);
    g.rest(t0.add(t2.set(0, -0.6, 0)), t1.setY(0).normalize(), "cheer", 1, dt, 0);
  }

  private turnAround = 0;
  private around(game: Game, dt: number) {
    this.turnAround += dt;
    const cam = this.eye.camera;
    const a = this.turnAround * (this.eye.calm ? 0.04 : 0.1) + (this.view === "family" ? 2.6 : 0.5);
    const { path } = game.course;
    const last = game.course.holds[game.course.holds.length - 1];
    if (this.view === "family") path.place(v0, last.s + 6, 0, last.h + 0.6);
    else {
      v0.x = game.p.x;
      v0.y = game.p.y + 0.3;
      v0.z = game.p.z;
    }
    const tall = cam.aspect < 0.9 ? 1.5 : 1;
    const yaw = path.yawAt(game.s);
    const swing = Math.sin(a) * 0.75 + (this.view === "family" ? Math.PI : 0.15);
    const d = (this.view === "family" ? 11 : 8.5) * tall;
    cam.position.set(
      v0.x + Math.sin(yaw + swing) * d,
      v0.y + 1 + (this.view === "family" ? 1.6 : 0),
      v0.z - Math.cos(yaw + swing) * d,
    );
    cam.lookAt(v0.x, v0.y + (tall > 1 ? 1.4 : 0.6), v0.z);
    if (cam.fov !== 48) {
      cam.fov = 48;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
  }

  /** Two seconds of slow frames in a row, and it draws less. */
  private measure(real: number) {
    if (!this.auto || real <= 0 || real > 0.24) return;
    this.slow.push(real);
    if (this.slow.length < 120) return;
    const mid = [...this.slow].sort((a, b) => a - b)[60];
    this.slow = [];
    if (mid > 1 / 40 && this.level !== "low") {
      const next: Level = this.level === "high" ? "medium" : "low";
      this.setLevel(next);
      this.on.onLevel(next);
    }
  }

  dispose() {
    this.gone = true;
    cancelAnimationFrame(this.raf);
    this.watch.disconnect();
    this.close();
    this.ape?.dispose();
    this.ghostApe?.dispose();
    this.env?.dispose();
    this.pmrem.dispose();
    this.assets.dispose();
    this.sun.shadow.map?.dispose();
    const c = this.renderer.domElement;
    c.removeEventListener("webglcontextlost", this.lost);
    c.removeEventListener("webglcontextrestored", this.found);
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    c.remove();
  }
}
const com = new THREE.Vector3();
const fwd = new THREE.Vector3();
const [t0, t1, t2] = [0, 1, 2].map(() => new THREE.Vector3());
const v0 = vec();
