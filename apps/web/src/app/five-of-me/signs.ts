import type * as THREE from "three";

/** How many different shapes tie a plate to what it works. */
export const SIGN_KINDS = 5;

const INK = "#1d1a17";

/** One enamel sign: a shape that is the same on both ends, dull when off and bright when on. */
export function drawSignTile(
  g: CanvasRenderingContext2D,
  kind: number,
  _row: number,
  s: number,
  on: boolean,
) {
  const c = s / 2;
  g.fillStyle = INK;
  round(g, s * 0.05, s * 0.05, s * 0.9, s * 0.9, s * 0.2);
  g.fill();
  g.fillStyle = on ? "#ffd35c" : "#5d5a52";
  round(g, s * 0.1, s * 0.1, s * 0.8, s * 0.8, s * 0.15);
  g.fill();
  g.fillStyle = on ? INK : "#f1e8d2";
  g.beginPath();
  const r = s * 0.25;
  if (kind === 0) g.arc(c, c, r, 0, 7);
  else if (kind === 1) poly(g, c, c + s * 0.04, r * 1.25, 3, -Math.PI / 2);
  else if (kind === 2) g.rect(c - r * 0.88, c - r * 0.88, r * 1.76, r * 1.76);
  else if (kind === 3) {
    g.rect(c - r * 0.36, c - r * 1.15, r * 0.72, r * 2.3);
    g.rect(c - r * 1.15, c - r * 0.36, r * 2.3, r * 0.72);
  } else poly(g, c, c, r * 1.25, 4, 0);
  g.fill();
}

/** The number over a copy's head. When its plan has gone wrong, a question mark. */
export function drawTagTile(
  g: CanvasRenderingContext2D,
  slot: number,
  _row: number,
  s: number,
  coat: THREE.Color,
  lost: boolean,
) {
  g.beginPath();
  g.arc(s / 2, s / 2, s * 0.44, 0, 7);
  g.fillStyle = INK;
  g.fill();
  g.beginPath();
  g.arc(s / 2, s / 2, s * 0.37, 0, 7);
  g.fillStyle = lost ? "#fff6df" : `#${coat.getHexString()}`;
  g.fill();
  g.fillStyle = INK;
  g.font = `800 ${s * 0.56}px system-ui, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(lost ? "?" : String(slot + 1), s / 2, s * 0.53);
}

function poly(g: CanvasRenderingContext2D, x: number, y: number, r: number, n: number, a: number) {
  for (let i = 0; i < n; i++) {
    const t = a + (i * 2 * Math.PI) / n;
    g[i ? "lineTo" : "moveTo"](x + r * Math.cos(t), y + r * Math.sin(t));
  }
  g.closePath();
}

function round(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}
