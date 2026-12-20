/**
 * PixiJS drawing of the mountain: a side view of Everest with the South Col
 * route, camps, hard sections (unfixed or roped), the death zone line, the
 * team climbing, and the day's weather. It knows nothing about rules: the
 * React component tells it what to show. Every colour comes from the theme
 * (via look.ts).
 */

import { DEATH_ZONE_FROM, ROUTE, type Role, SUMMIT, type Weather } from "@khelghar/everest";
import type { Theme } from "@khelghar/themes";
import { Application, Container, Graphics, Text, type Texture } from "pixi.js";
import { rng } from "@/lib/art";
import { ArtActor } from "@/lib/art/actor";
import { loadArtAnims } from "@/lib/art/images";
import { type EverestLook, everestLook, mix } from "./look";

export interface MountainState {
  position: number;
  fixed: boolean[];
  weather: Weather;
  /** Climbers on the mountain, and those who turned back. */
  climbers: { role: Role; active: boolean }[];
  /** Pulse the next stop (planning). */
  showNext: boolean;
}

interface Flake {
  x: number;
  y: number;
  speed: number;
  size: number;
  len: number;
}

const MIN_ALT = 5150;
const MAX_ALT = ROUTE[SUMMIT].altitude;
const MOVE_MS = 1100;

export class MountainView {
  private app = new Application();
  private back = new Graphics();
  private routeLayer = new Graphics();
  private labels = new Container();
  private pulse = new Graphics();
  private team = new Graphics();
  /** Climber pictures (lib/art/images.ts): idle, climbing, reaching, slipping. */
  private climberFrames: Texture[] | null = null;
  private actorLayer = new Container();
  private actors: ArtActor[] = [];
  private weatherLayer = new Graphics();
  private look: EverestLook;
  private width = 0;
  private height = 0;
  private points: { x: number; y: number }[] = [];
  private state: MountainState | null = null;
  /** Where the team is drawn (a float index along the route). */
  private shownPos = 0;
  private move: { from: number; to: number; start: number } | null = null;
  private flakes: Flake[] = [];
  private time = 0;
  private ready = false;
  private destroyed = false;

  constructor(private theme: Theme) {
    this.look = everestLook(theme);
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
    this.app.stage.addChild(
      this.back,
      this.routeLayer,
      this.labels,
      this.pulse,
      this.team,
      this.actorLayer,
      this.weatherLayer,
    );
    this.app.renderer.on("resize", () => this.layout());
    this.app.ticker.add(this.tick);
    this.ready = true;
    this.layout();
    void loadArtAnims("everest", ["climber"] as const).then((a) => {
      if (!this.destroyed) this.climberFrames = a.climber;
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
    this.look = everestLook(theme);
    if (this.ready) this.layout();
  }

  show(state: MountainState) {
    const prev = this.state;
    this.state = state;
    if (!prev || state.position < prev.position) {
      this.shownPos = state.position;
      this.move = null;
    } else if (state.position !== prev.position) {
      this.move = { from: this.shownPos, to: state.position, start: performance.now() };
    }
    if (!prev || prev.weather !== state.weather) this.seedWeather();
    if (this.ready) this.drawRoute();
  }

  // ---- layout and static drawing ------------------------------------------

  private layout() {
    if (!this.ready) return;
    // Screen size in CSS pixels (renderer.width already is, so dividing by
    // the resolution again drew the mountain at half size on phones).
    this.width = this.app.screen.width;
    this.height = this.app.screen.height;
    const { width: W, height: H } = this;
    const left = W * 0.08;
    const right = W * 0.86;
    const top = H * 0.1;
    const bottom = H * 0.9;
    // Spread stops along x, a little denser low down where the walk is flat.
    this.points = ROUTE.map((s, i) => {
      const t = i / SUMMIT;
      const x = left + (right - left) * (0.15 * t + 0.85 * t ** 0.92);
      const y = bottom - ((s.altitude - MIN_ALT) / (MAX_ALT - MIN_ALT)) * (bottom - top);
      return { x, y };
    });
    this.drawBack();
    this.drawRoute();
    this.seedWeather();
  }

  private drawBack() {
    const g = this.back.clear();
    const L = this.look;
    const { width: W, height: H } = this;
    // Sky in soft bands.
    const bands = 40;
    for (let i = 0; i < bands; i++) {
      g.rect(0, (H / bands) * i, W, H / bands + 1).fill(
        mix(L.skyTop, L.skyBottom, i / (bands - 1)),
      );
    }
    // Far peaks (Lhotse and Nuptse stand-ins), soft and dark.
    // Two ranges behind: the farthest pale and hazy with snow on the tops.
    const farthest = mix(L.rockDark, L.skyBottom, 0.75);
    const farPts = [
      0,
      H * 0.5,
      W * 0.1,
      H * 0.42,
      W * 0.2,
      H * 0.47,
      W * 0.31,
      H * 0.36,
      W * 0.43,
      H * 0.46,
      W * 0.55,
      H * 0.3,
      W * 0.66,
      H * 0.4,
      W * 0.78,
      H * 0.34,
      W * 0.9,
      H * 0.44,
      W,
      H * 0.38,
    ];
    g.poly([0, H, ...farPts, W, H]).fill(farthest);
    for (let i = 2; i < farPts.length - 2; i += 2) {
      const x = farPts[i],
        y = farPts[i + 1];
      if (y < farPts[i - 1] && y < farPts[i + 3]) {
        const d = H * 0.035;
        g.poly([
          x,
          y,
          x + d * 1.1,
          y + d,
          x + d * 0.3,
          y + d * 0.75,
          x - d * 0.3,
          y + d * 1.05,
          x - d,
          y + d,
        ]).fill({ color: L.snow, alpha: 0.55 });
      }
    }
    const far = mix(L.rockDark, L.skyBottom, 0.55);
    g.poly([
      0,
      H,
      0,
      H * 0.62,
      W * 0.14,
      H * 0.5,
      W * 0.24,
      H * 0.58,
      W * 0.38,
      H * 0.44,
      W * 0.5,
      H * 0.56,
      W * 0.62,
      H * 0.38,
      W * 0.7,
      H * 0.33,
      W * 0.8,
      H * 0.47,
      W,
      H * 0.4,
      W,
      H,
    ]).fill(far);
    // Haze low in the valleys.
    for (let i = 0; i < 8; i++)
      g.rect(0, H * (0.55 + i * 0.05), W, H).fill({ color: L.skyBottom, alpha: 0.04 });

    // The mountain: a ridge a little above the route, down to the right after the top.
    const p = this.points;
    const ridge: number[] = [0, H * 0.84];
    p.forEach((pt, i) => {
      const lift = 10 + i * 2.2;
      ridge.push(pt.x + (i % 2 ? 6 : -4), pt.y - lift);
    });
    const top = p[SUMMIT];
    ridge.push(top.x + W * 0.06, top.y + H * 0.08, W, top.y + H * 0.2);
    const body = [...ridge, W, H, 0, H];
    g.poly(body).fill(L.rock);
    // Rock faces: darker facets hanging below the ridge, and a few strata.
    const rand = rng(31);
    for (let i = 2; i < ridge.length - 2; i += 2) {
      const ax = ridge[i],
        ay = ridge[i + 1],
        bx = ridge[i + 2],
        by = ridge[i + 3];
      const drop = H * (0.08 + rand() * 0.16);
      g.poly([
        ax,
        ay,
        bx,
        by,
        (ax + bx) / 2 + (rand() - 0.3) * W * 0.03,
        Math.max(ay, by) + drop,
      ]).fill({ color: L.rockDark, alpha: 0.12 + rand() * 0.12 });
    }
    for (let k = 0; k < 7; k++) {
      const i = 2 + 2 * Math.floor(rand() * (ridge.length / 2 - 3));
      const x = ridge[i],
        y = ridge[i + 1] + H * (0.05 + rand() * 0.15);
      g.moveTo(x, y).lineTo(x + W * (0.05 + rand() * 0.08), y + H * (0.02 + rand() * 0.04));
    }
    g.stroke({ width: 1, color: L.rockDark, alpha: 0.35 });
    // Shaded right face.
    g.poly([
      top.x,
      top.y - 12 - SUMMIT * 2.2,
      top.x + W * 0.06,
      top.y + H * 0.08,
      W,
      top.y + H * 0.2,
      W,
      H,
      top.x - W * 0.05,
      H,
    ]).fill({ color: L.rockDark, alpha: 0.55 });

    // Snow from about Camp 2 up, with a ragged lower edge.
    const snowY = p[4].y + 6;
    const snow: number[] = [];
    for (let i = 0; i < ridge.length; i += 2) {
      const x = ridge[i],
        y = ridge[i + 1];
      if (y <= snowY) snow.push(x, y);
    }
    if (snow.length >= 4) {
      const x0 = snow[0],
        x1 = snow[snow.length - 2];
      const jag: number[] = [];
      const steps = 16;
      for (let k = steps; k >= 0; k--) {
        const x = x0 + ((x1 - x0) * k) / steps;
        jag.push(x, snowY + (k % 2 ? 10 : -2) + (k % 3) * 3);
      }
      g.poly([...snow, ...jag]).fill(L.snow);
      // Couloirs: shaded grooves running down the snowfield from the ridge.
      for (let i = 0; i < snow.length - 2; i += 2) {
        const ax = snow[i],
          ay = snow[i + 1],
          bx = snow[i + 2],
          by = snow[i + 3];
        const len = Math.max(8, snowY - Math.max(ay, by));
        g.poly([
          ax,
          ay,
          (ax + bx) / 2,
          (ay + by) / 2,
          ax + (bx - ax) * 0.2,
          Math.max(ay, by) + len * (0.5 + rand() * 0.45),
        ]).fill({
          color: L.snowShade,
          alpha: 0.35,
        });
      }
      // A shaded strip down the right of the snowfield.
      g.poly([
        top.x,
        top.y - 12 - SUMMIT * 2.2,
        top.x + W * 0.06,
        top.y + H * 0.08,
        top.x + W * 0.02,
        snowY,
        top.x - W * 0.03,
        snowY,
      ]).fill({ color: L.snowShade, alpha: 0.6 });
    }
    // The Khumbu Glacier at the foot.
    g.poly([0, H * 0.92, p[0].x, p[0].y + 6, p[3].x, p[3].y + 10, p[4].x, H * 0.98, 0, H]).fill({
      color: L.snowShade,
      alpha: 0.5,
    });
    // Crevasses in the icefall.
    for (let k = 0; k < 6; k++) {
      const t = 0.15 + k * 0.13;
      const x = p[0].x + (p[3].x - p[0].x) * t;
      const y = p[0].y + (p[3].y - p[0].y) * t + 12;
      g.moveTo(x - 10, y + 2)
        .lineTo(x - 2, y - 1)
        .lineTo(x + 8, y + 3);
    }
    g.stroke({ width: 1.2, color: L.rockDark, alpha: 0.45 });
    // The ridge line itself (an open line: closing it drew a stray line across the face).
    g.moveTo(ridge[0], ridge[1]);
    for (let i = 2; i < ridge.length; i += 2) g.lineTo(ridge[i], ridge[i + 1]);
    g.stroke({ width: 2, color: L.ridge, alpha: 0.6, join: "round" });
    // Snow blown off the summit by the jet-stream winds.
    const st = { x: top.x, y: top.y - 12 - SUMMIT * 2.2 };
    for (let k = 0; k < 4; k++) {
      g.ellipse(
        st.x + W * (0.03 + k * 0.025),
        st.y + k * 3,
        W * (0.03 + k * 0.012),
        4 + k * 2,
      ).fill({ color: L.snow, alpha: 0.16 - k * 0.03 });
    }

    // Death zone line.
    const dz = p[DEATH_ZONE_FROM].y - 4;
    for (let x = 0; x < W; x += 14) g.moveTo(x, dz).lineTo(Math.min(W, x + 7), dz);
    g.stroke({ width: 1.5, color: L.deathZone, alpha: 0.7 });

    this.labels.removeChildren().forEach((c) => c.destroy({ children: true }));
    const small = W < 560;
    const fontFamily = this.theme.fonts.body;
    const dzLabel = new Text({
      text: "Death zone · 8,000 m",
      style: { fontFamily, fontSize: small ? 10 : 11, fill: L.deathZone, fontWeight: "600" },
    });
    dzLabel.position.set(6, dz - (small ? 14 : 16));
    this.labels.addChild(dzLabel);
    // Labels sit on small backing pills so the route line can't run through
    // them, and are placed one at a time so no two overlap: the summit and
    // camps first, then the hard sections, then the rest (dropped if no room).
    const placed: { x: number; y: number; w: number; h: number }[] = [
      { x: dzLabel.x - 2, y: dzLabel.y - 1, w: dzLabel.width + 4, h: dzLabel.height + 2 },
    ];
    const hits = (r: { x: number; y: number; w: number; h: number }) =>
      placed.some((q) => r.x < q.x + q.w && r.x + r.w > q.x && r.y < q.y + q.h && r.y + r.h > q.y);
    const rank = (i: number) => (i === SUMMIT ? 0 : ROUTE[i].camp ? 1 : ROUTE[i].hard ? 2 : 3);
    const order = ROUTE.map((_, i) => i).sort((a, b) => rank(a) - rank(b) || a - b);
    const padX = 4;
    const padY = 2;
    for (const i of order) {
      const s = ROUTE[i];
      if (small && !s.camp && i !== SUMMIT && !s.hard) continue;
      const important = i === SUMMIT || s.camp;
      const text = new Text({
        text: small ? shortName(s.name) : `${s.name}\n${s.altitude.toLocaleString("en")} m`,
        style: {
          fontFamily,
          fontSize: small ? 10 : 11,
          fill: important ? L.text : L.textMuted,
          fontWeight: important ? "700" : "400",
          lineHeight: small ? 12 : 13,
          align: "left",
        },
      });
      const pt = p[i];
      const w = text.width + padX * 2;
      const h = text.height + padY * 2;
      const preferLeft = i === SUMMIT || i % 2 === 0;
      const sides = preferLeft ? [-1, 1] : [1, -1];
      let spot: { x: number; y: number } | null = null;
      for (const shift of [0, -1, 1, -2, 2, -3, 3]) {
        for (const side of sides) {
          const x = side < 0 ? pt.x - 12 - w : pt.x + 12;
          const y = pt.y - h / 2 + shift * (h * 0.6);
          const r = { x, y, w, h };
          if (x < 2 || x + w > W - 2 || y < 2 || y + h > H - 2) continue;
          if (!hits(r)) {
            spot = { x, y };
            break;
          }
        }
        if (spot) break;
      }
      if (!spot) {
        if (!important) {
          text.destroy();
          continue;
        }
        // Camps and the summit always show; put them at their first choice.
        spot = {
          x: preferLeft ? Math.max(2, pt.x - 12 - w) : Math.min(W - w - 2, pt.x + 12),
          y: pt.y - h / 2,
        };
      }
      const box = new Container();
      const bg = new Graphics();
      bg.roundRect(0, 0, w, h, 4).fill({ color: L.skyTop, alpha: 0.72 });
      text.position.set(padX, padY);
      box.addChild(bg, text);
      box.position.set(spot.x, spot.y);
      placed.push({ x: spot.x, y: spot.y, w, h });
      this.labels.addChild(box);
    }
  }

  private drawRoute() {
    if (!this.ready || this.points.length === 0) return;
    const g = this.routeLayer.clear();
    const L = this.look;
    const p = this.points;
    const fixed = this.state?.fixed ?? [];
    for (let i = 1; i <= SUMMIT; i++) {
      const a = p[i - 1],
        b = p[i];
      const hard = ROUTE[i].hard;
      if (hard && fixed[i]) {
        g.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: 3.5, color: L.rope });
      } else if (hard) {
        dashed(g, a, b, 5, 4);
        g.stroke({ width: 3, color: L.danger, alpha: 0.9 });
      } else {
        dashed(g, a, b, 2.5, 4);
        g.stroke({ width: 2, color: L.route, alpha: 0.85 });
      }
    }
    ROUTE.forEach((s, i) => {
      const { x, y } = p[i];
      if (i === SUMMIT) {
        // A small string of prayer flags on the top.
        g.moveTo(x, y)
          .lineTo(x, y - 18)
          .stroke({ width: 1.5, color: L.text });
        const flagColors = [L.roles.guide, L.text, L.roles.medic, L.roles.oxygen, L.roles.rope];
        flagColors.forEach((c, k) => g.rect(x + 1 + k * 5, y - 18 + k * 1.2, 4.5, 5).fill(c));
      } else if (s.camp) {
        g.poly([x - 7, y + 4, x, y - 6, x + 7, y + 4])
          .fill(L.tent)
          .stroke({ width: 1, color: L.rockDark });
      } else {
        g.circle(x, y, s.hard ? 3.5 : 2.5).fill(s.hard && !fixed[i] ? L.danger : L.route);
      }
    });
  }

  private seedWeather() {
    const w = this.state?.weather ?? "clear";
    const n = w === "storm" ? 90 : w === "windy" ? 26 : 0;
    this.flakes = Array.from({ length: n }, () => ({
      x: Math.random() * (this.width || 600),
      y: Math.random() * (this.height || 360),
      speed: w === "storm" ? 1.6 + Math.random() * 1.6 : 3 + Math.random() * 3,
      size: w === "storm" ? 1 + Math.random() * 1.6 : 0.8,
      len: w === "storm" ? 0 : 14 + Math.random() * 24,
    }));
  }

  // ---- every frame ----------------------------------------------------------

  private tick = () => {
    if (!this.ready || this.points.length === 0) return;
    const now = performance.now();
    this.time = now;
    if (this.move) {
      const t = Math.min(1, (now - this.move.start) / MOVE_MS);
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      this.shownPos = this.move.from + (this.move.to - this.move.from) * e;
      if (t >= 1) this.move = null;
    }
    this.drawTeam();
    this.drawPulse();
    this.drawWeather();
  };

  private at(pos: number) {
    const i = Math.max(0, Math.min(SUMMIT, Math.floor(pos)));
    const j = Math.min(SUMMIT, i + 1);
    const f = pos - i;
    const a = this.points[i],
      b = this.points[j];
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  }

  private drawTeam() {
    const g = this.team.clear();
    const s = this.state;
    if (!s) return;
    const L = this.look;
    const active = s.climbers.filter((c) => c.active);
    const out = s.climbers.filter((c) => !c.active);
    const here = this.at(this.shownPos);
    const r = this.width < 560 ? 4.5 : 5.5;
    const bob = this.move ? Math.sin(this.time / 90) * 1.2 : 0;
    const frames = this.climberFrames;
    if (frames) {
      // Climber pictures: a roped line that climbs while the team moves, with
      // each climber's role colour as a small tag at their feet.
      while (this.actors.length < active.length) {
        const a = new ArtActor(frames, {
          height: r * 7,
          fps: 5,
          cycle: [1, 2],
          rest: 0,
          bob: 0.02,
        });
        this.actors.push(a);
        this.actorLayer.addChild(a);
      }
      this.actors.forEach((a, k) => (a.visible = k < active.length));
      const pts: { x: number; y: number }[] = [];
      active.forEach((c, k) => {
        const off = (k - (active.length - 1) / 2) * (r * 3.2);
        const x = here.x + off;
        const y = here.y - off * 0.35;
        pts.push({ x, y });
        const a = this.actors[k];
        a.position.set(x, y);
        a.moving = !!this.move;
        g.ellipse(x, y + 1, r * 1.6, r * 0.5).fill({ color: L.rockDark, alpha: 0.35 });
        g.circle(x + r * 1.4, y - r * 0.2, r * 0.55)
          .fill(L.roles[c.role])
          .stroke({ width: 1, color: L.text });
      });
      for (let k = 1; k < pts.length; k++) {
        g.moveTo(pts[k - 1].x, pts[k - 1].y - r * 3.2)
          .lineTo(pts[k].x, pts[k].y - r * 3.2)
          .stroke({ width: 1, color: L.rope, alpha: 0.8 });
      }
    } else
      active.forEach((c, k) => {
        // A little line of climbers on the slope, roped together.
        const off = (k - (active.length - 1) / 2) * (r * 2.3);
        const x = here.x + off;
        const y = here.y - r * 1.8 - off * 0.35 + (k % 2 ? bob : -bob);
        if (k > 0) {
          const prevOff = (k - 1 - (active.length - 1) / 2) * (r * 2.3);
          g.moveTo(here.x + prevOff, here.y - r * 1.8 - prevOff * 0.35)
            .lineTo(x, y)
            .stroke({ width: 1, color: L.rope, alpha: 0.8 });
        }
        g.circle(x, y + 1.5, r + 1.5).fill({ color: L.rockDark, alpha: 0.35 });
        g.circle(x, y, r).fill(L.roles[c.role]).stroke({ width: 1.5, color: L.text });
      });
    // Climbers who turned back wait at Base Camp.
    const base = this.points[0];
    out.forEach((c, k) => {
      const x = base.x + 12 + k * (r * 2.2);
      g.circle(x, base.y + 10, r * 0.8)
        .fill({ color: L.roles[c.role], alpha: 0.45 })
        .stroke({ width: 1, color: L.textMuted, alpha: 0.6 });
    });
  }

  private drawPulse() {
    const g = this.pulse.clear();
    const s = this.state;
    if (!s || !s.showNext || this.move || s.position >= SUMMIT) return;
    const n = this.points[s.position + 1];
    const t = (Math.sin(this.time / 380) + 1) / 2;
    g.circle(n.x, n.y, 7 + t * 5).stroke({
      width: 2,
      color: this.look.rope,
      alpha: 0.35 + 0.4 * (1 - t),
    });
  }

  private drawWeather() {
    const g = this.weatherLayer.clear();
    const w = this.state?.weather ?? "clear";
    const tint = this.look.weatherTint[w];
    if (tint.alpha > 0)
      g.rect(0, 0, this.width, this.height).fill({ color: tint.color, alpha: tint.alpha });
    const snow = this.look.snow;
    for (const f of this.flakes) {
      if (w === "storm") {
        f.x -= f.speed * 0.9;
        f.y += f.speed;
        g.circle(f.x, f.y, f.size).fill({ color: snow, alpha: 0.85 });
      } else {
        f.x -= f.speed;
        g.moveTo(f.x, f.y)
          .lineTo(f.x + f.len, f.y - f.len * 0.08)
          .stroke({ width: 1, color: snow, alpha: 0.35 });
      }
      if (f.x < -40) f.x = this.width + Math.random() * 30;
      if (f.y > this.height + 5) {
        f.y = -5;
        f.x = Math.random() * (this.width + 60);
      }
    }
  }
}

function dashed(
  g: Graphics,
  a: { x: number; y: number },
  b: { x: number; y: number },
  dash: number,
  gap: number,
) {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / len,
    uy = (b.y - a.y) / len;
  for (let d = 0; d < len; d += dash + gap) {
    const e = Math.min(len, d + dash);
    g.moveTo(a.x + ux * d, a.y + uy * d).lineTo(a.x + ux * e, a.y + uy * e);
  }
}

function shortName(name: string) {
  return name
    .replace("South Col (Camp 4)", "South Col")
    .replace("Yellow Band and Geneva Spur", "Yellow Band")
    .replace("Khumbu Icefall", "Icefall");
}
