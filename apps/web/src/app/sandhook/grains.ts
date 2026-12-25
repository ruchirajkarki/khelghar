/** Sand in the air: spray off the board's edge, plumes round a beast, dust that hangs. One draw call. */
import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  NormalBlending,
  Points,
  ShaderMaterial,
  Vector3,
} from "three";
import { AIR_HEAD, air } from "./air";
import { ground } from "./sand";

export class Grains {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  private most: number;
  private at: Float32Array;
  /** Size now, how solid, kind (0 thrown grains, 1 soft dust, 2 spark), a number of its own. */
  private how: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private full: Float32Array;
  private next = 0;
  /** How many of the asked-for grains really appear. */
  amount = 1;

  constructor(most: number) {
    this.most = most;
    this.at = new Float32Array(most * 3);
    this.how = new Float32Array(most * 4);
    this.vel = new Float32Array(most * 3);
    this.life = new Float32Array(most);
    this.full = new Float32Array(most).fill(1);
    const g = new BufferGeometry();
    const at = new BufferAttribute(this.at, 3);
    const how = new BufferAttribute(this.how, 4);
    at.setUsage(DynamicDrawUsage);
    how.setUsage(DynamicDrawUsage);
    g.setAttribute("position", at);
    g.setAttribute("aHow", how);
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: NormalBlending,
      uniforms: {
        ...air,
        ...ground,
        uScale: { value: 600 },
        uSand: { value: null },
        uShine: { value: 0 },
        uLit: { value: 1 },
      },
      vertexShader: /* glsl */ `attribute vec4 aHow; varying vec4 vHow; varying vec3 vAt; uniform float uScale;
        void main(){ vHow = aHow; vAt = position; vec4 p = viewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * p; gl_PointSize = aHow.y <= 0.0 ? 0.0 : clamp(aHow.x * uScale / max(0.2, -p.z), 1.0, 220.0); }`,
      fragmentShader: /* glsl */ `varying vec4 vHow; varying vec3 vAt; uniform vec3 uSand; uniform vec3 uMid; uniform vec3 uSunLight; uniform float uShine; uniform float uLit; uniform sampler2D uLandMap;
        ${AIR_HEAD}
        float h1(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float n1(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(h1(i), h1(i+vec2(1,0)), f.x), mix(h1(i+vec2(0,1)), h1(i+vec2(1,1)), f.x), f.y); }
        void main(){
          vec2 q = gl_PointCoord * 2.0 - 1.0; float r = length(q);
          if (r > 1.0 || vHow.y <= 0.0) discard;
          vec3 look = normalize(vAt - cameraPosition);
          float back = pow(max(dot(look, uSun), 0.0), 5.0);
          float shade = texture2D(uLandMap, vAt.xz / 2048.0).b;
          vec3 lit = uSand * (uSunLight * uLit * shade * (0.62 + back * 1.1) + uMid * 0.42);
          float a;
          if (vHow.z < 0.5) {
            // A handful in flight: thick in the middle, breaking into specks at its edge.
            float w = n1(q * 2.6 + vHow.w * 37.0) * 0.6 + n1(q * 7.0 + vHow.w * 11.0) * 0.4;
            a = smoothstep(1.0, 0.1, r) * smoothstep(0.3, 0.72, w + (1.0 - r) * 0.34) * vHow.y * 0.8;
            lit *= 0.82 + 0.3 * w;
          } else if (vHow.z < 1.5) {
            float w = n1(q * 1.7 + vHow.w * 31.0) * 0.62 + n1(q * 4.0 + vHow.w * 17.0) * 0.38;
            a = smoothstep(1.0, 0.0, r) * smoothstep(0.18, 0.85, w + (1.0 - r) * 0.3) * vHow.y;
            lit *= 0.86 + 0.3 * (0.5 - q.y * 0.5);
          } else { a = smoothstep(1.0, 0.0, r) * vHow.y; lit = mix(uGlow, vec3(1.0), 0.6) * 4.0; }
          lit += vec3(0.08, 0.6, 0.72) * uShine * (vHow.z < 1.5 ? 0.85 : 0.0);
          gl_FragColor = vec4(throughAir(lit, vAt, cameraPosition), a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.points = new Points(g, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 20;
  }

  private put(
    kind: number,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    solid: number,
    life: number,
  ) {
    const i = this.next;
    this.next = (this.next + 1) % this.most;
    this.at[i * 3] = x;
    this.at[i * 3 + 1] = y;
    this.at[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.how[i * 4] = size;
    this.how[i * 4 + 1] = solid;
    this.how[i * 4 + 2] = kind;
    this.how[i * 4 + 3] = Math.random();
    this.life[i] = this.full[i] = life;
  }

  /** Throw n handfuls from a spot, along a way, spreading by `loose`. */
  throw(
    n: number,
    at: { x: number; y: number; z: number },
    vx: number,
    vy: number,
    vz: number,
    loose: number,
    size: number,
    life = 0.9,
  ) {
    const k = n * this.amount;
    const count = Math.floor(k) + (Math.random() < k % 1 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const r = () => (Math.random() - 0.5) * loose;
      this.put(
        0,
        at.x + r() * 0.08,
        at.y + Math.random() * 0.1,
        at.z + r() * 0.08,
        vx + r(),
        vy + Math.random() * loose * 0.7,
        vz + r(),
        size * (0.6 + Math.random() * 0.8),
        0.95,
        life * (0.6 + Math.random() * 0.7),
      );
    }
  }

  /** Dust that swells and hangs. */
  puff(
    n: number,
    at: { x: number; y: number; z: number },
    vx: number,
    vy: number,
    vz: number,
    loose: number,
    size: number,
    solid = 0.4,
    life = 2.2,
  ) {
    const k = n * this.amount;
    const count = Math.floor(k) + (Math.random() < k % 1 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const r = () => (Math.random() - 0.5) * loose;
      this.put(
        1,
        at.x + r() * 0.4,
        at.y + Math.random() * size * 0.2,
        at.z + r() * 0.4,
        vx + r(),
        vy + Math.random() * loose * 0.3,
        vz + r(),
        size * (0.7 + Math.random() * 0.6),
        solid * (0.7 + Math.random() * 0.4),
        life * (0.7 + Math.random() * 0.6),
      );
    }
  }

  spark(n: number, at: { x: number; y: number; z: number }, loose: number, size = 0.12) {
    for (let i = 0; i < n; i++) {
      const r = () => (Math.random() - 0.5) * loose;
      this.put(
        2,
        at.x,
        at.y,
        at.z,
        r(),
        Math.random() * loose * 0.7,
        r(),
        size,
        1,
        0.3 + Math.random() * 0.5,
      );
    }
  }

  step(dt: number, windX: number, windZ: number) {
    const { at, how, vel, life, full } = this;
    for (let i = 0; i < this.most; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      const j = i * 3;
      const soft = how[i * 4 + 2] === 1;
      const drag = Math.exp(-dt * (soft ? 1.7 : 1.1));
      const w = soft ? dt * 1.5 : dt * 0.4;
      vel[j] = vel[j] * drag + windX * w;
      vel[j + 1] = vel[j + 1] * drag - (soft ? 0.25 : 13) * dt;
      vel[j + 2] = vel[j + 2] * drag + windZ * w;
      at[j] += vel[j] * dt;
      at[j + 1] += vel[j + 1] * dt;
      at[j + 2] += vel[j + 2] * dt;
      if (soft) how[i * 4] += dt * how[i * 4] * 0.55;
      const t = Math.max(0, life[i] / full[i]);
      if (life[i] <= 0) how[i * 4 + 1] = 0;
      else if (t < 0.5) how[i * 4 + 1] *= 1 - dt * (2.2 / Math.max(0.1, full[i]));
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.aHow.needsUpdate = true;
  }

  clear() {
    this.life.fill(0);
    for (let i = 0; i < this.most; i++) this.how[i * 4 + 1] = 0;
  }

  dispose() {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}

void Vector3;
