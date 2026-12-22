# Khelghar design rules

The site should look like a person made it for Nepali players, not like a
generated template. These rules apply to the shared layer (layout, home page,
lobby, game frame) and to every game's own screens. Read them before adding UI.

Reference: the anti-patterns in [Impeccable](https://github.com/pbakaus/impeccable)
by Paul Bakaus (Apache 2.0), which builds on Anthropic's frontend-design skill.
The rules below are our own wording, chosen for Khelghar. Credited on `/credits`.

## What to avoid (it reads as AI-made)

- Emoji as icons or decoration: in headings, buttons, cards, labels, logos. Use
  words. If a picture helps, draw it (SVG or the game canvas), like
  `components/baghchal-board-art.tsx`. Emoji in chat or a player's own text is fine.
- A grid of identical cards with an icon on top, a title and a line of text.
  Prefer lists with hairline rules (`border-line`), spacing and type size.
- Cards inside cards. Boxing every group in a rounded panel.
- Pill-shaped buttons and chips everywhere (`rounded-full`). We use small radii.
- Every button styled as the main one. One primary button per screen.
- Tiny uppercase letter-spaced labels ("YOUR NAME", "ROOM CODE"). Use sentence
  case in `text-sm font-medium text-muted`.
- Generic palette moves: purple or indigo accents, purple-to-blue gradients,
  cyan or neon on dark navy, glows, glassmorphism, gradient text.
- Monospace used to look "techy". Monospace is only for room codes and code.
- Stock copy: "Pick a game and play", "Play now" badges on everything,
  headings repeated by the line under them, vague taglines. Say concrete things:
  names of games, numbers, what happens.
- Centring everything. Left-align text; centre only a single short status.
- Bouncy or elastic motion, animating width/height/margins. Animate only
  `transform` and `opacity`, ease out, and respect reduced motion (globals.css).

## What we do instead

- **Type.** Self-hosted fonts that also cover Devanagari (`apps/web/src/app/fonts.css`):
  Rozha One for headings in Temple Stone and Dhaka, Martel in Himalayan Snow and
  Night, Mukta for body text everywhere and Modern's headings. Headings use
  `font-heading` at normal weight (Rozha has one weight; bold is never faked).
  Show the Devanagari name beside a title where it exists (`GamePage native=`).
- **Colour.** Only theme tokens (`bg-bg`, `bg-surface`, `text-fg`, `text-muted`,
  `bg-accent`, `border-line`...). Each theme has one accent: brass (Temple Stone),
  sindoor red (Modern), marigold on Dhaka red, Himalayan blue, diyo gold (Night).
  Neutrals are tinted, never pure black or white.
- **Controls.** Use `lobbyUi` from `components/lobby/ui.ts`:
  `button` (the one primary, filled accent with a slight pressed edge),
  `secondaryButton` (outlined), `quietButton` (small actions), `chip` (segmented
  choice: the selected option is ink on paper, `bg-fg text-bg`), `input`, `label`.
  Corners: 4 to 6 px. Touch targets at least 40 px tall on phones.
- **Structure.** Group with rules and whitespace. A surface (`lobbyUi.panel`) is
  for something that really is a separate object (a scoreboard, a dialog).
- **Pages.** Every game page uses `<GamePage>` (`components/game-page.tsx`): back
  link, title, one-line blurb, and the full-screen button. Don't write your own header.

## Home page

- Split hero: headline (names real games and the count), one primary button
  (Play Baghchal), a quiet text link to the index, and the shelf picture
  (`public/art/home-shelf.webp`): game pieces from different games standing on
  a ledge the page draws in theme colours, with a mask on the wall above.
- Then "New every day" (games tagged `daily`) and the full index: rows on
  hairline rules, each with the game's thumbnail, name, tagline and ways to play.
- Thumbnails (`public/art/<game>/thumb.webp`, 320 x 240, transparent) are made
  from the sprite atlases by `apps/web/scripts/art/thumbs.mjs` (also the shelf);
  `<GameThumb>` (`components/game-thumb.tsx`) puts one on a theme tile with the
  same ledge along its bottom. That ledge is the home page's one signature
  detail: don't add it elsewhere. A new game gets a line in `PICKS` and a run of
  the script. Keep sprites near their own size (the sheets are 1024 px).

## Full screen

`GamePage` wraps the game in a stage with a Full screen button. Desktop, Android
and iPad use the Fullscreen API on the stage; Safari on iPhone has none, so the
stage covers the viewport instead and the site header hides behind it. Esc or
"Exit full screen" leaves. A game can call `useImmersiveStage(true)` while playing to
lose the top bar and padding and cover the whole screen (Legion Claim does); it must
then draw its own exit button, padded with `env(safe-area-inset-*)`. After the switch a `resize` event fires, so canvases
should size themselves from their container on `resize` (or a ResizeObserver).
Pass `landscape` to `GamePage` only if the game can't be played upright; phones
are then asked to turn sideways (Android only; iOS ignores it). Check your game
in full screen on a phone and a desktop before calling it done.
