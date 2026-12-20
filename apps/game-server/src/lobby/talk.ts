/**
 * Table talk for any room: players' chat plus the game's own notes and bot
 * lines, in one stream every game shows the same way (TableTalk in the web
 * app). The shared Lobby makes one for its room; rooms without the lobby
 * make their own and call seat() / unseat().
 *
 * Player lines are tidied (cleanTalk), rate limited and sent to everyone at
 * the table; the last TALK_HISTORY lines go to people who sit down later.
 */
import type { Client, Room } from "@colyseus/core";
import { cleanTalk, type LobbyServerMessages, TALK_HISTORY, type TalkLine } from "@khelghar/lobby";

/** At most this many lines from one person per window. */
const BURST = 5;
const WINDOW_MS = 8_000;

export class Talk {
  private lines: TalkLine[] = [];
  private names = new Map<string, string>();
  private recent = new Map<string, number[]>();
  private nextId = 1;

  constructor(private room: Room) {
    room.onMessage("talk", (client, msg: { text?: unknown } | undefined) => {
      const name = this.names.get(client.sessionId);
      if (!name) return;
      const text = cleanTalk(msg?.text);
      if (!text || !this.allow(client.sessionId)) return;
      this.push({ kind: "player", name, from: client.sessionId, text });
    });
  }

  /** A person sat down (or came back): remember their name, send recent talk. */
  seat(client: Client, name: string) {
    this.names.set(client.sessionId, name.slice(0, 40) || "Player");
    client.send("talkHistory", this.lines satisfies LobbyServerMessages["talkHistory"]);
  }

  /** A person left for good. */
  unseat(client: Client) {
    this.names.delete(client.sessionId);
    this.recent.delete(client.sessionId);
  }

  /** The game says something: a bot's line, or a note about play. */
  say(kind: "bot" | "note", text: string, name: string | null = null) {
    const clean = cleanTalk(text);
    if (clean) this.push({ kind, name, from: null, text: clean });
  }

  private push(line: Omit<TalkLine, "id" | "at">) {
    const full: TalkLine = { ...line, id: String(this.nextId++), at: Date.now() };
    this.lines.push(full);
    if (this.lines.length > TALK_HISTORY) this.lines.shift();
    this.room.broadcast("talk", full satisfies LobbyServerMessages["talk"]);
  }

  private allow(id: string) {
    const now = Date.now();
    const times = (this.recent.get(id) ?? []).filter((t) => now - t < WINDOW_MS);
    if (times.length >= BURST) return false;
    times.push(now);
    this.recent.set(id, times);
    return true;
  }
}
