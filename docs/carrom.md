# Carrom

> Status: Playable · Route: `/carrom` · Rules package: `packages/carrom` · Server room: `apps/game-server/src/rooms/carrom`

## Overview

Carrom, the board from every chautari and hostel common room. Flick the striker from your base line, pot your coins, chase the queen. A single board takes about five minutes.

Ways to play:

- **Against bots**: you and 1 or 3 bots, running entirely in the browser.
- **With friends**: make a private table, share the 4-letter code or a `/carrom?room=CODE` link. Bots fill empty seats.
- **Quick play** (shared lobby): matched with strangers with the standard rules. If nobody comes within 20 s, a bot takes the empty seat and the match starts; it locks once started.

The rules are the host's to choose. Every table starts from the default rules (or the rules you picked on the start screen). In the lobby the host can pick a preset or change any single rule; everyone sees the rules before the match, and they lock once it starts. Solo games use the same rules.

## Requirements

Built:

- 2 players (facing each other) or 4 (one per side; in classic, partners sit opposite).
- Two variants: classic (whites against blacks) and point carrom (everyone for themselves).
- Every rule below is configurable, with presets and a "Custom" state.
- Deterministic physics shared by server and browser; the server's result counts, the browser replays the same shot to animate it.
- Bots (easy, medium, hard) for empty seats, for anyone who leaves mid-game, and as opponents in solo play. A friend who joins late takes over a bot seat.
- Shot clock (optional): a shot not taken in time passes the turn.
- Live aim: online, everyone sees where the player on turn is placing and aiming.
- Chat, voice chat (shared lobby, LiveKit) for online tables, reconnect within 60 s, reload brings you back.
- Board, coins and striker take their look from the current theme (wooden board on Temple Stone, neon on Night). Generated sounds from the theme. No outside assets.
- Phone and desktop: drag the striker (or use the slider) to place it, press anywhere and pull back to aim and shoot.

Planned / not built yet:

- Coins, XP and ranks: the server calls `onGameFinished`, which only logs.
- A `games.carrom` block in the theme system (`look.ts` works the look out from the theme for now).
- Thumb shots / striking coins behind the base line rules, and the ICF "no queen points after 22" rule.

## Rules

Defaults are `DEFAULT_RULES` in `packages/carrom/src/rules.ts`. Everything outside comes in through `sanitizeRules()`, which keeps valid values and falls back to the default for anything else.

| Option                                      | What it does                                                                                                                       | Choices               | Default       |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ------------- |
| `variant`                                   | `classic`: whites against blacks. `points`: any coin you pocket is yours                                                           | classic, points       | classic       |
| `seats`                                     | Players at the table; bots fill empty seats                                                                                        | 2, 4                  | 2             |
| `pointsToWin`                               | Classic: first side to this many points wins; 0 plays one board                                                                    | 0, 9, 13, 25          | 0 (one board) |
| `queenCover`                                | After pocketing the queen you must pocket another of your coins on the next shot (or the same shot), or it goes back to the centre | on, off               | on            |
| `queenAfterOwnCoin`                         | Classic: you may only take the queen once your side has pocketed one of its coins; too early, it goes back (no foul)               | on, off               | on            |
| `queenBonus`                                | Classic: points added to the board winner if their side covered the queen                                                          | 0, 1, 2, 3, 5         | 3             |
| `foulPenalty`                               | Coins you give back to the centre when the striker goes in a pocket; owed if you have none yet                                     | 0, 1, 2               | 1             |
| `forwardOnly`                               | Shots must go forward, away from your own edge                                                                                     | on, off               | on            |
| `turnSeconds`                               | Shot clock; 0 is off                                                                                                               | 0, 15, 20, 30, 45, 60 | 30            |
| `botLevel`                                  | How well bots play                                                                                                                 | easy, medium, hard    | medium        |
| `whitePoints`, `blackPoints`, `queenPoints` | Point carrom coin values                                                                                                           | 0 to 100              | 20, 10, 50    |

Presets (`PRESETS`): **Quick board** (the default), **Club match** (first to 25), **Relaxed** (no cover, queen any time, no foul coins, any direction, no clock), **Point carrom**. Picking a preset keeps the chosen players and bot level.

Quick-play tables always use `DEFAULT_RULES`.

### Classic

- 9 white, 9 black, 1 queen, racked in the centre. Seat 0's side (and partner) plays white and breaks.
- Pocket one of your own coins (or the queen) and you shoot again. Otherwise the turn passes to the next seat round the board.
- Coins of the other colour that go in count for the other side (and end your turn unless you also pocketed your own).
- Striker in a pocket: foul. Your coins pocketed in that shot (and the queen) go back to the centre, plus `foulPenalty` coins you had pocketed before (latest first). If you have none, you owe them; owed coins are returned as soon as you pocket coins.
- The queen must be off the board (covered) before a side's last coin. Pocketing your last coin before that is a foul: it comes back, plus at least one penalty coin.
- Pocketing the other side's last coin is a foul: it comes back, plus at least one penalty coin.
- A side that clears all its coins wins the board and scores 1 per opponent coin still on the board, plus `queenBonus` if it covered the queen.
- One board (`pointsToWin` 0), or boards until a side reaches `pointsToWin`. The next board is racked and the next seat breaks.

### Point carrom

- Any coin you pocket scores for you: white `whitePoints`, black `blackPoints`, queen `queenPoints` (once covered, if covering is on).
- Pocket anything and you shoot again.
- Same striker foul and owed-coin rule (your latest coin goes back).
- The board ends when every coin is gone; most points wins, ties share the win.

## Game logic

- `board.ts`: geometry in millimetres close to a tournament board (740 mm surface, 44.5 mm pockets, 31.8 mm coins, 41.2 mm striker, base line 118 mm from the edge, 470 mm long). Sides 0 to 3 are bottom, right, top, left; positions for other sides are exact quarter turns (`rotatePoint`, `rotateDir`), so no trig.
- `physics.ts`: `Sim` steps discs at 600 Hz with sliding friction, frame bounces, disc collisions (mass-weighted, the striker is heavier) and pockets (a disc drops when its centre is over the hole). Only `+ - * /` and `Math.sqrt`, fixed order: the same input gives the same result in Node and every browser. `simulate()` runs a shot to the end.
- `game.ts`: `GameState` (coins, turn, board, score, owed coins, queen state, who each pocketed coin counts for). `checkShot()` validates a shot (`{ t, dx, dy, power }`: striker place 0..1 along your base line, direction on the board, power 0..1); `playShot()` runs the physics and applies the rules; `skipTurn()` for the clock; `nextBoard()`; `matchWinners()`; `boardPoints()`.
- `bot.ts`: lines up cut shots (striker to a "ghost" spot behind a coin, coin to a pocket) from 11 places on its base line, ranks them, plays the best few through the real physics and picks the best result. Easy tries 5 with a shaky hand, medium 14, hard 36 with a steady hand. Bots break straight and hard.
- `table.ts`: `CarromTable` (seats, host, rules lock, bots, clock, chat, live aim, the pause while a shot rolls, board pauses). Used by the server room and by solo play in the browser.
- `protocol.ts`: messages. Browser to server: `setRules`, `start`, `shoot`, `aim`, `chat`, `playAgain`. Server to browser: `table`, `aim`, `chat`, `chatHistory`, `oops`.

## Online play

- The server owns the game: it validates every shot (turn, striker on a free spot, direction), runs the physics and applies the rules. Clients only send shots.
- Each shot's starting discs go out in `game.lastShot`; the browser replays them with the same `Sim` to animate (with sounds from the simulation events) and then shows the server's final positions.
- Nothing is hidden in carrom, so every player gets the same view (only `mySeat` and `isYou` differ).
- Plugged into the shared lobby (`Lobby`, registered with `lobbyRoom()`): private rooms by code (`mode: "private"`, the host's rules) and quick play (`mode: "quick"`, default rules, bots after the wait). The table view carries `lobby` so the page shows the shared `WaitingRoom` for quick play.

## Look and controls

- `apps/web/src/app/carrom/look.ts` works the colours out from the theme: carved themes get a warm wooden board and frame, Night gets neon outlines.
- `board-view.ts` (PixiJS) turns the board so your base line is at the bottom, draws base lines, corner arrows, centre circle and pockets, and replays shots.
- Controls: drag the striker sideways (or the slider under the board); press anywhere else and pull back like a catapult. The dashed line shows the path to the first coin it would touch; pull length is power; let go to shoot. A red ring means the spot or direction isn't allowed.

## Code map

```
packages/carrom/src/      board.ts physics.ts rules.ts game.ts bot.ts table.ts protocol.ts (+ tests)
apps/game-server/src/rooms/carrom/room.ts (+ room.test.ts)
apps/web/src/app/carrom/  page.tsx carrom-game.tsx rules-editor.tsx board-view.ts look.ts use-carrom-table.ts
```

## Tests

- `packages/carrom`: geometry, physics (stops, bounces, pockets, determinism, rack), rules settings and presets, every main rule (own coin, other colour, striker foul and owed coin, queen too early, pending and missed cover, cover off, last coin before queen, board scoring, next board, point carrom), table (host-only rules, lock on start, quick play rules, a full doubles game with bots and the clock).
- `apps/game-server`: rules reach the friend, host changes rules, live aim reaches others, the server plays a shot, quick play matching, quick play alone gets a bot after the wait.
