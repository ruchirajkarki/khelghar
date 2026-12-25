# The dimension game (working name)

> Status: Design only, nothing built yet · Route, rules package and final name: not chosen · Server room: none planned

Written from the owner's design talk on 25 December 2026. Each part says where it stands:

- **Decided:** the owner said it or agreed to it.
- **Proposed:** a suggestion the owner hasn't confirmed. Ask before building on it.

## Overview

**Decided.** A puzzle game where you change the dimension you are in. Every level is one world that you
can enter in 1D, 2D, 3D or 4D, and each puzzle gives way only in the right one. Going down can be the
answer as often as going up. Levels climb from one dimension to higher ones.

- It must be scientifically sound: what you see and what you can do follow from real geometry.
- Most levels use 1D to 4D. 5D to 8D are rare, as bonus levels.
- Switches are limited in each level (about three), so you think before you jump.
- Levels count your moves. There is no timer.
- The look is sci-fi: clean lines, glowing shapes, the feel of deep space. No Nepali theme.

## The world

**Decided.** There is one world with up to eight axes. Everything in it has a position with one number per
axis. The dimension you are in decides which slice of that world you see and move in. Switching changes
the slice; it never loads another level.

**Proposed** details:

- Positions are whole numbers on a grid and you move one step at a time, so the solver can try everything.
- In dimension `d` you can move along axes 1 to `d`. On every other axis you stay where you are.
- You see and touch only what crosses your slice. Things outside it are still there, and still in the
  same place when you come back.
- There is no gravity and no falling. "Up" is only the name of a direction.

### Why going down helps

**Proposed, and it needs the owner's yes, because the puzzles depend on it.** A slice alone isn't enough.
The 2D slice is part of the 3D one, so any path you can walk in 2D you could also walk in 3D, and going
down would never solve anything.

The fix is your own body. You have width only along the axes you are in, and none along the rest: a line
in 1D, a flat square in 2D, a cube in 3D, a hypercube in 4D. That is what a body of that dimension really
is, and it gives both directions a use:

| Switch | What you gain                                    | What you lose                |
| ------ | ------------------------------------------------ | ---------------------------- |
| Down   | You are thinner, so you fit through narrow gaps  | A direction to move in       |
| Up     | A new direction, so you can go around things     | You are wider, and need room |

- On the grid, your body reaches one cell to each side of you along an axis you are in, and only your own
  cell along any other.
- Going down always works. Going up works only if there is room for the wider body; if not, nothing
  happens and no switch is spent.

## Rooms

**Decided.** There are no mazes. Each level is one open room: platforms floating in space, with gaps, walls
and locked doors. A room is a single puzzle, and you see all of it at once. You get from the start to the
goal.

"All of it" means all of the room in the dimension you are in. What lies outside your slice stays hidden
until you switch or preview.

**Proposed:** some things belong to one dimension, so that you hop between dimensions more than once in a
room. The first idea was a key you see only in 2D and a door that opens only in 3D. Whatever is in the 2D
slice is in the 3D one too, so to stay sound:

- **The key** sits in a slit. In 3D you can see it but are too wide to reach it; in 2D you can pick it up.
- **The door** has its handle off to the side, outside the 2D slice. Only in 3D can you reach it.
- **A gap** is space you can't enter. Nobody falls: you just can't step off the edge. You cross by finding a
  bridge in another direction.

How many hops a room asks for depends on its world: see [Level design](#level-design).

## Puzzle ideas

Talked through with the owner. The body rule above makes each of them work.

- **Slit (3D to 2D).** A wall blocks your cube, but it has a slit too thin for you. Go flat and slide through.
- **Pinhole (2D to 1D).** The same, one dimension down: a line passes through a hole that a square can't.
  In 1D only what is on your line can be in your way.
- **Locked box (3D to 4D).** You are in a closed box. In 4D you step along the fourth axis until the box
  is no longer in your slice, walk past where it was, and step back.

## Rules

**Decided:**

- Each level gives you a limited number of switches.
- Moves are counted. There is no timer.
- Fewer moves and fewer switches earn more stars.

**Proposed:**

- You win when you reach the goal. A level can ask you to arrive in a given dimension.
- Moves and switches are counted apart. A switch isn't a move.
- Stars are measured against the solver's best.
- Undo and restart are always there. Undo gives the switch back.
- Before you switch, you can preview a dimension as a ghost of its slice. Looking is free; only
  switching costs.

## Levels

**Decided.** Each level is a data file: one room, with its objects and where they sit, the start, the goal
and the number of switches. An example of how it could look:

```ts
// Slit: the wall fills x = 4, except for a gap one cell thin at z = 2.
{
  size: [9, 5, 5],
  dimensions: [2, 3],
  start: { at: [1, 2, 1], dimension: 3 },
  goal: { at: [7, 2, 3] },
  switches: 2,
  walls: [
    { from: [4, 0, 0], to: [4, 4, 1] },
    { from: [4, 0, 3], to: [4, 4, 4] },
  ],
}
```

The answer: line up with the slit, go to 2D, slide through, go back to 3D and step across to the goal.
A throwaway solver run while writing this gives 2 switches and 8 moves as the best, and finds no answer
in 2D alone, in 3D alone, or if your body doesn't get thinner.

## Teaching the dimensions

**Decided.** The game teaches the dimensions, by playing and not by reading.

- The first level is 1D: only a line, where you find out left and right for yourself.
- Then comes a wall you can't pass, and the 2D switch lights up.
- Each new dimension opens with a small level of its own and a hint of one line, such as "a square can't
  see up".
- Between worlds there is a short story in the spirit of Flatland (Edwin Abbott's 1884 book about a square
  who meets a sphere). No long text, and our own words and characters.

4D is where people get lost, so it gets a few gentle levels:

1. You only watch: a shape passes through your 3D world, growing and shrinking.
2. You push a slider along the hidden direction and see the shape change, before you ever move in it.
3. You move in it yourself.

A small shadow of the whole 4D object stays on screen, so you always know where it is.

**Proposed:** a teaching level has a single idea in it, and the solver shows it can't be solved without that
idea.

## Level design

**Decided:**

- Difficulty is "chill for the lower level and then tricky later on", in the owner's words.
- Each world ends with a harder boss room.

**Proposed:** five worlds of four rooms each, the fourth being the boss room.

| World | What its rooms are about                                                 | Switch limit                  |
| ----- | ------------------------------------------------------------------------ | ----------------------------- |
| 1D    | Left and right, then timing your moves past things you can't step around | Plenty to spare               |
| 2D    | A wall blocks your line, so you switch up and walk around it             | Plenty to spare               |
| 3D    | Keys in slits that you reach only in 2D, and doors that open only in 3D  | Tight: plan the order         |
| 4D    | The gentle levels above, then stepping around a locked box               | Tight after the gentle levels |
| Mixed | Three or four switches in the right order                                | Tight, the trickiest          |

- "Tight" means close to the fewest switches the solver finds. "Plenty to spare" means well above it.
- In the 1D and 2D worlds you can't get stuck: from anywhere you can reach, the goal can still be reached.
  The solver can check this too.
- A boss room combines what its world taught. It brings in nothing new.
- Bonus rooms in 5D and up unlock after each world.

One thing to get right in the 1D world: on a line, nothing can ever get past anything else, however well you
time it. So the things to time must cross your line and leave it again, like a shape from 2D passing
through. They move one step each time you do, which keeps the game free of a timer and lets the solver
follow them.

## Solver

**Decided.** A solver tries every move and every switch. It proves that each level can be solved and finds
the fewest switches.

**Proposed** checks for every level, run as tests:

- It can be solved within its switch limit.
- The fewest switches, then the fewest moves for that many, are what the level file says.
- It needs its dimensions: take away one the puzzle is about and it can't be solved.

The tests should hold up under mutation testing like the other packages ([mutation-testing.md](mutation-testing.md)).
Worlds with five or more axes grow fast, so bonus levels should be small.

## What you see

**Decided:**

| Dimension | View                                                                                             |
| --------- | ------------------------------------------------------------------------------------------------ |
| 1D        | One glowing line. Things on it are brighter the closer they are                                  |
| 2D        | A flat view from above, like a map                                                               |
| 3D        | A 3D scene, in the same engine as Yatra                                                          |
| 4D        | A 3D slice. Things grow and shrink as they pass through it                                       |
| 5D and up | The same 3D slice, with faint shadows of what lies outside it                                    |

Each switch plays a short animation of the world folding or unfolding.

**Proposed**, to keep it honest and readable:

- In 1D you see only the nearest thing on each side. It hides whatever is behind it.
- A ball of radius `R` whose centre is `w` away along the fourth axis shows as a ball of radius
  `sqrt(R² - w²)`, and disappears once `w` is more than `R`. A straight-sided block doesn't change size: it
  is there, then gone. So levels that teach 4D should use balls.
- When you go down, things outside the new slice fade away. They must not be squashed onto it, which
  would show things that aren't in it.
- Brightness and colour are never the only clue: add a shape or a mark.
- With reduced motion, the fold is a plain fade.
- [design.md](design.md) rules out neon, glows and purple gradients as generic. The glow here is the
  owner's choice and stays inside the play area, in a palette of its own. The page around it follows the
  site theme.

## Controls

**Proposed.** You only get the directions that your dimension has.

| Action                 | Keyboard                  | Phone                            |
| ---------------------- | ------------------------- | -------------------------------- |
| Move on axes 1 and 2   | Arrow keys                | Swipe, or a joystick             |
| Move on axis 3         | W and S                   | Open                             |
| Move on axis 4         | Q and E                   | Open                             |
| Switch dimension       | 1 to 4 (to 8 in bonus)    | A dial you spin                  |
| Undo, restart          | Always on screen          | Always on screen                 |

- The first suggestion was arrows or WASD for all movement. That leaves no keys for the third direction,
  so this table splits them.
- The number of switches left is always on screen.
- Swiping fits a step-by-step grid better than a joystick does.

## Code

- **Decided:** the rules are pure TypeScript in their own `packages/<game>`, with tests. The screen only
  draws what they say. 3D uses Three.js, like Yatra.
- **Proposed:** 1D, 2D and 3D share one Three.js scene, seen by different cameras, and the 4D slicing is our
  own maths.
- **Proposed:** draw it through React Three Fiber. The site's other 3D games use plain Three.js, so this
  would be a new dependency. Plain Three.js would also do.
- Progress saves with the shared solo save (`apps/web/src/lib/game-save.ts`).
- Anything made elsewhere (models, sounds, fonts, pictures) goes in `apps/web/src/lib/credits.ts` in the
  same change, so it shows on `/credits`.

## Open questions

- The name. Then the route and the package name.
- Is the body rule in "Why going down helps" right?
- Are keys and doors that belong to one dimension wanted?
- Modes. The site's rule is that every game can be played without friends, and this one is solo first. Is a
  private room or quick play wanted later, for example a race on the same level?
- Phone controls for the third and fourth directions, and swipe or joystick.
- Moving along axes 5 to 8 in bonus levels.
- React Three Fiber or plain Three.js.
- Is five worlds of four rooms the right size, and is there a daily room?
