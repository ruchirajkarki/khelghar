"use client";

import {
  applause,
  Course,
  courseOf,
  dailyPlace,
  dayNumber,
  decode,
  encode,
  isSave,
  newSave,
  opened,
  PEOPLE,
  PLACES,
  Ride,
  type RideEvent,
  record,
  recordDaily,
  type Save,
  type Shared,
  streak,
  type Thrill,
  type Track,
  type Want,
} from "@khelghar/loopwright";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useGameStage, useImmersiveStage } from "@/components/game-stage";
import { lobbyUi } from "@/components/lobby/ui";
import { useTheme } from "@/components/theme/theme-provider";
import { countPlay } from "@/lib/count-play";
import { createSaver, loadSave } from "@/lib/game-save";
import { Controls } from "./controls";
import css from "./hud.module.css";
import { LEVELS } from "./quality";
import { readSettings, type Settings, writeSettings } from "./settings";
import { Sheet } from "./sheet";
import { Stars, WANT_WORDS, WantSign } from "./signs";
import { Sounds } from "./sounds";
import { type Seat, Stage } from "./stage";

const GAME = "loopwright";

type Screen = "menu" | "ride" | "result" | "watch";
/** What is being ridden: a place of the story (0 to 6), or a day's course. */
type Trip = { place: number; day: number; course: Course };

interface Finished {
  trip: Trip;
  score: number;
  stars: number;
  fails: number;
  chain: number;
  riders: { who: number; joy: number }[];
  code: string;
  track: Track;
  cars: number;
  best: boolean;
}

const LINES = [
  "The money ran out before the track did.",
  "In at one end, out at the other, mind the hammers.",
  "There's a train on the next track. Beat it.",
  "Nobody builds at sea in this weather.",
  "Up where the rails need no hills.",
  "Launch is in two minutes. Go round it.",
  "The old track is still waiting for its other half.",
];

const THRILLS: Record<Thrill, string> = {
  loop: "Loop",
  twist: "Corkscrew",
  air: "Airtime",
  drop: "Big drop",
  near: "Near miss",
  through: "Threaded it",
  hoop: "Hoop",
  low: "Skimming",
  fast: "Flat out",
  jump: "Jump",
};

const JOY = ["", "Clapped politely", "Cheered", "Got up and danced"];

export function LoopwrightGame() {
  const [screen, setScreen] = useState<Screen>("menu");
  const [save, setSave] = useState<Save | null>(null);
  const [settings, setSettings] = useState<Settings>(readSettings);
  const [busy, setBusy] = useState(true);
  const [fault, setFault] = useState("");
  const [sheet, setSheet] = useState<"" | "settings" | "pause" | "ending">("");
  const [pops, setPops] = useState<{ id: number; text: string; points: string }[]>([]);
  const [want, setWant] = useState<Want | null>(null);
  const [hint, setHint] = useState("");
  const [done, setDone] = useState<Finished | null>(null);
  const [friend, setFriend] = useState<{ info: Shared; course: Course; track: Track } | null>(null);
  const [seat, setSeat] = useState<Seat>("front");
  const [watching, setWatching] = useState<{
    course: Course;
    track: Track;
    cars: number;
    who: number[];
    back: Screen;
  } | null>(null);
  const [replayDone, setReplayDone] = useState(false);
  const [copied, setCopied] = useState("");

  const stageUi = useGameStage();
  const { soundOn } = useTheme();
  useImmersiveStage(true);

  const box = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const controls = useRef<Controls | null>(null);
  const sounds = useRef<Sounds | null>(null);
  const saver = useRef<ReturnType<typeof createSaver<Save>> | null>(null);
  const ride = useRef<{ trip: Trip; ride: Ride } | null>(null);
  const live = useRef({ screen, save, settings, sheet, watching });
  live.current = { screen, save, settings, sheet, watching };
  const score = useRef<HTMLSpanElement>(null);
  const speed = useRef<HTMLSpanElement>(null);
  const chain = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const warn = useRef<HTMLDivElement>(null);
  const dark = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLDivElement>(null);
  const popId = useRef(0);
  const taught = useRef({ drag: false, loop: false, twist: false });
  const wasWant = useRef<Want | null>(null);

  const today = useMemo(() => dayNumber(Date.now()), []);

  // Saved rides, and a friend's coaster if the link carried one.
  useEffect(() => {
    let gone = false;
    void loadSave<Save>(GAME, isSave).then((s) => {
      if (gone) return;
      saver.current = createSaver<Save>(GAME, { signedIn: s.signedIn });
      setSave(s.save?.data ?? newSave());
    });
    const code = new URLSearchParams(window.location.search).get("ride");
    if (code) {
      const found = decode(code, (i) => {
        if (i.place >= 0) return PLACES[i.place] ? courseOf(PLACES[i.place]) : null;
        return i.day > 0 ? new Course(dailyPlace(i.day)) : null;
      });
      if (found) setFriend(found);
      window.history.replaceState(null, "", window.location.pathname);
    }
    return () => {
      gone = true;
      saver.current?.dispose();
      saver.current = null;
    };
  }, []);

  const commit = useCallback((next: Save) => {
    live.current.save = next;
    setSave(next);
    saver.current?.save(next);
  }, []);

  const finish = useCallback(
    (r: Ride, trip: Trip) => {
      const who = r.riders.map((q) => q.who);
      const code = encode(
        { place: trip.place, day: trip.day, cars: r.cars, who },
        trip.course,
        r.track,
      );
      const s = live.current.save ?? newSave();
      let best = false;
      if (trip.day) {
        best = r.score > (s.daily[trip.day] ?? 0);
        commit(recordDaily(s, trip.day, r.score));
      } else {
        best = r.score > (s.best[trip.place]?.score ?? 0);
        commit(record(s, trip.place, { score: r.score, stars: r.stars, code }));
      }
      setDone({
        trip,
        score: r.score,
        stars: r.stars,
        fails: r.fails,
        chain: r.bestChain,
        riders: r.riders.map((q) => ({ who: q.who, joy: q.joy })),
        code,
        track: r.track,
        cars: r.cars,
        best,
      });
      window.setTimeout(() => {
        if (live.current.screen !== "ride") return;
        setScreen("result");
        if (!trip.day && trip.place === PLACES.length - 1) setSheet("ending");
      }, 1900);
    },
    [commit],
  );

  const onEvent = useCallback(
    (e: RideEvent) => {
      if (e.k === "thrill") {
        const id = ++popId.current;
        const text = e.chain > 1 ? `${THRILLS[e.what]}  ×${e.chain}` : THRILLS[e.what];
        setPops((p) => [...p.slice(-1), { id, text, points: `+${e.points}` }]);
        window.setTimeout(() => setPops((p) => p.filter((q) => q.id !== id)), 1500);
      } else if (e.k === "board") {
        const id = ++popId.current;
        setPops((p) => [
          ...p.slice(-1),
          { id, text: `${PEOPLE[e.who].name} is aboard`, points: "" },
        ]);
        window.setTimeout(() => setPops((p) => p.filter((q) => q.id !== id)), 1500);
      } else if (e.k === "done" && ride.current) finish(ride.current.ride, ride.current.trip);
    },
    [finish],
  );

  const onFrame = useCallback(() => {
    const s = stage.current;
    const c = controls.current;
    if (!s || !c) return;
    const now = live.current;
    c.active = now.screen === "ride" && !now.sheet;
    c.invert = now.settings.invert;
    c.read(s.input, 1 / 60);
    if (base.current && knob.current) {
      const t = c.thumb;
      base.current.style.opacity = t && now.screen === "ride" ? "1" : "0";
      if (t) {
        base.current.style.transform = `translate(${t.x0}px, ${t.y0}px)`;
        const dx = t.x - t.x0;
        const dy = t.y - t.y0;
        const k = Math.min(1, 62 / Math.max(1, Math.hypot(dx, dy)));
        knob.current.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
      }
    }
    const r = ride.current?.ride;
    if (now.screen !== "ride" || !r) return;
    if (score.current) score.current.textContent = r.score.toLocaleString("en");
    if (speed.current) speed.current.textContent = `${Math.round(r.v * 3.6)}`;
    if (chain.current) chain.current.textContent = r.chain > 1 ? `×${r.chain}` : "";
    if (bar.current) {
      const i = Math.min(r.track.n - 1, Math.floor(r.d * 2));
      bar.current.style.transform = `scaleX(${Math.min(1, Math.max(0, r.track.s[i] / r.course.place.station.s))})`;
    }
    if (warn.current) {
      const text =
        r.phase === "failing"
          ? { end: "Off the end!", rollback: "Rolling back!", missed: "Missed the far side!" }[
              r.why
            ]
          : s.danger > 0.45
            ? "Rails! Rails!"
            : r.driving
              ? "Too slow: the tyres are pushing"
              : s.slow && r.phase === "ride"
                ? "Too steep for this speed"
                : "";
      if (warn.current.textContent !== text) warn.current.textContent = text;
    }
    if (dark.current)
      dark.current.style.opacity = String(Math.min(0.92, Math.max(0, (r.strain - 0.5) / 1.1)));
    if (s.craving !== wasWant.current) {
      wasWant.current = s.craving;
      setWant(s.craving);
    }
    // The first ride shows each move once, when there is room for it.
    if (ride.current?.trip.place === 0 && !now.save?.best[0]) {
      const t = taught.current;
      if (!t.drag) {
        if (c.used && r.time > 2.2) {
          t.drag = true;
          setHint("");
        }
      } else if (!t.twist && r.time > 17 && r.v > 15) {
        t.twist = true;
        setHint("twist");
        window.setTimeout(() => setHint((h) => (h === "twist" ? "" : h)), 5000);
      } else if (!t.loop && t.twist && r.time > 30 && r.v > 21) {
        t.loop = true;
        setHint("loop");
        window.setTimeout(() => setHint((h) => (h === "loop" ? "" : h)), 6000);
      }
    }
  }, []);

  // The scene, once.
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let gone = false;
    const audio = new Sounds();
    sounds.current = audio;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let made: Stage;
    try {
      made = new Stage(
        el,
        audio,
        { calm, comfort: live.current.settings.comfort, level: live.current.settings.level },
        {
          onEvent,
          onFrame,
          onLevel: (level) => setSettings((s) => ({ ...s, level })),
          onReplayEnd: () => setReplayDone(true),
          onLost: () => {},
        },
      );
    } catch (e) {
      console.warn("Half a Coaster could not start", e);
      setFault("This browser can't draw 3D scenes (WebGL is off or missing).");
      return;
    }
    stage.current = made;
    const stick = new Controls(el);
    controls.current = stick;
    if (new URLSearchParams(window.location.search).has("measure"))
      (window as unknown as { coaster: unknown }).coaster = { stage: made, ride, controls: stick };
    made.open(courseOf(PLACES[0])).then(
      () => {
        if (!gone) setBusy(false);
      },
      (e) => {
        console.warn("Half a Coaster could not load", e);
        if (!gone)
          setFault("Some of the coaster didn't arrive. Check the connection and reload the page.");
      },
    );
    return () => {
      gone = true;
      stick.dispose();
      made.dispose();
      audio.dispose();
      stage.current = null;
      controls.current = null;
      sounds.current = null;
    };
  }, [onEvent, onFrame]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: also when the scene (and its sounds) is made
  useEffect(() => {
    sounds.current?.setOn(soundOn);
  }, [soundOn, busy]);

  useEffect(() => {
    const s = stage.current;
    if (s) {
      s.setComfort(settings.comfort);
      s.seat = screen === "watch" ? seat : settings.view;
    }
  }, [settings, seat, screen]);

  useEffect(() => {
    stage.current?.pause(sheet === "pause" || (sheet === "settings" && screen === "ride"));
  }, [sheet, screen]);

  const change = (s: Partial<Settings>) => {
    const next = { ...settings, ...s };
    setSettings(next);
    writeSettings(next);
    if (s.level) stage.current?.setLevel(s.level);
  };

  const fail = (e: unknown) => {
    console.warn("Half a Coaster could not load a place", e);
    setBusy(false);
    setFault("That place didn't arrive. Check the connection and try again.");
  };

  const start = async (place: number, day = 0) => {
    const s = stage.current;
    if (!s || busy) return;
    sounds.current?.wake();
    setBusy(true);
    setFault("");
    setSheet("");
    setPops([]);
    setWant(null);
    const course = day ? new Course(dailyPlace(day)) : courseOf(PLACES[place]);
    const trip = { place: day ? -1 : place, day, course };
    try {
      if (!(await s.open(course))) return;
      const r = new Ride(course);
      await s.begin(r);
      ride.current = { trip, ride: r };
      s.seat = settings.view;
      controls.current?.reset();
      if (controls.current) controls.current.used = false;
      taught.current = { drag: false, loop: false, twist: false };
      setHint(place === 0 && !day && !live.current.save?.best[0] ? "drag" : "");
      sounds.current?.place(course.place.id);
      setBusy(false);
      setScreen("ride");
      countPlay(GAME);
      box.current?.focus({ preventScroll: true });
    } catch (e) {
      fail(e);
    }
  };

  const watch = async (course: Course, track: Track, cars: number, who: number[], back: Screen) => {
    const s = stage.current;
    if (!s || busy) return;
    sounds.current?.wake();
    setBusy(true);
    setFault("");
    setSheet("");
    try {
      if (!(await s.open(course))) return;
      await s.again(course, track, cars, who);
      sounds.current?.place(course.place.id);
      setSeat("front");
      setReplayDone(false);
      setWatching({ course, track, cars, who, back });
      setBusy(false);
      setScreen("watch");
    } catch (e) {
      fail(e);
    }
  };

  const toMenu = () => {
    stage.current?.pause(false);
    stage.current?.stop();
    sounds.current?.quiet();
    ride.current = null;
    setSheet("");
    setPops([]);
    setHint("");
    setScreen("menu");
  };

  const share = async (code: string) => {
    const url = `${window.location.origin}/loopwright?ride=${code}`;
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches)
        await navigator.share({
          title: "Half a Coaster",
          text: "Ride the coaster I just built.",
          url,
        });
      else {
        await navigator.clipboard.writeText(url);
        setCopied("Link copied");
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setCopied(url);
    }
    window.setTimeout(() => setCopied(""), 6000);
  };

  // Escape pauses; it is also how a browser leaves full screen, which pauses too.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" && e.key !== "p" && e.key !== "P") return;
      if (live.current.screen === "ride" && !live.current.sheet) setSheet("pause");
    };
    const away = () => {
      if (document.hidden && live.current.screen === "ride" && !live.current.sheet)
        setSheet("pause");
    };
    window.addEventListener("keydown", key);
    document.addEventListener("visibilitychange", away);
    return () => {
      window.removeEventListener("keydown", key);
      document.removeEventListener("visibilitychange", away);
    };
  }, []);

  const dragOrbit = useRef<{ id: number; x: number; y: number } | null>(null);
  const open = save ? opened(save) : 1;
  const next = save
    ? Math.min(
        PLACES.length - 1,
        save.best.findIndex((b) => !b) === -1 ? PLACES.length - 1 : save.best.findIndex((b) => !b),
      )
    : 0;
  const hud = "text-[#fff6e2]";
  const dim =
    "rounded-[5px] bg-[#17120d]/70 px-3 py-2 text-sm font-semibold text-[#fff6e2] ring-1 ring-inset ring-[#fff6e2]/25 hover:bg-[#17120d]/85 disabled:opacity-40";

  return (
    <div
      ref={box}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: the whole scene takes the keys
      tabIndex={0}
      role="application"
      aria-label="Half a Coaster. Arrow keys draw the track, space makes a corkscrew, Escape pauses."
      data-screen={screen}
      data-busy={busy}
      className={`relative w-full select-none overflow-hidden bg-[#1b2530] text-[#fff6e2] outline-none! [-webkit-touch-callout:none] ${
        stageUi.full ? "h-full min-h-0 flex-1" : "h-[78svh] min-h-[500px] rounded-md"
      }`}
    >
      <div
        ref={host}
        className="absolute inset-0"
        style={{ touchAction: screen === "menu" ? "pan-y" : "none" }}
        onPointerDown={(e) => {
          if (screen === "watch")
            dragOrbit.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          if (screen === "ride") ride.current?.ride.again();
        }}
        onPointerMove={(e) => {
          const d = dragOrbit.current;
          const o = stage.current?.orbit;
          if (!d || !o || d.id !== e.pointerId) return;
          o.x -= (e.clientX - d.x) * 0.006;
          o.y = Math.max(-0.2, Math.min(1.35, o.y + (e.clientY - d.y) * 0.005));
          d.x = e.clientX;
          d.y = e.clientY;
        }}
        onPointerUp={() => {
          dragOrbit.current = null;
        }}
        onWheel={(e) => {
          const o = stage.current?.orbit;
          if (screen === "watch" && o)
            o.zoom = Math.max(0.5, Math.min(2.6, o.zoom * (1 + Math.sign(e.deltaY) * 0.1)));
        }}
      />

      {screen === "ride" && (
        <>
          <div
            ref={dark}
            className="pointer-events-none absolute inset-0 opacity-0"
            style={{
              background:
                "radial-gradient(circle at 50% 50%, rgb(10 8 6 / 0.25) 8%, rgb(10 8 6 / 1) 62%)",
            }}
          />
          <div
            className={`pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 px-3 pt-2 ${hud} ${css.ink}`}
            style={{ paddingTop: "max(0.5rem, env(safe-area-inset-top))" }}
          >
            <button
              type="button"
              className={`pointer-events-auto ${dim}`}
              onClick={() => setSheet("pause")}
            >
              Pause
            </button>
            <div className="text-right leading-tight tabular-nums">
              <span ref={score} className="text-xl font-semibold" data-score />
              <span ref={chain} className="ml-2 text-xl font-semibold text-[#ffd27a]" />
              <div className="text-sm">
                <span ref={speed} /> km/h
              </div>
            </div>
          </div>
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-black/25">
            <div
              ref={bar}
              className="h-full origin-left bg-[#ffd27a]"
              style={{ transform: "scaleX(0)" }}
            />
          </div>
          {want && (
            <div
              className={`pointer-events-none absolute right-3 top-[38%] flex items-center gap-2 sm:right-6 ${hud} ${css.ink}`}
            >
              <WantSign want={want} className="h-11 w-11 drop-shadow-[0_1px_3px_rgb(0_0_0/0.7)]" />
            </div>
          )}
          <div
            className={`pointer-events-none absolute inset-x-0 top-[41%] flex flex-col items-center gap-0.5 ${hud} ${css.ink}`}
            aria-live="polite"
          >
            {pops.map((p) => (
              <div key={p.id} className={`${css.pop} text-center font-heading text-2xl`}>
                {p.text}
                {p.points && (
                  <span className="ml-2 font-sans text-lg font-semibold text-[#ffd27a] tabular-nums">
                    {p.points}
                  </span>
                )}
              </div>
            ))}
          </div>
          <div
            ref={warn}
            className={`pointer-events-none absolute inset-x-0 bottom-[24%] text-center text-lg font-semibold ${hud} ${css.ink}`}
            data-warn
          />
          {hint === "drag" && (
            <div
              className={`pointer-events-none absolute inset-x-0 bottom-[8%] flex flex-col items-center gap-3 ${hud} ${css.ink}`}
            >
              <div className="relative h-28 w-28">
                <div className="absolute inset-3 rounded-full border-2 border-[#fff6e2]/60" />
                <div
                  className={`absolute left-1/2 top-1/2 -ml-5 -mt-5 h-10 w-10 rounded-full bg-[#fff6e2]/85 ${css.hint}`}
                />
              </div>
              <p className="text-lg font-semibold">
                <span className="hidden [@media(pointer:fine)]:inline">
                  Arrow keys or drag: draw the track
                </span>
                <span className="[@media(pointer:fine)]:hidden">
                  Drag anywhere to draw the track
                </span>
              </p>
            </div>
          )}
          {hint === "loop" && (
            <p
              className={`pointer-events-none absolute inset-x-0 bottom-[15%] text-center text-lg font-semibold ${hud} ${css.ink}`}
            >
              Keep holding up for a loop
            </p>
          )}
          {hint === "twist" && (
            <p
              className={`pointer-events-none absolute bottom-[8.2rem] right-4 text-right text-lg font-semibold ${hud} ${css.ink}`}
            >
              Press Twist for a corkscrew
            </p>
          )}
          <button
            type="button"
            aria-label="Corkscrew"
            className="absolute bottom-6 right-4 h-20 w-20 touch-none rounded-full bg-[#17120d]/55 text-sm font-semibold ring-2 ring-inset ring-[#fff6e2]/45 active:bg-[#fff6e2]/30"
            style={{ marginBottom: "env(safe-area-inset-bottom)" }}
            onPointerDown={(e) => {
              e.stopPropagation();
              controls.current?.press();
            }}
          >
            Twist
          </button>
          <div ref={base} className="pointer-events-none absolute left-0 top-0 opacity-0">
            <div className="-ml-[62px] -mt-[62px] h-[124px] w-[124px] rounded-full border-2 border-[#fff6e2]/45 bg-black/10" />
            <div
              ref={knob}
              className="absolute -left-6 -top-6 h-12 w-12 rounded-full bg-[#fff6e2]/70"
            />
          </div>
        </>
      )}

      {screen === "watch" && watching && (
        <>
          <div
            className="absolute inset-x-0 bottom-0 flex flex-col gap-2 bg-gradient-to-t from-[#17120d]/85 to-transparent px-3 pb-3 pt-10"
            style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
          >
            <fieldset className="flex flex-wrap gap-1.5" aria-label="Where to watch from">
              {(
                [
                  ["front", "Front car"],
                  ...watching.who.map((w, i) => [i, PEOPLE[w].name]),
                  ["behind", "Behind"],
                  ["trackside", "Trackside"],
                  ["outside", "Alongside"],
                ] as [Seat, string][]
              ).map(([k, name]) => (
                <button
                  key={String(k)}
                  type="button"
                  aria-pressed={seat === k}
                  className={`rounded-[4px] px-2.5 py-2 text-sm font-medium ring-1 ring-inset ${seat === k ? "bg-[#fff6e2] text-[#17120d] ring-[#fff6e2]" : "bg-[#17120d]/60 ring-[#fff6e2]/30"}`}
                  onClick={() => setSeat(k)}
                >
                  {name}
                </button>
              ))}
            </fieldset>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={dim}
                onClick={() => {
                  stage.current?.stop();
                  sounds.current?.quiet();
                  setScreen(watching.back);
                  if (watching.back === "menu") toMenu();
                }}
              >
                {replayDone ? "Done" : "Stop"}
              </button>
              {replayDone && (
                <button
                  type="button"
                  className={dim}
                  onClick={() =>
                    watch(
                      watching.course,
                      watching.track,
                      watching.cars,
                      watching.who,
                      watching.back,
                    )
                  }
                >
                  Once more
                </button>
              )}
            </div>
          </div>
        </>
      )}

      {screen === "menu" && (
        <div className="absolute inset-0 overflow-y-auto bg-gradient-to-r from-[#17120d]/85 via-[#17120d]/60 to-[#17120d]/10">
          <div className="flex min-h-full max-w-md flex-col justify-end gap-5 px-4 py-5 sm:px-8 sm:py-8">
            <div>
              <p className="max-w-[34ch] text-lg leading-snug">
                Saltmouth only ever built half a coaster. Ride off the end of it, and lay the rails
                yourself before the wheels get there.
              </p>
            </div>
            {friend && (
              <div className="border-y border-[#fff6e2]/25 py-3">
                <p className="mb-2">
                  A friend has sent you their coaster, from {friend.course.place.name}.
                </p>
                <button
                  type="button"
                  className={dim}
                  disabled={busy}
                  onClick={() =>
                    watch(friend.course, friend.track, friend.info.cars, friend.info.who, "menu")
                  }
                >
                  Ride it
                </button>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className={lobbyUi.button}
                disabled={busy || !save}
                onClick={() => start(next)}
                data-start
              >
                {busy ? "Oiling the wheels…" : save?.best[0] ? `Ride ${PLACES[next].name}` : "Ride"}
              </button>
              <button
                type="button"
                className={dim}
                disabled={busy || !save}
                onClick={() => start(0, today)}
              >
                Today's ride
              </button>
              <button type="button" className={dim} onClick={() => setSheet("settings")}>
                Settings
              </button>
              {stageUi.full && (
                <button type="button" className={dim} onClick={stageUi.exit}>
                  Exit full screen
                </button>
              )}
            </div>
            {save && (save.daily[today] || streak(save, today) > 1) ? (
              <p className="text-sm text-[#fff6e2]/80">
                Today's best: {(save.daily[today] ?? 0).toLocaleString("en")}.
                {streak(save, today) > 1 && ` ${streak(save, today)} days in a row.`}
              </p>
            ) : null}
            {fault && <p className="rounded-[5px] bg-[#7a1f17]/85 px-3 py-2 text-sm">{fault}</p>}
            {save?.best[0] && (
              <ol className="border-t border-[#fff6e2]/20">
                {PLACES.map((p, i) => {
                  const b = save.best[i];
                  const shut = i >= open;
                  return (
                    <li
                      key={p.id}
                      className="flex items-center justify-between gap-3 border-b border-[#fff6e2]/20 py-2"
                    >
                      <div className="min-w-0">
                        <span className={shut ? "text-[#fff6e2]/50" : ""}>
                          {shut ? "Not reached yet" : p.name}
                        </span>
                        {b && (
                          <span className="ml-2 inline-flex items-center gap-2 align-middle text-sm text-[#ffd27a]">
                            <Stars n={b.stars} />
                            <span className="tabular-nums">{b.score.toLocaleString("en")}</span>
                          </span>
                        )}
                      </div>
                      {!shut && (
                        <span className="flex shrink-0 gap-1.5">
                          {b && (
                            <button
                              type="button"
                              className={dim}
                              disabled={busy}
                              aria-label={`Watch your ${p.name} coaster`}
                              onClick={() => {
                                const d = decode(b.code, () => courseOf(p));
                                if (d)
                                  void watch(d.course, d.track, d.info.cars, d.info.who, "menu");
                              }}
                            >
                              Watch
                            </button>
                          )}
                          <button
                            type="button"
                            className={dim}
                            disabled={busy}
                            aria-label={`Ride ${p.name}`}
                            onClick={() => start(i)}
                          >
                            Ride
                          </button>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </div>
      )}

      {screen === "result" && done && (
        <div className="absolute inset-0 flex items-end overflow-y-auto bg-[#17120d]/35 sm:items-center sm:justify-center sm:p-6">
          <div
            className="w-full max-w-lg rounded-t-md bg-bg p-4 text-fg shadow-xl sm:rounded-md sm:p-6"
            data-result
          >
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-2xl">
                {done.trip.day
                  ? `Ride of the day, no. ${done.trip.day}`
                  : done.trip.course.place.name}
              </h2>
              <Stars n={done.stars} className="text-accent" />
            </div>
            <p className="mt-1 text-lg tabular-nums">
              {done.score.toLocaleString("en")}{" "}
              {done.best && (
                <span className="text-sm font-semibold text-accent">Your best here</span>
              )}
            </p>
            <ul className="mt-3 border-t border-line text-sm">
              {done.riders.map((r) => (
                <li key={r.who} className="flex justify-between gap-3 border-b border-line py-1.5">
                  <span>
                    {PEOPLE[r.who].name}
                    <span className="text-muted">
                      , who wanted {WANT_WORDS[PEOPLE[r.who].want]}
                    </span>
                  </span>
                  <span
                    className={
                      applause(r.joy) === 3 ? "shrink-0 font-semibold" : "shrink-0 text-muted"
                    }
                  >
                    {JOY[applause(r.joy)]}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm text-muted">
              Longest run of thrills: {done.chain}.{" "}
              {done.fails
                ? `Off the rails ${done.fails === 1 ? "once" : `${done.fails} times`}.`
                : "Never off the rails."}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {!done.trip.day && done.trip.place < PLACES.length - 1 ? (
                <button
                  type="button"
                  className={lobbyUi.button}
                  disabled={busy}
                  onClick={() => start(done.trip.place + 1)}
                  data-next
                >
                  {busy ? "On the way…" : `On to ${PLACES[done.trip.place + 1].name}`}
                </button>
              ) : (
                <button
                  type="button"
                  className={lobbyUi.button}
                  disabled={busy}
                  onClick={() => start(Math.max(0, done.trip.place), done.trip.day)}
                >
                  Build it again
                </button>
              )}
              <button
                type="button"
                className={lobbyUi.secondaryButton}
                disabled={busy}
                onClick={() =>
                  watch(
                    done.trip.course,
                    done.track,
                    done.cars,
                    done.riders.map((r) => r.who),
                    "result",
                  )
                }
                data-watch
              >
                Ride what you built
              </button>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                className={lobbyUi.quietButton}
                onClick={() => share(done.code)}
              >
                Send it to a friend
              </button>
              {!done.trip.day && done.trip.place < PLACES.length - 1 && (
                <button
                  type="button"
                  className={lobbyUi.quietButton}
                  disabled={busy}
                  onClick={() => start(done.trip.place)}
                >
                  Build it again
                </button>
              )}
              <button type="button" className={lobbyUi.quietButton} onClick={toMenu}>
                All rides
              </button>
              {copied && (
                <span className="max-w-full break-all text-sm text-muted" role="status">
                  {copied}
                </span>
              )}
            </div>
            {fault && <p className={`mt-3 ${lobbyUi.error}`}>{fault}</p>}
          </div>
        </div>
      )}

      {busy && screen !== "menu" && (
        <p
          className={`pointer-events-none absolute inset-x-0 bottom-10 text-center text-lg font-semibold ${css.ink}`}
        >
          On the way…
        </p>
      )}

      {sheet === "pause" && (
        <Sheet title="Paused" onClose={() => setSheet("")} close="Ride on">
          <p className="mb-4 text-muted">
            {ride.current
              ? `${ride.current.trip.course.place.name}. ${ride.current.trip.day ? "" : LINES[ride.current.trip.place]}`
              : ""}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={lobbyUi.button} onClick={() => setSheet("")}>
              Ride on
            </button>
            <button
              type="button"
              className={lobbyUi.secondaryButton}
              onClick={() => {
                const t = ride.current?.trip;
                stage.current?.pause(false);
                if (t) void start(Math.max(0, t.place), t.day);
              }}
            >
              Start this ride over
            </button>
            <button type="button" className={lobbyUi.quietButton} onClick={toMenu}>
              All rides
            </button>
            {stageUi.full && (
              <button type="button" className={lobbyUi.quietButton} onClick={stageUi.exit}>
                Exit full screen
              </button>
            )}
          </div>
          <div className="mt-5 border-t border-line pt-4">
            <Choices settings={settings} change={change} />
          </div>
        </Sheet>
      )}
      {sheet === "settings" && (
        <Sheet title="Settings" onClose={() => setSheet("")}>
          <Choices settings={settings} change={change} />
        </Sheet>
      )}
      {sheet === "ending" && done && (
        <Sheet title="The circuit is closed" onClose={() => setSheet("")}>
          <p>
            Your last rail met the first one, on the old lift hill above the beach. Seven coasters,
            one track, and it ends where it began. Saltmouth has let off every firework it owned.
          </p>
          <p className="mt-3">
            Odile says she knew it needed more loops. She would like to go round again.
          </p>
          <p className="mt-3 text-muted">
            All seven places:{" "}
            {(save?.best.reduce((a, b) => a + (b?.score ?? 0), 0) ?? 0).toLocaleString("en")}{" "}
            points, {save?.best.reduce((a, b) => a + (b?.stars ?? 0), 0)} of 21 stars.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              className={lobbyUi.button}
              onClick={() =>
                watch(
                  done.trip.course,
                  done.track,
                  done.cars,
                  done.riders.map((r) => r.who),
                  "result",
                )
              }
            >
              Take the last ride
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

function Choices({
  settings,
  change,
}: {
  settings: Settings;
  change: (s: Partial<Settings>) => void;
}) {
  const row = <T extends string | boolean>(
    label: string,
    note: string,
    value: T,
    options: [T, string][],
    set: (v: T) => void,
  ) => (
    <fieldset className="border-b border-line pb-3">
      <legend className="font-medium">{label}</legend>
      <p className="mb-2 text-sm text-muted">{note}</p>
      <div className="flex flex-wrap gap-1.5">
        {options.map(([v, text]) => (
          <button
            key={text}
            type="button"
            aria-pressed={value === v}
            className={lobbyUi.chip(value === v)}
            onClick={() => set(v)}
          >
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  );
  return (
    <div className="flex flex-col gap-3">
      {row(
        "Comfort",
        "A steadier horizon, less roll and shake, and a wider view.",
        settings.comfort,
        [
          [false, "Off"],
          [true, "On"],
        ],
        (comfort) => change({ comfort }),
      )}
      {row(
        "View",
        "The mirror is only in the front car.",
        settings.view,
        [
          ["front", "Front car"],
          ["behind", "Behind the train"],
        ],
        (view) => change({ view }),
      )}
      {row(
        "Up and down",
        "Which way is up.",
        settings.invert,
        [
          [false, "Up climbs"],
          [true, "Down climbs"],
        ],
        (invert) => change({ invert }),
      )}
      {row(
        "Detail",
        "It drops by itself if the ride gets jerky.",
        settings.level,
        LEVELS.map((l) => [l, l[0].toUpperCase() + l.slice(1)]),
        (level) => change({ level, picked: true }),
      )}
    </div>
  );
}
