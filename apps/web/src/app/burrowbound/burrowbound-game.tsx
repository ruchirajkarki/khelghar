"use client";

import {
  CHAPTERS,
  type Daily,
  dailyDig,
  dailyNumber,
  Game,
  type GameEvent,
  len,
  type Speaker,
  storyFrom,
  TICK,
  type ToolId,
  type V3,
} from "@khelghar/burrowbound";
import { useCallback, useEffect, useRef, useState } from "react";
import { useGameStage, useImmersiveStage } from "@/components/game-stage";
import { lobbyUi } from "@/components/lobby/ui";
import { useTheme } from "@/components/theme/theme-provider";
import { countVisit } from "@/lib/count-play";
import { Controls, type Press } from "./controls";
import { ChapterList, DailyCard, Face, Keys, NAMES, Settings, Sheet } from "./panels";
import {
  clock,
  fresh,
  keepProgress,
  LAMPS,
  lampFor,
  loadProgress,
  type Save,
  wayOf,
  wholeTrail,
} from "./progress";
import { guessLevel, LEVELS, type Level } from "./quality";
import { Sounds } from "./sounds";
import { Stage } from "./stage";

type Screen = "title" | "play" | "party" | "end" | "dayend";
type Panel = null | "pause" | "chapters" | "settings" | "daily";
const TOOL_NAMES: Record<ToolId, string> = {
  winch: "Winch",
  pump: "Pump",
  sonar: "Ping",
  ice: "Ice",
  legs: "Legs",
};
const WHY: Record<string, string> = {
  digger: "Bitten through.",
  worm: "Shoved about too much.",
  rock: "Under the rocks.",
  blast: "Too close to the bang.",
  arm: "Swatted.",
  lava: "Too hot to hold.",
  surge: "It caught you.",
  water: "Out of breath.",
  fall: "That was a long way down.",
};
const TOTAL_FINDS = 16;

interface Line {
  id: number;
  who: Speaker;
  text: string;
}

export function BurrowboundGame() {
  const { soundOn } = useTheme();
  const { full, enter, exit } = useGameStage();
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const pad = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const sounds = useRef<Sounds | null>(null);
  const controls = useRef<Controls | null>(null);
  const game = useRef<Game | null>(null);
  const day = useRef<Daily | null>(null);
  const save = useRef<Save>(fresh());
  const startedAt = useRef(1);
  const paused = useRef(false);
  const screenNow = useRef<Screen>("title");

  const [screen, setScreen] = useState<Screen>("title");
  const [panel, setPanel] = useState<Panel>(null);
  const [part, setPart] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [going, setGoing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [lost, setLost] = useState(false);
  const [goal, setGoal] = useState("");
  const [line, setLine] = useState<Line | null>(null);
  const [card, setCard] = useState<{ id: number; title: string; text: string } | null>(null);
  const [towed, setTowed] = useState<string | null>(null);
  const [tools, setTools] = useState<ToolId[]>([]);
  const [tool, setTool] = useState<ToolId | null>(null);
  const [wanted, setWanted] = useState<ToolId | null>(null);
  const [level, setLevel] = useState<Level>("medium");
  const [calm, setCalm] = useState(false);
  const [flip, setFlip] = useState(false);
  const [data, setData] = useState<Save>(fresh());
  const [hint, setHint] = useState(false);
  const [result, setResult] = useState<{ seconds: number; lamp: number } | null>(null);
  const [copied, setCopied] = useState(false);

  // Things that change every frame are written straight to the page.
  const bars = useRef<Record<string, HTMLElement | null>>({});
  const marker = useRef<HTMLDivElement>(null);
  const farText = useRef<HTMLSpanElement>(null);
  const aimRing = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const ringEl = useRef<HTMLDivElement>(null);
  const clockEl = useRef<HTMLSpanElement>(null);
  const pulse = useRef(0);

  useImmersiveStage(screen !== "title");

  const store = useCallback(() => {
    keepProgress(save.current);
    setData({ ...save.current });
  }, []);
  const go = useCallback((s: Screen) => {
    screenNow.current = s;
    setScreen(s);
    if (controls.current) {
      controls.current.enabled = s === "play";
      controls.current.release();
    }
  }, []);

  const heard = useCallback(
    (e: GameEvent) => {
      const g = game.current;
      if (!g) return;
      switch (e.kind) {
        case "say":
          setLine({ id: Date.now() + Math.random(), who: e.who, text: e.text });
          break;
        case "goal":
          setGoal(e.text);
          setWanted(g.goal?.tool ?? null);
          break;
        case "knock":
          pulse.current = 1;
          break;
        case "joined":
          setTools([...g.rig.tools]);
          setTool(g.tool);
          break;
        case "towed":
          setTowed(WHY[e.why] ?? "Towed back.");
          break;
        case "back":
          setTowed(null);
          setGoal(g.goal?.text ?? "");
          break;
        case "got":
          if (e.what === "find" && e.id && !day.current) {
            if (!save.current.finds.includes(e.id)) save.current.finds.push(e.id);
            store();
            setCard({
              id: Date.now(),
              title: "Something somebody lost",
              text: `${save.current.finds.length} of ${TOTAL_FINDS} found`,
            });
          }
          break;
        case "chapter": {
          const s = save.current;
          s.seconds += e.seconds;
          s.tows += g.tows;
          g.tows = 0;
          s.dug += Math.round(g.rig.dug);
          g.rig.dug = 0;
          if (day.current) {
            const d = day.current;
            const lamp = lampFor(e.seconds, d.par);
            const old = s.daily[d.number];
            if (!old || e.seconds < old.seconds) s.daily[d.number] = { seconds: e.seconds, lamp };
            setResult({ seconds: e.seconds, lamp });
            store();
            break;
          }
          const c = CHAPTERS[e.done - 1];
          if (!s.best[e.done] || e.seconds < s.best[e.done]) s.best[e.done] = e.seconds;
          s.ways[e.done] = wayOf(g.trail.slice(wayFrom.current));
          wayFrom.current = g.trail.length;
          s.chapter = Math.max(s.chapter, e.done + 1);
          store();
          setCard({
            id: Date.now(),
            title: c.name,
            text: `${clock(e.seconds)}. ${LAMPS[lampFor(e.seconds, c.par)]}.`,
          });
          break;
        }
        case "ending":
          setGoal("");
          setLine(null);
          if (day.current) {
            go("dayend");
            stage.current?.setMode("map");
          } else {
            const p = stage.current;
            go("party");
            p?.setMode("party");
            sounds.current?.play("horn", { gain: 0.9 });
            window.setTimeout(() => {
              if (screenNow.current !== "party") return;
              g.trail = wholeTrail(save.current, g, startedAt.current);
              p?.setMode("map");
              go("end");
            }, 13000);
          }
          break;
      }
    },
    [go, store],
  );
  const wayFrom = useRef(0);

  const start = useCallback(
    (what: { chapter?: number; daily?: number }, first = false) => {
      const st = stage.current;
      if (!st) return;
      setPanel(null);
      setCard(null);
      setLine(null);
      setTowed(null);
      setResult(null);
      setCopied(false);
      day.current = what.daily ? dailyDig(what.daily) : null;
      const chapter = what.chapter ?? 1;
      const old = game.current;
      // The title already shows the first chapter waiting to start.
      const same =
        !first &&
        !what.daily &&
        chapter === 1 &&
        old &&
        old.chapter.no === 1 &&
        old.time === 0 &&
        !old.over;
      const g = same && old ? old : new Game(day.current ? day.current.story : storyFrom(chapter));
      game.current = g;
      startedAt.current = chapter;
      wayFrom.current = 0;
      for (const f of g.finds) if (save.current.finds.includes(f.id)) f.got = true;
      if (!same) st.open(g, what.daily ? { daily: what.daily } : { chapter });
      setTools([...g.rig.tools]);
      setTool(g.tool);
      if (first) {
        st.setMode("title");
        go("title");
        return;
      }
      st.setMode("play");
      setGoing(!st.ready);
      setHint(chapter === 1 && !what.daily);
      paused.current = false;
      go("play");
      sounds.current?.wake();
      // A phone needs every pixel; a desktop only needs the game in view.
      if (!full && matchMedia("(pointer: coarse)").matches) enter();
      else root.current?.scrollIntoView({ block: "center" });
    },
    [go, full, enter],
  );

  // Everything with a life of its own.
  // biome-ignore lint/correctness/useExhaustiveDependencies: one life per visit; the callbacks never change.
  useEffect(() => {
    const c = canvas.current;
    const p = pad.current;
    if (!c || !p) return;
    const s = loadProgress();
    save.current = s;
    setData({ ...s });
    const lv = s.level ?? guessLevel();
    const quiet = s.calm ?? matchMedia("(prefers-reduced-motion: reduce)").matches;
    setLevel(lv);
    setCalm(quiet);
    setFlip(s.flip);
    let st: Stage;
    try {
      st = new Stage(c, lv, { calm: quiet });
    } catch {
      setFailed(true);
      return;
    }
    stage.current = st;
    const snd = new Sounds();
    sounds.current = snd;
    const ctl = new Controls(p);
    ctl.flip = s.flip;
    controls.current = ctl;
    st.onLost = () => setLost(true);
    st.onRestored = () => setLost(false);
    start({ chapter: 1 }, true);
    st.load(setPart)
      .then(() => setLoaded(true))
      .catch(() => setFailed(true));

    const size = () => st.resize();
    size();
    const ro = new ResizeObserver(size);
    ro.observe(p);
    window.addEventListener("resize", size);
    const hide = () => {
      if (document.hidden) {
        ctl.release();
        snd.hush();
        if (screenNow.current === "play") {
          paused.current = true;
          setPanel((x) => x ?? "pause");
        }
      } else snd.wake();
    };
    document.addEventListener("visibilitychange", hide);

    // Tests may ask for more steps a frame than a slow machine would get.
    const asked = new URLSearchParams(location.search);
    const pace = Math.min(40, Number(asked.get("pace")) || 1);
    // ...and draw only some of the frames.
    const skip = pace > 1 ? Math.max(1, Number(asked.get("skip")) || 1) : 1;
    let turn = 0;
    (window as unknown as { __knockdeep?: unknown }).__knockdeep = {
      stage: st,
      game: () => game.current,
      save,
      sounds: snd,
    };

    let raf = 0;
    let last = performance.now();
    let left = 0;
    let slow = 0;
    let frames = 0;
    let scale = 1;
    let now: Level = lv;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      const real = Math.min(0.25, (t - last) / 1000);
      last = t;
      const g = game.current;
      if (!g || document.hidden) return;
      const playing = screenNow.current === "play" && !paused.current && st.ready;
      let dt = Math.min(real, 0.05);
      if (playing) {
        setGoing(false);
        left += pace > 1 ? pace * TICK : Math.min(real, 0.085);
        const input = ctl.read(pace > 1 ? pace * TICK : dt);
        let n = 0;
        while (left >= TICK && n < 60) {
          st.mark();
          g.advance(input);
          left -= TICK;
          n++;
          for (const e of g.events) {
            st.on(e);
            snd.event(e, g);
            heard(e);
          }
          g.events.length = 0;
        }
        if (pace > 1) dt = Math.min(0.2, n * TICK);
        if (ctl.isHeld("go") || input.go || input.hard) used();
        if (++turn % skip) {
          st.follow(n * TICK);
          return;
        }
      }
      st.frame(dt, playing ? left / TICK : 1, !playing && screenNow.current === "play");
      snd.update(
        g,
        dt,
        playing || screenNow.current !== "play",
        screenNow.current === "play",
        st.camera,
      );
      hud(g, st, ctl, dt);

      // Drop the picture's cost when frames come slowly, and say nothing about it.
      if (pace === 1 && playing) {
        frames++;
        slow += real;
        if (frames >= 100) {
          const mean = slow / frames;
          frames = 0;
          slow = 0;
          if (mean > 0.027 && mean < 0.24) {
            if (scale > 0.72) {
              scale -= 0.14;
              st.setScale(scale);
            } else if (save.current.level === null && now !== "low") {
              now = LEVELS[LEVELS.indexOf(now) - 1];
              scale = 1;
              st.setScale(1);
              st.setLevel(now);
              setLevel(now);
            }
          } else if (mean < 0.0175 && scale < 1) {
            scale = Math.min(1, scale + 0.07);
            st.setScale(scale);
          }
        }
      }
    };
    let usedYet = false;
    const used = () => {
      if (usedYet) return;
      usedYet = true;
      countVisit("burrowbound");
      window.setTimeout(() => setHint(false), 6000);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("resize", size);
      document.removeEventListener("visibilitychange", hide);
      (window as unknown as { __knockdeep?: unknown }).__knockdeep = undefined;
      ctl.dispose();
      snd.dispose();
      st.dispose();
      stage.current = null;
      sounds.current = null;
      controls.current = null;
      game.current = null;
    };
  }, []);

  const hud = (g: Game, st: Stage, ctl: Controls, dt: number) => {
    const set = (k: string, x: number, hot?: boolean) => {
      const el = bars.current[k];
      if (!el) return;
      el.style.transform = `scaleX(${Math.max(0, Math.min(1, x))})`;
      if (hot !== undefined) el.dataset.hot = String(hot);
    };
    const { rig } = g;
    set("hull", rig.hull / 100, rig.hull < 35);
    set("heat", rig.vent > 0 ? 1 : rig.heat / 100, rig.heat > 75 || rig.vent > 0);
    set("fuel", rig.fuel / 100, rig.fuel < 18);
    set("air", rig.air, rig.air < 0.4);
    const airRow = bars.current.airRow;
    if (airRow) airRow.style.opacity = rig.air < 0.99 || rig.under > 0.5 ? "1" : "0";
    if (clockEl.current && day.current) clockEl.current.textContent = clock(g.clock);
    pulse.current = Math.max(0, pulse.current - dt * 0.9);

    const m = screenNow.current === "play" ? g.mark : null;
    const el = marker.current;
    const box = pad.current;
    if (el && box) {
      if (!m) el.style.opacity = "0";
      else {
        const s = st.project(m);
        const w = box.clientWidth;
        const h = box.clientHeight;
        let x = s.x;
        let y = s.y;
        // Keep it clear of the buttons, which take the bottom of an upright phone.
        const low = w < 640 && h > w ? 0.34 : 0.74;
        const inside = s.front && Math.abs(x) < 0.9 && y < 0.72 && y > -low;
        if (!s.front) {
          x = -x;
          y = -y;
        }
        if (!inside) {
          const k = Math.max(Math.abs(x) / 0.88, y / 0.7, -y / low, 1e-3);
          x /= k;
          y /= k;
        }
        const px = (x * 0.5 + 0.5) * w;
        const py = (0.5 - y * 0.5) * h;
        el.style.opacity = "1";
        el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
        el.style.setProperty("--turn", `${Math.atan2(x, y).toFixed(3)}rad`);
        el.dataset.in = String(inside);
        el.style.setProperty("--ring", String(1 + (1 - pulse.current) * 1.5));
        el.style.setProperty("--glow", String(pulse.current));
        const d = len([m[0] - rig.p[0], m[1] - rig.p[1], m[2] - rig.p[2]] as V3);
        if (farText.current) farText.current.textContent = `${Math.round(d)} m`;
      }
    }
    const a = aimRing.current;
    if (a && box) {
      const holding = screenNow.current === "play" && g.tool === "winch" && ctl.isHeld("tool");
      const keys = g.input.tool && g.tool === "winch";
      if (holding || keys) {
        const t = g.aim();
        if (t.hit) {
          const s = st.project(t.hit);
          a.style.opacity = s.front ? "1" : "0";
          a.style.transform = `translate(${((s.x * 0.5 + 0.5) * box.clientWidth).toFixed(1)}px, ${((0.5 - s.y * 0.5) * box.clientHeight).toFixed(1)}px)`;
        } else a.style.opacity = "0";
      } else a.style.opacity = "0";
    }
    const k = knob.current;
    const r = ringEl.current;
    if (k && r) {
      const t = ctl.thumb;
      r.style.opacity = t ? "1" : "0";
      if (t) {
        r.style.transform = `translate(${t.x}px, ${t.y}px)`;
        k.style.transform = `translate(${t.dx}px, ${t.dy}px)`;
      }
    }
  };

  useEffect(() => sounds.current?.setOn(soundOn), [soundOn]);

  // Lines and cards leave by themselves.
  useEffect(() => {
    if (!line) return;
    const t = window.setTimeout(() => setLine(null), 2600 + line.text.length * 62);
    return () => window.clearTimeout(t);
  }, [line]);
  useEffect(() => {
    if (!card) return;
    const t = window.setTimeout(() => setCard(null), 4600);
    return () => window.clearTimeout(t);
  }, [card]);

  const pause = useCallback((on: boolean) => {
    paused.current = on;
    controls.current?.release();
    setPanel(on ? "pause" : null);
    if (on) sounds.current?.hush();
    else sounds.current?.wake();
  }, []);

  const pickTool = useCallback((t: ToolId) => {
    const g = game.current;
    if (!g?.rig.tools.includes(t)) return;
    g.tool = t;
    setTool(t);
    setWanted((w) => (w === t ? null : w));
    sounds.current?.play("tick", { gain: 0.5 });
  }, []);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    c.onKey = (k) => {
      if (screenNow.current !== "play") return;
      if (k === "Escape" || k === "KeyP") {
        pause(!paused.current);
        return;
      }
      const g = game.current;
      if (!g || paused.current) return;
      const n = /^Digit([1-5])$/.exec(k);
      if (n) {
        const t = g.rig.tools[Number(n[1]) - 1];
        if (t) pickTool(t);
      }
      if (k === "KeyQ" && g.rig.tools.length > 1 && g.tool) {
        const i = g.rig.tools.indexOf(g.tool);
        pickTool(g.rig.tools[(i + 1) % g.rig.tools.length]);
      }
    };
    c.onFirst = () => sounds.current?.wake();
  }, [pause, pickTool]);

  const leave = () => {
    paused.current = false;
    setPanel(null);
    start({ chapter: 1 }, true);
  };
  const press = (p: Press) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      controls.current?.set(p, true);
    },
    onPointerUp: () => controls.current?.set(p, false),
    onPointerCancel: () => controls.current?.set(p, false),
    onLostPointerCapture: () => controls.current?.set(p, false),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  const today = dailyNumber(Date.now());
  const done = data.chapter > 8;
  const again = data.chapter > 1 && !done;
  const share = () => {
    const d = day.current;
    if (!d || !result) return;
    const text = `Knockdeep, daily dig ${d.number}\n${clock(result.seconds)}, ${LAMPS[result.lamp].toLowerCase()}\n${location.origin}/burrowbound`;
    void navigator.clipboard?.writeText(text).then(
      () => setCopied(true),
      () => {},
    );
  };

  const playing = screen === "play";
  const padBtn =
    "pointer-events-auto flex touch-none select-none items-center justify-center rounded-[10px] bg-[#17110b]/75 font-semibold text-[#f3e6cf] ring-1 ring-[#f3e6cf]/30 active:bg-[#4a2f14]";

  return (
    <div
      ref={root}
      className={`relative w-full select-none overflow-hidden bg-[#0d0906] text-[#f3e6cf] ${full ? "h-full" : "h-[78svh] min-h-[480px] rounded-md"}`}
      data-screen={screen}
    >
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
      <div ref={pad} className="absolute inset-0 touch-none" aria-hidden />

      {playing && (
        <div
          className="pointer-events-none absolute inset-0 z-10"
          style={{
            padding:
              "env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)",
          }}
        >
          <div
            ref={marker}
            className="absolute left-0 top-0 opacity-0 [&[data-in=true]_.arrow]:opacity-0"
            data-in="false"
          >
            <div className="absolute -translate-x-1/2 -translate-y-1/2">
              <span className="block size-3 rounded-full bg-[#ffb765] ring-2 ring-[#2a1807]" />
            </div>
            <div
              className="absolute size-9 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-[#ffb765]"
              style={{ scale: "var(--ring)", opacity: "var(--glow)" }}
            />
            <svg
              className="arrow absolute size-14 -translate-x-1/2 -translate-y-1/2"
              style={{ rotate: "var(--turn)" }}
              viewBox="-28 -28 56 56"
              aria-hidden
            >
              <path
                d="M0 -26 L8 -14 L0 -17 L-8 -14 Z"
                fill="#ffb765"
                stroke="#2a1807"
                strokeWidth="1.5"
              />
            </svg>
            <span
              ref={farText}
              className="absolute top-2.5 -translate-x-1/2 whitespace-nowrap text-sm font-semibold tabular-nums [text-shadow:0_1px_3px_#000,0_0_8px_#000]"
            />
          </div>
          <div ref={aimRing} className="absolute left-0 top-0 opacity-0">
            <svg
              className="size-11 -translate-x-1/2 -translate-y-1/2"
              viewBox="-22 -22 44 44"
              aria-hidden
            >
              <circle
                r="15"
                fill="none"
                stroke="#fff3da"
                strokeWidth="2.5"
                strokeDasharray="14 9.5"
              />
              <circle r="2.5" fill="#fff3da" />
            </svg>
          </div>
          <div ref={ringEl} className="absolute left-0 top-0 opacity-0">
            <span className="absolute size-[116px] -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-[#f3e6cf]/35" />
            <div ref={knob} className="absolute">
              <span className="absolute size-12 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#f3e6cf]/35 ring-1 ring-[#f3e6cf]/60" />
            </div>
          </div>

          <div className="absolute inset-x-2 top-2 flex items-start justify-between gap-2 sm:inset-x-4 sm:top-3">
            <div className="max-w-[min(72%,26rem)] rounded-md bg-[#17110b]/70 px-3 py-2">
              <p className="text-[15px] font-semibold leading-snug" aria-live="polite">
                {goal}
              </p>
              <div className="mt-1.5 grid grid-cols-3 gap-2.5 text-xs text-[#d9c7a8]">
                {(["hull", "heat", "fuel"] as const).map((k) => (
                  <div key={k}>
                    <span>{k[0].toUpperCase() + k.slice(1)}</span>
                    <span className="mt-0.5 block h-1.5 overflow-hidden rounded-[2px] bg-black/60">
                      <span
                        ref={(el) => {
                          bars.current[k] = el;
                        }}
                        className={`block h-full origin-left data-[hot=true]:bg-[#ff5a34] ${k === "hull" ? "bg-[#cfd6cd]" : k === "heat" ? "bg-[#e8923a]" : "bg-[#d7b350]"}`}
                      />
                    </span>
                  </div>
                ))}
              </div>
              <div
                ref={(el) => {
                  bars.current.airRow = el;
                }}
                className="mt-1 flex items-center gap-2 text-xs text-[#bfe0e4] transition-opacity"
                style={{ opacity: 0 }}
              >
                <span>Air</span>
                <span className="block h-1.5 flex-1 overflow-hidden rounded-[2px] bg-black/60">
                  <span
                    ref={(el) => {
                      bars.current.air = el;
                    }}
                    className="block h-full origin-left bg-[#7fc4cf] data-[hot=true]:bg-[#ff5a34]"
                  />
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {day.current && (
                <span
                  ref={clockEl}
                  className="rounded-md bg-[#17110b]/70 px-2.5 py-2 font-semibold tabular-nums"
                />
              )}
              <button
                type="button"
                className={`${padBtn} h-11 px-3.5 text-sm`}
                onClick={() => pause(true)}
              >
                Pause
              </button>
            </div>
          </div>

          {card && (
            <div
              key={card.id}
              className="absolute inset-x-0 top-[30%] flex justify-center px-4 sm:top-[24%] motion-safe:animate-[fade_4.6s_ease-out_forwards]"
            >
              <div className="text-center [text-shadow:0_2px_10px_#000,0_0_2px_#000]">
                <p className="font-heading text-3xl">{card.title}</p>
                <p className="mt-1 tabular-nums">{card.text}</p>
              </div>
            </div>
          )}

          {line && !towed && (
            <div className="absolute inset-x-2 top-[6.75rem] flex justify-center sm:top-auto sm:bottom-6 sm:px-52">
              <div
                key={line.id}
                className="flex max-w-md items-center gap-2.5 rounded-md bg-[#17110b]/85 p-2 pr-3.5"
                aria-live="polite"
              >
                <Face who={line.who} />
                <p className="text-[15px] leading-snug">
                  <span className="mr-1.5 font-semibold text-[#ffc27a]">{NAMES[line.who]}</span>
                  {line.text}
                </p>
              </div>
            </div>
          )}

          {hint && (
            <p className="absolute inset-x-6 bottom-[42%] text-center text-lg font-semibold [text-shadow:0_2px_8px_#000,0_0_3px_#000]">
              <span className="pointer-coarse:hidden">
                Hold the mouse button to dig. Point where you want to go.
              </span>
              <span className="hidden pointer-coarse:inline">
                Hold and pull with your thumb to dig.
              </span>
            </p>
          )}

          <div className="absolute bottom-3 right-3 flex flex-col items-end gap-2 sm:bottom-5 sm:right-5">
            {tools.length > 1 && (
              <div className="pointer-events-auto flex max-w-[12.5rem] flex-wrap justify-end gap-1.5">
                {tools.map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={tool === t}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      pickTool(t);
                    }}
                    onClick={(e) => e.detail === 0 && pickTool(t)}
                    className={`h-10 rounded-[6px] px-3 text-sm font-semibold ring-1 ${tool === t ? "bg-[#f3e6cf] text-[#17110b] ring-[#f3e6cf]" : "bg-[#17110b]/75 ring-[#f3e6cf]/30"} ${wanted === t && tool !== t ? "outline-2 outline-offset-2 outline-[#ffb765]" : ""}`}
                  >
                    {TOOL_NAMES[t]}
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-end gap-2">
              <button type="button" className={`${padBtn} h-14 w-16 text-sm`} {...press("back")}>
                Back
              </button>
              {tool && (
                <button
                  type="button"
                  data-tool-button
                  className={`${padBtn} h-16 w-[4.75rem] text-[15px] ${wanted === tool ? "outline-2 outline-offset-2 outline-[#ffb765]" : ""}`}
                  {...press("tool")}
                >
                  {tool === "legs" ? "Leap" : TOOL_NAMES[tool]}
                </button>
              )}
              <button
                type="button"
                className={`${padBtn} h-[5.25rem] w-[5.25rem] bg-[#7a3a10]/85 text-base ring-[#ffb765]/60 active:bg-[#b3561a]`}
                {...press("hard")}
              >
                Hard
              </button>
            </div>
          </div>

          {towed && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/60">
              <p className="px-6 text-center font-heading text-2xl">
                {towed} Winching you back to the lamp.
              </p>
            </div>
          )}
          {going && !towed && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#0d0906]">
              <p className="font-heading text-2xl">Going down</p>
            </div>
          )}
        </div>
      )}

      {screen === "title" && (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between bg-gradient-to-t from-black/70 via-transparent to-black/25 p-5 sm:p-8">
          <div className="[text-shadow:0_2px_14px_rgb(0_0_0/0.75)]">
            <p className="font-heading text-5xl leading-none sm:text-7xl">Knockdeep</p>
            <p className="mt-2 max-w-sm text-lg leading-snug">
              Six knocks in the dark, one drill, and no wrong way down.
            </p>
          </div>
          {failed ? (
            <p className="pointer-events-auto max-w-sm rounded-md bg-[#17110b]/90 p-3">
              This device couldn't start the 3D picture. Close other tabs and load the page again,
              or try another browser.
            </p>
          ) : loaded ? (
            <div className="pointer-events-auto flex max-w-sm flex-col gap-2.5">
              <button
                type="button"
                className={`${lobbyUi.button} min-h-14 text-lg`}
                onClick={() => start({ chapter: again ? data.chapter : 1 })}
              >
                {again ? `Carry on: ${CHAPTERS[data.chapter - 1].name}` : "Dig"}
              </button>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["daily", "Daily dig"],
                    ["chapters", "Chapters"],
                    ["settings", "Settings"],
                  ] as const
                ).map(([p, name]) => (
                  <button
                    key={p}
                    type="button"
                    className="min-h-11 flex-1 rounded-[5px] bg-[#17110b]/80 px-3 text-sm font-semibold ring-1 ring-[#f3e6cf]/35 hover:bg-[#2b1f13]"
                    onClick={() => setPanel(p)}
                  >
                    {name}
                  </button>
                ))}
              </div>
              {data.finds.length > 0 && (
                <p className="text-sm text-[#d9c7a8]">
                  {data.finds.length} of {TOTAL_FINDS} lost things found
                </p>
              )}
            </div>
          ) : (
            <div className="max-w-xs">
              <p className="mb-1.5 text-sm">Warming up the drill</p>
              <span className="block h-1.5 overflow-hidden rounded-[2px] bg-black/60">
                <span
                  className="block h-full origin-left bg-[#ffb765] transition-transform"
                  style={{ transform: `scaleX(${part})` }}
                />
              </span>
            </div>
          )}
        </div>
      )}

      {screen === "party" && (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-end bg-gradient-to-t from-black/70 to-transparent p-6 sm:p-10">
          <p className="font-heading text-4xl sm:text-5xl">All six, and home by daylight.</p>
          <p className="mt-2 max-w-md text-lg">
            Far below, something very large turns over, and goes back to sleep smiling.
          </p>
        </div>
      )}

      {screen === "end" && (
        <div className="absolute inset-0 z-10 flex flex-col justify-end p-5 sm:justify-center sm:p-10">
          <div className="max-w-sm [text-shadow:0_2px_10px_#000]">
            <p className="font-heading text-4xl">Every way you dug</p>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 tabular-nums">
              <dt className="text-[#d9c7a8]">Crew brought home</dt>
              <dd>6 of 6</dd>
              <dt className="text-[#d9c7a8]">Tunnel cut</dt>
              <dd>{(data.dug / 1000).toFixed(1)} km</dd>
              <dt className="text-[#d9c7a8]">Time underground</dt>
              <dd>{clock(data.seconds)}</dd>
              <dt className="text-[#d9c7a8]">Towed back</dt>
              <dd>{data.tows === 1 ? "Once" : `${data.tows} times`}</dd>
              <dt className="text-[#d9c7a8]">Lost things found</dt>
              <dd>
                {data.finds.length} of {TOTAL_FINDS}
              </dd>
            </dl>
            <p className="mt-3">
              {data.finds.length >= TOTAL_FINDS
                ? "The bear is back with Bryn. She says it was never lost, only exploring."
                : "Some of their things are still down there. Any chapter can be dug again."}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                className={`${lobbyUi.button} min-h-12`}
                onClick={() => setPanel("daily")}
              >
                Today's daily dig
              </button>
              <button
                type="button"
                className="min-h-12 rounded-[5px] bg-[#17110b]/80 px-4 font-semibold ring-1 ring-[#f3e6cf]/35"
                onClick={leave}
              >
                Back to the start
              </button>
            </div>
          </div>
        </div>
      )}

      {screen === "dayend" && result && day.current && (
        <div className="absolute inset-0 z-10 flex flex-col justify-end p-5 sm:justify-center sm:p-10">
          <div className="max-w-sm [text-shadow:0_2px_10px_#000]">
            <p className="text-[#d9c7a8]">Daily dig {day.current.number}</p>
            <p className="font-heading text-5xl tabular-nums">{clock(result.seconds)}</p>
            <p className="mt-1 text-lg">{LAMPS[result.lamp]}</p>
            <p className="mt-2 text-sm text-[#d9c7a8] tabular-nums">
              Gold {clock(day.current.par[0])}, silver {clock(day.current.par[1])}, bronze{" "}
              {clock(day.current.par[2])}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                className={`${lobbyUi.button} min-h-12`}
                onClick={() => start({ daily: day.current?.number })}
              >
                Dig it again
              </button>
              <button
                type="button"
                className="min-h-12 rounded-[5px] bg-[#17110b]/80 px-4 font-semibold ring-1 ring-[#f3e6cf]/35"
                onClick={share}
              >
                {copied ? "Copied" : "Copy result"}
              </button>
              <button
                type="button"
                className="min-h-12 rounded-[5px] bg-[#17110b]/80 px-4 font-semibold ring-1 ring-[#f3e6cf]/35"
                onClick={leave}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {lost && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/80 p-6 text-center">
          <p>The picture was taken away by the browser. It will come back by itself in a moment.</p>
        </div>
      )}

      {panel === "pause" && (
        <Sheet
          title={
            day.current
              ? `Daily dig ${day.current.number}`
              : `${game.current?.chapter.no}. ${game.current?.chapter.name}`
          }
        >
          <p className="mb-3 text-muted">{goal}</p>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              className={`${lobbyUi.button} min-h-12`}
              onClick={() => pause(false)}
            >
              Keep digging
            </button>
            <button
              type="button"
              className={`${lobbyUi.secondaryButton} min-h-12`}
              onClick={() => {
                const g = game.current;
                if (g) g.rig.hull = 0;
                pause(false);
              }}
            >
              Back to the last lamp
            </button>
            <button type="button" className={`${lobbyUi.secondaryButton} min-h-12`} onClick={leave}>
              Leave this dig
            </button>
            {full && (
              <button type="button" className={`${lobbyUi.quietButton} min-h-11`} onClick={exit}>
                Exit full screen
              </button>
            )}
          </div>
          <div className="mt-4">
            <Settings
              level={level}
              calm={calm}
              flip={flip}
              onLevel={changeLevel}
              onCalm={changeCalm}
              onFlip={changeFlip}
            />
          </div>
          <Keys />
        </Sheet>
      )}
      {panel === "chapters" && (
        <Sheet title="Chapters" onClose={() => setPanel(null)}>
          <ChapterList save={data} onPick={(n) => start({ chapter: n })} />
        </Sheet>
      )}
      {panel === "daily" && (
        <Sheet title="Daily dig" onClose={() => setPanel(null)}>
          <DailyCard n={today} score={data.daily[today]} onStart={() => start({ daily: today })} />
        </Sheet>
      )}
      {panel === "settings" && (
        <Sheet title="Settings" onClose={() => setPanel(null)}>
          <Settings
            level={level}
            calm={calm}
            flip={flip}
            onLevel={changeLevel}
            onCalm={changeCalm}
            onFlip={changeFlip}
          />
          <Keys />
        </Sheet>
      )}
    </div>
  );

  function changeLevel(l: Level) {
    save.current.level = l;
    store();
    setLevel(l);
    stage.current?.setLevel(l);
  }
  function changeCalm(on: boolean) {
    save.current.calm = on;
    store();
    setCalm(on);
    if (stage.current) stage.current.comfort.calm = on;
  }
  function changeFlip(on: boolean) {
    save.current.flip = on;
    store();
    setFlip(on);
    if (controls.current) controls.current.flip = on;
  }
}
