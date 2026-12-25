/** Eight chapters: down through the planet, out under the other sky, and home again. */
import type { Chapter, Game, Step, Story } from "./game";
import { LOOSE } from "./ground";
import { add, at, dist, dot, len, mul, norm, sub, type V3 } from "./math";
import { bigPlanet, CORE, type CrewId, facingFrame, LAVA_LEVEL, RADIUS, SITE as S } from "./planet";
import type { ToolId } from "./rig";

const near = (g: Game, p: V3, r: number) => dist(g.rig.p, p) < r;
const who = (g: Game, id: CrewId) => g.crew.find((c) => c.id === id)!;
/** Close enough, and slow enough, for someone to climb on. */
const boards = (g: Game, id: CrewId, r = 6.2) => {
  const c = who(g, id);
  if (!near(g, c.at, r) || len(g.rig.v) > 7) return false;
  g.join(id);
  return true;
};
const meet = (id: CrewId, text: string, r?: number): Step => ({
  id,
  text,
  mark: (g) => who(g, id).at,
  done: (g) => boards(g, id, r),
});
const goTo = (id: string, text: string, p: V3, r: number, more: Partial<Step> = {}): Step => ({
  id,
  text,
  mark: () => p,
  done: (g) => near(g, p, r),
  ...more,
});
/** A gate in the plate has to be come at straight: first the mouth, then the hole. */
const gateMark = (g: Game, dir: V3, out: boolean): V3 => {
  const p = g.rig.p;
  const h = dist(mul(dir, Math.max(0, dot(p, dir))), p);
  const r = dot(p, dir);
  if (out) return h < 4.5 && r > 15 ? mul(dir, CORE + 14) : mul(dir, CORE - 11);
  return h < 4.5 && r > 0 ? mul(dir, CORE - 3) : mul(dir, CORE + 13);
};
const item = (g: Game, id: string) => g.items.find((i) => i.id === id)!;
/** Fetch some things, nearest first. */
const fetchAll = (id: string, text: string, wants: string[], more: Partial<Step> = {}): Step => ({
  id,
  text,
  wants,
  mark: (g) =>
    wants
      .map((w) => item(g, w))
      .filter((i) => !i.got)
      .sort((a, b) => dist(a.at, g.rig.p) - dist(b.at, g.rig.p))[0]?.at ?? null,
  done: (g) => wants.every((w) => item(g, w).got),
  ...more,
});
/** Say something once, some seconds into a step. */
const later = (g: Game, key: string, after: number, fn: () => void) => {
  if (g.vars[key] || g.stepClock < after) return;
  g.vars[key] = 1;
  fn();
};

const pitF = facingFrame(S.pit, S.hollow);
const lavaF = facingFrame(S.lava, S.ledge);
const lakeF = facingFrame(S.lake, S.city);
const naveF = facingFrame(S.nave, S.ledge);
const skull = at(S.nave, naveF, 0, -5, -33);
const roofPoint = at(S.chasm, facingFrame(S.chasm, S.odo), 0, 17, -5);
/** Cells on top of the lava, round Iven's rock. */
const crust: V3[] = Array.from({ length: 10 }, (_, i) =>
  at(S.lava, lavaF, Math.cos(i * 0.63) * 9, LAVA_LEVEL - 0.7 - len(S.lava), Math.sin(i * 0.63) * 9),
);
export const crusted = (g: Game) =>
  crust.filter((p) => g.ground.looseAt(p).kind !== LOOSE.lava).length / crust.length;
export const drowned = (g: Game) => g.flow.amount(at(S.lake, lakeF, 0, -6, 0), 7, LOOSE.water);

export const CHAPTERS: Chapter[] = [
  {
    no: 1,
    name: "Five knocks",
    from: { at: at(S.pit, pitF, 0, 1.8, -15), look: pitF.z },
    par: [75, 130, 240],
    steps: [
      goTo("hollow", "Drive down. Follow the knocking.", S.hollow, 13, {
        start: (g) => g.say("ship", "There it is again. Five knocks. Somebody's alive down there."),
        tick: (g) =>
          later(g, "dig", 9, () => g.say("ship", "Any way you like. It's all just ground.")),
      }),
      fetchAll("fuel", "The tank is low. Embers glow in the dark.", ["ember0"], {
        start: (g) => {
          g.rig.fuel = Math.min(g.rig.fuel, 34);
          g.say("ship", "You left with half a tank. There's fuel in the ground. It glows.");
        },
      }),
      {
        ...meet("odo", "Odo is close. Dig to him."),
        start: (g) => g.say("odo", "Hello? If that's a drill, I'm the one hitting a pipe."),
      },
      {
        id: "hook",
        text: "Hold the winch to aim it. Let go to fire.",
        tool: "winch",
        mark: () => roofPoint,
        start: (g) => g.say("odo", "I kept the winch dry. Hook something high and hang on."),
        tick: (g) => {
          if (g.hook?.state === "holding") g.vars.hung = (g.vars.hung ?? 0) + 1;
        },
        done: (g) => (g.vars.hung ?? 0) > 24 && g.hook?.state !== "holding",
      },
    ],
  },
  {
    no: 2,
    name: "The drowned hall",
    from: { at: S.odo, look: norm(sub(S.lake, S.odo)) },
    par: [130, 210, 360],
    steps: [
      fetchAll("hose", "Bryn's hose is in that sand. Dig it out.", ["hose"], {
        start: (g) =>
          g.say("odo", "Her pump's no good without a hose, and she dropped it in the sand."),
        tick: (g) => {
          if (near(g, S.sandtrap, 12))
            later(g, "sand", 0, () => g.say("odo", "It runs like water! Keep moving."));
        },
      }),
      {
        id: "lake",
        text: "Bryn is knocking on something hollow.",
        mark: (g) => who(g, "bryn").at,
        start: (g) => g.say("odo", "That's Bryn's bell. Sounds wrong. Sounds wet."),
        done: (g) => near(g, S.lake, 19) || g.rig.under > 0.5,
      },
      {
        id: "drain",
        text: "Let the lake out. There's a dry cave below.",
        mark: () => S.gallery,
        start: (g) => g.say("bryn", "I can't open the bell under water. Pull the plug, will you?"),
        tick: (g) => {
          later(g, "plug", 14, () =>
            g.say("odo", "Go under her and drill up. Then don't be under her."),
          );
          if (near(g, S.gallery, 13))
            later(g, "gal", 0, () =>
              g.say("bryn", "Big empty cave? Lovely. Send it all down there."),
            );
        },
        done: (g) => g.tick % 30 === 0 && drowned(g) < 230,
      },
      {
        ...meet("bryn", "The hall is draining. Fetch Bryn."),
        start: (g) => g.say("bryn", "Ha! I can hear my own feet. Come and get me."),
      },
    ],
  },
  {
    no: 3,
    name: "The sleeping city",
    from: { at: at(S.lake, lakeF, 0, -6.5, 7), look: lakeF.z },
    par: [120, 210, 360],
    steps: [
      goTo("city", "Sela is knocking very softly.", S.city, 34, {
        start: (g) =>
          g.say("bryn", "Sela went to listen to the old city. She said it was listening back."),
      }),
      {
        id: "sela",
        text: "Reach the tower, then stop and be quiet.",
        mark: (g) => who(g, "sela").at,
        start: (g) => g.say("sela", "Slow. It's blind. It only knows what it hears."),
        tick: (g, dt) => {
          const still =
            near(g, who(g, "sela").at, 9) && g.rig.cutting === null && !g.input.go && !g.input.hard;
          g.vars.quiet = still ? (g.vars.quiet ?? 0) + dt : 0;
          if (near(g, who(g, "sela").at, 12))
            later(g, "hush", 0, () => g.say("sela", "Stop there. Let it settle."));
        },
        done: (g) => {
          if ((g.vars.quiet ?? 0) < 2) return false;
          g.join("sela");
          return true;
        },
      },
      fetchAll("horns", "Fetch her two listening horns. Ping to fool it.", ["horn0", "horn1"], {
        lamp: true,
        tool: "sonar",
        start: (g) =>
          g.say(
            "sela",
            "My horns! I left two by the walls. Ping somewhere else and it'll go there.",
          ),
      }),
      {
        id: "roof",
        lamp: true,
        text: "Smash the columns. Drop the roof on it.",
        mark: (g) => {
          const up = [...g.solids.values()].filter((s) => s.id.startsWith("post") && !s.gone);
          up.sort((a, b) => dist(a.c, g.rig.p) - dist(b.c, g.rig.p));
          return near(g, S.hall, 24) && up[0] ? up[0].c : S.hall;
        },
        start: (g) => {
          g.say("sela", "It's awake. There's a hall ahead with a bad roof. Run!");
          for (const d of g.diggers) {
            d.range = 200;
            d.ear = [...g.rig.p];
            d.keen = 1;
            if (d.mood === "asleep" || d.mood === "leaving") {
              d.mood = "listening";
              d.t = 2;
            }
          }
        },
        tick: (g) => {
          if (near(g, S.hall, 18))
            later(g, "posts", 0, () => g.say("sela", "Three columns will do it. Hit them hard."));
        },
        done: (g) => g.roofs[0].state === "down",
      },
      goTo("out", "Get clear of the fall.", S.hallEnd, 7, {
        start: (g) => {
          const got = g.diggers.some((d) => d.mood === "buried");
          g.say(
            "sela",
            got
              ? "It's only sleeping. Deep. Good night, old thing."
              : "It won't cross that. Keep going.",
          );
          if (!got)
            for (const d of g.diggers) {
              d.mood = "leaving";
              d.deaf = 40;
              d.ear = null;
              d.range = 60;
            }
        },
      }),
    ],
  },
  {
    no: 4,
    name: "Fire under the ice",
    from: { at: S.hallEnd, look: norm(sub(S.coldLake, S.hallEnd)) },
    par: [120, 210, 360],
    steps: [
      {
        id: "lake",
        text: "Iven is knocking, a long way down.",
        mark: () => S.coldLake,
        start: (g) => g.say("sela", "Two sounds. Dripping, and under it, something that growls."),
        done: (g) => near(g, S.coldLake, 21) || near(g, S.lava, 23),
      },
      fetchAll(
        "flasks",
        "Two cold flasks on the lake bed. Hold your breath.",
        ["flask0", "flask1"],
        {
          start: (g) =>
            g.say(
              "iven",
              "Hello up there! I dropped my cold flasks in the lake. I'd quite like them.",
            ),
        },
      ),
      {
        id: "quench",
        text: "Drill down. Let the cold lake onto the fire.",
        mark: (g) => (near(g, S.coldLake, 26) || len(g.rig.p) > 128 ? S.lava : who(g, "iven").at),
        start: (g) => g.say("iven", "I'm on a rock in a pot of lava. Anything cold would be nice."),
        tick: (g) => {
          if (near(g, S.lava, 19))
            later(g, "steam", 0, () => g.say("iven", "Mind the edge! It bites."));
        },
        done: (g) => (g.tick % 30 === 0 && crusted(g) > 0.75) || near(g, who(g, "iven").at, 6),
      },
      {
        ...meet("iven", "It's setting hard. Get Iven off that rock."),
        start: (g) => g.say("iven", "You dropped a lake on it. I love you."),
      },
      goTo("run", "It's coming up behind. Run, or freeze it.", S.ledge, 7, {
        lamp: true,
        tool: "ice",
        start: (g) => {
          g.say("iven", "That made it angry. Shoot ice behind you if it gets close!");
          g.startSurge(20, 4.7);
          g.surge.held = 3.5;
        },
      }),
    ],
  },
  {
    no: 5,
    name: "The long bones",
    from: { at: S.ledge, look: norm(sub(S.nave, S.ledge)) },
    par: [90, 170, 300],
    steps: [
      goTo("nave", "Tamsin is knocking on bone.", S.nave, 17, {
        start: (g) => {
          g.surge.on = false;
          g.say("iven", "It's stopped. Tamsin's next. She climbs things for fun.");
        },
        tick: (g) => {
          const w = g.worms.some((x) => dist(x.body[0], g.rig.p) < 16);
          if (w)
            later(g, "worm", 0, () =>
              g.say("sela", "Lantern worms. They mend holes. We're the holes."),
            );
        },
      }),
      {
        id: "jaw",
        text: "Gas by the jaw. Strike a spark, then back off.",
        mark: (g) => at(g.gas[0].at, naveF, 0, -4.5, 0),
        start: (g) => g.say("tamsin", "I climbed in its mouth. It shut. Smell that? Light it."),
        tick: (g) => {
          if (g.gas[0].state === "lit")
            later(g, "fuse", 0, () => g.say("tamsin", "That's a hiss! Get back!"));
          later(g, "flint", 26, () =>
            g.say("odo", "There's crystal in the floor there. Hit it and it'll spark."),
          );
        },
        done: (g) => !!g.solids.get("jaw")?.gone,
      },
      {
        ...meet("tamsin", "Tamsin is in the skull.", 6.6),
        start: (g) => g.say("tamsin", "Best door I've ever seen."),
      },
      fetchAll("rope", "Legs hold on anything. Walk up a wall to her rope.", ["rope"], {
        lamp: true,
        tool: "legs",
        start: (g) =>
          g.say("tamsin", "My rope's on the spine, right at the top. She has legs now. Go on."),
      }),
      goTo("gate", "Down to the middle.", S.gateIn, 8, {
        mark: (g) => gateMark(g, norm(S.gateIn), false),
        done: (g) => len(g.rig.p) < CORE + 2,
        start: (g) => g.say("tamsin", "Down, then. I can hear the captain. Slow and steady."),
      }),
    ],
  },
  {
    no: 6,
    name: "The middle",
    from: { at: mul(norm(S.gateIn), CORE + 2), look: mul(norm(S.gateIn), -1) },
    par: [75, 140, 260],
    steps: [
      {
        id: "bolts",
        text: "No weight here. Fly. Drill out the three bolts.",
        mark: (g) => {
          const left = [...g.solids.values()].filter((s) => s.id.startsWith("bolt") && !s.gone);
          left.sort((a, b) => dist(a.c, g.rig.p) - dist(b.c, g.rig.p));
          return left[0]?.c ?? null;
        },
        start: (g) => g.say("maro", "Good, you brought a drill. It's holding me in. Three bolts."),
        tick: (g) => {
          const n = [0, 1, 2].filter((i) => g.solids.get(`bolt${i}`)?.gone).length;
          if (n === 1)
            later(g, "b1", 0, () =>
              g.say("maro", "One! Watch the arms. They've not stopped in a long time."),
            );
          if (n === 2) later(g, "b2", 0, () => g.say("maro", "Two! I can feel it breathing."));
        },
        done: (g) => [0, 1, 2].every((i) => g.solids.get(`bolt${i}`)?.gone),
      },
      {
        ...meet("maro", "Fetch the captain off the heart.", 7.5),
        start: (g) => {
          for (const a of g.arms) a.stopped = true;
          g.emit({ kind: "wake" });
          g.shake(g.rig.p, 0.8, 50);
          g.say("maro", "That's done it. It was never a planet. It was asleep.");
        },
      },
      goTo("leave", "Out by the far gate.", S.gateOut, 7, {
        lamp: true,
        mark: (g) => gateMark(g, norm(S.gateOut), true),
        done: (g) => len(g.rig.p) > CORE + 9,
        start: (g) =>
          g.say("maro", "The ship can't hear us from here. Straight on, out the other side."),
      }),
    ],
  },
  {
    no: 7,
    name: "The other sky",
    from: { at: mul(norm(S.gateOut), CORE + 11), look: norm(S.gateOut) },
    par: [110, 180, 320],
    steps: [
      goTo("crystals", "Up is the other way now. Climb.", S.crystals, 18, {
        // Slipped back into the middle? The gate first.
        mark: (g) => (len(g.rig.p) < CORE + 4 ? gateMark(g, norm(S.gateOut), true) : S.crystals),
        start: (g) => g.say("maro", "Drive her hard. I've fixed the drill so she runs cool."),
      }),
      fetchAll("lens", "Take a clear crystal for the beacon.", ["lens"], {
        start: (g) =>
          g.say("odo", "The beacon needs a lens. There, in the floor. That big clear one."),
      }),
      goTo("frost", "Keep climbing.", S.frost, 15, {
        lamp: true,
        start: (g) => g.say("tamsin", "Oh, look at it. Nobody's ever stood here."),
      }),
      {
        id: "south",
        lamp: true,
        text: "Break through.",
        mark: () => mul(S.south, 1.02),
        done: (g) => len(g.rig.p) > RADIUS - 0.5 && g.ground.ray(g.rig.p, norm(g.rig.p), 12) < 0,
      },
      goTo("beacon", "Light the beacon on the hill.", mul(norm(S.beacon), RADIUS + 4.5), 9, {
        done: (g) =>
          len(g.rig.p) > RADIUS - 1 &&
          dist(mul(norm(g.rig.p), RADIUS), mul(norm(S.beacon), RADIUS)) < 9,
        start: (g) => {
          g.vars.sky = 1;
          g.say("bryn", "Upside down, and there's still a sky.");
        },
      }),
    ],
  },
  {
    no: 8,
    name: "The way home",
    from: { at: mul(norm(S.beacon), RADIUS + 6.5), look: norm(sub(S.south, S.beacon)) },
    par: [110, 160, 260],
    steps: [
      {
        id: "down",
        text: "Straight back through. Don't stop.",
        mark: (g) => gateMark(g, norm(S.gateOut), false),
        start: (g) => {
          g.say("ship", "I see your light! Something's boiling under you. Come home, now!");
          g.vars.sky = 1;
        },
        tick: (g) => {
          if (!g.surge.on && len(g.rig.p) < RADIUS - 16) {
            g.startSurge(34, 4.5);
            g.say("maro", "It's coming up behind us. All of it.");
          }
        },
        done: (g) => len(g.rig.p) < CORE + 1,
      },
      {
        id: "through",
        lamp: true,
        text: "Through the middle!",
        mark: (g) => gateMark(g, norm(S.pit), true),
        start: (g) => g.say("sela", "It's singing. The whole thing is singing."),
        done: (g) => len(g.rig.p) > CORE + 8,
      },
      {
        id: "up",
        lamp: true,
        text: "Up! Up! Up!",
        mark: (g) => (len(g.rig.p) < CORE + 4 ? gateMark(g, norm(S.pit), true) : S.pit),
        start: (g) => g.say("maro", "Every bit of heat you've got left. Hard!"),
        tick: (g) => {
          if (len(g.rig.p) > 168)
            later(g, "half", 0, () => g.say("odo", "I know this dirt! That's my dirt!"));
          if (len(g.rig.p) > 236) later(g, "sun", 0, () => g.say("bryn", "Is that daylight?"));
        },
        done: (g) => len(g.rig.p) > RADIUS - 0.8 && g.rig.p[1] > 170,
      },
      goTo("home", "To the ship.", S.pad, 17, {
        start: (g) => {
          g.surge.on = false;
          g.say("ship", "Six of you. I count six. Get in.");
        },
      }),
    ],
  },
];

const TOOLS_AT: ToolId[] = ["winch", "pump", "sonar", "ice", "legs"];
const CREW_AT: CrewId[] = ["odo", "bryn", "sela", "iven", "tamsin", "maro"];

/** The story from the start of a chapter, with everyone found before it aboard. */
export function storyFrom(chapter = 1): Story {
  const scene = bigPlanet(chapter);
  for (let i = 0; i < chapter - 1 && i < CREW_AT.length; i++) {
    const c = scene.crew.find((x) => x.id === CREW_AT[i]);
    if (c) c.aboard = true;
  }
  for (const s of scene.solids) {
    if (chapter > 5 && s.id === "jaw") s.gone = true;
    if (chapter > 6 && s.id.startsWith("bolt")) s.gone = true;
  }
  if (chapter > 5) for (const g of scene.gas) g.state = "burnt";
  return { scene, chapters: CHAPTERS, first: chapter, tools: TOOLS_AT.slice(0, chapter - 1) };
}
export const skullAt = skull;
export const homeWay = add;
