/**
 * The clouds. Each is a body of soft blobs (chest, belly, rump, head, legs of
 * mist) marched through at low resolution: sunlight dies inside it, comes out
 * bright round the edges, and the blobs move like an animal's body. The slower
 * phones get the same bodies as lit puffs instead (`puffs.ts`).
 */
import type { Cloud } from "@khelghar/skyherd";
import * as THREE from "three";
import { LIGHT } from "./glsl";

export const BLOBS = 11;

const VERT = /* glsl */ `
uniform vec3 uAt;
uniform vec3 uBox;
varying vec3 vWorld;
void main() {
  vec3 p = uAt + position * uBox;
  vWorld = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`;

const FRAG = /* glsl */ `
precision highp float;
precision highp sampler3D;
${LIGHT}
uniform vec3 uAt, uBox;
uniform vec4 uBlob[${BLOBS}];
uniform vec4 uBody; // radius, dark, charge, density
uniform vec4 uTint; // rgb, snow
uniform vec4 uMood; // pour, ruffle, seed, eaten
uniform sampler3D uNoise;
uniform sampler2D uDepth;
uniform vec4 uScreen; // 1/w, 1/h, near, far
uniform float uFrame;
varying vec3 vWorld;

float body(vec3 p) {
  float d = 1e5;
  float k = uBody.x * .34;
  for (int i = 0; i < ${BLOBS}; i++) {
    vec4 b = uBlob[i];
    vec3 q = p - b.xyz;
    q.y *= q.y < 0. ? 1.3 : 1.;
    float e = length(q) - b.w;
    float h = max(k - abs(d - e), 0.) / k;
    d = min(d, e) - h * h * k * .25;
  }
  return d;
}

/** How thick it is here: 0 outside, 1 well inside. */
float thick(vec3 p, float d, float far) {
  vec3 q = p / uBody.x;
  float roll = uTime * (.05 + uMood.y * .22);
  vec3 a = texture(uNoise, q * .23 + vec3(uMood.z, -roll * .5, roll)).rgb;
  // Big billows, then small ones that eat into the edge.
  float bump = (a.r - .46) * .62 + (a.g - .5) * .2;
  if (far < .5) {
    vec3 b = texture(uNoise, q * .92 + vec3(0., -roll, uMood.z)).rgb;
    bump += (b.r - .5) * .22 + (b.g - .5) * .16;
  }
  // Ragged below, like rain trailing.
  float under = smoothstep(.1, -.7, q.y);
  float s = -d / uBody.x + bump * (1. + under * .35);
  return smoothstep(-.02, .17 + under * .16, s);
}

void main() {
  vec3 ro = cameraPosition;
  vec3 rd = normalize(vWorld - ro);
  // Where the view goes in and out of the box.
  vec3 inv = 1. / rd;
  vec3 a = (uAt - uBox - ro) * inv, b = (uAt + uBox - ro) * inv;
  vec3 lo = min(a, b), hi = max(a, b);
  float t0 = max(max(max(lo.x, lo.y), lo.z), 0.);
  float t1 = min(min(hi.x, hi.y), hi.z);
  vec2 uv = gl_FragCoord.xy * uScreen.xy;
  float z = texture2D(uDepth, uv).r;
  float ndc = z * 2. - 1.;
  float depth = 2. * uScreen.z * uScreen.w / (uScreen.w + uScreen.z - ndc * (uScreen.w - uScreen.z));
  float along = dot(rd, -vec3(viewMatrix[0].z, viewMatrix[1].z, viewMatrix[2].z));
  t1 = min(t1, depth / max(along, .001));
  if (t1 <= t0) discard;

  float R = uBody.x;
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uFrame, vec2(.06711056, .00583715))));
  float far = step(R * 26., t0);
  float mu = dot(rd, uSun);
  // Bright forward for the lit rim, a little back.
  float g1 = .72, g2 = -.2;
  float phase = .62 * (1. - g1 * g1) / pow(1. + g1 * g1 - 2. * g1 * mu, 1.5)
              + .38 * (1. - g2 * g2) / pow(1. + g2 * g2 - 2. * g2 * mu, 1.5);
  phase = mix(1., phase, .55);

  vec3 sky = skyLight(vec3(0., 1., 0.));
  vec3 low = skyLight(vec3(0., -1., 0.));
  float sigma = uBody.w / R;
  float seen = 1.;
  vec3 sum = vec3(0.);
  float t = t0;
  float mid = 0., weight = 0.;
  float least = (t1 - t0) / float(STEPS);
  t += min(least, R * .12) * jit;
  for (int i = 0; i < STEPS * 2; i++) {
    if (t >= t1 || seen < .02) break;
    vec3 p = ro + rd * t - uAt;
    float d = body(p);
    // Skip empty air by the distance to the body.
    if (d > R * .42) { t += max(d - R * .36, R * .06); continue; }
    float den = thick(p, d, far);
    float dt = R * STRIDE * (1. + .9 * step(den, .001));
    if (den > .001) {
      // How much cloud the sunlight came through to get here.
      float way = 0.;
      float s1 = body(p + uSun * R * .18), s2 = body(p + uSun * R * .5), s3 = body(p + uSun * R * 1.05);
      way = (clamp(-s1 / R + .05, 0., .5) * .3 + clamp(-s2 / R + .03, 0., .6) * .45 + clamp(-s3 / R, 0., .7) * .6);
      // The billow next door, towards the sun, throws its own small shadow.
      vec3 near = p + uSun * R * .10;
      way += thick(near, s1 + (d - s1) * .45, 1.) * .085 + den * .02;
      float tau = way * uBody.w * (.62 + uBody.y * .7);
      // Light scattered many times goes deeper than light scattered once.
      float direct = exp(-tau * 1.6) * phase + .30 * exp(-tau * .5) + .07 * exp(-tau * .16);
      float edge = 1. - exp(-den * 3.5);
      float open = clamp(.32 + .68 * exp(d / R * 1.9), 0., 1.);
      float up = smoothstep(-.9, .8, p.y / R);
      vec3 light = uSunColour * direct * .20 * mix(.6, 1., edge)
                 + mix(low, sky, up) * open * (.34 + .22 * up);
      vec3 body_ = mix(vec3(1.), uTint.rgb, .55 + .45 * (1. - up));
      vec3 c = light * body_;
      // Snow glitters; thunder glows from within.
      vec3 at = p + uAt;
      c += uTint.w * uSunColour * .5 * step(.985, fract(sin(dot(floor(at * 2.2), vec3(12.9, 78.2, 37.7))) * 43758.5)) * direct;
      float vein = smoothstep(.62, .2, length(p / R - vec3(sin(uTime * 2.3) * .4, -.1, cos(uTime * 1.7) * .4)));
      c += vec3(.62, .74, 1.) * uBody.z * vein * (1.2 + .8 * sin(uTime * 23. + uMood.z * 9.));
      vec3 fl = uFlash.xyz - at;
      c += vec3(.72, .82, 1.) * uFlash.w * 7000. / (dot(fl, fl) + 900.);
      float take = 1. - exp(-den * sigma * dt);
      sum += seen * take * c;
      mid += seen * take * t;
      weight += seen * take;
      seen *= 1. - take;
    }
    t += dt;
  }
  float alpha = 1. - seen;
  if (alpha < .004) discard;
  vec3 at = ro + rd * (mid / max(weight, .0001));
  vec3 c = throughAir(sum / max(alpha, .001), at);
  gl_FragColor = vec4(c * alpha, alpha);
}`;

export interface Marching {
  steps: number;
  stride: number;
}

/** A cloud's body, in metres round its middle, worked out from how it moves. */
export class Shape {
  readonly blobs = Array.from({ length: BLOBS }, () => new THREE.Vector4());
  readonly box = new THREE.Vector3();
  private gait = 0;
  private stretch = 0;
  private head = 0;
  private nod = 0;
  private yaw = 0;
  private lean = 0;
  private born = false;

  update(c: Cloud, dt: number, look: number | null) {
    const R = c.r;
    if (!this.born) {
      this.born = true;
      this.yaw = c.yaw;
      this.gait = c.beat * 9;
    }
    const v = Math.hypot(c.vx, c.vz);
    const go = Math.min(1, v / 16);
    this.gait += dt * (0.9 + v * 0.23) * (c.kind === "grey" ? 0.75 : 1.1);
    const k = 1 - Math.exp(-dt / 0.35);
    this.stretch += (go - this.stretch) * k;
    let d = c.yaw - this.yaw;
    d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
    this.yaw += d * (1 - Math.exp(-dt / 0.25));
    this.lean += (d - this.lean) * k;
    // Head turned to whatever it is minding.
    let h = look === null ? Math.sin(this.gait * 0.31 + c.beat * 20) * 0.5 : look - this.yaw;
    h -= Math.round(h / (Math.PI * 2)) * Math.PI * 2;
    h = Math.max(-1.25, Math.min(1.25, h));
    this.head += (h - this.head) * (1 - Math.exp(-dt / 0.28));
    const down =
      c.drink > 0.1
        ? c.drink
        : (1 - go) * (1 - c.fear) * 0.45 * (0.5 + 0.5 * Math.sin(this.gait * 0.17 + c.beat * 30));
    this.nod += (down - this.nod) * (1 - Math.exp(-dt / 0.6));

    const s = Math.sin(this.yaw);
    const o = -Math.cos(this.yaw);
    const scared = c.fear;
    const hop = Math.sin(this.gait * 2);
    const long = 1 + this.stretch * 0.3 - scared * (1 - go) * 0.14;
    const old = c.kind === "grey" || c.kind === "thunder" ? 1 : 0;
    const baby = c.kind === "lamb" ? 1 : 0;
    let i = 0;
    let far = 0;
    let top = 0;
    let deep = 0;
    // f forward, y up, w to the right, r radius; all in body radii.
    const put = (f: number, y: number, w: number, r: number) => {
      const b = this.blobs[i++];
      const x = (s * f - o * w) * R;
      const z = (o * f + s * w) * R;
      b.set(x, y * R, z, r * R);
      far = Math.max(far, Math.abs(x) + r * R, Math.abs(z) + r * R);
      top = Math.max(top, y * R + r * R);
      deep = Math.max(deep, r * R - y * R);
    };
    const roll = hop * 0.05 * go;
    // Shoulders, belly, rump, and the hump of an old one.
    put(0.36 * long, 0.1 + roll, 0, 0.6 + old * 0.06);
    put(-0.04, -0.02 - roll, 0.02, 0.62);
    put(-0.5 * long, 0.04 - roll * 1.2, 0, 0.55 - old * 0.04);
    put(0.1 * long, 0.36 + old * 0.08, 0, 0.42 + old * 0.1);
    // Head, on a short neck, out in front.
    const hs = Math.sin(this.head);
    const hc = Math.cos(this.head);
    const hy = 0.4 - this.nod * 0.85 + roll * 1.4 + scared * 0.14;
    const reach = 0.42 + baby * 0.02;
    put(0.72 * long + hc * reach * 0.5, hy * 0.7 + 0.03, hs * reach * 0.6, 0.31 + baby * 0.03);
    put(0.78 * long + hc * reach, hy, hs * reach, 0.25 + baby * 0.05);
    // Ears that prick when it is afraid; the leader's and the old one's curl like horns.
    const horn = c.leads || old ? 1 : 0;
    for (const e of [-1, 1]) {
      const ef = 0.72 * long + hc * (reach - 0.14 - horn * 0.05) - hs * e * 0.17;
      const ew = hs * (reach - 0.14) + hc * e * (0.18 + horn * 0.05);
      put(ef, hy + 0.17 + scared * 0.09 - this.nod * 0.05, ew, 0.09 + horn * 0.05);
    }
    // Legs of mist, trotting in pairs, and a tail.
    const step = Math.sin(this.gait) * 0.26 * (0.25 + go);
    const drop = -0.58 - 0.05 * go;
    put(0.4 * long + step, drop, 0.02, 0.23);
    put(-0.48 * long - step, drop + 0.03, 0, 0.22);
    put(-0.98 * long, 0.18 + Math.sin(this.gait * 1.3) * 0.1, -this.lean * 0.5, 0.18);
    const pad = R * 0.3;
    this.box.set(far + pad, Math.max(top, deep) + pad, far + pad);
  }
}

const white = new THREE.Color();
const TINTS = {
  lamb: new THREE.Color("#ffffff"),
  fleece: new THREE.Color("#f3f4f8"),
  grey: new THREE.Color("#a9aeba"),
  thunder: new THREE.Color("#686e80"),
};
const DUSTY = new THREE.Color("#cfa873");

export class CloudView {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly shape = new Shape();

  constructor(box: THREE.BufferGeometry, base: THREE.ShaderMaterial) {
    const m = base.clone();
    // Shared by all: light, noise, screen. Its own: body and mood.
    for (const k of Object.keys(base.uniforms)) if (!OWN.has(k)) m.uniforms[k] = base.uniforms[k];
    this.mesh = new THREE.Mesh(box, m);
    this.mesh.frustumCulled = false;
  }

  update(c: Cloud, x: number, y: number, z: number, dt: number, look: number | null) {
    this.shape.update(c, dt, look);
    const u = this.mesh.material.uniforms;
    u.uAt.value.set(x, y, z);
    u.uBox.value.copy(this.shape.box);
    for (let i = 0; i < BLOBS; i++) u.uBlob.value[i].copy(this.shape.blobs[i]);
    const dark =
      c.kind === "thunder" ? 1 : c.kind === "grey" ? 0.55 : Math.min(0.35, c.water * 0.06);
    const thin = 0.35 + 0.65 * Math.min(1, c.water / 0.9);
    u.uBody.value.set(c.r, dark, Math.max(0, c.charge - 0.25), (13 + dark * 9) * thin);
    white.copy(TINTS[c.kind]).lerp(DUSTY, c.dust * 0.75);
    u.uTint.value.set(white.r, white.g, white.b, c.cold);
    u.uMood.value.set(Math.min(1, c.pour), c.fear, (c.id * 0.37) % 1, c.swallowed);
  }

  dispose() {
    this.mesh.material.dispose();
  }
}

const OWN = new Set(["uAt", "uBox", "uBlob", "uBody", "uTint", "uMood"]);

export function cloudMaterial(light: object, noise: THREE.Data3DTexture, how: Marching) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG.replace(/STEPS/g, String(how.steps)).replace(
      /STRIDE/g,
      how.stride.toFixed(3),
    ),
    uniforms: {
      ...light,
      uAt: { value: new THREE.Vector3() },
      uBox: { value: new THREE.Vector3(1, 1, 1) },
      uBlob: { value: Array.from({ length: BLOBS }, () => new THREE.Vector4()) },
      uBody: { value: new THREE.Vector4(10, 0, 0, 14) },
      uTint: { value: new THREE.Vector4(1, 1, 1, 0) },
      uMood: { value: new THREE.Vector4() },
      uNoise: { value: noise },
      uDepth: { value: null },
      uScreen: { value: new THREE.Vector4(1, 1, 1, 1000) },
      uFrame: { value: 0 },
    },
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
}
