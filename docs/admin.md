# Admin app

`apps/admin`: a separate Next.js app for staff, on its own address (`khelghar-admin.ruchirajkarki.info.np`; `pnpm dev:admin` on port 3001). It replaced the `/admin` pages on the site in December 2026. It uses the site's database and accounts.

| Page           | Route       | What staff do there                                                                                                                                                                                                                                                            |
| -------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Control room   | `/`         | Live: who is playing, open reports, games that aren't open to everyone. Also figures, sign-ups and reports per day for 14 days, the latest staff activity.                                                                                                                     |
| Reports        | `/reports`  | An inbox (open, handled, dismissed; oldest open first): the queue on one side, the report on the other with the player's other reports, bans and role changes. Mark handled with a note, dismiss, or ban right there; the next report then opens. Closed ones can be reopened. |
| Live rooms     | `/rooms`    | Open online tables: game, code, mode, who is seated (linked to accounts) and age. Close a room to disconnect everyone.                                                                                                                                                         |
| Players        | `/players`  | Search by name, email or account id; filter staff, banned or reported. A player's page: ban, sign out everywhere, role (admins), groups, hidden games, reports about and by them, staff actions.                                                                               |
| Games          | `/games`    | Plays in the last 30 days, live rooms and who can see and play each game (see Game access). A game's page: plays per day, how people play it, its live tables, latest reports, access and hidden players.                                                                      |
| Groups         | `/groups`   | Player groups such as beta testers, their members and the games they unlock.                                                                                                                                                                                                   |
| Staff activity | `/activity` | Everything staff did, newest first, by kind and by person.                                                                                                                                                                                                                     |

- **Live data:** every page polls `GET /api/live` every 5 seconds while its tab is visible (`readLive()` on the server, `useLive()` in the browser). The header says so when it stops updating.
- **Side panel:** a room, report, player or game opens beside the page, with its actions (close, handle, ban, change who can play).
- **Reports inbox:** the address holds the chosen report (`/reports?report=12`), so one can be linked. Without it, wide screens show the oldest open report and phones show the queue. It re-reads itself when a report comes in or someone else closes one. A guest's history goes by the name they used, so it may mix different people; while the table is still open the report offers to look at it and close it.
- **Search:** Ctrl+K (Cmd+K on a Mac) finds players, live rooms, games and pages.
- **Phones:** tables become lists, the sidebar slides in, and the app can be added to the home screen.

## Signing in

- Staff use the account they play with, but sign in here separately: the two apps have their own cookies.
- There is no sign-up. An account that isn't staff is refused before it gets a session. Someone whose role is taken away while signed in gets a "not on the staff" page at once.
- Better Auth's own admin endpoints (`/api/auth/admin/*`) answer 404 to browsers in both apps: they would skip `canActOn()` and the staff log. Only our server actions call them.
- Staff see an "Admin" link in the site's header when the site has `ADMIN_URL`.

## Roles

Roles live on the account (`user.role`, Better Auth's admin plugin). Rules are in `packages/platform/src/permissions.ts`, shared by the server and the browser.

| Role      | Can                                                                                                      |
| --------- | -------------------------------------------------------------------------------------------------------- |
| admin     | Everything, including making people admin or moderator.                                                  |
| moderator | Look up players, ban and unban, sign them out everywhere, handle reports, close rooms. Not change roles. |
| user      | Nothing here (every player). They can't sign in here.                                                    |

- Nobody acts on their own account, and only admins act on other staff (`canActOn` in `packages/platform/src/permissions.ts`).
- **The first admin:** put the email in `ADMIN_EMAILS` (comma separated) on the site and the admin app. That account becomes admin when it signs up, and is put back to admin on every sign-in. Everyone else gets a role from their player page.
- A ban signs the player out on every device, and sign-in then fails with the ban message until it ends. Bans are per account: guests have no account to ban, so a troublesome guest's table can only be closed.
- Every staff action writes a line to `admin_audit` (shown on Staff activity and the player's page).

## Game access

Who may see and play each game (`packages/platform/src/game-access.ts`, tables in `packages/platform/src/db/game-access-schema.ts`, migration `0004_game_access`):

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
- **Caching:** the site keeps the rules for 5 seconds in a per-process cache on `globalThis` (the proxy, route handlers and server actions are separate bundles); after a change the admin app calls the site's `POST /api/internal/game-access`, which drops it and tells the game server (`POST /admin/access/refresh`), which otherwise re-reads `/api/internal/game-access` every 10 seconds. If the site can't be reached the game server keeps its last rules; before its first read every game is open (the site still guards the pages).
- The game's slug is its route, its room name and its key in these tables. New games need nothing extra: no row means open to everyone.

## Play counts

One row per play in `game_play` (`packages/platform/src/db/game-play-schema.ts`, migration `0005_game_plays`): the game, where, when, and for online tables the mode and number of people. No names or accounts. Counting began when this shipped; nothing earlier was saved.

| Played                                                  | Counts as a play when                                              | Sent by                                                                            |
| ------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| Online table (all 22 online games)                      | the game finishes with at least one person at the table            | the game server: `onGameFinished()` to `POST /api/internal/plays` (Bearer secret)  |
| Solo or same-screen mode of those games, in the browser | the game finishes                                                  | the browser: `countPlay()` (`apps/web/src/lib/count-play.ts`) to `POST /api/plays` |
| Chungi, Khukuri Kingdoms, Legion Claim, Pottery         | a run, match or order starts (taking turns at Chungi is one play)  | the browser                                                                        |
| Echolight                                               | a flight into a cave starts                                        | the browser                                                                        |
| Five of Me                                              | the first move in a room                                           | the browser                                                                        |
| Akshar, Tihar Lights                                    | the first guess, or the first string on an empty board             | the browser                                                                        |
| First Contact                                           | the first step forward in a visit                                  | the browser                                                                        |
| High Pressure                                           | a call starts                                                      | the browser                                                                        |
| Foldlands                                               | the first fold on a map (once per map each visit)                  | the browser                                                                        |
| Tin Tide                                                | a battle starts                                                    | the browser                                                                        |
| Party Line                                              | the first night you sit down to on a visit (`countVisit()`)        | the browser                                                                        |
| Skyherd                                                 | a flight begins (a retry after the fire counts again)              | the browser                                                                        |
| Slipaway                                                | the first move of a night or an errand                             | the browser                                                                        |
| Wobblekin                                               | the first race of a visit (`countVisit()`)                         | the browser                                                                        |
| Swingback                                               | each run started (`countPlay()`)                                   | the browser                                                                        |
| Half a Coaster (loopwright)                             | each ride, as the train leaves                                     | the browser                                                                        |
| Sandhook                                                | a ride starts                                                      | the browser                                                                        |
| Knockdeep (`burrowbound`)                               | the first drive of a visit (`countVisit()`)                        | the browser                                                                        |
| Big Little                                              | the first chapter or round of a visit (`countVisit()`)             | the browser                                                                        |
| Nova Shift                                              | the first step of a visit (`countVisit()`)                         | the browser                                                                        |
| Scrapheart                                              | the first fight of a visit (`countVisit()`)                        | the browser                                                                        |
| Chiya Pasal, Teahouse Trail, Yatra                      | the first thing done on a visit, walking included (`countVisit()`) | the browser                                                                        |

- **Browser counts are approximate.** Anyone could send them, so `/api/plays` takes only a known game, only from the site's own pages, and at most 30 a minute per address. Staff's own games count too.
- **A play is lost** if the site can't be reached at that moment. Nothing is retried, and the game never notices.
- **A new game:** an online game needs `onGameFinished()` in its room, as before, plus `countPlay("<slug>")` where a browser-only solo mode ends. A game with no online table calls `countPlay()` or `countVisit()` where it starts, and goes in `COUNTED_AT_START` (`packages/platform/src/games.ts`).

## How the parts talk

The site, the admin app and the game server share one secret, `KHELGHAR_INTERNAL_SECRET` (at least 16 characters; set the same value on all three). Without it the admin app still works for players and reports from the database, but:

- reports are only logged by the game server, not saved,
- seat tickets are off, so nothing links a seat to an account,
- Live rooms says it isn't linked.

```
browser --GET /api/seat-ticket--> site      (signed "this is account X", 10 minutes)
browser --join {seatTicket}-----> game server  (Lobby checks it: client.auth.userId)
game server --POST /api/internal/reports--> site   (Bearer secret; saved in player_report)
game server --POST /api/internal/plays--> site     (Bearer secret; counted in game_play)
admin app --GET /admin/rooms, POST /admin/rooms/:id/close--> game server  (Bearer secret)
admin app --POST /api/internal/game-access--> site --POST /admin/access/refresh--> game server
```

- **Seat tickets** (`packages/platform/src/internal.ts` signs, `apps/game-server/src/seat-ticket.ts` checks): `base64url({uid, g, exp}).HMAC-SHA256(secret, "seat:" + payload)`, where `g` is the game. For games open to everyone, guests and bad or old tickets just play as guests. `joinTable()` fetches one before joining; games with their own connection code use `withSeatTicket(ROOM_NAME, options)`.
- **Every room** checks the ticket and the game's access in the `onAuth` that `guardRooms()` gives it (`apps/game-server/src/access.ts`). **The Lobby** (`apps/game-server/src/lobby/lobby.ts`) keeps who is seated (name and account), puts them in the room's matchmaking metadata for Live rooms, and adds both accounts to reports. The reported player is matched by the name shown at the table.
- **Game server admin endpoints** (`apps/game-server/src/admin-api.ts`): `GET /admin/rooms`, `POST /admin/rooms/:id/close`, both need `Authorization: Bearer <secret>`. In production Caddy also answers `/admin*` on `play.` with 404, so only the site and admin app reach them over the Docker network (`GAME_SERVER_INTERNAL_URL=http://game-server:2567`; the site is at `SITE_INTERNAL_URL=http://web:3000`).

## Data

Migration `apps/web/drizzle/0003_admin.sql`:

- `user`: `role` (default `user`), `banned`, `ban_reason`, `ban_expires`; `session`: `impersonated_by` (admin plugin; impersonation is not used in the UI).
- `player_report`: game, room code, mode, reporter and reported (name and account if known), reason, status (`open`, `resolved`, `dismissed`), resolution note, who handled it and when.
- `admin_audit`: who did what to whom, and when.

## Code map

`packages/platform/src` (shared with the site):

- `permissions.ts`: roles, `can()`, `canActOn()`. `auth.ts`: `createAuth()`, `ADMIN_EMAILS`, staff-only sign-in.
- `internal.ts`: the shared secret, seat tickets, calls between the three servers. `game-access.ts`: who may play what.
- `db/`: the client and schema. `games.ts`: the game catalogue.

`apps/admin/src`:

- `lib/staff.ts`: `requireStaff()` (every page and action starts with it), `staffApi()` (every API route), `audit()`.
- `lib/player-actions.ts`, `lib/game-actions.ts`: the server actions. They return a message; `components/action-form.tsx` shows it, asks for a second click where needed and refreshes the live data.
- `lib/live.ts`, `lib/use-live.ts`: the live copy. `lib/activity.ts`: reads the staff log. `lib/reports.ts`: one report with its history.
- `app/(desk)/`: the signed-in pages. `components/side-panel.tsx`, `search.tsx`, `data-table.tsx`, `forms.tsx`.
- `components/ui/`: shadcn/ui.

`apps/web`: `proxy.ts`, `app/game-unavailable/`, `app/api/seat-ticket`, `app/api/internal/*`. `apps/game-server/src`: `seat-ticket.ts`, `access.ts`, `admin-api.ts`, `hooks.ts` (`onPlayerReported`), `lobby/lobby.ts`.

## Tests

- `apps/game-server/src/admin.test.ts`: tickets (fresh, old, forged, broken), the endpoints refuse callers without the secret, Live rooms lists a table's seated players with accounts, a guest's report reaches the site with the reported account, closing a room disconnects everyone, a beta game takes only tickets for that game, a switched-off game turns guests away and opens again at once when switched on.
- The site has no test runner; the admin flow was checked end to end against a real Postgres: sign-up promotion via `ADMIN_EMAILS`, moderator limits, ban from a report (two clicks), banned sign-in refused, room close, phone width. Game access was run the same way: group and member made in the UI, Ludo set to the group, Chiya Pasal switched off with a note, Carrom hidden from one player; then pages, home lists, seat tickets and the game server checked for a guest, a player outside the group, the tester, the blocked player and an admin, and switching Ludo back on opened it at once on the site and the game server.
