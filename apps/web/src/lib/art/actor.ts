/**
 * Sprites from the picture atlases, ready to drop into a scene.
 *
 * - artSprite: one picture, anchored at its feet (bottom centre) and sized to a
 *   height in scene pixels.
 * - ArtActor: a character with pose frames. It steps through the frames at a
 *   given rate and blends each frame into the next over the last part of its
 *   time, with a small bob, so a 3 or 4 pose sheet reads as smooth motion. Set
 *   `moving` false to hold the first pose with a slow breathing bob instead.
 *
 * Both are plain Pixi containers, so a view can position, flip (scale.x = -1)
 * and tween them like the drawn art they replace.
 */
import { Container, Sprite, type Texture } from "pixi.js";

export function artSprite(tex: Texture, height: number, anchorY = 1): Sprite {
  const sp = new Sprite(tex);
  sp.anchor.set(0.5, anchorY);
  sp.scale.set(height / tex.height);
  return sp;
}

/** Size a sprite so its longest side is `size`, centred. */
export function artIcon(tex: Texture, size: number): Sprite {
  const sp = new Sprite(tex);
  sp.anchor.set(0.5);
  sp.scale.set(size / Math.max(tex.width, tex.height));
  return sp;
}

export interface ActorOptions {
  /** Height of the tallest frame, in scene pixels. */
  height: number;
  /** Frames per second while moving. */
  fps?: number;
  /** 0..1, the share of each frame spent blending into the next. */
  blend?: number;
  /** Bob height as a share of the height. */
  bob?: number;
  /** Loop the frames (walk cycles) or play once and hold the last (a fall). */
  loop?: boolean;
  /** Frame shown while not moving. */
  rest?: number;
  /** Frames (indices) that make the moving cycle; all frames by default. */
  cycle?: number[];
}

export class ArtActor extends Container {
  private a = new Sprite();
  private b = new Sprite();
  private frames: Texture[];
  private scaleK: number;
  private start = performance.now();
  private opts: Required<Omit<ActorOptions, "cycle">>;
  private cycle: number[];
  moving = true;
  /** Shown in place of the cycle while set (a held pose such as a fall). */
  private held: number | null = null;

  constructor(frames: Texture[], opts: ActorOptions) {
    super();
    this.frames = frames;
    this.opts = { fps: 6, blend: 0.35, bob: 0.025, loop: true, rest: 0, ...opts };
    this.cycle = opts.cycle ?? frames.map((_, i) => i);
    const tallest = Math.max(...frames.map((f) => f.height));
    this.scaleK = opts.height / tallest;
    for (const s of [this.a, this.b]) {
      s.anchor.set(0.5, 1);
      s.scale.set(this.scaleK);
      this.addChild(s);
    }
    this.a.texture = frames[0];
    this.b.alpha = 0;
    this.onRender = () => this.step();
  }

  /** Change the frame set (another character or direction). */
  setFrames(frames: Texture[], cycle?: number[]) {
    if (frames === this.frames) return;
    this.frames = frames;
    this.cycle = cycle ?? frames.map((_, i) => i);
    this.start = performance.now();
  }

  /** Hold one frame (index into the frames) until release() is called. */
  hold(i: number) {
    this.held = Math.max(0, Math.min(this.frames.length - 1, i));
  }
  release() {
    this.held = null;
  }

  /** Restart a play-once cycle. */
  restart() {
    this.start = performance.now();
  }

  private step() {
    const t = (performance.now() - this.start) / 1000;
    const cyc = this.cycle;
    const n = cyc.length;
    const { fps, blend, bob, loop, rest } = this.opts;
    let cur: number;
    let nxt: number;
    let f = 0;
    const moving = this.moving && this.held === null && n > 1;
    if (this.held !== null) cur = nxt = this.held;
    else if (!moving) cur = nxt = Math.min(rest, this.frames.length - 1);
    else {
      const pos = t * fps;
      if (!loop && pos >= n - 1) cur = nxt = cyc[n - 1];
      else {
        const k = Math.floor(pos) % n;
        cur = cyc[k];
        nxt = cyc[loop ? (k + 1) % n : Math.min(n - 1, k + 1)];
        const ph = pos - Math.floor(pos);
        f = ph > 1 - blend ? (ph - (1 - blend)) / blend : 0;
      }
    }
    this.a.texture = this.frames[cur];
    this.b.texture = this.frames[nxt];
    this.b.alpha = f;
    const h = this.opts.height;
    const y = moving
      ? -Math.abs(Math.sin(t * fps * Math.PI)) * bob * h
      : Math.sin(t * 2) * bob * 0.25 * h;
    this.a.y = this.b.y = y;
    const breathe = moving ? 0 : Math.sin(t * 2) * 0.012;
    this.a.scale.y = this.b.scale.y = this.scaleK * (1 + breathe);
  }
}

/**
 * Lay a picture drawn on the diagonal (bottom-left to top-right, like the
 * ladder and snake pictures) between two points: its bottom-left end on
 * `from`, its top-right end on `to`. It stretches along its length; across, it
 * keeps its shape unless that would be wider than `maxWidth`.
 */
export function stretchBetween(
  tex: Texture,
  from: { x: number; y: number },
  to: { x: number; y: number },
  opts: { maxWidth?: number; overhang?: number } = {},
): Container {
  const outer = new Container();
  const mid = new Container();
  const sp = new Sprite(tex);
  sp.anchor.set(0.5);
  const axis = Math.atan2(-tex.height, tex.width);
  sp.rotation = -axis;
  mid.addChild(sp);
  outer.addChild(mid);
  const diag = Math.hypot(tex.width, tex.height);
  const len = Math.hypot(to.x - from.x, to.y - from.y) + (opts.overhang ?? 0) * 2;
  const k = len / diag;
  // How wide the picture is across its own axis once laid flat.
  const across = (2 * tex.width * tex.height) / diag;
  const ky = opts.maxWidth ? Math.min(k, opts.maxWidth / across) : k;
  mid.scale.set(k, ky);
  outer.position.set((from.x + to.x) / 2, (from.y + to.y) / 2);
  outer.rotation = Math.atan2(to.y - from.y, to.x - from.x);
  return outer;
}
