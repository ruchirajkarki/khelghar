/**
 * Everest climb rules. A team of four climbs the South Col route together,
 * one day at a time. Each day every climber votes on the team's plan (push
 * on, rest, or set up camp) and may use their role:
 *
 * - Oxygen carrier: carries the team's oxygen. From the South Col up, every
 *   climber needs a bottle a day. The carrier can hand a spare bottle to a
 *   teammate to keep for themselves.
 * - Rope fixer: carries the rope and fixes the hard sections (Icefall,
 *   Lhotse Face, Yellow Band, Hillary Step). Unfixed, they are slow and risky.
 * - Medic: treats frostbite and altitude sickness with the medical kit.
 * - Guide: reads the weather (sees two days ahead), makes every accident
 *   less likely, and breaks tied votes.
 *
 * A climber whose strength runs out turns back, and what their role carried
 * goes down with them: lose the oxygen carrier and the team has only the
 * spare bottles already handed out.
 *
 * The team wins when anyone stands on the summit. It loses when everyone
 * has turned back or the days run out (the monsoon arrives).
 *
 * Everything here is pure: randomness comes in as an rng function.
 */
import { DEATH_ZONE_FROM, ROUTE, SUMMIT } from "./route";

export type Role = "oxygen" | "rope" | "medic" | "guide";
export const ROLES: readonly Role[] = ["oxygen", "rope", "medic", "guide"];

export const ROLE_INFO: Record<Role, { name: string; short: string; carries: string }> = {
  oxygen: {
    name: "Oxygen carrier",
    short: "Carries the team's oxygen. Hand spare bottles to teammates.",
    carries: "oxygen bottles",
  },
  rope: {
    name: "Rope fixer",
    short: "Fixes ropes on the hard sections so the team climbs them safely.",
    carries: "rope",
  },
  medic: {
    name: "Medic",
    short: "Treats frostbite and altitude sickness.",
    carries: "the medical kit",
  },
  guide: {
    name: "Guide",
    short: "Sees the weather two days ahead, keeps the team safer, breaks tied votes.",
    carries: "the weather forecast",
  },
};

export type Weather = "clear" | "windy" | "storm";
export type Plan = "push" | "rest" | "camp";
export const PLANS: readonly Plan[] = ["push", "rest", "camp"];

export const MAX_STRENGTH = 7;
export const MAX_DAYS = 18;
export const START_SUPPLIES = { oxygen: 20, rope: 4, medkit: 4 } as const;

export type RoleAction =
  { kind: "giveBottle"; to: string } | { kind: "fixRope" } | { kind: "treat"; target: string };

export interface DayChoice {
  plan: Plan;
  action: RoleAction | null;
}

export interface Climber {
  id: string;
  name: string;
  role: Role;
  isBot: boolean;
  strength: number;
  frostbite: boolean;
  sick: boolean;
  /** Spare oxygen bottles this climber keeps for themselves. */
  bottles: number;
  /** Still on the mountain, or turned back (and on which day). */
  turnedBack: number | null;
  /** Reached the summit. */
  summited: boolean;
}

export interface Supplies {
  /** The oxygen carrier's stock. */
  oxygen: number;
  /** Rope coils (one fixes one hard section). */
  rope: number;
  /** Medical kit uses. */
  medkit: number;
}

export interface DayReport {
  day: number;
  weather: Weather;
  plan: Plan;
  votes: Record<string, Plan>;
  from: number;
  to: number;
  /** What happened, in order, for the day's log. */
  lines: string[];
}

export type Phase = "planning" | "report" | "won" | "lost";

export interface GameState {
  phase: Phase;
  /** Day number, from 1. */
  day: number;
  maxDays: number;
  /** Index into ROUTE where the whole team is. */
  position: number;
  /** Per route stop: ropes fixed there. */
  fixed: boolean[];
  /** Weather for every day, decided at the start. Secret beyond today. */
  weather: Weather[];
  climbers: Climber[];
  supplies: Supplies;
  /** This day's choices so far (a climber can change theirs until ready). */
  choices: Record<string, DayChoice>;
  ready: Record<string, boolean>;
  reports: DayReport[];
  lostReason: "days" | "team" | null;
}

export class RuleError extends Error {}

export interface NewClimber {
  id: string;
  name: string;
  role: Role;
  isBot: boolean;
}

/** Random weather for the whole climb. Storms come more often late on. */
export function makeWeather(days: number, rng: () => number): Weather[] {
  const out: Weather[] = [];
  for (let d = 1; d <= days; d++) {
    const stormChance = d <= 12 ? 0.16 : 0.3;
    const r = rng();
    out.push(r < stormChance ? "storm" : r < stormChance + 0.32 ? "windy" : "clear");
  }
  // The first day is always fine: nobody wants a storm before leaving camp.
  if (out[0] === "storm") out[0] = "windy";
  return out;
}

export function createGame(
  team: NewClimber[],
  weather: Weather[],
  opts: { maxDays?: number } = {},
): GameState {
  const roles = new Set(team.map((c) => c.role));
  if (team.length !== ROLES.length || roles.size !== ROLES.length) {
    throw new RuleError("The team needs one climber in each role.");
  }
  const maxDays = opts.maxDays ?? MAX_DAYS;
  if (weather.length < maxDays) throw new RuleError("Not enough weather for the climb.");
  return {
    phase: "planning",
    day: 1,
    maxDays,
    position: 0,
    fixed: ROUTE.map(() => false),
    weather: weather.slice(0, maxDays),
    climbers: [...team]
      .sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role))
      .map((c) => ({
        ...c,
        strength: MAX_STRENGTH,
        frostbite: false,
        sick: false,
        bottles: 0,
        turnedBack: null,
        summited: false,
      })),
    supplies: { ...START_SUPPLIES },
    choices: {},
    ready: {},
    reports: [],
    lostReason: null,
  };
}

// ---- small helpers ------------------------------------------------------

export const isActive = (c: Climber) => c.turnedBack === null;
export const activeClimbers = (g: Pick<GameState, "climbers">) => g.climbers.filter(isActive);
export const atCamp = (position: number) => ROUTE[position].camp;
export const nextStop = (position: number) => (position < SUMMIT ? ROUTE[position + 1] : null);

export function roleHolder(g: Pick<GameState, "climbers">, role: Role): Climber | null {
  const c = g.climbers.find((x) => x.role === role);
  return c && isActive(c) ? c : null;
}

function climber(g: GameState, id: string): Climber {
  const c = g.climbers.find((x) => x.id === id);
  if (!c) throw new RuleError("No such climber.");
  return c;
}

/** Can this climber fix ropes on the next section today? */
export function canFixRope(g: Pick<GameState, "position" | "fixed" | "supplies">): boolean {
  const next = g.position + 1;
  return next <= SUMMIT && ROUTE[next].hard && !g.fixed[next] && g.supplies.rope > 0;
}

/** Throws RuleError when this choice isn't allowed right now. */
export function checkChoice(g: GameState, id: string, choice: DayChoice) {
  if (g.phase !== "planning") throw new RuleError("Wait for the next day.");
  const me = climber(g, id);
  if (!isActive(me)) throw new RuleError("You have turned back.");
  if (!PLANS.includes(choice.plan)) throw new RuleError("Pick push, rest or camp.");
  if (choice.plan === "camp" && !atCamp(g.position)) {
    throw new RuleError("You can only set up camp at a camp.");
  }
  const a = choice.action;
  if (!a) return;
  switch (a.kind) {
    case "giveBottle": {
      if (me.role !== "oxygen") throw new RuleError("Only the oxygen carrier hands out bottles.");
      if (g.supplies.oxygen <= 0) throw new RuleError("No oxygen left to hand out.");
      if (!isActive(climber(g, a.to))) throw new RuleError("They have turned back.");
      return;
    }
    case "fixRope": {
      if (me.role !== "rope") throw new RuleError("Only the rope fixer fixes ropes.");
      if (g.supplies.rope <= 0) throw new RuleError("No rope left.");
      if (!canFixRope(g)) throw new RuleError("The next section doesn't need ropes.");
      return;
    }
    case "treat": {
      if (me.role !== "medic") throw new RuleError("Only the medic can treat people.");
      if (g.supplies.medkit <= 0) throw new RuleError("The medical kit is empty.");
      if (!isActive(climber(g, a.target))) throw new RuleError("They have turned back.");
      return;
    }
    default:
      throw new RuleError("Unknown action.");
  }
}

export function setChoice(g: GameState, id: string, choice: DayChoice): GameState {
  checkChoice(g, id, choice);
  return {
    ...g,
    choices: { ...g.choices, [id]: { plan: choice.plan, action: choice.action ?? null } },
  };
}

export function setReady(g: GameState, id: string, ready: boolean): GameState {
  if (g.phase !== "planning") throw new RuleError("Wait for the next day.");
  if (ready && !g.choices[id]) throw new RuleError("Choose a plan first.");
  return { ...g, ready: { ...g.ready, [id]: ready } };
}

export function allReady(g: GameState): boolean {
  return activeClimbers(g).every((c) => g.ready[c.id]);
}

/** The plan the votes add up to. Ties: the guide's vote, else the safest. */
export function tallyPlan(g: GameState, choices: Record<string, DayChoice> = g.choices): Plan {
  const counts: Record<Plan, number> = { push: 0, rest: 0, camp: 0 };
  for (const c of activeClimbers(g)) counts[choices[c.id]?.plan ?? "rest"]++;
  const top = Math.max(...PLANS.map((p) => counts[p]));
  const tied = PLANS.filter((p) => counts[p] === top);
  if (tied.length === 1) return tied[0];
  const guide = roleHolder(g, "guide");
  const guideVote = guide ? choices[guide.id]?.plan : undefined;
  if (guideVote && tied.includes(guideVote)) return guideVote;
  for (const safe of ["camp", "rest", "push"] as const) if (tied.includes(safe)) return safe;
  return "rest";
}

const chance = (rng: () => number, p: number) => rng() < p;

/**
 * Play out the day: role actions, the team's plan, weather, sickness,
 * oxygen, and who has to turn back. Climbers who haven't chosen rest.
 */
export function resolveDay(state: GameState, rng: () => number): GameState {
  if (state.phase !== "planning") throw new RuleError("Not the time to climb.");
  const g: GameState = structuredClone(state);
  const lines: string[] = [];
  const weather = g.weather[g.day - 1];
  const from = g.position;
  const active = () => activeClimbers(g);
  const choices: Record<string, DayChoice> = {};
  for (const c of active()) choices[c.id] = g.choices[c.id] ?? { plan: "rest", action: null };
  const guideOn = roleHolder(g, "guide") !== null;
  const risk = guideOn ? 0.7 : 1;
  const hurt = (c: Climber, n: number) => {
    c.strength = Math.max(0, c.strength - n);
  };
  const heal = (c: Climber, n: number) => {
    c.strength = Math.min(MAX_STRENGTH, c.strength + n);
  };

  // 1. Roles: treatment, bottles, ropes (before anyone moves).
  for (const c of active()) {
    const a = choices[c.id].action;
    if (!a) continue;
    if (a.kind === "treat" && c.role === "medic" && g.supplies.medkit > 0) {
      const t = climber(g, a.target);
      if (!isActive(t)) continue;
      g.supplies.medkit--;
      const what =
        t.frostbite && t.sick
          ? "frostbite and sickness"
          : t.frostbite
            ? "frostbite"
            : t.sick
              ? "altitude sickness"
              : null;
      t.frostbite = false;
      t.sick = false;
      heal(t, 1);
      lines.push(
        what
          ? `${c.name} treated ${t.id === c.id ? "their own" : `${t.name}'s`} ${what}.`
          : `${c.name} looked after ${t.id === c.id ? "themselves" : t.name}: a little stronger.`,
      );
    } else if (a.kind === "giveBottle" && c.role === "oxygen" && g.supplies.oxygen > 0) {
      const t = climber(g, a.to);
      if (!isActive(t)) continue;
      g.supplies.oxygen--;
      t.bottles++;
      lines.push(
        `${c.name} handed ${t.id === c.id ? "themselves" : t.name} a spare oxygen bottle.`,
      );
    } else if (a.kind === "fixRope" && c.role === "rope" && canFixRope(g)) {
      const at = g.position + 1;
      if (weather === "storm") {
        lines.push(`Too stormy to fix ropes on the ${ROUTE[at].name} today.`);
      } else {
        g.supplies.rope--;
        g.fixed[at] = true;
        lines.push(`${c.name} fixed ropes on the ${ROUTE[at].name}.`);
      }
    }
  }

  // 2. The team's plan.
  const plan = tallyPlan(g, choices);
  if (plan === "push") {
    const target = g.position + 1;
    const stop = ROUTE[target];
    if (weather === "storm") {
      lines.push("The team set out, but the storm drove everyone back to the tents.");
      for (const c of active()) {
        hurt(c, 1);
        if (!c.frostbite && chance(rng, 0.35 * risk)) {
          c.frostbite = true;
          lines.push(`${c.name} got frostbite on their fingers.`);
        }
      }
    } else {
      const unfixed = stop.hard && !g.fixed[target];
      let made = true;
      if (unfixed) {
        for (const c of active()) {
          if (chance(rng, 0.25 * risk)) {
            hurt(c, 2);
            lines.push(`${c.name} slipped on the unfixed ${stop.name} and was badly shaken.`);
          }
        }
        if (chance(rng, 0.3 * risk)) {
          made = false;
          lines.push(`Without fixed ropes, the team couldn't get through the ${stop.name} today.`);
        }
      }
      for (const c of active()) {
        // The low glacier is easy going; from Camp 2 to the South Col every
        // push hurts. Higher up, bottled oxygen carries you (see step 3).
        const base = target >= 4 && target <= DEATH_ZONE_FROM ? 1 : 0;
        hurt(c, base + (weather === "windy" ? 1 : 0) + (c.frostbite ? 1 : 0));
        if (weather === "windy" && !c.frostbite && chance(rng, 0.18 * risk)) {
          c.frostbite = true;
          lines.push(`${c.name} got frostbite in the wind.`);
        }
      }
      if (made) {
        g.position = target;
        lines.push(
          target === SUMMIT
            ? "The team pushed on to the summit!"
            : `The team climbed to ${stop.name} (about ${stop.altitude.toLocaleString("en")} m).`,
        );
      }
      // Climbing to new heights can bring on altitude sickness (above the
      // South Col it's plain exhaustion, already counted).
      for (const c of active()) {
        if (
          !c.sick &&
          g.position >= 2 &&
          g.position <= DEATH_ZONE_FROM &&
          chance(rng, (0.02 + 0.015 * g.position) * risk)
        ) {
          c.sick = true;
          lines.push(`${c.name} has altitude sickness: headache and no appetite.`);
        }
      }
    }
  } else if (plan === "rest") {
    lines.push(
      weather === "storm"
        ? "The team sat out the storm."
        : `The team rested at ${ROUTE[g.position].name}.`,
    );
    for (const c of active()) heal(c, g.position >= DEATH_ZONE_FROM ? 0 : 1);
  } else {
    const camp = ROUTE[g.position];
    lines.push(`The team set up camp at ${camp.name} and recovered.`);
    for (const c of active()) {
      heal(c, g.position >= DEATH_ZONE_FROM ? 1 : 2);
      // A good camp low on the mountain clears up mild sickness.
      if (c.sick && g.position <= 4) {
        c.sick = false;
        lines.push(`${c.name} feels better after a night at ${camp.name}.`);
      }
    }
  }

  // 3. Sickness, cold and oxygen at the end of the day.
  for (const c of active()) {
    if (c.sick) hurt(c, 1);
  }
  if (g.position >= DEATH_ZONE_FROM && g.position < SUMMIT) {
    if (weather === "storm" && plan !== "camp") {
      for (const c of active()) hurt(c, 1);
      lines.push("The cold up high wore everyone down.");
    }
    const carrier = roleHolder(g, "oxygen");
    // Weakest climbers get the carrier's bottles first.
    for (const c of [...active()].sort((a, b) => a.strength - b.strength)) {
      if (c.bottles > 0) c.bottles--;
      else if (carrier && g.supplies.oxygen > 0) g.supplies.oxygen--;
      else {
        hurt(c, 2);
        lines.push(`${c.name} had no oxygen tonight.`);
      }
    }
  }

  // 4. Anyone out of strength turns back, and takes their load with them.
  for (const c of active()) {
    if (c.strength > 0) continue;
    c.turnedBack = g.day;
    const lost =
      c.role === "oxygen"
        ? g.supplies.oxygen
        : c.role === "rope"
          ? g.supplies.rope
          : c.role === "medic"
            ? g.supplies.medkit
            : 0;
    let line = `${c.name} is too weak to go on and turned back, helped down by a Sherpa team.`;
    if (c.role === "guide") line += " The team has lost its weather forecast.";
    else if (lost > 0) line += ` ${capital(ROLE_INFO[c.role].carries)} went down with them.`;
    if (c.role === "oxygen") g.supplies.oxygen = 0;
    if (c.role === "rope") g.supplies.rope = 0;
    if (c.role === "medic") g.supplies.medkit = 0;
    c.bottles = 0;
    lines.push(line);
  }

  // 5. Summit, defeat, or another day.
  const left = active();
  if (g.position === SUMMIT && left.length > 0) {
    for (const c of left) c.summited = true;
    g.phase = "won";
    lines.push(
      `${left.map((c) => c.name).join(", ")} stood on the summit of Everest, ${ROUTE[SUMMIT].altitude.toLocaleString("en")} m!`,
    );
  } else if (left.length === 0) {
    g.phase = "lost";
    g.lostReason = "team";
    lines.push("Everyone has turned back. The mountain will still be there next year.");
  } else if (g.day >= g.maxDays) {
    g.phase = "lost";
    g.lostReason = "days";
    lines.push("The monsoon has arrived and the season is over. The team heads home.");
  } else {
    g.phase = "report";
  }

  g.reports.push({
    day: g.day,
    weather,
    plan,
    votes: Object.fromEntries(Object.entries(choices).map(([id, c]) => [id, c.plan])),
    from,
    to: g.position,
    lines,
  });
  g.choices = {};
  g.ready = {};
  return g;
}

/** After reading the day's report: start the next day. */
export function nextDay(g: GameState): GameState {
  if (g.phase !== "report") throw new RuleError("Not the time for a new day.");
  return { ...g, phase: "planning", day: g.day + 1, choices: {}, ready: {} };
}

export function isOver(g: GameState) {
  return g.phase === "won" || g.phase === "lost";
}

/** Stars for a finished climb: 0 to 3. */
export function scoreClimb(
  g: Pick<GameState, "climbers" | "maxDays" | "day" | "phase" | "position">,
): { stars: number; summited: number; daysLeft: number; points: number } {
  const summited = g.climbers.filter((c) => c.summited).length;
  const daysLeft = Math.max(0, g.maxDays - g.day);
  if (g.phase !== "won")
    return { stars: 0, summited: 0, daysLeft, points: Math.round(g.position * 5) };
  const stars = summited === 4 ? 3 : summited >= 2 ? 2 : 1;
  return { stars, summited, daysLeft, points: 100 + summited * 50 + daysLeft * 10 };
}

// ---- what one player may see ------------------------------------------------

export interface GameView extends Omit<GameState, "weather"> {
  today: Weather;
  /** The next two days, for the guide only (null for everyone else). */
  forecast: Weather[] | null;
}

export function viewFor(g: GameState, playerId: string | null): GameView {
  const { weather, ...rest } = g;
  const me = playerId === null ? null : g.climbers.find((c) => c.id === playerId);
  const isGuide = !!me && me.role === "guide" && isActive(me);
  const over = isOver(g);
  return {
    ...structuredClone(rest),
    today: weather[Math.min(g.day, weather.length) - 1],
    forecast: isGuide && !over ? weather.slice(g.day, g.day + 2) : null,
  };
}

function capital(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
