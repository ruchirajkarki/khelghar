"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  CHAT_MAX,
  CODE_LENGTH,
  DEFAULT_ROUNDS,
  NAME_MAX,
  POINTS,
  ROUND_CHOICES,
  cleanName,
  normalizeCode,
  standings,
  winners,
  type ChatLine,
  type ClientMessages,
  type PlayerView,
  type RoundChoice,
  type TableView,
} from "@khelghar/rmcs";
import { ROLE_LOOK, ui } from "./look";
import styles from "./rmcs.module.css";
import { useRmcsRoom } from "./use-rmcs-room";

const NAME_KEY = "khelghar:name";

export function RmcsGame() {
  const room = useRmcsRoom();
  const { conn, table } = room;

  useEffect(() => {
    if (!room.notice) return;
    const t = setTimeout(room.clearNotice, 3000);
    return () => clearTimeout(t);
  }, [room.notice, room.clearNotice]);

  if (conn.status === "in-room" && table) {
    return (
      <div className="space-y-4">
        {conn.dropped && (
          <p className={ui.notice}>
            Connection lost. Getting your seat back…
          </p>
        )}
        {room.notice && (
          <p className={ui.error}>
            {room.notice}
          </p>
        )}
        <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
          <div className="space-y-4">
            {table.stage === "lobby" ? (
              <Lobby table={table} send={room.send} />
            ) : (
              <Play table={table} send={room.send} />
            )}
          </div>
          <div className="space-y-4">
            <Chat lines={room.chat} table={table} send={room.send} />
            <button className={`${ui.quietButton} w-full`} onClick={room.leave}>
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
      onCreate={room.create}
      onJoin={room.join}
    />
  );
}

type Send = <K extends keyof ClientMessages>(type: K, payload: ClientMessages[K]) => void;

// ---- before joining -----------------------------------------------------

function Entry({
  busy,
  error,
  onCreate,
  onJoin,
}: {
  busy: boolean;
  error: string | null;
  onCreate: (name: string, rounds: RoundChoice) => void;
  onJoin: (name: string, code: string) => void;
}) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [rounds, setRounds] = useState<RoundChoice>(DEFAULT_ROUNDS);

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
    onCreate(clean, rounds);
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
        <label className={ui.label} htmlFor="rmcs-name">
          Your name
        </label>
        <input
          id="rmcs-name"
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
            <h2 className="font-heading text-lg font-semibold">Make a table</h2>
            <p className="text-sm text-muted">
              You get a code to share. Bots fill any empty seats.
            </p>
          </div>
          <div>
            <p className={ui.label}>Rounds</p>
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
          <button className={`${ui.button} mt-auto`} disabled={busy || !clean}>
            Make a table
          </button>
        </form>

        <form className={`${ui.panel} flex flex-col gap-4`} onSubmit={join}>
          <div>
            <h2 className="font-heading text-lg font-semibold">Join a friend</h2>
            <p className="text-sm text-muted">Type the 4-letter code they sent you.</p>
          </div>
          <input
            aria-label="Table code"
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
      {error && (
        <p className={`${ui.error} text-center`}>
          {error}
        </p>
      )}

      <HowToPlay />
    </div>
  );
}

function HowToPlay() {
  return (
    <details className={`${ui.panel} text-sm text-fg`}>
      <summary className="cursor-pointer font-semibold text-fg">How to play</summary>
      <ul className="mt-3 list-disc space-y-1.5 pl-5">
        <li>4 players. Each round everyone gets a secret chit: Raja, Mantri, Chor or Sipahi.</li>
        <li>The Raja shows their chit and calls: “Mantri, find the Chor!”</li>
        <li>The Mantri picks one of the other two players as the Chor. Bluff in the chat!</li>
        <li>
          Right guess: everyone keeps their points. Wrong guess: the Chor takes the Mantri’s
          points.
        </li>
        <li>
          Raja {POINTS.raja}, Mantri {POINTS.mantri}, Sipahi {POINTS.sipahi}, Chor {POINTS.chor}.
          Highest total after the last round wins.
        </li>
      </ul>
    </details>
  );
}

// ---- lobby ---------------------------------------------------------------

function Lobby({ table, send }: { table: TableView; send: Send }) {
  const me = table.mySeat !== null ? table.seats[table.mySeat] : null;
  const isHost = !!me?.isHost;
  const empty = table.seats.filter((s) => s === null).length;
  const [copied, setCopied] = useState(false);

  const copyLink = async () => {
    const link = `${window.location.origin}${window.location.pathname}?room=${table.code}`;
    try {
      if (navigator.share) await navigator.share({ title: "Raja Mantri Chor Sipahi", url: link });
      else await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Share sheet closed: nothing to do.
    }
  };

  return (
    <>
      <div className={`${ui.panel} flex flex-wrap items-center justify-between gap-4`}>
        <div>
          <p className={ui.label}>Table code</p>
          <p className="font-mono text-5xl font-bold tracking-[0.3em] text-accent">
            {table.code}
          </p>
        </div>
        <button className={ui.quietButton} onClick={copyLink}>
          {copied ? "Link copied" : "Share invite link"}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {table.seats.map((s, i) => (
          <div key={i} className={ui.seat(!!s?.isYou)}>
            {s ? (
              <>
                <p className="truncate text-lg font-semibold">
                  {s.name}
                  {s.isYou && <span className="ml-1 text-sm text-muted">(you)</span>}
                </p>
                <p className="text-xs text-muted">
                  {s.isHost ? "Host" : "Ready"}
                  {!s.connected && " · reconnecting…"}
                </p>
              </>
            ) : (
              <>
                <p className="text-lg font-semibold text-muted">Open seat</p>
                <p className="text-xs text-muted">A bot sits here if nobody joins</p>
              </>
            )}
          </div>
        ))}
      </div>

      <div className={`${ui.panel} space-y-4`}>
        <div>
          <p className={ui.label}>Rounds</p>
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
            {empty === 0
              ? "Start the game"
              : `Start with ${empty} bot${empty > 1 ? "s" : ""}`}
          </button>
        ) : (
          <p className="text-center text-sm text-muted">
            Waiting for the host to start…
          </p>
        )}
      </div>
    </>
  );
}

// ---- the game ------------------------------------------------------------

function useCountdown(deadline: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!deadline) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [deadline]);
  return deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null;
}

function Play({ table, send }: { table: TableView; send: Send }) {
  const g = table.game!;
  const secondsLeft = useCountdown(table.deadline);
  const name = (seat: number | null) => (seat === null ? "" : (table.seats[seat]?.name ?? ""));
  const me = table.mySeat;
  const isHost = me !== null && !!table.seats[me]?.isHost;
  const last = g.history.at(-1);

  if (g.phase === "finished") return <Final table={table} send={send} isHost={isHost} />;

  return (
    <>
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted">
          Round <span className="font-semibold text-fg">{g.round}</span> of {g.totalRounds}
        </p>
        {secondsLeft !== null && g.phase !== "result" && (
          <p className="text-sm tabular-nums text-muted">{secondsLeft}s</p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-[11rem_1fr]">
        <MyChit view={g} />
        <div className="grid grid-cols-2 gap-3">
          {table.seats.map((s, i) => (
            <SeatCard key={i} seat={i} table={table} view={g} />
          ))}
        </div>
      </div>

      <div className={`${ui.panel} min-h-28`}>
        {g.phase === "reveal" &&
          (g.rajaSeat === me ? (
            <div className="flex flex-col items-center gap-3 text-center">
              <p className="text-fg">You’re the Raja. Call your Mantri!</p>
              <button className={`${ui.button} text-lg`} onClick={() => send("call", {})}>
                “Mantri, find the Chor!”
              </button>
            </div>
          ) : (
            <p className="text-center text-fg">
              {ROLE_LOOK.raja.emoji} {name(g.rajaSeat)} is the Raja. Waiting for the call…
            </p>
          ))}

        {g.phase === "guess" &&
          (g.mantriSeat === me ? (
            <div className="space-y-3 text-center">
              <p className="text-fg">You’re the Mantri. Who is the Chor?</p>
              <div className="grid grid-cols-2 gap-3">
                {g.suspects!.map((s) => (
                  <button
                    key={s}
                    className={`${ui.button} py-4 text-lg`}
                    onClick={() => send("guess", { seat: s })}
                  >
                    {ROLE_LOOK.chor.emoji} {name(s)}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-center text-fg">
              {ROLE_LOOK.mantri.emoji} {name(g.mantriSeat)} is the Mantri and is choosing.{" "}
              {g.myRole === "chor" || g.myRole === "sipahi"
                ? "Keep a straight face and bluff in the chat!"
                : "Watch the chat for clues."}
            </p>
          ))}

        {g.phase === "result" && last && (
          <div className="space-y-3 text-center">
            <p className={`text-xl font-bold ${last.correct ? "text-accent" : "text-danger"}`}>
              {last.correct
                ? `${name(g.mantriSeat)} caught the Chor, ${name(last.accused)}!`
                : `Wrong! ${name(last.accused)} was the Sipahi. The Chor takes the Mantri’s points.`}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <p className="text-sm text-muted">
                {g.round < g.totalRounds ? "Next round" : "Final scores"} in {secondsLeft ?? 0}s
              </p>
              {isHost && (
                <button className={ui.quietButton} onClick={() => send("next", {})}>
                  {g.round < g.totalRounds ? "Deal now" : "See final scores"}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function MyChit({ view }: { view: PlayerView }) {
  if (!view.myRole) {
    return (
      <div className={`${ui.panel} flex aspect-[3/4] items-center justify-center text-muted`}>
        Watching
      </div>
    );
  }
  const look = ROLE_LOOK[view.myRole];
  return (
    <div
      key={`${view.round}`}
      className={`${styles.chit} flex aspect-[3/4] flex-col items-center justify-center rounded-2xl bg-gradient-to-br p-4 shadow-xl ring-2 ring-white/20 ${look.chit}`}
    >
      <p className="text-xs font-semibold uppercase tracking-widest opacity-70">Your chit</p>
      <p className="mt-2 text-6xl">{look.emoji}</p>
      <p className="mt-2 text-2xl font-black">{look.name}</p>
      <p className="text-sm font-semibold opacity-80">{POINTS[view.myRole]} pts</p>
    </div>
  );
}

function SeatCard({ seat, table, view }: { seat: number; table: TableView; view: PlayerView }) {
  const s = table.seats[seat];
  if (!s) return null;
  const known =
    view.revealed?.[seat] ??
    (seat === view.rajaSeat ? "raja" : seat === view.mantriSeat ? "mantri" : seat === view.mySeat ? view.myRole : null);
  const last = view.history.at(-1);
  const showPoints = view.phase === "result" && last?.round === view.round;
  const accused = view.phase === "result" && last?.accused === seat;
  const suspect = view.phase === "guess" && view.suspects?.includes(seat);
  return (
    <div className={ui.seat(s.isYou)}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold">
            {s.name}
            {s.isYou && <span className="ml-1 text-xs text-muted">(you)</span>}
          </p>
          <p className="text-xs text-muted">
            {s.kind === "bot" ? "Bot" : s.connected ? "Player" : "Reconnecting…"}
          </p>
        </div>
        {known ? (
          <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${ROLE_LOOK[known].tag}`}>
            {ROLE_LOOK[known].emoji} {ROLE_LOOK[known].name}
          </span>
        ) : suspect ? (
          <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-bold text-fg">
            ❓ Chor or Sipahi
          </span>
        ) : null}
      </div>
      <div className="mt-3 flex items-end justify-between">
        <p className="text-2xl font-bold tabular-nums">{view.scores[seat]}</p>
        {showPoints && (
          <p className="text-sm font-semibold text-accent">+{last!.points[seat]}</p>
        )}
      </div>
      {accused && (
        <p className="absolute -top-2 right-3 rounded-full bg-danger text-white px-2 text-xs font-bold">
          Accused
        </p>
      )}
    </div>
  );
}

function Final({ table, send, isHost }: { table: TableView; send: Send; isHost: boolean }) {
  const g = table.game!;
  const order = standings(g.scores);
  const best = new Set(winners(g.scores));
  const medals = ["🥇", "🥈", "🥉", ""];
  return (
    <div className={`${ui.panel} space-y-4 text-center`}>
      <p className="text-4xl">🏆</p>
      <h2 className="font-heading text-2xl font-bold">
        {[...best].map((s) => table.seats[s]?.name).join(" and ")}{" "}
        {best.size > 1 ? "win!" : "wins!"}
      </h2>
      <ol className="mx-auto max-w-sm space-y-2 text-left">
        {order.map((seat, i) => (
          <li
            key={seat}
            className={`flex items-center justify-between rounded-xl px-4 py-2 ${
              best.has(seat) ? "bg-accent/15 ring-1 ring-accent/50" : "bg-bg"
            }`}
          >
            <span>
              <span className="mr-2">{medals[i]}</span>
              {table.seats[seat]?.name}
              {table.seats[seat]?.isYou && <span className="ml-1 text-xs text-muted">(you)</span>}
            </span>
            <span className="font-bold tabular-nums">{g.scores[seat]}</span>
          </li>
        ))}
      </ol>
      <p className="text-sm text-muted">
        {g.history.filter((r) => r.correct).length} of {g.totalRounds} Chors caught.
      </p>
      {isHost ? (
        <button className={ui.button} onClick={() => send("playAgain", {})}>
          Back to the table
        </button>
      ) : (
        <p className="text-sm text-muted">The host can start another game.</p>
      )}
    </div>
  );
}

// ---- chat ----------------------------------------------------------------

function Chat({ lines, table, send }: { lines: ChatLine[]; table: TableView; send: Send }) {
  const [text, setText] = useState("");
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [lines]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    send("chat", { text: t });
    setText("");
  };

  return (
    <div className={`${ui.panel} flex flex-col`}>
      <p className={ui.label}>Chat</p>
      <div ref={listRef} className="mt-2 h-64 space-y-1.5 overflow-y-auto pr-1 text-sm lg:h-80">
        {lines.length === 0 && <p className="text-muted">Say hi 👋</p>}
        {lines.map((l) =>
          l.seat === null ? (
            <p key={l.id} className="text-xs italic text-muted">
              {l.text}
            </p>
          ) : (
            <p key={l.id}>
              <span
                className={`font-semibold ${
                  l.seat === table.mySeat ? "text-accent" : "text-fg"
                }`}
              >
                {l.name}:
              </span>{" "}
              <span className="text-fg">{l.text}</span>
            </p>
          ),
        )}
      </div>
      <form onSubmit={submit} className="mt-3 flex gap-2">
        <input
          aria-label="Chat message"
          className={`${ui.input} py-2 text-sm`}
          placeholder="Bluff away…"
          maxLength={CHAT_MAX}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button className={`${ui.quietButton} shrink-0`}>Send</button>
      </form>
    </div>
  );
}
