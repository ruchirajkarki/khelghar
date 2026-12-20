# Mokshapat

> Status: Playable · Route: `/mokshapat` · Rules package: `packages/mokshapat` · Server room: `apps/game-server/src/rooms/mokshapat`

## Overview

Mokshapat is snakes and ladders as it began: a board of good and bad deeds. Ladders are virtues (kindness, truth, service...) that lift you up; snakes are vices (anger, greed, pride...) that pull you down. First to the last square, Moksha, wins.

Background, stated carefully on the page: the game began in India under names like Moksha Patam, Mokshapat and Gyan Chaupar; Hindu, Jain and Sufi versions are known; surviving painted boards are a few centuries old; ladders stood for virtues and snakes for vices, with more snakes than ladders; it reached Britain in the 1890s. We do not claim a Nepal-specific origin. Sources read: Wikipedia "Snakes and ladders", Scroll.in "Gyan chaupar to snakes and ladders" (on Andrew Topsfield's board survey). The board layout, the virtue and vice words and all art are our own, drawn in code; nothing is copied from a historic board, so there is no Credits entry.

Ways to play (all from the one page):

- **Play with bots**: you plus 1 to 3 bots, running in the browser, no server.
- **Make a table**: a private room with a 4-letter code or a `/mokshapat?room=CODE` link, with the host's house rules. Bots fill seats nobody takes.
- **Quick play**: a public room for strangers (Colyseus `joinOrCreate` with `{ quick: true }`), standard rules, starts by itself 15 s after the first person sits (or at once when 4 people are in), bots fill the rest.
- **Join a friend** by code.

## Requirements

Built:

- Two boards, 10 x 10, squares 1 to 100 in a zig-zag from the bottom left: Mokshapat (9 labelled ladders, 10 labelled snakes) and Classic (8 and 8, no labels).
- House rules the host picks when making a table (and can change in the lobby until the game starts): board, how you reach 100, extra roll on a 6, starting rule, number of tokens (2 to 4).
- Turns with a 20 s timer (4 s for someone who has dropped); the die is rolled for you when it runs out.
- Moves play out square by square, then the climb or slide; the next turn waits until the move has been shown (`moveDuration`).
- Bots roll after a short pause and sometimes say a line after a ladder or snake.
- Someone who leaves mid-game is replaced by a bot; a late friend takes over a bot's token.
- Chat online; a notes panel in solo play.
- End screen: standings, and on the Mokshapat board the virtues and vices each player met.
- Phone and desktop: the board scales to the screen, Space or Enter rolls on desktop.

Planned / not built yet:

- Coins and XP: `GameSummary` is produced and `onGameFinished` is called; the hook only logs.
- A `games.mokshapat` block in the theme system (colours are worked out from the theme in `look.ts`).
- Devanagari labels on the canvas board: the canvas shows the English word; the Nepali word (Devanagari and romanised) shows in the move line and the board preview, so phones without a Devanagari font for canvas still read fine.

## Rules

As implemented in `packages/mokshapat/src/rules.ts`.

- Every token starts off the board, just before square 1. Roll one die and walk that many squares.
- Land on a ladder's foot: climb to its top. Land on a snake's head: slide to its tail. Passing over them does nothing. No jump ends on another jump.
- First token to square 100 wins and the game ends; the rest are ranked by how far up they got.

### Options and defaults

| Option                  | Choices                                                                                                                                                              | Default     |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| `mode` (board)          | `mokshapat`, `classic`                                                                                                                                               | `mokshapat` |
| `finish` (reaching 100) | `exact`: a roll past 100 and you stay; `bounce`: walk to 100 and back by the rest (and you can land on a snake on the way back); `any`: reaching or passing 100 wins | `exact`     |
| `sixAgain`              | a 6 gives another roll                                                                                                                                               | `true`      |
| `enterOn`               | `any`; `six`: you need a 6 to come onto square 1                                                                                                                     | `any`       |
| `players`               | 2, 3, 4 tokens; people sit first, bots fill the rest                                                                                                                 | 4           |

- With `sixAgain`, at most 3 sixes in a row give another roll; a 4th 6 in a row does not move and ends the turn (`MAX_SIXES_IN_A_ROW`).
- With `exact`, an overshooting 6 still gives the extra roll.
- The host can't set fewer tokens than people already seated.
- Quick play always uses the defaults.

### The Mokshapat board

Ladders (virtues): 3→22 Generosity (Daan, दान), 8→30 Kindness (Daya, दया), 20→41 Truth (Satya, सत्य), 28→55 Knowledge (Gyan, ज्ञान), 36→57 Hard work (Parishram, परिश्रम), 51→67 Humility (Namrata, नम्रता), 63→81 Service (Seva, सेवा), 71→92 Faith (Shraddha, श्रद्धा), 78→96 Patience (Dhairya, धैर्य).

Snakes (vices): 17→7 Laziness (Aalasya, आलस्य), 32→10 Lying (Jhut, झुट), 48→26 Jealousy (Irshya, ईर्ष्या), 54→34 Theft (Chori, चोरी), 62→19 Greed (Lobh, लोभ), 64→43 Attachment (Moh, मोह), 87→24 Anger (Krodh, क्रोध), 93→73 Pride (Ahankar, अहंकार), 95→75 Gossip (Ninda, निन्दा), 98→79 Hatred (Ghrina, घृणा).

Square 100 is Moksha (मोक्ष), drawn with a lotus. Keep the words respectful and family-friendly; no mockery of any faith.

## Game logic

- `GameState`: options, players (`pos` 0..100, virtues and vices met, ladder and snake counts), `turn`, `phase` (`playing` | `finished`), `winner`, `rolls`, `sixesInRow`, `lastMove`.
- `planMove(state, roll)` works a move out without changing anything; `applyRoll(state, roll)` applies it and passes the turn (or keeps it on an extra roll). `Move` carries the walked `path` (with the bounce), the `jump`, `blocked` (`needSix` | `overshoot`), `again`, `tooManySixes`, `won`, for the screens to animate and describe.
- `MokshapatTable` (`table.ts`) runs seats, host, house rules, turn timers, bots, chat and quick-play auto start. It takes a `TableHost` for time, randomness and the die, so the server room and the browser's solo game share it.

## Online play

- The server decides the die (`crypto.randomInt`), only when the player rolls or their timer runs out. Nothing else is hidden: everyone sees the whole board.
- Private rooms (`setPrivate`) for codes; `{ quick: true }` rooms are public and lock when the game starts.
- Dropped players have 60 s to reconnect; a reload gets the seat back.
- `MOKSHAPAT_SPEED=20` speeds the timers up for tests.

## Code map

- `packages/mokshapat/src/board.ts`: both boards, `cellOf`, `boardProblems`.
- `packages/mokshapat/src/rules.ts`: options, moves, standings.
- `packages/mokshapat/src/table.ts`, `protocol.ts`: the table and its messages.
- `apps/game-server/src/rooms/mokshapat/room.ts`: the Colyseus room.
- `apps/web/src/app/mokshapat/`: page, `mokshapat-game.tsx` (screens), `use-mp-table.ts` (online or local table), `board-view.ts` (PixiJS board, ladders, snakes, tokens), `look.ts` (colours from the theme; the four token pigments are fixed so players can tell them apart).

## Tests

- `packages/mokshapat/src/rules.test.ts`: board soundness, numbering, every option, bounce, sixes cap, games always end.
- `packages/mokshapat/src/table.test.ts`: seats, house rules, turns and timers, a full solo game, leavers and late joiners, quick play.
- `apps/game-server/src/rooms/mokshapat/room.test.ts`: private codes with house rules, server rolls, quick play matching, private rooms hidden from quick play.
