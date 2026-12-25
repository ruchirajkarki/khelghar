/**
 * The dunes. One mesh of nested squares, fine under your feet and coarse at the
 * horizon, reads its height from the very grid the rules ride on, so what you
 * see is what you slide over. The shader does the rest: ripples from a real
 * photograph of wind-blown sand, slip faces, long shadows, trails, blown grains.
 */
import { GLASS, GRID, type Land, SINK, WORLD } from "@khelghar/sandhook";
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  FloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardMaterial,
  NearestFilter,
  RedFormat,
  RepeatWrapping,
  RGBAFormat,
  ShaderChunk,
  type Texture,
  UnsignedByteType,
  Vector3,
  Vector4,
  type WebGLRenderer,
} from "three";
import { AIR_HEAD, air } from "./air";
import { type Look, SANDS, sunWay } from "./look";
import { SPAN, type Trails } from "./trails";

/** Cells to each side of the middle, per square; and how many squares. */
const HALF = 32;
const RINGS = 6;
/** Side of the baked map of slopes and shade. */
const MAP = 1024;

/** Where the sun reaches, shared with everything that stands on the sand. */
export const ground = { uLandMap: { value: null as Texture | null } };

/** The square round your feet, always drawn, and the wide ones round it, cut like a cake. */
const SLICES = 24;
const REACH = [24, 34, 48, 70, 110, 200, 450, 1000];
function nested(near: boolean): { shape: BufferGeometry; starts: number[] } {
  const at: number[] = [];
  const slices: number[][] = Array.from({ length: SLICES }, () => []);
  for (let ring = near ? 0 : 1; ring < (near ? 1 : RINGS); ring++) {
    const size = 2 ** ring;
    const base = at.length / 3;
    const side = HALF * 2 + 1;
    for (let j = -HALF; j <= HALF; j++)
      for (let i = -HALF; i <= HALF; i++) at.push(i * size, size, j * size);
    // Leave out the middle, which the finer square covers. They overlap by two cells on the same surface, so no crack can show.
    const hole = ring ? HALF / 2 - 2 : 0;
    for (let j = -HALF; j < HALF; j++) {
      for (let i = -HALF; i < HALF; i++) {
        if (i >= -hole && i < hole && j >= -hole && j < hole) continue;
        const turn = Math.atan2(j + 0.5, i + 0.5) / (Math.PI * 2) + 1;
        const index = slices[Math.floor(turn * SLICES) % SLICES];
        const a = base + (j + HALF) * side + i + HALF;
        const flip = (i + j) & 1;
        if (flip) index.push(a, a + side, a + 1, a + 1, a + side, a + side + 1);
        else index.push(a, a + side, a + side + 1, a, a + side + 1, a + 1);
      }
    }
  }
  // The slices go round twice, so any run of them lies in one piece.
  const index: number[] = [];
  const starts: number[] = [];
  for (let i = 0; i < (near ? 1 : 2) * SLICES; i++) {
    starts.push(index.length);
    for (const v of slices[i % SLICES]) index.push(v);
  }
  starts.push(index.length);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(at), 3));
  g.setAttribute(
    "normal",
    new BufferAttribute(
      new Float32Array(at.length).map((_, k) => (k % 3 === 1 ? 1 : 0)),
      3,
    ),
  );
  g.setIndex(index);
  return { shape: g, starts };
}

const HEIGHT = /* glsl */ `
uniform highp sampler2D uGrid; uniform sampler2D uTrail; uniform vec4 uSwell; uniform float uPhase; uniform vec3 uEye;
float cellAt(ivec2 c) { return texelFetch(uGrid, c & ${GRID - 1}, 0).r; }
float landHeight(vec2 p) {
  vec2 q = p / ${(WORLD / GRID).toFixed(1)};
  vec2 f = floor(q); vec2 u = q - f; ivec2 c = ivec2(f);
  vec2 v = 1.0 - u;
  vec2 w0 = v * v * v / 6.0;
  vec2 w1 = (3.0 * u * u * u - 6.0 * u * u + 4.0) / 6.0;
  vec2 w3 = u * u * u / 6.0;
  vec2 w2 = 1.0 - w0 - w1 - w3;
  float h = 0.0;
  for (int j = 0; j < 4; j++) {
    float r = w0.x * cellAt(c + ivec2(-1, j - 1)) + w1.x * cellAt(c + ivec2(0, j - 1)) + w2.x * cellAt(c + ivec2(1, j - 1)) + w3.x * cellAt(c + ivec2(2, j - 1));
    h += r * (j == 0 ? w0.y : j == 1 ? w1.y : j == 2 ? w2.y : w3.y);
  }
  return h + sin(((p.x * uSwell.y + p.y * uSwell.z) / ${WORLD.toFixed(1)} - uPhase) * 6.2831853) * uSwell.x;
}
`;

export class Sand {
  readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  private wide: Mesh<BufferGeometry, MeshStandardMaterial>;
  private starts: number[];
  readonly uniforms;
  private grid: DataTexture;
  private map: DataTexture;
  private land: Land;

  constructor(
    land: Land,
    look: Look,
    trails: Trails,
    ripple: Texture,
    grain: Texture,
    fine: boolean,
  ) {
    this.land = land;
    this.grid = new DataTexture(
      land.grid as Float32Array<ArrayBuffer>,
      GRID,
      GRID,
      RedFormat,
      FloatType,
    );
    this.grid.minFilter = this.grid.magFilter = NearestFilter;
    this.grid.needsUpdate = true;
    this.map = new DataTexture(
      new Uint8Array(MAP * MAP * 4),
      MAP,
      MAP,
      RGBAFormat,
      UnsignedByteType,
    );
    this.map.wrapS = this.map.wrapT = RepeatWrapping;
    this.map.magFilter = LinearFilter;
    this.map.minFilter = LinearMipmapLinearFilter;
    this.map.generateMipmaps = true;
    this.map.anisotropy = 4;
    ground.uLandMap.value = this.map;
    const s = land.swell;
    const col = SANDS[land.spec.style];
    this.uniforms = {
      uGrid: { value: this.grid },
      uTrail: { value: trails.target.texture },
      uSwell: { value: new Vector4(s?.height ?? 0, s?.nx ?? 0, s?.nz ?? 0, 0) },
      uPhase: { value: 0 },
      uEye: { value: new Vector3() },
      uRipple: { value: ripple },
      uGrain: { value: grain },
      uSand: { value: new Color().copy(col.sand) },
      uDeep: { value: new Color().copy(col.deep) },
      uShine: { value: look.shine },
      uCliff: { value: land.spec.style === "chasms" ? 1 : 0 },
      uWind: { value: land.spec.style === "storm" ? 0.9 : 0.2 },
    };
    const material = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
    material.defines = { ...material.defines, ...(fine ? { FINE: "" } : {}) };
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, air, ground, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>\n${HEIGHT}\nvarying vec3 vAt;`)
        .replace(
          "#include <begin_vertex>",
          /* glsl */ `
          float size = position.y;
          vec2 mid = floor(uEye.xz / (size * 2.0)) * size * 2.0;
          vec2 p = mid + position.xz;
          // Towards the edge of each square its odd points slide onto the coarser one.
          vec2 off = abs(p - uEye.xz) / (size * ${HALF.toFixed(1)});
          float fold = smoothstep(0.68, 0.92, max(off.x, off.y));
          vec2 odd = fract(p / size * 0.5) * 2.0 * size;
          vec2 q = p - odd;
          float h = mix(landHeight(p), landHeight(p - odd * fold), step(0.001, fold));
          p = mix(p, q, fold);
          if (size < 3.0) {
            vec2 away = abs(p - uEye.xz) / ${(SPAN / 2).toFixed(1)};
            h += texture2D(uTrail, p / ${SPAN.toFixed(1)}).r * (1.0 - smoothstep(0.8, 0.95, max(away.x, away.y)));
          }
          vec3 transformed = vec3(p.x, h, p.y);
          vAt = transformed;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          /* glsl */ `#include <common>
          varying vec3 vAt;
          uniform sampler2D uLandMap; uniform sampler2D uRipple; uniform sampler2D uGrain; uniform sampler2D uTrail;
          uniform vec3 uSand; uniform vec3 uDeep; uniform vec3 uEye; uniform vec4 uSwell; uniform float uPhase;
          uniform float uShine; uniform float uCliff; uniform float uWind;
          ${AIR_HEAD}
          float hs(vec2 p){ p = mod(p, 283.0); p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
          float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
            return mix(mix(hs(i), hs(i+vec2(1,0)), f.x), mix(hs(i+vec2(0,1)), hs(i+vec2(1,1)), f.x), f.y); }
          float sunShade; float glassy; float stirred; float steep; float deepDown = 0.0;`,
        )
        .replace(
          "#include <color_fragment>",
          /* glsl */ `
          vec4 lm = texture2D(uLandMap, vAt.xz / ${WORLD.toFixed(1)});
          float far = distance(vAt, cameraPosition);
          vec3 N = vec3(lm.r * 2.0 - 1.0, 0.0, lm.g * 2.0 - 1.0);
          N.y = sqrt(max(0.02, 1.0 - N.x * N.x - N.z * N.z));
          if (uSwell.x > 0.01) {
            float a = ((vAt.x * uSwell.y + vAt.z * uSwell.z) / ${WORLD.toFixed(1)} - uPhase) * 6.2831853;
            vec2 k = uSwell.yz * (6.2831853 / ${WORLD.toFixed(1)}) * cos(a) * uSwell.x;
            N = normalize(N - vec3(k.x, 0.0, k.y) * N.y);
          }
          sunShade = lm.b;
          steep = 1.0 - N.y;
          float kind = lm.a;
          glassy = smoothstep(0.7, 0.86, kind + (ns(vAt.xz * 0.9) - 0.5) * 0.16);
          float loose = 1.0 - smoothstep(0.12, 0.3, kind);
          float slip = smoothstep(0.055, 0.12, steep);
          // Ripples lie across the wind and bend round the dunes.
          vec2 bend = vAt.xz + N.xz * 3.0;
          vec4 r1 = texture2D(uRipple, bend * 0.19);
          vec2 rip = vec2(r1.r, r1.a) * 2.0 - 1.0;
          float tone = texture2D(uGrain, vAt.xz * 0.083).r;
          #ifdef FINE
            vec4 r2 = texture2D(uRipple, mat2(0.8, -0.6, 0.6, 0.8) * bend * 0.041);
            rip = rip * 0.8 + (vec2(r2.r, r2.a) * 2.0 - 1.0) * 0.75;
            tone = tone * 0.6 + texture2D(uGrain, vAt.xz * 0.0131).r * 0.4;
          #endif
          float calm = (1.0 - slip * 0.8) * (1.0 - glassy) * (1.0 - smoothstep(60.0, 420.0, far) * 0.75);
          vec3 T = normalize(vec3(N.y, -N.x, 0.0));
          vec3 B = cross(T, N);
          vec3 D = (T * rip.x - B * rip.y) * 0.62 * calm;
          // Sand that has just slid stands in long streaks down the face.
          vec2 down = normalize(N.xz + 1e-4);
          float run = ns(vec2(dot(vAt.xz, vec2(-down.y, down.x)) * 1.6, dot(vAt.xz, down) * 0.16));
          D += T * (run - 0.5) * 0.3 * slip * (1.0 - smoothstep(40.0, 160.0, far));
          // Trails.
          vec2 away = abs(vAt.xz - uEye.xz) / ${(SPAN / 2).toFixed(1)};
          float here = 1.0 - smoothstep(0.8, 0.95, max(away.x, away.y));
          stirred = 0.0;
          if (here > 0.0) {
            vec2 tuv = vAt.xz / ${SPAN.toFixed(1)};
            float px = ${(0.22 / SPAN).toFixed(6)};
            vec4 t0 = texture2D(uTrail, tuv);
            float tx = texture2D(uTrail, tuv + vec2(px, 0.0)).r - texture2D(uTrail, tuv - vec2(px, 0.0)).r;
            float tz = texture2D(uTrail, tuv + vec2(0.0, px)).r - texture2D(uTrail, tuv - vec2(0.0, px)).r;
            stirred = clamp(t0.g, 0.0, 1.0) * here;
            D = mix(D, vec3(0.0), stirred * 0.75);
            D -= vec3(tx, 0.0, tz) * here * 1.9;
            D += (T * (ns(vAt.xz * 5.0) - 0.5 + (ns(vAt.xz * 13.0) - 0.5) * 0.7) + B * (ns(vAt.zx * 5.0 + 3.7) - 0.5 + (ns(vAt.zx * 13.0) - 0.5) * 0.7)) * stirred * 0.55 * (1.0 - smoothstep(12.0, 45.0, far));
            sunShade *= 1.0 - clamp(-t0.r * 0.35, 0.0, 0.3) * here;
          }
          vec3 bump = normalize(N + D);
          vec3 sand = mix(uDeep, uSand, clamp(0.74 + (tone - 0.5) * 0.9 - slip * 0.22 + rip.y * 0.1 * calm, 0.0, 1.0));
          sand = mix(sand, uDeep * 0.92, stirred * 0.3);
          // Darker, heavier grains gather in the troughs.
          sand *= 1.0 - 0.16 * smoothstep(0.1, -0.5, rip.x) * calm;
          // Soft sand has flowed: long lazy folds, darker where it dips, and no ripples to speak of.
          float flow = ns(vec2(vAt.x * 0.05 + ns(vAt.xz * 0.03) * 4.0, vAt.z * 0.11));
          sand = mix(sand, mix(uDeep, uSand, 0.35 + 0.75 * smoothstep(0.15, 0.8, flow)), loose * 0.85);
          if (uCliff > 0.5) {
            float wall = smoothstep(0.22, 0.42, steep);
            float bed = ns(vec2(vAt.y * 1.7 + ns(vAt.xz * 0.12) * 3.0, 1.0)) * 0.6 + ns(vec2(vAt.y * 6.0, vAt.x * 0.05)) * 0.4;
            // The way down goes dark, or it isn't a drop.
            float drop = smoothstep(6.0, -34.0, vAt.y);
            sand = mix(sand, mix(vec3(0.24, 0.09, 0.05), vec3(0.72, 0.40, 0.22), smoothstep(0.2, 0.8, bed)), wall) * (1.0 - 0.86 * drop);
            deepDown = max(wall, drop);
            bump = normalize(bump + vec3(ns(vAt.yz * 1.3) - 0.5, bed - 0.5, ns(vAt.yx * 1.3) - 0.5) * wall * 0.9);
          }
          if (glassy > 0.0) {
            // Sand that lightning melted: dark green, crazed, full of light.
            vec2 g = vAt.xz * 0.8; vec2 gi = floor(g); float e = 9.0, e2 = 9.0;
            for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 c = gi + vec2(float(i), float(j));
              float d = distance(g, c + vec2(hs(c), hs(c + 7.7))); if (d < e) { e2 = e; e = d; } else if (d < e2) e2 = d; }
            float crack = (1.0 - smoothstep(0.0, 0.035, e2 - e)) * smoothstep(0.35, 0.65, ns(vAt.xz * 0.5 + 4.0));
            vec3 melt = mix(vec3(0.022, 0.05, 0.034), vec3(0.15, 0.17, 0.085), ns(vAt.xz * 0.16) * 0.7 + ns(vAt.xz * 0.9) * 0.3);
            sand = mix(sand, mix(melt, vec3(0.5, 0.54, 0.4), crack * 0.4), glassy);
            bump = normalize(bump + vec3(ns(vAt.xz * 1.1) - 0.5, 0.0, ns(vAt.zx * 1.1 + 9.0) - 0.5) * 0.2 * glassy + vec3(crack * 0.25) * glassy);
          }
          diffuseColor.rgb = sand;
          `,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          "float roughnessFactor = mix(0.96, 0.12, glassy);",
        )
        .replace(
          "#include <normal_fragment_maps>",
          "normal = normalize((viewMatrix * vec4(bump, 0.0)).xyz);",
        )
        .replace(
          "#include <lights_fragment_begin>",
          ShaderChunk.lights_fragment_begin.replace(
            "getDirectionalLightInfo( directionalLight, directLight );",
            "getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= sunShade;",
          ),
        )
        .replace(
          "#include <opaque_fragment>",
          /* glsl */ `
          vec3 look = normalize(cameraPosition - vAt);
          #ifdef FINE
            // Single grains that happen to face you.
            if (far < 40.0) {
              vec2 gc = floor(vAt.xz * 26.0);
              float gl = hs(gc);
              vec3 facet = normalize(bump + (vec3(hs(gc + 1.3), hs(gc + 2.9), hs(gc + 4.1)) - 0.5) * 1.1);
              float hit = pow(max(dot(facet, normalize(look + uSun)), 0.0), 180.0);
              outgoingLight += uGlow * hit * step(0.93, gl) * 2.2 * sunShade * (1.0 - smoothstep(14.0, 40.0, far));
            }
          #endif
          // Light creeps through a crest towards you when the sun is behind it.
          float rimLit = pow(1.0 - max(dot(look, N), 0.0), 4.0) * max(dot(-look, uSun), 0.0);
          outgoingLight += uGlow * diffuseColor.rgb * rimLit * 0.55 * sunShade * (1.0 - glassy);
          // Snakes of blown sand, low over the ground.
          vec2 w = vec2(dot(vAt.xz, vec2(0.94, 0.34)), dot(vAt.xz, vec2(-0.34, 0.94)));
          float snake = ns(vec2(w.x * 0.045 - uTime * 0.62, w.y * 0.32 + ns(vec2(w.x * 0.03 - uTime * 0.3, w.y * 0.05)) * 3.0));
          snake = smoothstep(0.62, 0.95, snake) * smoothstep(3.0, 14.0, far) * (1.0 - smoothstep(120.0, 420.0, far));
          outgoingLight = mix(outgoingLight, mix(uHaze, uGlow, 0.25) * (0.55 + 0.45 * sunShade), snake * uWind * (1.0 - glassy) * (1.0 - deepDown));
          // Night sand glows where it has been stirred.
          float lit = stirred * stirred * (0.25 + 0.75 * smoothstep(-0.35, 0.45, rip.x + rip.y * 0.4)) * (0.45 + 0.9 * ns(vAt.xz * 1.7 + uTime * 0.12));
          outgoingLight += mix(vec3(0.02, 0.24, 0.32), vec3(0.16, 0.72, 0.70), lit) * uShine * lit * 0.85;
          #include <opaque_fragment>
          gl_FragColor.rgb = throughAir(gl_FragColor.rgb, vAt, cameraPosition);`,
        );
    };
    const wide = nested(false);
    this.starts = wide.starts;
    this.wide = new Mesh(wide.shape, material);
    this.mesh = new Mesh(nested(true).shape, material);
    this.mesh.add(this.wide);
    for (const o of [this.mesh, this.wide]) {
      o.frustumCulled = false;
      o.receiveShadow = true;
    }
  }

  /** Slopes and long shadows, worked out a band at a time so the page stays alive. */
  *bake(look: Look): Generator<number> {
    const { land } = this;
    const sun = sunWay(look);
    const flat = Math.hypot(sun.x, sun.z);
    const dx = sun.x / flat;
    const dz = sun.z / flat;
    const rise = sun.y / flat;
    const px = this.map.image.data as Uint8Array;
    const h = new Float32Array(MAP * MAP);
    const unit = WORLD / MAP;
    const swell = land.swell;
    land.swell = null;
    for (let j = 0; j < MAP; j++) {
      for (let i = 0; i < MAP; i++) h[j * MAP + i] = land.height(i * unit, j * unit);
      if (j % 32 === 31) yield (j / MAP) * 0.5;
    }
    land.swell = swell;
    const m = MAP - 1;
    for (let j = 0; j < MAP; j++) {
      for (let i = 0; i < MAP; i++) {
        const k = j * MAP + i;
        const gx = (h[j * MAP + ((i + 1) & m)] - h[j * MAP + ((i - 1) & m)]) / (2 * unit);
        const gz = (h[((j + 1) & m) * MAP + i] - h[((j - 1) & m) * MAP + i]) / (2 * unit);
        const l = 1 / Math.sqrt(gx * gx + gz * gz + 1);
        // Walk towards the sun: how far over the ground does its light pass?
        let clear = 1;
        const from = h[k] + 0.25;
        for (let s = 1.6, t = 0; t < 26; t++, s *= 1.17) {
          const x = Math.round(i + dx * s) & m;
          const z = Math.round(j + dz * s) & m;
          const over = from + s * unit * rise - h[z * MAP + x];
          // The sun is wide, so shadows soften with distance.
          const c = 0.5 + over / (s * unit * 0.07 + 0.3);
          if (c < clear) clear = c;
          if (clear <= 0) break;
        }
        const g = land.under(i * unit, j * unit);
        px[k * 4] = (-gx * l * 0.5 + 0.5) * 255;
        px[k * 4 + 1] = (-gz * l * 0.5 + 0.5) * 255;
        px[k * 4 + 2] = Math.max(0, Math.min(1, clear)) * 255;
        px[k * 4 + 3] = g === GLASS ? 255 : g === SINK ? 0 : 128;
      }
      if (j % 32 === 31) yield 0.5 + (j / MAP) * 0.5;
    }
    this.map.needsUpdate = true;
  }

  /** Lightning struck here: melt the sand in the picture as well. */
  fuse(renderer: WebGLRenderer, x: number, z: number, r = 2.6) {
    void renderer;
    const px = this.map.image.data as Uint8Array;
    const unit = WORLD / MAP;
    const n = Math.ceil(r / unit);
    const ci = Math.round(x / unit);
    const cj = Math.round(z / unit);
    for (let j = -n; j <= n; j++)
      for (let i = -n; i <= n; i++)
        if (i * i + j * j <= n * n)
          px[(((cj + j) & (MAP - 1)) * MAP + ((ci + i) & (MAP - 1))) * 4 + 3] = 255;
    this.map.needsUpdate = true;
  }

  /** `look` and `half`: which way the camera faces and how far to each side it sees. */
  update(eye: Vector3, focusX: number, focusZ: number, look: Vector3, half: number) {
    this.slice(eye.x - focusX, eye.z - focusZ, look, half);
    const s = this.land.swell;
    this.uniforms.uEye.value.set(focusX, eye.y, focusZ);
    if (s) this.uniforms.uSwell.value.set(s.height, s.nx, s.nz, 0);
    this.uniforms.uPhase.value = this.land.phase % 1;
  }

  /** Draw only the slices of far ground that the camera can see. */
  private slice(ex: number, ez: number, look: Vector3, half: number) {
    const g = this.wide.geometry;
    const flat = Math.hypot(look.x, look.z);
    // Looking down at your feet you see all round.
    if (flat < 0.72 || Math.hypot(ex, ez) > 90) {
      g.setDrawRange(0, this.starts[SLICES]);
      return;
    }
    const edge = Math.cos(Math.min(3, half + 0.3));
    const sees = (i: number) => {
      for (let k = 0; k <= 2; k++) {
        const t = ((i + k / 2) / SLICES) * Math.PI * 2;
        for (const far of REACH) {
          const x = Math.cos(t) * far - ex;
          const z = Math.sin(t) * far - ez;
          const d = Math.hypot(x, z);
          if (d < 16 || x * look.x + z * look.z > d * flat * edge) return true;
        }
      }
      return false;
    };
    const mid = Math.floor((Math.atan2(look.z, look.x) / (Math.PI * 2) + 1) * SLICES) % SLICES;
    let left = 0;
    let right = 0;
    for (let i = 1; i <= SLICES / 2; i++) {
      if (sees((mid - i + SLICES) % SLICES)) left = i;
      if (sees((mid + i) % SLICES)) right = i;
    }
    const from = (mid - left + SLICES) % SLICES;
    const many = Math.min(SLICES, left + right + 1);
    g.setDrawRange(this.starts[from], this.starts[from + many] - this.starts[from]);
  }

  dispose() {
    this.wide.geometry.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.grid.dispose();
    this.map.dispose();
    if (ground.uLandMap.value === this.map) ground.uLandMap.value = null;
  }
}
