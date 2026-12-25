/**
 * Everything on the sand that isn't alive. Things of a kind are drawn together
 * (one call each), only those near enough to matter, and the land repeats, so
 * each is put at whichever copy of its place is closest.
 */
import { apart, type Land, type Post, type Ride } from "@khelghar/sandhook";
import {
  AdditiveBlending,
  type BufferAttribute,
  type BufferGeometry,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  ShaderMaterial,
  Vector3,
} from "three";
import { AIR_HEAD, air, breathe } from "./air";
import type { Assets } from "./assets";
import { plain } from "./assets";

const m = new Matrix4();
const q = new Quaternion();
const p = new Vector3();
const s = new Vector3();
const u = new Vector3();
const Y = new Vector3(0, 1, 0);

export type Shapes = Map<string, BufferGeometry>;

/** Unpack a sheet of models once a visit. */
export async function shapesOf(assets: Assets, file: string): Promise<Shapes> {
  const g = await assets.file(file);
  const out: Shapes = new Map();
  for (const o of g.scene.children) out.set(o.name, plain(o));
  return out;
}

/** How each solid thing in the rules is drawn: which model, and its size as built. */
function modelFor(post: Post, i: number): { name: string; r: number; top: number } {
  switch (post.kind) {
    case "rib":
      return { name: "rib", r: post.r, top: post.top };
    case "tower":
      return i % 2 ? { name: "tower_b", r: 4, top: 12.6 } : { name: "tower_a", r: 4.4, top: 14.5 };
    case "wall":
      return post.lean === 2
        ? { name: "bar", r: 5.4, top: 9 }
        : post.lean === 1
          ? { name: "gate", r: 5.4, top: 8 }
          : { name: "wall", r: 5.6, top: 8 };
    case "shard":
      return { name: "shard", r: 1.35, top: 3.4 };
    default:
      return i % 2 ? { name: "rock_a", r: 2.1, top: 3 } : { name: "rock_b", r: 2.4, top: 2.2 };
  }
}

interface Kind {
  mesh: InstancedMesh;
  posts: { post: Post; r: number; top: number; odd: number }[];
  /** How many, from the front, are close enough to throw a shadow. */
  close: number;
}

const away = (p: Post, x: number, z: number) => apart(p.x, x) ** 2 + apart(p.z, z) ** 2;

export class Posts {
  readonly group = new Group();
  private kinds: Kind[] = [];
  private cx = Number.NaN;
  private cz = Number.NaN;
  private fx = 0;
  private fz = 0;
  private far: number;
  /** Ruins come up out of the sand when the wind turns: 0 buried, 1 out. */
  risen = 1;

  constructor(land: Land, shapes: Shapes, material: MeshStandardMaterial, far: number) {
    this.far = far;
    const by = new Map<string, Kind["posts"]>();
    land.posts.forEach((post, i) => {
      const k = modelFor(post, i);
      if (!shapes.has(k.name)) return;
      const list = by.get(k.name) ?? [];
      list.push({ post, r: k.r, top: k.top, odd: (Math.sin(i * 91.7) * 43758.5) % 1 });
      by.set(k.name, list);
    });
    for (const [name, posts] of by) {
      const mesh = new InstancedMesh(shapes.get(name) as BufferGeometry, material, posts.length);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      const kind: Kind = { mesh, posts, close: 0 };
      // Far things needn't be drawn again for shadows nobody can see.
      let all = 0;
      mesh.onBeforeShadow = () => {
        all = mesh.count;
        mesh.count = Math.min(all, kind.close);
      };
      mesh.onAfterShadow = () => {
        mesh.count = all;
      };
      this.kinds.push(kind);
    }
  }

  /** `look` is the way the camera faces: far things behind it aren't drawn at all. */
  update(
    land: Land,
    x: number,
    z: number,
    look: { x: number; z: number },
    half: number,
    force = false,
  ) {
    const edge = Math.cos(Math.min(1.5, half + 0.42));
    const flat = Math.hypot(look.x, look.z) || 1;
    const fx = look.x / flat;
    const fz = look.z / flat;
    const turned = fx * this.fx + fz * this.fz < 0.97;
    if (!force && !turned && Math.hypot(x - this.cx, z - this.cz) < 12) return;
    this.fx = fx;
    this.fz = fz;
    this.cx = x;
    this.cz = z;
    for (const k of this.kinds) {
      let n = 0;
      k.posts.sort((a, b) => away(a.post, x, z) - away(b.post, x, z));
      k.close = 0;
      for (const { post, r, top, odd } of k.posts) {
        const dx = apart(post.x, x);
        const dz = apart(post.z, z);
        const far = Math.hypot(dx, dz);
        const reach = post.kind === "rib" || post.kind === "tower" ? this.far : this.far * 0.7;
        if (post.gone || far > reach) continue;
        if (far > 66 && dx * fx + dz * fz < far * edge) continue;
        if (far < 62) k.close = n + 1;
        const o = Math.abs(odd);
        const bar = post.lean === 2;
        const wide = (post.r / r) * (bar ? 1.05 + o * 0.45 : 1);
        const tall =
          post.kind === "rib"
            ? 1
            : Math.max((post.r / r) * 0.6, post.top / top) * (bar ? 0.6 + o * 0.75 : 1);
        const y = land.height(post.x, post.z) - (1 - this.risen) * (post.top + 3);
        p.set(x + dx, y, z + dz);
        // Ribs arch in over the way, whichever side they stand. No two rocks of a bar face alike.
        q.setFromAxisAngle(Y, -post.yaw + (bar ? (odd > 0 ? Math.PI : 0) + odd * 0.5 : 0));
        m.compose(p, q, s.set(wide, tall, bar ? wide * 1.3 : wide));
        k.mesh.setMatrixAt(n++, m);
      }
      k.mesh.count = n;
      k.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    for (const k of this.kinds) k.mesh.dispose();
  }
}

/** Cloth that flies in the wind: flags, sails, the camp's banners. */
export function clothMaterial(colour: string, trim: string, belly = 0) {
  const mat = new MeshStandardMaterial({ color: "#ffffff", roughness: 0.95, side: DoubleSide });
  mat.defines = { ...mat.defines, USE_UV: "" };
  const own = {
    uCloth: { value: new Color(colour) },
    uTrim: { value: new Color(trim) },
    uBelly: { value: belly },
  };
  mat.onBeforeCompile = (shader) => {
    breathe(shader);
    Object.assign(shader.uniforms, own);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime; uniform float uBelly;")
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `vec3 transformed = position;
        float seed = 0.0;
        #ifdef USE_INSTANCING
          seed = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z;
        #endif
        float loose = uv.x;
        if (uBelly > 0.0) { transformed.z += sin(uv.x * 3.14159) * sin(uv.y * 3.14159) * uBelly + sin(uTime * 9.0 + uv.x * 8.0) * 0.035 * uv.x; }
        else { float w = uTime * 7.0 + seed - uv.x * 5.5; transformed.z += sin(w) * 0.24 * loose; transformed.y -= loose * loose * 0.12 + cos(w * 0.8) * 0.05 * loose; }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uCloth; uniform vec3 uTrim;")
      .replace(
        "#include <color_fragment>",
        /* glsl */ `
        float weave = 0.9 + 0.1 * sin(vUv.x * 380.0) * sin(vUv.y * 300.0);
        float band = step(0.5, fract(vUv.y * 5.0 + 0.25)) * step(abs(vUv.y - 0.5), 0.32);
        float hem = step(0.955, max(vUv.y, 1.0 - vUv.y));
        diffuseColor.rgb = mix(uCloth, uTrim, max(band * 0.85, hem)) * weave;
        float torn = fract(sin(floor(vUv.y * 11.0) * 43.7) * 971.3);
        if (vUv.x > 0.86 + torn * 0.14) discard;`,
      );
  };
  return mat;
}

/** The pairs of flags along a crossing. */
export class Flags {
  readonly group = new Group();
  private poles: InstancedMesh;
  private cloth: InstancedMesh;

  constructor(ride: Ride, shapes: Shapes, material: MeshStandardMaterial) {
    const n = Math.max(1, ride.flags.length * 2);
    this.poles = new InstancedMesh(shapes.get("pole") as BufferGeometry, material, n);
    const g = new PlaneGeometry(1.7, 0.72, 10, 3);
    g.translate(0.85, 0, 0);
    this.cloth = new InstancedMesh(g, clothMaterial("#b7392b", "#f0d9a0"), n);
    this.poles.castShadow = this.cloth.castShadow = true;
    let k = 0;
    for (const f of ride.flags) {
      for (const side of [-1, 1]) {
        const z = f.z + side * 7;
        const y = ride.land.height(f.x, z);
        q.setFromAxisAngle(Y, k * 1.3);
        m.compose(p.set(f.x, y, z), q, s.set(1.25, 1.15, 1.25));
        this.poles.setMatrixAt(k, m);
        q.setFromAxisAngle(Y, -0.35 - side * 0.12);
        m.compose(p.set(f.x + 0.05, y + 4, z), q, s.set(1, 1, 1));
        this.cloth.setMatrixAt(k, m);
        k++;
      }
    }
    this.poles.count = this.cloth.count = k;
    this.poles.frustumCulled = this.cloth.frustumCulled = false;
    this.group.add(this.poles, this.cloth);
    this.group.visible = k > 0;
  }

  dispose() {
    this.poles.dispose();
    this.cloth.geometry.dispose();
    (this.cloth.material as MeshStandardMaterial).dispose();
    this.cloth.dispose();
  }
}

/** A pillar of soft light over something worth finding, seen from far off, gone when you're near. */
export function beacon(colour: string) {
  const mat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    uniforms: { ...air, uColour: { value: new Color(colour) }, uPower: { value: 1 } },
    vertexShader: `varying vec2 vUv; varying vec3 vAt; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(0.0, position.y, 0.0, 1.0); vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); w.xyz += r * position.x; vAt = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vAt; uniform vec3 uColour; uniform float uPower; ${AIR_HEAD}
      void main(){ float x = 1.0 - abs(vUv.x * 2.0 - 1.0); float a = pow(x, 2.6) * pow(1.0 - vUv.y, 1.6) * (0.75 + 0.25 * sin(uTime * 2.0 + vUv.y * 9.0)) * uPower;
        gl_FragColor = vec4(uColour * a, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const g = new PlaneGeometry(1.6, 16);
  g.translate(0, 8, 0);
  return new Mesh(g, mat);
}

/** Where the ground is about to burst, drawn as closing rings and cracks, so it isn't only a colour. */
export class Marks {
  readonly group = new Group();
  private pool: Mesh<RingGeometry, ShaderMaterial>[] = [];

  constructor() {
    for (let i = 0; i < 3; i++) {
      const g = new RingGeometry(0.05, 5, 40, 6);
      g.rotateX(-Math.PI / 2);
      const mat = new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        uniforms: { ...air, uNear: { value: 0 } },
        vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `varying vec3 vP; uniform float uNear; uniform float uTime; uniform vec3 uGlow;
          void main(){ float r = length(vP.xz); float a = atan(vP.z, vP.x);
            float ring = 1.0 - smoothstep(0.0, 0.16, abs(r - mix(4.6, 0.6, uNear)));
            float edge = 1.0 - smoothstep(0.0, 0.1, abs(r - 4.0));
            float crack = smoothstep(0.93, 1.0, abs(sin(a * 4.5 + sin(r * 3.0) * 0.7))) * smoothstep(4.4, 0.0, r) * uNear;
            float k = max(max(ring, edge * 0.8), crack);
            gl_FragColor = vec4(mix(uGlow, vec3(1.0, 0.96, 0.82), 0.6) * 1.6, k * (0.45 + 0.55 * uNear));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      });
      const mesh = new Mesh(g, mat);
      mesh.visible = false;
      mesh.renderOrder = 15;
      this.pool.push(mesh);
      this.group.add(mesh);
    }
  }

  update(ride: Ride) {
    this.pool.forEach((mesh, i) => {
      const b = ride.bolts[i];
      mesh.visible = !!b;
      if (!b) return;
      const a = mesh.geometry.attributes.position as BufferAttribute;
      mesh.position.set(b.at.x, b.at.y, b.at.z);
      // Lie on the slope.
      for (let k = 0; k < a.count; k++)
        a.setY(k, ride.land.height(b.at.x + a.getX(k), b.at.z + a.getZ(k)) - b.at.y + 0.12);
      a.needsUpdate = true;
      mesh.material.uniforms.uNear.value = 1 - Math.min(1, b.wait / 1.3);
    });
  }

  dispose() {
    for (const x of this.pool) {
      x.geometry.dispose();
      x.material.dispose();
    }
  }
}

/** Lightning: a jagged line of light from the cloud to the sand, for a blink. */
export class Bolt {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private age = 1;

  constructor() {
    const g = new PlaneGeometry(1, 1, 1, 60);
    const mat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      uniforms: { uSeed: { value: 0 }, uAge: { value: 1 } },
      vertexShader: `uniform float uSeed; varying float vX; varying float vY; float h(float n){ return fract(sin(n * 91.7 + uSeed) * 43758.5) - 0.5; }
        void main(){ float v = position.y + 0.5; vX = position.x * 2.0; vY = v; float i = floor(v * 60.0 + 0.5);
          vec4 w = modelMatrix * vec4(0.0, v * 190.0, 0.0, 1.0); vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          float big = h(floor(i / 6.0)) * 22.0 * smoothstep(0.0, 0.2, v) + h(i) * 11.0 * smoothstep(0.0, 0.03, v); w.xyz += r * (big + position.x * mix(0.7, 2.6, v)); w.z += h(i + 40.0) * 8.0 * smoothstep(0.0, 0.05, v);
          gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform float uAge; varying float vX; varying float vY; void main(){ float c = 1.0 - abs(vX); float k = pow(c, 7.0) * 9.0 + pow(c, 2.0) * 0.7; k *= (1.0 - uAge) * (0.6 + 0.4 * step(0.5, fract(uAge * 7.0))); gl_FragColor = vec4(vec3(0.86, 0.9, 1.0) * k, k); }`,
    });
    this.mesh = new Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 30;
  }

  strike(x: number, y: number, z: number) {
    this.mesh.position.set(x, y - 0.5, z);
    this.mesh.material.uniforms.uSeed.value = Math.random() * 10;
    this.age = 0;
    this.mesh.visible = true;
  }

  /** How bright the sky is lit by it, 0..1. */
  step(dt: number): number {
    if (this.age >= 1) return 0;
    this.age = Math.min(1, this.age + dt * 2.6);
    this.mesh.material.uniforms.uAge.value = this.age;
    this.mesh.visible = this.age < 1;
    return (1 - this.age) ** 2;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/** A sail: three cornered, bellied out by the wind. */
export function sailGeometry(): BufferGeometry {
  const g = new PlaneGeometry(1, 1, 12, 12);
  const a = g.attributes.position as BufferAttribute;
  const uv = g.attributes.uv as BufferAttribute;
  for (let i = 0; i < a.count; i++) {
    const x = uv.getX(i);
    const y = uv.getY(i);
    // Along the boom at the foot, narrowing to the masthead.
    const wide = 1 - y;
    a.setXYZ(i, 0.42 - y * 0.32 - x * (0.35 + wide * 3), 1.75 + y * 4.55 + x * (1 - y) * 0.32, 0);
  }
  g.computeVertexNormals();
  return g;
}

export { p as spot, u as spare };
