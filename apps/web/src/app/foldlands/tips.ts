import type { FoldMap, Journey } from "@khelghar/foldlands";

/** One line at a time, only while it helps. Shown once each; the first two stay until done. */
export function tipFor(
  index: number | null,
  map: FoldMap,
  j: Journey,
  seen: readonly string[],
): { id: string; text: string } | null {
  if (index === 0)
    return j.folds
      ? {
          id: "walk",
          text: "The two halves of the seal meet, so the road goes on. Tap the lighthouse.",
        }
      : { id: "fold", text: "Drag the right edge of the map to the left." };
  if (index === 1 && !j.folds)
    return {
      id: "stay",
      text: "Any edge can fold, but not onto the courier. Match a red half with a red half.",
    };
  if (index === 3 && !j.folds)
    return {
      id: "open",
      text: "This one takes two. Cross over, then open the map: the courier stays on the side underfoot.",
    };
  const things = new Set([...map.faces[0], ...map.faces[1]].map((f) => f.thing));
  const more: [string, boolean, string][] = [
    [
      "back",
      index === 2 && !j.folds,
      "Not sure what is on the other side? See the back before you fold.",
    ],
    [
      "rock",
      things.has("rock") && !j.pressed,
      "Rubble blocks the road. Lay any paper over it and it is pressed flat for good.",
    ],
    [
      "boat",
      map.faces.some((side) => side.some((f) => f.river)),
      "A boat waits at each jetty. Rivers join at the folds just as roads do.",
    ],
    [
      "lamp",
      things.has("lamp"),
      "Nobody walks into the black wood. But a lantern shines through any paper lying on it.",
    ],
    [
      "meet",
      map.meet === true,
      "No letter this time. Fold until both front doors are on one road.",
    ],
  ];
  for (const [id, now, text] of more) if (now && !seen.includes(id)) return { id, text };
  return null;
}
