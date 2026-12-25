# Echolight

> Status: Playable · Route: `/echolight` · Rules package: `packages/echolight` · No server: solo, in the browser

## Overview

You are a small blind bat in a pitch-dark cave, and you see only what your voice touches. Call, and a ring of light spreads through the cave, around corners and down side passages; whatever it meets glows for a moment and fades. You fly on the memory of what you just saw.

Lost pups are hanging somewhere in the dark. Find them, let them ride behind you, and bring them back to the light. Things that hunt by ear live down there too.

**The one rule that explains the rest: if your light touches it, it heard you.** The game uses the same map of distances to light the rock and to decide who hears, so what you see is exactly how far you were heard.

Ways to play:

- **Ten caves**, opened in order. The last one doesn't lead back: it leads out, to the moon, and ends the story.
- **Tonight's cave**: a new one each night by the Kathmandu date, the same for everyone (night 1 is 22 December 2026). Opens after three caves. Results can be copied as text; nights in a row are counted.

## Controls

|              | Touch or mouse                 | Keyboard                |
| ------------ | ------------------------------ | ----------------------- |
| Fly          | Drag anywhere; let go to glide | Arrow keys or WASD      |
| Chirp        | Tap                            | Space                   |
| Loud call    | Press and hold, then let go    | Hold space, then let go |
| Both at once | A second finger calls          | Any                     |
| Pause        | Button, top right              | P or Esc                |

The first cave teaches these one at a time, as you do them. There is no page of rules.

## Rules

Numbers are in `TUNING` (`packages/echolight/src/game.ts`). One map tile is 2 units; the bat flies 6 units a second.

### Sound

| Sound                | Reaches | Who makes it                                                |
| -------------------- | ------- | ----------------------------------------------------------- |
| Chirp                | 6.5     | You. Free, about two a second                               |
| Loud call            | 17      | You. Costs one of three breaths                             |
| Peep                 | 5       | Pups, answering you or frightened                           |
| Crystal              | 10      | Crystal, when a call, a crash or another crystal reaches it |
| Falling stone        | 13      | A hanging stone you brushed                                 |
| Splash, bump         | 7, 2    | You, hitting water or rock                                  |
| Drip                 | 6       | Dripping roofs, every 4.5 s                                 |
| Steps, hiss, bubbles | 2 to 3  | Hunters. They light the hunter, and nothing hunts them      |

- Sound spreads at 13 units a second and goes around rock, never through it (fast marching over the cave's distance field, `sound.ts`).
- **Moss** makes sound travel as if it were about four times as far, so a mossy passage cuts a call short.
- **Breath** comes back one every 8 s, or one for each moth eaten. Out of breath, a loud call comes out as a chirp.
- **Moths** within reach of your voice flutter towards you for 6 s.
- **Pups** answer when your voice reaches them. Riding pups follow in a line. If they haven't heard you for 8 s one of them peeps, and again every 4 s until you call.

### What hunts

Hunters are blind. They sleep until a sound reaches them, and a silent bat can pass close by. Only touching one gets you caught without a sound.

- **Snag**: a mouth in a crack in the wall. A sound within 5 units and in its line makes it hiss for 0.6 s, then lunge at where the sound was. Anything further off only stirs it.
- **Stalker**: eight long legs. It goes to where the last sound was (slower than you), feels about there, and walks home. Within 2.6 units it can feel your wings; hang still and it can't. Its steps click and light it up.
- **Eel**: swims up and down its pool. It races to below a sound, bubbles for 0.6 s, then leaps up to 4.2 units out of the water, in an arc over that spot.

Ways to fool them: a crystal's ring or a falling stone is a newer sound, so they go to that; and for 1.1 s after a drip reaches a hunter it hears nothing else ("the drip hid you").

**Being caught** costs little: you wake on your last perch, everything goes back to sleep, and the last pup you found is back where it was. Pups you have brought to a perch are never lost.

### Marks

Each cave has three marks, kept once earned: **Well fed** (every moth), **Never caught**, and **Soft voice** (no more than the cave's number of loud calls).

## Every cave can be won

`Pilot` (`pilot.ts`) plays the real game, one step at a time, through the same steering and voice the player has. The tests need it to finish all ten caves, and 24 nights, with every pup and every moth, without being caught and **without one hunter hearing it**. That is the proof that there is a quiet way past each hunter. It chirps only where nothing can hear, to keep the pups calm.

`nightCave(date)` runs the same check in the browser and tries the next seed until a cave passes, so tonight's cave is always fair.

## Code map

- `packages/echolight/src`
  - `caves.ts`: the ten caves as text, with a key to the letters.
  - `cave.ts`: text to rock. Melts the tiles into a smooth distance field used for bumping, sound, the pilot and drawing.
  - `sound.ts`: `spread()`, how a sound travels. `route.ts`: finding ways through.
  - `game.ts`: one flight, in fixed steps of 1/60 s. `voice()`, `step()`, events out.
  - `pilot.ts`, `night.ts`: the proof, and the nightly caves.
- `apps/web/src/app/echolight`
  - `echo-shader.ts`: the look. Each sound's map of distances goes into one layer of a texture; every surface looks itself up in up to 12 of them, then answers as real rock, skin, water or glass. `LAYERS` and `SIZE` must fit the longest reach. Dark spots stop early, before any texture is read.
  - `rock.ts`: carves the flat map into a solid block (ledges, overhangs, scallops, flowstone, cracks), meshes it in pieces with surface nets, and grows dripstone, straws, curtains, columns, rubble, moss, crystal and bones on it. On the plane the bat flies in the carving fades to almost nothing, so what you see is what you bump into: keep it that way (`carve`, `free`).
  - `creatures.ts`: moves the skeletons from what the rules say. Wings beat, brake and fold; stalkers place six feet and feel with two whips; snags and eels lay their spine along where the head went.
  - `cave-view.ts`: scene, camera, the moon and the ending, and what to leave out (off screen, or in the dark). `assets.ts` loads and frees everything. `quality.ts` holds the three picture levels.
  - `sounds.ts`: plays the effects round the bat: panned to the corner they came round, dulled by it, echoing as big as the cave is. Important ones hush the ambience; 18 voices at most. `sprite.ts` is generated.
  - `controls.ts`, `echolight-game.tsx`, `progress.ts` (localStorage `khelghar-echolight`).

## Art and sound

Everything is built by the scripts in `apps/web/scripts/art/echolight` (needs `uv`, `npx` and Khronos `ktx`):

```
run="uv run --with numpy --with scipy --with scikit-image --with xatlas --with fast-simplification --with pillow --with matplotlib --with soundfile --with trimesh python"
$run bat.py raw; $run serpents.py raw; $run stalker.py raw; $run moth.py raw
$run props.py raw scans; $run textures.py raw downloads; $run moon.py map.jpg public/textures/echolight/moon.webp
./pack.sh raw ../../../public
$run sounds.py recordings ../../../public ../../../src/app/echolight/sprite.ts previews
```

- `sculpt.py` is the kit: animals are modelled as distance fields (muscle, bone and folds melted together), meshed, unwrapped, and their relief, shade, colour and thinness baked from the field itself. Bone weights come from the same field. `render.py` (Blender) renders any of them large to judge it.
- The bat is after _Corynorhinus_ and _Myotis_, the stalker after whip spiders (_Phrynus_), the snag and eel after morays, the viperfish and the olm, the moth after _Bombyx mori_.
- Rock, gravel, moss and boulders start from CC0 photographs and scans (Poly Haven, ambientCG), the moon from NASA's map. Sounds are CC0 recordings from freesound.org. All on `/credits`.
- `sounds.py` prints each effect's loudness, peak, spectrum and what is left of it on a phone speaker. The ambience (`cave.mp3`) and the colony (`colony.mp3`) are cut by `ambience.py` and are left alone: the owner likes them.

## Picture levels

Low, medium and high (`quality.ts`), picked from the device and changeable in Settings. The view steps down by itself when frames stay slow.

About 3 MB loads before you can fly; the rest follows in the background.

Heaviest view found in any cave (three loud calls from spots all over it, phone-shaped screen, December 2026):

|                               | Low     | Medium  | High           | Budget  |
| ----------------------------- | ------- | ------- | -------------- | ------- |
| Draw calls                    | 40      | 40      | 40 (ending 45) | 100     |
| Triangles                     | 116,841 | 198,497 | 197,367        | 200,000 |
| Textures on the graphics card | 9 MB    | 22 MB   | 22 MB          | 100 MB  |
| Download, all of it           | 4.3 MB  | 8.7 MB  | 8.7 MB         | 10 MB   |

High adds finer rock, a second scale of relief and more pixels; it carries fewer props than you would guess, to stay inside the budget. Cave 8 is the heaviest, for its moss. After changing `cell`, `growth` or a prop, look at `view.cost` there first.

A flight's `Game` is announced in the page with an `echolight` event when it starts, and the view with an `echolight-view` event, so a browser check can steer through the real controls and read what a frame costs (`view.cost`). Nothing on the site listens.

## Accessibility

- **Light in the cave** (none, a little, more) shows the rock without calling. **Echoes last** makes them stay two or three times as long.
- **Sounds in words** (on by default) writes each sound where it came from: "click click", "hiss", "peep!".
- Materials differ in shape and behaviour, not only colour. Counts have text labels.
- Reduced motion: no camera kick, a softer and slower wave front, calmer wings.
- Pauses when the tab is hidden.

## Changing it

- After touching a map, `TUNING`, or the rounding in `cave.ts`, run `pnpm --filter @khelghar/echolight test`.
- Water needs rock at both ends of its row (a test checks).
- A new sound needs a reach in `TUNING`, a voice in `VOICES` (`echo-shader.ts`), a take in `sounds.py`, a line in `sounds.ts` and, if it matters, a word in `SOUND_WORDS`.

## Not built

- Saving progress to the account (the shared solo save would fit).
- A theme key: the caves look the same in every site theme.
