/** What stands in the sand on each ride: ribs, roofs, rocks and walls. */
import { apart, EYE, type Land, WORLD, wayAt } from "./land";
import { random } from "./maths";
import type { Quest } from "./quests";

/** Pairs of ribs along the canyon, this far apart. */
const RIBS = 34;

export function furnish(land: Land, quest: Quest) {
  const r = random(quest.land.seed * 31 + 5);
  const mid = WORLD / 2;
  const { style } = quest.land;
  const post = (
    x: number,
    z: number,
    rad: number,
    top: number,
    kind: Parameters<Land["addPost"]>[0]["kind"],
    yaw = 0,
    lean?: number,
  ) => land.addPost({ x, z, r: rad, top, kind, yaw, lean });
  if (style === "canyon") {
    // The ribs of something enormous, long dead, meeting overhead.
    const n = Math.round(WORLD / RIBS);
    for (let i = 0; i < n; i++) {
      const x = (i / n) * WORLD;
      if (r() < 0.16) continue;
      const slope = (wayAt(style, x + 2) - wayAt(style, x - 2)) / 4;
      const yaw = Math.atan(slope);
      const wide = 25 + r() * 5;
      const z = mid + wayAt(style, x);
      for (const side of [-1, 1]) {
        if (r() < 0.12) continue;
        post(
          x - Math.sin(yaw) * side * wide,
          z + Math.cos(yaw) * side * wide,
          1.7,
          26,
          "rib",
          yaw + (side > 0 ? 0 : Math.PI),
          side,
        );
      }
    }
  }
  if (style === "storm") {
    // Tower tops round the eye.
    for (let i = 0; i < 26; i++) {
      const a = r() * Math.PI * 2;
      const d = i < 9 ? 60 + r() * 130 : EYE.r + (r() < 0.5 ? -1 : 1) * (48 + r() * 70);
      post(
        EYE.x + Math.cos(a) * d,
        EYE.z + Math.sin(a) * d,
        3 + r() * 1.6,
        7 + r() * 9,
        "tower",
        r() * 6.3,
      );
    }
  }
  if (style === "city") {
    for (const h of quest.hazards ?? []) {
      const z0 = mid + wayAt("open", h.x);
      for (let k = -7; k <= 7; k++) {
        const z = z0 + k * 12 + 6;
        const weak = Math.abs(z - (z0 + h.at)) < h.w;
        if (weak) continue;
        if (Math.abs(k) % 3 === 2) post(h.x, z, 4.2, 17, "tower", 0);
        else post(h.x, z, 5.6, 8, "wall", Math.PI / 2);
      }
      for (const k of [-0.5, 0.5]) post(h.x, z0 + h.at + k * 11, 5.4, 8, "wall", Math.PI / 2, 1);
    }
    for (let i = 0; i < 46; i++) {
      const x = 180 + r() * 1560;
      const side = r() < 0.5 ? -1 : 1;
      const z = mid + wayAt("open", x) + side * (46 + r() * 90);
      if (quest.hazards?.some((h) => Math.abs(h.x - x) < 16)) continue;
      post(x, z, 3 + r() * 2.2, 5 + r() * 12, "tower", r() * 6.3);
    }
  }
  if (style === "sinks") {
    for (const h of quest.hazards ?? []) {
      const z0 = mid + wayAt("open", h.x);
      for (let k = -8; k <= 8; k++)
        post(
          h.x + (r() - 0.5) * 3,
          z0 + k * 9.5,
          5.2,
          8 + r() * 5,
          "wall",
          Math.PI / 2 + (r() - 0.5) * 0.2,
          2,
        );
    }
  }
  if (style === "sleeper") return;
  // Scattered rocks, kept off the way.
  const many = style === "glass" ? 46 : style === "canyon" ? 20 : style === "storm" ? 10 : 34;
  for (let i = 0; i < many; i++) {
    const x = r() * WORLD;
    const z = r() * WORLD;
    if (quest.kind === "crossing") {
      const off = Math.abs(apart(z, mid + wayAt("open", x)));
      if (off < 34 || quest.bands?.some((b) => x > b.from - 30 && x < b.to + 30)) continue;
    } else if (style === "canyon") {
      if (Math.abs(apart(z, mid + wayAt(style, x))) < 60) continue;
    } else if (Math.hypot(apart(x, mid), apart(z, mid)) < 70) continue;
    if (style === "storm" && Math.abs(Math.hypot(apart(x, EYE.x), apart(z, EYE.z)) - EYE.r) < 70)
      continue;
    const big = 1.4 + r() * r() * 3.4;
    post(x, z, big, big * 1.5, style === "glass" && r() < 0.6 ? "shard" : "rock", r() * 6.3);
  }
}
