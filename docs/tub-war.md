# Tin Tide

> Status: Playable · Route: `/tub-war` · Rules package: `packages/tub-war` · Server room: none
>
> Slug `tub-war`; the name on the page is Tin Tide, because "Tub Wars" is already somebody's game.

## Overview

A sea battle in a bathtub, and the sea is your weapon. You command a small tin fleet against the
clockwork pirates of the soap dish. The ships sail and fire on their own. You reach in and push the
water: waves carry your ships, swamp theirs, and come back off the far wall when you forgot them.

Fifteen battles over six waters (bath, kitchen sink, paddling pool, rain barrel, fountain at night,
the sea), five toys to win and choose from, a clockwork whale at the end, and a new battle every day.
It has its own look in every site theme; panels and buttons use the theme.

## Controls

|               | Touch                         | Mouse               | Keyboard                       |
| ------------- | ----------------------------- | ------------------- | ------------------------------ |
| Push a wave   | Drag                          | Drag                | Arrows or WASD with space held |
| Raise a swell | Press, hold, let go           | Same                | Hold space without steering    |
| Slap          | Tap                           | Click               | Tap space                      |
| Look round    | Two fingers, pinch for closer | Right button, wheel | Q and E                        |
| Pause         | Button                        | Button              | P or Esc                       |

The hand tires after about two seconds of hard pushing and is fresh again after about two and a half;
a small bar shows it. So a few good waves beat a lot of stirring, and stirring swamps your own ships.

A new player lands in the first battle straight away, with a ghost finger showing one stroke.

## Rules

- **Water.** The shallow water equations on a half-unit grid, 60 steps a second (`water.ts`). Waves
  reflect, cross, add up, slow and steepen in the shallows, and break. Volume is kept exactly, apart
  from taps and plugholes, so the bath can really be emptied.
- **Hulls.** Fifteen points under each hull are lifted, tipped and dragged by the water at that spot
  (`body.ts`). Pitching, rolling, surfing, grounding, listing and capsizing all come from that.
- **Water inside is the only damage.** Waves over the deck, holes from shots, and lying on her side
  let water in; at full she sinks. A calm ship bails slowly. The porthole dial over a ship shows how
  full she is, and she really does sit lower.
- **Guns** point where the deck points. Pirates light a fuse (an orange ring over the ship) and fire
  when it burns out, whatever the ship is doing by then: tip her and she shoots the ceiling. Your
  crews wait for a level deck.
- **Pirates make waves too.** The paddler turns its stern to you, winds up and thrashes; the plunger
  barge hauls its plunger up and drops it. Both use the same push and lean as your hand, and both show
  a ring while they wind up.
- **Bathroom things**: sponge reefs, stacks of plates, taps, hot water that melts ice, ice cubes (they
  ram), bath bombs (go off when a ship touches one), suds that hide ships, a hairdryer's wind, the plughole,
  the Duck, a dog that drinks, pats and shakes, fountain jets, rain, and swells from the open sea.
- **Marks.** Each battle has three: every ship afloat, inside the time, and the battle's trick.

### Toys

| Name    | Kind         | What she's for                                                |
| ------- | ------------ | ------------------------------------------------------------- |
| Button  | Tug          | No guns, hard to swamp, rams: surf her into things            |
| Thimble | Destroyer    | Turret, two dried peas at a time, long range                  |
| Kettle  | Steam launch | Quick and light, a pop gun close in                           |
| Dribble | Fireboat     | Hoses water into pirates, pumps friends dry within five units |
| Pickle  | Submarine    | Waves pass over her; one slow, heavy torpedo at a time        |

### The Leviathan

It circles with its key above the water, comes up and slaps its tail (a big wave), then coughs up three bath bombs and
opens its mouth, drawing the sea in. Wash a bomb in and its clockwork stops for seven seconds, when guns count. Ships that drift
in are chewed and spat out.

## Every battle can be won

`player.ts` is a pretend player: it sees where things are, has one hand with a person's delay and
wobble, and works it through `touch`, `move` and `lift`, just as the page does. Beginner, average and
expert differ in pause, aim and how well they look out for their own ships.

- `campaign.test.ts` sails the whole campaign with the average player and only the toys won so far.
- `daily.test.ts` wins all 36 battles on the daily shelf, most at the first try.
- `tub-war.test.ts` checks the water, hulls, hand, saves and dates.

Re-run them after changing any number in `water.ts`, `body.ts`, `kinds.ts`, `battle.ts`, `battles.ts`,
`daily.ts` or `whale.ts`. They take a few minutes. A changed shelf changes the daily battles.

Measured with four voyages each of the three pretend players (25 December 2026): most battles take 40 to 90 seconds
of play for the bots, the last one 65 to 220. They win nearly always; the ones that bite are Down the drain
(lost 4 times in 12) and Fizz (2 in 12). An unpractised hand is slow at the first battle (50 to 90 s against 16 to 24)
and is never sunk there. People are slower than bots, so expect about half an hour for a first voyage.

## Daily battle

By the date in Kathmandu; day 1 is 23 December 2026. The shelf's 36 battles come round in a new order
each time. Points: 200 for winning, up to 500 for speed, 150 for each ship brought home (less if wet),
100 for the trick. It opens after the second battle.

## Code map

- `packages/tub-war/src`: `water.ts`, `body.ts`, `kinds.ts` (every toy's numbers), `places.ts` (basins), `battle.ts` (one battle:
  captains, shots, weather, your hand, winning), `whale.ts`, `battles.ts` (the campaign), `daily.ts`, `voyage.ts` (save), `player.ts`.
- `apps/web/src/app/tub-war`
  - `stage.ts`: renderer, camera, hands and keys, the loop. The scene under the water is drawn to a
    texture, copied to the screen with its depth, then the water is drawn over it, bending what's below.
  - `sea.ts`: the water you see. The rules' grid becomes a small texture that lifts a smooth sheet.
    `soak()` gives any material the moving light of the waves above it and a dark wet line.
  - `fleet.ts` (ships, crews, shots, the whale), `dog.ts`, `spray.ts` (drops, mist, smoke, bubbles, sparks in
    one draw call; and the dials), `places.ts` (light and colour of each water), `quality.ts`.
  - `sounds.ts`, `sprite.ts` (generated), `tub-war-game.tsx`, `panels.tsx`, `settings.ts`, `words.ts`.
- Saves: the shared solo-game save (game id `tub-war`), checked by `isVoyage`. Picture and camera settings stay on the device.
- When a battle starts the page sends a `tub-war` event with the battle and the stage, so a browser check can read them.
  Nothing on the site listens.

## Art and sound

All built by the scripts in `apps/web/scripts/art/tub-war`:

```
blender -b -P fleet.py -- raw            # ten ships (add names to build only those)
blender -b -P things.py -- raw           # the Duck, bombs, ice, shots, whale, crews, dog
blender -b -P scenery.py -- raw          # six basins and what stands round them
blender -b -P look.py -- raw out.png tug # render one large, to judge it
blender -b -P portraits.py -- raw out    # toy portraits and the thumbnail
python textures.py panoramas out         # ripples, foam, rooms and their light
python sounds.py recordings public sprite.ts previews
./pack.sh raw ../../../public            # meshopt and KTX2 (needs ktx on the PATH, and npx)
```

`kit.py` lofts hulls, turns parts and bends wire, paints them with layered worn materials (chipped print, bare metal on the edges, scratches,
rust, grime), and bakes colour, roughness, metal, shade and relief into one set per toy. Basins follow `places.ts` exactly:
**change a shape in both**. Rooms and light come from six CC0 panoramas (Poly Haven), sounds from CC0
recordings (freesound.org); all on `/credits`.

## Picture levels

Low, medium and high (`quality.ts`), picked from the device, changeable in Settings, and stepping down by
itself when frames stay slow.

Most drawn at once in a playthrough: 102 draw calls and 175,000 triangles, shadows included. Textures and buffers
come to about 50 to 95 MB, depending on the place (the last one is let go when you move on). The first battle needs
3.5 MB before it can start, sound 0.6 MB more; the whole game is about 14 MB, fetched place by place. One step of the rules takes
0.3 to 1 ms on a small server. Smoothness on a real phone hasn't been measured.

## Accessibility

- Fuses are a shrinking ring and an exclamation mark; water taken in is a filling porthole and a ship sitting lower. Nothing depends on colour or sound alone.
- "Steady" camera stops the shake; it's on by default with reduced motion.
- Pauses when the tab is hidden. Everything works with keys alone.

## Not done

- Nobody has judged the sounds by ear, and it hasn't been played on a real phone.
- Daily points aren't shared or ranked.
- No theme key: the water looks the same in every site theme.
