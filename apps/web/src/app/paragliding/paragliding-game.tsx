"use client";

import {
  BIRDS,
  type BirdsId,
  BOT_COUNTS,
  BOT_NAMES,
  BOT_SKILLS,
  type BotCount,
  COURSES,
  type CourseId,
  DEFAULT_OPTIONS,
  dailySeed,
  type FlightOptions,
  kathmanduDateKey,
  LANDING_WORDS,
  makeBrain,
  type PilotView,
  type RaceView,
  type Score,
  WINDS,
  type WindId,
} from "@khelghar/paragliding";
/**
 * Pokhara paragliding: launch from Sarangkot, climb in thermals, dodge birds
 * and clouds, and land on the target by Phewa Lake.
 *
 * Solo runs in the browser (you and up to 3 bots in the same sky; today's
 * sky is the same for everyone). Friends and quick play race on the game
 * server through the shared lobby.
 */
import { useEffect, useMemo, useState } from "react";
import { StageSplit, useGameStage } from "@/components/game-stage";
import { ChoiceRow, PlayModes } from "@/components/lobby/play-modes";
import { lobbyUi as ui } from "@/components/lobby/ui";
import { WaitingRoom } from "@/components/lobby/waiting-room";
import { TableTalk } from "@/components/talk/table-talk";
import { useTheme } from "@/components/theme/theme-provider";
import { countPlay } from "@/lib/count-play";
import { playSound } from "@/lib/sound";
import { FlightScreen, landingLine } from "./flight-screen";
import { CANOPIES, SOUNDS } from "./look";
import { FlightSession } from "./session";
import { type GlideRoom, useGlideRoom } from "./use-glide-room";

const NAME_KEY = "khelghar:name";
const BEST_KEY = "khelghar:paragliding:best";
const GET_READY_MS = 3000;

type SkyChoice = "today" | "new";

interface SoloSetup {
  options: FlightOptions;
  sky: SkyChoice;
  seed: number;
}

export function ParaglidingGame() {
  const room = useGlideRoom();
  const [solo, setSolo] = useState<SoloSetup | null>(null);

  if (solo)
    return (
      <SoloFlight key={`${solo.seed}-${solo.options.course}`} setup={solo} onChange={setSolo} />
    );

  if (room.conn.status === "in-room" && room.view)
    return <OnlineRace room={room} view={room.view} />;

  return (
    <Entry
      busy={room.conn.status === "connecting"}
      error={room.conn.status === "error" ? room.conn.message : null}
      onSolo={(options, sky) =>
        setSolo({
          options,
          sky,
          seed:
            sky === "today" ? dailySeed(kathmanduDateKey()) : Math.floor(Math.random() * 2 ** 32),
        })
      }
      onEnter={room.enter}
    />
  );
}

// ---- before flying ------------------------------------------------------

function OptionRows({
  options,
  onChange,
  withBots,
}: {
  options: FlightOptions;
  onChange: (o: FlightOptions) => void;
  withBots: boolean;
}) {
  const ids = <T extends string>(table: Record<T, { label: string }>) =>
    (Object.keys(table) as T[]).map((id) => ({ id, label: table[id].label }));
  return (
    <div className="space-y-3">
      <ChoiceRow<CourseId>
        label="Course"
        value={options.course}
        choices={ids(COURSES)}
        onChange={(course) => onChange({ ...options, course })}
      />
      <ChoiceRow<WindId>
        label="Lake breeze"
        value={options.wind}
        choices={ids(WINDS)}
        onChange={(wind) => onChange({ ...options, wind })}
      />
      <ChoiceRow<BirdsId>
        label="Birds"
        value={options.birds}
        choices={ids(BIRDS)}
        onChange={(birds) => onChange({ ...options, birds })}
      />
      {withBots && (
        <ChoiceRow<BotCount>
          label="Bot pilots"
          value={options.bots}
          choices={BOT_COUNTS.map((n) => ({ id: n, label: n === 0 ? "None" : String(n) }))}
          onChange={(bots) => onChange({ ...options, bots })}
        />
      )}
    </div>
  );
}

function Entry({
  busy,
  error,
  onSolo,
  onEnter,
}: {
  busy: boolean;
  error: string | null;
  onSolo: (o: FlightOptions, sky: SkyChoice) => void;
  onEnter: GlideRoom["enter"];
}) {
  const [soloOpts, setSoloOpts] = useState<FlightOptions>({ ...DEFAULT_OPTIONS, bots: 3 });
  const [sky, setSky] = useState<SkyChoice>("today");
  const [roomOpts, setRoomOpts] = useState<FlightOptions>(DEFAULT_OPTIONS);

  return (
    <div className="space-y-4">
      <PlayModes
        busy={busy}
        error={error}
        onEnter={(req, name) =>
          req.mode === "solo" ? onSolo(soloOpts, sky) : onEnter(req, name, roomOpts)
        }
        soloText="Fly today's sky or a new one, with bot pilots if you like."
        quickText="Race whoever is online in the same sky. If it's quiet, bots fill in."
        soloOptions={
          <div className="space-y-3">
            <ChoiceRow<SkyChoice>
              label="Sky"
              value={sky}
              choices={[
                { id: "today", label: "Today's sky" },
                { id: "new", label: "New sky" },
              ]}
              onChange={setSky}
            />
            <OptionRows options={soloOpts} onChange={setSoloOpts} withBots />
          </div>
        }
        friendsOptions={<OptionRows options={roomOpts} onChange={setRoomOpts} withBots />}
      />
      <div className="mx-auto max-w-5xl">
        <HowToPlay />
      </div>
    </div>
  );
}

function HowToPlay() {
  return (
    <details className={`${ui.panel} text-sm text-fg`} open>
      <summary className="cursor-pointer font-semibold">How to fly</summary>
      <ul className="mt-3 list-disc space-y-1.5 pl-5">
        <li>
          You launch from Sarangkot. The landing field and its red and white target are by Phewa
          Lake.
        </li>
        <li>
          Let go of everything to <b>glide</b>. Hold <b>Circle</b> (↑, W or Space, or the left half
          of the sky) to turn in circles: in a thermal you go up. Hold <b>Speed bar</b> (↓, S or
          Shift, or the right half) to fly faster and lose height.
        </li>
        <li>
          Thermals are the warm shimmering columns under the white clouds. The beeping (sound on)
          gets faster in stronger lift. Stop circling before you reach the cloud: time in a cloud
          costs points.
        </li>
        <li>
          Birds love thermals too. Hitting one costs points and sends you tumbling for a moment.
        </li>
        <li>
          Land as close to the target as you can, and quickly. Too high near the end? Circle down or
          use the speed bar. Overshoot and you&apos;re in the lake.
        </li>
        <li>
          Points: up to 500 for landing on the target, 200 for making the field, up to 400 for time.
          Landing short scores by distance. Birds −60 each, clouds −8 a second, landing on the speed
          bar −100.
        </li>
      </ul>
    </details>
  );
}

// ---- solo -----------------------------------------------------------------

interface Best {
  day: string;
  today: number;
  ever: number;
}

function readBest(): Best {
  try {
    const b = JSON.parse(localStorage.getItem(BEST_KEY) ?? "") as Best;
    if (typeof b.ever === "number") return b;
  } catch {
    // Nothing saved yet.
  }
  return { day: "", today: 0, ever: 0 };
}

function SoloFlight({
  setup,
  onChange,
}: {
  setup: SoloSetup;
  onChange: (s: SoloSetup | null) => void;
}) {
  const { soundOn } = useTheme();
  const [attempt, setAttempt] = useState(0);
  const session = useMemo(() => {
    const name = (typeof window !== "undefined" && localStorage.getItem(NAME_KEY)) || "You";
    const bots = Array.from({ length: setup.options.bots }, (_, i) => ({
      id: `bot-${i}`,
      name: BOT_NAMES[i],
      colour: i + 1,
      brain: makeBrain(setup.seed, i, BOT_SKILLS[i]),
    }));
    return new FlightSession(
      setup.seed,
      setup.options,
      { inMs: GET_READY_MS },
      { id: "me", name, colour: 0 },
      bots,
    );
    // A new attempt makes a new session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setup, attempt]);
  const [mine, setMine] = useState<Score | null>(null);
  const [results, setResults] = useState<ReturnType<FlightSession["localResults"]>>(null);
  const [best, setBest] = useState<Best | null>(null);

  // Once you've landed, wait for the bots (or skip ahead).
  useEffect(() => {
    if (!mine) return;
    const t = setInterval(() => {
      const r = session.localResults();
      if (r) {
        setResults(r);
        clearInterval(t);
      }
    }, 300);
    return () => clearInterval(t);
  }, [mine, session]);

  const landed = (score: Score) => {
    countPlay("paragliding");
    setMine(score);
    const b = readBest();
    const day = kathmanduDateKey();
    const next: Best = {
      day,
      today:
        setup.sky === "today"
          ? Math.max(b.day === day ? b.today : 0, score.total)
          : b.day === day
            ? b.today
            : 0,
      ever: Math.max(b.ever, score.total),
    };
    localStorage.setItem(BEST_KEY, JSON.stringify(next));
    setBest(next);
    if (soundOn && score.kind === "field" && Math.abs(score.metresFromTarget) < 20)
      playSound(SOUNDS.win);
  };

  const again = () => {
    setMine(null);
    setResults(null);
    setAttempt((a) => a + 1);
  };

  const { full } = useGameStage();
  const ranked = results
    ? [...results].sort(
        (a, b) => b.score.total - a.score.total || a.score.seconds - b.score.seconds,
      )
    : null;

  return (
    <div className={full ? "flex min-h-0 flex-1 flex-col gap-3" : "space-y-4"}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <span>
          {setup.sky === "today" ? `Today's sky (${kathmanduDateKey()})` : "A new sky"} ·{" "}
          {COURSES[setup.options.course].label} · {WINDS[setup.options.wind].label}
        </span>
        <button className={ui.quietButton} onClick={() => onChange(null)}>
          Back
        </button>
      </div>
      <FlightScreen
        key={attempt}
        session={session}
        onLanded={landed}
        extra={
          mine && (
            <div className={`${ui.panel} space-y-3`}>
              <ScoreCard score={mine} />
              {best && (
                <p className="text-sm text-muted">
                  {setup.sky === "today" && <>Your best today: {best.today} · </>}Your best ever:{" "}
                  {best.ever}
                </p>
              )}
              {ranked ? (
                <ResultsTable
                  rows={ranked.map((r, i) => ({
                    id: r.id,
                    place: i + 1,
                    name: r.isYou ? `${r.name} (you)` : r.name,
                    colour: r.colour,
                    score: r.score,
                    isBot: !r.isYou,
                  }))}
                />
              ) : (
                session.botsFlying && (
                  <button className={ui.quietButton} onClick={() => session.finishBots()}>
                    Don&apos;t wait for the bots
                  </button>
                )
              )}
              <div className="flex flex-wrap gap-2">
                <button className={ui.button} onClick={again}>
                  Fly this sky again
                </button>
                <button
                  className={ui.quietButton}
                  onClick={() =>
                    onChange({ ...setup, sky: "new", seed: Math.floor(Math.random() * 2 ** 32) })
                  }
                >
                  New sky
                </button>
              </div>
            </div>
          )
        }
      />
    </div>
  );
}

// ---- online ---------------------------------------------------------------

function OnlineRace({ room, view }: { room: GlideRoom; view: RaceView }) {
  const { full } = useGameStage();
  const me = view.pilots.find((p) => p.isYou);
  const isHost = !!me?.isHost;
  const { conn, notice, clearNotice } = room;

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(clearNotice, 3000);
    return () => clearTimeout(t);
  }, [notice, clearNotice]);

  const flying = view.phase === "countdown" || view.phase === "flying";
  const banners = (
    <>
      {conn.status === "in-room" && conn.dropped && (
        <p className={ui.error}>Connection lost. Getting your place back…</p>
      )}
      {notice && <p className={ui.error}>{notice}</p>}
    </>
  );

  return (
    <StageSplit
      asideWidth="18rem"
      top={(conn.status === "in-room" && conn.dropped) || notice ? banners : undefined}
      mainClassName={full ? "flex min-h-0 flex-1 flex-col gap-3" : "space-y-4"}
      aside={
        <>
          <Pilots view={view} />
          <TableTalk
            lines={room.talk.lines}
            meId={room.talk.meId}
            onSay={room.talk.say}
            voice={room.voice}
            onReport={room.report}
          />
          <button className={`${ui.quietButton} w-full`} onClick={room.leave}>
            Leave the race
          </button>
        </>
      }
    >
      {view.phase === "lobby" && room.lobby && room.lobby.mode === "quick" && (
        <WaitingRoom
          lobby={room.lobby}
          gameName="Pokhara Paragliding"
          onStartWithBots={room.startWithBots}
        />
      )}
      {view.phase === "lobby" && room.lobby?.mode !== "quick" && (
        <>
          {room.lobby && (
            <WaitingRoom
              lobby={room.lobby}
              gameName="Pokhara Paragliding"
              onStartWithBots={room.startWithBots}
            />
          )}
          <RoomRules view={view} isHost={isHost} room={room} />
        </>
      )}
      {flying && me?.inRace && <OnlineFlight room={room} view={view} />}
      {flying && !me?.inRace && (
        <p className={`${ui.panel} text-center`}>
          A flight is in the air. You&apos;ll launch with everyone in the next one.
        </p>
      )}
      {view.phase === "results" && (
        <div className={`${ui.panel} space-y-3`}>
          <h2 className="font-heading text-xl font-semibold">Results</h2>
          <ResultsTable
            rows={view.pilots
              .filter((p) => p.score)
              .map((p) => ({
                id: p.id,
                place: p.place ?? 0,
                name: p.isYou ? `${p.name} (you)` : p.name,
                colour: p.colour,
                score: p.score!,
                isBot: p.isBot,
              }))}
          />
          {isHost ? (
            <div className="space-y-3 border-t border-line pt-3">
              <RoomRules view={view} isHost room={room} compact />
            </div>
          ) : (
            <p className="text-sm text-muted">Waiting for the host to start the next flight.</p>
          )}
        </div>
      )}
    </StageSplit>
  );
}

function RoomRules({
  view,
  isHost,
  room,
  compact,
}: {
  view: RaceView;
  isHost: boolean;
  room: GlideRoom;
  compact?: boolean;
}) {
  const o = view.options;
  return (
    <div className={compact ? "space-y-3" : `${ui.panel} space-y-3`}>
      {!compact && <h2 className="font-heading text-lg font-semibold">Room rules</h2>}
      {isHost ? (
        <>
          <OptionRows options={o} onChange={(next) => room.send("setOptions", next)} withBots />
          <button className={ui.button} onClick={() => room.send("start", {})}>
            {view.race > 0 ? "Fly again" : "Launch"}
          </button>
        </>
      ) : (
        <p className="text-sm text-muted">
          {COURSES[o.course].label} · {WINDS[o.wind].label} · {BIRDS[o.birds].label} birds ·{" "}
          {o.bots === 0 ? "no bots" : `${o.bots} bot${o.bots === 1 ? "" : "s"}`}. The host launches
          the race.
        </p>
      )}
    </div>
  );
}

function OnlineFlight({ room, view }: { room: GlideRoom; view: RaceView }) {
  const me = view.pilots.find((p) => p.isYou)!;
  const launchAt = room.launchAt(view.race);
  const { send } = room;
  const session = useMemo(() => {
    const bots = view.pilots
      .filter((p) => p.isBot && p.brain)
      .map((p) => ({ id: p.id, name: p.name, colour: p.colour, brain: p.brain! }));
    return new FlightSession(
      view.seed,
      view.options,
      launchAt ?? { inMs: view.startsInMs ?? 0 },
      { id: me.id, name: me.name, colour: me.colour },
      bots,
      (s, c) => send("input", { s, c }),
    );
    // One session per race.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.race, view.seed]);

  useEffect(() => {
    session.setRemote(
      view.pilots
        .filter((p) => !p.isYou && !p.isBot && p.inRace)
        .map((p) => ({
          id: p.id,
          name: p.name,
          colour: p.colour,
          x: p.x,
          y: p.y,
          control: p.control,
          landed: !!p.landed,
        })),
    );
  }, [view, session]);

  const [landed, setLanded] = useState<Score | null>(null);
  return (
    <FlightScreen
      key={view.race}
      session={session}
      onLanded={setLanded}
      extra={
        landed && (
          <div className={`${ui.panel} space-y-2`}>
            <ScoreCard score={landed} />
            <p className="text-sm text-muted">
              Waiting for everyone to land. The server&apos;s score is the one that counts.
            </p>
          </div>
        )
      }
    />
  );
}

function Pilots({ view }: { view: RaceView }) {
  return (
    <div className={`${ui.panel} space-y-2`}>
      <p className={ui.label}>Pilots</p>
      <ul className="space-y-1.5 text-sm">
        {view.pilots.map((p: PilotView) => (
          <li key={p.id} className="flex items-center gap-2">
            <span
              className="h-3 w-3 shrink-0 rounded-full"
              style={{ background: CANOPIES[p.colour % CANOPIES.length].css }}
            />
            <span className={p.connected ? "" : "text-muted line-through"}>
              {p.name}
              {p.isYou && " (you)"}
              {p.isBot && " (bot)"}
              {p.isHost && " · host"}
            </span>
            {p.landed && <span className="ml-auto text-xs text-muted">landed</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---- scores ---------------------------------------------------------------

function ScoreCard({ score }: { score: Score }) {
  const parts: [string, number][] = [
    ["Target", score.accuracy],
    [score.kind === "lake" ? "Made it to the lake" : "Made the field", score.made],
    ["Time", score.time],
    ["Distance", score.distance],
    ["Birds", -score.birds],
    ["Cloud", -score.cloud],
    ["Hard landing", -score.hard],
  ];
  return (
    <div className="space-y-2">
      <p className="text-lg font-semibold">
        {landingLine(score)} · <span className="text-accent">{score.total} points</span>
      </p>
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted">
        {parts
          .filter(([, v]) => v !== 0)
          .map(([k, v]) => (
            <span key={k}>
              {k} {v > 0 ? `+${v}` : v}
            </span>
          ))}
      </p>
    </div>
  );
}

function ResultsTable({
  rows,
}: {
  rows: { id: string; place: number; name: string; colour: number; score: Score; isBot: boolean }[];
}) {
  return (
    <table className="w-full text-left text-sm">
      <thead className="text-xs uppercase tracking-wider text-muted">
        <tr>
          <th className="py-1 pr-2">#</th>
          <th className="py-1 pr-2">Pilot</th>
          <th className="py-1 pr-2">Landing</th>
          <th className="py-1 text-right">Points</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className="border-t border-line">
            <td className="py-1.5 pr-2 font-semibold">{r.place}</td>
            <td className="py-1.5 pr-2">
              <span
                className="mr-2 inline-block h-2.5 w-2.5 rounded-full"
                style={{ background: CANOPIES[r.colour % CANOPIES.length].css }}
              />
              {r.name}
              {r.isBot && !r.name.endsWith("(you)") && <span className="text-muted"> (bot)</span>}
            </td>
            <td className="py-1.5 pr-2 text-muted">
              {LANDING_WORDS[r.score.kind]}
              {r.score.kind === "field" && `, ${Math.abs(r.score.metresFromTarget)} m off`}
            </td>
            <td className="py-1.5 text-right font-semibold tabular-nums">{r.score.total}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
