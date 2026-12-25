# Five of Me

> Status: Playable · Route: `/five-of-me` · Rules package: `packages/five-of-me` · Server room: none

## Overview

A co-op game where every teammate is you, a minute ago. You are a clockwork caretaker in a stopped clock tower. Each room gives you a loop of 15 to 25 seconds. When it ends (or when you rewind) the room goes back to the start, and your last run plays again beside you as a solid, ticking copy. Up to five of you hold plates, stand on each other's shoulders, throw cogs and catch them.

Solo, in the browser, no game server. Twenty hand-made rooms in five storeys. Each room is worth three minutes on the tower clock, which stopped at eleven: all sixty make it strike twelve.

It has its own look (`apps/web/src/app/five-of-me/look.ts`), the same in every site theme: it is a place with its own light, and the five of you have to stay easy to tell apart. Controls and text around it follow the design rules.

## Requirements

Built:

- Recording and copies: a copy presses the keys you pressed. It is solid, so you can stand on it, and get in its way. If it is nudged less than a tile it shuffles back into place; if its plan has gone wrong it wobbles with a question mark over its head, and its line on the strip breaks up.
- Rewind at any time. Do any one of you over again, or wipe it, without losing the others. The old run is kept until the new one is finished. A fall or a run under 12 steps isn't kept.
- The strip under the room shows everyone's plan: a thin line standing still, thicker walking, raised in the air, a block on a plate, dots for hands.
- New ideas come one at a time: plates, solid copies, cogs (carry, throw, catch, weigh things down), bars, lifts, pans on a chain, a ferry, levers that tick back, a rocker that turns over at every new step, slabs that hold one crossing.
- Finishing a room plays the whole dance again with everyone moving and the machinery running, from a camera that goes round. The last dance in each room is saved and can be watched again.
- Three marks a room: out, as few of you as it takes, and quick. Two unfinished rooms are always open, so nobody is stuck on one.
- Keyboard (arrows or WASD, space, E, R, 1 to 5), touch (walk pad, Grab, Jump), reduced motion (no camera flight, no swinging), sound setting, pause when the tab is hidden.
- Progress in localStorage (`khelghar-five-of-me`), read back piece by piece, so an old or broken save never stops the game.

Not built: saving to the account (saved dances can be larger than the 64 KB account limit), a room editor, sharing a dance by link.

## Rules

- Everything is in whole numbers, 1024 to a tile, 60 steps a second. No floats, no random numbers, no clock: the same keys always give the same run.
- A jump clears one tile, never two. A caretaker is 0.9 tiles high, so one head gets you up two tiles, two heads three. Nobody can jump with someone on their shoulders, and a jump only counts from something that isn't itself in mid-air.
- With a cog in your arms you can only hop: no steps up, no three-tile gaps. A cog weighs as much as one of you. Tap grab to set it down; hold to throw, up to about seven tiles.
- Everyone starts on the same spot, inside each other, and passes through until they have come apart. After that they are solid.
- A plate counts bodies and cogs, stacks included. A gate rolls up fast and drops faster. A lift or gate waits rather than crush anyone.
- Pans on a chain: the heavier side sinks and the other rises as far; level when the loads match. Someone who hops still counts until they land, so jumping can't pump a pan.
- Anyone reaching the open exit finishes the room, a copy too.

## How it works

`packages/five-of-me/src`:

- `constants.ts`: every size and speed. `room.ts`: the room drawing format (`#` stone, `.` air, `|` bars, `S` start, letters are parts). `rooms.ts`: the rooms.
- `world.ts`: the simulation. `World.step(keys)` is one step; `events` says what happened (for sounds and the strip).
- `session.ts`: one visit to a room: recordings, whose turn it is, frames (for rewinding and the dance), plans for the strip.
- `progress.ts`: marks, open rooms, the save. `recording.ts`: runs as short text.
- `solver.ts`, `director.ts`, `solutions.ts`, `recorded.json`: for the tests, not shipped to the browser.

`apps/web/src/app/five-of-me`: `play.ts` (the loop: play, rewind, dance), `tower-view.ts` (Three.js, draws a mix of two frames), `parts.ts` (one material, one draw per kind of part), `room.tsx`, `tower-map.tsx`, `strip.ts`, `sounds.ts`.

Models are made by `apps/web/scripts/art/five-of-me-models.sh` (Blender, then gltfpack; about 330 KB in all). Sounds are cut from CC0 recordings by `five-of-me-audio.py` (about 170 KB), except the bell, which is modelled from a bell's partials. Both are listed in `credits.ts`.

A play is counted at the first move in a room (`countPlay`), so the game is in `COUNTED_AT_START`.

## Proof that every room can be won, and needs who it says

`rooms.test.ts` checks for each room:

1. The keys in `recorded.json`, played by the real rules, finish the room with exactly `needs` of you and within the quick time (`par`).
2. `Planner` (in `solver.ts`) finds no way to do it with fewer. It plans for everyone at once in a simplified room that is always kinder than the real one: walking is instant, nobody is in the way, jumps and throws reach at least as far as they can. If that room can't be finished, the real one can't.
3. `solver.test.ts` keeps the planner honest: it plays every room at random and well, and checks that every place anyone or any cog gets to is one the planner allows.

To add or change a room: draw it in `rooms.ts`, run `pnpm --filter @khelghar/five-of-me exec tsx tools/prove.ts <id>` to see how few it takes and a sketch of the plan, write the script in `solutions.ts`, watch it with `tools/play.ts <id>`, then `RECORD=1 pnpm --filter @khelghar/five-of-me test` to record it. Do the last step after changing any number in `constants.ts` as well.
