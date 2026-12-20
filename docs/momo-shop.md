# Momo Shop Rush

> Status: Playable · Route: `/momo-shop` · Rules package: `packages/momo-shop` · Server room: `apps/game-server/src/rooms/momo-shop`

## Overview

Momo Shop Rush is a kitchen rush game. You run a momo shop: fold momo, cook them, add achar (and jhol for jhol momo), and serve customers before they lose patience. Momo are the dumplings sold everywhere in Nepal. The three shops are a tiny shop in Asan bazaar, a busy corner in Thamel, and catering a wedding in Bhaktapur. Surprises include load shedding (power cuts), a street dog that steals trays, tourist buses and impatient regulars.

Play it solo in the browser, or open a kitchen for up to 4 friends by room code and share the work: one folds, one cooks, one adds achar and serves, passing trays on the shelf. It's an original game with its own drawn look (cooks wear Dhaka topis); it doesn't copy any other cooking game's characters, art, levels or screens. The site lists it under `coop`, `friends` and `solo`.

## Requirements

Built:

- Rules (`packages/momo-shop`): three levels (Asan, Thamel, Wedding), each adding stations and harder customers; fillings buff, chicken, veg; styles steamed, fried, jhol; stations fold, steamer, fryer, jhol pot, achar, serve, bin; walking and jobs take time; cooking with ready and ruined times; a shared 4-slot pass shelf; customer patience, tips and walkouts; surprises (regular, load shedding, street dog, bus or wedding rush); coins and a 0 to 5 star rating; 1 to 4 cooks, joining or leaving mid-game; seeded randomness.
- Web page `/momo-shop`: shop picker with best stars, solo games, online kitchens (open, join by code or invite link `/momo-shop?room=CODE`, lobby, host picks the shop), results with stars.
- Level unlocking in solo: the next shop opens at `STARS_TO_UNLOCK` (1) stars on the one before; bests in localStorage (`khelghar:momo:best`). Online, the host can pick any shop.
- PixiJS kitchen drawn in code (`kitchen-view.ts`): order tickets with customer faces and patience bars, the pass shelf, every station showing its state (fold taps, cooking rings that turn green when ready and flash before they spoil, steam, fryer bubbles, jhol pot level), cooks in seat colours, the dog, lights going down in load shedding, floating coins, arrows to the station that would help next.
- Controls: tap or click a station to walk there and again to use it, tap a shelf slot, tap the dog; keys ← → (or A D) move, Space/Enter/E use, ↑/W shelf, ↓/S/X shoo, 1 2 3 filling, Esc/P pause (solo). Filling chips, shelf and shoo buttons under the picture for touch.
- Sounds generated in code (`SOUNDS` in `look.ts`, played with `playSound`); kitchen colours from the current theme (`kitchenLook`).
- Online room on the game server, the authority for orders, timers and coins.

Planned / not built yet:

- A `games.momoShop` key in the theme system (colours are worked out in `look.ts` for now).
- More shops and unlocks (the plan mentions a second floor), coins and XP hooks, saving bests to an account.
- Bots for empty seats online (the shared lobby's quick play isn't wired in; this room uses its own lobby).
- Testing on real phones. Portrait phones get a small picture and a tip to turn the phone sideways.

## Rules

As implemented in `packages/momo-shop/src/rules.ts` (numbers from `TUNING`) and `levels.ts`:

**A round**

- 3 s countdown, then the doors open. A round lasts 180 s.
- During the countdown, cooks may only walk (and change the filling).
- No new customers come in the last 20 s ("closing"), and any rush still waiting is cancelled.
- At 180 s the round ends ("Closing time!") and stars are given.

**Making a dish**

1. **Fold**: choose the filling (shared by the whole kitchen), then tap the fold table 6 times to get a raw tray. Taps closer than 110 ms apart don't count, so holding a key does nothing. Your hands must be empty.
2. **Cook**: put a raw tray in a free steamer or fryer slot.
   - Steamer: ready at 9 s, ruined ("soggy") 14 s after that.
   - Fryer: ready at 6 s, ruined ("burnt") 9 s after that.
   - You can only take a tray out once it is ready. Its state is fixed when you take it out.
3. **Achar**: every order needs achar. Bring a cooked (not ruined) tray; takes 0.4 s.
4. **Jhol** (jhol orders only): jhol goes on steamed momo. Takes 1 s and uses one of the pot's 4 servings. With empty hands at the jhol pot you refill it (2.5 s), unless it is already full.
5. **Serve**: the tray must match an open order exactly: same filling, steamed or fried as ordered, with achar, and with jhol only if the order is jhol (`matches`).
6. **Bin**: throw away a tray. Costs 10 coins and counts as wasted.

Achar and jhol can be added in either order.

**Moving**

- `go` to a station, or `move` one station left or right. Walking costs 200 ms per station.
- While walking or busy you can't do anything else (except shoo the dog or change the filling).
- You can't walk to a station the level doesn't have.

**Pass shelf**

- 4 slots. Put the tray in your hands on a slot, or pick one up. With no slot given, the first free (or first full) slot is used.
- The code does not check which station you are at for pass actions.

**Customers and coins**

- Up to 6 orders wait at once.
- Ordinary customers arrive every few seconds. The gap shrinks from the level's start value to its end value over the round, and is divided by `1 + 0.45 × (cooks − 1)`, so more cooks means more customers. Each gap is randomised by ±15%.
- Price: steamed 30, fried 40, jhol 50.
- Tip: 15 if served with more than half their patience left, 5 if more than a fifth left, else 0. A regular (VIP) tips 3 times as much.
- A customer who runs out of patience walks out: −20 coins.
- Binned trays and trays stolen by the dog: −10 coins each.

**Surprises** (each level has a list; each time is moved by up to 6 s either way per game)

- **Regular (VIP)**: one customer with 60% of the usual patience and triple tip.
- **Load shedding**: the steamer stops cooking for 10 s (trays inside pause, they are not lost). The fryer keeps going.
- **Dog**: a street dog creeps in for 5 s. Any cook can shoo it (from anywhere). If not, it takes a tray from the pass shelf, or else the tray that has cooked longest in the steamer or fryer.
- **Bus / wedding guests**: a rush of `rushSize + (cooks − 1)` customers, one every 2.5 s, each with 110% patience.

**Stars**

- `bestCoins` adds, for every customer who arrives, their price plus a full happy tip.
- Stars = how many of the cuts 15%, 35%, 55%, 72%, 88% your coins reach as a share of `bestCoins` (`starsFor`). Negative coins count as 0.

**Levels** (`LEVELS` in `levels.ts`)

| Level     | Stations                         | Fillings           | Styles                           | Steamer / fryer slots | Order gap (s, start to end) | Patience | Rush size          |
| --------- | -------------------------------- | ------------------ | -------------------------------- | --------------------- | --------------------------- | -------- | ------------------ |
| 1 Asan    | fold, steamer, achar, serve, bin | buff, veg          | steamed                          | 2 / 0                 | 17 to 13                    | 60 s     | none               |
| 2 Thamel  | adds fryer                       | buff, chicken, veg | 65% steamed, 35% fried           | 3 / 1                 | 15 to 11                    | 55 s     | 3 (tourist bus)    |
| 3 Wedding | adds jhol pot                    | buff, chicken, veg | 45% steamed, 25% fried, 30% jhol | 4 / 2                 | 14 to 7                     | 60 s     | 4 (wedding guests) |

Surprise times: Asan has VIP 50 s, power 85 s, dog 130 s. Thamel has dog 40, bus 70, VIP 105, power 125. Wedding has VIP 35, power 55, bus 80, dog 110, bus 135, VIP 150.

## Game logic

**State** (`GameState` in `types.ts`, plain JSON so it can be sent as is):

- `level`, `phase` (`"countdown" | "playing" | "done"`), `countdownMs`, `t` (time since doors opened), `roundMs`.
- `players`: `{ seat, name, at, walk, busy, hand, lastFoldAt }`.
- `fold`: `{ filling, taps }` (shared). `steamer` and `fryer`: slots `{ tray, ms }`. `pot.servings`. `pass`: 4 slots.
- `orders`: `{ id, filling, style, patienceMs, leftMs, vip, rush, face }`.
- `powerOffMs`, `dog` (`coming` or `leaving`), `schedule` (upcoming surprises), `nextOrderAt`, `rushQueue`, `nextRushAt`.
- `stats`: `{ served, walkouts, wasted, coins, bestCoins }`.
- `events`: the last 40 `GameEvent`s (`{ id, kind, seat?, text?, coins? }`) for sounds and messages. Events with `seat` are meant only for that player.
- `rng`: the random state, kept inside the game state.

**Main functions** (all pure; they return a new state):

- `createGame({ level, players, seed?, roundMs? })`: sets up the kitchen and the surprise schedule. Each seat starts at a set station.
- `step(state, dt)`: moves time forward (at most 1 s per call). Handles countdown, walking, busy jobs, power, cooking, the dog, patience and walkouts, surprises, new customers, and the end of the round.
- `act(state, seat, action)`: one player's action. Actions: `go`, `move`, `use`, `filling`, `pass`, `shoo`. Unknown seats and actions after the end change nothing.
- `isAction(x)`: checks an action from the network.
- `addPlayer` / `removePlayer`: a cook joins or leaves; a leaving cook's tray goes on the pass shelf if there is room.
- `results(state)`, `starsFor(coins, bestCoins)`, `matches`, `dishFor`, `orderName`, `cookOf`, `readyMs`, `burnMs`, `playerSpot` (position while walking, for drawing).

**Randomness**: a seeded generator (mulberry32 style) stored in `state.rng`. It decides surprise timing, each customer's filling, style and face, and order gaps. Whoever runs `step` decides it: the browser for solo, the server for online.

There is no lose condition. Every round ends at closing time with 0 to 5 stars.

## Bots and AI

No bots in the game. The test file has a simple scripted cook (`botTurn` in `rules.test.ts`) used to check that each level is fair; it is test code only.

## Online play

Room `apps/game-server/src/rooms/momo-shop/room.ts`, name `"momo-shop"`, registered in `apps/game-server/src/rooms/index.ts` with `defineRoom` (not the shared lobby).

- The first browser creates the room (`JoinOptions { name, level }`) and gets a 4-letter code (`codes.ts`); friends join with `joinById(code, { name })`. Up to 4 cooks; names are made unique ("Subash 2").
- The host (first cook; passes on if they leave) picks the shop (`setLevel`) and starts (`start`). Only the host can start, change the shop, cook again after a round, or send everyone back to the lobby (`again`).
- The server runs the kitchen: `step` every 50 ms, and sends the whole `GameState` as `game` every 100 ms (and at the end). Browsers send `act` with an `Action`; anything that fails `isAction` is ignored.
- Each browser draws the latest state and steps its own copy for up to 0.3 s between updates, so timers and walking look smooth. Sounds and messages come only from events in the server's updates.
- A friend who joins mid-round goes straight into the kitchen (`addPlayer`). A dropped cook has 30 s to reconnect (a page reload brings them back); after that their tray goes on the shelf (`removePlayer`).
- When a round ends, the room reports it to `onGameFinished` (`hooks.ts`) with the shared coins; everyone counts as winning if the kitchen earned a star.
- `MOMO_ROUND_MS` shortens rounds (tests).

There is no hidden information in this game; every player sees the whole kitchen.

## Code map

- `packages/momo-shop/src/types.ts`: all shared types (trays, orders, players, dog, events, state).
- `packages/momo-shop/src/levels.ts`: the three levels, display names, `STARS_TO_UNLOCK`.
- `packages/momo-shop/src/rules.ts`: `TUNING`, `createGame`, `step`, `act`, results and helpers.
- `packages/momo-shop/src/protocol.ts`: room name, name cleaning, join options, room view and message types.
- `apps/game-server/src/rooms/momo-shop/room.ts`: the online room.
- `apps/web/src/app/momo-shop/page.tsx`: the route. `momo-game.tsx`: shop picker, solo game, online lobby and results.
- `kitchen-stage.tsx`: the playing screen shared by solo and online (game loop, keyboard, sounds, messages, bar and buttons) behind a small `Driver` interface.
- `kitchen-view.ts`: the PixiJS kitchen. `kitchen-layout.ts`: positions in a fixed 1000 x 640 picture, tap hit-testing, helpful-station arrows. `look.ts`: colours, sounds and page styles. `use-momo-room.ts`: the game server connection.
- Screenshots: `screenshots/momo-*.png`.

## Tests

`packages/momo-shop/src/rules.test.ts` (26 tests):

- A tray from fold to serve: countdown then doors open; fold, steam, achar, serve; a held key doesn't fold; walking takes time and blocks actions; trays nobody ordered are rejected and achar is asked for.
- Cooking: momo left too long are ruined; the steamer fills up; frying on Thamel; Asan has no fryer; jhol needs steamed momo and the pot needs refilling; order matching by filling, cooking, achar and jhol.
- Pass shelf: passing a tray between cooks; a cook who leaves drops their tray on the shelf; a new cook can join.
- Surprises and customers: walkouts; load shedding pauses the steamer; the dog steals from the shelf unless shooed; the Thamel bus brings a rush; a regular waits less; the round ends with a star rating; same seed gives the same day; the given state is never changed; network actions are validated.
- Fairness: a scripted cook moving every 0.25 s gets 3 stars or more on every shop; one moving every 0.75 s (about a person's pace) gets 2 to 4 stars at the Wedding, never 5. Measured Dec 19: the slower cook got 5 stars at Asan, 4 at Thamel, 3 at the Wedding.

`apps/game-server/src/rooms/momo-shop/room.test.ts` starts a real server: friends join by code, only the host starts, the server runs the kitchen, a tray goes from one cook to another over the shelf, junk actions are ignored, the round ends and the host goes back to the lobby; a late friend joins a running kitchen and the host passes on.

Played by hand in a headless browser (Dec 19): a solo Asan order served, the Wedding with load shedding and the dog, and a laptop plus a phone in one online kitchen.

## Open questions and next steps

- The pass shelf and shooing the dog work from any station on purpose: the shelf runs along the whole kitchen and anyone can shout at the dog.
- Balance is tuned with the scripted cook; real players may find it easier or harder. Change `TUNING` and `LEVELS`, then re-run the tests.
- Add a `games.momoShop` theme key, more shops, and bots for empty seats online if wanted.
