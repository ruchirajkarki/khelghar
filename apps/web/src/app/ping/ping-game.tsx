"use client";

import {
  CODE_LENGTH,
  cleanName,
  DEFAULT_TRACK_ID,
  formatHeight,
  GOOD_MS,
  getTrack,
  heightCm,
  NAME_MAX,
  normalizeCode,
  type RaceView,
  RUN_MS,
  type RunResult,
  START_DEG,
  SwingRun,
  type TrackInfo,
} from "@khelghar/ping";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { StageSplit, useGameStage } from "@/components/game-stage";
import { lobbyUi } from "@/components/lobby/ui";
import { TableTalk } from "@/components/talk/table-talk";
import { useTheme } from "@/components/theme/theme-provider";
import { countPlay } from "@/lib/count-play";
import type { PingAudio } from "./audio";
import type { FrameState, SwingView } from "./swing-view";
import { usePingRoom } from "./use-ping-room";

const BEST_KEY = "khelghar:ping:best";
const NAME_KEY = "khelghar:name";

const ui = {
  panel: lobbyUi.panel,
  button: lobbyUi.button,
  quietButton: lobbyUi.quietButton,
  input: lobbyUi.input,
  tab: (on: boolean) =>
    `rounded-[4px] px-4 py-1.5 text-sm font-semibold ring-1 transition ${
      on
        ? "bg-accent text-accent-fg ring-accent"
        : "bg-surface text-fg ring-line hover:ring-accent/60"
    }`,
  label: lobbyUi.label,
  notice: "rounded-[5px] bg-surface-2 px-4 py-2 text-sm text-fg ring-1 ring-accent/50",
  error: lobbyUi.error,
};

type Phase = "idle" | "countin" | "running" | "done";
type Mode = "solo" | "online";

interface Hud {
  secondsLeft: number;
  nowCm: number;
  peakCm: number;
  streak: number;
}

interface Live {
  run: SwingRun | null;
  /** AudioContext time of t = 0. */
  runStart: number;
  track: TrackInfo;
  mode: Mode;
  finished: boolean;
  /** Last online race number we started. */
  raceNo: number;
}

export function PingGame() {
  const { theme, soundOn } = useTheme();
  const { full } = useGameStage();
  const [mode, setMode] = useState<Mode>("solo");
  const [phase, setPhase] = useState<Phase>("idle");
  const [hud, setHud] = useState<Hud>({
    secondsLeft: RUN_MS / 1000,
    nowCm: 0,
    peakCm: 0,
    streak: 0,
  });
  const [result, setResult] = useState<RunResult | null>(null);
  const [best, setBest] = useState(0);
  const [newBest, setNewBest] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<SwingView | null>(null);
  const audioRef = useRef<PingAudio | null>(null);
  const audioModRef = useRef<typeof import("./audio") | null>(null);
  const themeRef = useRef(theme);
  const soundRef = useRef(soundOn);
  const phaseRef = useRef<Phase>("idle");
  const bestRef = useRef(0);
  const othersRef = useRef<FrameState["others"]>([]);
  const live = useRef<Live>({
    run: null,
    runStart: 0,
    track: getTrack(DEFAULT_TRACK_ID),
    mode: "solo",
    finished: false,
    raceNo: 0,
  });

  const go = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  }, []);

  // ---- audio ----

  // Load the audio code early, so the first tap can make the AudioContext right away
  // (browsers only allow sound after a tap or key press).
  useEffect(() => {
    import("./audio").then((m) => (audioModRef.current = m));
    try {
      const b = Number(localStorage.getItem(BEST_KEY)) || 0;
      bestRef.current = b;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, once
      setBest(b);
    } catch {}
    return () => audioRef.current?.close();
  }, []);

  const ensureAudio = useCallback(() => {
    if (!audioRef.current && audioModRef.current)
      audioRef.current = new audioModRef.current.PingAudio();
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

  // ---- running a swing ----

  const runTime = () => {
    const a = audioRef.current;
    const L = live.current;
    if (!a || !L.run) return null;
    return (a.now - a.latency - L.runStart) * 1000;
  };

  const startRun = useCallback(
    (track: TrackInfo, runStart: number, m: Mode) => {
      const a = audioRef.current;
      if (!a) return;
      live.current = {
        ...live.current,
        run: new SwingRun(track.bpm, RUN_MS),
        runStart,
        track,
        mode: m,
        finished: false,
      };
      setResult(null);
      setNewBest(false);
      void a.playTrack(track, runStart, runStart + (RUN_MS + GOOD_MS) / 1000);
      go("countin");
    },
    [go],
  );

  const finishRun = useCallback(() => {
    const L = live.current;
    if (!L.run || L.finished) return;
    L.finished = true;
    const res = L.run.finish();
    setResult(res);
    go("done");
    const a = audioRef.current;
    if (res.peakCm >= 600) a?.sfx("cheer");
    if (L.mode === "solo") countPlay("ping");
    if (L.mode === "solo" && res.peakCm > bestRef.current) {
      setNewBest(bestRef.current > 0);
      bestRef.current = res.peakCm;
      setBest(res.peakCm);
      try {
        localStorage.setItem(BEST_KEY, String(res.peakCm));
      } catch {}
    }
  }, [go]);

  const startSolo = () => {
    const a = ensureAudio();
    if (!a) return;
    const track = getTrack(DEFAULT_TRACK_ID);
    othersRef.current = [];
    const lead = (track.countIn * 60) / track.bpm;
    startRun(track, a.now + 0.3 + lead, "solo");
  };

  const room = usePingRoom(
    useCallback(
      (v: RaceView, receivedAt: number) => {
        const me = v.racers.find((r) => r.isYou);
        othersRef.current = v.racers
          .filter((r) => !r.isYou && r.racing)
          .map((r) => ({ name: r.name, cm: r.peakCm }));
        const L = live.current;
        if (
          (v.phase === "countdown" || v.phase === "running") &&
          me?.racing &&
          v.race !== L.raceNo
        ) {
          L.raceNo = v.race;
          const a = ensureAudio();
          if (!a || v.startsInMs === undefined) return;
          const late = (performance.now() - receivedAt) / 1000;
          startRun(getTrack(v.trackId), a.now + v.startsInMs / 1000 - late, "online");
        }
        if (v.phase === "results" && L.mode === "online" && L.run && !L.finished) finishRun();
      },
      [ensureAudio, startRun, finishRun],
    ),
  );

  const tap = useCallback(() => {
    const L = live.current;
    const t = runTime();
    if (!L.run || L.finished || t === null || t < -GOOD_MS) return;
    const r = L.run.tap(t);
    if (!r.accepted || !r.judgement) return;
    viewRef.current?.flash(r.judgement);
    const a = audioRef.current;
    if (r.judgement === "offbeat") a?.sfx("miss");
    else {
      a?.sfx("whoosh");
      a?.sfx(r.judgement);
    }
    if (L.mode === "online") room.send("tap", { t });
  }, [room]);

  // Space or Enter to pump (unless typing in a box).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" && e.code !== "Enter") return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
      const p = phaseRef.current;
      if (p !== "countin" && p !== "running") return;
      // While swinging, space is always a pump (never presses a focused button).
      e.preventDefault();
      if (!e.repeat) tap();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tap]);

  // Game clock: judge passing beats, end the run, refresh the numbers.
  useEffect(() => {
    let raf = 0;
    let lastHud = 0;
    const loop = (now: number) => {
      const L = live.current;
      const t = runTime();
      if (L.run && !L.finished && t !== null) {
        const events = L.run.advance(t);
        if (events.length) viewRef.current?.flash("skipped");
        if (t >= 0 && phaseRef.current === "countin") go("running");
        if (t > L.run.endMs + 30) finishRun();
        if (now - lastHud > 100) {
          lastHud = now;
          const r = L.run;
          const angle = r.angleAt(t);
          setHud({
            secondsLeft: Math.max(0, Math.ceil((RUN_MS - Math.max(0, t)) / 1000)),
            nowCm: heightCm(Math.abs(angle)),
            peakCm: heightCm(r.peakDeg),
            streak: r.streak,
          });
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [finishRun, go]);

  // ---- the PixiJS scene (pixi.js only downloads on this page) ----

  useEffect(() => {
    let view: SwingView | null = null;
    let disposed = false;
    const frame = (): FrameState => {
      const L = live.current;
      const t = runTime();
      const playing = phaseRef.current !== "idle" && L.run;
      const swinging = phaseRef.current === "countin" || phaseRef.current === "running";
      return {
        t: swinging ? t : null,
        interval: 60_000 / L.track.bpm,
        deg: playing && L.run ? L.run.deg : START_DEG,
        peakCm: playing && L.run ? heightCm(L.run.peakDeg) : 0,
        bestCm: L.mode === "solo" ? bestRef.current : 0,
        others: L.mode === "online" ? othersRef.current : [],
      };
    };
    import("./swing-view").then(({ SwingView }) => {
      if (disposed || !containerRef.current) return;
      view = new SwingView(themeRef.current, frame);
      viewRef.current = view;
      void view.mount(containerRef.current);
    });
    return () => {
      disposed = true;
      view?.destroy();
      viewRef.current = null;
    };
  }, []);

  useEffect(() => {
    themeRef.current = theme;
    viewRef.current?.setTheme(theme);
  }, [theme]);

  const busy = phase === "countin" || phase === "running";

  const switchMode = (m: Mode) => {
    if (busy) return;
    setMode(m);
    live.current.mode = m;
    live.current.run = null;
    setResult(null);
    go("idle");
  };

  // A shared link (?room=ABCD) opens the race tab.
  const [linkCode, setLinkCode] = useState("");
  useEffect(() => {
    const code = normalizeCode(new URLSearchParams(window.location.search).get("room") ?? "");
    if (code.length === CODE_LENGTH) {
      /* eslint-disable react-hooks/set-state-in-effect -- read the URL once */
      setLinkCode(code);
      setMode("online");
      /* eslint-enable react-hooks/set-state-in-effect */
      live.current.mode = "online";
    }
  }, []);

  return (
    <StageSplit
      asideWidth="20rem"
      mainClassName={full ? "flex min-h-0 flex-1 flex-col gap-3" : "space-y-3"}
      aside={
        <>
          {mode === "solo" ? (
            <SoloPanel best={best} track={getTrack(DEFAULT_TRACK_ID)} />
          ) : (
            <RacePanel
              room={room}
              linkCode={linkCode}
              result={result}
              phase={phase}
              ensureAudio={ensureAudio}
            />
          )}
          {room.conn.status === "in-room" && (
            <TableTalk
              lines={room.talk.lines}
              meId={room.talk.meId}
              onSay={room.talk.say}
              voice={room.voice}
              onReport={room.report}
            />
          )}
          <HowToPlay />
        </>
      }
    >
      <div className="flex gap-2">
        <button
          className={ui.tab(mode === "solo")}
          onClick={() => switchMode("solo")}
          disabled={busy}
        >
          Solo
        </button>
        <button
          className={ui.tab(mode === "online")}
          onClick={() => switchMode("online")}
          disabled={busy}
        >
          Race with friends
        </button>
      </div>

      <div
        className={
          full
            ? "relative min-h-[56dvh] w-full flex-1 select-none overflow-hidden rounded-md ring-1 ring-line lg:min-h-[260px]"
            : "relative aspect-[3/4] w-full select-none overflow-hidden rounded-md ring-1 ring-line sm:aspect-[4/3]"
        }
        onPointerDown={(e) => {
          if (busy) {
            e.preventDefault();
            tap();
          }
        }}
      >
        <div ref={containerRef} className="absolute inset-0" />
        {phase !== "idle" && (
          <div className="pointer-events-none absolute left-3 top-3 space-y-1 rounded-[5px] bg-black/45 px-3 py-2 text-white">
            <p className="text-2xl font-bold tabular-nums">
              {phase === "countin" ? "Ready…" : `${hud.secondsLeft}s`}
            </p>
            <p className="text-sm tabular-nums">Height {formatHeight(hud.nowCm)}</p>
            <p className="text-sm tabular-nums">Highest {formatHeight(hud.peakCm)}</p>
            {phase !== "done" && hud.streak >= 4 && (
              <p className="text-sm font-semibold text-yellow-300">{hud.streak} in a row!</p>
            )}
          </div>
        )}
        {mode === "solo" && (phase === "idle" || phase === "done") && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/30 p-4">
            <div className="max-w-sm space-y-3 rounded-md bg-surface/95 p-5 text-center ring-1 ring-line">
              {result ? (
                <ResultText result={result} newBest={newBest} />
              ) : (
                <>
                  <h2 className="font-heading text-xl font-semibold">Swing the ping</h2>
                  <p className="text-sm text-muted">
                    Tap, click or press space on every beat to pump higher. Off-beat taps and missed
                    beats lose height. Thirty seconds, then see how high you went.
                  </p>
                </>
              )}
              <button className={ui.button} onClick={startSolo}>
                {result ? "Swing again" : "Start"}
              </button>
              {!soundOn && (
                <p className="text-xs text-muted">
                  Sound is off. Turn it on in the header to hear the beat.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      <button
        className={`${ui.button} w-full py-4 text-lg sm:hidden`}
        disabled={!busy}
        onPointerDown={(e) => {
          e.preventDefault();
          tap();
        }}
      >
        Pump!
      </button>
      <p className="hidden text-sm text-muted sm:block">
        Press space, or tap the picture, on the beat.
      </p>
    </StageSplit>
  );
}

function ResultText({ result, newBest }: { result: RunResult; newBest: boolean }) {
  return (
    <div className="space-y-1">
      <p className={ui.label}>{newBest ? "New best!" : "You swung"}</p>
      <p className="font-heading text-4xl font-bold text-accent">{formatHeight(result.peakCm)}</p>
      <p className="text-sm text-muted">
        {result.perfect} perfect, {result.good} good, {result.offbeat + result.skipped} missed. Best
        run of {result.bestStreak} beats.
      </p>
    </div>
  );
}

function SoloPanel({ best, track }: { best: number; track: TrackInfo }) {
  return (
    <div className={ui.panel}>
      <p className={ui.label}>Your best</p>
      <p className="font-heading text-3xl font-bold">{best ? formatHeight(best) : "None yet"}</p>
      <p className="mt-3 text-xs text-muted">
        Music: {track.name}. {track.credit}
      </p>
    </div>
  );
}

type Room = ReturnType<typeof usePingRoom>;

function RacePanel({
  room,
  linkCode,
  result,
  phase,
  ensureAudio,
}: {
  room: Room;
  linkCode: string;
  result: RunResult | null;
  phase: Phase;
  ensureAudio: () => unknown;
}) {
  const { conn, race } = room;
  const [name, setName] = useState("");
  const [code, setCode] = useState(linkCode);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, once
      setName(localStorage.getItem(NAME_KEY) ?? "");
    } catch {}
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- follow a shared link
    if (linkCode) setCode(linkCode);
  }, [linkCode]);
  useEffect(() => {
    if (!room.notice) return;
    const t = setTimeout(room.clearNotice, 3000);
    return () => clearTimeout(t);
  }, [room.notice, room.clearNotice]);

  const saveName = () => {
    const n = cleanName(name);
    try {
      localStorage.setItem(NAME_KEY, n);
    } catch {}
    return n;
  };

  if (conn.status === "in-room" && race) {
    const me = race.racers.find((r) => r.isYou);
    const host = race.racers.find((r) => r.isHost);
    const sorted =
      race.phase === "results" ? race.racers : [...race.racers].sort((a, b) => b.peakCm - a.peakCm);
    const link = `${window.location.origin}${window.location.pathname}?room=${race.code}`;
    return (
      <div className="space-y-3">
        {conn.dropped && <p className={ui.notice}>Connection lost. Getting you back…</p>}
        {room.notice && <p className={ui.error}>{room.notice}</p>}
        <div className={ui.panel}>
          <p className={ui.label}>Race code</p>
          <p className="font-mono text-4xl font-bold tracking-[0.3em] text-accent">{race.code}</p>
          <button
            className={`${ui.quietButton} mt-2`}
            onClick={() => void navigator.clipboard?.writeText(link)}
          >
            Copy invite link
          </button>
        </div>
        <div className={ui.panel}>
          <p className={ui.label}>
            {race.phase === "results"
              ? `Race ${race.race} results`
              : race.phase === "lobby"
                ? "Players"
                : "Heights"}
          </p>
          <ol className="mt-2 space-y-1.5">
            {sorted.map((r, i) => (
              <li key={r.id} className="flex items-center justify-between gap-2">
                <span className="truncate">
                  <span className="mr-2 tabular-nums text-muted">{r.place ?? i + 1}.</span>
                  {r.name}
                  {r.isYou && <span className="ml-1 text-sm text-muted">(you)</span>}
                  {r.isHost && <span className="ml-1 text-xs text-muted">host</span>}
                  {!r.connected && <span className="ml-1 text-xs text-danger">away</span>}
                </span>
                <span className="font-semibold tabular-nums">
                  {race.phase === "lobby" ? "" : r.racing ? formatHeight(r.peakCm) : "watching"}
                </span>
              </li>
            ))}
          </ol>
          {race.phase === "results" && me?.place === 1 && (
            <p className="mt-3 font-semibold text-accent">You swung highest!</p>
          )}
          {race.phase === "results" && result && me?.racing && (
            <p className="mt-2 text-xs text-muted">
              Server score {formatHeight(me.peakCm)} from your taps ({me.perfect} perfect, {me.good}{" "}
              good, {me.misses} missed).
            </p>
          )}
        </div>
        {(race.phase === "lobby" || race.phase === "results") &&
          (me?.isHost ? (
            <button
              className={`${ui.button} w-full`}
              onClick={() => (ensureAudio(), room.send("start", {}))}
            >
              {race.phase === "results" ? "Race again" : "Start the race"}
            </button>
          ) : (
            <p className="text-center text-sm text-muted">
              Waiting for {host?.name ?? "the host"} to start.
            </p>
          ))}
        {race.phase === "countdown" && (
          <p className="text-center font-semibold">Get ready, listen for the beat…</p>
        )}
        {race.phase === "running" && phase === "done" && (
          <p className="text-center text-sm text-muted">Waiting for everyone to finish…</p>
        )}
        {race.phase === "running" && !me?.racing && (
          <p className="text-center text-sm text-muted">
            This race started before you came. You’re in the next one.
          </p>
        )}
        <button
          className={`${ui.quietButton} w-full`}
          onClick={room.leave}
          disabled={phase === "running" || phase === "countin"}
        >
          Leave race
        </button>
      </div>
    );
  }

  const busy = conn.status === "connecting";
  const onCreate = (e: FormEvent) => {
    e.preventDefault();
    ensureAudio();
    void room.create(saveName());
  };
  const onJoin = (e: FormEvent) => {
    e.preventDefault();
    ensureAudio();
    void room.join(saveName(), normalizeCode(code));
  };
  return (
    <div className="space-y-3">
      <div className={ui.panel}>
        <label className={ui.label} htmlFor="ping-name">
          Your name
        </label>
        <input
          id="ping-name"
          className={`${ui.input} mt-1`}
          value={name}
          maxLength={NAME_MAX}
          placeholder="Name"
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <form className={ui.panel} onSubmit={onCreate}>
        <h2 className="font-heading text-lg font-semibold">Make a race</h2>
        <p className="text-sm text-muted">Up to 8 friends swing to the same beat. You start it.</p>
        <button className={`${ui.button} mt-2`} disabled={busy || !cleanName(name)}>
          Make a race
        </button>
      </form>
      <form className={ui.panel} onSubmit={onJoin}>
        <h2 className="font-heading text-lg font-semibold">Join a friend</h2>
        <div className="mt-2 flex gap-2">
          <input
            className={`${ui.input} font-mono uppercase tracking-widest`}
            value={code}
            placeholder="CODE"
            maxLength={CODE_LENGTH}
            onChange={(e) => setCode(normalizeCode(e.target.value))}
          />
          <button
            className={ui.button}
            disabled={busy || !cleanName(name) || code.length !== CODE_LENGTH}
          >
            Join
          </button>
        </div>
      </form>
      {busy && <p className="text-center text-sm text-muted">Connecting…</p>}
      {conn.status === "error" && <p className={ui.error}>{conn.message}</p>}
    </div>
  );
}

function HowToPlay() {
  return (
    <details className={`${ui.panel} text-sm text-muted`}>
      <summary className="cursor-pointer font-semibold text-fg">How to play</summary>
      <ul className="mt-3 list-disc space-y-1.5 pl-5">
        <li>The ping swings to the music. Every beat, the swing reaches the end of its arc.</li>
        <li>
          Tap (or press space) right on the beat to pump. The ring at the bottom closes on each
          beat.
        </li>
        <li>Perfect taps lift you most. Off-beat taps and beats you miss bring you down.</li>
        <li>After 30 seconds, your highest swing is your score. The top is 12 metres.</li>
        <li>In a race, everyone hears the same beat at once and the server scores every tap.</li>
      </ul>
    </details>
  );
}
