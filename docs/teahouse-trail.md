# Teahouse Trail

> Status: Playable · Route: `/teahouse-trail` · Rules package: `packages/teahouse-trail` · Server room: none (solo, runs in the browser)

## Overview

Teahouse Trail is a solo trekking-lodge tycoon. You run teahouses (lodges) along a made-up
Himalayan trekking trail. Porters carry food and cooking gas up from the roadhead bazaar.
Trekkers come and go with the seasons and the weather, and Dashain sends your porters home for the
festival.

The code says the trail stops "are made-up but real-feeling; they are not real villages or lodges."

The game is played day by day. The player makes choices (build, upgrade, set prices, hire and
assign porters) while the clock runs; each game day lasts 10 seconds at normal speed (pause, 2x
and 4x too), then the night plays out. Progress saves in the browser and, when signed in, on the
player's account. Category tags: `tycoon`, `solo`.

All money is play rupees.

## Requirements

Built (in `packages/teahouse-trail`):

- Five trail stops, each with one possible lodge, opened in order up the trail.
- Lodge upgrades: rooms, kitchen, shower and comfort, plus a price level.
- Porters: hire, let go, assign to a lodge, wage, load size, warm gear and a Dashain bonus.
- A four-season calendar, weather with a two-day forecast, blizzards, landslides and snow closures.
- Trekkers, trekking-group bookings, guests, meals, showers, happiness and star ratings.
- Porter morale, and porters who quit when morale is low.
- Twelve goals, a game log, one-time warnings.
- Catching up days that passed while the player was away.
- A seeded, deterministic day-by-day simulation.

- The page at `/teahouse-trail`: a PixiJS mountainside (trail, lodges that grow with their
  upgrades, porters with doko baskets, trekkers, weather, seasons, Dashain kites, dusk and lit
  windows), a top bar (season, weather and forecast, money, porter morale, speed), and tabs for
  Lodges, Porters, Goals and Diary. Tap a lodge on the mountain to manage it.
- Saving: localStorage at once, and the account a few seconds later when signed in, through the
  shared save API (`/api/saves/teahouse-trail`, table `game_save`). Time passes while away (one
  day per 5 minutes, up to 10) with a "While you were away" summary, including when the tab was
  hidden.
- Sounds: the theme's synth recipes (`place` for building, `move` for a delivery, `win` for a goal).

## Rules

- You start with Rs 25,000, one lodge (River Bend Teahouse at Riverside village, 2 rooms = 4 beds)
  and one porter assigned to it.
- Each day, trekkers set off up the trail. Fewer reach the higher stops. Some want a bed at your
  lodges. Full lodges turn people away.
- Guests eat and some want a hot shower. Each guest uses 1 kg of food and 0.25 kg of gas for
  cooking. With no food or gas they go to bed hungry, and the lodge rating falls.
- Porters buy supplies at the bazaar (food Rs 90/kg, gas Rs 140/kg), walk them up and walk back.
- You pay every porter who is not home for Dashain their daily wage, every day.
- Porters will not carry to stops at or above 3,500 m (Yak pastures and Glacier view) without warm
  gear.
- Cash can go negative. Wages and supplies still need paying; the game warns "You're in debt".
  There is no game over in the code.
- Goals are achievements. There is no final win.

Trail stops (`STOPS` in `packages/teahouse-trail/src/data.ts`):

| Stop               | Altitude | Days up | Days down | Reach | Lodge cost |
| ------------------ | -------- | ------- | --------- | ----- | ---------- |
| Riverside village  | 1,820 m  | 1       | 1         | 100%  | start      |
| Rhododendron ridge | 2,640 m  | 2       | 1         | 85%   | 45,000     |
| Pine forest        | 3,210 m  | 3       | 2         | 62%   | 90,000     |
| Yak pastures       | 3,870 m  | 4       | 2         | 42%   | 160,000    |
| Glacier view       | 4,480 m  | 5       | 3         | 28%   | 260,000    |

Calendar: 20 days per season, 80 per year, in the order spring, monsoon, autumn, winter.
Trekker multipliers: spring 1, monsoon 0.3, autumn 1.35, winter 0.4.

Weather odds by season (`WEATHER_ODDS`), and trekker multipliers: clear 1.05, cloudy 1, rain 0.75,
snow 0.7, storm 0.4.

| Season  | Clear | Cloudy | Rain | Snow | Storm |
| ------- | ----- | ------ | ---- | ---- | ----- |
| Spring  | 50    | 30     | 14   | 4    | 2     |
| Monsoon | 10    | 30     | 52   | 0    | 8     |
| Autumn  | 70    | 20     | 5    | 3    | 2     |
| Winter  | 45    | 22     | 0    | 26   | 7     |

Prices per guest per night, before the price level (low ×0.8, fair ×1, high ×1.3), where `stop` is
0 to 4:

- Bed: `200 + 100 * stop`.
- Meal: `round((650 + 220 * stop) * (1 + 0.15 * kitchen))`. Comfort guests and groups pay 1.35× for
  meals. Groups add 10% of the bed price.
- Hot shower: `150 + 50 * stop`.

Upgrades (`UPGRADES`, `roomCost`, `altitudeCostFactor`):

- Rooms: up to 10 (2 beds each). Cost `round((6000 + 2500 * stop) * (1 + 0.15 * rooms) / 100) * 100`.
- Kitchen (Dal bhat → Chiya and momo → Garlic soup and apple pie → Bakery and real coffee):
  12,000 / 30,000 / 60,000.
- Shower (Bucket of cold water → Solar hot shower → Gas hot shower): 15,000 / 40,000.
- Comfort (Plain rooms → Thick blankets and a dining stove → Attached bathrooms): 14,000 / 45,000.
- Kitchen, shower and comfort costs are multiplied by `1 + 0.25 * stop` and rounded to 100.

Porters:

- Wages per day: Low 1,200, Fair 1,600 (start), Generous 2,000.
- Loads: 20, 25 (start) or 30 kg. 30 kg is the most ever asked.
- Warm gear: Rs 4,000 per porter, one-off. Once the gear policy is on, every new hire costs 4,000.
- Letting a porter go pays 3 days' wages.
- Dashain: on day 6 of autumn, porters go home for 4 days. With the bonus on, each gets 5 days'
  wages and morale rises by 20. With it off, morale drops by 15.

Goals (`GOALS` in `packages/teahouse-trail/src/game.ts`): host 20 guests; kitchen level 1; any hot
shower; a second lodge; 4 porters; gear for all and morale 75+; a lodge at 4.5 stars; a whole year
(80 days); a lodge at Yak pastures; a lodge at Glacier view; Rs 5,00,000 total income; 2,000 guests.

## Game logic

**State.** `GameState` (`game.ts`): `v: 1`, `seed`, `day`, `cash`, `lodges: Lodge[]`,
`porters: Porter[]`, `nextPorterId`, `policy: PorterPolicy` (wage, load, gear, dashainBonus),
`morale` (0–100), `hireable`, `weather`, `forecast` (next two days), `snowClosed`
(`{ from, days }` or null), `landslideDays`, `group` (tonight's booking), `trekkersToday`,
`stats` (guests, income, spent, bestNight, porterTrips, turnedAway), `goals`, `log` (last 40
entries), `warned`.

- `Lodge`: stop, name, rooms, kitchen (0–3), shower (0–2), comfort (0–2), price, food and fuel
  stock (kg), rating (0–5, starts at 3), guests, and `last` (`NightReport`).
- `Porter`: id, name, assigned lodge or null (resting), phase (`idle`, `up`, `down`, `home`),
  days left, load, trips, gear.

**Setup.** `newGame(seed)` and `newLodge(stop)`. A new lodge starts with 2 rooms, fair price, rating
3, and 20 kg food / 8 kg gas at Riverside or 10 / 5 elsewhere. Starting policy: wage 1,600, load
25 kg, no gear, Dashain bonus on. Morale 60, 2 porters hireable.

**Actions.** `act(state, action)` returns `{ ok: true, state }` or `{ ok: false, reason }`. It never
changes the input. Actions: `upgrade`, `price`, `buildLodge`, `hire`, `letGo`, `assign`, `wage`,
`load`, `gear`, `dashainBonus`. Spending actions check cash first, except `letGo`, which pays
severance even if that puts cash below zero. You can't let go or reassign a porter who is carrying
a load up. Goals are checked after every action.

**The day.** `advanceDay(state)` runs, in order:

1. Season-start log line.
2. `weatherEvents`: snow closures and landslides count down. A storm outside the monsoon is a
   blizzard that closes the trail from stop 2 or 3 up for 2–3 days. In the monsoon, a storm (or rain
   with an 8% chance) causes a landslide for 2–4 days if none is active. Snow has a 25% chance to
   close Glacier view for a day.
3. `dashain`: on autumn day 6, idle and returning porters go home (porters walking up do not).
4. `runPorters`: porters going home count down; walking porters move one day (a porter going up
   waits if the trail ahead is snow-closed); arrivals deliver stock and turn back. Idle porters with
   a lodge set off if `planLoad` gives a load and cash covers it. Landslides add days to trips.
5. `groupBooking`: chance 30% autumn, 22% spring, 6% otherwise. Needs a lodge with rating ≥ 2.5,
   6+ beds and an open trail. Group size 6–12, at most the beds.
6. `trekkers`: mean `16 × season × weather × fame`, where fame is `min(1.5, 1 + guests / 4000)`,
   with ±25% noise.
7. `night`: for each lodge, guests, meals, showers, income, happiness and rating (below).
8. `payPorters`: wages for every porter not home.
9. `porterMorale`: morale moves 12% toward its target. Below 25, there is a 12% daily chance an
   idle or home porter quits. Every 5th day of a season, `hireable` is raised to at least
   `floor(1 + morale / 30)`.

Then the day advances, the weather becomes the first forecast day and a new day is forecast.

**Night details.** Trekkers passing a lodge = `trekkersToday × reach × 1.6`, halved in winter at
Yak pastures and above. 32% want comfort (22% in monsoon and winter). The share who pick your lodge
depends on rating, kitchen, shower, comfort and price, clamped to 2–85%. A group fills beds first,
then comfort guests, then backpackers. A snowed-in lodge keeps last night's guests. Comfort guests
and groups all want a shower, backpackers half the time. Solar water works on clear days, and on
cloudy days except in winter at Pine forest and above. Gas showers use 0.4 kg each. A dining stove
burns 1 kg of gas on cold nights (spring or winter, Pine forest and above) when comfort is 1+.

Guest happiness starts at 3, goes up with kitchen and comfort, +0.4 if fed or −2.2 if hungry, +0.6
for a wanted hot shower or −0.9 (comfort) / −0.4 (backpacker) without, and shifts with price. Cold
lodges with no stove and plain rooms lose 0.4. Rating = `rating × 0.88 + average × 0.12`.

**Supplies.** `stockTarget`: food `beds × 5`, gas `max(4, ceil(beds × gas per guest × 5))`. The
store room holds twice the target (`storeCapacity`). `planLoad` splits a basket between food and gas
by need (gas share kept between 15% and 80%) and sends nothing if under 5 kg of room is left.

**Morale target** (`moraleTarget`): `50 + (wage − 1600) / 400 × 22 + (30 − load) × 1.4`, +12 with
the gear policy, otherwise −8 if anyone carries above 3,500 m or it is winter, −5 if every porter
is resting. Clamped 0–100.

**Away time.** `awayDays(msAway, minutesPerDay = 5, cap = 10)` turns real time into game days.
`catchUp(state, days)` runs that many days and returns an `AwaySummary` (days, income, spent,
guests, cash change).

**Randomness.** `dayRandom(seed, day)` gives each day its own mulberry32 stream, so the same save
and day always play out the same way. Weather uses a separate stream so a shown forecast never
changes.

**Helpers.** `seasonOf`, `dayOfSeason`, `yearOf`, `isDashain`, `beds`, `hotWater`, `upgradeCost`,
`nextLodgeStop`, `nextLodgeCost`, `porterNeedsGear`, `porterPosition` (for drawing),
`porterBlocked`, `loadCost`, `rupees` (formats "Rs 1,25,000"), `isGameState`.

## Bots and AI

None.

## Online play and saves

Solo only; no game-server room. The whole `GameState` is saved as JSON:

- In the browser under `khelghar-save:teahouse-trail` (`{ data, savedAt }`).
- On the account through the shared save API in `apps/web`: `GET`, `PUT` and `DELETE
  /api/saves/<game>` (signed-in only, 64 KB cap, the newer `savedAt` wins so an old tab can't
  overwrite newer progress), table `game_save` (one row per user and game, migration
  `drizzle/0002_game_saves.sql`). The client helper is `apps/web/src/lib/game-save.ts`
  (`loadSave`, `createSaver`, `clearSave`); any solo game can use it.
- On load the newer of the two copies wins. `isGameState` is a light shape check; the server does
  not re-check saves (it's a solo game with play money).

## Code map

- `packages/teahouse-trail/src/data.ts`: fixed numbers: stops, seasons, weather, prices, upgrades,
  wages, loads, gear, Dashain, porter and lodge names.
- `packages/teahouse-trail/src/game.ts`: state types, setup, actions (`act`), the day
  (`advanceDay`), away time, goals, helpers.
- `packages/teahouse-trail/src/random.ts`: seeded random (`seededRandom`, `dayRandom`, `randInt`,
  `pick`, `weighted`, `around`).
- `packages/teahouse-trail/src/index.ts`: re-exports.
- `packages/teahouse-trail/src/rules.test.ts`: Vitest tests.
- `apps/web/src/app/teahouse-trail/page.tsx`: the route.
- `apps/web/src/app/teahouse-trail/teahouse-game.tsx`: the clock, saving, away time and all panels.
- `apps/web/src/app/teahouse-trail/trail-view.ts`: the PixiJS scene (redraws the background only
  when season, weather, size or theme change; lodges when they change; moving things each frame).
- `apps/web/src/app/teahouse-trail/look.ts`: colours worked out from the theme, plus season and
  weather shifts. Only the Night theme gets a night sky; the others are daylight tinted to the
  theme. No `games.teahouseTrail` theme key yet.
- `apps/web/src/lib/game-save.ts`, `apps/web/src/app/api/saves/[game]/route.ts`,
  `packages/platform/src/db/game-save-schema.ts`: the shared solo-game save.

## Tests

`packages/teahouse-trail/src/rules.test.ts`:

- Setup and calendar: starting state, season order, Dashain dates, determinism, the forecast holds.
- Porters and supplies: buy, carry and deliver; loads never over 30 kg; no trips when the store is
  full; gear needed above 3,500 m; new hires get gear; severance; Dashain with and without bonus;
  morale from pay and loads.
- Guests and lodges: never more guests than beds; spring income; hunger lowers rating; shower
  upgrades; lodges open in order and cost more up high; no spending money you don't have; snowed-in
  guests stay.
- Away time and helpers: `catchUp`, `awayDays` cap, `rupees` formatting, unique goal ids.
- A simple scripted player over 160 days (two years) grows to 3+ lodges, 500+ guests and 5+ goals
  without breaking.

## Open questions and next steps

- Not yet checked in a real browser or on a phone: the workspace it was built in had no browser.
  The scene was checked by drawing it to pictures (every theme, season and weather) and the page
  builds and serves.
- `letGo` always pays severance, even into debt, and there is no game over for debt: on purpose,
  you can recover by raising prices and cutting costs.
- Ideas: more trekker kinds (climbers, pilgrims), lodge staff, a yak caravan as an alternative to
  porters, seasonal festivals beyond Dashain.
