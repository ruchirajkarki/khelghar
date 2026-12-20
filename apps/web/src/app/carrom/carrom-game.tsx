"use client";

import {
  type AimView,
  boardPoints,
  type CarromRules,
  CHAT_MAX,
  type ChatLine,
  type ClientMessages,
  CODE_LENGTH,
  COINS_PER_COLOUR,
  cleanName,
  coinsLeft,
  DEFAULT_RULES,
  type GameState,
  matchWinners,
  NAME_MAX,
  nearestFreeT,
  normalizeCode,
  type SimEvent,
  sanitizeRules,
  seatsOfTeam,
  sideOfSeat,
  strikerPlace,
  type TableView,
} from "@khelghar/carrom";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { lobbyUi } from "@/components/lobby/ui";
import { WaitingRoom } from "@/components/lobby/waiting-room";
import { useTheme } from "@/components/theme/theme-provider";
import { VoiceChat } from "@/components/voice/voice-chat";
import { playSound } from "@/lib/sound";
import type { CarromView } from "./board-view";
import { carromLook, css } from "./look";
import { RulesEditor, RulesList } from "./rules-editor";
import { useCarromTable } from "./use-carrom-table";

const NAME_KEY = "khelghar:name";
const RULES_KEY = "khelghar:carrom:rules";

type Send = <K extends keyof ClientMessages>(type: K, payload: ClientMessages[K]) => void;

const ui = {
  panel: lobbyUi.panel,
  button: lobbyUi.button,
  quietButton: lobbyUi.quietButton,
  input: lobbyUi.input,
  label: lobbyUi.label,
  notice: "rounded-[5px] bg-surface-2 px-4 py-2 text-sm text-fg ring-1 ring-accent/50",
  error: lobbyUi.error,
};

export function CarromGame() {
  const t = useCarromTable();
  const { conn, table, notice, clearNotice } = t;
  const lastSolo = useRef<{ name: string; rules: CarromRules } | null>(null);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(clearNotice, 3500);
    return () => clearTimeout(id);
  }, [notice, clearNotice]);

  if (conn.status === "in-room" && table) {
    const game = table.game;
    const local = conn.mode === "local";
    return (
      <div className="space-y-4">
        {conn.dropped && <p className={ui.notice}>Connection lost. Getting your seat back…</p>}
        {notice && <p className={ui.error}>{notice}</p>}
        {table.stage === "lobby" || !game ? (
          <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
            {table.lobby?.mode === "quick" ? (
              <WaitingRoom
                lobby={table.lobby}
                gameName="Carrom"
                onStartWithBots={() => t.send("startWithBots", {})}
              />
            ) : (
              <Lobby table={table} send={t.send} />
            )}
            <div className="space-y-4">
              {!local && <VoiceChat grant={t.voice} onReport={t.report} />}
              <Chat lines={t.chat} send={t.send} />
              <button className={`${ui.quietButton} w-full`} onClick={t.leave}>
                Leave the table
              </button>
            </div>
          </div>
        ) : (
          <Play
            table={table}
            game={game}
            send={t.send}
            aim={t.aim}
            chat={t.chat}
            local={local}
            voice={local ? null : <VoiceChat grant={t.voice} onReport={t.report} />}
            onLeave={t.leave}
            onAgain={() =>
              lastSolo.current && t.playSolo(lastSolo.current.name, lastSolo.current.rules)
            }
          />
        )}
      </div>
    );
  }

  return (
    <Entry
      busy={conn.status === "connecting"}
      error={conn.status === "error" ? conn.message : null}
      onSolo={(name, rules) => {
        lastSolo.current = { name, rules };
        t.playSolo(name, rules);
      }}
      onQuick={t.quick}
      onCreate={t.create}
      onJoin={t.join}
    />
  );
}

// ---- before a game ------------------------------------------------------

function Entry({
  busy,
  error,
  onSolo,
  onQuick,
  onCreate,
  onJoin,
}: {
  busy: boolean;
  error: string | null;
  onSolo: (name: string, rules: CarromRules) => void;
  onQuick: (name: string) => void;
  onCreate: (name: string, rules: CarromRules) => void;
  onJoin: (name: string, code: string) => void;
}) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [rules, setRules] = useState<CarromRules>(DEFAULT_RULES);

  useEffect(() => {
    const saved = localStorage.getItem(NAME_KEY);
    const fromLink = new URLSearchParams(window.location.search).get("room");
    let savedRules: unknown = null;
    try {
      savedRules = JSON.parse(localStorage.getItem(RULES_KEY) ?? "null");
    } catch {
      savedRules = null;
    }
    /* eslint-disable react-hooks/set-state-in-effect -- reading browser-only storage once */
    if (saved) setName(saved);
    if (savedRules) setRules(sanitizeRules(savedRules));
    if (fromLink) setCode(normalizeCode(fromLink));
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  const changeRules = (r: CarromRules) => {
    setRules(r);
    localStorage.setItem(RULES_KEY, JSON.stringify(r));
  };
  const clean = cleanName(name);
  const go = (fn: () => void) => {
    if (!clean) return;
    localStorage.setItem(NAME_KEY, clean);
    fn();
  };
  const submitJoin = (e: FormEvent) => {
    e.preventDefault();
    if (code.length === CODE_LENGTH) go(() => onJoin(clean, code));
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className={ui.panel}>
        <label className={ui.label} htmlFor="cr-name">
          Your name
        </label>
        <input
          id="cr-name"
          className={`${ui.input} mt-2 text-lg`}
          placeholder="What should the table call you?"
          maxLength={NAME_MAX}
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="nickname"
        />
        {!clean && <p className="mt-2 text-sm text-muted">Type your name to start.</p>}
        <div className="mt-4">
          <RulesEditor rules={rules} onChange={changeRules} />
        </div>
      </div>

      {error && <p className={ui.error}>{error}</p>}

      <div className="grid gap-4 md:grid-cols-2">
        <div className={`${ui.panel} flex flex-col gap-3`}>
          <h2 className="text-lg font-bold">Play against bots</h2>
          <p className="flex-1 text-sm text-muted">
            {rules.seats === 4 ? "You and three bots" : "You against a bot"}, with the rules above.
            No internet needed once the page is open.
          </p>
          <button
            className={ui.button}
            disabled={!clean || busy}
            onClick={() => go(() => onSolo(clean, rules))}
          >
            Start a game
          </button>
        </div>
        <div className={`${ui.panel} flex flex-col gap-3`}>
          <h2 className="text-lg font-bold">Play with friends</h2>
          <p className="flex-1 text-sm text-muted">
            Get a code and share it. The rules above come with you, and you can still change them in
            the lobby.
          </p>
          <button
            className={ui.button}
            disabled={!clean || busy}
            onClick={() => go(() => onCreate(clean, rules))}
          >
            {busy ? "Connecting…" : "Make a private table"}
          </button>
        </div>
        <div className={`${ui.panel} flex flex-col gap-3`}>
          <h2 className="text-lg font-bold">Quick play</h2>
          <p className="flex-1 text-sm text-muted">
            Join someone looking for a game, with the standard rules (one board, two players). A bot
            fills the seat if nobody comes.
          </p>
          <button
            className={ui.button}
            disabled={!clean || busy}
            onClick={() => go(() => onQuick(clean))}
          >
            Find a game
          </button>
        </div>
        <form className={`${ui.panel} flex flex-col gap-3`} onSubmit={submitJoin}>
          <h2 className="text-lg font-bold">Join with a code</h2>
          <input
            className={`${ui.input} text-center font-mono text-xl tracking-[0.4em] uppercase`}
            placeholder="CODE"
            value={code}
            onChange={(e) => setCode(normalizeCode(e.target.value))}
            aria-label="Table code"
          />
          <button className={ui.button} disabled={!clean || busy || code.length !== CODE_LENGTH}>
            Join
          </button>
        </form>
      </div>
      <HowToPlay />
    </div>
  );
}

function Lobby({ table, send }: { table: TableView; send: Send }) {
  const me = table.mySeat === null ? null : table.seats[table.mySeat];
  const isHost = !!me?.isHost;
  const canEdit = isHost && !table.rulesLocked;
  const [copied, setCopied] = useState(false);
  const link =
    typeof window === "undefined" ? "" : `${window.location.origin}/carrom?room=${table.code}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked: the code is on screen anyway.
    }
  };
  const seats = table.seats.slice(0, table.rules.seats);
  const classic = table.rules.variant === "classic";

  return (
    <div className={`${ui.panel} space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className={ui.label}>Table code</p>
          <p className="font-mono text-4xl font-bold tracking-[0.3em]">{table.code}</p>
        </div>
        <button className={ui.quietButton} onClick={copy}>
          {copied ? "Link copied" : "Copy invite link"}
        </button>
      </div>
      <div>
        <p className={ui.label}>Seats</p>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {seats.map((s, i) => (
            <li
              key={i}
              className="flex items-center gap-2 rounded-[5px] bg-bg px-3 py-2 ring-1 ring-line"
            >
              {classic && <CoinDot kind={i % 2 === 0 ? "white" : "black"} />}
              <span className="flex-1 truncate">
                {s ? (
                  <>
                    <b>{s.name}</b>
                    {s.isYou && " (you)"}
                    {s.isHost && <span className="text-muted"> · host</span>}
                  </>
                ) : (
                  <span className="text-muted">Empty: a bot plays here</span>
                )}
              </span>
            </li>
          ))}
        </ul>
        {classic && table.rules.seats === 4 && (
          <p className="mt-2 text-sm text-muted">
            Partners sit opposite: seats 1 and 3 play white, 2 and 4 black.
          </p>
        )}
      </div>
      {canEdit ? (
        <RulesEditor rules={table.rules} onChange={(rules) => send("setRules", { rules })} />
      ) : (
        <div>
          <p className={ui.label}>
            {table.rulesLocked ? "Standard rules (quick play)" : "Rules the host picked"}
          </p>
          <div className="mt-2">
            <RulesList rules={table.rules} />
          </div>
        </div>
      )}
      {isHost ? (
        <button className={`${ui.button} w-full`} onClick={() => send("start", {})}>
          Start the match
        </button>
      ) : (
        <p className="text-center text-sm text-muted">
          Waiting for the host to start. The rules lock when the match starts.
        </p>
      )}
    </div>
  );
}

// ---- the game -----------------------------------------------------------

function Play({
  table,
  game,
  send,
  aim,
  chat,
  local,
  voice,
  onLeave,
  onAgain,
}: {
  table: TableView;
  game: GameState;
  send: Send;
  aim: AimView | null;
  chat: ChatLine[];
  local: boolean;
  voice: ReactNode;
  onLeave: () => void;
  onAgain: () => void;
}) {
  const { theme, soundOn } = useTheme();
  const boxRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<CarromView | null>(null);
  const [mounted, setMounted] = useState(0);
  const [rolling, setRolling] = useState(false);
  const [shown, setShown] = useState<GameState>(game);
  const [t, setT] = useState(0.5);
  const seenShot = useRef(game.lastShot?.n ?? 0);
  const gameRef = useRef(game);
  const soundRef = useRef({ theme, soundOn, lastHit: 0 });
  const lastAimSent = useRef(0);

  useEffect(() => {
    gameRef.current = game;
  }, [game]);
  useEffect(() => {
    soundRef.current.theme = theme;
    soundRef.current.soundOn = soundOn;
  }, [theme, soundOn]);

  const mySeat = table.mySeat;
  const viewSide = sideOfSeat(mySeat ?? 0, game.rules.seats);
  const myTurn =
    mySeat !== null &&
    game.turn === mySeat &&
    game.phase === "aim" &&
    table.rollingUntil === null &&
    !rolling;

  // Mount the board.
  useEffect(() => {
    let view: CarromView | null = null;
    let dead = false;
    import("./board-view").then(({ CarromView }) => {
      if (dead || !boxRef.current) return;
      view = new CarromView(soundRef.current.theme, {
        onPlace: (tt) => setT(tt),
        onAim: (a) => {
          if (local) return;
          const now = Date.now();
          if (now - lastAimSent.current < 60 && a.pull > 0) return;
          lastAimSent.current = now;
          send("aim", a);
        },
        onShoot: (shot) => send("shoot", { shot }),
        onEvent: (e: SimEvent) => {
          const s = soundRef.current;
          if (!s.soundOn) return;
          if (e.type === "pocket") playSound(s.theme.sounds.capture, 0.8);
          else if (e.type === "hit" && e.speed > 120) {
            const now = performance.now();
            if (now - s.lastHit < 45) return;
            s.lastHit = now;
            playSound(s.theme.sounds.move, Math.min(1, e.speed / 1400));
          }
        },
      });
      viewRef.current = view;
      view.mount(boxRef.current).then(() => !dead && setMounted((n) => n + 1));
    });
    return () => {
      dead = true;
      view?.destroy();
      viewRef.current = null;
    };
  }, [send, local]);

  useEffect(() => viewRef.current?.setTheme(theme), [theme, mounted]);

  // A new shot: replay it, and keep the panels on the old numbers until it settles.
  useEffect(() => {
    const rec = game.lastShot;
    const view = viewRef.current;
    if (!rec || rec.n <= seenShot.current || !view) {
      if (rec) seenShot.current = Math.max(seenShot.current, rec.n);
      if (!view?.rolling) {
        setShown(game);
      }
      return;
    }
    seenShot.current = rec.n;
    setRolling(true);
    view.playShot(rec, () => {
      setRolling(false);
      setShown(gameRef.current);
      const s = soundRef.current;
      if (s.soundOn && gameRef.current.phase !== "aim") playSound(s.theme.sounds.win, 0.7);
    });
  }, [game, mounted]);

  // My turn: start the striker on a free spot near the middle.
  const turnKey = `${game.board}:${game.shots}:${game.turn}`;
  useEffect(() => {
    if (!myTurn || mySeat === null) return;

    setT(nearestFreeT(gameRef.current, mySeat, 0.5) ?? 0.5);
    if (soundRef.current.soundOn) playSound(soundRef.current.theme.sounds.place, 0.5);
  }, [myTurn, turnKey, mySeat]);

  // Tell the board what to show.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const otherSeat = game.turn;
    const watching = !myTurn && game.phase === "aim";
    const liveAim = aim && aim.seat === otherSeat ? aim : null;
    view.update({
      coins: game.discs,
      viewSide,
      canPlay: myTurn,
      forwardOnly: game.rules.forwardOnly,
      t,
      isFree: (tt) => mySeat !== null && !strikerPlace(game, mySeat, tt).blocked,
      other:
        watching && table.rollingUntil === null && !rolling
          ? {
              side: sideOfSeat(otherSeat, game.rules.seats),
              t: liveAim?.t ?? 0.5,
              dx: liveAim?.dx ?? 0,
              dy: liveAim?.dy ?? 0,
              pull: liveAim?.pull ?? 0,
            }
          : null,
    });
  }, [game, myTurn, t, viewSide, mySeat, aim, rolling, table.rollingUntil, mounted]);

  const look = carromLook(theme);
  const turnName = game.players[game.turn]?.name ?? "";
  const finished = shown.phase === "finished" && !rolling;
  const boardOver = shown.phase === "boardOver" && !rolling;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_21rem]">
      <div className="min-w-0 space-y-3">
        <div className={`${ui.panel} p-2 sm:p-3`}>
          <TurnLine
            game={game}
            myTurn={myTurn}
            rolling={rolling || table.rollingUntil !== null}
            turnName={turnName}
            deadline={table.deadline}
          />
          <div
            ref={boxRef}
            className="-mx-2 aspect-square w-[calc(100%+1rem)] max-w-[min(42rem,78vh)] select-none sm:mx-auto sm:w-full"
          />
          {myTurn && (
            <div className="mt-2 flex items-center gap-3 px-2">
              <span className={ui.label}>Striker</span>
              <input
                type="range"
                min={0}
                max={1000}
                value={Math.round(t * 1000)}
                onChange={(e) => {
                  const tt = Number(e.target.value) / 1000;
                  setT(tt);
                  if (!local) send("aim", { t: tt, dx: 0, dy: 0, pull: 0 });
                }}
                className="flex-1 accent-[var(--k-accent)]"
                aria-label="Striker position on your base line"
              />
            </div>
          )}
        </div>
        {(finished || boardOver) && (
          <Result
            game={shown}
            table={table}
            local={local}
            send={send}
            onAgain={onAgain}
            onLeave={onLeave}
          />
        )}
      </div>
      <div className="space-y-4">
        {voice}
        <Score
          game={shown}
          table={table}
          coinCss={{
            white: css(look.white.face),
            black: css(look.black.face),
            queen: css(look.queen.face),
          }}
        />
        {local ? <Notes lines={chat} /> : <Chat lines={chat} send={send} />}
        <details className={ui.panel}>
          <summary className="cursor-pointer font-semibold">Rules for this match</summary>
          <div className="mt-2">
            <RulesList rules={game.rules} />
          </div>
        </details>
        <HowToPlay />
        <button className={`${ui.quietButton} w-full`} onClick={onLeave}>
          Leave the table
        </button>
      </div>
    </div>
  );
}

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

function TurnLine({
  game,
  myTurn,
  rolling,
  turnName,
  deadline,
}: {
  game: GameState;
  myTurn: boolean;
  rolling: boolean;
  turnName: string;
  deadline: number | null;
}) {
  const now = useNow(deadline !== null);
  const left = deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null;
  let text: string;
  if (rolling) text = "…";
  else if (game.phase === "boardOver") text = "Board over. The next one is being set up.";
  else if (game.phase === "finished") text = "Match over.";
  else if (myTurn)
    text = game.breakShot
      ? "Your break! Slide the striker, then pull back and let go."
      : "Your shot: slide the striker, then pull back anywhere and let go.";
  else text = `${turnName} is aiming…`;
  return (
    <div className="flex items-center justify-between gap-2 px-2 pb-2">
      <p className={`text-sm ${myTurn ? "font-semibold text-fg" : "text-muted"}`}>{text}</p>
      {left !== null && game.phase === "aim" && !rolling && (
        <span
          className={`rounded-[4px] px-2.5 py-0.5 text-sm ring-1 ${left <= 5 ? "text-danger ring-danger/50" : "ring-line"}`}
        >
          {left}s
        </span>
      )}
    </div>
  );
}

function CoinDot({ kind, color }: { kind: "white" | "black" | "queen"; color?: string }) {
  const fallback =
    kind === "white" ? "var(--k-text)" : kind === "black" ? "var(--k-bg)" : "var(--k-danger)";
  return (
    <span
      aria-hidden
      className="inline-block size-4 shrink-0 rounded-full ring-2 ring-line"
      style={{ background: color ?? fallback }}
    />
  );
}

function Score({
  game,
  table,
  coinCss,
}: {
  game: GameState;
  table: TableView;
  coinCss: { white: string; black: string; queen: string };
}) {
  const r = game.rules;
  const youSeat = table.mySeat;
  if (r.variant === "points") {
    const pts = boardPoints(game);
    return (
      <div className={`${ui.panel} space-y-2`}>
        <p className={ui.label}>Points · {coinsLeft(game)} coins left</p>
        {game.players.map((p, i) => (
          <div
            key={i}
            className={`flex items-center justify-between rounded-[5px] px-3 py-2 ring-1 ${game.turn === i ? "bg-surface-2 ring-accent" : "bg-bg ring-line"}`}
          >
            <span className="truncate">
              <b>{p.name}</b>
              {i === youSeat && " (you)"}
              {p.isBot && <span className="text-muted"> · bot</span>}
              {game.owed[i] > 0 && <span className="text-danger"> · owes {game.owed[i]}</span>}
            </span>
            <span className="text-lg font-bold">{pts[i]}</span>
          </div>
        ))}
        <QueenLine game={game} color={coinCss.queen} />
      </div>
    );
  }
  return (
    <div className={`${ui.panel} space-y-2`}>
      <p className={ui.label}>
        Board {game.board}
        {r.pointsToWin > 0 ? ` · first to ${r.pointsToWin}` : " · one board"}
      </p>
      {[0, 1].map((team) => {
        const kind = team === 0 ? "white" : "black";
        const seats = seatsOfTeam(r, team);
        const sunk = COINS_PER_COLOUR - coinsLeft(game, kind);
        const onTurn = seats.includes(game.turn);
        return (
          <div
            key={team}
            className={`rounded-[5px] px-3 py-2 ring-1 ${onTurn ? "bg-surface-2 ring-accent" : "bg-bg ring-line"}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2">
                <CoinDot kind={kind} color={coinCss[kind]} />
                <span className="truncate">
                  {seats.map((s, k) => (
                    <span key={s}>
                      {k > 0 && " & "}
                      <b>{game.players[s].name}</b>
                      {s === youSeat && " (you)"}
                    </span>
                  ))}
                </span>
              </span>
              {r.pointsToWin > 0 && <span className="text-lg font-bold">{game.score[team]}</span>}
            </div>
            <div
              className="mt-1.5 flex flex-wrap gap-1"
              aria-label={`${sunk} of 9 ${kind}s pocketed`}
            >
              {Array.from({ length: COINS_PER_COLOUR }, (_, i) => (
                <span
                  key={i}
                  className={`inline-block size-3 rounded-full ring-1 ring-line ${i < sunk ? "" : "opacity-20"}`}
                  style={{ background: coinCss[kind] }}
                />
              ))}
              {game.owed[team] > 0 && (
                <span className="ml-1 text-xs text-danger">owes {game.owed[team]}</span>
              )}
            </div>
          </div>
        );
      })}
      <QueenLine game={game} color={coinCss.queen} />
    </div>
  );
}

function QueenLine({ game, color }: { game: GameState; color: string }) {
  const q = game.queen;
  const who = (owner: number) =>
    game.rules.variant === "points"
      ? game.players[owner].name
      : seatsOfTeam(game.rules, owner)
          .map((s) => game.players[s].name)
          .join(" & ");
  const text =
    q.state === "board"
      ? "The queen is still on the board."
      : q.state === "pending"
        ? `${who(q.owner)} must cover the queen now.`
        : `${who(q.owner)} covered the queen.`;
  return (
    <p className="flex items-center gap-2 text-sm text-muted">
      <CoinDot kind="queen" color={color} />
      {text}
    </p>
  );
}

function Result({
  game,
  table,
  local,
  send,
  onAgain,
  onLeave,
}: {
  game: GameState;
  table: TableView;
  local: boolean;
  send: Send;
  onAgain: () => void;
  onLeave: () => void;
}) {
  const r = game.rules;
  const res = game.boardResult;
  const isHost = table.mySeat !== null && !!table.seats[table.mySeat]?.isHost;
  if (game.phase === "boardOver") {
    const w = res?.winners[0] ?? 0;
    return (
      <div className={`${ui.panel} text-center`}>
        <p className="text-lg font-bold">
          {w === 0 ? "Whites" : "Blacks"} take board {game.board}: +{res?.points[w] ?? 0}
        </p>
        <p className="text-sm text-muted">
          {res?.notes.join(", ")}. Score {game.score[0]} to {game.score[1]}. Next board starts in a
          moment.
        </p>
      </div>
    );
  }
  const winners = matchWinners(game);
  const names =
    r.variant === "classic"
      ? winners.flatMap((team) => seatsOfTeam(r, team).map((s) => game.players[s].name))
      : winners.map((s) => game.players[s].name);
  const iWon =
    table.mySeat !== null &&
    (r.variant === "classic" ? winners.includes(table.mySeat % 2) : winners.includes(table.mySeat));
  return (
    <div className={`${ui.panel} space-y-3 text-center`}>
      <p className="font-heading text-3xl">
        {iWon ? "You win" : `${names.join(" & ")} ${names.length > 1 ? "win" : "wins"}`}
      </p>
      <p className="text-sm text-muted">
        {r.variant === "classic"
          ? r.pointsToWin > 0
            ? `Final score ${game.score[0]} to ${game.score[1]}.`
            : `${res?.notes.join(", ")}.`
          : `Points: ${boardPoints(game)
              .map((p, i) => `${game.players[i].name} ${p}`)
              .join(", ")}.`}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {local ? (
          <button className={ui.button} onClick={onAgain}>
            Play again
          </button>
        ) : isHost ? (
          <button className={ui.button} onClick={() => send("playAgain", {})}>
            Back to the lobby
          </button>
        ) : (
          <p className="text-sm text-muted">The host can start another match.</p>
        )}
        <button className={ui.quietButton} onClick={onLeave}>
          Leave
        </button>
      </div>
    </div>
  );
}

function Notes({ lines }: { lines: ChatLine[] }) {
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [lines]);
  return (
    <div className={`${ui.panel} flex flex-col gap-2`}>
      <p className={ui.label}>Table</p>
      <div ref={listRef} className="h-40 space-y-1 overflow-y-auto text-sm">
        {lines.map((l) => (
          <p key={l.id} className={l.seat === null ? "text-muted" : ""}>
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
      <p className={ui.label}>Table talk</p>
      <div ref={listRef} className="h-40 space-y-1 overflow-y-auto text-sm">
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

function HowToPlay() {
  return (
    <details className={ui.panel}>
      <summary className="cursor-pointer font-semibold">How to play</summary>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
        <li>Slide the striker along your base line (drag it, or use the slider).</li>
        <li>
          Press anywhere on the board and pull back, like a catapult. The dashed line shows where it
          goes; a longer pull hits harder. Let go to shoot.
        </li>
        <li>
          Sink one of your coins (or the queen) and you shoot again. Otherwise the turn passes.
        </li>
        <li>Striker in a pocket is a foul: you give a coin back to the centre.</li>
        <li>
          Clear all your coins first to win the board. The queen must go before your last coin.
        </li>
      </ul>
    </details>
  );
}
