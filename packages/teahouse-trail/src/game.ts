/**
 * Teahouse Trail: the whole game as plain data and pure functions.
 * `advanceDay` runs one day and night; the player's actions return a new state.
 * Nothing here draws, plays sound or touches the network.
 */
import {
  altitudeCostFactor,
  BASE_TREKKERS,
  bedPrice,
  DASHAIN_BONUS_DAYS,
  DASHAIN_DAYS,
  DASHAIN_START,
  DAYS_PER_SEASON,
  DAYS_PER_YEAR,
  GEAR_ALTITUDE,
  GEAR_COST,
  LOADS,
  LODGE_NAMES,
  MAX_LOAD,
  MAX_ROOMS,
  mealPrice,
  PORTER_NAMES,
  PRICE_MULT,
  type PriceLevel,
  roomCost,
  SEASON_INFO,
  SEASONS,
  SEVERANCE_DAYS,
  type Season,
  STOPS,
  SUPPLY_PRICE,
  showerPrice,
  UPGRADES,
  type UpgradeKind,
  USE,
  WAGES,
  WEATHER_INFO,
  WEATHER_ODDS,
  type Weather,
} from "./data";
import { around, dayRandom, randInt, seededRandom, weighted } from "./random";

export type Tone = "good" | "bad" | "info";

export interface LogEntry {
  day: number;
  text: string;
  tone: Tone;
}

export interface NightReport {
  backpackers: number;
  comfort: number;
  group: number;
  /** Trekkers who wanted a bed but you were full. */
  turnedAway: number;
  /** Guests who went to bed hungry (no food or no gas to cook). */
  hungry: number;
  hotShowers: number;
  /** Guests who wanted a hot shower and didn't get one. */
  coldShowers: number;
  income: number;
  /** Average guest happiness, 0 to 5. */
  happiness: number;
}

export interface Lodge {
  stop: number;
  name: string;
  /** Each room has two beds. */
  rooms: number;
  /** Menu level, 0 to 3. */
  kitchen: number;
  /** 0 cold bucket, 1 solar, 2 gas. */
  shower: number;
  /** 0 plain, 1 blankets and stove, 2 attached bathrooms. */
  comfort: number;
  price: PriceLevel;
  /** Stock in kg. */
  food: number;
  fuel: number;
  /** Star rating 0 to 5, from what guests thought. */
  rating: number;
  /** Guest nights hosted, all time. */
  guests: number;
  last: NightReport | null;
}

export type PorterPhase = "idle" | "up" | "down" | "home";

export interface Porter {
  id: number;
  name: string;
  /** Index of the lodge this porter supplies, or null to rest at the roadhead. */
  lodge: number | null;
  phase: PorterPhase;
  /** Days left in this leg of the trip. */
  daysLeft: number;
  /** Length of this leg, for drawing. */
  legDays: number;
  load: { food: number; fuel: number };
  trips: number;
  /** Has warm gear (jacket, boots, sunglasses). */
  gear: boolean;
}

export interface PorterPolicy {
  /** Rupees a day. */
  wage: number;
  /** Kg per porter, at most 30. */
  load: number;
  /** Buy warm gear for every porter (needed above 3,500 m). */
  gear: boolean;
  /** Pay a Dashain bonus when the porters go home for the festival. */
  dashainBonus: boolean;
}

export interface GameState {
  v: 1;
  seed: number;
  /** Days played, from 0. */
  day: number;
  cash: number;
  lodges: Lodge[];
  porters: Porter[];
  nextPorterId: number;
  policy: PorterPolicy;
  /** Porter morale, 0 to 100. */
  morale: number;
  /** Porters looking for work right now. */
  hireable: number;
  weather: Weather;
  /** The next two days. */
  forecast: Weather[];
  /** Snow has closed the trail from this stop up, for some days. */
  snowClosed: { from: number; days: number } | null;
  /** A landslide slows porter trips for some days. */
  landslideDays: number;
  /** A trekking group booked for tonight. */
  group: { lodge: number; size: number } | null;
  /** Trekkers who set off today (for drawing and the day summary). */
  trekkersToday: number;
  stats: {
    guests: number;
    income: number;
    spent: number;
    bestNight: number;
    porterTrips: number;
    turnedAway: number;
  };
  goals: string[];
  log: LogEntry[];
  /** Messages already shown once, so warnings don't repeat every day. */
  warned: string[];
}

const LOG_SIZE = 40;

// ---------------------------------------------------------------- calendar

export function seasonOf(day: number): Season {
  return SEASONS[Math.floor(day / DAYS_PER_SEASON) % SEASONS.length];
}
export function dayOfSeason(day: number) {
  return day % DAYS_PER_SEASON;
}
export function yearOf(day: number) {
  return Math.floor(day / DAYS_PER_YEAR) + 1;
}
export function isDashain(day: number) {
  const d = dayOfSeason(day);
  return seasonOf(day) === "autumn" && d >= DASHAIN_START && d < DASHAIN_START + DASHAIN_DAYS;
}

function rollWeather(seed: number, day: number): Weather {
  // Its own stream, so the forecast never changes once shown.
  const rand = seededRandom((seed * 31 + day * 7919 + 17) >>> 0);
  return weighted(rand, WEATHER_ODDS[seasonOf(day)]);
}

// ---------------------------------------------------------------- setup

export function newLodge(stop: number): Lodge {
  return {
    stop,
    name: LODGE_NAMES[stop],
    rooms: 2,
    kitchen: 0,
    shower: 0,
    comfort: 0,
    price: "fair",
    food: stop === 0 ? 20 : 10,
    fuel: stop === 0 ? 8 : 5,
    rating: 3,
    guests: 0,
    last: null,
  };
}

function newPorter(id: number, gear: boolean): Porter {
  return {
    id,
    name: PORTER_NAMES[(id - 1) % PORTER_NAMES.length],
    lodge: null,
    phase: "idle",
    daysLeft: 0,
    legDays: 0,
    load: { food: 0, fuel: 0 },
    trips: 0,
    gear,
  };
}

export function newGame(seed = Math.floor(Math.random() * 2 ** 31)): GameState {
  const first = newPorter(1, false);
  first.lodge = 0;
  return {
    v: 1,
    seed,
    day: 0,
    cash: 25_000,
    lodges: [newLodge(0)],
    porters: [first],
    nextPorterId: 2,
    policy: { wage: WAGES[1].wage, load: 25, gear: false, dashainBonus: true },
    morale: 60,
    hireable: 2,
    weather: rollWeather(seed, 0),
    forecast: [rollWeather(seed, 1), rollWeather(seed, 2)],
    snowClosed: null,
    landslideDays: 0,
    group: null,
    trekkersToday: 0,
    stats: { guests: 0, income: 0, spent: 0, bestNight: 0, porterTrips: 0, turnedAway: 0 },
    goals: [],
    log: [
      {
        day: 0,
        tone: "info",
        text: "You open a little teahouse by the river. Trekkers will want a bed and dal bhat.",
      },
    ],
    warned: [],
  };
}

function clone(s: GameState): GameState {
  return structuredClone(s);
}

function log(s: GameState, text: string, tone: Tone = "info") {
  s.log.push({ day: s.day, text, tone });
  if (s.log.length > LOG_SIZE) s.log.splice(0, s.log.length - LOG_SIZE);
}

/** Log a warning only once until it is cleared. */
function warnOnce(s: GameState, key: string, text: string) {
  if (s.warned.includes(key)) return;
  s.warned.push(key);
  log(s, text, "bad");
}
function clearWarn(s: GameState, key: string) {
  s.warned = s.warned.filter((k) => k !== key);
}

// ---------------------------------------------------------------- lodges

export function beds(l: Lodge) {
  return l.rooms * 2;
}

/** Stock the porters aim to keep, and the most the store room holds. */
export function stockTarget(l: Lodge) {
  const b = beds(l);
  const fuelPerGuest =
    USE.cookingFuel +
    (l.shower === 2 ? USE.showerFuel : 0) +
    (l.comfort >= 1 && l.stop >= 2 ? 0.25 : 0);
  return { food: b * 5, fuel: Math.max(4, Math.ceil(b * fuelPerGuest * 5)) };
}
export function storeCapacity(l: Lodge) {
  const t = stockTarget(l);
  return { food: t.food * 2, fuel: t.fuel * 2 };
}

/** Hot water tonight? Solar needs sun; up high in winter it needs a clear day. */
export function hotWater(l: Lodge, weather: Weather, season: Season): boolean {
  if (l.shower === 2) return l.fuel >= USE.showerFuel;
  if (l.shower === 1) {
    if (weather === "clear") return true;
    if (weather === "cloudy") return !(season === "winter" && l.stop >= 2);
    return false;
  }
  return false;
}

export function upgradeCost(l: Lodge, kind: UpgradeKind): number | null {
  if (kind === "rooms") return l.rooms >= MAX_ROOMS ? null : roomCost(l.stop, l.rooms);
  const level = l[kind];
  const cost = UPGRADES[kind].costs[level];
  return cost === undefined ? null : Math.round((cost * altitudeCostFactor(l.stop)) / 100) * 100;
}

export function nextLodgeStop(s: GameState): number | null {
  const next = s.lodges.length;
  return next < STOPS.length ? next : null;
}

export function nextLodgeCost(s: GameState): number | null {
  const n = nextLodgeStop(s);
  return n === null ? null : STOPS[n].lodgeCost;
}

// ---------------------------------------------------------------- porters

export function porterNeedsGear(stop: number) {
  return STOPS[stop].altitude >= GEAR_ALTITUDE;
}

/** Where a porter is on the trail, as a stop position (0 = roadhead, 1 = first stop...). */
export function porterPosition(p: Porter, dayFraction = 0): number {
  if (p.lodge === null || p.phase === "idle" || p.phase === "home") return 0;
  const top = p.lodge + 1;
  const done = Math.min(
    1,
    Math.max(0, (p.legDays - p.daysLeft + dayFraction) / Math.max(1, p.legDays)),
  );
  return p.phase === "up" ? top * done : top * (1 - done);
}

/** Supplies already on their way up to a lodge. */
function inTransit(s: GameState, lodge: number) {
  const t = { food: 0, fuel: 0 };
  for (const p of s.porters) {
    if (p.lodge === lodge && p.phase === "up") {
      t.food += p.load.food;
      t.fuel += p.load.fuel;
    }
  }
  return t;
}

/** How a porter's basket is split between food and gas for this lodge. */
export function planLoad(s: GameState, lodgeIndex: number): { food: number; fuel: number } {
  const l = s.lodges[lodgeIndex];
  const kg = Math.min(s.policy.load, MAX_LOAD);
  const target = stockTarget(l);
  const cap = storeCapacity(l);
  const coming = inTransit(s, lodgeIndex);
  const roomFood = Math.max(0, cap.food - l.food - coming.food);
  const roomFuel = Math.max(0, cap.fuel - l.fuel - coming.fuel);
  if (roomFood + roomFuel < 5) return { food: 0, fuel: 0 };
  const needFood = Math.max(0, target.food - l.food - coming.food);
  const needFuel = Math.max(0, target.fuel - l.fuel - coming.fuel);
  let fuelShare =
    needFood + needFuel > 0
      ? needFuel / (needFood + needFuel)
      : target.fuel / (target.food + target.fuel);
  fuelShare = Math.min(0.8, Math.max(0.15, fuelShare));
  let fuel = Math.min(roomFuel, Math.round(kg * fuelShare));
  let food = Math.min(roomFood, kg - fuel);
  fuel = Math.min(roomFuel, kg - food);
  food = Math.max(0, food);
  fuel = Math.max(0, fuel);
  return { food, fuel };
}

export function loadCost(load: { food: number; fuel: number }) {
  return load.food * SUPPLY_PRICE.food + load.fuel * SUPPLY_PRICE.fuel;
}

/** Why a porter can't set off right now, or null if they can. */
export function porterBlocked(s: GameState, p: Porter): string | null {
  if (p.lodge === null) return "Resting";
  const stop = s.lodges[p.lodge].stop;
  if (porterNeedsGear(stop) && !p.gear) return "Needs warm gear to carry this high";
  if (s.snowClosed && stop >= s.snowClosed.from) return "Trail closed by snow";
  return null;
}

function moraleTarget(s: GameState): number {
  const { wage, load, gear } = s.policy;
  let t = 50 + ((wage - 1600) / 400) * 22 + (MAX_LOAD - load) * 1.4;
  const goesHigh = s.porters.some(
    (p) => p.lodge !== null && porterNeedsGear(s.lodges[p.lodge].stop),
  );
  if (gear) t += 12;
  else if (goesHigh || seasonOf(s.day) === "winter") t -= 8;
  if (s.porters.length > 0 && s.porters.every((p) => p.lodge === null)) t -= 5;
  return Math.max(0, Math.min(100, t));
}

// ---------------------------------------------------------------- actions

export type Action =
  | { type: "upgrade"; lodge: number; kind: UpgradeKind }
  | { type: "price"; lodge: number; price: PriceLevel }
  | { type: "buildLodge" }
  | { type: "hire" }
  | { type: "letGo"; porter: number }
  | { type: "assign"; porter: number; lodge: number | null }
  | { type: "wage"; wage: number }
  | { type: "load"; load: number }
  | { type: "gear" }
  | { type: "dashainBonus"; on: boolean };

export type ActionResult = { ok: true; state: GameState } | { ok: false; reason: string };

function spend(s: GameState, amount: number) {
  s.cash -= amount;
  s.stats.spent += amount;
}

export function act(state: GameState, a: Action): ActionResult {
  const s = clone(state);
  switch (a.type) {
    case "upgrade": {
      const l = s.lodges[a.lodge];
      if (!l) return { ok: false, reason: "No such lodge" };
      const cost = upgradeCost(l, a.kind);
      if (cost === null) return { ok: false, reason: "Already the best" };
      if (s.cash < cost) return { ok: false, reason: "Not enough money" };
      spend(s, cost);
      if (a.kind === "rooms") {
        l.rooms++;
        log(s, `${l.name} builds another room (${beds(l)} beds now).`, "good");
      } else {
        l[a.kind]++;
        const name = UPGRADES[a.kind].names[l[a.kind]];
        log(s, `${l.name}: ${name.toLowerCase()} now.`, "good");
      }
      break;
    }
    case "price": {
      const l = s.lodges[a.lodge];
      if (!l) return { ok: false, reason: "No such lodge" };
      l.price = a.price;
      break;
    }
    case "buildLodge": {
      const stop = nextLodgeStop(s);
      if (stop === null) return { ok: false, reason: "Every stop has your lodge" };
      const cost = STOPS[stop].lodgeCost;
      if (s.cash < cost) return { ok: false, reason: "Not enough money" };
      spend(s, cost);
      s.lodges.push(newLodge(stop));
      log(
        s,
        `You open ${LODGE_NAMES[stop]} at ${STOPS[stop].name}, ${STOPS[stop].altitude.toLocaleString("en-US")} m. Send a porter with supplies.`,
        "good",
      );
      break;
    }
    case "hire": {
      if (s.hireable <= 0) return { ok: false, reason: "Nobody is looking for work right now" };
      const gearCost = s.policy.gear ? GEAR_COST : 0;
      if (s.cash < gearCost) return { ok: false, reason: "Not enough money for their gear" };
      if (gearCost) spend(s, gearCost);
      const p = newPorter(s.nextPorterId++, s.policy.gear);
      s.porters.push(p);
      s.hireable--;
      log(s, `${p.name} joins your team of porters.`, "good");
      break;
    }
    case "letGo": {
      const i = s.porters.findIndex((p) => p.id === a.porter);
      if (i < 0) return { ok: false, reason: "No such porter" };
      const p = s.porters[i];
      if (p.phase === "up")
        return { ok: false, reason: `${p.name} is carrying a load up. Wait until they're back.` };
      const pay = SEVERANCE_DAYS * s.policy.wage;
      spend(s, pay);
      s.porters.splice(i, 1);
      log(s, `${p.name} heads home with ${SEVERANCE_DAYS} days' pay.`);
      break;
    }
    case "assign": {
      const p = s.porters.find((x) => x.id === a.porter);
      if (!p) return { ok: false, reason: "No such porter" };
      if (a.lodge !== null && !s.lodges[a.lodge]) return { ok: false, reason: "No such lodge" };
      if (p.phase === "up")
        return { ok: false, reason: `${p.name} is on the way up. Change it when they're back.` };
      p.lodge = a.lodge;
      break;
    }
    case "wage": {
      if (!WAGES.some((w) => w.wage === a.wage)) return { ok: false, reason: "Unknown wage" };
      s.policy.wage = a.wage;
      break;
    }
    case "load": {
      if (!(LOADS as readonly number[]).includes(a.load))
        return { ok: false, reason: "Loads are 20, 25 or 30 kg" };
      s.policy.load = a.load;
      break;
    }
    case "gear": {
      if (s.policy.gear) return { ok: false, reason: "Everyone has gear already" };
      const need = s.porters.filter((p) => !p.gear).length;
      const cost = need * GEAR_COST;
      if (s.cash < cost) return { ok: false, reason: "Not enough money" };
      spend(s, cost);
      s.policy.gear = true;
      for (const p of s.porters) p.gear = true;
      log(
        s,
        "Warm jackets, boots and sunglasses for every porter. They can carry up high now.",
        "good",
      );
      break;
    }
    case "dashainBonus": {
      s.policy.dashainBonus = a.on;
      break;
    }
  }
  checkGoals(s);
  return { ok: true, state: s };
}

// ---------------------------------------------------------------- the day

function runPorters(s: GameState, rand: () => number) {
  for (const p of s.porters) {
    if (p.phase === "home") {
      p.daysLeft--;
      if (p.daysLeft <= 0) {
        p.phase = "idle";
        p.daysLeft = 0;
      }
      continue;
    }
    if (p.phase === "up" || p.phase === "down") {
      const stop = p.lodge !== null ? (s.lodges[p.lodge]?.stop ?? 0) : 0;
      // Snow ahead: wait where they are.
      if (p.phase === "up" && s.snowClosed && stop >= s.snowClosed.from && p.daysLeft <= 1)
        continue;
      p.daysLeft--;
      if (p.daysLeft > 0) continue;
      if (p.phase === "up" && p.lodge !== null) {
        const l = s.lodges[p.lodge];
        l.food += p.load.food;
        l.fuel += p.load.fuel;
        p.trips++;
        s.stats.porterTrips++;
        p.load = { food: 0, fuel: 0 };
        p.phase = "down";
        p.legDays = p.daysLeft = STOPS[l.stop].daysDown + (s.landslideDays > 0 ? 1 : 0);
        clearWarn(s, `low:${p.lodge}`);
      } else {
        p.phase = "idle";
        p.daysLeft = 0;
      }
      continue;
    }
    // Idle at the roadhead: set off if there's work.
    if (porterBlocked(s, p) !== null || p.lodge === null) continue;
    const load = planLoad(s, p.lodge);
    if (load.food + load.fuel <= 0) continue;
    const cost = loadCost(load);
    if (s.cash < cost) {
      warnOnce(s, "cash:supplies", "Not enough money to buy supplies at the bazaar.");
      continue;
    }
    clearWarn(s, "cash:supplies");
    spend(s, cost);
    p.load = load;
    p.phase = "up";
    const stop = s.lodges[p.lodge].stop;
    p.legDays = p.daysLeft =
      STOPS[stop].daysUp + (s.landslideDays > 0 ? 1 + randInt(rand, 0, 1) : 0);
  }
}

function payPorters(s: GameState) {
  const working = s.porters.filter((p) => p.phase !== "home").length;
  const wages = working * s.policy.wage;
  spend(s, wages);
}

function weatherEvents(s: GameState, rand: () => number) {
  const season = seasonOf(s.day);
  if (s.snowClosed) {
    s.snowClosed.days--;
    if (s.snowClosed.days <= 0) {
      log(s, "The snow has been cleared. The trail is open again.", "good");
      s.snowClosed = null;
    }
  }
  if (s.landslideDays > 0) {
    s.landslideDays--;
    if (s.landslideDays === 0)
      log(s, "The landslide is cleared. Porters walk at their usual pace.", "good");
  }
  if (s.weather === "storm" && season !== "monsoon") {
    const from = randInt(rand, 2, 3);
    const days = randInt(rand, 2, 3);
    s.snowClosed = { from, days: Math.max(days, s.snowClosed?.days ?? 0) };
    log(
      s,
      `Blizzard! The trail is closed from ${STOPS[from].name} up for ${days} days. Trekkers up there are stuck, and they still need to eat.`,
      "bad",
    );
  } else if (
    (s.weather === "storm" || (s.weather === "rain" && rand() < 0.08)) &&
    season === "monsoon" &&
    s.landslideDays === 0
  ) {
    s.landslideDays = randInt(rand, 2, 4);
    log(
      s,
      `A landslide covers part of the trail. Porter trips take longer for ${s.landslideDays} days.`,
      "bad",
    );
  } else if (s.weather === "snow" && rand() < 0.25 && !s.snowClosed) {
    s.snowClosed = { from: 4, days: 1 };
    log(s, `Deep snow closes the trail at ${STOPS[4].name} for a day.`, "bad");
  }
}

function dashain(s: GameState) {
  const season = seasonOf(s.day);
  if (season !== "autumn" || dayOfSeason(s.day) !== DASHAIN_START || s.porters.length === 0) return;
  for (const p of s.porters) {
    if (p.phase === "idle" || p.phase === "down") {
      p.phase = "home";
      p.daysLeft = p.legDays = DASHAIN_DAYS;
      p.load = { food: 0, fuel: 0 };
    }
  }
  if (s.policy.dashainBonus) {
    const bonus = s.porters.length * s.policy.wage * DASHAIN_BONUS_DAYS;
    spend(s, bonus);
    s.morale = Math.min(100, s.morale + 20);
    log(
      s,
      `Dashain! Your porters go home to their families for ${DASHAIN_DAYS} days, each with a bonus of ${DASHAIN_BONUS_DAYS} days' pay.`,
      "good",
    );
  } else {
    s.morale = Math.max(0, s.morale - 15);
    log(
      s,
      `Dashain! Your porters go home for ${DASHAIN_DAYS} days. No bonus this year, and they noticed.`,
      "bad",
    );
  }
}

function trekkers(s: GameState, rand: () => number) {
  const season = seasonOf(s.day);
  const fame = Math.min(1.5, 1 + s.stats.guests / 4000);
  const mean =
    BASE_TREKKERS * SEASON_INFO[season].trekkers * WEATHER_INFO[s.weather].trekkers * fame;
  return around(rand, mean, 0.25);
}

function groupBooking(s: GameState, rand: () => number) {
  s.group = null;
  const season = seasonOf(s.day);
  const chance = season === "autumn" ? 0.3 : season === "spring" ? 0.22 : 0.06;
  if (rand() >= chance) return;
  const options = s.lodges
    .map((l, i) => ({ l, i }))
    .filter(
      ({ l }) => l.rating >= 2.5 && beds(l) >= 6 && !(s.snowClosed && l.stop >= s.snowClosed.from),
    );
  if (options.length === 0) return;
  const { l, i } = options[Math.floor(rand() * options.length)];
  const size = Math.min(beds(l), randInt(rand, 6, 12));
  s.group = { lodge: i, size };
  log(s, `A trekking group of ${size} books beds at ${l.name} tonight.`, "good");
}

function night(s: GameState, rand: () => number, startedToday: number) {
  const season = seasonOf(s.day);
  let nightIncome = 0;
  s.lodges.forEach((l, idx) => {
    const stop = STOPS[l.stop];
    const closed = s.snowClosed !== null && l.stop >= s.snowClosed.from;
    const winterHigh = season === "winter" && l.stop >= 3 ? 0.5 : 1;
    const onTrail = startedToday * stop.reach * 1.6 * winterHigh;
    const pm = PRICE_MULT[l.price];
    const hot = hotWater(l, s.weather, season);

    // Who wants a bed here tonight.
    let wantBackpack = 0;
    let wantComfort = 0;
    let group = 0;
    if (closed && l.last) {
      // Snowed in: last night's guests stay on.
      wantBackpack = l.last.backpackers;
      wantComfort = l.last.comfort + l.last.group;
    } else if (!closed) {
      const comfortShare = season === "monsoon" || season === "winter" ? 0.22 : 0.32;
      const priceB = l.price === "low" ? 0.12 : l.price === "high" ? -0.12 : 0;
      const priceC = l.price === "low" ? 0.02 : l.price === "high" ? -0.03 : 0;
      const shareB = clamp(0.16 + 0.05 * l.rating + 0.02 * l.kitchen + priceB, 0.02, 0.85);
      const shareC = clamp(
        0.08 +
          0.05 * l.rating +
          (l.shower > 0 ? 0.07 : 0) +
          0.05 * l.comfort +
          0.02 * l.kitchen +
          priceC,
        0.02,
        0.85,
      );
      wantBackpack = around(rand, onTrail * (1 - comfortShare) * shareB, 0.3);
      wantComfort = around(rand, onTrail * comfortShare * shareC, 0.3);
      if (s.group && s.group.lodge === idx) group = s.group.size;
    }

    const bedCount = beds(l);
    group = Math.min(group, bedCount);
    const comfort = Math.min(wantComfort, bedCount - group);
    const backpack = Math.min(wantBackpack, bedCount - group - comfort);
    const turnedAway = wantBackpack + wantComfort - comfort - backpack;
    const guests = group + comfort + backpack;

    // Cooking: food and gas.
    const cookable = Math.floor(Math.min(l.food / USE.food, l.fuel / USE.cookingFuel));
    const fed = Math.min(guests, Math.max(0, cookable));
    const hungry = guests - fed;
    l.food = Math.max(0, l.food - fed * USE.food);
    l.fuel = Math.max(0, l.fuel - fed * USE.cookingFuel);
    // A stove in the dining room on cold nights up high.
    const stoveOn =
      l.comfort >= 1 &&
      l.stop >= 2 &&
      (season === "winter" || season === "spring") &&
      guests > 0 &&
      l.fuel >= USE.stoveFuel;
    if (stoveOn) l.fuel -= USE.stoveFuel;

    // Showers: comfort guests and groups all want one, backpackers half the time.
    const wantShower = comfort + group + Math.round(backpack * 0.5);
    let hotShowers = 0;
    if (hot) {
      if (l.shower === 2) {
        hotShowers = Math.min(wantShower, Math.floor(l.fuel / USE.showerFuel));
        l.fuel -= hotShowers * USE.showerFuel;
      } else {
        hotShowers = wantShower;
      }
    }
    const coldShowers = wantShower - hotShowers;

    // Money.
    const bed = bedPrice(l.stop) * pm;
    const meal = mealPrice(l.stop, l.kitchen) * pm;
    const shower = showerPrice(l.stop) * pm;
    const fedComfort = Math.min(fed, comfort + group);
    const fedBackpack = fed - fedComfort;
    const income = Math.round(
      guests * bed +
        fedBackpack * meal +
        fedComfort * meal * 1.35 +
        group * bed * 0.1 +
        hotShowers * shower,
    );
    l.guests += guests;
    nightIncome += income;

    // What guests thought of it.
    let happy = 0;
    if (guests > 0) {
      const cold = (season === "winter" || season === "spring") && l.stop >= 2;
      const each = (kind: "b" | "c", fedOk: boolean, gotHot: boolean, wantedHot: boolean) => {
        let h = 3 + 0.25 * l.kitchen + 0.35 * l.comfort * (kind === "c" ? 1.4 : 1);
        h += fedOk ? 0.4 : -2.2;
        if (wantedHot) h += gotHot ? 0.6 : kind === "c" ? -0.9 : -0.4;
        h += l.price === "low" ? 0.3 : l.price === "high" ? (kind === "b" ? -0.8 : -0.35) : 0;
        if (cold && !stoveOn && l.comfort === 0) h -= 0.4;
        return clamp(h, 0, 5);
      };
      // Spread outcomes over guests: comfort and groups first.
      let total = 0;
      let fedLeft = fed;
      let hotLeft = hotShowers;
      const c = comfort + group;
      for (let i = 0; i < guests; i++) {
        const isComfort = i < c;
        const wanted = isComfort || i % 2 === 0;
        const gotFood = fedLeft-- > 0;
        const gotHot = wanted && hotLeft > 0;
        if (gotHot) hotLeft--;
        total += each(isComfort ? "c" : "b", gotFood, gotHot, wanted);
      }
      happy = total / guests;
      l.rating = clamp(l.rating * 0.88 + happy * 0.12, 0, 5);
    }

    l.last = {
      backpackers: backpack,
      comfort,
      group,
      turnedAway,
      hungry,
      hotShowers,
      coldShowers,
      income,
      happiness: happy,
    };

    if (hungry > 0)
      log(
        s,
        `${l.name} ran out of ${l.food < USE.food ? "food" : "gas for cooking"}. ${hungry} guest${hungry === 1 ? "" : "s"} went to bed hungry.`,
        "bad",
      );
    const left = stockTarget(l);
    if (l.food < left.food * 0.3 || l.fuel < left.fuel * 0.3) {
      const anyone = s.porters.some((p) => p.lodge === idx);
      warnOnce(
        s,
        `low:${idx}`,
        `${l.name} is running low on ${l.food < left.food * 0.3 ? "food" : "gas"}.${anyone ? "" : " No porter is assigned to it."}`,
      );
    }
    s.stats.turnedAway += turnedAway;
  });

  s.cash += nightIncome;
  s.stats.income += nightIncome;
  s.stats.bestNight = Math.max(s.stats.bestNight, nightIncome);
  s.stats.guests += s.lodges.reduce(
    (n, l) => n + (l.last ? l.last.backpackers + l.last.comfort + l.last.group : 0),
    0,
  );
}

function porterMorale(s: GameState, rand: () => number) {
  s.morale += (moraleTarget(s) - s.morale) * 0.12;
  s.morale = clamp(s.morale, 0, 100);
  if (s.morale < 25 && s.porters.length > 0 && rand() < 0.12) {
    const candidates = s.porters.filter((p) => p.phase === "idle" || p.phase === "home");
    if (candidates.length > 0) {
      const p = candidates[Math.floor(rand() * candidates.length)];
      s.porters = s.porters.filter((x) => x !== p);
      log(
        s,
        `${p.name} has found better work and leaves. Low pay and heavy loads make porters go.`,
        "bad",
      );
    }
  }
  if (dayOfSeason(s.day) % 5 === 0) {
    s.hireable = Math.max(s.hireable, Math.floor(1 + s.morale / 30));
  }
  if (s.cash < 0)
    warnOnce(
      s,
      "cash:neg",
      "You're in debt. Wages and supplies still need paying, so cut costs or raise prices.",
    );
  else clearWarn(s, "cash:neg");
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

/** Play out one day and night. Returns a new state. */
export function advanceDay(state: GameState): GameState {
  const s = clone(state);
  const rand = dayRandom(s.seed, s.day);
  const season = seasonOf(s.day);

  if (dayOfSeason(s.day) === 0 && s.day > 0) {
    log(s, `${SEASON_INFO[season].name} begins. ${SEASON_INFO[season].note}`, "info");
  }

  weatherEvents(s, rand);
  dashain(s);
  runPorters(s, rand);
  groupBooking(s, rand);
  s.trekkersToday = trekkers(s, rand);
  night(s, rand, s.trekkersToday);
  payPorters(s);
  porterMorale(s, rand);

  s.day++;
  s.weather = s.forecast[0];
  s.forecast = [s.forecast[1], rollWeather(s.seed, s.day + 2)];
  checkGoals(s);
  return s;
}

export interface AwaySummary {
  days: number;
  income: number;
  spent: number;
  guests: number;
  cashChange: number;
}

/** Play out days that passed while the player was away. */
export function catchUp(
  state: GameState,
  days: number,
): { state: GameState; summary: AwaySummary } {
  let s = state;
  for (let i = 0; i < days; i++) s = advanceDay(s);
  return {
    state: s,
    summary: {
      days,
      income: s.stats.income - state.stats.income,
      spent: s.stats.spent - state.stats.spent,
      guests: s.stats.guests - state.stats.guests,
      cashChange: s.cash - state.cash,
    },
  };
}

/** Days that pass while away: one per `minutesPerDay` real minutes, at most `cap`. */
export function awayDays(msAway: number, minutesPerDay = 5, cap = 10) {
  if (!(msAway > 0)) return 0;
  return Math.min(cap, Math.floor(msAway / 60_000 / minutesPerDay));
}

// ---------------------------------------------------------------- goals

export interface Goal {
  id: string;
  name: string;
  hint: string;
  done: (s: GameState) => boolean;
}

export const GOALS: readonly Goal[] = [
  {
    id: "first-guests",
    name: "Busy kitchen",
    hint: "Host 20 guests.",
    done: (s) => s.stats.guests >= 20,
  },
  {
    id: "menu",
    name: "More than dal bhat",
    hint: "Add chiya and momo to a menu.",
    done: (s) => s.lodges.some((l) => l.kitchen >= 1),
  },
  {
    id: "hot-shower",
    name: "Hot water",
    hint: "Put in a hot shower.",
    done: (s) => s.lodges.some((l) => l.shower >= 1),
  },
  {
    id: "second-lodge",
    name: "Up the trail",
    hint: "Open a second lodge.",
    done: (s) => s.lodges.length >= 2,
  },
  { id: "team", name: "A real team", hint: "Have 4 porters.", done: (s) => s.porters.length >= 4 },
  {
    id: "fair-boss",
    name: "Fair boss",
    hint: "Warm gear for everyone and porter morale above 75.",
    done: (s) => s.policy.gear && s.morale >= 75,
  },
  {
    id: "five-star",
    name: "Trekkers' favourite",
    hint: "Get a lodge to 4.5 stars.",
    done: (s) => s.lodges.some((l) => l.rating >= 4.5),
  },
  {
    id: "full-year",
    name: "Four seasons",
    hint: "Run your lodges for a whole year.",
    done: (s) => s.day >= DAYS_PER_YEAR,
  },
  {
    id: "yak",
    name: "Above the trees",
    hint: `Open a lodge at ${STOPS[3].name}.`,
    done: (s) => s.lodges.length >= 4,
  },
  {
    id: "glacier",
    name: "End of the trail",
    hint: `Open a lodge at ${STOPS[4].name}.`,
    done: (s) => s.lodges.length >= 5,
  },
  {
    id: "half-million",
    name: "Good seasons",
    hint: "Take in Rs 5,00,000 in total.",
    done: (s) => s.stats.income >= 500_000,
  },
  {
    id: "legend",
    name: "Legend of the trail",
    hint: "Host 2,000 guests.",
    done: (s) => s.stats.guests >= 2000,
  },
];

function checkGoals(s: GameState) {
  for (const g of GOALS) {
    if (!s.goals.includes(g.id) && g.done(s)) {
      s.goals.push(g.id);
      log(s, `Goal reached: ${g.name}!`, "good");
    }
  }
}

/** Format rupees the Nepali way: Rs 1,25,000. */
export function rupees(n: number): string {
  const sign = n < 0 ? "-" : "";
  const whole = Math.round(Math.abs(n)).toString();
  if (whole.length <= 3) return `${sign}Rs ${whole}`;
  const last3 = whole.slice(-3);
  const rest = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${sign}Rs ${rest},${last3}`;
}

/** Check a loaded save looks like a game state (light check, not a full schema). */
export function isGameState(x: unknown): x is GameState {
  if (!x || typeof x !== "object") return false;
  const s = x as Partial<GameState>;
  return (
    s.v === 1 &&
    typeof s.day === "number" &&
    typeof s.cash === "number" &&
    Array.isArray(s.lodges) &&
    Array.isArray(s.porters) &&
    s.lodges.length > 0
  );
}
