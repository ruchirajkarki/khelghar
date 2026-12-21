# Legion Claim — Complete Animated Sprite Sheet Prompts (25 Sheets, 300+ Frames)

Every prompt below generates a **multi-row animated sprite sheet** on a flat solid magenta (`#FF00FF`) background so we can cut, pack, and animate **Walk**, **Attack / Cleave**, **Kneel / Assimilate**, **Boss Slams**, and **Animated VFX** directly in PixiJS (`ArtActor`).

### Layout convention (built for maximum Gemini clarity & consistency)

- **Unit Sheets (`sheet-units-01` … `sheet-units-15`):** **4 rows × 4 columns (16 large frames)** covering 2 levels per sheet:
  - **Row 1:** Unit A — **Walk cycle** (4 frames, facing right)
  - **Row 2:** Unit A — **Attack / Cleave** (3 frames: windup, strike, follow-through) + **Kneel / Convert** (1 frame)
  - **Row 3:** Unit B — **Walk cycle** (4 frames, facing right)
  - **Row 4:** Unit B — **Attack / Cleave** (3 frames) + **Kneel / Convert** (1 frame)
- **Commander Sheets (`sheet-cmd-01` … `sheet-cmd-03`):** Walk (4) + Attack (3) + Charge Surge / Rally (1) per Commander.
- **Boss Sheets (`sheet-boss-01` … `sheet-boss-05`):** 1 dedicated sheet per boss — Walk (4) + Heavy Slam Attack (4) + Roar & Defeat (4).
- **Landmarks & Animated VFX Sheets (`sheet-landmarks`, `sheet-vfx`):** All 5 arena landmarks (plus active shrine state) + 4-frame animated rings, cleave slashes, merge pillars, and icons.

### Where to save your generated sheets

Drop them into `art-src/gemini/legion-claim/` with the filenames listed on each section (`.png`, `.jpg`, or `.webp` all work). We can pack them incrementally as you generate them — any unit whose sheet is packed upgrades immediately to full animations!

### Shared Negative Prompt (if your generator has a negative prompt box)

> `text, watermark, letters, numbers, labels, grid lines, borders, frames, UI, scenery, floor shadow, blurry, cropped limbs, cut off weapons, overlapping sprites, white background, grey background`

---

## Part 1 — Character Units: Tier 1 — Forgotten (Levels 1–5)

### Sheet 01: Lv 1 Thrall & Lv 2 Militia (`sheet-units-01.png`)

- **Frames:** `lv01_walk*4`, `lv01_attack*3`, `lv01_kneel`, `lv02_walk*4`, `lv02_attack*3`, `lv02_kneel`

```
4x4 animated dark-fantasy game sprite sheet (4 rows of 4 frames, facing right, top-down 3/4 isometric view). Row 1: four walk cycle animation frames of a Level 1 Thrall (barefoot, torn dusty linen rags, rough knotted wooden club). Row 2: three melee swing attack frames (windup, overhead club strike, follow-through) and one fourth frame of the Thrall kneeling humbly on one knee with club lowered. Row 3: four walk cycle animation frames of a Level 2 Militia soldier (stitched brown leather gambeson, rusted iron breastplate, short iron sword and round wooden shield). Row 4: three sword-and-shield attack frames (windup, slash, recovery) and one fourth frame of the Militia kneeling on one knee with sword lowered. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted textures, dramatic top-left rim lighting. Same character size, same facing direction, evenly spaced in each row.
```

### Sheet 02: Lv 3 Footman & Lv 4 Raider (`sheet-units-02.png`)

- **Frames:** `lv03_walk*4`, `lv03_attack*3`, `lv03_kneel`, `lv04_walk*4`, `lv04_attack*3`, `lv04_kneel`

```
4x4 animated dark-fantasy game sprite sheet (4 rows of 4 frames, facing right, top-down 3/4 isometric view). Row 1: four walk cycle animation frames of a Level 3 Footman (quilted padded tunic, iron kettle helm, long iron-tipped spear). Row 2: three spear thrust attack frames (pull back, long forward lunge, recovery) and one fourth frame of the Footman kneeling on one knee with spear laid flat. Row 3: four fast sprinting walk cycle frames of a Level 4 Raider (fur-trimmed dark leather armor, short-horned iron cap, heavy notched battleaxe). Row 4: three fierce axe cleave attack frames (raise high, heavy chop, recovery) and one fourth frame of the Raider kneeling on one knee. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted textures, dramatic top-left rim lighting. Same character size, same facing direction, evenly spaced in each row.
```

### Sheet 03: Lv 5 Vanguard & Lv 6 Halberdier (`sheet-units-03.png`)

- **Frames:** `lv05_walk*4`, `lv05_attack*3`, `lv05_kneel`, `lv06_walk*4`, `lv06_attack*3`, `lv06_kneel`

```
4x4 animated dark-fantasy game sprite sheet (4 rows of 4 frames, facing right, top-down 3/4 isometric view). Row 1: four walk cycle frames of a Level 5 Vanguard (iron chainmail, nasal helm, dusty cloak, steel broadsword and tall kite shield). Row 2: three broadsword cleave attack frames and one fourth frame of the Vanguard kneeling behind their kite shield. Row 3: four marching walk cycle frames of a Level 6 Steel Halberdier (polished steel breastplate, plumed visor helm, tall steel halberd). Row 4: three wide sweeping halberd cleave frames and one fourth frame of the Halberdier kneeling on one knee. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted textures, dramatic top-left rim lighting. Same character size, same facing direction, evenly spaced in each row.
```

---

## Part 2 — Character Units: Tier 2 — Steel (Levels 7–10)

### Sheet 04: Lv 7 Iron Knight & Lv 8 Berserker (`sheet-units-04.png`)

- **Frames:** `lv07_walk*4`, `lv07_attack*3`, `lv07_kneel`, `lv08_walk*4`, `lv08_attack*3`, `lv08_kneel`

```
4x4 animated dark-fantasy game sprite sheet (4 rows of 4 frames, facing right, top-down 3/4 isometric view). Row 1: four heavy walk cycle frames of a Level 7 Iron Knight (full riveted iron plate armor, closed T-visor helm, heater shield, heavy longsword). Row 2: three powerful longsword slash frames and one fourth frame of the Iron Knight kneeling on one knee. Row 3: four aggressive lunging walk cycle frames of a Level 8 Berserker (grey wolf pelt over steel pauldrons, scarred bare muscular arms, spiked iron gauntlets, twin notched steel cleavers). Row 4: three wild dual-cleaver X-slash attack frames and one fourth frame of the Berserker kneeling on one knee. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted textures, dramatic top-left rim lighting. Same character size, same facing direction, evenly spaced in each row.
```

### Sheet 05: Lv 9 Shadowblade & Lv 10 War Captain (`sheet-units-05.png`)

- **Frames:** `lv09_walk*4`, `lv09_attack*3`, `lv09_kneel`, `lv10_walk*4`, `lv10_attack*3`, `lv10_kneel`

```
4x4 animated dark-fantasy game sprite sheet (4 rows of 4 frames, facing right, top-down 3/4 isometric view). Row 1: four sleek crouched run cycle frames of a Level 9 Shadowblade assassin (blackened leather-steel armor, deep hood with glowing cyan eye slits, twin curved daggers). Row 2: three rapid twin-dagger critical strike frames and one fourth frame of the Shadowblade kneeling on one knee. Row 3: four commanding march cycle frames of a Level 10 War Captain (blackened steel plate with gold trim, sweeping crimson cape, horned visor helm, massive rune-etched greatsword). Row 4: three sweeping greatsword cleave frames and one fourth frame of the War Captain kneeling on one knee with sword planted. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted textures, dramatic top-left rim lighting. Same character size, same facing direction, evenly spaced in each row.
```

---

## Part 3 — Character Units: Tier 3 — Arcane (Levels 11–15)

### Sheet 06: Lv 11 Rune Guard & Lv 12 Blood Lancer (`sheet-units-06.png`)

- **Frames:** `lv11_walk*4`, `lv11_attack*3`, `lv11_kneel`, `lv12_walk*4`, `lv12_attack*3`, `lv12_kneel`

```
4x4 animated dark-fantasy game sprite sheet (4 rows of 4 frames, facing right, top-down 3/4 isometric view). Row 1: four heavy walk cycle frames of a Level 11 Rune Guard (engraved silver-iron plate with glowing sapphire runes, huge runic tower shield and flanged mace). Row 2: three shield-bash and arcane mace slam frames and one fourth frame of the Rune Guard kneeling. Row 3: four charging walk cycle frames of a Level 12 Blood Lancer (crimson-lacquered dark plate, tattered pennant, long barbed lance crackling with ruby blood-energy). Row 4: three piercing crimson energy lance thrust frames and one fourth frame of the Blood Lancer kneeling. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted textures, dramatic top-left rim lighting. Same character size, same facing direction, evenly spaced in each row.
```

### Sheet 07: Lv 13 Dread Paladin & Lv 14 Storm Caller (`sheet-units-07.png`)

- **Frames:** `lv13_walk*4`, `lv13_attack*3`, `lv13_kneel`, `lv14_walk*4`, `lv14_attack*3`, `lv14_kneel`

```
4x4 animated dark-fantasy game sprite sheet (4 rows of 4 frames, facing right, top-down 3/4 isometric view). Row 1: four imposing walk cycle frames of a Level 13 Dread Paladin (dark bronze plate, glowing amber skull visor, colossal two-handed molten-cracked warhammer). Row 2: three overhead warhammer ground-slam frames and one fourth frame of the Dread Paladin kneeling. Row 3: four gliding walk cycle frames of a Level 14 Storm Caller battle-mage (indigo-and-steel armored robes, crackling cyan lightning shoulder arcs, crystal storm staff). Row 4: three lightning-cast attack frames raising the sparking staff and one fourth frame of the Storm Caller kneeling. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted textures, dramatic top-left rim lighting. Same character size, same facing direction, evenly spaced in each row.
```

### Sheet 08: Lv 15 High Marshal & Lv 16 Soul Reaper (`sheet-units-08.png`)

- **Frames:** `lv15_walk*4`, `lv15_attack*3`, `lv15_kneel`, `lv16_walk*4`, `lv16_attack*3`, `lv16_kneel`

```
4x4 animated dark-fantasy game sprite sheet (4 rows of 4 frames, facing right, top-down 3/4 isometric view). Row 1: four regal march cycle frames of a Level 15 High Marshal (ornate steel and burnished gold plate, tall embroidered back war-banner, glowing golden sun-blade). Row 2: three radiant sun-blade cleave frames and one fourth frame of the High Marshal kneeling. Row 3: four eerie gliding walk frames of a Level 16 Soul Reaper (hooded obsidian-black plate, glowing emerald eyes, giant curved spectral scythe trailing teal soul wisps). Row 4: three wide reaping scythe sweep frames and one fourth frame of the Soul Reaper kneeling. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted textures, dramatic top-left rim lighting. Same character size, same facing direction, evenly spaced in each row.
```

---

## Part 4 — Character Units: Tier 4 — Ascended (Levels 17–20)

### Sheet 09: Lv 17 Abyssal Knight & Lv 18 Sunbringer (`sheet-units-09.png`)

- **Frames:** `lv17_walk*4`, `lv17_attack*3`, `lv17_kneel`, `lv18_walk*4`, `lv18_attack*3`, `lv18_kneel`

```
4x4 animated dark-fantasy game sprite sheet (4 rows of 4 frames, facing right, top-down 3/4 isometric view). Row 1: four heavy walk cycle frames of a Level 17 Abyssal Knight (jagged void-black plate split by glowing deep-violet fissures, horned helm, colossal curved abyssal greatsword). Row 2: three shockwave greatsword slam frames and one fourth frame of the Abyssal Knight kneeling. Row 3: four radiant walk cycle frames of a Level 18 Sunbringer (polished ivory-white and gold plate, floating spiked golden sun-halo, blazing flaming solar greatsword). Row 4: three fiery solar cleave frames and one fourth frame of the Sunbringer kneeling. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted textures, dramatic top-left rim lighting. Same character size, same facing direction, evenly spaced in each row.
```

### Sheet 10: Lv 19 Obsidian Juggernaut & Lv 20 Grand Warlord (`sheet-units-10.png`)

- **Frames:** `lv19_walk*4`, `lv19_attack*3`, `lv19_kneel`, `lv20_walk*4`, `lv20_attack*3`, `lv20_kneel`

```
4x4 animated dark-fantasy game sprite sheet (4 rows of 4 frames, facing right, top-down 3/4 isometric view). Row 1: four stomping walk cycle frames of a Level 19 Obsidian Juggernaut (hulking volcanic obsidian stone plate with glowing orange magma cracks, twin siege hammers). Row 2: three double-hammer seismic smash frames and one fourth frame of the Juggernaut kneeling. Row 3: four towering stride frames of a Level 20 Grand Warlord (crowned dark-iron and crimson-gold armor, tattered glowing amber energy wings, giant rune war-glaive). Row 4: three sweeping war-glaive cleave frames and one fourth frame of the Grand Warlord kneeling. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted textures, dramatic top-left rim lighting. Same character size, same facing direction, evenly spaced in each row.
```

---

## Part 5 — Character Units: Tier 5 — Mythic (Levels 21–25)

### Sheet 11: Lv 21 Void Warden & Lv 22 Dragonblood (`sheet-units-11.png`)

- **Frames:** `lv21_walk*4`, `lv21_attack*3`, `lv21_kneel`, `lv22_walk*4`, `lv22_attack*3`, `lv22_kneel`

```
4x4 animated dark-fantasy game sprite sheet (4 rows of 4 frames, facing right, top-down 3/4 isometric view). Row 1: four floating stride frames of a Level 21 Void Warden (half-ethereal silver-indigo starlight armor, hovering iron void chains, twin crescent void blades). Row 2: three twin-blade void-pull slash frames and one fourth frame of the Void Warden kneeling. Row 3: four powerful stride frames of a Level 22 Dragonblood (crimson-and-gold dragonscale plate, swept dragon-horned helm, ember-trailing drake wings, blazing dragonfang sword). Row 4: three fiery sweeping dragon-slash attack frames and one fourth frame of the Dragonblood kneeling. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted textures, dramatic top-left rim lighting. Same character size, same facing direction, evenly spaced in each row.
```

### Sheet 12: Lv 23 Arch-Necromancer & Lv 24 Astral Colossus (`sheet-units-12.png`)

- **Frames:** `lv23_walk*4`, `lv23_attack*3`, `lv23_kneel`, `lv24_walk*4`, `lv24_attack*3`, `lv24_kneel`

```
4x4 animated dark-fantasy game sprite sheet (4 rows of 4 frames, facing right, top-down 3/4 isometric view). Row 1: four hovering float cycle frames of a Level 23 Arch-Necromancer (floating obsidian-and-bone regalia, iron skull crown, emerald soul staff). Row 2: three soul-reap spellcast frames raising the emerald staff and one fourth frame kneeling. Row 3: four heavy titan walk cycle frames of a Level 24 Astral Colossus (giant translucent starry sapphire cosmic plate, floating golden rune rings, colossal astral war-maul). Row 4: three ground-shattering maul stomp frames and one fourth frame kneeling. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted textures, dramatic top-left rim lighting. Same character size, same facing direction, evenly spaced in each row.
```

### Sheet 13: Lv 25 Immortal Sovereign & Lv 26 Worldbreaker (`sheet-units-13.png`)

- **Frames:** `lv25_walk*4`, `lv25_attack*3`, `lv25_kneel`, `lv26_walk*4`, `lv26_attack*3`, `lv26_kneel`

```
4x4 animated dark-fantasy game sprite sheet (4 rows of 4 frames, facing right, top-down 3/4 isometric view). Row 1: four majestic stride frames of a Level 25 Immortal Sovereign (radiant obsidian-and-gold plate, tattered golden light wings, floating relic halo, glowing golden rune-blade). Row 2: three imperial sword cleave frames and one fourth frame kneeling. Row 3: four colossal stomping frames of a Level 26 Worldbreaker (jagged volcanic-iron titan armor pulsing with molten-gold lava veins, planet-cracking war-axe). Row 4: three massive world-cleaving axe slam frames and one fourth frame kneeling. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted textures, dramatic top-left rim lighting. Same character size, same facing direction, evenly spaced in each row.
```

---

## Part 6 — Character Units: Tier 6 — God Tier (Levels 27–30)

### Sheet 14: Lv 27 Celestial Executioner & Lv 28 Eternal Monarch (`sheet-units-14.png`)

- **Frames:** `lv27_walk*4`, `lv27_attack*3`, `lv27_kneel`, `lv28_walk*4`, `lv28_attack*3`, `lv28_kneel`

```
4x4 animated dark-fantasy game sprite sheet (4 rows of 4 frames, facing right, top-down 3/4 isometric view). Row 1: four gliding angelic frames of a Level 27 Celestial Executioner (blinding pearl-white and gold winged plate, six feathered light wings, gigantic curved judgment blade). Row 2: three sweeping judgment execution slash frames and one fourth frame kneeling. Row 3: four levitating sovereign frames of a Level 28 Eternal Monarch (imperial midnight-void and gold filigree robe-plate, triple golden crown halo, twin hovering spectral swords). Row 4: three telekinetic twin-sword strike frames and one fourth frame kneeling. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted textures, dramatic top-left rim lighting. Same character size, same facing direction, evenly spaced in each row.
```

### Sheet 15: Lv 29 Eclipse Avatar & Lv 30 Apex Sovereign (`sheet-units-15.png`)

- **Frames:** `lv29_walk*4`, `lv29_attack*3`, `lv29_kneel`, `lv30_walk*4`, `lv30_attack*3`, `lv30_kneel`

```
4x4 animated dark-fantasy game sprite sheet (4 rows of 4 frames, facing right, top-down 3/4 isometric view). Row 1: four floating godlike frames of a Level 29 Eclipse Avatar (half-solar-gold and half-void-obsidian split armor, black-sun eclipse corona, orbiting curved blades). Row 2: three darknova blade-burst attack frames and one fourth frame kneeling. Row 3: four awe-inspiring stride frames of a Level 30 Apex Sovereign (colossal obsidian-and-gold mythic god armor, multi-ringed astrolabe cosmic halo, blazing energy-banner wings, titanic dual-headed celestial halberd). Row 4: three cataclysmic shockwave halberd cleave frames and one fourth frame kneeling. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted textures, dramatic top-left rim lighting. Same character size, same facing direction, evenly spaced in each row.
```

---

## Part 7 — Commanders (3 Animated Sheets for Player + 4 Rival Archetypes)

### Sheet 16: Player Commander "The Claimer" (`sheet-cmd-01.png`)

- **Frames:** `cmd01_walk*4`, `cmd01_attack*3`, `cmd01_surge`, `cmd01_idle*2`, `cmd01_fall*2`

```
3x4 animated dark-fantasy game sprite sheet (3 rows of 4 frames, facing right, top-down 3/4 isometric view) of the Player Commander "The Claimer" (iron-and-silver commander plate, sweeping cyan-trimmed cloak, glowing cyan soul-crown circlet, rune war-blade). Row 1: four determined march walk cycle frames. Row 2: three commanding sword cleave frames and one fourth frame thrusting the blade skyward in a glowing cyan Charge Surge rally pose. Row 3: two breathing idle frames and two dramatic defeat-fall frames dropping to one knee. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted textures, dramatic top-left rim lighting. Same character size, same facing direction, evenly spaced in each row.
```

### Sheet 17: Rival Commanders — Crimson Aggressor & Emerald Scavenger (`sheet-cmd-02.png`)

- **Frames:** `cmd02_walk*4`, `cmd02_attack*3`, `cmd02_surge`, `cmd03_walk*4`, `cmd03_attack*3`, `cmd03_surge`

```
4x4 animated dark-fantasy game sprite sheet (4 rows of 4 frames, facing right, top-down 3/4 isometric view). Row 1: four heavy march frames of a Rival Crimson Aggressor Commander (spiked dark-steel plate, ragged crimson cape, horned helm, heavy notched greatsword). Row 2: three brutal greatsword slash frames and one rallying war-cry frame. Row 3: four agile stride frames of a Rival Emerald Scavenger Commander (bronze-and-leather scale armor, deep emerald hooded cloak, curved war-sabre and emerald lantern). Row 4: three swift sabre attack frames and one rallying lantern-raise frame. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted textures, dramatic top-left rim lighting. Same character size, same facing direction, evenly spaced in each row.
```

### Sheet 18: Rival Commanders — Violet Opportunist & Amber Apex Boss (`sheet-cmd-03.png`)

- **Frames:** `cmd04_walk*4`, `cmd04_attack*3`, `cmd04_surge`, `cmd05_walk*4`, `cmd05_attack*3`, `cmd05_surge`

```
4x4 animated dark-fantasy game sprite sheet (4 rows of 4 frames, facing right, top-down 3/4 isometric view). Row 1: four gliding stride frames of a Rival Violet Opportunist Commander (sleek blackened-silver plate, high-collared royal-violet mantle, glowing violet visor, long curved glaive). Row 2: three ambush glaive sweep frames and one rallying pose. Row 3: four towering march frames of a Rival Amber Apex Boss Commander (thick gilded-amber juggernaut plate, sun-crown helm, gold-amber back war-banner, massive glowing amber halberd). Row 4: three devastating halberd cleave frames and one conquering rally pose. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted textures, dramatic top-left rim lighting. Same character size, same facing direction, evenly spaced in each row.
```

---

## Part 8 — Neutral Arena Mini-Bosses (5 Dedicated Boss Animation Sheets)

### Sheet 19: Boss 01 — Bone Golem (`sheet-boss-01.png`)

- **Frames:** `boss01_walk*4`, `boss01_attack*4`, `boss01_idle*2`, `boss01_fall*2`

```
3x4 animated dark-fantasy boss sprite sheet (3 rows of 4 frames, facing right, top-down 3/4 isometric view) of a hulking Bone Golem mini-boss (fused giant weathered bones, rusted iron chains, cracked tombstones, pale-amber necromantic glow inside ribcage, massive skeletal fists). Row 1: four heavy lumbering walk cycle frames. Row 2: four two-fisted ground-slam attack frames (windup, raise high, smash impact, recover). Row 3: two looming idle frames and two crumbling collapse frames. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted textures, dramatic top-left rim lighting. Same size, same facing direction, evenly spaced in each row.
```

### Sheet 20: Boss 02 — Crypt Gargoyle (`sheet-boss-02.png`)

- **Frames:** `boss02_walk*4`, `boss02_attack*4`, `boss02_idle*2`, `boss02_fall*2`

```
3x4 animated dark-fantasy boss sprite sheet (3 rows of 4 frames, facing right, top-down 3/4 isometric view) of a fierce Crypt Gargoyle mini-boss (cracked granite stone demon, wide bat-like stone wings, horned head with glowing turquoise eyes, clawed talons). Row 1: four low hovering wing-beat flight frames. Row 2: four diving claw-rend attack frames. Row 3: two crouched perched idle frames and two shattering defeat frames. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted textures, dramatic top-left rim lighting. Same size, same facing direction, evenly spaced in each row.
```

### Sheet 21: Boss 03 — Iron Siege Beast (`sheet-boss-03.png`)

- **Frames:** `boss03_walk*4`, `boss03_attack*4`, `boss03_idle*2`, `boss03_fall*2`

```
3x4 animated dark-fantasy boss sprite sheet (3 rows of 4 frames, facing right, top-down 3/4 isometric view) of an Iron Siege Beast war-boar colossus (enormous riveted dark-iron siege plating, glowing ember brazier between shoulders, huge iron-capped tusks). Row 1: four heavy charging gallop frames. Row 2: four brutal tusk-gore and head-toss attack frames. Row 3: two snorting idle frames and two toppled defeat frames. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted textures, dramatic top-left rim lighting. Same size, same facing direction, evenly spaced in each row.
```

### Sheet 22: Boss 04 — Abyssal Hydra-Wraith (`sheet-boss-04.png`)

- **Frames:** `boss04_walk*4`, `boss04_attack*4`, `boss04_idle*2`, `boss04_fall*2`

```
3x4 animated dark-fantasy boss sprite sheet (3 rows of 4 frames, facing right, top-down 3/4 isometric view) of an Abyssal Three-Headed Wraith Serpent mini-boss (coiled spectral-obsidian hydra with three horned skull-dragon heads glowing violet-blue, dark energy spines). Row 1: four slithering coiled-glide movement frames. Row 2: four lunging triple-bite violet breath attack frames. Row 3: two swaying idle frames and two dissolving defeat frames. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted textures, dramatic top-left rim lighting. Same size, same facing direction, evenly spaced in each row.
```

### Sheet 23: Boss 05 — Sovereign Titan (`sheet-boss-05.png`)

- **Frames:** `boss05_walk*4`, `boss05_attack*4`, `boss05_idle*2`, `boss05_fall*2`

```
3x4 animated dark-fantasy boss sprite sheet (3 rows of 4 frames, facing right, top-down 3/4 isometric view) of a colossal Sovereign Stone-and-Gold Titan center boss (ancient blackened basalt guardian giant inlaid with molten gold runes, four armored arms wielding cracked marble pillars and a blazing golden greatsword, floating monolith crown). Row 1: four earth-shaking titan march frames. Row 2: four sweeping golden greatsword and pillar-slam frames. Row 3: two majestic idle frames and two kneeling crumbling defeat frames. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted textures, dramatic top-left rim lighting. Same size, same facing direction, evenly spaced in each row.
```

---

## Part 9 — Arena Landmarks & Animated VFX Sheets (2 Sheets)

### Sheet 24: Arena Landmarks & Environment Props (`sheet-landmarks.png`)

- **Frames:** `prop_shrine_ready`, `prop_shrine_used`, `prop_pillar`, `prop_bone_pile`, `prop_ruin_arch`, `prop_dead_tree`, `prop_banner`, `prop_cracked_rune`

```
2x4 top-down 3/4 isometric dark-fantasy environment prop sprite sheet (8 separate landmarks): Row 1: an active glowing golden Ascend Shrine octagonal stone dais with levitating golden crystal; the same Ascend Shrine dormant with dimmed grey stone; a thick Cracked Battle Pillar wrapped in rusted iron chain; a Battlefield Bone Pile with skulls, cracked shield and upright rusted sword. Row 2: a grand weathered Ancient Ruin Stone Archway with tattered banners; a twisted Dead Gnarled Battlefield Tree with hanging iron lantern; a torn fallen war banner planted in stones; an ancient cracked circular stone rune medallion. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no text, no labels, no watermark. Crisp hand-painted dark fantasy game art, bold clean dark ink outlines, rich painted stone and metal textures, dramatic top-left rim lighting.
```

### Sheet 25: Animated Combat VFX & UI Emblems (`sheet-vfx.png`)

- **Frames:** `vfx_convert*4`, `vfx_cleave*4`, `vfx_merge*4`, `vfx_crown`, `vfx_skull`, `vfx_surge`, `vfx_lightning`

```
4x4 animated dark-fantasy game VFX and icon sprite sheet: Row 1: four sequential animation frames of a glowing Assimilation Soul Rune Ring expanding and rising with cyan-gold sparks. Row 2: four sequential animation frames of a wide metallic-gold and blazing white Cleave Slash Arc sweeping across. Row 3: four sequential animation frames of a radiant golden Ascend Merge Light Pillar bursting upward with swirling rune rings. Row 4: four crisp UI/effect emblems: a forged gold War Commander Crown emblem; a horned dark-iron Apex Boss Crowned Skull emblem; a cyan Charge Surge speed-burst chevron; a jagged crackling cyan-white Chain Lightning bolt. Game sprite sheet. Each item drawn separately in a neat grid with wide even gaps, nothing touching or overlapping, on a flat solid magenta (#FF00FF) background, no shadow on the background, no text, no labels, no watermark. Crisp hand-painted dark fantasy game VFX art, bold clean readability, evenly spaced.
```
