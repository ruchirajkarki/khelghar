# Yatra (यात्रा)

A low-poly 3D village adventure, route `/yatra`. You come to live in a hill
village in the style of Bandipur with nothing but a mud hut on the terrace
below the bazaar street. You gather, help your neighbours, and grow your home
into a three-storey town house with a garden, a cattle shed, a grain store, a
stone tap and a resting platform. The neighbours remember you between visits.

This is the **first playable slice** of a much bigger plan (see "Next steps").

## Requirements

- Runs in the browser on cheap phones: plain Three.js, no textures, no
  shadows, no model files. Static scenery is merged into one mesh per colour
  (a few dozen draw calls for the whole village). Pixel ratio capped (1.25 on
  touch devices, 1.75 on desktop); no antialiasing on touch devices.
- Touch and keyboard: a left stick, a round action button and camera-turn
  buttons on touch screens; WASD/arrows, Space (or Enter/F) to act, Q/E or
  mouse drag to turn the camera, wheel or +/- to zoom, B for the build list,
  J for the journal, Esc to close panels.
- Solo, no server. Saved with the shared solo save (`lib/game-save.ts`,
  game id `yatra`): this browser at once, the account a few seconds later
  when signed in.
- All art is made in code for Khelghar; no outside assets, so nothing on the
  credits page. No song lyrics. Places and people are made up; the region is
  "in the style of" Bandipur, not a map of it. Nothing pits towns or
  communities against each other.
- Visuals follow the site theme (`look.ts`): Temple Stone is a clear morning,
  Himalayan Snow a frosty one, Night an evening with lit windows, Dhaka
  brighter cloth, Modern crisp. The target ring and helper markers use the
  theme accent. No `games.yatra` theme key yet.

## Rules

### Gathering

Four resources: wood (fallen branches under the forest trees on the lower
slopes), stone (slate rocks on the hillside), clay (the red clay banks by
the pond, and one on the south slope) and straw (straw stacks on the rice
terraces). Each spot gives `yield` per gather and empties after `uses`
gathers, then refills by itself after `refillMs` of real time (80 to 120 s).
Your basket holds 30 of each resource, 50 once you've built the grain store.

### Building your home

Build at your plot (the flattened terrace below the street; wooden stakes
mark where each part goes). Parts and costs live in `PART_INFO`
(`packages/yatra/src/home.ts`):

| Part                        | Steps                                                                          | Needs                                       |
| --------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------- |
| House                       | 1 mud hut (start) → 2 mud house → 3 stone house → 4 brick house → 5 town house | 3 needs Bishnu's help, 4 Sita's, 5 Ramesh's |
| Kitchen garden              | 1                                                                              | Kanchi Aama's help (seeds)                  |
| Cattle shed                 | 1                                                                              | House 2                                     |
| Grain store (bhakari)       | 1                                                                              | nothing; raises the basket to 50            |
| Stone water tap (dhara)     | 1                                                                              | House 3                                     |
| Resting platform (chautari) | 1                                                                              | House 2                                     |

Home score = the sum of all levels (max 10); the title (Mud hut → Proud hill
home) follows it. A building that would land on you moves you to the plot's
path.

### Villagers and memory

Six people (`VILLAGERS` in `villagers.ts`): Maya Didi (teahouse), Bishnu Dai
(mason), Ramesh Kaka (carpenter), Kanchi Aama (farmer), Sita (potter) and
Bikash (a boy who plays chungi). Each has an introduction, small talk, a
request (bring some resources) and, for most, a gift.

What each one remembers (`Memory`): times talked, first and last meeting,
friendship 0 to 100, whether you helped, and your house level and home score
the last time they saw them. `converse()` uses it:

- First meeting: introduction plus their request.
- Coming back: "Namaste again" after 6 hours; "yesterday" / "N days" / "N days,
  I was starting to wonder" (7+) by calendar days on the player's clock.
- Your house grew since they last saw it: a line about the new house (their
  own line if they had a hand in it, else a general one); other new parts: a
  general line.
- Not helped yet: a reminder of the request; helped: small talk (picked by a
  hash, no randomness).
- Friendship: +4 for the first talk after 6 hours, +1 otherwise, +25 for
  helping. Friends (30+) whom you helped give their gift once per calendar
  day.

People who still need something have a marker over their heads.

### Mini game doorways

Three spots open other Khelghar games: the carrom board at the teahouse
(`/carrom`), Bikash's chungi by the chautari (`/chungi`) and Sita's potter's
wheel (`/pottery`, Mato). The village is saved before you go.

## Game logic

- State (`YatraState`, `state.ts`): save version, region id, player pose,
  bag, home levels, node states (`left`, `refillAt`), villager memories,
  journal (last 30 lines), stats.
- `act(state, action, now)` is pure and returns the next state and events
  (`gathered`, `built`, `said`, `helped`) or an error message. Actions:
  `move`, `gather`, `build`, `talk`, `give`. Distance checks use the saved
  player position, so the browser sends a `move` with the current pose first.
- `targetAt(state, region, now)`: the nearest thing within reach (2.2 m):
  gathering spot, villager or mini game spot; inside your plot with nothing
  closer, "Build at home".
- Walking (`world.ts`): `obstacles(region, home)` lists boxes (buildings,
  rotated) and circles (trees, nodes, villagers, the pond, home parts);
  `walk()` moves and slides around them, kept inside the region. Height comes
  from `region.height(x, z)`, the same function that shapes the ground mesh.
- `isYatraState()` checks a loaded save's shape and ranges before use.

### The region

`regions/bandipur.ts`: a ridge along x (`ridgeZ(x)` wanders a little), a flat
top 18 m wide with the flagstone street in the middle, two rows of town
houses (a teahouse and two shops among them), a chautari with a big pipal at
the west end, a small temple at the east end, rice terraces stepping down
both sides (7 m wide, 1.5 m drops, sloped stone walls), forest below. Your
plot is flattened on the second terrace south of the street with steps up
to the street. Trees are placed with a seeded random generator so every
device gets the same village. A snow range is drawn far to the north and
always shows through the haze.

## Code map

- `packages/yatra/src/`: `types.ts`, `region.ts` (region shape),
  `regions/` (Bandipur and the `REGIONS` registry), `home.ts`, `villagers.ts`,
  `world.ts` (walking), `state.ts` (actions, reach, save check),
  `festivals.ts` (planned), `yatra.test.ts`.
- `apps/web/src/app/yatra/`: `page.tsx`, `yatra-loader.tsx` (browser only),
  `yatra-game.tsx` (loop, input, HUD, panels, save), `world-view.ts`
  (Three.js scene), `look.ts` (colours per theme).

## Tests

`pnpm --filter @khelghar/yatra test`:

- the street and the home plot are flat; the spawn point is free;
- a flood fill from the spawn reaches every gathering spot, villager and
  mini game spot, both with the starting home and with everything built;
- walls stop you walking through a house;
- villagers introduce themselves once, count days away, notice your house
  and give a gift only once a day;
- a scripted player gathers, helps everyone and builds the whole home
  (between 60 and 200 gathers; re-run after changing costs or yields);
- distance checks, refills, `targetAt`, and save checking.

## Next steps (planned, not built)

- **Travel and more regions**: add a `Region` to `REGIONS` (a Terai village,
  a high Himalayan village, Kathmandu valley streets). A travel map from your
  home; trips bring back items and people who can settle in your village.
- **Festivals**: `festivals.ts` has Dashain and Tihar plans; needs a checked
  Nepali calendar table (`FESTIVAL_DATES`) before anything turns on. Then
  decorations on houses and festival talk from villagers.
- **More mini games inside**: more doorways like the carrom board, and
  later playing them in place with villagers as opponents.
- **Friends**: visit a friend's village. The rules are pure and
  deterministic, so a Colyseus room can run `act()` and own the state; the
  saved state is plain JSON.
- **AI villagers**: villagers who answer freely, built on the same `Memory`
  so they keep remembering you.
- **Look**: day and night cycle, seasons on the terraces, animals (goats,
  chickens), sounds of the village, more house styles, a `games.yatra` theme
  key.
- **Progress**: home score feeding site XP when progression exists (solo, so
  never rank).
