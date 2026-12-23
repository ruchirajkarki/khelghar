/**
 * How sound travels: outwards from where it was made, around corners, and
 * slowly through moss. The same map of distances decides what lights up and
 * who hears, so the light never lies: if it touched a hunter, the hunter heard.
 */
import { type Cave, clearLine, type Point, STEP, sample } from "./cave";

/** Units a second. Slow enough to watch. */
export const SOUND_SPEED = 13;
export const FAR = 1e3;
/** Moss makes each unit of travel cost this much more. */
const MOSS = 3.2;
/** How far echoes sink into rock, in nodes, so its edge can be drawn. */
const SOAK = 6;

export interface Spread {
  /** First node covered, and how many. */
  i0: number;
  j0: number;
  w: number;
  h: number;
  /** Distance travelled to each node, or FAR. */
  d: Float32Array;
  /** 0 in the open, rising to 1 where it has soaked as far into rock as it goes. */
  buried: Float32Array;
  reach: number;
}

class Heap {
  private at: number[] = [];
  private key: number[] = [];
  get size() {
    return this.at.length;
  }
  push(node: number, k: number) {
    const { at, key } = this;
    let i = at.length;
    at.push(node);
    key.push(k);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (key[p] <= k) break;
      at[i] = at[p];
      key[i] = key[p];
      i = p;
    }
    at[i] = node;
    key[i] = k;
  }
  pop(): [number, number] {
    const { at, key } = this;
    const top: [number, number] = [at[0], key[0]];
    const node = at.pop() as number;
    const k = key.pop() as number;
    const n = at.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && key[c + 1] < key[c]) c++;
        if (key[c] >= k) break;
        at[i] = at[c];
        key[i] = key[c];
        i = c;
      }
      at[i] = node;
      key[i] = k;
    }
    return top;
  }
}

/** Fast marching outwards from a point, up to `reach`. */
export function spread(cave: Cave, from: Point, reach: number): Spread {
  const pad = SOAK + 1;
  const i0 = Math.max(0, Math.floor((from.x - reach) / STEP) - pad);
  const j0 = Math.max(0, Math.floor((from.y - reach) / STEP) - pad);
  const i1 = Math.min(cave.nx - 1, Math.ceil((from.x + reach) / STEP) + pad);
  const j1 = Math.min(cave.ny - 1, Math.ceil((from.y + reach) / STEP) + pad);
  const w = i1 - i0 + 1;
  const h = j1 - j0 + 1;
  const d = new Float32Array(w * h).fill(FAR);
  const done = new Uint8Array(w * h);
  const heap = new Heap();
  const open = (i: number, j: number) => cave.sdf[(j + j0) * cave.nx + i + i0] > 0;

  // Exact distances close to the source keep the ring round.
  const near = 5;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const x = (i + i0) * STEP;
      const y = (j + j0) * STEP;
      const r = Math.hypot(x - from.x, y - from.y);
      if (r > near || !open(i, j) || (r > 0.75 && !clearLine(cave, from, { x, y }, 0))) continue;
      let m = 0;
      for (const t of [0.15, 0.4, 0.65, 0.9]) {
        m += sample(cave, cave.moss, from.x + (x - from.x) * t, from.y + (y - from.y) * t) / 4;
      }
      d[j * w + i] = r * (1 + MOSS * m);
      heap.push(j * w + i, d[j * w + i]);
    }
  }
  while (heap.size) {
    const [n, k] = heap.pop();
    if (done[n]) continue;
    if (k > reach) break;
    done[n] = 1;
    const i = n % w;
    const j = (n - i) / w;
    for (let s = 0; s < 4; s++) {
      const a = i + (s === 0 ? 1 : s === 1 ? -1 : 0);
      const b = j + (s === 2 ? 1 : s === 3 ? -1 : 0);
      if (a < 0 || b < 0 || a >= w || b >= h) continue;
      const m = b * w + a;
      if (done[m] || !open(a, b)) continue;
      const cost = STEP * (1 + MOSS * cave.moss[(b + j0) * cave.nx + a + i0]);
      const dx = Math.min(a > 0 ? d[m - 1] : FAR, a < w - 1 ? d[m + 1] : FAR);
      const dy = Math.min(b > 0 ? d[m - w] : FAR, b < h - 1 ? d[m + w] : FAR);
      const gap = Math.abs(dx - dy);
      const t =
        gap >= cost
          ? Math.min(dx, dy) + cost
          : (dx + dy + Math.sqrt(2 * cost * cost - gap * gap)) / 2;
      if (t < d[m]) {
        d[m] = t;
        heap.push(m, t);
      }
    }
  }
  for (let n = 0; n < d.length; n++) if (!done[n]) d[n] = FAR;

  // Let it soak a little way into the rock.
  const buried = Float32Array.from(done, (v) => 1 - v);
  let rim: number[] = [];
  for (let n = 0; n < d.length; n++) if (done[n]) rim.push(n);
  for (let s = 0; s < SOAK && rim.length; s++) {
    const next: number[] = [];
    const before = d.slice();
    for (const n of rim) {
      const i = n % w;
      const j = (n - i) / w;
      for (let b = Math.max(0, j - 1); b <= Math.min(h - 1, j + 1); b++) {
        for (let a = Math.max(0, i - 1); a <= Math.min(w - 1, i + 1); a++) {
          const m = b * w + a;
          if (done[m] || open(a, b)) continue;
          const t = before[n] + STEP * (a === i || b === j ? 1 : Math.SQRT2);
          if (t < d[m]) {
            if (d[m] === FAR) {
              next.push(m);
              buried[m] = s / SOAK;
            }
            d[m] = t;
          }
        }
      }
    }
    for (const n of next) done[n] = 1;
    rim = next;
  }
  return { i0, j0, w, h, d, buried, reach };
}

/** How far the sound went to get here, or FAR if it never did. */
export function travelled(s: Spread, x: number, y: number): number {
  const i = Math.floor(x / STEP) - s.i0;
  const j = Math.floor(y / STEP) - s.j0;
  let best = FAR;
  for (let b = j; b <= j + 1; b++) {
    for (let a = i; a <= i + 1; a++) {
      if (a < 0 || b < 0 || a >= s.w || b >= s.h) continue;
      const v = s.d[b * s.w + a];
      if (v >= FAR) continue;
      best = Math.min(best, v + Math.hypot((a + s.i0) * STEP - x, (b + s.j0) * STEP - y));
    }
  }
  return best <= s.reach ? best : FAR;
}
