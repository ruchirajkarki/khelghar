/** The sky: a clear afternoon over the meadow, and on the far side a night with an aurora and a near moon. */
import * as THREE from "three";

export class Sky {
  readonly mesh: THREE.Mesh;
  private readonly u = {
    uUp: { value: new THREE.Vector3(0, 1, 0) },
    uSun: { value: new THREE.Vector3(0.45, 0.62, 0.3).normalize() },
    uNight: { value: 0 },
    uTime: { value: 0 },
    uShow: { value: 1 },
    uSpace: { value: 0 },
    uGlow: { value: 0 },
  };
  constructor() {
    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(900, 40, 24),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: this.u,
        vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * viewMatrix * vec4(position * 0.9 + cameraPosition, 1.0); gl_Position.z = gl_Position.w * 0.99999; }`,
        fragmentShader: `
varying vec3 vDir; uniform vec3 uUp; uniform vec3 uSun; uniform float uNight; uniform float uTime; uniform float uShow; uniform float uSpace; uniform float uGlow;
float h3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float n3(vec3 p) { vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float f3(vec3 p) { return n3(p) * 0.55 + n3(p * 2.1) * 0.28 + n3(p * 4.3) * 0.17; }
void main() {
  vec3 d = normalize(vDir);
  float up = dot(d, uUp);
  // Day: pale gold low down, clear blue-green above, a few long clouds.
  vec3 day = mix(vec3(0.93, 0.78, 0.56), vec3(0.42, 0.62, 0.7), smoothstep(-0.12, 0.3, up));
  day = mix(day, vec3(0.12, 0.27, 0.42), smoothstep(0.2, 0.95, up));
  float s = max(0.0, dot(d, uSun));
  day += vec3(1.0, 0.75, 0.42) * (pow(s, 7.0) * 0.28 + pow(s, 90.0) * 0.5) + vec3(1.0, 0.92, 0.75) * smoothstep(0.9988, 0.9994, s) * 6.0;
  float cl = f3(d * vec3(3.0, 9.0, 3.0) + vec3(uTime * 0.004, 0.0, 0.0));
  day = mix(day, vec3(1.0, 0.9, 0.78), smoothstep(0.54, 0.75, cl) * smoothstep(0.02, 0.25, up) * 0.75);
  // Night: stars, a ribbon of light, a big close moon.
  vec3 night = mix(vec3(0.045, 0.075, 0.1), vec3(0.006, 0.01, 0.02), smoothstep(-0.1, 0.55, up));
  vec3 g = d * 170.0; vec3 id = floor(g); float r = h3(id);
  vec3 off = fract(g) - 0.5;
  float star = step(0.9835, r) * smoothstep(0.32, 0.02, length(off)) * (0.4 + 1.6 * fract(r * 917.0)) * (0.75 + 0.25 * sin(uTime * 2.0 + r * 400.0));
  night += vec3(0.85, 0.92, 1.0) * star;
  night += vec3(0.05, 0.06, 0.075) * smoothstep(0.42, 0.75, f3(d * 3.4 + 7.0)) * 0.7;
  vec3 a = normalize(cross(uUp, vec3(0.3, 0.1, 0.95))); float along = dot(d, a);
  float wave = 0.24 + 0.1 * sin(along * 5.0 + uTime * 0.12) + 0.07 * sin(along * 11.0 - uTime * 0.19);
  float curtain = smoothstep(wave - 0.015, wave + 0.03, up) * exp(-max(0.0, up - wave) * 5.2);
  float rays = 0.45 + 0.55 * n3(vec3(along * 38.0, uTime * 0.25, dot(d, cross(uUp, a)) * 5.0));
  night += (vec3(0.16, 0.72, 0.42) * curtain + vec3(0.36, 0.1, 0.2) * curtain * smoothstep(0.12, 0.42, up - wave)) * rays * 1.05;
  vec3 md = normalize(vec3(-0.5, -0.72, 0.42)); float m = dot(d, md);
  if (m > 0.9835) {
    vec3 mx = normalize(cross(md, vec3(0.0, 1.0, 0.0))); vec3 my = cross(mx, md);
    vec2 q = vec2(dot(d, mx), dot(d, my)) / 0.181; float z = sqrt(max(0.0, 1.0 - dot(q, q)));
    vec3 n = vec3(q, z); float ter = f3(n * 4.0) ; float crat = smoothstep(0.45, 0.62, n3(n * 9.0));
    float lit = smoothstep(-0.1, 0.5, dot(n, normalize(vec3(0.75, 0.35, 0.55))));
    night = mix(night, vec3(0.8, 0.77, 0.68) * (0.45 + 0.6 * ter - 0.16 * crat) * (lit * 1.15 + 0.03), smoothstep(0.0, 0.03, z * z));
  }
  night += vec3(0.55, 0.6, 0.55) * pow(max(0.0, m), 60.0) * 0.12;
  vec3 c = mix(day, night, uNight);
  // From far off there is no air to speak of.
  vec3 space = vec3(0.012, 0.016, 0.026) + vec3(0.85, 0.92, 1.0) * star * 0.8 + vec3(1.0, 0.75, 0.42) * (pow(s, 40.0) * 0.25 + pow(s, 700.0) * 2.0);
  c = mix(c, space, uSpace);
  c += vec3(0.9, 0.25, 0.05) * uGlow * smoothstep(0.35, -0.15, up) * 0.6;
  gl_FragColor = vec4(c * uShow, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
  }
  get sun() {
    return this.u.uSun.value;
  }
  /** `up` at the camera, how far it is night, how much sky there is to see, and how much this is space. */
  set(up: THREE.Vector3, night: number, show: number, space: number, glow: number, time: number) {
    this.u.uUp.value.copy(up);
    this.u.uNight.value = night;
    this.u.uShow.value = show;
    this.u.uSpace.value = space;
    this.u.uGlow.value = glow;
    this.u.uTime.value = time;
    this.mesh.visible = show > 0.01;
  }
  /** Light from all round, as a small room the metal can shine in. */
  static room(night: boolean, deep: boolean): THREE.Scene {
    const s = new THREE.Scene();
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        a: { value: new THREE.Color(deep ? 0x2a1c10 : night ? 0x0a1720 : 0x9fc0cc) },
        b: { value: new THREE.Color(deep ? 0x0a0806 : night ? 0x122018 : 0x6b5a3a) },
        c: { value: new THREE.Color(deep ? 0xffb066 : night ? 0x5fbf90 : 0xfff0cf) },
        k: { value: deep ? 1.5 : night ? 0.7 : 3.2 },
      },
      vertexShader:
        "varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `varying vec3 d; uniform vec3 a; uniform vec3 b; uniform vec3 c; uniform float k;
void main() { vec3 n = normalize(d); vec3 x = mix(b, a, smoothstep(-0.25, 0.35, n.y));
x += c * k * (smoothstep(0.86, 0.97, dot(n, normalize(vec3(0.5, 0.65, 0.35)))) + 0.4 * smoothstep(0.9, 0.98, dot(n, normalize(vec3(-0.7, 0.35, -0.5)))));
gl_FragColor = vec4(x, 1.0); }`,
    });
    s.add(new THREE.Mesh(new THREE.SphereGeometry(5, 24, 16), m));
    return s;
  }
  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
