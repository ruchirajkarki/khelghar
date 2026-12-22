import {
  BOSS_SPECS,
  CONVERSION_SECONDS,
  DEFEAT_CINEMATIC_SECONDS,
  FIXED_DT,
  getLevelDef,
  MAX_RIVALS,
  NEUTRAL_FACTION_ID,
  PLAYER_FACTION_ID,
  RIVAL_PRESETS,
  SHRINE_CAPTURE_SECONDS,
  SHRINE_COOLDOWN_SECONDS,
  SURGE_COOLDOWN,
  SURGE_DURATION,
  WORLD_SCALE,
  WORLD_SIZE,
} from "./levels";
import type {
  BossSpec,
  BotArchetype,
  Faction,
  Formation,
  Landmark,
  LeaderboardEntry,
  MatchConfig,
  MatchState,
  MergePreview,
  PlayerInput,
  Unit,
} from "./types";

const CELL_SIZE = 160;
const BASE_UNIT_RADIUS = 18;
const MAX_ACTIVE_NEUTRALS = 420;
/** Hard ceiling on simulated units, so huge late-game armies stay smooth. */
const MAX_TOTAL_UNITS = 1800;

/** Rivals leave the player alone this long so they can build a first squad. */
export const PLAYER_GRACE_SECONDS = 90;
/** At most this many rivals may hunt the player at the same time. */
const MAX_PLAYER_HUNTERS = 2;
/** Rival damage against the player's legion ramps from this share to full over RAMP seconds. */
const RIVAL_DMG_START = 0.55;
const RIVAL_DMG_RAMP_SECONDS = 240;
/** Damage the player's Commander takes is scaled by this (the Claimer's ward). */
const PLAYER_COMMANDER_WARD = 0.7;
/** Neutral wildlife and bosses hit Commanders for this share (they prey on soldiers, not leaders). */
const NEUTRAL_VS_COMMANDER = 0.5;
/** Commanders are heroes: they hit harder than a soldier of the same level. */
const COMMANDER_DMG_MUL = 1.5;
/** No single hit takes more than this share of a Commander's max HP, so there is always time to retreat. */
const COMMANDER_HIT_CAP = 0.35;

function capCommanderHit(victim: Unit, dmg: number): number {
  return victim.isCommander ? Math.min(dmg, Math.ceil(victim.maxHp * COMMANDER_HIT_CAP)) : dmg;
}

/**
 * Level-gap damage multiplier: a higher level hits lower levels harder and
 * shrugs off their blows, so one Lv 2 beats a crowd of Lv 1s (PRD power rule).
 */
export function levelGapMultiplier(attackerLevel: number, victimLevel: number): number {
  const gap = attackerLevel - victimLevel;
  if (gap >= 0) return Math.min(1.6, 1 + gap * 0.15);
  return Math.max(0.25, 0.7 ** -gap);
}

/** Combined level-gap, early-game ramp and Commander ward multiplier for one hit. */
function damageScale(m: MatchState, attacker: Unit, victim: Unit): number {
  let mul = levelGapMultiplier(attacker.level, victim.level);
  if (attacker.isCommander) mul *= COMMANDER_DMG_MUL;
  if (victim.isCommander && attacker.factionId === NEUTRAL_FACTION_ID) mul *= NEUTRAL_VS_COMMANDER;
  if (victim.factionId === PLAYER_FACTION_ID) {
    const atkFaction = m.factions[attacker.factionId];
    if (atkFaction && !atkFaction.isPlayer && !atkFaction.isNeutral) {
      mul *= rivalDamageRamp(m.elapsed);
    }
    if (victim.isCommander) mul *= PLAYER_COMMANDER_WARD;
  }
  return mul;
}

/** Share of full damage rival bots deal to the player's legion at `elapsed` seconds. */
export function rivalDamageRamp(elapsed: number): number {
  return Math.min(1, RIVAL_DMG_START + (1 - RIVAL_DMG_START) * (elapsed / RIVAL_DMG_RAMP_SECONDS));
}

/** Mulberry32 deterministic PRNG. */
export function nextRng(state: number): [number, number] {
  let t = (state + 0x6d2b79f5) | 0;
  const next = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}

function rand(m: MatchState): number {
  const [v, next] = nextRng(m.rngState);
  m.rngState = next;
  return v;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

/** Dynamic camera zoom formula from PRD Section 4.3. */
export function targetCameraZoom(armySize: number, maxLevel: number): number {
  return Math.max(0.38, 1.0 - Math.sqrt(Math.max(1, armySize)) / 22 - maxLevel * 0.01);
}

/** Compute a unit's max HP (Commanders have 3.0x HP; Bosses use their spec HP). */
export function unitMaxHp(level: number, isCommander: boolean, boss?: BossSpec): number {
  if (boss) return boss.hp;
  const base = getLevelDef(level).hp;
  return isCommander ? Math.round(base * 3.0) : base;
}

/** Compute a unit's collision radius from its level scale. */
export function unitRadius(level: number, isCommander: boolean, boss?: BossSpec): number {
  const scale = boss ? boss.scale : getLevelDef(level).scale * (isCommander ? 1.12 : 1.0);
  return Math.round(BASE_UNIT_RADIUS * Math.min(2.6, 0.72 + scale * 0.42));
}

function makeUnit(
  m: MatchState,
  factionId: string,
  level: number,
  x: number,
  y: number,
  opts: { isCommander?: boolean; boss?: BossSpec } = {},
): Unit {
  const isCommander = opts.isCommander ?? false;
  const boss = opts.boss;
  const maxHp = unitMaxHp(level, isCommander, boss);
  return {
    id: m.nextUnitId++,
    factionId,
    level,
    isCommander,
    bossId: boss ? boss.id : null,
    x: clamp(x, 80, WORLD_SIZE - 80),
    y: clamp(y, 80, WORLD_SIZE - 80),
    vx: 0,
    vy: 0,
    facing: 1,
    radius: unitRadius(level, isCommander, boss),
    hp: maxHp,
    maxHp,
    state: "IDLE",
    attackCooldown: 0,
    attackSwingTimer: 0,
    conversionTimer: 0,
    pendingFactionId: null,
    conversionCount: 0,
    outOfCombatTimer: 5,
    hurtTimer: 0,
    hitCounter: 0,
    reviveTimer: 10,
  };
}

export const DEFAULT_CONFIG: MatchConfig = {
  mode: "conquest",
  rivalCount: 24,
  mergeCost: 3,
  timeLimitSec: 600,
};

/** Most respawns ("Rise again") a player gets in one match. */
export const MAX_PLAYER_RESPAWNS = 2;
/** Followers granted when you claim the bounty-marked leader's Commander. */
const BOUNTY_REWARD = 5;
/** Streak milestones that fire a "streak" event (and a big popup). */
const STREAK_MILESTONES = [5, 10, 20, 30, 50, 75, 100];

/** Starting followers every Commander (you and every rival) marches in with. */
const STARTING_THRALLS = 3;
/** Replacement rivals keep arriving until this point of a conquest match. */
const RIVAL_REINFORCE_UNTIL = 360;

function makeLandmark(
  id: number,
  kind: Landmark["kind"],
  spriteKey: string,
  x: number,
  y: number,
  radius: number,
  extra: Partial<Landmark> = {},
): Landmark {
  return {
    id,
    kind,
    spriteKey,
    x,
    y,
    radius,
    solid: kind === "battle-pillar",
    shrineCooldown: 0,
    shrineCaptureFaction: null,
    shrineCaptureProgress: 0,
    spawnTimer: 0,
    campLevel: 0,
    ...extra,
  };
}

/** Archetype mix for rivals: mostly scavengers and aggressors, a few opportunists and apexes. */
const ARCHETYPE_CYCLE: BotArchetype[] = [
  "scavenger",
  "aggressor",
  "scavenger",
  "opportunist",
  "aggressor",
  "scavenger",
  "apex",
  "aggressor",
  "opportunist",
  "scavenger",
];

/**
 * Add a rival faction with a Commander and a starting warband. Late arrivals
 * come in stronger so they are not free kills for whoever is already big.
 */
function addRival(m: MatchState, index: number, x: number, y: number, power = 0): Faction {
  const preset = RIVAL_PRESETS[index % RIVAL_PRESETS.length];
  const generation = Math.floor(index / RIVAL_PRESETS.length);
  const archetype = ARCHETYPE_CYCLE[index % ARCHETYPE_CYCLE.length];
  const id = `bot_${String(index + 1).padStart(2, "0")}`;
  const f: Faction = {
    id,
    name: generation > 0 ? `${preset.name} ${"I".repeat(generation + 1)}` : preset.name,
    isPlayer: false,
    isNeutral: false,
    colorHex: preset.colorHex,
    colorCss: preset.colorCss,
    commanderSprite: preset.sprite,
    archetype,
    alive: true,
    eliminatedBy: null,
    formation: archetype === "aggressor" ? "crescent" : "swarm",
    autoMerge: true,
    surgeTimer: 0,
    surgeCooldown: 0,
    aiIntent: "SCAVENGE",
    aiTargetX: x,
    aiTargetY: y,
    aiTimer: rand(m) * 0.25,
    aiPreyId: null,
    unitsAssimilated: 0,
    commandersDefeated: 0,
    claimStreak: 0,
    streakTimer: 0,
    peakArmySize: 1,
    highestLevel: 1,
  };
  m.factions[id] = f;
  m.factionOrder.push(id);

  const followerLevel = Math.min(8, 1 + Math.floor(power / 2));
  const followers = STARTING_THRALLS + (archetype === "apex" ? 2 : 0) + Math.min(10, power * 2);
  m.units.push(makeUnit(m, id, followerLevel, x, y, { isCommander: true }));
  for (let i = 0; i < followers; i++) {
    const a = rand(m) * Math.PI * 2;
    const d = 40 + rand(m) * 60;
    m.units.push(makeUnit(m, id, followerLevel, x + Math.cos(a) * d, y + Math.sin(a) * d));
  }
  f.peakArmySize = followers + 1;
  f.highestLevel = followerLevel;
  return f;
}

/** Spawn a pack of neutral wildlings around a camp. */
function musterCamp(m: MatchState, lm: Landmark): void {
  const size = 5 + Math.floor(rand(m) * 4);
  for (let i = 0; i < size; i++) {
    const a = (i / size) * Math.PI * 2 + rand(m) * 0.6;
    const d = 50 + rand(m) * 90;
    const lvl = Math.max(1, lm.campLevel + (rand(m) < 0.25 ? 1 : 0) - (rand(m) < 0.3 ? 1 : 0));
    m.units.push(
      makeUnit(m, NEUTRAL_FACTION_ID, lvl, lm.x + Math.cos(a) * d, lm.y + Math.sin(a) * d),
    );
  }
}

/** Create a brand-new living open-arena match (9600x9600, up to 40 rival Commanders). */
export function createMatch(seed: number, partialConfig: Partial<MatchConfig> = {}): MatchState {
  const config: MatchConfig = { ...DEFAULT_CONFIG, ...partialConfig };
  const rivalCount = clamp(Math.round(config.rivalCount), 2, MAX_RIVALS);
  const S = WORLD_SCALE;

  const m: MatchState = {
    seed,
    rngState: seed | 0 || 202604,
    config: { ...config, rivalCount },
    worldSize: WORLD_SIZE,
    phase: "playing",
    elapsed: 0,
    defeatCinematicTimer: 0,
    killerFactionId: null,
    factions: {},
    factionOrder: [],
    units: [],
    landmarks: [],
    nextUnitId: 1,
    neutralSpawnTimer: 3.0,
    rivalSpawnTimer: 20,

    bountyFactionId: null,
    playerRespawns: 0,
    playerSafeUntil: PLAYER_GRACE_SECONDS,
    events: [],
  };

  // Neutral faction
  m.factions[NEUTRAL_FACTION_ID] = {
    id: NEUTRAL_FACTION_ID,
    name: "Wilds",
    isPlayer: false,
    isNeutral: true,
    colorHex: 0xe5e7eb,
    colorCss: "#e5e7eb",
    commanderSprite: "cmd_01",
    archetype: null,
    alive: true,
    eliminatedBy: null,
    formation: "swarm",
    autoMerge: true,
    surgeTimer: 0,
    surgeCooldown: 0,
    aiIntent: "SCAVENGE",
    aiTargetX: WORLD_SIZE / 2,
    aiTargetY: WORLD_SIZE / 2,
    aiTimer: 0,
    aiPreyId: null,
    unitsAssimilated: 0,
    commandersDefeated: 0,
    claimStreak: 0,
    streakTimer: 0,
    peakArmySize: 0,
    highestLevel: 1,
  };

  // Player faction: starts in the outer Forgotten Fields with a tiny warband
  const playerAngle = rand(m) * Math.PI * 2;
  const spawnRing = WORLD_SIZE * 0.36;
  const px = WORLD_SIZE / 2 + Math.cos(playerAngle) * spawnRing;
  const py = WORLD_SIZE / 2 + Math.sin(playerAngle) * spawnRing;

  m.factions[PLAYER_FACTION_ID] = {
    id: PLAYER_FACTION_ID,
    name: "You",
    isPlayer: true,
    isNeutral: false,
    colorHex: 0x22d3ee,
    colorCss: "#22d3ee",
    commanderSprite: "cmd_01",
    archetype: null,
    alive: true,
    eliminatedBy: null,
    formation: "swarm",
    autoMerge: true,
    surgeTimer: 0,
    surgeCooldown: 0,
    aiIntent: "SCAVENGE",
    aiTargetX: px,
    aiTargetY: py,
    aiTimer: 0,
    aiPreyId: null,
    unitsAssimilated: 0,
    commandersDefeated: 0,
    claimStreak: 0,
    streakTimer: 0,
    peakArmySize: 1 + STARTING_THRALLS,
    highestLevel: 1,
  };
  m.factionOrder.push(PLAYER_FACTION_ID);
  m.units.push(makeUnit(m, PLAYER_FACTION_ID, 1, px, py, { isCommander: true }));
  for (let i = 0; i < STARTING_THRALLS; i++) {
    const a = (i / STARTING_THRALLS) * Math.PI * 2;
    m.units.push(makeUnit(m, PLAYER_FACTION_ID, 1, px + Math.cos(a) * 50, py + Math.sin(a) * 50));
  }

  // Immediate nearby Lv 1 neutral targets so the player can snowball right away
  for (let i = 0; i < 12; i++) {
    const a = playerAngle + (i / 12) * Math.PI * 2;
    const d = 200 + rand(m) * 320;
    m.units.push(makeUnit(m, NEUTRAL_FACTION_ID, 1, px + Math.cos(a) * d, py + Math.sin(a) * d));
  }

  // Rival Commanders spread over three rings, leaving an arc clear around the player
  for (let i = 0; i < rivalCount; i++) {
    const arcSpan = Math.PI * 1.7;
    const angle = playerAngle + Math.PI * 0.15 + ((i + 0.5) / rivalCount) * arcSpan;
    const ring = i % 3;
    const r = WORLD_SIZE * (ring === 0 ? 0.4 : ring === 1 ? 0.3 : 0.2) + rand(m) * 300;
    addRival(m, i, WORLD_SIZE / 2 + Math.cos(angle) * r, WORLD_SIZE / 2 + Math.sin(angle) * r);
  }

  // Arena landmarks
  let nextLmId = 1;
  const cx = WORLD_SIZE / 2;
  const cy = WORLD_SIZE / 2;
  const polar = (a: number, r: number): [number, number] => [
    cx + Math.cos(a) * r,
    cy + Math.sin(a) * r,
  ];

  // Ascend Shrines: 2 in the Courtyard, 6 spread through the wilds
  const shrinePositions: [number, number][] = [
    [cx - 340 * S, cy - 220 * S],
    [cx + 340 * S, cy + 220 * S],
    ...Array.from({ length: 6 }, (_, i) => polar((i / 6) * Math.PI * 2 + 0.5, 1900 * S)),
  ];
  for (const [sx, sy] of shrinePositions) {
    m.landmarks.push(makeLandmark(nextLmId++, "ascend-shrine", "prop_01", sx, sy, 86));
  }

  // Cracked Battle Pillars (solid obstacles for kiting) on three rings
  for (let i = 0; i < 36; i++) {
    const ring = i % 3;
    const a = (i / 36) * Math.PI * 2 + 0.2 + ring * 0.07;
    const r = (ring === 0 ? 780 : ring === 1 ? 1480 : 2050) * S;
    const [x, y] = polar(a, r);
    m.landmarks.push(makeLandmark(nextLmId++, "battle-pillar", "prop_02", x, y, 46));
  }

  // Bone Piles (periodically spawn lone neutrals)
  for (let i = 0; i < 16; i++) {
    const [x, y] = polar((i / 16) * Math.PI * 2 + 0.4, (1120 + (i % 2) * 520) * S);
    m.landmarks.push(
      makeLandmark(nextLmId++, "bone-pile", "prop_03", x, y, 42, {
        spawnTimer: 6 + rand(m) * 8,
      }),
    );
  }

  // Ancient Ruin Arches (compass landmarks)
  for (let i = 0; i < 8; i++) {
    const [x, y] = polar((i / 8) * Math.PI * 2, (i % 2 === 0 ? 960 : 1700) * S);
    m.landmarks.push(makeLandmark(nextLmId++, "ruin-arch", "prop_04", x, y, 74));
  }

  // Dead Gnarled Trees
  for (let i = 0; i < 36; i++) {
    const [x, y] = polar((i / 36) * Math.PI * 2 + rand(m) * 0.12, (1500 + rand(m) * 700) * S);
    m.landmarks.push(makeLandmark(nextLmId++, "dead-tree", "prop_05", x, y, 48));
  }

  // Neutral warband camps: the main way armies snowball. They re-muster when cleared.
  const campRings: { count: number; r: number; level: number }[] = [
    { count: 14, r: 2050 * S, level: 1 },
    { count: 12, r: 1500 * S, level: 2 },
    { count: 8, r: 1050 * S, level: 4 },
    { count: 4, r: 520 * S, level: 6 },
  ];
  for (const ring of campRings) {
    for (let i = 0; i < ring.count; i++) {
      const [x, y] = polar(
        (i / ring.count) * Math.PI * 2 + rand(m) * 0.25 + ring.level * 0.3,
        ring.r + (rand(m) - 0.5) * 260,
      );
      const lm = makeLandmark(nextLmId++, "camp", "prop_camp", x, y, 60, {
        campLevel: ring.level,
        spawnTimer: 40 + rand(m) * 20,
      });
      m.landmarks.push(lm);
      musterCamp(m, lm);
    }
  }

  // Lone neutral roamers: outer Forgotten Fields Lv 1-2, Courtyard Lv 3-8
  for (let i = 0; i < 160; i++) {
    const [x, y] = polar(rand(m) * Math.PI * 2, (1050 + rand(m) * 1150) * S);
    m.units.push(makeUnit(m, NEUTRAL_FACTION_ID, rand(m) < 0.72 ? 1 : 2, x, y));
  }
  for (let i = 0; i < 50; i++) {
    const [x, y] = polar(rand(m) * Math.PI * 2, (160 + rand(m) * 760) * S);
    m.units.push(makeUnit(m, NEUTRAL_FACTION_ID, 3 + Math.floor(rand(m) * 5), x, y));
  }

  // Neutral Arena Mini-Bosses (lesser bosses repeat in the outer quadrants)
  const bossSpots: [number, number, number][] = [
    [0, cx - 980 * S, cy - 820 * S],
    [1, cx + 980 * S, cy - 760 * S],
    [2, cx - 720 * S, cy + 780 * S],
    [3, cx + 680 * S, cy + 640 * S],
    [4, cx, cy],
    ...Array.from({ length: 4 }, (_, i): [number, number, number] => {
      const [x, y] = polar((i / 4) * Math.PI * 2 + Math.PI / 4, 1750 * S);
      return [i % 2, x, y];
    }),
  ];
  for (const [specIdx, bx, by] of bossSpots) {
    const spec = BOSS_SPECS[specIdx];
    m.units.push(makeUnit(m, NEUTRAL_FACTION_ID, spec.level, bx, by, { boss: spec }));
  }

  // Keep the player's starting area safe: mirror any boss, tough roamer or
  // tough camp that landed near the spawn to the far side of the arena.
  const safeR2 = 1300 * 1300;
  for (const u of m.units) {
    if (u.factionId !== NEUTRAL_FACTION_ID || (!u.bossId && u.level <= 2)) continue;
    if (distSq(u.x, u.y, px, py) < safeR2) {
      u.x = clamp(2 * cx - u.x, 80, WORLD_SIZE - 80);
      u.y = clamp(2 * cy - u.y, 80, WORLD_SIZE - 80);
    }
  }
  for (const lm of m.landmarks) {
    if (lm.kind === "camp" && lm.campLevel > 2 && distSq(lm.x, lm.y, px, py) < safeR2) {
      lm.x = 2 * cx - lm.x;
      lm.y = 2 * cy - lm.y;
    }
  }

  return m;
}

/**
 * Spatial grid for fast neighbour lookups. One grid is kept and refilled each
 * step: allocating its cells 20 times a second made the garbage collector stall
 * the browser mid-fight.
 */
class SpatialGrid {
  private readonly side = Math.ceil(WORLD_SIZE / CELL_SIZE);
  private readonly cells: Unit[][] = Array.from({ length: this.side * this.side }, () => []);
  private readonly used: Unit[][] = [];

  private cell(v: number): number {
    return clamp(Math.floor(v / CELL_SIZE), 0, this.side - 1);
  }

  clear(): void {
    for (const list of this.used) list.length = 0;
    this.used.length = 0;
  }

  insert(u: Unit): void {
    const list = this.cells[this.cell(u.x) * this.side + this.cell(u.y)];
    if (list.length === 0) this.used.push(list);
    list.push(u);
  }

  query(x: number, y: number, radius: number, out: Unit[]): Unit[] {
    out.length = 0;
    const minCx = this.cell(x - radius);
    const maxCx = this.cell(x + radius);
    const minCy = this.cell(y - radius);
    const maxCy = this.cell(y + radius);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const list = this.cells[cx * this.side + cy];
        for (let i = 0; i < list.length; i++) out.push(list[i]);
      }
    }
    return out;
  }
}

/** Scratch space reused by every step (a step never runs inside another). */
const grid = new SpatialGrid();
const neighbors: Unit[] = [];
const hazards: Unit[] = [];

/** How fast a unit can walk right now: level, surge, claim streak and rank. */
function unitMoveSpeed(u: Unit, faction: Faction | undefined): number {
  const surge = faction && faction.surgeTimer > 0 ? 1.45 : 1.0;
  const momentum =
    faction && faction.streakTimer > 0 ? 1 + Math.min(0.25, faction.claimStreak * 0.015) : 1;
  return getLevelDef(u.level).moveSpeed * surge * momentum * (u.isCommander ? 1.12 : 1.0);
}

/** Share of the gap to the wanted velocity that is closed in `dt` seconds. */
function acceleration(isCommander: boolean, dt: number): number {
  return 1 - Math.exp(-dt * (isCommander ? 20 : 11));
}

/** Push a point out of the solid pillars. */
function resolveSolids(p: { x: number; y: number }, radius: number, solids: Landmark[]): void {
  for (let k = 0; k < solids.length; k++) {
    const lm = solids[k];
    const minD = radius + lm.radius;
    const dx = p.x - lm.x;
    const dy = p.y - lm.y;
    const d2 = dx * dx + dy * dy;
    if (d2 > 0.001 && d2 < minD * minD) {
      const d = Math.sqrt(d2);
      p.x = lm.x + (dx / d) * minD;
      p.y = lm.y + (dy / d) * minD;
    }
  }
}

/**
 * Where the player's Commander will stand after the next step with this input,
 * leaving out shoving by enemies. The view draws the Commander moving toward
 * this point, so steering shows at once instead of a step later.
 */
export function predictCommander(
  m: MatchState,
  cmd: Unit,
  input: PlayerInput,
  dt = FIXED_DT,
): { x: number; y: number } {
  const mag = Math.hypot(input.moveX, input.moveY);
  const speed = mag > 0.05 ? unitMoveSpeed(cmd, m.factions[cmd.factionId]) / Math.max(1, mag) : 0;
  const accel = acceleration(true, dt);
  const p = {
    x: clamp(cmd.x + (cmd.vx + (input.moveX * speed - cmd.vx) * accel) * dt, 70, WORLD_SIZE - 70),
    y: clamp(cmd.y + (cmd.vy + (input.moveY * speed - cmd.vy) * accel) * dt, 70, WORLD_SIZE - 70),
  };
  resolveSolids(
    p,
    cmd.radius,
    m.landmarks.filter((lm) => lm.solid),
  );
  return p;
}

/** Find the next mergeable group for a faction (lowest level first). */
export function getMergePreview(m: MatchState, factionId: string): MergePreview | null {
  const counts = new Map<number, number>();
  for (const u of m.units) {
    if (
      u.factionId === factionId &&
      !u.isCommander &&
      !u.bossId &&
      u.state !== "CONVERTING" &&
      u.level < 30
    ) {
      counts.set(u.level, (counts.get(u.level) ?? 0) + 1);
    }
  }
  const req = m.config.mergeCost;
  for (let lvl = 1; lvl < 30; lvl++) {
    const c = counts.get(lvl) ?? 0;
    if (c >= req) {
      return { fromLevel: lvl, toLevel: lvl + 1, count: c, required: req };
    }
  }
  return null;
}

/**
 * Fuse `mergeCost` (3 or 5) identical non-commander units of the lowest eligible
 * level into 1 unit of Level N+1. Returns true if a merge occurred.
 */
export function performMerge(m: MatchState, factionId: string, mergeAll = false): boolean {
  let didAny = false;
  let safety = 0;
  while (safety < 20) {
    safety++;
    const preview = getMergePreview(m, factionId);
    if (!preview) break;

    const candidates: Unit[] = [];
    for (const u of m.units) {
      if (
        u.factionId === factionId &&
        !u.isCommander &&
        !u.bossId &&
        u.state !== "CONVERTING" &&
        u.level === preview.fromLevel
      ) {
        candidates.push(u);
        if (candidates.length === preview.required) break;
      }
    }
    if (candidates.length < preview.required) break;

    // Average position for the ascended unit
    let ax = 0;
    let ay = 0;
    const removeIds = new Set<number>();
    for (const c of candidates) {
      ax += c.x;
      ay += c.y;
      removeIds.add(c.id);
    }
    ax /= candidates.length;
    ay /= candidates.length;

    m.units = m.units.filter((u) => !removeIds.has(u.id));
    const upgraded = makeUnit(m, factionId, preview.toLevel, ax, ay);
    m.units.push(upgraded);
    syncCommanderLevel(m, factionId);
    m.events.push({
      type: "merge",
      x: ax,
      y: ay,
      fromLevel: preview.fromLevel,
      toLevel: preview.toLevel,
      factionId,
    });
    didAny = true;
    if (!mergeAll) break;
  }
  return didAny;
}

/** Auto-merge keeps at least this many followers so armies stay a crowd, not one elite. */
export const AUTO_MERGE_KEEP = 15;
/** The crowd floor rises over the match so late-game armies swell into real hordes. */
export function autoMergeKeep(elapsed: number): number {
  return Math.min(50, AUTO_MERGE_KEEP + Math.floor(elapsed / 15));
}
/** Above this many followers auto-merge always fuses, to keep the arena fast. */
const ARMY_SOFT_CAP = 90;

/**
 * Auto-merge with a crowd floor: fuse the lowest eligible triple only while
 * the army stays at least AUTO_MERGE_KEEP strong (or is over the soft cap).
 */
export function autoMerge(m: MatchState, factionId: string): boolean {
  let followers = 0;
  for (const u of m.units) {
    if (u.factionId === factionId && !u.isCommander && u.state !== "CONVERTING") followers++;
  }
  const shrink = m.config.mergeCost - 1;
  const keep = autoMergeKeep(m.elapsed);
  let did = false;
  for (let i = 0; i < 20; i++) {
    if (followers - shrink < keep && followers <= ARMY_SOFT_CAP) break;
    if (!performMerge(m, factionId, false)) break;
    followers -= shrink;
    did = true;
  }
  return did;
}

/** Keep a faction's Commander scaled to match its highest unit level. */
function syncCommanderLevel(m: MatchState, factionId: string): void {
  const faction = m.factions[factionId];
  if (!faction?.alive || faction.isNeutral) return;
  let maxLvl = 1;
  let cmd: Unit | null = null;
  let count = 0;
  for (const u of m.units) {
    if (u.factionId !== factionId) continue;
    count++;
    if (u.level > maxLvl) maxLvl = u.level;
    if (u.isCommander) cmd = u;
  }
  faction.peakArmySize = Math.max(faction.peakArmySize, count);
  faction.highestLevel = Math.max(faction.highestLevel, maxLvl);

  if (cmd && cmd.level < maxLvl) {
    const ratio = cmd.maxHp > 0 ? cmd.hp / cmd.maxHp : 1;
    cmd.level = maxLvl;
    cmd.maxHp = unitMaxHp(maxLvl, true);
    cmd.hp = Math.max(1, Math.round(cmd.maxHp * Math.max(ratio, 0.75)));
    cmd.radius = unitRadius(maxLvl, true);
  }
}

export function triggerChargeSurge(m: MatchState, factionId: string): boolean {
  const f = m.factions[factionId];
  if (!f?.alive || f.surgeCooldown > 0) return false;
  f.surgeTimer = SURGE_DURATION;
  f.surgeCooldown = SURGE_COOLDOWN;
  const cmd = m.units.find((u) => u.factionId === factionId && u.isCommander);
  if (cmd) {
    m.events.push({ type: "surge", x: cmd.x, y: cmd.y, factionId });
  }
  return true;
}

export function cycleFormation(m: MatchState, factionId: string): Formation {
  const f = m.factions[factionId];
  if (!f) return "swarm";
  const order: Formation[] = ["swarm", "guard", "crescent"];
  f.formation = order[(order.indexOf(f.formation) + 1) % order.length];
  return f.formation;
}

export function toggleAutoMerge(m: MatchState, factionId: string): boolean {
  const f = m.factions[factionId];
  if (!f) return false;
  f.autoMerge = !f.autoMerge;
  return f.autoMerge;
}

/** Total Legion Power Score for a faction. */
export function computeLegionPower(m: MatchState, factionId: string): number {
  let score = 0;
  for (const u of m.units) {
    if (u.factionId !== factionId || u.state === "CONVERTING") continue;
    const p = getLevelDef(u.level).powerValue;
    score += u.isCommander ? Math.round(p * 1.8) : p;
  }
  return score;
}

export function getLeaderboard(m: MatchState): LeaderboardEntry[] {
  const counts = new Map<string, number>();
  const maxLvls = new Map<string, number>();
  const powers = new Map<string, number>();
  for (const u of m.units) {
    if (u.factionId === NEUTRAL_FACTION_ID || u.state === "CONVERTING") continue;
    counts.set(u.factionId, (counts.get(u.factionId) ?? 0) + 1);
    maxLvls.set(u.factionId, Math.max(maxLvls.get(u.factionId) ?? 1, u.level));
    const p = getLevelDef(u.level).powerValue;
    powers.set(
      u.factionId,
      (powers.get(u.factionId) ?? 0) + (u.isCommander ? Math.round(p * 1.8) : p),
    );
  }

  return m.factionOrder
    .map((id) => {
      const f = m.factions[id];
      return {
        factionId: id,
        name: f.name,
        isPlayer: f.isPlayer,
        colorCss: f.colorCss,
        colorHex: f.colorHex,
        unitCount: counts.get(id) ?? 0,
        maxLevel: maxLvls.get(id) ?? f.highestLevel,
        powerScore: powers.get(id) ?? 0,
        alive: f.alive,
      };
    })
    .sort((a, b) => Number(b.alive) - Number(a.alive) || b.powerScore - a.powerScore);
}

/** Handle exact Assimilation rules when a unit's HP reaches 0. */
function handleUnitDeath(m: MatchState, victim: Unit, killer: Unit): void {
  const killerFaction = m.factions[killer.factionId];
  const victimFaction = m.factions[victim.factionId];
  if (!killerFaction) return;

  // 1. Neutral Mini-Boss death: spawn 3x rewardLevel converted units for killer
  if (victim.bossId) {
    const spec = BOSS_SPECS.find((b) => b.id === victim.bossId);
    if (spec) {
      for (let i = 0; i < spec.rewardCount; i++) {
        const a = (i / spec.rewardCount) * Math.PI * 2;
        m.units.push(
          makeUnit(
            m,
            killer.factionId,
            spec.rewardLevel,
            victim.x + Math.cos(a) * 44,
            victim.y + Math.sin(a) * 44,
          ),
        );
      }
      killerFaction.unitsAssimilated += spec.rewardCount;
      syncCommanderLevel(m, killer.factionId);
      m.events.push({
        type: "boss-killed",
        x: victim.x,
        y: victim.y,
        bossName: spec.name,
        killerName: killerFaction.name,
        rewardLevel: spec.rewardLevel,
      });
    }
    victim.hp = -9999; // mark for removal
    return;
  }

  // 2. Commander Death: entire surviving army immediately flips to killer!
  if (victim.isCommander) {
    let absorbed = 0;
    for (const u of m.units) {
      if (u.factionId === victim.factionId && u.id !== victim.id) {
        u.factionId = killer.factionId;
        u.state = "IDLE";
        u.pendingFactionId = null;
        u.conversionTimer = 0;
        u.hp = Math.max(u.hp, Math.round(u.maxHp * 0.5));
        absorbed++;
      }
    }
    if (victimFaction) {
      victimFaction.alive = false;
      victimFaction.eliminatedBy = killer.factionId;
    }
    killerFaction.commandersDefeated += 1;
    killerFaction.unitsAssimilated += absorbed;
    if (victim.factionId === m.bountyFactionId && victimFaction) {
      const rewardLevel = Math.max(1, Math.min(29, victimFaction.highestLevel - 1));
      for (let i = 0; i < BOUNTY_REWARD; i++) {
        const a = (i / BOUNTY_REWARD) * Math.PI * 2;
        const bx = victim.x + Math.cos(a) * 50;
        const by = victim.y + Math.sin(a) * 50;
        m.units.push(makeUnit(m, killer.factionId, rewardLevel, bx, by));
      }
      killerFaction.unitsAssimilated += BOUNTY_REWARD;
      m.bountyFactionId = null;
      m.events.push({
        type: "bounty",
        x: victim.x,
        y: victim.y,
        killerName: killerFaction.name,
        victimName: victimFaction.name,
        reward: BOUNTY_REWARD,
      });
    }
    syncCommanderLevel(m, killer.factionId);

    m.events.push({
      type: "commander-killed",
      x: victim.x,
      y: victim.y,
      victimName: victimFaction?.name ?? "Commander",
      killerName: killerFaction.name,
      killerColor: killerFaction.colorHex,
      absorbedCount: absorbed,
    });
    victim.hp = -9999; // remove dead commander

    if (victim.factionId === PLAYER_FACTION_ID) {
      m.phase = "defeat-cinematic";
      m.defeatCinematicTimer = DEFEAT_CINEMATIC_SECONDS;
      m.killerFactionId = killer.factionId;
    } else {
      const aliveRivals = m.factionOrder.filter(
        (id) => id !== PLAYER_FACTION_ID && m.factions[id].alive,
      ).length;
      if (aliveRivals === 0 && m.factions[PLAYER_FACTION_ID].alive) {
        m.phase = "victory";
      }
    }
    return;
  }

  // 3. Regular Unit Assimilation: 0.6s kneel/flash, then rises in killer's faction
  if (killer.factionId === NEUTRAL_FACTION_ID) {
    // Neutrals can kill units without recruiting them into a player army
    victim.hp = -9999;
    return;
  }
  victim.state = "CONVERTING";
  victim.conversionTimer = CONVERSION_SECONDS;
  victim.pendingFactionId = killer.factionId;
  victim.hp = 1;
  m.events.push({
    type: "convert-start",
    unitId: victim.id,
    x: victim.x,
    y: victim.y,
    color: killerFaction.colorHex,
  });
}

/** Update Rival Bot AI utility state machine (runs every 0.25s per bot). */
function updateBotAI(
  m: MatchState,
  faction: Faction,
  commander: Unit,
  factionPowers: Map<string, number>,
  commanders: Map<string, Unit>,
): void {
  // Bots merge at a natural cadence (not instantly before 12s) so early fights stay fair
  if (faction.autoMerge && m.elapsed > 12 && autoMerge(m, faction.id)) {
    faction.aiIntent = "MERGE";
  }

  const myPower = factionPowers.get(faction.id) ?? 10;

  // 0. Wounded Commander: break off and recover before doing anything else
  if (commander.hp < commander.maxHp * 0.4) {
    let ex = 0;
    let ey = 0;
    let found = false;
    let bestD2 = 420 * 420;
    for (const u of m.units) {
      if (u.factionId === faction.id || u.hp <= 0 || u.state === "CONVERTING") continue;
      const d2 = distSq(commander.x, commander.y, u.x, u.y);
      if (d2 < bestD2) {
        bestD2 = d2;
        ex = u.x;
        ey = u.y;
        found = true;
      }
    }
    faction.aiIntent = "FLEE";
    faction.aiPreyId = null;
    faction.formation = "guard";
    if (found) {
      const dx = commander.x - ex;
      const dy = commander.y - ey;
      const len = Math.max(1, Math.hypot(dx, dy));
      faction.aiTargetX = clamp(commander.x + (dx / len) * 360, 140, WORLD_SIZE - 140);
      faction.aiTargetY = clamp(commander.y + (dy / len) * 360, 140, WORLD_SIZE - 140);
    } else {
      faction.aiTargetX = commander.x;
      faction.aiTargetY = commander.y;
    }
    return;
  }

  // Evaluate nearest threat & nearest prey among rival commanders
  let nearestThreat: Unit | null = null;
  let nearestThreatD2 = 750 * 750;
  let bestPrey: Unit | null = null;
  let bestPreyD2 = 950 * 950;
  let ambushTarget: Unit | null = null;

  // Only a couple of rivals may chase the player at once, so you never get dog-piled.
  let playerHunters = 0;
  for (const id of m.factionOrder) {
    const f = m.factions[id];
    if (id !== faction.id && f.alive && !f.isPlayer && f.aiPreyId === PLAYER_FACTION_ID) {
      playerHunters++;
    }
  }
  const alreadyHuntingPlayer = faction.aiPreyId === PLAYER_FACTION_ID;
  const mayTargetPlayer =
    m.elapsed >= m.playerSafeUntil && (alreadyHuntingPlayer || playerHunters < MAX_PLAYER_HUNTERS);
  faction.aiPreyId = null;

  for (const [otherId, otherCmd] of commanders.entries()) {
    if (otherId === faction.id) continue;
    const otherPower = factionPowers.get(otherId) ?? 10;
    const d2 = distSq(commander.x, commander.y, otherCmd.x, otherCmd.y);

    // Bots always avoid a stronger player, but only pick on the player when allowed
    if (otherPower > myPower * 1.25 && d2 < nearestThreatD2) {
      nearestThreatD2 = d2;
      nearestThreat = otherCmd;
      continue;
    }
    const isPlayer = otherId === PLAYER_FACTION_ID;
    if (isPlayer && !mayTargetPlayer) continue;
    const preyRatio = isPlayer ? 0.6 : 0.72;
    if (otherPower < myPower * preyRatio && d2 < bestPreyD2) {
      bestPreyD2 = d2;
      bestPrey = otherCmd;
    }

    if (
      faction.archetype === "opportunist" &&
      d2 < 680 * 680 &&
      otherCmd.hp < otherCmd.maxHp * 0.4
    ) {
      ambushTarget = otherCmd;
    }
  }

  // 1. FLEE from much stronger army
  if (nearestThreat) {
    faction.aiIntent = "FLEE";
    const dx = commander.x - nearestThreat.x;
    const dy = commander.y - nearestThreat.y;
    const len = Math.max(1, Math.hypot(dx, dy));
    faction.aiTargetX = clamp(commander.x + (dx / len) * 420, 140, WORLD_SIZE - 140);
    faction.aiTargetY = clamp(commander.y + (dy / len) * 420, 140, WORLD_SIZE - 140);
    faction.formation = "guard";
    if (faction.surgeCooldown <= 0 && nearestThreatD2 < 360 * 360) {
      triggerChargeSurge(m, faction.id);
    }
    return;
  }

  // 2. AMBUSH weakened rival commander
  if (ambushTarget) {
    faction.aiIntent = "AMBUSH";
    faction.aiPreyId = ambushTarget.factionId;
    faction.aiTargetX = ambushTarget.x;
    faction.aiTargetY = ambushTarget.y;
    faction.formation = "crescent";
    if (faction.surgeCooldown <= 0) triggerChargeSurge(m, faction.id);
    return;
  }

  // 3. HUNT weaker rival army (especially aggressors & apex)
  if (
    bestPrey &&
    (faction.archetype === "aggressor" || faction.archetype === "apex" || myPower >= 120)
  ) {
    faction.aiIntent = "HUNT";
    faction.aiPreyId = bestPrey.factionId;
    faction.aiTargetX = bestPrey.x;
    faction.aiTargetY = bestPrey.y;
    faction.formation = "crescent";
    if (faction.surgeCooldown <= 0 && bestPreyD2 < 440 * 440) {
      triggerChargeSurge(m, faction.id);
    }
    return;
  }

  // 4. SCAVENGE nearest safe neutral or ready Ascend Shrine
  faction.aiIntent = "SCAVENGE";
  faction.formation = "swarm";

  // Check ready shrine within 650px
  for (const lm of m.landmarks) {
    if (lm.kind === "ascend-shrine" && lm.shrineCooldown <= 0) {
      if (distSq(commander.x, commander.y, lm.x, lm.y) < 650 * 650) {
        faction.aiTargetX = lm.x;
        faction.aiTargetY = lm.y;
        return;
      }
    }
  }

  // Nearest beatable neutral (and, early on, not one next to the player's spawn)
  const playerCmd = commanders.get(PLAYER_FACTION_ID);
  const avoidPlayer = playerCmd && m.elapsed < m.playerSafeUntil;
  let bestNeutral: Unit | null = null;
  let bestND2 = 1300 * 1300;
  for (const u of m.units) {
    if (u.factionId !== NEUTRAL_FACTION_ID || u.state === "CONVERTING") continue;
    const uPower = getLevelDef(u.level).powerValue * (u.bossId ? 6 : 1);
    if (uPower > myPower * 0.9) continue;
    if (u.level > commander.level + 1) continue;

    if (avoidPlayer && distSq(u.x, u.y, playerCmd.x, playerCmd.y) < 520 * 520) continue;
    const d2 = distSq(commander.x, commander.y, u.x, u.y);
    if (d2 < bestND2) {
      bestND2 = d2;
      bestNeutral = u;
    }
  }

  if (bestNeutral) {
    faction.aiTargetX = bestNeutral.x;
    faction.aiTargetY = bestNeutral.y;
    return;
  }
  // Nothing in sight: march on the nearest camp this army can take, else wander
  let bestCamp: Landmark | null = null;
  let bestCD2 = Number.POSITIVE_INFINITY;
  for (const lm of m.landmarks) {
    if (lm.kind !== "camp" || lm.campLevel > commander.level + 1) continue;

    const d2 = distSq(commander.x, commander.y, lm.x, lm.y);
    if (d2 < bestCD2) {
      bestCD2 = d2;
      bestCamp = lm;
    }
  }
  const nearAim =
    distSq(faction.aiTargetX, faction.aiTargetY, commander.x, commander.y) < 160 * 160;
  if (bestCamp && bestCD2 > 200 * 200) {
    faction.aiTargetX = bestCamp.x;
    faction.aiTargetY = bestCamp.y;
  } else if (nearAim) {
    const a = rand(m) * Math.PI * 2;
    // Wander, but drift toward the centre so armies keep meeting
    const towardX = WORLD_SIZE / 2 - commander.x;
    const towardY = WORLD_SIZE / 2 - commander.y;
    const tl = Math.max(1, Math.hypot(towardX, towardY));
    faction.aiTargetX = clamp(
      commander.x + Math.cos(a) * 1100 + (towardX / tl) * 500,
      200,
      WORLD_SIZE - 200,
    );
    faction.aiTargetY = clamp(
      commander.y + Math.sin(a) * 1100 + (towardY / tl) * 500,
      200,
      WORLD_SIZE - 200,
    );
  }
}

/**
 * Advance the open-arena simulation by one deterministic tick (default FIXED_DT = 0.05s).
 */
export function stepMatch(m: MatchState, input: PlayerInput, dt = FIXED_DT): void {
  m.events = [];

  if (m.phase === "victory" || m.phase === "defeat") return;

  if (m.phase === "defeat-cinematic") {
    m.defeatCinematicTimer -= dt;
    if (m.defeatCinematicTimer <= 0) {
      m.phase = "defeat";
      return;
    }
  }

  m.elapsed += dt;

  // Timed Dominance victory check
  if (m.phase === "playing" && m.config.mode === "timed" && m.elapsed >= m.config.timeLimitSec) {
    const lb = getLeaderboard(m);
    const winner = lb[0];
    m.phase = winner?.isPlayer ? "victory" : "defeat";
    if (!winner?.isPlayer && winner) m.killerFactionId = winner.factionId;
    return;
  }

  // 1. Tick faction cooldowns & player auto-merge
  for (const id of m.factionOrder) {
    const f = m.factions[id];
    if (!f.alive) continue;
    if (f.surgeTimer > 0) f.surgeTimer = Math.max(0, f.surgeTimer - dt);
    if (f.surgeCooldown > 0) f.surgeCooldown = Math.max(0, f.surgeCooldown - dt);
    if (f.streakTimer > 0) {
      f.streakTimer = Math.max(0, f.streakTimer - dt);
      if (f.streakTimer === 0) f.claimStreak = 0;
    }
    if (f.isPlayer && f.autoMerge) autoMerge(m, id);
  }

  // 2. Build spatial grid, commander map, faction power scores, and rally bonuses
  grid.clear();
  const commanders = new Map<string, Unit>();
  const factionPowers = new Map<string, number>();
  const factionRally = new Map<string, number>();
  const factionUnitCounts = new Map<string, number>();

  for (const u of m.units) {
    if (u.hp <= 0) continue;
    grid.insert(u);
    if (u.state !== "CONVERTING") {
      if (u.isCommander) commanders.set(u.factionId, u);
      const def = getLevelDef(u.level);
      const p = def.powerValue;
      factionPowers.set(
        u.factionId,
        (factionPowers.get(u.factionId) ?? 0) + (u.isCommander ? Math.round(p * 1.8) : p),
      );
      if (def.rallyBonus > 0) {
        factionRally.set(u.factionId, Math.max(factionRally.get(u.factionId) ?? 0, def.rallyBonus));
      }
      factionUnitCounts.set(u.factionId, (factionUnitCounts.get(u.factionId) ?? 0) + 1);
    }
  }

  // Bounty: the strongest living rival is marked once a second
  if (Math.floor(m.elapsed) !== Math.floor(m.elapsed - dt)) {
    let best: string | null = null;
    let bestPower = 0;
    for (const id of m.factionOrder) {
      const f = m.factions[id];
      if (!f.alive || f.isPlayer) continue;
      const p = factionPowers.get(id) ?? 0;
      if (p > bestPower) {
        bestPower = p;
        best = id;
      }
    }
    m.bountyFactionId = best;
  }

  // 3. Update Bot AI every 0.25s
  for (const id of m.factionOrder) {
    const f = m.factions[id];
    if (!f.alive || f.isPlayer) continue;
    const cmd = commanders.get(id);
    if (!cmd) continue;
    f.aiTimer -= dt;
    if (f.aiTimer <= 0) {
      f.aiTimer = 0.25;
      updateBotAI(m, f, cmd, factionPowers, commanders);
    }
  }

  // 4. Update all units (conversion, regen, steering, combat, soft separation)
  const solids = m.landmarks.filter((lm) => lm.solid);
  const factionIndexCounter = new Map<string, number>();

  for (let i = 0; i < m.units.length; i++) {
    const u = m.units[i];
    if (u.hp <= 0) continue;

    if (u.hurtTimer > 0) u.hurtTimer = Math.max(0, u.hurtTimer - dt);
    if (u.attackCooldown > 0) u.attackCooldown = Math.max(0, u.attackCooldown - dt);
    if (u.attackSwingTimer > 0) u.attackSwingTimer = Math.max(0, u.attackSwingTimer - dt);

    // Handle active conversion (0.6s kneel/flash -> rise in new faction!)
    if (u.state === "CONVERTING") {
      u.conversionTimer -= dt;
      u.vx = 0;
      u.vy = 0;
      if (u.conversionTimer <= 0 && u.pendingFactionId) {
        const newFaction = m.factions[u.pendingFactionId];
        u.factionId = u.pendingFactionId;
        u.pendingFactionId = null;
        u.state = "IDLE";
        // Soul Decay: 75% -> 60% -> 45%
        const hpFraction = u.conversionCount === 0 ? 0.75 : u.conversionCount === 1 ? 0.6 : 0.45;
        u.conversionCount += 1;
        u.hp = Math.max(1, Math.round(u.maxHp * hpFraction));
        u.outOfCombatTimer = 0;
        if (newFaction) {
          newFaction.unitsAssimilated += 1;
          newFaction.claimStreak = newFaction.streakTimer > 0 ? newFaction.claimStreak + 1 : 1;
          newFaction.streakTimer = 3;
          if (STREAK_MILESTONES.includes(newFaction.claimStreak)) {
            m.events.push({
              type: "streak",
              x: u.x,
              y: u.y,
              factionId: newFaction.id,
              count: newFaction.claimStreak,
            });
          }
          syncCommanderLevel(m, newFaction.id);
          m.events.push({
            type: "convert-done",
            unitId: u.id,
            x: u.x,
            y: u.y,
            factionId: newFaction.id,
            color: newFaction.colorHex,
          });
        }
      }
      continue;
    }

    const def = getLevelDef(u.level);
    const faction = m.factions[u.factionId];
    const surgeAtkMul = faction && faction.surgeTimer > 0 ? 1.35 : 1.0;

    // Out-of-combat tracking & regen
    u.outOfCombatTimer += dt;
    if (u.outOfCombatTimer >= 3.5) {
      u.conversionCount = 0;
      if (u.hp < u.maxHp) {
        const regenRate = u.isCommander ? 0.025 : 0.035;
        u.hp = Math.min(u.maxHp, u.hp + u.maxHp * regenRate * dt);
      }
    } else if (def.combatRegen > 0 && u.hp < u.maxHp) {
      u.hp = Math.min(u.maxHp, u.hp + u.maxHp * def.combatRegen * dt);
    }

    // Arch-Necromancer (Lv 23) auto-revive / summon 1 Thrall every 10s
    if (u.level === 23 && !u.bossId && u.factionId !== NEUTRAL_FACTION_ID) {
      u.reviveTimer -= dt;
      if (u.reviveTimer <= 0 && (factionUnitCounts.get(u.factionId) ?? 0) < 90) {
        u.reviveTimer = 10.0;
        m.units.push(makeUnit(m, u.factionId, 1, u.x + 28, u.y + 20));
      }
    }

    // Query nearby units via spatial grid
    const scanR = Math.max(def.range + 150, 210);
    grid.query(u.x, u.y, scanR, neighbors);

    // Passive burn aura (Sunbringer Lv 18, Dragonblood Lv 22, Eclipse Avatar Lv 29)
    if (def.burnAura) {
      const burnR2 = (def.cleaveRadius * 1.1) ** 2;
      const burnDmg = def.dmg * 0.25 * dt;
      for (let j = 0; j < neighbors.length; j++) {
        const other = neighbors[j];
        if (other.hp <= 0 || other.factionId === u.factionId || other.state === "CONVERTING")
          continue;
        if (distSq(u.x, u.y, other.x, other.y) <= burnR2) {
          other.hp -= burnDmg * damageScale(m, u, other);
          other.outOfCombatTimer = 0;
          if (other.hp <= 0) handleUnitDeath(m, other, u);
        }
      }
    }

    // Find closest enemy target
    const inGrace = m.elapsed < m.playerSafeUntil;
    const isRival = !!faction && !faction.isPlayer && !faction.isNeutral;
    let target: Unit | null = null;
    // Neutrals are territorial, not hunters: short aggro until provoked
    const provoked = u.outOfCombatTimer < 3;
    const scan =
      u.factionId === NEUTRAL_FACTION_ID
        ? u.bossId
          ? provoked
            ? 300
            : 150
          : provoked
            ? 240
            : 105
        : u.bossId
          ? 240
          : 210;
    let bestD2 = scan * scan;
    for (let j = 0; j < neighbors.length; j++) {
      const other = neighbors[j];
      if (
        other.id === u.id ||
        other.hp <= 0 ||
        other.factionId === u.factionId ||
        other.state === "CONVERTING"
      )
        continue;
      // Neutrals don't attack other neutrals
      if (u.factionId === NEUTRAL_FACTION_ID && other.factionId === NEUTRAL_FACTION_ID) continue;
      const d2 = distSq(u.x, u.y, other.x, other.y);
      // Grace period: rivals only fight back against the player in direct contact
      if (
        inGrace &&
        other.factionId === PLAYER_FACTION_ID &&
        isRival &&
        d2 > (u.radius + other.radius + 24) ** 2
      )
        continue;
      if (d2 < bestD2) {
        bestD2 = d2;
        target = other;
      }
    }

    // Steering velocity
    let desiredVx = 0;
    let desiredVy = 0;
    const moveSpd = unitMoveSpeed(u, faction);

    if (u.isCommander && faction?.isPlayer) {
      // Player direct steering
      const mag = Math.hypot(input.moveX, input.moveY);
      if (mag > 0.05) {
        desiredVx = (input.moveX / Math.max(1, mag)) * moveSpd;
        desiredVy = (input.moveY / Math.max(1, mag)) * moveSpd;
        u.state = "MOVING";
      } else {
        u.state = "IDLE";
      }
    } else if (u.isCommander && faction && !faction.isPlayer) {
      // Bot Commander steering toward AI target, routing around neutrals
      // (bosses, high-level roamers) that would flatten it.
      const dx = faction.aiTargetX - u.x;
      const dy = faction.aiTargetY - u.y;
      const d = Math.hypot(dx, dy);
      let ax = 0;
      let ay = 0;
      grid.query(u.x, u.y, 340, hazards);
      for (const o of hazards) {
        if (o.factionId !== NEUTRAL_FACTION_ID || o.hp <= 0 || o.state === "CONVERTING") continue;
        if (!o.bossId && o.level <= u.level + 1) continue;
        const hx = u.x - o.x;
        const hy = u.y - o.y;
        const hd = Math.hypot(hx, hy);
        const avoidR = o.radius + (o.bossId ? 280 : 180);
        if (hd > 0.1 && hd < avoidR) {
          const wgt = (avoidR - hd) / avoidR;
          ax += (hx / hd) * wgt;
          ay += (hy / hd) * wgt;
        }
      }
      const hasHazard = ax !== 0 || ay !== 0;
      if (d > 24 || hasHazard) {
        const gx = d > 24 ? dx / d : 0;
        const gy = d > 24 ? dy / d : 0;
        const sx = gx + ax * 2.4;
        const sy = gy + ay * 2.4;
        const sl = Math.hypot(sx, sy);
        if (sl > 0.05) {
          desiredVx = (sx / sl) * moveSpd;
          desiredVy = (sy / sl) * moveSpd;
        }
      }
    } else if (u.factionId === NEUTRAL_FACTION_ID) {
      // Neutral roamers chase enemies who get close, otherwise idle
      if (target && bestD2 > (def.range + target.radius) ** 2) {
        const d = Math.sqrt(bestD2);
        desiredVx = ((target.x - u.x) / d) * (moveSpd * 0.72);
        desiredVy = ((target.y - u.y) / d) * (moveSpd * 0.72);
        u.state = "MOVING";
      } else {
        u.state = "IDLE";
      }
    } else {
      // Army follower steering: engage nearby target OR hold formation around Commander
      const cmd = commanders.get(u.factionId);
      const formation = faction?.formation ?? "swarm";
      const distToCmd = cmd ? Math.hypot(u.x - cmd.x, u.y - cmd.y) : 0;
      const leash = formation === "guard" ? 200 : 400;

      if (target && distToCmd < leash) {
        const reach = def.range + u.radius + target.radius;
        if (bestD2 > reach * reach) {
          const d = Math.sqrt(bestD2);
          desiredVx = ((target.x - u.x) / d) * moveSpd;
          desiredVy = ((target.y - u.y) / d) * moveSpd;
          u.state = "MOVING";
        }
      } else if (cmd) {
        const idx = factionIndexCounter.get(u.factionId) ?? 0;
        factionIndexCounter.set(u.factionId, idx + 1);
        const total = Math.max(1, (factionUnitCounts.get(u.factionId) ?? 1) - 1);

        let goalX = cmd.x;
        let goalY = cmd.y;
        if (formation === "guard") {
          // Tight protective ring around Commander
          const a = (idx / total) * Math.PI * 2;
          const r = 46 + Math.sqrt(idx) * 14;
          goalX = cmd.x + Math.cos(a) * r;
          goalY = cmd.y + Math.sin(a) * r;
        } else if (formation === "crescent") {
          // Wide forward arc in Commander's facing direction
          const baseAngle = Math.atan2(cmd.vy || 0.01, cmd.vx || cmd.facing);
          const spread = (idx / Math.max(1, total - 1) - 0.5) * Math.PI * 1.1;
          const r = 64 + (idx % 3) * 28;
          goalX = cmd.x + Math.cos(baseAngle + spread) * r;
          goalY = cmd.y + Math.sin(baseAngle + spread) * r;
        } else {
          // Golden-angle orbit; the angle comes from the unit id so slots don't
          // reshuffle (and send everyone running) whenever a unit joins or merges.
          const a = u.id * 2.39996;
          const r = 42 + Math.sqrt(idx + 1) * 20;
          goalX = cmd.x + Math.cos(a) * r;
          goalY = cmd.y + Math.sin(a) * r;
        }

        // Keep pace with the Commander, then ease into the slot instead of
        // overshooting it every tick (which read as jittery walking).
        const dx = goalX - u.x;
        const dy = goalY - u.y;
        const d = Math.hypot(dx, dy);
        const leadVx = cmd.vx * 0.9;
        const leadVy = cmd.vy * 0.9;
        if (d > 10) {
          const catchup = d > 220 ? 1.3 : 1.0;
          const ease = Math.min(1, d / 70);
          desiredVx = leadVx + (dx / d) * moveSpd * catchup * ease;
          desiredVy = leadVy + (dy / d) * moveSpd * catchup * ease;
        } else {
          desiredVx = leadVx;
          desiredVy = leadVy;
        }
        const spd = Math.hypot(desiredVx, desiredVy);
        const cap = moveSpd * 1.35;
        if (spd > cap) {
          desiredVx = (desiredVx / spd) * cap;
          desiredVy = (desiredVy / spd) * cap;
        }
        if (spd < 12) {
          desiredVx = 0;
          desiredVy = 0;
        }
      }
    }

    // Combat attack check (works even while player steers Commander!)
    if (target && u.attackCooldown <= 0) {
      const reach =
        (u.bossId ? (BOSS_SPECS.find((b) => b.id === u.bossId)?.range ?? def.range) : def.range) +
        u.radius +
        target.radius;
      if (bestD2 <= reach * reach) {
        const atkSpd =
          def.attackSpeed * surgeAtkMul * (u.level === 8 && u.hp < u.maxHp * 0.5 ? 1.35 : 1.0);
        u.attackCooldown = 1 / Math.max(0.4, atkSpd);
        u.attackSwingTimer = 0.22;
        u.hitCounter += 1;
        u.outOfCombatTimer = 0;

        const rallyMul = 1 + (factionRally.get(u.factionId) ?? 0);
        const isCrit = rand(m) < def.critChance;
        const bossSpec = u.bossId ? BOSS_SPECS.find((b) => b.id === u.bossId) : undefined;
        const rawDmg = (bossSpec ? bossSpec.dmg : def.dmg) * rallyMul * (isCrit ? 2.0 : 1.0);
        const maxTargets = bossSpec ? bossSpec.cleaveTargets : def.cleaveTargets;
        const cleaveR2 = (def.cleaveRadius + u.radius) ** 2;

        // Apply hit to primary target + cleave targets
        let hits = 0;
        const hitList: Unit[] = [target];
        if (maxTargets > 1) {
          for (let j = 0; j < neighbors.length && hitList.length < maxTargets; j++) {
            const other = neighbors[j];
            if (
              other.id === target.id ||
              other.id === u.id ||
              other.hp <= 0 ||
              other.factionId === u.factionId ||
              other.state === "CONVERTING"
            )
              continue;
            if (u.factionId === NEUTRAL_FACTION_ID && other.factionId === NEUTRAL_FACTION_ID)
              continue;
            if (distSq(u.x, u.y, other.x, other.y) <= cleaveR2) {
              hitList.push(other);
            }
          }
        }

        let totalDealt = 0;
        for (const victim of hitList) {
          if (victim.hp <= 0 || victim.state === "CONVERTING") continue;
          const vDef = getLevelDef(victim.level);
          let finalDmg = Math.max(
            1,
            Math.round(rawDmg * (1 - vDef.armor) * damageScale(m, u, victim)),
          );
          // Execute threshold (Lv 27 Celestial Executioner, Lv 30 Apex Sovereign)
          if (
            def.executeBelow > 0 &&
            !victim.isCommander &&
            !victim.bossId &&
            victim.hp / victim.maxHp <= def.executeBelow
          ) {
            finalDmg = victim.hp + 1;
          }
          finalDmg = capCommanderHit(victim, finalDmg);
          victim.hp -= finalDmg;
          victim.hurtTimer = 0.16;
          victim.outOfCombatTimer = 0;
          totalDealt += finalDmg;
          hits++;
          if (victim.hp <= 0) {
            handleUnitDeath(m, victim, u);
          }
        }

        if (def.lifesteal > 0 && totalDealt > 0) {
          u.hp = Math.min(u.maxHp, u.hp + Math.round(totalDealt * def.lifesteal));
        }

        // Chain lightning visual + jump damage (Storm Caller Lv 14)
        if (def.chainLightning > 0 && target) {
          let prev = target;
          const zapped = new Set<number>([target.id]);
          for (let jump = 0; jump < def.chainLightning; jump++) {
            let next: Unit | null = null;
            let bestJ = 160 * 160;
            for (const cand of neighbors) {
              if (
                zapped.has(cand.id) ||
                cand.hp <= 0 ||
                cand.factionId === u.factionId ||
                cand.state === "CONVERTING"
              )
                continue;
              const jd = distSq(prev.x, prev.y, cand.x, cand.y);
              if (jd < bestJ) {
                bestJ = jd;
                next = cand;
              }
            }
            if (!next) break;
            zapped.add(next.id);
            m.events.push({
              type: "lightning",
              x1: prev.x,
              y1: prev.y,
              x2: next.x,
              y2: next.y,
            });
            next.hp -= capCommanderHit(next, Math.round(rawDmg * 0.55 * damageScale(m, u, next)));
            next.hurtTimer = 0.16;
            if (next.hp <= 0) handleUnitDeath(m, next, u);
            prev = next;
          }
        }

        if (hits > 0) {
          m.events.push({
            type: "hit",
            x: target.x,
            y: target.y,
            level: u.level,
            crit: isCrit,
            cleave: maxTargets > 1,
          });
        }
      }
    }

    // Soft circle separation so crowds stay readable without jittering in place
    let sepX = 0;
    let sepY = 0;
    const isIdleUnit = desiredVx === 0 && desiredVy === 0;
    for (let j = 0; j < neighbors.length; j++) {
      const other = neighbors[j];
      if (other.id === u.id || other.hp <= 0) continue;
      const sameFaction = other.factionId === u.factionId;
      // A Commander is never shoved around by its own army; the army steps aside.
      if (u.isCommander && sameFaction) continue;
      const yieldMul = sameFaction && other.isCommander ? 1.6 : 1;
      const minD = (u.radius + other.radius) * 0.92;
      const dx = u.x - other.x;
      const dy = u.y - other.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > 0.01 && d2 < minD * minD) {
        const d = Math.sqrt(d2);
        const strength = isIdleUnit ? 55 : 105;
        const push = ((minD - d) / minD) * strength * yieldMul;
        sepX += (dx / d) * push;
        sepY += (dy / d) * push;
      }
    }

    // Clamp separation so units never jitter wildly when packed
    const sepMag = Math.hypot(sepX, sepY);
    if (sepMag > 95) {
      sepX = (sepX / sepMag) * 95;
      sepY = (sepY / sepMag) * 95;
    }

    // Smooth acceleration so direction changes read as turns, not snaps
    const accel = acceleration(u.isCommander, dt);
    u.vx += (desiredVx + sepX - u.vx) * accel;
    u.vy += (desiredVy + sepY - u.vy) * accel;

    // One clear state per tick (walk vs swing vs stand) for the renderer
    const wantsToMove = desiredVx !== 0 || desiredVy !== 0;
    if (wantsToMove) u.state = "MOVING";
    else if (u.attackSwingTimer > 0 || (target && u.outOfCombatTimer < 1.2)) u.state = "ATTACKING";
    else u.state = "IDLE";

    u.x = clamp(u.x + u.vx * dt, 70, WORLD_SIZE - 70);
    u.y = clamp(u.y + u.vy * dt, 70, WORLD_SIZE - 70);
    // Only flip facing from intentional movement or target direction (prevents separation flicker!)
    if (Math.abs(desiredVx) > 22) {
      u.facing = desiredVx >= 0 ? 1 : -1;
    } else if (target && u.attackSwingTimer > 0) {
      u.facing = target.x >= u.x ? 1 : -1;
    }

    // Solid obstacle collision (Cracked Battle Pillars)
    resolveSolids(u, u.radius, solids);
  }

  // 5. Prune permanently killed units (dead commanders & bosses)
  m.units = m.units.filter((u) => u.hp > -999);

  // 6. Update Interactive Landmarks (Ascend Shrines & Bone Piles)
  let neutralCount = 0;
  for (const u of m.units) {
    if (u.factionId === NEUTRAL_FACTION_ID) neutralCount++;
  }

  for (const lm of m.landmarks) {
    if (lm.kind === "ascend-shrine") {
      if (lm.shrineCooldown > 0) {
        lm.shrineCooldown = Math.max(0, lm.shrineCooldown - dt);
        lm.shrineCaptureFaction = null;
        lm.shrineCaptureProgress = 0;
        continue;
      }
      // Check if a single alive Commander is standing inside the shrine ring
      let capturer: Unit | null = null;
      let contested = false;
      for (const cmd of commanders.values()) {
        if (distSq(cmd.x, cmd.y, lm.x, lm.y) <= lm.radius * lm.radius) {
          if (!capturer) capturer = cmd;
          else contested = true;
        }
      }
      if (capturer && !contested) {
        if (lm.shrineCaptureFaction === capturer.factionId) {
          lm.shrineCaptureProgress += dt;
        } else {
          lm.shrineCaptureFaction = capturer.factionId;
          lm.shrineCaptureProgress = dt;
        }
        if (lm.shrineCaptureProgress >= SHRINE_CAPTURE_SECONDS) {
          // Promote highest-eligible unit or Commander +1 level!
          const targetUnit =
            m.units.find(
              (u) =>
                u.factionId === capturer!.factionId &&
                !u.isCommander &&
                u.level < 30 &&
                u.state !== "CONVERTING",
            ) ?? capturer;
          if (targetUnit.level < 30) {
            targetUnit.level += 1;
            targetUnit.maxHp = unitMaxHp(targetUnit.level, targetUnit.isCommander);
            targetUnit.hp = targetUnit.maxHp;
            targetUnit.radius = unitRadius(targetUnit.level, targetUnit.isCommander);
            syncCommanderLevel(m, capturer.factionId);
            m.events.push({
              type: "shrine-ascend",
              x: lm.x,
              y: lm.y,
              factionId: capturer.factionId,
              newLevel: targetUnit.level,
            });
          }
          lm.shrineCooldown = SHRINE_COOLDOWN_SECONDS;
          lm.shrineCaptureFaction = null;
          lm.shrineCaptureProgress = 0;
        }
      } else {
        lm.shrineCaptureProgress = Math.max(0, lm.shrineCaptureProgress - dt * 1.5);
        if (lm.shrineCaptureProgress === 0) lm.shrineCaptureFaction = null;
      }
    } else if (lm.kind === "camp") {
      // Re-muster a cleared camp after a while, as long as no army is camped on it
      lm.spawnTimer -= dt;
      if (lm.spawnTimer <= 0) {
        lm.spawnTimer = 6;
        let occupied = false;
        for (const u of m.units) {
          if (distSq(u.x, u.y, lm.x, lm.y) < 420 * 420) {
            occupied = true;
            break;
          }
        }
        if (!occupied && neutralCount < MAX_ACTIVE_NEUTRALS && m.units.length < MAX_TOTAL_UNITS) {
          lm.campLevel = Math.min(12, lm.campLevel + (m.elapsed > 240 ? 1 : 0));
          musterCamp(m, lm);
          lm.spawnTimer = 45 + rand(m) * 25;
        }
      }
    } else if (lm.kind === "bone-pile") {
      lm.spawnTimer -= dt;
      if (
        lm.spawnTimer <= 0 &&
        neutralCount < MAX_ACTIVE_NEUTRALS &&
        m.units.length < MAX_TOTAL_UNITS
      ) {
        lm.spawnTimer = 18 + rand(m) * 10;
        const lvl = m.elapsed > 180 ? 3 : m.elapsed > 75 ? 2 : 1;
        m.units.push(makeUnit(m, NEUTRAL_FACTION_ID, lvl, lm.x + 36, lm.y + 24));
        neutralCount++;
      }
    }
  }

  // 7. Gentle ambient neutral replenishment so the arena stays alive
  m.neutralSpawnTimer -= dt;
  if (m.neutralSpawnTimer <= 0) {
    m.neutralSpawnTimer = 2.0;
    if (neutralCount < 240 && m.units.length < MAX_TOTAL_UNITS) {
      const a = rand(m) * Math.PI * 2;
      const inCenter = rand(m) < 0.3;
      const r = (inCenter ? 180 + rand(m) * 650 : 1050 + rand(m) * 1150) * WORLD_SCALE;
      const lvl = inCenter ? 3 + Math.floor(rand(m) * 4) : rand(m) < 0.7 ? 1 : 2;
      m.units.push(
        makeUnit(
          m,
          NEUTRAL_FACTION_ID,
          lvl,
          WORLD_SIZE / 2 + Math.cos(a) * r,
          WORLD_SIZE / 2 + Math.sin(a) * r,
        ),
      );
    }
  }

  // 8. Reinforcements: fallen rivals are replaced by fresh warlords marching in
  //    from quiet edges, so the arena stays crowded for the first minutes.
  if (m.config.mode === "conquest" && m.elapsed < RIVAL_REINFORCE_UNTIL && m.phase === "playing") {
    m.rivalSpawnTimer -= dt;
    if (m.rivalSpawnTimer <= 0) {
      m.rivalSpawnTimer = 8;
      const aliveRivals = m.factionOrder.filter(
        (id) => id !== PLAYER_FACTION_ID && m.factions[id].alive,
      ).length;
      if (aliveRivals < m.config.rivalCount && m.units.length < MAX_TOTAL_UNITS) {
        spawnReinforcement(m, commanders);
      }
    }
  }
}

function spawnReinforcement(m: MatchState, commanders: Map<string, Unit>): void {
  const [bestX, bestY] = quietSpot(m, commanders);
  const index = m.factionOrder.length - 1; // player occupies one slot
  const power = Math.floor(m.elapsed / 60);
  const f = addRival(m, index, bestX, bestY, power);
  m.events.push({ type: "rival-arrived", x: bestX, y: bestY, name: f.name, factionId: f.id });
}

/** A spot (out of a few candidates) farthest from every Commander. */
function quietSpot(m: MatchState, commanders: Map<string, Unit>): [number, number] {
  let bestX = WORLD_SIZE / 2;
  let bestY = WORLD_SIZE / 2;
  let bestScore = -1;
  const ringR = WORLD_SIZE * 0.42;
  for (let k = 0; k < 10; k++) {
    const a = rand(m) * Math.PI * 2;
    const r = ringR * (0.6 + rand(m) * 0.4);
    const x = clamp(WORLD_SIZE / 2 + Math.cos(a) * r, 300, WORLD_SIZE - 300);
    const y = clamp(WORLD_SIZE / 2 + Math.sin(a) * r, 300, WORLD_SIZE - 300);
    let nearest = Number.POSITIVE_INFINITY;
    for (const c of commanders.values()) nearest = Math.min(nearest, distSq(x, y, c.x, c.y));
    if (nearest > bestScore) {
      bestScore = nearest;
      bestX = x;
      bestY = y;
    }
  }
  return [bestX, bestY];
}

/**
 * "Rise again": after falling, the player returns with a fresh warband at a
 * quiet spot, with 30 s where no rival may hunt them.
 * Limited to MAX_PLAYER_RESPAWNS per match.
 */
export function respawnPlayer(m: MatchState): boolean {
  if (m.phase !== "defeat" || m.playerRespawns >= MAX_PLAYER_RESPAWNS) return false;
  const f = m.factions[PLAYER_FACTION_ID];
  const commanders = new Map<string, Unit>();
  for (const u of m.units) if (u.isCommander) commanders.set(u.factionId, u);
  const [x, y] = quietSpot(m, commanders);

  m.playerRespawns += 1;
  m.phase = "playing";
  m.killerFactionId = null;
  m.defeatCinematicTimer = 0;
  m.playerSafeUntil = m.elapsed + 30;
  f.alive = true;
  f.eliminatedBy = null;
  f.claimStreak = 0;
  f.streakTimer = 0;
  f.surgeCooldown = 0;

  const level = Math.max(1, Math.floor(f.highestLevel / 2));
  const followers = STARTING_THRALLS + Math.min(12, Math.floor(m.elapsed / 30));
  m.units.push(makeUnit(m, PLAYER_FACTION_ID, level, x, y, { isCommander: true }));
  for (let i = 0; i < followers; i++) {
    const a = (i / followers) * Math.PI * 2;
    m.units.push(makeUnit(m, PLAYER_FACTION_ID, level, x + Math.cos(a) * 60, y + Math.sin(a) * 60));
  }
  return true;
}
