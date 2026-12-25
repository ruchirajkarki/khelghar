# Big Little

Route `/big-little`. Solo, in the browser, no server, no AI. A 3D platform adventure with one power: Juno has borrowed a whistle, and can be as small as a beetle, as big as a house, or herself, whenever she likes. Her own look in every theme.

## The idea

- **Three sizes** (`packages/big-little/src/tuning.ts`): tiny 0.07 m, normal 1.4 m, huge 11.2 m.
- **She keeps her speed when she changes**, in metres a second. Run big and shrink, and she shoots off through a keyhole ("dart"). Grow in the air and she swells upwards, then drops like a boulder ("heavy", a slam). Jump big and shrink at the top, and she's on a roof.
- In the air she changes about her middle; on the ground, about her feet.
- **Growing never traps anyone.** `Hero.room()` looks for a place for the bigger body first, nudging her a little; if there's none, she bounces back with a clear sign. Nobody in town is ever trodden on: people hop out from under a giant's foot (`folk.ts`).
- Tiny: climbs cloth, brick, wood and rope; floats when jump is held; rides steam; a puddle is a sea; skips on water at speed. Normal: ladders, ivy, ledges. Huge: wades the harbour, brushes small things aside, flips loose things with a slam.

## The town

Tidewick is made up. `src/town.ts` and `src/places/*` lay it out once, in metres (x east, y up, z south): the same boxes, cylinders and slopes are what she bumps into, what the camera avoids and what the art scripts build on (`tools/layout.ts` writes them out as JSON). The model village in chapter 6 is the same town again: `space: "model"` plays at normal size in the full town, drawn as varnished paint inside a giant attic.

## Chapters

`src/chapters.ts`. Each is a list of beats: what to do, where, a safe place to come back to, and the way through it, which the simulated players walk. Six chapters: the gutter and the tricycle chase; the bakery and the tin Major; roofs, a gull and the clock; bottles, a paper boat and the bath duck; horses, the helter-skelter and the train; the model village and Osbert Mimms. Then `ENDING`.

- `Ride`: a leaf, a gull, a horse. Steered to the sides (and up and down in the air).
- `Runner`: someone to catch, at a given size. Tires as the chase goes on.
- `Duel`: the rival copies every change of size, but a beat late, and that beat is hers. A hit is needed at each size: shove it while it's stuck, slam near it, stomp on it, ram it at speed, or shrink under a lunge and grow beneath it.
- `Cat`: hunts the tiny, purrs at the normal, hides from the huge.
- In the kitchen, being big for 3 seconds wakes the baker.

Falling, being caught or running out of puff puts her back at the last safe place in 1.25 s.

## Every day

`src/daily.ts`: eight parcels from 21 doors, picked by the Kathmandu date (round 1 = 2026-12-24), every size at least twice. Gold and silver times are worked out from the distance. **Changing `DOORS`, `CORNERS` or `pickDoors` changes the rounds.** Also a free walk round town to look for the brass buttons.

## Simulated players

`src/pilot.ts` presses the same inputs a person has, late, a little off and sometimes wrong (`SKILLS`: beginner, average, expert). After changing any number, place or beat:

- `pnpm --filter @khelghar/big-little test`: every chapter by every player, from every beat, and 60 days of parcel rounds.
- `tools/tune.ts [chapter] [seeds]` prints times and falls per beat; `tools/trace.ts` follows one player closely; `tools/daily.ts`, `tools/resume.ts`. They are plain TypeScript: bundle with esbuild and run in Node.

## Drawing

`apps/web/src/app/big-little`:

- `material.ts`: **the whole town, everyone in it and every prop share one material.** Each point carries which scanned surface it is (a layer of one texture array), a second surface creeping over it (moss, soot, sand), a tint and baked shade. Close up, the surface is laid on again 5.7 times finer, so brick is still brick at 7 cm.
- `pieces.ts` reads the packed meshes, `world-view.ts` puts one `Game` on screen, `puppets.ts` holds poses worked out from movement (no clips), `camera.ts` thinks in her heights on a log scale, `water.ts`, `specks.ts`, `folk.ts`.
- Shadows cover an area in proportion to her size, so they are as fine as she is small.
- `quality.ts`: low, medium, high, picked by device, changeable when paused, dropping by itself when frames are slow.

## Art and sound

`apps/web/scripts/art/big-little`, all Python and Node, nothing by hand:

1. `fetch.py` gets the CC0 scans and skies (Poly Haven); `surfaces.py` makes the 32 layers; `textures.sh` packs them (needs `ktx`).
2. `layout.ts` > `town.py` builds streets, houses (`houses.py`), rooms (`interiors.py`), props (`props.py`) and bakes shade by casting rays (`trace.py`). `people.py` sculpts people, animals and toys (`sculpt.py`) and ties them to bones.
3. `pack.mjs` writes `public/models/big-little/*.bin`: meshopt-packed, with lighter versions.
4. `look.py` and `look3.py` render any piece large, to judge it.
5. `sounds.py` cuts the recordings and works out the rest (whistle, bell, tin, rubber, organ), and writes `sprite.ts`. The organ waltz is our own.

## Save

localStorage `khelghar:big-little`, read through `tidy()` in `progress.ts`, which drops anything odd: best times, buttons, parcel rounds, and the beat a chapter was left at.

Open the page with `#probe` to get `window.__bigLittle` for browser checks (state, a simulated player, faster ticks).
