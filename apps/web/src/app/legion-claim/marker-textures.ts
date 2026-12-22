/**
 * Small shapes every unit needs (ground ring, level badge, health bar, glow),
 * drawn once into one picture. Units then use tinted sprites from it, which the
 * GPU draws in a single batch, instead of rebuilding vector shapes and text for
 * hundreds of units on every frame.
 */
import { BOSS_SPECS, getLevelDef, TIER_COLORS } from "@khelghar/legion-claim";
import { Rectangle, Texture } from "pixi.js";

/** Horizontal radius, in texture px, of the ground rings. */
export const RING_R = 64;
/** Radius, in texture px, of the round effect ring. */
export const WAVE_R = 120;
/** Texture px per world px for badges. */
export const BADGE_SCALE = 3;

export interface MarkerTextures {
  /** Ground ring with shadow, white so it can be tinted: soldiers and Commanders. */
  ring: Texture;
  ringCommander: Texture;
  /** Ring line only, for threat and bounty halos. */
  halo: Texture;
  /** Expanding round shock wave. */
  wave: Texture;
  /** Badge outline (tinted) for one and two-character badges. */
  pill: Texture;
  pillWide: Texture;
  /** Finished badge faces by label: "1".."30" and "B8" for bosses. */
  badges: Map<string, { face: Texture; wide: boolean }>;
  /** Soft dot for floating dust. */
  dot: Texture;
  /** Plain white, for bars. */
  white: Texture;
  destroy: () => void;
}

export function badgeLabel(level: number, isBoss: boolean): string {
  return isBoss ? `B${level}` : String(level);
}

export function buildMarkerTextures(): MarkerTextures {
  const W = 1024;
  const H = 768;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext("2d") as CanvasRenderingContext2D;
  const base = Texture.from(cv);
  // Badges are drawn several times smaller when the camera pulls back
  base.source.autoGenerateMipmaps = true;
  const cut = (x: number, y: number, w: number, h: number) =>
    new Texture({ source: base.source, frame: new Rectangle(x, y, w, h) });

  // Simple shelf layout: each shape gets a box with a clear border
  let penX = 4;
  let penY = 4;
  let rowH = 0;
  const box = (w: number, h: number): [number, number] => {
    if (penX + w + 4 > W) {
      penX = 4;
      penY += rowH + 4;
      rowH = 0;
    }
    const at: [number, number] = [penX, penY];
    penX += w + 4;
    rowH = Math.max(rowH, h);
    return at;
  };

  const ground = (line: number, fill: number, shadow: boolean): Texture => {
    const w = 152;
    const h = 88;
    const [x, y] = box(w, h);
    const cx = x + w / 2;
    const cy = y + h / 2;
    if (shadow) {
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.beginPath();
      ctx.ellipse(cx, cy + 2.5, RING_R * 1.05, RING_R * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.ellipse(cx, cy, RING_R, RING_R * 0.5, 0, 0, Math.PI * 2);
    if (fill > 0) {
      ctx.fillStyle = `rgba(255,255,255,${fill})`;
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(255,255,255,0.92)";
    ctx.lineWidth = line;
    ctx.stroke();
    return cut(x, y, w, h);
  };

  const pillShape = (w: number, grow: number, css: string): Texture => {
    const S = BADGE_SCALE;
    const tw = (w + 6) * S;
    const th = 22 * S;
    const [x, y] = box(tw, th);
    ctx.fillStyle = css;
    ctx.beginPath();
    ctx.roundRect(
      x + (3 - grow) * S,
      y + (3 - grow) * S,
      (w + grow * 2) * S,
      (16 + grow * 2) * S,
      (4 + grow) * S,
    );
    ctx.fill();
    return cut(x, y, tw, th);
  };

  const ring = ground(5.5, 0.16, true);
  const ringCommander = ground(8, 0.28, true);
  const halo = ground(6, 0, false);

  const waveBox = WAVE_R * 2 + 16;
  const [wx, wy] = box(waveBox, waveBox);
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(wx + waveBox / 2, wy + waveBox / 2, WAVE_R, 0, Math.PI * 2);
  ctx.stroke();
  const wave = cut(wx, wy, waveBox, waveBox);

  const [dx, dy] = box(32, 32);
  const glow = ctx.createRadialGradient(dx + 16, dy + 16, 0, dx + 16, dy + 16, 15);
  glow.addColorStop(0, "rgba(255,255,255,1)");
  glow.addColorStop(0.5, "rgba(255,255,255,0.8)");
  glow.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(dx, dy, 32, 32);
  const dot = cut(dx, dy, 32, 32);

  const [sx, sy] = box(16, 16);
  ctx.fillStyle = "#fff";
  ctx.fillRect(sx, sy, 16, 16);
  const white = cut(sx + 4, sy + 4, 8, 8);

  const pill = pillShape(18, 1.6, "#fff");
  const pillWide = pillShape(24, 1.6, "#fff");

  const badges: MarkerTextures["badges"] = new Map();
  const face = (level: number, isBoss: boolean) => {
    const label = badgeLabel(level, isBoss);
    if (badges.has(label)) return;
    const wide = label.length > 1;
    const tex = pillShape(wide ? 24 : 18, 0, TIER_COLORS[getLevelDef(level).tier].css);
    const { x, y, width, height } = tex.frame;
    ctx.fillStyle = "#0b0e14";
    ctx.font = `700 ${11 * BADGE_SCALE}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x + width / 2, y + height / 2 + 2);
    badges.set(label, { face: tex, wide });
  };
  for (let level = 1; level <= 30; level++) face(level, false);
  for (const boss of BOSS_SPECS) face(boss.level, true);

  base.source.update();
  return {
    ring,
    ringCommander,
    halo,
    wave,
    pill,
    pillWide,
    badges,
    dot,
    white,
    destroy: () => base.destroy(true),
  };
}
