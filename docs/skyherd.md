# Skyherd

You're a shepherd in the sky, on the back of a great bird, and your flock is made of clouds. The valley below is dry. Drive the clouds home and make it rain, and each place you water turns green and stays green.

Route `/skyherd`. Solo, 3D, no server. It keeps its own look in every site theme; panels and buttons use the theme.

## Playing

- **One thumb**: drag to steer. Push the stick right out and she beats hard; nose down, she folds her wings and stoops. Tap to clap.
- **Second thumb** (the wing button): hold to beat, tap to clap.
- **Keys**: arrows or WASD, space to beat, F or Enter to clap, P or Escape to pause. The mouse drags like a thumb.
- She can't crash. Near the ground she pulls herself up, rock knocks her back into the air, and water lets her skim.

### Clouds are animals

| Cloud        | Character                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------- |
| Lamb         | Small, quick and shy. Little water.                                                         |
| Fleece       | The ordinary one.                                                                           |
| Old grey     | Slow to start, slow to turn, minds you less, and carries more than all the rest.            |
| Thundercloud | Three frights and it strikes: a mast, an airship, or you, if you're inside it when it's up. |

- They run from her wings and along with her, so they go where she is flying, and keep trotting for a few seconds after she has passed. Behind the flock she brakes to its pace by herself.
- From underneath she lifts them. High over their heads she hardly troubles them, which is how to get to the far side.
- Calm, they graze apart, follow the one with the bell, drift with the wind, drink at lakes, and wander to anything warm: a thermal, or a fire. Afraid, they bunch.
- Fly through one and it pours for a few seconds. Over ground that wants rain they also rain a little by themselves.
- Pressed together, two become one. A clap inside a big one splits it.
- A hillside combs the rain out of a low one. High in the cold they turn to snow. Dust and a hard sun thin them.
- When there isn't enough water left in the sky, more clouds drift in. A flight can't get stuck.

### The nine flights

1. **First light**: the tarn. Steer, push, fly through.
2. **The old grey**: over the lip to Farrow Steps, lifting from below.
3. **Fire in the pines**: put it out before 60% of the wood is gone. Mirror Lake refills them. Each time it is lost, the wind is a little kinder on the next try.
4. **The Narrows**: down the gorge with a wall of dust behind.
5. **Rustlers**: two airships with nets. Fly through the tow rope to cut it; after two cuts a ship gives up.
6. **Night of the mills**: push thunder over the four masts of Tallowmill and frighten it.
7. **The White Pass**: ride warm air up with the flock and bridge the ravine with snow.
8. **The hungry wind**: it eats clouds. Rain on it, and it coughs them up.
9. **The river home**: the whole valley, top to bottom, with the river following, and the ending.

Each flight has three marks: rain (done), whole flock (no cloud lost) and swift (under the par time). Twelve old shepherds' bells hang in places only a good flier goes. After the ending there is an open sky with no task.

**Today's sky** (after two flights) is one flight a day, the same for everyone, made from the date in Kathmandu: one of four grounds, a herd, two places to water (three on Saturdays), sometimes rustlers, wind or a hard sun.

## Rules (`packages/skyherd`)

Pure TypeScript, fixed steps of 1/60 s. `Game.step(input)` is the only way in; `game.news` says what happened in that step.

- `valley.ts`: reads `valley.bin` (513 x 1025 heights, 4 m apart). The rules, the tests and the picture all read the same file.
- `bird.ts`: flight. `cloud.ts`: the animals (`graze`). `foes.ts`: fire, rustlers, the hungry wind, dust. `game.ts`: one flight, the green grid (16 m cells), rain, goals, marks.
- `flights.ts`: the nine flights as data. `places.ts`: places and bells. `daily.ts`: the day's sky. `world.ts`: what the valley looks like before a flight, and the open sky. `save.ts`: the save.
- `pilot.ts`: simulated players. They get only what the picture shows and steer with the same input as a person, with a delay, a shaky thumb and a wandering aim. Clumsy, average and expert.

### Tuning

The numbers that make herding work, found by watching the simulated players:

- `runX`, `runZ` in `cloud.ts`: a push lasts. Without it a cloud stopped the moment she passed, and an old grey made 2 m/s.
- `hush` in `bird.ts`: she brakes to the flock's pace behind it. Without it she shot through the flock and scattered it.
- `with_` in `cloud.ts`: clouds go partly the way she is heading, not only straight away from her.
- `reach()`: how far she is felt.

`winnable.test.ts` flies every flight with all three players and sixty days of skies. Run it after touching any number. `SKYHERD_DAYS=400 pnpm --filter @khelghar/skyherd test` looks further ahead.

## Picture (`apps/web/src/app/skyherd`)

- `stage.ts`: the scene, the camera, the pictures of the ending. `assets.ts`: loading and freeing.
- `land.ts`: the ground is one draw, rings of grid round the camera lifted by the heights in the shader. Brown and green are painted together and mixed by the green grid. The sun's shadow over the whole valley is worked out when a flight starts (`shadowTops`) and stored as "in shade below this height", so trees, clouds and the bird use it too.
- `clouds.ts`: each cloud is eleven soft blobs (chest, belly, rump, head, ears or horns, legs of mist, tail) moved like an animal's body, and marched as a volume with sunlight dying inside it. Drawn at a third to half size over the scene's depth (`frame.ts`).
- `puffs.ts`: soft cards baked from real volumes lit from three sides, for smoke, dust, spray, flames and the hungry wind. On the low level they make the clouds as well, from the same bodies.
- `birdview.ts`: the bird's skeleton, moved by how she flies (beat, glide, fold, brake, clap); the shepherd leans, crouches and looks about.
- `plants.ts`, `scenery.ts`, `water.ts`, `effects.ts`, `sky.ts`, `look.ts` (the light at each hour), `glsl.ts` (air, shadow and noise shared by every material).
- `quality.ts`: low, medium and high, picked from the device and changeable in settings. The picture gets coarser by itself when frames stay slow, and at the next flight drops a level.

A flight is announced on the page with a `skyherd` event and the stage with `skyherd-stage`, so a browser check can fly through the real controls and read what a frame costs (`stage.cost`). Nothing on the site listens.

## Art and sound

Everything is built by the scripts in `apps/web/scripts/art/skyherd`:

```
run="uv run --with numpy --with scipy --with scikit-image --with xatlas --with fast-simplification --with pillow --with numba --with soundfile python"
out=../../../../public/models/skyherd
$run valley.py $out; $run noise.py $out; $run puffs.py $out
$run ground.py raw; $run bird.py raw; $run props.py raw; $run pack.py raw $out
$run sounds.py recordings ../../../../public/audio/skyherd ../../../../src/app/skyherd/sprite.ts previews
$run beds.py ../../../../public/audio ../../../../src/app/skyherd/sprite.ts
node thumb.mjs bird.json; $run thumb.py bird.json $out/bird-colour-2k.webp ../../../../public/art/skyherd/thumb.webp
```

- `valley.py` lays the valley out along the river, wears it down with rain (520,000 drops) and cuts lakes, terraces, building sites and the ravine. A change moves the ground under every flight: run the tests.
- `bird.py`: after the bearded vulture, with an eagle's fingered wings. Every flight feather and covert is its own piece on the wing bones.
- `props.py`: buildings, mills, masts, the airship, rocks, trees, people and animals. Buildings and rocks wear the tiling surfaces of `ground.py` (CC0 photographs from Poly Haven).
- `sounds.py`: CC0 recordings from freesound.org; it checks each page's licence before fetching, prints the loudness of every effect and what is left of it on a phone speaker, and can write previews.
- `beds.py`: the first full run of `sounds.py` stopped after five backgrounds, before it wrote `sprite.ts`. This works out where every take lies in `effects.mp3` (and checks the silence between them), and makes the other six backgrounds from recordings already on the site, the game's own bell and a hum made in code. Running `sounds.py` to the end replaces all of it.
- `thumb.mjs`, `thumb.py`: the home page picture, drawn from the packed bird without a browser.
- `pack.py` packs uv into 14 bits, stretched over the range each file uses, and the models have no pictures of their own to carry that range. `SPREAD` in `assets.ts` puts it back: after a rebuild that changes the uv layout of the bird, plants or props, work those numbers out again.

## Saves

`localStorage`: `khelghar-skyherd` (flights, marks, bells, the day's sky and the green she has painted) and `khelghar-skyherd-settings`. A broken save is mended piece by piece (`readSave`).

## Accessibility

- Calm camera (on by itself with reduced motion): no shake, roll or stretch, softer lightning, no drops on the lens.
- Everything heard is also seen or said: nets, snags, thunder and the wind have words and arrows. Danger arrows differ in colour and in what the message says.
- Pauses when the tab is hidden.

## Not built

- Saving to the account (the shared solo save would fit).
- A theme key: the valley looks the same in every site theme.
