import { describe, expect, it } from "vitest";
import {
  AUTO_MERGE_KEEP,
  autoMerge,
  BOSS_SPECS,
  createMatch,
  cycleFormation,
  dmgForLevel,
  FIXED_DT,
  getLeaderboard,
  getLevelDef,
  getMergePreview,
  hpForLevel,
  LEVEL_DEFS,
  levelGapMultiplier,
  MAX_PLAYER_RESPAWNS,
  NEUTRAL_FACTION_ID,
  PLAYER_FACTION_ID,
  PLAYER_GRACE_SECONDS,
  performMerge,
  respawnPlayer,
  rivalDamageRamp,
  stepMatch,
  targetCameraZoom,
  triggerChargeSurge,
  unitMaxHp,
} from "./index";

describe("Legion Claim — 30-level crowd assimilation engine", () => {
  it("defines all 30 unit levels and 5 neutral bosses with exact exponential scaling", () => {
    expect(LEVEL_DEFS).toHaveLength(30);
    expect(BOSS_SPECS).toHaveLength(5);
    expect(hpForLevel(1)).toBe(100);
    expect(dmgForLevel(1)).toBe(18);
    expect(hpForLevel(2)).toBe(225);
    expect(dmgForLevel(2)).toBe(38);
    expect(getLevelDef(30).name).toBe("Apex Sovereign");
    expect(getLevelDef(30).scale).toBe(3.5);
  });

  it("satisfies the core power rule: 1 Lv 2 Militia defeats 5 Lv 1 Thralls", () => {
    const m = createMatch(99, { rivalCount: 2 });
    // Isolate a controlled duel in the center
    const botId = "bot_01";
    m.units = [
      {
        id: 1,
        factionId: PLAYER_FACTION_ID,
        level: 2,
        isCommander: false,
        bossId: null,
        x: 2400,
        y: 2400,
        vx: 0,
        vy: 0,
        facing: 1,
        radius: 20,
        hp: hpForLevel(2),
        maxHp: hpForLevel(2),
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
      },
      ...Array.from({ length: 5 }, (_, i) => ({
        id: 10 + i,
        factionId: botId,
        level: 1,
        isCommander: false,
        bossId: null,
        x: 2436 + (i % 3) * 14,
        y: 2386 + Math.floor(i / 3) * 20,
        vx: 0,
        vy: 0,
        facing: -1 as const,
        radius: 18,
        hp: hpForLevel(1),
        maxHp: hpForLevel(1),
        state: "IDLE" as const,
        attackCooldown: 0,
        attackSwingTimer: 0,
        conversionTimer: 0,
        pendingFactionId: null,
        conversionCount: 0,
        outOfCombatTimer: 5,
        hurtTimer: 0,
        hitCounter: 0,
        reviveTimer: 10,
      })),
    ];

    for (let t = 0; t < 240; t++) {
      stepMatch(m, { moveX: 0, moveY: 0 }, FIXED_DT);
    }

    // Player's Lv 2 Militia assimilated the Thralls and holds the field
    const playerUnits = m.units.filter((u) => u.factionId === PLAYER_FACTION_ID);
    expect(playerUnits.length).toBeGreaterThanOrEqual(4);
  });

  it("merges 3 identical units into Level N+1 and scales the Commander up", () => {
    const m = createMatch(42, { rivalCount: 2, mergeCost: 3 });
    const cmd = m.units.find((u) => u.factionId === PLAYER_FACTION_ID && u.isCommander)!;
    // Drop the starting warband, then give the player exactly 3 Lv 1 followers
    m.units = m.units.filter((u) => u.factionId !== PLAYER_FACTION_ID || u.isCommander);
    for (let i = 0; i < 3; i++) {
      m.units.push({
        ...cmd,
        id: 500 + i,
        isCommander: false,
        x: cmd.x + 30 + i * 10,
        hp: 100,
        maxHp: 100,
      });
    }

    const preview = getMergePreview(m, PLAYER_FACTION_ID);
    expect(preview).toEqual({ fromLevel: 1, toLevel: 2, count: 3, required: 3 });

    const ok = performMerge(m, PLAYER_FACTION_ID);
    expect(ok).toBe(true);

    const followers = m.units.filter((u) => u.factionId === PLAYER_FACTION_ID && !u.isCommander);
    expect(followers).toHaveLength(1);
    expect(followers[0].level).toBe(2);
    expect(cmd.level).toBe(2);
    expect(cmd.maxHp).toBe(unitMaxHp(2, true));
  });

  it("flips a Rival Commander's entire surviving army when that Commander is killed", () => {
    const m = createMatch(77, { rivalCount: 2 });
    const botId = "bot_01";
    const playerCmd = m.units.find((u) => u.factionId === PLAYER_FACTION_ID && u.isCommander)!;
    // Make player Commander Lv 10 so they one-shot the rival Commander
    playerCmd.level = 10;
    playerCmd.maxHp = unitMaxHp(10, true);
    playerCmd.hp = playerCmd.maxHp;

    const rivalCmd = m.units.find((u) => u.factionId === botId && u.isCommander)!;
    rivalCmd.x = playerCmd.x + 30;
    rivalCmd.y = playerCmd.y;
    rivalCmd.hp = 5;

    // Give rival 4 surviving followers elsewhere on the map
    for (let i = 0; i < 4; i++) {
      m.units.push({
        ...rivalCmd,
        id: 900 + i,
        isCommander: false,
        x: 500 + i * 25,
        y: 500,
        hp: 100,
        maxHp: 100,
      });
    }

    stepMatch(m, { moveX: 0, moveY: 0 }, FIXED_DT);

    expect(m.factions[botId].alive).toBe(false);
    expect(m.factions[botId].eliminatedBy).toBe(PLAYER_FACTION_ID);
    const flipped = m.units.filter((u) => u.id >= 900 && u.id < 904);
    expect(flipped).toHaveLength(4);
    expect(flipped.every((u) => u.factionId === PLAYER_FACTION_ID)).toBe(true);
  });

  it("enters defeat-cinematic then defeat when the Player Commander falls", () => {
    const m = createMatch(101, { rivalCount: 2 });
    const playerCmd = m.units.find((u) => u.factionId === PLAYER_FACTION_ID && u.isCommander)!;
    const botCmd = m.units.find((u) => u.factionId === "bot_01" && u.isCommander)!;
    botCmd.level = 12;
    botCmd.x = playerCmd.x + 28;
    botCmd.y = playerCmd.y;
    playerCmd.hp = 1;

    stepMatch(m, { moveX: 0, moveY: 0 }, FIXED_DT);
    expect(m.phase).toBe("defeat-cinematic");
    expect(m.killerFactionId).toBe("bot_01");

    for (let i = 0; i < 70; i++) {
      stepMatch(m, { moveX: 0, moveY: 0 }, FIXED_DT);
    }
    expect(m.phase).toBe("defeat");
  });

  it("computes dynamic camera zoom, Charge Surge, formations, and leaderboard deterministically", () => {
    expect(targetCameraZoom(1, 1)).toBeCloseTo(1 - 1 / 22 - 0.01, 3);
    expect(targetCameraZoom(400, 30)).toBe(0.38);

    const a = createMatch(555, { rivalCount: 6 });
    const b = createMatch(555, { rivalCount: 6 });
    expect(cycleFormation(a, PLAYER_FACTION_ID)).toBe("guard");
    expect(cycleFormation(b, PLAYER_FACTION_ID)).toBe("guard");
    expect(triggerChargeSurge(a, PLAYER_FACTION_ID)).toBe(true);
    expect(triggerChargeSurge(b, PLAYER_FACTION_ID)).toBe(true);

    for (let i = 0; i < 40; i++) {
      stepMatch(a, { moveX: 0.7, moveY: -0.3 }, FIXED_DT);
      stepMatch(b, { moveX: 0.7, moveY: -0.3 }, FIXED_DT);
    }

    expect(getLeaderboard(a)).toEqual(getLeaderboard(b));
    expect(a.units.filter((u) => u.factionId === NEUTRAL_FACTION_ID).length).toBeGreaterThan(0);
  });

  it("scales damage by level gap and eases rivals in over the opening minutes", () => {
    expect(levelGapMultiplier(5, 5)).toBe(1);
    expect(levelGapMultiplier(3, 1)).toBeCloseTo(1.3, 5);
    expect(levelGapMultiplier(1, 2)).toBeCloseTo(0.7, 5);
    expect(levelGapMultiplier(1, 20)).toBe(0.25);
    expect(rivalDamageRamp(0)).toBeCloseTo(0.55, 5);
    expect(rivalDamageRamp(1000)).toBe(1);
  });

  it("gives an idle player a grace period and never lets more than 2 rivals hunt them", () => {
    for (const seed of [1, 2, 3, 4]) {
      const m = createMatch(seed);
      let maxHunters = 0;
      for (let t = 0; t < (PLAYER_GRACE_SECONDS + 60) / FIXED_DT && m.phase === "playing"; t++) {
        stepMatch(m, { moveX: 0, moveY: 0 }, FIXED_DT);
        const hunters = m.factionOrder.filter(
          (id) => m.factions[id].alive && m.factions[id].aiPreyId === PLAYER_FACTION_ID,
        ).length;
        if (m.elapsed < PLAYER_GRACE_SECONDS) expect(hunters).toBe(0);
        maxHunters = Math.max(maxHunters, hunters);
        if (m.elapsed < PLAYER_GRACE_SECONDS) {
          expect(m.factions[PLAYER_FACTION_ID].alive).toBe(true);
        }
      }
      expect(maxHunters).toBeLessThanOrEqual(2);
    }
  }, 60_000);

  it("never lets one hit take more than 35% of a Commander's HP", () => {
    const m = createMatch(101, { rivalCount: 2 });
    const playerCmd = m.units.find((u) => u.factionId === PLAYER_FACTION_ID && u.isCommander)!;
    const botCmd = m.units.find((u) => u.factionId === "bot_01" && u.isCommander)!;
    botCmd.level = 12;
    botCmd.x = playerCmd.x + 28;
    botCmd.y = playerCmd.y;
    stepMatch(m, { moveX: 0, moveY: 0 }, FIXED_DT);
    expect(m.phase).toBe("playing");
    expect(playerCmd.hp).toBeGreaterThanOrEqual(playerCmd.maxHp * 0.64);
  });

  it("builds a big crowded arena and keeps auto-merged armies a crowd", () => {
    const m = createMatch(7);
    expect(m.worldSize).toBe(9600);
    expect(m.factionOrder.length).toBe(25); // you + 24 rivals by default
    expect(m.landmarks.filter((l) => l.kind === "camp").length).toBeGreaterThanOrEqual(30);
    for (const id of m.factionOrder) {
      expect(m.units.filter((u) => u.factionId === id).length).toBeGreaterThanOrEqual(4);
    }

    // 20 Lv 1 followers: auto-merge fuses only down to the crowd floor
    m.units = m.units.filter((u) => u.factionId !== PLAYER_FACTION_ID || u.isCommander);
    const cmd = m.units.find((u) => u.factionId === PLAYER_FACTION_ID && u.isCommander)!;
    for (let i = 0; i < 20; i++) {
      m.units.push({ ...cmd, id: 7000 + i, isCommander: false, hp: 100, maxHp: 100 });
    }
    expect(autoMerge(m, PLAYER_FACTION_ID)).toBe(true);
    const followers = m.units.filter((u) => u.factionId === PLAYER_FACTION_ID && !u.isCommander);
    expect(followers.length).toBeGreaterThanOrEqual(AUTO_MERGE_KEEP);
    expect(followers.length).toBeLessThan(20);
  });

  it("pays a bounty for claiming the strongest rival's Commander", () => {
    const m = createMatch(77, { rivalCount: 2 });
    const playerCmd = m.units.find((u) => u.factionId === PLAYER_FACTION_ID && u.isCommander)!;
    playerCmd.level = 10;
    const rivalCmd = m.units.find((u) => u.factionId === "bot_01" && u.isCommander)!;
    rivalCmd.x = playerCmd.x + 30;
    rivalCmd.y = playerCmd.y;
    rivalCmd.hp = 5;
    m.bountyFactionId = "bot_01";
    m.elapsed = 100.5; // not on a whole second, so the bounty is not re-picked this tick
    const before = m.units.filter((u) => u.factionId === PLAYER_FACTION_ID).length;
    stepMatch(m, { moveX: 0, moveY: 0 }, FIXED_DT);
    expect(m.events.some((e) => e.type === "bounty")).toBe(true);
    const after = m.units.filter((u) => u.factionId === PLAYER_FACTION_ID).length;
    expect(after).toBeGreaterThanOrEqual(before + 5);
  });

  it("lets the player rise again twice after falling", () => {
    const m = createMatch(101, { rivalCount: 2 });
    for (let n = 0; n < MAX_PLAYER_RESPAWNS; n++) {
      m.phase = "defeat";
      m.factions[PLAYER_FACTION_ID].alive = false;
      m.units = m.units.filter((u) => u.factionId !== PLAYER_FACTION_ID);
      expect(respawnPlayer(m)).toBe(true);
      expect(m.phase).toBe("playing");
      expect(m.units.some((u) => u.factionId === PLAYER_FACTION_ID && u.isCommander)).toBe(true);
      expect(m.playerSafeUntil).toBeGreaterThan(m.elapsed);
    }
    m.phase = "defeat";
    expect(respawnPlayer(m)).toBe(false);
  });

  it("builds claim streaks that fire milestone events", () => {
    const m = createMatch(5, { rivalCount: 2 });
    const cmd = m.units.find((u) => u.factionId === PLAYER_FACTION_ID && u.isCommander)!;
    for (let i = 0; i < 5; i++) {
      m.units.push({
        ...cmd,
        id: 9300 + i,
        isCommander: false,
        factionId: NEUTRAL_FACTION_ID,
        state: "CONVERTING",
        conversionTimer: 0.01,
        pendingFactionId: PLAYER_FACTION_ID,
        x: cmd.x + 2000,
      });
    }
    stepMatch(m, { moveX: 0, moveY: 0 }, FIXED_DT);
    expect(m.factions[PLAYER_FACTION_ID].claimStreak).toBeGreaterThanOrEqual(5);
    expect(m.events.some((e) => e.type === "streak" && e.count === 5)).toBe(true);
  });
});
