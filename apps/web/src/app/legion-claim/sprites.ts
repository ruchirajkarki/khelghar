import { Assets, type Spritesheet, type Texture } from "pixi.js";

export interface LegionArt {
  textures: Record<string, Texture>;
  animations: Record<string, Texture[]>;
  /** False when some pictures could not be loaded (the drawn stand-ins fill in). */
  complete: boolean;
}

interface Manifest {
  /** Full-size atlases (desktop). */
  atlases: string[];
  /** Half-size copies for phones and tablets (`half-legion-claim.mjs`). */
  atlasesHalf?: string[];
}

export const EMPTY_ART: LegionArt = { textures: {}, animations: {}, complete: false };

/** Phones and tablets: smaller pictures, fewer extras, bigger buttons. */
export function isTouchDevice(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
}

let loading: Promise<LegionArt> | null = null;
let progress = 0;
const watchers = new Set<(share: number) => void>();

function setProgress(share: number): void {
  progress = share;
  for (const w of watchers) w(share);
}

async function retry<T>(job: () => Promise<T>): Promise<T> {
  try {
    return await job();
  } catch {
    await new Promise((done) => setTimeout(done, 600));
    return job();
  }
}

async function load(): Promise<LegionArt> {
  setProgress(0);
  const art: LegionArt = { textures: {}, animations: {}, complete: true };
  try {
    const manifest = await retry(async () => {
      const res = await fetch("/art/legion-claim/manifest.json");
      if (!res.ok) throw new Error(`manifest ${res.status}`);
      return (await res.json()) as Manifest;
    });
    const urls = (isTouchDevice() && manifest.atlasesHalf) || manifest.atlases;
    let done = 0;
    await Promise.all(
      urls.map(async (url) => {
        try {
          const sheet = await retry(() => Assets.load<Spritesheet>(url));
          Object.assign(art.textures, sheet.textures);
          Object.assign(art.animations, sheet.animations);
        } catch {
          art.complete = false;
        }
        setProgress(++done / urls.length);
      }),
    );
  } catch {
    art.complete = false;
  }
  return art;
}

/**
 * Load every picture the arena needs. Safe to call early and often: the page
 * calls it as soon as it opens, and a match waits for it before showing
 * anything, so players never see the drawn stand-ins flash up first.
 * A failed load is tried again on the next call.
 */
export function loadLegionArt(onProgress?: (share: number) => void): Promise<LegionArt> {
  if (!loading) {
    loading = load().then((art) => {
      if (!art.complete) loading = null;
      return art;
    });
  }
  if (!onProgress) return loading;
  const job = loading;
  watchers.add(onProgress);
  onProgress(progress);
  return job.finally(() => watchers.delete(onProgress));
}
