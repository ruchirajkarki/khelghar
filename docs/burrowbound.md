# Knockdeep

> Status: Playable · Route: `/burrowbound` · Rules package: `packages/burrowbound` · Server room: none

Three small itch.io games were already called Burrowbound, so the name on screen is Knockdeep. The slug,
branch, route and package keep the old one.

## Overview

Your crew went down into a small planet to find out what was knocking, and got stuck. You have a drilling
machine. Everything under you is solid ground that you cut in any direction, seen from close behind in
your own lamps, and whatever you break into runs down the tunnel after you.

It has its own look in every site theme; menus use the theme.

## How it plays

- **Drive.** Hold anywhere and pull with a thumb, or hold the mouse button and point; W and the arrow keys
  also work. The drill bites by itself when there is ground ahead. In a tunnel the machine is braced and stays where
  you leave it, at any angle; in a cave it falls and drives on the floor.
- **Hard** drives the drill faster, hotter and louder. At full heat it boils over and locks for 2.2 s. Ice, water and rest cool it.
- **Kinds of ground** differ in speed, heat, noise and shake (`materials.ts`). Iron and crystal strike sparks. Nothing cuts the builders' plate round the middle; its gates are the way through.
- **Down** is always towards the middle and gets weaker on the way: 10 m/s² at the surface, nothing at the core, where the exhaust is enough to fly on.
- **Fuel, heat, hull, air.** An empty tank only slows the machine. The hull mends itself after 7 s of peace. Under water there are 14 s of air (three times that with the pump).
- **Lamps** are planted at each chapter and at the hard parts of some. When the hull goes, the ship winches you back to the last one in
  about a second, with the ground as it was then. Nothing is ever lost for good, and no one dies.

Each of the crew brings something:

| Who    | Tool      | What it does                                                                         |
| ------ | --------- | ------------------------------------------------------------------------------------ |
| Odo    | Winch     | Hold to see where it would catch, let go to fire; it reels the machine in and swings |
| Bryn   | Pump      | Drinks water and sand ahead, cools the engine, three times the air                   |
| Sela   | Ping      | Shows the walls for a while, and rings where it lands: ears turn that way            |
| Iven   | Ice       | Water to ice, lava to stone; stuns what it hits, holds back the lava behind you      |
| Tamsin | Legs      | Holds on to walls and roofs; the button leaps                                        |
| Maro   | Full bore | Driving hard makes half the heat                                                     |

## The story

One planet, 280 m from middle to surface, laid out in `planet.ts`. Each chapter is a list of steps in
`story.ts` (a marker, a line of text, and a test for being done).

1. **Five knocks**: the pit, a glowing hollow, embers for the tank, Odo's ledge, and a swing on the winch.
2. **The drowned hall**: a hose in a pocket of running sand; Bryn's bell on the bed of a lake that has to be let out into the dry cave below.
3. **The sleeping city**: Sela in the bell tower, a blind digger that hunts by sound, two listening horns, and a hall whose roof comes down when three of its five columns go.
4. **Fire under the ice**: flasks on the bed of a cold lake, which then has to be let down onto the lava round Iven's rock. Then the lava comes up the tunnel behind.
5. **The long bones**: lantern worms that mend your tunnels shut, gas by the jaw of something enormous, and a walk up the wall for Tamsin's rope.
6. **The middle**: no weight, turning arms, three bolts, and the captain on top of the heart.
7. **The other sky**: up through crystal and ice, out upside down into a night with an aurora, and a beacon to light.
8. **The way home**: straight back through with the lava behind, to the ship. Then the planet as glass with every tunnel you dug lit up in it.

Sixteen lost things (two a chapter) are off the straight way. Chapters can be dug again from the list; each has gold,
silver and bronze times.

## Daily dig

`dailyDig(n)` makes a planet of 110 m from the day's number (Kathmandu date, #1 = 2026-12-23): three pods at different depths,
lakes, lava, sand, gas and pockets of fuel, in one of five moods (wet, hungry, hot, wormy, frozen). Bring all three back to
daylight. Par times come from the length of the round trip.

## How it works

- **Ground** (`ground.ts`, `shapes.ts`): cells of 1.25 m with depth and kind, in blocks of 16³ that are made when first looked at from
  the planet's plan (depth layers, noise, and a list of caves, solids and pools). Cutting and filling change the cells. A snapshot keeps only changed blocks.
- **Water, lava and sand** (`flow.ts`): each cell holds some and passes it on by height above the planet's middle and the weight behind it, so it works at any angle. Only disturbed cells are worked on. Sand is the same with a slope it can hold. Water on lava makes stone and steam.
- **Surface** (`surface.ts`): naive surface nets, with shade from nearby ground and up to four kinds of ground per block, run in a worker.
- **Machine** (`rig.ts`): 60 steps a second, no physics library. **Camera** (`chase.ts`): in a tunnel it follows the machine's own trail, which is always open; in a cave it stands off and comes in when a wall is in the way. Tests check that it is never inside the ground.
- **Drawing** (`apps/web/src/app/burrowbound`): `stage.ts` reads the game and never changes it. Everything stone, bone, wood or ice wears the same stack of ground textures, laid on from its two best sides (`ground-material.ts`); made things have baked sheets.
- **Quality**: low, medium, high (`quality.ts`), picked from the device, dropped by itself when frames are slow.
- **Progress** is in localStorage (`khelghar:burrowbound`): chapter, times, lost things, every way dug (thinned out), daily scores, settings.

## Simulated drivers

`pilot.ts` has a beginner, an average driver and an expert. They read the same marker a player sees and use the same stick and buttons,
late and with a shaky hand. The tests play every chapter and the first twelve daily digs with them; `DIG_DAYS=60 pnpm --filter @khelghar/burrowbound test`
plays more days. Re-run after any change to numbers, places or steps.

## Art and sound

Scripts in `apps/web/scripts/art/burrowbound`:

- `kit.py` (worn materials, parts, unwrapping, baking), `machine.py`, `crew.py`, `beasts.py`, `works.py`, `grown.py`: Blender 5, run as `blender -b --factory-startup -P <script> -- <folder> full`.
- `ground.py`: the CC0 photo scans (listed in it) made into the ground's texture stack.
- `pack.sh`: squeezes models (gltfpack) and textures (ktx) into `apps/web/public`.
- `sounds.py`: cuts every sound from CC0 recordings by Joseph Sardin (BigSoundBank), listed in it.

## Play counts

`countVisit("burrowbound")` at the first drive of a visit; it is in `COUNTED_AT_START`.
