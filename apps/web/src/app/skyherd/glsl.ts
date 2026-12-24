import { CELL, COLS, LENGTH, ROWS, WIDTH } from "@khelghar/skyherd";
import type * as THREE from "three";

/** Shader pieces every material shares: the sky, the air between, and noise. */

export const LIGHT = /* glsl */ `
uniform vec3 uSun, uSunColour, uZenith, uHorizon, uGlow, uHaze, uSea;
uniform vec4 uAir, uFlash;
uniform float uTime;

float hash12(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x),
             mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float s = 0., a = .5;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.; a *= .5; }
  return s;
}

/** Clear sky in a direction, without the sun's disc. */
vec3 skyColour(vec3 d) {
  float h = clamp(d.y, 0., 1.);
  float s = max(dot(d, uSun), 0.);
  vec3 c = mix(uHorizon, uZenith, 1. - exp(-h * 3.4));
  float low = exp(-h * 5.);
  c = mix(c, uGlow, (pow(s, 5.) * .55 + pow(s, 40.) * .35) * (.35 + .65 * low));
  c += uGlow * pow(s, 420.) * .8;
  return c;
}

/** What the air does to something seen from the camera. */
vec3 throughAir(vec3 c, vec3 at) {
  vec3 v = at - cameraPosition;
  float d = length(v);
  vec3 dir = v / max(d, .001);
  // Thicker low down, so valleys fill with light.
  float low = exp(-max(at.y - 180., 0.) / 420.);
  float f = 1. - exp(-d * .693 / uAir.x * (.35 + .95 * low));
  float s = pow(max(dot(dir, uSun), 0.), 6.);
  vec3 h = mix(uHaze, uGlow, s * .55);
  return mix(c, h, f * .96);
}

/** Light from the sky on a surface facing n. */
vec3 skyLight(vec3 n) {
  float u = n.y * .5 + .5;
  return mix(uHaze * vec3(.42, .38, .34), mix(uHorizon, uZenith, .55) * .95, u);
}

vec3 flashLight(vec3 at, vec3 n) {
  vec3 v = uFlash.xyz - at;
  float d = length(v);
  return vec3(.72, .82, 1.) * uFlash.w * (max(dot(n, v / d), 0.) * .7 + .3) * 9000. / (d * d + 1400.);
}
`;

/** How many clouds can shade the ground at once. */
export const SHADES = 14;

/** Needs LIGHT before it. */
export const GROUND = /* glsl */ `
uniform sampler2D uTops, uGreen, uGrain;
uniform vec4 uShade[${SHADES}];
uniform vec4 uLand;

/** Sunlight that gets here, past the mountains and the flock. */
float sunAt(vec3 p) {
  vec2 uv = (p.xz / ${CELL.toFixed(1)} + .5) / vec2(${COLS}., ${ROWS}.);
  float top = texture2D(uTops, uv).r;
  float s = smoothstep(-3., 5., p.y - top + 2.);
  for (int i = 0; i < ${SHADES}; i++) {
    vec4 c = uShade[i];
    if (c.w <= 0.) continue;
    float up = (c.y - p.y);
    if (up < -c.w * .5) continue;
    vec2 at = c.xz - uSun.xz / max(uSun.y, .2) * up;
    float d = length(p.xz - at) / c.w;
    s *= 1. - .78 * smoothstep(1.25, .35, d) * smoothstep(-.5 * c.w, .5 * c.w, up);
  }
  return s;
}
float greenAt(vec2 xz) { return texture2D(uGreen, xz / vec2(${WIDTH}., ${LENGTH}.)).r; }
`;

/** The sea of clouds as seen where it meets something, and to the horizon. Needs uGrain. */
export const SEAGLSL = /* glsl */ `
vec3 seaAt(vec3 p) {
  vec2 q = p.xz + vec2(uTime * 2.2, uTime * .8);
  float a = texture2D(uGrain, q / 1900.).r, b = texture2D(uGrain, q / 610. + .3).g, c = texture2D(uGrain, q / 170. + .7).b;
  float h = a * .5 + b * .32 + c * .18;
  // Lit from the sun's side: compare with the height a little nearer to it.
  vec2 s = normalize(uSun.xz + .0001) * 55.;
  float h2 = texture2D(uGrain, (q + s) / 1900.).r * .5 + texture2D(uGrain, (q + s) / 610. + .3).g * .32 + texture2D(uGrain, (q + s * .5) / 170. + .7).b * .18;
  float lit = clamp(.55 + (h - h2) * 5.5, 0., 1.);
  vec3 shade = mix(uHaze * vec3(.62, .66, .78), uSea * .8, .25 + .4 * h);
  vec3 col = mix(shade, uSea * (vec3(.7) + uSunColour * .075), lit * smoothstep(.2, .7, h));
  return throughAir(col, p);
}
`;

type Program = { uniforms: object; fragmentShader: string; vertexShader: string };

/** Cotangent frame from the screen, so meshes needn't carry tangents. */
export const BUMP = /* glsl */ `
vec3 bumped(vec2 uv, vec2 xy) {
  vec3 p = -vViewPosition;
  vec3 q0 = dFdx(p), q1 = dFdy(p);
  vec2 s0 = dFdx(uv), s1 = dFdy(uv);
  vec3 N = normal;
  vec3 a = cross(q1, N), b = cross(N, q0);
  vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y;
  float k = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
  float z = sqrt(max(1. - dot(xy, xy), .04));
  return normalize(T * (xy.x * k) - B * (xy.y * k) + N * z);
}
`;

/**
 * Gives one of three's own materials the valley's air, mountain and cloud
 * shadows, and lightning.
 */
export function withAir(
  m: THREE.Material,
  uniforms: object,
  key: string,
  extra?: (s: Program) => void,
) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vAt;")
      .replace(
        "#include <fog_vertex>",
        `vec4 airAt = vec4(transformed, 1.);
#ifdef USE_INSTANCING
  airAt = instanceMatrix * airAt;
#endif
  vAt = (modelMatrix * airAt).xyz;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vAt;\n${LIGHT}\n${GROUND}`)
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
float sunny = sunAt(vAt);
reflectedLight.directDiffuse *= sunny;
reflectedLight.directSpecular *= sunny;`,
      )
      .replace(
        "#include <opaque_fragment>",
        `outgoingLight += diffuseColor.rgb * flashLight(vAt, inverseTransformDirection(normal, viewMatrix));
outgoingLight = throughAir(outgoingLight, vAt);
#include <opaque_fragment>`,
      );
    extra?.(s);
  };
  m.customProgramCacheKey = () => key;
}
