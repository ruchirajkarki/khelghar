/**
 * Runs one room: turns real time into steps of the session, plays rewinds and
 * the dance, and feeds the picture and the sound. React only hears about the
 * moments that change what is on the page.
 */
import {
  type Frame,
  LEFT,
  type Recording,
  RIGHT,
  type RoomDef,
  Session,
  snapshot,
  World,
  type WorldEvent,
} from "@khelghar/five-of-me";
import type { Held } from "./controls";
import type { TowerSounds } from "./sounds";
import type { TowerView } from "./tower-view";

const STEP = 1 / 60;
/** A slow device drops behind rather than trying to catch up more than this at once. */
const CATCH_UP = 0.25;

/**
 * ready and running are the session's own; rewind is time going back; leaving
 * is the winner walking out; dance is the whole thing again; done leaves the
 * dance going round behind the results.
 */
export type Stage = "ready" | "running" | "rewind" | "leaving" | "dance" | "done";

export class Play {
  readonly session: Session;
  stage: Stage = "ready";
  paused = false;
  /** Seconds into the present stage. */
  since = 0;
  /** Called when something on the page has to change. */
  onChange: () => void = () => {};
  onWin: () => void = () => {};
  /** A finished dance from another day, being watched. */
  private memory: { frames: Frame[]; heard: (readonly WorldEvent[])[] } | null = null;
  private frames: Frame[];
  private heard: (readonly WorldEvent[])[] = [[]];
  private behind = 0;
  private at = 0;
  private strides = [0, 0, 0, 0, 0];
  private winner = -1;
  private overFor = 0;

  constructor(
    def: RoomDef,
    private held: Held,
    private view: TowerView,
    private sounds: TowerSounds,
  ) {
    this.session = new Session(def);
    this.frames = this.session.frames;
  }

  /** Which step the picture is on, for the strip. */
  get now() {
    return this.stage === "running" || this.stage === "ready"
      ? this.session.world.t
      : Math.round(this.at);
  }

  private enter(stage: Stage) {
    this.stage = stage;
    this.since = 0;
    this.onChange();
  }

  rewind = () => {
    if (this.stage !== "running") return;
    this.at = this.frames.length - 1;
    this.sounds.wind(true);
    this.enter("rewind");
  };

  pick(slot: number) {
    if (this.stage !== "ready") return;
    this.session.pick(slot);
    this.reframe();
  }
  wipe(slot: number) {
    if (this.stage !== "ready") return;
    this.session.wipe(slot);
    this.reframe();
  }
  /** Start the room's clock without moving: the copies go, you wait. */
  go = () => {
    // Both arrows at once cancel out: time starts, you stay put.
    if (this.stage === "ready") this.step(LEFT | RIGHT);
  };
  private reframe() {
    this.held.clear();
    this.frames = this.session.frames;
    this.heard = this.session.heard;
    this.behind = 0;
    this.overFor = 0;
    this.enter("ready");
  }

  /** Watch a dance saved earlier. */
  watch(recordings: readonly (Recording | null)[]) {
    const w = new World(this.session.def, recordings, -1);
    const frames = [snapshot(w)];
    const heard: (readonly WorldEvent[])[] = [[]];
    while (w.wonBy < 0 && w.t < w.room.ticks) {
      w.step();
      frames.push(snapshot(w));
      heard.push(w.events.slice());
    }
    if (w.wonBy < 0) return;
    this.memory = { frames, heard };
    this.winner = w.wonBy;
    this.frames = frames;
    this.heard = heard;
    this.at = 0;
    this.enter("dance");
  }
  get remembering() {
    return !!this.memory;
  }

  /** On to the results, or back to the room after watching an old dance. */
  skip = () => {
    if (this.stage !== "dance") return;
    this.sounds.hush();
    if (this.memory) {
      this.memory = null;
      this.reframe();
    } else this.enter("done");
  };

  frame(dt: number) {
    if (!this.paused) {
      this.since += dt;
      if (this.stage === "ready" || this.stage === "running") this.live(dt);
      else if (this.stage === "rewind") this.back();
      else if (this.stage === "leaving") {
        if (this.since > 1.5) {
          this.at = 0;
          this.enter("dance");
        }
      } else this.again(dt);
    }
    this.show();
  }

  private live(dt: number) {
    if (this.session.phase === "over") {
      // A moment to see what happened, then back.
      this.overFor += dt;
      if (this.overFor > 0.45) this.rewind();
      return;
    }
    let keys = this.held.read();
    if (this.stage === "ready") {
      // Your first key starts the clock, on the spot.
      this.behind = 0;
      if (keys) this.step(keys);
      return;
    }
    this.behind = Math.min(CATCH_UP, this.behind + dt);
    while (this.behind >= STEP) {
      this.behind -= STEP;
      this.step(keys);
      // A tap is one step long; what is held stays down.
      keys = this.held.read();
      if (this.stage !== "running") return;
    }
  }

  private step(keys: number) {
    const { session, sounds } = this;
    const was = session.phase;
    const events = session.step(keys);
    if (was === "ready" && session.phase !== "ready") this.enter("running");
    if (session.phase === "ready") return;
    sounds.hear(events, session.slot);
    // What the first room tells you depends on the plate; a fall is explained too.
    if (events.some((e) => e.kind === "plate" || e.kind === "plate-off" || e.kind === "out"))
      this.onChange();
    this.clockwork(this.frames[this.frames.length - 1], session.slot);
    if (session.phase === "won" && this.stage === "running") {
      this.winner = session.world.wonBy;
      this.at = this.frames.length - 1;
      this.onWin();
      this.enter("leaving");
    }
  }

  /** Everyone's tick and footsteps. */
  private clockwork(f: Frame, live: number) {
    for (const a of f.actors) {
      if (a.out) continue;
      if (f.t % 30 === a.slot * 6) this.sounds.tick(a.slot, a.slot === live);
      if (a.air || Math.abs(a.vx) < 30) continue;
      const stride = Math.floor(a.x / 480);
      if (stride !== this.strides[a.slot]) {
        this.strides[a.slot] = stride;
        this.sounds.footstep(a.x / 1024, a.slot === live);
      }
    }
  }

  private back() {
    const n = this.frames.length - 1;
    const seconds = Math.min(1.5, 0.5 + n / 900);
    // Slow, fast, slow, like a spring being wound.
    const t = Math.min(1, this.since / seconds);
    this.at = n * (1 - t * t * (3 - 2 * t));
    if (t < 1) return;
    this.sounds.wind(false);
    this.sounds.play("click");
    this.session.rewind();
    this.reframe();
  }

  /** The whole dance, from the top. After the results are up it goes round quietly. */
  private again(dt: number) {
    const n = this.frames.length - 1;
    const before = Math.floor(this.at);
    // Long ones go a little faster, so the reward never drags.
    const speed = Math.max(1, n / 60 / 11);
    this.at = Math.min(n, this.at + (dt / STEP) * speed);
    const loud = this.stage === "dance";
    for (let t = before + 1; loud && t <= Math.floor(this.at); t++) {
      this.sounds.hear(this.heard[t] ?? [], -1);
      this.clockwork(this.frames[t], -1);
    }
    if (this.at < n) {
      this.since = 0;
      return;
    }
    if (this.since < 1.4) return;
    if (loud) this.skip();
    else {
      this.at = 0;
      this.since = 0;
    }
  }

  private show() {
    const { frames, stage } = this;
    const n = frames.length - 1;
    const moving = stage === "running";
    const at = moving ? n - 1 + this.behind / STEP : this.at;
    const i = Math.max(0, Math.min(n, Math.floor(at)));
    const ending = (stage === "dance" || stage === "done") && this.at >= n;
    this.view.draw({
      from: frames[i],
      to: frames[Math.min(n, i + 1)],
      mix: Math.max(0, Math.min(1, at - i)),
      live: stage === "ready" || moving || stage === "leaving" ? this.session.slot : -1,
      mode:
        stage === "rewind" ? "rewind" : stage === "dance" || stage === "done" ? "dance" : "play",
      through: n ? this.at / n : 0,
      leaving: stage === "leaving" ? this.since : ending ? this.since : -1,
      winner: this.winner,
    });
  }
}
