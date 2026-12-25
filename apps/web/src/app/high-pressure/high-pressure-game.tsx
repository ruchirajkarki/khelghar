"use client";

import {
  type Best,
  type Game,
  type GameEvent,
  nightKey,
  nightNumber,
  nightPlace,
  ORDER,
  open as openCalls,
  PLACES,
  type Progress,
  placeById,
  type Result,
  read,
  record,
  streak,
  TOWN,
  townMap,
} from "@khelghar/high-pressure";
import {
  type PointerEvent as ReactPointer,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import * as THREE from "three";
import { useGameStage, useImmersiveStage } from "@/components/game-stage";
import { lobbyUi } from "@/components/lobby/ui";
import { useTheme } from "@/components/theme/theme-provider";
import { countPlay } from "@/lib/count-play";
import { Controls, type Hold, STICK } from "./controls";
import { Engine } from "./engine";
import { FlyMark, Helmet, Pause, Speaker, SprayMark, Tortoise, TossMark, WhirlMark } from "./marks";
import type { Level } from "./quality";
import { Sounds } from "./sounds";

const KEY = "khelghar-high-pressure";
const NIGHT = "daily";

function load(): Progress {
  try {
    return read(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return read(null);
  }
}
function keep(p: Progress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Private windows may refuse; the visit still works.
  }
}

type Screen =
  | { at: "loading"; what: string }
  | { at: "error"; why: string }
  | { at: "title" }
  | { at: "map"; id: string }
  | { at: "play"; id: string }
  | { at: "pause"; id: string }
  | { at: "done"; id: string; result: Result; best: Best | undefined }
  | { at: "ending" };

const NAMES: Record<string, { name: string; about: string }> = Object.fromEntries(
  Object.entries(PLACES).map(([id, f]) => {
    const p = f();
    return [id, { name: p.name, about: p.about }];
  }),
);

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const share = (v: number) => `${Math.round(v * 100)}%`;

/** What to press, said once each, when it is first useful. */
type Lesson = "spray" | "fly" | "carry" | null;

const LINE: Record<string, string> = {
  yow: "Trousers on fire! Hold on.",
  thrash: "Lost your grip.",
  fell: "Fished out.",
  snag: "The hose caught. They've run you a new line.",
  couple: "New hydrant, full pressure.",
  foam: "Foam. It works on oil.",
  bread: "Got the loaves.",
  caught: "Caught in the blanket!",
  tumble: "Missed the blanket. They're all right, but not pleased.",
  cold: "Too cold. It ran back to the last brazier.",
  sneeze: "It sneezed the brazier alight again.",
  wheel: "That did it.",
  drench: "That's a lot of water.",
};

export function HighPressureGame() {
  const { soundOn, setSoundOn } = useTheme();
  const stage = useGameStage();
  const [progress, setProgress] = useState<Progress>(load);
  const [screen, setScreen] = useState<Screen>({ at: "loading", what: "Filling the tank" });
  const [lesson, setLesson] = useState<Lesson>(null);
  const [touch, setTouch] = useState(() => matchMedia("(pointer: coarse)").matches);
  const [holding, setHolding] = useState(false);
  const [left, setLeft] = useState({ folk: 0, fire: false });
  const [line, setLine] = useState<{ who: string; text: string } | null>(null);
  const [note, setNote] = useState("");
  const [settings, setSettings] = useState(false);
  const [copied, setCopied] = useState(false);
  const tonight = useMemo(() => nightKey(Date.now()), []);

  const host = useRef<HTMLDivElement>(null);
  const pad = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const controls = useRef<Controls | null>(null);
  const sounds = useRef<Sounds | null>(null);
  const needle = useRef<SVGGElement>(null);
  const standing = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const time = useRef<HTMLSpanElement>(null);
  const heat = useRef<HTMLDivElement>(null);
  const cross = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const pins = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const warm = useRef<HTMLDivElement>(null);
  const curtain = useRef<HTMLDivElement>(null);
  const lineUntil = useRef(0);
  const noteUntil = useRef(0);
  const queue = useRef<{ who: string; text: string }[]>([]);
  const taught = useRef({ spray: 0, fly: 0, carry: false });
  const live = useRef({ screen, progress, lesson, holding, left, touch });
  live.current = { screen, progress, lesson, holding, left, touch };
  const cam = useRef({ eye: new THREE.Vector3(0, 30, 74), at: new THREE.Vector3(0, 5, -4) });
  const busy = useRef(false);

  useImmersiveStage(true);

  const go = useCallback((s: Screen) => {
    live.current.screen = s;
    setScreen(s);
  }, []);

  const say = useCallback((text: string, seconds = 2.6) => {
    setNote(text);
    noteUntil.current = performance.now() + seconds * 1000;
  }, []);

  const save = useCallback((p: Progress) => {
    live.current.progress = p;
    setProgress(p);
    keep(p);
  }, []);

  const shut = useCallback(async () => {
    if (!curtain.current) return;
    curtain.current.style.opacity = "1";
    await new Promise((r) => setTimeout(r, 220));
  }, []);
  const lift = useCallback(() => {
    if (curtain.current) curtain.current.style.opacity = "0";
  }, []);

  /** The town, with smoke where there is still work to do. */
  const showTown = useCallback(
    async (next: Screen) => {
      const e = engine.current;
      if (!e) return;
      const p = live.current.progress;
      const done = ORDER.filter((id) => p.places[id]);
      const to = openCalls(p).filter((id) => !p.places[id]);
      await shut();
      try {
        await e.open(
          townMap(
            to.filter((id) => id !== "lighthouse"),
            done,
            next.at === "ending" || p.ended ? "night" : "dusk",
          ),
        );
      } catch {
        return;
      }
      cam.current.eye.set(0, 30, 76);
      cam.current.at.set(0, 5, -4);
      go(next);
      lift();
    },
    [go, lift, shut],
  );

  const begin = useCallback(
    async (id: string) => {
      const e = engine.current;
      const c = controls.current;
      if (!e || !c || busy.current) return;
      busy.current = true;
      void sounds.current?.wake();
      await shut();
      go({ at: "loading", what: id === NIGHT ? "Tonight's alarm" : NAMES[id].name });
      try {
        const place = id === NIGHT ? nightPlace(tonight) : placeById(id);
        const g = await e.open(place);
        countPlay("high-pressure");
        g.forgive = live.current.progress.settings.help ? 0.16 : 0;
        c.start(place.start.yaw);
        taught.current = { spray: 0, fly: 0, carry: false };
        const first = id === "bakery" && !live.current.progress.places.bakery;
        live.current.lesson = first ? "spray" : null;
        setLesson(live.current.lesson);
        queue.current = [];
        setLine(null);
        setNote("");
        setHolding(false);
        live.current.holding = false;
        const l = { folk: g.waiting().length, fire: true };
        live.current.left = l;
        setLeft(l);
        e.playing = true;
        go({ at: "play", id });
        lift();
        sounds.current?.play("bell", { gain: 0.8 });
      } catch (err) {
        if (engine.current)
          go({ at: "error", why: err instanceof Error ? err.message : "It didn't load." });
        lift();
      } finally {
        busy.current = false;
      }
    },
    [go, lift, shut, tonight],
  );

  const pause = useCallback(() => {
    const s = live.current.screen;
    if (s.at !== "play" || !engine.current) return;
    engine.current.playing = false;
    controls.current?.stop();
    sounds.current?.pause(true);
    go({ at: "pause", id: s.id });
  }, [go]);

  const resume = useCallback(() => {
    const s = live.current.screen;
    if (s.at !== "pause" || !engine.current) return;
    sounds.current?.pause(false);
    controls.current?.resume();
    engine.current.playing = true;
    setSettings(false);
    go({ at: "play", id: s.id });
  }, [go]);

  const leave = useCallback(() => {
    if (engine.current) engine.current.playing = false;
    controls.current?.stop();
    sounds.current?.pause(false);
    sounds.current?.quietLoops();
    setSettings(false);
    const s = live.current.screen;
    const id = "id" in s ? s.id : "bakery";
    const p = live.current.progress;
    const next = id !== NIGHT && p.places[id] ? (openCalls(p).find((q) => !p.places[q]) ?? id) : id;
    void showTown({ at: "map", id: next });
  }, [showTown]);

  /** Over: write it down, then show how it went. */
  const over = useCallback(
    (g: Game) => {
      const s = live.current.screen;
      if (s.at !== "play") return;
      const { id } = s;
      const result = g.result();
      const p = live.current.progress;
      const key = id === NIGHT ? tonight : id;
      const best = id === NIGHT ? p.nights[key] : p.places[key];
      controls.current?.stop();
      const after = record(p, key, result, id === NIGHT);
      if (after !== p) save(after);
      const wait = id === "lighthouse" && result.brass > 0 ? 6500 : 1500;
      window.setTimeout(() => {
        const e = engine.current;
        const now = live.current.screen;
        // Paused in the meantime? It is over all the same.
        if (!e || (now.at !== "play" && now.at !== "pause") || now.id !== id) return;
        e.playing = false;
        sounds.current?.pause(false);
        sounds.current?.quietLoops();
        if (id === "lighthouse" && result.brass > 0 && !p.ended) {
          save({ ...live.current.progress, ended: true });
          void showTown({ at: "ending" });
          sounds.current?.play("horn");
        } else go({ at: "done", id, result, best });
      }, wait);
    },
    [go, save, showTown, tonight],
  );

  const onEvent = useCallback(
    (e: GameEvent) => {
      const g = engine.current?.game;
      sounds.current?.on_(e);
      if (!g) return;
      const t = taught.current;
      switch (e.do) {
        case "say":
          queue.current.push({ who: e.who, text: e.text });
          break;
        case "grab":
          live.current.holding = true;
          setHolding(true);
          if (
            !t.carry &&
            live.current.screen.at === "play" &&
            live.current.screen.id === "bakery"
          ) {
            t.carry = true;
            if (live.current.lesson) {
              live.current.lesson = "carry";
              setLesson("carry");
            }
          }
          break;
        case "safe":
        case "caught":
        case "cross":
        case "toss": {
          const h = g.held.length > 0;
          live.current.holding = h;
          setHolding(h);
          const l = { folk: g.waiting().length, fire: true };
          live.current.left = l;
          setLeft(l);
          if (e.do === "safe") say(`${e.folk.def.name} is out.`);
          if (e.do === "cross") say(`${e.folk.def.name} got out alone, sooty and cross.`, 3.4);
          if (e.do !== "toss" && live.current.lesson === "carry") {
            live.current.lesson = null;
            setLesson(null);
          }
          if (e.do === "caught") say(LINE.caught);
          break;
        }
        case "found":
          say(`Found: ${e.folk.def.name}.`);
          break;
        case "content":
          say("Now they'll come.");
          break;
        case "won":
        case "lost":
          over(g);
          break;
        default:
          if (LINE[e.do]) say(LINE[e.do]);
      }
    },
    [over, say],
  );

  /** Once a drawn frame: everything on the screen that moves. */
  const onFrame = useCallback((dt: number) => {
    const e = engine.current;
    const g = e?.game;
    const v = e?.view;
    if (!e || !g || !v || !host.current) return;
    const now = performance.now();
    const s = live.current.screen;
    const box = host.current.getBoundingClientRect();
    if (g.place.scene) {
      // Gulls, the sea, and you overhead.
      sounds.current?.update(g, dt, true);
      // The camera goes to look at what is chosen.
      const to = s.at === "map" ? TOWN[s.id] : null;
      const k = 1 - Math.exp(-2.4 * Math.min(dt, 0.1));
      const tall = box.width / box.height < 0.8;
      const swing = Math.sin(g.time * 0.09) * 5;
      if (to) {
        const n = to.near * (tall ? 2.1 : 1.5);
        W.set(to.x + n * 0.35, to.y + n * 0.62, to.z + n * 1.15);
        V.set(to.x, to.y - (tall ? n * 0.22 : 0.1), to.z);
      } else {
        W.set(2 + swing, tall ? 30 : 25, tall ? 84 : 62);
        V.set(0, tall ? -5 : 5, -6);
      }
      const c = cam.current;
      c.eye.lerp(W, k);
      c.at.lerp(V, k);
      v.hold = { eye: c.eye, at: c.at, fov: tall ? 58 : 44 };
      const list = labels.current;
      if (list)
        for (const el of list.children) {
          const id = (el as HTMLElement).dataset.id;
          const p = id && TOWN[id];
          if (!p) continue;
          V2.set(p.x, p.y + 4.5, p.z).project(v.camera);
          const show =
            V2.z < 1 &&
            Math.abs(V2.x) < 0.98 &&
            V2.y > -0.75 &&
            (0.5 - V2.y * 0.5) * box.height > 100;
          (el as HTMLElement).style.transform =
            `translate(-50%,-100%) translate(${(V2.x * 0.5 + 0.5) * box.width}px,${(0.5 - V2.y * 0.5) * box.height}px)`;
          (el as HTMLElement).style.visibility = show ? "visible" : "hidden";
        }
      return;
    }
    sounds.current?.update(g, dt, !e.playing);
    if (needle.current) needle.current.style.transform = `rotate(${-120 + g.pressure * 240}deg)`;
    const kept = g.fire.standing();
    if (standing.current) standing.current.textContent = share(kept);
    if (bar.current) bar.current.style.transform = `scaleX(${kept})`;
    if (time.current) time.current.textContent = clock(g.time);
    if (heat.current)
      heat.current.style.opacity = String(Math.min(0.9, Math.max(0, g.heat - 0.12) * 1.1));
    if (warm.current) warm.current.style.transform = `scaleX(${g.warmth})`;
    if (cross.current) {
      cross.current.style.opacity =
        g.held.length > 0 && !live.current.touch ? "0.9" : g.mode === "fly" ? "0.35" : "0.9";
      cross.current.dataset.lock = g.locked && g.mode === "spray" ? "1" : "0";
    }
    const c = controls.current;
    if (knob.current && c) {
      const st = c.stick;
      knob.current.style.opacity = st ? "1" : "0";
      if (st) {
        knob.current.style.transform = `translate(${st.x}px,${st.y}px)`;
        (knob.current.firstElementChild as HTMLElement).style.transform =
          `translate(${st.dx}px,${st.dy}px)`;
      }
      if (c.touch !== live.current.touch) {
        live.current.touch = c.touch;
        setTouch(c.touch);
      }
    }
    // Pins over people, and arrows to the ones out of sight.
    if (pins.current) {
      const list = v.marks();
      const kids = pins.current.children;
      for (let i = 0; i < kids.length; i++) {
        const el = kids[i] as HTMLElement;
        const m = list[i];
        if (!m) {
          el.style.visibility = "hidden";
          continue;
        }
        el.style.visibility = "visible";
        el.style.transform = `translate(${m.x * box.width}px,${m.y * box.height}px)`;
        el.style.opacity = m.off ? "0.95" : m.far < 3 ? "0" : "0.95";
        const arrow = el.firstElementChild as HTMLElement;
        arrow.style.transform = m.off ? `rotate(${-m.turn - Math.PI / 2}rad)` : "none";
        el.dataset.kind = m.kind;
        el.dataset.bad = m.nerve < 0.45 ? "1" : "0";
        (el.lastElementChild as HTMLElement).textContent =
          m.kind === "blanket" ? "Blanket" : m.off || m.far > 9 ? `${Math.round(m.far)} m` : "";
      }
    }
    // Who says what.
    if (now > lineUntil.current) {
      const next = queue.current.shift();
      if (next) {
        setLine(next);
        lineUntil.current = now + 1900 + next.text.length * 48;
      } else {
        // People call out when you are near.
        const f = g.folk.find(
          (q) =>
            (q.state === "wait" || q.state === "sit") &&
            Math.hypot(q.p.x - g.p.x, q.p.y - g.p.y, q.p.z - g.p.z) < 9,
        );
        if (f && f.def.calls.length > 0 && !f.def.secret && now > lineUntil.current + 3800) {
          const n = Math.floor(g.time / 6) % f.def.calls.length;
          setLine({ who: f.def.name, text: f.def.calls[n] });
          lineUntil.current = now + 3200;
        } else setLine((q) => (q ? null : q));
      }
    }
    if (noteUntil.current && now > noteUntil.current) {
      noteUntil.current = 0;
      setNote("");
    }
    const fire = g.fire.burning + g.fire.embers > 0;
    if (fire !== live.current.left.fire) {
      const l = { folk: g.waiting().length, fire };
      live.current.left = l;
      setLeft(l);
    }
    // Lessons go away once you have done them.
    const t = taught.current;
    if (live.current.lesson === "spray" && g.mode === "spray") {
      t.spray += dt;
      if (t.spray > 1.6) {
        live.current.lesson = "fly";
        setLesson("fly");
      }
    }
    if (live.current.lesson === "fly" && g.mode === "fly") {
      t.fly += dt;
      if (t.fly > 1.4) {
        live.current.lesson = null;
        setLesson(null);
      }
    }
  }, []);

  // One engine for the visit.
  useEffect(() => {
    const el = canvas.current;
    const p = pad.current;
    if (!el || !p) return;
    const c = new Controls(p);
    controls.current = c;
    const s = new Sounds();
    sounds.current = s;
    const start = load();
    let e: Engine;
    try {
      e = new Engine(
        el,
        c,
        getComputedStyle(document.documentElement).getPropertyValue("--font-heading") || "serif",
        start.settings.level,
      );
    } catch {
      go({ at: "error", why: "This browser can't draw 3D (WebGL is off or missing)." });
      return;
    }
    engine.current = e;
    e.calm = start.settings.calm || matchMedia("(prefers-reduced-motion: reduce)").matches;
    c.settings = { look: start.settings.look, flipY: start.settings.flipY };
    e.onEvent = onEvent;
    e.onFrame = onFrame;
    c.onLoose = pause;
    c.onPause = pause;
    e.onLost = pause;
    const size = () => e.resize();
    const ro = new ResizeObserver(size);
    ro.observe(p);
    window.addEventListener("resize", size);
    const hide = () => {
      if (document.visibilityState === "hidden") {
        pause();
        s.pause(true);
      } else if (live.current.screen.at !== "pause") s.pause(false);
    };
    document.addEventListener("visibilitychange", hide);
    const wake = () => void s.wake();
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    void (async () => {
      const done = ORDER.filter((id) => start.places[id]);
      const to = openCalls(start).filter((id) => !start.places[id] && id !== "lighthouse");
      try {
        await e.open(townMap(to, done, start.ended ? "night" : "dusk"));
        if (engine.current === e) {
          go({ at: "title" });
          lift();
        }
      } catch (err) {
        if (engine.current === e) {
          go({ at: "error", why: err instanceof Error ? err.message : "It didn't load." });
          lift();
        }
      }
    })();
    return () => {
      engine.current = null;
      ro.disconnect();
      window.removeEventListener("resize", size);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
      c.dispose();
      s.dispose();
      e.dispose();
    };
  }, [go, lift, onEvent, onFrame, pause]);

  useEffect(() => {
    sounds.current?.setOn(soundOn);
  }, [soundOn]);

  const change = (q: Partial<Progress["settings"]>) => {
    const p = { ...live.current.progress, settings: { ...live.current.progress.settings, ...q } };
    save(p);
    const e = engine.current;
    if (controls.current)
      controls.current.settings = { look: p.settings.look, flipY: p.settings.flipY };
    if (!e) return;
    e.calm = p.settings.calm || matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (e.view) e.view.calm = e.calm;
    if (e.game) e.game.forgive = p.settings.help ? 0.16 : 0;
    if (q.level) {
      e.auto = q.level === "auto";
      if (q.level !== "auto") void e.setLevel(q.level as Level).catch(() => {});
    }
  };

  const hold = (what: Hold) => ({
    onPointerDown: (e: ReactPointer<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Already gone.
      }
      controls.current?.press(what, e.pointerId, e.clientX, e.clientY);
    },
    onPointerUp: (e: ReactPointer<HTMLButtonElement>) => controls.current?.letGo(e.pointerId),
    onPointerCancel: (e: ReactPointer<HTMLButtonElement>) => controls.current?.letGo(e.pointerId),
    onContextMenu: (e: { preventDefault(): void }) => e.preventDefault(),
  });

  const { at } = screen;
  const inPlay = at === "play" || at === "pause";
  const calls = openCalls(progress);
  const finale = at === "play" && screen.id === "lighthouse";
  const grip =
    "pointer-events-auto grid touch-none select-none place-items-center rounded-full border-2 text-[13px] font-semibold text-white shadow-[0_2px_10px_rgb(0_0_0/0.45)] transition-transform active:scale-95";

  return (
    <div
      ref={host}
      className={`relative w-full select-none overflow-hidden bg-[#11161d] text-[#f4efe4] ${
        stage.full ? "h-full min-h-0 flex-1" : "h-[78svh] min-h-[500px] rounded-md"
      }`}
      data-screen={at}
    >
      <div
        ref={pad}
        className="absolute inset-0 touch-none"
        style={{ cursor: at === "play" ? "crosshair" : "default" }}
      >
        <canvas ref={canvas} className="block h-full w-full" aria-label="The scene of the call" />
      </div>

      {/* Too hot: the edges glow, and the words say so too. */}
      <div
        ref={heat}
        className="pointer-events-none absolute inset-0 opacity-0"
        style={{
          background:
            "radial-gradient(ellipse at center, transparent 48%, rgb(255 96 20 / 0.62) 100%)",
        }}
      />

      {inPlay && (
        <>
          <div ref={pins} className="pointer-events-none absolute inset-0" aria-hidden>
            {Array.from({ length: 14 }, (_, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a fixed pool, filled by place
              <div
                key={i}
                className="group absolute left-0 top-0 flex w-0 flex-col items-center"
                style={{ visibility: "hidden" }}
              >
                <svg
                  viewBox="0 0 20 24"
                  className="size-5 shrink-0 -translate-y-3 drop-shadow-[0_1px_2px_rgb(0_0_0/0.8)]"
                >
                  <path
                    d="M10 22 3.500 12.500a7.800 7.800 0 1 1 13 0z"
                    className="fill-[#ffd66b] stroke-[#3a2a10] group-data-[bad=1]:fill-[#ff6a3d] group-data-[kind=blanket]:fill-[#f4efe4]"
                    strokeWidth="1.600"
                  />
                </svg>
                <span className="-mt-3 whitespace-nowrap text-[11px] font-semibold [text-shadow:0_1px_3px_#000]" />
              </div>
            ))}
          </div>
          <div
            ref={cross}
            className="group pointer-events-none absolute left-1/2 top-1/2 size-7 -translate-x-1/2 -translate-y-1/2"
            aria-hidden
          >
            <svg
              viewBox="0 0 28 28"
              className="size-7 fill-none stroke-white drop-shadow-[0_0_2px_#000] group-data-[lock=1]:stroke-[#7fd4ff]"
              strokeWidth="1.800"
            >
              <circle cx="14" cy="14" r="8" strokeDasharray="8 4.570" />
              <circle cx="14" cy="14" r="1.100" className="fill-white" />
            </svg>
          </div>

          {/* Top left: way out, and the gauge. */}
          <div className="absolute left-3 top-3 flex items-start gap-2 pl-[env(safe-area-inset-left)] pt-[env(safe-area-inset-top)]">
            <button
              type="button"
              onClick={pause}
              aria-label="Pause"
              className="grid size-11 place-items-center rounded-[5px] bg-black/45 hover:bg-black/60"
            >
              <Pause className="size-5" />
            </button>
            <svg
              viewBox="0 0 72 72"
              className="size-[68px] drop-shadow"
              role="img"
              aria-label="Water pressure"
            >
              <circle cx="36" cy="36" r="33" fill="#c9a14a" />
              <circle cx="36" cy="36" r="29" fill="#f3ead4" />
              <path
                d="M14.300 48.500A25 25 0 0 1 11.800 29.500"
                fill="none"
                stroke="#c23a28"
                strokeWidth="5"
              />
              {Array.from({ length: 9 }, (_, i) => {
                const a = ((-120 + i * 30 - 90) * Math.PI) / 180;
                return (
                  <line
                    // biome-ignore lint/suspicious/noArrayIndexKey: ticks on a dial
                    key={i}
                    x1={36 + Math.cos(a) * 25}
                    y1={36 + Math.sin(a) * 25}
                    x2={36 + Math.cos(a) * (i % 4 ? 21.5 : 19)}
                    y2={36 + Math.sin(a) * (i % 4 ? 21.5 : 19)}
                    stroke="#3a2f22"
                    strokeWidth={i % 4 ? 1.3 : 2.2}
                  />
                );
              })}
              <text x="36" y="54" textAnchor="middle" fontSize="7.500" fill="#3a2f22">
                pressure
              </text>
              <g ref={needle} style={{ transformOrigin: "36px 36px" }}>
                <path d="M34.300 42 36 11l1.700 31z" fill="#23201c" />
                <circle cx="36" cy="36" r="4" fill="#23201c" />
              </g>
            </svg>
          </div>

          {/* Top right: what is left to do. */}
          <div className="absolute right-3 top-3 min-w-[112px] rounded-[5px] bg-black/45 px-3 py-2 text-right text-sm leading-tight mr-[env(safe-area-inset-right)] mt-[env(safe-area-inset-top)]">
            {finale ? (
              <>
                <div className="font-semibold">Keep it warm</div>
                <div className="mt-1.5 h-2 w-28 overflow-hidden rounded-sm bg-white/20">
                  <div ref={warm} className="h-full origin-left bg-[#ff9a3c]" />
                </div>
              </>
            ) : (
              <>
                <div className="text-base font-semibold" aria-live="polite">
                  {left.folk > 0
                    ? `${left.folk} to fetch`
                    : left.fire
                      ? "Everyone's out"
                      : "All clear"}
                </div>
                <div className="mt-1 text-[13px] text-white/85">
                  Standing <span ref={standing}>100%</span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-sm bg-white/20">
                  <div ref={bar} className="h-full origin-right bg-[#9fd08a]" />
                </div>
              </>
            )}
            <div className="mt-1 text-[13px] tabular-nums text-white/75">
              <span ref={time}>0:00</span>
            </div>
          </div>

          {/* The radio, and people calling. */}
          <div className="pointer-events-none absolute inset-x-0 top-[124px] flex flex-col items-center gap-2 px-4 sm:top-4">
            {line && (
              <p
                className="max-w-[min(430px,86vw)] rounded-[5px] bg-black/60 px-3.5 py-2 text-[15px] leading-snug"
                role="status"
              >
                <span className="font-semibold text-[#ffd66b]">{line.who}</span> {line.text}
              </p>
            )}
            {note && (
              <p className="rounded-[5px] bg-[#f4efe4]/95 px-3 py-1.5 text-sm font-semibold text-[#1d1a16]">
                {note}
              </p>
            )}
            {lesson && at === "play" && (
              <p className="w-fit max-w-[min(430px,86vw)] rounded-[5px] bg-[#f4efe4]/95 px-3.5 py-2 text-center text-[15px] font-semibold text-[#1d1a16]">
                {lesson === "spray" &&
                  (touch
                    ? "Hold Spray and drag to aim. Left thumb runs."
                    : "Hold the left mouse button to spray. W A S D to run.")}
                {lesson === "fly" &&
                  (touch
                    ? "Hold Fly to go up. Lean with your left thumb."
                    : "Hold Space to fly. Lean with W A S D.")}
                {lesson === "carry" &&
                  (touch
                    ? "Take them down to the blanket, or tap Throw."
                    : "Take them down to the blanket, or press F to throw.")}
              </p>
            )}
          </div>

          {touch && at === "play" && (
            <>
              <div
                ref={knob}
                className="pointer-events-none absolute left-0 top-0 opacity-0"
                aria-hidden
              >
                <div className="absolute grid place-items-center">
                  <div className="absolute size-14 rounded-full border-2 border-black/40 bg-white/70" />
                </div>
                <div
                  className="absolute rounded-full border-2 border-white/45 bg-black/15"
                  style={{
                    width: STICK * 2 + 40,
                    height: STICK * 2 + 40,
                    left: -STICK - 20,
                    top: -STICK - 20,
                  }}
                />
              </div>
              <div className="pointer-events-none absolute bottom-4 right-3 h-[212px] w-[190px] pb-[env(safe-area-inset-bottom)] pr-[env(safe-area-inset-right)]">
                <button
                  type="button"
                  {...hold("fly")}
                  className={`${grip} absolute bottom-0 right-0 size-[96px] border-white/60 bg-[#2d6f9e]/85 ${lesson === "fly" ? "animate-pulse ring-4 ring-[#ffd66b]" : ""}`}
                >
                  <span className="flex flex-col items-center">
                    <FlyMark className="size-8" />
                    Fly
                  </span>
                </button>
                <button
                  type="button"
                  {...hold("spray")}
                  className={`${grip} absolute bottom-[92px] right-[58px] size-[88px] border-white/60 bg-[#b3342a]/85 ${lesson === "spray" ? "animate-pulse ring-4 ring-[#ffd66b]" : ""}`}
                >
                  <span className="flex flex-col items-center">
                    <SprayMark className="size-8" />
                    Spray
                  </span>
                </button>
                <button
                  type="button"
                  {...hold(holding ? "toss" : "whirl")}
                  className={`${grip} absolute bottom-1 right-[108px] size-[62px] border-white/50 ${holding ? "bg-[#c98a1d]/90" : "bg-black/50"}`}
                >
                  <span className="flex flex-col items-center text-[11px]">
                    {holding ? <TossMark className="size-6" /> : <WhirlMark className="size-6" />}
                    {holding ? "Throw" : "Whirl"}
                  </span>
                </button>
              </div>
            </>
          )}
        </>
      )}

      {/* The town: names over the places. */}
      {(at === "map" || at === "title") && (
        <div ref={labels} className="pointer-events-none absolute inset-0 overflow-hidden">
          {at === "map" &&
            [...ORDER, NIGHT].map((id) => {
              const isOpen = id === NIGHT ? !!progress.places.bakery : calls.includes(id);
              const best = id === NIGHT ? progress.nights[tonight] : progress.places[id];
              if (!isOpen && id !== calls[calls.length]) return null;
              const chosen = screen.id === id;
              return (
                <button
                  key={id}
                  type="button"
                  data-id={id}
                  onClick={() => go({ at: "map", id })}
                  aria-pressed={chosen}
                  className={`pointer-events-auto absolute left-0 top-0 flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-[5px] px-2.5 text-sm font-semibold shadow-[0_2px_8px_rgb(0_0_0/0.5)] ${
                    chosen
                      ? "z-10 bg-[#ffd66b] text-[#241b0c]"
                      : "bg-[#171b21]/90 text-[#f4efe4] hover:bg-[#2a3038]"
                  }`}
                >
                  {id === NIGHT ? "Tonight's alarm" : NAMES[id].name}
                  {best && <span className="opacity-75">{best.brass}/3</span>}
                </button>
              );
            })}
        </div>
      )}

      {at === "title" && (
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0b0f14]/90 via-[#0b0f14]/55 to-transparent px-5 pb-7 pt-28 sm:px-10 sm:pb-10">
          <h2 className="font-heading text-5xl leading-none sm:text-7xl">High Pressure</h2>
          <p className="mt-3 max-w-[44ch] text-[17px] text-white/90">
            {progress.ended
              ? "The old light is burning, and Tinderwick sleeps. Mostly."
              : "Tinderwick keeps catching fire. You're the smallest one at the station, and you have the biggest hose."}
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="button"
              className={lobbyUi.button}
              onClick={() => {
                void sounds.current?.wake();
                if (Object.keys(progress.places).length === 0) void begin("bakery");
                else go({ at: "map", id: calls.find((id) => !progress.places[id]) ?? NIGHT });
              }}
            >
              {Object.keys(progress.places).length === 0 ? "Answer the bell" : "Back to work"}
            </button>
            <button
              type="button"
              className={`${lobbyUi.secondaryButton} !text-white !ring-white/50 hover:!bg-white/10`}
              onClick={() => setSettings(true)}
            >
              Settings
            </button>
          </div>
        </div>
      )}

      {at === "map" && (
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0b0f14]/95 via-[#0b0f14]/80 to-transparent px-4 pb-5 pt-16 sm:px-8 sm:pb-7">
          <Card
            id={screen.id}
            best={screen.id === NIGHT ? progress.nights[tonight] : progress.places[screen.id]}
            night={{ n: nightNumber(tonight), run: streak(progress, tonight) }}
          />
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" className={lobbyUi.button} onClick={() => void begin(screen.id)}>
              {(screen.id === NIGHT ? progress.nights[tonight] : progress.places[screen.id])
                ? "Go again"
                : "Go"}
            </button>
            <button
              type="button"
              className={`${lobbyUi.secondaryButton} !text-white !ring-white/50 hover:!bg-white/10`}
              onClick={() => setSettings(true)}
            >
              Settings
            </button>
            <span className="ml-auto flex items-center gap-1.5 text-sm text-white/85">
              <Helmet on className="size-5" />
              {Object.values(progress.places).reduce((s, b) => s + b.brass, 0)} of{" "}
              {ORDER.length * 3}
            </span>
          </div>
        </div>
      )}

      {at === "pause" && (
        <Sheet label="Paused">
          <h2 className="font-heading text-3xl">Paused</h2>
          <p className="mt-1 text-white/80">
            {screen.id === NIGHT ? "Tonight's alarm" : NAMES[screen.id].name}
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" className={lobbyUi.button} onClick={resume}>
              Carry on
            </button>
            <button
              type="button"
              className={ghost}
              onClick={() => {
                sounds.current?.pause(false);
                void begin(screen.id);
              }}
            >
              Start again
            </button>
            <button type="button" className={ghost} onClick={leave}>
              Leave the call
            </button>
            {stage.full && (
              <button type="button" className={ghost} onClick={stage.exit}>
                Exit full screen
              </button>
            )}
          </div>
          <Hands touch={touch} />
          <Options progress={progress} change={change} />
        </Sheet>
      )}

      {at === "done" && (
        <Sheet label="How it went">
          <Outcome
            id={screen.id}
            result={screen.result}
            best={screen.best}
            tonight={tonight}
            run={streak(progress, tonight)}
            copied={copied}
            onCopy={(text) => {
              void navigator.clipboard?.writeText(text).then(
                () => setCopied(true),
                () => {},
              );
            }}
          />
          <div className="mt-5 flex flex-wrap gap-3">
            {screen.result.brass > 0 ? (
              <button type="button" className={lobbyUi.button} onClick={leave}>
                Back to town
              </button>
            ) : (
              <button
                type="button"
                className={lobbyUi.button}
                onClick={() => void begin(screen.id)}
              >
                Try again
              </button>
            )}
            <button
              type="button"
              className={ghost}
              onClick={() => (screen.result.brass > 0 ? void begin(screen.id) : leave())}
            >
              {screen.result.brass > 0 ? "Go again" : "Back to town"}
            </button>
          </div>
        </Sheet>
      )}

      {at === "ending" && (
        <div className="absolute inset-x-0 bottom-0 max-h-full overflow-y-auto bg-gradient-to-t from-[#0b0f14] from-30% via-[#0b0f14]/90 via-75% to-transparent px-5 pb-8 pt-24 sm:px-10">
          <h2 className="font-heading text-4xl sm:text-5xl">The light is lit</h2>
          <div className="mt-3 max-w-[58ch] space-y-2 text-[16px] leading-relaxed text-white/90">
            <p>
              A fire salamander hatches in a fire and never stops being cold. This one fell out of a
              firebox, somewhere on the forest line, and went looking for anywhere warm.
            </p>
            <p>An oven. A paint shop. The footlights. A funnel. It never meant any of it.</p>
            <p>
              Now it sleeps in the old lighthouse, curled round the lamp, and the lamp has not gone
              out since. The ships are pleased. Mr Crumb sends it a loaf on Fridays. It likes them
              burnt.
            </p>
            <p className="text-white/75">
              {Object.values(progress.places).reduce((s, b) => s + b.brass, 0)} of{" "}
              {ORDER.length * 3} brass helmets,{" "}
              {Object.values(progress.places).filter((b) => b.tortoise).length} of {ORDER.length}{" "}
              tortoises. They were all the same tortoise.
            </p>
          </div>
          <button
            type="button"
            className={`${lobbyUi.button} mt-5`}
            onClick={() => go({ at: "map", id: NIGHT })}
          >
            Back to town
          </button>
        </div>
      )}

      {settings && at !== "pause" && (
        <Sheet label="Settings" onClose={() => setSettings(false)}>
          <h2 className="font-heading text-3xl">Settings</h2>
          <Options progress={progress} change={change} />
          <Hands touch={touch} />
          <button
            type="button"
            className={`${lobbyUi.button} mt-5`}
            onClick={() => setSettings(false)}
          >
            Done
          </button>
        </Sheet>
      )}

      {/* Sound and the way out of full screen stay put. */}
      {!inPlay && (
        <div className="absolute right-3 top-3 flex gap-2">
          <button
            type="button"
            onClick={() => setSoundOn(!soundOn)}
            aria-label={soundOn ? "Sound on" : "Sound off"}
            aria-pressed={soundOn}
            className="grid size-11 place-items-center rounded-[5px] bg-black/45 hover:bg-black/60"
          >
            <Speaker on={soundOn} className="size-5" />
          </button>
          {stage.full && (
            <button
              type="button"
              onClick={stage.exit}
              className="h-11 rounded-[5px] bg-black/45 px-3 text-sm font-semibold hover:bg-black/60"
            >
              Exit full screen
            </button>
          )}
        </div>
      )}

      <div
        ref={curtain}
        className={`absolute inset-0 grid place-items-center bg-[#0d1117] transition-opacity duration-200 ${at === "loading" ? "" : "pointer-events-none"}`}
      >
        {at === "loading" && (
          <div className="text-center">
            <Dial />
            <p className="mt-3 text-white/85" role="status">
              {screen.what}
            </p>
          </div>
        )}
        {at === "error" && (
          <div className="pointer-events-auto max-w-[36ch] px-6 text-center">
            <p className="font-semibold">The pump won't start.</p>
            <p className="mt-1 text-white/80">{screen.why}</p>
            <button
              type="button"
              className={`${lobbyUi.button} mt-4`}
              onClick={() => location.reload()}
            >
              Try again
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

const V = new THREE.Vector3();
const W = new THREE.Vector3();
const V2 = new THREE.Vector3();
const ghost = `${lobbyUi.secondaryButton} !text-white !ring-white/50 hover:!bg-white/10`;

function Dial() {
  return (
    <svg viewBox="0 0 72 72" className="mx-auto size-16" aria-hidden>
      <circle cx="36" cy="36" r="33" fill="#c9a14a" />
      <circle cx="36" cy="36" r="29" fill="#f3ead4" />
      <g
        className="motion-safe:animate-[spin_2.4s_ease-in-out_infinite_alternate]"
        style={{ transformOrigin: "36px 36px" }}
      >
        <path d="M34.300 42 36 11l1.700 31z" fill="#23201c" />
      </g>
      <circle cx="36" cy="36" r="4" fill="#23201c" />
    </svg>
  );
}

function Sheet({
  children,
  label,
  onClose,
}: {
  children: React.ReactNode;
  label: string;
  onClose?: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus();
  }, []);
  return (
    <div
      className="absolute inset-0 z-20 flex overflow-y-auto overscroll-contain bg-[#0b0f14]/60 p-4"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose?.();
      }}
      role="presentation"
    >
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-label={label}
        className="m-auto w-full max-w-[460px] rounded-md bg-[#171c23] p-5 shadow-[0_12px_40px_rgb(0_0_0/0.6)] outline-none sm:p-6"
      >
        {children}
      </div>
    </div>
  );
}

function Row({ best }: { best: Best | undefined }) {
  return (
    <span
      className="flex items-center gap-1"
      role="img"
      aria-label={`${best?.brass ?? 0} of 3 brass helmets${best?.tortoise ? ", tortoise found" : ""}`}
    >
      {[1, 2, 3].map((n) => (
        <Helmet key={n} on={(best?.brass ?? 0) >= n} className="size-7" />
      ))}
      <Tortoise on={!!best?.tortoise} className="ml-1.5 size-7" />
    </span>
  );
}

function Card({
  id,
  best,
  night,
}: {
  id: string;
  best: Best | undefined;
  night: { n: number; run: number };
}) {
  const isNight = id === NIGHT;
  const place = isNight ? null : NAMES[id];
  return (
    <div>
      <h2 className="font-heading text-3xl sm:text-4xl">
        {place ? place.name : `Alarm ${night.n}`}
      </h2>
      <p className="mt-1 max-w-[52ch] text-white/85">
        {place
          ? place.about
          : `A new street every night, the same for everyone.${night.run > 1 ? ` You've answered ${night.run} nights in a row.` : ""}`}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/80">
        <Row best={best} />
        {best && (
          <span>
            Best {clock(best.time)}, {share(best.kept)} standing
          </span>
        )}
      </div>
    </div>
  );
}

function Outcome({
  id,
  result: r,
  best,
  tonight,
  run,
  copied,
  onCopy,
}: {
  id: string;
  result: Result;
  best: Best | undefined;
  tonight: string;
  run: number;
  copied: boolean;
  onCopy: (text: string) => void;
}) {
  const p = useMemo(() => (id === NIGHT ? nightPlace(tonight) : placeById(id)), [id, tonight]);
  const won = r.brass > 0;
  const finale = id === "lighthouse";
  const text = `High Pressure, alarm ${nightNumber(tonight)}: ${r.brass} of 3 brass, ${share(r.kept)} standing, ${clock(r.time)}${r.catches ? `, ${r.catches} caught in the blanket` : ""}`;
  return (
    <>
      <h2 className="font-heading text-3xl">
        {won
          ? r.brass === 3
            ? "Beautifully done"
            : r.brass === 2
              ? "Good work"
              : "It's out"
          : "Past saving"}
      </h2>
      <p className="mt-1 text-white/80">
        {won ? p.name : `Everyone's out of ${p.name}, but there isn't much of it left.`}
      </p>
      {won && (
        <div className="mt-4 flex items-center gap-2">
          {[1, 2, 3].map((n) => (
            <Helmet key={n} on={r.brass >= n} className="size-12" />
          ))}
        </div>
      )}
      <dl className="mt-4 divide-y divide-white/10 border-y border-white/10 text-[15px]">
        <Line name="Everyone out, fire out" value={won ? "Yes" : "No"} good={won} />
        {!finale && (
          <Line
            name={`Nobody cross, ${share(p.keep)} standing`}
            value={`${r.cross === 0 ? "Nobody" : r.cross} cross, ${share(r.kept)}`}
            good={won && r.cross === 0 && r.kept >= p.keep}
          />
        )}
        <Line name={`Inside ${clock(p.par)}`} value={clock(r.time)} good={won && r.time <= p.par} />
        <Line
          name="Mr Bunting, the tortoise"
          value={r.tortoise ? "Found him" : "Not seen"}
          good={r.tortoise}
        />
        {r.catches > 0 && <Line name="Thrown and caught" value={String(r.catches)} good />}
      </dl>
      {best && won && r.time < best.time && (
        <p className="mt-3 text-sm text-white/80">Your quickest yet. It was {clock(best.time)}.</p>
      )}
      {id === NIGHT && won && (
        <div className="mt-3 flex items-center gap-3 text-sm">
          <button
            type="button"
            className={`${lobbyUi.quietButton} !text-white !ring-white/40 hover:!bg-white/10`}
            onClick={() => onCopy(text)}
          >
            {copied ? "Copied" : "Copy result"}
          </button>
          {run > 1 && <span className="text-white/80">{run} nights in a row</span>}
        </div>
      )}
    </>
  );
}

function Line({ name, value, good }: { name: string; value: string; good: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className="text-white/75">{name}</dt>
      <dd className={`text-right font-semibold ${good ? "text-[#b9e0a5]" : "text-white/85"}`}>
        {value}
      </dd>
    </div>
  );
}

function Hands({ touch }: { touch: boolean }) {
  const rows = touch
    ? [
        ["Left thumb", "Run, and lean in the air"],
        ["Right thumb", "Look round; hold a button and drag to do both"],
        ["Fly", "Nozzle down. Water lands under you"],
        ["Spray", "At the ring. It kicks you back"],
        ["Whirl", "Let go of the hose. Two seconds at most"],
      ]
    : [
        ["W A S D, mouse", "Run and lean, look round"],
        ["Left button, or J", "Spray at the ring. It kicks you back"],
        ["Space, or right button", "Fly. Water lands under you"],
        ["Shift, or K", "Whirl. Two seconds at most"],
        ["F, or L", "Throw who you're carrying"],
        ["Arrow keys", "Look round without a mouse"],
      ];
  return (
    <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      {rows.map(([a, b]) => (
        <div key={a} className="contents">
          <dt className="font-semibold">{a}</dt>
          <dd className="text-white/75">{b}</dd>
        </div>
      ))}
    </dl>
  );
}

function Options({
  progress,
  change,
}: {
  progress: Progress;
  change: (q: Partial<Progress["settings"]>) => void;
}) {
  const s = progress.settings;
  const { soundOn, setSoundOn } = useTheme();
  const chip = (on: boolean) =>
    `min-h-10 rounded-[4px] px-3 text-sm font-medium ring-1 ring-inset ${on ? "bg-[#f4efe4] text-[#171c23] ring-[#f4efe4]" : "text-white ring-white/35 hover:bg-white/10"}`;
  const pick = <T extends string | number | boolean>(
    name: string,
    now: T,
    all: [T, string][],
    set: (v: T) => void,
  ) => (
    <fieldset className="mt-3">
      <legend className="mb-1.5 text-sm font-medium text-white/75">{name}</legend>
      <div className="flex flex-wrap gap-1.5">
        {all.map(([v, label]) => (
          <button
            key={label}
            type="button"
            aria-pressed={now === v}
            className={chip(now === v)}
            onClick={() => set(v)}
          >
            {label}
          </button>
        ))}
      </div>
    </fieldset>
  );
  return (
    <div className="mt-4">
      {pick(
        "Picture",
        s.level,
        [
          ["auto", "Automatic"],
          ["low", "Low"],
          ["medium", "Medium"],
          ["high", "High"],
        ],
        (level) => change({ level }),
      )}
      {pick(
        "Look speed",
        s.look,
        [
          [0.65, "Slow"],
          [1, "Normal"],
          [1.5, "Fast"],
        ],
        (look) => change({ look }),
      )}
      {pick(
        "Up and down",
        s.flipY,
        [
          [false, "Normal"],
          [true, "Flipped"],
        ],
        (flipY) => change({ flipY }),
      )}
      {pick(
        "Help with aiming",
        s.help,
        [
          [true, "On"],
          [false, "Off"],
        ],
        (help) => change({ help }),
      )}
      {pick(
        "Camera",
        s.calm,
        [
          [false, "Lively"],
          [true, "Calm: no shake or stretch"],
        ],
        (calm) => change({ calm }),
      )}
      {pick(
        "Sound",
        soundOn,
        [
          [true, "On"],
          [false, "Off"],
        ],
        setSoundOn,
      )}
    </div>
  );
}
