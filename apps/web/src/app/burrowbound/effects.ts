/** Dust, sparks, steam, drops and flying stone, all from two pools that never grow. */
import { type Game, type GameEvent, len, MAT, type V3 } from "@khelghar/burrowbound";
import * as THREE from "three";

const DUST: Record<number, number> = {
  0: 0x5a3d25,
  1: 0xa97345,
  2: 0xb79a62,
  3: 0xbfdfea,
  4: 0x54595c,
  5: 0xd8d0bf,
  6: 0x6b382a,
  7: 0x3a3634,
  8: 0x7a6248,
  9: 0x9cc07a,
  10: 0x8f7a5a,
  11: 0xcbbb98,
  12: 0x6b5a30,
  13: 0xe8f2f8,
  14: 0x6a5a48,
};
interface Puff {
  n: number;
  at: V3;
  colour: number;
  speed: number;
  size: number;
  life: number;
  dir?: V3;
  spread?: number;
  /** Fall (positive) or rise (negative), m/s². */
  weight?: number;
  /** Lit by itself. */
  hot?: number;
  grow?: number;
  drag?: number;
}

export class Effects {
  readonly points: THREE.Points;
  readonly chips: THREE.InstancedMesh | null = null;
  private readonly n: number;
  private readonly p: Float32Array;
  private readonly v: Float32Array;
  private readonly c: Float32Array;
  /** size, age 0..1, heat, turn */
  private readonly s: Float32Array;
  private readonly life: Float32Array;
  private readonly extra: Float32Array;
  private next = 0;
  private bits: {
    p: THREE.Vector3;
    v: THREE.Vector3;
    q: THREE.Quaternion;
    w: THREE.Vector3;
    size: number;
    t: number;
  }[] = [];
  private bit = 0;
  private readonly height = { value: 800 };
  private sprayClock = 0;

  constructor(
    motes: number,
    chips: number,
    stone: { geometry: THREE.BufferGeometry; material: THREE.Material } | null,
  ) {
    this.n = motes;
    this.p = new Float32Array(motes * 3);
    this.v = new Float32Array(motes * 3);
    this.c = new Float32Array(motes * 3);
    this.s = new Float32Array(motes * 4);
    this.life = new Float32Array(motes * 2);
    this.extra = new Float32Array(motes * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      "position",
      new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage),
    );
    g.setAttribute("tint", new THREE.BufferAttribute(this.c, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("kind", new THREE.BufferAttribute(this.s, 4).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uHeight: this.height, uLight: { value: new THREE.Color(1, 1, 1) } },
        vertexShader: `
attribute vec3 tint; attribute vec4 kind; varying vec3 vTint; varying vec4 vKind; uniform float uHeight;
void main() { vTint = tint; vKind = kind; vec4 m = modelViewMatrix * vec4(position, 1.0);
gl_Position = projectionMatrix * m; gl_PointSize = kind.y >= 1.0 ? 0.0 : min(260.0, kind.x * uHeight / max(0.5, -m.z));
if (-m.z < 1.1) gl_PointSize = 0.0; }`,
        fragmentShader: `
varying vec3 vTint; varying vec4 vKind; uniform vec3 uLight;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 q = gl_PointCoord - 0.5; float a = vKind.w; q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q;
  float r = length(q) * 2.0; if (r > 1.0) discard;
  if (vKind.z > 0.5) { float k = pow(1.0 - r, 1.6) * (1.0 - vKind.y); gl_FragColor = vec4(vTint * (1.0 + 2.5 * k) * vKind.z, k);
  } else {
    // A ragged little cloud, lit from one side.
    float t = n2(q * 5.0 + a * 7.0) * 0.6 + n2(q * 11.0 + a * 3.0) * 0.4;
    float k = smoothstep(1.0, 0.25, r + (t - 0.5) * 0.9) * (1.0 - vKind.y) * min(1.0, vKind.y * 9.0 + 0.25);
    gl_FragColor = vec4(vTint * uLight * (0.62 + 0.6 * t + 0.25 * -q.y), k * 0.5);
  }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.life.fill(1);
    for (let i = 0; i < motes; i++) this.s[i * 4 + 1] = 1;
    if (stone) {
      this.chips = new THREE.InstancedMesh(stone.geometry, stone.material, chips);
      this.chips.frustumCulled = false;
      for (let i = 0; i < chips; i++) {
        this.bits.push({
          p: new THREE.Vector3(),
          v: new THREE.Vector3(),
          q: new THREE.Quaternion(),
          w: new THREE.Vector3(),
          size: 0,
          t: 9,
        });
        this.chips.setMatrixAt(i, ZERO);
      }
    }
  }
  setHeight(px: number, fov: number) {
    this.height.value = px / (2 * Math.tan((fov * Math.PI) / 360));
  }
  setLight(r: number, g: number, b: number) {
    ((this.points.material as THREE.ShaderMaterial).uniforms.uLight.value as THREE.Color).setRGB(
      r,
      g,
      b,
    );
  }

  puff(o: Puff) {
    col.set(o.colour);
    for (let i = 0; i < o.n; i++) {
      const k = this.next;
      this.next = (this.next + 1) % this.n;
      const sp = o.spread ?? 1;
      let x = Math.random() * 2 - 1;
      let y = Math.random() * 2 - 1;
      let z = Math.random() * 2 - 1;
      const l = Math.hypot(x, y, z) || 1;
      const f = o.speed * (0.35 + Math.random() * 0.9);
      x = (x / l) * sp + (o.dir?.[0] ?? 0);
      y = (y / l) * sp + (o.dir?.[1] ?? 0);
      z = (z / l) * sp + (o.dir?.[2] ?? 0);
      this.p[k * 3] = o.at[0] + x * 0.35 * (o.size + 0.2);
      this.p[k * 3 + 1] = o.at[1] + y * 0.35 * (o.size + 0.2);
      this.p[k * 3 + 2] = o.at[2] + z * 0.35 * (o.size + 0.2);
      this.v[k * 3] = x * f;
      this.v[k * 3 + 1] = y * f;
      this.v[k * 3 + 2] = z * f;
      const sh = 0.8 + Math.random() * 0.4;
      this.c[k * 3] = col.r * sh;
      this.c[k * 3 + 1] = col.g * sh;
      this.c[k * 3 + 2] = col.b * sh;
      this.s[k * 4] = o.size * (0.6 + Math.random() * 0.8);
      this.s[k * 4 + 1] = 0;
      this.s[k * 4 + 2] = o.hot ?? 0;
      this.s[k * 4 + 3] = Math.random() * 6.28;
      this.life[k * 2] = o.life * (0.7 + Math.random() * 0.6);
      this.extra[k * 3] = o.weight ?? 0;
      this.extra[k * 3 + 1] = o.grow ?? 0;
      this.extra[k * 3 + 2] = o.drag ?? 1.6;
    }
  }
  stones(at: V3, n: number, speed: number, size: number, dir?: V3) {
    for (let i = 0; i < n && this.bits.length; i++) {
      const b = this.bits[this.bit];
      this.bit = (this.bit + 1) % this.bits.length;
      b.p.set(
        at[0] + (Math.random() - 0.5) * 1.6,
        at[1] + (Math.random() - 0.5) * 1.6,
        at[2] + (Math.random() - 0.5) * 1.6,
      );
      b.v
        .set(
          Math.random() - 0.5 + (dir?.[0] ?? 0),
          Math.random() - 0.5 + (dir?.[1] ?? 0),
          Math.random() - 0.5 + (dir?.[2] ?? 0),
        )
        .multiplyScalar(speed * (0.6 + Math.random()));
      b.w.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(16);
      b.size = size * (0.4 + Math.random() * 0.9);
      b.t = 0;
    }
  }

  /** What the drill throws out, and what the place gives off, every frame. */
  spray(g: Game, nose: V3, back: V3, dt: number) {
    this.sprayClock += dt;
    const { rig } = g;
    if (rig.cutting !== null && this.sprayClock > 0.035) {
      this.sprayClock = 0;
      const m = rig.cutting;
      const hard = g.input.hard ? 1.6 : 1;
      this.puff({
        n: 2,
        at: nose,
        colour: DUST[m] ?? 0x776655,
        speed: 5 * hard,
        size: 0.85,
        life: 0.75,
        dir: back,
        spread: 1,
        grow: 1.6,
      });
      if (Math.random() < 0.4 * hard) this.stones(nose, 1, 7, 0.13, back);
      if (m === MAT.crystal || m === MAT.iron || m === MAT.plate || g.input.hard)
        this.puff({
          n: m === MAT.plate || m === MAT.iron ? 5 : 2,
          at: nose,
          colour: 0xffb050,
          speed: 11,
          size: 0.09,
          life: 0.4,
          dir: back,
          spread: 1.2,
          hot: 1.6,
          weight: 9,
          drag: 0.4,
        });
    }
    if (rig.heat > 72 || rig.vent > 0) {
      const u: V3 = [
        rig.p[0] / (len(rig.p) || 1),
        rig.p[1] / (len(rig.p) || 1),
        rig.p[2] / (len(rig.p) || 1),
      ];
      if (Math.random() < (rig.vent > 0 ? 0.9 : 0.25))
        this.puff({
          n: rig.vent > 0 ? 3 : 1,
          at: [
            rig.p[0] + u[0] * 1.6 + back[0] * 1.6,
            rig.p[1] + u[1] * 1.6 + back[1] * 1.6,
            rig.p[2] + u[2] * 1.6 + back[2] * 1.6,
          ],
          colour: 0xd8d4cc,
          speed: 3.2,
          size: 0.8,
          life: 1,
          dir: u,
          spread: 0.45,
          weight: -2,
          grow: 2,
        });
    }
    for (const k of g.gas) {
      if (
        k.state === "burnt" ||
        Math.hypot(k.at[0] - rig.p[0], k.at[1] - rig.p[1], k.at[2] - rig.p[2]) > 38
      )
        continue;
      if (Math.random() < 0.3)
        this.puff({
          n: 1,
          at: [
            k.at[0] + (Math.random() - 0.5) * k.r * 1.5,
            k.at[1] + (Math.random() - 0.5) * k.r * 1.5,
            k.at[2] + (Math.random() - 0.5) * k.r * 1.5,
          ],
          colour: k.state === "lit" ? 0xffb050 : 0xb9b65a,
          speed: 0.4,
          size: 2.6,
          life: 2.6,
          grow: 0.7,
          drag: 0.4,
          hot: k.state === "lit" ? 0.7 : 0,
        });
    }
    for (const k of g.globs)
      this.puff({ n: 1, at: k.p, colour: 0xd6f1ff, speed: 0.8, size: 0.5, life: 0.5, grow: 1 });
    if (g.surge.on && Math.random() < 0.7)
      this.puff({
        n: 2,
        at: g.surge.p,
        colour: 0xff7a20,
        speed: 5,
        size: 0.2,
        life: 1,
        hot: 1.7,
        weight: 3,
      });
  }

  on(ev: GameEvent, g: Game) {
    const up = (p: V3): V3 => {
      const l = len(p) || 1;
      return [p[0] / l, p[1] / l, p[2] / l];
    };
    switch (ev.kind) {
      case "bump":
        this.puff({
          n: Math.round(4 + ev.power * 10),
          at: ev.at,
          colour: DUST[ev.mat] ?? 0x776655,
          speed: 3 + ev.power * 5,
          size: 0.8,
          life: 0.8,
          grow: 1.7,
        });
        if (ev.power > 0.4) this.stones(ev.at, 4, 5, 0.16);
        break;
      case "through":
        this.puff({
          n: 14,
          at: ev.at,
          colour: DUST[ev.mat] ?? 0x776655,
          speed: 6,
          size: 1.2,
          life: 1.2,
          grow: 1.6,
        });
        this.stones(ev.at, 8, 8, 0.24);
        break;
      case "splash":
        this.puff({
          n: 26,
          at: ev.at,
          colour: 0xc9e4e6,
          speed: 6 + ev.power * 5,
          size: 0.32,
          life: 0.8,
          dir: up(ev.at),
          weight: 14,
          drag: 0.3,
        });
        break;
      case "burn":
      case "hurt":
        if (ev.kind === "burn" || ev.why === "lava" || ev.why === "surge")
          this.puff({
            n: 10,
            at: g.rig.p,
            colour: 0xff6a18,
            speed: 6,
            size: 0.2,
            life: 0.7,
            hot: 1.6,
            weight: 5,
          });
        break;
      case "break": {
        const stone = ev.mat === MAT.crystal ? 0xe8e0d0 : ev.mat === MAT.iron ? 0x6a6058 : 0x9a8264;
        this.puff({ n: 28, at: ev.at, colour: stone, speed: 7, size: 1.7, life: 1.5, grow: 1.6 });
        this.stones(ev.at, 16, 9, 0.5);
        break;
      }
      case "fall":
        for (let i = 0; i < 8; i++)
          this.puff({
            n: 5,
            at: [
              ev.at[0] + (Math.random() - 0.5) * ev.size,
              ev.at[1] + (Math.random() - 0.5) * ev.size,
              ev.at[2] + (Math.random() - 0.5) * ev.size,
            ],
            colour: 0x9a8264,
            speed: 4,
            size: 2.6,
            life: 2.4,
            grow: 1,
          });
        break;
      case "thud":
        this.puff({
          n: 8,
          at: ev.at,
          colour: 0x8f7a5a,
          speed: 5 * ev.power + 2,
          size: 1.3,
          life: 1.1,
          grow: 1.6,
        });
        this.stones(ev.at, 5, 6, 0.3);
        break;
      case "churn":
        this.puff({
          n: 5,
          at: ev.at,
          colour: DUST[ev.mat] ?? 0x776655,
          speed: 6,
          size: 1.3,
          life: 0.9,
          grow: 1.3,
        });
        this.stones(ev.at, 2, 8, 0.3);
        break;
      case "boom":
        this.puff({
          n: 34,
          at: ev.at,
          colour: 0xff9a35,
          speed: 20,
          size: 1.9,
          life: 0.6,
          hot: 2.2,
          grow: 2,
        });
        this.puff({
          n: 34,
          at: ev.at,
          colour: 0x4a4038,
          speed: 10,
          size: 2.8,
          life: 2.2,
          grow: 1.1,
        });
        this.stones(ev.at, 22, 16, 0.4);
        break;
      case "steam":
        this.puff({
          n: 2,
          at: ev.at,
          colour: 0xe6e4df,
          speed: 3.5,
          size: 1.8,
          life: 1.7,
          dir: up(ev.at),
          spread: 0.6,
          weight: -2.5,
          grow: 1.4,
        });
        break;
      case "cast":
        this.puff({ n: 6, at: ev.at, colour: 0xa8e070, speed: 2, size: 0.9, life: 1.2, hot: 0.55 });
        break;
      case "freeze":
        this.puff({
          n: 16,
          at: ev.at,
          colour: 0xe2f5ff,
          speed: 6,
          size: 0.9,
          life: 0.9,
          grow: 1.4,
        });
        this.stones(ev.at, 3, 5, 0.16);
        break;
      case "got":
        this.puff({
          n: 18,
          at: ev.at,
          colour: ev.what === "ember" ? 0xff8a30 : 0xffe0a0,
          speed: 5,
          size: 0.24,
          life: 0.8,
          hot: 1.8,
          drag: 2.4,
        });
        break;
      case "clang":
        this.puff({
          n: 16,
          at: g.rig.p,
          colour: 0xffc060,
          speed: 13,
          size: 0.1,
          life: 0.5,
          hot: 2,
          drag: 0.4,
        });
        break;
      case "hook":
        if (ev.hit)
          this.puff({
            n: 6,
            at: ev.to,
            colour: 0xffc060,
            speed: 6,
            size: 0.1,
            life: 0.4,
            hot: 1.6,
          });
        break;
      case "drink":
        if (Math.random() < 0.5)
          this.puff({
            n: 2,
            at: ev.at,
            colour: 0xbfdcdd,
            speed: 2,
            size: 0.4,
            life: 0.5,
            dir: [
              (g.rig.p[0] - ev.at[0]) * 0.9,
              (g.rig.p[1] - ev.at[1]) * 0.9,
              (g.rig.p[2] - ev.at[2]) * 0.9,
            ],
            spread: 0.3,
          });
        break;
      case "leap":
        this.puff({ n: 8, at: ev.at, colour: 0x8f7a5a, speed: 4, size: 0.8, life: 0.7, grow: 1.4 });
        break;
      case "wake":
        this.puff({
          n: 60,
          at: [0, 0, 0],
          colour: 0xffb050,
          speed: 26,
          size: 0.5,
          life: 2,
          hot: 2,
          drag: 0.6,
        });
        break;
    }
  }

  update(dt: number, g: Game | null) {
    const pull = g ? Math.min(1, len(g.rig.p) / g.ground.radius) : 1;
    for (let i = 0; i < this.n; i++) {
      const a = this.s[i * 4 + 1];
      if (a >= 1) continue;
      this.s[i * 4 + 1] = Math.min(1, a + dt / this.life[i * 2]);
      const x = this.p[i * 3];
      const y = this.p[i * 3 + 1];
      const z = this.p[i * 3 + 2];
      const l = Math.sqrt(x * x + y * y + z * z) || 1;
      const w = (this.extra[i * 3] * pull * dt) / l;
      const k = Math.max(0, 1 - this.extra[i * 3 + 2] * dt);
      this.v[i * 3] = this.v[i * 3] * k - x * w;
      this.v[i * 3 + 1] = this.v[i * 3 + 1] * k - y * w;
      this.v[i * 3 + 2] = this.v[i * 3 + 2] * k - z * w;
      this.p[i * 3] = x + this.v[i * 3] * dt;
      this.p[i * 3 + 1] = y + this.v[i * 3 + 1] * dt;
      this.p[i * 3 + 2] = z + this.v[i * 3 + 2] * dt;
      this.s[i * 4] += this.extra[i * 3 + 1] * dt;
      this.s[i * 4 + 3] += dt * 0.4;
    }
    const at = this.points.geometry.attributes;
    at.position.needsUpdate = true;
    at.tint.needsUpdate = true;
    at.kind.needsUpdate = true;
    if (!this.chips) return;
    this.bits.forEach((b, i) => {
      if (b.t > 2.4) return;
      b.t += dt;
      const l = b.p.length() || 1;
      b.v.addScaledVector(b.p, (-13 * pull * dt) / l);
      b.p.addScaledVector(b.v, dt);
      if (g && g.ground.sample(b.p.x, b.p.y, b.p.z) > -0.1) {
        const n = g.ground.outward([b.p.x, b.p.y, b.p.z]);
        const vn = b.v.x * n[0] + b.v.y * n[1] + b.v.z * n[2];
        if (vn < 0) {
          b.v.x -= n[0] * vn * 1.4;
          b.v.y -= n[1] * vn * 1.4;
          b.v.z -= n[2] * vn * 1.4;
          b.v.multiplyScalar(0.6);
          b.w.multiplyScalar(0.6);
        }
      }
      const a = b.w.length();
      if (a > 0.01)
        b.q.premultiply(dq.setFromAxisAngle(ax.copy(b.w).multiplyScalar(1 / a), a * dt));
      const s = b.size * (b.t > 1.9 ? Math.max(0, (2.4 - b.t) * 2) : 1);
      m.compose(b.p, b.q, sc.setScalar(s));
      this.chips?.setMatrixAt(i, m);
    });
    this.chips.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
    this.chips?.dispose();
  }
}
const col = new THREE.Color();
const m = new THREE.Matrix4();
const sc = new THREE.Vector3();
const ax = new THREE.Vector3();
const dq = new THREE.Quaternion();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
