/** The little vector maths the simulation needs. Everything writes into its first argument. */
export interface Vec {
  x: number;
  y: number;
  z: number;
}

export const vec = (x = 0, y = 0, z = 0): Vec => ({ x, y, z });
export const copy = (o: Vec, a: Vec): Vec => {
  o.x = a.x;
  o.y = a.y;
  o.z = a.z;
  return o;
};
export const clone = (a: Vec): Vec => ({ x: a.x, y: a.y, z: a.z });
export const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y + a.z * b.z;
export const len = (a: Vec) => Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
export const dist = (a: Vec, b: Vec) => {
  const x = a.x - b.x;
  const y = a.y - b.y;
  const z = a.z - b.z;
  return Math.sqrt(x * x + y * y + z * z);
};
/** o += a * k */
export const addTo = (o: Vec, a: Vec, k = 1): Vec => {
  o.x += a.x * k;
  o.y += a.y * k;
  o.z += a.z * k;
  return o;
};
/** o = a - b */
export const sub = (o: Vec, a: Vec, b: Vec): Vec => {
  o.x = a.x - b.x;
  o.y = a.y - b.y;
  o.z = a.z - b.z;
  return o;
};
export const scale = (o: Vec, k: number): Vec => {
  o.x *= k;
  o.y *= k;
  o.z *= k;
  return o;
};
/** Make it one long. Returns how long it was. */
export const unit = (o: Vec): number => {
  const l = len(o);
  if (l > 1e-9) scale(o, 1 / l);
  return l;
};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** The point of a-b nearest p, written into o. Returns how far along it is, 0 to 1. */
export function nearestOn(o: Vec, a: Vec, b: Vec, p: Vec): number {
  const x = b.x - a.x;
  const y = b.y - a.y;
  const z = b.z - a.z;
  const l = x * x + y * y + z * z;
  const t = l > 1e-9 ? clamp(((p.x - a.x) * x + (p.y - a.y) * y + (p.z - a.z) * z) / l, 0, 1) : 0;
  o.x = a.x + x * t;
  o.y = a.y + y * t;
  o.z = a.z + z * t;
  return t;
}
