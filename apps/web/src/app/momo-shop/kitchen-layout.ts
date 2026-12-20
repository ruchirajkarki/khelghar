/**
 * Where everything sits in the kitchen picture, in a fixed 1000 x 640 space
 * that the view scales to fit. Also works out what a tap hit, and which
 * stations would help with what you're holding (the little arrows).
 */
import {
  type GameState,
  levelOf,
  matches,
  type PlayerState,
  readyMs,
  type StationId,
} from "@khelghar/momo-shop";

export const W = 1000;
export const H = 640;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const ORDER_Y = 10;
export const TICKET = { w: 152, h: 112, gap: 10, x0: 14 };
export const SHELF = { x: 230, y: 168, w: 540, h: 84 };
export const STATION_Y = 282;
export const STATION_H = 150;
export const CHEF_Y = 512;
export const DOOR: Rect = { x: 22, y: 140, w: 96, h: 140 };

export function ticketRect(i: number): Rect {
  return { x: TICKET.x0 + i * (TICKET.w + TICKET.gap), y: ORDER_Y, w: TICKET.w, h: TICKET.h };
}

export function passRect(i: number, slots: number): Rect {
  const w = SHELF.w / slots;
  return { x: SHELF.x + i * w + 8, y: SHELF.y + 8, w: w - 16, h: SHELF.h - 22 };
}

export function stationRects(stations: StationId[]): Record<StationId, Rect> {
  const n = stations.length;
  const margin = 16;
  const gap = 8;
  const w = (W - margin * 2 - gap * (n - 1)) / n;
  const out = {} as Record<StationId, Rect>;
  stations.forEach((id, i) => {
    out[id] = { x: margin + i * (w + gap), y: STATION_Y, w, h: STATION_H };
  });
  return out;
}

/** Centre x of a station by (fractional) index, for chefs walking between them. */
export function spotX(stations: StationId[], spot: number) {
  const rects = stationRects(stations);
  const lo = Math.max(0, Math.min(stations.length - 1, Math.floor(spot)));
  const hi = Math.min(stations.length - 1, lo + 1);
  const a = rects[stations[lo]];
  const b = rects[stations[hi]];
  const k = spot - lo;
  return a.x + a.w / 2 + (b.x + b.w / 2 - (a.x + a.w / 2)) * k;
}

/** Where the dog is: from the door to the shelf and back. */
export function dogSpot(s: GameState): { x: number; y: number; facing: 1 | -1 } | null {
  if (!s.dog) return null;
  const start = { x: DOOR.x + DOOR.w / 2, y: DOOR.y + DOOR.h - 18 };
  const target = { x: SHELF.x + 60, y: SHELF.y + SHELF.h + 8 };
  if (s.dog.phase === "coming") {
    const k = 1 - Math.max(0, s.dog.leftMs) / s.dog.totalMs;
    const e = k * k * (3 - 2 * k);
    return {
      x: start.x + (target.x - start.x) * e,
      y: start.y + (target.y - start.y) * e,
      facing: 1,
    };
  }
  const k = Math.max(0, s.dog.leftMs) / 1500;
  return {
    x: start.x + (target.x - start.x) * k,
    y: start.y + (target.y - start.y) * k,
    facing: -1,
  };
}

export type Hit =
  { kind: "station"; id: StationId } | { kind: "pass"; slot: number } | { kind: "dog" };

const inside = (r: Rect, x: number, y: number, pad = 0) =>
  x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;

export function hitTest(s: GameState, x: number, y: number): Hit | null {
  const dog = dogSpot(s);
  if (dog && s.dog?.phase === "coming" && Math.hypot(x - dog.x, y - dog.y) < 60)
    return { kind: "dog" };
  for (let i = 0; i < s.pass.length; i++) {
    if (inside(passRect(i, s.pass.length), x, y, 6)) return { kind: "pass", slot: i };
  }
  const stations = levelOf(s).stations;
  const rects = stationRects(stations);
  for (const id of stations) {
    const r = rects[id];
    // The whole column under a station counts, so you can tap the floor too.
    if (x >= r.x && x <= r.x + r.w && y >= STATION_Y - 20 && y <= H) return { kind: "station", id };
  }
  return null;
}

/** Stations that would help right now, for a gentle arrow. */
export function helpfulStations(s: GameState, p: PlayerState): StationId[] {
  const stations = levelOf(s).stations;
  const has = (id: StationId) => stations.includes(id);
  const h = p.hand;
  if (!h) {
    const out: StationId[] = [];
    if (s.steamer.some((x) => x.tray && x.ms >= readyMs("steamer"))) out.push("steamer");
    if (s.fryer.some((x) => x.tray && x.ms >= readyMs("fryer"))) out.push("fryer");
    if (has("jhol") && s.pot.servings === 0) out.push("jhol");
    if (!out.length && s.orders.length) out.push("fold");
    return out;
  }
  if (h.cook === "burnt") return ["bin"];
  if (h.cook === "raw") {
    const out: StationId[] = [];
    if (s.steamer.some((x) => !x.tray)) out.push("steamer");
    if (
      has("fryer") &&
      s.fryer.some((x) => !x.tray) &&
      s.orders.some((o) => o.style === "fried" && o.filling === h.filling)
    ) {
      out.push("fryer");
    }
    return out;
  }
  if (s.orders.some((o) => matches(h, o))) return ["serve"];
  const wantsJhol =
    h.cook === "steamed" &&
    !h.jhol &&
    s.orders.some((o) => o.style === "jhol" && o.filling === h.filling);
  if (wantsJhol && has("jhol")) return h.achar ? ["jhol"] : ["jhol", "achar"];
  if (!h.achar) return ["achar"];
  return [];
}
