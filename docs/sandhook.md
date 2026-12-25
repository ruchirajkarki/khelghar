# Sandhook

> Status: Playable · Route: `/sandhook` · Rules package: `packages/sandhook` · Server room: none

## Overview

Huge gentle animals swim under a sea of sand. Old iron from a forgotten war is stuck in their hides. You have a board, a rope and a good arm: hook on, get dragged across the dunes at speed, work your way in, climb aboard and pull the iron out. Nobody is ever killed. A freed beast swims along beside you, and later you call it and ride it over places a board can't cross.

It keeps its own look in every site theme; buttons and panels use the theme.

## How it plays

One thumb, or a few keys. **Hold** means hold on: crouch, throw and keep the rope, cling, haul. **Slide** (A and D) leans. **Let go** means let go: hop, jump across, run. Sliding down (S) hauls harder.

- **The board** slides along its length and hardly at all across it. Everything comes from that: carving, spray, and swinging out wide on the rope to pass the beast at about twice its speed.
- **The rope** goes slack, tight, sings, then snaps. Slack is wound in at once, so a hard swing also brings you closer.
- **Climbing on.** A fresh beast won't have you near it. Leaning on the rope tires it (the bar at the top). Once it's under half, come alongside and let go.
- **On its back** you run on your own. It bucks, rolls, dives through the sand or leaps, each with a warning; hold on, or lean against the roll. Holding tires your arms. Grindle's plates and Wen's sail have to be walked round.
- **The iron** comes out while the hide is soft. When it clenches, ease off or your hands slip.
- **Off again.** Each iron throws you clear, back onto the board. After the last, the beast runs and leaps; let go at the top.
- Falling costs a second or two, never the ride.

### The rides

| Ride                    | What's in it                                                                             |
| ----------------------- | ---------------------------------------------------------------------------------------- |
| Moller                  | The digger. Dives: let go before the rope goes under with it                             |
| The soft miles          | Flags, then Moller carries you, diving under bars of rock                                |
| Kesh                    | The leaper, on dunes lightning turned to glass                                           |
| The broken shelf        | Raiders; Kesh leaps four chasms                                                          |
| Tarrow                  | The herd mother, at night, on sand that glows where it's stirred. Go in over the others  |
| The blockade            | Hop between three of the herd round nets, lie flat under cables                          |
| Grindle                 | The wall-breaker, through a canyon of ribs, with raiders                                 |
| The city under the wind | Roofs come up out of the sand; Grindle charges the patched walls                         |
| Old Wen                 | Round and round a storm, with lightning                                                  |
| The Sleeper             | The desert itself: five irons like towers, a friend on the rope for each, and the waking |

Raiders come alongside on sand yachts, wind up, and cut your rope if you're still beside them. Hook the masthead and lean away and they tip over, unhurt and shouting.

Each ride has three marks: Swift (a time), Clean (at most two falls or lost ropes) and Found (a small thing left on a cairn somewhere off the way). Finds unlock three more boards. Each beast's iron builds something at the camp, and better rope or a longer throw comes with it (`gearOf`).

**Today's ride** is one beast on new sand, the same for everyone by the date in Kathmandu (day 1 is 23 December 2026).

## Every ride can be won

`Pilot` (`pilot.ts`) is a pretend rider with a player's controls and faults: how late its thumb is, how shaky its lean, how hard it swings, how often it misses a warning. `winnable.test.ts` has a beginner, an average rider and an expert play every ride, and the average one play sixty days. The same riders tuned the game. After changing any number, run

```
pnpm --filter @khelghar/sandhook test
```

## Code map

- `packages/sandhook/src`
  - `land.ts`: a 2 km square of heights that repeats for ever, what the ground is made of, solid things. `places.ts` puts ribs, towers and rocks on it.
  - `board.ts`, `rope.ts`: the feel. `RIDE` and `ROPE` hold the numbers.
  - `beasts.ts`: size, shape and habits of each beast. `beast.ts`: one alive; the body follows the path of its nose.
  - `ride.ts`: one ride in steps of 1/60 s, hands in and events out. `aboard.ts` (the back, the haul, getting off), `mount.ts` (riding a friend), `raider.ts`, `sleeper.ts`.
  - `quests.ts`: the ten rides and the daily one. `progress.ts`: the save, marks, boards.
- `apps/web/src/app/sandhook`
  - `engine.ts` runs it. `view.ts` is the scene and the camera. `hud.ts` is the words and marks over the ride.
  - `sand.ts`: nested squares of mesh that read the rules' own height grid in the vertex shader; ripples, slip faces, long baked shadows, glass, blown sand and night glow in the fragment shader. `trails.ts`: a map that follows you and remembers furrows and mounds.
  - `creature.ts` lays each skeleton along `Beast.frame`. `person.ts` poses the rider from where hands and feet must be; `rider-view.ts` says where that is. `line.ts`: rope and scarf.
  - `air.ts`: sky and haze from one set of numbers (`look.ts`). `grains.ts`: sand in the air. `things.ts`: everything that stands still.
  - `camp-view.ts`, `ending-view.ts`, `panels.tsx`, `sandhook-game.tsx`: camp, ending and screens. `store.ts`: localStorage `khelghar-sandhook` and `khelghar-sandhook-settings`.

A ride's engine is announced in the page with a `sandhook` event when it's made, so a browser check can play through the real controls and read what a frame costs (`view.cost`). Nothing on the site listens.

## Art and sound

Everything is built by the scripts in `apps/web/scripts/art/sandhook`:

```
node (tsx) shapes.mjs > raw/shapes.json     # sizes of the beasts, from the rules
./run.sh beasts.py raw                      # five beasts and the Sleeper
./run.sh rider.py raw                       # the rider and the raiders
./run.sh props.py raw photos                # iron, boards, yacht, finds, ruins, camp
./run.sh textures.py raw photos             # ripples, grain, skin close up
./pack.sh raw ../../../public               # needs npx and ktx (nixpkgs#ktx-tools)
./run.sh sounds.py recordings ../../../public ../../../src/app/sandhook/sprite.ts previews
```

- `kit.py` is the sculpting kit: shapes are distance fields melted together, meshed, thinned and unwrapped, with relief, shade and colour baked from the field. `view.py` renders a model large, to judge it, without Blender. Add `--draft` for a quick look.
- Moller is after golden moles and wombats; Kesh after sandfish skinks and dolphins; Tarrow after camels, saiga and elk; Grindle after ankylosaurs and snapping turtles; Wen after sail-backed synapsids and walruses; the Sleeper after tortoises and sandstone.
- Photographs (Poly Haven) and recordings (freesound.org) are CC0 and on `/credits`. The beasts' voices are camels, cows, alligators and a seal, slowed down. The rope's singing is wind put through the resonances of a tight line.

## Picture levels

Low, medium and high (`quality.ts`), picked from the device and changeable in Settings; the view drops resolution and then a level by itself when frames stay slow.

BUDGET

## Accessibility

- Every warning has a word and a shape as well as a sound and a colour. Off-screen beasts get an arrow.
- "Gentler beasts": longer warnings, stronger rope. "Calmer camera" (on by default with reduced motion): less shake, lean and widening.
- Touch, mouse or keyboard alone will do. It pauses when the tab is hidden.

## Not done

- Nobody has judged the feel or the sounds in person, and it hasn't been tried on a real phone.
- Progress stays on this device; the shared solo save would fit.
