/**
 * Prints the two sides of the sheet: hand-drawn map ink and washes on day
 * paper and on night paper. Each loose end of road carries half a red seal
 * at the paper's edge (rivers half a blue one), so two ends that meet make a
 * whole one: that is the clue to where a fold could join them.
 */

import {
  E,
  type FoldMap,
  N,
  S,
  type Side,
  seededRandom,
  sheetNeighbour,
  W,
} from "@khelghar/foldlands";
import type { Ground, Scenery } from "./scenery";

const INK = {
  day: {
    paper: "#f2e6c8",
    ink: "#6d4d33",
    faint: "rgba(109,77,51,0.42)",
    road: "#fff6dd",
    roadEdge: "#8a5f3c",
    roadDash: "#cf9a5a",
    water: "#7fb4c4",
    waterDeep: "#4b8ba3",
    ripple: "rgba(255,255,255,0.75)",
    seal: "#cf3f32",
    riverSeal: "#1f5f7d",
    wash: {
      meadow: "178,196,108",
      field: "226,190,104",
      wood: "118,158,92",
      height: "178,154,124",
      bare: "214,190,150",
      dark: "120,120,110",
    } as Record<Ground, string>,
  },
  night: {
    paper: "#38416f",
    ink: "#aeb8e6",
    faint: "rgba(190,200,240,0.34)",
    road: "#dfe3f6",
    roadEdge: "#1b2142",
    roadDash: "#8f9ad0",
    water: "#24578a",
    waterDeep: "#8fc3e6",
    ripple: "rgba(190,225,255,0.6)",
    seal: "#ff7a5e",
    riverSeal: "#a5dcff",
    wash: {
      meadow: "62,104,122",
      field: "84,92,150",
      wood: "44,92,104",
      height: "92,92,146",
      bare: "66,76,130",
      dark: "22,24,52",
    } as Record<Ground, string>,
  },
};

const ROAD = 0.17;
const RIVER = 0.34;
/** Where each edge of a cell meets the road, from the cell's middle. */
const EDGE = { [N]: [0, -0.5], [E]: [0.5, 0], [S]: [0, 0.5], [W]: [-0.5, 0] } as Record<
  number,
  [number, number]
>;

const mirror = (mask: number) => (mask & (N | S)) | (mask & E ? W : 0) | (mask & W ? E : 0);

/**
 * One side as a picture, `px` pixels to a cell. The night side is drawn the way
 * you see it once the sheet is turned over like a page: left and right swapped.
 */
export function printSide(
  map: FoldMap,
  side: Side,
  scenery: Scenery,
  px: number,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = map.w * px;
  canvas.height = map.h * px;
  const g = canvas.getContext("2d") as CanvasRenderingContext2D;
  const c = side ? INK.night : INK.day;
  const rand = seededRandom(scenery.seed + side);
  const { w, h } = map;
  g.scale(px, px);
  g.lineCap = "round";
  g.lineJoin = "round";

  const cells = Array.from({ length: w * h }, (_, cell) => {
    const col = cell % w;
    return {
      cell,
      x: (side ? w - 1 - col : col) + 0.5,
      y: Math.floor(cell / w) + 0.5,
      face: map.faces[side][cell],
      ground: scenery.ground[side][cell],
    };
  });
  const seen = (mask: number) => (side ? mirror(mask) : mask);

  g.fillStyle = c.paper;
  g.fillRect(0, 0, w, h);

  // Watercolour: soft, uneven pools of each cell's ground.
  for (const { x, y, ground } of cells) {
    for (let i = 0; i < 5; i++) {
      const cx = x + (rand() - 0.5) * 0.7;
      const cy = y + (rand() - 0.5) * 0.7;
      const r = 0.45 + rand() * 0.45;
      const pool = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      const rgb = c.wash[ground];
      const strength = ground === "dark" ? 0.5 : 0.3;
      pool.addColorStop(0, `rgba(${rgb},${strength})`);
      pool.addColorStop(0.72, `rgba(${rgb},${strength * 0.8})`);
      pool.addColorStop(0.9, `rgba(${rgb},${strength * 0.95})`);
      pool.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = pool;
      g.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
  }

  // Ink for each ground: hatching under heights, tufts in the meadow, furrows in the fields.
  g.strokeStyle = c.faint;
  for (const { x, y, ground, face } of cells) {
    const busy = face.road | face.river;
    g.lineWidth = 0.009;
    if (ground === "height" || face.thing === "rock") {
      for (let i = 0; i < 34; i++) {
        const a = (i / 34) * Math.PI * 2;
        const r = 0.38 + rand() * 0.05;
        line(
          g,
          x + Math.cos(a) * r,
          y + Math.sin(a) * r * 0.95,
          x + Math.cos(a) * (r + 0.07),
          y + Math.sin(a) * (r + 0.07) * 0.95,
        );
      }
    } else if (ground === "field" && !busy) {
      for (let i = -4; i <= 4; i++) {
        g.beginPath();
        g.moveTo(x - 0.4, y + i * 0.09 + 0.03);
        g.quadraticCurveTo(x, y + i * 0.09 - 0.05, x + 0.4, y + i * 0.09 + 0.03);
        g.stroke();
      }
    } else if (ground === "meadow" || ground === "field") {
      for (let i = 0; i < 7; i++) {
        const tx = x + (rand() - 0.5) * 0.86;
        const ty = y + (rand() - 0.5) * 0.86;
        if (busy && (Math.abs(tx - x) < 0.18 || Math.abs(ty - y) < 0.18)) continue;
        for (const k of [-1, 0, 1])
          line(g, tx, ty, tx + k * 0.022, ty - 0.045 + Math.abs(k) * 0.012);
      }
    } else if (ground === "wood" || ground === "dark") {
      for (let i = 0; i < 9; i++) {
        const tx = x + (rand() - 0.5) * 0.8;
        const ty = y + (rand() - 0.5) * 0.8;
        g.beginPath();
        g.arc(tx, ty, 0.035, Math.PI, 0);
        g.stroke();
      }
    } else if (side) {
      // Stars, printed small.
      g.fillStyle = "rgba(226,232,255,0.75)";
      for (let i = 0; i < 7; i++) {
        const r = 0.006 + rand() * 0.009;
        g.beginPath();
        g.arc(x + (rand() - 0.5) * 0.95, y + (rand() - 0.5) * 0.95, r, 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  // Where the paper folds: fine dots along every line.
  g.strokeStyle = c.faint;
  g.lineWidth = 0.014;
  g.setLineDash([0.001, 0.0615]);
  for (let i = 1; i < w; i++) line(g, i, 0, i, h);
  for (let i = 1; i < h; i++) line(g, 0, i, w, i);
  g.setLineDash([]);

  // Rivers under roads; edges first, so joins stay open.
  const strokes = (kind: "river" | "road", width: number, colour: string, dash?: number[]) => {
    g.strokeStyle = colour;
    g.lineWidth = width;
    g.lineCap = "butt";
    if (dash) g.setLineDash(dash);
    for (const { x, y, face } of cells) drawWay(g, x, y, seen(face[kind]));
    g.setLineDash([]);
    g.lineCap = "round";
  };
  strokes("river", RIVER + 0.05, c.waterDeep);
  strokes("river", RIVER, c.water);
  g.lineWidth = 0.014;
  g.strokeStyle = c.ripple;
  for (const { x, y, face } of cells) {
    if (!face.river) continue;
    for (let i = 0; i < 6; i++) {
      const [ex, ey] =
        EDGE[[N, E, S, W].filter((d) => seen(face.river) & d)[i % count(face.river)]];
      const t = 0.12 + rand() * 0.75;
      const px0 = x + ex * t + (rand() - 0.5) * 0.12;
      const py0 = y + ey * t + (rand() - 0.5) * 0.12;
      g.beginPath();
      g.moveTo(px0 - 0.045, py0);
      g.quadraticCurveTo(px0 - 0.022, py0 - 0.022, px0, py0);
      g.quadraticCurveTo(px0 + 0.022, py0 + 0.022, px0 + 0.045, py0);
      g.stroke();
    }
  }
  strokes("road", ROAD + 0.045, c.roadEdge);
  strokes("road", ROAD, c.road);
  strokes("road", 0.016, c.roadDash, [0.06, 0.05]);

  // Half seals on loose ends.
  for (const { cell, x, y, face } of cells) {
    for (const d of [N, E, S, W] as const) {
      for (const kind of ["road", "river"] as const) {
        if (!(face[kind] & d)) continue;
        const next = sheetNeighbour(map, cell, d);
        const back = d === N ? S : d === S ? N : d === E ? W : E;
        if (next >= 0 && map.faces[side][next][kind] & back) continue;
        const [ex, ey] = EDGE[seen(d)];
        halfSeal(
          g,
          x + ex,
          y + ey,
          Math.atan2(-ey, -ex),
          kind === "road" ? c.seal : c.riverSeal,
          c.road,
        );
      }
    }
  }

  // The map's frame, just inside the sheet's edge.
  g.strokeStyle = c.ink;
  g.globalAlpha = 0.55;
  g.lineWidth = 0.012;
  g.strokeRect(0.045, 0.045, w - 0.09, h - 0.09);
  g.lineWidth = 0.028;
  for (let i = 0; i < w * 4; i += 2) {
    line(g, i / 4 + 0.03, 0.022, i / 4 + 0.22, 0.022);
    line(g, i / 4 + 0.03, h - 0.022, i / 4 + 0.22, h - 0.022);
  }
  for (let i = 0; i < h * 4; i += 2) {
    line(g, 0.022, i / 4 + 0.03, 0.022, i / 4 + 0.22);
    line(g, w - 0.022, i / 4 + 0.03, w - 0.022, i / 4 + 0.22);
  }
  g.globalAlpha = 1;
  fibres(g, w, h, px, rand, side === 1);
  return canvas;
}

function line(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
}

const count = (m: number) => (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1);

/** A way through a cell: a smooth bend between two edges, spokes to the middle for one, three or four. */
function drawWay(g: CanvasRenderingContext2D, x: number, y: number, mask: number) {
  const ends = [N, E, S, W].filter((d) => mask & d).map((d) => EDGE[d]);
  if (ends.length === 2) {
    g.beginPath();
    g.moveTo(x + ends[0][0], y + ends[0][1]);
    g.quadraticCurveTo(x, y, x + ends[1][0], y + ends[1][1]);
    g.stroke();
    return;
  }
  if (ends.length === 1) {
    // A way that starts or stops here ends round.
    const { fillStyle } = g;
    g.fillStyle = g.strokeStyle;
    g.beginPath();
    g.arc(x, y, g.lineWidth / 2, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = fillStyle;
    line(g, x + ends[0][0], y + ends[0][1], x, y);
    return;
  }
  for (const [ex, ey] of ends) line(g, x + ex, y + ey, x - ex * 0.12, y - ey * 0.12);
}

function halfSeal(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  inward: number,
  colour: string,
  rim: string,
) {
  g.save();
  g.translate(x, y);
  g.rotate(inward);
  g.beginPath();
  g.arc(0, 0, 0.125, -Math.PI / 2, Math.PI / 2);
  g.closePath();
  g.fillStyle = rim;
  g.fill();
  g.beginPath();
  g.arc(0, 0, 0.1, -Math.PI / 2, Math.PI / 2);
  g.closePath();
  g.fillStyle = colour;
  g.fill();
  g.strokeStyle = rim;
  g.lineWidth = 0.014;
  g.beginPath();
  g.arc(0, 0, 0.062, -Math.PI / 2, Math.PI / 2);
  g.stroke();
  g.restore();
}

/** Paper isn't one colour: fibres, specks and a little wear along the edges. */
function fibres(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  px: number,
  rand: () => number,
  dark: boolean,
) {
  const tile = document.createElement("canvas");
  tile.width = 256;
  tile.height = 256;
  const t = tile.getContext("2d") as CanvasRenderingContext2D;
  const data = t.createImageData(256, 256);
  for (let i = 0; i < data.data.length; i += 4) {
    const v = rand();
    const on = v > 0.5 ? 255 : dark ? 0 : 60;
    data.data[i] = on;
    data.data[i + 1] = on;
    data.data[i + 2] = on;
    data.data[i + 3] = rand() * (dark ? 14 : 20);
  }
  t.putImageData(data, 0, 0);
  t.lineWidth = 0.7;
  for (let i = 0; i < 90; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const a = rand() * Math.PI * 2;
    t.strokeStyle =
      i % 2 ? "rgba(255,255,255,0.11)" : dark ? "rgba(10,12,40,0.14)" : "rgba(110,80,40,0.1)";
    t.beginPath();
    t.moveTo(x, y);
    t.quadraticCurveTo(
      x + Math.cos(a) * 9,
      y + Math.sin(a) * 9,
      x + Math.cos(a + 0.7) * 18,
      y + Math.sin(a + 0.7) * 18,
    );
    t.stroke();
  }
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = g.createPattern(tile, "repeat") as CanvasPattern;
  g.fillRect(0, 0, w * px, h * px);
  g.restore();
  const wear = (x0: number, y0: number, x1: number, y1: number) => {
    const edge = g.createLinearGradient(x0, y0, x1, y1);
    edge.addColorStop(0, dark ? "rgba(12,14,40,0.4)" : "rgba(140,96,44,0.3)");
    edge.addColorStop(1, "rgba(140,96,44,0)");
    g.fillStyle = edge;
    g.fillRect(0, 0, w, h);
  };
  wear(0, 0, 0.16, 0);
  wear(w, 0, w - 0.16, 0);
  wear(0, 0, 0, 0.16);
  wear(0, h, 0, h - 0.16);
}

/** The mapmaker's desk: dark boards with a little grain. */
export function printDesk(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 1024;
  const g = canvas.getContext("2d") as CanvasRenderingContext2D;
  const rand = seededRandom("desk");
  const boards = 4;
  for (let b = 0; b < boards; b++) {
    const y0 = (b * 1024) / boards;
    const tone = 0.9 + rand() * 0.2;
    g.fillStyle = `rgb(${Math.round(112 * tone)},${Math.round(74 * tone)},${Math.round(50 * tone)})`;
    g.fillRect(0, y0, 1024, 256);
    g.save();
    g.beginPath();
    g.rect(0, y0, 1024, 256);
    g.clip();
    for (let i = 0; i < 95; i++) {
      const y = y0 + rand() * 256;
      const wave = 3 + rand() * 9;
      const phase = rand() * 6.28;
      g.strokeStyle =
        rand() < 0.65
          ? `rgba(48,26,14,${0.06 + rand() * 0.16})`
          : `rgba(196,140,92,${0.04 + rand() * 0.09})`;
      g.lineWidth = 0.6 + rand() * 2.4;
      g.beginPath();
      // Whole waves across the picture, so it repeats without a seam.
      for (let x = 0; x <= 1024; x += 32) {
        const yy =
          y +
          Math.sin((x / 1024) * Math.PI * 2 + phase) * wave +
          Math.sin((x / 1024) * Math.PI * 6 + phase * 2) * wave * 0.3;
        if (x) g.lineTo(x, yy);
        else g.moveTo(x, yy);
      }
      g.stroke();
    }
    g.restore();
    g.fillStyle = "rgba(20,10,6,0.6)";
    g.fillRect(0, y0, 1024, 2.5);
    g.fillStyle = "rgba(220,170,120,0.12)";
    g.fillRect(0, y0 + 2.5, 1024, 2);
  }
  return canvas;
}
