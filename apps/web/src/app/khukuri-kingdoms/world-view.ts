/**
 * PixiJS drawing and pointer input for Khukuri Kingdoms. It knows nothing about the
 * rules: every frame it asks the game page for what to show (`ViewFrame`)
 * and turns taps, clicks, drags, pinches and the wheel into calls on
 * `ViewInput`. Land, buildings and people are drawn in code from look.ts.
 */

import {
  BUILDINGS,
  type Building,
  type BuildingKind,
  ERAS,
  type Game,
  type GameEvent,
  type Pt,
  tileAt,
  UNITS,
  type Unit,
} from "@khelghar/khukuri-kingdoms";
import type { Theme } from "@khelghar/themes";
import { Application, Container, Graphics, Sprite, type Texture } from "pixi.js";
import { loadArtAnims, loadArtSet } from "@/lib/art/images";
import { type KingdomsLook, kingdomsLook, mix } from "./look";

/** Pixels per tile at zoom 1. */
export const T = 32;

export interface ViewFrame {
  game: Game;
  /** 0..1 between the last step and the next, for smooth movement. */
  alpha: number;
  selected: ReadonlySet<number>;
  ghost: { kind: BuildingKind; tx: number; ty: number; ok: boolean } | null;
  rally: Pt | null;
  /** Prayer flags at the ridge pass (mission). */
  showPass: boolean;
}

export interface TapInfo {
  touch: boolean;
  /** 0 left / tap, 2 right. */
  button: number;
  shift: boolean;
  double: boolean;
}

export interface ViewInput {
  tap(x: number, y: number, info: TapInfo): void;
  box(x0: number, y0: number, x1: number, y1: number, shift: boolean): void;
  hover(x: number, y: number): void;
}

interface Fx {
  kind: "arrow" | "hit" | "die" | "dust";
  fx: number;
  fy: number;
  tx: number;
  ty: number;
  age: number;
  life: number;
  color: number;
}

const MINI = 3;

export class WorldView {
  private app = new Application();
  private world = new Container();
  private terrain = new Graphics();
  private flags = new Graphics();
  private dyn = new Graphics();
  private fxG = new Graphics();
  /** Unit and building pictures (lib/art/images.ts), pooled frame to frame. */
  private buildingArt = new Container();
  private unitArt = new Container();
  private art: {
    units: Partial<Record<"villager" | "swordsman" | "archer" | "redcoat", Texture[]>>;
    buildings: Partial<Record<BuildingKind, Texture>>;
  } | null = null;
  private nBuild = 0;
  private nUnit = 0;
  private hud = new Container();
  private miniBase = new Graphics();
  private miniDyn = new Graphics();
  private boxG = new Graphics();
  private look: KingdomsLook;
  private ready = false;
  private destroyed = false;
  private cam = { x: 0, y: 0, z: 1 };
  private fx: Fx[] = [];
  private keys = new Set<string>();
  private pointers = new Map<
    number,
    {
      x: number;
      y: number;
      sx: number;
      sy: number;
      t: number;
      button: number;
      touch: boolean;
      moved: boolean;
    }
  >();
  private pinch: { d: number; z: number } | null = null;
  private boxStart: { x: number; y: number } | null = null;
  private boxNow: { x: number; y: number } | null = null;
  private longPress: ReturnType<typeof setTimeout> | null = null;
  private lastTap = { t: 0, x: 0, y: 0 };
  private miniT = 0;
  private terrainDirty = true;
  private el: HTMLElement | null = null;

  constructor(
    private theme: Theme,
    private frame: () => ViewFrame,
    private input: ViewInput,
    private advance: (dtMs: number) => void,
  ) {
    this.look = kingdomsLook(theme);
  }

  async mount(el: HTMLElement) {
    this.el = el;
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
    const c = this.app.canvas;
    c.style.touchAction = "none";
    c.style.display = "block";
    this.world.addChild(
      this.terrain,
      this.flags,
      this.dyn,
      this.buildingArt,
      this.unitArt,
      this.fxG,
    );
    this.hud.addChild(this.miniBase, this.miniDyn, this.boxG);
    this.app.stage.addChild(this.world, this.hud);
    c.addEventListener("pointerdown", this.onDown);
    c.addEventListener("pointermove", this.onMove);
    c.addEventListener("pointerup", this.onUp);
    c.addEventListener("pointercancel", this.onCancel);
    c.addEventListener("wheel", this.onWheel, { passive: false });
    c.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("keydown", this.onKey);
    window.addEventListener("keyup", this.onKeyUp);
    this.app.renderer.on("resize", () => {
      this.clampCam();
      this.terrainDirty = true;
    });
    void Promise.all([
      loadArtAnims("khukuri-kingdoms", ["villager", "swordsman", "archer", "redcoat"] as const),
      loadArtSet("khukuri-kingdoms", ["house", "granary", "market", "fort"] as const),
    ]).then(([u, b]) => {
      if (this.destroyed || !u.villager) return;
      const units: NonNullable<typeof this.art>["units"] = {};
      for (const k of ["villager", "swordsman", "archer", "redcoat"] as const)
        if (u[k]) units[k] = u[k];
      const buildings: Partial<Record<BuildingKind, Texture>> = {};
      if (b.house) buildings.house = b.house;
      if (b.granary) buildings.store = b.granary;
      if (b.market) buildings.market = b.market;
      if (b.fort) buildings.fort = b.fort;
      this.art = { units, buildings };
    });
    this.ready = true;
    const g = this.frame().game;
    const hall = g.hall(0);
    this.cam.z = this.width() < 640 ? 0.9 : 1.15;
    if (hall) this.centerOn(hall.tx + 3, hall.ty + 1.5);
    this.app.ticker.add((tk) => this.tick(tk.deltaMS));
  }

  destroy() {
    this.destroyed = true;
    window.removeEventListener("keydown", this.onKey);
    window.removeEventListener("keyup", this.onKeyUp);
    if (this.longPress) clearTimeout(this.longPress);
    if (this.ready) this.app.destroy(true, { children: true });
  }

  setTheme(theme: Theme) {
    this.theme = theme;
    this.look = kingdomsLook(theme);
    this.terrainDirty = true;
  }

  /** A resource tile was used up, or the map otherwise changed. */
  terrainChanged() {
    this.terrainDirty = true;
  }

  // Screen size in CSS pixels. (renderer.width already is; dividing it by the
  // resolution again halved it on phones, which put the small map in the
  // middle of the screen, over the village.)
  private width() {
    return this.app.screen?.width || 800;
  }
  private height() {
    return this.app.screen?.height || 600;
  }

  centerOn(tx: number, ty: number) {
    this.cam.x = tx * T - this.width() / 2 / this.cam.z;
    this.cam.y = ty * T - this.height() / 2 / this.cam.z;
    this.clampCam();
  }

  zoomBy(f: number, sx = this.width() / 2, sy = this.height() / 2) {
    const before = this.toWorld(sx, sy);
    this.cam.z = Math.min(2.2, Math.max(0.45, this.cam.z * f));
    this.cam.x = before.x * T - sx / this.cam.z;
    this.cam.y = before.y * T - sy / this.cam.z;
    this.clampCam();
  }

  private clampCam() {
    const g = this.frame().game;
    const ww = g.map.w * T;
    const wh = g.map.h * T;
    const vw = this.width() / this.cam.z;
    const vh = this.height() / this.cam.z;
    this.cam.x = vw >= ww ? (ww - vw) / 2 : Math.min(ww - vw, Math.max(0, this.cam.x));
    this.cam.y = vh >= wh ? (wh - vh) / 2 : Math.min(wh - vh, Math.max(0, this.cam.y));
  }

  /** Screen point (CSS px in the canvas) to tile coordinates. */
  toWorld(sx: number, sy: number): Pt {
    return { x: (sx / this.cam.z + this.cam.x) / T, y: (sy / this.cam.z + this.cam.y) / T };
  }

  /** Effects for what happened in the last steps. */
  onEvents(evs: GameEvent[]) {
    for (const e of evs) {
      if (e.type === "shot") {
        this.fx.push({
          kind: e.ranged ? "arrow" : "hit",
          fx: e.fx,
          fy: e.fy,
          tx: e.tx,
          ty: e.ty,
          age: 0,
          life: e.ranged ? 0.28 : 0.16,
          color: this.look.shot,
        });
      } else if (e.type === "die") {
        this.fx.push({
          kind: "die",
          fx: e.x,
          fy: e.y,
          tx: e.x,
          ty: e.y,
          age: 0,
          life: e.unit ? 0.7 : 1.4,
          color: e.unit ? 0x5a4a3a : 0x6b6055,
        });
      } else if (e.type === "tile") this.terrainDirty = true;
      else if (e.type === "built") {
        const b = this.frame().game.buildings.get(e.id);
        if (b)
          this.fx.push({
            kind: "dust",
            fx: b.tx + b.size / 2,
            fy: b.ty + b.size / 2,
            tx: 0,
            ty: 0,
            age: 0,
            life: 0.8,
            color: 0xd8c8a8,
          });
      }
    }
    if (this.fx.length > 300) this.fx.splice(0, this.fx.length - 300);
  }

  // ------------------------------------------------------------- input

  private local(e: PointerEvent | WheelEvent) {
    const r = this.app.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private miniRect() {
    const g = this.frame().game;
    // A smaller map on phones, tucked in the bottom-left corner.
    const s = this.width() < 520 ? 2 : MINI;
    const w = g.map.w * s;
    const h = g.map.h * s;
    return { x: 8, y: this.height() - h - 8, w, h, s };
  }

  private inMini(x: number, y: number) {
    const m = this.miniRect();
    return x >= m.x && y >= m.y && x <= m.x + m.w && y <= m.y + m.h;
  }

  private miniJump(x: number, y: number) {
    const m = this.miniRect();
    this.centerOn((x - m.x) / m.s, (y - m.y) / m.s);
  }

  private onDown = (e: PointerEvent) => {
    const p = this.local(e);
    this.app.canvas.setPointerCapture?.(e.pointerId);
    if (this.inMini(p.x, p.y)) {
      this.miniJump(p.x, p.y);
      this.pointers.set(e.pointerId, {
        ...p,
        sx: p.x,
        sy: p.y,
        t: performance.now(),
        button: -1,
        touch: e.pointerType === "touch",
        moved: true,
      });
      return;
    }
    const touch = e.pointerType === "touch";
    this.pointers.set(e.pointerId, {
      ...p,
      sx: p.x,
      sy: p.y,
      t: performance.now(),
      button: e.button,
      touch,
      moved: false,
    });
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: this.cam.z };
      // Neither finger counts as a tap once a pinch starts.
      a.moved = true;
      b.moved = true;
      this.cancelLong();
      this.boxStart = null;
      return;
    }
    if (!touch && e.button === 0) this.boxStart = { ...p };
    if (touch) {
      // Hold still to drag a selection box.
      this.cancelLong();
      this.longPress = setTimeout(() => {
        const ptr = this.pointers.get(e.pointerId);
        if (ptr && !ptr.moved) {
          this.boxStart = { x: ptr.x, y: ptr.y };
          this.boxNow = { x: ptr.x, y: ptr.y };
          ptr.moved = true;
          navigator.vibrate?.(15);
        }
      }, 380);
    }
  };

  private cancelLong() {
    if (this.longPress) clearTimeout(this.longPress);
    this.longPress = null;
  }

  private onMove = (e: PointerEvent) => {
    const p = this.local(e);
    const ptr = this.pointers.get(e.pointerId);
    if (!ptr) {
      const w = this.toWorld(p.x, p.y);
      this.input.hover(w.x, w.y);
      return;
    }
    const dx = p.x - ptr.x;
    const dy = p.y - ptr.y;
    ptr.x = p.x;
    ptr.y = p.y;
    if (ptr.button === -1) {
      this.miniJump(p.x, p.y);
      return;
    }
    if (this.pinch && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const want = Math.min(2.2, Math.max(0.45, this.pinch.z * (d / Math.max(20, this.pinch.d))));
      this.zoomBy(want / this.cam.z, mid.x, mid.y);
      this.cam.x -= dx / 2 / this.cam.z;
      this.cam.y -= dy / 2 / this.cam.z;
      this.clampCam();
      return;
    }
    const far = Math.hypot(p.x - ptr.sx, p.y - ptr.sy) > (ptr.touch ? 10 : 6);
    if (this.boxStart && (ptr.touch ? this.boxNow : true)) {
      if (far || this.boxNow) this.boxNow = { ...p };
      return;
    }
    if (far && !ptr.moved) {
      ptr.moved = true;
      this.cancelLong();
    }
    if (ptr.moved && (ptr.touch || ptr.button === 2 || ptr.button === 1)) {
      this.cam.x -= dx / this.cam.z;
      this.cam.y -= dy / this.cam.z;
      this.clampCam();
    }
    const w = this.toWorld(p.x, p.y);
    this.input.hover(w.x, w.y);
  };

  private onUp = (e: PointerEvent) => {
    const p = this.local(e);
    const ptr = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
    this.cancelLong();
    if (!ptr || ptr.button === -1) return;
    if (this.pinch) {
      if (this.pointers.size < 2) this.pinch = null;
      return;
    }
    if (ptr.moved && !this.boxNow) return;
    if (
      this.boxStart &&
      this.boxNow &&
      Math.hypot(this.boxNow.x - this.boxStart.x, this.boxNow.y - this.boxStart.y) > 8
    ) {
      const a = this.toWorld(this.boxStart.x, this.boxStart.y);
      const b = this.toWorld(this.boxNow.x, this.boxNow.y);
      this.input.box(
        Math.min(a.x, b.x),
        Math.min(a.y, b.y),
        Math.max(a.x, b.x),
        Math.max(a.y, b.y),
        e.shiftKey,
      );
      this.boxStart = null;
      this.boxNow = null;
      return;
    }
    this.boxStart = null;
    this.boxNow = null;
    if (ptr.moved) return;
    const w = this.toWorld(p.x, p.y);
    const now = performance.now();
    const double =
      now - this.lastTap.t < 350 && Math.hypot(p.x - this.lastTap.x, p.y - this.lastTap.y) < 20;
    this.lastTap = { t: double ? 0 : now, x: p.x, y: p.y };
    this.input.tap(w.x, w.y, { touch: ptr.touch, button: ptr.button, shift: e.shiftKey, double });
  };

  private onCancel = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    this.cancelLong();
    this.pinch = null;
    this.boxStart = null;
    this.boxNow = null;
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const p = this.local(e);
    this.zoomBy(e.deltaY < 0 ? 1.12 : 1 / 1.12, p.x, p.y);
  };

  private onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
    const k = e.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) e.preventDefault();
    this.keys.add(k);
  };
  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.key.toLowerCase());
  };

  // ------------------------------------------------------------- drawing

  private tick(dtMs: number) {
    if (this.destroyed) return;
    this.advance(dtMs);
    const sp = (600 * dtMs) / 1000 / this.cam.z;
    if (this.keys.has("arrowleft") || this.keys.has("a")) this.cam.x -= sp;
    if (this.keys.has("arrowright") || this.keys.has("d")) this.cam.x += sp;
    if (this.keys.has("arrowup") || this.keys.has("w")) this.cam.y -= sp;
    if (this.keys.has("arrowdown") || this.keys.has("s")) this.cam.y += sp;
    this.clampCam();
    this.world.scale.set(this.cam.z);
    this.world.position.set(-this.cam.x * this.cam.z, -this.cam.y * this.cam.z);
    const f = this.frame();
    if (this.terrainDirty) {
      this.drawTerrain(f.game);
      this.drawMiniBase(f.game);
      this.terrainDirty = false;
    }
    this.drawFlags(f);
    this.drawDynamic(f);
    this.drawFx(dtMs / 1000);
    this.miniT -= dtMs;
    if (this.miniT <= 0) {
      this.miniT = 200;
      this.drawMiniDyn(f.game);
    }
    this.drawBox();
  }

  private drawTerrain(g: Game) {
    const L = this.look;
    const t = this.terrain;
    t.clear();
    const m = g.map;
    for (let y = 0; y < m.h; y++)
      for (let x = 0; x < m.w; x++) {
        const tile = tileAt(m, x, y)!;
        const px = x * T;
        const py = y * T;
        t.rect(px, py, T, T).fill(L.ground[tile.elev]);
        // Patches of lighter and darker grass, and small tufts, so the ground isn't flat.
        if (tile.terrain === "grass") {
          const hsh = ((x * 73856093) ^ (y * 19349663)) >>> 0;
          const k = (hsh % 100) / 100;
          if (k < 0.3)
            t.rect(px, py, T, T).fill({ color: k < 0.15 ? 0x000000 : 0xffffff, alpha: 0.035 });
          for (let i = 0; i < 2; i++) {
            const gx = px + 4 + ((hsh >> (i * 5)) % (T - 8));
            const gy = py + 6 + ((hsh >> (i * 7 + 3)) % (T - 10));
            t.moveTo(gx - 2, gy)
              .lineTo(gx - 1, gy - 3)
              .moveTo(gx, gy)
              .lineTo(gx, gy - 4)
              .moveTo(gx + 2, gy)
              .lineTo(gx + 1, gy - 3);
          }
          t.stroke({ width: 1, color: L.terrace, alpha: 0.25 });
        }
        if (tile.elev >= 1 && tile.terrain === "grass") {
          // Terrace lines on the hillsides.
          for (let i = 1; i < 4; i++) {
            const yy = py + i * 8 + ((x * 3) % 4);
            t.moveTo(px, yy).lineTo(px + T, yy);
          }
          t.stroke({ width: 1, color: L.terrace, alpha: tile.elev === 2 ? 0.18 : 0.3 });
        }
        if (tile.elev === 2 && tile.terrain === "grass" && (x * 7 + y * 13) % 5 === 0)
          t.circle(px + 10 + ((x * 5) % 12), py + 12 + ((y * 3) % 10), 2).fill({
            color: L.cliff,
            alpha: 0.35,
          });
      }
    // Shading where the land drops: dark on the lower side, light on the upper rim.
    for (let y = 0; y < m.h; y++)
      for (let x = 0; x < m.w; x++) {
        const e = tileAt(m, x, y)!.elev;
        const px = x * T;
        const py = y * T;
        const below = tileAt(m, x, y + 1);
        const right = tileAt(m, x + 1, y);
        const left = tileAt(m, x - 1, y);
        const above = tileAt(m, x, y - 1);
        if (below && below.elev < e)
          t.rect(px, py + T - 6, T, 6).fill({ color: L.cliff, alpha: 0.55 });
        if (right && right.elev < e)
          t.rect(px + T - 4, py, 4, T).fill({ color: L.cliff, alpha: 0.4 });
        if (left && left.elev < e) t.rect(px, py, 3, T).fill({ color: L.cliff, alpha: 0.25 });
        if (above && above.elev < e) t.rect(px, py, T, 2).fill({ color: 0xffffff, alpha: 0.18 });
      }
    for (let y = 0; y < m.h; y++)
      for (let x = 0; x < m.w; x++) {
        const tile = tileAt(m, x, y)!;
        const px = x * T;
        const py = y * T;
        if (tile.terrain === "water") {
          t.rect(px, py, T, T).fill(L.water);
          const o = (x * 11 + y * 7) % 10;
          t.moveTo(px + 4 + o, py + 10).quadraticCurveTo(px + 10 + o, py + 6, px + 16 + o, py + 10);
          t.moveTo(px + 2 + (o % 6), py + 22).quadraticCurveTo(
            px + 8 + (o % 6),
            py + 18,
            px + 14 + (o % 6),
            py + 22,
          );
          t.stroke({ width: 1.5, color: L.waterLight, alpha: 0.6 });
        } else if (tile.terrain === "forest") {
          const seed = x * 31 + y * 17;
          const trees = [
            [8 + (seed % 5), 12 + (seed % 3)],
            [22 - (seed % 4), 10 + (seed % 5)],
            [15, 24 - (seed % 3)],
          ];
          for (const [tx, ty] of trees) {
            t.ellipse(px + tx + 3, py + ty + 7, 7, 2.5).fill({ color: 0x000000, alpha: 0.18 });
            t.rect(px + tx - 1.5, py + ty + 3, 3, 5).fill(L.trunk);
            t.poly([
              px + tx,
              py + ty - 10,
              px + tx - 7,
              py + ty + 4,
              px + tx + 7,
              py + ty + 4,
            ]).fill(seed % 2 ? L.tree : L.treeDark);
            t.poly([
              px + tx,
              py + ty - 14,
              px + tx - 5,
              py + ty - 3,
              px + tx + 5,
              py + ty - 3,
            ]).fill(seed % 2 ? L.treeDark : L.tree);
          }
        } else if (tile.terrain === "rock") {
          const s = (x * 13 + y * 7) % 4;
          t.ellipse(px + 18, py + 28, 13, 3).fill({ color: 0x000000, alpha: 0.18 });
          t.poly([
            px + 4,
            py + 26,
            px + 8 + s,
            py + 10,
            px + 18,
            py + 6 + s,
            px + 28,
            py + 14,
            px + 29,
            py + 27,
          ]).fill(L.rock);
          t.poly([px + 18, py + 6 + s, px + 28, py + 14, px + 29, py + 27, px + 20, py + 27]).fill(
            L.rockDark,
          );
          t.circle(px + 10, py + 25, 3).fill(L.rockDark);
        }
      }
  }

  private drawFlags(f: ViewFrame) {
    const g = this.flags;
    g.clear();
    if (!f.showPass) return;
    // Prayer flags strung across the ridge pass, in the five colours.
    const p = f.game.map.pass;
    const x0 = (p.x + 0.5) * T;
    const y0 = (p.y - 1.6) * T;
    const y1 = (p.y + 2.6) * T;
    g.moveTo(x0, y0)
      .quadraticCurveTo(x0 + 14, (y0 + y1) / 2, x0, y1)
      .stroke({ width: 1, color: 0x3a2a1a, alpha: 0.7 });
    g.rect(x0 - 1.5, y0 - 10, 3, 12).fill(0x4a3420);
    g.rect(x0 - 1.5, y1 - 2, 3, 12).fill(0x4a3420);
    const colours = [0x2f6fd0, 0xf4f1e8, 0xd03a2f, 0x2f9a4a, 0xf2c12e];
    const time = performance.now() / 600;
    for (let i = 1; i < 12; i++) {
      const k = i / 12;
      const yy = y0 + (y1 - y0) * k;
      const xx = x0 + 28 * k * (1 - k);
      const sway = Math.sin(time + i) * 1.5;
      g.rect(xx - 1 + sway, yy - 3, 7, 6).fill(colours[i % 5]);
    }
  }

  /** The next pooled sprite in a picture layer. */
  private pooled(layer: Container, i: number): Sprite {
    let sp = layer.children[i] as Sprite | undefined;
    if (!sp) {
      sp = new Sprite();
      sp.anchor.set(0.5, 1);
      layer.addChild(sp);
    }
    sp.visible = true;
    return sp;
  }

  private drawDynamic(f: ViewFrame) {
    const g = this.dyn;
    g.clear();
    this.nBuild = 0;
    this.nUnit = 0;
    const game = f.game;
    const L = this.look;
    // Buildings, top to bottom so lower ones overlap.
    const bs = [...game.buildings.values()].sort((a, b) => a.ty + a.size - (b.ty + b.size));
    for (const b of bs) this.drawBuilding(g, b, f.selected.has(b.id), game);
    if (f.rally) {
      const rx = f.rally.x * T;
      const ry = f.rally.y * T;
      g.rect(rx - 1, ry - 16, 2, 16).fill(0x3a2a1a);
      g.poly([rx + 1, ry - 16, rx + 12, ry - 12, rx + 1, ry - 8]).fill(L.team[0]);
    }
    // Units, sorted by y.
    const us = [...game.units.values()].sort((a, b) => a.y - b.y);
    for (const u of us) this.drawUnit(g, u, f.alpha, f.selected.has(u.id));
    this.buildingArt.children.forEach((c, i) => (c.visible = i < this.nBuild));
    this.unitArt.children.forEach((c, i) => (c.visible = i < this.nUnit));
    if (f.ghost) {
      const s = BUILDINGS[f.ghost.kind].size;
      const col = f.ghost.ok ? L.ghostOk : L.ghostBad;
      g.rect(f.ghost.tx * T, f.ghost.ty * T, s * T, s * T)
        .fill({ color: col, alpha: 0.28 })
        .stroke({ width: 2, color: col, alpha: 0.9 });
      if (BUILDINGS[f.ghost.kind].shoots) {
        const r = BUILDINGS[f.ghost.kind].shoots!.range;
        g.circle((f.ghost.tx + s / 2) * T, (f.ghost.ty + s / 2) * T, (r + s / 2) * T).stroke({
          width: 1,
          color: col,
          alpha: 0.5,
        });
      }
    }
  }

  private drawBuilding(g: Graphics, b: Building, selected: boolean, game: Game) {
    const L = this.look;
    const x = b.tx * T;
    const y = b.ty * T;
    const S = b.size * T;
    const team = L.team[b.owner];
    const roof = b.owner === 1 ? 0x4b5058 : L.roof;
    const wall = b.owner === 1 ? mix(L.plaster, 0xffffff, 0.4) : L.plaster;
    const alpha = b.done ? 1 : 0.55;
    const flag = (fx: number, fy: number) => {
      g.rect(fx - 1, fy - 18, 2, 18).fill(0x3a2a1a);
      if (b.owner === 0) {
        // Two stacked pennants, in our own team colour.
        g.poly([fx + 1, fy - 18, fx + 11, fy - 13, fx + 1, fy - 12]).fill(team);
        g.poly([fx + 1, fy - 13, fx + 11, fy - 8, fx + 1, fy - 7]).fill(team);
      } else g.rect(fx + 1, fy - 18, 10, 7).fill(team);
    };
    if (selected)
      g.rect(x - 2, y - 2, S + 4, S + 4).stroke({
        width: 2,
        color: b.owner === 0 ? L.select : L.enemySelect,
      });
    if (!b.done) {
      // Scaffolding and the footprint while it goes up.
      g.rect(x + 2, y + 2, S - 4, S - 4)
        .fill({ color: 0x000000, alpha: 0.12 })
        .stroke({ width: 2, color: L.wood, alpha: 0.8 });
      for (let i = 6; i < S; i += 10) g.moveTo(x + i, y + 2).lineTo(x + 2, y + i);
      g.stroke({ width: 1, color: L.wood, alpha: 0.5 });
    }
    const inset = 3;
    const pic = b.done && b.owner === 0 ? this.art?.buildings[b.kind] : undefined;
    if (pic) {
      // A building picture on its footprint, with the flag and bar as drawn.
      g.ellipse(x + S / 2, y + S - 3, S * 0.48, S * 0.14).fill({ color: 0x000000, alpha: 0.22 });
      const sp = this.pooled(this.buildingArt, this.nBuild++);
      sp.texture = pic;
      sp.scale.set((S * 1.08) / pic.width);
      sp.position.set(x + S / 2, y + S);
      if (b.kind === "fort") flag(x + S - 10, y + S * 0.2);
    } else
      switch (b.kind) {
        case "field": {
          const rows = 4;
          for (let i = 0; i < rows; i++) {
            const ry = y + 2 + (i * (S - 4)) / rows;
            const ripe = (game.time / 6 + i + b.id) % 4 < 1.5;
            g.rect(x + 2, ry, S - 4, (S - 4) / rows - 2).fill({
              color: ripe ? L.riceRipe : L.rice,
              alpha,
            });
            g.rect(x + 2, ry + (S - 4) / rows - 2, S - 4, 2).fill({
              color: L.cliff,
              alpha: 0.35 * alpha,
            });
          }
          break;
        }
        case "house": {
          g.rect(x + inset + 4, y + S * 0.42, S - 2 * inset - 8, S * 0.5).fill({
            color: L.brick,
            alpha,
          });
          g.poly([
            x + inset,
            y + S * 0.48,
            x + S / 2,
            y + S * 0.12,
            x + S - inset,
            y + S * 0.48,
          ]).fill({ color: b.owner === 1 ? roof : 0xa77f45, alpha });
          g.rect(x + S / 2 - 5, y + S * 0.62, 10, 12).fill({ color: L.wood, alpha });
          break;
        }
        case "hall": {
          g.rect(x + 8, y + S * 0.45, S - 16, S * 0.48).fill({ color: L.brick, alpha });
          g.rect(x + 8, y + S * 0.45, S - 16, 8).fill({ color: wall, alpha });
          g.poly([x + 2, y + S * 0.5, x + S / 2, y + S * 0.28, x + S - 2, y + S * 0.5]).fill({
            color: roof,
            alpha,
          });
          g.rect(x + S * 0.3, y + S * 0.2, S * 0.4, S * 0.14).fill({ color: L.brick, alpha });
          g.poly([
            x + S * 0.22,
            y + S * 0.26,
            x + S / 2,
            y + S * 0.06,
            x + S * 0.78,
            y + S * 0.26,
          ]).fill({ color: roof, alpha });
          if (b.owner === 0) g.circle(x + S / 2, y + S * 0.06, 3).fill(L.gold);
          for (let i = 0; i < 3; i++)
            g.rect(x + 20 + i * 22, y + S * 0.62, 10, 12).fill({ color: L.wood, alpha });
          flag(x + S - 10, y + S * 0.3);
          break;
        }
        case "store": {
          g.rect(x + inset, y + S * 0.35, S - 2 * inset, S * 0.58).fill({ color: L.wood, alpha });
          for (let i = 1; i < 4; i++)
            g.moveTo(x + inset, y + S * 0.35 + i * 9).lineTo(x + S - inset, y + S * 0.35 + i * 9);
          g.stroke({ width: 1, color: 0x000000, alpha: 0.25 * alpha });
          g.poly([x, y + S * 0.4, x + S / 2, y + S * 0.12, x + S, y + S * 0.4]).fill({
            color: roof,
            alpha,
          });
          g.circle(x + S * 0.3, y + S * 0.8, 4).fill({ color: L.riceRipe, alpha });
          g.circle(x + S * 0.7, y + S * 0.8, 4).fill({ color: L.stone, alpha });
          break;
        }
        case "barracks": {
          g.rect(x + 4, y + S * 0.4, S - 8, S * 0.52).fill({ color: L.brick, alpha });
          g.poly([
            x,
            y + S * 0.45,
            x + S * 0.15,
            y + S * 0.2,
            x + S * 0.85,
            y + S * 0.2,
            x + S,
            y + S * 0.45,
          ]).fill({ color: roof, alpha });
          // A practice yard in front.
          g.rect(x + 10, y + S * 0.72, S - 20, S * 0.18).fill({
            color: 0xc9b48a,
            alpha: 0.7 * alpha,
          });
          g.moveTo(x + S / 2 - 8, y + S * 0.55)
            .quadraticCurveTo(x + S / 2, y + S * 0.48, x + S / 2 + 8, y + S * 0.56)
            .stroke({ width: 3, color: L.steel, alpha });
          flag(x + S - 12, y + S * 0.22);
          break;
        }
        case "tower": {
          g.rect(x + 8, y + 10, S - 16, S - 12).fill({ color: L.wood, alpha });
          g.moveTo(x + 8, y + S - 2)
            .lineTo(x + S - 8, y + 12)
            .moveTo(x + S - 8, y + S - 2)
            .lineTo(x + 8, y + 12)
            .stroke({ width: 1.5, color: 0x2a1a10, alpha });
          g.rect(x + 3, y + 2, S - 6, 9).fill({ color: L.wood, alpha });
          g.poly([x + 1, y + 4, x + S / 2, y - 8, x + S - 1, y + 4]).fill({ color: roof, alpha });
          break;
        }
        case "fort": {
          g.rect(x + 3, y + 6, S - 6, S - 9).fill({ color: L.stone, alpha });
          g.rect(x + 14, y + 18, S - 28, S - 30).fill({ color: L.stoneDark, alpha });
          for (let i = 0; i < 9; i++)
            g.rect(x + 4 + i * ((S - 12) / 8), y + 1, 5, 6).fill({ color: L.stone, alpha });
          for (const [cx, cy] of [
            [x + 6, y + 8],
            [x + S - 6, y + 8],
            [x + 6, y + S - 5],
            [x + S - 6, y + S - 5],
          ])
            g.circle(cx, cy, 8).fill({ color: L.stoneDark, alpha });
          g.rect(x + S / 2 - 8, y + S - 14, 16, 11).fill({ color: L.wood, alpha });
          flag(x + S / 2, y + 20);
          break;
        }
        case "market": {
          const awn = [0xd8572a, 0xe0b23a, 0x3f7ea3];
          for (let i = 0; i < 3; i++) {
            const sx = x + 4 + i * ((S - 8) / 3);
            const sw = (S - 8) / 3 - 4;
            g.rect(sx, y + S * 0.45, sw, S * 0.4).fill({ color: L.wood, alpha });
            g.poly([
              sx - 2,
              y + S * 0.48,
              sx + sw / 2,
              y + S * 0.3,
              sx + sw + 2,
              y + S * 0.48,
            ]).fill({ color: awn[i], alpha });
            g.circle(sx + sw / 2, y + S * 0.75, 5).fill({ color: 0xf4f1e8, alpha });
          }
          break;
        }
        case "temple": {
          g.rect(x + 2, y + S - 10, S - 4, 8).fill({ color: L.stone, alpha });
          g.rect(x + 6, y + S - 16, S - 12, 7).fill({ color: L.stoneDark, alpha });
          g.rect(x + 16, y + S * 0.5, S - 32, S * 0.3).fill({ color: L.brick, alpha });
          const tiers = [
            [0.52, 0.06],
            [0.36, 0.18],
            [0.22, 0.28],
          ];
          for (const [ty, inset2] of tiers)
            g.poly([
              x + S * inset2,
              y + S * ty + 8,
              x + S / 2,
              y + S * ty - 6,
              x + S * (1 - inset2),
              y + S * ty + 8,
            ]).fill({ color: roof, alpha });
          g.rect(x + S / 2 - 1.5, y + S * 0.04, 3, 10).fill({ color: L.gold, alpha });
          g.circle(x + S / 2, y + S * 0.04, 3).fill({ color: L.gold, alpha });
          break;
        }
      }
    if (!b.done) this.bar(g, x + 4, y + S - 5, S - 8, b.progress, 0xe0c060);
    else if (b.hp < b.maxHp || selected) this.bar(g, x + 4, y - 6, S - 8, b.hp / b.maxHp);
    if (b.done && b.queue.length && b.owner === 0) {
      const item = b.queue[0];
      const next = Math.min(3, game.players[b.owner].era + 1) as 1 | 2 | 3;
      const need = item === "era" ? ERAS[next].researchS : UNITS[item].trainS;
      this.bar(g, x + 4, y + S - 5, S - 8, Math.min(1, b.qTime / (need || 1)), 0x7fb8ff);
    }
  }

  private bar(g: Graphics, x: number, y: number, w: number, k: number, col?: number) {
    g.rect(x, y, w, 4).fill({ color: 0x000000, alpha: 0.55 });
    g.rect(x, y, w * Math.max(0, Math.min(1, k)), 4).fill(
      col ?? (k > 0.45 ? this.look.hpGood : this.look.hpBad),
    );
  }

  private drawUnit(g: Graphics, u: Unit, alpha: number, selected: boolean) {
    const L = this.look;
    const x = (u.px + (u.x - u.px) * alpha) * T;
    const y = (u.py + (u.y - u.py) * alpha) * T;
    const team = L.team[u.owner];
    const moving = Math.hypot(u.x - u.px, u.y - u.py) > 0.001;
    const bob = moving ? Math.sin(performance.now() / 90 + u.id) * 1.2 : 0;
    g.ellipse(x, y + 6, 8, 3.5).fill({ color: 0x000000, alpha: 0.28 });
    if (selected)
      g.ellipse(x, y + 6, 11, 5).stroke({
        width: 2,
        color: u.owner === 0 ? L.select : L.enemySelect,
      });
    const set = this.art?.units;
    const frames = set
      ? u.owner === 1 && u.kind !== "villager"
        ? set.redcoat
        : u.kind === "villager"
          ? set.villager
          : u.kind === "khukuri"
            ? set.swordsman
            : set.archer
      : undefined;
    if (frames) {
      // Picture unit on a team-coloured disc: walks through its frames while
      // moving, shows its last (striking) frame while fighting.
      g.ellipse(x, y + 6, 7, 3).fill({ color: team, alpha: 0.75 });
      const sp = this.pooled(this.unitArt, this.nUnit++);
      const fighting = u.kind !== "villager" && u.swingT < 0.22;
      const i = fighting
        ? frames.length - 1
        : moving
          ? Math.floor(performance.now() / 140 + u.id) % frames.length
          : 0;
      const tex = frames[i];
      sp.texture = tex;
      const k = 27 / tex.height;
      sp.scale.set(Math.cos(u.dir) < 0 ? -k : k, k);
      sp.position.set(x, y + 7);
      if (u.hp < u.maxHp || selected) this.bar(g, x - 8, y - 26, 16, u.hp / u.maxHp);
      return;
    }
    const cx = Math.cos(u.dir);
    const cy = Math.sin(u.dir);
    const hand = { x: x + cx * 6, y: y - 2 + cy * 3 + bob };
    if (u.kind === "villager" && u.carry && u.carry.amount > 0.5) {
      // Doko basket on the back.
      const bx = x - cx * 5;
      g.poly([
        bx - 5,
        y - 9 + bob,
        bx + 5,
        y - 9 + bob,
        bx + 3,
        y + 1 + bob,
        bx - 3,
        y + 1 + bob,
      ]).fill(0x8a5a2b);
      const load =
        u.carry.res === "timber"
          ? 0x6b4426
          : u.carry.res === "stone"
            ? L.stone
            : u.carry.res === "rice"
              ? L.riceRipe
              : 0xffffff;
      g.ellipse(bx, y - 9 + bob, 5, 2.5).fill(load);
    }
    // Body and head.
    const bodyCol = u.kind === "villager" ? mix(team, 0xe8dcc0, 0.55) : team;
    g.roundRect(x - 5, y - 6 + bob, 10, 11, 4).fill(bodyCol);
    g.circle(x, y - 10 + bob, 4.2).fill(L.skin);
    if (u.owner === 0) {
      // Dhaka-style topi for soldiers, a plain cap for villagers.
      g.roundRect(x - 4.5, y - 15.5 + bob, 9, 4, 1.5).fill(
        u.kind === "villager" ? 0xf1e6cf : 0x2a2a2a,
      );
    } else {
      g.rect(x - 4, y - 19 + bob, 8, 6).fill(L.hat);
    }
    if (u.kind === "khukuri") {
      const swing = u.swingT < 0.22 ? (0.22 - u.swingT) * 9 : 0;
      const a = u.dir - 0.9 + swing;
      const tipX = hand.x + Math.cos(a) * 9;
      const tipY = hand.y + Math.sin(a) * 9;
      if (u.owner === 0)
        g.moveTo(hand.x, hand.y)
          .quadraticCurveTo(
            hand.x + Math.cos(a + 0.6) * 6,
            hand.y + Math.sin(a + 0.6) * 6,
            tipX,
            tipY,
          )
          .stroke({ width: 2.5, color: L.steel });
      else
        g.moveTo(hand.x, hand.y)
          .lineTo(hand.x + Math.cos(u.dir) * 12, hand.y + Math.sin(u.dir) * 12)
          .stroke({ width: 2, color: L.steel });
    } else if (u.kind === "archer") {
      if (u.owner === 0) {
        const a = u.dir;
        g.arc(hand.x, hand.y, 7, a - 1.1, a + 1.1).stroke({ width: 2, color: 0x6b4426 });
        g.moveTo(hand.x + Math.cos(a - 1.1) * 7, hand.y + Math.sin(a - 1.1) * 7)
          .lineTo(hand.x + Math.cos(a + 1.1) * 7, hand.y + Math.sin(a + 1.1) * 7)
          .stroke({ width: 0.8, color: 0xf1e6cf });
      } else
        g.moveTo(hand.x - cx * 4, hand.y - cy * 4)
          .lineTo(hand.x + cx * 12, hand.y + cy * 12)
          .stroke({ width: 2.2, color: 0x2b2b2b });
    } else if (u.order.kind === "gather" || u.order.kind === "build" || u.order.kind === "farm") {
      if (u.swingT < 0.5) {
        const a = u.dir - 0.5 + Math.sin(performance.now() / 120 + u.id) * 0.6;
        g.moveTo(hand.x, hand.y)
          .lineTo(hand.x + Math.cos(a) * 8, hand.y + Math.sin(a) * 8)
          .stroke({ width: 2, color: 0x5a3b22 });
      }
    }
    if (u.hp < u.maxHp || selected) this.bar(g, x - 8, y - 24, 16, u.hp / u.maxHp);
  }

  private drawFx(dt: number) {
    const g = this.fxG;
    g.clear();
    this.fx = this.fx.filter((f) => (f.age += dt) < f.life);
    for (const f of this.fx) {
      const k = f.age / f.life;
      if (f.kind === "arrow") {
        const x = (f.fx + (f.tx - f.fx) * k) * T;
        const y = (f.fy + (f.ty - f.fy) * k) * T - Math.sin(k * Math.PI) * 10;
        const a = Math.atan2(f.ty - f.fy, f.tx - f.fx);
        g.moveTo(x - Math.cos(a) * 6, y - Math.sin(a) * 6)
          .lineTo(x, y)
          .stroke({ width: 1.5, color: f.color });
      } else if (f.kind === "hit") {
        g.circle(f.tx * T, f.ty * T - 4, 3 + k * 4).stroke({
          width: 1.5,
          color: f.color,
          alpha: 1 - k,
        });
      } else if (f.kind === "die") {
        g.circle(f.fx * T, f.fy * T, 4 + k * 14).fill({ color: f.color, alpha: 0.45 * (1 - k) });
      } else if (f.kind === "dust") {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          g.circle(
            f.fx * T + Math.cos(a) * k * 30,
            f.fy * T + Math.sin(a) * k * 20,
            5 * (1 - k),
          ).fill({ color: f.color, alpha: 0.5 * (1 - k) });
        }
      }
    }
  }

  private drawMiniBase(g: Game) {
    const L = this.look;
    const m = this.miniRect();
    const b = this.miniBase;
    b.clear();
    b.rect(m.x - 2, m.y - 2, m.w + 4, m.h + 4).fill({ color: L.minimapBg, alpha: 0.85 });
    for (let y = 0; y < g.map.h; y++)
      for (let x = 0; x < g.map.w; x++) {
        const t = tileAt(g.map, x, y)!;
        const c =
          t.terrain === "water"
            ? L.water
            : t.terrain === "forest"
              ? L.treeDark
              : t.terrain === "rock"
                ? L.rock
                : L.ground[t.elev];
        b.rect(m.x + x * m.s, m.y + y * m.s, m.s, m.s).fill(c);
      }
  }

  private drawMiniDyn(g: Game) {
    const L = this.look;
    const m = this.miniRect();
    const d = this.miniDyn;
    d.clear();
    for (const b of g.buildings.values())
      d.rect(m.x + b.tx * m.s, m.y + b.ty * m.s, b.size * m.s, b.size * m.s).fill(L.team[b.owner]);
    for (const u of g.units.values())
      d.rect(m.x + u.x * m.s - 1, m.y + u.y * m.s - 1, 2.5, 2.5).fill(
        u.owner === 0 ? 0xffffff : L.team[1],
      );
    const vw = this.width() / this.cam.z / T;
    const vh = this.height() / this.cam.z / T;
    d.rect(m.x + (this.cam.x / T) * m.s, m.y + (this.cam.y / T) * m.s, vw * m.s, vh * m.s).stroke({
      width: 1,
      color: 0xffffff,
      alpha: 0.9,
    });
  }

  private drawBox() {
    const g = this.boxG;
    g.clear();
    if (!this.boxStart || !this.boxNow) return;
    const x = Math.min(this.boxStart.x, this.boxNow.x);
    const y = Math.min(this.boxStart.y, this.boxNow.y);
    g.rect(
      x,
      y,
      Math.abs(this.boxNow.x - this.boxStart.x),
      Math.abs(this.boxNow.y - this.boxStart.y),
    )
      .fill({ color: this.look.select, alpha: 0.12 })
      .stroke({ width: 1.5, color: this.look.select });
  }
}
