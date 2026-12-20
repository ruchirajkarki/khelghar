# Dandi Biyo

> Status: Playable · Route: `/dandi-biyo` · Rules package: `packages/dandi-biyo` · Server room: `apps/game-server/src/rooms/dandi-biyo`

## Overview

Dandi biyo is the village stick-and-peg game of Nepal (gilli-danda in India). The biyo is a short peg pointed at both ends; the dandi is a stick about 2 feet long; the dulo is a small hole in the ground. You flick the biyo out of the dulo, the other players try to catch it or throw it back at the hole, then you pop it up and whack it as far as you can. Timing is everything: every swing is a timing meter.

Ways to play (shared lobby):

- **Play solo** (runs in the browser, no server): _Just me_ is distance practice with no fielders; _vs 1 bot_ or _vs 3 bots_ is a full match.
- **Play with friends**: one friend makes a room and shares the 4-letter code or a `/dandi-biyo?room=CODE` link. 2 to 4 players; the host can add bots or start with bots.
- **Quick play**: matched with strangers; bots fill empty seats after the lobby's wait.

## Rules we based it on

Rules differ from village to village; we follow the common shape:

- Wikipedia, "Dandi biyo": biyo about 6 in, dandi about 2 ft, a hole about 4 in deep with the biyo laid across it; a caught biyo ends the turn; a fielder throws the biyo back at the hole and if it lands in the hole the batter is out; the batter hits the airborne biyo as many times as possible and the score is the number of hits times the distance in dandi lengths. https://en.wikipedia.org/wiki/Dandi_biyo
- Nepali Times, "Sticks and stones": flick from a groove, tap the edge so the biyo leaps up, then strike; caught, or the biyo hitting the batter's dandi, is out; rules are loose and players set their own. https://nepalitimes.com/sticks-and-stones

That last point is why the host can change the house rules.

## Requirements

Built:

- Turns (innings): each player bats in seat order; the others field. 1, 3 or 5 turns each (default 3).
- A timing meter for every swing (flick, throw, guard, pop, each hit). Tap or press space. Later hits in the air have faster meters.
- Fielders pick one of 9 spots (left / middle / right × near / middle / deep). The batter does not see where they stand until the shot is played.
- Catch out, throw back at the dulo, guard swing, up to 3 hits in the air, distance × hits scoring.
- House rules the host sets before the game (see below). Solo games remember the last rules used on this device.
- Bots bat, field (they like the middle of the field, a bit deep), throw and guard through the same meters as people, with a steady but imperfect hand.
- Someone who leaves mid-game is played by a bot; a late friend takes over a bot's seat.
- Time limits online: 25 s to flick or strike, 25 s to pick a spot, 15 s for the throw and guard. A missed tap counts as a miss; a fielder who doesn't pick gets a random spot. Solo has no time limits.
- Solo record (longest shot, best game score) saved in localStorage.
- Field drawn in PixiJS: a fan-shaped village field with the dulo at the bottom, hills, a house, a haystack, trees, distance marks every 5 dandi lengths. Colours come from the site theme via `look.ts`, blended with earth tones. No `games.dandiBiyo` theme key yet.
- Generated sounds (no audio files): flick, pop, whack, landing, catch, out.
- Voice chat in online rooms (shared lobby).
- A finished online game calls `onGameFinished` (for the later coins/XP system).

Not built yet: coins/rank, saving records to the account, screenshots, a check on a real phone.

## House rules

| Option                                               | Choices                        | Default         |
| ---------------------------------------------------- | ------------------------------ | --------------- |
| Turns each (`innings`)                               | 1, 3, 5                        | 3               |
| Hits in the air (`maxHits`)                          | 1, 2, 3                        | 3               |
| Scoring (`scoring`)                                  | distance × hits, distance only | distance × hits |
| Catch out (`catchOut`)                               | on, off                        | on              |
| Throw back at the dulo (`throwBack`)                 | on, off                        | on              |
| Out at the dulo loses all points (`holeOutLosesAll`) | on, off                        | off             |

Solo distance practice (no bots) always plays with catch out and throw back off, since nobody is fielding.

## Game logic

All rules are pure functions in `packages/dandi-biyo/src/rules.ts`; the table (turns, bots, timers) is `table.ts`. Distances are in dandi lengths (1 dandi ≈ 0.6 m).

**Timing meter.** A needle sweeps 0 → 1 → 0 over the meter's period (`METER_PERIOD`: flick 1500 ms, throw 1300, guard 900, pop 1100, hits 950 / 800 / 650). Accuracy is `1 − 2·|pos − 0.5|`. Grades: perfect ≥ 0.9, good ≥ 0.7, weak (ok) ≥ 0.45, else miss. The browser sends only _when_ you tapped (ms since that meter started); the table works out the accuracy, so every device judges the same way.

**1. Flick.** The batter picks a direction (left, straight, right) and taps. Distance `1.5 + 16.5·acc^1.6` (±0.6), so a clean flick goes about 17 dandi. A shaky flick (acc < 0.7) can drift to the next lane. The landing spot is lane × depth (near < 7, middle < 14, deep beyond). Each fielder standing there tries to catch: 20% perfect, 40% good, 60% weak, 80% miss (a clean flick is a low fast drive). A catch ends the turn with 0.

**2. Throw back** (if on and someone is fielding). The fielder nearest the landing spot throws at the dulo; the batter may swing at it (guard). The throw lands `(1 − acc)·7 + 0.04·distance` dandi from the hole, times a random 0.6 to 1.4. A guard that connects knocks it on by `2 + 5·acc`. Landing within 1 dandi of the dulo with no guard is out (0 this turn, or 0 total with the hard rule). Otherwise the biyo lies where it ended up.

**3. Strike.** The batter picks a direction, taps to pop the biyo up, then taps once per hit in the air. A missed pop allows no hits; a weak pop only one. Each hit adds `3 + 15·acc^1.5`, times 1, 0.65 and 0.45 for hits 1, 2 and 3; a missed hit ends the run. If the last hit comes down on a fielder, they may catch it (10 / 25 / 40 / 55%).

**4. Score.** `round(distance from the dulo) × hits in the air` (at least ×1), or the distance alone. Most points after everyone's last turn wins; ties share the win.

Balance check (200 games of 4 bots): about 50 points a turn, about 1 turn in 4 ends caught or out at the dulo, longest shots around 45 dandi.

## Online play

- Room name `dandi-biyo`, registered with `lobbyRoom()` (shared lobby: solo / private / quick play, voice chat, reports).
- The server runs the `DandiTable` and decides all randomness (drift, catches, throws) with its own random source.
- Where fielders stand is hidden from the batter while the batter chooses a shot (`viewFor`).
- Basic anti-cheat: a tap time can't claim more time than has passed since the meter opened (plus 2.5 s slack for the network). Impossible taps count as misses. Strike hits are checked cumulatively.
- `DANDI_SPEED=20` speeds up all timers (tests).

## Code map

- `packages/dandi-biyo/src/rules.ts`: meter, distances, fielding, catches, throw back, scoring, house rules.
- `packages/dandi-biyo/src/table.ts`: `DandiTable` (seats, host, turns, timers, bots, views).
- `packages/dandi-biyo/src/bots.ts`: bot names, taps, spots.
- `packages/dandi-biyo/src/protocol.ts`: messages and views shared with the browser.
- `apps/game-server/src/rooms/dandi-biyo/room.ts`: Colyseus room plus the shared lobby.
- `apps/web/src/app/dandi-biyo/`: page, game screens (`dandi-biyo-game.tsx`), timing meter (`meter.tsx`), PixiJS field (`field-view.ts`), colours (`look.ts`), table hook (`use-dandi-table.ts`).

## Tests

- `packages/dandi-biyo`: meter maths, distances, scoring, house rules, solo practice, catches, throw-back outs, the hard rule, host-only settings, bots finishing a game, someone leaving mid-game.
- `apps/game-server/src/rooms/dandi-biyo/room.test.ts`: private room by code with a friend, hidden fielders, timeouts to the end; quick play filling with bots.
