# Admin area

`/admin` on the site, for staff only. Four sections:

| Section    | Route            | What staff do there                                                                                                                                                                                                               |
| ---------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overview   | `/admin`         | Figures (players, active this week, open reports, live rooms, banned, staff), sign-ups and reports per day for 14 days, the oldest open reports.                                                                                  |
| Players    | `/admin/players` | Search by name, email or account id; filter staff, banned or reported. Each player's page: details, ban or lift a ban, sign out everywhere, change role (admins), reports about and by them, and the staff actions taken on them. |
| Reports    | `/admin/reports` | The report queue (open, handled, dismissed), oldest open first. Mark handled with a note, dismiss, reopen, or go to "Ban …" (which marks the report handled with the ban as its outcome).                                         |
| Live rooms | `/admin/rooms`   | Open online tables on the game server: game, code, mode, who is seated (linked to accounts) and age. Close a room to disconnect everyone.                                                                                         |

Plays per game are not counted: finished games are not saved yet (`onGameFinished` in `apps/game-server/src/hooks.ts` only logs).

## Roles

Roles live on the account (`user.role`, Better Auth's admin plugin). Rules are in `apps/web/src/lib/permissions.ts`, shared by the server and the browser.

| Role      | Can                                                                                                      |
| --------- | -------------------------------------------------------------------------------------------------------- |
| admin     | Everything, including making people admin or moderator.                                                  |
| moderator | Look up players, ban and unban, sign them out everywhere, handle reports, close rooms. Not change roles. |
| user      | Nothing here (every player). `/admin` shows them the not-found page.                                     |

- Nobody acts on their own account, and only admins act on other staff (`canActOn` in `apps/web/src/lib/admin.ts`).
- **The first admin:** put the email in `ADMIN_EMAILS` (comma separated) on the site. That account becomes admin when it signs up, and is put back to admin on every sign-in. Everyone else gets a role from their player page.
- A ban signs the player out on every device, and sign-in then fails with the ban message until it ends. Bans are per account: guests have no account to ban, so a troublesome guest's table can only be closed.
- Every staff action writes a line to `admin_audit` (shown on the player's page).

## Game access

Who may see and play each game (`apps/web/src/lib/game-access.ts`, tables in `apps/web/src/db/game-access-schema.ts`, migration `0004_game_access`):

| Viewer or setting            | Result                                                                                                 |
| ---------------------------- | ------------------------------------------------------------------------------------------------------ |
| Staff (admin, moderator)     | Every game, always. Restricted games are marked on the home page ("beta groups only", "switched off"). |
| Game hidden from this player | Not listed; its page says "No game here" (reads like any missing page).                                |
| Mode "Switched off"          | Not listed; its page says it is switched off, with the admin's note.                                   |
| Mode "Chosen groups"         | Only members of the ticked groups see and play it; for everyone else, guests included, "No game here". |
| Mode "Everyone" (default)    | Everyone, guests included. A game with no row in `game_setting` is in this mode.                       |

- **Where it is enforced:** the home page lists only what the viewer may play; `apps/web/src/proxy.ts` rewrites a game page the viewer may not open to `/game-unavailable`; `/api/seat-ticket?game=<slug>` refuses (403) a ticket for such a game; and the game server (`apps/game-server/src/access.ts`, wrapped around every room by `guardRooms()` in `rooms/index.ts`) needs a ticket for that very game to join a game that isn't open to everyone. All 22 online games send tickets (`joinTable()` or `withSeatTicket()` in `apps/web/src/lib/game-server.ts`).
- **Hiding a game from one player** works on their account. Signed out they are a guest, so they could still play a game that is open to everyone. Use a ban for real trouble.
- **Who changes what:** admins set modes, groups and members; moderators can hide a game from a player (not from staff).
- **Caching:** the site keeps the rules for 5 seconds in a per-process cache on `globalThis` (the proxy, route handlers and server actions are separate bundles); every admin change drops it and tells the game server (`POST /admin/access/refresh`), which otherwise re-reads `/api/internal/game-access` every 10 seconds. If the site can't be reached the game server keeps its last rules; before its first read every game is open (the site still guards the pages).
- The game's slug is its route, its room name and its key in these tables. New games need nothing extra: no row means open to everyone.

## How the parts talk

The site and the game server share one secret, `KHELGHAR_INTERNAL_SECRET` (at least 16 characters; set the same value on both). Without it the admin area still works for players and reports from the site's own data, but:

- reports are only logged by the game server, not saved,
- seat tickets are off, so nothing links a seat to an account,
- Live rooms says it isn't linked.

```
browser --GET /api/seat-ticket--> site      (signed "this is account X", 10 minutes)
browser --join {seatTicket}-----> game server  (Lobby checks it: client.auth.userId)
game server --POST /api/internal/reports--> site   (Bearer secret; saved in player_report)
site --GET /admin/rooms, POST /admin/rooms/:id/close--> game server  (Bearer secret)
```

- **Seat tickets** (`apps/web/src/lib/internal.ts` signs, `apps/game-server/src/seat-ticket.ts` checks): `base64url({uid, g, exp}).HMAC-SHA256(secret, "seat:" + payload)`, where `g` is the game. For games open to everyone, guests and bad or old tickets just play as guests. `joinTable()` fetches one before joining; games with their own connection code use `withSeatTicket(ROOM_NAME, options)`.
- **Every room** checks the ticket and the game's access in the `onAuth` that `guardRooms()` gives it (`apps/game-server/src/access.ts`). **The Lobby** (`apps/game-server/src/lobby/lobby.ts`) keeps who is seated (name and account), puts them in the room's matchmaking metadata for Live rooms, and adds both accounts to reports. The reported player is matched by the name shown at the table.
- **Game server admin endpoints** (`apps/game-server/src/admin-api.ts`): `GET /admin/rooms`, `POST /admin/rooms/:id/close`, both need `Authorization: Bearer <secret>`. In production Caddy also answers `/admin*` on `play.` with 404, so only the site reaches them over the Docker network (`GAME_SERVER_INTERNAL_URL=http://game-server:2567`; the game server reaches the site at `SITE_INTERNAL_URL=http://web:3000`).

## Data

Migration `apps/web/drizzle/0003_admin.sql`:

- `user`: `role` (default `user`), `banned`, `ban_reason`, `ban_expires`; `session`: `impersonated_by` (admin plugin; impersonation is not used in the UI).
- `player_report`: game, room code, mode, reporter and reported (name and account if known), reason, status (`open`, `resolved`, `dismissed`), resolution note, who handled it and when.
- `admin_audit`: who did what to whom, and when.

## Code map

- `apps/web/src/lib/permissions.ts`: roles and `can()`.
- `apps/web/src/lib/auth.ts`: admin plugin, `ADMIN_EMAILS`.
- `apps/web/src/lib/admin.ts`: `requireStaff()` (every admin page and action starts with it), `canActOn()`, `audit()`.
- `apps/web/src/lib/internal.ts`: the shared secret, seat tickets, calls to the game server.
- `apps/web/src/lib/game-access.ts`, `apps/web/src/proxy.ts`, `apps/web/src/app/game-unavailable/`, `apps/web/src/app/admin/game-actions.ts`, `apps/web/src/app/admin/games/`, `apps/web/src/app/admin/groups/`: game access.
- `apps/web/src/app/admin/`: layout (one Suspense boundary: the site uses `cacheComponents`), pages, `actions.ts` (server actions), `_ui/` (action form with second-click confirm, tabs, formatting).
- `apps/web/src/app/api/seat-ticket`, `apps/web/src/app/api/internal/reports`.
- `apps/game-server/src/seat-ticket.ts`, `access.ts`, `admin-api.ts`, `hooks.ts` (`onPlayerReported`), `lobby/lobby.ts`.

## Tests

- `apps/game-server/src/admin.test.ts`: tickets (fresh, old, forged, broken), the endpoints refuse callers without the secret, Live rooms lists a table's seated players with accounts, a guest's report reaches the site with the reported account, closing a room disconnects everyone, a beta game takes only tickets for that game, a switched-off game turns guests away and opens again at once when switched on.
- The site has no test runner; the admin flow was checked end to end against a real Postgres: sign-up promotion via `ADMIN_EMAILS`, moderator limits, ban from a report (two clicks), banned sign-in refused, room close, phone width. Game access was run the same way: group and member made in the UI, Ludo set to the group, Chiya Pasal switched off with a note, Carrom hidden from one player; then pages, home lists, seat tickets and the game server checked for a guest, a player outside the group, the tester, the blocked player and an admin, and switching Ludo back on opened it at once on the site and the game server.
