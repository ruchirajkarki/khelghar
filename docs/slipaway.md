# Slipaway

> Status: Playable · Route: `/slipaway` · Rules package: `packages/slipaway` · Server room: none

## Overview

You're Nori, a giant Pacific octopus. Tonight you're breaking out of the aquarium. It is a 3D
stealth and climbing game played with a body that has no bones: you walk up walls and across
ceilings, pour through gaps, hang by one arm, steal keys, and turn into whatever you're sitting on
when the guard's torch comes round.

It has its own look in every site theme.

## How it plays

- **Move.** The stick (or WASD) crawls over any surface at any angle. A held stick keeps going the
  way it was going round a corner, so one push goes up a wall and on over the ceiling. Something too
  low to crawl under but higher than the beak (about 10 cm) is poured through; the arms feel for a gap
  that is not quite lined up.
- **Jump** leaps; off a ceiling it lets go. Held in the air, one arm catches whatever is overhead and
  she swings; let go to fly on. In water it is a jet.
- **Hide.** Keeping still, the skin takes on the colour, pattern and bumps of what she's holding in
  about a second; holding Hide does it in half that. Beside a coral, a pan, a wet floor sign, a soft
  toy, a lump of snow or a valve, Hide becomes that, and then a torch can shine straight on her.
  Moving breaks it, except a slow creep with Hide held. How hidden she is shows on the skin itself.
- **Arms.** Point (or tap) and press Arms. An arm goes and does the job by itself while the body moves
  on, up to 2.75 m away, and several can work at once. Switches and cranks work only while held.
- **Water.** Out of water she dries in about 100 seconds, slower wearing the glass bowl, not at all in rain.
  Every room has water. In water she is where an octopus should be: nobody chases her.
- **Being caught** is a ride in a bucket to the nearest water, back in play in under two seconds, and the
  building is a little different after: always something that helps.

## The building

One connected building, drawn once in `building.ts`:

| Room             | Water                 | On the way                                     | Ways on                                | Friend                        |
| ---------------- | --------------------- | ---------------------------------------------- | -------------------------------------- | ----------------------------- |
| Reef Hall        | your tank, touch pool | a sleepy guard with a torch                    | under the kitchen door, ceiling grille | seahorses                     |
| Kitchens         | sink, mop bucket      | a cleaner with headphones                      | hood and fan, serving hatch            | lobster, two straps           |
| Ducts            | drip tray             | a crab who pinches; a fan                      | penguins, or the shop                  | the crab, for something shiny |
| Penguin house    | pool                  | penguins who honk for the guard                | pool drain, two clamps at once         | Gerald, for two fish          |
| Gift shop        | fountain              | the guard, asleep by his keys                  | keys, or the sprinkler alarm           | pufferfish                    |
| Plant room       | sick bay, sump        | steam, the guard on the walkway                | three valves flood it, then the sluice | turtle, two latches           |
| Great Tank       | all of it             | the pin of the sea gate (a sea lion, two fish) | skylight                               | the whale shark               |
| Roof and harbour | rain, the sea         | gulls, guard, cleaner, gusts                   | the winch, then the sea                |                               |

24 lost coins, three to a room, are in the awkward places. The ending depends on who came with you.

**The nightly errand** (`errand.ts`): five things left behind, a different five each night (Kathmandu
date, number 1 is 23 December 2026), in two to four rooms next to each other with every way open. Fetch
them and be back in the water you started in. Under 1:30 is three shells, under 2:40 two; being
carried back costs one.

## Octopus facts it leans on

Checked against [Wikipedia: Octopus](https://en.wikipedia.org/wiki/Octopus): large species pass through
gaps a little over 2.5 cm; two thirds of the neurons are in the arms, which act partly by themselves;
suckers taste; skin changes colour and texture; the pupil is a slit kept level; some species crawl out
of water for short times; the giant Pacific octopus usually weighs 10 to 50 kg. Drying in 100 seconds is
a game number.

## How it's made

- **Rules** (`packages/slipaway`): fixed steps of 1/60 s, no drawing. The building is a set of distance fields
  (`solids.ts`): "how far is the nearest thing and which way is out" answers crawling, squeezing,
  gripping, sight and the camera. `night.ts` is the whole game in one `step`.
- **Simulated players** (`pilot.ts`) use only the stick, the camera and the buttons. A beginner, an average
  player and an expert differ in how fast they notice, how straight they steer and how often they stop.
  `winnable.test.ts` plays whole nights by every route and many errands with them.
- **Picture** (`apps/web/src/app/slipaway`): `stage.ts` draws rooms by what can be seen, `nori.ts` bends one skin
  round the arms, `surface.ts` holds the materials. Rooms and skin read the same 16 photographed surfaces laid
  flat on the world, so a tiled floor's lines run straight across her. In the ducts the near walls are not
  drawn, so the camera looks in from outside; it never rolls. Backed into
  something solid, it cuts away what stands between (`cut`, the near plane), so she's never hidden.
- **Low, medium and high** are picked by device, can be changed in the pause sheet, and drop by themselves.
- **Saves**: localStorage `khelghar:slipaway`; anything broken is read as far as it makes sense (`save.ts`).

### Rebuilding the art

All in `apps/web/scripts/art/slipaway`, Python with numpy, scipy, scikit-image, xatlas, fast-simplification
and Pillow, plus Blender and Khronos `ktx`:

1. `textures.py` fetches the CC0 surfaces; `octopus.py`, `folk.py` and `animals.py` sculpt the living things.
2. `tsx dump.ts > plan.json` writes out the building; `areas.py` models the rooms and props from it.
3. `bake.py` (Blender) bakes each room's light; `finish.py` puts model and light together.
4. `pack.sh` compresses it all into `public/models/slipaway` and `public/textures/slipaway`.

After moving anything in `building.ts`, do 2 to 4 again. `sounds.py` cuts the sounds from CC0 recordings.
