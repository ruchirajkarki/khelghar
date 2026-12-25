"use client";

import {
  boardOf,
  dailyQuest,
  dayNumber,
  fresh,
  gearOf,
  openRides,
  type Progress,
  QUESTS,
  type Quest,
  type Ride,
  record,
  recordDaily,
  type Tally,
} from "@khelghar/sandhook";
import { useCallback, useEffect, useRef, useState } from "react";
import { useGameStage, useImmersiveStage } from "@/components/game-stage";
import { lobbyUi } from "@/components/lobby/ui";
import { useTheme } from "@/components/theme/theme-provider";
import { countPlay } from "@/lib/count-play";
import { Engine } from "./engine";
import {
  BoardsPanel,
  clock,
  FindsPanel,
  type Outcome,
  PausePanel,
  ResultPanel,
  RidesPanel,
  SettingsPanel,
} from "./panels";
import { guessLevel } from "./quality";
import { loadProgress, loadSettings, type Settings, saveProgress, saveSettings } from "./store";

type Screen = "loading" | "ride" | "camp" | "result" | "ending";
type Panel = "rides" | "boards" | "finds" | "settings" | "pause" | null;

export function SandhookGame() {
  const { full, exit } = useGameStage();
  const { soundOn } = useTheme();
  const [progress, setProgress] = useState(loadProgress);
  const [settings, setSettings] = useState(loadSettings);
  const [screen, setScreen] = useState<Screen>("loading");
  const [panel, setPanel] = useState<Panel>(null);
  const [loaded, setLoaded] = useState(0);
  const [failed, setFailed] = useState<"none" | "no3d" | "download">("none");
  const [quest, setQuest] = useState<Quest | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [title, setTitle] = useState(false);
  const [line, setLine] = useState("");
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const book = useRef(progress);
  const live = useRef({ settings, quest, screen });
  live.current = { settings, quest, screen };
  const retry = useRef<() => void>(() => {});

  useImmersiveStage(full);

  const keep = useCallback((change: (p: Progress) => void) => {
    const p = structuredClone(book.current);
    change(p);
    book.current = p;
    setProgress(p);
    saveProgress(p);
  }, []);

  const begin = useCallback((q: Quest) => {
    const e = engine.current;
    if (!e) return;
    e.sounds.unlock();
    retry.current = () => begin(q);
    setPanel(null);
    setOutcome(null);
    setQuest(q);
    setScreen("loading");
    setLoaded(0);
    setFailed("none");
    const p = book.current;
    const board = boardOf(p);
    e.startRide(
      q,
      {
        board: board.id,
        boardSpec: board,
        ...gearOf(p),
        gentle: live.current.settings.gentle,
        have: p.relics,
        seen: p.seen,
      },
      setLoaded,
    ).then(
      (ok) => {
        if (!ok) return;
        countPlay("sandhook");
        setScreen("ride");
        setLine(q.line);
      },
      () => setFailed("download"),
    );
  }, []);

  const home = useCallback(() => {
    const e = engine.current;
    if (!e) return;
    e.sounds.unlock();
    retry.current = home;
    setPanel(null);
    setOutcome(null);
    setQuest(null);
    setScreen("loading");
    setLoaded(0);
    setFailed("none");
    e.goCamp(book.current, setLoaded).then(
      (ok) => ok && setScreen("camp"),
      () => setFailed("download"),
    );
  }, []);

  const finale = useCallback(() => {
    const e = engine.current;
    if (!e) return;
    retry.current = finale;
    setOutcome(null);
    setPanel(null);
    setScreen("loading");
    setLoaded(0);
    e.startEnding(setLoaded).then(
      (ok) => ok && setScreen("ending"),
      () => setFailed("download"),
    );
  }, []);

  const finished = useCallback(
    (ride: Ride) => {
      const q = ride.quest;
      const t: Tally = { ...ride.tally };
      const found = ride.relics.filter((r) => r.got).map((r) => r.id);
      if (q.id.startsWith("day-")) {
        const day = Number(q.id.slice(4));
        let r = { faster: false, streak: 0 };
        keep((p) => {
          r = recordDaily(p, day, t.time);
        });
        setOutcome({ quest: q, tally: t, daily: { day, ...r } });
      } else {
        const got = found.filter((id) => !book.current.relics.includes(id));
        let news: ReturnType<typeof record> | null = null;
        keep((p) => {
          news = record(p, q, t, found);
        });
        setOutcome({ quest: q, tally: t, news: news ?? undefined, relics: got });
      }
      engine.current?.pause(true);
      setScreen("result");
    },
    [keep],
  );

  // The engine lives as long as the page does.
  // biome-ignore lint/correctness/useExhaustiveDependencies: made once; it reads what changes through refs
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let e: Engine;
    const s = live.current.settings;
    try {
      e = new Engine(el, s.picture === "auto" ? guessLevel() : s.picture, s.calm, {
        onDone: finished,
        onRelic: (id) => {
          const name = QUESTS.flatMap((q) => q.relics).find((r) => r.id === id)?.name;
          if (name) setLine(`You found a ${name.toLowerCase()}`);
        },
        onSeen: (hint) => keep((p) => void (p.seen.includes(hint) || p.seen.push(hint))),
        onPause: () => {
          if (live.current.screen !== "ride") return;
          engine.current?.pause(true);
          setPanel("pause");
        },
        onLevel: () => {},
        onEnded: () => home(),
      });
    } catch {
      setFailed("no3d");
      return;
    }
    engine.current = e;
    e.view.assets.hurry = Object.keys(book.current.best).length === 0;
    e.sounds.mute(soundOn);
    if (Object.keys(book.current.best).length === 0) {
      setTitle(true);
      begin(QUESTS[0]);
    } else home();
    return () => {
      engine.current = null;
      e.dispose();
    };
  }, []);

  useEffect(() => engine.current?.sounds.mute(soundOn), [soundOn]);

  // The whole picture in view once there is one: under the page's heading, its buttons and the place for a thumb are cut off.
  const shown = screen !== "loading";
  useEffect(() => {
    if (shown) host.current?.parentElement?.scrollIntoView({ block: "nearest" });
  }, [shown]);

  // The opening line, and the title the first time, clear themselves.
  useEffect(() => {
    if (!line) return;
    const t = setTimeout(() => setLine(""), 4200);
    return () => clearTimeout(t);
  }, [line]);
  useEffect(() => {
    if (!title || screen !== "ride") return;
    const t = setTimeout(() => setTitle(false), 5200);
    return () => clearTimeout(t);
  }, [title, screen]);
  // The ending's words follow its own clock.
  const [said, setSaid] = useState("");
  useEffect(() => {
    if (screen !== "ending") return;
    const t = setInterval(() => setSaid(engine.current?.ending?.line ?? ""), 200);
    return () => {
      clearInterval(t);
      setSaid("");
    };
  }, [screen]);

  const change = (s: Settings) => {
    setSettings(s);
    saveSettings(s);
    const v = engine.current?.view;
    if (!v) return;
    v.reduced = s.calm;
    v.setLevel(s.picture === "auto" ? guessLevel() : s.picture);
  };

  const resume = () => {
    setPanel(null);
    engine.current?.pause(false);
  };

  const next = QUESTS[Math.min(openRides(progress), QUESTS.length) - 1];
  const day = dayNumber(Date.now());
  const today = progress.daily.day === day;

  // Turning the camp by hand, and tapping things in it.
  const drag = useRef<{ x: number; moved: boolean } | null>(null);
  const campHands =
    screen === "camp" && !panel
      ? {
          onPointerDown: (e: React.PointerEvent) => {
            drag.current = { x: e.clientX, moved: false };
            engine.current?.sounds.unlock();
          },
          onPointerMove: (e: React.PointerEvent) => {
            const d = drag.current;
            const c = engine.current?.camp;
            if (!d || !c) return;
            const by = e.clientX - d.x;
            if (Math.abs(by) > 5) d.moved = true;
            if (d.moved) {
              c.turn -= by * 0.006;
              d.x = e.clientX;
            }
          },
          onPointerUp: (e: React.PointerEvent) => {
            const d = drag.current;
            drag.current = null;
            if (!d || d.moved) return;
            const r = e.currentTarget.getBoundingClientRect();
            const spot = engine.current?.spotAt(
              (e.clientX - r.left) / r.width,
              (e.clientY - r.top) / r.height,
            );
            if (!spot) return;
            engine.current?.sounds.play("tap");
            if (spot === "ride") begin(next);
            else if (spot === "daily") begin(dailyQuest(day));
            else setPanel(spot === "boards" ? "boards" : "finds");
          },
        }
      : {};

  const shade = "[text-shadow:0_1px_3px_rgb(20_8_0/0.9),0_0_18px_rgb(20_8_0/0.6)]";

  return (
    <div
      className={`relative overflow-hidden bg-[#241509] text-[#fff6e4] select-none [-webkit-touch-callout:none] ${
        full ? "min-h-0 flex-1" : "h-[82svh] max-h-[900px] min-h-[min(520px,96svh)] rounded-md"
      }`}
    >
      <div ref={host} className="absolute inset-0 touch-none" {...campHands} />

      {failed !== "none" ? (
        <div className="absolute inset-x-6 top-1/3 mx-auto max-w-md text-center">
          <p>
            {failed === "no3d"
              ? "This game draws in 3D, and this browser can't. Try turning on hardware acceleration, or another browser."
              : "Part of the desert didn't arrive. Check your connection and try again."}
          </p>
          {failed === "download" && (
            <button
              type="button"
              className={`mt-4 ${lobbyUi.button}`}
              onClick={() => retry.current()}
            >
              Try again
            </button>
          )}
        </div>
      ) : (
        screen === "loading" && (
          <div className="absolute inset-0 flex flex-col items-start justify-end bg-[linear-gradient(#3b2412,#7a4a22_70%,#a86a34)] p-6 pb-12 sm:p-10">
            <p className="font-heading text-4xl sm:text-5xl">{quest ? quest.title : "Sandhook"}</p>
            <p className="mt-2 max-w-md text-lg text-[#ffe6bf]">
              {quest ? quest.line : "Back to the water"}
            </p>
            <div
              className="mt-6 h-1 w-full max-w-xs overflow-hidden rounded-sm bg-black/30"
              role="progressbar"
              aria-label="Loading"
              aria-valuenow={Math.round(loaded * 100)}
            >
              <div
                className="h-full w-full origin-left bg-[#ffe0a8] transition-transform duration-200"
                style={{ transform: `scaleX(${0.06 + loaded * 0.94})` }}
              />
            </div>
          </div>
        )
      )}

      {screen === "ride" && (
        <>
          {title && (
            <div
              className={`pointer-events-none absolute inset-x-0 top-[27%] px-4 text-center ${shade}`}
            >
              <h2 className="font-heading text-6xl sm:text-7xl">Sandhook</h2>
            </div>
          )}
          {line && !title && (
            <p
              className={`pointer-events-none absolute inset-x-6 top-[15%] text-center text-xl font-semibold text-balance ${shade}`}
              role="status"
            >
              {line}
            </p>
          )}
          {!panel && (
            <button
              type="button"
              aria-label="Pause"
              className="absolute top-[calc(env(safe-area-inset-top,0px)+10px)] right-3 grid size-11 place-items-center rounded-[5px] bg-black/35 ring-1 ring-[#fff3da]/40 hover:bg-black/50"
              onClick={() => {
                engine.current?.pause(true);
                setPanel("pause");
              }}
            >
              <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true">
                <path d="M5 3h3.4v14H5zM11.6 3H15v14h-3.4z" fill="currentColor" />
              </svg>
            </button>
          )}
        </>
      )}

      {screen === "camp" && !panel && (
        <>
          <div
            className={`pointer-events-none absolute top-[calc(env(safe-area-inset-top,0px)+16px)] left-5 ${shade}`}
          >
            <h2 className="font-heading text-4xl sm:text-5xl">Sandhook</h2>
            <p className="mt-1 max-w-[16rem] text-sm font-medium text-[#ffeccb]">
              {progress.ended
                ? "The water came back, and so did everybody else."
                : `${Object.keys(progress.best).length} of ${QUESTS.length} rides done`}
            </p>
          </div>
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-4 pt-12 pb-[calc(env(safe-area-inset-bottom,0px)+16px)]">
            <div className="mx-auto flex max-w-2xl flex-col gap-3 sm:flex-row sm:items-center">
              <button
                type="button"
                className={`${lobbyUi.button} min-h-12 text-lg sm:min-w-56`}
                onClick={() => begin(next)}
              >
                {progress.ended ? "Ride out" : `Ride out: ${next.title}`}
              </button>
              <div className="grid grid-cols-4 gap-2 sm:flex sm:flex-wrap">
                {(
                  [
                    ["Rides", () => setPanel("rides")],
                    [today ? "Today, again" : "Today", () => begin(dailyQuest(day))],
                    ["Boards", () => setPanel("boards")],
                    ["Settings", () => setPanel("settings")],
                  ] as const
                ).map(([name, go]) => (
                  <button
                    key={name}
                    type="button"
                    onClick={go}
                    className="min-h-11 rounded-[5px] bg-black/30 px-2 text-sm font-semibold ring-1 ring-[#fff3da]/45 ring-inset hover:bg-black/50 sm:px-4"
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
            {today && (
              <p className="mx-auto mt-2 max-w-2xl text-sm text-[#ffeccb]">
                Day {day}: {clock(progress.daily.time)}
                {progress.daily.streak > 1 && `, ${progress.daily.streak} days running`}
              </p>
            )}
          </div>
        </>
      )}

      {screen === "ending" && (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-[14%] px-8 text-center"
          role="status"
        >
          <p className={`mx-auto max-w-xl text-2xl font-semibold text-balance ${shade}`}>{said}</p>
        </div>
      )}
      {screen === "ending" && (
        <button
          type="button"
          onClick={home}
          className="absolute right-4 bottom-[calc(env(safe-area-inset-bottom,0px)+16px)] min-h-11 rounded-[5px] bg-black/30 px-4 text-sm font-semibold ring-1 ring-[#fff3da]/45 ring-inset hover:bg-black/50"
        >
          Skip
        </button>
      )}

      {full && screen !== "ride" && (
        <button
          type="button"
          onClick={exit}
          className="absolute top-[calc(env(safe-area-inset-top,0px)+10px)] right-3 min-h-11 rounded-[5px] bg-black/35 px-3 text-sm font-semibold ring-1 ring-[#fff3da]/40 hover:bg-black/50"
        >
          Exit full screen
        </button>
      )}

      {screen === "result" && outcome && (
        <ResultPanel
          outcome={outcome}
          progress={progress}
          onAgain={() => begin(outcome.quest)}
          onCamp={home}
          onNext={() => {
            if (outcome.news?.ending) finale();
            else if (outcome.quest.kind === "crossing")
              begin(QUESTS[QUESTS.findIndex((q) => q.id === outcome.quest.id) + 1]);
            else home();
          }}
        />
      )}
      {panel === "pause" && (
        <PausePanel
          quest={quest}
          onResume={resume}
          onAgain={() => quest && begin(quest)}
          onCamp={home}
          canCamp={Object.keys(progress.best).length > 0}
          settings={settings}
          onSettings={change}
          onExit={full ? exit : null}
        />
      )}
      {panel === "rides" && (
        <RidesPanel
          progress={progress}
          open={openRides(progress)}
          onRide={begin}
          onEnding={progress.ended ? finale : null}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === "boards" && (
        <BoardsPanel
          progress={progress}
          onPick={(id) => {
            keep((p) => {
              p.board = id;
            });
          }}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === "finds" && <FindsPanel progress={progress} onClose={() => setPanel(null)} />}
      {panel === "settings" && (
        <SettingsPanel
          settings={settings}
          onChange={change}
          onClose={() => setPanel(null)}
          onForget={() => {
            const p = fresh();
            book.current = p;
            setProgress(p);
            saveProgress(p);
            setTitle(true);
            begin(QUESTS[0]);
          }}
        />
      )}
    </div>
  );
}
