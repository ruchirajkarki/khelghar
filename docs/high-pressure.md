# High Pressure

> Status: Playable · Route: `/high-pressure` · Rules package: `packages/high-pressure` · No server: solo, in the browser

## Overview

You're a very small firefighter with a very powerful hose. Where you point it, the fire goes out; the other way is where you go. The town is Tinderwick, it keeps catching fire, and it isn't bad luck.

- **Eight calls**, opened in order from a 3D map of the town: a bakery, a toy factory, a theatre in mid-show, a steamer with eleven cats, a fireworks shop, a tower going up, a runaway night mail, and the lighthouse.
- **Tonight's alarm**: a new street every night by the Kathmandu date, the same for everyone (alarm 1 is 24 December 2026). Opens after the first call. Results can be copied as text; nights in a row are counted.

Something small and hot is glimpsed at every call. It is a fire salamander that fell out of a locomotive's firebox and is only looking for somewhere warm. The last call turns the game round: carry it up the lighthouse through a storm, and keep it _dry_.

Nobody is ever hurt. People who have had enough leave by themselves, sooty and cross; you get your trousers singed.

## Controls

|                      | Touch                       | Mouse and keyboard       |
| -------------------- | --------------------------- | ------------------------ |
| Run, lean in the air | Left thumb, anywhere left   | W A S D                  |
| Look                 | Drag on the right           | Mouse, or arrow keys     |
| Fly (nozzle down)    | Hold Fly; drag it to look   | Space, or right button   |
| Spray (at the ring)  | Hold Spray; drag it to look | Left button, J or Enter  |
| Whirl (let go of it) | Hold Whirl                  | Shift or K               |
| Throw who you carry  | Throw (in Whirl's place)    | F, E, L or middle button |
| Pause                | Button, top left            | Esc or P                 |

On a phone the view comes round with you when the right thumb is busy or resting.

**Why two grips.** Three schemes were tried with simulated players. With one jet that only goes where you look, flying means looking at the ground: none of the pilots, clumsy or sharp, finished the bakery in seven minutes. With separate Fly and Spray grips all of them did, in two to four minutes. It is still one jet: water from flying lands under you and puts fire out, and spraying down lifts you.

## Rules

Numbers are in `TUNING` (`game.ts`) and `FIRE` / `FUELS` (`fire.ts`). Fixed steps of 1/60 s; the fire steps ten times a second.

- **Pressure** is air time: flying uses it up in about 3.5 s, boots on anything bring it back in about a second. With none left the jet still slows a fall.
- **The hose** is real: it bends round what's in the way (`hose.ts`), and when it runs out it holds you, or swings you. Caught for more than about a second, it comes off and the crew run you a new line from the nearest hydrant. Touching a hydrant joins it.
- **Fire** lives on spots of fuel scattered over every surface that can burn. A flame heats its neighbours, most of all above it and downwind, eats its fuel and smokes. Water takes the flame down, then cools the embers; embers left hot and dry come back after about six seconds. Closed rooms burn slowly and fill with smoke; opening one that is starved and hot lets it take a breath.
- **Oil** only spreads when it meets water. Foam canisters (40 s) put it out.
- **Too hot** and the hose gets away from you for a second. Falling off, or into the sea, puts you back at the last hydrant in about a second.
- **People** come when you reach them, unless they want something first (loaves, a piano pushed to the dock by the jet). Cats ride four at a time. Carry them to the blanket, or throw them: the two holding it run underneath.
- **Toys**: sprinkler and iron-curtain wheels, roof tanks, a helicopter's bucket, boards that fall when flooded (and put out what is below), belts, a lift, shells on fuses.
- **Waves**: each call flares up again twice, by time or by how many are out.
- **Brass**: one helmet for everyone out and fire out; a second if nobody is cross and enough still stands; a third inside the time. "Standing" is measured against what the same fire takes if nobody comes (`foresee()`). Under 6% it is lost. Mr Bunting, a tortoise, is somewhere in every call.

## Every call can be won

`Pilot` (`pilot.ts`) plays with the same stick, look and buttons, with hands as slow and shaky as `HANDS` says: clumsy, fair and sharp. The tests need a pilot to finish every call and a sample of nights. The seeds used for nights (`daily-seeds.ts`) were each finished by a fair and a clumsy pilot (`scripts/check-nights.ts`). The same pilots set the pace, par and `keep` of each call.

Three goes each, with the numbers as they are now: calls won, then time and how much still stood in the ones that were won, and brass out of 3 over all of them.

| Call       | Clumsy                  | Fair                     | Sharp                   |
| ---------- | ----------------------- | ------------------------ | ----------------------- |
| bakery     | 3 of 3, 252 s, 70%, 2.3 | 3 of 3, 211 s, 68%, 2.3  | 3 of 3, 229 s, 59%, 2.0 |
| toys       | 3 of 3, 158 s, 58%, 3.0 | 3 of 3, 128 s, 54%, 2.3  | 3 of 3, 142 s, 43%, 1.7 |
| theatre    | 2 of 3, 186 s, 84%, 1.3 | 3 of 3, 193 s, 71%, 2.7  | 3 of 3, 148 s, 85%, 3.0 |
| ship       | 3 of 3, 243 s, 50%, 1.3 | 3 of 3, 185 s, 53%, 1.0  | 3 of 3, 143 s, 77%, 2.3 |
| fireworks  | 3 of 3, 233 s, 55%, 1.7 | 3 of 3, 159 s, 54%, 1.7  | 3 of 3, 122 s, 83%, 3.0 |
| tower      | 3 of 3, 431 s, 28%, 1.3 | 3 of 3, 317 s, 27%, 1.7  | 3 of 3, 360 s, 26%, 1.7 |
| railway    | 2 of 3, 304 s, 18%, 0.7 | 3 of 3, 236 s, 25%, 1.3  | 3 of 3, 230 s, 75%, 2.7 |
| lighthouse | 3 of 3, 64 s, 100%, 2.7 | 3 of 3, 103 s, 100%, 2.3 | 3 of 3, 45 s, 100%, 3.0 |

## Code map

- `packages/high-pressure/src`
  - `game.ts`: one call, step by step. `solids.ts` (boxes and cylinders, in a grid), `fire.ts`, `hose.ts`, `folk.ts`.
  - `build.ts` writes places; `places/*.ts` are the eight calls and the town map; `models.ts` lists every prop with its size; `daily.ts` makes the nights.
  - `nav.ts`, `pilot.ts`: finding ways through the air, and the simulated players. `progress.ts`: the save.
- `apps/web/src/app/high-pressure`
  - `engine.ts` (loop, picture level, lost context), `view.ts` (scene, camera, shadows, who stands where), `scene.ts` (walls, frames, stairs, the town beyond), `beings.ts` and `hero.ts` (skeletons), `fx.ts` (jet, flames, smoke, sparks).
  - `light.ts`: the place cut into cells of 1.2 m, in two small 3D textures: lamp light and open sky (worked out while loading), and fire light, soot and wet (ten times a second). Walls, props and people all read them, so a hundred flames light a street with no real lights, and soot and puddles stay where they were made.
  - `shader.ts`: the one surface shader. 24 scanned surfaces in a texture array; each corner says which it wears, its paint and its shade.
  - `controls.ts`, `sounds.ts`, `sprite.ts` (generated), `quality.ts`, `high-pressure-game.tsx`.

## Art and sound

All in `apps/web/scripts/art/high-pressure`, in Python (needs `uv`, and `npx` and Khronos `ktx` to pack):

- `forge.py`, `kit.py`: about ninety props built from bevelled boxes, turned shapes, tubes, cut-outs and cloth, with shade ray traced into the corners.
- `people.py`: twelve people and animals sculpted as distance fields, garment by garment, with bones and weights from the same field.
- `flames.py`, `fxpack.py`: flames and smoke filmed from our own small 3D gas simulation; smoke keeps how much light reaches it from above and below, so fire glows inside it.
- `surfaces.py`, `skies.py`: CC0 scans and skies from Poly Haven. `sounds.py`: CC0 recordings from freesound.org. Both on `/credits`.
- `look.py` photographs any model large, ray traced, to judge it. `pack.sh` squeezes everything.

## Picture levels

Low, medium and high (`quality.ts`), picked from the device, changeable in Settings, and stepped down by itself when frames stay slow.

Measured in a browser at 390 x 760. The first frame of a call also draws the shadows of everything that stands still, once; the other numbers are for the frames after it.

|                                  | Low                | Medium                                       |
| -------------------------------- | ------------------ | -------------------------------------------- |
| Download for a first call        | 3.9 MB             | about 7 MB, 1.8 of it after play has started |
| Draw calls                       | 27 to 60           | 22 to 48                                     |
| Triangles                        | 113,000 to 204,000 | 50,000 to 203,000                            |
| Triangles, first frame of a call | not measured       | up to 325,000                                |
| Pictures in memory               | 22 MB              | 37 MB                                        |

One step of the rules takes 0.1 to 0.6 ms on the build server.

A call announces itself in the page with a `high-pressure` event carrying the `Engine`, so a browser check can play through the real controls and read what a frame costs (`engine.report()`). Nothing on the site listens.

## Accessibility

- Calm camera (no shake, no stretch), on by itself with reduced motion. Look speed, flipped look, aiming help.
- Heat, pressure, warmth and time are shown by shape, needle or words as well as colour. People have pins with distances; out of sight they become arrows.
- Shells and bangs are bursts of streaks, never a full-screen flash.
- Pauses when the tab is hidden.

## Changing it

- After touching `TUNING`, `FIRE`, a place or the pilot, run `pnpm --filter @khelghar/high-pressure test`.
- After touching `daily.ts`, `build.ts` or anything a night uses, make the seeds again.
- A new prop needs its size in `models.ts`, a builder of the same size in `kit.py`, and a run of `pack.sh`.

## Not built

- Saving to the account (the shared solo save would fit).
- A theme key: the town looks the same in every site theme.
