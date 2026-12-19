# Antakshari

> Status: Playable (not yet tried with real voices) · Route: `/antakshari` · Rules package: `packages/antakshari` · Server room: `apps/game-server/src/rooms/antakshari`

## Overview

Antakshari is the old singing game from family gatherings and bus trips: sing a song that starts with your letter, and your song's last letter goes to the next singer.

On Khelghar it is played online with friends and family. One person makes a room and shares a 4-letter code or a `/antakshari?room=CODE` link. Everyone sings over the room's voice chat (LiveKit, from the shared lobby). The page shows the letter, the clock, the votes and the scores.

## Requirements

Built:

- 2 to 8 people per room, joined by code or link. Friends only: there is no solo mode (bots can't sing) and no quick play with strangers. Every room is a private room, so mics start on, as the lobby rules say for friends.
- Voice chat from the shared lobby (`apps/web/src/components/voice/voice-chat.tsx`, tickets from `apps/game-server/src/lobby/voice.ts`): mute, block and report are there. On a server without LiveKit the page says so and suggests a phone or video call; the game still runs the letters, clock and votes.
- **Copyright and privacy:** the game holds no lyrics, no song titles and no recordings. Nothing sung is sent to the game server or stored. The only thing a singer sends is the letter their song ended on. The optional "type the last word" box works out the letter in the browser and never sends the word.
- Host-customisable rules (defaults first), set when making the room or in the lobby:
  - Letters: देवनागरी (default) or ABC.
  - Time to start singing: 5, **10**, 15 or 20 seconds.
  - Lives: 1, 2, **3** or 5. (1 life plays the strict "too slow and you're out" way.)
  - Rounds: 3, **5** or 10.
  - Votes a song needs: **half** (at least half say yes), most (more than half) or everyone.
- The server owns every clock and counts the votes.
- The host can end the game early; "Play again" goes back to the lobby with the same people.
- People who join mid-game can vote, and sing from the next game.
- A dropped player has 60 s to come back; a page reload brings them back.
- Finished games go to the shared `onGameFinished` hook (it only logs today). Antakshari games are never ranked: it's a friendly game decided by votes.

Planned / not built yet:

- A theme key for the letter card (`games.antakshari`); it uses the general theme tokens today.
- Team antakshari (two sides taking turns), a common family variant.
- A "no repeats" list: players vote out repeated songs themselves, since the game never knows what was sung.

## Rules

As implemented in `packages/antakshari/src/rules.ts`:

- Players sing in turn, in seat order. The first letter is dealt at random from the easy letters (`START_LETTERS`; never Q, X, Z, क्ष, त्र, ज्ञ, ऐ, औ, ठ, ढ).
- **Think:** the singer has the think time to start a song with the letter and tap "I'm singing". If they don't, they lose a life and the next singer gets the same letter.
- **Sing:** the singer sings over voice chat, then taps the letter their song ended on (up to 60 s; then the vote opens anyway, with no ending letter).
- **Vote:** everyone else at the table votes thumbs up or down within 15 s. Anyone who doesn't vote counts as a yes. The vote closes early once the result is certain.
- **Counted:** the singer scores 1 song. The next singer gets the song's last letter (a random easy letter if the singer didn't say).
- **Voted down:** the singer loses a life, and the next singer gets the same letter.
- At 0 lives a player is out and is skipped. A player who leaves is out too (their turn ends without losing a life, and the letter goes on).
- A round is one turn for everyone still in. The game ends after the last round, or when only one singer is left.
- **Winner:** the last singer still in wins. Otherwise, among those still in: most songs, then most lives left. A tie shares the win.

### Letters (`letters.ts`)

Devanagari goes by sound, the way people play out loud:

- Vowel signs don't count: मा ends on म, मेरो on र, पानी on न.
- A final halanta, chandrabindu, anusvara or visarga doesn't count: जगत् ends on त, गाऊँ on उ.
- A word ending in a vowel letter ends on that vowel: आओ on ओ.
- Letters that sound the same in Nepali speech share one slot: स/श/ष, इ/ई, उ/ऊ, न/ण (ङ and ञ, which no song starts with, also go to न; ऋ goes to र). The letter card shows the whole slot, e.g. "स / श / ष".
- Nukta letters count as their base letter (ज़ is ज, ड़ is ड).
- In other consonant clusters the last consonant counts (मस्त ends on त), except क्ष, त्र and ज्ञ, which are letters of their own.
- **Ambiguous endings:** after क्ष, त्र or ज्ञ the next singer picks from क्ष/क, त्र/त, or ज्ञ/ग/ज. In ABC, after Q, X or Z they pick from Q/K, X/S or Z/J/S. The singer must pick before tapping "I'm singing".

ABC uses the last letter A to Z of the last word, ignoring accents and punctuation.

## Game logic

Main types: `Settings`, `GameState` (`players` in singing order with `lives`, `songs`, `out`, `left`; `turn`, `round`, `phase`, `choices`, `letter`, `endLetter`, `voters`, `votes`, `last`, `history`, `winners`), `TurnResult` (`outcome`: `counted`, `voted-down`, `too-slow`, `left`).

Phases: `think` → `sing` → `vote` → `result` → next `think` (or `finished`).

Main functions: `createGame(seats, settings, rng)`, `startSinging(state, letter?)`, `tooSlow(state)`, `finishSong(state, endLetter, voters)`, `castVote(state, seat, yes)`, `voteDecision(state)`, `closeVote(state, rng)`, `removePlayer(state, seat)`, `nextTurn(state)`, `finish(state)`, `standings`, `winnersOf`, `votesNeeded(threshold, voters)`, `cleanSettings(input)`. Letters: `lastLetter(alphabet, word)`, `canonicalLetter`, `choicesAfter`, `letterLabel`, `randomStartLetter`.

Votes needed out of n voters: half = ceil(n/2), most = floor(n/2)+1, everyone = n; 0 voters means the song counts.

## Online play

- Room `antakshari`, registered with `defineRoom` (not `lobbyRoom`: no quick play). It uses the shared `Lobby` with mode forced to `private`, so it's hidden from matchmaking and hands out voice tickets with mics on.
- Messages from the browser: `settings` (host, lobby only), `start` (host, 2+ people), `sing { letter? }`, `done { letter | null }`, `vote { yes }`, `end` (host), `playAgain` (host). Server to browser: `table` (`TableView`, same for everyone but `mySeat`), `oops`, plus the lobby's `lobby` and `voice`.
- Voters are everyone connected at the table when the song ends, except the singer.
- Timings: think from settings; sing 60 s; vote 15 s; result 3.5 s (`TURN_TIMING` in `packages/antakshari/src/timing.ts`). `ANTAKSHARI_SPEED` speeds them up for tests.

## Code map

- `packages/antakshari/src/letters.ts`: alphabets, sound slots, last-letter logic.
- `packages/antakshari/src/rules.ts`: game state and turns.
- `packages/antakshari/src/protocol.ts`: room name, messages, `TableView`.
- `apps/game-server/src/rooms/antakshari/room.ts`: the room (clocks, votes, seats, host).
- `apps/web/src/app/antakshari/`: `page.tsx`, `antakshari-game.tsx` (entry, lobby, turn, scores), `use-antakshari-room.ts`.

## Tests

- `pnpm --filter @khelghar/antakshari test`: letters (Devanagari by sound, clusters, nukta, Latin) and rules (turns, votes, lives, rounds, winners, leaving).
- `pnpm --filter @khelghar/game-server test`: `rooms/antakshari/room.test.ts` plays real turns on a local server (always private, mics on, host settings, a counted song passing its letter, running out of time, a player leaving).
