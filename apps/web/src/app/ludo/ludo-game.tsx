"use client";

import { QUICK_PLAY_WAIT_MS } from "@khelghar/lobby";
import {
  BASE,
  CHAT_MAX,
  type ChatLine,
  type ClientMessages,
  COLUMN_START,
  type Corner,
  controlledBy,
  DEFAULT_RULES,
  type GameState,
  HOME,
  type LudoRules,
  type Move,
  makeTiming,
  sanitizeRules,
  standings,
  type TableView,
} from "@khelghar/ludo";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { PlayModes } from "@/components/lobby/play-modes";
import { lobbyUi as ui } from "@/components/lobby/ui";
import { WaitingRoom } from "@/components/lobby/waiting-room";
import { useTheme } from "@/components/theme/theme-provider";
import { VoiceChat } from "@/components/voice/voice-chat";
import type { JoinRequest } from "@/lib/game-server";
import type { BoardView, SideInfo } from "./board-view";
import type { DiceView } from "./dice-view";
import { css, type LudoLook, ludoLook, SIDE_NAMES } from "./look";
import { BOT_LABEL, RulesEditor, RulesList } from "./rules-editor";
import { type LudoSounds, ludoSounds } from "./sounds";
import { useLudoTable } from "./use-ludo-table";

const RULES_KEY = "khelghar:ludo:rules";
const TIMING = makeTiming();

type Send = <K extends keyof ClientMessages>(type: K, payload: ClientMessages[K]) => void;

const notice = "rounded-[5px] bg-surface-2 px-4 py-2 text-sm text-fg ring-1 ring-line";

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

function useLook() {
  const { theme } = useTheme();
  return useMemo(() => ludoLook(theme), [theme]);
}

export function LudoGame() {
  const t = useLudoTable();
  const { conn, table, notice: oops, clearNotice } = t;
  const local = t.mode === "local";

  useEffect(() => {
    if (!oops) return;
    const id = setTimeout(clearNotice, 3000);
    return () => clearTimeout(id);
  }, [oops, clearNotice]);

  if (conn.status === "in-room" && table) {
    const waiting = table.stage === "lobby" || !table.game;
    return (
      <div className="space-y-4">
        {conn.dropped && <p className={notice}>Connection lost. Getting your seat back…</p>}
        {oops && <p className={ui.error}>{oops}</p>}
        <div className="grid gap-4 lg:grid-cols-[1fr_19rem]">
          <div className="min-w-0 space-y-4">
            {waiting && table.lobby && table.lobby.mode === "quick" ? (
              <WaitingRoom lobby={table.lobby} gameName="Ludo" onStartWithBots={t.startWithBots} />
            ) : waiting ? (
              <Lobby table={table} send={t.send} local={local} />
            ) : (
              <Play table={table} game={table.game!} send={t.send} />
            )}
          </div>
          <div className="space-y-4">
            <Seats table={table} />
            {!local && <VoiceChat grant={t.voice} onReport={t.report} />}
            {local ? <Notes lines={t.chat} /> : <Chat lines={t.chat} send={t.send} />}
            <button type="button" className={`${ui.quietButton} w-full`} onClick={t.leave}>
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
      onEnter={t.enter}
    />
  );
}

// ---- before playing --------------------------------------------------------

function Entry({
  busy,
  error,
  onEnter,
}: {
  busy: boolean;
  error: string | null;
  onEnter: (req: JoinRequest, name: string, rules: LudoRules) => void;
}) {
  const [rules, setRules] = useState<LudoRules>(DEFAULT_RULES);

  useEffect(() => {
    let saved: unknown = null;
    try {
      saved = JSON.parse(localStorage.getItem(RULES_KEY) ?? "null");
    } catch {
      saved = null;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading browser-only storage once
    if (saved) setRules(sanitizeRules(saved));
  }, []);

  const change = (next: LudoRules) => {
    setRules(next);
    try {
      localStorage.setItem(RULES_KEY, JSON.stringify(next));
    } catch {
      // Private browsing: the rules just aren't remembered.
    }
  };

  const bots = (rules.teams ? 4 : rules.players) - 1;
  return (
    <div className="space-y-8">
      <PlayModes
        busy={busy}
        error={error}
        onEnter={(req, name) => onEnter(req, name, rules)}
        soloText={`You against ${bots} ${bots === 1 ? "bot" : "bots"} (${BOT_LABEL[rules.botLevel].toLowerCase()}), with your house rules below. Works offline too.`}
        friendsOptions={
          <p className="text-sm text-muted">
            New rooms use your house rules below; the host can change them in the room.
          </p>
        }
        quickText={`Play with whoever is online, classic rules. If nobody joins within ${Math.round(
          QUICK_PLAY_WAIT_MS / 1000,
        )} seconds, bots fill the empty seats.`}
      />
      <div className="mx-auto grid max-w-5xl gap-8 md:grid-cols-[1.4fr_1fr]">
        <RulesEditor rules={rules} onChange={change} />
        <div className="space-y-6 text-sm text-muted">
          <HowToPlay />
          <About />
        </div>
      </div>
    </div>
  );
}

function HowToPlay() {
  return (
    <div>
      <h2 className="mb-2 font-heading text-lg text-fg">How to play</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>Roll the die. A 6 brings a token out of your yard onto your start square.</li>
        <li>
          Move one token the number you rolled, clockwise round the board, then up your own coloured
          column to home in the middle.
        </li>
        <li>
          Land on a rival&apos;s token and it goes back to their yard. Nobody is captured on a star
          or a start square.
        </li>
        <li>Bring every token home first to win. The house rules can change all of this.</li>
        <li>Tap a glowing token (or where it would land) to move it. Space rolls on a keyboard.</li>
      </ul>
    </div>
  );
}

function About() {
  return (
    <div className="border-t border-line pt-5">
      <h2 className="mb-2 font-heading text-lg text-fg">Where the game comes from</h2>
      <p>
        Ludo is a cousin of Pachisi, the old cross-and-circle race game of India, and was sold in
        England under the name Ludo from 1896. Every family plays it a little differently, so the
        house rules here are yours to set. Our board is drawn fresh for Khelghar.
      </p>
    </div>
  );
}

function Lobby({ table, send, local }: { table: TableView; send: Send; local: boolean }) {
  const me = table.mySeat === null ? null : table.seats[table.mySeat];
  const isHost = !!me?.isHost;
  const [copied, setCopied] = useState(false);
  const link =
    typeof window === "undefined" ? "" : `${window.location.origin}/ludo?room=${table.code}`;
  const copy = () => {
    void navigator.clipboard?.writeText(link).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  const people = table.seats.filter((s) => s?.kind === "human").length;
  const sides = table.rules.teams ? 4 : table.rules.players;

  return (
    <div className="space-y-6">
      {!local && (
        <div className="flex flex-wrap items-end gap-4 border-b border-line pb-5">
          <div>
            <p className={ui.label}>Room code</p>
            <p className="mt-1 font-mono text-4xl font-bold tracking-[0.25em]">{table.code}</p>
          </div>
          <button type="button" className={ui.quietButton} onClick={copy}>
            {copied ? "Link copied" : "Copy invite link"}
          </button>
        </div>
      )}
      {table.quick || !isHost ? (
        <div>
          <p className={`${ui.label} mb-2`}>{table.quick ? "Classic rules" : "The host's rules"}</p>
          <RulesList rules={table.rules} />
        </div>
      ) : (
        <RulesEditor rules={table.rules} onChange={(next) => send("setRules", { rules: next })} />
      )}
      {isHost ? (
        <button
          type="button"
          className={`${ui.button} w-full sm:w-auto`}
          onClick={() => send("start", {})}
        >
          Start{people < sides ? " (bots fill empty seats)" : ""}
        </button>
      ) : (
        <p className="text-sm text-muted">Waiting for the host to start…</p>
      )}
    </div>
  );
}

// ---- playing ---------------------------------------------------------------

function where(pos: number) {
  if (pos === BASE) return "in the yard";
  if (pos === HOME) return "home";
  if (pos >= COLUMN_START) return `${HOME - pos} from home`;
  return `on square ${pos + 1}`;
}

function moveLabel(m: Move) {
  if (m.entered) return "Bring a token out";
  const what = m.home
    ? "home"
    : m.to >= COLUMN_START
      ? `${HOME - m.to} from home`
      : `square ${m.to + 1}`;
  const cap = m.captures.length ? ", capture" : "";
  return `${where(m.from).replace(/^on /, "From ")} to ${what}${cap}`.replace(/^./, (c) =>
    c.toUpperCase(),
  );
}

function rollText(game: GameState): string {
  const r = game.lastRoll;
  if (!r) return "Roll to begin.";
  const name = game.players[r.player].name;
  if (r.outcome === "threeSixes") return `${name} rolled a third 6 in a row. The turn passes.`;
  if (r.outcome === "none") {
    const yard = game.players[controlledBy(game, r.player)].tokens.every(
      (t) => t === BASE || t === HOME,
    );
    const why = yard
      ? game.rules.enterOn === "six"
        ? "A 6 brings a token out."
        : "A 1 or a 6 brings a token out."
      : "No token can move.";
    return `${name} rolled ${r.value}. ${why}${game.again && game.turn === r.player ? " Rolls again." : ""}`;
  }
  const m = game.lastMove;
  if (m && m.player === r.player) {
    let text = `${name} rolled ${r.value}`;
    const owner = game.players[m.owner];
    if (m.owner !== m.player) text += ` and moved ${owner.name}'s token`;
    if (m.entered) text += m.owner !== m.player ? " out." : " and brought a token out.";
    else if (m.home) text += m.owner !== m.player ? " home." : " and reached home.";
    else text += ".";
    if (m.captures.length) {
      const who = [...new Set(m.captures.map((c) => game.players[c.player].name))].join(" and ");
      text += ` Captured ${who}!`;
    }
    if (game.again && game.turn === r.player && game.phase !== "finished") text += " Rolls again.";
    return text;
  }
  return `${name} rolled ${r.value}.`;
}

function Play({ table, game, send }: { table: TableView; game: GameState; send: Send }) {
  const { soundOn } = useTheme();
  const look = useLook();
  const mySeat = table.mySeat;
  const now = useNow(true);
  const busy = table.busyUntil !== null && now < table.busyUntil;
  const mine = game.phase !== "finished" && mySeat === game.turn && !busy;
  const canRoll = mine && game.phase === "roll";
  const choosing = mine && game.phase === "move";
  const [shown, setShown] = useState(game.moves);
  const settled = !busy || shown === game.moves;

  const sfx = soundOn ? ludoSounds : null;

  // Space or Enter rolls; 1-4 pick a move.
  useEffect(() => {
    if (!canRoll && !choosing) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "BUTTON"))
        return;
      if (canRoll && (e.code === "Space" || e.code === "Enter")) {
        e.preventDefault();
        send("roll", {});
      } else if (choosing && /^[1-4]$/.test(e.key)) {
        const m = game.legal[Number(e.key) - 1];
        if (m) send("move", { token: m.token });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canRoll, choosing, send, game.legal]);

  // Your turn to roll: two soft knocks.
  const sfxRef = useRef(sfx);
  sfxRef.current = sfx;
  useEffect(() => {
    if (canRoll) sfxRef.current?.yourTurn(0.8);
  }, [canRoll]);

  const secondsLeft = table.deadline ? Math.max(0, Math.ceil((table.deadline - now) / 1000)) : null;
  const turnName = game.players[game.turn]?.name;
  const rolling = busy && game.lastRoll && game.lastMove === null;
  const roller = game.lastRoll?.player ?? game.turn;

  return (
    <div className="space-y-3">
      <BoardCanvas
        table={table}
        game={game}
        choosing={choosing}
        onPick={(token) => send("move", { token })}
        onShown={setShown}
        sfx={sfx}
        canRoll={canRoll}
        onRoll={() => send("roll", {})}
      />
      <div className="flex flex-wrap items-center gap-4 border-y border-line py-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-muted" aria-live="polite">
            {rolling
              ? `${game.players[roller].name} is rolling…`
              : settled
                ? rollText(game)
                : `${game.players[roller].name} rolled ${game.dice}.`}
          </p>
          {game.phase !== "finished" && (
            <p className="mt-1 font-semibold">
              {canRoll
                ? "Your turn: grab the die and throw it."
                : choosing
                  ? "Pick a token to move."
                  : `${turnName}'s turn.`}
              {mine && secondsLeft !== null && secondsLeft <= 10 && (
                <span className="ml-2 text-sm font-normal text-muted">
                  {game.phase === "roll" ? "Rolls" : "Moves"} for you in {secondsLeft} s
                </span>
              )}
            </p>
          )}
        </div>
        {game.phase !== "finished" && (
          <button
            type="button"
            className={`${ui.button} min-w-28`}
            disabled={!canRoll}
            onClick={() => send("roll", {})}
          >
            Roll
          </button>
        )}
      </div>
      {choosing && game.legal.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {game.legal.map((m, i) => (
            <button
              type="button"
              key={`${m.token}-${m.from}`}
              className={ui.quietButton}
              onClick={() => send("move", { token: m.token })}
            >
              <span className="mr-1.5 text-muted">{i + 1}</span>
              {moveLabel(m)}
            </button>
          ))}
        </div>
      )}
      {game.phase === "finished" && settled && (
        <Finished table={table} game={game} send={send} look={look} />
      )}
    </div>
  );
}

function BoardCanvas({
  table,
  game,
  choosing,
  onPick,
  onShown,
  sfx,
  canRoll,
  onRoll,
}: {
  table: TableView;
  game: GameState;
  choosing: boolean;
  onPick: (token: number) => void;
  onShown: (key: number) => void;
  sfx: LudoSounds | null;
  canRoll: boolean;
  onRoll: () => void;
}) {
  const { theme } = useTheme();
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<BoardView | null>(null);
  const [ready, setReady] = useState(false);
  const themeRef = useRef(theme);
  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    let view: BoardView | null = null;
    let cancelled = false;
    void import("./board-view").then(({ BoardView }) => {
      if (cancelled || !hostRef.current) return;
      view = new BoardView(themeRef.current);
      viewRef.current = view;
      void view.mount(hostRef.current).then(() => !cancelled && setReady(true));
    });
    return () => {
      cancelled = true;
      view?.destroy();
      viewRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (ready) viewRef.current?.setTheme(theme);
  }, [theme, ready]);

  const moves = game.moves;
  const won = game.phase === "finished";
  const entering = game.lastMove?.entered ?? false;
  const stepRef = useRef(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `ready` re-sends the callbacks once the view exists
  useEffect(() => {
    viewRef.current?.setCallbacks({
      onStep: () => {
        const i = stepRef.current++;
        if (i === 0 && entering) sfx?.enter(0.8);
        else sfx?.step(i, 0.55);
      },
      onCapture: () => sfx?.capture(0.9),
      onHome: () => sfx?.home(0.8),
      onDone: () => {
        stepRef.current = 0;
        onShown(moves);
        if (won) sfx?.win();
      },
      onPick,
    });
  }, [sfx, onShown, onPick, moves, won, entering, ready]);

  const sidesKey = JSON.stringify(game.players.map((p) => [p.corner, p.name, p.tokens]));
  // biome-ignore lint/correctness/useExhaustiveDependencies: sidesKey stands in for the players; lastMove changes with moves
  useEffect(() => {
    const view = viewRef.current;
    if (!ready || !view) return;
    const sides: SideInfo[] = JSON.parse(sidesKey).map(
      ([corner, name, tokens]: [SideInfo["corner"], string, number[]]) => ({
        corner,
        name,
        tokens,
      }),
    );
    const live = table.busyUntil !== null && Date.now() < table.busyUntil;
    view.sync(
      sides,
      game.phase === "finished" ? null : game.turn,
      moves,
      game.lastMove,
      TIMING,
      live,
    );
  }, [ready, sidesKey, moves, game.turn, game.phase, table.busyUntil]);

  useEffect(() => {
    const view = viewRef.current;
    if (!ready || !view || table.mySeat === null) return;
    if (choosing) view.setChoices(controlledBy(game, table.mySeat), game.legal);
    else view.setChoices(null, []);
  }, [ready, choosing, game, table.mySeat]);

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[min(100%,calc(100dvh-9rem))]">
      <div
        ref={hostRef}
        className="h-full w-full touch-manipulation"
        aria-label="Ludo board"
        role="img"
      />
      <DiceLayer
        game={game}
        sfx={sfx}
        grabCorner={canRoll && table.mySeat !== null ? game.players[table.mySeat].corner : null}
        onThrow={onRoll}
      />
    </div>
  );
}

/**
 * The 3D die, thrown onto the board for every roll (dice-view.ts). It rests in
 * the middle while the player picks a move and fades when a token walks.
 */
function DiceLayer({
  game,
  sfx,
  grabCorner,
  onThrow,
}: {
  game: GameState;
  sfx: LudoSounds | null;
  /** Your corner while it's your turn to roll: the die waits there to be thrown. */
  grabCorner: Corner | null;
  onThrow: () => void;
}) {
  const { theme } = useTheme();
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<DiceView | null>(null);
  const [ready, setReady] = useState(false);
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const sfxRef = useRef(sfx);
  sfxRef.current = sfx;
  const throwRef = useRef(onThrow);
  throwRef.current = onThrow;

  useEffect(() => {
    let view: DiceView | null = null;
    let cancelled = false;
    void import("./dice-view").then(({ DiceView }) => {
      if (cancelled || !hostRef.current) return;
      view = new DiceView(themeRef.current);
      view.mount(hostRef.current);
      viewRef.current = view;
      setReady(true);
    });
    return () => {
      cancelled = true;
      view?.destroy();
      viewRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (ready) viewRef.current?.setTheme(theme);
  }, [theme, ready]);

  const roller = game.lastRoll?.player ?? game.turn;
  const corner = game.players[roller]?.corner ?? 0;
  const visible = game.phase !== "finished" && game.lastRoll !== null && game.lastMove === null;

  // A new roll: throw it. The first one seen (joining mid-game) just rests.
  const seenRolls = useRef<number | null>(null);
  useEffect(() => {
    const view = viewRef.current;
    if (!ready || !view) return;
    const fresh = seenRolls.current !== null && game.rolls !== seenRolls.current;
    seenRolls.current = game.rolls;
    if (fresh && game.dice !== null) {
      const value = game.dice;
      // A die thrown by hand was already shaken; others rattle in the cup.
      if (!view.thrownByHand) sfxRef.current?.rattle(0.9);
      view.roll(
        value,
        corner,
        (strength) => sfxRef.current?.clack(strength),
        () => {
          if (value === 6) sfxRef.current?.six(0.8);
        },
      );
    }
  }, [ready, game.rolls, game.dice, corner]);

  useEffect(() => {
    if (ready) viewRef.current?.show(game.dice, corner, visible);
  }, [ready, game.dice, corner, visible]);

  useEffect(() => {
    if (!ready) return;
    viewRef.current?.setGrab(
      grabCorner,
      grabCorner === null
        ? null
        : {
            onThrow: () => throwRef.current(),
            onShake: () => sfxRef.current?.shake(0.8),
          },
    );
  }, [ready, grabCorner]);

  return (
    <div
      ref={hostRef}
      className="pointer-events-none absolute inset-0"
      aria-label={game.dice ? `Die shows ${game.dice}` : "Die"}
      role="img"
    />
  );
}

function Finished({
  table,
  game,
  send,
  look,
}: {
  table: TableView;
  game: GameState;
  send: Send;
  look: LudoLook;
}) {
  const me = table.mySeat === null ? null : table.seats[table.mySeat];
  const rows = standings(game);
  const names = game.winners.map((i) => game.players[i].name).join(" and ");
  return (
    <div className={`${ui.panel} space-y-3`}>
      <h2 className="font-heading text-xl">
        {names} {game.winners.length > 1 ? "win" : "wins"}!
      </h2>
      <ol className="space-y-2">
        {rows.map((s) => (
          <li key={s.player} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="w-5 font-bold">{s.place}.</span>
            <span
              className="h-3 w-3 rounded-full"
              style={{ background: css(look.sides[game.players[s.player].corner]) }}
            />
            <span className="font-semibold">{s.name}</span>
            <span className="text-muted">
              {s.home} of {game.rules.tokens} home · {s.captures}{" "}
              {s.captures === 1 ? "capture" : "captures"}
            </span>
          </li>
        ))}
      </ol>
      {me?.isHost ? (
        <button type="button" className={ui.button} onClick={() => send("playAgain", {})}>
          Play again
        </button>
      ) : (
        <p className="text-sm text-muted">The host can start another game.</p>
      )}
    </div>
  );
}

// ---- side panel ------------------------------------------------------------

function Seats({ table }: { table: TableView }) {
  const look = useLook();
  const game = table.game;
  const corners = game?.players.map((p) => p.corner);
  return (
    <div className="space-y-1.5">
      <p className={ui.label}>Players</p>
      {table.seats.map((s, i) => {
        const corner = corners?.[i] ?? ([0, 1, 2, 3] as const)[i];
        if (!s) {
          const sides = table.rules.teams ? 4 : table.rules.players;
          if (game || i >= sides) return null;
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: seats are fixed slots
            <div key={i} className="flex items-center gap-2 px-2 py-1.5 text-sm text-muted">
              <span
                className="h-4 w-4 rounded-full opacity-40"
                style={{ background: css(look.sides[corner]) }}
              />
              Empty seat
            </div>
          );
        }
        const p = game?.players[i];
        const turn = game && game.phase !== "finished" && game.turn === i;
        const home = p ? p.tokens.filter((t) => t === HOME).length : 0;
        const team = game?.rules.teams ? (i % 2 === 0 ? "A" : "B") : null;
        return (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: seats are fixed slots
            key={i}
            className={`flex items-center gap-2 rounded-[5px] px-2 py-1.5 text-sm ${turn ? "bg-surface-2 ring-1 ring-accent" : ""}`}
          >
            <span
              className="h-4 w-4 shrink-0 rounded-full ring-2 ring-line"
              style={{ background: css(look.sides[corner]) }}
              title={SIDE_NAMES[corner]}
            />
            <span className="min-w-0 flex-1 truncate font-semibold">
              {s.name}
              {s.isYou && <span className="font-normal text-muted"> (you)</span>}
              {s.isHost && <span className="font-normal text-muted"> · host</span>}
              {s.kind === "bot" && <span className="font-normal text-muted"> · bot</span>}
              {team && <span className="font-normal text-muted"> · team {team}</span>}
              {!s.connected && <span className="font-normal text-danger"> · away</span>}
            </span>
            {p && (
              <span className="text-muted tabular-nums">
                {home}/{p.tokens.length} home
              </span>
            )}
          </div>
        );
      })}
      {game && (
        <details className="pt-1 text-sm">
          <summary className="cursor-pointer text-muted">House rules</summary>
          <div className="pt-2">
            <RulesList rules={game.rules} />
          </div>
        </details>
      )}
    </div>
  );
}

function Notes({ lines }: { lines: ChatLine[] }) {
  const listRef = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll down whenever a line arrives
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [lines]);
  return (
    <div className="space-y-2 border-t border-line pt-3">
      <p className={ui.label}>Table talk</p>
      <div ref={listRef} className="max-h-40 space-y-1 overflow-y-auto text-sm">
        {lines.map((l) => (
          <p key={l.id} className={l.seat === null ? "text-muted italic" : ""}>
            {l.seat !== null && <b>{l.name}: </b>}
            {l.text}
          </p>
        ))}
      </div>
    </div>
  );
}

function Chat({ lines, send }: { lines: ChatLine[]; send: Send }) {
  const [text, setText] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll down whenever a line arrives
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
    <div className="flex flex-col gap-2 border-t border-line pt-3">
      <p className={ui.label}>Chat</p>
      <div ref={listRef} className="h-44 space-y-1 overflow-y-auto text-sm">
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
        <button type="submit" className={ui.quietButton}>
          Send
        </button>
      </form>
    </div>
  );
}
