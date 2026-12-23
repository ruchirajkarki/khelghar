/**
 * Draws one wobblekin. The physics gives a few points; this wraps one smooth
 * skin round them every frame: jelly body, tapering legs, feet, tail, ears and
 * eyes, all in a single mesh so each creature is one draw call.
 */
import { type Body, bottom, COLS, girth, top } from "@khelghar/wobblekin";
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Mesh,
  MeshStandardMaterial,
  Sphere,
  Vector3,
} from "three";
import { coatOf } from "./palette";

const TAU = Math.PI * 2;
const RINGS = 13;
const CAP = 5;
const AROUND = 18;

export interface Face {
  /** Where it looks, relative to straight ahead: x forward, y up, z to the side. */
  look: { x: number; y: number; z: number };
  /** 0 open, 1 shut. */
  blink: number;
  /** 0 shut, 1 wide open. */
  mouth: number;
  /** -1 worried .. 1 delighted. */
  smile: number;
}

export const restingFace = (): Face => ({
  look: { x: 1, y: 0, z: 0.25 },
  blink: 0,
  mouth: 0,
  smile: 0.4,
});

/** Skin kinds, for the pattern shader. */
const PLAIN = 0;
const TORSO = 1;
const LIMB = 2;

const c1 = new Color();
const c2 = new Color();

const PATTERN_GLSL = /* glsl */ `
varying vec3 vSkin;
uniform vec3 uMark;
uniform vec3 uPattern;
float wkHash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1)) + uPattern.z) * 4375.5); }
float wkEdge(float d){ float w = fwidth(d) + 0.015; return 1.0 - smoothstep(-w, w, d); }
float wkCells(vec2 p, float size){
  vec2 c = floor(p); float best = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = c + vec2(float(x), float(y));
    vec2 o = vec2(wkHash(g), wkHash(g + 7.7));
    float r = size * (0.55 + 0.7 * wkHash(g + 3.1));
    best = min(best, length(p - g - 0.2 - 0.6 * o) - r);
  }
  return best;
}
float wkMark(){
  if (vSkin.z < 0.5) return 0.0;
  vec2 p = vSkin.xy;
  float k = uPattern.x;
  if (vSkin.z > 1.5) {
    // Legs: socks on some, rings on others.
    if (k < 1.0 || k >= 5.0) return wkEdge(0.62 - p.x);
    if (k >= 1.0 && k < 2.0) return wkEdge(0.35 - abs(fract(p.x * 3.0) - 0.5) - 0.12);
    return 0.0;
  }
  float back = 1.0 - smoothstep(0.55, 0.8, abs(p.y));
  if (k < 1.0) return wkEdge(wkCells(vec2(p.x * uPattern.y, p.y * 4.2), 0.34)) * back;
  if (k < 2.0) return wkEdge(sin(p.x * uPattern.y * 3.4 + sin(p.y * 5.0) * 0.8) * 0.5 + 0.18) * back;
  if (k < 3.0) return wkEdge(abs(p.y) - 0.34 - 0.07 * sin(p.x * uPattern.y * 5.0));
  if (k < 4.0) return wkEdge(abs(p.x - 0.42) - 0.2 - 0.04 * sin(p.y * 14.0));
  if (k < 5.0) return wkEdge(wkCells(vec2(p.x * uPattern.y * 2.6, p.y * 9.0), 0.3)) * back;
  return wkEdge(abs(abs(p.y) - 0.42) - 0.07);
}
`;

export class Creature {
  readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  private pos: Float32Array;
  private nor: Float32Array;
  private at = 0;
  private making: { index: number[]; colour: number[]; skin: number[] } | null = {
    index: [],
    colour: [],
    skin: [],
  };
  /** Ears trail behind the head's movement. */
  private flop = { x: 0, y: 0, vx: 0, vy: 0 };
  private lastHead = { x: 0, y: 0, vx: 0, vy: 0, set: false };
  /** Where the top of the head was drawn, for name tags. */
  readonly crown = new Vector3();
  private coat;

  constructor(body: Body) {
    this.pos = new Float32Array(3 * 3200);
    this.nor = new Float32Array(3 * 3200);
    const t = body.traits;
    this.coat = coatOf(t);
    const geometry = new BufferGeometry();
    const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.52 });
    const kind = Math.min(5.99, t.pattern * 6);
    const uniforms = {
      uMark: { value: new Color(this.coat.mark) },
      uPattern: { value: new Vector3(kind, 2.4 + t.length * 2.6 + (kind % 1) * 3, t.hue2 * 40) },
    };
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader =
        `attribute vec3 skin;\nvarying vec3 vSkin;\n${shader.vertexShader}`.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvSkin = skin;",
        );
      shader.fragmentShader = `${PATTERN_GLSL}${shader.fragmentShader}`
        .replace(
          "#include <color_fragment>",
          "#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uMark, wkMark() * 0.88);",
        )
        .replace(
          "#include <emissivemap_fragment>",
          // Light soaking through the jelly at its edges.
          `#include <emissivemap_fragment>
          float wkRim = 1.0 - abs(dot(normal, normalize(vViewPosition)));
          totalEmissiveRadiance += diffuseColor.rgb * (0.05 + 0.34 * wkRim * wkRim);`,
        );
    };
    material.customProgramCacheKey = () => "wobblekin";
    this.mesh = new Mesh(geometry, material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = true;

    this.draw(body, restingFace(), 0);
    const made = this.making as NonNullable<typeof this.making>;
    this.making = null;
    this.pos = this.pos.slice(0, this.at * 3);
    this.nor = this.nor.slice(0, this.at * 3);
    const p = new BufferAttribute(this.pos, 3);
    const n = new BufferAttribute(this.nor, 3);
    p.setUsage(DynamicDrawUsage);
    n.setUsage(DynamicDrawUsage);
    geometry.setAttribute("position", p);
    geometry.setAttribute("normal", n);
    geometry.setAttribute("color", new BufferAttribute(new Float32Array(made.colour), 3));
    geometry.setAttribute("skin", new BufferAttribute(new Float32Array(made.skin), 3));
    geometry.setIndex(made.index);
    geometry.boundingSphere = new Sphere(new Vector3(), 4);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }

  private put(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    colour: Color,
    u: number,
    v: number,
    kind: number,
  ) {
    const i = this.at * 3;
    this.pos[i] = x;
    this.pos[i + 1] = y;
    this.pos[i + 2] = z;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    this.nor[i] = nx / l;
    this.nor[i + 1] = ny / l;
    this.nor[i + 2] = nz / l;
    if (this.making) {
      this.making.colour.push(colour.r, colour.g, colour.b);
      this.making.skin.push(u, v, kind);
    }
    this.at++;
  }

  /** Joins rings of `around` points written one after another from `from`. */
  private weave(from: number, rings: number, around: number) {
    if (!this.making) return;
    const { index } = this.making;
    for (let r = 0; r < rings - 1; r++)
      for (let k = 0; k < around; k++) {
        const j = (k + 1) % around;
        const a = from + r * around + k;
        const b = from + r * around + j;
        const c = b + around;
        const d = a + around;
        index.push(a, b, c, a, c, d);
      }
  }

  /** A tube along points, with its own radius at each. */
  private tube(
    pts: readonly number[],
    radii: readonly number[],
    colour: Color,
    tip: Color,
    kind: number,
    around = 8,
  ) {
    const from = this.at;
    const n = radii.length;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1) * 3;
      const b = Math.min(n - 1, i + 1) * 3;
      let dx = pts[b] - pts[a];
      let dy = pts[b + 1] - pts[a + 1];
      let dz = pts[b + 2] - pts[a + 2];
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      dx /= l;
      dy /= l;
      dz /= l;
      // Sideways is nearly always z, so frames never twist.
      let sx = -dz * dx;
      let sy = -dz * dy;
      let sz = 1 - dz * dz;
      const sl = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
      sx /= sl;
      sy /= sl;
      sz /= sl;
      const ux = dy * sz - dz * sy;
      const uy = dz * sx - dx * sz;
      const uz = dx * sy - dy * sx;
      const end = i === 0 ? -0.8 : i === n - 1 ? 0.8 : 0;
      c1.copy(colour).lerp(tip, i / (n - 1));
      for (let k = 0; k < around; k++) {
        const t = (k / around) * TAU;
        const c = Math.cos(t);
        const s = Math.sin(t);
        const nx = sx * c + ux * s;
        const ny = sy * c + uy * s;
        const nz = sz * c + uz * s;
        const r = radii[i];
        this.put(
          pts[i * 3] + nx * r,
          pts[i * 3 + 1] + ny * r,
          pts[i * 3 + 2] + nz * r,
          nx + dx * end,
          ny + dy * end,
          nz + dz * end,
          c1,
          i / (n - 1),
          k / around,
          kind,
        );
      }
    }
    this.weave(from, n, around);
  }

  /** A ball squashed along its own axes: f forward, up, and z. */
  private blob(
    x: number,
    y: number,
    z: number,
    fx: number,
    fy: number,
    rf: number,
    ru: number,
    rz: number,
    colour: Color,
    kind = PLAIN,
    rings = 7,
    around = 10,
  ) {
    const from = this.at;
    for (let i = 0; i < rings; i++) {
      const a = (i / (rings - 1)) * Math.PI;
      const h = -Math.cos(a);
      const w = Math.sin(a);
      for (let k = 0; k < around; k++) {
        const t = (k / around) * TAU;
        const p = Math.cos(t) * w;
        const q = Math.sin(t) * w;
        // Local: p forward, h up, q sideways.
        this.put(
          x + fx * p * rf - fy * h * ru,
          y + fy * p * rf + fx * h * ru,
          z + q * rz,
          (fx * p) / rf - (fy * h) / ru,
          (fy * p) / rf + (fx * h) / ru,
          q / rz,
          colour,
          1,
          0,
          kind,
        );
      }
    }
    this.weaveBack(from, rings, around);
  }

  private weaveBack(from: number, rings: number, around: number) {
    if (!this.making) return;
    const { index } = this.making;
    for (let r = 0; r < rings - 1; r++)
      for (let k = 0; k < around; k++) {
        const j = (k + 1) % around;
        const a = from + r * around + k;
        const b = from + r * around + j;
        index.push(a, b + around, b, a, a + around, b + around);
      }
  }

  /** Redraw from the physics. `dt` is only used for the floppy ears. */
  draw(b: Body, face: Face, dt: number) {
    this.at = 0;
    const { x, y, traits: t } = b;
    const back = new Color(this.coat.back);
    const belly = new Color(this.coat.belly);
    const dark = new Color(this.coat.dark);

    // Middle line, up direction and half height at any place along the body.
    const curve = (u: number) => {
      const f = Math.max(0, Math.min(0.9999, u)) * (COLS - 1);
      const i = Math.floor(f);
      const s = f - i;
      const pick = (a: Float64Array, row: (c: number) => number) => {
        const p1 = a[row(i)];
        const p2 = a[row(i + 1)];
        const p0 = i > 0 ? a[row(i - 1)] : 2 * p1 - p2;
        const p3 = i < COLS - 2 ? a[row(i + 2)] : 2 * p2 - p1;
        return (
          0.5 *
          (2 * p1 +
            (p2 - p0) * s +
            (2 * p0 - 5 * p1 + 4 * p2 - p3) * s * s +
            (3 * p1 - p0 - 3 * p2 + p3) * s * s * s)
        );
      };
      const tx = pick(x, top);
      const ty = pick(y, top);
      const bx = pick(x, bottom);
      const by = pick(y, bottom);
      const dx = tx - bx;
      const dy = ty - by;
      const d = Math.sqrt(dx * dx + dy * dy) || 0.01;
      const half = d / 2 + 0.06;
      const rest = girth(t, u) / 2 + 0.06;
      return {
        x: (tx + bx) / 2,
        y: (ty + by) / 2,
        ux: dx / d,
        uy: dy / d,
        half,
        // Squash it and it bulges out sideways.
        wide: Math.min(rest * 1.5, Math.max(rest * 0.6, ((rest * rest) / half) * 0.9)),
      };
    };

    // The body, with a rounded end at each side.
    const from = this.at;
    const rows = RINGS + CAP * 2;
    const cheek = new Color(0xff8f78);
    for (let r = 0; r < rows; r++) {
      const inFront = r >= CAP + RINGS;
      const behind = r < CAP;
      const u = behind ? 0 : inFront ? 1 : (r - CAP) / (RINGS - 1);
      const c = curve(u);
      const a = behind
        ? ((CAP - r) / CAP) * (Math.PI / 2)
        : inFront
          ? ((r - CAP - RINGS + 1) / CAP) * (Math.PI / 2)
          : 0;
      const sign = behind ? -1 : 1;
      const bulge = c.half * (inFront ? 0.62 : 0.5);
      const shrink = Math.max(0.001, Math.cos(a));
      const out = Math.sin(a) * bulge * sign;
      // Forward is "up" turned a quarter.
      const cx = c.x + c.uy * out;
      const cy = c.y - c.ux * out;
      for (let k = 0; k < AROUND; k++) {
        const th = (k / AROUND) * TAU;
        const h = Math.cos(th);
        const w = Math.sin(th);
        const up = h * c.half * shrink;
        const side = w * c.wide * shrink;
        const under = Math.max(0, Math.min(1, (-h - 0.05) * 1.7));
        c2.copy(back).lerp(belly, under);
        if (inFront && r < rows - 2 && Math.abs(w) > 0.75 && h < 0.35 && h > -0.5) {
          c2.lerp(cheek, 0.32);
        }
        const along = Math.sin(a) * sign * 1.1;
        this.put(
          cx + c.ux * up,
          cy + c.uy * up,
          side,
          (c.ux * h) / c.half + (c.uy * along) / bulge,
          (c.uy * h) / c.half - (c.ux * along) / bulge,
          w / c.wide,
          c2,
          behind ? -0.12 * (1 - r / CAP) : inFront ? 1 + 0.12 * ((r - CAP - RINGS + 1) / CAP) : u,
          th > Math.PI ? th / Math.PI - 2 : th / Math.PI,
          TORSO,
        );
      }
    }
    this.weave(from, rows, AROUND);

    // Legs.
    for (const leg of b.legs) {
      const u = (leg.col + leg.mix) / (COLS - 1);
      const c = curve(u);
      const sign = leg.side ? 1 : -1;
      const zHip = sign * c.wide * 0.6;
      const spread = sign * (c.wide * 0.66 + 0.05 + leg.set * 0.012);
      const hx = c.x - c.ux * c.half * 0.35;
      const hy = c.y - c.uy * c.half * 0.35;
      const kx = x[leg.knee];
      const ky = y[leg.knee];
      const ax = x[leg.foot];
      const ay = y[leg.foot];
      const pts: number[] = [];
      const radii: number[] = [];
      const long = leg.thigh + leg.shin;
      const thick = Math.min(c.half * 0.52, 0.07 + long * 0.17);
      const foot = t.foot;
      for (let i = 0; i <= 8; i++) {
        const s = i / 8;
        // A curve from hip to foot that leans on the knee.
        const p = 1 - s;
        const wx = kx * 1.7 - (hx + ax) * 0.35;
        const wy = ky * 1.7 - (hy + ay) * 0.35;
        pts.push(
          p * p * hx + 2 * p * s * wx + s * s * ax,
          p * p * hy + 2 * p * s * wy + s * s * (ay + foot * 0.15),
          zHip + (spread - zHip) * s,
        );
        radii.push(thick * p * p + 2 * p * s * thick * 0.62 + s * s * (0.035 + foot * 0.34));
      }
      this.tube(pts, radii, back, back, LIMB);
      // Foot: flat on the ground when standing, trailing when lifted.
      let fx = -(ay - ky);
      let fy = ax - kx;
      const fl = Math.sqrt(fx * fx + fy * fy) || 1;
      fx = fx / fl + 0.9;
      fy = (fy / fl) * 0.7;
      const f2 = Math.sqrt(fx * fx + fy * fy) || 1;
      fx /= f2;
      fy /= f2;
      c2.copy(back).lerp(dark, 0.32);
      this.blob(
        ax + fx * foot * 0.32,
        ay - foot * 0.3,
        spread,
        fx,
        fy,
        foot * 1.36,
        foot * 0.68,
        foot * 1.02,
        c2,
      );
    }

    // Tail.
    if (b.tail >= 0) {
      const c = curve(0);
      const n1 = b.tail;
      const pts: number[] = [];
      const radii: number[] = [];
      const sx = c.x - c.uy * c.half * 0.2 + c.ux * c.half * 0.25;
      const sy = c.y + c.ux * c.half * 0.2 + c.uy * c.half * 0.25;
      for (let i = 0; i <= 8; i++) {
        const s = i / 8;
        const p = 1 - s;
        const mx = x[n1] * 2 - (sx + x[n1 + 1]) / 2;
        const my = y[n1] * 2 - (sy + y[n1 + 1]) / 2;
        pts.push(
          p * p * sx + 2 * p * s * mx + s * s * x[n1 + 1],
          p * p * sy + 2 * p * s * my + s * s * y[n1 + 1],
          0,
        );
        radii.push(c.half * 0.46 * p * p + 0.055 + (i === 8 ? -0.03 : 0) + (i === 7 ? 0.015 : 0));
      }
      this.tube(pts, radii, back, new Color(this.coat.mark), PLAIN);
    }

    this.drawHead(b, curve(1), face, dt, back);
  }

  private drawHead(
    _b: Body,
    head: { x: number; y: number; ux: number; uy: number; half: number; wide: number },
    face: Face,
    dt: number,
    back: Color,
  ) {
    const t = _b.traits;
    // Forward and up at the head.
    const fx = head.uy;
    const fy = -head.ux;
    const { ux, uy, half, wide } = head;
    const place = (f: number, u: number) => ({
      x: head.x + fx * f + ux * u,
      y: head.y + fy * f + uy * u,
    });

    // Ears lag behind.
    const last = this.lastHead;
    if (dt > 0) {
      const vx = last.set ? (head.x - last.x) / dt : 0;
      const vy = last.set ? (head.y - last.y) / dt : 0;
      const ax = Math.max(-60, Math.min(60, (vx - last.vx) / dt));
      const ay = Math.max(-60, Math.min(60, (vy - last.vy) / dt));
      const step = Math.min(dt, 0.033);
      const f = this.flop;
      f.vx += (-ax * 0.5 - f.x * 160 - f.vx * 9) * step;
      f.vy += (-ay * 0.5 - f.y * 160 - f.vy * 9) * step;
      f.x = Math.max(-0.3, Math.min(0.3, f.x + f.vx * step));
      f.y = Math.max(-0.3, Math.min(0.3, f.y + f.vy * step));
      Object.assign(last, { x: head.x, y: head.y, vx, vy, set: true });
    }

    // Eyes.
    const count = t.eyes < 0.22 ? 1 : t.eyes < 0.84 ? 2 : 3;
    const size =
      (0.085 + half * 0.2) * (count === 1 ? 1.45 : count === 3 ? 0.82 : 0.9 + t.eyes * 0.3);
    const white = new Color(0xfffaf0);
    const ink = new Color(0x231a22);
    const open = Math.max(0.12, 1 - face.blink);
    const spots =
      count === 1
        ? [[0.3, 0.66, 0]]
        : count === 2
          ? [
              [0.26, 0.62, 0.56],
              [0.26, 0.62, -0.56],
            ]
          : [
              [0.3, 0.46, 0.66],
              [0.3, 0.46, -0.66],
              [0.14, 0.92, 0],
            ];
    const l = face.look;
    const ll = Math.sqrt(l.x * l.x + l.y * l.y + l.z * l.z) || 1;
    for (const [f, u, w] of spots) {
      const p = place(f * half, u * half);
      const z = w * wide;
      this.blob(p.x, p.y, z, fx, fy, size, size * open, size, white, PLAIN, 9, 12);
      // Pupils slide over the eye towards what it is looking at.
      const lx = (l.x / ll) * 0.8 + 0.25;
      const ly = l.y / ll;
      const lz = l.z / ll + (w === 0 ? 0 : Math.sign(w) * 0.42);
      const m = Math.sqrt(lx * lx + ly * ly + lz * lz) || 1;
      const reach = size * 0.56;
      const px = (lx / m) * reach;
      const py = (ly / m) * reach * open;
      const pz = (lz / m) * reach;
      const big = size * 0.6;
      this.blob(
        p.x + fx * px - fy * py,
        p.y + fy * px + fx * py,
        z + pz,
        fx,
        fy,
        big,
        big * open,
        big,
        ink,
        PLAIN,
        7,
        10,
      );
      const s = size * 0.17 * open;
      this.blob(
        p.x + fx * px * 1.55 - fy * (py * 1.5 + size * 0.34 * open),
        p.y + fy * px * 1.55 + fx * (py * 1.5 + size * 0.34 * open),
        z + pz * 1.6 + size * 0.2,
        fx,
        fy,
        s,
        s,
        s,
        white,
        PLAIN,
        5,
        6,
      );
    }

    // Mouth: a line that curls with its mood, and opens to squeak.
    const pts: number[] = [];
    const radii: number[] = [];
    const mw = wide * (0.3 - face.mouth * 0.08);
    for (let i = 0; i <= 8; i++) {
      const s = (i / 8) * 2 - 1;
      const lift = -0.3 + face.smile * 0.16 * s * s;
      // Follow the curve of the snout.
      const f = 0.635 * Math.sqrt(Math.max(0, 1 - (lift * lift) / 1.02 - ((s * mw) / wide) ** 2));
      const p = place((f - face.mouth * 0.05) * half, lift * half);
      pts.push(p.x, p.y, s * mw);
      radii.push((0.016 + face.mouth * half * 0.2 * (1 - s * s)) * (Math.abs(s) === 1 ? 0.6 : 1));
    }
    this.tube(pts, radii, ink, ink, PLAIN, 7);

    this.drawEars(t.ears, place, half, wide, back);
    const crown = place(0, half);
    this.crown.set(crown.x, crown.y, 0);
  }

  private drawEars(
    gene: number,
    place: (f: number, u: number) => { x: number; y: number },
    half: number,
    wide: number,
    back: Color,
  ) {
    const kind = Math.min(4, Math.floor(gene * 5));
    const long = 0.16 + ((gene * 5) % 1) * 0.22;
    const mark = new Color(this.coat.mark);
    const f = this.flop;
    const stalk = (
      a: { x: number; y: number },
      z: number,
      dx: number,
      dy: number,
      dz: number,
      radii: number[],
      tip: Color,
      give: number,
    ) => {
      const pts: number[] = [];
      const n = radii.length - 1;
      for (let i = 0; i <= n; i++) {
        const s = i / n;
        const g = s * s * give;
        pts.push(
          a.x + dx * s + f.x * g,
          a.y + dy * s + f.y * g - s * s * Math.abs(dz) * 0.2,
          z + dz * s,
        );
      }
      this.tube(pts, radii, back, tip, PLAIN, 7);
    };
    if (kind === 4) {
      // A soft crest down the back.
      for (let i = 0; i < 4; i++) {
        const a = place((-0.25 - i * 0.42) * half, half * 0.86);
        const h = long * (0.75 - Math.abs(i - 1) * 0.12) + 0.06;
        stalk(a, 0, -h * 0.45, h, 0, [0.07, 0.06, 0.045, 0.02], mark, 0.6);
      }
      return;
    }
    for (const side of [-1, 1]) {
      const a = place(-0.12 * half, half * 0.86);
      const z = side * wide * 0.42;
      if (kind === 0)
        // Feelers with a bobble on the end.
        stalk(
          a,
          z,
          -0.05,
          long + 0.12,
          side * 0.1,
          [0.026, 0.02, 0.018, 0.018, 0.05, 0.052, 0.02],
          mark,
          1.5,
        );
      else if (kind === 1)
        // Droopy ears.
        stalk(
          a,
          z,
          -0.1,
          long * 0.5,
          side * (long + 0.12),
          [0.05, 0.075, 0.085, 0.07, 0.03],
          mark,
          1.2,
        );
      else if (kind === 2)
        // Round ears.
        stalk(a, z, 0, long * 0.6 + 0.06, side * 0.05, [0.05, 0.09, 0.105, 0.09, 0.03], mark, 0.35);
      // Nubby horns.
      else
        stalk(
          a,
          z,
          0.08,
          long + 0.03,
          side * 0.03,
          [0.06, 0.05, 0.036, 0.012],
          new Color(0xfff0d6),
          0.1,
        );
    }
  }
}
