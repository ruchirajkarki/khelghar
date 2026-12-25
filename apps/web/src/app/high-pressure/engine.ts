/** Runs the picture: one canvas, one place at a time, a steady step for the rules. */
import { DT, Game, type GameEvent, type Input, idle, type Place } from "@khelghar/high-pressure";
import * as THREE from "three";
import { Assets } from "./assets";
import { freeBodies } from "./beings";
import type { Controls } from "./controls";
import { guess, type Level, lower, QUALITY } from "./quality";
import { View } from "./view";

export interface Report {
  level: Level;
  calls: number;
  triangles: number;
  textures: number;
  /** Milliseconds: one step of the rules, and a whole frame's work here. */
  step: number;
  frame: number;
}

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly assets: Assets;
  view: View | null = null;
  game: Game | null = null;
  level: Level;
  /** May it change the picture level by itself? */
  auto: boolean;
  calm = false;
  playing = false;
  /** Set by browser checks on slow machines: most steps to run in one frame. */
  most = 5;
  /** Watching the map: nothing is played, but things move. */
  onEvent: ((e: GameEvent) => void) | null = null;
  onFrame: ((dt: number) => void) | null = null;
  onLost: (() => void) | null = null;
  private raf = 0;
  private since = 0;
  private owed = 0;
  private slow = 0;
  private quickest = 0;
  private gone = false;
  private opening = 0;
  private looks: Input = idle();
  private stepMs = 0;
  private frameMs = 0;
  private lost = false;
  private place: Place | null = null;

  constructor(
    readonly canvas: HTMLCanvasElement,
    private controls: Controls,
    private font: string,
    level: Level | "auto",
  ) {
    this.auto = level === "auto";
    this.level = level === "auto" ? guess() : level;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: QUALITY[this.level].smooth,
      powerPreference: "high-performance",
      alpha: false,
    });
    // The shaders do their own tone and sRGB.
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.assets = new Assets(this.renderer);
    canvas.addEventListener("webglcontextlost", this.dropped);
    canvas.addEventListener("webglcontextrestored", this.back);
  }

  private dropped = (e: Event) => {
    e.preventDefault();
    this.lost = true;
    this.onLost?.();
  };

  private back = () => {
    this.lost = false;
    // Three puts its own things back; ours are drawn again next frame.
    this.view?.refresh();
  };

  /** Load and show a place. Resolves when it can be seen. */
  async open(place: Place): Promise<Game> {
    const turn = ++this.opening;
    const pause = () =>
      new Promise<void>((r) => {
        // Hidden tabs get no frames; a timer still comes.
        setTimeout(r, 0);
      });
    this.playing = false;
    this.view?.dispose();
    this.view = null;
    const game = new Game(place);
    const view = await View.open(
      game,
      this.renderer,
      this.assets,
      QUALITY[this.level],
      this.font,
      pause,
    );
    if (this.gone || turn !== this.opening) {
      view.dispose();
      throw new Error("Left before it was ready");
    }
    view.calm = this.calm;
    this.place = place;
    this.game = game;
    this.view = view;
    this.owed = 0;
    this.resize();
    view.stepped();
    if (!this.raf) this.raf = requestAnimationFrame(this.loop);
    window.dispatchEvent(new CustomEvent("high-pressure", { detail: this }));
    return game;
  }

  async setLevel(level: Level) {
    if (level === this.level) return;
    this.level = level;
    // Same call, same moment: only the picture is made again.
    const { game, view } = this;
    if (!game || !view) return;
    const was = this.playing;
    this.playing = false;
    const hold = view.hold;
    const next = await View.open(game, this.renderer, this.assets, QUALITY[level], this.font, () =>
      Promise.resolve(),
    );
    if (this.gone || this.view !== view) {
      next.dispose();
      return;
    }
    view.dispose();
    next.hold = hold;
    next.calm = this.calm;
    this.view = next;
    this.resize();
    this.playing = was;
  }

  resize() {
    const box = this.canvas.parentElement?.getBoundingClientRect();
    if (!box || box.width < 2) return;
    const q = QUALITY[this.level];
    const most = Math.sqrt((q.pixels * 1e6) / (box.width * box.height));
    const ratio = Math.min(window.devicePixelRatio || 1, q.ratio, Math.max(0.6, most));
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(box.width, box.height, false);
    this.view?.size(box.width, box.height);
  }

  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    const { view, game } = this;
    if (!view || !game || this.lost) return;
    const dt = Math.min(1, (now - this.since) / 1000 || 0);
    this.since = now;
    const t0 = performance.now();
    if (this.playing) {
      const input = this.controls.read(dt);
      this.owed = Math.min(this.owed + dt, DT * this.most);
      let n = 0;
      while (this.owed >= DT) {
        this.owed -= DT;
        n++;
        game.step(input);
        view.stepped();
        for (const e of game.events) {
          view.on(e);
          this.onEvent?.(e);
        }
        game.events.length = 0;
      }
      if (n > 0) this.stepMs += ((performance.now() - t0) / n - this.stepMs) * 0.05;
      this.watch(dt);
    } else if (game.place.scene && document.visibilityState === "visible") {
      this.owed = Math.min(this.owed + dt, DT * 4);
      while (this.owed >= DT) {
        this.owed -= DT;
        this.showOff(game);
        game.step(this.looks);
        view.stepped();
        game.events.length = 0;
      }
    }
    view.frame(dt, this.playing || game.place.scene ? this.owed / DT : 1);
    view.render();
    this.onFrame?.(dt);
    this.frameMs += (performance.now() - t0 - this.frameMs) * 0.05;
  };

  /** Over the town, you fly about for the joy of it. */
  private showOff(g: Game) {
    const i = this.looks;
    const t = g.time * 0.32;
    const to = {
      x: -3 + Math.sin(t) * 13,
      y: 8.5 + Math.sin(t * 2.3) * 2.6,
      z: 13.5 + Math.cos(t * 1.4) * 2.2,
    };
    const ex = (to.x - g.p.x) * 1.4 - g.v.x;
    const ez = (to.z - g.p.z) * 1.4 - g.v.z;
    const l = Math.hypot(ex, ez) || 1;
    const k = Math.min(1, l / 5);
    // Yaw 0: right is +x, forward is -z.
    i.yaw = 0;
    i.pitch = 0;
    i.x = (ex / l) * k;
    i.y = (-ez / l) * k;
    i.fly = g.v.y < (to.y - g.p.y) * 1.6;
    g.pressure = 1;
  }

  /** Too slow for a while: draw less. */
  private watch(dt: number) {
    if (!this.auto || dt > 0.5) return;
    this.quickest += dt;
    if (dt > 1 / 38) this.slow += dt;
    if (this.quickest < 5) return;
    const share = this.slow / this.quickest;
    this.quickest = this.slow = 0;
    const next = lower(this.level);
    if (share > 0.55 && next) void this.setLevel(next).catch(() => {});
  }

  report(): Report {
    return {
      level: this.level,
      calls: this.view?.cost.calls ?? 0,
      triangles: this.view?.cost.triangles ?? 0,
      textures: this.assets.bytes,
      step: this.stepMs,
      frame: this.frameMs,
    };
  }

  dispose() {
    this.gone = true;
    cancelAnimationFrame(this.raf);
    this.canvas.removeEventListener("webglcontextlost", this.dropped);
    this.canvas.removeEventListener("webglcontextrestored", this.back);
    this.view?.dispose();
    this.view = null;
    freeBodies(this.assets);
    this.assets.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  get where() {
    return this.place;
  }
}
