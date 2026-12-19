# Momo Shop Rush

> Status: In progress · Route: none · Rules package: `packages/momo-shop` · Server room: none

## Overview

Momo Shop Rush is a kitchen rush game. You run a momo shop: fold momo, cook them, add achar (and jhol for jhol momo), and serve customers before they lose patience. Momo are the dumplings sold everywhere in Nepal. The three shops are a tiny shop in Asan bazaar, a busy corner in Thamel, and catering a wedding in Bhaktapur. Surprises include load shedding (power cuts), a street dog that steals trays, tourist buses and impatient regulars.

The README lists it as "Solo, then 2 to 4 online co-op" and "In progress (rules package)". What exists today is only the rules package. The rules already support 1 to 4 cooks sharing one kitchen, and the package has message types for an online room, but there is no web page and no server room yet.

## Requirements

Built (in `packages/momo-shop`):

- Three levels (Asan, Thamel, Wedding), each adding stations and harder customers.
- Fillings buff, chicken, veg; styles steamed, fried, jhol.
- Stations in a row: fold, steamer, fryer, jhol pot, achar, serve, bin. Each level uses some of them.
- Walking between stations takes time. Actions at stations take time.
- Cooking with ready and ruined times.
- A shared pass shelf (4 slots) for handing trays between cooks.
- Customers with patience, tips for quick service, walkouts.
- Scheduled surprises: regular (VIP), load shedding, street dog, bus or wedding rush.
- Coins, stats, and a 0 to 5 star rating against a perfect-shop score.
- 1 to 4 players, joining or leaving mid-game.
- Seeded randomness, so the same seed gives the same day.
- Network message types for a future room (`protocol.ts`).

Planned / not built yet:

- The web page (`apps/web/src/app/...`): not built. No route, no entry in `apps/web/src/lib/games.ts`.
- The game server room: not built. `protocol.ts` names the room `"momo-shop"`, but nothing is registered in `apps/game-server/src/rooms/index.ts`.
- Level unlocking: `STARS_TO_UNLOCK = 1` is defined in `levels.ts` but nothing uses it yet.
- Bots: none in the package (see below).
- Theme look and sounds: no `games` theme key for this game yet.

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

| Level | Stations | Fillings | Styles | Steamer / fryer slots | Order gap (s, start to end) | Patience | Rush size |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 Asan | fold, steamer, achar, serve, bin | buff, veg | steamed | 2 / 0 | 17 to 13 | 60 s | none |
| 2 Thamel | adds fryer | buff, chicken, veg | 65% steamed, 35% fried | 3 / 1 | 15 to 11 | 55 s | 3 (tourist bus) |
| 3 Wedding | adds jhol pot | buff, chicken, veg | 45% steamed, 25% fried, 30% jhol | 4 / 2 | 14 to 7 | 60 s | 4 (wedding guests) |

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

**Randomness**: a seeded generator (mulberry32 style) stored in `state.rng`. It decides surprise timing, each customer's filling, style and face, and order gaps. Whoever runs `step` decides it: the browser for solo, the server for online (once built).

There is no lose condition. Every round ends at closing time with 0 to 5 stars.

## Bots and AI

No bots in the package. Players in the state are just seats with names; `SeatView` in `protocol.ts` has no bot flag.

The test file has a simple scripted cook (`botTurn` in `rules.test.ts`) used to check that each level is fair. It is test code only, not a game feature.

## Online play

Not online yet. Only the message types exist, in `packages/momo-shop/src/protocol.ts`:

- Room name `"momo-shop"`. Browsers send `JoinOptions { name, level? }` (level only when creating).
- Client to server: `setLevel { level }`, `start`, `act` (an `Action`), `again` (back to the lobby after a round).
- Server to client: `room` (a `RoomView` with code, stage, level, 4 seats, your seat), `game` (the whole `GameState`, "about 10 times a second while playing"), `oops { text }`.
- The comment says the server runs the kitchen and browsers only send actions and draw. No room code, reconnect or timeout handling exists yet.

There is no hidden information in this game; every player sees the whole kitchen.

## Code map

- `packages/momo-shop/src/types.ts`: all shared types (trays, orders, players, dog, events, state).
- `packages/momo-shop/src/levels.ts`: the three levels, display names, `STARS_TO_UNLOCK`.
- `packages/momo-shop/src/rules.ts`: `TUNING`, `createGame`, `step`, `act`, results and helpers.
- `packages/momo-shop/src/protocol.ts`: room name, name cleaning, join options, room view and message types.
- `packages/momo-shop/src/index.ts`: re-exports everything.

## Tests

`packages/momo-shop/src/rules.test.ts`:

- A tray from fold to serve: countdown then doors open; fold, steam, achar, serve; a held key doesn't fold; walking takes time and blocks actions; trays nobody ordered are rejected and achar is asked for.
- Cooking: momo left too long are ruined; the steamer fills up; frying on Thamel; Asan has no fryer; jhol needs steamed momo and the pot needs refilling; order matching by filling, cooking, achar and jhol.
- Pass shelf: passing a tray between cooks; a cook who leaves drops their tray on the shelf; a new cook can join.
- Surprises and customers: walkouts; load shedding pauses the steamer; the dog steals from the shelf unless shooed; the Thamel bus brings a rush; a regular waits less; the round ends with a star rating; same seed gives the same day; the given state is never changed; network actions are validated.
- Fairness: a scripted steady cook gets 3 stars or more on every level (seeds 11, 12, 13).

## Open questions and next steps

- Build the web page (route, PixiJS kitchen, controls, entry in `apps/web/src/lib/games.ts`).
- Build the game server room for 2 to 4 co-op using `protocol.ts`, and register it in `apps/game-server/src/rooms/index.ts`.
- Use `STARS_TO_UNLOCK` for level unlocking (defined, not used).
- Add a theme look and sounds for the kitchen.
- The fairness test's second check ("not a walk in the park") uses `toBeDefined()`, so it always passes and does not really check difficulty.
- The code does not require standing at a particular station to use the pass shelf or to shoo the dog. Unknown from the code whether that is intended.
