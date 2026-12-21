"use client";

import {
  COURTYARD_RADIUS,
  createMatch,
  cycleFormation,
  FIXED_DT,
  getLeaderboard,
  getLevelDef,
  getMergePreview,
  type LeaderboardEntry,
  MAX_PLAYER_RESPAWNS,
  type MatchConfig,
  type MatchMode,
  type MatchState,
  type MergePreview,
  NEUTRAL_FACTION_ID,
  PLAYER_FACTION_ID,
  performMerge,
  respawnPlayer,
  stepMatch,
  TIER_COLORS,
  toggleAutoMerge,
  triggerChargeSurge,
  WORLD_SIZE,
} from "@khelghar/legion-claim";
import { useCallback, useEffect, useRef, useState } from "react";
import { lobbyUi } from "@/components/lobby/ui";
import { useTheme } from "@/components/theme/theme-provider";
import { createSaver, loadSave } from "@/lib/game-save";
import { ArenaView } from "./arena-view";
import { legionAudio } from "./audio";

const MUSIC_PREF_KEY = "legion-claim:music";

interface CareerStats {
  version: 1;
  victories: number;
  matchesPlayed: number;
  bestPeakArmy: number;
  highestLevel: number;
  totalAssimilated: number;
  totalCommandersClaimed: number;
}

const EMPTY_CAREER: CareerStats = {
  version: 1,
  victories: 0,
  matchesPlayed: 0,
  bestPeakArmy: 0,
  highestLevel: 1,
  totalAssimilated: 0,
  totalCommandersClaimed: 0,
};

function isCareerStats(x: unknown): x is CareerStats {
  if (!x || typeof x !== "object") return false;
  const c = x as Partial<CareerStats>;
  return c.version === 1 && typeof c.victories === "number" && typeof c.highestLevel === "number";
}

interface HudSnapshot {
  phase: MatchState["phase"];
  elapsed: number;
  aliveCommanders: number;
  totalCommanders: number;
  playerUnits: number;
  playerMaxLevel: number;
  playerPower: number;
  formation: "swarm" | "guard" | "crescent";
  autoMerge: boolean;
  surgeCooldown: number;
  surgeActive: boolean;
  mergePreview: MergePreview | null;
  leaderboard: LeaderboardEntry[];
  announcement: string | null;

  streak: number;
  bountyFactionId: string | null;
  respawnsLeft: number;
  summary: {
    peakArmy: number;
    highestLevel: number;
    assimilated: number;
    commandersDefeated: number;
    killerName: string | null;
    killerPower: number;
    killerUnits: number;
  };
}

const FORMATION_NAMES = {
  swarm: "Swarm",
  guard: "Tight guard",
  crescent: "Wide crescent",
} as const;

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

function drawMinimap(canvas: HTMLCanvasElement, m: MatchState): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const scale = w / WORLD_SIZE;

  ctx.clearRect(0, 0, w, h);
  // Biome rings, matching the painted terrain (lush rim -> steppe -> ash -> Courtyard)
  const half = (WORLD_SIZE / 2) * scale;
  const bands: [number, string][] = [
    [1.42, "rgba(44, 66, 36, 0.92)"],
    [0.63, "rgba(92, 92, 56, 0.92)"],
    [0.33, "rgba(62, 54, 47, 0.95)"],
  ];
  ctx.fillStyle = bands[0][1];
  ctx.fillRect(0, 0, w, h);
  for (const [r, col] of bands.slice(1)) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, r * half, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(110, 102, 88, 0.95)";
  ctx.strokeStyle = "rgba(201, 154, 69, 0.7)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, COURTYARD_RADIUS * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Neutral camps
  ctx.fillStyle = "rgba(249, 115, 22, 0.75)";
  for (const lm of m.landmarks) {
    if (lm.kind !== "camp") continue;
    ctx.fillRect(lm.x * scale - 1.5, lm.y * scale - 1.5, 3, 3);
  }

  // Ascend Shrines
  for (const lm of m.landmarks) {
    if (lm.kind !== "ascend-shrine") continue;
    ctx.fillStyle = lm.shrineCooldown <= 0 ? "#f4c430" : "#64748b";
    ctx.fillRect(lm.x * scale - 2.5, lm.y * scale - 2.5, 5, 5);
  }

  // Neutral Mini-Bosses (skull dots)
  for (const u of m.units) {
    if (!u.bossId) continue;
    ctx.fillStyle = "#f97316";
    ctx.beginPath();
    ctx.arc(u.x * scale, u.y * scale, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Count army sizes per faction for scaled commander blobs
  const counts = new Map<string, number>();
  for (const u of m.units) {
    if (u.factionId === NEUTRAL_FACTION_ID) continue;
    counts.set(u.factionId, (counts.get(u.factionId) ?? 0) + 1);
  }

  // Draw Rival Commanders as scaled colored blobs
  for (const u of m.units) {
    if (!u.isCommander) continue;
    const f = m.factions[u.factionId];
    if (!f) continue;
    const count = counts.get(u.factionId) ?? 1;
    const r = Math.min(8, 2.8 + Math.sqrt(count) * 0.75);
    const mx = u.x * scale;
    const my = u.y * scale;
    ctx.fillStyle = f.colorCss;
    ctx.beginPath();
    ctx.arc(mx, my, r, 0, Math.PI * 2);
    ctx.fill();
    if (f.isPlayer) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else if (u.factionId === m.bountyFactionId) {
      ctx.strokeStyle = "#f4c430";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
}

export function LegionClaimGame() {
  const { theme, soundOn } = useTheme();

  // Pre-match configuration
  const [mode, setMode] = useState<MatchMode>("conquest");
  const [rivalCount, setRivalCount] = useState<number>(24);
  const [mergeCost, setMergeCost] = useState<3 | 5>(3);
  const [mouseFollow, setMouseFollow] = useState<boolean>(false);
  const [career, setCareer] = useState<CareerStats>(EMPTY_CAREER);

  const [inMatch, setInMatch] = useState(false);
  const [hud, setHud] = useState<HudSnapshot | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const viewRef = useRef<ArenaView | null>(null);
  const matchRef = useRef<MatchState | null>(null);
  const joyRef = useRef({ x: 0, y: 0 });
  const mouseVecRef = useRef({ x: 0, y: 0 });
  const keysRef = useRef<Set<string>>(new Set());
  const announcementRef = useRef<{ text: string; until: number } | null>(null);
  const saverRef = useRef<ReturnType<typeof createSaver<CareerStats>> | null>(null);
  const careerRecordedRef = useRef<boolean>(false);
  /** After "Rise again", the next result updates bests but doesn't count a new match. */
  const respawnedRef = useRef<boolean>(false);
  const careerRef = useRef(career);

  const [musicOn, setMusicOn] = useState<boolean>(() => {
    try {
      return typeof window === "undefined" || localStorage.getItem(MUSIC_PREF_KEY) !== "off";
    } catch {
      return true;
    }
  });

  // Site sound switch mutes everything; the Music chip mutes just the score
  useEffect(() => {
    legionAudio.setSfxEnabled(soundOn);
    legionAudio.setMusicEnabled(soundOn && musicOn);
    try {
      localStorage.setItem(MUSIC_PREF_KEY, musicOn ? "on" : "off");
    } catch {
      // Private mode: preference just isn't remembered
    }
  }, [soundOn, musicOn]);

  // Music lives exactly as long as a match is on screen
  useEffect(() => {
    if (!inMatch) return;
    return () => legionAudio.stopMusic(0.8);
  }, [inMatch]);
  careerRef.current = career;

  useEffect(() => {
    let alive = true;
    void loadSave("legion-claim", isCareerStats).then(({ save, signedIn }) => {
      if (!alive) return;
      saverRef.current = createSaver<CareerStats>("legion-claim", { signedIn });
      if (save) setCareer(save.data);
    });
    return () => {
      alive = false;
      saverRef.current?.dispose();
    };
  }, []);

  const announce = useCallback((text: string, durationMs = 2800) => {
    announcementRef.current = { text, until: performance.now() + durationMs };
  }, []);

  const buildHud = useCallback((m: MatchState): HudSnapshot => {
    const lb = getLeaderboard(m);
    const pf = m.factions[PLAYER_FACTION_ID];
    const pEntry = lb.find((e) => e.isPlayer);
    const killerEntry = m.killerFactionId
      ? lb.find((e) => e.factionId === m.killerFactionId)
      : null;
    const aliveCommanders = lb.filter((e) => e.alive).length;
    const now = performance.now();
    const banner =
      announcementRef.current && announcementRef.current.until > now
        ? announcementRef.current.text
        : null;

    return {
      phase: m.phase,
      elapsed: m.elapsed,
      aliveCommanders,
      totalCommanders: lb.length,
      playerUnits: pEntry?.unitCount ?? 0,
      playerMaxLevel: pEntry?.maxLevel ?? pf.highestLevel,
      playerPower: pEntry?.powerScore ?? 0,
      formation: pf.formation,
      autoMerge: pf.autoMerge,
      surgeCooldown: pf.surgeCooldown,
      surgeActive: pf.surgeTimer > 0,
      mergePreview: getMergePreview(m, PLAYER_FACTION_ID),
      leaderboard: lb.slice(0, 5),
      announcement: banner,

      streak: pf.streakTimer > 0 ? pf.claimStreak : 0,
      bountyFactionId: m.bountyFactionId,
      respawnsLeft: MAX_PLAYER_RESPAWNS - m.playerRespawns,
      summary: {
        peakArmy: pf.peakArmySize,
        highestLevel: pf.highestLevel,
        assimilated: pf.unitsAssimilated,
        commandersDefeated: pf.commandersDefeated,
        killerName: killerEntry?.name ?? null,
        killerPower: killerEntry?.powerScore ?? 0,
        killerUnits: killerEntry?.unitCount ?? 0,
      },
    };
  }, []);

  const startNewMatch = useCallback(() => {
    const cfg: Partial<MatchConfig> = { mode, rivalCount, mergeCost };
    const seed = (Date.now() & 0x7fffffff) ^ Math.floor(Math.random() * 9999);
    const m = createMatch(seed, cfg);
    matchRef.current = m;
    // The start click is a user gesture, so the browser lets audio begin here
    legionAudio.unlock();
    legionAudio.stopMusic(0.4);
    legionAudio.startMusic();
    legionAudio.play("horn_start", { volume: 0.8 });
    careerRecordedRef.current = false;
    respawnedRef.current = false;
    announcementRef.current = null;
    joyRef.current = { x: 0, y: 0 };
    mouseVecRef.current = { x: 0, y: 0 };
    setHud(buildHud(m));
    setInMatch(true);
  }, [mode, rivalCount, mergeCost, buildHud]);

  const handleMerge = useCallback(() => {
    const m = matchRef.current;
    if (m?.phase !== "playing") return;
    const prev = getMergePreview(m, PLAYER_FACTION_ID);
    if (performMerge(m, PLAYER_FACTION_ID, false) && prev) {
      legionAudio.play("ascend", { volume: 0.8 });
      legionAudio.play("ring", { volume: 0.6, rate: 0.9 + Math.min(prev.toLevel, 20) * 0.02 });
      const def = getLevelDef(prev.toLevel);
      announce(`Ascended to Lv ${prev.toLevel} ${def.name}!`, 2200);
      setHud(buildHud(m));
    }
  }, [announce, buildHud]);

  const handleRespawn = useCallback(() => {
    const m = matchRef.current;
    if (!m || !respawnPlayer(m)) return;
    respawnedRef.current = true;
    careerRecordedRef.current = false;
    legionAudio.unlock();
    legionAudio.startMusic();
    legionAudio.play("horn_start", { volume: 0.7, rate: 1.06 });
    announce("You rise again! Rivals leave you be for 30 seconds", 3200);
    setHud(buildHud(m));
  }, [announce, buildHud]);

  const handleSurge = useCallback(() => {
    const m = matchRef.current;
    if (m?.phase !== "playing") return;
    if (triggerChargeSurge(m, PLAYER_FACTION_ID)) {
      legionAudio.play("unsheathe", { volume: 0.9 });
      legionAudio.play("horn_kill", { volume: 0.25, rate: 1.25 });
      setHud(buildHud(m));
    }
  }, [buildHud]);

  const handleCycleFormation = useCallback(() => {
    const m = matchRef.current;
    if (m?.phase !== "playing") return;
    const f = cycleFormation(m, PLAYER_FACTION_ID);
    legionAudio.play("ui", { volume: 0.6 });
    announce(`Formation: ${FORMATION_NAMES[f]}`, 1500);
    setHud(buildHud(m));
  }, [announce, buildHud]);

  const handleToggleAutoMerge = useCallback(() => {
    const m = matchRef.current;
    if (m?.phase !== "playing") return;
    const on = toggleAutoMerge(m, PLAYER_FACTION_ID);
    legionAudio.play("ui", { volume: 0.6, rate: on ? 1.15 : 0.9 });
    announce(`Auto-merge ${on ? "on" : "off"}`, 1400);
    setHud(buildHud(m));
  }, [announce, buildHud]);

  // Mount PixiJS arena & run deterministic 20 Hz simulation loop
  useEffect(() => {
    if (!inMatch || !stageRef.current) return;

    const view = new ArenaView(stageRef.current, theme, {
      onJoystickMove: (dx, dy) => {
        joyRef.current = { x: dx, y: dy };
      },
      onMouseVector: (dx, dy) => {
        mouseVecRef.current = { x: dx, y: dy };
      },
    });
    view.setMouseFollow(mouseFollow);
    viewRef.current = view;
    void view.init();

    let rafId = 0;
    let lastTs = performance.now();
    let acc = 0;
    let hudTimer = 0;
    let combatHeat = 0;
    let lastPhase = matchRef.current?.phase;

    const frame = (ts: number) => {
      rafId = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (ts - lastTs) / 1000);
      lastTs = ts;

      const m = matchRef.current;
      if (!m) return;

      // Combine touch joystick, keyboard, and optional mouse-follow steering
      let mx = joyRef.current.x;
      let my = joyRef.current.y;
      if (mx === 0 && my === 0 && keysRef.current.size > 0) {
        if (keysRef.current.has("ArrowLeft") || keysRef.current.has("KeyA")) mx -= 1;
        if (keysRef.current.has("ArrowRight") || keysRef.current.has("KeyD")) mx += 1;
        if (keysRef.current.has("ArrowUp") || keysRef.current.has("KeyW")) my -= 1;
        if (keysRef.current.has("ArrowDown") || keysRef.current.has("KeyS")) my += 1;
      }
      if (mx === 0 && my === 0) {
        mx = mouseVecRef.current.x;
        my = mouseVecRef.current.y;
      }

      // Positional audio follows your Commander (or your killer while the camera does)
      const ear =
        m.units.find((u) => u.factionId === PLAYER_FACTION_ID && u.isCommander) ??
        (m.killerFactionId
          ? m.units.find((u) => u.factionId === m.killerFactionId && u.isCommander)
          : undefined);
      const listenX = ear?.x ?? m.worldSize / 2;
      const listenY = ear?.y ?? m.worldSize / 2;
      legionAudio.setListener(listenX, listenY);
      combatHeat *= Math.exp(-dt / 1.5);

      if (m.phase === "playing" || m.phase === "defeat-cinematic") {
        acc += dt;

        while (acc >= FIXED_DT) {
          acc -= FIXED_DT;
          view.capturePrev(m);
          stepMatch(m, { moveX: mx, moveY: my }, FIXED_DT);
          view.pushEvents(m.events);

          for (const ev of m.events) {
            if (ev.type === "commander-killed") {
              // With 24+ warlords only fights you are in make the banner
              if (ev.killerName !== "You" && ev.victimName !== "You") {
                legionAudio.play("roar", { x: ev.x, y: ev.y, volume: 0.6, rate: 0.85 });
                continue;
              }
              legionAudio.play("horn_kill", {
                volume: 0.9,
                rate: ev.victimName === "You" ? 0.78 : 1,
              });
              announce(
                `${ev.killerName} claimed ${ev.victimName}'s legion (+${ev.absorbedCount})`,
                3200,
              );
            } else if (ev.type === "boss-killed") {
              legionAudio.play("roar", { x: ev.x, y: ev.y, volume: 1, rate: 0.7 });
              if (ev.killerName !== "You") continue;
              legionAudio.play("horn_kill", { volume: 0.7, rate: 1.1 });
              announce(`${ev.killerName} slew ${ev.bossName} (+3 Lv ${ev.rewardLevel})`, 3000);
            } else if (ev.type === "streak" && ev.factionId === PLAYER_FACTION_ID) {
              legionAudio.play("coin", { volume: 0.9, rate: 1 + Math.min(0.6, ev.count / 80) });
              legionAudio.play("ring", { volume: 0.5, rate: 1.1 + Math.min(0.5, ev.count / 100) });
            } else if (ev.type === "bounty") {
              if (ev.killerName === "You") {
                legionAudio.play("horn_kill", { volume: 1 });
                legionAudio.play("coin", { volume: 1, rate: 0.9 });
                announce(`Bounty claimed on ${ev.victimName}! +${ev.reward} elite troops`, 3400);
              } else {
                announce(`${ev.killerName} took the bounty on ${ev.victimName}`, 2600);
              }
            } else if (ev.type === "shrine-ascend" && ev.factionId === PLAYER_FACTION_ID) {
              legionAudio.play("ascend", { volume: 0.9, rate: 0.9 });
              announce(`Shrine ascension: Lv ${ev.newLevel}!`, 2400);
            } else if (ev.type === "convert-done") {
              // Your claims chime up the scale as a streak builds
              const mine = ev.factionId === PLAYER_FACTION_ID;
              const streak = m.factions[PLAYER_FACTION_ID]?.claimStreak ?? 0;
              legionAudio.playThrottled("claim", mine ? 70 : 200, {
                x: ev.x,
                y: ev.y,
                volume: mine ? 0.55 : 0.25,
                rate: mine ? 1 + Math.min(0.5, streak * 0.025) : 0.9,
              });
            } else if (ev.type === "merge" && ev.factionId === PLAYER_FACTION_ID) {
              legionAudio.play("ascend", { volume: 0.7 });
              legionAudio.play("ring", {
                volume: 0.5,
                rate: 0.9 + Math.min(ev.toLevel, 20) * 0.02,
              });
            } else if (ev.type === "surge" && ev.factionId !== PLAYER_FACTION_ID) {
              legionAudio.play("unsheathe", { x: ev.x, y: ev.y, volume: 0.6 });
            } else if (ev.type === "hit") {
              const near = Math.hypot(ev.x - listenX, ev.y - listenY) < 900;
              if (near) combatHeat += ev.level >= 8 || ev.cleave ? 1.4 : 1;
              const kind =
                ev.crit || ev.level >= 12
                  ? "clash"
                  : ev.cleave || ev.level >= 4
                    ? "slash"
                    : "swing";
              legionAudio.playCombat(
                kind,
                ev.x,
                ev.y,
                ev.crit ? 0.95 : 0.55 + Math.min(0.35, ev.level * 0.02),
              );
            }
          }
        }
      }

      legionAudio.setCombatIntensity(Math.min(1, combatHeat / 14), dt);
      if (m.phase !== lastPhase) {
        if (m.phase === "victory") {
          legionAudio.play("horn_kill", { volume: 1, rate: 1.12 });
          legionAudio.stopMusic(4);
        } else if (m.phase === "defeat") {
          legionAudio.stopMusic(3);
        }
        lastPhase = m.phase;
      }

      view.render(m, dt, Math.min(1, acc / FIXED_DT));

      hudTimer += dt;
      if (hudTimer >= 0.16) {
        hudTimer = 0;
        if (minimapRef.current) drawMinimap(minimapRef.current, m);
        if (!careerRecordedRef.current && (m.phase === "victory" || m.phase === "defeat")) {
          careerRecordedRef.current = true;
          const pf = m.factions[PLAYER_FACTION_ID];
          const prev = careerRef.current;
          const nextCareer: CareerStats = {
            version: 1,
            victories: prev.victories + (m.phase === "victory" ? 1 : 0),
            matchesPlayed: prev.matchesPlayed + (respawnedRef.current ? 0 : 1),
            bestPeakArmy: Math.max(prev.bestPeakArmy, pf.peakArmySize),
            highestLevel: Math.max(prev.highestLevel, pf.highestLevel),
            totalAssimilated: prev.totalAssimilated + pf.unitsAssimilated,
            totalCommandersClaimed: prev.totalCommandersClaimed + pf.commandersDefeated,
          };
          setCareer(nextCareer);
          saverRef.current?.save(nextCareer);
        }
        setHud(buildHud(m));
      }
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      view.destroy();
      viewRef.current = null;
    };
  }, [inMatch, theme, announce, buildHud, mouseFollow]);

  useEffect(() => {
    viewRef.current?.setTheme(theme);
  }, [theme]);

  useEffect(() => {
    viewRef.current?.setMouseFollow(mouseFollow);
  }, [mouseFollow]);

  // Keyboard bindings: WASD/Arrows, Space (Surge), E (Merge), Q (Formation), Shift (Auto-Merge)
  useEffect(() => {
    if (!inMatch) return;
    const onDown = (e: KeyboardEvent) => {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
        e.preventDefault();
      }
      if (e.code === "Space") {
        handleSurge();
        return;
      }
      if (e.code === "KeyE") {
        handleMerge();
        return;
      }
      if (e.code === "KeyQ") {
        handleCycleFormation();
        return;
      }
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") {
        handleToggleAutoMerge();
        return;
      }
      keysRef.current.add(e.code);
    };
    const onUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };
    const onContext = (e: MouseEvent) => {
      if (stageRef.current?.contains(e.target as Node)) {
        e.preventDefault();
        handleCycleFormation();
      }
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("contextmenu", onContext);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("contextmenu", onContext);
      keysRef.current.clear();
    };
  }, [inMatch, handleSurge, handleMerge, handleCycleFormation, handleToggleAutoMerge]);

  // --- PRE-MATCH LOBBY ---
  if (!inMatch || !hud) {
    return (
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div className={`${lobbyUi.panel} space-y-5`}>
          <div>
            <h2 className="font-heading text-2xl text-fg">Enter the arena</h2>
            <p className="mt-1 text-sm text-muted">
              A 4800×4800 living battlefield. AI rival commanders hunt, ambush, and merge while you
              fight from a lone Level 1 Thrall to a Level 30 Apex Sovereign.
            </p>
          </div>

          <div className="space-y-4">
            <div className="space-y-2">
              <p className={lobbyUi.label}>Victory rule</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setMode("conquest")}
                  className={lobbyUi.chip(mode === "conquest")}
                >
                  Conquest (claim all rivals)
                </button>
                <button
                  type="button"
                  onClick={() => setMode("timed")}
                  className={lobbyUi.chip(mode === "timed")}
                >
                  10-min dominance
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <p className={lobbyUi.label}>Rival commanders</p>
              <div className="flex flex-wrap gap-2">
                {[12, 24, 36].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRivalCount(n)}
                    className={lobbyUi.chip(rivalCount === n)}
                  >
                    {n} rivals
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className={lobbyUi.label}>Ascension merge cost</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setMergeCost(3)}
                  className={lobbyUi.chip(mergeCost === 3)}
                >
                  3-to-1 (Standard)
                </button>
                <button
                  type="button"
                  onClick={() => setMergeCost(5)}
                  className={lobbyUi.chip(mergeCost === 5)}
                >
                  5-to-1 (Hardcore)
                </button>
              </div>
            </div>
          </div>

          <button type="button" onClick={startNewMatch} className={`${lobbyUi.button} w-full`}>
            Claim the battlefield
          </button>
        </div>

        <div className="space-y-4">
          <div className={lobbyUi.panel}>
            <h3 className="font-heading text-lg text-fg">Laws of the arena</h3>
            <ul className="mt-2 space-y-2 text-sm text-muted">
              <li>
                <strong className="text-fg">Total assimilation:</strong> Defeated enemies kneel for
                0.6 s and rise in your colours.
              </li>
              <li>
                <strong className="text-fg">Commander takeover:</strong> Slay a rival commander to
                immediately absorb their entire surviving army. If you fall, your army marches away
                under your killer.
              </li>
              <li>
                <strong className="text-fg">Exponential tiers (Lv 1–30):</strong> One Level 2
                Militia defeats five Level 1 Thralls. Merge groups or hold Ascend Shrines to climb
                through 6 tiers.
              </li>
            </ul>
          </div>

          <div className={lobbyUi.panel}>
            <h3 className="font-heading text-lg text-fg">Controls</h3>
            <p className="mt-1.5 text-sm text-muted">
              <strong className="text-fg">Move:</strong> Drag anywhere (floating joystick) or WASD /
              Arrows.
              <br />
              <strong className="text-fg">Merge:</strong> E ·{" "}
              <strong className="text-fg">Charge Surge:</strong> Space ·{" "}
              <strong className="text-fg">Formation:</strong> Q or Right-click ·{" "}
              <strong className="text-fg">Auto-merge:</strong> on by default; Shift toggles it.
            </p>
          </div>

          {career.matchesPlayed > 0 && (
            <div className={lobbyUi.panel}>
              <h3 className="font-heading text-lg text-fg">Your legion record</h3>
              <dl className="mt-2 grid grid-cols-2 gap-2.5 text-sm">
                <div>
                  <dt className="text-muted">Conquests won</dt>
                  <dd className="font-semibold text-fg">
                    {career.victories} / {career.matchesPlayed}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Highest level</dt>
                  <dd className="font-semibold text-fg">
                    Lv {career.highestLevel} ({getLevelDef(career.highestLevel).name})
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Peak army</dt>
                  <dd className="font-semibold text-fg">{career.bestPeakArmy}</dd>
                </div>
                <div>
                  <dt className="text-muted">Total claimed</dt>
                  <dd className="font-semibold text-fg">{career.totalAssimilated}</dd>
                </div>
              </dl>
            </div>
          )}
        </div>
      </div>
    );
  }

  const maxTier = getLevelDef(hud.playerMaxLevel);

  // --- ACTIVE OPEN ARENA ---
  return (
    <div className="space-y-3">
      <div className="relative h-[74vh] min-h-[480px] w-full overflow-hidden rounded-md bg-[#161920] ring-1 ring-line">
        {/* PixiJS 4800x4800 open arena canvas */}
        <div ref={stageRef} className="h-full w-full" />

        {/* TOP-LEFT: Live Minimap */}
        <div className="pointer-events-none absolute top-3 left-3 overflow-hidden rounded-md ring-1 ring-white/20">
          <canvas ref={minimapRef} width={124} height={124} className="block" />
        </div>

        {/* TOP-CENTER: Match Status Bar */}
        <div className="pointer-events-none absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-4 rounded-md bg-[#0f131b]/85 px-4 py-1.5 text-xs font-medium text-white ring-1 ring-white/15 sm:text-sm">
          <span>
            Commanders{" "}
            <strong>
              {hud.aliveCommanders}/{hud.totalCommanders}
            </strong>
          </span>
          <span>
            Army <strong className="text-[#22d3ee]">{hud.playerUnits}</strong>
          </span>
          <span style={{ color: TIER_COLORS[maxTier.tier].css }}>
            Lv {hud.playerMaxLevel} {maxTier.name}
          </span>
          <span className="text-white/70">{formatClock(hud.elapsed)}</span>

          {hud.streak >= 2 && (
            <span className="font-bold text-[#f4c430]">x{hud.streak} streak</span>
          )}
        </div>

        {/* TOP-RIGHT: Live Top-5 Leaderboard */}
        <div className="pointer-events-none absolute top-3 right-3 hidden w-48 rounded-md bg-[#0f131b]/85 p-2.5 text-xs text-white ring-1 ring-white/15 sm:block">
          <p className="mb-1.5 font-semibold text-white/70">Legion power</p>
          <ol className="space-y-1">
            {hud.leaderboard.map((entry, idx) => (
              <li
                key={entry.factionId}
                className={`flex items-center justify-between gap-2 ${
                  entry.isPlayer ? "font-bold text-[#22d3ee]" : "text-white/85"
                } ${!entry.alive ? "line-through opacity-45" : ""}`}
              >
                <span className="flex items-center gap-1.5 truncate">
                  <span
                    className="inline-block h-2 w-2 shrink-0 rounded-sm"
                    style={{ backgroundColor: entry.colorCss }}
                  />
                  {idx + 1}. {entry.name}
                  {entry.factionId === hud.bountyFactionId && (
                    <span
                      className="text-[#f4c430]"
                      title="Bounty: claim this Commander for +5 elite troops"
                    >
                      ★
                    </span>
                  )}
                </span>
                <span className="shrink-0 tabular-nums">
                  {entry.unitCount} · L{entry.maxLevel}
                </span>
              </li>
            ))}
          </ol>
        </div>

        {/* EVENT ANNOUNCEMENT BANNER */}
        {hud.announcement && hud.phase === "playing" && (
          <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 rounded-md bg-[#0f131b]/90 px-4 py-1.5 text-sm font-semibold text-[#f4c430] ring-1 ring-[#f4c430]/45">
            {hud.announcement}
          </div>
        )}

        {/* DEFEAT CINEMATIC BANNER (3-second zoom-out as army marches away) */}
        {hud.phase === "defeat-cinematic" && (
          <div className="pointer-events-none absolute inset-x-0 bottom-20 flex justify-center">
            <div className="rounded-md bg-[#0f131b]/92 px-5 py-3 text-center text-white ring-1 ring-red-500/60">
              <p className="font-heading text-xl text-red-400">Your Commander has fallen</p>
              <p className="mt-0.5 text-xs text-white/80">
                Your surviving legion now marches under {hud.summary.killerName ?? "your killer"}...
              </p>
            </div>
          </div>
        )}

        {/* BOTTOM-RIGHT: Action Buttons (Merge, Charge Surge, Formation, Auto-Merge) */}
        {hud.phase === "playing" && (
          <div className="absolute right-3 bottom-3 flex flex-col items-end gap-2">
            {hud.mergePreview && (
              <button
                type="button"
                onClick={handleMerge}
                className="rounded-[5px] bg-[#f4c430] px-4 py-2 text-sm font-bold text-[#0b0e14] shadow-[inset_0_-2px_0_rgb(0_0_0/0.25)] transition-transform hover:brightness-110 active:translate-y-px"
              >
                Ascend: {hud.mergePreview.required}× Lv{hud.mergePreview.fromLevel} → Lv
                {hud.mergePreview.toLevel} (E)
              </button>
            )}

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={handleSurge}
                disabled={hud.surgeCooldown > 0}
                className="rounded-[5px] bg-[#0f131b]/90 px-3.5 py-2 text-xs font-semibold text-white ring-1 ring-[#22d3ee]/60 transition-colors hover:bg-[#1e293b] disabled:opacity-50"
              >
                {hud.surgeActive
                  ? "Surging!"
                  : hud.surgeCooldown > 0
                    ? `Surge (${Math.ceil(hud.surgeCooldown)}s)`
                    : "Charge surge (Space)"}
              </button>

              <button
                type="button"
                onClick={handleCycleFormation}
                className="rounded-[5px] bg-[#0f131b]/90 px-3 py-2 text-xs font-semibold text-white ring-1 ring-white/25 transition-colors hover:bg-[#1e293b]"
              >
                {FORMATION_NAMES[hud.formation]} (Q)
              </button>

              <button
                type="button"
                onClick={handleToggleAutoMerge}
                className={`rounded-[5px] px-3 py-2 text-xs font-semibold ring-1 transition-colors ${
                  hud.autoMerge
                    ? "bg-[#22d3ee] text-[#0b0e14] ring-[#22d3ee]"
                    : "bg-[#0f131b]/90 text-white ring-white/25 hover:bg-[#1e293b]"
                }`}
              >
                Auto-merge: {hud.autoMerge ? "On" : "Off"}
              </button>
            </div>
          </div>
        )}

        {/* VICTORY / DEFEAT POST-MATCH SUMMARY */}
        {(hud.phase === "victory" || hud.phase === "defeat") && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0b0e14]/85 p-5">
            <div className={`${lobbyUi.panel} w-full max-w-md space-y-4`}>
              <div>
                <p className={lobbyUi.label}>
                  {hud.phase === "victory" ? "Conquest complete" : "Legion claimed"}
                </p>
                <h2 className="mt-1 font-heading text-3xl text-fg">
                  {hud.phase === "victory"
                    ? "The arena kneels to you"
                    : `Fallen to ${hud.summary.killerName ?? "a rival"}`}
                </h2>
                <p className="mt-1 text-sm text-muted">
                  {hud.phase === "victory"
                    ? `Every rival commander fell in ${formatClock(hud.elapsed)}.`
                    : `Your army joined ${hud.summary.killerName ?? "your killer"}'s ranks (${hud.summary.killerUnits} units, ${hud.summary.killerPower.toLocaleString()} power).`}
                </p>
              </div>

              <dl className="grid grid-cols-2 gap-3 border-y border-line py-3 text-sm">
                <div>
                  <dt className="text-muted">Peak army size</dt>
                  <dd className="font-semibold text-fg">{hud.summary.peakArmy}</dd>
                </div>
                <div>
                  <dt className="text-muted">Highest level</dt>
                  <dd className="font-semibold text-fg">
                    Lv {hud.summary.highestLevel} ({getLevelDef(hud.summary.highestLevel).name})
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Units assimilated</dt>
                  <dd className="font-semibold text-fg">{hud.summary.assimilated}</dd>
                </div>
                <div>
                  <dt className="text-muted">Commanders claimed</dt>
                  <dd className="font-semibold text-fg">{hud.summary.commandersDefeated}</dd>
                </div>
              </dl>

              <div className="flex flex-wrap gap-2">
                {hud.phase === "defeat" && hud.respawnsLeft > 0 && (
                  <button type="button" onClick={handleRespawn} className={lobbyUi.button}>
                    Rise again ({hud.respawnsLeft} left)
                  </button>
                )}
                <button
                  type="button"
                  onClick={startNewMatch}
                  className={
                    hud.phase === "defeat" && hud.respawnsLeft > 0
                      ? lobbyUi.secondaryButton
                      : lobbyUi.button
                  }
                >
                  Fight again
                </button>
                <button
                  type="button"
                  onClick={() => {
                    matchRef.current = null;
                    setInMatch(false);
                    setHud(null);
                  }}
                  className={lobbyUi.secondaryButton}
                >
                  Change settings
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom strip outside canvas */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>
          Drag or WASD to steer · Badge outline: green = prey, amber = even, red = danger · ★ =
          bounty · Gold arrow = Shrine · Orange = Mini-Boss
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMusicOn((v) => !v)}
            className={lobbyUi.chip(musicOn)}
            title="Medieval score (CC0). The site sound switch mutes everything."
          >
            Music: {musicOn ? "On" : "Off"}
          </button>
          <button
            type="button"
            onClick={() => setMouseFollow((v) => !v)}
            className={lobbyUi.chip(mouseFollow)}
          >
            Mouse follow: {mouseFollow ? "On" : "Off"}
          </button>
          <button
            type="button"
            onClick={() => {
              matchRef.current = null;
              setInMatch(false);
              setHud(null);
            }}
            className={lobbyUi.quietButton}
          >
            Leave match
          </button>
        </div>
      </div>
    </div>
  );
}
