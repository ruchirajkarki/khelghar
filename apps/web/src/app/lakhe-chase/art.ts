/**
 * The runners and sweets, drawn in code (no image files).
 *
 * The Lakhe is drawn as the festival knows it: a red mask with big round
 * eyes, a gold crown and a great mane of dark hair, dancing with arms out.
 * Playful and a bit fierce, never gory. Kids who are caught put on a
 * smaller mask over their own clothes, so you can still tell who they are.
 *
 * Every figure is a Container of parts drawn once; the street view only
 * moves, bobs and sways them each frame.
 */

import type { SweetKind } from "@khelghar/lakhe-chase";
import { Container, Graphics, type Texture } from "pixi.js";
import { ArtActor } from "@/lib/art/actor";
import { type LcLook, mix } from "./look";

export interface Figure {
  root: Container;
  body: Container;
  legL: Graphics;
  legR: Graphics;
  shadow: Graphics;
  /** Glow under your own runner. */
  ring: Graphics;
  /** Dash streaks. */
  dash: Graphics;
}

function legs(look: LcLook, colour: number) {
  const make = () => new Graphics().roundRect(-2.2, 0, 4.4, 7, 2).fill(colour);
  return { legL: make(), legR: make() };
}

function base(look: LcLook, shadowW: number, legColour: number) {
  const root = new Container();
  const ring = new Graphics();
  const shadow = new Graphics().ellipse(0, 0, shadowW, shadowW * 0.42).fill(look.shadow);
  const dash = new Graphics();
  const body = new Container();
  const { legL, legR } = legs(look, legColour);
  legL.position.set(-3.5, 2);
  legR.position.set(3.5, 2);
  root.addChild(ring, shadow, dash, legL, legR, body);
  return { root, body, legL, legR, shadow, ring, dash };
}

/** The mask: front-facing, so it reads at a glance from above. */
function drawMask(g: Graphics, look: LcLook, s: number) {
  // Mane behind: shaggy spikes all round.
  const spikes = 18;
  const pts: number[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i / (spikes * 2)) * Math.PI * 2;
    const r = (i % 2 ? 11.5 : 15.5) * s;
    pts.push(Math.cos(a) * r, Math.sin(a) * r * 1.05 + 1.5 * s);
  }
  g.poly(pts).fill(look.mane);
  g.circle(0, 1.5 * s, 11 * s).fill(look.maneLight);
  g.circle(0, 2 * s, 9.5 * s).fill(look.mane);
  // Face.
  g.roundRect(-7.5 * s, -7 * s, 15 * s, 15.5 * s, 6 * s).fill(look.mask);
  g.roundRect(-7.5 * s, 3 * s, 15 * s, 5.5 * s, 4 * s).fill(look.maskShade);
  // Gold crown band with three points.
  g.rect(-8 * s, -9.5 * s, 16 * s, 3.2 * s).fill(look.gold);
  for (const x of [-5, 0, 5]) {
    g.poly([(x - 2) * s, -9.5 * s, x * s, -13.5 * s, (x + 2) * s, -9.5 * s]).fill(look.gold);
    g.circle(x * s, -8 * s, 0.9 * s).fill(look.mask);
  }
  // Big round eyes.
  for (const x of [-3.4, 3.4]) {
    g.circle(x * s, -1.8 * s, 2.9 * s).fill(look.fang);
    g.circle(x * s, -1.5 * s, 1.5 * s).fill(look.ink);
  }
  // Thick brows.
  g.poly([-6.5 * s, -5.6 * s, -1 * s, -4.4 * s, -1.2 * s, -3.6 * s, -6.5 * s, -4.4 * s]).fill(
    look.mane,
  );
  g.poly([6.5 * s, -5.6 * s, 1 * s, -4.4 * s, 1.2 * s, -3.6 * s, 6.5 * s, -4.4 * s]).fill(
    look.mane,
  );
  // Nose and a wide grin with two small fangs.
  g.circle(0, 1.2 * s, 1.3 * s).fill(look.maskShade);
  g.roundRect(-4.5 * s, 3.6 * s, 9 * s, 2.6 * s, 1.3 * s).fill(look.ink);
  g.poly([-3.2 * s, 6.2 * s, -2.4 * s, 3.4 * s, -1.6 * s, 6.2 * s]).fill(look.fang);
  g.poly([3.2 * s, 6.2 * s, 2.4 * s, 3.4 * s, 1.6 * s, 6.2 * s]).fill(look.fang);
}

/** The starting Lakhe: full costume. */
export function makeLakhe(look: LcLook): Figure {
  const f = base(look, 14, look.mane);
  const robe = new Graphics();
  // Arms out, holding the cloth wide: the Lakhe dance.
  robe
    .poly([-15, -4, -6, -9, 6, -9, 15, -4, 13, 0, 6, -3, 8, 7, -8, 7, -6, -3, -13, 0])
    .fill(look.maskShade);
  robe.poly([-6, -9, 6, -9, 8, 7, -8, 7]).fill(look.mask);
  robe.rect(-8, 2, 16, 2.4).fill(look.gold);
  robe.circle(-15, -2, 2.4).fill(look.mask);
  robe.circle(15, -2, 2.4).fill(look.mask);
  const head = new Graphics();
  drawMask(head, look, 1);
  head.position.set(0, -15);
  f.body.addChild(robe, head);
  return f;
}

/** A kid in their seat colour; caught kids wear a small mask. */
export function makeKid(look: LcLook, cloth: number, masked: boolean): Figure {
  const f = base(look, 9, mix(cloth, look.ink, 0.45));
  const top = new Graphics();
  top.roundRect(-6, -8, 12, 12, 4).fill(cloth);
  top.rect(-6, -1, 12, 2).fill(mix(cloth, look.light, 0.35));
  // Arms.
  top.roundRect(-9, -7, 3.5, 8, 1.7).fill(mix(cloth, look.ink, 0.2));
  top.roundRect(5.5, -7, 3.5, 8, 1.7).fill(mix(cloth, look.ink, 0.2));
  const head = new Graphics();
  if (masked) {
    drawMask(head, look, 0.62);
    head.position.set(0, -13);
  } else {
    head.circle(0, 0, 6).fill(look.skin);
    // Hair, and a little cap in the seat colour.
    head.ellipse(0, -2.5, 6.4, 4).fill(look.hair);
    head.roundRect(-5, -7.5, 10, 3.6, 1.5).fill(mix(cloth, look.light, 0.15));
    head.circle(-2.1, 0.8, 0.9).fill(look.ink);
    head.circle(2.1, 0.8, 0.9).fill(look.ink);
    head.position.set(0, -13);
  }
  f.body.addChild(top, head);
  return f;
}

/** A sweet on a little leaf plate. */
export function makeSweet(look: LcLook, kind: SweetKind): Container {
  const c = new Container();
  const plate = new Graphics();
  const leaf = mix(0x4f8a3a, look.stone, 0.25);
  plate.ellipse(0, 3, 10, 4).fill(look.shadow);
  plate.circle(0, 0, 9).fill(leaf);
  plate.circle(0, 0, 9).stroke({ width: 1, color: mix(leaf, look.ink, 0.35) });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    plate
      .moveTo(0, 0)
      .lineTo(Math.cos(a) * 8, Math.sin(a) * 8)
      .stroke({ width: 0.6, color: mix(leaf, look.light, 0.3) });
  }
  const g = new Graphics();
  const col = look.sweet[kind];
  const dark = mix(col, look.ink, 0.35);
  if (kind === "laddu") {
    g.circle(0, -1, 5.5).fill(col);
    for (const [x, y] of [
      [-2, -3],
      [1.5, -2.5],
      [-0.5, 0.5],
      [2.5, 0.5],
      [-2.8, 0],
    ] as const)
      g.circle(x, y, 0.7).fill(dark);
    g.circle(-1.8, -2.8, 1.4).fill(mix(col, look.light, 0.4));
  } else if (kind === "jeri") {
    for (const [x, y] of [
      [-2.5, -1.5],
      [2.5, -1.5],
      [0, 1.8],
    ] as const)
      g.circle(x, y, 3.1).stroke({ width: 1.9, color: col });
  } else if (kind === "yomari") {
    g.poly([-6, 2, -2, -5, 2, -5.5, 6.5, -1, 3, 3]).fill(col);
    g.poly([4.5, -3, 8, -6, 6.8, -1]).fill(col);
    g.circle(-1.5, -1.5, 1.6).fill(mix(0x7a4a20, col, 0.2));
  } else {
    g.circle(0, -1, 5).fill(col);
    g.circle(0, -1, 3.2).stroke({ width: 0.8, color: dark });
    g.circle(0, -1, 1).fill(dark);
  }
  c.addChild(plate, g);
  return c;
}

/**
 * A runner from the picture atlas: the same parts as a drawn figure (so the
 * view moves it the same way), with a running actor in place of the drawn body
 * and a seat-coloured disc under its feet so players stay apart.
 */
export function makePictureRunner(
  look: LcLook,
  frames: Texture[],
  height: number,
  seatColour: number,
): Figure & { actor: ArtActor } {
  const f = base(look, 9, look.ink);
  f.legL.visible = false;
  f.legR.visible = false;
  f.shadow
    .clear()
    .ellipse(0, 0, 9.5, 4)
    .fill({ color: seatColour, alpha: 0.85 })
    .ellipse(0, 0, 9.5, 4)
    .stroke({ width: 1, color: look.ink, alpha: 0.6 });
  const actor = new ArtActor(frames, { height, fps: 9, bob: 0.03 });
  actor.y = 3;
  f.body.addChild(actor);
  return { ...f, actor };
}
