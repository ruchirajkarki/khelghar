# Chiya Pasal

> Status: Playable · Route: `/chiya` · Rules package: `packages/chiya` · Save API: `apps/web/src/app/api/chiya` · Server room: none

## Overview

Chiya Pasal is a chill solo idle tycoon. You start with a roadside tea cart (thela) and grow it,
stage by stage, into a café. "Chiya pasal" means tea shop in Nepali, and the menu is everyday
tea-stall food: dudh chiya, biskut, kalo chiya, samosa, sel roti, masala chiya and coffee.

Customers (students, drivers, office folks and, later, trekkers) walk up and wait for their order.
Tap the stall (or press space) to pour; your stoves also brew on their own. Rupees buy upgrades,
new menu items and the next stage. The shop keeps earning a little while you're away, so it's a
game to check on between other games.

All money is play rupees: never bought, never cashed out, and separate from the site's planned coins.

## Requirements

- Four shop stages, seven menu items, four customer types and seven upgrades, as plain data.
- A live shop: customers arrive, wait, get served by taps or stoves, or walk off.
- Money is never stored. It is always earned minus spent, so a save can be checked for sense.
- Offline earnings, worked out on return from a timestamp, capped by hours (didi raises the cap).
- Guests save in the browser. Signed-in players save on their account; the server checks every save.
- Original art and sounds drawn and generated in code; every colour and sound comes from the theme.

## Rules

- You start at the **Roadside thela** with 0 rupees and only dudh chiya on the menu.
- Customers arrive at random. Each orders one item from your menu and waits a set time.
- One tap does a fixed amount of work on the front order and spills over to the next.
- The first stove simmers slowly on its own. Each extra stove has a helper and brews properly.
- When an order is done, the customer pays the price times their tip.
- No free seat when someone arrives: they're missed. A waiting customer whose order hasn't been
  started runs out of patience and leaves (missed). Customers at a stove, or whose order you've
  started by tapping, wait happily.
- Buy the next stage for new items, upgrades, more seats and room for more stoves.
- Away for a minute or more: the stoves keep earning at 35% of their rate, up to the hour cap.

Stages (`STAGES` in `packages/chiya/src/content.ts`):

| Stage          | Cost    | Customers per second | Max stoves | Seats |
| -------------- | ------- | -------------------- | ---------- | ----- |
| Roadside thela | 0       | 0.22                 | 1          | 3     |
| Chiya pasal    | 1,200   | 0.36                 | 2          | 5     |
| Chiya ghar     | 20,000  | 0.55                 | 3          | 7     |
| Café           | 150,000 | 0.8                  | 4          | 10    |

Menu items (`ITEMS`): price, seconds of work, stage needed, unlock cost.

| Item         | Price | Prep (s) | Stage      | Unlock                   |
| ------------ | ----- | -------- | ---------- | ------------------------ |
| Dudh chiya   | 20    | 2        | thela      | free, always on the menu |
| Biskut       | 10    | 0.8      | thela      | 60                       |
| Kalo chiya   | 15    | 1.4      | thela      | 150                      |
| Samosa       | 30    | 3        | pasal      | 900                      |
| Sel roti     | 40    | 4        | pasal      | 2,500                    |
| Masala chiya | 45    | 3        | chiya ghar | 9,000                    |
| Coffee       | 120   | 4.5      | café       | 40,000                   |

Customers (`CUSTOMERS`):

| Type          | Patience (s) | Tip  | Weight (thela, pasal, ghar, café) | Likes                                  |
| ------------- | ------------ | ---- | --------------------------------- | -------------------------------------- |
| Student       | 22           | 1.0  | 5, 4, 3, 3                        | kalo chiya, biskut, samosa; not coffee |
| Driver        | 13           | 1.1  | 3, 4, 3, 2                        | dudh chiya, sel roti; not coffee       |
| Office worker | 18           | 1.25 | 1, 2, 4, 4                        | masala chiya, coffee; not biskut       |
| Trekker       | 28           | 1.5  | 0, 0, 1, 3                        | coffee, masala chiya, sel roti         |

Upgrades (`UPGRADES`); next level costs `round(base * growth^level)`:

| Upgrade             | Effect per level                           | Base  | Growth | Max | From stage              |
| ------------------- | ------------------------------------------ | ----- | ------ | --- | ----------------------- |
| Another stove       | one more stove (stage limits how many fit) | 120   | 4      | 3   | thela (fits from pasal) |
| Bigger kettle       | +25% brewing speed (taps and stoves)       | 80    | 1.75   | 10  | thela                   |
| Painted signboard   | +15% customers                             | 200   | 1.9    | 6   | thela                   |
| Wooden bench        | +2 seats                                   | 300   | 2.2    | 4   | pasal                   |
| FM radio            | +20% patience                              | 600   | 2.4    | 3   | pasal                   |
| Didi minds the shop | +2 hours of offline earnings               | 1,000 | 3      | 3   | pasal                   |
| Wi-Fi               | office workers twice as often, tip +0.15   | 6,000 | 1      | 1   | chiya ghar              |

Pace (greedy-buying test run with steady tapping): pasal after about 15 minutes, chiya ghar and
café take a few hours of on-and-off play. There is no end screen; the café is the last stage.

## Game logic

- **Saved state** `Progress` (`economy.ts`): `version: 1`, `stage`, `menu`, `upgrades`, `earned`,
  `served`, `missed`, `startedAt`. `money(p) = START_MONEY (0) + earned - spent(p)`.
- **Derived numbers** (`economy.ts`): `stoves = 1 + stove level`; `kettleSpeed = 1 + 0.25·kettle`;
  `seats = stage seats + 2·bench`; `arrivalRate = stage arrivals · (1 + 0.15·sign)`;
  `patienceBoost = 1 + 0.2·radio`; `offlineHours = 2 + 2·didi`;
  `autoWork = (0.12 + 0.7·(stoves − 1)) · kettleSpeed`; `tapWork = 0.7 · kettleSpeed`.
- **Live shop** (`shop.ts`): `openShop`, `step(shop, dt)`, `tap(shop)`, `withProgress`,
  `drainEvents`. The first `stoves` customers in line each get `autoWork / stoves` work per second.
  Arrival gaps are `(0.5 + r) / arrivalRate`. Events: `arrive`, `served`, `left`, `full`. Seeded
  (mulberry32), so a seed always plays out the same. Only `progress` is saved.
- **Offline** (`save.ts`): `offlineEarnings(p, awayMs)`: nothing under 60 s; time capped at
  `offlineHours`; customers per second `min(arrivalRate, autoWork / average prep) · 0.35`; amount
  `customers · average order value`. `addOffline` adds it to `earned` and `served`.

## Saving

- **Guests:** `localStorage["khelghar-chiya"]` = `{ progress, savedAt }`, written every 5 s and when the
  tab hides. Offline time is the browser clock (can be faked, but only on that device).
- **Signed in:** table `chiya_save` (`user_id` primary key, `progress` jsonb, `saved_at` server time;
  migration `apps/web/drizzle/0001_chiya_save.sql`). `GET /api/chiya` returns the shop and `awayMs`
  from the server's clock; the browser adds the offline earnings and shows "While you were away".
  `PUT /api/chiya` saves (every 20 s, on purchases and when the tab hides). `DELETE` is Start over.
  A browser copy is kept as `khelghar-chiya:<userId>` in case the server can't be reached.
- **Server checks:** `parseProgress` refuses junk (bad version, locked items or upgrades, a stove that
  doesn't fit, non-whole totals, money below 0). `checkSave(prev, next, elapsed)` refuses a different
  shop (`startedAt`), anything going backwards, or more rupees/customers than 300 s of perfect play
  (twice the arrival rate at the best price) plus the offline earnings for the elapsed server time
  plus one full line of seats. A refused save gets 409 with the server's copy and the game reloads it.
- **First sign-in:** a guest shop in this browser moves to the account if its `earned` is at most
  `IMPORT_LIMIT` (25,000); otherwise the account starts fresh and the game says so.
- The tab being hidden for more than 3 s also counts as time away (same offline rules).

## Drawing and sound

`apps/web/src/app/chiya/stall-view.ts` (PixiJS) draws the sky, hills, street, the stall for each
stage (cart, tin-roof shop, tea house with carved windows, café with lamps), benches, radio, Wi-Fi
sign, stoves with flickering flames and kettles, steam, customers by type (student backpack, driver
cap, office tie and bag, trekker pack and hat) with an order bubble and a patience ring or brewing
bar, and floating "+Rs" amounts. Signboard words use Latin letters so every device can show them.
Colours and sounds (pour, sale, buy, stage up, leave) are `theme.games.chiya`
(`packages/themes/src/chiya.ts`).

## Bots and AI / online play

None. Solo only; the server only stores and checks saves.

## Code map

- `packages/chiya/src/content.ts`, `economy.ts`, `shop.ts`, `save.ts`, `index.ts`; tests in `rules.test.ts`.
- `packages/themes/src/chiya.ts`: `ChiyaLook` per theme.
- `apps/web/src/app/chiya/page.tsx`, `chiya-game.tsx` (loop, saving, panels), `stall-view.ts`.
- `apps/web/src/app/api/chiya/route.ts`, `packages/platform/src/db/chiya-schema.ts`.

## Tests

`packages/chiya/src/rules.test.ts` (25): money and costs; stage locks and stove room; the café and
a maxed save round-trip; customers, taps, stoves, seat limits, seeding, menu-only orders, more stoves
earn more; offline cap, didi, offline below hands-off play; save parsing, overspending, unfitting
stove, honest play and server offline accepted, faked money and clocks refused, import cap, and the
speed limit sits above heavy real tapping. Browser-tested on desktop and phone size, all five themes,
offline earnings for guests and from the server clock, and a faked save refused (409).

## Open questions and next steps

- No end goal after the café (maybe prestige: sell and reopen with a bonus).
- Hook into site coins/XP later if the owner wants; today rupees stay inside this game.
