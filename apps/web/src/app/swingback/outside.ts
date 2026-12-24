/** The world the giant walks through: sky, far hills, plains or sea sliding by below, weather. */
import * as THREE from "three";
import type { Scenery } from "./scenery";
import type { Air } from "./surfaces";

const NOISE = /* glsl */ `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm2(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * n2(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }
`;

export class Outside {
  readonly group = new THREE.Group();
  private sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private land: THREE.Mesh<THREE.CircleGeometry, THREE.ShaderMaterial>;
  private sea: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> | null = null;
  private moved = 0;
  seaLevel = -1e4;

  constructor(
    readonly scenery: Scenery,
    photo: THREE.Texture,
    air: Air,
    parent: THREE.Object3D,
  ) {
    const sunU = { value: scenery.sunAt / 360 - scenery.sun.azimuth / 360 };
    const uMove = { value: 0 };
    const flash = { value: 0 };
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(1100, 40, 24),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uPhoto: { value: photo },
          uTurn: sunU,
          uHaze: air.uHaze,
          uSunHaze: air.uSunHaze,
          uSunDir: air.uSunDir,
          uMove,
          uFlash: flash,
          uLevel: {
            value: new THREE.Color(scenery.skyTint).multiplyScalar(scenery.skyLevel),
          },
          uHills: { value: scenery.outside === "sea" ? 0 : 1 },
        },
        vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.99999; }`,
        fragmentShader: `
varying vec3 vDir; uniform sampler2D uPhoto; uniform float uTurn; uniform vec3 uHaze; uniform vec3 uSunHaze; uniform vec3 uSunDir; uniform float uMove; uniform float uFlash; uniform float uHills; uniform vec3 uLevel;
${NOISE}
void main() {
  vec3 d = normalize(vDir);
  float az = atan(d.x, -d.z) / 6.2831853;
  float el = degrees(asin(clamp(d.y, -1.0, 1.0)));
  float row = (90.0 - max(el, 0.4)) / 180.0 * 1024.0 / 520.0;
  vec3 c = texture2D(uPhoto, vec2(az + uTurn, 1.0 - row)).rgb;
  c = c / max(vec3(1.0) - c * 0.32, 0.1) * uLevel;
  float sun = max(dot(d, uSunDir), 0.0);
  vec3 haze = mix(uHaze, uSunHaze, pow(sun, 6.0) * 0.5 + sun * 0.06);
  c = mix(haze, c, smoothstep(-1.0, 11.0, el) * 0.96);
  // Far ranges, each paler than the one before it.
  for (int i = 2; i >= 0; i--) {
    float k = float(i);
    float x = az * (38.0 - k * 9.0) + uMove * (0.05 - k * 0.018) + k * 31.0;
    float ridge = (0.6 + 3.4 * fbm2(vec2(x, k * 7.0)) + 0.5 * n2(vec2(x * 7.0, 3.0))) * (0.7 + k * 0.5) - 0.4;
    vec3 hill = mix(vec3(0.16, 0.2, 0.17) * (uHaze + 0.25), haze, 0.62 + k * 0.14);
    c = mix(c, hill, smoothstep(0.12, -0.12, el - ridge * 1.35) * uHills);
  }
  c = mix(c, haze, smoothstep(1.2, -3.0, el));
  c += uFlash * vec3(0.7, 0.8, 1.0) * (0.35 + 0.65 * fbm2(vec2(az * 14.0, el * 0.09)));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      }),
    );
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    this.group.add(this.sky);

    this.land = new THREE.Mesh(
      new THREE.CircleGeometry(1050, 48).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        uniforms: { ...air, uMove, uFlash: flash },
        vertexShader: `varying vec3 vAt; varying vec2 vMap; void main() { vMap = position.xz; vec4 w = modelMatrix * vec4(position, 1.0); vAt = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: `
varying vec3 vAt; varying vec2 vMap; uniform float uMove; uniform vec3 uHaze; uniform vec3 uSunHaze; uniform vec3 uSunDir; uniform float uFlash;
${NOISE}
void main() {
  vec2 p = (vMap + vec2(0.0, -uMove)) * 0.011;
  float big = fbm2(p * 0.55);
  float woods = smoothstep(0.42, 0.6, fbm2(p * 1.3 + 9.0));
  float tree = n2(p * 46.0) * 0.6 + n2(p * 95.0) * 0.4;
  vec3 grass = mix(vec3(0.17, 0.2, 0.06), vec3(0.34, 0.29, 0.13), big);
  vec2 f = floor(p * 5.0 + n2(p * 2.0) * 1.4);
  grass = mix(grass, mix(vec3(0.3, 0.26, 0.09), vec3(0.16, 0.24, 0.07), h21(f)), smoothstep(0.5, 0.62, big) * 0.7);
  vec3 c = mix(grass, vec3(0.045, 0.085, 0.03) * (0.5 + 1.1 * tree), woods);
  // A river that keeps the giant company.
  float bend = p.x - 1.4 - 1.6 * sin(p.y * 0.42) - 0.6 * sin(p.y * 1.13 + 1.0);
  float water = smoothstep(0.17, 0.12, abs(bend + 0.15 * n2(p * 5.0)));
  vec3 d = normalize(vAt - cameraPosition);
  vec3 shine = mix(uHaze, uSunHaze, pow(max(dot(reflect(d, vec3(0, 1, 0)), uSunDir), 0.0), 20.0)) * 0.9;
  c = mix(c, shine, water);
  c *= 1.35;
  float far = length(vMap) / 1050.0;
  float sun = max(dot(d, uSunDir), 0.0);
  vec3 haze = mix(uHaze, uSunHaze, pow(sun, 6.0) * 0.5 + sun * 0.06);
  c = mix(c, haze, 1.0 - exp(-far * 3.0 - 0.1));
  c += uFlash * 0.12;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      }),
    );
    this.land.position.y = -190;
    this.land.visible = scenery.outside !== "none";
    this.group.add(this.land);
    this.sky.visible = scenery.outside !== "none";

    if (scenery.outside === "sea") {
      this.sea = new THREE.Mesh(
        new THREE.PlaneGeometry(1500, 1500, 60, 60).rotateX(-Math.PI / 2),
        new THREE.ShaderMaterial({
          uniforms: { ...air, uMove },
          vertexShader: `
varying vec3 vAt; varying vec2 vMap; uniform float uTime;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vMap = w.xz;
  w.y += sin(w.x * 0.045 + uTime * 0.9) * 0.55 + sin(w.z * 0.06 - uTime * 1.1) * 0.5;
  vAt = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
          fragmentShader: `
varying vec3 vAt; varying vec2 vMap; uniform float uTime; uniform float uMove; uniform vec3 uHaze; uniform vec3 uSunHaze; uniform vec3 uSunDir;
${NOISE}
float swell(vec2 p) { return fbm2(p * 0.09 + vec2(uTime * 0.09, -uTime * 0.05)) * 1.7 + fbm2(p * 0.42 - vec2(uTime * 0.25, uTime * 0.16)) * 0.42; }
void main() {
  vec2 p = vMap + vec2(0.0, -uMove);
  float e = 0.35;
  float a = swell(p);
  vec3 n = normalize(vec3(a - swell(p + vec2(e, 0)), e * 1.35, a - swell(p + vec2(0, e))));
  vec3 d = normalize(vAt - cameraPosition);
  float far = length(vAt - cameraPosition);
  n = normalize(mix(n, vec3(0, 1, 0), smoothstep(40.0, 500.0, far) * 0.8));
  float fres = 0.03 + 0.97 * pow(1.0 - max(dot(n, -d), 0.0), 5.0);
  vec3 r = reflect(d, n);
  float sun = max(dot(r, uSunDir), 0.0);
  vec3 sky = mix(uHaze * vec3(0.75, 0.95, 1.1), uSunHaze, pow(max(dot(d, uSunDir), 0.0), 4.0) * 0.6);
  vec3 deep = mix(vec3(0.012, 0.075, 0.085), vec3(0.05, 0.22, 0.2), smoothstep(0.9, 1.6, a));
  vec3 c = mix(deep, sky, fres) + uSunHaze * (pow(sun, 260.0) * 5.0 + pow(sun, 30.0) * 0.25);
  float foam = smoothstep(1.28, 1.6, a + 0.35 * n2(p * 1.6 + uTime * 0.3)) * smoothstep(0.25, 0.75, n2(p * 3.1 - uTime * 0.2));
  c = mix(c, vec3(0.85, 0.92, 0.92), foam * 0.7);
  float s2 = max(dot(d, uSunDir), 0.0);
  vec3 haze = mix(uHaze, uSunHaze, pow(s2, 6.0) * 0.5 + s2 * 0.06);
  c = mix(c, haze, 1.0 - exp(-far * 0.0042));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
        }),
      );
      this.sea.frustumCulled = false;
      this.sea.visible = false;
      parent.add(this.sea);
    }
    this.flash = flash;
    this.uMove = uMove;
    parent.add(this.group);
  }
  readonly flash: { value: number };
  private uMove: { value: number };

  /** roll and heave come from the giant: everything outside tips the other way. */
  update(
    eye: THREE.Vector3,
    forward: THREE.Vector3,
    roll: number,
    heave: number,
    pace: number,
    dt: number,
    still: boolean,
  ) {
    this.moved += pace * dt;
    this.uMove.value = -this.moved;
    this.flash.value *= Math.exp(-dt * 7);
    this.group.position.copy(eye);
    this.group.quaternion.setFromAxisAngle(forward, still ? 0 : -roll);
    if (!still) this.group.position.y -= heave * 9;
    if (this.sea) {
      this.sea.visible = this.seaLevel > -900;
      this.sea.position.set(
        Math.round(eye.x / 25) * 25,
        this.seaLevel - heave * 0.7,
        Math.round(eye.z / 25) * 25,
      );
      this.land.visible = !this.sea.visible;
    }
  }

  dispose() {
    for (const m of [this.sky, this.land, this.sea]) {
      m?.geometry.dispose();
      m?.material.dispose();
      m?.removeFromParent();
    }
    this.group.removeFromParent();
  }
}
