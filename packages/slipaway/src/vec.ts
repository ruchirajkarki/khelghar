/** Small vector helpers. Points are plain mutable objects so nothing is thrown away each step. */
export interface V3 {
  x: number;
  y: number;
  z: number;
}

export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
export const set = (o: V3, x: number, y: number, z: number): V3 => {
  o.x = x;
  o.y = y;
  o.z = z;
  return o;
};
export const copy = (o: V3, a: V3): V3 => set(o, a.x, a.y, a.z);
export const clone = (a: V3): V3 => ({ x: a.x, y: a.y, z: a.z });
export const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
export const len = (a: V3) => Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
export const dist = (a: V3, b: V3) =>
  Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2);
export const flat = (a: V3, b: V3) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);
/** o += a * k */
export const add = (o: V3, a: V3, k = 1): V3 => set(o, o.x + a.x * k, o.y + a.y * k, o.z + a.z * k);
export const scale = (o: V3, k: number): V3 => set(o, o.x * k, o.y * k, o.z * k);
export const norm = (o: V3): V3 => {
  const l = len(o);
  return l > 1e-9 ? scale(o, 1 / l) : o;
};
export const cross = (o: V3, a: V3, b: V3): V3 =>
  set(o, a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
/** o moves toward a by the fraction k. */
export const ease = (o: V3, a: V3, k: number): V3 =>
  set(o, o.x + (a.x - o.x) * k, o.y + (a.y - o.y) * k, o.z + (a.z - o.z) * k);
/** Take out of o whatever points along the unit vector n. */
export const flatten = (o: V3, n: V3): V3 => add(o, n, -dot(o, n));
export const clamp = (x: number, a: number, b: number) => (x < a ? a : Math.min(x, b));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** The short way round from angle a to angle b. */
export const turn = (a: number, b: number) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

const T = v3();
const S = v3();
/** Turn o the way that takes unit vector a onto unit vector b. */
export const carry = (o: V3, a: V3, b: V3): V3 => {
  const c = dot(a, b);
  if (c > 0.999999) return o;
  if (c < -0.9999) return o;
  cross(T, a, b);
  const k = dot(T, o) / (1 + c);
  cross(S, T, o);
  return set(o, o.x * c + S.x + T.x * k, o.y * c + S.y + T.y * k, o.z * c + S.z + T.z * k);
};
