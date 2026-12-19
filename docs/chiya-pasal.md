# Chiya Pasal

> Status: In progress · Route: none · Rules package: `packages/chiya` · Server room: none

## Overview

Chiya Pasal is a solo idle tycoon game. You start with a roadside tea cart (thela) and grow it,
stage by stage, into a café. "Chiya pasal" means tea shop in Nepali, and the menu is everyday
Nepali tea-stall food: dudh chiya, biskut, samosa, sel roti and more.

Customers walk up and wait for their order. You tap the stall to pour, and your stoves also brew
on their own. Money buys upgrades, new menu items and the next stage. The shop keeps earning a
little while you are away.

The root README lists it as "Solo tycoon, In progress (rules package)". Only the rules package
exists today. There is no page on the site, no save API and no server room yet. It is not in
`apps/web/src/lib/games.ts`.

All money is play rupees. The code says "never real money".

## Requirements

Built (in `packages/chiya`):

- Four shop stages, seven menu items, four customer types and seven upgrades, as plain data.
- A live shop simulation: customers arrive, wait, get served by taps or stoves, or walk off.
- Buying stages, menu items and upgrades, with checks for stage locks, caps and money.
- Money is never stored. It is always earned minus spent.
- Offline earnings while the player is away, with a cap.
- Save checks for untrusted JSON (`parseProgress`) and a "could this really happen" check
  between two saves (`checkSave`), meant for a server.
- A seeded random generator, so the same seed plays out the same way.
- Theme data for the look and sounds of the stall in every site theme
  (`packages/themes/src/chiya.ts`).

Planned / not built yet:

- The game page and renderer in `apps/web`. None exists yet.
- The save API. The package description says the rules are "shared by the web game and the save
  API", but no API route or database table for it exists yet.
- Where saves live (browser, account, or both) is unknown from the code. `IMPORT_LIMIT` hints that
  a new account may bring progress over "from this browser".

## Rules

- You start at the **Roadside thela** with 0 rupees and only dudh chiya on the menu.
- Customers arrive at random. Each one orders one item from your menu and waits a set time.
- Tap the stall to pour. One tap does a fixed amount of work on the front order and spills over
  to the next one.
- Your stoves brew on their own. The first stove simmers slowly. Each extra stove has a helper.
- When an order is done, the customer pays the item price times their tip.
- If no seat is free when a customer arrives, they are missed. If a waiting customer runs out of
  patience, they leave and are missed.
- Buy the next stage to unlock new items, upgrades, more seats and more stoves.
- While you are away (one minute or more), the stoves keep earning at a reduced rate, up to a cap.

Stages (`STAGES` in `packages/chiya/src/content.ts`):

| Stage | Cost | Customers per second | Max stoves | Seats |
| --- | --- | --- | --- | --- |
| Roadside thela | 0 | 0.22 | 1 | 3 |
| Chiya pasal | 1,500 | 0.36 | 2 | 5 |
| Chiya ghar | 12,000 | 0.55 | 3 | 7 |
| Café | 80,000 | 0.8 | 4 | 10 |

Menu items (`ITEMS`): price, seconds of work, stage needed, unlock cost.

| Item | Price | Prep (s) | Stage | Unlock |
| --- | --- | --- | --- | --- |
| Dudh chiya | 20 | 2 | thela | free, always on the menu |
| Biskut | 10 | 0.8 | thela | 60 |
| Kalo chiya | 15 | 1.4 | thela | 150 |
| Samosa | 30 | 3 | pasal | 900 |
| Sel roti | 40 | 4 | pasal | 2,500 |
| Masala chiya | 45 | 3 | chiya ghar | 9,000 |
| Coffee | 120 | 4.5 | café | 40,000 |

Customers (`CUSTOMERS`): patience in seconds, tip multiplier, and how often they come at each stage.

| Type | Patience | Tip | Weight (thela, pasal, ghar, café) | Likes |
| --- | --- | --- | --- | --- |
| Student | 22 | 1.0 | 5, 4, 3, 3 | kalo chiya, biskut, samosa; not coffee |
| Driver | 13 | 1.1 | 3, 4, 3, 2 | dudh chiya, sel roti; not coffee |
| Office worker | 18 | 1.25 | 1, 2, 4, 4 | masala chiya, coffee; not biskut |
| Trekker | 28 | 1.5 | 0, 0, 1, 3 | coffee, masala chiya, sel roti |

Upgrades (`UPGRADES`). Cost of the next level is `round(base * growth^level)`.

| Upgrade | Effect per level | Base | Growth | Max level | From stage |
| --- | --- | --- | --- | --- | --- |
| Another stove | one more stove (limited by the stage) | 120 | 4 | 3 | thela |
| Bigger kettle | +25% brewing speed (taps and stoves) | 80 | 1.75 | 10 | thela |
| Painted signboard | +15% customers | 200 | 1.9 | 6 | thela |
| Wooden bench | +2 seats | 300 | 2.2 | 4 | pasal |
| FM radio | +20% patience | 600 | 2.4 | 3 | pasal |
| Didi minds the shop | +2 hours of offline earnings | 1,000 | 3 | 3 | pasal |
| Wi-Fi | office workers come twice as often and tip +0.15 | 6,000 | 1 | 1 | chiya ghar |

There is no win screen. The café is the last stage. Nothing in the code ends the game.

## Game logic

**Saved state.** `Progress` (`packages/chiya/src/economy.ts`): `version: 1`, `stage` (0 to 3),
`menu` (item ids), `upgrades` (level per upgrade), `earned`, `served`, `missed`, `startedAt` (ms).
`newProgress(now)` makes a fresh shop. Money is `money(p) = START_MONEY + earned - spent(p)`, where
`spent` adds up every stage, item unlock and upgrade level owned. `START_MONEY` is 0, although its
comment says "so the first upgrade is close".

**Derived numbers** (all in `economy.ts`):

- `stoves = 1 + stove level`, capped by `maxUpgradeLevel` at `min(3, stage max stoves - 1)`.
  So the thela can't buy a stove; the pasal allows 2 stoves in total, and so on.
- `kettleSpeed = 1 + 0.25 * kettle level`.
- `seats = stage seats + 2 * bench level`.
- `arrivalRate = stage arrivals * (1 + 0.15 * sign level)`.
- `patienceBoost = 1 + 0.2 * radio level`.
- `offlineHours = 2 + 2 * didi level`.
- `autoWork = (0.25 + 0.7 * (stoves - 1)) * kettleSpeed` work per second from all stoves.
- `tapWork = 0.7 * kettleSpeed` work per tap.
- `customerWeights`, `orderWeights` (likes, default 1), `tipFor`, `salePrice = round(price * tip)`.
- `averageOrder` and `maxSale` are used by offline earnings and save checks.

**Live shop.** `Shop` (`packages/chiya/src/shop.ts`) holds `progress`, a `queue` of `Customer`s,
`nextId`, `nextArrival`, `seed` and pending `events`. Only `progress` is saved. A fresh queue starts
every visit.

- `openShop(progress, seed)` starts a shop. The first customer comes within one second.
- `step(shop, dt)` runs the clock. The first `stoves` customers in the queue each get
  `autoWork / stoves * dt` work. Every other customer loses patience; at 0 they leave (`missed`).
  Note: in the code this is by queue position, so a customer outside the stove slots keeps losing
  patience even if a tap has partly made their order. The `Customer.patience` comment says it
  "only runs down before their order is started", which is not exactly what the code does.
- Finished orders are paid out by `settle` (adds to `earned` and `served`).
- Arrivals: the gap is `(0.5 + r) / arrivalRate` seconds. If the queue is full, the customer is
  counted as missed and a `full` event fires.
- `tap(shop)` pours `tapWork` into the front order and spills over to the next.
- `withProgress` swaps in new progress after a purchase. `drainEvents` hands events to the
  renderer. Events: `arrive`, `served` (with amount and `byTap`), `left`, `full`.

**Buying.** `checkPurchase(p, what)` returns `{ ok, cost }` or a reason: `maxed`, `locked`,
`owned` or `money`. A stove that doesn't fit the current stage is `locked`, not `maxed`.
`buy(p, what)` returns the same object unchanged if the check fails. Purchases are
`{ kind: "upgrade" | "item" | "stage" }`.

**Offline earnings.** `offlineEarnings(p, awayMs)` in `packages/chiya/src/save.ts`:

- Under 60 seconds away earns nothing ("a reload is not a holiday").
- Time counted is capped at `offlineHours * 3600`.
- Customers per second = `min(arrivalRate, autoWork / average prep) * OFFLINE_SHARE` (0.6).
- Only stoves work, no taps. Amount = `floor(customers * average order value)`.
- `addOffline(p, e)` adds the amount to `earned` and customers to `served`.

**Randomness.** `rand(seed)` is mulberry32. The seed is stored in the shop, so the same seed gives
the same customers and orders.

## Bots and AI

None.

## Online play

Not online yet. There is no API route, database table or game-server room for Chiya Pasal.

The package already has the pieces a save API would need:

- `parseProgress(json)` reads an untrusted save and returns `null` if anything is off: wrong
  version, unknown or locked items, missing dudh chiya, upgrade levels out of range or above the
  stage, a stove that doesn't fit, non-whole or negative totals, or money below 0.
- `checkSave(prev, next, elapsedMs)` checks that a new save could follow the old one, with
  `elapsedMs` "measured by the server". It refuses a different `startedAt`, any value going back,
  or earning/serving faster than the limit. The limit is up to `ONLINE_WINDOW_SECONDS` (300) of
  perfect play (`fastestEarning`: twice the arrival rate at the best price), plus offline earnings
  for the elapsed time, plus one full set of seats paying the best price.
- With no previous save, a new account may bring over at most `IMPORT_LIMIT` (25,000) earned.

## Code map

- `packages/chiya/src/content.ts`: stages, items, customers and upgrades as data, plus lookups.
- `packages/chiya/src/economy.ts`: `Progress`, money, derived stats, prices, buying.
- `packages/chiya/src/shop.ts`: the live shop: customers, stoves, taps, events, seeded random.
- `packages/chiya/src/save.ts`: offline earnings, save parsing and save checks.
- `packages/chiya/src/index.ts`: re-exports the four files above.
- `packages/chiya/src/rules.test.ts`: Vitest tests.
- `packages/themes/src/chiya.ts`: `ChiyaLook`, the colours and sounds (pour, sale, buy, stage up,
  leave) for the stall in each site theme; used as `games.chiya` in `packages/themes/src/themes.ts`.

## Tests

`packages/chiya/src/rules.test.ts` (run with `pnpm test` in the package):

- Money: starts at 0, buying costs what it says, can't go below 0, upgrade costs grow.
- Stages and unlocks: items and upgrades wait for their stage; stove room per stage; the café is
  the last stage and everything can be bought there; a maxed save round-trips through
  `parseProgress`.
- The shop: customers arrive, taps serve and pay, stoves brew alone, seats are never exceeded,
  same seed gives the same result, only menu items are ordered, more stoves earn more.
- While away: a quick reload earns nothing, earnings stop at the cap, didi extends it, offline is
  less than hands-off play, `addOffline` adds to the totals.
- Save checks: junk refused, overspending refused, an unfitting stove refused, honest play and
  server-worked offline earnings accepted, money from nowhere or a fiddled clock refused, the import
  cap, and the speed limit is above what heavy tapping really earns.

## Open questions and next steps

- Build the game page in `apps/web` and add it to `apps/web/src/lib/games.ts` with its tags.
- Build the save API that uses `parseProgress` and `checkSave`, and decide where saves are stored.
- `START_MONEY` is 0 but its comment says it should make the first upgrade close. Decide which is
  meant.
- The patience comment on `Customer` and the code in `step` differ (see Game logic).
- There is no goal or end state after the café. Unknown if one is planned.
