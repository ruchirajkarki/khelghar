import type { BossSpec, CommanderSpriteId, LevelDef, TierIndex } from "./types";

export const WORLD_SIZE = 9600;
/** Layout multiplier versus the original 4800 px arena (all landmark offsets scale by this). */
export const WORLD_SCALE = WORLD_SIZE / 4800;
/** Radius of the central Sovereign Courtyard (high-tier neutrals, bosses, shrines). */
export const COURTYARD_RADIUS = 980 * WORLD_SCALE;
/** Upper bound for rival commanders in one match. */
export const MAX_RIVALS = 40;
export const FIXED_DT = 0.05; // 20 Hz deterministic simulation
export const PLAYER_FACTION_ID = "player";
export const NEUTRAL_FACTION_ID = "neutral";
export const CONVERSION_SECONDS = 0.35;
export const DEFEAT_CINEMATIC_SECONDS = 3.0;
export const SURGE_DURATION = 3.0;
export const SURGE_COOLDOWN = 7.0;
export const SHRINE_CAPTURE_SECONDS = 3.0;
export const SHRINE_COOLDOWN_SECONDS = 45.0;

export const TIER_COLORS: Record<TierIndex, { hex: number; css: string; label: string }> = {
  1: { hex: 0x8b939c, css: "#8b939c", label: "Forgotten" },
  2: { hex: 0x4b8fe2, css: "#4b8fe2", label: "Steel" },
  3: { hex: 0x9b5de5, css: "#9b5de5", label: "Arcane" },
  4: { hex: 0xf08c2e, css: "#f08c2e", label: "Ascended" },
  5: { hex: 0xe63956, css: "#e63956", label: "Mythic" },
  6: { hex: 0xf4c430, css: "#f4c430", label: "God Tier" },
};

/**
 * Exponential scaling formulas from PRD Section 5.4:
 *   HP(L)  = round(100 * 2.25^(L - 1))
 *   DMG(L) = round(18  * 2.10^(L - 1))
 */
export function hpForLevel(level: number): number {
  return Math.round(100 * 2.25 ** (level - 1));
}

export function dmgForLevel(level: number): number {
  return Math.round(18 * 2.1 ** (level - 1));
}

interface RawLevelSpec {
  level: number;
  tier: TierIndex;
  name: string;
  scale: number;
  cleaveTargets?: number;
  cleaveRadius?: number;
  range?: number;
  moveSpeed?: number;
  attackSpeed?: number;
  armor?: number;
  critChance?: number;
  lifesteal?: number;
  chainLightning?: number;
  combatRegen?: number;
  executeBelow?: number;
  burnAura?: boolean;
  rallyBonus?: number;
}

const RAW_LEVELS: RawLevelSpec[] = [
  // Tier 1: Forgotten (1-5)
  { level: 1, tier: 1, name: "Thrall", scale: 1.0, range: 48, moveSpeed: 165 },
  {
    level: 2,
    tier: 1,
    name: "Militia",
    scale: 1.08,
    range: 50,
    armor: 0.14,
    cleaveTargets: 2,
    cleaveRadius: 56,
  },
  {
    level: 3,
    tier: 1,
    name: "Footman",
    scale: 1.14,
    range: 64,
    armor: 0.1,
    cleaveTargets: 2,
    cleaveRadius: 62,
  },
  {
    level: 4,
    tier: 1,
    name: "Raider",
    scale: 1.2,
    range: 54,
    moveSpeed: 190,
    cleaveTargets: 2,
    cleaveRadius: 66,
  },
  {
    level: 5,
    tier: 1,
    name: "Vanguard",
    scale: 1.26,
    range: 56,
    armor: 0.14,
    cleaveTargets: 3,
    cleaveRadius: 72,
  },

  // Tier 2: Steel (6-10)
  {
    level: 6,
    tier: 2,
    name: "Halberdier",
    scale: 1.32,
    range: 72,
    cleaveTargets: 3,
    cleaveRadius: 82,
  },
  {
    level: 7,
    tier: 2,
    name: "Iron Knight",
    scale: 1.38,
    range: 58,
    armor: 0.2,
    cleaveTargets: 3,
    cleaveRadius: 78,
  },
  {
    level: 8,
    tier: 2,
    name: "Berserker",
    scale: 1.44,
    range: 58,
    attackSpeed: 1.2,
    cleaveTargets: 3,
    cleaveRadius: 82,
  },
  {
    level: 9,
    tier: 2,
    name: "Shadowblade",
    scale: 1.5,
    range: 58,
    moveSpeed: 192,
    critChance: 0.25,
    cleaveTargets: 3,
    cleaveRadius: 78,
  },
  {
    level: 10,
    tier: 2,
    name: "War Captain",
    scale: 1.56,
    range: 66,
    armor: 0.18,
    cleaveTargets: 4,
    cleaveRadius: 94,
    rallyBonus: 0.08,
  },

  // Tier 3: Arcane (11-15)
  {
    level: 11,
    tier: 3,
    name: "Rune Guard",
    scale: 1.62,
    range: 64,
    armor: 0.24,
    cleaveTargets: 4,
    cleaveRadius: 96,
  },
  {
    level: 12,
    tier: 3,
    name: "Blood Lancer",
    scale: 1.68,
    range: 78,
    lifesteal: 0.12,
    cleaveTargets: 4,
    cleaveRadius: 102,
  },
  {
    level: 13,
    tier: 3,
    name: "Dread Paladin",
    scale: 1.74,
    range: 68,
    armor: 0.2,
    cleaveTargets: 5,
    cleaveRadius: 110,
  },
  {
    level: 14,
    tier: 3,
    name: "Storm Caller",
    scale: 1.8,
    range: 110,
    chainLightning: 4,
    cleaveTargets: 4,
    cleaveRadius: 112,
  },
  {
    level: 15,
    tier: 3,
    name: "High Marshal",
    scale: 1.88,
    range: 74,
    armor: 0.22,
    cleaveTargets: 5,
    cleaveRadius: 118,
    rallyBonus: 0.12,
  },

  // Tier 4: Ascended (16-20)
  {
    level: 16,
    tier: 4,
    name: "Soul Reaper",
    scale: 1.96,
    range: 82,
    lifesteal: 0.14,
    cleaveTargets: 6,
    cleaveRadius: 126,
  },
  {
    level: 17,
    tier: 4,
    name: "Abyssal Knight",
    scale: 2.04,
    range: 84,
    armor: 0.24,
    cleaveTargets: 6,
    cleaveRadius: 132,
  },
  {
    level: 18,
    tier: 4,
    name: "Sunbringer",
    scale: 2.12,
    range: 84,
    burnAura: true,
    cleaveTargets: 6,
    cleaveRadius: 136,
  },
  {
    level: 19,
    tier: 4,
    name: "Obsidian Juggernaut",
    scale: 2.2,
    range: 88,
    armor: 0.3,
    cleaveTargets: 7,
    cleaveRadius: 144,
  },
  {
    level: 20,
    tier: 4,
    name: "Grand Warlord",
    scale: 2.3,
    range: 94,
    armor: 0.26,
    cleaveTargets: 8,
    cleaveRadius: 156,
    rallyBonus: 0.14,
  },

  // Tier 5: Mythic (21-25)
  {
    level: 21,
    tier: 5,
    name: "Void Warden",
    scale: 2.38,
    range: 98,
    cleaveTargets: 8,
    cleaveRadius: 164,
  },
  {
    level: 22,
    tier: 5,
    name: "Dragonblood",
    scale: 2.46,
    range: 102,
    burnAura: true,
    cleaveTargets: 9,
    cleaveRadius: 172,
  },
  {
    level: 23,
    tier: 5,
    name: "Arch-Necromancer",
    scale: 2.54,
    range: 120,
    lifesteal: 0.15,
    cleaveTargets: 8,
    cleaveRadius: 170,
  },
  {
    level: 24,
    tier: 5,
    name: "Astral Colossus",
    scale: 2.62,
    range: 106,
    armor: 0.32,
    cleaveTargets: 10,
    cleaveRadius: 184,
  },
  {
    level: 25,
    tier: 5,
    name: "Immortal Sovereign",
    scale: 2.72,
    range: 108,
    armor: 0.28,
    combatRegen: 0.02,
    cleaveTargets: 10,
    cleaveRadius: 192,
  },

  // Tier 6: God Tier (26-30)
  {
    level: 26,
    tier: 6,
    name: "Worldbreaker",
    scale: 2.84,
    range: 116,
    armor: 0.3,
    cleaveTargets: 12,
    cleaveRadius: 206,
  },
  {
    level: 27,
    tier: 6,
    name: "Celestial Executioner",
    scale: 2.98,
    range: 118,
    executeBelow: 0.15,
    cleaveTargets: 12,
    cleaveRadius: 212,
  },
  {
    level: 28,
    tier: 6,
    name: "Eternal Monarch",
    scale: 3.12,
    range: 124,
    rallyBonus: 0.2,
    combatRegen: 0.02,
    cleaveTargets: 13,
    cleaveRadius: 222,
  },
  {
    level: 29,
    tier: 6,
    name: "Eclipse Avatar",
    scale: 3.28,
    range: 130,
    burnAura: true,
    critChance: 0.3,
    cleaveTargets: 14,
    cleaveRadius: 234,
  },
  {
    level: 30,
    tier: 6,
    name: "Apex Sovereign",
    scale: 3.5,
    range: 142,
    armor: 0.35,
    combatRegen: 0.025,
    executeBelow: 0.15,
    rallyBonus: 0.25,
    cleaveTargets: 16,
    cleaveRadius: 260,
  },
];

export const LEVEL_DEFS: readonly LevelDef[] = RAW_LEVELS.map((r) => {
  const hp = hpForLevel(r.level);
  const dmg = dmgForLevel(r.level);
  return {
    level: r.level,
    tier: r.tier,
    tierName: TIER_COLORS[r.tier].label,
    name: r.name,
    scale: r.scale,
    hp,
    dmg,
    attackSpeed: r.attackSpeed ?? 1.0,
    range: r.range ?? 54,
    moveSpeed: r.moveSpeed ?? 168 + Math.min(24, r.level * 0.8),
    cleaveTargets: r.cleaveTargets ?? 1,
    cleaveRadius: r.cleaveRadius ?? 48,
    armor: r.armor ?? 0,
    critChance: r.critChance ?? 0.05,
    lifesteal: r.lifesteal ?? 0,
    chainLightning: r.chainLightning ?? 0,
    combatRegen: r.combatRegen ?? 0,
    executeBelow: r.executeBelow ?? 0,
    burnAura: r.burnAura ?? false,
    rallyBonus: r.rallyBonus ?? 0,
    spriteKey: `unit_lv_${String(r.level).padStart(2, "0")}`,
    // Smooth power score for leaderboard & AI evaluation (scales cleanly across 30 levels)
    powerValue: Math.round(10 * 2.2 ** (r.level - 1)),
  };
});

export function getLevelDef(level: number): LevelDef {
  const clamped = Math.max(1, Math.min(30, Math.round(level)));
  return LEVEL_DEFS[clamped - 1];
}

export const BOSS_SPECS: readonly BossSpec[] = [
  {
    id: "boss_01",
    name: "Bone Golem",
    level: 5,
    scale: 1.75,
    hp: Math.round(hpForLevel(5) * 1.9),
    dmg: Math.round(dmgForLevel(5) * 0.85),
    range: 74,
    cleaveTargets: 4,
    rewardCount: 3,
    rewardLevel: 4,
  },
  {
    id: "boss_02",
    name: "Crypt Gargoyle",
    level: 9,
    scale: 2.0,
    hp: Math.round(hpForLevel(9) * 1.9),
    dmg: Math.round(dmgForLevel(9) * 0.85),
    range: 84,
    cleaveTargets: 5,
    rewardCount: 3,
    rewardLevel: 8,
  },
  {
    id: "boss_03",
    name: "Iron Siege Beast",
    level: 13,
    scale: 2.25,
    hp: Math.round(hpForLevel(13) * 2.0),
    dmg: Math.round(dmgForLevel(13) * 0.85),
    range: 92,
    cleaveTargets: 6,
    rewardCount: 3,
    rewardLevel: 12,
  },
  {
    id: "boss_04",
    name: "Abyssal Hydra-Wraith",
    level: 18,
    scale: 2.55,
    hp: Math.round(hpForLevel(18) * 2.1),
    dmg: Math.round(dmgForLevel(18) * 0.85),
    range: 108,
    cleaveTargets: 8,
    rewardCount: 3,
    rewardLevel: 17,
  },
  {
    id: "boss_05",
    name: "Sovereign Titan",
    level: 23,
    scale: 2.95,
    hp: Math.round(hpForLevel(23) * 2.2),
    dmg: Math.round(dmgForLevel(23) * 0.85),
    range: 124,
    cleaveTargets: 10,
    rewardCount: 3,
    rewardLevel: 22,
  },
];

export interface RivalPreset {
  name: string;
  colorHex: number;
  colorCss: string;
  sprite: CommanderSpriteId;
}

const BASE_RIVALS: readonly RivalPreset[] = [
  { name: "Varek the Red", colorHex: 0xe63946, colorCss: "#e63946", sprite: "cmd_02" },
  { name: "Sylva of Ash", colorHex: 0x2ec4b6, colorCss: "#2ec4b6", sprite: "cmd_03" },
  { name: "Malakor Dusk", colorHex: 0x9b5de5, colorCss: "#9b5de5", sprite: "cmd_04" },
  { name: "Kaelen Gold", colorHex: 0xf59e0b, colorCss: "#f59e0b", sprite: "cmd_05" },
  { name: "Orin Ironjaw", colorHex: 0xf97316, colorCss: "#f97316", sprite: "cmd_02" },
  { name: "Nyx Veil", colorHex: 0xec4899, colorCss: "#ec4899", sprite: "cmd_04" },
  { name: "Bram Briar", colorHex: 0x84cc16, colorCss: "#84cc16", sprite: "cmd_03" },
  { name: "Theron Frost", colorHex: 0x60a5fa, colorCss: "#60a5fa", sprite: "cmd_02" },
  { name: "Vespera", colorHex: 0xc084fc, colorCss: "#c084fc", sprite: "cmd_04" },
  { name: "Garrick Bone", colorHex: 0xfb7185, colorCss: "#fb7185", sprite: "cmd_02" },
  { name: "Darius Apex", colorHex: 0xeab308, colorCss: "#eab308", sprite: "cmd_05" },
  { name: "Soren Shade", colorHex: 0x10b981, colorCss: "#10b981", sprite: "cmd_03" },
];

const EXTRA_RIVAL_NAMES = [
  "Ilsa Thorn",
  "Corvin Hale",
  "Mira Ashgrave",
  "Rook Varga",
  "Talia Wren",
  "Ulric Stone",
  "Zephra Moon",
  "Hadrin Coal",
  "Elowen Vale",
  "Brutus Kade",
  "Seraphine",
  "Kor the Grim",
  "Lyra Dawnless",
  "Fenris Mor",
  "Odessa Rime",
  "Gideon Black",
  "Asha Kell",
  "Dravin Smoke",
  "Petra Flint",
  "Quill Mortane",
  "Ysolde",
  "Harrow Teague",
  "Jarek Venn",
  "Nadia Crow",
  "Morrow Pike",
  "Tamsin Gale",
  "Ivo Scourge",
  "Celeste Rue",
];

function hslHex(h: number, s: number, l: number): number {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return (f(0) << 16) | (f(8) << 8) | f(4);
}

/** 40 distinct rival commanders (12 hand-picked + 28 generated on a golden-angle hue wheel). */
export const RIVAL_PRESETS: readonly RivalPreset[] = [
  ...BASE_RIVALS,
  ...EXTRA_RIVAL_NAMES.map((name, i): RivalPreset => {
    let hue = (i * 137.508 + 20) % 360;
    // Keep clear of the player's cyan so you can always find yourself
    if (hue > 170 && hue < 205) hue = (hue + 40) % 360;
    const hex = hslHex(hue, 0.72, i % 2 === 0 ? 0.58 : 0.66);
    const sprites: CommanderSpriteId[] = ["cmd_02", "cmd_03", "cmd_04", "cmd_05"];
    return {
      name,
      colorHex: hex,
      colorCss: `#${hex.toString(16).padStart(6, "0")}`,
      sprite: sprites[i % 4],
    };
  }),
];
