# Trishuli Rafting

> Status: Not started in code · Route: none · Rules package: none yet · Server room: none

This page holds the agreed idea only. No code for this game existed in the repo when it was written (Dec 19, 2026). Whoever builds it should replace this page with the real rules and logic, using the same sections as the other game docs.

## Overview

A co-op rafting game on the Trishuli river, a well-known whitewater river in Nepal. Two to four players share one raft and paddle together to get it down the river safely. It can also be played solo, with bots in the empty seats.

## Requirements

Agreed so far (from the owner's planning talk):

- 2 to 4 players share one raft.
- Each player paddles on one side of the raft. The raft steers by how well the sides work together.
- Solo play with bot paddlers filling the empty seats.
- Online play through the shared game server and lobby (room code, and quick play when the lobby supports it), like the other co-op games.
- Follows the project rules in AGENTS.md: rules in a pure `packages/<game>` package with tests, visuals from the current theme, server decides anything that can be cheated.

Not decided yet:

- Controls, river layout, hazards, scoring, how a run is won or lost, and how long a run lasts.

## Rules

Not written yet.

## Game logic

Not written yet.

## Bots and AI

Planned: bot paddlers for empty seats. Behaviour not designed yet.

## Online play

Planned: a room on `apps/game-server`, shared raft state decided by the server.

## Code map

None yet.

## Tests

None yet.

## Open questions and next steps

- Design the controls (paddle timing per side?) and the river course.
- Decide scoring and win/lose rules.
- Build the rules package first, then the page and the server room.
