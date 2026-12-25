/** The sea, the gutter, and everything wet: one shader at two scales. */
import { ground } from "@khelghar/big-little";
import * as THREE from "three";
import type { Mood } from "./look";

/** Depth of the seabed under the bay, for colour and surf. */
function depths(): THREE.DataTexture {
  const n = 128;
  const data = new Uint8Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = -100 + (i + 0.5) * (210 / n);
      const z = -30 + (j + 0.5) * (140 / n);
      let y = ground(x, z);
      if (x > 44 && x < 50 && z > 30 && z < 68) y = 1;
      if (x > 12 && x < 50 && z > 62 && z < 68) y = 1;
      if (y > 0.9 && z > 28 && z < 30) y = 1;
      data[j * n + i] = Math.min(255, Math.max(0, (-y / 4) * 255));
    }
  const t = new THREE.DataTexture(data, n, n, THREE.RedFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export interface Water {
  mesh: THREE.Mesh;
  set(mood: Mood, env: THREE.Texture | null, wind: number): void;
  tick(t: number, x: number, y: number, z: number): void;
  dispose(): void;
}

const VERT = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
varying vec3 vPos;
uniform float uTime, uSwell;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  w.y += uSwell * (sin(w.x * 0.21 + uTime * 0.8) + sin(w.z * 0.27 - uTime * 0.65 + w.x * 0.05)) * smoothstep(140.0, 60.0, length(w.xz));
  vPos = w.xyz;
  vec4 mvPosition = viewMatrix * w;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
varying vec3 vPos;
uniform float uTime, uScale, uWind, uGutter, uNight;
uniform vec3 uDeep, uShallow, uSun, uSunColour, uSky;
uniform vec2 uFlow;
uniform vec4 uRing[6];
uniform sampler2D uDepth;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec2 slope(vec2 p, float t) {
  vec2 s = vec2(0.0);
  float a = 1.0, f = 1.0;
  for (int i = 0; i < 4; i++) {
    float ang = float(i) * 2.1 + 0.6;
    vec2 d = vec2(cos(ang), sin(ang));
    float n = noise(p * f * 0.9 + d * t * (0.6 + 0.25 * float(i)));
    float ph = dot(p, d) * f * 1.7 + t * (1.0 + 0.5 * float(i)) + n * 4.0;
    s += d * cos(ph) * a;
    a *= 0.62;
    f *= 1.9;
  }
  return s;
}
void main() {
  vec3 V = normalize(cameraPosition - vPos);
  float dist = length(cameraPosition - vPos);
  vec2 p = (vPos.xz - uFlow * uTime) * uScale;
  float calm = exp(-dist * uScale * 0.011);
  vec2 s = slope(p, uTime * (uGutter > 0.5 ? 1.6 : 1.0)) * (0.055 + 0.05 * uWind) * (0.25 + 0.75 * calm);
  // Close to, a second set of ripples small enough for someone small.
  float close = smoothstep(9.0, 1.0, dist * (uGutter > 0.5 ? 0.0 : 1.0)) * (1.0 - uGutter);
  if (close > 0.01) s += slope(vPos.xz * 7.0, uTime * 1.7) * 0.05 * close;
  float foam = 0.0;
  for (int i = 0; i < 6; i++) {
    vec4 r = uRing[i];
    if (r.w <= 0.0) continue;
    float d = distance(vPos.xz, r.xy);
    float w = r.z * 0.22 + 1e-4;
    float k = exp(-pow((d - r.z) / w, 2.0)) * r.w;
    s += normalize(vPos.xz - r.xy + 1e-5) * k * 0.5 * cos((d - r.z) / w * 3.0);
    foam += k * 0.55 * noise(vPos.xz * 6.0 / max(r.z, 0.05) + uTime);
  }
  vec3 N = normalize(vec3(-s.x, 1.0, -s.y));
  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  vec3 sky = mix(uSky, uSky * vec3(0.62, 0.78, 1.0) * 1.08, smoothstep(0.0, 0.6, R.y));
  float sun = pow(max(dot(R, uSun), 0.0), 220.0) * 3.2 + pow(max(dot(R, uSun), 0.0), 24.0) * 0.16;
  float deep = uGutter > 0.5 ? 0.12 : texture2D(uDepth, (vPos.xz - vec2(-100.0, -30.0)) / vec2(210.0, 140.0)).r * 4.0;
  vec3 body = mix(uShallow, uDeep, 1.0 - exp(-deep * 0.75));
  body *= 0.55 + 0.45 * max(uSun.y, 0.0) + 0.12 * s.x;
  vec3 c = mix(body, sky, clamp(fres, 0.0, 1.0)) + uSunColour * sun;
  if (uGutter < 0.5) {
    // Surf where it shoals.
    float edge = deep + 0.12 * sin(uTime * 0.7 + vPos.x * 0.15) + 0.2 * (noise(vPos.xz * 0.9 + uTime * 0.25) - 0.5);
    foam += smoothstep(0.42, 0.05, edge) * smoothstep(0.35, 0.75, noise(vPos.xz * 2.6 - uTime * 0.3) + 0.25 * noise(vPos.xz * 9.0));
    foam += smoothstep(0.78, 0.95, noise(p * 0.35 + uTime * 0.12) * (0.7 + 0.4 * uWind)) * 0.35 * uWind;
  } else {
    float bank = min(vPos.z - 10.0, 10.36 - vPos.z);
    foam += smoothstep(0.03, 0.0, bank) * smoothstep(0.45, 0.8, noise(p * 1.4)) * 0.7;
    foam += smoothstep(0.72, 0.9, noise(vec2(p.x * 0.5, p.y * 2.4))) * 0.3;
  }
  c = mix(c, vec3(0.93, 0.95, 0.95) * (0.35 + 0.75 * (1.0 - uNight)), clamp(foam, 0.0, 0.92));
  float a = uGutter > 0.5 ? clamp(0.34 + fres + foam, 0.0, 0.95) : clamp(0.42 + deep * 0.9 + fres * 0.7 + foam, 0.0, 0.985);
  gl_FragColor = vec4(c, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export class Waters {
  readonly sea: THREE.Mesh;
  readonly gutter: THREE.Mesh;
  private mats: THREE.ShaderMaterial[] = [];
  private depth = depths();
  /** Rings spreading from splashes: x, z, radius, strength. */
  private rings = Array.from({ length: 6 }, () => new THREE.Vector4());
  private grow = new Float32Array(6);
  private next = 0;

  constructor() {
    const make = (gutter: number, scale: number, flow: THREE.Vector2) => {
      const m = new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        transparent: true,
        depthWrite: false,
        fog: true,
        uniforms: THREE.UniformsUtils.merge([
          THREE.UniformsLib.fog,
          {
            uTime: { value: 0 },
            uScale: { value: scale },
            uWind: { value: 0.4 },
            uGutter: { value: gutter },
            uNight: { value: 0 },
            uSwell: { value: gutter ? 0 : 0.035 },
            uDeep: { value: new THREE.Color() },
            uShallow: { value: new THREE.Color() },
            uSun: { value: new THREE.Vector3(0, 1, 0) },
            uSunColour: { value: new THREE.Color() },
            uSky: { value: new THREE.Color() },
            uFlow: { value: flow },
          },
        ]),
      });
      m.uniforms.uDepth = { value: this.depth };
      m.uniforms.uRing = { value: this.rings };
      this.mats.push(m);
      return m;
    };
    const far = new THREE.PlaneGeometry(1500, 900, 1, 1)
      .rotateX(-Math.PI / 2)
      .translate(0, -0.06, 470);
    const near = new THREE.PlaneGeometry(210, 132, 70, 44)
      .rotateX(-Math.PI / 2)
      .translate(5, 0, 36);
    this.sea = new THREE.Mesh(near, make(0, 0.62, new THREE.Vector2(0.12, 0.05)));
    const rest = new THREE.Mesh(far, this.sea.material);
    rest.position.y = -0.02;
    this.sea.add(rest);
    // Two reaches of the gutter: before the dam, and beyond it.
    const strip = (x0: number, x1: number, y: number) =>
      new THREE.PlaneGeometry(x1 - x0, 0.36, Math.ceil((x1 - x0) * 3), 2)
        .rotateX(-Math.PI / 2)
        .translate((x0 + x1) / 2, y, 10.18);
    this.gutter = new THREE.Mesh(
      strip(-39.62, -23.6, 1.036),
      make(1, 26, new THREE.Vector2(-0.5, 0)),
    );
    this.gutter.add(new THREE.Mesh(strip(-23.6, -19.4, 1.045), this.gutter.material));
    this.gutter.add(new THREE.Mesh(strip(-19.4, -14.3, 1.036), this.gutter.material));
    this.sea.renderOrder = 2;
    this.gutter.renderOrder = 2;
  }

  set(mood: Mood, windy: boolean) {
    for (const m of this.mats) {
      const u = m.uniforms;
      u.uDeep.value.set(mood.sea[0]);
      u.uShallow.value.set(mood.sea[1]);
      u.uSun.value.set(...mood.sun).normalize();
      u.uSunColour.value.set(mood.colour).multiplyScalar(mood.power * 0.3);
      u.uSky.value.set(mood.haze).multiplyScalar(1.05);
      u.uWind.value = windy ? 1 : 0.35;
      u.uNight.value = mood.sky === "night" ? 0.8 : 0;
    }
  }

  ring(x: number, z: number, size: number, power: number) {
    const i = this.next++ % 6;
    this.rings[i].set(x, z, size * 0.25, Math.min(1, power));
    this.grow[i] = size;
  }

  tick(t: number, dt: number) {
    for (const m of this.mats) m.uniforms.uTime.value = t;
    for (let i = 0; i < 6; i++) {
      const r = this.rings[i];
      if (r.w <= 0) continue;
      r.z += this.grow[i] * dt * 2.2;
      r.w -= dt * 0.9;
    }
  }

  dispose() {
    this.sea.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.gutter.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    for (const m of this.mats) m.dispose();
    this.depth.dispose();
  }
}
