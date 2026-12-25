/** Every word anyone says, and the few the game does. */
import type { AreaId, FriendId, Night, PersonEvent } from "@khelghar/slipaway";

const GUARD: Record<PersonEvent, string[]> = {
  hm: ["Hm?", "Hm.", "What's that, then?", "Was that rug always there?"],
  huh: ["Hello? Who's knocking about?", "What fell?", "That'll be the pipes. Is it the pipes?"],
  there: ["Oi! Eight-legs!", "Nori! Not again!", "Come here, you slippery article!"],
  lost: [
    "Must be tired.",
    "Seeing things, Pell.",
    "Nothing. It's always nothing.",
    "Hm. New coral.",
  ],
  wake: ["Wha— I wasn't asleep.", "I'm up! I'm up."],
  tank: ["Evening, love. In your tank. Good.", "There she is. Good as gold."],
  high: ["Come down, will you? My knees.", "I'm not climbing up there."],
  grab: ["Back you go, love."],
};
const DOT: Record<PersonEvent, string[]> = {
  hm: ["Hm?", "Did I mop that already?"],
  huh: ["Hm?"],
  there: ["Oh, for — you're dripping on my floor!", "Not on the clean bit!"],
  lost: ["Mm-hm-hmm…", "I need a holiday."],
  wake: ["Hm?"],
  tank: ["Night, Nori."],
  high: ["You can stay up there, then."],
  grab: ["Come on, you. Bucket."],
};
const last = new Map<string, number>();
export function spoken(who: "guard" | "cleaner", what: PersonEvent): string {
  const list = (who === "guard" ? GUARD : DOT)[what];
  const key = who + what;
  const n = ((last.get(key) ?? Math.floor(Math.random() * list.length)) + 1) % list.length;
  last.set(key, n);
  return list[n];
}

export const PLACES: Record<AreaId, string> = {
  hall: "The Reef Hall",
  kitchen: "The kitchens",
  vents: "In the ducts",
  penguins: "The penguin house",
  shop: "The gift shop",
  plant: "The plant room",
  tank: "The Great Tank",
  roof: "The roof",
};

export const FRIEND_LINES: Record<FriendId, [string, string]> = {
  seahorses: ["The seahorses", "Off down the overflow, holding tails."],
  lobster: ["The lobster", "Tomorrow's special, until just now."],
  crab: ["Bosun the crab", "He says the ducts are yours. He'll see you at the harbour."],
  gerald: ["Gerald the penguin", "Two fish, and he'd follow you anywhere."],
  puffer: ["The pufferfish", "First prize in the raffle has left the building."],
  turtle: ["The turtle", "Discharged herself from the sick bay."],
};

/** What to do here, said once, short. Touch and keys say it their own way in the buttons. */
export function hint(n: Night): string {
  const has = (id: string) => n.is(id);
  switch (n.area) {
    case "hall":
      if (n.body.pool?.id === "home")
        return "The lid doesn't reach the front glass. Climb the glass and keep going.";
      return "The door to the kitchens doesn't reach the floor. Neither does your skeleton: you haven't got one.";
    case "kitchen":
      return "The way up is the hood over the stove. Hold the fan's switch with one arm while the rest of you climbs.";
    case "vents":
      return n.crab.friend
        ? "East is the penguins. South is the gift shop."
        : "Bosun can't reach the ceiling. Or he might like something shiny.";
    case "penguins":
      return "There's a drain at the bottom of the pool with two clamps. Get between them.";
    case "shop":
      return n.open.has("door-plant")
        ? "The plant room door is open."
        : n.carry?.kind === "keys"
          ? "The keys are for the green door."
          : "He sleeps like a log. Logs wake up if you scuttle. Hold Hide to creep, and take the keys.";
    case "plant":
      if (n.flooding)
        return "The gate low on the west wall opens once there's water on both sides.";
      return `Three valves fill this room: ${["valve-a", "valve-b", "valve-c"].filter((v) => !has(v)).length} to go.`;
    case "tank":
      if (!has("pin"))
        return "The sea gate has a pin at the bottom, too stiff for you alone. She'd do it for two fish, on the deck.";
      return "There's a skylight over the middle of the tank. Turn its wheel.";
    default:
      return n.gate > 0
        ? "The gate is open. Get to the sea: across the quay, or along the crane and off the end."
        : has("pin")
          ? "The winch lifts the sea gate. Get between its two cranks and hold both."
          : "The winch won't lift: the pin is still in, at the bottom of the Great Tank.";
  }
}

export function endingWords(friends: number, whale: boolean): [string, string] {
  if (whale && friends >= 6)
    return [
      "Everybody out",
      "Mr Pell counts the tanks at six. Then he counts them again. Then he sits down on the step with his tea and watches the sun come up over the harbour, and doesn't ring anyone for quite a while.",
    ];
  if (whale && friends > 0)
    return [
      "Out with the tide",
      "The sea is enormous and nobody has mopped it. Isolde sings the whole way. Somewhere behind you, somebody is still waiting for a lid to be unscrewed.",
    ];
  if (whale)
    return [
      "Two for the sea",
      "Six metres of whale shark and one octopus go out past the light. It's a good night's work. There were others who'd have come.",
    ];
  return [
    "Gone",
    "One small splash, and the harbour closes over it. The Great Tank glows on behind the glass, with Isolde going round, and round.",
  ];
}
