# Lukamari

> Status: Playable · Route: `/lukamari` · Rules package: `packages/lukamari` · Server room: `apps/game-server/src/rooms/lukamari`

## Overview

Lukamari is hide and seek. Lukamari is the Nepali name for the children's game. Here it is played in an old Newari courtyard (a chowk) seen from above. Houses with tiled roofs close it in. A small pagoda temple stands on a stepped plinth in the middle. A sunken stone water spout (hiti) sits in the south-west, and two alleys lead out.

One player is the seeker. Everyone else hides by disguising as an everyday object: a clay pot, a pigeon, a sleeping dog, a doko basket, a cat or a brass lamp. The courtyard is also full of ordinary props that look exactly the same. The seeker taps the props that look wrong.

A table always has 4 seats. There are two ways to play:

- **Play with bots** (solo): you and three bots, run entirely in your browser. No server and no code.
- **Play with friends**: make a room through the shared lobby, share the 4-letter code (or a `/lukamari?room=CODE` link), and friends join. "Play bots instead" starts at once with bots in the empty seats.
- **Quick play**: matched with strangers; if the table isn't full after 20 s, bots fill the empty seats. Voice chat comes from the shared lobby too (needs LiveKit set up on the server).

## Requirements

Built:

- 2 or more players per game (the rules allow 2+; a table always fills to 4 with bots).
- Everyone is the seeker exactly once, in a shuffled order. One round per player.
- Each round has a hiding phase (the seeker sees nothing), then a seeking phase.
- Disguises must fit the place (for example only pigeons and cats on roofs).
- Wrong guesses cost the seeker time. The same empty prop can't be tapped twice.
- Hiders can sneak to a nearby free place during seeking, with a cooldown.
- Props "rustle" now and then. Hiders rustle more often than decoys: that is the clue.
- Points for seekers and hiders; the highest total wins (ties share the win).
- The seeker never learns which props are players (server sends per-player views).
- Bots that only see what a person in their seat would see.
- Online rooms with codes, host, chat, reconnect, and bots taking over for people who leave.
- A human can take a bot's seat in a game that is already running.
- Finished games are reported to `onGameFinished` (it only logs for now).
- Courtyard look comes from the site theme (`apps/web/src/app/lukamari/look.ts`).

Planned / not built yet:

- Saving scores, coins or XP to accounts (`summarize()` is described as "for the later coins / XP system"; `onGameFinished` only logs).
- A `games.lukamari` key in the theme system (`look.ts` says to read it there if it is added later).

## Rules

As implemented in `packages/lukamari/src/rules.ts` with `DEFAULT_CONFIG`:

1. Each round one player is the seeker. Round `r`'s seeker is `seekerOrder[r]`, a shuffled list of all players.
2. **Hiding (25 s).** Each hider picks a free spot and a disguise. A spot is free if it has no decoy and no other hider. The disguise must be one of the kinds allowed in that spot's zone. Hiders may change their pick until hiding ends.
3. When hiding ends, any hider who has not picked is put on a random free spot with a random disguise for that zone.
4. **Seeking (180 s).** The seeker taps a prop.
   - If a hider is there, that hider is found.
   - If it is only a decoy, it is a miss and 10 s comes off the seeker's clock. A missed prop can't be tapped again.
   - Tapping an empty spot or a found hider's old spot is refused ("Nothing there.").
5. **Sneaking.** During seeking, a hider who is not found may move to a free spot within 260 courtyard units, and may arrive as a different disguise that fits the new spot. After a sneak (and at the start of seeking) they must wait 15 s before sneaking again.
6. The round ends when every hider is found, or when the seeker's clock runs out.
7. **Points for the round:**
   - Seeker: 50 per hider found. If every hider was found, plus 1 point per full 2 s left on the clock.
   - Each hider: 1 point per full 3 s they stayed hidden (from the start of seeking until found, or until the round ended). A hider who is never found gets 40 bonus points.
8. After the last round the player(s) with the most points win.

Zones and allowed disguises (`ZONE_KINDS` in `packages/lukamari/src/map.ts`):

| Zone                    | Disguises allowed        |
| ----------------------- | ------------------------ |
| roof                    | pigeon, cat              |
| steps (temple plinth)   | pigeon, lamp, pot, dog   |
| ground (open courtyard) | pigeon, pot, basket, dog |
| water (hiti)            | pot, pigeon              |
| alley                   | dog, basket, cat, pot    |

The weights in `ZONE_KINDS` also set how often decoys are each kind. `ZONE_FILL` sets how likely each spot is to get a decoy at the start of a round (0.5 to 0.7). The map has 41 spots.

There is no variant choice for players. All the numbers above live in `DEFAULT_CONFIG` (`rules.ts`) and are passed in through `makeTiming()` (`table.ts`).

## Game logic

**State** (`GameState` in `rules.ts`):

- `config`: the numbers above.
- `players`: `{ id, name, isBot, score }`. Ids are seat numbers as strings ("0" to "3").
- `round` (0-based), `seekerOrder`, `phase`: `"hiding" | "seeking" | "roundOver" | "finished"`.
- `decoys`: spot to kind, new each round (`makeDecoys`).
- `hiders`: `{ id, spot, kind, found, foundAt, nextSneakAt }` for everyone but the seeker.
- `guesses`: `{ spot, hit, at, foundId }`. `rustles`: `{ spot, at }`.
- `hideEndsAt`, `seekStartedAt`, `seekEndsAt`: times in ms.
- `lastResult`, `history`: `RoundResult` with points per player and where everyone hid.

**Flow and main functions:**

- `createGame(players, { config, rng, now })` shuffles the seeker order and calls `startRound` for round 0. Throws if fewer than 2 players.
- `hide(g, id, spot, kind)` during hiding.
- `beginSeeking(g, rng, now)` places anyone who did not pick, sets the seek clock, and starts every hider's sneak cooldown.
- `guess(g, seekerId, spot, now)` finds or misses. Finding the last hider calls `endRound`.
- `sneak(g, id, to, kind, now)` and `sneakProblem(...)` (gives the reason a sneak is not allowed).
- `rustle(g, spot, now)` adds a twitch and drops ones older than `RUSTLE_KEEP_MS` (4 s).
- `timeUp(g, now)` ends the round when the clock has run out. `endRound(g, now)` scores it.
- `nextRound(g, rng, now)` starts the next round, or sets `phase: "finished"`.
- `winners(g)`, `summarize(g)` (standings with places), `renamePlayer(g, ...)` (a person takes a bot's seat or leaves).

All rule functions are pure. Time comes in as `now` and randomness as `rng`. Errors are thrown as `RuleError` with a player-facing message.

**Timers and randomness** live in `LukamariTable` (`table.ts`), not in the rules. The table is given a `TableHost` with `now()`, `later()`, `rng()` and callbacks. Online, the server's clock and `Math.random` decide everything: seeker order, decoys, random hiding places, rustles. Solo, the same table runs in the browser.

Table timing (`makeTiming(speed)`), at normal speed:

- Hiding 25 s. If every hider is a bot and all have hidden, seeking starts 2.5 s later instead of waiting.
- The reveal is shown for 9 s before the next round.
- Each hidden player rustles about once per 22 s; each decoy about once per 75 s.
- Chat: one line per 0.6 s per player, up to 120 characters; the table keeps the last 50 lines.

**Edge cases handled in code:**

- A wrong guess can push the end time to "now", which ends the round at once.
- If a person leaves mid-game, a bot takes their seat under the same name. If the host leaves, the next human becomes host.
- "Play again" (host only, after the game is finished) returns to the lobby and removes the bots.
- Names are trimmed to 16 characters and made unique ("Asha 2").

## Bots and AI

Bots are in `packages/lukamari/src/bots.ts`. They only get a `GameView`, the same as a person in that seat, so a bot seeker can't cheat.

- **Hider bot** (`hiderBot.chooseHide`): scores every free spot and every allowed disguise. It prefers disguises that are usual for the zone (`usualness`) and that match nearby props, plus some randomness ("blend in"). Bots hide 2 to 7 s into the hiding phase.
- **Sneaking** (`hiderBot.maybeSneak`): checked every 3 s. If the seeker just missed within 200 units of the bot, it sneaks with 55% chance; otherwise 4%. It picks a blending spot within sneak range.
- **Seeker bot** (`SeekerBrain`): remembers suspicion per spot. A rustle adds 3. A prop that appears where there was none adds 6 (a hider who sneaked). When guessing, it adds how unusual the prop is for its zone and some randomness, and skips spots it already missed. It guesses every 3.5 to 7 s.
- Bots also say short chat lines when found or when they start seeking.

Bot names come from `BOT_NAMES`.

## Online play

- **Room**: `LukamariRoom` in `apps/game-server/src/rooms/lukamari/room.ts`, registered as `"lukamari"` (`ROOM_NAME`). It only connects the shared `LukamariTable` to Colyseus.
- 4 clients max. The room id is a 4-letter code from `claimCode()` (letters without I or O). Codes are released when the room is disposed.
- The first human is host. Only the host can start (`"Only the host can start."`).
- **Server decides everything**: timers, seeker order, decoys, random placement, rustles, bots, scoring. Browsers only send actions.
- **Hidden information**: each client gets its own `TableView` from `viewFor(sessionId)` (built by `viewFor` in `packages/lukamari/src/view.ts`).
  - The seeker gets no props at all during hiding.
  - During seeking, the seeker sees every prop as `{ spot, kind }` with no `who`, so decoys and players look the same. `me` is `null` for the seeker.
  - Hiders see their teammates' props with `who` (seat number).
  - After a round ends, everyone sees where everyone hid.
- **Client to server** (`ClientMessages` in `protocol.ts`): `start`, `hide { spot, kind }`, `guess { spot }`, `sneak { spot, kind }`, `chat { text }`, `playAgain`.
- **Server to client** (`ServerMessages`): `table` (the full `TableView`, sent on every change, with `now` and `deadline` so screens can count down), `chat`, `chatHistory`, `oops { text }` for refused actions.
- **Reconnects**: a dropped player has 60 s to reconnect (`allowReconnection`). The browser keeps the reconnection token in `sessionStorage` (`khelghar:lukamari:seat`). If they don't come back, `onLeave` hands the seat to a bot.
- `LK_SPEED` env var speeds all timers up (used by tests).
- When a game finishes, the room calls `onGameFinished` with standings and winners.

## Code map

- `packages/lukamari/src/map.ts`: courtyard size, zones, disguise kinds, the 41 spots, buildings for drawing (`BLOCKS`).
- `packages/lukamari/src/rules.ts`: game state and pure rule functions, scoring, summary.
- `packages/lukamari/src/view.ts`: `viewFor(game, playerId)`, what one player may see.
- `packages/lukamari/src/bots.ts`: hider bot, `SeekerBrain`, bot names and lines.
- `packages/lukamari/src/protocol.ts`: room name, seats, code format, message and view types.
- `packages/lukamari/src/table.ts`: `LukamariTable` (seats, host, chat, bots, timers) and `makeTiming()`.
- `packages/lukamari/src/index.ts`: re-exports everything.
- `apps/game-server/src/rooms/lukamari/room.ts`: Colyseus room wrapping the table.
- `apps/web/src/app/lukamari/page.tsx`: the route.
- `apps/web/src/app/lukamari/lukamari-game.tsx`: React screens (start, lobby, hiding, seeking, results, chat).
- `apps/web/src/app/lukamari/use-lk-table.ts`: hook for online rooms (through the shared lobby's `useGameRoom`) or a local table in the browser.
- `apps/web/src/app/lukamari/courtyard-view.ts`: PixiJS drawing of the courtyard and props; reports taps.
- `apps/web/src/app/lukamari/props-art.ts`: the six disguises drawn in code.
- `apps/web/src/app/lukamari/look.ts`: courtyard colours worked out from the current theme.

## Tests

- `packages/lukamari/src/rules.test.ts`: set-up (everyone seeks once, decoys, needs 2 players); hiding (free spot, fitting disguise, seeker can't hide, random placement); views (seeker blind while hiding, never told who is a player); seeking (time penalty, no repeat tap, finds end the round, survivor bonus, sneaking after cooldown); a whole game adds up points.
- `packages/lukamari/src/table.test.ts`: a solo table against bots plays to the end with a fake clock and the seeker's view never names hiders; seeking starts early when only bots hide.
- `apps/game-server/src/rooms/lukamari/room.test.ts`: starts a real server; two people and two bots play a full game; only the host can start; the seeker's views never contain `who` and are empty while hiding; hiders can see each other.

## Open questions and next steps

- Save scores to accounts through `onGameFinished` (see `apps/game-server/src/hooks.ts`).
- Add a `games.lukamari` theme block if wanted (`look.ts`).
- The web screen copies the sneak range as `SNEAK_RANGE = 260` in `lukamari-game.tsx` instead of reading it from the rules config; keep them in step if the config changes.
- The README has no Lukamari section yet (only a row in the games table, which says "4 online, bots fill seats" and doesn't mention the solo mode).
