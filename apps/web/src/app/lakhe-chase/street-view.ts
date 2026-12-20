/**
 * PixiJS drawing of the Lakhe chase streets, seen from above: brick lanes,
 * stone courtyards, tiled Newari roofs, a pagoda on its plinth, rest houses
 * (pati), stone water spouts (hiti), small stupas (chaitya) and festival
 * bunting. On top: the sweets, the runners, catch bursts, and arrows to
 * anyone off the screen.
 *
 * It knows nothing about the rules or the network. Each frame it asks the
 * Motion for poses. Every colour comes from the theme (via look.ts).
 */

import {
  blocksOf,
  type Grid,
  getGrid,
  type MapId,
  type Snapshot,
  TILE,
  tileCol,
  tileRow,
} from "@khelghar/lakhe-chase";
import type { Theme } from "@khelghar/themes";
import { Application, Container, Graphics, Text, type Texture } from "pixi.js";
import { lightAndVignette } from "@/lib/art";
import type { ArtActor } from "@/lib/art/actor";
import { loadArtAnims } from "@/lib/art/images";
import { type Figure, makeKid, makeLakhe, makePictureRunner, makeSweet } from "./art";
import { type LcLook, lcLook, mix } from "./look";
import type { Motion } from "./motion";

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

interface RunnerSprite {
  seat: number;
  /** What the figure was drawn as: "kid", "masked" or "lakhe". */
  kind: string;
  fig: Figure;
  label: Text;
  walk: number;
  /** Set when the runner is a picture (lib/art/images.ts). */
  actor?: ArtActor;
}

interface Burst {
  x: number;
  y: number;
  at: number;
  kind: "catch" | "sweet";
  g: Graphics;
}

export class StreetView {
  private app = new Application();
  private world = new Container();
  private ground = new Graphics();
  private bunting = new Graphics();
  private sweetLayer = new Container();
  private runnerLayer = new Container();
  private fxLayer = new Container();
  private labelLayer = new Container();
  private screenUi = new Graphics();
  private look: LcLook;
  private grid: Grid | null = null;
  private runners = new Map<number, RunnerSprite>();
  /** Kid and Lakhe run cycles from the picture atlas, once loaded. */
  private runArt: { kid: Texture[]; lakhe: Texture[] } | null = null;
  private sweets = new Map<number, Container>();
  private bursts: Burst[] = [];
  private names: string[] = [];
  private cam = { x: 0, y: 0, scale: 1 };
  private ready = false;
  private destroyed = false;
  private unsub: (() => void) | null = null;

  constructor(
    private theme: Theme,
    private motion: Motion,
  ) {
    this.look = lcLook(theme);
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
    this.app.canvas.style.touchAction = "none";
    this.world.addChild(
      this.ground,
      this.sweetLayer,
      this.runnerLayer,
      this.bunting,
      this.fxLayer,
      this.labelLayer,
    );
    this.app.stage.addChild(this.world, this.vignette, this.screenUi);
    this.ready = true;
    void loadArtAnims("lakhe-chase", ["kid", "lakhe"] as const).then((a) => {
      if (this.destroyed || !a.kid || !a.lakhe) return;
      this.runArt = { kid: a.kid, lakhe: a.lakhe };
      // Redraw every runner as a picture on the next frame.
      for (const r of this.runners.values()) r.kind = "";
    });
    this.unsub = this.motion.onSnap((s) => this.onSnap(s));
    this.app.ticker.add(() => this.frame());
    if (this.grid) this.drawGround();
  }

  destroy() {
    this.destroyed = true;
    this.unsub?.();
    if (this.ready) this.app.destroy(true, { children: true });
  }

  setTheme(theme: Theme) {
    this.theme = theme;
    this.look = lcLook(theme);
    for (const r of this.runners.values()) r.fig.root.destroy({ children: true });
    this.runners.clear();
    for (const s of this.sweets.values()) s.destroy({ children: true });
    this.sweets.clear();
    for (const l of this.labelLayer.removeChildren()) l.destroy();
    if (this.grid && this.ready) this.drawGround();
  }

  setMap(id: MapId) {
    if (this.grid?.id === id) return;
    this.grid = getGrid(id);
    if (this.ready) this.drawGround();
  }

  setNames(names: string[]) {
    this.names = names;
    for (const r of this.runners.values()) r.label.text = names[r.seat] ?? "";
  }

  // ---- the ground (drawn once per map and theme) ------------------------

  private drawGround() {
    const g = this.ground;
    const grid = this.grid!;
    const L = this.look;
    g.clear();
    this.bunting.clear();
    const rnd = seeded(grid.cols * 131 + grid.rows);
    const at = (c: number, r: number) =>
      c < 0 || r < 0 || c >= grid.cols || r >= grid.rows ? "#" : grid.cells[r * grid.cols + c]!;
    const floorOf = (c: number, r: number) => {
      const ch = at(c, r);
      if (ch !== "L") return ch;
      return [at(c - 1, r), at(c + 1, r), at(c, r - 1), at(c, r + 1)].includes(",") ? "," : ".";
    };

    // Floors.
    for (let r = 0; r < grid.rows; r++) {
      for (let c = 0; c < grid.cols; c++) {
        const x = c * TILE,
          y = r * TILE;
        const ch = floorOf(c, r);
        if (ch === ".") {
          g.rect(x, y, TILE, TILE).fill(L.brick);
          // Bricks in running rows.
          for (let row = 0; row < 4; row++) {
            const by = y + row * 8;
            g.moveTo(x, by)
              .lineTo(x + TILE, by)
              .stroke({ width: 1, color: L.brickJoint, alpha: 0.55 });
            const off = (row + r) % 2 ? 0 : 8;
            for (let bx = x + off; bx < x + TILE; bx += 16) {
              g.moveTo(bx, by)
                .lineTo(bx, by + 8)
                .stroke({ width: 1, color: L.brickJoint, alpha: 0.55 });
            }
          }
          if (rnd() < 0.25)
            g.rect(x + rnd() * 24, y + rnd() * 24, 7, 3).fill({ color: L.brickJoint, alpha: 0.25 });
        } else if (ch === ",") {
          g.rect(x, y, TILE, TILE).fill(L.stone);
          g.rect(x, y, TILE, TILE).stroke({ width: 1, color: L.stoneJoint, alpha: 0.6 });
          g.moveTo(x + 16, y)
            .lineTo(x + 16, y + TILE)
            .stroke({ width: 0.8, color: L.stoneJoint, alpha: 0.35 });
          for (let i = 0; i < 3; i++) {
            const col = L.stoneSpeckles[Math.floor(rnd() * L.stoneSpeckles.length)] ?? L.stoneJoint;
            g.circle(x + rnd() * TILE, y + rnd() * TILE, 0.8 + rnd()).fill({
              color: col,
              alpha: 0.5,
            });
          }
        } else if (ch === "a") {
          g.rect(x, y, TILE, TILE).fill(mix(L.wall, L.ink, 0.45));
          g.rect(x + 4, y + 4, TILE - 8, TILE - 8).fill(mix(L.stone, L.ink, 0.35));
        } else {
          g.rect(x, y, TILE, TILE).fill(L.stone);
        }
      }
    }

    // Shadows cast by the houses onto the street below and to the right.
    for (let r = 0; r < grid.rows; r++) {
      for (let c = 0; c < grid.cols; c++) {
        if (grid.solid[r * grid.cols + c]) continue;
        const x = c * TILE,
          y = r * TILE;
        if (
          at(c, r - 1) !== "." &&
          at(c, r - 1) !== "," &&
          at(c, r - 1) !== "a" &&
          at(c, r - 1) !== "L"
        ) {
          g.rect(x, y, TILE, 7).fill({ color: L.shadow.color, alpha: L.shadow.alpha * 0.55 });
        }
        if (grid.solid[r * grid.cols + c - 1] && c > 0) {
          g.rect(x, y, 5, TILE).fill({ color: L.shadow.color, alpha: L.shadow.alpha * 0.4 });
        }
      }
    }

    // Houses: tiled roofs with eaves.
    for (let r = 0; r < grid.rows; r++) {
      for (let c = 0; c < grid.cols; c++) {
        if (at(c, r) !== "#") continue;
        const x = c * TILE,
          y = r * TILE;
        g.rect(x, y, TILE, TILE).fill(L.roof);
        for (let i = 0; i < 6; i++) {
          g.rect(x, y + i * 5.4, TILE, 2.2).fill({
            color: i % 2 ? L.roofShade : L.roofLight,
            alpha: 0.5,
          });
        }
        if (at(c, r + 1) !== "#") g.rect(x, y + TILE - 4, TILE, 4).fill(L.roofShade);
        if (at(c, r - 1) !== "#") g.rect(x, y, TILE, 2.5).fill(L.roofLight);
        if (at(c - 1, r) !== "#") g.rect(x, y, 2.5, TILE).fill(L.roofShade);
        if (at(c + 1, r) !== "#") g.rect(x + TILE - 2.5, y, 2.5, TILE).fill(L.roofShade);
        // Now and then a carved wooden window peeks out under the eave.
        if (at(c, r + 1) !== "#" && !grid.solid[(r + 1) * grid.cols + c] && rnd() < 0.35) {
          g.rect(x + 9, y + TILE - 7, 14, 6).fill(L.wood);
          for (let k = 0; k < 3; k++) g.rect(x + 11 + k * 4, y + TILE - 6, 2, 4).fill(L.woodLight);
        }
        // Ridge line where a block runs on.
        if (at(c, r - 1) === "#" && at(c, r + 1) === "#" && rnd() < 0.3) {
          g.moveTo(x, y + 16)
            .lineTo(x + TILE, y + 16)
            .stroke({ width: 2, color: L.roofShade });
        }
      }
    }

    // Passages: wooden lintels at both ends.
    grid.cells.forEach((ch, i) => {
      if (ch !== "a") return;
      const x = tileCol(grid, i) * TILE,
        y = tileRow(grid, i) * TILE;
      const c = tileCol(grid, i),
        r = tileRow(grid, i);
      const vertical = at(c, r - 1) !== "#" || at(c, r + 1) !== "#";
      if (vertical) {
        g.rect(x + 2, y, TILE - 4, 4).fill(L.wood);
        g.rect(x + 2, y + TILE - 4, TILE - 4, 4).fill(L.wood);
      } else {
        g.rect(x, y + 2, 4, TILE - 4).fill(L.wood);
        g.rect(x + TILE - 4, y + 2, 4, TILE - 4).fill(L.wood);
      }
    });

    // Temples: a stepped plinth and a three-roofed pagoda.
    for (const b of blocksOf(grid, "T")) {
      const x = b.c * TILE,
        y = b.r * TILE,
        w = b.w * TILE,
        h = b.h * TILE;
      const cx = x + w / 2,
        cy = y + h / 2;
      for (let s = 0; s < 3; s++) {
        const inset = s * Math.min(w, h) * 0.07;
        g.rect(x + inset, y + inset, w - inset * 2, h - inset * 2).fill(
          mix(L.stone, L.ink, 0.08 + s * 0.08),
        );
        g.rect(x + inset, y + inset, w - inset * 2, h - inset * 2).stroke({
          width: 1,
          color: L.stoneJoint,
        });
      }
      const size = Math.min(w, h);
      for (let t = 0; t < 3; t++) {
        const half = size * (0.36 - t * 0.09);
        g.rect(cx - half, cy - half, half * 2, half * 2).fill(t % 2 ? L.roofLight : L.roof);
        g.rect(cx - half, cy - half, half * 2, half * 2).stroke({ width: 2, color: L.gold });
        // Hip lines to the corners.
        for (const [dx, dy] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ] as const) {
          g.moveTo(cx, cy)
            .lineTo(cx + dx * half, cy + dy * half)
            .stroke({ width: 1, color: L.roofShade, alpha: 0.7 });
        }
      }
      g.circle(cx, cy, size * 0.07).fill(L.gold);
      g.circle(cx, cy, size * 0.035).fill(mix(L.gold, L.light, 0.4));
      // Butter lamps on the steps.
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        g.circle(cx + Math.cos(a) * size * 0.45, cy + Math.sin(a) * size * 0.45, 1.6).fill(L.gold);
      }
    }

    // Rest houses, water spouts, stupas.
    grid.cells.forEach((ch, i) => {
      const x = tileCol(grid, i) * TILE,
        y = tileRow(grid, i) * TILE;
      const cx = x + TILE / 2,
        cy = y + TILE / 2;
      if (ch === "P") {
        g.rect(x + 1, y + 1, TILE - 2, TILE - 2).fill(mix(L.stone, L.ink, 0.12));
        g.rect(x + 3, y + 3, TILE - 6, TILE - 6).fill(L.roofLight);
        for (let k = 0; k < 4; k++)
          g.rect(x + 3, y + 5 + k * 6, TILE - 6, 2).fill({ color: L.roofShade, alpha: 0.6 });
        for (const [px, py] of [
          [5, 5],
          [TILE - 5, 5],
          [5, TILE - 5],
          [TILE - 5, TILE - 5],
        ] as const) {
          g.circle(x + px, y + py, 2).fill(L.wood);
        }
      } else if (ch === "H") {
        g.rect(x, y, TILE, TILE).fill(mix(L.stone, L.ink, 0.15));
        g.rect(x + 4, y + 4, TILE - 8, TILE - 8).fill(mix(L.stone, L.ink, 0.3));
        g.circle(cx, cy + 2, 8).fill(L.water);
        g.circle(cx - 2, cy, 3).fill({ color: L.waterLight, alpha: 0.6 });
        g.poly([cx - 3, y + 5, cx + 3, y + 5, cx + 1.5, cy - 4, cx - 1.5, cy - 4]).fill(L.gold);
      } else if (ch === "C") {
        g.rect(x + 3, y + 3, TILE - 6, TILE - 6).fill(mix(L.stone, L.ink, 0.12));
        g.circle(cx, cy, 10).fill(L.whitewash);
        g.circle(cx, cy, 10).stroke({ width: 1, color: L.stoneJoint });
        g.rect(cx - 3, cy - 3, 6, 6).fill(L.gold);
        g.circle(cx, cy, 1.5).fill(mix(L.gold, L.light, 0.4));
      }
    });

    // Festival bunting strung across a few streets.
    const b = this.bunting;
    const runs: [number, number, number][] = [];
    for (let r = 1; r < grid.rows - 1; r++) {
      let start = -1;
      for (let c = 0; c <= grid.cols; c++) {
        const open = c < grid.cols && !grid.solid[r * grid.cols + c];
        if (open && start < 0) start = c;
        if (!open && start >= 0) {
          if (c - start >= 4) runs.push([r, start, c - 1]);
          start = -1;
        }
      }
    }
    const picked = runs.filter(() => rnd() < 0.3).slice(0, 6);
    for (const [r, c0, c1] of picked) {
      const y = r * TILE + 4;
      const x0 = c0 * TILE,
        x1 = (c1 + 1) * TILE;
      b.moveTo(x0, y)
        .quadraticCurveTo((x0 + x1) / 2, y + 8, x1, y)
        .stroke({ width: 1, color: L.ink, alpha: 0.5 });
      const n = Math.floor((x1 - x0) / 10);
      for (let k = 1; k < n; k++) {
        const t = k / n;
        const fx = x0 + (x1 - x0) * t;
        const fy = y + 16 * t * (1 - t);
        const col = L.flags[k % L.flags.length]!;
        b.poly([fx - 3, fy, fx + 3, fy, fx, fy + 6]).fill({ color: col, alpha: 0.9 });
      }
    }
  }

  // ---- events from the server ------------------------------------------

  private onSnap(s: Snapshot) {
    for (const e of s.ev) {
      if (e.kind === "catch") this.burst(e.x, e.y, "catch");
      if (e.kind === "sweet") this.burst(e.x, e.y, "sweet");
    }
  }

  private burst(x: number, y: number, kind: Burst["kind"]) {
    const g = new Graphics();
    this.fxLayer.addChild(g);
    this.bursts.push({ x, y, at: performance.now(), kind, g });
  }

  // ---- each frame ---------------------------------------------------------

  private figureFor(seat: number, lakhe: boolean, starter: boolean): RunnerSprite {
    const kind = !lakhe ? "kid" : starter ? "lakhe" : "masked";
    const have = this.runners.get(seat);
    if (have && have.kind === kind) return have;
    const cloth = this.look.cloth[seat % this.look.cloth.length]!;
    let actor: ArtActor | undefined;
    let fig: Figure;
    if (this.runArt) {
      // Pictures: the Lakhe, a masked helper (the Lakhe a little smaller), or a kid.
      const pic =
        kind === "kid"
          ? makePictureRunner(this.look, this.runArt.kid, 32, cloth)
          : makePictureRunner(this.look, this.runArt.lakhe, kind === "lakhe" ? 42 : 34, cloth);
      actor = pic.actor;
      fig = pic;
    } else
      fig = kind === "lakhe" ? makeLakhe(this.look) : makeKid(this.look, cloth, kind === "masked");
    if (have) {
      have.fig.root.destroy({ children: true });
      have.fig = fig;
      have.kind = kind;
      have.actor = actor;
      this.runnerLayer.addChild(fig.root);
      return have;
    }
    const label = new Text({
      text: this.names[seat] ?? "",
      style: {
        fontFamily: "system-ui, sans-serif",
        fontSize: 11,
        fontWeight: "600",
        fill: this.look.light,
        stroke: { color: this.look.ink, width: 3 },
      },
    });
    label.anchor.set(0.5, 1);
    label.resolution = 2;
    this.labelLayer.addChild(label);
    this.runnerLayer.addChild(fig.root);
    const sprite: RunnerSprite = { seat, kind, fig, label, walk: 0, actor };
    this.runners.set(seat, sprite);
    return sprite;
  }

  /** Darker screen edges, redrawn when the canvas changes size. */
  private vignette = new Graphics();
  private vignetteSize = "";

  private frame() {
    const vs = `${this.app.screen.width}x${this.app.screen.height}`;
    if (vs !== this.vignetteSize) {
      this.vignetteSize = vs;
      lightAndVignette(
        this.vignette.clear(),
        { x: 0, y: 0, w: this.app.screen.width, h: this.app.screen.height },
        0,
        { light: 0, shade: 0.28 },
      );
    }
    if (!this.grid) return;
    const now = performance.now();
    const poses = this.motion.poses();
    const snap = this.motion.latest();
    const L = this.look;
    const mySeat = this.motion.mySeat;

    // Sweets.
    const live = new Set<number>();
    for (const [id, x, y, kind] of snap?.sw ?? []) {
      live.add(id);
      let s = this.sweets.get(id);
      if (!s) {
        s = makeSweet(L, kind);
        s.position.set(x, y);
        s.scale.set(0.2);
        this.sweetLayer.addChild(s);
        this.sweets.set(id, s);
      }
      const grow = Math.min(1, s.scale.x + 0.08);
      s.scale.set(grow);
      s.children[1]!.y = Math.sin(now / 300 + id) * 1.5 - 1;
    }
    for (const [id, s] of this.sweets) {
      if (!live.has(id)) {
        s.destroy({ children: true });
        this.sweets.delete(id);
      }
    }

    // Runners.
    const seen = new Set<number>();
    let me: { x: number; y: number } | null = null;
    for (const p of poses) {
      seen.add(p.snap.i);
      const sp = this.figureFor(p.snap.i, p.snap.l === 1, p.snap.s === 1);
      const f = sp.fig;
      f.root.position.set(p.x, p.y);
      f.root.zIndex = p.y;
      if (p.moving) sp.walk += 0.3;
      const swing = p.moving ? Math.sin(sp.walk) * 2.5 : 0;
      f.legL.y = 2 + swing * 0.6;
      f.legR.y = 2 - swing * 0.6;
      const lakhe = p.snap.l === 1;
      if (sp.actor) sp.actor.moving = p.moving;
      // The Lakhe sways in a dance even standing still; kids bob as they run.
      f.body.rotation = lakhe
        ? Math.sin(now / 260 + p.snap.i) * 0.12
        : p.moving
          ? Math.sin(sp.walk) * 0.06
          : 0;
      f.body.y = p.moving ? -Math.abs(Math.sin(sp.walk)) * 1.5 : 0;
      f.body.scale.x = Math.cos(p.face) < -0.2 ? -1 : 1;
      // Frozen (mask going on, or the Lakhe waiting): a gentle pulse.
      f.root.alpha = p.snap.z > 0 ? 0.75 + Math.sin(now / 90) * 0.15 : 1;
      f.dash.clear();
      if (p.snap.d > 0 || (p.snap.i === mySeat && p.moving && p.snap.d > 0)) {
        const back = p.face + Math.PI;
        for (let k = 0; k < 3; k++) {
          const off = (k - 1) * 5;
          const sx = Math.cos(back) * 8 - Math.sin(back) * off;
          const sy = Math.sin(back) * 8 + Math.cos(back) * off - 4;
          f.dash
            .moveTo(sx, sy)
            .lineTo(sx + Math.cos(back) * 10, sy + Math.sin(back) * 10)
            .stroke({ width: 1.5, color: L.light, alpha: 0.7 });
        }
      }
      f.ring.clear();
      if (p.snap.i === mySeat) {
        f.ring.ellipse(0, 0, 15, 7).stroke({ width: 2, color: L.me, alpha: 0.9 });
        me = { x: p.x, y: p.y };
      }
      sp.label.position.set(p.x, p.y - (lakhe && p.snap.s ? 32 : 24));
      sp.label.alpha = p.snap.i === mySeat ? 1 : 0.85;
    }
    for (const [seat, sp] of this.runners) {
      if (!seen.has(seat)) {
        sp.fig.root.destroy({ children: true });
        sp.label.destroy();
        this.runners.delete(seat);
      }
    }
    this.runnerLayer.sortableChildren = true;

    // Bursts.
    this.bursts = this.bursts.filter((b) => {
      const t = (now - b.at) / (b.kind === "catch" ? 700 : 450);
      if (t >= 1) {
        b.g.destroy();
        return false;
      }
      b.g.clear();
      const col = b.kind === "catch" ? L.danger : L.gold;
      b.g
        .circle(b.x, b.y - 6, 8 + t * (b.kind === "catch" ? 34 : 18))
        .stroke({ width: 3 * (1 - t), color: col, alpha: 1 - t });
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const r = 6 + t * (b.kind === "catch" ? 28 : 14);
        b.g
          .circle(b.x + Math.cos(a) * r, b.y - 6 + Math.sin(a) * r, 2 * (1 - t))
          .fill({ color: col, alpha: 1 - t });
      }
      return true;
    });

    this.camera(me);
    this.arrows(poses, me);
  }

  private camera(me: { x: number; y: number } | null) {
    const grid = this.grid!;
    const w = this.app.screen.width,
      h = this.app.screen.height;
    const fit = Math.min(w / grid.width, h / grid.height);
    const close = Math.min(w, h) / (11 * TILE);
    const scale = Math.max(fit, Math.min(close, 1.7));
    const follow = scale > fit * 1.02 && me;
    let tx: number, ty: number;
    if (follow) {
      tx = Math.max(w - grid.width * scale, Math.min(0, w / 2 - me!.x * scale));
      ty = Math.max(h - grid.height * scale, Math.min(0, h / 2 - me!.y * scale));
    } else {
      tx = (w - grid.width * scale) / 2;
      ty = (h - grid.height * scale) / 2;
    }
    const k = this.cam.scale === scale ? 0.18 : 1;
    this.cam.x += (tx - this.cam.x) * k;
    this.cam.y += (ty - this.cam.y) * k;
    this.cam.scale = scale;
    this.world.scale.set(scale);
    this.world.position.set(this.cam.x, this.cam.y);
  }

  /** Arrows at the screen edge to the Lakhes (or, for a Lakhe, the kids) out of view. */
  private arrows(poses: ReturnType<Motion["poses"]>, me: { x: number; y: number } | null) {
    const g = this.screenUi;
    g.clear();
    const mine = poses.find((p) => p.snap.i === this.motion.mySeat);
    if (!me || !mine) return;
    const w = this.app.screen.width,
      h = this.app.screen.height;
    const s = this.cam.scale;
    const wantLakhe = mine.snap.l === 0;
    for (const p of poses) {
      if (p === mine || (p.snap.l === 1) !== wantLakhe) continue;
      const sx = this.cam.x + p.x * s,
        sy = this.cam.y + p.y * s;
      if (sx > 0 && sy > 0 && sx < w && sy < h) continue;
      const mx = this.cam.x + me.x * s,
        my = this.cam.y + me.y * s;
      const a = Math.atan2(sy - my, sx - mx);
      const ex = Math.max(18, Math.min(w - 18, sx)),
        ey = Math.max(18, Math.min(h - 18, sy));
      const col = wantLakhe ? this.look.danger : this.look.me;
      const tip = (d: number, side: number) => [
        ex + Math.cos(a + side) * d,
        ey + Math.sin(a + side) * d,
      ];
      g.poly([...tip(11, 0), ...tip(8, 2.5), ...tip(8, -2.5)]).fill({ color: col, alpha: 0.85 });
      g.poly([...tip(11, 0), ...tip(8, 2.5), ...tip(8, -2.5)]).stroke({
        width: 1.5,
        color: this.look.ink,
        alpha: 0.6,
      });
    }
  }
}
