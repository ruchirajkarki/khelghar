# Scrapheart

> Status: Playable · Route: `/scrapheart` · Rules package: `packages/scrapheart` · Server room: none

## Overview

You are a glowing magnetic heart in a scrapyard. Hold the magnet and junk flies in and becomes your body: a drain pipe is a leg, a car door a shield, a crane hook a fist, a bus makes you a giant. Then you fight other hearts with bodies of their own. Parts come off when they're hit, and whatever is on the ground belongs to whoever pulls it in first. Lose everything and you're a bare heart rolling for your life; catch one good piece and the yard rushes to you.

Solo, in the browser, no game server. It has its own look in every site theme.

## Requirements

Built:

- 63 kinds of junk to wear and 18 more that belong to the foes (all of which can be torn off, and most worn). Each has a size, a weight, places it fits and sometimes a trait: shield, spring, engine, sharp, hot, loud, wheel, shock, giant.
- One stick and three buttons. Fist: tap to swing (right, left, both together), hold and let go to throw your arm. Magnet: hold to pull junk in, call back a thrown arm or rip a loose part off a foe; tap to push everything away, which breaks a blow that's about to land and sends shots back. Dash: through blows; a heavy body charges instead.
- Eight foes, one after another, in seven places. Rattle (a stray), Clatter (a train of trolleys that rears like a snake), Bullbar (half a car on four legs), Pop (eleven toasters, one of which has the heart), Maestro (a piano that plays as it punches), Magpie (a crane that takes your arm and throws it at you), Cinder (another heart, playing by exactly your rules) and the King (houses, chimneys and a church spire).
- Places that do things: a car crusher that slams on whoever stands in it, sorting belts, a night train with signal bridges at head height and nothing at the sides, a beach where waves bring new junk and a magnet crane works for whoever stands on its plate, a foundry whose channel floods with iron (and leaves your fists red hot).
- After a win the gate lets you keep one piece. When the King is nearly beaten he breathes in and takes everything you have, and then everyone you've beaten sends a part of themselves.
- Up to three stars a fight: for winning, for being quick, and for never being left with nothing. One small lost thing at the edge of each place; each gives your heart a new colour.
- Today's three: three fights with one twist, the same for everyone each day by the Kathmandu date, for points (#1 = 2026-12-23).
- Losing gives a fifth more heart next time (up to 120% more), so nobody is stuck.
- Touch (stick on the left, buttons on the right, both act on `pointerdown`), keyboard and mouse. Calm camera option (on by itself with reduced motion). Low, medium and high detail, picked for the device and lowered by itself when frames are slow. Pauses when the tab is hidden, and rebuilds itself after a lost graphics context.

Not built: saving to the account, two players.

## Rules

- **Bodies.** `placeFor()` decides where a piece goes: its own fit for each place, times how much the body wants that place filled (legs and an arm first). A clearly better piece pushes out a worn one. `dims()` turns the parts into weight, speed, reach and size. An engine halves what your weight costs you in speed.
- **Blows.** A blow lands on one part, picked by which side it came from, how high the fighter can reach, and what's already battered. The part loses its strength and comes off at nothing; each time it's knocked off it comes back weaker, and the fourth time (third for foes) it shatters. A shield held in front halves the blow. The heart feels 13% of a blow through a chest piece, 45% without one, all of it bare. Parts come off you 2.6 times as easily as off them.
- **The last blow** takes your body, not your heart: you're left bare with 30 heart (then 22, 15, 10). The next piece you catch sets off a surge: a push, a little heart back, and a stronger magnet for 2.6 seconds.
- **Foes** wind up before every blow (0.28 seconds at the least, most 0.5 to 1), and can't be staggered again for 3 seconds after a stagger.

All the numbers are in `pieces.ts`, `fight.ts` (`FORCE`, `STRIP`, `LAST`) and at the top of each foe in `foes.ts` (`heart`, `poise`, `tough`, `might`).

## How it works

`packages/scrapheart/src` is pure TypeScript with no rendering. `Fight.step(input)` is one sixtieth of a second and leaves a list of events for the sounds and sparks.

- `pose.ts` stands every body up from scratch each step: feet plant and step, hips ride on a spring, the trunk leans into speed and is thrown by blows, arms chase targets for each kind of blow with two-bone reach, heads look at the foe, and every part rattles in its fixing (more, the looser it is). It gives the world position of every part, and the rules use those positions. Four plans: two legs, four legs, tracks, and a chain; the swarm moves itself.
- `loose.ts` is the junk on the ground: boxes that tumble on their corners and go to sleep.
- `pilot.ts` plays through the same stick and buttons as a person, a moment late. Beginner, average and expert differ in reaction time, how often they notice a blow coming, and how much they mash. Cinder is one of these with your own rules.

`apps/web/src/app/scrapheart`: `stage.ts` (camera, light, loop: fixed steps, drawn in between), `junk-view.ts` (all junk in one batched mesh for each atlas, with paint, heat, wear and lamps for each piece), `place-view.ts` and `layouts.ts` (the places), `ground.ts` (floors, sea, molten iron, belts), `effects.ts` (sparks and dust), `sounds.ts` and `bits.ts`, `controls.ts`, `scrapheart-game.tsx` (screens).

### Rebuilding the art

`apps/web/scripts/art/scrapheart`: `kit.py` (mesh builder and worn materials), `junk.py` (every piece), `scenery.py` (the places), `build.py` (builds, bakes colour, relief, shade and wear with Cycles; heaps are real pieces thrown on a mound and baked onto a light skin), `pack.sh` (KTX2 textures and meshopt models), `sounds.py`. Piece sizes come from `pieces.ts`, so a changed size means a rebuild. The packed models must keep their texture coordinates (`-kv -vtf` in `pack.sh`): without them the game can't start.

The first packing lost those coordinates, and the baked `.glb` files weren't kept. On Dec 26, 2026 they were worked out again: the models were rebuilt from these scripts and match the packed ones to the last step, and each piece's layout was found by fitting it to the baked pictures. A few small rusty parts may wear a neighbour's patch of the picture. A full rebuild with `build.py` and `pack.sh` replaces all of it. Scans, skies and recordings are listed in `credits.ts`.

## Tuning

Numbers from the simulated players (TABLE)

## Checks

`pnpm --filter @khelghar/scrapheart test`. `scrapheart.test.ts` checks junk, bodies, posture, the magnet, blows, the press, the save and the days. `winnable.test.ts` plays the whole run as a beginner, an average player and an expert, and 28 days of challenges.
