"use client";

import {
  type Action,
  act,
  because,
  ENDINGS,
  type EndingId,
  endingOf,
  epilogue,
  FACTS,
  LAST_NIGHT,
  LINES,
  type LineId,
  lampLit,
  morning,
  NIGHTS,
  type Pace,
  pairAt,
  type Shift,
  startShift,
  TOWN,
  tick,
  type World,
} from "@khelghar/party-line";
import { type ReactNode, type Ref, useCallback, useEffect, useRef, useState } from "react";
import { useGameStage } from "@/components/game-stage";
import { lobbyUi } from "@/components/lobby/ui";
import { useTheme } from "@/components/theme/theme-provider";
import { countVisit } from "@/lib/count-play";
import { BoardView, CORDS, type Hit, type Spots } from "./board-view";
import { loadProgress, newWinter, type Progress, saveProgress } from "./progress";
import { cardFor, ear, type Paper, readBoard } from "./read-board";
import { ExchangeSound } from "./sounds";
import "./party-line.css";

const PACE_OPTIONS = [
  { value: "normal", label: "Busy" },
  { value: "relaxed", label: "Relaxed" },
] as const satisfies readonly { value: Pace; label: string }[];

const KEYS = "1234qwerasdfzxcv";
/** How hard it snows, Monday to Sunday. */
const SNOW = [0.12, 0.2, 0.26, 0.4, 0.55, 0.8, 1];

type Screen = "title" | "night" | "morning" | "ending";
type Armed = { pair: number; end: 0 | 1 };

const nightWord = (n: number) => NIGHTS[n - 1].day;

export function PartyLineGame() {
  const { soundOn } = useTheme();
  const { full } = useGameStage();
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<BoardView | null>(null);
  const sound = useRef<ExchangeSound | null>(null);
  const shift = useRef<Shift | null>(null);
  const listening = useRef<number | null>(null);
  const armed = useRef<Armed | null>(null);
  const strips = useRef<(HTMLElement | null)[]>([]);
  const notch = useRef<HTMLDivElement>(null);
  const desk = useRef<HTMLDivElement>(null);
  const holes = useRef(new Map<LineId, HTMLButtonElement>());
  const card = useRef<HTMLDivElement>(null);

  const [progress, setProgress] = useState<Progress>(loadProgress);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [screen, setScreen] = useState<Screen>("title");
  const [paper, setPaper] = useState<Paper | null>(null);
  const [paused, setPaused] = useState(false);
  const [looking, setLooking] = useState<LineId | null>(null);
  const [said, setSaid] = useState("");
  /** The night just played, for the morning page. */
  const [report, setReport] = useState<Shift["report"] | null>(null);

  const now = useRef({ screen, paused, looking, stripPair: null as number | null });
  now.current = { screen, paused, looking, stripPair: paper?.strip?.pair ?? null };

  const world: World | undefined = progress.nights.at(-1);

  const keep = useCallback((p: Progress) => {
    setProgress(p);
    saveProgress(p);
  }, []);
  const latest = useRef({ progress, keep });
  latest.current = { progress, keep };

  // ---------- one frame ----------

  const refresh = useCallback(() => {
    const s = shift.current;
    // Once it's over, the world has already moved on to tomorrow.
    if (!s || s.phase === "over") return;
    listening.current = ear(s, listening.current);
    const next = readBoard(s, listening.current);
    setPaper((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    const v = view.current;
    if (v) {
      v.state.guide = armed.current ? null : next.guide;
      v.state.guideKey = next.guideKey;
      v.state.armed = armed.current;
    }
  }, []);

  const finish = useCallback((s: Shift) => {
    const { progress: p, keep: save } = latest.current;
    const played = s.world.night - 1;
    const nights = [...p.nights.slice(0, played), s.world];
    setReport(s.report);
    if (played === LAST_NIGHT) {
      const end = endingOf(s.world);
      save({ ...p, nights, endings: [...new Set([...p.endings, end])] });
      setScreen("ending");
    } else {
      save({ ...p, nights });
      setScreen("morning");
    }
  }, []);

  const step = useCallback(
    (dt: number) => {
      const s = shift.current;
      if (!s || now.current.screen !== "night" || now.current.paused) return;
      for (let left = dt; left > 0; left -= 0.05) tick(s, Math.min(0.05, left));
      for (const e of s.events.splice(0)) {
        sound.current?.hear(e);
        if (e.type === "lamp") setSaid(`${TOWN[e.line].label} is calling`);
        if (e.type === "thump") {
          view.current?.shake();
          armed.current = null;
          setSaid("Something has given way on the hill. Every cord has fallen out.");
        }
        if (e.type === "over") {
          armed.current = null;
          finish(s);
        }
      }
      refresh();
    },
    [refresh, finish],
  );

  // ---------- hands ----------

  const doIt = useCallback(
    (a: Action): boolean => {
      const s = shift.current;
      if (!s || now.current.screen !== "night" || now.current.paused) return false;
      const done = act(s, a);
      if (a.type === "plug" && done) {
        armed.current = null;
        if (s.pairs[a.pair].phase === "asking") listening.current = a.pair;
      }
      if (a.type === "key" && done) listening.current = a.pair;
      refresh();
      return done;
    },
    [refresh],
  );

  /** A tap (or its key) on one of the sixteen holes does the obvious thing. */
  const tapLine = useCallback(
    (line: LineId) => {
      const s = shift.current;
      if (!s) return;
      const there = pairAt(s, line);
      if (there >= 0) {
        const p = s.pairs[there];
        const end = p.ends[0] === line ? 0 : 1;
        if (p.phase === "done") doIt({ type: "pull", pair: there, end });
        else if (p.phase === "asking") doIt({ type: "again", pair: there });
        else if (p.phase === "lone" && !s.party) doIt({ type: "pull", pair: there, end });
        else setLooking(line);
        if (p.phase !== "done" || !lampLit(s, line)) return;
      }
      const up = armed.current;
      if (up) {
        doIt({ type: "plug", ...up, line });
        return;
      }
      const spare = () => {
        const free = s.pairs.findIndex(
          (p) => p.phase === "free" || (s.party && !p.ends[0] && !p.ends[1]),
        );
        return free >= 0 ? free : s.pairs.findIndex((p) => p.phase === "done");
      };
      if (s.party) {
        // Fill cords one after another.
        for (const [pair, p] of s.pairs.entries())
          for (const end of [0, 1] as const)
            if (!p.ends[end]) {
              doIt({ type: "plug", pair, end, line });
              return;
            }
        return;
      }
      const mine = listening.current;
      const asking =
        mine !== null && s.pairs[mine].phase === "asking" && s.pairs[mine].ring?.call.to
          ? mine
          : s.pairs.findIndex((p) => p.phase === "asking" && p.ring?.call.to);
      const lone = s.pairs.findIndex((p) => p.phase === "lone");
      const open = lampLit(s, line) ? -1 : asking >= 0 ? asking : lone;
      const pair = open >= 0 ? open : spare();
      if (pair < 0) return;
      const end = open >= 0 && s.pairs[open].ends[0] ? 1 : 0;
      doIt({ type: "plug", pair, end, line });
    },
    [doIt],
  );

  const tapTicket = useCallback(
    (pair: number) => {
      const s = shift.current;
      const p = s?.pairs[pair];
      if (!s || !p) return;
      if (p.phase === "done" || (p.phase === "lone" && !s.party))
        doIt({ type: "pull", pair, end: p.ends[0] ? 0 : 1 });
      else doIt({ type: "key", pair });
    },
    [doIt],
  );

  const hands = useRef({ tapLine, tapTicket, doIt, step });
  hands.current = { tapLine, tapTicket, doIt, step };

  // ---------- the scene ----------

  useEffect(() => {
    if (!host.current) return;
    const ears = new ExchangeSound();
    sound.current = ears;
    let v: BoardView;
    try {
      v = new BoardView(host.current);
    } catch {
      setStatus("failed");
      return () => ears.dispose();
    }
    view.current = v;
    setStatus("loading");
    v.onStep = (dt) => {
      hands.current.step(dt);
      const { screen: at } = now.current;
      ears.frame(
        at === "night" ? shift.current : null,
        listening.current,
        v.state.snow,
        at === "night",
      );
    };
    v.onTap = (hit: Hit) => {
      if (hit.kind === "jack") return hands.current.tapLine(hit.line);
      if (hit.kind === "key") return void hands.current.doIt({ type: "key", pair: hit.pair });
      const s = shift.current;
      const p = s?.pairs[hit.pair];
      if (!p) return;
      if (p.phase === "done") return hands.current.tapTicket(hit.pair);
      if (p.ends[hit.end]) return;
      const same = armed.current?.pair === hit.pair && armed.current.end === hit.end;
      armed.current = same ? null : { pair: hit.pair, end: hit.end };
    };
    v.onDrop = (pair, end, line) => {
      const p = shift.current?.pairs[pair];
      if (!p) return;
      if (line) {
        if (p.ends[end] !== line) hands.current.doIt({ type: "plug", pair, end, line });
      } else if (p.ends[end]) hands.current.doIt({ type: "pull", pair, end });
    };
    v.onLook = (line) => setLooking((old) => (old === line ? old : line));
    v.onLayout = (spots: Spots) => {
      for (const [i, el] of strips.current.entries()) {
        const at = spots.pairs[i];
        if (!el || !at) continue;
        el.style.left = `${at.x - at.width / 2 + 2}px`;
        el.style.width = `${at.width - 4}px`;
      }
      const mine = now.current.stripPair;
      if (notch.current && mine !== null) notch.current.style.left = `${spots.pairs[mine].x}px`;
      if (desk.current) {
        // The desk starts where the shelf ends.
        desk.current.style.setProperty("--edge", `${spots.edge}px`);
        desk.current.style.top = `${spots.edge}px`;
      }
      for (const [line, el] of holes.current) {
        const at = spots.jacks[line];
        el.style.transform = `translate(${at.x}px, ${at.y}px)`;
        el.style.width = `${at.w}px`;
        el.style.height = `${at.h}px`;
      }
      const look = now.current.looking;
      if (card.current && look && host.current) {
        const at = spots.jacks[look];
        const { offsetWidth: w, offsetHeight: h } = card.current;
        const x = Math.max(8, Math.min(host.current.clientWidth - w - 8, at.x + at.w / 2 - w / 2));
        const above = at.y - h - 6;
        card.current.style.transform = `translate(${x}px, ${above > 8 ? above : at.y + at.h + 6}px)`;
      }
    };
    v.load().then(
      () => setStatus((s) => (view.current === v ? "ready" : s)),
      (e) => {
        console.warn("Party Line's models failed to load", e);
        setStatus((s) => (view.current === v ? "failed" : s));
      },
    );
    return () => {
      view.current = null;
      v.dispose();
      ears.dispose();
    };
  }, []);

  useEffect(() => {
    sound.current?.setOn(soundOn);
  }, [soundOn]);

  // A card goes back in its place by itself.
  useEffect(() => {
    if (!looking) return;
    const t = setTimeout(() => setLooking(null), 9000);
    return () => clearTimeout(t);
  }, [looking]);

  // What the camera looks at, and what the sky is doing.
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const night = shift.current?.world.night ?? world?.night ?? 1;
    v.state.look = screen === "night" ? "board" : "window";
    v.state.dawn = screen === "morning" || screen === "ending" ? 1 : 0;
    const n = screen === "morning" ? night - 2 : (world?.night ?? 1) - 1;
    v.state.snow = screen === "ending" ? 0 : SNOW[Math.max(0, Math.min(6, n))];
    v.state.still = paused;
    v.state.shift = screen === "night" ? shift.current : null;
  }, [screen, paused, world]);

  useEffect(() => {
    const onHide = () => {
      if (document.hidden) {
        sound.current?.sleep(true);
        if (now.current.screen === "night") setPaused(true);
      } else sound.current?.sleep(false);
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, []);

  // Letters are on the labels; the rest is on the title page.
  useEffect(() => {
    if (screen !== "night") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const at = e.target as HTMLElement | null;
      if (at?.closest("input, textarea, select")) return;
      const key = e.key.toLowerCase();
      if (key === "p") {
        if (!e.repeat) setPaused((x) => !x);
        return;
      }
      const s = shift.current;
      if (!s || now.current.paused || e.repeat) return;
      const i = KEYS.indexOf(key);
      if (i >= 0 && key.length === 1) hands.current.tapLine(LINES[i]);
      else if (key === " " && !at?.closest("button")) {
        e.preventDefault();
        // The cord you're on, or the next one worth hearing.
        const open = s.pairs.findIndex((p) => p.key);
        const talking = s.pairs.findIndex((p) => p.phase === "talking" && p.kind !== "word");
        const shut = s.party ? s.pairs.findIndex((p) => !p.key && p.ends.some(Boolean)) : -1;
        const pair = s.party ? shut : open >= 0 ? open : talking;
        if (pair >= 0) hands.current.tapTicket(pair);
      } else if (key === "arrowright" || key === "arrowleft") {
        if (s.party) return;
        e.preventDefault();
        // Move your ear along the cords that are talking.
        const n = s.pairs.length;
        const from = s.pairs.findIndex((p) => p.key);
        for (let k = 1; k <= n; k++) {
          const pair = (((key === "arrowright" ? from + k : from - k) % n) + n) % n;
          const p = s.pairs[pair];
          if (p.phase === "talking" && p.kind !== "word" && !p.key) {
            hands.current.tapTicket(pair);
            break;
          }
        }
      } else if (key === "backspace") {
        e.preventDefault();
        const done = s.pairs.findIndex((p) => p.phase === "done");
        const lone = s.pairs.findIndex((p) => p.phase === "lone");
        const pair = done >= 0 ? done : lone;
        if (pair >= 0)
          hands.current.doIt({ type: "pull", pair, end: s.pairs[pair].ends[0] ? 0 : 1 });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [screen]);

  // ---------- coming and going ----------

  /** Sit down at the board. `night` can be any night already reached. */
  const sitDown = (nights: World[]) => {
    const start = nights.at(-1);
    if (!start) return;
    countVisit("party-line");
    sound.current?.start();
    keep({ ...progress, nights });
    shift.current = startShift(start, progress.pace);
    listening.current = null;
    armed.current = null;
    setPaused(false);
    setLooking(null);
    setReport(null);
    setPaper(readBoard(shift.current, null));
    setScreen("night");
  };

  const setPace = (pace: Pace) => {
    keep({ ...progress, pace });
    if (shift.current) shift.current.pace = pace;
  };

  const goHome = () => {
    shift.current = null;
    setPaused(false);
    setScreen("title");
  };

  const at = paper;
  const open = screen === "night" && status !== "failed";

  return (
    <section
      aria-label="The telephone exchange"
      className={`relative w-full overflow-hidden bg-[#0b0a09] text-[#efe4ca] select-none ${
        full ? "min-h-0 flex-1" : "h-[min(82dvh,47rem)] min-h-[33rem] rounded-md"
      }`}
    >
      <div ref={host} className="absolute inset-0" />
      <p aria-live="polite" className="sr-only">
        {open ? said : ""}
      </p>

      {status !== "ready" && (
        <p className="absolute inset-x-6 top-1/3 text-center">
          {status === "loading"
            ? "Lighting the stove"
            : "The exchange couldn't be drawn. This game needs a browser with WebGL."}
        </p>
      )}

      {status === "ready" && open && at && (
        <>
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-2 sm:p-3">
            <p className="pl-hand rounded-[3px] bg-[#0b0a09]/70 px-2 pt-1 text-lg leading-tight">
              {at.day} <span className="tabular-nums">{at.clock}</span>
            </p>
            <button
              type="button"
              onClick={() => setPaused(true)}
              className="pointer-events-auto min-h-10 rounded-[4px] bg-[#0b0a09]/70 px-3 text-sm font-semibold ring-1 ring-[#efe4ca]/30 ring-inset hover:bg-[#2a221a]"
            >
              Pause
            </button>
          </div>

          {at.hint && (
            <div className="pointer-events-none absolute inset-x-0 top-12 flex justify-center px-3 sm:top-3">
              <p
                key={at.hint}
                className="pl-in rounded-[3px] bg-[#efe4ca] px-3 py-1 text-center text-[0.95rem] leading-snug font-semibold text-[#2b2119] shadow-[0_2px_6px_rgb(0_0_0/0.5)]"
              >
                {at.hint}
              </p>
            </div>
          )}

          {LINES.map((line) => (
            <button
              key={line}
              ref={(el) => {
                if (el) holes.current.set(line, el);
                else holes.current.delete(line);
              }}
              type="button"
              aria-label={at.jacks[line]}
              onClick={() => tapLine(line)}
              className="pointer-events-none absolute top-0 left-0 rounded-[4px] opacity-0 outline-2 outline-[#ffe2a6] focus-visible:opacity-100"
            />
          ))}

          {looking && shift.current && (
            <LabelCard ref={card} {...cardFor(shift.current, looking)} />
          )}

          <div ref={desk} className="pointer-events-none absolute inset-x-0 bottom-0">
            {at.needs && (
              <ul className="absolute inset-x-0 top-1.5 flex justify-center gap-1 text-sm leading-tight">
                {at.needs.map((n) => (
                  <li
                    key={n.need}
                    className={`rounded-[3px] px-2 py-1 ${n.met ? "bg-[#35503f] text-[#dfe9d6]" : "bg-[#0b0a09]/80 ring-1 ring-[#efe4ca]/35 ring-inset"}`}
                  >
                    <span className={n.met ? "line-through" : ""}>
                      <span className="sm:hidden">{n.short}</span>
                      <span className="hidden sm:inline">{n.text}</span>
                    </span>
                    <span className="sr-only">{n.met ? ", on the way" : ", still needed"}</span>
                  </li>
                ))}
              </ul>
            )}
            {at.strip && (
              <div
                className="absolute inset-x-2 bottom-[4.45rem] mx-auto w-fit max-w-[calc(100%-1rem)] sm:max-w-2xl sm:min-w-[26rem]"
                aria-live="polite"
              >
                <div
                  key={`${at.strip.who}${at.strip.text}`}
                  className="pl-paper pl-strip pl-in px-3 pt-1.5 pb-2 text-[1.02rem] leading-[1.3] sm:text-lg sm:leading-[1.3]"
                >
                  <span className="pl-hand mr-2 font-bold text-[#8a2f1c]">{at.strip.who}</span>
                  {at.strip.text}
                </div>
              </div>
            )}
            {at.strip && at.strip.pair !== null && (
              <div
                ref={notch}
                className="absolute bottom-[4rem] h-3.5 w-5 -translate-x-1/2 bg-[#eadcbd] [clip-path:polygon(0_0,100%_0,50%_100%)]"
              />
            )}
            {at.tickets.map((t, i) => (
              <button
                // biome-ignore lint/suspicious/noArrayIndexKey: cords never change places
                key={i}
                ref={(el) => {
                  strips.current[i] = el;
                }}
                type="button"
                disabled={!t.tap}
                aria-label={`Cord ${i + 1}: ${[t.slip.join(" and "), t.note].filter(Boolean).join(", ") || "free"}`}
                aria-pressed={t.tap === "key" ? t.key : undefined}
                onClick={() => tapTicket(i)}
                style={{ borderTopColor: CORDS[i].cloth }}
                className={`absolute bottom-1.5 flex h-[3.7rem] flex-col justify-center overflow-hidden rounded-[2px] border-t-4 px-1 text-center leading-none ${
                  t.phase === "free" && !t.key
                    ? "bg-[#efe4ca]/10"
                    : t.phase === "done"
                      ? "pointer-events-auto bg-[#b5492f] text-[#fff3dc]"
                      : `pl-paper ${t.tap ? "pointer-events-auto" : ""}`
                }`}
              >
                {t.slip.map((row) => (
                  <span
                    key={row}
                    className={`pl-hand pt-0.5 font-bold ${t.slip.length > 1 ? "block truncate text-[0.9rem] leading-[1.05]" : row.length > 10 ? "line-clamp-2 text-[0.9rem] leading-[1.05]" : "block truncate text-base leading-tight"}`}
                  >
                    {row}
                  </span>
                ))}
                {t.note && (
                  <span
                    className={`block truncate text-xs leading-tight sm:text-[0.8rem] ${t.tap ? "underline underline-offset-2" : ""} ${t.key ? "font-bold" : ""}`}
                  >
                    {t.note}
                  </span>
                )}
              </button>
            ))}
          </div>

          {at.phase === "quiet" && (
            <div className="absolute inset-x-0 bottom-[4.9rem] flex justify-center">
              <button
                type="button"
                className={lobbyUi.button}
                onClick={() => {
                  if (shift.current && act(shift.current, { type: "leave" })) step(0.001);
                }}
              >
                Go home
              </button>
            </div>
          )}
        </>
      )}

      {status === "ready" && screen === "night" && paused && (
        <div className="absolute inset-0 grid place-items-center bg-[#0b0a09]/75 p-4">
          <div
            role="dialog"
            aria-label="Paused"
            className="pl-paper w-full max-w-sm rounded-[3px] p-5"
          >
            <h2 className="pl-hand text-2xl font-bold">Back in a minute</h2>
            <PaceRow pace={progress.pace} onPick={setPace} />
            <Help />
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" className={lobbyUi.button} onClick={() => setPaused(false)}>
                Carry on
              </button>
              <button type="button" className={ink} onClick={goHome}>
                Leave this night
              </button>
            </div>
          </div>
        </div>
      )}

      {status === "ready" && screen === "title" && (
        <Title
          progress={progress}
          onPace={setPace}
          onNew={() => sitDown(newWinter())}
          onNight={(n) => sitDown(progress.nights.slice(0, n))}
          onEnding={() => setScreen("ending")}
        />
      )}

      {status === "ready" && screen === "morning" && world && report && (
        <Sheet>
          <h2 className="pl-hand text-3xl font-bold">{nightWord(world.night)} morning</h2>
          <ul className="mt-3 space-y-2 text-[1.05rem] leading-snug">
            {morning(world, report.before, report.missed.length, report.clicks).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {report.facts.length > 0 && (
            <div className="mt-4 border-t border-[#2b2119]/25 pt-3">
              <h3
                style={{ fontFamily: "inherit" }}
                className="text-sm font-semibold text-[#6d5437]"
              >
                Only you know
              </h3>
              <ul className="pl-hand mt-1 space-y-1 text-lg leading-snug">
                {report.facts.map((f) => (
                  <li key={f}>
                    <b>{TOWN[FACTS[f].on].name}.</b> {FACTS[f].text}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              className={lobbyUi.button}
              onClick={() => sitDown(progress.nights)}
            >
              {nightWord(world.night)} night
            </button>
            <button type="button" className={ink} onClick={goHome}>
              Stop for now
            </button>
          </div>
        </Sheet>
      )}

      {status === "ready" && screen === "ending" && world && world.night > LAST_NIGHT && (
        <Ending world={world} endings={progress.endings} onDone={goHome} />
      )}
    </section>
  );
}

/** A quiet button drawn in ink on paper. */
const ink =
  "inline-flex min-h-10 items-center justify-center rounded-[4px] px-4 py-2 text-sm font-semibold text-[#2b2119] ring-1 ring-inset ring-[#2b2119]/45 hover:bg-[#2b2119]/10";

function Sheet({ children }: { children: ReactNode }) {
  return (
    <div className="absolute inset-0 flex items-end justify-center p-3 sm:items-center sm:justify-end sm:p-8">
      <div className="pl-paper pl-in max-h-full w-full max-w-lg overflow-y-auto rounded-[3px] p-5 shadow-[0_8px_30px_rgb(0_0_0/0.55)] sm:p-6">
        {children}
      </div>
    </div>
  );
}

function PaceRow({ pace, onPick }: { pace: Pace; onPick: (p: Pace) => void }) {
  return (
    <fieldset className="mt-3 flex items-center gap-2">
      <legend className="float-left mr-3 pt-2.5 text-sm font-medium">Pace</legend>
      {PACE_OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={pace === o.value}
          onClick={() => onPick(o.value)}
          className={`min-h-10 rounded-[4px] px-3.5 text-sm font-medium ring-1 ring-[#2b2119]/45 ring-inset ${
            pace === o.value ? "bg-[#2b2119] text-[#f3e9d2]" : "hover:bg-[#2b2119]/10"
          }`}
        >
          {o.label}
        </button>
      ))}
    </fieldset>
  );
}

function Help() {
  const mouse = matchMedia("(pointer: fine)").matches;
  return (
    <p className="mt-3 text-sm leading-snug text-[#4d3c2a]">
      {mouse
        ? "Drag plugs, or press the letter on a label. Space listens, the arrows move to the next talk, Backspace takes a cord down, P pauses."
        : "Drag plugs, or just tap a hole. Rest a finger on a label to read its card."}
    </p>
  );
}

function Title({
  progress,
  onPace,
  onNew,
  onNight,
  onEnding,
}: {
  progress: Progress;
  onPace: (p: Pace) => void;
  onNew: () => void;
  onNight: (night: number) => void;
  onEnding: () => void;
}) {
  const reached = progress.nights.length;
  const over = reached > LAST_NIGHT;
  const seen = progress.endings.length;
  return (
    <Sheet>
      <p className="pl-hand text-xl leading-snug">
        {NIGHTS[over ? 0 : Math.max(0, reached - 1)].opening}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={lobbyUi.button}
          onClick={() => (reached === 0 || over ? onNew() : onNight(reached))}
        >
          {reached === 0
            ? "Sit down"
            : over
              ? "Start another winter"
              : `${nightWord(reached)} night`}
        </button>
        {over && (
          <button type="button" className={ink} onClick={onEnding}>
            How it ended
          </button>
        )}
      </div>
      <PaceRow pace={progress.pace} onPick={onPace} />
      {reached > 1 && (
        <div className="mt-4 border-t border-[#2b2119]/25 pt-3">
          <p className="text-sm leading-snug">
            Go back to a night and do it differently. What came after is forgotten.
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {progress.nights.slice(0, Math.min(reached - (over ? 0 : 1), LAST_NIGHT)).map((w) => (
              <button key={w.night} type="button" className={ink} onClick={() => onNight(w.night)}>
                {nightWord(w.night)}
              </button>
            ))}
          </div>
        </div>
      )}
      {seen > 0 && (
        <p className="mt-3 text-sm">
          {seen} of {Object.keys(ENDINGS).length} endings seen
        </p>
      )}
      <Help />
    </Sheet>
  );
}

function Ending({
  world,
  endings,
  onDone,
}: {
  world: World;
  endings: EndingId[];
  onDone: () => void;
}) {
  const end = ENDINGS[endingOf(world)];
  return (
    <Sheet>
      <h2 className="pl-hand text-3xl font-bold">{end.title}</h2>
      <p className="mt-2 text-[1.08rem] leading-snug">{end.text}</p>
      <h3 style={{ fontFamily: "inherit" }} className="mt-4 text-sm font-semibold text-[#6d5437]">
        What you did
      </h3>
      <ul className="mt-1 space-y-1 leading-snug">
        {because(world).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <h3 style={{ fontFamily: "inherit" }} className="mt-4 text-sm font-semibold text-[#6d5437]">
        And after that
      </h3>
      <ul className="mt-1 space-y-1.5 leading-snug">
        {epilogue(world).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <p className="mt-4 border-t border-[#2b2119]/25 pt-3 text-sm leading-snug">
        {endings.length} of {Object.keys(ENDINGS).length} endings seen.{" "}
        {endingOf(world) !== "lit" && end.hint}
      </p>
      <button type="button" className={`${lobbyUi.button} mt-4`} onClick={onDone}>
        Back to the window
      </button>
    </Sheet>
  );
}

function LabelCard({
  ref,
  name,
  note,
  facts,
}: {
  ref: Ref<HTMLDivElement>;
  name: string;
  note: string;
  facts: string[];
}) {
  return (
    <div
      ref={ref}
      className="pl-paper pointer-events-none absolute top-0 left-0 w-56 rounded-[3px] p-3 text-sm leading-snug shadow-[0_4px_14px_rgb(0_0_0/0.6)]"
    >
      <p className="pl-hand text-lg leading-tight font-bold">{name}</p>
      <p>{note}</p>
      {facts.map((f) => (
        <p key={f} className="pl-hand mt-1 text-base leading-snug text-[#8a2f1c]">
          {f}
        </p>
      ))}
    </div>
  );
}
