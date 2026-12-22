# Nepal Quiz Battle

> Status: Playable · Route: `/quiz` · Rules package: `packages/quiz` · Server room: `apps/game-server/src/rooms/quiz`

## Overview

A fast multiple-choice quiz about Nepal: mountains, history, festivals, food, sport, wildlife and everyday life, plus a "Guess the language" category where players read a short written sample and name the language.

It is online only: 2 to 8 friends join one room with a 4-letter code and answer the same 10 questions. Faster right answers score more. There are no bots and no solo mode. The site lists it under the `party` and `friends` tags (`packages/platform/src/games.ts`).

## Requirements

Built:

- Rooms for 2 to 8 players, joined by a 4-letter code or a shared link (`/quiz?room=ABCD`).
- The host picks one of 8 categories or "Mixed" before starting.
- 10 questions per game, 4 options each, 15 seconds to answer.
- Speed-based scoring, a scoreboard after each question, and final standings.
- The question text and the right answer stay on the server until the right moment.
- Every question names the page it was checked against.
- Questions played recently in the room are used last in the next game.
- Late joiners, reconnects, and the host leaving are handled.
- Limbu-script samples use a bundled Noto Sans Limbu font, loaded only on this page.

Planned / not built yet:

- Player-submitted questions. `QuestionSource` and the `author` field exist for this, marked "planned, not built" in `packages/quiz/src/questions.ts`. The idea in the comments: read approved rows from Postgres, check each with `questionProblems`, and add it as a second source in the room.
- Saving points or XP to accounts. The room calls `onGameFinished` in `apps/game-server/src/hooks.ts`, which only logs for now ("Scores are kept in play only").

## Rules

As implemented in `packages/quiz/src/rules.ts`:

1. A game is 10 questions (`QUESTIONS_PER_GAME`).
2. Each question has three steps:
   - **Get ready** (3 seconds on the server): only the question number and category show.
   - **Question** (up to 15 seconds, `ANSWER_MS`): players pick one of 4 options.
   - **Reveal** (6 seconds on the server): the right answer, an optional note, and the scoreboard.
3. Each player gets one answer per question, only while it is open and only within the time limit.
4. A wrong answer or no answer scores 0.
5. A right answer scores from 1000 (answered at once) down to 500 (at the buzzer), in a straight line: `500 + round(500 × (1 − ms / 15000))`.
6. The question closes early once every connected player still in the game has answered.
7. Ranking: highest score first. Players with the same score share a rank. Within a shared rank, the list is ordered by total answer time (a wrong or missing answer counts as the full 15 seconds).
8. Winners are all players with the top score.

The 3-second and 6-second waits live in `apps/game-server/src/rooms/quiz/timing.ts`, not in the rules package.

## Game logic

Question (`Question` in `packages/quiz/src/questions.ts`):

- `id`: like `geo-012`. Never reuse or renumber one.
- `category`, `prompt` (English).
- `sample?`: `{ text, lang? }`, text shown large under the prompt. `lang` is a BCP 47 tag so the browser picks the right font.
- `options`: exactly 4. `answer`: index 0 to 3.
- `note?`: one line shown after the reveal.
- `source`: where the fact was checked. Required.
- `author?`: `"khelghar"` for built-in questions.

`questionProblems(q)` lists what is wrong with a question: bad id format, unknown category, empty prompt, prompt over 160 characters, not 4 options, an empty option or one over 48 characters, duplicate options, a bad answer index, no source, or a "Which language is this?" question with no sample.

State (`QuizState` in `rules.ts`):

- `questions`: `GameQuestion[]` (options already shuffled, `answer` moved to match).
- `index`: the current question.
- `phase`: `"ready" | "question" | "reveal" | "finished"`.
- `openedAt`: when the current question opened (0 before).
- `players`: `{ id, name, score, answers[] }`. Each answer is `{ choice, ms, correct, points }` or null for no answer.

Flow and main functions:

- `pickQuestions(bank, choice, count, rng, avoid)` deals the questions.
  - One category: random questions from it.
  - Mixed: categories are put in random order and dealt round-robin, then the result is shuffled, so a game gets a spread.
  - Questions in `avoid` (played recently in this room) go to the back of each pile.
  - It throws a `RuleError` if there are not enough questions.
- `prepareQuestion` shuffles a question's options.
- `createGame(players, questions)` starts in `ready`.
- `openQuestion` moves `ready` to `question`.
- `submitAnswer(s, playerId, choice, now)` records one answer, with `pointsFor(correct, ms)`.
- `allAnswered(s, activeIds)` says whether to close early.
- `revealAnswer` closes the question, fills missing answers with null and adds points.
- `nextQuestion` goes to the next `ready`, or to `finished` after the last question.
- `addPlayer` adds a late joiner at 0 with no answers.
- `standings` and `winners` give the results.
- Illegal actions throw `RuleError` with a message for the player.

Randomness: `shuffle` takes an `rng` (default `Math.random`). The server deals with `Math.random`. Time comes in as `now`, so tests are exact.

Edge cases:

- `createGame` itself accepts 1 player. The 2-player minimum is enforced by the room's `start` handler.
- A late joiner is added at 0 and appears on the scoreboard. The room comment says they join "from the next question", but the rules do not block them from answering a question that is still open when they arrive, and the room waits for them like any active player.
- A player who leaves mid-game stays on the scoreboard and is no longer waited for. They are removed before the next game.

## Question bank

The built-in bank is in `packages/quiz/src/bank/`, one file per category, joined in `bank/index.ts` as `BUILT_IN_QUESTIONS` and exposed as `builtInSource`.

| Category    | Shown as           | File           | Id prefix | Questions |
| ----------- | ------------------ | -------------- | --------- | --------- |
| `geography` | Geography          | `geography.ts` | `geo`     | 35        |
| `history`   | History            | `history.ts`   | `his`     | 30        |
| `festivals` | Festivals          | `festivals.ts` | `fes`     | 25        |
| `food`      | Food               | `food.ts`      | `foo`     | 25        |
| `sport`     | Sport              | `sport.ts`     | `spo`     | 27        |
| `wildlife`  | Wildlife           | `wildlife.ts`  | `wil`     | 25        |
| `culture`   | Everyday Nepal     | `culture.ts`   | `cul`     | 32        |
| `languages` | Guess the language | `languages.ts` | `lan`     | 30        |

Counts are from the files when this was written: 229 in total. The root README says 234, so count again before relying on the number. Names, emoji and one-line blurbs per category are in `CATEGORY_INFO` in `questions.ts`.

How a question is written (`bank/make.ts`): `maker(category, prefix)` returns a helper `q(n, prompt, right, [wrong, wrong, wrong], source, { sample?, note? })`. The right answer is listed first; the options are shuffled when a game is dealt. `wiki(page)` makes a `"Wikipedia: <page>"` source string.

Guess the language (`bank/languages.ts`):

- Sections: East and Southeast Asia; South Asia and beyond; Languages of Nepal; facts about Nepal's languages and scripts.
- Every sample is a short everyday word or phrase written for Khelghar and checked against an openly licensed reference: English Wiktionary (read through kaikki.org), Wikivoyage phrasebooks, or Wikipedia's language articles. Nothing is copied from sites that are not openly licensed.
- Options leave out languages too close to call from the sample (for example Hindi next to Bhojpuri or Maithili).
- The file lists languages dropped for now because no openly licensed source confirmed a written sample. Some of them still appear as fact questions.

Content rules (from `AGENTS.md` and the tests): facts must be confirmed from a source you actually read; no song lyrics or finish-the-line questions; no contested political topics. Sources are credited on `/credits` (Wiktionary and Wikivoyage, Wikipedia, and the Noto Sans Limbu font) via `apps/web/src/lib/credits.ts`.

To add questions: append to `packages/quiz/src/bank/<category>.ts` with the next free number and a source, then run `pnpm --filter @khelghar/quiz test`.

## Bots and AI

None. All players are human; the finished-game report marks every player as `human`.

## Online play

Room: `QuizRoom` in `apps/game-server/src/rooms/quiz/room.ts`, registered as `quiz` in `apps/game-server/src/rooms/index.ts`.

- On create, the room claims a 4-letter code (`src/codes.ts`), uses it as the room id, and loads the bank from its `SOURCES` list. Questions that fail `questionProblems` or repeat an id are dropped.
- The first person in is the host. If the host leaves, the next connected player becomes host.
- Lobby: the host can change the category (`setCategory`) and start (`start`). Starting needs at least 2 connected players. If the category has too few questions, the host gets an `oops` message.
- The server runs the clock: ready, then open, then reveal, then next. Each step is a timer.
- After the game, the host sends `playAgain` to go back to the lobby. The room remembers the questions it has played (`recent`) and uses them last next time.

What the server decides: which questions, option order, timing, whether an answer counts, points and rankings. The client only sends the category, start, answers and play again.

Hidden information (`viewFor` in `packages/quiz/src/view.ts`): during `ready` the view has no question text. The right answer, the note and other players' picks are only sent after the reveal. Before that, the scoreboard shows only whether each player has answered.

Messages (`packages/quiz/src/protocol.ts`):

- Browser to server: `setCategory { category }`, `start`, `answer { index, choice }`, `playAgain`. An answer whose `index` is not the current question is ignored (a late click).
- Server to browser: `room` (that player's `RoomView`, sent on every change) and `oops { text }` (a refused action).
- `RoomView` holds the code, stage (`lobby` or `playing`), category, question counts per category (so the lobby can grey out thin ones), players, the player's own id, the game view, the current step's `deadline` and `serverNow` (so browsers can correct their countdown).

Reconnects and timeouts: a dropped player's place is held for 60 seconds. The current question does not wait for someone who dropped. `QUIZ_SPEED=10` makes every wait 10 times shorter for tests; answers are still scored against real 15-second time.

Client (`apps/web/src/app/quiz/use-quiz-room.ts`): it saves the reconnection token in `sessionStorage` and reconnects after a reload, remembers the player's name in `localStorage`, and keeps a clock skew from `serverNow`. The game server address is `NEXT_PUBLIC_GAME_SERVER_URL`, or the same host on port 2567.

## Code map

- `packages/quiz/src/questions.ts`: categories, `Question` type, `questionProblems`, `QuestionSource`.
- `packages/quiz/src/rules.ts`: dealing, scoring, game flow, standings.
- `packages/quiz/src/view.ts`: what one player may see.
- `packages/quiz/src/protocol.ts`: room name, name cleaning, code format, message and view types.
- `packages/quiz/src/bank/index.ts`: the built-in bank and `builtInSource`.
- `packages/quiz/src/bank/make.ts`: the `maker` and `wiki` helpers.
- `packages/quiz/src/bank/<category>.ts`: the questions, one file per category.
- `apps/game-server/src/rooms/quiz/room.ts`: the Colyseus room.
- `apps/game-server/src/rooms/quiz/timing.ts`: ready, answer and reveal times, reconnect window, test speed-up.
- `apps/web/src/app/quiz/page.tsx`: the page.
- `apps/web/src/app/quiz/quiz-game.tsx`: lobby, question, reveal and results screens; the Limbu font.
- `apps/web/src/app/quiz/use-quiz-room.ts`: connection, reconnects, clock skew.

## Tests

`packages/quiz/src/rules.test.ts`:

- Question bank: every question passes `questionProblems`; ids are unique; at least 150 questions and at least 20 in every category; no song lyrics or finish-the-line prompts.
- Picking: one category gives only that category; Mixed spreads across all eight; recent questions are avoided when possible; shuffling keeps the right answer right; a too-small category is refused; valid category choices.
- Scoring: wrong answers score 0; faster right answers score more, from 1000 down to 500.
- A game: ten questions and rankings; one answer per question, only while open and in time; no answer means no points; a late joiner starts from zero.
- Views: the question is hidden until it opens and the answer until the reveal.

`apps/game-server/src/rooms/quiz/room.test.ts` (starts a real server):

- A code friends join with, and two players needed to start.
- A whole game: faster right answers win, and answers stay hidden.
- One answer each, and the question closes on time even if someone never answers.

## Open questions and next steps

- Player-submitted questions: planned, not built (`QuestionSource` in `questions.ts`, `SOURCES` in the room).
- Saving points and XP: hook only (`onGameFinished`).
- The question count in the root README (234) does not match the bank files (229 at the time of writing).
