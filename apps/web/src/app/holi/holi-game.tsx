"use client";

import {
  CHAT_MAX,
  type ChatLine,
  type ClientMessages,
  DEFAULT_TEAM_SIZE,
  type MatchResult,
  PAINTABLE_COUNT,
  RULES,
  SEATS_PER_TEAM,
  type Snapshot,
  type TableView,
  TEAM_NAMES,
  TEAM_SIZES,
  type Team,
  type TeamSize,
} from "@khelghar/holi";
import { useCallback, useEffect, useRef, useState } from "react";

import { ChoiceRow, PlayModes } from "@/components/lobby/play-modes";
import { lobbyUi } from "@/components/lobby/ui";
import { WaitingRoom } from "@/components/lobby/waiting-room";
import { useTheme } from "@/components/theme/theme-provider";
import { VoiceChat } from "@/components/voice/voice-chat";
import type { JoinRequest } from "@/lib/game-server";
import { playSound } from "@/lib/sound";
import type { ArenaView } from "./arena-view";
import { css, HOLI_SOUNDS, holiLook } from "./look";
import { type Controls, useHoli } from "./use-holi";
import type { ClientWorld } from "./world";

type Send = <K extends keyof ClientMessages>(type: K, payload: ClientMessages[K]) => void;

/** Page pieces, built from the site theme's tokens. */
const ui = {
  panel: lobbyUi.panel,
  button: lobbyUi.button,
  quietButton: lobbyUi.quietButton,
  input: lobbyUi.input,
  chip: (on: boolean) =>
    `rounded-[4px] px-4 py-1.5 text-sm font-semibold ring-1 transition ${
      on
        ? "bg-accent text-accent-fg ring-accent"
        : "bg-surface text-fg ring-line hover:ring-accent/60"
    }`,
  label: lobbyUi.label,
  notice: "rounded-[5px] bg-surface-2 px-4 py-2 text-sm text-fg ring-1 ring-accent/50",
  error: lobbyUi.error,
};

const pct = (n: number) => `${Math.round(n * 100)}%`;
const clockText = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function HoliGame() {
  const h = useHoli();
  const { conn, table, notice, clearNotice } = h;

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(clearNotice, 4000);
    return () => window.clearTimeout(id);
  }, [notice, clearNotice]);

  const inRoom = conn.status === "in-room" && table;
  const online = conn.status === "in-room" && conn.mode === "online";

  if (!inRoom) {
    return (
      <Entry
        busy={conn.status === "connecting"}
        error={conn.status === "error" ? conn.message : null}
        onEnter={h.enter}
      />
    );
  }

  const side = online && (
    <div className="space-y-4">
      <VoiceChat grant={h.voice} onReport={h.report} />
      <Chat lines={h.chat} send={h.send} />
    </div>
  );

  return (
    <div className="space-y-4">
      {notice && <p className={ui.notice}>{notice}</p>}
      {conn.dropped && <p className={ui.notice}>Connection lost. Getting your place back…</p>}
      {table.stage === "lobby" ? (
        <div className="mx-auto grid max-w-5xl gap-4 lg:grid-cols-[1fr_18rem]">
          {h.lobby && h.lobby.mode === "quick" ? (
            <div className="space-y-4">
              <WaitingRoom
                lobby={h.lobby}
                gameName="Holi Colour Battle"
                onStartWithBots={h.startWithBots}
              />
              <button className={ui.quietButton} onClick={h.leave}>
                Leave
              </button>
            </div>
          ) : (
            <Lobby table={table} local={!online} send={h.send} onLeave={h.leave} />
          )}
          {side}
        </div>
      ) : (
        <>
          <Match
            table={table}
            world={h.world}
            local={!online}
            send={h.send}
            setControls={h.setControls}
            onLeave={h.leave}
            chat={h.chat}
          />
          {online && (
            <div className="mx-auto max-w-md">
              <VoiceChat grant={h.voice} onReport={h.report} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ---- entry -----------------------------------------------------------------

function Entry({
  busy,
  error,
  onEnter,
}: {
  busy: boolean;
  error: string | null;
  onEnter: (req: JoinRequest, name: string, size: TeamSize, team: Team) => void;
}) {
  const [size, setSize] = useState<TeamSize>(DEFAULT_TEAM_SIZE);
  const [team, setTeam] = useState<Team>(0);
  const sizeRow = (
    <ChoiceRow
      label="Team size"
      value={size}
      choices={TEAM_SIZES.map((n) => ({ id: n, label: `${n} vs ${n}` }))}
      onChange={setSize}
    />
  );
  const colourRow = (
    <ChoiceRow
      label="Your colour"
      value={team}
      choices={([0, 1] as Team[]).map((t) => ({ id: t, label: TEAM_NAMES[t] }))}
      onChange={setTeam}
    />
  );

  return (
    <div className="space-y-4">
      <PlayModes
        busy={busy}
        error={error}
        onEnter={(req, name) => onEnter(req, name, size, team)}
        soloOptions={
          <>
            {sizeRow}
            {colourRow}
          </>
        }
        friendsOptions={sizeRow}
        soloText="You with bot friends against bot rivals, right here. No waiting."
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
      <summary className="cursor-pointer font-semibold">How to play</summary>
      <ul className="mt-3 list-disc space-y-1.5 pl-5">
        <li>
          Three minutes on the clock. When it runs out, the team whose colour covers more of the
          square wins.
        </li>
        <li>
          Spray with your pichkari to paint the ground and soak rivals. Throw colour balloons for a
          big splash.
        </li>
        <li>
          Soaked, or hit by a balloon? You&apos;re dizzy for a few seconds: slow, wobbly and unable
          to throw.
        </li>
        <li>Your tank refills on your own colour, and fast at the stone water spouts.</li>
        <li>
          Keyboard: move with WASD or the arrows, aim with the mouse, hold the left button to spray,
          right-click or Space to throw a balloon. Phone: left thumb moves, right thumb aims and
          sprays, tap the balloon to throw.
        </li>
      </ul>
    </details>
  );
}

// ---- private room lobby ------------------------------------------------------

function Lobby({
  table,
  local,
  send,
  onLeave,
}: {
  table: TableView;
  local: boolean;
  send: Send;
  onLeave: () => void;
}) {
  const { theme } = useTheme();
  const look = holiLook(theme);
  const me = table.mySeat === null ? null : table.seats[table.mySeat];
  const isHost = !!me?.isHost;
  const myTeam: Team | null = table.mySeat === null ? null : table.mySeat < SEATS_PER_TEAM ? 0 : 1;
  const [copied, setCopied] = useState(false);
  const link =
    typeof window === "undefined" ? "" : `${window.location.origin}/holi?room=${table.code}`;

  return (
    <div className="space-y-4">
      <div className={`${ui.panel} flex flex-wrap items-center justify-between gap-3`}>
        {local ? (
          <div>
            <p className={ui.label}>Playing on this device</p>
            <p className="text-lg font-semibold">You with bots</p>
          </div>
        ) : (
          <div>
            <p className={ui.label}>Room code</p>
            <p className="font-mono text-3xl font-bold tracking-[0.3em]">{table.code}</p>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {!local && (
            <button
              className={ui.quietButton}
              onClick={() => {
                void navigator.clipboard?.writeText(link).then(() => setCopied(true));
              }}
            >
              {copied ? "Link copied" : "Copy invite link"}
            </button>
          )}
          <button className={ui.quietButton} onClick={onLeave}>
            Leave
          </button>
        </div>
      </div>

      <div className={ui.panel}>
        <p className={ui.label}>Team size {isHost ? "" : "(the host picks)"}</p>
        <div className="mt-2 flex gap-2">
          {TEAM_SIZES.map((n) => (
            <button
              key={n}
              className={ui.chip(table.teamSize === n)}
              disabled={!isHost}
              onClick={() => send("setSize", { size: n })}
            >
              {n} vs {n}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {([0, 1] as Team[]).map((t) => (
          <div
            key={t}
            className={ui.panel}
            style={{ boxShadow: `inset 0 4px 0 ${css(look.team[t])}` }}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-lg font-semibold">
                <span
                  className="mr-2 inline-block size-3 rounded-full"
                  style={{ background: css(look.team[t]) }}
                />
                Team {TEAM_NAMES[t]}
              </h3>
              {myTeam !== null && myTeam !== t && (
                <button className={ui.quietButton} onClick={() => send("setTeam", { team: t })}>
                  Switch here
                </button>
              )}
            </div>
            <ul className="mt-3 space-y-2">
              {Array.from({ length: table.teamSize }, (_, k) => {
                const s = table.seats[t * SEATS_PER_TEAM + k];
                return (
                  <li
                    key={k}
                    className="flex items-center justify-between rounded-[5px] bg-bg px-3 py-2 ring-1 ring-line"
                  >
                    <span className={s ? "font-semibold" : "text-muted"}>
                      {s ? s.name : "A bot plays here"}
                      {s?.isYou && <span className="ml-2 text-xs text-muted">(you)</span>}
                    </span>
                    <span className="text-xs text-muted">
                      {s?.isHost ? "Host" : ""}
                      {s && !s.connected ? " away" : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      <div className="flex justify-center">
        {isHost ? (
          <button className={ui.button} onClick={() => send("start", {})}>
            Start the match
          </button>
        ) : (
          <p className="text-muted">Waiting for the host to start…</p>
        )}
      </div>
    </div>
  );
}

function Chat({ lines, send }: { lines: ChatLine[]; send: Send }) {
  const [text, setText] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [lines]);
  return (
    <div className={`${ui.panel} flex max-h-[28rem] flex-col`}>
      <p className={ui.label}>Chat</p>
      <div ref={box} className="mt-2 flex-1 space-y-1 overflow-y-auto text-sm">
        {lines.map((l) => (
          <p key={l.id} className={l.seat === null ? "text-muted italic" : ""}>
            {l.seat !== null && <span className="font-semibold">{l.name}: </span>}
            {l.text}
          </p>
        ))}
      </div>
      <form
        className="mt-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          send("chat", { text });
          setText("");
        }}
      >
        <input
          className={ui.input}
          placeholder="Say something"
          maxLength={CHAT_MAX}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </form>
    </div>
  );
}

// ---- the match ---------------------------------------------------------------

interface Hud {
  phase: Snapshot["phase"];
  clock: number;
  share: [number, number];
  water: number;
  soak: number;
  dizzy: number;
  team: Team | null;
}

interface Stick {
  id: number;
  ox: number;
  oy: number;
  x: number;
  y: number;
}

const STICK_MAX = 56;

function Match({
  table,
  world,
  local,
  send,
  setControls,
  onLeave,
  chat,
}: {
  table: TableView;
  world: ClientWorld;
  local: boolean;
  send: Send;
  setControls: (c: Controls | null) => void;
  onLeave: () => void;
  chat: ChatLine[];
}) {
  const { theme, soundOn } = useTheme();
  const look = holiLook(theme);
  const host = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  // Bring the whole square into view when the match starts.
  useEffect(() => {
    top.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, []);
  const viewRef = useRef<ArenaView | null>(null);
  const themeRef = useRef(theme);
  const soundRef = useRef(soundOn);
  const [hud, setHud] = useState<Hud | null>(null);
  const [touch, setTouch] = useState(false);

  useEffect(() => {
    themeRef.current = theme;
    viewRef.current?.setTheme(theme);
  }, [theme]);
  useEffect(() => {
    soundRef.current = soundOn;
  }, [soundOn]);

  // Pixi view.
  useEffect(() => {
    let view: ArenaView | null = null;
    let gone = false;
    import("./arena-view").then(({ ArenaView }) => {
      if (gone || !host.current) return;
      view = new ArenaView(themeRef.current, world);
      viewRef.current = view;
      void view.mount(host.current);
    });
    return () => {
      gone = true;
      view?.destroy();
      viewRef.current = null;
    };
  }, [world]);

  // Names over heads.
  useEffect(() => {
    const names = new Map<number, string>();
    table.seats.forEach((s, i) => s && names.set(i, s.name));
    const id = window.setInterval(() => viewRef.current?.setNames(names), 300);
    viewRef.current?.setNames(names);
    return () => window.clearInterval(id);
  }, [table.seats]);

  // Snapshots: HUD, sounds, effects.
  const lastSecond = useRef(-1);
  const lastPhase = useRef<Snapshot["phase"] | null>(null);
  const squirtCount = useRef(0);
  useEffect(() => {
    let last = 0;
    return world.listen((s) => {
      viewRef.current?.onSnap(s);
      const me = world.mySeat;
      const mine = me === null ? undefined : s.runners.find((r) => r.id === me);
      const sound = (r: keyof typeof HOLI_SOUNDS, v = 1) =>
        soundRef.current && playSound(HOLI_SOUNDS[r], v);
      for (const [kind, id, x, y] of s.cues) {
        const near = mine ? Math.max(0.15, 1 - Math.hypot(x - mine.x, y - mine.y) / 22) : 0.5;
        if (kind === "squirt" && id === me && squirtCount.current++ % 2 === 0) sound("squirt");
        else if (kind === "throw" && id === me) sound("throw");
        else if (kind === "pop") sound("pop", near);
        else if (kind === "dizzy") sound("dizzy", id === me ? 1 : near * 0.6);
        else if (kind === "soaked" && id === me) sound("soaked");
      }
      const sec = Math.ceil(s.clock);
      if (s.phase === "countdown" && sec !== lastSecond.current) sound("count");
      if (s.phase === "playing" && lastPhase.current === "countdown") sound("go");
      if (s.phase === "over" && lastPhase.current !== "over" && mine) {
        const won = s.counts[mine.team] > s.counts[(1 - mine.team) as Team];
        if (won && soundRef.current) playSound(themeRef.current.sounds.win);
      }
      lastSecond.current = sec;
      lastPhase.current = s.phase;
      const now = performance.now();
      if (now - last < 90 && s.phase === "playing") return;
      last = now;
      setHud({
        phase: s.phase,
        clock: s.clock,
        share: [s.counts[0] / PAINTABLE_COUNT, s.counts[1] / PAINTABLE_COUNT],
        water: mine?.w ?? 0,
        soak: mine?.s ?? 0,
        dizzy: mine?.d ?? 0,
        team: mine?.team ?? null,
      });
    });
  }, [world]);

  // ---- controls -----------------------------------------------------------
  const keys = useRef(new Set<string>());
  const mouse = useRef<{ x: number; y: number } | null>(null);
  const mouseDown = useRef(false);
  const throwWanted = useRef<"mouse" | "aim" | null>(null);
  const moveStick = useRef<Stick | null>(null);
  const aimStick = useRef<Stick | null>(null);
  const lastAim = useRef<[number, number]>([1, 0]);
  const moveKnob = useRef<HTMLDivElement>(null);
  const aimKnob = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      const k = e.key.toLowerCase();
      if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) e.preventDefault();
      if ((k === " " || k === "k" || k === "e") && !e.repeat)
        throwWanted.current = mouse.current ? "mouse" : "aim";
      keys.current.add(k);
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    const blur = () => {
      keys.current.clear();
      mouseDown.current = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  useEffect(() => {
    const read: Controls = () => {
      const k = keys.current;
      let mx = 0,
        my = 0;
      if (k.has("a") || k.has("arrowleft")) mx -= 1;
      if (k.has("d") || k.has("arrowright")) mx += 1;
      if (k.has("w") || k.has("arrowup")) my -= 1;
      if (k.has("s") || k.has("arrowdown")) my += 1;
      const ms = moveStick.current;
      if (ms) {
        mx = (ms.x - ms.ox) / STICK_MAX;
        my = (ms.y - ms.oy) / STICK_MAX;
        const l = Math.hypot(mx, my);
        if (l < 0.15) mx = my = 0;
      }
      const me = world.me;
      let ax = lastAim.current[0],
        ay = lastAim.current[1];
      let fire = mouseDown.current || k.has("j");
      const as = aimStick.current;
      if (as) {
        const dx = as.x - as.ox,
          dy = as.y - as.oy;
        if (Math.hypot(dx, dy) > 12) {
          ax = dx;
          ay = dy;
          fire = true;
        }
      } else if (mouse.current && me) {
        ax = mouse.current.x - me.x;
        ay = mouse.current.y - me.y;
      } else if (Math.hypot(mx, my) > 0.1) {
        ax = mx;
        ay = my;
      }
      const l = Math.hypot(ax, ay);
      if (l > 1e-3) lastAim.current = [ax / l, ay / l];
      let throwAt: { x: number; y: number } | null = null;
      if (throwWanted.current && me) {
        throwAt =
          throwWanted.current === "mouse" && mouse.current
            ? { ...mouse.current }
            : { x: me.x + lastAim.current[0] * 7, y: me.y + lastAim.current[1] * 7 };
        throwWanted.current = null;
      }
      return { mx, my, ax: lastAim.current[0], ay: lastAim.current[1], fire, throwAt };
    };
    setControls(read);
    return () => setControls(null);
  }, [setControls, world]);

  const local2 = (e: { clientX: number; clientY: number }) => {
    const rect = host.current!.getBoundingClientRect();
    return { px: e.clientX - rect.left, py: e.clientY - rect.top, w: rect.width };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") return;
    const v = viewRef.current;
    if (!v) return;
    const { px, py } = local2(e);
    mouse.current = v.screenToWorld(px, py);
    v.setAim(mouse.current);
  };
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") return;
    onPointerMove(e);
    if (e.button === 0) mouseDown.current = true;
    if (e.button === 2) throwWanted.current = "mouse";
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") return;
    if (e.button === 0) mouseDown.current = false;
  };
  const onPointerLeave = () => {
    mouse.current = null;
    mouseDown.current = false;
    viewRef.current?.setAim(null);
  };

  const placeKnob = (el: HTMLDivElement | null, s: Stick | null) => {
    if (!el) return;
    if (!s) {
      el.style.display = "none";
      return;
    }
    let dx = s.x - s.ox,
      dy = s.y - s.oy;
    const l = Math.hypot(dx, dy);
    if (l > STICK_MAX) {
      dx *= STICK_MAX / l;
      dy *= STICK_MAX / l;
    }
    el.style.display = "block";
    el.style.left = `${s.ox}px`;
    el.style.top = `${s.oy}px`;
    (el.firstChild as HTMLElement).style.transform = `translate(${dx}px, ${dy}px)`;
  };

  const onTouchStart = (e: React.TouchEvent) => {
    setTouch(true);
    for (const t of Array.from(e.changedTouches)) {
      const { px, py, w } = local2(t);
      const s = { id: t.identifier, ox: px, oy: py, x: px, y: py };
      if (px < w / 2 && !moveStick.current) moveStick.current = s;
      else if (px >= w / 2 && !aimStick.current) aimStick.current = s;
    }
    placeKnob(moveKnob.current, moveStick.current);
    placeKnob(aimKnob.current, aimStick.current);
  };
  const onTouchMove = (e: React.TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) {
      const { px, py } = local2(t);
      for (const s of [moveStick.current, aimStick.current]) {
        if (s && s.id === t.identifier) {
          s.x = px;
          s.y = py;
        }
      }
    }
    placeKnob(moveKnob.current, moveStick.current);
    placeKnob(aimKnob.current, aimStick.current);
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) {
      if (moveStick.current?.id === t.identifier) moveStick.current = null;
      if (aimStick.current?.id === t.identifier) aimStick.current = null;
    }
    placeKnob(moveKnob.current, moveStick.current);
    placeKnob(aimKnob.current, aimStick.current);
  };

  const throwBalloon = useCallback(() => {
    throwWanted.current = "aim";
  }, []);

  const over = table.stage === "over";
  const myTeam = hud?.team ?? null;
  const share = hud?.share ?? [0, 0];

  return (
    <div ref={top} className="scroll-mt-2 space-y-3">
      {/* Score bar: pink share, clock, blue share. */}
      <div className={`${ui.panel} p-3`}>
        <div className="flex items-center justify-between gap-3 text-sm font-semibold">
          <span style={{ color: css(look.team[0]) }}>
            {TEAM_NAMES[0]} {pct(share[0])}
            {myTeam === 0 && <span className="ml-1 text-muted">(you)</span>}
          </span>
          <span className="text-xl tabular-nums text-fg">
            {hud?.phase === "countdown" ? "Get ready" : clockText(hud?.clock ?? RULES.matchSeconds)}
          </span>
          <span style={{ color: css(look.team[1]) }}>
            {myTeam === 1 && <span className="mr-1 text-muted">(you)</span>}
            {pct(share[1])} {TEAM_NAMES[1]}
          </span>
        </div>
        <div className="mt-2 flex h-3 overflow-hidden rounded-full bg-bg ring-1 ring-line">
          <div
            style={{ width: pct(share[0]), background: css(look.team[0]) }}
            className="transition-[width]"
          />
          <div className="flex-1" />
          <div
            style={{ width: pct(share[1]), background: css(look.team[1]) }}
            className="transition-[width]"
          />
        </div>
      </div>

      <div
        className="relative h-[calc(100svh-11rem)] max-h-[44rem] min-h-[22rem] w-full touch-none overflow-hidden rounded-md bg-bg ring-1 ring-line select-none"
        onContextMenu={(e) => e.preventDefault()}
      >
        <div
          ref={host}
          className="absolute inset-0"
          onPointerMove={onPointerMove}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerLeave={onPointerLeave}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
          onTouchCancel={onTouchEnd}
        />
        {/* Thumb sticks (touch). */}
        <ThumbStick ref={moveKnob} />
        <ThumbStick ref={aimKnob} />

        {/* Tank and soak meters. */}
        {hud && myTeam !== null && (
          <div className="pointer-events-none absolute bottom-3 left-3 w-40 space-y-1.5 rounded-[5px] bg-bg/70 p-2 text-xs font-semibold text-fg ring-1 ring-line backdrop-blur-sm">
            <Meter label="Tank" value={hud.water} color={css(look.water)} />
            <Meter
              label={hud.dizzy > 0 ? "Dizzy!" : "Soaked"}
              value={hud.dizzy > 0 ? 100 : hud.soak}
              color={css(look.team[(1 - myTeam) as Team])}
            />
          </div>
        )}
        {touch && !over && (
          <button
            className="absolute right-4 bottom-4 size-16 rounded-full text-sm font-semibold shadow-lg ring-2 ring-fg/40 active:scale-95"
            style={{ background: css(look.team[myTeam ?? 0]), color: css(look.textOnDark) }}
            onTouchStart={(e) => {
              e.stopPropagation();
              throwBalloon();
            }}
            disabled={(hud?.water ?? 0) < RULES.balloonCost}
            aria-label="Throw a balloon"
          >
            Balloon
          </button>
        )}
        {hud?.phase === "countdown" && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="font-heading text-7xl font-bold text-fg drop-shadow-lg">
              {Math.ceil(hud.clock)}
            </span>
          </div>
        )}
        {hud?.dizzy ? (
          <div className="pointer-events-none absolute inset-x-0 top-4 text-center font-heading text-2xl font-bold text-fg drop-shadow">
            You&apos;re dizzy!
          </div>
        ) : null}
        {over && table.result && (
          <Results
            result={table.result}
            table={table}
            local={local}
            send={send}
            onLeave={onLeave}
          />
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <p>
          WASD or arrows to move, mouse to aim, hold the left button to spray, right-click or Space
          for a balloon.
        </p>
        {!over && (
          <button className={ui.quietButton} onClick={onLeave}>
            Leave match
          </button>
        )}
      </div>
      {!local && chat.length > 0 && (
        <p className="truncate text-sm text-muted">
          {chat[chat.length - 1].seat !== null && <b>{chat[chat.length - 1].name}: </b>}
          {chat[chat.length - 1].text}
        </p>
      )}
    </div>
  );
}

function ThumbStick({ ref }: { ref: React.Ref<HTMLDivElement> }) {
  return (
    <div
      ref={ref}
      className="pointer-events-none absolute hidden size-28 -translate-x-1/2 -translate-y-1/2 rounded-full bg-surface/30 ring-2 ring-fg/30"
    >
      <div className="absolute top-1/2 left-1/2 -mt-6 -ml-6 size-12 rounded-full bg-fg/50" />
    </div>
  );
}

function Meter({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div>
      <div className="flex justify-between">
        <span>{label}</span>
        <span>{Math.round(value)}</span>
      </div>
      <div className="mt-0.5 h-2 overflow-hidden rounded-full bg-surface-2">
        <div
          className="h-full rounded-full"
          style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }}
        />
      </div>
    </div>
  );
}

function Results({
  result,
  table,
  local,
  send,
  onLeave,
}: {
  result: MatchResult;
  table: TableView;
  local: boolean;
  send: Send;
  onLeave: () => void;
}) {
  const { theme } = useTheme();
  const look = holiLook(theme);
  const me = table.mySeat === null ? null : table.seats[table.mySeat];
  const myTeam: Team | null = table.mySeat === null ? null : table.mySeat < SEATS_PER_TEAM ? 0 : 1;
  const canRestart = local || table.quick || !!me?.isHost;
  const title =
    result.winner === "draw"
      ? "It's a draw!"
      : result.winner === myTeam
        ? `Team ${TEAM_NAMES[result.winner]} wins. Well played!`
        : `Team ${TEAM_NAMES[result.winner]} wins`;
  const best = [...result.players].sort((a, b) => b.dizzied - a.dizzied)[0];
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-bg/60 p-4 backdrop-blur-sm">
      <div className={`${ui.panel} w-full max-w-md space-y-4`}>
        <h2 className="text-center font-heading text-2xl font-bold">{title}</h2>
        <div className="flex h-4 overflow-hidden rounded-full bg-bg ring-1 ring-line">
          <div style={{ width: pct(result.coverage[0]), background: css(look.team[0]) }} />
          <div className="flex-1" />
          <div style={{ width: pct(result.coverage[1]), background: css(look.team[1]) }} />
        </div>
        <div className="flex justify-between text-sm font-semibold">
          <span style={{ color: css(look.team[0]) }}>
            {TEAM_NAMES[0]} {pct(result.coverage[0])}
          </span>
          <span style={{ color: css(look.team[1]) }}>
            {pct(result.coverage[1])} {TEAM_NAMES[1]}
          </span>
        </div>
        <table className="w-full text-sm">
          <thead className="text-left text-muted">
            <tr>
              <th className="font-semibold">Player</th>
              <th className="text-right font-semibold">Balloons</th>
              <th className="text-right font-semibold">Made dizzy</th>
            </tr>
          </thead>
          <tbody>
            {result.players.map((p) => (
              <tr key={p.seat} className={p.seat === table.mySeat ? "font-semibold" : ""}>
                <td>
                  <span
                    className="mr-2 inline-block size-2.5 rounded-full"
                    style={{ background: css(look.team[p.team]) }}
                  />
                  {p.name}
                  {p.kind === "bot" && <span className="ml-1 text-xs text-muted">bot</span>}
                </td>
                <td className="text-right">{p.thrown}</td>
                <td className="text-right">{p.dizzied}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {best && best.dizzied > 0 && (
          <p className="text-center text-sm text-muted">
            Most splashes: <b className="text-fg">{best.name}</b>
          </p>
        )}
        <div className="flex justify-center gap-2">
          {canRestart ? (
            <button className={ui.button} onClick={() => send("playAgain", {})}>
              Play again
            </button>
          ) : (
            <p className="self-center text-sm text-muted">The host can start another match.</p>
          )}
          <button className={ui.quietButton} onClick={onLeave}>
            Leave
          </button>
        </div>
      </div>
    </div>
  );
}
