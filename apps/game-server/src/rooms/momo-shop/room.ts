/**
 * An online Momo Shop Rush kitchen: 1 to 4 cooks, a short join code.
 *
 * The server runs the kitchen (orders, timers, coins, surprises) with the
 * same rules package the solo game uses. Browsers only send actions and draw
 * the state they get back, about 10 times a second.
 */
import { type Client, Room } from "@colyseus/core";
import {
  act,
  addPlayer,
  cleanName,
  createGame,
  type GameState,
  isAction,
  isLevelId,
  type JoinOptions,
  MAX_PLAYERS,
  type RoomView,
  removePlayer,
  results,
  type ServerMessages,
  step,
} from "@khelghar/momo-shop";
import { claimCode, releaseCode } from "../../codes";
import { onGameFinished } from "../../hooks";
import { listenForReports, sendVoice, Talk } from "../../lobby";

/** MOMO_ROUND_MS shortens rounds (tests). */
const ROUND_MS = Number(process.env.MOMO_ROUND_MS) || undefined;
const RECONNECT_SECONDS = 30;
const TICK_MS = 50;
const SEND_EVERY = 2; // ticks, so about 10 updates a second

interface Seat {
  name: string;
  sessionId: string;
  connected: boolean;
}

export class MomoShopRoom extends Room {
  /** Names by session, for voice tickets on reconnect. */
  private talkNames = new Map<string, string>();
  /** Table talk (chat), the same as in lobby games. */
  private talk!: Talk;
  maxClients = MAX_PLAYERS;

  private code = "";
  private level = 1;
  private seats: (Seat | null)[] = [null, null, null, null];
  private hostSeat = 0;
  private game: GameState | null = null;
  private ticks = 0;
  private reported = false;

  onCreate(options: Partial<JoinOptions>) {
    listenForReports(this, "momo-shop");
    this.talk = new Talk(this);
    this.code = claimCode();
    this.roomId = this.code;
    if (isLevelId(options?.level)) this.level = options.level;

    this.onMessage("setLevel", (client, msg: { level?: unknown }) => {
      if (!this.isHost(client) || this.game) return;
      if (isLevelId(msg?.level)) {
        this.level = msg.level;
        this.sendRooms();
      }
    });

    this.onMessage("start", (client) => {
      if (!this.isHost(client)) return this.oops(client, "Only the host can start.");
      if (this.game && this.game.phase !== "done") return;
      this.startGame();
    });

    this.onMessage("act", (client, msg: unknown) => {
      const seat = this.seatOfClient(client);
      if (seat === null || !this.game || !isAction(msg)) return;
      this.game = act(this.game, seat, msg);
    });

    this.onMessage("again", (client) => {
      if (!this.isHost(client) || this.game?.phase !== "done") return;
      this.game = null;
      this.sendRooms();
    });

    this.setSimulationInterval(() => this.tick(), TICK_MS);
  }

  onJoin(client: Client, options: Partial<JoinOptions>) {
    const seat = this.seats.findIndex((s) => s === null);
    if (seat < 0) throw new Error("This kitchen is full.");
    const name = this.uniqueName(cleanName(options?.name) || "Cook");
    const isFirst = this.seats.every((s) => s === null);
    this.seats[seat] = { name, sessionId: client.sessionId, connected: true };
    if (isFirst) this.hostSeat = seat;
    // A friend who comes late jumps straight into the kitchen.
    if (this.game && this.game.phase !== "done") this.game = addPlayer(this.game, seat, name);
    this.sendRooms();
    if (this.game) client.send("game", this.game satisfies ServerMessages["game"]);
    this.welcome(client, name);
  }

  async onDrop(client: Client) {
    const seat = this.seatOfClient(client);
    if (seat === null) return;
    this.seats[seat]!.connected = false;
    this.sendRooms();
    try {
      await this.allowReconnection(client, RECONNECT_SECONDS);
    } catch {
      // Didn't come back in time: onLeave frees the seat.
    }
  }

  onReconnect(client: Client) {
    this.welcome(client, this.talkNames.get(client.sessionId) ?? "Player");
    const seat = this.seatOfClient(client);
    if (seat === null) return;
    this.seats[seat]!.connected = true;
    this.sendRooms();
  }

  onLeave(client: Client) {
    this.talkNames.delete(client.sessionId);
    this.talk.unseat(client);
    const seat = this.seatOfClient(client);
    if (seat === null) return;
    this.seats[seat] = null;
    if (this.game) this.game = removePlayer(this.game, seat);
    if (seat === this.hostSeat) {
      const next = this.seats.findIndex((s) => s !== null);
      if (next >= 0) this.hostSeat = next;
    }
    this.sendRooms();
  }

  onDispose() {
    releaseCode(this.code);
  }

  private startGame() {
    const players = this.seats.flatMap((s, seat) => (s ? [{ seat, name: s.name }] : []));
    this.game = createGame({ level: this.level, players, roundMs: ROUND_MS });
    this.reported = false;
    this.sendRooms();
    this.broadcast("game", this.game satisfies ServerMessages["game"]);
  }

  private tick() {
    if (!this.game || this.game.phase === "done") return;
    this.game = step(this.game, TICK_MS);
    this.ticks++;
    const done = this.game.phase === "done";
    if (done || this.ticks % SEND_EVERY === 0) {
      this.broadcast("game", this.game satisfies ServerMessages["game"]);
    }
    if (done && !this.reported) {
      this.reported = true;
      const r = results(this.game);
      const g = this.game;
      void onGameFinished({
        game: "momo-shop",
        code: this.code,
        rounds: 1,
        players: g.players.map((p) => ({
          seat: p.seat,
          name: p.name,
          kind: "human",
          score: r.coins,
        })),
        // A shared kitchen: everyone wins together if they earned a star.
        winners: r.stars > 0 ? g.players.map((p) => p.seat) : [],
      }).catch((e) => console.error("saving scores failed", e));
    }
  }

  private seatOfClient(client: Client): number | null {
    const i = this.seats.findIndex((s) => s?.sessionId === client.sessionId);
    return i < 0 ? null : i;
  }

  private isHost(client: Client) {
    return this.seatOfClient(client) === this.hostSeat;
  }

  private uniqueName(name: string) {
    const taken = new Set(this.seats.filter(Boolean).map((s) => s!.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let n = 2; ; n++) {
      const candidate = `${name.slice(0, 13)} ${n}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
  }

  private oops(client: Client, text: string) {
    client.send("oops", { text } satisfies ServerMessages["oops"]);
  }

  private roomFor(seat: number | null): RoomView {
    return {
      code: this.code,
      stage: this.game ? "playing" : "lobby",
      level: this.level,
      seats: this.seats.map((s, i) =>
        s
          ? { name: s.name, connected: s.connected, isHost: i === this.hostSeat, isYou: i === seat }
          : null,
      ),
      mySeat: seat,
    };
  }

  private sendRooms() {
    for (const client of this.clients) {
      client.send("room", this.roomFor(this.seatOfClient(client)));
    }
  }

  /** Voice ticket (and table talk) for someone at the table, as lobby games get. */
  private welcome(client: Client, name: string) {
    this.talkNames.set(client.sessionId, name);
    this.talk.seat(client, name);
    void sendVoice(client, { game: "momo-shop", code: this.roomId, name, mode: "private" });
  }
}
