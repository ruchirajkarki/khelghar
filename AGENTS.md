# Khelghar: agent instructions

Khelghar ("house of games") is a fun side project: a website of Nepali-flavoured browser mini games, played alone, against bots, or online with friends. It may go public later.

Full product plan (games, rules, progression): https://claude.ai/artifact/Rc5JDT3qZC7Jgnry9r5EGx

## Stack

- pnpm monorepo. Next.js (App Router, TypeScript) site in `apps/web`.
- Accounts: Better Auth (email + password; Google when keys are set) on our own Postgres via Drizzle.
- 2D games render with PixiJS; 3D games, if any, will use Three.js / React Three Fiber.
- Online play: a separate Node realtime server in `apps/game-server` (Colyseus). The Next.js app never holds long-lived connections.
- Code lives in a private GitHub repo `khelghar`. Hosting comes later on the owner's VPS (`ktm`) for both the site and the game server. Domain planned: khelghar.dev (GitHub Student Pack).

## Layout

```
apps/web/            Next.js site; one route per game (/baghchal, /rmcs, /langur-burja, /draw-guess, /akshar, /mask-dance)
apps/game-server/    Colyseus 0.18 server; one room per online game under src/rooms/<game>, registered one line each in src/rooms/index.ts
packages/<game>/     pure TypeScript rules per game, with tests (no rendering, no network)
packages/themes/     shared theme system (board, pieces, colours, fonts, sounds)
```

## Rules for working here

- Each game has a doc at `docs/<game>.md` (index: `docs/README.md`). Read it before changing that game, and update it in the same change when rules, logic or behaviour change. A new game starts with a new doc.

- Game rules live only in `packages/<game>`: pure functions (legal moves, apply move, scoring, win check). Both the browser and the game server import them; the server is the authority online.
- Each side/seat is a pluggable player (human, bot, or remote), so AI opponents and bots slot in without touching rendering.
- No hardcoded visuals in games: read everything from the current theme. 5 themes for now: Temple Stone (default, earthy and traditional), Modern, Dhaka, Himalayan Snow, Night.
- Hidden information (chits, dice rolls, the word to draw) is decided on the server and never sent to clients that shouldn't see it.
- Every game ships with tests for its rules package; keep `pnpm install`, typecheck, build and tests green.
- Visual style the owner wants: earthy and traditional, not childish.
- Credits: the site is going public. Any outside asset, data set, word list, text sample, image, font, sound or music that a game uses must be added to `apps/web/src/lib/credits.ts` (shown on `/credits`) in the same change, with who made it, where it came from, its license and what we changed. Only use material whose license allows a public site; when unsure, leave it out and ask the owner. Licensed data that must stay separable (like the LGPL word lists in `packages/word-puzzle/data`) lives in its own `data/` folder with the license text and a README of source and changes. Code, art and music made for Khelghar need no entry.

## Using themes

- Theme data lives in `packages/themes` (`@khelghar/themes`): `THEMES`, `getTheme(id)`, and the `Theme` type (ui colours, fonts, board, pieces, highlights, sounds, plus per-game piece looks under `games.<game>`).
- Page colours come from CSS variables set by the theme. In Tailwind use the theme tokens, never raw palette colours: `bg-bg`, `bg-surface`, `bg-surface-2`, `text-fg`, `text-muted`, `bg-accent`, `text-accent-fg`, `border-line`, `ring-line`, `text-danger`, `font-heading`.
- In client components, `useTheme()` (from `apps/web/src/components/theme/theme-provider.tsx`) gives `{ theme, setThemeId, soundOn }`. Canvas renderers take the `Theme` object and redraw on change (see `apps/web/src/app/baghchal/board-view.ts`).
- Sounds are synth recipes in the theme, played with `playSound()` from `apps/web/src/lib/sound.ts`. No audio files.
- The chosen theme is saved in localStorage (`khelghar-theme`); an inline script applies it before paint. Saving it on the account comes later.
- To add a game's pieces to themes, add a key under `games` in the `Theme` type and fill it in for every theme.

## Game categories

- Every game has one entry in `apps/web/src/lib/games.ts` (`GAMES`). Give it `tags` from `CATEGORIES`: `solo`, `friends`, `board`, `party`, `puzzle`, `daily`, `rhythm`, `coop`.
- Add `solo` whenever the game can be played alone (solo mode or bots fill the seats). The home page shows a "Plays solo" badge and filter chips from these tags.
- Need a new category? Add it to `CATEGORIES` (id + label); keep the list short.

## Docker and hosting

- `docker compose up -d --build` from the repo root runs everything: `postgres` (data in the `pgdata` volume), `migrate` (runs Drizzle migrations, then exits), `web` (Next.js standalone, port 3000), `game-server` (Colyseus, port 2567) and `livekit` (voice, ports 7880, 7881/tcp, 50000-50100/udp).
- Settings live in a root `.env` copied from `.env.example`. `PUBLIC_*_URL` values are baked into the browser code at build time, so rebuild `web` after changing them.
- Dockerfiles: `apps/web/Dockerfile` (targets `runner` and `migrate`) and `apps/game-server/Dockerfile`, both built from the repo root. LiveKit config: `deploy/livekit.yaml`.
- Builds use `pnpm install --frozen-lockfile`: after changing any package.json, run `pnpm install` so `pnpm-lock.yaml` is current.
- A new server-side app gets its own Dockerfile and compose service the same way. Don't deploy without the owner's go-ahead.

## Games

1. Baghchal: tigers and goats. Two players on one screen now; play vs computer and online later. Rules engine: `packages/baghchal`. Repeated positions are banned after all goats are placed; a side with no legal move loses (house rule).
2. Raja Mantri Chor Sipahi: 4 players online, room codes, bots fill seats. The Mantri guesses the Chor; host picks 5, 10 or 15 rounds (default 10). Built: rules `packages/rmcs` (also the shared message types in `protocol.ts` and the bots), room `apps/game-server/src/rooms/rmcs`, screens `apps/web/src/app/rmcs`. Each player gets only `viewFor(state, seat)`; bots get the same view. Role chit colours live in `look.ts`.
3. Langur Burja: Dashain dice game, play points only. Online (room codes, server rolls, bots fill seats) or solo vs 3 bots in the browser; 5/10/15 rolls, 1000 starting points, richest wins.
4. Draw and guess, route `/draw-guess`: 3 to 8 players online, no bots. Rules, word list (English and romanised Nepali answers; keep it family-friendly) and drawing ops in `packages/draw-guess`; room `apps/game-server/src/rooms/draw-guess`. The server picks the word and checks guesses; guessers only get the word once they guess it or the turn ends. Board is a plain 2D canvas; pen colours in `look.ts` (same in every theme, since everyone must see the same drawing).
5. Nepal quiz battle: 2 to 8 players online by room code (no bots), route `/quiz`. 10 multiple-choice questions, 15 s each; a right answer scores 1000 down to 500 by speed; scoreboard after each question and at the end. Host picks a category (Geography, History, Festivals, Food, Sport, Wildlife, Everyday Nepal, Guess the language) or Mixed. Rules, views and the question bank are in `packages/quiz` (`bank/<category>.ts`); room `apps/game-server/src/rooms/quiz`. The server sends the question text only when it opens and the answer only after it closes (`viewFor`). Every question names the page it was checked against; facts must be confirmed from a source you actually read, and language samples must be our own short phrases checked against openly licensed references (Wiktionary, Wikivoyage, Wikipedia), never copied from sites that aren't openly licensed. No song lyrics or quote completions; no contested political topics. Hooks only: `QuestionSource` for player-submitted questions later, `onGameFinished` for coins/XP. Limbu samples use the bundled Noto Sans Limbu font.
6. Akshar: the daily Nepali word puzzle, solo, no server, route `/akshar`. Same word for everyone each day by the Kathmandu date; 6 tries; words are 3 aksharas. Tiles are aksharas, not code points (`splitAksharas` in `packages/word-puzzle`). Colours: correct, present, "base" (same consonant in that place, different vowel sign) and absent, from `theme.games.akshar`. Answers are hand-picked and must be headwords of the ne_NP Hunspell dictionary (LGPL 2.1); `guesses.ts` is generated, don't edit it by hand. Stats and progress in localStorage. Never call it Wordle (trademark).
7. Dashain Ping: bamboo swing rhythm game, route `/ping`. Tap (or space) on every beat to pump; perfect/good taps add height, off-beat taps and missed beats take it away; 30 s run, highest swing (peak height, max 12 m) wins. Solo (best saved in localStorage) or online race for up to 8 by room code. Rules, scoring, the `PingRace` table and the music as note data are in `packages/ping`; room `apps/game-server/src/rooms/ping`. Online, each browser times taps on its own audio clock and sends run-ms taps live; the server judges them itself and refuses taps whose time does not fit its own clock (basic anti-cheat). Music is an original synth tune in a festive Dashain style (`apps/web/src/app/ping/audio.ts` plays it); never add a recording unless its licence is confirmed. Tracks are swappable via `TRACKS` in `packages/ping/src/music.ts` (synth song or audio file with bpm and first-beat time). Scene colours follow the theme id (palettes in `swing-view.ts`, no `games.ping` theme key yet).
9. Mask Dance: a Newari mask dance rhythm game, route `/mask-dance`. Tap Dhime (drum) and Cymbals in time to original dhime band music (dhime, bhusya, taa and a pwanga-style horn, synthesised in `audio.ts`, no recordings); hits make the masked dancer step, toss the mask, spin (doubles) and leap (every 16 in a row); the Indra Jatra crowd's mood follows your timing. Solo, dance-off on one screen (A/S vs K/L), or online dance-off for 2 (room codes; a bot dances an empty spot). Rules, songs as pattern data, bots and the `DanceOffTable` are in `packages/mask-dance`; room `apps/game-server/src/rooms/mask-dance`. Online, each browser judges taps against its own music clock and sends song-ms taps; the server re-judges them and keeps the real scores. Colours come from the theme via `look.ts` (no `games.maskDance` theme key yet). The audio clock is the master clock; there is no audio-delay setting yet.
10. Everest Climb: a co-op climb up the South Col route, route `/everest`. Four roles, one per seat: oxygen carrier (seat 0), rope fixer (1), medic (2), guide (3). Each day everyone votes push on / rest / set up camp (camps only; majority wins, the guide breaks ties) and may use their role: hand a spare oxygen bottle, fix ropes on the next hard section (Icefall, Lhotse Face, Yellow Band, Hillary Step), treat frostbite or sickness. From the South Col up everyone needs a bottle a day. A climber at 0 strength turns back (shown as helped down, never as dying) and their role's supplies go with them. Win: anyone on the summit within 18 days. The weather for the whole climb is decided at the start by the server and is secret; only the guide's view (`viewFor`) carries the next two days, and a bot guide says it in chat. Route data with sources in `packages/everest/src/route.ts` (order checked against Alan Arnette's route guide; summit 8,849 m); keep names and order accurate. Rules, bots and the `EverestTable` are in `packages/everest`; room `apps/game-server/src/rooms/everest` (private by default; `{ quick: true }` rooms are public for quick play and lock once the climb starts). Solo runs the same table in the browser with 3 bots. Mountain drawn in PixiJS (`mountain-view.ts`), colours from the theme via `look.ts` (no `games.everest` theme key yet). Balance check: simple bots summit about 40% of the time; keep it a challenge but winnable.
12. Tihar Lights: a calm solo logic puzzle (Hashiwokakero-style), route `/tihar-lights`, no server. Houses show how many light strings must reach them; strings run straight across or down to the next house, one or two per pair, never crossing, and every house must join into one neighbourhood. When a house has exactly its number its diyo lights. Rules, generator and solver in `packages/tihar-lights`: `generate(seed, difficulty)` grows a puzzle and keeps it only if the solver proves exactly one answer, so the same seed gives the same puzzle on every device. Difficulties gentle/easy/medium/hard/expert (5x5 to 13x13). Daily puzzle by the Kathmandu date (`nepalDateKey`, UTC+5:45), puzzle #1 = 2026-12-19, easy Sun/Mon, medium Tue-Fri, hard Saturday. Endless level path (`levelPuzzle(n)`, stages in `STAGES`). Hints come from the stored answer. Progress, streak and unfinished work in localStorage (`khelghar-tihar-lights`). Look and sounds from `theme.games.tiharLights` (`packages/themes/src/tihar-lights.ts`); the night scene is PixiJS (`scene-view.ts`). The page renders only in the browser (`tihar-lights-loader.tsx`) because it reads the date and saved progress.

## Progression (planned, not built)

- Coins: pay to join a table, winner takes the pot; free daily bonus, challenges, rescue top-up; rewarded ads capped at about 5 a day, never mid-game.
- Never sell coins or let them be cashed out for real money.
- XP and levels (every game gives XP, wins give more); levels unlock themes.
- Seasonal per-game ranks (Bronze, Silver, Gold ... up to Bagh); only games against real people count toward rank.

## Owner preferences

- Ask the owner before deploying, buying anything, or changing hosting.
- Keep this file up to date when decisions change.
