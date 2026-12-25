/** A smooth line through points, walked by distance. */
export interface Spot {
  x: number;
  y: number;
  z: number;
}
export type P3 = [number, number, number];

export class Path {
  private px: number[] = [];
  private py: number[] = [];
  private pz: number[] = [];
  private len: number[] = [0];
  readonly length: number;

  constructor(
    points: P3[],
    readonly closed = false,
    fine = 8,
  ) {
    const n = points.length;
    const at = (i: number) =>
      closed ? points[((i % n) + n) % n] : points[Math.min(n - 1, Math.max(0, i))];
    const spans = closed ? n : n - 1;
    for (let i = 0; i < spans; i++) {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      for (let k = 0; k < fine; k++) {
        const t = k / fine;
        const q = (j: number) =>
          0.5 *
          (2 * b[j] +
            (c[j] - a[j]) * t +
            (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t +
            (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
        this.px.push(q(0));
        this.py.push(q(1));
        this.pz.push(q(2));
      }
    }
    const e = at(spans);
    this.px.push(e[0]);
    this.py.push(e[1]);
    this.pz.push(e[2]);
    for (let i = 1; i < this.px.length; i++)
      this.len.push(
        this.len[i - 1] +
          Math.hypot(
            this.px[i] - this.px[i - 1],
            this.py[i] - this.py[i - 1],
            this.pz[i] - this.pz[i - 1],
          ),
      );
    this.length = this.len[this.len.length - 1];
  }

  /** The place at a distance along, and the way it heads (dx, dz are a unit length on the plan). */
  at(s: number, out = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0 }) {
    let u = s;
    if (this.closed) u = ((s % this.length) + this.length) % this.length;
    else u = Math.min(this.length, Math.max(0, s));
    let a = 0;
    let b = this.len.length - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (this.len[m] <= u) a = m;
      else b = m;
    }
    const k = (u - this.len[a]) / Math.max(1e-9, this.len[b] - this.len[a]);
    out.x = this.px[a] + (this.px[b] - this.px[a]) * k;
    out.y = this.py[a] + (this.py[b] - this.py[a]) * k;
    out.z = this.pz[a] + (this.pz[b] - this.pz[a]) * k;
    const dx = this.px[b] - this.px[a];
    const dz = this.pz[b] - this.pz[a];
    const d = Math.hypot(dx, dz) || 1;
    out.dx = dx / d;
    out.dz = dz / d;
    out.dy = (this.py[b] - this.py[a]) / d;
    return out;
  }

  /** Roughly the nearest distance along to a spot on the plan. */
  nearest(x: number, z: number): number {
    let best = 0;
    let d = 1e9;
    for (let i = 0; i < this.px.length; i++) {
      const q = Math.hypot(this.px[i] - x, this.pz[i] - z);
      if (q < d) {
        d = q;
        best = this.len[i];
      }
    }
    return best;
  }
}
