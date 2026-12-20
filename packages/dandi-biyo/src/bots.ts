/**
 * Bot players: they flick, field, throw and strike through the same timing
 * meters as people, just with a steady (not perfect) hand.
 */
import {
  HIT_METERS,
  LANES,
  type Lane,
  METER_PERIOD,
  type MeterKind,
  msForAccuracy,
  splitZone,
  ZONES,
  type Zone,
} from "./rules";

type Rng = () => number;

export const BOT_NAMES = [
  "Kanchha",
  "Maila",
  "Saila",
  "Sanu",
  "Antare",
  "Jhuma",
  "Bishnu",
  "Kopila",
];

export function pickBotNames(n: number, taken: string[], rng: Rng = Math.random): string[] {
  const free = BOT_NAMES.filter((b) => !taken.includes(b));
  const out: string[] = [];
  while (out.length < n && free.length)
    out.push(free.splice(Math.floor(rng() * free.length), 1)[0]!);
  while (out.length < n) out.push(`Bot ${out.length + 1}`);
  return out;
}

/** How steady a bot's hand is: its taps land around this accuracy. */
export const BOT_SKILL = 0.74;

/** A tap time for one meter, wobbling around the bot's skill. */
export function botTap(kind: MeterKind, rng: Rng, skill = BOT_SKILL): number {
  const acc = Math.min(1, Math.max(0, skill + (rng() - 0.5) * 0.55));
  return msForAccuracy(acc, METER_PERIOD[kind], rng() < 0.5 ? -1 : 1, rng() < 0.6 ? 0 : 1);
}

export function botLane(rng: Rng): Lane {
  return LANES[Math.floor(rng() * LANES.length)]!;
}

/** Fielders like the middle of the field, a little deep. */
export function botZone(rng: Rng): Zone {
  const weight = (z: Zone) => {
    const { lane, depth } = splitZone(z);
    return (lane === "centre" ? 1.3 : 1) * (depth === "mid" ? 1.4 : depth === "far" ? 1.1 : 0.7);
  };
  const total = ZONES.reduce((s, z) => s + weight(z), 0);
  let r = rng() * total;
  for (const z of ZONES) {
    r -= weight(z);
    if (r <= 0) return z;
  }
  return "centre-mid";
}

export function botStrike(rng: Rng, maxHits: number) {
  return {
    lane: botLane(rng),
    pop: botTap("pop", rng),
    hits: HIT_METERS.slice(0, maxHits).map((k) => botTap(k, rng)),
  };
}
