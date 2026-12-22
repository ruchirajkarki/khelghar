"use client";

import {
  ChungiRun,
  KICKS,
  type KickKind,
  MAX_PLAYERS,
  MIN_PLAYERS,
  NAME_MAX,
  type RunEvent,
  type RunResult,
  type Standing,
  TURN_CHOICES,
  TurnGame,
} from "@khelghar/chungi";
import type { SoundRecipe } from "@khelghar/themes";
import { useCallback, useEffect, useRef, useState } from "react";
import { StageSplit, useGameStage } from "@/components/game-stage";
import { lobbyUi } from "@/components/lobby/ui";
import { useTheme } from "@/components/theme/theme-provider";
import { countPlay } from "@/lib/count-play";
import { playSound } from "@/lib/sound";
import type { CourtyardView, FrameState } from "./courtyard-view";
import * as S from "./sounds";

const BEST_KEY = "khelghar:chungi:best";
const NAMES_KEY = "khelghar:chungi:names";

const ui = {
  panel: lobbyUi.panel,
  button: lobbyUi.button,
  quietButton: lobbyUi.quietButton,
  input: lobbyUi.input,
  tab: (on: boolean) =>
    `rounded-[4px] px-4 py-1.5 text-sm font-semibold ring-1 transition ${
      on
        ? "bg-accent text-accent-fg ring-accent"
        : "bg-surface text-fg ring-line hover:ring-accent/60"
    }`,
  label: lobbyUi.label,
};

type Mode = "solo" | "turns";
/** idle: nothing started; setup: entering names; ready: a turn is about to start;
 *  running: ball in the air; over: a run just ended; final: the turns game is over. */
type Phase = "idle" | "setup" | "ready" | "running" | "over" | "final";

interface Best {
  score: number;
  kicks: number;
}

interface Hud {
  kicks: number;
  score: number;
  multiplier: number;
  called: "knee" | "heel" | null;
}

const EMPTY_HUD: Hud = { kicks: 0, score: 0, multiplier: 1, called: null };

/** What the screen shows of a turns game (a snapshot, so render never reads the ref). */
interface TurnView {
  current: number;
  currentName: string;
  round: number;
  turnsEach: number;
  finished: boolean;
  leaderTotal: number;
  standings: Standing[];
  winners: Standing[];
}

const snap = (g: TurnGame): TurnView => ({
  current: g.current,
  currentName: g.currentPlayer.name,
  round: g.round,
  turnsEach: g.turnsEach,
  finished: g.finished,
  leaderTotal: g.leaderTotal(),
  standings: g.standings(),
  winners: g.winners(),
});

const KEY_KINDS: Record<string, KickKind> = {
  " ": "kick",
  j: "kick",
  arrowdown: "kick",
  k: "knee",
  arrowup: "knee",
  l: "heel",
  arrowright: "heel",
};

const KIND_SOUND: Record<KickKind, SoundRecipe> = { kick: S.KICK, knee: S.KNEE, heel: S.HEEL };

const BUTTONS: { kind: KickKind; label: string; keys: string }[] = [
  { kind: "kick", label: "Kick", keys: "Space / J" },
  { kind: "knee", label: "Knee", keys: "K" },
  { kind: "heel", label: "Heel", keys: "L" },
];

/** ms since the run started. */
const elapsed = (l: { startAt: number }) => performance.now() - l.startAt;

const endLine = (r: RunResult) =>
  r.reason === "away"
    ? "The chungi flew off to the side."
    : r.reason === "whiffed"
      ? "You swung too soon, and the chungi hit the ground."
      : "The chungi hit the ground.";

export function ChungiGame() {
  const { theme, soundOn } = useTheme();
  const { full } = useGameStage();
  const [mode, setMode] = useState<Mode>("solo");
  const [phase, setPhaseState] = useState<Phase>("idle");
  const [hud, setHud] = useState<Hud>(EMPTY_HUD);
  const [result, setResult] = useState<RunResult | null>(null);
  const [best, setBest] = useState<Best>({ score: 0, kicks: 0 });
  const [newBest, setNewBest] = useState(false);
  // Taking turns.
  const [names, setNames] = useState<string[]>(["", ""]);
  const [turnsEach, setTurnsEach] = useState<number>(1);
  const [tv, setTv] = useState<TurnView | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<CourtyardView | null>(null);
  const themeRef = useRef(theme);
  const soundRef = useRef(soundOn);
  const phaseRef = useRef<Phase>("idle");
  const modeRef = useRef<Mode>("solo");
  const bestRef = useRef<Best>({ score: 0, kicks: 0 });
  const turnsRef = useRef<TurnGame | null>(null);
  const live = useRef<{
    run: ChungiRun | null;
    startAt: number;
    lastKick: { kind: KickKind; at: number } | null;
    endedAt: number | null;
  }>({ run: null, startAt: 0, lastKick: null, endedAt: null });

  const setPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  }, []);

  const sound = useCallback((r: SoundRecipe, v = 1) => {
    if (soundRef.current) playSound(r, v);
  }, []);

  useEffect(() => {
    soundRef.current = soundOn;
  }, [soundOn]);

  // Saved best and names (browser only).
  useEffect(() => {
    try {
      const b = JSON.parse(localStorage.getItem(BEST_KEY) ?? "null") as Best | null;
      if (b && typeof b.score === "number") {
        bestRef.current = b;
        // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, once
        setBest(b);
      }
      const n = JSON.parse(localStorage.getItem(NAMES_KEY) ?? "null") as string[] | null;
      if (Array.isArray(n) && n.length >= MIN_PLAYERS && n.length <= MAX_PLAYERS)
        setNames(n.map(String));
    } catch {}
  }, []);

  // ---- the run ----

  const finishRun = useCallback(() => {
    const L = live.current;
    if (!L.run) return;
    const r = L.run.result();
    L.endedAt = elapsed(live.current);
    sound(S.DROP);
    setResult(r);
    if (modeRef.current === "solo") {
      const b = bestRef.current;
      const better = r.score > b.score;
      const nb = { score: Math.max(b.score, r.score), kicks: Math.max(b.kicks, r.kicks) };
      bestRef.current = nb;
      setBest(nb);
      setNewBest(better && r.score > 0);
      if (better && r.score > 0) setTimeout(() => sound(S.NEW_BEST), 500);
      try {
        localStorage.setItem(BEST_KEY, JSON.stringify(nb));
      } catch {}
      setPhase("over");
    } else {
      const g = turnsRef.current;
      if (g) {
        g.record(r);
        setTv(snap(g));
        setPhase(g.finished ? "final" : "over");
        if (g.finished) setTimeout(() => sound(S.NEW_BEST), 500);
      }
    }
  }, [setPhase, sound]);

  const handleEvents = useCallback(
    (events: RunEvent[]) => {
      const L = live.current;
      const view = viewRef.current;
      for (const e of events) {
        if (e.type === "kick") {
          L.lastKick = { kind: e.kind, at: elapsed(live.current) };
          sound(KIND_SOUND[e.kind]);
          if (e.grade === "perfect") sound(S.PERFECT);
          if (e.called) {
            sound(S.CALLED);
            view?.flash(`${KICKS[e.kind].label}! +${e.points}`, "accent");
          } else if (e.kind !== "kick") {
            view?.flash(
              `${KICKS[e.kind].label} +${e.points}`,
              e.grade === "perfect" ? "perfect" : "good",
            );
          } else {
            view?.flash(
              e.grade === "perfect" ? "Perfect" : "Good",
              e.grade === "perfect" ? "perfect" : "good",
            );
          }
        } else if (e.type === "whiff") {
          L.lastKick = { kind: e.kind, at: elapsed(live.current) };
          sound(S.WHIFF);
          view?.flash("Too soon!", "bad");
        } else if (e.type === "call") {
          sound(S.CALL);
        } else if (e.type === "end") {
          if (e.reason !== "whiffed")
            view?.flash(e.reason === "away" ? "Out of reach!" : "Dropped!", "bad");
        }
      }
      const run = L.run;
      if (run) {
        setHud({
          kicks: run.kicks,
          score: run.score,
          multiplier: run.multiplier,
          called: run.called,
        });
        if (run.ended && phaseRef.current === "running") finishRun();
      }
    },
    [finishRun, sound],
  );

  const startRun = useCallback(() => {
    live.current = {
      run: new ChungiRun((Math.random() * 2 ** 31) | 0),
      startAt: performance.now(),
      lastKick: null,
      endedAt: null,
    };
    setHud(EMPTY_HUD);
    setResult(null);
    setNewBest(false);
    // Taking turns is one play, counted when the turns begin.
    if (modeRef.current === "solo") countPlay("chungi");
    sound(S.TOSS);
    setPhase("running");
  }, [setPhase, sound]);

  const kick = useCallback(
    (kind: KickKind) => {
      const run = live.current.run;
      if (phaseRef.current !== "running" || !run) return;
      handleEvents(run.kick(elapsed(live.current), kind));
    },
    [handleEvents],
  );

  // Watch for the ball dropping between taps.
  useEffect(() => {
    if (phase !== "running") return;
    let raf = 0;
    const loop = () => {
      const run = live.current.run;
      if (run && !run.ended) {
        const ev = run.update(elapsed(live.current));
        if (ev.length) handleEvents(ev);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [phase, handleEvents]);

  // Keys.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      )
        return;
      const k = e.key.toLowerCase();
      const kind = KEY_KINDS[k];
      if (phaseRef.current === "running" && kind) {
        e.preventDefault();
        kick(kind);
      } else if (
        (k === " " || k === "enter") &&
        (phaseRef.current === "idle" || phaseRef.current === "ready")
      ) {
        e.preventDefault();
        if (modeRef.current === "solo" || phaseRef.current === "ready") startRun();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [kick, startRun]);

  // ---- the picture ----

  useEffect(() => {
    let disposed = false;
    let view: CourtyardView | null = null;
    const frame = (): FrameState => {
      const L = live.current;
      const run = L.run;
      const p = phaseRef.current;
      if (!run || p === "idle" || p === "setup" || p === "ready") {
        return { ballH: null, drift: 0, kick: null, dropped: false };
      }
      const t = elapsed(live.current);
      const awayBoost =
        run.ended === "away" && L.endedAt !== null
          ? (Math.sign(run.drift) * (t - L.endedAt)) / 60
          : 0;
      return {
        ballH: run.heightAt(t),
        drift: run.drift + awayBoost,
        kick: L.lastKick ? { kind: L.lastKick.kind, age: t - L.lastKick.at } : null,
        dropped: run.ended !== null,
      };
    };
    import("./courtyard-view").then(({ CourtyardView }) => {
      if (disposed || !containerRef.current) return;
      view = new CourtyardView(themeRef.current, frame);
      viewRef.current = view;
      void view.mount(containerRef.current);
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
  }, [theme]);

  // ---- modes ----

  const switchMode = (m: Mode) => {
    if (phaseRef.current === "running") return;
    modeRef.current = m;
    setMode(m);
    live.current.run = null;
    turnsRef.current = null;
    setTv(null);
    setResult(null);
    setPhase(m === "solo" ? "idle" : "setup");
  };

  const beginTurns = () => {
    const g = new TurnGame(names, turnsEach);
    turnsRef.current = g;
    countPlay("chungi");
    try {
      localStorage.setItem(NAMES_KEY, JSON.stringify(g.players.map((p) => p.name)));
    } catch {}
    setNames(g.players.map((p) => p.name));
    live.current.run = null;
    setTv(snap(g));
    setPhase("ready");
  };

  const nextTurn = () => {
    live.current.run = null;
    setResult(null);
    setPhase("ready");
  };

  const g = tv;
  const standings: Standing[] = tv ? tv.standings : [];
  const running = phase === "running";

  return (
    <StageSplit
      asideWidth="20rem"
      className="grid gap-4 lg:grid-cols-[1fr_320px]"
      mainClassName={full ? "flex min-h-0 flex-1 flex-col gap-3" : "flex flex-col gap-3"}
      asideClassName="flex flex-col gap-4"
      aside={
        <>
          {mode === "solo" ? (
            <div className={ui.panel}>
              <div className={ui.label}>Your best</div>
              <div className="mt-1 flex items-baseline gap-4">
                <div>
                  <span className="text-2xl font-bold tabular-nums">{best.score}</span>{" "}
                  <span className="text-sm text-muted">points</span>
                </div>
                <div>
                  <span className="text-2xl font-bold tabular-nums">{best.kicks}</span>{" "}
                  <span className="text-sm text-muted">kicks</span>
                </div>
              </div>
              <p className="mt-1 text-xs text-muted">Saved on this device.</p>
            </div>
          ) : (
            g && (
              <div className={ui.panel}>
                <div className={ui.label}>Scores</div>
                <Standings rows={standings} current={phase === "final" ? undefined : g.current} />
              </div>
            )
          )}
          <div className={ui.panel}>
            <div className={ui.label}>How to play</div>
            <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-sm text-muted">
              <li>
                Kick as the chungi comes down to your foot. Tap the picture, the Kick button, or
                press Space.
              </li>
              <li>One swing per kick: too early and you miss, too late and it drops.</li>
              <li>Each kick makes it a little faster.</li>
              <li>
                <span className="text-fg">Knee</span> is a short, quick juggle.{" "}
                <span className="text-fg">Heel</span> is a kick behind your back that sends it high.
                Tricks score more but need sharper timing.
              </li>
              <li>When the game calls a trick, land it on the next kick for triple points.</li>
              <li>
                Perfect kicks in a row raise your multiplier, up to x4. Sloppy kicks push the chungi
                sideways.
              </li>
            </ul>
          </div>
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <button
          className={ui.tab(mode === "solo")}
          onClick={() => switchMode("solo")}
          disabled={running}
        >
          Solo
        </button>
        <button
          className={ui.tab(mode === "turns")}
          onClick={() => switchMode("turns")}
          disabled={running}
        >
          Take turns
        </button>
        {mode === "turns" && g && !running && (
          <button className={ui.quietButton} onClick={() => switchMode("turns")}>
            New game
          </button>
        )}
      </div>

      <div
        className={
          full
            ? "relative flex min-h-[56dvh] flex-1 flex-col overflow-hidden rounded-md ring-1 ring-line lg:min-h-[260px]"
            : "relative overflow-hidden rounded-md ring-1 ring-line"
        }
      >
        <div
          ref={containerRef}
          className={
            full
              ? "min-h-[56dvh] w-full flex-1 touch-manipulation select-none lg:min-h-[260px]"
              : "h-[58vh] max-h-[560px] min-h-[340px] w-full touch-manipulation select-none"
          }
          onPointerDown={(e) => {
            if (phaseRef.current === "running") {
              e.preventDefault();
              kick("kick");
            }
          }}
        />

        {/* Score strip */}
        {(running || phase === "over") && (
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-3">
            <div className="rounded-[5px] bg-black/45 px-3 py-1.5 text-white">
              <div className="text-3xl font-bold leading-none tabular-nums">{hud.kicks}</div>
              <div className="text-xs opacity-80">kicks</div>
            </div>
            {hud.called && running && (
              <div className="animate-pulse rounded-[5px] bg-accent px-4 py-2 font-heading text-lg font-bold text-accent-fg shadow">
                {KICKS[hud.called].label}!
              </div>
            )}
            <div className="rounded-[5px] bg-black/45 px-3 py-1.5 text-right text-white">
              <div className="text-2xl font-bold leading-none tabular-nums">{hud.score}</div>
              <div className="text-xs opacity-80">
                points{hud.multiplier > 1 ? ` · x${hud.multiplier}` : ""}
              </div>
            </div>
          </div>
        )}

        {/* Overlays */}
        {!running && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/35 p-4">
            <div className="w-full max-w-sm rounded-md bg-surface p-5 text-fg shadow-xl ring-1 ring-line">
              {phase === "idle" && (
                <div className="text-center">
                  <h2 className="font-heading text-2xl font-bold">Keep it up</h2>
                  <p className="mt-2 text-sm text-muted">
                    Kick when the chungi comes down to your foot. It gets faster. Land the trick the
                    game calls for big points.
                  </p>
                  <button className={`${ui.button} mt-4`} onClick={startRun}>
                    Toss the chungi
                  </button>
                </div>
              )}

              {phase === "setup" && (
                <div>
                  <h2 className="font-heading text-xl font-bold">Who&apos;s playing?</h2>
                  <p className="mt-1 text-sm text-muted">
                    Pass the phone round. Highest total wins.
                  </p>
                  <div className="mt-3 flex flex-col gap-2">
                    {names.map((n, i) => (
                      <div key={i} className="flex gap-2">
                        <input
                          className={ui.input}
                          value={n}
                          maxLength={NAME_MAX}
                          placeholder={`Player ${i + 1}`}
                          onChange={(e) =>
                            setNames(names.map((x, j) => (j === i ? e.target.value : x)))
                          }
                        />
                        {names.length > MIN_PLAYERS && (
                          <button
                            className={ui.quietButton}
                            aria-label={`Remove player ${i + 1}`}
                            onClick={() => setNames(names.filter((_, j) => j !== i))}
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  {names.length < MAX_PLAYERS && (
                    <button
                      className={`${ui.quietButton} mt-2`}
                      onClick={() => setNames([...names, ""])}
                    >
                      + Add player
                    </button>
                  )}
                  <div className="mt-4">
                    <div className={ui.label}>Turns each</div>
                    <div className="mt-1 flex gap-2">
                      {TURN_CHOICES.map((n) => (
                        <button
                          key={n}
                          className={ui.tab(turnsEach === n)}
                          onClick={() => setTurnsEach(n)}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button className={`${ui.button} mt-4 w-full`} onClick={beginTurns}>
                    Start
                  </button>
                </div>
              )}

              {phase === "ready" && g && (
                <div className="text-center">
                  <div className={ui.label}>
                    Round {g.round} of {g.turnsEach}
                  </div>
                  <h2 className="mt-1 font-heading text-2xl font-bold">
                    {g.currentName}&apos;s turn
                  </h2>
                  <p className="mt-2 text-sm text-muted">
                    {g.leaderTotal > 0
                      ? `Score to beat: ${g.leaderTotal} points.`
                      : "First one up. Set the score to beat."}
                  </p>
                  <button className={`${ui.button} mt-4`} onClick={startRun}>
                    Toss the chungi
                  </button>
                </div>
              )}

              {phase === "over" && result && (
                <div className="text-center">
                  <p className="text-sm text-muted">{endLine(result)}</p>
                  <div className="mt-1 font-heading text-4xl font-bold">{result.score}</div>
                  <div className="text-sm text-muted">points</div>
                  {newBest && <div className="mt-2 font-semibold text-accent">New best!</div>}
                  <RunStats r={result} />
                  {mode === "solo" ? (
                    <button className={`${ui.button} mt-4`} onClick={startRun}>
                      Go again
                    </button>
                  ) : (
                    g && (
                      <button className={`${ui.button} mt-4`} onClick={nextTurn}>
                        Pass to {g.currentName}
                      </button>
                    )
                  )}
                </div>
              )}

              {phase === "final" && g && (
                <div className="text-center">
                  <div className={ui.label}>Game over</div>
                  <h2 className="mt-1 font-heading text-2xl font-bold">
                    {g.winners.length > 1
                      ? `${g.winners.map((w) => w.name).join(" and ")} share it!`
                      : `${g.winners[0]?.name} wins!`}
                  </h2>
                  {result && (
                    <p className="mt-1 text-sm text-muted">
                      Last turn: {result.score} points, {result.kicks} kicks.
                    </p>
                  )}
                  <Standings rows={standings} />
                  <div className="mt-4 flex justify-center gap-2">
                    <button className={ui.button} onClick={beginTurns}>
                      Play again
                    </button>
                    <button className={ui.quietButton} onClick={() => switchMode("turns")}>
                      Change players
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Kick buttons: big for thumbs on a phone. */}
      <div className="grid shrink-0 grid-cols-3 gap-2">
        {BUTTONS.map((b) => (
          <button
            key={b.kind}
            className={`touch-manipulation select-none rounded-md px-2 py-4 font-heading text-lg font-bold ring-1 transition active:scale-95 disabled:opacity-40 ${
              hud.called === b.kind && running
                ? "bg-accent text-accent-fg ring-accent"
                : "bg-surface-2 text-fg ring-line"
            }`}
            disabled={!running}
            onPointerDown={(e) => {
              e.preventDefault();
              kick(b.kind);
            }}
          >
            {b.label}
            <span className="mt-0.5 hidden text-xs font-normal text-muted sm:block">{b.keys}</span>
          </button>
        ))}
      </div>
    </StageSplit>
  );
}

function RunStats({ r }: { r: RunResult }) {
  return (
    <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
      <Stat n={r.kicks} label="kicks" />
      <Stat n={r.perfects} label="perfect" />
      <Stat n={r.tricks} label="tricks" />
    </div>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <div className="rounded-[5px] bg-surface-2 px-2 py-1.5">
      <div className="font-bold tabular-nums">{n}</div>
      <div className="text-xs text-muted">{label}</div>
    </div>
  );
}

function Standings({ rows, current }: { rows: Standing[]; current?: number }) {
  return (
    <ol className="mt-2 flex flex-col gap-1 text-left text-sm">
      {rows.map((s) => (
        <li
          key={s.seat}
          className={`flex items-center justify-between rounded-lg px-2 py-1 ${
            current === s.seat ? "bg-surface-2 ring-1 ring-accent/60" : ""
          }`}
        >
          <span>
            <span className="mr-2 text-muted">{s.rank}.</span>
            {s.name}
          </span>
          <span className="font-semibold tabular-nums">{s.total}</span>
        </li>
      ))}
    </ol>
  );
}
