"use client";

import {
  type ClientMessages,
  type DandiOptions,
  DEFAULT_OPTIONS,
  type GameView,
  HIT_METERS,
  HITS_CHOICES,
  hitsAllowed,
  INNINGS_CHOICES,
  LANES,
  type Lane,
  METER_PERIOD,
  type PlayEvent,
  type Quality,
  SEATS,
  toMetres,
  type Zone,
} from "@khelghar/dandi-biyo";
import type { SoundRecipe } from "@khelghar/themes";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { StageSplit, useGameStage } from "@/components/game-stage";
import { ChoiceRow, PlayModes } from "@/components/lobby/play-modes";
import { lobbyUi as ui } from "@/components/lobby/ui";
import { WaitingRoom } from "@/components/lobby/waiting-room";
import { TableTalk } from "@/components/talk/table-talk";
import { useTheme } from "@/components/theme/theme-provider";
import type { JoinRequest } from "@/lib/game-server";
import { playSound } from "@/lib/sound";
import type { Cue, FieldView } from "./field-view";
import { Meter } from "./meter";
import { type OnlineTable, useDandiTable } from "./use-dandi-table";

type Send = <K extends keyof ClientMessages>(type: K, payload: ClientMessages[K]) => void;

const RULES_KEY = "khelghar:dandi-biyo:rules";
const RECORD_KEY = "khelghar:dandi-biyo:record";

const LANE_LABEL: Record<Lane, string> = { left: "Left", centre: "Straight", right: "Right" };
const DEPTH_LABEL = { near: "Near", mid: "Middle", far: "Deep" } as const;
const notice = "rounded-[5px] bg-surface-2 px-4 py-2 text-sm text-fg ring-1 ring-accent/50";

/** Generated sounds (no audio files). */
const WHACK: SoundRecipe = {
  notes: [
    { wave: "noise", freq: 0, duration: 0.05, gain: 0.5, at: 0 },
    { wave: "triangle", freq: 720, toFreq: 340, duration: 0.09, gain: 0.35, at: 0 },
  ],
};
const THUD: SoundRecipe = {
  notes: [
    { wave: "sine", freq: 140, toFreq: 70, duration: 0.18, gain: 0.45, at: 0 },
    { wave: "noise", freq: 0, duration: 0.06, gain: 0.15, at: 0 },
  ],
};
const OUT: SoundRecipe = {
  notes: [
    { wave: "triangle", freq: 330, duration: 0.14, gain: 0.25 },
    { wave: "triangle", freq: 220, duration: 0.3, gain: 0.25 },
  ],
};

interface SoloRecord {
  dist: number;
  score: number;
}

function readRecord(): SoloRecord {
  try {
    const r = JSON.parse(localStorage.getItem(RECORD_KEY) ?? "{}");
    return { dist: Number(r.dist) || 0, score: Number(r.score) || 0 };
  } catch {
    return { dist: 0, score: 0 };
  }
}

function readRules(): DandiOptions {
  try {
    return { ...DEFAULT_OPTIONS, ...JSON.parse(localStorage.getItem(RULES_KEY) ?? "{}") };
  } catch {
    return DEFAULT_OPTIONS;
  }
}

export function DandiBiyoGame() {
  const t = useDandiTable();
  const { conn, table, notice: oops, clearNotice } = t;

  useEffect(() => {
    if (!oops) return;
    const id = setTimeout(clearNotice, 3500);
    return () => clearTimeout(id);
  }, [oops, clearNotice]);

  if (conn.status === "in-room" && table) {
    const lobby = table.lobby;
    const banners = (
      <>
        {conn.dropped && <p className={notice}>Connection lost. Getting your place back…</p>}
        {oops && <p className={ui.error}>{oops}</p>}
      </>
    );
    if (table.stage === "lobby" || !table.game) {
      return (
        <StageSplit
          asideWidth="20rem"
          top={conn.dropped || oops ? banners : undefined}
          aside={
            <>
              {!t.local && (
                <TableTalk
                  lines={t.talk.lines}
                  meId={t.talk.meId}
                  onSay={t.talk.say}
                  voice={t.voice}
                  onReport={t.report}
                />
              )}
              <button className={`${ui.quietButton} w-full`} onClick={t.leave}>
                Leave the table
              </button>
            </>
          }
        >
          {lobby && lobby.mode === "quick" ? (
            <WaitingRoom lobby={lobby} gameName="Dandi Biyo" onStartWithBots={t.startWithBots} />
          ) : (
            <>
              {lobby && (
                <WaitingRoom
                  lobby={lobby}
                  gameName="Dandi Biyo"
                  onStartWithBots={t.startWithBots}
                />
              )}
              <TableLobby table={table} send={t.send} />
            </>
          )}
        </StageSplit>
      );
    }
    return (
      <Play
        table={table}
        game={table.game}
        send={t.send}
        local={t.local}
        banners={conn.dropped || oops ? banners : undefined}
        onLeave={t.leave}
        voice={
          t.local ? null : (
            <TableTalk
              lines={t.talk.lines}
              meId={t.talk.meId}
              onSay={t.talk.say}
              voice={t.voice}
              onReport={t.report}
            />
          )
        }
      />
    );
  }

  return (
    <Entry
      busy={conn.status === "connecting"}
      error={conn.status === "error" ? conn.message : null}
      onEnter={(req, name, rules, bots) =>
        req.mode === "solo" ? t.playSolo(name, bots, rules) : t.enterOnline(req, name, rules)
      }
    />
  );
}

// ---- before playing ------------------------------------------------------

function Entry({
  busy,
  error,
  onEnter,
}: {
  busy: boolean;
  error: string | null;
  onEnter: (req: JoinRequest, name: string, rules: DandiOptions, bots: number) => void;
}) {
  const [rules, setRules] = useState<DandiOptions>(DEFAULT_OPTIONS);
  const [bots, setBots] = useState(0);
  const [record, setRecord] = useState<SoloRecord>({ dist: 0, score: 0 });
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, once
    setRules(readRules());
    setRecord(readRecord());
  }, []);
  const change = (r: DandiOptions) => {
    setRules(r);
    localStorage.setItem(RULES_KEY, JSON.stringify(r));
  };

  return (
    <div className="space-y-4">
      <PlayModes
        busy={busy}
        error={error}
        onEnter={(req, name) => onEnter(req, name, rules, bots)}
        soloText="Practise alone for distance, or play a match against bots."
        soloOptions={
          <div className="space-y-3">
            <ChoiceRow
              label="Who's playing"
              value={bots}
              choices={[
                { id: 0, label: "Just me" },
                { id: 1, label: "vs 1 bot" },
                { id: 3, label: "vs 3 bots" },
              ]}
              onChange={setBots}
            />
            {record.dist > 0 && (
              <p className="text-sm text-muted">
                Your longest:{" "}
                <span className="font-semibold text-fg">{record.dist.toFixed(1)} dandi</span> (
                {toMetres(record.dist)} m)
              </p>
            )}
          </div>
        }
        friendsOptions={
          <p className="text-sm text-muted">
            2 to 4 players take turns to bat. Bots can fill empty spots.
          </p>
        }
      />
      <div className="mx-auto max-w-5xl space-y-4">
        <details className={ui.panel}>
          <summary className="cursor-pointer font-semibold">House rules</summary>
          <div className="mt-3">
            <RulesEditor rules={rules} onChange={change} />
          </div>
        </details>
        <HowToPlay />
      </div>
    </div>
  );
}

function RulesEditor({
  rules,
  onChange,
}: {
  rules: DandiOptions;
  onChange: (r: DandiOptions) => void;
}) {
  const set = (p: Partial<DandiOptions>) => onChange({ ...rules, ...p });
  const onOff = [
    { id: "on", label: "On" },
    { id: "off", label: "Off" },
  ] as const;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <ChoiceRow
        label="Turns each"
        value={rules.innings}
        choices={INNINGS_CHOICES.map((n) => ({ id: n, label: String(n) }))}
        onChange={(innings) => set({ innings })}
      />
      <ChoiceRow
        label="Hits in the air"
        value={rules.maxHits}
        choices={HITS_CHOICES.map((n) => ({ id: n, label: `Up to ${n}` }))}
        onChange={(maxHits) => set({ maxHits })}
      />
      <ChoiceRow
        label="Scoring"
        value={rules.scoring}
        choices={[
          { id: "hits", label: "Distance × hits" },
          { id: "distance", label: "Distance only" },
        ]}
        onChange={(scoring) => set({ scoring })}
      />
      <ChoiceRow
        label="Catch out"
        value={rules.catchOut ? "on" : "off"}
        choices={onOff}
        onChange={(v) => set({ catchOut: v === "on" })}
      />
      <ChoiceRow
        label="Throw back at the dulo"
        value={rules.throwBack ? "on" : "off"}
        choices={onOff}
        onChange={(v) => set({ throwBack: v === "on" })}
      />
      <ChoiceRow
        label="Out at the dulo loses all points"
        value={rules.holeOutLosesAll ? "on" : "off"}
        choices={onOff}
        onChange={(v) => set({ holeOutLosesAll: v === "on" })}
      />
    </div>
  );
}

function rulesSummary(r: DandiOptions) {
  return [
    `${r.innings} turn${r.innings > 1 ? "s" : ""} each`,
    `up to ${r.maxHits} hit${r.maxHits > 1 ? "s" : ""} in the air`,
    r.scoring === "hits" ? "distance × hits" : "distance only",
    r.catchOut ? "catch out" : "no catch out",
    r.throwBack ? "throw back" : "no throw back",
    r.holeOutLosesAll ? "out at the dulo loses all" : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function HowToPlay() {
  return (
    <details className={`${ui.panel} text-sm`}>
      <summary className="cursor-pointer font-semibold">How to play</summary>
      <ul className="mt-3 list-disc space-y-1.5 pl-5">
        <li>
          The biyo (a short peg) lies across the dulo (a small hole). Take turns to bat with the
          dandi (the long stick).
        </li>
        <li>
          <b>Flick:</b> pick a direction, then tap when the needle is in the middle. Cleaner taps
          fly further and are harder to catch.
        </li>
        <li>
          <b>Fielding:</b> while someone bats, pick a spot on the field. If the biyo comes down
          where you stand, you may catch it, and their turn is over. The batter doesn&apos;t see
          where you stand.
        </li>
        <li>
          <b>Throw back:</b> the nearest fielder throws the biyo at the dulo. Within one dandi
          length of the hole, the batter is out. The batter can swing at the throw to knock it away.
        </li>
        <li>
          <b>Strike:</b> from where the biyo lies, tap to pop it up, then hit it in the air up to
          three times. Each meter is a little faster.
        </li>
        <li>
          <b>Score:</b> distance from the dulo in dandi lengths, times your hits in the air. Most
          points after the last turn wins.
        </li>
        <li>The host can change these house rules before the game.</li>
      </ul>
    </details>
  );
}

// ---- online lobby --------------------------------------------------------

function TableLobby({ table, send }: { table: OnlineTable; send: Send }) {
  const isHost = table.you !== null && table.you === table.hostSeat;
  const seated = table.players.length;
  return (
    <div className={`${ui.panel} space-y-4`}>
      <div>
        <p className={ui.label}>At the dulo</p>
        <ul className="mt-2 flex flex-wrap gap-2">
          {table.players.map((p) => (
            <li
              key={p.seat}
              className="rounded-[4px] bg-surface-2 px-3 py-1 text-sm ring-1 ring-line"
            >
              {p.name}
              {p.kind === "bot" && <span className="text-muted"> (bot)</span>}
              {p.isHost && <span className="text-muted"> · host</span>}
              {p.isYou && <span className="text-muted"> · you</span>}
            </li>
          ))}
        </ul>
        {isHost && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              className={ui.quietButton}
              disabled={seated >= SEATS}
              onClick={() => send("addBot", {})}
            >
              Add a bot
            </button>
            <button
              className={ui.quietButton}
              disabled={!table.players.some((p) => p.kind === "bot")}
              onClick={() => send("removeBot", {})}
            >
              Remove a bot
            </button>
          </div>
        )}
      </div>
      <div>
        <p className={ui.label}>House rules</p>
        {isHost ? (
          <div className="mt-2">
            <RulesEditor rules={table.options} onChange={(r) => send("setOptions", r)} />
          </div>
        ) : (
          <p className="mt-1 text-sm text-muted">{rulesSummary(table.options)}</p>
        )}
      </div>
      {isHost ? (
        <button className={ui.button} onClick={() => send("start", {})}>
          Start with {seated} player{seated > 1 ? "s" : ""}
        </button>
      ) : (
        <p className="text-sm text-muted">Waiting for the host to start.</p>
      )}
    </div>
  );
}

// ---- playing -------------------------------------------------------------

/** True a moment after the latest shot, so its animation plays before the next meter. */
function useSettled(seq: number, ms = 1500) {
  const [settled, setSettled] = useState(true);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setSettled(false);
    const id = setTimeout(() => setSettled(true), ms);
    return () => clearTimeout(id);
  }, [seq, ms]);
  return settled;
}

function Play({
  table,
  game,
  send,
  local,
  banners,
  onLeave,
  voice,
}: {
  table: OnlineTable;
  game: GameView;
  send: Send;
  local: boolean;
  banners?: ReactNode;
  onLeave: () => void;
  voice: ReactNode;
}) {
  const { theme, soundOn } = useTheme();
  const { full } = useGameStage();
  const you = table.you;
  const names = useMemo(() => new Map(table.players.map((p) => [p.seat, p.name])), [table.players]);
  const name = (s: number) => names.get(s) ?? "?";
  const me = game.fielders.find((f) => f.seat === you);
  const fielding = !!me && (game.phase === "launch" || game.phase === "strike");
  const [myZone, setMyZone] = useState<Zone | null>(null);
  const settled = useSettled(game.seq);

  // My spot resets each turn; the server's copy wins when it has one.
  const turnKey = `${game.inning}-${game.striker}`;
  const lastTurn = useRef(turnKey);
  useEffect(() => {
    if (lastTurn.current !== turnKey) {
      lastTurn.current = turnKey;
      setMyZone(null);
    }
  }, [turnKey]);
  const shownZone = me?.zone ?? myZone;

  const pick = (z: Zone) => {
    setMyZone(z);
    send("field", { zone: z });
  };

  // ---- the field canvas ----
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<FieldView | null>(null);
  const [, setViewReady] = useState(false);
  const themeRef = useRef(theme);
  const soundRef = useRef({ theme, soundOn });
  useEffect(() => {
    themeRef.current = theme;
    soundRef.current = { theme, soundOn };
    viewRef.current?.setTheme(theme);
  }, [theme, soundOn]);
  const pickRef = useRef(pick);
  useEffect(() => {
    pickRef.current = pick;
  });

  useEffect(() => {
    let view: FieldView | null = null;
    let alive = true;
    import("./field-view").then(({ FieldView }) => {
      if (!alive || !host.current) return;
      view = new FieldView(themeRef.current);
      view.onPick = (z) => pickRef.current(z);
      view.onCue = (c: Cue) => {
        const { theme: th, soundOn: on } = soundRef.current;
        if (!on) return;
        const r =
          c === "whack"
            ? WHACK
            : c === "flick"
              ? th.sounds.place
              : c === "pop"
                ? th.sounds.move
                : c === "catch"
                  ? th.sounds.capture
                  : c === "out"
                    ? OUT
                    : THUD;
        playSound(r, c === "land" ? 0.5 : 1);
      };
      viewRef.current = view;
      // Draw the table as it stands once the canvas is up.
      void view.mount(host.current).then(() => alive && setViewReady(true));
    });
    return () => {
      alive = false;
      view?.destroy();
      viewRef.current = null;
    };
  }, []);

  // Where the biyo lies: the lane of the latest event that moved it.
  const ballLane = useMemo<Lane>(() => {
    for (let i = game.events.length - 1; i >= 0; i--) {
      const e = game.events[i]!;
      if (e.kind === "launch" || e.kind === "strike") return e.lane;
    }
    return "centre";
  }, [game.events]);

  useEffect(() => {
    viewRef.current?.setState({
      fielders: game.fielders.map((f) => ({
        seat: f.seat,
        label: name(f.seat),
        zone: f.seat === you ? shownZone : f.zone,
        ready: f.ready,
        mine: f.seat === you,
      })),
      striker: { seat: game.striker, label: name(game.striker) },
      ball: { dist: game.ballAt, lane: ballLane },
      pickable: fielding,
      myZone: fielding ? shownZone : null,
    });
  });

  // Animate events we haven't shown yet.
  const shown = useRef<{ key: string; count: number }>({ key: "", count: 0 });
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const key = turnKey;
    if (shown.current.key !== key) shown.current = { key, count: 0 };
    const fresh = game.events.slice(shown.current.count);
    shown.current.count = game.events.length;
    if (fresh.length) view.play(fresh, name);
  });

  // Solo record.
  useEffect(() => {
    if (!local || you === null) return;
    const mine = table.players.find((p) => p.seat === you);
    if (!mine) return;
    const rec = readRecord();
    const next = {
      dist: Math.max(rec.dist, mine.best),
      score: game.phase === "finished" ? Math.max(rec.score, mine.total) : rec.score,
    };
    if (next.dist !== rec.dist || next.score !== rec.score)
      localStorage.setItem(RECORD_KEY, JSON.stringify(next));
  }, [local, you, table.players, game.phase]);

  const lastScore = [...game.events]
    .reverse()
    .find((e): e is Extract<PlayEvent, { kind: "score" }> => e.kind === "score");

  return (
    <StageSplit
      asideWidth="21rem"
      top={banners}
      mainClassName={full ? "flex min-h-0 flex-1 flex-col gap-3" : "min-w-0 space-y-4"}
      aside={
        <>
          <Scores table={table} game={game} />
          {voice}
          <p className="px-1 text-xs text-muted">{rulesSummary(table.options)}</p>
          <HowToPlay />
          <button className={`${ui.quietButton} w-full`} onClick={onLeave}>
            {local ? "Stop playing" : "Leave the table"}
          </button>
        </>
      }
    >
      <div className={`${ui.panel} p-2 ${full ? "flex min-h-0 flex-1 flex-col" : ""}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 px-2 pb-2 text-sm">
          <p className="font-semibold">
            Turn {game.inning} of {game.innings} ·{" "}
            {game.striker === you ? "You're batting" : `${name(game.striker)} is batting`}
          </p>
          <Countdown msLeft={game.msLeft} seq={game.seq} phase={game.phase} />
        </div>
        <div
          ref={host}
          className={
            full
              ? "relative min-h-[52dvh] w-full flex-1 overflow-hidden rounded-[5px] lg:min-h-[240px]"
              : "relative h-[52vh] min-h-[320px] w-full overflow-hidden rounded-[5px]"
          }
        />
      </div>
      <div className={`${ui.panel} ${full ? "shrink-0" : ""}`}>
        <Actions
          key={`${turnKey}-${game.phase}`}
          game={game}
          you={you}
          send={send}
          settled={settled}
          name={name}
          fielding={fielding}
          shownZone={shownZone}
          pick={pick}
          maxHits={table.options.maxHits}
          lastScore={lastScore}
          isHost={you !== null && you === table.hostSeat}
          local={local}
          onLeave={onLeave}
        />
      </div>
    </StageSplit>
  );
}

function Countdown({ msLeft, seq, phase }: { msLeft: number | null; seq: number; phase: string }) {
  const [now, setNow] = useState(() => Date.now());
  const [deadline, setDeadline] = useState<number | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- server time left, per update
    setDeadline(msLeft === null ? null : Date.now() + msLeft);
  }, [msLeft, seq, phase]);
  useEffect(() => {
    if (deadline === null) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [deadline]);
  if (deadline === null) return null;
  const s = Math.max(0, Math.ceil((deadline - now) / 1000));
  return <p className={`tabular-nums ${s <= 5 ? "text-danger" : "text-muted"}`}>{s}s</p>;
}

function ZonePicker({
  zone,
  onPick,
  label,
}: {
  zone: Zone | null;
  onPick: (z: Zone) => void;
  label: string;
}) {
  // Deep first, so the grid reads like the field from the dulo.
  const rows = ["far", "mid", "near"] as const;
  return (
    <div className="space-y-2">
      <p className="font-heading text-lg font-semibold">{label}</p>
      <div className="grid max-w-sm grid-cols-3 gap-1.5">
        {rows.flatMap((d) =>
          LANES.map((l) => {
            const z = `${l}-${d}` as Zone;
            return (
              <button
                key={z}
                type="button"
                className={ui.chip(zone === z)}
                aria-pressed={zone === z}
                onClick={() => onPick(z)}
              >
                {DEPTH_LABEL[d]} {l === "centre" ? "middle" : l}
              </button>
            );
          }),
        )}
      </div>
      <p className="text-sm text-muted">
        Or tap a spot on the field. You can change it until the shot.
      </p>
    </div>
  );
}

function LanePicker({ lane, onPick }: { lane: Lane; onPick: (l: Lane) => void }) {
  return (
    <ChoiceRow
      label="Aim"
      value={lane}
      choices={LANES.map((l) => ({ id: l, label: LANE_LABEL[l] }))}
      onChange={onPick}
    />
  );
}

function Actions({
  game,
  you,
  send,
  settled,
  name,
  fielding,
  shownZone,
  pick,
  maxHits,
  lastScore,
  isHost,
  local,
  onLeave,
}: {
  game: GameView;
  you: number | null;
  send: Send;
  settled: boolean;
  name: (s: number) => string;
  fielding: boolean;
  shownZone: Zone | null;
  pick: (z: Zone) => void;
  maxHits: number;
  lastScore: Extract<PlayEvent, { kind: "score" }> | undefined;
  isHost: boolean;
  local: boolean;
  onLeave: () => void;
}) {
  const [lane, setLane] = useState<Lane>("centre");
  const [sent, setSent] = useState(false);
  const batting = you === game.striker;
  const waitingOn = game.waitingFor.filter((s) => s !== you).map(name);
  const waitLine = waitingOn.length ? `Waiting for ${waitingOn.join(", ")}…` : "";

  if (game.phase === "finished") {
    const winners = game.winners.map(name);
    return (
      <div className="space-y-3 text-center">
        <p className="font-heading text-2xl font-bold">
          {game.winners.includes(you ?? -1)
            ? game.winners.length > 1
              ? "A shared win!"
              : "You win"
            : `${winners.join(" and ")} win${winners.length > 1 ? "" : "s"}!`}
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          {isHost ? (
            <button className={ui.button} onClick={() => send("playAgain", {})}>
              Play again
            </button>
          ) : (
            <p className="text-sm text-muted">The host can start another game.</p>
          )}
          <button className={ui.quietButton} onClick={onLeave}>
            {local ? "Back to the menu" : "Leave"}
          </button>
        </div>
      </div>
    );
  }

  if (game.phase === "result" && lastScore) {
    const who = lastScore.seat === you ? "You" : name(lastScore.seat);
    let text: string;
    if (lastScore.out === "caught") text = `${who}: caught. No points this turn.`;
    else if (lastScore.out === "hole") text = `${who}: out at the dulo. No points this turn.`;
    else {
      const d = Math.round(lastScore.dist);
      text =
        lastScore.hits > 1 && lastScore.points !== d
          ? `${who}: ${d} dandi × ${lastScore.hits} hits = ${lastScore.points} points`
          : `${who}: ${d} dandi, ${lastScore.points} points`;
    }
    return (
      <p className="text-center font-heading text-xl font-semibold" role="status">
        {text}
      </p>
    );
  }

  if (!settled) return <p className="text-muted">Watch the biyo…</p>;

  if (game.phase === "launch") {
    if (batting) {
      if (sent) return <p className="text-muted">{waitLine || "Flicked!"}</p>;
      return (
        <div className="space-y-3">
          <LanePicker lane={lane} onPick={setLane} />
          <Meter
            period={METER_PERIOD.launch}
            label="Flick the biyo out of the dulo"
            onTap={(ms) => {
              setSent(true);
              send("launch", { lane, ms });
            }}
          />
        </div>
      );
    }
    if (fielding)
      return (
        <ZonePicker
          zone={shownZone}
          onPick={pick}
          label={`Where will you stand for ${name(game.striker)}?`}
        />
      );
    return <p className="text-muted">{waitLine}</p>;
  }

  if (game.phase === "throw") {
    if (you === game.thrower) {
      if (sent) return <p className="text-muted">{waitLine || "Thrown!"}</p>;
      return (
        <Meter
          period={METER_PERIOD.throw}
          label="Throw the biyo back at the dulo"
          hint="Land it within one dandi length of the hole and the batter is out."
          onTap={(ms) => {
            setSent(true);
            send("throw", { ms });
          }}
        />
      );
    }
    if (batting) {
      if (sent) return <p className="text-muted">{waitLine || "Ready."}</p>;
      return (
        <Meter
          period={METER_PERIOD.guard}
          label={`${name(game.thrower ?? -1)} is throwing back. Guard the dulo!`}
          hint="Swing in time to knock the throw away. Miss, and a good throw puts you out."
          onTap={(ms) => {
            setSent(true);
            send("guard", { ms });
          }}
        />
      );
    }
    return <p className="text-muted">{waitLine}</p>;
  }

  if (game.phase === "strike") {
    if (batting) {
      if (sent) return <p className="text-muted">Whack!</p>;
      return (
        <StrikeSequence
          ballAt={game.ballAt}
          maxHits={maxHits}
          lane={lane}
          setLane={setLane}
          onDone={(pop, hits) => {
            setSent(true);
            send("strike", { lane, pop, hits });
          }}
        />
      );
    }
    if (fielding)
      return (
        <ZonePicker
          zone={shownZone}
          onPick={pick}
          label={`${name(game.striker)} is about to strike. Move?`}
        />
      );
    return <p className="text-muted">{waitLine}</p>;
  }

  return null;
}

/** Pop the biyo, then hit it in the air: each meter starts when you tap the one before. */
function StrikeSequence({
  ballAt,
  maxHits,
  lane,
  setLane,
  onDone,
}: {
  ballAt: number;
  maxHits: number;
  lane: Lane;
  setLane: (l: Lane) => void;
  onDone: (pop: number, hits: number[]) => void;
}) {
  const [stage, setStage] = useState(0);
  const pop = useRef(-1);
  const hits = useRef<number[]>([]);
  const [allowed, setAllowed] = useState(maxHits);

  const finish = () => onDone(pop.current, hits.current);

  if (stage === 0) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted">The biyo lies {ballAt.toFixed(1)} dandi from the dulo.</p>
        <LanePicker lane={lane} onPick={setLane} />
        <Meter
          period={METER_PERIOD.pop}
          label="Tap the end to pop it up"
          onTap={(ms, q: Quality) => {
            pop.current = ms;
            const n = hitsAllowed(q, maxHits);
            setAllowed(n);
            if (n === 0) finish();
            else setStage(1);
          }}
        />
      </div>
    );
  }
  const i = stage - 1;
  return (
    <Meter
      key={stage}
      period={METER_PERIOD[HIT_METERS[i]!]}
      label={i === 0 ? "Whack it!" : i === 1 ? "Again, while it's up!" : "One more!"}
      hint={`Hit ${i + 1} of ${allowed}. Each hit in the air multiplies your distance.`}
      onTap={(ms, q) => {
        hits.current = [...hits.current, ms];
        if (q === "miss" || stage >= allowed) finish();
        else setStage(stage + 1);
      }}
    />
  );
}

function Scores({ table, game }: { table: OnlineTable; game: GameView }) {
  return (
    <div className={ui.panel}>
      <p className={ui.label}>Scores</p>
      <table className="mt-2 w-full text-sm">
        <thead>
          <tr className="text-left text-muted">
            <th className="font-normal">Player</th>
            {Array.from({ length: game.innings }, (_, i) => (
              <th key={i} className="text-right font-normal">
                {i + 1}
              </th>
            ))}
            <th className="text-right font-normal">Total</th>
          </tr>
        </thead>
        <tbody>
          {table.players.map((p) => (
            <tr
              key={p.seat}
              className={
                p.seat === game.striker && game.phase !== "finished"
                  ? "font-semibold text-accent"
                  : ""
              }
            >
              <td className="py-1">
                {p.name}
                {p.kind === "bot" && <span className="text-muted"> (bot)</span>}
                {p.isYou && <span className="text-muted"> (you)</span>}
                {!p.connected && <span className="text-danger"> · away</span>}
              </td>
              {p.innings.map((x, i) => (
                <td key={i} className="text-right tabular-nums text-muted">
                  {x ?? "·"}
                </td>
              ))}
              <td className="text-right font-semibold tabular-nums">{p.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-muted">
        Longest shots:{" "}
        {table.players
          .filter((p) => p.best > 0)
          .map((p) => `${p.name} ${toMetres(p.best)} m`)
          .join(", ") || "none yet"}
      </p>
    </div>
  );
}
