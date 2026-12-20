/**
 * An online draw and guess room: 3 to 8 friends, a short join code, one
 * person draws while the others guess in the chat.
 *
 * The word lives only here. Each player is sent their own view (viewFor from
 * the rules package), the drawer's strokes are checked and passed on live,
 * and guesses are checked here, so the answer never reaches a guesser's
 * browser before they get it right or the turn ends.
 */
import { type Client, type Delayed, Room } from "@colyseus/core";
import {
  addPlayer,
  applyOp,
  type ChatLine,
  cleanChat,
  cleanName,
  cleanOp,
  createGame,
  DEFAULT_ROUNDS,
  DEFAULT_TURN_SECONDS,
  type Drawing,
  emptyDrawing,
  type GameState,
  isRoundChoice,
  isTurnSecondsChoice,
  type JoinOptions,
  MAX_PLAYERS,
  MIN_PLAYERS,
  type RoomView,
  type RoundChoice,
  removePlayer,
  type ServerMessages,
  standings,
  submitGuess,
  type TurnSecondsChoice,
  tick,
  viewFor,
} from "@khelghar/draw-guess";
import { claimCode, releaseCode } from "../../codes";
import { onGameFinished } from "../../hooks";
import { listenForReports, sendVoice } from "../../lobby";

/** Speed-up for tests: DRAW_GUESS_SPEED=10 makes the server's waits 10x shorter. */
const SPEED = Math.max(0.01, Number(process.env.DRAW_GUESS_SPEED ?? 1) || 1);
export const TIMING = {
  /** How often the room checks the clock (time up, hints, next turn). */
  tickMs: 250,
  /** How long a dropped player's place is held. */
  reconnectSeconds: Math.max(1, Math.round(60 / SPEED)),
  /** Least gap between two chat lines from one player. */
  chatGap: 400,
  /** Most drawing ops one player may send per second. */
  drawOpsPerSecond: 60,
};

interface Person {
  /** Stable for the whole visit, reconnects included (the first session id). */
  id: string;
  sessionId: string;
  name: string;
  connected: boolean;
  lastChat: number;
  drawWindowStart: number;
  drawOpsInWindow: number;
}

/** A chat line with who may see it (null = everyone). */
interface StoredLine {
  line: ChatLine;
  to: string[] | null;
}

export class DrawGuessRoom extends Room {
  /** Names by session, for voice tickets on reconnect. */
  private talkNames = new Map<string, string>();
  maxClients = MAX_PLAYERS;

  private code = "";
  private rounds: RoundChoice = DEFAULT_ROUNDS;
  private turnSeconds: TurnSecondsChoice = DEFAULT_TURN_SECONDS;
  private people: Person[] = [];
  private hostId: string | null = null;
  private game: GameState | null = null;
  private drawing: Drawing = emptyDrawing();
  private chat: StoredLine[] = [];
  private chatId = 0;
  private ticker: Delayed | null = null;
  /** What was last sent, so the clock only resends views when something changed. */
  private lastSignature = "";
  private random = Math.random;

  onCreate(options: Partial<JoinOptions>) {
    listenForReports(this, "draw-guess");
    this.code = claimCode();
    this.roomId = this.code;
    if (isRoundChoice(options?.rounds)) this.rounds = options.rounds;
    if (isTurnSecondsChoice(options?.turnSeconds)) this.turnSeconds = options.turnSeconds;

    this.onMessage("settings", (client, msg: { rounds?: unknown; turnSeconds?: unknown }) => {
      if (!this.isHost(client) || this.game) return;
      if (isRoundChoice(msg?.rounds)) this.rounds = msg.rounds;
      if (isTurnSecondsChoice(msg?.turnSeconds)) this.turnSeconds = msg.turnSeconds;
      this.sendRooms();
    });

    this.onMessage("start", (client) => {
      if (!this.isHost(client)) return this.oops(client, "Only the host can start.");
      if (this.game) return;
      const here = this.people.filter((p) => p.connected);
      if (here.length < MIN_PLAYERS) {
        return this.oops(client, `You need at least ${MIN_PLAYERS} players to start.`);
      }
      this.game = createGame(
        here.map((p) => ({ id: p.id, name: p.name })),
        Date.now(),
        this.random,
        { rounds: this.rounds, turnSeconds: this.turnSeconds },
      );
      this.note(`Game on: ${this.rounds} rounds, ${this.turnSeconds} seconds a turn.`);
      this.onTurnStart();
      this.ticker = this.clock.setInterval(() => this.onTick(), TIMING.tickMs);
    });

    this.onMessage("chat", (client, msg: { text?: unknown }) => {
      const me = this.personOf(client);
      if (!me) return;
      const text = cleanChat(msg?.text);
      if (!text) return;
      const now = Date.now();
      if (now - me.lastChat < TIMING.chatGap) return;
      me.lastChat = now;
      this.onChat(me, text, now);
    });

    this.onMessage("draw", (client, raw: unknown) => {
      const me = this.personOf(client);
      const g = this.game;
      if (!me || !g || g.phase !== "drawing" || g.turn?.drawerId !== me.id) return;
      const now = Date.now();
      if (now - me.drawWindowStart >= 1000) {
        me.drawWindowStart = now;
        me.drawOpsInWindow = 0;
      }
      if (++me.drawOpsInWindow > TIMING.drawOpsPerSecond) return;
      const op = cleanOp(raw);
      if (!op) return;
      const next = applyOp(this.drawing, op);
      if (!next) return;
      this.drawing = next;
      this.broadcast("draw", op satisfies ServerMessages["draw"], { except: client });
    });

    this.onMessage("playAgain", (client) => {
      if (!this.isHost(client) || this.game?.phase !== "finished") return;
      this.game = null;
      this.drawing = emptyDrawing();
      this.note("Back to the lobby. The host can start a new game.");
      this.sendDrawing();
      this.sendRooms();
    });
  }

  onJoin(client: Client, options: Partial<JoinOptions>) {
    if (this.game?.phase === "finished")
      throw new Error("This game just ended. Ask for a new code.");
    const name = this.uniqueName(cleanName(options?.name) || "Player");
    const person: Person = {
      id: client.sessionId,
      sessionId: client.sessionId,
      name,
      connected: true,
      lastChat: 0,
      drawWindowStart: 0,
      drawOpsInWindow: 0,
    };
    if (this.game) this.game = addPlayer(this.game, { id: person.id, name });
    this.people.push(person);
    if (!this.hostId) this.hostId = person.id;

    this.sendHistory(client, person.id);
    client.send("drawing", { strokes: this.drawing.strokes } satisfies ServerMessages["drawing"]);
    this.note(
      this.game ? `${name} joined the game. They'll draw later this round.` : `${name} joined.`,
    );
    this.sendRooms();
    this.welcome(client, name);
  }

  async onDrop(client: Client) {
    const me = this.personOf(client);
    if (!me) return;
    me.connected = false;
    this.sendRooms();
    try {
      await this.allowReconnection(client, TIMING.reconnectSeconds);
    } catch {
      // Didn't come back in time: onLeave takes them out.
    }
  }

  onReconnect(client: Client) {
    this.welcome(client, this.talkNames.get(client.sessionId) ?? "Player");
    const me = this.personOf(client);
    if (!me) return;
    me.connected = true;
    this.sendHistory(client, me.id);
    client.send("drawing", { strokes: this.drawing.strokes } satisfies ServerMessages["drawing"]);
    this.sendRooms();
  }

  onLeave(client: Client) {
    this.talkNames.delete(client.sessionId);
    const me = this.personOf(client);
    if (!me) return;
    this.people = this.people.filter((p) => p !== me);
    this.note(`${me.name} left.`);
    if (this.hostId === me.id) {
      this.hostId = this.people[0]?.id ?? null;
      if (this.hostId) this.note(`${this.people[0].name} is the host now.`);
    }
    if (this.game) this.applyGame(removePlayer(this.game, me.id, Date.now()));
    this.sendRooms();
  }

  onDispose() {
    this.ticker?.clear();
    releaseCode(this.code);
  }

  // ---- game flow -------------------------------------------------------

  private onTick() {
    if (!this.game) return;
    this.applyGame(tick(this.game, Date.now(), this.random));
    // Hints appear on their own as time passes; resend when one does.
    if (this.signature() !== this.lastSignature) this.sendRooms();
  }

  /** Take a new game state and announce whatever changed. */
  private applyGame(next: GameState) {
    const before = this.game!;
    this.game = next;
    // Every new turn picks a new word.
    const newTurn = next.usedWords.length !== before.usedWords.length;
    if (before.phase === "drawing" && next.phase !== "drawing") this.onTurnEnd();
    if (newTurn && next.phase === "drawing") this.onTurnStart();
    if (before.phase !== "finished" && next.phase === "finished") this.onFinished();
    this.sendRooms();
  }

  private onTurnStart() {
    const g = this.game!;
    this.drawing = emptyDrawing();
    this.sendDrawing();
    const drawer = this.nameOf(g.turn!.drawerId);
    this.note(`Round ${g.round} of ${g.rounds}: ${drawer} is drawing.`);
    this.sendRooms();
  }

  private onTurnEnd() {
    const g = this.game!;
    const t = g.turn!;
    const why =
      g.endReason === "allGuessed"
        ? "Everyone got it!"
        : g.endReason === "drawerLeft"
          ? "The drawer left."
          : "Time's up!";
    this.note(`${why} The word was ${t.word.text}.`);
  }

  private onFinished() {
    this.ticker?.clear();
    this.ticker = null;
    const g = this.game!;
    const table = standings(g);
    const best = table.filter((p) => p.place === 1).map((p) => p.name);
    if (best.length)
      this.note(`Game over! ${best.join(" and ")} ${best.length > 1 ? "win" : "wins"}.`);
    // Hook for coins and XP later (see hooks.ts). Draw and guess has no bots.
    void onGameFinished({
      game: "draw-guess",
      code: this.code,
      rounds: g.rounds,
      players: table.map((p, seat) => ({ seat, name: p.name, kind: "human", score: p.score })),
      winners: table.flatMap((p, seat) => (p.place === 1 ? [seat] : [])),
    }).catch((e) => console.error("saving scores failed", e));
  }

  private onChat(me: Person, text: string, now: number) {
    if (!this.game) return this.say(me, text, "say", null);
    const { state, outcome } = submitGuess(this.game, me.id, text, now);
    switch (outcome.kind) {
      case "correct":
        this.whisper(me.id, `You got it! +${outcome.points}`, "good");
        this.say(null, `${me.name} guessed the word!`, "correct", null);
        this.applyGame(state);
        return;
      case "blocked":
        this.whisper(me.id, outcome.reason, "warn");
        return;
      case "chat":
        if (outcome.audience === "all") {
          this.say(me, text, "say", null);
          if (outcome.close) this.whisper(me.id, `"${text}" is very close!`, "close");
        } else {
          this.say(me, text, "solved", this.solvedIds());
        }
    }
  }

  /** The drawer and everyone who has guessed this turn. */
  private solvedIds(): string[] {
    const t = this.game?.turn;
    if (!t) return [];
    return [t.drawerId, ...t.guessed.map((g) => g.playerId)];
  }

  // ---- sending ---------------------------------------------------------

  private viewFor(person: Person | null): RoomView {
    const now = Date.now();
    return {
      code: this.code,
      stage: this.game ? "playing" : "lobby",
      rounds: this.rounds,
      turnSeconds: this.turnSeconds,
      people: this.people.map((p) => ({
        id: p.id,
        name: p.name,
        connected: p.connected,
        isHost: p.id === this.hostId,
        isYou: p === person,
      })),
      you: person?.id ?? null,
      game: this.game ? viewFor(this.game, person?.id ?? null, now) : null,
    };
  }

  /** Each player gets their own copy, with the word only if they may see it. */
  private sendRooms() {
    this.lastSignature = this.signature();
    for (const client of this.clients) {
      client.send("room", this.viewFor(this.personOf(client)));
    }
  }

  /** Changes whenever what anyone sees changes (hints included). */
  private signature() {
    const g = this.game;
    if (!g) return "lobby";
    const now = Date.now();
    const hints = g.turn?.hints.filter((h) => h.at <= now).length ?? 0;
    return `${g.phase}:${g.round}:${g.turn?.startedAt}:${g.turn?.guessed.length}:${hints}:${g.players.length}`;
  }

  private sendDrawing() {
    this.broadcast("drawing", {
      strokes: this.drawing.strokes,
    } satisfies ServerMessages["drawing"]);
  }

  private say(from: Person | null, text: string, kind: ChatLine["kind"], to: string[] | null) {
    const line: ChatLine = {
      id: ++this.chatId,
      kind: from ? kind : kind === "say" ? "note" : kind,
      playerId: from?.id ?? null,
      name: from?.name ?? "",
      text,
    };
    this.chat = [...this.chat.slice(-59), { line, to }];
    for (const client of this.clients) {
      const p = this.personOf(client);
      if (to === null || (p && to.includes(p.id))) {
        client.send("chat", line satisfies ServerMessages["chat"]);
      }
    }
  }

  private note(text: string) {
    this.say(null, text, "note", null);
  }

  private sendHistory(client: Client, id: string) {
    const lines = this.chat.filter((s) => s.to === null || s.to.includes(id)).map((s) => s.line);
    client.send("chatHistory", lines satisfies ServerMessages["chatHistory"]);
  }

  private whisper(id: string, text: string, tone: ServerMessages["whisper"]["tone"]) {
    const client = this.clients.find((c) => this.personOf(c)?.id === id);
    client?.send("whisper", { text, tone } satisfies ServerMessages["whisper"]);
  }

  private oops(client: Client, text: string) {
    client.send("oops", { text } satisfies ServerMessages["oops"]);
  }

  // ---- helpers ---------------------------------------------------------

  private personOf(client: Client): Person | null {
    return this.people.find((p) => p.sessionId === client.sessionId) ?? null;
  }

  private isHost(client: Client) {
    const me = this.personOf(client);
    return !!me && me.id === this.hostId;
  }

  private nameOf(id: string) {
    return this.people.find((p) => p.id === id)?.name ?? "Someone";
  }

  private uniqueName(name: string) {
    const taken = new Set(this.people.map((p) => p.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let n = 2; ; n++) {
      const candidate = `${name.slice(0, 13)} ${n}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
  }

  /** Voice ticket (and table talk) for someone at the table, as lobby games get. */
  private welcome(client: Client, name: string) {
    this.talkNames.set(client.sessionId, name);

    void sendVoice(client, { game: "draw-guess", code: this.roomId, name, mode: "private" });
  }
}
