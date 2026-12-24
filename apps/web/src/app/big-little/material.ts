/**
 * The one material the whole town is made of. Every point says which scanned
 * surface it is (a layer of one big texture), which second surface creeps over
 * it, its tint and its baked shade. Close up, the same surfaces are laid on
 * again much finer, so brick is still brick to someone 7 cm tall.
 */
import * as THREE from "three";

export interface Surfaces {
  colour: THREE.CompressedArrayTexture;
  relief: THREE.CompressedArrayTexture;
}

export interface Shared {
  uColour: { value: THREE.Texture | null };
  uRelief: { value: THREE.Texture | null };
  /** Windows and lamps, 0 by day. */
  uGlow: { value: number };
  /** After rain. */
  uWet: { value: number };
  /** The model village: fresh paint and varnish. */
  uToy: { value: number };
  /** Finer surfaces close up, 0 off. */
  uFine: { value: number };
  uShade: { value: number };
}

export const makeShared = (): Shared => ({
  uColour: { value: null },
  uRelief: { value: null },
  uGlow: { value: 0 },
  uWet: { value: 0 },
  uToy: { value: 0 },
  uFine: { value: 1 },
  uShade: { value: 1 },
});

const FRAG_HEAD = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uColour;
uniform sampler2DArray uRelief;
uniform float uGlow, uWet, uToy, uFine, uShade;
varying vec2 vTex;
varying vec4 vTint;
flat varying vec2 vLay;
varying float vMix;
varying vec3 vSpot;
varying vec3 vUp;
float bMetal;
vec2 bBump;
float bRough;
vec3 bGlow;
`;

const FRAG_MAP = /* glsl */ `
{
  vec2 dx = dFdx(vTex), dy = dFdy(vTex);
  vec4 a = textureGrad(uColour, vec3(vTex, vLay.x), dx, dy);
  vec4 r = textureGrad(uRelief, vec3(vTex, vLay.x), dx, dy);
  float spread = max(dot(dx, dx), dot(dy, dy));
  #ifdef FINE
  // One screen dot covers less than one texture dot: lay the surface on again, finer.
  float nearby = uFine * smoothstep(1.6e-6, 1.2e-7, spread) * (vLay.x == 19.0 ? 0.0 : 1.0);
  if (nearby > 0.01) {
    vec2 q = vTex * 5.7 + 0.37;
    vec4 a2 = textureGrad(uColour, vec3(q, vLay.x), dx * 5.7, dy * 5.7);
    vec4 r2 = textureGrad(uRelief, vec3(q, vLay.x), dx * 5.7, dy * 5.7);
    float mean = dot(textureLod(uColour, vec3(0.5, 0.5, vLay.x), 8.0).rgb, vec3(0.333));
    a.rgb *= mix(1.0, clamp(dot(a2.rgb, vec3(0.333)) / max(mean, 0.02), 0.45, 1.7), 0.62 * nearby);
    r.xw = mix(r.xw, r.xw + (r2.xw - 0.5) * 0.75, nearby);
  }
  #endif
  // Tints are kept as square roots; one half leaves the scan as it was.
  vec3 tint = vTint.rgb * vTint.rgb * 2.0;
  float lit = 0.0;
  bGlow = vec3(0.0);
  if (vLay.x == 25.0) {
    // Glass: dark by day, lamplight by night, not in every window.
    lit = smoothstep(0.42, 0.62, vTint.g * vTint.g);
    bGlow = tint * vec3(1.0, 0.72, 0.38) * lit * uGlow;
    a.rgb = mix(vec3(0.035, 0.05, 0.06), tint * 0.3, 0.35) * a.r * 2.0;
    a.a = 0.08;
  } else a.rgb *= tint;
  if (vMix > 0.02) {
    vec4 b = textureGrad(uColour, vec3(vTex, vLay.y), dx, dy);
    vec4 s = textureGrad(uRelief, vec3(vTex, vLay.y), dx, dy);
    float la = dot(a.rgb, vec3(0.333)) / 0.3, lb = dot(b.rgb, vec3(0.333)) / 0.2;
    float t = clamp((vMix - 0.5 + (lb - la) * 0.16) * 2.6 + 0.5, 0.0, 1.0) * (1.0 - uToy * 0.75);
    a = mix(a, b, t);
    r = mix(r, s, t);
  }
  bBump = vec2(r.x, r.w) * 2.0 - 1.0;
  bRough = a.a;
  bMetal = vLay.x == 27.0 ? 0.92 : (vLay.x == 13.0 ? 0.45 : 0.0);
  if (bMetal > 0.5) a.rgb = min(a.rgb * 0.95, vec3(0.95));
  // Rain left on flat stone.
  float flatness = smoothstep(0.75, 0.97, vUp.y);
  float pool = smoothstep(0.35, 0.75, 0.5 + 0.5 * sin(vSpot.x * 0.9 + sin(vSpot.z * 1.3) * 1.7) * cos(vSpot.z * 0.8 + sin(vSpot.x * 0.7)) + (0.5 - dot(a.rgb, vec3(0.6))) * 0.5);
  float wet = uWet * mix(0.35, 0.55 + 0.45 * pool, flatness) * (vLay.x == 25.0 || bMetal > 0.5 ? 0.0 : 1.0);
  a.rgb *= 1.0 - 0.45 * wet;
  bRough = mix(bRough, mix(0.32, 0.06, pool * flatness), wet * 0.85);
  bBump *= 1.0 - 0.75 * wet * pool * flatness;
  // A model: brighter paint, a coat of varnish.
  if (uToy > 0.0) {
    float grey = dot(a.rgb, vec3(0.299, 0.587, 0.114));
    a.rgb = mix(a.rgb, max(mix(vec3(grey), a.rgb, 1.35), 0.0) * 1.12, uToy);
    bRough = mix(bRough, 0.34, uToy * 0.75);
    bBump *= 1.0 - 0.45 * uToy;
  }
  diffuseColor.rgb = a.rgb * mix(1.0, vTint.a, 0.35 * uShade);
}
`;

const FRAG_NORMAL = /* glsl */ `
{
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
  vec2 st0 = dFdx(vTex), st1 = dFdy(vTex);
  vec3 N = normal;
  vec3 q1p = cross(q1, N), q0p = cross(N, q0);
  vec3 T = q1p * st0.x + q0p * st1.x;
  vec3 B = q1p * st0.y + q0p * st1.y;
  float det = max(dot(T, T), dot(B, B));
  float sc = det == 0.0 ? 0.0 : inversesqrt(det);
  float bz = sqrt(max(0.05, 1.0 - dot(bBump, bBump)));
  normal = normalize(T * (bBump.x * sc * faceDirection) + B * (bBump.y * sc * faceDirection) + N * bz);
}
`;

export function townMaterial(
  shared: Shared,
  fine: boolean,
  more: { own?: Record<string, { value: unknown }>; fade?: boolean } = {},
) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  if (fine) m.defines = { ...m.defines, FINE: "" };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, more.own ?? {});
    s.vertexShader = s.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute vec4 aTint;
attribute vec4 aKind;
varying vec2 vTex;
varying vec4 vTint;
flat varying vec2 vLay;
varying float vMix;
varying vec3 vSpot;
varying vec3 vUp;`,
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
vTex = uv;
vTint = aTint;
vLay = floor(aKind.xy + 0.5);
vMix = aKind.z / 255.0;
{
  vec4 spot = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  spot = instanceMatrix * spot;
  #endif
  vSpot = (modelMatrix * spot).xyz;
}
vUp = inverseTransformDirection(transformedNormal, viewMatrix);`,
      );
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAG_HEAD}`)
      .replace("#include <map_fragment>", FRAG_MAP)
      .replace(
        "#include <roughnessmap_fragment>",
        "float roughnessFactor = clamp(bRough, 0.04, 1.0);",
      )
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = bMetal;")
      .replace("#include <normal_fragment_maps>", FRAG_NORMAL)
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += bGlow;")
      .replace(
        "#include <aomap_fragment>",
        `float baked = mix(1.0, vTint.a, uShade);
reflectedLight.indirectDiffuse *= baked;
reflectedLight.indirectSpecular *= baked * baked;
reflectedLight.directDiffuse *= mix(1.0, smoothstep(0.0, 0.5, baked), 0.5);`,
      );
  };
  m.customProgramCacheKey = () => `town${fine ? "F" : ""}`;
  return m;
}
