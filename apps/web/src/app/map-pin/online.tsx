"use client";

import {
  type ClientMessages,
  DEFAULT_SETTINGS,
  type LonLat,
  MAX_POINTS,
  resultEmoji,
  type Settings,
  type TableView,
} from "@khelghar/map-pin";
/**
 * Online race: friends by room code (the host picks the rules) or quick play
 * with strangers (standard rules; bots top up to 4 after a short wait).
 */
import { useEffect, useState } from "react";
import { StageSplit, useGameStage } from "@/components/game-stage";
import { PlayModes } from "@/components/lobby/play-modes";
import { WaitingRoom } from "@/components/lobby/waiting-room";
import { TableTalk } from "@/components/talk/table-talk";
import { useTheme } from "@/components/theme/theme-provider";
import { playSound } from "@/lib/sound";
import { CATEGORY_ICON, categoryLabel, kmText, ui } from "./look";
import { type BoardPin, MapBoard } from "./map-board";
import { PlacePrompt, SettingsForm, useMsLeft } from "./parts";
import { useMapPinRoom } from "./use-map-pin-room";

type Send = <K extends keyof ClientMessages>(type: K, payload: ClientMessages[K]) => void;

const GAME_NAME = "Drop the Pin: Nepal";

export function OnlineGame() {
  const room = useMapPinRoom();
  const { conn, table } = room;
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);

  const { full } = useGameStage();

  useEffect(() => {
    if (!room.notice) return;
    const t = setTimeout(room.clearNotice, 3000);
    return () => clearTimeout(t);
  }, [room.notice, room.clearNotice]);

  if (conn.status === "in-room" && table) {
    const banners = (
      <>
        {conn.dropped && <p className={ui.notice}>Connection lost. Getting your seat back…</p>}
        {room.notice && <p className={ui.error}>{room.notice}</p>}
      </>
    );
    return (
      <StageSplit
        asideWidth="18rem"
        top={conn.dropped || room.notice ? banners : undefined}
        mainClassName={full ? "flex min-h-0 flex-1 flex-col gap-3" : "min-w-0 space-y-3"}
        aside={
          <>
            <Scoreboard table={table} />
            <TableTalk
              lines={room.talk.lines}
              meId={room.talk.meId}
              onSay={room.talk.say}
              voice={room.voice}
              onReport={room.report}
            />
            <button className={`${ui.quietButton} w-full`} onClick={room.leave}>
              Leave the table
            </button>
          </>
        }
      >
        {table.stage === "lobby" && table.lobby.mode !== "private" ? (
          <WaitingRoom
            lobby={table.lobby}
            gameName={GAME_NAME}
            onStartWithBots={room.startWithBots}
          />
        ) : table.stage === "lobby" ? (
          <PrivateLobby table={table} send={room.send} onStartWithBots={room.startWithBots} />
        ) : table.stage === "finished" ? (
          <Finished table={table} send={room.send} />
        ) : (
          <Play table={table} send={room.send} />
        )}
      </StageSplit>
    );
  }

  return (
    <PlayModes
      modes={["private", "quick"]}
      busy={conn.status === "connecting"}
      error={conn.status === "error" ? conn.message : null}
      onEnter={(req, name) =>
        room.enter(req, name, req.mode === "quick" ? DEFAULT_SETTINGS : settings)
      }
      friendsOptions={<SettingsForm value={settings} onChange={setSettings} />}
      quickText="Race other players on the standard rules. Bots join if it's quiet."
    />
  );
}

function PrivateLobby({
  table,
  send,
  onStartWithBots,
}: {
  table: TableView;
  send: Send;
  onStartWithBots: () => void;
}) {
  const isHost = table.you === table.host;
  const people = table.players.filter((p) => p.kind === "human");
  return (
    <div className="space-y-3">
      <WaitingRoom lobby={table.lobby} gameName={GAME_NAME} onStartWithBots={onStartWithBots} />
      <div className={`${ui.panel} space-y-4`}>
        <p className={ui.label}>At the table</p>
        <p>{people.map((p) => p.name + (p.seat === table.host ? " (host)" : "")).join(", ")}</p>
        {isHost ? (
          <>
            <SettingsForm value={table.settings} onChange={(s) => send("settings", s)} />
            <button className={ui.button} onClick={() => send("start", {})}>
              Start with {people.length === 1 ? "just me" : `these ${people.length}`}
            </button>
          </>
        ) : (
          <p className="text-sm text-muted">
            {table.settings.count} places (
            {table.settings.categories.map((c) => CATEGORY_ICON[c]).join(" ")}),{" "}
            {table.settings.seconds}s each. Waiting for the host to start.
          </p>
        )}
      </div>
    </div>
  );
}

function Play({ table, send }: { table: TableView; send: Send }) {
  const { theme, soundOn } = useTheme();
  const { full } = useGameStage();
  const [pending, setPending] = useState<{ round: number; at: LonLat } | null>(null);
  const msLeft = useMsLeft(table.current?.endsAt ?? null);
  const reveal = table.stage === "reveal" ? table.history.at(-1) : undefined;
  const locked = !!table.yourPin;
  const myPending = pending?.round === table.round ? pending.at : null;

  // A pin you placed but didn't drop still goes in just before the clock runs out.
  const endsAt = table.current?.endsAt ?? null;
  useEffect(() => {
    if (table.stage !== "pinning" || locked || !myPending || !endsAt) return;
    const t = setTimeout(
      () => send("pin", { at: myPending }),
      Math.max(0, endsAt - Date.now() - 300),
    );
    return () => clearTimeout(t);
  }, [table.stage, endsAt, locked, myPending, send]);

  // A sound when the answer shows, by how close you were.
  const mine = reveal?.results.find((r) => r.seat === table.you);
  useEffect(() => {
    if (!mine || !soundOn) return;
    playSound(theme.sounds[mine.points >= 900 ? "win" : mine.points > 0 ? "capture" : "move"], 0.6);
  }, [reveal?.target.id, mine, soundOn, theme]);

  const name = (seat: number) => table.players.find((p) => p.seat === seat)?.name ?? "?";
  const pins: BoardPin[] = reveal
    ? reveal.results.flatMap((r) =>
        r.pin
          ? [
              {
                at: r.pin,
                label: r.seat === table.you ? "You" : name(r.seat),
                kind: r.seat === table.you ? "you" : "other",
              } as BoardPin,
            ]
          : [],
      )
    : [];

  return (
    <>
      {table.current ? (
        <PlacePrompt
          name={table.current.name}
          category={table.current.category}
          round={table.round}
          rounds={table.rounds}
          msLeft={msLeft}
          totalMs={table.settings.seconds * 1000}
        />
      ) : reveal ? (
        <div className={`${ui.panel} space-y-1`} role="status">
          <p className={ui.label}>
            Place {table.round + 1} of {table.rounds} · {CATEGORY_ICON[reveal.target.category]}{" "}
            {categoryLabel(reveal.target.category)}
          </p>
          <p className={ui.big}>
            Here&apos;s <span className="text-accent">{reveal.target.name}</span>
          </p>
          {mine && (
            <p>
              {resultEmoji(mine.points)} You: {kmText(mine.km)} ·{" "}
              <strong>{mine.points} points</strong>
            </p>
          )}
        </div>
      ) : null}
      <div className={`${ui.panel} p-2 ${full ? "flex min-h-0 flex-1 flex-col" : ""}`}>
        <MapBoard
          borders={table.settings.borders}
          pending={table.yourPin ?? myPending}
          answer={reveal?.target ?? null}
          pins={pins}
          onPick={
            table.stage === "pinning" && !locked
              ? (at) => setPending({ round: table.round, at })
              : undefined
          }
        />
      </div>
      {table.stage === "pinning" && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            className={ui.button}
            disabled={!myPending || locked}
            onClick={() => myPending && send("pin", { at: myPending })}
          >
            {locked ? "Pin dropped" : "Drop pin"}
          </button>
          <p className="text-sm text-muted">
            {locked
              ? `Waiting for ${table.players.filter((p) => !p.pinned && p.connected).length} more…`
              : myPending
                ? "Happy with it? Drop it."
                : "Tap the map to place your pin."}
          </p>
        </div>
      )}
      {reveal && (
        <ol className={`${ui.panel} space-y-1 text-sm`}>
          {[...reveal.results]
            .sort((a, b) => b.points - a.points)
            .map((r) => (
              <li key={r.seat} className="flex justify-between gap-3">
                <span>
                  {resultEmoji(r.points)} {r.seat === table.you ? "You" : name(r.seat)}
                </span>
                <span className="text-muted">
                  {kmText(r.km)} · {r.points}
                </span>
              </li>
            ))}
        </ol>
      )}
    </>
  );
}

function Scoreboard({ table }: { table: TableView }) {
  const sorted = [...table.players].sort((a, b) => b.total - a.total || a.totalKm - b.totalKm);
  const playing = table.stage === "pinning";
  return (
    <div className={`${ui.panel} space-y-2`}>
      <p className={ui.label}>Players</p>
      <ol className="space-y-1">
        {sorted.map((p) => (
          <li
            key={p.seat}
            className={`flex items-center justify-between gap-2 ${p.connected ? "" : "opacity-50"}`}
          >
            <span className="truncate">
              {playing && (p.pinned ? "Pinned · " : "… ")}
              {p.name}
              {p.seat === table.you && " (you)"}
            </span>
            <span className="font-mono">{p.total}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Finished({ table, send }: { table: TableView; send: Send }) {
  const isHost = table.you === table.host;
  const name = (seat: number) => table.players.find((p) => p.seat === seat)?.name ?? "?";
  const won = table.winners.map(name);
  const me = table.players.find((p) => p.seat === table.you);
  return (
    <div className={`${ui.panel} space-y-4`}>
      <p className={ui.label}>Game over</p>
      <p className={ui.big}>
        {table.winners.includes(table.you)
          ? "You win"
          : `${won.join(" and ")} ${won.length > 1 ? "win" : "wins"}`}
      </p>
      {me && (
        <p className="text-muted">
          You scored {me.total.toLocaleString("en")} of{" "}
          {(table.history.length * MAX_POINTS).toLocaleString("en")}.
        </p>
      )}
      <ol className="space-y-1 text-sm">
        {table.history.map((h) => {
          const r = h.results.find((x) => x.seat === table.you);
          return (
            <li key={h.target.id} className="flex justify-between gap-3">
              <span>
                {r ? resultEmoji(r.points) : ""} {h.target.name}
              </span>
              <span className="text-muted">{r ? `${kmText(r.km)} · ${r.points}` : ""}</span>
            </li>
          );
        })}
      </ol>
      {isHost ? (
        <button className={ui.button} onClick={() => send("again", {})}>
          Play again
        </button>
      ) : (
        <p className="text-sm text-muted">The host can start another game.</p>
      )}
    </div>
  );
}
