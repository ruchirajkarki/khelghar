"use client";

import {
  Battle,
  CAMPAIGN,
  choices,
  type Daily,
  dayNumber,
  type FriendKind,
  fresh,
  type Happening,
  isVoyage,
  muster,
  nepalDate,
  owned,
  PLACES,
  reached,
  record,
  recordDay,
  score,
  shelfBattle,
  slotFor,
  streak,
  type Voyage,
} from "@khelghar/tub-war";
import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { useGameStage } from "@/components/game-stage";
import { lobbyUi } from "@/components/lobby/ui";
import { useTheme } from "@/components/theme/theme-provider";
import { countPlay } from "@/lib/count-play";
import { createSaver, loadSave } from "@/lib/game-save";
import { Chart, Harbour, Result, SettingsPanel, Sheet } from "./panels";
import { guessLevel, type Level } from "./quality";
import { loadSettings, type Settings, saveSettings } from "./settings";
import { Sounds } from "./sounds";
import { Stage } from "./stage";
import { clock } from "./words";

const GAME = "tub-war";

/** Which battle: its place in the campaign, or the day's. */
type Where = number | "day";
type Screen =
  | "loading"
  | "failed"
  | "title"
  | "harbour"
  | "battle"
  | "paused"
  | "result"
  | "chart"
  | "settings"
  | "ending";

export function TubWarGame() {
  const { full, exit } = useGameStage();
  const { soundOn } = useTheme();
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const sounds = useRef<Sounds | null>(null);
  const saver = useRef<ReturnType<typeof createSaver<Voyage>> | null>(null);
  const battle = useRef<Battle | null>(null);
  const [screen, setScreen] = useState<Screen>("loading");
  const screenRef = useRef<Screen>("loading");
  const [voyage, setVoyage] = useState<Voyage>(fresh);
  const voyageRef = useRef(voyage);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [level, setLevel] = useState<Level>("medium");
  const [where, setWhere] = useState<Where>(0);
  const [fleet, setFleet] = useState<FriendKind[]>(["tug"]);
  const [daily, setDaily] = useState<Daily | null>(null);
  const [wins, setWins] = useState<FriendKind | null>(null);
  const [banner, setBanner] = useState<{ title: string; text: string } | null>(null);
  const [say, setSay] = useState("");
  const [aim, setAim] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const back = useRef<Screen>("title");
  const arm = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const run = useRef<(e: Happening[], b: Battle) => void>(() => {});
  const frame = useRef<(b: Battle) => void>(() => {});
  const taught = useRef(0);
  const v3 = useRef(new THREE.Vector3());

  const go = useCallback((s: Screen) => {
    screenRef.current = s;
    setScreen(s);
    stage.current?.pause(s !== "battle" && s !== "title" && s !== "result" && s !== "ending");
    sounds.current?.pause(s === "paused");
  }, []);

  const later = useCallback((ms: number, f: () => void) => {
    timers.current.push(setTimeout(f, ms));
  }, []);
  const quiet = useCallback(() => {
    for (const t of timers.current.splice(0)) clearTimeout(t);
  }, []);

  const keep = useCallback((v: Voyage) => {
    voyageRef.current = v;
    setVoyage(v);
    saver.current?.save(v);
  }, []);

  /** Put to sea. */
  const sail = useCallback(
    async (to: Where, ships: FriendKind[]) => {
      const s = stage.current;
      if (!s) return;
      quiet();
      sounds.current?.wake();
      setBusy(true);
      setCopied(false);
      setSay("");
      setWins(null);
      let day: Daily | null = null;
      if (to === "day") day = shelfBattle(slotFor(dayNumber(nepalDate())));
      const def = day ? day.def : CAMPAIGN[to as number].def;
      const b = new Battle(def, day ? day.fleet : ships);
      try {
        const ok = await s.show(b, ["raft"]);
        if (!ok) return;
      } catch (e) {
        console.warn("Tin Tide couldn't load", e);
        setBusy(false);
        go("failed");
        return;
      }
      battle.current = b;
      s.robot = null;
      taught.current = 0;
      setDaily(day);
      setWhere(to);
      setBusy(false);
      setBanner({ title: def.name, text: def.brief });
      later(5200, () => setBanner(null));
      sounds.current?.air(def.place);
      sounds.current?.play("bell", 0.5);
      countPlay(GAME);
      go("battle");
      window.dispatchEvent(new CustomEvent("tub-war", { detail: { battle: b, stage: s } }));
      // Fetch the next place while this one is played.
      if (!day) {
        const next = CAMPAIGN[(to as number) + 1]?.def.place;
        if (next && next !== def.place)
          later(9000, () => {
            void s.assets.model(next).catch(() => {});
            for (const n of [`${next}shell`, next])
              for (const k of ["color", "orm", "normal"])
                void s.assets.texture(`${n}_${k}`, k === "color").catch(() => {});
          });
      }
    },
    [go, later, quiet],
  );

  /** The bath behind the title, with the tug left afloat to play with. */
  const idle = useCallback(async () => {
    const s = stage.current;
    if (!s) return;
    const at = CAMPAIGN[reached(voyageRef.current)].def.place;
    const b = new Battle(
      {
        id: "idle",
        place: at,
        name: "",
        brief: "",
        goal: { type: "last", seconds: 1e9 },
        berths: [
          { x: -2.4, z: PLACES[at].hz - 9, face: 0.12 },
          { x: 2.6, z: PLACES[at].hz - 10.5, face: 0.9 },
          { x: 0.4, z: PLACES[at].hz - 13, face: 0.02 },
        ],
        things:
          at === "bath" || at === "pool"
            ? [{ kind: "duck", x: 2.2, z: -2, face: 0.35, side: "none" }]
            : [],
        waves: [],
        par: 1,
        trick: "still",
        seed: 5,
        luck: 1000,
      },
      owned(voyageRef.current).slice(-3),
    );
    try {
      if (!(await s.show(b))) return;
      battle.current = b;
      sounds.current?.air(at);
    } catch (e) {
      console.warn("Tin Tide couldn't load", e);
      go("failed");
    }
  }, [go]);

  // Set up once.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the stage lives as long as the page
  useEffect(() => {
    let gone = false;
    let gaveUp: ReturnType<typeof setTimeout> | undefined;
    const set = loadSettings();
    const first = set.picture === "auto" ? guessLevel() : set.picture;
    setSettings(set);
    setLevel(first);
    const noise = new Sounds();
    sounds.current = noise;
    let s: Stage;
    try {
      if (!box.current) return;
      s = new Stage(box.current, {
        level: first,
        calm: set.calm,
        onEvents: (e, b) => run.current(e, b),
        onFrame: (b) => frame.current(b),
        onLevel: setLevel,
        onLost: (lost) => {
          clearTimeout(gaveUp);
          // Usually it comes back by itself in a moment.
          if (lost) {
            if (screenRef.current === "battle") go("paused");
            gaveUp = setTimeout(() => go("failed"), 5000);
          }
        },
      });
    } catch {
      go("failed");
      return;
    }
    stage.current = s;
    const wake = () => noise.wake();
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    const hide = () =>
      noise.pause(document.visibilityState === "hidden" || screenRef.current === "paused");
    document.addEventListener("visibilitychange", hide);
    void loadSave(GAME, isVoyage).then(async ({ save, signedIn }) => {
      if (gone) return;
      saver.current = createSaver<Voyage>(GAME, { signedIn });
      const v = save?.data ?? fresh();
      voyageRef.current = v;
      setVoyage(v);
      // Somebody new goes straight into the water.
      if (Object.keys(v.best).length === 0) await sail(0, ["tug"]);
      else {
        await idle();
        if (!gone && screenRef.current === "loading") go("title");
      }
    });
    return () => {
      gone = true;
      clearTimeout(gaveUp);
      quiet();
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
      document.removeEventListener("visibilitychange", hide);
      saver.current?.dispose();
      s.dispose();
      noise.dispose();
      stage.current = null;
    };
  }, []);

  useEffect(() => sounds.current?.setOn(soundOn), [soundOn]);

  run.current = (events, b) => {
    sounds.current?.hear(events);
    for (const e of events) {
      if (e.kind === "trick") {
        setSay("Trick done");
        later(2600, () => setSay(""));
      }
      if (e.kind === "whale" && e.note === "spout") {
        setSay("Bombs away. Wash them into its mouth.");
        later(4200, () => setSay(""));
      }
      if (e.kind === "dog" && e.note === "pat") {
        setSay("Mind the paw");
        later(1600, () => setSay(""));
      }
      if (e.kind === "fuse" && e.note === "galleon" && taught.current < 1 && where === 2) {
        taught.current = 1;
        setSay("Fuse lit. Tip her before she fires.");
        later(2800, () => setSay(""));
      }
      if (e.kind === "won" || e.kind === "lost") finish(b);
    }
  };

  const finish = (b: Battle) => {
    if (screenRef.current !== "battle") return;
    const v = voyageRef.current;
    if (b.state === "won") {
      if (where === "day") {
        const own = b.ships.filter((x) => x.side === "tin");
        const wet =
          own.filter((x) => !x.body.sunk).reduce((n, x) => n + x.body.flood, 0) /
          Math.max(1, own.length - b.lost);
        keep(
          recordDay(
            v,
            nepalDate(),
            score({
              won: true,
              time: b.time,
              ships: own.length,
              lost: b.lost,
              wet,
              trick: b.trick,
            }),
          ),
        );
      } else {
        const c = CAMPAIGN[where];
        if (c.wins && !v.best[c.def.id]) setWins(c.wins);
        keep({ ...record(v, b), fleet });
      }
    }
    setBanner(null);
    const last = b.state === "won" && where === CAMPAIGN.length - 1;
    later(b.state === "won" ? 2400 : 1500, () => {
      if (screenRef.current === "battle" && battle.current === b) go(last ? "ending" : "result");
    });
  };

  frame.current = (b) => {
    const s = stage.current;
    if (!s) return;
    const { camera, look } = s.view;
    sounds.current?.frame(b, {
      x: camera.position.x,
      z: camera.position.z,
      turn: Math.atan2(camera.position.x - look.x, camera.position.z - look.z),
    });
    if (arm.current) {
      const k = b.hand.strength;
      arm.current.style.transform = `scaleX(${k.toFixed(3)})`;
      const holder = arm.current.parentElement;
      if (holder) holder.style.opacity = k < 0.97 && screenRef.current === "battle" ? "1" : "0";
    }
    if (screenRef.current === "battle") {
      const t = progress(b);
      if (t !== aimRef.current) {
        aimRef.current = t;
        setAim(t);
      }
    }
    pointOut(b, s);
  };
  const aimRef = useRef("");

  /** A ghost finger shows the first stroke, until the player has made two of their own. */
  const pointOut = (b: Battle, s: Stage) => {
    const el = ghost.current;
    if (!el) return;
    const foe = b.ships.find((x) => x.side === "pirate" && !x.body.sunk && !x.gone);
    const lesson =
      where === 0 && screenRef.current === "battle" && b.state === "on" && foe && b.time > 0.5
        ? b.hand.strokes < 2
          ? "drag"
          : b.sunk === 1 && b.hand.strokes < 9
            ? ""
            : ""
        : "";
    if (!lesson || !foe || b.hand.down) {
      el.style.opacity = "0";
      return;
    }
    const t = (b.time % 1.9) / 1.9;
    const k = Math.min(1, t / 0.55);
    const p = v3.current.set(foe.body.x, 0.2, foe.body.z + 6.4 - 4.6 * k * k * (3 - 2 * k));
    p.project(s.view.camera);
    const w = box.current?.clientWidth ?? 1;
    const h = box.current?.clientHeight ?? 1;
    el.style.opacity = t < 0.72 ? "1" : "0";
    el.style.transform = `translate(${((p.x + 1) / 2) * w}px, ${((1 - p.y) / 2) * h}px)`;
  };

  const change = (s: Settings) => {
    setSettings(s);
    saveSettings(s);
    const st = stage.current;
    if (!st) return;
    st.calm = s.calm;
    const l = s.picture === "auto" ? guessLevel() : s.picture;
    st.setLevel(l);
    setLevel(l);
  };

  const harbour = (i: number) => {
    setWhere(i);
    const v = voyageRef.current;
    const f = muster(v, i);
    setFleet(f);
    // Nothing to choose: straight to sea.
    if (choices(v, i).length <= CAMPAIGN[i].slots && i < 3) void sail(i, f);
    else go("harbour");
  };

  const home = () => {
    quiet();
    setBanner(null);
    setSay("");
    go("title");
    void idle();
  };

  const pick = (k: FriendKind) => {
    if (typeof where !== "number") return;
    const { slots } = CAMPAIGN[where];
    sounds.current?.click();
    setFleet((f) => (f.includes(k) ? f.filter((x) => x !== k) : [...f, k].slice(-slots)));
  };

  const today = nepalDate();
  const next = reached(voyage);
  const finished = !!voyage.best.leviathan;
  const row = streak(voyage, today);
  const dayOpen = !!voyage.best.sponges;

  const share = () => {
    const b = battle.current;
    if (!b) return;
    const text = `Tin Tide, day ${dayNumber(today)}: ${voyage.days[today] ?? 0} points, ${clock(b.time)}, ${
      b.lost === 0 ? "all ships afloat" : `${b.lost} lost`
    }\n${window.location.origin}/tub-war`;
    void navigator.clipboard?.writeText(text).then(
      () => setCopied(true),
      () => {},
    );
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" && e.key.toLowerCase() !== "p") return;
      if (screenRef.current === "battle") go("paused");
      else if (screenRef.current === "paused") go("battle");
    };
    const hide = () => {
      if (document.visibilityState === "hidden" && screenRef.current === "battle") go("paused");
    };
    window.addEventListener("keydown", key);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("keydown", key);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [go]);

  return (
    <div
      className={
        full
          ? "relative min-h-0 w-full flex-1 overflow-hidden bg-surface"
          : "relative h-[78svh] max-h-[820px] min-h-[480px] w-full overflow-hidden rounded-md bg-surface"
      }
    >
      <div ref={box} className="absolute inset-0 touch-none" />

      {screen === "battle" && (
        <>
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3">
            <p
              className="rounded-[5px] bg-[#0f1c24]/75 px-2.5 py-1.5 text-sm font-semibold tabular-nums text-[#fff7e6]"
              aria-live="polite"
            >
              {aim}
            </p>
            <button
              type="button"
              onClick={() => go("paused")}
              className="pointer-events-auto flex h-10 min-w-10 items-center justify-center rounded-[5px] bg-[#0f1c24]/75 px-3 text-sm font-semibold text-[#fff7e6]"
            >
              Pause
            </button>
          </div>
          {banner && (
            <div className="pointer-events-none absolute inset-x-0 top-16 mx-auto w-fit max-w-[92%] rounded-[5px] bg-[#0f1c24]/75 px-4 py-2 text-center text-[#fff7e6]">
              <p className="font-heading text-2xl sm:text-3xl">{banner.title}</p>
              <p className="mx-auto mt-0.5 max-w-[34ch] font-medium">{banner.text}</p>
            </div>
          )}
          {!banner && say && (
            <p
              aria-live="polite"
              className="pointer-events-none absolute inset-x-0 top-16 mx-auto w-fit max-w-[92%] rounded-[5px] bg-[#0f1c24]/75 px-3 py-1.5 text-center font-semibold text-[#fff7e6]"
            >
              {say}
            </p>
          )}
        </>
      )}

      <div
        className="pointer-events-none absolute inset-x-0 bottom-4 mx-auto w-36 opacity-0 transition-opacity duration-300"
        aria-hidden
      >
        <div
          ref={arm}
          className="h-1.5 origin-left rounded-[3px] bg-[#fff7e6] shadow-[0_0_0_1.5px_rgb(15_28_36/0.7)]"
        />
      </div>

      <div ref={ghost} className="pointer-events-none absolute top-0 left-0 opacity-0" aria-hidden>
        <Finger />
      </div>

      {screen === "loading" && (
        <p className="absolute inset-x-0 top-1/2 text-center text-muted" aria-live="polite">
          Running the bath
        </p>
      )}
      {busy && screen !== "loading" && (
        <p className="absolute inset-x-0 top-1/3 text-center font-semibold text-[#fff7e6] [text-shadow:0_1px_4px_rgb(0_0_0/0.8)]">
          Filling up
        </p>
      )}

      {screen === "failed" && (
        <Sheet label="Something went wrong">
          <h2 className="font-heading text-2xl">The water went down</h2>
          <p className="mt-1 text-muted">
            The picture couldn't start, or this browser took it away. Your voyage is saved.
          </p>
          <button
            type="button"
            className={`${lobbyUi.button} mt-4 w-full`}
            onClick={() => window.location.reload()}
          >
            Reload
          </button>
        </Sheet>
      )}

      {screen === "title" && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center p-3 sm:justify-start sm:p-6">
          <div className="pointer-events-auto w-full max-w-sm rounded-md bg-surface p-4 text-fg shadow-xl ring-1 ring-line">
            <p className="text-sm text-muted">
              {finished
                ? "The sea is yours"
                : `${PLACES[CAMPAIGN[next].def.place].name}, battle ${next + 1} of ${CAMPAIGN.length}`}
            </p>
            <button
              type="button"
              className={`${lobbyUi.button} mt-2 w-full`}
              disabled={busy}
              onClick={() => harbour(next)}
            >
              {finished ? "Fight the Leviathan again" : CAMPAIGN[next].def.name}
            </button>
            <button
              type="button"
              className={`${lobbyUi.secondaryButton} mt-2 w-full`}
              disabled={!dayOpen || busy}
              onClick={() => void sail("day", [])}
            >
              {dayOpen
                ? `Today's battle${voyage.days[today] ? `: ${voyage.days[today]} points` : ""}`
                : "Today's battle opens after the sponge reef"}
            </button>
            <div className="mt-2 flex items-center gap-2">
              <button type="button" className={lobbyUi.quietButton} onClick={() => go("chart")}>
                All battles
              </button>
              <button
                type="button"
                className={lobbyUi.quietButton}
                onClick={() => {
                  back.current = "title";
                  go("settings");
                }}
              >
                Settings
              </button>
              {row > 1 && (
                <span className="ml-auto text-sm text-muted">{`${row} days in a row`}</span>
              )}
            </div>
          </div>
        </div>
      )}

      {screen === "harbour" && typeof where === "number" && (
        <Harbour
          voyage={voyage}
          index={where}
          fleet={fleet}
          choices={choices(voyage, where)}
          onPick={pick}
          onGo={() => void sail(where, fleet)}
          onBack={home}
        />
      )}

      {screen === "paused" && (
        <Sheet label="Paused">
          <h2 className="font-heading text-2xl">Paused</h2>
          <p className="mt-1 text-muted">{battle.current?.def.brief}</p>
          <button
            type="button"
            className={`${lobbyUi.button} mt-4 w-full`}
            onClick={() => go("battle")}
            autoFocus
          >
            Carry on
          </button>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              className={lobbyUi.secondaryButton}
              onClick={() => void sail(where, fleet)}
            >
              Start again
            </button>
            <button type="button" className={lobbyUi.secondaryButton} onClick={home}>
              Harbour
            </button>
            <button
              type="button"
              className={lobbyUi.secondaryButton}
              onClick={() => {
                back.current = "paused";
                go("settings");
              }}
            >
              Settings
            </button>
            {full && (
              <button type="button" className={lobbyUi.secondaryButton} onClick={exit}>
                Exit full screen
              </button>
            )}
          </div>
        </Sheet>
      )}

      {screen === "result" && battle.current && (
        <Result
          battle={battle.current}
          index={typeof where === "number" ? where : null}
          daily={daily}
          wins={wins}
          copied={copied}
          onCopy={share}
          onNext={() => {
            const i = (where as number) + 1;
            if (i < CAMPAIGN.length) harbour(i);
            else home();
          }}
          onAgain={() => void sail(where, fleet)}
          onBack={home}
        />
      )}

      {screen === "ending" && (
        <Sheet label="The end">
          <h2 className="font-heading text-2xl">The key stops turning</h2>
          <p className="mt-2">
            The Leviathan rolls over, lets out a long breath, and floats. It turns out it had only
            wanted winding by someone kinder.
          </p>
          <p className="mt-2">
            Your ships line up along the beach. Behind you, somebody is calling that the water is
            getting cold. Ahead of you there's a great deal more of it.
          </p>
          <p className="mt-3 text-sm text-muted">
            {`${Object.keys(voyage.best).length} of ${CAMPAIGN.length} battles won. There's a new one every day, and marks still to earn.`}
          </p>
          <button
            type="button"
            className={`${lobbyUi.button} mt-4 w-full`}
            onClick={home}
            autoFocus
          >
            Sail home
          </button>
        </Sheet>
      )}

      {screen === "chart" && <Chart voyage={voyage} onPick={harbour} onBack={() => go("title")} />}
      {screen === "settings" && settings && (
        <SettingsPanel
          settings={settings}
          picture={level}
          onChange={change}
          onBack={() => go(back.current)}
        />
      )}
    </div>
  );
}

/** What's left to do, in a few words. */
function progress(b: Battle): string {
  const { goal } = b.def;
  const foes =
    b.afloat("pirate").length +
    b.def.waves.slice(b.def.waves.length - b.wavesLeft).reduce((n, w) => n + w.ships.length, 0);
  if (goal.type === "last")
    return goal.seconds > 1e6
      ? ""
      : `Hold on: ${clock(Math.max(0, Math.ceil(goal.seconds - b.time)))}`;
  if (goal.type === "stop") return `${foes} to stop, ${b.escaped} got away`;
  if (goal.type === "escort") return `${b.safe} of ${goal.need} ducklings across`;
  if (goal.type === "plug")
    return b.ships.some((s) => s.kind === "plug")
      ? "Bring the plug home"
      : b.plugHeld > 0
        ? "Pulling"
        : "Get Button to the chain";
  if (goal.type === "whale")
    return `The Leviathan: ${b.whale?.bombs ?? 0} ${b.whale?.bombs === 1 ? "bomb" : "bombs"} down`;
  return `${foes} ${foes === 1 ? "pirate" : "pirates"} left`;
}

/** A drawn fingertip and its ripple. */
function Finger() {
  return (
    <svg
      width="74"
      height="96"
      viewBox="0 0 74 96"
      className="-translate-x-[26px] -translate-y-[18px] drop-shadow-lg"
    >
      <title>Drag</title>
      <ellipse
        cx="26"
        cy="18"
        rx="24"
        ry="11"
        fill="none"
        stroke="#fff7e6"
        strokeWidth="2.5"
        opacity="0.8"
      />
      <path
        d="M20 22c0-7 11-7 11.500 0l2 25c1-6 10-6 11 0 2-5 9-4 10 1 2-3 8-2 9 3l1 18c0 14-8 24-21 24-11 0-17-5-22-14L9 60c-3-6 4-10 8-5l6 6z"
        fill="#fff7e6"
        stroke="#0f1c24"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}
