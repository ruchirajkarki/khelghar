"use client";

import {
  CAVES,
  type Cave,
  DT,
  type Event,
  Game,
  makeCave,
  nepalDate,
  nightCave,
  nightNumber,
  Pilot,
  type Result,
  type SoundKind,
} from "@khelghar/echolight";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useGameStage, useImmersiveStage } from "@/components/game-stage";
import { lobbyUi } from "@/components/lobby/ui";
import { useTheme } from "@/components/theme/theme-provider";
import { countPlay } from "@/lib/count-play";
import { CaveView } from "./cave-view";
import { Controls } from "./controls";
import { BreathMark, MARKS, MothMark, PupMark } from "./marks";
import { better, loadProgress, marksIn, type Progress, saveProgress, streak } from "./progress";
import { guessLevel, LEVELS, type Level } from "./quality";
import { CaveSounds } from "./sounds";

const AIDS = [0, 0.05, 0.16];
const LINGERS = [1, 1.8, 3.2];
const LAST = CAVES.length - 1;

/** Which cave: its place in the list, or tonight's. */
type Where = number | "night";
type Screen =
  | { at: "loading" }
  | { at: "failed" }
  | { at: "title" }
  | { at: "caves" }
  | { at: "settings" }
  | { at: "digging" }
  | { at: "flying" }
  | { at: "paused" }
  | { at: "ending" }
  | { at: "done"; result: Result };

const SOUND_WORDS: Partial<Record<SoundKind, string>> = {
  pup: "peep!",
  crystal: "ringing",
  drip: "drip",
  stone: "crash",
  splash: "splash",
  step: "click click",
  bubbles: "bubbles rising",
  hiss: "hiss",
};

interface Caption {
  el: HTMLSpanElement;
  x: number;
  y: number;
  text: string;
  until: number;
}

/** The first flight teaches one thing at a time, by doing it. */
type Lesson = "fly" | "chirp" | "call" | "find" | "home" | null;

const button = (kind: "main" | "other" | "quiet") =>
  kind === "main"
    ? lobbyUi.button
    : kind === "other"
      ? lobbyUi.secondaryButton
      : lobbyUi.quietButton;

export function EcholightGame() {
  const { soundOn, setSoundOn } = useTheme();
  const stage = useGameStage();
  const [progress, setProgress] = useState<Progress>(loadProgress);
  const [screen, setScreen] = useState<Screen>({ at: "loading" });
  const [where, setWhere] = useState<Where>(0);
  const [hud, setHud] = useState({ found: 0, pups: 1, breaths: 3, eaten: 0, moths: 0 });
  const [lesson, setLesson] = useState<Lesson>(null);
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState(false);
  const [touch] = useState(() => matchMedia("(pointer: coarse)").matches);
  const tonight = useMemo(() => nepalDate(Date.now()), []);

  /** What's being drawn now. In auto it starts as a guess and drops if the device struggles. */
  const level = useRef<Level>(
    progress.settings.picture === "auto" ? guessLevel() : progress.settings.picture,
  );

  const host = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const ring = useRef<SVGSVGElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const curtain = useRef<HTMLDivElement>(null);
  const view = useRef<CaveView | null>(null);
  const sounds = useRef<CaveSounds | null>(null);
  const controls = useRef<Controls | null>(null);
  const game = useRef<Game | null>(null);
  const pilot = useRef<Pilot | null>(null);
  const demoCave = useRef<Cave | null>(null);
  const captions = useRef<Caption[]>([]);
  const noteUntil = useRef(0);
  const flown = useRef(0);
  const spoken = useRef({ chirp: false, call: false });
  const live = useRef({ screen, progress, lesson, where });
  live.current = { screen, progress, lesson, where };

  useImmersiveStage(true);

  const say = useCallback((text: string, seconds = 6) => {
    setNote(text);
    noteUntil.current = performance.now() + seconds * 1000;
  }, []);

  const teach = useCallback((next: Lesson) => {
    live.current.lesson = next;
    setLesson(next);
  }, []);

  /** On to the first thing they haven't tried yet. */
  const learn = useCallback(() => {
    if (!live.current.lesson) return;
    const { chirp, call } = spoken.current;
    teach(chirp ? (call ? "find" : "call") : "chirp");
  }, [teach]);

  /** A cave flies itself behind the title, calling now and then. */
  const demo = useCallback(async () => {
    demoCave.current ??= makeCave(CAVES[0]);
    const g = new Game(demoCave.current);
    game.current = g;
    pilot.current = new Pilot(g);
    await view.current?.show(g);
  }, []);

  useEffect(() => {
    if (!host.current) return;
    const p = loadProgress();
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let v: CaveView;
    try {
      v = new CaveView(host.current, {
        aid: AIDS[p.settings.light],
        linger: LINGERS[p.settings.linger],
        calm,
        level: level.current,
      });
    } catch {
      setScreen({ at: "failed" });
      return;
    }
    v.onLevel = (l) => {
      level.current = l;
    };
    v.onBeat = (effort) => {
      if (live.current.screen.at === "flying") sounds.current?.beat(effort);
    };
    view.current = v;
    window.dispatchEvent(new CustomEvent("echolight-view", { detail: v }));
    const s = new CaveSounds();
    sounds.current = s;
    let dead = false;
    const ready = async () => {
      await v.load();
      if (dead) return;
      await demo();
      if (dead) return;
      setScreen({ at: "title" });
      // The deeper caves' creatures and the finer rock can come while you play.
      v.loadRest().catch((e) => console.warn("Echolight's later art failed to load", e));
    };
    ready().then(
      () => {},
      (e) => {
        console.warn("Echolight models failed to load", e);
        if (!dead) setScreen({ at: "failed" });
      },
    );
    return () => {
      dead = true;
      view.current = null;
      sounds.current = null;
      game.current = null;
      v.dispose();
      s.dispose();
    };
  }, [demo]);

  useEffect(() => {
    const { picture } = progress.settings;
    if (picture !== "auto") level.current = picture;
    view.current?.set({
      level: level.current,
      aid: AIDS[progress.settings.light],
      linger: LINGERS[progress.settings.linger],
      calm: matchMedia("(prefers-reduced-motion: reduce)").matches,
    });
  }, [progress.settings]);
  useEffect(() => sounds.current?.setOn(soundOn), [soundOn]);

  const keep = useCallback((next: Progress) => {
    live.current.progress = next;
    setProgress(next);
    saveProgress(next);
  }, []);

  const pause = useCallback(() => {
    if (live.current.screen.at === "flying") setScreen({ at: "paused" });
  }, []);

  /** A word where a sound came from, held inside the screen's edge. */
  const caption = useCallback((text: string, x: number, y: number) => {
    const box = words.current;
    if (!box || !live.current.progress.settings.captions) return;
    const now = performance.now();
    // Footsteps move: carry the word along instead of leaving a trail of them.
    const same = captions.current.find((c) => c.text === text);
    if (same) {
      Object.assign(same, { x, y, until: now + 1500 });
      return;
    }
    if (captions.current.length > 5) captions.current.shift()?.el.remove();
    const el = document.createElement("span");
    el.textContent = text;
    el.className =
      "absolute top-0 left-0 whitespace-nowrap rounded-[3px] bg-black/55 px-1.5 text-sm italic transition-opacity duration-500";
    box.append(el);
    captions.current.push({ el, x, y, text, until: now + 1500 });
  }, []);

  const finish = useCallback(
    (g: Game) => {
      const { where: at, progress: p } = live.current;
      const result = g.result();
      const marks = (old: Progress["caves"][string] | undefined) => better(old, result);
      if (at === "night") {
        const date = g.cave.id.slice("night-".length);
        keep({ ...p, nights: { ...p.nights, [date]: marks(p.nights[date]) } });
      } else {
        const { id } = CAVES[at];
        keep({ ...p, caves: { ...p.caves, [id]: marks(p.caves[id]) } });
      }
      return result;
    },
    [keep],
  );

  const onEvents = useCallback(
    (events: Event[], g: Game) => {
      const teaching = live.current.lesson;
      for (const e of events) {
        if (e.type === "sound") {
          const { kind, x, y } = e.sound;
          const text = SOUND_WORDS[kind];
          if (text) caption(text, x, y);
          if (kind === "chirp" || kind === "call") {
            spoken.current[kind] = true;
            if (teaching !== "fly" && teaching !== "home") learn();
          }
        } else if (e.type === "stirred") {
          caption(
            e.hunter.kind === "eel" ? "something turns in the water" : "something wakes",
            e.hunter.x,
            e.hunter.y,
          );
        } else if (e.type === "windUp") caption("it heard you", e.hunter.x, e.hunter.y);
        else if (e.type === "strike") caption("snap", e.hunter.x, e.hunter.y);
        else if (e.type === "giveUp") caption("it lost you", e.hunter.x, e.hunter.y);
        else if (e.type === "covered") caption("the drip hid you", e.hunter.x, e.hunter.y);
        else if (e.type === "stoneLoose") caption("crack", e.x, e.y);
        else if (e.type === "eat") {
          if (g.moths.filter((m) => m.eaten).length === 1 && live.current.where === 0) {
            say("Moths come to your voice. Each one gives you back a breath.", 5);
          }
        } else if (e.type === "breathless") say("Out of breath. Eat a moth, or wait a little.", 3);
        else if (e.type === "pupFound") {
          const left = g.pups.length - g.found;
          if (live.current.where === 0) teach("home");
          else if (left)
            say(left === 1 ? "One more pup to find." : `${left} more pups to find.`, 3);
          else {
            const out = g.cave.exit === g.cave.start ? "Back to the light." : "Up, to the moon.";
            say(`That's all of them. ${out} Chirp to keep them calm: a frightened pup peeps.`, 7);
          }
        } else if (e.type === "perch" && (e.saved || g.time > 1)) {
          say(e.saved ? "Safe perch. These pups can't be lost again." : "Safe perch.", 3);
        } else if (e.type === "caught")
          say(
            g.riding.length
              ? "Caught! You wriggle free, but your newest pup is lost again."
              : "Caught! You wriggle free, back to your last perch.",
            4,
          );
        else if (e.type === "needPups") {
          say(
            e.left === 1
              ? "One pup is still lost in there."
              : `${e.left} pups are still lost in there.`,
            4,
          );
        }
      }
    },
    [caption, learn, say, teach],
  );

  // The one loop. It draws behind every screen except a pause.
  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    let spare = 0;
    let shown = "";
    let ended = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const v = view.current;
      const g = game.current;
      const c = controls.current;
      const { at } = live.current.screen;
      if (!v || !g || at === "loading" || at === "failed" || at === "paused" || at === "digging")
        return;
      const mine = at === "flying" || at === "ending";
      const auto = mine ? null : pilot.current;
      spare += dt;
      while (spare >= DT) {
        spare -= DT;
        let input = c && at === "flying" ? c.steer : { x: 0, y: 0 };
        if (auto && g.status === "flying") {
          const go = auto.next();
          const slow = 0.62;
          if (go) input = { x: go.x * slow, y: go.y * slow };
          if (Math.floor(g.time / 2.6) !== Math.floor((g.time + DT) / 2.6)) g.voice("chirp");
        }
        const events = g.step(input);
        if (!events.length) continue;
        v.hear(events, g);
        if (!mine) continue;
        sounds.current?.hear(events, g);
        onEvents(events, g);
      }
      if (mine) sounds.current?.hear([], g);
      if (auto && g.status === "home") void demo();
      v.panel = mine ? 0 : 1;
      v.draw(g, dt);

      if (at === "flying") {
        flown.current += Math.hypot(g.bat.vx, g.bat.vy) * dt;
        if (live.current.lesson === "fly" && flown.current > 5) learn();
        const next = {
          found: g.found,
          pups: g.pups.length,
          breaths: g.breaths,
          eaten: g.moths.filter((m) => m.eaten).length,
          moths: g.moths.length,
        };
        const key = Object.values(next).join();
        if (key !== shown) {
          shown = key;
          setHud(next);
        }
        if (g.status === "home") {
          ended += dt;
          const end = live.current.where === LAST;
          if (ended > (end ? 0.4 : 1.1)) {
            ended = 0;
            const result = finish(g);
            if (end) {
              v.celebrate();
              sounds.current?.exodus();
              setScreen({ at: "ending" });
            } else setScreen({ at: "done", result });
          }
        } else ended = 0;
      } else if (at === "ending" && v.celebrated > 9) {
        setScreen({ at: "done", result: g.result() });
      }

      // The bits drawn over the cave.
      const calling = at === "flying" && c ? c.charge : 0;
      if (ring.current) {
        const p = v.project(g.bat.x, g.bat.y);
        ring.current.style.transform = `translate(${p.x - 40}px, ${p.y - 40}px)`;
        ring.current.style.opacity = calling > 0 ? "1" : "0";
        ring.current.style.setProperty("--full", String(163 * (1 - calling)));
        ring.current.style.setProperty("--thick", calling >= 1 ? "5" : "2.5");
      }
      if (knob.current) {
        const s = at === "flying" ? c?.stick : null;
        knob.current.style.opacity = s ? "1" : "0";
        if (s) {
          knob.current.style.transform = `translate(${s.x}px, ${s.y}px)`;
          const dot = knob.current.lastElementChild as HTMLElement;
          dot.style.transform = `translate(${s.dx}px, ${s.dy}px)`;
        }
      }
      if (curtain.current) curtain.current.style.opacity = g.status === "caught" ? "1" : "0";
      const box = words.current;
      if (box) {
        captions.current = captions.current.filter((w) => {
          if (now < w.until + 500) return true;
          w.el.remove();
          return false;
        });
        const taken: { x: number; y: number; w: number }[] = [];
        for (const w of captions.current) {
          const p = v.project(w.x, w.y);
          const half = w.el.offsetWidth / 2;
          const x = Math.max(8, Math.min(box.clientWidth - half * 2 - 8, p.x - half));
          let y = Math.max(64, Math.min(box.clientHeight - 90, p.y - 44));
          const wide = half * 2;
          while (taken.some((t) => Math.abs(t.y - y) < 24 && x < t.x + t.w && t.x < x + wide)) {
            y += 24;
          }
          taken.push({ x, y, w: wide });
          w.el.style.transform = `translate(${x}px, ${y}px)`;
          w.el.style.opacity = now > w.until ? "0" : "1";
        }
      }
      if (noteUntil.current && now > noteUntil.current) {
        noteUntil.current = 0;
        setNote("");
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [demo, finish, learn, onEvents]);

  useEffect(() => {
    if (!host.current?.parentElement) return;
    const c = new Controls(host.current.parentElement, (kind) => game.current?.voice(kind), pause);
    controls.current = c;
    return () => {
      controls.current = null;
      c.dispose();
    };
  }, [pause]);

  useEffect(() => {
    const c = controls.current;
    if (c) {
      c.enabled = screen.at === "flying";
      if (screen.at !== "flying") c.release();
    }
    if (screen.at === "paused") sounds.current?.pause();
    else sounds.current?.resume();
  }, [screen.at]);

  useEffect(() => {
    const away = () => {
      if (!document.hidden) return;
      sounds.current?.pause();
      pause();
    };
    const back = () => {
      if (!document.hidden && live.current.screen.at !== "paused") sounds.current?.resume();
    };
    document.addEventListener("visibilitychange", away);
    document.addEventListener("visibilitychange", back);
    return () => {
      document.removeEventListener("visibilitychange", away);
      document.removeEventListener("visibilitychange", back);
    };
  }, [pause]);

  const begin = useCallback(
    async (cave: Cave, at: Where) => {
      const g = new Game(cave);
      setScreen({ at: "digging" });
      try {
        // Building the rock takes a moment. Someone may have left meanwhile.
        if (!(await view.current?.show(g))) return;
      } catch (e) {
        console.warn("Echolight couldn't build the cave", e);
        setScreen({ at: "failed" });
        return;
      }
      game.current = g;
      pilot.current = null;
      for (const c of captions.current) c.el.remove();
      captions.current = [];
      live.current.where = at;
      setWhere(at);
      flown.current = 0;
      spoken.current = { chirp: false, call: false };
      setNote("");
      noteUntil.current = 0;
      teach(at === 0 && !live.current.progress.caves[cave.id] ? "fly" : null);
      if (at !== 0 && cave.hint) say(cave.hint, 9);
      if (at === "night") say(`${cave.pups.length} pups are lost in here tonight.`, 6);
      setScreen({ at: "flying" });
      countPlay("echolight");
      // Browser checks can watch the flight from here. Nothing on the page listens.
      window.dispatchEvent(new CustomEvent("echolight", { detail: g }));
      host.current?.parentElement?.focus({ preventScroll: true });
    },
    [say, teach],
  );

  const start = useCallback(
    (at: Where) => {
      sounds.current?.unlock();
      sounds.current?.setOn(soundOn);
      setCopied(false);
      if (at !== "night") {
        void begin(makeCave(CAVES[at]), at);
        return;
      }
      setScreen({ at: "digging" });
      // Let the message appear: finding a fair cave takes a moment.
      setTimeout(() => void begin(nightCave(tonight), at), 60);
    },
    [begin, soundOn, tonight],
  );

  const leave = useCallback(() => {
    void demo();
    setNote("");
    setLesson(null);
    setScreen({ at: "title" });
  }, [demo]);

  const { settings } = progress;
  const done = CAVES.filter((c) => progress.caves[c.id]).length;
  const next = Math.min(done, LAST);
  const marks = CAVES.reduce((n, c) => n + marksIn(progress.caves[c.id]), 0);
  const nights = streak(progress, tonight);
  const night = nightNumber(tonight);
  const at = screen.at;
  const playing = at === "flying" || at === "ending";

  const lessons: Record<Exclude<Lesson, null>, string> = {
    fly: touch ? "Drag anywhere to fly" : "Fly with the arrow keys or WASD, or drag",
    chirp: touch ? "Tap to chirp" : "Tap the space bar to chirp",
    call: touch
      ? "Press and hold, then let go: a loud call"
      : "Hold the space bar, then let go: a loud call",
    find: "Follow the peeping. A pup is lost down there",
    home: "Got you, little one. Back up to the light",
  };
  const message = at === "flying" ? note || (lesson ? lessons[lesson] : "") : "";

  const share = async (r: Result) => {
    const text = [
      `Echolight, night ${night}`,
      `${r.pups} pups home on ${r.calls} loud ${r.calls === 1 ? "call" : "calls"}`,
      MARKS.map((m) => `${r.marks[m.id] ? "●" : "○"} ${m.name}`).join("  "),
      `${location.origin}/echolight`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const options = (
    <div className="space-y-3 border-t border-line pt-4">
      <Choice
        label="Echoes last"
        names={["Normal", "Longer", "Longest"]}
        value={settings.linger}
        onPick={(linger) => keep({ ...progress, settings: { ...settings, linger } })}
      />
      <Choice
        label="Light in the cave"
        names={["None", "A little", "More"]}
        value={settings.light}
        onPick={(light) => keep({ ...progress, settings: { ...settings, light } })}
      />
      <Choice
        label="Sounds in words"
        names={["Off", "On"]}
        value={settings.captions ? 1 : 0}
        onPick={(n) => keep({ ...progress, settings: { ...settings, captions: n === 1 } })}
      />
      <Choice
        label="Picture"
        names={["Auto", "Low", "Medium", "High"]}
        value={settings.picture === "auto" ? 0 : LEVELS.indexOf(settings.picture) + 1}
        onPick={(n) =>
          keep({ ...progress, settings: { ...settings, picture: n ? LEVELS[n - 1] : "auto" } })
        }
      />
      <Choice
        label="Sound"
        names={["Off", "On"]}
        value={soundOn ? 1 : 0}
        onPick={(n) => setSoundOn(n === 1)}
      />
    </div>
  );

  let panel: ReactNode = null;
  if (at === "title") {
    panel = (
      <Panel label="Echolight">
        <p className="font-heading text-2xl leading-snug">
          {done > LAST
            ? "The colony is home. A new cave opens every night."
            : "Bring the lost pups home."}
        </p>
        <button
          type="button"
          className={`${button("main")} w-full`}
          onClick={() => start(done > LAST ? "night" : next)}
        >
          {done > LAST
            ? `Fly tonight's cave`
            : done
              ? `Cave ${next + 1}: ${CAVES[next].name}`
              : "Fly"}
        </button>
        <div className="flex flex-wrap gap-2">
          {done > 0 && (
            <button
              type="button"
              className={button("quiet")}
              onClick={() => setScreen({ at: "caves" })}
            >
              All caves
            </button>
          )}
          {done > 2 && done <= LAST && (
            <button type="button" className={button("quiet")} onClick={() => start("night")}>
              Tonight's cave
            </button>
          )}
          <button
            type="button"
            className={button("quiet")}
            onClick={() => setScreen({ at: "settings" })}
          >
            Settings
          </button>
        </div>
        {done > 2 && (
          <p className="text-sm text-muted">
            {marks} of {CAVES.length * 3} marks.{" "}
            {progress.nights[tonight]
              ? `Tonight's cave is done${nights > 1 ? `, ${nights} nights in a row` : ""}.`
              : "There's a new cave every night."}
          </p>
        )}
      </Panel>
    );
  } else if (at === "settings") {
    panel = (
      <Panel label="Settings">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-2xl">Settings</h2>
          <button
            type="button"
            className={button("quiet")}
            onClick={() => setScreen({ at: "title" })}
          >
            Back
          </button>
        </div>
        {options}
      </Panel>
    );
  } else if (at === "caves") {
    panel = (
      <Panel label="All caves">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-2xl">Caves</h2>
          <button
            type="button"
            className={button("quiet")}
            onClick={() => setScreen({ at: "title" })}
          >
            Back
          </button>
        </div>
        <ol className="border-t border-line">
          {CAVES.map((c, i) => {
            const best = progress.caves[c.id];
            return (
              <li key={c.id} className="border-b border-line">
                <button
                  type="button"
                  disabled={i > done}
                  onClick={() => start(i)}
                  className="flex min-h-11 w-full items-center gap-3 px-1 py-2 text-left hover:bg-surface-2 disabled:text-muted disabled:hover:bg-transparent"
                >
                  <span className="w-5 text-right tabular-nums text-muted">{i + 1}</span>
                  <span className="flex-1">{i > done ? "Still dark" : c.name}</span>
                  {best && (
                    <span className="flex gap-1.5">
                      {MARKS.map(({ id, name, Icon }) => (
                        <span
                          key={id}
                          title={name}
                          className={best[id] ? "text-accent" : "text-muted opacity-35"}
                        >
                          <Icon />
                          <span className="sr-only">{`${name}: ${best[id] ? "yes" : "not yet"}`}</span>
                        </span>
                      ))}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
      </Panel>
    );
  } else if (at === "paused") {
    panel = (
      <Panel label="Paused">
        <h2 className="text-2xl">Hanging still</h2>
        <button
          type="button"
          className={`${button("main")} w-full`}
          onClick={() => {
            sounds.current?.unlock();
            setScreen({ at: "flying" });
            host.current?.parentElement?.focus({ preventScroll: true });
          }}
        >
          Fly on
        </button>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button("quiet")} onClick={() => start(where)}>
            Start this cave again
          </button>
          <button type="button" className={button("quiet")} onClick={leave}>
            Leave the cave
          </button>
          {stage.full && (
            <button type="button" className={button("quiet")} onClick={stage.exit}>
              Exit full screen
            </button>
          )}
        </div>
        <dl className="space-y-1 text-sm text-muted">
          <Help keys={touch ? "Drag" : "Arrows, WASD, drag"}>fly</Help>
          <Help keys={touch ? "Tap" : "Space, click"}>chirp: a small light</Help>
          <Help keys="Hold, let go">loud call: a big light, one breath</Help>
        </dl>
        {options}
      </Panel>
    );
  } else if (at === "done") {
    const { result: r } = screen;
    const end = where === LAST;
    panel = (
      <Panel label="Home">
        <h2 className="text-2xl leading-snug">
          {end
            ? "So that is what the moon looks like."
            : r.pups === 1
              ? "One pup home"
              : `${r.pups} pups home`}
        </h2>
        {end && (
          <p className="text-muted">
            Every pup is out, and the whole colony with them. You found them all with your voice.
          </p>
        )}
        <ul className="border-t border-line">
          {MARKS.map(({ id, name, how, Icon }) => (
            <li key={id} className="flex items-center gap-3 border-b border-line py-2">
              <span className={r.marks[id] ? "text-accent" : "text-muted opacity-40"}>
                <Icon size={26} />
              </span>
              <span className="flex-1">
                <span className={r.marks[id] ? "font-semibold" : "text-muted"}>{name}</span>
                <span className="block text-sm text-muted">
                  {how(r, game.current?.cave.par ?? 0)}
                </span>
              </span>
              <span className="text-sm">{r.marks[id] ? "Yes" : "Not yet"}</span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted">
          {clock(r.seconds)} in the dark, {r.chirps} {r.chirps === 1 ? "chirp" : "chirps"},{" "}
          {r.calls} loud {r.calls === 1 ? "call" : "calls"}.
          {end && ` ${marks} of ${CAVES.length * 3} marks in all.`}
        </p>
        {where === "night" ? (
          <button type="button" className={`${button("main")} w-full`} onClick={() => share(r)}>
            {copied ? "Copied" : "Copy tonight's result"}
          </button>
        ) : (
          <button
            type="button"
            className={`${button("main")} w-full`}
            onClick={() => start(end ? "night" : where + 1)}
          >
            {end ? "Fly tonight's cave" : `Next: ${CAVES[where + 1].name}`}
          </button>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button("quiet")} onClick={() => start(where)}>
            Fly it again
          </button>
          <button type="button" className={button("quiet")} onClick={leave}>
            Leave the cave
          </button>
        </div>
      </Panel>
    );
  }

  return (
    <div
      // biome-ignore lint/a11y/noNoninteractiveTabindex: the flight takes the arrow keys and space
      tabIndex={0}
      role="application"
      aria-label="The cave. Arrow keys fly, space chirps, hold space for a loud call, P pauses."
      onClickCapture={(e) => {
        if ((e.target as HTMLElement).closest("button")) {
          sounds.current?.unlock();
          sounds.current?.tap();
        }
      }}
      className={`relative w-full select-none overflow-hidden bg-black text-[#f2e6d0] outline-none! [-webkit-touch-callout:none] focus-visible:ring-1 focus-visible:ring-[#f2e6d0]/45 ${
        stage.full ? "h-full min-h-0 flex-1" : "h-[74vh] min-h-[500px] rounded-md"
      } ${at === "flying" ? "touch-none" : ""}`}
    >
      <div ref={host} className="absolute inset-0" />
      <div
        ref={words}
        aria-hidden
        className="pointer-events-none absolute inset-0 overflow-hidden"
      />
      <div
        ref={curtain}
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-black opacity-0 transition-opacity duration-700"
      />

      {playing && (
        <>
          <svg
            ref={ring}
            aria-hidden
            width="80"
            height="80"
            viewBox="0 0 80 80"
            className="pointer-events-none absolute top-0 left-0 opacity-0"
          >
            <circle
              cx="40"
              cy="40"
              r="26"
              fill="none"
              stroke="#ffe0b0"
              strokeLinecap="round"
              strokeDasharray="163"
              transform="rotate(-90 40 40)"
              style={{ strokeDashoffset: "var(--full)", strokeWidth: "var(--thick)" }}
            />
          </svg>
          <div
            ref={knob}
            aria-hidden
            className="pointer-events-none absolute top-0 left-0 opacity-0"
          >
            <span className="absolute -top-[42px] -left-[42px] size-[84px] rounded-full border border-[#f2e6d0]/30" />
            <span className="absolute -top-4 -left-4 size-8 rounded-full bg-[#f2e6d0]/30" />
          </div>
        </>
      )}

      {at === "flying" && (
        <>
          <div
            className="pointer-events-none absolute top-0 left-0 space-y-1.5 p-3"
            style={{
              paddingTop: "max(0.75rem, env(safe-area-inset-top, 0px))",
              paddingLeft: "max(0.75rem, env(safe-area-inset-left, 0px))",
            }}
          >
            <Row label={`${hud.found} of ${hud.pups} pups found`}>
              {[1, 2, 3, 4].slice(0, hud.pups).map((n) => (
                <PupMark key={n} on={n <= hud.found} />
              ))}
            </Row>
            <Row label={`${hud.breaths} of 3 breaths for loud calls`}>
              {[0, 1, 2].map((i) => (
                <BreathMark key={i} on={i < hud.breaths} />
              ))}
            </Row>
            <Row label={`${hud.eaten} of ${hud.moths} moths eaten`}>
              <MothMark size={22} />
              <span className="text-sm tabular-nums">
                {hud.eaten}/{hud.moths}
              </span>
            </Row>
          </div>
          <button
            type="button"
            onClick={pause}
            aria-label="Pause"
            className="absolute top-0 right-0 m-2 flex size-11 items-center justify-center rounded-[5px] bg-black/45 hover:bg-white/15"
            style={{ marginTop: "max(0.5rem, env(safe-area-inset-top, 0px))" }}
          >
            <svg aria-hidden width="18" height="18" viewBox="0 0 18 18" fill="currentColor">
              <path d="M3 2h4v14H3zM11 2h4v14h-4z" />
            </svg>
          </button>
        </>
      )}

      <p
        aria-live="polite"
        className={`pointer-events-none absolute inset-x-0 mx-auto w-fit max-w-[min(34rem,calc(100%-1.5rem))] rounded-[5px] text-center text-base sm:text-lg ${
          message ? "bg-black/70 px-4 py-2" : ""
        }`}
        style={{ bottom: "max(1.25rem, env(safe-area-inset-bottom, 0px))" }}
      >
        {message}
      </p>

      {(at === "loading" || at === "digging") && (
        <p className="absolute inset-0 flex items-center justify-center bg-black">
          {at === "loading" ? "Hanging in the dark" : "Feeling the way in"}
        </p>
      )}
      {at === "failed" && (
        <p className="absolute inset-0 flex items-center justify-center p-6 text-center">
          This cave needs WebGL to be drawn, and your browser couldn't start it. Try another
          browser, or reload the page.
        </p>
      )}
      {panel}
    </div>
  );
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function Panel({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section
      aria-label={label}
      className="absolute inset-x-0 bottom-0 max-h-full space-y-4 overflow-y-auto overscroll-contain bg-bg/95 p-4 text-fg select-text sm:inset-y-0 sm:right-auto sm:left-0 sm:w-80 sm:p-6"
      style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom, 0px))" }}
    >
      {children}
    </section>
  );
}

function Choice<T extends number>({
  label,
  names,
  value,
  onPick,
}: {
  label: string;
  names: string[];
  value: T;
  onPick: (value: T) => void;
}) {
  return (
    <fieldset className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <legend className={`${lobbyUi.label} float-left mr-auto`}>{label}</legend>
      <span className="flex gap-1">
        {names.map((name, i) => (
          <button
            key={name}
            type="button"
            aria-pressed={value === i}
            className={`${lobbyUi.chip(value === i)} px-2.5!`}
            onClick={() => onPick(i as T)}
          >
            {name}
          </button>
        ))}
      </span>
    </fieldset>
  );
}

function Help({ keys, children }: { keys: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <dt className="w-28 shrink-0 font-semibold text-fg">{keys}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="img" aria-label={label} className="flex h-6 items-center gap-1">
      {children}
    </div>
  );
}
