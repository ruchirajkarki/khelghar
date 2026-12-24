"use client";

import {
  type ErrandScore,
  errandFor,
  errandNumber,
  errandScore,
  FRIENDS,
  type FriendId,
  Night,
  type NightEvent,
  nepalDay,
  type Progress,
} from "@khelghar/slipaway";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useGameStage, useImmersiveStage } from "@/components/game-stage";
import { lobbyUi } from "@/components/lobby/ui";
import { useTheme } from "@/components/theme/theme-provider";
import { countPlay } from "@/lib/count-play";
import { Controls } from "./controls";
import { endingWords, FRIEND_LINES, hint, PLACES, spoken } from "./lines";
import { loadProgress, saveProgress } from "./progress";
import { guessLevel, LEVELS, type Level } from "./quality";
import { Sounds } from "./sounds";
import { Stage } from "./stage";

type Screen = "loading" | "play" | "menu" | "paused" | "ending" | "errand-done" | "failed";
const COINS = 24;

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function SlipawayGame() {
  const { full, enter, exit } = useGameStage();
  const { soundOn } = useTheme();
  const [progress, setProgress] = useState(loadProgress);
  const latest = useRef(progress);
  // A new player is in the tank at once; anyone coming back chooses.
  const [screen, setScreen] = useState<Screen>("loading");
  const screenNow = useRef<Screen>("loading");
  const [touch, setTouch] = useState(false);
  const [note, setNote] = useState<{ title: string; text: string; key: number } | null>(null);
  const [tip, setTip] = useState("");
  const [bucket, setBucket] = useState("");
  const [title, setTitle] = useState(false);
  const [errand, setErrand] = useState<ErrandScore | null>(null);
  const [daily, setDaily] = useState(false);
  const [endCard, setEndCard] = useState(false);
  const [tally, setTally] = useState({ coins: 0, friends: 0, found: 0 });
  const [level, setLevel] = useState<Level>(() =>
    progress.settings.level === "auto" ? guessLevel() : progress.settings.level,
  );
  const [_round, setRound] = useState(0);

  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const sounds = useRef<Sounds | null>(null);
  const controls = useRef<Controls | null>(null);
  const label = useRef<HTMLDivElement>(null);
  const labelText = useRef<HTMLSpanElement>(null);
  const ring = useRef<SVGCircleElement>(null);
  const water = useRef<SVGRectElement>(null);
  const waterBox = useRef<HTMLDivElement>(null);
  const stickBase = useRef<HTMLDivElement>(null);
  const stickKnob = useRef<HTMLDivElement>(null);
  const armsButton = useRef<HTMLButtonElement>(null);
  const speech = useRef<HTMLDivElement>(null);
  const edge = useRef<HTMLDivElement>(null);
  const say = useRef<{ who: string; until: number } | null>(null);
  const quiet = useRef({ since: 0, area: "" });
  const counted = useRef(false);
  const dryTold = useRef(false);

  useImmersiveStage(full);

  const show = useCallback((s: Screen) => {
    screenNow.current = s;
    setScreen(s);
    const live = s === "play" || s === "ending" || s === "errand-done";
    if (stage.current) stage.current.paused = !live;
    if (controls.current) {
      controls.current.enabled = s === "play";
      if (s !== "play") controls.current.clear();
    }
    sounds.current?.pause(!live);
  }, []);

  const keep = useCallback((p: Progress) => {
    latest.current = p;
    setProgress(p);
    saveProgress(p);
  }, []);

  const keepNight = useCallback(() => {
    const n = stage.current?.night;
    if (!n || n.errand || n.over) return;
    keep({ ...latest.current, night: n.save() });
  }, [keep]);

  const tell = useCallback(
    (t: string, text: string) => setNote({ title: t, text, key: Math.random() }),
    [],
  );

  const happen = useCallback(
    (e: NightEvent) => {
      const s = stage.current;
      if (!s) return;
      const n = s.night;
      sounds.current?.happen(e, n, s);
      if (e.kind === "area") {
        quiet.current = { since: n.time, area: e.id };
        if (e.first && !n.errand) {
          if (e.id !== "hall") tell(PLACES[e.id], "");
          setTip(hint(n));
        }
        keepNight();
      } else if (e.kind === "say") {
        say.current = { who: e.who, until: performance.now() + 2600 };
        if (speech.current) speech.current.textContent = spoken(e.who, e.what);
      } else if (e.kind === "friend") {
        const [who, what] = FRIEND_LINES[e.id];
        tell(who, what);
        setTally((t) => ({ ...t, friends: n.friends.size }));
        keepNight();
      } else if (e.kind === "coin") {
        setTally((t) => ({ ...t, coins: n.coins.size }));
        keepNight();
      } else if (e.kind === "find") {
        setTally((t) => ({ ...t, found: n.found.size }));
        if (n.found.size === n.errand?.finds.length)
          setTip("That's all five. Back to the water you started in.");
      } else if (e.kind === "caught") {
        setBucket(e.by === "dry" ? e.note : e.note);
        setTimeout(() => setBucket(""), 2300);
        setTip("");
      } else if (e.kind === "locked")
        setTip("It's locked. Somebody has the keys on the desk by his elbow.");
      else if (e.kind === "done") {
        quiet.current.since = n.time;
        if (e.id === "skylight" && !n.is("pin"))
          setTip(
            "The skylight is open. But the sea gate is still pinned shut, down at the bottom.",
          );
        else if (/^valve/.test(e.id)) setTip(hint(n));
        else if (e.id === "pin") setTip("The pin is out. Now the winch, up on the roof.");
        else if (e.id === "winch")
          setTip("The sea gate is lifting. Isolde is going home. Follow her.");
        else setTip("");
        keepNight();
      } else if (e.kind === "over") {
        if (n.errand) {
          const score = errandScore(n.time, n.caught, n.spotted);
          const day = nepalDay();
          const was = latest.current.errands[day];
          keep({
            ...latest.current,
            errands: {
              ...latest.current.errands,
              [day]:
                !was || score.seconds < was.seconds
                  ? { seconds: score.seconds, stars: score.stars }
                  : was,
            },
          });
          setErrand(score);
          show("errand-done");
        } else {
          const p = latest.current;
          const mine = {
            seconds: Math.round(n.time),
            friends: n.friends.size,
            coins: n.coins.size,
            caught: n.caught,
          };
          const better =
            !p.best ||
            mine.friends > p.best.friends ||
            (mine.friends === p.best.friends && mine.seconds < p.best.seconds);
          keep({
            ...p,
            night: null,
            escapes: p.escapes + 1,
            best: better ? mine : p.best,
            friends: [...new Set([...p.friends, ...n.friends])],
            coins: [...new Set([...p.coins, ...n.coins])],
          });
          show("ending");
          setEndCard(false);
          setTimeout(() => setEndCard(true), 7500);
        }
      }
    },
    [keep, keepNight, show, tell],
  );

  /** Everything that follows things about the screen, straight onto the page. */
  const frame = useCallback(() => {
    const s = stage.current;
    const c = controls.current;
    if (!s || !c) return;
    const n = s.night;
    sounds.current?.frame(n, s, s.paused ? 0 : 1 / 60);
    const playing = screenNow.current === "play" && n.bucket <= 0;
    // The thing its arms could do next, or are doing.
    let at = null;
    let words = "";
    let turn = -1;
    for (const f of n.fixtures.values())
      if (f.arm >= 0) {
        at = f.def.at;
        turn = f.def.id.startsWith("winch") ? n.winch : f.def.kind === "hold" ? 1 : f.turn;
        words = f.def.kind === "hold" ? "Holding" : "";
      }
    if (n.target && (turn < 0 || turn >= 1)) {
      at = n.target.at;
      words = n.target.label;
      turn = -1;
    }
    const p = playing && at ? s.project(at) : null;
    const l = label.current;
    if (l) {
      l.style.opacity = p ? "1" : "0";
      if (p) {
        const w = host.current?.clientWidth ?? 400;
        l.style.transform = `translate(${Math.min(w - 90, Math.max(90, p.x)).toFixed(1)}px, ${Math.max(64, p.y - 26).toFixed(1)}px) translate(-50%, -100%)`;
        if (labelText.current && labelText.current.textContent !== words)
          labelText.current.textContent = words;
        if (ring.current) {
          ring.current.style.strokeDashoffset = String(63 * (1 - Math.max(0, turn)));
          (ring.current.parentElement as unknown as HTMLElement).style.display =
            turn >= 0 ? "" : "none";
        }
      }
    }
    if (armsButton.current) {
      const can = !!n.target || !!n.carry;
      const t = n.target ? n.target.label : n.carry ? "Throw it" : "Arms";
      if (armsButton.current.textContent !== t) armsButton.current.textContent = t;
      armsButton.current.style.opacity = can ? "1" : "0.45";
    }
    if (water.current && waterBox.current) {
      const w = n.body.wet;
      water.current.setAttribute("y", String(4 + 24 * (1 - w)));
      waterBox.current.style.opacity = playing && (w < 0.96 || n.body.depth < 0) ? "1" : "0";
      waterBox.current.dataset.dry = String(w < 0.25);
      if (w < 0.25 && !dryTold.current && n.body.depth < 0) {
        dryTold.current = true;
        setTip("Drying out. Any water will do: a pool, a sink, a bucket.");
      }
      if (w > 0.9) dryTold.current = false;
    }
    if (edge.current)
      edge.current.style.opacity = playing ? String(Math.max(0, 0.75 - n.body.wet * 3.2)) : "0";
    const b = stickBase.current;
    const k = stickKnob.current;
    if (b && k) {
      b.style.opacity = c.stick ? "1" : "0";
      if (c.stick) {
        b.style.transform = `translate(${c.stick.x - 56}px, ${c.stick.y - 56}px)`;
        k.style.transform = `translate(${c.stick.kx}px, ${c.stick.ky}px)`;
      }
    }
    const v = speech.current;
    if (v) {
      const who = say.current;
      const person =
        who && performance.now() < who.until
          ? n.people.find((q) => q.kind === who.who && q.area === n.area)
          : null;
      const e = person?.eye();
      const q =
        e && screenNow.current === "play" ? s.project({ x: e.x, y: e.y + 0.34, z: e.z }) : null;
      v.style.opacity = q ? "1" : "0";
      if (q) {
        const w = host.current?.clientWidth ?? 400;
        v.style.transform = `translate(${Math.min(w - 110, Math.max(110, q.x)).toFixed(1)}px, ${Math.max(76, q.y).toFixed(1)}px) translate(-50%, -100%)`;
      }
    }
    if (playing && !counted.current && (c.mx || c.my || c.held.jump)) {
      counted.current = true;
      countPlay("slipaway");
      setTimeout(() => setTitle(false), 2200);
    }
    // Stuck a while in one place: say again what the way on is.
    if (playing && !n.errand && n.time - quiet.current.since > 55) {
      quiet.current.since = n.time;
      setTip(hint(n));
    }
  }, []);

  const make = useCallback((p: Progress) => new Night(p.night ? { saved: p.night } : {}), []);

  useEffect(() => {
    if (!host.current) return;
    const el = host.current;
    const c = new Controls(el);
    const a = new Sounds();
    controls.current = c;
    sounds.current = a;
    c.speed = latest.current.settings.look;
    c.onWake = () => {
      a.wake();
    };
    c.onPause = () => {
      if (screenNow.current === "play") show("paused");
      else if (screenNow.current === "paused") show("play");
    };
    let s: Stage;
    const night = make(latest.current);
    try {
      s = new Stage(el, night, c, level, {
        onEvent: happen,
        onFrame: frame,
        onSlow: (to) => {
          keepNight();
          setLevel(to);
        },
        onLost: () => {
          keepNight();
          // The browser took the graphics card back: build it all again.
          setTimeout(() => setRound((r) => r + 1), 600);
        },
      });
    } catch {
      show("failed");
      return () => {
        c.dispose();
        a.dispose();
      };
    }
    stage.current = s;
    s.calm = latest.current.settings.calm || matchMedia("(prefers-reduced-motion: reduce)").matches;
    s.paused = true;
    s.face();
    if (location.search.includes("probe"))
      (window as unknown as { slipaway: unknown }).slipaway = { stage: s, controls: c };
    let gone = false;
    s.load().then(
      () => {
        if (gone) return;
        s.start();
        const p = latest.current;
        const first = !p.night && p.escapes === 0;
        setTitle(first);
        setTally({ coins: s.night.coins.size, friends: s.night.friends.size, found: 0 });
        quiet.current = { since: s.night.time - 38, area: s.night.area };
        show(first ? "play" : "menu");
        if (first) setTip(hint(s.night));
        void s.rest();
      },
      (e) => {
        if (gone) return;
        console.warn("Slipaway couldn't load", e);
        show("failed");
      },
    );
    const hide = () => {
      if (document.hidden && screenNow.current === "play") {
        keepNight();
        show("paused");
      }
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", hide);
      s.dispose();
      c.dispose();
      a.dispose();
      stage.current = null;
      sounds.current = null;
      controls.current = null;
    };
    // `round` builds the stage again after a lost graphics card.
  }, [level, happen, keepNight, show, make, frame]);

  useEffect(() => {
    sounds.current?.setOn(soundOn);
  }, [soundOn]);

  useEffect(() => {
    setTouch(matchMedia("(pointer: coarse)").matches);
  }, []);
  useEffect(() => {
    if (!tip) return;
    const t = setTimeout(() => setTip(""), 9000);
    return () => clearTimeout(t);
  }, [tip]);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 4200);
    return () => clearTimeout(t);
  }, [note]);

  const begin = (night: Night, isDaily: boolean) => {
    const s = stage.current;
    if (!s) return;
    sounds.current?.wake();
    s.swap(night);
    counted.current = false;
    setDaily(isDaily);
    setErrand(null);
    setEndCard(false);
    setNote(null);
    setTally({ coins: night.coins.size, friends: night.friends.size, found: 0 });
    quiet.current = { since: night.time, area: night.area };
    setTip(
      isDaily
        ? "Five things were left behind tonight. Fetch them, and be back in this water."
        : hint(night),
    );
    show("play");
  };
  const today = nepalDay();
  const number = errandNumber(today);
  const goOn = () => {
    sounds.current?.wake();
    setTip(stage.current ? hint(stage.current.night) : "");
    show("play");
  };
  const newNight = () => {
    keep({ ...latest.current, night: null });
    begin(new Night(), false);
  };
  const goErrand = () => {
    keepNight();
    begin(new Night({ errand: errandFor(today) }), true);
  };
  const toMenu = () => {
    keepNight();
    const s = stage.current;
    if (s && (s.night.errand || s.night.over)) s.swap(make(latest.current));
    setDaily(false);
    show("menu");
  };
  const settings = (patch: Partial<Progress["settings"]>) => {
    const p = { ...latest.current, settings: { ...latest.current.settings, ...patch } };
    keep(p);
    if (stage.current)
      stage.current.calm =
        p.settings.calm || matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (controls.current) controls.current.speed = p.settings.look;
    if (patch.level) {
      const next = patch.level === "auto" ? guessLevel() : patch.level;
      if (next !== level) {
        keepNight();
        setScreen("loading");
        screenNow.current = "loading";
        setLevel(next);
      }
    }
  };

  const press = (k: "jump" | "hide", on: boolean) => {
    const c = controls.current;
    if (!c) return;
    c.onWake();
    c.held[k] = on;
  };
  const best = progress.best;
  const done = progress.errands[today];
  const nightNow = stage.current?.night;
  const [endTitle, endText] = nightNow
    ? endingWords(nightNow.friends.size, nightNow.gate > 0)
    : ["", ""];

  return (
    <div
      className={`relative select-none overflow-hidden bg-[#04121b] text-[#eef4f2] [-webkit-touch-callout:none] ${full ? "min-h-0 flex-1" : "h-[82svh] min-h-[480px] rounded-md"}`}
    >
      <div ref={host} className="absolute inset-0 touch-none" data-testid="slipaway">
        <div
          ref={edge}
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500"
          style={{ boxShadow: "inset 0 0 120px 30px rgb(150 110 60 / 0.55)" }}
        />
        {/* What the arms can do, beside the thing itself. */}
        <div
          ref={label}
          className="pointer-events-none absolute left-0 top-0 flex items-center gap-2 rounded-[5px] bg-[#04121b]/80 px-2.5 py-1.5 text-sm font-semibold opacity-0"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5 -rotate-90" aria-hidden>
            <circle cx="12" cy="12" r="10" fill="none" stroke="#ffffff33" strokeWidth="3" />
            <circle
              ref={ring}
              cx="12"
              cy="12"
              r="10"
              fill="none"
              stroke="#f0b04a"
              strokeWidth="3"
              strokeDasharray="63"
              strokeDashoffset="63"
            />
          </svg>
          {!touch && <kbd className="rounded-[3px] bg-white/15 px-1.5 font-sans text-xs">E</kbd>}
          <span ref={labelText} />
        </div>
        <div
          ref={speech}
          className="pointer-events-none absolute left-0 top-0 w-max max-w-[210px] rounded-[5px] bg-[#f6efe0] px-3 py-1.5 text-center text-sm font-medium text-[#1c2226] opacity-0"
        />

        {touch && (
          <div
            ref={stickBase}
            aria-hidden
            className="pointer-events-none absolute left-0 top-0 h-28 w-28 rounded-full border-2 border-white/30 bg-black/20 opacity-0"
          >
            <div
              ref={stickKnob}
              className="absolute left-8 top-8 h-12 w-12 rounded-full bg-white/60"
            />
          </div>
        )}

        {screen === "play" && (
          <>
            <div
              ref={waterBox}
              role="img"
              aria-label="How wet you are"
              className="pointer-events-none absolute left-3 top-3 opacity-0 transition-opacity data-[dry=true]:animate-pulse motion-reduce:animate-none"
              style={{ marginTop: "env(safe-area-inset-top, 0px)" }}
            >
              <svg viewBox="0 0 24 32" className="h-10 w-8" aria-hidden>
                <defs>
                  <clipPath id="slip-drop">
                    <path d="M12 2C12 2 3 13 3 20a9 9 0 0 0 18 0C21 13 12 2 12 2Z" />
                  </clipPath>
                </defs>
                <g clipPath="url(#slip-drop)">
                  <rect width="24" height="32" fill="#0b2a38" opacity="0.7" />
                  <rect ref={water} x="0" y="4" width="24" height="30" fill="#6cc9e6" />
                </g>
                <path
                  d="M12 2C12 2 3 13 3 20a9 9 0 0 0 18 0C21 13 12 2 12 2Z"
                  fill="none"
                  stroke="#eef4f2"
                  strokeWidth="1.6"
                />
              </svg>
            </div>
            <div
              className="absolute right-3 top-3 flex items-center gap-2"
              style={{ marginTop: "env(safe-area-inset-top, 0px)" }}
            >
              <span className="rounded-[4px] bg-[#04121b]/60 px-2 py-1 text-sm tabular-nums">
                {daily ? `${tally.found} of 5` : `${tally.friends} of ${FRIENDS.length} friends`}
              </span>
              <button
                type="button"
                onClick={() => show("paused")}
                className="flex h-11 w-11 items-center justify-center rounded-[5px] bg-[#04121b]/60 hover:bg-[#04121b]/85"
                aria-label="Pause"
              >
                <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden>
                  <path d="M4 2h3v12H4zM9 2h3v12H9z" fill="currentColor" />
                </svg>
              </button>
            </div>
            {touch ? (
              <div
                data-ui
                className="absolute bottom-4 right-3 flex flex-col items-end gap-2.5"
                style={{ marginBottom: "env(safe-area-inset-bottom, 0px)" }}
              >
                <button
                  ref={armsButton}
                  type="button"
                  className={`${PAD} h-12 max-w-[11rem] truncate px-4 text-sm`}
                  onPointerDown={() => controls.current?.act()}
                >
                  Arms
                </button>
                <div className="flex gap-2.5">
                  <Pad name="Hide" on={(v) => press("hide", v)} small />
                  <Pad name="Jump" on={(v) => press("jump", v)} />
                </div>
              </div>
            ) : (
              <p className="pointer-events-none absolute bottom-3 left-4 hidden text-xs text-white/70 sm:block">
                WASD to move, drag to look, Space to jump and hang on, Shift to hide, E for arms
              </p>
            )}
          </>
        )}
      </div>

      {title && screen === "play" && (
        <div className="pointer-events-none absolute inset-x-0 top-[13%] px-6">
          <h2 className="font-heading text-5xl drop-shadow-[0_2px_10px_rgb(0_0_0/0.6)] sm:text-7xl">
            Slipaway
          </h2>
          <p className="mt-1 max-w-xs text-base text-white/90 drop-shadow-[0_1px_4px_rgb(0_0_0/0.8)]">
            {touch ? "Left thumb swims. Right thumb looks." : "W to swim. Drag to look."}
          </p>
        </div>
      )}
      <div
        className="pointer-events-none absolute inset-x-0 top-16 flex flex-col items-center gap-2 px-14 text-center sm:top-6"
        aria-live="polite"
      >
        {note && screen === "play" && !title && (
          <div key={note.key} className="rounded-[5px] bg-[#04121b]/75 px-4 py-2">
            <p className="font-heading text-xl">{note.title}</p>
            {note.text && <p className="text-sm text-white/85">{note.text}</p>}
          </div>
        )}
      </div>
      {tip && screen === "play" && (
        <p
          className={`pointer-events-none absolute left-3 max-w-[15.5rem] rounded-[5px] bg-[#04121b]/75 px-3 py-2 text-sm leading-snug sm:max-w-sm ${touch ? "top-16" : "bottom-10"}`}
          aria-live="polite"
        >
          {tip}
        </p>
      )}
      <div
        className={`pointer-events-none absolute inset-0 flex items-center justify-center bg-[#04121b] transition-opacity duration-200 ${bucket ? "opacity-95" : "opacity-0"}`}
        aria-live="assertive"
      >
        <p className="max-w-sm px-8 text-center text-lg">{bucket}</p>
      </div>

      {screen === "loading" && (
        <div className="absolute inset-0 flex items-end bg-[#04121b] p-6">
          <p className="text-white/80">Filling the tanks</p>
        </div>
      )}
      {screen === "failed" && (
        <div className="absolute inset-0 flex items-center bg-[#04121b] p-6">
          <p className="max-w-md">
            This game draws in 3D and couldn't start here. Try again, turn on hardware acceleration,
            or use another browser.
          </p>
        </div>
      )}

      {screen === "menu" && (
        <Sheet>
          <h2 className="font-heading text-5xl">Slipaway</h2>
          <div className="mt-6 flex flex-col items-start gap-3">
            <button type="button" className={lobbyUi.button} onClick={goOn}>
              {progress.night
                ? `Carry on in ${PLACES[nightNow?.area ?? "hall"].replace(/^The /, "the ").replace(/^In /, "")}`
                : "Slip out again"}
            </button>
            <button type="button" className={GHOST} onClick={goErrand}>
              Tonight's errand, number {number}
              {done ? ` (${clock(done.seconds)})` : ""}
            </button>
            {progress.night && (
              <button type="button" className={GHOST} onClick={newNight}>
                Start a new night
              </button>
            )}
          </div>
          <dl className="mt-7 divide-y divide-white/15 border-y border-white/15 text-sm">
            <Row a="Escapes">{progress.escapes}</Row>
            {best && (
              <Row a="Best night">
                {best.friends} of {FRIENDS.length} friends, {clock(best.seconds)}
              </Row>
            )}
            <Row a="Lost coins found">
              {progress.coins.length} of {COINS}
            </Row>
            <Row a="Nightly errands run">{Object.keys(progress.errands).length}</Row>
          </dl>
          <FriendList have={progress.friends} />
        </Sheet>
      )}

      {screen === "paused" && (
        <Sheet>
          <h2 className="font-heading text-4xl">Holding still</h2>
          {nightNow && !daily && <p className="mt-3 text-white/85">{hint(nightNow)}</p>}
          {daily && (
            <p className="mt-3 text-white/85">
              Five things left behind. Fetch them all, then get back into the water you started in.
            </p>
          )}
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" className={lobbyUi.button} onClick={goOn}>
              Carry on
            </button>
            <button type="button" className={GHOST} onClick={toMenu}>
              Leave for now
            </button>
            <button type="button" className={GHOST} onClick={full ? exit : enter}>
              {full ? "Exit full screen" : "Full screen"}
            </button>
          </div>
          <div className="mt-7 space-y-4 border-t border-white/15 pt-5 text-sm">
            <Choice
              name="Camera"
              value={progress.settings.calm ? "calm" : "free"}
              set={(v) => settings({ calm: v === "calm" })}
              options={[
                ["free", "Drifts round behind"],
                ["calm", "Only when I turn it"],
              ]}
            />
            <Choice
              name="Turning speed"
              value={String(progress.settings.look)}
              set={(v) => settings({ look: Number(v) })}
              options={[
                ["0.65", "Slow"],
                ["1", "Normal"],
                ["1.5", "Fast"],
              ]}
            />
            <Choice
              name="Picture"
              value={progress.settings.level}
              set={(v) => settings({ level: v as Level | "auto" })}
              options={[
                ["auto", "Automatic"],
                ...LEVELS.map((l) => [l, l[0].toUpperCase() + l.slice(1)] as [string, string]),
              ]}
            />
          </div>
          <ul className="mt-6 space-y-1.5 border-t border-white/15 pt-4 text-sm text-white/80">
            <li>
              Keep still and your skin becomes what you're holding. Hide does it faster, and beside
              a coral or a pan it becomes that.
            </li>
            <li>Hold Jump in the air to hang by an arm. Let go to fly.</li>
            <li>Arms keep working while you move: hold one thing and go on with another.</li>
          </ul>
        </Sheet>
      )}

      {screen === "ending" && endCard && nightNow && (
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#04121b] via-[#04121b]/85 to-transparent px-5 pb-6 pt-20 sm:px-10">
          <h2 className="font-heading text-4xl sm:text-5xl">{endTitle}</h2>
          <p className="mt-2 max-w-xl text-white/90">{endText}</p>
          <p className="mt-3 text-sm text-white/80">
            Out in {clock(nightNow.time)}, carried back {nightNow.caught}{" "}
            {nightNow.caught === 1 ? "time" : "times"}, {nightNow.coins.size} of {COINS} coins.
          </p>
          <FriendList have={[...nightNow.friends]} />
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" className={lobbyUi.button} onClick={goErrand}>
              Go back for tonight's errand
            </button>
            <button type="button" className={GHOST} onClick={newNight}>
              Another night
            </button>
            <button type="button" className={GHOST} onClick={toMenu}>
              Done
            </button>
          </div>
        </div>
      )}
      {screen === "errand-done" && errand && (
        <Sheet>
          <p className="text-sm text-white/75">Nightly errand {number}</p>
          <h2 className="font-heading text-4xl">
            {errand.stars === 3
              ? "Like you were never there"
              : errand.stars === 2
                ? "Neatly done"
                : "All five, and home"}
          </h2>
          <Shells n={errand.stars} />
          <dl className="mt-5 divide-y divide-white/15 border-y border-white/15 text-sm">
            <Row a="Time">{clock(errand.seconds)}</Row>
            <Row a="Best tonight">{done ? clock(done.seconds) : clock(errand.seconds)}</Row>
            <Row a="Seen">{errand.spotted} times</Row>
            <Row a="Carried back">{errand.caught} times</Row>
          </dl>
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" className={lobbyUi.button} onClick={goErrand}>
              Run it again
            </button>
            <button type="button" className={GHOST} onClick={toMenu}>
              Done
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

const PAD =
  "touch-none rounded-[10px] bg-[#04121b]/55 font-semibold ring-1 ring-inset ring-white/35 active:bg-white/25";
const GHOST =
  "inline-flex items-center justify-center rounded-[5px] px-5 py-2.5 font-semibold ring-1 ring-inset ring-white/40 transition-colors hover:bg-white/10";

/** Pressed while the other thumb steers, so it acts on the way down. */
function Pad({ name, on, small }: { name: string; on: (v: boolean) => void; small?: boolean }) {
  return (
    <button
      type="button"
      className={`${PAD} ${small ? "h-[4.5rem] w-[4.5rem] self-end" : "h-24 w-24"}`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        on(true);
      }}
      onPointerUp={() => on(false)}
      onPointerCancel={() => on(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {name}
    </button>
  );
}

function Sheet({ children }: { children: ReactNode }) {
  return (
    <div className="absolute inset-0 overflow-y-auto bg-gradient-to-r from-[#04121b] via-[#04121b]/88 to-[#04121b]/45">
      <div className="max-w-md px-6 py-8 sm:px-10">{children}</div>
    </div>
  );
}

function Row({ a, children }: { a: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2">
      <dt className="text-white/75">{a}</dt>
      <dd className="tabular-nums">{children}</dd>
    </div>
  );
}

function FriendList({ have }: { have: FriendId[] }) {
  if (!have.length) return null;
  return (
    <p className="mt-4 text-sm text-white/85">
      Out with you: {have.map((f) => FRIEND_LINES[f][0].replace(/^The /, "the ")).join(", ")}.
    </p>
  );
}

function Shells({ n }: { n: number }) {
  return (
    <div className="mt-3 flex gap-2" role="img" aria-label={`${n} of 3 shells`}>
      {[1, 2, 3].map((i) => (
        <svg key={i} viewBox="0 0 32 28" className="h-9 w-10" aria-hidden>
          <path
            d="M16 26 3 13C3 6 9 2 16 2s13 4 13 11Z"
            fill={i <= n ? "#f0b04a" : "none"}
            stroke={i <= n ? "#f0b04a" : "#ffffff66"}
            strokeWidth="1.6"
          />
          <path
            d="M16 25V4M16 25 9 5M16 25 23 5M16 25 4.500 11M16 25 27.500 11"
            stroke={i <= n ? "#6a3a10" : "#ffffff66"}
            strokeWidth="1.2"
            fill="none"
          />
        </svg>
      ))}
    </div>
  );
}

function Choice({
  name,
  value,
  set,
  options,
}: {
  name: string;
  value: string;
  set: (v: string) => void;
  options: [string, string][];
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-white/75">{name}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([v, text]) => (
          <button
            key={v}
            type="button"
            aria-pressed={v === value}
            onClick={() => set(v)}
            className={`rounded-[4px] px-3 py-2 font-medium ring-1 ring-inset ${v === value ? "bg-[#eef4f2] text-[#04121b] ring-[#eef4f2]" : "ring-white/35 hover:bg-white/10"}`}
          >
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
