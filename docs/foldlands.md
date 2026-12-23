# Foldlands

> Status: Playable · Route: `/foldlands` · Rules package: `packages/foldlands` · Server room: none

## Overview

The map is a real sheet of paper with mountains, roads and houses standing up from it. A courier can
only walk so far. Take an edge and fold it: the back of the sheet comes over, a road on one side
meets a road on the other, and the courier steps across. Open the map again and they are somewhere
they could never have walked to.

The front of the sheet is the land by day, the back the land by night. A gardener lives on one side
and the keeper of a lighthouse on the other. Each of the 24 story maps carries one letter between
them; the last joins their two front doors. A new map comes every day, the same for everyone.

The owner asked for a game unlike the rest of the site, so it has no Nepali theme and keeps its own
look in every site theme. It uses no AI.

## Rules

- The sheet is a grid of square cells, up to 5 by 6, printed on both sides. It folds along grid lines.
- **What lifts.** Pull an edge and the paper you pinch lifts, with everything joined to it on that side
  of the line and everything lying on top. So at a free edge only the top sheet moves, and a flap can
  be folded back on itself (a pleat). A crease lying right on the line is a hinge, so pulling a flap
  back over its crease opens it. Paper never tears: a test folds at random and checks.
- **The courier** walks on top. The paper underfoot can't be lifted and nothing can land on it. A pile
  can be 8 layers thick at most.
- **Roads** join when two cells lie side by side on top and both have a road at the shared edge,
  whichever side of the sheet each one shows. The same goes for rivers.
- **Opening the map** is free: it goes flat with whichever side the courier is on facing up.
- **Rubble** blocks the road until paper touches it, then stays flat for good. The desk doesn't count.
- **Harbours** have road and river; the only place to change between walking and sailing.
- **Black wood** can't be entered unless a lantern lies somewhere under that cell.
- Every house wants its letter. On the last map both doors must be on one road at the same time.
- Score: folds used against the fewest possible. Undo is unlimited and takes a fold off the count. A
  hint costs nothing but the map is then marked "with a hint".

## Proof

`solve()` tries every fold from every place the courier can walk to, breadth first, with walking and
opening free, so its answer is the fewest folds. The tests check for each story map and 70 daily maps:
that the fewest is what we say, that no letter can be walked to without folding, and that playing the
plan through the player's own moves delivers everything.

`generate(seed, recipe)` makes a map by playing one: a courier wanders over blank paper laying road,
with real folds in between. It keeps a map only if the solver says it needs exactly the folds asked
for, and if its rubble, lantern or river is really needed (`matters`). Story maps came from
`scripts/find-maps.ts`, which keeps those with the fewest right answers; the first was drawn by hand.

The daily recipe follows Nepal's week: 2 folds on Sunday up to 4 on Saturday. Changing the generator
changes every daily map, so don't do it lightly.

## Playing it

- Drag anywhere on the paper: the edge behind your finger comes along, snaps to the lines it could
  fold on (a red line and a tick), and creases when you let go. Pull too little and it springs back.
- Tap to walk as near as the road goes. See back turns the sheet over to look; nothing moves.
- Loose road ends carry half a red seal, river ends half a blue one: two halves make a join.
- Keys: arrows walk, F and Shift+F pick a fold, Enter makes it, Escape lets go, Z undo, O open, B back,
  H hint.
- Saves in localStorage (`khelghar-foldlands`); every field is checked on reading and bad ones dropped.
  The next map opens when one is delivered, and one map can always be skipped.
- With reduced motion, folds are quick, pop-ups don't spring and nothing bobs. Hidden tabs draw nothing
  and are silent.

## Code

- `packages/foldlands/src`: `map.ts` (cells, text form) · `paper.ts` (how the sheet lies, folding) ·
  `journey.ts` (courier, roads, moves) · `solver.ts` · `generate.ts` · `daily.ts` · `levels.ts`.
- `apps/web/src/app/foldlands`: `foldlands-game.tsx` (screen, undo, progress) · `view.ts` (Three.js:
  drags, camera, movement) · `sheet.ts` (the bending mesh) · `print.ts` (draws both sides of the map) ·
  `scenery.ts` (which pop-ups stand where) · `models.ts` · `sounds.ts` · `letters.ts` ·
  `think-worker.ts` (hints and the daily map, off the main thread).
- **The bend.** A fold in progress rolls the flap round an invisible rod whose place follows the finger
  and whose radius shrinks to nothing as it lands. The sheet is one mesh of 8 by 8 squares per cell,
  moved on the CPU only while the paper moves. The curl lets light through from behind.
- **Pop-ups** bow down before paper lands on them and stand up again after. One instanced mesh per model.

## Models, pictures and sound

- `apps/web/scripts/art/foldlands-models.py` models everything in Blender from scratch: cut card with
  pale edges and baked soft shadow, written to `public/models/foldlands.bin` (about 420 KB, no textures).
  Run `blender -b --factory-startup -P apps/web/scripts/art/foldlands-models.py`; add
  `-- <out.bin> <sheet.png>` for a contact sheet.
- `apps/web/scripts/art/foldlands-sounds.py` cuts every sound from CC0 recordings (about 370 KB); see
  `/credits`.
- Both sides of the map and the desk are drawn on canvases in the browser.

## Not built yet

- Saving progress on the account.
- Diagonal folds.
