"use client";

import {
  CHAT_MAX,
  type ChatLine,
  type ClientMessages,
  DEFAULT_CONFIG,
  DEFAULT_SETTINGS,
  LAKHE_COUNTS,
  MAPS,
  type MapId,
  ROUND_COUNTS,
  ROUND_SECS,
  type Settings,
  TABLE_SIZES,
  type TableView,
} from "@khelghar/lakhe-chase";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { ChoiceRow, PlayModes } from "@/components/lobby/play-modes";
import { lobbyUi as ui } from "@/components/lobby/ui";
import { WaitingRoom } from "@/components/lobby/waiting-room";
import { VoiceChat } from "@/components/voice/voice-chat";
import { Stage } from "./stage";
import { useLakheTable } from "./use-lakhe-table";

type Send = <K extends keyof ClientMessages>(type: K, payload: ClientMessages[K]) => void;

const SETTINGS_KEY = "khelghar:lakhe-chase:settings";

export function LakheChaseGame() {
  const t = useLakheTable();
  const { conn, table } = t;

  useEffect(() => {
    if (!t.notice) return;
    const id = setTimeout(t.clearNotice, 3000);
    return () => clearTimeout(id);
  }, [t.notice, t.clearNotice]);

  if (conn.status === "in-room" && table) {
    const mode = t.local ? "solo" : (t.lobby?.mode ?? "private");
    return (
      <div className="space-y-4">
        {conn.dropped && <p className={ui.error}>Connection lost. Getting your place back…</p>}
        {t.notice && <p className={ui.error}>{t.notice}</p>}
        <div className="grid gap-4 lg:grid-cols-[1fr_19rem]">
          <div className="space-y-4">
            {table.stage === "lobby" ? (
              <>
                {t.lobby && (
                  <WaitingRoom
                    lobby={t.lobby}
                    gameName="Lakhe chase"
                    onStartWithBots={t.startWithBots}
                  />
                )}
                {mode === "private" && <Lobby table={table} send={t.send} />}
              </>
            ) : (
              <>
                <Stage table={table} motion={t.motion} send={t.send as never} />
                {table.phase === "roundOver" && table.lastResult && <RoundResult table={table} />}
                {table.phase === "finished" && (
                  <Finished table={table} send={t.send} local={t.local} onLeave={t.leave} />
                )}
              </>
            )}
          </div>
          <div className="space-y-4">
            {!t.local && <VoiceChat grant={t.voice} onReport={t.report} />}
            <Scores table={table} />
            <Chat lines={t.chat} table={table} send={t.send} />
            <button className={`${ui.quietButton} w-full`} onClick={t.leave}>
              Leave the game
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

// ---- before joining -------------------------------------------------------

function Entry({
  busy,
  error,
  onEnter,
}: {
  busy: boolean;
  error: string | null;
  onEnter: ReturnType<typeof useLakheTable>["enter"];
}) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, once
      if (saved) setSettings((s) => ({ ...s, ...saved }));
    } catch {
      // Ignore a broken saved value.
    }
  }, []);
  const change = (patch: Partial<Settings>) => {
    setSettings((s) => {
      const next = { ...s, ...patch };
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      return next;
    });
  };
  const soloRows = (
    <div className="space-y-3">
      <ChoiceRow
        label="Streets"
        value={settings.map}
        choices={MAPS.map((m) => ({ id: m.id, label: m.name }))}
        onChange={(map: MapId) => change({ map })}
      />
      <ChoiceRow
        label="Players (you and bots)"
        value={settings.size}
        choices={TABLE_SIZES.map((n) => ({ id: n, label: String(n) }))}
        onChange={(size) => change({ size })}
      />
    </div>
  );
  return (
    <div className="space-y-4">
      <PlayModes
        busy={busy}
        error={error}
        onEnter={(req, name) => onEnter(req, name, settings)}
        soloOptions={soloRows}
        soloText="You and bots, right now. One of you starts as the Lakhe."
        quickText="Run with other players. Bots fill in if it's quiet."
      />
      <div className="mx-auto max-w-5xl">
        <HowToPlay />
      </div>
    </div>
  );
}

function HowToPlay() {
  const c = DEFAULT_CONFIG;
  return (
    <details className={`${ui.panel} text-sm text-fg`}>
      <summary className="cursor-pointer font-semibold text-fg">How to play</summary>
      <ul className="mt-3 list-disc space-y-1.5 pl-5">
        <li>
          The Lakhe is the masked dancer of the Indra Jatra festival, who runs through the streets
          while children scatter, laughing. Each round one player starts as the Lakhe; everyone else
          is a kid.
        </li>
        <li>Kids get a short head start. Then the Lakhe gives chase. Touch a kid to catch them.</li>
        <li>
          A caught kid puts on a mask and joins the Lakhe&apos;s side. The last kid standing wins
          the round.
        </li>
        <li>Grab sweets on leaf plates for points; a sweet also gets your dash back at once.</li>
        <li>
          Points: kids {1000 / c.msPerFreePoint} a second while free, last kid {c.lastKidBonus},
          every kid still free when time runs out {c.timeUpBonus}, sweets {c.sweetPoints} each,
          catches {c.catchPoints} each. Most points after the last round wins.
        </li>
        <li>
          Run with arrows or WASD, Space to dash. On a phone, drag on the left of the street and tap
          Dash.
        </li>
      </ul>
    </details>
  );
}

// ---- private room before the game --------------------------------------

function Lobby({ table, send }: { table: TableView; send: Send }) {
  const isHost = table.mySeat === table.hostSeat;
  const s = table.settings;
  const set = (patch: Partial<Settings>) => send("settings", patch);
  const seated = table.seats.slice(0, s.size);
  return (
    <div className={`${ui.panel} space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">The rules for this game</h2>
        {!isHost && <p className="text-sm text-muted">The host picks the rules.</p>}
      </div>
      {isHost ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <ChoiceRow
            label="Streets"
            value={s.map}
            choices={MAPS.map((m) => ({ id: m.id, label: m.name }))}
            onChange={(map) => set({ map })}
          />
          <ChoiceRow
            label="Players"
            value={s.size}
            choices={TABLE_SIZES.map((n) => ({ id: n, label: String(n) }))}
            onChange={(size) => set({ size })}
          />
          <ChoiceRow
            label="Round time"
            value={s.roundSecs}
            choices={ROUND_SECS.map((n) => ({
              id: n,
              label: n === 60 ? "1 min" : n === 90 ? "1½ min" : "2 min",
            }))}
            onChange={(roundSecs) => set({ roundSecs })}
          />
          <ChoiceRow
            label="Rounds"
            value={s.rounds}
            choices={ROUND_COUNTS.map((n) => ({ id: n, label: String(n) }))}
            onChange={(rounds) => set({ rounds })}
          />
          <ChoiceRow
            label="Lakhes at the start"
            value={s.lakhes}
            choices={LAKHE_COUNTS.map((n) => ({ id: n, label: n === 1 ? "1" : "2 (5+ players)" }))}
            onChange={(lakhes) => set({ lakhes })}
          />
          <ChoiceRow
            label="Sweets"
            value={s.sweets ? "on" : "off"}
            choices={[
              { id: "on", label: "On" },
              { id: "off", label: "Off" },
            ]}
            onChange={(v) => set({ sweets: v === "on" })}
          />
        </div>
      ) : (
        <ul className="grid gap-1 text-sm sm:grid-cols-2">
          <li>Streets: {MAPS.find((m) => m.id === s.map)?.name}</li>
          <li>Players: {s.size}</li>
          <li>Round time: {s.roundSecs} s</li>
          <li>Rounds: {s.rounds}</li>
          <li>Lakhes at the start: {s.lakhes}</li>
          <li>Sweets: {s.sweets ? "on" : "off"}</li>
        </ul>
      )}
      <p className="text-sm text-muted">{MAPS.find((m) => m.id === s.map)?.blurb}</p>
      <div>
        <p className={ui.label}>At the table</p>
        <ul className="mt-2 flex flex-wrap gap-2">
          {seated.map((seat, i) => (
            <li
              key={i}
              className={`rounded-[4px] px-3 py-1 text-sm ring-1 ring-line ${seat ? "bg-surface-2" : "text-muted"}`}
            >
              {seat
                ? `${seat.name}${seat.isHost ? " (host)" : ""}${seat.isYou ? " · you" : ""}`
                : "bot"}
            </li>
          ))}
        </ul>
      </div>
      {isHost && (
        <button className={ui.button} onClick={() => send("start", {})}>
          Start the chase
        </button>
      )}
    </div>
  );
}

// ---- results ------------------------------------------------------------

function RoundResult({ table }: { table: TableView }) {
  const r = table.lastResult!;
  const name = (id: string) => table.seats[Number(id)]?.name ?? "?";
  const headline =
    r.reason === "time"
      ? r.winners.length
        ? `Time! ${r.winners.map(name).join(", ")} stayed free.`
        : "Time!"
      : `${r.winners.map(name).join(" and ")} ${r.winners.length > 1 ? "were" : "was"} the last kid standing!`;
  const lines = r.lines.slice().sort((a, b) => b.points - a.points);
  return (
    <div className={`${ui.panel} space-y-3`} role="status">
      <h2 className="text-xl font-semibold">{headline}</h2>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-muted">
            <th className="py-1 font-semibold">Player</th>
            <th className="font-semibold">Free</th>
            <th className="font-semibold">Sweets</th>
            <th className="font-semibold">Catches</th>
            <th className="text-right font-semibold">Points</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.id} className="border-t border-line">
              <td className="py-1">
                {name(l.id)}
                {r.starters.includes(l.id) ? " (Lakhe)" : ""}
                {l.bonus ? " ★" : ""}
              </td>
              <td>{r.starters.includes(l.id) ? "–" : `${l.free} s`}</td>
              <td>{l.sweets}</td>
              <td>{l.catches}</td>
              <td className="text-right font-semibold">+{l.points}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-sm text-muted">
        {table.round + 1 < table.settings.rounds
          ? "Next round starts in a moment."
          : "That was the last round."}
      </p>
    </div>
  );
}

function Finished({
  table,
  send,
  local,
  onLeave,
}: {
  table: TableView;
  send: Send;
  local: boolean;
  onLeave: () => void;
}) {
  const sum = table.summary;
  if (!sum) return null;
  const isHost = table.mySeat === table.hostSeat;
  const top = sum.standings.filter((s) => s.place === 1).map((s) => s.name);
  return (
    <div className={`${ui.panel} space-y-3`}>
      <h2 className="text-2xl font-semibold">
        {top.join(" and ")} {top.length > 1 ? "share the win" : "wins"}!
      </h2>
      <ol className="space-y-1">
        {sum.standings.map((s) => (
          <li key={s.playerId} className="flex justify-between rounded-lg bg-surface-2 px-3 py-1.5">
            <span>
              {s.place}. {s.name}
              {Number(s.playerId) === table.mySeat ? " (you)" : ""}
            </span>
            <span className="font-semibold">{s.points}</span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        {isHost && (
          <button
            className={ui.button}
            onClick={() => {
              send("playAgain", {});
              // Solo: straight into a new game with the same rules.
              if (local) send("start", {});
            }}
          >
            Play again
          </button>
        )}
        {local && (
          <button className={ui.quietButton} onClick={onLeave}>
            Change settings
          </button>
        )}
        {!isHost && <p className="text-sm text-muted">The host can start another game.</p>}
      </div>
    </div>
  );
}

function Scores({ table }: { table: TableView }) {
  if (table.stage !== "playing") return null;
  const rows = table.seats
    .map((s, i) =>
      s ? { i, name: s.name, bot: s.kind === "bot", score: table.scores[i] ?? 0 } : null,
    )
    .filter((r): r is NonNullable<typeof r> => r !== null)
    .sort((a, b) => b.score - a.score);
  return (
    <div className={ui.panel}>
      <p className={ui.label}>Points</p>
      <ul className="mt-2 space-y-1 text-sm">
        {rows.map((r) => (
          <li key={r.i} className="flex justify-between">
            <span className={r.i === table.mySeat ? "font-semibold" : ""}>
              {r.name}
              {r.bot ? " (bot)" : ""}
              {table.starters.includes(r.i) ? " · Lakhe" : ""}
            </span>
            <span>{r.score}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---- chat -----------------------------------------------------------------

function Chat({ lines, table, send }: { lines: ChatLine[]; table: TableView; send: Send }) {
  const [text, setText] = useState("");
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [lines]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    send("chat", { text: clean });
    setText("");
  };
  return (
    <div className={`${ui.panel} space-y-2`}>
      <p className={ui.label}>Chat</p>
      <ul ref={list} className="h-40 space-y-1 overflow-y-auto text-sm" aria-live="polite">
        {lines.map((l) => (
          <li key={l.id} className={l.seat === null ? "text-muted italic" : ""}>
            {l.seat !== null && (
              <span className="font-semibold">{l.seat === table.mySeat ? "You" : l.name}: </span>
            )}
            {l.text}
          </li>
        ))}
      </ul>
      <form onSubmit={submit} className="flex gap-2">
        <input
          className={ui.input}
          value={text}
          maxLength={CHAT_MAX}
          onChange={(e) => setText(e.target.value)}
          placeholder="Say something"
          aria-label="Chat message"
        />
        <button className={ui.quietButton} type="submit">
          Send
        </button>
      </form>
    </div>
  );
}
