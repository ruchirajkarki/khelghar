# Tihar Lights

> Status: Playable · Route: `/tihar-lights` · Rules package: `packages/tihar-lights` · Server room: none

## Overview

Tihar Lights is a calm solo logic puzzle in the style of Hashiwokakero ("bridges"). During Tihar, the festival of lights, homes are lit with diyos (clay oil lamps) and strings of lights. Here a neighbourhood sits in the dark on the new-moon night of Laxmi Puja, and you string lights between the houses.

Each house shows a number: how many light strings must reach it. When a house has exactly its number, its diyo lights. You win when every house is lit and all of them are joined into one neighbourhood.

It is one player, in the browser, with no server. There are two modes:

- **Daily puzzle**: the same puzzle for everyone on a given Nepal date.
- **Levels**: an endless path that starts small and gets harder.

## Requirements

Built:

- Puzzles are generated from a seed, so the same seed gives the same puzzle on every device.
- A puzzle is kept only if the solver proves it has exactly one answer.
- Five difficulties: gentle, easy, medium, hard, expert (5x5 up to 13x13 grids).
- A daily puzzle that changes at midnight Kathmandu time, numbered from #1 on 2026-12-19.
- Daily difficulty by weekday: easy on Sunday and Monday, medium Tuesday to Friday, hard on Saturday.
- An endless level path in named stages.
- Tap, drag or two-tap input; undo, hint and clear buttons.
- Hints that fix one wrong string or add one missing string, using the stored answer.
- Timer (runs only while the tab is visible), hint count, finish times, daily streak.
- Progress and unfinished work saved on the device (localStorage).
- A copyable result line for the daily puzzle.
- Colours and sounds from the theme (`theme.games.tiharLights`).

Planned / not built yet:

- Saving progress on the account. `progress.ts` says: "Saving it on the account comes later."
- Playing past daily puzzles: the code can generate any date's puzzle, but the page only opens today's.

## Rules

As implemented in `packages/tihar-lights/src/board.ts` and `rules.ts`:

1. The board is a grid. Some cells have houses. Each house has a number `need`.
2. A string runs straight across or straight down between two houses that face each other with no house in between. These pairs are called links (`buildBoard` finds them).
3. A link holds 0, 1 or 2 strings (`MAX_STRINGS = 2`).
4. Strings may not cross. An across link and a down link cross when their straight lines meet between the houses.
5. A house is **dark** (no strings), **short** (some, not enough), **lit** (exactly its number) or **over** (too many). See `houseState`.
6. The puzzle is solved (`isSolved`) when:
   - every house is lit,
   - no laid string crosses another, and
   - every house is joined to every other through laid strings.

Player input (from `tihar-lights-game.tsx` and `scene-view.ts`):

- Tap the gap between two houses to cycle the link 0, 1, 2, 0 (`cycleLink`).
- Or drag from a house toward a neighbour, or tap one house then another.
- Adding a string across another string is refused. The blocking string flashes and the page says "Another string is in the way. Strings can't cross."
- If every house is lit but the houses form separate groups, the page says how many groups there are (`allLitButSplit`).

There are no variant rules to choose.

## Game logic

**Main types** (`board.ts`):

- `House`: `{ id, x, y, need }`. Houses are numbered top to bottom, left to right.
- `Puzzle`: `{ width, height, houses, difficulty, seed }`.
- `Link`: `{ id, a, b, dir: "across" | "down" }`.
- `Board`: `{ puzzle, links, crosses, linksOf }`. `crosses[l]` lists links that cross link `l`; `linksOf[h]` lists links touching house `h`.
- `Strings`: an array of 0, 1 or 2 per link id.

**Rule functions** (`rules.ts`): `stringsAt`, `houseState`, `blockedBy`, `cycleLink`, `setLink` (sets an exact count and clears crossing strings; used by hints), `connectedHouses`, `litCount`, `isSolved`, `allLitButSplit`, `hint`.

**How a puzzle is generated** (`generate(seed, difficulty)` in `generate.ts`):

1. Look up the difficulty's `RECIPES` entry: grid size, number of houses, chance of a double string, chance of extra loop strings, and an allowed range of solver guesses.
2. For attempt 0, 1, 2 ... up to 400, make a seeded random generator from `` `${seed}#${difficulty}#${attempt}` `` (`seededRandom` in `random.ts`: an FNV-1a style hash, then mulberry32).
3. **Grow** a neighbourhood (`grow`): put one house at a random cell. Then, again and again, pick a house and a direction, and run a string at least 2 cells to a new house. The cells it passes over are marked so later strings can't cross them. A new house can't sit right next to another house (other than the one it came from). Each new string is 1 or 2 strings (double chance).
4. Add some extra strings on free links that cross nothing already laid (loop chance). This makes loops, which are harder to see.
5. Each house's number is the sum of the strings touching it. The strings laid while growing are one valid answer.
6. Run the solver with a limit of 2 answers. Keep the puzzle only if it found exactly 1 answer and did not give up.
7. If the solver's number of guesses is inside the recipe's range, return it. Otherwise remember it as a fallback. After 120 attempts, the first unique puzzle found is returned even if it is outside the range. If no attempt worked at all, it throws.

The result is `Generated`: `{ puzzle, board, solution }`. The `solution` is the solver's answer and is what hints use.

| Difficulty | Grid  | Houses   | Solver guesses wanted |
| ---------- | ----- | -------- | --------------------- |
| gentle     | 5x5   | 5 to 6   | 0                     |
| easy       | 7x7   | 8 to 10  | 0                     |
| medium     | 9x9   | 14 to 17 | 0 to 2                |
| hard       | 11x11 | 22 to 26 | 1 to 12               |
| expert     | 13x13 | 32 to 38 | 3 to 60               |

**How a puzzle is checked** (`solve(board, limit, maxNodes)` in `solver.ts`):

- Each link keeps a range `[lo, hi]` of how many strings it can hold, starting at `[0, 2]`.
- `propagate` squeezes the ranges until nothing changes:
  - a link that must hold strings forces every crossing link to 0;
  - each house's number limits each of its links, given what its other links can and must hold;
  - `closeOffRule`: a link can't be at a count that would fill both houses and close off a group smaller than the whole puzzle;
  - `canStillJoin`: every house must still be reachable through links that may hold strings.
- If a range is still open, it picks the link with the smallest range and tries each value (each try counts as one "guess").
- It stops at `limit` answers or after `maxNodes` steps (then `gaveUp` is true).
- The guess count is the difficulty measure. 0 means pure logic solves it.

**Daily and levels** (`daily.ts`):

- `nepalDateKey(now)`: the date in Nepal (UTC+5:45, no daylight saving) as `YYYY-MM-DD`.
- `dailyNumber(dateKey)`: 1 on `FIRST_DAILY` (2026-12-19).
- `dailyDifficulty(dateKey)`: Saturday hard; Sunday and Monday easy; other days medium.
- `dailyPuzzle(dateKey)` = `generate("daily:" + dateKey, dailyDifficulty(dateKey))`. Every device computes the same puzzle from the date; nothing is fetched.
- `levelDifficulty(level)`: levels 1 to 3 gentle, 4 to 8 easy, 9 to 16 medium, 17 to 28 hard, 29 and up expert.
- `levelPuzzle(level)` = `generate("level:" + level, levelDifficulty(level))`.
- `STAGES`: First diyo (1), Lane lights (4), Tole glow (9), Bazaar night (17), Laxmi Puja (29).

**Hints** (`hint(board, strings, solution)`): first, any link with more strings than the answer ("wrong"). Otherwise, a link with fewer strings than the answer ("missing"), preferring links next to houses that already have strings. The page applies it with `setLink` and counts the hint.

**Page state** (`tihar-lights-game.tsx` and `progress.ts`):

- A first visit starts on level 1. After that, the page opens today's daily.
- Progress is stored under the localStorage key `khelghar-tihar-lights`: `levelsDone`, finished dailies by date, best finish per level, and `inProgress` strings for up to 12 unfinished puzzles.
- A finished puzzle reopens showing the answer, its time and hints.
- `streak()` counts days in a row with a finished daily.
- The page renders only in the browser (`tihar-lights-loader.tsx`) because it reads the date and saved progress.

There is no lose condition and no time limit.

## Bots and AI

None. It is a solo puzzle. The solver in `solver.ts` is used to check puzzles and to provide the answer for hints, not as an opponent.

## Online play

Not online yet. There is no server room, and the README and AGENTS.md describe it as solo with no server.

## Code map

- `packages/tihar-lights/src/board.ts`: puzzle types, `buildBoard` (links, crossings), `emptyStrings`, `linkBetween`.
- `packages/tihar-lights/src/rules.ts`: house states, cycling links, joining check, win check, hints.
- `packages/tihar-lights/src/solver.ts`: range-squeezing solver with guessing; counts answers.
- `packages/tihar-lights/src/generate.ts`: `RECIPES` and `generate(seed, difficulty)`.
- `packages/tihar-lights/src/random.ts`: `hashSeed`, `seededRandom`, `randInt`.
- `packages/tihar-lights/src/daily.ts`: Nepal date, daily number and difficulty, level path, `STAGES`.
- `packages/tihar-lights/src/index.ts`: re-exports everything.
- `apps/web/src/app/tihar-lights/page.tsx`: the route.
- `apps/web/src/app/tihar-lights/tihar-lights-loader.tsx`: loads the game in the browser only.
- `apps/web/src/app/tihar-lights/tihar-lights-game.tsx`: React screen: modes, timer, undo, hint, clear, share line, level path.
- `apps/web/src/app/tihar-lights/scene-view.ts`: PixiJS night scene; reports taps and drags.
- `apps/web/src/app/tihar-lights/progress.ts`: localStorage progress, streak, time format.
- `packages/themes/src/tihar-lights.ts`: `TiharLightsLook` colours and the four sounds (lay, remove, lit, solved) for each theme.

## Tests

`packages/tihar-lights/src/rules.test.ts`:

- Board: finds links between facing houses; knows which links cross.
- Rules: cycles a link 0, 1, 2, 0; tracks house states and spots the win; needs every house joined.
- Solver: solves a hand-made puzzle and finds it unique; finds more than one answer when there is.
- Generator: for each difficulty, puzzles have at least the minimum houses, the solution solves them, a deeper solver run (500,000 nodes) still finds exactly 1 answer, and every number is 1 to 8; same seed gives the same puzzle; hints walk from a wrong start to the answer.
- Daily and levels: Nepal date rollover at 18:15 UTC; puzzle numbers; Saturday is hard, Sunday easy; the daily is the same every time; the level path gets harder.

## Open questions and next steps

- Save progress on the account (noted as "comes later" in `progress.ts`).
- The "How to play" text says every puzzle "can always be worked out without guessing". The code guarantees exactly one answer, but the solver is allowed some guesses on medium, hard and expert (see `RECIPES`), and a puzzle outside the wanted guess range can be used as a fallback after 120 attempts. Worth checking whether that wording is what the owner wants.
- Difficulty depends on the guess count of this solver only. There is no other measure of how hard a puzzle feels.
