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

/** For three's own materials: swap its fog for the valley's air. */
export function withAir(
  m: {
    onBeforeCompile: (
      s: { uniforms: object; fragmentShader: string; vertexShader: string },
      r: never,
    ) => void;
    customProgramCacheKey: () => string;
  },
  uniforms: object,
  key: string,
  extra?: (s: { uniforms: object; fragmentShader: string; vertexShader: string }) => void,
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
      .replace("#include <common>", `#include <common>\nvarying vec3 vAt;\n${LIGHT}`)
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
