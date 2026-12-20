# Chitwan Safari

> Status: Playable · Route: `/safari` · Rules package: `packages/safari` · Server room: `apps/game-server/src/rooms/safari` (`safari`)

## Overview

A calm photo game. You ride a jeep through Chitwan National Park with a camera. Animals step out of the elephant grass, sit in the sal trees and bask by the river; tap where you want the photo. Catch each animal at its best moment (the rhino lifting its head, the peacock fanning its tail) and keep it in the frame. Rarer animals score more. At the end your album is scored and, online, compared with your friends' albums.

Animals are only photographed. Nothing in the game chases, harms or feeds them.

## Requirements

Built:

- Original art drawn in code (PixiJS) and synth sounds (shutter, a chime for a great moment). No outside assets, so no credits entry.
- Only animals that live in Chitwan, each with a short true fact and its Nepali name where we were sure of it. Sources are listed at the top of `packages/safari/src/species.ts`.
- Trails come from a seed, so the same seed gives the same jungle on every device and on the server.
- **Daily safari**: the same trail for everyone on a Nepal date (UTC+5:45), numbered from #1 on 2026-12-19. Your best per day is saved on the device.
- **Free ride**: a new trail every time (solo).
- **With friends**: a private room by code; everyone rides the same trail at the same time and compares albums at the end. The host picks the rules when making the room and can change them before each ride.
- **Quick play** through the shared lobby: strangers fill a jeep of 4; bots top it up after 20 seconds.
- "No friends around? Play bots instead" in a private room fills the jeep to 4 with bot photographers.
- Phone and desktop: tap to shoot on a phone; on a computer aim with the mouse or arrow keys and click or press Space.
- Bot games don't count toward rank (no ranks yet; `onGameFinished` marks bots as `kind: "bot"`).

Not built yet: saving the daily best to the account, coins and XP, a "spotter's book" page of every animal photographed (the count is saved in localStorage as `spotted`).

## Rules

- A ride lasts the trip length. The jungle slides past from right to left; about one animal every 2.4 seconds (about 36 on a normal ride).
- You have limited film. A photo is a frame 240 x 165 scene units (the scene is 1000 x 600) centred where you tapped. The shutter needs 0.35 s between photos.
- A photo counts an animal if at least half of the animal is inside the frame. If several are, the one that scores best is the subject.
- **Score of a photo** = rarity points x framing x timing, rounded to 5.
  - Rarity points: common 100, uncommon 250, rare 500, very rare (the tiger) 1000.
  - Framing (0 to 1): the share of the animal inside the frame, times (1 - half of how far it is from the centre).
  - Timing (0.5 to 1): 0.5 + 0.5 x how close the shot is to the animal's best moment (a bell curve around the peak, width set per animal).
  - Stars: 3 if framing x timing is at least 0.8, 2 if at least 0.55, else 1. "Great moment" when the timing curve is at least 0.75.
- **Album score** = the best photo of each different animal, added up. Ten photos of the same deer count once, so variety wins. Ties: more animals ranks higher.
- Every trail has at least one rhino. About 40% of trails have one tiger, somewhere in the middle of the ride, and it shows for only about 3 seconds.

### Options and defaults (host can change them)

| Option      | Choices                                  | Default             |
| ----------- | ---------------------------------------- | ------------------- |
| Ride length | 60, 90 or 120 seconds                    | 90                  |
| Film        | 8, 12 or 16 shots                        | 12                  |
| Trail       | a new trail each trip, or today's safari | new trail each trip |

Solo always uses the defaults (90 s, 12 shots), so daily scores are comparable.

## The animals

| Animal                | Rarity    | Where                    | Best moment                  |
| --------------------- | --------- | ------------------------ | ---------------------------- |
| Spotted deer (chital) | Common    | grass                    | looks up, ears forward       |
| Wild boar             | Common    | grass                    | stops to sniff the air       |
| Rhesus macaque        | Common    | trees                    | sits up on the branch        |
| Grey langur           | Common    | trees                    | curls its long tail          |
| Peacock               | Common    | grass                    | fans its tail                |
| Kingfisher            | Uncommon  | river (flies past fast)  | dives for a fish             |
| Mugger crocodile      | Uncommon  | river bank               | opens its jaws to cool off   |
| Lesser adjutant       | Uncommon  | river                    | spreads its wings            |
| One-horned rhino      | Uncommon  | grass                    | lifts its head               |
| Gaur                  | Uncommon  | grass                    | turns to face you            |
| Gharial               | Rare      | river (surfaces briefly) | lifts its long thin snout    |
| Sloth bear            | Rare      | grass (briefly)          | stands up on its back legs   |
| Bengal florican       | Rare      | grass (briefly)          | leaps up in its display      |
| Leopard               | Rare      | trees (briefly)          | looks down at you            |
| Bengal tiger          | Very rare | grass (about 3 s)        | looks straight at the camera |

Adding an animal: add it to `SPECIES` with a source in the file header, a pose and a fact; draw it in `drawAnimal` in `apps/web/src/app/safari/jungle-view.ts`; give it colours in `look.ts`. The species test checks every animal fits in the frame.

## Game logic

- `makeTrail(seed, lengthMs)` (`trail.ts`): steps through the ride, picking an animal every 1.7 to 3.1 s, weighted by rarity (common 10, uncommon 5, rare 1.4) and avoiding a band (trees, grass, river) that is still crowded. Then maybe a tiger (40%) replaces the grass animal nearest a random time in the middle of the ride, and a rhino replaces a common grass animal if there is none. Each sighting has its enter and leave times, height in its band, own speed, depth scale, when it is visible (`showAt`/`hideAt`, short for animals with `peek`) and its best moment (`peakAt`).
- `placeAt(sighting, t)` gives where an animal is at ride time t (scroll speed 140 units/s minus its own speed), its fade and how good the pose is. The browser draws from it and the server judges with it.
- `judgeShot(trail, shot)` and `CameraRoll` (`camera.ts`) score photos and enforce film and the shutter. `scoreAlbum` and `compareAlbums` rank albums.
- `botShots(trail, film, skill, seed)` (`bots.ts`): bots know the trail like a guide would, skip some animals, value rare ones first, take one try per common kind, and aim and time with a wobble that shrinks with skill.

## Online play (what the server decides)

- `SafariTrip` (`trip.ts`) runs a trip; the room only wires it to Colyseus and the shared lobby. One trip at a time; the host starts the next one from the results.
- At the start the server picks the seed (random, or `daily:<Nepal date>`) and sends it with the length; everyone draws the same trail. Nothing about the trail is secret.
- Countdown 3.5 s, then the ride. Each photo is sent live as `{ t, x, y }` with the player's own ride time. The server refuses a photo whose time doesn't fit its own clock (0.4 s ahead or 2 s behind), out of film, or too soon after the last; it judges every photo itself and its scores are the ones that count. The browser judges too, only for instant feedback.
- Bots' shots are planned at the start and taken as the ride clock reaches them.
- After the ride (plus 2 s for late photos) everyone is ranked and every player's photos are sent, so albums can be compared; the browser redraws each photo from the trail.
- People who join mid-ride watch and ride next time. Someone who drops keeps their album until the ride ends. Quick-play rooms lock once the ride starts.
- Messages: browser to server `start`, `setRules { rules }`, `shot { t, x, y }` plus the lobby's `startWithBots` and `report`; server to browser `trip` (the `TripView`), `oops`, and the lobby's `lobby` and `voice`.

## Code map

- `packages/safari/src/`: `species.ts` (animals, facts, sources), `trail.ts` (scene, trail generator, positions), `camera.ts` (photo judging, album), `rules.ts` (host options), `daily.ts` (Nepal date), `bots.ts`, `protocol.ts`, `trip.ts`.
- `apps/game-server/src/rooms/safari/room.ts`: the room (shared lobby, `lobbyRoom` in `rooms/index.ts`).
- `apps/web/src/app/safari/`: `page.tsx`, `safari-loader.tsx` (browser only), `safari-game.tsx` (menu, solo, online, album), `jungle-view.ts` (PixiJS scene, animals, viewfinder, photo cut-outs), `look.ts` (colours from the theme, shutter sound), `use-safari-room.ts`, `progress.ts` (localStorage `khelghar-safari`).

## Tests

- `packages/safari/src/safari.test.ts`: species, trail determinism, rhino always and tiger sometimes, visibility, photo scoring (centred and on time beats off-centre or late), album counting, film and shutter, bots, rules, Nepal date.
- `packages/safari/src/trip.test.ts`: a ride with a friend and bots, refused future shots, results, host-only rules, host hand-over.
- `apps/game-server/src/rooms/safari/room.test.ts`: a real room: host sets rules, starts with bots, and the server judges a photo.
