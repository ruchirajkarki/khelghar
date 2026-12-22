"use client";

import {
  type Action,
  act,
  createGame,
  type GameEvent,
  type GameState,
  getLevel,
  LEVELS,
  type Results,
  STARS_TO_UNLOCK,
  step,
} from "@khelghar/momo-shop";
/**
 * Momo Shop Rush: pick a shop and cook alone, or open a kitchen for up to 4
 * friends. Solo games run in this browser; online kitchens run on the game
 * server and this page only sends what you do.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TableTalk } from "@/components/talk/table-talk";
import { countPlay } from "@/lib/count-play";
import { type Driver, KitchenStage } from "./kitchen-stage";
import { SEAT_CSS, ui } from "./look";
import { useMomoRoom } from "./use-momo-room";

const BEST_KEY = "khelghar:momo:best";
const NAME_KEY = "khelghar:momo:name";

type Best = Record<number, number>;

function loadBest(): Best {
  try {
    return JSON.parse(localStorage.getItem(BEST_KEY) ?? "{}") as Best;
  } catch {
    return {};
  }
}

function saveBest(level: number, stars: number) {
  const best = loadBest();
  if ((best[level] ?? 0) >= stars) return best;
  best[level] = stars;
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(best));
  } catch {}
  return best;
}

const unlocked = (best: Best, level: number) =>
  level === 1 || (best[level - 1] ?? 0) >= STARS_TO_UNLOCK;

function Stars({ n, size = "text-2xl" }: { n: number; size?: string }) {
  return (
    <span className={`${size} tracking-wide`} aria-label={`${n} of 5 stars`}>
      <span className="text-accent">{"★".repeat(n)}</span>
      <span className="text-muted/40">{"★".repeat(5 - n)}</span>
    </span>
  );
}

function ResultCard({
  r,
  title,
  children,
}: {
  r: Results;
  title: string;
  children: React.ReactNode;
}) {
  const verdict = [
    "The shop had a rough day.",
    "A slow day.",
    "Not bad.",
    "Good service!",
    "A busy, happy shop!",
    "Legendary momo!",
  ][r.stars];
  return (
    <div className="w-full max-w-sm rounded-md bg-surface p-5 text-center text-fg shadow-xl ring-1 ring-line">
      <div className={ui.label}>{title}</div>
      <div className="mt-2">
        <Stars n={r.stars} size="text-4xl" />
      </div>
      <p className="mt-1 font-heading text-lg font-bold">{verdict}</p>
      <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
        <div className="rounded-[5px] bg-surface-2 p-2">
          <div className="text-xl font-bold tabular-nums">{r.coins}</div>
          <div className="text-muted">coins</div>
        </div>
        <div className="rounded-[5px] bg-surface-2 p-2">
          <div className="text-xl font-bold tabular-nums">{r.served}</div>
          <div className="text-muted">served</div>
        </div>
        <div className="rounded-[5px] bg-surface-2 p-2">
          <div className="text-xl font-bold tabular-nums">{r.walkouts}</div>
          <div className="text-muted">walked out</div>
        </div>
      </div>
      {r.wasted > 0 && (
        <p className="mt-2 text-sm text-muted">
          {r.wasted} {r.wasted === 1 ? "tray" : "trays"} wasted.
        </p>
      )}
      <div className="mt-4 flex flex-wrap justify-center gap-2">{children}</div>
    </div>
  );
}

// ---- solo -------------------------------------------------------------------

function SoloGame({
  level,
  onExit,
  onLevel,
}: {
  level: number;
  onExit: () => void;
  onLevel: (n: number) => void;
}) {
  const make = useCallback(
    () => createGame({ level, players: [{ seat: 0, name: "You" }] }),
    [level],
  );
  const stateRef = useRef<GameState>(make());
  const lastEvent = useRef(0);
  const [paused, setPaused] = useState(false);
  const [done, setDone] = useState<Results | null>(null);
  const [best, setBest] = useState<Best>({});
  const [round, setRound] = useState(0);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage
    setBest(loadBest());
  }, []);

  const pausedRef = useRef(paused);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const driver = useMemo<Driver>(
    () => ({
      mySeat: 0,
      get paused() {
        return pausedRef.current;
      },
      frame(dt) {
        if (dt > 0) stateRef.current = step(stateRef.current, dt);
        return stateRef.current;
      },
      act(a: Action) {
        if (pausedRef.current) return;
        stateRef.current = act(stateRef.current, 0, a);
      },
      takeEvents() {
        const fresh: GameEvent[] = stateRef.current.events.filter((e) => e.id > lastEvent.current);
        if (fresh.length) lastEvent.current = fresh.at(-1)!.id;
        return fresh;
      },
    }),
    [],
  );

  const restart = () => {
    stateRef.current = make();
    lastEvent.current = 0;
    setDone(null);
    setPaused(false);
    setRound((r) => r + 1);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "Escape" || e.key === "p") && !done) setPaused((p) => !p);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [done]);

  const next = LEVELS.find((l) => l.id === level + 1);
  const overlay = done ? (
    <ResultCard r={done} title={`${getLevel(level).name} · closing time`}>
      <button type="button" className={ui.button} onClick={restart}>
        Play again
      </button>
      {next && unlocked(best, next.id) && (
        <button type="button" className={ui.button} onClick={() => onLevel(next.id)}>
          Next: {next.name}
        </button>
      )}
      <button type="button" className={ui.quietButton} onClick={onExit}>
        All shops
      </button>
      {next && !unlocked(best, next.id) && (
        <p className="w-full text-sm text-muted">Earn a star here to open {next.name}.</p>
      )}
    </ResultCard>
  ) : paused ? (
    <div className="rounded-md bg-surface p-5 text-center ring-1 ring-line">
      <p className="font-heading text-xl font-bold">Paused</p>
      <div className="mt-3 flex gap-2">
        <button type="button" className={ui.button} onClick={() => setPaused(false)}>
          Keep cooking
        </button>
        <button type="button" className={ui.quietButton} onClick={restart}>
          Start over
        </button>
        <button type="button" className={ui.quietButton} onClick={onExit}>
          All shops
        </button>
      </div>
    </div>
  ) : null;

  return (
    <KitchenStage
      key={round}
      driver={driver}
      overlay={overlay}
      onDone={(r) => {
        countPlay("momo-shop");
        setBest(saveBest(level, r.stars));
        setDone(r);
      }}
      extraHud={
        <button
          type="button"
          className={ui.quietButton}
          onClick={() => setPaused((p) => !p)}
          disabled={!!done}
        >
          {paused ? "Resume" : "Pause"}
        </button>
      }
    />
  );
}

// ---- online -----------------------------------------------------------------

/** Online kitchen: one connection, with voice and table talk beside the game. */
function OnlineGame({ onExit, initialCode }: { onExit: () => void; initialCode: string }) {
  const net = useMomoRoom();
  return (
    <>
      <OnlineKitchen onExit={onExit} initialCode={initialCode} net={net} />
      {net.conn.status === "in-room" && (
        <div className="mx-auto mt-4 max-w-md">
          <TableTalk
            lines={net.talk.lines}
            meId={net.talk.meId}
            onSay={net.talk.say}
            voice={net.voice}
            onReport={net.report}
          />
        </div>
      )}
    </>
  );
}

function OnlineKitchen({
  onExit,
  initialCode,
  net,
}: {
  onExit: () => void;
  initialCode: string;
  net: ReturnType<typeof useMomoRoom>;
}) {
  const [name, setName] = useState("");
  const [code, setCode] = useState(initialCode);
  const [level, setLevel] = useState(1);
  const [done, setDone] = useState<Results | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage
    setName(localStorage.getItem(NAME_KEY) ?? "");
  }, []);
  const remember = (n: string) => {
    try {
      localStorage.setItem(NAME_KEY, n);
    } catch {}
  };

  const room = net.room;
  const me = room?.mySeat ?? null;
  const isHost = me !== null && !!room?.seats[me]?.isHost;

  const meRef = useRef(me);
  useEffect(() => {
    meRef.current = me;
  }, [me]);

  // Predict between server updates so timers and walking look smooth.
  const local = useRef<{ base: number; s: GameState } | null>(null);
  const driver = useMemo<Driver>(
    () => ({
      get mySeat() {
        return meRef.current ?? -1;
      },
      frame(dt) {
        const snap = net.snapRef.current;
        if (!snap) return null;
        if (!local.current || local.current.base !== snap.at)
          local.current = { base: snap.at, s: snap.game };
        else if (performance.now() - snap.at < 300) local.current.s = step(local.current.s, dt);
        return local.current.s;
      },
      act: net.act,
      takeEvents: net.takeEvents,
    }),
    [net.snapRef, net.act, net.takeEvents],
  );

  const inGame = room?.stage === "playing" && net.gameKey !== "none";
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a new game clears the old result
    if (!net.gameKey.endsWith("done")) setDone(null);
  }, [net.gameKey]);

  if (!room) {
    const busy = net.conn.status === "connecting";
    return (
      <div className="grid gap-4 md:grid-cols-2">
        <div className={ui.panel}>
          <h2 className="font-heading text-xl font-bold">Cook with friends</h2>
          <p className="mt-1 text-sm text-muted">
            Open a kitchen and share the code. Up to 4 cooks; everyone works the same orders.
          </p>
          <label className="mt-4 block">
            <span className={ui.label}>Your name</span>
            <input
              className={`${ui.input} mt-1`}
              value={name}
              maxLength={16}
              placeholder="e.g. Subash"
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <div className="mt-4">
            <span className={ui.label}>Shop</span>
            <div className="mt-1 flex flex-wrap gap-2">
              {LEVELS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  className={ui.chip(level === l.id)}
                  onClick={() => setLevel(l.id)}
                >
                  {l.name}
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            className={`${ui.button} mt-4`}
            disabled={busy || !name.trim()}
            onClick={() => {
              remember(name.trim());
              void net.create(name.trim(), level);
            }}
          >
            Open a kitchen
          </button>
        </div>
        <div className={ui.panel}>
          <h2 className="font-heading text-xl font-bold">Join a kitchen</h2>
          <p className="mt-1 text-sm text-muted">Got a 4-letter code from a friend? Put it here.</p>
          <label className="mt-4 block">
            <span className={ui.label}>Code</span>
            <input
              className={`${ui.input} mt-1 font-mono text-lg uppercase tracking-[0.3em]`}
              value={code}
              maxLength={4}
              placeholder="ABCD"
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))}
            />
          </label>
          <button
            type="button"
            className={`${ui.button} mt-4`}
            disabled={busy || !name.trim() || code.length !== 4}
            onClick={() => {
              remember(name.trim());
              void net.join(name.trim(), code);
            }}
          >
            Join
          </button>
          {!name.trim() && (
            <p className="mt-2 text-sm text-muted">Type your name on the left first.</p>
          )}
        </div>
        {net.conn.status === "error" && (
          <p className={`${ui.error} md:col-span-2`}>{net.conn.message}</p>
        )}
        <div className="md:col-span-2">
          <button type="button" className={ui.quietButton} onClick={onExit}>
            ← Back
          </button>
        </div>
      </div>
    );
  }

  const invite =
    typeof window !== "undefined" ? `${window.location.origin}/momo-shop?room=${room.code}` : "";

  if (!inGame) {
    return (
      <div className={`${ui.panel} mx-auto max-w-xl`}>
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className={ui.label}>Kitchen code</div>
            <div className="font-mono text-4xl font-bold tracking-[0.3em]">{room.code}</div>
          </div>
          <button
            type="button"
            className={ui.quietButton}
            onClick={() => {
              void navigator.clipboard?.writeText(invite).then(() => setCopied(true));
            }}
          >
            {copied ? "Link copied" : "Copy invite link"}
          </button>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {room.seats.map((s, i) => (
            <div
              key={i}
              className="flex items-center gap-2 rounded-[5px] bg-surface-2 px-3 py-2 ring-1 ring-line"
            >
              <span
                className="inline-block h-3 w-3 rounded-full"
                style={{ background: SEAT_CSS[i] }}
              />
              {s ? (
                <span className={s.connected ? "" : "text-muted"}>
                  {s.name}
                  {s.isYou ? " (you)" : ""}
                  {s.isHost ? " · host" : ""}
                </span>
              ) : (
                <span className="text-muted">Free spot</span>
              )}
            </div>
          ))}
        </div>
        <div className="mt-4">
          <span className={ui.label}>Shop</span>
          <div className="mt-1 flex flex-wrap gap-2">
            {LEVELS.map((l) => (
              <button
                key={l.id}
                type="button"
                className={ui.chip(room.level === l.id)}
                disabled={!isHost}
                onClick={() => net.send("setLevel", { level: l.id })}
              >
                {l.name}
              </button>
            ))}
          </div>
          <p className="mt-1 text-sm text-muted">{getLevel(room.level).blurb}</p>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {isHost ? (
            <button type="button" className={ui.button} onClick={() => net.send("start")}>
              Open the shop
            </button>
          ) : (
            <p className="text-sm text-muted">Waiting for the host to open the shop.</p>
          )}
          <button type="button" className={ui.quietButton} onClick={net.leave}>
            Leave
          </button>
        </div>
        <p className="mt-3 text-sm text-muted">
          Tip: split the work. One folds, one steams or fries, one adds achar and serves. Pass trays
          on the shelf.
        </p>
        {net.notice && <p className={`${ui.error} mt-3`}>{net.notice}</p>}
      </div>
    );
  }

  const overlay = done ? (
    <ResultCard r={done} title={`${getLevel(room.level).name} · closing time`}>
      {isHost ? (
        <>
          <button type="button" className={ui.button} onClick={() => net.send("start")}>
            Cook again
          </button>
          <button type="button" className={ui.quietButton} onClick={() => net.send("again")}>
            Change shop
          </button>
        </>
      ) : (
        <p className="text-sm text-muted">The host picks what&apos;s next.</p>
      )}
      <button type="button" className={ui.quietButton} onClick={net.leave}>
        Leave
      </button>
    </ResultCard>
  ) : null;

  return (
    <div className="flex flex-col gap-2">
      {net.conn.status === "in-room" && net.conn.dropped && (
        <p className={ui.error}>Connection lost. Trying to get you back in…</p>
      )}
      <KitchenStage
        driver={driver}
        overlay={overlay}
        onDone={setDone}
        extraHud={<span className="text-sm text-muted">Code {room.code}</span>}
      />
    </div>
  );
}

// ---- menu -------------------------------------------------------------------

export function MomoShopGame() {
  const [mode, setMode] = useState<
    { kind: "menu" } | { kind: "solo"; level: number } | { kind: "online" }
  >({
    kind: "menu",
  });
  const [best, setBest] = useState<Best>({});
  const [inviteCode, setInviteCode] = useState("");

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- browser-only storage and URL */
    setBest(loadBest());
    const code = new URLSearchParams(window.location.search).get("room");
    if (code) {
      setInviteCode(
        code
          .toUpperCase()
          .replace(/[^A-Z]/g, "")
          .slice(0, 4),
      );
      setMode({ kind: "online" });
    } else if (sessionStorage.getItem("khelghar:momo:seat")) {
      setMode({ kind: "online" });
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  if (mode.kind === "solo") {
    return (
      <SoloGame
        key={mode.level}
        level={mode.level}
        onExit={() => setMode({ kind: "menu" })}
        onLevel={(level) => setMode({ kind: "solo", level })}
      />
    );
  }
  if (mode.kind === "online") {
    return <OnlineGame initialCode={inviteCode} onExit={() => setMode({ kind: "menu" })} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 md:grid-cols-3">
        {LEVELS.map((l) => {
          const open = unlocked(best, l.id);
          return (
            <button
              key={l.id}
              type="button"
              disabled={!open}
              onClick={() => setMode({ kind: "solo", level: l.id })}
              className="group flex flex-col rounded-md bg-surface p-4 text-left ring-1 ring-line transition hover:ring-accent disabled:cursor-not-allowed disabled:opacity-55"
            >
              <span className={ui.label}>Shop {l.id}</span>
              <span className="font-heading text-2xl font-bold">{l.name}</span>
              <span className="text-sm text-muted">{l.place}</span>
              <span className="mt-2 text-sm">{l.blurb}</span>
              <span className="mt-3 flex items-center justify-between">
                <Stars n={best[l.id] ?? 0} size="text-lg" />
                <span className="text-sm font-semibold text-accent">
                  {open ? "Cook solo →" : `Earn a star at ${getLevel(l.id - 1).name}`}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      <div className={`${ui.panel} flex flex-wrap items-center justify-between gap-3`}>
        <div>
          <h2 className="font-heading text-xl font-bold">Cook with friends</h2>
          <p className="text-sm text-muted">
            2 to 4 cooks in one kitchen, on your phones or laptops.
          </p>
        </div>
        <button type="button" className={ui.button} onClick={() => setMode({ kind: "online" })}>
          Open or join a kitchen
        </button>
      </div>
      <div className={`${ui.panel} text-sm`}>
        <h2 className="font-heading text-lg font-bold">How to cook</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>Read the order tickets at the top: filling and style.</li>
          <li>Pick the filling, then tap the fold table a few times to fold a plate of momo.</li>
          <li>
            Put it in the steamer (or the fryer). Take it out when the ring turns green, before it
            spoils.
          </li>
          <li>Add achar (and jhol, for jhol momo), then serve it at the window.</li>
          <li>Fast service earns tips. Customers who wait too long walk out.</li>
        </ol>
        <p className="mt-2 text-muted">
          Watch out for load shedding, a sneaky street dog, a big-tipping regular, and tourist
          buses.
        </p>
      </div>
    </div>
  );
}
