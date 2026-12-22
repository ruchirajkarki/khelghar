"use client";

import {
  DOING,
  GRAB_KEY,
  JUMP_KEY,
  LEFT,
  MARKS_IN_ALL,
  type Recording,
  RIGHT,
  type RoomDef,
  type RoomRecord,
  SLOTS,
} from "@khelghar/five-of-me";
import {
  type PointerEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import { Held, KEYS } from "./controls";
import type { Finish } from "./five-of-me-game";
import { YOU } from "./look";
import { Play } from "./play";
import type { TowerSounds } from "./sounds";
import { drawStrip, STRIP_ROW } from "./strip";
import type { TowerView } from "./tower-view";

const BUTTON =
  "rounded-[5px] px-4 font-semibold transition-[filter,transform] active:translate-y-px disabled:opacity-40";
const MAIN = `${BUTTON} min-h-11 bg-[#f3bf55] text-[#1d1a17] shadow-[inset_0_-2px_0_rgb(0_0_0/0.25)] hover:brightness-110`;
const PLAIN = `${BUTTON} min-h-11 bg-[#0c1011]/70 ring-1 ring-inset ring-[#fff6df]/35 hover:ring-[#fff6df]/70`;
const SMALL = `${BUTTON} min-h-10 bg-[#0c1011]/70 !px-3 text-sm ring-1 ring-inset ring-[#fff6df]/25 hover:ring-[#fff6df]/60`;

const seconds = (ticks: number) => (ticks / 60).toFixed(1);

export function Room({
  def,
  storey,
  view,
  sounds,
  alive,
  finish,
  dance,
  readDance,
  onStart,
  onWin,
  onAgain,
  onTower,
  onNext,
}: {
  def: RoomDef;
  storey: string;
  view: TowerView;
  sounds: TowerSounds;
  /** Finished before: the machinery here is running. */
  alive: boolean;
  finish: Finish | null;
  dance: RoomRecord["dance"];
  readDance: (d: NonNullable<RoomRecord["dance"]>) => (Recording | null)[] | null;
  onStart: () => void;
  onWin: (recordings: (Recording | null)[], copies: number, ticks: number) => void;
  onAgain: () => void;
  onTower: () => void;
  onNext: (() => void) | null;
}) {
  const [held] = useState(() => new Held());
  const [play, setPlay] = useState(() => new Play(def, held, view, sounds));
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [touch, setTouch] = useState(() => matchMedia("(pointer: coarse)").matches);
  const [paused, setPaused] = useState(false);
  const strip = useRef<HTMLCanvasElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const calls = useRef({ onStart, onWin });
  calls.current = { onStart, onWin };

  useEffect(() => {
    view.setRoom(def, storey);
    sounds.width = def.map[0].length;
  }, [view, sounds, def, storey]);
  useEffect(() => {
    view.alive = alive;
  }, [view, alive]);

  // The clock of the whole thing.
  useEffect(() => {
    play.onChange = () => {
      if (play.stage === "running" && !started.current) {
        started.current = true;
        calls.current.onStart();
      }
      redraw();
    };
    play.onWin = () => {
      const { session } = play;
      calls.current.onWin(session.recordings, session.copies, session.world.t);
      if (!onNextRef.current) sounds.play("bell");
      else sounds.play("bell", { rate: 2.4, volume: 0.45 });
    };
    let frame = 0;
    let last = 0;
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      const dt = last ? Math.min(0.25, (now - last) / 1000) : 0;
      last = now;
      const box = view.insets;
      box.top = (top.current?.offsetHeight ?? 0) + 8;
      // Behind the results the dance goes on, in what they leave free.
      box.bottom =
        (panel.current ? panel.current.offsetHeight - 40 : (bottom.current?.offsetHeight ?? 0)) + 8;
      play.frame(dt);
      const { session } = play;
      if (strip.current)
        drawStrip(strip.current, session.plans, {
          ticks: session.ticks,
          now: play.now,
          slot: session.slot,
          running: play.stage === "running",
        });
      if (root.current) root.current.dataset.step = String(play.now);
      if (clock.current) {
        const left = `${seconds(Math.max(0, session.ticks - play.now))} s`;
        if (clock.current.textContent !== left) clock.current.textContent = left;
      }
    };
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      sounds.hush();
    };
  }, [play, view, sounds]);
  const onNextRef = useRef(onNext);
  onNextRef.current = onNext;

  // Nothing moves while the page is hidden.
  useEffect(() => {
    const look = () => {
      const hidden = document.visibilityState === "hidden";
      held.clear();
      if (hidden) {
        play.paused = true;
        sounds.sleep(true);
        setPaused(true);
      }
    };
    const blur = () => held.clear();
    document.addEventListener("visibilitychange", look);
    window.addEventListener("blur", blur);
    return () => {
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("blur", blur);
    };
  }, [play, held, sounds]);
  const resume = () => {
    play.paused = false;
    sounds.sleep(false);
    setPaused(false);
  };

  // Keyboard.
  const actions = useRef({ resume, paused });
  actions.current = { resume, paused };
  useEffect(() => {
    const onButton = () => document.activeElement instanceof HTMLButtonElement;
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = KEYS[e.code];
      const { stage } = play;
      if (actions.current.paused) {
        if (key && !(e.code === "Space" && onButton())) actions.current.resume();
        return;
      }
      if (key) {
        // The space bar still presses a button that has the focus.
        if (e.code === "Space" && onButton()) return;
        if (stage === "done") return;
        e.preventDefault();
        sounds.wake();
        setTouch(false);
        if (stage === "dance" && !e.repeat) play.skip();
        else if (!e.repeat) held.down(e.code, key);
        return;
      }
      if (e.code === "KeyR" || e.code === "Backspace") {
        e.preventDefault();
        play.rewind();
      } else if (/^Digit[1-5]$/.test(e.code)) play.pick(Number(e.code[5]) - 1);
    };
    const up = (e: KeyboardEvent) => held.up(e.code);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [play, held, sounds]);

  const { session, stage } = play;
  const recorded = session.recordings.filter(Boolean).length;
  const grab = touch ? "Grab" : "E";
  const say = coach(def, play, touch) ?? (stage === "ready" && recorded < 2 ? def.hint : undefined);
  const chosen = session.slot >= 0 ? session.recordings[session.slot] : null;
  const old = stage === "ready" && !recorded && dance;
  const quiet = (act: () => void) => (e: { currentTarget: HTMLElement }) => {
    // Let go of the focus, so the space bar goes back to jumping.
    e.currentTarget.blur();
    sounds.wake();
    act();
  };

  return (
    <div
      ref={root}
      data-room={def.id}
      data-stage={stage}
      className="absolute inset-0 flex flex-col justify-between"
      onPointerDown={(e) => {
        sounds.wake();
        if (e.pointerType === "touch") setTouch(true);
        if (stage === "dance") play.skip();
      }}
    >
      <div
        ref={top}
        className="pointer-events-none flex items-start gap-3 bg-linear-to-b from-black/60 to-transparent p-2 pb-3 sm:p-3"
      >
        <button type="button" className={`${SMALL} pointer-events-auto`} onClick={onTower}>
          Tower
        </button>
        <div className="min-w-0 flex-1 pt-0.5">
          <h2 className="font-heading text-lg leading-tight sm:text-xl">{def.name}</h2>
          <p
            aria-live="polite"
            className="min-h-10 text-[15px] leading-5 text-[#f2ead6] sm:min-h-5"
          >
            {stage === "dance"
              ? play.remembering
                ? "Your last dance here. Tap to stop."
                : "All of you, all at once. Tap to skip."
              : say?.replaceAll("{grab}", grab)}
          </p>
        </div>
        <span
          ref={clock}
          title="Left in this loop"
          className={`pt-2 text-base font-semibold tabular-nums ${stage === "done" ? "invisible" : ""}`}
        />
      </div>

      {finish && stage === "done" && (
        <Results
          panel={panel}
          def={def}
          finish={finish}
          onNext={onNext}
          onTower={onTower}
          onAgain={() => {
            onAgain();
            setPlay(new Play(def, held, view, sounds));
          }}
        />
      )}
      {paused && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/55">
          <button type="button" className={MAIN} onClick={resume}>
            Carry on
          </button>
        </div>
      )}

      <div
        ref={bottom}
        className={`bg-linear-to-t from-black/75 via-black/55 to-transparent px-2 pt-4 pb-2 sm:px-3 ${
          stage === "dance" || stage === "done" ? "invisible" : ""
        } ${stage === "done" ? "hidden" : ""}`}
      >
        <div className="mx-auto max-w-3xl">
          <div className="flex items-center gap-1.5">
            {YOU.map(({ coat, name }, i) => {
              const has = !!session.recordings[i];
              const mine = session.slot === i;
              return (
                <button
                  key={name}
                  type="button"
                  disabled={stage !== "ready"}
                  aria-pressed={mine}
                  aria-label={`Number ${i + 1}, ${name.toLowerCase()}: ${has ? "recorded, choose to do it again" : mine ? "you now" : "free"}`}
                  onClick={quiet(() => play.pick(i))}
                  style={{
                    background: has || mine ? coat : "transparent",
                    outlineColor: "#fff6df",
                  }}
                  className={`h-10 w-10 rounded-[5px] text-base font-bold transition-transform sm:w-11 ${
                    has || mine
                      ? "text-[#1d1a17]"
                      : "text-[#fff6df]/70 ring-1 ring-[#fff6df]/30 ring-inset"
                  } ${mine ? "outline-2 outline-offset-2" : has ? "opacity-85" : ""}`}
                >
                  {i + 1}
                </button>
              );
            })}
            <div className="ml-auto flex gap-1.5">
              {stage === "ready" && chosen && (
                <button
                  type="button"
                  className={SMALL}
                  onClick={quiet(() => play.wipe(session.slot))}
                >
                  Wipe {session.slot + 1}
                </button>
              )}
              {old && (
                <button
                  type="button"
                  className={SMALL}
                  onClick={quiet(() => {
                    const recs = readDance(old);
                    if (recs) play.watch(recs);
                  })}
                >
                  Last dance
                </button>
              )}
              {stage === "ready" && recorded > 0 && (
                <button type="button" className={SMALL} onClick={quiet(play.go)}>
                  {session.slot < 0 ? "Watch" : "Wait"}
                </button>
              )}
              {stage === "running" && (
                <button
                  type="button"
                  className={`${SMALL} !px-4 !text-base ${
                    urge(play) ? "!bg-[#f3bf55] !text-[#1d1a17]" : ""
                  }`}
                  onClick={quiet(play.rewind)}
                >
                  Rewind
                  {!touch && <kbd className="ml-2 font-sans text-xs opacity-70">R</kbd>}
                </button>
              )}
            </div>
          </div>
          <canvas
            ref={strip}
            aria-hidden
            className="mt-2 block w-full"
            style={{ height: STRIP_ROW * SLOTS }}
          />
          {touch ? (
            <Pad held={held} onUse={() => sounds.wake()} />
          ) : (
            <p className="mt-2 text-sm text-[#cfd6cd]">
              Arrows or A and D to walk, up or space to jump, E to grab, R to rewind, 1 to 5 to
              choose who to be.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/** The first room is taught by what you do in it. */
function coach(def: RoomDef, play: Play, touch: boolean): string | undefined {
  const { session, stage } = play;
  if (session.slot < 0 && stage === "ready")
    return "All five are set. Watch them, or choose one to do again.";
  if (stage === "running" && session.slot >= 0) {
    const out = session.world.actor(session.slot)?.out;
    if (out) return "Into the works. That one doesn't count.";
  }
  if (def.id !== "hold-the-door") return undefined;
  if (!session.recordings[0]) {
    if (session.world.down.size) return "The gate is up, but only while you stand here. Rewind.";
    return touch ? "Walk onto the brass plate." : "Walk onto the brass plate, with the arrow keys.";
  }
  if (!session.plans[0]?.doing.includes(DOING.plate))
    return stage === "ready"
      ? "Number 1 never stood on the brass plate. Choose it and do it again."
      : undefined;
  if (stage === "ready")
    return "Number 1 will do all that again. You are number 2: go through the gate.";
  return undefined;
}

/** Is it time to point at the rewind button? Only in the first room. */
const urge = (play: Play) =>
  play.session.def.id === "hold-the-door" &&
  !play.session.recordings[0] &&
  play.session.world.down.size > 0;

function Results({
  panel,
  def,
  finish,
  onNext,
  onTower,
  onAgain,
}: {
  panel: RefObject<HTMLDivElement | null>;
  def: RoomDef;
  finish: Finish;
  onNext: (() => void) | null;
  onTower: () => void;
  onAgain: () => void;
}) {
  const { copies, ticks, gained, minutes } = finish;
  const lines = [
    { ok: true, text: "Out", note: "" },
    {
      ok: copies <= def.needs,
      text: copies === 1 ? "On your own" : `With ${copies} of you`,
      note: copies <= def.needs ? "as few as it takes" : `it can be done with ${def.needs}`,
    },
    {
      ok: ticks <= def.par * 60,
      text: `In ${seconds(ticks)} seconds`,
      note: ticks <= def.par * 60 ? "" : `quick is ${def.par}`,
    },
  ];
  const whole = minutes >= MARKS_IN_ALL;
  return (
    <div
      ref={panel}
      className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/90 via-black/80 to-transparent px-4 pt-14 pb-4 sm:pb-6"
    >
      <div className="mx-auto max-w-xl">
        {!onNext && (
          <h3 className="font-heading text-2xl">
            {whole ? "Twelve o'clock" : "The clock is going"}
          </h3>
        )}
        {!onNext && (
          <p className="mt-1 text-[#f2ead6]">
            {whole
              ? "Every room, as few of you as it takes, as quick as it goes. The clock strikes the full hour."
              : "Down in the street people stop and look up. It has not struck the full hour yet: some rooms can still be done with fewer of you, or faster."}
          </p>
        )}
        <ul className="mt-2 space-y-1">
          {lines.map(({ ok, text, note }) => (
            <li key={text} className="flex items-center gap-2.5">
              <Tick on={ok} />
              <span className={ok ? "" : "text-[#cfd6cd]"}>{text}</span>
              {note && <span className="text-sm text-[#cfd6cd]">{note}</span>}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-sm text-[#cfd6cd]">
          {gained > 0
            ? `The tower clock moves on ${gained} ${gained === 1 ? "minute" : "minutes"}: ${minutes} of ${MARKS_IN_ALL}.`
            : `The tower clock stays at ${minutes} of ${MARKS_IN_ALL} minutes.`}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {onNext ? (
            <button type="button" className={MAIN} onClick={onNext}>
              Next room
            </button>
          ) : (
            <button type="button" className={MAIN} onClick={onTower}>
              See the tower
            </button>
          )}
          <button type="button" className={PLAIN} onClick={onAgain}>
            Again
          </button>
          {onNext && (
            <button type="button" className={PLAIN} onClick={onTower}>
              Tower
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function Tick({ on, size = 18 }: { on: boolean; size?: number }) {
  return (
    <svg
      viewBox="0 0 18 18"
      width={size}
      height={size}
      role="img"
      aria-label={on ? "done" : "not yet"}
    >
      <circle
        cx="9"
        cy="9"
        r="7.5"
        fill={on ? "#f3bf55" : "none"}
        stroke={on ? "#f3bf55" : "#cfd6cd"}
        strokeOpacity={on ? 1 : 0.5}
        strokeWidth="1.5"
      />
      {on && <path d="M5.2 9.3l2.7 2.6 5-5.6" fill="none" stroke="#1d1a17" strokeWidth="2" />}
    </svg>
  );
}

/** Thumbs: walk on the left, hands and feet on the right. */
function Pad({ held, onUse }: { held: Held; onUse: () => void }) {
  const hold = (key: number) => ({
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      onUse();
      e.currentTarget.setPointerCapture(e.pointerId);
      held.down(`p${e.pointerId}`, key);
    },
    onPointerUp: (e: PointerEvent) => held.up(`p${e.pointerId}`),
    onPointerCancel: (e: PointerEvent) => held.up(`p${e.pointerId}`),
    onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
  });
  // One wide pad for both ways, so a thumb can slide from one to the other.
  const steer = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    held.down(`p${e.pointerId}`, e.clientX < box.left + box.width / 2 ? LEFT : RIGHT);
  };
  return (
    <div className="mt-2 flex touch-none items-center justify-between">
      <div
        role="group"
        aria-label="Walk"
        className="flex h-[76px] w-[164px] touch-none overflow-hidden rounded-[8px] bg-[#fff6df]/14 ring-1 ring-[#fff6df]/30 ring-inset"
        onPointerDown={(e) => {
          e.preventDefault();
          onUse();
          e.currentTarget.setPointerCapture(e.pointerId);
          steer(e);
        }}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && steer(e)}
        onPointerUp={(e) => held.up(`p${e.pointerId}`)}
        onPointerCancel={(e) => held.up(`p${e.pointerId}`)}
        onContextMenu={(e) => e.preventDefault()}
      >
        <PadArrow label="Left" d="M20 6L9 16l11 10" />
        <PadArrow label="Right" d="M12 6l11 10-11 10" line />
      </div>
      <div className="flex gap-2.5">
        <Round label="Grab" {...hold(GRAB_KEY)}>
          <path d="M8 6v7a8 8 0 0016 0V6M8 6h4v7a4 4 0 008 0V6h4" />
        </Round>
        <Round label="Jump" strong {...hold(JUMP_KEY)}>
          <path d="M16 25V8M8 15l8-8 8 8" />
        </Round>
      </div>
    </div>
  );
}

function PadArrow({ label, d, line = false }: { label: string; d: string; line?: boolean }) {
  return (
    <span
      className={`flex flex-1 items-center justify-center ${line ? "border-l border-[#fff6df]/25" : ""}`}
    >
      <svg viewBox="0 0 32 32" width="34" height="34" role="img" aria-label={label}>
        <path
          d={d}
          fill="none"
          stroke="#fff6df"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

function Round({
  label,
  strong = false,
  children,
  ...rest
}: {
  label: string;
  strong?: boolean;
  children: ReactNode;
} & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      {...rest}
      className={`flex h-[76px] w-[76px] touch-none flex-col items-center justify-center rounded-[8px] text-xs font-semibold ${
        strong
          ? "bg-[#f3bf55] text-[#1d1a17] active:brightness-90"
          : "bg-[#fff6df]/14 ring-1 ring-[#fff6df]/30 ring-inset active:bg-[#fff6df]/30"
      }`}
    >
      <svg
        viewBox="0 0 32 32"
        width="32"
        height="32"
        aria-hidden
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {children}
      </svg>
      {label}
    </button>
  );
}
