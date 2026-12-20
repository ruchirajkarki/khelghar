"use client";

import type { Room } from "@colyseus/sdk";
import {
  type BaghchalTable,
  computerBot,
  HOT_SEAT,
  type JoinOptions,
  LEVELS,
  type Level,
  type Move,
  type Players,
  ROOM_NAME,
  type Side,
} from "@khelghar/baghchal";
/**
 * Baghchal's way in, through the shared lobby:
 * - solo: you against the computer, right here on this device,
 * - with friends: a room with a code on the game server,
 * - quick play: matched with another player, or the computer after a short wait.
 * Two people on one screen still works too.
 */
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { StageSplit, useGameStage } from "@/components/game-stage";
import { ChoiceRow, PlayModes } from "@/components/lobby/play-modes";
import { lobbyUi as ui } from "@/components/lobby/ui";
import { WaitingRoom } from "@/components/lobby/waiting-room";
import { TableTalk } from "@/components/talk/table-talk";
import { useGameRoom } from "@/lib/use-game-room";
import { BaghchalGame } from "./baghchal-game";

type SideChoice = Side | "random";
const SIDE_CHOICES: { id: SideChoice; label: string }[] = [
  { id: "goat", label: "Goats" },
  { id: "tiger", label: "Tigers" },
  { id: "random", label: "Random" },
];

type Local = { kind: "solo"; you: Side; level: Level } | { kind: "hot-seat" };

export function BaghchalPlay() {
  const [side, setSide] = useState<SideChoice>("goat");
  const [level, setLevel] = useState<Level>("medium");
  const [local, setLocal] = useState<Local | null>(null);
  const [table, setTable] = useState<BaghchalTable | null>(null);

  const onAttach = useCallback((room: Room) => {
    room.onMessage("table", (t: BaghchalTable) => setTable(t));
  }, []);
  const onLeft = useCallback(() => setTable(null), []);
  const room = useGameRoom(ROOM_NAME, { onAttach, onLeft });
  const { notice, clearNotice } = room;

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(clearNotice, 3000);
    return () => clearTimeout(t);
  }, [notice, clearNotice]);

  // ---- on this device ----------------------------------------------------
  if (local) {
    return <LocalGame local={local} key={JSON.stringify(local)} onExit={() => setLocal(null)} />;
  }

  // ---- online ------------------------------------------------------------
  if (room.conn.status === "in-room" && table) {
    const talkNode = (
      <TableTalk
        lines={room.talk.lines}
        meId={room.talk.meId}
        onSay={room.talk.say}
        voice={room.voice}
        onReport={room.report}
      />
    );
    const bar = (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {table.lobby.mode === "quick" ? "Quick play" : `Room ${table.code}`}
          {room.conn.dropped && " · connection lost, getting your seat back…"}
        </p>
        <button className={ui.quietButton} onClick={room.leave}>
          Leave the table
        </button>
      </div>
    );
    if (table.stage === "waiting") {
      return (
        <StageSplit
          asideWidth="20rem"
          top={
            <div className="space-y-2">
              {bar}
              {notice && <p className={ui.error}>{notice}</p>}
            </div>
          }
          aside={talkNode}
        >
          <WaitingRoom
            lobby={table.lobby}
            gameName="Baghchal"
            botWord="the computer"
            onStartWithBots={() => room.send("startWithBots", {})}
          />
        </StageSplit>
      );
    }
    return (
      <BaghchalOnlineView
        bar={bar}
        notice={notice}
        table={table}
        talk={talkNode}
        onMove={(move: Move) => room.send("move", { move })}
        onAgain={() => room.send("playAgain", {})}
      />
    );
  }

  // ---- the lobby ---------------------------------------------------------
  return (
    <div className="space-y-4">
      <PlayModes
        busy={room.conn.status === "connecting"}
        error={room.conn.status === "error" ? room.conn.message : null}
        soloText="You against the computer, on this device."
        quickText="Play whoever is online. If nobody comes within 20 seconds, the computer plays you."
        soloOptions={
          <>
            <ChoiceRow label="You play" value={side} choices={SIDE_CHOICES} onChange={setSide} />
            <ChoiceRow
              label="Computer"
              value={level}
              choices={LEVELS.map((l) => ({ id: l.id, label: l.label }))}
              onChange={setLevel}
            />
          </>
        }
        friendsOptions={
          <ChoiceRow label="You play" value={side} choices={SIDE_CHOICES} onChange={setSide} />
        }
        onEnter={(req, name) => {
          if (req.mode === "solo") {
            const you: Side = side === "random" ? (Math.random() < 0.5 ? "tiger" : "goat") : side;
            setLocal({ kind: "solo", you, level });
            return;
          }
          const options: JoinOptions = { name, side, level: "medium" };
          void room.enter(req, { ...options });
        }}
      />
      <p className="text-center text-sm text-muted">
        Two people, one screen?{" "}
        <button
          className="font-semibold text-accent underline-offset-4 hover:underline"
          onClick={() => setLocal({ kind: "hot-seat" })}
        >
          Play on this device
        </button>
      </p>
    </div>
  );
}

function LocalGame({ local, onExit }: { local: Local; onExit: () => void }) {
  const { full } = useGameStage();
  const players: Players = useMemo(() => {
    if (local.kind === "hot-seat") return HOT_SEAT;
    const bot = { kind: "bot" as const, bot: computerBot(local.level) };
    return local.you === "goat"
      ? { goat: { kind: "human" }, tiger: bot }
      : { tiger: { kind: "human" }, goat: bot };
  }, [local]);
  const names =
    local.kind === "solo"
      ? {
          [local.you]: "You",
          [local.you === "goat" ? "tiger" : "goat"]:
            `Computer (${LEVELS.find((l) => l.id === local.level)!.label})`,
        }
      : undefined;

  return (
    <div className={full ? "flex min-h-0 flex-1 flex-col gap-3" : "space-y-4"}>
      <div className="flex justify-end">
        <button className={ui.quietButton} onClick={onExit}>
          Back to the lobby
        </button>
      </div>
      <BaghchalGame players={players} names={names} />
    </div>
  );
}

function BaghchalOnlineView({
  bar,
  notice,
  table,
  talk,
  onMove,
  onAgain,
}: {
  bar: ReactNode;
  notice: string | null;
  table: BaghchalTable;
  talk: ReactNode;
  onMove: (move: Move) => void;
  onAgain: () => void;
}) {
  const { full } = useGameStage();
  return (
    <div className={full ? "flex min-h-0 flex-1 flex-col gap-3" : "space-y-4"}>
      {bar}
      {notice && <p className={ui.error}>{notice}</p>}
      <BaghchalGame online={{ table, move: onMove, playAgain: onAgain }} talk={talk} />
    </div>
  );
}
