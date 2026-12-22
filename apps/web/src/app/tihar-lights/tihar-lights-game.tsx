"use client";

import {
  allLitButSplit,
  cycleLink,
  type Difficulty,
  dailyDifficulty,
  dailyNumber,
  dailyPuzzle,
  emptyStrings,
  hint as findHint,
  type Generated,
  houseState,
  isSolved,
  levelDifficulty,
  levelPuzzle,
  litCount,
  nepalDateKey,
  STAGES,
  setLink,
} from "@khelghar/tihar-lights";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StageFit, StageSplit, useGameStage } from "@/components/game-stage";
import { ThemeRow } from "@/components/theme/theme-picker";
import { useTheme } from "@/components/theme/theme-provider";
import { countPlay } from "@/lib/count-play";
import { playSound } from "@/lib/sound";
import { formatTime, loadProgress, type Progress, saveProgress, streak } from "./progress";
import type { SceneView } from "./scene-view";

type Mode = { kind: "daily"; date: string } | { kind: "level"; level: number };

const DIFFICULTY_NAME: Record<Difficulty, string> = {
  gentle: "Gentle",
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
  expert: "Expert",
};

const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function keyOf(mode: Mode) {
  return mode.kind === "daily" ? `daily:${mode.date}` : `level:${mode.level}`;
}

interface Play {
  mode: Mode;
  key: string;
  game: Generated;
  strings: number[];
  history: number[][];
  seconds: number;
  hints: number;
  /** Opened already finished: shows the answer. */
  done: boolean;
}

function openPuzzle(mode: Mode, progress: Progress): Play {
  const game = mode.kind === "daily" ? dailyPuzzle(mode.date) : levelPuzzle(mode.level);
  const key = keyOf(mode);
  const finish = mode.kind === "daily" ? progress.daily[mode.date] : progress.levels[mode.level];
  const saved = progress.inProgress[key];
  const base = { mode, key, game, history: [] as number[][] };
  if (finish)
    return {
      ...base,
      strings: game.solution.slice(),
      seconds: finish.seconds,
      hints: finish.hints,
      done: true,
    };
  if (saved && saved.strings.length === game.board.links.length) {
    return {
      ...base,
      strings: saved.strings,
      seconds: saved.seconds,
      hints: saved.hints,
      done: false,
    };
  }
  return { ...base, strings: emptyStrings(game.board), seconds: 0, hints: 0, done: false };
}

/** Rendered only in the browser (see tihar-lights-loader), so it can read the date and saved progress directly. */
export function TiharLightsGame() {
  const { full } = useGameStage();
  const [today] = useState(() => nepalDateKey());
  const [progress, setProgress] = useState(loadProgress);
  // First visit starts on level 1 (gentle); after that, today's puzzle.
  const [play, setPlay] = useState<Play>(() => {
    const p = loadProgress();
    const fresh = p.levelsDone === 0 && !Object.keys(p.daily).length;
    return openPuzzle(fresh ? { kind: "level", level: 1 } : { kind: "daily", date: today }, p);
  });
  const [selected, setSelected] = useState<number | null>(null);
  const [flash, setFlash] = useState<{ blocked: number | null; hint: number | null }>({
    blocked: null,
    hint: null,
  });
  const [note, setNote] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  /** Puzzles counted as played on this visit. */
  const countedRef = useRef(new Set<string>());
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<SceneView | null>(null);
  const [mounted, setMounted] = useState(0);
  const { theme, soundOn, setSoundOn } = useTheme();
  const themeRef = useRef(theme);

  const { mode, game, strings, seconds, hints, history } = play;
  const board = game.board;
  const solved = isSolved(board, strings);
  const states = useMemo(
    () => board.puzzle.houses.map((h) => houseState(board, strings, h.id)),
    [board, strings],
  );

  const setMode = (m: Mode) => {
    setPlay(openPuzzle(m, progress));
    setSelected(null);
    setNote(null);
    setCopied(false);
  };

  // Timer: runs while the puzzle is open and not done.
  useEffect(() => {
    if (solved) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible")
        setPlay((p) => ({ ...p, seconds: p.seconds + 1 }));
    }, 1000);
    return () => clearInterval(id);
  }, [solved, play.key]);

  // Keep unfinished work on this device, so a reload carries on.
  useEffect(() => {
    if (play.done || isSolved(play.game.board, play.strings)) return;
    const saved = loadProgress();
    saved.inProgress[play.key] = {
      strings: play.strings,
      seconds: play.seconds,
      hints: play.hints,
    };
    saveProgress(saved);
  }, [play]);

  const sound = useCallback(
    (name: "lay" | "remove" | "lit" | "solved") => {
      if (soundOn) playSound(theme.games.tiharLights.sounds[name], name === "solved" ? 0.9 : 1);
    },
    [soundOn, theme],
  );

  /** Put down new strings; record the finish if that solved it. */
  const commit = (next: number[], extra: Partial<Play> = {}) => {
    const nowSolved = isSolved(board, next);
    // The first string on an empty board starts it; carrying on tomorrow is the same play.
    if (!strings.some(Boolean) && next.some(Boolean) && !countedRef.current.has(play.key)) {
      countedRef.current.add(play.key);
      countPlay("tihar-lights");
    }
    setPlay((p) => ({
      ...p,
      ...extra,
      strings: next,
      history: [...p.history.slice(-200), p.strings],
    }));
    if (!nowSolved) return false;
    const done = { seconds, hints: extra.hints ?? hints };
    const saved = loadProgress();
    delete saved.inProgress[play.key];
    if (mode.kind === "daily") saved.daily[mode.date] = done;
    else {
      saved.levels[mode.level] = done;
      saved.levelsDone = Math.max(saved.levelsDone, mode.level);
    }
    saveProgress(saved);
    setProgress(saved);
    setSelected(null);
    setTimeout(() => sound("solved"), 250);
    return true;
  };

  const onLink = (link: number) => {
    if (solved) return;
    const r = cycleLink(board, strings, link);
    if (!r.ok) {
      setFlash({ blocked: r.by, hint: null });
      setNote("Another string is in the way. Strings can't cross.");
      sound("remove");
      setTimeout(() => setFlash({ blocked: null, hint: null }), 900);
      return;
    }
    const before = litCount(board, strings);
    setNote(null);
    sound(r.count > 0 ? "lay" : "remove");
    const won = commit(r.strings);
    if (!won && litCount(board, r.strings) > before) setTimeout(() => sound("lit"), 90);
  };

  const eventsRef = useRef({ onLink, onSelect: (h: number | null) => setSelected(h) });
  useEffect(() => {
    eventsRef.current.onLink = onLink;
  });

  // Create the PixiJS scene once. pixi.js is only downloaded on this page.
  useEffect(() => {
    let view: SceneView | null = null;
    let disposed = false;
    import("./scene-view").then(({ SceneView }) => {
      if (disposed || !containerRef.current) return;
      view = new SceneView(themeRef.current, {
        onLink: (l) => eventsRef.current.onLink(l),
        onSelect: (h) => eventsRef.current.onSelect(h),
      });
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

  useEffect(() => {
    viewRef.current?.setBoard(board);
  }, [board, mounted]);

  useEffect(() => {
    viewRef.current?.update({
      strings,
      states,
      selected,
      blockedFlash: flash.blocked,
      hintFlash: flash.hint,
      solved,
    });
  }, [strings, states, selected, flash, solved, mounted]);

  const undo = () => {
    if (!history.length || solved) return;
    setPlay((p) => ({
      ...p,
      strings: p.history[p.history.length - 1],
      history: p.history.slice(0, -1),
    }));
    sound("remove");
  };

  const restart = () => {
    if (solved) return;
    commit(emptyStrings(board));
    setSelected(null);
    setNote(null);
  };

  const giveHint = () => {
    if (solved) return;
    const h = findHint(board, strings, game.solution);
    if (!h) return;
    setFlash({ blocked: null, hint: h.link });
    setNote(
      h.kind === "wrong"
        ? "That string wasn't right, so I changed it."
        : "Here's one string that belongs in the answer.",
    );
    sound("lay");
    commit(setLink(board, strings, h.link, h.count), { hints: hints + 1 });
    setTimeout(() => setFlash({ blocked: null, hint: null }), 1400);
  };

  const total = game.puzzle.houses.length;
  const lit = states.filter((s) => s === "lit").length;
  const over = states.filter((s) => s === "over").length;
  const split = allLitButSplit(board, strings);
  const groups = split ? countGroups(game.board, strings) : 0;
  const message = solved
    ? "Every house is lit. Shubha Tihar!"
    : (note ??
      (split
        ? `Every house is lit, but they're in ${groups} separate groups. The whole neighbourhood has to join up.`
        : over
          ? `${over === 1 ? "One house has" : `${over} houses have`} too many strings (red number).`
          : selected !== null
            ? "Now tap a house it faces to run a string there."
            : "Drag from a house toward a neighbour, or tap one house then another."));

  const dailyNo = dailyNumber(today);
  const title =
    mode.kind === "daily" ? `Daily puzzle #${dailyNumber(mode.date)}` : `Level ${mode.level}`;
  const diff = mode.kind === "daily" ? dailyDifficulty(mode.date) : levelDifficulty(mode.level);
  const runStreak = streak(progress, today);

  const copyResult = async () => {
    const text = `Khelghar Tihar Lights #${dailyNo} (${DIFFICULTY_NAME[diff]}): every house lit in ${formatTime(seconds)}${
      hints ? `, ${hints} hint${hints === 1 ? "" : "s"}` : ", no hints"
    }`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <StageSplit
      asideWidth="20rem"
      className="flex w-full flex-col items-center gap-6 lg:flex-row lg:items-start lg:justify-center"
      mainClassName={
        full
          ? "flex min-h-0 flex-1 flex-col items-center justify-center"
          : "relative w-full max-w-[640px]"
      }
      asideClassName="w-full max-w-[640px] space-y-4 lg:w-80"
      aside={
        <>
          <div className="grid grid-cols-2 gap-1 rounded-full bg-surface-2 p-1 ring-1 ring-line">
            <button
              onClick={() => setMode({ kind: "daily", date: today })}
              className={`rounded-[4px] px-3 py-1.5 text-sm font-semibold ${mode.kind === "daily" ? "bg-accent text-accent-fg" : "text-muted hover:text-fg"}`}
            >
              Today&apos;s puzzle
            </button>
            <button
              onClick={() =>
                setMode({ kind: "level", level: Math.max(1, progress.levelsDone + 1) })
              }
              className={`rounded-[4px] px-3 py-1.5 text-sm font-semibold ${mode.kind === "level" ? "bg-accent text-accent-fg" : "text-muted hover:text-fg"}`}
            >
              Levels
            </button>
          </div>

          <div className="rounded-md bg-surface p-4 ring-1 ring-line">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-lg font-semibold">{title}</p>
              <p className="text-sm text-muted" aria-label="Time">
                {formatTime(seconds)}
              </p>
            </div>
            <p className="text-xs text-muted">
              {DIFFICULTY_NAME[diff]}
              {mode.kind === "daily"
                ? ` · ${WEEKDAY[new Date(`${mode.date}T00:00:00Z`).getUTCDay()]}`
                : ""}{" "}
              · {total} houses
            </p>
            <div className="mt-3 flex items-center gap-2">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
                <div
                  className="h-full rounded-full bg-accent transition-all"
                  style={{ width: `${(lit / total) * 100}%` }}
                />
              </div>
              <span className="text-xs text-muted">
                {lit}/{total} lit
              </span>
            </div>
            <p
              className={`mt-3 text-sm ${over && !solved && !note ? "text-danger" : "text-muted"}`}
              aria-live="polite"
            >
              {message}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <ActionButton onClick={undo} disabled={!history.length || solved}>
              Undo
            </ActionButton>
            <ActionButton onClick={giveHint} disabled={solved}>
              Hint
            </ActionButton>
            <ActionButton onClick={restart} disabled={solved}>
              Clear
            </ActionButton>
          </div>

          {mode.kind === "level" && (
            <LevelPath
              progress={progress}
              current={mode.level}
              onPick={(level) => setMode({ kind: "level", level })}
            />
          )}

          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-muted">Theme</p>
            <button
              onClick={() => setSoundOn(!soundOn)}
              aria-pressed={soundOn}
              className="rounded-[4px] bg-surface-2 px-3 py-1 text-xs font-semibold ring-1 ring-line hover:brightness-110"
            >
              {soundOn ? "Sound on" : "Sound off"}
            </button>
          </div>
          <ThemeRow />

          <details className="rounded-md bg-surface p-4 text-sm text-muted ring-1 ring-line">
            <summary className="cursor-pointer font-semibold text-fg">How to play</summary>
            <ul className="mt-3 list-disc space-y-1.5 pl-4">
              <li>Each house shows how many light strings must reach it.</li>
              <li>Strings run straight across or down to the next house in line.</li>
              <li>Two houses can share one or two strings, never more.</li>
              <li>Strings can&apos;t cross each other.</li>
              <li>When a house has exactly its number, its diyo lights up.</li>
              <li>Win when every house is lit and they all join into one neighbourhood.</li>
              <li>Tap the gap between two houses to go 1, 2, then no strings.</li>
            </ul>
            <p className="mt-3">
              Every puzzle has exactly one answer, so it can always be worked out without guessing.
              The daily puzzle is the same for everyone and changes at midnight in Nepal. It is
              gentler early in the week and hardest on Saturday.
            </p>
          </details>
        </>
      }
    >
      <StageFit
        ratio={1}
        reserve="7rem"
        normalClassName="relative w-full max-w-[640px]"
        className="relative"
      >
        <div
          ref={containerRef}
          className={
            full
              ? "h-full w-full overflow-hidden rounded-md ring-1 ring-line"
              : "aspect-square w-full overflow-hidden rounded-md ring-1 ring-line"
          }
          aria-label="Tihar Lights puzzle"
        />
        {solved && (
          <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center px-2 sm:bottom-4 sm:px-4">
            <div className="pointer-events-auto rounded-md bg-surface/90 px-4 py-2.5 text-center shadow-2xl ring-1 ring-line backdrop-blur sm:px-6 sm:py-4">
              <p className="text-base font-bold sm:text-lg">
                {mode.kind === "daily"
                  ? `Puzzle #${dailyNumber(mode.date)} done`
                  : `Level ${mode.level} done`}{" "}
                in {formatTime(seconds)}
              </p>
              <p className="text-sm text-muted">
                {hints ? `${hints} hint${hints === 1 ? "" : "s"} used` : "No hints"}
                {mode.kind === "daily" && runStreak > 1 ? ` · ${runStreak} days in a row` : ""}
              </p>
              <div className="mt-2 flex flex-wrap justify-center gap-2 sm:mt-3">
                {mode.kind === "daily" ? (
                  <>
                    <button
                      onClick={copyResult}
                      className="rounded-[4px] bg-accent px-4 py-1.5 text-sm font-semibold text-accent-fg hover:brightness-110"
                    >
                      {copied ? "Copied" : "Copy result"}
                    </button>
                    <button
                      onClick={() =>
                        setMode({ kind: "level", level: Math.min(progress.levelsDone + 1, 9999) })
                      }
                      className="rounded-[4px] bg-surface-2 px-4 py-1.5 text-sm font-semibold ring-1 ring-line hover:brightness-110"
                    >
                      Play the levels
                    </button>
                  </>
                ) : (
                  <button
                    onClick={() => setMode({ kind: "level", level: mode.level + 1 })}
                    className="rounded-[4px] bg-accent px-4 py-1.5 text-sm font-semibold text-accent-fg hover:brightness-110"
                  >
                    Next level
                  </button>
                )}
              </div>
              {mode.kind === "daily" && (
                <p className="mt-2 hidden text-xs text-muted sm:block">
                  A new puzzle comes at midnight, Nepal time.
                </p>
              )}
            </div>
          </div>
        )}
      </StageFit>
    </StageSplit>
  );
}

function countGroups(board: Generated["board"], strings: readonly number[]) {
  const n = board.puzzle.houses.length;
  const seen = new Set<number>();
  let groups = 0;
  for (let h = 0; h < n; h++) {
    if (seen.has(h)) continue;
    groups++;
    const order = [h];
    seen.add(h);
    while (order.length) {
      const x = order.pop()!;
      for (const l of board.linksOf[x]) {
        if (!strings[l]) continue;
        const link = board.links[l];
        const o = link.a === x ? link.b : link.a;
        if (!seen.has(o)) {
          seen.add(o);
          order.push(o);
        }
      }
    }
  }
  return groups;
}

function ActionButton({
  children,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="rounded-[4px] bg-surface-2 px-3 py-2 text-sm font-semibold ring-1 ring-line hover:brightness-110 disabled:opacity-40"
    >
      {children}
    </button>
  );
}

function LevelPath({
  progress,
  current,
  onPick,
}: {
  progress: Progress;
  current: number;
  onPick: (level: number) => void;
}) {
  const unlocked = progress.levelsDone + 1;
  const shown = Math.max(36, Math.ceil((unlocked + 6) / 6) * 6);
  return (
    <div className="space-y-3 rounded-md bg-surface p-4 ring-1 ring-line">
      {STAGES.map((stage, i) => {
        const end = (STAGES[i + 1]?.from ?? shown + 1) - 1;
        if (stage.from > shown) return null;
        const levels = Array.from({ length: end - stage.from + 1 }, (_, k) => stage.from + k);
        return (
          <div key={stage.name}>
            <p className="text-sm font-medium text-muted">
              {stage.name}{" "}
              <span className="font-normal normal-case">· {DIFFICULTY_NAME[stage.difficulty]}</span>
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {levels.map((level) => {
                const done = !!progress.levels[level] || level <= progress.levelsDone;
                const open = level <= unlocked;
                return (
                  <button
                    key={level}
                    disabled={!open}
                    onClick={() => onPick(level)}
                    aria-current={level === current}
                    className={`h-8 w-8 rounded-full text-xs font-semibold ring-1 transition ${
                      level === current
                        ? "bg-accent text-accent-fg ring-accent"
                        : done
                          ? "bg-accent/25 text-fg ring-accent/50"
                          : open
                            ? "bg-surface-2 text-fg ring-line hover:ring-accent"
                            : "bg-surface-2 text-muted opacity-50 ring-line"
                    }`}
                  >
                    {level}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
