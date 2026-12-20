"use client";

import type { Room } from "@colyseus/sdk";
import {
  type ClientMessages,
  type JoinOptions,
  ROOM_NAME,
  type TripRules,
  type TripView,
} from "@khelghar/safari";
/**
 * Connection to an online safari on the game server. The shared
 * useGameRoom does the connecting, reconnecting and lobby messages; this
 * adds the trip view, and tells the game when each view arrived so it can
 * set its ride clock.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { JoinRequest } from "@/lib/game-server";
import { useGameRoom } from "@/lib/use-game-room";

export function useSafariRoom(onTrip: (view: TripView, receivedAt: number) => void) {
  const [trip, setTrip] = useState<TripView | null>(null);
  const onTripRef = useRef(onTrip);
  useEffect(() => {
    onTripRef.current = onTrip;
  }, [onTrip]);

  const onAttach = useCallback((room: Room) => {
    room.onMessage("trip", (v: TripView) => {
      onTripRef.current(v, performance.now());
      setTrip(v);
    });
  }, []);
  const onLeft = useCallback(() => setTrip(null), []);

  const room = useGameRoom(ROOM_NAME, { onAttach, onLeft });
  const { enter: roomEnter, send: roomSend } = room;

  const enter = useCallback(
    (req: JoinRequest, name: string, rules: TripRules) => {
      const options: JoinOptions = { name, rules };
      return roomEnter(req, { ...options });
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
    trip,
    notice: room.notice,
    clearNotice: room.clearNotice,
    enter,
    send,
    startWithBots: () => roomSend("startWithBots", {}),
    report: (name: string, reason: string) => roomSend("report", { name, reason }),
    leave: room.leave,
  };
}
