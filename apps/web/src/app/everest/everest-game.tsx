"use client";

import {
  atCamp,
  CHAT_MAX,
  type ChatLine,
  type ClientMessages,
  type Climber,
  CODE_LENGTH,
  canFixRope,
  cleanName,
  type DayChoice,
  DEATH_ZONE_FROM,
  type GameView,
  isActive,
  MAX_DAYS,
  MAX_STRENGTH,
  NAME_MAX,
  normalizeCode,
  type Plan,
  ROLE_INFO,
  ROLES,
  ROUTE,
  type Role,
  type RoleAction,
  START_SUPPLIES,
  SUMMIT,
  scoreClimb,
  suggestPlan,
  type TableView,
  type Weather,
} from "@khelghar/everest";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { lobbyUi } from "@/components/lobby/ui";
import { useTheme } from "@/components/theme/theme-provider";
import { playSound } from "@/lib/sound";
import { css, everestLook } from "./look";
import type { MountainView } from "./mountain-view";
import { useEverestTable } from "./use-everest-table";

const NAME_KEY = "khelghar:name";
const ROLE_KEY = "khelghar:everest:role";

type Send = <K extends keyof ClientMessages>(type: K, payload: ClientMessages[K]) => void;

/** Page pieces, built from the site theme's tokens. */
const ui = {
  panel: lobbyUi.panel,
  button: lobbyUi.button,
  quietButton: lobbyUi.quietButton,
  input: lobbyUi.input,
  chip: (on: boolean) =>
    `rounded-[4px] px-3.5 py-1.5 text-sm font-semibold ring-1 transition disabled:cursor-not-allowed disabled:opacity-40 ${
      on
        ? "bg-accent text-accent-fg ring-accent"
        : "bg-surface text-fg ring-line hover:ring-accent/60"
    }`,
  label: lobbyUi.label,
  notice: "rounded-[5px] bg-surface-2 px-4 py-2 text-sm text-fg ring-1 ring-accent/50",
  error: lobbyUi.error,
};

const PLAN_LABEL: Record<Plan, string> = { push: "Push on", rest: "Rest", camp: "Set up camp" };
const PLAN_HINT: Record<Plan, string> = {
  push: "Climb to the next stop. Costs strength, more in the wind.",
  rest: "Stay put and recover a little. Up high, rest barely helps.",
  camp: "Only at a camp. Recover well and sit out bad weather.",
};
const WEATHER_LABEL: Record<Weather, string> = { clear: "Clear", windy: "Windy", storm: "Storm" };

export function EverestGame() {
  const t = useEverestTable();
  const { conn, table, notice, clearNotice } = t;

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(clearNotice, 3500);
    return () => clearTimeout(id);
  }, [notice, clearNotice]);

  if (conn.status === "in-room" && table) {
    const game = table.game;
    return (
      <div className="space-y-4">
        {conn.dropped && <p className={ui.notice}>Connection lost. Getting your place back…</p>}
        {notice && <p className={ui.error}>{notice}</p>}
        {table.stage === "lobby" || !game ? (
          <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
            <Lobby table={table} send={t.send} />
            <div className="space-y-4">
              <Chat lines={t.chat} send={t.send} />
              <button className={`${ui.quietButton} w-full`} onClick={t.leave}>
                Leave the expedition
              </button>
            </div>
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[1fr_21rem]">
            <div className="min-w-0 space-y-4">
              <Play table={table} game={game} send={t.send} local={conn.mode === "local"} />
            </div>
            <div className="space-y-4">
              <Team table={table} game={game} />
              <Supplies game={game} />
              {conn.mode === "online" ? (
                <Chat lines={t.chat} send={t.send} />
              ) : (
                <Notes lines={t.chat} />
              )}
              <HowToPlay />
              <button className={`${ui.quietButton} w-full`} onClick={t.leave}>
                {conn.mode === "local" ? "Leave this climb" : "Leave the expedition"}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <Entry
      busy={conn.status === "connecting"}
      error={conn.status === "error" ? conn.message : null}
      onSolo={t.playSolo}
      onQuick={t.quick}
      onCreate={t.create}
      onJoin={t.join}
    />
  );
}

// ---- before the climb ---------------------------------------------------------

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
  onSolo: (name: string, role: Role) => void;
  onQuick: (name: string, role: Role) => void;
  onCreate: (name: string, role: Role) => void;
  onJoin: (name: string, role: Role, code: string) => void;
}) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [role, setRole] = useState<Role>("oxygen");

  useEffect(() => {
    const saved = localStorage.getItem(NAME_KEY);
    const savedRole = localStorage.getItem(ROLE_KEY) as Role | null;
    const fromLink = new URLSearchParams(window.location.search).get("room");
    /* eslint-disable react-hooks/set-state-in-effect -- reading browser-only storage once */
    if (saved) setName(saved);
    if (savedRole && ROLES.includes(savedRole)) setRole(savedRole);
    if (fromLink) setCode(normalizeCode(fromLink));
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  const clean = cleanName(name);
  const go = (fn: () => void) => {
    if (!clean) return;
    localStorage.setItem(NAME_KEY, clean);
    localStorage.setItem(ROLE_KEY, role);
    fn();
  };
  const submitJoin = (e: FormEvent) => {
    e.preventDefault();
    if (code.length === CODE_LENGTH) go(() => onJoin(clean, role, code));
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className={ui.panel}>
        <label className={ui.label} htmlFor="ev-name">
          Your name
        </label>
        <input
          id="ev-name"
          className={`${ui.input} mt-2 text-lg`}
          placeholder="What should your team call you?"
          maxLength={NAME_MAX}
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="nickname"
        />
        <p className={`${ui.label} mt-4`}>Your role</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {ROLES.map((r) => (
            <button
              type="button"
              key={r}
              onClick={() => setRole(r)}
              className={`flex items-start gap-3 rounded-[5px] p-3 text-left ring-1 transition ${
                role === r ? "bg-surface-2 ring-accent" : "bg-bg ring-line hover:ring-accent/60"
              }`}
            >
              <RoleDot role={r} />
              <span>
                <span className="block font-semibold">{ROLE_INFO[r].name}</span>
                <span className="block text-sm text-muted">{ROLE_INFO[r].short}</span>
              </span>
            </button>
          ))}
        </div>
        {!clean && <p className="mt-3 text-sm text-muted">Type your name to start.</p>}
      </div>

      {error && <p className={ui.error}>{error}</p>}

      <div className="grid gap-4 md:grid-cols-2">
        <div className={`${ui.panel} flex flex-col gap-3`}>
          <h2 className="text-lg font-bold">Climb solo</h2>
          <p className="flex-1 text-sm text-muted">
            Bot climbers take the other three roles. About ten minutes a climb.
          </p>
          <button
            className={ui.button}
            disabled={!clean || busy}
            onClick={() => go(() => onSolo(clean, role))}
          >
            Start climbing
          </button>
        </div>
        <div className={`${ui.panel} flex flex-col gap-3`}>
          <h2 className="text-lg font-bold">Quick play</h2>
          <p className="flex-1 text-sm text-muted">
            Join other climbers looking for a team. Bots fill any role nobody takes.
          </p>
          <button
            className={ui.button}
            disabled={!clean || busy}
            onClick={() => go(() => onQuick(clean, role))}
          >
            {busy ? "Connecting…" : "Find a team"}
          </button>
        </div>
        <div className={`${ui.panel} flex flex-col gap-3`}>
          <h2 className="text-lg font-bold">Climb with friends</h2>
          <p className="flex-1 text-sm text-muted">
            Get a code and share it. You start when your team is ready.
          </p>
          <button
            className={ui.button}
            disabled={!clean || busy}
            onClick={() => go(() => onCreate(clean, role))}
          >
            Make a private expedition
          </button>
        </div>
        <form className={`${ui.panel} flex flex-col gap-3`} onSubmit={submitJoin}>
          <h2 className="text-lg font-bold">Join with a code</h2>
          <input
            className={`${ui.input} text-center font-mono text-xl tracking-[0.4em] uppercase`}
            placeholder="CODE"
            value={code}
            onChange={(e) => setCode(normalizeCode(e.target.value))}
            aria-label="Expedition code"
          />
          <button className={ui.button} disabled={!clean || busy || code.length !== CODE_LENGTH}>
            Join
          </button>
        </form>
      </div>
    </div>
  );
}

function Lobby({ table, send }: { table: TableView; send: Send }) {
  const me = table.mySeat === null ? null : table.seats[table.mySeat];
  const isHost = !!me?.isHost;
  const [copied, setCopied] = useState(false);
  const link =
    typeof window === "undefined" ? "" : `${window.location.origin}/everest?room=${table.code}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };
  const humans = table.seats.filter((s) => s?.kind === "human").length;
  return (
    <div className={`${ui.panel} space-y-4`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className={ui.label}>Expedition code</p>
          <p className="font-mono text-4xl font-bold tracking-[0.3em]">{table.code}</p>
        </div>
        <button className={ui.quietButton} onClick={copy}>
          {copied ? "Link copied" : "Copy invite link"}
        </button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {ROLES.map((r, i) => {
          const s = table.seats[i];
          return (
            <div
              key={r}
              className="flex items-center gap-3 rounded-[5px] bg-bg p-3 ring-1 ring-line"
            >
              <RoleDot role={r} />
              <div className="min-w-0 flex-1">
                <p className={ui.label}>{ROLE_INFO[r].name}</p>
                <p className="truncate font-semibold">
                  {s ? (
                    <>
                      {s.name}
                      {s.isYou && <span className="text-muted"> (you)</span>}
                      {s.isHost && <span className="text-muted"> · leader</span>}
                    </>
                  ) : (
                    <span className="text-muted">Open, a bot will climb</span>
                  )}
                </p>
              </div>
              {!s && (
                <button className={ui.quietButton} onClick={() => send("takeRole", { role: r })}>
                  Take
                </button>
              )}
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {isHost ? (
          <button className={ui.button} onClick={() => send("start", {})}>
            Start the climb{humans < 4 ? " (bots fill the rest)" : ""}
          </button>
        ) : (
          <p className="text-sm text-muted">
            The expedition leader starts the climb when everyone is in.
          </p>
        )}
      </div>
    </div>
  );
}

// ---- the climb ------------------------------------------------------------------

function Play({
  table,
  game,
  send,
  local,
}: {
  table: TableView;
  game: GameView;
  send: Send;
  local: boolean;
}) {
  const myId = table.mySeat === null ? null : String(table.mySeat);
  const me = myId === null ? null : (game.climbers.find((c) => c.id === myId) ?? null);
  useClimbSounds(game);
  const here = ROUTE[game.position];
  const over = game.phase === "won" || game.phase === "lost";
  const deathZone = game.position >= DEATH_ZONE_FROM;

  return (
    <>
      <div className={`${ui.panel} flex flex-wrap items-center gap-x-6 gap-y-2`}>
        <div>
          <p className={ui.label}>Day</p>
          <p className="text-xl font-bold">
            {game.day} <span className="text-base font-normal text-muted">of {game.maxDays}</span>
          </p>
        </div>
        <div>
          <p className={ui.label}>Weather today</p>
          <p className="flex items-center gap-1.5 text-xl font-bold">
            <WeatherIcon w={game.today} /> {WEATHER_LABEL[game.today]}
          </p>
        </div>
        <div className="min-w-0">
          <p className={ui.label}>Team is at</p>
          <p className="truncate text-xl font-bold">
            {here.name}{" "}
            <span className="text-base font-normal text-muted">
              {here.altitude.toLocaleString("en")} m
            </span>
          </p>
        </div>
        {deathZone && !over && (
          <p className="rounded-[4px] bg-danger/10 px-3 py-1 text-sm font-semibold text-danger ring-1 ring-danger/40">
            Death zone: a bottle of oxygen each, every day
          </p>
        )}
      </div>

      <Mountain game={game} />

      {game.phase === "planning" && me && isActive(me) && (
        <PlanPanel table={table} game={game} me={me} send={send} />
      )}
      {game.phase === "planning" && me && !isActive(me) && (
        <div className={ui.panel}>
          <p className="font-semibold">You turned back on day {me.turnedBack}.</p>
          <p className="text-sm text-muted">
            You&apos;re safe at Base Camp. Cheer your team on from here.
          </p>
        </div>
      )}
      {game.phase === "report" && <Report table={table} game={game} send={send} local={local} />}
      {over && <End table={table} game={game} send={send} local={local} />}
    </>
  );
}

function Mountain({ game }: { game: GameView }) {
  const { theme } = useTheme();
  const boxRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<MountainView | null>(null);
  const themeRef = useRef(theme);
  const [mounted, setMounted] = useState(0);

  useEffect(() => {
    themeRef.current = theme;
    viewRef.current?.setTheme(theme);
  }, [theme]);

  useEffect(() => {
    let view: MountainView | null = null;
    let dead = false;
    import("./mountain-view").then(({ MountainView }) => {
      if (dead || !boxRef.current) return;
      view = new MountainView(themeRef.current);
      viewRef.current = view;
      view.mount(boxRef.current).then(() => !dead && setMounted((n) => n + 1));
    });
    return () => {
      dead = true;
      view?.destroy();
      viewRef.current = null;
    };
  }, []);

  useEffect(() => {
    viewRef.current?.show({
      position: game.position,
      fixed: game.fixed,
      weather: game.today,
      climbers: game.climbers.map((c) => ({ role: c.role, active: isActive(c) })),
      showNext: game.phase === "planning",
    });
  }, [game, mounted]);

  return (
    <div className="overflow-hidden rounded-md ring-1 ring-line">
      <div
        ref={boxRef}
        className="h-[300px] w-full sm:h-[400px]"
        aria-label="The mountain and the team's position"
      />
    </div>
  );
}

function PlanPanel({
  table,
  game,
  me,
  send,
}: {
  table: TableView;
  game: GameView;
  me: Climber;
  send: Send;
}) {
  const mine = game.choices[me.id];
  const ready = !!game.ready[me.id];
  const plan = mine?.plan;
  const action = mine?.action ?? null;
  const choose = (next: Partial<DayChoice>) =>
    send("choose", {
      plan: next.plan ?? plan ?? suggestPlan(game),
      action: "action" in next ? next.action! : action,
    });
  const left = useCountdown(table.deadline);
  const team = game.climbers.filter(isActive);

  return (
    <div className={`${ui.panel} space-y-4`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">Plan day {game.day}</h2>
        {left !== null && <p className="text-sm text-muted">{left}s to decide</p>}
      </div>

      <div>
        <p className={ui.label}>Your vote for the team</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {(["push", "rest", "camp"] as Plan[]).map((p) => {
            const disabled = ready || (p === "camp" && !atCamp(game.position));
            return (
              <button
                key={p}
                disabled={disabled}
                onClick={() => choose({ plan: p })}
                className={`rounded-[5px] p-3 text-left ring-1 transition disabled:cursor-not-allowed disabled:opacity-40 ${
                  plan === p
                    ? "bg-accent text-accent-fg ring-accent"
                    : "bg-bg ring-line hover:ring-accent/60"
                }`}
              >
                <span className="block font-semibold">{PLAN_LABEL[p]}</span>
                <span className={`block text-xs ${plan === p ? "opacity-85" : "text-muted"}`}>
                  {p === "push" && game.position < SUMMIT
                    ? `To ${ROUTE[game.position + 1].name}. `
                    : ""}
                  {PLAN_HINT[p]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <RoleActions
        game={game}
        me={me}
        action={action}
        disabled={ready}
        onAction={(a) => choose({ action: a })}
      />

      <div className="flex flex-wrap items-center gap-3">
        {ready ? (
          <button className={ui.quietButton} onClick={() => send("ready", { ready: false })}>
            Change my mind
          </button>
        ) : (
          <button
            className={ui.button}
            disabled={!plan}
            onClick={() => send("ready", { ready: true })}
          >
            {plan ? `Lock in: ${PLAN_LABEL[plan]}` : "Vote first"}
          </button>
        )}
        <div className="flex flex-wrap gap-1.5">
          {team.map((c) => (
            <span
              key={c.id}
              className={`rounded-[4px] px-2.5 py-1 text-xs ring-1 ${game.ready[c.id] ? "bg-surface-2 ring-accent/60" : "ring-line text-muted"}`}
            >
              {c.name}: {game.choices[c.id] ? PLAN_LABEL[game.choices[c.id].plan] : "thinking"}
              {game.ready[c.id] ? " ✓" : ""}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function RoleActions({
  game,
  me,
  action,
  disabled,
  onAction,
}: {
  game: GameView;
  me: Climber;
  action: RoleAction | null;
  disabled: boolean;
  onAction: (a: RoleAction | null) => void;
}) {
  const team = game.climbers.filter(isActive);
  const wrap = (title: string, body: ReactNode) => (
    <div className="rounded-[5px] bg-bg p-3 ring-1 ring-line">
      <p className="flex items-center gap-2">
        <RoleDot role={me.role} small />
        <span className={ui.label}>
          {ROLE_INFO[me.role].name}: {title}
        </span>
      </p>
      <div className="mt-2">{body}</div>
    </div>
  );

  if (me.role === "oxygen") {
    const chosen = action?.kind === "giveBottle" ? action.to : null;
    return wrap(
      `hand out a spare bottle (${game.supplies.oxygen} left)`,
      <>
        <div className="flex flex-wrap gap-2">
          <button className={ui.chip(!chosen)} disabled={disabled} onClick={() => onAction(null)}>
            Nobody today
          </button>
          {team.map((c) => (
            <button
              key={c.id}
              className={ui.chip(chosen === c.id)}
              disabled={disabled || game.supplies.oxygen <= 0}
              onClick={() => onAction({ kind: "giveBottle", to: c.id })}
            >
              {c.id === me.id ? "Myself" : c.name} ({c.bottles})
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted">
          From the South Col up, everyone needs a bottle a day. A spare stays with that climber even
          if you have to turn back.
        </p>
      </>,
    );
  }
  if (me.role === "rope") {
    const next = game.position < SUMMIT ? ROUTE[game.position + 1] : null;
    const can = canFixRope(game);
    const on = action?.kind === "fixRope";
    const nextHard = ROUTE.findIndex((s, i) => i > game.position && s.hard && !game.fixed[i]);
    return wrap(
      `fix ropes (${game.supplies.rope} left)`,
      can ? (
        <>
          <div className="flex flex-wrap gap-2">
            <button
              className={ui.chip(on)}
              disabled={disabled}
              onClick={() => onAction({ kind: "fixRope" })}
            >
              Fix the {next!.name}
            </button>
            <button className={ui.chip(!on)} disabled={disabled} onClick={() => onAction(null)}>
              Not today
            </button>
          </div>
          <p className="mt-2 text-xs text-muted">
            Unfixed, it&apos;s slow and climbers can slip. Ropes can&apos;t be fixed in a storm.
          </p>
        </>
      ) : (
        <p className="text-sm text-muted">
          {game.supplies.rope <= 0
            ? "No rope left."
            : nextHard > 0
              ? `Next hard section: ${ROUTE[nextHard].name}. Fix it from the stop just below.`
              : "Every hard section ahead is fixed."}
        </p>
      ),
    );
  }
  if (me.role === "medic") {
    const chosen = action?.kind === "treat" ? action.target : null;
    return wrap(
      `treat someone (${game.supplies.medkit} kit uses left)`,
      <>
        <div className="flex flex-wrap gap-2">
          <button className={ui.chip(!chosen)} disabled={disabled} onClick={() => onAction(null)}>
            Nobody today
          </button>
          {team.map((c) => (
            <button
              key={c.id}
              className={ui.chip(chosen === c.id)}
              disabled={disabled || game.supplies.medkit <= 0}
              onClick={() => onAction({ kind: "treat", target: c.id })}
            >
              {c.id === me.id ? "Myself" : c.name}
              {c.frostbite ? " · frostbite" : ""}
              {c.sick ? " · sick" : ""}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted">
          Treatment clears frostbite and sickness and gives back a little strength.
        </p>
      </>,
    );
  }
  return wrap(
    "the weather ahead",
    <>
      <div className="flex flex-wrap gap-3">
        {(game.forecast ?? []).map((w, i) => (
          <span
            key={i}
            className="flex items-center gap-1.5 rounded-[4px] bg-surface px-3 py-1 text-sm ring-1 ring-line"
          >
            <WeatherIcon w={w} /> Day {game.day + i + 1}: {WEATHER_LABEL[w]}
          </span>
        ))}
        {(game.forecast ?? []).length === 0 && (
          <span className="text-sm text-muted">The season ends after today.</span>
        )}
      </div>
      <p className="mt-2 text-xs text-muted">
        Only you can see this. Tell your team in the chat. Your vote breaks ties, and you make
        accidents less likely.
      </p>
    </>,
  );
}

function Report({
  table,
  game,
  send,
  local,
}: {
  table: TableView;
  game: GameView;
  send: Send;
  local: boolean;
}) {
  const r = game.reports.at(-1);
  const left = useCountdown(table.deadline);
  const pressed = table.mySeat !== null && table.continued.includes(table.mySeat);
  if (!r) return null;
  return (
    <div className={`${ui.panel} space-y-3`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">
          Day {r.day}:{" "}
          {r.to > r.from ? `up to ${ROUTE[r.to].name}` : PLAN_LABEL[r.plan].toLowerCase()}
        </h2>
        <span className="flex items-center gap-1.5 text-sm text-muted">
          <WeatherIcon w={r.weather} /> {WEATHER_LABEL[r.weather]}
        </span>
      </div>
      <ul className="space-y-1.5">
        {r.lines.map((l, i) => (
          <li key={i} className={/turned back|no oxygen/.test(l) ? "text-danger" : ""}>
            {l}
          </li>
        ))}
      </ul>
      <div className="flex items-center gap-3">
        <button className={ui.button} disabled={pressed} onClick={() => send("continue", {})}>
          {pressed ? "Waiting for the team" : `On to day ${r.day + 1}`}
        </button>
        {!local && left !== null && <span className="text-sm text-muted">Next day in {left}s</span>}
      </div>
    </div>
  );
}

function End({
  table,
  game,
  send,
  local,
}: {
  table: TableView;
  game: GameView;
  send: Send;
  local: boolean;
}) {
  const score = scoreClimb(game);
  const r = game.reports.at(-1);
  const isHost = table.mySeat !== null && table.seats[table.mySeat]?.isHost;
  const won = game.phase === "won";
  return (
    <div className={`${ui.panel} space-y-3`}>
      <h2 className="text-2xl font-bold">
        {won
          ? "Summit!"
          : game.lostReason === "days"
            ? "The season is over"
            : "The team turned back"}
      </h2>
      {won ? (
        <p>
          <span className="text-2xl text-accent" aria-label={`${score.stars} of 3 stars`}>
            {"★".repeat(score.stars)}
            <span className="text-muted">{"★".repeat(3 - score.stars)}</span>
          </span>{" "}
          {score.summited} of 4 climbers on top, with {score.daysLeft}{" "}
          {score.daysLeft === 1 ? "day" : "days"} to spare. {score.points} points.
        </p>
      ) : (
        <p className="text-muted">
          The team reached {ROUTE[game.position].name} (
          {ROUTE[game.position].altitude.toLocaleString("en")} m). Every climb is different: try
          another.
        </p>
      )}
      {r && (
        <ul className="space-y-1 text-sm text-muted">
          {r.lines.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      )}
      {(local || isHost) && (
        <button className={ui.button} onClick={() => send("playAgain", {})}>
          {local ? "Back to base camp" : "New climb with this team"}
        </button>
      )}
    </div>
  );
}

// ---- side panels ------------------------------------------------------------------

function Team({ table, game }: { table: TableView; game: GameView }) {
  return (
    <div className={`${ui.panel} space-y-3`}>
      <p className={ui.label}>The team</p>
      {game.climbers.map((c) => {
        const seat = table.seats[Number(c.id)];
        const out = !isActive(c);
        return (
          <div key={c.id} className={`flex gap-3 ${out ? "opacity-55" : ""}`}>
            <RoleDot role={c.role} />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="truncate font-semibold">{c.name}</span>
                <span className="text-xs text-muted">
                  {ROLE_INFO[c.role].name}
                  {seat?.isYou ? " · you" : c.isBot ? " · bot" : ""}
                  {seat && !seat.connected ? " · away" : ""}
                </span>
              </p>
              {out ? (
                <p className="text-xs text-muted">Turned back on day {c.turnedBack}</p>
              ) : (
                <>
                  <Strength value={c.strength} />
                  <p className="mt-1 flex flex-wrap gap-1.5 text-xs">
                    {c.summited && <Tag tone="accent">On the summit</Tag>}
                    {c.frostbite && <Tag tone="danger">Frostbite</Tag>}
                    {c.sick && <Tag tone="danger">Altitude sickness</Tag>}
                    {c.bottles > 0 && <Tag>{c.bottles} spare O₂</Tag>}
                  </p>
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Supplies({ game }: { game: GameView }) {
  const holder = (role: Role) => game.climbers.find((c) => c.role === role);
  const rows: { role: Role; label: string; value: number; of: number }[] = [
    {
      role: "oxygen",
      label: "Oxygen bottles",
      value: game.supplies.oxygen,
      of: START_SUPPLIES.oxygen,
    },
    { role: "rope", label: "Rope coils", value: game.supplies.rope, of: START_SUPPLIES.rope },
    { role: "medic", label: "Medical kit", value: game.supplies.medkit, of: START_SUPPLIES.medkit },
  ];
  return (
    <div className={`${ui.panel} space-y-2`}>
      <p className={ui.label}>Supplies</p>
      {rows.map((r) => {
        const h = holder(r.role);
        const lost = h && !isActive(h);
        return (
          <div key={r.role} className="flex items-center justify-between gap-2 text-sm">
            <span className="flex items-center gap-2">
              <RoleDot role={r.role} small /> {r.label}
            </span>
            <span className={lost ? "text-danger" : "font-semibold"}>
              {lost ? "gone with " + h!.name : `${r.value} / ${r.of}`}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function HowToPlay() {
  return (
    <details className={`${ui.panel} text-sm`}>
      <summary className="cursor-pointer font-semibold">How to play</summary>
      <ul className="mt-2 list-disc space-y-1.5 pl-5 text-muted">
        <li>
          Reach the summit within {MAX_DAYS} days, before the monsoon. One climber on top wins it
          for the team.
        </li>
        <li>
          Each day everyone votes: push on, rest, or set up camp (camps only). Most votes wins; the
          guide breaks ties.
        </li>
        <li>Climbers who run out of strength turn back, and take what they carry with them.</li>
        <li>
          From the South Col up, everyone needs a bottle of oxygen a day. Without one, strength
          drops fast.
        </li>
        <li>
          The Icefall, Lhotse Face, Yellow Band and Hillary Step are risky until the rope fixer
          fixes them.
        </li>
        <li>The medic treats frostbite and sickness. The guide sees two days of weather ahead.</li>
      </ul>
    </details>
  );
}

function Notes({ lines }: { lines: ChatLine[] }) {
  const recent = lines.slice(-6);
  if (recent.length === 0) return null;
  return (
    <div className={`${ui.panel} space-y-1 text-sm`}>
      <p className={ui.label}>Team talk</p>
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
      <p className={ui.label}>Team radio</p>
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

// ---- little pieces ----------------------------------------------------------------

function RoleDot({ role, small }: { role: Role; small?: boolean }) {
  const { theme } = useTheme();
  const color = css(everestLook(theme).roles[role]);
  const size = small ? "h-3 w-3" : "mt-1 h-4 w-4";
  return (
    <span
      className={`${size} shrink-0 rounded-full ring-2 ring-fg/70`}
      style={{ background: color }}
      aria-hidden
    />
  );
}

function Strength({ value }: { value: number }) {
  return (
    <div className="mt-1 flex gap-1" aria-label={`Strength ${value} of ${MAX_STRENGTH}`}>
      {Array.from({ length: MAX_STRENGTH }, (_, i) => (
        <span
          key={i}
          className={`h-2 flex-1 rounded-full ${i < value ? (value <= 2 ? "bg-danger" : "bg-accent") : "bg-surface-2 ring-1 ring-line"}`}
        />
      ))}
    </div>
  );
}

function Tag({ children, tone }: { children: ReactNode; tone?: "danger" | "accent" }) {
  const cls =
    tone === "danger"
      ? "bg-danger/10 text-danger ring-danger/40"
      : tone === "accent"
        ? "bg-accent text-accent-fg ring-accent"
        : "bg-surface-2 text-fg ring-line";
  return <span className={`rounded-[4px] px-2 py-0.5 ring-1 ${cls}`}>{children}</span>;
}

function WeatherIcon({ w }: { w: Weather }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden
    >
      {w === "clear" && (
        <>
          <circle cx="12" cy="12" r="4" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
            <line
              key={a}
              x1={12 + 7 * Math.cos((a * Math.PI) / 180)}
              y1={12 + 7 * Math.sin((a * Math.PI) / 180)}
              x2={12 + 9.5 * Math.cos((a * Math.PI) / 180)}
              y2={12 + 9.5 * Math.sin((a * Math.PI) / 180)}
            />
          ))}
        </>
      )}
      {w === "windy" && (
        <>
          <path d="M3 9h11a3 3 0 1 0-3-3" />
          <path d="M3 13h15a3 3 0 1 1-3 3" />
          <path d="M3 17h7" />
        </>
      )}
      {w === "storm" && (
        <>
          <path d="M7 15a4 4 0 0 1 .5-8 5 5 0 0 1 9.5 1.5A3.5 3.5 0 0 1 17 15H7z" />
          <path d="M8 19l.01 0M12 20l.01 0M16 19l.01 0M10 22l.01 0M14 22l.01 0" />
        </>
      )}
    </svg>
  );
}

function useCountdown(deadline: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadline === null) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [deadline]);
  if (deadline === null) return null;
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

/** Theme sounds: a step up, someone turning back, the summit. */
function useClimbSounds(game: GameView) {
  const { theme, soundOn } = useTheme();
  const seen = useRef(game.reports.length);
  useEffect(() => {
    if (game.reports.length <= seen.current) {
      seen.current = game.reports.length;
      return;
    }
    seen.current = game.reports.length;
    if (!soundOn) return;
    const r = game.reports.at(-1)!;
    if (game.phase === "won") playSound(theme.sounds.win);
    else if (r.lines.some((l) => l.includes("turned back"))) playSound(theme.sounds.capture);
    else if (r.to > r.from) playSound(theme.sounds.move);
    else playSound(theme.sounds.place, 0.6);
  }, [game.reports.length, game.phase, game.reports, theme, soundOn]);
}
