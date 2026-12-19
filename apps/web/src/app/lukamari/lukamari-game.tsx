"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  CHAT_MAX,
  CODE_LENGTH,
  KIND_NAMES,
  NAME_MAX,
  SPOTS,
  cleanName,
  distance,
  kindsFor,
  normalizeCode,
  type ChatLine,
  type ClientMessages,
  type GameView,
  type Kind,
  type TableView,
} from "@khelghar/lukamari";
import type { Theme } from "@khelghar/themes";
import { useTheme } from "@/components/theme/theme-provider";
import { playSound } from "@/lib/sound";
import type { CourtyardView, Mode, Scene } from "./courtyard-view";
import { useLkTable } from "./use-lk-table";

const NAME_KEY = "khelghar:name";
/** Same as the rules' default; only used to show which places are in reach. */
const SNEAK_RANGE = 260;

type Send = <K extends keyof ClientMessages>(type: K, payload: ClientMessages[K]) => void;

/** Page pieces, built from the site theme's tokens. */
const ui = {
  panel: "rounded-2xl bg-surface p-4 ring-1 ring-line",
  button:
    "rounded-full bg-accent px-5 py-2.5 font-semibold text-accent-fg transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40",
  quietButton:
    "rounded-full bg-surface-2 px-4 py-2 text-sm font-semibold text-fg transition hover:opacity-80 disabled:opacity-40",
  input:
    "w-full rounded-xl bg-bg px-3 py-2.5 text-fg ring-1 ring-line outline-none placeholder:text-muted/60 focus:ring-accent",
  chip: (on: boolean) =>
    `rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 transition ${
      on ? "bg-accent text-accent-fg ring-accent" : "bg-surface text-fg ring-line hover:ring-accent/60"
    }`,
  label: "text-xs font-semibold uppercase tracking-wider text-muted",
  notice: "rounded-xl bg-surface-2 px-4 py-2 text-sm text-fg ring-1 ring-accent/50",
  error: "rounded-xl bg-danger/10 px-4 py-2 text-sm text-danger ring-1 ring-danger/40",
};

/** A clock that ticks a few times a second, in the table's time. */
function useTableClock(table: TableView | null) {
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const tableNow = table?.now;
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing with the server's clock
    if (tableNow) setOffset(tableNow - Date.now());
  }, [tableNow]);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);
  return { now: now + offset, offset };
}

const secondsLeft = (deadline: number | null, now: number) =>
  deadline === null ? null : Math.max(0, Math.ceil((deadline - now) / 1000));

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function LukamariGame() {
  const t = useLkTable();
  const { conn, table, notice, clearNotice } = t;

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(clearNotice, 3000);
    return () => clearTimeout(id);
  }, [notice, clearNotice]);

  if (conn.status === "in-room" && table) {
    return (
      <div className="space-y-4">
        {conn.dropped && <p className={ui.notice}>Connection lost. Getting your place back…</p>}
        {notice && <p className={ui.error}>{notice}</p>}
        <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
          <div className="min-w-0 space-y-4">
            {table.stage === "lobby" || !table.game ? (
              <Lobby table={table} send={t.send} />
            ) : (
              <Play table={table} game={table.game} send={t.send} />
            )}
          </div>
          <div className="space-y-4">
            <Scores table={table} />
            <Chat lines={t.chat} send={t.send} online={conn.mode === "online"} />
            <button className={`${ui.quietButton} w-full`} onClick={t.leave}>
              Leave the courtyard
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
  onLocal: (name: string) => void;
  onCreate: (name: string) => void;
  onJoin: (name: string, code: string) => void;
}) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");

  useEffect(() => {
    const saved = localStorage.getItem(NAME_KEY);
    const fromLink = new URLSearchParams(window.location.search).get("room");
    /* eslint-disable react-hooks/set-state-in-effect -- reading browser-only storage once */
    if (saved) setName(saved);
    if (fromLink) setCode(normalizeCode(fromLink));
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  const clean = cleanName(name);
  const submit = (fn: () => void) => (e: FormEvent) => {
    e.preventDefault();
    if (!clean) return;
    localStorage.setItem(NAME_KEY, clean);
    fn();
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className={ui.panel}>
        <label className={ui.label} htmlFor="lk-name">
          Your name
        </label>
        <input
          id="lk-name"
          className={`${ui.input} mt-2 text-lg`}
          placeholder="What should friends call you?"
          maxLength={NAME_MAX}
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="nickname"
        />
        <ul className="mt-4 space-y-1 text-sm text-muted">
          <li>One seeker, everyone else hides as a pot, a pigeon, a sleeping dog and more.</li>
          <li>The seeker taps what looks wrong. A wrong guess costs 10 seconds. Three minutes a round.</li>
          <li>Hiders: stay still. Props that twitch or pop up give you away.</li>
        </ul>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <form className={`${ui.panel} flex flex-col gap-3`} onSubmit={submit(() => onLocal(clean))}>
          <h2 className="font-heading text-lg font-semibold">Play with bots</h2>
          <p className="text-sm text-muted">You and three bots, right here. No code needed.</p>
          <button className={`${ui.button} mt-auto`} disabled={busy || !clean}>
            Play now
          </button>
        </form>
        <form className={`${ui.panel} flex flex-col gap-3`} onSubmit={submit(() => onCreate(clean))}>
          <h2 className="font-heading text-lg font-semibold">Make a courtyard</h2>
          <p className="text-sm text-muted">Get a code to share with friends. Bots fill any empty places.</p>
          <button className={`${ui.button} mt-auto`} disabled={busy || !clean}>
            Make one
          </button>
        </form>
        <form
          className={`${ui.panel} flex flex-col gap-3`}
          onSubmit={submit(() => code.length === CODE_LENGTH && onJoin(clean, code))}
        >
          <h2 className="font-heading text-lg font-semibold">Join a friend</h2>
          <input
            aria-label="Courtyard code"
            className={`${ui.input} text-center font-mono text-2xl tracking-[0.4em] uppercase`}
            placeholder="ABCD"
            value={code}
            onChange={(e) => setCode(normalizeCode(e.target.value))}
            autoCapitalize="characters"
            autoComplete="off"
          />
          <button className={`${ui.button} mt-auto`} disabled={busy || !clean || code.length !== CODE_LENGTH}>
            Join
          </button>
        </form>
      </div>
      {busy && <p className={ui.notice}>Connecting…</p>}
      {error && <p className={ui.error}>{error}</p>}
    </div>
  );
}

function Lobby({ table, send }: { table: TableView; send: Send }) {
  const me = table.mySeat === null ? null : table.seats[table.mySeat];
  const [copied, setCopied] = useState(false);
  const copy = () => {
    const link = `${window.location.origin}/lukamari?room=${table.code}`;
    void navigator.clipboard?.writeText(link).then(() => setCopied(true));
  };
  const people = table.seats.filter(Boolean).length;
  return (
    <div className={`${ui.panel} space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className={ui.label}>Courtyard code</p>
          <p className="font-mono text-4xl font-bold tracking-[0.3em]">{table.code}</p>
        </div>
        <button className={ui.quietButton} onClick={copy}>
          {copied ? "Link copied" : "Copy invite link"}
        </button>
      </div>
      <p className="text-sm text-muted">
        {people} of {table.seats.length} here. Bots take any empty places when the game starts. Everyone is the seeker
        once.
      </p>
      {me?.isHost ? (
        <button className={ui.button} onClick={() => send("start", {})}>
          Start the game
        </button>
      ) : (
        <p className={ui.notice}>Waiting for the host to start…</p>
      )}
    </div>
  );
}

// ---- playing --------------------------------------------------------------

function Play({ table, game, send }: { table: TableView; game: GameView; send: Send }) {
  const { theme, soundOn } = useTheme();
  const { now, offset } = useTableClock(table);
  const [sneaking, setSneaking] = useState(false);
  const [nextKind, setNextKind] = useState<Kind | null>(null);
  const names = table.seats.map((s) => s?.name ?? "");
  const seekerName = game.seekerSeat === table.mySeat ? "You" : names[game.seekerSeat];
  const left = secondsLeft(table.deadline, now);
  const me = game.me;

  const sound = useCallback(
    (kind: keyof Theme["sounds"], volume = 1) => {
      if (soundOn) playSound(theme.sounds[kind], volume);
    },
    [soundOn, theme],
  );

  // Sounds for finds, misses and new rounds.
  const finds = game.finds.length;
  const misses = game.misses.length;
  const prev = useRef({ finds, misses, phase: game.phase });
  useEffect(() => {
    const p = prev.current;
    if (finds > p.finds) sound("capture");
    else if (misses > p.misses) sound("move", 0.6);
    if (game.phase !== p.phase && (game.phase === "seeking" || game.phase === "finished")) sound("win", 0.5);
    prev.current = { finds, misses, phase: game.phase };
  }, [finds, misses, game.phase, sound]);

  // Places I may pick right now.
  const free = useMemo(() => {
    const taken = new Set([...game.props.map((p) => p.spot), ...game.finds.map((f) => f.spot)]);
    return SPOTS.map((s) => s.id).filter((id) => !taken.has(id));
  }, [game.props, game.finds]);

  const canSneak = game.phase === "seeking" && !!me && !me.found && me.spot !== null;
  const sneakReady = canSneak && now >= me!.nextSneakAt;
  const sneakIn = canSneak ? secondsLeft(me!.nextSneakAt, now) : null;
  const isSneaking = sneaking && sneakReady;

  let mode: Mode = "watch";
  let pickable: number[] = [];
  if (game.role === "hider" && game.phase === "hiding") {
    mode = "pick";
    pickable = free;
  } else if (isSneaking && me?.spot != null) {
    mode = "pick";
    pickable = free.filter((s) => distance(s, me.spot!) <= SNEAK_RANGE);
  } else if (game.role === "seeker" && game.phase === "seeking") {
    mode = "seek";
  }

  const onTap = (spot: number) => {
    if (game.role === "seeker" && game.phase === "seeking") {
      send("guess", { spot });
      return;
    }
    if (game.role === "hider" && game.phase === "hiding") {
      const fits = kindsFor(SPOTS[spot].zone);
      const kind = me?.kind && fits.includes(me.kind) ? me.kind : fits[0];
      send("hide", { spot, kind });
      sound("place", 0.7);
      return;
    }
    if (isSneaking && me?.spot != null && spot !== me.spot) {
      const fits = kindsFor(SPOTS[spot].zone);
      const want = nextKind ?? me.kind;
      const kind = want && fits.includes(want) ? want : fits[0];
      send("sneak", { spot, kind });
      setSneaking(false);
      sound("place", 0.5);
    }
  };

  const scene: Scene = {
    props: game.props,
    finds: game.finds,
    misses: game.misses,
    rustles: game.rustles,
    clockOffset: offset,
    mySeat: table.mySeat,
    names,
    mode,
    pickable,
    mySpot: me?.spot ?? null,
    reveal: game.lastResult,
  };

  const blind = game.role === "seeker" && game.phase === "hiding";
  const urgent = game.phase === "seeking" && left !== null && left <= 20;

  return (
    <div className="space-y-3">
      <div className={`${ui.panel} flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3`}>
        <p className="font-heading text-lg font-semibold">
          Round {game.round + 1} of {game.totalRounds}
          <span className="ml-2 text-sm font-normal text-muted">Seeker: {seekerName}</span>
        </p>
        <div className="flex items-center gap-4">
          {game.phase === "seeking" && (
            <p className="text-sm text-muted">
              {game.hidersLeft} of {game.hidersTotal} still hidden
            </p>
          )}
          {left !== null && game.phase !== "finished" && (
            <p className={`font-mono text-2xl font-bold tabular-nums ${urgent ? "text-danger" : ""}`}>{mmss(left)}</p>
          )}
        </div>
      </div>

      <div className="relative mx-auto aspect-square w-full max-w-[44rem] overflow-hidden rounded-2xl ring-1 ring-line">
        <Courtyard theme={theme} scene={scene} onTap={onTap} />
        {blind && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-bg/85 p-6 text-center backdrop-blur-sm">
            <p className="font-heading text-3xl font-bold">Eyes closed!</p>
            <p className="mt-2 text-muted">The others are hiding. Count with them…</p>
            <p className="mt-4 font-mono text-6xl font-bold tabular-nums">{left ?? ""}</p>
          </div>
        )}
      </div>

      <Controls
        table={table}
        game={game}
        names={names}
        sneaking={isSneaking}
        sneakReady={sneakReady}
        sneakIn={sneakIn}
        nextKind={nextKind}
        setNextKind={setNextKind}
        onSneak={() => setSneaking((s) => !s)}
        send={send}
      />
    </div>
  );
}

function Controls({
  table,
  game,
  names,
  sneaking,
  sneakReady,
  sneakIn,
  nextKind,
  setNextKind,
  onSneak,
  send,
}: {
  table: TableView;
  game: GameView;
  names: string[];
  sneaking: boolean;
  sneakReady: boolean;
  sneakIn: number | null;
  nextKind: Kind | null;
  setNextKind: (k: Kind | null) => void;
  onSneak: () => void;
  send: Send;
}) {
  const me = game.me;
  const isHost = table.mySeat !== null && table.seats[table.mySeat]?.isHost;

  if (game.phase === "finished") {
    const order = game.scores.map((score, seat) => ({ seat, score })).sort((a, b) => b.score - a.score);
    const best = order[0]?.score ?? 0;
    return (
      <div className={`${ui.panel} space-y-3`}>
        <h2 className="font-heading text-2xl font-bold">
          {order.filter((o) => o.score === best).map((o) => (o.seat === table.mySeat ? "You" : names[o.seat])).join(" and ")}{" "}
          {order.filter((o) => o.score === best).length > 1 || order[0]?.seat === table.mySeat ? "win" : "wins"}!
        </h2>
        <ol className="space-y-1">
          {order.map((o, i) => (
            <li key={o.seat} className="flex justify-between">
              <span>
                {i + 1}. {o.seat === table.mySeat ? "You" : names[o.seat]}
              </span>
              <b className="tabular-nums">{o.score}</b>
            </li>
          ))}
        </ol>
        {isHost ? (
          <button className={ui.button} onClick={() => send("playAgain", {})}>
            Play again
          </button>
        ) : (
          <p className="text-sm text-muted">The host can start another game.</p>
        )}
      </div>
    );
  }

  if (game.phase === "roundOver" && game.lastResult) {
    const r = game.lastResult;
    const seeker = r.seekerSeat === table.mySeat ? "You" : names[r.seekerSeat];
    const found = r.hiders.filter((h) => h.found).length;
    return (
      <div className={`${ui.panel} space-y-2`}>
        <h2 className="font-heading text-xl font-bold">
          {r.allFound ? `${seeker} found everyone!` : `Time's up! ${seeker} found ${found} of ${r.hiders.length}.`}
        </h2>
        <p className="text-sm text-muted">The rings show where everyone was hiding.</p>
        <ul className="grid grid-cols-2 gap-x-4 text-sm">
          {r.points.map((p, seat) => (
            <li key={seat} className="flex justify-between">
              <span>{seat === table.mySeat ? "You" : names[seat]}</span>
              <b className="tabular-nums">+{p}</b>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (game.role === "seeker") {
    return (
      <div className={ui.panel}>
        {game.phase === "hiding" ? (
          <p>You're the seeker. Wait while the others hide.</p>
        ) : (
          <p>
            <b>Find them!</b> Tap anything that might be a person in disguise. Watch for props that twitch or appear
            out of nowhere. A wrong guess costs 10 seconds.
          </p>
        )}
      </div>
    );
  }

  if (!me) return <div className={ui.panel}>Watching.</div>;

  if (me.found) {
    return (
      <div className={ui.panel}>
        <p>
          <b>You were found!</b> Watch the others and see if they last.
        </p>
      </div>
    );
  }

  const fits = me.spot !== null ? kindsFor(SPOTS[me.spot].zone) : [];
  if (game.phase === "hiding") {
    return (
      <div className={`${ui.panel} space-y-3`}>
        <p>
          <b>Hide!</b> Tap a free place (the light circles), then pick what to look like. Blend in with what's
          around you.
        </p>
        {me.spot !== null && (
          <div className="flex flex-wrap gap-2">
            {fits.map((k) => (
              <button key={k} className={ui.chip(me.kind === k)} onClick={() => send("hide", { spot: me.spot!, kind: k })}>
                {KIND_NAMES[k]}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`${ui.panel} space-y-3`}>
      <p>
        <b>Stay still.</b> You're the {me.kind ? KIND_NAMES[me.kind].toLowerCase() : "prop"} with the ring. If the
        seeker gets close, you can sneak to a free place nearby, but they may see you move.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button className={ui.button} disabled={!sneakReady} onClick={onSneak}>
          {sneaking ? "Cancel sneak" : sneakReady ? "Sneak" : `Sneak in ${sneakIn ?? 0}s`}
        </button>
        {sneaking && <span className="text-sm text-muted">Tap a light circle nearby.</span>}
      </div>
      {sneaking && (
        <div className="flex flex-wrap gap-2">
          <span className={`${ui.label} self-center`}>Arrive as</span>
          {(["pot", "pigeon", "dog", "basket", "cat", "lamp"] as Kind[]).map((k) => (
            <button key={k} className={ui.chip((nextKind ?? me.kind) === k)} onClick={() => setNextKind(k)}>
              {KIND_NAMES[k]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** The PixiJS courtyard. pixi.js only downloads on this page. */
function Courtyard({ theme, scene, onTap }: { theme: Theme; scene: Scene; onTap: (spot: number) => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<CourtyardView | null>(null);
  const [mounted, setMounted] = useState(0);
  const themeRef = useRef(theme);
  const tapRef = useRef(onTap);
  useEffect(() => {
    tapRef.current = onTap;
  });

  useEffect(() => {
    let view: CourtyardView | null = null;
    let disposed = false;
    import("./courtyard-view").then(({ CourtyardView }) => {
      if (disposed || !boxRef.current) return;
      view = new CourtyardView(themeRef.current, (spot) => tapRef.current(spot));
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

  useEffect(() => {
    viewRef.current?.update(scene);
  });

  return <div ref={boxRef} className="absolute inset-0 touch-manipulation" data-testid="courtyard" />;
}

// ---- side panel ------------------------------------------------------------

function Scores({ table }: { table: TableView }) {
  const g = table.game;
  return (
    <div className={`${ui.panel} space-y-2`}>
      <p className={ui.label}>Players</p>
      <ul className="space-y-1.5">
        {table.seats.map((s, seat) => (
          <li key={seat} className="flex items-center justify-between gap-2">
            <span className={s ? "" : "text-muted"}>
              {s ? (s.isYou ? `${s.name} (you)` : s.name) : "Empty"}
              {s?.kind === "bot" && <span className="ml-1 text-xs text-muted">bot</span>}
              {s?.isHost && <span className="ml-1 text-xs text-muted">host</span>}
              {s && !s.connected && <span className="ml-1 text-xs text-danger">away</span>}
              {g && g.seekerSeat === seat && g.phase !== "finished" && (
                <span className="ml-1 rounded-full bg-accent px-2 text-xs font-semibold text-accent-fg">seeker</span>
              )}
              {g?.finds.some((f) => f.seat === seat) && g.phase === "seeking" && (
                <span className="ml-1 text-xs text-muted">found</span>
              )}
            </span>
            {g && <b className="tabular-nums">{g.scores[seat]}</b>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Chat({ lines, send, online }: { lines: ChatLine[]; send: Send; online: boolean }) {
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
      <p className={ui.label}>{online ? "Chat" : "What's happening"}</p>
      <div ref={listRef} className="h-40 space-y-1 overflow-y-auto text-sm">
        {lines.map((l) => (
          <p key={l.id} className={l.seat === null ? "text-muted italic" : ""}>
            {l.seat !== null && <b>{l.name}: </b>}
            {l.text}
          </p>
        ))}
      </div>
      {online && (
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
      )}
    </div>
  );
}
