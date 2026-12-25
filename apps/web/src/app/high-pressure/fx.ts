/** Water, fire, smoke, steam, sparks. All small pools, filled once and never grown. */
import { FUELS, type Game, type Vec } from "@khelghar/high-pressure";
import * as THREE from "three";
import type { LightBox } from "./light";
import { AIR, type Shared } from "./shader";

const QUAD = () => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3),
  );
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
};

/** A pool of pictures that face you. */
export class Sprites {
  readonly mesh: THREE.Mesh;
  readonly a: Float32Array;
  readonly b: Float32Array;
  readonly c: Float32Array;
  private ia: THREE.InstancedBufferAttribute;
  private ib: THREE.InstancedBufferAttribute;
  private ic: THREE.InstancedBufferAttribute;
  private geo = QUAD();
  count = 0;

  constructor(
    readonly most: number,
    readonly material: THREE.ShaderMaterial,
  ) {
    // a: place and size. b: turn, frame, fade, stretch. c: colour or light.
    this.a = new Float32Array(most * 4);
    this.b = new Float32Array(most * 4);
    this.c = new Float32Array(most * 4);
    const put = (n: string, d: Float32Array) => {
      const at = new THREE.InstancedBufferAttribute(d, 4);
      at.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(n, at);
      return at;
    };
    this.ia = put("iA", this.a);
    this.ib = put("iB", this.b);
    this.ic = put("iC", this.c);
    this.geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geo, material);
    this.mesh.frustumCulled = false;
  }

  begin() {
    this.count = 0;
  }

  add(
    x: number,
    y: number,
    z: number,
    size: number,
    turn: number,
    frame: number,
    fade: number,
    tall: number,
    r: number,
    g: number,
    b: number,
    w = 0,
  ) {
    if (this.count >= this.most) return;
    const i = this.count++ * 4;
    this.a[i] = x;
    this.a[i + 1] = y;
    this.a[i + 2] = z;
    this.a[i + 3] = size;
    this.b[i] = turn;
    this.b[i + 1] = frame;
    this.b[i + 2] = fade;
    this.b[i + 3] = tall;
    this.c[i] = r;
    this.c[i + 1] = g;
    this.c[i + 2] = b;
    this.c[i + 3] = w;
  }

  end() {
    this.geo.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    for (const q of [this.ia, this.ib, this.ic]) {
      q.clearUpdateRanges();
      q.addUpdateRange(0, this.count * 4);
      q.needsUpdate = true;
    }
  }

  dispose() {
    this.geo.dispose();
    this.material.dispose();
  }
}

const FACING = /* glsl */ `
#include <common>
attribute vec4 iA;
attribute vec4 iB;
attribute vec4 iC;
uniform vec2 uGrid;
varying vec2 vA;
varying vec2 vB;
varying float vMix;
varying float vFade;
varying vec4 vC;
varying vec3 vPos;
varying vec2 vQ;
void main() {
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec2 q = position.xy;
  vQ = q;
  #ifdef STAND
    // Flames stand up, but lean back a little when you look down on them.
    right = normalize(vec3(right.x, 0.0, right.z));
    up = normalize(mix(vec3(0.0, 1.0, 0.0), up, 0.45));
    vec3 p = iA.xyz + right * (q.x + q.y * q.y * iB.x) * iA.w * iB.w + up * q.y * iA.w;
  #else
    q.y -= 0.5;
    float c = cos(iB.x), s = sin(iB.x);
    q = vec2(q.x * c - q.y * s, q.x * s + q.y * c);
    vec3 p = iA.xyz + (right * q.x + up * q.y * iB.w) * iA.w;
  #endif
  vPos = p;
  float f = iB.y;
  float n = uGrid.x * uGrid.y;
  float f0 = floor(f), f1 = f0 + 1.0;
  #ifdef LOOP
    f0 = mod(f0, n); f1 = mod(f1, n);
  #else
    f0 = min(f0, n - 1.0); f1 = min(f1, n - 1.0);
  #endif
  vec2 cell = vec2(position.x + 0.5, 1.0 - position.y);
  vA = (vec2(mod(f0, uGrid.x), floor(f0 / uGrid.x)) + cell) / uGrid;
  vB = (vec2(mod(f1, uGrid.x), floor(f1 / uGrid.x)) + cell) / uGrid;
  vA.y = 1.0 - vA.y;
  vB.y = 1.0 - vB.y;
  vMix = fract(f);
  vFade = iB.z;
  vC = iC;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const over = (m: Partial<THREE.ShaderMaterialParameters>): THREE.ShaderMaterialParameters => ({
  transparent: true,
  depthWrite: false,
  premultipliedAlpha: true,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  side: THREE.DoubleSide,
  ...m,
});

export function flameMaterial(shared: Shared, map: THREE.Texture, grid: [number, number]) {
  return new THREE.ShaderMaterial(
    over({
      defines: { STAND: 1, LOOP: 1 },
      uniforms: { ...shared, uMap: { value: map }, uGrid: { value: new THREE.Vector2(...grid) } },
      vertexShader: FACING,
      fragmentShader: /* glsl */ `
${AIR}
uniform sampler2D uMap;
varying vec2 vA;
varying vec2 vB;
varying float vMix;
varying float vFade;
varying vec4 vC;
varying vec3 vPos;
varying vec2 vQ;
void main() {
  vec4 t = mix(texture2D(uMap, vA), texture2D(uMap, vB), vMix);
  float hot = t.r, much = t.g;
  // As it dies, only the hottest heart is left.
  float cut = (1.0 - vFade) * 0.85;
  much = smoothstep(cut * 0.55, cut * 0.55 + 0.75, much);
  hot *= 0.35 + 0.65 * vFade;
  if (much < 0.01) discard;
  vec3 c = mix(vec3(0.32, 0.018, 0.0), vec3(1.7, 0.3, 0.022), smoothstep(0.08, 0.42, hot));
  c = mix(c, vec3(3.0, 1.25, 0.2), smoothstep(0.4, 0.82, hot));
  c = mix(c, vec3(3.6, 2.7, 1.3), smoothstep(0.86, 1.08, hot));
  // Paint burns in its own colour, most of all where it is cooler.
  c = mix(c, vC.rgb * (0.4 + 3.2 * hot), vC.a * (1.0 - hot * 0.6));
  float far = length(vPos - cameraPosition);
  float near = smoothstep(0.6, 2.2, far);
  float k = much * near * (1.0 - haze(far) * 0.7);
  gl_FragColor = vec4(tone(c) * k, k * (0.25 + 0.6 * hot));
}`,
    }),
  );
}

export function smokeMaterial(shared: Shared, map: THREE.Texture, grid: [number, number]) {
  return new THREE.ShaderMaterial(
    over({
      uniforms: { ...shared, uMap: { value: map }, uGrid: { value: new THREE.Vector2(...grid) } },
      vertexShader: FACING,
      fragmentShader: /* glsl */ `
${AIR}
uniform sampler2D uMap;
varying vec2 vA;
varying vec2 vB;
varying float vMix;
varying float vFade;
varying vec4 vC;
varying vec3 vPos;
void main() {
  vec4 t = mix(texture2D(uMap, vA), texture2D(uMap, vB), vMix);
  float a = t.a * vFade;
  float far = length(vPos - cameraPosition);
  a *= smoothstep(0.7, 3.0, far);
  if (a < 0.008) discard;
  // Light from the sky on top, from the fire underneath, and a little through the side.
  vec3 at = (vPos - uLo) * uInv;
  vec4 s = texture(uStill, at);
  float g = texture(uLive, at).r;
  float low = texture(uLive, at - vec3(0.0, 1.9, 0.0) * uInv).r;
  g = g * g * 2.5;
  low = low * low * 2.5;
  vec3 c = uSkyUp * t.r * s.a * 1.15 + uSkyMid * 0.35 * s.a + s.rgb * s.rgb * 1.6 * (0.3 + 0.7 * t.b);
  c += fireCol(low) * low * 3.4 * t.g + fireCol(g) * g * 1.3 * t.b;
  c *= vC.rgb;
  c = mix(c, uFog, haze(far));
  gl_FragColor = vec4(tone(c) * a, a);
}`,
    }),
  );
}

export function splashMaterial(shared: Shared, map: THREE.Texture, grid: [number, number]) {
  return new THREE.ShaderMaterial(
    over({
      uniforms: { ...shared, uMap: { value: map }, uGrid: { value: new THREE.Vector2(...grid) } },
      vertexShader: FACING,
      fragmentShader: /* glsl */ `
${AIR}
uniform sampler2D uMap;
varying vec2 vA;
varying vec2 vB;
varying float vMix;
varying float vFade;
varying vec4 vC;
varying vec3 vPos;
void main() {
  vec4 t = mix(texture2D(uMap, vA), texture2D(uMap, vB), vMix);
  float a = t.a * vFade;
  if (a < 0.01) discard;
  vec3 c = airLight(vPos) * (0.35 + 1.3 * t.r) * vC.rgb;
  float far = length(vPos - cameraPosition);
  c = mix(c, uFog, haze(far));
  a *= smoothstep(0.4, 1.4, far);
  gl_FragColor = vec4(tone(c) * a, a);
}`,
    }),
  );
}

/** The jet: a ribbon through the water in the air, inside a wider one of spray. */
export class Jet {
  readonly mesh: THREE.Mesh;
  private pos: Float32Array;
  private dir: Float32Array;
  private info: Float32Array;
  private geo = new THREE.BufferGeometry();
  private rows: number;
  private order: number[] = [];
  readonly material: THREE.ShaderMaterial;

  constructor(
    private game: Game,
    shared: Shared,
    map: THREE.Texture,
  ) {
    const n = game.parcels.length + 2;
    this.rows = n * 2;
    this.pos = new Float32Array(this.rows * 2 * 3);
    this.dir = new Float32Array(this.rows * 2 * 3);
    this.info = new Float32Array(this.rows * 2 * 4);
    const dyn = (d: Float32Array, k: number) => {
      const a = new THREE.BufferAttribute(d, k);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.geo.setAttribute("position", dyn(this.pos, 3));
    this.geo.setAttribute("aDir", dyn(this.dir, 3));
    this.geo.setAttribute("aInfo", dyn(this.info, 4));
    const idx: number[] = [];
    for (let i = 0; i < this.rows - 1; i++)
      idx.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
    this.geo.setIndex(idx);
    this.material = new THREE.ShaderMaterial(
      over({
        uniforms: { ...shared, uMap: { value: map } },
        vertexShader: /* glsl */ `
attribute vec3 aDir;
attribute vec4 aInfo; // side, width, age, how solid
varying vec2 vUv2;
varying float vAge;
varying float vSolid;
varying vec3 vPos;
varying float vLong;
void main() {
  vec3 to = cameraPosition - position;
  vec3 s = normalize(cross(aDir, to) + vec3(1e-5));
  vec3 p = position + s * aInfo.x * aInfo.y;
  vPos = p;
  vUv2 = vec2(aInfo.x * 0.5 + 0.5, aInfo.z);
  vAge = aInfo.z;
  vSolid = aInfo.w;
  vLong = aInfo.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`,
        fragmentShader: /* glsl */ `
${AIR}
uniform sampler2D uMap;
varying vec2 vUv2;
varying float vAge;
varying float vSolid;
varying vec3 vPos;
varying float vLong;
void main() {
  float x = vUv2.x * 2.0 - 1.0;
  // It stays with the water: age stands still along the jet, so slide by time.
  float run = (uTime - vAge) * 3.1;
  float mist = step(vSolid, 0.0);
  vec4 a = texture2D(uMap, vec2(vUv2.x * (0.55 + 0.4 * mist) + 0.13, run));
  vec4 b = texture2D(uMap, vec2(vUv2.x * 0.9 + 0.47, run * 0.61 + 0.3));
  float edge = 1.0 - x * x;
  float body = abs(vSolid);
  float ropes = a.r * 0.6 + b.g * 0.55;
  // Solid at the nozzle, then ropes, then beads, then rain.
  float tear = mix(-0.12, 0.84, smoothstep(0.0, 0.7, vAge));
  float k = smoothstep(tear, tear + 0.34, ropes * (0.35 + 0.85 * edge)) * smoothstep(0.0, 0.35, edge);
  k = mix(k, edge * edge * (0.1 + 0.55 * b.b * a.g) * (0.5 + vAge * 1.2) * smoothstep(0.0, 0.12, vAge), mist) * body;
  if (k < 0.012) discard;
  // Round as a rope of water: bright edges, a glint down the middle.
  float glint = smoothstep(0.62, 0.95, a.b) * 0.9 + smoothstep(0.75, 1.0, 1.0 - abs(x + 0.25)) * 0.5;
  vec3 air = airLight(vPos);
  vec3 c = air * (0.18 + 0.85 * a.r * a.r + 0.45 * abs(x)) * vec3(0.72, 0.9, 1.0) + air * glint;
  c = mix(c, air * vec3(0.95, 0.98, 1.0) * 1.05, mist);
  float far = length(vPos - cameraPosition);
  c = mix(c, uFog, haze(far));
  k *= smoothstep(0.35, 1.1, far);
  gl_FragColor = vec4(tone(c) * k, k * 0.82);
}`,
      }),
    );
    this.mesh = new THREE.Mesh(this.geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
  }

  /** tip: where the nozzle's mouth is now. between: how far into the next step we are. */
  update(tip: THREE.Vector3, back: number) {
    const ps = this.game.parcels;
    const o = this.order;
    o.length = 0;
    for (let i = 0; i < ps.length; i++) if (ps[i].live && ps[i].from !== 2) o.push(i);
    o.sort((i, j) => ps[j].n - ps[i].n);
    let row = 0;
    // The rules pour from the middle of the hands, the figure from the brass: the first
    // stretch of water eases from one to the other.
    let ox = 0;
    let oy = 0;
    let oz = 0;
    const young = o.length ? ps[o[0]] : null;
    if (young && young.age < 0.05) {
      const t = young.age;
      ox = tip.x - young.p.x + young.v.x * t;
      oy = tip.y - young.p.y + young.v.y * t;
      oz = tip.z - young.p.z + young.v.z * t;
      const far = Math.hypot(ox, oy, oz);
      if (far > 1) {
        ox /= far;
        oy /= far;
        oz /= far;
      }
    }
    const layer = (wide: number, body: number) => {
      let prev = -9;
      const put = (
        x: number,
        y: number,
        z: number,
        dx: number,
        dy: number,
        dz: number,
        w: number,
        age: number,
        k: number,
      ) => {
        for (const s of [-1, 1]) {
          const i = row * 2 + (s > 0 ? 1 : 0);
          this.pos[i * 3] = x;
          this.pos[i * 3 + 1] = y;
          this.pos[i * 3 + 2] = z;
          this.dir[i * 3] = dx;
          this.dir[i * 3 + 1] = dy;
          this.dir[i * 3 + 2] = dz;
          this.info[i * 4] = s;
          this.info[i * 4 + 1] = w;
          this.info[i * 4 + 2] = age;
          this.info[i * 4 + 3] = k;
        }
        row++;
      };
      for (let q = 0; q < o.length; q++) {
        const p = ps[o[q]];
        const w = (0.06 + p.age * 0.4) * wide * (p.foam ? 1.7 : 1);
        const ease = Math.max(0, 1 - p.age / 0.3) ** 2;
        const x = p.p.x - p.v.x * back + ox * ease;
        const y = p.p.y - p.v.y * back + oy * ease;
        const z = p.p.z - p.v.z * back + oz * ease;
        const joined = prev - p.n <= 3 && prev > 0;
        if (q === 0 && p.age < 0.05)
          put(tip.x, tip.y, tip.z, p.v.x, p.v.y, p.v.z, 0.032 * wide, 0, body);
        else if (!joined && row > 0) {
          // A gap: fold the ribbon shut and open it again further on.
          const i = (row - 1) * 2;
          put(
            this.pos[i * 3],
            this.pos[i * 3 + 1],
            this.pos[i * 3 + 2],
            p.v.x,
            p.v.y,
            p.v.z,
            0,
            1,
            0,
          );
          put(x, y, z, p.v.x, p.v.y, p.v.z, 0, 1, 0);
        }
        put(x, y, z, p.v.x, p.v.y, p.v.z, w, p.age, body);
        prev = p.n;
        if (row > this.rows / 2 - 4 && body > 0) break;
        if (row > this.rows - 4) break;
      }
      if (row > 0 && row < this.rows - 1) {
        const i = (row - 1) * 2;
        put(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2], 0, 1, 0, 0, 1, 0);
      }
    };
    layer(1, 1);
    layer(3.6, -1);
    this.geo.setDrawRange(0, Math.max(0, row - 1) * 6);
    this.mesh.visible = row > 1;
    for (const n of ["position", "aDir", "aInfo"])
      (this.geo.attributes[n] as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose() {
    this.geo.dispose();
    this.material.dispose();
  }
}

interface Puff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  grow: number;
  turn: number;
  spin: number;
  fade: number;
  r: number;
  g: number;
  b: number;
}

const puff = (): Puff => ({
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  age: 9,
  life: 1,
  size: 1,
  grow: 1,
  turn: 0,
  spin: 0,
  fade: 1,
  r: 1,
  g: 1,
  b: 1,
});

/** Drops and sparks: little streaks drawn as stretched points of light. */
class Bits {
  readonly mesh: THREE.Mesh;
  private a: Float32Array;
  private b: Float32Array;
  private c: Float32Array;
  private geo = new THREE.InstancedBufferGeometry();
  list: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    age: number;
    life: number;
    size: number;
    fire: number;
    r: number;
    g: number;
    b: number;
  }[];
  private next = 0;
  readonly material: THREE.ShaderMaterial;

  constructor(
    readonly most: number,
    shared: Shared,
  ) {
    this.a = new Float32Array(most * 4);
    this.b = new Float32Array(most * 4);
    this.c = new Float32Array(most * 4);
    this.geo.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3),
    );
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [n, d] of [
      ["iA", this.a],
      ["iB", this.b],
      ["iC", this.c],
    ] as const) {
      const at = new THREE.InstancedBufferAttribute(d, 4);
      at.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(n, at);
    }
    this.list = Array.from({ length: most }, () => ({
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 9,
      life: 1,
      size: 0.02,
      fire: 0,
      r: 0,
      g: 0,
      b: 0,
    }));
    this.material = new THREE.ShaderMaterial(
      over({
        uniforms: { ...shared },
        vertexShader: /* glsl */ `
attribute vec4 iA;
attribute vec4 iB;
attribute vec4 iC;
varying vec4 vC;
varying vec2 vQ;
varying float vFire;
varying vec3 vPos;
void main() {
  vec3 to = cameraPosition - iA.xyz;
  vec3 d = iB.xyz * 0.022;
  float l = length(d);
  vec3 dir = l > 1e-5 ? d / l : vec3(0.0, 1.0, 0.0);
  vec3 s = normalize(cross(dir, to));
  float w = abs(iA.w);
  vec3 p = iA.xyz + s * position.x * w + dir * position.y * (w + l);
  vQ = position.xy;
  vFire = iB.w;
  vC = iC;
  vPos = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`,
        fragmentShader: /* glsl */ `
${AIR}
varying vec2 vQ;
varying vec4 vC;
varying float vFire;
varying vec3 vPos;
void main() {
  float r = dot(vQ, vQ);
  if (r > 1.0) discard;
  float k = (1.0 - r) * smoothstep(0.8, 2.6, length(vPos - cameraPosition));
  vec3 c;
  float a;
  if (vFire > 0.0) {
    c = mix(vec3(1.4, 0.18, 0.01), vec3(3.6, 1.7, 0.45), vFire * k);
    if (vC.a > 0.5) c = vC.rgb * (1.2 + 2.0 * vFire * k) + vec3(0.6 * k * vFire);
    a = k * vFire;
    gl_FragColor = vec4(tone(c) * a, a * 0.3);
  } else {
    c = airLight(vPos) * (0.7 + 0.9 * k);
    a = k * 0.75;
    gl_FragColor = vec4(tone(c) * a, a);
  }
}`,
      }),
    );
    this.mesh = new THREE.Mesh(this.geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
  }

  throw(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    fire = 0,
    colour?: readonly number[],
  ) {
    const q = this.list[this.next];
    this.next = (this.next + 1) % this.most;
    q.x = x;
    q.y = y;
    q.z = z;
    q.vx = vx;
    q.vy = vy;
    q.vz = vz;
    q.age = 0;
    q.life = life;
    q.size = size;
    q.fire = fire;
    q.r = colour ? colour[0] : -1;
    q.g = colour ? colour[1] : 0;
    q.b = colour ? colour[2] : 0;
  }

  update(dt: number) {
    let n = 0;
    for (const q of this.list) {
      if (q.age >= q.life) continue;
      q.age += dt;
      if (q.fire > 0) {
        q.vy += dt * 1.2;
        q.vx += (Math.random() - 0.5) * dt * 14;
        q.vz += (Math.random() - 0.5) * dt * 14;
        q.vx *= 1 - dt * 1.2;
        q.vz *= 1 - dt * 1.2;
      } else q.vy -= 12 * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.z += q.vz * dt;
      const i = n++ * 4;
      const left = 1 - q.age / q.life;
      this.a[i] = q.x;
      this.a[i + 1] = q.y;
      this.a[i + 2] = q.z;
      this.a[i + 3] = q.size * (q.fire > 0 ? 0.5 + left * 0.5 : Math.min(1, left * 2));
      this.b[i] = q.vx;
      this.b[i + 1] = q.vy;
      this.b[i + 2] = q.vz;
      this.b[i + 3] = q.fire > 0 ? Math.min(1, left * 1.6) : 0;
      this.c[i] = q.r;
      this.c[i + 1] = q.g;
      this.c[i + 2] = q.b;
      this.c[i + 3] = q.r >= 0 ? 1 : 0;
    }
    this.geo.instanceCount = n;
    this.mesh.visible = n > 0;
    for (const k of ["iA", "iB", "iC"])
      (this.geo.attributes[k] as THREE.InstancedBufferAttribute).needsUpdate = true;
  }

  dispose() {
    this.geo.dispose();
    this.material.dispose();
  }
}

export interface FxMaps {
  flame: THREE.Texture;
  smoke: THREE.Texture;
  splash: THREE.Texture;
  water: THREE.Texture;
}

/** How much of everything there is, by picture level. */
export interface FxSize {
  flames: number;
  smoke: number;
  bits: number;
}

export class Fx {
  readonly group = new THREE.Group();
  readonly jet: Jet;
  readonly bits: Bits;
  private flames: Sprites;
  private smokes: Sprites;
  private splashes: Sprites;
  private puffs: Puff[];
  private hits: Puff[];
  private nextPuff = 0;
  private nextHit = 0;
  private owed = 0;
  private roomOwed = 0;
  private list: { i: number; d: number }[] = [];
  private lastSplash = 0;
  private lastMist = 0;

  constructor(
    private game: Game,
    private light: LightBox,
    shared: Shared,
    maps: FxMaps,
    private size: FxSize,
  ) {
    this.jet = new Jet(game, shared, maps.water);
    this.flames = new Sprites(size.flames, flameMaterial(shared, maps.flame, [8, 4]));
    this.smokes = new Sprites(size.smoke, smokeMaterial(shared, maps.smoke, [6, 6]));
    this.splashes = new Sprites(26, splashMaterial(shared, maps.splash, [4, 4]));
    this.bits = new Bits(size.bits, shared);
    this.flames.mesh.renderOrder = 5;
    this.smokes.mesh.renderOrder = 8;
    this.splashes.mesh.renderOrder = 7;
    this.puffs = Array.from({ length: size.smoke }, puff);
    this.hits = Array.from({ length: 26 }, puff);
    this.group.add(
      this.flames.mesh,
      this.jet.mesh,
      this.splashes.mesh,
      this.bits.mesh,
      this.smokes.mesh,
    );
  }

  smoke(
    p: Vec,
    o: {
      size: number;
      up: number;
      life: number;
      fade: number;
      grey: number;
      push?: Vec;
      warm?: number;
    },
  ) {
    const q = this.puffs[this.nextPuff];
    // Never cut short a puff that is still thick.
    if (q.age < q.life * 0.6 && o.grey < 0.5) return;
    this.nextPuff = (this.nextPuff + 1) % this.puffs.length;
    const w = this.game.place.wind;
    q.x = p.x + (Math.random() - 0.5) * 0.4;
    q.y = p.y;
    q.z = p.z + (Math.random() - 0.5) * 0.4;
    q.vx = w.x * 0.45 + (o.push?.x ?? 0) + (Math.random() - 0.5) * 0.5;
    q.vy = o.up * (0.8 + Math.random() * 0.4) + (o.push?.y ?? 0);
    q.vz = w.z * 0.45 + (o.push?.z ?? 0) + (Math.random() - 0.5) * 0.5;
    q.age = 0;
    q.life = o.life * (0.8 + Math.random() * 0.4);
    q.size = o.size * (0.8 + Math.random() * 0.4);
    q.grow = o.size * 1.1;
    q.turn = (Math.random() - 0.5) * 0.9;
    q.spin = (Math.random() - 0.5) * 0.25;
    q.fade = o.fade;
    const g = o.grey;
    q.r = g * (1 + (o.warm ?? 0) * 0.1);
    q.g = g;
    q.b = g * (1 - (o.warm ?? 0) * 0.12);
  }

  steam(p: Vec, much: number) {
    this.smoke(p, {
      size: 0.55 + Math.min(0.9, much * 0.5),
      up: 2.4,
      life: 1.3,
      fade: 0.55,
      grey: 2.6,
    });
  }

  /** Water meets something. */
  splash(p: Vec, n: Vec, foam: boolean) {
    const now = this.game.time;
    for (let i = 0; i < 2; i++) {
      const s = 1.2 + Math.random() * 2.6;
      this.bits.throw(
        p.x + n.x * 0.04,
        p.y + n.y * 0.04,
        p.z + n.z * 0.04,
        n.x * s + (Math.random() - 0.5) * 4.4,
        n.y * s + Math.random() * 2.4,
        n.z * s + (Math.random() - 0.5) * 4.4,
        0.45,
        foam ? 0.045 : 0.01 + Math.random() * 0.009,
      );
    }
    // A little cloud of spray hangs where it hits.
    if (now - this.lastMist > 0.09) {
      this.lastMist = now;
      this.smoke(
        { x: p.x + n.x * 0.2, y: p.y + n.y * 0.2, z: p.z + n.z * 0.2 },
        {
          size: 0.55,
          up: 0.5,
          life: 0.6,
          fade: 0.4,
          grey: 1.7,
          push: { x: n.x * 1.4, y: n.y, z: n.z * 1.4 },
        },
      );
    }
    if (now - this.lastSplash < 0.045) return;
    this.lastSplash = now;
    const q = this.hits[this.nextHit];
    this.nextHit = (this.nextHit + 1) % this.hits.length;
    q.x = p.x + n.x * 0.05;
    q.y = p.y + n.y * 0.05;
    q.z = p.z + n.z * 0.05;
    q.age = 0;
    q.life = 0.42;
    q.size = 1.0 + Math.random() * 0.7;
    // Off a wall it bursts outwards; off the floor it stands up.
    q.turn = n.y > 0.5 ? (Math.random() - 0.5) * 0.3 : Math.random() * 6.28;
    q.fade = foam ? 1 : 0.8;
  }

  /** A shell goes up: a ball of coloured streaks. */
  burst(p: Vec, colour: readonly number[], power: number) {
    const n = Math.min(70, Math.floor(this.size.bits * 0.35));
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1;
      const a = Math.random() * 6.28;
      const r = Math.sqrt(1 - u * u);
      const s = 5 + power * 3.5 * (0.7 + Math.random() * 0.4);
      this.bits.throw(
        p.x,
        p.y + 0.4,
        p.z,
        r * Math.cos(a) * s,
        u * s + 2.5,
        r * Math.sin(a) * s,
        0.9 + Math.random() * 0.8,
        0.045,
        1,
        colour,
      );
    }
    for (let i = 0; i < 7; i++)
      this.smoke(
        { x: p.x, y: p.y + 0.5, z: p.z },
        {
          size: 1.6,
          up: 1.6,
          life: 2.6,
          fade: 0.6,
          grey: 0.7,
          push: {
            x: (Math.random() - 0.5) * 5,
            y: Math.random() * 2,
            z: (Math.random() - 0.5) * 5,
          },
        },
      );
  }

  /** Drops torn off the jet on its way. */
  private torn = 0;
  private fray(dt: number) {
    if (this.game.jet < 0.3 || this.game.mode === "off") return;
    this.torn += dt * 85;
    const ps = this.game.parcels;
    while (this.torn > 1) {
      this.torn--;
      const q = ps[Math.floor(Math.random() * ps.length)];
      if (!q.live || q.age < 0.05) continue;
      const j = 1.6 + q.age * 3;
      this.bits.throw(
        q.p.x,
        q.p.y,
        q.p.z,
        q.v.x * 0.8 + (Math.random() - 0.5) * j,
        q.v.y * 0.8 + (Math.random() - 0.5) * j,
        q.v.z * 0.8 + (Math.random() - 0.5) * j,
        0.4,
        0.011 + Math.random() * 0.012,
      );
    }
  }

  sparks(p: Vec, n: number, speed: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28;
      const s = speed * (0.3 + Math.random() * 0.7);
      this.bits.throw(
        p.x,
        p.y,
        p.z,
        Math.cos(a) * s,
        speed * (0.4 + Math.random()),
        Math.sin(a) * s,
        0.8 + Math.random() * 1.1,
        0.02 + Math.random() * 0.02,
        1,
      );
    }
  }

  update(dt: number, eye: THREE.Vector3, tip: THREE.Vector3, back: number, time: number) {
    const g = this.game;
    this.jet.update(tip, back);
    this.fray(dt);
    // Flames: nearest first if there are too many.
    const L = this.list;
    L.length = 0;
    const spots = g.fire.spots;
    let smoky = 0;
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      if (s.flame <= 0.03) continue;
      smoky += s.flame * FUELS[s.fuel].smoke;
      const d = (s.p.x - eye.x) ** 2 + (s.p.y - eye.y) ** 2 + (s.p.z - eye.z) ** 2;
      L.push({ i, d });
    }
    L.sort((a, b) => b.d - a.d);
    const skip = Math.max(0, L.length - this.size.flames);
    const f = this.flames;
    f.begin();
    const wind = g.place.wind;
    const lean = (wind.x * 0.05 + g.gust.x * 0.03) * 1;
    for (let k = skip; k < L.length; k++) {
      const s = spots[L[k].i];
      const kind = FUELS[s.fuel];
      const id = L[k].i;
      const wild = ((id * 37) % 17) / 17;
      const tall = kind.tall * (0.5 + 0.82 * s.flame) * (0.85 + wild * 0.5);
      const under = s.n.y < -0.5;
      const paint = s.fuel === "paint";
      const c = paint ? PAINTS[id % PAINTS.length] : PAINTS[0];
      f.add(
        s.p.x + s.n.x * 0.16,
        s.p.y - (under ? 0.5 : 0.1) - (Math.abs(s.n.y) < 0.4 ? 0.3 : 0),
        s.p.z + s.n.z * 0.16,
        under ? tall * 0.55 : tall,
        lean + (wild - 0.5) * 0.3,
        time * (17 + wild * 5) + id * 11.3,
        Math.min(1, 0.3 + s.flame * 0.75),
        0.92 + wild * 0.3,
        c[0],
        c[1],
        c[2],
        paint ? 0.85 : 0,
      );
    }
    f.end();
    // New smoke, shared out among what burns.
    if (L.length > 0) {
      this.owed += dt * Math.min(this.size.smoke / 3.4, 3 + smoky * 0.55);
      while (this.owed > 1) {
        this.owed--;
        const s = spots[L[Math.floor(Math.random() * L.length)].i];
        const kind = FUELS[s.fuel];
        const inside = s.room >= 0;
        this.smoke(
          {
            x: s.p.x + s.n.x * 0.3,
            y: s.p.y + kind.tall * (0.55 + s.flame * 0.45),
            z: s.p.z + s.n.z * 0.3,
          },
          {
            size: inside ? 0.9 : 1.3,
            up: inside ? 1.3 : 2.5,
            life: inside ? 2 : 3.6,
            fade: 0.5 * Math.min(1, 0.4 + s.flame) * (inside ? 0.7 : 1),
            grey: s.fuel === "oil" || s.fuel === "paint" ? 0.1 : 0.3,
            warm: 1,
          },
        );
        if (Math.random() < 0.6) this.sparks({ x: s.p.x, y: s.p.y + 0.5, z: s.p.z }, 1, 1.4);
      }
    }
    // Smoke lying under the ceilings.
    this.roomOwed += dt * 7;
    if (this.roomOwed > 1) {
      this.roomOwed--;
      const r = g.fire.rooms[Math.floor(Math.random() * g.fire.rooms.length)];
      if (r && r.smoke > 0.15 && Math.random() < r.smoke) {
        const top = r.hi.y - r.lo.y;
        this.smoke(
          {
            x: r.lo.x + 0.8 + Math.random() * (r.hi.x - r.lo.x - 1.6),
            y: r.hi.y - 0.5 - Math.random() * top * 0.4 * r.smoke,
            z: r.lo.z + 0.8 + Math.random() * (r.hi.z - r.lo.z - 1.6),
          },
          { size: 1.8, up: 0.05, life: 3.4, fade: 0.34 * r.smoke, grey: 0.28 },
        );
      }
    }
    // Embers glow and smoulder.
    if (g.fire.embers > 0 && Math.random() < dt * 6) {
      const s = spots[Math.floor(Math.random() * spots.length)];
      if (s.flame <= 0 && s.burnt && s.heat > 0.42)
        this.smoke(
          { x: s.p.x, y: s.p.y + 0.2, z: s.p.z },
          { size: 0.45, up: 0.9, life: 2, fade: 0.4, grey: 0.7 },
        );
    }
    // Draw them, furthest first.
    const live: Puff[] = this.live;
    live.length = 0;
    for (const q of this.puffs) {
      if (q.age >= q.life) continue;
      q.age += dt;
      q.vy *= 1 - dt * 0.35;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.z += q.vz * dt;
      q.size += q.grow * dt * 0.55;
      q.turn += q.spin * dt;
      live.push(q);
    }
    live.sort((a, b) => far2(b, eye) - far2(a, eye));
    const sm = this.smokes;
    sm.begin();
    for (const q of live) {
      const t = q.age / q.life;
      sm.add(
        q.x,
        q.y,
        q.z,
        q.size,
        q.turn,
        t * 35,
        q.fade * Math.min(1, t * 9) * (1 - t * t),
        1,
        q.r,
        q.g,
        q.b,
      );
    }
    sm.end();
    const sp = this.splashes;
    sp.begin();
    for (const q of this.hits) {
      if (q.age >= q.life) continue;
      q.age += dt;
      const t = q.age / q.life;
      sp.add(
        q.x,
        q.y + (Math.abs(q.turn) < 0.4 ? q.size * 0.36 : 0),
        q.z,
        q.size,
        q.turn,
        t * 15,
        q.fade * (1 - t),
        1,
        1,
        1,
        1,
      );
    }
    sp.end();
    this.bits.update(dt);
    void this.light;
  }
  private live: Puff[] = [];

  dispose() {
    this.jet.dispose();
    this.flames.dispose();
    this.smokes.dispose();
    this.splashes.dispose();
    this.bits.dispose();
  }
}

const far2 = (q: Puff, e: THREE.Vector3) => (q.x - e.x) ** 2 + (q.y - e.y) ** 2 + (q.z - e.z) ** 2;

/** Copper green, violet, strontium red, blue: what paints burn like. */
const PAINTS = [
  [0.25, 1.0, 0.35],
  [0.75, 0.3, 1.0],
  [1.0, 0.16, 0.22],
  [0.2, 0.55, 1.0],
] as const;
