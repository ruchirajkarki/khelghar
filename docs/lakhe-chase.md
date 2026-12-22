# Lakhe chase

> Status: Playable · Route: `/lakhe-chase` · Rules package: `packages/lakhe-chase` · Server room: `apps/game-server/src/rooms/lakhe-chase`

## Overview

Festival tag in old Newari streets, seen from above. The Lakhe is the masked dancer of the Indra Jatra festival (Newar tradition in the Kathmandu valley), who runs through the streets while children scatter, laughing. Here one player starts each round as the Lakhe and everyone else is a kid. The Lakhe chases; kids dodge through lanes and courtyards and grab sweets. A caught kid puts on a mask and joins the Lakhe's side. The last kid standing wins the round.

The Lakhe is drawn as the festival knows it: red mask with big round eyes, a gold crown and a great dark mane, dancing with arms out. Playful and a bit fierce, never gory. Keep it that way.

Three ways in, from the shared lobby:

- **Play solo**: you and bots, run entirely in your browser (no server, no lag). You pick the streets and the number of players (4, 6 or 8).
- **Play with friends**: a private room with a 4-letter code. The host picks the rules; bots fill empty places when the host starts.
- **Quick play**: matched with strangers on the default rules; bots fill in after 20 s.

Voice chat (LiveKit) is on in private rooms and muted with strangers, as in every lobby game.

## Requirements

Built:

- 3 to 8 runners (the table fills to the host's size, 4, 6 or 8, with bots).
- Server-authoritative movement: browsers send only their stick and dash; the server moves everyone at 20 ticks a second and sends snapshots.
- Your own runner is predicted in the browser with the same movement code, so controls feel instant; others are smoothed between snapshots.
- Phone (touch joystick + Dash button) and desktop (arrows/WASD + Space).
- Host-customisable rules (defaults in brackets): streets [Temple square], players [6], round time 60/90/120 s [90], rounds 1/3/5 [3], Lakhes at the start 1 or 2 [1], sweets on/off [on].
- Bots for both sides that only use the stick and dash a person has.
- Reconnect, bots taking over for people who leave, people taking over bots mid-game.
- Original art drawn in code; sounds from the theme; music is Mask Dance's synthesised "Lakhey's Chase" dhime tune (no recordings).

Planned / not built yet:

- Saving scores, coins or XP (`onGameFinished` only counts the play). Bot games must not count toward rank.
- A `games.lakheChase` theme key (`look.ts` derives everything from the theme for now).

## Rules

As implemented in `packages/lakhe-chase/src/rules.ts` with `DEFAULT_CONFIG`:

1. Each round, the next player(s) in a shuffled order start as the Lakhe, so the role goes round. Two Lakhes only if the host asks and there are 5 or more players.
2. **Head start (3 s)**: kids may run; the Lakhe dances in place. Kids start spread out, at least 9 steps away from the Lakhe.
3. **Chase** (the round time): a Lakhe touching a kid catches them. The kid becomes a Lakhe, but stands still for 1.5 s while the mask goes on (and can't catch during that time).
4. The round ends when only one kid is left (the last kid standing wins), when the last kids are caught at the same moment (they share the win), or when time runs out (every kid still free wins).
5. **Dash**: a short burst (x1.8 speed for 0.45 s). Cooldown 5 s for kids, 6.5 s for Lakhes.
6. **Sweets** (if on): laddu, jeri, yomari and peda on leaf plates appear on free street tiles, about one per player on the map at once, a new one every 2.5 s. Only kids pick them up; a sweet also makes your dash ready at once.
7. **Speeds** (units a second, a tile is 32): kids 135, the starting Lakhe 146, caught kids who joined 135.
8. **Points**: kids 1 a second while free during the chase; last kid standing +50; every kid still free at time-up +30; sweet +10; catch +25 (to whoever made it). Most points after the last round wins; ties share.

## Game logic

- **State** (`GameState`): settings, config, phase (`ready`, `chase`, `roundOver`, `finished`), round, `lakheOrder`, `runners` (position, facing, stick, role, starter, frozen/dash timers, caught info, sweets and catches this round, score), `sweets`, phase times, `events`, `lastResult`, `history`.
- `step(g, now, rng)` moves the game on in place (it's real-time, so the state is mutated rather than copied). Time and randomness come in as arguments, so the same inputs always give the same game. Events (`go`, `catch`, `sweet`, `dash`, `end`) collect in `g.events` and are drained into each snapshot for sounds and effects.
- Movement: `moveBody` in `physics.ts` moves a circle in small steps and pushes it out of solid tiles, so runners slide along walls and round corners. Bodies: kid radius 9, Lakhe 11; a catch happens within 5 units of touching.
- `LakheTable` (`table.ts`) holds seats, host, settings, chat, bots and the clock (`TICK_MS` = 50). It is given a `TableHost` (`now`, `later`, `rng`, `changed`, `snap`, `chat`, `oops`, and optional `finished`, `started`, `waiting`). The same table runs on the server and, for solo, in the browser. `makeTiming(speed)` shortens waits and rounds for tests.

## Maps

`packages/lakhe-chase/src/map.ts`, each a 30 x 20 text grid (`#` house, `T` temple, `P` pati, `H` hiti, `C` chaitya, `.` brick street, `,` stone courtyard, `a` low passage through a house, `L` Lakhe start):

- **Temple square**: open square round a pagoda, lanes looping round the houses.
- **Bazaar lanes**: narrow market lanes between tall houses.
- **Hidden courtyards**: chowks joined by low passages through the houses.

Tests check that every map's rows line up and every walkable tile is reachable. Map names are generic on purpose: no game idea or map should pit Nepali cities or communities against each other.

## Bots and AI

`packages/lakhe-chase/src/bots.ts`. Bots think every 170 to 300 ms, with a little wobble in aim, and steer with the same stick and dash as people.

- **Lakhe bot**: picks the nearest free kid by walking distance (keeping its target unless another is clearly closer, and avoiding a kid another Lakhe is right on), follows the shortest path, aims straight when close and dashes. Caught kids who joined sometimes aim a few steps ahead of the kid to cut them off.
- **Kid bot**: builds a distance map from every Lakhe, then picks a nearby place (within 6 steps) that the Lakhes reach later than it can, with more ways out and no dead ends; dashes when a Lakhe is within about 2 tiles. When no Lakhe is near, it grabs safe sweets or wanders.
- Bot-only check (5 rounds, 90 s): rounds end in about 20 to 70 s with every map and size, so bots catch kids but not instantly.

## Online play

- **Room**: `LakheChaseRoom`, registered as `"lakhe-chase"` with `lobbyRoom()`; 8 clients max; the lobby's seat count follows the host's size setting.
- **Server decides everything**: positions, catches, sweets, bots, timers, scores.
- **Client to server** (`ClientMessages`): `start`, `settings` (host only, before the game), `stick { x, y }` (clamped to length 1), `dash`, `chat`, `playAgain`; plus the lobby's `startWithBots` and `report`.
- **Server to client** (`ServerMessages`): `table` (`TableView`, on changes), `snap` (`Snapshot` every tick: time, phase, runners, sweets, events), `chat`, `chatHistory`, `oops`; plus the lobby's `lobby` and `voice`.
- Nothing is secret in this game, so everyone gets the same snapshot.
- Reconnect within 60 s; after that a bot runs for you. `LC_SPEED` speeds waits and rounds up (tests).

## Code map

- `packages/lakhe-chase/src/map.ts`: maps, grid helpers, distance fields.
- `packages/lakhe-chase/src/physics.ts`: `moveBody`, `clampStick`.
- `packages/lakhe-chase/src/rules.ts`: settings, config, state, `step`, scoring, summary.
- `packages/lakhe-chase/src/bots.ts`: bot brains, names and lines.
- `packages/lakhe-chase/src/protocol.ts`: room name, messages, `TableView`, `Snapshot`.
- `packages/lakhe-chase/src/table.ts`: `LakheTable`, `makeTiming`.
- `apps/game-server/src/rooms/lakhe-chase/room.ts`: Colyseus room + shared lobby.
- `apps/web/src/app/lakhe-chase/page.tsx`, `lakhe-game.tsx`: route and screens (entry, private-room rules, results, chat).
- `apps/web/src/app/lakhe-chase/use-lakhe-table.ts`: online (useGameRoom) or local table.
- `apps/web/src/app/lakhe-chase/motion.ts`: snapshot smoothing and own-runner prediction.
- `apps/web/src/app/lakhe-chase/stage.tsx`: canvas, keyboard, touch joystick, Dash button, music.
- `apps/web/src/app/lakhe-chase/street-view.ts`: PixiJS streets, runners, sweets, effects, camera, off-screen arrows.
- `apps/web/src/app/lakhe-chase/art.ts`: the Lakhe, kids and sweets drawn in code.
- `apps/web/src/app/lakhe-chase/look.ts`: colours from the theme (seat clothes are fixed so everyone sees the same colour per player).

## Tests

- `packages/lakhe-chase/src/rules.test.ts`: maps join up; bodies never pass through houses; set-up, Lakhe rotation, settings cleaning; head start; catching and mask-on freeze; last kid standing; time-up; sweets; dash cooldown; a whole game adds up.
- `packages/lakhe-chase/src/table.test.ts`: solo table vs bots plays to the end with catches; host-only start and rules; leaving and joining mid-game; play again.
- `apps/game-server/src/rooms/lakhe-chase/room.test.ts`: real server; host and friend play a full game, the server moves runners; quick play matches strangers and fills with bots.

## Open questions and next steps

- Not yet played in a real browser by a person: check how the speeds and the touch joystick feel, and tune `DEFAULT_CONFIG` and `STICK_MAX_PX` (`stage.tsx`).
- Spectating after the game (watching others) and a mini-map for big screens could come later.
- Save scores through `onGameFinished` once accounts get coins/XP.
