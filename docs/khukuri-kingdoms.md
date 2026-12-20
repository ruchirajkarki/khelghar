# Khukuri Kingdoms (hill-fort strategy)

Route `/khukuri-kingdoms` (first built as Gadhi; `/gadhi` redirects here). A real-time strategy game with a Nepali hill setting: grow a
hill village, gather rice, timber, stone and salt, move up three eras, and
hold the ridge. Genre mechanics only (gather, build, train, fight in real
time); the design, names, art and UI are our own. Name chosen by the owner
(Dec 2026): Khukuri Kingdoms, after the khukuri knife. A gadhi (गढी) is a
hill fort; the stone ridge fort keeps that name in the game.

Status: first playable slice. Solo only (a mission and a skirmish against the
computer), in the browser, no server.

## Requirements (from the owner)

- "Similar to Age of Empires, but with a twist", and "the twist is the Nepali
  flavor". Nothing copied from that game: no names, art, sounds or UI.
- History that unites people, never Nepali cities or communities against each
  other (house rule). So no unification-war campaign; the enemy is the British
  East India Company (the Anglo-Nepal war, 1814-1816), and the long-term goal
  is a campaign about the defence of Nalapani.
- Keep history respectful and accurate where named; don't glorify cruelty.
  Deaths are shown as a fading puff, no blood.
- Low-spec friendly, phone and desktop controls. All art drawn in code, all
  sounds synth recipes (no outside assets, so nothing on the credits page).

## The map

`makeMap(seed)` in `packages/khukuri-kingdoms/src/map.ts`: 48 x 36 tiles, three heights
(0 valley, 1 hill, 2 ridge). West of the ridge is hill country where the
player's village is; a ridge (height 2) runs north to south in front of it
with one lower **pass** (height 1); the eastern valley has a river with three
fords (water can't be crossed). Forest and rock patches are seeded noise,
plus guaranteed patches near each village. Same seed, same map.

## Resources and units

| Resource | From                                                           |
| -------- | -------------------------------------------------------------- |
| Rice     | Rice terraces (fields), one farmer each, never run out         |
| Timber   | Forest tiles (100 each)                                        |
| Stone    | Rock tiles (250 each)                                          |
| Salt     | Salt market (trade town era), 0.4 a second, no villager needed |

Villagers carry 10 at a time to the village hall (takes everything) or a
storehouse (rice, timber, stone). Used-up forest and rock tiles turn to grass.

Units (stats in `UNITS`, `packages/khukuri-kingdoms/src/data.ts`); the Company side has
the same stats under its own names (`UNIT_NAMES`):

| Ours            | Company     | Notes                                                                                   |
| --------------- | ----------- | --------------------------------------------------------------------------------------- |
| Villager        | Camp worker | gathers, farms, builds                                                                  |
| Khukuri soldier | Infantry    | melee, fast, +50% against archers                                                       |
| Archer (dhanu)  | Musketeer   | ranged (5 tiles), trade town era, +25% against khukuri soldiers, weak against buildings |

Buildings (`BUILDINGS`): village hall (trains villagers, shoots arrows, room
for 10), house (+5 room), rice terrace, storehouse, barracks, watchtower,
ridge fort (gadhi, trade town era), salt market (trade town era), pagoda
temple (kingdom era, heals your people nearby). Room is capped at 60.

## Eras

1. Hill settlement (Gaun).
2. Trade town (Bazaar): 400 rice, 200 timber, 40 s. Archers, forts, salt market.
3. Kingdom (Rajya): 600 rice, 300 stone, 100 salt, 60 s. Temples; soldiers
   get 20% more health.

The village hall can't train while it moves to the next era.

## High ground

Every level the attacker stands above the target: ranged reach +1 tile
(max +2) and +25% damage; shooting uphill -25%. Melee uphill -20%, downhill
+15%. Walking uphill is 30% slower, and paths prefer the flatter way (the pass).
This applies to towers and forts too, so a fort on the ridge out-ranges one in
the valley. All numbers in `HIGH`.

## Modes

- **Mission: Hold the ridge.** 1814, a made-up hill village (no real place
  names). The player starts with a village hall, two terraces, four villagers,
  a khukuri soldier and a watchtower at the pass; prayer flags mark the pass.
  Eight Company columns march in from the east edge (first at 4:00, then
  every 1:40; sizes in `MISSION_WAVES`, scaled by `WAVE_SCALE`: easy 0.65,
  normal 1, hard 1.35). They attack-move toward the village hall. Win: the
  last column is beaten with the hall standing. Lose: the hall falls.
- **Skirmish.** Our village against a Company camp in the south-east valley,
  run by the computer (`Ai`). Win by bringing down its headquarters (the
  Company's village hall); lose if yours falls.

## Game logic

`Game` (`packages/khukuri-kingdoms/src/game.ts`): fixed 100 ms steps (`step()`), changes
only through `command(player, cmd)`, no randomness after the map, so a seed
and a command list replay a game (ready for online play later).

- Commands: `move` (with `attackMove`), `target` (the one-tap order: attack
  an enemy, farm a field, gather a forest or rock, help build a site, drop off,
  else walk), `attack`, `build`, `train`, `advance`, `cancel` (refunds the last
  item), `rally`, `stop`. Each returns a short reason when it can't be done.
- Orders per unit: idle, move, attack (auto attacks remember a home spot and
  give up chasing far from it), gather / farm (go, work, drop phases), build.
- Idle soldiers fight enemies in sight; hit soldiers fight back; villagers
  don't fight unless told to.
- A* paths on the tile grid (`path.ts`), 8 directions, no corner cutting,
  uphill costs more. Fields are walkable; other buildings block. Units push
  each other apart a little each step and out of buildings. Resource tiles
  nobody can reach are skipped for a minute.
- Events per step (`game.events`) drive sounds and effects: shot, die, built,
  trained, era, deposit, tile, wave, attacked, end.

## The computer opponent

`Ai` (`packages/khukuri-kingdoms/src/ai.ts`) plays by the same rules through `command()`
and never gets free resources. Once a second: train villagers to its target,
move up an era once big enough, build houses, terraces, a storehouse by the
forest, a barracks (two later), a market, towers, a temple; train an army;
defend when enemies come near its hall (villagers help if outnumbered);
attack when the army is big enough. Difficulty (`AI_PLANS`): villagers
11 / 17 / 23, first attack 12:00 / 8:00 / 5:30, army cap 9 / 22 / 32.
With `holdAt` (the pass) it plays the mission as a careful defender instead:
towers and a fort at the pass, army waiting behind it. The tests use that.

## The screen

`apps/web/src/app/khukuri-kingdoms/`: `kingdoms-game.tsx` (menu, loop, panels),
`world-view.ts` (PixiJS map, buildings, people, effects, minimap and all
pointer input), `look.ts` (colours per theme id; team colours: ours crimson
with double pennants, Company navy; no `games.khukuriKingdoms` theme key yet),
`sounds.ts` (synth recipes).

- Phone: tap to pick; with people picked a tap is an order; drag to look
  around, pinch to zoom, hold then drag for a selection box, double tap for
  everyone of that kind nearby. Building: tap the spot, then "Build here".
  "Charge" button for an attack-move, "Done" to deselect.
- Computer: left click pick, box drag, shift adds; right click orders; right
  drag or WASD / arrows to look around; wheel zoom; H hall, full stop idle
  villager, comma army, P pause, Esc cancel.
- Minimap bottom left (tap or drag to jump). Pause button.

## Tests

`packages/khukuri-kingdoms/src/game.test.ts`: map determinism and connectivity for 25
seeds, high-ground maths and tower reach, gathering, building, training,
eras, refusals, cancel refunds, whole-game determinism, computer vs computer
skirmishes always finish (and normal beats easy), and the mission: doing
nothing loses, the careful defender wins on easy. Re-run after changing
numbers in `data.ts` or `ai.ts`. Bot checks at the time of writing: the
defender holds on easy every time and on normal about 2 of 3; hard loses
(meant for good players).

## History notes (for the campaign later)

The Battle of Nalapani (also called the Battle of Kalunga), 31 October to
30 November 1814, was the first battle of the Anglo-Nepalese War. Captain
Balbhadra Kunwar held the hill fort of Khalanga near Dehradun with a small
garrison (about 600, sources vary; it included women and children) against
a Company force of several thousand. Major-General Robert Rollo Gillespie was
killed in the first assault. After two failed assaults the Company cut off
the fort's water; Balbhadra and about 70 survivors broke out. The British
later raised two obelisks there, one honouring Gillespie and one "our brave
adversary Bul Buddur and his gallant men". Source checked:
https://en.wikipedia.org/wiki/Battle_of_Nalapani. Recheck figures against
more sources before naming numbers in the game.

## Later

- Nalapani campaign missions (water supply, holding Khalanga, the breakout),
  written carefully and checked against several sources.
- Fog of war, walls and gates, more units (Company cannon, hill scouts),
  formations, upgrades per era.
- Online play: the game server runs `Game` and the browsers send commands
  (rules are already deterministic and command-driven).
- Save and resume a game, a smarter attacker AI, more maps.
- A `games.khukuriKingdoms` theme key.
