/** Dust, spray, flour, steam, sparks: one pool of soft dots, one draw. */
import * as THREE from "three";

export type SpeckKind = "dust" | "spray" | "flour" | "steam" | "spark" | "star" | "smoke" | "leaf";

const LOOK: Record<
  SpeckKind,
  { colour: string; alpha: number; grow: number; pull: number; life: number; add?: boolean }
> = {
  dust: { colour: "#b3a48c", alpha: 0.42, grow: 2.2, pull: -0.15, life: 0.7 },
  spray: { colour: "#e9f3f5", alpha: 0.75, grow: 0.7, pull: 1, life: 0.6 },
  flour: { colour: "#fbf6ea", alpha: 0.5, grow: 2.4, pull: 0.02, life: 1.1 },
  steam: { colour: "#ffffff", alpha: 0.15, grow: 2.2, pull: -0.02, life: 1.8 },
  smoke: { colour: "#8a8784", alpha: 0.24, grow: 2.6, pull: -0.03, life: 2.2 },
  spark: { colour: "#ffd27a", alpha: 1, grow: 0.3, pull: 0.5, life: 0.6, add: true },
  star: { colour: "#ffe9a8", alpha: 1, grow: 0.5, pull: 0, life: 0.8, add: true },
  leaf: { colour: "#b98a3c", alpha: 0.9, grow: 1, pull: 0.15, life: 1.6 },
};

export class Specks {
  readonly points: THREE.Points;
  private n: number;
  private next = 0;
  private pos: Float32Array;
  private col: Float32Array;
  private size: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private span: Float32Array;
  private grow: Float32Array;
  private pull: Float32Array;
  private base: Float32Array;
  private alpha: Float32Array;
  private tone: Float32Array;
  private c = new THREE.Color();
  private mat: THREE.ShaderMaterial;

  constructor(n: number) {
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 4);
    this.size = new Float32Array(n);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.span = new Float32Array(n).fill(1);
    this.grow = new Float32Array(n);
    this.pull = new Float32Array(n);
    this.base = new Float32Array(n);
    this.alpha = new Float32Array(n);
    this.tone = new Float32Array(n * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      "position",
      new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage),
    );
    g.setAttribute("aCol", new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute(
      "aSize",
      new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage),
    );
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      premultipliedAlpha: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uTall: { value: 800 }, uLight: { value: new THREE.Color(1, 1, 1) } },
      vertexShader: `attribute vec4 aCol; attribute float aSize; varying vec4 vCol; uniform float uTall;
void main() { vCol = aCol; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = aCol.a > 0.0 || aCol.r > 0.0 ? min(aSize * uTall * projectionMatrix[1][1] / max(0.0001, -p.z), uTall * 0.5) : 0.0; }`,
      fragmentShader: `varying vec4 vCol; uniform vec3 uLight;
void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.25, d); if (a < 0.01) discard; gl_FragColor = vec4(vCol.rgb * uLight * a, vCol.a * a);
#include <colorspace_fragment>
}`,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  light(colour: THREE.Color, tall: number) {
    this.mat.uniforms.uLight.value.copy(colour);
    this.mat.uniforms.uTall.value = tall;
  }

  add(
    kind: SpeckKind,
    x: number,
    y: number,
    z: number,
    size: number,
    vx = 0,
    vy = 0,
    vz = 0,
    colour?: string,
  ) {
    const k = LOOK[kind];
    const i = this.next++ % this.n;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.base[i] = size;
    this.life[i] = this.span[i] = k.life * (0.7 + Math.random() * 0.6);
    this.grow[i] = k.grow;
    // Things fall as fast as suits their size.
    this.pull[i] = k.pull * 9 * Math.min(1.6, Math.sqrt(size * 9));
    this.alpha[i] = k.alpha * (k.add ? -1 : 1);
    this.c.set(colour ?? k.colour);
    this.tone.set([this.c.r, this.c.g, this.c.b], i * 3);
  }

  /** A burst thrown out in a ring or a fountain. */
  burst(
    kind: SpeckKind,
    x: number,
    y: number,
    z: number,
    n: number,
    size: number,
    out: number,
    up: number,
    colour?: string,
  ) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 0.4 + Math.random() * 0.8;
      this.add(
        kind,
        x + Math.cos(a) * size,
        y + size * 0.3,
        z + Math.sin(a) * size,
        size * (0.6 + Math.random() * 0.8),
        Math.cos(a) * out * s,
        up * (0.3 + Math.random() * 0.9),
        Math.sin(a) * out * s,
        colour,
      );
    }
  }

  tick(dt: number) {
    const { pos, vel, life, col } = this;
    for (let i = 0; i < this.n; i++) {
      if (life[i] <= 0) {
        if (this.size[i] !== 0) {
          this.size[i] = 0;
          col[i * 4 + 3] = 0;
        }
        continue;
      }
      life[i] -= dt;
      const t = 1 - Math.max(0, life[i]) / this.span[i];
      vel[i * 3 + 1] -= this.pull[i] * dt;
      const drag = Math.exp(-dt * 1.6);
      for (let k = 0; k < 3; k++) {
        vel[i * 3 + k] *= drag;
        pos[i * 3 + k] += vel[i * 3 + k] * dt;
      }
      this.size[i] = this.base[i] * (1 + (this.grow[i] - 1) * t);
      const a = this.alpha[i];
      const f = Math.min(1, t * 8) * (1 - t);
      // Lights add, everything else covers.
      const k = f * Math.abs(a);
      for (let q = 0; q < 3; q++) col[i * 4 + q] = this.tone[i * 3 + q] * k;
      col[i * 4 + 3] = a < 0 ? 0 : k;
    }
    const g = this.points.geometry.attributes;
    g.position.needsUpdate = g.aCol.needsUpdate = g.aSize.needsUpdate = true;
  }
  dispose() {
    this.points.geometry.dispose();
    this.mat.dispose();
  }
}
