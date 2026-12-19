/**
 * Festivals (planned, not live yet). The village will dress up and the
 * villagers will talk about them while a festival is on. Dates follow the
 * lunar calendar and move every year, so they must come from a checked
 * Nepali calendar table, never guessed. Until that table exists,
 * `festivalOn` always says nothing is on.
 */
export interface Festival {
  id: string;
  name: string;
  np: string;
  /** What the village will show, for whoever builds this next. */
  plan: string;
}

export const FESTIVALS: Festival[] = [
  {
    id: "dashain",
    name: "Dashain",
    np: "दशैं",
    plan: "Bamboo swings (ping) on the terraces, kites over the ridge, villagers in new clothes, a visit-the-elders quest.",
  },
  {
    id: "tihar",
    name: "Tihar",
    np: "तिहार",
    plan: "Oil lamps and marigold garlands on every house (yours too once built), rangoli by the doors, a Tihar Lights puzzle at the chautari.",
  },
];

/** Start and end dates (YYYY-MM-DD, Nepal time) per festival per year. Fill from a checked source. */
export const FESTIVAL_DATES: { id: string; from: string; to: string }[] = [];

/** The festival on a given Nepal date, if any. */
export function festivalOn(dateKey: string): Festival | null {
  const hit = FESTIVAL_DATES.find((d) => dateKey >= d.from && dateKey <= d.to);
  return hit ? (FESTIVALS.find((f) => f.id === hit.id) ?? null) : null;
}
