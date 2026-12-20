"use client";

import {
  type Action,
  type Cue,
  DEFAULT_OPTIONS,
  DIFFICULTY_CHOICES,
  judgeTap,
  LEVELS,
  type PullOptions,
  ROUTE_CHOICES,
  ropeAt,
  stopIndexAt,
  type TableView,
  TEAM_CHOICES,
  TIMER_CHOICES,
} from "@khelghar/chariot-pull";
import { useCallback, useEffect, useRef, useState } from "react";
import { useGameStage } from "@/components/game-stage";
import { ChoiceRow, PlayModes } from "@/components/lobby/play-modes";
import { lobbyUi as ui } from "@/components/lobby/ui";
import { WaitingRoom } from "@/components/lobby/waiting-room";
import { TableTalk } from "@/components/talk/table-talk";
import { useTheme } from "@/components/theme/theme-provider";
import type { ChariotAudio } from "./audio";
import { JUDGE_LOOK } from "./look";
import type { FrameState, StageView } from "./stage-view";
import { type Received, type Send, useLocalTable, useOnlineTable } from "./use-chariot";

const OPTIONS_KEY = "khelghar:chariot-pull:options";

export function ChariotGame() {
  const { full } = useGameStage();
  const local = useLocalTable();
  const online = useOnlineTable();
  const [options, setOptions] = useState<PullOptions>(DEFAULT_OPTIONS);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(OPTIONS_KEY) ?? "null");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, once
      if (saved) setOptions({ ...DEFAULT_OPTIONS, ...saved });
    } catch {}
  }, []);
  const pick = (o: PullOptions) => {
    setOptions(o);
    try {
      localStorage.setItem(OPTIONS_KEY, JSON.stringify(o));
    } catch {}
  };

  useEffect(() => {
    if (!online.notice) return;
    const t = setTimeout(online.clearNotice, 3000);
    return () => clearTimeout(t);
  }, [online.notice, online.clearNotice]);

  if (local.got) {
    return <PullTable got={local.got} send={local.send} onLeave={local.leave} solo />;
  }

  if (online.conn.status === "in-room" && online.got) {
    const view = online.got.view;
    return (
      <div className={full ? "flex min-h-0 flex-1 flex-col gap-3" : "space-y-4"}>
        {online.conn.dropped && (
          <p className={ui.error}>Connection lost. Getting your spot back…</p>
        )}
        {online.notice && <p className={ui.error}>{online.notice}</p>}
        {view.phase === "lobby" && online.lobby && (
          <WaitingRoom
            lobby={online.lobby}
            gameName="Chariot Pull"
            onStartWithBots={online.startWithBots}
          />
        )}
        <PullTable got={online.got} send={online.send} onLeave={online.leave} />
        <div className={full ? "lg:hidden" : "mx-auto max-w-md"}>
          <TableTalk
            lines={online.talk.lines}
            meId={online.talk.meId}
            onSay={online.talk.say}
            voice={online.voice}
            onReport={online.report}
          />
        </div>
      </div>
    );
  }

  const busy = online.conn.status === "connecting";
  const rows = <OptionRows options={options} onChange={pick} />;
  return (
    <div className="space-y-4">
      <PlayModes
        busy={busy}
        error={online.conn.status === "error" ? online.conn.message : null}
        onEnter={(req, name) => {
          if (req.mode === "solo") local.play(options, name);
          else void online.enter(req, name, options);
        }}
        soloOptions={rows}
        friendsOptions={
          <p className="text-sm text-muted">The host picks the route and rules in the room.</p>
        }
        soloText={`You and ${options.team - 1} bot pullers. No waiting.`}
      />
      <div className="mx-auto max-w-5xl">
        <HowToPlay />
      </div>
    </div>
  );
}

function OptionRows({
  options,
  onChange,
  disabled,
}: {
  options: PullOptions;
  onChange: (o: PullOptions) => void;
  disabled?: boolean;
}) {
  const set =
    <K extends keyof PullOptions>(k: K) =>
    (v: PullOptions[K]) =>
      !disabled && onChange({ ...options, [k]: v });
  return (
    <div className={`space-y-3 ${disabled ? "pointer-events-none opacity-70" : ""}`}>
      <ChoiceRow
        label="Route"
        value={options.route}
        choices={ROUTE_CHOICES}
        onChange={set("route")}
      />
      <ChoiceRow
        label="Difficulty"
        value={options.difficulty}
        choices={DIFFICULTY_CHOICES}
        onChange={set("difficulty")}
      />
      <ChoiceRow
        label="Timer"
        value={options.timer}
        choices={TIMER_CHOICES}
        onChange={set("timer")}
      />
      <ChoiceRow
        label="Pullers on the ropes"
        value={options.team}
        choices={TEAM_CHOICES.map((n) => ({ id: n, label: String(n) }))}
        onChange={set("team")}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------

const CUE_LOOK: Record<Cue, { text: string; hint: string }> = {
  pull: { text: "Pull", hint: "Everyone together, on the beat" },
  left: { text: "← Left rope", hint: "Corner: pull the left rope" },
  right: { text: "Right rope →", hint: "Corner: pull the right rope" },
  hold: { text: "Hold", hint: "Helpers are lifting a low wire. Don't pull!" },
  steady: { text: "Wait", hint: "The handlers are steadying the chariot" },
};

const KEYS: Record<string, Action> = {
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
  Space: "pull",
  ArrowUp: "pull",
  KeyW: "pull",
  Enter: "pull",
};

interface Live {
  round: number;
  /** Audio clock time of beat 0, seconds; null when no run is on. */
  runStart: number | null;
  myPullAt: number | null;
  myAction: Action | null;
  cheerAt: number | null;
  seenEvents: Set<string>;
}

function PullTable({
  got,
  send,
  onLeave,
  solo = false,
}: {
  got: Received;
  send: Send;
  onLeave: () => void;
  solo?: boolean;
}) {
  const view = got.view;
  const { theme, soundOn } = useTheme();
  const { full } = useGameStage();
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<StageView | null>(null);
  const audioRef = useRef<ChariotAudio | null>(null);
  const audioMod = useRef<typeof import("./audio") | null>(null);
  const viewRef = useRef(view);
  const themeRef = useRef(theme);
  const soundRef = useRef(soundOn);
  const live = useRef<Live>({
    round: 0,
    runStart: null,
    myPullAt: null,
    myAction: null,
    cheerAt: null,
    seenEvents: new Set(),
  });
  const [hud, setHud] = useState({ t: null as number | null, beatPulse: 0 });
  const [banner, setBanner] = useState<string | null>(null);

  useEffect(() => {
    viewRef.current = view;
  });

  // ---- sound ----
  useEffect(() => {
    import("./audio").then((m) => (audioMod.current = m));
    return () => audioRef.current?.close();
  }, []);
  const ensureAudio = useCallback(() => {
    if (!audioRef.current && audioMod.current)
      audioRef.current = new audioMod.current.ChariotAudio();
    const a = audioRef.current;
    if (a) {
      void a.resume();
      a.setMuted(!soundRef.current);
    }
    return a;
  }, []);
  useEffect(() => {
    soundRef.current = soundOn;
    audioRef.current?.setMuted(!soundOn);
  }, [soundOn]);

  const runTime = useCallback(() => {
    const a = audioRef.current;
    const start = live.current.runStart;
    if (!a || start === null) return null;
    return (a.now - a.latency - start) * 1000;
  }, []);

  // ---- follow the table: start the band, react to events ----
  useEffect(() => {
    const L = live.current;
    const playing = view.phase === "countdown" || view.phase === "running";
    if (playing && view.round !== L.round && view.startsInMs !== undefined) {
      L.round = view.round;
      L.seenEvents = new Set();
      L.cheerAt = null;
      L.myPullAt = null;
      const a = ensureAudio();
      if (a) {
        const late = (performance.now() - got.at) / 1000;
        L.runStart = a.now + view.startsInMs / 1000 - late;
        a.startBand(L.runStart, view.bpm, view.countIn);
      }
    }
    if (!playing && L.runStart !== null) {
      L.runStart = null;
      audioRef.current?.stopBand(0.8);
      if (view.run?.result?.arrived) audioRef.current?.sfx("arrive");
    }
    for (const e of view.run?.events ?? []) {
      const key = `${view.round}:${e.beat}:${e.kind}`;
      if (L.seenEvents.has(key)) continue;
      L.seenEvents.add(key);
      setBanner(e.text);
      const a = audioRef.current;
      if (e.kind === "stop") {
        L.cheerAt = runTime();
        a?.sfx("cheer");
      } else if (e.kind === "wire") a?.sfx("bell");
      else if (e.kind === "steady") a?.sfx("creak");
    }
  }, [view, got.at, ensureAudio, runTime]);

  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner(null), 2600);
    return () => clearTimeout(t);
  }, [banner]);

  // ---- pulling ----
  const cueFor = useCallback((v: TableView, k: number): Cue => {
    const c = v.run?.cues.find((x) => x.beat === k)?.cue;
    if (c) return c;
    if (v.run?.steadyLeft) return "steady";
    return ropeAt(v.route, v.run?.distance ?? 0);
  }, []);

  const pull = useCallback(
    (action: Action) => {
      const v = viewRef.current;
      if (v.phase !== "countdown" && v.phase !== "running") return;
      ensureAudio();
      const t = runTime();
      const level = LEVELS[v.options.difficulty];
      if (t === null || t < -level.windowMs) return;
      const beatMs = 60_000 / v.bpm;
      const k = Math.round(t / beatMs);
      const offset = t - k * beatMs;
      const L = live.current;
      L.myPullAt = t;
      L.myAction = action;
      const a = audioRef.current;
      a?.sfx("pull");
      if (Math.abs(offset) <= level.windowMs) {
        const j = judgeTap(cueFor(v, k), { action, offset }, level);
        if (j !== "rest") stageRef.current?.flash(JUDGE_LOOK[j].label, JUDGE_LOOK[j].color);
        if (j === "perfect") a?.sfx("perfect");
        else if (j === "good") a?.sfx("good");
        else if (j === "jolt" || j === "wrong") a?.sfx("miss");
      }
      send("tap", { t, action });
    },
    [cueFor, ensureAudio, runTime, send],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const action = KEYS[e.code];
      if (!action) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
      const p = viewRef.current.phase;
      if (p !== "countdown" && p !== "running") return;
      e.preventDefault();
      if (!e.repeat) pull(action);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pull]);

  // ---- the HUD clock ----
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const loop = (now: number) => {
      if (now - last > 50) {
        last = now;
        const t = runTime();
        const beatMs = 60_000 / viewRef.current.bpm;
        const phase = t === null ? 0 : (((t % beatMs) + beatMs) % beatMs) / beatMs;
        setHud({ t, beatPulse: phase });
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [runTime]);

  // ---- the PixiJS scene ----
  useEffect(() => {
    let stage: StageView | null = null;
    let disposed = false;
    const frame = (): FrameState => {
      const v = viewRef.current;
      const L = live.current;
      const t = runTime();
      const beatMs = 60_000 / v.bpm;
      const k = t === null ? 0 : Math.round(t / beatMs);
      const cue = t === null ? null : cueFor(v, k);
      const beatTime = k * beatMs;
      return {
        t,
        beatMs,
        distance: v.run?.distance ?? 0,
        speed: v.run?.speed ?? 0,
        sway: v.run?.sway ?? 0,
        steady: (v.run?.steadyLeft ?? 0) > 0,
        hold: cue === "hold",
        cue,
        route: v.route,
        cheerAt: L.cheerAt,
        pullers: v.seats.map((s) => {
          if (!s) return null;
          const others =
            t !== null &&
            t >= 0 &&
            (cue === "pull" || cue === "left" || cue === "right") &&
            s.judge !== "miss";
          return {
            name: s.name,
            isYou: s.isYou,
            judge: s.judge,
            action: s.isYou ? L.myAction : (cue as Action | null),
            pulledAt: s.isYou ? L.myPullAt : others ? beatTime : null,
          };
        }),
      };
    };
    import("./stage-view").then(({ StageView }) => {
      if (disposed || !containerRef.current) return;
      stage = new StageView(themeRef.current, frame);
      stageRef.current = stage;
      void stage.mount(containerRef.current);
    });
    return () => {
      disposed = true;
      stage?.destroy();
      stageRef.current = null;
    };
  }, [cueFor, runTime]);

  useEffect(() => {
    themeRef.current = theme;
    stageRef.current?.setTheme(theme);
  }, [theme]);

  const me = view.mySeat !== null ? view.seats[view.mySeat] : null;
  const isHost = solo || !!me?.isHost;
  const run = view.run;
  const beatMs = 60_000 / view.bpm;
  const t = hud.t;
  const playing = view.phase === "countdown" || view.phase === "running";
  const k = t === null ? 0 : Math.round(t / beatMs);
  const cue: Cue | null =
    playing && t !== null ? (t < -beatMs / 2 ? null : cueFor(view, Math.max(0, k))) : null;
  const countIn = playing && t !== null && t < -beatMs / 2 ? Math.ceil(-t / beatMs) : null;
  const progress = run ? Math.min(1, run.distance / view.route.length) : 0;
  const stopIdx = run ? stopIndexAt(view.route, run.distance) : 0;
  const nextStop = view.route.stops[Math.min(stopIdx + 1, view.route.stops.length - 1)];
  const secondsLeft =
    run?.limitBeats != null && t !== null
      ? Math.max(0, Math.ceil(((run.limitBeats - 0.5) * beatMs - Math.max(0, t)) / 1000))
      : null;
  const pulse = 1 + Math.max(0, 1 - hud.beatPulse * 4) * 0.08;

  return (
    <div className={full ? "flex min-h-0 flex-1 flex-col gap-3" : "space-y-3"}>
      {view.phase === "lobby" && (
        <LobbyPanel view={view} isHost={isHost} send={send} onLeave={onLeave} />
      )}

      <div
        className={
          full
            ? "relative flex min-h-[240px] flex-1 flex-col overflow-hidden rounded-md ring-1 ring-line"
            : "relative overflow-hidden rounded-md ring-1 ring-line"
        }
      >
        <div
          ref={containerRef}
          className={
            full ? "min-h-[240px] w-full flex-1" : "h-[min(110vw,30rem)] w-full sm:h-[30rem]"
          }
        />

        {run && (
          <div className="pointer-events-none absolute inset-x-0 top-0 space-y-2 p-3">
            <div className="flex items-center gap-3 text-xs font-semibold text-white drop-shadow">
              <span className="whitespace-nowrap">Next: {nextStop.name}</span>
              <div className="relative h-2 flex-1 rounded-full bg-black/35">
                <div
                  className="h-2 rounded-full bg-amber-400"
                  style={{ width: `${progress * 100}%` }}
                />
                {view.route.stops.map((s) => (
                  <span
                    key={s.name}
                    className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white ring-2 ring-black/40"
                    style={{ left: `${(s.at / view.route.length) * 100}%` }}
                    title={s.name}
                  />
                ))}
              </div>
              {secondsLeft !== null && <span className="tabular-nums">{fmt(secondsLeft)}</span>}
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold text-white drop-shadow">
              <span>Sway</span>
              <div className="h-1.5 w-28 rounded-full bg-black/35">
                <div
                  className={`h-1.5 rounded-full ${run.sway > 0.7 ? "bg-red-500" : run.sway > 0.4 ? "bg-amber-400" : "bg-emerald-400"}`}
                  style={{ width: `${run.sway * 100}%` }}
                />
              </div>
            </div>
          </div>
        )}

        {banner && playing && (
          <p className="pointer-events-none absolute inset-x-0 top-16 mx-auto w-fit max-w-[90%] rounded-[4px] bg-black/60 px-4 py-1.5 text-center text-sm font-semibold text-white">
            {banner}
          </p>
        )}

        {playing && (countIn !== null || cue) && (
          <div className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-black/55 px-4 py-2 text-white">
            {countIn !== null ? (
              <p className="text-3xl font-bold tabular-nums">{countIn}</p>
            ) : (
              <>
                <p
                  className={`text-2xl font-bold ${cue === "hold" || cue === "steady" ? "text-sky-300" : "text-amber-300"}`}
                  style={{
                    transform: `scale(${cue === "hold" || cue === "steady" ? 1 : pulse})`,
                    transformOrigin: "left center",
                  }}
                >
                  {CUE_LOOK[cue!].text}
                </p>
                <p className="text-xs text-white/80">{CUE_LOOK[cue!].hint}</p>
              </>
            )}
          </div>
        )}
      </div>

      {playing && <PullButtons onPull={pull} cue={cue} />}

      {view.phase === "results" && run?.result && (
        <Results view={view} isHost={isHost} solo={solo} send={send} onLeave={onLeave} />
      )}

      {(playing || view.phase === "results") && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <span>Keys: A or ← left rope, Space or ↑ pull, D or → right rope.</span>
          {playing && (
            <button className={ui.quietButton} onClick={onLeave}>
              {solo ? "Stop" : "Leave"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

function PullButtons({ onPull, cue }: { onPull: (a: Action) => void; cue: Cue | null }) {
  const btn = (a: Action, label: string) => (
    <button
      type="button"
      onPointerDown={(e) => {
        e.preventDefault();
        onPull(a);
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={`select-none rounded-md px-3 py-5 text-lg font-bold ring-1 transition active:scale-95 sm:py-6 ${
        cue === a ? "bg-accent text-accent-fg ring-accent" : "bg-surface text-fg ring-line"
      }`}
      style={{ touchAction: "manipulation" }}
    >
      {label}
    </button>
  );
  return (
    <div className="grid grid-cols-[1fr_1.4fr_1fr] gap-2">
      {btn("left", "← Left")}
      {btn("pull", "Pull")}
      {btn("right", "Right →")}
    </div>
  );
}

function LobbyPanel({
  view,
  isHost,
  send,
  onLeave,
}: {
  view: TableView;
  isHost: boolean;
  send: Send;
  onLeave: () => void;
}) {
  const humans = view.seats.filter((s) => s?.kind === "human").length;
  return (
    <div className={`${ui.panel} grid gap-4 md:grid-cols-2`}>
      <div className="space-y-3">
        <h2 className="font-heading text-lg font-semibold">The team</h2>
        <ul className="space-y-1 text-sm">
          {view.seats.map((s, i) => (
            <li key={i} className="flex items-center gap-2">
              <span className="w-5 text-muted">{i + 1}.</span>
              {s ? (
                <span>
                  {s.name}
                  {s.isYou && " (you)"}
                  {s.isHost && " · host"}
                </span>
              ) : (
                <span className="text-muted">Open spot (a bot pulls if nobody joins)</span>
              )}
            </li>
          ))}
        </ul>
        {isHost ? (
          <button className={ui.button} onClick={() => send("start", {})}>
            Start pulling{humans < view.options.team ? " (bots fill the open spots)" : ""}
          </button>
        ) : (
          <p className="text-sm text-muted">Waiting for the host to start.</p>
        )}
        <button className={`${ui.quietButton} ml-2`} onClick={onLeave}>
          Leave
        </button>
      </div>
      <div className="space-y-2">
        <h2 className="font-heading text-lg font-semibold">
          Rules {isHost ? "(you pick)" : "(the host picks)"}
        </h2>
        <OptionRows
          options={view.options}
          disabled={!isHost}
          onChange={(o) => send("setOptions", o)}
        />
      </div>
    </div>
  );
}

function Results({
  view,
  isHost,
  solo,
  send,
  onLeave,
}: {
  view: TableView;
  isHost: boolean;
  solo: boolean;
  send: Send;
  onLeave: () => void;
}) {
  const r = view.run!.result!;
  return (
    <div className={`${ui.panel} space-y-4`}>
      <div className="text-center">
        <p className="text-3xl" aria-label={`${r.stars} of 3 stars`}>
          {"★".repeat(r.stars)}
          <span className="text-muted">{"☆".repeat(3 - r.stars)}</span>
        </p>
        <h2 className="font-heading text-2xl font-bold">
          {r.arrived
            ? `You pulled the chariot to ${r.lastStop}!`
            : `The chariot rests near ${r.lastStop} for the night`}
        </h2>
        <p className="text-muted">
          {r.arrived
            ? `${fmt(Math.round(r.seconds))} on the ropes. `
            : `You got ${Math.round((r.distance / view.route.length) * 100)}% of the way. `}
          Team timing {Math.round(r.sync * 100)}%.{" "}
          {r.steadies === 0
            ? "Not one stop to steady it."
            : `The handlers steadied it ${r.steadies} time${r.steadies > 1 ? "s" : ""}.`}
        </p>
      </div>
      <table className="mx-auto w-full max-w-lg text-sm">
        <thead className="text-muted">
          <tr>
            <th className="text-left font-semibold">Puller</th>
            <th className="font-semibold">Perfect</th>
            <th className="font-semibold">Good</th>
            <th className="font-semibold">Missed</th>
          </tr>
        </thead>
        <tbody>
          {view.seats.map((s, i) =>
            s ? (
              <tr key={i} className={s.isYou ? "font-semibold" : ""}>
                <td>
                  {s.name}
                  {s.kind === "bot" && <span className="text-muted"> (bot)</span>}
                  {s.isYou && " (you)"}
                </td>
                <td className="text-center tabular-nums">{s.stats.perfect}</td>
                <td className="text-center tabular-nums">{s.stats.good}</td>
                <td className="text-center tabular-nums">
                  {s.stats.miss + s.stats.wrong + s.stats.jolt}
                </td>
              </tr>
            ) : null,
          )}
        </tbody>
      </table>
      <div className="flex flex-wrap justify-center gap-2">
        {isHost ? (
          <>
            <button className={ui.button} onClick={() => send(solo ? "again" : "start", {})}>
              Pull again
            </button>
            {!solo && (
              <button className={ui.quietButton} onClick={() => send("again", {})}>
                Change the rules
              </button>
            )}
          </>
        ) : (
          <p className="text-sm text-muted">The host can start another pull.</p>
        )}
        <button className={ui.quietButton} onClick={onLeave}>
          {solo ? "Back to the menu" : "Leave"}
        </button>
      </div>
    </div>
  );
}

function HowToPlay() {
  return (
    <details className={`${ui.panel} text-sm text-fg`}>
      <summary className="cursor-pointer font-semibold text-fg">How to play</summary>
      <ul className="mt-3 list-disc space-y-1.5 pl-5">
        <li>
          Everyone pulls the chariot together. Tap <b>Pull</b> (or Space) on every beat of the drum.
          The more of the team pulls on the beat, the faster it rolls.
        </li>
        <li>
          At corners, pull the <b>left</b> or <b>right</b> rope instead (A and D, or the arrow
          keys).
        </li>
        <li>
          At a low wire, a bell rings and helpers lift the wire over the spire with bamboo poles.{" "}
          <b>Hold</b> for those beats: pulling then jolts the chariot.
        </li>
        <li>
          Pulling off the beat, missing beats and narrow lanes make the chariot sway. Too much sway
          and the handlers stop everyone to steady it, which costs time.
        </li>
        <li>
          Reach the last stop before the timer runs out. Bots take any open spot on the ropes, so
          you can always play, alone or with friends.
        </li>
        <li>
          Inspired by the Rato Machhindranath Jatra in Patan, where the city pulls a tall chariot
          from Pulchowk to Jawalakhel. The game shows the festive pull, not the rituals.
        </li>
      </ul>
    </details>
  );
}
