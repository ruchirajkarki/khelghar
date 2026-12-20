/**
 * The village field, drawn with PixiJS: the dulo (hole) at the bottom, the
 * field fanning out up to the hills, fielders standing in their spots, and
 * the biyo flying about. Colours come from the theme via look.ts.
 *
 * The page tells it what stands where (setState), hands it each turn's
 * events to animate (play), and hears back taps on the field (onPick) and
 * moments worth a sound (onCue).
 */

import {
  DEPTHS,
  LANES,
  type Lane,
  MID_MAX,
  NEAR_MAX,
  type PlayEvent,
  splitZone,
  ZONES,
  type Zone,
} from "@khelghar/dandi-biyo";
import type { Theme } from "@khelghar/themes";
import { Application, Container, Graphics, Text, type Texture } from "pixi.js";
import { lightAndVignette } from "@/lib/art";
import { artSprite } from "@/lib/art/actor";
import { loadArtAnims } from "@/lib/art/images";
import { type FieldLook, fieldLook, mix } from "./look";

/** How far up the field we draw, in dandi lengths. Further shots pin to the top. */
const VIS = 42;
/** Where a fielder stands in each depth band. */
const DEPTH_AT = { near: 4, mid: 10.5, far: 20 } as const;
const DEPTH_RANGE = { near: [0, NEAR_MAX], mid: [NEAR_MAX, MID_MAX], far: [MID_MAX, VIS] } as const;

export type Cue = "flick" | "whack" | "pop" | "catch" | "out" | "land";

export interface FieldState {
  fielders: { seat: number; label: string; zone: Zone | null; ready: boolean; mine: boolean }[];
  striker: { seat: number; label: string };
  ball: { dist: number; lane: Lane };
  /** You're fielding and can pick a spot. */
  pickable: boolean;
  /** Your current spot. */
  myZone: Zone | null;
}

const laneNum = (l: Lane) => LANES.indexOf(l) - 1;

interface Step {
  from: { lane: number; d: number };
  to: { lane: number; d: number };
  height: number;
  dur: number;
  start?: () => void;
  end?: () => void;
}

export class FieldView {
  private app = new Application();
  private sky = new Graphics();
  private ground = new Graphics();
  private zones = new Container();
  private marks = new Container();
  private people = new Container();
  /** Batter pictures (lib/art/images.ts): ready, lift, swing, cheer. */
  private batter: Texture[] | null = null;
  private ball = new Graphics();
  private shadow = new Graphics();
  private popups = new Container();
  private ready = false;
  private destroyed = false;
  private look: FieldLook;
  private geo = { w: 0, h: 0, cx: 0, top: 0, base: 0, half: 0 };
  private state: FieldState | null = null;
  private queue: Step[] = [];
  private step: { s: Step; t: number } | null = null;
  /** Where the biyo is drawn now. */
  private pos = { lane: 0, d: 0, height: 0 };
  private spin = 0;

  onPick: (z: Zone) => void = () => {};
  onCue: (c: Cue) => void = () => {};

  constructor(private theme: Theme) {
    this.look = fieldLook(theme);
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
    this.app.stage.addChild(
      this.sky,
      this.ground,
      this.zones,
      this.marks,
      this.shadow,
      this.people,
      this.ball,
      this.popups,
    );
    this.app.renderer.on("resize", () => this.layout());
    this.app.ticker.add((tk) => this.tick(tk.deltaMS));
    this.ready = true;
    this.layout();
    void loadArtAnims("dandi-biyo", ["batter"] as const).then((a) => {
      if (this.destroyed || !a.batter || a.batter.length < 4) return;
      this.batter = a.batter;
      this.drawPeople();
    });
  }

  destroy() {
    this.destroyed = true;
    if (this.ready) this.app.destroy(true, { children: true });
  }

  setTheme(theme: Theme) {
    this.theme = theme;
    this.look = fieldLook(theme);
    if (this.ready) this.layout();
  }

  setState(s: FieldState) {
    this.state = s;
    if (!this.busy) this.pos = { lane: laneNum(s.ball.lane), d: s.ball.dist, height: 0 };
    if (this.ready) {
      this.drawZones();
      this.drawPeople();
    }
  }

  get busy() {
    return this.step !== null || this.queue.length > 0;
  }

  /** Animate a turn's new events. name(seat) gives a player's name. */
  play(events: PlayEvent[], name: (seat: number) => string) {
    let lane = this.busy ? (this.queue.at(-1)?.to.lane ?? this.pos.lane) : this.pos.lane;
    for (const e of events) {
      if (e.kind === "launch") {
        const to = laneNum(e.lane);
        this.queue.push({
          from: { lane: 0, d: 0 },
          to: { lane: to, d: e.dist },
          height: 150,
          dur: 1000,
          start: () => this.onCue("flick"),
          end: () => {
            if (e.caughtBy !== null) {
              this.onCue("catch");
              this.say(`Caught by ${name(e.caughtBy)}!`, "bad");
            } else {
              this.onCue("land");
              this.say(`${e.dist.toFixed(1)} dandi`, "info");
            }
          },
        });
        lane = to;
      } else if (e.kind === "throw") {
        const to = lane * 0.6;
        this.queue.push({
          from: { lane, d: e.from },
          to: { lane: to, d: e.landed },
          height: 70,
          dur: 800,
          start: () => this.say(`${name(e.by)} throws back`, "info"),
          end: () => {
            if (e.out) {
              this.onCue("out");
              this.say("Out at the dulo!", "bad");
            } else if (!e.knocked) {
              this.onCue("land");
            }
          },
        });
        if (e.knocked) {
          this.queue.push({
            from: { lane: to, d: e.landed },
            to: { lane: to, d: e.rest },
            height: 40,
            dur: 450,
            start: () => {
              this.onCue("whack");
              this.say("Knocked away!", "good");
            },
          });
        }
        lane = to;
      } else if (e.kind === "strike") {
        const to = laneNum(e.lane);
        this.queue.push({
          from: { lane, d: e.from },
          to: { lane, d: e.from },
          height: 30,
          dur: 320,
          start: () => this.onCue("pop"),
          end: () => {
            if (!e.hits.length) this.say("Missed!", "bad");
          },
        });
        const weights = [1, 0.65, 0.45].slice(0, e.hits.length);
        const sum = weights.reduce((a, b) => a + b, 0) || 1;
        let d = e.from;
        let l = lane;
        e.hits.forEach((q, i) => {
          const nd = d + ((e.dist - e.from) * weights[i]!) / sum;
          const nl = l + (to - l) * (i === e.hits.length - 1 ? 1 : 0.6);
          const last = i === e.hits.length - 1;
          this.queue.push({
            from: { lane: l, d },
            to: { lane: nl, d: nd },
            height: last ? 120 : 45,
            dur: last ? 900 : 420,
            start: () => {
              this.onCue("whack");
              this.say(q === "perfect" ? "Perfect!" : q === "good" ? "Good hit" : "Hit", "good");
            },
            end: last
              ? () => {
                  if (e.caughtBy !== null) {
                    this.onCue("catch");
                    this.say(`Caught by ${name(e.caughtBy)}!`, "bad");
                  } else this.onCue("land");
                }
              : undefined,
          });
          d = nd;
          l = nl;
        });
        lane = e.hits.length ? to : lane;
      } else if (e.kind === "score") {
        this.queue.push({
          from: { lane, d: e.dist },
          to: { lane, d: e.dist },
          height: 0,
          dur: 300,
          end: () => {
            if (!e.out) this.say(e.points ? `+${e.points}` : "0", e.points ? "good" : "bad");
          },
        });
      }
    }
  }

  // ---- geometry ----

  private f(d: number) {
    const t = Math.min(1.08, Math.max(0, d / VIS));
    const a = 1.7;
    return (t * (1 + a)) / (1 + a * t);
  }

  private at(lane: number, d: number) {
    const { cx, top, base, half } = this.geo;
    const f = this.f(d);
    const y = base - (base - top) * f;
    const h = half * (1 - 0.62 * f);
    const fan = Math.min(1, (d + 0.6) / 5);
    return { x: cx + lane * ((h * 2) / 3) * fan, y, s: 1 - 0.55 * f };
  }

  private layout() {
    const { width: w, height: h } = this.app.screen;
    this.geo = { w, h, cx: w / 2, top: h * 0.3, base: h * 0.9, half: Math.min(w * 0.46, h * 0.8) };
    this.drawSky();
    this.drawGround();
    this.drawZones();
    this.drawPeople();
  }

  private drawSky() {
    const { w, top } = this.geo;
    const L = this.look;
    const g = this.sky.clear();
    const bands = 24;
    for (let i = 0; i < bands; i++)
      g.rect(0, (i * top) / bands, w, top / bands + 1).fill(
        mix(L.skyTop, L.skyBottom, i / (bands - 1)),
      );
    // Summer sun.
    g.circle(w * 0.82, top * 0.32, Math.max(12, top * 0.12)).fill({ color: L.hay, alpha: 0.85 });
    // Far hills and the near ridge with terraces.
    const hill = (yBase: number, amp: number, seed: number, color: number) => {
      g.moveTo(0, yBase);
      for (let x = 0; x <= w; x += w / 24)
        g.lineTo(
          x,
          yBase -
            amp * (0.5 + 0.5 * Math.sin(x / (w / 5) + seed)) -
            amp * 0.3 * Math.sin(x / (w / 13) + seed * 2),
        );
      g.lineTo(w, top + 2)
        .lineTo(0, top + 2)
        .closePath()
        .fill(color);
    };
    hill(top * 0.85, top * 0.45, 1.3, L.hillFar);
    hill(top + 1, top * 0.22, 4.1, L.hillNear);
    for (let i = 1; i <= 3; i++) {
      g.moveTo(0, top - i * top * 0.05)
        .lineTo(w, top - i * top * 0.05 - top * 0.02)
        .stroke({ width: 1, color: L.grassDark, alpha: 0.35 });
    }
  }

  private drawGround() {
    const { w, h, top } = this.geo;
    const L = this.look;
    const g = this.ground.clear();
    g.rect(0, top, w, h - top).fill(L.grass);
    // Broad stripes of lighter and darker grass, wider towards the front.
    for (let i = 0; i < 8; i++) {
      const y0 = top + (h - top) * (i / 8) ** 1.3;
      const y1 = top + (h - top) * ((i + 1) / 8) ** 1.3;
      if (i % 2 === 0) g.rect(0, y0, w, y1 - y0).fill({ color: L.grassDark, alpha: 0.12 });
    }
    // The playing fan: trodden, a little muddier.
    const edge: { x: number; y: number }[] = [];
    for (let d = 0; d <= VIS; d += 1.5) edge.push(this.at(-1.5, d));
    for (let d = VIS; d >= 0; d -= 1.5) edge.push(this.at(1.5, d));
    g.poly(edge.flatMap((p) => [p.x, p.y])).fill({ color: mix(L.grass, L.mud, 0.35), alpha: 1 });
    // Grass tufts.
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 70; i++) {
      const x = rnd() * w;
      const y = top + 6 + rnd() * (h - top - 6);
      const s = 2 + ((y - top) / (h - top)) * 4;
      g.moveTo(x - s, y)
        .lineTo(x, y - s * 1.6)
        .lineTo(x + s, y)
        .stroke({ width: 1.2, color: L.grassDark, alpha: 0.7 });
    }
    // A house with a tin roof, a haystack and trees at the edge of the field.
    const hx = w * 0.1,
      hy = top + 4;
    const hw = Math.max(36, w * 0.08);
    g.rect(hx, hy - hw * 0.55, hw, hw * 0.55).fill(L.house);
    g.poly([
      hx - hw * 0.1,
      hy - hw * 0.55,
      hx + hw * 0.5,
      hy - hw * 0.95,
      hx + hw * 1.1,
      hy - hw * 0.55,
    ]).fill(L.roof);
    g.rect(hx + hw * 0.4, hy - hw * 0.3, hw * 0.2, hw * 0.3).fill(L.shadow);
    const sx = w * 0.88,
      sy = top + 10;
    g.ellipse(sx, sy - hw * 0.35, hw * 0.35, hw * 0.4).fill(L.hay);
    g.rect(sx - 1.5, sy - hw * 0.95, 3, hw * 0.3).fill(L.dandi);
    for (const [tx, ts] of [
      [w * 0.26, 0.6],
      [w * 0.7, 0.8],
      [w * 0.95, 0.5],
    ] as const) {
      g.rect(tx - 2, top - hw * 0.1 * ts, 4, hw * 0.4 * ts).fill(L.dandi);
      g.ellipse(tx + hw * 0.1 * ts, top + 2, hw * 0.3 * ts, hw * 0.06 * ts).fill({
        color: L.shadow,
        alpha: 0.35,
      });
      g.circle(tx, top - hw * 0.35 * ts, hw * 0.35 * ts).fill(L.tree);
      g.circle(tx - hw * 0.1 * ts, top - hw * 0.45 * ts, hw * 0.18 * ts).fill({
        color: 0xffffff,
        alpha: 0.1,
      });
    }
    lightAndVignette(g, { x: 0, y: top, w, h: h - top }, 0, { light: 0, shade: 0.22 });
    // Distance marks every 5 dandi.
    this.marks.removeChildren().forEach((c) => c.destroy());
    const lines = new Graphics();
    this.marks.addChild(lines);
    for (let d = 5; d <= VIS; d += 5) {
      const a = this.at(-1.5, d),
        b = this.at(1.5, d);
      lines
        .moveTo(a.x, a.y)
        .lineTo(b.x, b.y)
        .stroke({ width: d % 10 === 0 ? 1.5 : 1, color: L.line, alpha: d % 10 === 0 ? 0.5 : 0.25 });
      if (d % 10 === 0) {
        const t = new Text({
          text: `${d}`,
          style: { fontFamily: this.theme.fonts.body, fontSize: 11 * b.s + 3, fill: L.text },
        });
        t.alpha = 0.7;
        t.anchor.set(0, 0.5);
        t.position.set(b.x + 6, b.y);
        this.marks.addChild(t);
      }
    }
    for (const l of [-0.5, 0.5]) {
      const a = this.at(l, 1.5),
        b = this.at(l, VIS);
      lines.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: 1, color: L.line, alpha: 0.3 });
    }
    // The dulo with the biyo across it.
    const hole = this.at(0, 0);
    lines.ellipse(hole.x, hole.y, 16, 6).fill(L.hole);
    lines.ellipse(hole.x, hole.y - 1, 12, 4).fill({ color: L.shadow, alpha: 0.6 });
  }

  private zonePoly(z: Zone) {
    const { lane, depth } = splitZone(z);
    const c = laneNum(lane);
    const [d0, d1] = DEPTH_RANGE[depth];
    const pts: number[] = [];
    const steps = 4;
    for (let i = 0; i <= steps; i++) {
      const p = this.at(c - 0.5, d0 + ((d1 - d0) * i) / steps);
      pts.push(p.x, p.y);
    }
    for (let i = steps; i >= 0; i--) {
      const p = this.at(c + 0.5, d0 + ((d1 - d0) * i) / steps);
      pts.push(p.x, p.y);
    }
    return pts;
  }

  private drawZones() {
    if (!this.ready) return;
    this.zones.removeChildren().forEach((c) => c.destroy());
    const s = this.state;
    if (!s?.pickable && !s?.myZone) return;
    const L = this.look;
    for (const z of ZONES) {
      const g = new Graphics();
      const pts = this.zonePoly(z);
      const mine = s.myZone === z;
      g.poly(pts).fill({
        color: mine ? L.mine : L.pick,
        alpha: mine ? 0.28 : s.pickable ? 0.08 : 0,
      });
      if (s.pickable) g.poly(pts).stroke({ width: 1, color: L.pick, alpha: 0.35 });
      if (s.pickable) {
        g.eventMode = "static";
        g.cursor = "pointer";
        g.on("pointertap", () => this.onPick(z));
      }
      this.zones.addChild(g);
    }
  }

  private drawPeople() {
    if (!this.ready) return;
    this.people.removeChildren().forEach((c) => c.destroy());
    const s = this.state;
    if (!s) return;
    const L = this.look;
    const unplaced = s.fielders.filter((f) => !f.zone);
    s.fielders.forEach((f) => {
      let p;
      if (f.zone) {
        const { lane, depth } = splitZone(f.zone);
        const same = s.fielders.filter((o) => o.zone === f.zone);
        const k = same.indexOf(f) - (same.length - 1) / 2;
        p = this.at(laneNum(lane) + k * 0.22, DEPTH_AT[depth]);
      } else {
        // Hidden or not chosen yet: waiting at the side of the field.
        const k = unplaced.indexOf(f);
        p = this.at(-1.75 + (k % 2) * 3.5, 6 + Math.floor(k / 2) * 6);
      }
      this.token(p, f.label, L.seats[f.seat % 4]!, f.mine, f.zone ? 1 : 0.55, !f.zone && f.ready);
    });
    // The striker stands at the dulo, or by the biyo for the strike.
    const at = this.busy ? { lane: 0, d: 0 } : { lane: laneNum(s.ball.lane), d: s.ball.dist };
    const sp = this.at(at.lane, at.d);
    this.striker(sp.x - 14 * sp.s, sp.y, sp.s, L.seats[s.striker.seat % 4]!);
    void DEPTHS;
  }

  private token(
    p: { x: number; y: number; s: number },
    label: string,
    color: number,
    mine: boolean,
    alpha: number,
    tick: boolean,
  ) {
    const L = this.look;
    const r = Math.max(9, 17 * p.s);
    const g = new Graphics();
    g.ellipse(p.x, p.y + r * 0.9, r * 0.9, r * 0.3).fill({ color: L.shadow, alpha: 0.25 });
    g.circle(p.x, p.y, r).fill({ color, alpha });
    g.circle(p.x, p.y, r).stroke({
      width: mine ? 3 : 1.5,
      color: mine ? L.text : mix(color, L.shadow, 0.4),
      alpha,
    });
    this.people.addChild(g);
    const t = new Text({
      text: tick ? "✓" : label.slice(0, 1).toUpperCase(),
      style: {
        fontFamily: this.theme.fonts.heading,
        fontSize: r * 1.05,
        fontWeight: "700",
        fill: luminanceText(color),
      },
    });
    t.anchor.set(0.5);
    t.position.set(p.x, p.y);
    t.alpha = alpha;
    this.people.addChild(t);
  }

  private striker(x: number, y: number, s: number, color: number) {
    const L = this.look;
    const k = Math.max(0.55, s) * 1.3;
    if (this.batter) {
      // Batter picture: ready crouch at rest, the swing while a strike plays,
      // with the striker's seat colour as a small tag at their feet.
      const g = new Graphics();
      g.ellipse(x, y + 2, 14 * k, 4.5 * k).fill({ color: L.shadow, alpha: 0.25 });
      g.circle(x - 13 * k, y + 1, 3.5 * k)
        .fill(color)
        .stroke({ width: 1, color: L.shadow });
      this.people.addChild(g);
      const b = artSprite(this.batter[this.busy ? 2 : 0], 52 * k);
      b.position.set(x, y + 3);
      this.people.addChild(b);
      return;
    }
    const g = new Graphics();
    g.ellipse(x, y + 2, 12 * k, 4 * k).fill({ color: L.shadow, alpha: 0.25 });
    g.moveTo(x, y)
      .lineTo(x - 5 * k, y - 16 * k)
      .stroke({ width: 3 * k, color: L.shadow });
    g.moveTo(x, y)
      .lineTo(x + 5 * k, y - 16 * k)
      .stroke({ width: 3 * k, color: L.shadow });
    g.roundRect(x - 6 * k, y - 32 * k, 12 * k, 17 * k, 4 * k).fill(color);
    g.circle(x, y - 37 * k, 5.5 * k).fill(L.shadow);
    // The dandi, held low.
    g.moveTo(x + 4 * k, y - 22 * k)
      .lineTo(x + 22 * k, y - 2 * k)
      .stroke({ width: 3 * k, color: L.dandi, cap: "round" });
    this.people.addChild(g);
  }

  // ---- animation ----

  private say(text: string, tone: "good" | "bad" | "info") {
    if (!this.ready) return;
    const L = this.look;
    const color = tone === "good" ? L.hay : tone === "bad" ? 0xff8a7a : L.text;
    const t = new Text({
      text,
      style: {
        fontFamily: this.theme.fonts.heading,
        fontSize: Math.max(16, this.geo.h * 0.05),
        fontWeight: "700",
        fill: color,
        stroke: { color: 0x000000, width: 4 },
      },
    });
    t.anchor.set(0.5);
    t.position.set(this.geo.w / 2, this.geo.h * 0.12);
    (t as Text & { age?: number }).age = 0;
    this.popups.removeChildren().forEach((c) => c.destroy());
    this.popups.addChild(t);
  }

  private tick(dt: number) {
    if (!this.step && this.queue.length) {
      const s = this.queue.shift()!;
      this.step = { s, t: 0 };
      s.start?.();
      this.drawPeople();
    }
    if (this.step) {
      const st = this.step;
      st.t += dt;
      const p = Math.min(1, st.t / st.s.dur);
      const e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
      this.pos = {
        lane: st.s.from.lane + (st.s.to.lane - st.s.from.lane) * e,
        d: st.s.from.d + (st.s.to.d - st.s.from.d) * e,
        height: Math.sin(Math.PI * p) * st.s.height,
      };
      this.spin += dt * 0.02 * (st.s.height > 0 ? 1 : 0);
      if (p >= 1) {
        this.step = null;
        st.s.end?.();
        if (!this.queue.length) {
          if (this.state)
            this.pos = { lane: laneNum(this.state.ball.lane), d: this.state.ball.dist, height: 0 };
          this.drawPeople();
        }
      }
    }
    this.drawBall();
    for (const c of this.popups.children) {
      const t = c as Text & { age?: number };
      t.age = (t.age ?? 0) + dt;
      t.alpha = Math.max(0, 1 - Math.max(0, t.age - 900) / 600);
      t.y -= dt * 0.012;
    }
  }

  private drawBall() {
    if (!this.ready) return;
    const L = this.look;
    const p = this.at(this.pos.lane, this.pos.d);
    const k = Math.max(0.5, p.s);
    const sh = this.shadow.clear();
    const lift = this.pos.height * k;
    sh.ellipse(p.x, p.y, 9 * k * (1 - Math.min(0.5, lift / 300)), 3 * k).fill({
      color: L.shadow,
      alpha: 0.3,
    });
    const g = this.ball.clear();
    const len = 13 * k,
      wid = 4 * k;
    const a = this.pos.height > 0 ? this.spin : 0.15;
    const dx = Math.cos(a) * len,
      dy = Math.sin(a) * len * 0.5;
    const y = p.y - 2 - lift;
    // A peg sharpened at both ends.
    g.poly([
      p.x - dx,
      y - dy,
      p.x - dx * 0.6 - dy * 0.3,
      y - dy * 0.6 - wid,
      p.x + dx * 0.6 - dy * 0.3,
      y + dy * 0.6 - wid,
      p.x + dx,
      y + dy,
      p.x + dx * 0.6 + dy * 0.3,
      y + dy * 0.6 + wid * 0.6,
      p.x - dx * 0.6 + dy * 0.3,
      y - dy * 0.6 + wid * 0.6,
    ])
      .fill(L.biyo)
      .stroke({ width: 1, color: L.dandi });
  }
}

function luminanceText(c: number) {
  const r = (c >> 16) & 255,
    g = (c >> 8) & 255,
    b = c & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 140 ? 0x1a1410 : 0xfaf5ec;
}
