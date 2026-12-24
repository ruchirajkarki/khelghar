/** The sky, and the haze that everything fades into. One set of numbers for both, so they always meet. */
import {
  BackSide,
  type Color,
  type IUniform,
  Mesh,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  type Texture,
  Vector3,
  type WebGLProgramParametersWithUniforms,
  type WebGLRenderer,
} from "three";
import { type Look, sunWay } from "./look";

/** Shared by every material, by reference: change one and all of them follow. */
export const air = {
  uSun: { value: new Vector3(0, 1, 0) },
  uSunLight: { value: null as unknown as Color },
  uTop: { value: null as unknown as Color },
  uMid: { value: null as unknown as Color },
  uLow: { value: null as unknown as Color },
  uGlow: { value: null as unknown as Color },
  uHaze: { value: null as unknown as Color },
  uThick: { value: 0.001 },
  uClouds: { value: 0.3 },
  uStars: { value: 0 },
  uMoon: { value: 0 },
  uTime: { value: 0 },
  /** Extra murk close by: in the storm, or under the sand. */
  uMurk: { value: 0 },
  /** Light thrown up by glowing sand. */
  uUnder: { value: 0 },
} satisfies Record<string, IUniform>;

export function setAir(look: Look) {
  sunWay(look, air.uSun.value);
  air.uSunLight.value = look.sun;
  air.uTop.value = look.top;
  air.uMid.value = look.mid;
  air.uLow.value = look.low;
  air.uGlow.value = look.glow;
  air.uHaze.value = look.haze;
  air.uThick.value = look.thick;
  air.uClouds.value = look.clouds;
  air.uStars.value = look.stars;
  air.uMoon.value = look.moon ? 1 : 0;
  air.uUnder.value = look.shine;
}

export const AIR_HEAD = /* glsl */ `
uniform vec3 uSun; uniform vec3 uGlow; uniform vec3 uHaze; uniform vec3 uLow;
uniform float uThick; uniform float uMurk; uniform float uTime;
vec3 throughAir(vec3 col, vec3 from, vec3 eye) {
  vec3 ray = from - eye;
  float far = length(ray);
  ray /= max(far, 1e-3);
  // Dust hangs low: looking along the ground is thicker than looking up.
  float low = exp(-max(0.0, min(from.y, eye.y) - 4.0) * 0.016);
  float t = 1.0 - exp(-far * (uThick * low + uMurk));
  float toSun = max(dot(ray, uSun), 0.0);
  vec3 haze = mix(uHaze, uGlow * 1.25, pow(toSun, 6.0) * 0.6);
  return mix(col, haze, clamp(t, 0.0, 1.0));
}
`;

/** Gives any standard material the same air. */
export function breathe(shader: WebGLProgramParametersWithUniforms) {
  Object.assign(shader.uniforms, air);
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vAir;")
    .replace(
      "#include <project_vertex>",
      `#include <project_vertex>
      vec4 airAt = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        airAt = instanceMatrix * airAt;
      #endif
      vAir = (modelMatrix * airAt).xyz;`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\nvarying vec3 vAir;\n${AIR_HEAD}`)
    .replace(
      "#include <opaque_fragment>",
      "#include <opaque_fragment>\n gl_FragColor.rgb = throughAir(gl_FragColor.rgb, vAir, cameraPosition);",
    );
}

const SKY_FRAGMENT = /* glsl */ `
varying vec3 vWay;
uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uSunLight;
uniform float uClouds; uniform float uStars; uniform float uMoon; uniform float uDisc;
${AIR_HEAD}
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
float fbm2(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n2(p); p = mat2(1.6,1.2,-1.2,1.6) * p; a *= 0.5; } return s; }
void main() {
  vec3 w = normalize(vWay);
  float up = w.y;
  float s = max(dot(w, uSun), 0.0);
  vec3 col = mix(uLow, uMid, smoothstep(0.0, 0.26, up));
  col = mix(col, uTop, smoothstep(0.14, 0.85, up));
  // Light scattered forward, wide and then close.
  col += uGlow * (pow(s, 4.0) * 0.18 + pow(s, 32.0) * 0.32) * (1.0 - uMoon * 0.75);
  if (up > 0.015) {
    vec2 q = w.xz / (up + 0.12);
    if (uClouds > 0.01) {
      // High ice clouds combed out by the wind, and lower dust when it's stormy.
      vec2 a = vec2(q.x * 0.55 + q.y * 0.3, q.y * 1.9 - q.x * 0.9) + uTime * 0.004;
      float c = fbm2(a + fbm2(a * 0.6) * 1.5);
      float fade = smoothstep(0.02, 0.24, up);
      float cover = smoothstep(0.72 - uClouds * 0.38, 0.98 - uClouds * 0.2, c + 0.12) * fade;
      vec3 lit = mix(uMid * 1.1, uSunLight * 1.05, 0.45 + 0.5 * pow(s, 2.0));
      col = mix(col, lit, cover * (0.35 + uClouds * 0.5));
    }
    if (uStars > 0.01) {
      vec3 g = w * 190.0;
      vec3 cell = floor(g);
      float r = h21(cell.xy + cell.z * 17.3);
      vec3 off = fract(g) - 0.5;
      float spark = step(0.988, r) * smoothstep(0.34, 0.0, length(off)) * (0.5 + 0.5 * h21(cell.yz));
      float band = exp(-pow(dot(w, normalize(vec3(0.5, 0.45, -0.74))) * 3.2, 2.0));
      float milk = band * (0.35 + 0.65 * fbm2(w.xz * 7.0 + w.y * 3.0));
      col += (vec3(0.85, 0.92, 1.0) * spark * 1.5 + vec3(0.2, 0.25, 0.36) * milk * 0.62) * uStars * smoothstep(0.02, 0.3, up);
    }
  }
  if (uMoon > 0.5) {
    float edge = smoothstep(0.99925, 0.9994, s);
    vec2 m = (w - uSun * dot(w, uSun)).xz * 32.0;
    col = mix(col, vec3(0.95, 0.96, 0.92) * (1.25 - 0.45 * fbm2(m * 2.2 + 4.0)) * 1.5, edge * uDisc);
  } else {
    col += (uGlow * pow(s, 420.0) * 0.9 + uSunLight * smoothstep(0.99972, 0.99992, s) * 14.0) * uDisc * (1.0 - smoothstep(0.6, 1.0, uClouds) * 0.92);
  }
  // Below the horizon and just above it: the same haze as the land.
  vec3 haze = mix(uHaze, uGlow * 1.25, pow(s, 6.0) * 0.6);
  col = mix(haze, col, smoothstep(-0.02, 0.11, up));
  col = mix(col, uHaze, clamp(uMurk * 26.0, 0.0, 0.92));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class Sky {
  readonly mesh: Mesh<SphereGeometry, ShaderMaterial>;
  private env: Texture | null = null;

  constructor() {
    const material = new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      uniforms: { ...air, uDisc: { value: 1 } },
      vertexShader: /* glsl */ `varying vec3 vWay; void main(){ vWay = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: SKY_FRAGMENT,
    });
    this.mesh = new Mesh(new SphereGeometry(10, 32, 20), material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
  }

  /** Light from the whole sky, for everything that isn't the sun. */
  light(renderer: WebGLRenderer): Texture {
    this.env?.dispose();
    const pm = new PMREMGenerator(renderer);
    const scene = new Scene();
    // Leave the sun's disc out: its light is already in the scene.
    this.mesh.material.uniforms.uDisc.value = 0;
    const parent = this.mesh.parent;
    scene.add(this.mesh);
    this.env = pm.fromScene(scene, 0.02, 0.1, 100).texture;
    this.mesh.material.uniforms.uDisc.value = 1;
    if (parent) parent.add(this.mesh);
    else scene.remove(this.mesh);
    pm.dispose();
    return this.env;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.env?.dispose();
  }
}
