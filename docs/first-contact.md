# First Contact

> Status: Prototype · Route: `/first-contact` · Rules package: `packages/first-contact` · Server room: none

## Overview

A visitor docks at a remote station, speaking a language nobody knows. You try things on the four
objects between you, and it says what you did in its own words. From that you work out its language,
do what it asks, and end up answering it. The language is new for every seed, so there is nothing to
look up. A visit takes about five minutes.

The owner asked for a game unlike the rest of the site, so it has no Nepali theme. It uses no AI:
the game knows exactly what every sentence means.

## Rules

- The language has eight words: give, open, light up, red, blue, crate, jar, not. The player is told
  this list, but not which word is which.
- Word order is part of the language: verb before or after the thing, colour before or after the
  noun, "not" first or last. That makes eight grammars.
- **Experiments:** do anything to anything and the visitor names it. You get 6 for the whole visit
  and can use them in the middle of a task too. Repeating something you've already seen named is free.
- You start with 5 trust. A mistake costs 1. At 0 the visitor leaves and you can try again.
- The game never says whether a notebook guess is right.

A visit has five exchanges and 15 steps:

| Exchange   | Steps | What happens                                                                                             |
| ---------- | ----- | -------------------------------------------------------------------------------------------------------- |
| Experiment | 1 + 1 | It says one thing and does it. Then it's your turn: do things and hear its words for them.               |
| It asks    | 3     | It asks, you do it. You act on the things themselves, through the station arm.                           |
| A new word | 2 + 3 | It refuses two things, with a new word. Then the arm starts by itself: does the visitor want it stopped? |
| Orders     | 2     | Three sentences at once, one of them a "don't". Do the two it wants, in any order.                       |
| Answer     | 3     | Put a sentence together in its words. If you say something else, it does that instead.                   |

The arm takes 25 seconds to come down (`ARM_SECONDS`), and lands if nobody stops it. The clock waits
while you write in the notebook or set up an experiment. With reduced motion, or without 3D, there
is no clock.

## Fairness

The player chooses the experiments, so the game can't know what they have seen. `isFair`
(`signal.ts`) checks that every task can be worked out by a player who experiments well:
`goodSamples` changes one thing at a time, and those four settle every word but "not". Six are
allowed, so there is room for two poor ones. `makeSignal` throws away visits that fail. `candidates`
(`solver.ts`) decides what a word could still mean only from which words were heard when, never from
word order. A test compares it with trying every possible dictionary.

## Code

- `language.ts` words, grammar, `say`, `understand` · `signal.ts` the visit · `solver.ts` fairness ·
  `game.ts` state and moves · `glyphs.ts` how words are drawn · `daily.ts` the date in Nepal.
- `apps/web/src/app/first-contact/`: `first-contact-game.tsx` (screen), `bay.tsx` (the 3D view with
  its buttons), `bay-view.ts` (Three.js: lights, poses, animation; knows no rules), `words.ts`
  (English text), `progress.ts` (saves on this device).
- `sounds.ts` plays the visitor's voice. The seed picks one of two: `elder`, a throat singer bent
  into new words over a deeper self, or `crystal`, a made-up language spoken by ringing glass. It
  also makes each visitor a little higher or lower. Each of the eight words is its own utterance.
  The word being said lights up, and so does its eye. Both voices are made by
  `apps/web/scripts/art/first-contact-voice.py`; the singer's CC0 recording is in `credits.ts`.
- The bay keeps its own dark palette in every theme. Everything around it uses theme tokens.
- Red things carry a slash and blue things a ring, and each has a label, so colour is never the only
  clue. Things light up in their own colour for the same reason.
- The labels and actions are real buttons over the canvas, so the game works with a keyboard, and
  still works as text and buttons where WebGL isn't available.

## 3D models

- `apps/web/scripts/art/first-contact-models.sh` makes everything in `public/models/first-contact/`:
  `first-contact-models.py` models it in Blender (no imported assets, so nothing to credit), bakes
  soft shadows into vertex colours, then gltfpack compresses it. About 650 KB in all, no textures.
- `bay` the room, `things` crate and jar, `arm` the station arm, `elder` and `crystal` the two
  visitors, one per voice. The seed also picks a visitor's colours and build.
- The game finds parts by object name and colours them by material name, so keep both.
- Both visitors have the same parts (body, head, eye, upper, fore, hand), so one set of poses moves
  either. Arms are two bones solved in `moveLimb`.
- The thumbnail is rendered from the same models by `first-contact-thumb.py`.

## Not built yet

- Whether decoding is fun is still to be tested with real players. That decides what comes next.
- Ideas if it is: more words and a second species, a two-player mode (one sees the words, the other
  sees the visitor), saving on the account, streaks.
