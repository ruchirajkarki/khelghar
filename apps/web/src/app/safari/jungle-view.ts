/**
 * PixiJS drawing for the Chitwan safari: sal forest, elephant grass, the
 * river, and the animals, seen from the jeep. It knows nothing about the
 * rules: the game gives it a function that returns the trail, the ride time
 * and where the camera points, and it draws that. Colours come from the
 * theme (look.ts). All art is drawn in code.
 *
 * The same Scene class also draws album photos: it is drawn at the photo's
 * moment off screen and the frame is cut out as an image.
 */

import {
  FRAME_H,
  FRAME_W,
  judgeShot,
  type Placed,
  SCROLL,
  type Shot,
  type SpeciesId,
  type Trail,
  VIEW_H,
  VIEW_W,
  visibleAt,
} from "@khelghar/safari";
import type { Theme } from "@khelghar/themes";
import { Application, Container, Graphics, Rectangle, Sprite, type Texture } from "pixi.js";
import { loadArtAnims } from "@/lib/art/images";
import { type SafariLook, safariLook } from "./look";

export interface ViewFrame {
  /** ms into the ride, or null before it starts (the jungle idles). */
  t: number | null;
  trail: Trail | null;
  /** Where the camera points, in scene units, or null to hide the viewfinder. */
  aim: { x: number; y: number } | null;
}

/** Repeatable pseudo-random number for an integer (for tree sizes etc.). */
function hash(i: number) {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Which picture set stands in for which animal. */
const ART_FOR: Partial<Record<SpeciesId, string>> = {
  rhino: "rhino",
  tiger: "tiger",
  chital: "deer",
  peafowl: "peacock",
  mugger: "croc",
  gharial: "croc",
};
/** The frame shown at an animal's best moment (a fanned tail, a grazing deer). */
const BEST_FRAME: Partial<Record<SpeciesId, number>> = { peafowl: 2, chital: 1 };

const GRASS_TOP = 232;
const BANK_TOP = 418;
const WATER_TOP = 440;

/** Draws one moment of the jungle into its own container (scene units). */
export class Scene {
  readonly root = new Container();
  private back = new Graphics();
  private beasts = new Graphics();
  private front = new Graphics();
  private river = new Graphics();
  private swimmers = new Graphics();
  private ripples = new Graphics();

  /** Animal pictures (lib/art/images.ts) drawn over the code-drawn layers. */
  private beastArt = new Container();
  private swimmerArt = new Container();
  private beastPool: Sprite[] = [];
  private shown = 0;
  art: Partial<Record<SpeciesId, Texture[]>> | null = null;

  constructor(private look: SafariLook) {
    this.root.addChild(
      this.back,
      this.beasts,
      this.beastArt,
      this.front,
      this.river,
      this.swimmers,
      this.swimmerArt,
      this.ripples,
    );
  }

  /**
   * Put an animal picture in place of the drawn one, if there is one. The
   * pictures face left; at its best moment a peacock fans its tail and a deer
   * grazes, otherwise the frames step as it walks.
   */
  private picture(
    layer: Container,
    id: SpeciesId,
    p: Placed,
    left: boolean,
    wave: number,
  ): boolean {
    const frames = this.art?.[id];
    if (!frames) return false;
    let sp = this.beastPool[this.shown];
    if (!sp) {
      sp = new Sprite();
      sp.anchor.set(0.5, 0.62);
      this.beastPool.push(sp);
    }
    this.shown++;
    layer.addChild(sp);
    const best = BEST_FRAME[id];
    const i =
      p.pose > 0.82 && best !== undefined
        ? best
        : Math.floor(p.progress * 24 + wave * 2) % frames.length;
    const tex = frames[i];
    sp.texture = tex;
    const k = (p.w * 1.15) / tex.width;
    sp.scale.set(left ? k : -k, k);
    sp.position.set(p.x, p.y);
    sp.alpha = p.alpha;
    sp.visible = true;
    return true;
  }

  setLook(look: SafariLook) {
    this.look = look;
  }

  /** Draw the jungle at ride time t (ms). idleClock moves things gently when no ride is on. */
  draw(trail: Trail | null, t: number | null, idleClock: number) {
    const L = this.look;
    const time = t ?? idleClock * 0.25;
    const off = (SCROLL * time) / 1000;
    const wave = (t ?? idleClock) / 1000;
    for (const g of [this.back, this.beasts, this.front, this.river, this.swimmers, this.ripples])
      g.clear();
    this.beastArt.removeChildren();
    this.swimmerArt.removeChildren();
    this.shown = 0;

    // Sky, in bands.
    const b = this.back;
    const bands = 32;
    for (let i = 0; i < bands; i++) {
      const y0 = (i * GRASS_TOP) / bands;
      b.rect(0, y0, VIEW_W, GRASS_TOP / bands + 1).fill(
        mixColor(L.skyTop, L.skyBottom, i / (bands - 1)),
      );
    }
    b.circle(780, 70, L.night ? 22 : 30).fill({ color: L.sun, alpha: L.night ? 0.9 : 0.85 });
    if (L.night) {
      for (let i = 0; i < 40; i++) {
        b.circle(hash(i) * VIEW_W, hash(i + 99) * 150, 1.2).fill({ color: L.sun, alpha: 0.6 });
      }
    }

    // Far hills (the Chure range), slow parallax.
    const hillOff = off * 0.12;
    b.moveTo(0, GRASS_TOP);
    for (let x = 0; x <= VIEW_W; x += 20) {
      const wx = x + hillOff;
      b.lineTo(x, 120 + Math.sin(wx / 160) * 18 + Math.sin(wx / 61) * 8);
    }
    b.lineTo(VIEW_W, GRASS_TOP).closePath().fill(L.hills);

    // Morning mist over the far hills.
    for (let i = 0; i < 6; i++)
      b.rect(0, 120 + i * 10, VIEW_W, GRASS_TOP - 120 - i * 10).fill({
        color: L.skyBottom,
        alpha: 0.05,
      });
    // Sal forest: rows of round crowns, two depths.
    this.forest(b, off * 0.45, 70, 150, 34, L.canopyDark, 0.9);
    this.forest(b, off, 150, 110, 52, L.canopy, 1);

    // Grassland.
    b.rect(0, GRASS_TOP, VIEW_W, BANK_TOP - GRASS_TOP).fill(L.grassFar);
    b.rect(0, GRASS_TOP + 60, VIEW_W, BANK_TOP - GRASS_TOP - 60).fill({
      color: L.grass,
      alpha: 0.75,
    });
    this.tufts(b, off * 0.8, GRASS_TOP + 8, 26, 28, L.grass, wave, 101);

    // Animals in the trees and the grass, back to front.
    const seen = trail ? visibleAt(trail, t ?? -1) : [];
    const land = seen.filter((v) => v.at.y < BANK_TOP).sort((a, b2) => a.at.y - b2.at.y);
    for (const { sighting, at } of land) {
      if (!this.picture(this.beastArt, sighting.species, at, sighting.facingLeft, wave))
        drawAnimal(this.beasts, L, sighting.species, at, sighting.facingLeft, wave);
    }

    // Tall elephant grass in front (hides feet, makes the tiger hard to spot).
    this.tufts(this.front, off, 402, 24, 24, L.grassLight, wave, 202);
    this.tufts(this.front, off * 1.05, 414, 34, 18, L.grass, wave, 303);

    // River bank and the Rapti.
    const r = this.river;
    r.rect(0, BANK_TOP, VIEW_W, WATER_TOP - BANK_TOP).fill(L.bank);
    r.rect(0, WATER_TOP, VIEW_W, VIEW_H - WATER_TOP).fill(L.water);
    // Deeper water further out, a bright line where it meets the bank.
    for (let i = 0; i < 5; i++)
      r.rect(0, WATER_TOP + 30 + i * 18, VIEW_W, VIEW_H - WATER_TOP).fill({
        color: L.jeepDark,
        alpha: 0.03,
      });
    r.rect(0, WATER_TOP, VIEW_W, 2).fill({ color: L.waterLight, alpha: 0.5 });
    // Reflection of the trees on the water, broken into strips.
    for (let i = 0; i < 6; i++)
      r.rect(0, WATER_TOP + 3 + i * 6, VIEW_W, 3).fill({
        color: L.canopyDark,
        alpha: 0.1 - i * 0.015,
      });
    for (let i = 0; i < 14; i++) {
      const x = mod(hash(i + 7) * 1400 - off * 1.1, 1400) - 200;
      const y = WATER_TOP + 18 + hash(i + 50) * (VIEW_H - WATER_TOP - 30);
      r.moveTo(x, y)
        .lineTo(x + 40 + hash(i) * 50, y)
        .stroke({ width: 2, color: L.waterLight, alpha: 0.35 + 0.2 * Math.sin(wave * 2 + i) });
    }

    // Reeds and pebbles along the bank, and a sandbar in the river.
    for (let i = 0; i < 9; i++) {
      const x = mod(hash(i + 300) * 1500 - off, 1500) - 250;
      r.ellipse(x, WATER_TOP + 70 + hash(i + 301) * 60, 60 + hash(i + 302) * 70, 8).fill({
        color: L.bank,
        alpha: 0.55,
      });
    }
    this.tufts(r, off, WATER_TOP + 2, 40, 26, L.grassFar, wave, 404);
    for (let i = 0; i < 16; i++) {
      const x = mod(hash(i + 500) * 1200 - off, 1200) - 100;
      r.ellipse(x, BANK_TOP + 6 + hash(i + 501) * 14, 6 + hash(i) * 6, 3.5).fill({
        color: L.jeepDark,
        alpha: 0.35,
      });
    }

    const wet = seen.filter((v) => v.at.y >= BANK_TOP).sort((a, b2) => a.at.y - b2.at.y);
    for (const { sighting, at } of wet) {
      if (!this.picture(this.swimmerArt, sighting.species, at, sighting.facingLeft, wave))
        drawAnimal(this.swimmers, L, sighting.species, at, sighting.facingLeft, wave);
      if (sighting.species === "gharial" || sighting.species === "mugger") {
        // Water lapping over the body.
        this.ripples
          .ellipse(at.x, at.y + at.h * 0.35, at.w * 0.55, at.h * 0.3)
          .fill({ color: L.water, alpha: 0.55 * at.alpha });
      }
    }

    // The jeep's bonnet in the corner.
    const j = this.ripples;
    j.roundRect(-30, VIEW_H - 34, 190, 60, 18).fill(L.jeep);
    j.rect(-30, VIEW_H - 34, 190, 6).fill({ color: L.jeepDark, alpha: 0.8 });
    j.circle(120, VIEW_H - 14, 7).fill({ color: L.sun, alpha: 0.7 });
  }

  private forest(
    g: Graphics,
    off: number,
    baseY: number,
    spacing: number,
    size: number,
    color: number,
    alpha: number,
  ) {
    const first = Math.floor(off / spacing) - 1;
    for (let i = first; i < first + VIEW_W / spacing + 3; i++) {
      const x = i * spacing - off + hash(i) * spacing * 0.5;
      const s = size * (0.75 + hash(i + 3) * 0.5);
      const y = baseY - hash(i + 5) * 20;
      if (alpha === 1) {
        g.rect(x - 5, y, 10, GRASS_TOP - y + 10).fill(this.look.trunk);
      }
      g.circle(x, y, s).fill({ color, alpha });
      g.circle(x - s * 0.7, y + s * 0.3, s * 0.7).fill({ color, alpha });
      g.circle(x + s * 0.7, y + s * 0.25, s * 0.75).fill({ color, alpha });
    }
  }

  private tufts(
    g: Graphics,
    off: number,
    y: number,
    spacing: number,
    height: number,
    color: number,
    wave: number,
    salt: number,
  ) {
    const first = Math.floor(off / spacing) - 1;
    for (let i = first; i < first + VIEW_W / spacing + 3; i++) {
      const x = i * spacing - off + hash(i + salt) * spacing;
      const h = height * (0.6 + hash(i + salt + 1) * 0.6);
      const sway = Math.sin(wave * 1.5 + i) * 4;
      for (let k = -1; k <= 1; k++) {
        g.moveTo(x + k * 5, y + 10)
          .quadraticCurveTo(x + k * 7 + sway * 0.5, y - h * 0.5, x + k * 10 + sway, y - h)
          .stroke({ width: 3, color, cap: "round" });
      }
    }
  }
}

function mod(a: number, n: number) {
  return ((a % n) + n) % n;
}

function mixColor(a: number, b: number, t: number) {
  const ch = (c: number, s: number) => (c >> s) & 255;
  const m = (s: number) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * t);
  return (m(16) << 16) | (m(8) << 8) | m(0);
}

/**
 * Draw one animal. Local coordinates: u across (positive = where its head
 * is), v down, both in units of the animal's size.
 */
function drawAnimal(
  g: Graphics,
  L: SafariLook,
  id: SpeciesId,
  p: Placed,
  left: boolean,
  wave: number,
) {
  const c = L.animal(id);
  const a = p.alpha;
  const f = left ? -1 : 1;
  const X = (u: number) => p.x + f * u * p.w;
  const Y = (v: number) => p.y + v * p.h;
  const ell = (u: number, v: number, ru: number, rv: number, color: number, alpha = 1) =>
    g.ellipse(X(u), Y(v), Math.abs(ru * p.w), Math.abs(rv * p.h)).fill({ color, alpha: alpha * a });
  const circ = (u: number, v: number, r: number, color: number, alpha = 1) =>
    g.circle(X(u), Y(v), r * p.h).fill({ color, alpha: alpha * a });
  const line = (u1: number, v1: number, u2: number, v2: number, w: number, color: number) =>
    g
      .moveTo(X(u1), Y(v1))
      .lineTo(X(u2), Y(v2))
      .stroke({ width: Math.max(1, w * p.h), color, alpha: a, cap: "round" });
  const poly = (pts: [number, number][], color: number, alpha = 1) =>
    g.poly(pts.flatMap(([u, v]) => [X(u), Y(v)])).fill({ color, alpha: alpha * a });
  const step = Math.sin(p.progress * 60 + wave * 6);
  const pose = p.pose;
  const eye = (u: number, v: number, r = 0.035) => circ(u, v, r, 0x111111);

  const legs = (us: number[], top: number, len: number, w: number, color: number) => {
    us.forEach((u, i) => {
      const s = (i % 2 ? 1 : -1) * step * 0.04;
      line(u, top, u + s, top + len, w, color);
    });
  };

  switch (id) {
    case "chital": {
      legs([-0.28, -0.2, 0.18, 0.26], 0.05, 0.42, 0.07, c.dark);
      ell(-0.04, -0.02, 0.34, 0.22, c.body);
      ell(-0.04, 0.08, 0.28, 0.1, c.light);
      for (let i = 0; i < 9; i++)
        circ(-0.28 + (i % 5) * 0.12, -0.1 + Math.floor(i / 5) * 0.1, 0.03, c.detail, 0.9);
      const lift = pose * 0.12;
      line(0.24, -0.08, 0.34, -0.3 - lift, 0.1, c.body);
      ell(0.4, -0.34 - lift, 0.09, 0.09, c.body);
      ell(0.47, -0.3 - lift, 0.05, 0.05, c.dark);
      eye(0.41, -0.37 - lift);
      line(0.36, -0.42 - lift, 0.3, -0.62 - lift, 0.025, c.dark);
      line(0.33, -0.52 - lift, 0.24, -0.58 - lift, 0.02, c.dark);
      line(0.4, -0.42 - lift, 0.42, -0.62 - lift, 0.025, c.dark);
      ell(0.32, -0.42 - lift, 0.04, 0.025 + pose * 0.02, c.body);
      ell(-0.38, -0.12, 0.04, 0.06, c.detail);
      break;
    }
    case "boar": {
      legs([-0.3, -0.18, 0.12, 0.24], 0.12, 0.32, 0.08, c.dark);
      ell(-0.05, 0, 0.38, 0.28, c.body);
      poly(
        [
          [-0.3, -0.25],
          [0.2, -0.3],
          [0.1, -0.2],
          [-0.3, -0.15],
        ],
        c.dark,
      );
      const lift = pose * 0.1;
      ell(0.32, -0.02 - lift, 0.16, 0.18, c.body);
      ell(0.47, 0.04 - lift, 0.05, 0.08, c.light);
      line(0.42, 0.06 - lift, 0.48, -0.06 - lift, 0.03, c.detail);
      eye(0.34, -0.08 - lift);
      ell(0.22, -0.2 - lift, 0.04, 0.06, c.dark);
      line(-0.42, -0.05, -0.48, 0.1, 0.03, c.dark);
      break;
    }
    case "rhino": {
      legs([-0.3, -0.18, 0.12, 0.24], 0.15, 0.32, 0.13, c.dark);
      ell(-0.05, -0.02, 0.4, 0.32, c.body);
      ell(-0.05, 0.14, 0.34, 0.12, c.dark, 0.35);
      // Skin folds, like armour plates.
      line(-0.16, -0.3, -0.2, 0.25, 0.025, c.dark);
      line(0.12, -0.3, 0.16, 0.25, 0.025, c.dark);
      ell(-0.28, -0.05, 0.04, 0.05, c.light, 0.6);
      const lift = pose * 0.18;
      ell(0.38, 0.05 - lift, 0.16, 0.16, c.body);
      ell(0.5, 0.1 - lift, 0.06, 0.08, c.light);
      poly(
        [
          [0.47, -0.02 - lift],
          [0.52, -0.22 - lift],
          [0.55, 0 - lift],
        ],
        c.detail,
      );
      eye(0.38, -0.02 - lift, 0.025);
      ell(0.3, -0.12 - lift, 0.03, 0.06, c.dark);
      line(-0.44, -0.05, -0.46, 0.1, 0.02, c.dark);
      break;
    }
    case "gaur": {
      legs([-0.3, -0.18, 0.12, 0.24], 0.15, 0.3, 0.1, c.dark);
      legs([-0.3, -0.18, 0.12, 0.24], 0.32, 0.13, 0.1, c.detail);
      ell(-0.05, 0, 0.38, 0.3, c.body);
      ell(0.12, -0.24, 0.2, 0.14, c.body); // shoulder hump
      const lift = pose * 0.12;
      ell(0.4, -0.02 - lift, 0.13, 0.15, c.body);
      ell(0.48, 0.06 - lift, 0.05, 0.06, c.light);
      line(0.36, -0.16 - lift, 0.28, -0.28 - lift, 0.04, c.detail);
      line(0.42, -0.16 - lift, 0.5, -0.28 - lift, 0.04, c.detail);
      eye(0.42, -0.06 - lift);
      if (pose > 0.6) eye(0.36, -0.06 - lift);
      line(-0.42, -0.05, -0.45, 0.2, 0.025, c.dark);
      break;
    }
    case "sloth-bear": {
      const up = pose > 0.55;
      if (up) {
        line(-0.05, 0.2, -0.08, 0.5, 0.14, c.body);
        line(0.08, 0.2, 0.1, 0.5, 0.14, c.body);
        ell(0, -0.05, 0.22, 0.4, c.body);
        poly(
          [
            [-0.12, -0.25],
            [0, -0.1],
            [0.12, -0.25],
            [0.08, -0.25],
            [0, -0.15],
            [-0.08, -0.25],
          ],
          c.detail,
        );
        line(-0.15, -0.2, -0.3, -0.4, 0.09, c.body);
        line(0.15, -0.2, 0.3, -0.4, 0.09, c.body);
        ell(0.02, -0.5, 0.15, 0.16, c.body);
        ell(0.08, -0.44, 0.08, 0.07, c.light);
        eye(0.02, -0.54);
        ell(-0.08, -0.62, 0.05, 0.05, c.body);
      } else {
        legs([-0.28, -0.18, 0.12, 0.22], 0.12, 0.34, 0.12, c.body);
        ell(-0.05, 0, 0.38, 0.32, c.body);
        for (let i = 0; i < 6; i++)
          line(-0.35 + i * 0.12, -0.28, -0.38 + i * 0.12, -0.36, 0.04, c.dark);
        ell(0.36, 0.0, 0.15, 0.17, c.body);
        ell(0.47, 0.06, 0.07, 0.08, c.light);
        poly(
          [
            [0.15, 0.05],
            [0.22, 0.18],
            [0.29, 0.05],
          ],
          c.detail,
        );
        eye(0.38, -0.06);
      }
      break;
    }
    case "tiger": {
      legs([-0.3, -0.2, 0.14, 0.24], 0.12, 0.36, 0.08, c.body);
      ell(-0.05, 0, 0.38, 0.26, c.body);
      ell(-0.05, 0.14, 0.3, 0.08, c.light);
      for (let i = 0; i < 7; i++) {
        const u = -0.32 + i * 0.09;
        line(u, -0.24, u - 0.03, 0.0, 0.035, c.detail);
      }
      // Tail.
      g.moveTo(X(-0.4), Y(-0.05))
        .quadraticCurveTo(X(-0.55), Y(0.2), X(-0.5 + Math.sin(wave * 2) * 0.03), Y(0.4))
        .stroke({ width: 0.06 * p.h, color: c.body, alpha: a, cap: "round" });
      ell(0.4, -0.12, 0.15, 0.22, c.body);
      ell(0.47, -0.04, 0.08, 0.09, c.light);
      circ(0.32, -0.32, 0.06, c.body);
      circ(0.46, -0.32, 0.06, c.body);
      line(0.38, -0.28, 0.4, -0.18, 0.025, c.detail);
      // Looking at you: both eyes, bright.
      const glint = 0.5 + pose * 0.5;
      circ(0.36, -0.16, 0.035, 0xe8d060, glint);
      if (pose > 0.4) circ(0.46, -0.16, 0.035, 0xe8d060, glint);
      eye(0.36, -0.16, 0.015);
      if (pose > 0.4) eye(0.46, -0.16, 0.015);
      break;
    }
    case "leopard": {
      // On a branch, lying along it.
      g.moveTo(X(-0.9), Y(0.45))
        .lineTo(X(0.9), Y(0.55))
        .stroke({ width: 0.25 * p.h, color: L.trunk, alpha: a, cap: "round" });
      ell(-0.02, 0.12, 0.38, 0.3, c.body);
      for (let i = 0; i < 10; i++)
        circ(-0.3 + (i % 5) * 0.14, 0 + Math.floor(i / 5) * 0.2, 0.05, c.detail, 0.8);
      line(-0.38, 0.2, -0.42, 0.9 + Math.sin(wave * 2) * 0.1, 0.08, c.body);
      const down = pose * 0.25;
      ell(0.42, 0.0 + down, 0.13, 0.32, c.body);
      ell(0.47, 0.12 + down, 0.07, 0.14, c.light);
      circ(0.36, -0.28 + down, 0.1, c.body);
      circ(0.5, -0.28 + down, 0.1, c.body);
      circ(0.38, -0.02 + down, 0.06, 0xd8c050);
      circ(0.49, -0.02 + down, 0.06, 0xd8c050);
      eye(0.38, -0.02 + down, 0.025);
      eye(0.49, -0.02 + down, 0.025);
      break;
    }
    case "peafowl": {
      // The train; fanned out at the best moment.
      const fan = pose;
      if (fan > 0.15) {
        const n = 11;
        for (let i = 0; i < n; i++) {
          const ang = Math.PI * (0.15 + 0.7 * (i / (n - 1)));
          const r = 0.55 * fan;
          const u = -0.05 - Math.cos(ang) * r * 0.9;
          const v = -0.05 - Math.sin(ang) * r * 1.2;
          line(-0.05, 0.0, u, v, 0.08, c.light);
          circ(u, v, 0.06 * fan, c.detail);
          circ(u, v, 0.03 * fan, c.dark);
        }
      } else {
        poly(
          [
            [-0.1, 0.05],
            [-0.55, 0.2],
            [-0.55, 0.28],
            [-0.1, 0.15],
          ],
          c.light,
        );
      }
      line(-0.05, 0.15, -0.08, 0.45, 0.03, 0x8a7a5a);
      line(0.05, 0.15, 0.07, 0.45, 0.03, 0x8a7a5a);
      ell(0, 0.05, 0.16, 0.14, c.body);
      line(0.08, 0.0, 0.18, -0.3, 0.09, c.body);
      circ(0.2, -0.33, 0.06, c.body);
      circ(0.23, -0.34, 0.015, 0xffffff);
      line(0.27, -0.32, 0.32, -0.3, 0.02, 0x8a7a5a);
      for (let i = 0; i < 3; i++) line(0.19, -0.38, 0.14 + i * 0.05, -0.5, 0.012, c.body);
      break;
    }
    case "florican": {
      const jump = pose * 0.6;
      line(-0.04, 0.15 - jump, -0.06, 0.45 - jump * (pose > 0.3 ? 0.6 : 1), 0.03, c.detail);
      line(0.05, 0.15 - jump, 0.07, 0.45 - jump * (pose > 0.3 ? 0.6 : 1), 0.03, c.detail);
      if (pose > 0.3) {
        poly(
          [
            [-0.05, -0.05 - jump],
            [-0.55, -0.35 - jump],
            [-0.4, 0.05 - jump],
          ],
          c.light,
        );
        poly(
          [
            [0.05, -0.05 - jump],
            [0.4, -0.4 - jump],
            [0.3, 0.05 - jump],
          ],
          c.light,
        );
      }
      ell(0, 0.0 - jump, 0.24, 0.18, c.body);
      ell(-0.12, 0.0 - jump, 0.12, 0.08, c.light);
      line(0.12, -0.08 - jump, 0.2, -0.32 - jump, 0.08, c.body);
      circ(0.22, -0.36 - jump, 0.06, c.body);
      for (let i = 0; i < 3; i++)
        line(0.2, -0.4 - jump, 0.14 + i * 0.04, -0.5 - jump, 0.015, c.body);
      line(0.27, -0.35 - jump, 0.34, -0.33 - jump, 0.02, c.detail);
      break;
    }
    case "adjutant": {
      line(-0.04, 0.15, -0.06, 0.5, 0.035, 0x9a9a9a);
      line(0.06, 0.15, 0.08, 0.5, 0.035, 0x9a9a9a);
      if (pose > 0.35) {
        poly(
          [
            [-0.05, -0.12],
            [-0.75 * pose, -0.25],
            [-0.65 * pose, 0.05],
            [-0.05, 0.1],
          ],
          c.body,
        );
        poly(
          [
            [0.05, -0.12],
            [0.6 * pose, -0.3],
            [0.55 * pose, 0.0],
            [0.05, 0.1],
          ],
          c.body,
        );
      }
      ell(0, 0.0, 0.22, 0.17, c.body);
      ell(0.04, 0.1, 0.16, 0.07, c.light);
      line(0.1, -0.08, 0.14, -0.32, 0.07, c.detail);
      circ(0.15, -0.36, 0.06, c.detail);
      poly(
        [
          [0.17, -0.38],
          [0.48, -0.26],
          [0.17, -0.32],
        ],
        0xb8a070,
      );
      eye(0.15, -0.38, 0.015);
      break;
    }
    case "kingfisher": {
      const dive = pose;
      const dv = dive * 0.5;
      ell(0, dv, 0.3, 0.3, c.body);
      ell(0.05, 0.1 + dv, 0.22, 0.18, c.light);
      const flap = Math.sin(wave * 30) * 0.3;
      poly(
        [
          [-0.1, dv - 0.05],
          [-0.35, dv - 0.5 - flap],
          [0.1, dv - 0.1],
        ],
        c.dark,
      );
      circ(0.25, dv - 0.12, 0.2, c.body);
      poly(
        [
          [0.38, dv - 0.16],
          [0.75, dv + 0.05 + dive * 0.3],
          [0.38, dv - 0.05],
        ],
        c.detail,
      );
      eye(0.28, dv - 0.17, 0.06);
      if (dive > 0.6) {
        g.ellipse(X(0.3), p.y + p.h * 1.4, p.w * 0.8, p.h * 0.2).stroke({
          width: 2,
          color: L.waterLight,
          alpha: a * dive,
        });
      }
      break;
    }
    case "mugger": {
      ell(-0.05, 0.05, 0.42, 0.3, c.body);
      for (let i = 0; i < 8; i++) circ(-0.35 + i * 0.09, -0.18, 0.05, c.dark);
      poly(
        [
          [-0.42, 0],
          [-0.75, 0.15],
          [-0.42, 0.25],
        ],
        c.body,
      );
      ell(-0.05, 0.22, 0.36, 0.1, c.light, 0.7);
      const gape = pose * 0.35;
      // Lower jaw, then the upper jaw lifting open.
      poly(
        [
          [0.3, 0.1],
          [0.62, 0.18],
          [0.3, 0.25],
        ],
        c.body,
      );
      poly(
        [
          [0.3, -0.12],
          [0.62, 0.08 - gape * 0.8],
          [0.3, 0.08],
        ],
        c.body,
      );
      if (gape > 0.08)
        poly(
          [
            [0.32, 0.08],
            [0.58, 0.08 - gape * 0.6],
            [0.58, 0.18],
          ],
          0xe8c8a8,
        );
      eye(0.33, -0.14, 0.05);
      legs([-0.25, 0.2], 0.2, 0.18, 0.1, c.dark);
      break;
    }
    case "gharial": {
      ell(-0.1, 0.1, 0.38, 0.35, c.body);
      for (let i = 0; i < 6; i++) circ(-0.35 + i * 0.1, -0.2, 0.08, c.dark);
      const raise = pose * 1.2;
      // The long thin snout, with the bump at the tip.
      line(0.25, 0.0, 0.62, -raise * 0.5, 0.18, c.body);
      circ(0.62, -raise * 0.5, 0.13, c.dark);
      circ(0.3, -0.18, 0.12, c.body);
      eye(0.3, -0.22, 0.07);
      break;
    }
    case "macaque": {
      const up = pose * 0.15;
      g.moveTo(X(-0.9), Y(0.55))
        .lineTo(X(0.9), Y(0.5))
        .stroke({ width: 0.18 * p.h, color: L.trunk, alpha: a, cap: "round" });
      g.moveTo(X(-0.2), Y(0.3))
        .quadraticCurveTo(X(-0.5), Y(0.5), X(-0.45), Y(0.8))
        .stroke({ width: 0.06 * p.h, color: c.body, alpha: a });
      ell(0, 0.1 - up, 0.3, 0.32, c.body);
      ell(0.05, 0.18 - up, 0.18, 0.18, c.light, 0.6);
      circ(0.12, -0.3 - up, 0.17, c.body);
      ell(0.16, -0.27 - up, 0.1, 0.1, c.detail);
      eye(0.13, -0.3 - up, 0.025);
      eye(0.2, -0.3 - up, 0.025);
      line(0.1, 0.05 - up, 0.3, -0.05 - up * 2, 0.07, c.body);
      break;
    }
    case "langur": {
      g.moveTo(X(-0.9), Y(0.45))
        .lineTo(X(0.9), Y(0.5))
        .stroke({ width: 0.14 * p.h, color: L.trunk, alpha: a, cap: "round" });
      const curl = pose;
      g.moveTo(X(-0.15), Y(0.3))
        .bezierCurveTo(
          X(-0.4),
          Y(0.6),
          X(-0.6 + curl * 0.3),
          Y(0.95 - curl * 0.4),
          X(-0.3 + curl * 0.15),
          Y(0.95 - curl * 0.6),
        )
        .stroke({ width: 0.05 * p.h, color: c.body, alpha: a, cap: "round" });
      ell(0, 0.1, 0.28, 0.3, c.body);
      ell(0.04, 0.18, 0.16, 0.16, c.light, 0.7);
      circ(0.1, -0.3, 0.15, c.light);
      ell(0.14, -0.28, 0.09, 0.1, c.detail);
      circ(0.15, -0.31, 0.018, 0xd8d0a0);
      circ(0.2, -0.31, 0.018, 0xd8d0a0);
      break;
    }
  }
}

/** The live view: a Scene scaled to the page, with the viewfinder and the flash. */
export class JungleView {
  private app = new Application();
  private scene: Scene;
  private photoScene: Scene;
  private overlay = new Graphics();
  private ready = false;
  private destroyed = false;
  private idleClock = 0;
  private flashUntil = 0;
  private look: SafariLook;

  constructor(
    theme: Theme,
    private getFrame: () => ViewFrame,
  ) {
    this.look = safariLook(theme);
    this.scene = new Scene(this.look);
    this.photoScene = new Scene(this.look);
  }

  async mount(el: HTMLElement) {
    await this.app.init({
      resizeTo: el,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      preserveDrawingBuffer: false,
    });
    if (this.destroyed) {
      this.app.destroy(true);
      return;
    }
    el.appendChild(this.app.canvas);
    this.app.canvas.style.touchAction = "none";
    this.app.canvas.style.display = "block";
    this.app.stage.addChild(this.scene.root, this.overlay);
    this.app.renderer.on("resize", () => this.layout());
    this.app.ticker.add((tk) => this.tick(tk.deltaMS));
    this.ready = true;
    this.layout();
    void loadArtAnims("safari", ["rhino", "tiger", "deer", "peacock", "croc"] as const).then(
      (a) => {
        if (this.destroyed) return;
        const art: Partial<Record<SpeciesId, Texture[]>> = {};
        for (const [id, name] of Object.entries(ART_FOR) as [SpeciesId, keyof typeof a][]) {
          const f = a[name];
          if (f) art[id] = f;
        }
        this.scene.art = art;
        this.photoScene.art = art;
      },
    );
  }

  destroy() {
    this.destroyed = true;
    if (this.ready) this.app.destroy(true, { children: true });
  }

  setTheme(theme: Theme) {
    this.look = safariLook(theme);
    this.scene.setLook(this.look);
    this.photoScene.setLook(this.look);
  }

  /** The white flash of a photo. */
  flash() {
    this.flashUntil = performance.now() + 160;
  }

  /** Cut a photo out of the jungle at its moment, as an image URL. */
  async photo(trail: Trail, shot: Shot): Promise<string | null> {
    if (!this.ready) return null;
    this.photoScene.draw(trail, shot.t, 0);
    const frame = new Rectangle(shot.x - FRAME_W / 2, shot.y - FRAME_H / 2, FRAME_W, FRAME_H);
    try {
      return await this.app.renderer.extract.base64({
        target: this.photoScene.root,
        frame,
        resolution: 1,
      });
    } catch {
      return null;
    }
  }

  private layout() {
    const { width } = this.app.screen;
    const s = width / VIEW_W;
    this.scene.root.scale.set(s);
    this.overlay.scale.set(s);
  }

  private tick(dt: number) {
    if (!this.ready) return;
    this.idleClock += dt;
    const f = this.getFrame();
    this.scene.draw(f.trail, f.t, this.idleClock);

    const o = this.overlay;
    o.clear();
    const L = this.look;
    if (f.aim && f.trail && f.t !== null) {
      const { x, y } = f.aim;
      const hit = judgeShot(f.trail, { t: f.t, x, y }).species !== null;
      const color = hit ? L.frameGood : L.frame;
      const x0 = x - FRAME_W / 2,
        y0 = y - FRAME_H / 2,
        x1 = x + FRAME_W / 2,
        y1 = y + FRAME_H / 2;
      const k = 26;
      const stroke = { width: 4, color, alpha: 0.95, cap: "round" as const };
      o.moveTo(x0, y0 + k)
        .lineTo(x0, y0)
        .lineTo(x0 + k, y0)
        .stroke(stroke);
      o.moveTo(x1 - k, y0)
        .lineTo(x1, y0)
        .lineTo(x1, y0 + k)
        .stroke(stroke);
      o.moveTo(x0, y1 - k)
        .lineTo(x0, y1)
        .lineTo(x0 + k, y1)
        .stroke(stroke);
      o.moveTo(x1 - k, y1)
        .lineTo(x1, y1)
        .lineTo(x1, y1 - k)
        .stroke(stroke);
      o.circle(x, y, 5).stroke({ width: 2, color, alpha: 0.8 });
    }
    const flash = this.flashUntil - performance.now();
    if (flash > 0)
      o.rect(0, 0, VIEW_W, VIEW_H).fill({ color: L.flash, alpha: (flash / 160) * 0.7 });
  }
}
