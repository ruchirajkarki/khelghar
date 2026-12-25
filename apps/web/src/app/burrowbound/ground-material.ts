/**
 * The look of the ground: photographed soil, stone, ice and metal laid on from
 * three sides, chosen by what each spot is made of. The same material dresses
 * bones, houses, columns and crystals.
 */
import * as THREE from "three";

export interface GroundLook {
  colour: { value: THREE.Texture | null };
  relief: { value: THREE.Texture | null };
  /** The machine, for the shade under it. */
  rig: { value: THREE.Vector3 };
  /** Sonar ring: where from, and how far out it is. */
  ping: { value: THREE.Vector4 };
  time: { value: number };
  /** 0 out in the day, 1 deep down. */
  deep: { value: number };
  /** Fragments nearer the eye than this fade, so nothing blocks the view. */
  clear: { value: number };
}
export const newLook = (): GroundLook => ({
  colour: { value: null },
  relief: { value: null },
  rig: { value: new THREE.Vector3(0, 1e6, 0) },
  ping: { value: new THREE.Vector4(0, 0, 0, -1) },
  time: { value: 0 },
  deep: { value: 0 },
  clear: { value: 0 },
});

/** Metres across one repeat, roughness, metal, and light of its own, by kind of ground. */
const SIZE = [3.6, 6.5, 3, 4.2, 5.6, 3.2, 4.2, 5, 3.4, 2.4, 2.6, 3.8, 2.6, 4.5, 4.6, 4, 2.4, 2.8];
const ROUGH = [
  0.95, 0.9, 0.96, 0.2, 0.68, 0.24, 0.55, 0.72, 0.92, 0.5, 0.86, 0.6, 0.95, 0.75, 0.46, 0.6, 0.92,
  0.8,
];
const METAL = [0, 0, 0, 0, 0, 0, 0.25, 0, 0, 0, 0, 0, 0, 0, 0.85, 0, 0, 0];
const list = (a: number[]) => a.map((x) => x.toFixed(3)).join(", ");
const N = SIZE.length;

const COMMON = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uColour;
uniform sampler2DArray uRelief;
uniform vec3 uRig;
uniform vec4 uPing;
uniform float uTime;
uniform float uDeep;
uniform float uClear;
varying vec3 vPlace;
varying vec3 vOut;
const float SIZE[${N}] = float[${N}](${list(SIZE)});
const float ROUGH[${N}] = float[${N}](${list(ROUGH)});
const float METAL[${N}] = float[${N}](${list(METAL)});
struct Ground { vec3 colour; vec3 bend; float height; };

// Two sides out of three are enough: the third never adds much.
Ground lay(int kind, vec3 p, vec3 n) {
  vec3 w = pow(abs(n), vec3(4.0));
  w = max(w - min(w.x, min(w.y, w.z)) - 0.02, 0.0);
  w /= max(w.x + w.y + w.z, 1e-4);
  float s = 1.0 / SIZE[kind];
  float k = float(kind);
  Ground g = Ground(vec3(0.0), vec3(0.0), 0.0);
  vec3 q = p * s;
  vec3 dx = dFdx(q);
  vec3 dy = dFdy(q);
  if (w.x > 0.0) {
    vec4 a = textureGrad(uColour, vec3(q.zy, k), dx.zy, dy.zy);
    vec4 b = textureGrad(uRelief, vec3(q.zy, k), dx.zy, dy.zy);
    g.colour += a.rgb * w.x; g.height += a.a * w.x;
    g.bend += vec3(0.0, b.a * 2.0 - 1.0, b.g * 2.0 - 1.0) * w.x;
  }
  if (w.y > 0.0) {
    vec4 a = textureGrad(uColour, vec3(q.xz, k), dx.xz, dy.xz);
    vec4 b = textureGrad(uRelief, vec3(q.xz, k), dx.xz, dy.xz);
    g.colour += a.rgb * w.y; g.height += a.a * w.y;
    g.bend += vec3(b.g * 2.0 - 1.0, 0.0, b.a * 2.0 - 1.0) * w.y;
  }
  if (w.z > 0.0) {
    vec4 a = textureGrad(uColour, vec3(q.xy, k), dx.xy, dy.xy);
    vec4 b = textureGrad(uRelief, vec3(q.xy, k), dx.xy, dy.xy);
    g.colour += a.rgb * w.z; g.height += a.a * w.z;
    g.bend += vec3(b.g * 2.0 - 1.0, b.a * 2.0 - 1.0, 0.0) * w.z;
  }
  return g;
}
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
// What each kind gives off by itself.
vec3 shine(int kind, Ground g) {
  if (kind == 9) return vec3(0.16, 0.34, 0.08) * smoothstep(0.35, 0.95, g.height) * (0.75 + 0.25 * sin(uTime * 1.3 + vPlace.x * 0.4 + vPlace.y * 0.5));
  if (kind == 5) return vec3(0.1, 0.085, 0.06) * g.height * uDeep;
  if (kind == 3) return vec3(0.02, 0.05, 0.075) * g.height * uDeep;
  return vec3(0.0);
}
`;

export type Wear = "land" | "shell" | "things";

/**
 * `land`: corners carry how much of four kinds they are. `shell`: the same, seen
 * from afar, with a hole where the real ground is. `things`: each face is one kind.
 */
export function groundMaterial(
  look: GroundLook,
  wear: Wear,
  detail: boolean,
  kinds?: [number, number, number, number],
  /** Light it gives back whatever the lamps do. */
  lift = 0,
) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  const things = wear === "things";
  const uniforms = {
    uKinds: { value: new THREE.Vector4(...(kinds ?? [0, 0, 0, 0])) },
    uFade: { value: 0 },
  };
  m.userData.kinds = uniforms.uKinds.value;
  m.userData.fade = uniforms.uFade;
  if (things) m.side = THREE.DoubleSide;
  m.customProgramCacheKey = () => `burrow-${wear}-${detail}-${lift}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms, {
      uColour: look.colour,
      uRelief: look.relief,
      uRig: look.rig,
      uPing: look.ping,
      uTime: look.time,
      uDeep: look.deep,
      uClear: look.clear,
    });
    s.vertexShader = s.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vPlace;
varying vec3 vOut;
${things ? "attribute vec4 paint;\nflat varying float vKind;\nvarying vec2 vPaint;\nvarying vec3 vOwn;\nvarying vec3 vOwnOut;" : "attribute vec4 mixture;\nattribute vec4 shade;\nvarying vec4 vMixture;\nvarying vec4 vShade;"}`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
${things ? "vKind = floor(paint.g * 32.0);\nvPaint = paint.rb;" : "vMixture = mixture;\nvShade = shade;"}`,
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
vec4 place4 = vec4(transformed, 1.0);
vec3 out3 = objectNormal;
#ifdef USE_INSTANCING
  place4 = instanceMatrix * place4;
  out3 = mat3(instanceMatrix) * out3;
#endif
vPlace = (modelMatrix * place4).xyz;
vOut = normalize(mat3(modelMatrix) * out3);
${things ? "vOwn = position; vOwnOut = normal;" : ""}`,
      );
    // World place is needed whether or not shadows are on.
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
${COMMON}
${things ? "flat varying float vKind;\nvarying vec2 vPaint;\nvarying vec3 vOwn;\nvarying vec3 vOwnOut;\nuniform float uFade;" : "varying vec4 vMixture;\nvarying vec4 vShade;\nuniform vec4 uKinds;"}
Ground gG; float gShade; float gRough; float gMetal; vec3 gGlow;`,
      )
      .replace(
        "#include <map_fragment>",
        `
float away = distance(vPlace, cameraPosition);
${wear === "shell" ? "if (away < 46.0 + 14.0 * grain(gl_FragCoord.xy)) discard;" : ""}
if (uClear > 0.0 && away < uClear * (0.65 + 0.35 * grain(gl_FragCoord.xy))) discard;
vec3 flatOut = normalize(vOut);
${
  things
    ? `
if (uFade > grain(gl_FragCoord.xy)) discard;
int kind = int(vKind + 0.5);
// Laid on in the thing's own space, so it doesn't swim when it moves.
gG = lay(kind, vOwn, normalize(vOwnOut));
gRough = ROUGH[kind]; gMetal = METAL[kind];
gShade = vPaint.x;
gGlow = shine(kind, gG) + (kind == 15 ? vec3(1.0, 0.42, 0.13) * vPaint.y * 1.7 : gG.colour * vPaint.y * vec3(0.9, 1.0, 0.7) * 1.6);
`
    : `
// The two kinds there are most of here, blended by whose stones stand higher.
vec4 mx = vMixture;
int i1 = 0; float w1 = mx.x;
if (mx.y > w1) { i1 = 1; w1 = mx.y; }
if (mx.z > w1) { i1 = 2; w1 = mx.z; }
if (mx.w > w1) { i1 = 3; w1 = mx.w; }
int i2 = i1 == 0 ? 1 : 0; float w2 = i1 == 0 ? mx.y : mx.x;
for (int i = 1; i < 4; i++) { if (i != i1 && mx[i] > w2) { i2 = i; w2 = mx[i]; } }
int k1 = int(uKinds[i1] + 0.5);
int k2 = int(uKinds[i2] + 0.5);
gG = lay(k1, vPlace, flatOut);
gRough = ROUGH[k1]; gMetal = METAL[k1];
gGlow = shine(k1, gG);
if (w2 > 0.06 && k2 != k1) {
  Ground g2 = lay(k2, vPlace, flatOut);
  float t = smoothstep(-0.18, 0.18, (g2.height + w2) - (gG.height + w1));
  gGlow = mix(gGlow, shine(k2, g2), t);
  gG.colour = mix(gG.colour, g2.colour, t);
  gG.bend = mix(gG.bend, g2.bend, t);
  gG.height = mix(gG.height, g2.height, t);
  gRough = mix(gRough, ROUGH[k2], t);
  gMetal = mix(gMetal, METAL[k2], t);
}
gShade = vShade.x * vShade.x;
// Wet by the water, hot by the lava.
gG.colour *= 1.0 - 0.45 * vShade.y;
gRough = mix(gRough, 0.12, vShade.y * 0.85);
gGlow += vec3(1.3, 0.28, 0.03) * vShade.z * vShade.z * (0.5 + (1.0 - gG.height) * 1.6);
`
}
${
  detail
    ? `// Broad patches of lighter and darker ground, so the repeat doesn't show.
float patchy = texture(uColour, vec3(vPlace.xz * 0.031 + vPlace.y * 0.017, 7.0)).a * 0.6 + texture(uColour, vec3(vPlace.yx * 0.011 + vPlace.z * 0.013, 4.0)).a * 0.6;
gG.colour *= 0.72 + 0.5 * patchy;`
    : ""
}
gRough = clamp(gRough + (0.5 - gG.height) * 0.25, 0.06, 1.0);
gShade *= 0.45 + 0.55 * smoothstep(0.0, 0.45, gG.height);
// The machine keeps the light off the ground under it.
gShade *= 0.35 + 0.65 * smoothstep(0.7, 3.4, distance(vPlace, uRig));
diffuseColor.rgb = gG.colour;`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = gRough;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = gMetal;")
      .replace(
        "#include <normal_fragment_maps>",
        `${
          things
            ? `vec3 ownBent = normalize(normalize(vOwnOut) + gG.bend * 0.85);
vec3 swing = ownBent - normalize(vOwnOut);
normal = normalize(normal + (viewMatrix * vec4(swing, 0.0)).xyz * (gl_FrontFacing ? 1.0 : -1.0));`
            : `normal = normalize((viewMatrix * vec4(normalize(flatOut + gG.bend * 0.95), 0.0)).xyz);`
        }`,
      )
      .replace(
        "#include <aomap_fragment>",
        `reflectedLight.indirectDiffuse *= gShade;
reflectedLight.indirectSpecular *= gShade * gShade;
reflectedLight.directDiffuse *= 0.35 + 0.65 * gShade;
reflectedLight.directSpecular *= gShade;`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `totalEmissiveRadiance += gGlow${lift ? ` + gG.colour * ${lift.toFixed(2)}` : ""};
if (uPing.w > 0.0) {
  float ring = distance(vPlace, uPing.xyz) - uPing.w;
  float line = exp(-ring * ring * 0.6) + 0.35 * smoothstep(-14.0, 0.0, ring) * step(ring, 0.0);
  totalEmissiveRadiance += vec3(1.0, 0.62, 0.22) * line * (0.12 + 0.9 * gG.height * gG.height) * max(0.0, 1.0 - uPing.w / 95.0);
}`,
      );
  };
  return m;
}

/** Water you can see into, with moving light on it; lava that crawls and cools at the edges. */
export function liquidMaterial(look: GroundLook, lava: boolean) {
  const m = new THREE.MeshStandardMaterial(
    lava
      ? { color: 0x100500, roughness: 0.75 }
      : {
          color: 0x0c2a2c,
          roughness: 0.06,
          metalness: 0,
          transparent: true,
          opacity: 0.86,
          side: THREE.DoubleSide,
        },
  );
  m.customProgramCacheKey = () => `burrow-liquid-${lava}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uColour: look.colour, uRelief: look.relief, uTime: look.time });
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vPlace;\nvarying vec3 vOut;")
      .replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvOut = normalize(mat3(modelMatrix) * objectNormal);",
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
precision highp sampler2DArray;
uniform sampler2DArray uColour; uniform sampler2DArray uRelief; uniform float uTime;
varying vec3 vPlace; varying vec3 vOut;
vec2 flatten3(vec3 p, vec3 up) {
  vec3 a = normalize(cross(abs(up.y) < 0.8 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), up));
  return vec2(dot(p, a), dot(p, cross(up, a)));
}`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `
vec3 up3 = normalize(vPlace);
vec2 f2 = flatten3(vPlace, up3);
// Lies along the planet's pull unless it is really falling.
vec3 o3 = normalize(mix(normalize(vOut), up3, 0.6 * smoothstep(0.45, 0.85, dot(vOut, up3))));
${
  lava
    ? ""
    : `vec2 r1 = texture(uRelief, vec3(f2 * 0.13 + uTime * vec2(0.03, 0.017), 2.0)).ga * 2.0 - 1.0;
vec2 r2 = texture(uRelief, vec3(f2 * 0.31 - uTime * vec2(0.05, 0.04), 13.0)).ga * 2.0 - 1.0;
o3 = normalize(o3 + 0.22 * vec3(r1.x + r2.y, r1.y - r2.x, r1.x - r2.x));`
}
normal = normalize((viewMatrix * vec4(o3, 0.0)).xyz) * (gl_FrontFacing ? 1.0 : -1.0);`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        lava
          ? `
vec3 u3 = normalize(vPlace);
vec2 l2 = flatten3(vPlace, u3);
float fall = 1.0 - smoothstep(0.3, 0.8, dot(normalize(vOut), u3));
vec2 drift = uTime * vec2(0.022, 0.014) + fall * vec2(0.0, uTime * 0.5);
vec4 a4 = texture(uColour, vec3(l2 * 0.085 + drift, 15.0));
vec4 b4 = texture(uColour, vec3(l2 * 0.19 - drift * 1.6 + a4.a * 0.12, 15.0));
float crust = smoothstep(0.32, 0.78, texture(uColour, vec3(l2 * 0.06 + drift * 0.6 + b4.a * 0.06, 7.0)).a * 0.65 + a4.a * 0.35);
float heat = clamp(1.25 - crust * 1.1 + 0.25 * b4.a + fall * 0.5, 0.05, 1.5);
totalEmissiveRadiance += (vec3(1.9, 0.42, 0.05) * heat * heat + vec3(1.2, 0.85, 0.3) * pow(heat, 6.0) * 0.35) * (0.6 + 0.6 * b4.r);
diffuseColor.rgb = vec3(0.03, 0.02, 0.018) * crust;`
          : `
float rim = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 3.0);
diffuseColor.a = mix(0.62, 0.96, rim);`,
      );
  };
  return m;
}
