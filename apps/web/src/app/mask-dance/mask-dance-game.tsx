"use client";

import {
  DIFFICULTIES,
  type Difficulty,
  danceOffWinner,
  getSong,
  type Lane,
  normalizeCode,
  type RunSummary,
  SONGS,
  type TableView,
} from "@khelghar/mask-dance";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useGameStage } from "@/components/game-stage";
import { TableTalk } from "@/components/talk/table-talk";
import { useTheme } from "@/components/theme/theme-provider";
import { countPlay } from "@/lib/count-play";
import type { DanceAudio } from "./audio";
import { css, danceLook, luminance } from "./look";
import type { DancerStats, Session } from "./session";
import type { StageView } from "./stage-view";
import { useDanceRoom } from "./use-dance-room";

type Mode = "solo" | "duel" | "online";

type Screen =
  | { kind: "menu" }
  | { kind: "play"; mode: "solo" | "duel"; names: string[] }
  | {
      kind: "results";
      mode: "solo" | "duel";
      names: string[];
      results: RunSummary[];
      best: boolean;
    };

const SOLO_KEYS: Record<string, Lane> = {
  f: "drum",
  d: "drum",
  arrowleft: "drum",
  j: "cymbal",
  k: "cymbal",
  arrowright: "cymbal",
};
const DUEL_KEYS: Record<string, [number, Lane]> = {
  a: [0, "drum"],
  s: [0, "cymbal"],
  k: [1, "drum"],
  l: [1, "cymbal"],
};
const LEAD_IN = 3000;
const NAME_KEY = "khelghar:name";

function bestKey(song: string, difficulty: Difficulty) {
  return `khelghar:mask-dance:best:${song}:${difficulty}`;
}

function readBest(song: string, difficulty: Difficulty): number {
  if (typeof window === "undefined") return 0;
  return Number(localStorage.getItem(bestKey(song, difficulty)) ?? 0) || 0;
}

const DIFFICULTY_LABEL: Record<Difficulty, string> = { easy: "Easy", normal: "Normal" };

export function MaskDanceGame() {
  const { theme, soundOn } = useTheme();
  const { full } = useGameStage();
  const look = danceLook(theme);
  const boxRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<StageView | null>(null);
  const audioRef = useRef<DanceAudio | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const themeRef = useRef(theme);
  const [mounted, setMounted] = useState(0);

  const [mode, setMode] = useState<Mode>("solo");
  const [songId, setSongId] = useState(SONGS[0].id);
  const [difficulty, setDifficulty] = useState<Difficulty>("easy");
  const [names, setNames] = useState(["Player 1", "Player 2"]);
  const [screen, setScreen] = useState<Screen>({ kind: "menu" });
  const [stats, setStats] = useState<DancerStats[]>([]);
  const [best, setBest] = useState(0);

  const room = useDanceRoom();

  // ---- stage and sound ---------------------------------------------------

  useEffect(() => {
    let view: StageView | null = null;
    let disposed = false;
    import("./stage-view").then(({ StageView }) => {
      if (disposed || !boxRef.current) return;
      view = new StageView(themeRef.current);
      viewRef.current = view;
      view.setup({ dancers: 1, tracks: [] });
      view.mount(boxRef.current).then(() => setMounted((n) => n + 1));
    });
    // Load the rest early, so pressing Start opens the sound straight away.
    void import("./audio");
    void import("./session");
    return () => {
      disposed = true;
      sessionRef.current?.stop();
      view?.destroy();
      viewRef.current = null;
      audioRef.current?.dispose();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    themeRef.current = theme;
    viewRef.current?.setTheme(theme);
  }, [theme, mounted]);

  useEffect(() => {
    audioRef.current?.setMuted(!soundOn);
  }, [soundOn]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- best score lives in localStorage
    setBest(readBest(songId, difficulty));
  }, [songId, difficulty, screen.kind]);

  useEffect(() => {
    const saved = localStorage.getItem(NAME_KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, once
    if (saved) setNames((n) => [saved, n[1]]);
  }, []);

  const getAudio = useCallback(async () => {
    if (!audioRef.current) {
      const { DanceAudio } = await import("./audio");
      audioRef.current = new DanceAudio();
    }
    audioRef.current.unlock();
    audioRef.current.setMuted(!soundOn);
    return audioRef.current;
  }, [soundOn]);

  const backToMenu = useCallback(() => {
    sessionRef.current?.stop();
    sessionRef.current = null;
    viewRef.current?.setup({ dancers: 1, tracks: [] });
    setStats([]);
    setScreen({ kind: "menu" });
  }, []);

  // ---- local play (solo or two on one screen) ----------------------------

  const startLocal = useCallback(
    async (m: "solo" | "duel") => {
      const view = viewRef.current;
      if (!view) return;
      const audio = await getAudio();
      const who =
        m === "solo" ? [names[0] || "You"] : [names[0] || "Player 1", names[1] || "Player 2"];
      localStorage.setItem(NAME_KEY, names[0]);
      sessionRef.current?.stop();
      const { Session } = await import("./session");
      const session = new Session({
        songId,
        difficulty,
        names: who,
        local: who.map(() => true),
        audio,
        view,
        onStats: setStats,
        onEnd: (results) => {
          countPlay("mask-dance");
          const res = results as RunSummary[];
          let isBest = false;
          if (m === "solo" && res[0].score > readBest(songId, difficulty)) {
            localStorage.setItem(bestKey(songId, difficulty), String(res[0].score));
            isBest = true;
          }
          sessionRef.current = null;
          setScreen({ kind: "results", mode: m, names: who, results: res, best: isBest });
        },
      });
      sessionRef.current = session;
      setScreen({ kind: "play", mode: m, names: who });
      session.start(LEAD_IN);
    },
    [difficulty, getAudio, names, songId],
  );

  // ---- online dance-off ----------------------------------------------------

  const table = room.table;
  const onlineStartRef = useRef<number | null>(null);
  const mySeat = table?.mySeat ?? 0;
  const otherSeat = mySeat === 0 ? 1 : 0;

  useEffect(() => {
    if (!table || table.stage !== "playing" || table.startAt === null) return;
    const session = sessionRef.current;
    if (onlineStartRef.current === table.startAt) {
      session?.remoteUpdate(1, table.seats[otherSeat]?.live ?? null);
      return;
    }
    const view = viewRef.current;
    if (!view) return;
    onlineStartRef.current = table.startAt;
    const startAt = table.startAt;
    const delay = startAt - table.serverNow - (Date.now() - room.receivedAt);
    const who = [table.seats[mySeat]?.name ?? "You", table.seats[otherSeat]?.name ?? "Rival"];
    void (async () => {
      const audio = await getAudio();
      const { Session } = await import("./session");
      sessionRef.current?.stop();
      const s = new Session({
        songId: table.song,
        difficulty: table.difficulty,
        names: who,
        local: [true, false],
        audio,
        view,
        onStats: setStats,
        onEnd: () => {},
        onTap: (_d, lane, t) => room.queueTap({ lane, t: Math.round(t) }),
      });
      sessionRef.current = s;
      s.start(delay);
    })();
  }, [table, mySeat, otherSeat, getAudio, room]);

  useEffect(() => {
    if (table?.stage === "results" || table?.stage === "lobby" || !table) {
      if (onlineStartRef.current !== null && sessionRef.current) {
        // Let the last notes ring out, then settle on the stage.
        if (table?.stage !== "results") sessionRef.current.stop();
      }
      if (table?.stage === "lobby") onlineStartRef.current = null;
    }
  }, [table?.stage, table]);

  // ---- input ------------------------------------------------------------

  const tapLane = useCallback((dancer: number, lane: Lane) => {
    sessionRef.current?.tap(dancer, lane);
  }, []);

  const playing = screen.kind === "play" || (mode === "online" && table?.stage === "playing");
  const duel = screen.kind === "play" && screen.mode === "duel";

  useEffect(() => {
    if (!playing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (duel) {
        const hit = DUEL_KEYS[key];
        if (hit) {
          e.preventDefault();
          tapLane(hit[0], hit[1]);
        }
      } else {
        const lane = SOLO_KEYS[key];
        if (lane) {
          e.preventDefault();
          tapLane(0, lane);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playing, duel, tapLane]);

  // ---- screens ------------------------------------------------------------

  const song = getSong(songId);
  const hud = stats.length ? stats : null;
  const hudNames =
    screen.kind === "play"
      ? screen.names
      : mode === "online" && table
        ? [table.seats[mySeat]?.name ?? "You", table.seats[otherSeat]?.name ?? "Rival"]
        : [];

  return (
    <div className={full ? "flex min-h-0 flex-1 flex-col gap-3" : "flex flex-col gap-4"}>
      {playing && hud && <Hud stats={hud} names={hudNames} />}

      <div
        ref={boxRef}
        className={
          full
            ? "relative min-h-[240px] w-full flex-1 touch-none overflow-hidden rounded-md bg-surface ring-1 ring-line select-none"
            : "relative h-[min(68vh,540px)] min-h-[340px] w-full touch-none overflow-hidden rounded-md bg-surface ring-1 ring-line select-none"
        }
        aria-label="Mask dance stage"
      />

      {playing && (
        <Pads
          duel={duel}
          onTap={tapLane}
          drum={css(look.drumNote)}
          drumRim={css(look.drumNoteRim)}
          cymbal={css(look.cymbalNote)}
          cymbalRim={css(look.cymbalNoteRim)}
        />
      )}

      {screen.kind === "play" && (
        <div className="flex justify-center">
          <button onClick={backToMenu} className="text-sm text-muted hover:text-fg">
            Stop and go back
          </button>
        </div>
      )}

      {screen.kind === "results" && (
        <Results
          mode={screen.mode}
          names={screen.names}
          results={screen.results}
          isBest={screen.best}
          songTitle={song.title}
          onAgain={() => startLocal(screen.mode)}
          onMenu={backToMenu}
        />
      )}

      {screen.kind === "menu" && mode !== "online" && (
        <Menu
          mode={mode}
          setMode={setMode}
          songId={songId}
          setSongId={setSongId}
          difficulty={difficulty}
          setDifficulty={setDifficulty}
          names={names}
          setNames={setNames}
          best={best}
          onStart={() => startLocal(mode === "duel" ? "duel" : "solo")}
        />
      )}

      {screen.kind === "menu" && mode === "online" && (
        <Online
          room={room}
          onGesture={() => void getAudio()}
          setMode={setMode}
          name={names[0]}
          setName={(n) => setNames((x) => [n, x[1]])}
          songId={songId}
          setSongId={setSongId}
          difficulty={difficulty}
          setDifficulty={setDifficulty}
          onLeave={() => {
            room.leave();
            backToMenu();
          }}
        />
      )}

      {room.conn.status === "in-room" && (
        <div className={full ? "lg:hidden" : "mx-auto max-w-md"}>
          <TableTalk
            lines={room.talk.lines}
            meId={room.talk.meId}
            onSay={room.talk.say}
            voice={room.voice}
            onReport={room.report}
          />
        </div>
      )}
    </div>
  );
}

// ---- pieces of the page ------------------------------------------------------

function Hud({ stats, names }: { stats: DancerStats[]; names: string[] }) {
  return (
    <div className={`grid gap-3 ${stats.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
      {stats.map((s, i) => (
        <div key={i} className="rounded-[5px] bg-surface px-3 py-2 ring-1 ring-line">
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate text-sm text-muted">{names[i] ?? ""}</span>
            <span className="font-heading text-xl font-bold tabular-nums">
              {s.score.toLocaleString()}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-2 text-xs text-muted">
            <span className="w-16 shrink-0 tabular-nums sm:w-20">
              {s.combo > 1 ? `${s.combo} combo` : "\u00a0"}
            </span>
            <span className="hidden shrink-0 sm:inline">Crowd</span>
            <div
              className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2"
              aria-label={`Crowd ${s.crowd} of 100`}
            >
              <div
                className="h-full rounded-full bg-accent transition-[width] duration-150"
                style={{ width: `${s.crowd}%` }}
              />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function Pads({
  duel,
  onTap,
  drum,
  drumRim,
  cymbal,
  cymbalRim,
}: {
  duel: boolean;
  onTap: (dancer: number, lane: Lane) => void;
  drum: string;
  drumRim: string;
  cymbal: string;
  cymbalRim: string;
}) {
  const pad = (dancer: number, lane: Lane, key: string) => (
    <button
      key={`${dancer}-${lane}`}
      onPointerDown={(e) => {
        e.preventDefault();
        onTap(dancer, lane);
      }}
      onContextMenu={(e) => e.preventDefault()}
      className="relative flex h-24 flex-1 touch-none flex-col items-center justify-center overflow-hidden rounded-md font-heading text-lg select-none shadow-[inset_0_-5px_0_rgb(0_0_0/0.25),0_3px_6px_rgb(0_0_0/0.3)] transition-transform active:translate-y-0.5 active:shadow-[inset_0_-2px_0_rgb(0_0_0/0.25)] sm:h-28 sm:text-xl"
      style={{
        // Drum: a stretched skin with a darker centre patch and laced rim.
        // Cymbal: brass with turned rings and a shine.
        background:
          lane === "drum"
            ? `radial-gradient(circle at 50% 50%, transparent 0 30%, color-mix(in srgb, ${drumRim} 50%, transparent) 31% 33%, transparent 34%), radial-gradient(ellipse at 40% 35%, color-mix(in srgb, ${drum} 80%, white) 0%, ${drum} 55%, color-mix(in srgb, ${drum} 75%, black) 100%)`
            : `repeating-radial-gradient(circle at 50% 50%, transparent 0 7px, rgb(0 0 0 / 0.07) 7px 8px), radial-gradient(ellipse at 35% 30%, color-mix(in srgb, ${cymbal} 55%, white) 0%, ${cymbal} 45%, color-mix(in srgb, ${cymbal} 70%, black) 100%)`,
        border: `4px ${lane === "drum" ? "dashed" : "solid"} ${lane === "drum" ? drumRim : cymbalRim}`,
        color: readableOn(lane === "drum" ? drum : cymbal),
      }}
    >
      <span>{lane === "drum" ? "Dhime" : "Cymbals"}</span>
      <span className="hidden text-xs font-normal opacity-80 sm:block">key {key}</span>
    </button>
  );
  if (duel) {
    return (
      <div className="flex gap-2">
        <div className="flex flex-1 gap-2">
          {pad(0, "drum", "A")}
          {pad(0, "cymbal", "S")}
        </div>
        <div className="w-px bg-line" />
        <div className="flex flex-1 gap-2">
          {pad(1, "drum", "K")}
          {pad(1, "cymbal", "L")}
        </div>
      </div>
    );
  }
  return (
    <div className="flex gap-3">
      {pad(0, "drum", "F")}
      {pad(0, "cymbal", "J")}
    </div>
  );
}

/** Dark or light text, whichever reads on this pad colour. */
function readableOn(hex: string) {
  const c = parseInt(hex.slice(1), 16);
  return luminance(c) > 150 ? "#1a0c06" : "#fff4dc";
}

function Choice<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string; hint?: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm text-muted">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            aria-pressed={value === o.value}
            className={`rounded-[5px] px-3 py-2 text-left text-sm ring-1 ${
              value === o.value
                ? "bg-accent text-accent-fg ring-accent"
                : "bg-surface-2 ring-line hover:brightness-110"
            }`}
          >
            <span className="block font-semibold">{o.label}</span>
            {o.hint && <span className="block text-xs opacity-80">{o.hint}</span>}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function SongPicker(props: {
  songId: string;
  setSongId: (s: string) => void;
  difficulty: Difficulty;
  setDifficulty: (d: Difficulty) => void;
}) {
  return (
    <>
      <Choice
        label="Song"
        value={props.songId}
        onChange={props.setSongId}
        options={SONGS.map((s) => ({
          value: s.id,
          label: s.title,
          hint: `${s.bpm} beats a minute`,
        }))}
      />
      <Choice
        label="Level"
        value={props.difficulty}
        onChange={props.setDifficulty}
        options={DIFFICULTIES.map((d) => ({
          value: d,
          label: DIFFICULTY_LABEL[d],
          hint: d === "easy" ? "Drums on the beat only" : "Every dhime stroke",
        }))}
      />
    </>
  );
}

function Menu(props: {
  mode: Mode;
  setMode: (m: Mode) => void;
  songId: string;
  setSongId: (s: string) => void;
  difficulty: Difficulty;
  setDifficulty: (d: Difficulty) => void;
  names: string[];
  setNames: (n: string[]) => void;
  best: number;
  onStart: () => void;
}) {
  const song = getSong(props.songId);
  return (
    <div className="grid gap-5 rounded-md bg-surface p-5 ring-1 ring-line">
      <Choice
        label="How to play"
        value={props.mode}
        onChange={props.setMode}
        options={[
          { value: "solo", label: "Solo", hint: "Win over the crowd" },
          { value: "duel", label: "Dance-off here", hint: "Two friends, one screen" },
          { value: "online", label: "Dance-off online", hint: "Share a room code" },
        ]}
      />
      <SongPicker {...props} />
      <p className="text-sm text-muted">{song.blurb}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          <span className="mb-1 block text-muted">
            {props.mode === "duel" ? "Player 1 (left)" : "Your name"}
          </span>
          <input
            value={props.names[0]}
            maxLength={16}
            onChange={(e) => props.setNames([e.target.value, props.names[1]])}
            className="w-full rounded-lg bg-surface-2 px-3 py-2 ring-1 ring-line"
          />
        </label>
        {props.mode === "duel" && (
          <label className="text-sm">
            <span className="mb-1 block text-muted">Player 2 (right)</span>
            <input
              value={props.names[1]}
              maxLength={16}
              onChange={(e) => props.setNames([props.names[0], e.target.value])}
              className="w-full rounded-lg bg-surface-2 px-3 py-2 ring-1 ring-line"
            />
          </label>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {props.mode === "duel"
            ? "Player 1 taps A and S, player 2 taps K and L, or use the pads."
            : "Tap Dhime (F) on the drum notes and Cymbals (J) on the gold ones, or use the pads."}
          {props.mode === "solo" && props.best > 0 && (
            <> Your best here: {props.best.toLocaleString()}.</>
          )}
        </p>
        <button
          onClick={props.onStart}
          className="rounded-[5px] bg-accent px-6 py-3 font-heading text-lg font-bold text-accent-fg hover:brightness-110"
        >
          Start dancing
        </button>
      </div>
    </div>
  );
}

function ResultCard({ name, r, winner }: { name: string; r: RunSummary; winner?: boolean }) {
  return (
    <div
      className={`rounded-[5px] bg-surface-2 p-4 ring-1 ${winner ? "ring-accent" : "ring-line"}`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate font-semibold">{name}</span>
        <span className="font-heading text-4xl font-bold">{r.grade}</span>
      </div>
      <div className="mt-1 font-heading text-2xl font-bold tabular-nums">
        {r.score.toLocaleString()}
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 text-sm text-muted">
        <dt>Timing</dt>
        <dd className="text-right tabular-nums">{r.accuracy}%</dd>
        <dt>Best combo</dt>
        <dd className="text-right tabular-nums">{r.maxCombo}</dd>
        <dt>Perfect / good / OK</dt>
        <dd className="text-right tabular-nums">
          {r.counts.perfect} / {r.counts.good} / {r.counts.ok}
        </dd>
        <dt>Missed</dt>
        <dd className="text-right tabular-nums">{r.counts.miss}</dd>
      </dl>
    </div>
  );
}

function crowdLine(r: RunSummary) {
  if (r.grade === "S") return "The whole square is chanting your name.";
  if (r.grade === "A") return "The crowd at Indra Jatra goes wild!";
  if (r.grade === "B") return "The crowd is clapping along.";
  if (r.grade === "C") return "A few people are cheering. Keep practising!";
  return "The crowd is still waiting for the dance to start. Try Easy first.";
}

function Results(props: {
  mode: "solo" | "duel" | "online";
  names: string[];
  results: RunSummary[];
  isBest: boolean;
  songTitle: string;
  onAgain?: () => void;
  onMenu?: () => void;
  winnerOverride?: 0 | 1 | null;
  againLabel?: string;
}) {
  const { results, names } = props;
  const two = results.length > 1;
  const winner = two
    ? props.winnerOverride !== undefined
      ? props.winnerOverride
      : danceOffWinner(results[0], results[1])
    : null;
  return (
    <div className="grid gap-4 rounded-md bg-surface p-5 ring-1 ring-line">
      <div>
        <h2 className="font-heading text-2xl font-bold">
          {two
            ? winner === null
              ? "It's a draw!"
              : `${names[winner]} wins the dance-off!`
            : crowdLine(results[0])}
        </h2>
        <p className="text-sm text-muted">
          {props.songTitle}
          {props.isBest && " · New best score!"}
        </p>
      </div>
      <div className={`grid gap-3 ${two ? "sm:grid-cols-2" : ""}`}>
        {results.map((r, i) => (
          <ResultCard key={i} name={names[i]} r={r} winner={two && winner === i} />
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        {props.onAgain && (
          <button
            onClick={props.onAgain}
            className="rounded-[5px] bg-accent px-5 py-2.5 font-bold text-accent-fg hover:brightness-110"
          >
            {props.againLabel ?? "Dance again"}
          </button>
        )}
        {props.onMenu && (
          <button
            onClick={props.onMenu}
            className="rounded-[5px] bg-surface-2 px-5 py-2.5 ring-1 ring-line hover:brightness-110"
          >
            Choose another song
          </button>
        )}
      </div>
    </div>
  );
}

function Online(props: {
  room: ReturnType<typeof useDanceRoom>;
  setMode: (m: Mode) => void;
  name: string;
  setName: (n: string) => void;
  songId: string;
  setSongId: (s: string) => void;
  difficulty: Difficulty;
  setDifficulty: (d: Difficulty) => void;
  onLeave: () => void;
  /** A click: browsers only allow sound to start from one. */
  onGesture: () => void;
}) {
  const { room } = props;
  const [code, setCode] = useState("");
  const table = room.table;

  if (room.conn.status === "in-room" && table) {
    return (
      <OnlineRoom table={table} room={room} onLeave={props.onLeave} onGesture={props.onGesture} />
    );
  }

  const join = (e: FormEvent) => {
    e.preventDefault();
    props.onGesture();
    if (normalizeCode(code).length === 4)
      void room.join(props.name || "Dancer", normalizeCode(code));
  };

  return (
    <div className="grid gap-5 rounded-md bg-surface p-5 ring-1 ring-line">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-heading text-xl font-bold">Dance-off online</h2>
        <button onClick={() => props.setMode("solo")} className="text-sm text-muted hover:text-fg">
          ← Solo or one screen
        </button>
      </div>
      <label className="text-sm">
        <span className="mb-1 block text-muted">Your name</span>
        <input
          value={props.name}
          maxLength={16}
          onChange={(e) => props.setName(e.target.value)}
          className="w-full max-w-xs rounded-lg bg-surface-2 px-3 py-2 ring-1 ring-line"
        />
      </label>
      <SongPicker {...props} />
      <div className="flex flex-wrap items-end gap-4">
        <button
          disabled={room.conn.status === "connecting"}
          onClick={() => {
            props.onGesture();
            localStorage.setItem(NAME_KEY, props.name);
            void room.create(props.name || "Dancer", props.songId, props.difficulty);
          }}
          className="rounded-[5px] bg-accent px-5 py-2.5 font-bold text-accent-fg hover:brightness-110 disabled:opacity-60"
        >
          Make a room
        </button>
        <form onSubmit={join} className="flex items-end gap-2">
          <label className="text-sm">
            <span className="mb-1 block text-muted">or join with a code</span>
            <input
              value={code}
              onChange={(e) => setCode(normalizeCode(e.target.value))}
              placeholder="ABCD"
              className="w-28 rounded-[5px] bg-surface-2 px-3 py-2 font-mono uppercase tracking-widest ring-1 ring-line"
            />
          </label>
          <button
            type="submit"
            disabled={code.length !== 4 || room.conn.status === "connecting"}
            className="rounded-[5px] bg-surface-2 px-4 py-2 ring-1 ring-line hover:brightness-110 disabled:opacity-60"
          >
            Join
          </button>
        </form>
      </div>
      {room.conn.status === "connecting" && <p className="text-sm text-muted">Connecting…</p>}
      {room.conn.status === "error" && <p className="text-sm text-danger">{room.conn.message}</p>}
    </div>
  );
}

function OnlineRoom({
  table,
  room,
  onLeave,
  onGesture,
}: {
  table: TableView;
  room: ReturnType<typeof useDanceRoom>;
  onLeave: () => void;
  onGesture: () => void;
}) {
  const me = table.mySeat ?? 0;
  const other = me === 0 ? 1 : 0;
  const isHost = !!table.seats[me]?.isHost;
  const song = getSong(table.song);

  useEffect(() => {
    if (!room.notice) return;
    const id = window.setTimeout(room.clearNotice, 3000);
    return () => window.clearTimeout(id);
  }, [room.notice, room.clearNotice]);

  if (table.stage === "playing") {
    return (
      <p className="text-center text-sm text-muted">
        Dance-off with {table.seats[other]?.name ?? "your rival"} · {song.title}
        {room.conn.status === "in-room" && room.conn.dropped && " · Reconnecting…"}
      </p>
    );
  }

  if (table.stage === "results" && table.results) {
    const results = [table.results[me]!, table.results[other]!];
    const names = [table.seats[me]?.name ?? "You", table.seats[other]?.name ?? "Rival"];
    const w = table.winner === null ? null : table.winner === me ? 0 : 1;
    return (
      <Results
        mode="online"
        names={names}
        results={results}
        isBest={false}
        songTitle={song.title}
        winnerOverride={w}
        onAgain={isHost ? () => room.send("playAgain", {}) : undefined}
        againLabel="Back to the room"
        onMenu={onLeave}
      />
    );
  }

  return (
    <div className="grid gap-4 rounded-md bg-surface p-5 ring-1 ring-line">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-muted">Room code</p>
          <p className="font-mono text-4xl font-bold tracking-[0.3em]">{table.code}</p>
        </div>
        <button onClick={onLeave} className="text-sm text-muted hover:text-fg">
          Leave room
        </button>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {table.seats.map((s, i) => (
          <li key={i} className="rounded-[5px] bg-surface-2 px-3 py-2 ring-1 ring-line">
            {s ? (
              <>
                <span className="font-semibold">{s.name}</span>
                <span className="text-sm text-muted">
                  {s.isYou && " (you)"}
                  {s.isHost && " · host"}
                  {!s.connected && " · away"}
                </span>
              </>
            ) : (
              <span className="text-muted">Waiting for a friend to join with the code…</span>
            )}
          </li>
        ))}
      </ul>
      {isHost ? (
        <>
          <SongPicker
            songId={table.song}
            setSongId={(s) => room.send("setSong", { song: s, difficulty: table.difficulty })}
            difficulty={table.difficulty}
            setDifficulty={(d) => room.send("setSong", { song: table.song, difficulty: d })}
          />
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => {
                onGesture();
                room.send("start", {});
              }}
              className="rounded-[5px] bg-accent px-6 py-3 font-heading text-lg font-bold text-accent-fg hover:brightness-110"
            >
              Start the dance-off
            </button>
            {!table.seats[other] && (
              <span className="text-sm text-muted">
                No friend yet? A bot will dance against you.
              </span>
            )}
          </div>
        </>
      ) : (
        <p className="text-sm text-muted">
          {song.title} · {DIFFICULTY_LABEL[table.difficulty]}. Waiting for the host to start.
        </p>
      )}
      {room.notice && <p className="text-sm text-danger">{room.notice}</p>}
    </div>
  );
}
