/** Draws one flight. It knows no rules: it is handed the game and shows it. */
import { type Cave, type Event, type Game, type HunterKind, seeded } from "@khelghar/echolight";
import * as THREE from "three";
import { Assets } from "./assets";
import { Creatures } from "./creatures";
import {
  dropMaterial,
  dustMaterial,
  Echoes,
  type RockLook,
  rockMaterial,
  skinMaterial,
  waterMaterial,
} from "./echo-shader";
import { LEVELS, type Level, QUALITY } from "./quality";
import { buildRock, buildWater, depthAt, makeRock, type Rock } from "./rock";

/** Each kind of cave: two colours of rock, and which photographed layers it's made of. */
const ROCK: Record<Cave["rock"], RockLook> = {
  chalk: { a: "#cbb794", b: "#8d7759", layers: [0, 1, 0.6] },
  slate: { a: "#a9b2ad", b: "#5f6b6e", layers: [5, 0, 0.7] },
  rust: { a: "#c99666", b: "#7f5341", layers: [1, 0, 0.5] },
  deep: { a: "#a3a38c", b: "#565c50", layers: [0, 5, 0.6] },
};

const FOV = 36;
const DROPS = 96;

export interface ViewSettings {
  /** Extra light, 0 to 1. */
  aid: number;
  /** How much longer echoes stay. */
  linger: number;
  calm: boolean;
  level: Level;
}

/** What the last frame cost. */
export interface Cost {
  calls: number;
  triangles: number;
  /** Bytes of texture on the graphics card. */
  textures: number;
  level: Level;
  ratio: number;
}

export class CaveView {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 1, 90);
  private echoes = new Echoes();
  private assets: Assets;
  private creatures: Creatures;
  private rockMaps: { colour: THREE.Texture; relief: THREE.Texture } | null = null;
  private fine = false;
  private propMaps: { colour: THREE.Texture; relief: THREE.Texture; wet: THREE.Texture } | null =
    null;
  private pieces: THREE.Mesh[] = [];
  private materials: THREE.ShaderMaterial[] = [];
  private stoneMaterials: THREE.ShaderMaterial[] = [];
  private rock: Rock | null = null;
  private dust: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private drops: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private nextDrop = 0;
  private box = new THREE.Vector3(40, 34, 4);
  private eye = new THREE.Vector3();
  private lead = { x: 0, y: 0 };
  private pull = 0;
  private span = 15;
  private resize: ResizeObserver;
  private slow = 0;
  private level: Level;
  private ratio = 1;
  private finale = -1;
  private jolt = 0;
  private cave: Cave | null = null;
  private building = 0;
  private gone = false;
  private lost = false;
  private aside = 0;
  /** A panel covers part of the screen: 1 slides the bat clear of it. */
  panel = 0;
  /** The view turned itself down to keep up. */
  onLevel: (level: Level) => void = () => {};
  /** The bat's wings came down. */
  onBeat: (effort: number) => void = () => {};

  constructor(
    private host: HTMLElement,
    private settings: ViewSettings,
  ) {
    this.level = settings.level;
    const phone = matchMedia("(pointer: coarse)").matches;
    this.renderer = new THREE.WebGLRenderer({
      antialias: !phone && settings.level === "high",
      powerPreference: "high-performance",
    });
    this.renderer.setClearColor("#000000");
    this.renderer.info.autoReset = false;
    const { domElement } = this.renderer;
    domElement.setAttribute("aria-hidden", "true");
    domElement.style.cssText = "display:block;width:100%;height:100%";
    // A phone may take the graphics card away. Three puts everything back when it returns.
    domElement.addEventListener("webglcontextlost", this.onLost);
    domElement.addEventListener("webglcontextrestored", this.onBack);
    host.prepend(domElement);
    this.assets = new Assets(this.renderer);
    this.creatures = new Creatures(this.assets, this.echoes, settings.calm);
    this.creatures.onBeat = (effort) => this.onBeat(effort);
    this.scene.add(this.creatures.group);

    const random = seeded("dust");
    const spots = new Float32Array(QUALITY.high.dust * 3);
    for (let i = 0; i < spots.length; i += 3) {
      spots[i] = random() * 40;
      spots[i + 1] = random() * 34;
      spots[i + 2] = random() * 4 - 2;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(spots, 3));
    this.dust = new THREE.Points(g, dustMaterial(this.echoes, this.box));
    const d = new THREE.BufferGeometry();
    d.setAttribute("position", new THREE.BufferAttribute(new Float32Array(DROPS * 3), 3));
    d.setAttribute("aFrom", new THREE.BufferAttribute(new Float32Array(DROPS * 4).fill(-99), 4));
    d.setAttribute("aSpeed", new THREE.BufferAttribute(new Float32Array(DROPS * 4), 4));
    this.drops = new THREE.Points(d, dropMaterial(this.echoes));
    for (const p of [this.dust, this.drops]) {
      p.frustumCulled = false;
      p.renderOrder = 3;
      this.scene.add(p);
    }
    this.set(settings);
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(host);
    this.fit();
  }

  private onLost = (e: Event_) => {
    e.preventDefault();
    this.lost = true;
  };
  private onBack = () => {
    this.lost = false;
    this.echoes.renew();
  };

  /** What the first cave needs. The rest follows once that is up. */
  async load() {
    const [colour, relief, props] = await Promise.all([
      this.assets.texture("rock-512-colour"),
      this.assets.texture("rock-512-relief"),
      this.assets.skin("props"),
      this.assets.loadProps(this.level === "low"),
      this.creatures.load(["bat", "pup", "moth"]),
    ]);
    this.rockMaps = { colour, relief };
    this.propMaps = props;
  }

  /** The deeper caves' creatures, and the finer rock. */
  async loadRest() {
    await this.creatures.load(["snag", "stalker", "eel", "bat-far"]);
    await this.sharpen();
  }

  private async sharpen() {
    if (this.fine || !QUALITY[this.level].fine || !this.rockMaps) return;
    const [colour, relief] = await Promise.all([
      this.assets.texture("rock-1024-colour"),
      this.assets.texture("rock-1024-relief"),
    ]);
    if (this.gone || this.fine) return;
    this.fine = true;
    this.rockMaps = { colour, relief };
    for (const m of this.stoneMaterials) {
      m.uniforms.uColour.value = colour;
      m.uniforms.uRelief.value = relief;
    }
    this.assets.drop("rock-512-colour");
    this.assets.drop("rock-512-relief");
  }

  set(settings: ViewSettings) {
    const changed = settings.level !== this.level;
    this.settings = settings;
    this.level = settings.level;
    const u = this.echoes.uniforms;
    u.uAid.value = settings.aid;
    u.uLinger.value = settings.linger;
    u.uCalm.value = settings.calm ? 1 : 0;
    this.dust.geometry.setDrawRange(0, QUALITY[this.level].dust);
    this.slow = 0;
    if (changed) {
      for (const m of this.stoneMaterials) {
        m.defines.RELIEF = QUALITY[this.level].relief;
        m.needsUpdate = true;
      }
      void this.sharpen();
    }
    this.fit();
  }

  private fit() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.ratio = Math.min(devicePixelRatio, QUALITY[this.level].ratio);
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // How much cave is on screen, top to bottom, whatever shape the screen is.
    this.span = Math.min(22, Math.max(13.5, 13 / this.camera.aspect));
    const dot = this.ratio * 2.6 * Math.min(1.6, h / 520);
    this.dust.material.uniforms.uDot.value = dot;
    this.drops.material.uniforms.uDot.value = dot;
    // Resizing wipes the picture, and nothing redraws it during a pause.
    if (this.pieces.length && !this.lost) this.renderer.render(this.scene, this.camera);
  }

  /** Draw this flight. The rock is only built again for a different cave. */
  async show(game: Game): Promise<boolean> {
    if (!this.rockMaps) return false;
    const turn = ++this.building;
    const kinds = new Set<HunterKind>(game.cave.hunters.map((h) => h.kind));
    await this.creatures.load([...kinds]);
    if (this.gone || turn !== this.building) return false;
    if (this.cave !== game.cave && !(await this.build(game.cave, turn))) return false;
    const last = game.cave.exit !== game.cave.start;
    if (last) void this.creatures.load(["bat-far"]);
    const [stone, drop] =
      this.stoneMaterials.length > 1 ? [this.stoneMaterials[1], this.materials[0]] : [];
    this.creatures.reset(game, this.rock as Rock, stone as THREE.Material, drop as THREE.Material);
    this.echoes.clear();
    this.echoes.uniforms.uDawn.value = 0;
    this.finale = -1;
    this.lead = { x: 0, y: 0 };
    this.eye.set(game.bat.x, game.bat.y, 0);
    return true;
  }

  private async build(cave: Cave, turn: number): Promise<boolean> {
    if (!this.rockMaps || !this.propMaps) return false;
    const q = QUALITY[this.level];
    const work = buildRock(cave, this.assets.part, q);
    let step = work.next();
    let since = performance.now();
    while (!step.done) {
      if (performance.now() - since > 14) {
        await new Promise((r) => setTimeout(r));
        if (this.gone || turn !== this.building) return false;
        since = performance.now();
      }
      step = work.next();
    }
    this.clearCave();
    this.cave = cave;
    this.rock = makeRock(cave);
    const look = ROCK[cave.rock];
    const stone = rockMaterial(this.echoes, look, this.rockMaps, q.relief);
    const loose = rockMaterial(this.echoes, look, this.rockMaps, q.relief, true);
    this.stoneMaterials = [stone, loose];
    const props = skinMaterial(this.echoes, this.propMaps, {
      keep: 1,
      still: true,
      blood: "#ffb070",
    });
    const crystal = skinMaterial(this.echoes, this.propMaps, {
      keep: 2.1,
      still: true,
      glass: 1,
      tint: "#f0dcd8",
      blood: "#ffb0a0",
    });
    const drop = skinMaterial(this.echoes, this.propMaps, {
      keep: 1,
      still: true,
      glass: 0.8,
      tint: "#9fc4c4",
      self: 0.06,
    });
    this.materials = [drop, props, crystal];
    const add = (g: THREE.BufferGeometry, m: THREE.Material, order = 0) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.renderOrder = order;
      this.scene.add(mesh);
      this.pieces.push(mesh);
      return mesh;
    };
    const { value } = step;
    for (const g of value.stone) add(g, stone);
    for (const g of value.props) add(g, props);
    for (const g of value.crystal) add(g, crystal);
    // Drawn first: it hides the most.
    add(value.face, new THREE.MeshBasicMaterial({ color: 0 }), -1);
    const pools = buildWater(cave);
    if (pools) {
      const water = waterMaterial(this.echoes);
      this.materials.push(water);
      add(pools, water, 2);
    }
    this.echoes.uniforms.uPool.value.forEach((v, i) => {
      const p = cave.pools[i];
      if (p) v.set(p.left, p.right, p.y, p.bottom);
      else v.set(1, 0, -99, -99);
    });
    const last = cave.exit !== cave.start;
    this.echoes.uniforms.uHome.value.set(
      cave.exit.x,
      cave.exit.y + 1.2,
      last ? 0.95 : 0.55,
      last ? 6 : 4,
    );
    if (last) this.hangMoon(cave);
    return true;
  }

  /** The last cave opens onto the night. */
  private hangMoon(cave: Cave) {
    const { x, y } = cave.exit;
    const z = this.rock ? depthAt(this.rock, x, y - 1.5) : -6;
    const moon = new THREE.TextureLoader().load("/textures/echolight/moon.webp");
    moon.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 9),
      new THREE.ShaderMaterial({
        uniforms: {
          uDawn: this.echoes.uniforms.uDawn,
          uTime: this.echoes.uniforms.uTime,
          uMoon: { value: moon },
        },
        transparent: true,
        vertexShader: `varying vec2 v; void main(){ v = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: MOON,
      }),
    );
    mesh.position.set(x - 0.4, y - 1.6, z + 1.7);
    mesh.renderOrder = 1;
    mesh.userData.texture = moon;
    this.scene.add(mesh);
    this.pieces.push(mesh);
  }

  private clearCave() {
    for (const m of this.pieces) {
      this.scene.remove(m);
      m.geometry.dispose();
      (m.userData.texture as THREE.Texture | undefined)?.dispose();
      if (!this.materials.includes(m.material as THREE.ShaderMaterial))
        (m.material as THREE.Material).dispose();
    }
    for (const m of [...this.materials, ...this.stoneMaterials]) m.dispose();
    this.pieces = [];
    this.materials = [];
    this.stoneMaterials = [];
    this.cave = null;
  }

  /** Throw some water about. */
  private spray(x: number, y: number, z: number, now: number, many: number, power: number) {
    const { aFrom, aSpeed } = this.drops.geometry.attributes;
    for (let i = 0; i < many; i++) {
      const k = this.nextDrop++ % DROPS;
      const a = Math.random() * 6.28;
      const out = power * (0.25 + Math.random() * 0.5);
      aFrom.setXYZW(k, x, y, z, now + Math.random() * 0.05);
      aSpeed.setXYZW(
        k,
        Math.cos(a) * out,
        power * (0.7 + Math.random() * 0.9),
        Math.sin(a) * out,
        0.35 + power * 0.13,
      );
    }
    aFrom.needsUpdate = aSpeed.needsUpdate = true;
  }

  hear(events: Event[], game: Game) {
    const now = game.time;
    for (const e of events) {
      if (e.type === "sound") {
        const { kind, x, y } = e.sound;
        this.echoes.add(e.sound, now);
        if (kind === "call") this.pull = 1;
        if (kind === "stone") this.jolt = 0.25;
        if (kind === "call" || kind === "chirp") this.creatures.called(kind === "call");
        if (kind === "pup") {
          const i = game.pups.findIndex((p) => Math.hypot(p.x - x, p.y - y) < 0.6);
          if (i >= 0) this.creatures.peeped(i);
        }
        const pool = game.cave.pools.find(
          (p) => x > p.left && x < p.right && Math.abs(y - p.y) < 1.2,
        );
        if (
          pool &&
          (kind === "drip" || kind === "splash" || kind === "stone" || kind === "bubbles")
        ) {
          const big = kind === "drip" ? 0.35 : kind === "bubbles" ? 0.3 : 1;
          this.echoes.splash(x, 0, now, big);
          this.spray(
            x,
            pool.y,
            0,
            now,
            kind === "drip" ? 5 : kind === "bubbles" ? 4 : 26,
            kind === "drip" ? 1.3 : kind === "bubbles" ? 0.8 : 3.1,
          );
        } else if (kind === "drip") this.spray(x, y - 0.2, 0, now, 4, 1);
      } else if (e.type === "caught") this.jolt = 0.5;
      else if (e.type === "back") this.echoes.clear();
    }
  }

  /** Light the way home for the ending. */
  celebrate() {
    this.finale = 0;
  }
  get celebrated() {
    return this.finale;
  }

  draw(game: Game, dt: number) {
    if (this.lost || this.cave !== game.cave) return;
    const { bat, cave } = game;
    const { calm } = this.settings;
    const u = this.echoes.uniforms;
    this.echoes.tick(game.time);
    u.uBat.value.set(bat.x, bat.y, 0, game.status === "caught" ? 0 : 1);
    const k = 1 - Math.exp(-2.2 * dt);
    this.lead.x += (bat.vx * 0.5 - this.lead.x) * k;
    this.lead.y += (bat.vy * 0.45 - this.lead.y) * k;
    const want = { x: bat.x + this.lead.x, y: bat.y + this.lead.y };
    if (this.finale >= 0) {
      this.finale += dt;
      u.uDawn.value = Math.min(0.62, this.finale * 0.16);
      want.x = cave.exit.x;
      want.y = cave.exit.y - 1;
      this.creatures.colony(
        FROM.set(cave.exit.x - 2, cave.exit.y - 14, -1),
        TO.set(cave.exit.x + 0.3, cave.exit.y - 0.9, -2.4),
        this.finale,
        dt,
        this.level === "low" ? 18 : 30,
      );
    }
    const c = 1 - Math.exp(-(this.finale >= 0 ? 1.2 : 5) * dt);
    this.eye.x += (want.x - this.eye.x) * c;
    this.eye.y += (want.y - this.eye.y) * c;
    this.pull = calm ? 0 : Math.max(0, this.pull - dt * 0.55);
    this.jolt = calm ? 0 : Math.max(0, this.jolt - dt);
    const ease = this.pull * this.pull * (3 - 2 * this.pull);
    const far = (this.span * (1 + ease * 0.1)) / 2 / Math.tan((FOV / 2) * (Math.PI / 180));
    const shake = this.jolt * 0.3;
    this.camera.position.set(
      this.eye.x + (calm ? 0 : this.lead.x * 0.32) + Math.sin(game.time * 61) * shake,
      this.eye.y + far * 0.1 + Math.cos(game.time * 53) * shake,
      far,
    );
    this.camera.lookAt(this.eye.x, this.eye.y, -0.6);
    this.aside += (this.panel - this.aside) * (calm ? 1 : 1 - Math.exp(-4 * dt));
    const { clientWidth: w, clientHeight: h } = this.host;
    // Panels sit on the left of wide screens and along the bottom of narrow ones.
    const [ox, oy] = innerWidth >= 640 ? [-160, 0] : [0, h * 0.27];
    this.camera.setViewOffset(w, h, ox * this.aside, oy * this.aside, w, h);
    this.dust.material.uniforms.uCentre.value.set(this.eye.x, this.eye.y, -0.3);
    this.creatures.update(game, dt);
    const tall = (this.span * (1 + ease * 0.1)) / 2;
    this.creatures.cull(
      this.eye.x,
      this.eye.y,
      tall * this.camera.aspect * (1 + this.aside),
      tall * (1 + this.aside),
    );
    // Whole pieces of cave that no light can reach aren't drawn at all.
    for (const m of this.pieces) {
      const s = m.geometry.boundingSphere;
      if (s && m.renderOrder === 0)
        m.visible = this.echoes.lights(s.center.x, s.center.y, s.radius);
    }
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
    this.pace(dt);
  }

  /** What the last frame cost, for the checks. */
  get cost(): Cost {
    const { calls, triangles } = this.renderer.info.render;
    return {
      calls,
      triangles,
      textures: this.assets.bytes + this.echoes.bytes,
      level: this.level,
      ratio: this.ratio,
    };
  }

  /** Slow phone? Draw less rather than fewer frames. */
  private pace(dt: number) {
    this.slow = this.slow * 0.985 + (dt > 0.024 ? 0.015 : 0);
    if (this.slow < 0.7) return;
    this.slow = 0;
    const i = LEVELS.indexOf(this.level);
    if (i === 0) {
      // Already at the lowest: fewer pixels is all that's left.
      if (this.ratio <= 0.7) return;
      this.ratio = Math.max(0.7, this.ratio * 0.85);
      this.renderer.setPixelRatio(this.ratio);
      return;
    }
    this.set({ ...this.settings, level: LEVELS[i - 1] });
    this.onLevel(this.level);
  }

  /** Where a spot in the cave is on screen, in CSS pixels. */
  project(x: number, y: number): { x: number; y: number } {
    const p = SPOT.set(x, y, 0).project(this.camera);
    return {
      x: ((p.x + 1) / 2) * this.host.clientWidth,
      y: ((1 - p.y) / 2) * this.host.clientHeight,
    };
  }

  dispose() {
    this.gone = true;
    this.building++;
    this.resize.disconnect();
    const { domElement } = this.renderer;
    domElement.removeEventListener("webglcontextlost", this.onLost);
    domElement.removeEventListener("webglcontextrestored", this.onBack);
    this.clearCave();
    this.creatures.dispose();
    for (const p of [this.dust, this.drops]) {
      p.geometry.dispose();
      p.material.dispose();
    }
    this.assets.dispose();
    this.echoes.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    domElement.remove();
  }
}

type Event_ = globalThis.Event;
const SPOT = new THREE.Vector3();
const FROM = new THREE.Vector3();
const TO = new THREE.Vector3();

const MOON = /* glsl */ `
precision highp float;
varying vec2 v;
uniform float uDawn, uTime;
uniform sampler2D uMoon;
float h(vec2 p) { return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); }
float n(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  /* The mouth of the cave: broken rock, with grass and roots hanging into it. */
  float edge = length(v / vec2(4.6, 3.4)) + (n(v * 1.3) - 0.5) * 0.34 + (n(v * 4.0) - 0.5) * 0.12 + (n(v * 13.0) - 0.5) * 0.035;
  float a = atan(v.y, v.x);
  float blade = pow(n(vec2(a * 46.0, 3.0)), 3.0) * 0.2 * smoothstep(0.1, 0.9, v.y);
  float hole = smoothstep(1.0, 0.965, edge + blade);
  vec2 m = (v - vec2(1.3, 0.1)) / 1.05;
  float r = length(m);
  /* A ball lit from the side, wearing the real moon's face. */
  float z = sqrt(max(0.0, 1.0 - r * r));
  vec3 face = texture2D(uMoon, m * 0.5 + 0.5).rgb;
  float lit = smoothstep(-0.12, 0.35, dot(normalize(vec3(m, z)), normalize(vec3(0.55, 0.3, 0.75))));
  float disc = smoothstep(1.0, 0.985, r);
  vec2 cell = floor(v * 5.5);
  float big = h(cell + 11.0);
  float twinkle = 0.75 + 0.25 * sin(uTime * (1.0 + big * 2.0) + big * 40.0);
  float star = step(0.8, h(cell)) * smoothstep(0.13 * big + 0.03, 0.0, length(fract(v * 5.5) - 0.2 - 0.6 * vec2(h(cell + 3.0), h(cell + 7.0)))) * twinkle;
  vec3 night = mix(vec3(0.028, 0.04, 0.066), vec3(0.07, 0.095, 0.13), smoothstep(-3.2, 2.0, v.y));
  float cloud = smoothstep(0.45, 0.85, n(v * vec2(0.5, 1.5) + vec2(uTime * 0.012, 0.0)) * 0.65 + n(v * vec2(1.4, 4.0) + 7.0 + vec2(uTime * 0.02, 0.0)) * 0.35);
  float halo = exp(-max(0.0, r - 1.0) * 1.25);
  night += vec3(0.42, 0.48, 0.55) * halo * (0.28 + 0.3 * cloud);
  vec3 c = mix(night + star * 0.8 * (1.0 - cloud), face * vec3(1.18, 1.12, 1.0) * lit + 0.012, disc);
  c = mix(c, vec3(0.34, 0.38, 0.43) * (0.25 + halo * 0.75), cloud * 0.55);
  /* The rim of rock catches the light. */
  float lip = smoothstep(0.86, 1.0, edge + blade) * hole;
  c = mix(c, vec3(0.02, 0.022, 0.02), lip * 0.85);
  gl_FragColor = vec4(pow(c * (0.85 + 0.45 * uDawn), vec3(1.0 / 2.2)), hole);
}`;
