# Chungi

> Status: Playable · Route: `/chungi` · Rules package: `packages/chungi` · Server room: none

## Overview

Chungi is the ball Nepali kids make from a bundle of rubber bands and keep in the air with their feet. In this game you keep the chungi up with well-timed kicks. Every kick makes the next one come a little sooner, so the rhythm speeds up until you miss. Tricks (a knee juggle and a heel kick behind the back) score more but need sharper timing, and now and then the game calls a trick for big points.

It runs fully in the browser; there is no game server. Solo for high scores, or friends take turns on one phone or computer. The site lists it under the `arcade`, `solo` and `friends` tags (`packages/platform/src/games.ts`).

## Requirements

Built:

- A pure, time-based rules engine (`packages/chungi`): the same taps at the same times always give the same run, so runs can be replayed and tested.
- Three kicks: Kick (inside foot), Knee and Heel, each with its own timing window, flight time and points.
- Speed-up: each kick shortens the next flight, down to a floor.
- Called tricks: after the first few kicks, the game calls Knee or Heel every 4 to 7 kicks (seeded, so the same seed gives the same calls).
- One swing per contact: a tap outside the window is a whiff and the ball drops, so mashing never works. Taps in the first 150 ms after a kick are ignored, so a double tap is forgiven.
- Drift: off-centre kicks push the ball sideways; perfect kicks pull it back; too much drift and it's gone.
- Perfect streak multiplier, x1 to x4.
- Solo: best score and most kicks saved in the browser (`khelghar:chungi:best`).
- Take turns: 2 to 6 players on one device, 1 to 3 turns each, names remembered (`khelghar:chungi:names`), running scoreboard, "score to beat", final standings with shared first place on a full tie.
- PixiJS courtyard scene (brick wall, carved window, stone paving, the kid, the rubber-band ball), colours from the current theme via `look.ts`.
- Generated sounds only (`sounds.ts`, played with `playSound`); no audio files.
- Phone: tap the picture to kick, or the three big buttons. Desktop: keys or click.

Planned / not built yet:

- Online turns or a live race by room code (would need a room in `apps/game-server/src/rooms/chungi`).
- A `games.chungi` key in the theme system (the scene derives its colours in `look.ts` for now).
- Saving bests to an account; coins and XP hooks.

## Rules

- The run opens with a toss. The ball comes down to foot height 1.2 s later.
- Kick when the ball reaches your foot. Timing windows (half-widths around the ideal moment):

  | Kick | Good    | Perfect | Next flight     | Points |
  | ---- | ------- | ------- | --------------- | ------ |
  | Kick | ±110 ms | ±45 ms  | 1x              | 10     |
  | Knee | ±95 ms  | ±40 ms  | 0.75x (quicker) | 20     |
  | Heel | ±80 ms  | ±32 ms  | 1.2x (higher)   | 35     |

- A perfect kick adds 5 points. Points are then multiplied by the perfect-streak multiplier: x2 from 5 perfects in a row, x3 from 15, x4 from 30. Any non-perfect kick or whiff resets the streak.
- Called trick: land the called kick on the very next contact for 3x its points. A call lasts one contact; a plain kick still keeps the ball up.
- One swing per contact. A tap outside the kick's window (too early, or a trick tapped outside its tighter window) is a whiff: that contact is lost and the run ends when the ball drops (`whiffed`). Taps in the first 150 ms after a kick are ignored, so a double tap doesn't count as a swing.
- The ball drops if nobody kicks by 110 ms after contact.
- Off-centre (good) kicks drift the ball one step left (early) or right (late); a perfect kick moves it one step back to the middle. At 4 steps it's out of reach and the run ends.
- Take turns: each player gets the chosen number of turns, in order. Highest total wins; ties go to the best single run, then most kicks in one run; a full tie shares the place.

## Game logic

- `ChungiRun` (`run.ts`) holds `launchAt` and `contactAt` (ms since the run started). The plain flight after `n` kicks is `max(460, 1000 x 0.988^n)` ms, times the kick's `flightScale`.
- `kick(t, kind)` returns events: `kick` (grade, offset, points, called, multiplier), `whiff`, `call` and `end` (`dropped`, `whiffed` or `away`). `update(t)` ends the run once the ball has passed the foot; the page calls it every frame.
- `heightAt(t)` gives the ball's height above the foot, a real parabola with g = 9.8 m/s², so the ball is at foot height exactly at launch and contact. It goes below zero after contact (falling); the view clamps it at the ground.
- Called tricks come from a seeded `mulberry32` RNG (`rng.ts`); the first call comes after 5 to 7 kicks.
- `TurnGame` (`turns.ts`) records each run's `RunResult` per player, moves the turn, and ranks with `standings()` / `winners()`.
- The page times taps with `performance.now()` from pointer-down and key-down, not click, to keep latency low.

## Bots and AI

None. Solo is a score attack, so it plays alone without bots.

## Online play

None yet. Take turns is pass-and-play on one device.

## Code map

- `packages/chungi/src/run.ts`: kick specs, timings, `ChungiRun`, flight and height, scoring.
- `packages/chungi/src/turns.ts`: `TurnGame` for friends taking turns, name cleaning, standings.
- `packages/chungi/src/rng.ts`: seeded RNG.
- `packages/chungi/src/index.ts`: re-exports.
- `apps/web/src/app/chungi/page.tsx`: the `/chungi` page.
- `apps/web/src/app/chungi/chungi-game.tsx`: modes, run loop, input (tap, buttons, keys), HUD, results, best score, turns screens.
- `apps/web/src/app/chungi/courtyard-view.ts`: PixiJS scene: courtyard, the kid with kick poses, the ball, popups.
- `apps/web/src/app/chungi/look.ts`: scene colours per theme.
- `apps/web/src/app/chungi/sounds.ts`: synth recipes for kicks, whiff, calls, drop and new best.

## Tests

Run with `pnpm --filter @khelghar/chungi test`.

`packages/chungi/src/run.test.ts`:

- The toss, the speed-up and the flight floor.
- Knee flights are shorter and heel flights longer than a plain kick.
- The ball is at foot height at launch and contact and highest halfway.
- Perfect and good grading; dropping when nobody kicks.
- Early taps whiff and the ball drops; tapping every 50 ms never keeps it up; a double tap right after a kick is forgiven.
- Trick windows are tighter than a plain kick.
- The multiplier steps and resets.
- Drift builds on sloppy kicks, comes back on perfects, and ends the run at 4.
- Called tricks pay 3x and are the same for the same seed.
- A 200-kick perfect run reaches the shortest flight and keeps going.

`packages/chungi/src/turns.test.ts`:

- Turn order across rounds; no recording after the end.
- Ranking by total, best run, most kicks, with shared ranks.
- Player count limits and name cleaning; score to beat.

## Open questions and next steps

- Online: friends taking turns from their own phones, or a live "who keeps it up longest" race.
- Difficulty tuning after real play: the windows and the 0.988 speed-up are first guesses.
- More tricks (a double tap, a shoulder catch) and a daily challenge.
