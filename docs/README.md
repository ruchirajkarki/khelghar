# Khelghar game docs

One file per game, written from the game's actual code. Each covers
requirements, rules, game logic (state, turns, scoring, win conditions),
bots, online play (what the server decides), a code map and tests.

**Rule for everyone working here, people and AI agents:** read the game's doc
before changing the game, and update the doc in the same change.

| Game                                  | Doc                                        | Status                  |
| ------------------------------------- | ------------------------------------------ | ----------------------- |
| Baghchal                              | [baghchal.md](baghchal.md)                 | Playable                |
| Raja Mantri Chor Sipahi               | [rmcs.md](rmcs.md)                         | Playable                |
| Langur Burja                          | [langur-burja.md](langur-burja.md)         | Playable                |
| Draw and guess                        | [draw-guess.md](draw-guess.md)             | Playable                |
| Nepal Quiz Battle                     | [quiz.md](quiz.md)                         | Playable                |
| Party Line (switchboard story)        | [party-line.md](party-line.md)             | Playable                |
| Akshar (daily word puzzle)            | [akshar.md](akshar.md)                     | Playable                |
| Dashain Ping                          | [ping.md](ping.md)                         | Playable                |
| Mask Dance                            | [mask-dance.md](mask-dance.md)             | Playable                |
| Everest Climb                         | [everest.md](everest.md)                   | Playable                |
| Five of Me                            | [five-of-me.md](five-of-me.md)             | Playable                |
| Nova Shift (switch dimensions)        | [nova-shift.md](nova-shift.md)             | First rooms playable    |
| Lukamari (hide and seek)              | [lukamari.md](lukamari.md)                 | Playable                |
| Tihar Lights                          | [tihar-lights.md](tihar-lights.md)         | Playable                |
| Foldlands                             | [foldlands.md](foldlands.md)               | Playable                |
| Chungi                                | [chungi.md](chungi.md)                     | Playable                |
| Skyherd (cloud herding, 3D)           | [skyherd.md](skyherd.md)                   | Playable                |
| Momo Shop Rush                        | [momo-shop.md](momo-shop.md)               | Playable                |
| High Pressure (small firefighter)     | [high-pressure.md](high-pressure.md)       | Playable                |
| Mokshapat (snakes and ladders)        | [mokshapat.md](mokshapat.md)               | Playable                |
| Big Little (change size, 3D)          | [big-little.md](big-little.md)             | Playable                |
| Lakhe chase (festival tag)            | [lakhe-chase.md](lakhe-chase.md)           | Playable                |
| Swingback (swing across a giant)      | [swingback.md](swingback.md)               | Playable                |
| Carrom                                | [carrom.md](carrom.md)                     | Playable                |
| Chiya Pasal                           | [chiya-pasal.md](chiya-pasal.md)           | Playable                |
| Teahouse Trail (trekking lodge)       | [teahouse-trail.md](teahouse-trail.md)     | Playable                |
| Wobblekin (breed creatures)           | [wobblekin.md](wobblekin.md)               | Playable                |
| Mato (pottery wheel)                  | [pottery.md](pottery.md)                   | In progress             |
| Knockdeep (dig a planet)              | [burrowbound.md](burrowbound.md)           | Playable                |
| Trishuli Rafting                      | [rafting.md](rafting.md)                   | Not started in code     |
| Half a Coaster (loopwright)           | [loopwright.md](loopwright.md)             | Playable                |
| Holi Colour Battle                    | [holi.md](holi.md)                         | Playable                |
| Tin Tide (bathtub sea battle)         | [tub-war.md](tub-war.md)                   | Playable                |
| Antakshari                            | [antakshari.md](antakshari.md)             | Playable                |
| Pokhara Paragliding                   | [paragliding.md](paragliding.md)           | Playable                |
| Echolight (blind bat, 3D)             | [echolight.md](echolight.md)               | Playable                |
| Yatra (3D village adventure)          | [yatra.md](yatra.md)                       | Playable (first region) |
| Dandi Biyo                            | [dandi-biyo.md](dandi-biyo.md)             | Playable                |
| Sandhook                              | [sandhook.md](sandhook.md)                 | Playable                |
| Drop the Pin: Nepal                   | [map-pin.md](map-pin.md)                   | Playable                |
| Chariot Pull                          | [chariot-pull.md](chariot-pull.md)         | Playable                |
| Khukuri Kingdoms (hill-fort strategy) | [khukuri-kingdoms.md](khukuri-kingdoms.md) | First playable slice    |
| Chitwan Safari                        | [safari.md](safari.md)                     | Playable                |
| Slipaway (an octopus gets out)        | [slipaway.md](slipaway.md)                 | Playable                |
| Ludo                                  | [ludo.md](ludo.md)                         | Playable                |
| Legion Claim (crowd assimilation)     | [legion-claim.md](legion-claim.md)         | Playable                |
| Scrapheart (junkyard brawler)         | [scrapheart.md](scrapheart.md)             | Playable                |
| First Contact (decode a language)     | [first-contact.md](first-contact.md)       | Prototype               |

New game? Copy the section layout from any doc above into `docs/<game>.md`
and add a row here.

Site look and full screen: [design.md](design.md). Mutation testing (do the tests catch broken rules?): [mutation-testing.md](mutation-testing.md). Production hosting on ktm: [hosting.md](hosting.md). Shared systems: themes and categories are described in `AGENTS.md`; Docker
and setup in the root `README.md`.
