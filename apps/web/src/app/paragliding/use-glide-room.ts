"use client";

import type { Room } from "@colyseus/sdk";
import {
  type ClientMessages,
  type FlightOptions,
  type JoinOptions,
  type RaceView,
  ROOM_NAME,
} from "@khelghar/paragliding";
/**
 * Connection to an online paragliding race on the game server. The shared
 * useGameRoom does the connecting, reconnecting and lobby messages; this
 * adds the race view and remembers when the current race launches on this
 * device's clock.
 */
import { useCallback, useRef, useState } from "react";
import type { JoinRequest } from "@/lib/game-server";
import { useGameRoom } from "@/lib/use-game-room";

export function useGlideRoom() {
  const [view, setView] = useState<RaceView | null>(null);
  /** performance.now() at launch, per race number. */
  const launch = useRef<{ race: number; at: number } | null>(null);

  const onAttach = useCallback((room: Room) => {
    room.onMessage("race", (v: RaceView) => {
      if (v.startsInMs !== undefined && launch.current?.race !== v.race) {
        launch.current = { race: v.race, at: performance.now() + v.startsInMs };
      }
      setView(v);
    });
  }, []);
  const onLeft = useCallback(() => {
    setView(null);
    launch.current = null;
  }, []);

  const room = useGameRoom(ROOM_NAME, { onAttach, onLeft });
  const { enter: roomEnter, send: roomSend } = room;

  const enter = useCallback(
    (req: JoinRequest, name: string, options: FlightOptions) => {
      const join: JoinOptions = { name, options };
      return roomEnter(req, { ...join });
    },
    [roomEnter],
  );

  const send = useCallback(
    <K extends keyof ClientMessages>(type: K, payload: ClientMessages[K]) =>
      roomSend(type, payload),
    [roomSend],
  );

  return {
    conn: room.conn,
    lobby: room.lobby,
    voice: room.voice,
    talk: room.talk,
    view,
    launchAt: (race: number) => (launch.current?.race === race ? launch.current.at : null),
    notice: room.notice,
    clearNotice: room.clearNotice,
    enter,
    send,
    startWithBots: () => roomSend("startWithBots", {}),
    report: (name: string, reason: string) => roomSend("report", { name, reason }),
    leave: room.leave,
  };
}

export type GlideRoom = ReturnType<typeof useGlideRoom>;
