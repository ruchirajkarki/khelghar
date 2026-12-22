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

**Being caught** costs little: you wake on your last perch, everything goes back to sleep, and pups found since that perch are back where they were. Pups you have brought to a perch stay yours.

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
  - `echo-shader.ts`: the look. Each sound's map of distances goes into one layer of a texture; every surface looks itself up in up to 12 of them. `LAYERS` and `SIZE` must fit the longest reach.
  - `cave-mesh.ts`: gives the flat map depth and grows dripstone, boulders, moss and crystal, all merged into one mesh.
  - `creatures.ts`: poses everything alive, one instanced mesh per body part. Stalker legs are worked out from the rock around them.
  - `cave-view.ts`: scene, camera, the moon and the ending. Draws fewer pixels when frames are slow.
  - `sounds.ts`: places recordings around the bat, adds the cave's reverb, and sends your own voice back from what it hits (crisp from stone, wet from water, nothing from moss).
  - `controls.ts`, `echolight-game.tsx`, `progress.ts` (localStorage `khelghar-echolight`).
- Models: `apps/web/scripts/art/echolight-models.sh` (Blender, then gltfpack) makes `public/models/echolight.glb`.
- Sounds: `apps/web/scripts/art/echolight-sounds.py` cuts CC0 recordings into `public/audio/echolight`; sources are in the script and on `/credits`.

A flight's `Game` is announced in the page with an `echolight` event when it starts, so a browser check can steer it through the real controls. Nothing on the site listens.

## Accessibility

- **Light in the cave** (none, a little, more) shows the rock without calling. **Echoes last** makes them stay two or three times as long.
- **Sounds in words** (on by default) writes each sound where it came from: "click click", "hiss", "peep!".
- Materials differ in shape and behaviour, not only colour. Counts have text labels.
- Reduced motion: no camera kick, a softer and slower wave front, calmer wings.
- Pauses when the tab is hidden.

## Changing it

- After touching a map, `TUNING`, or the rounding in `cave.ts`, run `pnpm --filter @khelghar/echolight test`.
- Water needs rock at both ends of its row (a test checks).
- A new sound needs a reach in `TUNING`, a voice in `VOICES` (`echo-shader.ts`), a recording in `sounds.ts` and, if it matters, a word in `SOUND_WORDS`.

## Not built

- Saving progress to the account (the shared solo save would fit).
- A theme key: the caves look the same in every site theme.
