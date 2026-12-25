"use client";

import {
  type Course,
  courseOf,
  type Daily,
  daily,
  finishDaily,
  finishPlace,
  Game,
  type GameEvent,
  GHOST_HZ,
  ghostAt,
  leavesFor,
  openPlaces,
  PLACES,
  type Progress,
  TWISTS,
  type Vec,
} from "@khelghar/swingback";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useGameStage, useImmersiveStage } from "@/components/game-stage";
import { lobbyUi } from "@/components/lobby/ui";
import { useTheme } from "@/components/theme/theme-provider";
import { countPlay } from "@/lib/count-play";
import { Controls } from "./controls";
import { Hud, type HudHandle } from "./hud";
import { Leaves, SunFigs } from "./marks";
import { guessLevel, LEVELS } from "./quality";
import { Sounds } from "./sounds";
import { Stage } from "./stage";
import { loadGhost, loadProgress, saveGhost, saveProgress } from "./store";

const IDS = PLACES.map((p) => p.id);
/** Where each place is on the picture of the giant, in percent. */
const SPOTS: Record<string, [number, number]> = {
  tail: [15, 63],
  ribs: [37, 50],
  flank: [52, 57],
  spine: [60, 33],
  ears: [76, 45],
  crown: [84, 20],
};
const SAID: Record<string, string> = {
  steps: "The giant is walking. Let go as the ground drops, and fly.",
  "tail-sway": "Out along the tail.",
  bird: "Take its feet.",
  wall: "Reach for the wall and run.",
  scratch: "It has an itch.",
  sea: "It's wading out to sea.",
  "great-fall": "Each step shakes the water apart.",
  shake: "It shakes itself dry. Hold on.",
  storm: "The storm comes over its back.",
  lean: "It leans into the wind.",
  tailwind: "The wind is behind you.",
  "lie-down": "It is lying down.",
  asleep: "Asleep. Only its breath moves now.",
  breath: "It breathes out. Hold, and let a leaf carry you up.",
  deep: "Down where it's darkest.",
  wake: "It's waking.",
  birds: "The flock is up.",
  eye: "It has noticed you.",
  tusk: "Down the tusk. Don't let go.",
  family: "There they are.",
};

type Screen = "loading" | "home" | "play" | "paused" | "done" | "ending" | "failed";
interface Run {
  /** A place's id, or "daily". */
  id: string;
  look: string;
  name: string;
  line: string;
  course: Course;
  key: string;
  /** Picked up from this rest. */
  rest?: number;
}
interface Result {
  run: Run;
  score: number;
  best: number;
  seconds: number;
  falls: number;
  chain: number;
  figs: number;
  suns: number[];
  leaves: number;
  newBest: boolean;
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function SwingbackGame() {
  const stage = useGameStage();
  const { soundOn } = useTheme();
  const [progress, setProgress] = useState(loadProgress);
  const [screen, setScreen] = useState<Screen>("loading");
  const [loaded, setLoaded] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [settings, setSettings] = useState(false);
  const [opening, setOpening] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const hud = useRef<HudHandle>(null);
  const view = useRef<Stage | null>(null);
  const controls = useRef<Controls | null>(null);
  const [sounds] = useState(() => new Sounds());
  const run = useRef<Run | null>(null);
  const trail = useRef<Vec[]>([]);
  const latest = useRef(progress);
  const taught = useRef(0);
  const onDone = useRef<(g: Game) => void>(() => {});
  const intro = useRef<{ hint: boolean; line: string } | null>(null);
  const today = useMemo<Daily>(() => daily(), []);
  const [life, setLife] = useState(0);
  useImmersiveStage(screen === "play" && stage.full);

  const save = useCallback((p: Progress) => {
    latest.current = p;
    setProgress(p);
    saveProgress(p);
  }, []);

  const placeRun = useCallback((id: string): Run => {
    const p = PLACES.find((x) => x.id === id) ?? PLACES[0];
    return { id: p.id, look: p.id, name: p.name, line: p.line, course: courseOf(p.id), key: "1" };
  }, []);
  const dailyRun = useCallback(
    (): Run => ({
      id: "daily",
      look: today.look,
      name: `Crossing ${today.number}`,
      line: TWISTS[today.twist],
      course: today.course,
      key: today.key,
    }),
    [today],
  );

  const pause = useCallback(() => {
    setScreen((s) => {
      if (s !== "play") return s;
      if (view.current) view.current.paused = true;
      controls.current?.drop();
      if (controls.current) controls.current.active = false;
      sounds.pause(true);
      return "paused";
    });
  }, [sounds]);

  /** Everything that happens in the game, made seen and heard. */
  const onEvent = useCallback(
    (e: GameEvent, g: Game) => {
      const v = view.current;
      if (!v) return;
      sounds.event(e, g);
      const { p, v: vel } = g;
      const hand = g.hold?.kind === "liana" ? g.handOnVine({ x: 0, y: 0, z: 0 }) : g.grip;
      switch (e.type) {
        case "grab": {
          const kind = e.hold.kind;
          v.eye.bump(Math.min(0.5, e.speed / 40));
          if (kind === "bird") v.burst("fluff", p, vel);
          else
            v.burst(
              kind === "dead"
                ? "bark"
                : kind === "bone" || kind === "claw"
                  ? "dirt"
                  : kind === "fur"
                    ? "fluff"
                    : "leaves",
              hand,
              vel,
              e.clean ? 1.2 : 0.6,
            );
          if (taught.current < 3 && ++taught.current === 3) hud.current?.hint(null);
          else if (taught.current < 3) hud.current?.hint("let-go");
          break;
        }
        case "release":
          if (e.thrown) hud.current?.pop("Thrown");
          else if (e.sweet) hud.current?.pop("Well let go");
          v.burst("leaves", e.from?.kind === "liana" ? p : g.grip, vel, 0.5);
          if (taught.current < 3) hud.current?.hint("hold");
          break;
        case "answer":
          v.call(1.1);
          if (taught.current < 3) hud.current?.hint("let-go");
          break;
        case "loop":
          hud.current?.pop("Right over the top");
          break;
        case "step":
          v.eye.bump(0.55 * e.heave);
          break;
        case "down":
          v.eye.bump(1);
          v.burst(
            e.into === "sea" || e.into === "pool"
              ? "spray"
              : e.into === "mud"
                ? "dirt"
                : e.into === "fluff"
                  ? "fluff"
                  : "leaves",
            p,
            undefined,
            2,
          );
          break;
        case "toss":
          v.eye.bump(0.6);
          v.burst("dirt", p);
          break;
        case "wall":
        case "slide":
          v.burst("dirt", p, vel);
          break;
        case "splash":
          v.burst("spray", p, vel);
          break;
        case "snap":
          v.burst("bark", hand, vel, 2);
          break;
        case "leaf":
          hud.current?.pop("Leaf");
          break;
        case "fruit":
          v.burst(e.kind === "fig" ? "juice" : "spark", e.at, vel, e.kind === "sun" ? 3 : 1);
          if (e.kind === "sun") hud.current?.say("A sun fig", 2);
          break;
        case "moment":
          if (e.what === "bolt") {
            v.flash();
            v.eye.bump(0.8);
          } else if (SAID[e.what]) hud.current?.say(SAID[e.what], 3.6);
          break;
        case "call":
          if (e.index > 0) hud.current?.say("They're calling.", 2.2);
          v.familyCalls(2);
          break;
        case "rest": {
          const r = run.current;
          if (r && r.id !== "daily")
            save({ ...latest.current, resting: { place: r.id, rest: e.index } });
          break;
        }
        case "done":
          onDone.current(g);
          break;
      }
    },
    [sounds, save],
  );

  const onFrame = useCallback(
    (g: Game) => {
      if (controls.current) hud.current?.frame(g, controls.current);
      const t = trail.current;
      if (g.mode !== "done" && t.length <= g.clock * GHOST_HZ)
        t.push({ x: g.p.x, y: g.p.y, z: g.p.z });
      sounds.frame(g);
    },
    [sounds],
  );

  const start = useCallback(
    async (r: Run, rest = 0) => {
      const v = view.current;
      if (!v) return;
      setOpening(true);
      v.paused = true;
      try {
        await v.open(r.course, r.look);
      } catch (e) {
        console.warn("Swingback couldn't open this place", e);
        setOpening(false);
        setScreen("failed");
        return;
      }
      run.current = { ...r, rest };
      trail.current = [];
      const have = latest.current.places[r.id];
      const g = new Game(r.course, { rest, suns: have?.suns });
      v.begin(g);
      v.view = "play";
      const ghost = latest.current.ghost && !rest ? loadGhost(r.id, r.key) : null;
      v.ghost = ghost ? (t, o) => ghostAt(ghost, t, o) : null;
      void v.wantGhost(!!ghost);
      sounds.place(r.look);
      sounds.distance(r.id === "daily" ? 0.6 : 1 - (IDS.indexOf(r.id) + 0.5) / IDS.length);
      sounds.pause(false);
      setResult(null);
      setOpening(false);
      setSettings(false);
      setScreen("play");
      if (controls.current) {
        controls.current.drop();
        controls.current.active = true;
      }
      v.input = controls.current?.input ?? v.input;
      v.paused = false;
      countPlay("swingback");
      const fresh = !Object.keys(latest.current.places).length && !rest;
      taught.current = fresh ? 0 : 3;
      intro.current = { hint: fresh, line: r.line };
    },
    [sounds],
  );

  const finish = (g: Game) => {
    const r = run.current;
    const v = view.current;
    if (!r || !v) return;
    if (controls.current) controls.current.active = false;
    v.pace = 0.35;
    const p = latest.current;
    const was =
      r.id === "daily"
        ? p.daily?.key === r.key
          ? p.daily.score
          : 0
        : (p.places[r.id]?.score ?? 0);
    const suns = [...new Set([...(p.places[r.id]?.suns ?? []), ...g.suns])].sort();
    const out: Result = {
      run: r,
      score: g.score,
      best: Math.max(was, g.score),
      seconds: g.clock,
      falls: g.falls,
      chain: g.bestChain,
      figs: g.figs,
      suns,
      leaves: leavesFor(r.id, g.score),
      newBest: g.score > was,
    };
    if (out.newBest && !r.rest && trail.current.length > 20) saveGhost(r.id, r.key, trail.current);
    const last = r.id === "crown";
    save(
      r.id === "daily"
        ? finishDaily(p, r.key, g.score)
        : {
            ...finishPlace(p, r.id, {
              score: g.score,
              seconds: r.rest ? 0 : g.clock,
              falls: g.falls,
              suns: g.suns,
            }),
            ended: p.ended || last,
          },
    );
    setTimeout(() => {
      if (view.current !== v || run.current !== r) return;
      setResult(out);
      if (last) {
        v.pace = 1;
        v.view = "family";
        sounds.homecoming();
        v.familyCalls(6);
        setScreen("ending");
      } else setScreen("done");
    }, 1500);
  };

  useEffect(() => {
    onDone.current = finish;
  });

  const goHome = useCallback(() => {
    const v = view.current;
    if (!v) return;
    run.current = null;
    v.view = "title";
    v.ghost = null;
    void v.wantGhost(false);
    if (controls.current) controls.current.active = false;
    sounds.pause(false);
    sounds.place(latest.current.resting?.place ?? "tail", true);
    if (v.game) {
      if (v.game.mode === "done") v.begin(new Game(v.game.course));
      v.paused = false;
      v.pace = 1;
      v.input = { hold: false, x: 0, y: 0 };
    }
    setSettings(false);
    setScreen("home");
  }, [sounds]);

  // --- The view, once ----------------------------------------------------------------
  // biome-ignore lint/correctness/useExhaustiveDependencies: made once a life; a lost picture starts a new life
  useEffect(() => {
    if (!host.current) return;
    let gone = false;
    let v: Stage;
    const p = latest.current;
    try {
      v = new Stage(host.current, p.quality === "auto" ? guessLevel() : p.quality, {
        onEvent,
        onFrame,
        onLost: (lost) => {
          if (lost) pause();
          else setLife((n) => n + 1);
        },
        onLevel: () => {},
      });
    } catch {
      setScreen("failed");
      return;
    }
    v.auto = p.quality === "auto";
    v.eye.calm = p.calm || matchMedia("(prefers-reduced-motion: reduce)").matches;
    view.current = v;
    const c = new Controls(host.current, { first: () => sounds.wake(), pause });
    controls.current = c;
    if (process.env.NODE_ENV !== "production" || location.hash === "#check")
      (window as unknown as { swingback: unknown }).swingback = { stage: v, controls: c };
    setScreen("loading");
    v.load((k) => !gone && setLoaded(k)).then(
      async () => {
        if (gone) return;
        if (!Object.keys(latest.current.places).length && !latest.current.resting) {
          // Somebody new is swinging before they've read anything.
          await start(placeRun("tail"));
          return;
        }
        const at = latest.current.resting?.place ?? "tail";
        const r = placeRun(at);
        await v.open(r.course, r.look);
        if (gone) return;
        v.begin(new Game(r.course, { rest: latest.current.resting?.rest ?? 0 }));
        goHome();
        v.paused = false;
      },
      (e) => {
        console.warn("Swingback couldn't load", e);
        if (!gone) setScreen("failed");
      },
    );
    return () => {
      gone = true;
      c.dispose();
      v.dispose();
      view.current = null;
    };
  }, [life]);

  useEffect(() => () => sounds.dispose(), [sounds]);
  useEffect(() => sounds.setOn(soundOn), [sounds, soundOn]);
  useEffect(() => {
    const hide = () => {
      if (document.hidden) {
        pause();
        sounds.pause(true);
        if (view.current) view.current.paused = true;
      } else if (view.current && !run.current) {
        view.current.paused = false;
        sounds.pause(false);
      }
    };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, [pause, sounds]);

  // Said once the overlay for a new run is there to say it.
  useEffect(() => {
    if (screen !== "play" || opening || !intro.current) return;
    const { hint, line } = intro.current;
    intro.current = null;
    hud.current?.hint(hint ? "hold" : null);
    hud.current?.say(line, 3.4);
  }, [screen, opening]);

  const carryOn = () => {
    const v = view.current;
    if (!v) return;
    setSettings(false);
    setScreen("play");
    controls.current?.drop();
    if (controls.current) controls.current.active = true;
    v.input = controls.current?.input ?? v.input;
    v.paused = false;
    sounds.pause(false);
  };

  const open = openPlaces(progress, IDS);
  const next = IDS.find((id) => !progress.places[id]) ?? null;
  const resting = progress.resting;
  const sunsFound = Object.values(progress.places).reduce((n, b) => n + b.suns.length, 0);
  const button = (kind: "main" | "second" | "quiet") =>
    kind === "main"
      ? lobbyUi.button
      : kind === "second"
        ? lobbyUi.secondaryButton
        : lobbyUi.quietButton;
  const tap = (f: () => void) => () => {
    sounds.wake();
    sounds.tap();
    f();
  };

  const settingsPanel = (
    <div className="space-y-4 border-t border-line pt-4">
      <div>
        <p className={lobbyUi.label}>Detail</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {(["auto", ...LEVELS] as const).map((q) => (
            <button
              key={q}
              type="button"
              aria-pressed={progress.quality === q}
              className={lobbyUi.chip(progress.quality === q)}
              onClick={tap(() => {
                save({ ...progress, quality: q });
                const v = view.current;
                if (!v) return;
                v.auto = q === "auto";
                v.setLevel(q === "auto" ? guessLevel() : q);
              })}
            >
              {{ auto: "Automatic", low: "Low", medium: "Medium", high: "High" }[q]}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className={lobbyUi.label}>Camera</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {[false, true].map((q) => (
            <button
              key={String(q)}
              type="button"
              aria-pressed={progress.calm === q}
              className={lobbyUi.chip(progress.calm === q)}
              onClick={tap(() => {
                save({ ...progress, calm: q });
                if (view.current) view.current.eye.calm = q;
              })}
            >
              {q ? "Steady" : "Lively"}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className={lobbyUi.label}>Your best run, beside you</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {[true, false].map((q) => (
            <button
              key={String(q)}
              type="button"
              aria-pressed={progress.ghost === q}
              className={lobbyUi.chip(progress.ghost === q)}
              onClick={tap(() => save({ ...progress, ghost: q }))}
            >
              {q ? "Show" : "Hide"}
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  const panel =
    "pointer-events-auto max-h-full w-full max-w-md overflow-y-auto rounded-md bg-surface p-5 text-fg ring-1 ring-line";

  return (
    <div
      className={`relative overflow-hidden rounded-md bg-[#20302c] ${stage.full ? "min-h-0 flex-1 rounded-none" : "h-[82svh] max-h-[860px] min-h-[500px]"}`}
    >
      <div ref={host} className="absolute inset-0 touch-none" />
      {(screen === "play" || screen === "paused") && <Hud ref={hud} onPause={pause} />}

      {(screen === "loading" || opening) && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#20302c] text-[#f3ead6]">
          <p className="font-heading text-xl">
            {screen === "loading" ? "Climbing onto its tail" : "Going on"}
          </p>
          <div className="h-1 w-40 overflow-hidden bg-black/30">
            <div
              className="h-full origin-left bg-[#f3d79a] transition-transform duration-300"
              style={{ transform: `scaleX(${screen === "loading" ? loaded : 1})` }}
            />
          </div>
        </div>
      )}
      {screen === "failed" && (
        <p className="absolute inset-x-6 top-1/3 text-center text-[#f3ead6]">
          This game draws in 3D, and it couldn't start here. Try turning on hardware acceleration,
          another browser, or loading the page again.
        </p>
      )}

      {screen === "home" && !opening && (
        <div className="pointer-events-none absolute inset-0 flex items-end justify-center p-3 sm:items-center sm:justify-start sm:p-8">
          <div className={panel}>
            {progress.ended && !next ? (
              <p className="text-muted">You're home. The giant walks on, and so can you.</p>
            ) : (
              <p className="text-muted">
                {resting
                  ? `Resting in ${PLACES.find((p) => p.id === resting.place)?.name.toLowerCase()}.`
                  : "They're still calling."}
              </p>
            )}
            <div className="relative mt-3">
              {/* biome-ignore lint/performance/noImgElement: a plain picture under the map */}
              <img
                src="/art/swingback/giant.webp"
                alt=""
                width={900}
                height={420}
                className="w-full"
              />
              {PLACES.map((p) => {
                const is = open.includes(p.id);
                const best = progress.places[p.id];
                const [x, y] = SPOTS[p.id];
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={!is}
                    aria-label={`${p.name}${best ? `, best ${best.score}` : is ? "" : ", not reached yet"}`}
                    onClick={tap(() => void start(placeRun(p.id)))}
                    style={{ left: `${x}%`, top: `${y}%` }}
                    className={`absolute grid size-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 text-sm font-semibold tabular-nums ${
                      best
                        ? "border-bg bg-accent text-accent-fg"
                        : is
                          ? "border-accent bg-surface text-fg"
                          : "border-line bg-surface/70 text-muted"
                    }`}
                  >
                    {IDS.indexOf(p.id) + 1}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className={`${button("main")} mt-4 w-full`}
              onClick={tap(() => {
                const r = resting ? placeRun(resting.place) : placeRun(next ?? "tail");
                void start(r, resting?.rest ?? 0);
              })}
            >
              {resting
                ? "Swing on"
                : next
                  ? `Go on to ${PLACES.find((p) => p.id === next)?.name.toLowerCase()}`
                  : "Start again from the tail"}
            </button>
            <button
              type="button"
              className={`${button("second")} mt-2 w-full justify-between gap-3`}
              onClick={tap(() => void start(dailyRun()))}
            >
              <span>Today's crossing</span>
              <span className="text-sm font-normal text-muted tabular-nums">
                {progress.daily?.key === today.key
                  ? `Best ${progress.daily.score.toLocaleString("en")}`
                  : `Number ${today.number}`}
              </span>
            </button>
            <ol className="mt-4 border-t border-line text-sm">
              {PLACES.filter((p) => open.includes(p.id)).map((p, i) => {
                const best = progress.places[p.id];
                return (
                  <li key={p.id} className="border-b border-line">
                    <button
                      type="button"
                      className="flex min-h-11 w-full items-center gap-3 px-1 text-left hover:bg-surface-2"
                      onClick={tap(() => void start(placeRun(p.id)))}
                    >
                      <span className="w-4 text-right text-muted tabular-nums">{i + 1}</span>
                      <span className="flex-1">{p.name}</span>
                      {best && (
                        <>
                          <SunFigs got={best.suns} />
                          <Leaves n={leavesFor(p.id, best.score)} />
                        </>
                      )}
                    </button>
                  </li>
                );
              })}
              {open.length < PLACES.length && (
                <li className="border-b border-line px-1 py-2.5 text-muted">
                  {PLACES.length - open.length === 1
                    ? "One more place ahead"
                    : `${PLACES.length - open.length} more places ahead`}
                </li>
              )}
            </ol>
            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="text-sm text-muted">{`${sunsFound} of 18 sun figs`}</span>
              <span className="flex gap-2">
                <button
                  type="button"
                  className={button("quiet")}
                  aria-expanded={settings}
                  onClick={tap(() => setSettings(!settings))}
                >
                  Settings
                </button>
                {stage.full && (
                  <button type="button" className={button("quiet")} onClick={stage.exit}>
                    Exit full screen
                  </button>
                )}
              </span>
            </div>
            {settings && <div className="mt-3">{settingsPanel}</div>}
          </div>
        </div>
      )}

      {screen === "paused" && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/35 p-4">
          <div className={`${panel} max-w-sm space-y-3`}>
            <h2 className="text-2xl">Hanging on</h2>
            <button type="button" className={`${button("main")} w-full`} onClick={tap(carryOn)}>
              Swing on
            </button>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={button("quiet")}
                onClick={tap(() => run.current && void start(run.current))}
              >
                Start over
              </button>
              <button type="button" className={button("quiet")} onClick={tap(goHome)}>
                Leave
              </button>
              <button
                type="button"
                className={button("quiet")}
                aria-expanded={settings}
                onClick={tap(() => setSettings(!settings))}
              >
                Settings
              </button>
              {stage.full && (
                <button type="button" className={button("quiet")} onClick={stage.exit}>
                  Exit full screen
                </button>
              )}
            </div>
            {settings ? (
              settingsPanel
            ) : (
              <dl className="space-y-1 border-t border-line pt-3 text-sm text-muted">
                <div>
                  <dt className="inline font-semibold text-fg">Touch or mouse: </dt>
                  <dd className="inline">
                    press to reach and hold on, let go to fly, slide to lean
                  </dd>
                </div>
                <div>
                  <dt className="inline font-semibold text-fg">Keys: </dt>
                  <dd className="inline">
                    hold Space, lean with the arrows or A and D, P to pause
                  </dd>
                </div>
              </dl>
            )}
          </div>
        </div>
      )}

      {screen === "ending" && (
        <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-4 bg-gradient-to-t from-black/60 to-transparent p-6 pt-24 text-center text-[#fdf6e6]">
          <p className="max-w-[34ch] font-heading text-2xl leading-snug [text-shadow:0_1px_4px_rgb(0_0_0/0.6)]">
            From its tail to its crown, and all of them talking at once.
          </p>
          <button type="button" className={button("main")} onClick={tap(() => setScreen("done"))}>
            Home
          </button>
        </div>
      )}

      {screen === "done" && result && !opening && (
        <div className="pointer-events-none absolute inset-0 flex items-end justify-center p-3 sm:items-center sm:justify-start sm:p-8">
          <div className={`${panel} max-w-sm`}>
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-2xl leading-tight">{result.run.name}</h2>
              <Leaves n={result.leaves} size={26} />
            </div>
            <p className="mt-2 text-4xl font-semibold tabular-nums">
              {result.score.toLocaleString("en")}
            </p>
            <p className="text-sm text-muted">
              {result.newBest
                ? "Your best so far"
                : `Your best is ${result.best.toLocaleString("en")}`}
            </p>
            <dl className="mt-3 border-t border-line text-sm">
              {[
                ["Longest line", `${result.chain} holds`],
                ["Time", clock(result.seconds)],
                ["Falls", String(result.falls)],
                ["Figs", String(result.figs)],
              ].map(([k, x]) => (
                <div key={k} className="flex justify-between border-b border-line py-1.5">
                  <dt className="text-muted">{k}</dt>
                  <dd className="font-medium tabular-nums">{x}</dd>
                </div>
              ))}
              {result.run.id !== "daily" && (
                <div className="flex items-center justify-between border-b border-line py-1.5">
                  <dt className="text-muted">Sun figs</dt>
                  <dd>
                    <SunFigs got={result.suns} />
                  </dd>
                </div>
              )}
            </dl>
            {result.leaves < 3 && (
              <p className="mt-3 text-sm text-muted">
                Longer lines without a fall are worth the most.
              </p>
            )}
            {(() => {
              const n = result.run.id === "daily" ? null : IDS[IDS.indexOf(result.run.id) + 1];
              return (
                <div className="mt-4 flex flex-wrap gap-2">
                  {n ? (
                    <button
                      type="button"
                      className={`${button("main")} w-full`}
                      onClick={tap(() => void start(placeRun(n)))}
                    >
                      {`On to ${PLACES.find((p) => p.id === n)?.name.toLowerCase()}`}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={`${button("main")} w-full`}
                      onClick={tap(() => void start(result.run))}
                    >
                      Swing it again
                    </button>
                  )}
                  {n && (
                    <button
                      type="button"
                      className={button("quiet")}
                      onClick={tap(() => void start(result.run))}
                    >
                      Swing it again
                    </button>
                  )}
                  <button type="button" className={button("quiet")} onClick={tap(goHome)}>
                    The whole giant
                  </button>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
