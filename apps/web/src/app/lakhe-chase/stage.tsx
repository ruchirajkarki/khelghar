"use client";

import { getMap, type Snapshot, type TableView } from "@khelghar/lakhe-chase";
import { getSong, songEvents } from "@khelghar/mask-dance";
/**
 * The running game: the street view, the controls and the bits of text on
 * top (clock, your role, kids left).
 *
 * Controls:
 * - Keyboard: arrows or WASD to run, Space (or Shift) to dash.
 * - Touch: press anywhere on the left of the street and drag for a
 *   joystick; the round button on the right dashes.
 *
 * Music: the Lakhey's Chase dhime tune from Mask Dance (synthesised, no
 * recordings) plays while a round runs, if sound is on.
 */
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useGameStage } from "@/components/game-stage";
import { useTheme } from "@/components/theme/theme-provider";
import { playSound } from "@/lib/sound";
import { DanceAudio } from "../mask-dance/audio";
import type { Motion } from "./motion";
import { StreetView } from "./street-view";

const SONG = "lakhey-chase";
const STICK_MAX_PX = 46;
const MUSIC_KEY = "khelghar:lakhe-chase:music";

type Send = (
  type: "stick" | "dash",
  payload: { x: number; y: number } | Record<string, never>,
) => void;

/** Re-render a few times a second for the clock and counters. */
function useTicker(ms: number) {
  const [, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
}

export function Stage({ table, motion, send }: { table: TableView; motion: Motion; send: Send }) {
  const { theme, soundOn } = useTheme();
  const { full } = useGameStage();
  const box = useRef<HTMLDivElement>(null);
  const viewRef = useRef<StreetView | null>(null);
  const [music, setMusic] = useState(true);
  const audioRef = useRef<DanceAudio | null>(null);
  const [stick, setStickUi] = useState<{ ox: number; oy: number; x: number; y: number } | null>(
    null,
  );
  const lastSent = useRef({ x: 0, y: 0, at: 0 });
  useTicker(200);

  useEffect(
    () => motion.follow(table.mySeat, table.settings.map),
    [motion, table.mySeat, table.settings.map],
  );

  // The street view.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const view = new StreetView(theme, motion);
    viewRef.current = view;
    view.setMap(table.settings.map);
    void view.mount(el);
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Built once; theme, map and names are pushed in below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motion]);
  useEffect(() => viewRef.current?.setTheme(theme), [theme]);
  useEffect(() => viewRef.current?.setMap(table.settings.map), [table.settings.map]);
  const names = table.seats.map((s) => s?.name ?? "").join("\n");
  useEffect(() => viewRef.current?.setNames(names.split("\n")), [names]);

  // Sounds for things that happen.
  useEffect(
    () =>
      motion.onSnap((s: Snapshot) => {
        if (!soundOn) return;
        for (const e of s.ev) {
          if (e.kind === "catch")
            playSound(theme.sounds.capture, Number(e.who) === table.mySeat ? 1 : 0.6);
          if (e.kind === "sweet" && Number(e.who) === table.mySeat)
            playSound(theme.sounds.place, 0.7);
          if (e.kind === "dash" && Number(e.who) === table.mySeat)
            playSound(theme.sounds.move, 0.5);
          if (e.kind === "go") playSound(theme.sounds.move, 0.9);
        }
      }),
    [motion, soundOn, theme, table.mySeat],
  );

  // Music while a round runs.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, once
    setMusic(localStorage.getItem(MUSIC_KEY) !== "off");
  }, []);
  const running = table.phase === "ready" || table.phase === "chase";
  const wantMusic = running && music && soundOn;
  useEffect(() => {
    if (!wantMusic) {
      audioRef.current?.stop();
      return;
    }
    if (!audioRef.current) {
      try {
        audioRef.current = new DanceAudio();
      } catch {
        return;
      }
    }
    const audio = audioRef.current;
    const events = songEvents(getSong(SONG));
    const length = (events[events.length - 1]?.time ?? 40_000) + 600;
    audio.start(SONG, 0);
    const loop = setInterval(() => {
      if (audio.songTime() > length) audio.start(SONG, 0);
    }, 500);
    return () => {
      clearInterval(loop);
      audio.stop();
    };
  }, [wantMusic]);
  useEffect(() => () => audioRef.current?.dispose(), []);
  const unlockAudio = () => audioRef.current?.unlock();

  // ---- input ------------------------------------------------------------

  const pushStick = useCallback(
    (x: number, y: number) => {
      motion.setStick(x, y);
      const now = performance.now();
      const l = lastSent.current;
      const changed =
        Math.hypot(x - l.x, y - l.y) > 0.06 || (x === 0 && y === 0) !== (l.x === 0 && l.y === 0);
      if (!changed && now - l.at < 250) return;
      lastSent.current = { x, y, at: now };
      send("stick", { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 });
    },
    [motion, send],
  );

  const doDash = useCallback(() => {
    motion.dashed();
    send("dash", {});
  }, [motion, send]);

  // Keyboard.
  useEffect(() => {
    const down = new Set<string>();
    const update = () => {
      const x = (down.has("right") ? 1 : 0) - (down.has("left") ? 1 : 0);
      const y = (down.has("down") ? 1 : 0) - (down.has("up") ? 1 : 0);
      const len = Math.hypot(x, y) || 1;
      pushStick(x / len, y / len);
    };
    const dir = (e: KeyboardEvent) =>
      ({
        ArrowUp: "up",
        KeyW: "up",
        ArrowDown: "down",
        KeyS: "down",
        ArrowLeft: "left",
        KeyA: "left",
        ArrowRight: "right",
        KeyD: "right",
      })[e.code];
    const onDown = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      const d = dir(e);
      if (d) {
        e.preventDefault();
        down.add(d);
        update();
      } else if (e.code === "Space" || e.code === "ShiftLeft" || e.code === "ShiftRight") {
        e.preventDefault();
        if (!e.repeat) doDash();
      }
    };
    const onUp = (e: KeyboardEvent) => {
      const d = dir(e);
      if (d && down.delete(d)) update();
    };
    const clear = () => {
      down.clear();
      update();
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", clear);
    };
  }, [pushStick, doDash]);

  // Touch joystick.
  const stickId = useRef<number | null>(null);
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    unlockAudio();
    if (e.pointerType === "mouse" || stickId.current !== null) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ox = e.clientX - rect.left,
      oy = e.clientY - rect.top;
    if (ox > rect.width * 0.65) return;
    stickId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    setStickUi({ ox, oy, x: 0, y: 0 });
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== stickId.current || !stick) return;
    const rect = e.currentTarget.getBoundingClientRect();
    let dx = e.clientX - rect.left - stick.ox;
    let dy = e.clientY - rect.top - stick.oy;
    const len = Math.hypot(dx, dy);
    if (len > STICK_MAX_PX) {
      dx = (dx / len) * STICK_MAX_PX;
      dy = (dy / len) * STICK_MAX_PX;
    }
    setStickUi({ ...stick, x: dx, y: dy });
    pushStick(dx / STICK_MAX_PX, dy / STICK_MAX_PX);
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== stickId.current) return;
    stickId.current = null;
    setStickUi(null);
    pushStick(0, 0);
  };

  // Let go of the stick when the round ends.
  useEffect(() => {
    if (!running) pushStick(0, 0);
  }, [running, pushStick]);

  // ---- what to show on top ------------------------------------------------

  const snap = motion.latest();
  const mine = snap?.run.find((r) => r.i === table.mySeat) ?? null;
  const kidsLeft = snap ? snap.run.filter((r) => r.l === 0).length : 0;
  const now = motion.tableNow();
  const secsLeft = table.deadline ? Math.max(0, Math.ceil((table.deadline - now) / 1000)) : null;
  const role = !mine ? null : mine.l === 0 ? "kid" : mine.s ? "lakhe" : "joined";
  const dashPct = mine ? (mine.r > 0 ? 1 - mine.r / (mine.l ? 6500 : 5000) : 1) : 0;

  let banner: string | null = null;
  if (table.phase === "ready") {
    banner =
      role === "lakhe"
        ? `You're the Lakhe! Wait for it… ${secsLeft ?? ""}`
        : `Run! The Lakhe wakes in ${secsLeft ?? ""}`;
  } else if (table.phase === "chase" && mine && mine.l === 1 && mine.z > 0 && !mine.s) {
    banner = "Caught! Your mask is going on…";
  }

  const roleText =
    role === "kid"
      ? "You're a kid: run, dodge and grab sweets."
      : role === "lakhe"
        ? "You're the Lakhe: catch the kids!"
        : role === "joined"
          ? "You've joined the Lakhe: catch the rest!"
          : "";

  const toggleMusic = () => {
    const next = !music;
    setMusic(next);
    localStorage.setItem(MUSIC_KEY, next ? "on" : "off");
  };

  return (
    <div className={full ? "flex min-h-0 flex-1 flex-col gap-2" : "space-y-2"}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="font-semibold">
          Round {table.round + 1} of {table.settings.rounds} · {getMap(table.settings.map).name}
        </p>
        <div className="flex items-center gap-3">
          <span className="rounded-full bg-surface-2 px-3 py-1 font-semibold ring-1 ring-line">
            {kidsLeft} {kidsLeft === 1 ? "kid" : "kids"} left
          </span>
          {secsLeft !== null && table.phase === "chase" && (
            <span
              className={`rounded-full px-3 py-1 font-mono font-bold ring-1 ring-line ${secsLeft <= 10 ? "bg-danger/15 text-danger" : "bg-surface-2"}`}
              aria-label={`${secsLeft} seconds left`}
            >
              {Math.floor(secsLeft / 60)}:{String(secsLeft % 60).padStart(2, "0")}
            </span>
          )}
          <button
            className="rounded-full bg-surface-2 px-3 py-1 text-xs font-semibold ring-1 ring-line"
            onClick={toggleMusic}
            aria-pressed={music}
          >
            {music ? "Music on" : "Music off"}
          </button>
        </div>
      </div>
      <div
        className={
          full
            ? "relative min-h-[60dvh] w-full flex-1 touch-none select-none overflow-hidden rounded-2xl bg-surface-2 ring-1 ring-line lg:min-h-[260px]"
            : "relative h-[62vh] min-h-[320px] w-full touch-none select-none overflow-hidden rounded-2xl bg-surface-2 ring-1 ring-line"
        }
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div ref={box} className="absolute inset-0" />
        {banner && (
          <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
            <p className="rounded-full bg-surface/90 px-4 py-1.5 text-sm font-semibold shadow ring-1 ring-line">
              {banner}
            </p>
          </div>
        )}
        {roleText && (
          <p className="pointer-events-none absolute bottom-3 left-3 max-w-[60%] rounded-xl bg-surface/85 px-3 py-1 text-xs text-fg ring-1 ring-line">
            {roleText}
          </p>
        )}
        {stick && (
          <div
            className="pointer-events-none absolute rounded-full bg-fg/10 ring-2 ring-fg/30"
            style={{
              left: stick.ox - STICK_MAX_PX,
              top: stick.oy - STICK_MAX_PX,
              width: STICK_MAX_PX * 2,
              height: STICK_MAX_PX * 2,
            }}
          >
            <div
              className="absolute h-10 w-10 rounded-full bg-accent/80"
              style={{ left: STICK_MAX_PX - 20 + stick.x, top: STICK_MAX_PX - 20 + stick.y }}
            />
          </div>
        )}
        {running && mine && (
          <button
            className="absolute bottom-4 right-4 grid h-20 w-20 place-items-center rounded-full bg-accent font-bold text-accent-fg shadow-lg ring-2 ring-line disabled:opacity-50"
            style={{
              background: `conic-gradient(var(--k-accent) ${dashPct * 360}deg, color-mix(in srgb, var(--k-accent) 35%, transparent) 0)`,
            }}
            disabled={mine.r > 0 || mine.z > 0}
            onPointerDown={(e) => {
              e.stopPropagation();
              unlockAudio();
              doDash();
            }}
            aria-label="Dash"
          >
            Dash
          </button>
        )}
      </div>
      <p className="text-xs text-muted">
        Arrows or WASD to run, Space to dash. On a phone: drag on the left side to run, tap Dash.
      </p>
    </div>
  );
}
