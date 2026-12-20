"use client";

import { QUICK_PLAY_WAIT_MS } from "@khelghar/lobby";
import {
  BOARDS,
  CHAT_MAX,
  type ChatLine,
  type ClientMessages,
  cleanOptions,
  DEFAULT_OPTIONS,
  type GameState,
  LAST,
  type Move,
  makeTiming,
  type Options,
  standings,
  type TableView,
} from "@khelghar/mokshapat";
import type { Theme } from "@khelghar/themes";
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PlayModes } from "@/components/lobby/play-modes";
import { lobbyUi } from "@/components/lobby/ui";
import { WaitingRoom } from "@/components/lobby/waiting-room";
import { useTheme } from "@/components/theme/theme-provider";
import { VoiceChat } from "@/components/voice/voice-chat";
import type { JoinRequest } from "@/lib/game-server";
import { playSound } from "@/lib/sound";
import type { BoardView } from "./board-view";
import { css, mpLook, TOKEN_NAMES } from "./look";
import { useMpTable } from "./use-mp-table";

const RULES_KEY = "khelghar:mokshapat:rules";
const TIMING = makeTiming();

type Send = <K extends keyof ClientMessages>(type: K, payload: ClientMessages[K]) => void;

/** Page pieces, built from the site theme's tokens. */
const ui = {
  panel: lobbyUi.panel,
  button: lobbyUi.button,
  quietButton: lobbyUi.quietButton,
  input: lobbyUi.input,
  chip: (on: boolean) =>
    `rounded-[4px] px-3.5 py-1.5 text-sm font-semibold ring-1 transition disabled:cursor-default ${
      on
        ? "bg-accent text-accent-fg ring-accent"
        : "bg-surface text-fg ring-line enabled:hover:ring-accent/60"
    }`,
  label: lobbyUi.label,
  notice: "rounded-[5px] bg-surface-2 px-4 py-2 text-sm text-fg ring-1 ring-accent/50",
  error: lobbyUi.error,
};

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

export function MokshapatGame() {
  const t = useMpTable();
  const { conn, table, notice, clearNotice } = t;
  const local = t.mode === "local";

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(clearNotice, 3000);
    return () => clearTimeout(id);
  }, [notice, clearNotice]);

  if (conn.status === "in-room" && table) {
    const waiting = table.stage === "lobby" || !table.game;
    return (
      <div className="space-y-4">
        {conn.dropped && <p className={ui.notice}>Connection lost. Getting your seat back…</p>}
        {notice && <p className={ui.error}>{notice}</p>}
        <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
          <div className="min-w-0 space-y-4">
            {waiting && table.lobby && table.lobby.mode === "quick" ? (
              <WaitingRoom
                lobby={table.lobby}
                gameName="Mokshapat"
                onStartWithBots={t.startWithBots}
              />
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
      onEnter={t.enter}
    />
  );
}

// ---- house rules -----------------------------------------------------------

const RULE_CHOICES: {
  key: keyof Options;
  label: string;
  choices: { value: Options[keyof Options]; label: string }[];
}[] = [
  {
    key: "mode",
    label: "Board",
    choices: [
      { value: "mokshapat", label: "Mokshapat (virtues and vices)" },
      { value: "classic", label: "Classic" },
    ],
  },
  {
    key: "finish",
    label: "Reaching 100",
    choices: [
      { value: "exact", label: "Exact roll" },
      { value: "bounce", label: "Bounce back" },
      { value: "any", label: "Any roll" },
    ],
  },
  {
    key: "sixAgain",
    label: "Rolling a 6",
    choices: [
      { value: true, label: "Roll again" },
      { value: false, label: "No extra roll" },
    ],
  },
  {
    key: "enterOn",
    label: "Starting",
    choices: [
      { value: "any", label: "Any roll" },
      { value: "six", label: "Need a 6" },
    ],
  },
  {
    key: "players",
    label: "Tokens",
    choices: [
      { value: 2, label: "2" },
      { value: 3, label: "3" },
      { value: 4, label: "4" },
    ],
  },
];

function RulesPicker({
  options,
  onChange,
  disabled = false,
}: {
  options: Options;
  onChange: (next: Partial<Options>) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-3">
      {RULE_CHOICES.map((r) => (
        <div key={r.key}>
          <p className={ui.label}>{r.label}</p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {r.choices.map((c) => (
              <button
                type="button"
                key={String(c.value)}
                className={ui.chip(options[r.key] === c.value)}
                disabled={disabled}
                aria-pressed={options[r.key] === c.value}
                onClick={() => onChange({ [r.key]: c.value })}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
      ))}
      <p className="text-xs text-muted">Bots take any seats people don&apos;t.</p>
    </div>
  );
}

function rulesSummary(o: Options) {
  return [
    o.mode === "mokshapat" ? "Mokshapat board" : "Classic board",
    o.finish === "exact"
      ? "exact roll to finish"
      : o.finish === "bounce"
        ? "bounce back from 100"
        : "any roll finishes",
    o.sixAgain ? "a 6 rolls again" : "no extra roll on 6",
    o.enterOn === "six" ? "need a 6 to start" : "start on any roll",
  ].join(" · ");
}

// ---- before playing --------------------------------------------------------

function Entry({
  busy,
  error,
  onEnter,
}: {
  busy: boolean;
  error: string | null;
  onEnter: (req: JoinRequest, name: string, rules: Options) => void;
}) {
  const [rules, setRules] = useState<Options>(DEFAULT_OPTIONS);

  useEffect(() => {
    let saved: unknown = null;
    try {
      saved = JSON.parse(localStorage.getItem(RULES_KEY) ?? "null");
    } catch {
      saved = null;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading browser-only storage once
    if (saved) setRules(cleanOptions(saved));
  }, []);

  const changeRules = (next: Partial<Options>) => {
    const merged = cleanOptions({ ...rules, ...next });
    setRules(merged);
    localStorage.setItem(RULES_KEY, JSON.stringify(merged));
  };

  const bots = rules.players - 1;
  return (
    <div className="space-y-4">
      <PlayModes
        busy={busy}
        error={error}
        onEnter={(req, name) => onEnter(req, name, rules)}
        soloText={`You against ${bots} ${bots === 1 ? "bot" : "bots"}, with your house rules below. Works offline too.`}
        friendsOptions={
          <p className="text-sm text-muted">
            New rooms use your house rules below; you can change them in the room.
          </p>
        }
        quickText={`Play with whoever is online, standard rules. If nobody joins within ${Math.round(
          QUICK_PLAY_WAIT_MS / 1000,
        )} seconds, bots fill the empty seats.`}
      />
      <div className="mx-auto grid max-w-5xl gap-4 md:grid-cols-[1.3fr_1fr]">
        <div className={ui.panel}>
          <h2 className="mb-3 font-heading text-lg font-semibold">House rules</h2>
          <RulesPicker options={rules} onChange={changeRules} />
        </div>
        <div className={ui.panel}>
          <BoardPreview mode={rules.mode} />
        </div>
        <HowToPlay />
        <About />
      </div>
    </div>
  );
}

function HowToPlay() {
  return (
    <div className={`${ui.panel} text-sm text-muted`}>
      <h2 className="mb-2 font-heading text-base font-semibold text-fg">How to play</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>
          Take turns rolling one die and moving your token that many squares, from 1 up to 100.
        </li>
        <li>
          Land at the foot of a ladder and climb it. Land on a snake&apos;s head and slide down to
          its tail.
        </li>
        <li>
          On the Mokshapat board, ladders are virtues like kindness and truth, and snakes are vices
          like anger and greed.
        </li>
        <li>
          First to the last square wins. The house rules say whether you need the exact number to
          get there.
        </li>
        <li>If you don&apos;t roll in time, the die is rolled for you.</li>
      </ul>
    </div>
  );
}

function About() {
  return (
    <div className={`${ui.panel} text-sm text-muted`}>
      <h2 className="mb-2 font-heading text-base font-semibold text-fg">
        Where the game comes from
      </h2>
      <p>
        Snakes and ladders began in India as a game about good and bad deeds, known by names like
        Moksha Patam, Mokshapat and Gyan Chaupar. Hindu, Jain and Sufi versions are known, and
        painted boards a few centuries old survive. Ladders stood for virtues and snakes for vices,
        and the old boards had more snakes than ladders, because the good path is the harder one.
        The game reached Britain in the 1890s and became the children&apos;s game most people know.
      </p>
      <p className="mt-2">
        Our Mokshapat board is drawn fresh for Khelghar. Its layout and its virtues and vices are
        our own, not a copy of a historic board.
      </p>
    </div>
  );
}

function BoardPreview({ mode }: { mode: Options["mode"] }) {
  const board = BOARDS[mode];
  const ladders = board.jumps.filter((j) => j.kind === "ladder");
  const snakes = board.jumps.filter((j) => j.kind === "snake");
  return (
    <div className="space-y-2 text-sm">
      <p className={ui.label}>
        {board.name} board: {ladders.length} ladders, {snakes.length} snakes
      </p>
      {mode === "mokshapat" ? (
        <div className="flex flex-wrap gap-1.5">
          {ladders.map((j) => (
            <QualityChip key={j.from} kind="ladder" en={j.quality!.en} dev={j.quality!.dev} />
          ))}
          {snakes.map((j) => (
            <QualityChip key={j.from} kind="snake" en={j.quality!.en} dev={j.quality!.dev} />
          ))}
        </div>
      ) : (
        <p className="text-muted">Plain snakes and ladders, no labels.</p>
      )}
    </div>
  );
}

function QualityChip({ kind, en, dev }: { kind: "ladder" | "snake"; en: string; dev: string }) {
  const { theme } = useTheme();
  const look = mpLook(theme);
  return (
    <span
      className="rounded-[4px] px-2.5 py-0.5 text-xs font-semibold"
      style={{
        background: css(kind === "ladder" ? look.virtueCell : look.viceCell),
        color: css(look.text),
      }}
      title={kind === "ladder" ? "Virtue: a ladder" : "Vice: a snake"}
    >
      {kind === "ladder" ? "↑" : "↓"} {en} <span lang="ne">{dev}</span>
    </span>
  );
}

function Lobby({ table, send, local }: { table: TableView; send: Send; local: boolean }) {
  const me = table.mySeat === null ? null : table.seats[table.mySeat];
  const isHost = !!me?.isHost;
  const [copied, setCopied] = useState(false);
  const link =
    typeof window === "undefined" ? "" : `${window.location.origin}/mokshapat?room=${table.code}`;
  const copy = () => {
    void navigator.clipboard?.writeText(link).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  const people = table.seats.filter((s) => s?.kind === "human").length;

  return (
    <div className={`${ui.panel} space-y-5`}>
      {!local && (
        <div className="text-center">
          <p className={ui.label}>Room code</p>
          <p className="mt-1 font-mono text-5xl font-bold tracking-[0.3em]">{table.code}</p>
          <button className={`${ui.quietButton} mt-3`} onClick={copy}>
            {copied ? "Link copied" : "Copy invite link"}
          </button>
        </div>
      )}
      {table.quick ? (
        <p className="text-center text-sm text-muted">
          Standard rules: {rulesSummary(table.options)}
        </p>
      ) : (
        <RulesPicker
          options={table.options}
          disabled={!isHost}
          onChange={(next) => send("setOptions", { options: next })}
        />
      )}
      {isHost ? (
        <button className={`${ui.button} w-full`} onClick={() => send("start", {})}>
          Start{people < table.options.players ? " (bots fill empty seats)" : ""}
        </button>
      ) : (
        <p className="text-center text-sm text-muted">Waiting for the host to start…</p>
      )}
    </div>
  );
}

// ---- playing ---------------------------------------------------------------

function moveText(game: GameState, move: Move): string {
  const name = game.players[move.player].name;
  const mokshapat = game.options.mode === "mokshapat";
  const goal = mokshapat ? "Moksha" : "100";
  let text = `${name} rolled ${move.roll}.`;
  if (move.tooManySixes) return `${name} rolled a 6 again, one too many in a row. The turn passes.`;
  if (move.blocked === "needSix") text += " A 6 is needed to start.";
  else if (move.blocked === "overshoot")
    text += ` Needs exactly ${LAST - move.from} to reach ${goal}.`;
  else if (move.jump) {
    const q = move.jump.quality;
    const up = move.jump.kind === "ladder";
    if (q) text += ` ${q.en} (${q.dev}, ${q.ne}): ${q.line} ${up ? "Up" : "Down"} to ${move.to}.`;
    else text += ` ${up ? "A ladder, up" : "A snake, down"} to ${move.to}.`;
  } else if (move.path.length) {
    text += ` Moved to ${move.to}${move.bounced ? " after bouncing back from 100" : ""}.`;
  }
  if (move.won) text = `${name} rolled ${move.roll} and reached ${goal}!`;
  else if (move.again) text += " Rolls again.";
  return text;
}

function Play({ table, game, send }: { table: TableView; game: GameState; send: Send }) {
  const { theme, soundOn } = useTheme();
  const look = useMemo(() => mpLook(theme), [theme]);
  const mySeat = table.mySeat;
  const now = useNow(true);
  const moving = table.movingUntil !== null && now < table.movingUntil;
  const myTurn = game.phase === "playing" && mySeat === game.turn && !moving;
  const move = game.lastMove;
  const [shownKey, setShownKey] = useState(0);
  const settled = !moving || shownKey === game.rolls;

  const sound = useCallback(
    (kind: keyof Theme["sounds"], volume = 1) => {
      if (soundOn) playSound(theme.sounds[kind], volume);
    },
    [soundOn, theme],
  );

  // Space or Enter rolls when it's your turn.
  useEffect(() => {
    if (!myTurn) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
      if (e.code === "Space" || e.code === "Enter") {
        e.preventDefault();
        send("roll", {});
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [myTurn, send]);

  const secondsLeft = table.deadline ? Math.max(0, Math.ceil((table.deadline - now) / 1000)) : null;
  const turnName = game.players[game.turn]?.name;

  return (
    <div className="space-y-3">
      <BoardCanvas table={table} game={game} onShown={setShownKey} sound={sound} />
      <div className={`${ui.panel} flex flex-wrap items-center gap-4`}>
        <Die
          value={move?.roll ?? null}
          rollKey={game.rolls}
          color={look.tokens[move?.player ?? 0]}
        />
        <div className="min-w-0 flex-1">
          {game.phase === "finished" && settled ? (
            <p className="font-semibold">{move ? moveText(game, move) : ""}</p>
          ) : (
            <>
              <p className="text-sm text-muted" aria-live="polite">
                {move && settled
                  ? moveText(game, move)
                  : move
                    ? `${game.players[move.player].name} rolled ${move.roll}…`
                    : "Roll to begin."}
              </p>
              <p className="mt-1 font-semibold">
                {myTurn ? "Your turn." : game.phase === "playing" ? `${turnName}'s turn.` : ""}
                {myTurn && secondsLeft !== null && secondsLeft <= 10 && (
                  <span className="ml-2 text-sm font-normal text-muted">
                    Rolls for you in {secondsLeft} s
                  </span>
                )}
              </p>
            </>
          )}
        </div>
        {game.phase === "playing" && (
          <button
            className={`${ui.button} min-w-32`}
            disabled={!myTurn}
            onClick={() => send("roll", {})}
          >
            Roll
          </button>
        )}
      </div>
      {game.phase === "finished" && settled && <Finished table={table} game={game} send={send} />}
    </div>
  );
}

function BoardCanvas({
  table,
  game,
  onShown,
  sound,
}: {
  table: TableView;
  game: GameState;
  onShown: (key: number) => void;
  sound: (kind: keyof Theme["sounds"], volume?: number) => void;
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

  const rolls = game.rolls;
  const won = game.phase === "finished";
  useEffect(() => {
    viewRef.current?.setCallbacks({
      onStep: () => sound("move", 0.25),
      onJump: (kind) => sound(kind === "ladder" ? "place" : "capture", 0.8),
      onDone: () => {
        onShown(rolls);
        if (won) sound("win");
      },
    });
  }, [sound, onShown, rolls, won, ready]);

  const positions = game.players.map((p) => p.pos);
  const posKey = positions.join(",");
  useEffect(() => {
    const view = viewRef.current;
    if (!ready || !view) return;
    view.setBoard(BOARDS[game.options.mode]);
    const live = table.movingUntil !== null && Date.now() < table.movingUntil;
    view.sync(
      posKey.split(",").map(Number),
      game.phase === "playing" ? game.turn : null,
      rolls,
      game.lastMove,
      TIMING,
      live,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- posKey stands in for positions
  }, [ready, posKey, rolls, game.turn, game.phase, game.options.mode, table.movingUntil]);

  return (
    <div className="mx-auto aspect-square w-full max-w-[min(100%,78vh)]">
      <div ref={hostRef} className="h-full w-full" aria-label="Mokshapat board" role="img" />
    </div>
  );
}

const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]],
  2: [
    [0, 0],
    [2, 2],
  ],
  3: [
    [0, 0],
    [1, 1],
    [2, 2],
  ],
  4: [
    [0, 0],
    [0, 2],
    [2, 0],
    [2, 2],
  ],
  5: [
    [0, 0],
    [0, 2],
    [1, 1],
    [2, 0],
    [2, 2],
  ],
  6: [
    [0, 0],
    [0, 2],
    [1, 0],
    [1, 2],
    [2, 0],
    [2, 2],
  ],
};

function Die({ value, rollKey, color }: { value: number | null; rollKey: number; color: number }) {
  const [tumble, setTumble] = useState<number | null>(null);
  const firstKey = useRef(rollKey);
  useEffect(() => {
    if (rollKey === firstKey.current || value === null) return;
    let n = 0;
    setTumble(1 + Math.floor(Math.random() * 6));
    const id = setInterval(() => {
      n++;
      setTumble(1 + Math.floor(Math.random() * 6));
      if (n * 90 >= TIMING.die - 90) {
        clearInterval(id);
        setTumble(null);
      }
    }, 90);
    return () => clearInterval(id);
  }, [rollKey, value]);
  const shown = tumble ?? value;
  return (
    <div
      className={`grid h-16 w-16 shrink-0 grid-cols-3 grid-rows-3 gap-0.5 rounded-[5px] bg-bg p-2 shadow-md ring-2 transition-transform ${
        tumble ? "rotate-12 scale-95" : ""
      }`}
      style={{ ["--tw-ring-color" as string]: css(color) }}
      aria-label={shown ? `Die shows ${shown}` : "Die"}
      role="img"
    >
      {Array.from({ length: 9 }, (_, i) => {
        const r = Math.floor(i / 3);
        const c = i % 3;
        const on = shown !== null && PIPS[shown].some(([pr, pc]) => pr === r && pc === c);
        return (
          <span key={i} className="flex items-center justify-center">
            {on && <span className="h-2.5 w-2.5 rounded-full bg-fg" />}
          </span>
        );
      })}
    </div>
  );
}

function Finished({ table, game, send }: { table: TableView; game: GameState; send: Send }) {
  const { theme } = useTheme();
  const look = mpLook(theme);
  const me = table.mySeat === null ? null : table.seats[table.mySeat];
  const board = BOARDS[game.options.mode];
  const name = (id: string) => board.jumps.find((j) => j.quality?.id === id)?.quality?.en ?? id;
  const rows = standings(game);
  return (
    <div className={`${ui.panel} space-y-3`}>
      <h2 className="font-heading text-xl font-semibold">
        {rows[0].name} {game.options.mode === "mokshapat" ? "reached Moksha" : "won"}!
      </h2>
      <ol className="space-y-2">
        {rows.map((s) => {
          const seat = Number(s.playerId);
          return (
            <li key={s.playerId} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="w-5 font-bold">{s.place}.</span>
              <span
                className="h-3 w-3 rounded-full"
                style={{ background: css(look.tokens[seat]) }}
              />
              <span className="font-semibold">{s.name}</span>
              <span className="text-muted">square {s.pos}</span>
              {game.options.mode === "mokshapat" && (
                <span className="text-xs text-muted">
                  {s.virtues.length ? `Virtues: ${s.virtues.map(name).join(", ")}.` : "No ladders."}{" "}
                  {s.vices.length ? `Vices: ${s.vices.map(name).join(", ")}.` : "No snakes!"}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {me?.isHost ? (
        <button className={ui.button} onClick={() => send("playAgain", {})}>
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
  const { theme } = useTheme();
  const look = mpLook(theme);
  const game = table.game;
  return (
    <div className={`${ui.panel} space-y-2`}>
      <p className={ui.label}>Players</p>
      {table.seats.map((s, i) => {
        if (!s) {
          if (game || (table.stage === "lobby" && i >= table.options.players)) return null;
          return (
            <div key={i} className="flex items-center gap-2 text-sm text-muted">
              <span
                className="h-4 w-4 rounded-full opacity-40"
                style={{ background: css(look.tokens[i]) }}
              />
              Empty seat
            </div>
          );
        }
        const p = game?.players[i];
        const turn = game?.phase === "playing" && game.turn === i;
        return (
          <div
            key={i}
            className={`flex items-center gap-2 rounded-[5px] px-2 py-1.5 text-sm ${turn ? "bg-surface-2 ring-1 ring-accent" : ""}`}
          >
            <span
              className="h-4 w-4 shrink-0 rounded-full ring-2 ring-line"
              style={{ background: css(look.tokens[i]) }}
              title={TOKEN_NAMES[i]}
            />
            <span className="min-w-0 flex-1 truncate font-semibold">
              {s.name}
              {s.isYou && <span className="font-normal text-muted"> (you)</span>}
              {s.isHost && <span className="font-normal text-muted"> · host</span>}
              {s.kind === "bot" && <span className="font-normal text-muted"> · bot</span>}
              {!s.connected && <span className="font-normal text-danger"> · away</span>}
            </span>
            {p && <span className="text-muted tabular-nums">{p.pos === 0 ? "start" : p.pos}</span>}
          </div>
        );
      })}
      {game && <p className="pt-1 text-xs text-muted">{rulesSummary(game.options)}</p>}
    </div>
  );
}

function Notes({ lines }: { lines: ChatLine[] }) {
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [lines]);
  return (
    <div className={`${ui.panel} space-y-2`}>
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
