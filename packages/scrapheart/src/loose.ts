/** Junk that isn't on anybody: it falls, tumbles, settles, and rides the belts. */

import { basis, clamp, normQ, type Quat, type Rng, rotate, type V3, v3 } from "./math";
import { PIECES, type PieceId } from "./pieces";
import type { Place } from "./places";

export interface Loose {
  uid: number;
  id: PieceId;
  hp: number;
  wear: number;
  heat: number;
  p: V3;
  q: Quat;
  v: V3;
  w: V3;
  still: number;
  /** The fighter drawing it in, or -1. */
  pulled: number;
  /** Thrown: who by, how hard, and who it has already hit. */
  thrown: { by: number; dmg: number; aim: number; t: number; hit: number[] } | null;
  /** Seconds before it can be pulled again (just torn off). */
  shy: number;
  age: number;
}

const R = v3();
const G = 24;

export interface Landing {
  p: V3;
  id: PieceId;
  speed: number;
}

export function stepLoose(l: Loose, place: Place, dt: number, landings: Landing[]) {
  l.age += dt;
  if (l.shy > 0) l.shy -= dt;
  if (l.heat > 0) l.heat -= dt;
  let bx = 0;
  let bz = 0;
  if (place.belts && l.p.y < 1.2) {
    for (const b of place.belts) {
      if (Math.abs(l.p.x - b.x) < b.hx && Math.abs(l.p.z - b.z) < b.hz) {
        bx = b.vx;
        bz = b.vz;
      }
    }
  }
  const riding = bx !== 0 || bz !== 0;
  if (l.still > 0.35 && l.pulled < 0) {
    if (riding) {
      l.p.x += bx * dt;
      l.p.z += bz * dt;
      edges(l, place);
    }
    return;
  }
  const size = PIECES[l.id].size;
  if (l.pulled < 0) l.v.y -= G * dt;
  l.p.x += l.v.x * dt;
  l.p.y += l.v.y * dt;
  l.p.z += l.v.z * dt;
  spin(l.q, l.w, dt);
  edges(l, place);
  if (l.pulled >= 0) {
    const low = Math.min(size[0], size[1], size[2]) / 2;
    if (l.p.y < low) l.p.y = low;
    return;
  }
  // Corners against the ground.
  const I = (size[0] ** 2 + size[1] ** 2 + size[2] ** 2) / 14;
  let deep = 0;
  let touch = 0;
  for (let c = 0; c < 8; c++) {
    rotate(
      R,
      l.q,
      (c & 1 ? 0.5 : -0.5) * size[0],
      (c & 2 ? 0.5 : -0.5) * size[1],
      (c & 4 ? 0.5 : -0.5) * size[2],
    );
    const y = l.p.y + R.y;
    if (y < 0) {
      touch++;
      deep = Math.max(deep, -y);
      const vx = l.v.x + l.w.y * R.z - l.w.z * R.y - bx;
      const vy = l.v.y + l.w.z * R.x - l.w.x * R.z;
      const vz = l.v.z + l.w.x * R.y - l.w.y * R.x - bz;
      if (vy < 0) {
        if (vy < -3 && l.age > 0.1) landings.push({ p: { ...l.p }, id: l.id, speed: -vy });
        const bounce = vy < -2 ? 0.28 : 0;
        const j = (-(1 + bounce) * vy) / (1 + (R.x * R.x + R.z * R.z) / I);
        const s = Math.hypot(vx, vz);
        const f = s > 1e-4 ? Math.min((s / (1 + (R.y * R.y) / I)) * 0.5, 0.7 * j) / s : 0;
        push(l, R, -vx * f, j, -vz * f, I);
      }
    }
  }
  if (deep > 0.008) l.p.y += (deep - 0.008) * 0.35;
  if (touch) {
    // The slower it goes, the more the ground holds it.
    const calm = l.v.x ** 2 + l.v.z ** 2 + l.w.x ** 2 + l.w.y ** 2 + l.w.z ** 2 < 3;
    const d = Math.exp(-(calm ? 9 : 2.2) * dt);
    l.w.x *= d;
    l.w.y *= d;
    l.w.z *= d;
    if (calm) {
      l.v.x = bx + (l.v.x - bx) * d;
      l.v.z = bz + (l.v.z - bz) * d;
    }
  }
  const busy =
    (l.v.x - bx) ** 2 +
    l.v.y ** 2 +
    (l.v.z - bz) ** 2 +
    (l.w.x ** 2 + l.w.y ** 2 + l.w.z ** 2) * 0.2;
  // Small rocking counts as lying still; a real knock starts it over.
  if (busy > 1.6) l.still = 0;
  else if (touch) l.still += dt;
  if (l.still > 0.35) {
    l.v.x = l.v.y = l.v.z = 0;
    l.w.x = l.w.y = l.w.z = 0;
  }
}

function push(l: Loose, r: V3, x: number, y: number, z: number, I: number) {
  l.v.x += x;
  l.v.y += y;
  l.v.z += z;
  l.w.x += (r.y * z - r.z * y) / I;
  l.w.y += (r.z * x - r.x * z) / I;
  l.w.z += (r.x * y - r.y * x) / I;
}

export function spin(q: Quat, w: V3, dt: number) {
  const { x, y, z, w: s } = q;
  q.x += 0.5 * dt * (w.x * s + w.y * z - w.z * y);
  q.y += 0.5 * dt * (w.y * s + w.z * x - w.x * z);
  q.z += 0.5 * dt * (w.z * s + w.x * y - w.y * x);
  q.w += 0.5 * dt * (-w.x * x - w.y * y - w.z * z);
  normQ(q);
}

function edges(l: Loose, place: Place) {
  const r = Math.min(0.8, PIECES[l.id].size[0] * 0.4);
  for (const b of place.blocks) {
    const dx = l.p.x - b.x;
    const dz = l.p.z - b.z;
    const d = Math.hypot(dx, dz) || 0.01;
    const gap = b.r + r - d;
    if (gap <= 0 || l.p.y > b.h + 0.5) continue;
    l.p.x += (dx / d) * gap;
    l.p.z += (dz / d) * gap;
    const vn = (l.v.x * dx + l.v.z * dz) / d;
    if (vn < 0) {
      l.v.x -= (1.4 * vn * dx) / d;
      l.v.z -= (1.4 * vn * dz) / d;
    }
  }
  if (place.round) {
    const d = Math.hypot(l.p.x, l.p.z);
    const max = place.hx - r;
    if (d > max) {
      const nx = l.p.x / d;
      const nz = l.p.z / d;
      l.p.x = nx * max;
      l.p.z = nz * max;
      const vn = l.v.x * nx + l.v.z * nz;
      if (vn > 0) {
        l.v.x -= 1.5 * vn * nx;
        l.v.z -= 1.5 * vn * nz;
      }
    }
  } else if (!place.belts) {
    const mx = place.hx - r;
    const mz = place.hz - r;
    if (Math.abs(l.p.x) > mx) {
      l.p.x = clamp(l.p.x, -mx, mx);
      l.v.x *= -0.5;
    }
    if (Math.abs(l.p.z) > mz) {
      l.p.z = clamp(l.p.z, -mz, mz);
      l.v.z *= -0.5;
    }
  } else if (Math.abs(l.p.z) > place.hz - r) {
    l.p.z = clamp(l.p.z, -place.hz + r, place.hz - r);
    l.v.z *= -0.5;
  }
}

/** A tidy random tumble. */
export function tumble(l: Loose, r: Rng, k: number) {
  l.w.x = (r() - 0.5) * k;
  l.w.y = (r() - 0.5) * k;
  l.w.z = (r() - 0.5) * k;
}

/** Lying on the ground on one of its faces, turned any way. */
export function lay(l: Loose, r: Rng) {
  const size = PIECES[l.id].size;
  const a = r() * Math.PI * 2;
  const face = { x: Math.sin(a), y: 0, z: Math.cos(a) };
  const tall = size[1] > size[0] && size[1] > size[2];
  if (tall && r() < 0.85) {
    // Long things lie down.
    basis(l.q, face, { x: 0, y: 1, z: 0 });
    l.p.y = size[2] / 2;
  } else if (size[2] < size[1] * 0.4) {
    basis(l.q, face, { x: 0, y: r() < 0.75 ? 1 : -1, z: 0 });
    l.p.y = size[2] / 2;
  } else {
    basis(l.q, { x: 0, y: 1, z: 0 }, face);
    l.p.y = size[1] / 2;
  }
}
