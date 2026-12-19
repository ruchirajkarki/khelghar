import { defineRoom, type Room } from "@colyseus/core";

/**
 * Register a game's room with the lobby's matchmaking. Quick play
 * (joinOrCreate with mode "quick") only ever matches other quick-play rooms
 * of the same game; solo and private rooms are hidden and joined by code.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lobbyRoom<T extends new (...args: any[]) => Room>(klass: T) {
  // "mode" is a join option; the typings only list cache and metadata keys.
  return defineRoom(klass).filterBy(["mode"] as never[]);
}
