import type { Place } from "../place";
import { bakery } from "./bakery";
import { fireworks } from "./fireworks";
import { lighthouse } from "./lighthouse";
import { railway } from "./railway";
import { ship } from "./ship";
import { theatre } from "./theatre";
import { tower } from "./tower";
import { toys } from "./toys";

/** The calls, in order. */
export const PLACES: Record<string, () => Place> = {
  bakery,
  toys,
  theatre,
  ship,
  fireworks,
  tower,
  railway,
  lighthouse,
};
export const ORDER = Object.keys(PLACES);
export const placeById = (id: string): Place => {
  const f = PLACES[id];
  if (!f) throw new Error(`No place called ${id}`);
  return f();
};
