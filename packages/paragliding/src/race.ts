/**
 * An online race: everyone launches from Sarangkot at the same moment into
 * the same sky, with bots if wanted, and the best landing score wins.
 *
 * It knows nothing about networks; the game server wraps it in a Colyseus
 * room. Each browser flies its own pilot on its own clock and sends every
 * change of control with the physics step it applies from. The server flies
 * a copy of every pilot from those inputs (a second behind, so inputs have
 * time to arrive) and its copy is the one that scores. Inputs that claim a
 * step too far ahead of the server's clock are refused.
 */
import { BOT_NAMES, BOT_SKILLS, type BotBrain, botControl, makeBrain } from "./bot";
import { type Control, Flight, GLIDE, isControl, STEP_MS } from "./flight";
import { cleanOptions, DEFAULT_OPTIONS, type FlightOptions } from "./options";
import {
  type ClientMessages,
  cleanName,
  MAX_PLAYERS,
  type Phase,
  type PilotView,
  type RaceView,
} from "./protocol";
import { compareScores, type Score, scoreFlight } from "./score";
import { makeSky, type Sky } from "./sky";

export interface RaceTiming {
  /** Countdown before launch. */
  getReady: number;
  /** The server's copies run this far behind real time, so inputs can arrive. */
  pastSlack: number;
  /** An input may claim a step up to this many steps ahead of the server's clock. */
  futureSteps: number;
  /** How often the server advances everyone and sends views. */
  tick: number;
}

export const DEFAULT_RACE_TIMING: RaceTiming = {
  getReady: 3500,
  pastSlack: 1000,
  futureSteps: 8,
  tick: 200,
};

export interface RaceHost {
  now(): number;
  /** Run fn after ms; returns a function that cancels it. */
  later(ms: number, fn: () => void): () => void;
  /** Random numbers for sky seeds. */
  rng(): number;
  /** Something changed: send each player their view. */
  changed(): void;
  oops(playerId: string, text: string): void;
  started?(): void;
  finished?(results: RaceResult[], race: GlideRace): void;
}

export interface RaceResult {
  id: string;
  name: string;
  isBot: boolean;
  place: number;
  score: Score;
}

interface Pilot {
  id: string;
  name: string;
  isBot: boolean;
  connected: boolean;
  colour: number;
  flight: Flight | null;
  brain?: BotBrain;
  control: Control;
  inputs: { s: number; c: Control }[];
  score: Score | null;
  place?: number;
  refused: number;
}

const MAX_QUEUED_INPUTS = 400;

/** Fly a bot up to `step`. */
export function flyBot(flight: Flight, brain: BotBrain, step: number) {
  while (flight.step < step && !flight.landed) flight.advance(botControl(flight, brain));
}

export class GlideRace {
  readonly code: string;
  readonly timing: RaceTiming;
  phase: Phase = "lobby";
  race = 0;
  options: FlightOptions;
  seed = 0;
  sky: Sky | null = null;
  private pilots = new Map<string, Pilot>();
  private hostId: string | null = null;
  private startAt = 0;
  private timers: (() => void)[] = [];
  private joins = 0;
  private bots = 0;

  constructor(
    private host: RaceHost,
    opts: { code: string; options?: Partial<FlightOptions>; timing?: Partial<RaceTiming> },
  ) {
    this.code = opts.code;
    this.options = cleanOptions(opts.options, DEFAULT_OPTIONS);
    this.timing = { ...DEFAULT_RACE_TIMING, ...opts.timing };
  }

  get size() {
    return this.pilots.size;
  }

  humanCount() {
    return [...this.pilots.values()].filter((p) => !p.isBot).length;
  }

  isPlaying() {
    return this.phase === "countdown" || this.phase === "flying";
  }

  join(id: string, name: unknown) {
    if (this.humanCount() >= MAX_PLAYERS) throw new Error("This race is full.");
    // A friend arriving before a race takes a bot's place.
    if (this.size >= MAX_PLAYERS && !this.isPlaying()) this.removeOneBot();
    if (this.size >= MAX_PLAYERS) throw new Error("This race is full.");
    this.joins++;
    const clean = cleanName(name) || `Pilot ${this.joins}`;
    this.pilots.set(id, this.newPilot(id, this.uniqueName(clean), false));
    if (!this.hostId) this.hostId = id;
    this.host.changed();
  }

  drop(id: string) {
    const p = this.pilots.get(id);
    if (p) {
      p.connected = false;
      this.host.changed();
    }
  }

  reconnect(id: string) {
    const p = this.pilots.get(id);
    if (p) {
      p.connected = true;
      this.host.changed();
    }
  }

  /** Gone for good. Someone mid-flight keeps flying (hands off) until they land. */
  leave(id: string) {
    const p = this.pilots.get(id);
    if (!p) return;
    if (p.flight && this.isPlaying()) p.connected = false;
    else this.pilots.delete(id);
    if (this.hostId === id) {
      this.hostId =
        [...this.pilots.values()].find((x) => !x.isBot && x.connected && x.id !== id)?.id ?? null;
    }
    this.host.changed();
  }

  handle<K extends keyof ClientMessages>(id: string, type: K, msg: ClientMessages[K]) {
    if (type === "start") this.start(id);
    else if (type === "setOptions") this.setOptions(id, msg);
    else if (type === "input") {
      const m = msg as ClientMessages["input"];
      this.input(id, m?.s, m?.c);
    }
  }

  setOptions(by: string, opts: unknown) {
    if (by !== this.hostId) return this.host.oops(by, "Only the host can change the rules.");
    if (this.isPlaying()) return this.host.oops(by, "Wait for this flight to finish.");
    this.options = cleanOptions(opts, this.options);
    this.host.changed();
  }

  /** Host only: start with the number of bots the rules ask for. */
  start(by: string) {
    if (by !== this.hostId) return this.host.oops(by, "Only the host can start.");
    if (this.isPlaying()) return;
    this.begin(this.options.bots);
  }

  /** Start now, with bots up to `fillTo` pilots (at least the rules' bot count). */
  startWithBots(fillTo: number) {
    if (this.isPlaying()) return;
    const humans = this.connectedHumans();
    this.begin(Math.max(this.options.bots, fillTo - humans));
  }

  /** From step s on, this pilot holds control c. */
  input(id: string, s: unknown, c: unknown) {
    const p = this.pilots.get(id);
    if (!p?.flight || p.isBot || !this.isPlaying()) return;
    if (!isControl(c) || typeof s !== "number" || !Number.isInteger(s) || s < 0) return;
    const nowStep = Math.floor((this.host.now() - this.startAt) / STEP_MS);
    if (
      s > Math.max(0, nowStep) + this.timing.futureSteps ||
      p.inputs.length >= MAX_QUEUED_INPUTS
    ) {
      p.refused++;
      return;
    }
    let step = s;
    if (step < p.flight.step) {
      // Arrived too late for its step: it applies from now on.
      step = p.flight.step;
      p.refused++;
    }
    let i = p.inputs.length;
    while (i > 0 && p.inputs[i - 1].s > step) i--;
    p.inputs.splice(i, 0, { s: step, c });
  }

  viewFor(id: string): RaceView {
    const pilots: PilotView[] = [...this.pilots.values()].map((p) => ({
      id: p.id,
      name: p.name,
      isHost: p.id === this.hostId,
      isYou: p.id === id,
      isBot: p.isBot,
      connected: p.connected,
      inRace: !!p.flight,
      colour: p.colour,
      step: p.flight?.step ?? 0,
      x: Math.round((p.flight?.x ?? 0) * 10) / 10,
      y: Math.round((p.flight?.y ?? 0) * 10) / 10,
      control: p.flight?.control ?? GLIDE,
      landed: p.flight?.landing?.kind ?? null,
      score: p.score,
      place: p.place,
      ...(p.brain ? { brain: p.brain } : {}),
    }));
    if (this.phase === "results") pilots.sort((a, b) => (a.place ?? 99) - (b.place ?? 99));
    const view: RaceView = {
      code: this.code,
      phase: this.phase,
      options: this.options,
      seed: this.seed,
      race: this.race,
      pilots,
    };
    if (this.isPlaying()) view.startsInMs = this.startAt - this.host.now();
    return view;
  }

  results(): RaceResult[] {
    return [...this.pilots.values()]
      .filter((p) => p.score)
      .map((p) => ({
        id: p.id,
        name: p.name,
        isBot: p.isBot,
        place: p.place ?? 0,
        score: p.score!,
      }))
      .sort((a, b) => a.place - b.place);
  }

  dispose() {
    this.clearTimers();
  }

  // ---------------------------------------------------------------------

  private begin(botCount: number) {
    for (const p of [...this.pilots.values()]) {
      if (p.isBot || !p.connected) this.pilots.delete(p.id);
    }
    if (this.size === 0) return;
    const bots = Math.max(0, Math.min(botCount, MAX_PLAYERS - this.size));
    this.race++;
    this.seed = Math.floor(this.host.rng() * 2 ** 32) >>> 0;
    this.sky = makeSky(this.seed, this.options);
    for (let i = 0; i < bots; i++) {
      const id = `bot-${this.race}-${i}`;
      const p = this.newPilot(
        id,
        this.uniqueName(BOT_NAMES[(this.race + i) % BOT_NAMES.length]),
        true,
      );
      p.brain = makeBrain(this.seed, i, BOT_SKILLS[i % BOT_SKILLS.length]);
      this.pilots.set(id, p);
    }
    for (const p of this.pilots.values()) {
      p.flight = new Flight(this.sky);
      p.control = GLIDE;
      p.inputs = [];
      p.score = null;
      p.place = undefined;
      p.refused = 0;
    }
    this.phase = "countdown";
    this.startAt = this.host.now() + this.timing.getReady;
    this.clearTimers();
    this.timers.push(
      this.host.later(this.timing.getReady, () => {
        this.phase = "flying";
        this.tick();
      }),
    );
    this.host.started?.();
    this.host.changed();
  }

  private tick() {
    if (this.phase !== "flying") return;
    const settled = Math.floor((this.host.now() - this.startAt - this.timing.pastSlack) / STEP_MS);
    for (const p of this.pilots.values()) this.advance(p, settled);
    if ([...this.pilots.values()].every((p) => !p.flight || p.flight.landed)) return this.finish();
    this.host.changed();
    this.timers.push(this.host.later(this.timing.tick, () => this.tick()));
  }

  private advance(p: Pilot, step: number) {
    const f = p.flight;
    if (!f) return;
    if (p.brain) flyBot(f, p.brain, step);
    else {
      while (f.step < step && !f.landed) {
        while (p.inputs.length && p.inputs[0].s <= f.step) p.control = p.inputs.shift()!.c;
        f.advance(p.control);
      }
    }
    if (f.landing && !p.score) p.score = scoreFlight(f.sky, f.landing, f.birdsHit, f.cloudTime);
  }

  private finish() {
    const flown = [...this.pilots.values()].filter((p) => p.score);
    flown.sort((a, b) => compareScores(a.score!, b.score!));
    let place = 0;
    flown.forEach((p, i) => {
      if (i === 0 || compareScores(flown[i - 1].score!, p.score!) !== 0) place = i + 1;
      p.place = place;
    });
    this.phase = "results";
    this.clearTimers();
    if (this.hostId && !this.pilots.get(this.hostId)?.connected) {
      this.hostId =
        [...this.pilots.values()].find((x) => !x.isBot && x.connected)?.id ?? this.hostId;
    }
    this.host.finished?.(this.results(), this);
    this.host.changed();
  }

  private connectedHumans() {
    return [...this.pilots.values()].filter((p) => !p.isBot && p.connected).length;
  }

  private newPilot(id: string, name: string, isBot: boolean): Pilot {
    const used = new Set([...this.pilots.values()].map((p) => p.colour));
    let colour = 0;
    while (used.has(colour) && colour < MAX_PLAYERS - 1) colour++;
    return {
      id,
      name,
      isBot,
      connected: true,
      colour,
      flight: null,
      control: GLIDE,
      inputs: [],
      score: null,
      refused: 0,
    };
  }

  private removeOneBot() {
    const bot = [...this.pilots.values()].find((p) => p.isBot);
    if (bot) this.pilots.delete(bot.id);
  }

  private clearTimers() {
    for (const cancel of this.timers.splice(0)) cancel();
  }

  private uniqueName(name: string) {
    const taken = new Set([...this.pilots.values()].map((p) => p.name));
    if (!taken.has(name)) return name;
    for (let i = 2; ; i++) if (!taken.has(`${name} ${i}`)) return `${name} ${i}`;
  }
}
