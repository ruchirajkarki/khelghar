"use client";

import {
  type Daily,
  daily,
  dailyDone,
  dailySpec,
  Fight,
  FOES,
  type FoeId,
  hasLight,
  LIGHTS,
  type LightId,
  LOST,
  mercy,
  nepalDay,
  next,
  PIECES,
  type PieceId,
  Pilot,
  PLACES,
  RUN,
  type Save,
  SKILLS,
  score,
  stars,
  still,
  tooBig,
  won,
} from "@khelghar/scrapheart";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useGameStage, useImmersiveStage } from "@/components/game-stage";
import { lobbyUi } from "@/components/lobby/ui";
import { useTheme } from "@/components/theme/theme-provider";
import { countVisit } from "@/lib/count-play";
import { type Button, Controls } from "./controls";
import { loadPrefs, loadProgress, type Prefs, savePrefs, saveProgress } from "./progress";
import { guessLevel, LEVELS, type Level } from "./quality";
import { Sounds } from "./sounds";
import { FOE_LIGHT, Stage } from "./stage";

type Screen =
  "loading" | "failed" | "title" | "yard" | "fight" | "won" | "lost" | "ending" | "dailyDone";

/** What's being fought: a place in the run, or one of today's three. */
interface Match {
  foe: FoeId;
  par: number;
  index: number;
  day: Daily | null;
}

const css = (c: readonly number[]) =>
  `rgb(${c.map((v) => Math.round(255 * Math.min(1, v) ** 0.6)).join(" ")})`;
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const starText = (n: number) => `${n} of 3 stars`;

export function ScrapheartGame() {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const controls = useRef<Controls | null>(null);
  const sounds = useRef<Sounds | null>(null);
  const match = useRef<Match | null>(null);
  /** The fight on screen, once its place has loaded: an old one may still be drawn until then. */
  const live = useRef<Fight | null>(null);
  const losses = useRef(new Map<string, number>());
  const kept = useRef<PieceId | null>(null);
  const dayScore = useRef(0);
  const met = useRef(new Set<FoeId>());
  const screenRef = useRef<Screen>("loading");
  const { soundOn } = useTheme();
  const { full, exit } = useGameStage();

  const [screen, setScreenState] = useState<Screen>("loading");
  const [loaded, setLoaded] = useState(0);
  const [save, setSaveState] = useState<Save>(loadProgress);
  const saveRef = useRef(save);
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const [level, setLevel] = useState<Level>(() => prefs.level ?? guessLevel());
  const [paused, setPaused] = useState(false);
  const [settings, setSettings] = useState(false);
  const [chosen, setChosen] = useState<{ uid: number; id: PieceId } | null>(null);
  const [result, setResult] = useState<{ stars: number; time: number; points: number } | null>(
    null,
  );
  const [hint, setHint] = useState<Hint>(null);
  const [found, setFound] = useState<string | null>(null);
  const [generation, setGeneration] = useState(0);
  const calm =
    prefs.calm ??
    (typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [match_, setMatch] = useState<Match | null>(null);

  useImmersiveStage(full);

  const setScreen = useCallback((s: Screen) => {
    screenRef.current = s;
    setScreenState(s);
  }, []);
  const setSave = useCallback((s: Save) => {
    saveRef.current = s;
    setSaveState(s);
    saveProgress(s);
  }, []);

  // ---- Heads-up display, moved without re-rendering ----------------------------------
  const barYou = useRef<HTMLDivElement>(null);
  const barFoe = useRef<HTMLDivElement>(null);
  const pulseDial = useRef<HTMLDivElement>(null);
  const stick = useRef<HTMLDivElement>(null);
  const nub = useRef<HTMLDivElement>(null);
  const timer = useRef<HTMLSpanElement>(null);
  const warn = useRef<HTMLDivElement>(null);
  const taught = useRef({ pull: 0, hit: 0, pry: false, pulse: 0, hint: null as Hint });

  const teach = useCallback((g: Fight) => {
    const t = taught.current;
    const you = g.you;
    let want: Hint = null;
    if (match.current?.day || g.over) want = null;
    else if (g.spec.foe === "rattle") {
      if (you.parts.length < 3 && t.pull < 1.2) want = "pull";
      else if (t.hit < 4 && you.parts.length > 0) want = "hit";
      else if (!t.pry && g.foe.parts.some((p) => p.hp < p.max * 0.34) && g.gap(you, g.foe) < 2.6)
        want = "pry";
    } else if (g.spec.foe === "clatter" && t.pulse < 1 && g.foe.act?.phase === "wind")
      want = "dash";
    else if (g.spec.foe === "bullbar" && g.time < 9) want = "behind";
    else if (g.spec.foe === "maestro" && t.pulse < 2 && g.foe.act?.phase === "wind") want = "pulse";
    if (you.pulling) t.pull += 1 / 60;
    if (want !== t.hint) {
      t.hint = want;
      setHint(want);
    }
  }, []);

  const onFrame = useCallback(
    (g: Fight) => {
      const s = screenRef.current;
      if (barYou.current)
        barYou.current.style.transform = `scaleX(${Math.max(0, g.you.heart / g.you.heartMax)})`;
      if (barFoe.current)
        barFoe.current.style.transform = `scaleX(${Math.max(0, g.foe.heart / g.foe.heartMax)})`;
      if (pulseDial.current) pulseDial.current.style.opacity = g.you.pulseWait > 0 ? "0.45" : "1";
      if (timer.current) timer.current.textContent = clock(g.time);
      const c = controls.current;
      if (stick.current && nub.current) {
        stick.current.style.opacity = c?.stick ? "1" : "0";
        if (c?.stick) {
          stick.current.style.transform = `translate(${c.stick.x}px, ${c.stick.y}px)`;
          nub.current.style.transform = `translate(${c.stick.dx}px, ${c.stick.dy}px)`;
        }
      }
      if (warn.current) {
        const text = danger(g);
        warn.current.style.opacity = text ? "1" : "0";
        if (text) warn.current.textContent = text;
      }
      sounds.current?.frame(g);
      if (s === "fight" && g === live.current) {
        teach(g);
        if (g.over && g.after > (g.over === "won" ? 1.9 : 1.0)) finish(g);
      }
    },
    // biome-ignore lint/correctness/useExhaustiveDependencies: finish only reads refs
    [teach],
  );

  // ---- A fight begins and ends -------------------------------------------------------
  const begin = useCallback(
    async (m: Match, again = false) => {
      const st = stage.current;
      if (!st) return;
      const place = m.day ? m.day.bouts[m.index].place : RUN[m.index].place;
      sounds.current?.wake();
      sounds.current?.place(place);
      match.current = m;
      live.current = null;
      setMatch(m);
      setChosen(null);
      setHint(null);
      setFound(null);
      setPaused(false);
      const key = `${m.day?.day ?? "run"}${m.foe}`;
      const lost = losses.current.get(key) ?? 0;
      const body = kept.current ? [kept.current] : [];
      const here = LOST[place];
      const spec = m.day
        ? dailySpec(m.day, m.index, body, lost)
        : {
            foe: m.foe,
            place,
            seed: (Date.now() ^ (lost * 7919)) >>> 0,
            body,
            mercy: mercy(lost),
            lost: saveRef.current.found.includes(here.id) ? undefined : { x: here.x, z: here.z },
          };
      const first = !again && !met.current.has(m.foe);
      met.current.add(m.foe);
      if (screenRef.current !== "fight") setScreen("fight");
      await st.go(place);
      if (stage.current !== st) return;
      st.ending = 0;
      st.input = (() => {
        const out = still();
        return () => (controls.current ? controls.current.read(st.heading(), out) : out);
      })();
      controls.current?.release();
      if (controls.current) controls.current.enabled = true;
      live.current = new Fight(spec);
      st.setFight(live.current, first);
      countVisit("scrapheart");
    },
    [setScreen],
  );

  const finish = useCallback(
    (g: Fight) => {
      const m = match.current;
      const st = stage.current;
      if (!m || !st || screenRef.current !== "fight") return;
      if (controls.current) controls.current.enabled = false;
      controls.current?.release();
      const key = `${m.day?.day ?? "run"}${m.foe}`;
      if (g.over === "lost") {
        losses.current.set(key, (losses.current.get(key) ?? 0) + 1);
        setScreen("lost");
        return;
      }
      losses.current.delete(key);
      const n = stars(g, m.par);
      const points = score(g);
      setResult({ stars: n, time: g.time, points });
      if (m.day) {
        dayScore.current += points;
        if (m.index === 2) {
          setSave(dailyDone(saveRef.current, m.day, dayScore.current));
          setScreen("dailyDone");
          return;
        }
      } else {
        const s = won(saveRef.current, m.foe, n, g.time);
        setSave(s);
        if (m.foe === "king") {
          void st.morning();
          setScreen("ending");
          return;
        }
      }
      st.choosing = true;
      // Start with the piece in its hand.
      const fits = g.you.parts.filter((p) => !tooBig(p.id));
      const best =
        fits.find((p) => p.slot === "armR") ?? fits.find((p) => p.slot === "armL") ?? fits[0];
      if (best) {
        st.chosen = best.uid;
        setChosen({ uid: best.uid, id: best.id });
      }
      setScreen("won");
    },
    [setSave, setScreen],
  );

  const choose = useCallback((uid: number | null) => {
    const st = stage.current;
    const p = st?.fight?.you.parts.find((q) => q.uid === uid);
    if (!st || !p || tooBig(p.id)) return;
    st.chosen = p.uid;
    setChosen({ uid: p.uid, id: p.id });
    sounds.current?.tick();
  }, []);
  const turnOver = useCallback(
    (by: number) => {
      const parts = stage.current?.fight?.you.parts.filter((p) => !tooBig(p.id)) ?? [];
      if (!parts.length) return;
      const i = parts.findIndex((p) => p.uid === stage.current?.chosen);
      choose(parts[(i + by + parts.length) % parts.length].uid);
    },
    [choose],
  );

  const carryOn = useCallback(() => {
    const m = match.current;
    if (!m) return;
    kept.current = chosen?.id ?? null;
    if (!m.day) setSave({ ...saveRef.current, kept: kept.current });
    if (m.day) {
      const b = m.day.bouts[m.index + 1];
      void begin({ foe: b.foe, par: b.par, index: m.index + 1, day: m.day });
    } else {
      const i = Math.min(RUN.length - 1, m.index + 1);
      void begin({ foe: RUN[i].foe, par: RUN[i].par, index: i, day: null });
    }
  }, [begin, chosen, setSave]);

  const again = useCallback(() => {
    if (match.current) void begin(match.current, true);
  }, [begin]);

  /** A fight going on behind the menus, with nobody at the controls. */
  const attract = useCallback(async () => {
    const st = stage.current;
    if (!st) return;
    if (controls.current) controls.current.enabled = false;
    const i = Math.min(next(saveRef.current), 6);
    const b = RUN[i];
    await st.go(b.place);
    if (stage.current !== st) return;
    const make = () => {
      const g = new Fight({
        foe: b.foe,
        place: b.place,
        seed: Math.floor(Math.random() * 1e6),
        body: ["hook", "washer"],
      });
      const p = new Pilot(SKILLS.average, Math.floor(Math.random() * 1000));
      st.ending = 0;
      st.input = () => {
        if (g.after > 2.5 && st.fight === g) queueMicrotask(make);
        return g.over ? still() : p.think(g, g.you, 1 / 60);
      };
      st.setFight(g, false);
    };
    make();
    sounds.current?.place(b.place);
  }, []);

  const home = useCallback(() => {
    setPaused(false);
    match.current = null;
    live.current = null;
    setMatch(null);
    setHint(null);
    setScreen("title");
    void attract();
  }, [attract, setScreen]);

  // ---- Setting up ------------------------------------------------------------------------
  // biome-ignore lint/correctness/useExhaustiveDependencies: built once; settings are pushed in below
  useEffect(() => {
    const el = canvas.current;
    const box = host.current;
    if (!el || !box) return;
    let st: Stage;
    try {
      st = new Stage(el, {
        level,
        calm,
        light: LIGHTS[saveRef.current.light].colour,
        onEvent: (e, pan, near) => {
          sounds.current?.event(e, pan, near);
          const t = taught.current;
          if (e.who === 0 && e.type === "swing") t.hit++;
          if (e.who === 0 && (e.type === "dash" || e.type === "pulse")) t.pulse++;
          if (e.type === "tear" && e.who === 1 && stage.current?.fight?.you.pulling) t.pry = true;
          if (e.type === "keepsake" && !match.current?.day && screenRef.current === "fight") {
            const it = LOST[stage.current!.fight!.place.id];
            const s = saveRef.current;
            setSave({ ...s, found: s.found.includes(it.id) ? s.found : [...s.found, it.id] });
            setFound(
              `${it.name}. Your heart can shine ${LIGHTS[it.light].name.toLowerCase()} now.`,
            );
          }
        },
        onLevel: setLevel,
        onFrame,
      });
    } catch (e) {
      console.warn("Scrapheart needs WebGL", e);
      setScreen("failed");
      return;
    }
    stage.current = st;
    const snd = new Sounds();
    sounds.current = snd;
    const c = new Controls(box, () => setPaused((p) => !p));
    controls.current = c;
    kept.current = saveRef.current.kept;
    const wake = () => snd.wake();
    box.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    const size = new ResizeObserver(st.resize);
    size.observe(el);
    window.addEventListener("resize", st.resize);
    const hide = () => {
      const off = document.hidden;
      snd.pause(off);
      if (off) {
        c.release();
        if (screenRef.current === "fight") setPaused(true);
      }
    };
    document.addEventListener("visibilitychange", hide);
    // A lost graphics context: build everything again and go back to the menu.
    const lost = (e: Event) => {
      e.preventDefault();
      setTimeout(() => setGeneration((n) => n + 1), 400);
    };
    const dom = st.renderer.domElement;
    dom.addEventListener("webglcontextlost", lost);
    st.load(RUN[Math.min(next(saveRef.current), 6)].place, setLoaded)
      .then(() => {
        if (stage.current !== st) return;
        // For the browser checks: the fight and the drawing, by hand.
        (window as unknown as { __scrapheart?: unknown }).__scrapheart = { stage: st, controls: c };
        setScreen("title");
        void attract();
        st.start();
      })
      .catch((e) => {
        if (stage.current !== st) return;
        console.warn("Scrapheart couldn't load", e);
        setScreen("failed");
      });
    return () => {
      dom.removeEventListener("webglcontextlost", lost);
      box.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
      window.removeEventListener("resize", st.resize);
      document.removeEventListener("visibilitychange", hide);
      size.disconnect();
      c.dispose();
      snd.dispose();
      st.dispose();
      stage.current = null;
      controls.current = null;
      sounds.current = null;
      delete (window as unknown as { __scrapheart?: unknown }).__scrapheart;
    };
  }, [generation]);

  useEffect(() => sounds.current?.setOn(soundOn), [soundOn, screen]);
  useEffect(() => {
    if (stage.current) stage.current.options.calm = calm;
  }, [calm]);
  useEffect(() => stage.current?.setLevel(level), [level]);
  useEffect(() => {
    if (stage.current) stage.current.options.light = LIGHTS[save.light].colour;
  }, [save.light]);
  useEffect(() => {
    stage.current?.pause(paused);
    sounds.current?.duck(paused);
    if (paused) controls.current?.release();
  }, [paused]);

  // Keys for the screens between fights.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.repeat || (e.target as HTMLElement | null)?.closest?.("button, a, input, select"))
        return;
      if (screen === "won") {
        if (e.code === "ArrowLeft" || e.code === "KeyA") turnOver(-1);
        else if (e.code === "ArrowRight" || e.code === "KeyD") turnOver(1);
        else if (e.code === "Enter" || e.code === "Space") carryOn();
        else return;
        e.preventDefault();
      } else if (
        screen === "lost" &&
        (e.code === "Enter" || e.code === "Space" || e.code === "KeyJ")
      ) {
        e.preventDefault();
        again();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [screen, turnOver, carryOn, again]);

  const updatePrefs = (p: Partial<Prefs>) => {
    const n = { ...prefs, ...p };
    setPrefs(n);
    savePrefs(n);
    if (p.level) setLevel(p.level);
  };

  const fighting = screen === "fight";
  const today = nepalDay(Date.now());
  const day = daily(today);
  const startDay = () => {
    dayScore.current = 0;
    kept.current = null;
    void begin({ foe: day.bouts[0].foe, par: day.bouts[0].par, index: 0, day });
  };
  const startRun = (i: number) => {
    kept.current = i === 0 && !save.beaten.rattle ? null : save.kept;
    void begin({ foe: RUN[i].foe, par: RUN[i].par, index: i, day: null });
  };
  const upNext = RUN[next(save)];
  const mine = css(LIGHTS[save.light].colour);

  return (
    <div
      ref={host}
      className={`relative w-full select-none overflow-hidden bg-black text-white ${full ? "h-full" : "h-[78svh] min-h-[480px] rounded-md"}`}
      style={
        {
          touchAction: fighting ? "none" : "manipulation",
          WebkitUserSelect: "none",
          WebkitTouchCallout: "none",
        } as React.CSSProperties
      }
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the keyboard has its own way to choose (arrows) */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: as above */}
      <div
        ref={canvas}
        className="absolute inset-0"
        onClick={(e) => {
          if (screen !== "won") return;
          const r = e.currentTarget.getBoundingClientRect();
          choose(stage.current?.pick(e.clientX - r.left, e.clientY - r.top) ?? null);
        }}
      />

      {screen === "loading" && (
        <div className="absolute inset-0 grid place-items-center bg-[#171311]">
          <div className="w-56">
            <p className="mb-3 text-sm text-white/80">Waking the yard</p>
            <div className="h-1.5 overflow-hidden rounded-sm bg-white/15">
              <div
                className="h-full origin-left bg-[#ff9a3c] transition-transform"
                style={{ transform: `scaleX(${loaded})` }}
              />
            </div>
          </div>
        </div>
      )}
      {screen === "failed" && (
        <div className="absolute inset-0 grid place-items-center bg-[#171311] p-6">
          <div className="max-w-sm space-y-4">
            <p>The yard didn&apos;t load. This game needs WebGL and a working connection.</p>
            <button
              type="button"
              className={lobbyUi.button}
              onClick={() => setGeneration((n) => n + 1)}
            >
              Try again
            </button>
          </div>
        </div>
      )}

      {fighting && match_ && (
        <>
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start gap-3 bg-gradient-to-b from-black/55 to-transparent px-3 pt-[max(0.6rem,env(safe-area-inset-top))] pb-6 sm:px-5">
            <Bar label="You" colour={mine} inner={barYou} />
            <div className="pt-4 text-xs tabular-nums text-white/85">
              <span ref={timer}>0:00</span>
            </div>
            <Bar
              label={FOES[match_.foe].name}
              colour={css(FOE_LIGHT[match_.foe])}
              inner={barFoe}
              right
            />
            <button
              type="button"
              className="pointer-events-auto -mr-1 grid h-10 w-10 shrink-0 place-items-center rounded-[5px] bg-black/35 ring-1 ring-white/25"
              aria-label="Pause"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setPaused(true)}
            >
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                <path d="M4 2h3v12H4zM9 2h3v12H9z" fill="currentColor" />
              </svg>
            </button>
          </div>
          <div
            ref={warn}
            role="status"
            className="pointer-events-none absolute inset-x-0 top-[17%] mx-auto w-fit rounded-[4px] bg-[#c8301a]/90 px-3 py-1.5 text-sm font-semibold opacity-0 transition-opacity"
          />
          {found && (
            <p
              className="pointer-events-none absolute inset-x-6 top-[24%] mx-auto w-fit rounded-[4px] bg-black/60 px-3 py-2 text-center text-sm"
              role="status"
            >
              {found}
            </p>
          )}
          <Coach hint={hint} />
          <div ref={stick} className="pointer-events-none absolute top-0 left-0 opacity-0">
            <div className="absolute -top-12 -left-12 h-24 w-24 rounded-full bg-black/15 ring-2 ring-white/35" />
            <div ref={nub} className="absolute -top-5 -left-5 h-10 w-10 rounded-full bg-white/60" />
          </div>
          <Pads controls={controls} hint={hint} dial={pulseDial} />
        </>
      )}

      {fighting && paused && (
        <Sheet>
          <h2 className="font-heading text-2xl">Paused</h2>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className={lobbyUi.button} onClick={() => setPaused(false)}>
              Back to the fight
            </button>
            <button type="button" className={lobbyUi.secondaryButton} onClick={again}>
              Start this fight again
            </button>
            <button type="button" className={lobbyUi.secondaryButton} onClick={home}>
              Leave
            </button>
          </div>
          <Keys />
          <Settings
            level={level}
            calm={calm}
            onLevel={(l) => updatePrefs({ level: l })}
            onCalm={(v) => updatePrefs({ calm: v })}
          />
          {full && (
            <button type="button" className={`${lobbyUi.quietButton} mt-4`} onClick={exit}>
              Exit full screen
            </button>
          )}
        </Sheet>
      )}

      {screen === "title" && (
        <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/85 via-black/30 to-transparent p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:justify-center sm:bg-gradient-to-r sm:p-10">
          <div className="max-w-sm">
            <h2 className="font-heading text-5xl leading-none sm:text-6xl">Scrapheart</h2>
            <p className="mt-3 text-white/85">
              {save.ended
                ? "The yard is quiet. Everyone in it would still like a fight."
                : Object.keys(save.beaten).length
                  ? `${FOES[upNext.foe].name} is waiting at ${PLACES[upNext.place].name.toLowerCase()}.`
                  : "A small light wakes up under a mountain of junk."}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" className={lobbyUi.button} onClick={() => startRun(next(save))}>
                {save.ended
                  ? "Fight the King again"
                  : Object.keys(save.beaten).length
                    ? `Fight ${FOES[upNext.foe].name}`
                    : "Wake up"}
              </button>
              <Plain onClick={() => setScreen("yard")}>The yard</Plain>
              <Plain onClick={startDay}>Today&apos;s three</Plain>
              <Plain onClick={() => setSettings((v) => !v)}>Settings</Plain>
            </div>
            <p className="mt-3 text-sm text-white/75">
              Today: {day.twist.name.toLowerCase()}. {day.twist.what}.
              {save.daily.day === today
                ? ` Your best today: ${save.daily.score.toLocaleString("en")}.`
                : ""}
            </p>
            {settings && (
              <div className="mt-4 rounded-md bg-surface p-4 text-fg">
                <Settings
                  level={level}
                  calm={calm}
                  onLevel={(l) => updatePrefs({ level: l })}
                  onCalm={(v) => updatePrefs({ calm: v })}
                />
                <Keys />
              </div>
            )}
          </div>
        </div>
      )}

      {screen === "yard" && (
        <Sheet wide>
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="font-heading text-2xl">The yard</h2>
            <button
              type="button"
              className={lobbyUi.quietButton}
              onClick={() => setScreen("title")}
            >
              Back
            </button>
          </div>
          <ol className="mt-3 divide-y divide-line">
            {RUN.map((b, i) => {
              const open = i <= next(save);
              const best = save.beaten[b.foe];
              return (
                <li key={b.foe}>
                  <button
                    type="button"
                    disabled={!open}
                    onClick={() => startRun(i)}
                    className="flex min-h-12 w-full items-center gap-3 py-2 text-left hover:bg-surface-2 disabled:opacity-45"
                  >
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{
                        background: best ? css(FOE_LIGHT[b.foe]) : "transparent",
                        boxShadow: "inset 0 0 0 1.5px currentColor",
                      }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold">
                        {open ? FOES[b.foe].name : "Somebody further in"}
                      </span>
                      <span className="block text-sm text-muted">
                        {open
                          ? `${FOES[b.foe].what}. ${PLACES[b.place].name}.`
                          : PLACES[b.place].name}
                      </span>
                    </span>
                    {best && (
                      <span className="shrink-0 text-right text-sm text-muted">
                        <Stars n={best.stars} />
                        <span className="block tabular-nums">{clock(best.time)}</span>
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ol>
          <p className="mt-4 text-sm font-medium text-muted">Light of your heart</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {(Object.keys(LIGHTS) as LightId[]).map((id) => {
              const has = hasLight(save, id);
              return (
                <button
                  key={id}
                  type="button"
                  disabled={!has}
                  aria-pressed={save.light === id}
                  onClick={() => setSave({ ...save, light: id })}
                  className={`${lobbyUi.chip(save.light === id)} inline-flex min-h-10 items-center gap-2 disabled:opacity-40`}
                >
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{ background: css(LIGHTS[id].colour) }}
                  />
                  {has ? LIGHTS[id].name : "Not found"}
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-sm text-muted">
            Something small is lost at the edge of each place. Hold the magnet near it and be
            patient. Found: {save.found.length} of 7.
          </p>
        </Sheet>
      )}

      {screen === "won" && match_ && result && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/65 to-transparent p-5 pt-16 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="pointer-events-auto mx-auto max-w-md">
            <p className="flex items-center gap-2 text-sm text-white/85">
              <Stars n={result.stars} /> {FOES[match_.foe].name} is down in {clock(result.time)}
              {match_.day ? `, ${result.points.toLocaleString("en")} points` : ""}
            </p>
            <h2 className="mt-1 text-xl font-semibold">
              The gate lets you keep one piece. Tap it.
            </h2>
            <div className="mt-3 flex items-center gap-2">
              <Arrow back onClick={() => turnOver(-1)} />
              <p className="flex-1 text-center font-semibold" role="status">
                {chosen ? PIECES[chosen.id].name : "Nothing left to keep"}
              </p>
              <Arrow onClick={() => turnOver(1)} />
            </div>
            <div className="mt-3 flex gap-2">
              <button type="button" className={`${lobbyUi.button} flex-1`} onClick={carryOn}>
                {chosen ? "Keep it and go on" : "Go on"}
              </button>
              <Plain onClick={home}>Stop here</Plain>
            </div>
          </div>
        </div>
      )}

      {screen === "lost" && match_ && (
        <div className="absolute inset-0 flex items-end justify-center bg-gradient-to-t from-black/85 to-black/10 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="w-full max-w-md">
            <h2 className="font-heading text-3xl">Your light went out</h2>
            <p className="mt-1 text-white/85">
              {ADVICE[match_.foe]} You&apos;ll wake with a little more heart.
            </p>
            <div className="mt-4 flex gap-2">
              <button type="button" className={`${lobbyUi.button} flex-1`} onClick={again}>
                Light it again
              </button>
              <Plain onClick={home}>Leave</Plain>
            </div>
          </div>
        </div>
      )}

      {screen === "dailyDone" && result && (
        <div className="absolute inset-0 flex items-end justify-center bg-gradient-to-t from-black/85 to-transparent p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="w-full max-w-md">
            <h2 className="font-heading text-3xl">All three are down</h2>
            <p className="mt-2 text-4xl font-semibold tabular-nums">
              {dayScore.current.toLocaleString("en")}
            </p>
            <p className="mt-1 text-white/85">
              Day {day.number}, {day.twist.name.toLowerCase()}. Best ever{" "}
              {save.daily.best.toLocaleString("en")}.{" "}
              {save.daily.streak > 1 ? `${save.daily.streak} days running.` : ""}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className={lobbyUi.button} onClick={startDay}>
                Try for more
              </button>
              <Share
                text={`Scrapheart, day ${day.number}: ${dayScore.current.toLocaleString("en")} points (${day.twist.name.toLowerCase()})`}
              />
              <Plain onClick={home}>Done</Plain>
            </div>
          </div>
        </div>
      )}

      {screen === "ending" && result && (
        <Ending
          stars={RUN.reduce((n, b) => n + (save.beaten[b.foe]?.stars ?? 0), 0)}
          time={result.time}
          onDone={home}
        />
      )}
    </div>
  );
}

type Hint = "pull" | "hit" | "pry" | "dash" | "pulse" | "behind" | null;
const HINTS: Record<Exclude<Hint, null>, [string, string]> = {
  pull: ["Hold the magnet. Junk comes to you.", "Hold K, E or right click. Junk comes to you."],
  hit: [
    "Tap the fist to swing. Hold it to throw your arm.",
    "Click or press J to swing. Hold it to throw your arm.",
  ],
  pry: [
    "That piece is loose. Hold the magnet and rip it off.",
    "That piece is loose. Hold the magnet and rip it off.",
  ],
  dash: ["It's rearing up. Dash through it.", "It's rearing up. Dash through it with space."],
  pulse: [
    "Tap the magnet as the blow lands to break it.",
    "Tap the magnet as the blow lands to break it.",
  ],
  behind: [
    "All armour in front. Get round the back, or let it hit something.",
    "All armour in front. Get round the back, or let it hit something.",
  ],
};
const ADVICE: Record<FoeId, string> = {
  rattle: "It winds up slowly. Hit it while it does.",
  clatter: "Hit the links in the middle, and dash when it rears.",
  bullbar: "Stand in front of something solid, then don't be there.",
  pop: "Only one of them has the heart. Follow the light.",
  maestro: "He plays in threes. Move on the third.",
  magpie: "Pulse when the magnet hums, and it lets go.",
  cinder: "Everything you can do, it can do. It gets tired, too.",
  king: "His fists stay where they land. So do his feet.",
};

function danger(g: Fight): string | null {
  if (g.over) return null;
  const d = g.devices;
  const p = g.you.p;
  if (g.place.signals && !d.signal.live && d.signal.t < 1.7)
    return g.you.d.height > 2.3 ? "Signal bridge: dash under it" : null;
  if (g.place.pour && d.pour.flow <= 0 && d.pour.t > 12.6 && Math.abs(p.x) < 3.4)
    return "Hot iron: clear the channel";
  if (
    g.place.press &&
    d.press.warn > 0 &&
    d.press.shut <= 0 &&
    Math.abs(p.x) < 3.4 &&
    Math.abs(p.z + 7.4) < 3
  )
    return "The crusher!";
  if (g.place.tide && d.tide <= 0 && d.wave.t < 2 && p.z > -2) return "Wave coming";
  return null;
}

function Bar({
  label,
  colour,
  inner,
  right,
}: {
  label: string;
  colour: string;
  inner: React.RefObject<HTMLDivElement | null>;
  right?: boolean;
}) {
  return (
    <div className={`min-w-0 flex-1 ${right ? "text-right" : ""}`}>
      <p className="truncate text-sm font-semibold drop-shadow">{label}</p>
      <div className="mt-1 h-2.5 overflow-hidden rounded-[3px] bg-black/50 ring-1 ring-white/25">
        <div
          ref={inner}
          className={`h-full ${right ? "origin-right" : "origin-left"}`}
          style={{ background: colour }}
        />
      </div>
    </div>
  );
}

function Coach({ hint }: { hint: Hint }) {
  if (!hint) return null;
  const [touch, keys] = HINTS[hint];
  return (
    <p
      className="pointer-events-none absolute inset-x-4 bottom-[34%] mx-auto w-fit max-w-[19rem] rounded-[4px] bg-black/60 px-3 py-2 text-center text-sm font-medium sm:bottom-[12%]"
      role="status"
    >
      <span className="hidden pointer-coarse:inline">{touch}</span>
      <span className="pointer-coarse:hidden">{keys}</span>
    </p>
  );
}

/** The three buttons. They act the moment they're touched: a second finger never sends a click. */
function Pads({
  controls,
  hint,
  dial,
}: {
  controls: React.RefObject<Controls | null>;
  hint: Hint;
  dial: React.RefObject<HTMLDivElement | null>;
}) {
  const bind = (b: Button) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Already lifted.
      }
      controls.current?.hold(b, `p${e.pointerId}`);
    },
    onPointerUp: (e: React.PointerEvent) => controls.current?.let(b, `p${e.pointerId}`),
    onPointerCancel: (e: React.PointerEvent) => controls.current?.let(b, `p${e.pointerId}`),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  const look = (on: boolean) =>
    `pointer-events-auto absolute grid place-items-center rounded-full bg-black/40 text-white ring-2 active:bg-white/25 ${on ? "ring-white motion-safe:animate-pulse" : "ring-white/40"}`;
  return (
    <div
      className="pointer-events-none absolute right-0 bottom-0 hidden h-60 w-60 pb-[env(safe-area-inset-bottom)] pointer-coarse:block"
      style={{ touchAction: "none" }}
    >
      <button
        type="button"
        aria-label="Fist: tap to swing, hold to throw"
        className={look(hint === "hit")}
        style={{ right: 18, bottom: 26, width: 88, height: 88 }}
        {...bind("swing")}
      >
        <svg
          viewBox="0 0 48 48"
          width="46"
          height="46"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          <path d="M12 21v-6a4 4 0 0 1 8 0v-2a4 4 0 0 1 8 0v2a4 4 0 0 1 8 0v13c0 8-5 13-13 13S10 36 10 29v-4a4 4 0 0 1 8 0v3M20 15v8M28 15v8" />
        </svg>
      </button>
      <button
        type="button"
        aria-label="Magnet: hold to pull, tap to push away"
        className={look(hint === "pull" || hint === "pry" || hint === "pulse")}
        style={{ right: 118, bottom: 18, width: 76, height: 76 }}
        {...bind("magnet")}
      >
        <div ref={dial}>
          <svg
            viewBox="0 0 48 48"
            width="40"
            height="40"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinejoin="round"
          >
            <path d="M8 10h10v16a6 6 0 0 0 12 0V10h10v16a16 16 0 0 1-32 0zM8 18h10M30 18h10" />
          </svg>
        </div>
      </button>
      <button
        type="button"
        aria-label="Dash"
        className={look(hint === "dash")}
        style={{ right: 26, bottom: 126, width: 66, height: 66 }}
        {...bind("dash")}
      >
        <svg
          viewBox="0 0 48 48"
          width="34"
          height="34"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M22 12l12 12-12 12M10 14l10 10-10 10" />
        </svg>
      </button>
    </div>
  );
}

function Sheet({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="absolute inset-0 flex items-end justify-center bg-black/45 sm:items-center">
      <div
        className={`max-h-[92%] w-full overflow-y-auto rounded-t-md bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-fg sm:rounded-md ${wide ? "max-w-xl" : "max-w-md"}`}
      >
        {children}
      </div>
    </div>
  );
}

const Plain = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => (
  <button
    type="button"
    onClick={onClick}
    className="inline-flex min-h-11 items-center justify-center rounded-[5px] bg-black/35 px-4 py-2.5 font-semibold text-white ring-1 ring-white/45 ring-inset transition-colors hover:bg-white/15"
  >
    {children}
  </button>
);

const Arrow = ({ back, onClick }: { back?: boolean; onClick: () => void }) => (
  <button
    type="button"
    aria-label={back ? "Piece before" : "Next piece"}
    onClick={onClick}
    className="grid h-11 w-11 place-items-center rounded-[5px] bg-black/35 ring-1 ring-white/45 ring-inset hover:bg-white/15"
  >
    <svg
      viewBox="0 0 16 16"
      width="16"
      height="16"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={back ? "M10 3 5 8l5 5" : "M6 3l5 5-5 5"} />
    </svg>
  </button>
);

function Stars({ n }: { n: number }) {
  return (
    <span role="img" aria-label={starText(n)} className="inline-flex gap-0.5 align-middle">
      {[0, 1, 2].map((i) => (
        <svg key={i} viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
          <path
            d="M8 1l2.1 4.6 5 .6-3.7 3.4 1 4.9L8 12.1l-4.4 2.4 1-4.9L.9 6.2l5-.6z"
            fill={i < n ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="1"
          />
        </svg>
      ))}
    </span>
  );
}

function Settings({
  level,
  calm,
  onLevel,
  onCalm,
}: {
  level: Level;
  calm: boolean;
  onLevel: (l: Level) => void;
  onCalm: (v: boolean) => void;
}) {
  return (
    <div className="mt-4 space-y-3">
      <div>
        <p className={lobbyUi.label}>Detail</p>
        <div className="mt-1.5 flex gap-2">
          {LEVELS.map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={l === level}
              className={`${lobbyUi.chip(l === level)} min-h-10`}
              onClick={() => onLevel(l)}
            >
              {l[0].toUpperCase() + l.slice(1)}
            </button>
          ))}
        </div>
      </div>
      <label className="flex min-h-10 items-center gap-2.5 text-sm">
        <input
          type="checkbox"
          className="h-5 w-5 accent-[var(--color-accent)]"
          checked={calm}
          onChange={(e) => onCalm(e.target.checked)}
        />
        Calm camera: hardly any shake, no swoops
      </label>
    </div>
  );
}

const Keys = () => (
  <dl className="mt-4 hidden grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm text-muted pointer-fine:grid">
    <dt className="text-fg">WASD or arrows</dt>
    <dd>Move</dd>
    <dt className="text-fg">Left click or J</dt>
    <dd>Swing. Hold and let go to throw your arm</dd>
    <dt className="text-fg">Right click, K or E</dt>
    <dd>Hold to pull junk in. Tap to push everything away</dd>
    <dt className="text-fg">Space or L</dt>
    <dd>Dash</dd>
  </dl>
);

function Share({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <Plain
      onClick={() => {
        void navigator.clipboard
          ?.writeText(text)
          .then(() => setDone(true))
          .catch(() => {});
      }}
    >
      {done ? "Copied" : "Copy score"}
    </Plain>
  );
}

const LINES = [
  "Under all those houses was a heart no bigger than yours.",
  "It had pulled in everything it could reach, and had never once been warm.",
  "You sit down next to it. The others come and sit down too.",
];
function Ending({
  stars: total,
  time,
  onDone,
}: {
  stars: number;
  time: number;
  onDone: () => void;
}) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (n >= LINES.length) return;
    const t = setTimeout(() => setN(n + 1), 4200);
    return () => clearTimeout(t);
  }, [n]);
  return (
    <div className="absolute inset-0 flex items-end justify-center bg-gradient-to-t from-black/80 to-transparent p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-md" aria-live="polite">
        {n < LINES.length ? (
          <p key={n} className="text-lg">
            {LINES[n]}
          </p>
        ) : (
          <>
            <h2 className="font-heading text-3xl">Morning in the yard</h2>
            <p className="mt-2 text-white/85">
              The King went down in {clock(time)}. You have {total} of 24 stars, and there&apos;s a
              new challenge every day.
            </p>
            <button type="button" className={`${lobbyUi.button} mt-4`} onClick={onDone}>
              Stay a while
            </button>
          </>
        )}
        {n < LINES.length && (
          <button
            type="button"
            className="mt-4 min-h-10 text-sm underline underline-offset-4"
            onClick={() => setN(n + 1)}
          >
            Go on
          </button>
        )}
      </div>
    </div>
  );
}
