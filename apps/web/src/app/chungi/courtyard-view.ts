/**
 * PixiJS drawing for chungi: a kid in an old brick courtyard keeping the
 * rubber-band ball up. It knows nothing about the rules. The game gives it
 * a function that returns what to show each frame, and it draws from that.
 * Colours come from the theme via look.ts.
 */

import { apexMetres, BASE_FLIGHT_MS, KICKS, type KickKind } from "@khelghar/chungi";
import type { Theme } from "@khelghar/themes";
import { Application, Container, Graphics, Sprite, Text, type Texture } from "pixi.js";
import { lightAndVignette, rng } from "@/lib/art";
import { artIcon } from "@/lib/art/actor";
import { loadArtAnims, loadArtSet } from "@/lib/art/images";
import { type ChungiLook, chungiLook, mix } from "./look";

export interface FrameState {
  /** Ball height above the kicking foot, metres; null when held before a run. */
  ballH: number | null;
  /** Sideways drift in steps (smoothed by the view). */
  drift: number;
  /** Last kick and how long ago it was, ms. */
  kick: { kind: KickKind; age: number } | null;
  /** The ball hit the ground. */
  dropped: boolean;
}

/** Height of the kicking foot at contact above the ground, metres. */
const FOOT_M = 0.3;
const HIP_M = 0.62;
const THIGH_M = 0.32;
const SHIN_M = 0.31;
const BALL_M = 0.085;
const DRIFT_STEP_M = 0.16;

/** Thigh angle forward from straight down, and knee bend, at the peak of each kick. */
const POSES: Record<KickKind, { a: number; b: number }> = {
  kick: { a: 0.95, b: 0.55 },
  knee: { a: 1.55, b: 1.55 },
  heel: { a: -0.35, b: 2.25 },
};

type Popup = Text & { age: number };

export class CourtyardView {
  private app = new Application();
  private back = new Graphics();
  private kid = new Graphics();
  /** Kid pictures (lib/art/images.ts): idle, kick, heel, stumble. Two sprites cross-fade between poses. */
  private kidTex: Texture[] | null = null;
  private kidArt = new Container();
  private kidBase = new Sprite();
  private kidPose = new Sprite();
  private ballTex: Texture | null = null;
  private ball = new Container();
  private ballArt = new Graphics();
  private ballShadow = new Graphics();
  private popups = new Container();
  private ready = false;
  private destroyed = false;
  private look: ChungiLook;
  private geo = { w: 0, h: 0, ground: 0, pxm: 1, cx: 0 };
  private shownDrift = 0;
  private spin = 0;
  private clock = 0;

  constructor(
    private theme: Theme,
    private getFrame: () => FrameState,
  ) {
    this.look = chungiLook(theme);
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
    this.app.canvas.style.touchAction = "manipulation";
    this.ball.addChild(this.ballArt);
    this.kidBase.anchor.set(0.5, 1);
    this.kidPose.anchor.set(0.5, 1);
    this.kidArt.addChild(this.kidBase, this.kidPose);
    this.app.stage.addChild(
      this.back,
      this.ballShadow,
      this.kid,
      this.kidArt,
      this.ball,
      this.popups,
    );
    this.app.renderer.on("resize", () => this.layout());
    this.app.ticker.add((tk) => this.tick(tk.deltaMS));
    this.ready = true;
    this.layout();
    void loadArtAnims("chungi", ["kid"] as const).then((a) => {
      if (this.destroyed || !a.kid || a.kid.length < 4) return;
      this.kidTex = a.kid;
    });
    void loadArtSet("chungi", ["ball"] as const).then((a) => {
      if (this.destroyed || !a.ball) return;
      this.ballTex = a.ball;
      this.layout();
    });
  }

  destroy() {
    this.destroyed = true;
    if (this.ready) this.app.destroy(true, { children: true });
  }

  setTheme(theme: Theme) {
    this.theme = theme;
    this.look = chungiLook(theme);
    if (this.ready) this.layout();
  }

  /** Float a short label up from the ball. */
  flash(text: string, tone: "perfect" | "good" | "bad" | "accent") {
    if (!this.ready) return;
    const L = this.look;
    const fill =
      tone === "perfect" ? L.perfect : tone === "good" ? L.good : tone === "bad" ? L.bad : L.accent;
    const t = new Text({
      text,
      style: {
        fontFamily: this.theme.fonts.heading,
        fontSize: Math.max(16, Math.min(34, this.geo.h * 0.055)),
        fontWeight: "700",
        fill,
        stroke: { color: 0x000000, width: 4 },
      },
    }) as Popup;
    t.anchor.set(0.5);
    t.age = 0;
    t.position.set(this.ball.x, Math.max(this.geo.h * 0.12, this.ball.y - this.geo.pxm * 0.25));
    while (this.popups.children.length > 3) this.popups.children[0].destroy();
    this.popups.addChild(t);
  }

  // ---- static art ----

  private layout() {
    // CSS pixels; renderer.width already is, so dividing by the resolution
    // again drew the courtyard at half size on phones.
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    const ground = h * 0.86;
    // Fit the highest kick (a heel kick at the start) plus the kid's height.
    const maxApex = apexMetres(BASE_FLIGHT_MS * KICKS.heel.flightScale) + FOOT_M + 0.25;
    const pxm = Math.min((ground - h * 0.06) / maxApex, w / 2.2);
    this.geo = { w, h, ground, pxm, cx: w * 0.46 };
    this.drawBack();
    this.ballArt.clear();
    const r = BALL_M * pxm;
    const L = this.look;
    // A bundle of rubber bands: a coloured core with bands wound across it.
    this.ballArt.circle(0, 0, r).fill(mix(L.bands[1], 0x000000, 0.1));
    L.bands.forEach((c, i) => {
      const rot = (i / L.bands.length) * Math.PI;
      const squash = 0.3 + (i % 3) * 0.12;
      const pts: number[] = [];
      for (let k = 0; k <= 24; k++) {
        const th = (k / 24) * Math.PI * 2;
        const ex = Math.cos(th) * r * 0.97;
        const ey = Math.sin(th) * r * squash;
        pts.push(ex * Math.cos(rot) - ey * Math.sin(rot), ex * Math.sin(rot) + ey * Math.cos(rot));
      }
      this.ballArt.poly(pts, true).stroke({ color: c, width: Math.max(1.5, r * 0.2) });
    });
    this.ballArt
      .circle(0, 0, r)
      .stroke({ color: mix(L.bands[0], 0x000000, 0.35), width: Math.max(1, r * 0.08) });
    this.ballArt.circle(-r * 0.3, -r * 0.35, r * 0.22).fill({ color: 0xffffff, alpha: 0.35 });
    // The rubber-band ball picture over the drawn one, when there is one.
    for (const c of this.ball.removeChildren()) if (c !== this.ballArt) c.destroy();
    this.ball.addChild(this.ballArt);
    if (this.ballTex) {
      this.ballArt.clear();
      this.ball.addChild(artIcon(this.ballTex, r * 2.3));
    }
  }

  private drawBack() {
    const { w, h, ground } = this.geo;
    const L = this.look;
    const g = this.back.clear();
    // Sky above the wall.
    const wallTop = h * 0.2;
    const bands = 12;
    for (let i = 0; i < bands; i++) {
      g.rect(0, (wallTop * i) / bands, w, wallTop / bands + 1).fill(
        mix(L.skyTop, L.skyLow, i / (bands - 1)),
      );
    }
    if (L.stars) {
      for (let i = 0; i < 40; i++) {
        const hash = (n: number) => {
          const v = Math.sin(n * 12.9898) * 43758.5453;
          return v - Math.floor(v);
        };
        const x = hash(i + 1);
        const y = hash(i + 101);
        g.circle(x * w, y * wallTop * 0.9, 1 + (i % 3) * 0.4).fill({
          color: 0xffffff,
          alpha: 0.5 + (i % 4) * 0.12,
        });
      }
    }
    // Brick wall.
    g.rect(0, wallTop, w, ground - wallTop).fill(L.wall);
    const bh = Math.max(8, h * 0.028);
    const bw = bh * 2.6;
    // A few bricks lighter or darker than the rest.
    const rand = rng(5);
    for (let row = 0, y = wallTop; y < ground; row++, y += bh) {
      for (let x = (row % 2) * (bw / 2) - bw; x < w; x += bw) {
        const k = rand();
        if (k < 0.3)
          g.rect(x + 1, y + 1, bw - 2, Math.min(bh, ground - y) - 2).fill({
            color: k < 0.15 ? 0x000000 : 0xffffff,
            alpha: 0.06,
          });
      }
    }
    for (let row = 0, y = wallTop; y < ground; row++, y += bh) {
      g.moveTo(0, y).lineTo(w, y).stroke({ color: L.wallMortar, width: 1.2 });
      for (let x = (row % 2) * (bw / 2); x < w; x += bw) {
        g.moveTo(x, y)
          .lineTo(x, Math.min(y + bh, ground))
          .stroke({ color: L.wallMortar, width: 1.2 });
      }
    }
    // Carved wooden window, upper right.
    const ww = Math.min(w * 0.22, h * 0.24);
    const wx = w * 0.72;
    const wy = wallTop + h * 0.08;
    g.rect(wx - ww * 0.1, wy - ww * 0.12, ww * 1.2, ww * 1.05).fill(L.window);
    g.rect(wx - ww * 0.16, wy - ww * 0.2, ww * 1.32, ww * 0.1).fill(mix(L.window, 0x000000, 0.25));
    g.rect(wx, wy, ww, ww * 0.82).fill(L.windowDark);
    const n = 5;
    for (let i = 1; i < n; i++) {
      g.moveTo(wx + (ww * i) / n, wy)
        .lineTo(wx + (ww * i) / n, wy + ww * 0.82)
        .stroke({ color: L.window, width: 2 });
      g.moveTo(wx, wy + (ww * 0.82 * i) / n)
        .lineTo(wx + ww, wy + (ww * 0.82 * i) / n)
        .stroke({ color: L.window, width: 2 });
    }
    for (let i = 0; i <= n; i++) {
      for (let j = 0; j <= n; j++) {
        g.circle(wx + (ww * i) / n, wy + (ww * 0.82 * j) / n, 2.2).fill(L.window);
      }
    }
    // Stone paving.
    g.rect(0, ground, w, h - ground).fill(L.ground);
    g.moveTo(0, ground)
      .lineTo(w, ground)
      .stroke({ color: mix(L.groundLine, 0x000000, 0.3), width: 2 });
    const rows = 3;
    for (let r = 1; r <= rows; r++) {
      const y = ground + ((h - ground) * r) / (rows + 1);
      g.moveTo(0, y).lineTo(w, y).stroke({ color: L.groundLine, width: 1 });
    }
    const slab = h * 0.12;
    for (let x = -slab, k = 0; x < w + slab; x += slab, k++) {
      g.moveTo(x, ground)
        .lineTo(x + (x - w / 2) * 0.25, h)
        .stroke({ color: L.groundLine, width: 1 });
    }
    // The wall's shadow on the paving, then softer edges all round.
    for (let i = 0; i < 5; i++)
      g.rect(0, ground, w, (h - ground) * 0.05 * (i + 1)).fill({ color: 0x000000, alpha: 0.04 });
    lightAndVignette(g, { x: 0, y: 0, w, h }, 0, { light: 0.04, shade: 0.24 });
  }

  // ---- per frame ----

  private tick(dt: number) {
    if (!this.ready) return;
    this.clock += dt;
    const f = this.getFrame();
    const { ground, pxm, cx } = this.geo;
    this.shownDrift += (f.drift - this.shownDrift) * Math.min(1, dt / 120);

    // The ball.
    const ballR = BALL_M * pxm;
    const footY = ground - FOOT_M * pxm;
    const baseX = cx + 0.2 * pxm;
    let bx: number;
    let by: number;
    if (f.ballH === null) {
      // Held in the hand, waiting for the toss.
      bx = cx + 0.22 * pxm;
      by = ground - 0.82 * pxm + Math.sin(this.clock / 300) * 2;
    } else {
      bx = baseX + this.shownDrift * DRIFT_STEP_M * pxm;
      by = Math.min(footY - f.ballH * pxm, ground - ballR);
    }
    if (f.ballH !== null && !f.dropped) this.spin += dt * 0.012;
    this.ball.position.set(bx, by);
    this.ball.rotation = this.spin;

    // Its shadow on the paving.
    const lift = Math.max(0, (ground - by) / pxm);
    this.ballShadow
      .clear()
      .ellipse(bx, ground + 2, ballR * (1.1 - Math.min(0.6, lift * 0.25)), ballR * 0.3)
      .fill({ color: 0x000000, alpha: Math.max(0.08, 0.35 - lift * 0.12) });

    this.drawKid(f);

    for (const c of [...this.popups.children] as Popup[]) {
      c.age += dt;
      c.y -= dt * 0.05;
      c.alpha = Math.max(0, 1 - c.age / 900);
      if (c.age > 900) c.destroy();
    }
  }

  private drawKid(f: FrameState) {
    const L = this.look;
    const { ground, pxm, cx } = this.geo;
    const g = this.kid.clear();
    const m = (v: number) => v * pxm;

    // Kick pose weight: quick up, then back down.
    let pose = { a: 0, b: 0 };
    let w = 0;
    if (f.kick && !f.dropped) {
      const age = f.kick.age;
      w = age < 70 ? age / 70 : Math.max(0, 1 - (age - 70) / 230);
      pose = POSES[f.kick.kind];
    }
    const bob = f.ballH === null ? Math.sin(this.clock / 400) * m(0.006) : 0;
    const hip = { x: cx, y: ground - m(HIP_M) + bob };

    // Shadow under the kid.
    g.ellipse(cx, ground + 2, m(0.2), m(0.035)).fill({ color: 0x000000, alpha: 0.28 });

    const tex = this.kidTex;
    this.kidArt.visible = !!tex;
    if (tex) {
      // Picture kid: standing pose, with the kick pose faded in over it as the
      // leg comes up (the front kick and knee share a frame, the heel has its
      // own), and the stumble once the ball is down.
      const posed = f.dropped ? tex[3] : f.kick?.kind === "heel" ? tex[2] : tex[1];
      const amount = f.dropped ? 1 : w;
      const height = m(1.3);
      for (const sp of [this.kidBase, this.kidPose]) sp.scale.set(height / tex[0].height);
      this.kidBase.texture = tex[0];
      this.kidPose.texture = posed;
      this.kidBase.alpha = Math.max(0, 1 - amount * 1.6);
      this.kidPose.alpha = amount;
      this.kidArt.position.set(cx - m(0.05), ground + 2 + bob);
      return;
    }

    const leg = (a: number, b: number, color: number, shoe: number) => {
      const knee = { x: hip.x + Math.sin(a) * m(THIGH_M), y: hip.y + Math.cos(a) * m(THIGH_M) };
      const s = a - b;
      const foot = { x: knee.x + Math.sin(s) * m(SHIN_M), y: knee.y + Math.cos(s) * m(SHIN_M) };
      const width = m(0.075);
      g.moveTo(hip.x, hip.y)
        .lineTo(knee.x, knee.y)
        .stroke({ color: L.shorts, width: width * 1.25, cap: "round" });
      g.moveTo(knee.x, knee.y).lineTo(foot.x, foot.y).stroke({ color, width, cap: "round" });
      // Shoe points along the foot direction, turned forward.
      const fx = Math.cos(s) * m(0.09);
      const fy = -Math.sin(s) * m(0.09);
      g.moveTo(foot.x, foot.y)
        .lineTo(foot.x + fx, foot.y + fy)
        .stroke({ color: shoe, width: width * 0.95, cap: "round" });
    };

    // Standing leg behind, kicking leg in front.
    leg(-0.06, 0, mix(L.skin, 0x000000, 0.12), mix(L.shoe, 0x000000, 0.2));
    leg(pose.a * w + 0.05 * (1 - w), pose.b * w, L.skin, L.shoe);

    // Body.
    const lean = f.kick?.kind === "heel" ? -0.08 * w : 0.06 * w;
    const neck = { x: hip.x + Math.sin(lean) * m(0.36), y: hip.y - m(0.36) };
    g.moveTo(hip.x, hip.y + m(0.02))
      .lineTo(neck.x, neck.y)
      .stroke({ color: L.shirt, width: m(0.17), cap: "round" });
    // Arms out for balance, swinging with the kick.
    const swing = 0.6 + 0.6 * w;
    const sh = { x: neck.x, y: neck.y + m(0.05) };
    const arm = (dir: number) => {
      const ang = dir * swing;
      const elbow = { x: sh.x + Math.sin(ang) * m(0.17), y: sh.y + Math.cos(ang) * m(0.17) };
      const hand = {
        x: elbow.x + Math.sin(ang * 1.4) * m(0.16),
        y: elbow.y + Math.cos(ang * 0.6) * m(0.16),
      };
      g.moveTo(sh.x, sh.y)
        .lineTo(elbow.x, elbow.y)
        .stroke({ color: mix(L.shirt, 0x000000, 0.1), width: m(0.06), cap: "round" });
      g.moveTo(elbow.x, elbow.y)
        .lineTo(hand.x, hand.y)
        .stroke({ color: L.skin, width: m(0.05), cap: "round" });
    };
    if (f.ballH === null) {
      // Holding the ball out in front.
      g.moveTo(sh.x, sh.y)
        .lineTo(sh.x + m(0.2), sh.y + m(0.12))
        .stroke({ color: L.skin, width: m(0.05), cap: "round" });
      arm(-1);
    } else {
      arm(1);
      arm(-1);
    }

    // Head, looking at the ball.
    const head = { x: neck.x + m(0.02), y: neck.y - m(0.12) };
    g.circle(head.x, head.y, m(0.105)).fill(L.skin);
    const hr = m(0.108);
    g.moveTo(head.x + Math.cos(Math.PI * 0.95) * hr, head.y + Math.sin(Math.PI * 0.95) * hr)
      .arc(head.x, head.y, hr, Math.PI * 0.95, Math.PI * 2.1)
      .closePath()
      .fill(L.hair);
    g.circle(head.x + m(0.055), head.y - m(0.005), m(0.013)).fill(0x1a120c);
    g.moveTo(head.x + m(0.04), head.y + m(0.05))
      .lineTo(head.x + m(0.075), head.y + m(0.045))
      .stroke({ color: mix(L.skin, 0x000000, 0.4), width: 1.5 });
  }
}
