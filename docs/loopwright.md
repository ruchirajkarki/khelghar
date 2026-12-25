# Half a Coaster (loopwright)

> Status: Playable · Route: `/loopwright` · Rules package: `packages/loopwright` · Server room: none

## Overview

You're in the front car of a roller coaster, and the track ends just ahead. You draw the rest while
you ride it. The seaside town of Saltmouth ran out of money halfway through its coaster; seven places
later your last rail meets its first one. The folder, route and package are called `loopwright`; the
name on the page is Half a Coaster, because other games are called Loopwright.

It has its own look in every site theme; sheets and buttons use the theme.

## How it plays

- **Drawing.** The railhead runs about 1.75 seconds ahead of the wheels. The stick bends it: up climbs,
  down dives, sideways turns (it banks by itself). Hold up all the way round for a loop. Twist lays one
  corkscrew. Let go and the rails level out and straighten.
- **The only life is track.** If the rails would hit something, the last 26 m are torn back and you try
  again with the wheels that much closer. Run out of rails and the train flies off the end; 1.5 s later
  you are back at the last ring. Each repeat at the same ring quietly helps a little more.
- **Honest energy.** Height buys speed and loops cost it. The slower the train, the tighter the rails may
  bend. Below 6.5 m/s tyres under the rails push it along for up to 90 m, then it rolls back.
- **Rings.** Launch rings throw the train forward, refill the tyres and are where you start again.
- **Jumps.** Between two striped posts no rails can be laid. The run-up lines itself up; the far side is
  a wide window.
- **Points** for loops, corkscrews, airtime, drops, near misses, gaps, hoops, skimming, top speed and
  jumps. Repeats are worth less, and thrills within 5 s of each other multiply up to three times.
- **Riders.** Six people, each keen on one thing: Odile (upside down), Pip (floating), Mars (near misses),
  Mr Finch (speed), Madame Vale (drops), Captain Oake (skimming). You see them in the mirror. Someone who
  has waited too long asks with their hands, and a small sign shows the same thing. Stars: one for getting
  home, one when half of them are on their feet, one when all are.
- **After the ride** you can ride the finished coaster again from any seat, from behind, from beside the
  track or flying alongside, and send it as a link.
- **Ride of the day**: a course by the Kathmandu date, no. 1 on 2026-12-23.

Controls: drag anywhere, or arrow keys / WASD; Space, left Shift or the button for Twist; Esc or P
pauses. Settings: comfort (steady horizon, less roll and shake, wider view; on by default with reduced
motion), view, which way is up, detail.

## The places

| Place                 | What is there                                               |
| --------------------- | ----------------------------------------------------------- |
| Saltmouth             | Pier, streets, clock tower, funfair, lighthouse             |
| Hammerfall Works      | Presses, gears, furnaces, conveyors, all indoors            |
| Coffin Creek          | Rock arches, a mine tunnel, a steam train alongside, a jump |
| The Drowning Mile     | Storm at sea: ships, a rig, a wreck, waterspouts            |
| The Ninth Cloud       | Balloons, airships, peaks, a jump between clouds            |
| Pad Thirteen          | A hall, pipe racks, and a climb round a rocket as it leaves |
| Saltmouth, that night | Fireworks, the funfair lit up, and the old track            |

All of them are made up.

## Rules package

- `head.ts` moves the railhead, `ride.ts` the train, score, riders and restarts, `track.ts` stores a sample
  every half metre, `course.ts` turns a place into a bending corridor and a list of solid shapes.
- `kinds.ts` says what is solid about each kind of thing. The models are built to those sizes, so change
  both together. Moving parts count as solid everywhere they reach, so nothing depends on timing.
- `pilot.ts` has three simulated players (clumsy, average, expert) that only move a thumb, with a person's
  delay and error. The tests make all three finish every place, and an average one the first 40 daily rides.
  `scripts/tune.ts` prints how they did: times, falls, closest calls, forces.
- `code.ts` packs a finished coaster into about 550 letters: strides of 7 m, two bends and a roll each,
  squeezed with an adaptive range coder. A decoded coaster is ridden again by the same physics
  (`replay.ts`). Codes name their place or day, so a changed place or daily generator bends old codes.
- `save.ts` is the save: best ride of each place with its code, and daily bests. It uses the shared solo
  save (`lib/game-save.ts`).

## Drawing it

- `stage.ts` steps the ride at 60 steps a second and draws it; `scenery.ts` merges a place into 80 m pieces
  in three weights; `rails.ts` bends one modelled metre of track along the ride on the graphics card;
  `train.ts` and `person.ts` are the cars and riders (18 bones each, blended poses, springs, faces);
  `effects.ts` is sky, sea, clouds, sparks and rain.
- Nearly everything wears one material (`surface.ts`): a stack of 24 surfaces, with the layer, tint, shade
  and glow kept on each vertex. That is what keeps the number of draw calls low.
- Detail is low, medium or high, guessed from the device, changeable in settings, and drops by itself when
  frames are slow. `?measure` in the address keeps it still and puts the scene on `window.coaster`.

## Building the art and sound

Everything is made by the scripts in `apps/web/scripts/art/loopwright` (Python 3.12 with numpy, scipy,
pillow, scikit-image, xatlas, fast-simplification, embreex, trimesh, soundfile; plus `npx`, `ktx` and
`ffmpeg`):

1. `textures.py <downloads> <maps>` and `clouds.py <maps>/clouds.png`: surfaces and skies from CC0 scans, and
   clouds marched through noise.
2. `town.py`, `works.py`, `wilds.py`: the places, the train and the rails, built with `kit.py`.
3. `people.py <raw>/people`: the riders, sculpted as distance fields and baked.
4. `look.py` renders any of them large, to judge it.
5. `pack.sh <raw> <maps> apps/web/public`: compress.
6. `sounds.py get|look|cut`: CC0 recordings into loops, `effects.mp3` and `sound-table.ts`.

## Not checked

Smoothness on a real phone, how it feels in the hand, and the sound by ear.
