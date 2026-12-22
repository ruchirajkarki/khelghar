# Pokhara Paragliding

> Status: Playable · Route: `/paragliding` · Rules package: `packages/paragliding` · Server room: `apps/game-server/src/rooms/paragliding`

## Overview

You launch from Sarangkot above Pokhara and fly down the valley to a landing field by Phewa Lake. Ride thermals (rising warm air under cumulus clouds) to stay up, keep out of the clouds, dodge vultures and kites, and land as close to the target as you can, as fast as you can. Seen from the side, with the Annapurna range and Machhapuchhre behind.

Ways to play (the shared lobby):

- **Solo:** in the browser, no server. "Today's sky" is the same for everyone on a Kathmandu date; "New sky" is random. Add 0 to 3 bot pilots to race. Best scores (today and ever) are saved in `localStorage` (`khelghar:paragliding:best`).
- **Play with friends:** a private room with a 4-letter code, up to 8 pilots. The host sets the room rules and launches; bots are optional.
- **Quick play:** matched with strangers; after the lobby's wait, bots fill the race to 4 pilots.

## Requirements

Built:

- Seeded sky: terrain (launch hill, foothill ridges, field, lake), thermals with cloud caps, sink zones, circling and crossing birds. Same seed and options give the same sky everywhere.
- Fixed-step flight physics (20 steps a real second, game time runs 10x) shared by browser and server.
- Three controls: glide (hands off), circle, speed bar. Keys, on-screen hold buttons, and touch on the sky (left half circle, right half speed bar).
- Scoring for landing accuracy, time, making the field; penalties for birds, cloud time and a hard landing.
- Bot pilots of different skill that climb in thermals, dodge birds and plan their final glide.
- Online race: everyone launches together; the server flies its own copy of every pilot from their inputs and its scores count.
- Host-customisable rules (course, lake breeze, birds, bot pilots) with defaults.
- Variometer beeps, generated sounds (launch, bird, cloud, landing, splash, win). No audio files.
- HUD: height, height above ground, climb rate, distance to target, whether the field is in reach on a straight glide, a course strip with everyone on it.
- Reconnect after a dropped connection (30 seconds).
- Theme-aware colours (palettes per theme id in `look.ts`).

Planned / not built yet:

- Saving results to accounts, coins and XP (the server hook only counts the play).
- Real banking/turn direction steering; the side view keeps it to three controls.
- Showing other people's pilots without the server's one-second delay.
- Tilt steering on phones.

## Rules

### Room rules (host picks; defaults in bold)

| Option                 | Choices                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------ |
| Course                 | Short (4 km), **Standard (6 km)**, Long (9 km)                                       |
| Lake breeze (headwind) | Calm (0 m/s), **Light breeze (1.5 m/s)**, Strong breeze (3 m/s)                      |
| Birds                  | Few, **Normal**, Many                                                                |
| Bot pilots             | **None** (private rooms), 1, 2, 3. Solo defaults to 3. Quick play fills to 4 pilots. |

### Flying

- **Glide** (let go): 10 m/s forward, sinking 1.4 m/s in still air (about 7:1).
- **Speed bar**: 15 m/s forward, sinking 3.6 m/s. Faster, and the way to lose height.
- **Circle**: no forward progress, sinking 1.8 m/s; the wind drifts you back at half its speed. In a thermal you climb.
- Speed and sink change smoothly (a quarter of the way to the new control each step).
- The lake breeze is a headwind with slow gusts (±20%).
- **Thermals**: a column with lift strongest in the middle (3.6 to 5.2 m/s), fading to nothing 100 m above its top. Each has a cloud starting 30 m below its top, so circling to the top puts you in the cloud.
- **Sink zones**: some gaps between thermals have sinking air (1 to 2.1 m/s).
- **Birds**: vultures circle in thermals; kites and eagles fly back and forth across the valley. Within 22 m is a hit: −60 points and 6 game seconds of tumbling (no control, extra sink). The same bird can't hit you again for 25 game seconds.
- **Clouds**: −8 points a game second inside, and the screen goes white.
- **Landing**: touching the ground ends the flight. The field runs from 300 m before the target to 90 m past it; past that is Phewa Lake.
- A flight still in the air after 3x the par time ends where it is ("ran out of time").

### Scoring (`packages/paragliding/src/score.ts`)

- In the field: accuracy up to 500 (0 at 120 m from the target) + 200 for making the field + time points.
- Time points: 400 at or under par, falling to 0 at twice par. Par = course length / (11 − headwind) game seconds.
- In the lake: 100 + half the time points.
- Short or out of time: up to 300 by distance flown.
- Minus birds, cloud time, and 100 for landing on the speed bar (a hard landing).
- Never below 0. Ranking: more points, then the earlier landing.

## Game logic

### State and timing

- `makeSky(seed, options)` builds the `Sky`. `groundAt`, `airAt`, `windAt`, `birdAt`, `inCloud` read it.
- `Flight` holds one pilot: `x`, `y`, forward speed, sink, step, game time, birds hit, cloud time, landing. `advance(control)` is one step of `STEP_MS` = 50 real ms and `WORLD_DT` = 0.5 game seconds. Only `+ - * /` and a few `Math.sin`/`cos` (gusts, birds), so browser and server agree.
- `scoreFlight(sky, landing, birdsHit, cloudTime)` gives the `Score` breakdown.

### Bots (`bot.ts`)

`makeBrain(seed, index, skill)` makes a bot's brain; `botControl(flight, brain)` picks a control from the flight and sky only, so bots fly the same everywhere. A bot glides on when it can reach the field with a safety margin and clear the hills (using the speed bar or circling down when too high), otherwise circles in thermals that climb well enough until near the cloud. It checks a few seconds ahead for birds with each control and picks a safe one. Skill changes the margin, how high it climbs, how picky it is about lift, how far it looks for birds and how close to the target it aims. Bot names are Nepali bird names (Garud, Chil, Baaz, Giddha...).

Balance (from the package tests and a 60-sky run): bots make the field on almost every sky; better bots score more. Typical real flight time: short ~35 s, standard ~80 s with a light breeze, long with a strong breeze ~3 to 4 minutes.

## Online play

- `GlideRace` (`race.ts`) is the table; the room only connects it to Colyseus and the shared `Lobby`.
- On launch the server picks a random seed and sends it with the options; every browser builds the same sky.
- Each browser flies its own pilot on its own clock and sends `input { s, c }` whenever the control changes: "from step s on, hold c". Bots are flown in the browser too (their brains are in the view), so they look smooth.
- The server flies its copy of every pilot one second behind real time (`pastSlack`), applying queued inputs at their steps, and its scores count. Inputs too far in the future are refused; inputs that arrive after their step apply from the server's current step.
- Others' pilots are drawn where the server last reported them (about a second behind).
- Only the host changes rules or launches. A pilot who leaves mid-flight keeps flying hands off until landing. A friend who arrives before a race takes a bot's place.
- Messages: browser → server `start`, `setOptions`, `input` (plus the lobby's `startWithBots`, `report`); server → browser `race` (the `RaceView`), `oops`.

## Code map

| What                     | Where                                                                         |
| ------------------------ | ----------------------------------------------------------------------------- |
| Options and defaults     | `packages/paragliding/src/options.ts`                                         |
| Sky, terrain, air, birds | `packages/paragliding/src/sky.ts`                                             |
| Flight physics           | `packages/paragliding/src/flight.ts`                                          |
| Scores                   | `packages/paragliding/src/score.ts`                                           |
| Bots                     | `packages/paragliding/src/bot.ts`                                             |
| Race table and messages  | `packages/paragliding/src/race.ts`, `protocol.ts`                             |
| Room                     | `apps/game-server/src/rooms/paragliding/room.ts`                              |
| Page and screens         | `apps/web/src/app/paragliding/` (`paragliding-game.tsx`, `flight-screen.tsx`) |
| Drawing (PixiJS)         | `apps/web/src/app/paragliding/sky-view.ts`                                    |
| Browser flight session   | `apps/web/src/app/paragliding/session.ts`                                     |
| Colours and sounds       | `apps/web/src/app/paragliding/look.ts`, variometer `vario.ts`                 |

## Tests

- `packages/paragliding`: sky (determinism, terrain, thermals, clouds, sink, birds, wind), options, daily seed, flight (glide ratio, speed bar, circling, landings, birds, clouds, timeout, determinism), scoring, bots (make the field; better bots score more), race (host-only rules, a full race with bots, the server reproduces a browser's flight from its inputs, refused inputs, leaving and bots).
- `apps/game-server/src/rooms/paragliding/room.test.ts`: private room rules and launch with inputs over the network; quick play matching and bot fill.

Re-run the package tests after changing any number in `flight.ts`, `sky.ts` or `bot.ts`.

## Notes

- Heights are rounded real ones: Sarangkot launch about 1,600 m, Phewa Lake about 742 m. Distances are shortened for a game.
- All art, sounds and the variometer are made for Khelghar in code; nothing outside to credit.
