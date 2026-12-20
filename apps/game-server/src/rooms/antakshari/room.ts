/**
 * An online antakshari table: 2 to 8 friends in a private room (by code),
 * singing over the table's voice chat. No bots (bots can't sing) and no
 * quick play with strangers, so every room is a friends room.
 *
 * The server owns every clock (think, sing, vote, result) and counts the
 * votes. Songs are never sent, recorded or stored: the only thing a singer
 * sends is the letter their song ended on.
 */
import { type Client, type Delayed, Room } from "@colyseus/core";
import {
  castVote,
  cleanName,
  cleanSettings,
  closeVote,
  createGame,
  DEFAULT_SETTINGS,
  finish,
  finishSong,
  type GameState,
  type JoinOptions,
  letterLabel,
  MAX_SEATS,
  MIN_PLAYERS,
  nextTurn,
  playerAt,
  RuleError,
  removePlayer,
  type ServerMessages,
  type Settings,
  singerSeat,
  startSinging,
  type TableView,
  TURN_TIMING,
  tooSlow,
  voteDecision,
} from "@khelghar/antakshari";
import { claimCode, releaseCode } from "../../codes";
import { onGameFinished } from "../../hooks";
import { Lobby, type LobbyGame } from "../../lobby";

interface Seat {
  name: string;
  sessionId: string;
  connected: boolean;
}

/** ANTAKSHARI_SPEED=20 runs every clock 20x faster (tests). */
const SPEED = Math.max(0.01, Number(process.env.ANTAKSHARI_SPEED ?? 1) || 1);
const ms = (n: number) => Math.round(n / SPEED);
const RECONNECT_SECONDS = Math.max(1, Math.round(60 / SPEED));

export class AntakshariRoom extends Room {
  maxClients = MAX_SEATS;

  private code = "";
  private settings: Settings = DEFAULT_SETTINGS;
  private seats: (Seat | null)[] = Array.from({ length: MAX_SEATS }, () => null);
  private hostSeat = 0;
  private game: GameState | null = null;
  private deadline: number | null = null;
  private timer: Delayed | null = null;
  private log: string[] = [];
  private lobby!: Lobby;
  private readonly lobbyGame: LobbyGame = {
    seats: MAX_SEATS,
    humanCount: () => this.seats.filter(Boolean).length,
    isPlaying: () => this.game !== null,
    // Nobody can sing for a bot: the host starts when friends are here.
    startWithBots: () => {},
    changed: () => this.sendTables(),
  };

  async onCreate(options: Partial<JoinOptions>) {
    this.code = claimCode();
    this.roomId = this.code;
    this.settings = cleanSettings(options?.settings);
    // Antakshari is for friends: always a private room, mics on.
    this.lobby = new Lobby(this, this.lobbyGame, "antakshari", { ...options, mode: "private" });
    await this.lobby.created();

    this.onMessage("settings", (client, msg: unknown) => {
      if (!this.isHost(client) || this.game) return;
      this.settings = cleanSettings(msg, this.settings);
      this.sendTables();
    });

    this.onMessage("start", (client) => {
      if (!this.isHost(client)) return this.oops(client, "Only the host can start.");
      if (this.game) return;
      const people = this.seats.flatMap((s, i) => (s ? [i] : []));
      if (people.length < MIN_PLAYERS) {
        return this.oops(
          client,
          "Antakshari needs at least 2 singers. Share the code with a friend.",
        );
      }
      this.game = createGame(people, this.settings);
      this.lobby.started();
      this.note(
        `Game on: ${this.settings.rounds} rounds, ${this.settings.lives} ${this.settings.lives === 1 ? "life" : "lives"} each.`,
      );
      this.enterStep();
    });

    this.onMessage("sing", (client, msg: { letter?: unknown }) => {
      const g = this.game;
      if (!g || g.phase !== "think") return;
      if (this.seatOf(client) !== singerSeat(g)) return this.oops(client, "Wait for your turn.");
      try {
        this.game = startSinging(g, typeof msg?.letter === "string" ? msg.letter : null);
      } catch (e) {
        return this.oops(client, e instanceof RuleError ? e.message : "Pick a letter first.");
      }
      this.enterStep();
    });

    this.onMessage("done", (client, msg: { letter?: unknown }) => {
      const g = this.game;
      if (!g || g.phase !== "sing" || this.seatOf(client) !== singerSeat(g)) return;
      try {
        this.toVote(typeof msg?.letter === "string" ? msg.letter : null);
      } catch (e) {
        this.oops(
          client,
          e instanceof RuleError ? e.message : "Pick the letter your song ended on.",
        );
      }
    });

    this.onMessage("vote", (client, msg: { yes?: unknown }) => {
      const g = this.game;
      const seat = this.seatOf(client);
      if (!g || g.phase !== "vote" || seat === null || typeof msg?.yes !== "boolean") return;
      try {
        this.game = castVote(g, seat, msg.yes);
      } catch {
        return;
      }
      if (voteDecision(this.game)) this.closeTheVote();
      else this.sendTables();
    });

    this.onMessage("end", (client) => {
      if (!this.isHost(client) || !this.game || this.game.phase === "finished") return;
      this.note("The host ended the game.");
      this.endGame(finish(this.game));
    });

    this.onMessage("playAgain", (client) => {
      if (!this.isHost(client) || this.game?.phase !== "finished") return;
      this.clearTimer();
      this.game = null;
      this.deadline = null;
      this.note("Back to the room. The host can start a new game.");
      this.lobby.backToWaiting();
      this.sendTables();
    });
  }

  async onJoin(client: Client, options: Partial<JoinOptions>) {
    // Mid-game, keep the seats of singers who left out of reach, so a
    // newcomer never takes over someone else's lives and songs.
    const g = this.game;
    let seat = this.seats.findIndex((s, i) => s === null && !(g && playerAt(g, i)));
    if (seat < 0) seat = this.seats.findIndex((s) => s === null);
    if (seat < 0) throw new Error("This table is full.");
    const name = this.uniqueName(cleanName(options?.name) || "Player");
    const first = this.seats.every((s) => s === null);
    this.seats[seat] = { name, sessionId: client.sessionId, connected: true };
    if (first) this.hostSeat = seat;
    this.note(
      this.game ? `${name} joined. They can vote now and sing next game.` : `${name} joined.`,
    );
    this.sendTables();
    await this.lobby.joined(client, name);
  }

  async onDrop(client: Client) {
    const seat = this.seatOf(client);
    if (seat === null) return;
    this.seats[seat]!.connected = false;
    this.sendTables();
    try {
      await this.allowReconnection(client, RECONNECT_SECONDS);
    } catch {
      // Didn't come back in time: onLeave frees the seat.
    }
  }

  async onReconnect(client: Client) {
    const seat = this.seatOf(client);
    if (seat === null) return;
    this.seats[seat]!.connected = true;
    this.sendTables();
    await this.lobby.reconnected(client, this.seats[seat]!.name);
  }

  onLeave(client: Client) {
    const seat = this.seatOf(client);
    if (seat === null) return;
    const name = this.seats[seat]!.name;
    this.seats[seat] = null;
    this.note(`${name} left.`);
    if (this.game && this.game.phase !== "finished" && playerAt(this.game, seat)) {
      const wasTurn = singerSeat(this.game) === seat && this.game.phase !== "result";
      this.game = removePlayer(this.game, seat);
      if (wasTurn) this.enterStep();
      else if (this.game.phase === "vote" && voteDecision(this.game)) this.closeTheVote();
    }
    if (seat === this.hostSeat) this.passHost();
    this.lobby.left();
    this.sendTables();
  }

  onDispose() {
    this.clearTimer();
    this.lobby.dispose();
    releaseCode(this.code);
  }

  // ---- turn flow -------------------------------------------------------

  /** Set the clock for the current step, then tell everyone. */
  private enterStep() {
    this.clearTimer();
    const g = this.game;
    if (!g) return;
    const singer = this.nameOf(singerSeat(g));
    if (g.phase === "think") {
      const letters = g.choices.map((l) => letterLabel(g.settings.alphabet, l)).join(" or ");
      this.note(`${singer}'s turn: a song starting with ${letters}.`);
      this.later(g.settings.thinkSeconds * 1000, () => {
        if (this.game?.phase !== "think") return;
        this.game = tooSlow(this.game);
        this.enterStep();
      });
    } else if (g.phase === "sing") {
      this.later(TURN_TIMING.singMs, () => {
        if (this.game?.phase === "sing") this.toVote(null);
      });
    } else if (g.phase === "vote") {
      this.later(TURN_TIMING.voteMs, () => {
        if (this.game?.phase === "vote") this.closeTheVote();
      });
    } else if (g.phase === "result") {
      this.noteResult(g);
      this.later(TURN_TIMING.resultMs, () => {
        if (this.game?.phase !== "result") return;
        const next = nextTurn(this.game);
        if (next.phase === "finished") return this.endGame(next);
        this.game = next;
        this.enterStep();
      });
    }
    this.sendTables();
  }

  private toVote(letter: string | null) {
    const people = this.seats.flatMap((s, i) => (s?.connected ? [i] : []));
    this.game = finishSong(this.game!, letter, people);
    if (voteDecision(this.game)) return this.closeTheVote();
    this.enterStep();
  }

  private closeTheVote() {
    this.game = closeVote(this.game!);
    this.enterStep();
  }

  private noteResult(g: GameState) {
    const r = g.last;
    if (!r) return;
    const name = this.nameOf(r.seat);
    const a = g.settings.alphabet;
    if (r.outcome === "counted") {
      this.note(
        r.endLetter
          ? `${name}'s song counts! Next letter: ${letterLabel(a, r.endLetter)}.`
          : `${name}'s song counts!`,
      );
    } else if (r.outcome === "voted-down") {
      this.note(`${name}'s song was voted down (${r.yes} yes, ${r.no} no).`);
    } else if (r.outcome === "too-slow") {
      this.note(`${name} ran out of time.`);
    }
    if (r.knockedOut) this.note(`${name} is out of lives.`);
  }

  private endGame(g: GameState) {
    this.clearTimer();
    this.game = g;
    this.deadline = null;
    const names = g.winners.map((s) => this.nameOf(s));
    if (names.length)
      this.note(`Game over! ${names.join(" and ")} ${names.length > 1 ? "win" : "wins"}.`);
    void onGameFinished({
      game: "antakshari",
      code: this.code,
      rounds: g.settings.rounds,
      players: g.players.map((p) => ({
        seat: p.seat,
        name: this.nameOf(p.seat),
        kind: "human",
        score: p.songs,
      })),
      winners: g.winners,
    }).catch((e) => console.error("saving scores failed", e));
    this.sendTables();
  }

  // ---- helpers ---------------------------------------------------------

  private later(wait: number, fn: () => void) {
    const scaled = ms(wait);
    this.deadline = Date.now() + scaled;
    this.timer = this.clock.setTimeout(fn, scaled);
  }

  private clearTimer() {
    this.timer?.clear();
    this.timer = null;
    this.deadline = null;
  }

  private seatOf(client: Client): number | null {
    const i = this.seats.findIndex((s) => s?.sessionId === client.sessionId);
    return i < 0 ? null : i;
  }

  private isHost(client: Client) {
    return this.seatOf(client) === this.hostSeat;
  }

  private passHost() {
    const next = this.seats.findIndex(Boolean);
    if (next >= 0) {
      this.hostSeat = next;
      this.note(`${this.seats[next]!.name} is the host now.`);
    }
  }

  /** Names stay readable after someone leaves (the game still lists their seat). */
  private names = new Map<number, string>();
  private nameOf(seat: number) {
    return this.seats[seat]?.name ?? this.names.get(seat) ?? "A singer";
  }

  private uniqueName(name: string) {
    const taken = new Set(this.seats.filter(Boolean).map((s) => s!.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let n = 2; ; n++) {
      const candidate = `${name.slice(0, 13)} ${n}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
  }

  private note(text: string) {
    this.log = [...this.log.slice(-11), text];
  }

  private oops(client: Client, text: string) {
    client.send("oops", { text } satisfies ServerMessages["oops"]);
  }

  private tableFor(seat: number | null): TableView {
    for (const [i, s] of this.seats.entries()) if (s) this.names.set(i, s.name);
    const g = this.game;
    return {
      code: this.code,
      stage: g ? "playing" : "lobby",
      settings: this.settings,
      seats: this.seats.map((s, i) =>
        s === null
          ? g && playerAt(g, i)
            ? {
                name: this.nameOf(i),
                connected: false,
                isHost: false,
                isYou: false,
                inGame: true,
                gone: true,
              }
            : null
          : {
              name: s.name,
              connected: s.connected,
              isHost: i === this.hostSeat,
              isYou: i === seat,
              inGame: Boolean(g && playerAt(g, i)),
              gone: false,
            },
      ),
      mySeat: seat,
      game: g,
      deadline: this.deadline,
      log: this.log,
      lobby: this.lobby.info(),
    };
  }

  private sendTables() {
    for (const client of this.clients) {
      client.send("table", this.tableFor(this.seatOf(client)) satisfies ServerMessages["table"]);
    }
  }
}
