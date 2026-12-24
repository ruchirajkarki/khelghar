/**
 * The one surface everything solid is made of. A vertex says which of the 24
 * scanned surfaces it wears, its paint and its shade; the light, soot and wet
 * come from the two boxes in light.ts; the sun has a shadow map that is drawn
 * once for the place and a small one that follows you for whatever moves.
 */
import * as THREE from "three";

export interface Shared {
  [name: string]: THREE.IUniform;
}

const VERT = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
attribute vec4 aCol;
attribute vec2 aSurf;
#ifdef USE_INSTANCING
attribute vec3 aTint;
#endif
uniform vec3 uTint;
varying vec3 vPos;
varying vec3 vNor;
varying vec2 vUv2;
varying vec4 vCol;
varying vec3 vTint;
flat varying vec2 vSurf;
void main() {
  vec3 p = position;
  vec3 n = normal;
  #ifdef USE_SKINNING
    mat4 sk = skinWeight.x * getBoneMatrix(skinIndex.x) + skinWeight.y * getBoneMatrix(skinIndex.y)
      + skinWeight.z * getBoneMatrix(skinIndex.z) + skinWeight.w * getBoneMatrix(skinIndex.w);
    sk = bindMatrixInverse * sk * bindMatrix;
    p = (sk * vec4(p, 1.0)).xyz;
    n = mat3(sk) * n;
  #endif
  vec4 w = vec4(p, 1.0);
  #ifdef USE_INSTANCING
    w = instanceMatrix * w;
    n = mat3(instanceMatrix) * n;
    vTint = aTint;
  #else
    vTint = uTint;
  #endif
  w = modelMatrix * w;
  vPos = w.xyz;
  vNor = normalize(mat3(modelMatrix) * n);
  vUv2 = uv;
  vCol = vec4(aCol.rgb * aCol.rgb * 4.0, aCol.a);
  vSurf = aSurf;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */ `
precision highp sampler2DArray;
precision highp sampler3D;
precision highp sampler2DShadow;
uniform sampler2DArray uColour;
uniform sampler2DArray uRelief;
uniform sampler3D uStill;
uniform sampler3D uLive;
uniform sampler2D uEnv;
uniform sampler2DShadow uShadeA;
uniform sampler2DShadow uShadeB;
uniform mat4 uSunA;
uniform mat4 uSunB;
uniform vec3 uLo;
uniform vec3 uInv;
uniform vec3 uSun;
uniform vec3 uSunCol;
uniform vec3 uSkyUp;
uniform vec3 uSkyMid;
uniform vec3 uSkyLow;
uniform vec3 uFog;
uniform float uFogFar;
uniform float uTime;
uniform float uLift;
uniform float uRain;
uniform float uNight;
uniform vec3 uHero;
uniform float uCut;
uniform vec4 uOwn; // soot, wet, glow scale, shine
varying vec3 vPos;
varying vec3 vNor;
varying vec2 vUv2;
varying vec4 vCol;
varying vec3 vTint;
flat varying vec2 vSurf;

float hash(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

vec3 fireCol(float g) { return mix(vec3(1.0, 0.26, 0.045), vec3(1.0, 0.56, 0.22), clamp(g * 0.8, 0.0, 1.0)); }

vec3 env(vec3 d, float blur) {
  vec2 q = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, acos(clamp(d.y, -1.0, 1.0)) * 0.31830989);
  return textureLod(uEnv, q, blur * 6.0).rgb;
}

float shadow(vec3 p, vec3 n) {
  vec4 a = uSunA * vec4(p + n * 0.07, 1.0);
  float s = 1.0;
  if (all(lessThan(abs(a.xy - 0.5), vec2(0.499))) && a.z < 1.0) {
    #ifdef FINE
      vec2 e = vec2(0.7 / float(SHADOW_SIZE));
      s = 0.25 * (texture(uShadeA, vec3(a.xy + e, a.z)) + texture(uShadeA, vec3(a.xy - e, a.z))
        + texture(uShadeA, vec3(a.x + e.x, a.y - e.y, a.z)) + texture(uShadeA, vec3(a.x - e.x, a.y + e.y, a.z)));
    #else
      s = texture(uShadeA, a.xyz);
    #endif
  }
  vec4 b = uSunB * vec4(p + n * 0.03, 1.0);
  if (all(lessThan(abs(b.xy - 0.5), vec2(0.49))) && b.z < 1.0) s = min(s, texture(uShadeB, b.xyz));
  return s;
}

vec3 tone(vec3 c) {
  c *= uLift;
  return clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  int code = int(vSurf.y + 0.5);
  float layer = floor(vSurf.x + 0.5);
  vec3 eye = cameraPosition - vPos;
  float far = length(eye);
  vec3 E = eye / far;

  // What stands between the camera and you melts away.
  if (uCut > 0.0 && (code & 8) == 0) {
    vec3 h = uHero - cameraPosition;
    float hl = dot(h, h);
    float t = dot(vPos - cameraPosition, h) / hl;
    if (t < 0.9) {
      float off = length(vPos - cameraPosition - h * t) / max(0.25, t);
      // The hole closes as it nears you, so it never eats the wall you are beside.
      float r = uCut * smoothstep(0.9, 0.62, t);
      float keep = smoothstep(r * 0.62, r + 0.001, off);
      if (vNor.y > 0.6 && vPos.y < uHero.y - 0.3) keep = 1.0;
      if (keep < 1.0 && keep < hash(gl_FragCoord.xy) + 0.02) discard;
    }
  }

  vec4 A = texture(uColour, vec3(vUv2, layer));
  vec3 Ng = normalize(vNor);
  if (!gl_FrontFacing) Ng = -Ng;
  vec3 N = Ng;
  vec3 alb = A.rgb * vCol.rgb * 1.55;
  if ((code & 2) != 0) alb *= vTint;
  float metal = (code & 1) != 0 ? 1.0 : 0.0;
  float rough = 0.75;
  float ao = vCol.a;
  #ifdef RELIEF
    vec4 B = texture(uRelief, vec3(vUv2, layer));
    vec3 p1 = dFdx(vPos), p2 = dFdy(vPos);
    vec2 t1 = dFdx(vUv2), t2 = dFdy(vUv2);
    vec3 q1 = cross(p2, N), q2 = cross(N, p1);
    vec3 T = q1 * t1.x + q2 * t2.x;
    vec3 C = q1 * t1.y + q2 * t2.y;
    float inv = inversesqrt(max(max(dot(T, T), dot(C, C)), 1e-12));
    vec2 nm = B.rg * 2.0 - 1.0;
    float near = clamp(1.6 - far * 0.035, 0.25, 1.0);
    N = normalize(N + (T * nm.x + C * nm.y) * inv * near * 1.15);
    rough = B.b;
    ao *= mix(1.0, B.a, near);
  #endif

  // Ask the boxes of air.
  vec3 at = (vPos + Ng * 0.75 - uLo) * uInv;
  vec4 still = texture(uStill, at);
  vec4 live = texture(uLive, at);
  vec4 skin = texture(uLive, (vPos + Ng * 0.25 - uLo) * uInv);
  float glow = live.r * live.r * 2.5;
  float speck = A.a;

  // Soot: thick where it is thick, broken up by the surface at its edges.
  float s = max(skin.g * 1.25, uOwn.x);
  s = smoothstep(0.12, 0.82, s + (speck - 0.5) * 0.42 * step(0.01, s));
  alb = mix(alb, alb * 0.1 + vec3(0.008, 0.007, 0.006), s * 0.93);
  rough = mix(rough, 0.95, s * 0.8);
  metal *= 1.0 - s * 0.8;

  // Wet: darker, smoother, and lying in the low places of a floor.
  float wet = clamp(max(skin.b * 1.5, max(uOwn.y, uRain * still.a * smoothstep(-0.2, 0.6, Ng.y))), 0.0, 1.0);
  float pool = smoothstep(0.55, 0.95, wet + (0.5 - speck) * 0.45) * smoothstep(0.75, 0.97, Ng.y);
  alb *= mix(1.0, 0.52, wet * (1.0 - metal));
  rough = mix(rough, max(0.16, rough * 0.4), wet);
  rough = mix(rough, 0.04, pool);
  N = normalize(mix(N, Ng, pool * 0.92));

  vec3 F0 = mix(vec3(0.04), alb, metal);
  vec3 body = alb * (1.0 - metal);
  float nv = clamp(dot(N, E), 0.02, 1.0);

  // Sky, lamps, fire.
  float flick = 0.93 + 0.07 * sin(uTime * 9.0 + vPos.x * 0.7) * sin(uTime * 5.3 + vPos.z * 0.6);
  vec3 lamp = still.rgb * still.rgb * 2.0;
  vec3 fire = fireCol(glow) * glow * 3.1 * flick;
  vec3 dome = N.y > 0.0 ? mix(uSkyMid, uSkyUp, N.y) : mix(uSkyMid, uSkyLow, -N.y);
  // Which way the light comes from: compare a step along the normal with one away from it.
  #ifdef FINE
    vec3 bt = (vPos + N * 1.9 - uLo) * uInv;
    vec4 l2 = texture(uLive, bt);
    vec4 s2 = texture(uStill, bt);
    float gd = clamp(0.62 + (l2.r - live.r) * 2.2 + 0.25 * dot(N, Ng), 0.3, 1.7);
    fire *= gd;
    lamp *= clamp(0.62 + (dot(s2.rgb, vec3(1.0)) - dot(still.rgb, vec3(1.0))) * 1.2 + 0.25 * dot(N, Ng), 0.3, 1.7);
  #else
    fire *= 0.6 + 0.4 * dot(N, Ng);
  #endif
  // Even a shut room has a little light to see by.
  vec3 c = body * ao * (dome * still.a + lamp + fire + uSkyMid * 0.3 + uSkyLow * 0.4);

  // Sun or moon.
  float nl = clamp(dot(N, uSun), 0.0, 1.0);
  float sh = 0.0;
  if (nl > 0.0) sh = shadow(vPos, Ng) * nl;
  c += body * uSunCol * sh;
  float a2 = max(rough * rough, 0.003);
  a2 *= a2;
  vec3 H = normalize(uSun + E);
  float nh = clamp(dot(N, H), 0.0, 1.0);
  float d = nh * nh * (a2 - 1.0) + 1.0;
  float vis = 0.25 / mix(nv, 1.0, 0.4);
  vec3 fr = F0 + (1.0 - F0) * pow(1.0 - clamp(dot(H, E), 0.0, 1.0), 5.0);
  c += uSunCol * sh * fr * min(a2 / (3.14159 * d * d) * vis, 24.0);

  // What it mirrors: sky where it can see it, and the fire a little way off.
  vec3 R = reflect(-E, N);
  vec3 Fr = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - nv, 5.0);
  vec3 mir = env(R, rough) * still.a;
  mir += lamp * 0.5;
  #ifdef FINE
    float r1 = texture(uLive, (vPos + Ng * 0.4 + R * 1.6 - uLo) * uInv).r;
    float r2 = texture(uLive, (vPos + Ng * 0.4 + R * 4.2 - uLo) * uInv).r;
    float g2 = max(r1 * r1, r2 * r2 * 0.8) * 2.5;
    mir += fireCol(g2) * g2 * 4.2 * flick * (1.0 - rough * 0.6);
  #else
    mir += fire * 1.2;
  #endif
  c += mir * Fr * ao;

  // Embers in what has burned.
  float ember = smoothstep(0.5, 1.0, s) * smoothstep(0.32, 0.9, skin.r) * smoothstep(0.55, 0.25, speck);
  c += vec3(1.6, 0.28, 0.03) * ember * (0.6 + 0.4 * sin(uTime * 2.1 + vPos.x * 5.0 + vPos.y * 3.0)) * (1.0 - wet);
  if ((code & 4) != 0) c = alb * 2.1 * uOwn.z * uNight + c * 0.3;
  // A thin bright rim keeps you and the folk clear of the background.
  c += uOwn.w * pow(1.0 - nv, 3.0) * (dome * 0.9 + fire * 0.35 + lamp * 0.5);

  float fog = 1.0 - exp(-pow(far / uFogFar, 1.6));
  c = mix(c, uFog, fog);
  gl_FragColor = vec4(pow(tone(c), vec3(0.4545)), 1.0);
}`;

const DEPTH_VERT = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
void main() {
  vec3 p = position;
  #ifdef USE_SKINNING
    mat4 sk = skinWeight.x * getBoneMatrix(skinIndex.x) + skinWeight.y * getBoneMatrix(skinIndex.y)
      + skinWeight.z * getBoneMatrix(skinIndex.z) + skinWeight.w * getBoneMatrix(skinIndex.w);
    p = (bindMatrixInverse * sk * bindMatrix * vec4(p, 1.0)).xyz;
  #endif
  vec4 w = vec4(p, 1.0);
  #ifdef USE_INSTANCING
    w = instanceMatrix * w;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * w;
}`;

export interface Fineness {
  relief: boolean;
  fine: boolean;
  shadow: number;
}

export function surfaceMaterial(shared: Shared, q: Fineness, own: Shared = {}) {
  const m = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      ...shared,
      uTint: { value: new THREE.Vector3(1, 1, 1) },
      uOwn: { value: new THREE.Vector4(0, 0, 1, 0) },
      ...own,
    },
    defines: { SHADOW_SIZE: q.shadow },
  });
  if (q.relief) m.defines.RELIEF = 1;
  if (q.fine) m.defines.FINE = 1;
  return m;
}

export function depthMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: DEPTH_VERT,
    fragmentShader: "void main() { gl_FragColor = vec4(1.0); }",
    side: THREE.DoubleSide,
  });
}

/** Shared by the shaders that aren't the surface: the same light, tone and fog. */
export const AIR = /* glsl */ `
precision highp sampler3D;
uniform sampler3D uStill;
uniform sampler3D uLive;
uniform vec3 uLo;
uniform vec3 uInv;
uniform vec3 uSkyUp;
uniform vec3 uSkyMid;
uniform vec3 uFog;
uniform float uFogFar;
uniform float uTime;
uniform float uLift;
vec3 tone(vec3 c) {
  c *= uLift;
  c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
  return pow(c, vec3(0.4545));
}
vec3 fireCol(float g) { return mix(vec3(1.0, 0.26, 0.045), vec3(1.0, 0.56, 0.22), clamp(g * 0.8, 0.0, 1.0)); }
/** Light in the open air at p. */
vec3 airLight(vec3 p) {
  vec3 at = (p - uLo) * uInv;
  vec4 s = texture(uStill, at);
  float g = texture(uLive, at).r;
  g = g * g * 2.5;
  return mix(uSkyMid, uSkyUp, 0.5) * s.a + s.rgb * s.rgb * 2.0 + fireCol(g) * g * 2.6;
}
float haze(float far) { return 1.0 - exp(-pow(far / uFogFar, 1.6)); }
`;
