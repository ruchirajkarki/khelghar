# Langur Burja

> Status: Playable · Route: `/langur-burja` · Rules package: `packages/langur-burja` · Server room: `apps/game-server/src/rooms/langur-burja`

## Overview

Langur Burja is the dice game played in Nepal around Dashain. Six dice show a crown, flag, heart, spade, diamond and club. Players bet on symbols, the dice are rolled, and bets pay out by how many dice match.

On Khelghar it is played for **play points only**. Nothing is money, and nothing is sold or cashed out.

Two ways to play:

- **Play with bots**: you and 3 bots, running entirely in your browser, no server or code needed.
- **Online**: one friend makes a table and shares a 4-letter code or a `/langur-burja?room=CODE` link. Up to 4 people; bots fill empty seats.

## Requirements

Built:

- Six dice with six faces; bets on one or more faces per roll.
- Strict family rule: a face needs 2 or more matching dice to pay (configurable).
- Everyone starts with 1000 play points. Host picks 5, 10 or 15 rolls (default 10). Richest at the end wins; ties share the win.
- Betting timer per roll; the dice roll early once everyone has locked in.
- Bots in empty seats, a bot for anyone who leaves mid-game, late friends take over a bot seat.
- Chat, with bot lines after big wins or losses.
- Online: the server rolls with `crypto.randomInt` only when betting closes.
- Local: the same table logic runs in the browser and rolls with `crypto.getRandomValues`.
- Dropped players have 60 s to reconnect; a reload brings them back.
- 3D dice (Three.js cubes, each with all six symbols) thrown onto a PixiJS mat: they fly in from one side, bounce, tumble and settle on the rolled faces, each turned 25 to 45 degrees so its top, front and one side show; colours worked out from the current theme.
- A finished game produces a `GameSummary` and calls `onGameFinished`, for the later coins/XP system.

Planned / not built yet:

- Coins, XP and ranks: `GameSummary` exists but "Nothing consumes it yet" (`rules.ts`). The server hook only logs.
- A `games.langurBurja` block in the theme system (`look.ts` says to read it there "if the theme system later gets" one).
- Quick play with strangers: the page only creates a table or joins by code.

## Rules

As implemented in `packages/langur-burja/src/rules.ts` with `DEFAULT_CONFIG`:

- Six dice. Each die has six faces: crown, flag, heart, spade, diamond, club.
- Everyone starts with 1000 points (`startingPoints`).
- Each roll, you put points on one or more faces, then lock in. You may bet nothing.
- Bets go in steps of 10 (`minBet`): each bet on a face must be a whole multiple of 10. Your total bets can't be more than your points.
- Points are not taken when you bet. They are settled when the dice land.
- For each face you bet on, count the dice showing it:
  - 2 or more matches (`minMatches: 2`): you win your bet once for each matching die (bet x matches). Example: 100 on crown, 3 crowns: +300.
  - 0 or 1 match: you lose that bet.
- Each face is scored on its own.
- A player with fewer points than the minimum bet sits the roll out.
- The game ends after the chosen number of rolls (5, 10 or 15), or early if nobody can afford the minimum bet.
- Most points wins; players on equal points share a place.

Variant choice: `minMatches` is 2, "the stricter family rule ... (the owner's pick, Dec 19)". Setting it to 1 gives the looser rule where one match pays. The default lives in `DEFAULT_CONFIG` in `rules.ts`.

## Game logic

Main types (`rules.ts`):

- `Face` (one of `FACES`), `DICE_COUNT = 6`.
- `RulesConfig`: `startingPoints`, `rounds`, `minBet`, `minMatches`.
- `PlayerState`: `id`, `name`, `isBot`, `points`, `bets` (`Partial<Record<Face, number>>`), `ready`.
- `GameState`: `config`, `players`, `round` (1-based), `phase` (`betting`, `result`, `finished`), `lastRoll`, `history`.
- `RoundRecord`: `round`, `roll`, `results` (per player: face results, `delta`, `pointsAfter`).

Main functions:

- `createGame(seats, config)`: checks seats, unique ids, rounds, `minBet`, `minMatches` (1 to 6).
- `setBets`, `addBet` (negative amount takes points back), `clearBets`, `validateBets`. Betting is refused once a player is `ready` or outside `betting`.
- `setReady(state, id, ready)`: lock in or unlock while betting is open.
- `allReady`: everyone who can bet is ready.
- `rollDice(rng)`: six random faces (the caller decides the source).
- `countMatches`, `payout(bet, matches, config)`, `scoreBets(bets, roll, config)`.
- `resolveRoll(state, roll)`: settles every player's bets, sets `result`, stores the roll. Players who never locked in keep whatever bets they had placed.
- `nextRound(state)`: clears bets; goes to the next `betting` round, or `finished` after the last roll or when `everyoneBroke`.
- `standings`, `winners`, `summarize` (only once finished).

Table flow (`LbTable` in `packages/langur-burja/src/table.ts`):

1. Lobby: people take empty seats; first person is host; host picks rounds.
2. `start` (host only): empty seats get bots, `createGame` runs.
3. Betting opens with a deadline. Bots bet after a short pause and lock in.
4. When everyone is ready, a short "last call" pause, then the roll. If time runs out first, it rolls with whatever bets are down.
5. Result is shown, then the next betting round starts by itself.
6. After the last roll: "Game over" note, `finished` hook, then the host can `playAgain` (bots leave, back to lobby).

Timers (`makeTiming(speed)`, all divided by `speed`):

- `betting` 25 s, `botBet` 1.5 to 5 s, `lastCall` 0.8 s, `result` 8 s, `botChat` 0.9 to 2.5 s.
- `chatGap` 600 ms between lines from one player (not scaled).

Randomness: dice come from the `TableHost.roll()` the table is given. Online that is the server (`crypto.randomInt`); locally it is the browser (`crypto.getRandomValues`). Bot choices and bot names use `host.rng()` (`Math.random`).

## Bots and AI

`packages/langur-burja/src/bots.ts`:

- `Bot` interface: `chooseBets(state, playerId, rng)` returns `Bets`. The table applies them with the same rules as a player.
- `casualBot` (the only bot): puts 5 to 20% of its points on 1 to 3 faces. 40% of the time (when there was a last roll) it includes the "hot" face that showed most last roll. Broke bots bet nothing.
- `BOT_NAMES`: Hari Bot, Sita Bot, Ram Bot, Gita Bot, Bikash Bot, Maya Bot.
- A bot that wins or loses 100 or more in a roll may say a line (`BOT_LINES_WIN` / `BOT_LINES_LOSE` in `table.ts`).
- Another bot can be passed to `LbTable` with the `bot` option.

## Online play

`LbTable` holds all table logic with no network code. It talks to the outside through a `TableHost` (`now`, `later`, `rng`, `roll`, `changed`, `chat`, `oops`, `finished`). Two hosts exist:

- `LangurBurjaRoom` (`apps/game-server/src/rooms/langur-burja/room.ts`): wraps `LbTable` in a Colyseus room. Registered as `langur-burja` in `apps/game-server/src/rooms/index.ts`. `maxClients = 4`; the room id is a 4-letter code from `apps/game-server/src/codes.ts`.
- The browser's local mode in `apps/web/src/app/langur-burja/use-lb-table.ts` (`playLocal`), table code `SOLO`.

What the server decides: seats, host, timers, bots, and the dice. The roll happens only when betting closes.

Hidden information: none before the roll. Per `protocol.ts`, everyone sees the board and each other's bets, "like round a real mat". Every client gets the same full `GameState`; only `mySeat` and `isYou` differ.

Messages (`packages/langur-burja/src/protocol.ts`):

- Client to server: `setRounds`, `start`, `bet { face, amount }`, `clearBets`, `ready { ready }`, `chat { text }`, `playAgain`. Host-only: `setRounds`, `start`, `playAgain`.
- Server to client: `table` (`TableView`), `chat` (`ChatLine`), `chatHistory` (last 30 lines, on join or reconnect), `oops { text }` (refused action, often the `RuleError` message).
- `TableView`: `code`, `stage`, `rounds`, `seats`, `mySeat`, `game` (player i is seat i, id `String(i)`), `deadline`.

Joining, leaving, reconnects:

- Before the game, joiners take empty seats. During it, a joiner takes over a bot seat, points and all. Otherwise "This table is full."
- Names are cleaned (max 16 chars) and made unique.
- On drop, the seat shows as not connected and is held for 60 s (`RECONNECT_SECONDS`, scaled by `LB_SPEED`). The web client keeps the token in `sessionStorage` (`khelghar:langur-burja:seat`).
- If they don't come back: in the lobby the seat is freed; mid-game a bot plays it under the same name.
- Host passes to the next human when the host leaves.
- On finish, the room maps the `GameSummary` to `onGameFinished({ game: "langur-burja", ... })`, which only logs today.

## Code map

- `packages/langur-burja/src/rules.ts`: faces, config, state, betting, roll scoring, rounds, standings, `GameSummary`.
- `packages/langur-burja/src/bots.ts`: `Bot`, `casualBot`, bot names.
- `packages/langur-burja/src/table.ts`: `LbTable` (seats, host, timers, bots, chat), `TableHost`, `makeTiming`.
- `packages/langur-burja/src/protocol.ts`: room name, seats, round choices, code letters, limits, `TableView`, message types.
- `packages/langur-burja/src/index.ts`: re-exports.
- `apps/game-server/src/rooms/langur-burja/room.ts`: Colyseus room around `LbTable`, secure dice, reconnects.
- `apps/game-server/src/codes.ts`, `apps/game-server/src/hooks.ts`: shared room codes and finished-game hook.
- `apps/web/src/app/langur-burja/page.tsx`: the `/langur-burja` page.
- `apps/web/src/app/langur-burja/langur-burja-game.tsx`: screens: entry (bots / make table / join), lobby, betting mat, bet chips (10, 50, 100, 250), status, seats, finished, chat, "How to play".
- `apps/web/src/app/langur-burja/use-lb-table.ts`: online connection and local bot table behind one `send()`.
- `apps/web/src/app/langur-burja/dice-view.ts`: the mat (PixiJS) and the 3D dice and throw (Three.js, transparent canvas on top). The throw is worked backwards from each die's resting pose, so it always lands on the rolled face; with reduced motion the dice land at once.
- `apps/web/src/app/langur-burja/faces.ts`: face shapes shared by the SVG betting mat and the dice faces.
- `apps/web/src/app/langur-burja/look.ts`: dice and mat colours derived from the current theme.

## Tests

`packages/langur-burja/src/rules.test.ts`:

- Payout: needs 2+ matches by default and pays per die; 0 or 1 loses; looser `minMatches: 1`; faces scored separately.
- Dice: six valid faces, safe when rng is near 1, every face appears, match counting.
- Betting: equal start, steps of the minimum bet, no betting more than you have, unknown faces and players, locking in.
- A round: settles all bets, no double roll or betting during the result, malformed rolls rejected.
- Whole game: ends after the set rolls, ends early when everyone is broke, summary for coins/XP, 50 seeded all-bot games keep points consistent and never negative.
- Casual bot: 1 to 3 faces with a small share; nothing when broke.

`packages/langur-burja/src/table.test.ts` (fake host, no network): seating and host, bots on start, roll when all are in, roll on timeout, a full game reported once and play again, bot takeover and late friend, host handover, full at 4, chat cut to 120 and flood-limited.

`apps/game-server/src/rooms/langur-burja/room.test.ts` (real server, `LB_SPEED=20`): code and bots, shared bets and server roll with payout, a full game vs bots, bot takeover on leave, unknown code.

## Open questions and next steps

- The root README describes the payout as "each matching die pays your bet once more, no match loses it (`minMatches: 2` switches to the "two or more" family rule)". In code, 2 is already the default; that README line reads as if 1 were the default.
- Coins, XP and rank are not built; `GameSummary` and `onGameFinished` are only hooks.
- No `games.langurBurja` theme block yet.
- Only one bot style (`casualBot`).
