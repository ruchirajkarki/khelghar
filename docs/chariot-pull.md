# Chariot Pull

> Status: Playable · Route: `/chariot-pull` · Rules package: `packages/chariot-pull` · Server room: `apps/game-server/src/rooms/chariot-pull`

## Overview

Chariot Pull is a co-op rhythm game. A team of 2 to 8 pullers drags a tall festival chariot through the old lanes of Patan, stop by stop, from Pulchowk toward Jawalakhel. Everyone taps on the beat of a festival band: the more of the team pulls on the beat, the faster the chariot rolls. At corners you pull the left or right rope; under low wires everyone holds while helpers lift the wire over the spire with bamboo poles. Pulling out of time makes the chariot sway, and too much sway makes the handlers stop everyone to steady it.

It is inspired by the Rato Machhindranath Jatra, a living festival in Patan (Lalitpur). The game celebrates the teamwork and the crowds; it does not show rituals or the deity, and the chariot never tips over or breaks (a tilting chariot is seen as a bad omen, so the game only shows a gentle sway and a pause to steady it).

Ways to play (the shared lobby):

- **Solo:** you and bot pullers, run right in the browser (no game server needed).
- **Play with friends:** a private room with a 4-letter code. Bots pull any open spot when the host starts.
- **Quick play:** join strangers; after the lobby's wait, bots fill the open spots.

## Requirements

Built:

- The route with the real stops in their real order, and made-up corners, narrow lanes and low wires between them (`route.ts`).
- Three pulls (left rope, pull, right rope), judged against the beat; hold beats; steady pauses.
- Host-picked rules with defaults: route (short 2 stops, festival 4 stops, full 7 stops; default festival), difficulty (easy, normal, hard; default normal), timer (none, normal, tight; default normal), pullers on the ropes (2, 4, 6, 8; default 6). The host can change them in the room before each run.
- Bot pullers fill every open spot; a bot takes over the spot of someone who drops or leaves mid-run; a friend who joins mid-run takes a bot's spot.
- Star rating (0 to 3) and a per-puller table at the end.
- PixiJS street scene in five theme palettes, original synth band music and sound effects, phone buttons and keyboard keys.

Planned / not built yet:

- Coins and XP through `onGameFinished` (the hook is called; it only logs for now).
- An audio delay setting for Bluetooth headphones (like the other rhythm games, the audio clock's reported latency is used).
- A `games.chariotPull` theme key (palettes live in `look.ts` for now).
- A visual check in a real browser and on a phone (none was done when it was built: no browser in that workspace).

## Rules

- The band plays at 84 (easy), 96 (normal) or 108 (hard) beats a minute, with a 4-beat count-in.
- On every beat, each puller taps one of **Left**, **Pull**, **Right** (keys A/←, Space/↑/W/Enter, D/→).
- The cue for each beat comes from where the chariot will be: **Pull** on straight road, **Left** or **Right** in a corner, **Hold** for 2 beats when a low wire is 1.5 m ahead (a bell rings), **Wait** during a steady pause.
- Each puller's beat is judged: perfect, good, poor (late or early), wrong rope, miss, jolt (pulled on a hold beat), held (did hold). Timing windows (ms either side of the beat): easy 70/140 (window 240), normal 50/105 (200), hard 38/80 (170). Only the first tap on a beat counts.
- Team timing ("sync") is the average of the judgements (perfect 1, good 0.75, poor 0.35, wrong 0.3, miss 0, jolt 0, held 1).
- Speed each beat = 45% of last beat's speed + 55% of sync × 1 m (85% of that in a narrow lane).
- Sway grows with misses (×0.3), wrong ropes (×0.3), poor timing (×0.1) and a spread-out team (timing spread above 30 ms), times the difficulty (0.65 / 1 / 1.2), and ×1.5 in narrow lanes; it settles by 0.1 a beat when sync is 0.8 or more (0.04 at 0.6). Jolts on hold beats add sway.
- At full sway the handlers steady the chariot: 4 beats with no movement, then the sway drops to 0.25.
- Reaching a stop: the crowd cheers and the sway drops by 0.3.
- Win: reach the last stop of the route. With a timer, the run ends at a beat limit (1.6× a good team's beats on normal, 1.3× on tight); time-out ends with "the chariot rests near … for the night" (the real procession takes weeks).
- Stars: 0 if you didn't arrive; 3 for team sync 85%+ and no steady pauses; 2 for sync 70%+; else 1.

## Game logic

- `route.ts`: `buildRoute(choice, difficulty, seed)` gives `{ length, stops, features }`. Legs are 36 game metres. Features (left, right, narrow, wire) are placed with seeded random gaps, never within 5 m after or 4 m before a stop. `ropeAt(route, pos)` is the rope a point needs.
- `pull.ts`: `LEVELS` per difficulty, `judgeTap(cue, tap, level)`, `stepBeat(physics, cue, judges, offsets, level, narrow)` (speed, distance, sway, steady), `limitBeats`, `stars`.
- `table.ts`: `ChariotTable` runs a table: spots on the ropes, host, options, start, taps, and judging each beat `resolveDelay` ms after it (450 ms online, window + 60 ms solo). After judging beat k it sets the cue for beat k + 2 from where the chariot will be, so everyone sees what's coming about a beat ahead. Events (stops, wires, steadies, corners, lanes) go in the view for banners and sounds.
- Bot pulls are made inside the table on each beat (`bots.ts`): they hit 90 to 92% of beats with about 32 ms of timing spread and pull the right rope 95% of the time.

Balance (checked with a simulation, festival route, 20 seeds each): a team of bots plus one decent player arrives every time on every difficulty; normal takes about 2 minutes; a sloppy player on hard gets several steady pauses. Bot-only teams arrive on normal in at least 16 of 20 runs (a test checks this).

## Bots and AI

Bots fill every open spot when a run starts (Nepali first names), pull a dropped player's spot until they reconnect, and take over a leaver's spot for the rest of the run. Bots see the same cue a person sees.

## Online play

- Room `chariot-pull`, registered with `lobbyRoom()` (solo / private / quick play). `maxClients` 8. The lobby's seat count is the host's team size.
- Each browser plays the band on its own audio clock and sends `tap { t, action }` with `t` = ms into the run by that clock (beat 0 = 0). The table refuses taps from the future (more than 300 ms ahead of its clock), taps for a beat it has already judged, and taps outside the timing window.
- Each player gets `table` (`TableView`): phase, options, spots, the route, the run (distance, speed, sway, the next cues, recent events, the result). There is no hidden information in this game.
- Host messages: `setOptions`, `start` (from the lobby or the results), `again` (back to the room to change rules). Everyone: `tap`.
- `onGameFinished` is called with every puller; co-op, so everyone wins on arrival and nobody otherwise.

## Code map

- `packages/chariot-pull/src/protocol.ts`: options, views, messages.
- `packages/chariot-pull/src/route.ts`: stops and route building.
- `packages/chariot-pull/src/pull.ts`: judging and movement.
- `packages/chariot-pull/src/bots.ts`, `random.ts`, `table.ts`.
- `apps/game-server/src/rooms/chariot-pull/room.ts`: Colyseus room plus the shared lobby.
- `apps/web/src/app/chariot-pull/`: `page.tsx`, `chariot-game.tsx` (menu, table screen, HUD, results), `use-chariot.ts` (solo table in the browser, online room), `stage-view.ts` (PixiJS street, chariot, team), `audio.ts` (band and effects), `look.ts` (palettes per theme, judgement colours).

The chariot art (drawn in code): four big wooden wheels with a red sindoor mark, a red and gold skirt, a long curved front beam, an empty shrine under a gold roof, and a tall spire covered in pine branches with marigold garlands and a gilded top. Sources read for its look and the route: Wikipedia, "Rato Machindranath Jatra" (stops, about 60 ft tall); A1 Excursion's festival guide (pine-and-marigold spire, no nails, four wooden wheels for the four Bhairabs, curved front beam for Karkotak, low cables in narrow lanes). No outside assets are used, so there is no credits entry.

## Tests

- `packages/chariot-pull`: `route.test.ts` (stops, seeds, spacing), `pull.test.ts` (judging, speed, sway, steadying, holds, stars), `table.test.ts` (full runs with a fake clock, holds and jolts, bot teams arrive, time-out, tap rules, host rules, bots in and out, again). Run `pnpm --filter @khelghar/chariot-pull test`.
- `apps/game-server/src/rooms/chariot-pull/room.test.ts`: private room by code with host-only rules, a judged pull, solo start, quick play filled by bots.

## Open questions and next steps

- Test on a real phone: the three buttons, timing over mobile data, and how the tall chariot fits on a small screen.
- Maybe a "lead the chant" role, and the smaller companion chariot (Minnath) as a second, shorter route.
