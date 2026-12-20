/**
 * PixiJS drawing for the mask dance: the square at Indra Jatra (sky, a
 * pagoda temple, the crowd), one or two masked dancers, and a note track
 * per dancer. Everything is drawn in code from the theme (via look.ts).
 *
 * It knows nothing about rules or timing: the game calls frame() with the
 * song time every animation frame and dance() when a note is judged.
 */

import type { Judgment, Lane, Move, Note } from "@khelghar/mask-dance";
import type { Theme } from "@khelghar/themes";
import { Application, Container, Graphics, Sprite, Text, type Texture } from "pixi.js";
import { loadArtSet } from "@/lib/art/images";
import { type DanceLook, danceLook, mix } from "./look";

export interface TrackInfo {
  name: string;
  notes: Note[];
  /** Live judgments per note id (the run's own array). */
  results: (Judgment | null)[];
}

const MOVE_MS: Record<Move, number> = {
  stepLeft: 260,
  stepRight: 260,
  maskToss: 340,
  spin: 560,
  leap: 640,
  stumble: 460,
};

const JUDGMENT_TEXT: Record<Judgment, string> = {
  perfect: "Perfect!",
  good: "Good",
  ok: "OK",
  miss: "Miss",
};

interface Part {
  root: Container;
  body: Container;
  legL: Graphics;
  legR: Graphics;
  skirt: Graphics;
  torso: Graphics;
  armL: Graphics;
  armR: Graphics;
  head: Container;
  hair: Graphics;
  face: Graphics;
}

interface DancerState {
  part: Part;
  move: Move | null;
  moveStart: number;
  popup: Text;
  popupStart: number;
  comboText: Text;
  homeX: number;
  baseY: number;
  scale: number;
  rival: boolean;
}

interface CrowdMember {
  g: Graphics;
  arms: Graphics;
  x: number;
  y: number;
  phase: number;
  side: number;
}

interface Petal {
  g: Graphics;
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  life: number;
}

interface Track {
  bg: Graphics;
  notes: Graphics;
  label: Text;
  info: TrackInfo;
  y: number;
  h: number;
  x0: number;
  x1: number;
  hitX: number;
  flash: Record<Lane, { at: number; judgment: Judgment }>;
}

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

export class StageView {
  private app = new Application();
  private look: DanceLook;
  private bg = new Graphics();
  private backCrowd = new Container();
  private dancerLayer = new Container();
  private frontCrowd = new Container();
  private petalLayer = new Container();
  private trackLayer = new Container();
  private overlay = new Container();
  /** Everything on the square, clipped so the crowd never spills onto the tracks. */
  private square = new Container();
  private squareMask = new Graphics();
  private countdown = new Text({ text: "" });
  /** Carved mask pictures (lib/art/images.ts): red for you, blue for the rival. */
  private masks: { mine: Texture | null; rival: Texture | null } | null = null;
  private dancers: DancerState[] = [];
  private crowd: CrowdMember[] = [];
  private petals: Petal[] = [];
  private tracks: Track[] = [];
  private trackInfos: TrackInfo[] = [];
  private dancerCount = 1;
  private names: string[] = [];
  private windowMs = 1800;
  private width = 0;
  private height = 0;
  private stageH = 0;
  private ready = false;
  private destroyed = false;
  private songTime = -Infinity;
  private beatMs = 600;
  private crowdLevels: number[] = [50, 50];
  private clock = 0;

  constructor(private theme: Theme) {
    this.look = danceLook(theme);
  }

  async mount(el: HTMLElement) {
    await this.app.init({
      resizeTo: el,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
    });
    if (this.destroyed) {
      this.app.destroy(true);
      return;
    }
    el.appendChild(this.app.canvas);
    this.square.addChild(this.backCrowd, this.dancerLayer, this.frontCrowd, this.petalLayer);
    this.square.mask = this.squareMask;
    this.app.stage.addChild(this.bg, this.square, this.squareMask, this.trackLayer, this.overlay);
    this.overlay.addChild(this.countdown);
    this.app.renderer.on("resize", () => this.layout());
    this.app.ticker.add(this.tick);
    this.ready = true;
    this.layout();
    void loadArtSet("mask-dance", ["mask-red", "mask-blue"] as const).then((a) => {
      if (this.destroyed || !a["mask-red"]) return;
      this.masks = { mine: a["mask-red"], rival: a["mask-blue"] ?? a["mask-red"] };
      this.layout();
    });
  }

  destroy() {
    this.destroyed = true;
    if (this.ready) {
      this.app.ticker.remove(this.tick);
      this.app.destroy(true, { children: true });
    }
  }

  setTheme(theme: Theme) {
    this.theme = theme;
    this.look = danceLook(theme);
    if (this.ready) this.layout();
  }

  /** What is on stage: dancers (1 or 2) and their note tracks (none on the menu). */
  setup(opts: { dancers: number; names?: string[]; tracks: TrackInfo[]; windowMs?: number }) {
    this.dancerCount = Math.max(1, Math.min(2, opts.dancers));
    this.names = opts.names ?? [];
    this.trackInfos = opts.tracks;
    this.windowMs = opts.windowMs ?? 1800;
    this.songTime = -Infinity;
    this.crowdLevels = [50, 50];
    if (this.ready) this.layout();
  }

  /** Called every animation frame while a song plays. */
  frame(songTime: number, beatMs: number, crowds: number[]) {
    this.songTime = songTime;
    this.beatMs = beatMs;
    this.crowdLevels = crowds;
  }

  /** Back to the idle stage (song over or menu). */
  stopSong() {
    this.songTime = -Infinity;
    this.countdown.text = "";
  }

  /** A note was judged: the dancer moves, the word pops up, the ring flashes. */
  dance(i: number, move: Move, judgment: Judgment, lane: Lane, combo: number) {
    const d = this.dancers[i];
    if (d) {
      const busy = d.move && this.clock - d.moveStart < MOVE_MS[d.move] * 0.6;
      const big = move === "spin" || move === "leap" || move === "stumble";
      if (!busy || big) {
        d.move = move;
        d.moveStart = this.clock;
      }
      d.popup.text = JUDGMENT_TEXT[judgment];
      d.popup.style.fill = this.look.judgment[judgment];
      d.popupStart = this.clock;
      d.comboText.text = combo >= 5 ? `${combo} combo` : "";
      if (move === "leap") this.throwPetals(d.homeX, 26);
    }
    const t = this.tracks[i];
    if (t) t.flash[lane] = { at: this.clock, judgment };
  }

  // ---- layout and drawing ---------------------------------------------

  private layout() {
    if (!this.ready) return;
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    this.width = w;
    this.height = h;
    const nTracks = this.trackInfos.length;
    const trackH = Math.max(64, Math.min(104, h * (nTracks > 1 ? 0.15 : 0.19)));
    const tracksArea = nTracks ? nTracks * trackH + (nTracks + 1) * 8 : 0;
    this.stageH = h - tracksArea;
    this.squareMask.clear().rect(0, 0, w, this.stageH).fill(0xffffff);
    this.drawBackground();
    this.buildCrowd();
    this.buildDancers();
    this.buildTracks(trackH);
    this.countdown.style = {
      fontFamily: this.theme.fonts.heading,
      fontSize: Math.round(Math.min(96, this.stageH * 0.28)),
      fontWeight: "700",
      fill: this.look.text,
      stroke: { color: this.look.skyTop, width: 6 },
    };
    this.countdown.anchor.set(0.5);
    this.countdown.position.set(w / 2, this.stageH * 0.38);
  }

  private drawBackground() {
    const g = this.bg;
    const L = this.look;
    const w = this.width;
    const sh = this.stageH;
    const groundY = sh * 0.68;
    g.clear();
    // Sky: soft bands from top to horizon.
    const bands = 14;
    for (let i = 0; i < bands; i++) {
      g.rect(0, (groundY * i) / bands, w, groundY / bands + 1).fill(
        mix(L.skyTop, L.skyLow, i / (bands - 1)),
      );
    }
    const rnd = seeded(42);
    if (L.decor === "stars") {
      for (let i = 0; i < 70; i++) {
        g.circle(rnd() * w, rnd() * groundY * 0.8, rnd() * 1.4 + 0.4).fill({
          color: L.text,
          alpha: 0.35 + rnd() * 0.5,
        });
      }
      g.circle(w * 0.82, groundY * 0.18, Math.min(w, sh) * 0.05).fill({
        color: L.crown,
        alpha: 0.85,
      });
    } else if (L.decor === "mountains") {
      const base = groundY * 0.82;
      const peaks = [0, 0.12, 0.25, 0.4, 0.55, 0.7, 0.86, 1].map((f, i) => [
        f * w,
        base - (i % 2 ? sh * 0.22 : sh * 0.1) * (0.7 + rnd() * 0.5),
      ]);
      g.moveTo(0, base);
      for (const [x, y] of peaks) g.lineTo(x, y);
      g.lineTo(w, base)
        .closePath()
        .fill({ color: mix(L.skyLow, L.temple, 0.35) });
      for (const [x, y] of peaks.filter((_, i) => i % 2)) {
        g.poly([x, y, x - sh * 0.04, y + sh * 0.05, x + sh * 0.04, y + sh * 0.05]).fill({
          color: L.maskEyes,
          alpha: 0.9,
        });
      }
    }
    // The temple: a three-roofed pagoda on a stepped plinth.
    this.drawTemple(g, w / 2, groundY, Math.min(w * 0.5, sh * 0.62));
    // Small shrines on each side.
    if (w > 420) {
      this.drawTemple(g, w * 0.12, groundY, Math.min(w * 0.16, sh * 0.3), 2);
      this.drawTemple(g, w * 0.88, groundY, Math.min(w * 0.16, sh * 0.3), 2);
    }
    // Paved square.
    g.rect(0, groundY, w, sh - groundY).fill(L.ground);
    for (let i = 1; i < 6; i++) {
      const y = groundY + ((sh - groundY) * i * i) / 36;
      g.moveTo(0, y).lineTo(w, y).stroke({ width: 1, color: L.groundLine, alpha: 0.6 });
    }
    for (let i = -8; i <= 8; i++) {
      g.moveTo(w / 2 + i * w * 0.04, groundY)
        .lineTo(w / 2 + i * w * 0.16, sh)
        .stroke({ width: 1, color: L.groundLine, alpha: 0.4 });
    }
    // Warm pool of lamp light where the dancer stands, darker towards the sides.
    for (let i = 6; i >= 1; i--) {
      g.ellipse(
        w / 2,
        groundY + (sh - groundY) * 0.42,
        w * 0.06 * i,
        (sh - groundY) * 0.09 * i,
      ).fill({ color: L.crown, alpha: 0.018 });
    }
    for (let i = 0; i < 6; i++) {
      const k = (w * 0.14 * (6 - i)) / 6;
      g.rect(0, groundY, k, sh - groundY).fill({ color: 0x000000, alpha: 0.03 });
      g.rect(w - k, groundY, k, sh - groundY).fill({ color: 0x000000, alpha: 0.03 });
    }
    // Strings of prayer flags across the top.
    if (L.decor === "flags") {
      for (const [y0, sag] of [
        [groundY * 0.08, groundY * 0.1],
        [groundY * 0.2, groundY * 0.08],
      ] as const) {
        const n = Math.max(8, Math.round(w / 34));
        g.moveTo(0, y0);
        for (let i = 0; i <= n; i++) {
          const x = (i / n) * w;
          g.lineTo(x, y0 + Math.sin((i / n) * Math.PI) * sag);
        }
        g.stroke({ width: 1, color: L.templeEdge, alpha: 0.8 });
        for (let i = 0; i < n; i++) {
          const x = ((i + 0.5) / n) * w;
          const y = y0 + Math.sin(((i + 0.5) / n) * Math.PI) * sag;
          const fw = Math.min(16, w / n - 6);
          g.poly([
            x - fw / 2,
            y,
            x + fw / 2,
            y,
            x + fw / 2,
            y + fw * 1.1,
            x - fw / 2,
            y + fw * 1.1,
          ]).fill({
            color: L.decorColors[i % L.decorColors.length],
            alpha: 0.85,
          });
        }
      }
    }
    // Track area below the stage.
    if (this.trackInfos.length) {
      g.rect(0, sh, w, this.height - sh).fill(L.track);
      g.moveTo(0, sh).lineTo(w, sh).stroke({ width: 2, color: L.trackLine });
    }
  }

  private drawTemple(g: Graphics, cx: number, groundY: number, size: number, roofs = 3) {
    const L = this.look;
    const plinthH = size * 0.16;
    // Stepped plinth.
    for (let i = 0; i < 4; i++) {
      const pw = size * (0.95 - i * 0.12);
      const ph = plinthH / 4;
      g.rect(cx - pw / 2, groundY - ph * (i + 1), pw, ph).fill(
        mix(L.temple, L.templeEdge, i * 0.05),
      );
      g.moveTo(cx - pw / 2, groundY - ph * (i + 1))
        .lineTo(cx + pw / 2, groundY - ph * (i + 1))
        .stroke({ width: 1, color: L.templeEdge, alpha: 0.7 });
    }
    let y = groundY - plinthH;
    let bodyW = size * 0.42;
    for (let r = 0; r < roofs; r++) {
      const bodyH = size * (r === 0 ? 0.17 : 0.11);
      g.rect(cx - bodyW / 2, y - bodyH, bodyW, bodyH).fill(mix(L.temple, 0x000000, 0.15));
      if (r === 0) {
        // Door and carved windows.
        g.rect(cx - bodyW * 0.1, y - bodyH * 0.75, bodyW * 0.2, bodyH * 0.75).fill(
          mix(L.temple, 0x000000, 0.45),
        );
        for (const s of [-1, 1])
          g.rect(
            cx + s * bodyW * 0.28 - bodyW * 0.07,
            y - bodyH * 0.7,
            bodyW * 0.14,
            bodyH * 0.35,
          ).fill(mix(L.templeEdge, L.temple, 0.4));
      }
      y -= bodyH;
      const roofW = bodyW * 1.9;
      const roofH = size * 0.09;
      g.poly([
        cx - roofW / 2,
        y + roofH * 0.15,
        cx + roofW / 2,
        y + roofH * 0.15,
        cx + bodyW * 0.45,
        y - roofH,
        cx - bodyW * 0.45,
        y - roofH,
      ]).fill(L.temple);
      g.moveTo(cx - roofW / 2, y + roofH * 0.15)
        .lineTo(cx + roofW / 2, y + roofH * 0.15)
        .stroke({ width: 2, color: L.templeEdge });
      // Little bells under the roof edge.
      for (let b = 0; b < 5; b++) {
        const bx = cx - roofW * 0.4 + (roofW * 0.8 * b) / 4;
        g.circle(bx, y + roofH * 0.15 + 3, Math.max(1.2, size * 0.008)).fill(L.crown);
      }
      y -= roofH;
      bodyW *= 0.72;
    }
    // Golden finial.
    g.rect(cx - size * 0.006, y - size * 0.07, size * 0.012, size * 0.07).fill(L.crown);
    g.circle(cx, y - size * 0.08, size * 0.018).fill(L.crown);
  }

  private buildCrowd() {
    this.backCrowd.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.frontCrowd.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.crowd = [];
    const L = this.look;
    const w = this.width;
    const sh = this.stageH;
    const rnd = seeded(7);
    const rows = [
      { layer: this.backCrowd, y: sh * 0.7, size: sh * 0.045, gap: 0.9 },
      { layer: this.frontCrowd, y: sh * 1.0, size: sh * 0.085, gap: 1.05 },
    ];
    rows.forEach((row, r) => {
      const step = row.size * 2 * row.gap;
      const n = Math.ceil(w / step) + 1;
      for (let i = 0; i < n; i++) {
        const x = i * step + (r ? step * 0.5 : 0) + (rnd() - 0.5) * step * 0.3;
        // Leave room in the middle of the back row for the dancers' feet.
        if (r === 0 && Math.abs(x - w / 2) < w * 0.2) continue;
        const size = row.size * (0.85 + rnd() * 0.3);
        const body = L.crowd[(i + r) % L.crowd.length];
        const skin = L.crowdSkin[i % L.crowdSkin.length];
        const g = new Graphics();
        g.roundRect(-size, -size * 0.2, size * 2, size * 1.6, size * 0.6).fill(body);
        g.circle(0, -size * 0.75, size * 0.55).fill(skin);
        if (rnd() < 0.45) {
          // A Dhaka topi.
          g.poly([
            -size * 0.48,
            -size * 1.0,
            size * 0.48,
            -size * 1.0,
            size * 0.38,
            -size * 1.45,
            -size * 0.5,
            -size * 1.35,
          ]).fill(L.decorColors[i % L.decorColors.length]);
        } else {
          g.ellipse(0, -size * 1.05, size * 0.56, size * 0.3).fill(mix(body, 0x000000, 0.5));
        }
        const arms = new Graphics();
        for (const s of [-1, 1]) {
          arms
            .moveTo(s * size * 0.8, -size * 0.05)
            .lineTo(s * size * 1.15, -size * 1.4)
            .stroke({ width: size * 0.32, color: body, cap: "round" });
          arms.circle(s * size * 1.15, -size * 1.45, size * 0.2).fill(skin);
        }
        arms.visible = false;
        const holder = new Container();
        holder.addChild(arms, g);
        holder.position.set(x, row.y);
        row.layer.addChild(holder);
        this.crowd.push({
          g,
          arms,
          x,
          y: row.y,
          phase: rnd() * Math.PI * 2,
          side: x < w / 2 ? 0 : 1,
        });
      }
    });
  }

  private buildDancers() {
    this.dancerLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.dancers = [];
    const w = this.width;
    const sh = this.stageH;
    const n = this.dancerCount;
    const scale = Math.min(sh * 0.0044, (w / n) * 0.0075);
    for (let i = 0; i < n; i++) {
      const rival = i === 1;
      const part = this.makeDancer(rival);
      const homeX = n === 1 ? w / 2 : w * (i === 0 ? 0.3 : 0.7);
      const baseY = sh * 0.86;
      part.root.position.set(homeX, baseY);
      part.root.scale.set(scale);
      if (n === 2 && i === 1) part.body.scale.x = -1;
      const popup = new Text({
        text: "",
        style: {
          fontFamily: this.theme.fonts.heading,
          fontSize: Math.round(Math.max(16, sh * 0.065)),
          fontWeight: "700",
          fill: this.look.text,
          stroke: { color: this.look.skyTop, width: 4 },
        },
      });
      popup.anchor.set(0.5);
      const comboText = new Text({
        text: "",
        style: {
          fontFamily: this.theme.fonts.body,
          fontSize: Math.round(Math.max(12, sh * 0.04)),
          fontWeight: "600",
          fill: this.look.text,
          stroke: { color: this.look.skyTop, width: 3 },
        },
      });
      comboText.anchor.set(0.5);
      this.dancerLayer.addChild(part.root, popup, comboText);
      if (n === 2 && this.names[i]) {
        const tag = new Text({
          text: this.names[i],
          style: {
            fontFamily: this.theme.fonts.body,
            fontSize: Math.round(Math.max(11, sh * 0.034)),
            fill: this.look.muted,
          },
        });
        tag.anchor.set(0.5, 0);
        tag.position.set(homeX, sh * 0.03);
        this.dancerLayer.addChild(tag);
      }
      this.dancers.push({
        part,
        move: null,
        moveStart: 0,
        popup,
        popupStart: -1e9,
        comboText,
        homeX,
        baseY,
        scale,
        rival,
      });
    }
  }

  /** The masked dancer, built from parts that the moves animate. Units: feet at 0, about 120 tall. */
  private makeDancer(rival: boolean): Part {
    const L = this.look;
    const c = rival ? { ...L, ...L.rival } : L;
    const root = new Container();
    const body = new Container();
    root.addChild(body);

    const leg = () => {
      const g = new Graphics();
      g.roundRect(-3.5, -32, 7, 30, 3).fill(mix(c.skirt, 0xffffff, 0.55));
      g.ellipse(0, -1, 6, 3).fill(mix(c.hair, c.jacket, 0.2));
      for (let b = 0; b < 3; b++) g.circle(-3 + b * 3, -6, 1.5).fill(c.crown);
      return g;
    };
    const legL = leg();
    legL.x = -6;
    const legR = leg();
    legR.x = 6;

    const skirt = new Graphics();
    skirt.poly([-12, -60, 12, -60, 32, -26, -32, -26]).fill(c.skirt);
    skirt.poly([-28, -33, 28, -33, 32, -26, -32, -26]).fill(c.skirtBand);
    skirt.poly([-22, -44, 22, -44, 24, -41, -24, -41]).fill({ color: c.skirtBand, alpha: 0.7 });
    for (let i = -3; i <= 3; i++) {
      skirt
        .moveTo(i * 3.5, -60)
        .lineTo(i * 9, -27)
        .stroke({ width: 0.8, color: mix(c.skirt, 0x000000, 0.25), alpha: 0.7 });
    }
    skirt.y = 0;

    const torso = new Graphics();
    torso.roundRect(-11, -84, 22, 27, 5).fill(c.jacket);
    torso.poly([-11, -84, 11, -84, 0, -66]).fill(mix(c.jacket, c.crown, 0.35));
    torso.rect(-12, -61, 24, 4).fill(c.crown);

    const arm = () => {
      const g = new Graphics();
      // Pivot at the shoulder; the arm hangs down with a long scarf.
      g.roundRect(-3, 0, 6, 25, 3).fill(c.jacket);
      g.circle(0, 27, 3.6).fill(c.skin);
      g.poly([-2, 26, 2, 26, 7, 46, 1, 48]).fill({ color: c.crown, alpha: 0.9 });
      return g;
    };
    const armL = arm();
    armL.position.set(-12, -81);
    armL.rotation = 0.25;
    const armR = arm();
    armR.position.set(12, -81);
    armR.rotation = -0.25;

    const head = new Container();
    head.position.set(0, -86);
    const hair = new Graphics();
    // A wild mane around the mask.
    const spikes = 22;
    const pts: number[] = [];
    for (let i = 0; i < spikes; i++) {
      const a = -Math.PI * 1.05 + (i / (spikes - 1)) * Math.PI * 1.1 - Math.PI * 0.0;
      const r = i % 2 ? 19 : 27;
      pts.push(Math.cos(a) * r, -13 + Math.sin(a) * r);
    }
    pts.push(20, 6, 12, 14, -12, 14, -20, 6);
    hair.poly(pts).fill(c.hair);
    const face = new Graphics();
    // Mask face.
    face.ellipse(0, -12, 14, 15).fill(c.mask);
    face.ellipse(0, -4, 12, 8).fill({ color: c.maskShade, alpha: 0.35 });
    // Crown band with three points.
    face.poly([-15, -20, 15, -20, 14, -26, -14, -26]).fill(c.crown);
    for (const x of [-9, 0, 9]) face.poly([x - 3.5, -26, x + 3.5, -26, x, -34]).fill(c.crown);
    face.circle(0, -23, 2).fill(c.mask);
    // Big round eyes and heavy brows.
    for (const s of [-1, 1]) {
      face.circle(s * 5.5, -13, 4.4).fill(c.maskEyes);
      face.circle(s * 5.5, -12.6, 2.1).fill(c.pupil);
      face
        .moveTo(s * 1.5, -18.5)
        .quadraticCurveTo(s * 6, -21.5, s * 11, -17)
        .stroke({ width: 2.4, color: c.hair, cap: "round" });
    }
    // Nose and a wide grin with two small fangs.
    face.ellipse(0, -7, 2.6, 2).fill(c.maskShade);
    face
      .moveTo(-8, -2)
      .quadraticCurveTo(0, 5, 8, -2)
      .quadraticCurveTo(0, 1.5, -8, -2)
      .fill(c.pupil);
    face.poly([-5, -1.2, -3.4, -1, -4.3, 2.4]).fill(c.maskEyes);
    face.poly([5, -1.2, 3.4, -1, 4.3, 2.4]).fill(c.maskEyes);
    // Gold earrings.
    for (const s of [-1, 1]) face.circle(s * 14, -6, 2.4).stroke({ width: 1.4, color: c.crown });
    head.addChild(hair, face);
    const maskTex = this.masks ? (rival ? this.masks.rival : this.masks.mine) : null;
    if (maskTex) {
      // The carved mask picture with its mane, in place of the drawn one.
      hair.visible = false;
      face.visible = false;
      const pic = new Sprite(maskTex);
      pic.anchor.set(0.5, 0.62);
      pic.scale.set(66 / maskTex.height);
      pic.y = -12;
      head.addChild(pic);
    }

    body.addChild(legL, legR, skirt, armL, armR, torso, head);
    return { root, body, legL, legR, skirt, torso, armL, armR, head, hair, face };
  }

  private buildTracks(trackH: number) {
    this.trackLayer.removeChildren().forEach((c) => c.destroy());
    this.tracks = [];
    const L = this.look;
    const pad = 8;
    this.trackInfos.forEach((info, i) => {
      const y = this.stageH + pad + i * (trackH + pad);
      const x0 = pad;
      const x1 = this.width - pad;
      const rowH = trackH / 2;
      const hitX = x0 + Math.max(40, rowH * 1.1);
      const bg = new Graphics();
      bg.roundRect(x0, y, x1 - x0, trackH, 10).fill(mix(L.track, L.skyLow, 0.25));
      bg.moveTo(x0 + 6, y + rowH)
        .lineTo(x1 - 6, y + rowH)
        .stroke({ width: 1, color: L.trackLine, alpha: 0.7 });
      bg.moveTo(hitX, y + 4)
        .lineTo(hitX, y + trackH - 4)
        .stroke({ width: 2, color: L.hitRing, alpha: 0.35 });
      for (const [r, lane] of [
        [0, "drum"],
        [1, "cymbal"],
      ] as const) {
        const cy = y + rowH * r + rowH / 2;
        const rad = rowH * 0.38;
        bg.circle(hitX, cy, rad + 3).stroke({
          width: 3,
          color: lane === "drum" ? L.drumNoteRim : L.cymbalNote,
          alpha: 0.85,
        });
      }
      const notes = new Graphics();
      const label = new Text({
        text: this.trackInfos.length > 1 ? info.name : "",
        style: { fontFamily: this.theme.fonts.body, fontSize: 11, fill: L.muted },
      });
      label.position.set(x1 - 6 - label.width, y + 2);
      this.trackLayer.addChild(bg, notes, label);
      this.tracks.push({
        bg,
        notes,
        label,
        info,
        y,
        h: trackH,
        x0,
        x1,
        hitX,
        flash: { drum: { at: -1e9, judgment: "ok" }, cymbal: { at: -1e9, judgment: "ok" } },
      });
    });
  }

  private drawNotes(t: Track) {
    const g = t.notes;
    const L = this.look;
    g.clear();
    const rowH = t.h / 2;
    const rad = rowH * 0.36;
    const span = t.x1 - t.hitX;
    // Keep notes apart on narrow screens: they enter a little later instead.
    const pxPerMs = Math.max(span / this.windowMs, 0.24);
    const windowMs = span / pxPerMs;
    const now = this.songTime;
    // Faint beat lines.
    if (Number.isFinite(now)) {
      const first = Math.ceil((now - 150) / this.beatMs) * this.beatMs;
      for (let b = first; b < now + windowMs; b += this.beatMs) {
        const x = t.hitX + (b - now) * pxPerMs;
        g.moveTo(x, t.y + 6)
          .lineTo(x, t.y + t.h - 6)
          .stroke({ width: 1, color: L.trackLine, alpha: 0.5 });
      }
    }
    // Ring flashes on a hit.
    for (const [r, lane] of [
      [0, "drum"],
      [1, "cymbal"],
    ] as const) {
      const f = t.flash[lane];
      const age = this.clock - f.at;
      if (age < 220) {
        const cy = t.y + rowH * r + rowH / 2;
        const p = age / 220;
        g.circle(t.hitX, cy, rad + 4 + p * 10).fill({
          color: L.judgment[f.judgment],
          alpha: 0.45 * (1 - p),
        });
      }
    }
    if (!Number.isFinite(now)) return;
    const { notes, results } = t.info;
    for (const n of notes) {
      const dt = n.time - now;
      if (dt > windowMs + 60) break;
      if (dt < -400) continue;
      const res = results[n.id];
      if (res && res !== "miss") continue;
      const x = t.hitX + dt * pxPerMs;
      if (x < t.x0 - rad || x > t.x1 - rad) continue;
      const cy = t.y + (n.lane === "drum" ? 0 : rowH) + rowH / 2;
      const alpha = res === "miss" ? 0.3 : 1;
      if (n.pair !== null && n.lane === "drum") {
        g.moveTo(x, cy)
          .lineTo(x, cy + rowH)
          .stroke({ width: 4, color: L.crown, alpha: 0.7 * alpha });
      }
      if (n.lane === "drum") {
        g.circle(x, cy, rad).fill({ color: L.drumNote, alpha });
        g.circle(x, cy, rad).stroke({ width: 3, color: L.drumNoteRim, alpha });
        g.circle(x, cy, rad * 0.45).fill({ color: L.drumNoteRim, alpha: 0.55 * alpha });
      } else {
        g.circle(x, cy, rad).fill({ color: L.cymbalNote, alpha });
        g.circle(x, cy, rad).stroke({ width: 2, color: L.cymbalNoteRim, alpha });
        g.circle(x, cy, rad * 0.62).stroke({
          width: 1,
          color: L.cymbalNoteRim,
          alpha: 0.6 * alpha,
        });
        g.circle(x, cy, rad * 0.18).fill({ color: L.cymbalNoteRim, alpha });
      }
    }
  }

  private throwPetals(x: number, count: number) {
    const L = this.look;
    for (let i = 0; i < count && this.petals.length < 120; i++) {
      const g = new Graphics();
      const s = 3 + Math.random() * 3;
      g.ellipse(0, 0, s, s * 0.6).fill(L.petals[i % L.petals.length]);
      this.petalLayer.addChild(g);
      this.petals.push({
        g,
        x: x + (Math.random() - 0.5) * this.width * 0.5,
        y: -10 - Math.random() * this.stageH * 0.3,
        vx: (Math.random() - 0.5) * 0.04,
        vy: 0.06 + Math.random() * 0.06,
        spin: (Math.random() - 0.5) * 0.01,
        life: 0,
      });
    }
  }

  // ---- animation --------------------------------------------------------

  private tick = () => {
    if (!this.ready) return;
    const dt = this.app.ticker.deltaMS;
    this.clock += dt;
    const playing = Number.isFinite(this.songTime);
    const beatMs = playing ? this.beatMs : 700;
    const songPos = playing ? this.songTime : this.clock;
    const beatPhase = (((songPos % beatMs) + beatMs) % beatMs) / beatMs;

    // Countdown before the music.
    if (playing && this.songTime < 0) {
      this.countdown.text = String(Math.ceil(-this.songTime / 1000));
      this.countdown.alpha = 1;
    } else if (playing && this.songTime < 900) {
      this.countdown.text = "Dance!";
      this.countdown.alpha = 1 - this.songTime / 900;
    } else {
      this.countdown.text = "";
    }

    for (const d of this.dancers) this.animateDancer(d, beatPhase);
    this.animateCrowd(beatPhase);
    for (const t of this.tracks) this.drawNotes(t);

    // Petals fall and fade.
    this.petals = this.petals.filter((p) => {
      p.life += dt;
      p.x += p.vx * dt + Math.sin((p.life + p.x) / 300) * 0.3;
      p.y += p.vy * dt;
      p.g.rotation += p.spin * dt;
      p.g.position.set(p.x, p.y);
      p.g.alpha = Math.max(0, 1 - p.life / 3500);
      if (p.life > 3500 || p.y > this.stageH) {
        p.g.destroy();
        return false;
      }
      return true;
    });
  };

  private animateDancer(d: DancerState, beatPhase: number) {
    const p = d.part;
    const bob = Math.abs(Math.sin(beatPhase * Math.PI));
    let x = 0;
    let y = -bob * 3;
    let rot = 0;
    let sx = 1;
    let flare = 1;
    let armL = 0.25 + Math.sin(beatPhase * Math.PI * 2) * 0.12;
    let armR = -0.25 - Math.sin(beatPhase * Math.PI * 2) * 0.12;
    let headRot = Math.sin(beatPhase * Math.PI * 2) * 0.05;
    let legL = 0;
    let legR = 0;

    if (d.move) {
      const age = this.clock - d.moveStart;
      const dur = MOVE_MS[d.move];
      if (age > dur) {
        d.move = null;
      } else {
        const k = age / dur;
        const e = Math.sin(k * Math.PI);
        switch (d.move) {
          case "stepLeft":
            x = -9 * e;
            rot = -0.09 * e;
            legL = -7 * e;
            armL = 0.25 + 1.3 * e;
            break;
          case "stepRight":
            x = 9 * e;
            rot = 0.09 * e;
            legR = -7 * e;
            armR = -0.25 - 1.3 * e;
            break;
          case "maskToss":
            headRot = -0.38 * e;
            y -= 5 * e;
            armL = 0.25 + 2.3 * e;
            armR = -0.25 - 2.3 * e;
            break;
          case "spin": {
            const c = Math.cos(k * Math.PI * 2);
            sx = Math.abs(c) < 0.22 ? 0.22 * Math.sign(c || 1) : c;
            flare = 1 + 0.45 * e;
            armL = 0.25 + 1.6 * e;
            armR = -0.25 - 1.6 * e;
            break;
          }
          case "leap":
            y -= 4 * k * (1 - k) * 55;
            armL = 0.25 + 2.6 * e;
            armR = -0.25 - 2.6 * e;
            legL = -8 * e;
            legR = -8 * e;
            flare = 1 + 0.2 * e;
            break;
          case "stumble":
            rot = 0.2 * Math.sin(k * Math.PI * 3) * (1 - k);
            headRot = 0.25 * e;
            y += 3 * e;
            break;
        }
      }
    }
    const flip = this.dancerCount === 2 && d.rival ? -1 : 1;
    p.root.position.set(d.homeX + x * d.scale, d.baseY + y * d.scale);
    p.root.rotation = rot;
    p.body.scale.x = sx * flip;
    p.skirt.scale.x = flare;
    p.armL.rotation = armL;
    p.armR.rotation = armR;
    p.head.rotation = headRot;
    p.legL.y = legL;
    p.legR.y = legR;

    // Judgment word floats up and fades.
    const age = this.clock - d.popupStart;
    const top = d.baseY - 150 * d.scale;
    d.popup.position.set(d.homeX, top - Math.min(age, 500) * 0.03);
    d.popup.alpha = age < 650 ? 1 - Math.max(0, age - 350) / 300 : 0;
    d.comboText.position.set(d.homeX, top + 26 * Math.max(1, d.scale * 0.6) + 4);
    d.comboText.alpha = Number.isFinite(this.songTime) ? 0.9 : 0;
  }

  private animateCrowd(beatPhase: number) {
    const playing = Number.isFinite(this.songTime);
    for (const m of this.crowd) {
      const level = playing
        ? ((this.dancerCount === 2 ? this.crowdLevels[m.side] : this.crowdLevels[0]) ?? 50)
        : 40;
      const amp = level >= 80 ? 7 : level >= 55 ? 4 : level >= 30 ? 1.5 : 0;
      const jump = Math.abs(Math.sin(beatPhase * Math.PI + m.phase * 0.3)) * amp;
      m.g.parent!.position.set(m.x, m.y - jump);
      m.arms.visible = level >= 80 || (level >= 55 && Math.sin(m.phase * 5) > 0.3);
    }
    // A wild crowd throws marigold petals now and then.
    if (playing && this.songTime > 0 && Math.random() < 0.04) {
      const wild = this.crowdLevels.findIndex((c) => c >= 80);
      if (wild >= 0) this.throwPetals(this.dancers[wild]?.homeX ?? this.width / 2, 3);
    }
  }
}
