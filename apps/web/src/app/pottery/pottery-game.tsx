"use client";

import {
  type Band,
  type Clay,
  clayProfile,
  dailyNumber,
  dailyOrder,
  dailyShareText,
  describePainting,
  type FiringLabel,
  KILN,
  type Kiln,
  kilnPhaseFor,
  kilnResult,
  LEVEL_COUNT_HANDMADE,
  levelOrder,
  nepalDateKey,
  newClay,
  newKiln,
  type Order,
  orderTarget,
  PAINT_COLORS,
  PATTERNS,
  type PaintColor,
  type Painting,
  type Pattern,
  type Profile,
  paintScore,
  SHAPES,
  setClayHeight,
  shapeClay,
  shapeScore,
  starsFor,
  stepKiln,
  totalScore,
  ZONES,
  type Zone,
} from "@khelghar/pottery";
import { toHex } from "@khelghar/themes";
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { StageSplit, useGameStage } from "@/components/game-stage";
import { lobbyUi } from "@/components/lobby/ui";
import { useTheme } from "@/components/theme/theme-provider";
import { countPlay } from "@/lib/count-play";
import { playSound } from "@/lib/sound";
import { WheelAudio } from "./audio";
import { potteryLook, SOUNDS } from "./look";
import type { PotFrame, Scene, WheelView } from "./wheel-view";

const PROGRESS_KEY = "khelghar:mato:progress";

const ui = {
  panel: lobbyUi.panel,
  button: lobbyUi.button,
  quietButton: lobbyUi.quietButton,
  chip: (on: boolean) =>
    `rounded-[4px] px-3.5 py-1.5 text-sm font-semibold ring-1 transition ${
      on
        ? "bg-accent text-accent-fg ring-accent"
        : "bg-surface-2 text-fg ring-line hover:ring-accent/60"
    }`,
  label: lobbyUi.label,
};

type Phase = "menu" | Scene;
type Play = { kind: "daily"; dateKey: string } | { kind: "level"; n: number };

interface Progress {
  /** Best stars per level number. */
  levels: Record<string, number>;
  /** Best result per daily date. */
  daily: Record<string, { total: number; stars: number }>;
}

interface Result {
  shape: number;
  fire: number;
  firing: FiringLabel;
  paint: number;
  total: number;
  stars: number;
  newBest: boolean;
}

function loadProgress(): Progress {
  try {
    const p = JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? "{}") as Partial<Progress>;
    return { levels: p.levels ?? {}, daily: p.daily ?? {} };
  } catch {
    return { levels: {}, daily: {} };
  }
}

function saveProgress(p: Progress) {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(p));
  } catch {}
}

/** Highest level you may play: one past the last level with at least one star. */
function unlockedLevel(p: Progress) {
  let n = 1;
  while ((p.levels[n] ?? 0) > 0) n++;
  return n;
}

const starText = (n: number) => "★".repeat(n) + "☆".repeat(3 - n);

const FIRING_TEXT: Record<FiringLabel, string> = {
  perfect: "Fired just right",
  good: "Fired well",
  underfired: "A bit underfired",
  scorched: "Scorched in places",
};

function reaction(customer: string, stars: number) {
  const who = customer.replace(/^The /, "the ").replace(/^A /, "a ");
  const name = who.charAt(0).toUpperCase() + who.slice(1);
  if (stars === 3) return `${name} turns it in the light and smiles. "Just what I wanted."`;
  if (stars === 2) return `${name} is happy with it and pays with a nod.`;
  if (stars === 1) return `${name} takes it, but says the next one could be closer.`;
  return `${name} asks, kindly, if you could try once more.`;
}

const fitFor = (target: Profile) => target.height * 1.12;

export function PotteryGame() {
  const { theme, soundOn } = useTheme();
  const { full } = useGameStage();
  const look = potteryLook(theme);
  const [phase, setPhase] = useState<Phase>("menu");
  const [play, setPlay] = useState<Play | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [tool, setTool] = useState<"shape" | "height">("shape");
  const [liveScore, setLiveScore] = useState(0);
  const [heatInfo, setHeatInfo] = useState<{ heat: number; lit: boolean; left: number }>({
    heat: 0,
    lit: false,
    left: KILN.duration,
  });
  const [firing, setFiring] = useState<{ label: FiringLabel; score: number } | null>(null);
  const [painting, setPainting] = useState<Painting>({});
  const [brush, setBrush] = useState<Band>({ pattern: "line", color: "white" });
  const [result, setResult] = useState<Result | null>(null);
  const [progress, setProgress] = useState<Progress>({ levels: {}, daily: {} });
  const [today, setToday] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- read saved progress and today's date once */
    setProgress(loadProgress());
    setToday(nepalDateKey());
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  // Everything the canvas reads each frame lives here, outside React state.
  const live = useRef({
    phase: "menu" as Phase,
    clay: newClay() as Clay,
    target: null as Profile | null,
    fit: 1.2,
    finger: null as { x: number; y: number } | null,
    down: false,
    tool: "shape" as "shape" | "height",
    kiln: newKiln() as Kiln,
    lit: false,
    fanning: false,
    keyFanning: false,
    firing: null as FiringLabel | null,
    painting: {} as Painting,
    hover: null as Zone | null,
    hudClock: 0,
    crackleClock: 0,
    fireEnded: false,
  });
  const viewRef = useRef<WheelView | null>(null);
  const audioRef = useRef<WheelAudio | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const themeRef = useRef(theme);
  const soundRef = useRef(soundOn);
  const finishFireRef = useRef<() => void>(() => {});

  const go = useCallback((p: Phase) => {
    live.current.phase = p;
    setPhase(p);
  }, []);

  // ---- starting an order ----

  const startOrder = (p: Play) => {
    countPlay("pottery");
    const o = p.kind === "daily" ? dailyOrder(p.dateKey) : levelOrder(p.n);
    const target = orderTarget(o);
    const L = live.current;
    L.clay = newClay();
    L.target = target;
    L.fit = fitFor(target);
    L.kiln = newKiln(kilnPhaseFor(o));
    L.lit = false;
    L.fanning = false;
    L.firing = null;
    L.painting = {};
    L.tool = "shape";
    L.fireEnded = false;
    setPlay(p);
    setOrder(o);
    setTool("shape");
    setPainting({});
    setFiring(null);
    setResult(null);
    setCopied(false);
    setLiveScore(shapeScore(clayProfile(L.clay), target));
    setHeatInfo({ heat: L.kiln.heat, lit: false, left: KILN.duration });
    audioRef.current?.unlock();
    if (soundRef.current) playSound(SOUNDS.start);
    go("shape");
    containerRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const restartClay = () => {
    const L = live.current;
    L.clay = newClay();
    if (L.target) setLiveScore(shapeScore(clayProfile(L.clay), L.target));
  };

  const chooseTool = (t: "shape" | "height") => {
    live.current.tool = t;
    setTool(t);
  };

  const doneShaping = () => {
    const L = live.current;
    if (!L.target) return;
    L.fit = Math.max(fitFor(L.target), L.clay.height * 1.05);
    L.finger = null;
    L.down = false;
    go("fire");
  };

  const lightFire = () => {
    audioRef.current?.unlock();
    live.current.lit = true;
    setHeatInfo((h) => ({ ...h, lit: true }));
  };

  const finishFire = useCallback(() => {
    const L = live.current;
    const r = kilnResult(L.kiln);
    L.firing = r.label;
    L.fanning = false;
    setFiring(r);
    if (soundRef.current) playSound(SOUNDS.fireDone);
    go("paint");
  }, [go]);

  useEffect(() => {
    finishFireRef.current = finishFire;
  }, [finishFire]);

  const applyBand = useCallback(
    (zone: Zone) => {
      const next = { ...live.current.painting, [zone]: { ...brush } };
      live.current.painting = next;
      setPainting(next);
      if (soundRef.current) playSound(SOUNDS.dab);
    },
    [brush],
  );

  const clearZone = (zone: Zone) => {
    const next = { ...live.current.painting };
    delete next[zone];
    live.current.painting = next;
    setPainting(next);
  };

  const finishPot = () => {
    const L = live.current;
    if (!order || !L.target || !firing || !play) return;
    const shape = shapeScore(clayProfile(L.clay), L.target);
    const paint = paintScore(L.painting, order.paint);
    const total = totalScore({ shape, fire: firing.score, paint });
    const stars = starsFor(total);
    const p = loadProgress();
    let newBest = false;
    if (play.kind === "level") {
      const prev = p.levels[play.n] ?? 0;
      if (stars > prev) {
        p.levels[play.n] = stars;
        newBest = prev > 0;
      }
    } else {
      const prev = p.daily[play.dateKey];
      if (!prev || total > prev.total) {
        p.daily[play.dateKey] = { total, stars };
        newBest = !!prev;
      }
    }
    saveProgress(p);
    setProgress(p);
    setResult({ shape, fire: firing.score, firing: firing.label, paint, total, stars, newBest });
    if (soundRef.current && stars > 0) playSound(SOUNDS.stars);
    go("result");
  };

  const backToMenu = () => {
    const L = live.current;
    L.clay = newClay();
    L.fit = 1.2;
    L.finger = null;
    L.down = false;
    go("menu");
    setToday(nepalDateKey());
  };

  // ---- the frame loop (driven by the view's ticker) ----

  const onTick = useCallback((dt: number) => {
    const L = live.current;
    const view = viewRef.current;
    let wet = 0;
    if (L.phase === "shape" && L.down && L.finger && view) {
      const c = view.toClay(L.finger.x, L.finger.y);
      if (L.tool === "height") {
        L.clay = setClayHeight(L.clay, c.y);
      } else {
        const before = L.clay;
        L.clay = shapeClay(L.clay, { y: c.y, r: c.r, dt });
        if (L.clay !== before) wet = 1;
      }
    }
    if (L.phase === "fire" && L.lit && !L.kiln.done) {
      L.kiln = stepKiln(L.kiln, dt, L.fanning || L.keyFanning);
      L.crackleClock += dt;
      if (soundRef.current && L.crackleClock > 0.12 + Math.random() * 0.3) {
        L.crackleClock = 0;
        if (Math.random() < L.kiln.heat) playSound(SOUNDS.crackle, 0.6 + L.kiln.heat);
      }
      if (L.kiln.done && !L.fireEnded) {
        L.fireEnded = true;
        setTimeout(() => finishFireRef.current(), 350);
      }
    }
    audioRef.current?.set(
      L.phase === "shape" ? 1 : L.phase === "paint" ? 0.4 : 0,
      wet,
      L.phase === "fire" && L.lit && !L.kiln.done ? L.kiln.heat : 0,
    );
    L.hudClock += dt;
    if (L.hudClock > 0.15) {
      L.hudClock = 0;
      if (L.phase === "shape" && L.target) setLiveScore(shapeScore(clayProfile(L.clay), L.target));
      if (L.phase === "fire")
        setHeatInfo({ heat: L.kiln.heat, lit: L.lit, left: Math.max(0, KILN.duration - L.kiln.t) });
    }
  }, []);

  useEffect(() => {
    let view: WheelView | null = null;
    let disposed = false;
    const audio = new WheelAudio();
    audioRef.current = audio;
    audio.setMuted(!soundRef.current);
    const frame = (): PotFrame => {
      const L = live.current;
      const scene: Scene = L.phase === "menu" ? "shape" : L.phase;
      return {
        scene,
        clay: L.clay,
        target: L.phase === "menu" ? null : L.target,
        fitHeight: L.fit,
        finger: L.finger,
        tool: L.tool,
        heat: L.kiln.heat,
        band: KILN.band,
        fireProgress: L.kiln.t / KILN.duration,
        fanning: L.fanning || L.keyFanning,
        firing: L.firing,
        painting: L.painting,
        hoverZone: L.hover,
      };
    };
    import("./wheel-view").then(({ WheelView }) => {
      if (disposed || !containerRef.current) return;
      view = new WheelView(themeRef.current, frame, onTick);
      viewRef.current = view;
      void view.mount(containerRef.current);
    });
    return () => {
      disposed = true;
      view?.destroy();
      viewRef.current = null;
      audio.dispose();
      audioRef.current = null;
    };
  }, [onTick]);

  useEffect(() => {
    themeRef.current = theme;
    viewRef.current?.setTheme(theme);
  }, [theme]);

  useEffect(() => {
    soundRef.current = soundOn;
    audioRef.current?.setMuted(!soundOn);
  }, [soundOn]);

  // Space (or F) held fans the fire.
  useEffect(() => {
    const isFanKey = (e: KeyboardEvent) => e.code === "Space" || e.code === "KeyF";
    const down = (e: KeyboardEvent) => {
      if (!isFanKey(e) || live.current.phase !== "fire") return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
      e.preventDefault();
      if (!live.current.lit) lightFire();
      live.current.keyFanning = true;
    };
    const up = (e: KeyboardEvent) => {
      if (isFanKey(e)) live.current.keyFanning = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  // ---- pointer on the canvas ----

  const localPoint = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const L = live.current;
    if (L.phase === "menu" || L.phase === "result") return;
    audioRef.current?.unlock();
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = localPoint(e);
    L.finger = p;
    L.down = true;
    if (L.phase === "fire") {
      if (!L.lit) lightFire();
      L.fanning = true;
    }
    if (L.phase === "paint" && viewRef.current) {
      const z = viewRef.current.zoneAt(p.x, p.y, L.clay);
      if (z) applyBand(z);
    }
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const L = live.current;
    if (L.phase === "menu" || L.phase === "result") return;
    const p = localPoint(e);
    if (L.down || e.pointerType === "mouse") L.finger = p;
    if (L.phase === "paint" && viewRef.current) L.hover = viewRef.current.zoneAt(p.x, p.y, L.clay);
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const L = live.current;
    L.down = false;
    L.fanning = false;
    if (e.pointerType !== "mouse") {
      L.finger = null;
      L.hover = null;
    }
  };

  const onPointerLeave = () => {
    const L = live.current;
    if (!L.down) {
      L.finger = null;
      L.hover = null;
    }
  };

  // ---- what the page shows ----

  const levelCount = Math.max(LEVEL_COUNT_HANDMADE, unlockedLevel(progress) + 2);
  const unlocked = unlockedLevel(progress);
  const todays = today ? dailyOrder(today) : null;
  const todaysBest = today ? progress.daily[today] : undefined;

  const heatWord = !heatInfo.lit
    ? "The straw is ready."
    : heatInfo.heat > KILN.band[1]
      ? "Too hot! Let it settle."
      : heatInfo.heat >= KILN.band[0]
        ? "Just right. Keep it there."
        : "Too cold. Fan the fire.";

  const canvasHint =
    phase === "shape"
      ? tool === "shape"
        ? "Hold a finger on the turning clay and move it where you want the wall. Move in to narrow it, out to widen it. Follow the dotted outline."
        : "Drag up to pull the clay taller, or down to press it shorter. Taller clay gets thinner walls."
      : phase === "fire"
        ? "Hold anywhere on the picture (or the button, or Space) to fan the fire. Keep the heat in the green band."
        : phase === "paint"
          ? "Pick a pattern and a colour, then tap a band on the pot: rim, shoulder or belly."
          : "";

  return (
    <StageSplit
      asideWidth="21rem"
      mainClassName={full ? "flex min-h-0 flex-1 flex-col gap-3" : "space-y-3"}
      asideClassName={`space-y-4 ${phase === "menu" ? "order-first lg:order-none" : ""}`}
      aside={
        <>
          {phase === "menu" && (
            <>
              {todays && (
                <div className={ui.panel}>
                  <p className={ui.label}>Today&apos;s order · #{dailyNumber(today)}</p>
                  <OrderCard order={todays} />
                  {todaysBest && (
                    <p className="mt-2 text-sm">
                      Your best today:{" "}
                      <span className="text-accent">{starText(todaysBest.stars)}</span>{" "}
                      {todaysBest.total}/100
                    </p>
                  )}
                  <button
                    className={`${ui.button} mt-3 w-full`}
                    onClick={() => startOrder({ kind: "daily", dateKey: today })}
                  >
                    {todaysBest ? "Throw it again" : "Throw today's pot"}
                  </button>
                  <p className="mt-2 text-xs text-muted">
                    Everyone gets the same order each day. A new one comes at midnight in Nepal.
                  </p>
                </div>
              )}
              <div className={ui.panel}>
                <p className={ui.label}>Orders from the square</p>
                <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-5">
                  {Array.from({ length: levelCount }, (_, i) => i + 1).map((n) => {
                    const stars = progress.levels[n] ?? 0;
                    const open = n <= unlocked;
                    return (
                      <button
                        key={n}
                        disabled={!open}
                        onClick={() => startOrder({ kind: "level", n })}
                        className={`flex flex-col items-center rounded-[5px] px-1 py-2 text-sm ring-1 transition ${
                          open
                            ? "bg-surface-2 ring-line hover:ring-accent"
                            : "bg-surface-2/40 text-muted ring-line/50"
                        }`}
                        aria-label={open ? `Order ${n}, ${stars} stars` : `Order ${n}, locked`}
                      >
                        <span className="font-bold">{n}</span>
                        <span className="text-xs text-accent">
                          {open ? starText(stars) : "Locked"}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs text-muted">
                  Earn a star on an order to open the next one.
                </p>
              </div>
            </>
          )}

          {phase !== "menu" && order && (
            <div className={ui.panel}>
              <p className={ui.label}>
                {play?.kind === "daily"
                  ? `Today's order · #${dailyNumber(play.dateKey)}`
                  : `Order ${play?.kind === "level" ? play.n : ""}`}
              </p>
              <OrderCard
                order={order}
                painting={phase === "paint" || phase === "result" ? painting : undefined}
              />
              {firing && phase === "paint" && (
                <p className="mt-2 text-sm">
                  Firing: <span className="font-semibold">{FIRING_TEXT[firing.label]}</span> (
                  {firing.score}/100)
                </p>
              )}
              {phase !== "result" && (
                <button className={`${ui.quietButton} mt-3`} onClick={backToMenu}>
                  Leave this order
                </button>
              )}
            </div>
          )}

          {phase === "result" && result && order && (
            <div className={ui.panel} aria-live="polite">
              <p className="text-3xl text-accent">{starText(result.stars)}</p>
              <p className="mt-1 text-2xl font-bold">{result.total}/100</p>
              {result.newBest && <p className="text-sm text-accent">A new best!</p>}
              <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
                <dt className="text-muted">Shape</dt>
                <dd className="text-right">{result.shape}</dd>
                <dt className="text-muted">Firing ({FIRING_TEXT[result.firing].toLowerCase()})</dt>
                <dd className="text-right">{result.fire}</dd>
                <dt className="text-muted">Painting</dt>
                <dd className="text-right">{result.paint}</dd>
              </dl>
              <p className="mt-3 text-sm">{reaction(order.customer, result.stars)}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {play?.kind === "level" && result.stars > 0 && (
                  <button
                    className={ui.button}
                    onClick={() => startOrder({ kind: "level", n: play.n + 1 })}
                  >
                    Next order
                  </button>
                )}
                {play && (
                  <button
                    className={
                      result.stars === 0 || play.kind === "daily" ? ui.button : ui.quietButton
                    }
                    onClick={() => startOrder(play)}
                  >
                    Try again
                  </button>
                )}
                {play?.kind === "daily" && (
                  <button
                    className={ui.quietButton}
                    onClick={async () => {
                      const best = loadProgress().daily[play.dateKey] ?? {
                        total: result.total,
                        stars: result.stars,
                      };
                      try {
                        await navigator.clipboard.writeText(
                          dailyShareText(play.dateKey, best.total, best.stars),
                        );
                        setCopied(true);
                      } catch {}
                    }}
                  >
                    {copied ? "Copied" : "Copy result"}
                  </button>
                )}
                <button className={ui.quietButton} onClick={backToMenu}>
                  All orders
                </button>
              </div>
            </div>
          )}
        </>
      }
    >
      <div
        ref={containerRef}
        className={
          full
            ? "relative min-h-[54dvh] w-full flex-1 select-none overflow-hidden rounded-md ring-1 ring-line lg:min-h-[280px]"
            : "relative h-[min(62vh,520px)] min-h-[360px] w-full select-none overflow-hidden rounded-md ring-1 ring-line"
        }
        style={{ background: toHex(look.ground), touchAction: "none" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={onPointerLeave}
        role="img"
        aria-label={
          phase === "menu"
            ? "A potter's wheel in Bhaktapur's pottery square"
            : order
              ? `Potter's wheel: shaping a ${SHAPES[order.shape].name}`
              : "Potter's wheel"
        }
      >
        {phase === "shape" && (
          <div className="pointer-events-none absolute left-3 top-3 rounded-[5px] bg-bg/80 px-3 py-1.5 text-sm font-semibold text-fg ring-1 ring-line">
            Match: {liveScore}%
          </div>
        )}
        {phase === "fire" && (
          <div className="pointer-events-none absolute left-3 top-3 rounded-[5px] bg-bg/80 px-3 py-1.5 text-sm font-semibold text-fg ring-1 ring-line">
            {heatWord}{" "}
            {heatInfo.lit && <span className="text-muted">· {Math.ceil(heatInfo.left)}s</span>}
          </div>
        )}
        {phase === "menu" && (
          <div className="pointer-events-none absolute inset-x-0 top-3 text-center">
            <span className="rounded-[5px] bg-bg/80 px-3 py-1.5 text-sm font-semibold text-fg ring-1 ring-line">
              Pick an order to start throwing
            </span>
          </div>
        )}
      </div>
      {canvasHint && <p className="text-sm text-muted">{canvasHint}</p>}

      {phase === "shape" && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            className={ui.chip(tool === "shape")}
            onClick={() => chooseTool("shape")}
            aria-pressed={tool === "shape"}
          >
            Shape the walls
          </button>
          <button
            className={ui.chip(tool === "height")}
            onClick={() => chooseTool("height")}
            aria-pressed={tool === "height"}
          >
            Pull up / press down
          </button>
          <button className={ui.quietButton} onClick={restartClay}>
            New lump
          </button>
          <button className={`${ui.button} ml-auto`} onClick={doneShaping}>
            Done shaping
          </button>
        </div>
      )}

      {phase === "fire" && (
        <div className="flex flex-wrap items-center gap-2">
          {!heatInfo.lit ? (
            <button className={ui.button} onClick={lightFire}>
              Light the straw
            </button>
          ) : (
            <button
              className={`${ui.button} touch-none px-8 py-4 text-lg`}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                live.current.fanning = true;
              }}
              onPointerUp={() => (live.current.fanning = false)}
              onPointerCancel={() => (live.current.fanning = false)}
              onContextMenu={(e) => e.preventDefault()}
            >
              Hold to fan
            </button>
          )}
          <span className="text-sm text-muted">
            The firing lasts {KILN.duration} seconds once the straw is lit.
          </span>
        </div>
      )}

      {phase === "paint" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className={ui.label}>Pattern</span>
            {PATTERNS.map((p) => (
              <button
                key={p.id}
                className={ui.chip(brush.pattern === p.id)}
                aria-pressed={brush.pattern === p.id}
                onClick={() => setBrush((b) => ({ ...b, pattern: p.id as Pattern }))}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={ui.label}>Colour</span>
            {PAINT_COLORS.map((c) => (
              <button
                key={c.id}
                className={`${ui.chip(brush.color === c.id)} inline-flex items-center gap-2`}
                aria-pressed={brush.color === c.id}
                onClick={() => setBrush((b) => ({ ...b, color: c.id as PaintColor }))}
              >
                <span
                  className="inline-block h-3.5 w-3.5 rounded-full ring-1 ring-line"
                  style={{ background: toHex(look.paint[c.id as PaintColor]) }}
                />
                {c.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={ui.label}>Bands</span>
            {ZONES.map((z) => (
              <span
                key={z.id}
                className="inline-flex overflow-hidden rounded-full ring-1 ring-line"
              >
                <button
                  className="bg-surface-2 px-3 py-1.5 text-sm font-semibold hover:opacity-80"
                  onClick={() => applyBand(z.id)}
                >
                  Paint {z.label.toLowerCase()}
                </button>
                {painting[z.id] && (
                  <button
                    className="border-l border-line bg-surface-2 px-2.5 text-sm text-muted hover:text-fg"
                    onClick={() => clearZone(z.id)}
                    aria-label={`Wipe the ${z.label.toLowerCase()} band`}
                  >
                    ✕
                  </button>
                )}
              </span>
            ))}
            <button className={`${ui.button} ml-auto`} onClick={finishPot}>
              Hand it over
            </button>
          </div>
        </div>
      )}
    </StageSplit>
  );
}

/** The order slip: who wants what, a drawing of the form, and how to paint it. */
function OrderCard({ order, painting }: { order: Order; painting?: Painting }) {
  const def = SHAPES[order.shape];
  const target = useMemo(() => orderTarget(order), [order]);
  return (
    <div className="mt-2 flex gap-3">
      <PotOutline profile={target} />
      <div className="min-w-0 text-sm">
        <p className="font-heading text-lg font-bold leading-tight">
          {def.name} <span className="font-normal text-muted">{def.nepali}</span>
        </p>
        <p className="text-muted">{def.about}</p>
        <p className="mt-1">
          {order.customer} wants one {order.note}.
        </p>
        <p className="mt-1">
          <span className="text-muted">Paint:</span> {describePainting(order.paint)}.
        </p>
        {painting && (
          <p className="mt-1">
            <span className="text-muted">Yours:</span> {describePainting(painting)}.
          </p>
        )}
      </div>
    </div>
  );
}

/** A small drawing of the form the customer wants. */
function PotOutline({ profile }: { profile: Profile }) {
  const n = 40;
  const right: string[] = [];
  const left: string[] = [];
  for (let i = 0; i <= n; i++) {
    const y = (profile.height * i) / n;
    const r = profile.radiusAt(Math.min(y, profile.height - 1e-6));
    right.push(`${(r * 40).toFixed(1)},${(-y * 40).toFixed(1)}`);
    left.unshift(`${(-r * 40).toFixed(1)},${(-y * 40).toFixed(1)}`);
  }
  return (
    <svg viewBox="-44 -84 88 88" className="h-20 w-20 shrink-0 text-accent" aria-hidden>
      <line x1={-44} x2={44} y1={0.5} y2={0.5} stroke="currentColor" strokeOpacity={0.35} />
      <polygon
        points={[...right, ...left].join(" ")}
        fill="currentColor"
        fillOpacity={0.25}
        stroke="currentColor"
        strokeWidth={1.5}
      />
    </svg>
  );
}
