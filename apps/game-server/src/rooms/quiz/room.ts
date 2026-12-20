/**
 * An online quiz battle: 2 to 8 friends join with a short code, the host picks
 * a category (or a mix), and everyone answers the same 10 questions.
 *
 * The server owns the clock and the questions. Each player is sent only their
 * own view (viewFor from the rules package): the question text leaves the
 * server when the question opens, and the right answer only after it closes.
 */
import { type Client, type Delayed, Room } from "@colyseus/core";
import {
  ANSWER_MS,
  addPlayer,
  allAnswered,
  builtInSource,
  CATEGORIES,
  type Category,
  type CategoryChoice,
  cleanName,
  countFor,
  createGame,
  isCategoryChoice,
  type JoinOptions,
  MAX_PLAYERS,
  MIN_PLAYERS,
  nextQuestion,
  openQuestion,
  pickQuestions,
  QUESTIONS_PER_GAME,
  type Question,
  type QuestionSource,
  type QuizState,
  questionProblems,
  type RoomView,
  RuleError,
  revealAnswer,
  type ServerMessages,
  submitAnswer,
  viewFor,
  winners,
} from "@khelghar/quiz";
import { claimCode, releaseCode } from "../../codes";
import { onGameFinished } from "../../hooks";
import { listenForReports, sendVoice, Talk } from "../../lobby";
import { TIMING } from "./timing";

/**
 * Where questions come from. Player-submitted questions (planned) would be a
 * second source here, reading approved rows from Postgres.
 */
const SOURCES: QuestionSource[] = [builtInSource];

async function loadBank(): Promise<Question[]> {
  const all = (await Promise.all(SOURCES.map((s) => s.load()))).flat();
  const seen = new Set<string>();
  return all.filter((q) => {
    if (seen.has(q.id) || questionProblems(q).length) return false;
    seen.add(q.id);
    return true;
  });
}

interface Player {
  id: string;
  name: string;
  connected: boolean;
  /** Left during a game: kept on the scoreboard, no longer waited for. */
  left: boolean;
}

export class QuizRoom extends Room {
  /** Names by session, for voice tickets on reconnect. */
  private talkNames = new Map<string, string>();
  /** Table talk (chat), the same as in lobby games. */
  private talk!: Talk;
  maxClients = MAX_PLAYERS;

  private code = "";
  private bank: Question[] = [];
  private counts = {} as Record<Category | "mixed", number>;
  private category: CategoryChoice = "mixed";
  private players: Player[] = [];
  private hostId = "";
  private game: QuizState | null = null;
  private deadline: number | null = null;
  /** Questions played in this room, used last next time. */
  private recent = new Set<string>();
  private timers: Delayed[] = [];

  async onCreate(options: Partial<JoinOptions>) {
    listenForReports(this, "quiz");
    this.talk = new Talk(this);
    this.code = claimCode();
    this.roomId = this.code;
    if (isCategoryChoice(options?.category)) this.category = options.category;
    this.bank = await loadBank();
    for (const c of [...CATEGORIES, "mixed"] as const) this.counts[c] = countFor(this.bank, c);

    this.onMessage("setCategory", (client, msg: { category?: unknown }) => {
      if (!this.isHost(client) || this.game) return;
      if (isCategoryChoice(msg?.category)) {
        this.category = msg.category;
        this.sendRooms();
      }
    });

    this.onMessage("start", (client) => {
      if (!this.isHost(client)) return this.oops(client, "Only the host can start.");
      if (this.game) return;
      const here = this.players.filter((p) => p.connected);
      if (here.length < MIN_PLAYERS) {
        return this.oops(client, `You need at least ${MIN_PLAYERS} players. Share the code!`);
      }
      this.startGame();
    });

    this.onMessage("answer", (client, msg: { index?: unknown; choice?: unknown }) => {
      const g = this.game;
      if (!g || g.phase !== "question") return;
      if (Number(msg?.index) !== g.index) return; // a late click from the last question
      try {
        const elapsed = Math.round((Date.now() - g.openedAt) * TIMING.speed);
        // Rules score in real seconds; tests run the clock faster.
        this.game = submitAnswer(
          g,
          client.sessionId,
          Number(msg?.choice),
          g.openedAt + Math.min(elapsed, ANSWER_MS),
        );
      } catch (e) {
        return this.oops(client, e instanceof RuleError ? e.message : "That answer didn't count.");
      }
      if (allAnswered(this.game, this.activeIds())) this.doReveal();
      else this.sendRooms();
    });

    this.onMessage("playAgain", (client) => {
      if (!this.isHost(client) || this.game?.phase !== "finished") return;
      this.backToLobby();
    });
  }

  onJoin(client: Client, options: Partial<JoinOptions>) {
    const name = this.uniqueName(cleanName(options?.name) || "Player");
    this.players.push({ id: client.sessionId, name, connected: true, left: false });
    if (!this.hostId || !this.players.some((p) => p.id === this.hostId && !p.left)) {
      this.hostId = client.sessionId;
    }
    if (this.game && this.game.phase !== "finished") {
      // A late friend joins in from the next question, starting at 0.
      this.game = addPlayer(this.game, { id: client.sessionId, name });
    }
    this.sendRooms();
    this.welcome(client, name);
  }

  async onDrop(client: Client) {
    const p = this.player(client.sessionId);
    if (!p) return;
    p.connected = false;
    this.sendRooms();
    // Don't hold up the question for someone who dropped.
    if (this.game?.phase === "question" && allAnswered(this.game, this.activeIds()))
      this.doReveal();
    try {
      await this.allowReconnection(client, TIMING.reconnectSeconds);
    } catch {
      // Didn't come back in time: onLeave tidies up.
    }
  }

  onReconnect(client: Client) {
    this.welcome(client, this.talkNames.get(client.sessionId) ?? "Player");
    const p = this.player(client.sessionId);
    if (!p) return;
    p.connected = true;
    this.sendRooms();
  }

  onLeave(client: Client) {
    this.talkNames.delete(client.sessionId);
    this.talk.unseat(client);
    const p = this.player(client.sessionId);
    if (!p) return;
    p.connected = false;
    if (this.game) {
      p.left = true; // keep their score on the board
    } else {
      this.players = this.players.filter((x) => x.id !== p.id);
    }
    if (p.id === this.hostId) {
      const next = this.players.find((x) => x.connected && !x.left);
      if (next) this.hostId = next.id;
    }
    if (this.game?.phase === "question" && allAnswered(this.game, this.activeIds()))
      this.doReveal();
    this.sendRooms();
  }

  onDispose() {
    this.clearTimers();
    releaseCode(this.code);
  }

  // ---- game flow -------------------------------------------------------

  private startGame() {
    // Players who left during the last game are gone for good now.
    this.players = this.players.filter((p) => !p.left);
    let questions;
    try {
      questions = pickQuestions(
        this.bank,
        this.category,
        QUESTIONS_PER_GAME,
        Math.random,
        this.recent,
      );
    } catch (e) {
      const host = this.clients.find((c) => c.sessionId === this.hostId);
      if (host)
        this.oops(host, e instanceof RuleError ? e.message : "Couldn't deal the questions.");
      return;
    }
    for (const q of questions) this.recent.add(q.id);
    this.game = createGame(this.players, questions);
    this.enterReady();
  }

  private enterReady() {
    this.clearTimers();
    this.deadline = Date.now() + TIMING.ready;
    this.later(TIMING.ready, () => this.doOpen());
    this.sendRooms();
  }

  private doOpen() {
    if (this.game?.phase !== "ready") return;
    this.clearTimers();
    const now = Date.now();
    this.game = openQuestion(this.game, now);
    this.deadline = now + TIMING.answer;
    this.later(TIMING.answer, () => this.doReveal());
    this.sendRooms();
  }

  private doReveal() {
    if (this.game?.phase !== "question") return;
    this.clearTimers();
    this.game = revealAnswer(this.game);
    this.deadline = Date.now() + TIMING.reveal;
    this.later(TIMING.reveal, () => this.doNext());
    this.sendRooms();
  }

  private doNext() {
    if (this.game?.phase !== "reveal") return;
    this.clearTimers();
    this.game = nextQuestion(this.game);
    if (this.game.phase === "finished") {
      this.deadline = null;
      this.reportFinished(this.game);
      this.sendRooms();
    } else {
      this.enterReady();
    }
  }

  private backToLobby() {
    this.clearTimers();
    this.game = null;
    this.deadline = null;
    this.players = this.players.filter((p) => !p.left);
    this.sendRooms();
  }

  /** Hook for points/XP later (see hooks.ts). Scores are kept in play only. */
  private reportFinished(g: QuizState) {
    const seatOf = new Map(g.players.map((p, i) => [p.id, i]));
    void onGameFinished({
      game: "quiz",
      code: this.code,
      rounds: g.questions.length,
      players: g.players.map((p, seat) => ({ seat, name: p.name, kind: "human", score: p.score })),
      winners: winners(g).map((id) => seatOf.get(id)!),
    }).catch((e) => console.error("saving scores failed", e));
  }

  // ---- helpers ---------------------------------------------------------

  /** Players the current question waits for. */
  private activeIds() {
    return this.players.filter((p) => p.connected && !p.left).map((p) => p.id);
  }

  private player(id: string) {
    return this.players.find((p) => p.id === id);
  }

  private isHost(client: Client) {
    return client.sessionId === this.hostId;
  }

  private later(ms: number, fn: () => void) {
    this.timers.push(this.clock.setTimeout(fn, ms));
  }

  private clearTimers() {
    for (const t of this.timers) t.clear();
    this.timers = [];
  }

  private uniqueName(name: string) {
    const taken = new Set(this.players.filter((p) => !p.left).map((p) => p.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let n = 2; ; n++) {
      const candidate = `${name.slice(0, 13)} ${n}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
  }

  private oops(client: Client, text: string) {
    client.send("oops", { text } satisfies ServerMessages["oops"]);
  }

  private viewFor(id: string): RoomView {
    return {
      code: this.code,
      stage: this.game ? "playing" : "lobby",
      category: this.category,
      counts: this.counts,
      players: this.players
        .filter((p) => !p.left)
        .map((p) => ({
          id: p.id,
          name: p.name,
          isHost: p.id === this.hostId,
          isYou: p.id === id,
          connected: p.connected,
        })),
      you: id,
      game: this.game ? viewFor(this.game, id) : null,
      deadline: this.deadline,
      serverNow: Date.now(),
    };
  }

  private sendRooms() {
    for (const client of this.clients) {
      client.send("room", this.viewFor(client.sessionId) satisfies ServerMessages["room"]);
    }
  }

  /** Voice ticket (and table talk) for someone at the table, as lobby games get. */
  private welcome(client: Client, name: string) {
    this.talkNames.set(client.sessionId, name);
    this.talk.seat(client, name);
    void sendVoice(client, { game: "quiz", code: this.roomId, name, mode: "private" });
  }
}
