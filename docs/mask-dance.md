# Mask Dance

> Status: Playable · Route: `/mask-dance` · Rules package: `packages/mask-dance` · Server room: `apps/game-server/src/rooms/mask-dance`

## Overview

Mask Dance is a rhythm game set at Indra Jatra, the Kathmandu festival where masked Newari dancers perform in the square to a dhime band. The dhime drums and cymbals play. You tap **Dhime** on the drum notes and **Cymbals** on the gold notes as they reach the ring. Good timing makes your masked dancer step, toss the mask, spin and leap, and the crowd goes wild.

Two songs, each on Easy or Normal:

- **Indra Jatra Procession** (100 bpm): a steady walking beat.
- **Lakhey's Chase** (126 bpm): faster and wilder.

Ways to play:

- **Solo:** one dancer, beat your best score.
- **Dance-off on one screen:** two players share a keyboard.
- **Online dance-off:** two players, joined by a room code. A bot dances any empty spot.

All music and art are original, made in code for Khelghar. No recordings are used.

## Requirements

Built:

- Two songs stored as data. The same data drives the music and the beat chart, so you tap what you hear.
- Easy and Normal charts for each song.
- Timing judgment (perfect, good, ok, miss), combo multiplier, crowd meter, accuracy and grade.
- A dance move for every judged note.
- Solo mode with a best score per song and difficulty in `localStorage`.
- Same-screen dance-off for two.
- Online dance-off for two with a room code, server-side judging, and a bot in an empty seat.
- Music synthesised with Web Audio; the audio clock is the game clock.
- Keyboard keys and on-screen pads for phones.
- Colours worked out from the current site theme.
- Reconnect after a dropped connection (30 seconds on the server).

Planned / not built yet:

- Saving results to accounts, coins or XP. `TableHost.finished` is called "the hook for the later coins / XP system", and the server hook only logs.
- A theme block of its own (`games.maskDance`). `look.ts` says to read it there "if the theme system later gets" one.
- Choosing the bot's level online. The table supports three levels, but the room never passes one, so online bots are always `steady`.
- Quick play with strangers. Not in the code.

## Rules

From `packages/mask-dance/src/rules.ts` and `songs.ts`:

**Notes.** Drum notes sit on the dhime's bass strokes (`D` in the pattern). Cymbal notes sit on the bhusya's open crashes (`B`). Other sounds (soft slaps, choked cymbals, taa, horn) are backing only. A drum and cymbal note at the same moment is a **double**.

**Difficulty** (`buildChart`):

- Easy: drum notes only on the beat (every 4th sixteenth step). Notes in one lane are at least 360 ms apart.
- Normal: notes in one lane are at least 140 ms apart.

**Timing windows** (`WINDOWS`), either side of the note:

| Judgment | Window | Points | Accuracy weight | Crowd |
| -------- | ------ | ------ | --------------- | ----- |
| Perfect  | 45 ms  | 300    | 1               | +2.5  |
| Good     | 90 ms  | 200    | 0.7             | +1.5  |
| OK       | 135 ms | 100    | 0.4             | +0.3  |
| Miss     | beyond | 0      | 0               | -6    |

- A tap only hits the next unjudged note **in its own lane**.
- A tap up to 210 ms early (`EARLY_MISS`), beyond the ok window, counts as a miss on that note, so mashing doesn't pay.
- A tap further away than that does nothing.
- A note more than 135 ms in the past with no tap is missed.
- A miss resets the combo.

**Combo multiplier** (`multiplier`): x1, then +0.5 for every 10 in a row, up to x3. Points use the combo before the hit.

**Crowd:** starts at 50, stays between 0 and 100. Mood (`crowdMood`): quiet under 30, watching from 30, cheering from 55, wild from 80.

**Grade** (`grade`): S at 95% accuracy or more with no misses; A from 88%; B from 75%; C from 60%; D below.

**Dance moves** (`danceMove`), in this order:

1. A miss: **stumble**.
2. Every 16 in a row (`LEAP_EVERY`): **leap**.
3. The second half of a double whose partner was hit: **spin**.
4. A cymbal hit: **mask toss**.
5. A drum hit: step left and step right, alternating feet.

**Dance-off winner** (`danceOffWinner`): higher score wins, then longer best combo, else a draw.

There are no house rules or variants beyond Easy and Normal.

## Game logic

**Songs** (`songs.ts`): a `Song` has `id`, `title`, `blurb`, `bpm`, `patterns` and a `plan` of `[pattern, bars]`. Each bar is 16 sixteenth steps per instrument (`dhime`, `bhusya`, `taa`, optional `horn`). Pattern letters: `D`/`d` dhime, `B`/`b` bhusya, `t` taa, `H` horn.

- `songBars`, `songEvents` (every sound by time, for the browser to play), `songLength`, `stepMs`.
- `buildChart(song, difficulty)` returns `Note[]`: `id`, `time` (ms after the music starts), `lane` (`drum` or `cymbal`), `pair` (the double's partner or null).
- From the plans: Indra Jatra Procession is 23 bars (about 55 s); Lakhey's Chase is 25 bars (about 48 s). Tests check each song is between 40 and 90 s.

**A run** (`Run`) is a plain object updated in place: `notes`, `results` (judgment per note), `cursor` and `byLane` (next note per lane), `score`, `combo`, `maxCombo`, `crowd`, `counts`, `foot`, `clock`, `finished`.

Main functions:

- `createRun(notes)`.
- `tap(run, lane, songTime)`: first settles notes that went by, then judges the tap. Returns `{ missed, hit }`.
- `advance(run, songTime)`: marks notes too late to tap as missed.
- `finish(run)`: misses everything left and stops the run.
- `accuracy`, `grade`, `summarize` (to `RunSummary`), `maxScore(notes)`.
- Each judged note gives a `HitEvent` with the judgment, offset, move, combo and points.

There are no clocks in the rules. Callers pass song time in ms.

**In the browser** (`apps/web/src/app/mask-dance/session.ts`): a `Session` runs one song with one or two local dancers, or one local and one remote dancer online. Notes take 2,200 ms (Easy) or 1,750 ms (Normal) to cross the track. `audio.ts` schedules the band with a 200 ms look-ahead, and the audio clock is the master clock, so taps are judged against what the player hears.

**Keys** (`mask-dance-game.tsx`): solo F, D or Left arrow for drum; J, K or Right arrow for cymbals. One-screen dance-off: A/S for player 1, K/L for player 2. On phones, pads under the stage.

**Randomness:** only the bots use it. The server passes `Math.random`.

## Bots and AI

`packages/mask-dance/src/bots.ts`. A bot plays the same chart as a person. `botTaps(notes, level, rng)` makes every tap the bot will make, up front:

- For each note, it may skip it, else it taps near the note time with a rough bell-curve error.
- `relaxed`: spread 70 ms, skips 10% of notes.
- `steady`: spread 45 ms, skips 4%.
- `sharp`: spread 26 ms, skips 1.5%.

Bot names come from `BOT_NAMES` (for example "Old Lakhey", "Dhime Dai"). Bots only appear in the online dance-off, where they always use `steady`. Solo and the one-screen dance-off have no bots.

## Online play

**Room model.** `DanceOffTable` (`packages/mask-dance/src/table.ts`) holds the logic and knows nothing about networks. `MaskDanceRoom` (`apps/game-server/src/rooms/mask-dance/room.ts`) wraps it in a Colyseus room. Two seats (`SEATS = 2`). The room id is a 4-letter code from `claimCode()`. The creator can pass `song` and `difficulty`; otherwise it is Indra Jatra Procession on Normal.

**Stages:** `lobby` -> `playing` -> `results`.

**Flow:**

- People take the first free seat (or a bot's seat in the lobby). Names are cleaned to 16 characters; a clash gets " 2". The first person is host.
- The host can change the song and difficulty (`setSong`) except mid-song.
- Only the host can start (`start`). Others get an `oops`. At start, a bot fills any empty seat.
- The music starts 4,000 ms later (`LEAD_IN_MS`). The view carries `startAt` and `serverNow`, so each browser can line up its own clock.
- Each browser times taps against its own music, in song ms. Taps are batched and sent every 150 ms as `taps { taps: [{ lane, t }] }`, at most 48 per message (`TAP_BATCH_MAX`).
- The server ignores taps more than 300 ms in the future or out of order. It judges the rest with the shared rules.
- The server ticks every 100 ms. For humans it marks notes missed only 800 ms late (`LATE_GRACE_MS`), so late-arriving taps still count. Bots tap on schedule.
- The song ends at its length plus 1,500 ms (`END_GRACE_MS`). Then results and the winner.
- `playAgain` (host, from results) goes back to the lobby. Bots and players who left are cleared.

**What the server decides:** all judging, scores and the winner. Each browser judges its own taps too, for instant feedback.

**State sent** (`table` message, `TableView`): `code`, `stage`, `song`, `difficulty`, `seats` (name, kind, connected, isHost, isYou, `live`), `mySeat`, `startAt`, `serverNow`, `results`, `winner`. `live` has score, combo, crowd, accuracy and the last judgment and move with a `seq` number so screens animate it once. Refusals come as `oops { text }`.

**Hidden information:** none.

**Joining and leaving:** nobody can join mid-song (the table throws). A player who leaves mid-song stays on stage, and the notes they don't tap are missed. If the host leaves, another connected human becomes host. A dropped player has 30 seconds to reconnect; the browser keeps the token in `sessionStorage` (`khelghar:mask-dance:seat`).

**Finished games** go to `onGameFinished` with each seat's score. On a draw both seats are listed as winners. For now that only logs.

## Code map

- `packages/mask-dance/src/songs.ts`: the two songs as bar patterns, song events, song length, chart building.
- `packages/mask-dance/src/rules.ts`: judging, score, combo, crowd, accuracy, grade, dance moves, dance-off winner.
- `packages/mask-dance/src/bots.ts`: bot levels and bot taps.
- `packages/mask-dance/src/protocol.ts`: room name, seats, timings, codes, name cleaning, message and view types.
- `packages/mask-dance/src/table.ts`: `DanceOffTable`, the online dance-off.
- `packages/mask-dance/src/index.ts`: re-exports.
- `apps/web/src/app/mask-dance/page.tsx`: the `/mask-dance` page.
- `apps/web/src/app/mask-dance/mask-dance-game.tsx`: menus, modes, keys, HUD, results, online lobby.
- `apps/web/src/app/mask-dance/session.ts`: runs one song in the browser.
- `apps/web/src/app/mask-dance/stage-view.ts`: PixiJS drawing of the square, temple, crowd, dancers and note tracks.
- `apps/web/src/app/mask-dance/look.ts`: colours worked out from the site theme.
- `apps/web/src/app/mask-dance/audio.ts`: Web Audio synth for the dhime band.
- `apps/web/src/app/mask-dance/use-dance-room.ts`: online room connection, tap batching, reconnect.
- `apps/game-server/src/rooms/mask-dance/room.ts`: the Colyseus room around `DanceOffTable`.

## Tests

Run with `pnpm --filter @khelghar/mask-dance test`.

`packages/mask-dance/src/rules.test.ts`:

- Songs: every pattern line is 16 steps with its own letters; songs last about a minute; the chart only has notes the music plays; Easy has fewer, on-beat, spaced-out notes; doubles point at each other.
- Judging: by distance from the beat; a tap hits only its own lane; far taps do nothing; mashing just before a note costs it; untapped notes are missed and break the combo; a late tap first settles skipped notes; `finish` misses what is left.
- Score, crowd and moves: the multiplier grows every 10 and stops at x3; a perfect run scores the maximum and an S; doing nothing scores nothing and the crowd goes quiet; the move for each kind of hit; a leap every 16 in a row; dance-off winner rules.
- Bots: sharper bots score more, and none is perfect.

`packages/mask-dance/src/table.test.ts`:

- Two people dance and the better dancer wins.
- Taps from the future are ignored.
- A bot fills the empty seat and actually dances.
- Play again goes back to the lobby without the bot.
- Only the host picks the song, and not mid-song.

`apps/game-server/src/rooms/mask-dance/room.test.ts`:

- Two friends join by code; only the host can start; a late joiner is turned away mid-song; taps are judged on the server.

## Open questions and next steps

- Coins, XP and saving scores: the finish hook exists but only logs (`apps/game-server/src/hooks.ts`).
- A `games.maskDance` theme block may come later (`look.ts`).
- Online bot level is fixed at `steady`; no way to choose it yet.
- No quick play or public rooms for Mask Dance in the code.
- The README notes that most games have not been tested on a real phone yet.
