"use client";

import {
  BOARD_H,
  BOARD_W,
  BRUSH_SIZES,
  CHAT_MAX,
  type ChatLine,
  type ClientMessages,
  cleanName,
  DEFAULT_ROUNDS,
  DEFAULT_TURN_SECONDS,
  type GameView,
  MAX_PLAYERS,
  MIN_PLAYERS,
  NAME_MAX,
  ROUND_CHOICES,
  type RoomView,
  type RoundChoice,
  SCORING,
  TURN_SECONDS_CHOICES,
  type TurnSecondsChoice,
} from "@khelghar/draw-guess";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { StageFit, StageSplit, useGameStage } from "@/components/game-stage";
import { TableTalk } from "@/components/talk/table-talk";
import { ArtPic } from "@/lib/art/pic";
import { Board } from "./board";
import { PEN_COLORS, ui } from "./look";
import { useDrawGuessRoom, type Whisper } from "./use-draw-guess-room";

/** Painted paint pots (lib/art) for the pen colours that have one. */
const POT_FOR: Record<string, string> = {
  Red: "pot-red",
  Orange: "pot-orange",
  Yellow: "pot-yellow",
  Green: "pot-green",
  Blue: "pot-blue",
  Eraser: "eraser",
};

const NAME_KEY = "khelghar:name";
const CODE_LENGTH = 4;
const normalizeCode = (s: string) =>
  s
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, CODE_LENGTH);

type Room = ReturnType<typeof useDrawGuessRoom>;
type Send = <K extends keyof ClientMessages>(type: K, payload: ClientMessages[K]) => void;

export function DrawGuessGame() {
  const room = useDrawGuessRoom();
  const { conn, view } = room;
  const { notice, clearNotice } = room;

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(clearNotice, 3000);
    return () => clearTimeout(t);
  }, [notice, clearNotice]);

  if (conn.status === "in-room" && view) {
    const banners = (
      <>
        {conn.dropped && <p className={ui.notice}>Connection lost. Getting your place back…</p>}
        {notice && <p className={ui.error}>{notice}</p>}
      </>
    );
    const voice = (
      /* Guessing happens in the game's own chat; this adds voice. */
      <TableTalk lines={[]} chat={false} voice={room.voice} onReport={room.report} />
    );
    if (view.stage === "lobby" || !view.game) {
      return (
        <StageSplit
          asideWidth="20rem"
          top={conn.dropped || notice ? banners : undefined}
          aside={
            <>
              {voice}
              <Chat room={room} placeholder="Say hello" />
              <button className={`${ui.quietButton} w-full`} onClick={room.leave}>
                Leave the room
              </button>
            </>
          }
        >
          <Lobby view={view} send={room.send} />
        </StageSplit>
      );
    }
    return (
      <Play
        room={room}
        view={view}
        game={view.game}
        voice={voice}
        banners={conn.dropped || notice ? banners : undefined}
      />
    );
  }

  return (
    <Entry
      busy={conn.status === "connecting"}
      error={conn.status === "error" ? conn.message : null}
      onCreate={room.create}
      onJoin={room.join}
    />
  );
}

// ---- before joining -----------------------------------------------------

function Entry({
  busy,
  error,
  onCreate,
  onJoin,
}: {
  busy: boolean;
  error: string | null;
  onCreate: (name: string, rounds: RoundChoice, turnSeconds: TurnSecondsChoice) => void;
  onJoin: (name: string, code: string) => void;
}) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [rounds, setRounds] = useState<RoundChoice>(DEFAULT_ROUNDS);
  const [secs, setSecs] = useState<TurnSecondsChoice>(DEFAULT_TURN_SECONDS);

  // Remembered name, and a code from a shared link (?room=ABCD).
  useEffect(() => {
    const saved = localStorage.getItem(NAME_KEY);
    const fromLink = new URLSearchParams(window.location.search).get("room");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading browser-only storage once
    if (saved) setName(saved);
    if (fromLink) setCode(normalizeCode(fromLink));
  }, []);

  const clean = cleanName(name);
  const remember = () => localStorage.setItem(NAME_KEY, clean);

  const create = (e: FormEvent) => {
    e.preventDefault();
    if (!clean) return;
    remember();
    onCreate(clean, rounds, secs);
  };
  const join = (e: FormEvent) => {
    e.preventDefault();
    if (!clean || code.length !== CODE_LENGTH) return;
    remember();
    onJoin(clean, code);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className={ui.panel}>
        <label className={ui.label} htmlFor="dg-name">
          Your name
        </label>
        <input
          id="dg-name"
          className={`${ui.input} mt-2 text-lg`}
          placeholder="What should friends call you?"
          maxLength={NAME_MAX}
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="nickname"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <form className={`${ui.panel} flex flex-col gap-4`} onSubmit={create}>
          <div>
            <h2 className="font-heading text-lg font-semibold">Make a room</h2>
            <p className="text-sm text-muted">
              You get a code to share. {MIN_PLAYERS} to {MAX_PLAYERS} friends can play.
            </p>
          </div>
          <Choices label="Rounds" options={ROUND_CHOICES} value={rounds} onPick={setRounds} />
          <Choices
            label="Seconds to draw"
            options={TURN_SECONDS_CHOICES}
            value={secs}
            onPick={setSecs}
          />
          <button className={`${ui.button} mt-auto`} disabled={busy || !clean}>
            Make a room
          </button>
        </form>

        <form className={`${ui.panel} flex flex-col gap-4`} onSubmit={join}>
          <div>
            <h2 className="font-heading text-lg font-semibold">Join a friend</h2>
            <p className="text-sm text-muted">Type the 4-letter code they sent you.</p>
          </div>
          <input
            aria-label="Room code"
            className={`${ui.input} text-center font-mono text-3xl tracking-[0.5em] uppercase`}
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

function Choices<T extends number>({
  label,
  options,
  value,
  onPick,
  disabled,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onPick: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <div>
      <p className={ui.label}>{label}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((n) => (
          <button
            type="button"
            key={n}
            className={ui.chip(value === n)}
            onClick={() => onPick(n)}
            disabled={disabled}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

function HowToPlay() {
  return (
    <details className={`${ui.panel} text-sm text-fg`}>
      <summary className="cursor-pointer font-semibold text-fg">How to play</summary>
      <ul className="mt-3 list-disc space-y-1.5 pl-5">
        <li>Players take turns to draw. Everyone draws once each round.</li>
        <li>
          The drawer gets a word from Nepal: food, places, festivals, everyday things. No letters or
          numbers in the drawing!
        </li>
        <li>
          Everyone else types guesses in the chat. English or Nepali both count, so “Kera” and
          “banana” are both right.
        </li>
        <li>
          A right guess scores up to {SCORING.guessMax} points: the sooner, the more. The drawer
          gets {SCORING.drawerPerGuess} for each player who guesses it.
        </li>
        <li>Letters of the word show up as hints when time runs low. Highest total wins.</li>
      </ul>
    </details>
  );
}

// ---- lobby ---------------------------------------------------------------

function Lobby({ view, send }: { view: RoomView; send: Send }) {
  const me = view.people.find((p) => p.isYou);
  const isHost = !!me?.isHost;
  const here = view.people.filter((p) => p.connected).length;
  const [copied, setCopied] = useState(false);

  const copyLink = async () => {
    const link = `${window.location.origin}${window.location.pathname}?room=${view.code}`;
    try {
      if (navigator.share) await navigator.share({ title: "Draw and guess", url: link });
      else await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Share sheet closed: nothing to do.
    }
  };

  return (
    <div className="space-y-4">
      <div className={`${ui.panel} flex flex-wrap items-center justify-between gap-4`}>
        <div>
          <p className={ui.label}>Room code</p>
          <p className="font-mono text-5xl font-bold tracking-[0.3em] text-accent">{view.code}</p>
        </div>
        <button className={ui.quietButton} onClick={copyLink}>
          {copied ? "Link copied" : "Share invite link"}
        </button>
      </div>

      <div className={ui.panel}>
        <p className={ui.label}>
          Players ({view.people.length} of {MAX_PLAYERS})
        </p>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {view.people.map((p) => (
            <li key={p.id} className="rounded-[5px] bg-surface-2 px-3 py-2">
              <span className="font-semibold">{p.name}</span>
              {p.isYou && <span className="ml-1 text-sm text-muted">(you)</span>}
              <span className="ml-2 text-xs text-muted">
                {p.isHost ? "Host" : "Ready"}
                {!p.connected && " · reconnecting…"}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className={`${ui.panel} flex flex-wrap items-end justify-between gap-4`}>
        <div className="flex flex-wrap gap-6">
          <Choices
            label="Rounds"
            options={ROUND_CHOICES}
            value={view.rounds}
            onPick={(rounds) => send("settings", { rounds })}
            disabled={!isHost}
          />
          <Choices
            label="Seconds to draw"
            options={TURN_SECONDS_CHOICES}
            value={view.turnSeconds}
            onPick={(turnSeconds) => send("settings", { turnSeconds })}
            disabled={!isHost}
          />
        </div>
        {isHost ? (
          <button
            className={ui.button}
            disabled={here < MIN_PLAYERS}
            onClick={() => send("start", {})}
          >
            {here < MIN_PLAYERS ? `Need ${MIN_PLAYERS - here} more to start` : "Start the game"}
          </button>
        ) : (
          <p className="text-sm text-muted">Waiting for the host to start…</p>
        )}
      </div>
    </div>
  );
}

// ---- playing ---------------------------------------------------------------

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

function Play({
  room,
  view,
  game,
  voice,
  banners,
}: {
  room: Room;
  view: RoomView;
  game: GameView;
  voice: ReactNode;
  banners?: ReactNode;
}) {
  const { full } = useGameStage();
  const turn = game.turn;
  const isDrawer = !!game.you?.isDrawer;
  const drawing = game.phase === "drawing";
  const now = useNow(game.phase !== "finished");
  const [color, setColor] = useState(1);
  const [size, setSize] = useState<number>(BRUSH_SIZES[1]);
  const isHost = !!view.people.find((p) => p.isYou)?.isHost;

  const secondsLeft = turn && drawing ? Math.max(0, Math.ceil((turn.endsAt - now) / 1000)) : 0;
  const drawerName = game.players.find((p) => p.id === turn?.drawerId)?.name ?? "Someone";

  return (
    <StageSplit
      asideWidth="20rem"
      top={banners}
      mainClassName={full ? "flex min-h-0 flex-1 flex-col gap-3" : "space-y-3"}
      aside={
        <>
          {voice}
          <Scores game={game} />
          <Chat
            room={room}
            placeholder={
              !drawing
                ? "Chat"
                : isDrawer
                  ? "Chat (no giving the word away!)"
                  : game.you?.hasGuessed
                    ? "You got it! Chat with others who did"
                    : "Type your guess"
            }
          />
          <WhisperToast whisper={room.whisper} />
          <button className={`${ui.quietButton} w-full`} onClick={room.leave}>
            Leave the room
          </button>
        </>
      }
    >
      <div className={`${ui.panel} flex flex-wrap items-center justify-between gap-3`}>
        <p className="text-sm text-muted">
          Round {game.round} of {game.rounds}
        </p>
        <WordLine game={game} />
        <p
          className={`min-w-14 text-right text-2xl font-bold ${
            drawing && secondsLeft <= 10 ? "text-danger" : "text-fg"
          }`}
          aria-label="Seconds left"
        >
          {drawing ? secondsLeft : "–"}
        </p>
      </div>

      <StageFit
        ratio={BOARD_W / BOARD_H}
        reserve="14rem"
        normalClassName="w-full"
        className="w-full"
      >
        <Board
          drawing={room.drawing}
          canDraw={isDrawer && drawing}
          color={color}
          size={size}
          onDraw={room.draw}
        >
          {game.phase === "turnEnd" && turn && <TurnResult game={game} />}
          {game.phase === "finished" && (
            <FinalScores game={game} isHost={isHost} onAgain={() => room.send("playAgain", {})} />
          )}
          {drawing && !isDrawer && room.drawing.strokes.length === 0 && (
            <p className="pointer-events-none absolute inset-0 grid place-items-center text-lg text-stone-500">
              {drawerName} is drawing…
            </p>
          )}
        </Board>
      </StageFit>

      {isDrawer && drawing && (
        <Tools
          color={color}
          size={size}
          onColor={setColor}
          onSize={setSize}
          onUndo={() => room.draw({ t: "undo" })}
          onClear={() => room.draw({ t: "clear" })}
        />
      )}
    </StageSplit>
  );
}

function WordLine({ game }: { game: GameView }) {
  const turn = game.turn;
  if (!turn) return null;
  if (game.phase === "drawing" && game.you?.isDrawer) {
    return (
      <p className="text-center">
        <span className="text-sm text-muted">Draw: </span>
        <span className="font-heading text-2xl font-bold text-accent">{turn.word}</span>
        {turn.also.length > 0 && (
          <span className="ml-2 text-xs text-muted">({turn.also.join(", ")})</span>
        )}
      </p>
    );
  }
  if (game.phase === "drawing" && turn.word) {
    return (
      <p className="text-center">
        <span className="text-sm text-muted">You got it: </span>
        <span className="font-heading text-2xl font-bold text-accent">{turn.word}</span>
      </p>
    );
  }
  const letters = turn.mask.replace(/[^_\p{L}\p{N}]/gu, "").length;
  return (
    <p className="text-center" aria-label={`Word with ${letters} letters`}>
      <span className="font-mono text-2xl font-bold tracking-[0.35em] whitespace-pre">
        {turn.mask}
      </span>
      <span className="ml-2 text-xs text-muted">{letters} letters</span>
    </p>
  );
}

function Tools({
  color,
  size,
  onColor,
  onSize,
  onUndo,
  onClear,
}: {
  color: number;
  size: number;
  onColor: (c: number) => void;
  onSize: (s: number) => void;
  onUndo: () => void;
  onClear: () => void;
}) {
  return (
    <div className={`${ui.panel} flex flex-wrap items-center gap-4`}>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Pen colour">
        {PEN_COLORS.map((c, i) => (
          <button
            key={c.name}
            role="radio"
            aria-checked={color === i}
            aria-label={c.name}
            title={c.name}
            onClick={() => onColor(i)}
            className={`grid h-8 w-8 place-items-center rounded-full ring-2 transition ${
              color === i ? "ring-accent" : "ring-line"
            }`}
            style={{ background: c.css }}
          >
            {POT_FOR[c.name] ? (
              <ArtPic game="draw-guess" name={POT_FOR[c.name]} size={28} />
            ) : (
              i === 0 && <span className="text-xs text-stone-700">⌫</span>
            )}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Pen size">
        {BRUSH_SIZES.map((s) => (
          <button
            key={s}
            role="radio"
            aria-checked={size === s}
            aria-label={`Size ${s}`}
            onClick={() => onSize(s)}
            className={`grid h-9 w-9 place-items-center rounded-full bg-surface-2 ring-2 ${
              size === s ? "ring-accent" : "ring-transparent"
            }`}
          >
            <span
              className="rounded-full bg-fg"
              style={{ width: 4 + s / 2.5, height: 4 + s / 2.5 }}
            />
          </button>
        ))}
      </div>
      <div className="ml-auto flex gap-2">
        <button className={ui.quietButton} onClick={onUndo}>
          Undo
        </button>
        <button className={ui.quietButton} onClick={onClear}>
          Clear
        </button>
      </div>
    </div>
  );
}

function TurnResult({ game }: { game: GameView }) {
  const turn = game.turn!;
  const drawer = game.players.find((p) => p.id === turn.drawerId);
  const why =
    game.endReason === "allGuessed"
      ? "Everyone got it!"
      : game.endReason === "drawerLeft"
        ? "The drawer left."
        : "Time's up!";
  return (
    <div className="absolute inset-0 grid place-items-center bg-bg/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-md bg-surface p-5 text-center ring-1 ring-line">
        <p className="text-sm text-muted">{why} The word was</p>
        <p className="font-heading text-3xl font-bold text-accent">{turn.word}</p>
        <ul className="mt-4 space-y-1 text-left text-sm">
          {turn.guessed.map((g) => (
            <li key={g.playerId} className="flex justify-between">
              <span>{game.players.find((p) => p.id === g.playerId)?.name ?? "Someone"}</span>
              <span className="font-semibold">+{g.points}</span>
            </li>
          ))}
          {drawer && (
            <li className="flex justify-between text-muted">
              <span>{drawer.name} (drawer)</span>
              <span className="font-semibold">+{turn.drawerPoints}</span>
            </li>
          )}
          {turn.guessed.length === 0 && (
            <li className="text-center text-muted">Nobody guessed it.</li>
          )}
        </ul>
      </div>
    </div>
  );
}

function FinalScores({
  game,
  isHost,
  onAgain,
}: {
  game: GameView;
  isHost: boolean;
  onAgain: () => void;
}) {
  const sorted = [...game.players].sort((a, b) => b.score - a.score);
  const top = sorted[0]?.score ?? 0;
  return (
    <div className="absolute inset-0 grid place-items-center bg-bg/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-md bg-surface p-5 text-center ring-1 ring-line">
        <p className="font-heading text-2xl font-bold">Game over</p>
        <ol className="mt-4 space-y-1.5 text-left">
          {sorted.map((p) => (
            <li key={p.id} className="flex justify-between">
              <span className={p.score === top ? "font-bold text-accent" : ""}>
                {p.score === top ? "Leading · " : ""}
                {p.name}
              </span>
              <span className="font-semibold">{p.score}</span>
            </li>
          ))}
        </ol>
        {isHost ? (
          <button className={`${ui.button} mt-5`} onClick={onAgain}>
            Back to the lobby
          </button>
        ) : (
          <p className="mt-5 text-sm text-muted">The host can start another game.</p>
        )}
      </div>
    </div>
  );
}

function Scores({ game }: { game: GameView }) {
  const turn = game.turn;
  return (
    <div className={ui.panel}>
      <p className={ui.label}>Scores</p>
      <ul className="mt-2 space-y-1">
        {[...game.players]
          .sort((a, b) => b.score - a.score)
          .map((p) => {
            const isDrawer = turn?.drawerId === p.id && game.phase === "drawing";
            const guessed = turn?.guessed.some((g) => g.playerId === p.id);
            return (
              <li
                key={p.id}
                className={`flex items-center justify-between rounded-lg px-2 py-1 ${
                  guessed ? "bg-accent/15" : ""
                }`}
              >
                <span className="truncate">
                  {isDrawer && <span className="text-accent">drawing · </span>}
                  {guessed && <span title="Guessed it">✓ </span>}
                  {p.name}
                </span>
                <span className="font-semibold">{p.score}</span>
              </li>
            );
          })}
      </ul>
    </div>
  );
}

function Chat({ room, placeholder }: { room: Room; placeholder: string }) {
  const [text, setText] = useState("");
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [room.chat.length]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    room.send("chat", { text: t });
    setText("");
  };

  return (
    <div className={`${ui.panel} flex h-80 flex-col`}>
      <ul ref={listRef} className="flex-1 space-y-1 overflow-y-auto text-sm" aria-live="polite">
        {room.chat.map((l) => (
          <ChatRow key={l.id} line={l} />
        ))}
      </ul>
      <form onSubmit={submit} className="mt-3">
        <input
          className={ui.input}
          placeholder={placeholder}
          maxLength={CHAT_MAX}
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Chat or guess"
          autoComplete="off"
        />
      </form>
    </div>
  );
}

function ChatRow({ line }: { line: ChatLine }) {
  if (line.kind === "note") return <li className="text-muted italic">{line.text}</li>;
  if (line.kind === "correct") return <li className="font-semibold text-accent">{line.text}</li>;
  return (
    <li className={line.kind === "solved" ? "rounded bg-accent/10 px-1" : ""}>
      <span className="font-semibold">{line.name}:</span> {line.text}
    </li>
  );
}

function WhisperToast({ whisper }: { whisper: Whisper | null }) {
  const [shown, setShown] = useState<Whisper | null>(null);
  useEffect(() => {
    if (!whisper) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- show each new whisper for a moment
    setShown(whisper);
    const t = setTimeout(() => setShown(null), 3000);
    return () => clearTimeout(t);
  }, [whisper]);
  if (!shown) return null;
  const tone =
    shown.tone === "good"
      ? "bg-accent text-accent-fg"
      : shown.tone === "close"
        ? "bg-surface-2 text-fg ring-1 ring-accent"
        : "bg-danger/15 text-danger ring-1 ring-danger/40";
  return (
    <p role="status" className={`rounded-[5px] px-4 py-2 text-sm font-semibold ${tone}`}>
      {shown.text}
    </p>
  );
}
