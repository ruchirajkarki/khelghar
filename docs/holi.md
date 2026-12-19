# Holi Colour Battle

> Status: Playable · Route: `/holi` · Rules package: `packages/holi` · Server room: `apps/game-server/src/rooms/holi`

## Overview

A real-time team game about Holi, the festival of colours. Two teams, Gulabi (pink) and Nilo (blue), run around a brick-paved Kathmandu square seen from above, spraying pichkaris (water guns) and lobbing colour balloons. Every splash paints the ground. After 3 minutes, the team whose colour covers more of the square wins. Getting soaked makes you dizzy for a few seconds; nobody gets hurt, it's colour, not damage.

Pink and blue were picked over pink and green so colour-blind players can tell the teams apart.

## Requirements

- Two teams, 2 vs 2, 3 vs 3 (default) or 4 vs 4; bots fill every empty slot, so it plays solo.
- Server-authoritative: the server runs every tick of movement, balloons, paint and dizziness. Browsers send only controls.
- Keyboard + mouse and touch controls. Works on a phone screen (the camera follows you).
- Shared lobby: solo (in the browser, no server), private room with a code, quick play.
- Visuals and sounds drawn and generated in code from the current theme. No outside assets.

## Rules

- Match: 3-second countdown, then 180 seconds. Winner: more painted cells. Equal: draw.
- Square: 48 x 30 m. A temple plinth in the middle, four chaityas, four powder stalls (all block movement and spray; balloons fly over), four stone water spouts. The layout is point-symmetric, so both sides get the same ground. Team Gulabi starts west, Nilo east.
- Paint: a grid of 0.5 m cells (96 x 60). Only open ground counts.
- Pichkari: one squirt every 0.1 s while held, 3.5 water each, range 7 m. A drop leaves a thin trail, splashes where it lands or hits, and adds 22 soak to a rival it hits.
- Balloon: 34 water, 0.8 s cooldown, thrown at a spot up to 9 m away, over obstacles. Bursts into a 2.1 m splash. Rivals within 1.5 m go dizzy at once; within 2.5 m they take 45 soak.
- Tank: 100. Refills (0.35 s after your last shot) 10/s anywhere, 28/s on your own colour, 90/s in a spout.
- Soak: at 100 you're dizzy for 2.5 s (35% speed, you drift and wobble, no shooting), then 1.5 s when you can't be soaked. Soak drains 14/s after 1 s without being hit. Team mates never soak each other.

## Game logic

- `packages/holi/src/rules.ts`: `createMatch`, `step(state, inputs, rng)` (one 50 ms tick, in place, deterministic for a given rng), `movePlayer` (shared with the browser's prediction), `paint`, `coverage`, `winner`, `sanitizeInput`, `encodeGrid` / `decodeGrid`.
- Every splat is rounded to 0.01 m before painting, so a browser that applies the same splats gets exactly the server's grid.
- `RULES` holds every number above; re-run the tests after changing it (the all-bot match test checks the teams stay close and most of the square gets painted).

## Bots and AI

`bots.ts`: a bot reads the same state a screen shows (there is no hidden information) and returns an `Input` like a browser. It paints toward unpainted or rival ground, faces and sprays rivals within 6.5 m while side-stepping, throws a balloon now and then leading the target, and goes to a spout or its own colour when low on water. Aim is a little loose on purpose.

## Online play

- `HoliTable` (`table.ts`) holds seats 0-3 (Gulabi) and 4-7 (Nilo), host, team size, chat, bots and the tick loop. It knows no network; the room and the browser's solo mode give it a `TableHost`.
- The browser sends one `input` per tick (`seq`, move, aim, spray held, balloon target). The server queues up to 6 per player and uses one per tick; with none it repeats the last.
- Every tick the server broadcasts a `snap`: runners, things in the air, that tick's splats (flat list) and sound cues. The whole grid (`grid`) is sent only at the start, to late joiners and after a reconnect.
- The browser predicts its own runner (replays inputs newer than the server's `q`), glides everyone else, and paints splats onto its own grid copy.
- Private rooms: a friend arriving mid-match takes over a bot. Quick play: the shared lobby fills with bots after its wait and locks the room once the match starts. Someone who leaves mid-match is replaced by a bot.
- `HOLI_SPEED` and `HOLI_MATCH_SECONDS` speed up and shorten matches for tests.

## Code map

- `packages/holi/src/`: `arena.ts` (square, obstacles, spouts, collisions), `rules.ts`, `bots.ts`, `protocol.ts` (messages, snapshot), `table.ts`.
- `apps/game-server/src/rooms/holi/room.ts`: Colyseus room plus the shared lobby.
- `apps/web/src/app/holi/`: `holi-game.tsx` (lobby screens, HUD, controls, results), `use-holi.ts` (online via `useGameRoom`, or the table in the browser for solo), `world.ts` (grid copy, prediction), `arena-view.ts` (PixiJS drawing), `look.ts` (colours from the theme, team powders per theme id, sound recipes; no `games.holi` theme key yet).

## Tests

- `packages/holi/src/rules.test.ts` (19): symmetry, collisions, paint counts, countdown and clock, spray, balloons, dizziness and cover, refills, winner, determinism, input cleaning, an all-bot match.
- `apps/game-server/src/rooms/holi/room.test.ts` (4): friends by code with bots, a full match to the result and back to the lobby; a late joiner takes over a bot and gets the grid; quick play fills with bots and keeps strangers out mid-match; solo on the server.

## Open questions and next steps

- Not tried on a real phone yet (only a phone-size browser).
- Ideas: more maps (Patan, Bhaktapur), a power-up like a bucket, a short replay of the paint at the end.
