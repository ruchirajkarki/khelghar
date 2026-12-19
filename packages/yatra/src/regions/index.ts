import type { Region } from "../region";
import { BANDIPUR } from "./bandipur";

/** Every region you can live in or travel to. Add new ones here. */
export const REGIONS: Record<string, Region> = {
  bandipur: BANDIPUR,
};

export function getRegion(id: string): Region {
  return REGIONS[id] ?? BANDIPUR;
}
