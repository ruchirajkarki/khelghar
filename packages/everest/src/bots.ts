/**
 * Bot climbers. A bot sees exactly what a person in its seat would see
 * (GameView from viewFor), so the bot guide knows the forecast and the
 * others don't.
 */
import { DEATH_ZONE_FROM, ROUTE, SUMMIT } from "./route";
import {
  activeClimbers,
  atCamp,
  canFixRope,
  type DayChoice,
  type GameView,
  isActive,
  type Plan,
  type RoleAction,
  roleHolder,
} from "./rules";

export interface Bot {
  chooseDay(view: GameView, myId: string, rng: () => number): DayChoice;
}

export const BOT_NAMES = [
  "Pemba",
  "Dawa",
  "Lhakpa",
  "Mingma",
  "Nima",
  "Pasang",
  "Tenzing",
  "Ang",
  "Dorje",
  "Phurba",
];

/** What a sensible team would do today, from what this climber knows. */
export function suggestPlan(view: GameView): Plan {
  const team = activeClimbers(view);
  const weakest = Math.min(...team.map((c) => c.strength));
  const daysLeft = view.maxDays - view.day + 1;
  const stepsLeft = SUMMIT - view.position;
  const spare = daysLeft - stepsLeft;
  const restSpot: Plan = atCamp(view.position) ? "camp" : "rest";
  const high = view.position >= DEATH_ZONE_FROM;

  if (view.today === "storm") return restSpot;
  // Up high, every day costs oxygen, so only stop when someone would collapse.
  if (high) return weakest <= 2 && spare > 1 && atCamp(view.position) ? "camp" : "push";
  // The guide can see a storm coming and use the good day.
  if (view.forecast?.[0] === "storm" && weakest >= 3) return "push";
  if (view.today === "windy" && view.forecast?.[0] === "clear" && weakest <= 3 && spare > 2)
    return restSpot;
  // Rest before the death zone: arrive at the South Col strong.
  if (view.position === DEATH_ZONE_FROM - 2 && weakest < 5 && spare > 3) return restSpot;
  if (weakest <= 2 && spare > 1) return restSpot;
  if (weakest <= 3 && spare > 3) return restSpot;
  return "push";
}

function roleAction(view: GameView, myId: string): RoleAction | null {
  const me = view.climbers.find((c) => c.id === myId);
  if (!me || !isActive(me)) return null;
  const team = activeClimbers(view);
  switch (me.role) {
    case "rope":
      return canFixRope(view) && view.today !== "storm" ? { kind: "fixRope" } : null;
    case "medic": {
      if (view.supplies.medkit <= 0) return null;
      const hurt = team
        .filter((c) => c.sick || c.frostbite)
        .sort((a, b) => a.strength - b.strength)[0];
      if (hurt) return { kind: "treat", target: hurt.id };
      const weak = team.filter((c) => c.strength <= 2).sort((a, b) => a.strength - b.strength)[0];
      return weak && view.supplies.medkit > 1 ? { kind: "treat", target: weak.id } : null;
    }
    case "oxygen": {
      // From Camp 3, spread a few bottles around in case the carrier has to turn back.
      if (view.position < DEATH_ZONE_FROM - 2 || view.supplies.oxygen <= team.length) return null;
      const need = team
        .filter((c) => c.id !== me.id && c.bottles === 0)
        .sort((a, b) => a.strength - b.strength)[0];
      return need ? { kind: "giveBottle", to: need.id } : null;
    }
    case "guide":
      return null;
  }
}

export const steadyBot: Bot = {
  chooseDay(view, myId) {
    return { plan: suggestPlan(view), action: roleAction(view, myId) };
  },
};

/** A line the guide (bot) says about the weather, so the team can plan. */
export function guideForecastLine(view: GameView): string | null {
  const f = view.forecast;
  if (!f || f.length === 0) return null;
  const word = (w: string) => (w === "clear" ? "clear" : w === "windy" ? "windy" : "a storm");
  const tomorrow = word(f[0]);
  const after = f[1] ? word(f[1]) : null;
  const place = ROUTE[view.position].name;
  if (f[0] === "storm")
    return `Storm coming tomorrow. Let's use today well and sit it out at a camp.`;
  if (after) return `Tomorrow looks ${tomorrow}, the day after ${after}. We're at ${place}.`;
  return `Tomorrow looks ${tomorrow}.`;
}

/** Does a role holder still exist for this role? (Re-exported for screens.) */
export { roleHolder };
