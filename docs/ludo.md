# Ludo

> Status: Playable · Route: `/ludo` · Rules package: `packages/ludo` · Server room: `apps/game-server/src/rooms/ludo`

## Overview

Ludo: race your tokens from your yard round the board and up your own coloured column to home in the middle, sending rivals back to their yard when you land on them. Everyone in Nepal knows it, and everyone plays it a little differently, so the house rules are the heart of this version: the host sets them when making a room and can change them in the lobby until the game starts.

Background, stated carefully on the page: Ludo is a cousin of Pachisi, the cross-and-circle race game of India, and was sold in England as Ludo from 1896. Source read: Wikipedia "Ludo" (also for the board layout and the common house-rule variations). The board drawing, tokens and colours are our own, drawn in code; no commercial Ludo app's art or layout touches is copied, so there is no Credits entry. The home page thumbnail reuses Mokshapat's pawn and die sprites (already covered by the Gemini line in `lib/credits.ts`).

Ways to play (all from the one page, through the shared lobby):

- **Play solo**: you plus 1 to 3 bots, running in the browser, no server.
- **Play with friends**: a private room with a 4-letter code or a `/ludo?room=CODE` link, with the host's house rules. Bots fill seats nobody takes.
- **Quick play**: strangers, classic rules (`DEFAULT_RULES`), bots fill the empty seats after the shared lobby's wait. A started quick-play table is locked.

## Requirements

Built:

- The classic 15 x 15 cross board: 52 loop squares, a 5-square home column per side, home in the centre, four yards.
- 2 to 4 sides (two players sit opposite), partners with 4, 2 to 4 tokens each.
- Every house rule below, three bot levels, a turn clock.
- Tokens hop square by square; captured tokens fly back to their yard; tokens sharing a square spread out.
- Tap a glowing token, or the dot where it would land, to move; a row of move buttons below the board does the same (keys 1 to 4). Space or Enter rolls.
- A roll with only one possible move is played at once.
- Someone who leaves mid-game is replaced by a bot; a late friend takes over a bot's side.
- Chat and voice online; table notes in solo play.
- End screen: places, tokens home and captures. The host can play again.

Planned / not built yet:

- Coins and XP: `GameSummary` is produced and `onGameFinished` is called; the hook only logs.
- A `games.ludo` block in the theme system (colours are worked out from the theme in `look.ts`).
- Picking partners: partners are seats 1 and 3, 2 and 4 in join order.
- Own sprite atlas.

## Rules

As implemented in `packages/ludo/src/rules.ts`.

- Roll one die. A 6 brings a token out of the yard onto your start square (the token stops there; the roll is used up).
- Move one token the rolled number of squares clockwise. After 50 squares (one square short of a full lap) a token turns into its home column; the 5 column squares are only for that side. Home is 57 positions from the yard.
- Landing on a rival's token sends it back to its yard. Passing over tokens does nothing.
- Tokens of one side standing on the same square give the same move, so the move list shows them once.
- No legal move: the turn passes (a 6 still rolls again).

### House rules and defaults

| Rule (`LudoRules`) | Choices                                                                                                                        | Default  |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------ | -------- |
| `players`          | 2, 3, 4 sides (people sit first, bots take the rest)                                                                           | 4        |
| `teams`            | partners sit opposite and win together (4 players only)                                                                        | off      |
| `tokens`           | 2, 3, 4 per side                                                                                                               | 4        |
| `enterOn`          | `six`, `oneOrSix` (what brings a token out)                                                                                    | `six`    |
| `sixAgain`         | a 6 rolls again                                                                                                                | on       |
| `threeSixes`       | with `sixAgain`, a third 6 in a row is not played and the turn passes                                                          | on       |
| `captureBonus`     | a capture rolls again                                                                                                          | on       |
| `homeBonus`        | bringing a token home rolls again                                                                                              | on       |
| `safeSquares`      | the 4 start squares and the 4 star squares (8 after each start) are safe                                                       | on       |
| `blocks`           | 2+ tokens of one side on a loop square: nobody else may pass or land there (the owner may)                                     | off      |
| `exactFinish`      | exact roll to reach home; off: a bigger roll still finishes                                                                    | on       |
| `captureToEnter`   | a side (with partners, the team) must capture once before its tokens may enter the home column; until then they go round again | off      |
| `playForPlaces`    | without partners, play on for 2nd and 3rd; off: the first side home wins and the rest are ranked by progress                   | off      |
| `turnSeconds`      | 0 (no clock), 10, 15, 20, 30                                                                                                   | 20       |
| `botLevel`         | `easy`, `medium`, `hard`                                                                                                       | `medium` |

Presets (`PRESETS`; `presetOf` ignores players, clock and bot level): **Classic** (the defaults), **Quick game** (2 tokens, a 1 or a 6 comes out, any roll finishes), **Hard road** (capture before going home, blocks on), **Partners** (4 players, teams).

Details:

- With safe squares off, coming out onto your start square captures a rival standing there.
- With blocks off, landing on two rival tokens captures both.
- Partners never capture each other. A player whose tokens are all home rolls for and moves their partner's tokens. Partners both place 1st when they win.
- The 6 streak only counts 6s: an extra roll from a capture or reaching home with another number resets it.
- A side that finishes with `playForPlaces` sits out; it gets no extra roll.
- Rules come in only through `sanitizeRules()`; partners are switched off unless there are 4 players; the host can't set fewer sides than people seated; rules lock when the game starts; quick play always uses `DEFAULT_RULES`.

## Game logic

- Positions (see `board.ts`): `BASE` (-1), loop 0..50 from the side's own start, 51 (the square before the start, only when going round again), column 52..56, `HOME` (57). `squareOf(corner, pos)` gives the absolute loop square; corner 0 is the top-left yard, then clockwise.
- `GameState`: rules, players (`corner`, `tokens`, `captures`, `lost`, `place`), `turn`, `phase` (`roll` | `move` | `finished`), `dice`, `sixesInRow`, `legal`, `rolls`, `moves`, `lastRoll` (`choose` | `none` | `threeSixes`), `lastMove`, `again`, `finishOrder`, `winners`.
- `applyRoll(state, value)` and `applyMove(state, token)` are the only changes; both throw `RuleError` on anything illegal. `legalMoves` walks each token square by square, checking blocks, the home column and the finish.
- `LudoTable` (`table.ts`) runs seats, host, rules, turn clock, bots, chat and auto moves. It takes a `TableHost` for time, randomness and the die, so the server room and the browser's solo game share it. Timing (die, steps, captures, bot pauses) is in `makeTiming`; the screens wait `busyUntil` before the next action.
- Bots (`bots.ts`): easy is mostly random; medium scores captures, home, coming out, entering the column, safe squares, and rivals within one roll; hard weighs danger by real odds, values the progress a capture takes away and protects its other tokens. Over 400 seeded 2-player games, hard beats easy about 89% of the time and medium about 60%; medium beats easy about 81%. A person who runs out of time gets a medium-bot move.
- `seededDice(seed)` / `seededRng(seed)` (`dice.ts`) for tests and all-bot games.

## Online play

- The server rolls the die (`crypto.randomInt`), only when the player rolls or their clock runs out. Nothing else is hidden: the board is public.
- Messages: `setRules`, `start`, `roll`, `move {token}`, `chat`, `playAgain` (plus the lobby's `startWithBots` and `report`). The server sends the whole `table` view on every change.
- Private rooms by code; quick play through `lobbyRoom`. Dropped players have 60 s to reconnect (their turn is played after 4 s meanwhile); a reload gets the seat back.
- `LUDO_SPEED=20` speeds the timers up for tests.

## Look and controls

- PixiJS board in `apps/web/src/app/ludo/board-view.ts`: a wooden frame with a carved band, yards with sunken courtyards and sockets, side-coloured start squares and columns, star squares as carved eight-point rosettes, an arrow on each start square, and a stone rosette over four coloured triangles at home. Names are written in each yard; the current side's yard gets a ring.
- `look.ts` works every colour out from the theme. The four side colours are fixed pigments (sindoor, leaf, turmeric, indigo, by corner) nudged toward the theme so players can always tell them apart.
- The die is a real 3D cube (`dice-view.ts`, Three.js in a transparent canvas over the board): ivory with carved pips and a red single pip. On your turn the die floats over your yard with a glowing ring: grab it (mouse or finger), shake it (it rattles) and let go, and it flies the way you flung it. A tap on it, the Roll button or Space throws it too. The roll is sent the moment it leaves your hand; it keeps flying and spinning until the number comes back, then the spin is solved from that pose so it carries on smoothly. Other players' dice are thrown in from their corner. Every throw bounces and tumbles and lands near the middle (never more than 1.7 squares out) with the rolled number up, turned 25 to 45 degrees so its top and two sides show, on a ring in the roller's colour. Its spin is worked backwards from the resting pose, so it always lands on the number the table rolled. It rests there while the player picks a move and fades when a token starts walking. A throw takes `ROLL_MS` (1.15 s); the table's `die` timing (1.4 s) must stay longer. Reduced motion: the die appears at once.
- Sounds are Ludo's own, made with Web Audio in `sounds.ts` (no files): the die rattled in the hand, a clack on each bounce (louder for the first), a ping for a 6, a wooden tok for each step, a pop when a token comes out, a whoosh and thud for a capture, a small bell when a token gets home, two knocks when it's your turn, and a short pentatonic tune ending on a bell for the win. The site's sound switch turns them off.

## Code map

- `packages/ludo/src/board.ts`: grid, loop, columns, yards, safe squares.
- `packages/ludo/src/rules.ts`: house rules, presets, moves, captures, finish, standings.
- `packages/ludo/src/bots.ts`, `dice.ts`, `table.ts`, `protocol.ts`.
- `apps/game-server/src/rooms/ludo/room.ts`: the Colyseus room.
- `apps/web/src/app/ludo/`: `page.tsx`, `ludo-game.tsx` (screens), `rules-editor.tsx`, `use-ludo-table.ts` (online or local table), `board-view.ts`, `dice-view.ts` (the 3D die), `sounds.ts`, `look.ts`.

## Tests

- `packages/ludo/src/board.test.ts`: the loop is closed and connected (4 diagonal corners), columns lead home, starts and safe squares, yard spots.
- `packages/ludo/src/rules.test.ts`: sanitising, presets, every house rule, captures, blocks, extra rolls, three sixes, partners, places, all-bot games that always finish (60 random rule mixes plus every player count and level), hard beats easy.
- `packages/ludo/src/table.test.ts`: seats, host-only and locked rules, quick play defaults, turns, clock and dropped players, a full solo game, leavers and late joiners, chat.
- `apps/game-server/src/rooms/ludo/room.test.ts`: private code with house rules, server rolls, quick play matching, solo, private rooms hidden from quick play.
