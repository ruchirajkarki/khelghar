/** Everything small and quick: drops, mist, powder smoke, bubbles, sparks. One draw call. */
import * as THREE from "three";

export type Bit = "drop" | "mist" | "smoke" | "bubble" | "spark";
const KIND: Record<Bit, number> = { drop: 0, mist: 1, smoke: 2, bubble: 3, spark: 4 };

const VERTEX = /* glsl */ `
attribute vec4 aAt; // place, size
attribute vec4 aGo; // speed across the screen, age 0-1, kind
varying vec2 vUv;
varying float vAge;
varying float vKind;
varying float vSeed;
void main() {
  vUv = uv * 2.0 - 1.0;
  vAge = aGo.z;
  vKind = aGo.w;
  vSeed = fract(aAt.w * 91.7 + aGo.w * 0.37);
  vec4 p = viewMatrix * vec4(aAt.xyz, 1.0);
  vec2 q = position.xy;
  if (aGo.w < 0.5 || aGo.w > 3.5) {
    // Drops and sparks stretch the way they fly.
    float v = length(aGo.xy);
    vec2 d = v > 0.01 ? aGo.xy / v : vec2(0.0, 1.0);
    q = d * q.y * (1.0 + min(v * 0.16, 2.6)) + vec2(-d.y, d.x) * q.x;
  }
  p.xy += q * aAt.w;
  gl_Position = projectionMatrix * p;
}
`;
const FRAGMENT = /* glsl */ `
#include <common>
uniform vec3 uLight;
uniform vec3 uSunColor;
varying vec2 vUv;
varying float vAge;
varying float vKind;
varying float vSeed;
float lump(vec2 p) {
  // Turned by its own seed and sheared, so no two puffs look alike and none shows a grid.
  float a = vSeed * 40.0;
  p = mat2(cos(a), sin(a), -sin(a), cos(a)) * p;
  p.x += 0.35 * sin(p.y * 2.3 + a);
  return 0.32 * sin(p.x * 2.6 + a) + 0.2 * sin(p.y * 3.9 - a * 1.7 + p.x) + 0.12 * sin(p.x * 6.7 + p.y * 4.3 + a * 3.1);
}
void main() {
  float r = length(vUv);
  if (r > 1.0) discard;
  vec3 c;
  float a;
  if (vKind < 0.5) {
    float rim = smoothstep(0.35, 0.95, r);
    float glint = smoothstep(0.42, 0.1, length(vUv - vec2(-0.3, 0.38)));
    c = uLight * (0.45 + 0.55 * rim) + uSunColor * glint * 1.6;
    a = (0.34 + 0.4 * rim + glint) * smoothstep(1.0, 0.85, r) * (1.0 - vAge * vAge);
  } else if (vKind < 1.5) {
    float s = smoothstep(1.0, 0.0, r + lump(vUv) * 0.45 * (1.0 - r * 0.5) + 0.08) * smoothstep(1.0, 0.7, r);
    c = uLight * 1.05 + uSunColor * 0.22;
    a = s * 0.55 * (1.0 - vAge) * smoothstep(0.0, 0.12, vAge);
  } else if (vKind < 2.5) {
    float s = smoothstep(1.0, 0.1, r + lump(vUv) * 0.5 * (1.0 - r * 0.5) + 0.08) * smoothstep(1.0, 0.7, r);
    c = (uLight * 0.62 + uSunColor * 0.18) * (0.75 + 0.35 * vUv.y);
    a = s * 0.6 * (1.0 - vAge) * smoothstep(0.0, 0.08, vAge);
  } else if (vKind < 3.5) {
    float rim = smoothstep(0.6, 0.92, r) * smoothstep(1.0, 0.94, r);
    float glint = smoothstep(0.22, 0.06, length(vUv - vec2(-0.38, 0.42)));
    c = uLight + uSunColor * glint;
    a = (rim * 0.75 + glint + 0.06) * smoothstep(1.0, 0.9, vAge);
  } else {
    c = mix(vec3(3.0, 1.9, 0.7), vec3(2.0, 0.5, 0.1), vAge);
    a = smoothstep(1.0, 0.1, r) * (1.0 - vAge);
  }
  if (a < 0.01) discard;
  gl_FragColor = vec4(c, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class Spray {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly at: THREE.InstancedBufferAttribute;
  private readonly go: THREE.InstancedBufferAttribute;
  /** x y z, vx vy vz, size, grow, age, life, fall, kind */
  private readonly p: Float32Array;
  private next = 0;
  private live = 0;

  constructor(readonly most: number) {
    this.p = new Float32Array(most * 12);
    for (let i = 0; i < most; i++) this.p[i * 12 + 8] = 1e9;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
    );
    g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4);
    this.go = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4);
    this.at.setUsage(THREE.DynamicDrawUsage);
    this.go.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("aAt", this.at);
    g.setAttribute("aGo", this.go);
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: {
          uLight: { value: new THREE.Color(0.8, 0.85, 0.88) },
          uSunColor: { value: new THREE.Color(1, 1, 1) },
        },
        transparent: true,
        depthWrite: false,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
  }

  light(ambient: THREE.Color, sun: THREE.Color) {
    const u = this.mesh.material.uniforms;
    u.uLight.value.copy(ambient).multiplyScalar(1.35);
    u.uSunColor.value.copy(sun).multiplyScalar(0.35);
  }

  add(
    kind: Bit,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    life: number,
    grow = 0,
  ) {
    const { p } = this;
    const i = this.next * 12;
    this.next = (this.next + 1) % this.most;
    p[i] = x;
    p[i + 1] = y;
    p[i + 2] = z;
    p[i + 3] = vx;
    p[i + 4] = vy;
    p[i + 5] = vz;
    p[i + 6] = size;
    p[i + 7] = grow;
    p[i + 8] = 0;
    p[i + 9] = life;
    p[i + 10] =
      kind === "drop" || kind === "spark"
        ? 10
        : kind === "bubble"
          ? -2
          : kind === "smoke"
            ? -0.5
            : 1.4;
    p[i + 11] = KIND[kind];
  }

  /** A crown of drops thrown up, `size` about 0 to 1. `push` leans it. */
  splash(x: number, y: number, z: number, size: number, vx = 0, vz = 0) {
    const n = Math.round(5 + size * 22 * (this.most / 420));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const out = (0.4 + Math.random() * 1.5) * (0.6 + size);
      this.add(
        "drop",
        x + Math.cos(a) * 0.25 * size,
        y,
        z + Math.sin(a) * 0.25 * size,
        Math.cos(a) * out + vx * (0.5 + Math.random() * 0.6),
        (1.6 + Math.random() * 3.2) * (0.55 + size * 0.75),
        Math.sin(a) * out + vz * (0.5 + Math.random() * 0.6),
        0.022 + Math.random() * 0.05 * (0.6 + size),
        0.5 + Math.random() * 0.7,
      );
    }
    for (let i = 0; i < size * 5; i++)
      this.add(
        "mist",
        x + (Math.random() - 0.5) * size,
        y + 0.1,
        z + (Math.random() - 0.5) * size,
        vx * 0.4 + (Math.random() - 0.5),
        0.8 + Math.random() * 1.4 * size,
        vz * 0.4 + (Math.random() - 0.5),
        0.18 + size * 0.22,
        0.7 + Math.random() * 0.5,
        0.9 * size,
      );
  }

  puff(x: number, y: number, z: number, dx: number, dy: number, dz: number, size: number) {
    for (let i = 0; i < 4 + size * 5; i++) {
      const v = 0.6 + Math.random() * 2.4;
      this.add(
        "smoke",
        x,
        y,
        z,
        dx * v + (Math.random() - 0.5) * 0.6,
        dy * v + Math.random() * 0.4,
        dz * v + (Math.random() - 0.5) * 0.6,
        0.08 + 0.1 * size,
        0.7 + Math.random() * 0.8,
        0.5 * size,
      );
    }
  }

  bubbles(x: number, y: number, z: number, n: number, wide: number) {
    for (let i = 0; i < n; i++)
      this.add(
        "bubble",
        x + (Math.random() - 0.5) * wide,
        y,
        z + (Math.random() - 0.5) * wide,
        (Math.random() - 0.5) * 0.5,
        0.2 + Math.random() * 0.6,
        (Math.random() - 0.5) * 0.5,
        0.04 + Math.random() * 0.11,
        0.4 + Math.random() * 0.9,
      );
  }

  sparks(x: number, y: number, z: number, n: number) {
    for (let i = 0; i < n; i++)
      this.add(
        "spark",
        x,
        y,
        z,
        (Math.random() - 0.5) * 3,
        0.5 + Math.random() * 2,
        (Math.random() - 0.5) * 3,
        0.02 + Math.random() * 0.02,
        0.2 + Math.random() * 0.25,
      );
  }

  update(dt: number, camera: THREE.Camera) {
    const { p } = this;
    const at = this.at.array as Float32Array;
    const go = this.go.array as Float32Array;
    const e = camera.matrixWorldInverse.elements;
    let n = 0;
    for (let q = 0; q < this.most; q++) {
      const i = q * 12;
      if (p[i + 8] >= p[i + 9]) continue;
      p[i + 8] += dt;
      if (p[i + 8] >= p[i + 9]) continue;
      p[i + 4] -= p[i + 10] * dt;
      if (p[i + 11] === 1 || p[i + 11] === 2) {
        const k = 1 - dt * 2.2;
        p[i + 3] *= k;
        p[i + 4] *= k;
        p[i + 5] *= k;
      }
      p[i] += p[i + 3] * dt;
      p[i + 1] += p[i + 4] * dt;
      p[i + 2] += p[i + 5] * dt;
      p[i + 6] += p[i + 7] * dt;
      const o = n * 4;
      at[o] = p[i];
      at[o + 1] = p[i + 1];
      at[o + 2] = p[i + 2];
      at[o + 3] = p[i + 6];
      go[o] = e[0] * p[i + 3] + e[4] * p[i + 4] + e[8] * p[i + 5];
      go[o + 1] = e[1] * p[i + 3] + e[5] * p[i + 4] + e[9] * p[i + 5];
      go[o + 2] = p[i + 8] / p[i + 9];
      go[o + 3] = p[i + 11];
      n++;
    }
    this.live = n;
    this.mesh.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    if (n) {
      this.at.clearUpdateRanges();
      this.at.addUpdateRange(0, n * 4);
      this.go.clearUpdateRanges();
      this.go.addUpdateRange(0, n * 4);
      this.at.needsUpdate = true;
      this.go.needsUpdate = true;
    }
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/** Little dials over ships: how much water is in, and a fuse burning down. */
const DIAL_VERTEX = /* glsl */ `
attribute vec4 aAt; // place, size
attribute vec3 aSay; // water in, fuse left (0 none), side
varying vec2 vUv;
varying vec3 vSay;
void main() {
  vUv = uv * 2.0 - 1.0;
  vSay = aSay;
  vec4 p = projectionMatrix * viewMatrix * vec4(aAt.xyz, 1.0);
  // Same size on the screen wherever it is, so it can be read on a phone.
  vec2 s = vec2(projectionMatrix[0][0], projectionMatrix[1][1]) * aAt.w;
  p.xy += position.xy * s * mix(p.w, 9.0, 0.35) * 0.055;
  p.z -= 0.02 * p.w;
  gl_Position = p;
}
`;
const DIAL_FRAGMENT = /* glsl */ `
#include <common>
varying vec2 vUv;
varying vec3 vSay;
void main() {
  float r = length(vUv);
  if (r > 1.0) discard;
  float soft = fwidth(r) * 1.5;
  vec3 ink = vec3(0.05, 0.07, 0.09);
  vec3 c = ink;
  float a = 0.82;
  if (vSay.y > 0.0) {
    // A fuse: a bright ring that shortens, round an exclamation mark.
    float turn = atan(vUv.x, vUv.y) / PI2 + 0.5;
    float ring = smoothstep(0.62, 0.62 + soft, r) * smoothstep(0.94, 0.94 - soft, r);
    c = mix(c, turn < vSay.y ? vec3(1.0, 0.52, 0.12) : vec3(0.24, 0.2, 0.18), ring);
    float bar = step(abs(vUv.x), 0.09) * step(-0.12, vUv.y) * step(vUv.y, 0.44) + step(length(vUv - vec2(0.0, -0.32)), 0.11);
    c = mix(c, vec3(1.0, 0.93, 0.8), min(bar, 1.0));
  } else {
    // A porthole filling with water.
    vec3 metal = vSay.z > 0.5 ? vec3(0.95, 0.78, 0.36) : vec3(0.72, 0.72, 0.72);
    float glass = smoothstep(0.72, 0.72 - soft, r);
    float top = -0.72 + 1.44 * vSay.x + 0.05 * sin(vUv.x * 7.0);
    vec3 wet = mix(vec3(0.16, 0.5, 0.72), vec3(0.85, 0.24, 0.14), smoothstep(0.55, 0.85, vSay.x));
    c = mix(metal, mix(ink, wet, smoothstep(top + soft, top - soft, vUv.y)), glass);
    a = 0.95;
  }
  gl_FragColor = vec4(c, a * smoothstep(1.0, 1.0 - soft, r));
}
`;

export class Dials {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly at: THREE.InstancedBufferAttribute;
  private readonly say: THREE.InstancedBufferAttribute;
  private n = 0;

  constructor(private readonly most = 28) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
    );
    g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4);
    this.say = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3);
    g.setAttribute("aAt", this.at);
    g.setAttribute("aSay", this.say);
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        vertexShader: DIAL_VERTEX,
        fragmentShader: DIAL_FRAGMENT,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 12;
  }

  begin() {
    this.n = 0;
  }
  put(x: number, y: number, z: number, size: number, water: number, fuse: number, ours: boolean) {
    if (this.n >= this.most) return;
    this.at.setXYZW(this.n, x, y, z, size);
    this.say.setXYZ(this.n, water, fuse, ours ? 1 : 0);
    this.n++;
  }
  end() {
    this.mesh.geometry.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    this.at.needsUpdate = true;
    this.say.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
