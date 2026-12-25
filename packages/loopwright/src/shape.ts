/**
 * Solid things, as signed distances: below zero is inside. The same shapes
 * stop the rails, measure near misses and steer the simulated players.
 */
export type V3 = [number, number, number];

export type Shape =
  /** c: centre, h: half sizes, yaw: turned about the upright axis. */
  | { t: "box"; c: V3; h: V3; yaw?: number }
  /** An upright post or drum. c: centre, h: half height. */
  | { t: "post"; c: V3; r: number; h: number }
  /** A beam or pipe with round ends. */
  | { t: "beam"; a: V3; b: V3; r: number }
  | { t: "ball"; c: V3; r: number }
  /** An upright hoop facing along yaw: R to the middle of the rim, r its thickness. */
  /** A drum lying down, its axle along yaw: h is half its thickness. */
  | { t: "disc"; c: V3; r: number; h: number; yaw?: number }
  | { t: "hoop"; c: V3; R: number; r: number; yaw?: number };

export function distance(s: Shape, x: number, y: number, z: number): number {
  switch (s.t) {
    case "box": {
      let dx = x - s.c[0];
      const dy = Math.abs(y - s.c[1]) - s.h[1];
      let dz = z - s.c[2];
      if (s.yaw) {
        const c = Math.cos(s.yaw);
        const n = Math.sin(s.yaw);
        const u = dx * c + dz * n;
        dz = -dx * n + dz * c;
        dx = u;
      }
      dx = Math.abs(dx) - s.h[0];
      dz = Math.abs(dz) - s.h[2];
      const ox = Math.max(dx, 0);
      const oy = Math.max(dy, 0);
      const oz = Math.max(dz, 0);
      return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(dx, dy, dz), 0);
    }
    case "post": {
      const dx = x - s.c[0];
      const dz = z - s.c[2];
      const a = Math.sqrt(dx * dx + dz * dz) - s.r;
      const b = Math.abs(y - s.c[1]) - s.h;
      const oa = Math.max(a, 0);
      const ob = Math.max(b, 0);
      return Math.sqrt(oa * oa + ob * ob) + Math.min(Math.max(a, b), 0);
    }
    case "beam": {
      const ux = s.b[0] - s.a[0];
      const uy = s.b[1] - s.a[1];
      const uz = s.b[2] - s.a[2];
      const px = x - s.a[0];
      const py = y - s.a[1];
      const pz = z - s.a[2];
      const k = Math.min(
        1,
        Math.max(0, (px * ux + py * uy + pz * uz) / (ux * ux + uy * uy + uz * uz)),
      );
      return Math.hypot(px - ux * k, py - uy * k, pz - uz * k) - s.r;
    }
    case "ball":
      return Math.hypot(x - s.c[0], y - s.c[1], z - s.c[2]) - s.r;
    case "disc": {
      const yaw = s.yaw ?? 0;
      const dx = x - s.c[0];
      const dy = y - s.c[1];
      const dz = z - s.c[2];
      const across = dx * Math.cos(yaw) + dz * Math.sin(yaw);
      const a = Math.sqrt(across * across + dy * dy) - s.r;
      const b = Math.abs(dx * Math.sin(yaw) - dz * Math.cos(yaw)) - s.h;
      const oa = Math.max(a, 0);
      const ob = Math.max(b, 0);
      return Math.sqrt(oa * oa + ob * ob) + Math.min(Math.max(a, b), 0);
    }
    case "hoop": {
      const yaw = s.yaw ?? 0;
      const dx = x - s.c[0];
      const dy = y - s.c[1];
      const dz = z - s.c[2];
      // Along the way through, and across it.
      const along = dx * Math.sin(yaw) - dz * Math.cos(yaw);
      const across = dx * Math.cos(yaw) + dz * Math.sin(yaw);
      const q = Math.sqrt(across * across + dy * dy) - s.R;
      return Math.sqrt(q * q + along * along) - s.r;
    }
  }
}

/** Middle and reach of a shape, to sort it into the course. */
export function bounds(s: Shape): { x: number; y: number; z: number; r: number } {
  switch (s.t) {
    case "box":
      return { x: s.c[0], y: s.c[1], z: s.c[2], r: Math.hypot(...s.h) };
    case "post":
      return { x: s.c[0], y: s.c[1], z: s.c[2], r: Math.hypot(s.r, s.h) };
    case "beam":
      return {
        x: (s.a[0] + s.b[0]) / 2,
        y: (s.a[1] + s.b[1]) / 2,
        z: (s.a[2] + s.b[2]) / 2,
        r: Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1], s.a[2] - s.b[2]) / 2 + s.r,
      };
    case "ball":
      return { x: s.c[0], y: s.c[1], z: s.c[2], r: s.r };
    case "disc":
      return { x: s.c[0], y: s.c[1], z: s.c[2], r: Math.hypot(s.r, s.h) };
    case "hoop":
      return { x: s.c[0], y: s.c[1], z: s.c[2], r: s.R + s.r };
  }
}

/** Move a shape made about the origin (facing -z) to a place in the world. */
export function placed(
  s: Shape,
  x: number,
  y: number,
  z: number,
  yaw: number,
  scale: number,
): Shape {
  const c = Math.cos(yaw);
  const n = Math.sin(yaw);
  const at = (p: V3): V3 => [
    x + (p[0] * c - p[2] * n) * scale,
    y + p[1] * scale,
    z + (p[0] * n + p[2] * c) * scale,
  ];
  switch (s.t) {
    case "box":
      return {
        t: "box",
        c: at(s.c),
        h: [s.h[0] * scale, s.h[1] * scale, s.h[2] * scale],
        yaw: (s.yaw ?? 0) + yaw,
      };
    case "post":
      return { t: "post", c: at(s.c), r: s.r * scale, h: s.h * scale };
    case "beam":
      return { t: "beam", a: at(s.a), b: at(s.b), r: s.r * scale };
    case "ball":
      return { t: "ball", c: at(s.c), r: s.r * scale };
    case "disc":
      return {
        t: "disc",
        c: at(s.c),
        r: s.r * scale,
        h: s.h * scale,
        yaw: (s.yaw ?? 0) + yaw,
      };
    case "hoop":
      return { t: "hoop", c: at(s.c), R: s.R * scale, r: s.r * scale, yaw: (s.yaw ?? 0) + yaw };
  }
}
