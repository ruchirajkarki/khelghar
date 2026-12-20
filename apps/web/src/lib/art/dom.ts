/**
 * Pictures from the game atlases for games drawn with HTML rather than Pixi.
 * useArtFrame("rmcs", "raja", 96) gives a style for a div that shows that
 * frame, scaled to fit a 96px box, or null while loading or when the game has
 * no atlas or no such frame (keep the drawn fallback then).
 */
"use client";
import { type CSSProperties, useEffect, useState } from "react";

interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Atlas {
  url: string;
  w: number;
  h: number;
  frames: Record<string, Frame>;
  animations: Record<string, string[]>;
}

const cache = new Map<string, Promise<Atlas | null>>();

export function loadAtlas(game: string): Promise<Atlas | null> {
  let p = cache.get(game);
  if (!p) {
    const base = `/art/${game}/`;
    p = fetch(`${base}atlas.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) =>
        j
          ? {
              url: base + j.meta.image,
              w: j.meta.size.w,
              h: j.meta.size.h,
              frames: Object.fromEntries(
                Object.entries(j.frames as Record<string, { frame: Frame }>).map(([k, v]) => [
                  k,
                  v.frame,
                ]),
              ),
              animations: j.animations ?? {},
            }
          : null,
      )
      .catch(() => null);
    cache.set(game, p);
  }
  return p;
}

export function useAtlas(game: string): Atlas | null {
  const [atlas, setAtlas] = useState<Atlas | null>(null);
  useEffect(() => {
    let live = true;
    void loadAtlas(game).then((a) => live && setAtlas(a));
    return () => {
      live = false;
    };
  }, [game]);
  return atlas;
}

/** Style for one frame fitted (contain) into a box of `size` px (or w x h). */
export function frameStyle(
  atlas: Atlas | null,
  name: string,
  size: number,
  height = size,
): CSSProperties | null {
  const f = atlas?.frames[name];
  if (!atlas || !f) return null;
  const k = Math.min(size / f.w, height / f.h);
  const w = f.w * k,
    h = f.h * k;
  return {
    width: w,
    height: h,
    backgroundImage: `url(${atlas.url})`,
    backgroundRepeat: "no-repeat",
    backgroundSize: `${atlas.w * k}px ${atlas.h * k}px`,
    backgroundPosition: `${-f.x * k}px ${-f.y * k}px`,
  };
}

export function useArtFrame(
  game: string,
  name: string,
  size: number,
  height = size,
): CSSProperties | null {
  return frameStyle(useAtlas(game), name, size, height);
}

/**
 * Style for one frame that fills its box's width at the frame's own shape,
 * for layouts sized in CSS (width: 100%). Null when there is no such frame.
 */
export function fluidFrameStyle(atlas: Atlas | null, name: string): CSSProperties | null {
  const f = atlas?.frames[name];
  if (!atlas || !f) return null;
  const pos = (at: number, size: number, whole: number) =>
    whole === size ? 0 : (at / (whole - size)) * 100;
  return {
    width: "100%",
    aspectRatio: `${f.w} / ${f.h}`,
    backgroundImage: `url(${atlas.url})`,
    backgroundRepeat: "no-repeat",
    backgroundSize: `${(atlas.w / f.w) * 100}% ${(atlas.h / f.h) * 100}%`,
    backgroundPosition: `${pos(f.x, f.w, atlas.w)}% ${pos(f.y, f.h, atlas.h)}%`,
  };
}

/** Background-only style that stretches one frame over any box. */
export function frameBackground(atlas: Atlas | null, name: string): CSSProperties | null {
  const s = fluidFrameStyle(atlas, name);
  if (!s) return null;
  const { width: _w, aspectRatio: _a, ...bg } = s;
  return bg;
}
