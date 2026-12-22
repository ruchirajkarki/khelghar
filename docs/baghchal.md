# Baghchal

> Status: Playable · Route: `/baghchal` · Rules package: `packages/baghchal` · Server room: none

## Overview

Baghchal ("tigers and goats") is the classic board game from Nepal. One player has 4 tigers, the other has 20 goats. Tigers try to capture goats; goats try to trap the tigers so they can't move.

Today the game is two players on one screen (hot seat). The rules engine is built so a computer opponent and online play can plug in later, but neither exists yet.

## Requirements

Built:

- Full standard rules in a pure TypeScript engine (`packages/baghchal`), with no React, PixiJS or DOM.
- Two humans on one screen (`HOT_SEAT`).
- A PixiJS board drawn from the current theme: board, piece art, highlights, move animation.
- Sounds for place, move, capture and win, from the theme (`playSound`), with a sound on/off button.
- Highlights: pieces you can pick, the selected piece, step targets, capture targets, goat placement hints, the last move, and trapped tigers when goats win.
- Side panel: whose turn, goats in hand, goats on the board, goats captured (out of 5), restart, theme picker, "How to play".
- Pluggable players: each side is a `Controller`, either human or a `Bot`.
- Tests for the rules (`packages/baghchal/src/rules.test.ts`).

Planned / not built yet:

- A computer opponent (play vs AI). Only `randomBot` exists, used in tests.
- Online play. There is no Baghchal room in `apps/game-server`.
- Saving results to accounts.

## Rules

As implemented in `packages/baghchal/src/rules.ts` (the file says it follows the standard Nepali rules as on Wikipedia's Bagh-chal page):

- The board is a 5x5 grid of points. Lines run orthogonally everywhere. Diagonal lines run through points where row + col is even.
- 4 tigers start on the 4 corners. Goats move first.
- Placement phase: on each goat turn, the goat player places one goat on any empty point. There are 20 goats in total. Goats cannot move until all 20 are placed.
- Tigers can move and capture during the placement phase.
- A tiger moves one step along a line to an empty neighbouring point, or jumps over an adjacent goat to the empty point straight beyond it, capturing that goat.
- Capturing is optional. Goats never jump.
- Once all goats are placed, a goat moves one step along a line to an empty neighbouring point.
- Tigers win after capturing 5 goats.
- Goats win when no tiger can move.
- Repetition rule: once all goats are placed, no move may recreate a position that has already happened (same pieces, same side to move).
- House rule (where sources are silent): a side with no legal move loses. For tigers this is the normal goat win. For goats it is very rare.

## Game logic

Constants: `SIZE = 5`, `POINTS = 25`, `TOTAL_GOATS = 20`, `GOATS_TO_CAPTURE = 5`, `TIGER_START = [0, 4, 20, 24]`.

Main types:

- `Side = "tiger" | "goat"`, `Piece = "T" | "G" | null`.
- `Move`: `{ type: "place", to }`, `{ type: "move", from, to }`, or `{ type: "jump", from, over, to }`.
- `GameState`:
  - `board`: 25 points, index = `row * 5 + col`.
  - `turn`: side to move.
  - `goatsPlaced`, `goatsCaptured`.
  - `history`: position keys seen since all goats were placed (for the repetition rule).
  - `winner`: `Side | null`.
  - `moveCount`.

Board geometry is precomputed:

- `ADJACENT[p]`: neighbours of point `p` along the lines.
- `JUMPS[p]`: straight-line jumps `[over, to]` a tiger could make from `p`.
- `LINES`: every line segment once (56 in total: 40 orthogonal, 16 diagonal).
- `hasDiagonals(p)`, `rowOf`, `colOf`, `pointAt`.

Main functions:

- `createInitialState()`: tigers on the corners, goat to move.
- `legalMoves(state)`: all legal moves for the side to move. Empty once there is a winner. During placement, goats can only place. After placement, moves that would recreate a position in `history` are removed.
- `applyMove(state, move)`: checks the move is legal (throws `Illegal move` if not), returns a new state. It updates counts, flips the turn, and adds the new position key to `history` only once all 20 goats are placed. Then it checks for a winner: 5 captures means tigers win; otherwise, if the new side to move has no legal move, the side that just moved wins.
- `isLegal`, `sameMove`, `movesFrom(state, from)` (for UI highlighting).
- `isPlacementPhase`, `goatsOnBoard`, `goatsInHand`.
- `positionKey(board, turn)`: board as a string plus `t` or `g`.
- `trappedTigers(state)`: tigers with no step and no jump (shown when goats win).

Turn flow: goat, tiger, goat, tiger... There is no pass move. Placement lasts until `goatsPlaced` reaches 20 (captured goats still count as placed).

Randomness: none in the rules. Timers: none.

Edge cases handled in code:

- Goats placed then captured still count toward the 20 placed.
- The repetition rule can leave a side with no legal move; the house rule then makes it lose.

## Bots and AI

`packages/baghchal/src/players.ts` defines the plug-in point:

- `Bot`: `{ name, chooseMove(state) }`. `chooseMove` may return a `Promise`, so a search in a Web Worker would fit.
- `Controller`: `{ kind: "human" }` or `{ kind: "bot", bot }`.
- `Players`: one controller per side. `HOT_SEAT` makes both sides human.
- `randomBot(rng)`: picks a random legal move. Used in tests only.

In `apps/web/src/app/baghchal/baghchal-game.tsx`, `<BaghchalGame players={...}>` asks the controller for the side to move. If it is a bot, the component waits 400 ms, awaits `bot.chooseMove(state)` and plays the move. Board taps are ignored while a bot is to move.

To add a computer opponent (from the root README): write a `Bot` (for example minimax or MCTS, maybe in a Web Worker) and pass `players={{ goat: { kind: "human" }, tiger: { kind: "bot", bot: myBot } }}`. The page today does not pass `players`, so it uses `HOT_SEAT`. No real AI is written yet.

## Online play

Not online yet. The rules header says the same code can run on a game server, and `applyMove` throws on illegal moves so a server could trust its result, but no room or protocol exists.

## Code map

- `packages/baghchal/src/rules.ts`: board geometry, state, legal moves, apply move, win and repetition rules.
- `packages/baghchal/src/players.ts`: `Bot`, `Controller`, `Players`, `HOT_SEAT`, `randomBot`.
- `packages/baghchal/src/index.ts`: re-exports both.
- `packages/baghchal/src/rules.test.ts`: Vitest tests for the rules.
- `apps/web/src/app/baghchal/page.tsx`: the `/baghchal` page (title, back link, `<BaghchalGame />`).
- `apps/web/src/app/baghchal/baghchal-game.tsx`: React game loop: state, tap handling, bot turns, highlights, sounds, side panel, "How to play".
- `apps/web/src/app/baghchal/board-view.ts`: `BoardView`, the PixiJS board. Knows nothing about rules; draws what it is given and reports tapped points. All colours come from the theme. PixiJS is only loaded on this page (dynamic import).
- `apps/web/src/app/baghchal/pieces.ts`: piece art drawn in code (`drawToken`, `drawEmblem` for tiger and goat).
- `packages/themes`: board, piece, highlight and sound styles used by the view.
- `packages/platform/src/games.ts`: home page entry (tags `board`, `friends`).

## Tests

`packages/baghchal/src/rules.test.ts`:

- Board geometry: 56 lines, centre has 8 neighbours, corner and odd-point neighbours, jumps only in straight lines.
- Start: 4 tigers on corners, goats first, 21 placement moves, illegal moves throw.
- Tigers: step and capture during placement, can't jump tigers or onto occupied points, win at 5 captures.
- Goats: move one step after placement, win by trapping every tiger.
- Repetition rule: a move that recreates an earlier position is illegal.
- Random self-play: 200 seeded games with `randomBot` always end, and piece counts stay consistent.

Run with `pnpm --filter @khelghar/baghchal test`.

## Open questions and next steps

- Write a real computer opponent and add a way to pick it on the page (README and `players.ts` say it is planned).
- Online play: add a rules-checked room to `apps/game-server` (AGENTS.md says "online later").
- The house rule "a side with no legal move loses" is our own choice; the code notes sources are silent on it.
- The root README says `pnpm test` runs only the Baghchal tests, but the root `package.json` now runs `pnpm -r test` (all packages).
