/**
 * One Holi table: eight seats in two teams, a host, chat, bots, and the
 * fixed-tick match loop.
 *
 * It knows nothing about networks. The game server wraps it in a Colyseus
 * room, and the web page wraps it for a solo match with bot teammates and
 * bot rivals in the browser. Both give it a TableHost for time, randomness
 * and sending.
 */
import { BOT_NAMES, type BotMemory, botInput, newBotMemory } from "./bots";
import {
  CHAT_MAX,
  type ChatLine,
  type ClientMessages,
  cleanName,
  DEFAULT_TEAM_SIZE,
  type GridSync,
  type MatchResult,
  SEATS,
  SEATS_PER_TEAM,
  type Snapshot,
  type TableView,
  TEAM_SIZES,
  type TeamSize,
  teamOfSeat,
  toSnapshot,
} from "./protocol";
import {
  coverage,
  createMatch,
  encodeGrid,
  IDLE,
  type Input,
  type MatchState,
  sanitizeInput,
  step,
  type Team,
  TICK_MS,
  winner,
} from "./rules";

export interface Timing {
  tickMs: number;
  chatGap: number;
  matchSeconds: number;
}

/** speed=10 runs the match clock 10x faster (tests). */
export function makeTiming(speed = 1, opts: { matchSeconds?: number } = {}): Timing {
  const s = Math.max(0.01, speed || 1);
  return {
    tickMs: Math.max(1, Math.round(TICK_MS / s)),
    chatGap: 600,
    matchSeconds: opts.matchSeconds ?? 180,
  };
}

export interface TableHost {
  now(): number;
  /** Run fn after ms; returns a function that cancels it. */
  later(ms: number, fn: () => void): () => void;
  rng(): number;
  /** Lobby or results changed: send each player their table view. */
  changed(): void;
  /** A tick happened: send this to everyone. */
  snap(snapshot: Snapshot): void;
  /** Send the whole paint grid, to one client or (null) to everyone. */
  grid(clientId: string | null, sync: GridSync): void;
  chat(line: ChatLine): void;
  oops(clientId: string, text: string): void;
  /** A match finished: the hook for the later coins / XP system. */
  finished?(result: MatchResult, table: { code: string }): void;
  /** A match started, or the table went back to waiting (for the shared lobby). */
  started?(): void;
  backToLobby?(): void;
}

export interface Seat {
  name: string;
  kind: "human" | "bot";
  clientId: string | null;
  connected: boolean;
  lastChat: number;
}

const MAX_QUEUE = 6;

export class HoliTable {
  readonly code: string;
  readonly quick: boolean;
  seats: (Seat | null)[] = Array(SEATS).fill(null);
  hostSeat = 0;
  teamSize: TeamSize;
  stage: TableView["stage"] = "lobby";
  match: MatchState | null = null;
  result: MatchResult | null = null;
  chatLines: ChatLine[] = [];
  readonly timing: Timing;

  private chatId = 0;
  private stopTick: (() => void) | null = null;
  private queues = new Map<number, Input[]>();
  private lastInput = new Map<number, Input>();
  private bots = new Map<number, BotMemory>();
  private disposed = false;

  constructor(
    private readonly host: TableHost,
    opts: {
      code: string;
      timing?: Timing;
      teamSize?: TeamSize;
      /** Quick play with strangers: anyone may start the next match. */
      quick?: boolean;
    },
  ) {
    this.code = opts.code;
    this.timing = opts.timing ?? makeTiming();
    this.teamSize = TEAM_SIZES.includes(opts.teamSize as TeamSize)
      ? (opts.teamSize as TeamSize)
      : DEFAULT_TEAM_SIZE;
    this.quick = !!opts.quick;
  }

  // ---- seats ------------------------------------------------------------

  private usable(seat: number) {
    return seat % SEATS_PER_TEAM < this.teamSize;
  }

  private humansOn(team: Team) {
    return this.seats.filter((s, i) => s?.kind === "human" && teamOfSeat(i) === team).length;
  }

  /** A free seat on `team`: empty in the lobby, or a bot's during a match. */
  private freeSeat(team: Team): number {
    for (let k = 0; k < SEATS_PER_TEAM; k++) {
      const i = team * SEATS_PER_TEAM + k;
      if (!this.usable(i)) continue;
      const s = this.seats[i];
      if (this.stage === "lobby" ? s === null : s === null || s.kind === "bot") return i;
    }
    return -1;
  }

  /** People (not bots) at the table. */
  humanCount(): number {
    return this.seats.filter((s) => s?.kind === "human").length;
  }

  /** People the teams can hold. */
  get capacity(): number {
    return this.teamSize * 2;
  }

  /** Is there a seat for one more person (an empty one, or a bot's mid-match)? */
  hasRoom(): boolean {
    return this.freeSeat(0) >= 0 || this.freeSeat(1) >= 0;
  }

  /** Seat a new person. Throws when the table is full. Returns their seat. */
  join(clientId: string, rawName: unknown, wanted?: unknown): number {
    const name = this.uniqueName(cleanName(rawName) || "Player");
    const order: Team[] =
      wanted === 0 || wanted === 1
        ? [wanted, (1 - wanted) as Team]
        : this.humansOn(0) <= this.humansOn(1)
          ? [0, 1]
          : [1, 0];
    let seat = -1;
    for (const t of order) {
      seat = this.freeSeat(t);
      if (seat >= 0) break;
    }
    if (seat < 0) throw new Error("This table is full.");
    const was = this.seats[seat];
    const hadHuman = this.seats.some((s) => s?.kind === "human");
    this.seats[seat] = { name, kind: "human", clientId, connected: true, lastChat: -Infinity };
    if (!hadHuman || this.seats[this.hostSeat]?.kind !== "human") this.hostSeat = seat;
    this.bots.delete(seat);
    const runner = this.match?.runners.find((r) => r.id === seat);
    if (runner) {
      runner.name = name;
      this.note(`${name} took over from ${was?.name ?? "a bot"}.`);
      this.host.grid(clientId, this.gridSync());
    } else {
      this.note(`${name} joined team ${teamName(teamOfSeat(seat))}.`);
    }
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
    if (this.match) this.host.grid(clientId, this.gridSync());
    this.host.changed();
  }

  /** Gone for good: a bot takes over during a match, the seat empties otherwise. */
  leave(clientId: string) {
    const seat = this.seatOf(clientId);
    if (seat === null) return;
    const name = this.seats[seat]!.name;
    this.queues.delete(seat);
    this.lastInput.delete(seat);
    if (this.match) {
      const botName = this.botName();
      this.seats[seat] = {
        name: botName,
        kind: "bot",
        clientId: null,
        connected: true,
        lastChat: -Infinity,
      };
      this.bots.set(seat, newBotMemory());
      const runner = this.match.runners.find((r) => r.id === seat);
      if (runner) runner.name = botName;
      this.note(`${name} left; ${botName} plays on for them.`);
    } else {
      this.seats[seat] = null;
      this.note(`${name} left.`);
    }
    if (this.hostSeat === seat) {
      const next = this.seats.findIndex((s) => s?.kind === "human");
      if (next >= 0) this.hostSeat = next;
    }
    this.host.changed();
  }

  // ---- messages -----------------------------------------------------------

  handle<K extends keyof ClientMessages>(clientId: string, type: K, payload: unknown) {
    const seat = this.seatOf(clientId);
    if (seat === null || this.disposed) return;
    const msg = (payload ?? {}) as Record<string, unknown>;
    switch (type) {
      case "input": {
        const inp = sanitizeInput(payload);
        if (inp && this.match) this.queueInput(seat, inp);
        return;
      }
      case "setTeam": {
        if (this.stage !== "lobby") return;
        const team = msg.team === 1 ? 1 : 0;
        if (teamOfSeat(seat) === team) return;
        const to = this.freeSeat(team);
        if (to < 0) return this.host.oops(clientId, `Team ${teamName(team)} is full.`);
        this.seats[to] = this.seats[seat];
        this.seats[seat] = null;
        if (this.hostSeat === seat) this.hostSeat = to;
        this.host.changed();
        return;
      }
      case "setSize": {
        if (this.stage !== "lobby" || seat !== this.hostSeat) return;
        const size = msg.size as TeamSize;
        if (!TEAM_SIZES.includes(size)) return;
        const old = this.teamSize;
        this.teamSize = size;
        // Anyone now outside the teams moves to a free seat.
        for (let i = 0; i < SEATS; i++) {
          if (this.usable(i) || !this.seats[i]) continue;
          const to =
            this.freeSeat(teamOfSeat(i)) >= 0
              ? this.freeSeat(teamOfSeat(i))
              : this.freeSeat((1 - teamOfSeat(i)) as Team);
          if (to < 0) {
            this.teamSize = old;
            return this.host.oops(clientId, "Too many players for teams that small.");
          }
          this.seats[to] = this.seats[i];
          this.seats[i] = null;
          if (this.hostSeat === i) this.hostSeat = to;
        }
        this.host.changed();
        return;
      }
      case "start": {
        if (seat !== this.hostSeat) return this.host.oops(clientId, "Only the host can start.");
        this.start();
        return;
      }
      case "playAgain": {
        if (this.stage !== "over") return;
        if (!this.quick && seat !== this.hostSeat)
          return this.host.oops(clientId, "The host starts the next match.");
        this.backToLobby();
        return;
      }
      case "chat": {
        const text =
          typeof msg.text === "string"
            ? msg.text.replace(/\s+/g, " ").trim().slice(0, CHAT_MAX)
            : "";
        const s = this.seats[seat]!;
        const now = this.host.now();
        if (!text || now - s.lastChat < this.timing.chatGap) return;
        s.lastChat = now;
        this.say(seat, s.name, text);
        return;
      }
    }
  }

  private queueInput(seat: number, inp: Input) {
    const q = this.queues.get(seat) ?? [];
    const last = q[q.length - 1] ?? this.lastInput.get(seat);
    if (last && inp.seq <= last.seq) return;
    q.push(inp);
    while (q.length > MAX_QUEUE) {
      const dropped = q.shift()!;
      // Never lose a balloon throw when catching up.
      if (dropped.throwAt && !q[0].throwAt) q[0] = { ...q[0], throwAt: dropped.throwAt };
    }
    this.queues.set(seat, q);
  }

  // ---- the match --------------------------------------------------------

  start() {
    if (this.stage !== "lobby" || this.disposed) return;
    // Bots fill every empty seat in the teams.
    const used = new Set(this.seats.filter(Boolean).map((s) => s!.name));
    for (let i = 0; i < SEATS; i++) {
      if (!this.usable(i)) {
        this.seats[i] = null;
        continue;
      }
      if (this.seats[i]) continue;
      const name = this.botName(used);
      used.add(name);
      this.seats[i] = { name, kind: "bot", clientId: null, connected: true, lastChat: -Infinity };
      this.bots.set(i, newBotMemory());
    }
    const entrants = this.seats.flatMap((s, i) =>
      s ? [{ id: i, team: teamOfSeat(i), name: s.name }] : [],
    );
    this.match = createMatch(entrants, { matchSeconds: this.timing.matchSeconds });
    this.result = null;
    this.queues.clear();
    this.lastInput.clear();
    this.stage = "playing";
    this.note("Holi hai! Cover the square in your colour.");
    this.host.grid(null, this.gridSync());
    this.host.changed();
    this.host.started?.();
    this.scheduleTick();
  }

  private scheduleTick() {
    this.stopTick = this.host.later(this.timing.tickMs, () => this.tick());
  }

  /** One fixed step of the match. Public for tests. */
  tick() {
    const m = this.match;
    if (!m || this.disposed) return;
    const inputs = new Map<number, Input>();
    for (const r of m.runners) {
      const seat = this.seats[r.id];
      if (!seat) continue;
      if (seat.kind === "bot") {
        let mem = this.bots.get(r.id);
        if (!mem) this.bots.set(r.id, (mem = newBotMemory()));
        inputs.set(r.id, botInput(m, r, mem, this.host.rng));
        continue;
      }
      const q = this.queues.get(r.id);
      const next = q?.shift();
      if (next) {
        this.lastInput.set(r.id, next);
        inputs.set(r.id, next);
      } else {
        // Nothing new arrived this tick: keep moving and spraying as before.
        const last = this.lastInput.get(r.id);
        inputs.set(r.id, last ? { ...last, throwAt: null } : { ...IDLE, ax: r.ax, ay: r.ay });
        if (!seat.connected) inputs.set(r.id, { ...IDLE, ax: r.ax, ay: r.ay });
      }
    }
    step(m, inputs, this.host.rng);
    this.host.snap(toSnapshot(m));
    if (m.phase === "over") return this.finish();
    this.scheduleTick();
  }

  private finish() {
    const m = this.match!;
    const cov = coverage(m);
    const win = winner(m) ?? "draw";
    this.result = {
      coverage: [Math.round(cov[0] * 1000) / 1000, Math.round(cov[1] * 1000) / 1000],
      winner: win,
      players: m.runners.map((r) => ({
        seat: r.id,
        name: r.name,
        team: r.team,
        kind: this.seats[r.id]?.kind ?? "bot",
        thrown: r.stats.thrown,
        dizzied: r.stats.dizzied,
        timesDizzy: r.stats.timesDizzy,
      })),
    };
    this.stage = "over";
    this.stopTick = null;
    this.note(
      win === "draw"
        ? "Time! It's a draw."
        : `Time! Team ${teamName(win)} wins with ${Math.round(cov[win] * 100)}% of the square.`,
    );
    this.host.finished?.(this.result, { code: this.code });
    this.host.changed();
  }

  private backToLobby() {
    this.stopTick?.();
    this.stopTick = null;
    this.match = null;
    this.stage = "lobby";
    this.bots.clear();
    for (let i = 0; i < SEATS; i++) if (this.seats[i]?.kind === "bot") this.seats[i] = null;
    // Drop people who disconnected during the match.
    for (let i = 0; i < SEATS; i++)
      if (this.seats[i] && !this.seats[i]!.connected) this.seats[i] = null;
    if (this.seats[this.hostSeat]?.kind !== "human") {
      const next = this.seats.findIndex((s) => s?.kind === "human");
      this.hostSeat = Math.max(0, next);
    }
    this.host.changed();
    this.host.backToLobby?.();
  }

  gridSync(): GridSync {
    return { tick: this.match?.tick ?? 0, grid: this.match ? encodeGrid(this.match.grid) : "" };
  }

  // ---- views ------------------------------------------------------------

  viewFor(clientId: string): TableView {
    const mySeat = this.seatOf(clientId);
    return {
      code: this.code,
      stage: this.stage,
      quick: this.quick,
      teamSize: this.teamSize,
      seats: this.seats.map((s, i) =>
        s
          ? {
              name: s.name,
              kind: s.kind,
              team: teamOfSeat(i),
              connected: s.connected,
              isHost: i === this.hostSeat && s.kind === "human",
              isYou: i === mySeat,
            }
          : null,
      ),
      mySeat,
      result: this.result,
    };
  }

  seatOf(clientId: string): number | null {
    const i = this.seats.findIndex((s) => s?.kind === "human" && s.clientId === clientId);
    return i >= 0 ? i : null;
  }

  dispose() {
    this.disposed = true;
    this.stopTick?.();
  }

  // ---- helpers ------------------------------------------------------------

  private uniqueName(name: string) {
    const taken = new Set(this.seats.filter((s) => s?.kind === "human").map((s) => s!.name));
    if (!taken.has(name)) return name;
    for (let n = 2; ; n++) if (!taken.has(`${name} ${n}`)) return `${name} ${n}`;
  }

  private botName(used = new Set(this.seats.filter(Boolean).map((s) => s!.name))) {
    const free = BOT_NAMES.filter((n) => !used.has(n));
    const pool = free.length ? free : BOT_NAMES;
    return pool[Math.floor(this.host.rng() * pool.length)];
  }

  private note(text: string) {
    this.say(null, "Khelghar", text);
  }

  private say(seat: number | null, name: string, text: string) {
    const line: ChatLine = { id: ++this.chatId, seat, name, text };
    this.chatLines = [...this.chatLines.slice(-49), line];
    this.host.chat(line);
  }
}

/** Pink and blue: two Holi powders that stay easy to tell apart for colour-blind players. */
export const TEAM_NAMES = ["Gulabi", "Nilo"] as const;
export const teamName = (t: Team) => TEAM_NAMES[t];
