# First Contact

> Status: Prototype · Route: `/first-contact` · Rules package: `packages/first-contact` · Server room: none

## Overview

A visitor docks at a remote station, speaking a language nobody knows. You watch what it does as it
speaks, write down what you think each word means, and end up answering it in its own words. The
language is new for every seed, so there is nothing to look up. A visit takes about five minutes.

The owner asked for a game unlike the rest of the site, so it has no Nepali theme. It uses no AI:
the game knows exactly what every sentence means.

## Rules

- The language has eight words: give, open, light up, red, blue, crate, jar, not. The player is told
  this list, but not which word is which.
- Word order is part of the language: verb before or after the thing, colour before or after the
  noun, "not" first or last. That makes eight grammars.
- You start with 5 trust. A mistake costs 1. At 0 the visitor leaves and you can try again.
- The game never says whether a notebook guess is right.

A visit has five exchanges and 17 steps:

| Exchange   | Steps | What happens                                                                                           |
| ---------- | ----- | ------------------------------------------------------------------------------------------------------ |
| Listen     | 4     | It says something, then does it. These use every word except "not".                                    |
| It asks    | 3     | It asks, you do it. All are sentences you haven't seen.                                                |
| A new word | 2 + 3 | It refuses two things, with a new word. Then the station arm is about to act: does the visitor object? |
| Read       | 2     | Two sentences at once. Say both back in English.                                                       |
| Answer     | 3     | Put a sentence together in its words. If you say something else, it does that instead.                 |

## Fairness

`isFair` (`signal.ts`) checks that every task can be worked out from what was shown before it.
`makeSignal` throws away visits that fail. `candidates` (`solver.ts`) decides what a word could still
mean only from which words were heard when, never from word order, so a player who hasn't guessed the
grammar can still get there. A test compares it with trying every possible dictionary.

## Code

- `language.ts` words, grammar, `say`, `understand` · `signal.ts` the visit · `solver.ts` fairness ·
  `game.ts` state and moves · `glyphs.ts` how words are drawn · `daily.ts` the date in Nepal.
- `apps/web/src/app/first-contact/`: `first-contact-game.tsx` (screen), `scene.tsx` (the bay, SVG),
  `words.ts` (English text), `progress.ts` (saves on this device).
- `sounds.ts` plays the visitor's voice. The seed picks one of two: `elder`, a throat singer bent
  into new words over a deeper self, or `crystal`, a made-up language spoken by ringing glass. It
  also makes each visitor a little higher or lower. Each of the eight words is its own utterance.
  The word being said lights up, and so does its eye. Both voices are made by
  `apps/web/scripts/art/first-contact-voice.py`; the singer's CC0 recording is in `credits.ts`.
- The scene keeps its own dark palette in every theme. Everything around it uses theme tokens.
- Red things carry a slash and blue things a ring, and each has a label, so colour is never the only clue.

## Not built yet

- Whether decoding is fun is still to be tested with real players. That decides what comes next.
- Ideas if it is: more words and a second species, a two-player mode (one sees the words, the other
  sees the visitor), saving on the account, streaks.
