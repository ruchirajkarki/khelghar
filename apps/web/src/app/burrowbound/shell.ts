/** The whole planet as one light mesh, for seeing it from far off. */
import { MAT, noiseFrom, type Plan } from "@khelghar/burrowbound";

export interface Shell {
  position: Float32Array;
  normal: Int8Array;
  mix: Uint8Array;
  shade: Uint8Array;
  index: Uint32Array;
}

/** `n` squares along each face of a cube blown up into a ball. */
export function buildShell(plan: Plan, n: number): Shell {
  const noise = noiseFrom(plan.seed);
  const side = n + 1;
  const count = side * side * 6;
  const position = new Float32Array(count * 3);
  const normal = new Int8Array(count * 4);
  const mix = new Uint8Array(count * 4);
  const shade = new Uint8Array(count * 4);
  const index = new Uint32Array(n * n * 36);
  const high = (x: number, y: number, z: number) => {
    const l = Math.sqrt(x * x + y * y + z * z);
    const k = plan.radius / l;
    return plan.radius + plan.land(x * k, y * k, z * k, noise);
  };
  let v = 0;
  let q = 0;
  for (let f = 0; f < 6; f++) {
    const base = v;
    const a = f >> 1;
    const s = f & 1 ? -1 : 1;
    for (let j = 0; j <= n; j++)
      for (let i = 0; i <= n; i++, v++) {
        const p = [0, 0, 0];
        p[a] = s;
        // Even out the squares: corners of a cube would bunch up.
        p[(a + 1) % 3] = Math.tan((((i / n) * 2 - 1) * Math.PI) / 4) * s;
        p[(a + 2) % 3] = Math.tan((((j / n) * 2 - 1) * Math.PI) / 4);
        const l = Math.hypot(p[0], p[1], p[2]);
        const [x, y, z] = [p[0] / l, p[1] / l, p[2] / l];
        const r = high(x, y, z);
        position.set([x * r, y * r, z * r], v * 3);
        // Slope, from two steps to the side.
        const e = 0.012;
        const t = Math.abs(y) < 0.9 ? [z, 0, -x] : [0, -z, y];
        const tl = Math.hypot(t[0], t[1], t[2]);
        const u = [t[0] / tl, t[1] / tl, t[2] / tl];
        const w = [y * u[2] - z * u[1], z * u[0] - x * u[2], x * u[1] - y * u[0]];
        const du = (high(x + u[0] * e, y + u[1] * e, z + u[2] * e) - r) / (e * plan.radius);
        const dw = (high(x + w[0] * e, y + w[1] * e, z + w[2] * e) - r) / (e * plan.radius);
        const nn = [
          x - u[0] * du - w[0] * dw,
          y - u[1] * du - w[1] * dw,
          z - u[2] * du - w[2] * dw,
        ];
        const nl = Math.hypot(nn[0], nn[1], nn[2]) * (1 / 127);
        normal.set([nn[0] / nl, nn[1] / nl, nn[2] / nl], v * 4);
        const m = plan.layer(r - 0.5, x * r, y * r, z * r, noise, r);
        const steep = Math.min(1, Math.hypot(du, dw) * 1.1);
        const snow = m === MAT.snow ? 1 : 0;
        mix.set([255 * (1 - snow) * (1 - steep), 255 * snow * (1 - steep), 255 * steep, 0], v * 4);
        shade.set(
          [255 * (0.75 + 0.25 * Math.min(1, Math.max(0, (r - plan.radius) / 6 + 0.5))), 0, 0, 0],
          v * 4,
        );
      }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const o = base + j * side + i;
        index.set([o, o + 1, o + side + 1, o, o + side + 1, o + side], q);
        q += 6;
      }
  }
  return { position, normal, mix, shade, index };
}
