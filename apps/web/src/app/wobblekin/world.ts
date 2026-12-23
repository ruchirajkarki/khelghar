/** Builds one island: ground, sea, sky, plants and the obstacles of its course. */
import {
  type Course,
  groundAt,
  hashText,
  makeRng,
  WATER_LEVEL,
  type Zone,
} from "@khelghar/wobblekin";
import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Fog,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  type Scene,
  ShaderMaterial,
  SphereGeometry,
} from "three";
import { type IslandLook, LOOKS } from "./palette";
import type { Props } from "./props";

/** Camp furniture, in world metres. Creatures stand in two columns of three. */
export const NEST = { x: -9.1, z: 4.7 };
export const WHEEL = { x: -5.7, z: 4.7, top: 0.475 };
export const GATE = { x: -7.4, z: -5.3 };
export const SPOTS = [
  { x: -9, z: 2.1 },
  { x: -6.1, z: 2.1 },
  { x: -9, z: -0.65 },
  { x: -6.1, z: -0.65 },
  { x: -9, z: -3.4 },
  { x: -6.1, z: -3.4 },
] as const;
const SEA = -1;
export const LANE_HALF = 3.3;

const smooth = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

/** Smooth random hills, the same everywhere. */
function bumps(x: number, z: number): number {
  const h = (a: number, b: number) => {
    const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const u = smooth(x - xi);
  const v = smooth(z - zi);
  const a = h(xi, zi) * (1 - u) + h(xi + 1, zi) * u;
  const b = h(xi, zi + 1) * (1 - u) + h(xi + 1, zi + 1) * u;
  return a * (1 - v) + b * v;
}

const LEAFY = new Set(["tuft", "reeds", "curl", "trumpet"]);

const NOISE_GLSL = /* glsl */ `
varying vec3 vPlace;
float wkH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wkN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(wkH(i), wkH(i+vec2(1,0)), f.x), mix(wkH(i+vec2(0,1)), wkH(i+vec2(1,1)), f.x), f.y); }
`;

export class World {
  readonly group = new Group();
  readonly look: IslandLook;
  /** Seconds, for wind and water. */
  readonly clock = { value: 0 };
  private blow = { value: 1 };
  private trash: { dispose(): void }[] = [];
  private streaks: { mesh: InstancedMesh; zones: Zone[]; seeds: number[] } | null = null;
  private streamers: { mesh: Mesh; x: number; z: number }[] = [];
  private dummy = new Object3D();
  private propMaterial: MeshStandardMaterial;
  private leafMaterial: MeshStandardMaterial;

  constructor(
    readonly course: Course,
    lookName: string,
    seedText: string,
    private props: Props,
    private kind: "island" | "meadow" = "island",
  ) {
    this.look = LOOKS[lookName] ?? LOOKS.meadow;
    this.propMaterial = this.keep(
      new MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
    );
    this.leafMaterial = this.keep(new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
    this.leafMaterial.color.setScalar(1.7);
    this.leafMaterial.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.clock;
      s.uniforms.uBlow = this.blow;
      s.vertexShader = `uniform float uTime; uniform float uBlow;\n${s.vertexShader}`.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 wkRoot = instanceMatrix[3].xyz;
          float wkBend = position.y * position.y * 0.16 * uBlow;
          float wkWave = sin(uTime * 1.7 + wkRoot.x * 0.7 + wkRoot.z * 0.4) * 0.6 + sin(uTime * 3.9 + wkRoot.x * 2.1) * 0.25;
          transformed.x += wkBend * (wkWave - 0.35 * (uBlow - 1.0));
          transformed.z += wkBend * wkWave * 0.35;
        #endif`,
      );
    };
    const windy = course.zones.some((z) => z.kind === "wind");
    this.blow.value = windy ? 3.2 : 1;
    const rng = makeRng(hashText(seedText));
    this.sky();
    this.ground();
    this.sea();
    this.scatter(rng);
    this.furniture();
    this.obstacles(rng);
  }

  private keep<T extends { dispose(): void }>(x: T): T {
    this.trash.push(x);
    return x;
  }

  addTo(scene: Scene) {
    scene.add(this.group);
    scene.fog = new Fog(this.look.haze, 26, 85);
  }

  dispose() {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      if ((o as InstancedMesh).isInstancedMesh) (o as InstancedMesh).dispose();
    });
    for (const t of this.trash) t.dispose();
    this.trash = [];
  }

  private get right() {
    return this.kind === "meadow" ? 3 : this.course.length + 8;
  }

  /** Ground height to draw. Only the lanes have to match the physics exactly. */
  heightAt(x: number, z: number): number {
    const { course } = this;
    let h = groundAt(course, x);
    const zone = course.zones.find((q) => x >= q.from && x <= q.to);
    if (zone?.kind === "log") h = h * 0.74 - 0.02;
    if (zone?.kind === "stream") h *= 1 - smooth((Math.abs(z) - 3.9) / 1.1);
    if (zone?.kind === "gap") h *= 1.25;
    // Hills behind, never in the way of the camera.
    const behind = smooth((-z - 4.6) / 4);
    h += behind * (0.35 + 1.9 * bumps(x * 0.21 + 9, z * 0.23));
    h += 0.09 * (bumps(x * 0.9, z * 0.9) - 0.5) * smooth((Math.abs(z) - 3.6) / 1.2);
    // The shore, all the way round.
    const front = 6.5 + 0.9 * (bumps(x * 0.33, 3) - 0.5) - z;
    const back = z + 11.5 + 2.6 * bumps(x * 0.19, 7);
    const left = x + 14.5 + 1.8 * bumps(z * 0.3, 1);
    const right = this.right - x + 1.8 * bumps(z * 0.3, 5);
    const inside = Math.min(front, back, left, right);
    if (inside < 1.4) {
      const t = smooth((1.4 - inside) / 3.4);
      h = h * (1 - t) + -2.1 * t;
    }
    return h;
  }

  private sky() {
    const g = this.keep(new SphereGeometry(140, 24, 14));
    const m = this.keep(
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          top: { value: new Color(this.look.sky) },
          low: { value: new Color(this.look.haze) },
        },
        vertexShader:
          "varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: `varying vec3 d; uniform vec3 top; uniform vec3 low;
          void main(){
            float h = clamp(d.y * 2.6 + 0.02, 0.0, 1.0);
            vec3 c = mix(low, top, pow(h, 0.7));
            float sun = max(0.0, dot(normalize(d), normalize(vec3(-0.45, 0.42, -0.8))));
            c += vec3(1.0, 0.85, 0.6) * (pow(sun, 60.0) * 0.28 + pow(sun, 6.0) * 0.1);
            gl_FragColor = vec4(c, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    );
    const mesh = new Mesh(g, m);
    mesh.renderOrder = -10;
    mesh.name = "sky";
    this.group.add(mesh);
  }

  private ground() {
    const { course, look } = this;
    const xs: number[] = [];
    const fine = course.zones.filter(
      (z) => z.kind === "gap" || z.kind === "log" || z.kind === "rubble",
    );
    for (let x = -18.5; x < this.right + 4; ) {
      xs.push(x);
      const near = fine.some((z) => x > z.from - 0.3 && x < z.to + 0.2);
      x += near ? 0.09 : 0.28;
    }
    const zs = [
      -17, -15, -13.4, -12, -10.8, -9.6, -8.6, -7.6, -6.7, -5.9, -5.2, -4.6, -4.1, -3.7, -3.2, -2.4,
      -1.2, 0, 1.2, 2.4, 3.2, 3.7, 4.1, 4.5, 4.9, 5.3, 5.8, 6.3, 6.8, 7.4, 8.1, 9, 10.5,
    ];
    const n = xs.length * zs.length;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const grass = new Color(look.ground);
    const grass2 = new Color(look.ground2);
    const path = new Color(look.path);
    const cliff = new Color(look.cliff);
    const wet = new Color(look.cliff).multiplyScalar(0.55);
    const c = new Color();
    let i = 0;
    for (const x of xs)
      for (const z of zs) {
        const y = this.heightAt(x, z);
        pos.set([x, y, z], i * 3);
        const steep =
          Math.abs(this.heightAt(x + 0.12, z) - this.heightAt(x - 0.12, z)) / 0.24 +
          Math.abs(this.heightAt(x, z + 0.15) - this.heightAt(x, z - 0.15)) / 0.3;
        const zone = course.zones.find((q) => x >= q.from - 0.1 && x <= q.to + 0.1);
        c.copy(grass).lerp(grass2, smooth(bumps(x * 0.5, z * 0.5) * 1.5 - 0.3));
        const trodden = 1 - smooth((Math.abs(z) - 2.5 - 0.9 * bumps(x * 0.8, z > 0 ? 2 : 8)) / 0.8);
        c.lerp(path, trodden * (zone?.kind === "dune" ? 1 : 0.86));
        if (zone?.kind === "dune") c.lerp(path, 1 - smooth((Math.abs(z) - 4) / 2));
        c.lerp(cliff, smooth((steep - 0.75) / 0.9) * (zone?.kind === "dune" ? 0.25 : 1));
        c.lerp(cliff, smooth((-0.25 - y) / 0.5) * 0.8);
        c.lerp(wet, smooth((-0.72 - y) / 0.35));
        // A gap falls into shadow, so it reads as a hole and not a path.
        if (zone?.kind === "gap") c.multiplyScalar(1 - 0.72 * smooth(-y / 0.9));
        col.set([c.r, c.g, c.b], i * 3);
        i++;
      }
    const index: number[] = [];
    const w = zs.length;
    for (let a = 0; a < xs.length - 1; a++)
      for (let b = 0; b < w - 1; b++) {
        const p = a * w + b;
        index.push(p, p + 1, p + w, p + 1, p + w + 1, p + w);
      }
    const g = this.keep(new BufferGeometry());
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("color", new BufferAttribute(col, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    const m = this.keep(new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
    m.onBeforeCompile = (s) => {
      s.vertexShader = `varying vec3 vPlace;\n${s.vertexShader}`.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvPlace = position;",
      );
      s.fragmentShader = `${NOISE_GLSL}${s.fragmentShader}`.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        mat2 wkR = mat2(0.8, 0.6, -0.6, 0.8);
        vec2 wkQ = vPlace.xz;
        float wkA = wkN(wkQ * 0.7) * 0.4 + wkN(wkR * wkQ * 1.9) * 0.3
          + wkN(wkR * wkR * wkQ * 5.3) * 0.18 + wkN(wkR * wkR * wkR * wkQ * 17.0) * 0.12;
        diffuseColor.rgb *= 0.8 + 0.4 * wkA;`,
      );
    };
    const mesh = new Mesh(g, m);
    mesh.receiveShadow = true;
    mesh.name = "ground";
    this.group.add(mesh);
  }

  /** Sea and stream water, one material: deep far out, pale and foamy at the edges. */
  private sea() {
    const m = this.keep(
      new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.28,
        transparent: true,
        opacity: 0.93,
      }),
    );
    m.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.clock;
      s.vertexShader =
        `attribute float shore; varying float vShore; varying vec3 vPlace;\n${s.vertexShader}`.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvPlace = position; vShore = shore;",
        );
      s.fragmentShader =
        `uniform float uTime; varying float vShore;\n${NOISE_GLSL}${s.fragmentShader}`
          .replace(
            "#include <color_fragment>",
            `#include <color_fragment>
            vec2 wkP = vPlace.xz;
            float wkW = wkN(wkP * 0.9 + vec2(uTime * 0.25, uTime * 0.1)) + wkN(wkP * 2.3 - vec2(uTime * 0.3, 0.0));
            diffuseColor.rgb *= 0.9 + 0.13 * wkW;
            float wkRing = sin(vShore * 7.0 - uTime * 0.9 + wkN(wkP * 1.6) * 3.0);
            float wkFoam = smoothstep(0.86, 0.97, vShore + 0.13 * wkN(wkP * 5.0 + uTime * 0.2))
              + smoothstep(0.93, 1.0, wkRing) * smoothstep(0.35, 0.8, vShore) * 0.55;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.97, 0.96, 0.9), clamp(wkFoam, 0.0, 1.0) * 0.8);`,
          )
          .replace(
            "#include <normal_fragment_begin>",
            `#include <normal_fragment_begin>
            normal = normalize(normal + 0.09 * vec3(wkN(wkP * 2.0 + uTime * 0.5) - 0.5, wkN(wkP * 2.0 + 9.0 - uTime * 0.4) - 0.5, 0.0));`,
          );
    };
    const deep = new Color(this.look.sea);
    const pale = new Color(this.look.shallows);
    const c = new Color();
    const sheet = (x0: number, x1: number, z0: number, z1: number, step: number, level: number) => {
      const nx = Math.max(2, Math.round((x1 - x0) / step));
      const nz = Math.max(2, Math.round((z1 - z0) / step));
      const pos: number[] = [];
      const col: number[] = [];
      const shore: number[] = [];
      const index: number[] = [];
      for (let a = 0; a <= nx; a++)
        for (let b = 0; b <= nz; b++) {
          const x = x0 + ((x1 - x0) * a) / nx;
          const z = z0 + ((z1 - z0) * b) / nz;
          pos.push(x, level, z);
          const depth = level - this.heightAt(x, z);
          const near = Math.exp(-Math.max(0, depth) * (level === SEA ? 1.9 : 2.6));
          c.copy(deep).lerp(pale, near * 0.9);
          col.push(c.r, c.g, c.b);
          shore.push(depth <= 0 ? 1 : near);
        }
      const w = nz + 1;
      for (let a = 0; a < nx; a++)
        for (let b = 0; b < nz; b++) {
          const p = a * w + b;
          index.push(p, p + 1, p + w, p + 1, p + w + 1, p + w);
        }
      const g = this.keep(new BufferGeometry());
      g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
      g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
      g.setAttribute("shore", new BufferAttribute(new Float32Array(shore), 1));
      g.setIndex(index);
      g.computeVertexNormals();
      const mesh = new Mesh(g, m);
      mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    };
    sheet(-30, this.right + 16, -26, 18, 0.7, SEA);
    // Open sea beyond, coarser and a touch lower.
    const far = this.keep(new PlaneGeometry(400, 400));
    far.rotateX(-Math.PI / 2);
    const mesh = new Mesh(
      far,
      this.keep(new MeshStandardMaterial({ color: this.look.sea, roughness: 0.4 })),
    );
    mesh.position.set(this.course.length / 2, SEA - 0.04, 0);
    this.group.add(mesh);
    for (const z of this.course.zones)
      if (z.kind === "stream") sheet(z.from - 0.1, z.to + 0.1, -5.1, 5.1, 0.3, WATER_LEVEL);
  }

  /** Many copies of one prop in one draw. */
  private many(
    name: string,
    places: {
      x: number;
      y: number;
      z: number;
      s: number;
      turn: number;
      sy?: number;
      sx?: number;
      tint?: number;
    }[],
    shadow = true,
  ) {
    const g = this.props.get(name);
    if (!g || !places.length) return;
    const leafy = LEAFY.has(name);
    const mesh = new InstancedMesh(g, leafy ? this.leafMaterial : this.propMaterial, places.length);
    const d = this.dummy;
    const tint = new Color();
    places.forEach((p, i) => {
      d.position.set(p.x, p.y, p.z);
      d.rotation.set(0, p.turn, 0);
      d.scale.set(p.sx ?? p.s, p.sy ?? p.s, p.s);
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
      const t = p.tint ?? 1;
      mesh.setColorAt(i, tint.setRGB(t, t, t * 0.98));
    });
    mesh.castShadow = shadow && !leafy;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    mesh.name = name;
    this.group.add(mesh);
  }

  private scatter(rng: () => number) {
    const places = new Map<string, Parameters<World["many"]>[1]>();
    const put = (name: string, x: number, z: number, s: number) => {
      const y = this.heightAt(x, z) - 0.03;
      if (y < -0.35) return;
      const list = places.get(name) ?? [];
      list.push({ x, y, z, s, turn: rng() * 6.28, tint: 0.86 + 0.24 * rng() });
      places.set(name, list);
    };
    const from = -14;
    const long = this.right - from;
    const pick = (list: readonly string[]) => list[Math.floor(rng() * list.length)];
    const blocked = (x: number) =>
      this.course.zones.some(
        (z) => (z.kind === "gap" || z.kind === "stream") && x > z.from - 0.5 && x < z.to + 0.5,
      );
    // Trees stand behind, spaced out so each reads on its own.
    const trees = Math.round(long * 0.62);
    for (let i = 0; i < trees; i++) {
      const x = from + ((i + 0.2 + 0.6 * rng()) / trees) * long;
      const z = -5.6 - 4.8 * rng();
      if (blocked(x) && z > -6.5) continue;
      if (Math.abs(x - GATE.x) < 2.6 && z > -7) continue;
      put(pick(this.look.trees), x, z, 0.75 + 0.5 * rng());
    }
    const small = Math.round((long / 10) * this.look.thick);
    for (let i = 0; i < small; i++) {
      const x = from + rng() * long;
      const front = rng() < 0.4;
      const z = front ? 3.9 + 2.1 * rng() : -3.9 - 6 * rng();
      if (blocked(x)) continue;
      // Leave the camp's furniture clear.
      if (front && x > NEST.x - 1.9 && x < WHEEL.x + 2.1) continue;
      if (!front && Math.abs(x - GATE.x) < 1.6 && z > -6.2) continue;
      const name = pick(this.look.small);
      const low = front && name !== "tuft" && name !== "puffs" && name !== "rock2";
      put(name, x, z, (0.7 + 0.6 * rng()) * (low ? 0.6 : 1));
    }
    for (const z of this.course.zones) {
      if (z.kind !== "stream") continue;
      for (let i = 0; i < 26; i++) {
        const side = rng() < 0.3 ? 1 : -1;
        const x = z.from + 0.4 + rng() * (z.to - z.from - 0.8);
        const s = side > 0 ? 0.55 : 0.8 + 0.4 * rng();
        put("reeds", x, side * (4.35 + 0.5 * rng()), s);
      }
    }
    for (const [name, list] of places) this.many(name, list, name !== "rock2" && name !== "puffs");
    // Neighbouring islands, faint in the haze.
    this.many(
      "rock3",
      [
        { x: -22, y: -2.2, z: -40, s: 9, sy: 5, turn: 0.4 },
        { x: this.course.length * 0.5, y: -2.4, z: -52, s: 13, sy: 6, turn: 2 },
        { x: this.course.length + 26, y: -2.2, z: -34, s: 8, sy: 6, turn: 4 },
      ],
      false,
    );
  }

  private one(name: string, x: number, y: number, z: number, s = 1, turn = 0): Mesh | null {
    const g = this.props.get(name);
    if (!g) return null;
    const mesh = new Mesh(g, this.propMaterial);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(s);
    mesh.rotation.y = turn;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  private furniture() {
    if (this.kind === "meadow") {
      this.one("gate", -7.4, 0, 4.6);
      return;
    }
    this.one("nest", NEST.x, 0, NEST.z);
    this.one("wheel", WHEEL.x, 0, WHEEL.z);
    this.one("gate", GATE.x, this.heightAt(GATE.x, GATE.z), GATE.z);
    this.one("boat", -13.8, SEA - 0.12, 6.2, 1.15, 0.5)?.rotateZ(0.05);
    this.one("shells", 0, 0, 0);
    this.one("arch", this.course.length, 0, 0);
  }

  private obstacles(rng: () => number) {
    const { zones } = this.course;
    this.many(
      "log",
      zones
        .filter((z) => z.kind === "log")
        .map((z) => {
          // The curve of the bark matches the top of the bump you walk over.
          const r = z.size * 1.445;
          return { x: (z.from + z.to) / 2, y: z.size - r, z: 0, s: 1, sx: r, sy: r, turn: 0 };
        }),
    );
    const beams: Parameters<World["many"]>[1] = [];
    for (const z of zones) {
      if (z.kind === "tunnel") {
        const n = Math.round((z.to - z.from) / 1.35);
        for (let i = 0; i <= n; i++) {
          const x = z.from + 0.1 + ((z.to - z.from - 0.1) * i) / n;
          beams.push({
            x,
            y: 0,
            z: 0,
            s: 1,
            sy: z.size,
            sx: i === 0 ? 1.1 : 0.75,
            turn: i % 2 ? Math.PI : 0,
            tint: 0.85 + 0.25 * rng(),
          });
        }
        this.canopy(z);
      }
      if (z.kind === "rubble") {
        const stones: Parameters<World["many"]>[1] = [];
        for (let k = 0; k * 0.7 < z.to - z.from - 0.2; k++)
          for (let j = 0; j < 6; j++) {
            const x = z.from + (k + 0.5) * 0.7;
            const top = groundAt(this.course, x);
            const s = 0.42 + 0.3 * rng();
            stones.push({
              x: x + 0.1 * (rng() - 0.5),
              y: top - s * 0.52,
              z: -2.9 + j * 1.16 + 0.5 * (rng() - 0.5),
              s,
              turn: rng() * 6,
              tint: 0.9 + 0.2 * rng(),
            });
          }
        this.many("rock2", stones);
      }
    }
    this.many("root", beams);
    const winds = zones.filter((z) => z.kind === "wind");
    if (winds.length) this.windy(winds, rng);
  }

  /** Leaves over the low roof, thin enough to see the runners through. */
  private canopy(z: Zone) {
    const g = this.keep(new PlaneGeometry(z.to - z.from + 0.3, LANE_HALF * 2 + 0.7, 16, 18));
    g.rotateX(-Math.PI / 2);
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++)
      p.setY(i, 0.3 + 0.16 * bumps(p.getX(i) * 2.2 + z.from, p.getZ(i) * 2));
    g.computeVertexNormals();
    const m = this.keep(
      new MeshStandardMaterial({
        color: this.look.ground,
        transparent: true,
        opacity: 0.34,
        side: DoubleSide,
        depthWrite: false,
      }),
    );
    const mesh = new Mesh(g, m);
    mesh.position.set((z.from + z.to) / 2, z.size, 0);
    this.group.add(mesh);
  }

  private windy(zones: Zone[], rng: () => number) {
    const g = this.keep(new PlaneGeometry(1.5, 0.022));
    const m = this.keep(
      new MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      }),
    );
    const n = zones.length * 30;
    const mesh = new InstancedMesh(g, m, n);
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.streaks = { mesh, zones, seeds: Array.from({ length: n }, () => rng()) };
    const cloth = this.keep(
      new MeshStandardMaterial({ color: 0xe27d60, roughness: 0.8, side: DoubleSide }),
    );
    for (const z of zones)
      for (const [x, side] of [
        [z.from, -1],
        [z.from, 1],
        [z.to, -1],
        [z.to, 1],
      ]) {
        const pz = side * 3.75;
        this.one("post", x, 0, pz);
        const ribbon = this.keep(new PlaneGeometry(1.7, 0.26, 12, 1));
        ribbon.translate(-0.85, 0, 0);
        const flag = new Mesh(ribbon, cloth);
        flag.position.set(x, 2.12, pz);
        this.group.add(flag);
        this.streamers.push({ mesh: flag, x, z: pz });
      }
  }

  tick(dt: number) {
    this.clock.value += dt;
    const t = this.clock.value;
    if (this.streaks) {
      const { mesh, zones, seeds } = this.streaks;
      const d = this.dummy;
      seeds.forEach((s, i) => {
        const z = zones[i % zones.length];
        const long = z.to - z.from;
        const f = (s * 7.3 + t * (0.5 + ((s * 13) % 0.4))) % 1;
        d.position.set(z.to - f * long, 0.25 + ((s * 37) % 1) * 2, -3.2 + ((s * 91) % 1) * 6.4);
        d.rotation.set(-0.5, 0, 0);
        const fade = Math.sin(f * Math.PI);
        d.scale.set(fade * (0.6 + s), 1, 1);
        d.updateMatrix();
        mesh.setMatrixAt(i, d.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (const s of this.streamers) {
      const p = s.mesh.geometry.getAttribute("position");
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        p.setZ(i, Math.sin(x * 4.5 + t * 9 + s.x) * 0.13 * -x);
      }
      p.needsUpdate = true;
      s.mesh.geometry.computeVertexNormals();
    }
  }
}
