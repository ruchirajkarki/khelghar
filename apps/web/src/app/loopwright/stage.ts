/**
 * The scene: steps the ride at a fixed pace, draws it, and moves the camera.
 * It knows no rules beyond what the ride tells it.
 */
import {
  type Course,
  DS,
  DT,
  FLAG,
  lay,
  newHead,
  PEOPLE,
  type PlaceId,
  Replay,
  type Ride,
  type RideEvent,
  speedAt,
  type Track,
  type Want,
} from "@khelghar/loopwright";
import * as THREE from "three";
import { Assets, type ModelSet, type Weight } from "./assets";
import { Air, Puffs, Rain, Sea, Sparks } from "./effects";
import { LOOKS, type Look } from "./looks";
import type { Feelings } from "./person";
import { LEVELS, type Level, QUALITY, type Quality } from "./quality";
import { Rails } from "./rails";
import { Scenery, type Weights } from "./scenery";
import type { Sounds } from "./sounds";
import { type SurfaceShared, shared, surfaceMaterial } from "./surface";
import { LAYER_TRAIN, setOn, Train } from "./train";

export interface Options {
  calm: boolean;
  /** Steady horizon, less roll and shake, wider view. */
  comfort: boolean;
  level: Level;
}

export type Seat = "front" | "behind" | "outside" | "trackside" | number;

export interface Hooks {
  onEvent(e: RideEvent): void;
  /** Every frame, for the few things drawn over the scene. */
  onFrame(): void;
  onLevel(level: Level): void;
  onReplayEnd(): void;
  onLost(): void;
}

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const damp = (a: number, b: number, k: number, dt: number) => b + (a - b) * Math.exp(-k * dt);

interface Flying {
  o: THREE.Object3D;
  v: THREE.Vector3;
  spin: THREE.Vector3;
  t: number;
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly input = { x: 0, y: 0, twist: false };
  /** What someone aboard is asking for, and how close the rails' end is (0 fine, 1 now). */
  craving: Want | null = null;
  danger = 0;
  slow = false;
  /** Ready to be ridden. */
  ready = false;
  seat: Seat = "front";
  orbit = { x: 0.7, y: 0.3, zoom: 1 };
  stats = { calls: 0, triangles: 0, mirrorCalls: 0, step: 0, textures: 0 };
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(70, 1, 0.12, 1400);
  private eyes = new THREE.PerspectiveCamera(13, 1.96, 0.5, 60);
  private sun = new THREE.DirectionalLight("#fff", 3);
  private assets: Assets;
  private air = new Air();
  private sea: Sea;
  private puffs: Puffs | null = null;
  private sparks: Sparks;
  private rain: Rain;
  private u: SurfaceShared = shared();
  private skin!: THREE.Material;
  private land!: THREE.Material;
  private common: ModelSet | null = null;
  private rails: Rails | null = null;
  private train: Train | null = null;
  private scenery: Scenery | null = null;
  /** The car's own lamp, for dark places. */
  private lamp = new THREE.PointLight("#ffd49a", 0, 46, 1.6);
  private glass: THREE.WebGLRenderTarget;
  private beads: THREE.InstancedMesh | null = null;
  private look: Look = LOOKS.seaside;
  private place: PlaceId | "" = "";
  private q: Quality;
  private opts: Options;
  private ride: Ride | null = null;
  private replay: Replay | null = null;
  private course: Course | null = null;
  private frame = 0;
  private raf = 0;
  private last = 0;
  private left = 0;
  private now = 0;
  private paused = false;
  private gone = false;
  private slowFor = 0;
  private opening = 0;
  private quat = new THREE.Quaternion();
  private eye = V();
  private fresh = true;
  private jolt = 0;
  private lift = 0;
  private fov = 70;
  private feel: Feelings = {
    up: 1,
    side: 0,
    ahead: 0,
    speed: 0,
    drop: 0,
    over: false,
    calm: false,
  };
  private wasV = 0;
  private hats: Flying[] = [];
  private asked = 0;
  private ventAt = 0;
  private flash = 0;
  private bolt = 4;
  private launch = -1;
  private post: { at: THREE.Vector3; until: number } | null = null;
  private ghost = newHead(0, 0, 0, 0, 0, 0);
  private resizer: ResizeObserver;
  private debug: boolean;

  constructor(
    private host: HTMLElement,
    private sounds: Sounds,
    opts: Options,
    private hooks: Hooks,
  ) {
    this.opts = opts;
    this.q = QUALITY[opts.level];
    this.debug = new URLSearchParams(window.location.search).has("measure");
    this.renderer = new THREE.WebGLRenderer({
      antialias: opts.level !== "low",
      powerPreference: "high-performance",
    });
    const r = this.renderer;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.info.autoReset = false;
    const el = r.domElement;
    el.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none";
    host.appendChild(el);
    el.addEventListener("webglcontextlost", this.lost);
    el.addEventListener("webglcontextrestored", this.found);
    this.assets = new Assets(r);
    this.sea = new Sea(this.air);
    this.sparks = new Sparks(this.air);
    this.rain = new Rain(this.air);
    this.scene.add(
      this.air.dome,
      this.sea.mesh,
      this.sparks.mesh,
      this.rain.mesh,
      this.sun,
      this.sun.target,
    );
    this.scene.fog = new THREE.FogExp2("#fff", 0.002);
    this.sun.layers.enable(LAYER_TRAIN);
    this.lamp.layers.enable(LAYER_TRAIN);
    this.scene.add(this.lamp);
    this.air.dome.layers.enable(LAYER_TRAIN);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -46;
    cam.right = cam.top = 46;
    cam.near = 1;
    cam.far = 190;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.06;
    this.eyes.layers.set(LAYER_TRAIN);
    this.glass = new THREE.WebGLRenderTarget(this.q.mirror, this.q.mirror / 2, {
      samples: opts.level === "low" ? 0 : 2,
    });
    this.glass.texture.wrapS = THREE.RepeatWrapping;
    this.glass.texture.repeat.x = -1;
    this.applyQuality();
    this.resizer = new ResizeObserver(() => this.resize());
    this.resizer.observe(host);
    document.addEventListener("visibilitychange", this.hidden);
    this.raf = requestAnimationFrame(this.tick);
  }

  // --- Setting up -------------------------------------------------------------------

  private lost = (e: Event) => {
    e.preventDefault();
    this.paused = true;
  };
  private found = () => {
    // Three.js uploads everything again by itself; the light from the sky must be made again.
    this.paused = false;
    this.last = 0;
    if (this.place) void this.relight();
    this.hooks.onLost();
  };
  private hidden = () => {
    this.last = 0;
    this.sounds.pause(document.hidden || this.paused);
  };

  private applyQuality() {
    const { q, renderer: r } = this;
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.ratio));
    this.sun.castShadow = q.shadow > 0;
    if (this.sun.shadow.mapSize.x !== q.shadow) {
      this.sun.shadow.mapSize.set(q.shadow, q.shadow);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.glass.setSize(q.mirror, q.mirror / 2);
    this.scenery?.setQuality(q);
    for (const p of this.train?.people ?? []) p.person.setShadow(q.shade);
    if (this.puffs) this.puffs.room = q.clouds;
    this.resize();
  }

  /** Change how much is drawn. Surfaces and models of another weight come with the next place. */
  setLevel(level: Level) {
    this.opts.level = level;
    this.q = QUALITY[level];
    this.applyQuality();
  }

  setComfort(on: boolean) {
    this.opts.comfort = on;
  }

  private resize() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private async relight() {
    const sky = await this.assets.image(`sky-${this.place}`);
    if (this.gone) return;
    this.scene.environment = this.air.set(this.look, sky, this.renderer);
  }

  /** Things every place needs. */
  private async basics() {
    if (this.common) return;
    const relief = this.opts.level !== "low";
    const [common, cab, surf, clouds] = await Promise.all([
      this.assets.models("common", this.opts.level === "high" ? "" : "-mid"),
      this.assets.models("cab"),
      this.assets.surfaces(256),
      this.assets.image("clouds"),
    ]);
    if (this.gone || this.common) return;
    this.u.uSurf.value = surf.colour;
    this.u.uRelief.value = surf.relief;
    this.skin = surfaceMaterial(this.u, "plain", relief);
    this.land = surfaceMaterial(this.u, "ground", relief);
    for (const [name, g] of cab) common.set(name, g);
    this.common = common;
    this.rails = new Rails(common, this.u, this.skin, relief);
    this.train = new Train(common, this.skin, this.assets, { shadow: this.q.shade });
    this.train.glass.material.map = this.glass.texture;
    this.train.glass.material.needsUpdate = true;
    this.scene.add(this.rails.group, this.train.group, this.train.mirror);
    this.puffs = new Puffs(this.air, clouds, this.q.clouds);
    this.scene.add(this.puffs.mesh);
    const bead = new THREE.SphereGeometry(0.21, 8, 6);
    this.beads = new THREE.InstancedMesh(
      bead,
      new THREE.MeshBasicMaterial({
        color: "#ffd27a",
        transparent: true,
        opacity: 0.9,
        fog: false,
      }),
      26,
    );
    this.beads.count = 0;
    this.beads.frustumCulled = false;
    this.beads.setColorAt(0, new THREE.Color());
    this.scene.add(this.beads);
    void this.sharpen();
  }

  /** The small surfaces are enough to start with; the fine ones follow while you ride. */
  private async sharpen() {
    if (this.q.surfaces === 256) return;
    try {
      const fine = await this.assets.surfaces(512);
      if (this.gone) return;
      this.u.uSurf.value = fine.colour;
      this.u.uRelief.value = fine.relief;
      this.assets.dropPicture("surfaces-256-colour");
      this.assets.dropPicture("surfaces-256-relief");
    } catch {
      // The small ones will do.
    }
  }

  /** Build a place. Gives false if something else was asked for meanwhile. */
  async open(course: Course): Promise<boolean> {
    const turn = ++this.opening;
    this.ready = false;
    const id = course.place.id;
    const look = LOOKS[id];
    await this.basics();
    const get = (w: Weight) => Promise.all(look.sets.map((s) => this.assets.models(s, w)));
    const [mid, far, full, sky] = await Promise.all([
      get("-mid"),
      get("-far"),
      this.opts.level === "high" ? get("") : null,
      this.assets.image(`sky-${id}`),
    ]);
    if (this.gone || turn !== this.opening || !this.common) return false;
    if (this.course !== course || !this.scenery) {
      this.scenery?.dispose();
      if (this.place && this.place !== id) {
        this.assets.dropModels(
          (k) => k.startsWith("common") || k === "cab" || look.sets.some((s) => k.startsWith(s)),
        );
        this.assets.dropPicture(`sky-${this.place}`);
      }
      this.scenery = new Scenery(
        course,
        { full, mid, far, common: this.common } as Weights,
        this.skin,
        this.land,
        this.q,
      );
      this.scene.add(this.scenery.group);
    }
    this.course = course;
    this.look = look;
    this.place = id;
    this.scene.environment = this.air.set(look, sky, this.renderer);
    this.scene.environmentIntensity = look.skyLight;
    (this.scene.fog as THREE.FogExp2).color.set(look.haze);
    (this.scene.fog as THREE.FogExp2).density = look.thick;
    this.renderer.toneMappingExposure = look.exposure;
    this.sun.color.set(look.sun);
    this.sun.intensity = look.sunPower;
    this.u.uLamps.value = look.lamps;
    this.lamp.intensity = look.lamps > 0.8 ? 9 * look.lamps : 0;
    const { water } = course.place;
    this.sea.mesh.visible = water !== null;
    if (water !== null)
      this.sea.set(
        id === "clouds" ? 0 : water - 0.35,
        id === "storm" ? 1 : 0,
        id === "clouds",
        id === "homecoming",
      );
    this.rain.mesh.visible = id === "storm";
    this.puffs?.clear();
    this.puffs?.light(new THREE.Color(look.haze).multiplyScalar(id === "clouds" ? 0.75 : 0.9));
    for (const b of this.scenery.banks) {
      for (let k = 0; k < 3; k++) {
        const a = k * 2.1 + b.x;
        this.puffs?.add({
          x: b.x + Math.cos(a) * b.r * 0.7,
          y: b.y + (k % 2) * 7 - 3,
          z: b.z + Math.sin(a) * b.r * 0.7,
          size: b.r * (0.6 + 0.2 * k),
          tile: (b.tile + k) % 6,
          alpha: 0.95,
          fixed: true,
        });
      }
    }
    if (id === "clouds")
      for (let s = 130; s < course.length - 60; s += 37) {
        // Low humps right under the rails, to skim.
        const w = course.world(s, Math.sin(s) * 26);
        this.puffs?.add({
          x: w.x,
          y: -5,
          z: w.z,
          size: 17,
          tile: Math.floor(s) % 6,
          alpha: 0.9,
          fixed: true,
        });
      }
    this.sparks.clear();
    this.launch = -1;
    if (this.scenery.rocket) this.scenery.rocket.position.y = 1.4;
    this.rails?.reset(look.rails, look.posts, this.opts.calm);
    this.ready = true;
    this.fresh = true;
    return true;
  }

  /** Sit people down and hand over the ride. */
  async begin(ride: Ride) {
    await this.train?.seat(
      ride.riders.map((r) => r.who),
      ride.cars,
    );
    if (this.gone) return;
    this.replay = null;
    this.ride = ride;
    this.seat = "front";
    this.input.x = this.input.y = 0;
    this.input.twist = false;
    this.rails?.reset(this.look.rails, this.look.posts, this.opts.calm);
    this.launch = -1;
    if (this.scenery?.rocket) this.scenery.rocket.position.y = 1.4;
    this.asked = 0;
    this.fresh = true;
    this.left = 0;
    this.wasV = ride.v;
  }

  /** Ride a finished coaster again. */
  async again(course: Course, track: Track, cars: number, who: number[]) {
    await this.train?.seat(who, cars);
    if (this.gone) return;
    this.ride = null;
    this.replay = new Replay(course, track, cars);
    this.rails?.reset(this.look.rails, this.look.posts, true);
    this.launch = -1;
    if (this.scenery?.rocket) this.scenery.rocket.position.y = 1.4;
    this.fresh = true;
    this.post = null;
    this.left = 0;
    this.wasV = this.replay.v;
  }

  stop() {
    this.ride = null;
    this.replay = null;
    this.craving = null;
  }

  pause(on: boolean) {
    this.paused = on;
    this.last = 0;
    this.sounds.pause(on || document.hidden);
  }

  // --- Every frame ---------------------------------------------------------------------

  private tick = (t: number) => {
    if (this.gone) return;
    this.raf = requestAnimationFrame(this.tick);
    if (document.hidden || this.paused) return;
    const ms = this.last ? t - this.last : 16;
    this.last = t;
    // A slow frame slows the ride down a little rather than jumping it ahead.
    const dt = Math.min(0.09, ms / 1000);
    this.pace(ms);
    this.advance(dt);
    this.draw(dt);
    this.hooks.onFrame();
  };

  /** Draw less if frames are slow for a while. */
  private pace(ms: number) {
    if (!this.ready || ms > 400) return;
    this.slowFor = ms > 27 ? this.slowFor + ms : Math.max(0, this.slowFor - ms * 0.6);
    if (this.slowFor > 3500 && !this.debug) {
      this.slowFor = -4000;
      const i = LEVELS.indexOf(this.opts.level);
      if (i > 0) {
        this.setLevel(LEVELS[i - 1]);
        this.hooks.onLevel(this.opts.level);
      } else if (this.renderer.getPixelRatio() > 0.7) {
        this.renderer.setPixelRatio(this.renderer.getPixelRatio() * 0.82);
        this.resize();
      }
    }
  }

  private advance(dt: number) {
    this.now += dt;
    this.u.uTime.value = this.now;
    this.air.uniforms.uTime.value = this.now;
    const { ride, replay } = this;
    this.left += dt;
    const t0 = performance.now();
    let steps = 0;
    while (this.left >= DT && steps < 7) {
      this.left -= DT;
      steps++;
      if (ride) {
        ride.step(this.input);
        this.input.twist = false;
        for (const e of ride.events) this.happened(e, ride);
        ride.events.length = 0;
      } else if (replay) {
        const was = replay.done;
        replay.step();
        if (replay.done && !was) this.hooks.onReplayEnd();
      }
    }
    if (steps) this.stats.step = damp(this.stats.step, (performance.now() - t0) / steps, 0.4, 0.1);
    this.moods(dt);
  }

  private moods(dt: number) {
    const it = this.ride ?? this.replay;
    const { train, feel: f } = this;
    if (!it || !train) return;
    const { track } = it;
    const i = Math.min(track.n - 1, Math.floor(it.d / DS));
    const flying = this.ride?.phase === "failing" && this.ride.why !== "rollback";
    f.up = flying ? 0 : damp(f.up, Math.max(-2, Math.min(6, it.g)), 14, dt);
    const rx = track.fy[i] * track.uz[i] - track.fz[i] * track.uy[i];
    const ry = track.fz[i] * track.ux[i] - track.fx[i] * track.uz[i];
    const rz = track.fx[i] * track.uy[i] - track.fy[i] * track.ux[i];
    const side =
      ((track.kx[i] * rx + track.ky[i] * ry + track.kz[i] * rz) * it.v * it.v) / 9.81 + ry;
    f.side = damp(f.side, Math.max(-2, Math.min(2, side)), 10, dt);
    f.ahead = damp(
      f.ahead,
      Math.max(-2, Math.min(2, (it.v - this.wasV) / Math.max(dt, 0.005) / 9.81)),
      6,
      dt,
    );
    this.wasV = it.v;
    f.speed = it.v;
    f.drop = damp(f.drop, Math.max(0, -track.fy[i]) * Math.min(1, it.v / 18), 6, dt);
    f.over = track.uy[i] < 0.1;
    f.calm = this.opts.calm;
    const { ride } = this;
    this.craving = null;
    if (ride) {
      let most = 13;
      for (const p of train.people) {
        const r = ride.riders.find((q) => q.who === p.who);
        if (!r) continue;
        p.person.joy = damp(p.person.joy, r.joy / 100, 2, dt);
        p.person.bored = r.joy < 45 && ride.chain === 0 && ride.time > 8 ? 1 : 0;
        p.person.craving = null;
        if (r.wait > most && r.joy < 88 && ride.phase === "ride" && !ride.homing) {
          most = r.wait;
          this.asked = p.who;
          this.craving = PEOPLE[p.who].want;
        }
      }
      if (this.craving)
        for (const p of train.people) if (p.who === this.asked) p.person.craving = this.craving;
      this.danger = ride.docked ? 0 : Math.max(0, Math.min(1, 1 - (ride.lead - 6) / 16));
    } else for (const p of train.people) p.person.joy = 0.9;
    train.feel(f, dt);
    // Hats go when it gets rough.
    if (!this.opts.calm && it.v > 24 && (f.up < -0.6 || it.v > 33))
      for (const p of train.people)
        if (Math.random() < dt * 0.5 && p.person.loseHat())
          this.throwHat(p.person.hat, it.v, track, i);
  }

  private throwHat(hat: THREE.Object3D, v: number, track: Track, i: number) {
    if (this.hats.length > 5) return;
    const o = hat.clone();
    o.visible = true;
    o.traverse((c) => c.layers.set(0));
    hat.updateWorldMatrix(true, false);
    hat.matrixWorld.decompose(o.position, o.quaternion, o.scale);
    this.scene.add(o);
    this.hats.push({
      o,
      v: V(track.fx[i] * v * 0.55, track.fy[i] * v * 0.5 + 4, track.fz[i] * v * 0.55),
      spin: V(4 + Math.random() * 5, Math.random() * 6, 3),
      t: 0,
    });
    this.sounds.hat();
  }

  private cheer(what: Want | null, long: number) {
    for (const p of this.train?.people ?? []) {
      const mine = PEOPLE[p.who].want === what;
      p.person.cheer = Math.max(
        p.person.cheer,
        mine ? long * 1.5 : p.person.joy > 0.5 ? long * 0.7 : 0,
      );
    }
  }

  private happened(e: RideEvent, ride: Ride) {
    const { track } = ride;
    const i = Math.min(track.n - 1, Math.floor(ride.d / DS));
    const at = V(track.x[i], track.y[i], track.z[i]);
    switch (e.k) {
      case "thrill": {
        const want: Partial<Record<typeof e.what, Want>> = {
          loop: "over",
          twist: "over",
          air: "air",
          jump: "air",
          near: "close",
          through: "close",
          fast: "fast",
          drop: "drop",
          low: "low",
        };
        this.cheer(want[e.what] ?? null, 1.1 + e.size * 0.5);
        this.sounds.thrill(e.what, e.size, ride.riders.length);
        if (e.what === "hoop")
          this.burst(
            at,
            36,
            9,
            [
              [1, 0.7, 0.2],
              [1, 0.3, 0.2],
              [0.4, 0.9, 1],
            ],
            1.1,
            0.2,
            true,
          );
        if (e.what === "low" && track.base[i] <= (this.course?.place.water ?? -99) + 0.1)
          this.spray(track, i, 26);
        break;
      }
      case "snag":
        this.jolt = 1;
        this.burst(
          V(e.x, e.y, e.z),
          90,
          14,
          [
            [1, 0.75, 0.3],
            [1, 0.45, 0.12],
          ],
          0.9,
          0.16,
        );
        for (let k = 0; k < 4; k++)
          this.puffs?.add({
            x: e.x,
            y: e.y,
            z: e.z,
            vx: (Math.random() - 0.5) * 5,
            vy: 2 + Math.random() * 2,
            vz: (Math.random() - 0.5) * 5,
            size: 1.4,
            grow: 3,
            life: 1.1,
            alpha: 0.5,
            tile: 6 + (k % 2),
            roll: Math.random() * 6,
          });
        for (const p of this.train?.people ?? []) p.person.shock = 0.7;
        this.sounds.snag();
        break;
      case "gate":
        this.sounds.gate();
        this.jolt = Math.max(this.jolt, 0.25);
        this.burst(
          at,
          50,
          12,
          [
            [1, 0.8, 0.35],
            [1, 0.95, 0.7],
          ],
          0.7,
          0.16,
        );
        for (const p of this.train?.people ?? []) p.person.putHatOn();
        if (this.place === "launchpad" && e.i === 2) this.launch = 0;
        break;
      case "board":
        this.sounds.board();
        this.cheer(null, 1.6);
        void this.train?.seat(
          ride.riders.map((r) => r.who),
          ride.cars,
        );
        break;
      case "leap":
        this.sounds.leap(ride.riders.length);
        this.cheer("air", 1.6);
        break;
      case "land":
        this.jolt = 0.8;
        this.sounds.land();
        this.burst(at, 60, 9, [[1, 0.75, 0.3]], 0.6, 0.14);
        break;
      case "drive":
        this.sounds.chain();
        break;
      case "black":
        for (const p of this.train?.people ?? []) p.person.out = 1.8;
        break;
      case "fail":
        this.sounds.fail(e.why, ride.riders.length);
        for (const p of this.train?.people ?? []) p.person.shock = 1.5;
        if (e.why !== "rollback" && !this.opts.calm)
          for (const p of this.train?.people ?? [])
            if (p.person.loseHat()) this.throwHat(p.person.hat, ride.v, track, i);
        break;
      case "restart":
        this.fresh = true;
        this.sounds.restart();
        for (const p of this.train?.people ?? []) p.person.putHatOn();
        break;
      case "done":
        this.sounds.done();
        this.cheer(null, 4);
        if (this.place === "homecoming") this.party = 40;
        break;
      default:
    }
    this.hooks.onEvent(e);
  }

  private party = 0;
  private laid = 0;
  private hooted = false;

  private burst(
    at: THREE.Vector3,
    n: number,
    v: number,
    cols: [number, number, number][],
    life: number,
    size: number,
    slow = false,
  ) {
    const k = Math.round((n * this.q.sparks) / 300) + 4;
    for (let i = 0; i < k; i++) {
      const a = Math.random() * 6.283;
      const y = Math.random() * 2 - 1;
      const r = Math.sqrt(1 - y * y) * v * (0.5 + Math.random() * 0.6);
      const c = cols[i % cols.length];
      this.sparks.add(
        at.x,
        at.y,
        at.z,
        Math.cos(a) * r,
        y * v * 0.8 + 1.5,
        Math.sin(a) * r,
        life * (0.5 + Math.random() * 0.7),
        size,
        c[0],
        c[1],
        c[2],
        slow,
      );
    }
  }

  private spray(track: Track, i: number, n: number) {
    const water = this.course?.place.water ?? 0;
    for (let k = 0; k < Math.min(n, 12); k++) {
      const s = k % 2 ? 1 : -1;
      const rx = -track.fz[i] * s;
      const rz = track.fx[i] * s;
      this.puffs?.add({
        x: track.x[i] + rx * 1.4,
        y: water + 0.2,
        z: track.z[i] + rz * 1.4,
        vx: rx * (3 + Math.random() * 4) + track.fx[i] * 9,
        vy: 3 + Math.random() * 4,
        vz: rz * (3 + Math.random() * 4) + track.fz[i] * 9,
        size: 0.7,
        grow: 3.6,
        life: 0.8 + Math.random() * 0.4,
        alpha: 0.55,
        tile: 6 + (k % 2),
        roll: Math.random() * 6,
      });
    }
  }

  /** Smoke, steam, spouts and engines. */
  private vents(dt: number) {
    const { scenery, puffs } = this;
    if (!scenery || !puffs) return;
    this.ventAt += dt;
    if (this.ventAt < 0.11) return;
    this.ventAt = 0;
    const eye = this.camera.position;
    for (const v of scenery.vents) {
      const p = v.from ? v.from.position : v;
      if (v.from && !v.from.visible) continue;
      const far = Math.hypot(p.x - eye.x, p.z - eye.z);
      if (far > (v.kind === "rocket" ? 500 : 260)) continue;
      const j = () => Math.random() - 0.5;
      if (v.kind === "spout") {
        for (let k = 0; k < 2; k++) {
          const y = Math.random() * 60;
          const a = Math.random() * 6.28;
          const r = 1.6 + y * 0.055;
          puffs.add({
            x: v.x + Math.cos(a) * r,
            y,
            z: v.z + Math.sin(a) * r,
            vx: -Math.sin(a) * 9,
            vy: 9,
            vz: Math.cos(a) * 9,
            size: 3.2 + y * 0.07,
            grow: 1.5,
            life: 1.5,
            alpha: 0.6,
            tile: 6 + k,
            roll: a,
            spin: 2,
            r: 0.7,
            g: 0.78,
            b: 0.84,
          });
        }
      } else if (v.kind === "smoke") {
        if (Math.random() < 0.4)
          puffs.add({
            x: v.x + j(),
            y: v.y,
            z: v.z + j(),
            vx: 1.6 + j(),
            vy: 3.2,
            vz: 0.8,
            size: 2.2,
            grow: 1.3,
            life: 6,
            alpha: 0.42,
            tile: 6 + (Math.random() < 0.5 ? 1 : 0),
            roll: Math.random() * 6,
            spin: 0.2,
            r: 0.45,
            g: 0.43,
            b: 0.42,
          });
      } else if (v.kind === "steam") {
        const o = v.from;
        const h = o ? o.rotation.y : 0;
        // From the stack, five and a half metres ahead of the middle.
        const x = p.x - Math.sin(h) * (o ? 5.75 : 0);
        const z = p.z - Math.cos(h) * (o ? 5.75 : 0);
        puffs.add({
          x,
          y: p.y + (o ? 5.4 : 0),
          z,
          vx: j() * 2,
          vy: 6,
          vz: j() * 2,
          size: 0.9,
          grow: 2.6,
          life: 2.4,
          alpha: 0.75,
          tile: 6 + (Math.random() < 0.5 ? 1 : 0),
          roll: Math.random() * 6,
          spin: 0.4,
        });
      } else if (v.kind === "rocket" && this.launch >= 0) {
        for (let k = 0; k < 5; k++) {
          const a = Math.random() * 6.28;
          const low = p.y < 40;
          puffs.add({
            x: p.x + j() * 5,
            y: Math.max(1, p.y - 3),
            z: p.z + j() * 5,
            vx: Math.cos(a) * (low ? 22 : 5),
            vy: low ? 2 : -12,
            vz: Math.sin(a) * (low ? 22 : 5),
            size: 4.5,
            grow: 8,
            life: 3.6,
            alpha: 0.95,
            tile: 6 + (k % 2),
            roll: a,
            spin: 0.3,
            hot: k < 3 ? 0.9 : 0.2,
          });
        }
      } else if (v.kind === "rocket" && Math.random() < 0.5) {
        puffs.add({
          x: p.x + j() * 4,
          y: 24 + j() * 20,
          z: p.z + j() * 4,
          vx: 1.4,
          vy: -1.2,
          vz: 0.6,
          size: 1.4,
          grow: 1.6,
          life: 2.5,
          alpha: 0.35,
          tile: 7,
          roll: Math.random() * 6,
        });
      }
    }
  }

  private weather(dt: number) {
    // Lightning, the launch, and fireworks over the town.
    this.flash = Math.max(0, this.flash - dt * 5);
    if (this.place === "storm") {
      this.bolt -= dt;
      if (this.bolt < 0) {
        this.bolt = 5 + Math.random() * 9;
        this.flash = this.opts.calm ? 0.12 : 0.9;
        this.sounds.thunder(0.6 + Math.random() * 1.6);
      }
    }
    this.air.uniforms.uFlash.value = this.flash * this.flash;
    this.scene.environmentIntensity = this.look.skyLight * (1 + this.flash * 1.6);
    const rocket = this.scenery?.rocket;
    if (rocket && this.launch >= 0) {
      if (this.launch === 0) this.sounds.rocket();
      this.launch += dt;
      const t = Math.max(0, this.launch - 1.6);
      rocket.position.y = 1.4 + t * t * 2.1;
      if (t < 7)
        this.jolt = Math.max(
          this.jolt,
          this.opts.calm || this.opts.comfort ? 0 : 0.1 * (1 - t / 7),
        );
      rocket.visible = t < 26;
    }
    if (this.place === "homecoming") {
      this.party = Math.max(0, this.party - dt);
      const rate = this.party > 0 ? 2.4 : 0.42;
      if (Math.random() < rate * dt) {
        const it = this.ride ?? this.replay;
        const s =
          (it && this.course ? it.track.s[Math.min(it.track.n - 1, Math.floor(it.d / DS))] : 1500) +
          90 +
          Math.random() * 130;
        const w = this.course?.world(s, (Math.random() - 0.5) * 150);
        if (w) {
          const at = V(w.x, 58 + Math.random() * 40, w.z);
          const pick = (
            [
              [
                [1, 0.35, 0.25],
                [1, 0.8, 0.4],
              ],
              [
                [0.3, 0.9, 1],
                [0.9, 1, 1],
              ],
              [
                [1, 0.8, 0.25],
                [1, 1, 0.8],
              ],
              [
                [0.5, 1, 0.4],
                [1, 0.9, 0.5],
              ],
            ] as [number, number, number][][]
          )[Math.floor(Math.random() * 4)];
          this.burst(at, 190, 34, pick, 2.3, 0.95, true);
          this.sounds.firework(at.distanceTo(this.camera.position));
        }
      }
    }
    for (let i = this.hats.length - 1; i >= 0; i--) {
      const h = this.hats[i];
      h.t += dt;
      h.v.y -= 6 * dt;
      h.v.multiplyScalar(Math.exp(-1.3 * dt));
      h.o.position.addScaledVector(h.v, dt);
      h.o.rotation.x += h.spin.x * dt;
      h.o.rotation.y += h.spin.y * dt;
      h.o.rotation.z += h.spin.z * dt;
      if (h.t > 5) {
        h.o.removeFromParent();
        this.hats.splice(i, 1);
      }
    }
  }

  /** A string of lamps along where the rails are about to go. */
  private guide(ride: Ride) {
    const { beads, course } = this;
    if (!beads || !course) return;
    if (ride.docked || ride.phase !== "ride") {
      beads.count = 0;
      return;
    }
    const h = Object.assign(this.ghost, ride.head);
    const gap = course.gapAfter(h.s - (h.air ? 60 : 0));
    let v = ride.headSpeed();
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    let n = 0;
    let slow = false;
    const reach = gap && gap.s0 - h.s < 45 ? 26 : 11;
    for (let i = 0; i < reach; i++) {
      for (let k = 0; k < 2; k++) {
        const y0 = h.y;
        if (gap && !h.air && h.s >= gap.s0 && h.s < gap.s1) h.air = true;
        if (gap && h.air && h.s >= gap.s1) h.air = false;
        lay(h, this.input.x, this.input.y, v, course, 1, ride.help);
        v = speedAt(v, y0, h.y, 1);
      }
      if (v < 7) slow = true;
      const k = (1 - i / (reach + 4)) * (h.air ? 1.5 : 1);
      m.makeScale(k, k, k).setPosition(h.x, h.y, h.z);
      beads.setMatrixAt(n, m);
      const hit =
        course.clear(h.x + h.ux * 0.9, h.y + h.uy * 0.9, h.z + h.uz * 0.9, h.s) < 1.9 && !h.air;
      beads.setColorAt(n, c.set(hit || slow ? "#ff3b24" : h.air ? "#8fe6ff" : "#ffd27a"));
      n++;
      if (hit) break;
    }
    this.slow = slow;
    beads.count = n;
    beads.instanceMatrix.needsUpdate = true;
    if (beads.instanceColor) beads.instanceColor.needsUpdate = true;
    // The welders at work on the last piece.
    if (this.frame % 2 === 0 && !h.air) {
      const e = ride.head;
      const s = Math.random() < 0.5 ? 0.55 : -0.55;
      const rx = e.fy * e.uz - e.fz * e.uy;
      const rz = e.fx * e.uy - e.fy * e.ux;
      this.sparks.add(
        e.x + rx * s,
        e.y,
        e.z + rz * s,
        (Math.random() - 0.5) * 6 - e.fx * 5,
        Math.random() * 5,
        (Math.random() - 0.5) * 6 - e.fz * 5,
        0.5,
        0.13,
        1,
        0.8,
        0.4,
      );
    }
  }

  private draw(dt: number) {
    if (!this.ready || !this.course || !this.rails || !this.train) return;
    this.frame++;
    const it = this.ride ?? this.replay;
    const { train, rails, course, camera, q } = this;
    if (it) {
      const { track } = it;
      const i = Math.min(track.n - 1, Math.floor(it.d / DS));
      if (this.ride && track.n > this.laid + 7) this.sounds.lay();
      if (track.n > this.laid + 7 || track.n < this.laid) this.laid = track.n;
      rails.update(track, course, it.d, this.now, !this.ride);
      train.place(track, it.d);
      if (this.ride?.phase === "failing" && this.ride.why !== "rollback") this.tumble(this.ride);
      train.steer(this.input.x, this.input.y);
      this.lamp.position
        .set(0, 3.2, -6.5)
        .applyQuaternion(train.cars[0].quaternion)
        .add(train.cars[0].position);
      if (this.ride) this.guide(this.ride);
      else if (this.beads) this.beads.count = 0;
      // Water thrown up by the wheels.
      const wet =
        course.place.water !== null &&
        course.place.id !== "clouds" &&
        track.y[i] - course.place.water < 1.9 &&
        it.v > 9 &&
        !(track.flag[i] & FLAG.STATION);
      if (wet && this.frame % 3 === 0) this.spray(track, i, 4);
      if (course.place.id === "clouds" && track.y[i] < 5 && this.frame % 4 === 0)
        this.puffs?.add({
          x: track.x[i],
          y: track.y[i] - 1,
          z: track.z[i],
          vy: 2,
          size: 2,
          grow: 3,
          life: 1.4,
          alpha: 0.5,
          tile: 6,
          roll: Math.random() * 6,
        });
      this.sounds.ride(
        it.v,
        it.g,
        track.fy[i],
        (track.flag[i] & FLAG.AIR) !== 0,
        track.clear[i],
        track.y[i] - track.base[i],
        train.people.length,
        this.ride?.phase === "failing",
      );
    }
    if (it && this.place === "canyon") {
      const s = it.track.s[Math.min(it.track.n - 1, Math.floor(it.d / DS))];
      if (s > 640 && !this.hooted) this.sounds.whistle();
      this.hooted = s > 640;
    }
    this.vents(dt);
    this.weather(dt);
    this.film(dt);
    this.scenery?.update(
      camera.position,
      this.now,
      it ? it.track.s[Math.min(it.track.n - 1, Math.floor(it.d / DS))] : 0,
      dt,
    );
    this.sea.follow(camera.position);
    this.air.dome.position.copy(camera.position);
    this.puffs?.update(camera.position, dt, q.sight);
    this.sparks.update(this.renderer.domElement.height, camera.fov);
    // The shadow follows what matters, in whole texels so edges don't crawl.
    const focus = it ? train.cars[0].position : camera.position;
    const step = 92 / Math.max(1, q.shadow);
    this.sun.target.position.set(
      Math.round(focus.x / step) * step,
      Math.round(focus.y / step) * step,
      Math.round(focus.z / step) * step,
    );
    this.sun.position
      .copy(this.sun.target.position)
      .addScaledVector(this.air.uniforms.uSunTo.value, 95);

    const r = this.renderer;
    r.info.reset();
    const inMirror = it !== null && train.mirror.visible;
    if (inMirror && this.frame % q.mirrorEvery === 0) this.reflect();
    this.stats.mirrorCalls = r.info.render.calls;
    r.render(this.scene, camera);
    this.stats.calls = r.info.render.calls;
    this.stats.triangles = r.info.render.triangles;
    this.stats.textures = r.info.memory.textures;
  }

  /** Off the end: a short, silly flight. */
  private tumble(ride: Ride) {
    const { track, since: t } = ride;
    const cars = this.train?.cars ?? [];
    for (let i = 0; i < ride.cars; i++) {
      const d = ride.d + ride.v * t - 1.2 - i * 2.9;
      const over = Math.max(0, (d - track.end) / Math.max(ride.v, 5));
      setOn(cars[i], track, d);
      if (over > 0) {
        cars[i].position.y -= 4.9 * over * over;
        cars[i].rotateX(-over * 0.55);
        cars[i].rotateZ(over * (i % 2 ? 0.5 : -0.35));
      }
    }
  }

  /** What the mirror shows: the riders, from just ahead of them. */
  private reflect() {
    const { train, eyes, renderer: r } = this;
    if (!train) return;
    const car = train.cars[0];
    eyes.position.set(0, 2.25, -0.7).applyQuaternion(car.quaternion).add(car.position);
    // Aim between the nearest face and the furthest, so every row fits.
    const { people } = train;
    const look = V();
    const face = (seat: THREE.Object3D) =>
      seat
        .localToWorld(V(-seat.position.x, 0.72, 0))
        .sub(eyes.position)
        .normalize();
    if (people.length) look.add(face(people[0].seat)).add(face(people[people.length - 1].seat));
    else look.copy(train.cars[1].position).sub(eyes.position);
    eyes.up.set(0, 1, 0).applyQuaternion(car.quaternion);
    eyes.lookAt(look.normalize().add(eyes.position));
    eyes.fov = people.length <= 2 ? 13.5 : people.length <= 4 ? 15 : 16;
    eyes.updateProjectionMatrix();
    const { fog } = this.scene;
    this.scene.fog = null;
    const auto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    r.setRenderTarget(this.glass);
    r.render(this.scene, eyes);
    r.setRenderTarget(null);
    r.shadowMap.autoUpdate = auto;
    this.scene.fog = fog;
  }

  // --- The camera --------------------------------------------------------------------------

  private film(dt: number) {
    const { camera, train, course } = this;
    const it = this.ride ?? this.replay;
    if (!train || !course) return;
    const tall = camera.aspect < 0.8;
    this.jolt = Math.max(0, this.jolt - dt * 2.4);
    if (!it) {
      this.idle(dt);
      return;
    }
    train.group.visible = true;
    const { track } = it;
    const car = train.cars[0];
    const F = V(0, 0, -1).applyQuaternion(car.quaternion);
    const U = V(0, 1, 0).applyQuaternion(car.quaternion);
    const { comfort } = this.opts;
    let seat = this.ride ? (this.seat === "behind" ? "behind" : "front") : this.seat;
    if (typeof seat === "number" && !train.people[seat]) seat = "front";
    const inside = seat === "front" || typeof seat === "number";
    const flying = this.ride?.phase === "failing" && this.ride.why !== "rollback";
    train.mirror.visible = seat === "front" && !flying;
    const failing = this.ride?.phase === "failing";
    // Where to look: along the car, and at the rails being laid.
    const lead = Math.min(track.end - it.d, this.ride ? it.v * 1.15 + 6 : it.v * 0.8 + 5);
    const j = Math.max(0, Math.min(track.n - 1, Math.floor((it.d + Math.max(4, lead)) / DS)));
    const ahead = V(
      track.x[j] + track.ux[j] * 1.2,
      track.y[j] + track.uy[j] * 1.2,
      track.z[j] + track.uz[j] * 1.2,
    );
    const want = V();
    const look = V();
    const up = U.clone();
    let fov = tall ? 80 : 64;
    if (inside) {
      const n = typeof seat === "number" ? seat : -1;
      const o = n >= 0 ? train.cars[Math.min(3, 1 + Math.floor(n / 2))] : car;
      const side = n >= 0 ? train.people[n].seat.position.x : 0;
      // Over a crest the bow would hide the rails going down: rise in the seat and lean out to see them.
      const spot = ahead.clone().sub(car.position).applyQuaternion(car.quaternion.clone().invert());
      const under =
        n >= 0 ? 0 : Math.min(1, Math.max(0, (-spot.y / Math.max(5, -spot.z) - 0.12) * 1.7));
      this.lift = this.fresh ? under : damp(this.lift, under, 6, dt);
      want
        .set(side, (n >= 0 ? 1.5 : 1.78) + this.lift * 1.5, n >= 0 ? 0.12 : -0.2 - this.lift * 1.1)
        .applyQuaternion(o.quaternion)
        .add(o.position);
      const f2 = n >= 0 ? V(0, 0, -1).applyQuaternion(o.quaternion) : F;
      if (n >= 0) up.set(0, 1, 0).applyQuaternion(o.quaternion);
      look
        .copy(f2)
        .multiplyScalar(this.ride ? 0.55 : 0.8)
        .add(
          ahead
            .sub(want)
            .normalize()
            .multiplyScalar(this.ride ? 1 : 0.6),
        )
        .normalize();
      if (comfort) up.lerp(UP, U.y > -0.2 ? 0.8 : 0.25).normalize();
      else up.lerp(UP, U.y > 0.2 ? 0.22 : 0).normalize();
      if (failing) look.y -= 0.12;
      fov += comfort ? 8 : Math.min(14, Math.max(0, it.v - 14) * 0.65);
    } else if (seat === "behind") {
      const back = it.cars * 2.9 + (tall ? 7.5 : 6);
      const k = Math.max(0, Math.floor((it.d - back * 0.7) / DS));
      want
        .set(track.x[k], track.y[k], track.z[k])
        .addScaledVector(V(track.ux[k], track.uy[k], track.uz[k]), 4.6)
        .addScaledVector(V(track.fx[k], track.fy[k], track.fz[k]), -back * 0.3);
      look.copy(ahead).sub(want).normalize();
      up.lerp(UP, comfort ? 0.9 : 0.55).normalize();
      fov -= 6;
    } else if (seat === "trackside") {
      if (!this.post || it.d > this.post.until || this.fresh)
        this.post = this.stand(it.track, it.d, course);
      want.copy(this.post.at);
      look
        .copy(car.position)
        .add(V(0, 1, 0))
        .sub(want);
      const far = look.length();
      look.normalize();
      up.copy(UP);
      fov = Math.max(14, Math.min(60, (tall ? 1500 : 1150) / Math.max(12, far)));
    } else {
      // A bird flying alongside, turned by the player's thumb.
      const o = this.orbit;
      const mid = train.cars[Math.min(1, it.cars - 1)].position;
      const r = (tall ? 24 : 18) * o.zoom;
      const h = Math.atan2(F.x, -F.z) * 0;
      want
        .set(
          Math.sin(o.x + h) * Math.cos(o.y) * r,
          Math.sin(o.y) * r + 2,
          Math.cos(o.x + h) * Math.cos(o.y) * r,
        )
        .add(mid);
      want.y = Math.max(want.y, track.base[Math.min(track.n - 1, Math.floor(it.d / DS))] + 1.5);
      look
        .copy(mid)
        .add(V(0, 1.2, 0))
        .sub(want)
        .normalize();
      up.copy(UP);
      fov = 58;
    }
    const m = new THREE.Matrix4().lookAt(V(), look, up);
    const to = new THREE.Quaternion().setFromRotationMatrix(m);
    const cut = this.fresh || seat === "trackside";
    if (cut) {
      this.quat.copy(to);
      this.eye.copy(want);
    } else {
      this.quat.slerp(to, 1 - Math.exp(-(inside ? (comfort ? 6 : 10) : 7) * dt));
      if (inside) this.eye.copy(want);
      else this.eye.lerp(want, 1 - Math.exp(-9 * dt));
    }
    this.fov = this.fresh ? fov : damp(this.fov, fov, 4, dt);
    this.fresh = false;
    camera.position.copy(this.eye);
    camera.quaternion.copy(this.quat);
    // A rattle that grows with speed, and knocks.
    if (!this.opts.calm && !comfort && inside) {
      const t = this.now;
      const a = 0.0011 * Math.max(0, it.v - 8) + this.jolt * 0.09;
      const airborne = (track.flag[Math.min(track.n - 1, Math.floor(it.d / DS))] & FLAG.AIR) !== 0;
      const k = airborne ? 0.12 : 1;
      camera.position.addScaledVector(U, (Math.sin(t * 47) + Math.sin(t * 71 + 1)) * a * 0.5 * k);
      camera.rotateZ(Math.sin(t * 39) * a * 0.12 * k);
      camera.rotateX(Math.sin(t * 53 + 2) * a * 0.1 * k);
    }
    if (Math.abs(camera.fov - this.fov) > 0.02) {
      camera.fov = this.fov;
      camera.updateProjectionMatrix();
    }
    if (train.mirror.visible) {
      // The mirror keeps its place at the top of the view, and sways a little with the car.
      const half = Math.tan((camera.fov * Math.PI) / 360);
      const wide = half * camera.aspect;
      const far = Math.max(
        1.15,
        Math.min(2.3, 0.53 / (Math.min(wide, 0.62) * (tall ? 0.8 : 0.52))),
      );
      const sway = V(this.feel.side * -0.012, (1 - this.feel.up) * 0.008, 0);
      const y = half * far - 0.42 - (tall ? 0.2 * far * half : 0.04);
      train.mirror.position
        .set(sway.x, y + sway.y, -far)
        .applyQuaternion(camera.quaternion)
        .add(camera.position);
      train.mirror.quaternion.copy(camera.quaternion);
      train.mirror.rotateX(-0.1);
    }
  }

  /** A spot beside the rails some way ahead, with a clear view. */
  private stand(track: Track, d: number, course: Course) {
    const a = Math.min(track.n - 2, Math.floor((d + 45 + Math.random() * 25) / DS));
    let best = V(track.x[a], track.y[a] + 5, track.z[a]);
    let score = -1;
    for (let k = 0; k < 14; k++) {
      const w = course.world(
        track.s[a] + (Math.random() - 0.5) * 30,
        track.l[a] + (k % 2 ? 1 : -1) * (7 + Math.random() * 12),
      );
      const y = Math.max(track.base[a] + 1.7, track.y[a] + (Math.random() * 14 - 7));
      const room = course.clear(w.x, y, w.z, track.s[a]);
      let rails = 99;
      for (let i = Math.max(0, a - 120); i < Math.min(track.n, a + 120); i += 4)
        rails = Math.min(rails, Math.hypot(track.x[i] - w.x, track.y[i] - y, track.z[i] - w.z));
      const s = Math.min(room, 5) + Math.min(rails, 8);
      if (s > score) {
        score = s;
        best = V(w.x, y, w.z);
      }
    }
    return { at: best, until: d + 105 };
  }

  /** Behind the menus: a slow look round the place. */
  private idle(dt: number) {
    const { camera, course, train } = this;
    if (!course || !train) return;
    train.mirror.visible = false;
    train.group.visible = false;
    if (this.beads) this.beads.count = 0;
    const t = this.now * (this.opts.calm ? 0 : 0.03);
    const seaside = course.place.id === "seaside";
    const s = seaside ? 930 : 260;
    const w = course.world(s + Math.sin(t) * 46, seaside ? -26 : -16);
    const to = course.world(s + 96, seaside ? 10 : 6);
    camera.position.set(w.x, Math.max(course.base(s, -20), 0) + 11 + Math.sin(t * 0.7) * 2.5, w.z);
    camera.up.copy(UP);
    camera.lookAt(to.x, camera.position.y + 3.5, to.z);
    this.fov = camera.aspect < 0.8 ? 72 : 52;
    camera.fov = this.fov;
    camera.updateProjectionMatrix();
    this.quat.copy(camera.quaternion);
    void dt;
  }

  /** For the finished ride's picture and for tests: where the camera is. */
  get view() {
    return { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z };
  }

  /** Bytes of picture on the graphics card. */
  get pictureBytes(): number {
    let n = 0;
    const count = (t: THREE.Texture | null | undefined) => {
      if (!t) return;
      const m = (t as THREE.CompressedTexture).mipmaps as { data?: ArrayBufferView }[] | undefined;
      if (m?.length && m[0].data) for (const q of m) n += q.data?.byteLength ?? 0;
      else {
        const i = t.image as { width?: number; height?: number } | null;
        n += (i?.width ?? 0) * (i?.height ?? 0) * 4 * 1.33;
      }
    };
    count(this.u.uSurf.value);
    count(this.u.uRelief.value);
    count(this.air.uniforms.uSky.value);
    for (const p of this.train?.people ?? []) for (const t of p.person.pictures) count(t);
    n += 1024 * 512 * 4 * 1.33 + 256 * 256 * 4 * 1.33;
    n += this.q.shadow ** 2 * 4 + this.q.mirror ** 2 * 2;
    return n;
  }

  dispose() {
    this.gone = true;
    cancelAnimationFrame(this.raf);
    this.resizer.disconnect();
    document.removeEventListener("visibilitychange", this.hidden);
    const el = this.renderer.domElement;
    el.removeEventListener("webglcontextlost", this.lost);
    el.removeEventListener("webglcontextrestored", this.found);
    this.scenery?.dispose();
    this.rails?.dispose();
    this.train?.dispose();
    this.beads?.geometry.dispose();
    (this.beads?.material as THREE.Material | undefined)?.dispose();
    this.beads?.dispose();
    this.puffs?.dispose();
    this.sparks.dispose();
    this.rain.dispose();
    this.sea.dispose();
    this.air.dispose();
    this.glass.dispose();
    this.sun.shadow.map?.dispose();
    this.sun.dispose();
    this.skin?.dispose();
    this.land?.dispose();
    this.assets.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    el.remove();
  }
}
