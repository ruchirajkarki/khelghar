# Akshar

> Status: Playable · Route: `/akshar` · Rules package: `packages/word-puzzle` · Server room: none

## Overview

Akshar (अक्षर, "letter") is a daily Nepali word puzzle. Everyone gets the same 3-akshara word each day, picked by the date in Kathmandu, and has six tries to guess it. Puzzle #1 is 2026-12-19.

It is solo and runs fully in the browser; there is no game server. The site lists it under the `puzzle`, `daily` and `solo` tags (`packages/platform/src/games.ts`). `AGENTS.md` says never to call it Wordle (trademark).

## Requirements

Built:

- One word a day for everyone, by the Kathmandu date. A new word comes at midnight, Nepal time, with a countdown on screen.
- Tiles are aksharas (written syllables), not Unicode code points.
- Four tile colours, including an extra "base" hint for a right consonant with the wrong vowel sign.
- An on-screen Devanagari keyboard, plus a text box for a phone's Nepali keyboard or any Devanagari input method.
- Guesses must be real words from a dictionary-based list of 100,032 words. The list loads only on this page, after the board shows.
- 377 hand-picked answer words.
- Progress and stats (streaks, guess distribution) saved in the browser.
- A share text with the puzzle number, score and coloured squares, no letters.
- Credit for the dictionary in the How to play box, under the game and on `/credits`.
- Tile colours from each theme (`theme.games.akshar`).

Planned / not built yet:

- Saving stats to an account. `stats.ts` says "Saved in the browser for now; can move to the account later", and the README says "Accounts can take these later."

## Rules

As implemented in `packages/word-puzzle/src/game.ts` and `score.ts`:

1. The word has exactly 3 aksharas (`WORD_LENGTH`). You get 6 guesses (`MAX_GUESSES`).
2. A guess must have exactly 3 well-formed aksharas and be in the guess list. The day's answer is always accepted.
3. Each tile gets one of four states:
   - **Green (`correct`)**: the same akshara in the same place.
   - **Yellow (`present`)**: this exact akshara is in the answer, in another place.
   - **Orange (`base`)**: same place and same consonant (or conjunct), but a different vowel sign or ँ ं ः. For example, guess "कि" where the answer has "का". Long and short independent vowels (अ/आ, इ/ई, उ/ऊ, ए/ऐ, ओ/औ, ऋ/ॠ) count as one base.
   - **Grey (`absent`)**: none of the above.
4. Repeated aksharas work like the classic game: exact matches first, then each remaining copy in the answer can light up one yellow tile. "Base" only compares the same position and uses up no copies. A tile that could be both yellow and orange shows yellow.
5. A conjunct does not match its first consonant (क्ष is not क).
6. You win when all three tiles are green. You lose after six guesses without a win.

The README gives the reason for orange: without it, a near miss on a matra would look the same as a wrong letter, which makes Devanagari far harder than it should be.

## Game logic

What counts as an akshara (`packages/word-puzzle/src/akshara.ts`):

- A consonant, plus any consonants joined to it by a halant (्), then at most one vowel sign and any of ँ ं ः; or an independent vowel with any of ँ ं ः.
- A halant at the end of a word stays on the last akshara ("छन्" is छ + न्).
- Text is NFC-normalized and zero-width joiners are dropped (`normalize`), so phone keyboards that type the same word differently still match.
- Main functions: `splitAksharas`, `isWellFormed`, `baseOf` (the akshara without its vowel sign and nasal marks), `cleanInput` (keeps only Devanagari letters).

State (`GameState` in `game.ts`):

- `puzzle`: the puzzle number.
- `answer`: the answer, normalized.
- `guesses`: `{ tiles: string[], states: TileState[] }[]`.
- `status`: `"playing" | "won" | "lost"`.

Main functions:

- `newGame(puzzle, answer)`.
- `submitGuess(state, word, isWord)` returns `{ ok: true, state }` or `{ ok: false, error }`. Errors are checked in this order: `game-over`, `too-short`, `too-long`, `bad-letters`, `not-a-word`. `GUESS_ERROR_TEXT` has the message for each.
- `scoreGuess(guess, answer)` gives the tile states. It throws if the lengths differ.
- `wordChecker(spaceSeparated)` builds the `isWord` lookup from the big guess list.

Daily pick (`packages/word-puzzle/src/daily.ts`):

- `kathmanduDate(now)` gives the calendar date in `Asia/Kathmandu` as `YYYY-MM-DD`.
- `puzzleNumber(date)` is 1 on `FIRST_DAY` (2026-12-19) and counts up by one a day. It is never below 1.
- The answers are put in a fixed order by a seeded shuffle (mulberry32, seed `20261219`), so days don't run alphabetically and every browser gets the same order.
- `answerFor(puzzle)` walks that order and starts again after the list runs out.
- `todaysPuzzle(now)` returns `{ date, number, answer }`.
- There is no server randomness. The answer is decided by the date in the browser.

Keyboard (`packages/word-puzzle/src/keyboard.ts`):

- `VOWEL_KEYS` (independent vowels), `SIGN_KEYS` (vowel signs, ं ँ ः and the halant) and `CONSONANT_ROWS` (consonants in the usual order, plus क्ष, त्र, ज्ञ).
- `appendInput` adds a key and returns null when it would not make sense: a vowel sign with nothing to sit on, two vowel signs on one akshara, or a fourth akshara.
- `fitInput` keeps as much typed text (for example from a phone keyboard) as fits.
- `backspace` removes one code point, so "कि" becomes "क".
- `canAdd` and `signPreview` let the vowel-sign keys show the letter being typed (after क the ि key reads कि) and grey out when they can't go there.
- `keyStates` colours keys that were typed. Keys use only green, yellow and grey. A consonant in an orange tile is shown green, because the consonant was right.

Stats (`packages/word-puzzle/src/stats.ts`):

- `Stats`: `played`, `won`, `currentStreak`, `maxStreak`, `distribution` (wins by number of guesses), `lastPuzzle`, `lastWonPuzzle`.
- `recordGame` counts each puzzle once. A win continues the streak only if the last win was the day before; a loss sets it to 0.
- `currentStreak(stats, todayPuzzle)` shows 0 once a day has been missed.
- `parseStats` reads saved JSON and fills in anything missing.

Share (`packages/word-puzzle/src/share.ts`): `shareText` gives `Akshar #<n> <score>/6` (`X` for a loss), one row of 🟩 🟨 🟧 ⬜ per guess, and an optional link. No letters.

Edge cases:

- Saved progress is only restored if its puzzle number and answer both match today's.
- Until the guess list has loaded, pressing Enter shows "Still loading the word list…".
- The daily order is a shuffle of the whole answer list. Adding or removing an answer changes the shuffle, so it would change which word falls on every day, past and future. The comment in `answers.ts` says to add words only at the end of the array, but the code has no guard against the order changing.

## Word lists and licence

Both lists live in `packages/word-puzzle/data/`, apart from the code, with the full licence text (`LICENSE-LGPL-2.1.txt`) and a README of the source and changes.

- `answers.ts`: 377 common, family-friendly words of 3 aksharas, chosen by hand from the dictionary's headwords and spelled as the dictionary spells them. A test checks there are at least 365.
- `guesses.ts`: generated, do not edit by hand. Every word in the dictionary plus the forms from one level of its suffix rules (and the न prefix), made by `data/scripts/expand.py`, normalized to NFC, and filtered by `data/scripts/make-guesses.mjs` to exactly 3 aksharas. The answers are added. 100,032 words, stored as one space-separated string. It is imported from `@khelghar/word-puzzle/guesses` so the browser loads it lazily.
- To rebuild: from `packages/word-puzzle`, with `ne_NP.aff` and `ne_NP.dic` downloaded, run `python3 data/scripts/expand.py ne_NP.aff ne_NP.dic > /tmp/expanded.txt`, then `node data/scripts/make-guesses.mjs /tmp/expanded.txt`, then `pnpm test`.

Source, as `data/README.md` states it: the **Nepali SpellChecking Dictionary** (Hunspell `ne_NP`, release 1.1, 2006-10-17), compiled by **Madan Puraskar Pustakalaya**, Patan Dhoka, Lalitpur, Nepal, released under the **GNU Lesser General Public License, version 2.1**. Downloaded from the LibreOffice dictionaries repository (https://github.com/LibreOffice/dictionaries/tree/master/ne_NP) on 2026-12-19. Original contributors: Amar Gurung, Bal Krishna Bal, Basanta Karki, Basanta Shrestha, Ishwor Sharma, Laxmi Prasad Khatiwada, Paras Pradhan, Prajol Shrestha, Subir Pradhanang. Supported by NUCES (Pakistan) and the PAN programme of IDRC (Canada). Because these files are a modified copy of an LGPL work, they stay under the LGPL 2.1.

The credit entry on `/credits` (id `akshar` in `apps/web/src/lib/credits.ts`):

- Name: "Nepali SpellChecking Dictionary (Hunspell ne_NP 1.1)"
- By: "Madan Puraskar Pustakalaya, Patan Dhoka, Lalitpur: Amar Gurung, Bal Krishna Bal, Basanta Karki, Basanta Shrestha, Ishwor Sharma, Laxmi Prasad Khatiwada, Paras Pradhan, Prajol Shrestha, Subir Pradhanang"
- Used in: "Akshar (answer words and the list of accepted guesses)"
- License: "GNU LGPL 2.1" (links to https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html)
- Note: "We kept the dictionary's 3-akshara words and suffix forms and hand-picked the answers from its headwords. Our modified lists stay under the LGPL 2.1 and are kept separate in packages/word-puzzle/data, with the license text and a note of the changes."

On the game page, under the board: "Word list from the Nepali spell-check dictionary by Madan Puraskar Pustakalaya (LGPL 2.1)." with a link to `/credits#akshar`. The How to play box says the words come from the Nepali spell-check dictionary compiled by Madan Puraskar Pustakalaya, used under the GNU LGPL 2.1. Keep both credits as long as these lists are used.

## Bots and AI

None. It is a solo puzzle.

## Online play

Not online yet. There is no server room. The answer is worked out in the browser from the date, and progress is saved in `localStorage`:

- `khelghar-akshar-game`: today's guesses.
- `khelghar-akshar-stats`: stats with streaks.

## Code map

- `packages/word-puzzle/src/akshara.ts`: splitting text into aksharas, normalizing, well-formed check, `baseOf`.
- `packages/word-puzzle/src/score.ts`: tile states for a guess.
- `packages/word-puzzle/src/game.ts`: game state, guess checking, error messages, `wordChecker`.
- `packages/word-puzzle/src/daily.ts`: Kathmandu date, puzzle number, daily answer.
- `packages/word-puzzle/src/keyboard.ts`: key layout, typing rules, key colours.
- `packages/word-puzzle/src/stats.ts`: stats and streaks.
- `packages/word-puzzle/src/share.ts`: share text and the game name.
- `packages/word-puzzle/src/index.ts`: package exports (the guess list is exported separately).
- `packages/word-puzzle/data/answers.ts`: the answer words (LGPL 2.1).
- `packages/word-puzzle/data/guesses.ts`: the generated guess list (LGPL 2.1).
- `packages/word-puzzle/data/README.md` and `LICENSE-LGPL-2.1.txt`: source, changes and licence.
- `packages/word-puzzle/data/scripts/expand.py` and `make-guesses.mjs`: build the guess list.
- `apps/web/src/app/akshar/page.tsx`: the page and the credit line.
- `apps/web/src/app/akshar/akshar-game.tsx`: board, keyboard, saving, stats, share, countdown, How to play, sounds.
- `apps/web/src/app/credits/page.tsx`: the Credits and licenses page, which renders `apps/web/src/lib/credits.ts`.

## Tests

`packages/word-puzzle/src/akshara.test.ts`:

- `splitAksharas`: drops spaces and Latin letters; treats joiners the same (eyelash ra); treats precomposed and decomposed nukta letters the same.
- `isWellFormed`, `baseOf` (strips vowel signs and nasal marks, groups long and short vowels, keeps conjuncts apart), `cleanInput`.

`packages/word-puzzle/src/score.test.ts`:

- All correct; present; base for another matra and for a nasal mark; a conjunct does not match its first consonant; present beats base; repeats light up only as often as the answer has them; a used-up copy falls back to base; vowels of one family are base; different lengths throw.

`packages/word-puzzle/src/game.test.ts`:

- Word lists: every answer has 3 well-formed aksharas, is normalized and is a valid guess; no duplicate answers and at least 365; every guess word has 3 aksharas.
- Daily pick: uses the Kathmandu date (UTC+5:45); numbers puzzles from the first day; same word for everyone on a day and a different one the next; every answer before repeating.
- A game: winning; short, long and unknown words rejected; losing after six wrong guesses.
- Share text shows squares and no letters.
- Keyboard input: building aksharas; refusing misplaced or extra vowel signs; backspace; fitting phone input; sign preview; key colours.
- Stats: wins, streaks, and each puzzle counted once.

## Open questions and next steps

- Move stats and progress from the browser to the account (`stats.ts`, README).
