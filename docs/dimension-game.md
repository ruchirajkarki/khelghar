# The dimension game (working title): game design document

> Status: Design, with a rough prototype outside the repo · Route, rules package and final name: not chosen · Server room: none planned

From design talks with the owner on 25 and 26 December 2026.

**How to read this.** Every section is marked:

- **[Decided]** The owner said it or agreed to it.
- **[Proposed]** A design suggestion the owner hasn't confirmed. Ask before building on it.

A line with its own mark goes by that mark.

## 1. High concept

**[Decided]** the idea; the wording, and slipping out by being thinner (see 4.2), are **[Proposed]**.

> One room. Four ways to exist in it. You are locked in as a cube, but a line could slip out.

A sci-fi puzzle game about Nova, a spark of light that keeps finding one more direction nobody believed in, and about
changing what you are to follow it. Every level is one open room adrift in deep space, and
that room is real in 1D, 2D, 3D and 4D at once. Fold yourself down to a line or unfold into the fourth
dimension, and the same room becomes a different place with a different way out. You get only a few folds,
so the puzzle is knowing which one, where and when. (A **fold** in this document is one switch of dimension, up or
down.)

| At a glance |                                                                                       |
| ----------- | ------------------------------------------------------------------------------------- |
| Genre       | Spatial puzzle, one room at a time                                                    |
| Modes       | Story levels, and free play in an open world. Solo first; playing with others is open |
| Setting     | Deep space, abstract sci-fi. No Nepali theme                                          |
| Size        | About 50 handmade levels at first, maybe more than 1000 later                         |
| Pressure    | None from the clock. Moves and folds are counted, time is not                         |
| Platform    | Browser, on phone and desktop                                                         |

### Design pillars

1. **The maths is the magic. [Decided]** Everything you see and do follows from real geometry. If a trick
   can't happen in a real slice of space, it isn't in the game.
2. **Think, then fold. [Decided]** Folds are few. The best moment is the pause before you spend one.
3. **Down is as strong as up. [Decided]** Losing a dimension is a power, not a punishment.
4. **Teach with rooms, not words. [Decided]** The player finds each rule by using it.
5. **Quiet awe. [Proposed]** The game is calm and never scolds. The wonder comes from watching space open.

## 2. Story

### 2.1 Premise

**[Decided]** You are Nova, a tiny spark of light, and you live on a single line. Everything you know is
ahead of you or behind you. You have never heard of "up". (In the doc and the game, Nova is "he".)

Then a crack appears. Through it, for a moment, you see a world that is flat and wide. You push, and level by
level you get through.

Every world you reach believes it is the whole universe. Every world has a Keeper at its edge who wants things to
stay as they are. And every time, you find one more direction.

**What it is about [Proposed]:** curiosity, and how small a world feels only after you have left it. The Keepers
aren't villains. They are afraid.

### 2.2 The four acts

**[Decided]** The shape of the story, the Keeper of the Line, the flat creatures and the ending. **[Proposed]** The
world names, and everything in italics.

| Act | World        | What happens                                                                                             | Who guards the edge                                                     |
| --- | ------------ | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| 1   | 1D, the Line | A crack shows Nova something that is neither ahead nor behind                                            | The Keeper of the Line, who wants everyone to stay put                  |
| 2   | 2D, the Flat | Flat creatures think 2D is everything, and laugh at the idea of more                                     | *The Keeper of the Flat, who has drawn a border and calls it the end*   |
| 3   | 3D, the Deep | *Creatures proud of their depth, sure that nothing can be hidden from them*                              | *The Keeper of the Deep, who locks things in boxes and trusts the lids* |
| 4   | 4D, the Open | *Nova sees the old worlds from outside, each one thin as a page.* Nova finds the one who built the walls | The Builder                                                             |

### 2.3 The ending

**[Decided]** The walls were never prisons. They were cradles. The Builder made them to keep each world safe until
its creatures were ready, and they open only for someone curious enough to push.

Then the last choice is yours: **tear every wall down, or leave a crack for the next spark.**

**[Proposed]** Neither answer is the right one, and the game doesn't judge. Each has its own short last scene, and
each leaves its mark on the level map: the borders between worlds dissolve into light, or one thin bright crack
stays in every wall. You can come back and choose again.

### 2.4 How it is told

**[Decided]**

- **A comic for every new world.** When Nova breaks into a dimension, a short comic-style scene plays.
- **One or two lines before every level.** Each room has its own small reason: something he saw, something he found,
  someone in the way, and an end point to get to.
- Never long text.

**[Proposed]**

- **The panels obey the world.** The comic for the Line is one thin strip. In the Flat it becomes a full page, in the
  Deep the panels gain depth, and in the Open a figure in one panel reaches into another.
- **You set the pace.** Tap for the next panel, or skip. Seen scenes can be replayed from the map.
- **The line before a level is a small hook,** such as "Something is humming behind that wall". It hints at the
  mood, never at the answer, and the room starts without waiting for a tap.
- **The rules are the story.** The flat creatures laugh because they really can't see up. What a creature says about
  its world is always true of that dimension.
- **You never fight.** A Keeper's boss room is the Keeper's argument that nothing lies beyond. Solving it is your
  answer.
- **An echo.** The first room of a new world shows the Keeper you just passed, looking through the crack.
- Generated levels (see 7.7) can't each have a line written by hand. They share short chapters instead.

The idea of worlds with fewer dimensions goes back to Flatland, Edwin Abbott's 1884 book. The characters, places
and words here are our own.

### 2.5 Nova

**[Decided]** Nova is a small glowing creature. He is not fully human, and he is never just a box. Each world gives
him a new form:

| World | What he is                                      |
| ----- | ----------------------------------------------- |
| 1D    | A dot of light                                  |
| 2D    | A flat shape, as if cut from paper              |
| 3D    | A solid little figure                           |
| 4D    | A shimmer who seems to be in two places at once |

**[Proposed]** How to make him one character in four bodies:

- **The same three marks everywhere:** the ember glow in his chest, two bright eyes and a small trailing wisp of light.
  In 1D there is only the glow, and it still blinks.
- **He acts out what the player feels.** He leans towards the goal, peers into slits, looks up the first time there is
  an up, and sits down when you stop to think. He never taps his foot at you.
- **He grows up.** The dot is shy, the paper shape is cheeky, the figure is brave, the shimmer is calm.
- **His size tells the truth.** The rules in 4.2 give him a width of three cells along every axis he is in, so his glow
  or body fills that width. A soft outline on the grid shows it whenever a gap is near, so the player can judge what
  he fits through.
- **Seen from above in the Flat,** he lies on the plane like a cut-out on a page, with his face towards you.
- **"Two places at once" is real.** In 4D his body reaches one step each way along the hidden direction, so faint
  copies of him stand in the slices next to yours.

## 3. Core loop

**[Proposed]**

1. **Look.** The whole room is in view in the dimension you are in. Find the goal and what blocks it.
2. **Peek.** Preview another dimension as a ghost, for free, and see what would change.
3. **Plan.** Pick the spot and the order. Folding in the wrong place wastes the fold.
4. **Fold.** Spend a switch. The room folds or opens around you.
5. **Move.** Slip through, step around, reach the goal.
6. **Collect.** Nova finds a piece of the map and the way ahead lights up. Come back for the stars: fewer moves,
   fewer folds.

The feeling to aim for, in order: "that's impossible", "wait, what if I were flat", "of course".

## 4. Mechanics

### 4.1 The world is one, the view is a slice

**[Decided]** There is one world with up to eight axes. Everything in it has a position with one number per
axis. The dimension you are in decides which slice of it you see and move in. A switch changes the slice; it
never loads another level.

**[Proposed]** details:

- Positions are whole numbers on a grid and you move one step at a time, so the solver can try everything.
- In dimension `d` you can move along axes 1 to `d`. On every other axis you stay where you are.
- You see and touch only what crosses your slice. The rest is still there, and in the same place when you
  come back.
- There is no gravity and no falling. "Up" is only the name of a direction.

### 4.2 Your body is the key

**[Proposed, and it needs the owner's yes, because the puzzles depend on it.]** The prototype uses this rule.

You have width only along the axes you are in, and none along the rest. To the rules you are a line in 1D, a
flat square in 2D, a cube in 3D and a hypercube in 4D. On screen you are Nova, who fills that space (see 2.5).
That is what a body of that dimension really is, and it turns every fold into a trade:

| Fold | What you gain                                   | What you give up             |
| ---- | ----------------------------------------------- | ---------------------------- |
| Down | You are thinner, so you fit through narrow gaps | A direction to move in       |
| Up   | A new direction, so you can go around things    | You are wider, and need room |

Without it, going down would never solve anything: the 2D slice is part of the 3D one, so any path you can
walk in 2D you could also walk in 3D.

- On the grid, you reach one cell to each side along an axis you are in, and only your own cell along the rest.
- Going down always works. Going up works only where the wider body fits. If it doesn't, nothing happens and no
  switch is spent.

### 4.3 Folds, moves and stars

**[Decided]**

- Each level gives you a limited number of switches, about three.
- Moves are counted. There is no timer.
- Fewer moves and fewer switches earn more stars.

**[Proposed]**

- You win when you reach the goal. A level can ask you to arrive in a given dimension.
- Moves and switches are counted apart. A switch isn't a move.
- Three stars: one for solving the room, one for few moves, one for few switches, set by the solver's best.
- Undo and restart are always there. Undo gives the switch back.
- Peeking is free. Only switching costs.

### 4.4 The puzzle vocabulary

**[Proposed]** Rooms are built from a small set of pieces, and the depth comes from combining them. The slit,
the pinhole and the locked box were talked through with the owner.

| Piece          | What it does                                                   | What it asks of you                                          |
| -------------- | -------------------------------------------------------------- | ------------------------------------------------------------ |
| Wall           | Blocks your line or your plane                                 | Unfold and go around                                         |
| Slit           | A gap too thin for a cube                                      | Line up with it, fold to 2D, slide through                   |
| Pinhole        | A gap too thin for a square                                    | Line up twice, fold to 1D, thread it                         |
| Narrow beam    | A bridge one cell wide                                         | Become a line to cross it                                    |
| Gap            | Space you can't enter. Nobody falls: you just can't step off   | Find a bridge in another direction                           |
| Key in a slit  | You can see it in 3D but are too wide to reach it              | Go flat to pick it up                                        |
| Door           | Its lock hangs outside the 2D slice                            | Be in 3D to reach it                                         |
| Crossing shape | Enters your slice and leaves again, one step for each of yours | Time your move by counting                                   |
| Locked box     | Closed on every side in 3D                                     | Step along the fourth axis until it is gone, walk, step back |
| Ball           | Grows and shrinks as you move along the fourth axis            | Read it like a gauge of where you are                        |

The first idea was a key seen only in 2D and a door that opens only in 3D. Whatever is in the 2D slice is in
the 3D one too, so the key hides by being out of reach, not out of sight.

## 5. Controls

**[Proposed]** You only ever get the directions your dimension has. The other buttons rest, dimmed, and wake
as you unfold.

| Action               | Keyboard               | Phone                |
| -------------------- | ---------------------- | -------------------- |
| Move on axes 1 and 2 | Arrow keys             | Swipe, or a joystick |
| Move on axis 3       | W and S                | Open                 |
| Move on axis 4       | Q and E                | Open                 |
| Switch dimension     | 1 to 4 (to 8 in bonus) | A dial you spin      |
| Peek                 | Hold a key             | Hold a button        |
| Undo, restart, hint  | Always on screen       | Always on screen     |

- The first suggestion was arrows or WASD for all movement. That leaves no keys for the third direction, so
  this table splits them.
- Swiping suits a step-by-step grid better than a joystick does.

## 6. Onboarding

**[Decided]** The game teaches the dimensions, by playing and not by reading.

- **You wake as Nova, a spark on a line.** No menu lesson, no text. There is left and there is right, and you find both.
- **Then something you can't pass.** The 2D switch lights up for the first time.
- **Every dimension opens the same way:** a small room of its own and a hint of one line, such as "a square
  can't see up".
- **Between worlds, Nova's story moves on** (see 2.4). A few seconds, never a wall of text.

4D is where people get lost, so it is taught in three beats:

1. **Watch.** A shape passes through your 3D room, growing and shrinking. You do nothing.
2. **Touch.** You push a slider along the hidden direction and see the same shape change under your thumb.
3. **Move.** Only now do you step into it yourself.

A small shadow of the whole 4D object stays on screen, so you always know where it is.

**[Proposed]** A teaching room holds a single idea, and the solver shows it can't be solved without that idea.

## 7. Progression and level design

### 7.1 Room philosophy

**[Decided]** No mazes. Each level is one open room: platforms floating in space, with gaps, walls and locked
doors. One room, one puzzle, all of it visible at once. The player should never be lost, only stumped.

"All of it" means all of the room in the dimension you are in. What lies outside your slice stays hidden until
you switch or peek.

### 7.2 The journey

**[Decided]** About 50 levels to start with. Every dimension ends with a boss of its own.

**[Proposed]** The split into four worlds, and what each one is about:

| World | Levels   | The world in one line         | What its rooms teach                                    | Boss room                                                                                      |
| ----- | -------- | ----------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 1D    | 1 to 10  | "There is only ahead"         | Left and right, keys and doors, timing what crosses you | **10, the Keeper of the Line:** carry a key down a line that shapes keep crossing              |
| 2D    | 11 to 20 | "Step aside"                  | Going around walls, then thinning to a line             | **20, the Keeper of the Flat:** walls to go around and pinholes to thread, in the right order  |
| 3D    | 21 to 30 | "Look up"                     | Over and under, slits, keys out of reach, locks up high | **30, the Keeper of the Deep:** a vault whose key lies in a slit and whose lock hangs overhead |
| 4D    | 31 to 50 | "The walls were never closed" | Watch, touch, move; locked boxes; then all four mixed   | **50, the Builder:** a sealed vault that takes every dimension to open                         |

- This replaces the first idea of five worlds with four rooms each. The mixed world is now the second half of 4D.
- Bonus rooms in 5D and up are rare treats that unlock after each world. That they are rare is **[Decided]**.

One thing to get right in the 1D world: on a line, nothing can ever get past anything else, however well you
time it. So the things to time must cross your line and leave it again, like a shape from 2D passing through.
Ten rooms is also a lot for a line, so that world needs enough ideas or fewer rooms.

### 7.3 Rewards

**[Decided]** Finishing a level always unlocks something. In each level Nova finds a **map piece**, and it lights up
on the map. When he has all the pieces of a world, its boss door opens.

**[Proposed]**

- The piece is found in the room, at the goal. Taking it is the moment the level is won.
- Each piece shows a bit of the world's own picture, so a finished world is also a finished image.
- Stars never lock anything. They are for pride.
- Since a boss needs every piece of its world, no room may be a dead stop: hints can take anyone through, and a room
  solved with hints gives its piece all the same.

### 7.4 The level map

**[Decided]** The levels sit on one long path that you scroll up and down, with a stretch for each dimension. You
always see where you have been, where you are and that there is more ahead. The look is our own: the scrolling path
is a common pattern, but no art, names or layout come from another game.

**[Proposed]** The map is Nova's journey, drawn. You start at the bottom and climb, and the path itself obeys
the world it runs through:

| Stretch      | What the path does                                                                                          |
| ------------ | ----------------------------------------------------------------------------------------------------------- |
| **The Line** | A single straight thread of light. Nothing beside it, because there is no beside                            |
| **The Flat** | The thread starts to wander left and right across a plane seen from above, past the homes of flat creatures |
| **The Deep** | The path lifts off the plane, climbs around great solids and passes behind them                             |
| **The Open** | Pieces of the path fade out and return a little further on. Shapes along it swell and shrink as you scroll  |

- **Rooms** are points of light on the path. Solved rooms show their map piece, lit, and carry their stars, the next one pulses slowly, and
  the ones ahead are faint.
- **Nova** rests on your newest room and travels to the next when you solve it.
- **Borders** are walls right across the map, each with its Keeper, a crack and the boss door, which fills in as pieces
  are found. Beating the boss widens the crack, and
  the view pushes through into the next world. That first crossing is a big moment, so give it space.
- **What lies past the border** shows only as a glimmer. The player should wonder.
- **Bonus rooms** in 5D and up hang off the path on side threads.
- **Opening the game** puts you at your newest room. When you scroll away, one small button brings you back.
- **Nothing but puzzles stands in the way:** no lives, no waiting, nothing to buy.
- It works by finger, wheel and keyboard, and each room is a real button with its number and stars read out.
- The path is built from data and drawn one stretch at a time, so it can grow from 50 rooms to 1000 without slowing
  down.

### 7.5 Difficulty curve

**[Decided]** "Chill for the lower level and then tricky later on", in the owner's words. Easier rooms come
before anything like the prototype's rooms 6 and 7.

**What the prototype showed.** The [prototype](https://claude.ai/artifact/1f7eu65oxD8B3iSmFnn8JV) is a private
page with eight rooms, from 1D to a 4D boss. The owner played to about room 6 or 7 and tried the boss: "the game
is quite good, but I think it is really hard right now". The hard part was "the puzzle itself", not the
controls.

| Prototype room      | Fewest switches (limit) | Fewest moves | Why it spikes                                                              |
| ------------------- | ----------------------- | ------------ | -------------------------------------------------------------------------- |
| 6 Thread the needle | 2 (3)                   | 24           | The first pinhole, and you must line up for it before you ever see it work |
| 7 The sealed box    | 1 (3)                   | 17           | The first 4D room, with no gentle ones before it                           |
| 8 Boss              | 3 (3)                   | 37           | Every idea at once, and no spare switch                                    |

Rooms 6 and 7 had switches to spare and were still too hard. The answer isn't more switches. It is meeting each
idea alone first.

**[Proposed]** The curve is a staircase, not a ramp. It climbs through a world, peaks at the boss, then drops
so the player can breathe.

| Stretch         | Switches needed | Spare switches | Feeling                       |
| --------------- | --------------- | -------------- | ----------------------------- |
| 1D world        | 0               | None needed    | Curious, safe                 |
| 2D world        | 1 to 2          | 2              | "Oh, that's clever"           |
| 3D world        | 1 to 3          | 2, later 1     | Planning before touching      |
| 4D, first half  | 1 to 2          | 2              | Wonder first, then confidence |
| 4D, second half | 3 to 4          | 1              | Everything I know, at once    |

**[Proposed]** Rules for whoever builds rooms:

- **One new thing at a time.** A new idea arrives alone, gets two or three easy rooms, and only then meets
  another idea.
- **One dial at a time.** From one room to the next, raise one of these: a new idea, more switches, or less to
  spare.
- **No dead ends early.** In the 1D and 2D worlds, no place you can get to cuts you off from the goal. Only running
  out of switches can, and undo gives those back.
- **Bosses are exams, not surprises.** A boss combines what its world taught, brings nothing new, and leaves at
  least one spare switch.
- **Reward the climb.** The first room after a boss is easy again.

### 7.6 Hints

**[Decided]** When you have been stuck for a while, the hint button lights up. Nothing opens by itself: asking
is the player's choice.

**[Proposed]**

- **When it lights up:** after a minute of play without getting closer to the goal, by the solver's count, or
  after two restarts of the same room. Time away from the tab doesn't count, and this clock is never shown.
- **How it helps:** first a nudge about the idea ("You are too wide for this gap"), then the next step. The
  prototype only had the next step.
- **When the room can't be finished** from where you are, the hint says so and offers undo.
- A room solved with a hint still counts, and the next one opens.

### 7.7 The road to a thousand

**[Proposed, for later]** The first 50 rooms are made by hand. After that, rooms are generated from rules, as
Foldlands does for its daily maps ([foldlands.md](foldlands.md)):

- A generator builds a room around chosen ideas, such as a slit and a locked box.
- The solver throws away rooms that can't be solved, or that can be won without those ideas.
- It sorts the rest by difficulty: fewest switches, fewest moves, how many ideas, how many wrong turns.
- How people do on the first 50 shows whether that sorting matches what feels hard.

### 7.8 Free play

**[Decided]** A separate mode beside the levels: one big open world where you can go anywhere and switch to any
dimension. You start from a big world map.

**[Proposed]**

- **The fantasy:** the levels ask "can you?". Free play asks "what's over there?".
- **One continuous place.** The Line, the Flat, the Deep and the Open are the same world seen in different ways, now
  joined up. A thread on the ground in the Deep turns out to be the Line, with its people still on it.
- **No limits.** Switches and moves aren't counted, and nothing can be lost.
- **Reasons to wander:** small scenes with creatures from the story, hidden lights, shortcuts that exist in only one
  dimension, and views worth stopping for.
- **The world map** is this place seen from far away, with the parts you have visited lit. Tap a lit landmark to go
  there.
- **It unlocks after the first boss.** By then the player knows how to switch.
- **Build it last.** It needs far more world, art and testing than any level, so the 50 levels come first and free play
  reuses their pieces.

One thing to settle: if free play opens after the first boss and allows every dimension, players meet 4D long before
its gentle lessons. Either it opens with only the dimensions Nova has reached, or it opens later.

## 8. Art direction

### 8.1 Vision

**[Decided]** Sci-fi, with clean lines, glowing shapes and the feel of deep space. The owner asked for graphics that
feel "really realistic" and "really nice". Full realism is too heavy for a browser game, so the target is **polished,
stylized art with high-fidelity light**: rich lighting, soft shadows and smooth animation. The look is our own. The
prototype's rough look belongs to the prototype only. Don't carry it over.

**[Proposed]** The picture to hold in mind: **a small living light in a vast, quiet, beautifully made place.** The
realism is in how light behaves, not in how much detail there is: glass bends it, stone soaks it up, dust catches it.
Few objects, perfectly made, and one thing worth looking at.

### 8.2 Style and materials

**[Proposed]**

- **Light and surface carry the realism.** Every material reacts to Nova's glow in its own way, and every object sits
  on its shadow.
- **Shapes** are pure geometry with fine bevels, so every edge catches a thin line of light. No panels, bolts
  or pipes: this is space as an idea, not a spaceship.
- **Walls** are thick smoked glass. You sense what is behind them and still read them as solid.
- **Platforms** are pale, matt stone-like slabs with a faint engraved grid, so steps can be counted by eye.
- **Nova** is the one warm living thing. Everything else is hard and still; he is soft and always moving a little. His
  four forms are in 2.5.
- **Creatures and Keepers** belong to their world: strokes on the Line, cut paper in the Flat, solid stone and glass in
  the Deep.
- **The goal** is a doorway of light that turns slowly.

### 8.3 Palette

**[Proposed]** Dark, with one warm voice. Colour always means something:

| Role             | Colour                       | Also told by                      |
| ---------------- | ---------------------------- | --------------------------------- |
| Space            | Warm black, dusty green haze | Slow drift of fine dust           |
| Platforms, walls | Bone white, smoked grey      | Matt slab, clear glass            |
| Nova             | Ember orange                 | The only thing with a living glow |
| Goal             | Pale mint                    | A slowly turning ring             |
| Keys and locks   | Amber                        | Matching cut-out shapes           |
| Hidden direction | Chalk white                  | Dashed outlines, never solid      |

- No purple-to-blue gradients and no neon on navy: [design.md](design.md) rules them out as generic.
- The glow is the owner's choice for this game and stays inside the play area. The page around it follows the
  site theme.
- Colour and brightness are never the only clue.

### 8.4 Lighting

**[Proposed]** **Nova is the lamp.** His light reaches only along the directions he has, so the light itself
teaches the dimension:

- **1D:** it runs down the line and fades, which is why near things are bright and far things dim.
- **2D:** it spreads as a pool across the plane, and walls throw long flat shadows.
- **3D:** it fills the room, and slits cut bright blades through the glass.
- **4D:** it touches what is about to enter your slice, so shapes begin to glimmer before they arrive.

Shadows are soft and move with him, so his light also shows how far away things are. A soft, cool light from far away
keeps every platform readable. The puzzle must never be lost in the dark.

### 8.5 How each dimension looks

**[Decided]**

| Dimension | View                                                            |
| --------- | --------------------------------------------------------------- |
| 1D        | One glowing line. Things on it are brighter the closer they are |
| 2D        | A flat view from above, like a map                              |
| 3D        | A full 3D scene, in the same engine as Yatra                    |
| 4D        | A 3D slice. Things grow and shrink as they pass through it      |
| 5D and up | The same 3D slice, with faint shadows of what lies outside it   |

**[Proposed]** The camera follows the idea: level with the line in 1D, straight above in 2D, a slow
three-quarter view in 3D and 4D. The whole room always fits the screen.

What keeps it honest **[Proposed]**:

- In 1D you see only the nearest thing on each side. It hides whatever is behind it.
- A ball of radius `R` whose centre is `w` away along the fourth axis shows as a ball of radius `sqrt(R² - w²)`,
  and is gone once `w` is more than `R`. A straight-sided block doesn't change size: it is there, then gone. So
  rooms that teach 4D use balls.

### 8.6 The fold: signature effect

**[Decided]** Every switch plays a short animation of the world folding or unfolding.

**[Proposed]** This is the shot people will remember, so it gets the most care. It lasts about half a second,
and a tap skips it.

- **Folding down.** The room takes a breath in. The direction you are losing closes like a fan, its light draws
  back into Nova, and he flattens with it: figure to paper, paper to dot.
- **Unfolding up.** Nova stretches first, as if waking. A thin seam of light opens along the new direction. The room swings out of it, edges first,
  then surfaces, then light, and dust drifts into the new space.
- **Into 4D.** The camera holds still while everything else moves: shapes swell, slip through each other's
  places and settle. Outlines of the near slices linger as chalk dashes.
- **No room to unfold.** Nova pushes against what blocks him, that surface flares, and nothing is spent.

When you go down, whatever lies outside the new slice fades away. It must not be squashed onto the slice, which
would show things that aren't there.

Smaller moments **[Proposed]**: a ripple in the grid under each step, a key that dissolves into Nova's glow, a lock
that opens like an iris, and a solved room that unfolds once more by itself, just to be looked at.

### 8.7 Interface

**[Proposed]** Quiet and thin, at the edges. The room is the interface.

- **Always in view:** switches left, moves, undo, restart, hint.
- **Switches left** are small folded shapes, one for each. Using one unfolds it and it fades.
- **The dimension dial** is the one bold control: a line, a square, a cube and a cube within a cube. The ones
  this room doesn't use are dimmed.
- **The fourth-direction strip** shows the room as a row of slices with yours marked. It appears only in 4D.
- **The hint button** lights with a slow pulse when you are stuck. It never bounces or nags.
- **The level map** has its own design in 7.4 and shares the game's light, glass and dust.
- Text is plain and in sentence case. Buttons and the page frame use the site's shared controls.

### 8.8 Quality bar

**[Proposed]**

- A still from any room should look good enough to hang on a wall, and a new player should be able to point at the
  way out of it.
- It runs smoothly on a cheap phone, with light baked into the rooms where it doesn't need to move. When it still can't
  keep up, dust goes first, then reflections, then soft shadows. Shapes, edges
  and light on the path never go.
- With reduced motion, the fold is a plain fade and nothing drifts.
- Before all the rooms are built, one room and Nova's four forms are finished to this level and shown to the owner.

## 9. Audio direction

**[Proposed]** Sound tells you which dimension you are in with your eyes closed.

- **Music grows with space.** 1D is a single held note. 2D adds a second voice. 3D opens into a full, slow chord
  with depth around it. 4D bends that chord, as if heard from inside.
- **Nova** has a voice without words: small warm tones that grow richer in each world.
- **The fold** is the signature sound: glass, breath and one low note. It falls going down and rises going up.
- **Steps** are soft ticks, tuned to the music, with a pitch for each direction.
- **Refusals** are a dull tap, never a buzzer.
- **The map** hums with the music of the world you are looking at, and one blends into the next as you scroll.
- **Solving** lets the whole chord ring once, then leaves silence.

The site's rules hold: original music only, or a licence that is confirmed and credited. The game plays just as
well on mute.

## 10. Technical notes

- **[Decided]** The rules are pure TypeScript in their own `packages/<game>`, with tests. The screen only draws
  what they say. 3D uses Three.js, like Yatra.
- **[Proposed]** All dimensions share one Three.js scene, seen by different cameras, so the fold is one
  continuous movement. The 4D slicing is our own maths.
- **[Proposed]** Draw it through React Three Fiber. The site's other 3D games use plain Three.js, so this would be
  a new dependency. Plain Three.js would also do.
- Progress saves with the shared solo save (`apps/web/src/lib/game-save.ts`).
- Anything made elsewhere (models, sounds, fonts, pictures) goes in `apps/web/src/lib/credits.ts` in the same
  change, so it shows on `/credits`.

### 10.1 Level data

**[Decided]** Each level is a data file: one room, with its objects and where they sit, the start, the goal and
the number of switches. An example of how it could look **[Proposed]**:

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

The answer: line up with the slit, go to 2D, slide through, go back to 3D and step across to the goal. A
throwaway solver gives 2 switches and 8 moves as the best, and finds no answer in 2D alone, in 3D alone, or if
your body doesn't get thinner.

### 10.2 Solver

**[Decided]** A solver tries every move and every switch. It proves that each level can be solved and finds the
fewest switches.

**[Proposed]** Checks for every level, run as tests:

- It can be solved within its switch limit.
- The fewest switches, then the fewest moves for that many, are what the level file says.
- It needs its dimensions: take away one the puzzle is about and it can't be solved.
- In the 1D and 2D worlds, the goal can be reached from every place, given a switch or two.

Crossing shapes move one step each time you do, so the solver can follow them. The tests should hold up under
mutation testing like the other packages ([mutation-testing.md](mutation-testing.md)). Worlds with five or more
axes grow fast, so bonus rooms should be small.

## 11. Open questions

1. The game's name. Then the route and the package name.
2. Is the body rule in 4.2 right? The prototype uses it, but the owner hasn't been asked about the rule itself.
3. Is 10 levels each for 1D, 2D and 3D and 20 for 4D the right split, and is there a daily room?
4. Do the art direction in section 8 and the map in 7.4 match the picture in the owner's head?
5. Are the key in a slit and the 3D-only lock wanted?
6. Do hints cost a star?
7. When does free play open, and with which dimensions? See 7.8.
8. Modes. The site's rule is that every game can be played without friends, and this one is solo first. Is a
   private room or quick play wanted later, for example a race on the same room?
9. Phone controls for the third and fourth directions, and swipe or joystick.
10. Moving along axes 5 to 8 in bonus rooms.
11. React Three Fiber or plain Three.js.
