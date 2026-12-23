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
const POOLS = 4;
const RINGS = 8;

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
/** Offsets up to two squares away. */
const AROUND = Array.from({ length: 25 }, (_, k) => [(k % 5) - 2, Math.floor(k / 5) - 2]);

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
    /** Pools: left, right, surface, bed. */
    uPool: { value: Array.from({ length: POOLS }, () => new THREE.Vector4(1, 0, 0, 0)) },
    /** Rings on the water: x, z, when, how strong. */
    uRing: { value: Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, -99, 0)) },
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
  private ring = 0;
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

  private fill(slot: number, { spread: { d, buried, w, h, reach } }: Sound) {
    const out = this.data.subarray(slot * SIZE * SIZE * 4, (slot + 1) * SIZE * SIZE * 4);
    out.fill(0);
    const at = (i: number, j: number) => (i < 0 || j < 0 || i >= w || j >= h ? FAR : d[j * w + i]);
    for (let j = 0; j < SIZE; j++) {
      for (let i = 0; i < SIZE; i++) {
        const o = (j * SIZE + i) * 4;
        const v = at(i, j);
        if (v >= FAR) {
          // Just past where it ran out in the open, so it dims to nothing there
          // rather than stopping at the last square.
          let past = 200;
          for (const [a, b] of AROUND) {
            const q = at(i + a, j + b);
            if (q < FAR && !buried[(j + b) * w + i + a])
              past = Math.min(past, Math.max(reach, q + Math.hypot(a, b) * STEP));
          }
          out[o] = half(past);
          if (past < 200) out[o + 3] = half(1);
          continue;
        }
        out[o] = half(v);
        // Where the sound dies inside solid rock its light fades first, or the
        // map's own squares would show.
        let edge = 1;
        if (buried[j * w + i] > 0)
          for (const [a, b] of AROUND)
            if (at(i + a, j + b) >= FAR) edge = Math.min(edge, (Math.hypot(a, b) - 1) / 2);
        out[o + 3] = half((1 - buried[j * w + i]) * edge);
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

  /** Something touched the water. */
  splash(x: number, z: number, now: number, strength: number) {
    this.ring = (this.ring + 1) % RINGS;
    this.uniforms.uRing.value[this.ring].set(x, z, now, strength);
  }

  /** Is anything lit within `r` of here? For skipping what would be drawn black. */
  lights(x: number, y: number, r: number): boolean {
    const u = this.uniforms;
    if (u.uAid.value > 0 || u.uDawn.value > 0) return true;
    const near = (px: number, py: number, reach: number) =>
      (px - x) ** 2 + (py - y) ** 2 < (r + reach) ** 2;
    if (near(u.uBat.value.x, u.uBat.value.y, 4)) return true;
    if (near(u.uHome.value.x, u.uHome.value.y, u.uHome.value.w * 2.6)) return true;
    return u.uSound.value.some((s) => s.w > 0 && near(s.x, s.y, s.w + 1.5));
  }

  /** The graphics card forgot everything: send the maps again. */
  renew() {
    this.wave.needsUpdate = true;
  }

  readonly bytes = SIZE * SIZE * 8 * LAYERS + 256 * 256 * 4 * 1.34;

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
precision highp int;
precision highp sampler2DArray;
uniform float uTime, uAid, uLinger, uDawn, uCalm;
uniform sampler2DArray uWave;
uniform vec4 uSound[${LAYERS}];
uniform vec4 uMap[${LAYERS}];
uniform vec3 uVoice[${LAYERS}];
uniform vec4 uBat, uHome;

/* What reaches this spot: for each sound, how bright it is and where it came
   from. Worked out first, so that dark rock costs almost nothing. */
vec3 gBright[${LAYERS}];
vec3 gFrom[${LAYERS}];
int gCount;
vec3 gFront;
float gTotal;

void hear(vec3 p, float keep) {
  gCount = 0;
  gFront = vec3(0.0);
  gTotal = 0.0;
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
    float on = smoothstep(-0.02, 0.012, age) * smoothstep(0.0, 0.75, w.w);
    age = max(0.0, age);
    /* What stands near the bat's own plane answers best: the edges of the way through. */
    float edge = mix(0.36, 1.2, smoothstep(-6.0, 0.2, p.z));
    float glow = exp(-age / (uMap[i].w * uLinger * keep));
    float front = exp(-age * age * mix(110.0, 14.0, uCalm)) * mix(1.0, 0.35, uCalm);
    float rings = (0.5 + 0.5 * cos(age * 30.0)) * exp(-age * 3.2) * (1.0 - uCalm);
    float amount = on * left * (2.0 - left) * edge * (glow * 1.05 + front * 0.9 + rings * 0.22);
    if (amount < 0.002) continue;
    gFront += uVoice[i] * left * on * exp(-age * mix(24.0, 9.0, uCalm)) * mix(1.0, 0.4, uCalm);
    gBright[gCount] = uVoice[i] * amount;
    gFrom[gCount] = normalize(vec3(-w.yz * max(w.x, 0.4), 1.5 - p.z * 0.75));
    gTotal += amount;
    gCount++;
  }
}

/* Light bounced off a real surface: rough or wet, solid or thin. */
void strike(vec3 n, vec3 v, vec3 l, vec3 light, float rough, float thin, inout vec3 soft, inout vec3 shine) {
  float nl = dot(n, l);
  float wrap = thin * 0.35;
  soft += light * max(0.0, (nl + wrap) / (1.0 + wrap));
  if (nl > 0.0) {
    vec3 h = normalize(l + v);
    float a = rough * rough;
    float nh = max(0.0, dot(n, h));
    float k = nh * nh * (a * a - 1.0) + 1.0;
    float d = a * a / (3.14159 * k * k);
    float f = 0.04 + 0.96 * pow(1.0 - max(0.0, dot(h, v)), 5.0);
    float nv = max(0.05, dot(n, v));
    float g = 0.5 / mix(2.0 * nl * nv, nl + nv, a);
    shine += light * min(d * f * g * nl * 3.0, 6.0);
  }
}

/* Light that has come through from behind. */
float through(vec3 n, vec3 v, vec3 l) {
  return pow(max(0.0, dot(v, -normalize(l + n * 0.35))), 2.0) + 0.35 * max(0.0, dot(-n, l));
}

vec3 finish(vec3 c) {
  c = c / (1.0 + c * 0.42);
  return pow(max(c, 0.0), vec3(1.0 / 2.2));
}

float sky(vec2 p) {
  vec2 o = p - uHome.xy;
  return uHome.z * exp(-dot(o, o) / (uHome.w * uHome.w));
}
`;

const ROCK_VERTEX = /* glsl */ `
precision highp float;
attribute vec4 aMix, aOpen;
varying vec4 vMix;
varying vec3 vPos, vNormal, vHere;
varying float vOpen;
void main() {
  vec4 p = modelMatrix * vec4(position, 1.0);
  vMix = aMix;
  vOpen = aOpen.x;
  vPos = p.xyz;
  vHere = LOCAL;
  vNormal = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * p;
}`;

const ROCK = /* glsl */ `
${HEAD}
uniform sampler2DArray uColour, uRelief;
uniform sampler2D uDetail;
uniform vec3 uRockA, uRockB, uBase;
uniform vec4 uPool[${POOLS}];
varying vec4 vMix;
varying vec3 vPos, vNormal, vHere;
varying float vOpen;

/* The photographed rock laid on from the two sides that face it best. Each side
   is turned its own way, and the whole is gently bent, so no repeat lines up. */
struct Skin { vec3 colour; float height; vec3 tilt; };

Skin lay(vec3 p, vec3 n, float layer, float scale, vec3 dx, vec3 dy) {
  vec3 b = abs(n);
  b = pow(b, vec3(5.0));
  /* Leave out the least of the three. */
  float least = min(b.x, min(b.y, b.z));
  b = max(b - least * 1.02, 0.0);
  b /= b.x + b.y + b.z;
  Skin s;
  s.colour = vec3(0.0);
  s.height = 0.0;
  s.tilt = vec3(0.0);
  if (b.z > 0.02) {
    vec2 uv = p.xy * scale;
    vec4 c = textureGrad(uColour, vec3(uv, layer), dx.xy * scale, dy.xy * scale);
    vec4 r = textureGrad(uRelief, vec3(uv, layer), dx.xy * scale, dy.xy * scale);
    s.colour += c.rgb * b.z; s.height += c.a * b.z;
    vec2 t = vec2(r.g, r.a) * 2.0 - 1.0;
    s.tilt += vec3(t * sign(n.z) * vec2(1.0, 1.0), 0.0) * b.z;
  }
  if (b.x > 0.02) {
    vec2 uv = p.zy * scale + 0.37;
    vec4 c = textureGrad(uColour, vec3(uv, layer), dx.zy * scale, dy.zy * scale);
    vec4 r = textureGrad(uRelief, vec3(uv, layer), dx.zy * scale, dy.zy * scale);
    s.colour += c.rgb * b.x; s.height += c.a * b.x;
    vec2 t = vec2(r.g, r.a) * 2.0 - 1.0;
    s.tilt += vec3(0.0, t.y, t.x) * b.x;
  }
  if (b.y > 0.02) {
    vec2 uv = p.xz * scale + 0.71;
    vec4 c = textureGrad(uColour, vec3(uv, layer), dx.xz * scale, dy.xz * scale);
    vec4 r = textureGrad(uRelief, vec3(uv, layer), dx.xz * scale, dy.xz * scale);
    s.colour += c.rgb * b.y; s.height += c.a * b.y;
    vec2 t = vec2(r.g, r.a) * 2.0 - 1.0;
    s.tilt += vec3(t.x, 0.0, t.y) * b.y;
  }
  return s;
}

void main() {
  float shade = vMix.w;
  vec3 dx = dFdx(vHere), dy = dFdy(vHere);
  float mossy = vMix.x;
  hear(vPos, mix(1.0, 0.45, mossy));
  vec3 near = vPos - uBat.xyz;
  float feel = 0.15 * uBat.w * exp(-dot(near, near) * 0.36);
  float day = sky(vPos.xy);
  float still = feel + day + uAid + uDawn;
  /* Most of the cave is dark most of the time. */
  if ((gTotal + still) * shade < 0.004) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }

  vec3 n = normalize(vNormal);
  vec4 broad = texture2D(uDetail, vHere.xy * 0.021 + vHere.z * 0.013);
  vec4 mid = texture2D(uDetail, vHere.zy * 0.057 + vHere.x * 0.031);
  /* Slow bends only: anything quicker would smear the photograph. */
  vec3 p = vHere + vec3(sin(vHere.y * 0.31 + vHere.z * 0.2), sin(vHere.x * 0.27 + 1.0), sin(vHere.x * 0.23 + vHere.y * 0.19)) * 0.55;

  /* Which rock: the cave's own, flowstone where water ran, gravel underfoot, moss. */
  float flow = smoothstep(0.35, 0.75, vMix.y + (broad.r - 0.5) * 0.5);
  float grit = smoothstep(0.62, 0.9, n.y + (mid.r - 0.5) * 0.5) * (1.0 - flow * 0.5);
  float own = mix(uBase.x, uBase.y, step(0.5 + 0.1 * (mid.r - 0.5), broad.r * uBase.z + mid.r * (1.0 - uBase.z)));
  float first = own;
  float second = own;
  float blend = 0.0;
  if (mossy > 0.02) { second = 4.0; blend = mossy; }
  else if (grit > flow) { second = 3.0; blend = grit; }
  else { second = 2.0; blend = flow; }
  Skin s = lay(p, n, first, 0.23, dx, dy);
  float took = 0.0;
  if (blend > 0.02) {
    Skin t = lay(p, n, second, second == 4.0 ? 0.36 : second == 3.0 ? 0.42 : 0.17, dx, dy);
    /* The higher surface wins, so gravel sits in the cracks and moss on the lumps. */
    took = smoothstep(-0.18, 0.18, (blend * 1.5 - 0.75) + (second == 4.0 ? s.height : t.height) * 0.5 - 0.25);
    s.colour = mix(s.colour, t.colour, took);
    s.height = mix(s.height, t.height, took);
    s.tilt = mix(s.tilt, t.tilt, took);
  }
  #if RELIEF > 0
  Skin f = lay(p.yzx, n.yzx, first, 0.83, dx.yzx, dy.yzx);
  s.colour *= 0.72 + f.height * 0.56;
  s.tilt += f.tilt.zxy * 0.4 * (1.0 - took * 0.6);
  #endif
  n = normalize(n + s.tilt * 1.15);

  float isMoss = second == 4.0 ? took : 0.0;
  float isFlow = second == 2.0 ? took : 0.0;
  /* Beds of the rock, and stains that ran down it. */
  float bed = 0.5 + 0.5 * sin(vPos.y * 2.1 + vPos.x * 0.22 + mid.r * 5.0 + broad.r * 3.0);
  vec3 tint = mix(uRockA, uRockB, clamp(bed * 0.55 + (broad.r - 0.35) * 0.9, 0.0, 1.0));
  tint = mix(tint, uRockA * 1.28, isFlow * 0.8);
  vec3 skin = s.colour * mix(tint * 2.1, vec3(1.0), isMoss);
  skin *= mix(1.0, 0.62 + 0.62 * mid.r, 0.7);
  float hollow = mix(0.45, 1.0, smoothstep(0.05, 0.6, s.height));

  /* Wet: seeping flowstone, and rock at the water's edge. */
  float wet = isFlow * 0.55 + smoothstep(0.62, 0.8, mid.r) * 0.35;
  vec3 deep = vec3(1.0);
  for (int i = 0; i < ${POOLS}; i++) {
    vec4 q = uPool[i];
    if (vPos.x < q.x - 1.2 || vPos.x > q.y + 1.2 || vPos.y > q.z + 0.75 || vPos.y < q.w - 1.5) continue;
    float line = vPos.y - q.z - (mid.r - 0.5) * 0.35;
    wet = max(wet, smoothstep(0.42, 0.02, line) * smoothstep(-1.2, 0.2, min(vPos.x - q.x, q.y - vPos.x)) * max(vOpen, smoothstep(-1.4, -0.4, line)));
    if (vPos.y < q.z) {
      /* Under water: greener with depth, crossed by moving light. */
      float dep = q.z - vPos.y;
      deep = exp(-vec3(0.3, 0.17, 0.18) * dep * 1.4);
      vec2 u = vPos.xz * 0.2 + vec2(0.0, vPos.y * 0.12);
      float t1 = uTime * mix(0.05, 0.015, uCalm);
      float web = texture2D(uDetail, u + t1).a * texture2D(uDetail, u * 1.31 - t1 * 0.8).a;
      deep *= 0.72 + web * 3.0;
      deep = mix(vec3(1.0), deep, vOpen);
    }
  }
  skin *= mix(1.0, 0.58, wet * (1.0 - isMoss));
  float rough = mix(mix(0.92, 0.6, isFlow), 0.24, wet) + (1.0 - s.height) * 0.12;
  rough = clamp(mix(rough, 0.95, isMoss), 0.14, 1.0);

  vec3 v = normalize(cameraPosition - vPos);
  vec3 soft = vec3(0.0), shine = vec3(0.0);
  float thin = vMix.z;
  for (int i = 0; i < gCount; i++) {
    strike(n, v, gFrom[i], gBright[i], rough, thin, soft, shine);
    if (thin > 0.02) soft += gBright[i] * vec3(1.0, 0.72, 0.5) * through(n, v, gFrom[i]) * thin;
  }
  soft += (gTotal * 0.05) * vec3(1.0, 0.93, 0.82);
  /* A fading echo breaks up into grains before it's gone. */
  float bright = max(soft.r, soft.g);
  float grain = texture2D(uDetail, vHere.xy * 0.43 + vHere.z * 0.29).r;
  soft *= mix(1.0, smoothstep(grain * 0.5 - 0.1, grain * 0.5 + 0.2, bright * 2.2), 0.6);

  /* What it feels with its whiskers, and light from outside. */
  vec3 toBat = normalize(-near + vec3(0.0, 0.0, 0.8));
  strike(n, v, toBat, vec3(0.95, 0.82, 0.68) * feel * 1.7, rough, 0.0, soft, shine);
  vec3 up = normalize(vec3(uHome.xy + vec2(0.0, 1.5) - vPos.xy, 2.2));
  strike(n, v, up, vec3(0.45, 0.58, 0.74) * day * 1.15, rough, 0.0, soft, shine);
  strike(n, v, normalize(vec3(0.35, 0.8, 0.6)), vec3(0.62, 0.68, 0.8) * (uAid * 1.3 + uDawn), rough, 0.0, soft, shine);
  soft += vec3(0.5, 0.56, 0.68) * (uAid + uDawn) * 0.3;

  vec3 c = (skin * soft * hollow + shine * mix(0.3, 1.0, wet) * hollow) * deep;
  c += gFront * (0.06 + 0.8 * skin) * 0.5;
  gl_FragColor = vec4(finish(c * shade), 1.0);
}`;

const SKIN_VERTEX = /* glsl */ `
precision highp float;
#include <common>
#include <skinning_pars_vertex>
varying vec3 vPos, vNormal;
varying vec2 vUv;
varying float vShade;
#ifdef HAS_MIX
attribute vec4 aMix;
varying float vThin;
#else
attribute vec4 color;
#endif
void main() {
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  #ifdef HAS_MIX
  vShade = aMix.w;
  vThin = aMix.z;
  vUv = uv;
  #else
  vShade = color.r;
  vUv = uv;
  #endif
  #ifdef USE_INSTANCING
  vec4 p = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
  vNormal = mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal;
  #else
  vec4 p = modelMatrix * vec4(transformed, 1.0);
  vNormal = mat3(modelMatrix) * objectNormal;
  #endif
  vPos = p.xyz;
  gl_Position = projectionMatrix * viewMatrix * p;
}`;

const SKIN = /* glsl */ `
${HEAD}
uniform sampler2D uColour, uRelief, uWet, uDetail;
uniform vec3 uTint, uRim, uBlood;
uniform float uKeep, uSelf, uFelt, uGlass;
varying vec3 vPos, vNormal;
varying vec2 vUv;
varying float vShade;

/* Relief needs to know which way the texture runs over the surface. */
vec3 bend(vec3 n, vec3 p, vec2 uv, vec2 t) {
  vec3 q0 = dFdx(p), q1 = dFdy(p);
  vec2 s0 = dFdx(uv), s1 = dFdy(uv);
  vec3 a = cross(q1, n), b = cross(n, q0);
  vec3 tt = a * s0.x + b * s1.x;
  vec3 bb = a * s0.y + b * s1.y;
  float d = max(dot(tt, tt), dot(bb, bb));
  if (d < 1e-12) return n;
  float k = inversesqrt(d);
  /* The texture is stored top down. */
  return normalize(tt * t.x * k - bb * t.y * k + n);
}

void main() {
  hear(vPos, uKeep);
  float day = sky(vPos.xy);
  if (gTotal + uSelf + day + uAid + uDawn < 0.003) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec4 c = texture2D(uColour, vUv);
  vec4 r = texture2D(uRelief, vUv);
  float rough = clamp(texture2D(uWet, vUv).g, 0.06, 1.0);
  vec3 v = normalize(cameraPosition - vPos);
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  n = bend(n, vPos, vUv, vec2(r.g, r.a) * 2.0 - 1.0);
  vec3 skin = c.rgb * uTint * vShade;
  float thin = c.a;
  vec3 soft = vec3(0.0), shine = vec3(0.0), warm = vec3(0.0);
  for (int i = 0; i < gCount; i++) {
    strike(n, v, gFrom[i], gBright[i], rough, thin, soft, shine);
    warm += gBright[i] * through(n, v, gFrom[i]);
  }
  soft += gTotal * 0.09;
  strike(n, v, normalize(vec3(0.35, 0.8, 0.6)), vec3(0.62, 0.68, 0.8) * (uAid * uFelt * 1.4 + uDawn), rough, thin, soft, shine);
  soft += vec3(0.5, 0.56, 0.68) * (uAid * uFelt + uDawn) * 0.35;
  vec3 up = normalize(vec3(uHome.xy + vec2(0.0, 1.5) - vPos.xy, 2.2));
  strike(n, v, up, vec3(0.45, 0.58, 0.74) * day * 1.4, rough, thin, soft, shine);
  warm += vec3(0.45, 0.55, 0.7) * day * through(n, v, up);
  /* Its own faint light, from above and behind, so you can find yourself in the dark. */
  if (uSelf > 0.0) {
    strike(n, v, normalize(vec3(-0.35, 0.8, 0.55)), uRim * uSelf, rough, thin, soft, shine);
    soft += uRim * uSelf * 0.1;
    warm += uRim * uSelf * through(n, v, normalize(vec3(0.3, 0.4, -0.9))) * 0.3;
  }
  float rim = pow(1.0 - abs(dot(n, v)), 3.5);
  vec3 o = skin * soft + shine * (1.0 - rough * 0.75);
  o += skin * uBlood * warm * thin * 1.7;
  /* Glass: dark in the middle, light at the edges, and the cave thrown back off its faces. */
  if (uGlass > 0.0) {
    vec3 off = reflect(-v, n);
    float world = texture2D(uDetail, off.xy * 0.42 + vPos.xy * 0.015).r;
    float lamp = pow(max(0.0, dot(off, normalize(vec3(0.3, 0.6, 0.7)))), 40.0);
    o = mix(o, o * 0.55, uGlass);
    o += uGlass * gTotal * (skin * (0.12 + rim * 1.5) + vec3(1.0, 0.95, 0.88) * (smoothstep(0.5, 0.78, world) * (0.16 + rim) + lamp * 1.1));
  }
  o += gFront * skin * 0.45 + uRim * rim * uSelf * 0.3;
  gl_FragColor = vec4(finish(o), 1.0);
}`;

const WATER_VERTEX = /* glsl */ `
precision highp float;
uniform float uTime, uCalm;
uniform vec4 uRing[${RINGS}];
attribute float aBank;
varying vec3 vPos, vNormal;
varying float vBank;
void main() {
  vec3 p = position;
  vNormal = normal;
  if (normal.y > 0.5) {
    float t = uTime * mix(1.0, 0.35, uCalm);
    p.y += (sin(p.x * 1.7 + t * 1.3) * 0.02 + sin(p.z * 2.3 - t * 1.1 + p.x) * 0.018) * aBank;
  }
  vPos = p;
  vBank = aBank;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const WATER = /* glsl */ `
${HEAD}
uniform sampler2D uDetail;
uniform vec4 uRing[${RINGS}];
varying vec3 vPos, vNormal;
varying float vBank;
void main() {
  float t = uTime * mix(1.0, 0.3, uCalm);
  bool front = vNormal.z > 0.5;
  hear(vPos, 1.5);
  float day = sky(vPos.xy);
  float some = gTotal + day + uAid + uDawn;
  if (some < 0.003) { gl_FragColor = vec4(0.0, 0.0, 0.0, front ? 0.25 : 0.7); return; }
  vec3 v = normalize(cameraPosition - vPos);
  vec4 a = texture2D(uDetail, vPos.xz * 0.11 + vec2(t * 0.021, t * 0.012));
  vec4 b = texture2D(uDetail, vPos.xz * 0.27 - vec2(t * 0.019, -t * 0.024));
  vec2 g = (a.gb - 0.5) * 0.5 + (b.gb - 0.5) * 0.4;
  /* Rings run out from every drip and splash. */
  for (int i = 0; i < ${RINGS}; i++) {
    vec4 q = uRing[i];
    float age = uTime - q.z;
    if (age < 0.0 || age > 4.0) continue;
    vec2 o = vPos.xz - q.xy;
    float r = length(o);
    float wave = r - age * 2.1;
    float k = exp(-wave * wave * 3.5) * exp(-age * 1.1) * q.w;
    g += o / max(r, 0.05) * cos(wave * 9.0) * k * 0.55;
  }
  vec3 n = front ? vec3(0.0, 0.0, 1.0) : normalize(vec3(g.x, 1.0, g.y));
  vec3 soft = vec3(0.0), shine = vec3(0.0);
  for (int i = 0; i < gCount; i++) {
    vec3 l = gFrom[i];
    if (!front) l = normalize(vec3(l.x, abs(l.y) + 0.35, l.z - 0.3));
    strike(n, v, l, gBright[i], 0.16, 0.0, soft, shine);
  }
  float fres = 0.03 + 0.97 * pow(1.0 - max(0.0, dot(n, v)), 5.0);
  vec3 lit = vec3(gTotal) * vec3(1.0, 0.95, 0.86) + vec3(0.45, 0.58, 0.74) * day + vec3(0.6, 0.67, 0.8) * (uAid + uDawn);
  if (front) {
    /* Looking in through the cut side: thin haze, and light combing down. */
    float comb = texture2D(uDetail, vec2(vPos.x * 0.09 + vPos.y * 0.03 + t * 0.008, 0.3)).r;
    vec3 c = lit * vec3(0.05, 0.12, 0.11) * (0.4 + comb);
    float line = smoothstep(0.1, 0.0, abs(vNormal.y)) ;
    gl_FragColor = vec4(finish(c * line), 0.3 * vBank);
    return;
  }
  /* What the rock above would show, bent by the ripples. */
  float up = texture2D(uDetail, vPos.xz * 0.045 + n.xz * 0.35).r;
  vec3 mirror = lit * vec3(0.5, 0.47, 0.4) * smoothstep(0.25, 0.9, up);
  vec3 c = lit * vec3(0.02, 0.055, 0.05) + mirror * (0.12 + fres) + shine * 1.6 + gFront * 0.3;
  /* Froth where it meets the rock. */
  float foam = smoothstep(0.95, 0.6, vBank) * smoothstep(0.35, 0.75, b.r + 0.2);
  c += lit * foam * 0.25;
  gl_FragColor = vec4(finish(c), mix(0.62, 0.9, clamp(fres * 3.0 + max(shine.r, shine.g), 0.0, 1.0)) * smoothstep(0.0, 0.5, vBank));
}`;

const DUST_VERTEX = /* glsl */ `
${HEAD}
uniform vec3 uCentre, uBox;
uniform float uDot;
varying vec4 vGlow;
void main() {
  vec3 p = position + vec3(sin(uTime * 0.11 + position.y), sin(uTime * 0.13 + position.x), 0.0) * 0.5;
  p = uCentre + (mod(p - uCentre + uBox * 0.5, uBox) - uBox * 0.5);
  hear(p, 0.35);
  vec3 sum = gFront * 0.9;
  for (int i = 0; i < gCount; i++) sum += gBright[i] * 0.35;
  sum += vec3(0.4, 0.5, 0.65) * sky(p.xy) * 0.5;
  vGlow = vec4(sum, max(sum.r, sum.g));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  gl_PointSize = uDot * (0.45 + fract(position.x * 7.3)) * 58.0 / gl_Position.w * step(0.02, vGlow.a);
}`;

const DUST = /* glsl */ `
precision highp float;
varying vec4 vGlow;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(vGlow.rgb, 1.0) * smoothstep(1.0, 0.0, d) * 0.5;
}`;

const DROP_VERTEX = /* glsl */ `
${HEAD}
attribute vec4 aFrom;
attribute vec4 aSpeed;
uniform float uDot;
varying vec4 vGlow;
void main() {
  float age = uTime - aFrom.w;
  vec3 p = aFrom.xyz + aSpeed.xyz * age - vec3(0.0, 7.5 * age * age, 0.0);
  float live = step(0.0, age) * step(age, aSpeed.w);
  hear(p, 1.0);
  vec3 sum = (vec3(gTotal) + 0.25 + sky(p.xy)) * vec3(0.75, 0.9, 0.95) * live;
  vGlow = vec4(sum, 1.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  gl_PointSize = uDot * 46.0 / gl_Position.w * live;
}`;

export interface RockLook {
  a: string;
  b: string;
  /** Two layers of rock photo, and how the cave is shared between them. */
  layers: [number, number, number];
}

export function rockMaterial(
  echoes: Echoes,
  look: RockLook,
  maps: { colour: THREE.Texture; relief: THREE.Texture },
  relief: 0 | 1,
  own = false,
) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...echoes.uniforms,
      uRockA: { value: new THREE.Color(look.a) },
      uRockB: { value: new THREE.Color(look.b) },
      uBase: { value: new THREE.Vector3(...look.layers) },
      uColour: { value: maps.colour },
      uRelief: { value: maps.relief },
    },
    // A stone that moves keeps its own grain; the cave's never slides.
    defines: { RELIEF: relief, LOCAL: own ? "position" : "p.xyz" },
    vertexShader: ROCK_VERTEX,
    fragmentShader: ROCK,
  });
}

export interface SkinLook {
  tint?: string;
  /** Its own faint light, so you can find yourself in the dark. */
  rim?: string;
  self?: number;
  /** How long an echo stays on it. Hunters lose theirs fast. */
  keep: number;
  /** How far the brightness aid shows it. */
  felt?: number;
  /** The colour of light that has come through thin skin. */
  blood?: string;
  glass?: number;
  /** Part of the cave, not a creature: shade comes from the merged mesh. */
  still?: boolean;
}

export function skinMaterial(
  echoes: Echoes,
  maps: { colour: THREE.Texture; relief: THREE.Texture; wet: THREE.Texture },
  look: SkinLook,
) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...echoes.uniforms,
      uColour: { value: maps.colour },
      uRelief: { value: maps.relief },
      uWet: { value: maps.wet },
      uTint: { value: new THREE.Color(look.tint ?? "#ffffff") },
      uRim: { value: new THREE.Color(look.rim ?? "#ffffff") },
      uBlood: { value: new THREE.Color(look.blood ?? "#ff8a5c") },
      uSelf: { value: look.self ?? 0 },
      uKeep: { value: look.keep },
      uFelt: { value: look.felt ?? 1 },
      uGlass: { value: look.glass ?? 0 },
    },
    defines: look.still ? { HAS_MIX: "" } : {},
    vertexShader: SKIN_VERTEX,
    fragmentShader: SKIN,
    side: THREE.DoubleSide,
  });
}

export function waterMaterial(echoes: Echoes) {
  return new THREE.ShaderMaterial({
    uniforms: echoes.uniforms,
    vertexShader: WATER_VERTEX,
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

export function dropMaterial(echoes: Echoes) {
  return new THREE.ShaderMaterial({
    uniforms: { ...echoes.uniforms, uDot: { value: 3 } },
    vertexShader: DROP_VERTEX,
    fragmentShader: DUST,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}
