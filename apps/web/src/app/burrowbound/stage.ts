/** Puts the game on screen: ground, machine, creatures, light and camera. Only reads the game, never changes it. */
import {
  above,
  ahead,
  armDir,
  type Chase,
  frameAt,
  type Game,
  type GameEvent,
  len,
  newChase,
  norm,
  SITE,
  stepChase,
  type V3,
} from "@khelghar/burrowbound";
import * as THREE from "three";
import { Assets, dress, glow } from "./assets";
import { Effects } from "./effects";
import { type GroundLook, groundMaterial, newLook } from "./ground-material";
import { GroundView } from "./ground-view";
import { CrewView, type DiggerView, loadBeasts, type WormView } from "./living-view";
import { Placed, stand } from "./placed";
import { type Level, QUALITY, type Quality } from "./quality";
import { bakedParts, RigView } from "./rig-view";
import { SCATTER, type ScatterKind } from "./scatter";
import { Sky } from "./sky";

export interface Comfort {
  calm: boolean;
}
export type Scene = "title" | "play" | "party" | "map";
const FINDS = ["mug", "kettle", "watch", "book", "compass", "concertina", "boot", "bear"];
export const findModel = (id: string) =>
  FINDS[(Number(id.replace(/\D/g, "")) - 1) % FINDS.length] ?? "mug";

interface Light {
  at: THREE.Vector3;
  colour: number;
  power: number;
  far: number;
  reach: number;
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(66, 1, 0.25, 1400);
  readonly assets: Assets;
  private readonly look: GroundLook = newLook();
  private readonly sky = new Sky();
  private ground: GroundView;
  private readonly rig = new RigView();
  private readonly crew: CrewView;
  private effects: Effects;
  private readonly things: THREE.MeshStandardMaterial;
  private readonly models = new Map<
    string,
    { geometry: THREE.BufferGeometry; material: THREE.Material }[]
  >();
  private readonly placed = new Map<
    string,
    { set: Placed; members: { i: number; kind: string; id: number }[] }
  >();
  private beasts: Awaited<ReturnType<typeof loadBeasts>> | null = null;
  private diggers: DiggerView[] = [];
  private worms: WormView[] = [];
  private rocks: Placed | null = null;
  private armSet: Placed | null = null;
  private lampSet: Placed | null = null;
  private lamps: V3[] = [];
  private broken = new Set<number>();
  private readonly hemi = new THREE.HemisphereLight(0xffffff, 0x403020, 1);
  private readonly sun = new THREE.DirectionalLight(0xffe2b5, 3);
  private readonly beam = new THREE.SpotLight(0xffecd0, 0, 75, 0.62, 0.75, 1.15);
  private readonly aura = new THREE.PointLight(0xffd6a8, 0, 17, 1.5);
  private readonly spares: THREE.PointLight[] = [];
  private readonly cone: THREE.Mesh;
  private flash = { at: new THREE.Vector3(), power: 0, colour: new THREE.Color(0xff9a40) };
  private rooms: THREE.Texture[] = [];
  private chase: Chase | null = null;
  private game: Game | null = null;
  private deep = 0;
  private night = 0;
  private out = 1;
  private shake = 0;
  private quality: Quality;
  private wide = 1;
  private readonly lastP = new THREE.Vector3();
  private readonly lastQ = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  mode: Scene = "title";
  private modeTime = 0;
  private mapGroup: THREE.Group | null = null;
  private ghost: THREE.ShaderMaterial | null = null;
  private time = 0;
  private lost = false;
  onLost: (() => void) | null = null;
  onRestored: (() => void) | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    public level: Level,
    readonly comfort: Comfort,
  ) {
    this.quality = QUALITY[level];
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: level !== "low",
      powerPreference: "high-performance",
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false;
    this.assets = new Assets(this.renderer);
    this.things = groundMaterial(this.look, "things", false);
    this.ground = new GroundView(this.look, this.quality, this.things);
    this.effects = new Effects(this.quality.motes, 0, null);
    this.crew = new CrewView(this.scene, this.rig.seats);
    this.scene.fog = new THREE.FogExp2(0x100b07, 0.02);
    this.sun.castShadow = this.quality.sunShadow > 0;
    this.sun.shadow.mapSize.setScalar(this.quality.sunShadow || 512);
    const sc = this.sun.shadow.camera;
    sc.left = -36;
    sc.right = 36;
    sc.top = 36;
    sc.bottom = -36;
    sc.near = 10;
    sc.far = 190;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.12;
    this.beam.castShadow = this.quality.lampShadow > 0;
    this.beam.shadow.mapSize.setScalar(this.quality.lampShadow || 512);
    this.beam.shadow.camera.near = 1;
    this.beam.shadow.bias = -0.002;
    for (let i = 0; i < this.quality.lights; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 20, 1.5);
      this.spares.push(l);
      this.scene.add(l);
    }
    this.cone = new THREE.Mesh(
      new THREE.ConeGeometry(6.2, 15, 28, 1, true).translate(0, -7.5, 0).rotateX(Math.PI / 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { k: { value: 0 }, t: { value: 0 } },
        vertexShader:
          "varying vec3 vP; varying vec3 vN; varying vec3 vV; void main() { vP = position; vec4 m = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -m.xyz; gl_Position = projectionMatrix * m; }",
        fragmentShader: `varying vec3 vP; varying vec3 vN; varying vec3 vV; uniform float k; uniform float t;
void main() { float a = clamp(vP.z / -15.0, 0.0, 1.0); float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
float d = 0.75 + 0.25 * sin(vP.x * 2.1 + t * 0.7) * sin(vP.y * 1.7 - t * 0.5) * sin(vP.z * 1.3 + t);
gl_FragColor = vec4(vec3(1.0, 0.82, 0.55) * edge * d * pow(1.0 - a, 2.2) * k, 1.0); }`,
      }),
    );
    this.cone.renderOrder = 6;
    this.cone.frustumCulled = false;
    this.scene.add(
      this.sky.mesh,
      this.ground.group,
      this.hemi,
      this.sun,
      this.sun.target,
      this.beam,
      this.beam.target,
      this.aura,
      this.cone,
      this.effects.points,
    );
    this.rig.addTo(this.scene);
    const pm = new THREE.PMREMGenerator(this.renderer);
    for (const [n, d] of [
      [false, false],
      [true, false],
      [false, true],
    ] as const)
      this.rooms.push(pm.fromScene(Sky.room(n, d), 0.03).texture);
    pm.dispose();
    canvas.addEventListener("webglcontextlost", this.whenLost);
    canvas.addEventListener("webglcontextrestored", this.whenBack);
  }
  private whenLost = (ev: Event) => {
    ev.preventDefault();
    this.lost = true;
    this.onLost?.();
  };
  private whenBack = () => {
    this.lost = false;
    this.onRestored?.();
  };

  /** What the first minute needs. The rest follows by itself. */
  async load(step: (part: number) => void) {
    let n = 0;
    const count = <T>(p: Promise<T>) =>
      p.then((x) => {
        step(++n / 5);
        return x;
      });
    const [colour, relief, grown, works, worksSheet] = await Promise.all([
      count(this.assets.texture("ground-512-colour")),
      count(this.assets.texture("ground-512-relief")),
      count(this.assets.model("grown")),
      count(this.assets.model("works")),
      this.assets.sheet("works"),
      count(this.rig.load(this.assets, this.quality.fine)),
    ]);
    this.look.colour.value = colour;
    this.look.relief.value = relief;
    for (const o of grown.scene.children.flatMap((c) => (c.name ? [c] : c.children))) {
      const parts = bakedParts(o);
      for (const p of parts) {
        const c = p.geometry.getAttribute("color");
        if (c) {
          // Paint: shade, kind of ground, glow.
          const a = new Float32Array(c.count * 4);
          for (let i = 0; i < c.count; i++) {
            a[i * 4] = c.getX(i);
            a[i * 4 + 1] = c.getY(i);
            a[i * 4 + 2] = c.getZ(i);
          }
          p.geometry.deleteAttribute("color");
          p.geometry.setAttribute("paint", new THREE.BufferAttribute(a, 4));
        }
        p.material = this.things;
      }
      this.models.set(o.name, parts);
    }
    dress(works.scene, worksSheet);
    for (const o of works.scene.children.flatMap((c) => (c.name ? [c] : c.children)))
      this.models.set(o.name, bakedParts(o));
    const growth = new Map<ScatterKind, THREE.BufferGeometry>();
    for (const k of SCATTER) {
      const m = this.models.get(k);
      if (m) growth.set(k, m[0].geometry);
    }
    this.ground.setGrowth(growth);
    this.remakeEffects();
    if (this.game) this.place(this.game);
    // Later: people, beasts, and the big textures.
    void this.crew.load(this.assets).catch(() => {});
    void loadBeasts(this.assets)
      .then((b) => {
        this.beasts = b;
        if (this.game) this.placeBeasts(this.game);
      })
      .catch(() => {});
    this.fine();
  }
  private fine() {
    if (!this.quality.fine) return;
    void this.assets
      .texture("ground-1024-colour")
      .then((c) => {
        if (!this.quality.fine) return;
        this.look.colour.value = c;
        this.assets.drop("ground-512-colour");
      })
      .catch(() => {});
  }
  /** Flying stone, lit a little from all round so it isn't black against the lamps. */
  private chip() {
    const b = this.models.get("boulder")?.[0];
    if (!b) return null;
    this.chipStone ??= groundMaterial(this.look, "things", false, undefined, 0.35);
    return { geometry: b.geometry, material: this.chipStone };
  }
  private chipStone: THREE.MeshStandardMaterial | null = null;
  private remakeEffects() {
    this.scene.remove(this.effects.points);
    if (this.effects.chips) this.scene.remove(this.effects.chips);
    this.effects.dispose();
    this.effects = new Effects(this.quality.motes, this.quality.chips, this.chip());
    this.scene.add(this.effects.points);
    if (this.effects.chips) this.scene.add(this.effects.chips);
    this.resize();
  }

  setLevel(level: Level) {
    if (level === this.level) return;
    this.level = level;
    this.quality = QUALITY[level];
    this.ground.setQuality(this.quality);
    this.sun.castShadow = this.quality.sunShadow > 0;
    this.sun.shadow.mapSize.setScalar(this.quality.sunShadow || 512);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.beam.castShadow = this.quality.lampShadow > 0;
    this.spares.forEach((l, i) => {
      l.visible = i < this.quality.lights;
    });
    this.remakeEffects();
    this.fine();
  }

  /** Begin showing a game. */
  open(game: Game, what: { chapter?: number; daily?: number }) {
    this.game = game;
    this.chase = null;
    this.lamps = [];
    this.broken.clear();
    this.crew.clear();
    this.dropMap();
    this.ground.open(game.ground, what);
    this.ground.onShell = null;
    this.place(game);
    this.placeBeasts(game);
    this.lastP.set(...game.rig.p);
    this.lastQ.set(...game.rig.q);
    this.p.copy(this.lastP);
    this.q.copy(this.lastQ);
  }

  private put(key: string, model: string, count: number, shadow = true): Placed | null {
    const parts = this.models.get(model);
    if (!parts || count === 0) return null;
    const p = new Placed(parts, count, shadow);
    this.scene.add(p.group);
    this.placed.set(key, { set: p, members: [] });
    return p;
  }

  private place(g: Game) {
    for (const { set } of this.placed.values()) set.dispose();
    this.placed.clear();
    this.rocks = null;
    this.armSet = null;
    this.lampSet = null;
    if (this.models.size === 0) return;
    const by = new Map<string, { kind: string; id: number }[]>();
    const add = (model: string, kind: string, id: number) => {
      if (!model) return;
      const l = by.get(model) ?? [];
      l.push({ kind, id });
      by.set(model, l);
    };
    g.decor.forEach((d, i) => {
      add(d.model, "decor", i);
    });
    [...g.solids.values()].forEach((s, i) => {
      add(s.model, "solid", i);
    });
    g.items.forEach((s, i) => {
      add(s.model, "item", i);
    });
    g.embers.forEach((_, i) => {
      add("ember", "ember", i);
    });
    g.finds.forEach((f, i) => {
      add(`find_${findModel(f.id)}`, "find", i);
    });
    for (const [model, list] of by) {
      const set = this.put(model, model, list.length);
      const e = this.placed.get(model);
      if (!set || !e) continue;
      e.members = list.map((m, i) => ({ ...m, i }));
    }
    this.rocks = this.put("*rocks", "boulder", 20);
    if (g.arms.length) this.armSet = this.put("*arms", "arm", g.arms.length);
    this.lampSet = this.put("*lamps", "lamp", 24, false);
    this.solidList = [...g.solids.values()];
    this.refresh(g);
  }
  private solidList: ReturnType<Game["nearSolids"]> = [];
  private placeBeasts(g: Game) {
    for (const d of this.diggers) d.group.removeFromParent();
    for (const w of this.worms) {
      w.group.removeFromParent();
      w.dispose();
    }
    this.diggers = [];
    this.worms = [];
    if (!this.beasts) return;
    for (const _ of g.diggers) {
      const d = this.beasts.digger();
      this.diggers.push(d);
      this.scene.add(d.group);
    }
    for (const _ of g.worms) {
      const w = this.beasts.worm();
      this.worms.push(w);
      this.scene.add(w.group);
    }
  }

  /** Lay out every copy that can be seen just now. */
  private refresh(g: Game) {
    const eye = this.camera.position;
    const t = this.time;
    const far = this.quality.far + 22;
    frustum.setFromProjectionMatrix(
      m4.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse),
    );
    for (const [name, { set, members }] of this.placed) {
      if (name.startsWith("*")) continue;
      set.begin();
      for (const m of members) {
        const decor = m.kind === "decor";
        const solid = m.kind === "solid" ? this.solidList[m.id] : null;
        if (solid ? solid.gone : decor && this.broken.has(m.id)) continue;
        const o = solid
          ? solid
          : decor
            ? g.decor[m.id]
            : m.kind === "item"
              ? g.items[m.id]
              : m.kind === "ember"
                ? g.embers[m.id]
                : g.finds[m.id];
        const at = o.at;
        const d = Math.hypot(at[0] - eye.x, at[1] - eye.y, at[2] - eye.z);
        if (d > far) continue;
        ball.center.set(at[0], at[1], at[2]);
        ball.radius = decor ? 30 : solid ? 14 : 4;
        if (d > ball.radius && !frustum.intersectsSphere(ball)) continue;
        if (decor) {
          const q = g.decor[m.id];
          set.add(stand(m4, q.at, q.up, q.ahead, q.size));
          continue;
        }
        if (solid) {
          const up: V3 = len(at) < 1 ? [0, 1, 0] : norm(at);
          stand(m4, at, up, "f" in solid.s ? solid.s.f.z : frameAt(at).z, solid.size);
          if (solid.shake > 0.05) {
            const k = solid.shake * 0.05;
            m4.elements[12] += Math.sin(t * 90) * k;
            m4.elements[13] += Math.sin(t * 77 + 1) * k;
            m4.elements[14] += Math.sin(t * 83 + 2) * k;
          }
          set.add(m4);
          continue;
        }
        const thing = o as { got: boolean };
        if (thing.got) continue;
        if (m.kind === "item") {
          const it = g.items[m.id];
          const wanted = !g.goal?.wants || g.goal.wants.includes(it.id);
          if (!wanted && it.model !== "pod") continue;
        }
        const up = norm(at);
        if (m.kind === "find") {
          // Turns slowly, a little off the ground, so it is easy to tell from rubbish.
          const f = frameAt(at, t * 0.7);
          const h = 0.25 + Math.sin(t * 1.6 + m.id) * 0.12;
          stand(m4, [at[0] + up[0] * h, at[1] + up[1] * h, at[2] + up[2] * h], up, f.z, 1.5);
        } else stand(m4, at, up, frameAt(at, m.id).z, m.kind === "ember" ? 1.35 : 1);
        set.add(m4);
      }
      set.end();
    }
  }

  resize() {
    const box = this.canvas.parentElement;
    const w = Math.max(1, box?.clientWidth ?? this.canvas.clientWidth);
    const h = Math.max(1, box?.clientHeight ?? this.canvas.clientHeight);
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, this.quality.ratio) * this.scale,
    );
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.wide = w / h;
    this.camera.fov = this.wide < 0.8 ? 76 : this.wide < 1.3 ? 70 : 62;
    this.camera.updateProjectionMatrix();
    this.effects.setHeight(h * this.renderer.getPixelRatio(), this.camera.fov);
  }
  /** Drawn a little smaller when frames come slowly. */
  private scale = 1;
  setScale(k: number) {
    if (Math.abs(k - this.scale) < 0.04) return;
    this.scale = k;
    this.resize();
  }

  on(ev: GameEvent) {
    const g = this.game;
    if (!g) return;
    this.effects.on(ev, g);
    if (ev.kind === "boom") this.blaze(ev.at, 90, 0xff9a40);
    if (ev.kind === "wake") this.blaze([0, 0, 0], 120, 0xffb860);
    if (ev.kind === "glob" || ev.kind === "freeze") this.blaze(ev.at, 14, 0xbfeaff);
    if (ev.kind === "bump" && !this.comfort.calm) this.shake = Math.max(this.shake, ev.power * 0.8);
    if (ev.kind === "chomp") this.shake = 1;
    if (ev.kind === "ping") this.look.ping.value.set(...ev.at, 0.1);
    if (ev.kind === "back") this.chase = null;
    if (ev.kind === "lamp") {
      const up = norm(ev.at);
      const f = frameAt(ev.at, 1);
      let best: V3 | null = null;
      for (const a of [0, 1.6, 3.1, 4.7]) {
        const d: V3 = norm([
          f.x[0] * Math.cos(a) + f.z[0] * Math.sin(a) - up[0] * 0.8,
          f.x[1] * Math.cos(a) + f.z[1] * Math.sin(a) - up[1] * 0.8,
          f.x[2] * Math.cos(a) + f.z[2] * Math.sin(a) - up[2] * 0.8,
        ]);
        const t = g.ground.ray(ev.at, d, 9);
        if (t < 0) continue;
        best = [ev.at[0] + d[0] * t, ev.at[1] + d[1] * t, ev.at[2] + d[2] * t];
        if (t > 2.2) break;
      }
      if (best && len(ev.at) > 45) {
        this.lamps.push(best);
        const i = (this.lamps.length - 1) % 24;
        this.lampSet?.set(i, stand(m4, best, up, f.z, 1));
      }
    }
  }
  private blaze(at: V3, power: number, colour: number) {
    this.flash.at.set(...at);
    this.flash.power = power;
    this.flash.colour.set(colour);
  }

  /** Remember where the machine was before a step, to draw between steps. */
  mark() {
    const g = this.game;
    if (!g) return;
    this.lastP.set(...g.rig.p);
    this.lastQ.set(...g.rig.q);
  }

  setMode(m: Scene) {
    this.mode = m;
    this.modeTime = 0;
    if (m === "map") this.makeMap();
    else this.dropMap();
  }

  /** Draw one frame. `part` is how far between the last two steps this moment is. */
  frame(dt: number, part: number, paused: boolean) {
    const g = this.game;
    if (this.lost || !g) return;
    const { rig } = g;
    const move = paused ? 0 : dt;
    this.time += move;
    this.modeTime += dt;
    this.look.time.value = this.time;
    this.p.set(...rig.p);
    if (this.lastP.distanceTo(this.p) < 3) this.p.lerpVectors(this.lastP, this.p, part);
    this.q.set(...rig.q);
    this.q.copy(this.lastQ.clone().slerp(this.q, part));
    this.look.rig.value.copy(this.p);

    this.aimCamera(g, dt, paused);
    this.camera.updateMatrixWorld();
    const eye = this.camera.position;
    const er = eye.length();
    up.copy(eye).multiplyScalar(1 / Math.max(1, er));
    const R = g.ground.radius;
    // How much sky is there to see from here?
    const inOpen =
      er > R - 18 &&
      (er > R + 14 || g.ground.ray([eye.x, eye.y, eye.z], [up.x, up.y, up.z], 40) < 0);
    this.out += ((inOpen ? 1 : 0) - this.out) * Math.min(1, dt * 2.2);
    if (this.modeTime < 0.05) this.out = inOpen ? 1 : 0;
    this.deep = 1 - this.out;
    this.look.deep.value = this.deep;
    const night = R > 150 ? THREE.MathUtils.smoothstep(-up.y, -0.12, 0.3) : 0;
    this.night = night;
    this.light(g, dt, er, R);
    this.look.clear.value = this.mode === "play" ? 2.4 : 0;

    this.ground.update([eye.x, eye.y, eye.z], this.mode === "map" ? [eye.x, eye.y, eye.z] : rig.p);
    if (this.ground.shell) this.ground.shell.visible = this.mode === "map" || er > R - 14;
    this.rig.update(g, this.p, this.q, move, this.comfort.calm);
    // Pressed right up against it, better to see the wall than the inside of the engine.
    this.rig.group.visible =
      this.mode !== "map" && !(this.mode === "play" && (this.chase?.near ?? 9) < 2.3);
    if (this.mode !== "map") this.crew.update(g, move, this.shakeNow > 0.2 || rig.cutting !== null);
    if (this.mode === "party") for (const p of this.crew.people.values()) p.pose("cheer");
    this.refresh(g);
    this.creatures(g, move);
    if (!paused) {
      const nose = ahead(rig);
      const back: V3 = [-nose[0], -nose[1], -nose[2]];
      this.effects.spray(
        g,
        [this.p.x + nose[0] * 3, this.p.y + nose[1] * 3, this.p.z + nose[2] * 3],
        back,
        dt,
      );
      this.effects.update(dt, g);
    }
    const w = this.look.ping.value;
    if (w.w > 0) {
      w.w += dt * 48;
      if (w.w > 95) w.w = -1;
    }
    // Small things people might bump over.
    g.decor.forEach((d, i) => {
      if (this.broken.has(i) || !/lamp_old|crates|^root$|arch/.test(d.model)) return;
      const k = d.model === "arch" ? 0 : 2.4;
      if (k && Math.hypot(d.at[0] - rig.p[0], d.at[1] - rig.p[1], d.at[2] - rig.p[2]) < k) {
        this.broken.add(i);
        this.effects.stones(d.at, 7, 6, 0.25);
      }
    });
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
  }

  private shakeNow = 0;
  private aimCamera(g: Game, dt: number, paused: boolean) {
    const cam = this.camera;
    const { rig } = g;
    if (this.mode === "title") {
      // Swing slowly round the machine at the edge of the pit, with the round land behind.
      const f = frameAt(rig.p, 0);
      const t = this.modeTime;
      // From the side that has the ship standing behind.
      const off: V3 = [rig.p[0] - SITE.pad[0], rig.p[1] - SITE.pad[1], rig.p[2] - SITE.pad[2]];
      const side = Math.atan2(
        off[0] * f.z[0] + off[1] * f.z[1] + off[2] * f.z[2],
        off[0] * f.x[0] + off[1] * f.x[1] + off[2] * f.x[2],
      );
      const a = side + 0.45 + Math.sin(t * 0.08) * 0.35;
      const r = this.wide < 0.8 ? 14.5 : 11.5;
      const h = 3.6;
      cam.position.set(
        rig.p[0] + (f.x[0] * Math.cos(a) + f.z[0] * Math.sin(a)) * r + f.y[0] * h,
        rig.p[1] + (f.x[1] * Math.cos(a) + f.z[1] * Math.sin(a)) * r + f.y[1] * h,
        rig.p[2] + (f.x[2] * Math.cos(a) + f.z[2] * Math.sin(a)) * r + f.y[2] * h,
      );
      cam.up.set(...f.y);
      v.set(rig.p[0] + f.y[0] * 1.6, rig.p[1] + f.y[1] * 1.6, rig.p[2] + f.y[2] * 1.6);
      cam.lookAt(v);
      return;
    }
    if (this.mode === "party") {
      const pad = SITE.pad;
      const f = frameAt(pad, 0);
      const a = 0.6 + this.modeTime * 0.11;
      const r = this.wide < 0.8 ? 27 : 21;
      cam.position.set(
        pad[0] + (f.x[0] * Math.cos(a) + f.z[0] * Math.sin(a)) * r + f.y[0] * 7,
        pad[1] + (f.x[1] * Math.cos(a) + f.z[1] * Math.sin(a)) * r + f.y[1] * 7,
        pad[2] + (f.x[2] * Math.cos(a) + f.z[2] * Math.sin(a)) * r + f.y[2] * 7,
      );
      cam.up.set(...f.y);
      cam.lookAt(pad[0] + f.y[0] * 5, pad[1] + f.y[1] * 5, pad[2] + f.y[2] * 5);
      return;
    }
    if (this.mode === "map") {
      const R = g.ground.radius;
      const a = this.modeTime * 0.16 + 0.4;
      const r = R * (this.wide < 0.8 ? 4.1 : 2.9);
      cam.position.set(Math.cos(a) * r, R * 0.35, Math.sin(a) * r);
      cam.up.set(0, 1, 0);
      cam.lookAt(0, this.wide < 0.8 ? -R * 0.35 : 0, 0);
      if (this.wide >= 0.8) cam.rotateY(-0.2);
      return;
    }
    if (!this.chase) this.chase = newChase(g);
    const c = this.chase;
    if (!paused)
      stepChase(c, g, Math.min(dt, 0.05), {
        back: this.wide < 0.8 ? 10.5 : 9.2,
        calm: this.comfort.calm,
      });
    cam.position.set(...c.eye);
    cam.up.set(...c.up);
    v.set(...c.look);
    cam.lookAt(v);
    // The ground's trembling reaches the camera, a little.
    this.shake = Math.max(0, this.shake - dt * 2.6);
    const cut = rig.cutting !== null ? 0.05 + rig.bite * (g.input.hard ? 0.09 : 0.04) : 0;
    this.shakeNow = Math.max(this.shake * this.shake, g.quake * 0.5, cut);
    const k = this.shakeNow * (this.comfort.calm ? 0.12 : 1);
    if (k > 0.001 && !paused) {
      const t = this.time;
      cam.rotateX(Math.sin(t * 37) * 0.012 * k + Math.sin(t * 61) * 0.008 * k);
      cam.rotateY(Math.sin(t * 43 + 2) * 0.012 * k);
      cam.rotateZ(Math.sin(t * 31 + 4) * 0.014 * k);
    }
    // Speed opens the view.
    const want =
      (this.wide < 0.8 ? 76 : this.wide < 1.3 ? 70 : 62) +
      (this.comfort.calm ? 0 : Math.min(9, Math.max(0, len(rig.v) - 7) * 1.1));
    if (Math.abs(want - cam.fov) > 0.05) {
      cam.fov += (want - cam.fov) * Math.min(1, dt * 3);
      cam.updateProjectionMatrix();
    }
  }

  private readonly lightList: Light[] = [];
  private lightTurn = 0;
  private light(g: Game, dt: number, er: number, R: number) {
    const { rig } = g;
    const out = this.out;
    const n = this.night;
    const space = this.mode === "map" ? 1 : THREE.MathUtils.smoothstep(er, R * 1.12, R * 1.5);
    const boil = g.chapter.no === 8 && R > 150 ? 1 : 0;
    this.sky.set(up, n, Math.max(out, space), space, boil, this.time);
    // Deep colours by what's round about: soil, ice, fire.
    const r = len(rig.p);
    fogA.set(0x1a110a);
    if (R > 150) {
      const ice =
        THREE.MathUtils.smoothstep(-rig.p[1], 90, 150) +
        (r > 128 && r < 158 && rig.p[0] < -60 ? 0.7 : 0);
      fogA.lerp(fogB.set(0x0f1d26), Math.min(1, ice));
      fogA.lerp(fogB.set(0x24100a), THREE.MathUtils.smoothstep(r, 118, 60) * 0.7);
    }
    if (rig.under > 0.5) fogA.set(0x0b2224);
    fogB.set(0xc9b48c).lerp(fogC.set(0x0b1519), n);
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(fogA).lerp(fogB, out);
    fog.density = THREE.MathUtils.lerp(rig.under > 0.5 ? 0.07 : 0.021, 0.0042, out) * (1 - space);
    // The hollow middle is one clear room.
    if (R > 150 && r < 32) fog.density = 0.007;
    this.renderer.setClearColor(fog.color);
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(1.3, n > 0.5 ? 1.3 : 0.95, out);
    this.hemi.position.copy(up);
    this.hemi.color.set(0x8f7a62).lerp(fogB.set(n > 0.5 ? 0x4a6a78 : 0xa8c4cf), out);
    this.hemi.groundColor.set(0x3c2a1c).lerp(fogB.set(n > 0.5 ? 0x141a18 : 0x6a5638), out);
    this.hemi.intensity = THREE.MathUtils.lerp(1.25, n > 0.5 ? 0.75 : 1.15, out);
    const env = out > 0.5 ? (n > 0.5 ? 1 : 0) : 2;
    this.scene.environment = this.rooms[env];
    this.scene.environmentIntensity = env === 2 ? 0.55 : env === 1 ? 0.6 : 0.75;
    // Sun by day, moon by night.
    if (n > 0.5) v.set(-0.5, -0.72, 0.42);
    else v.copy(this.sky.sun);
    v.normalize();
    this.sun.color.set(n > 0.5 ? 0xa9c6dc : 0xffdfae);
    this.sun.intensity =
      (n > 0.5 ? 1.15 : 3.3) *
      (this.mode === "map" ? 1 : Math.max(0, out - 0.05)) *
      (this.mode === "map" ? 1 : THREE.MathUtils.smoothstep(v.dot(up), -0.05, 0.25));
    this.sun.visible = this.sun.intensity > 0.01;
    this.sun.target.position.copy(this.mode === "map" ? ORIGIN : this.p);
    this.sun.position.copy(this.sun.target.position).addScaledVector(v, 95);
    // The machine's lamps.
    v.set(0, 0.85, -1.6).applyQuaternion(this.q).add(this.p);
    this.beam.position.copy(v);
    v2.set(0, -0.12, -1).applyQuaternion(this.q);
    this.beam.target.position.copy(v).addScaledVector(v2, 20);
    const low =
      rig.fuel <= 0 ? 0.45 + 0.3 * Math.sin(this.time * 13) * Math.sin(this.time * 7.3) : 1;
    const dark = Math.max(this.deep, n * 0.8);
    this.beam.intensity = (12 + 120 * dark) * low * (this.mode === "map" ? 0 : 1);
    this.aura.position.copy(this.p).addScaledVector(up, 1.7).addScaledVector(v2, -4.6);
    this.aura.intensity = 17 * dark * low;
    this.cone.position.copy(v).addScaledVector(v2, 1.3);
    this.cone.quaternion.copy(this.q);
    const cm = (this.cone.material as THREE.ShaderMaterial).uniforms;
    cm.k.value = 0.085 * dark * low;
    cm.t.value = this.time;
    this.cone.visible = dark > 0.05 && this.mode === "play";
    this.effects.setLight(
      ...(([a, b, c]) => [a, b, c] as const)(
        out > 0.5 && n < 0.5 ? [1, 0.95, 0.85] : [0.5, 0.43, 0.35],
      ),
    );

    // Loose lights go to whatever glows nearest.
    const list = this.lightList;
    const again = this.lightTurn++ % 8 === 0;
    if (again) list.length = 0;
    const eye = this.camera.position;
    const add = (at: readonly number[], colour: number, power: number, far: number) => {
      const d = Math.hypot(at[0] - this.p.x, at[1] - this.p.y, at[2] - this.p.z);
      if (d < 44)
        list.push({
          at: new THREE.Vector3(at[0], at[1], at[2]),
          colour,
          power,
          far: d / Math.sqrt(power),
          reach: far * 1.6,
        });
    };
    const lift = (p: V3, h: number): V3 => {
      const l = len(p) || 1;
      return [p[0] * (1 + h / l), p[1] * (1 + h / l), p[2] * (1 + h / l)];
    };
    if (again && dark > 0.3) {
      for (const p of this.lamps) add(lift(p, 1.9), 0xffb060, 26, 16);
      for (const e of g.embers) if (!e.got) add(lift(e.at, 0.8), 0xff6a20, 12, 10);
      for (const e of g.items)
        if (!e.got && e.model !== "pod")
          add(lift(e.at, 1.4), e.model === "ember_big" ? 0xff6a20 : 0xffe0b0, 16, 12);
      for (const e of g.items)
        if (!e.got && e.model === "pod") add(lift(e.at, 2.2), 0xffa95a, 30, 14);
      for (const c of g.crew) if (!c.aboard) add(lift(c.at, 2.3), 0xffc27a, 30, 14);
      for (const w of g.worms) add(w.body[2], 0x9cff60, w.cold > 0 ? 4 : 22, 14);
      if (g.surge.on) add(lift(g.surge.p, 1), 0xff5a14, 90, 22);
      g.decor.forEach((d, i) => {
        if (d.model === "lamp_old" && !this.broken.has(i)) add(lift(d.at, 3), 0xff7a2a, 24, 15);
        if (d.model === "bell") add(lift(d.at, 1.6), 0xffb060, 34, 18);
      });
      if (R > 150 && r < 60) add([0, 0, 0], 0xffb868, 520, 60);
      if (R > 150 && g.chapter.no <= 4) {
        const l = SITE.lava;
        add(lift(l, 1), 0xff5a18, 120, 34);
      }
    }
    if (again) list.sort((a, b) => a.far - b.far);
    const flash = this.flash.power > 0.5;
    this.spares.forEach((l, i) => {
      if (!l.visible) return;
      if (i === 0 && flash) {
        l.position.copy(this.flash.at);
        l.color.copy(this.flash.colour);
        l.intensity = this.flash.power;
        l.distance = 45;
        return;
      }
      const w = list[flash ? i - 1 : i];
      if (!w) {
        l.intensity *= 0.8;
        return;
      }
      if (l.position.distanceTo(w.at) > 3 && l.intensity > 0.6) {
        // Fade out before jumping elsewhere.
        l.intensity *= Math.max(0, 1 - dt * 9);
        return;
      }
      l.position.copy(w.at);
      l.color.set(w.colour);
      l.distance = w.reach;
      const flick = 0.92 + 0.08 * Math.sin(this.time * 9 + i * 3) * Math.sin(this.time * 5.3 + i);
      l.intensity += (w.power * flick - l.intensity) * Math.min(1, dt * 6);
    });
    this.flash.power *= Math.max(0, 1 - dt * 3.4);
    void eye;
    glow("soul").emissiveIntensity =
      (g.chapter.no > 6 || g.crew[5]?.aboard ? 4.5 : 1.6) + Math.sin(this.time * 1.4) * 0.9;
  }

  private creatures(g: Game, dt: number) {
    g.diggers.forEach((d, i) => {
      const o = this.diggers[i];
      if (!o) return;
      o.group.visible =
        d.mood !== "buried" &&
        Math.hypot(d.p[0] - this.p.x, d.p[1] - this.p.y, d.p[2] - this.p.z) < 75;
      if (o.group.visible) o.update(d, this.time, dt);
    });
    g.worms.forEach((w, i) => {
      const o = this.worms[i];
      if (!o) return;
      o.group.visible =
        Math.hypot(w.body[8][0] - this.p.x, w.body[8][1] - this.p.y, w.body[8][2] - this.p.z) < 70;
      if (o.group.visible) o.update(w.body, this.time + i * 3, w.cold > 0);
    });
    if (this.rocks) {
      for (let i = 0; i < 20; i++) {
        const k = g.rocks[i];
        if (!k) {
          this.rocks.hide(i);
          continue;
        }
        const t = Math.max(0, k.t);
        eu.set(k.spin[0] * t * 6, k.spin[1] * t * 6, k.spin[2] * t * 6);
        qq.setFromEuler(eu);
        this.rocks.set(i, m4.compose(v.set(...k.p), qq, v2.setScalar(k.r * 1.05)));
      }
      this.rocks.group.visible = g.rocks.length > 0;
    }
    if (this.armSet) {
      this.armSet.group.visible = len(g.rig.p) < 75;
      g.arms.forEach((a, i) => {
        this.armSet?.set(i, stand(m4, [0, 0, 0], a.axis, armDir(a), 1));
      });
    }
    if (this.lampSet) this.lampSet.group.visible = this.lamps.length > 0;
  }

  // --- The planet with every tunnel in it --------------------------------------
  private makeMap() {
    this.dropMap();
    const g = this.game;
    if (!g) return;
    const group = new THREE.Group();
    this.ghost = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      vertexShader:
        "varying vec3 vN; varying vec3 vV; varying vec3 vP; void main() { vec4 m = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-m.xyz); vP = position; gl_Position = projectionMatrix * m; }",
      fragmentShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main() { float r = 1.0 - max(0.0, dot(normalize(vN), normalize(vV)));
vec3 land = mix(vec3(0.62, 0.78, 0.86), vec3(0.55, 0.62, 0.3), smoothstep(-90.0, 60.0, vP.y));
gl_FragColor = vec4(land * (0.25 + 1.1 * pow(r, 1.6)), 0.1 + 0.85 * pow(r, 2.4));
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
    });
    const shell = this.ground.shell;
    if (shell) {
      shell.userData.real = shell.material;
      shell.material = this.ghost;
      shell.renderOrder = 4;
    } else {
      const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(g.ground.radius, 24), this.ghost);
      group.add(ball);
    }
    // Every way you dug, as one lit thread.
    const pts: THREE.Vector3[] = [];
    let last: V3 | null = null;
    const runs: THREE.Vector3[][] = [];
    for (const p of g.trail) {
      if (last && Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]) > 12) {
        if (pts.length > 1) runs.push(pts.splice(0));
        else pts.length = 0;
      }
      if (!pts.length || pts[pts.length - 1].distanceTo(v.set(...p)) > 4)
        pts.push(new THREE.Vector3(...p));
      last = p;
    }
    if (pts.length > 1) runs.push(pts);
    const core = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.4, 1.1, 0.35),
      toneMapped: true,
    });
    for (const run of runs) {
      const curve = new THREE.CatmullRomCurve3(run, false, "centripetal");
      group.add(
        new THREE.Mesh(new THREE.TubeGeometry(curve, Math.min(2400, run.length * 3), 2.4, 6), core),
      );
    }
    const heart = new THREE.Mesh(
      new THREE.SphereGeometry(g.ground.radius * 0.06, 24, 16),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.7, 0.7) }),
    );
    group.add(heart);
    this.mapGroup = group;
    this.scene.add(group);
  }
  private dropMap() {
    const shell = this.ground.shell;
    if (shell?.userData.real) {
      shell.material = shell.userData.real;
      shell.userData.real = null;
    }
    this.ghost?.dispose();
    this.ghost = null;
    this.mapGroup?.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    });
    this.mapGroup?.removeFromParent();
    this.mapGroup = null;
  }

  get ready() {
    return this.ground.ready && this.models.size > 0;
  }
  /** Where a place shows on screen: x and y from -1 to 1, and whether it is in front. */
  project(p: V3): { x: number; y: number; front: boolean } {
    v.set(...p).applyMatrix4(this.camera.matrixWorldInverse);
    const front = v.z < 0;
    v.applyMatrix4(this.camera.projectionMatrix);
    return { x: v.x, y: v.y, front };
  }
  get settled() {
    return this.ground.settled;
  }
  /** Keep the camera with the machine without drawing (for tests that skip ahead). */
  follow(dt: number) {
    const g = this.game;
    if (!g) return;
    if (!this.chase) this.chase = newChase(g);
    stepChase(this.chase, g, dt, { back: this.wide < 0.8 ? 10.5 : 9.2, calm: this.comfort.calm });
  }
  /** What a frame costs. */
  numbers() {
    const i = this.renderer.info;
    return {
      calls: i.render.calls,
      triangles: i.render.triangles,
      geometries: i.memory.geometries,
      textures: i.memory.textures,
      textureMB: Math.round((this.assets.bytes / 1048576) * 10) / 10,
      blocks: this.ground.blocksDrawn,
      level: this.level,
    };
  }

  dispose() {
    this.canvas.removeEventListener("webglcontextlost", this.whenLost);
    this.canvas.removeEventListener("webglcontextrestored", this.whenBack);
    this.dropMap();
    this.crew.clear();
    for (const { set } of this.placed.values()) set.dispose();
    for (const w of this.worms) w.dispose();
    for (const l of this.models.values()) for (const p of l) p.geometry.dispose();
    this.ground.dispose();
    this.rig.dispose();
    this.effects.dispose();
    this.sky.dispose();
    this.things.dispose();
    this.chipStone?.dispose();
    for (const t of this.rooms) t.dispose();
    this.sun.shadow.map?.dispose();
    this.beam.shadow.map?.dispose();
    this.assets.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
const ORIGIN = new THREE.Vector3();
const frustum = new THREE.Frustum();
const ball = new THREE.Sphere();
const up = new THREE.Vector3();
const v = new THREE.Vector3();
const v2 = new THREE.Vector3();
const m4 = new THREE.Matrix4();
const eu = new THREE.Euler();
const qq = new THREE.Quaternion();
const fogA = new THREE.Color();
const fogB = new THREE.Color();
const fogC = new THREE.Color();

export { above };
