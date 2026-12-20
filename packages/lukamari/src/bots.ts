/**
 * Bots for lukamari. They only ever see what a person in their seat would
 * see (a GameView), so a bot seeker can't cheat: it watches for props that
 * twitch, appear out of nowhere, or look out of place, like a person would.
 */
import { KIND_NAMES, type Kind, kindsFor, SPOTS, ZONE_KINDS } from "./map";
import type { GameView } from "./protocol";

export const BOT_NAMES = [
  "Bhote",
  "Kanchi",
  "Maila",
  "Saili",
  "Thulo Dai",
  "Kale",
  "Chhiring",
  "Nani",
  "Bishnu",
  "Ama Dolma",
];

const near = (a: number, b: number, r: number) => {
  const p = SPOTS[a],
    q = SPOTS[b];
  return Math.hypot(p.x - q.x, p.y - q.y) <= r;
};

/** How usual a kind is in a spot's zone (1 = the most usual thing there). */
export function usualness(spot: number, kind: Kind): number {
  const list = ZONE_KINDS[SPOTS[spot].zone];
  const w = list.find((k) => k.kind === kind)?.weight ?? 0;
  return w / Math.max(...list.map((k) => k.weight));
}

/** A hiding place that blends in: the disguise most props near it share. */
function blendIn(
  view: GameView,
  candidates: number[],
  rng: () => number,
): { spot: number; kind: Kind } | null {
  if (candidates.length === 0) return null;
  let best: { spot: number; kind: Kind; score: number } | null = null;
  for (const spot of candidates) {
    for (const kind of kindsFor(SPOTS[spot].zone)) {
      const neighbours = view.props.filter((p) => p.spot !== spot && near(p.spot, spot, 220));
      const same = neighbours.filter((p) => p.kind === kind).length;
      const score = usualness(spot, kind) * 2 + Math.min(same, 3) + rng() * 2.5;
      if (!best || score > best.score) best = { spot, kind, score };
    }
  }
  return best && { spot: best.spot, kind: best.kind };
}

function freeSpots(view: GameView, mySpot: number | null): number[] {
  const taken = new Set(view.props.map((p) => p.spot));
  return SPOTS.map((s) => s.id).filter((id) => id === mySpot || !taken.has(id));
}

export const hiderBot = {
  chooseHide(view: GameView, rng: () => number) {
    return blendIn(view, freeSpots(view, null), rng);
  },
  /** Sneak away when the seeker just missed close by (or now and then). */
  maybeSneak(view: GameView, rng: () => number, now: number, missedNear: boolean, range: number) {
    const me = view.me;
    if (!me || me.found || me.spot === null || now < me.nextSneakAt) return null;
    if (!(missedNear ? rng() < 0.55 : rng() < 0.04)) return null;
    const from = me.spot;
    const options = freeSpots(view, null).filter((s) => s !== from && near(s, from, range));
    return blendIn(view, options, rng);
  },
};

/** A bot seeker's memory of what it has noticed this round. */
export class SeekerBrain {
  private suspicion = new Map<number, number>();
  private seenRustle = 0;
  private lastProps: Set<number> | null = null;

  /** Look at the courtyard again (call on every change). */
  observe(view: GameView) {
    if (view.role !== "seeker" || view.phase !== "seeking") {
      if (view.phase !== "seeking") this.lastProps = null;
      return;
    }
    for (const r of view.rustles) {
      if (r.at <= this.seenRustle) continue;
      this.bump(r.spot, 3);
    }
    this.seenRustle = Math.max(this.seenRustle, ...view.rustles.map((r) => r.at));
    const now = new Set(view.props.map((p) => p.spot));
    if (this.lastProps) {
      for (const s of now) if (!this.lastProps.has(s)) this.bump(s, 6);
    }
    this.lastProps = now;
  }

  chooseGuess(view: GameView, rng: () => number): number | null {
    const tried = new Set(view.misses);
    const options = view.props.filter((p) => !tried.has(p.spot));
    if (options.length === 0) return null;
    let best = options[0].spot;
    let bestScore = -Infinity;
    for (const p of options) {
      const odd = 1 - usualness(p.spot, p.kind);
      const score = (this.suspicion.get(p.spot) ?? 0) + odd * 1.5 + rng() * 3;
      if (score > bestScore) {
        bestScore = score;
        best = p.spot;
      }
    }
    this.suspicion.delete(best);
    return best;
  }

  private bump(spot: number, by: number) {
    this.suspicion.set(spot, (this.suspicion.get(spot) ?? 0) + by);
  }
}

export const BOT_LINES_FOUND = [
  "Aiya! How did you see me?",
  "I was so still…",
  "Next time, next time.",
];
export const BOT_LINES_SEEK = [
  "Ready or not, here I come!",
  "I can hear someone breathing…",
  "That pigeon looks suspicious.",
];
export const disguiseName = (k: Kind) => KIND_NAMES[k];
