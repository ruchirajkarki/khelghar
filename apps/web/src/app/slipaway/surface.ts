/**
 * The materials. Rooms, props and the octopus's skin all read the same stack
 * of photographed surfaces, laid flat onto the world, so when Nori keeps still
 * on a tiled floor the grout lines run straight across her.
 */
import { REPEAT } from "@khelghar/slipaway";
import * as THREE from "three";

/** Uniforms every material shares: one object, changed once a frame. */
export class Shared {
  readonly u = {
    uTime: { value: 0 },
    uSurfA: { value: null as THREE.Texture | null },
    uSurfB: { value: null as THREE.Texture | null },
    uRepeat: { value: REPEAT },
    uCaustic: { value: null as THREE.Texture | null },
    uPool: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uPoolY: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, -99, 0, 0)) },
    /** Colour of the murk the camera is in, and how thick. */
    uMurk: { value: new THREE.Vector4(0.01, 0.02, 0.03, 0.012) },
    uRainy: { value: 0 },
  };
  readonly blend: boolean;
  constructor(blend: boolean) {
    this.blend = blend;
    this.u.uCaustic.value = causticTexture();
  }
  dispose() {
    this.u.uCaustic.value?.dispose();
  }
}

/** Light bent by ripples: bright threads round dark cells, tiling. */
function causticTexture(): THREE.Texture {
  const N = 128;
  const data = new Uint8Array(N * N);
  const pts: [number, number][] = [];
  let s = 7;
  const r = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  for (let i = 0; i < 26; i++) pts.push([r() * N, r() * N]);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let a = 1e9;
      let b = 1e9;
      for (const [px, py] of pts) {
        const dx = Math.min(Math.abs(x - px), N - Math.abs(x - px));
        const dy = Math.min(Math.abs(y - py), N - Math.abs(y - py));
        const d = Math.hypot(dx, dy);
        if (d < a) {
          b = a;
          a = d;
        } else if (d < b) b = d;
      }
      data[y * N + x] = Math.round(255 * Math.exp(-(b - a) / 3.4));
    }
  const t = new THREE.DataTexture(data, N, N, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const COMMON = /* glsl */ `
uniform highp sampler2DArray uSurfA;
uniform highp sampler2DArray uSurfB;
uniform float uRepeat[16];
uniform float uTime;
// One flat look at a surface: colour, height, and its slope turned to face out.
void layFlat(int axis, float layer, vec3 p, vec3 n, vec3 dx, vec3 dy, out vec4 ca, out vec3 nr, out float ro) {
  vec2 uv, gx, gy; vec3 T, B, N;
  if (axis == 1) { float s = n.y < 0. ? -1. : 1.; uv = vec2(p.x, p.z * s); gx = vec2(dx.x, dx.z * s); gy = vec2(dy.x, dy.z * s); T = vec3(1., 0., 0.); B = vec3(0., 0., -s); N = vec3(0., s, 0.); }
  else if (axis == 0) { float s = n.x < 0. ? 1. : -1.; uv = vec2(p.z * s, -p.y); gx = vec2(dx.z * s, -dx.y); gy = vec2(dy.z * s, -dy.y); T = vec3(0., 0., s); B = vec3(0., 1., 0.); N = vec3(-s, 0., 0.); }
  else { float s = n.z < 0. ? -1. : 1.; uv = vec2(p.x * s, -p.y); gx = vec2(dx.x * s, -dx.y); gy = vec2(dy.x * s, -dy.y); T = vec3(s, 0., 0.); B = vec3(0., 1., 0.); N = vec3(0., 0., s); }
  float r = 1. / uRepeat[int(layer)];
  ca = textureGrad(uSurfA, vec3(uv * r, layer), gx * r, gy * r);
  vec4 b = textureGrad(uSurfB, vec3(uv * r, layer), gx * r, gy * r);
  vec2 q = vec2(b.r, b.a) * 2. - 1.;
  nr = T * q.x + B * q.y + N * sqrt(max(0.05, 1. - dot(q, q)));
  // Lay the relief over the curve of the thing itself.
  nr = normalize(n + (nr - N) );
  ro = ca.a;
}
void surf(float layer, vec3 p, vec3 n, out vec4 ca, out vec3 nr, out float ro) {
  vec3 a = abs(n); vec3 dx = dFdx(p), dy = dFdy(p);
  int k = a.y >= a.x && a.y >= a.z ? 1 : (a.x >= a.z ? 0 : 2);
  layFlat(k, layer, p, n, dx, dy, ca, nr, ro);
#ifdef SURF_BLEND
  float top = k == 1 ? a.y : (k == 0 ? a.x : a.z);
  a[k] = 0.;
  int j = a.y >= a.x && a.y >= a.z ? 1 : (a.x >= a.z ? 0 : 2);
  float second = a[j];
  float w = smoothstep(0.62, 1., second / top) * .5;
  if (w > 0.02) { vec4 c2; vec3 n2; float r2; layFlat(j, layer, p, n, dx, dy, c2, n2, r2); ca = mix(ca, c2, w); nr = normalize(mix(nr, n2, w)); ro = mix(ro, r2, w); }
#endif
}
`;

const WATER = /* glsl */ `
uniform sampler2D uCaustic;
uniform vec4 uPool[6];
uniform vec4 uPoolY[6];
uniform vec4 uMurk;
// Under water: threads of light, and red lost first as it gets deeper.
vec3 throughWater(vec3 lit, vec3 p, vec3 n) {
  for (int i = 0; i < 6; i++) {
    vec4 b = uPool[i]; vec4 y = uPoolY[i];
    if (p.x > b.x && p.x < b.z && p.z > b.y && p.z < b.w && p.y < y.y && p.y > y.x) {
      float deep = y.y - p.y;
      vec2 q = p.xz * .42 + p.y * vec2(.11, .07);
      float c = min(texture2D(uCaustic, q + uTime * vec2(.021, .013)).r, texture2D(uCaustic, q * 1.31 - uTime * vec2(.017, .023) + .4).r);
      lit *= .82 + (.35 + 2.6 * c * c * 2.) * (.35 + .65 * max(n.y, 0.)) * exp(-deep * .16) * y.z;
      lit *= exp(-min(deep, 6.) * vec3(.24, .06, .035));
      break;
    }
  }
  return lit;
}
vec3 murk(vec3 c, float far) {
  float k = 1. - exp(-far * uMurk.a);
  return mix(c, uMurk.rgb, k);
}
`;

const chunk = (name: keyof typeof THREE.ShaderChunk) => THREE.ShaderChunk[name] as string;

function must(s: string, find: string | RegExp, put: string): string {
  const out = s.replace(find, put);
  if (out === s) throw new Error(`Slipaway shader: ${String(find).slice(0, 60)} not found`);
  return out;
}

/** For baked surfaces the key light only takes away: its shadow, nothing else. */
function bakedLights(): string {
  const all = chunk("lights_fragment_begin");
  const at = all.indexOf("#if ( NUM_DIR_LIGHTS > 0 )");
  const end = all.indexOf("#if ( NUM_RECT_AREA_LIGHTS > 0 )");
  let part = all.slice(at, end);
  part = must(
    part,
    "directLight.color *= ( directLight.visible",
    "keyShade *= ( directLight.visible",
  );
  part = must(part, /RE_Direct\( directLight[^;]*;/, "");
  return `float keyShade = 1.;\n${all.slice(0, at)}${part}${all.slice(end)}`;
}

type Shader = THREE.WebGLProgramParametersWithUniforms;

export interface BakedOptions {
  kind: "walls" | "detail";
  light?: THREE.Texture;
}

/** Walls and everything that stands still, lit by the bake. */
export function bakedMaterial(shared: Shared, o: BakedOptions): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: THREE.FrontSide });
  const map = o.kind === "walls";
  m.defines = {
    ...m.defines,
    ...(shared.blend ? { SURF_BLEND: 1 } : {}),
    ...(map ? { BAKED_MAP: 1 } : {}),
  };
  const own = {
    uBake: { value: o.light ?? null },
    uBakeGain: { value: 1 },
    uLeast: { value: 0.012 },
  };
  m.userData.own = own;
  m.onBeforeCompile = (s: Shader) => {
    Object.assign(s.uniforms, shared.u, own);
    s.vertexShader = must(
      s.vertexShader,
      "#include <common>",
      `#include <common>
      attribute vec4 tint;
      ${map ? "attribute vec2 mapUv; varying vec2 vMap;" : "attribute vec3 lit; varying vec3 vLit;"}
      varying vec3 vP; varying vec3 vN; varying vec4 vTint;`,
    );
    s.vertexShader = must(
      s.vertexShader,
      "#include <begin_vertex>",
      `#include <begin_vertex>
      vP = (modelMatrix * vec4(transformed, 1.)).xyz; vN = objectNormal; vTint = tint;
      ${map ? "vMap = mapUv;" : "vLit = lit;"}`,
    );
    let f = s.fragmentShader;
    f = must(
      f,
      "#include <common>",
      `#include <common>
      ${COMMON}${WATER}
      ${map ? "uniform sampler2D uBake; varying vec2 vMap;" : "varying vec3 vLit;"}
      uniform float uBakeGain; uniform float uLeast; uniform float uRainy;
      varying vec3 vP; varying vec3 vN; varying vec4 vTint;
      vec4 sCol; vec3 sNor; float sRough;`,
    );
    f = must(
      f,
      "#include <map_fragment>",
      `float layer = floor(vTint.a * 255. / 8. + .01);
      surf(layer, vP, normalize(vN), sCol, sNor, sRough);
      diffuseColor.rgb = sCol.rgb * vTint.rgb;`,
    );
    f = must(
      f,
      "#include <roughnessmap_fragment>",
      `float roughnessFactor = clamp(sRough, .12, 1.);
      float wetTop = uRainy * smoothstep(.5, .95, sNor.y);
      roughnessFactor = mix(roughnessFactor, .13, wetTop * .85);
      diffuseColor.rgb *= 1. - .45 * wetTop;`,
    );
    // Steel, ducts and gold are metal; everything else isn't.
    f = must(
      f,
      "#include <metalnessmap_fragment>",
      "float metalnessFactor = layer == 3. ? .92 : layer == 11. ? .75 : 0.;",
    );
    f = must(
      f,
      "#include <normal_fragment_maps>",
      "normal = normalize((viewMatrix * vec4(sNor, 0.)).xyz);",
    );
    f = must(f, "#include <lights_fragment_begin>", bakedLights());
    f = must(
      f,
      "#include <lights_fragment_maps>",
      `vec3 baked = ${map ? "texture2D(uBake, vMap).rgb" : "vLit"};
      baked = baked * baked * 1.5 * uBakeGain * mix(.42, 1., keyShade);
      // Bumps catch the light a little, even though the light is baked flat.
      baked *= 1. + .55 * (sNor.y - normalize(vN).y) + .35 * (dot(sNor, normalize(vec3(.4, .1, .5))) - dot(normalize(vN), normalize(vec3(.4, .1, .5))));
      // Even an unlit corner has a little of the rest of the room in it.
      baked = max(baked, 0.) + uLeast * vec3(.8, .95, 1.1) * (.7 + .3 * sNor.y) * mix(.5, 1., keyShade);
      irradiance += baked * PI;
      #ifdef USE_ENVMAP
        radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * smoothstep(0., .22, dot(baked, vec3(.35, .45, .2)) + metalnessFactor * .1);
        if (metalnessFactor > .5) irradiance *= 1.;
      #endif`,
    );
    f = must(
      f,
      "#include <opaque_fragment>",
      `// Metal has no colour of its own in soft light; give brushed steel some of the bake.
      outgoingLight += metalnessFactor * diffuseColor.rgb * baked * .42;
      outgoingLight = throughWater(outgoingLight, vP, sNor);
      outgoingLight = murk(outgoingLight, length(vViewPosition));
      #include <opaque_fragment>`,
    );
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => `baked-${o.kind}-${shared.blend}`;
  return m;
}

/** Per-thing numbers that change as it moves about: how much light falls on it. */
export interface Lit {
  uLit: { value: number };
  [k: string]: { value: unknown };
}

const DYNAMIC_END = `outgoingLight = throughWater(outgoingLight, vP, (vec4(normal, 0.) * viewMatrix).xyz);
      outgoingLight = murk(outgoingLight, length(vViewPosition));
      #include <opaque_fragment>`;

/** Ambient light for things that move: the room's own reflection, dimmed to where they stand. */
const DYNAMIC_MAPS = must(
  chunk("lights_fragment_maps"),
  "radiance += iblRadiance;",
  "iblIrradiance *= uLit; radiance += iblRadiance * uLit;",
);

/** Doors, levers, keys: things made of the same surfaces, that move. */
export function movingMaterial(shared: Shared): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  const own: Lit = { uLit: { value: 1 } };
  m.userData.own = own;
  m.onBeforeCompile = (s: Shader) => {
    Object.assign(s.uniforms, shared.u, own);
    s.vertexShader = must(
      s.vertexShader,
      "#include <common>",
      "#include <common>\nattribute vec4 tint; varying vec3 vP; varying vec3 vL; varying vec3 vN; varying vec4 vTint;",
    );
    s.vertexShader = must(
      s.vertexShader,
      "#include <begin_vertex>",
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vP = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;
      #else
        vP = (modelMatrix * vec4(transformed, 1.)).xyz;
      #endif
      vL = transformed; vN = objectNormal; vTint = tint;`,
    );
    let f = s.fragmentShader;
    f = must(
      f,
      "#include <common>",
      `#include <common>\n${COMMON}${WATER}\nuniform float uLit; varying vec3 vP; varying vec3 vL; varying vec3 vN; varying vec4 vTint; vec4 sCol; vec3 sNor; float sRough;`,
    );
    f = must(
      f,
      "#include <map_fragment>",
      "float layer = floor(vTint.a * 255. / 8. + .01);\nvec3 ln = normalize(vN);\nsurf(layer, vL, ln, sCol, sNor, sRough);\ndiffuseColor.rgb = sCol.rgb * vTint.rgb;",
    );
    f = must(
      f,
      "#include <roughnessmap_fragment>",
      "float roughnessFactor = clamp(sRough, .14, 1.);",
    );
    f = must(
      f,
      "#include <metalnessmap_fragment>",
      "float metalnessFactor = layer == 3. ? .9 : layer == 11. ? .7 : 0.;",
    );
    // Turn the bump by the same turn that took the plain normal into view space, near enough.
    f = must(
      f,
      "#include <normal_fragment_maps>",
      "normal = normalize(normal + (sNor - ln) * .8);",
    );
    f = must(f, "#include <lights_fragment_maps>", DYNAMIC_MAPS);
    f = must(f, "#include <opaque_fragment>", DYNAMIC_END);
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => `moving-${shared.blend}`;
  return m;
}

export interface Maps {
  colour: THREE.Texture;
  relief: THREE.Texture;
}

const RELIEF = /* glsl */ `
vec3 reliefNormal(vec2 uv, vec4 rel, vec3 n, vec3 pos) {
  vec2 q = vec2(rel.r, rel.a) * 2. - 1.;
  vec3 a = dFdx(pos), b = dFdy(pos); vec2 u = dFdx(uv), v = dFdy(uv);
  vec3 bp = cross(b, n), ap = cross(n, a);
  vec3 T = bp * u.x + ap * v.x, B = bp * u.y + ap * v.y;
  float d = max(dot(T, T), dot(B, B)); float k = d == 0. ? 0. : inversesqrt(d);
  // The maps were drawn with up as up; texture rows run down.
  return normalize(T * (q.x * k) - B * (q.y * k) + n * sqrt(max(.05, 1. - dot(q, q))));
}`;

/** People and animals, with a texture of their own. */
export function creatureMaterial(
  shared: Shared,
  maps: Maps,
  o: { swim?: boolean; rough?: number; sheen?: number } = {},
): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: o.rough ?? 1, metalness: 0 });
  const own: Lit = {
    uLit: { value: 1 },
    uColour: { value: maps.colour },
    uRelief: { value: maps.relief },
    uBeat: { value: 0 },
  };
  m.userData.own = own;
  m.onBeforeCompile = (s: Shader) => {
    Object.assign(s.uniforms, shared.u, own);
    s.vertexShader = must(
      s.vertexShader,
      "#include <common>",
      `#include <common>\nvarying vec3 vP; varying vec2 vUv2; ${o.swim ? "attribute vec4 tint; uniform float uTime; attribute vec4 swim;" : ""}`,
    );
    s.vertexShader = must(
      s.vertexShader,
      "#include <begin_vertex>",
      `#include <begin_vertex>
      vUv2 = uv;
      ${o.swim ? "float back = 1. - tint.r; transformed.z += sin(uTime * swim.x - back * 4.2 + swim.y) * back * back * swim.z;" : ""}`,
    );
    s.vertexShader = must(
      s.vertexShader,
      "#include <project_vertex>",
      `#ifdef USE_INSTANCING
        vP = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;
      #else
        vP = (modelMatrix * vec4(transformed, 1.)).xyz;
      #endif
      #include <project_vertex>`,
    );
    let f = s.fragmentShader;
    f = must(
      f,
      "#include <common>",
      `#include <common>\n${WATER.replace("uniform sampler2D uCaustic;", "uniform float uTime; uniform sampler2D uCaustic;")}${RELIEF}\nuniform sampler2D uColour; uniform sampler2D uRelief; uniform float uLit; varying vec3 vP; varying vec2 vUv2; vec4 rel;`,
    );
    f = must(
      f,
      "#include <map_fragment>",
      "vec4 col = texture2D(uColour, vUv2); rel = texture2D(uRelief, vUv2); diffuseColor.rgb = col.rgb;",
    );
    f = must(
      f,
      "#include <roughnessmap_fragment>",
      "float roughnessFactor = clamp(col.a * roughness, .06, 1.);",
    );
    f = must(
      f,
      "#include <normal_fragment_maps>",
      "normal = reliefNormal(vUv2, rel, normal, -vViewPosition);",
    );
    f = must(f, "#include <lights_fragment_maps>", DYNAMIC_MAPS);
    f = must(f, "#include <opaque_fragment>", DYNAMIC_END);
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => `creature-${!!o.swim}`;
  return m;
}

export interface SkinUniforms extends Lit {
  uMatch: { value: number };
  uLayer: { value: number };
  uTintTo: { value: THREE.Color };
  uWet: { value: number };
  uPale: { value: number };
  uBump: { value: number };
  uDab: { value: THREE.Vector4 };
}

/** Skin that becomes what it touches. */
export function skinMaterial(shared: Shared, maps: Maps): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  if (shared.blend) m.defines = { ...m.defines, SURF_BLEND: 1 };
  const own: SkinUniforms = {
    uLit: { value: 1 },
    uColour: { value: maps.colour },
    uRelief: { value: maps.relief },
    uMatch: { value: 0 },
    uLayer: { value: 0 },
    uTintTo: { value: new THREE.Color(1, 1, 1) },
    uWet: { value: 1 },
    uPale: { value: 0 },
    uBump: { value: 0 },
    uDab: { value: new THREE.Vector4() },
  };
  m.userData.own = own;
  m.onBeforeCompile = (s: Shader) => {
    Object.assign(s.uniforms, shared.u, own);
    s.vertexShader = must(
      s.vertexShader,
      "#include <common>",
      `#include <common>
      attribute vec4 tint; uniform float uBump; uniform float uTime;
      varying vec3 vP; varying vec3 vR; varying vec2 vUv2; varying float vRise;
      float bump3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        #define H(o) fract(sin(dot(i + o, vec3(127.1, 311.7, 74.7))) * 43758.5453)
        return mix(mix(mix(H(vec3(0,0,0)), H(vec3(1,0,0)), f.x), mix(H(vec3(0,1,0)), H(vec3(1,1,0)), f.x), f.y), mix(mix(H(vec3(0,0,1)), H(vec3(1,0,1)), f.x), mix(H(vec3(0,1,1)), H(vec3(1,1,1)), f.x), f.y), f.z); }`,
    );
    s.vertexShader = must(
      s.vertexShader,
      "#include <begin_vertex>",
      `#include <begin_vertex>
      vR = position; vUv2 = uv;
      // Papillae: small muscles push the skin up into points.
      float q = bump3(position * 46.); float w = bump3(position * 21. + 5.);
      vRise = tint.r * uBump * (smoothstep(.55, .95, q) * .017 + smoothstep(.5, .9, w) * .013);
      transformed += objectNormal * vRise;`,
    );
    s.vertexShader = must(
      s.vertexShader,
      "#include <project_vertex>",
      "vP = (modelMatrix * vec4(transformed, 1.)).xyz;\n#include <project_vertex>",
    );
    let f = s.fragmentShader;
    f = must(
      f,
      "#include <common>",
      `#include <common>
      ${COMMON}${WATER}${RELIEF}
      uniform sampler2D uColour; uniform sampler2D uRelief; uniform float uLit, uMatch, uLayer, uWet, uPale;
      uniform vec3 uTintTo; varying vec3 vP; varying vec3 vR; varying vec2 vUv2; varying float vRise;
      vec4 rel; float took; vec3 sNor;
      float h3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      // Colour cells: each opens at its own moment.
      float cell(vec3 p) { vec3 i = floor(p), f = fract(p); float d = 9., id = 0.;
        for (int x = 0; x < 2; x++) for (int y = 0; y < 2; y++) for (int z = 0; z < 2; z++) {
          vec3 o = vec3(x, y, z) - .5 + step(.5, f) * 0.; vec3 g = i + step(.5, f) - 1. + vec3(x, y, z);
          vec3 c = g + .5 + (vec3(h3(g), h3(g + 7.), h3(g + 13.)) - .5) * .8; float l = dot(p - c, p - c); if (l < d) { d = l; id = h3(g + 31.); } }
        return id; }`,
    );
    f = must(
      f,
      "#include <map_fragment>",
      `vec4 col = texture2D(uColour, vUv2); rel = texture2D(uRelief, vUv2);
      vec3 gn = normalize((vec4(normalize(vNormal), 0.) * viewMatrix).xyz);
      vec4 sCol; float sRough = 1.;
      float id = cell(vR * 62.);
      took = smoothstep(id * .72, id * .72 + .28, uMatch * 1.02);
      vec3 mine = col.rgb;
      // Fright turns it pale from the arms up; matching runs across in dark waves.
      mine = mix(mine, vec3(.62, .5, .44) * (.6 + .4 * col.rgb / max(max(col.r, col.g), .1)), uPale);
      float wave = sin(vR.x * 26. + vR.y * 14. - uTime * 9.) * .5 + .5;
      mine *= 1. - .5 * wave * smoothstep(.02, .3, uMatch) * (1. - took);
      mine = mix(mine, mine * vec3(1.05, .98, .92) + .035, 1. - uWet);
      vec3 theirs = mine; sNor = gn;
      if (uMatch > .01) { surf(uLayer, vP, gn, sCol, sNor, sRough); theirs = sCol.rgb * uTintTo; theirs = mix(theirs, theirs * (.55 + .7 * col.g / .2), .1); }
      diffuseColor.rgb = mix(mine, theirs, took);
      diffuseColor.rgb *= 1. + vRise * 14.;`,
    );
    f = must(
      f,
      "#include <roughnessmap_fragment>",
      "float roughnessFactor = clamp(mix(mix(col.a * 1.75, col.a * .62, uWet), sRough, took * .8), .1, 1.);",
    );
    f = must(
      f,
      "#include <normal_fragment_maps>",
      `vec3 own = reliefNormal(vUv2, rel, normal, -vViewPosition);
      vec3 cp = normalize((viewMatrix * vec4(sNor, 0.)).xyz);
      normal = normalize(mix(own, normalize(own * .45 + cp), took));`,
    );
    f = must(f, "#include <lights_fragment_maps>", DYNAMIC_MAPS);
    f = must(
      f,
      "#include <opaque_fragment>",
      `// Thin skin lets a little light through at the edges.
      float edge = pow(1. - max(dot(normal, normalize(vViewPosition)), 0.), 3.);
      outgoingLight += (1. - took) * edge * vec3(.32, .1, .06) * uLit * .5;
      ${DYNAMIC_END}`,
    );
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => `skin-${shared.blend}`;
  return m;
}

/** An eye that looks: gold, with a slit that stays level. */
export function eyeMaterial(shared: Shared): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.08, metalness: 0 });
  const own: Lit = { uLit: { value: 1 }, uWide: { value: 0.3 } };
  m.userData.own = own;
  m.onBeforeCompile = (s: Shader) => {
    Object.assign(s.uniforms, shared.u, own);
    s.vertexShader = must(
      s.vertexShader,
      "#include <common>",
      "#include <common>\nvarying vec2 vE; varying vec3 vP; varying float vOut;",
    );
    s.vertexShader = must(
      s.vertexShader,
      "#include <begin_vertex>",
      "#include <begin_vertex>\nvE = uv * 2. - 1.; vOut = 1.; vP = (modelMatrix * vec4(transformed, 1.)).xyz;",
    );
    let f = s.fragmentShader;
    f = must(
      f,
      "#include <common>",
      `#include <common>\n${WATER.replace("uniform sampler2D uCaustic;", "uniform float uTime; uniform sampler2D uCaustic;")}\nuniform float uLit, uWide; varying vec2 vE; varying vec3 vP;`,
    );
    f = must(
      f,
      "#include <map_fragment>",
      `vec2 e = vec2(vE.x, -vE.y); float r = length(e); float a = atan(e.y, e.x);
      vec3 gold = mix(vec3(.8, .5, .1), vec3(1., .82, .36), .5 + .5 * sin(a * 34. + sin(a * 9.) * 3.));
      gold = mix(gold, vec3(.3, .13, .04), smoothstep(.5, .86, r));
      float h = mix(.07, .24, uWide); float bar = length(max(abs(e - vec2(0., .03 * e.x * e.x)) - vec2(.46, h * .4), 0.)) - h * .6;
      diffuseColor.rgb = mix(vec3(.008), gold, smoothstep(-.02, .05, bar));
      diffuseColor.rgb *= smoothstep(1.02, .84, r);`,
    );
    f = must(f, "#include <lights_fragment_maps>", DYNAMIC_MAPS);
    f = must(
      f,
      "#include <opaque_fragment>",
      `outgoingLight += gold * smoothstep(-.02, .05, bar) * .16 * uLit;\n${DYNAMIC_END}`,
    );
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => "eye";
  return m;
}

/** Lamps, tubes and lit windows. */
export function glowMaterial(shared: Shared): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uMurk: shared.u.uMurk, uTime: shared.u.uTime },
    vertexShader:
      "attribute vec4 tint; varying vec3 vC; varying float vD; void main() { vC = tint.rgb; vec4 q = modelViewMatrix * vec4(position, 1.); vD = length(q.xyz); gl_Position = projectionMatrix * q; }",
    fragmentShader:
      "uniform vec4 uMurk; varying vec3 vC; varying float vD; void main() { gl_FragColor = vec4(mix(vC * vC * 2.6 + .1 * vC, uMurk.rgb, 1. - exp(-vD * uMurk.a * .6)), 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}",
  });
}

/** Notices, posters and postcards, with the light of the room on them. */
export function signMaterial(shared: Shared, map: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.65 });
  const own: Lit = { uLit: { value: 0.7 } };
  m.userData.own = own;
  m.onBeforeCompile = (s: Shader) => {
    Object.assign(s.uniforms, { uMurk: shared.u.uMurk }, own);
    s.fragmentShader = must(
      s.fragmentShader,
      "#include <common>",
      "#include <common>\nuniform float uLit; uniform vec4 uMurk;",
    );
    s.fragmentShader = must(s.fragmentShader, "#include <lights_fragment_maps>", DYNAMIC_MAPS);
    s.fragmentShader = must(
      s.fragmentShader,
      "#include <opaque_fragment>",
      "outgoingLight = mix(outgoingLight, uMurk.rgb, 1. - exp(-length(vViewPosition) * uMurk.a));\n#include <opaque_fragment>",
    );
  };
  m.customProgramCacheKey = () => "sign";
  return m;
}

/** Glass: mostly the room, bent round the edges. */
export function glassMaterial(
  shared: Shared,
  env: { value: THREE.CubeTexture | null },
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uEnv: env, uMurk: shared.u.uMurk, uGain: { value: 0.6 } },
    vertexShader:
      "varying vec3 vP; varying vec3 vN; void main() { vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: `uniform samplerCube uEnv; uniform float uGain; varying vec3 vP; varying vec3 vN;
      void main() { vec3 v = normalize(vP - cameraPosition); vec3 n = normalize(vN); if (dot(n, v) > 0.) n = -n;
      float fres = .035 + .75 * pow(1. - max(-dot(n, v), 0.), 4.);
      vec3 r = textureLod(uEnv, reflect(v, n) * vec3(-1., 1., 1.), 1.).rgb;
      // Fingerprints, wiped in circles.
      vec2 q = vP.xz + vP.y * .7; float smear = .5 + .5 * sin(length(fract(q * .7) - .5) * 60. + sin(q.x * 9.));
      gl_FragColor = vec4(r * uGain + vec3(.02, .05, .06), fres + .012 * smear);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  });
}

/** The top of the water, from above and from below. */
export function waterMaterial(
  shared: Shared,
  env: { value: THREE.CubeTexture | null },
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uEnv: env,
      uTime: shared.u.uTime,
      uMurk: shared.u.uMurk,
      uRipple: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, -99, 0)) },
      uDeep: { value: new THREE.Color(0x0a3a4a) },
      uRough: { value: 0.5 },
      uClear: { value: 0.35 },
    },
    vertexShader:
      "varying vec3 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: `uniform samplerCube uEnv; uniform float uTime, uRough, uClear; uniform vec4 uRipple[6]; uniform vec4 uMurk; uniform vec3 uDeep; varying vec3 vP;
      vec2 slope(vec2 p) { vec2 s = vec2(0.); float a = 1.; mat2 m = mat2(.8, .6, -.6, .8); vec2 q = p * 2.1;
        for (int i = 0; i < 4; i++) { s += a * vec2(cos(q.x + uTime * (1.1 + .3 * float(i))), cos(q.y * 1.1 - uTime * (.9 + .25 * float(i)))) * .5; q = m * q * 1.9 + 1.7; a *= .62; } return s; }
      void main() {
        vec2 s = slope(vP.xz) * .07 * uRough;
        for (int i = 0; i < 6; i++) { vec4 r = uRipple[i]; float t = uTime - r.z; if (t > 0. && t < 3.) { vec2 d = vP.xz - r.xy; float l = length(d) + 1e-3; float w = l - t * 1.15; s += d / l * sin(w * 16.) * exp(-w * w * 9.) * exp(-t * 1.5) * r.w * .5; } }
        vec3 n = normalize(vec3(-s.x, 1., -s.y)); vec3 v = normalize(vP - cameraPosition); bool below = v.y > 0.; if (below) n = -n;
        float c = max(-dot(n, v), 0.); float fres = below ? smoothstep(.72, .5, c) * .85 + .06 : .03 + .97 * pow(1. - c, 5.);
        vec3 r = textureLod(uEnv, reflect(v, n) * vec3(-1., 1., 1.), 1.5).rgb;
        vec3 deep = uDeep * (.5 + 2.5 * max(s.x + s.y, 0.));
        vec3 col = mix(deep, r, fres);
        float d = length(vP - cameraPosition);
        col = mix(col, uMurk.rgb, 1. - exp(-d * uMurk.a));
        gl_FragColor = vec4(col, max(fres, uClear));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
