/**
 * The camera, the light, and everything that moves. Runs the fight at a fixed
 * sixty steps a second and draws in between, so it's smooth on any screen.
 */
import {
  clamp,
  DT,
  type Fight,
  type FightEvent,
  type Fighter,
  type FoeId,
  type Input,
  LOST,
  type Loose,
  type Part,
  PIECES,
  type PlaceId,
  type V3,
} from "@khelghar/scrapheart";
import * as THREE from "three";
import { Assets, type Atlas, type MapKind } from "./assets";
import { Effects } from "./effects";
import { atlasMaterial, JunkBatch, type Look } from "./junk-view";
import { MOODS } from "./layouts";
import { PlaceView } from "./place-view";
import { LEVELS, type Level, QUALITY } from "./quality";

/** Each heart's own colour. */
export const FOE_LIGHT: Record<FoeId, [number, number, number]> = {
  rattle: [0.55, 0.85, 1],
  clatter: [0.4, 1, 0.75],
  bullbar: [1, 0.35, 0.2],
  pop: [1, 0.6, 0.15],
  maestro: [0.8, 0.45, 1],
  magpie: [0.3, 0.75, 1],
  cinder: [1, 0.3, 0.5],
  king: [1, 0.1, 0.06],
};

export interface StageOptions {
  level: Level;
  /** Less shake, no swoops. */
  calm: boolean;
  light: readonly [number, number, number];
  onEvent: (e: FightEvent, pan: number, near: number) => void;
  onLevel: (l: Level) => void;
  /** Called once a frame with the fight as it stands. */
  onFrame: (g: Fight) => void;
}

/** Where things were a step ago, for drawing in between. */
type Was = { p: THREE.Vector3; q: THREE.Quaternion };

const A = new THREE.Vector3();
const B = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const P = new THREE.Vector3();
const Q = new THREE.Quaternion();
const Q2 = new THREE.Quaternion();
const look: Look = { glow: 0, heat: 0, worn: 0 };
const PLAIN: Look = { glow: 0, heat: 0, worn: 0 };

export class Stage {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(50, 1, 0.12, 170);
  private assets: Assets;
  private sun = new THREE.DirectionalLight(0xffffff, 3);
  private lamp = new THREE.PointLight(0xffaa55, 0, 9, 1.6);
  private batches = {} as Record<"junk" | "special" | "scenery" | "heaps", JunkBatch>;
  private mats = {} as Record<Atlas, THREE.MeshStandardMaterial>;
  private hearts: {
    mesh: THREE.Mesh;
    mat: THREE.MeshStandardMaterial;
    roll: THREE.Quaternion;
    last: THREE.Vector3;
    beat: number;
  }[] = [];
  private fx: Effects;
  private place: PlaceView | null = null;
  private placeId: PlaceId | null = null;
  private sky: { light: THREE.Texture; dome: THREE.Texture } | null = null;
  private was = new WeakMap<object, Was>();
  private wasBones: Float32Array[] = [new Float32Array(24 * 6), new Float32Array(24 * 6)];
  private wasHeart = [new THREE.Vector3(), new THREE.Vector3()];
  private wasFoot = [new THREE.Vector3(), new THREE.Vector3()];
  private left = 0;
  private last = 0;
  private raf = 0;
  private time = 0;
  private shake = 0;
  private kick = 0;
  private yaw = Math.PI;
  private focus = new THREE.Vector3();
  private eye = new THREE.Vector3();
  private snap = true;
  /** Seconds into the look at a new foe, or -1. */
  private intro = -1;
  private slowFrames = 0;
  private frames = 0;
  private gone = false;
  private paused = false;
  private fine = false;
  /** The full-size pictures are in. */
  sharp = false;
  fight: Fight | null = null;
  input: () => Input = () => ({ x: 0, z: 0, swing: false, magnet: false, dash: false });
  /** After a win: the part picked to keep. */
  chosen: number | null = null;
  choosing = false;
  ending = 0;
  /** Drawn behind the menu, with nobody at the controls. */
  idle = false;
  numbers = { calls: 0, triangles: 0, textures: 0, step: 0 };

  constructor(
    private host: HTMLElement,
    public options: StageOptions,
  ) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false;
    host.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = "block";
    this.assets = new Assets(this.renderer);
    const k = QUALITY[options.level];
    this.fx = new Effects(k.sparks, k.dust);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.035;
    this.scene.add(this.sun, this.sun.target, this.lamp, this.fx.group);
    this.apply();
    this.resize();
  }

  /** Settings that follow the quality level. */
  private apply() {
    const k = QUALITY[this.options.level];
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, k.ratio));
    if (this.sun.shadow.mapSize.x !== k.shadow) {
      this.sun.shadow.mapSize.set(k.shadow, k.shadow);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.lamp.visible = k.glow;
  }

  setLevel(level: Level) {
    if (level === this.options.level) return;
    this.options.level = level;
    this.apply();
    this.resize();
    if (QUALITY[level].fine) void this.sharpen();
  }

  resize = () => {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 60 : 46;
    this.camera.updateProjectionMatrix();
  };

  /** What the first fight needs. The rest streams in afterwards. */
  async load(place: PlaceId, progress: (done: number) => void) {
    const { assets } = this;
    let n = 0;
    const tick = <T>(p: Promise<T>) =>
      p.then((x) => {
        progress(++n / 9);
        return x;
      });
    const [junk, low, special, scenery, heaps, mj, mc, mh, ms] = await Promise.all([
      tick(assets.model("junk")),
      tick(assets.model("junk-low")),
      tick(assets.model("special")),
      tick(assets.model("scenery")),
      tick(assets.model("heaps")),
      tick(assets.maps("junk", false)),
      tick(assets.maps("scenery", false)),
      tick(assets.maps("heaps", false)),
      tick(assets.maps("special", false)),
    ]);
    if (this.gone) return;
    this.mats = {
      junk: atlasMaterial(mj, true),
      special: atlasMaterial(ms, true),
      scenery: atlasMaterial(mc, true),
      heaps: atlasMaterial(mh, true),
    };
    this.batches = {
      junk: new JunkBatch(
        [
          { suffix: "", models: junk },
          { suffix: "~", models: low },
        ],
        this.mats.junk,
        330,
      ),
      special: new JunkBatch([{ suffix: "", models: special }], this.mats.special, 48),
      scenery: new JunkBatch([{ suffix: "", models: scenery }], this.mats.scenery, 170),
      heaps: new JunkBatch([{ suffix: "", models: heaps }], this.mats.heaps, 64),
    };
    for (const b of Object.values(this.batches)) this.scene.add(b.mesh);
    const heart = junk.get("heart")!;
    for (let i = 0; i < 2; i++) {
      const mat = atlasMaterial(mj, false);
      const mesh = new THREE.Mesh(heart, mat);
      mesh.castShadow = false;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.hearts.push({
        mesh,
        mat,
        roll: new THREE.Quaternion(),
        last: new THREE.Vector3(),
        beat: 0,
      });
    }
    await this.go(place);
    if (QUALITY[this.options.level].fine) void this.sharpen();
  }

  /** Swap the small atlases for the full ones. */
  private async sharpen() {
    if (this.fine || !this.mats.junk) return;
    this.fine = true;
    for (const atlas of ["junk", "scenery", "special"] as const) {
      try {
        const maps = await this.assets.maps(atlas, true);
        if (this.gone) return;
        const on =
          atlas === "junk"
            ? [this.mats.junk, ...this.hearts.map((h) => h.mat)]
            : [this.mats[atlas]];
        for (const m of on) {
          m.map = maps.colour;
          m.normalMap = maps.normal;
          m.aoMap = m.roughnessMap = m.metalnessMap = maps.orm;
        }
        for (const k of ["colour", "normal", "orm"] as MapKind[])
          this.assets.drop(`${atlas}-${k}-s`);
      } catch {
        // The small ones still look fine.
        this.fine = false;
        return;
      }
    }
    this.sharp = true;
  }

  /** Move to a place. */
  async go(id: PlaceId) {
    if (this.placeId === id) return;
    this.placeId = id;
    const mood = MOODS[id];
    const view = new PlaceView(id, this.assets, QUALITY[this.options.level].far);
    const [sky] = await Promise.all([this.assets.sky(mood.sky), view.build()]);
    if (this.gone || this.placeId !== id) {
      view.dispose();
      sky.light.dispose();
      sky.dome.dispose();
      return;
    }
    this.place?.dispose();
    this.sky?.light.dispose();
    this.sky?.dome.dispose();
    this.place = view;
    this.sky = sky;
    this.scene.add(view.group);
    sky.dome.mapping = THREE.EquirectangularReflectionMapping;
    this.scene.background = sky.dome;
    this.scene.backgroundIntensity = mood.skyLevel;
    this.scene.environment = sky.light;
    this.scene.environmentIntensity = mood.env;
    this.scene.backgroundRotation.set(0, mood.turn, 0);
    this.scene.environmentRotation.set(0, mood.turn, 0);
    this.scene.fog = new THREE.Fog(mood.fog, mood.fogNear, mood.fogFar);
    this.sun.color.set(mood.sunColour);
    this.sun.intensity = mood.sunLevel;
    this.renderer.toneMappingExposure = mood.exposure;
    const f = new THREE.Color(mood.fog);
    this.fx.dirt = [f.r * 0.75 + 0.03, f.g * 0.7 + 0.025, f.b * 0.66 + 0.02];
  }

  /** The King is down: the sun comes up over the court, and everyone gathers. */
  async morning() {
    this.ending = 0.001;
    const m = MOODS.heap;
    try {
      const sky = await this.assets.sky(m.sky);
      if (this.gone || !this.ending) {
        sky.light.dispose();
        sky.dome.dispose();
        return;
      }
      this.sky?.light.dispose();
      this.sky?.dome.dispose();
      this.sky = sky;
      sky.dome.mapping = THREE.EquirectangularReflectionMapping;
      this.scene.background = sky.dome;
      this.scene.environment = sky.light;
      this.scene.fog = new THREE.Fog(m.fog, 34, 125);
      this.sun.color.set(m.sunColour);
      this.sun.intensity = m.sunLevel;
      // Coming back here to fight again brings the storm back.
      this.placeId = null;
    } catch {
      // The storm stays. The rest of the ending doesn't need it.
    }
  }

  setFight(g: Fight, intro: boolean) {
    this.ending = 0;
    this.fight = g;
    this.left = 0;
    this.snap = true;
    this.chosen = null;
    this.choosing = false;
    this.intro = intro && !this.options.calm ? 0 : -1;
    this.yaw = Math.atan2(g.foe.p.x - g.you.p.x, g.foe.p.z - g.you.p.z);
    this.keepWas(g);
  }

  start() {
    this.last = performance.now();
    const frame = (now: number) => {
      if (this.gone) return;
      this.raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      if (!this.paused) this.frame(dt);
    };
    this.raf = requestAnimationFrame(frame);
  }

  pause(on: boolean) {
    this.paused = on;
    this.last = performance.now();
  }

  /** The heading the stick is measured against. */
  heading() {
    return this.yaw;
  }

  private remember(o: { p: V3; q: { x: number; y: number; z: number; w: number } }) {
    let w = this.was.get(o);
    if (!w) {
      w = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
      this.was.set(o, w);
    }
    w.p.set(o.p.x, o.p.y, o.p.z);
    w.q.set(o.q.x, o.q.y, o.q.z, o.q.w);
  }

  private keepWas(g: Fight) {
    g.fighters.forEach((f, i) => {
      for (const p of f.parts) this.remember(p);
      const a = this.wasBones[i];
      for (let b = 0; b < f.pose.boneCount; b++) {
        const s = f.pose.bones[b];
        a[b * 6] = s.a.x;
        a[b * 6 + 1] = s.a.y;
        a[b * 6 + 2] = s.a.z;
        a[b * 6 + 3] = s.b.x;
        a[b * 6 + 4] = s.b.y;
        a[b * 6 + 5] = s.b.z;
      }
      this.wasHeart[i].set(f.pose.heart.x, f.pose.heart.y, f.pose.heart.z);
      this.wasFoot[i].set(f.p.x, f.p.y, f.p.z);
    });
    for (const l of g.loose) this.remember(l);
  }

  /** One frame. Tests call it by hand. */
  frame(dt: number) {
    const g = this.fight;
    if (!g || !this.place) return;
    this.watch(dt);
    this.time += dt;
    this.left += dt;
    let steps = 0;
    while (this.left >= DT && steps < 5) {
      this.left -= DT;
      steps++;
      this.keepWas(g);
      const t0 = performance.now();
      g.step(this.input());
      this.numbers.step = this.numbers.step * 0.98 + (performance.now() - t0) * 0.02;
      for (const e of g.events) this.happen(g, e);
      g.events.length = 0;
    }
    if (steps === 5) this.left = 0;
    this.draw(g, clamp(this.left / DT, 0, 1), dt);
    this.options.onFrame(g);
  }

  /** Drops the quality when frames have been slow for a while. */
  private watch(dt: number) {
    this.frames++;
    if (this.frames < 90) return;
    this.slowFrames = this.slowFrames * 0.98 + (dt > 0.026 ? 0.02 : 0);
    if (this.slowFrames > 0.6 && this.options.level !== "low") {
      const down = LEVELS[LEVELS.indexOf(this.options.level) - 1];
      this.slowFrames = 0;
      this.frames = 0;
      this.setLevel(down);
      this.options.onLevel(down);
    }
  }

  // ---- What happened ---------------------------------------------------------------

  private happen(g: Fight, e: FightEvent) {
    const fx = this.fx;
    const mine = e.who === 0;
    const pan = clamp(
      A.set(e.p.x, e.p.y, e.p.z)
        .sub(this.eye)
        .dot(B.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).negate()) / 9,
      -0.8,
      0.8,
    );
    const near = clamp(1.25 - A.length() / 40, 0.25, 1);
    this.options.onEvent(e, pan, near);
    const jolt = (n: number) => {
      this.shake = Math.min(1, this.shake + n * (this.options.calm ? 0.25 : 1));
    };
    const metal = e.piece ? !["wood", "rubber"].includes(PIECES[e.piece].sound) : true;
    switch (e.type) {
      case "hit":
      case "block":
        fx.sparks(e.p, Math.round((metal ? 9 : 3) * (0.6 + e.k)), 0.7 + e.k * 0.4);
        fx.flash(e.p, 0.5 + e.k * 0.5, e.type === "block" ? [0.7, 0.85, 1] : [1, 0.75, 0.4]);
        fx.dust(e.p.x, e.p.y - 0.2, e.p.z, 2, 0.4 + e.k * 0.2, 1.4, 0.35);
        jolt(0.12 + e.k * 0.2);
        this.kick = Math.max(this.kick, e.k * 0.5);
        break;
      case "tear":
        fx.sparks(e.p, 14, 1.1);
        fx.dust(e.p.x, e.p.y - 0.2, e.p.z, 4, 0.6, 2, 0.4);
        jolt(0.25);
        break;
      case "shatter":
        fx.sparks(e.p, 18, 1.2);
        fx.dust(e.p.x, e.p.y, e.p.z, 7, 0.9, 2.4, 0.5);
        break;
      case "heart":
        fx.flash(e.p, 1.1 * e.k + 0.4, mine ? [...this.options.light] : FOE_LIGHT[g.spec.foe], 0.2);
        if (mine) jolt(0.2 * e.k);
        break;
      case "clamp":
      case "catch":
        fx.sparks(e.p, 5, 0.5, [1, 0.85, 0.6]);
        fx.dust(e.p.x, e.p.y, e.p.z, 1, 0.35, 1, 0.3);
        if (mine) jolt(0.05 + e.k * 0.08);
        break;
      case "step":
        if (e.k > 0.3)
          fx.dust(
            e.p.x,
            0,
            e.p.z,
            e.k > 1.4 ? 7 : 2,
            0.25 + e.k * 0.35,
            0.7 + e.k * 0.7,
            0.3 + Math.min(0.3, e.k * 0.1),
          );
        if (e.k > 1) jolt((e.k - 0.8) * 0.13);
        break;
      case "land":
        if (e.k > 0.25) fx.dust(e.p.x, 0, e.p.z, 2, 0.3 + e.k * 0.3, 1.2, 0.35);
        break;
      case "dash":
        fx.dust(e.p.x, 0, e.p.z, 5, 0.5, 2, 0.45);
        break;
      case "ring":
        fx.dust(e.p.x, 0, e.p.z, 12, 0.9, 3.4 * e.k, 0.5);
        jolt(0.35 * e.k);
        break;
      case "pulse":
        fx.flash({ x: e.p.x, y: 0.9, z: e.p.z }, 2.2 * e.k, [0.75, 0.9, 1], 0.2);
        this.waves.push({ who: e.who, x: e.p.x, z: e.p.z, r: 0.5, max: e.k * 4, k: 1 });
        jolt(0.12);
        break;
      case "parry":
        fx.flash(e.p, 2.6, [0.85, 0.95, 1], 0.25);
        fx.sparks(e.p, 34, 1.7, [0.8, 0.95, 1]);
        jolt(0.4);
        break;
      case "surge":
        fx.flash({ x: e.p.x, y: 0.8, z: e.p.z }, 5, [...this.options.light], 0.5);
        for (let i = 0; i < 30; i++)
          fx.ember({ x: e.p.x, y: 0.5, z: e.p.z }, [...this.options.light]);
        jolt(0.5);
        this.kick = 1.4;
        break;
      case "bare":
        fx.dust(e.p.x, 0, e.p.z, 10, 1, 3, 0.55);
        jolt(0.5);
        break;
      case "bump":
      case "press":
        fx.dust(e.p.x, 0, e.p.z, 16, 1.3, 4, 0.6);
        fx.sparks(e.p, 26, 1.4);
        jolt(0.8);
        break;
      case "pour":
        for (let i = 0; i < 30; i++)
          fx.ember({ x: (Math.random() - 0.5) * 2, y: 0.2, z: -11 + Math.random() * 22 });
        break;
      case "pop":
        if (e.n === 2) fx.dust(e.p.x, 0, e.p.z, 5, 0.7, 2, 0.5);
        fx.sparks(e.p, 6, 0.6);
        break;
      case "splash":
        fx.dust(e.p.x, -0.5, e.p.z, 8, 1, 2, 0.4);
        jolt(0.5);
        break;
      case "friend":
        fx.flash(e.p, 2, [1, 0.85, 0.5], 0.3);
        jolt(0.18);
        break;
      case "keepsake":
        fx.flash(e.p, 2, [1, 0.9, 0.6], 0.6);
        for (let i = 0; i < 24; i++) fx.ember(e.p, [1, 0.8, 0.4]);
        break;
      case "won":
        for (let i = 0; i < 40; i++) fx.ember(e.p, FOE_LIGHT[g.spec.foe]);
        jolt(0.7);
        break;
    }
  }
  private waves: { who: number; x: number; z: number; r: number; max: number; k: number }[] = [];

  // ---- Drawing -----------------------------------------------------------------------

  private between(o: Part | Loose, k: number) {
    const w = this.was.get(o);
    P.set(o.p.x, o.p.y, o.p.z);
    Q.set(o.q.x, o.q.y, o.q.z, o.q.w);
    if (!w || w.p.distanceToSquared(P) > 9) return;
    P.lerpVectors(w.p, P, k);
    Q.slerpQuaternions(w.q, Q, k);
  }

  private put(id: string, uid: number, how: Look, low: boolean) {
    const b = this.batches.junk.has(id) ? this.batches.junk : this.batches.special;
    b.put(low && b.has(`${id}~`) ? `${id}~` : id, P, Q, how, (uid * 7) >>> 1);
  }

  private draw(g: Fight, k: number, dt: number) {
    const { batches, fx } = this;
    for (const b of Object.values(batches)) b.begin();
    this.place!.draw(g, this.time, batches);
    const you = g.you;
    const beat = Math.sin(this.time * 5.5) * 0.12;

    g.fighters.forEach((f, i) => {
      const alive = f.heart > 0;
      const pull = f.pulling || f.surge > 0;
      for (const p of f.parts) {
        this.between(p, k);
        if (f.plan === "swarm") P.y += 0;
        look.glow = alive
          ? f.plan === "swarm"
            ? p.uid === f.brain?.lit
              ? 1
              : 0.12
            : 0.78 + beat
          : 0;
        look.heat = clamp(p.heat / 4, 0, 1);
        look.worn = clamp(1 - p.hp / p.max, 0, 1) * 0.75 + Math.min(0.2, p.wear * 0.07);
        if (this.choosing && i === 0) {
          const on = p.uid === this.chosen;
          look.worn = on ? 0 : 0.95;
          look.glow = on ? 1 : 0;
          if (on && Math.random() < 0.5)
            fx.filing(
              {
                x: P.x + (Math.random() - 0.5) * 1.4,
                y: P.y + (Math.random() - 0.5) * 1.4,
                z: P.z + (Math.random() - 0.5) * 1.4,
              },
              P,
              this.options.light,
              0.3,
            );
        }
        this.put(p.id, p.uid, look, false);
        if (alive && i === 1 && p.hp < p.max * 0.34) {
          if (Math.random() < 0.05) fx.sparks(P, 2, 0.5);
          // It rattles, and leans towards your magnet.
          if (
            !g.over &&
            Math.hypot(P.x - you.p.x, P.z - you.p.z) < 4.6 &&
            Math.random() < (you.pulling ? 0.9 : 0.12)
          )
            fx.filing(P, you.pose.heart, this.options.light, 0.4);
        }
        if (p.heat > 0.5 && Math.random() < 0.06) fx.ember(P);
      }
      const bones = this.wasBones[i];
      for (let b = 0; b < f.pose.boneCount; b++) {
        const s = f.pose.bones[b];
        A.set(s.a.x, s.a.y, s.a.z);
        B.set(s.b.x, s.b.y, s.b.z);
        P.fromArray(bones, b * 6);
        if (P.distanceToSquared(A) < 4) A.lerpVectors(P, A, k);
        P.fromArray(bones, b * 6 + 3);
        if (P.distanceToSquared(B) < 4) B.lerpVectors(P, B, k);
        P.subVectors(B, A);
        const l = P.length();
        if (l < 0.01) continue;
        Q.setFromUnitVectors(UP, P.divideScalar(l));
        Q2.setFromAxisAngle(UP, b * 1.7 + (pull ? Math.sin(this.time * 24 + b) * 0.25 : 0));
        Q.multiply(Q2);
        P.addVectors(A, B).multiplyScalar(0.5);
        const w = s.r * (pull ? 1.55 : 1.3);
        batches.junk.put("sinew", P, Q, PLAIN, 0, w, l * 1.04, w);
        P.copy(B);
        batches.junk.put("joint", P, Q, PLAIN, 0, w * 1.75, w * 1.75, w * 1.75);
      }
      this.heart(g, f, i, k, dt);
    });

    for (const l of g.loose) {
      this.between(l, k);
      const pulled = l.pulled === 0;
      look.glow = pulled || l.thrown ? 0.6 : 0;
      look.heat = clamp(l.heat / 4, 0, 1);
      look.worn = 0.12 + Math.min(0.5, l.wear * 0.18);
      const near = pulled || l.thrown || Math.hypot(P.x - this.eye.x, P.z - this.eye.z) < 7;
      this.put(l.id, l.uid, look, !(near || QUALITY[this.options.level].near));
      if (pulled) {
        for (let n = 0; n < 2; n++) fx.filing(P, you.pose.heart, this.options.light, 0.5);
      } else if (l.pulled === 1) fx.filing(P, g.foe.pose.heart, FOE_LIGHT[g.spec.foe], 0.5);
      else if (
        you.parts.length < 3 &&
        !g.over &&
        Math.random() < 0.025 &&
        Math.hypot(P.x - you.p.x, P.z - you.p.z) < 5
      )
        fx.filing(P, you.pose.heart, this.options.light, 0.3);
      if (l.thrown) fx.smoke(P, 0.35, 0.25, [0.5, 0.46, 0.42], 0.1);
    }
    for (const s of g.shots) {
      P.set(s.p.x, s.p.y, s.p.z);
      Q.setFromEuler(EULER.set(this.time * 11 + s.id, s.id, this.time * 7));
      look.glow = 1;
      look.heat = s.kind === "toast" ? 0.5 : 0;
      look.worn = 0;
      const n = s.kind === "key" ? "pianokey" : s.kind;
      batches.junk.put(n, P, Q, look, 0, 1.35, 1.35, 1.35);
      if (s.kind === "brick") fx.smoke(P, 0.4, 0.3, [0.45, 0.4, 0.36], 0.1);
    }
    const lost = g.keepsake;
    if (lost && !lost.found) {
      const it = LOST[g.place.id];
      P.set(
        lost.x + (you.p.x - lost.x) * lost.t * 0.6,
        0.3 + lost.t * 0.9,
        lost.z + (you.p.z - lost.z) * lost.t * 0.6,
      );
      Q.setFromAxisAngle(UP, this.time * (0.6 + lost.t * 6));
      look.glow = 0.75 + 0.25 * Math.sin(this.time * 3);
      look.heat = look.worn = 0;
      batches.junk.put(it.id, P, Q, look, 0, 1.3, 1.3, 1.3);
      if (Math.random() < 0.04)
        fx.flash({ x: P.x, y: P.y + 0.15, z: P.z }, 0.35, [1, 0.85, 0.5], 0.5);
      if (lost.t > 0.05) fx.filing(P, you.pose.heart, this.options.light, 0.4);
    }

    // Rings on the ground: the rules' own, then the pulses.
    let n = 0;
    for (const w of g.rings)
      fx.ring(
        n++,
        w.x,
        w.z,
        w.r,
        clamp(1.15 - w.r / w.max, 0.12, 0.9),
        w.team === 0 ? this.options.light : FOE_LIGHT[g.spec.foe],
      );
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.r += dt * 17;
      w.k -= dt * 3.4;
      if (w.k <= 0 || w.r > w.max) this.waves.splice(i, 1);
      else
        fx.ring(n++, w.x, w.z, w.r, w.k, w.who === 0 ? this.options.light : FOE_LIGHT[g.spec.foe]);
    }
    fx.noRing(n);
    const p = g.devices.pour;
    if (p.flow > 0 && Math.random() < 0.7)
      fx.ember({ x: (Math.random() - 0.5) * 2.6, y: 0.1, z: (Math.random() - 0.5) * 24 });
    if (g.place.id === "foundry" && Math.random() < 0.15)
      fx.ember({ x: (Math.random() - 0.5) * 24, y: 0.2, z: (Math.random() - 0.5) * 24 });
    if (g.place.open && Math.random() < 0.25)
      fx.smoke({ x: (Math.random() - 0.5) * 3, y: 5, z: -20 }, 2.4, 0.16, [0.2, 0.2, 0.22], 1.5);
    for (const f of g.fighters)
      if (f.d.traits.engine && f.heart > 0 && Math.random() < 0.09)
        fx.smoke(
          {
            x: f.pose.heart.x - Math.sin(f.yaw) * f.d.radius,
            y: f.pose.heart.y + 0.5,
            z: f.pose.heart.z - Math.cos(f.yaw) * f.d.radius,
          },
          0.5,
          0.3,
        );

    if (this.ending) this.gather(g, dt);
    for (const b of Object.values(batches)) b.end();
    fx.update(dt);
    this.film(g, k, dt);
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
    this.numbers.calls = this.renderer.info.render.calls;
    this.numbers.triangles = this.renderer.info.render.triangles;
    this.numbers.textures = this.assets.bytes;
  }

  /** Everyone you beat on the way comes to sit round the two of you. */
  private gather(g: Fight, dt: number) {
    this.ending += dt;
    const you = g.you;
    const foes = (Object.keys(FOE_LIGHT) as FoeId[]).filter((f) => f !== "king");
    foes.forEach((f, i) => {
      const t = clamp((this.ending - 1.5 - i * 1.1) / 2.2, 0, 1);
      if (t <= 0) return;
      const e = 1 - (1 - t) ** 3;
      const a = (i / foes.length) * Math.PI * 2 + 0.4;
      const r = you.d.radius + 1.7 + (1 - e) * 11;
      P.set(
        you.p.x + Math.sin(a) * r,
        0.3 + Math.abs(Math.sin(t * 9)) * (1 - t) * 0.8,
        you.p.z + Math.cos(a) * r,
      );
      Q.setFromAxisAngle(UP, a + Math.PI);
      look.glow = 0.5 + 0.2 * Math.sin(this.time * 3 + i);
      look.heat = look.worn = 0;
      this.batches.junk.put("heart", P, Q, look, 0, 0.95, 0.95, 0.95);
      const c = FOE_LIGHT[f];
      this.fx.flash({ x: P.x, y: P.y, z: P.z }, 0.6, [c[0] * 0.5, c[1] * 0.5, c[2] * 0.5], 0.034);
      if (t < 1 && Math.random() < 0.4) this.fx.ember(P, c);
    });
  }

  private heart(g: Fight, f: Fighter, i: number, k: number, dt: number) {
    const h = this.hearts[i];
    const p = f.pose.heart;
    A.set(p.x, p.y, p.z);
    if (this.wasHeart[i].distanceToSquared(A) < 4) A.lerpVectors(this.wasHeart[i], A, k);
    const share = clamp(f.heart / f.heartMax, 0, 1);
    // It beats faster the less there is of it.
    h.beat += dt * (5 + (1 - share) * 9) * (f.surge > 0 ? 1.6 : 1);
    const thump =
      Math.max(0, Math.sin(h.beat)) ** 6 + 0.5 * Math.max(0, Math.sin(h.beat - 0.9)) ** 8;
    const bare = f.parts.length === 0;
    const s =
      (f.plan === "swarm" && !bare ? 0.45 : clamp(0.85 * f.d.s ** 0.7, 0.8, 3)) *
      (1 + thump * 0.08);
    h.mesh.visible = f.plan !== "swarm" || bare;
    h.mesh.position.copy(A);
    if (bare) {
      // Rolls over the ground it covers.
      B.subVectors(A, h.last);
      const l = Math.hypot(B.x, B.z);
      if (l > 0.0005 && l < 1)
        h.roll.premultiply(Q.setFromAxisAngle(P.set(B.z / l, 0, -B.x / l), l / 0.28));
      h.mesh.quaternion.copy(h.roll);
    } else {
      const q = f.pose.heartQ;
      h.mesh.quaternion.set(q.x, q.y, q.z, q.w);
      h.roll.copy(h.mesh.quaternion);
    }
    h.last.copy(A);
    h.mesh.scale.setScalar(s);
    const c = i === 0 ? this.options.light : FOE_LIGHT[g.spec.foe];
    const u = h.mat.userData.uniforms;
    const out = f.heart <= 0 ? (i === 1 ? 0.5 : 0.08) : 0.45 + share * 0.55;
    u.uGlow.value = out * (0.75 + thump * 0.7);
    u.uLight.value.setRGB(c[0], c[1], c[2]);
    // The King's heart takes a little of your light.
    if (i === 1 && this.ending)
      u.uLight.value.lerp(WARM.setRGB(...this.options.light), clamp((this.ending - 3) / 5, 0, 1));
    if (f.heart > 0 || i === 1) {
      const m = 0.55 * s * out * (0.8 + thump * 0.5);
      this.fx.flash(A, m, [c[0] * 0.35, c[1] * 0.35, c[2] * 0.35], 0.034);
    }
    if (i === 0) {
      this.lamp.position.set(A.x + Math.sin(f.yaw) * 0.5, A.y + 0.3, A.z + Math.cos(f.yaw) * 0.5);
      this.lamp.color.setRGB(c[0], c[1], c[2]);
      this.lamp.intensity = 7 * out * (0.8 + thump * 0.6) * (f.surge > 0 ? 2.5 : 1);
    }
  }

  /** The camera: behind you, both of you in sight, never through a wall. */
  private film(g: Fight, k: number, dt: number) {
    const you = g.you;
    const foe = g.foe;
    const calm = this.options.calm;
    const tall = this.camera.aspect < 1;
    A.set(you.p.x, you.p.y, you.p.z);
    if (this.wasFoot[0].distanceToSquared(A) < 9) A.lerpVectors(this.wasFoot[0], A, k);
    B.set(foe.p.x, foe.p.y, foe.p.z);
    if (this.wasFoot[1].distanceToSquared(B) < 9) B.lerpVectors(this.wasFoot[1], B, k);
    const dx = B.x - A.x;
    const dz = B.z - A.z;
    const d = Math.hypot(dx, dz);
    const mine = you.d.height;
    const his = foe.parts.length ? foe.d.height : 1;
    let want = Math.atan2(dx, dz);
    // A slight turn to one side, so you never hide the foe.
    want += 0.24 * Math.min(1, 5 / (d + 1));
    let off = want - this.yaw;
    off = Math.atan2(Math.sin(off), Math.cos(off));
    const rate = d < 1.6 ? 0.9 : 2.3 + Math.max(0, Math.abs(off) - 0.7) * 2.6;
    if (!g.over) this.yaw += off * (this.snap ? 1 : 1 - Math.exp(-rate * dt));
    const share = clamp(0.32 + (his - mine) * 0.03, 0.3, 0.5);
    P.copy(A).lerp(B, share);
    const biggest = Math.max(mine, his * 0.82);
    P.y = 0.35 + mine * 0.34 + Math.max(0, his - mine) * 0.26;
    let dist = 2.7 + biggest * 1.02 + Math.min(12, d) * 0.46;
    let up = 1.15 + biggest * 0.42 + d * 0.06;
    if (tall) {
      dist *= 1.12;
      // Room for thumbs under the fight.
      P.y -= 0.1 + dist * 0.09;
      up += 0.4;
    }
    if (g.over) {
      // Round the winner, slowly.
      const w = g.over === "won" ? A : B;
      const size = g.over === "won" ? mine : his;
      P.set(w.x, 0.2 + size * (this.choosing && tall ? 0.36 : 0.48), w.z);
      if (this.ending) P.y += 0.6;
      dist = 2.4 + size * 1.35 * (tall ? 1.25 : 1);
      up = 0.6 + size * 0.45;
      if (!calm) this.yaw += dt * 0.35;
    }
    let yaw = this.yaw;
    if (this.intro >= 0) {
      // First sight of a new foe: from down in front of it, back to you.
      this.intro += dt;
      const t = clamp(this.intro / 2.1, 0, 1);
      const e = t * t * (3 - 2 * t);
      if (t >= 1 || you.v.x ** 2 + you.v.z ** 2 > 4) this.intro = -1;
      C.set(B.x, his * 0.55, B.z);
      P.lerpVectors(C, P, e);
      dist = THREE.MathUtils.lerp(1.6 + his * 0.95, dist, e);
      up = THREE.MathUtils.lerp(0.1 - his * 0.12, up, e);
      yaw += (1 - e) * 0.7;
    }
    const soft = this.snap ? 1 : 1 - Math.exp(-(this.intro >= 0 ? 30 : 8) * dt);
    this.focus.lerp(P, soft);
    D.set(
      this.focus.x - Math.sin(yaw) * dist,
      this.focus.y + up,
      this.focus.z - Math.cos(yaw) * dist,
    );
    // Keep inside the walls; look down over them rather than through.
    const place = g.place;
    const r = Math.hypot(D.x, D.z);
    const max = place.open ? 40 : Math.max(place.hx, place.hz) + 0.6;
    if (r > max) {
      const over = r - max;
      D.x *= max / r;
      D.z *= max / r;
      D.y += over * 0.75;
    }
    this.eye.lerp(D, this.snap ? 1 : 1 - Math.exp(-(this.intro >= 0 ? 30 : 9) * dt));
    this.snap = false;
    this.shake = Math.max(0, this.shake - dt * 2.2);
    this.kick = Math.max(0, this.kick - dt * 5);
    const s = this.shake ** 2 * 0.34;
    const t = this.time * 38;
    this.camera.position.set(
      this.eye.x + Math.sin(t) * s,
      Math.max(0.35, this.eye.y + Math.sin(t * 1.3 + 1) * s),
      this.eye.z + Math.sin(t * 0.9 + 2) * s,
    );
    this.camera.lookAt(this.focus);
    this.camera.rotateZ(Math.sin(t * 0.8) * s * 0.06);
    if (this.kick > 0 && !calm) this.camera.translateZ(-this.kick * 0.22);

    const m = MOODS[place.id];
    const span = place.id === "court" ? 19 : 12.5;
    const c = this.sun.shadow.camera;
    if (c.right !== span) {
      c.left = c.bottom = -span;
      c.right = c.top = span;
      c.near = 1;
      c.far = 80;
      c.updateProjectionMatrix();
    }
    // Move the shadow in whole texels so its edges don't crawl.
    const texel = (span * 2) / this.sun.shadow.mapSize.x;
    const fx = Math.round(this.focus.x / texel) * texel;
    const fz = Math.round(this.focus.z / texel) * texel;
    this.sun.target.position.set(fx, 0, fz);
    this.sun.position.set(fx + m.sun[0] * 34, m.sun[1] * 34, fz + m.sun[2] * 34);
  }

  /** The part of your body nearest a touch, once you've won. */
  pick(x: number, y: number): number | null {
    const g = this.fight;
    if (!g) return null;
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    let best: number | null = null;
    let near = 90;
    for (const p of g.you.parts) {
      P.set(p.p.x, p.p.y, p.p.z).project(this.camera);
      const d = Math.hypot(((P.x + 1) / 2) * w - x, ((1 - P.y) / 2) * h - y);
      if (d < near) {
        near = d;
        best = p.uid;
      }
    }
    return best;
  }

  dispose() {
    this.gone = true;
    cancelAnimationFrame(this.raf);
    this.place?.dispose();
    this.sky?.light.dispose();
    this.sky?.dome.dispose();
    for (const b of Object.values(this.batches)) b.dispose();
    for (const m of Object.values(this.mats)) m.dispose();
    for (const h of this.hearts) h.mat.dispose();
    this.fx.dispose();
    this.assets.dispose();
    this.sun.shadow.map?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
const C = new THREE.Vector3();
const D = new THREE.Vector3();
const EULER = new THREE.Euler();
const WARM = new THREE.Color();
