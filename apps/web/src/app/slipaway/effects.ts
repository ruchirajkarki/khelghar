/** Drops, bubbles, steam, rain, wet prints and the beam of a torch. */
import * as THREE from "three";
import type { Shared } from "./surface";

type Kind = "drop" | "bubble" | "steam" | "ink" | "spark" | "snore";
const KINDS: Record<
  Kind,
  {
    life: number;
    size: number;
    grow: number;
    fall: number;
    drag: number;
    color: number;
    alpha: number;
  }
> = {
  drop: { life: 0.7, size: 0.035, grow: 0, fall: 7, drag: 0.4, color: 0xbfe6f0, alpha: 0.75 },
  bubble: {
    life: 1.5,
    size: 0.035,
    grow: 0.02,
    fall: -1.4,
    drag: 1.6,
    color: 0xd8f6ff,
    alpha: 0.6,
  },
  steam: { life: 0.8, size: 0.16, grow: 0.7, fall: -0.7, drag: 1.4, color: 0xe8f0f0, alpha: 0.2 },
  ink: { life: 2.2, size: 0.2, grow: 0.75, fall: -0.1, drag: 2.2, color: 0x100c14, alpha: 0.5 },
  spark: { life: 0.9, size: 0.05, grow: 0, fall: -0.35, drag: 1, color: 0xffe2a0, alpha: 0.95 },
  snore: { life: 2, size: 0.05, grow: 0.06, fall: -0.32, drag: 0.4, color: 0xe8f0ff, alpha: 0.5 },
};
const MAX = 260;

export class Bits {
  readonly points: THREE.Points;
  private pos = new Float32Array(MAX * 3);
  private look = new Float32Array(MAX * 4);
  private size = new Float32Array(MAX * 2);
  private vel = new Float32Array(MAX * 3);
  private age = new Float32Array(MAX).fill(9);
  private kind: Kind[] = Array.from({ length: MAX }, () => "drop");
  private next = 0;
  private alive = 0;
  private c = new THREE.Color();

  constructor(private many: number) {
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      "position",
      new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage),
    );
    g.setAttribute(
      "look",
      new THREE.BufferAttribute(this.look, 4).setUsage(THREE.DynamicDrawUsage),
    );
    g.setAttribute(
      "size",
      new THREE.BufferAttribute(this.size, 2).setUsage(THREE.DynamicDrawUsage),
    );
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uScale: { value: 600 } },
      vertexShader:
        "attribute vec4 look; attribute vec2 size; uniform float uScale; varying vec4 vC; varying float vR; void main() { vC = look; vR = size.y; vec4 q = modelViewMatrix * vec4(position, 1.); gl_PointSize = clamp(size.x * uScale / max(.2, -q.z), 0., 220.); gl_Position = projectionMatrix * q; }",
      fragmentShader: `varying vec4 vC; varying float vR; void main() { vec2 p = gl_PointCoord * 2. - 1.; float r = length(p); if (r > 1.) discard;
        // vR: 0 soft puff, 1 round and shiny, 2 a star of light.
        float a = vR < .5 ? pow(1. - r, 1.6) : vR < 1.5 ? smoothstep(1., .8, r) * (.35 + .65 * smoothstep(.45, .95, r)) + smoothstep(.35, .0, length(p + vec2(.35, .35))) : max(0., 1. - r) * (.4 + .6 * max(smoothstep(.16, .0, abs(p.x)), smoothstep(.16, .0, abs(p.y))));
        gl_FragColor = vec4(vC.rgb, vC.a * a);
        #include <colorspace_fragment>
      }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  put(kind: Kind, x: number, y: number, z: number, vx = 0, vy = 0, vz = 0, spread = 0.3, n = 1) {
    const count = Math.max(1, Math.round(n * this.many));
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % MAX;
      this.pos[i * 3] = x + (Math.random() - 0.5) * spread * 0.3;
      this.pos[i * 3 + 1] = y + (Math.random() - 0.5) * spread * 0.3;
      this.pos[i * 3 + 2] = z + (Math.random() - 0.5) * spread * 0.3;
      this.vel[i * 3] = vx + (Math.random() - 0.5) * spread * 4;
      this.vel[i * 3 + 1] = vy + (Math.random() - 0.3) * spread * 4;
      this.vel[i * 3 + 2] = vz + (Math.random() - 0.5) * spread * 4;
      this.age[i] = -Math.random() * 0.08;
      this.kind[i] = kind;
    }
    this.alive = Math.max(this.alive, 3);
  }

  update(dt: number, scale: number) {
    (this.points.material as THREE.ShaderMaterial).uniforms.uScale.value = scale;
    this.points.visible = this.alive > 0;
    if (this.alive <= 0) return;
    this.alive -= dt;
    for (let i = 0; i < MAX; i++) {
      const k = KINDS[this.kind[i]];
      this.age[i] += dt;
      const t = this.age[i] / k.life;
      if (t >= 1 || t < 0) {
        this.size[i * 2] = 0;
        continue;
      }
      const d = Math.exp(-k.drag * dt);
      this.vel[i * 3] *= d;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d - k.fall * dt;
      this.vel[i * 3 + 2] *= d;
      for (let c = 0; c < 3; c++) this.pos[i * 3 + c] += this.vel[i * 3 + c] * dt;
      this.c.setHex(k.color);
      this.look[i * 4] = this.c.r;
      this.look[i * 4 + 1] = this.c.g;
      this.look[i * 4 + 2] = this.c.b;
      this.look[i * 4 + 3] = k.alpha * (1 - t) * Math.min(1, t * 12);
      this.size[i * 2] = k.size + k.grow * t;
      const kind = this.kind[i];
      this.size[i * 2 + 1] = kind === "steam" || kind === "ink" ? 0 : kind === "spark" ? 2 : 1;
    }
    for (const n of ["position", "look", "size"])
      this.points.geometry.attributes[n].needsUpdate = true;
  }

  dispose() {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}

const PRINTS = 70;
/** Damp rings where suckers have been, drying behind her. */
export class Prints {
  readonly mesh: THREE.InstancedMesh;
  private next = 0;
  private born = new Float32Array(PRINTS).fill(-99);
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private up = new THREE.Vector3(0, 0, 1);
  private n = new THREE.Vector3();

  constructor(shared: Shared) {
    const g = new THREE.PlaneGeometry(0.17, 0.17);
    g.setAttribute(
      "born",
      new THREE.InstancedBufferAttribute(this.born, 1).setUsage(THREE.DynamicDrawUsage),
    );
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      uniforms: { uTime: shared.u.uTime },
      vertexShader:
        "attribute float born; uniform float uTime; varying float vA; varying vec2 vU; void main() { vU = uv * 2. - 1.; vA = clamp(1. - (uTime - born) / 9., 0., 1.); gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.); }",
      fragmentShader: `varying float vA; varying vec2 vU; void main() { float a = 0.;
        for (int i = 0; i < 5; i++) { vec2 c = vec2(-.62 + .31 * float(i), mod(float(i), 2.) < .5 ? .16 : -.16); float r = length(vU - c); a = max(a, smoothstep(.2, .15, r) * (.45 + .55 * smoothstep(.07, .12, r))); }
        a = max(a, .5 * smoothstep(.75, .3, length(vU * vec2(1., 2.2)))); gl_FragColor = vec4(.0, .012, .02, a * vA * .5); }`,
    });
    this.mesh = new THREE.InstancedMesh(g, m, PRINTS);
    this.mesh.frustumCulled = false;
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < PRINTS; i++) this.mesh.setMatrixAt(i, this.m);
  }

  put(
    p: { x: number; y: number; z: number },
    n: { x: number; y: number; z: number },
    time: number,
  ) {
    const i = this.next;
    this.next = (i + 1) % PRINTS;
    this.n.set(n.x, n.y, n.z).normalize();
    this.q.setFromUnitVectors(this.up, this.n);
    this.m.makeRotationZ(Math.random() * 6);
    const turn = new THREE.Quaternion().setFromRotationMatrix(this.m);
    this.m.compose(
      new THREE.Vector3(p.x, p.y, p.z).addScaledVector(this.n, -0.005),
      this.q.multiply(turn),
      new THREE.Vector3(1, 1, 1),
    );
    this.mesh.setMatrixAt(i, this.m);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.born[i] = time;
    this.mesh.geometry.attributes.born.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}

/** Dusty air lit by a torch. */
export class Beam {
  readonly mesh: THREE.Mesh;
  private m: THREE.ShaderMaterial;
  constructor(shared: Shared, color = 0xffe6b0) {
    const g = new THREE.CylinderGeometry(0.04, 1, 1, 28, 1, true);
    g.translate(0, -0.5, 0);
    g.rotateX(Math.PI / 2);
    this.m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: shared.u.uTime,
        uC: { value: new THREE.Color(color) },
        uA: { value: 0.2 },
        uEnd: { value: 1 },
      },
      vertexShader:
        "varying vec3 vL; varying vec3 vN; varying vec3 vV; varying vec3 vW; void main() { vL = position; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix) * vec3(position.xy, 0.)); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: `uniform vec3 uC; uniform float uA, uTime, uEnd; varying vec3 vL; varying vec3 vN; varying vec3 vV; varying vec3 vW;
        void main() { float t = -vL.z; float side = pow(abs(dot(normalize(vN), vV)), 1.7);
        float dust = .8 + .2 * sin(vW.x * 7. + uTime * .6 + sin(vW.y * 9. + uTime * .4) * 2.) * sin(vW.z * 8. - uTime * .5);
        float a = uA * side * dust * pow(1. - t, 1.4) * smoothstep(0., .03, t) * smoothstep(uEnd, uEnd - .12, t);
        gl_FragColor = vec4(uC * a, 1.); }`,
    });
    this.mesh = new THREE.Mesh(g, this.m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
  }
  aim(
    from: THREE.Vector3,
    dir: THREE.Vector3,
    long: number,
    reach: number,
    half: number,
    bright: number,
  ) {
    this.mesh.position.copy(from);
    this.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);
    const r = Math.tan(half) * long;
    this.mesh.scale.set(r, r, long);
    this.m.uniforms.uEnd.value = Math.min(1, reach / long);
    this.m.uniforms.uA.value = bright;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.m.dispose();
  }
}

/** Rain, or the shop's sprinklers. */
export class Rain {
  readonly mesh: THREE.LineSegments;
  private m: THREE.ShaderMaterial;
  constructor(shared: Shared, drops: number) {
    const pos = new Float32Array(drops * 6);
    const end = new Float32Array(drops * 2);
    for (let i = 0; i < drops; i++) {
      const [x, y, z] = [Math.random(), Math.random(), Math.random()];
      pos.set([x, y, z, x, y, z], i * 6);
      end[i * 2 + 1] = 1;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("end", new THREE.BufferAttribute(end, 1));
    this.m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: shared.u.uTime,
        uMid: { value: new THREE.Vector3() },
        uBox: { value: new THREE.Vector3(14, 9, 14) },
        uA: { value: 0.3 },
        uTop: { value: 99 },
        uFloor: { value: -99 },
      },
      vertexShader:
        "attribute float end; uniform float uTime, uTop; uniform vec3 uMid, uBox; varying float vA; varying float vY; void main() { vec3 p = position * uBox; p.y -= uTime * 9.5; p.x -= uTime * 1.1; p = mod(p - uMid, uBox) - uBox * .5 + uMid; p += end * vec3(.035, .32, 0.); vY = p.y; vA = 1. - end * .8; vec4 q = viewMatrix * vec4(p, 1.); vA *= smoothstep(.6, 2., -q.z) * smoothstep(9., 5., -q.z); gl_Position = projectionMatrix * q; }",
      fragmentShader:
        "uniform float uA, uTop, uFloor; varying float vA; varying float vY; void main() { if (vY > uTop || vY < uFloor) discard; gl_FragColor = vec4(.62, .74, .86, vA * uA); }",
    });
    this.mesh = new THREE.LineSegments(g, this.m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
  }
  update(at: THREE.Vector3, top: number, floor: number, a: number) {
    this.mesh.visible = a > 0;
    this.m.uniforms.uMid.value.copy(at);
    this.m.uniforms.uTop.value = top;
    this.m.uniforms.uFloor.value = floor;
    this.m.uniforms.uA.value = a;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.m.dispose();
  }
}

/** Cloud over the harbour, a moon behind it, and in the end the morning. */
export class Sky {
  readonly mesh: THREE.Mesh;
  readonly m: THREE.ShaderMaterial;
  constructor(shared: Shared) {
    this.m = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { uTime: shared.u.uTime, uDawn: { value: 0 } },
      vertexShader:
        "varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.); }",
      fragmentShader: `uniform float uTime, uDawn; varying vec3 vD;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + 1.), f.x), f.y); }
        float cloud(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * n(p); p = p * 2.03 + 3.1; a *= .5; } return s; }
        void main() { vec3 d = normalize(vD); float up = max(d.y, 0.);
          vec3 night = mix(vec3(.05, .085, .14), vec3(.008, .016, .04), pow(up, .5));
          vec3 day = mix(vec3(.95, .42, .2), vec3(.16, .2, .36), smoothstep(0., .5, up)); day = mix(day, vec3(.5, .24, .26), .3);
          float west = smoothstep(-.2, 1., -d.x); day *= .55 + .6 * west;
          vec3 moonAt = normalize(vec3(-.8, .42, -.42)); float m = dot(d, moonAt);
          float c = cloud(d.xz / (up + .18) * 1.3 + uTime * vec2(.012, .006)); float thin = smoothstep(.62, .32, c);
          night += vec3(.75, .8, .85) * smoothstep(.9988, .9992, m) * (.25 + .75 * thin) + vec3(.2, .28, .4) * pow(max(m, 0.), 60.) * (.35 + .9 * c) + vec3(.05, .07, .1) * pow(max(m, 0.), 8.);
          night += vec3(.03, .04, .055) * c * (.4 + up);
          day += vec3(.5, .24, .12) * c * (1. - up) * .7;
          gl_FragColor = vec4(mix(night, day, uDawn), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(120, 24, 16), this.m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -5;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.m.dispose();
  }
}
