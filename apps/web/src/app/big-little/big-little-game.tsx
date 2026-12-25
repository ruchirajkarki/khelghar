"use client";

import {
  CHAPTERS,
  type Chapter,
  dailyRound,
  dayKey,
  dayNumber,
  ENDING,
  Game,
  HUGE,
  Pilot,
  SKILLS,
  STEP,
  TINY,
  WANDER,
} from "@khelghar/big-little";
import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { useImmersiveStage } from "@/components/game-stage";
import { useTheme } from "@/components/theme/theme-provider";
import { countVisit } from "@/lib/count-play";
import { Controls } from "./controls";
import { ChapterMap, Choice, EndCard, Finale, Pause, Title } from "./panels";
import { clock, load, medal, type Progress, save } from "./progress";
import { guessLevel, LEVELS, type Level } from "./quality";
import { Sounds } from "./sounds";
import { WorldView } from "./world-view";

type Screen = "loading" | "title" | "map" | "play" | "pause" | "card" | "finale" | "broken";

interface Hud {
  say: string;
  size: number;
  /** Hits still needed at each size, or null when nobody is fighting. */
  left: [number, number, number] | null;
  puffs: number;
  who: string;
  words: string;
  time: number;
  buttons: number;
  out: string;
  room: [boolean, boolean];
  noise: number;
}
const BLANK: Hud = {
  say: "",
  size: 1,
  left: null,
  puffs: 4,
  who: "",
  words: "",
  time: 0,
  buttons: 0,
  out: "",
  room: [true, true],
  noise: 0,
};

const FELL: Record<string, string> = {
  cat: "Carried home by the scruff",
  sea: "Washed up again",
  spill: "The leaf went under",
  hand: "Picked up and put back",
  puffed: "Out of puff",
  train: "It got away",
  baker: "Shooed out by the baker",
};

export function BigLittleGame() {
  const holder = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const arrow = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const [screen, setScreen] = useState<Screen>("loading");
  const [share, setShare] = useState(0);
  const [hud, setHud] = useState<Hud>(BLANK);
  const [touch, setTouch] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [card, setCard] = useState<{
    chapter: Chapter;
    time: number;
    falls: number;
    found: number;
    record: boolean;
  } | null>(null);
  const [wait, setWait] = useState(false);
  const { soundOn } = useTheme();
  useImmersiveStage(
    screen === "play" || screen === "pause" || screen === "card" || screen === "finale",
  );

  const live = useRef<{
    view: WorldView;
    controls: Controls;
    sounds: Sounds;
    game: Game | null;
    screen: Screen;
    progress: Progress;
    start: (c: Chapter, beat?: number, time?: number, falls?: number) => Promise<void>;
    go: (s: Screen) => void;
  } | null>(null);

  const keep = useCallback((change: (p: Progress) => void) => {
    const l = live.current;
    if (!l) return;
    change(l.progress);
    save(l.progress);
    setProgress({ ...l.progress });
  }, []);

  useEffect(() => {
    const box = holder.current;
    const el = canvas.current;
    if (!box || !el) return;
    let gone = false;
    let raf = 0;
    const kept = load();
    setProgress(kept);
    setTouch(matchMedia("(pointer: coarse)").matches);
    const quiet = matchMedia("(prefers-reduced-motion: reduce)");
    const level: Level = kept.quality === "auto" ? guessLevel() : kept.quality;
    let view: WorldView;
    try {
      view = new WorldView(el, level);
    } catch {
      setScreen("broken");
      return;
    }
    const controls = new Controls(box);
    const sounds = new Sounds();
    controls.onAny = () => {
      sounds.wake();
      setTouch(controls.touch || matchMedia("(pointer: coarse)").matches);
    };
    controls.onLook = (dx, dy) => view.eye.turn(dx, dy);
    view.eye.calm = quiet.matches || kept.calm;

    const go = (s: Screen) => {
      if (!live.current) return;
      live.current.screen = s;
      setScreen(s);
      sounds.setPaused(s === "pause");
      if (s !== "play") controls.clear();
    };
    controls.onPause = () => {
      const s = live.current?.screen;
      if (s === "play") go("pause");
      else if (s === "pause") go("play");
    };

    const start = async (c: Chapter, beat = 0, time = 0, falls = 0) => {
      const l = live.current;
      if (!l) return;
      setWait(true);
      try {
        await view.prepare(
          c.id === "daily" || c.id === "wander" ? "whistle" : c.id,
          c.light,
          () => {},
        );
      } catch {
        if (!gone) go("broken");
        return;
      }
      if (gone) return;
      const g = new Game(c);
      for (const i of l.progress.buttons) g.found.add(i);
      if (beat > 0) g.skipTo(beat, time, falls);
      l.game = g;
      view.play(g);
      setHud({ ...BLANK, say: g.now.say, buttons: g.found.size });
      setWait(false);
      if (c.id !== "title") countVisit("big-little");
      go(c.id === "ending" ? "finale" : "play");
    };
    live.current = {
      view,
      controls,
      sounds,
      game: null,
      screen: "loading",
      progress: kept,
      start,
      go,
    };

    // The title hangs over the town itself.
    const sizeUp = () => {
      const r = box.getBoundingClientRect();
      if (r.width > 0) view.resize(r.width, r.height);
    };
    const watch = new ResizeObserver(sizeUp);
    watch.observe(box);
    sizeUp();
    const next = kept.at
      ? CHAPTERS.find((c) => c.id === kept.at?.chapter)
      : CHAPTERS.find((c) => !kept.best[c.id]);
    view
      .prepare((next ?? CHAPTERS[0]).id, "morning", (s) => {
        if (!gone) setShare(s);
      })
      .then(() => {
        if (gone || !live.current) return;
        const g = new Game(TITLE);
        live.current.game = g;
        view.play(g);
        go("title");
      })
      .catch(() => {
        if (!gone) go("broken");
      });

    let last = performance.now();
    let left = 0;
    let slow = 0;
    let _beats = 0;
    let shown = 0;
    const v = new THREE.Vector3();

    const tick = () => {
      const l = live.current;
      const g = l?.game;
      if (!l || !g) return;
      const input =
        l.screen === "play"
          ? controls.read(view.heading())
          : { mx: 0, mz: 0, jump: false, size: 0 as const, hand: false };
      const beat = g.beat;
      const found = g.found.size;
      g.step(input);
      for (const e of g.events) {
        view.hear(e);
        if (l.screen === "play" || l.screen === "finale") sounds.hear(g, e, view.heading());
        if (e.type === "size" && l.screen === "play") navigator.vibrate?.(e.to === HUGE ? 35 : 12);
      }
      if (g.found.size !== found) keep((p) => (p.buttons = [...g.found]));
      if (g.beat !== beat && g.chapter.number > 0)
        keep(
          (p) => (p.at = { chapter: g.chapter.id, beat: g.beat, time: g.clock, falls: g.falls }),
        );
      if (g.done) finish(g);
    };

    const finish = (g: Game) => {
      const c = g.chapter;
      if (c.id === "title" || c.id === "wander") return;
      if (c.id === "ending") {
        keep((p) => (p.ended = true));
        live.current?.go("map");
        const t = new Game(TITLE);
        if (live.current) live.current.game = t;
        view.play(t);
        return;
      }
      let record = false;
      const day = dayKey(new Date());
      keep((p) => {
        const table = c.id === "daily" ? p.days : p.best;
        const id = c.id === "daily" ? day : c.id;
        const was = table[id];
        record = !was || g.clock < was.time;
        if (record) table[id] = { time: +g.clock.toFixed(1), falls: g.falls };
        if (c.id === "daily" && p.lastDay !== day) {
          p.streak = p.lastDay && dayNumber(day) - dayNumber(p.lastDay) === 1 ? p.streak + 1 : 1;
          p.lastDay = day;
        }
        if (p.at?.chapter === c.id) p.at = null;
      });
      setCard({ chapter: c, time: g.clock, falls: g.falls, found: g.found.size, record });
      live.current?.go("card");
    };

    const paint = (now: number) => {
      raf = requestAnimationFrame(paint);
      const l = live.current;
      if (!l || document.hidden) {
        last = now;
        return;
      }
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      const g = l.game;
      if (!g) return;
      const probe = window.__bigLittle;
      const paused = l.screen === "pause" || l.screen === "map";
      if (probe?.hurry) {
        for (let i = 0; i < probe.hurry && l.game === g && l.screen === "play"; i++) {
          probe.each?.();
          tick();
        }
      } else if (!paused) {
        left = Math.min(left + dt, STEP * 6);
        while (left >= STEP) {
          left -= STEP;
          probe?.each?.();
          tick();
        }
      }
      if (l.game !== g) return;
      if (l.screen === "title" || l.screen === "map") {
        // Drift round the harbour.
        const a = now / 26000;
        TITLE_CUT.at = [0, 5, 2];
        TITLE_CUT.from = [
          Math.sin(a * 0.9) * 13,
          5.5 + Math.sin(a * 1.7) * 1.4,
          41 + Math.cos(a) * 5,
        ];
        g.cut = TITLE_CUT;
        g.cutLeft = 0.5;
      }
      view.draw(paused ? 0 : Math.max(dt, probe?.hurry ? 0.05 : 0), 1);
      if (l.screen === "play" || l.screen === "finale") sounds.surround(g);
      point(g);
      // Frames too slow for too long: draw less.
      if (l.progress.quality === "auto" && !probe && dt < 0.2) {
        slow = dt > 0.03 ? slow + dt : Math.max(0, slow - dt * 0.5);
        if (slow > 3.5) {
          slow = 0;
          const i = LEVELS.indexOf(view.quality_);
          if (i > 0) {
            view.setLevel(LEVELS[i - 1]);
            sizeUp();
          }
        }
      }
      if (knob.current) {
        const s = controls.stick;
        knob.current.style.opacity = s.on ? "1" : "0";
        if (s.on) {
          knob.current.style.transform = `translate(${s.x - 60}px, ${s.y - 60}px)`;
          (knob.current.firstElementChild as HTMLElement).style.transform =
            `translate(${s.dx * 38}px, ${s.dy * 38}px)`;
        }
      }
      if (now - shown > 110) {
        shown = now;
        _beats++;
        const d = g.duel && !g.duel.beaten ? g.duel : null;
        const h = g.hero;
        setHud((was) => {
          const next: Hud = {
            say: g.now.say,
            size: h.size,
            left: d ? [d.left(0), d.left(1), d.left(2)] : null,
            puffs: g.puffs,
            who: g.cut?.who ?? "",
            words: g.cut?.text ?? "",
            time: Math.floor(g.clock),
            buttons: g.found.size,
            out: g.out > 0 ? (FELL[g.outWhy] ?? "") : "",
            room: [
              h.size > TINY && h.allowed[(h.size - 1) as 0 | 1 | 2],
              h.size < HUGE && h.allowed[(h.size + 1) as 0 | 1 | 2],
            ],
            noise: Math.round((g.n.noise ?? 0) * 4) / 4,
          };
          return JSON.stringify(next) === JSON.stringify(was) ? was : next;
        });
      }
    };

    /** The arrow at the edge of the screen, or the ring over the place itself. */
    const point = (g: Game) => {
      const a = arrow.current;
      if (!a) return;
      const q =
        g.duel && !g.duel.beaten
          ? { x: g.duel.x, y: g.duel.y + g.duel.shown * 1.15, z: g.duel.z }
          : g.runner
            ? { x: g.runner.x, y: g.runner.y + g.runner.leg.tall * 1.25, z: g.runner.z }
            : g.goal();
      const s = live.current?.screen;
      if (!q || s !== "play" || g.cut || g.ride || g.out > 0) {
        a.style.opacity = "0";
        return;
      }
      const h = g.hero;
      const lift = g.duel || g.runner ? 0 : Math.max(h.shown * 0.5, 0.05);
      v.set(q.x, q.y + lift, q.z).project(view.eye.camera);
      const w = box.clientWidth;
      const tall = box.clientHeight;
      const behind = v.z > 1;
      let x = (v.x * 0.5 + 0.5) * w;
      let y = (-v.y * 0.5 + 0.5) * tall;
      if (behind) {
        x = w - x;
        y = tall;
      }
      const m = 34;
      const top = 84;
      const bottom = matchMedia("(pointer: coarse)").matches ? 190 : 60;
      const cx = Math.min(w - m, Math.max(m, x));
      const cy = Math.min(tall - bottom, Math.max(top, y));
      const off = behind || cx !== x || cy !== y;
      const turn = off ? Math.atan2(y - cy || (behind ? 1 : 0), x - cx) - Math.PI / 2 : 0;
      a.style.opacity = "1";
      a.style.transform = `translate(${cx}px, ${cy}px) rotate(${turn}rad)`;
    };
    raf = requestAnimationFrame(paint);

    const hide = () => {
      if (document.hidden) {
        controls.clear();
        if (live.current?.screen === "play") go("pause");
        sounds.setPaused(true);
      } else if (live.current?.screen !== "pause") sounds.setPaused(false);
    };
    document.addEventListener("visibilitychange", hide);
    if (location.hash === "#probe")
      window.__bigLittle = {
        state: live,
        hurry: 0,
        pilot: (skill = "expert") => new Pilot(SKILLS[skill], 1),
        chapters: CHAPTERS,
        special: { daily: () => dailyRound(dayKey(new Date())), ending: ENDING, wander: WANDER },
      };
    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", hide);
      watch.disconnect();
      controls.dispose();
      sounds.dispose();
      view.dispose();
      live.current = null;
      if (window.__bigLittle) window.__bigLittle = undefined;
    };
  }, [keep]);

  useEffect(() => {
    live.current?.sounds.setOn(soundOn);
  }, [soundOn]);

  const p = progress;
  const l = live.current;
  const begin = (c: Chapter) => {
    l?.sounds.wake();
    l?.sounds.play("tap");
    void l?.start(c);
  };
  const resume = () => {
    l?.sounds.wake();
    const c = p?.at && CHAPTERS.find((q) => q.id === p.at?.chapter);
    if (c && p?.at) void l?.start(c, p.at.beat, p.at.time, p.at.falls);
    else begin(CHAPTERS.find((q) => !p?.best[q.id]) ?? CHAPTERS[0]);
  };
  const toMap = () => {
    const g = new Game(TITLE);
    if (l) {
      l.game = g;
      l.view.play(g);
      l.sounds.silence();
      l.go("map");
    }
  };

  return (
    <div
      ref={holder}
      className="relative h-[82svh] min-h-[460px] w-full touch-none select-none overflow-hidden rounded-md bg-[#25323a] text-[#fff8ea] [[data-stage-immersive]_&]:h-dvh [[data-stage-immersive]_&]:rounded-none"
    >
      <canvas
        ref={canvas}
        className="absolute inset-0 h-full w-full"
        aria-label="Big Little, a game played in a little harbour town"
      />

      {(screen === "play" || screen === "finale") && (
        <div
          className={`pointer-events-none absolute inset-x-0 z-10 bg-[#10171b] transition-[height] duration-300 ${hud.words ? "h-[7%]" : "h-0"} top-0`}
        />
      )}
      {(screen === "play" || screen === "finale") && hud.words && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-[#0b1013]/90 to-transparent px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-14 text-center">
          {hud.who && <p className="text-sm font-semibold text-[#ffd98a]">{hud.who}</p>}
          <p className="mx-auto mt-1 max-w-[34ch] text-balance text-lg leading-snug sm:max-w-[60ch] sm:text-xl">
            {hud.words}
          </p>
        </div>
      )}

      {screen === "play" && (
        <>
          <div
            ref={arrow}
            className="pointer-events-none absolute left-0 top-0 z-10 opacity-0"
            aria-hidden
          >
            <svg
              width="28"
              height="30"
              viewBox="-14 -15 28 30"
              className="-ml-[14px] -mt-[30px] drop-shadow-[0_1px_2px_rgb(0_0_0/0.7)]"
            >
              <title>This way</title>
              <path
                d="M0 13 L-11 -6 Q0 0 11 -6 Z"
                fill="#ffd36b"
                stroke="#3a2608"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          {!hud.words && (
            <div className="pointer-events-none absolute left-0 right-16 top-0 z-10 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:p-4">
              {hud.say && (
                <p
                  className="inline-block max-w-[30ch] rounded-[5px] bg-[#10181c]/75 px-3 py-1.5 text-[15px] font-medium leading-snug sm:max-w-[52ch] sm:text-base"
                  aria-live="polite"
                >
                  {hud.say}
                </p>
              )}
              {hud.left && (
                <div className="mt-2 flex items-end gap-3">
                  <Marks left={hud.left} size={hud.size} />
                  <p className="text-sm tabular-nums" aria-label={`${hud.puffs} breaths left`}>
                    <span className="flex gap-1">
                      {[0, 1, 2, 3].map((i) => (
                        <span
                          key={i}
                          className={`block h-2.5 w-2.5 rounded-full ring-1 ring-[#fff8ea]/80 ${i < hud.puffs ? "bg-[#ff8d6b]" : ""}`}
                        />
                      ))}
                    </span>
                  </p>
                </div>
              )}
              {hud.noise >= 1 && !hud.left && (
                <p className="mt-2 inline-block rounded-[5px] bg-[#7a2418]/85 px-3 py-1 text-sm">
                  The baker is stirring. Go small!
                </p>
              )}
            </div>
          )}
          <button
            type="button"
            data-ui
            onClick={() => l?.go("pause")}
            aria-label="Pause"
            className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-20 grid h-11 w-11 place-items-center rounded-[5px] bg-[#10181c]/70 ring-1 ring-[#fff8ea]/25"
          >
            <span className="flex gap-1">
              <span className="block h-4 w-1.5 bg-[#fff8ea]" />
              <span className="block h-4 w-1.5 bg-[#fff8ea]" />
            </span>
          </button>
          {hud.out && (
            <p className="pointer-events-none absolute inset-x-0 top-1/3 z-10 text-center font-heading text-2xl drop-shadow-[0_2px_4px_rgb(0_0_0/0.8)] sm:text-4xl">
              {hud.out}
            </p>
          )}
          {touch ? (
            <>
              <div
                ref={knob}
                className="pointer-events-none absolute left-0 top-0 z-10 h-[120px] w-[120px] rounded-full border-2 border-[#fff8ea]/35 bg-[#10181c]/15 opacity-0"
              >
                <div className="absolute left-[34px] top-[34px] h-[52px] w-[52px] rounded-full bg-[#fff8ea]/55" />
              </div>
              {!hud.words && (
                <Pads
                  size={hud.size}
                  room={hud.room}
                  onJump={(d) => l?.controls.jump(d)}
                  onSize={(b) => l?.controls.resize(b)}
                />
              )}
            </>
          ) : (
            !hud.words && (
              <p className="pointer-events-none absolute bottom-3 left-4 z-10 hidden text-sm text-[#fff8ea]/85 drop-shadow-[0_1px_2px_rgb(0_0_0/0.9)] sm:block">
                <Key>WASD</Key> move <Key>Space</Key> jump <Key>E</Key> or wheel up grow{" "}
                <Key>Q</Key> or wheel down shrink. Drag to look
              </p>
            )
          )}
        </>
      )}

      {screen === "loading" && (
        <div className="absolute inset-0 grid place-items-center bg-[#25323a]">
          <div className="w-56 text-center">
            <p className="font-heading text-2xl">Waking Tidewick</p>
            <div className="mt-4 h-1.5 overflow-hidden rounded-sm bg-[#10181c]">
              <div
                className="h-full origin-left bg-[#ffd36b] transition-transform"
                style={{ transform: `scaleX(${share})` }}
              />
            </div>
          </div>
        </div>
      )}
      {screen === "broken" && (
        <div className="absolute inset-0 grid place-items-center bg-[#25323a] p-6 text-center">
          <div>
            <p className="font-heading text-2xl">The town wouldn't load</p>
            <p className="mt-2 max-w-[40ch]">
              It needs WebGL and a working connection. Try again in a moment.
            </p>
            <button
              type="button"
              data-ui
              className="mt-5 rounded-[5px] bg-[#ffd36b] px-5 py-2.5 font-semibold text-[#2a1b05]"
              onClick={() => location.reload()}
            >
              Try again
            </button>
          </div>
        </div>
      )}
      {p && screen === "title" && (
        <Title
          progress={p}
          onPlay={resume}
          onMap={() => l?.go("map")}
          onDaily={() => begin(dailyRound(dayKey(new Date())))}
          busy={wait}
        />
      )}
      {p && screen === "map" && (
        <ChapterMap
          progress={p}
          busy={wait}
          onBack={() => l?.go("title")}
          onPick={begin}
          onResume={resume}
          onDaily={() => begin(dailyRound(dayKey(new Date())))}
          onWander={() => begin(WANDER)}
          onEnding={() => begin(ENDING)}
        />
      )}
      {p && screen === "pause" && l?.game && (
        <Pause
          chapter={l.game.chapter}
          time={clock(l.game.clock)}
          onBack={() => l.go("play")}
          onAgain={() => begin(l.game?.chapter ?? CHAPTERS[0])}
          onLeave={toMap}
        >
          <Choice
            label="Picture"
            value={p.quality}
            options={[
              ["auto", "Automatic"],
              ["low", "Lighter"],
              ["medium", "Medium"],
              ["high", "Richer"],
            ]}
            onPick={(q) => {
              keep((x) => (x.quality = q));
              l.view.setLevel(q === "auto" ? guessLevel() : q);
              const r = holder.current?.getBoundingClientRect();
              if (r) l.view.resize(r.width, r.height);
            }}
          />
          <Choice
            label="Camera"
            value={p.calm ? "calm" : "lively"}
            options={[
              ["lively", "Lively"],
              ["calm", "Calm, less shake"],
            ]}
            onPick={(q) => {
              keep((x) => (x.calm = q === "calm"));
              l.view.eye.calm =
                q === "calm" || matchMedia("(prefers-reduced-motion: reduce)").matches;
            }}
          />
        </Pause>
      )}
      {screen === "card" && card && (
        <EndCard
          {...card}
          medal={medal(card.chapter, card.time)}
          busy={wait}
          next={card.chapter.id === "daily" ? null : (CHAPTERS[card.chapter.number] ?? null)}
          onNext={() => begin(CHAPTERS[card.chapter.number] ?? ENDING)}
          onAgain={() => begin(card.chapter)}
          onMap={toMap}
        />
      )}
      {screen === "finale" && p && <Finale progress={p} onSkip={toMap} />}
    </div>
  );
}

const TITLE_CUT = {
  at: [0, 5, 2] as [number, number, number],
  from: [0, 6, 44] as [number, number, number],
  time: 1,
};
const TITLE: Chapter = { ...WANDER, id: "title", light: "morning" };

function Key({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="mx-0.5 rounded-[3px] bg-[#10181c]/70 px-1.5 py-0.5 font-sans text-xs font-semibold ring-1 ring-[#fff8ea]/30">
      {children}
    </kbd>
  );
}

const FIGURE =
  "M0 -19 a4.4 4.4 0 1 1 0.01 0 M-5.5 -9 Q0 -13.5 5.5 -9 L7 1 H3.4 L3 9 H-3 L-3.4 1 H-7 Z";
/** Three figures, small to large, with a mark for each hit still to land. */
function Marks({ left, size }: { left: [number, number, number]; size: number }) {
  return (
    <div
      className="flex items-end gap-2 rounded-[5px] bg-[#10181c]/75 px-3 py-1.5"
      role="img"
      aria-label={`Hits needed: ${left[0]} tiny, ${left[1]} middling, ${left[2]} huge`}
    >
      {[0, 1, 2].map((i) => (
        <span key={i} className="flex flex-col items-center gap-1">
          <svg width={14 + i * 7} height={16 + i * 9} viewBox="-10 -25 20 35" aria-hidden>
            <path
              d={FIGURE}
              fill={left[i] ? "#fff8ea" : "#7fae6a"}
              opacity={left[i] ? 1 : 0.9}
              stroke={size === i ? "#ffd36b" : "none"}
              strokeWidth="2.2"
            />
          </svg>
          <span className="flex h-2 gap-0.5">
            {left[i] > 0 ? (
              [1, 2, 3]
                .slice(0, left[i])
                .map((k) => (
                  <span key={k} className="block h-1.5 w-1.5 rounded-full bg-[#ffd36b]" />
                ))
            ) : (
              <span className="block h-1.5 w-3 rounded-sm bg-[#7fae6a]" />
            )}
          </span>
        </span>
      ))}
    </div>
  );
}

/** The right thumb's buttons. They act on touch, since a second finger never clicks. */
function Pads({
  size,
  room,
  onJump,
  onSize,
}: {
  size: number;
  room: [boolean, boolean];
  onJump: (down: boolean) => void;
  onSize: (by: -1 | 1) => void;
}) {
  const base =
    "pointer-events-auto grid place-items-center rounded-full bg-[#10181c]/55 ring-2 ring-[#fff8ea]/45 active:bg-[#fff8ea]/30";
  const press = (f: () => void) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    f();
  };
  return (
    <div className="pointer-events-none absolute bottom-[max(1.1rem,env(safe-area-inset-bottom))] right-3 z-20 h-[176px] w-[168px]">
      <button
        type="button"
        data-ui
        aria-label="Grow"
        disabled={!room[1]}
        onPointerDown={press(() => onSize(1))}
        className={`${base} absolute right-1 top-0 h-[62px] w-[62px] ${room[1] ? "" : "opacity-35"}`}
      >
        <svg width="34" height="34" viewBox="-17 -17 34 34" aria-hidden>
          <path d="M0 -13 L9 -3 H4 V3 H-4 V-3 H-9 Z M-10 8 H10 V12 H-10 Z" fill="#fff8ea" />
        </svg>
      </button>
      <button
        type="button"
        data-ui
        aria-label="Shrink"
        disabled={!room[0]}
        onPointerDown={press(() => onSize(-1))}
        className={`${base} absolute bottom-1 left-0 h-[62px] w-[62px] ${room[0] ? "" : "opacity-35"}`}
      >
        <svg width="34" height="34" viewBox="-17 -17 34 34" aria-hidden>
          <path d="M0 6 L8 -3 H3.5 V-11 H-3.5 V-3 H-8 Z M-5 9 H5 V12 H-5 Z" fill="#fff8ea" />
        </svg>
      </button>
      <button
        type="button"
        data-ui
        aria-label="Jump"
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {}
          onJump(true);
        }}
        onPointerUp={() => onJump(false)}
        onPointerCancel={() => onJump(false)}
        className={`${base} absolute bottom-0 right-0 h-[86px] w-[86px] bg-[#b3452e]/75`}
      >
        <span className="text-base font-semibold">{size === 0 ? "Hop" : "Jump"}</span>
      </button>
    </div>
  );
}

declare global {
  interface Window {
    /** For the browser checks: open the page with #probe. */
    __bigLittle?: {
      state: React.RefObject<unknown>;
      hurry: number;
      each?: () => void;
      pilot: (skill?: keyof typeof SKILLS) => Pilot;
      chapters: Chapter[];
      special: { daily: () => Chapter; ending: Chapter; wander: Chapter };
    };
  }
}
