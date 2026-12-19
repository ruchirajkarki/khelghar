# Holi Colour Battle

> Status: Not started in code · Route: none · Rules package: none yet · Server room: none

This page holds the agreed idea only. No code for this game existed in the repo when it was written (Dec 19, 2026). Whoever builds it should replace this page with the real rules and logic, using the same sections as the other game docs.

## Overview

A team game about Holi, the festival of colours. Teams run around a top-down map splashing colour, and the team that covers the most ground in its colour when time runs out wins.

## Requirements

Agreed so far (from the owner's planning talk):

- Two teams, seen from above (top-down).
- Players splash colour on the ground; covered ground counts for their team.
- A round lasts 3 minutes. The team with the most coverage at the end wins.
- Online play through the shared game server and lobby. Every game should also be playable without friends (bots fill seats), per the owner's lobby plan.
- Follows the project rules in AGENTS.md: rules in a pure `packages/<game>` package with tests, visuals from the current theme, server decides anything that can be cheated.

Not decided yet:

- Team sizes, map, how splashing and refilling work, whether players can be "splashed" themselves, and how coverage is measured.

## Rules

Not written yet.

## Game logic

Not written yet. Coverage is a good fit for a grid of cells owned by a team, counted by the server.

## Bots and AI

Planned: bots to fill seats. Behaviour not designed yet.

## Online play

Planned: a real-time room on `apps/game-server`, with the server deciding coverage and the final score.

## Code map

None yet.

## Tests

None yet.

## Open questions and next steps

- Decide team sizes, the map and the splash mechanics.
- Build the rules package first, then the page and the server room.
