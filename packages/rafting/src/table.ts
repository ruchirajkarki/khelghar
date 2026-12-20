/**
 * One raft: seats, host, chat, bots and the fixed-step race loop.
 *
 * It knows nothing about networks. The game server wraps it in a Colyseus
 * room, and the web page wraps it for a solo run with three bot paddlers.
 * Both give it a TableHost for time, timers, randomness and sending.
 *
 * Players only ever send paddle strokes and pulls. The table queues them
 * and applies them on the next tick, so the raft's path is decided here.
 */
import {
  type BotClock,
  botActions,
  followHuman,
  type GuideMemory,
  newBotClock,
  newGuideMemory,
  type Plan,
  planLine,
} from "./bots";
import { DEFAULT_GRADE, type Grade, isGrade, makeCourse, medalFor } from "./course";
import {
  type Dir,
  DT,
  finalTime,
  newWorld,
  PHYS,
  type RaftEvent,
  SEATS,
  type SeatAction,
  step,
  swimmersInReach,
  TICK_MS,
  type World,
} from "./physics";
import {
  CHAT_MAX,
  type ChatLine,
  type ClientMessages,
  cleanName,
  type Phase,
  type RunResult,
  type Snap,
  type TableView,
} from "./protocol";

export const BOT_NAMES = ["Pemba", "Sita", "Hari", "Dawa", "Kanchi", "Bikash", "Maya", "Ang"];

export interface Timing {
  countdown: number;
  /** Least gap between two chat lines from one player (ms). */
  chatGap: number;
}

export function makeTiming(speed = 1): Timing {
  const s = Math.max(0.01, speed || 1);
  return { countdown: Math.round(3_000 / s), chatGap: 600 };
}

export interface TableHost {
  now(): number;
  /** Run fn every ms; returns a function that stops it. */
  every(ms: number, fn: () => void): () => void;
  later(ms: number, fn: () => void): () => void;
  rng(): number;
  /** Seats, phase or result changed: send each player their view. */
  changed(): void;
  /** A new snapshot for everyone (every tick during a run). */
  snap(snap: Snap): void;
  chat(line: ChatLine): void;
  oops(clientId: string, text: string): void;
  /** A run started (from "start", or the shared lobby filling seats with bots). */
  started?(): void;
  /** A finished run went back to the put-in to wait for the next one. */
  backToLobby?(): void;
  finished?(result: RunResult, table: RaftTable): void;
}

export interface Seat {
  name: string;
  kind: "human" | "bot";
  clientId: string | null;
  connected: boolean;
  lastChat: number;
}

export class RaftTable {
  readonly code: string;
  grade: Grade;
  phase: Phase = "lobby";
  seats: (Seat | null)[] = Array(SEATS).fill(null);
  hostSeat = 0;
  seed: number | null = null;
  world: World | null = null;
  result: RunResult | null = null;
  chatLines: ChatLine[] = [];
  readonly timing: Timing;

  private chatId = 0;
  private stopLoop: (() => void) | null = null;
  private timers: (() => void)[] = [];
  private queued = new Map<number, SeatAction>();
  private guide: GuideMemory = newGuideMemory();
  private clock: BotClock = newBotClock();
  private plan: Plan | null = null;
  private pending: RaftEvent[] = [];
  private countdownLeft = 0;

  constructor(
    private readonly host: TableHost,
    opts: { code: string; grade?: unknown; timing?: Timing },
  ) {
    this.code = opts.code;
    this.grade = isGrade(opts.grade) ? opts.grade : DEFAULT_GRADE;
    this.timing = opts.timing ?? makeTiming();
  }

  // ---- people coming and going ----------------------------------------

  join(clientId: string, rawName: unknown): number {
    const name = this.uniqueName(cleanName(rawName) || "Paddler");
    const racing = this.phase !== "lobby";
    // In the lobby: any empty seat. Mid-run: take over a bot's paddle.
    const seat = racing
      ? this.seats.findIndex((s) => s?.kind === "bot")
      : this.seats.findIndex((s) => s === null);
    if (seat < 0) throw new Error("This raft is full.");
    const wasBot = this.seats[seat];
    const isFirst = this.seats.every((s) => s === null || s.kind === "bot");
    this.seats[seat] = { name, kind: "human", clientId, connected: true, lastChat: -Infinity };
    if (isFirst || this.seats[this.hostSeat]?.kind !== "human") this.hostSeat = seat;
    this.note(racing ? `${name} took ${wasBot?.name ?? "a bot"}'s paddle.` : `${name} climbed in.`);
    this.host.changed();
    return seat;
  }

  drop(clientId: string) {
    const seat = this.seatOf(clientId);
    if (seat === null) return;
    this.seats[seat]!.connected = false;
    this.host.changed();
  }

  reconnect(clientId: string) {
    const seat = this.seatOf(clientId);
    if (seat === null) return;
    this.seats[seat]!.connected = true;
    this.host.changed();
  }

  leave(clientId: string) {
    const seat = this.seatOf(clientId);
    if (seat === null) return;
    const s = this.seats[seat]!;
    if (this.phase === "lobby") {
      this.seats[seat] = null;
      this.note(`${s.name} left.`);
    } else {
      this.seats[seat] = { ...s, kind: "bot", clientId: null, connected: true };
      this.note(`${s.name} left. A bot paddles their side now.`);
    }
    if (seat === this.hostSeat) this.passHost();
    this.host.changed();
  }

  dispose() {
    this.stopLoop?.();
    this.stopLoop = null;
    for (const t of this.timers) t();
    this.timers = [];
  }

  // ---- messages ----------------------------------------------------------

  handle<K extends keyof ClientMessages>(
    clientId: string,
    type: K,
    msg: ClientMessages[K] | undefined,
  ) {
    const seat = this.seatOf(clientId);
    if (seat === null) return;
    const m = (msg ?? {}) as Record<string, unknown>;
    switch (type) {
      case "setGrade":
        if (seat !== this.hostSeat || this.phase !== "lobby") return;
        if (isGrade(m.grade)) {
          this.grade = m.grade;
          this.host.changed();
        }
        return;
      case "start":
        if (seat !== this.hostSeat)
          return this.host.oops(clientId, "Only the host can start the run.");
        this.startRun();
        return;
      case "stroke": {
        if (this.phase !== "running") return;
        const dir: Dir = m.dir === -1 ? -1 : 1;
        this.queued.set(seat, { seat, action: { type: "stroke", dir } });
        return;
      }
      case "pull":
        if (this.phase !== "running") return;
        this.queued.set(seat, { seat, action: { type: "pull" } });
        return;
      case "chat": {
        const s = this.seats[seat]!;
        const text = typeof m.text === "string" ? m.text.trim().slice(0, CHAT_MAX) : "";
        if (!text) return;
        const now = this.host.now();
        if (now - s.lastChat < this.timing.chatGap) return;
        s.lastChat = now;
        this.say(seat, text);
        return;
      }
      case "playAgain":
        if (seat !== this.hostSeat || this.phase !== "finished") return;
        this.backToLobby();
        return;
    }
  }

  // ---- views ---------------------------------------------------------------

  viewFor(clientId: string | null): TableView {
    const mySeat = clientId === null ? null : this.seatOf(clientId);
    return {
      code: this.code,
      phase: this.phase,
      grade: this.grade,
      seats: this.seats.map((s, i) =>
        s === null
          ? null
          : {
              name: s.name,
              kind: s.kind,
              connected: s.connected,
              isHost: i === this.hostSeat && s.kind === "human",
              isYou: i === mySeat,
            },
      ),
      mySeat,
      seed: this.seed,
      result: this.result,
    };
  }

  seatOf(clientId: string): number | null {
    const i = this.seats.findIndex((s) => s?.clientId === clientId);
    return i < 0 ? null : i;
  }

  /** People (not bots) in the raft. */
  humanCount() {
    return this.seats.filter((s) => s?.kind === "human").length;
  }

  isPlaying() {
    return this.phase !== "lobby";
  }

  // ---- the run -------------------------------------------------------------

  /** Bots take every empty paddle and the countdown starts. Ignored mid-run. */
  startRun() {
    if (this.phase !== "lobby") return;
    const taken = new Set(this.seats.filter((s) => s).map((s) => s!.name));
    const names = BOT_NAMES.filter((n) => !taken.has(n));
    for (let i = 0; i < SEATS; i++) {
      if (this.seats[i]) continue;
      const pick = Math.floor(this.host.rng() * names.length);
      const [name] = names.splice(pick, 1);
      this.seats[i] = {
        name: name ?? `Bot ${i + 1}`,
        kind: "bot",
        clientId: null,
        connected: true,
        lastChat: -Infinity,
      };
    }
    this.seed = Math.floor(this.host.rng() * 2 ** 31);
    this.world = newWorld(makeCourse(this.seed, this.grade));
    this.guide = newGuideMemory();
    this.clock = newBotClock();
    this.queued.clear();
    this.pending = [];
    this.result = null;
    this.phase = "countdown";
    this.countdownLeft = this.timing.countdown;
    this.plan = planLine(this.world, this.guide);
    this.stopLoop = this.host.every(TICK_MS, () => this.tick());
    this.host.started?.();
    this.host.changed();
  }

  /** One fixed step. Runs every TICK_MS while racing. */
  tick() {
    const w = this.world;
    if (!w) return;
    if (this.phase === "countdown") {
      this.countdownLeft -= TICK_MS;
      if (this.countdownLeft <= 0) {
        this.phase = "running";
        this.host.changed();
      }
      this.sendSnap(-Math.max(0, this.countdownLeft) / 1000);
      return;
    }
    if (this.phase !== "running") return;

    const rng = () => this.host.rng();
    const human = [...this.queued.values()];
    this.queued.clear();
    for (const a of human) {
      if (a.action.type === "stroke" && w.paddlers[a.seat].inRaft)
        followHuman(this.clock, w.t, rng);
    }
    this.plan = planLine(w, this.guide);
    const bots = botActions(w, this.plan, (s) => this.botPlays(s), this.clock, rng);
    step(w, [...human, ...bots], rng, DT);
    this.pending.push(...w.events);
    for (const e of w.events) this.narrate(e);
    this.sendSnap(w.t);
    if (w.finished) this.finish();
  }

  /** Bots paddle bot seats and the seats of people who dropped. */
  private botPlays(seat: number) {
    const s = this.seats[seat];
    return !s || s.kind === "bot" || !s.connected;
  }

  private sendSnap(t: number) {
    const w = this.world!;
    const p = this.plan!;
    const snap: Snap = {
      t: round(t, 2),
      raft: {
        x: round(w.raft.x, 3),
        y: round(w.raft.y, 3),
        vx: round(w.raft.vx, 3),
        vy: round(w.raft.vy, 3),
        heading: round(w.raft.heading, 4),
        spin: round(w.raft.spin, 3),
      },
      paddlers: w.paddlers.map((q) => ({
        inRaft: q.inRaft,
        x: round(q.x, 2),
        y: round(q.y, 2),
        since: Math.min(99, round(w.t - q.lastStroke, 2)),
        out: round(q.outFor, 1),
      })),
      events: this.pending,
      guide: {
        call: p.call,
        left: p.left,
        right: p.right,
        aimX: round(p.aimX, 1),
        aimY: round(p.aimY, 1),
      },
      bumps: w.bumps,
      penalty: w.penalty,
      reach: swimmersInReach(w),
    };
    this.pending = [];
    this.host.snap(snap);
  }

  private finish() {
    const w = this.world!;
    this.stopLoop?.();
    this.stopLoop = null;
    const time = finalTime(w);
    const outOfTime = w.raft.y < w.course.length;
    this.result = {
      grade: this.grade,
      time: round(time, 2),
      raceTime: round(w.t, 2),
      penalty: w.penalty,
      medal: outOfTime ? "none" : medalFor(this.grade, time),
      bumps: w.bumps,
      outOfTime,
      seats: this.seats.map((s, i) => ({
        name: s?.name ?? "",
        kind: s?.kind ?? "bot",
        ...w.paddlers[i].stats,
      })),
    };
    this.phase = "finished";
    this.note(
      outOfTime
        ? "The light is going. The safety crew tows you to the beach."
        : `Kuringhat beach! ${fmtTime(time)}.`,
    );
    this.host.changed();
    this.host.finished?.(this.result, this);
  }

  private backToLobby() {
    for (let i = 0; i < SEATS; i++) if (this.seats[i]?.kind === "bot") this.seats[i] = null;
    this.phase = "lobby";
    this.world = null;
    this.seed = null;
    this.result = null;
    this.host.backToLobby?.();
    this.host.changed();
  }

  /** A few table notes so the chat tells the story of the run. */
  private narrate(e: RaftEvent) {
    const name = (seat: number) => this.seats[seat]?.name ?? "Someone";
    if (e.kind === "overboard") this.note(`${name(e.seat)} is in the water!`);
    if (e.kind === "rescued") this.note(`${name(e.by)} pulled ${name(e.seat)} back in.`);
    if (e.kind === "kayak")
      this.note(`The safety kayak brought ${name(e.seat)} back. +${PHYS.kayakPenalty} s`);
  }

  // ---- small helpers ----------------------------------------------------------

  private passHost() {
    const next = this.seats.findIndex((s) => s?.kind === "human");
    if (next >= 0 && next !== this.hostSeat) {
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
      const c = `${name.slice(0, 13)} ${n}`;
      if (!taken.has(c.toLowerCase())) return c;
    }
  }

  private say(seat: number | null, text: string) {
    const line: ChatLine = {
      id: ++this.chatId,
      seat,
      name: seat === null ? "" : this.seats[seat]!.name,
      text,
    };
    this.chatLines = [...this.chatLines.slice(-29), line];
    this.host.chat(line);
  }

  private note(text: string) {
    this.say(null, text);
  }
}

const round = (n: number, d: number) => {
  const k = 10 ** d;
  return Math.round(n * k) / k;
};

export function fmtTime(s: number) {
  const m = Math.floor(s / 60);
  const sec = s - m * 60;
  return `${m}:${sec.toFixed(1).padStart(4, "0")}`;
}
