/** Draws everyone's plan: a line each, thick where they stand on a plate, up where they jump. */
import { DOING, type Plan, SLOTS } from "@khelghar/five-of-me";
import { YOU } from "./look";

export const STRIP_ROW = 11;

export function drawStrip(
  canvas: HTMLCanvasElement,
  plans: readonly (Plan | null)[],
  {
    ticks,
    now,
    slot,
    running,
  }: {
    ticks: number;
    /** Where the hand is. */
    now: number;
    slot: number;
    running: boolean;
  },
) {
  const dpr = Math.min(2, devicePixelRatio);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const g = canvas.getContext("2d");
  if (!g) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const row = h / SLOTS;
  const left = 16;
  const at = (t: number) => left + ((w - left - 4) * t) / ticks;
  // A light line every five seconds.
  g.fillStyle = "rgb(255 246 223 / 0.12)";
  for (let t = 300; t < ticks; t += 300) g.fillRect(at(t), 0, 1, h);
  for (let i = 0; i < SLOTS; i++) {
    const y = row * (i + 0.5);
    const plan = plans[i];
    g.fillStyle = plan || i === slot ? YOU[i].coat : "rgb(255 246 223 / 0.3)";
    g.font = "700 10px system-ui, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(String(i + 1), 6, y + 0.5);
    g.fillStyle = "rgb(255 246 223 / 0.14)";
    g.fillRect(left, y - 0.5, w - left - 4, 1);
    if (!plan) continue;
    const { doing } = plan;
    for (let t = 0; t < doing.length; ) {
      const what = doing[t];
      let end = t + 1;
      while (end < doing.length && doing[end] === what) end++;
      const x = at(t);
      const wide = Math.max(1, at(end) - x);
      g.fillStyle = YOU[i].coat;
      g.globalAlpha = running && t > now && i !== slot ? 0.75 : 1;
      if (what === DOING.still) g.fillRect(x, y - 1, wide, 2);
      else if (what === DOING.walking) g.fillRect(x, y - 2, wide, 4);
      else if (what === DOING.air) g.fillRect(x, y - 4.5, wide, 4);
      else if (what === DOING.plate) g.fillRect(x, y - 1, wide, 5.5);
      else if (what === DOING.lost) {
        // Off its plan: broken up.
        for (let k = 0; k < wide; k += 4) g.fillRect(x + k, y - 2 + ((k / 4) % 2) * 2, 2, 2);
      }
      g.globalAlpha = 1;
      t = end;
    }
    for (const m of plan.marks) {
      g.beginPath();
      g.arc(at(m.t), y, m.kind === "out" ? 3 : 2.4, 0, 7);
      g.fillStyle = "#fff6df";
      g.fill();
      if (m.kind === "throw" || m.kind === "drop") {
        g.beginPath();
        g.arc(at(m.t), y, 1.1, 0, 7);
        g.fillStyle = "#1d1a17";
        g.fill();
      }
    }
  }
  g.fillStyle = "#fff6df";
  g.fillRect(at(now) - 1, 0, 2, h);
}
