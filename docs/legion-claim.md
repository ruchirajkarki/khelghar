# Legion Claim

Real-time 30-level necromancer-style open-arena crowd assimilation battler set in a `4800×4800` living battlefield.

## Core rules

- **Start alone at Level 1:** You spawn as a lone Lv 1 Commander in _The Forgotten Fields_ alongside 6–12 AI Rival Commanders roaming, fighting neutrals, ambushing each other, and merging across the map.
- **Total Assimilation:**
  - Defeated regular units enter `CONVERTING` (`0.6 s`) and rise in the killer's faction colours (with Soul Decay `75% → 60% → 45%` if repeatedly flipped during the same fight).
  - Killing a **Rival Commander** immediately flips their entire surviving army to the killer.
  - Killing a **Neutral Mini-Boss** (`boss_01`–`boss_05`) spawns 3 converted units of its reward tier.
  - If the **Player Commander** falls, a 3-second zoom-out cinematic plays as your surviving army marches away under your killer.
- **30-Level Exponential Hierarchy:** `HP(L) = round(100 * 2.25^(L-1))`, `DMG(L) = round(18 * 2.10^(L-1))` across 6 visual tiers (_Forgotten_, _Steel_, _Arcane_, _Ascended_, _Mythic_, _God Tier_). One Level 2 Militia defeats five Level 1 Thralls.
- **3-to-1 Merge / Ascend** (or 5-to-1 Hardcore): Fuses identical non-commander units into `Level N+1` and scales the Commander up automatically.
- **Landmarks:** Ascend Shrines (hold 3 s to promote +1 level, 45 s CD), Cracked Battle Pillars (solid kiting obstacles), Bone Piles (periodic neutral spawners), Ancient Ruin Arches, Dead Gnarled Trees.

## Code map

- `packages/legion-claim/src/types.ts` — domain types.
- `packages/legion-claim/src/levels.ts` — all 30 unit levels, 5 neutral mini-bosses, rival presets, tier colours.
- `packages/legion-claim/src/sim.ts` — deterministic 20 Hz simulation, spatial hash grid, soft separation, Rival Bot AI (`SCAVENGE`, `HUNT`, `AMBUSH`, `FLEE`, `MERGE`), assimilation & merging.
- `packages/legion-claim/src/rules.test.ts` — Vitest suite (`pnpm --filter @khelghar/legion-claim test`).
- `packages/legion-claim/src/predict.ts` — `CommanderMotion`: where to draw your Commander between sim steps (see "Speed and controls").
- `apps/web/src/app/legion-claim/arena-view.ts` — PixiJS 8 renderer: camera, effects, edge arrows, automatic quality.
- `apps/web/src/app/legion-claim/unit-layer.ts` — pooled unit sprites; `marker-textures.ts` — rings, badges and bars drawn once into one picture.
- `apps/web/src/app/legion-claim/joystick.ts` — floating joystick; `action-button.tsx` — fight buttons that work with any finger.
- `apps/web/src/app/legion-claim/terrain.ts` — ground chunks as sprites; `terrain-bake.ts` paints them, in `terrain-worker.ts`.
- `apps/web/src/app/legion-claim/sprites.ts` — loads the atlases (half size on touch devices).
- `apps/web/src/app/legion-claim/audio.ts` — Web Audio synth for conversion chimes, merge anvil chords, heavy crits, and war-horn army takeovers.
- `apps/web/src/app/legion-claim/legion-claim-game.tsx` — Minimap, Top-5 Leaderboard, HUD, controls, and pre/post-match screens.
- `docs/legion-claim-sprite-prompts.md` — 25 animated sprite sheet prompts (300+ frames) for Gemini.

## Balance and feel tuning (2026-12-21)

- **Opening grace:** rivals leave the player alone for the first 90 s (`PLAYER_GRACE_SECONDS`). They only fight back in direct contact and avoid neutrals near the player's spawn. After that, at most 2 rivals may hunt the player at once.
- **Early ramp:** rival damage against the player's legion starts at 55% and ramps to full over 240 s (`rivalDamageRamp`). The player's Commander takes 70% damage, and no single hit can take more than 35% of any Commander's max HP.
- **Level gap:** each level above the target adds 15% damage (max 1.6x), and each level below cuts damage by 30% (min 0.25x), via `levelGapMultiplier`. This keeps the PRD power rule: 1 Lv 2 Militia beats 5 Lv 1 Thralls.
- **Neutrals are territorial:** short aggro (105 px, bosses 150 px) until provoked. They deal half damage to Commanders.
- **Smarter rivals:** wounded bot Commanders (below 40% HP) retreat to regen. They also route around bosses and neutrals more than one level above them.
- **Auto-merge** is on by default for everyone; Shift toggles it for the player.
- **Feel:** the renderer interpolates between fixed 20 Hz sim steps, and the camera follows the interpolated Commander with frame-rate independent smoothing. Zoom changes in quantized steps, and shake is rare and gentle. Walk animation is driven by on-screen speed with hysteresis. The packer aligns every animation on a shared, foot-anchored canvas with one scale per unit, so walk cycles no longer slide or pulse.

## Big arena update (2026-12-21)

- **World:** 9600x9600 (`WORLD_SIZE`, 4x the area). All landmark offsets scale by `WORLD_SCALE`. The Courtyard radius is `COURTYARD_RADIUS`.
- **Commanders:** 24 rivals by default (lobby: 12 / 24 / 36, max `MAX_RIVALS` = 40), on three rings. Everyone, you included, starts with 3 Thralls. Until 6 min into a conquest match, fallen rivals are replaced every 8 s by fresh warlords marching in from the quietest edge. Late arrivals come in stronger (`addRival` power).
- **Camps:** 38 neutral warband camps (rings of Lv 1, 2, 4 and 6) muster packs of 5-8 neutrals. Cleared camps re-muster 45-70 s later when no army is standing on them, one level tougher after 4 min. Bots march on camps they can take when nothing else is in sight.
- **Auto-merge crowd floor:** auto-merge only fuses while the army stays at least `AUTO_MERGE_KEEP` (15) followers, and always above 90. Manual merge (E) still fuses on demand.
- **Spawn safety:** bosses, Lv 3+ roamers and tough camps that land within 1300 px of the player spawn are mirrored to the far side.
- **Caps:** 420 neutrals, 1800 total units. A sim step costs about 0.5 ms with 25 commanders.
- **Terrain (`apps/web/src/app/legion-claim/terrain.ts`):** 1024 px chunks are painted in a web worker as you come near, at most 56 kept (30 on touch devices). Each chunk is a bilinear biome field (lush rim, steppe, ash ring, flagstone Courtyard with mosaic rings and moss, radial and ring roads, boss scars, trampled camps, shrine plazas) plus grass, flower, pebble, crack and cobble strokes and grain, with scattered props on top. Props use painted `deco_*` / `prop_camp` art from `atlas-terrain` when present (prompts: `docs/legion-claim-terrain-prompts.md`). Cloud shadows, floating dust and embers, a vignette, unit ground shadows, and animated campfires sit above.

## Fun pass (2026-12-21)

- **No shrinking zone:** a Shadow Fog was tried and removed at the owner's request (2026-12-21). Bots instead drift toward the centre when wandering, so armies keep meeting.
- **Claim streaks:** each claim within 3 s of the last extends the streak. Streaks give up to +25% move speed (momentum), and milestones (5/10/20/30/50/75/100) fire `streak` events with big popups and sound.
- **Bounty:** the strongest living rival is marked (★, gold ring, gold arrow). Claiming their Commander grants +5 elite troops one level below their best.
- **Rise again:** `respawnPlayer` can be used up to 2 times per match. You return at a quiet spot inside the zone with half your best level and 3+ followers, and get 30 s of no hunting (`playerSafeUntil`).
- **Readability:** level badge outlines show green = prey, amber = even, orange/red = danger (vs your best level). Enemy Commanders carry a pulsing army-power halo. Edge arrows point to the 5 nearest Commanders (same colours) and the bounty.
- **Pace:** conversion takes 0.35 s, Surge cooldown is 7 s, and the auto-merge crowd floor rises from 15 to 50 over the match (`autoMergeKeep`).

## Music and sound (2026-12-21)

All audio is CC0 from OpenGameArt; sources and authors are in `apps/web/public/audio/legion-claim/CREDITS.md` (2.5 MB total, MP3 for Safari support). The engine is `apps/web/src/app/legion-claim/audio.ts` (`legionAudio`).

- **Music:** "Raiders March" (roaming) and "Medieval: Battle" crossfade equal-power on combat intensity, which is driven by sword hits within 900 px of your Commander (rises in ~1 s, falls over ~5 s). The Music chip toggles the score, and the site sound switch mutes everything.
- **Combat:** swings (low level), slashes (cleave / Lv 4+) and clashes (crits / Lv 12+) are positional. Volume falls off to silent at 1500 px and pans left/right. There are at most 7 combat voices at once, rate-limited, with +/-8% pitch variation.
- **Moments:** a war horn opens the match, sounds for your commander kills (lower when you fall), bounties and victory. Claims chime higher as a streak builds, streak milestones add coins and a ring, merges and shrines play an ascend spell, Surge unsheathes a sword, bosses and distant commander deaths roar, and UI toggles click.

## Speed and controls (2026-12-22)

**Nothing heavy on the page's own thread while playing**

- Ground chunks are painted in a web worker, nearest first and before you reach them. A blurry picture of the whole world lies underneath in case you outrun it. Without `OffscreenCanvas` the page paints them itself, one per frame.
- Unit rings, badges and health bars are tinted sprites from one picture. Never go back to a `Graphics` or `Text` per unit: rebuilding hundreds of them every frame was a large part of the old stutter. Unit nodes, effects and popups are pooled.
- `stepMatch` reuses its grid and lists. Changes meant only for speed must leave a seeded match identical.
- Quality adjusts itself: when frames stay slow the canvas resolution drops, then clouds and dust go. A step that doesn't help is undone.
- Touch devices load half-size atlases (`*-half`, 2.4 MB instead of 6.4 MB, a quarter of the graphics memory). After `pack-legion-claim.mjs`, always run `node apps/web/scripts/art/half-legion-claim.mjs`.

**Loading.** Pictures start loading when the page opens. A match shows a loading screen, with the sim standing still, until the pictures, the ground around you and the graphics card are ready. The drawn stand-in figures only appear if loading fails and the player chooses "Play with simple figures".

**Controls**

- Your Commander is drawn between the current step and the predicted next one, so steering shows on the next frame. Surprises (a shove, a turn mid-step) are blended away. `predictCommander` shares the movement formula with `stepMatch`; keep it that way.
- The joystick belongs to the finger that started it, reaches full speed at 38 px and trails the finger past 52 px.
- Fight buttons use `ActionButton` (acts on `pointerdown`). Browsers send `click` only for the first finger, so a plain `onClick` button is dead while the other thumb steers.
- Right-click changes formation for a mouse only; a long press used to trigger it on phones.

**Full screen.** During a match the page calls `useImmersiveStage(true)`, so the arena covers the whole screen on every device; Menu and the exit button sit inside the arena.
