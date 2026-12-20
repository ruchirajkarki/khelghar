/**
 * PixiJS drawing of the lukamari courtyard: an old Newari chowk from above,
 * with tiled roofs, the pagoda on its stepped plinth, the sunken water
 * spout, alleys, and every prop (decoys and disguised players alike).
 *
 * It knows nothing about the rules or the network: the React component
 * tells it what to show with update(), and hears taps through onTap.
 * Every colour comes from the theme (via look.ts).
 */

import {
  BLOCKS,
  type Block,
  type FoundView,
  type Kind,
  type PropView,
  type ResultView,
  type Rustle,
  SPOTS,
  WORLD,
} from "@khelghar/lukamari";
import type { Theme } from "@khelghar/themes";
import { Application, Container, Graphics, Text, type Texture } from "pixi.js";
import { lightAndVignette, luma } from "@/lib/art";
import { artSprite } from "@/lib/art/actor";
import { loadArtSet } from "@/lib/art/images";
import { type LkLook, lkLook, mix } from "./look";
import { drawProp } from "./props-art";

export type Mode = "watch" | "pick" | "seek";

export interface Scene {
  props: PropView[];
  finds: FoundView[];
  misses: number[];
  rustles: Rustle[];
  /** Table clock minus this browser's clock. */
  clockOffset: number;
  mySeat: number | null;
  names: string[];
  mode: Mode;
  /** Free places to choose from when hiding or sneaking. */
  pickable: number[];
  /** My chosen place (while hiding, it is mine to change). */
  mySpot: number | null;
  reveal: ResultView | null;
}

interface PropSprite {
  spot: number;
  root: Container;
  art: Graphics;
  kind: Kind;
  born: number;
  wiggle: number;
  dim: boolean;
}

const TAP_RADIUS = 62;
/** Props are drawn about 50 units across; shown a little bigger so they read on a phone. */
const PROP_SCALE = 1.3;

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const easeOutBack = (t: number) => {
  const c1 = 1.6;
  const c3 = c1 + 1;
  return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
};

export class CourtyardView {
  private app = new Application();
  private world = new Container();
  private ground = new Graphics();
  private marks = new Graphics();
  private propLayer = new Container();
  private overlay = new Graphics();
  private labels = new Container();
  private hover = new Graphics();
  private dust = new Graphics();
  /** Found players as kid pictures (lib/art/images.ts), boys and girls by seat. */
  private findLayer = new Container();
  private kidArt: Texture[] | null = null;
  private sprites = new Map<number, PropSprite>();
  private ghosts: { root: Container; at: number }[] = [];
  private puffs: { x: number; y: number; at: number }[] = [];
  private seenRustles = new Set<string>();
  private look: LkLook;
  private scene: Scene | null = null;
  private scale = 1;
  private hoverSpot: number | null = null;
  private ready = false;
  private destroyed = false;

  constructor(
    private theme: Theme,
    private onTap: (spot: number) => void,
  ) {
    this.look = lkLook(theme);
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
    this.world.addChild(
      this.ground,
      this.marks,
      this.dust,
      this.propLayer,
      this.findLayer,
      this.overlay,
      this.hover,
      this.labels,
    );
    this.app.stage.addChild(this.world);
    this.app.stage.eventMode = "static";
    this.app.stage.on("pointertap", (e) => {
      const spot = this.spotAt(e.global.x, e.global.y);
      if (spot !== null) this.onTap(spot);
    });
    this.app.stage.on("pointermove", (e) => {
      const spot = e.pointerType === "mouse" ? this.spotAt(e.global.x, e.global.y) : null;
      if (spot !== this.hoverSpot) {
        this.hoverSpot = spot;
        this.drawHover();
      }
    });
    this.app.renderer.on("resize", () => this.layout());
    this.app.ticker.add(this.tick);
    this.ready = true;
    this.drawGround();
    this.layout();
    void loadArtSet("lukamari", ["boy-peek", "girl-peek", "boy-stand", "girl-stand"] as const).then(
      (a) => {
        if (this.destroyed || !a["boy-peek"] || !a["girl-peek"]) return;
        this.kidArt = [a["boy-peek"], a["girl-peek"]];
        if (this.scene) this.update(this.scene);
      },
    );
    if (this.scene) this.update(this.scene);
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
    this.look = lkLook(theme);
    if (!this.ready) return;
    this.drawGround();
    for (const s of this.sprites.values()) this.paint(s);
    if (this.scene) this.update(this.scene);
  }

  // ---- what to show ----------------------------------------------------

  update(scene: Scene) {
    const first = this.scene === null || this.sprites.size === 0;
    this.scene = scene;
    if (!this.ready) return;
    const now = performance.now();
    const visible = new Map(scene.props.map((p) => [p.spot, p]));

    // Props that went away (found, or a hider sneaked off) leave a puff of dust.
    for (const [spot, s] of this.sprites) {
      const p = visible.get(spot);
      if (p && p.kind === s.kind) continue;
      this.propLayer.removeChild(s.root);
      if (!p) {
        this.ghosts.push({ root: s.root, at: now });
        this.propLayer.addChild(s.root);
        this.puffs.push({ x: SPOTS[spot].x, y: SPOTS[spot].y, at: now });
      } else {
        s.root.destroy({ children: true });
      }
      this.sprites.delete(spot);
    }
    // New props pop in (a hider arriving), unless this is the first look.
    const misses = new Set(scene.misses);
    for (const p of scene.props) {
      let s = this.sprites.get(p.spot);
      if (!s) {
        const root = new Container();
        const art = new Graphics();
        root.addChild(art);
        root.position.set(SPOTS[p.spot].x, SPOTS[p.spot].y);
        s = {
          spot: p.spot,
          root,
          art,
          kind: p.kind,
          born: first ? 0 : now,
          wiggle: -1e9,
          dim: false,
        };
        this.paint(s);
        this.sprites.set(p.spot, s);
        if (!first) this.puffs.push({ x: SPOTS[p.spot].x, y: SPOTS[p.spot].y, at: now });
      }
      s.dim = misses.has(p.spot);
    }
    // Keep painter's order: things further south are drawn on top.
    const order = [...this.sprites.entries()].sort((a, b) => SPOTS[a[0]].y - SPOTS[b[0]].y);
    this.propLayer.removeChildren();
    for (const [, s] of order) this.propLayer.addChild(s.root);
    for (const g of this.ghosts) this.propLayer.addChild(g.root);

    // Twitches.
    for (const r of scene.rustles) {
      const key = `${r.spot}@${r.at}`;
      if (this.seenRustles.has(key)) continue;
      this.seenRustles.add(key);
      const s = this.sprites.get(r.spot);
      if (s) s.wiggle = now;
    }
    if (this.seenRustles.size > 400) this.seenRustles = new Set([...this.seenRustles].slice(-100));

    this.drawMarks();
    this.drawLabels();
    this.drawHover();
  }

  // ---- input -------------------------------------------------------------

  private worldPoint(x: number, y: number) {
    return { x: (x - this.world.x) / this.scale, y: (y - this.world.y) / this.scale };
  }

  private candidates(): number[] {
    const sc = this.scene;
    if (!sc) return [];
    if (sc.mode === "seek") return sc.props.map((p) => p.spot);
    if (sc.mode === "pick") return [...sc.pickable, ...(sc.mySpot !== null ? [sc.mySpot] : [])];
    return [];
  }

  private spotAt(x: number, y: number): number | null {
    const p = this.worldPoint(x, y);
    let best: number | null = null;
    let bestD = TAP_RADIUS;
    for (const id of this.candidates()) {
      const d = Math.hypot(SPOTS[id].x - p.x, SPOTS[id].y - p.y);
      if (d < bestD) {
        bestD = d;
        best = id;
      }
    }
    return best;
  }

  // ---- layout and animation ----------------------------------------------

  private layout() {
    if (!this.ready) return;
    const { width, height } = this.app.screen;
    this.scale = Math.min(width / WORLD.width, height / WORLD.height);
    this.world.scale.set(this.scale);
    this.world.position.set(
      (width - WORLD.width * this.scale) / 2,
      (height - WORLD.height * this.scale) / 2,
    );
    this.drawLabels();
  }

  private tick = () => {
    const now = performance.now();
    for (const s of this.sprites.values()) {
      const age = now - s.born;
      const pop = age < 380 ? easeOutBack(Math.max(0, age) / 380) : 1;
      const w = (now - s.wiggle) / 650;
      const wiggling = w >= 0 && w < 1;
      s.root.rotation = wiggling ? Math.sin(w * 28) * 0.16 * (1 - w) : 0;
      s.root.scale.set(pop * (wiggling ? 1 + 0.08 * Math.sin(w * 20) * (1 - w) : 1), pop);
      s.root.alpha = s.dim ? 0.5 : 1;
    }
    this.ghosts = this.ghosts.filter((g) => {
      const t = (now - g.at) / 300;
      if (t >= 1) {
        g.root.destroy({ children: true });
        return false;
      }
      g.root.scale.set(1 - t);
      g.root.alpha = 1 - t;
      return true;
    });
    this.puffs = this.puffs.filter((p) => now - p.at < 600);
    this.dust.clear();
    for (const p of this.puffs) {
      const t = (now - p.at) / 600;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        this.dust
          .circle(p.x + Math.cos(a) * 30 * t, p.y + 14 + Math.sin(a) * 12 * t, 7 * (1 - t) + 2)
          .fill({ color: this.look.whitewash, alpha: 0.45 * (1 - t) });
      }
    }
    // The ring round my own hiding place breathes gently.
    if (this.overlay.visible) this.overlay.alpha = 0.75 + 0.25 * Math.sin(now / 300);
  };

  private paint(s: PropSprite) {
    s.art.clear();
    drawProp(s.art, s.kind, this.look);
    // Mirror some props so the courtyard doesn't look stamped.
    s.art.scale.set(s.spot % 3 === 0 ? -PROP_SCALE : PROP_SCALE, PROP_SCALE);
  }

  // ---- marks, labels, hover ------------------------------------------------

  private drawMarks() {
    const sc = this.scene!;
    const L = this.look;
    const g = this.marks;
    g.clear();
    // Free places to hide or sneak to.
    if (sc.mode === "pick") {
      for (const id of sc.pickable) {
        const { x, y } = SPOTS[id];
        g.circle(x, y + 4, 16).fill({ color: L.free, alpha: 0.16 });
        g.circle(x, y + 4, 16).stroke({ width: 2.5, color: L.free, alpha: 0.55 });
      }
    }
    // Wrong guesses: a small cross by the prop.
    for (const id of sc.misses) {
      const { x, y } = SPOTS[id];
      const cx = x + 22,
        cy = y - 22;
      g.moveTo(cx - 7, cy - 7)
        .lineTo(cx + 7, cy + 7)
        .stroke({ width: 4, color: L.miss, cap: "round" });
      g.moveTo(cx + 7, cy - 7)
        .lineTo(cx - 7, cy + 7)
        .stroke({ width: 4, color: L.miss, cap: "round" });
    }
    // Found players: a kid peeking out where they were, or a token.
    for (const c of this.findLayer.removeChildren()) c.destroy();
    for (const f of sc.finds) {
      if (this.kidArt) {
        const { x, y } = SPOTS[f.spot];
        g.ellipse(x, y + 22, 22, 7).fill({ color: L.shadow.color, alpha: L.shadow.alpha * 0.6 });
        g.ellipse(x, y + 22, 26, 9).stroke({ width: 3, color: L.found });
        const kid = artSprite(this.kidArt[f.seat % 2], 74);
        kid.position.set(x, y + 24);
        this.findLayer.addChild(kid);
        continue;
      }
      const { x, y } = SPOTS[f.spot];
      g.circle(x + 2, y + 6, 26).fill({ color: L.shadow.color, alpha: L.shadow.alpha * 0.5 });
      g.circle(x, y, 25).fill(L.textBg);
      g.circle(x, y, 25).stroke({ width: 4, color: L.found });
    }
    // Rings: me, my friends (hiders' side only), and everyone at the reveal.
    const o = this.overlay;
    o.clear();
    const ring = (spot: number, color: number, r = 33, w = 4) =>
      o.circle(SPOTS[spot].x, SPOTS[spot].y, r).stroke({ width: w, color, alpha: 0.95 });
    for (const p of sc.props) {
      if (p.who === undefined) continue;
      ring(
        p.spot,
        p.who === sc.mySeat ? L.mine : L.ally,
        p.who === sc.mySeat ? 34 : 31,
        p.who === sc.mySeat ? 4.5 : 3,
      );
    }
    if (sc.mode === "pick" && sc.mySpot !== null && !sc.props.some((p) => p.spot === sc.mySpot))
      ring(sc.mySpot, L.mine, 34, 4.5);
    o.visible = true;
  }

  private drawLabels() {
    const sc = this.scene;
    for (const c of this.labels.removeChildren()) c.destroy();
    if (!sc || !this.ready) return;
    const L = this.look;
    const res = Math.max(1, this.scale * Math.min(window.devicePixelRatio || 1, 2) * 1.6);
    const label = (text: string, spot: number, dy: number, color: number, bold = true) => {
      const t = new Text({
        text,
        style: {
          fontFamily: this.theme.fonts.body,
          fontSize: Math.max(24, 13 / this.scale),
          fontWeight: bold ? "700" : "500",
          fill: color,
          stroke: { color: L.textBg, width: Math.max(6, 4 / this.scale) },
        },
        resolution: res,
      });
      t.anchor.set(0.5, 0);
      t.position.set(SPOTS[spot].x, SPOTS[spot].y + dy);
      this.labels.addChild(t);
    };
    const name = (seat: number) => (seat === sc.mySeat ? "You" : (sc.names[seat] ?? "?"));
    for (const f of sc.finds) {
      if (this.kidArt) {
        label(name(f.seat), f.spot, 30, L.found);
        continue;
      }
      const t = new Text({
        text: name(f.seat).slice(0, 1).toUpperCase(),
        style: {
          fontFamily: this.theme.fonts.heading,
          fontSize: 28,
          fontWeight: "700",
          fill: L.text,
        },
        resolution: res,
      });
      t.anchor.set(0.5);
      t.position.set(SPOTS[f.spot].x, SPOTS[f.spot].y);
      this.labels.addChild(t);
      label(name(f.seat), f.spot, 28, L.found);
    }
    for (const p of sc.props) {
      if (p.who !== undefined)
        label(name(p.who), p.spot, 30, p.who === sc.mySeat ? L.mine : L.ally);
    }
    if (sc.mode === "pick" && sc.mySpot !== null && !sc.props.some((p) => p.spot === sc.mySpot)) {
      label("You", sc.mySpot, 30, L.mine);
    }
  }

  private drawHover() {
    const g = this.hover;
    g.clear();
    if (this.hoverSpot === null || !this.scene) return;
    const { x, y } = SPOTS[this.hoverSpot];
    const color = this.scene.mode === "seek" ? this.look.miss : this.look.mine;
    g.circle(x, y, 36).stroke({ width: 3, color, alpha: 0.8 });
    this.app.canvas.style.cursor = "pointer";
  }

  // ---- the courtyard itself --------------------------------------------------

  private drawGround() {
    const g = this.ground;
    const L = this.look;
    g.clear();
    this.paving(g, L);
    for (const b of BLOCKS) if (b.kind === "alley") this.alley(g, L, b);
    for (const b of BLOCKS) if (b.kind === "hiti") this.hiti(g, L, b);
    for (const b of BLOCKS) if (b.kind === "house") this.houseShadow(g, L, b);
    for (const b of BLOCKS) if (b.kind === "house") this.house(g, L, b);
    for (const b of BLOCKS) if (b.kind === "chaitya") this.chaitya(g, L, b);
    const plinth = BLOCKS.find((b) => b.kind === "plinth");
    const temple = BLOCKS.find((b) => b.kind === "temple");
    if (plinth && temple) this.temple(g, L, plinth, temple);
    // Afternoon light on the open courtyard and darker corners.
    for (let i = 1; i <= 6; i++) {
      g.ellipse(
        WORLD.width * 0.48,
        WORLD.height * 0.46,
        WORLD.width * 0.07 * i,
        WORLD.height * 0.07 * i,
      ).fill({ color: 0xfff1d0, alpha: 0.012 });
    }
    lightAndVignette(g, { x: 0, y: 0, w: WORLD.width, h: WORLD.height }, 0, {
      light: 0,
      shade: 0.22,
    });
  }

  private paving(g: Graphics, L: LkLook) {
    const r = seeded(7);
    g.rect(0, 0, WORLD.width, WORLD.height).fill(L.paving);
    // On dark themes the speckle colours are bright, so keep the stone calm
    // (faint slabs, few speckles pulled towards the paving) and let the players
    // stand out.
    const dark = luma(L.paving) < 0.3;
    const tone = (c: number) => (dark ? mix(c, L.paving, 0.7) : c);
    // Stone slabs in running rows, each a slightly different shade.
    const slab = 62;
    for (let row = 0; row * 40 < WORLD.height; row++) {
      const y = row * 40;
      const off = (row % 2) * (slab / 2);
      for (let x = -off; x < WORLD.width; x += slab) {
        const c = tone(L.pavingSpeckles[Math.floor(r() * L.pavingSpeckles.length)]);
        g.rect(x + 1.5, y + 1.5, slab - 3, 37).fill({
          color: c,
          alpha: dark ? 0.25 + r() * 0.15 : 0.35 + r() * 0.3,
        });
      }
      g.moveTo(0, y)
        .lineTo(WORLD.width, y)
        .stroke({ width: 2, color: L.pavingJoint, alpha: dark ? 0.35 : 0.6 });
    }
    const speckles = dark ? 160 : 700;
    for (let i = 0; i < speckles; i++) {
      const c = tone(L.pavingSpeckles[Math.floor(r() * L.pavingSpeckles.length)]);
      g.circle(r() * WORLD.width, r() * WORLD.height, 1 + r() * 2).fill({
        color: c,
        alpha: dark ? 0.3 : 0.6,
      });
    }
  }

  private alley(g: Graphics, L: LkLook, b: Block) {
    g.rect(b.x, b.y, b.w, b.h).fill({ color: L.pavingJoint, alpha: 0.55 });
    // Herringbone bricks down the alley.
    const r = seeded(b.x + b.y);
    const vertical = b.h > b.w;
    for (let i = 0; i < 260; i++) {
      const x = b.x + 6 + r() * (b.w - 12);
      const y = b.y + 6 + r() * (b.h - 12);
      const d = (Math.floor((vertical ? y : x) / 12) % 2 === 0 ? 1 : -1) * 7;
      g.moveTo(x - 7, y - d)
        .lineTo(x + 7, y + d)
        .stroke({ width: 2, color: L.brick, alpha: 0.35 });
    }
  }

  private houseShadow(g: Graphics, L: LkLook, b: Block) {
    // Soft shadow: darkest against the wall, fading out over the stones.
    const steps = 4;
    for (let k = 1; k <= steps; k++) {
      const d = 12 + (k - 1) * 9;
      const s = { color: L.shadow.color, alpha: ((L.shadow.alpha * 0.45) / steps) * 1.4 };
      for (const f of b.faces ?? []) {
        if (f === "s") g.rect(b.x, b.y + b.h, b.w, d).fill(s);
        if (f === "n") g.rect(b.x, b.y - d, b.w, d).fill(s);
        if (f === "e") g.rect(b.x + b.w, b.y, d, b.h).fill(s);
        if (f === "w") g.rect(b.x - d, b.y, d, b.h).fill(s);
      }
    }
  }

  private house(g: Graphics, L: LkLook, b: Block) {
    const r = seeded(b.x * 7 + b.y);
    g.rect(b.x, b.y, b.w, b.h).fill(L.roof);
    // Clay tiles in rows running along the ridge, light near the ridge.
    const along = b.ridge === "h";
    const rows = Math.floor((along ? b.h : b.w) / 15);
    for (let i = 0; i < rows; i++) {
      const p = i * 15;
      const tint = mix(L.roofLight, L.roofShade, Math.abs(i / rows - 0.5) * 2);
      if (along) g.rect(b.x, b.y + p, b.w, 15).fill({ color: tint, alpha: 0.45 });
      else g.rect(b.x + p, b.y, 15, b.h).fill({ color: tint, alpha: 0.45 });
      const len = along ? b.w : b.h;
      for (let k = (i % 2) * 11; k < len; k += 22) {
        if (along) g.moveTo(b.x + k, b.y + p).lineTo(b.x + k, b.y + p + 15);
        else g.moveTo(b.x + p, b.y + k).lineTo(b.x + p + 15, b.y + k);
        g.stroke({ width: 1.5, color: L.roofShade, alpha: 0.7 });
      }
      if (along) g.moveTo(b.x, b.y + p).lineTo(b.x + b.w, b.y + p);
      else g.moveTo(b.x + p, b.y).lineTo(b.x + p, b.y + b.h);
      g.stroke({ width: 2, color: L.roofShade, alpha: 0.8 });
    }
    // A few tiles patched or mossy.
    for (let i = 0; i < Math.floor((b.w * b.h) / 6000); i++) {
      g.rect(b.x + r() * (b.w - 20), b.y + r() * (b.h - 14), 20, 14).fill({
        color: L.roofShade,
        alpha: 0.35,
      });
    }
    // Ridge cap along the middle.
    if (along) g.rect(b.x, b.y + b.h / 2 - 5, b.w, 10).fill(L.roofShade);
    else g.rect(b.x + b.w / 2 - 5, b.y, 10, b.h).fill(L.roofShade);
    // Wooden eaves and a strip of brick wall where the house meets the courtyard.
    for (const f of b.faces ?? []) {
      const e = 9;
      if (f === "s") g.rect(b.x, b.y + b.h - e, b.w, e).fill(L.wood);
      if (f === "n") g.rect(b.x, b.y, b.w, e).fill(L.wood);
      if (f === "e") g.rect(b.x + b.w - e, b.y, e, b.h).fill(L.wood);
      if (f === "w") g.rect(b.x, b.y, e, b.h).fill(L.wood);
      // Carved roof struts (tunal) peeking out under the eaves.
      const n = Math.floor((f === "s" || f === "n" ? b.w : b.h) / 46);
      for (let i = 1; i < n; i++) {
        const t = (i / n) * (f === "s" || f === "n" ? b.w : b.h);
        if (f === "s") g.rect(b.x + t - 3, b.y + b.h, 6, 8).fill(L.woodLight);
        if (f === "n") g.rect(b.x + t - 3, b.y - 8, 6, 8).fill(L.woodLight);
        if (f === "e") g.rect(b.x + b.w, b.y + t - 3, 8, 6).fill(L.woodLight);
        if (f === "w") g.rect(b.x - 8, b.y + t - 3, 8, 6).fill(L.woodLight);
      }
    }
  }

  private hiti(g: Graphics, L: LkLook, b: Block) {
    // A sunken stone water spout: steps down to a pool, a carved spout on the north wall.
    const steps = 4;
    for (let i = 0; i < steps; i++) {
      const inset = i * 12;
      const c = mix(L.stone, L.stoneShade, i / steps);
      g.rect(b.x + inset, b.y + inset, b.w - inset * 2, b.h - inset * 2).fill(c);
      g.rect(b.x + inset, b.y + inset, b.w - inset * 2, b.h - inset * 2).stroke({
        width: 2,
        color: L.stoneShade,
        alpha: 0.8,
      });
    }
    const px = b.x + 52,
      py = b.y + 58,
      pw = b.w - 104,
      ph = b.h - 96;
    g.rect(px, py, pw, ph).fill(L.water);
    for (let i = 0; i < 5; i++) {
      const cy = py + 10 + i * (ph / 5);
      g.moveTo(px + 8, cy)
        .quadraticCurveTo(px + pw / 2, cy - 5, px + pw - 8, cy)
        .stroke({
          width: 1.5,
          color: L.waterLight,
          alpha: 0.5,
        });
    }
    // The spout and its stream.
    const sx = b.x + b.w / 2;
    g.poly([sx - 12, py - 22, sx + 12, py - 22, sx + 6, py - 4, sx - 6, py - 4]).fill(L.gold);
    g.circle(sx, py - 26, 7).fill(L.gold);
    g.moveTo(sx, py - 4)
      .lineTo(sx, py + 14)
      .stroke({ width: 3, color: L.waterLight, alpha: 0.9 });
    g.circle(sx, py + 16, 6).stroke({ width: 1.5, color: L.waterLight, alpha: 0.7 });
  }

  private chaitya(g: Graphics, L: LkLook, b: Block) {
    const cx = b.x + b.w / 2,
      cy = b.y + b.h / 2;
    g.ellipse(cx + 4, cy + 10, b.w * 0.6, b.h * 0.35).fill({
      color: L.shadow.color,
      alpha: L.shadow.alpha * 0.5,
    });
    g.rect(b.x, b.y, b.w, b.h).fill(L.stone);
    g.rect(b.x, b.y, b.w, b.h).stroke({ width: 2, color: L.stoneShade });
    g.circle(cx, cy, b.w * 0.36).fill(L.whitewash);
    g.circle(cx, cy, b.w * 0.36).stroke({ width: 1.5, color: L.stoneShade, alpha: 0.6 });
    g.rect(cx - 7, cy - 7, 14, 14).fill(L.gold);
    g.circle(cx, cy, 4).fill(mix(L.gold, L.ink, 0.3));
  }

  private temple(g: Graphics, L: LkLook, p: Block, t: Block) {
    // Plinth: three stone steps, lit from the top left.
    for (let i = 0; i < 3; i++) {
      const inset = i * 14;
      const x = p.x + inset,
        y = p.y + inset,
        w = p.w - inset * 2,
        h = p.h - inset * 2;
      g.rect(x, y, w, h).fill(mix(L.stone, L.stoneShade, i * 0.18));
      g.moveTo(x, y + h)
        .lineTo(x, y)
        .lineTo(x + w, y)
        .stroke({ width: 3, color: mix(L.stone, L.whitewash, 0.4) });
      g.moveTo(x + w, y)
        .lineTo(x + w, y + h)
        .lineTo(x, y + h)
        .stroke({ width: 3, color: L.stoneShade });
    }
    // Stairs up the south and north faces.
    for (let k = 0; k < 4; k++) {
      g.rect(p.x + p.w / 2 - 34, p.y + p.h - 12 - k * 11, 68, 9).fill(
        mix(L.stone, L.stoneShade, k * 0.15),
      );
      g.rect(p.x + p.w / 2 - 34, p.y + 3 + k * 11, 68, 9).fill(
        mix(L.stone, L.stoneShade, k * 0.15),
      );
    }
    // Two stone lions guarding the south stair.
    for (const dx of [-46, 46]) {
      const x = p.x + p.w / 2 + dx,
        y = p.y + p.h - 24;
      g.rect(x - 9, y - 6, 18, 18).fill(L.stoneShade);
      g.circle(x, y - 6, 8).fill(L.stone);
    }
    // Temple shadow, then three tiers of roof seen from above.
    g.rect(t.x + 10, t.y + 14, t.w, t.h).fill({
      color: L.shadow.color,
      alpha: L.shadow.alpha * 0.6,
    });
    const cx = t.x + t.w / 2,
      cy = t.y + t.h / 2;
    const tiers = [t.w / 2 + 16, t.w / 2 - 14, t.w / 2 - 40];
    tiers.forEach((half, i) => {
      const base = i % 2 === 0 ? L.roofShade : L.roof;
      // Four hipped faces: each a trapezoid shaded by the light from the top left.
      const inner = half - 22;
      const faces: [number[], number][] = [
        [
          [
            cx - half,
            cy - half,
            cx + half,
            cy - half,
            cx + inner,
            cy - inner,
            cx - inner,
            cy - inner,
          ],
          0.15,
        ],
        [
          [
            cx - half,
            cy - half,
            cx - inner,
            cy - inner,
            cx - inner,
            cy + inner,
            cx - half,
            cy + half,
          ],
          0.05,
        ],
        [
          [
            cx + half,
            cy - half,
            cx + half,
            cy + half,
            cx + inner,
            cy + inner,
            cx + inner,
            cy - inner,
          ],
          -0.2,
        ],
        [
          [
            cx - half,
            cy + half,
            cx - inner,
            cy + inner,
            cx + inner,
            cy + inner,
            cx + half,
            cy + half,
          ],
          -0.3,
        ],
      ];
      for (const [pts, light] of faces) {
        g.poly(pts).fill(light > 0 ? mix(base, L.roofLight, light * 3) : mix(base, L.ink, -light));
      }
      // Gilded edge, hip ridges.
      g.rect(cx - half, cy - half, half * 2, half * 2).stroke({
        width: 2.5,
        color: L.gold,
        alpha: 0.85,
      });
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        g.moveTo(cx + sx * half, cy + sy * half)
          .lineTo(cx + sx * inner, cy + sy * inner)
          .stroke({
            width: 2,
            color: L.roofShade,
          });
      }
      // Little bells hang at the corners of each tier.
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        g.circle(cx + sx * (half + 4), cy + sy * (half + 4), 3.5).fill(L.gold);
      }
    });
    // The gilded finial (gajur).
    g.circle(cx, cy, 16).fill(mix(L.gold, L.ink, 0.25));
    g.circle(cx, cy, 11).fill(L.gold);
    g.circle(cx - 3, cy - 3, 4).fill(mix(L.gold, L.whitewash, 0.5));
  }
}
