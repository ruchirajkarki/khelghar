/**
 * Soft cards lit like solid billows: smoke, dust, spray, flames, the hungry
 * wind and mist. On the low level they make the flock's bodies too.
 */
import * as THREE from "three";
import { LIGHT } from "./glsl";

export interface Puff {
  x: number;
  y: number;
  z: number;
  size: number;
  /** 0-7 billows, 8-11 wisps, 12-15 flames */
  cell: number;
  turn: number;
  r: number;
  g: number;
  b: number;
  a: number;
  /** 1 lit by the sun, 0 glowing by itself. */
  lit: number;
  /** How deep in shade it is already, 0 to 1. */
  shade: number;
}

const VERT = /* glsl */ `
attribute vec4 aAt, aTint, aKind;
varying vec2 vUv;
varying vec4 vTint, vKind;
varying vec3 vAt;
varying float vDeep;
uniform vec3 uRight, uUp;
void main() {
  float c = cos(aKind.y), s = sin(aKind.y);
  vec2 q = vec2(position.x * c - position.y * s, position.x * s + position.y * c);
  vAt = aAt.xyz + (uRight * q.x + uUp * q.y) * aAt.w;
  vec4 v = viewMatrix * vec4(vAt, 1.);
  vDeep = -v.z;
  gl_Position = projectionMatrix * v;
  float cell = aKind.x;
  vUv = (vec2(mod(cell, 4.), floor(cell / 4.)) + vec2(position.x * .5 + .5, .5 - position.y * .5) * .97 + .015) / 4.;
  vTint = aTint;
  vKind = aKind;
}`;

const FRAG = (soft: boolean) => /* glsl */ `
precision highp float;
${LIGHT}
uniform sampler2D uPuffs, uDepth;
uniform vec4 uScreen;
uniform vec3 uRight, uUp;
varying vec2 vUv;
varying vec4 vTint, vKind;
varying vec3 vAt;
varying float vDeep;
void main() {
  vec4 t = texture2D(uPuffs, vUv);
  float a = t.r * vTint.a;
  ${
    soft
      ? `float z = texture2D(uDepth, gl_FragCoord.xy * uScreen.xy).r * 2. - 1.;
  float d = 2. * uScreen.z * uScreen.w / (uScreen.w + uScreen.z - z * (uScreen.w - uScreen.z));
  a *= clamp((d - vDeep) * .16, 0., 1.);`
      : ""
  }
  a *= smoothstep(1.5, 7., vDeep);
  if (a < .004) discard;
  // The card may be turned: bring the sun into its own frame.
  float c = cos(vKind.y), s = sin(vKind.y);
  float sr = dot(uSun, uRight), su = dot(uSun, uUp);
  vec2 l = vec2(sr * c + su * s, -sr * s + su * c);
  float back = dot(uSun, normalize(vAt - cameraPosition));
  float side = mix(1. - t.g * .9, t.g, step(0., l.x)) * abs(l.x) + mix(1. - t.b * .9, t.b, step(0., l.y)) * abs(l.y) + t.a * max(-back, 0.) + (1. - t.r * .8) * max(back, 0.) * 1.4;
  side /= abs(l.x) + abs(l.y) + abs(back) + .001;
  vec3 sun = uSunColour * .24 * side * side * 1.6 * (1. - vKind.w);
  vec3 sky = skyLight(vec3(0., .5, 0.)) * (.46 + .32 * t.b) * (1. - vKind.w * .45);
  vec3 col = mix(vTint.rgb * (.55 + t.a), vTint.rgb * (sun + sky), vKind.z);
  vec3 f = uFlash.xyz - vAt;
  col += vTint.rgb * vec3(.72, .82, 1.) * uFlash.w * 5000. / (dot(f, f) + 900.) * vKind.z;
  col = throughAir(col, vAt);
  // Light of its own adds; smoke covers.
  gl_FragColor = vec4(col * a, a * mix(.18, 1., vKind.z));
  ${soft ? "" : "#include <tonemapping_fragment>\n  #include <colorspace_fragment>"}
}`;

export class Puffs {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private list: Puff[] = [];
  private n = 0;
  private at: Float32Array;
  private tint: Float32Array;
  private kind: Float32Array;
  private order: number[] = [];
  private far: Float32Array;

  constructor(
    light: object,
    sheet: THREE.Texture,
    readonly most: number,
    soft: { uDepth: THREE.IUniform; uScreen: THREE.IUniform } | null,
  ) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
    );
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.at = new Float32Array(most * 4);
    this.tint = new Float32Array(most * 4);
    this.kind = new Float32Array(most * 4);
    this.far = new Float32Array(most);
    for (const [k, a] of [
      ["aAt", this.at],
      ["aTint", this.tint],
      ["aKind", this.kind],
    ] as const)
      g.setAttribute(k, new THREE.InstancedBufferAttribute(a, 4).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = 0;
    for (let i = 0; i < most; i++)
      this.list.push({
        x: 0,
        y: 0,
        z: 0,
        size: 1,
        cell: 0,
        turn: 0,
        r: 1,
        g: 1,
        b: 1,
        a: 1,
        lit: 1,
        shade: 0,
      });
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG(!!soft),
        uniforms: {
          ...light,
          ...(soft ?? {}),
          uPuffs: { value: sheet },
          uRight: { value: new THREE.Vector3() },
          uUp: { value: new THREE.Vector3() },
        },
        transparent: true,
        depthWrite: false,
        depthTest: !soft,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 60;
  }

  begin() {
    this.n = 0;
  }

  /** The next puff to fill in, or null when there are enough. */
  next(): Puff | null {
    return this.n < this.most ? this.list[this.n++] : null;
  }

  add(
    x: number,
    y: number,
    z: number,
    size: number,
    cell: number,
    turn: number,
    c: readonly number[],
    a: number,
    lit = 1,
    shade = 0,
  ) {
    if (a <= 0.004) return;
    const p = this.next();
    if (!p) return;
    p.x = x;
    p.y = y;
    p.z = z;
    p.size = size;
    p.cell = cell;
    p.turn = turn;
    p.r = c[0];
    p.g = c[1];
    p.b = c[2];
    p.a = a;
    p.lit = lit;
    p.shade = shade;
  }

  /** Sort far to near and hand them over. */
  end(cam: THREE.Camera) {
    const m = cam.matrixWorld.elements;
    const u = this.mesh.material.uniforms;
    u.uRight.value.set(m[0], m[1], m[2]);
    u.uUp.value.set(m[4], m[5], m[6]);
    const n = this.n;
    this.order.length = n;
    for (let i = 0; i < n; i++) {
      const p = this.list[i];
      this.order[i] = i;
      this.far[i] = (p.x - m[12]) * m[8] + (p.y - m[13]) * m[9] + (p.z - m[14]) * m[10];
    }
    this.order.sort((a, b) => this.far[a] - this.far[b]);
    for (let i = 0; i < n; i++) {
      const p = this.list[this.order[i]];
      const k = i * 4;
      this.at[k] = p.x;
      this.at[k + 1] = p.y;
      this.at[k + 2] = p.z;
      this.at[k + 3] = p.size;
      this.tint[k] = p.r;
      this.tint[k + 1] = p.g;
      this.tint[k + 2] = p.b;
      this.tint[k + 3] = p.a;
      this.kind[k] = p.cell;
      this.kind[k + 1] = p.turn;
      this.kind[k + 2] = p.lit;
      this.kind[k + 3] = p.shade;
    }
    const g = this.mesh.geometry;
    g.instanceCount = n;
    for (const a of ["aAt", "aTint", "aKind"]) {
      const b = g.attributes[a] as THREE.InstancedBufferAttribute;
      b.clearUpdateRanges();
      b.addUpdateRange(0, n * 4);
      b.needsUpdate = true;
    }
    this.mesh.visible = n > 0;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

interface Mote {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  grow: number;
  cell: number;
  turn: number;
  spin: number;
  c: readonly number[];
  a: number;
  life: number;
  age: number;
  lit: number;
  drag: number;
}

/** Puffs that live a little while and go. */
export class Motes {
  private all: Mote[] = [];
  private free: Mote[] = [];

  constructor(private most: number) {}

  add(m: Partial<Mote> & { x: number; y: number; z: number; c: readonly number[] }) {
    if (this.all.length >= this.most) return;
    const o = this.free.pop() ?? ({} as Mote);
    o.vx = o.vy = o.vz = o.age = o.spin = 0;
    o.size = 2;
    o.grow = 2;
    o.cell = Math.floor(Math.random() * 8);
    o.turn = Math.random() * 6.28;
    o.a = 0.5;
    o.life = 1.2;
    o.lit = 1;
    o.drag = 1.2;
    Object.assign(o, m);
    this.all.push(o);
  }

  update(dt: number, puffs: Puffs) {
    for (let i = this.all.length - 1; i >= 0; i--) {
      const m = this.all[i];
      m.age += dt;
      if (m.age >= m.life) {
        this.all[i] = this.all[this.all.length - 1];
        this.all.pop();
        this.free.push(m);
        continue;
      }
      const k = Math.exp(-dt * m.drag);
      m.vx *= k;
      m.vy *= k;
      m.vz *= k;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.z += m.vz * dt;
      m.size += m.grow * dt;
      m.turn += m.spin * dt;
      const f = m.age / m.life;
      puffs.add(
        m.x,
        m.y,
        m.z,
        m.size,
        m.cell,
        m.turn,
        m.c,
        m.a * Math.min(1, f * 8) * (1 - f) ** 1.3,
        m.lit,
      );
    }
  }

  clear() {
    this.free.push(...this.all.splice(0));
  }
}
