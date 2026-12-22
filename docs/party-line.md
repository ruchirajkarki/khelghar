# Party Line

You run the only telephone switchboard in Kettle Gap, a small mountain town with one road and one mine, for seven nights in the winter of 1953. Everyone's secrets pass through your hands. Route `/party-line`, solo, in the browser, no server.

Status: playable. The town, its people and the mine are made up.

## How it plays

- A lamp lights over a hole when somebody lifts their telephone. Drag either plug of a free cord up to it (or tap the hole) and they say who they want. Put the cord's other plug in that person's hole and it rings.
- People ask the way people do: "the doctor", "my sister", "whoever has the truck". Each hole has a name on it. If you wait, or tap the ticket, they say it again and always name the label.
- When they hang up the cord's lamp turns red. Take the cord down to use it again. There are three cords on Monday and Tuesday, then four.
- **Listening.** Flip the key in front of a cord to hear the two people on it. The key clicks: while somebody is speaking nobody notices, in a silence they do, and they stop saying anything useful. You have one headset, so answering somebody else closes the key.
- **Meddling.** Nothing asks you to choose. Put a caller through to the wrong person, leave them waiting, pull their cord, or plug one cord into two lines nobody asked you to join: both phones ring, and each thinks the other rang.
- **The last night.** The mine floods and every cord falls out. Plug in whoever Tob Reed needs and open every key at once, so the whole town is on one line.
- Pace: Busy, or Relaxed (people talk slower, wait more than twice as long, and fewer lamps light at once). It can be changed while paused.
- Rest a finger (or the pointer) on a label to read that person's card, with anything you've overheard about them.
- Keyboard: the letter on each label, Space to listen, left and right arrows to move to the next conversation, Backspace to take a cord down, P to pause.

## Story

Two things run under the ordinary calls.

- **Number Two.** The water behind the shaft called Number Two is going to break through. The manager, Mr Crane, knows. Tob Reed, the foreman, will call off Sunday's shift if he gets two reasons out of four: Joe Pasco about the wet props, Agnes Bray about her brown creek, the engineer's letter read out, or Mr Crane himself.
- **The letter.** Joe finds it in the office bin on Tuesday and can read it by Thursday if you put him through to at least one reading lesson. On Friday Miss Lind wants to show it to Mr Crane. If she does, it's gone. Otherwise she rings the Inspector on Saturday; the constable's book works too.

Around them: two sisters who don't speak, a man who rings the hotel and only breathes, Nils alone at the pass, the doctor who may be on the wrong side of it on Sunday, Nell Reed's baby, and who gets the only truck.

Someone who does the job properly and never listens gets "The long way up". Endings, first match wins:

| Ending              | When                                                 |
| ------------------- | ---------------------------------------------------- |
| Nobody rang         | 40% or more of all calls went nowhere                |
| A click on the line | you were heard listening five times or more          |
| Three days          | on Sunday not everyone who was needed got the call   |
| The long way up     | the shift went down (fewer than two reasons)         |
| High and dry        | the shift was called off, but nobody can prove why   |
| Every lamp lit      | the shift was called off and the letter is on record |

The last page lists what you did that led there, and what became of everyone.

## Code

- `packages/party-line`: `town.ts` (sixteen lines, people, facts), `script.ts` (every call, wrong number, join and the last call, as data), `shift.ts` (one night: `startShift`, `tick`, `act`; deterministic), `world.ts` (what the town remembers; the save), `endings.ts`, `bots.ts` (players for the tests).
- `apps/web/src/app/party-line`: `party-line-game.tsx` (screens and controls), `read-board.ts` (turns a night into tickets, hints and spoken lines), `board-view.ts` (Three.js scene, dragging, lamps), `rope.ts` (the cords), `sounds.ts`, `progress.ts`.
- Between Tuesday and Saturday, nine ordinary calls are picked from fourteen by the winter's seed.
- Save: localStorage `khelghar-party-line`, the town at the start of each night. You can go back to any night; what came after is forgotten. A damaged save keeps the nights before the damage.

## Changing the script

- `A` is whoever rang, `B` whoever picked up. End a line with `#fact` to make it worth overhearing.
- A call's `nudge` must contain the label of the person wanted (a test checks), and lines stay under about 110 characters.
- Run `pnpm --filter @khelghar/party-line test`. The bots only read what they're told. They check that nobody can get stuck, that a slow newcomer keeps up, that every secret can be overheard, that all six endings are reachable, and that the best one is reached using only things overheard first.

## Art and sound

- Models are built in code in Blender: `apps/web/scripts/art/party-line-models.sh` writes `board.glb`, `room.glb` and `town.glb` to `public/models/party-line` (shade baked into vertex colours, no textures). Sizes at the top of the `.py` file and of `board-view.ts` must match.
- `apps/web/scripts/art/party-line-thumb.py` renders the home page picture.
- Sounds are cut from real recordings by `apps/web/scripts/art/party-line-sounds.py`. All are CC0 or public domain and are credited in `lib/credits.ts`. The voices are four people reading aloud, cut shorter than words, shuffled and muffled.
- The room keeps its own colours in every site theme.

## Ideas for later

- A second winter with other people's troubles.
- Ordinary nights without a story, for the fun of the board.
