/** Draws one call-out: the place, everyone in it, the camera, and the frame loop's work. */
import {
  aimOf,
  DT,
  eyeOf,
  type Folk,
  type Game,
  type GameEvent,
  type Place,
  type Solid,
  type Vec,
} from "@khelghar/high-pressure";
import * as THREE from "three";
import type { Assets } from "./assets";
import { Bag, pack } from "./bag";
import { Being, poseFolk } from "./beings";
import { Fx } from "./fx";
import { Hero, HoseView } from "./hero";
import { LightBox } from "./light";
import type { Quality } from "./quality";
import { type Built, build, putBox, surroundings } from "./scene";
import { AIR, depthMaterial, type Fineness, type Shared, surfaceMaterial } from "./shader";
import { layerOf, linear } from "./surfaces";

interface Sky {
  sun: [number, number, number];
  sunCol: [number, number, number];
  up: [number, number, number];
  mid: [number, number, number];
  low: [number, number, number];
  fog: [number, number, number];
  far: number;
  lift: number;
  /** Brightness of the picture of the sky. */
  back: number;
  /** How brightly lit windows and lamps burn. */
  night: number;
}

/** The sun stands where it is in the photograph, turned to suit the streets. */
const SKIES: Record<Place["sky"], Sky> = {
  day: {
    sun: [0.45, 0.78, 0.5],
    sunCol: [2.0, 1.78, 1.42],
    up: [0.34, 0.47, 0.72],
    mid: [0.4, 0.45, 0.5],
    low: [0.17, 0.15, 0.13],
    fog: [0.42, 0.52, 0.64],
    far: 330,
    lift: 0.86,
    back: 0.9,
    night: 0.12,
  },
  dawn: {
    sun: [0.62, 0.42, 0.55],
    sunCol: [1.6, 0.86, 0.55],
    up: [0.19, 0.22, 0.38],
    mid: [0.34, 0.25, 0.29],
    low: [0.1, 0.085, 0.09],
    fog: [0.36, 0.28, 0.32],
    far: 260,
    lift: 0.95,
    back: 0.62,
    night: 0.55,
  },
  dusk: {
    sun: [-0.58, 0.42, 0.6],
    sunCol: [1.75, 0.88, 0.38],
    up: [0.13, 0.185, 0.33],
    mid: [0.24, 0.2, 0.21],
    low: [0.08, 0.066, 0.06],
    fog: [0.36, 0.25, 0.2],
    far: 280,
    lift: 0.95,
    back: 0.66,
    night: 0.6,
  },
  night: {
    sun: [-0.45, 0.72, 0.5],
    sunCol: [0.3, 0.41, 0.64],
    up: [0.06, 0.095, 0.185],
    mid: [0.065, 0.085, 0.14],
    low: [0.035, 0.036, 0.046],
    fog: [0.03, 0.048, 0.088],
    far: 170,
    lift: 1.3,
    back: 0.16,
    night: 0.5,
  },
  storm: {
    sun: [0.3, 0.8, 0.5],
    sunCol: [0.2, 0.25, 0.32],
    up: [0.1, 0.13, 0.18],
    mid: [0.105, 0.13, 0.165],
    low: [0.05, 0.055, 0.06],
    fog: [0.07, 0.085, 0.11],
    far: 85,
    lift: 1.3,
    back: 0.16,
    night: 0.5,
  },
};

const V = new THREE.Vector3();
const W = new THREE.Vector3();
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const ONE = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);
const CATS = [
  "#d9822b",
  "#4a4a50",
  "#e8dfd0",
  "#7a5a3c",
  "#23201f",
  "#b9a58c",
  "#c4652a",
  "#8f8f96",
  "#f3ece0",
  "#5b4030",
  "#9c7a52",
].map(linear);

export interface Mark {
  id: string;
  kind: "folk" | "blanket" | "hydrant" | "thing";
  x: number;
  y: number;
  /** Off the edge of the picture: an arrow at the edge. */
  off: boolean;
  turn: number;
  far: number;
  nerve: number;
}

/** One small shadow map: a camera over a box of the world, and where it draws to. */
class ShadowMap {
  readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  readonly target: THREE.WebGLRenderTarget;
  readonly matrix = new THREE.Matrix4();
  private static bias = new THREE.Matrix4().set(
    0.5,
    0,
    0,
    0.5,
    0,
    0.5,
    0,
    0.5,
    0,
    0,
    0.5,
    0.5 - 0.0009,
    0,
    0,
    0,
    1,
  );

  constructor(size: number, layer: number) {
    const depth = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
    depth.compareFunction = THREE.LessEqualCompare;
    depth.minFilter = depth.magFilter = THREE.LinearFilter;
    this.target = new THREE.WebGLRenderTarget(size, size, {
      depthTexture: depth,
      generateMipmaps: false,
    });
    this.cam.layers.set(layer);
  }

  look(at: THREE.Vector3, sun: THREE.Vector3, half: number, deep: number) {
    const c = this.cam;
    c.left = c.bottom = -half;
    c.right = c.top = half;
    c.near = 0.1;
    c.far = deep * 2;
    c.position.copy(at).addScaledVector(sun, deep);
    c.up.set(0, 1, 0);
    c.lookAt(at);
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
    this.matrix.multiplyMatrices(
      ShadowMap.bias,
      M.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse),
    );
  }

  dispose() {
    this.target.depthTexture?.dispose();
    this.target.dispose();
  }
}

interface Someone {
  folk: Folk;
  body: Being;
  last: THREE.Vector3;
  fast: number;
  /** Where they stand once they are out. */
  rest: THREE.Vector3;
}

export class View {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.12, 420);
  readonly shared: Shared;
  readonly fx: Fx;
  readonly hero: Hero;
  private hose: HoseView;
  private light: LightBox;
  private built: Built;
  private drift?: (t: number) => void;
  private sun = new THREE.Vector3();
  private stillShade: ShadowMap;
  private nearShade: ShadowMap;
  private depth = depthMaterial();
  private stale = true;
  private fine: Fineness;
  private solid: THREE.ShaderMaterial;
  private sky: Sky;
  private people: Someone[] = [];
  private crew: Being[] = [];
  private blanket: THREE.Mesh;
  private doors: THREE.Mesh[] = [];
  private wheels: THREE.Mesh[] = [];
  private movers: THREE.Group[] = [];
  private shoves: THREE.Mesh[] = [];
  private loose: { mesh: THREE.InstancedMesh; which: number[] }[] = [];
  private foams: THREE.Mesh[] = [];
  private buckets: { group: THREE.Group; rotor: THREE.Mesh; pail: THREE.Mesh; tank: number }[] = [];
  private spark: Being | null = null;
  private trash: { dispose(): void }[] = [];
  private prev = new THREE.Vector3();
  private cur = new THREE.Vector3();
  private at = new THREE.Vector3();
  private camAt = new THREE.Vector3();
  private back = 4.6;
  private shake = 0;
  private kick = 0;
  private lit = 0;
  private falling: { mesh: THREE.Mesh; t: number }[] = [];
  private pours: { p: Vec; t: number; wide: number }[] = [];
  private sea: THREE.Mesh | null = null;
  private rain: THREE.Mesh | null = null;
  private beam: THREE.Mesh | null = null;
  private frustum = new THREE.Frustum();
  calm = false;
  /** Camera held away from you for a picture: the title, a review shot. */
  hold: { eye: THREE.Vector3; at: THREE.Vector3; fov?: number } | null = null;
  cost = { calls: 0, triangles: 0 };

  private constructor(
    readonly game: Game,
    private renderer: THREE.WebGLRenderer,
    private assets: Assets,
    private q: Quality,
    maps: {
      colour: THREE.Texture;
      relief: THREE.Texture;
      sky: THREE.Texture;
      flame: THREE.Texture;
      smoke: THREE.Texture;
      splash: THREE.Texture;
      water: THREE.Texture;
    },
    font: string,
  ) {
    const place = game.place;
    const sky = SKIES[place.sky];
    this.sky = sky;
    this.fine = { relief: q.relief, fine: q.fine, shadow: q.shadow };
    this.light = new LightBox(game);
    this.sun.set(...sky.sun).normalize();
    this.stillShade = new ShadowMap(q.shadow, 1);
    this.nearShade = new ShadowMap(q.near, 2);
    const v3 = (a: readonly number[]) => new THREE.Vector3(a[0], a[1], a[2]);
    this.shared = {
      uColour: { value: maps.colour },
      uRelief: { value: maps.relief },
      uStill: { value: this.light.still },
      uLive: { value: this.light.live },
      uEnv: { value: maps.sky },
      uShadeA: { value: this.stillShade.target.depthTexture },
      uShadeB: { value: this.nearShade.target.depthTexture },
      uSunA: { value: this.stillShade.matrix },
      uSunB: { value: this.nearShade.matrix },
      uLo: { value: this.light.lo },
      uInv: {
        value: new THREE.Vector3(
          1 / this.light.size.x,
          1 / this.light.size.y,
          1 / this.light.size.z,
        ),
      },
      uSun: { value: this.sun },
      uSunCol: { value: v3(sky.sunCol) },
      uSkyUp: { value: v3(sky.up) },
      uSkyMid: { value: v3(sky.mid) },
      uSkyLow: { value: v3(sky.low) },
      uFog: { value: v3(sky.fog) },
      uFogFar: { value: sky.far },
      uTime: { value: 0 },
      uLift: { value: sky.lift },
      uRain: { value: place.sky === "storm" ? 0.75 : 0 },
      uHero: { value: new THREE.Vector3() },
      uCut: { value: 1.6 },
      uBack: { value: sky.back },
      uNight: { value: sky.night },
    };
    this.solid = surfaceMaterial(this.shared, this.fine);
    const glass = this.glassMaterial();
    this.trash.push(this.solid, glass, this.depth);
    this.built = build(game, assets, this.solid, glass, font);
    this.scene.add(this.built.group);
    const far = surroundings(place, assets, this.solid, q.plain);
    this.drift = far.drift;
    this.scene.add(far.group);
    this.trash.push({
      dispose: () => {
        for (const g of [this.built.group, far.group])
          g.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh) m.geometry.dispose();
          });
        for (const s of this.built.signs) {
          const m = s.material as THREE.MeshBasicMaterial;
          m.map?.dispose();
          m.dispose();
        }
      },
    });
    this.scene.add(this.dome(maps.sky));
    if (place.sea !== undefined && place.id !== "railway") this.scene.add(this.water(place));
    if (place.sky === "storm") this.scene.add(this.pour());

    this.hero = new Hero(assets, this.shared, this.fine);
    this.hose = new HoseView(this.shared, this.fine);
    this.scene.add(this.hero.body.root, this.hero.nozzle, this.hose.mesh);
    this.fx = new Fx(game, this.light, this.shared, maps, {
      flames: q.flames,
      smoke: q.smoke,
      bits: q.bits,
    });
    this.scene.add(this.fx.group);
    this.blanket = this.piece("blanket", this.whole());
    this.moving();
    this.persons();
    this.prev.set(game.p.x, game.p.y, game.p.z);
    this.cur.copy(this.prev);
    this.camAt.copy(this.prev);
  }

  static async open(
    game: Game,
    renderer: THREE.WebGLRenderer,
    assets: Assets,
    q: Quality,
    font: string,
    pause: () => Promise<void>,
  ): Promise<View> {
    const [colour, sky, flame, smoke, splash, water] = await Promise.all([
      assets.surfaces("colour", q.surfaces),
      assets.picture(`sky-${game.place.sky}`, { srgb: true }),
      assets.picture("flame"),
      assets.picture("smoke"),
      assets.picture("splash"),
      assets.picture("water", { wrap: true }),
      assets.loadKit(q.plain),
      assets.loadPeople(q.plain),
    ]);
    assets.onlySky(`sky-${game.place.sky}`);
    await pause();
    sky.wrapS = THREE.RepeatWrapping;
    const v = new View(
      game,
      renderer,
      assets,
      q,
      { colour, relief: assets.plain, sky, flame, smoke, splash, water },
      font,
    );
    await pause();
    await v.light.bake(pause);
    v.light.update(0.1);
    // Relief is the biggest file: play starts without it.
    if (q.relief)
      void assets.surfaces("relief", q.surfaces).then(
        (t) => {
          v.shared.uRelief.value = t;
        },
        () => {},
      );
    return v;
  }

  // --- Making things -------------------------------------------------------

  private piece(name: string, material: THREE.Material = this.solid): THREE.Mesh {
    const g = pack(this.assets.part(name));
    this.trash.push(g);
    const m = new THREE.Mesh(g, material);
    m.layers.enable(2);
    this.scene.add(m);
    return m;
  }

  /** The same surface, never melting away. */
  private whole() {
    const m = surfaceMaterial(this.shared, this.fine, { uCut: { value: 0 } });
    this.trash.push(m);
    return m;
  }

  /** The same surface, but painted and never melting away. */
  private painted(tint: readonly number[]) {
    const m = surfaceMaterial(this.shared, this.fine);
    (m.uniforms.uTint.value as THREE.Vector3).set(tint[0], tint[1], tint[2]);
    this.trash.push(m);
    return m;
  }

  private moving() {
    const g = this.game;
    for (const d of g.doors) {
      const wood =
        d.def.look === "shutter" ? "#7d8a86" : d.def.look === "hatch" ? "#6b4a40" : "#46685c";
      const m = this.piece("door", this.painted(linear(wood)));
      m.layers.disable(2);
      m.scale.set(d.def.wide, d.def.tall, 1);
      m.position.set(d.def.at.x, d.def.at.y, d.def.at.z);
      this.doors.push(m);
    }
    for (const w of g.wheels) {
      const m = this.piece("wheel");
      m.position.set(w.def.at.x, w.def.at.y, w.def.at.z);
      this.wheels.push(m);
    }
    for (const v of g.movers) {
      const group = new THREE.Group();
      const bag = new Bag();
      if (v.model) {
        const s = v.from[0];
        bag.model(this.assets.part(v.model), M.makeTranslation(s.x, s.y - 0.28, s.z));
      } else
        v.solids.forEach((s) => {
          const look = g.looks[s.id];
          const { layer, code } = layerOf(look.mat);
          putBox(bag, s.c, s.h, s.m, {
            layer,
            code,
            c: look.tint ? linear(look.tint) : [1, 1, 1],
            bevel: 0.02,
            world: false,
          });
        });
      const geo = bag.geometry();
      this.trash.push(geo);
      const m = new THREE.Mesh(geo, this.solid);
      m.layers.enable(2);
      group.add(m);
      this.scene.add(group);
      this.movers.push(group);
    }
    for (const s of g.shoves) {
      const m = this.piece(s.model);
      m.scale.setScalar(1);
      this.shoves.push(m);
    }
    const kinds = new Map<string, number[]>();
    g.loose.forEach((o, i) => {
      const list = kinds.get(o.model);
      if (list) list.push(i);
      else kinds.set(o.model, [i]);
    });
    for (const [model, which] of kinds) {
      const geo = pack(this.assets.part(model));
      const tint = new Float32Array(which.length * 3).fill(1);
      which.forEach((i, k) => {
        const t = g.loose[i].tint;
        if (t) tint.set(linear(t), k * 3);
      });
      geo.setAttribute("aTint", new THREE.InstancedBufferAttribute(tint, 3));
      this.trash.push(geo);
      const mesh = new THREE.InstancedMesh(geo, this.solid, which.length);
      mesh.frustumCulled = false;
      mesh.layers.enable(2);
      this.scene.add(mesh);
      this.loose.push({ mesh, which });
    }
    for (const f of g.foams) {
      const m = this.piece("foam");
      m.position.set(f.p.x, f.p.y, f.p.z);
      this.foams.push(m);
    }
    g.tanks.forEach((t, i) => {
      if (!t.def.tour) return;
      const group = new THREE.Group();
      const body = this.piece("helicopter");
      const rotor = this.piece("rotor");
      const pail = this.piece("bucket_big");
      group.add(body, rotor, pail);
      body.position.y = 7.4;
      rotor.position.set(0, 9.9, 0.4);
      pail.position.set(0, -1.4, 0.3);
      this.scene.add(group);
      this.buckets.push({ group, rotor, pail, tank: i });
    });
    const end = this.game.place.finale;
    if (end) {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { uOn: { value: 0 } },
        vertexShader:
          "varying vec2 vUv2; void main() { vUv2 = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader:
          "uniform float uOn; varying vec2 vUv2; void main() { float e = 1.0 - abs(vUv2.y * 2.0 - 1.0); float k = e * e * pow(1.0 - vUv2.x, 1.6) * uOn; gl_FragColor = vec4(vec3(1.0, 0.82, 0.5) * k * 0.55, 1.0); }",
      });
      const geo = new THREE.BufferGeometry();
      // Two crossed fans of light each way.
      const p: number[] = [];
      const uv: number[] = [];
      for (const s of [1, -1])
        for (const t of [0, 1]) {
          const far = 120 * s;
          const w0 = 0.4;
          const w1 = 11;
          const q = (x: number, w: number): [number, number, number] => (t ? [x, w, 0] : [x, 0, w]);
          const c = [q(0.6 * s, -w0), q(far, -w1), q(far, w1), q(0.6 * s, w0)];
          const u: [number, number][] = [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ];
          for (const i of [0, 1, 2, 0, 2, 3]) {
            p.push(...c[i]);
            uv.push(...u[i]);
          }
        }
      geo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      this.beam = new THREE.Mesh(geo, mat);
      this.beam.position.set(end.lamp.x, end.lamp.y + 0.7, end.lamp.z);
      this.beam.frustumCulled = false;
      this.beam.renderOrder = 9;
      this.beam.visible = false;
      this.scene.add(this.beam);
      this.trash.push(geo, mat);
    }
  }

  private persons() {
    const g = this.game;
    const start = g.place.blanket[0];
    const next = g.place.blanket[1] ?? start;
    const along = Math.atan2(next.z - start.z, next.x - start.x);
    let k = 0;
    g.folk.forEach((folk) => {
      const kind = folk.def.kind;
      const body = new Being(this.assets, kind, this.shared, this.fine);
      if (kind === "cat") {
        const c = CATS[k % CATS.length];
        body.tint.set(c[0], c[1], c[2]);
      }
      body.root.scale.setScalar(
        kind === "cat" ? 1.25 : kind === "tortoise" ? 1.3 : kind === "spark" ? 1.25 : 1,
      );
      this.scene.add(body.root);
      const row = k++;
      const out = 2.6 + Math.floor(row / 6) * 0.9;
      const rest = new THREE.Vector3(
        start.x + Math.cos(along) * (row % 6) * 0.95 - Math.sin(along) * out,
        start.y,
        start.z + Math.sin(along) * (row % 6) * 0.95 + Math.cos(along) * out,
      );
      const f = g.solids.floor({ x: rest.x, y: rest.y + 1.5, z: rest.z }, 4);
      if (f > -1e8) rest.y = f;
      this.people.push({
        folk,
        body,
        last: new THREE.Vector3(folk.p.x, folk.p.y, folk.p.z),
        fast: 0,
        rest,
      });
    });
    for (let i = 0; i < 2; i++) {
      const b = new Being(this.assets, "crew", this.shared, this.fine);
      this.crew.push(b);
      this.scene.add(b.root);
    }
    if (g.place.glimpses.length > 0 && !g.folk.some((f) => f.def.kind === "spark")) {
      this.spark = new Being(this.assets, "spark", this.shared, this.fine);
      this.spark.root.visible = false;
      this.scene.add(this.spark.root);
    }
  }

  private glassMaterial() {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { ...this.shared },
      vertexShader: `varying vec3 vPos; varying vec3 vNor;
void main() { vec4 w = instanceMatrix * vec4(position, 1.0); vPos = w.xyz; vNor = normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
${AIR}
uniform sampler2D uEnv;
uniform float uBack;
uniform vec3 uHero;
varying vec3 vPos;
varying vec3 vNor;
void main() {
  vec3 E = normalize(cameraPosition - vPos);
  vec3 h = uHero - cameraPosition;
  float t = dot(vPos - cameraPosition, h) / dot(h, h);
  if (t < 0.92 && length(vPos - cameraPosition - h * t) < 1.1 * t + 0.2) discard;
  vec3 N = vNor * sign(dot(vNor, E));
  float f = 0.05 + 0.95 * pow(1.0 - clamp(dot(N, E), 0.0, 1.0), 4.0);
  vec3 R = reflect(-E, N);
  vec2 q = vec2(atan(R.z, R.x) * 0.15915494 + 0.5, acos(clamp(R.y, -1.0, 1.0)) * 0.31830989);
  vec3 at = (vPos - N * 0.9 - uLo) * uInv;
  float g = texture(uLive, at).r;
  g = g * g * 2.5;
  vec4 s = texture(uStill, at);
  vec3 c = textureLod(uEnv, q, 2.0).rgb * uBack * 1.3 + 0.05;
  // Whatever burns inside shows through.
  vec3 warm = fireCol(g) * g * 1.5 + s.rgb * s.rgb * 0.8;
  float a = clamp(f + 0.13 + g * 0.2, 0.0, 0.85);
  gl_FragColor = vec4(tone(c * f * 2.0 + warm + 0.02), a);
}`,
    });
  }

  private dome(map: THREE.Texture): THREE.Mesh {
    const geo = new THREE.SphereGeometry(300, 24, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { ...this.shared, uEnv: { value: map } },
      vertexShader:
        "varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }",
      fragmentShader: /* glsl */ `
${AIR}
uniform sampler2D uEnv;
uniform float uBack;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec2 q = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, acos(clamp(d.y * 0.96 + 0.035, -1.0, 1.0)) * 0.31830989);
  vec3 c = textureLod(uEnv, q, 0.0).rgb * uBack;
  c = mix(uFog, c, smoothstep(-0.03, 0.09, d.y));
  gl_FragColor = vec4(tone(c), 1.0);
}`,
    });
    this.trash.push(geo, mat);
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    m.renderOrder = -5;
    return m;
  }

  private water(place: Place): THREE.Mesh {
    const geo = new THREE.PlaneGeometry(360, 360, 1, 1).rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...this.shared,
        uMap: { value: null },
        uRough: { value: place.sky === "storm" ? 1.7 : 0.75 },
      },
      vertexShader:
        "varying vec3 vPos; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vPos = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: /* glsl */ `
${AIR}
uniform sampler2D uEnv;
uniform float uBack;
uniform float uRough;
uniform vec3 uSun;
uniform vec3 uSunCol;
varying vec3 vPos;
vec2 wave(vec2 p, vec2 d, float k, float s, float a) { return d * cos(dot(p, d) * k + uTime * s) * a; }
void main() {
  vec2 p = vPos.xz;
  p += 0.6 * vec2(sin(p.y * 0.31 + uTime * 0.4), cos(p.x * 0.27 - uTime * 0.36));
  vec2 g = wave(p, vec2(0.8, 0.6), 0.55, 1.1, 0.055) + wave(p, vec2(-0.5, 0.86), 0.9, 1.5, 0.05)
    + wave(p, vec2(0.2, -0.98), 1.9, 2.1, 0.045) + wave(p, vec2(-0.93, -0.36), 3.1, 2.7, 0.04) + wave(p, vec2(0.6, 0.8), 6.7, 3.9, 0.035);
  vec3 to = cameraPosition - vPos;
  float far = length(to);
  g *= uRough / (1.0 + far * 0.018);
  vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 E = to / far;
  float f = 0.03 + 0.97 * pow(1.0 - clamp(dot(N, E), 0.0, 1.0), 5.0);
  vec3 R = reflect(-E, N);
  R.y = abs(R.y);
  vec2 q = vec2(atan(R.z, R.x) * 0.15915494 + 0.5, acos(clamp(R.y, -1.0, 1.0)) * 0.31830989);
  vec3 c = textureLod(uEnv, q, 2.5).rgb * uBack * f * 1.4;
  c += mix(vec3(0.012, 0.035, 0.045), uSkyMid * vec3(0.12, 0.2, 0.22), 0.6) * (1.0 - f);
  vec3 H = normalize(uSun + E);
  c += uSunCol * pow(max(dot(N, H), 0.0), 260.0) * 2.2;
  float l1 = texture(uLive, (vPos + R * 2.5 - uLo) * uInv).r;
  float l2 = texture(uLive, (vPos + R * 6.0 - uLo) * uInv).r;
  float l = max(l1 * l1, l2 * l2) * 2.5;
  vec4 s = texture(uStill, (vPos + R * 4.0 - uLo) * uInv);
  c += (fireCol(l) * l * 3.0 + s.rgb * s.rgb) * (f + 0.12);
  // Foam where the crests are, and round anything standing in it.
  float crest = smoothstep(0.13, 0.26, length(g) * (0.7 + 0.3 * sin(p.x * 5.1 + p.y * 3.7))) * step(1.0, uRough);
  c += (uSkyUp + uSkyMid) * crest * 0.16;
  c = mix(c, uFog, haze(far));
  gl_FragColor = vec4(tone(c), 1.0);
}`,
    });
    this.trash.push(geo, mat);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(0, (place.sea ?? 0) + (place.id === "ship" ? 0.12 : 0.1), 0);
    m.frustumCulled = false;
    this.sea = m;
    return m;
  }

  private pour(): THREE.Mesh {
    const n = this.q.level === "low" ? 260 : 520;
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 0, 1, 0]), 3),
    );
    const seed = new Float32Array(n * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    geo.setAttribute("iS", new THREE.InstancedBufferAttribute(seed, 4));
    geo.instanceCount = n;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { ...this.shared },
      vertexShader: /* glsl */ `
attribute vec4 iS;
uniform float uTime;
varying vec3 vPos;
varying float vK;
void main() {
  vec3 box = vec3(22.0, 16.0, 22.0);
  vec3 fall = vec3(3.2, -19.0 - iS.w * 5.0, 0.6);
  vec3 p = iS.xyz * box + fall * uTime;
  p = mod(p - cameraPosition + box * 0.5, box) - box * 0.5 + cameraPosition;
  vec3 d = normalize(fall);
  vec3 s = normalize(cross(d, cameraPosition - p));
  vec3 w = p + s * position.x * 0.011 - d * position.y * (0.5 + iS.w * 0.4);
  vPos = p;
  vK = position.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`,
      fragmentShader: /* glsl */ `
${AIR}
varying vec3 vPos;
varying float vK;
void main() {
  float open = texture(uStill, (vPos - uLo) * uInv).a;
  if (open < 0.3) discard;
  vec3 c = airLight(vPos) * 2.0 + 0.09;
  gl_FragColor = vec4(tone(c), 0.42 * (1.0 - vK * 0.5));
}`,
    });
    this.trash.push(geo, mat);
    this.rain = new THREE.Mesh(geo, mat);
    this.rain.frustumCulled = false;
    this.rain.renderOrder = 9;
    return this.rain;
  }

  // --- What happens --------------------------------------------------------

  /** After every step of the rules. */
  stepped() {
    const p = this.game.p;
    this.prev.copy(this.cur);
    this.cur.set(p.x, p.y, p.z);
    if (this.prev.distanceToSquared(this.cur) > 9) this.prev.copy(this.cur);
  }

  on(e: GameEvent) {
    const calm = this.calm ? 0.3 : 1;
    switch (e.do) {
      case "splash":
        this.fx.splash(e.p, e.n, e.foam);
        this.light.splash(e.p, 0.12);
        break;
      case "steam":
        this.fx.steam(e.p, e.much);
        break;
      case "land":
        this.hero.land(e.hard);
        if (e.hard > 6) {
          this.shake = Math.max(this.shake, Math.min(0.35, e.hard * 0.022) * calm);
          for (let i = 0; i < 4; i++)
            this.fx.smoke(
              {
                x: e.p.x + (Math.random() - 0.5),
                y: e.p.y + 0.1,
                z: e.p.z + (Math.random() - 0.5),
              },
              { size: 0.4, up: 0.5, life: 0.7, fade: 0.35, grey: 0.9 },
            );
        }
        break;
      case "bump":
        this.shake = Math.max(this.shake, Math.min(0.3, e.hard * 0.025) * calm);
        break;
      case "kick":
        this.kick = Math.max(this.kick, e.hard * calm);
        break;
      case "yow":
      case "thrash":
        this.shake = Math.max(this.shake, 0.4 * calm);
        this.fx.sparks(e.p, 8, 2.5);
        break;
      case "again":
        this.hose.reset();
        this.prev.set(this.game.p.x, this.game.p.y, this.game.p.z);
        this.cur.copy(this.prev);
        break;
      case "couple":
      case "snag":
        this.hose.reset();
        break;
      case "bang": {
        const c = linear(e.colour);
        this.fx.burst(e.p, c, e.power);
        this.light.scorch(e.p, 1.4 + e.power);
        this.shake = Math.max(this.shake, 0.5 * calm);
        break;
      }
      case "backdraft":
        for (let i = 0; i < 10; i++)
          this.fx.smoke(
            { x: e.p.x, y: e.p.y, z: e.p.z },
            {
              size: 1.2,
              up: 0.8,
              life: 1.6,
              fade: 0.7,
              grey: 0.35,
              push: { x: e.n.x * (3 + i), y: 0.4, z: e.n.z * (3 + i) },
            },
          );
        this.fx.sparks(e.p, 14, 4);
        this.shake = Math.max(this.shake, 0.6 * calm);
        break;
      case "smash": {
        const i = this.built.panes.indexOf(e.solid);
        if (i >= 0) {
          this.built.glass.setMatrixAt(i, M.makeScale(0, 0, 0));
          this.built.glass.instanceMatrix.needsUpdate = true;
        }
        for (let k = 0; k < 22; k++)
          this.fx.bits.throw(
            e.p.x + (Math.random() - 0.5) * e.solid.h.x * 2,
            e.p.y + (Math.random() - 0.5) * e.solid.h.y * 2,
            e.p.z + (Math.random() - 0.5) * e.solid.h.z * 2,
            (Math.random() - 0.5) * 5 + this.game.v.x * 0.4,
            Math.random() * 3,
            (Math.random() - 0.5) * 5 + this.game.v.z * 0.4,
            0.9,
            0.03 + Math.random() * 0.03,
          );
        break;
      }
      case "crash": {
        const w = this.game.weak.find((q) => q.name === e.name);
        const mesh = w && this.built.floors.get(w.solid.id);
        if (mesh) {
          mesh.matrixAutoUpdate = true;
          this.falling.push({ mesh, t: 0 });
        }
        this.stale = true;
        this.shake = Math.max(this.shake, 0.7 * calm);
        for (let i = 0; i < 16; i++)
          this.fx.smoke(
            {
              x: e.p.x + (Math.random() - 0.5) * 7,
              y: e.p.y - 1,
              z: e.p.z + (Math.random() - 0.5) * 5,
            },
            { size: 1.4, up: 0.8, life: 2.6, fade: 0.6, grey: 0.7 },
          );
        break;
      }
      case "drench":
        this.pours.push({ p: e.p, t: 0, wide: 3.2 });
        break;
      case "out":
        if (Math.random() < 0.6) this.fx.steam({ x: e.p.x, y: e.p.y + 0.3, z: e.p.z }, 1);
        break;
      case "sneeze":
        this.fx.sparks(e.p, 16, 3);
        break;
      default:
        break;
    }
  }

  /** alpha: how far between the last step and the next. */
  frame(dt: number, alpha: number) {
    const g = this.game;
    const t = g.time;
    const real = Math.min(dt, 0.1);
    this.shared.uTime.value = t;
    this.at.lerpVectors(this.prev, this.cur, alpha);
    this.hero.body.root.visible = this.hero.nozzle.visible = g.gone <= 0;
    this.hero.update(g, this.at, real, this.calm);
    this.hose.update(g, this.hero.coupling(V), real);
    this.hose.mesh.visible = g.gone <= 0;
    this.moveCamera(real);
    this.moveThings(real, t);
    this.movePeople(real, t);
    this.fx.update(real, this.camera.position, this.hero.tip, (1 - alpha) * DT, t);
    this.lit += real;
    if (this.lit > 0.11) {
      this.light.update(this.lit);
      this.lit = 0;
    }
    this.drift?.(t);
  }

  private moveCamera(dt: number) {
    const g = this.game;
    const c = this.camera;
    if (this.hold) {
      c.position.copy(this.hold.eye);
      c.fov = this.hold.fov ?? 50;
      c.lookAt(this.hold.at);
      c.updateProjectionMatrix();
      (this.shared.uHero.value as THREE.Vector3).copy(this.hold.at);
      this.shared.uCut.value = 0;
      return;
    }
    this.shared.uCut.value = this.camera.aspect < 0.8 ? 2.2 : 1.9;
    // Follow closely across, a touch late up and down.
    const p = this.camAt;
    p.x = this.at.x;
    p.z = this.at.z;
    p.y += (this.at.y - p.y) * (1 - Math.exp(-14 * dt));
    if (Math.abs(p.y - this.at.y) > 2.5) p.y = this.at.y;
    const { yaw, pitch } = g.look;
    const d = aimOf(yaw, pitch);
    const tall = c.aspect < 0.8;
    const want = tall ? 5.4 : 4.7;
    const eye = eyeOf(p, yaw, pitch, 0.35, 0);
    // Keep out of walls; what still gets in the way melts.
    const hit = { t: want, n: { x: 0, y: 0, z: 0 }, solid: null as unknown as Solid };
    const back = { x: -d.x, y: -d.y, z: -d.z };
    const skip = (s: Solid) =>
      !!s.thin || !!s.moving || g.glass.has(s.id) || Math.min(s.h.x, s.h.y, s.h.z) < 0.35;
    let far = want;
    if (g.solids.ray(eye, back, want + 0.3, hit, skip)) far = Math.max(1.7, hit.t - 0.3);
    this.back += (far - this.back) * (1 - Math.exp((far < this.back ? -18 : -4) * dt));
    this.shake *= Math.exp(-7 * dt);
    this.kick *= Math.exp(-9 * dt);
    const s = this.shake;
    const w = g.time * 47;
    c.position.set(
      eye.x - d.x * this.back + Math.sin(w) * s * 0.35,
      eye.y - d.y * this.back + Math.sin(w * 1.31 + 1) * s * 0.35 - this.kick * 0.09,
      eye.z - d.z * this.back + Math.cos(w * 0.87) * s * 0.35,
    );
    if (g.place.sea !== undefined) c.position.y = Math.max(c.position.y, g.place.sea + 0.5);
    const speed = Math.hypot(g.v.x, g.v.y, g.v.z);
    const fov = (tall ? 74 : 60) + (this.calm ? 0 : Math.min(9, Math.max(0, speed - 5) * 1.1));
    c.fov += (fov - c.fov) * (1 - Math.exp(-4 * dt));
    E.set(pitch, yaw, Math.sin(w * 0.7) * s * 0.03, "YXZ");
    c.quaternion.setFromEuler(E);
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
    (this.shared.uHero.value as THREE.Vector3).set(this.at.x, this.at.y + 0.6, this.at.z);
  }

  private moveThings(dt: number, t: number) {
    const g = this.game;
    g.doors.forEach((d, i) => {
      this.doors[i].rotation.y = d.def.yaw - d.swing * 1.75;
    });
    g.wheels.forEach((w, i) => {
      this.wheels[i].rotation.set(0, w.def.yaw, 0);
      this.wheels[i].rotateZ(-w.turn * 9);
    });
    g.movers.forEach((m, i) => this.movers[i].position.set(m.at.x, m.at.y, m.at.z));
    g.shoves.forEach((s, i) => {
      this.shoves[i].position.set(s.solid.c.x, s.solid.c.y - s.solid.h.y, s.solid.c.z);
      this.shoves[i].rotation.y = s.yaw;
    });
    for (const { mesh, which } of this.loose) {
      which.forEach((i, k) => {
        const o = g.loose[i];
        const gone = o.name === "bread" && g.bread === "given";
        if (o.name === "bread" && g.bread === "held") V.set(this.at.x, this.at.y + 1.25, this.at.z);
        else V.set(o.p.x, o.p.y, o.p.z);
        Q.setFromEuler(E.set(o.roll.x, o.yaw, o.roll.z));
        mesh.setMatrixAt(
          k,
          gone
            ? M.makeScale(0, 0, 0)
            : M.compose(V, Q, W.setScalar(o.model === "ball" ? o.r / 0.3 : 1)),
        );
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    g.foams.forEach((f, i) => {
      const m = this.foams[i];
      m.visible = !f.taken;
      m.rotation.y = t * 1.5;
      m.position.y = f.p.y + 0.1 + Math.sin(t * 2.4) * 0.06;
    });
    for (const b of this.buckets) {
      const k = g.tanks[b.tank];
      b.group.position.set(k.p.x, k.p.y, k.p.z);
      const to = k.def.tour![k.leg];
      const yaw = Math.atan2(to.x - k.p.x, to.z - k.p.z);
      let d = (yaw - b.group.rotation.y) % (Math.PI * 2);
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      b.group.rotation.y += d * (1 - Math.exp(-1.2 * dt));
      b.rotor.rotation.y = t * 31;
      b.pail.rotation.x =
        k.gone >= 0 && k.gone < 2 ? 2 * Math.min(1, k.gone * 2) : Math.sin(t * 1.3) * 0.08;
    }
    for (const f of this.falling) {
      f.t += dt;
      f.mesh.position.y = -6 * f.t * f.t;
      f.mesh.rotation.z = f.t * 0.12;
      if (f.t > 0.9) f.mesh.visible = false;
    }
    // Tons of water coming down.
    for (const q of this.pours) {
      q.t += dt;
      const fall = Math.min(1, q.t / 0.8);
      for (let i = 0; i < 5 && q.t < 1.5; i++) {
        const a = Math.random() * 6.28;
        const r = Math.random() * q.wide * fall;
        this.fx.bits.throw(
          q.p.x + Math.cos(a) * r,
          q.p.y - Math.random() * 2,
          q.p.z + Math.sin(a) * r,
          Math.cos(a) * 2,
          -6,
          Math.sin(a) * 2,
          1,
          0.05,
        );
        if (i < 2) {
          const y = Math.max(
            q.p.y - q.t * q.t * 9 - Math.random() * 3,
            g.solids.floor(
              { x: q.p.x + Math.cos(a) * r, y: q.p.y - 1.5, z: q.p.z + Math.sin(a) * r },
              60,
            ) + 0.3,
          );
          this.fx.smoke(
            { x: q.p.x + Math.cos(a) * r, y, z: q.p.z + Math.sin(a) * r },
            { size: 1.5, up: -1.5, life: 1.1, fade: 0.8, grey: 2.4 },
          );
        }
        this.light.splash(
          {
            x: q.p.x + Math.cos(a) * r,
            y: g.solids.floor(
              { x: q.p.x + Math.cos(a) * r, y: q.p.y - 1.5, z: q.p.z + Math.sin(a) * r },
              60,
            ),
            z: q.p.z + Math.sin(a) * r,
          },
          0.5,
        );
      }
    }
    this.pours = this.pours.filter((q) => q.t < 1.6);
    // Fuses hiss.
    for (const s of g.shells)
      if (!s.gone && s.spot.flame > 0 && Math.random() < dt * 40)
        this.fx.sparks({ x: s.at.x, y: s.at.y, z: s.at.z }, 1, 3.5);
    for (const s of g.sprinkle)
      for (let i = 0; i < 6; i++)
        this.fx.bits.throw(
          g.rng ? s.lo.x + Math.random() * (s.hi.x - s.lo.x) : 0,
          s.hi.y + 2.5,
          s.lo.z + Math.random() * (s.hi.z - s.lo.z),
          0,
          -5,
          0,
          0.7,
          0.018,
        );
    if (this.sea) {
      this.sea.position.x = this.at.x;
      this.sea.position.z = this.at.z;
    }
    if (this.beam) {
      const on = g.phase === "won" ? 1 : 0;
      const u = (this.beam.material as THREE.ShaderMaterial).uniforms.uOn;
      u.value += (on - u.value) * (1 - Math.exp(-0.9 * dt));
      this.beam.visible = u.value > 0.01;
      this.beam.rotation.y += dt * 0.55;
    }
  }

  private movePeople(dt: number, t: number) {
    const g = this.game;
    // The two with the blanket.
    const c = g.crew;
    const run = this.crew[0].root.position;
    const side = c.yaw + Math.PI / 2;
    const dip = Math.sin(Math.min(1, c.squash) * Math.PI) * 0.35;
    const moved = Math.hypot(
      run.x - (c.p.x + Math.sin(side) * 1.85),
      run.z - (c.p.z + Math.cos(side) * 1.85),
    );
    this.crewFast +=
      (Math.min(8, moved / Math.max(dt, 1e-3)) - this.crewFast) * (1 - Math.exp(-10 * dt));
    this.blanket.position.set(c.p.x, c.p.y + 0.98 - dip * 0.6, c.p.z);
    this.blanket.rotation.y = c.yaw;
    this.blanket.scale.set(1, 1 + dip * 6, 1);
    this.crew.forEach((b, i) => {
      const s = i === 0 ? 1 : -1;
      b.root.position.set(
        c.p.x + Math.sin(side) * 1.85 * s,
        c.p.y,
        c.p.z + Math.cos(side) * 1.85 * s,
      );
      b.root.rotation.y = side + (s > 0 ? Math.PI : 0);
      const go = Math.min(1, this.crewFast / 4);
      const w = t * 11;
      for (const [n, ph] of [
        ["r", 0],
        ["l", Math.PI],
      ] as const) {
        // They run sideways, looking up.
        b.turn(`leg.${n}`, Math.sin(w + ph) * 0.3 * go, 0, Math.sin(w + ph) * 0.55 * go * s);
        b.turn(`shin.${n}`, 0.15 + Math.max(0, Math.cos(w + ph)) * 0.7 * go);
        b.reach(n, V.set(n === "r" ? -0.35 : 0.35, -0.22 + dip * -0.3, 0.9).normalize(), 0.25);
      }
      b.lift("hips", 0, Math.abs(Math.sin(w)) * 0.05 * go - dip * 0.25, 0);
      b.turn("spine", -0.05 + dip * 0.3, 0, 0);
      const high = Math.atan2(
        this.at.y - 1.4,
        Math.hypot(this.at.x - c.p.x, this.at.z - c.p.z) + 0.6,
      );
      b.turn("head", THREE.MathUtils.clamp(-high, -0.8, 0.35), 0, 0);
      b.settle(18, dt);
    });

    let stack = 0;
    for (const q of this.people) {
      const f = q.folk;
      const b = q.body;
      const beast = f.def.kind === "cat" || f.def.kind === "tortoise" || f.def.kind === "spark";
      b.root.visible = f.state !== "hide" || Math.floor(t * 0.6 + f.id) % 4 === 0;
      if (f.out) {
        // Off the blanket, then over to wait with the others.
        if (f.t < 0.9) {
          const u = f.t / 0.9;
          b.root.position.set(
            c.p.x + (q.rest.x - c.p.x) * u * 0.25,
            c.p.y + 1 + Math.sin(u * Math.PI) * 0.8 - u * 0.9,
            c.p.z + (q.rest.z - c.p.z) * u * 0.25,
          );
          q.last.copy(b.root.position);
        } else {
          V.copy(q.rest).sub(b.root.position);
          const l = V.length();
          const s = Math.min(l, 4.5 * dt);
          if (l > 0.02) {
            b.root.position.addScaledVector(V, s / l);
            b.root.rotation.set(0, Math.atan2(V.x, V.z), 0);
          } else b.root.rotation.set(0, Math.PI + 0.4 * Math.sin(f.id), 0);
          if (this.game.place.finale && f.def.kind === "spark") {
            const e = this.game.place.finale.lamp;
            b.root.position.set(e.x, e.y - 0.35, e.z);
            b.root.rotation.y = t * 0.4;
          }
        }
      } else if (f.state === "held") {
        const k = stack++;
        b.root.position.set(this.at.x, this.at.y, this.at.z);
        const face = g.yaw + Math.PI;
        if (beast) {
          // On your helmet and shoulders.
          const o =
            f.def.kind === "cat"
              ? [
                  [0, 1.02, 0],
                  [-0.2, 0.7, -0.02],
                  [0.2, 0.7, -0.02],
                  [0, 1.3, 0],
                ][k % 4]
              : [0, 1.0, 0];
          V.set(o[0], o[1], o[2]).applyAxisAngle(UP, face);
          b.root.position.add(V);
          b.root.rotation.set(0, face + (k % 2 ? 0.5 : -0.2), 0);
        } else {
          V.set(0.12, 1.12, 0.0).applyAxisAngle(UP, face);
          b.root.position.add(V);
          // Lying across one raised hand.
          b.root.rotation.set(0, face, 0);
          b.root.rotateZ(1.32 + Math.sin(t * 5) * 0.05);
          b.root.translateY(-f.stats.tall * 0.52);
        }
      } else {
        b.root.position.set(f.p.x, f.p.y, f.p.z);
        if (f.state === "thrown") {
          b.root.rotation.set(f.t * 5, f.t * 2, 0);
          b.root.position.y += f.stats.tall * 0.35;
        } else {
          const near = Math.hypot(g.p.x - f.p.x, g.p.z - f.p.z);
          const yaw =
            f.def.wants === "piano" && !f.content
              ? Math.PI
              : f.state === "dash"
                ? f.yaw + Math.PI
                : near < 14
                  ? Math.atan2(g.p.x - f.p.x, g.p.z - f.p.z)
                  : Math.PI;
          let d = (yaw - b.root.rotation.y) % (Math.PI * 2);
          if (d > Math.PI) d -= Math.PI * 2;
          if (d < -Math.PI) d += Math.PI * 2;
          b.root.rotation.set(
            0,
            b.root.rotation.y + d * (1 - Math.exp(-(f.def.kind === "tortoise" ? 0.6 : 5) * dt)),
            0,
          );
        }
      }
      const v = q.last.distanceTo(b.root.position) / Math.max(dt, 1e-3);
      q.fast += (Math.min(v, 12) - q.fast) * (1 - Math.exp(-9 * dt));
      q.last.copy(b.root.position);
      b.own.x = f.soot * 0.8;
      b.own.y = f.wet * 0.9;
      if (f.def.kind === "spark") b.own.z = 0.15 + g.warmth * 1.1;
      // Too far off to bother with fingers.
      if (!b.root.visible || !this.frustum.intersectsSphere(this.ball.set(b.root.position, 2.4))) {
        b.mesh.visible = false;
        continue;
      }
      b.mesh.visible = true;
      // Shadows only for those close enough for you to see them.
      if (b.root.position.distanceToSquared(this.at) < 80) b.mesh.layers.enable(2);
      else b.mesh.layers.disable(2);
      poseFolk(
        b,
        {
          kind: f.def.kind,
          state: f.out && q.fast < 0.3 ? "safe" : f.state,
          t,
          nerve: f.nerve,
          id: f.id,
          piano: f.def.wants === "piano" && !f.content,
          fast: q.fast,
        },
        dt,
      );
    }
    if (this.spark) {
      const s = this.spark;
      const n = g.glimpses.find((q) => q.seen && q.t >= 0 && q.t < 9);
      const path = n && g.place.glimpses[n.n].path;
      s.root.visible = false;
      if (n && path) {
        // Along its path, then gone.
        let run2 = n.t * 5.5;
        for (let i = 0; i < path.length - 1; i++) {
          const a = path[i];
          const b = path[i + 1];
          const l = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
          if (run2 <= l) {
            const u = run2 / l;
            s.root.position.set(
              a.x + (b.x - a.x) * u,
              a.y + (b.y - a.y) * u,
              a.z + (b.z - a.z) * u,
            );
            s.root.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
            s.root.visible = true;
            break;
          }
          run2 -= l;
        }
        if (s.root.visible) {
          poseFolk(
            s,
            { kind: "spark", state: "dash", t, nerve: 1, id: 0, piano: false, fast: 5 },
            dt,
          );
          if (Math.random() < dt * 25) this.fx.sparks(s.root.position, 1, 1.2);
          this.light.scorch(s.root.position, 0.6);
        }
      }
    }
  }
  private crewFast = 0;
  private ball = new THREE.Sphere();

  // --- Drawing -------------------------------------------------------------

  render(target: THREE.WebGLRenderTarget | null = null) {
    const r = this.renderer;
    const { place } = this.game;
    r.autoClear = true;
    const info = r.info;
    info.autoReset = false;
    info.reset();
    const shoot = (s: ShadowMap) => {
      this.scene.overrideMaterial = this.depth;
      r.setRenderTarget(s.target);
      r.clear();
      r.render(this.scene, s.cam);
      this.scene.overrideMaterial = null;
    };
    if (this.stale) {
      this.stale = false;
      V.set(
        (place.lo.x + place.hi.x) / 2,
        (place.lo.y + place.hi.y) / 2 - 3,
        (place.lo.z + place.hi.z) / 2,
      );
      const half =
        Math.hypot(
          place.hi.x - place.lo.x,
          place.hi.z - place.lo.z,
          (place.hi.y - place.lo.y) * 0.8,
        ) / 2;
      this.stillShade.look(V, this.sun, half * 0.96, 90);
      shoot(this.stillShade);
    }
    // Snap to whole texels so edges don't crawl.
    const span = 8.5;
    const step = (span * 2) / this.q.near;
    V.copy(this.at);
    V.set(
      Math.round(V.x / step) * step,
      Math.round(V.y / step) * step,
      Math.round(V.z / step) * step,
    );
    this.nearShade.look(V, this.sun, span, 40);
    if (place.scene) {
      // From across the bay nobody can see the shadow of someone so small.
      r.setRenderTarget(this.nearShade.target);
      r.clear();
    } else shoot(this.nearShade);
    r.setRenderTarget(target);
    r.render(this.scene, this.camera);
    this.frustum.setFromProjectionMatrix(
      M.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse),
    );
    this.cost.calls = info.render.calls;
    this.cost.triangles = info.render.triangles;
    info.autoReset = true;
  }

  /** Draw the still shadows again (after the graphics card lost everything). */
  refresh() {
    this.stale = true;
    this.lit = 1;
  }

  size(w: number, h: number) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Where things are on the screen, as shares of its width and height. */
  marks(): Mark[] {
    const g = this.game;
    const out: Mark[] = [];
    const add = (id: string, kind: Mark["kind"], x: number, y: number, z: number, nerve = 1) => {
      V.set(x, y, z);
      const far = V.distanceTo(this.at);
      W.copy(V).applyMatrix4(this.camera.matrixWorldInverse);
      const behind = W.z > -0.1;
      V.project(this.camera);
      let sx = V.x;
      let sy = V.y;
      if (behind) {
        sx = -sx;
        sy = -Math.abs(sy) - 0.5;
      }
      const m = Math.max(Math.abs(sx) / 0.86, Math.abs(sy) / 0.72);
      const off = behind || m > 1;
      const turn = Math.atan2(sy * 1, sx * this.camera.aspect);
      if (off) {
        sx /= m || 1;
        sy /= m || 1;
      }
      out.push({ id, kind, x: sx * 0.5 + 0.5, y: 0.5 - sy * 0.5, off, turn, far, nerve });
    };
    const end = g.place.finale;
    for (const f of g.folk) {
      if (f.out || f.def.secret || f.state === "held" || f.state === "thrown") continue;
      add(`folk-${f.id}`, "folk", f.p.x, f.p.y + f.stats.tall + 0.45, f.p.z, f.nerve);
    }
    if (g.held.length > 0) {
      if (end && g.held[0].def.kind === "spark") {
        const k = end.warmth.findIndex((w, i) => i > g.lastWarm && w.y > 0);
        const to = k >= 0 ? end.warmth[k] : end.lamp;
        add("goal", "thing", to.x, to.y + 0.6, to.z);
      } else add("blanket", "blanket", g.crew.p.x, g.crew.p.y + 1.5, g.crew.p.z);
    }
    return out;
  }

  dispose() {
    for (const p of this.people) p.body.dispose();
    for (const c of this.crew) c.dispose();
    this.spark?.dispose();
    this.hero.dispose();
    this.hose.dispose();
    this.fx.dispose();
    this.light.dispose();
    this.stillShade.dispose();
    this.nearShade.dispose();
    for (const t of this.trash) t.dispose();
    for (const l of this.loose) l.mesh.dispose();
    this.built.glass.dispose();
    void ONE;
  }
}
