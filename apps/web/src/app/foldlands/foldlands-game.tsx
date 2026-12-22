"use client";

import {
  allowedFolds,
  begin,
  type Dir,
  dailyNumber,
  E,
  type Fold,
  type FoldMap,
  fold as foldRule,
  houses,
  isDelivered,
  type Journey,
  N,
  nepalDateKey,
  open as openRule,
  parseMap,
  pathTo,
  printMap,
  S,
  STORY,
  sideUp,
  step,
  steps,
  storyMap,
  topCells,
  W,
  walks,
} from "@khelghar/foldlands";
import { useCallback, useEffect, useRef, useState } from "react";
import { useGameStage } from "@/components/game-stage";
import { lobbyUi } from "@/components/lobby/ui";
import { useTheme } from "@/components/theme/theme-provider";
import { countPlay } from "@/lib/count-play";
import { LETTERS } from "./letters";
import { better, firstOpen, loadProgress, type Progress, saveProgress, streak } from "./progress";
import { Sounds } from "./sounds";
import type { Answer, Question } from "./think-worker";
import { tipFor } from "./tips";
import { FoldView } from "./view";
import "./foldlands.css";

type Past =
  | { kind: "fold"; before: Journey; move: Fold }
  | { kind: "open"; before: Journey }
  | { kind: "walk"; before: Journey };

interface Play {
  /** Place in the story, or null for a daily map. */
  index: number | null;
  date: string | null;
  map: FoldMap;
  /** Fewest folds that work. */
  folds: number;
}

type Status = "loading" | "ready" | "failed";
/** The edge a fold is pulled by, and which way it goes. */
const EDGE = {
  [N]: ["bottom", "up"],
  [E]: ["left", "to the right"],
  [S]: ["top", "down"],
  [W]: ["right", "to the left"],
} as Record<Dir, readonly [string, string]>;
type Omitted<T> = T extends unknown ? Omit<T, "id"> : never;

const storyPlay = (index: number): Play => ({
  index,
  date: null,
  map: storyMap(index),
  folds: STORY[index].folds,
});

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Controls that lie on the desk: cream slips, the same in every theme like the desk itself. */
const slip =
  "min-h-11 rounded-[4px] bg-[#f3e8d0] px-2.5 text-sm font-semibold text-[#3b2a20] shadow-[0_2px_5px_rgb(0_0_0/0.4)] transition-[transform,filter] hover:brightness-105 active:translate-y-px disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f3e8d0] sm:px-4";

export function FoldlandsGame() {
  const { full } = useGameStage();
  const { soundOn, setSoundOn } = useTheme();
  const [progress, setProgress] = useState<Progress>(loadProgress);
  const [today] = useState(() => nepalDateKey());
  const [play, setPlay] = useState<Play>(() =>
    storyPlay(Math.min(firstOpen(loadProgress()), STORY.length - 1)),
  );
  const [journey, setJourney] = useState<Journey>(() => begin(play.map));
  const [past, setPast] = useState<Past[]>([]);
  const [status, setStatus] = useState<Status>("loading");
  const [note, setNote] = useState<string | null>(null);
  const [won, setWon] = useState(false);
  const [under, setUnder] = useState(false);
  const [hinted, setHinted] = useState(false);
  const [waiting, setWaiting] = useState<"hint" | "daily" | null>(null);
  const [hand, setHand] = useState<{ x: number; y: number; dx: number; dy: number } | null>(null);
  const [copied, setCopied] = useState(false);

  const stage = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const view = useRef<FoldView | null>(null);
  const sounds = useRef<Sounds | null>(null);
  const worker = useRef<Worker | null>(null);
  const asked = useRef({ id: 0, done: (_: Answer | null) => {} });
  const counted = useRef(new Set<string>());
  /** The fold the keyboard has picked up. */
  const picked = useRef<number>(-1);

  // The view calls back from its own loop, so it needs the newest state at hand.
  const now = useRef({ play, journey, past, won, hinted, progress });
  now.current = { play, journey, past, won, hinted, progress };
  const commit = useCallback((next: Journey, entry?: Past) => {
    now.current.journey = next;
    setJourney(next);
    if (entry) {
      now.current.past = [...now.current.past, entry];
      setPast(now.current.past);
    }
  }, []);

  const keep = useCallback((next: Progress) => {
    now.current.progress = next;
    setProgress(next);
    saveProgress(next);
  }, []);

  const finish = useCallback(() => {
    const { play: p, journey: j, hinted: h, progress: old } = now.current;
    if (now.current.won) return;
    now.current.won = true;
    setWon(true);
    setNote(null);
    view.current?.celebrate();
    sounds.current?.play("stamp", 1, 1, 0.5);
    const best = { folds: j.folds, own: !h };
    if (p.index !== null)
      keep({ ...old, story: { ...old.story, [p.index]: better(old.story[p.index], best) } });
    else if (p.date)
      keep({ ...old, daily: { ...old.daily, [p.date]: better(old.daily[p.date], best) } });
  }, [keep]);

  const walk = useCallback(
    async (path: number[]) => {
      const v = view.current;
      const { play: p, journey: before } = now.current;
      if (!v || !path.length) return;
      setHand(null);
      let j = before;
      commit(before, { kind: "walk", before });
      await v.playWalk(path, (cell) => {
        const next = step(p.map, j, cell);
        if (next.delivered !== j.delivered) sounds.current?.play("bell", 0.9);
        j = next;
        commit(j);
        v.follow(j);
      });
      if (now.current.play === p && isDelivered(p.map, now.current.journey)) finish();
    },
    [commit, finish],
  );

  const tap = useCallback(
    (cell: number) => {
      const { play: p, journey: j, won: over } = now.current;
      if (over) return;
      let path = pathTo(p.map, j, cell);
      if (!path) {
        // No road there: go as near as the road does.
        const far = (c: number) =>
          Math.hypot(j.paper.x[c] - j.paper.x[cell], j.paper.y[c] - j.paper.y[cell]);
        let best = j.at;
        for (const c of walks(p.map, j.paper, j.at, j.pressed).keys())
          if (far(c) < far(best)) best = c;
        path = best === j.at ? null : pathTo(p.map, j, best);
        setNote("No road goes there yet.");
      } else setNote(null);
      if (path?.length) void walk(path);
      else if (cell !== j.at) view.current?.shrug();
    },
    [walk],
  );

  const folded = useCallback(
    (move: Fold) => {
      const { play: p, journey: j } = now.current;
      const result = foldRule(p.map, j, move);
      if (!result.ok) return;
      picked.current = -1;
      const name = p.date ?? String(p.index);
      if (!counted.current.has(name)) {
        counted.current.add(name);
        countPlay("foldlands");
      }
      setNote(null);
      commit(result.journey, { kind: "fold", before: j, move });
    },
    [commit],
  );

  const blocked = useCallback((why: "standing" | "covered" | "thick") => {
    view.current?.shrug();
    setNote(
      why === "standing"
        ? "The courier is standing on that part. Fold from another edge, or walk somewhere else first."
        : why === "covered"
          ? "That would land on the courier."
          : "The paper is too thick to fold there.",
    );
  }, []);

  // One WebGL view for as long as the page is open.
  useEffect(() => {
    const host = stage.current;
    if (!host) return;
    const abort = new AbortController();
    const s = new Sounds();
    sounds.current = s;
    FoldView.create(
      host,
      s,
      {
        onFold: folded,
        onTap: tap,
        onBlocked: blocked,
        onGrab: () => {
          s.wake();
          setHand(null);
          if (view.current?.lookingUnderneath) {
            setUnder(false);
            void view.current.lookUnderneath(false);
          }
        },
      },
      abort.signal,
    )
      .then((made) => {
        if (abort.signal.aborted) return made.dispose();
        view.current = made;
        made.setMap(now.current.play.map, now.current.journey);
        setStatus("ready");
      })
      .catch((error) => {
        if (abort.signal.aborted) return;
        console.warn("Foldlands can't draw here", error);
        setStatus("failed");
      });
    const onHide = () => s.setHidden(document.hidden);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      abort.abort();
      document.removeEventListener("visibilitychange", onHide);
      view.current?.dispose();
      view.current = null;
      s.dispose();
      worker.current?.terminate();
      worker.current = null;
    };
  }, [folded, tap, blocked]);

  // The map keeps clear of whatever lies along the bottom.
  useEffect(() => {
    const el = foot.current;
    if (!el || status !== "ready") return;
    const tell = () => view.current?.setFoot(el.offsetHeight);
    tell();
    const watch = new ResizeObserver(tell);
    watch.observe(el);
    return () => watch.disconnect();
  }, [status]);

  useEffect(() => sounds.current?.setOn(soundOn), [soundOn]);
  const side = sideUp(journey.paper, journey.at);
  useEffect(() => sounds.current?.setSide(under ? ((1 - side) as 0 | 1) : side), [side, under]);

  const start = useCallback((next: Play) => {
    const j = begin(next.map);
    now.current = { ...now.current, play: next, journey: j, past: [], won: false, hinted: false };
    picked.current = -1;
    asked.current.done(null);
    setPlay(next);
    setJourney(j);
    setPast([]);
    setWon(false);
    setHinted(false);
    setNote(null);
    setUnder(false);
    setHand(null);
    setCopied(false);
    view.current?.setMap(next.map, j);
    sounds.current?.play("open", 0.6);
  }, []);

  const ask = useCallback((question: Omitted<Question>) => {
    if (!worker.current) {
      worker.current = new Worker(new URL("./think-worker.ts", import.meta.url), {
        type: "module",
      });
      worker.current.onmessage = ({ data }: MessageEvent<Answer>) => {
        if (data.id === asked.current.id) asked.current.done(data);
      };
      worker.current.onerror = () => asked.current.done(null);
    }
    asked.current.done(null);
    const id = asked.current.id + 1;
    return new Promise<Answer | null>((done) => {
      asked.current = { id, done };
      worker.current?.postMessage({ ...question, id });
    });
  }, []);

  const undo = useCallback(async () => {
    const v = view.current;
    const last = now.current.past.at(-1);
    if (!v || !last || v.isBusy || now.current.won) return;
    now.current.past = now.current.past.slice(0, -1);
    setPast(now.current.past);
    setNote(null);
    commit(last.before);
    if (last.kind === "fold") await v.playUnfold(last.move, last.before);
    else {
      sounds.current?.play("turn", 0.4, 1.3);
      v.setJourney(last.before);
    }
  }, [commit]);

  const openMap = useCallback(async () => {
    const v = view.current;
    const { play: p, journey: j, past: before, won: over } = now.current;
    if (!v || v.isBusy || over) return;
    const next = openRule(p.map, j);
    if (next === j) return;
    const folds: { before: Journey; move: Fold }[] = [];
    for (let i = before.length - 1; i >= 0 && before[i].kind !== "open"; i--) {
      const e = before[i];
      if (e.kind === "fold") folds.unshift(e);
    }
    setNote(null);
    commit(next, { kind: "open", before: j });
    await v.playOpen(next, folds);
  }, [commit]);

  const lookBack = useCallback(async () => {
    const v = view.current;
    if (!v || v.isBusy) return;
    const on = !v.lookingUnderneath;
    setUnder(on);
    await v.lookUnderneath(on);
  }, []);

  const hint = useCallback(async () => {
    const v = view.current;
    const { play: p, journey: j, won: over } = now.current;
    if (!v || v.isBusy || over) return;
    // The solver takes a letter within reach as delivered, so point it out first.
    const waitingDoor = houses(p.map).some(
      (h, i) =>
        !(j.delivered & (1 << i)) && sideUp(j.paper, h.cell) === h.side && pathTo(p.map, j, h.cell),
    );
    if (waitingDoor && !p.map.meet) {
      setNote("A road already goes to a door with a letter over it. Tap the door.");
      return;
    }
    setWaiting("hint");
    const answer = await ask({ ask: "hint", map: printMap(p.map), from: j });
    setWaiting(null);
    if (answer?.ask !== "hint" || now.current.journey !== j || now.current.play !== p) return;
    const { plan } = answer;
    if (plan.folds === null) {
      setNote(
        plan.reason === "impossible"
          ? "There is no way on from here. Undo the last fold and try another."
          : "This has gone a long way round. Undo a few folds and ask again.",
      );
      return;
    }
    const first = plan.steps[0];
    if (!first) {
      setNote("The road is already open. Tap the door with the letter.");
      return;
    }
    now.current.hinted = true;
    setHinted(true);
    const { move, stand } = first;
    const free =
      move.kind === "fold"
        ? foldRule(p.map, j, move.fold).ok
        : sideUp(j.paper, stand) === sideUp(j.paper, j.at);
    if (!free) {
      const path = pathTo(p.map, j, stand);
      if (path?.length) await walk(path);
      if (now.current.play !== p || now.current.won) return;
    }
    if (move.kind === "open") setNote("Open the map with the courier standing here.");
    else {
      const { dir } = move.fold;
      setNote(`Try this: pull the ${EDGE[dir][0]} edge ${EDGE[dir][1]}, as far as the red line.`);
      await v.playFold(move.fold, true);
      // Leave the line showing until the player takes over.
      v.mark(move.fold);
    }
  }, [ask, walk]);

  const daily = useCallback(async () => {
    setWaiting("daily");
    const answer = await ask({ ask: "daily", date: today });
    setWaiting(null);
    if (answer?.ask === "daily")
      start({ index: null, date: today, map: parseMap(answer.map), folds: answer.folds });
    else if (answer) setNote("Today's map wouldn't open. Try again.");
  }, [ask, start, today]);

  // First fold ever: a hand shows the way, and comes back if nothing happens.
  const teaching = status === "ready" && play.index === 0 && !won && !progress.story[0];
  useEffect(() => {
    setHand(null);
    if (!teaching) return;
    const show = () => {
      const v = view.current;
      const box = stage.current?.getBoundingClientRect();
      if (!v || !box || v.isBusy) return;
      const j = now.current.journey;
      const at = (x: number, z: number) => {
        const p = v.screenOf(x, z);
        return { x: p.x - box.left, y: p.y - box.top };
      };
      if (!j.folds) {
        const from = at(3.86, 1.5);
        const to = at(2.1, 1.5);
        setHand({ ...from, dx: to.x - from.x, dy: to.y - from.y });
      } else {
        const door = houses(now.current.play.map)[0].cell;
        const p = at(j.paper.x[door] + 0.55, j.paper.y[door] + 0.62);
        setHand({ ...p, dx: 0, dy: 0 });
      }
    };
    const first = setTimeout(show, journey.folds ? 900 : 1400);
    const again = setInterval(show, 6000);
    return () => {
      clearTimeout(first);
      clearInterval(again);
    };
  }, [teaching, journey.folds]);

  const tip =
    status === "ready" && !won ? tipFor(play.index, play.map, journey, progress.seen) : null;
  const tipId = tip?.id;
  const moved = past.length > 0;
  useEffect(() => {
    // A tip has done its work once the player has acted with it on screen.
    if (!tipId || !moved || now.current.progress.seen.includes(tipId)) return;
    const { progress: old } = now.current;
    const timer = setTimeout(() => {
      if (!["fold", "walk", "stay", "open"].includes(tipId))
        keep({ ...old, seen: [...old.seen, tipId] });
    }, 9000);
    return () => clearTimeout(timer);
  }, [tipId, moved, keep]);

  const onKey = (e: React.KeyboardEvent) => {
    const v = view.current;
    if (!v || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof HTMLButtonElement && (e.key === "Enter" || e.key === " ")) return;
    const { play: p, journey: j, won: over } = now.current;
    const arrow = { ArrowUp: N, ArrowRight: E, ArrowDown: S, ArrowLeft: W }[e.key] as
      | Dir
      | undefined;
    const key = e.key.toLowerCase();
    if (!arrow && !["f", "enter", "escape", "z", "u", "o", "b", "h"].includes(key)) return;
    if (key === "escape" && picked.current < 0) return;
    e.preventDefault();
    sounds.current?.wake();
    if (over || v.isBusy) return;
    if (key === "b") return void lookBack();
    if (v.lookingUnderneath) return void lookBack();
    if (key === "f") {
      const all = allowedFolds(p.map, j);
      if (!all.length) return blocked("standing");
      picked.current =
        (picked.current + (e.shiftKey ? all.length - 1 : 1) + all.length) % all.length;
      const { move, flap } = all[picked.current];
      v.hold(move);
      setNote(
        `Fold ${picked.current + 1} of ${all.length}: from the ${EDGE[move.dir][0]}, ${plural(flap.length, "square")}. Enter folds it, Escape lets go.`,
      );
      return;
    }
    if (key === "enter") {
      const chosen = allowedFolds(p.map, j)[picked.current];
      if (chosen) {
        v.hold(null);
        void v.playFold(chosen.move);
      }
      return;
    }
    if (picked.current >= 0) {
      picked.current = -1;
      v.hold(null);
      setNote(null);
      if (key === "escape") return;
    }
    if (arrow) {
      const next = steps(p.map, j.paper, topCells(j.paper), j.at, j.pressed).find(
        (s) => s.dir === arrow,
      );
      if (next) void walk([next.to]);
      else v.shrug();
    } else if (key === "z" || key === "u") void undo();
    else if (key === "o") void openMap();
    else if (key === "h") void hint();
  };

  const share = async () => {
    const text = `Foldlands map ${dailyNumber(today)}: ${plural(journey.folds, "fold")}${
      journey.folds <= play.folds ? ", the fewest there is" : `, fewest ${play.folds}`
    }${hinted ? ", with a hint" : ""}\n${window.location.origin}/foldlands`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setNote("Copying isn't allowed here.");
    }
  };

  const next = play.index !== null && play.index + 1 < STORY.length ? play.index + 1 : null;
  const reach = Math.min(firstOpen(progress) + 1, STORY.length - 1);
  const flat = journey.paper.z.every((z) => z === 0);
  const title =
    play.index !== null
      ? `${play.index + 1}. ${STORY[play.index].name}`
      : `Map of the day ${dailyNumber(today)}`;
  const doneCount = Object.keys(progress.story).length;
  const finest = STORY.filter(
    (s, i) => progress.story[i]?.own && progress.story[i].folds <= s.folds,
  ).length;
  const run = streak(progress, today);
  const dailyBest = progress.daily[today];
  const message = note ?? tip?.text ?? null;

  return (
    <div className={full ? "flex min-h-0 flex-1 flex-col" : "space-y-8"}>
      <section
        ref={stage}
        aria-label={`${title}. A paper map you fold.`}
        aria-describedby="foldlands-keys"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the map is played with keys as well as by hand
        tabIndex={0}
        onPointerDown={() => sounds.current?.wake()}
        onKeyDown={onKey}
        className={`relative overflow-hidden rounded-md bg-[#2a1a12] text-[#f3e8d0] select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
          full ? "min-h-0 flex-1" : "h-[min(74dvh,46rem)] min-h-[26rem]"
        }`}
      >
        <div className="pointer-events-none absolute inset-0 shadow-[inset_0_0_90px_rgb(12_6_4/0.65)]" />
        <header className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3 [text-shadow:0_1px_3px_rgb(0_0_0/0.8)] sm:p-4">
          <h2 className="font-heading text-xl leading-tight sm:text-2xl">{title}</h2>
          <p className="shrink-0 text-right text-sm leading-snug tabular-nums">
            <span className="block text-base font-semibold">{plural(journey.folds, "fold")}</span>
            <span className="opacity-80">fewest {play.folds}</span>
          </p>
        </header>

        {status === "loading" && (
          <p className="absolute inset-0 grid place-items-center text-sm opacity-80">
            Unrolling the map…
          </p>
        )}
        {status === "failed" && (
          <p className="absolute inset-0 grid place-items-center p-8 text-center">
            This browser can't draw the map. Foldlands needs WebGL: try another browser, or turn
            hardware graphics on.
          </p>
        )}
        {hand && !won && <Hand {...hand} />}

        <div
          ref={foot}
          className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-2.5 p-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:p-4"
        >
          <div aria-live="polite" className="flex max-w-full justify-center">
            {!won && message && (
              <p className="max-w-[34rem] rounded-[3px] bg-[#fbf7ec] px-3 py-1.5 text-center text-sm leading-snug font-medium text-[#3b2a20] shadow-[0_2px_6px_rgb(0_0_0/0.4)]">
                {message}
              </p>
            )}
          </div>
          {won ? (
            <Delivered
              letter={play.index !== null ? LETTERS[play.index] : null}
              from={
                play.index === null
                  ? null
                  : play.index === STORY.length - 1
                    ? "end"
                    : play.index % 2
                      ? "keeper"
                      : "gardener"
              }
              folds={journey.folds}
              fewest={play.folds}
              hinted={hinted}
              onNext={
                next !== null
                  ? () => start(storyPlay(next))
                  : play.index !== null
                    ? () => void daily()
                    : null
              }
              nextLabel={next !== null ? "Next letter" : "Map of the day"}
              onAgain={() => start(play)}
              onShare={play.date ? share : null}
              copied={copied}
            />
          ) : (
            <div className="pointer-events-auto flex justify-center gap-2">
              <button
                type="button"
                className={slip}
                onClick={undo}
                disabled={!past.length || status !== "ready"}
              >
                Undo
              </button>
              <button
                type="button"
                className={slip}
                onClick={openMap}
                disabled={flat || status !== "ready"}
              >
                Open map
              </button>
              <button
                type="button"
                className={slip}
                onClick={lookBack}
                aria-pressed={under}
                disabled={status !== "ready"}
              >
                {under ? "Turn back" : "See back"}
              </button>
              <button
                type="button"
                className={slip}
                onClick={hint}
                disabled={waiting !== null || status !== "ready"}
              >
                {waiting === "hint" ? "Thinking" : "Hint"}
              </button>
            </div>
          )}
        </div>
      </section>

      {!full && (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-3 border-b border-line pb-6">
            <button
              type="button"
              className={lobbyUi.secondaryButton}
              onClick={daily}
              disabled={waiting !== null}
            >
              {waiting === "daily" ? "Drawing it…" : "Map of the day"}
            </button>
            <button
              type="button"
              className={lobbyUi.quietButton}
              onClick={() => start(play)}
              disabled={!past.length}
            >
              Start this map over
            </button>
            <button
              type="button"
              className={lobbyUi.quietButton}
              onClick={() => setSoundOn(!soundOn)}
            >
              Sound {soundOn ? "on" : "off"}
            </button>
            <p className="text-sm text-muted">
              {dailyBest
                ? `Today's map: delivered in ${plural(dailyBest.folds, "fold")}.${run > 1 ? ` ${run} days in a row.` : ""}`
                : run
                  ? `${plural(run, "day")} in a row so far.`
                  : "A new map every day, the same for everyone."}
            </p>
            <p id="foldlands-keys" className="hidden w-full text-sm text-muted sm:block">
              Keys: arrows walk, F picks the next fold and Enter makes it, Z undoes, O opens the
              map, B shows the back, H gives a hint.
            </p>
          </div>

          <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <section>
              <h2 className="text-2xl">The maps</h2>
              <p className="mt-1 text-sm text-muted">
                {doneCount} of {STORY.length} letters delivered, {finest} with the fewest folds and
                no hint.
              </p>
              <ol className="mt-4">
                {STORY.map((s, i) => {
                  const best = progress.story[i];
                  const shut = i > reach && !best;
                  return (
                    <li key={s.name}>
                      {s.part && (
                        <h3 className="mt-5 mb-1 text-sm font-medium text-muted">{s.part}</h3>
                      )}
                      <button
                        type="button"
                        disabled={shut}
                        aria-current={play.index === i ? "true" : undefined}
                        onClick={() => {
                          start(storyPlay(i));
                          stage.current?.scrollIntoView({ block: "center", behavior: "smooth" });
                        }}
                        className={`flex min-h-10 w-full items-baseline gap-3 border-t border-line px-1 py-2 text-left hover:bg-surface-2 disabled:text-muted/60 disabled:hover:bg-transparent ${
                          play.index === i ? "font-semibold" : ""
                        }`}
                      >
                        <span className="w-6 shrink-0 text-right text-sm tabular-nums text-muted">
                          {i + 1}
                        </span>
                        <span className="flex-1">{s.name}</span>
                        <span className="text-sm font-normal text-muted">
                          {best
                            ? best.folds <= s.folds
                              ? best.own
                                ? `${plural(best.folds, "fold")}, the fewest`
                                : `${plural(best.folds, "fold")}, with a hint`
                              : `${plural(best.folds, "fold")}, fewest ${s.folds}`
                            : shut
                              ? "Not yet"
                              : "To deliver"}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </section>
            <section>
              <h2 className="text-2xl">The letters</h2>
              {doneCount === 0 ? (
                <p className="mt-1 text-sm text-muted">Each letter you deliver is kept here.</p>
              ) : (
                <ol className="mt-4 space-y-4">
                  {LETTERS.map((text, i) =>
                    progress.story[i] ? (
                      <li key={text} className={i % 2 ? "pl-8 sm:pl-16" : "pr-8 sm:pr-16"}>
                        <p className="text-sm text-muted">
                          {i === LETTERS.length - 1
                            ? "The end"
                            : i % 2
                              ? "From the lighthouse"
                              : "From the garden"}
                        </p>
                        <p className="mt-0.5 leading-relaxed">{text}</p>
                      </li>
                    ) : null,
                  )}
                </ol>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

function Delivered({
  letter,
  from,
  folds,
  fewest,
  hinted,
  onNext,
  nextLabel,
  onAgain,
  onShare,
  copied,
}: {
  letter: string | null;
  from: "gardener" | "keeper" | "end" | null;
  folds: number;
  fewest: number;
  hinted: boolean;
  onNext: (() => void) | null;
  nextLabel: string;
  onAgain: () => void;
  onShare: (() => void) | null;
  copied: boolean;
}) {
  const perfect = folds <= fewest;
  return (
    <div
      role="status"
      className="foldlands-rise pointer-events-auto relative w-full max-w-[30rem] rounded-[3px] bg-[#fbf7ec] p-4 text-[#3b2a20] shadow-[0_6px_18px_rgb(0_0_0/0.5)] sm:p-5"
    >
      <Postmark perfect={perfect && !hinted} />
      {letter && from && (
        <>
          <p className="pr-20 text-sm text-[#7a5b45]">
            {from === "end"
              ? "Two doors, one road"
              : from === "gardener"
                ? "From the garden"
                : "From the lighthouse"}
          </p>
          <p className="mt-1 pr-20 font-heading text-lg leading-snug sm:text-xl">{letter}</p>
        </>
      )}
      <p className={`text-sm text-[#7a5b45] ${letter ? "mt-3" : "pr-20"}`}>
        {perfect
          ? `Delivered in ${plural(folds, "fold")}${hinted ? ", with a hint." : ", the fewest there is."}`
          : `Delivered in ${plural(folds, "fold")}. It can be done in ${fewest}.`}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {onNext && (
          <button type="button" onClick={onNext} className={lobbyUi.button}>
            {nextLabel}
          </button>
        )}
        {onShare && (
          <button type="button" onClick={onShare} className={lobbyUi.button}>
            {copied ? "Copied" : "Copy result"}
          </button>
        )}
        <button
          type="button"
          onClick={onAgain}
          className="min-h-11 rounded-[5px] px-4 text-sm font-semibold text-[#3b2a20] ring-1 ring-[#3b2a20]/35 ring-inset hover:bg-[#f3e8d0]"
        >
          Fold it again
        </button>
      </div>
    </div>
  );
}

/** The stamp on a delivered letter; a full ring of teeth for the fewest folds. */
function Postmark({ perfect }: { perfect: boolean }) {
  return (
    <svg
      viewBox="0 0 80 80"
      className="absolute top-3 right-3 h-16 w-16 -rotate-12 text-[#cf3f32]"
      aria-hidden
    >
      <g fill="none" stroke="currentColor" strokeWidth="2.4" opacity="0.85">
        <circle cx="40" cy="40" r="30" />
        <circle cx="40" cy="40" r="22" strokeWidth="1.4" />
        {perfect && <circle cx="40" cy="40" r="35.5" strokeWidth="4" strokeDasharray="3.6 3.8" />}
        <path d="M28 34h24v14H28zM28 34l12 8 12-8" strokeWidth="2" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

/** Shows the first drag, then the first tap. */
function Hand({ x, y, dx, dy }: { x: number; y: number; dx: number; dy: number }) {
  const drags = dx !== 0 || dy !== 0;
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute top-0 left-0 ${drags ? "foldlands-drag" : "foldlands-tap"}`}
      style={
        {
          "--x": `${x}px`,
          "--y": `${y}px`,
          "--dx": `${dx}px`,
          "--dy": `${dy}px`,
        } as React.CSSProperties
      }
    >
      <svg
        viewBox="0 0 48 56"
        className="h-14 w-12 -translate-x-4 drop-shadow-[0_3px_4px_rgb(0_0_0/0.55)]"
      >
        <path
          d="M15 27V7.5a4.5 4.5 0 0 1 9 0V22l.8-.2a4 4 0 0 1 4.9 2.6 4 4 0 0 1 5.6 2.2 3.8 3.8 0 0 1 5.7 3.3V39c0 8.600-5.600 14-13.500 14-6 0-9.700-2.600-12.700-7.600L6.600 32.800a4.100 4.100 0 0 1 6.600-4.800z"
          fill="#fbf7ec"
          stroke="#3b2a20"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
