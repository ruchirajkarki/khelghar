# Khelghar game docs

One file per game, written from the game's actual code. Each covers
requirements, rules, game logic (state, turns, scoring, win conditions),
bots, online play (what the server decides), a code map and tests.

**Rule for everyone working here, people and AI agents:** read the game's doc
before changing the game, and update the doc in the same change.

| Game | Doc | Status |
| --- | --- | --- |
| Baghchal | [baghchal.md](baghchal.md) | Playable |
| Raja Mantri Chor Sipahi | [rmcs.md](rmcs.md) | Playable |
| Langur Burja | [langur-burja.md](langur-burja.md) | Playable |
| Draw and guess | [draw-guess.md](draw-guess.md) | Playable |
| Nepal Quiz Battle | [quiz.md](quiz.md) | Playable |
| Akshar (daily word puzzle) | [akshar.md](akshar.md) | Playable |
| Dashain Ping | [ping.md](ping.md) | Playable |
| Mask Dance | [mask-dance.md](mask-dance.md) | Playable |
| Everest Climb | [everest.md](everest.md) | Playable |
| Lukamari (hide and seek) | [lukamari.md](lukamari.md) | Playable |
| Tihar Lights | [tihar-lights.md](tihar-lights.md) | Playable |
| Momo Shop Rush | [momo-shop.md](momo-shop.md) | In progress |
| Chiya Pasal | [chiya-pasal.md](chiya-pasal.md) | In progress |
| Teahouse Trail (trekking lodge) | [teahouse-trail.md](teahouse-trail.md) | In progress |
| Mato (pottery wheel) | [pottery.md](pottery.md) | In progress |
| Trishuli Rafting | [rafting.md](rafting.md) | Not started in code |
| Holi Colour Battle | [holi.md](holi.md) | Not started in code |

New game? Copy the section layout from any doc above into `docs/<game>.md`
and add a row here.

Shared systems: themes and categories are described in `AGENTS.md`; Docker
and setup in the root `README.md`.
