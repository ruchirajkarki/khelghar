/** Things that come and go: rain, bolts, wing-tip trails, ropes, the fires, the dust and the hungry wind. */
import { type Cloud, type Game, maw, type Rustler } from "@khelghar/skyherd";
import * as THREE from "three";
import { GROUND, LIGHT } from "./glsl";
import type { Motes, Puffs } from "./puffs";
import type { Scenery } from "./scenery";

const POURS = 5;

/** Rain and snow, falling from up to five clouds in one draw. */
export class Rain {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private from = Array.from({ length: POURS }, () => new THREE.Vector4(0, 0, 0, 0));
  private to = Array.from({ length: POURS }, () => new THREE.Vector4(0, 0, 0, 0));

  constructor(light: object, n: number, screen: boolean) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3),
    );
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const a = new Float32Array(n * POURS * 4);
    for (let i = 0; i < n * POURS; i++)
      a.set([Math.random() * 6.28, Math.sqrt(Math.random()), Math.random(), i % POURS], i * 4);
    g.setAttribute("aDrop", new THREE.InstancedBufferAttribute(a, 4));
    g.instanceCount = n * POURS;
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: { ...light, uFrom: { value: this.from }, uTo: { value: this.to } },
        vertexShader: /* glsl */ `
attribute vec4 aDrop;
uniform vec4 uFrom[${POURS}], uTo[${POURS}]; // where, radius; how hard, ground, snow
uniform float uTime;
varying float vA, vSnow; varying vec2 vQ; varying vec3 vAt;
void main() {
  int i = int(aDrop.w);
  vec4 f = uFrom[i], t = uTo[i];
  float snow = t.z;
  float tall = max(f.y - t.y, 1.);
  float speed = mix(34., 7., snow);
  float p = fract(aDrop.z + uTime * speed / tall * (.8 + .4 * fract(aDrop.x * 9.)));
  vec3 c = vec3(f.x + cos(aDrop.x) * aDrop.y * f.w, f.y - p * tall, f.z + sin(aDrop.x) * aDrop.y * f.w);
  c.x += snow * sin(uTime * 1.5 + aDrop.x * 7.) * 1.6;
  vec3 side = normalize(cross(c - cameraPosition, vec3(0., 1., 0.)));
  float near = length(c - cameraPosition);
  float w = mix(.035, .16, snow) * (1. + near * .012);
  float l = mix(2.6, .32, snow) * (1. + near * .006 * snow);
  vec3 q = c + side * position.x * w + vec3(.05, 1., .02) * position.y * l;
  vA = t.x * smoothstep(0., .06, p) * smoothstep(1., .96, p) * step(.001, t.x) * smoothstep(3., 9., near);
  vSnow = snow; vQ = position.xy; vAt = q;
  gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.);
}`,
        fragmentShader: /* glsl */ `precision highp float;
${LIGHT}
varying float vA, vSnow; varying vec2 vQ; varying vec3 vAt;
void main() {
  float a = vA * mix((1. - abs(vQ.x)) * (1. - vQ.y * .8) * .55, smoothstep(1., .3, length(vec2(vQ.x, vQ.y * 2. - 1.))) * .95, vSnow);
  if (a < .01) discard;
  float s = pow(max(dot(normalize(vAt - cameraPosition), uSun), 0.), 6.);
  vec3 c = skyLight(vec3(0., .4, 0.)) * .95 + uSunColour * (.06 + .3 * s + .10 * vSnow);
  gl_FragColor = vec4(throughAir(c, vAt), a);
  ${screen ? "#include <tonemapping_fragment>\n  #include <colorspace_fragment>" : ""}
}`,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 45;
  }

  update(g: Game, dt: number) {
    let i = 0;
    const wet = g.clouds.filter(
      (c) =>
        c.pour > 0 ||
        c.snag > 0.3 ||
        (g.target?.kind === "rain" &&
          Math.hypot(c.x - g.target.at.x, c.z - g.target.at.z) < g.target.r &&
          c.fear < 0.75) ||
        g.over === "won",
    );
    wet.sort((a, b) => b.pour - a.pour);
    for (const c of wet.slice(0, POURS)) {
      this.from[i].set(c.x, c.y - c.r * 0.25, c.z, c.r * 0.85);
      const hard = c.pour > 0 ? 1 : 0.38;
      this.to[i].x += (hard - this.to[i].x) * Math.min(1, dt * 5);
      this.to[i].y = g.floor(c.x, c.z);
      this.to[i].z = c.cold > 0.5 ? 1 : 0;
      i++;
    }
    for (; i < POURS; i++) this.to[i].x *= Math.exp(-dt * 5);
    this.mesh.visible = this.to.some((t) => t.x > 0.01);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/** A flat strip that turns to face the eye: bolts and trails. */
class Strip {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private pos: THREE.BufferAttribute;
  private a: THREE.BufferAttribute;

  constructor(
    readonly n: number,
    colour: THREE.IUniform,
    add: boolean,
    screen: boolean,
  ) {
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 6), 3).setUsage(
      THREE.DynamicDrawUsage,
    );
    this.a = new THREE.BufferAttribute(new Float32Array(n * 4), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", this.pos);
    g.setAttribute("aA", this.a);
    const idx: number[] = [];
    for (let i = 0; i < n - 1; i++)
      idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: { uColour: colour },
        vertexShader:
          "attribute vec2 aA; varying vec2 vA; void main() { vA = aA; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }",
        fragmentShader: `uniform vec3 uColour; varying vec2 vA;
void main() { float e = 1. - abs(vA.y); gl_FragColor = vec4(uColour * ${add ? "(.35 + 1.6 * smoothstep(.35, .75, e))" : "1."}, vA.x * smoothstep(0., ${add ? ".3" : "1."}, e));
${screen ? "#include <tonemapping_fragment>\n#include <colorspace_fragment>" : ""}
}`,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 55;
    this.mesh.visible = false;
  }

  set(
    i: number,
    p: THREE.Vector3,
    along: THREE.Vector3,
    eye: THREE.Vector3,
    half: number,
    a: number,
  ) {
    side.crossVectors(along, to.subVectors(p, eye)).normalize().multiplyScalar(half);
    this.pos.setXYZ(i * 2, p.x - side.x, p.y - side.y, p.z - side.z);
    this.pos.setXYZ(i * 2 + 1, p.x + side.x, p.y + side.y, p.z + side.z);
    this.a.setXY(i * 2, a, -1);
    this.a.setXY(i * 2 + 1, a, 1);
  }

  done() {
    this.pos.needsUpdate = this.a.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

const side = new THREE.Vector3();
const to = new THREE.Vector3();
const p0 = new THREE.Vector3();
const p1 = new THREE.Vector3();

export class Bolt {
  readonly strip: Strip;
  private pts: THREE.Vector3[] = [];
  private age = 9;

  constructor(screen: boolean) {
    this.strip = new Strip(26, { value: new THREE.Color(5, 6, 9) }, true, screen);
  }

  strike(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) {
    this.age = 0;
    this.pts = [];
    const n = this.strip.n;
    const long = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    let jx = 0;
    let jz = 0;
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      const k = Math.sin(f * Math.PI) * long * 0.05;
      jx += (Math.random() - 0.5) * k;
      jz += (Math.random() - 0.5) * k;
      const w = f > 0.7 ? (1 - f) / 0.3 : 1;
      this.pts.push(
        new THREE.Vector3(
          a.x + (b.x - a.x) * f + jx * w,
          a.y + (b.y - a.y) * f,
          a.z + (b.z - a.z) * f + jz * w,
        ),
      );
    }
  }

  update(eye: THREE.Vector3, dt: number) {
    this.age += dt;
    const on = this.age < 0.42;
    this.strip.mesh.visible = on;
    if (!on) return;
    const blink =
      this.age < 0.1 ? 1 : this.age < 0.16 ? 0.25 : Math.max(0, 1 - (this.age - 0.16) / 0.26);
    for (const [i, p] of this.pts.entries()) {
      p1.subVectors(this.pts[Math.min(this.pts.length - 1, i + 1)], this.pts[Math.max(0, i - 1)]);
      this.strip.set(i, p, p1, eye, 0.5 + p.distanceTo(eye) * 0.004, blink);
    }
    this.strip.done();
  }
}

/** Thin white lines that peel off the wing tips when she is quick. */
export class Trails {
  readonly strips: Strip[];
  private past: THREE.Vector3[][] = [[], []];
  private strong = 0;

  constructor(light: { uSunColour: THREE.IUniform }, screen: boolean) {
    void light;
    this.strips = [0, 1].map(
      () => new Strip(22, { value: new THREE.Color(0.95, 0.96, 1) }, false, screen),
    );
    for (const p of this.past) for (let i = 0; i < 22; i++) p.push(new THREE.Vector3());
  }

  update(tips: THREE.Vector3[], fast: number, eye: THREE.Vector3, dt: number) {
    this.strong += (fast - this.strong) * Math.min(1, dt * 4);
    const on = this.strong > 0.03;
    for (const [k, s] of this.strips.entries()) {
      const p = this.past[k];
      const last = p.pop() as THREE.Vector3;
      last.copy(tips[k]);
      p.unshift(last);
      s.mesh.visible = on;
      if (!on) continue;
      for (let i = 0; i < s.n; i++) {
        p1.subVectors(p[Math.min(s.n - 1, i + 1)], p[Math.max(0, i - 1)]);
        if (p1.lengthSq() < 1e-6) p1.set(0, 0, 1);
        s.set(
          i,
          p[i],
          p1,
          eye,
          0.03 + i * 0.012,
          this.strong * 0.5 * (1 - i / s.n) * Math.min(1, i / 2),
        );
      }
      s.done();
    }
  }

  reset(tips: THREE.Vector3[]) {
    for (const [k, p] of this.past.entries()) for (const q of p) q.copy(tips[k]);
    this.strong = 0;
  }
}

/** The rustlers' airships: hull, two turning blades, a rope and a net each. */
export class Ships {
  readonly group = new THREE.Group();
  private all: {
    id: number;
    root: THREE.Group;
    props: THREE.Mesh[];
    rope: THREE.Mesh;
    net: THREE.Mesh;
    tilt: number;
    cast: number;
  }[] = [];

  constructor(scenery: Scenery, ships: readonly Rustler[]) {
    const rope = new THREE.CylinderGeometry(0.12, 0.12, 1, 5, 6);
    rope.translate(0, -0.5, 0);
    const n = rope.attributes.position.count;
    const c = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) c.set([0.62, 0.5, 0.36, 11.5 / 16], i * 4);
    rope.setAttribute("color", new THREE.BufferAttribute(c, 4));
    this.ropeShape = rope;
    for (const s of ships) {
      const root = new THREE.Group();
      const hull = new THREE.Mesh(scenery.part("ship"), scenery.material);
      hull.castShadow = true;
      root.add(hull);
      const props = [-1, 1].map((k) => {
        const p = new THREE.Mesh(scenery.part("prop"), scenery.material);
        p.position.set(k * 3, -4.3, 0.8);
        root.add(p);
        return p;
      });
      const line = new THREE.Mesh(rope, scenery.material);
      const net = new THREE.Mesh(scenery.part("net"), scenery.material);
      for (const m of [line, net]) {
        m.visible = false;
        m.frustumCulled = false;
        this.group.add(m);
      }
      this.group.add(root);
      this.all.push({ id: s.id, root, props, rope: line, net, tilt: 0, cast: 0 });
    }
  }
  private ropeShape: THREE.BufferGeometry;

  update(g: Game, k: number, dt: number, time: number, motes: Motes) {
    for (const s of this.all) {
      const r = g.ships.find((q) => q.id === s.id);
      s.root.visible = !!r && r.mood !== "gone";
      if (!r || !s.root.visible) {
        s.rope.visible = s.net.visible = false;
        continue;
      }
      const x = r.px + (r.x - r.px) * k;
      const y = r.py + (r.y - r.py) * k + Math.sin(time * 0.8 + r.id) * 0.8;
      const z = r.pz + (r.z - r.pz) * k;
      s.tilt += (r.whirl * 0.5 - s.tilt) * Math.min(1, dt * 4);
      s.root.position.set(x, y, z);
      s.root.rotation.set(
        Math.sin(time * 0.6) * 0.03 + (r.mood === "tow" ? 0.1 : 0),
        -r.yaw,
        Math.sin(time * 5) * s.tilt + Math.sin(time * 0.5) * 0.04,
        "YXZ",
      );
      for (const p of s.props) p.rotation.z = time * (r.mood === "aim" ? 9 : 17);
      if (r.mood === "flee" && Math.random() < dt * 14)
        motes.add({
          x: x + 2,
          y: y - 3,
          z: z,
          vy: 2,
          c: [0.16, 0.15, 0.15],
          a: 0.6,
          size: 1.6,
          grow: 3.4,
          life: 2.6,
        });
      const c = g.clouds.find((q) => q.id === r.prey);
      const aiming = r.mood === "aim" && c;
      const towing = r.mood === "tow" && c;
      s.cast += ((towing ? 1 : aiming ? 0.35 : 0) - s.cast) * Math.min(1, dt * (towing ? 6 : 2));
      const show = s.cast > 0.04 && !!c;
      s.rope.visible = s.net.visible = show;
      if (!show || !c) continue;
      p0.set(x - Math.sin(-r.yaw) * -4, y - 4.2, z);
      const cx = c.px + (c.x - c.px) * k;
      const cy = c.py + (c.y - c.py) * k;
      const cz = c.pz + (c.z - c.pz) * k;
      p1.set(cx, cy + c.r * 0.75, cz).lerp(p0, 1 - s.cast);
      if (aiming) p1.y += Math.sin(time * 7) * 2.2;
      s.rope.position.copy(p0);
      to.subVectors(p1, p0);
      const l = to.length();
      s.rope.scale.set(1, l, 1);
      s.rope.quaternion.setFromUnitVectors(down, to.divideScalar(l || 1));
      const size = (towing ? c.r * 1.12 : 3) * Math.max(0.3, s.cast);
      s.net.position.copy(p1);
      if (towing) s.net.position.y -= c.r * 0.72 * s.cast;
      s.net.scale.set(size, size * (towing ? 0.86 : 1), size);
      s.net.rotation.y = time * (aiming ? 5 : 0.2);
    }
  }

  dispose() {
    this.ropeShape.dispose();
  }
}

const down = new THREE.Vector3(0, -1, 0);

const SMOKE = [0.13, 0.12, 0.115] as const;
const FLAME = [
  [6.5, 2.1, 0.35],
  [7.5, 3.6, 0.8],
] as const;
const DUSTY = [0.62, 0.46, 0.28] as const;
const PALE = [0.86, 0.84, 0.82] as const;

/** Everything that is drawn anew each frame from the state of the game. */
export function standing(g: Game, puffs: Puffs, time: number, eye: THREE.Vector3, heavy: boolean) {
  for (const [i, f] of g.fires.entries()) {
    const d = Math.hypot(f.x - eye.x, f.z - eye.z);
    if (d > 1500) continue;
    const warm = f.heat > 0 ? f.heat : f.burnt > 0.004 ? 0.12 : 0;
    if (!warm) continue;
    const n = f.heat > 0 ? (heavy ? 5 : 3) : 0;
    for (let k = 0; k < n; k++) {
      const a = i * 1.7 + k * 2.1;
      const s = (5.5 + 5 * ((k * 0.37 + i * 0.21) % 1)) * (0.45 + 0.55 * f.heat);
      const w = Math.sin(time * (2.2 + k * 0.3) + a) * 0.12;
      puffs.add(
        f.x + Math.cos(a) * 11 * (k / n + 0.2),
        f.y + s * 0.82,
        f.z + Math.sin(a) * 11 * (k / n + 0.2),
        s,
        12 + ((Math.floor(time * 9) + k + i) % 4),
        w,
        FLAME[k % 2],
        0.5 + 0.3 * f.heat,
        0,
      );
    }
    for (let k = 0; k < (heavy ? 6 : 4); k++) {
      const t = (time * 0.11 + k / 6 + i * 0.13) % 1;
      const s = 6 + t * 26;
      puffs.add(
        f.x + Math.sin(i + k * 2 + t * 3) * 5 + t * 34,
        f.y + 9 + t * 95,
        f.z + Math.cos(i * 2 + k) * 5 + t * 12,
        s,
        (i + k) % 8,
        i + k + t * 1.2,
        SMOKE,
        warm * Math.min(1, t * 5) * (1 - t) * 0.72,
        1,
        0.2,
      );
    }
  }
  for (const w of g.air.warm) {
    if (!w.up) continue;
    // Warm air shows as thin veils spiralling up.
    const base = g.floor(w.x, w.z);
    for (let k = 0; k < 22; k++) {
      const t = (time * 0.075 + k / 22) % 1;
      const a = k * 2.4 + t * 9;
      const r = w.r * (0.35 + 0.5 * ((k * 0.61) % 1));
      puffs.add(
        w.x + Math.cos(a) * r,
        base + t * (w.top - base) * 0.95,
        w.z + Math.sin(a) * r,
        13 + t * 10,
        8 + (k % 4),
        a * 0.3,
        PALE,
        0.26 * Math.min(1, t * 6) * Math.min(1, (1 - t) * 4),
      );
    }
  }
  const h = g.hunger;
  if (h && h.mood !== "gone") {
    const asleep = h.mood === "sleep";
    const y0 = g.valley.ground(h.x, h.z);
    const m = maw(h) * (asleep ? 0.45 : 1);
    const tall = (asleep ? 26 : 150) * (0.5 + 0.5 * h.power);
    const n = heavy ? 130 : 84;
    const spin = h.mood === "reel" ? 1.4 : 3.1;
    for (let k = 0; k < n; k++) {
      const f = ((k * 0.6180339) % 1) ** 0.85;
      const yy = (f + time * 0.05) % 1;
      // Narrow waist, wide mouth at the top, a skirt of dust at the foot.
      const wide = m * (0.34 + 1.0 * yy ** 1.6 + 0.65 * Math.exp(-yy * 16));
      const a = k * 2.399 + time * spin * (1.25 - 0.55 * yy);
      const lean = Math.sin(time * 0.7 + yy * 3) * 12 * yy;
      const s = m * (0.24 + 0.34 * yy);
      const dark = 0.62 + 0.38 * Math.sin(k * 7.1);
      puffs.add(
        h.x + Math.cos(a) * wide * 0.8 + lean,
        y0 + 3 + yy * tall,
        h.z + Math.sin(a) * wide * 0.8,
        s,
        k % 8,
        a * 1.0,
        [DUSTY[0] * dark, DUSTY[1] * dark, DUSTY[2] * dark],
        (asleep ? 0.3 : 0.62) * Math.min(1, (1 - yy) * 5),
        1,
        0.35 * (1 - yy),
      );
    }
  }
  const d = g.dust;
  if (d && d.z < d.until + 5) {
    for (let k = 0; k < (heavy ? 84 : 56); k++) {
      const u = (k * 0.6180339) % 1;
      const v = (k * 0.7548776) % 1;
      const x = 1015 + (u - 0.5) * 420;
      const roll = time * 0.5 + k;
      const y0 = g.floor(x, d.z);
      const high = 190 * v ** 1.3;
      puffs.add(
        x + Math.sin(roll) * 9,
        Math.max(y0, 300) + high + Math.cos(roll) * 6,
        d.z - 34 * v - 60 * ((k * 0.33) % 1) + Math.sin(roll * 0.7) * 9,
        34 + 22 * ((k * 0.47) % 1),
        k % 8,
        roll * 0.25,
        DUSTY,
        0.85,
        1,
        0.25 * (1 - v),
      );
    }
  }
}

/** The low level's clouds: the same bodies, built of lit puffs. */
export function puffFlock(
  blobs: readonly THREE.Vector4[],
  c: Cloud,
  x: number,
  y: number,
  z: number,
  sun: THREE.Vector3,
  puffs: Puffs,
) {
  const grey = c.kind === "thunder" ? 0.42 : c.kind === "grey" ? 0.66 : 0.95;
  const dust = c.dust * 0.6;
  const col = [grey, grey * (1 - dust * 0.25), grey * (1.02 - dust * 0.6)];
  const thin = Math.min(1, 0.4 + c.water * 0.7);
  for (let i = 0; i < blobs.length; i++) {
    const b = blobs[i];
    const n = b.w > c.r * 0.4 ? 4 : b.w > c.r * 0.2 ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const a = i * 2.4 + k * 2.1 + c.id;
      const o = n > 1 ? b.w * 0.42 : 0;
      const dx = Math.cos(a) * o;
      const dy = Math.sin(a * 1.7) * o * 0.8;
      const dz = Math.sin(a) * o;
      const px = b.x + dx;
      const py = b.y + dy;
      const pz = b.z + dz;
      // How much of the body lies between here and the sun.
      const toward = (px * sun.x + py * sun.y + pz * sun.z) / c.r;
      const shade = Math.min(
        0.92,
        Math.max(0, 0.46 - toward * 0.55 + (c.kind === "thunder" ? 0.15 : 0)),
      );
      puffs.add(
        x + px,
        y + py,
        z + pz,
        b.w * (n > 1 ? 0.98 : 1.35),
        (i + k + c.id) % 8,
        a + Math.sin(c.age * 0.3 + a) * 0.15,
        col,
        0.82 * thin,
        1,
        shade,
      );
    }
  }
}

/** A ring on the ground where rain is wanted, filling as it falls; swallows turn above it. */
export class Wanted {
  readonly group = new THREE.Group();
  private ring: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private birds: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private at = { value: new THREE.Vector4() };
  private how = { value: new THREE.Vector4() };
  private shown = 0;

  constructor(light: object, ground: object, screen: boolean) {
    const N = 96;
    const p: number[] = [];
    const ix: number[] = [];
    for (let i = 0; i <= N; i++) for (const s of [0, 1]) p.push(i / N, 0, s);
    for (let i = 0; i < N; i++)
      ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setIndex(ix);
    const out = screen ? "#include <tonemapping_fragment>\n#include <colorspace_fragment>" : "";
    this.ring = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: { ...light, ...ground, uAt: this.at, uHow: this.how },
        vertexShader: /* glsl */ `uniform highp sampler2D uHeights; uniform vec4 uAt; varying vec2 vQ; varying vec3 vP;
float tall(vec2 p) { vec2 q = p / 4.; vec2 f = fract(q); ivec2 c = clamp(ivec2(floor(q)), ivec2(0), ivec2(511, 1023));
  return mix(mix(texelFetch(uHeights, c, 0).r, texelFetch(uHeights, c + ivec2(1, 0), 0).r, f.x), mix(texelFetch(uHeights, c + ivec2(0, 1), 0).r, texelFetch(uHeights, c + ivec2(1, 1), 0).r, f.x), f.y); }
void main() {
  float a = position.x * 6.28319;
  vec2 p = uAt.xz + vec2(sin(a), -cos(a)) * (uAt.w - position.z * 7.);
  vQ = position.xz; vP = vec3(p.x, max(tall(p), uAt.y) + 1.1 , p.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
  gl_Position.z -= .0006 * gl_Position.w;
}`,
        fragmentShader: /* glsl */ `precision highp float; ${LIGHT} uniform vec4 uHow; varying vec2 vQ; varying vec3 vP;
void main() {
  // Chalk strokes, and water filling round them.
  float dash = smoothstep(.12, .2, abs(fract(vQ.x * 40. + uTime * .06) - .5));
  float full = step(vQ.x, uHow.x);
  float e = smoothstep(0., .18, vQ.y) * smoothstep(1., .82, vQ.y);
  float band = smoothstep(.28, .36, vQ.y) * smoothstep(.72, .64, vQ.y);
  vec3 c = mix(vec3(1., .97, .88), vec3(.20, .62, .95), full);
  float a = max(full * e * .92, dash * band * .85) * uHow.y;
  gl_FragColor = vec4(c * (uAir.w * .9 + .25) * (1. + .15 * sin(uTime * 3.)), a);
  ${out}
}`,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.ring.frustumCulled = false;
    this.ring.renderOrder = 42;
    const b = new THREE.InstancedBufferGeometry();
    // A swallow: long bent wings and a forked tail.
    const w = [
      0, 0, -0.5, 0.9, 0, -0.35, 0, 0, 0.12, 0.9, 0, -0.35, 1.9, 0, 0.35, 0.55, 0, 0.05, 0, 0, -0.5,
      0, 0, 0.12, -0.9, 0, -0.35, -0.9, 0, -0.35, -0.55, 0, 0.05, -1.9, 0, 0.35, -0.12, 0, 0, 0.12,
      0, 0, 0.3, 0, 1.0, -0.12, 0, 0, -0.3, 0, 1.0, 0.12, 0, 0,
    ];
    b.setAttribute("position", new THREE.Float32BufferAttribute(w, 3));
    const seeds = new Float32Array(26 * 3);
    for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    b.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 3));
    b.instanceCount = 26;
    this.birds = new THREE.Mesh(
      b,
      new THREE.ShaderMaterial({
        uniforms: { ...light, uAt: this.at, uHow: this.how },
        vertexShader: /* glsl */ `attribute vec3 aSeed; uniform vec4 uAt, uHow; uniform float uTime; varying vec3 vP; varying float vA;
void main() {
  float sp = (.35 + .35 * aSeed.x) * (aSeed.y > .5 ? 1. : -1.);
  float a = uTime * sp + aSeed.z * 6.28;
  float r = uAt.w * (.25 + .5 * aSeed.y) * (1. + .15 * sin(uTime * .7 + aSeed.x * 9.));
  float h = uHow.z + 22. + 95. * aSeed.x + 7. * sin(uTime * .9 + aSeed.z * 9.);
  vec3 c = vec3(uAt.x + cos(a) * r, h, uAt.z + sin(a) * r);
  vec2 f = vec2(-sin(a), cos(a)) * sign(sp);
  float beat = sin(uTime * (11. + 5. * aSeed.y) + aSeed.z * 40.) * step(.1, sin(uTime * .8 + aSeed.x * 20.) + .5);
  vec3 q = position * 1.55; q.y += abs(q.x) * beat * .55;
  float bank = .7 * sign(sp); q = vec3(q.x * cos(bank) - q.y * sin(bank), q.x * sin(bank) + q.y * cos(bank), q.z);
  vP = c + vec3(-f.y, 0., f.x) * q.x + vec3(0., q.y, 0.) - vec3(f.x, 0., f.y) * q.z;
  vA = uHow.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
}`,
        fragmentShader: `precision highp float; ${LIGHT} varying vec3 vP; varying float vA;
void main() { if (vA < .5) discard; gl_FragColor = vec4(throughAir(vec3(.018, .022, .034) + uSunColour * .006, vP), 1.);
${out} }`,
        side: THREE.DoubleSide,
      }),
    );
    this.birds.frustumCulled = false;
    this.group.add(this.ring, this.birds);
  }

  update(g: Game, dt: number) {
    const t = g.target;
    const on = t && "at" in t;
    this.shown += ((on ? 1 : 0) - this.shown) * Math.min(1, dt * 3);
    if (on) {
      const y = g.floor(t.at.x, t.at.z);
      const wet = y > g.valley.ground(t.at.x, t.at.z) + 0.1;
      this.at.value.set(t.at.x, wet ? y : -500, t.at.z, t.r);
      this.how.value.x = Math.min(1, g.got / Math.max(0.01, g.need));
      this.how.value.z = y;
    }
    this.how.value.y = this.shown;
    this.group.visible = this.shown > 0.02;
  }

  dispose() {
    for (const m of [this.ring, this.birds]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}

export { GROUND };
