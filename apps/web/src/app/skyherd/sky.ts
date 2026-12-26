/** The sky behind everything: air, sun or moon, stars, high cloud, far peaks and the sea of clouds. */
import { SEA } from "@khelghar/skyherd";
import * as THREE from "three";
import { LIGHT, SEAGLSL } from "./glsl";

const SKY = /* glsl */ `
${LIGHT}
uniform sampler2D uGrain;
${SEAGLSL}
vec3 heavens(vec3 d) {
  vec3 c = skyColour(d);
  float h = d.y;
  // Stars, a few of them bright.
  if (uAir.y > .01 && h > 0.) {
    vec2 q = d.xz / (1. + h) * 190.;
    vec2 i = floor(q);
    float r = hash12(i);
    float s = smoothstep(.985, 1., r) * smoothstep(.42, 0., length(fract(q) - .5));
    c += vec3(.8, .88, 1.) * s * uAir.y * (.25 + 1.1 * fract(r * 971.)) * smoothstep(0., .3, h) * (.8 + .2 * sin(uTime * 2. + r * 900.));
    float milky = texture2D(uGrain, d.xz / (1.1 + h) * .9).r * smoothstep(.5, 0., abs(dot(d, normalize(vec3(.7, -.1, .6)))));
    c += vec3(.10, .12, .19) * milky * uAir.y * .5 * smoothstep(.05, .5, h);
  }
  // High ice cloud, combed by the wind.
  if (h > .02) {
    vec2 q = d.xz / (h + .12) * .16 + uTime * .00035;
    float a = texture2D(uGrain, q * vec2(.6, 1.9)).r * texture2D(uGrain, q * vec2(1.7, 4.3) + .37).g;
    float w = smoothstep(.2, .52, a) * uAir.z * smoothstep(.02, .22, h);
    float s = pow(max(dot(d, uSun), 0.), 8.);
    c = mix(c, uHorizon * .7 + uSunColour * (.07 + .22 * s), w * .62);
  }
  float s = dot(d, uSun);
  float disc = smoothstep(.99965, .99985, s);
  float moon = step(.5, uAir.y);
  vec3 face = uSunColour * mix(9., 3.2 * (.7 + .5 * texture2D(uGrain, d.xz * 14.).r), moon);
  c += disc * face;
  return c;
}
/** Peaks far outside the valley, and clouds stacked along the horizon. */
vec3 farOff(vec3 d, vec3 c) {
  float az = atan(d.x, -d.z);
  vec2 ring = vec2(cos(az), sin(az));
  for (int i = 2; i >= 0; i--) {
    float k = float(i);
    vec2 q = ring * (.36 + k * .21) + k * .31;
    float n = texture2D(uGrain, q).r * .72 + texture2D(uGrain, q * 3.1).g * .24 + texture2D(uGrain, q * 9.).b * .08;
    float top = (n - .42) * (.20 + k * .055) - .004 - cameraPosition.y / 34000.;
    if (d.y < top) {
      float snowy = smoothstep(.02, .055, d.y - top + .06 + (texture2D(uGrain, q * 16.).a - .5) * .05);
      float side = texture2D(uGrain, q * 7. + d.y * 3.).r - texture2D(uGrain, q * 7. + d.y * 3. + ring.yx * vec2(-1., 1.) * .013).r;
      vec3 rock = mix(uHaze * .42, uHaze * .85 + uSunColour * .05, snowy) * (1. + side * 2.6);
      c = mix(rock, mix(uHorizon, uGlow, pow(max(dot(d, uSun), 0.), 4.) * .5), .56 + k * .13);
    }
  }
  float bank = texture2D(uGrain, ring * .8 + vec2(uTime * .0004, d.y * 1.5)).g * .6 + texture2D(uGrain, ring * 2.6 + vec2(0., d.y * 4.)).r * .4;
  float w = smoothstep(.04, .0, d.y - (bank - .5) * .16);
  return mix(c, mix(uHaze, uSea * .92, .5 + .5 * bank), w * .75);
}
vec3 whole(vec3 d) {
  if (d.y > -.004) {
    vec3 c = heavens(d);
    return d.y < .22 ? farOff(d, c) : c;
  }
  float t = (${SEA.toFixed(1)} - cameraPosition.y) / d.y;
  vec3 at = cameraPosition + d * min(t, 60000.);
  return mix(seaAt(at), farOff(d, uHaze), smoothstep(9000., 30000., t));
}
`;

export class Sky {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly inverse = { value: new THREE.Matrix4() };
  /** For the light all round: the same sky on the inside of a ball. */
  private readonly dome: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly inside = new THREE.Scene();

  constructor(light: Record<string, THREE.IUniform>, grain: THREE.Texture) {
    const uniforms = { ...light, uGrain: { value: grain }, uBack: this.inverse };
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms,
        depthWrite: false,
        depthTest: true,
        depthFunc: THREE.LessEqualDepth,
        vertexShader: `uniform mat4 uBack; varying vec3 vDir;
void main() {
  vec4 a = uBack * vec4(position.xy, 1., 1.);
  vDir = a.xyz / a.w - cameraPosition;
  gl_Position = vec4(position.xy, 1., 1.);
}`,
        fragmentShader: `${SKY} varying vec3 vDir;
void main() {
  gl_FragColor = vec4(whole(normalize(vDir)), 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 50;
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(10, 24, 16),
      new THREE.ShaderMaterial({
        uniforms,
        side: THREE.BackSide,
        depthWrite: false,
        vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
        // The land below throws back a little warm light.
        fragmentShader: `${LIGHT} varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec3 c = d.y > 0. ? skyColour(d) : mix(uHorizon * .6, uHaze * vec3(.40, .35, .28), smoothstep(0., -.25, d.y));
  gl_FragColor = vec4(c, 1.);
}`,
      }),
    );
    this.inside.add(this.dome);
  }

  /** Light from all round, for things with three's own materials. */
  surround(r: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
    const p = new THREE.PMREMGenerator(r);
    const t = p.fromScene(this.inside, 0, 0.1, 100);
    p.dispose();
    return t;
  }

  look(cam: THREE.PerspectiveCamera) {
    this.inverse.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.dome.geometry.dispose();
    this.dome.material.dispose();
  }
}
