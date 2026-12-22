# Changelog

All notable changes to Khelghar will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

<!-- git-cliff: end of header -->

## [0.4.0] - 2026-12-22

### Database Migrations

- `0005_game_plays.sql` (forward-only; verify before deploy)

### Added

- **admin:** Move the admin area into its own app ([#6](https://github.com/ruchirajkarki/khelghar/pull/6))
- **admin:** Turn reports into an inbox ([#8](https://github.com/ruchirajkarki/khelghar/pull/8))
- **admin:** Count plays and show them per game ([#9](https://github.com/ruchirajkarki/khelghar/pull/9))

### Performance

- **legion-claim:** Stop freezes, load art first, multi-touch controls, true full screen ([#7](https://github.com/ruchirajkarki/khelghar/pull/7))

[Compare changes](https://github.com/ruchirajkarki/khelghar/compare/v0.3.0...v0.4.0)

## [0.3.0] - 2026-12-21

### Database Migrations

- `0004_game_access.sql` (forward-only; verify before deploy)

### Added

- **legion-claim:** New crowd-battler with balance, camera and walk fixes; fix momo-shop and game-server test flakes ([#4](https://github.com/ruchirajkarki/khelghar/pull/4))

### Changed

- Game access: switch games on or off, beta groups, hide a game from a player

[Compare changes](https://github.com/ruchirajkarki/khelghar/compare/v0.2.0...v0.3.0)

## [0.2.0] - 2026-12-20

### Added

- **web:** Add full-screen game stage with desktop sidebar and mobile floating dock

[Compare changes](https://github.com/ruchirajkarki/khelghar/compare/production...v0.2.0)

## [0.1.0] - 2026-12-20

### Added

- Initial production launch of Khelghar on `khelghar.ruchirajkarki.info.np` with 30 Nepali tabletop, street, mountain, and co-op games, shared online rooms, voice/chat, and admin moderation tools.
