# Draw and guess

> Status: Playable · Route: `/draw-guess` · Rules package: `packages/draw-guess` · Server room: `apps/game-server/src/rooms/draw-guess`

## Overview

A party drawing game. One player draws a word from Nepal (food, places, festivals, culture, everyday things, nature), and everyone else races to guess it in the chat. Answers in English or romanised Nepali both count, so "Kera" and "banana" are both right.

It is online only: 3 to 8 friends join one room with a 4-letter code. There are no bots and no solo mode. The site lists it under the `party` and `friends` tags (`packages/platform/src/games.ts`).

## Requirements

Built:

- Rooms for 3 to 8 players, joined by a 4-letter code or a shared link (`?room=ABCD`).
- The host picks the number of rounds (2, 3, 4 or 5; default 3) and the turn length (60, 80 or 100 seconds; default 80) before starting.
- Every player draws once per round. The highest total after the last round wins.
- The secret word stays on the server. A guesser only sees it after guessing it or when the turn ends.
- Forgiving guess checking (case, spaces, dashes, common romanisation swaps) and a private "very close" hint.
- Letter hints appear as the turn goes on.
- The drawer's strokes reach everyone live. Drawing input is checked and rate-limited on the server.
- Friends can join a game that is already running, and players can reconnect after a drop.
- A word list of 168 family-friendly words in 6 categories.

Planned / not built yet:

- Saving scores, coins or XP to accounts. `onGameFinished` in `apps/game-server/src/hooks.ts` only counts the play for now.
- Bots or a solo mode. The room says "Draw and guess has no bots", and nothing in the code plans them.
- Pen colours per theme. `look.ts` says they "can move under the Theme type's games later".
- Voice chat. LiveKit runs in the Docker stack, but this game's code does not use it.

## Rules

As implemented in `packages/draw-guess/src/rules.ts`:

1. The game needs at least 3 players to start and allows at most 8.
2. Players draw in join order. In each round, everyone draws once. Then the next round starts with the first player again.
3. The drawer gets a word. Everyone else types guesses in the chat.
4. A right guess scores between 100 points (at the very start of the turn) and 20 points (in the last moment). The points fall in a straight line with the time left: `round(20 + 80 × timeLeft / turnLength)`.
5. The drawer gets 25 points for every player who guesses the word.
6. Only a player's first right guess counts.
7. A turn ends when time runs out, when every guesser has got it, or when the drawer leaves. A turn with no right guesses scores nothing.
8. After a turn, the word and the scores stay up for 6 seconds, then the next turn starts.
9. Hints: words with 4 or more letters show one random letter at half time. Words with 7 or more letters show a second one at three quarters of the time.
10. Chat rules during a turn:
    - The drawer may not type the word. That line is blocked.
    - A guesser who types a line that contains the word but is not just the word is blocked, with "Type just the word to guess."
    - Players who already guessed can still chat, but only the drawer and other solved players see those lines.
    - A guess one letter off (for answers of 4+ letters) is shown as a normal chat line, and the guesser alone gets a "very close" whisper.
11. A player who leaves takes their points with them. If fewer than 2 players are left, the game ends.
12. Final places: best score first. Ties share a place.

Scoring numbers are in `SCORING` in `rules.ts`, marked "Starting numbers; tune once people play".

## Game logic

State (`GameState` in `rules.ts`):

- `phase`: `"drawing" | "turnEnd" | "finished"`.
- `rounds`, `turnMs`, `round`.
- `players`: `{ id, name, score }[]`, in drawing order. Late joiners go on the end.
- `drawnThisRound`: ids who drew (or were skipped) this round.
- `turn`: `{ round, drawerId, word, startedAt, endsAt, guessed[], drawerPoints, hints[] }`. `guessed` entries are `{ playerId, points, after }`. `hints` are `{ at, index }` (letter index and the time it shows).
- `endReason`: `"time" | "allGuessed" | "drawerLeft"`.
- `nextAt`: when the pause after a turn ends.
- `usedWords`: word ids used in this game.

Main functions:

- `createGame(players, now, rng, options)` checks the player count, applies the round and turn-length choices (falling back to the defaults) and starts the first turn with player 1 drawing.
- `tick(state, now, rng)` moves time on. It ends a turn whose time is up, and after the 6-second pause starts the next drawer, the next round or `finished`.
- `nextWakeAt(state, now)` tells the server when something next changes on its own (a hint, time up, the next turn).
- `submitGuess(state, playerId, text, now)` handles every chat line and returns the new state plus an outcome: `correct` (with points), `chat` (with `audience: "all" | "solved"` and `close`) or `blocked` (with a reason for the sender).
- `addPlayer` and `removePlayer` handle joins and leaves mid-game.
- `stillGuessing(state)` lists players who have not guessed yet.
- `standings(state)` gives final places.
- `viewFor(state, viewerId, now)` builds what one player may see (see Online play).

Words (`packages/draw-guess/src/words.ts`):

- Each `Word` has an `id` (a slug of the text), `text` (what the drawer sees), `also` (other accepted answers) and a `category`.
- Categories: food (30), places (23), festivals (24), culture (25), everyday (38), nature (28).
- `pickWord` picks at random from words not used yet in this game. When all are used, it starts again from the full list. The category is not used when picking; there is no category choice.

Guess checking (`packages/draw-guess/src/guess.ts`):

- `normalize` lower-cases, drops accents and keeps only letters and digits.
- `looseKey` also folds common romanisation differences: `chh→ch`, `ph→f`, `sh→s`, `w→v`, `aa→a`, `ee/ii→i`, `oo/uu→u`, and collapses doubled letters.
- `checkGuess` returns `correct` if the key matches any accepted answer, `close` if it is one edit away from an answer of 4+ letters, else `wrong`.
- `containsAnswer` checks whether a line contains an answer of 3+ letters. It is used to block give-aways.

Randomness: all randomness comes in as an `rng` function (the word pick and the hint letters). The server passes `Math.random`. Time comes in as `now`. This keeps tests exact.

Drawing (`packages/draw-guess/src/canvas.ts`):

- A fixed 1000 × 750 board in whole-number board units, so the picture scales to any screen.
- 12 colour slots. Slot 0 is the eraser (it paints the paper colour). Brush sizes are 4, 10, 20 and 40.
- Ops: `start` (new stroke), `add` (points for the stroke being drawn), `undo`, `clear`.
- `cleanOp` checks an op from the network and clamps points to the board, or drops it.
- `applyOp` applies an op, or returns null if it does not fit (unknown stroke, over the limits).
- Limits: 64 points per op, 30,000 points per turn (undone points still count), 2,000 strokes per turn.

Edge cases:

- A late joiner draws later in the same round, because the next drawer is anyone not yet in `drawnThisRound`.
- If the drawer leaves, the turn ends with `drawerLeft`. If the last player still guessing leaves, the turn ends with `allGuessed`.
- The rules do not know about dropped connections. A dropped player stays in the game for up to 60 seconds (the reconnect window), so a turn may wait for them until time runs out.

## Bots and AI

None. The room comment says "Draw and guess has no bots", and the finished-game report marks every player as `human`.

## Online play

Room: `DrawGuessRoom` in `apps/game-server/src/rooms/draw-guess/room.ts`, registered as `draw-guess` in `apps/game-server/src/rooms/index.ts`.

- The room claims a 4-letter code (`src/codes.ts`) and uses it as the room id. The browser creates a room or joins one by code (`joinById`).
- The first person in is the host. When the host leaves, the next person becomes host.
- Lobby: the host can change rounds and turn length (`settings`) and start (`start`). Starting needs at least 3 connected players.
- After the game, the host can send `playAgain` to go back to the lobby. Joining a room whose game just finished is refused ("Ask for a new code").

What the server decides: the word, the hints, every guess, scores, turn changes and timing. The client only sends chat lines and drawing ops.

Hidden information: the word lives only on the server. Each player gets their own `RoomView` through `viewFor`. `turn.word` and `turn.also` are null for guessers until they guess it or the turn ends. Everyone gets `mask` (blanks with any hint letters shown). Lines from solved players go only to the drawer and other solved players, also in the chat history.

Messages (`packages/draw-guess/src/protocol.ts`):

- Browser to server: `chat { text }`, `draw` (a `DrawOp`), `settings { rounds?, turnSeconds? }`, `start`, `playAgain`.
- Server to browser: `room` (that player's `RoomView`), `chat` (one `ChatLine`), `chatHistory`, `draw` (one live op, sent to everyone except the drawer), `drawing` (the whole picture, on join, reconnect and each new turn), `whisper` (private "you got it", "very close" or a warning), `oops` (a refused action).
- Chat line kinds: `say`, `solved`, `correct` ("X guessed the word!"), `note` (room news such as "The word was ...").

Server timing (`TIMING` in `room.ts`):

- The clock ticks every 250 ms and resends views only when something visible changed (a hint, a guess, a new turn).
- A dropped player's place is held for 60 seconds.
- One chat line per player every 400 ms at most. Names are up to 16 characters and chat lines up to 80.
- At most 60 drawing ops per player per second, and only from the current drawer.
- The room keeps the last 60 chat lines.
- `DRAW_GUESS_SPEED=10` makes the waits shorter for tests.

Client (`apps/web/src/app/draw-guess/use-draw-guess-room.ts`): it saves the reconnection token in `sessionStorage` (`khelghar:draw-guess:seat`) and reconnects after a reload or drop. The game server address is `NEXT_PUBLIC_GAME_SERVER_URL`, or the same host on port 2567. The shared picture is kept outside React state (`SharedDrawing`), because it changes many times a second.

## Code map

- `packages/draw-guess/src/rules.ts`: game state, turns, scoring, hints, joins and leaves, per-player views.
- `packages/draw-guess/src/guess.ts`: guess normalising, close-guess check, give-away check.
- `packages/draw-guess/src/words.ts`: the word list and categories.
- `packages/draw-guess/src/canvas.ts`: board size, colour slots, brush sizes, drawing ops and limits.
- `packages/draw-guess/src/protocol.ts`: message and view types shared by the server and the browser.
- `packages/draw-guess/src/index.ts`: package exports.
- `apps/game-server/src/rooms/draw-guess/room.ts`: the Colyseus room.
- `apps/web/src/app/draw-guess/page.tsx`: the page.
- `apps/web/src/app/draw-guess/draw-guess-game.tsx`: lobby, game screen, chat, drawing tools (colours, sizes, undo, clear).
- `apps/web/src/app/draw-guess/board.tsx`: the drawing board, a plain 2D canvas (no game engine).
- `apps/web/src/app/draw-guess/use-draw-guess-room.ts`: connection, reconnects, chat and the shared drawing.
- `apps/web/src/app/draw-guess/look.ts`: pen colours (the same in every theme) and page styles from theme tokens.

## Tests

`packages/draw-guess/src/rules.test.ts`:

- Word list: at least 150 words, all different; every category used; every word accepts its own text.
- Guess checking: case, spaces, dashes and romanised spellings; one-letter slips are "close"; masking keeps spaces; words do not repeat until the list runs out.
- A game: 3 to 8 players; first player draws with a hidden word; faster guesses score more and the drawer is paid per guess; the turn ends early when everyone has guessed; only the first right guess counts; the answer stays out of public chat; hint timing and hint count by word length; everyone draws once per round, then the game ends; a timed-out turn scores nothing; mid-game joins; drawer leaving; last guesser leaving; ending below 2 players; standings with shared places.
- Drawing ops: building strokes, undo, clear; bad ops dropped and points clamped.

`apps/game-server/src/rooms/draw-guess/room.test.ts` (starts a real server):

- Needs 3 players, and only the host can start.
- Only the drawer sees the word; a right guess scores and stays hidden from others.
- The drawer's strokes are sent live, and only the drawer may draw.
- The game moves on to the next drawer when the drawer leaves.

## Open questions and next steps

- Scores are not saved anywhere yet (`onGameFinished` only counts the play; see `apps/game-server/src/hooks.ts`).
- Scoring numbers are "starting numbers; tune once people play" (`SCORING` in `rules.ts`).
- Pen colours may move into the theme's game settings later (`look.ts`).
