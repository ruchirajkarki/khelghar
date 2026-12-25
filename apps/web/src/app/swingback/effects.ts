/** Small things in the air: pollen, leaves shaken loose, spray, rain, streaks off fast hands. */
import * as THREE from "three";
import type { Air } from "./surfaces";

export type Burst = "leaves" | "spray" | "fluff" | "dirt" | "bark" | "spark" | "juice";
const KINDS: Record<
  Burst,
  {
    n: number;
    speed: number;
    up: number;
    fall: number;
    life: number;
    size: number;
    shape: number;
    colours: string[];
  }
> = {
  leaves: {
    n: 12,
    speed: 3.2,
    up: 1.5,
    fall: 3.2,
    life: 2.2,
    size: 0.34,
    shape: 1,
    colours: ["#6d8a2a", "#93a83c", "#4c6a1e", "#b59a35"],
  },
  spray: {
    n: 46,
    speed: 6.5,
    up: 8,
    fall: 15,
    life: 1.1,
    size: 0.2,
    shape: 0,
    colours: ["#e9f5f6", "#c7dfe3"],
  },
  fluff: {
    n: 22,
    speed: 3,
    up: 3.4,
    fall: 1.4,
    life: 2.4,
    size: 0.26,
    shape: 0,
    colours: ["#d9cfc4", "#b9a79a"],
  },
  dirt: {
    n: 26,
    speed: 5,
    up: 6.5,
    fall: 15,
    life: 0.95,
    size: 0.22,
    shape: 0,
    colours: ["#4a3826", "#6b5236", "#382a1c"],
  },
  bark: {
    n: 14,
    speed: 3.5,
    up: 2,
    fall: 13,
    life: 1.2,
    size: 0.18,
    shape: 1,
    colours: ["#8c7550", "#5e4a30", "#cbb890"],
  },
  spark: {
    n: 16,
    speed: 3.4,
    up: 2,
    fall: 1.2,
    life: 0.9,
    size: 0.17,
    shape: 2,
    colours: ["#ffd76a", "#fff0bd"],
  },
  juice: {
    n: 10,
    speed: 3,
    up: 2.6,
    fall: 11,
    life: 0.7,
    size: 0.15,
    shape: 0,
    colours: ["#c4374a", "#f0b3a0"],
  },
};
const MOST = 420;

const DOT = /* glsl */ `
varying vec3 vColour; varying float vFade; varying float vShape; varying float vSpin;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float c = cos(vSpin), s = sin(vSpin);
  p = mat2(c, -s, s, c) * p;
  float a;
  if (vShape > 1.5) a = exp(-dot(p, p) * 4.0);
  else if (vShape > 0.5) { float w = 0.42 * (1.0 - p.y * p.y); a = smoothstep(w, w - 0.12, abs(p.x)); }
  else a = smoothstep(1.0, 0.45, length(p)) * 0.8;
  if (a * vFade < 0.02) discard;
  gl_FragColor = vec4(vColour, a * vFade);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Effects {
  private geo = new THREE.BufferGeometry();
  private mat: THREE.ShaderMaterial;
  private next = 0;
  private time = { value: 0 };
  private motes: THREE.Points;
  private rain: THREE.LineSegments | null = null;
  private streaks: { mesh: THREE.Mesh; at: THREE.Vector3[] }[] = [];
  private ring: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private blob: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private group = new THREE.Group();
  private colour = new THREE.Color();

  constructor(
    parent: THREE.Object3D,
    air: Air,
    motes: number,
    rain: number,
    private glow: boolean,
  ) {
    const zero = (n: number) =>
      new THREE.BufferAttribute(new Float32Array(MOST * n), n).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute("position", zero(3));
    this.geo.setAttribute("aV", zero(4));
    this.geo.setAttribute("aBorn", zero(4));
    this.geo.setAttribute("aColour", zero(3));
    (this.geo.attributes.aBorn.array as Float32Array).fill(-99);
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: this.time, uPx: { value: 600 } },
      vertexShader: `
attribute vec4 aV; attribute vec4 aBorn; attribute vec3 aColour; uniform float uTime; uniform float uPx;
varying vec3 vColour; varying float vFade; varying float vShape; varying float vSpin;
void main() {
  float t = uTime - aBorn.x; float k = t / aBorn.y;
  vec3 p = position + aV.xyz * (1.0 - exp(-t * 1.6)) / 1.6 - vec3(0.0, 0.5 * aV.w * t * t, 0.0);
  p.x += sin(t * 3.0 + aBorn.x * 40.0) * 0.12 * step(0.5, aBorn.w);
  vColour = aColour; vShape = aBorn.w; vFade = (k < 0.0 || k > 1.0) ? 0.0 : 1.0 - k * k; vSpin = aV.x + t * 4.0;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = vFade <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
  gl_PointSize = min(uPx * aBorn.z / max(-mv.z, 0.5), 90.0);
}`,
      fragmentShader: DOT,
    });
    const bursts = new THREE.Points(this.geo, this.mat);
    bursts.frustumCulled = false;
    this.group.add(bursts);

    // Pollen (or, in the dark, sparks of light) drifting in a box that follows the eye.
    const at = new Float32Array(motes * 3);
    for (let i = 0; i < at.length; i++) at[i] = Math.random();
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(at, 3));
    this.motes = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: this.time,
          uPx: this.mat.uniforms.uPx,
          uWind: air.uWind,
          uSunHaze: air.uSunHaze,
          uLift: { value: 0 },
          uGlow: { value: glow ? 1 : 0 },
        },
        vertexShader: `
uniform float uTime; uniform float uPx; uniform vec4 uWind; uniform float uLift; uniform float uGlow; varying float vA; varying float vGlow;
void main() {
  vec3 box = vec3(46.0, 26.0, 46.0);
  vec3 p = position * box + vec3(sin(uTime * 0.4 + position.y * 30.0), 0.35 * uTime + uLift, cos(uTime * 0.3 + position.x * 30.0)) + uWind.xyz * uTime * 1.5;
  p = mod(p - cameraPosition, box) - box * 0.5 + cameraPosition;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float d = -mv.z;
  vGlow = uGlow;
  vA = smoothstep(1.0, 5.0, d) * smoothstep(24.0, 14.0, d) * (0.4 + 0.6 * sin(uTime * (1.0 + position.z * 2.0) + position.x * 60.0));
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uPx * (0.05 + 0.05 * position.y + uGlow * 0.05) / max(d, 0.5), 1.5, 26.0);
}`,
        fragmentShader: `
uniform vec3 uSunHaze; varying float vA; varying float vGlow;
void main() { vec2 p = gl_PointCoord * 2.0 - 1.0; float a = exp(-dot(p, p) * 4.5) * max(vA, 0.0);
  gl_FragColor = vec4(mix(uSunHaze * 0.75, vec3(0.25, 0.95, 0.75), vGlow), a * 0.75);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      }),
    );
    this.motes.frustumCulled = false;
    this.group.add(this.motes);

    if (rain) {
      const n = Math.round(motes * 6 * rain);
      const a = new Float32Array(n * 6);
      const e = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        const x = [Math.random(), Math.random(), Math.random()];
        a.set([...x, ...x], i * 6);
        e[i * 2 + 1] = 1;
      }
      const rg = new THREE.BufferGeometry();
      rg.setAttribute("position", new THREE.BufferAttribute(a, 3));
      rg.setAttribute("aEnd", new THREE.BufferAttribute(e, 1));
      this.rain = new THREE.LineSegments(
        rg,
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          uniforms: { uTime: this.time, uWind: air.uWind },
          vertexShader: `
attribute float aEnd; uniform float uTime; uniform vec4 uWind; varying float vA;
void main() {
  vec3 box = vec3(40.0, 30.0, 40.0);
  vec3 fall = vec3(uWind.x * 5.0, -34.0, uWind.z * 5.0);
  vec3 p = mod(position * box + fall * uTime - cameraPosition, box) - box * 0.5 + cameraPosition + fall * aEnd * 0.028;
  vA = (1.0 - aEnd * 0.8) * 0.32;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`,
          fragmentShader: `varying float vA; void main() { gl_FragColor = vec4(0.75, 0.83, 0.92, vA); }`,
        }),
      );
      this.rain.frustumCulled = false;
      this.group.add(this.rain);
    }

    // Air torn off the hands when it all flows.
    for (let k = 0; k < 2; k++) {
      const n = 22;
      const sg = new THREE.BufferGeometry();
      sg.setAttribute(
        "position",
        new THREE.BufferAttribute(new Float32Array(n * 6), 3).setUsage(THREE.DynamicDrawUsage),
      );
      const fade = new Float32Array(n * 2);
      const index: number[] = [];
      for (let i = 0; i < n; i++) {
        fade[i * 2] = fade[i * 2 + 1] = 1 - i / (n - 1);
        if (i < n - 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      }
      sg.setAttribute("aFade", new THREE.BufferAttribute(fade, 1));
      sg.setIndex(index);
      const mesh = new THREE.Mesh(
        sg,
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          uniforms: { uK: { value: 0 }, uTint: { value: new THREE.Color("#fff1cf") } },
          vertexShader: `attribute float aFade; varying float vF; void main() { vF = aFade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: `varying float vF; uniform float uK; uniform vec3 uTint; void main() { gl_FragColor = vec4(uTint, vF * vF * uK); }`,
        }),
      );
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.streaks.push({
        mesh,
        at: Array.from({ length: n }, () => new THREE.Vector3(0, -999, 0)),
      });
    }

    const quad = (frag: string, uniforms: Record<string, THREE.IUniform>, additive: boolean) =>
      new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          depthTest: !additive,
          blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
          uniforms,
          vertexShader: `varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: frag,
        }),
      );
    // Light gathering round the hold a hand is going for: a broken ring, so it reads without its colour.
    this.ring = quad(
      `varying vec2 vUv; uniform float uK; uniform float uTime; void main() { float r = length(vUv); float a = atan(vUv.y, vUv.x);
float ring = smoothstep(0.1, 0.0, abs(r - 0.78)) * (0.55 + 0.45 * smoothstep(-0.2, 0.4, sin(a * 3.0 + uTime * 3.0)));
float glow = exp(-r * r * 5.0) * 0.35; gl_FragColor = vec4(1.0, 0.87, 0.5, (ring + glow) * uK); }`,
      { uK: { value: 0 }, uTime: this.time },
      true,
    );
    this.ring.renderOrder = 8;
    this.blob = quad(
      `varying vec2 vUv; uniform float uK; void main() { gl_FragColor = vec4(0.02, 0.03, 0.01, smoothstep(1.0, 0.1, length(vUv)) * uK); }`,
      { uK: { value: 0 } },
      false,
    );
    this.blob.rotation.x = -Math.PI / 2;
    this.group.add(this.ring, this.blob);
    parent.add(this.group);
  }

  size(px: number) {
    this.mat.uniforms.uPx.value = px;
  }

  burst(
    kind: Burst,
    at: { x: number; y: number; z: number },
    along?: { x: number; y: number; z: number },
    more = 1,
  ) {
    const k = KINDS[kind];
    const a = this.geo.attributes;
    const n = Math.round(k.n * more);
    for (let i = 0; i < n; i++) {
      const j = this.next;
      this.next = (this.next + 1) % MOST;
      const t = Math.random() * 6.283;
      const r = Math.sqrt(Math.random());
      const sp = k.speed * (0.4 + Math.random() * 0.9);
      a.position.setXYZ(
        j,
        at.x + (Math.random() - 0.5) * 0.7,
        at.y + (Math.random() - 0.5) * 0.4,
        at.z + (Math.random() - 0.5) * 0.7,
      );
      a.aV.setXYZW(
        j,
        Math.cos(t) * r * sp + (along?.x ?? 0) * 0.35,
        k.up * (0.2 + Math.random()) + (along?.y ?? 0) * 0.2,
        Math.sin(t) * r * sp + (along?.z ?? 0) * 0.35,
        k.fall,
      );
      a.aBorn.setXYZW(
        j,
        this.time.value,
        k.life * (0.6 + Math.random() * 0.6),
        k.size * (0.6 + Math.random() * 0.8),
        k.shape,
      );
      this.colour.set(k.colours[i % k.colours.length]);
      a.aColour.setXYZ(j, this.colour.r, this.colour.g, this.colour.b);
    }
    for (const q of Object.values(a)) q.needsUpdate = true;
  }

  update(
    time: number,
    dt: number,
    eye: THREE.Camera,
    hands: THREE.Vector3[],
    flow: number,
    lift: number,
  ) {
    this.time.value = time;
    (this.motes.material as THREE.ShaderMaterial).uniforms.uLift.value += lift * dt;
    this.streaks.forEach((s, k) => {
      const m = s.mesh.material as THREE.ShaderMaterial;
      m.uniforms.uK.value += (flow * 0.4 - m.uniforms.uK.value) * Math.min(1, dt * 5);
      for (let i = s.at.length - 1; i > 0; i--) s.at[i].copy(s.at[i - 1]);
      s.at[0].copy(hands[k]);
      if (s.at[1].distanceToSquared(s.at[0]) > 80) for (const p of s.at) p.copy(hands[k]);
      s.mesh.visible = m.uniforms.uK.value > 0.02;
      if (!s.mesh.visible) return;
      const a = s.mesh.geometry.attributes.position;
      for (let i = 0; i < s.at.length; i++) {
        const p = s.at[i];
        const q = s.at[Math.min(i + 1, s.at.length - 1)];
        d.subVectors(p, q);
        c.subVectors(eye.position, p);
        d.cross(c)
          .normalize()
          .multiplyScalar(0.075 * (1 - i / s.at.length));
        a.setXYZ(i * 2, p.x + d.x, p.y + d.y, p.z + d.z);
        a.setXYZ(i * 2 + 1, p.x - d.x, p.y - d.y, p.z - d.z);
      }
      a.needsUpdate = true;
    });
  }

  aim(at: { x: number; y: number; z: number } | null, far: number, eye: THREE.Camera, dt: number) {
    const u = this.ring.material.uniforms.uK;
    u.value += ((at ? 0.95 : 0) - u.value) * Math.min(1, dt * 14);
    this.ring.visible = u.value > 0.02;
    if (!at) return;
    this.ring.position.set(at.x, at.y, at.z);
    this.ring.quaternion.copy(eye.quaternion);
    this.ring.scale.setScalar(1.5 + Math.min(4, far * 0.32));
  }

  shade(x: number, y: number, z: number, k: number) {
    this.blob.position.set(x, y, z);
    this.blob.scale.setScalar(3.4);
    this.blob.material.uniforms.uK.value = k;
    this.blob.visible = k > 0.02;
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      if (m.material) (m.material as THREE.Material).dispose();
    });
    this.group.removeFromParent();
    void this.glow;
  }
}
const d = new THREE.Vector3();
const c = new THREE.Vector3();
