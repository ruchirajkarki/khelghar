# Mutation testing (StrykerJS)

Mutation testing checks whether our tests would notice a broken rule.
[StrykerJS](https://stryker-mutator.io/) makes many small changes ("mutants")
to a package's source, such as turning `<` into `<=`, `+=` into `-=` or
deleting a line, and runs that package's tests against each one. A mutant
the tests catch is "killed". One they don't catch has "survived": the game
could break that way and every test would still pass.

The mutation score is killed mutants out of all mutants that compile.

## How to run it

```
pnpm --filter @khelghar/<game> mutate                       # one package
pnpm --filter @khelghar/<game> mutate --mutate src/rules.ts  # one file
pnpm mutate                                                 # every package, one after another (hours)
```

- Shared settings: `stryker.config.mjs` at the repo root (Vitest runner,
  TypeScript checker, constant data skipped) and `vitest.stryker.config.mjs`
  (only raises the test timeout while mutating).
- Report: open `packages/<game>/reports/mutation/index.html`. Git ignores
  `reports/mutation/` and `.stryker-tmp/`.
- Run it in your own copy of the repo, never inside the shared folder
  `/mnt/project-files` (it makes thousands of files).
- A small package takes about 2 minutes; Baghchal, Langur Burja and Mokshapat
  about 6; all of Carrom about an hour, because its bot-game test runs a
  physics simulation for every mutant. For Carrom, mutate one file at a time.

## What to do with survivors

- If a survivor shows a rule no test checks, add a test for that rule.
  Never change a game rule just to kill a mutant.
- Some survivors are harmless ("equivalent"): a changed error message, a loop
  bound that only reads one empty slot past the board, a sort that gives the
  same order either way. Leave those.
- Survivors in bot chat lines, AI weights and flavour text matter less than
  ones in `rules.ts`.

## First run, 19 December 2026

Full package runs first (before new tests), then the files we added tests
for, before and after.

| Package      | Whole package   | Files re-checked      | Before | After |
| ------------ | --------------- | --------------------- | ------ | ----- |
| Chungi       | 78.0%           | all                   | 78.0%  | 86.7% |
| Baghchal     | 48.5%           | rules.ts              | 65.5%  | 91.9% |
| RMCS         | 65.3%           | rules, view, protocol | 75.0%  | 90.8% |
| Langur Burja | 58.3%           | rules.ts              | 75.1%  | 90.4% |
| Mokshapat    | 48.0%           | rules.ts, board.ts    | 67.6%  | 91.6% |
| Carrom       | not run in full | rules.ts              | 15.9%  | 94.2% |

Real gaps the run found, now covered by tests:

- Carrom: host room rules from the browser (coin values 0 to 100, bad values
  fall back), presets ignoring seats and bot level, and the rule summary
  shown before a match.
- Chungi: a kick exactly on the edge of a window, early kicks drifting the
  other way, the score adding up (a `-=` survived), the double-tap grace
  edge, no bonus for the wrong called trick, and the turn-game tie-breaks.
- Baghchal: `movesFrom` and `trappedTigers` had no tests, nor goats in hand,
  the move counter, the turn in the position key, or when the repetition
  history starts.
- RMCS: room codes and names typed in the browser, the finished-game view
  and its history, ties in seat order, and bot names (including when the
  list runs out).
- Langur Burja: room settings checks (rounds, minimum bet, matches needed,
  duplicate players), whole bets in steps of the minimum, betting with
  exactly the minimum, and standings not reordering the table. Also room
  codes and names.
- Mokshapat: the board checker never saw a broken board; now it does. Also
  die rolls outside 1 to 6, 6-again on an overshoot, the "any" finish path,
  sixes in a row, snake counts and standings with the winner in any seat.
  Also room codes and names.

Still low, left for later:

- Baghchal `ai.ts` (31%): bot move choice; tests can't pin good play move by
  move.
- `table.ts` in Langur Burja (51%) and Mokshapat (36%): seats, timers, chat
  and bots around the rules. Worth table tests later.
- RMCS `bots.ts` (43%): bot chat and how often bots talk.
- The other packages have the `mutate` script but haven't been run yet.
