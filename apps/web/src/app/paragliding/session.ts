/**
 * One flight as the browser sees it: your own pilot, flown on your own clock,
 * bots flown alongside (they're deterministic, so they match the server's),
 * and other people's pilots as the server last reported them.
 *
 * The page calls frame() on every animation frame; the drawing reads from
 * the session. Solo uses the same session with no server.
 */
import {
  type BotBrain,
  type Control,
  Flight,
  type FlightOptions,
  flyBot,
  GLIDE,
  makeSky,
  type Score,
  type Sky,
  STEP_MS,
  scoreFlight,
} from "@khelghar/paragliding";

export interface SessionPilot {
  id: string;
  name: string;
  colour: number;
  isYou: boolean;
  isBot: boolean;
  /** Drawn position (between physics steps). */
  x: number;
  y: number;
  control: Control;
  landed: boolean;
  /** Banking angle seed so circling pilots don't all turn in step. */
  turnPhase: number;
}

interface Local {
  pilot: SessionPilot;
  flight: Flight;
  brain?: BotBrain;
  prevX: number;
  prevY: number;
}

export interface SessionBot {
  id: string;
  name: string;
  colour: number;
  brain: BotBrain;
}

export class FlightSession {
  readonly sky: Sky;
  readonly me: Flight;
  private mine: Local;
  private bots: Local[] = [];
  private remote = new Map<string, SessionPilot>();
  /** Control held now (what the player is pressing). */
  held: Control = GLIDE;
  /** Control already applied/sent. */
  private sentControl: Control = GLIDE;
  /** performance.now() at launch (set on the first frame if given as a delay). */
  launchAt: number | null;
  private launchIn: number;
  /** Fractional step now (negative before launch). */
  clock = -1;

  constructor(
    readonly seed: number,
    readonly options: FlightOptions,
    /** When to launch: a performance.now() time, or { inMs } from the first frame. */
    launch: number | { inMs: number },
    me: { id: string; name: string; colour: number },
    bots: SessionBot[],
    /** Called when your control changes: from step s on, hold c. */
    private onInput?: (s: number, c: Control) => void,
  ) {
    this.sky = makeSky(seed, options);
    this.launchAt = typeof launch === "number" ? launch : null;
    this.launchIn = typeof launch === "number" ? 0 : launch.inMs;
    this.me = new Flight(this.sky);
    this.mine = this.local({ ...me, isYou: true, isBot: false }, this.me);
    for (const b of bots) {
      this.bots.push({
        ...this.local({ ...b, isYou: false, isBot: true }, new Flight(this.sky)),
        brain: b.brain,
      });
    }
  }

  private local(
    p: { id: string; name: string; colour: number; isYou: boolean; isBot: boolean },
    flight: Flight,
  ): Local {
    return {
      pilot: {
        ...p,
        x: flight.x,
        y: flight.y,
        control: GLIDE,
        landed: false,
        turnPhase: (p.colour * 1.7) % (Math.PI * 2),
      },
      flight,
      prevX: flight.x,
      prevY: flight.y,
    };
  }

  /** Advance everything to the time now (performance.now()). */
  frame(now: number) {
    this.launchAt ??= now + this.launchIn;
    this.clock = (now - this.launchAt) / STEP_MS;
    const target = Math.max(0, Math.floor(this.clock));
    const alpha = Math.max(0, Math.min(1, this.clock - target));

    if (this.held !== this.sentControl && !this.me.landed) {
      this.sentControl = this.held;
      this.onInput?.(this.me.step, this.held);
    }
    this.step(this.mine, target, () => this.sentControl);
    for (const b of this.bots) this.step(b, target);
    for (const l of [this.mine, ...this.bots]) {
      const landed = l.flight.landed;
      l.pilot.x = landed ? l.flight.x : l.prevX + (l.flight.x - l.prevX) * alpha;
      l.pilot.y = landed ? l.flight.y : l.prevY + (l.flight.y - l.prevY) * alpha;
      l.pilot.control = l.flight.control;
      l.pilot.landed = landed;
    }
  }

  private step(l: Local, target: number, control?: () => Control) {
    const f = l.flight;
    if (f.landed || f.step >= target) return;
    if (target - f.step > 1) {
      // Catch up all but the last step at once.
      if (l.brain) flyBot(f, l.brain, target - 1);
      else while (f.step < target - 1 && !f.landed) f.advance(control!());
    }
    l.prevX = f.x;
    l.prevY = f.y;
    if (l.brain) flyBot(f, l.brain, target);
    else if (!f.landed) f.advance(control!());
  }

  /** Other people's pilots, from the server's view (about a second behind). */
  setRemote(
    pilots: {
      id: string;
      name: string;
      colour: number;
      x: number;
      y: number;
      control: Control;
      landed: boolean;
    }[],
  ) {
    const seen = new Set<string>();
    for (const p of pilots) {
      seen.add(p.id);
      const old = this.remote.get(p.id);
      if (old)
        Object.assign(old, { control: p.control, landed: p.landed, targetX: p.x, targetY: p.y });
      else
        this.remote.set(p.id, {
          ...p,
          isYou: false,
          isBot: false,
          turnPhase: (p.colour * 1.7) % (Math.PI * 2),
          targetX: p.x,
          targetY: p.y,
        } as SessionPilot & { targetX: number; targetY: number });
    }
    for (const id of this.remote.keys()) if (!seen.has(id)) this.remote.delete(id);
  }

  /** Everyone to draw, you last (on top). */
  pilots(): SessionPilot[] {
    for (const r of this.remote.values()) {
      const t = r as SessionPilot & { targetX: number; targetY: number };
      t.x += (t.targetX - t.x) * 0.15;
      t.y += (t.targetY - t.y) * 0.15;
    }
    return [...this.remote.values(), ...this.bots.map((b) => b.pilot), this.mine.pilot];
  }

  myScore(): Score | null {
    const l = this.me.landing;
    return l ? scoreFlight(this.sky, l, this.me.birdsHit, this.me.cloudTime) : null;
  }

  /** Solo: everyone's scores once everyone has landed. */
  localResults():
    | { id: string; name: string; colour: number; isYou: boolean; score: Score }[]
    | null {
    const all = [this.mine, ...this.bots];
    if (!all.every((l) => l.flight.landed)) return null;
    return all.map((l) => ({
      id: l.pilot.id,
      name: l.pilot.name,
      colour: l.pilot.colour,
      isYou: l.pilot.isYou,
      score: scoreFlight(this.sky, l.flight.landing!, l.flight.birdsHit, l.flight.cloudTime),
    }));
  }

  /** In solo, finish the bots at once after you land (no need to wait). */
  finishBots() {
    for (const b of this.bots) if (b.brain) flyBot(b.flight, b.brain, Number.MAX_SAFE_INTEGER);
  }

  get botsFlying() {
    return this.bots.some((b) => !b.flight.landed);
  }
}
