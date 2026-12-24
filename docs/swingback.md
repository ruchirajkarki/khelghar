# Swingback

> Status: Playable · Route: `/swingback` · Rules package: `packages/swingback` · Server room: none

## Overview

A creature the size of a mountain range is crossing the world with a jungle on its back. You are a
young gibbon at its tail; your family is up at its head. You swing there, hand over hand.

Solo, 3D (Three.js), in the browser. It has its own look in every site theme; panels and buttons use
the theme.

## How it plays

- **One finger.** Press: reach out, and hang on to whatever the hand meets. Let go: fly. Slide while
  pressing: lean left or right, or toward a higher or lower hold. Mouse and touch are the same. Keys:
  hold Space, lean with the arrows or A/D (W/S for higher and lower), P to pause.
- **Swinging** is a weight on an arm. Holding on pumps the swing by itself. Letting go on the way up,
  between about 30 and 50 degrees, gives a little more speed ("Well let go").
- **The giant's steps.** A footfall presses everything down; then its back drops away and for about
  a second you weigh a third of normal. Let go then and you fly about twice as far. The foot mark at
  the top right fills up to the next step and lights while letting go throws you.
- **Flow.** Every catch without a fall lengthens the line. A longer line is worth more points a catch
  and swings faster.
- **Falling** costs the line and about a second and a half: you land in something soft, the giant's
  hide twitches, and you're back on your last hold. After three falls at one gap reaching gets
  easier; after six you're thrown past it.
- **Leaves.** Hold on with nothing in reach and falling, and a broad leaf opens (one to start with,
  up to three, picked on the way). In the giant's breath a leaf climbs.
- **Things to use:** boughs, young boughs that fling, dead ones that snap after 1.5 s, vines, the
  giant's hair, ribs and tines, walls to run along, trunks and a tusk to slide down, birds' feet, the
  claw it scratches with.
- **Figs** are points along the line. Each place hides three **sun figs** on side ways.
- **Leaves for a run:** one for getting there, a second and third for the scores in `LEAVES`
  (`progress.ts`), set from simulated players.
- **Your best run** swings beside you as a pale ghost (can be turned off).
- **Today's crossing:** one a day, the same for everyone, by the Kathmandu date (number 1 is
  2026-12-24), with an odd thing about the walk that day.

## The six places

| Place         | What it is                          | What happens there                                             |
| ------------- | ----------------------------------- | -------------------------------------------------------------- |
| The tail      | mossy forest at sunrise             | the first steps; the tail sways; a first bird                  |
| Rib canyon    | hide and bone at noon               | wall runs; its claw comes scratching; the great ribs           |
| The wet flank | waterfalls, then the open sea       | it wades in; steps part the falls; it shakes itself dry        |
| The spine     | bare plates in a storm              | gusts, lightning, a long lean each way, a wind from behind     |
| The ear caves | dark, with glowing mushrooms        | it lies down and sleeps; leaves ride its breath; it wakes      |
| The crown     | forest and tines at sunset          | a flock of birds, its eye, the tusk, and the family            |

## How the simulation works (`packages/swingback`)

Everything is worked out as the forest feels it, riding on the giant. The ground never moves; weight
does: `giant.ts` gives gravity from the time since the last footfall (`weight`) and the lean. The
view tips the sky and the land below the other way.

`game.ts` runs 120 fixed steps a second. A held gibbon is a point on an arm; the hold may bend
(boughs), swing (vines) or travel (birds, the claw). In the air, a pressed finger picks the hold the
flight will pass nearest (`choose`), leans toward it with a limited push (`assist`) and takes it at
the best moment (`catching`). Numbers that decide the feel are in `tuning.ts`.

`course.ts` is the drawing kit (`Builder`): holds, walls, slides, birds, fruit, gaits, leans, winds
and falling water, laid out by distance along the way. `places.ts` has the six places, `daily.ts` the
daily one. Gaps: 8 to 10 is easy, 12 wants a good swing, 16 and more a footfall.

`bot.ts` has three simulated players who only have the finger and what can be seen: clumsy (lets go
at rough moments, presses late, steers badly), average and expert.

| Six places in a row   | clumsy  | average | expert  |
| --------------------- | ------- | ------- | ------- |
| Time                  | 32 min  | 14 min  | 13 min  |
| Falls a place         | 8 to 21 | 0 to 2  | 0 to 1  |

**Tests** play every place with the expert (never thrown past a gap) and the clumsy player, reach
every sun fig, and cross six months of dailies. Re-run them after touching a place, `daily.ts`,
`tuning.ts` or `giant.ts`; a changed `daily.ts` or `Builder` changes the dailies.

## The view (`apps/web/src/app/swingback`)

- `stage.ts` loads, lights and runs it; `world.ts` sweeps the giant's back along the way and plants
  the forest (`scenery.ts` says how each place looks); `outside.ts` is the sky, the land or sea below.
- `ape.ts`: no recorded clips. The holding hand is put on the hold by inverse kinematics; the other
  limbs hang on springs driven by what the body does. `beasts.ts`: birds, claw and the giant ahead.
- `camera.ts` follows along the way, looks to the next holds and widens with speed. Anything between
  it and the gibbon is thinned out (`clearView` in `surfaces.ts`).
- Quality (`quality.ts`): low, medium, high; guessed from the device, drops by itself after two
  seconds of slow frames, or set by hand. "Steady" camera (also on with reduced motion) removes most
  shake, roll and widening.
- Progress is in localStorage (`khelghar-swingback`, ghosts in `khelghar-swingback-ghost-<place>`).

## Rebuilding the art and sounds

Scripts are in `apps/web/scripts/art/swingback`. Python with numpy, scipy, scikit-image, numba,
xatlas, fast-simplification, pillow and soundfile:

1. `fetch.py <downloads>`: CC0 scans and skies (Poly Haven, ambientCG).
2. `textures.py <raw> <downloads>`: tiling surfaces, the sheet of leaves, skies and their light.
3. `gibbon.py`, `giant.py`, `bird.py`, `props.py <raw>`: sculpted as distance fields, meshed, unwrapped
   and baked. `look.py` draws any of them from any side in seconds.
4. `pack.sh <raw> apps/web/public`: meshopt models and KTX2 textures (needs `ktx`).
5. `sounds.py <freesound mp3s> apps/web/public src/app/swingback/sprite.ts`: every sound, from the CC0
   recordings listed in it.
