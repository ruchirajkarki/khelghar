"use client";

import {
  availablePoints,
  CHAT_MAX,
  type ChatLine,
  type ClientMessages,
  CODE_LENGTH,
  cleanName,
  countMatches,
  DEFAULT_ROUNDS,
  FACES,
  type Face,
  type GameState,
  NAME_MAX,
  normalizeCode,
  ROUND_CHOICES,
  type RoundChoice,
  standings,
  type TableView,
  totalBet,
} from "@khelghar/langur-burja";
import type { Theme } from "@khelghar/themes";
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { lobbyUi } from "@/components/lobby/ui";
import { useTheme } from "@/components/theme/theme-provider";
import { playSound } from "@/lib/sound";
import type { DiceView } from "./dice-view";
import { FACE_NAMES, FACE_SHAPES } from "./faces";
import { css, lbLook } from "./look";
import { useLbTable } from "./use-lb-table";

const NAME_KEY = "khelghar:name";
const CHIPS = [10, 50, 100, 250] as const;

type Send = <K extends keyof ClientMessages>(type: K, payload: ClientMessages[K]) => void;

/** Page pieces: the shared controls (docs/design.md) plus two of our own. */
const ui = {
  panel: lobbyUi.panel,
  button: lobbyUi.button,
  quietButton: lobbyUi.quietButton,
  input: lobbyUi.input,
  chip: lobbyUi.chip,
  label: lobbyUi.label,
  notice: "rounded-[5px] bg-surface-2 px-4 py-2 text-sm text-fg ring-1 ring-inset ring-accent/50",
  error: lobbyUi.error,
};

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

export function LangurBurjaGame() {
  const t = useLbTable();
  const { conn, table, notice, clearNotice } = t;

  // How many rolls have finished their dice animation. Points and results
  // stay hidden until the dice land. Resets when a new game starts.
  const rolls = table?.game?.history.length ?? 0;
  const [shownRolls, setShownRolls] = useState(0);
  const [prevRolls, setPrevRolls] = useState(rolls);
  if (rolls !== prevRolls) {
    setPrevRolls(rolls);
    if (rolls < shownRolls) setShownRolls(rolls);
  }
  const revealing = table?.game?.phase === "result" && shownRolls < rolls;

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(clearNotice, 3000);
    return () => clearTimeout(id);
  }, [notice, clearNotice]);

  if (conn.status === "in-room" && table) {
    return (
      <div className="space-y-4">
        {conn.dropped && <p className={ui.notice}>Connection lost. Getting your seat back…</p>}
        {notice && <p className={ui.error}>{notice}</p>}
        <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
          <div className="min-w-0 space-y-4">
            {table.stage === "lobby" || !table.game ? (
              <Lobby table={table} send={t.send} local={conn.mode === "local"} />
            ) : (
              <Play
                table={table}
                game={table.game}
                send={t.send}
                shownRolls={shownRolls}
                setShownRolls={setShownRolls}
              />
            )}
          </div>
          <div className="space-y-4">
            <Seats table={table} revealing={revealing} />
            {conn.mode === "online" && <Chat lines={t.chat} send={t.send} />}
            {conn.mode === "local" && <Notes lines={t.chat} />}
            <button className={`${ui.quietButton} w-full`} onClick={t.leave}>
              Leave the table
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <Entry
      busy={conn.status === "connecting"}
      error={conn.status === "error" ? conn.message : null}
      onLocal={t.playLocal}
      onCreate={t.create}
      onJoin={t.join}
    />
  );
}

// ---- before playing -------------------------------------------------------

function Entry({
  busy,
  error,
  onLocal,
  onCreate,
  onJoin,
}: {
  busy: boolean;
  error: string | null;
  onLocal: (name: string, rounds: RoundChoice) => void;
  onCreate: (name: string, rounds: RoundChoice) => void;
  onJoin: (name: string, code: string) => void;
}) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [rounds, setRounds] = useState<RoundChoice>(DEFAULT_ROUNDS);

  useEffect(() => {
    const saved = localStorage.getItem(NAME_KEY);
    const fromLink = new URLSearchParams(window.location.search).get("room");
    /* eslint-disable react-hooks/set-state-in-effect -- reading browser-only storage once */
    if (saved) setName(saved);
    if (fromLink) setCode(normalizeCode(fromLink));
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  const clean = cleanName(name);
  const remember = () => localStorage.setItem(NAME_KEY, clean);
  const submit = (fn: () => void) => (e: FormEvent) => {
    e.preventDefault();
    if (!clean) return;
    remember();
    fn();
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className={ui.panel}>
        <label className={ui.label} htmlFor="lb-name">
          Your name
        </label>
        <input
          id="lb-name"
          className={`${ui.input} mt-2 text-lg`}
          placeholder="What should friends call you?"
          maxLength={NAME_MAX}
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="nickname"
        />
        <p className={`${ui.label} mt-4`}>Rolls in a game</p>
        <div className="mt-2 flex gap-2">
          {ROUND_CHOICES.map((n) => (
            <button
              type="button"
              key={n}
              className={ui.chip(rounds === n)}
              onClick={() => setRounds(n)}
            >
              {n}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <form
          className={`${ui.panel} flex flex-col gap-3`}
          onSubmit={submit(() => onLocal(clean, rounds))}
        >
          <h2 className="font-heading text-lg font-semibold">Play with bots</h2>
          <p className="text-sm text-muted">You and three bots, right here. No code needed.</p>
          <button className={`${ui.button} mt-auto`} disabled={busy || !clean}>
            Play now
          </button>
        </form>
        <form
          className={`${ui.panel} flex flex-col gap-3`}
          onSubmit={submit(() => onCreate(clean, rounds))}
        >
          <h2 className="font-heading text-lg font-semibold">Make a table</h2>
          <p className="text-sm text-muted">
            Get a code to share with friends. Bots fill any empty seats.
          </p>
          <button className={`${ui.button} mt-auto`} disabled={busy || !clean}>
            Make a table
          </button>
        </form>
        <form
          className={`${ui.panel} flex flex-col gap-3`}
          onSubmit={submit(() => code.length === CODE_LENGTH && onJoin(clean, code))}
        >
          <h2 className="font-heading text-lg font-semibold">Join a friend</h2>
          <input
            aria-label="Table code"
            className={`${ui.input} text-center font-mono text-2xl tracking-[0.4em] uppercase`}
            placeholder="ABCD"
            value={code}
            onChange={(e) => setCode(normalizeCode(e.target.value))}
            autoCapitalize="characters"
            autoComplete="off"
          />
          <button
            className={`${ui.button} mt-auto`}
            disabled={busy || !clean || code.length !== CODE_LENGTH}
          >
            Join
          </button>
        </form>
      </div>

      {busy && <p className="text-center text-sm text-muted">Connecting…</p>}
      {error && <p className={`${ui.error} text-center`}>{error}</p>}
      <HowToPlay />
    </div>
  );
}

function HowToPlay() {
  return (
    <div className={`${ui.panel} text-sm text-muted`}>
      <h2 className="mb-2 font-heading text-base font-semibold text-fg">How to play</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>Six dice, each with a crown, flag, heart, spade, diamond and club.</li>
        <li>Put play points on one or more symbols, then lock in.</li>
        <li>
          If two or more dice show your symbol, you win your bet once for each of those dice. One or
          none, and you lose that bet.
        </li>
        <li>Everyone starts with 1000 points. Richest after the last roll wins.</li>
        <li>Play points only. They are never real money.</li>
      </ul>
    </div>
  );
}

function Lobby({ table, send, local }: { table: TableView; send: Send; local: boolean }) {
  const me = table.mySeat === null ? null : table.seats[table.mySeat];
  const isHost = !!me?.isHost;
  const [copied, setCopied] = useState(false);
  const link =
    typeof window === "undefined"
      ? ""
      : `${window.location.origin}/langur-burja?room=${table.code}`;
  const copy = () => {
    void navigator.clipboard?.writeText(link).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <div className={`${ui.panel} space-y-5`}>
      {!local && (
        <div className="text-center">
          <p className={ui.label}>Table code</p>
          <p className="mt-1 font-mono text-5xl font-bold tracking-[0.3em]">{table.code}</p>
          <button className={`${ui.quietButton} mt-3`} onClick={copy}>
            {copied ? "Link copied" : "Copy invite link"}
          </button>
        </div>
      )}
      <div>
        <p className={ui.label}>Rolls in a game</p>
        <div className="mt-2 flex gap-2">
          {ROUND_CHOICES.map((n) => (
            <button
              key={n}
              className={ui.chip(table.rounds === n)}
              disabled={!isHost}
              onClick={() => send("setRounds", { rounds: n })}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      {isHost ? (
        <button className={`${ui.button} w-full`} onClick={() => send("start", {})}>
          Start{table.seats.some((s) => s === null) ? " (bots fill empty seats)" : ""}
        </button>
      ) : (
        <p className="text-center text-sm text-muted">Waiting for the host to start…</p>
      )}
    </div>
  );
}

// ---- playing ----------------------------------------------------------------

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

function Play({
  table,
  game,
  send,
  shownRolls,
  setShownRolls,
}: {
  table: TableView;
  game: GameState;
  send: Send;
  shownRolls: number;
  setShownRolls: (n: number) => void;
}) {
  const { theme, soundOn } = useTheme();
  const look = useMemo(() => lbLook(theme), [theme]);
  const mySeat = table.mySeat;
  const me = mySeat === null ? null : game.players[mySeat];
  const rolls = game.history.length;

  const revealing = game.phase === "result" && shownRolls < rolls;
  const lastRecord = game.history.at(-1);
  const lastDelta = (seat: number) =>
    lastRecord?.results.find((r) => r.playerId === String(seat))?.delta ?? 0;

  const [chip, setChip] = useState<number>(CHIPS[1]);
  const now = useNow(true);

  const sound = useCallback(
    (kind: keyof Theme["sounds"], volume = 1) => {
      if (soundOn) playSound(theme.sounds[kind], volume);
    },
    [soundOn, theme],
  );

  return (
    <div className="space-y-4">
      <Status table={table} game={game} now={now} revealing={revealing} />
      <DiceTray
        game={game}
        theme={theme}
        shownRolls={shownRolls}
        myBets={me?.bets ?? {}}
        onRolled={(n) => {
          setShownRolls(n);
          const d = mySeat === null ? 0 : lastDelta(mySeat);
          if (d > 0) sound("win");
          else if (d < 0) sound("capture", 0.6);
        }}
        onLand={() => sound("move", 0.5)}
      />
      {game.phase === "finished" ? (
        <Finished table={table} game={game} send={send} />
      ) : (
        <>
          <BetMat
            game={game}
            mySeat={mySeat}
            names={table.seats.map((s) => s?.name ?? "")}
            look={look}
            revealed={game.phase === "result" && !revealing}
            onTap={(face, sign) => {
              if (!me || game.phase !== "betting" || me.ready) return;
              const amount =
                sign > 0
                  ? Math.min(chip, Math.floor(availablePoints(me) / 10) * 10)
                  : -Math.min(chip, me.bets[face] ?? 0);
              if (amount === 0) return;
              send("bet", { face, amount });
              sound("place", 0.6);
            }}
          />
          {me && game.phase === "betting" && (
            <BetControls game={game} seat={mySeat!} chip={chip} setChip={setChip} send={send} />
          )}
          {me && game.phase === "result" && !revealing && (
            <p className="text-center text-lg font-semibold">
              {lastDelta(mySeat!) === 0
                ? "No bets this roll."
                : lastDelta(mySeat!) > 0
                  ? `You won ${lastDelta(mySeat!)} points!`
                  : `You lost ${-lastDelta(mySeat!)} points.`}
            </p>
          )}
        </>
      )}
    </div>
  );
}

function Status({
  table,
  game,
  now,
  revealing,
}: {
  table: TableView;
  game: GameState;
  now: number;
  revealing: boolean;
}) {
  const left = table.deadline ? Math.max(0, Math.ceil((table.deadline - now) / 1000)) : null;
  const text =
    game.phase === "finished"
      ? "Game over"
      : game.phase === "result"
        ? revealing
          ? "Rolling…"
          : "Next roll coming up"
        : "Place your bets";
  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <p className={ui.label}>
          Roll {Math.min(game.round, game.config.rounds)} of {game.config.rounds}
        </p>
        <p className="font-heading text-xl">{text}</p>
      </div>
      {game.phase === "betting" && left !== null && (
        <p className="rounded-[4px] bg-surface-2 px-2.5 py-1 text-sm font-semibold tabular-nums ring-1 ring-line">
          {left}s
        </p>
      )}
    </div>
  );
}

function DiceTray({
  game,
  theme,
  shownRolls,
  myBets,
  onRolled,
  onLand,
}: {
  game: GameState;
  theme: Theme;
  shownRolls: number;
  myBets: Partial<Record<Face, number>>;
  onRolled: (n: number) => void;
  onLand: () => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<DiceView | null>(null);
  const [mounted, setMounted] = useState(0);
  const themeRef = useRef(theme);
  const cbRef = useRef({ onRolled, onLand });
  useEffect(() => {
    cbRef.current = { onRolled, onLand };
  });

  // Create the PixiJS view once. pixi.js only downloads on this page.
  useEffect(() => {
    let view: DiceView | null = null;
    let disposed = false;
    import("./dice-view").then(({ DiceView }) => {
      if (disposed || !boxRef.current) return;
      view = new DiceView(themeRef.current);
      viewRef.current = view;
      view.mount(boxRef.current).then(() => setMounted((n) => n + 1));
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
  }, [theme, mounted]);

  const rolls = game.history.length;
  const betFaces = useMemo(() => FACES.filter((f) => (myBets[f] ?? 0) > 0), [myBets]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || view.rolling) return;
    if (game.phase === "result" && shownRolls < rolls && game.lastRoll) {
      view.roll(
        game.lastRoll,
        () => cbRef.current.onLand(),
        () => cbRef.current.onRolled(rolls),
      );
      return;
    }
    const showingResult = game.phase === "result" || game.phase === "finished";
    view.show(game.lastRoll, {
      dim: game.phase === "betting",
      hits: showingResult
        ? betFaces.filter(
            (f) => game.lastRoll && countMatches(game.lastRoll, f) >= game.config.minMatches,
          )
        : [],
    });
  }, [game.phase, game.lastRoll, game.config.minMatches, rolls, shownRolls, betFaces, mounted]);

  return (
    <div
      ref={boxRef}
      className="relative h-56 w-full overflow-hidden rounded-md sm:h-64"
      aria-label={
        game.lastRoll ? `Dice: ${game.lastRoll.map((f) => FACE_NAMES[f]).join(", ")}` : "Dice"
      }
      role="img"
    />
  );
}

function FaceIcon({ face, color, className }: { face: Face; color: string; className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      {FACE_SHAPES[face].map((s, i) =>
        s.kind === "path" ? (
          <path key={i} d={s.d} fill={color} />
        ) : (
          <circle key={i} cx={s.cx} cy={s.cy} r={s.r} fill={color} />
        ),
      )}
    </svg>
  );
}

function BetMat({
  game,
  mySeat,
  names,
  look,
  revealed,
  onTap,
}: {
  game: GameState;
  mySeat: number | null;
  names: string[];
  look: ReturnType<typeof lbLook>;
  revealed: boolean;
  onTap: (face: Face, sign: 1 | -1) => void;
}) {
  const me = mySeat === null ? null : game.players[mySeat];
  const canBet = !!me && game.phase === "betting" && !me.ready;
  return (
    <div className="grid grid-cols-3 gap-2 sm:gap-3">
      {FACES.map((face) => {
        const mine = me?.bets[face] ?? 0;
        const others = game.players.filter((p, i) => i !== mySeat && (p.bets[face] ?? 0) > 0);
        const hits = revealed && game.lastRoll ? countMatches(game.lastRoll, face) : 0;
        const pays = hits >= game.config.minMatches;
        return (
          <div
            key={face}
            className={`relative flex flex-col items-center rounded-md p-2 ring-1 transition sm:p-3 ${
              pays ? "bg-accent/15 ring-accent" : "bg-surface ring-line"
            } ${revealed && !pays ? "opacity-60" : ""}`}
          >
            <button
              className="flex w-full flex-col items-center gap-1 disabled:cursor-default"
              disabled={!canBet}
              onClick={() => onTap(face, 1)}
              aria-label={`Bet on ${FACE_NAMES[face]}`}
            >
              <span
                className="grid size-14 place-items-center rounded-[5px] shadow-md sm:size-16"
                style={{
                  background: css(look.die),
                  boxShadow: `inset 0 -4px 0 ${css(look.dieEdge)}`,
                }}
              >
                <FaceIcon
                  face={face}
                  color={css(look.faceColor[face])}
                  className="size-9 sm:size-10"
                />
              </span>
              <span className="text-xs text-muted">{FACE_NAMES[face]}</span>
              <span className={`text-lg font-semibold tabular-nums ${mine ? "" : "text-muted/50"}`}>
                {mine || "–"}
              </span>
            </button>
            {canBet && mine > 0 && (
              <button
                className="absolute top-1 right-1 grid size-8 place-items-center rounded-[4px] bg-surface-2 text-sm font-bold ring-1 ring-line"
                onClick={() => onTap(face, -1)}
                aria-label={`Take back from ${FACE_NAMES[face]}`}
              >
                −
              </button>
            )}
            {hits > 0 && (
              <span
                className={`absolute top-1 left-1 rounded-[3px] px-2 py-0.5 text-xs font-bold ${
                  pays ? "bg-accent text-accent-fg" : "bg-surface-2 text-muted ring-1 ring-line"
                }`}
              >
                ×{hits}
              </span>
            )}
            <div className="mt-1 flex min-h-5 flex-wrap justify-center gap-1">
              {others.map((p) => {
                const seat = game.players.indexOf(p);
                return (
                  <span
                    key={p.id}
                    className="rounded-[3px] bg-surface-2 px-1.5 text-[10px] leading-4 text-muted ring-1 ring-line"
                  >
                    {names[seat]?.split(" ")[0]} {p.bets[face]}
                  </span>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function BetControls({
  game,
  seat,
  chip,
  setChip,
  send,
}: {
  game: GameState;
  seat: number;
  chip: number;
  setChip: (n: number) => void;
  send: Send;
}) {
  const me = game.players[seat];
  const down = totalBet(me.bets);
  if (me.points < game.config.minBet) {
    return (
      <p className="text-center text-muted">You&apos;re out of points, so you sit this roll out.</p>
    );
  }
  return (
    <div className={`${ui.panel} flex flex-wrap items-center justify-between gap-3`}>
      <div className="flex items-center gap-2">
        <span className={ui.label}>Chip</span>
        {CHIPS.map((c) => (
          <button
            key={c}
            className={ui.chip(chip === c)}
            disabled={me.ready}
            onClick={() => setChip(c)}
          >
            {c}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <span className="text-sm text-muted">
          On the mat: <b className="text-fg tabular-nums">{down}</b>
        </span>
        {me.ready ? (
          <button className={ui.quietButton} onClick={() => send("ready", { ready: false })}>
            Change bets
          </button>
        ) : (
          <>
            <button
              className={ui.quietButton}
              disabled={down === 0}
              onClick={() => send("clearBets", {})}
            >
              Clear
            </button>
            <button className={ui.button} onClick={() => send("ready", { ready: true })}>
              {down === 0 ? "Skip this roll" : "Lock in"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function Finished({ table, game, send }: { table: TableView; game: GameState; send: Send }) {
  const list = standings(game);
  const isHost = table.mySeat !== null && !!table.seats[table.mySeat]?.isHost;
  const youWon = list.some((s) => s.place === 1 && Number(s.playerId) === table.mySeat);
  return (
    <div className={`${ui.panel} space-y-4`}>
      <h2 className="font-heading text-3xl">{youWon ? "You win" : "Game over"}</h2>
      <ol className="space-y-2">
        {list.map((s) => (
          <li
            key={s.playerId}
            className={`flex items-center justify-between rounded-[5px] px-3 py-2 ring-1 ${
              s.place === 1 ? "bg-accent/15 ring-accent" : "bg-surface-2 ring-line"
            }`}
          >
            <span>
              <b className="mr-2 tabular-nums">{s.place}.</b>
              {s.name}
              {Number(s.playerId) === table.mySeat && <span className="text-muted"> (you)</span>}
            </span>
            <span className="tabular-nums">
              {s.points}{" "}
              <span className="text-xs text-muted">
                ({signed(s.points - game.config.startingPoints)})
              </span>
            </span>
          </li>
        ))}
      </ol>
      {isHost ? (
        <button className={`${ui.button} w-full`} onClick={() => send("playAgain", {})}>
          Play again
        </button>
      ) : (
        <p className="text-center text-sm text-muted">The host can start another game.</p>
      )}
    </div>
  );
}

// ---- side panel ---------------------------------------------------------------

function Seats({ table, revealing }: { table: TableView; revealing: boolean }) {
  const game = table.game;
  const last = game?.history.at(-1);
  const deltaOf = (seat: number) =>
    last?.results.find((r) => r.playerId === String(seat))?.delta ?? 0;
  return (
    <div className={`${ui.panel} space-y-2`}>
      <p className={ui.label}>Players</p>
      {table.seats.map((s, i) => {
        const p = game?.players[i];
        const delta = deltaOf(i);
        // While the dice tumble, show points from before the roll.
        const points = p ? (revealing ? p.points - delta : p.points) : 0;
        return (
          <div
            key={i}
            className={`flex items-center justify-between gap-2 rounded-[5px] px-3 py-2 ring-1 ${
              s?.isYou ? "bg-accent/10 ring-accent/60" : "bg-surface-2 ring-line"
            } ${s && !s.connected ? "opacity-50" : ""}`}
          >
            <span className="min-w-0 truncate">
              {s ? s.name : <span className="text-muted">Empty seat</span>}
              {s?.kind === "bot" && <span className="ml-1 text-xs text-muted">bot</span>}
              {s?.isHost && <span className="ml-1 text-xs text-muted">host</span>}
            </span>
            {p && (
              <span className="flex shrink-0 items-center gap-2 text-sm tabular-nums">
                {game?.phase === "betting" &&
                  (p.ready ? (
                    <span title="Locked in">✓</span>
                  ) : (
                    <span className="text-muted">…</span>
                  ))}
                {game?.phase === "result" && !revealing && delta !== 0 && (
                  <span className={delta > 0 ? "text-accent" : "text-danger"}>{signed(delta)}</span>
                )}
                {points}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Notes({ lines }: { lines: ChatLine[] }) {
  const recent = lines.slice(-6);
  if (recent.length === 0) return null;
  return (
    <div className={`${ui.panel} space-y-1 text-sm`}>
      <p className={ui.label}>Table talk</p>
      {recent.map((l) => (
        <p key={l.id} className={l.seat === null ? "text-muted italic" : ""}>
          {l.seat !== null && <b>{l.name}: </b>}
          {l.text}
        </p>
      ))}
    </div>
  );
}

function Chat({ lines, send }: { lines: ChatLine[]; send: Send }) {
  const [text, setText] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [lines]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    send("chat", { text: clean });
    setText("");
  };
  return (
    <div className={`${ui.panel} flex flex-col gap-2`}>
      <p className={ui.label}>Chat</p>
      <div ref={listRef} className="h-48 space-y-1 overflow-y-auto text-sm">
        {lines.map((l) => (
          <p key={l.id} className={l.seat === null ? "text-muted italic" : ""}>
            {l.seat !== null && <b>{l.name}: </b>}
            {l.text}
          </p>
        ))}
      </div>
      <form onSubmit={submit} className="flex gap-2">
        <input
          className={ui.input}
          value={text}
          maxLength={CHAT_MAX}
          onChange={(e) => setText(e.target.value)}
          placeholder="Say something…"
          aria-label="Chat message"
        />
        <button className={ui.quietButton}>Send</button>
      </form>
    </div>
  );
}
