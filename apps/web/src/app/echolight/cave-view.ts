/** Draws one flight. It knows no rules: it is handed the game and shows it. */
import { type Cave, type Event, type Game, seeded } from "@khelghar/echolight";
import * as THREE from "three";
import { buildRock, buildWater, rockDepth } from "./cave-mesh";
import { Creatures } from "./creatures";
import { dustMaterial, Echoes, rockMaterial, waterMaterial } from "./echo-shader";
import { loadModels, type Models } from "./models";

/** Two beds of rock per kind of cave. */
const ROCK: Record<Cave["rock"], [string, string]> = {
  chalk: ["#c2ab86", "#7d6a52"],
  slate: ["#8f9c9b", "#4d5a60"],
  rust: ["#c08455", "#6b4436"],
  deep: ["#94967f", "#474f45"],
};

const FOV = 36;

export interface ViewSettings {
  /** Extra light, 0 to 1. */
  aid: number;
  /** How much longer echoes stay. */
  linger: number;
  calm: boolean;
}

export class CaveView {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 1, 90);
  private echoes = new Echoes();
  private creatures: Creatures | null = null;
  private models: Models | null = null;
  private rock: THREE.Mesh | null = null;
  private water: THREE.Mesh | null = null;
  private moon: THREE.Mesh | null = null;
  private dust: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private box = new THREE.Vector3(40, 34, 4);
  private eye = new THREE.Vector3();
  private lead = { x: 0, y: 0 };
  private pull = 0;
  private span = 15;
  private resize: ResizeObserver;
  private slow = 0;
  private ratio: number;
  private finale = -1;
  private jolt = 0;
  private cave: Cave | null = null;
  private gone = false;
  private aside = 0;
  /** A panel covers part of the screen: 1 slides the bat clear of it. */
  panel = 0;

  constructor(
    private host: HTMLElement,
    private settings: ViewSettings,
  ) {
    const phone = matchMedia("(pointer: coarse)").matches;
    this.renderer = new THREE.WebGLRenderer({
      antialias: !phone,
      powerPreference: "high-performance",
    });
    this.ratio = Math.min(devicePixelRatio, phone ? 1.6 : 1.75);
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setClearColor("#000000");
    const { domElement } = this.renderer;
    domElement.setAttribute("aria-hidden", "true");
    domElement.style.cssText = "display:block;width:100%;height:100%";
    host.prepend(domElement);
    const spots = new Float32Array(phone ? 1200 : 1800);
    const random = seeded("dust");
    for (let i = 0; i < spots.length; i += 3) {
      spots[i] = random() * 40;
      spots[i + 1] = random() * 34;
      spots[i + 2] = random() * 4 - 2;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(spots, 3));
    this.dust = new THREE.Points(g, dustMaterial(this.echoes, this.box));
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);
    this.set(settings);
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(host);
    this.fit();
  }

  async load() {
    const models = await loadModels("/models/echolight.glb");
    if (this.gone) return;
    this.models = models;
    this.creatures = new Creatures(models, this.echoes, this.settings.calm);
    this.scene.add(this.creatures.group);
  }

  set(settings: ViewSettings) {
    this.settings = settings;
    const u = this.echoes.uniforms;
    u.uAid.value = settings.aid;
    u.uLinger.value = settings.linger;
    u.uCalm.value = settings.calm ? 1 : 0;
  }

  private fit() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // How much cave is on screen, top to bottom, whatever shape the screen is.
    this.span = Math.min(22, Math.max(13.5, 13 / this.camera.aspect));
    this.dust.material.uniforms.uDot.value = this.ratio * 2.6 * Math.min(1.6, h / 520);
    // Resizing wipes the picture, and nothing redraws it during a pause.
    if (this.rock) this.renderer.render(this.scene, this.camera);
  }

  /** Draw this flight. The rock is only built again for a different cave. */
  show(game: Game) {
    if (!this.models || !this.creatures) return;
    if (this.cave !== game.cave) this.build(game.cave, this.models);
    this.creatures.reset(game);
    this.echoes.clear();
    this.echoes.uniforms.uDawn.value = 0;
    this.finale = -1;
    this.lead = { x: 0, y: 0 };
    this.eye.set(game.bat.x, game.bat.y, 0);
  }

  private build(cave: Cave, models: Models) {
    this.clearCave();
    this.cave = cave;
    this.rock = new THREE.Mesh(
      buildRock(cave, models),
      rockMaterial(this.echoes, ...ROCK[cave.rock]),
    );
    this.scene.add(this.rock);
    const pools = buildWater(cave);
    if (pools) {
      this.water = new THREE.Mesh(pools, waterMaterial(this.echoes));
      this.water.renderOrder = 2;
      this.scene.add(this.water);
    }
    const last = cave.exit !== cave.start;
    this.echoes.uniforms.uHome.value.set(
      cave.exit.x,
      cave.exit.y + 1.2,
      last ? 0.85 : 0.5,
      last ? 6 : 4,
    );
    if (last) this.hangMoon(cave);
  }

  /** The last cave opens onto the night. */
  private hangMoon(cave: Cave) {
    const { x, y } = cave.exit;
    const z = rockDepth(cave, x, y);
    this.moon = new THREE.Mesh(
      new THREE.PlaneGeometry(11, 8),
      new THREE.ShaderMaterial({
        uniforms: { uDawn: this.echoes.uniforms.uDawn, uTime: this.echoes.uniforms.uTime },
        transparent: true,
        vertexShader: `varying vec2 v; void main(){ v = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `precision highp float; varying vec2 v; uniform float uDawn, uTime;
          float h(vec2 p){ return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); }
          float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
            return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
          void main(){
            float edge = length(v / vec2(4.3, 3.1)) + (n(v * 1.7) - 0.5) * 0.35 + (n(v * 5.0) - 0.5) * 0.1;
            float hole = smoothstep(1.0, 0.94, edge);
            vec2 m = v - vec2(1.1, 0.7);
            float disc = smoothstep(1.02, 0.98, length(m));
            float seas = 0.78 + 0.22 * smoothstep(0.3, 0.7, n(m * 2.2 + 4.0) * 0.7 + n(m * 5.0) * 0.3);
            vec2 cell = floor(v * 4.5);
            float star = step(0.86, h(cell)) * smoothstep(0.12, 0.0, length(fract(v * 4.5) - 0.3 - 0.4 * vec2(h(cell + 3.0), h(cell + 7.0))));
            vec3 sky = mix(vec3(0.05, 0.075, 0.13), vec3(0.1, 0.14, 0.2), smoothstep(-3.0, 2.0, v.y));
            sky += vec3(0.5, 0.58, 0.66) * 0.35 * exp(-max(0.0, length(m) - 1.0) * 1.3);
            vec3 c = mix(sky + star * 0.7, vec3(0.96, 0.94, 0.86) * seas, disc);
            gl_FragColor = vec4(c * (0.75 + 0.5 * uDawn), hole);
          }`,
      }),
    );
    this.moon.position.set(x - 0.4, y - 1.6, z + 1.6);
    this.scene.add(this.moon);
  }

  private clearCave() {
    for (const m of [this.rock, this.water, this.moon]) {
      if (!m) continue;
      this.scene.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    this.rock = this.water = this.moon = null;
  }

  hear(events: Event[], now: number) {
    for (const e of events) {
      if (e.type === "sound") {
        this.echoes.add(e.sound, now);
        if (e.sound.kind === "call") this.pull = 1;
        if (e.sound.kind === "stone") this.jolt = 0.25;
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
      this.creatures?.colony(
        new THREE.Vector3(cave.exit.x - 2, cave.exit.y - 14, -1),
        new THREE.Vector3(cave.exit.x + 0.8, cave.exit.y + 2, -2.4),
        this.finale,
        dt,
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
      this.eye.x + (calm ? 0 : this.lead.x * 0.25) + Math.sin(game.time * 61) * shake,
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
    this.creatures?.update(game, dt);
    this.renderer.render(this.scene, this.camera);
    this.pace(dt);
  }

  /** Slow phone? Draw fewer pixels rather than fewer frames. */
  private pace(dt: number) {
    this.slow = this.slow * 0.97 + (dt > 0.024 ? 0.03 : 0);
    if (this.slow < 0.75 || this.ratio <= 0.75) return;
    this.slow = 0;
    this.ratio = Math.max(0.75, this.ratio * 0.8);
    this.renderer.setPixelRatio(this.ratio);
    this.fit();
  }

  /** Where a spot in the cave is on screen, in CSS pixels. */
  project(x: number, y: number): { x: number; y: number } {
    const p = new THREE.Vector3(x, y, 0).project(this.camera);
    return {
      x: ((p.x + 1) / 2) * this.host.clientWidth,
      y: ((1 - p.y) / 2) * this.host.clientHeight,
    };
  }

  dispose() {
    this.gone = true;
    this.resize.disconnect();
    this.clearCave();
    this.creatures?.dispose();
    this.dust.geometry.dispose();
    this.dust.material.dispose();
    this.echoes.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
