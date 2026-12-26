/**
 * The valley floor and mountains in one draw: rings of grid round the camera,
 * finer near it, each point lifted by the same heights the rules use. The brown
 * and the living valley are painted together and mixed by the green grid.
 */
import { CELL, COLS, GCOLS, GROWS, LENGTH, ROWS, SEA, WIDTH } from "@khelghar/skyherd";
import * as THREE from "three";
import { GROUND, LIGHT, SEAGLSL, SHADES } from "./glsl";

/** Where sunlight gets to: under this height, a spot lies in a mountain's shadow. */
export function shadowTops(h: Float32Array, sun: THREE.Vector3): Uint16Array {
  const tops = new Float32Array(h.length);
  const flat = Math.hypot(sun.x, sun.z) || 1e-4;
  // Step one cell along the wider axis towards the sun.
  const big = Math.max(Math.abs(sun.x), Math.abs(sun.z)) || 1e-4;
  const dx = sun.x / big;
  const dz = sun.z / big;
  const drop = (sun.y / flat) * Math.hypot(dx, dz) * CELL;
  const alongX = Math.abs(sun.x) >= Math.abs(sun.z);
  const at = (i: number, j: number) =>
    i < 0 || j < 0 || i >= COLS || j >= ROWS ? -200 : tops[j * COLS + i];
  const one = (i: number, j: number) => {
    const u = i + dx;
    const v = j + dz;
    const a = Math.floor(u);
    const b = Math.floor(v);
    const fu = u - a;
    const fv = v - b;
    let s = 0;
    if (alongX) s = at(Math.round(u), b) * (1 - fv) + at(Math.round(u), b + 1) * fv;
    else s = at(a, Math.round(v)) * (1 - fu) + at(a + 1, Math.round(v)) * fu;
    const k = j * COLS + i;
    tops[k] = Math.max(h[k], s - drop);
  };
  if (alongX)
    for (let n = 0; n < COLS; n++) {
      const i = sun.x > 0 ? COLS - 1 - n : n;
      for (let j = 0; j < ROWS; j++) one(i, j);
    }
  else
    for (let n = 0; n < ROWS; n++) {
      const j = sun.z > 0 ? ROWS - 1 - n : n;
      for (let i = 0; i < COLS; i++) one(i, j);
    }
  const out = new Uint16Array(h.length);
  for (let k = 0; k < h.length; k++) out[k] = THREE.DataUtils.toHalfFloat(tops[k]);
  return out;
}

/** Smooth random texture, so shaders needn't work noise out for every pixel. */
export function grainTexture(): THREE.DataTexture {
  const N = 256;
  const out = new Uint8Array(N * N * 4);
  let seed = 9;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let ch = 0; ch < 4; ch++) {
    const sum = new Float32Array(N * N);
    let amp = 0.5;
    for (let n = 4 << (ch & 1); n <= 128; n *= 2) {
      const g = new Float32Array(n * n);
      for (let i = 0; i < g.length; i++) g[i] = rnd();
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const u = (x / N) * n;
          const v = (y / N) * n;
          const i = u | 0;
          const j = v | 0;
          let a = u - i;
          let b = v - j;
          a = a * a * (3 - 2 * a);
          b = b * b * (3 - 2 * b);
          const i1 = (i + 1) % n;
          const j1 = (j + 1) % n;
          sum[y * N + x] +=
            amp *
            ((g[j * n + i] * (1 - a) + g[j * n + i1] * a) * (1 - b) +
              (g[j1 * n + i] * (1 - a) + g[j1 * n + i1] * a) * b);
        }
      amp *= 0.55;
    }
    let lo = 9;
    let hi = -9;
    for (const s of sum) {
      lo = Math.min(lo, s);
      hi = Math.max(hi, s);
    }
    for (let i = 0; i < sum.length; i++)
      out[i * 4 + ch] = Math.max(0, Math.min(255, ((sum[i] - lo) / (hi - lo)) * 255));
  }
  const t = new THREE.DataTexture(out, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** Textures and uniforms about the ground, shared by everything that stands on it. */
export class Ground {
  readonly heights: THREE.DataTexture;
  readonly slopes: THREE.DataTexture;
  readonly tops: THREE.DataTexture;
  readonly green: THREE.DataTexture;
  private readonly greenBytes = new Uint8Array(GCOLS * GROWS * 4);
  readonly grain = grainTexture();
  readonly uniforms: Record<string, THREE.IUniform>;

  constructor(
    readonly h: Float32Array,
    map: THREE.Texture,
    colour: THREE.DataArrayTexture,
    relief: THREE.DataArrayTexture,
  ) {
    this.heights = new THREE.DataTexture(h, COLS, ROWS, THREE.RedFormat, THREE.FloatType);
    this.heights.needsUpdate = true;
    // Which way the ground faces, and its height again for soft lookups.
    const n = new Uint8Array(COLS * ROWS * 4);
    for (let j = 0; j < ROWS; j++)
      for (let i = 0; i < COLS; i++) {
        const k = j * COLS + i;
        const l = h[j * COLS + Math.max(0, i - 1)];
        const r = h[j * COLS + Math.min(COLS - 1, i + 1)];
        const u = h[Math.max(0, j - 1) * COLS + i];
        const d = h[Math.min(ROWS - 1, j + 1) * COLS + i];
        const nx = (l - r) / (2 * CELL);
        const nz = (u - d) / (2 * CELL);
        const s = 1 / Math.hypot(nx, 1, nz);
        n[k * 4] = (nx * s * 0.5 + 0.5) * 255;
        n[k * 4 + 1] = (nz * s * 0.5 + 0.5) * 255;
        // Hollows and brows, for a little more light and shade.
        const curve = (l + r + u + d) / 4 - h[k];
        n[k * 4 + 2] = Math.max(0, Math.min(255, 128 - curve * 26));
        n[k * 4 + 3] = 255;
      }
    this.slopes = new THREE.DataTexture(n, COLS, ROWS);
    this.slopes.magFilter = THREE.LinearFilter;
    this.slopes.minFilter = THREE.LinearMipmapLinearFilter;
    this.slopes.generateMipmaps = true;
    this.slopes.anisotropy = 4;
    this.slopes.needsUpdate = true;
    this.tops = new THREE.DataTexture(
      new Uint16Array(h.length),
      COLS,
      ROWS,
      THREE.RedFormat,
      THREE.HalfFloatType,
    );
    this.tops.magFilter = this.tops.minFilter = THREE.LinearFilter;
    this.green = new THREE.DataTexture(this.greenBytes, GCOLS, GROWS);
    this.green.magFilter = this.green.minFilter = THREE.LinearFilter;
    this.green.needsUpdate = true;
    this.uniforms = {
      uHeights: { value: this.heights },
      uSlopes: { value: this.slopes },
      uTops: { value: this.tops },
      uGreen: { value: this.green },
      uGrain: { value: this.grain },
      uMap: { value: map },
      uTiles: { value: colour },
      uReliefs: { value: relief },
      uShade: { value: Array.from({ length: SHADES }, () => new THREE.Vector4(0, -999, 0, 0)) },
      /** snow line, how far the river runs, extra snow on the pass, hour is night */
      uLand: { value: new THREE.Vector4(720, 0, 0, 0) },
    };
  }

  sun(dir: THREE.Vector3) {
    this.tops.image.data = shadowTops(this.h, dir) as unknown as Uint8Array;
    this.tops.needsUpdate = true;
  }

  /** green 0..1, burnt 0..1 */
  grow(green: Float32Array, scorch?: (x: number, z: number) => number) {
    const b = this.greenBytes;
    for (let k = 0; k < green.length; k++) {
      b[k * 4] = green[k] * 255;
      if (scorch) {
        const x = ((k % GCOLS) + 0.5) * 16;
        const z = (Math.floor(k / GCOLS) + 0.5) * 16;
        b[k * 4 + 1] = scorch(x, z) * 255;
      }
    }
    this.green.needsUpdate = true;
  }

  dispose() {
    for (const t of [this.heights, this.slopes, this.tops, this.green, this.grain]) t.dispose();
  }
}

function rings(half: number, levels: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const hole = half / 2 - 2;
  for (let l = 0; l < levels; l++) {
    const base = pos.length / 3;
    const n = half * 2 + 1;
    for (let j = -half; j <= half; j++) for (let i = -half; i <= half; i++) pos.push(i, l, j);
    for (let j = -half; j < half; j++)
      for (let i = -half; i < half; i++) {
        if (l && i >= -hole && i < hole && j >= -hole && j < hole) continue;
        const a = base + (j + half) * n + i + half;
        // Turn every other square the other way, or slopes look combed.
        if ((i + j) & 1) idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
        else idx.push(a, a + n, a + n + 1, a, a + n + 1, a + 1);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

export class Land {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly eye = { value: new THREE.Vector4() };

  constructor(ground: Ground, light: Record<string, THREE.IUniform>, half: number, fine: boolean) {
    const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    this.eye.value.w = half;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, light, ground.uniforms, { uEye: this.eye });
      s.vertexShader = s.vertexShader
        .replace(
          "#include <common>",
          /* glsl */ `#include <common>
uniform highp sampler2D uHeights;
uniform vec4 uEye;
varying vec3 vAt;
float tall(ivec2 c) { return texelFetch(uHeights, clamp(c, ivec2(0), ivec2(${COLS - 1}, ${ROWS - 1})), 0).r; }
float lift(vec2 xz) {
  vec2 q = xz / ${CELL.toFixed(1)};
  vec2 f = fract(q);
  ivec2 c = ivec2(floor(q));
  return mix(mix(tall(c), tall(c + ivec2(1, 0)), f.x), mix(tall(c + ivec2(0, 1)), tall(c + ivec2(1, 1)), f.x), f.y);
}`,
        )
        .replace("#include <beginnormal_vertex>", "vec3 objectNormal = vec3(0., 1., 0.);")
        .replace(
          "#include <begin_vertex>",
          /* glsl */ `
float cell = ${CELL.toFixed(1)} * exp2(position.y);
vec2 mid = floor(uEye.xy / (2. * cell)) * 2. * cell;
vec2 xz = mid + position.xz * cell;
float h = lift(xz);
// The outer edge of a ring takes the shape of the next one out.
float rim = max(abs(position.x), abs(position.z));
float k = smoothstep(uEye.w - 6., uEye.w - 1., rim);
if (k > 0.) {
  float c2 = cell * 2.;
  vec2 q = floor(xz / c2) * c2;
  vec2 f = (xz - q) / c2;
  float far = mix(mix(lift(q), lift(q + vec2(c2, 0.)), f.x), mix(lift(q + vec2(0., c2)), lift(q + c2), f.x), f.y);
  h = mix(h, far, k);
}
// Under a finer ring, keep out of its way.
if (position.y > .5) {
  float c0 = cell * .5;
  vec2 m0 = floor(uEye.xy / (2. * c0)) * 2. * c0;
  vec2 d = abs(xz - m0) / c0;
  if (max(d.x, d.y) < uEye.w - 1.5) h -= cell * 1.6;
}
vec3 transformed = vec3(xz.x, h, xz.y);
vAt = transformed;`,
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          "#include <common>",
          /* glsl */ `#include <common>
precision highp sampler2DArray;
uniform sampler2D uSlopes, uMap;
uniform sampler2DArray uTiles, uReliefs;
varying vec3 vAt;
${LIGHT}
${GROUND}
vec3 landColour, landRelief;
float landRough, landShade, landWet;
void tile(vec2 uv, float layer, float w, inout vec3 c, inout vec3 r) {
  if (w < .01) return;
  c += texture(uTiles, vec3(uv, layer)).rgb * w;
  r += texture(uReliefs, vec3(uv, layer)).rgb * w;
}`,
        )
        .replace(
          "#include <map_fragment>",
          /* glsl */ `
vec2 huv = (vAt.xz / ${CELL.toFixed(1)} + .5) / vec2(${COLS}., ${ROWS}.);
vec4 sl = texture2D(uSlopes, huv);
vec3 wide = vec3(sl.r * 2. - 1., 0., sl.g * 2. - 1.);
wide.y = sqrt(max(1. - dot(wide.xz, wide.xz), .02));
wide = normalize(wide);
vec4 land = texture2D(uMap, vAt.xz / vec2(${WIDTH}., ${LENGTH}.));
vec4 g1 = texture2D(uGrain, vAt.xz / 370.);
vec4 g2 = texture2D(uGrain, vAt.xz / 47.);
vec2 gb = texture2D(uGreen, vAt.xz / vec2(${WIDTH}., ${LENGTH}.)).rg;
float n1 = g1.r * .6 + g2.g * .4;
float away = length(vAt - cameraPosition);

float steep = smoothstep(.80, .64, wide.y + (g2.r - .5) * .16);
float snow = smoothstep(-28., 28., vAt.y - uLand.x + (n1 - .5) * 120. + (wide.y - .8) * 90.) * smoothstep(.45, .7, wide.y);
// Green creeps in along patches, not as a wash.
float live = smoothstep(.30, .62, gb.r * 1.15 + (n1 - .5) * .55);
float bank = land.a;
float pebble = smoothstep(.80, .93, bank + (g2.b - .5) * .22) * step(bank, .999);
float litter = smoothstep(.25, .6, land.r + (g2.a - .5) * .4) * (.35 + .65 * live);
float bare = 1.;
float wSnow = snow * (1. - steep * .8);
float wRock = steep * (1. - wSnow);
bare -= wSnow + wRock;
float wPeb = bare * pebble; bare -= wPeb;
float wLit = bare * litter * (1. - land.g); bare -= wLit;
float wGrass = bare * live; bare -= wGrass;
float crack = smoothstep(.42, .62, g1.b + (.5 - g2.r) * .3 + smoothstep(.999, 1., bank) * 2.) * (1. - land.g);
float wCrack = bare * crack, wDry = bare - wCrack;

vec3 c = vec3(0.), r = vec3(0.);
vec2 p = vAt.xz;
float nearK = smoothstep(260., 60., away);
if (wRock > .01) {
  vec3 b = pow(abs(wide), vec3(4.)); b.y *= .3; b /= b.x + b.y + b.z;
  tile(vec2(vAt.z, -vAt.y) / 22., 3., wRock * b.x, c, r);
  tile(vec2(vAt.x, -vAt.y) / 22., 3., wRock * b.z, c, r);
  tile(p / 22., 3., wRock * b.y, c, r);
}
tile(p / 9., 4., wSnow, c, r);
tile(p / 5., 6., wPeb, c, r);
tile(p / 6., 5., wLit, c, r);
tile(p / 5.5, 2., wGrass, c, r);
tile(p / 11., 0., wCrack, c, r);
tile(p / 7., 1., wDry, c, r);
landRelief = r;
// From far off, tiles would show as a pattern: fade to their own average tone, keep the broad mottling.
vec3 mean = wRock * vec3(.27, .255, .235) + wSnow * vec3(.8, .81, .83) + wPeb * vec3(.25, .24, .22)
          + wLit * vec3(.13, .105, .07) + wGrass * vec3(.095, .118, .046) + wCrack * vec3(.45, .345, .25) + wDry * vec3(.34, .29, .22);
c = mix(mean, c, .35 + .65 * nearK);
c *= .66 + .68 * mix(g1.g, g2.r, .4);
vec3 dryTone = mix(vec3(.96, .80, .62), vec3(1.05, .74, .50), g1.a);
vec3 liveTone = mix(vec3(.88, 1.08, .55), vec3(1.25, 1.12, .60), smoothstep(.3, .8, g1.g));
c *= mix(vec3(1.), dryTone, bare);
c = mix(c, c * liveTone * 1.12, wGrass);
// Terraces: strips of different crops, or bare furrows.
float strip = floor(vAt.y / 5. + .2);
float pickc = fract(sin(strip * 91.7 + floor(vAt.x / 90.) * 17.3) * 4375.5);
float rows = .5 + .5 * sin((vAt.x * wide.z - vAt.z * wide.x) / max(length(wide.xz), .08) * .0 + dot(p, normalize(wide.xz + vec2(.001, .002))) * 3.4);
vec3 crop = pickc < .3 ? vec3(.30, .29, .06) : pickc < .55 ? vec3(.12, .20, .045) : pickc < .8 ? vec3(.17, .23, .06) : vec3(.36, .27, .09);
float fk = land.g * (1. - steep);
c = mix(c, mix(c * .82, crop, live) * (.72 + .5 * mix(.5, rows, smoothstep(320., 90., away))) * (.8 + .4 * g2.g), fk * .9);
// Fire leaves it black.
c = mix(c, vec3(.022, .019, .017) * (.6 + .8 * g2.r), smoothstep(.2, .7, gb.g + (g2.r - .5) * .5) * .92);
// Damp by the river once it runs.
landWet = smoothstep(.62, .95, bank) * smoothstep(uLand.y + 30., uLand.y - 30., vAt.z) * step(.5, uLand.y);
c *= 1. - .45 * landWet * (1. - wSnow);
landShade = land.b * land.b * (.62 + .76 * sl.b);
landRough = mix(.92, .5, landWet);
landColour = c;
diffuseColor.rgb = c;`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          "float roughnessFactor = mix(landRough, landRelief.b, .4);",
        )
        .replace(
          "#include <normal_fragment_maps>",
          /* glsl */ `
vec2 bump = (landRelief.rg * 2. - 1.) * (.30 + .70 * nearK);
${fine ? "bump += (texture2D(uGrain, vAt.xz / 23.).rg - .5) * .5 * steep; bump += (g2.rg - .5) * .35;" : ""}
vec3 world = normalize(wide + vec3(bump.x, 0., -bump.y) * mix(1., .9, steep));
normal = normalize((viewMatrix * vec4(world, 0.)).xyz);`,
        )
        .replace(
          "#include <lights_fragment_end>",
          /* glsl */ `#include <lights_fragment_end>
float sunny = sunAt(vAt);
reflectedLight.directDiffuse *= sunny * (.55 + .45 * landShade);
reflectedLight.directSpecular *= sunny;
reflectedLight.indirectDiffuse *= landShade;
reflectedLight.indirectSpecular *= landShade * landShade;`,
        )
        .replace(
          "#include <opaque_fragment>",
          /* glsl */ `
outgoingLight += landColour * flashLight(vAt, world);
outgoingLight = throughAir(outgoingLight, vAt);
// The sea of clouds laps at the cliffs.
outgoingLight = mix(outgoingLight, seaAt(vAt), smoothstep(${(SEA + 46).toFixed(1)}, ${(SEA + 4).toFixed(1)}, vAt.y + (g1.r - .5) * 46.));
#include <opaque_fragment>`,
        )
        .replace("vec3 landColour,", `${SEAGLSL}\nvec3 landColour,`);
    };
    m.customProgramCacheKey = () => `skyherd-land-${fine}`;
    this.mesh = new THREE.Mesh(rings(half, 6), m);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
  }

  follow(eye: THREE.Vector3) {
    this.eye.value.x = Math.max(-200, Math.min(WIDTH + 200, eye.x));
    this.eye.value.y = Math.max(-200, Math.min(LENGTH + 200, eye.z));
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
