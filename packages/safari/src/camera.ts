/**
 * Taking photos and scoring the album.
 *
 * A photo is a frame FRAME_W x FRAME_H centred where the player tapped, at
 * a moment in the ride. Its subject is the animal that scores best in it:
 *
 *   score = rarity points x framing x timing
 *
 * - framing: how much of the animal is in the frame (at least half must
 *   be) and how close it is to the centre,
 * - timing: how close the shot is to the animal's best moment (the rhino
 *   lifting its head, the peacock fanning its tail).
 *
 * The album score is the best photo of each different animal, added up,
 * so a varied album beats ten photos of the same deer.
 */
import { getSpecies, pointsFor, type SpeciesId } from "./species";
import { type Trail, VIEW_H, VIEW_W, visibleAt } from "./trail";

export const FRAME_W = 240;
export const FRAME_H = 165;
/** The shutter needs this long between photos (ms). */
export const SHUTTER_MS = 350;
/** At least this much of the animal must be in the frame. */
export const MIN_IN_FRAME = 0.5;
/** A pose at least this good counts as a "great moment". */
export const GREAT_MOMENT = 0.75;

export interface Shot {
  /** ms into the ride. */
  t: number;
  /** Frame centre, scene units. */
  x: number;
  y: number;
}

export interface Photo extends Shot {
  /** The animal in it, or null for a photo of grass. */
  sighting: number | null;
  species: SpeciesId | null;
  score: number;
  /** 0 (no animal) to 3. */
  stars: number;
  framing: number;
  timing: number;
  greatMoment: boolean;
}

/** Keep a shot's frame inside the scene. */
export function clampShot(shot: Shot): Shot {
  return {
    t: Math.round(shot.t),
    x: Math.round(Math.min(VIEW_W - FRAME_W / 2, Math.max(FRAME_W / 2, shot.x))),
    y: Math.round(Math.min(VIEW_H - FRAME_H / 2, Math.max(FRAME_H / 2, shot.y))),
  };
}

function overlap(a0: number, a1: number, b0: number, b1: number) {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

/** Score a shot against the trail. */
export function judgeShot(trail: Trail, raw: Shot): Photo {
  const shot = clampShot(raw);
  const fx0 = shot.x - FRAME_W / 2,
    fx1 = shot.x + FRAME_W / 2;
  const fy0 = shot.y - FRAME_H / 2,
    fy1 = shot.y + FRAME_H / 2;
  let best: Photo = {
    ...shot,
    sighting: null,
    species: null,
    score: 0,
    stars: 0,
    framing: 0,
    timing: 0,
    greatMoment: false,
  };
  for (const { sighting, at } of visibleAt(trail, shot.t)) {
    if (at.alpha < 0.5) continue;
    const inside =
      (overlap(at.x - at.w / 2, at.x + at.w / 2, fx0, fx1) *
        overlap(at.y - at.h / 2, at.y + at.h / 2, fy0, fy1)) /
      (at.w * at.h);
    if (inside < MIN_IN_FRAME) continue;
    const dx = (at.x - shot.x) / (FRAME_W / 2);
    const dy = (at.y - shot.y) / (FRAME_H / 2);
    const off = Math.min(1, Math.hypot(dx, dy) / Math.SQRT2);
    const framing = inside * (1 - 0.5 * off);
    const timing = 0.5 + 0.5 * at.pose;
    const points = pointsFor(sighting.species);
    const score = Math.round((points * framing * timing) / 5) * 5;
    if (score > best.score) {
      const q = framing * timing;
      best = {
        ...shot,
        sighting: sighting.id,
        species: sighting.species,
        score,
        stars: q >= 0.8 ? 3 : q >= 0.55 ? 2 : 1,
        framing: Math.round(framing * 100) / 100,
        timing: Math.round(timing * 100) / 100,
        greatMoment: at.pose >= GREAT_MOMENT,
      };
    }
  }
  return best;
}

export interface AlbumScore {
  total: number;
  /** Different animals photographed. */
  species: number;
  /** Best photo of each animal, best first. */
  best: Photo[];
}

/** Best photo of each animal, added up. */
export function scoreAlbum(photos: Photo[]): AlbumScore {
  const best = new Map<SpeciesId, Photo>();
  for (const p of photos) {
    if (!p.species) continue;
    const prev = best.get(p.species);
    if (!prev || p.score > prev.score) best.set(p.species, p);
  }
  const list = [...best.values()].sort((a, b) => b.score - a.score);
  return {
    total: list.reduce((n, p) => n + p.score, 0),
    species: list.length,
    best: list,
  };
}

/** Higher total first, then more animals. 0 = a tie. */
export function compareAlbums(a: AlbumScore, b: AlbumScore): number {
  return b.total - a.total || b.species - a.species;
}

/** Words for a photo, e.g. "Great moment: the rhino lifts its head". */
export function describePhoto(p: Photo): string {
  if (!p.species) return "Just grass and trees";
  const sp = getSpecies(p.species);
  return p.greatMoment ? `Great moment: ${sp.pose}` : sp.name;
}

/** A camera roll for one player: film, shutter and the photos taken. */
export class CameraRoll {
  readonly photos: Photo[] = [];
  private lastAt = -Infinity;

  constructor(
    private trail: Trail,
    readonly film: number,
  ) {}

  get left() {
    return this.film - this.photos.length;
  }

  /** Why a shot can't be taken now, or null if it can. */
  refuse(shot: Shot): string | null {
    if (this.left <= 0) return "Out of film.";
    if (!Number.isFinite(shot.t) || !Number.isFinite(shot.x) || !Number.isFinite(shot.y)) {
      return "That photo didn't make sense.";
    }
    if (shot.t < 0 || shot.t > this.trail.lengthMs) return "The ride isn't on.";
    if (shot.t < this.lastAt + SHUTTER_MS) return "The shutter is still winding.";
    return null;
  }

  /** Take a photo; returns it, or null if refused. */
  take(shot: Shot): Photo | null {
    if (this.refuse(shot)) return null;
    const photo = judgeShot(this.trail, shot);
    this.lastAt = photo.t;
    this.photos.push(photo);
    return photo;
  }

  album(): AlbumScore {
    return scoreAlbum(this.photos);
  }
}
