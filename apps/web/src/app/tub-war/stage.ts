/**
 * The stage: one place, its water, its toys and the camera, driven by the
 * rules in fixed steps. Your finger goes straight into the water.
 */
import {
  type Battle,
  HAND,
  type Happening,
  type Kind,
  type Mound,
  PLACES,
  type PlaceId,
  type Player,
  STEP,
} from "@khelghar/tub-war";
import * as THREE from "three";
import { Assets } from "./assets";
import { Dog } from "./dog";
import { Fleet, skin } from "./fleet";
import { LOOKS } from "./places";
import { LEVELS, type Level, QUALITY } from "./quality";
import { Sea } from "./sea";
import { Dials, Spray } from "./spray";

export interface StageOptions {
  level: Level;
  /** Less camera shake and motion. */
  calm: boolean;
  onEvents: (events: Happening[], battle: Battle) => void;
  onFrame: (battle: Battle) => void;
  /** The picture stepped down by itself. */
  onLevel: (level: Level) => void;
  /** The browser took the picture away, or gave it back. */
  onLost: (lost: boolean) => void;
}

export interface Cost {
  calls: number;
  triangles: number;
  textures: number;
  bytes: number;
  step: number;
  ratio: number;
  level: Level;
}

const NEAR = 0.3;
const FAR = 160;
const COPY_VERTEX = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }`;
const COPY_FRAGMENT = `
uniform sampler2D uFrom; uniform sampler2D uDepth; varying vec2 vUv;
void main() {
  gl_FragColor = vec4(texture2D(uFrom, vUv).rgb, 1.0);
  gl_FragDepth = texture2D(uDepth, vUv).x;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Stage {
  readonly assets: Assets;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly camera = new THREE.PerspectiveCamera(50, 1, NEAR, FAR);
  private under = new THREE.Scene();
  private over = new THREE.Scene();
  private readonly copy = new THREE.Scene();
  private readonly copyMat: THREE.ShaderMaterial;
  private target: THREE.WebGLRenderTarget;
  private battle: Battle | null = null;
  private place: PlaceId | null = null;
  private sea: Sea | null = null;
  private fleet: Fleet | null = null;
  private dog: Dog | null = null;
  private spray: Spray;
  private readonly dials = new Dials();
  private readonly sunLight = new THREE.DirectionalLight(0xffffff, 2);
  private readonly sun = new THREE.Vector3(0, 1, 0);
  private readonly mats: THREE.Material[] = [];
  private scenery: THREE.Object3D[] = [];
  private frame = 0;
  private last = 0;
  private left = 0;
  private time = 0;
  private paused = false;
  private hidden = false;
  private gone = false;
  private lost = false;
  private level: Level;
  private ratio = 1;
  private shake = 0;
  private slow = 0;
  private readonly look = new THREE.Vector3(0, 0, 4);
  private readonly eye = new THREE.Vector3(0, 7, 18);
  private turn = 0;
  private wantTurn = 0;
  private zoom = 1;
  private far = 1;
  /** Slow motion while something big happens, 1 is normal. */
  private pace = 1;
  /** A pretend player with its hand in the water, for the title screen. */
  robot: Player | null = null;
  private readonly ray = new THREE.Raycaster();
  private readonly at = new THREE.Vector2();
  private pointer = -1;
  private others = new Map<number, { x: number; y: number }>();
  private readonly keys = new Set<string>();
  private readonly mark = new THREE.Vector3(0, 0, 6);
  private markShown = false;
  private readonly markMesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private stepCost = 0;
  private readonly watch: ResizeObserver;
  private readonly undo: (() => void)[] = [];

  constructor(
    private readonly box: HTMLElement,
    private readonly o: StageOptions,
  ) {
    this.level = o.level;
    const r = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: "high-performance",
      alpha: false,
      stencil: false,
    });
    this.renderer = r;
    r.toneMapping = THREE.NeutralToneMapping;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.info.autoReset = false;
    r.autoClear = false;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.domElement.className =
      "absolute inset-0 block h-full w-full touch-none select-none outline-none";
    r.domElement.tabIndex = 0;
    r.domElement.setAttribute(
      "aria-label",
      "The water. Drag to push a wave, press and hold for a swell.",
    );
    r.domElement.setAttribute("role", "application");
    box.prepend(r.domElement);
    this.assets = new Assets(r);
    this.spray = new Spray(QUALITY[this.level].spray);
    this.target = this.makeTarget();
    this.copyMat = new THREE.ShaderMaterial({
      vertexShader: COPY_VERTEX,
      fragmentShader: COPY_FRAGMENT,
      uniforms: { uFrom: { value: null }, uDepth: { value: null } },
      depthTest: true,
      depthWrite: true,
      depthFunc: THREE.AlwaysDepth,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.copyMat);
    quad.frustumCulled = false;
    this.copy.add(quad);
    this.markMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.82, 1, 40),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.75,
        depthTest: false,
      }),
    );
    this.markMesh.rotation.x = -Math.PI / 2;
    this.markMesh.visible = false;
    this.markMesh.renderOrder = 11;
    this.shadows();
    this.watch = new ResizeObserver(() => this.resize());
    this.watch.observe(box);
    this.resize();
    this.listen();
    this.frame = requestAnimationFrame(this.loop);
  }

  private makeTarget() {
    const t = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      samples: QUALITY[this.level].samples,
      depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType),
    });
    return t;
  }

  private shadows() {
    const q = QUALITY[this.level];
    const l = this.sunLight;
    l.castShadow = q.shadow > 0;
    l.shadow.mapSize.set(q.shadow, q.shadow);
    l.shadow.camera.near = 1;
    l.shadow.camera.far = 60;
    const s = l.shadow.camera;
    s.left = s.bottom = -13;
    s.right = s.top = 13;
    s.updateProjectionMatrix();
    l.shadow.bias = -0.0008;
    l.shadow.normalBias = 0.04;
    l.shadow.radius = 3;
    l.shadow.map?.dispose();
    l.shadow.map = null;
  }

  // --- Setting up -----------------------------------------------------------------

  /** Get everything a battle needs, then show it. Resolves false if something newer took over. */
  async show(battle: Battle, more: Iterable<Kind> = []): Promise<boolean> {
    const place = battle.def.place;
    this.pending = battle;
    const { assets } = this;
    const kinds = new Set<Kind>([...battle.ships.map((s) => s.kind), ...more]);
    for (const w of battle.def.waves) for (const s of w.ships) kinds.add(s.kind);
    if (battle.def.goal.type === "plug") kinds.add("plug");
    if (battle.def.waves.some((w) => w.ships.some((s) => s.kind === "layer" || s.kind === "whale")))
      kinds.add("bomb");
    const look = LOOKS[place];
    const [ripple, foam, room, light, model, skins, dogReady] = await Promise.all([
      assets.picture("ripple.png", false),
      assets.picture("foam.webp", false),
      assets.picture(`${place}.webp`),
      assets.light(place),
      assets.model(place),
      Promise.all([skin(assets, `${place}shell`), skin(assets, place)]),
      battle.def.forces?.dog ? Dog.fetch(assets) : null,
    ]);
    if (this.gone || this.pending !== battle) return false;
    const sun = new THREE.Vector3(...look.sun).normalize();
    const sea = new Sea(
      battle.water,
      place,
      QUALITY[this.level].mesh,
      { ripple, foam, room },
      look.tint,
    );
    const fleet = await Fleet.load(assets, battle, sea, sun, kinds, this.o.calm);
    if (this.gone || this.pending !== battle) {
      sea.dispose();
      fleet.dispose();
      return false;
    }
    // The place we've left can go from the graphics card.
    if (this.place && this.place !== place) assets.drop([this.place, `${this.place}shell`]);
    this.clear();
    this.battle = battle;
    this.place = place;
    this.sea = sea;
    this.fleet = fleet;
    this.sun.copy(sun);
    const color = new THREE.Color(look.sunColor);
    const ambient = new THREE.Color(...look.ambient);
    room.mapping = THREE.EquirectangularReflectionMapping;
    this.under.background = room;
    this.under.backgroundIntensity = look.room;
    this.under.environment = light;
    this.under.environmentIntensity = look.round;
    this.sunLight.color.copy(color);
    this.sunLight.intensity = look.sunPower;
    this.renderer.toneMappingExposure = look.exposure;
    this.under.add(this.sunLight, this.sunLight.target, fleet.root);
    sea.light({
      sun,
      color: color.clone().multiplyScalar(look.sunPower / 3),
      ambient,
      turn: 0,
      room: look.room,
      near: NEAR,
      far: FAR,
    });
    sea.below = this.target;
    this.spray.light(ambient, color);
    this.over.add(sea.mesh, this.spray.mesh, this.dials.mesh, this.markMesh);
    this.dress(
      place,
      model,
      skins as [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial],
      battle.def.mounds ?? [],
    );
    if (dogReady) {
      this.dog = new Dog(dogReady, sea, sun);
      this.under.add(this.dog.root);
    }
    this.aim(0, true);
    this.renderer.compile(this.under, this.camera);
    return true;
  }
  private pending: Battle | null = null;

  private dress(
    place: PlaceId,
    model: THREE.Group,
    [shell, props]: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial],
    mounds: Mound[],
  ) {
    const { sea } = this;
    if (!sea) return;
    const shine = LOOKS[place].shine;
    sea.soak(shell, this.sun, shine);
    sea.soak(props, this.sun, shine);
    this.mats.push(shell, props);
    const root = model.clone(true);
    const wear = (o: THREE.Object3D, casts: boolean) => {
      o.traverse((x) => {
        const m = x as THREE.Mesh;
        if (!m.isMesh) return;
        m.material = (m.material as THREE.Material).name.endsWith("shell") ? shell : props;
        m.receiveShadow = true;
        m.castShadow = casts;
      });
    };
    for (const kind of ["sponge", "plate", "bowl", "cup", "rock"]) {
      const from = root.getObjectByName(kind);
      if (!from) continue;
      from.removeFromParent();
      for (const m of mounds) {
        if (m.kind !== kind) continue;
        const deep = PLACES[place].deep;
        const g = new THREE.Group();
        const c = from.clone(true);
        c.position.set(0, 0, 0);
        g.add(c);
        const sy = m.kind === "rock" ? m.top + deep * 0.6 : m.top + deep;
        g.scale.set(m.rx, sy, m.rz);
        g.position.set(m.x, m.top, m.z);
        g.rotation.y = -(m.turn ?? 0) * Math.PI * 2;
        wear(g, true);
        this.under.add(g);
        this.scenery.push(g);
      }
    }
    wear(root, false);
    for (const n of ["statue", "props"]) {
      const o = root.getObjectByName(n);
      if (o) wear(o, true);
    }
    const lamps = root.getObjectByName("lamps");
    if (lamps) {
      const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.4, 1.7) });
      this.mats.push(glow);
      lamps.traverse((x) => {
        if ((x as THREE.Mesh).isMesh) (x as THREE.Mesh).material = glow;
      });
    }
    this.under.add(root);
    this.scenery.push(root);
  }

  private clear() {
    this.fleet?.dispose();
    this.sea?.dispose();
    this.dog?.dispose();
    this.dog = null;
    for (const m of this.mats.splice(0)) m.dispose();
    this.under.clear();
    this.over.clear();
    this.scenery = [];
    this.turn = this.wantTurn = 0;
    this.zoom = 1;
    this.shake = 0;
    this.pace = 1;
  }

  // --- The loop --------------------------------------------------------------------

  private readonly loop = (now: number) => {
    if (this.gone) return;
    this.frame = requestAnimationFrame(this.loop);
    const gap = Math.min(0.25, (now - this.last) / 1000 || 0);
    this.last = now;
    if (this.hidden || this.lost || !this.battle || !this.sea) return;
    if (!this.paused) this.play(gap);
    this.draw(this.paused ? 0 : gap);
    this.pacing(gap);
  };

  private play(gap: number) {
    const { battle } = this;
    if (!battle) return;
    this.steer(gap);
    this.left = Math.min(this.left + gap * this.pace, 0.2);
    let n = 0;
    const from = performance.now();
    while (this.left >= STEP) {
      this.left -= STEP;
      this.robot?.play(battle);
      battle.step();
      n++;
    }
    if (n) this.stepCost += ((performance.now() - from) / n - this.stepCost) * 0.05;
    if (battle.events.length) {
      const events = battle.events.splice(0);
      for (const e of events) this.show_(e);
      this.o.onEvents(events, battle);
    }
    this.o.onFrame(battle);
  }

  private show_(e: Happening) {
    const { spray } = this;
    const [vx, vz] = e.kind === "flick" ? (e.note ?? "0,0").split(",").map(Number) : [0, 0];
    if (e.kind === "plop") spray.splash(e.x, e.y, e.z, e.size * 0.7);
    else if (e.kind === "flick") {
      for (let i = 0; i < 3; i++)
        spray.splash(
          e.x + (Math.random() - 0.5) * 2,
          0.4 + 0.5 * e.size,
          e.z + (Math.random() - 0.5),
          0.5 * e.size,
          vx * 0.55,
          vz * 0.55,
        );
    } else if (e.kind === "slap") spray.splash(e.x, 0.1, e.z, 0.4 + e.size * 0.5);
    else if (e.kind === "slam") {
      for (let i = 0; i < 5 * e.size; i++) {
        const a = Math.random() * 6.28;
        spray.splash(e.x + Math.cos(a) * e.size, 0.3, e.z + Math.sin(a) * e.size, 0.9 * e.size);
      }
      this.jolt(0.5 * e.size);
    } else if (e.kind === "boom") {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * 6.28;
        spray.splash(e.x + Math.cos(a), 0.4, e.z + Math.sin(a), 1.1 * e.size);
      }
      spray.bubbles(e.x, 0.2, e.z, 26, 3.2);
      if (e.note !== "torpedo") spray.puff(e.x, 0.9, e.z, 0, 1.4, 0, 2.4);
      this.jolt(0.85 * e.size);
    } else if (e.kind === "shot") {
      if (e.note === "cork") spray.puff(e.x, e.y, e.z, 0, 0.5, 0, 0.9);
      else if (e.note === "pea") spray.puff(e.x, e.y, e.z, 0, 0.3, 0, 0.3);
    } else if (e.kind === "hit") {
      spray.sparks(e.x, e.y, e.z, Math.round(2 + e.size * 9));
      if (e.size > 0.2) spray.splash(e.x, e.y, e.z, e.size * 0.5);
    } else if (e.kind === "ram" || e.kind === "bump") {
      spray.splash(e.x, e.y, e.z, e.size * 0.8);
      if (e.kind === "ram") {
        spray.sparks(e.x, 0.6, e.z, 12);
        this.jolt(e.size * 0.5);
      }
    } else if (e.kind === "sink") {
      spray.bubbles(e.x, 0.1, e.z, 20, 2.4);
      spray.splash(e.x, 0, e.z, 0.8);
    } else if (e.kind === "spawn") {
      for (let i = 0; i < 4; i++)
        spray.splash(e.x + (Math.random() - 0.5) * 2, 0, e.z + (Math.random() - 0.5) * 2, 0.9);
    }
  }

  private jolt(k: number) {
    if (!this.o.calm) this.shake = Math.min(1, this.shake + k);
  }

  private draw(dt: number) {
    const { renderer: r, sea, fleet, battle, camera } = this;
    if (!sea || !battle || !fleet) return;
    this.time += dt;
    this.aim(dt, false);
    this.weather(dt);
    fleet.update(dt, this.time, this.spray, this.dials);
    this.dog?.update(battle, dt, this.time, this.spray);
    this.spray.update(dt, camera);
    sea.update(this.time);
    r.info.reset();
    r.setRenderTarget(this.target);
    r.clear();
    r.render(this.under, camera);
    r.setRenderTarget(null);
    r.clear();
    this.copyMat.uniforms.uFrom.value = this.target.texture;
    this.copyMat.uniforms.uDepth.value = this.target.depthTexture;
    r.render(this.copy, camera);
    r.render(this.over, camera);
  }

  /** Steam, rain, taps, jets and suds: whatever the place throws about. */
  private weather(dt: number) {
    const { battle, spray, place } = this;
    if (!battle || !place || !dt) return;
    const f = battle.def.forces;
    const p = PLACES[place];
    const chance = (perSecond: number) => Math.random() < perSecond * dt;
    if (LOOKS[place].steam && chance(5)) {
      const z = this.look.z + 2 - Math.random() * 16;
      spray.add(
        "mist",
        (Math.random() - 0.5) * p.hx * 1.8,
        0.4,
        z,
        (Math.random() - 0.5) * 0.3,
        0.75,
        0,
        0.7,
        3.4,
        0.5,
      );
    }
    if (f?.tap && battle.tapOn > 0)
      for (let i = 0; i < 3; i++) {
        const a = Math.random() * 6.28;
        spray.add(
          "drop",
          f.tap.x + Math.cos(a) * 0.3,
          0.2,
          f.tap.z + Math.sin(a) * 0.3,
          Math.cos(a) * 2.4,
          1.6 + Math.random() * 2,
          Math.sin(a) * 2.4,
          0.05,
          0.6,
        );
        spray.add(
          "drop",
          f.tap.x + (Math.random() - 0.5) * 0.5,
          5.4,
          f.tap.z + (Math.random() - 0.5) * 0.5,
          0,
          -7,
          0,
          0.13,
          0.5,
        );
        if (f.tap.hot && chance(9))
          spray.add(
            "mist",
            f.tap.x,
            0.5,
            f.tap.z,
            Math.random() - 0.5,
            1.2,
            Math.random() - 0.5,
            0.6,
            2.2,
            0.8,
          );
      }
    for (const j of f?.jets ?? [])
      if (battle.time % (j.on + j.off) < j.on)
        for (let i = 0; i < 2; i++) {
          const a = Math.random() * 6.28;
          spray.add(
            "drop",
            j.x + Math.cos(a) * 0.2,
            0.1,
            j.z + Math.sin(a) * 0.2,
            Math.cos(a) * 1.5,
            5 + Math.random() * 2.5,
            Math.sin(a) * 1.5,
            0.07,
            1.25,
          );
        }
    if (f?.rain)
      for (let i = 0; i < 2; i++) {
        if (!chance(f.rain * 1.6)) continue;
        const a = Math.random() * 6.28;
        const d = Math.sqrt(Math.random()) * p.hx;
        spray.add("drop", Math.cos(a) * d, 7, Math.sin(a) * d, 0.4, -9, 0, 0.035, 0.62);
        const b = Math.random() * 6.28;
        spray.splash(Math.cos(b) * d, 0.05, Math.sin(b) * d, 0.04);
      }
    for (const fog of f?.fog ?? [])
      if (chance(26)) {
        const a = Math.random() * 6.28;
        const d = Math.sqrt(Math.random()) * fog.r;
        spray.add(
          "bubble",
          fog.x + Math.cos(a) * d,
          0.1 + Math.random() * 0.8,
          fog.z + Math.sin(a) * d,
          0,
          0.1,
          0,
          0.12 + Math.random() * 0.3,
          2.4,
        );
      }
    if (f?.gale && battle.galeOn > 0.1) {
      const l = Math.hypot(f.gale.dx, f.gale.dz);
      for (let i = 0; i < 2; i++) {
        const d = Math.random() * 8;
        spray.add(
          "mist",
          f.gale.x + (f.gale.dx / l) * d,
          0.4 + Math.random(),
          f.gale.z + (f.gale.dz / l) * d + (Math.random() - 0.5) * 6,
          (f.gale.dx / l) * 9,
          0,
          (f.gale.dz / l) * 9,
          0.3,
          0.7,
          0.5,
        );
      }
    }
    if (battle.drainOn > 0 && f?.drain && chance(20))
      spray.bubbles(f.drain.x, battle.water.bedAt(f.drain.x, f.drain.z) + 0.6, f.drain.z, 2, 1.4);
    const w = battle.whale;
    if (w) {
      const b = w.ship.body;
      if (w.mood === "rise") spray.bubbles(b.x, 0.1, b.z, 4, 5);
      if (w.mood === "stun" && chance(14))
        spray.puff(b.x + b.r[2] * 4.4, 0.8, b.z + b.r[8] * 4.4, 0, 1, 0, 1);
      if (w.mood === "gape" && chance(30)) {
        const d = 4 + Math.random() * 6;
        const off = (Math.random() - 0.5) * 4;
        spray.add(
          "mist",
          b.x + b.r[2] * d + b.r[8] * off,
          0.25,
          b.z + b.r[8] * d - b.r[2] * off,
          -b.r[2] * 4,
          0,
          -b.r[8] * 4,
          0.16,
          0.6,
          0.2,
        );
      }
    }
  }

  // --- Camera ----------------------------------------------------------------------

  /** Low, near the water, behind your fleet, with the nearest trouble in view. */
  private aim(dt: number, now: boolean) {
    const { battle, camera } = this;
    if (!battle || !this.place) return;
    const p = PLACES[this.place];
    let x = 0;
    let z = 0;
    let n = 0;
    for (const s of battle.ships)
      if (s.side === "tin" && !s.body.sunk && !s.gone) {
        x += s.body.x;
        z += s.body.z;
        n++;
      }
    if (n) {
      x /= n;
      z /= n;
    } else {
      x = this.look.x;
      z = this.look.z;
    }
    let far = -99;
    for (const s of battle.ships)
      if (s.side === "pirate" && !s.body.sunk && !s.gone && s.body.z < z + 3)
        far = Math.max(far, s.body.z);
    const wide = camera.aspect > 1;
    // Between the fleet and whoever is nearest ahead of it.
    const lead = far > -90 ? Math.max(-7, (far - z) * 0.42) : -3;
    const tx = x * (wide ? 0.45 : 0.62);
    const tz = Math.min(p.hz - 6, Math.max(-p.hz + 8, z + lead - (wide ? 0.8 : 2.4)));
    const k = now ? 1 : 1 - Math.exp(-dt * 1.15);
    this.look.x += (tx - this.look.x) * k;
    this.look.z += (tz - this.look.z) * k;
    this.turn += (this.wantTurn - this.turn) * (now ? 1 : 1 - Math.exp(-dt * 7));
    // Step back when the fleet spreads out, so nobody is cut off at the side.
    const slope = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
    const base = wide ? 11.2 : 14;
    let need = base;
    for (const s of battle.ships) {
      if (s.side === "none" || s.body.sunk || s.gone || s.home) continue;
      if (s.side === "pirate" && Math.abs(s.body.z - z) > 9) continue;
      const off = Math.abs(s.body.x - this.look.x) + s.spec.hull.long * 0.3;
      need = Math.max(need, (off / slope) * 0.94 + s.body.z - this.look.z);
    }
    const room = Math.min(1.55, need / base);
    this.far += (room - this.far) * (now ? 1 : 1 - Math.exp(-dt * 0.9));
    const back = base * this.zoom * this.far;
    const high = (wide ? 5.4 : 7.9) * this.zoom * (0.35 + 0.65 * this.far);
    const a = this.turn;
    this.eye.set(this.look.x + Math.sin(a) * back, high, this.look.z + Math.cos(a) * back);
    camera.position.copy(this.eye);
    if (this.shake > 0) {
      const s = this.shake * this.shake * 0.35;
      camera.position.x += Math.sin(this.time * 61) * s;
      camera.position.y += Math.sin(this.time * 73) * s;
      this.shake = Math.max(0, this.shake - dt * 1.9);
    }
    camera.lookAt(this.look.x, wide ? 0.2 : -0.6, this.look.z);
    camera.updateMatrixWorld();
    // The shadow map covers what's in view.
    const l = this.sunLight;
    l.target.position.set(this.look.x, 0, this.look.z - 1);
    l.position.copy(l.target.position).addScaledVector(this.sun, 30);
    l.target.updateMatrixWorld();
  }

  // --- Hands ------------------------------------------------------------------------

  /** Where on the water a spot on the screen is. */
  private spot(x: number, y: number): THREE.Vector3 | null {
    const b = this.renderer.domElement.getBoundingClientRect();
    this.at.set(((x - b.left) / b.width) * 2 - 1, -((y - b.top) / b.height) * 2 + 1);
    this.ray.setFromCamera(this.at, this.camera);
    const { origin: o, direction: d } = this.ray.ray;
    if (d.y > -0.02) return null;
    const t = (0.25 - o.y) / d.y;
    return new THREE.Vector3(o.x + d.x * t, 0, o.z + d.z * t);
  }

  private listen() {
    const el = this.renderer.domElement;
    const on = <K extends keyof HTMLElementEventMap>(
      t: EventTarget,
      name: K | string,
      f: (e: never) => void,
      options?: AddEventListenerOptions,
    ) => {
      t.addEventListener(name, f as EventListener, options);
      this.undo.push(() => t.removeEventListener(name, f as EventListener, options));
    };
    on(el, "pointerdown", (e: PointerEvent) => {
      if (this.paused || this.robot) return;
      el.focus({ preventScroll: true });
      this.markShown = false;
      this.others.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* the finger has already gone */
      }
      if (e.button === 2 || this.others.size === 2) {
        // Two fingers, or the right button, look round.
        if (this.pointer >= 0) this.battle?.lift();
        this.pointer = -2;
        return;
      }
      if (this.pointer !== -1) return;
      const p = this.spot(e.clientX, e.clientY);
      if (!p || !this.battle) return;
      this.pointer = e.pointerId;
      this.battle.touch(p.x, p.z);
    });
    on(el, "pointermove", (e: PointerEvent) => {
      const old = this.others.get(e.pointerId);
      if (!old) return;
      if (this.pointer === -2) {
        const others = [...this.others.entries()].filter(([id]) => id !== e.pointerId);
        if (others.length) {
          const o = others[0][1];
          const was = Math.hypot(old.x - o.x, old.y - o.y);
          const is = Math.hypot(e.clientX - o.x, e.clientY - o.y);
          if (was > 20) this.zoom = Math.min(1.35, Math.max(0.7, this.zoom * (was / is)));
        }
        this.wantTurn = Math.min(1.1, Math.max(-1.1, this.wantTurn - (e.clientX - old.x) * 0.004));
      } else if (e.pointerId === this.pointer) {
        const p = this.spot(e.clientX, e.clientY);
        if (p) this.battle?.move(p.x, p.z);
      }
      old.x = e.clientX;
      old.y = e.clientY;
    });
    const up = (e: PointerEvent) => {
      this.others.delete(e.pointerId);
      if (e.pointerId === this.pointer) {
        this.battle?.lift();
        this.pointer = -1;
      }
      if (this.pointer === -2 && this.others.size === 0) this.pointer = -1;
    };
    on(el, "pointerup", up);
    on(el, "pointercancel", up);
    on(el, "contextmenu", (e: Event) => e.preventDefault());
    on(
      el,
      "wheel",
      (e: WheelEvent) => {
        if (this.paused) return;
        e.preventDefault();
        this.zoom = Math.min(1.35, Math.max(0.7, this.zoom * (1 + e.deltaY * 0.0008)));
      },
      { passive: false },
    );
    on(window, "keydown", (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest?.("input,textarea,select,button,a");
      if (typing || this.paused || this.robot) return;
      const k = KEYS[e.key.toLowerCase()];
      if (!k) return;
      e.preventDefault();
      this.keys.add(k);
      if (k !== "turnL" && k !== "turnR") this.markShown = true;
      if (k === "hand" && !e.repeat && this.pointer === -1)
        this.battle?.touch(this.mark.x, this.mark.z);
    });
    on(window, "keyup", (e: KeyboardEvent) => {
      const k = KEYS[e.key.toLowerCase()];
      if (!k) return;
      if (k === "hand" && this.keys.has("hand") && this.pointer === -1) this.battle?.lift();
      this.keys.delete(k);
    });
    on(window, "blur", () => this.release());
    on(document, "visibilitychange", () => {
      this.hidden = document.visibilityState === "hidden";
      if (this.hidden) this.release();
    });
    on(el, "webglcontextlost", (e: Event) => {
      e.preventDefault();
      this.lost = true;
      this.o.onLost(true);
    });
    on(el, "webglcontextrestored", () => {
      // Three puts its own things back; ours are drawn afresh each frame.
      this.lost = false;
      this.last = performance.now();
      this.o.onLost(false);
    });
  }

  private release() {
    this.keys.clear();
    this.others.clear();
    if (this.battle?.hand.down) this.battle.lift();
    this.pointer = -1;
  }

  /** Keys move a ring over the water; space puts the hand in. */
  private steer(dt: number) {
    const { keys, mark, battle } = this;
    if (keys.has("turnL")) this.wantTurn = Math.min(1.1, this.wantTurn + dt * 1.2);
    if (keys.has("turnR")) this.wantTurn = Math.max(-1.1, this.wantTurn - dt * 1.2);
    this.markMesh.visible = this.markShown && !!battle;
    if (!battle || !this.markShown) return;
    let x = (keys.has("right") ? 1 : 0) - (keys.has("left") ? 1 : 0);
    let z = (keys.has("down") ? 1 : 0) - (keys.has("up") ? 1 : 0);
    const l = Math.hypot(x, z);
    if (l) {
      const c = Math.cos(this.turn);
      const s = Math.sin(this.turn);
      [x, z] = [(x * c + z * s) / l, (z * c - x * s) / l];
      const v = keys.has("hand") ? HAND.fast : 11;
      const nx = mark.x + x * v * dt;
      const nz = mark.z + z * v * dt;
      if (battle.water.roomAt(nx, nz) > 0.2) mark.set(nx, 0, nz);
      else if (battle.water.roomAt(mark.x, mark.z) <= 0.2) mark.set(0, 0, this.look.z + 2);
    }
    if (keys.has("hand")) battle.move(mark.x, mark.z);
    const probe = { eta: 0, rise: 0, sx: 0, sz: 0, u: 0, w: 0, depth: 0 };
    battle.water.sample(mark.x, mark.z, probe);
    this.markMesh.position.set(mark.x, probe.eta + 0.1, mark.z);
    this.markMesh.scale.setScalar(keys.has("hand") ? 0.8 : 1.1);
  }

  // --- Size and speed ----------------------------------------------------------------

  resize() {
    if (this.gone) return;
    const w = Math.max(2, this.box.clientWidth);
    const h = Math.max(2, this.box.clientHeight);
    const q = QUALITY[this.level];
    this.ratio = Math.min(window.devicePixelRatio || 1, q.ratio);
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.target.setSize(size.x, size.y);
    if (this.sea) this.sea.below = this.target;
    this.camera.aspect = w / h;
    this.camera.fov = w > h ? 44 : 56;
    this.camera.updateProjectionMatrix();
    if (this.battle) this.aim(0, true);
  }

  /** Step the picture down by itself when frames stay slow. */
  private pacing(gap: number) {
    if (this.paused) return;
    this.slow = gap > 1 / 38 ? this.slow + gap : Math.max(0, this.slow - gap * 2);
    if (this.slow < 4) return;
    this.slow = 0;
    const i = LEVELS.indexOf(this.level);
    if (i > 0) {
      this.setLevel(LEVELS[i - 1]);
      this.o.onLevel(this.level);
    }
  }

  setLevel(level: Level) {
    if (level === this.level) return;
    this.level = level;
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.target = this.makeTarget();
    this.shadows();
    this.resize();
  }

  set calm(v: boolean) {
    this.o.calm = v;
  }

  pause(on: boolean) {
    this.paused = on;
    if (on) this.release();
  }

  get cost(): Cost {
    const { info } = this.renderer;
    const px = this.target.width * this.target.height;
    const samples = QUALITY[this.level].samples;
    return {
      calls: info.render.calls,
      triangles: info.render.triangles,
      textures: info.memory.textures,
      bytes: this.assets.bytes + px * (8 + 4 + samples * 12) + QUALITY[this.level].shadow ** 2 * 4,
      step: this.stepCost,
      ratio: this.ratio,
      level: this.level,
    };
  }

  get view() {
    return { camera: this.camera, look: this.look };
  }

  dispose() {
    this.gone = true;
    cancelAnimationFrame(this.frame);
    this.watch.disconnect();
    for (const f of this.undo) f();
    this.clear();
    this.spray.dispose();
    this.dials.dispose();
    this.copyMat.dispose();
    this.markMesh.geometry.dispose();
    this.markMesh.material.dispose();
    this.sunLight.shadow.map?.dispose();
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.assets.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

const KEYS: Record<string, string> = {
  arrowleft: "left",
  a: "left",
  arrowright: "right",
  d: "right",
  arrowup: "up",
  w: "up",
  arrowdown: "down",
  s: "down",
  " ": "hand",
  q: "turnL",
  e: "turnR",
};
