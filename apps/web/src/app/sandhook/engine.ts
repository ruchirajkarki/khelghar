/**
 * Runs a ride: takes the hands, steps the rules at a fixed sixty a second, and
 * hands the result to the picture, the words and the sound. React only hears
 * about the big moments.
 */
import { DT, type Progress, type Quest, Ride, type RideEvent } from "@khelghar/sandhook";
import { CampView, SPOTS, type Spot } from "./camp-view";
import { Controls } from "./controls";
import { EndingView } from "./ending-view";
import { Hud } from "./hud";
import type { Level } from "./quality";
import { Sounds } from "./sounds";
import { View } from "./view";

export interface RideSetup {
  board: string;
  boardSpec: Ride["board"]["spec"];
  strong: number;
  reach: number;
  gentle: boolean;
  have: readonly string[];
  seen: readonly string[];
}

export interface EngineHooks {
  onDone: (ride: Ride) => void;
  onRelic: (id: string) => void;
  onSeen: (hint: string) => void;
  onPause: () => void;
  onLevel: (l: Level) => void;
  onEnded: () => void;
}

export class Engine {
  readonly view: View;
  readonly hands: Controls;
  readonly sounds = new Sounds();
  ride: Ride | null = null;
  camp: CampView | null = null;
  ending: EndingView | null = null;
  private hud: Hud | null = null;
  private host: HTMLElement;
  private hooks: EngineHooks;
  private raf = 0;
  private last = 0;
  private owed = 0;
  private held = false;
  private gone = false;
  private job = 0;
  /** A browser check can take over the clock. */
  manual = false;

  constructor(host: HTMLElement, level: Level, calm: boolean, hooks: EngineHooks) {
    this.host = host;
    this.hooks = hooks;
    this.view = new View(host, level, calm);
    this.view.onSlower = hooks.onLevel;
    this.hands = new Controls(host);
    this.hands.onFirst = () => this.sounds.unlock();
    this.hands.onPause = hooks.onPause;
    document.addEventListener("visibilitychange", this.hide);
    this.raf = requestAnimationFrame(this.frame);
    window.dispatchEvent(new CustomEvent("sandhook", { detail: this }));
  }

  private hide = () => {
    if (document.visibilityState !== "hidden") {
      if (!this.held) this.sounds.pause(false);
      return;
    }
    this.hands.drop();
    this.sounds.pause(true);
    if (this.ride && !this.held) this.hooks.onPause();
  };

  private leave() {
    this.hud?.dispose();
    this.hud = null;
    this.ride = null;
    this.camp?.dispose();
    this.camp = null;
    this.ending?.dispose();
    this.ending = null;
    this.hands.drop();
    // A finished or paused ride leaves the sound stopped.
    this.held = false;
    this.sounds.pause(false);
  }

  /** Build a ride and begin. Resolves once it's moving; false if something newer took its place. */
  async startRide(quest: Quest, setup: RideSetup, tell: (x: number) => void): Promise<boolean> {
    const job = ++this.job;
    this.leave();
    this.sounds.scene("none");
    const ride = new Ride(quest, {
      board: setup.boardSpec,
      strong: setup.strong,
      reach: setup.reach,
      gentle: setup.gentle,
      have: setup.have,
      seed: (Date.now() % 100000) + 1,
    });
    await this.view.enter(ride, tell);
    if (this.gone || job !== this.job) return false;
    this.view.setBoard(setup.board);
    this.hud = new Hud(this.host, setup.seen, this.view.reduced);
    this.hud.onSeen = this.hooks.onSeen;
    this.ride = ride;
    this.owed = 0;
    this.held = false;
    this.hands.active = true;
    this.sounds.scene(
      quest.land.style === "storm" ? "storm" : quest.light === "night" ? "night" : "desert",
    );
    return true;
  }

  async goCamp(progress: Progress, tell: (x: number) => void): Promise<boolean> {
    const job = ++this.job;
    this.leave();
    this.sounds.scene("camp");
    const camp = new CampView(this.view, progress);
    await camp.build(tell);
    if (this.gone || job !== this.job) {
      camp.dispose();
      return false;
    }
    this.camp = camp;
    this.hands.active = false;
    return true;
  }

  async startEnding(tell: (x: number) => void): Promise<boolean> {
    const job = ++this.job;
    this.leave();
    this.sounds.scene("ending");
    const ending = new EndingView(this.view);
    await ending.build(tell);
    if (this.gone || job !== this.job) {
      ending.dispose();
      return false;
    }
    this.ending = ending;
    this.hands.active = false;
    return true;
  }

  pause(on: boolean) {
    this.held = on;
    this.hands.drop();
    this.hands.active = !on && !!this.ride;
    this.sounds.pause(on);
    this.hud?.show(!on);
  }

  get paused() {
    return this.held;
  }

  /** Step the ride by some seconds of its own time. */
  advance(seconds: number) {
    const { ride } = this;
    if (!ride || this.held) return;
    this.owed += seconds * this.view.slow;
    // Never try to catch up more than a sixth of a second at once.
    if (!this.manual) this.owed = Math.min(this.owed, 1 / 6);
    while (this.owed >= DT) {
      this.owed -= DT;
      ride.step(this.hands);
      for (const e of ride.events) this.tell(ride, e);
      ride.events.length = 0;
    }
  }

  private tell(ride: Ride, e: RideEvent) {
    this.view.react(ride, e);
    this.hud?.react(e, ride);
    this.sounds.react(ride, e);
    if (e.type === "relic") this.hooks.onRelic(e.id);
    if (e.type === "done") this.hooks.onDone(ride);
  }

  /** One picture; or only move everything along, without the cost of drawing it. */
  draw(dt: number, paint = true) {
    if (this.ride) {
      this.view.frame(this.ride, dt, paint);
      if (!paint) return;
      this.hud?.update(this.ride, this.view, this.hands, dt);
      this.sounds.ride(this.ride, dt);
    } else if (this.camp) this.camp.frame(dt);
    else if (this.ending) {
      this.ending.frame(dt);
      if (this.ending.over) {
        this.ending.over = false;
        this.hooks.onEnded();
      }
    }
  }

  private frame = (now: number) => {
    if (this.gone) return;
    this.raf = requestAnimationFrame(this.frame);
    const real = Math.min(1, (now - this.last) / 1000);
    this.last = now;
    if (this.manual || document.visibilityState === "hidden") return;
    if (this.held && this.ride) return;
    this.view.watchSpeed(real);
    this.advance(real);
    this.draw(Math.min(real, 1 / 6));
  };

  /** Which thing in the camp is under a finger, if any. */
  spotAt(x: number, y: number): Spot | null {
    if (!this.camp) return null;
    const o = { x: 0, y: 0 };
    let best: Spot | null = null;
    let near = 0.11;
    for (const [name, at] of Object.entries(SPOTS)) {
      if (!this.view.onScreen(at, o)) continue;
      const d = Math.hypot((o.x - x) * this.view.camera.aspect, o.y - y);
      if (d < near) {
        near = d;
        best = name as Spot;
      }
    }
    return best;
  }

  dispose() {
    this.gone = true;
    cancelAnimationFrame(this.raf);
    document.removeEventListener("visibilitychange", this.hide);
    this.leave();
    this.hands.dispose();
    this.sounds.dispose();
    this.view.dispose();
  }
}
