/**
 * Pure domain types for Legion Claim (30-Level Necromancer-Style Crowd Assimilation Arena).
 * Zero DOM, zero rendering, zero network dependencies.
 */

export type TierIndex = 1 | 2 | 3 | 4 | 5 | 6;

export type Formation = "swarm" | "guard" | "crescent";

export type BotArchetype = "scavenger" | "aggressor" | "opportunist" | "apex";

export type BotIntent = "SCAVENGE" | "HUNT" | "AMBUSH" | "FLEE" | "MERGE";

export type UnitBehaviorState = "IDLE" | "MOVING" | "ATTACKING" | "CONVERTING";

export type MatchMode = "conquest" | "timed";

export type MatchPhase = "playing" | "defeat-cinematic" | "victory" | "defeat";

export type LandmarkKind =
  "ascend-shrine" | "battle-pillar" | "bone-pile" | "ruin-arch" | "dead-tree" | "camp";

export type BossId = "boss_01" | "boss_02" | "boss_03" | "boss_04" | "boss_05";

export type CommanderSpriteId = "cmd_01" | "cmd_02" | "cmd_03" | "cmd_04" | "cmd_05";

export interface LevelDef {
  level: number;
  tier: TierIndex;
  tierName: string;
  name: string;
  scale: number;
  hp: number;
  dmg: number;
  attackSpeed: number;
  range: number;
  moveSpeed: number;
  /** Number of targets struck per attack (1 = single target). */
  cleaveTargets: number;
  cleaveRadius: number;
  /** Damage reduction 0..0.4 */
  armor: number;
  /** Critical strike chance 0..1 (2x dmg) */
  critChance: number;
  /** Fraction of damage healed on hit */
  lifesteal: number;
  /** Chain lightning extra jumps (Storm Caller Lv 14) */
  chainLightning: number;
  /** Passive HP/sec regen fraction in combat (Lv 25+) */
  combatRegen: number;
  /** Execute threshold (Lv 27 Celestial Executioner) */
  executeBelow: number;
  /** Passive burn DPS fraction around unit (Lv 18 Sunbringer) */
  burnAura: boolean;
  /** Rally bonus DMG for nearby allies */
  rallyBonus: number;
  /** Sprite key e.g. "unit_lv_01" */
  spriteKey: string;
  /** Power score contribution for leaderboard & AI evaluation */
  powerValue: number;
}

export interface BossSpec {
  id: BossId;
  name: string;
  level: number;
  scale: number;
  hp: number;
  dmg: number;
  range: number;
  cleaveTargets: number;
  rewardCount: number;
  rewardLevel: number;
}

export interface Faction {
  id: string;
  name: string;
  isPlayer: boolean;
  isNeutral: boolean;
  colorHex: number;
  colorCss: string;
  commanderSprite: CommanderSpriteId;
  archetype: BotArchetype | null;
  alive: boolean;
  eliminatedBy: string | null;
  formation: Formation;
  autoMerge: boolean;
  /** Charge Surge active timer (s) and cooldown (s). */
  surgeTimer: number;
  surgeCooldown: number;
  /** Bot AI state updated every 0.25s. */
  aiIntent: BotIntent;
  aiTargetX: number;
  aiTargetY: number;
  aiTimer: number;
  /** Rival faction this bot is currently hunting or ambushing (null when scavenging). */
  aiPreyId: string | null;
  /** Claims in quick succession (resets when streakTimer runs out). */
  claimStreak: number;
  streakTimer: number;
  /** Match stats per faction. */
  unitsAssimilated: number;
  commandersDefeated: number;
  peakArmySize: number;
  highestLevel: number;
}

export interface Unit {
  id: number;
  factionId: string;
  level: number;
  isCommander: boolean;
  bossId: BossId | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  radius: number;
  hp: number;
  maxHp: number;
  state: UnitBehaviorState;
  attackCooldown: number;
  attackSwingTimer: number;
  /** 0.6s conversion countdown when defeated by another faction. */
  conversionTimer: number;
  pendingFactionId: string | null;
  /** Soul Decay counter (resets after 5s out of combat). */
  conversionCount: number;
  outOfCombatTimer: number;
  /** Hit flash timer for rendering feedback. */
  hurtTimer: number;
  /** Attack counter (used for Dread Paladin 3rd-hit slam, etc.). */
  hitCounter: number;
  /** Revive timer for Arch-Necromancer (Lv 23). */
  reviveTimer: number;
}

export interface Landmark {
  id: number;
  kind: LandmarkKind;
  spriteKey: string;
  x: number;
  y: number;
  radius: number;
  /** True for solid obstacles (Cracked Battle Pillar). */
  solid: boolean;
  /** Ascend Shrine state. */
  shrineCooldown: number;
  shrineCaptureFaction: string | null;
  shrineCaptureProgress: number; // 0..3 seconds
  /** Bone Pile / neutral camp respawn timer. */
  spawnTimer: number;
  /** Neutral camp: level of the warband it musters (0 for other landmarks). */
  campLevel: number;
}

export interface MatchConfig {
  mode: MatchMode;
  rivalCount: number; // default 10 (6..12)
  mergeCost: 3 | 5; // default 3 (5 = hardcore)
  timeLimitSec: number; // 600s for timed mode
}

export interface PlayerInput {
  /** Normalized movement vector (-1..1). */
  moveX: number;
  moveY: number;
}

export type SimEvent =
  | { type: "hit"; x: number; y: number; level: number; crit?: boolean; cleave?: boolean }
  | { type: "lightning"; x1: number; y1: number; x2: number; y2: number }
  | { type: "convert-start"; unitId: number; x: number; y: number; color: number }
  | { type: "convert-done"; unitId: number; x: number; y: number; factionId: string; color: number }
  | { type: "merge"; x: number; y: number; fromLevel: number; toLevel: number; factionId: string }
  | {
      type: "commander-killed";
      x: number;
      y: number;
      victimName: string;
      killerName: string;
      killerColor: number;
      absorbedCount: number;
    }
  | {
      type: "boss-killed";
      x: number;
      y: number;
      bossName: string;
      killerName: string;
      rewardLevel: number;
    }
  | { type: "shrine-ascend"; x: number; y: number; factionId: string; newLevel: number }
  | { type: "surge"; x: number; y: number; factionId: string }
  | { type: "rival-arrived"; x: number; y: number; name: string; factionId: string }
  | { type: "streak"; x: number; y: number; factionId: string; count: number }
  | {
      type: "bounty";
      x: number;
      y: number;
      killerName: string;
      victimName: string;
      reward: number;
    };

export interface LeaderboardEntry {
  factionId: string;
  name: string;
  isPlayer: boolean;
  colorCss: string;
  colorHex: number;
  unitCount: number;
  maxLevel: number;
  powerScore: number;
  alive: boolean;
}

export interface MergePreview {
  fromLevel: number;
  toLevel: number;
  count: number;
  required: number;
}

export interface MatchState {
  seed: number;
  rngState: number;
  config: MatchConfig;
  worldSize: number;
  phase: MatchPhase;
  elapsed: number;
  /** 3.0s zoom-out timer when Player Commander falls. */
  defeatCinematicTimer: number;
  killerFactionId: string | null;
  factions: Record<string, Faction>;
  factionOrder: string[];
  units: Unit[];
  landmarks: Landmark[];
  nextUnitId: number;
  /** Ambient neutral respawner timer. */
  neutralSpawnTimer: number;
  /** Countdown until the next replacement rival may march in. */
  rivalSpawnTimer: number;

  /** Strongest rival right now; claiming their Commander pays a bounty. */
  bountyFactionId: string | null;
  /** Times the player has risen again after falling. */
  playerRespawns: number;
  /** Rivals may not hunt the player before this time (opening grace, or after rising again). */
  playerSafeUntil: number;
  /** Events emitted on the last step (for VFX & Web Audio). */
  events: SimEvent[];
}
