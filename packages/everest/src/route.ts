/**
 * The South Col route from the Nepal side, in climbing order. Heights are
 * rounded and approximate (they shift with the ice from year to year); the
 * summit is 8,849 m, the 2020 China–Nepal survey figure.
 *
 * Order checked against Alan Arnette's guide to the Southeast Ridge route
 * (alanarnette.com/everest/everestsouthroutes.php).
 */
export interface RouteStop {
  id: string;
  name: string;
  /** Approximate height in metres. */
  altitude: number;
  /** A place to set up camp (rest well, sit out storms). */
  camp: boolean;
  /** A steep or dangerous section: risky to climb until ropes are fixed. */
  hard: boolean;
  /** One line about the place, shown on the map. */
  blurb: string;
}

export const ROUTE: readonly RouteStop[] = [
  {
    id: "base-camp",
    name: "Base Camp",
    altitude: 5350,
    camp: true,
    hard: false,
    blurb: "Tents on the Khumbu Glacier. Everyone starts here.",
  },
  {
    id: "icefall",
    name: "Khumbu Icefall",
    altitude: 5700,
    camp: false,
    hard: true,
    blurb: "A maze of moving ice towers and ladders over crevasses.",
  },
  {
    id: "camp-1",
    name: "Camp 1",
    altitude: 6000,
    camp: true,
    hard: false,
    blurb: "Above the Icefall, at the mouth of the Western Cwm.",
  },
  {
    id: "western-cwm",
    name: "Western Cwm",
    altitude: 6200,
    camp: false,
    hard: false,
    blurb: "A long, quiet valley of snow. Hot by day, freezing by night.",
  },
  {
    id: "camp-2",
    name: "Camp 2",
    altitude: 6400,
    camp: true,
    hard: false,
    blurb: "Advanced Base Camp, below the Lhotse Face.",
  },
  {
    id: "lhotse-face",
    name: "Lhotse Face",
    altitude: 6800,
    camp: false,
    hard: true,
    blurb: "A steep wall of blue ice.",
  },
  {
    id: "camp-3",
    name: "Camp 3",
    altitude: 7150,
    camp: true,
    hard: false,
    blurb: "Tents cut into the Lhotse Face.",
  },
  {
    id: "yellow-band",
    name: "Yellow Band and Geneva Spur",
    altitude: 7600,
    camp: false,
    hard: true,
    blurb: "Bands of loose rock on the way to the South Col.",
  },
  {
    id: "south-col",
    name: "South Col (Camp 4)",
    altitude: 7950,
    camp: true,
    hard: false,
    blurb: "A windy saddle at the edge of the death zone. Oxygen from here.",
  },
  {
    id: "balcony",
    name: "The Balcony",
    altitude: 8400,
    camp: false,
    hard: false,
    blurb: "A small ledge on the Southeast Ridge, often reached at night.",
  },
  {
    id: "south-summit",
    name: "South Summit",
    altitude: 8700,
    camp: false,
    hard: false,
    blurb: "A snow dome with the true summit in sight.",
  },
  {
    id: "hillary-step",
    name: "Hillary Step",
    altitude: 8790,
    camp: false,
    hard: true,
    blurb: "The last steep step before the summit ridge.",
  },
  {
    id: "summit",
    name: "Summit",
    altitude: 8849,
    camp: false,
    hard: false,
    blurb: "The top of the world.",
  },
];

export const SUMMIT = ROUTE.length - 1;
/** From the South Col up, every climber needs a bottle of oxygen a day. */
export const DEATH_ZONE_FROM = ROUTE.findIndex((s) => s.id === "south-col");
/** How many hard sections need fixed ropes. */
export const HARD_SECTIONS = ROUTE.filter((s) => s.hard).length;
