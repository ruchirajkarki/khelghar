# Raja Mantri Chor Sipahi

> Status: Playable · Route: `/rmcs` · Rules package: `packages/rmcs` · Server room: `apps/game-server/src/rooms/rmcs`

## Overview

Raja Mantri Chor Sipahi is the chits game many Nepali kids play at school. Four players each draw a secret chit. The Raja calls the Mantri, and the Mantri must find the Chor among the other two players. The Chor and Sipahi can bluff in the chat.

On Khelghar it is played online only. One friend makes a table and shares a 4-letter code or an invite link; others join from their own phones. There are always 4 seats, and bots fill any empty ones, so one person can play alone with 3 bots.

## Requirements

Built:

- 4 seats per table, joined by a 4-letter code or a `/rmcs?room=CODE` link.
- Host picks 5, 10 or 15 rounds (default 10) in the lobby.
- Only the host can start. Bots fill empty seats on start.
- The server deals and keeps the chits. Each player is sent only their own view.
- Timers keep the game moving (Raja call, Mantri pick, result screen).
- Chat, with bot bluff lines.
- A player who leaves mid-game is replaced by a bot; a late friend can take over a bot's seat.
- Dropped players have 60 s to reconnect; a page reload brings them back.
- Host passes to the next human when the host leaves.
- "Play again" returns everyone to the lobby.
- Finished games go to the shared `onGameFinished` hook (it only counts the play today).

Planned / not built yet:

- Saving scores to accounts (`apps/game-server/src/hooks.ts` describes how; not done).
- Role chit colours in the theme system (`look.ts` says they "can move under the Theme type's games.rmcs later").
- Same-screen or offline play: there is no local mode; the page always needs the game server.

## Rules

As implemented in `packages/rmcs/src/rules.ts`:

- 4 roles, one per seat: Raja, Mantri, Chor, Sipahi.
- Points: Raja 1000, Mantri 800, Sipahi 500, Chor 0.
- Each round the 4 chits are shuffled and dealt, one per seat, in secret.
- The Raja is shown to everyone straight away. The Raja calls the Mantri.
- After the call, everyone knows who the Mantri is. The Mantri picks one of the other two players (the Chor or the Sipahi) as the Chor.
- Right guess: everyone gets their own chit's points.
- Wrong guess: the Chor gets the Mantri's 800 and the Mantri gets 0. Raja and Sipahi keep theirs.
- Either way, 2300 points are handed out each round.
- The game lasts 5, 10 or 15 rounds. The highest total wins. Ties share the win.

Version choice: this is the "Mantri guesses" version, with host-picked round counts (5/10/15, default 10), per AGENTS.md and the root README.

## Game logic

Main types (`rules.ts`):

- `Role = "raja" | "mantri" | "chor" | "sipahi"`.
- `Phase`: `reveal` (chits dealt, waiting for the Raja), `guess` (Mantri picks), `result` (chits shown, points added), `finished`.
- `GameState`: `totalRounds`, `round` (1-based), `phase`, `chits` (role per seat; secret), `scores`, `history`.
- `RoundResult`: `round`, `chits`, `accused`, `correct`, `points`.

Main functions:

- `createGame(totalRounds, rng)`: checks rounds are 5, 10 or 15 (throws `RuleError` otherwise), deals round 1.
- `dealChits(rng)`: Fisher-Yates shuffle of the 4 roles.
- `callMantri(state)`: `reveal` to `guess`.
- `makeGuess(state, accused)`: only in `guess`, only a suspect seat; scores the round, goes to `result`.
- `roundPoints(chits, correct)`: points per seat for one round.
- `nextRound(state, rng)`: from `result`, deals the next round or sets `finished` after the last.
- `suspects(state)`: the two seats holding Chor and Sipahi.
- `seatOf`, `isLastRound`, `standings(scores)` (ties keep seat order), `winners(scores)`.

Flow per round: `reveal` → Raja calls → `guess` → Mantri picks → `result` → next deal (or `finished`).

Randomness: the server deals with `createGame` / `nextRound` using the default `Math.random`. The Mantri timeout pick also uses `Math.random` via `botGuess`.

Views (`packages/rmcs/src/view.ts`): `viewFor(state, seat)` returns a `PlayerView`:

- `myRole`: your own chit only (`null` for a spectator).
- `rajaSeat`: always shown.
- `mantriSeat` and `suspects`: hidden in `reveal`, except to the Mantri; shown to all from `guess` on.
- `revealed`: every chit, only in `result` or `finished`.
- `scores` and `history` (past rounds are public).

Timers (`apps/game-server/src/rooms/rmcs/timing.ts`, all divided by `RMCS_SPEED`):

- `peek` 2 s: least time before the Raja may call.
- `rajaTimeout` 20 s: a human Raja who doesn't call is called for.
- `botRaja` 2.5 to 4 s.
- `mantriTimeout` 45 s: a human Mantri who doesn't pick gets a random pick.
- `botMantri` 5 to 9 s. `botChat` 0.8 to 4 s.
- `result` 7 s, then the next deal. The host can press "Deal now" (`next`) sooner.
- `reconnectSeconds` 60. `chatGap` 600 ms between lines from one player.

## Bots and AI

`packages/rmcs/src/bots.ts`. A bot only gets its own `PlayerView`, the same as a human, so it can't cheat.

- `botGuess(view, rng)`: as Mantri, picks one of the two suspects at random (coin toss).
- `botChatLine(view, rng)`: during `guess` only. Raja speaks 35% of the time, Mantri 50%, Chor and Sipahi 60%. Chor and Sipahi share the same line list, so a bot's chat gives nothing away.
- `pickBotNames(count, taken, rng)`: names from `BOT_NAMES` (Kancha, Maya, Hari, Sita, Bikash, Gita, Ramesh, Sanu) that don't clash with players; falls back to `Bot N`.
- A bot Raja calls after `botRaja`; a bot Mantri picks after `botMantri`.

## Online play

Room `RmcsRoom` (`apps/game-server/src/rooms/rmcs/room.ts`), registered as `rmcs` in `apps/game-server/src/rooms/index.ts`.

- `maxClients = 4`. The room id is a 4-letter code from `claimCode()` (`apps/game-server/src/codes.ts`; letters without I and O, shared from `packages/rmcs/src/protocol.ts`).
- The browser uses `create("rmcs", { name, rounds })` or `joinById(code, { name })`. No quick play with strangers.
- Names are cleaned (max 16 chars) and made unique ("Subash 2").
- The server holds all game state. Chits are never in shared room state. Each client is sent its own `TableView` with `game: viewFor(state, mySeat)`.
- Before the game, joiners take empty seats. During it, a joiner takes over a bot seat, score and all. If no bot seat is left, the join fails ("This table is full.").

Messages (`packages/rmcs/src/protocol.ts`):

- Client to server: `setRounds`, `start`, `call`, `guess { seat }`, `chat { text }`, `next`, `playAgain`. Host-only: `setRounds`, `start`, `next`, `playAgain`.
- Server to client: `table` (`TableView` on every change), `chat` (`ChatLine`), `chatHistory` (last 30 lines, on join or reconnect), `oops { text }` (refused action in words).
- `TableView`: `code`, `stage` (`lobby` or `playing`), `rounds`, `seats` (name, kind, connected, isHost, isYou), `mySeat`, `game`, `deadline` (ms since epoch).

Reconnects and leaving:

- On drop, the seat is marked not connected and held for 60 s (`allowReconnection`). The web client keeps the reconnection token in `sessionStorage` (`khelghar:rmcs:seat`), so a reload rejoins the seat.
- If the player doesn't come back: in the lobby the seat is freed; mid-game a bot plays the seat under the same name.
- While a human is only dropped (not yet left), the Raja and Mantri timeouts still move the game on.
- If the host leaves, host passes to the next human.

End of game: a "Game over" note, then `onGameFinished({ game: "rmcs", code, rounds, players, winners })`. `playAgain` clears bots (and bot-taken seats) and returns to the lobby.

## Code map

- `packages/rmcs/src/rules.ts`: roles, points, state, deal, call, guess, next round, standings, winners.
- `packages/rmcs/src/view.ts`: `PlayerView` and `viewFor` (what one seat may see).
- `packages/rmcs/src/bots.ts`: bot names, Mantri guess, chat lines.
- `packages/rmcs/src/protocol.ts`: room name, code letters, name and chat limits, `TableView`, client and server message types.
- `packages/rmcs/src/index.ts`: re-exports.
- `apps/game-server/src/rooms/rmcs/room.ts`: the Colyseus room: seats, host, timers, bots, chat, reconnects.
- `apps/game-server/src/rooms/rmcs/timing.ts`: timings and `RMCS_SPEED`.
- `apps/game-server/src/codes.ts`: hands out and frees 4-letter codes (one process).
- `apps/game-server/src/hooks.ts`: `onGameFinished` (logs only; notes how to save to accounts later).
- `apps/game-server/src/index.ts`, `config.ts`, `rooms/index.ts`: server start, `PORT` (default 2567), room list.
- `apps/web/src/app/rmcs/page.tsx`: the `/rmcs` page.
- `apps/web/src/app/rmcs/rmcs-game.tsx`: screens: entry (name, create, join, `?room=` code), lobby, play, chit, seats, final scores, chat, "How to play".
- `apps/web/src/app/rmcs/use-rmcs-room.ts`: connection hook: create, join, send, leave, reconnect after reload; server URL from `NEXT_PUBLIC_GAME_SERVER_URL` or this host on port 2567.
- `apps/web/src/app/rmcs/look.ts`: role chit colours and emoji, UI class names from theme tokens.
- `apps/web/src/app/rmcs/rmcs.module.css`: chit flip animation (off with reduced motion).

## Tests

`packages/rmcs/src/rules.test.ts`:

- Dealing: each seat gets one chit; every role lands on every seat over many deals.
- New game: round 1, `reveal`, zero scores; only 5, 10 or 15 rounds.
- A round: Mantri can only pick a suspect; no guess before the call or twice; right and wrong guess scoring; any seating; 2300 points per round.
- Rounds: deals after a result, finishes after the last, can't skip; standings and tie winners.
- Views: Chor and Sipahi hidden until the round is over; Mantri hidden until the call except from the Mantri; all chits shown after; spectator has no chit.
- Bots: Mantri bot picks both suspects over time; Chor and Sipahi bots chat the same lines; a whole 15-round game with 4 bots; bot names don't clash.

`apps/game-server/src/rooms/rmcs/room.test.ts` (starts a real server; `RMCS_SPEED=20` from `vitest.config.ts`):

- 4-letter code, unique names, host flag.
- Only the host can start; bots fill empty seats.
- No message ever carries another player's current chit.
- A whole 5-round game with 1 person and 3 bots, bot chat, play again.
- Chat reaches everyone and is cut to 120 characters.
- Bot takes over a leaver; a late friend takes the seat back.
- Host passes when the host leaves the lobby.
- Reconnect with a token gets the seat back.
- Joining an unknown code fails.

## Open questions and next steps

- Scores are not saved to accounts; `hooks.ts` only counts the play.
- The root README says "a Raja who doesn't call and a Mantri who doesn't pick (45 s) are played for", but the code uses 20 s for the Raja and 45 s for the Mantri.
- Chit colours are fixed in `look.ts`, not yet in the theme system.
- `codes.ts` tracks codes in one process only ("One server process for now").
- Bots are simple: the Mantri bot always guesses at random.
