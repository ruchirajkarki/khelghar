/**
 * An online Raja Mantri Chor Sipahi table: 4 seats, a short join code,
 * bots in any empty seat.
 *
 * The chits never go into shared room state. Each player is sent only their
 * own view (viewFor from the rules package), so nobody can read who the Chor
 * is from the network.
 */
import { Room, type Client, type Delayed } from "@colyseus/core";
import {
  DEFAULT_ROUNDS,
  SEATS,
  CHAT_MAX,
  botChatLine,
  botGuess,
  callMantri,
  cleanName,
  createGame,
  isRoundChoice,
  makeGuess,
  nextRound,
  pickBotNames,
  seatOf,
  viewFor,
  winners,
  type ChatLine,
  type GameState,
  type JoinOptions,
  type RoundChoice,
  type ServerMessages,
  type TableView,
} from "@khelghar/rmcs";
import { TIMING } from "./timing";
import { claimCode, releaseCode } from "../../codes";
import { onGameFinished } from "../../hooks";
import { Lobby, type LobbyGame } from "../../lobby";

interface Seat {
  name: string;
  kind: "human" | "bot";
  /** The human's current connection; null for bots. */
  sessionId: string | null;
  connected: boolean;
  lastChat: number;
}

const between = ([lo, hi]: readonly [number, number]) =>
  lo + Math.floor(Math.random() * (hi - lo + 1));

export class RmcsRoom extends Room {
  maxClients = SEATS;

  private code = "";
  private rounds: RoundChoice = DEFAULT_ROUNDS;
  private seats: (Seat | null)[] = [null, null, null, null];
  private hostSeat = 0;
  private game: GameState | null = null;
  private deadline: number | null = null;
  private chat: ChatLine[] = [];
  private chatId = 0;
  /** Timers for the current step; cleared whenever the step changes. */
  private timers: Delayed[] = [];
  /** Solo, private room or quick play (the shared lobby). */
  private lobby!: Lobby;
  private readonly lobbyGame: LobbyGame = {
    seats: SEATS,
    humanCount: () => this.seats.filter((s) => s?.kind === "human").length,
    isPlaying: () => this.game !== null,
    startWithBots: () => {
      if (!this.game) this.startGame();
    },
    changed: () => this.sendTables(),
  };

  async onCreate(options: Partial<JoinOptions>) {
    this.code = claimCode();
    this.roomId = this.code;
    if (isRoundChoice(options?.rounds)) this.rounds = options.rounds;
    this.lobby = new Lobby(this, this.lobbyGame, "rmcs", options);
    await this.lobby.created();

    this.onMessage("setRounds", (client, msg: { rounds?: unknown }) => {
      if (!this.isHost(client) || this.game) return;
      if (isRoundChoice(msg?.rounds)) {
        this.rounds = msg.rounds;
        this.sendTables();
      }
    });

    this.onMessage("start", (client) => {
      if (!this.isHost(client)) return this.oops(client, "Only the host can start.");
      if (this.game) return;
      this.startGame();
    });

    this.onMessage("call", (client) => {
      const seat = this.seatOfClient(client);
      if (!this.game || this.game.phase !== "reveal") return;
      if (seat === null || seatOf(this.game, "raja") !== seat) {
        return this.oops(client, "Only the Raja calls the Mantri.");
      }
      if (Date.now() < this.peekUntil) {
        return this.oops(client, "Give everyone a second to see their chit.");
      }
      this.doCall();
    });

    this.onMessage("guess", (client, msg: { seat?: unknown }) => {
      const seat = this.seatOfClient(client);
      if (!this.game || this.game.phase !== "guess") return;
      if (seat === null || seatOf(this.game, "mantri") !== seat) {
        return this.oops(client, "Only the Mantri can pick the Chor.");
      }
      const accused = Number(msg?.seat);
      try {
        this.doGuess(accused);
      } catch {
        this.oops(client, "Pick one of the other two players.");
      }
    });

    this.onMessage("chat", (client, msg: { text?: unknown }) => {
      const seat = this.seatOfClient(client);
      if (seat === null) return;
      const s = this.seats[seat]!;
      const text = typeof msg?.text === "string" ? msg.text.trim().slice(0, CHAT_MAX) : "";
      if (!text) return;
      const now = Date.now();
      if (now - s.lastChat < TIMING.chatGap) return;
      s.lastChat = now;
      this.say(seat, text);
    });

    this.onMessage("next", (client) => {
      if (!this.isHost(client) || this.game?.phase !== "result") return;
      this.doNext();
    });

    this.onMessage("playAgain", (client) => {
      if (!this.isHost(client) || this.game?.phase !== "finished") return;
      this.backToLobby();
    });
  }

  async onJoin(client: Client, options: Partial<JoinOptions>) {
    const name = this.uniqueName(cleanName(options?.name) || "Player");
    let seat: number;
    if (!this.game) {
      seat = this.seats.findIndex((s) => s === null);
    } else {
      // A late friend takes over a bot's seat, score and all.
      seat = this.seats.findIndex((s) => s?.kind === "bot");
    }
    if (seat < 0) throw new Error("This table is full.");

    const isFirst = this.seats.every((s) => s === null || s.kind === "bot");
    this.seats[seat] = {
      name,
      kind: "human",
      sessionId: client.sessionId,
      connected: true,
      lastChat: 0,
    };
    if (isFirst && !this.game) this.hostSeat = seat;
    if (this.game && this.hostSeatIsBot()) this.hostSeat = seat;

    client.send("chatHistory", this.chat satisfies ServerMessages["chatHistory"]);
    this.note(this.game ? `${name} took a seat.` : `${name} joined.`);
    this.sendTables();
    await this.lobby.joined(client, name);
  }

  async onDrop(client: Client) {
    const seat = this.seatOfClient(client);
    if (seat === null) return;
    this.seats[seat]!.connected = false;
    this.sendTables();
    try {
      await this.allowReconnection(client, TIMING.reconnectSeconds);
    } catch {
      // Didn't come back in time: onLeave frees or hands over the seat.
    }
  }

  async onReconnect(client: Client) {
    const seat = this.seatOfClient(client);
    if (seat === null) return;
    this.seats[seat]!.connected = true;
    client.send("chatHistory", this.chat satisfies ServerMessages["chatHistory"]);
    this.sendTables();
    await this.lobby.reconnected(client, this.seats[seat]!.name);
  }

  onLeave(client: Client) {
    const seat = this.seatOfClient(client);
    if (seat === null) return;
    const s = this.seats[seat]!;
    if (!this.game) {
      this.seats[seat] = null;
      this.note(`${s.name} left.`);
    } else {
      // Keep the game going: a bot plays the rest of their rounds.
      this.seats[seat] = { ...s, kind: "bot", sessionId: null, connected: true };
      this.note(`${s.name} left. A bot is playing their seat.`);
      this.scheduleBots();
    }
    if (seat === this.hostSeat) this.passHost();
    this.lobby.left();
    this.sendTables();
  }

  onDispose() {
    this.clearTimers();
    this.lobby.dispose();
    releaseCode(this.code);
  }

  // ---- game flow -------------------------------------------------------

  private peekUntil = 0;

  private startGame() {
    const taken = this.seats.filter((s): s is Seat => s !== null).map((s) => s.name);
    const empty = this.seats.flatMap((s, i) => (s === null ? [i] : []));
    const names = pickBotNames(empty.length, taken);
    empty.forEach((seat, i) => {
      this.seats[seat] = {
        name: names[i],
        kind: "bot",
        sessionId: null,
        connected: true,
        lastChat: 0,
      };
    });
    // Late friends can still take over a bot's seat, so stay unlocked while
    // any bot plays; maxClients keeps it at 4 people.
    this.game = createGame(this.rounds);
    this.lobby.started();
    this.note(`Game on: ${this.rounds} rounds.`);
    this.enterStep();
  }

  /** Set timers for whatever the current phase needs, then tell everyone. */
  private enterStep() {
    this.clearTimers();
    const g = this.game!;
    const now = Date.now();
    if (g.phase === "reveal") {
      this.peekUntil = now + TIMING.peek;
      this.deadline = now + TIMING.rajaTimeout;
      this.later(TIMING.rajaTimeout, () => this.doCall());
    } else if (g.phase === "guess") {
      this.deadline = now + TIMING.mantriTimeout;
      this.later(TIMING.mantriTimeout, () => {
        const mantri = seatOf(g, "mantri");
        this.note(`Time's up! ${this.seats[mantri]!.name} picks at random.`);
        this.doGuess(botGuess(viewFor(this.game!, mantri)));
      });
    } else if (g.phase === "result") {
      this.deadline = now + TIMING.result;
      this.later(TIMING.result, () => this.doNext());
    } else {
      this.deadline = null;
    }
    this.scheduleBots();
    this.sendTables();
  }

  /** Bots in the seats that need to act or talk in this phase. */
  private scheduleBots() {
    const g = this.game;
    if (!g) return;
    if (g.phase === "reveal") {
      const raja = seatOf(g, "raja");
      if (this.seats[raja]?.kind === "bot") {
        this.later(Math.max(between(TIMING.botRaja), TIMING.peek), () => this.doCall());
      }
    } else if (g.phase === "guess") {
      const mantri = seatOf(g, "mantri");
      if (this.seats[mantri]?.kind === "bot") {
        this.later(between(TIMING.botMantri), () =>
          this.doGuess(botGuess(viewFor(this.game!, mantri))),
        );
      }
      this.seats.forEach((s, seat) => {
        if (s?.kind !== "bot") return;
        const line = botChatLine(viewFor(g, seat));
        if (line) this.later(between(TIMING.botChat), () => this.say(seat, line));
      });
    }
  }

  private doCall() {
    if (this.game?.phase !== "reveal") return;
    this.game = callMantri(this.game);
    const raja = this.seats[seatOf(this.game, "raja")]!.name;
    const mantri = this.seats[seatOf(this.game, "mantri")]!.name;
    this.note(`${raja} (Raja): "Mantri, find the Chor!" ${mantri} is the Mantri.`);
    this.enterStep();
  }

  private doGuess(accused: number) {
    if (this.game?.phase !== "guess") return;
    this.game = makeGuess(this.game, accused);
    const r = this.game.history.at(-1)!;
    const mantri = this.seats[seatOf(this.game, "mantri")]!.name;
    const pick = this.seats[accused]!.name;
    this.note(
      r.correct
        ? `${mantri} picked ${pick}. Caught the Chor!`
        : `${mantri} picked ${pick}, the Sipahi. The Chor gets away with the Mantri's points!`,
    );
    this.enterStep();
  }

  private doNext() {
    if (this.game?.phase !== "result") return;
    this.game = nextRound(this.game);
    if (this.game.phase === "finished") {
      const g = this.game;
      const best = winners(g.scores).map((s) => this.seats[s]!.name);
      this.note(`Game over! ${best.join(" and ")} ${best.length > 1 ? "win" : "wins"}.`);
      void onGameFinished({
        game: "rmcs",
        code: this.code,
        rounds: g.totalRounds,
        players: this.seats.map((s, seat) => ({
          seat,
          name: s!.name,
          kind: s!.kind,
          score: g.scores[seat],
        })),
        winners: winners(g.scores),
      }).catch((e) => console.error("saving scores failed", e));
    }
    this.enterStep();
  }

  private backToLobby() {
    this.clearTimers();
    this.game = null;
    this.deadline = null;
    // Bots (and seats bots took over) leave; people stay.
    this.seats = this.seats.map((s) => (s?.kind === "human" ? s : null));
    this.note(
      this.lobby.mode === "private"
        ? "Back to the table. The host can start a new game."
        : "Back to the table. A new game starts soon.",
    );
    this.lobby.backToWaiting();
    this.sendTables();
  }

  // ---- helpers ---------------------------------------------------------

  private later(ms: number, fn: () => void) {
    this.timers.push(this.clock.setTimeout(fn, ms));
  }

  private clearTimers() {
    for (const t of this.timers) t.clear();
    this.timers = [];
  }

  private seatOfClient(client: Client): number | null {
    const i = this.seats.findIndex((s) => s?.sessionId === client.sessionId);
    return i < 0 ? null : i;
  }

  private isHost(client: Client) {
    return this.seatOfClient(client) === this.hostSeat;
  }

  private hostSeatIsBot() {
    return this.seats[this.hostSeat]?.kind !== "human";
  }

  /** Host goes to the next human at the table, if any. */
  private passHost() {
    const next = this.seats.findIndex((s) => s?.kind === "human");
    if (next >= 0) {
      this.hostSeat = next;
      this.note(`${this.seats[next]!.name} is the host now.`);
    }
  }

  private uniqueName(name: string) {
    const taken = new Set(
      this.seats.filter((s) => s?.kind === "human").map((s) => s!.name.toLowerCase()),
    );
    if (!taken.has(name.toLowerCase())) return name;
    for (let n = 2; ; n++) {
      const candidate = `${name.slice(0, 13)} ${n}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
  }

  private say(seat: number | null, text: string) {
    const line: ChatLine = {
      id: ++this.chatId,
      seat,
      name: seat === null ? "" : this.seats[seat]!.name,
      text,
    };
    this.chat = [...this.chat.slice(-29), line];
    this.broadcast("chat", line satisfies ServerMessages["chat"]);
  }

  private note(text: string) {
    this.say(null, text);
  }

  private oops(client: Client, text: string) {
    client.send("oops", { text } satisfies ServerMessages["oops"]);
  }

  private tableFor(seat: number | null): TableView {
    return {
      code: this.code,
      stage: this.game ? "playing" : "lobby",
      rounds: this.rounds,
      seats: this.seats.map((s, i) =>
        s === null
          ? null
          : {
              name: s.name,
              kind: s.kind,
              connected: s.connected,
              isHost: i === this.hostSeat && s.kind === "human",
              isYou: i === seat,
            },
      ),
      mySeat: seat,
      game: this.game ? viewFor(this.game, seat) : null,
      deadline: this.deadline,
      lobby: this.lobby.info(),
    };
  }

  /** Each player gets their own copy of the table, with only their chit. */
  private sendTables() {
    for (const client of this.clients) {
      client.send("table", this.tableFor(this.seatOfClient(client)));
    }
  }
}
