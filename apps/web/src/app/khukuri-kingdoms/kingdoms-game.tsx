"use client";

import {
  Ai,
  BUILD_MENU,
  BUILDINGS,
  type Building,
  type BuildingKind,
  type Cost,
  costText,
  type Difficulty,
  ERAS,
  type Era,
  Game,
  type GameEvent,
  MISSION_WAVES,
  type Mode,
  type QueueItem,
  RESOURCES,
  type Res,
  type Stock,
  TICK_MS,
  UNIT_NAMES,
  UNITS,
  type Unit,
  type UnitKind,
} from "@khelghar/khukuri-kingdoms";
import type { SoundRecipe } from "@khelghar/themes";
import { useCallback, useEffect, useRef, useState } from "react";
import { useGameStage } from "@/components/game-stage";
import { ChoiceRow } from "@/components/lobby/play-modes";
import { lobbyUi } from "@/components/lobby/ui";
import { useTheme } from "@/components/theme/theme-provider";
import { countPlay } from "@/lib/count-play";
import { playSound } from "@/lib/sound";
import * as S from "./sounds";
import type { TapInfo, ViewFrame, WorldView } from "./world-view";

const ui = {
  panel: lobbyUi.panel,
  button: lobbyUi.button,
  quiet:
    "rounded-[4px] bg-surface-2 px-3 py-1.5 text-sm font-semibold text-fg ring-1 ring-line transition hover:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-40",
  action:
    "flex min-h-14 flex-col items-start justify-center rounded-[5px] bg-surface-2 px-3 py-2 text-left ring-1 ring-line transition hover:ring-accent disabled:cursor-not-allowed disabled:opacity-40",
  label: lobbyUi.label,
  chip: "pointer-events-auto rounded-[4px] bg-bg/80 px-2.5 py-1 text-xs font-semibold text-fg ring-1 ring-line backdrop-blur",
};

const RES_LABEL: Record<Res, string> = {
  rice: "Rice",
  timber: "Timber",
  stone: "Stone",
  salt: "Salt",
};

const DIFFICULTIES = [
  { id: "easy", label: "Easy" },
  { id: "normal", label: "Normal" },
  { id: "hard", label: "Hard" },
] as const;

const MODES = [
  { id: "mission", label: "Mission: Hold the ridge" },
  { id: "skirmish", label: "Skirmish vs the computer" },
] as const;

type Screen = "menu" | "play";

type SelInfo =
  | { type: "none" }
  | {
      type: "units";
      own: boolean;
      counts: Partial<Record<UnitKind, number>>;
      villagers: number;
      soldiers: number;
      title: string;
      hp: number;
      maxHp: number;
      task: string;
    }
  | {
      type: "building";
      own: boolean;
      id: number;
      kind: BuildingKind;
      name: string;
      hp: number;
      maxHp: number;
      done: boolean;
      progress: number;
      queue: QueueItem[];
      qPct: number;
      blurb: string;
      farmer: boolean;
    };

interface Hud {
  stock: Stock;
  era: Era;
  pop: number;
  cap: number;
  time: number;
  nextWave: number | null;
  wave: number;
  idle: number;
  army: number;
  sel: SelInfo;
  paused: boolean;
  mode: Mode;
}

interface Toast {
  id: number;
  text: string;
  tone: "info" | "bad" | "good";
}

interface EndInfo {
  won: boolean;
  reason: string;
  time: number;
  gathered: number;
  trained: number;
  lost: number;
  killed: number;
}

const fmtTime = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

const taskOf = (u: Unit) => {
  switch (u.order.kind) {
    case "idle":
      return "Idle";
    case "move":
      return u.order.attackMove ? "Charging" : "Walking";
    case "attack":
      return "Fighting";
    case "gather":
      return u.order.res === "timber" ? "Cutting timber" : "Breaking stone";
    case "farm":
      return "Farming rice";
    case "build":
      return "Building";
  }
};

export function KhukuriKingdomsGame() {
  const { theme, soundOn } = useTheme();
  const { full } = useGameStage();
  const [screen, setScreen] = useState<Screen>("menu");
  const [mode, setMode] = useState<Mode>("mission");
  const [difficulty, setDifficulty] = useState<Difficulty>("normal");
  const [hud, setHud] = useState<Hud | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [end, setEnd] = useState<EndInfo | null>(null);
  const [placing, setPlacingState] = useState<BuildingKind | null>(null);
  const [aim, setAimState] = useState<"charge" | "rally" | null>(null);
  const [ghostSet, setGhostSet] = useState(false);
  const [coarse, setCoarse] = useState(false);
  const [runId, setRunId] = useState(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<WorldView | null>(null);
  const gameRef = useRef<Game | null>(null);
  const aiRef = useRef<Ai | null>(null);
  const selRef = useRef<Set<number>>(new Set());
  const placingRef = useRef<BuildingKind | null>(null);
  const aimRef = useRef<"charge" | "rally" | null>(null);
  const ghostRef = useRef<ViewFrame["ghost"]>(null);
  const accRef = useRef(0);
  const pausedRef = useRef(false);
  const themeRef = useRef(theme);
  const soundRef = useRef(soundOn);
  const lastSound = useRef<Record<string, number>>({});
  const lastAlert = useRef(-999);
  const toastId = useRef(1);
  const idleCycle = useRef(0);

  useEffect(() => {
    themeRef.current = theme;
    viewRef.current?.setTheme(theme);
  }, [theme]);
  useEffect(() => {
    soundRef.current = soundOn;
  }, [soundOn]);
  useEffect(() => {
    const mq = window.matchMedia("(pointer: coarse)");
    const set = () => setCoarse(mq.matches);
    set();
    mq.addEventListener("change", set);
    return () => mq.removeEventListener("change", set);
  }, []);

  const sound = useCallback((r: SoundRecipe, key?: string, gapMs = 0) => {
    if (!soundRef.current) return;
    if (key) {
      const now = performance.now();
      if (now - (lastSound.current[key] ?? 0) < gapMs) return;
      lastSound.current[key] = now;
    }
    playSound(r);
  }, []);

  const toast = useCallback((text: string, tone: Toast["tone"] = "info") => {
    const id = toastId.current++;
    setToasts((t) => [...t.slice(-2), { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3600);
  }, []);

  const setPlacing = (k: BuildingKind | null) => {
    placingRef.current = k;
    ghostRef.current = null;
    setGhostSet(false);
    setPlacingState(k);
  };
  const setAim = (a: "charge" | "rally" | null) => {
    aimRef.current = a;
    setAimState(a);
  };

  // ------------------------------------------------------------- HUD snapshot

  const refreshHud = useCallback(() => {
    const g = gameRef.current;
    if (!g) return;
    const sel = selRef.current;
    for (const id of [...sel]) if (!g.get(id)) sel.delete(id);
    const picked = [...sel].map((id) => g.get(id)!).filter(Boolean);
    let info: SelInfo = { type: "none" };
    const units = picked.filter((e): e is Unit => "kind" in e && !("size" in e));
    const b = picked.find((e): e is Building => "size" in e);
    if (units.length) {
      const counts: Partial<Record<UnitKind, number>> = {};
      for (const u of units) counts[u.kind] = (counts[u.kind] ?? 0) + 1;
      const first = units[0];
      info = {
        type: "units",
        own: first.owner === 0,
        counts,
        villagers: counts.villager ?? 0,
        soldiers: units.length - (counts.villager ?? 0),
        title:
          units.length === 1 ? g.unitName(first.owner, first.kind) : `${units.length} selected`,
        hp: units.reduce((a, u) => a + u.hp, 0),
        maxHp: units.reduce((a, u) => a + u.maxHp, 0),
        task: units.length === 1 ? taskOf(first) : "",
      };
    } else if (b) {
      const item = b.queue[0];
      const need =
        item === undefined
          ? 1
          : item === "era"
            ? ERAS[Math.min(3, g.players[b.owner].era + 1) as Era].researchS
            : UNITS[item].trainS;
      info = {
        type: "building",
        own: b.owner === 0,
        id: b.id,
        kind: b.kind,
        name: b.owner === 1 && b.kind === "hall" ? "Company headquarters" : BUILDINGS[b.kind].name,
        hp: b.hp,
        maxHp: b.maxHp,
        done: b.done,
        progress: b.progress,
        queue: [...b.queue],
        qPct: Math.min(1, b.qTime / need),
        blurb: BUILDINGS[b.kind].blurb,
        farmer: b.kind === "field" && !!g.farmerOf(b),
      };
    }
    const mine = [...g.units.values()].filter((u) => u.owner === 0);
    setHud({
      stock: { ...g.players[0].stock },
      era: g.players[0].era,
      pop: g.popUsed(0),
      cap: g.popCap(0),
      time: g.time,
      nextWave: g.nextWaveIn(),
      wave: g.waveIndex,
      idle: mine.filter((u) => u.kind === "villager" && u.order.kind === "idle").length,
      army: mine.filter((u) => u.kind !== "villager").length,
      sel: info,
      paused: pausedRef.current,
      mode: g.mode,
    });
  }, []);

  // ------------------------------------------------------------- game loop

  const handleEvents = useCallback(
    (evs: GameEvent[]) => {
      const g = gameRef.current!;
      viewRef.current?.onEvents(evs);
      for (const e of evs) {
        switch (e.type) {
          case "shot":
            sound(e.ranged ? S.BOW : S.CLASH, e.ranged ? "bow" : "clash", 90);
            break;
          case "built":
            if (e.owner === 0) {
              sound(S.BUILT, "built", 200);
              toast(`${BUILDINGS[e.kind].name} is ready.`, "good");
            }
            break;
          case "trained":
            if (e.owner === 0) sound(S.TRAINED, "trained", 200);
            break;
          case "era":
            if (e.owner === 0) {
              sound(S.ERA);
              toast(
                `Your village is now a ${ERAS[e.era].name.toLowerCase()} (${ERAS[e.era].nepali}).`,
                "good",
              );
            } else
              toast(`The Company camp has moved up to the ${ERAS[e.era].name.toLowerCase()} era.`);
            break;
          case "wave":
            sound(S.DRUM);
            toast(
              `Company column ${e.index + 1} of ${MISSION_WAVES.length} is marching on the ridge: ${e.count} soldiers.`,
              "bad",
            );
            break;
          case "attacked":
            if (e.owner === 0 && g.time - lastAlert.current > 20) {
              lastAlert.current = g.time;
              sound(S.DRUM, "drum", 4000);
              toast("Your village is under attack!", "bad");
            }
            break;
          case "end": {
            const p = g.players[0];
            const won = e.winner === 0;
            sound(won ? S.WIN : S.LOSE);
            setEnd({
              won,
              reason: g.outcome?.reason ?? "",
              time: g.time,
              gathered: Math.round(p.gathered),
              trained: p.trained,
              lost: p.lost,
              killed: p.killed,
            });
            break;
          }
        }
      }
    },
    [sound, toast],
  );

  const advance = useCallback(
    (dtMs: number) => {
      const g = gameRef.current;
      if (!g || pausedRef.current || g.outcome) return;
      accRef.current += Math.min(dtMs, 250);
      let evs: GameEvent[] = [];
      while (accRef.current >= TICK_MS) {
        accRef.current -= TICK_MS;
        g.step();
        aiRef.current?.think();
        if (g.events.length) evs = evs.concat(g.events);
        if (g.outcome) break;
      }
      if (evs.length) handleEvents(evs);
    },
    [handleEvents],
  );

  // ------------------------------------------------------------- input

  const selectOnly = (ids: number[]) => {
    selRef.current = new Set(ids);
    setAim(null);
    refreshHud();
  };

  const command = useCallback(
    (c: Parameters<Game["command"]>[1]) => {
      const g = gameRef.current;
      if (!g) return false;
      const err = g.command(0, c);
      if (err) {
        sound(S.NOPE);
        toast(err, "bad");
        return false;
      }
      sound(S.ORDER, "order", 120);
      refreshHud();
      return true;
    },
    [refreshHud, sound, toast],
  );

  const ownUnitsSelected = () => {
    const g = gameRef.current!;
    return [...selRef.current].filter((id) => g.units.get(id)?.owner === 0);
  };

  const ghostAt = (kind: BuildingKind, x: number, y: number) => {
    const g = gameRef.current!;
    const size = BUILDINGS[kind].size;
    const tx = Math.floor(x - size / 2 + 0.5);
    const ty = Math.floor(y - size / 2 + 0.5);
    return { kind, tx, ty, ok: g.canPlace(kind, tx, ty) && g.canAfford(0, BUILDINGS[kind].cost) };
  };

  const placeGhost = () => {
    const gh = ghostRef.current;
    if (!gh) return;
    const villagers = ownUnitsSelected().filter(
      (id) => gameRef.current!.units.get(id)?.kind === "villager",
    );
    if (command({ type: "build", units: villagers, kind: gh.kind, tx: gh.tx, ty: gh.ty }))
      setPlacing(null);
  };

  const onTap = (x: number, y: number, info: TapInfo) => {
    const g = gameRef.current;
    if (!g || g.outcome) return;
    const kind = placingRef.current;
    if (kind) {
      if (info.button === 2) return setPlacing(null);
      ghostRef.current = ghostAt(kind, x, y);
      setGhostSet(true);
      if (!info.touch) placeGhost();
      return;
    }
    const own = ownUnitsSelected();
    const aimMode = aimRef.current;
    if (aimMode === "charge") {
      setAim(null);
      const soldiers = own.filter((id) => g.units.get(id)?.kind !== "villager");
      command({ type: "move", units: soldiers.length ? soldiers : own, x, y, attackMove: true });
      return;
    }
    if (aimMode === "rally") {
      setAim(null);
      const b = [...selRef.current]
        .map((id) => g.buildings.get(id))
        .find((bb) => bb && bb.owner === 0);
      if (b) command({ type: "rally", building: b.id, x, y });
      return;
    }
    const hit = g.entityAt(x, y, info.touch ? 0.75 : 0.6);
    const hitOwnUnit = hit && !("size" in hit) && hit.owner === 0;
    if (info.button === 2) {
      if (own.length) command({ type: "target", units: own, x, y });
      else {
        const b = [...selRef.current]
          .map((id) => g.buildings.get(id))
          .find((bb) => bb && bb.owner === 0 && BUILDINGS[bb.kind].trains);
        if (b) command({ type: "rally", building: b.id, x, y });
      }
      return;
    }
    if (info.touch && own.length && !hitOwnUnit) {
      // On a phone a tap with people selected is an order.
      command({ type: "target", units: own, x, y });
      return;
    }
    if (!hit) {
      if (!info.shift) selectOnly([]);
      return;
    }
    if (info.double && hitOwnUnit) {
      const near = [...g.units.values()].filter(
        (u) => u.owner === 0 && u.kind === (hit as Unit).kind && Math.hypot(u.x - x, u.y - y) < 12,
      );
      selectOnly(near.map((u) => u.id));
      return;
    }
    if (info.shift && hit.owner === 0) {
      const s = new Set(selRef.current);
      if (s.has(hit.id)) s.delete(hit.id);
      else s.add(hit.id);
      selectOnly([...s]);
    } else selectOnly([hit.id]);
    sound(S.SELECT, "select", 60);
  };

  const onBox = (x0: number, y0: number, x1: number, y1: number, shift: boolean) => {
    const g = gameRef.current;
    if (!g) return;
    const inside = [...g.units.values()].filter(
      (u) => u.owner === 0 && u.x >= x0 && u.x <= x1 && u.y >= y0 && u.y <= y1,
    );
    const ids = inside.map((u) => u.id);
    selectOnly(shift ? [...new Set([...selRef.current, ...ids])] : ids);
    if (ids.length) sound(S.SELECT, "select", 60);
  };

  const onHover = (x: number, y: number) => {
    const kind = placingRef.current;
    if (!kind || coarseRef.current) return;
    ghostRef.current = ghostAt(kind, x, y);
  };
  const coarseRef = useRef(false);
  useEffect(() => {
    coarseRef.current = coarse;
  }, [coarse]);

  // Keep the latest handlers for the view without remounting it.
  const handlers = useRef({ onTap, onBox, onHover });
  useEffect(() => {
    handlers.current = { onTap, onBox, onHover };
  });

  // ------------------------------------------------------------- start / mount

  const start = () => {
    const seed = (Math.random() * 2 ** 31) | 0;
    const g = new Game({ seed, mode, difficulty });
    gameRef.current = g;
    aiRef.current = mode === "skirmish" ? new Ai(g, 1, difficulty) : null;
    selRef.current = new Set();
    accRef.current = 0;
    pausedRef.current = false;
    lastAlert.current = -999;
    setEnd(null);
    setPlacing(null);
    setAim(null);
    countPlay("khukuri-kingdoms");
    setScreen("play");
    setRunId((n) => n + 1);
    toast(
      mode === "mission"
        ? "Grow the village, then make the ridge pass strong. The first column comes at 4:00."
        : "Build up, train soldiers, and bring down the Company headquarters.",
    );
  };

  useEffect(() => {
    if (screen !== "play" || !gameRef.current || !containerRef.current) return;
    let view: WorldView | null = null;
    let cancelled = false;
    const showPass = gameRef.current.mode === "mission";
    const frame = (): ViewFrame => {
      const g = gameRef.current!;
      const selB = [...selRef.current]
        .map((id) => g.buildings.get(id))
        .find((b) => b && b.owner === 0);
      return {
        game: g,
        alpha: accRef.current / TICK_MS,
        selected: selRef.current,
        ghost: ghostRef.current,
        rally: selB?.rally ?? null,
        showPass,
      };
    };
    import("./world-view").then(({ WorldView }) => {
      if (cancelled || !containerRef.current) return;
      view = new WorldView(
        themeRef.current,
        frame,
        {
          tap: (x, y, i) => handlers.current.onTap(x, y, i),
          box: (a, b, c, d, s) => handlers.current.onBox(a, b, c, d, s),
          hover: (x, y) => handlers.current.onHover(x, y),
        },
        advance,
      );
      viewRef.current = view;
      void view.mount(containerRef.current);
    });
    const timer = setInterval(refreshHud, 250);
    refreshHud();
    return () => {
      cancelled = true;
      clearInterval(timer);
      view?.destroy();
      viewRef.current = null;
    };
  }, [screen, runId, advance, refreshHud]);

  // ------------------------------------------------------------- quick actions

  const centerOn = (x: number, y: number) => viewRef.current?.centerOn(x, y);

  const selectIdle = () => {
    const g = gameRef.current;
    if (!g) return;
    const idle = [...g.units.values()].filter(
      (u) => u.owner === 0 && u.kind === "villager" && u.order.kind === "idle",
    );
    if (!idle.length) return toast("No idle villagers. Everyone is busy.");
    const u = idle[idleCycle.current++ % idle.length];
    selectOnly([u.id]);
    centerOn(u.x, u.y);
  };
  const selectArmy = () => {
    const g = gameRef.current;
    if (!g) return;
    const army = [...g.units.values()].filter((u) => u.owner === 0 && u.kind !== "villager");
    if (!army.length) return toast("No soldiers yet. Build a barracks.");
    selectOnly(army.map((u) => u.id));
    const cx = army.reduce((a, u) => a + u.x, 0) / army.length;
    const cy = army.reduce((a, u) => a + u.y, 0) / army.length;
    centerOn(cx, cy);
  };
  const selectHall = () => {
    const h = gameRef.current?.hall(0);
    if (!h) return;
    selectOnly([h.id]);
    centerOn(h.tx + 1.5, h.ty + 1.5);
  };
  const togglePause = () => {
    pausedRef.current = !pausedRef.current;
    refreshHud();
  };

  const keyRef = useRef({ selectIdle, selectArmy, selectHall, togglePause, cancel: () => {} });
  useEffect(() => {
    keyRef.current = {
      selectIdle,
      selectArmy,
      selectHall,
      togglePause,
      cancel: () => {
        if (placingRef.current) setPlacing(null);
        else if (aimRef.current) setAim(null);
        else selectOnly([]);
      },
    };
  });
  useEffect(() => {
    if (screen !== "play") return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      const k = e.key.toLowerCase();
      if (k === "escape") keyRef.current.cancel();
      else if (k === "h") keyRef.current.selectHall();
      else if (k === ".") keyRef.current.selectIdle();
      else if (k === ",") keyRef.current.selectArmy();
      else if (k === "p") keyRef.current.togglePause();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [screen]);

  // ------------------------------------------------------------- render

  if (screen === "menu") {
    return (
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <section className={ui.panel}>
          <h2 className="font-heading text-xl font-bold">Start a game</h2>
          <div className="mt-4 space-y-5">
            <ChoiceRow
              label="What to play"
              value={mode}
              choices={MODES}
              onChange={(m) => setMode(m)}
            />
            <ChoiceRow
              label="Difficulty"
              value={difficulty}
              choices={DIFFICULTIES}
              onChange={(d) => setDifficulty(d)}
            />
            {mode === "mission" ? (
              <div className="space-y-2 text-sm">
                <p className="font-semibold">Hold the ridge</p>
                <p className="text-muted">
                  1814. The East India Company is sending armies into the hills, and your village
                  sits behind a ridge with one low pass. Grow the village, raise towers and a stone
                  fort on the high ground, and turn back eight Company columns. Keep your village
                  hall standing until the last one is beaten.
                </p>
                <p className="text-muted">
                  The village and its people are made up for this game. A campaign about the real
                  defence of Nalapani comes later.
                </p>
              </div>
            ) : (
              <div className="space-y-2 text-sm">
                <p className="font-semibold">Skirmish</p>
                <p className="text-muted">
                  Your hill village against a Company camp in the valley, run by the computer. It
                  gathers, builds and attacks by the same rules as you. Bring down its headquarters
                  to win; lose your village hall and it&apos;s over.
                </p>
              </div>
            )}
            <button type="button" className={ui.button} onClick={start}>
              Start
            </button>
          </div>
        </section>
        <section className={`${ui.panel} text-sm`}>
          <h2 className="font-heading text-lg font-bold">How to play</h2>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-muted">
            <li>
              Villagers farm rice terraces, cut timber in forests and break stone from rocks. They
              carry it to the village hall or a storehouse.
            </li>
            <li>
              Houses give room for more people. A barracks trains khukuri soldiers, and archers once
              you reach the trade town era.
            </li>
            <li>
              Three eras: hill settlement, trade town (salt market, stone ridge forts, archers) and
              kingdom (pagoda temples, tougher soldiers).
            </li>
            <li>
              <span className="font-semibold text-fg">High ground matters.</span> Archers, towers
              and forts on a ridge shoot further and harder; fighting uphill is harder, and walking
              uphill is slower.
            </li>
          </ul>
          <h3 className="mt-4 font-semibold">Phone</h3>
          <p className="text-muted">
            Tap someone to pick them, then tap where they should go or what they should work on or
            attack. Drag to look around, pinch to zoom, hold then drag to pick a group. Double tap a
            soldier to pick everyone like them nearby.
          </p>
          <h3 className="mt-3 font-semibold">Computer</h3>
          <p className="text-muted">
            Left click to pick (drag a box for a group, shift to add), right click to give orders,
            right drag or arrow keys / WASD to look around, wheel to zoom. H: village hall, full
            stop: idle villager, comma: army, P: pause, Esc: cancel.
          </p>
        </section>
      </div>
    );
  }

  const sel = hud?.sel ?? { type: "none" };
  const isMission = hud?.mode === "mission";
  const ownName = (k: UnitKind) => UNIT_NAMES.hill[k];
  const stock = hud?.stock;
  const can = (c: Cost) => !!stock && RESOURCES.every((r) => stock[r] >= (c[r] ?? 0));
  const era = hud?.era ?? 1;

  return (
    <div className={full ? "flex min-h-0 flex-1 flex-col gap-2" : "space-y-3"}>
      <div
        className={
          full
            ? "relative flex min-h-[240px] flex-1 flex-col overflow-hidden rounded-md bg-surface-2 ring-1 ring-line"
            : "relative overflow-hidden rounded-md bg-surface-2 ring-1 ring-line"
        }
      >
        <div
          ref={containerRef}
          className={
            full ? "min-h-[240px] w-full flex-1" : "h-[58vh] min-h-[360px] w-full md:h-[620px]"
          }
        />
        {/* Top bar: resources, people, era, clock. */}
        <div className="pointer-events-none absolute inset-x-2 top-2 flex flex-wrap items-center gap-1.5">
          {stock &&
            RESOURCES.map((r) => (
              <span key={r} className={ui.chip} title={RES_LABEL[r]}>
                <span className="text-muted">{RES_LABEL[r]}</span> {Math.floor(stock[r])}
              </span>
            ))}
          {hud && (
            <>
              <span className={ui.chip} title="People / room">
                {hud.pop}/{hud.cap}
              </span>
              <span className={ui.chip}>
                {ERAS[hud.era].name} ({ERAS[hud.era].nepali})
              </span>
              <span className={ui.chip}>⏱ {fmtTime(hud.time)}</span>
              {hud.nextWave !== null && (
                <span className={`${ui.chip} ${hud.nextWave < 30 ? "text-danger" : ""}`}>
                  Column {hud.wave + 1}/{MISSION_WAVES.length} in {fmtTime(hud.nextWave)}
                </span>
              )}
              {isMission && hud.nextWave === null && !end && (
                <span className={ui.chip}>Last column on the way</span>
              )}
            </>
          )}
          <span className="ml-auto flex gap-1.5">
            <button
              type="button"
              className={ui.chip}
              onClick={() => viewRef.current?.zoomBy(1.2)}
              aria-label="Zoom in"
            >
              ＋
            </button>
            <button
              type="button"
              className={ui.chip}
              onClick={() => viewRef.current?.zoomBy(1 / 1.2)}
              aria-label="Zoom out"
            >
              －
            </button>
            <button type="button" className={ui.chip} onClick={togglePause}>
              {hud?.paused ? "Resume" : "Pause"}
            </button>
          </span>
        </div>
        {/* Messages. */}
        <div className="pointer-events-none absolute inset-x-0 top-12 flex flex-col items-center gap-1.5 px-3">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`max-w-md rounded-[5px] bg-bg/90 px-3 py-1.5 text-center text-sm font-semibold ring-1 backdrop-blur ${
                t.tone === "bad"
                  ? "text-danger ring-danger/40"
                  : t.tone === "good"
                    ? "text-fg ring-accent/60"
                    : "text-fg ring-line"
              }`}
            >
              {t.text}
            </div>
          ))}
        </div>
        {(placing || aim) && (
          <div className="absolute inset-x-0 bottom-3 flex justify-center px-3">
            <div className="flex flex-wrap items-center justify-center gap-2 rounded-md bg-bg/90 px-3 py-2 text-sm ring-1 ring-line backdrop-blur">
              <span className="font-semibold">
                {placing
                  ? coarse
                    ? ghostSet
                      ? `Move it with another tap, or build the ${BUILDINGS[placing].name.toLowerCase()} here.`
                      : `Tap where the ${BUILDINGS[placing].name.toLowerCase()} should go.`
                    : `Click where the ${BUILDINGS[placing].name.toLowerCase()} should go. Right click to cancel.`
                  : aim === "charge"
                    ? "Tap where to charge. They'll fight anyone on the way."
                    : "Tap where new people should gather."}
              </span>
              {placing && coarse && ghostSet && (
                <button type="button" className={ui.button} onClick={placeGhost}>
                  Build here
                </button>
              )}
              <button
                type="button"
                className={ui.quiet}
                onClick={() => (placing ? setPlacing(null) : setAim(null))}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
        {hud?.paused && !end && (
          <div className="absolute inset-0 flex items-center justify-center bg-bg/40">
            <button type="button" className={ui.button} onClick={togglePause}>
              Resume
            </button>
          </div>
        )}
        {end && (
          <div className="absolute inset-0 flex items-center justify-center bg-bg/70 p-4 backdrop-blur-sm">
            <div className={`${ui.panel} max-w-md text-center`}>
              <h2 className="font-heading text-2xl font-bold">{end.won ? "Victory" : "Defeat"}</h2>
              <p className="mt-1 text-muted">{end.reason}</p>
              <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
                <div className="rounded-[5px] bg-surface-2 p-2">
                  <dt className="text-muted">Time</dt>
                  <dd className="font-semibold">{fmtTime(end.time)}</dd>
                </div>
                <div className="rounded-[5px] bg-surface-2 p-2">
                  <dt className="text-muted">Gathered</dt>
                  <dd className="font-semibold">{end.gathered}</dd>
                </div>
                <div className="rounded-[5px] bg-surface-2 p-2">
                  <dt className="text-muted">Trained</dt>
                  <dd className="font-semibold">{end.trained}</dd>
                </div>
                <div className="rounded-[5px] bg-surface-2 p-2">
                  <dt className="text-muted">Lost / defeated</dt>
                  <dd className="font-semibold">
                    {end.lost} / {end.killed}
                  </dd>
                </div>
              </dl>
              {end.won && isMission && (
                <p className="mt-4 text-sm text-muted">
                  Coming later: the Nalapani campaign. In 1814 Balbhadra Kunwar&apos;s small
                  garrison held the hill fort of Khalanga for a month against a much larger Company
                  army.
                </p>
              )}
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <button type="button" className={ui.button} onClick={start}>
                  Play again
                </button>
                <button type="button" className={ui.quiet} onClick={() => setScreen("menu")}>
                  Back to menu
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom panel: what's selected and what it can do. */}
      <div
        className={`${ui.panel} space-y-3 ${full ? "shrink-0 max-h-[34dvh] overflow-y-auto" : ""}`}
      >
        <div className="flex flex-wrap gap-2">
          <button type="button" className={ui.quiet} onClick={selectIdle}>
            Idle villager{hud ? ` (${hud.idle})` : ""}
          </button>
          <button type="button" className={ui.quiet} onClick={selectArmy}>
            Army{hud ? ` (${hud.army})` : ""}
          </button>
          <button type="button" className={ui.quiet} onClick={selectHall}>
            Village hall
          </button>
          <button type="button" className={`${ui.quiet} ml-auto`} onClick={() => setScreen("menu")}>
            Leave game
          </button>
        </div>

        {sel.type === "none" && (
          <p className="text-sm text-muted">
            {coarse
              ? "Tap a villager, a soldier or a building."
              : "Click a villager, a soldier or a building, or drag a box around a group."}{" "}
            Your villagers work by themselves once you send them to a field, forest or rock.
          </p>
        )}

        {sel.type === "units" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <p className="font-heading text-lg font-bold">{sel.title}</p>
              {sel.task && <p className="text-sm text-muted">{sel.task}</p>}
              <p className="text-sm text-muted">
                Health {Math.ceil(sel.hp)}/{Math.ceil(sel.maxHp)}
              </p>
              {!sel.own && <p className="text-sm text-danger">Company</p>}
            </div>
            {sel.own && Object.keys(sel.counts).length > 1 && (
              <p className="text-sm text-muted">
                {(Object.entries(sel.counts) as [UnitKind, number][])
                  .map(([k, n]) => `${n} ${ownName(k).toLowerCase()}`)
                  .join(", ")}
              </p>
            )}
            {sel.own && (
              <p className="text-sm text-muted">
                {coarse ? "Tap" : "Right click"} the ground to walk, an enemy to attack
                {sel.villagers
                  ? ", a field, forest or rock to work, or a building site to help build"
                  : ""}
                .
              </p>
            )}
            {sel.own && (
              <div className="flex flex-wrap gap-2">
                {sel.soldiers > 0 && (
                  <button
                    type="button"
                    className={ui.quiet}
                    onClick={() => setAim(aim === "charge" ? null : "charge")}
                  >
                    Charge
                  </button>
                )}
                <button
                  type="button"
                  className={ui.quiet}
                  onClick={() => command({ type: "stop", units: ownUnitsSelected() })}
                >
                  Stop
                </button>
                <button type="button" className={ui.quiet} onClick={() => selectOnly([])}>
                  Done (deselect)
                </button>
              </div>
            )}
            {sel.own && sel.villagers > 0 && (
              <div>
                <p className={ui.label}>Build</p>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {BUILD_MENU.map((k) => {
                    const s = BUILDINGS[k];
                    const locked = s.era > era;
                    return (
                      <button
                        type="button"
                        key={k}
                        className={`${ui.action} ${placing === k ? "ring-2 ring-accent" : ""}`}
                        disabled={locked || !can(s.cost)}
                        title={s.blurb}
                        onClick={() => setPlacing(placing === k ? null : k)}
                      >
                        <span className="text-sm font-semibold">{s.name}</span>
                        <span className="text-xs text-muted">
                          {locked ? `${ERAS[s.era].name} era` : costText(s.cost)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {sel.type === "building" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <p className="font-heading text-lg font-bold">{sel.name}</p>
              <p className="text-sm text-muted">
                {sel.done
                  ? `Health ${Math.ceil(sel.hp)}/${sel.maxHp}`
                  : `Being built: ${Math.floor(sel.progress * 100)}%`}
              </p>
              {!sel.own && <p className="text-sm text-danger">Company</p>}
            </div>
            {sel.own && <p className="text-sm text-muted">{sel.blurb}</p>}
            {sel.own && sel.kind === "field" && sel.done && (
              <p className="text-sm text-muted">
                {sel.farmer ? "A villager is farming here." : "Nobody is farming here yet."}
              </p>
            )}
            {sel.own && sel.done && sel.queue.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className={ui.label}>Making</span>
                {sel.queue.map((q, i) => (
                  <span key={i} className="rounded-[4px] bg-surface-2 px-2.5 py-1 ring-1 ring-line">
                    {q === "era" ? `Next era` : ownName(q)}
                    {i === 0 ? ` ${Math.floor(sel.qPct * 100)}%` : ""}
                  </span>
                ))}
                <button
                  type="button"
                  className={ui.quiet}
                  onClick={() => command({ type: "cancel", building: sel.id })}
                >
                  Cancel last
                </button>
              </div>
            )}
            {sel.own && sel.done && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(BUILDINGS[sel.kind].trains ?? []).map((k) => {
                  const u = UNITS[k];
                  const locked = u.era > era;
                  return (
                    <button
                      type="button"
                      key={k}
                      className={ui.action}
                      disabled={locked || !can(u.cost) || sel.queue.includes("era")}
                      onClick={() => command({ type: "train", building: sel.id, kind: k })}
                    >
                      <span className="text-sm font-semibold">
                        Train {ownName(k).toLowerCase()}
                      </span>
                      <span className="text-xs text-muted">
                        {locked ? `${ERAS[u.era].name} era` : costText(u.cost)}
                      </span>
                    </button>
                  );
                })}
                {sel.kind === "hall" && era < 3 && (
                  <button
                    type="button"
                    className={ui.action}
                    disabled={!can(ERAS[(era + 1) as Era].cost) || sel.queue.length > 0}
                    title={ERAS[(era + 1) as Era].blurb}
                    onClick={() => command({ type: "advance", building: sel.id })}
                  >
                    <span className="text-sm font-semibold">
                      Become a {ERAS[(era + 1) as Era].name.toLowerCase()}
                    </span>
                    <span className="text-xs text-muted">
                      {costText(ERAS[(era + 1) as Era].cost)}
                    </span>
                  </button>
                )}
                {BUILDINGS[sel.kind].trains && (
                  <button
                    type="button"
                    className={ui.action}
                    onClick={() => setAim(aim === "rally" ? null : "rally")}
                  >
                    <span className="text-sm font-semibold">Gathering point</span>
                    <span className="text-xs text-muted">Where new people go</span>
                  </button>
                )}
              </div>
            )}
            {sel.own && sel.kind === "hall" && era < 3 && (
              <p className="text-xs text-muted">
                Next: {ERAS[(era + 1) as Era].name} ({ERAS[(era + 1) as Era].nepali}).{" "}
                {ERAS[(era + 1) as Era].blurb}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
