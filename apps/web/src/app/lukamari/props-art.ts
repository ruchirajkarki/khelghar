/**
 * The disguises, drawn in code: clay pot, pigeon, sleeping dog, doko
 * basket, cat and brass lamp. Each is drawn centred on (0, 0) at about
 * 50 courtyard units across, seen from above and a little to the south.
 * Colours come from the theme through look.ts.
 */

import type { Kind } from "@khelghar/lukamari";
import type { Graphics } from "pixi.js";
import type { LkLook } from "./look";

export function drawShadow(g: Graphics, look: LkLook, rx = 22, ry = 8, y = 16) {
  g.ellipse(3, y, rx, ry).fill({ color: look.shadow.color, alpha: look.shadow.alpha * 0.55 });
}

function pot(g: Graphics, look: LkLook) {
  const c = look.props.pot;
  drawShadow(g, look, 20, 7, 18);
  g.circle(0, 3, 19).fill(c.main);
  g.circle(4, 6, 15).fill({ color: c.shade, alpha: 0.55 });
  g.circle(-6, -2, 9).fill({ color: c.light, alpha: 0.5 });
  // A painted band round the belly.
  g.moveTo(-18, 7)
    .quadraticCurveTo(0, 13, 18, 7)
    .stroke({ width: 2.5, color: c.detail, alpha: 0.7 });
  // Neck, rim and the dark mouth.
  g.ellipse(0, -14, 10, 5).fill(c.light);
  g.ellipse(0, -14, 10, 5).stroke({ width: 1.5, color: c.shade });
  g.ellipse(0, -14, 6, 2.6).fill(c.detail);
}

function pigeon(g: Graphics, look: LkLook) {
  const c = look.props.pigeon;
  drawShadow(g, look, 20, 6, 12);
  // Tail fan.
  g.poly([-14, 2, -27, -3, -28, 6, -27, 12, -14, 7]).fill(c.shade);
  g.moveTo(-27, -1).lineTo(-27, 11).stroke({ width: 2, color: c.detail, alpha: 0.6 });
  // Body and folded wing with two bars.
  g.ellipse(0, 3, 17, 10).fill(c.main);
  g.ellipse(-3, 1, 12, 7).fill(c.shade);
  g.moveTo(-8, -2).lineTo(-3, 6).stroke({ width: 1.6, color: c.detail, alpha: 0.8 });
  g.moveTo(-3, -3).lineTo(2, 5).stroke({ width: 1.6, color: c.detail, alpha: 0.8 });
  // Shiny neck, head, beak, eye.
  g.circle(12, -2, 6).fill(c.detail);
  g.circle(16, -7, 5.5).fill(c.main);
  g.poly([20.5, -8, 25, -6.5, 20.5, -5]).fill(look.ink);
  g.circle(17.5, -8, 1.2).fill(look.ink);
}

function dog(g: Graphics, look: LkLook) {
  const c = look.props.dog;
  drawShadow(g, look, 25, 8, 15);
  // Curled up asleep: a round body with the tail tucked round the front.
  g.ellipse(0, 2, 24, 17).fill(c.main);
  g.ellipse(-4, 5, 16, 10).fill({ color: c.shade, alpha: 0.45 });
  g.moveTo(-20, 8)
    .quadraticCurveTo(-6, 20, 14, 12)
    .stroke({ width: 6, color: c.light, cap: "round" });
  // Head resting on the paws.
  g.ellipse(11, -5, 11, 9).fill(c.light);
  g.poly([4, -11, 1, -19, 9, -13]).fill(c.detail);
  g.poly([14, -13, 17, -20, 19, -11]).fill(c.detail);
  g.moveTo(9, -5).quadraticCurveTo(11.5, -3, 14, -5).stroke({ width: 1.4, color: look.ink });
  g.circle(20.5, -3, 1.8).fill(look.ink);
  // A slow breath line.
  g.moveTo(-14, -6)
    .quadraticCurveTo(-6, -12, 2, -8)
    .stroke({ width: 1.4, color: c.shade, alpha: 0.7 });
}

function basket(g: Graphics, look: LkLook) {
  const c = look.props.basket;
  drawShadow(g, look, 22, 7, 17);
  // A doko seen from above: tapering sides, open top, woven bamboo.
  g.poly([-20, -12, 20, -12, 12, 16, -12, 16]).fill(c.main);
  for (let i = -2; i <= 2; i++) {
    g.moveTo(i * 8, -12)
      .lineTo(i * 5, 16)
      .stroke({ width: 1.4, color: c.detail, alpha: 0.55 });
  }
  for (let y = -6; y <= 12; y += 6) {
    const half = 20 - ((y + 12) / 28) * 8;
    g.moveTo(-half, y).lineTo(half, y).stroke({ width: 1.2, color: c.detail, alpha: 0.45 });
  }
  g.ellipse(0, -12, 20, 7).fill(c.light);
  g.ellipse(0, -11, 15, 4.5).fill(c.shade);
  // The namlo strap looped over the rim.
  g.moveTo(-14, -14)
    .quadraticCurveTo(0, -30, 14, -14)
    .stroke({ width: 3, color: c.detail, cap: "round" });
}

function cat(g: Graphics, look: LkLook) {
  const c = look.props.cat;
  drawShadow(g, look, 18, 6, 14);
  // Tail wrapped round, body loaf, head with ears.
  g.moveTo(14, 8)
    .quadraticCurveTo(14, 20, -2, 17)
    .stroke({ width: 5, color: c.main, cap: "round" });
  g.ellipse(0, 3, 15, 12).fill(c.main);
  for (const x of [-7, 0, 7]) {
    g.moveTo(x - 3, -2)
      .quadraticCurveTo(x, 3, x - 2, 9)
      .stroke({ width: 2, color: c.detail, alpha: 0.7 });
  }
  g.circle(0, -12, 9).fill(c.light);
  g.poly([-8, -15, -7, -24, -2, -19]).fill(c.light);
  g.poly([8, -15, 7, -24, 2, -19]).fill(c.light);
  g.poly([-6.5, -17, -6, -21.5, -3.5, -19]).fill(c.detail);
  g.poly([6.5, -17, 6, -21.5, 3.5, -19]).fill(c.detail);
  g.moveTo(-5, -12).lineTo(-2, -12).stroke({ width: 1.4, color: look.ink });
  g.moveTo(2, -12).lineTo(5, -12).stroke({ width: 1.4, color: look.ink });
}

function lamp(g: Graphics, look: LkLook) {
  const c = look.props.lamp;
  g.circle(0, -18, 16).fill({ color: look.flame, alpha: 0.14 });
  drawShadow(g, look, 15, 5, 17);
  // A tall brass oil lamp (diyo on a stand).
  g.ellipse(0, 14, 13, 5).fill(c.shade);
  g.ellipse(0, 12, 12, 4.5).fill(c.main);
  g.poly([-3, 12, 3, 12, 2.2, -6, -2.2, -6]).fill(c.main);
  g.circle(0, 2, 3.5).fill(c.light);
  g.ellipse(0, -8, 13, 5).fill(c.shade);
  g.ellipse(0, -9, 12, 4).fill(c.light);
  // The flame.
  g.moveTo(0, -27)
    .quadraticCurveTo(6, -15, 0, -11)
    .quadraticCurveTo(-6, -15, 0, -27)
    .fill(look.flame);
  g.ellipse(0, -14, 1.8, 3).fill({ color: look.free, alpha: 0.8 });
}

const PAINTERS: Record<Kind, (g: Graphics, look: LkLook) => void> = {
  pot,
  pigeon,
  dog,
  basket,
  cat,
  lamp,
};

export function drawProp(g: Graphics, kind: Kind, look: LkLook) {
  PAINTERS[kind](g, look);
}
