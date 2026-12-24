"use client";

import {
  BELL_COUNT,
  dailyDone,
  dailyPlan,
  dayNumber,
  FLIGHTS,
  type FlightPlan,
  finished,
  Game,
  type Input,
  type News,
  nepalDay,
  openPlan,
  packGreen,
  type Save,
  STEP,
  worldFor,
} from "@khelghar/skyherd";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useGameStage, useImmersiveStage } from "@/components/game-stage";
import { lobbyUi } from "@/components/lobby/ui";
import { useTheme } from "@/components/theme/theme-provider";
import { countPlay } from "@/lib/count-play";
import { Controls } from "./controls";
import { BellMark, DoneMark, FlockMark, SwiftMark, WingMark } from "./marks";
import { keepSave, keepSettings, loadSave, loadSettings, type Settings } from "./progress";
import { guessLevel, LEVELS, type Level } from "./quality";
import { SkySounds } from "./sounds";
import { ENDING, Stage } from "./stage";

type At =
  | "loading"
  | "failed"
  | "title"
  | "flights"
  | "settings"
  | "flying"
  | "paused"
  | "won"
  | "done"
  | "ending"
  | "credits";

interface Result {
  id: string;
  name: string;
  end: string;
  time: number;
  par: number;
  whole: boolean;
  swift: boolean;
  lost: number;
  day: string | null;
}

/** What is said over the last flight, and when. */
const LINES: [number, string][] = [
  [1.5, "They say the clouds left because nobody was minding them."],
  [9, "Farrow Steps put its rice in on the third day."],
  [16, "The pines came up through the black, thick as grass."],
  [23, "Orchard Town sent apples. There were too many to carry."],
  [30, "The Salt Pan is a lake again, and it wants a new name."],
  [37, "The river goes over the edge now, back to the clouds it came from."],
];

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** The quiet flight behind the title: round and round, low, over the last place she woke. */
function titlePlan(done: number): FlightPlan {
  const base = FLIGHTS[Math.max(0, Math.min(FLIGHTS.length - 1, done - 1))];
  const g = base.goals[base.goals.length - 1];
  const at = "at" in g ? g.at : { x: 1010, z: 420 };
  return {
    ...base,
    id: "title",
    hour: done >= FLIGHTS.length ? "gold" : done ? "morning" : "dawn",
    start: { x: at.x + 130, z: at.z, yaw: Math.PI, up: 46 },
    clouds: [
      { kind: "fleece", x: at.x, z: at.z + 10, water: 3.8, leads: true },
      { kind: "lamb", x: at.x + 34, z: at.z - 16, water: 1.5 },
      { kind: "lamb", x: at.x - 30, z: at.z - 22, water: 1.4 },
    ],
    goals: [],
    fires: [],
    ships: [],
    rods: [],
    warm: [],
    hunger: undefined,
    dust: undefined,
  };
}

function circle(g: Game): Input {
  const c = g.clouds[0] ?? g.plan.start;
  const b = g.bird;
  const dx = b.x - c.x;
  const dz = b.z - c.z;
  const a = Math.atan2(dz, dx) + 0.55;
  const to = Math.atan2(c.x + Math.cos(a) * 118 - b.x, -(c.z + Math.sin(a) * 118 - b.z)) - b.yaw;
  const off = to - Math.round(to / 6.2832) * 6.2832;
  const y = g.floor(b.x, b.z) + 44;
  return {
    x: Math.max(-0.6, Math.min(0.6, off * 1.4)),
    y: Math.max(-0.3, Math.min(0.35, (y - b.y) / 40)),
    beat: false,
    clap: false,
  };
}

const spot = { x: 0, y: 0, behind: false };

export function SkyherdGame() {
  const { soundOn, setSoundOn } = useTheme();
  const full = useGameStage();
  const [save, setSave] = useState<Save>(loadSave);
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [level, setLevel] = useState<Level>(() => {
    const q = loadSettings().quality;
    return q === "auto" ? guessLevel() : q;
  });
  const [at, setAt] = useState<At>("loading");
  const [loaded, setLoaded] = useState(0);
  const [goal, setGoal] = useState({ ask: "", got: 0, need: 1, unit: "" });
  const [note, setNote] = useState("");
  const [head, setHead] = useState<{ name: string; line: string } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [line, setLine] = useState("");
  const [copied, setCopied] = useState(false);
  const [touch] = useState(() => matchMedia("(pointer: coarse)").matches);
  const today = useMemo(() => nepalDay(Date.now()), []);

  const host = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const arrows = useRef<HTMLDivElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const wing = useRef<HTMLButtonElement>(null);
  const stage = useRef<Stage | null>(null);
  const sounds = useRef<SkySounds | null>(null);
  const controls = useRef<Controls | null>(null);
  const game = useRef<Game | null>(null);
  const back = useRef<At>("title");
  const noteTill = useRef(0);
  const headTill = useRef(0);
  const tries = useRef(0);
  const told = useRef(new Set<string>());
  const live = useRef({ at, save, settings, level });
  live.current = { at, save, settings, level };

  useImmersiveStage(true);

  const go = useCallback((next: At) => {
    live.current.at = next;
    setAt(next);
  }, []);

  const keep = useCallback((s: Save) => {
    live.current.save = s;
    setSave(s);
    keepSave(s);
  }, []);

  const say = useCallback((text: string, seconds = 5) => {
    setNote(text);
    noteTill.current = performance.now() + seconds * 1000;
  }, []);

  /** Said once in a visit, the first time it is any use. */
  const once = useCallback(
    (key: string, text: string, seconds = 6) => {
      if (told.current.has(key)) return;
      told.current.add(key);
      say(text, seconds);
    },
    [say],
  );

  const demo = useCallback(() => {
    const s = stage.current;
    if (!s) return;
    const plan = titlePlan(live.current.save.done);
    const w = worldFor(plan, live.current.save);
    const g = new Game(s.valley, plan, w);
    game.current = g;
    s.show(g, live.current.save);
    s.film("title");
  }, []);

  // The stage is built once for each picture level.
  useEffect(() => {
    if (!host.current) return;
    setLoaded(0);
    go("loading");
    let s: Stage;
    try {
      s = new Stage(host.current, level, live.current.settings.calm);
    } catch {
      go("failed");
      return;
    }
    stage.current = s;
    let dead = false;
    s.onBeat = (hard) => {
      const now = live.current.at;
      if (now === "flying" || now === "won") sounds.current?.beat(hard);
    };
    s.load(setLoaded, () => {}).then(
      () => {
        if (dead) return;
        demo();
        go(back.current === "settings" ? "settings" : "title");
        back.current = "title";
      },
      (e) => {
        console.warn("Skyherd failed to load", e);
        if (!dead) go("failed");
      },
    );
    // Browser checks can look at the picture's cost from here. Nothing on the page listens.
    window.dispatchEvent(new CustomEvent("skyherd-stage", { detail: s }));
    return () => {
      dead = true;
      stage.current = null;
      game.current = null;
      s.dispose();
    };
  }, [level, demo, go]);

  useEffect(() => {
    const s = new SkySounds();
    sounds.current = s;
    return () => {
      sounds.current = null;
      s.dispose();
    };
  }, []);
  useEffect(() => sounds.current?.setOn(soundOn), [soundOn]);
  useEffect(() => stage.current?.setCalm(settings.calm), [settings.calm]);

  const change = useCallback((next: Settings) => {
    setSettings(next);
    keepSettings(next);
    live.current.settings = next;
    if (controls.current) controls.current.flip = next.flip;
  }, []);

  const pause = useCallback(() => {
    if (live.current.at === "flying") go("paused");
  }, [go]);

  const begin = useCallback(
    (plan: FlightPlan, again = false) => {
      const s = stage.current;
      if (!s) return;
      sounds.current?.unlock();
      if (!again) tries.current = 0;
      const { save: kept, settings: how, level: now } = live.current;
      if (s.tooSlow && how.quality === "auto" && now !== "low") {
        // Even small pictures were slow last time: build a plainer valley.
        setLevel(LEVELS[LEVELS.indexOf(now) - 1]);
        return;
      }
      const g = new Game(s.valley, plan, { ...worldFor(plan, kept), tries: tries.current });
      for (const b of kept.bells) g.bells.add(b);
      game.current = g;
      s.show(g, kept);
      s.film("follow");
      setResult(null);
      setCopied(false);
      setLine("");
      setNote("");
      noteTill.current = 0;
      setHead(again ? null : { name: plan.name, line: plan.line });
      headTill.current = performance.now() + 5500;
      if (controls.current) controls.current.used = { steer: 0, beat: 0, clap: 0 };
      go("flying");
      countPlay("skyherd");
      window.dispatchEvent(new CustomEvent("skyherd", { detail: g }));
      root.current?.focus({ preventScroll: true });
    },
    [go],
  );

  const leave = useCallback(() => {
    demo();
    setNote("");
    setHead(null);
    go("title");
  }, [demo, go]);

  const finish = useCallback(
    (g: Game) => {
      const { plan } = g;
      const s = live.current.save;
      const whole = g.lost === 0;
      const swift = g.time <= plan.par;
      const day = plan.id === "daily" ? today : null;
      let next: Save;
      if (day) next = dailyDone(s, day, Math.round(g.time));
      else next = finished(s, plan.id, Math.round(g.time), whole, swift);
      // Her own rain stays where it fell. A flight flown again starts from an older valley.
      const n = FLIGHTS.findIndex((f) => f.id === plan.id);
      if (day || n >= s.done) next = { ...next, green: packGreen(g.green) };
      setResult({
        id: plan.id,
        name: plan.name,
        end: plan.end,
        time: g.time,
        par: plan.par,
        whole,
        swift,
        lost: g.lost,
        day,
      });
      keep(next);
    },
    [keep, today],
  );

  const onNews = useCallback(
    (news: readonly News[], g: Game) => {
      for (const n of news) {
        if (n.type === "bell") {
          const s = live.current.save;
          if (!s.bells.includes(n.index)) keep({ ...s, bells: [...s.bells, n.index] });
          say(`An old shepherd's bell. ${g.bells.size} of ${BELL_COUNT} found.`, 5);
        } else if (n.type === "strays")
          say(n.count > 1 ? "More clouds are drifting in." : "Another cloud is drifting in.", 4);
        else if (n.type === "ship") {
          if (n.what === "aim") say("They're swinging a net!", 2.2);
          else if (n.what === "net") say("They have one! Fly through the rope to cut it.", 5);
          else if (n.what === "cut") say("Cut! That one is free.", 2.5);
          else if (n.what === "stolen") say("They got away with that one.", 4);
          else if (n.what === "away") say("That ship has had enough.", 3);
        } else if (n.type === "snag")
          once("snag", "It's caught on the hill and losing its rain. Lift it from below.");
        else if (n.type === "merge")
          once(
            "merge",
            "Pressed together, two clouds become one. Clap inside a big one to split it.",
            7,
          );
        else if (n.type === "bolt" && n.hit === "bird")
          say("Thunder bites. Stay outside it while it glows.", 4);
        else if (n.type === "bolt" && n.hit === "ground")
          once("miss", "Too far from a mast. Push it over one first.", 4);
        else if (n.type === "wind") {
          if (n.what === "wake") say("It's awake, and it's hungry.", 4);
          else if (n.what === "gulp")
            say("It swallowed one. Rain on it and it will cough them up.", 4);
          else if (n.what === "cough") say("It's coughing them up. Again!", 4);
        } else if (n.type === "dry") {
          if (g.lost && !g.over)
            once("lost", "A cloud that empties in the wrong place is lost.", 5);
        } else if (n.type === "goal" && !g.over) {
          sayGoal.current = 0;
        } else if (n.type === "lost") {
          tries.current++;
          say("The wood is gone. Again, before the wind gets up.", 3);
        }
      }
    },
    [keep, once, say],
  );
  const sayGoal = useRef(0);

  // The one loop. It draws behind every screen but a pause.
  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    let spare = 0;
    let shown = "";
    let marks: HTMLElement[] = [];
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const raw = (now - last) / 1000;
      const dt = Math.min(0.1, raw);
      last = now;
      const s = stage.current;
      const g = game.current;
      const c = controls.current;
      const { at: where } = live.current;
      if (!s || !g || where === "loading" || where === "failed" || where === "paused") return;
      const mine = where === "flying" || where === "won";
      if (where !== "ending" && where !== "credits") {
        spare += dt;
        while (spare >= STEP) {
          spare -= STEP;
          g.step(mine && c ? (where === "flying" ? c.read(STEP) : circleHome(g)) : circle(g));
          if (!g.news.length) continue;
          s.hear(g.news);
          if (!mine) continue;
          sounds.current?.hear(g.news, g);
          onNews(g.news, g);
        }
      } else {
        g.waves.length = 0;
        s.valley && g.river < 4096 && (g.river = 4096);
      }
      s.draw(spare / STEP, dt);
      const hum =
        where === "title" || where === "flights" || where === "settings"
          ? 0.35
          : where === "ending" || where === "credits"
            ? 0.9
            : 0;
      sounds.current?.mix(g, !mine, hum, dt);

      if (where === "ending") {
        endT.current += dt;
        let text = "";
        for (const [t, l] of LINES) if (endT.current > t && endT.current < t + 6.2) text = l;
        if (text !== shown) {
          shown = text;
          setLine(text);
        }
        if (veil.current)
          veil.current.style.opacity = String(
            Math.max(0, 1 - endT.current / 1.6, (endT.current - ENDING + 2) / 2),
          );
        if (endT.current > ENDING) {
          keep({ ...live.current.save, ended: true });
          go("credits");
        }
        return;
      }
      if (veil.current && where !== "credits") veil.current.style.opacity = "0";

      if (where === "flying") {
        if (g.over === "won" && g.after > 1.2) {
          finish(g);
          s.film("won");
          setNote("");
          go("won");
        } else if (g.over === "lost" && g.after > 1.6) {
          begin(g.plan, true);
          return;
        }
        const t = g.target;
        const frac = t ? Math.min(1, g.got / Math.max(0.01, g.need)) : 0;
        const whole = t?.kind === "rain" || t?.kind === "hunger";
        const key = `${g.goal}|${whole ? Math.round(frac * 40) : g.got}|${g.need}`;
        if (key !== shown) {
          shown = key;
          setGoal(
            t
              ? {
                  ask: t.ask,
                  got: whole ? Math.round(frac * 100) : g.got,
                  need: whole ? 100 : g.need,
                  unit:
                    t.kind === "rain"
                      ? t.snow
                        ? "snow"
                        : "rain"
                      : t.kind === "gather"
                        ? "clouds"
                        : t.kind === "strike"
                          ? "masts lit"
                          : t.kind === "fires"
                            ? "fires out"
                            : "blown out",
                }
              : { ask: "", got: 0, need: 1, unit: "" },
          );
        }
        teach(g, c, dt);
      } else if (where === "won" && g.after > (g.plan.id === "river-home" ? 9 : 6.2)) {
        if (g.plan.id === "river-home" && !live.current.save.ended) {
          endT.current = 0;
          shown = "";
          s.film("ending");
          go("ending");
        } else go("done");
      }

      // Drawn over the sky: the stick, and arrows to what is out of sight.
      if (knob.current) {
        const k = where === "flying" ? c?.stick : null;
        knob.current.style.opacity = k ? "1" : "0";
        if (k) {
          knob.current.style.transform = `translate(${k.x}px, ${k.y}px)`;
          const dot = knob.current.lastElementChild as HTMLElement;
          dot.style.transform = `translate(${k.dx}px, ${k.dy}px)`;
          dot.dataset.hard = String(k.hard);
        }
      }
      const box = arrows.current;
      if (box) {
        if (!marks.length || !marks[0].isConnected) marks = [...box.children] as HTMLElement[];
        const w = box.clientWidth;
        const h = box.clientHeight;
        let i = 0;
        const point = (x: number, y: number, z: number, kind: string, always: boolean) => {
          const el = marks[i];
          if (!el) return;
          s.project(x, y, z, spot);
          const pad = 30;
          const top = 92;
          const low = 64;
          let px = spot.x;
          let py = spot.y;
          const off = spot.behind || px < pad || px > w - pad || py < top || py > h - low;
          if (!off && !always) return;
          let turn = 0;
          if (off) {
            let dx = px - w / 2;
            let dy = py - h / 2;
            if (spot.behind) {
              dx = -dx;
              dy = Math.abs(dy) + h * 0.2;
            }
            const k = Math.min(
              (w / 2 - pad) / Math.max(1, Math.abs(dx)),
              (h / 2 - (dy < 0 ? top : low)) / Math.max(1, Math.abs(dy)),
            );
            px = w / 2 + dx * k;
            py = h / 2 + dy * k;
            turn = Math.atan2(dy, dx);
          }
          i++;
          el.dataset.kind = kind;
          el.dataset.off = String(off);
          el.style.opacity = "1";
          el.style.transform = `translate(${px}px, ${py}px)`;
          (el.firstElementChild as HTMLElement).style.transform = `rotate(${turn}rad)`;
          const far = Math.round(Math.hypot(x - g.bird.x, z - g.bird.z) / 10) * 10;
          const text = kind === "goal" ? `${far} m` : "";
          const label = el.lastElementChild as HTMLElement;
          if (label.textContent !== text) label.textContent = text;
        };
        if (where === "flying" && !g.over) {
          const t = g.target;
          if (t && "at" in t) point(t.at.x, g.floor(t.at.x, t.at.z) + 60, t.at.z, "goal", true);
          else if (t?.kind === "strike") {
            const r = g.rods.filter((q) => !q.lit).sort((a, b) => near(a, g) - near(b, g))[0];
            if (r) point(r.x, r.y + 6, r.z, "goal", true);
          } else if (t?.kind === "fires") {
            const f = g.fires.filter((q) => q.heat > 0).sort((a, b) => near(a, g) - near(b, g))[0];
            if (f) point(f.x, f.y + 26, f.z, "goal", true);
          } else if (t?.kind === "hunger" && g.hunger)
            point(g.hunger.x, 330, g.hunger.z, "danger", true);
          for (const r of g.ships)
            if (r.mood === "tow" || r.mood === "aim") point(r.x, r.y, r.z, "danger", true);
          for (const q of g.clouds)
            if (!q.swallowed && near(q, g) < 900) point(q.x, q.y, q.z, "cloud", false);
        }
        for (; i < marks.length; i++) marks[i].style.opacity = "0";
      }
      if (noteTill.current && now > noteTill.current) {
        noteTill.current = 0;
        setNote("");
      }
      if (headTill.current && now > headTill.current) {
        headTill.current = 0;
        setHead(null);
      }
    };

    /** One small lesson at a time, when it is of use. */
    let idle = 0;
    const teach = (g: Game, c: Controls | null, dt: number) => {
      if (!c || g.over || headTill.current) return;
      if (g.plan.id === "first-light") {
        if (c.used.steer < 0.6) {
          once(
            "steer",
            touch ? "Drag anywhere to fly." : "Fly with the arrow keys or WASD, or drag the mouse.",
            9,
          );
          return;
        }
        const t = g.target;
        const in_ =
          t?.kind === "rain"
            ? g.clouds.filter((q) => Math.hypot(q.x - t.at.x, q.z - t.at.z) < t.r)
            : [];
        if (in_.length)
          once("through", "They're over it. Fly straight through one to make it pour.", 7);
        else once("behind", "Clouds run from your wings. Get behind them and push.", 7);
      } else if (g.plan.id === "old-grey") {
        idle += dt;
        if (idle > 9 && c.used.beat < 0.5)
          once(
            "beat",
            touch
              ? "Push the stick right out, or hold the wing, to beat hard. Nose down, you dive."
              : "Hold space to beat hard. Nose down, you dive.",
            7,
          );
        else if (idle > 22 && !c.used.clap)
          once(
            "clap",
            touch
              ? "Tap to clap your wings. It gives them a fright."
              : "Press F to clap your wings. It gives them a fright.",
            7,
          );
      } else if (g.plan.id === "mills")
        once(
          "goad",
          touch
            ? "Tap to clap near thunder. Three good frights and it strikes."
            : "Clap with F near thunder. Three good frights and it strikes.",
          8,
        );
      else if (g.plan.id === "fire" && g.clouds.every((q) => q.water < 1.2))
        once("drink", "Your clouds are nearly empty. Leave them over the lake to drink.", 7);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [begin, finish, go, keep, onNews, once, touch]);
  const endT = useRef(0);

  useEffect(() => {
    if (!root.current) return;
    const c = new Controls(root.current, pause);
    c.flip = live.current.settings.flip;
    controls.current = c;
    return () => {
      controls.current = null;
      c.dispose();
    };
  }, [pause]);

  useEffect(() => {
    const c = controls.current;
    if (c) {
      c.enabled = at === "flying";
      if (at !== "flying") c.release();
    }
    sounds.current?.hush(at === "paused" || document.hidden);
  }, [at]);

  useEffect(() => {
    const away = () => {
      if (document.hidden) pause();
      sounds.current?.hush(document.hidden || live.current.at === "paused");
    };
    document.addEventListener("visibilitychange", away);
    return () => document.removeEventListener("visibilitychange", away);
  }, [pause]);

  const { done } = save;
  const all = done >= FLIGHTS.length;
  const next = FLIGHTS[Math.min(done, FLIGHTS.length - 1)];
  const stars = FLIGHTS.reduce((n, f) => {
    const m = save.marks[f.id];
    return n + (m ? 1 + (m.whole ? 1 : 0) + (m.swift ? 1 : 0) : 0);
  }, 0);
  const flownToday = save.daily?.day === today ? save.daily : null;
  const playing = at === "flying";

  const share = async (r: Result) => {
    const text = [
      `Skyherd, sky ${dayNumber(r.day ?? today)}: ${r.name}`,
      `${clock(r.time)} to bring the rain${r.whole ? ", every cloud home" : ""}`,
      `${location.origin}/skyherd`,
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
        label="Sound"
        names={["Off", "On"]}
        value={soundOn ? 1 : 0}
        onPick={(n) => setSoundOn(n === 1)}
      />
      <Choice
        label="Pull down to climb"
        names={["Off", "On"]}
        value={settings.flip ? 1 : 0}
        onPick={(n) => change({ ...settings, flip: n === 1 })}
      />
      <Choice
        label="Calm camera"
        names={["Off", "On"]}
        value={settings.calm ? 1 : 0}
        onPick={(n) => change({ ...settings, calm: n === 1 })}
      />
      {at === "settings" && (
        <Choice
          label="Picture"
          names={["Auto", "Low", "Medium", "High"]}
          value={settings.quality === "auto" ? 0 : LEVELS.indexOf(settings.quality) + 1}
          onPick={(n) => {
            const quality = n === 0 ? "auto" : LEVELS[n - 1];
            change({ ...settings, quality });
            const to = quality === "auto" ? guessLevel() : quality;
            if (to !== level) {
              back.current = "settings";
              setLevel(to);
            }
          }}
        />
      )}
    </div>
  );

  let panel: ReactNode = null;
  if (at === "title") {
    panel = (
      <Panel label="Skyherd">
        <p className="font-heading text-3xl leading-tight">
          {save.ended
            ? "The valley is green, and the clouds know the way."
            : done
              ? "The valley is waking."
              : "The land below is dry. Your flock is made of clouds."}
        </p>
        <button
          type="button"
          className={`${lobbyUi.button} w-full`}
          onClick={() => begin(all ? dailyPlan(today) : next)}
        >
          {all ? "Fly today's sky" : done ? `Flight ${done + 1}: ${next.name}` : "Fly"}
        </button>
        <div className="flex flex-wrap gap-2">
          {done > 0 && (
            <button type="button" className={lobbyUi.quietButton} onClick={() => go("flights")}>
              All flights
            </button>
          )}
          {done > 1 && !all && (
            <button
              type="button"
              className={lobbyUi.quietButton}
              onClick={() => begin(dailyPlan(today))}
            >
              Today's sky
            </button>
          )}
          {all && (
            <button
              type="button"
              className={lobbyUi.quietButton}
              onClick={() => begin(openPlan(Date.now() % 1e6))}
            >
              Open sky
            </button>
          )}
          <button type="button" className={lobbyUi.quietButton} onClick={() => go("settings")}>
            Settings
          </button>
        </div>
        {done > 0 && (
          <p className="text-sm text-muted">
            {stars} of {FLIGHTS.length * 3} marks, {save.bells.length} of {BELL_COUNT} old bells.{" "}
            {flownToday
              ? `Today's sky flown in ${clock(flownToday.time)}${flownToday.streak > 1 ? `, ${flownToday.streak} days in a row` : ""}.`
              : done > 1
                ? "There's a new sky every day."
                : ""}
          </p>
        )}
      </Panel>
    );
  } else if (at === "settings") {
    panel = (
      <Panel label="Settings">
        <Top title="Settings" onBack={() => go("title")} />
        {options}
        <Keys touch={touch} />
      </Panel>
    );
  } else if (at === "flights") {
    panel = (
      <Panel label="All flights">
        <Top title="Flights" onBack={() => go("title")} />
        <ol className="border-t border-line">
          {FLIGHTS.map((f, i) => {
            const m = save.marks[f.id];
            return (
              <li key={f.id} className="border-b border-line">
                <button
                  type="button"
                  disabled={i > done}
                  onClick={() => begin(f)}
                  className="flex min-h-11 w-full items-center gap-3 px-1 py-2 text-left hover:bg-surface-2 disabled:text-muted disabled:hover:bg-transparent"
                >
                  <span className="w-5 text-right tabular-nums text-muted">{i + 1}</span>
                  <span className="flex-1">
                    {i > done ? "Still dry" : f.name}
                    {m && (
                      <span className="ml-2 text-sm tabular-nums text-muted">{clock(m.time)}</span>
                    )}
                  </span>
                  {m && <Marks rained whole={m.whole} swift={m.swift} />}
                </button>
              </li>
            );
          })}
        </ol>
        {save.bells.length > 0 && (
          <p className="flex items-center gap-2 text-sm text-muted">
            <BellMark /> {save.bells.length} of {BELL_COUNT} old bells rung. They hang where only a
            good flier goes.
          </p>
        )}
        {save.ended && (
          <button
            type="button"
            className={lobbyUi.quietButton}
            onClick={() => {
              const s = stage.current;
              if (!s) return;
              sounds.current?.unlock();
              const plan = { ...titlePlan(9), hour: "dawn" as const };
              const g = new Game(s.valley, plan, worldFor(plan, live.current.save));
              game.current = g;
              s.show(g, live.current.save);
              s.film("ending");
              endT.current = 0;
              go("ending");
            }}
          >
            See the river home again
          </button>
        )}
      </Panel>
    );
  } else if (at === "paused") {
    const plan = game.current?.plan;
    panel = (
      <Panel label="Paused">
        <h2 className="text-2xl">On the wind</h2>
        <button
          type="button"
          className={`${lobbyUi.button} w-full`}
          onClick={() => {
            sounds.current?.unlock();
            go("flying");
            root.current?.focus({ preventScroll: true });
          }}
        >
          Fly on
        </button>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={lobbyUi.quietButton} onClick={() => plan && begin(plan)}>
            Start this flight again
          </button>
          <button type="button" className={lobbyUi.quietButton} onClick={leave}>
            Leave
          </button>
          {full.full && (
            <button type="button" className={lobbyUi.quietButton} onClick={full.exit}>
              Exit full screen
            </button>
          )}
        </div>
        <Keys touch={touch} />
        {options}
      </Panel>
    );
  } else if (at === "done" && result) {
    const i = FLIGHTS.findIndex((f) => f.id === result.id);
    const more = i >= 0 && i < FLIGHTS.length - 1 ? FLIGHTS[i + 1] : null;
    panel = (
      <Panel label={result.name}>
        <h2 className="font-heading text-2xl leading-snug">{result.end || "The river is home."}</h2>
        <ul className="border-t border-line">
          <Mark Icon={DoneMark} name="Rain" got text={`In ${clock(result.time)}`} />
          <Mark
            Icon={FlockMark}
            name="Whole flock"
            got={result.whole}
            text={
              result.whole
                ? "Not one cloud lost"
                : `${result.lost} ${result.lost === 1 ? "cloud" : "clouds"} lost`
            }
          />
          <Mark
            Icon={SwiftMark}
            name="Swift"
            got={result.swift}
            text={`Under ${clock(result.par)}`}
          />
        </ul>
        {result.day && (
          <p className="text-sm text-muted">
            Sky {dayNumber(result.day)}.
            {save.daily && save.daily.streak > 1 ? ` ${save.daily.streak} days in a row.` : ""} A
            new one tomorrow.
          </p>
        )}
        {more ? (
          <button type="button" className={`${lobbyUi.button} w-full`} onClick={() => begin(more)}>
            Next: {more.name}
          </button>
        ) : result.day ? (
          <button
            type="button"
            className={`${lobbyUi.button} w-full`}
            onClick={() => share(result)}
          >
            {copied ? "Copied" : "Copy today's result"}
          </button>
        ) : (
          <button
            type="button"
            className={`${lobbyUi.button} w-full`}
            onClick={() => begin(dailyPlan(today))}
          >
            Fly today's sky
          </button>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={lobbyUi.quietButton}
            onClick={() => game.current && begin(game.current.plan)}
          >
            Fly it again
          </button>
          <button type="button" className={lobbyUi.quietButton} onClick={leave}>
            Leave
          </button>
        </div>
      </Panel>
    );
  } else if (at === "credits") {
    panel = (
      <Panel label="The end">
        <h2 className="font-heading text-3xl leading-tight">The river is home.</h2>
        <p className="text-muted">
          Nine flights, {stars} of {FLIGHTS.length * 3} marks, {save.bells.length} of {BELL_COUNT}{" "}
          old bells. The valley stays green. The clouds come when you call now, but they still like
          to be chased.
        </p>
        <button
          type="button"
          className={`${lobbyUi.button} w-full`}
          onClick={() => begin(openPlan(Date.now() % 1e6))}
        >
          Fly the green valley
        </button>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={lobbyUi.quietButton}
            onClick={() => begin(dailyPlan(today))}
          >
            Today's sky
          </button>
          <button type="button" className={lobbyUi.quietButton} onClick={leave}>
            Back to the title
          </button>
        </div>
      </Panel>
    );
  }

  const shade = "[text-shadow:0_1px_3px_rgb(0_0_0/0.75),0_0_14px_rgb(0_0_0/0.45)]";
  return (
    <div
      ref={root}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: the flight takes the arrow keys and space
      tabIndex={0}
      role="application"
      aria-label="The valley. Arrow keys fly, space beats hard, F claps your wings, P pauses."
      className={`relative w-full select-none overflow-hidden bg-[#8fa3b4] text-white outline-none! [-webkit-touch-callout:none] focus-visible:ring-1 focus-visible:ring-white/45 ${
        full.full ? "h-full min-h-0 flex-1" : "h-[74vh] min-h-[500px] rounded-md"
      } ${playing ? "touch-none" : ""}`}
    >
      <div ref={host} className="absolute inset-0" />
      <div
        ref={veil}
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-black opacity-0"
      />

      <div
        ref={arrows}
        aria-hidden
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        {Array.from({ length: 14 }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed set, filled in by the loop
          <div key={i} className="group absolute top-0 left-0 opacity-0">
            <span className="absolute -top-3.5 -left-3.5 block size-7">
              <svg
                viewBox="0 0 28 28"
                className="hidden size-7 drop-shadow-[0_1px_2px_rgb(0_0_0/0.7)] group-data-[off=true]:block"
                aria-hidden="true"
              >
                <path
                  d="M8 5l13 9-13 9 3.500-9z"
                  className="fill-white stroke-black/40 group-data-[kind=cloud]:fill-white/70 group-data-[kind=danger]:fill-[#ff9a5c]"
                />
              </svg>
              <svg
                viewBox="0 0 28 28"
                className="size-7 drop-shadow-[0_1px_2px_rgb(0_0_0/0.7)] group-data-[off=true]:hidden"
                aria-hidden="true"
              >
                <path
                  d="M6 10l8 8 8-8"
                  fill="none"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="stroke-white group-data-[kind=danger]:stroke-[#ff9a5c]"
                />
              </svg>
            </span>
            <span
              className={`absolute top-3 left-0 -translate-x-1/2 text-sm font-semibold tabular-nums ${shade}`}
            />
          </div>
        ))}
      </div>

      {playing && (
        <>
          <div
            ref={knob}
            aria-hidden
            className="pointer-events-none absolute top-0 left-0 opacity-0"
          >
            <span className="absolute -top-[60px] -left-[60px] size-[120px] rounded-full border border-white/35" />
            <span className="absolute -top-5 -left-5 size-10 rounded-full bg-white/35 ring-1 ring-white/50 data-[hard=true]:bg-white/70" />
          </div>
          <div
            className={`pointer-events-none absolute top-0 left-0 max-w-[min(24rem,calc(100%-4.5rem))] p-3 ${shade}`}
            style={{
              paddingTop: "max(0.75rem, env(safe-area-inset-top, 0px))",
              paddingLeft: "max(0.75rem, env(safe-area-inset-left, 0px))",
            }}
          >
            {goal.ask && (
              <>
                <p className="text-base leading-snug font-semibold" aria-live="polite">
                  {goal.ask}
                </p>
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="h-2 w-32 overflow-hidden rounded-[3px] bg-black/40 ring-1 ring-white/50">
                    <span
                      className="block h-full origin-left bg-[#8fd0ff] transition-transform duration-200"
                      style={{ transform: `scaleX(${goal.got / goal.need})` }}
                    />
                  </span>
                  <span className="text-sm tabular-nums">
                    {goal.need === 100
                      ? `${goal.got}% ${goal.unit}`
                      : `${goal.got} of ${goal.need} ${goal.unit}`}
                  </span>
                </div>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={pause}
            aria-label="Pause"
            className="absolute top-0 right-0 m-2 flex size-11 items-center justify-center rounded-[5px] bg-black/35 hover:bg-black/55"
            style={{ marginTop: "max(0.5rem, env(safe-area-inset-top, 0px))" }}
          >
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="currentColor">
              <path d="M3 2h4v14H3zM11 2h4v14h-4z" />
            </svg>
          </button>
          {touch && (
            <button
              ref={wing}
              type="button"
              aria-label="Wing: hold to beat, tap to clap"
              className="absolute right-0 bottom-0 m-4 flex size-[76px] touch-none items-center justify-center rounded-full bg-black/30 ring-1 ring-white/45 active:bg-white/30"
              style={{ marginBottom: "max(1.25rem, env(safe-area-inset-bottom, 0px))" }}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                controls.current?.wingDown(e.pointerId);
              }}
              onPointerUp={(e) => controls.current?.wingUp(e.pointerId)}
              onPointerCancel={(e) => controls.current?.wingUp(e.pointerId)}
            >
              <WingMark />
            </button>
          )}
        </>
      )}

      {head && playing && (
        <div
          className={`pointer-events-none absolute inset-x-0 top-[24%] px-6 text-center ${shade}`}
        >
          <p className="font-heading text-3xl sm:text-4xl">{head.name}</p>
          <p className="mx-auto mt-2 max-w-[28rem] text-base sm:text-lg">{head.line}</p>
        </div>
      )}

      <p
        aria-live="polite"
        className={`pointer-events-none absolute inset-x-0 mx-auto w-fit max-w-[min(30rem,calc(100%-1.5rem))] rounded-[5px] text-center text-base sm:text-lg ${
          playing && note && !head ? "bg-black/55 px-4 py-2" : ""
        }`}
        style={{ bottom: touch ? "max(7.5rem, env(safe-area-inset-bottom, 0px))" : "1.5rem" }}
      >
        {playing && !head ? note : ""}
      </p>
      {at === "ending" && (
        <>
          <p
            className={`pointer-events-none absolute inset-x-0 bottom-[14%] px-6 text-center font-heading text-xl sm:text-2xl ${shade}`}
            aria-live="polite"
          >
            {line}
          </p>
          <button
            type="button"
            className="absolute right-0 bottom-0 m-3 rounded-[5px] bg-black/35 px-3 py-2 text-sm hover:bg-black/55"
            onClick={() => {
              endT.current = ENDING;
            }}
          >
            Skip
          </button>
        </>
      )}
      {at === "won" && (
        <p
          className={`pointer-events-none absolute inset-x-0 bottom-[14%] px-6 text-center font-heading text-2xl sm:text-3xl ${shade}`}
        >
          {result?.end || "Let it all go."}
        </p>
      )}

      {at === "loading" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#8fa3b4] text-[#1d2833]">
          <p>Waking the bird</p>
          <span className="h-1.5 w-40 overflow-hidden rounded-[3px] bg-black/15">
            <span
              className="block h-full origin-left bg-[#1d2833] transition-transform"
              style={{ transform: `scaleX(${loaded})` }}
            />
          </span>
        </div>
      )}
      {at === "failed" && (
        <p className="absolute inset-0 flex items-center justify-center bg-[#8fa3b4] p-6 text-center text-[#1d2833]">
          The valley couldn't be loaded. It needs WebGL and a connection: reload the page, or try
          another browser.
        </p>
      )}
      {panel}
    </div>
  );
}

const near = (a: { x: number; z: number }, g: Game) => Math.hypot(a.x - g.bird.x, a.z - g.bird.z);

/** After a flight is won she circles the place by herself. */
function circleHome(g: Game): Input {
  const goal = g.plan.goals[g.plan.goals.length - 1];
  const c = goal && "at" in goal ? goal.at : (g.clouds[0] ?? g.plan.start);
  const b = g.bird;
  const a = Math.atan2(b.z - c.z, b.x - c.x) + 0.6;
  const to = Math.atan2(c.x + Math.cos(a) * 90 - b.x, -(c.z + Math.sin(a) * 90 - b.z)) - b.yaw;
  const off = to - Math.round(to / 6.2832) * 6.2832;
  return {
    x: Math.max(-0.8, Math.min(0.8, off * 1.5)),
    y: Math.max(-0.4, Math.min(0.5, (g.floor(b.x, b.z) + 62 - b.y) / 40)),
    beat: false,
    clap: false,
  };
}

function Panel({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section
      aria-label={label}
      className="absolute inset-x-0 bottom-0 max-h-[82%] space-y-4 overflow-y-auto overscroll-contain bg-bg/95 p-4 text-fg select-text sm:inset-y-0 sm:right-auto sm:left-0 sm:max-h-full sm:w-88 sm:p-6"
      style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom, 0px))" }}
    >
      {children}
    </section>
  );
}

function Top({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="text-2xl">{title}</h2>
      <button type="button" className={lobbyUi.quietButton} onClick={onBack}>
        Back
      </button>
    </div>
  );
}

function Marks({ rained, whole, swift }: { rained: boolean; whole: boolean; swift: boolean }) {
  return (
    <span className="flex gap-1.5">
      {(
        [
          [DoneMark, rained, "Rain"],
          [FlockMark, whole, "Whole flock"],
          [SwiftMark, swift, "Swift"],
        ] as const
      ).map(([Icon, on, name]) => (
        <span key={name} title={name} className={on ? "text-accent" : "text-muted opacity-35"}>
          <Icon />
          <span className="sr-only">{`${name}: ${on ? "yes" : "not yet"}`}</span>
        </span>
      ))}
    </span>
  );
}

function Mark({
  Icon,
  name,
  got,
  text,
}: {
  Icon: typeof DoneMark;
  name: string;
  got: boolean;
  text: string;
}) {
  return (
    <li className="flex items-center gap-3 border-b border-line py-2">
      <span className={got ? "text-accent" : "text-muted opacity-40"}>
        <Icon size={26} />
      </span>
      <span className="flex-1">
        <span className={got ? "font-semibold" : "text-muted"}>{name}</span>
        <span className="block text-sm text-muted">{text}</span>
      </span>
      <span className="text-sm">{got ? "Yes" : "Not yet"}</span>
    </li>
  );
}

function Keys({ touch }: { touch: boolean }) {
  const rows = touch
    ? [
        ["Drag", "fly. Push right out to beat, or dive"],
        ["Hold the wing", "beat hard. Nose down, fold and dive"],
        ["Tap", "clap: a fright for clouds and thieves"],
      ]
    : [
        ["Arrows, WASD, drag", "fly"],
        ["Hold space", "beat hard. Nose down, fold and dive"],
        ["F, Enter, click", "clap: a fright for clouds and thieves"],
      ];
  return (
    <dl className="space-y-1 text-sm text-muted">
      {rows.map(([k, v]) => (
        <div key={k} className="flex gap-3">
          <dt className="w-32 shrink-0 font-semibold text-fg">{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Choice({
  label,
  names,
  value,
  onPick,
}: {
  label: string;
  names: string[];
  value: number;
  onPick: (value: number) => void;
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
            onClick={() => onPick(i)}
          >
            {name}
          </button>
        ))}
      </span>
    </fieldset>
  );
}
