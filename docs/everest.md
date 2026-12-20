# Everest Climb

> Status: Playable · Route: `/everest` · Rules package: `packages/everest` · Server room: `apps/game-server/src/rooms/everest`

## Overview

Everest Climb is a co-op strategy game: a team of four climbs Everest's South Col route from the Nepal side, one day at a time. A run takes about ten minutes. Each climber has a role:

- **Oxygen carrier:** holds the team's oxygen and can hand spare bottles to teammates.
- **Rope fixer:** fixes ropes on the hard sections.
- **Medic:** treats frostbite and altitude sickness.
- **Guide:** sees two days of weather ahead, makes accidents less likely, and breaks tied votes.

Each day the team votes to push on, rest, or set up camp. Lose a climber and you lose what they carried. Reach the summit within 18 days to win.

Ways to play:

- **Solo:** you and three bot climbers, all in the browser, no server.
- **Private expedition:** friends join with a 4-letter code. Bots fill any open role.
- **Quick play:** join strangers in a public expedition, or open one for others to find. Bots fill any open role.

## Requirements

Built:

- The South Col route with 13 stops, camps and hard sections (`route.ts`).
- Four roles, one seat each, with role actions.
- Daily vote, day resolution, weather, injuries, oxygen, turning back, win and loss.
- Secret weather: only the guide's view carries the forecast.
- Bot climbers that see only what a person in their seat would see.
- Solo play in the browser with three bots.
- Online play: private rooms by code and public quick play rooms.
- Team chat, with a bot guide that shares the forecast in chat.
- Timed days online (planning and report timers); untimed solo.
- A bot takes over the role of a player who leaves mid-climb.
- Star rating and points for a finished climb.
- Reconnect after a dropped connection (60 seconds at normal speed).

Planned / not built yet:

- Saving results, coins or XP. `TableHost.finished` is "the hook for the later coins / XP system", and the server hook only logs.
- A theme block of its own (`games.everest`). `look.ts` says to read it there "if the theme system later gets" one.
- Only one bot strategy exists (`steadyBot`). No difficulty levels.

## Rules

From `packages/everest/src/rules.ts` and `route.ts`.

**The route** (in order, rough heights): Base Camp 5,350 m (camp), Khumbu Icefall (hard), Camp 1 (camp), Western Cwm, Camp 2 (camp), Lhotse Face (hard), Camp 3 (camp), Yellow Band and Geneva Spur (hard), South Col / Camp 4 7,950 m (camp), The Balcony, South Summit, Hillary Step (hard), Summit 8,849 m. The death zone starts at the South Col (`DEATH_ZONE_FROM`).

**Start:** everyone at Base Camp with strength 7 (`MAX_STRENGTH`). Supplies: 20 oxygen bottles, 4 rope coils, 4 medical kit uses (`START_SUPPLIES`). 18 days (`MAX_DAYS`).

**Each day**, every climber picks a plan and may use their role, then marks ready:

- `camp` is only allowed at a camp.
- Oxygen carrier: give a bottle to a teammate (or self). The bottle is theirs to keep.
- Rope fixer: fix ropes on the next section, only if it is hard, not yet fixed, and rope is left.
- Medic: treat one climber.
- Guide: no action; the forecast is the role.

**The vote** (`tallyPlan`): the majority wins. A climber with no choice counts as resting. On a tie, the guide's vote wins if it is one of the tied plans; else the safest of camp, then rest, then push.

**Resolving the day** (`resolveDay`), in order:

1. **Role actions** happen first. Treatment clears frostbite and sickness and gives +1 strength (uses one medkit). A bottle moves from the carrier's stock to the teammate. Ropes are fixed, except in a storm (then no rope is used).
2. **The plan.** "Risk" below is 0.7 while the guide is still climbing, else 1.
   - **Push in a storm:** nobody moves. Everyone loses 1 strength; each may get frostbite (35% x risk).
   - **Push otherwise:** if the next section is hard and unfixed, each climber may slip for -2 (25% x risk), and the team may fail to get through (30% x risk). Every climber then loses 1 if the target is between Camp 2 and the South Col, +1 if windy, +1 if frostbitten. In wind, each may get frostbite (18% x risk). Then the team moves up one stop (unless it failed). Between Camp 1 and the South Col, each may get altitude sickness ((2% + 1.5% x position) x risk).
   - **Rest:** +1 strength below the death zone, nothing in it.
   - **Camp:** +2 strength below the death zone, +1 in it. Camps up to Camp 2 also cure altitude sickness.
3. **End of day.** Sick climbers lose 1. In the death zone below the summit: in a storm (unless camped), everyone loses 1. Then every climber needs a bottle: weakest first, each uses their own spare bottle, else one from the carrier's stock (only while the carrier is still climbing), else loses 2 strength.
4. **Turning back.** A climber at 0 strength turns back, helped down by a Sherpa team. Their load goes with them: the carrier takes all the team oxygen stock, the rope fixer all the rope, the medic the medical kit. The guide takes the forecast. Their own spare bottles are lost too.
5. **End check.** If the team is on the summit and anyone is still climbing, everyone still climbing has summited and the team **wins**. If nobody is left, the team **loses** ("team"). If it was the last day, the team **loses** ("days", the monsoon arrives). Otherwise the day's report shows.

**Weather** (`makeWeather`): decided for all 18 days at the start. Days 1 to 12: 16% storm, 32% windy, else clear. Days 13 on: 30% storm, 32% windy, else clear. Day 1 is never a storm (it becomes windy).

**Score** (`scoreClimb`): a win gives 3 stars if all four summit, 2 if two or three, 1 if one; points = 100 + 50 per summiter + 10 per day left. A loss gives 0 stars and position x 5 points.

## Game logic

**State** (`GameState`): `phase` (`planning`, `report`, `won`, `lost`), `day`, `maxDays`, `position` (index into `ROUTE`), `fixed` (per stop), `weather` (all days, secret), `climbers`, `supplies` (`oxygen`, `rope`, `medkit`), `choices`, `ready`, `reports`, `lostReason`.

**Climber:** `id`, `name`, `role`, `isBot`, `strength`, `frostbite`, `sick`, `bottles`, `turnedBack` (day or null), `summited`.

**DayReport:** `day`, `weather`, `plan`, `votes`, `from`, `to`, and `lines` (the day's log).

**Main functions:** `createGame` (needs exactly one climber per role), `checkChoice` / `setChoice`, `setReady`, `allReady`, `tallyPlan`, `resolveDay(state, rng)`, `nextDay`, `isOver`, `scoreClimb`, `viewFor(state, playerId)`. Rule breaks throw `RuleError` with a message for the player.

**What each player sees** (`viewFor` -> `GameView`): everything except the `weather` array. All players get `today`. Only an active guide gets `forecast` (the next two days), and only while the climb isn't over.

**Phase flow:** `planning` -> (everyone ready, or the timer runs out) -> `resolveDay` -> `report` -> `nextDay` -> `planning` ... until `won` or `lost`.

**The table** (`EverestTable`, `table.ts`) adds seats, host, chat, bots and timers around the rules. Seats are roles: 0 oxygen, 1 rope, 2 medic, 3 guide. Climber ids are `String(seat)`. Timings (`makeTiming`):

|                 | Online                                               | Solo               |
| --------------- | ---------------------------------------------------- | ------------------ |
| Planning        | 45 s, then anyone not ready rests                    | waits for you      |
| Bot thinks      | 1.5 to 5 s                                           | 0.3 to 0.9 s       |
| After all ready | 0.9 s                                                | 0.3 s              |
| Report          | 12 s, or when every connected human presses Continue | waits for Continue |

Chat lines are up to 120 characters, at least 600 ms apart per player. The table keeps the last 30 lines.

**Randomness:** weather comes from `TableHost.weather`. The server uses `crypto.randomInt`; solo in the browser uses `crypto.getRandomValues`. Day events and bot timing use the `rng` the host passes (`Math.random` on the server and in solo).

## Bots and AI

`packages/everest/src/bots.ts`. A bot gets the same `GameView` a person in its seat would get, so only a bot guide knows the forecast. The one strategy is `steadyBot`:

- **Plan** (`suggestPlan`), using the weakest teammate's strength and spare days:
  - Storm today: rest, or camp if at a camp.
  - In the death zone: push, unless someone is at 2 or less, there are spare days, and the team is at a camp.
  - With a forecast: push if a storm comes tomorrow and the team is strong enough; rest if windy today, clear tomorrow and the team is tired.
  - At Camp 3, rest if the team is not strong (weakest under 5) and days allow, to reach the South Col strong.
  - Rest when someone is weak and there are spare days. Otherwise push.
- **Role action:** the rope fixer fixes ropes when it can (not in a storm). The medic treats the weakest sick or frostbitten climber, else a climber at 2 or less if more than one kit use is left. The carrier, from Camp 3 up and with more bottles than climbers, gives a bottle to the weakest teammate without one. The guide has no action.
- If a bot's choice is illegal, the table falls back to camp (at a camp) or rest.
- A bot guide posts a forecast line in chat each planning phase (`guideForecastLine`).

Bot names come from `BOT_NAMES` (Pemba, Dawa, Lhakpa and others). A new strategy would implement the `Bot` interface (`chooseDay(view, myId, rng)`) and be passed to `EverestTable` as `opts.bot`.

## Online play

**Room model.** `EverestRoom` (`apps/game-server/src/rooms/everest/room.ts`) wraps `EverestTable` in a Colyseus room. Four seats. The room id is a 4-letter code from `claimCode()`.

- A room created normally is **private**: friends join with the code.
- A room created with `{ quick: true }` is **public**, so quick play (`joinOrCreate`) can match strangers into it.
- The room locks once the climb starts and unlocks back in the lobby.

**Flow:** in the lobby, players join (asking for a role if they like) and can move to a free role (`takeRole`). The first human is host. The host starts (`start`); bots fill empty roles. Each day players send `choose { plan, action }` and `ready { ready }`, then `continue` after reading the report. `chat { text }` talks to the team. After the climb, the host can `playAgain` to go back to the lobby (bots are cleared).

**What the server decides:** the weather (with a secure random source), all rule checks, day resolution, bots and timers.

**Hidden information:** the weather beyond today. Each player gets their own `table` view, and only the guide's carries the forecast. A test checks that the raw `weather` list never appears in a player's view.

**Messages sent:** `table` (`TableView`: `code`, `stage`, `seats`, `mySeat`, `game`, `deadline`, `continued`), `chat` (one `ChatLine`), `chatHistory` (on join and reconnect), `oops` (a refused action).

**Leaving and reconnects:** a dropped player has 60 seconds (`60 / EVEREST_SPEED`) to reconnect. The browser keeps the token in `sessionStorage` (`khelghar:everest:seat`). A player who leaves mid-climb is replaced by a bot in the same role. If the host leaves, the next human becomes host. The table can hand a bot's seat to a new person mid-climb, but the room is locked during a climb.

**Test speed:** `EVEREST_SPEED=10` makes every timer 10 times faster.

**Finished games** go to `onGameFinished`: rounds = days, each summiter scores the climb's points, others 0. For now that only logs.

## Code map

- `packages/everest/src/route.ts`: the route stops, heights, camps, hard sections, death zone start.
- `packages/everest/src/rules.ts`: roles, game state, choices, voting, day resolution, scoring, per-player view.
- `packages/everest/src/bots.ts`: `steadyBot`, plan and role-action logic, bot guide's forecast line.
- `packages/everest/src/protocol.ts`: room name, seats, codes, name and chat limits, message and view types.
- `packages/everest/src/table.ts`: `EverestTable`: seats, host, chat, bots, timers; used by the server and by solo.
- `packages/everest/src/index.ts`: re-exports.
- `apps/web/src/app/everest/page.tsx`: the `/everest` page.
- `apps/web/src/app/everest/everest-game.tsx`: menus (solo, quick play, private code), lobby, day planning, reports, chat.
- `apps/web/src/app/everest/use-everest-table.ts`: one hook for online rooms and the in-browser solo table.
- `apps/web/src/app/everest/mountain-view.ts`: PixiJS side view of the mountain, route, camps, ropes, death zone line, team and weather.
- `apps/web/src/app/everest/look.ts`: colours worked out from the site theme.
- `apps/game-server/src/rooms/everest/room.ts`: the Colyseus room: secure weather, private vs quick play, lock, per-player views.
- `apps/web/src/lib/credits.ts`: credits Alan Arnette's route guide for the camp order and rough heights (facts only).

## Tests

Run with `pnpm --filter @khelghar/everest test`.

`packages/everest/src/rules.test.ts`:

- The route is in order.
- Setup: one climber per role; everyone starts fresh at Base Camp; never a storm on day 1.
- Choices: camp only at a camp; role actions only for their role; ropes only before a hard section; a choice before ready, and waiting for everyone.
- Voting: majority; the guide breaks ties; the safer plan when the guide's vote isn't tied.
- A day: a clear push moves the team; a storm doesn't; unfixed hard sections are risky and fixed ones safe; no rope fixing in a storm; camp heals more than resting; the medic treats frostbite.
- Oxygen: a bottle per climber per day from the South Col; going without hurts; the carrier turning back loses the stock but not handed-out bottles.
- The end: win on the summit; lose when days run out; lose when everyone turns back.
- Views: today's weather for all, forecast only for the guide; the forecast is lost when the guide turns back.
- Bots always make legal choices and finish a climb.

`packages/everest/src/table.test.ts`:

- Picking roles in the lobby.
- Bots fill empty roles and a solo climb plays to the end.
- Online planning closes on time and rests anyone who didn't choose.
- A bot guide shares the forecast in chat, and a bot takes a leaver's role.
- Rule-breaking choices are refused with a message.

`apps/game-server/src/rooms/everest/room.test.ts`:

- A private code that a friend joins; bots take the other roles; only the guide sees the forecast; a day plays out.
- Private rooms stay out of quick play, and two strangers in quick play land in the same room.

## Open questions and next steps

- Coins, XP and saving results: the finish hook exists but only logs (`apps/game-server/src/hooks.ts`).
- A `games.everest` theme block may come later (`look.ts`).
- Only one bot strategy; no bot difficulty setting.
- The README notes that most games have not been tested on a real phone yet.
