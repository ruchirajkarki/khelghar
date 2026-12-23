/**
 * The one trick the whole game is drawn with: nothing is lit except by sound.
 * Every surface asks, for each sound still ringing, how far that sound had to
 * travel to get here (a small map per sound, made by the rules in
 * packages/echolight), and glows as the front goes by, then fades.
 */
import { FAR, SOUND_SPEED, type Sound, type SoundKind, STEP } from "@khelghar/echolight";
import * as THREE from "three";

/** Sounds that can be ringing at once, and the size of each one's map. */
const LAYERS = 12;
const SIZE = 88;

/** [colour, brightness, seconds the glow lingers] */
const VOICES: Record<SoundKind, [string, number, number]> = {
  chirp: ["#ffeccb", 1.15, 1.6],
  call: ["#ffe6bd", 1.35, 2.7],
  pup: ["#ffb49a", 1.0, 1.1],
  crystal: ["#ffc6b4", 1.25, 2.4],
  stone: ["#e8dcc8", 1.0, 1.3],
  splash: ["#bfe0dc", 0.95, 1.2],
  drip: ["#a9cfd0", 0.75, 1.3],
  bump: ["#d8c7ac", 0.7, 0.8],
  step: ["#f0764e", 0.5, 0.4],
  bubbles: ["#ff6a3c", 0.9, 0.7],
  hiss: ["#ff5a34", 1.1, 0.7],
};

const half = THREE.DataUtils.toHalfFloat;

/** What every echo-lit material shares. */
export class Echoes {
  readonly uniforms = {
    uTime: { value: 0 },
    uWave: { value: null as THREE.DataArrayTexture | null },
    /** x, y, when it started, reach (0: silent). */
    uSound: { value: Array.from({ length: LAYERS }, () => new THREE.Vector4()) },
    /** Map corner x, y, nothing, linger. */
    uMap: { value: Array.from({ length: LAYERS }, () => new THREE.Vector4()) },
    uVoice: { value: Array.from({ length: LAYERS }, () => new THREE.Vector3()) },
    uDetail: { value: null as THREE.DataTexture | null },
    /** The brightness aid: 0 is none. */
    uAid: { value: 0 },
    /** Scales how long echoes stay. */
    uLinger: { value: 1 },
    /** The bat, and how much it feels of the rock around it. */
    uBat: { value: new THREE.Vector4(0, 0, 0, 1) },
    /** Outside light at the way home: x, y, strength, size. */
    uHome: { value: new THREE.Vector4(0, 0, 0, 5) },
    uDawn: { value: 0 },
    uCalm: { value: 0 },
  };
  private data = new Uint16Array(SIZE * SIZE * 4 * LAYERS);
  private wave: THREE.DataArrayTexture;
  private slots: (Sound | null)[] = Array(LAYERS).fill(null);
  private ends: number[] = Array(LAYERS).fill(-1);

  constructor() {
    this.wave = new THREE.DataArrayTexture(this.data, SIZE, SIZE, LAYERS);
    this.wave.format = THREE.RGBAFormat;
    this.wave.type = THREE.HalfFloatType;
    this.wave.minFilter = this.wave.magFilter = THREE.LinearFilter;
    this.wave.needsUpdate = true;
    this.uniforms.uWave.value = this.wave;
    this.uniforms.uDetail.value = makeDetail();
  }

  /** Start drawing a sound. The quietest or oldest gives up its place if all are taken. */
  add(sound: Sound, now: number) {
    let slot = -1;
    let least = Infinity;
    for (let i = 0; i < LAYERS; i++) {
      const s = this.slots[i];
      const worth = !s || this.ends[i] < now ? -1 : s.spread.reach + (this.ends[i] - now) * 4;
      if (worth < least) {
        least = worth;
        slot = i;
      }
    }
    if (least > sound.spread.reach + 14) return;
    const [colour, bright, linger] = VOICES[sound.kind];
    this.slots[slot] = sound;
    this.ends[slot] =
      now + sound.spread.reach / SOUND_SPEED + linger * 3 * this.uniforms.uLinger.value;
    this.fill(slot, sound);
    const { spread } = sound;
    this.uniforms.uSound.value[slot].set(sound.x, sound.y, sound.t, spread.reach);
    this.uniforms.uMap.value[slot].set(spread.i0 * STEP, spread.j0 * STEP, 0, linger);
    const c = new THREE.Color(colour).multiplyScalar(bright);
    this.uniforms.uVoice.value[slot].set(c.r, c.g, c.b);
  }

  private fill(slot: number, { spread: { d, buried, w, h } }: Sound) {
    const out = this.data.subarray(slot * SIZE * SIZE * 4, (slot + 1) * SIZE * SIZE * 4);
    out.fill(0);
    const at = (i: number, j: number) => (i < 0 || j < 0 || i >= w || j >= h ? FAR : d[j * w + i]);
    for (let j = 0; j < SIZE; j++) {
      for (let i = 0; i < SIZE; i++) {
        const o = (j * SIZE + i) * 4;
        const v = at(i, j);
        out[o] = half(Math.min(200, v));
        if (v >= FAR) continue;
        out[o + 3] = half(1 - buried[j * w + i]);
        // Which way it was going, so light falls from where it came.
        const slope = (a: number, b: number) =>
          a < FAR && b < FAR ? (b - a) / 2 : a < FAR ? v - a : b < FAR ? b - v : 0;
        const gx = slope(at(i - 1, j), at(i + 1, j));
        const gy = slope(at(i, j - 1), at(i, j + 1));
        const l = Math.hypot(gx, gy) || 1;
        out[o + 1] = half(gx / l);
        out[o + 2] = half(gy / l);
      }
    }
    this.wave.addLayerUpdate(slot);
    this.wave.needsUpdate = true;
  }

  clear() {
    this.slots.fill(null);
    for (const s of this.uniforms.uSound.value) s.w = 0;
  }

  tick(now: number) {
    this.uniforms.uTime.value = now;
    for (let i = 0; i < LAYERS; i++) {
      if (this.slots[i] && this.ends[i] < now) {
        this.slots[i] = null;
        this.uniforms.uSound.value[i].w = 0;
      }
    }
  }

  dispose() {
    this.wave.dispose();
    this.uniforms.uDetail.value?.dispose();
  }
}

/** Seamless rock grain: [height, slope x, slope y, cracks]. */
function makeDetail(): THREE.DataTexture {
  const n = 256;
  const height = new Float32Array(n * n);
  const cracks = new Float32Array(n * n);
  let seed = 5;
  const rnd = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  for (const [cells, strength, ridged] of [
    [8, 0.5, 0],
    [16, 0.3, 0],
    [32, 0.2, 0],
    [64, 0.14, 0],
    [6, 0.5, 1],
    [13, 0.35, 1],
  ] as const) {
    const grid = Array.from({ length: cells * cells }, () => rnd() * 2 - 1);
    const g = (i: number, j: number) => grid[(j % cells) * cells + (i % cells)];
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const fx = (x / n) * cells;
        const fy = (y / n) * cells;
        const i = Math.floor(fx);
        const j = Math.floor(fy);
        const u = (fx - i) ** 2 * (3 - 2 * (fx - i));
        const v = (fy - j) ** 2 * (3 - 2 * (fy - j));
        const a = g(i, j) * (1 - u) + g(i + 1, j) * u;
        const b = g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u;
        const s = a * (1 - v) + b * v;
        if (ridged) cracks[y * n + x] += (1 - Math.min(1, Math.abs(s) * 9)) * strength;
        else height[y * n + x] += s * strength;
      }
    }
  }
  const px = new Uint8Array(n * n * 4);
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  const at = (x: number, y: number) => {
    const k = ((y + n) % n) * n + ((x + n) % n);
    return height[k] - cracks[k] * 0.45;
  };
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const o = (y * n + x) * 4;
      px[o] = byte(height[y * n + x] * 0.5 + 0.5);
      px[o + 1] = byte((at(x + 1, y) - at(x - 1, y)) * 2.4 + 0.5);
      px[o + 2] = byte((at(x, y + 1) - at(x, y - 1)) * 2.4 + 0.5);
      px[o + 3] = byte(cracks[y * n + x]);
    }
  }
  const t = new THREE.DataTexture(px, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const HEAD = /* glsl */ `
precision highp float;
precision highp sampler2DArray;
uniform float uTime, uAid, uLinger, uDawn, uCalm;
uniform sampler2DArray uWave;
uniform vec4 uSound[${LAYERS}];
uniform vec4 uMap[${LAYERS}];
uniform vec3 uVoice[${LAYERS}];
uniform vec4 uBat, uHome;

/* The front itself, a bright line drawn over whatever it's passing. */
vec3 crest;

/* Light left at p by every sound. keep: how long this stuff remembers.
   shine: how glassy it is. */
vec3 heard(vec3 p, vec3 n, float keep, float shine) {
  vec3 sum = vec3(0.0);
  crest = vec3(0.0);
  for (int i = 0; i < ${LAYERS}; i++) {
    vec4 s = uSound[i];
    if (s.w <= 0.0) continue;
    vec2 uv = ((p.xy - uMap[i].xy) / ${STEP.toFixed(1)} + 0.5) / ${SIZE.toFixed(1)};
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) continue;
    vec4 w = textureLod(uWave, vec3(uv, float(i)), 0.0);
    float d = length(vec2(w.x, p.z * 0.8));
    float age = uTime - s.z - d / ${SOUND_SPEED.toFixed(1)};
    float left = 1.0 - d / s.w;
    if (age < -0.02 || left <= 0.0) continue;
    float on = smoothstep(-0.02, 0.012, age);
    on *= smoothstep(0.0, 0.75, w.w);
    age = max(0.0, age);
    float reach = left * (2.0 - left);
    vec3 from = normalize(vec3(-w.yz * max(w.x, 0.4), 1.3 - p.z));
    float lit = max(0.0, dot(n, from));
    float glow = exp(-age / (uMap[i].w * uLinger * keep));
    float front = exp(-age * age * mix(110.0, 14.0, uCalm)) * mix(1.0, 0.35, uCalm);
    float rings = (0.5 + 0.5 * cos(age * 30.0)) * exp(-age * 3.2) * (1.0 - uCalm);
    float gleam = pow(max(0.0, dot(n, normalize(from + vec3(0.0, 0.1, 1.0)))), 24.0) * shine;
    /* What stands near the bat's own plane answers best: the edges of the way through. */
    float edge = mix(0.3, 1.25, smoothstep(-4.6, 0.2, p.z));
    crest += uVoice[i] * left * on * exp(-age * mix(24.0, 9.0, uCalm)) * mix(1.0, 0.4, uCalm);
    sum += uVoice[i] * on * reach * edge * (glow * (lit * 0.94 + 0.06 + gleam) * 0.85 + front * (0.5 + 0.9 * lit) + rings * (0.12 + 0.3 * lit));
  }
  return sum;
}
`;

const VERTEX = /* glsl */ `
precision highp float;
#ifdef STATIC
attribute vec4 aLook; /* moss, crystal, living thing, shade of rock */
varying vec4 vLook;
#endif
attribute float aShade;
varying vec3 vPos;
varying vec3 vNormal;
varying float vShade;
#ifdef WATER
uniform float uTime;
#endif
void main() {
  vec4 p = vec4(position, 1.0);
  vec3 n = normal;
  #ifdef USE_INSTANCING
  p = instanceMatrix * p;
  n = mat3(instanceMatrix) * n;
  #endif
  p = modelMatrix * p;
  #ifdef STATIC
  vLook = aLook;
  #endif
  vNormal = normalize(mat3(modelMatrix) * n);
  vShade = aShade;
  vPos = p.xyz;
  gl_Position = projectionMatrix * viewMatrix * p;
}`;

const ROCK = /* glsl */ `
${HEAD}
uniform sampler2D uDetail;
uniform vec3 uRockA, uRockB;
varying vec4 vLook;
varying vec3 vPos;
varying vec3 vNormal;
varying float vShade;
void main() {
  vec3 n = normalize(vNormal);
  vec3 q = vPos * 0.115;
  vec3 b = abs(n);
  b = b * b * b;
  b /= b.x + b.y + b.z;
  vec4 tz = texture2D(uDetail, q.xy);
  vec4 tx = texture2D(uDetail, q.zy + 0.37);
  vec4 ty = texture2D(uDetail, q.xz + 0.71);
  vec4 fine = texture2D(uDetail, q.xy * 3.7 + q.z);
  vec2 g = fine.gb - 0.5;
  float smoothness = max(vLook.y, vLook.z * 0.5);
  vec3 bump = vec3(tz.gb - 0.5, 0.0) * b.z + vec3(0.0, tx.b - 0.5, tx.g - 0.5) * b.x + vec3(ty.g - 0.5, 0.0, ty.b - 0.5) * b.y;
  n = normalize(n - (bump * 1.05 + vec3(g, 0.0) * 0.55 * b.z) * (1.0 - smoothness));

  float grain = tz.r * b.z + tx.r * b.x + ty.r * b.y;
  float crack = tz.a * b.z + tx.a * b.x + ty.a * b.y;
  /* Beds of rock, tilted a little, with a bend in them. */
  float bed = vPos.y * 1.15 + vPos.x * 0.18 + grain * 3.0;
  float layer = smoothstep(0.2, 0.8, 0.5 + 0.5 * sin(bed * 2.3)) * 0.6 + 0.4 * smoothstep(0.35, 0.65, fract(bed * 0.9));
  vec3 rock = mix(uRockA, uRockB, clamp(layer * 0.75 + (grain - 0.5) * 0.9 + vLook.w, 0.0, 1.0));
  rock *= 1.0 - crack * 0.4;
  vec3 moss = mix(vec3(0.07, 0.12, 0.035), vec3(0.2, 0.27, 0.07), grain);
  float mossy = clamp(vLook.x * 1.5 - (1.0 - grain) * 0.7, 0.0, 1.0);
  vec3 skin = mix(rock, moss, mossy);
  skin = mix(skin, vec3(1.0, 0.78, 0.8), vLook.y);
  skin = mix(skin, vec3(0.62, 0.47, 0.32) * (0.7 + 0.5 * grain), vLook.z);
  float keep = mix(mix(1.0, 0.42, mossy), 2.1, vLook.y);

  vec3 light = heard(vPos, n, keep, vLook.y * 2.2 + 0.12);
  /* A fading echo breaks up into grains before it's gone. */
  float bright = max(light.r, light.g);
  float dust = smoothstep(fine.r * 0.62 - 0.12, fine.r * 0.62 + 0.2, bright * 1.5);
  light *= mix(1.0, dust, 0.75 * (1.0 - vLook.y));

  /* What it feels with its whiskers, and light from outside. */
  vec3 near = vPos - uBat.xyz;
  light += vec3(0.9, 0.75, 0.6) * 0.13 * uBat.w * exp(-dot(near, near) * 0.42);
  vec2 out2 = vPos.xy - uHome.xy;
  float day = uHome.z * exp(-dot(out2, out2) / (uHome.w * uHome.w));
  vec3 sky = normalize(vec3(uHome.xy - vPos.xy, 2.5));
  light += vec3(0.42, 0.55, 0.7) * day * (0.25 + 0.75 * max(0.0, dot(n, sky)));
  float soft = 0.4 + 0.6 * max(0.0, dot(n, normalize(vec3(0.3, 0.7, 0.75))));
  light += vec3(0.62, 0.68, 0.8) * soft * uAid;
  light += vec3(0.55, 0.62, 0.78) * uDawn * soft;

  /* The cut face of the rock goes back to black. */
  float face = smoothstep(1.75, 0.5, vPos.z);
  vec3 c = (skin * light * vShade + crest * (0.1 + 0.9 * skin) * 0.55 * min(1.0, vShade * 1.3)) * (0.12 + 0.88 * face);
  gl_FragColor = vec4(pow(c / (1.0 + c * 0.28), vec3(1.0 / 2.2)), 1.0);
}`;

const CREATURE = /* glsl */ `
${HEAD}
uniform vec3 uSkin, uRim;
uniform float uKeep, uSelf, uFelt;
varying vec3 vPos;
varying vec3 vNormal;
varying float vShade;
void main() {
  vec3 n = normalize(vNormal);
  vec3 light = heard(vPos, n, uKeep, 0.5);
  float rim = pow(1.0 - abs(dot(n, normalize(cameraPosition - vPos))), 2.0);
  light += uRim * (uSelf * (0.3 + 0.7 * max(0.0, dot(n, normalize(vec3(-0.3, 0.75, 0.6))))) + uSelf * rim * 0.9);
  light += vec3(0.62, 0.68, 0.8) * (0.45 + 0.55 * max(0.0, n.y)) * (uAid * uFelt + uDawn);
  vec2 out2 = vPos.xy - uHome.xy;
  light += vec3(0.42, 0.55, 0.7) * uHome.z * exp(-dot(out2, out2) / (uHome.w * uHome.w)) * (0.3 + 0.7 * max(0.0, n.y));
  vec3 c = uSkin * light * vShade + crest * uSkin * 0.4 + uRim * rim * uSelf * 0.16;
  gl_FragColor = vec4(pow(c / (1.0 + c * 0.25), vec3(1.0 / 2.2)), 1.0);
}`;

const WATER = /* glsl */ `
${HEAD}
uniform sampler2D uDetail;
varying vec3 vPos;
varying vec3 vNormal;
varying float vShade;
void main() {
  float t = uTime * mix(1.0, 0.3, uCalm);
  vec4 a = texture2D(uDetail, vPos.xz * 0.16 + vec2(t * 0.02, t * 0.013));
  vec4 b = texture2D(uDetail, vPos.xz * 0.23 - vec2(t * 0.017, -t * 0.021));
  vec4 deep = texture2D(uDetail, vec2(vPos.x * 0.2 + t * 0.012, vPos.y * 0.13 - t * 0.02));
  bool front = vNormal.z > 0.5;
  vec3 n = front ? normalize(vec3((deep.gb - 0.5) * 2.4, 1.0)) : normalize(vec3((a.g + b.g - 1.0) * 2.2, 1.0, (a.b + b.b - 1.0) * 2.2 + 0.45));
  vec3 light = heard(vPos, n, 1.5, 3.0);
  /* Glints that slide over the surface. */
  float web = smoothstep(0.42, 0.95, front ? deep.a * 2.2 : (a.a + b.a) * 1.5);
  vec2 out2 = vPos.xy - uHome.xy;
  light += vec3(0.42, 0.55, 0.7) * uHome.z * exp(-dot(out2, out2) / (uHome.w * uHome.w));
  light += vec3(0.62, 0.68, 0.8) * (uAid + uDawn) * 0.8;
  vec3 c = light * vec3(0.3, 0.5, 0.5) * (front ? 0.12 + web * 0.5 : 0.35 + web * 1.6) * vShade + crest * vShade * (front ? 0.06 : 0.35);
  gl_FragColor = vec4(pow(c / (1.0 + c * 0.25), vec3(1.0 / 2.2)), (front ? 0.35 : 0.82) * vShade);
}`;

const DUST_VERTEX = /* glsl */ `
${HEAD}
uniform vec3 uCentre, uBox;
uniform float uDot;
varying vec4 vGlow;
void main() {
  vec3 p = position + vec3(sin(uTime * 0.11 + position.y), sin(uTime * 0.13 + position.x), 0.0) * 0.5;
  p = uCentre + (mod(p - uCentre + uBox * 0.5, uBox) - uBox * 0.5);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${LAYERS}; i++) {
    vec4 s = uSound[i];
    if (s.w <= 0.0) continue;
    vec2 uv = ((p.xy - uMap[i].xy) / ${STEP.toFixed(1)} + 0.5) / ${SIZE.toFixed(1)};
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) continue;
    float d = length(vec2(textureLod(uWave, vec3(uv, float(i)), 0.0).x, p.z * 0.8));
    float age = uTime - s.z - d / ${SOUND_SPEED.toFixed(1)};
    float left = 1.0 - d / s.w;
    if (age < 0.0 || left <= 0.0) continue;
    sum += uVoice[i] * left * exp(-age * 4.5);
  }
  sum += vec3(0.4, 0.5, 0.65) * uHome.z * 0.5 * exp(-dot(p.xy - uHome.xy, p.xy - uHome.xy) / (uHome.w * uHome.w));
  vGlow = vec4(sum, max(sum.r, sum.g));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  gl_PointSize = uDot * (0.6 + fract(position.x * 7.3)) * 70.0 / gl_Position.w * step(0.02, vGlow.a);
}`;

const DUST = /* glsl */ `
precision highp float;
varying vec4 vGlow;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(vGlow.rgb, 1.0) * smoothstep(1.0, 0.1, d) * 0.55;
}`;

export function rockMaterial(echoes: Echoes, a: string, b: string) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...echoes.uniforms,
      uRockA: { value: new THREE.Color(a) },
      uRockB: { value: new THREE.Color(b) },
    },
    defines: { STATIC: "" },
    vertexShader: VERTEX,
    fragmentShader: ROCK,
  });
}

export interface Look {
  skin: string;
  /** Its own faint light, so you can find yourself in the dark. */
  rim?: string;
  self?: number;
  /** How long an echo stays on it. Hunters lose theirs fast. */
  keep: number;
  /** How far the brightness aid shows it. */
  felt?: number;
}

export function creatureMaterial(echoes: Echoes, look: Look) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...echoes.uniforms,
      uSkin: { value: new THREE.Color(look.skin) },
      uRim: { value: new THREE.Color(look.rim ?? "#ffffff") },
      uSelf: { value: look.self ?? 0 },
      uKeep: { value: look.keep },
      uFelt: { value: look.felt ?? 1 },
    },
    vertexShader: VERTEX,
    fragmentShader: CREATURE,
    side: THREE.DoubleSide,
  });
}

export function waterMaterial(echoes: Echoes) {
  return new THREE.ShaderMaterial({
    uniforms: echoes.uniforms,
    vertexShader: VERTEX,
    fragmentShader: WATER,
    transparent: true,
    depthWrite: false,
  });
}

export function dustMaterial(echoes: Echoes, box: THREE.Vector3) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...echoes.uniforms,
      uCentre: { value: new THREE.Vector3() },
      uBox: { value: box },
      uDot: { value: 3 },
    },
    vertexShader: DUST_VERTEX,
    fragmentShader: DUST,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}
