# Legion Claim - Terrain Prop Sprite Prompts

The arena floor (grass, steppe, ash ring, cobbled Courtyard, roads, boss scars) is painted procedurally, so it needs no art. These two **optional** sheets replace the procedural props scattered on top of it, and the warband camp sprite. Without them the game draws vector props.

Save the outputs to `art-src/gemini/legion-claim/` with these exact names (`.png`, `.jpg`, `.jpeg` or `.webp`), then run:

```bash
node apps/web/scripts/art/pack-legion-claim.mjs
```

The packer cuts the grid, strips the magenta, writes `atlas-terrain.webp/.json`, and the game picks the props up automatically.

**Important for every prompt:** seen from a **top-down 3/4 view** (the same camera as the unit sheets), each item **standing on its own base** with the bottom edge flat, **no ground plane or cast shadow drawn under it**. The game adds its own soft shadow.

---

## Sheet 1: `sheet-terrain-props` (3 rows x 4 columns = 12 props)

```
3x4 dark-fantasy game prop sprite sheet (3 rows of 4 items, top-down 3/4 isometric view, every item the same scale, each standing upright on its own flat base). Row 1: a large mossy grey boulder with a few cracks; a small round grey stone; a big jagged rock outcrop with a patch of green moss; a cluster of three red-capped toadstool mushrooms with white spots. Row 2: a dense round dark-green shrub with leafy clumps; a dry olive-green thorn bush with a few red berries; a small patch of wildflowers in white, yellow and pink on green stems; a cut tree stump with visible growth rings and a few roots. Row 3: a weathered human skull half sunk in dirt; a small pile of scattered old bones; a broken rusted longsword stabbed point-down into the ground at a slight angle; a tattered dark-red war banner on a splintered wooden pole. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no ground under the items, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted textures, dramatic top-left rim lighting.
```

## Sheet 2: `sheet-camp` (1 item)

```
Single dark-fantasy game prop sprite: a small barbarian warband camp seen from a top-down 3/4 isometric view - two patched animal-hide tents on wooden poles (one large, one smaller, slightly apart), a ring of stones around a cold fire pit with charred logs in the middle (no flames, no smoke), a short wooden log bench, a few crates and a spear rack. Compact composition about twice as wide as tall, everything standing on one flat base. Game sprite, centred, on a flat solid magenta (#FF00FF) background, no shadow on the background, no ground plane, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted textures, dramatic top-left rim lighting.
```

The fire pit is left cold on purpose: the game animates a flickering flame and glow on top of it.
