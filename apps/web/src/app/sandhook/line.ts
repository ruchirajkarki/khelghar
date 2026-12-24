/** Two soft things: the rope, which sags, tightens, hums and frays, and the long tails of a scarf. */
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from "three";
import { breathe } from "./air";

const SEGMENTS = 26;
const SIDES = 5;
const p = new Vector3();
const n = new Vector3();
const b = new Vector3();
const t = new Vector3();

export class RopeMesh {
  readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  private uniforms = { uStrain: { value: 0 } };
  private hum = 0;

  constructor() {
    const g = new BufferGeometry();
    const count = (SEGMENTS + 1) * (SIDES + 1);
    for (const [name, size] of [
      ["position", 3],
      ["normal", 3],
      ["uv", 2],
    ] as const) {
      const a = new BufferAttribute(new Float32Array(count * size), size);
      a.setUsage(DynamicDrawUsage);
      g.setAttribute(name, a);
    }
    const index: number[] = [];
    for (let i = 0; i < SEGMENTS; i++) {
      for (let j = 0; j < SIDES; j++) {
        const a = i * (SIDES + 1) + j;
        index.push(a, a + 1, a + SIDES + 1, a + 1, a + SIDES + 2, a + SIDES + 1);
      }
    }
    g.setIndex(index);
    const m = new MeshStandardMaterial({ color: "#c9ad78", roughness: 0.92 });
    m.defines = { ...m.defines, USE_UV: "" };
    m.onBeforeCompile = (s) => {
      breathe(s);
      Object.assign(s.uniforms, this.uniforms);
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform float uStrain;")
        .replace(
          "#include <color_fragment>",
          /* glsl */ `
          // Three strands, twisted. As it wears they show dark gaps, then whiten where they part.
          float twist = fract(vUv.x * 3.0 + vUv.y * 9.0);
          float strand = smoothstep(0.0, 0.22, twist) * smoothstep(1.0, 0.78, twist);
          diffuseColor.rgb *= mix(0.42 - uStrain * 0.2, 1.05, strand);
          float hair = step(0.86 - uStrain * 0.3, fract(sin(dot(floor(vUv * vec2(24.0, 30.0)), vec2(12.99, 78.23))) * 43758.5));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.93, 0.78), hair * uStrain * 0.8);`,
        );
    };
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
  }

  /** From the hand to the hook. tight 0..1, strain 0..1. */
  draw(
    from: Vector3,
    to: Vector3,
    slack: number,
    tight: number,
    strain: number,
    dt: number,
    floor: (x: number, z: number) => number,
    eye: Vector3,
  ) {
    const g = this.mesh.geometry;
    const at = g.attributes.position.array as Float32Array;
    const no = g.attributes.normal.array as Float32Array;
    const uv = g.attributes.uv.array as Float32Array;
    const len = from.distanceTo(to);
    this.hum += dt * (60 + strain * 90);
    // Thick enough to see from far off, and thinner when it's stretched.
    const thick = (0.021 + Math.min(0.03, from.distanceTo(eye) * 0.0016)) * (1 - tight * 0.25);
    const sag = Math.min(len * 0.3, Math.sqrt(slack * len) * 0.35) * (1 - tight);
    const shake = strain > 0.02 || tight > 0.6 ? 0.018 + strain * 0.09 : 0;
    t.subVectors(to, from).normalize();
    n.crossVectors(t, p.set(0, 1, 0)).normalize();
    b.crossVectors(n, t);
    for (let i = 0; i <= SEGMENTS; i++) {
      const u = i / SEGMENTS;
      p.lerpVectors(from, to, u);
      p.y -= Math.sin(u * Math.PI) * sag;
      const w =
        Math.sin(u * Math.PI * 3) * Math.sin(this.hum) * shake +
        Math.sin(u * Math.PI * 5) * Math.sin(this.hum * 1.63) * shake * 0.5;
      p.addScaledVector(b, w);
      p.addScaledVector(n, w * 0.6);
      const f = floor(p.x, p.z) + 0.04;
      if (p.y < f && u > 0.05 && u < 0.95) p.y = f;
      for (let j = 0; j <= SIDES; j++) {
        const a = (j / SIDES) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const k = i * (SIDES + 1) + j;
        const nx = n.x * c + b.x * s;
        const ny = n.y * c + b.y * s;
        const nz = n.z * c + b.z * s;
        at[k * 3] = p.x + nx * thick;
        at[k * 3 + 1] = p.y + ny * thick;
        at[k * 3 + 2] = p.z + nz * thick;
        no[k * 3] = nx;
        no[k * 3 + 1] = ny;
        no[k * 3 + 2] = nz;
        uv[k * 2] = j / SIDES;
        uv[k * 2 + 1] = u * len * 0.45;
      }
    }
    this.uniforms.uStrain.value = strain;
    for (const k of ["position", "normal", "uv"]) g.attributes[k].needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

const KNOTS = 10;

/** Two strips of cloth that stream out behind. */
export class Scarf {
  readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  private at: Vector3[][] = [];
  private was: Vector3[][] = [];

  constructor() {
    const g = new BufferGeometry();
    const count = 2 * KNOTS * 2;
    g.setAttribute(
      "position",
      new BufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage),
    );
    g.setAttribute(
      "normal",
      new BufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage),
    );
    const uv = new Float32Array(count * 2);
    const index: number[] = [];
    for (let s = 0; s < 2; s++) {
      this.at.push(Array.from({ length: KNOTS }, () => new Vector3()));
      this.was.push(Array.from({ length: KNOTS }, () => new Vector3()));
      for (let i = 0; i < KNOTS; i++) {
        const k = (s * KNOTS + i) * 2;
        uv.set([0, i / (KNOTS - 1), 1, i / (KNOTS - 1)], k * 2);
        if (i < KNOTS - 1) index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    g.setAttribute("uv", new BufferAttribute(uv, 2));
    g.setIndex(index);
    const m = new MeshStandardMaterial({ color: "#d08a2a", roughness: 0.95, side: DoubleSide });
    m.defines = { ...m.defines, USE_UV: "" };
    m.onBeforeCompile = (s) => {
      breathe(s);
      s.fragmentShader = s.fragmentShader.replace(
        "#include <color_fragment>",
        /* glsl */ `
        float bar = step(0.5, fract(vUv.y * 13.0)) * step(0.62, vUv.y);
        float edge = smoothstep(0.0, 0.09, vUv.x) * smoothstep(1.0, 0.91, vUv.x);
        diffuseColor.rgb = mix(vec3(0.72, 0.62, 0.36), diffuseColor.rgb, edge * (1.0 - bar * 0.75));
        diffuseColor.rgb *= 0.86 + 0.14 * sin(vUv.y * 420.0) * sin(vUv.x * 160.0);
        if (vUv.y > 0.93 && fract(vUv.x * 9.0) > 0.62) discard;`,
      );
    };
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
  }

  /** Drop it where it's tied, so it doesn't stretch across the world after a jump. */
  reset(at: Vector3) {
    for (const s of [0, 1])
      for (let i = 0; i < KNOTS; i++) this.was[s][i].copy(this.at[s][i].copy(at)).y -= i * 0.02;
  }

  step(
    tie: Vector3,
    windX: number,
    windY: number,
    windZ: number,
    time: number,
    dt: number,
    floor: (x: number, z: number) => number,
  ) {
    const h = Math.min(dt, 1 / 30);
    if (this.at[0][0].distanceToSquared(tie) > 36) this.reset(tie);
    for (let s = 0; s < 2; s++) {
      const at = this.at[s];
      const was = this.was[s];
      const gapTo = 0.098 + s * 0.022;
      for (let i = 1; i < KNOTS; i++) {
        const a = at[i];
        const vx = (a.x - was[i].x) * 0.955;
        const vy = (a.y - was[i].y) * 0.955;
        const vz = (a.z - was[i].z) * 0.955;
        was[i].copy(a);
        const flutter =
          Math.sin(time * 17 + i * 1.3 + s * 2) * (1 + Math.hypot(windX, windZ) * 0.35);
        a.x += vx + (windX * 2.6 - windZ * flutter * 0.16) * h * h * 4;
        a.y += vy + (-7 + windY * 2 + flutter * 1.3) * h * h * 4;
        a.z += vz + (windZ * 2.6 + windX * flutter * 0.16) * h * h * 4;
      }
      at[0].copy(tie);
      for (let k = 0; k < 4; k++) {
        for (let i = 1; i < KNOTS; i++) {
          p.subVectors(at[i], at[i - 1]);
          const l = p.length() || 1e-4;
          const over = (l - gapTo) / l;
          if (i === 1) at[i].addScaledVector(p, -over);
          else {
            at[i].addScaledVector(p, -over * 0.5);
            at[i - 1].addScaledVector(p, over * 0.5);
          }
        }
        at[0].copy(tie);
      }
      // Whatever happened, cloth doesn't stretch.
      for (let i = 1; i < KNOTS; i++) {
        p.subVectors(at[i], at[i - 1]);
        const l = p.length();
        if (l > gapTo * 1.06) at[i].copy(at[i - 1]).addScaledVector(p, (gapTo * 1.06) / l);
      }
      for (let i = 1; i < KNOTS; i++) at[i].y = Math.max(at[i].y, floor(at[i].x, at[i].z) + 0.03);
    }
    const pos = this.mesh.geometry.attributes.position.array as Float32Array;
    const nor = this.mesh.geometry.attributes.normal.array as Float32Array;
    for (let s = 0; s < 2; s++) {
      for (let i = 0; i < KNOTS; i++) {
        const a = this.at[s][Math.max(0, i - 1)];
        const c = this.at[s][Math.min(KNOTS - 1, i + 1)];
        t.subVectors(c, a).normalize();
        n.crossVectors(t, p.set(0, 1, 0));
        if (n.lengthSq() < 1e-4) n.set(0, 0, 1);
        n.normalize();
        b.crossVectors(n, t);
        const half = 0.075 + i * 0.004;
        const roll = Math.sin(time * 9 + i * 0.8 + s) * 0.5;
        n.multiplyScalar(Math.cos(roll)).addScaledVector(b, Math.sin(roll));
        const k = (s * KNOTS + i) * 6;
        const o = this.at[s][i];
        pos.set(
          [
            o.x - n.x * half,
            o.y - n.y * half,
            o.z - n.z * half,
            o.x + n.x * half,
            o.y + n.y * half,
            o.z + n.z * half,
          ],
          k,
        );
        b.crossVectors(n, t);
        nor.set([b.x, b.y, b.z, b.x, b.y, b.z], k);
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.normal.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
