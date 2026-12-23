# Wobblekin

> Status: Playable · Route: `/wobblekin` · Rules package: `packages/wobblekin` · Server room: none

## Overview

You breed creatures that have never walked before. Six soft-bodied things of bone, muscle and jelly
wash up on a beach. Nobody animated them: each has a body and a rhythm in its genes, and physics
does the rest. Race them, pick two you like, and put them in the nest. Their four children move a
bit like both, with surprises. Eight islands ask for eight kinds of body, then the family relays a
lantern home.

It has its own look in every site theme; the buttons and panels use the theme.

## How it plays

- **Camp.** Six creatures at most. Drag one to pick it up. Drop it in the nest, on the clay wheel, or
  at the gate to the meadow. Tapping one (or choosing its name tag with the keyboard) gives the same
  three as buttons, plus its family.
- **Race.** The whole camp runs the course at once, in lanes, without touching each other. A go ends at the
  arch, after 40 s, or when a creature gets no further for 6 s and sits down. "Faster" and "Skip to
  the end" change only what is shown, never the result.
- **Nest.** Two parents, four eggs. The pair and the children make up the next camp; the others
  retire to the meadow, where they wander about and can be fetched back. Nobody is hurt or lost.
- **Clay.** Pull legs, body, feet or tail about on the wheel. A step of a gene costs a lump of clay;
  you hold 12 and each race brings 4. Children can inherit the change.
- **Islands** open one after another. On each new one a stray joins whose body suits the place but
  whose rhythm doesn't, and the slowest of the camp makes room for it. An island nobody has won gives
  a strange egg (half your best, half the local kind) every third nest, and two from the ninth on.
- **Ribbons.** One for getting home, a second and third for the island's silver and gold times.
- **Ending.** The last three islands are stretches of the way home. When each has a champion, the
  three run as a relay, and their total time is your score.
- **Tide island.** One a day, the same for everyone (Kathmandu date), from a shelf of 28 courses.
- **Friends.** A creature is a 32-letter code, or a link with `?friend=`. A visitor joins your races
  for that visit; since the physics is exact, it runs just as it does at home.

## The islands

| Island          | In the way                 | What it asks for              |
| --------------- | -------------------------- | ----------------------------- |
| First Shore     | nothing                    | any forward movement          |
| Log Wood        | four logs                  | long legs, or a rolling belly |
| Long Dune       | two hills of loose sand    | big feet                      |
| Reed Water      | two pools too deep to walk | a light body, big feet        |
| Low Burrow      | three roofs, each lower    | short, or squashy             |
| Broken Causeway | three gaps, each wider     | speed, or length              |
| Windy Ridge     | headwind and stones        | low and heavy                 |
| Egg Hill        | an egg on your back        | a smooth gait                 |

## Genes and bodies

28 genes, each a whole number from 0 to 31 (`genes.ts`): 12 for the body, 11 for the rhythm, 5 for
looks. A child follows one parent for its body and one for its rhythm, so a working gait survives
the cross; single genes then swap, average or drift. The four eggs of a nest stray further from the
parents one after another (`DARING` in `breed.ts`).

A body is eight points of jelly joined by springs, with two-bone legs driven by hip and knee
muscles that have a limited strength (`body.ts`). It moves in a flat slice, forward and up; the
picture spreads left and right legs apart. 60 steps a second, 8 small steps in each. Only `+ - * /`
and `sqrt` touch moving parts, with our own sine (`sinTurn`), because browsers may round
`Math.sin` differently and one last digit changes a race. Keep it that way.

## Tests

- `wobblekin.test.ts`: the rules, codes, saves, and that no genes at all can blow the physics up.
- `winnable.test.ts` plays the real game state with a pretend keeper (`keeper.ts`) that nests the
  ones that got furthest and never touches the clay. It wins the whole voyage for several players,
  wins all 28 tide islands from First Shore's family, needs far fewer nests than random picks do,
  and shows that no champion can win every island.

Re-run them after changing any number in `body.ts`, `genes.ts`, `breed.ts` or `islands.ts`. They
take a minute or two.

## Code

- `packages/wobblekin`: `course.ts` (ground), `body.ts` (physics), `trial.ts` (one go), `breed.ts`,
  `islands.ts`, `state.ts` (camp, nests, clay, save check), `code.ts` (share codes), `names.ts`.
- `apps/web/src/app/wobblekin`: `stage.ts` (camera, hands, camp, races), `creature.ts` (one skin
  wrapped round the physics each frame, one draw call per creature), `world.ts` (island scenery,
  instanced), `wobblekin-game.tsx` and `panels.tsx` (screens), `portrait.tsx` (SVG for lists).
- Models: `apps/web/scripts/art/wobblekin-models.sh` builds every prop in Blender with colours and
  soft shadows in the vertices, and packs them into `public/models/wobblekin/props.glb`.
- Sounds: `apps/web/scripts/art/wobblekin-sounds.py`. Sea, brook, gulls, splashes and wood are
  recordings (credited on `/credits`); grass, sand, stone, straw, eggshell and wind are built from
  many tiny knocks. A creature's voice is a small vocal tract worked out from its own weight,
  length and jelly (`voice.ts`).
- Saves: the shared solo-game save (game id `wobblekin`), checked by `isState`. About 110 creatures
  are remembered; camp, champions and three generations of parents are always kept.
- A slow phone gets fewer pixels first, then no shadows (`watchSpeed` in `stage.ts`).

## Not done

- Nobody has judged the sounds by ear, and it hasn't been tried on a real phone.
- Tide islands have no shared table of times.
