# Dashain Ping

> Status: Playable · Route: `/ping` · Rules package: `packages/ping` · Server room: `apps/game-server/src/rooms/ping`

## Overview

Dashain Ping is a rhythm game about the ping, the tall bamboo swing that goes up in villages during Dashain. The ping swings to the music and reaches the end of its arc on every beat. You tap (or press Space or Enter) on the beat to pump higher. After 30 seconds, your highest swing is your score. The top is 12 m.

Two ways to play:

- **Solo:** beat your own best. The best is saved in the browser.
- **Race online:** one player makes a race and shares the code or a link (`/ping?room=CODE`). Up to 8 players swing to the same beat at once and see each other's heights live. The server judges every tap, so its score is the one that counts.

There are no bots in this game.

## Requirements

Built:

- A 30-second run, with a 4-beat count-in before it.
- Taps judged against the beat: perfect, good, off-beat, and skipped beats.
- Swing height from the swing angle, shown in metres.
- Solo mode with a best score in `localStorage` (key `khelghar:ping:best`).
- Online race for up to 8 players, with a 4-letter room code and a share link.
- The server re-judges every tap and refuses taps whose time doesn't fit its own clock.
- Original music, made as note data and played by the browser (no audio files).
- Swappable tracks: a track can be the built-in synth song or an audio file.
- Space or Enter pumps (unless the player is typing in a box); tapping the picture works too.
- Reconnect after a dropped connection or a page reload (30 seconds on the server).

Planned / not built yet:

- Saving race results to a player's account. The server hook only logs for now (`apps/game-server/src/hooks.ts`).
- Choosing a track. `PingRace` takes a `trackId`, but the room never passes one, and only one track exists.
- Quick play with strangers and bots. Nothing in the code does this for Ping.

## Rules

From `packages/ping/src/swing.ts`:

- The run lasts 30 seconds (`RUN_MS = 30_000`). Time 0 is the first beat after the count-in.
- There is a beat every `60000 / bpm` ms, from 0 up to and including 30,000 ms. At 90 bpm that is 46 beats.
- The swing starts at a small sway of 8 degrees (`START_DEG`) and can't go past 120 degrees (`MAX_DEG`).
- Each tap is matched to the nearest beat.
  - Within 70 ms of the beat (`PERFECT_MS`): **perfect**, +2.5 degrees.
  - Within 140 ms (`GOOD_MS`): **good**, +1.5 degrees.
  - Anything else, or a second tap on a beat already hit: **off-beat**, -3 degrees.
- A beat whose window closes with no tap is **skipped**, -2 degrees.
- The angle never goes below 0 or above 120 degrees.
- Height of the seat = rope length x (1 - cos angle). The rope is 8 m (`ROPE_M`), so 120 degrees gives 12 m.
- Your score is the **highest** point you reached during the run, in centimetres (`peakCm`), not where you ended.
- Ranking (`compareResults`): higher peak first, then more perfect beats, then whoever reached their peak first. Racers with equal results share a place.

There are no house rules or variants.

## Game logic

**`SwingRun`** (`swing.ts`) is one player's run. Main fields:

- `bpm`, `interval`, `beats` (beat times), `runMs`.
- `deg` (current angle), `peakDeg`, `peakAtMs`.
- `time` (everything before this has been judged), `streak`, `bestStreak`.
- `counts` (`perfect`, `good`, `offbeat`, `skipped`), `taps` (accepted taps).

Main functions:

- `tap(t)`: judges one tap. A tap is refused (`accepted: false`) if the run is finished, the time isn't finite, it is before -140 ms, after the last beat's window (`endMs`), or older than what was already judged.
- `advance(t)`: lets time pass. Beats whose window closed without a tap count as skipped.
- `finish()`: judges every remaining beat and returns a `RunResult`.
- `angleAt(t)`: where the seat is for drawing. The swing is at the end of its arc on every beat.
- `scoreTaps(taps, bpm)`: replays a list of taps and scores it. The same taps always give the same score.

`RunResult` holds `peakCm`, `peakDeg`, `peakAtMs`, `finalDeg`, the four counts, `bestStreak` and `taps`.

Everything is deterministic. There is no randomness in this game.

**Clock in the browser.** `apps/web/src/app/ping/audio.ts` uses the Web Audio clock as the game clock. Music is scheduled on it and taps are timed on it (minus the output latency), so the beat you hear is the beat you are judged on.

**Music** (`packages/ping/src/music.ts`):

- `TRACKS` lists the tracks. Each `TrackInfo` has `id`, `name`, `credit`, `bpm`, `countIn` and a `source`.
- A source is either `{ kind: "synth", song }` or `{ kind: "file", url, firstBeatSec }`.
- The only track is "Dashain Ping": 90 bpm, 4-beat count-in, synth source.
- `DASHAIN_PING_SONG`: tonic D4 (MIDI 62), a 64-beat melody (16 bars of 4/4) that loops, a madal-style drum bar of 8 eighth-note steps (`dhin`, `ta`, `ge`), and a drone on Sa and Pa.
- `leadInMs(track)` gives the count-in length. `getTrack(id)` falls back to the first track.

**Music and licence.** The code and README say "Dashain Ping" is an original tune made for Khelghar in a festive Dashain style (bansuri-like flute, madal-style drum, cymbal on every beat, harmonium drone). It is synthesised in the browser. It is not the traditional Malshree dhun and no recording was used. The README says a search for a Malshree dhun recording with a clear free licence (public domain, CC0 or CC BY) on Freesound, Wikimedia Commons and other archives found none (Dec 2026). The credit line under the game comes from the track's `credit` field.

To swap the music: put a recording you own, or one with a confirmed free licence, in `apps/web/public/audio/ping/`. Add it to `TRACKS` with its steady tempo (`bpm`) and where its first count-in beat falls (`firstBeatSec`). Add its source, licence and credit to `apps/web/src/lib/credits.ts`. The swing follows whatever tempo the track says.

## Bots and AI

None. Ping has no bots and no computer opponent. Solo play is you against your own best.

## Online play

**Room model.** `PingRace` (`packages/ping/src/race.ts`) holds the race logic and knows nothing about networks. `PingRoom` (`apps/game-server/src/rooms/ping/room.ts`) wraps it in a Colyseus room. The room id is a 4-letter code (no I or O) from `claimCode()`. Maximum 8 players (`MAX_PLAYERS`).

**Phases:** `lobby` -> `countdown` -> `running` -> `results`. From `results`, the host can start again.

**Flow:**

- The first player to join is the host. Names are cleaned (max 16 characters) and made unique ("Asha 2"). An empty name becomes "Player N".
- Only the host can start (`start`), from the lobby or the results. Anyone else gets "Only the host can start." Racers who left during the last race are dropped at this point.
- Start time = now + 1,500 ms get-ready wait (`getReady`) + the count-in.
- Each tap is sent live as `tap { t }`, with `t` in ms of the player's own run.
- The server checks the tap against its own clock. It refuses taps more than 300 ms ahead (`futureSlack`) or 1,500 ms behind (`pastSlack`). Refused taps only add to a `refused` counter. Accepted taps go into the racer's own `SwingRun`.
- Every 250 ms (`tick`) the server judges beats up to (elapsed - 1,500 ms), since late taps may still arrive, and sends everyone their view.
- The race finishes once that settled time is past 30,200 ms. Results are ranked with `compareResults`.

**What the server decides:** all judging and scores. The browser judges taps too, but only for instant feedback.

**State sent** (`race` message, `RaceView`): `code`, `phase`, `trackId`, `race` (round number), `startsInMs` (during countdown and running), and `racers`. Each `RacerView` has `name`, `isHost`, `isYou`, `connected`, `racing`, `deg`, `peakCm`, `perfect`, `good`, `misses` (off-beat + skipped) and `place` (results only). Refusals come as `oops { text }`.

**Hidden information:** none.

**Joining late:** someone who joins mid-race has `racing: false`. They watch and race next time.

**Leaving and reconnects:** a dropped player gets 30 seconds to reconnect (`RECONNECT_SECONDS`). The browser keeps the reconnection token in `sessionStorage` (`khelghar:ping:seat`). A racer who leaves mid-race keeps their run until the race ends. If the host leaves, the next connected player becomes host.

**Finished games** go to `onGameFinished` with each racer's `peakCm` as the score. For now that only logs.

## Code map

- `packages/ping/src/swing.ts`: beat timing, tap judging, swing angle and height, scoring and ranking.
- `packages/ping/src/music.ts`: track list, the original song as note data, count-in.
- `packages/ping/src/race.ts`: `PingRace`, the online race (phases, host, timers, server-side judging).
- `packages/ping/src/protocol.ts`: room name, max players, room codes, name cleaning, message and view types.
- `packages/ping/src/index.ts`: re-exports the four files above.
- `apps/web/src/app/ping/page.tsx`: the `/ping` page.
- `apps/web/src/app/ping/ping-game.tsx`: the game screen: solo and race tabs, run loop, keys, best score, results.
- `apps/web/src/app/ping/swing-view.ts`: PixiJS drawing of the ping, kites, hills, marigolds and rider. Colours follow the theme.
- `apps/web/src/app/ping/audio.ts`: Web Audio synth for the music and sound effects; the audio clock is the game clock.
- `apps/web/src/app/ping/use-ping-room.ts`: connection to the online race, create/join by code, reconnect.
- `apps/game-server/src/rooms/ping/room.ts`: the Colyseus room around `PingRace`.
- `apps/game-server/src/rooms/index.ts`: registers the room as `ping`.

## Tests

Run with `pnpm --filter @khelghar/ping test`.

`packages/ping/src/swing.test.ts`:

- A beat every 60000/bpm ms, from 0 to the end of the run.
- Perfect, good and off-beat judging by distance to the nearest beat.
- Only one tap counts per beat.
- Taps out of order or outside the run are refused.
- The swing goes higher with hits and lower with misses and skipped beats.
- The angle stays between 0 and the top.
- A fully perfect run (46 beats) reaches the top, 12.0 m; an all-good run doesn't.
- Button mashing scores worse than steady late taps.
- Same score however the taps are fed in.
- The swing is at the end of its arc on every beat.
- Ranking order: height, then perfect beats, then who got there first.
- Music data: whole notes inside the loop, no overlaps, 8-step drum bar, positive tempo; count-in length; unknown track id falls back.

`packages/ping/src/race.test.ts`:

- Only the host can start, and there is a count-in before the run.
- Each racer is scored from their taps and the highest swing ranks first.
- Taps whose time doesn't fit the server's clock are refused.
- A late joiner watches, then races next time.
- The host role passes on when the host leaves; a leaver's run is kept until the end.
- At most 8 players.

`apps/game-server/src/rooms/ping/room.test.ts`:

- Two players race over a real room: only the host can start, both tap along to the beat by their own clocks, and the server ranks the player who hit every beat first.

## Open questions and next steps

- Saving scores to accounts: `apps/game-server/src/hooks.ts` only logs. Its comment describes the plan (check the Better Auth session in `onAuth`, write scores to Postgres).
- Track choice in the room is not wired up, and only one track exists.
- No quick play, no bots and no public rooms for Ping in the code.
- The README notes that most games have not been tested on a real phone yet.
- The Art, music and fonts intro in `apps/web/src/lib/credits.ts` names the mask dance songs but does not mention the Ping tune. The tune's credit shows under the game instead. Whether the Credits page should list it is unknown from the code.
