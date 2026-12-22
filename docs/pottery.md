# Mato (pottery wheel)

> Status: Playable · Route: `/pottery` · Rules package: `packages/pottery` · Server room: none

## Overview

Mato is a solo pottery game set in Bhaktapur. The firing step copies the way Bhaktapur's potters
fire pots in the open, under straw and ash (comment in `packages/pottery/src/kiln.ts`).
You shape a lump of clay on a spinning wheel to match a customer's order, fire it in an open straw
fire, and paint bands on it. Each pot gets a score and 0 to 3 stars.

There is a path of levels that teach one thing at a time, and a daily order that is the same for
everyone on the same Nepal date, with share text.

It has a page at `/pottery` and is listed in `packages/platform/src/games.ts` with the tags solo, daily
and puzzle. There is no server: progress is saved in the browser.

## Requirements

Built (in `packages/pottery`):

- Seven pot forms (side profiles) with Nepali names and a difficulty from 1 to 5.
- Clay on a wheel that the player shapes with a finger (press in, pull out, raise, lower).
- Shape scoring against the order's outline.
- An open straw firing: fan the fire to keep the heat in a good band.
- Painted bands on the rim, shoulder and belly, scored against the order.
- A total score and star rating.
- 13 hand-made levels, then generated levels that never run out.
- A daily order keyed to the Kathmandu date, a daily number and share text.
- Seeded random so the same seed gives the same order on every device.

Built (in `apps/web/src/app/pottery`):

- The page: a menu with today's order and the level grid, then shape, fire, paint and result.
- A PixiJS scene: brick wall with carved windows, pots drying, the wheel, the clay with round
  shading and turning specks, the dotted order outline, the straw mound with flames, ash and smoke,
  a heat gauge, and painted bands that turn with the wheel.
- Touch and mouse input; Space or F also fans the fire. Buttons for every band, so painting works
  without tapping the pot.
- Wheel hum, wet-clay hiss and fire crackle (Web Audio, no files).
- Progress in localStorage (`khelghar:mato:progress`): best stars per level, best total per daily.

Planned / not built yet:

- Saving progress on the account, coins and XP.

## Rules

1. **Order.** A customer asks for a form (for example a Ghaito water pot), maybe a little taller or
   wider than standard, and maybe painted bands.
2. **Shape.** Clay starts as a squat lump. Touch it while the wheel spins. A finger inside the wall
   pushes it in quickly; a finger outside pulls it out more slowly. You can also pull the clay up
   taller or press it down shorter; the clay keeps its volume, so taller means thinner.
3. **Fire.** The firing lasts 9 seconds. Fan to raise the heat; stop and it cools. Wind pushes it up
   and down. Keep the heat in the good band. The first 2 seconds are warm-up and don't count.
   Too hot for more than 1.4 seconds scorches the pot.
4. **Paint.** Up to three bands: rim, shoulder and belly. Each band has a pattern (line, dots, wave,
   zigzag) and a colour (white, black, red).
5. **Score.** Total = 70% shape + 15% firing + 15% paint. Stars: 88+ is 3 stars, 72+ is 2, 50+ is 1.

Pot forms (`SHAPES` in `packages/pottery/src/shapes.ts`):

| Form   | Nepali | What it is                                       | Height | Difficulty |
| ------ | ------ | ------------------------------------------------ | ------ | ---------- |
| Katora | कटोरा  | A small open bowl                                | 0.55   | 1          |
| Gamala | गमला   | A flower pot with a thick rim                    | 1.05   | 2          |
| Diyo   | दियो   | A small oil lamp, shallow and wide               | 0.34   | 2          |
| Matka  | मटका   | A big round pot that keeps water cool            | 1.3    | 3          |
| Ghaito | घैंटो    | A water pot with a round belly and a narrow neck | 1.5    | 4          |
| Kalash | कलश    | A puja pot with a wide flared mouth              | 1.35   | 4          |
| Surahi | सुराही  | A tall water jug with a long thin neck           | 1.8    | 5          |

Firing labels: **perfect** (85+), **good** (55+), **underfired** (below 55), **scorched** (too hot
too long, with 25 points taken off).

Paint score per zone: not asked for and left plain = full marks; not asked for but painted = half;
asked for but plain = 0; exact match = full; right pattern, wrong colour = 0.6; right colour, wrong
pattern = 0.4. The three zones are averaged.

## Game logic

**Units.** Radius 1 is the widest a pot can be. Radius stays between `MIN_R` 0.1 and `MAX_R` 1.
Height stays between `MIN_H` 0.3 and `MAX_H` 2.

**Forms.** Each `ShapeDef` has a height and control points `[height fraction, radius]`. `curveAt`
joins them with a Catmull-Rom curve, clamped to stay within 0.06 of its neighbouring points (no wild
overshoot). `shapeProfile(id, heightScale, radiusScale)` returns a `Profile`
(`{ height, radiusAt(y) }`) for scoring and drawing.

**Clay** (`packages/pottery/src/clay.ts`). `Clay` is `{ height, radii }`, with `RINGS` (48) radii
from the foot to the rim.

- `newClay()`: height 0.9, radius 0.52, slightly rounded at the top edge.
- `shapeClay(clay, { y, r, dt, speed })`: moves rings near the finger toward radius `r`. The brush
  is a Gaussian of size `brushFor(clay)`: `BRUSH` (0.085), or 11% of the height on short pots so a
  diyo can still get its slope. A finger position that is not a number is ignored. The rate is `PRESS_RATE` (7) when pressing in and
  `PULL_RATE` (3.2) when pulling out, scaled by wheel speed (0 to 1, default 1). Light smoothing
  keeps the wall a curve. It does nothing if the wheel is stopped, `dt` is 0, or the finger is more
  than two brush widths above or below the clay.
- `setClayHeight(clay, h)`: changes height and scales every radius by `sqrt(old / new)` so the
  volume stays the same (within the radius limits).
- `clayRadiusAt`, `ringY`, `clayProfile`, `clayVolume` are helpers.

**Shape score** (`packages/pottery/src/score.ts`). `outlineError` samples 72 heights up the taller
of the two outlines and averages the radius gap. Where one pot is taller, the other counts as
radius 0. `shapeScore = round(100 × clamp(1 − (error − TOLERANCE) / ZERO_SPAN))` with `TOLERANCE` 0.02
(fingers on a wheel are never exact) and `ZERO_SPAN` 0.22. `totalScore` and `starsFor` give
the final result.

**Firing** (`packages/pottery/src/kiln.ts`). `KILN`: duration 9 s, warm-up 2 s, band 0.56–0.80,
start heat 0.12, rise 0.3/s when fanning, fall 0.17/s when not, scorch after 1.4 s too hot.

- `newKiln(phase)` starts a firing. `phase` fixes the wind so it is the same for the same value.
- `gust(k) = 0.07 sin(1.9t + phase) + 0.05 sin(0.7t + 2.3 phase)` is added to the heat change.
- `stepKiln(k, dt, fanning)` advances time, clamps heat to 0–1, and adds seconds to `inBand`,
  `cold` or `hot` after warm-up. It stops at 9 s.
- `kilnResult(k)`: score = `round(100 × min(1, inBand / (7 × 0.85)))`, then the label.

**Paint** (`packages/pottery/src/paint.ts`). `Painting` maps a zone to a `Band`
(`{ pattern, color }`). Zones by height fraction: rim 0.84–0.95, shoulder 0.60–0.72,
belly 0.34–0.46. `paintScore(painting, request)` and `describePainting` (for example
"white dots on the rim and a red zigzag on the belly").

**Orders** (`packages/pottery/src/orders.ts`). `Order`: `key`, `shape`, `heightScale`,
`radiusScale`, `paint`, `customer`, `note`. `orderTarget(order)` gives the outline to match.

- `LEVELS`: 13 hand-made orders. Levels 1–3 are plain katora, gamala and diyo. Paint starts at
  level 4. Harder forms come later, ending with a painted kalash.
- `levelOrder(n)`: hand-made for 1–13. After that, `generateOrder` with minimum difficulty 3 up to
  level 20 and 4 after. Keys look like `level:3`.
- `generateOrder(key, seed, minDifficulty = 2)`: picks a form at or above the difficulty, a height
  scale of 0.92–1.08 and radius scale of 0.94–1.04 (rounded to 0.01), 0 to 2 painted bands, a
  customer (8 made-up local characters such as "The tea shop didi") and a note on why they want it.
- `dailyOrder(dateKey)`: `generateOrder("daily:<date>", "daily:<date>", 2)`.

**Daily** (`packages/pottery/src/daily.ts`). `nepalDateKey(now)` gives the date in Nepal (UTC+5:45,
no daylight saving), so the daily changes at midnight in Kathmandu. `FIRST_DAILY` is 2026-12-19,
which is daily #1. `dailyNumber(dateKey)` never goes below 1. `dailyShareText(dateKey, total,
stars)` gives two lines, for example "Khelghar Mato #1" and "Kalash ★★☆ 87/100". It names only the
pot, not the paint.

**Randomness** (`packages/pottery/src/random.ts`). `hashSeed` (FNV-1a with a final mix) turns a
string into a seed; `seededRandom` is mulberry32.

**Wind per order.** `kilnPhaseFor(order)` turns the order key into the kiln `phase`, so everyone's
daily firing has the same wind.

**Edge cases.** Finger positions are clamped to the radius limits. A stopped kiln ignores further
steps. A plain request with a plain pot scores 100 for paint.

## Bots and AI

None.

## Online play

Not online yet. There is no API route, database table or game-server room. The daily order needs
no server: every device builds the same order from the Nepal date.

## Code map

- `packages/pottery/src/shapes.ts`: pot forms, limits, the curve, `shapeProfile`.
- `packages/pottery/src/clay.ts`: the clay on the wheel and how a finger shapes it.
- `packages/pottery/src/score.ts`: outline error, shape score, total score, stars.
- `packages/pottery/src/kiln.ts`: the straw firing and its result.
- `packages/pottery/src/paint.ts`: zones, patterns, colours, paint score, description.
- `packages/pottery/src/orders.ts`: orders, the level path, generated orders, daily order, share
  text.
- `packages/pottery/src/daily.ts`: Nepal date, daily number, first daily date.
- `packages/pottery/src/random.ts`: seed hashing and seeded random.
- `packages/pottery/src/index.ts`: re-exports.
- `packages/pottery/src/pottery.test.ts`: Vitest tests.
- `apps/web/src/app/pottery/page.tsx`: the route.
- `apps/web/src/app/pottery/pottery-game.tsx`: phases, input, scoring calls, saved progress, the
  order slip and result panel.
- `apps/web/src/app/pottery/wheel-view.ts`: the PixiJS scene; `toClay` and `zoneAt` turn canvas
  points into clay coordinates and paint bands.
- `apps/web/src/app/pottery/look.ts`: colours per theme id and one-shot sounds.
- `apps/web/src/app/pottery/audio.ts`: wheel hum, wet clay and fire noise.

## Tests

`packages/pottery/src/pottery.test.ts`:

- Shapes: every form stays within the wheel limits; the curve passes through its points; a ghaito's
  belly is wider than its neck.
- Clay: the starting lump; pressing narrows only near the finger; pulling is slower than pressing;
  radius limits hold; nothing happens with a stopped wheel or a far finger; raising keeps volume;
  height limits.
- Scoring: a perfect copy scores 99+; the untouched lump scores under 55; a scripted careful potter
  scores 90+ on every form; a shaky one scores less; outline error is symmetric; totals and stars.
- Firing: holding the band is perfect (90+); never fanning is underfired; always fanning scorches;
  the firing ends at 9 s and then stops changing.
- Painting: plain and matching requests score 100; partial matches give the expected numbers;
  descriptions read correctly.
- Orders: levels start hand-made and never run out; generated orders repeat for the same seed and
  stay in range; the daily is the same for a date and differs across a week; the Kathmandu date
  switch; share text.

## Open questions and next steps

- Try it on a real phone: the drawing was checked frame by frame, but not yet in a real browser.
- Save progress on the account once accounts store game data.
- A `games.pottery` theme key if themes should own the colours (today `look.ts` keys them by id).
