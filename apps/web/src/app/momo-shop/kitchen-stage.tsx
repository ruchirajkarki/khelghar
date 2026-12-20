"use client";

import {
  type Action,
  FILLING_NAMES,
  type GameEvent,
  type GameState,
  getLevel,
  levelOf,
  type Results,
  results,
} from "@khelghar/momo-shop";
/**
 * The playing screen, shared by solo and online games: the PixiJS kitchen,
 * the bar above it (time, coins), the buttons under it, keyboard and touch
 * controls, sounds and the short messages. Where the kitchen state comes
 * from (this browser, or the game server) is up to the Driver.
 */
import { type ReactNode, useEffect, useRef, useState } from "react";
import { StageFit, useGameStage } from "@/components/game-stage";
import { useTheme } from "@/components/theme/theme-provider";
import { playSound } from "@/lib/sound";
import type { Hit } from "./kitchen-layout";
import type { KitchenView } from "./kitchen-view";
import { SEAT_CSS, SOUNDS, ui } from "./look";

export interface Driver {
  /** Move time on by dt ms (if this side runs the clock) and return what to draw. */
  frame(dt: number): GameState | null;
  act(a: Action): void;
  /** Events since the last call, for sounds and messages. */
  takeEvents(): GameEvent[];
  readonly mySeat: number;
  readonly paused?: boolean;
}

interface Hud {
  level: number;
  phase: GameState["phase"];
  secondsLeft: number;
  coins: number;
  served: number;
  walkouts: number;
  filling: GameState["fold"]["filling"];
  dog: boolean;
  holding: boolean;
  cooks: { seat: number; name: string }[];
}

function hudOf(s: GameState): Hud {
  return {
    level: s.level,
    phase: s.phase,
    secondsLeft: Math.max(0, Math.ceil((s.roundMs - s.t) / 1000)),
    coins: s.stats.coins,
    served: s.stats.served,
    walkouts: s.stats.walkouts,
    filling: s.fold.filling,
    dog: s.dog?.phase === "coming",
    holding: false,
    cooks: s.players.map((p) => ({ seat: p.seat, name: p.name })),
  };
}

const same = (a: Hud | null, b: Hud) => a !== null && JSON.stringify(a) === JSON.stringify(b);

export function KitchenStage({
  driver,
  onDone,
  overlay,
  extraHud,
}: {
  driver: Driver;
  onDone?: (r: Results) => void;
  overlay?: ReactNode;
  extraHud?: ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<KitchenView | null>(null);
  const driverRef = useRef(driver);
  const stateRef = useRef<GameState | null>(null);
  const onDoneRef = useRef(onDone);
  const [hud, setHud] = useState<Hud | null>(null);
  const [banner, setBanner] = useState<{ text: string; id: number } | null>(null);
  const [mounted, setMounted] = useState(0);
  const { theme, soundOn } = useTheme();
  const { full } = useGameStage();
  const themeRef = useRef(theme);
  const soundRef = useRef(soundOn);

  useEffect(() => {
    driverRef.current = driver;
    onDoneRef.current = onDone;
    soundRef.current = soundOn;
  });

  const doAction = (a: Action) => driverRef.current.act(a);

  const onHit = (hit: Hit) => {
    const s = stateRef.current;
    const d = driverRef.current;
    if (!s) return;
    const me = s.players.find((p) => p.seat === d.mySeat);
    if (hit.kind === "dog") return doAction({ type: "shoo" });
    if (hit.kind === "pass") return doAction({ type: "pass", slot: hit.slot });
    if (me && !me.walk && me.at === hit.id) doAction({ type: "use" });
    else doAction({ type: "go", station: hit.id });
  };
  const onHitRef = useRef(onHit);
  useEffect(() => {
    onHitRef.current = onHit;
  });

  // Create the kitchen once. pixi.js only downloads on this page.
  useEffect(() => {
    let view: KitchenView | null = null;
    let disposed = false;
    import("./kitchen-view").then(({ KitchenView }) => {
      if (disposed || !containerRef.current) return;
      view = new KitchenView(themeRef.current, (h) => onHitRef.current(h));
      viewRef.current = view;
      view.mount(containerRef.current).then(() => setMounted((n) => n + 1));
    });
    return () => {
      disposed = true;
      view?.destroy();
      viewRef.current = null;
    };
  }, []);

  useEffect(() => {
    themeRef.current = theme;
    viewRef.current?.setTheme(theme);
  }, [theme, mounted]);

  // The game loop.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastHud = 0;
    let reported = false;
    let lastHudValue: Hud | null = null;
    const loop = (now: number) => {
      const dt = Math.min(250, now - last);
      last = now;
      const d = driverRef.current;
      const s = d.frame(d.paused ? 0 : dt);
      const events = d.takeEvents();
      if (s) {
        stateRef.current = s;
        for (const e of events) {
          const mine = e.seat === undefined || e.seat === d.mySeat;
          const recipe = SOUNDS[e.kind];
          if (recipe && soundRef.current && (mine || e.kind !== "nope"))
            playSound(recipe, mine ? 1 : 0.5);
          if (e.text && mine) setBanner({ text: e.text, id: e.id });
        }
        viewRef.current?.render(s, { mySeat: d.mySeat, events });
        if (now - lastHud > 150) {
          lastHud = now;
          const h = hudOf(s);
          h.holding = !!s.players.find((p) => p.seat === d.mySeat)?.hand;
          if (!same(lastHudValue, h)) {
            lastHudValue = h;
            setHud(h);
          }
        }
        if (s.phase === "done" && !reported) {
          reported = true;
          onDoneRef.current?.(results(s));
        }
        if (s.phase !== "done") reported = false;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Messages fade after a moment.
  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner(null), 2600);
    return () => clearTimeout(t);
  }, [banner]);

  // Keyboard.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable))
        return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const s = stateRef.current;
      const k = e.key.toLowerCase();
      let a: Action | null = null;
      if (k === "arrowleft" || k === "a") a = { type: "move", dir: -1 };
      else if (k === "arrowright" || k === "d") a = { type: "move", dir: 1 };
      else if (k === " " || k === "enter" || k === "e") a = { type: "use" };
      else if (k === "arrowup" || k === "w") a = { type: "pass" };
      else if (k === "arrowdown" || k === "s" || k === "x") a = { type: "shoo" };
      else if (["1", "2", "3"].includes(k) && s) {
        const f = levelOf(s).fillings[Number(k) - 1];
        if (f) a = { type: "filling", filling: f };
      }
      if (!a) return;
      e.preventDefault();
      if (e.repeat && a.type !== "use") return;
      doAction(a);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const level = hud ? getLevel(hud.level) : null;
  const mm = hud
    ? `${Math.floor(hud.secondsLeft / 60)}:${String(hud.secondsLeft % 60).padStart(2, "0")}`
    : "3:00";

  return (
    <div className={full ? "flex min-h-0 flex-1 flex-col gap-2" : "flex flex-col gap-3"}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl bg-surface px-4 py-2.5 ring-1 ring-line">
        <div className="font-heading text-lg font-bold">{level?.name ?? "Kitchen"}</div>
        <div className="tabular-nums" aria-label="Time left">
          <span className={ui.label}>Time </span>
          <span
            className={`text-lg font-bold ${hud && hud.secondsLeft <= 20 ? "text-danger" : ""}`}
          >
            {mm}
          </span>
        </div>
        <div className="tabular-nums">
          <span className={ui.label}>Coins </span>
          <span className="text-lg font-bold">{hud?.coins ?? 0}</span>
        </div>
        <div className="tabular-nums text-sm text-muted">
          Served {hud?.served ?? 0} · Walked out {hud?.walkouts ?? 0}
        </div>
        {hud && hud.cooks.length > 1 && (
          <div className="flex flex-wrap gap-2 text-sm">
            {hud.cooks.map((c) => (
              <span key={c.seat} className="flex items-center gap-1">
                <span
                  className="inline-block h-3 w-3 rounded-full"
                  style={{ background: SEAT_CSS[c.seat % 4] }}
                />
                {c.name}
              </span>
            ))}
          </div>
        )}
        <div className="ml-auto flex items-center gap-2">{extraHud}</div>
      </div>

      <StageFit ratio={1000 / 640} reserve="12rem" normalClassName="relative" className="relative">
        <div
          ref={containerRef}
          className={
            full
              ? "h-full w-full select-none overflow-hidden rounded-2xl bg-surface ring-1 ring-line"
              : "aspect-[1000/640] w-full select-none overflow-hidden rounded-2xl bg-surface ring-1 ring-line"
          }
        />
        {banner && (
          <div
            key={banner.id}
            className="pointer-events-none absolute left-1/2 top-[22%] max-w-[90%] -translate-x-1/2 rounded-full bg-black/75 px-4 py-1.5 text-center text-sm font-semibold text-white shadow-lg sm:text-base"
          >
            {banner.text}
          </div>
        )}
        {overlay && (
          <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/45 p-3">
            {overlay}
          </div>
        )}
      </StageFit>

      <div className="flex flex-wrap items-center gap-2">
        {level && level.fillings.length > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className={ui.label}>Filling</span>
            {level.fillings.map((f, i) => (
              <button
                key={f}
                type="button"
                className={ui.chip(hud?.filling === f)}
                onClick={() => doAction({ type: "filling", filling: f })}
              >
                <span className="hidden sm:inline text-muted">{i + 1} </span>
                {FILLING_NAMES[f]}
              </button>
            ))}
          </div>
        )}
        <div className="ml-auto flex flex-wrap gap-2">
          <button
            type="button"
            className={ui.quietButton}
            onClick={() => doAction({ type: "pass" })}
          >
            {hud?.holding ? "Put on shelf" : "Take from shelf"}
          </button>
          {hud?.dog && (
            <button type="button" className={ui.button} onClick={() => doAction({ type: "shoo" })}>
              Shoo the dog!
            </button>
          )}
        </div>
      </div>
      <p className="hidden rounded-xl bg-surface-2 px-3 py-2 text-sm max-sm:portrait:block">
        Tip: turn your phone sideways for a bigger kitchen.
      </p>
      <p className="text-sm text-muted">
        Tap a station to walk there, tap it again to use it. Keys: ← → move, Space use, ↑ shelf, ↓
        shoo, 1 2 3 filling. Every plate needs achar; follow the arrows if you&apos;re stuck.
      </p>
    </div>
  );
}
