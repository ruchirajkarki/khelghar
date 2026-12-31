# Hosting (production on ktm)

Khelghar runs on the owner's RackNerd VPS `ktm` (Ubuntu 24.04, 6 GB RAM, public IP `198.44.18.204`, Tailscale `ktm`). The server only runs containers; it never builds them.

Domain for now: `khelghar.ruchirajkarki.info.np`, a subdomain of the owner's own `ruchirajkarki.info.np` (DNS on Cloudflare), until the final name and domain are picked. Everything keys off one setting, so moving later means: new DNS records, `SITE_DOMAIN` in the server's `.env`, the two Actions variables, a rebuild and a deploy. Addresses:

| Address                                        | What                                |
| ---------------------------------------------- | ----------------------------------- |
| `https://khelghar.ruchirajkarki.info.np`       | the site                            |
| `https://khelghar-admin.ruchirajkarki.info.np` | the admin app (staff only)          |
| `wss://play.khelghar.ruchirajkarki.info.np`    | game server (Colyseus)              |
| `wss://voice.khelghar.ruchirajkarki.info.np`   | voice chat signalling (LiveKit)     |
| `198.44.18.204` TCP 7881, UDP 50000-50100      | voice audio, straight to the server |

## Branches and the pipeline

- `development` (the default branch): all work lands here. Every push and pull request runs **Checks** (`.github/workflows/checks.yml`): `pnpm check:ci`, typecheck, tests, build.
- `production`: what runs live. Every push (normally a merge or pull request from `development` or `release/vX.Y.Z`) runs **Deploy** (`.github/workflows/deploy.yml`):
  1. the same checks (a failure stops everything),
  2. the images `khelghar-web`, `khelghar-admin`, `khelghar-migrate`, `khelghar-game-server` into GHCR (`ghcr.io/ruchirajkarki/<name>:<sha>` and `:latest`, private), with the public URLs from the Actions variables baked into the site,
  3. `deploy/production/deploy.sh <sha>` over SSH to ktm as `subash`, with a deploy-only key (secret `KTM_SSH_KEY`, host keys in `KTM_KNOWN_HOSTS`; the key's line in ktm's `~/.ssh/authorized_keys` is marked `github-actions-khelghar-deploy`, port and agent forwarding off),
  4. a check that the site answers 200,
  5. **Publish Release**: creates annotated git tag `vX.Y.Z` on the deployed SHA, publishes a GitHub Release with notes extracted from `CHANGELOG.md` (`.github/release.yml` as fallback), and opens a `sync/production-vX.Y.Z` back-merge PR into `development` if `development` is behind.

## Release notes and versioning

- Root `package.json` holds the SemVer version; `CHANGELOG.md` follows Keep a Changelog 1.1.0 (`cliff.toml` is kept in sync for optional `git-cliff` runs).
- Preview unreleased notes and next SemVer bump locally: `pnpm release:preview`
- Prepare a release (`package.json` + `CHANGELOG.md`): `pnpm release:prepare` (or trigger **Prepare Production Release** in GitHub Actions), then `pnpm release:validate` before merging to `production`.
- One deploy runs at a time. **Rollback**: push or revert `production` to an earlier commit (that redeploys it), or run `deploy/production/deploy.sh <sha>` from a dev machine.
- Actions variables: `KTM_HOST`, `KTM_USER`, `PUBLIC_SITE_URL`, `PUBLIC_GAME_SERVER_URL`, `PUBLIC_LIVEKIT_URL`.

## How it fits together

- **Images**: built by the Deploy workflow (above). The public URLs are baked into the site's browser code there from the Actions variables `PUBLIC_GAME_SERVER_URL` and `PUBLIC_LIVEKIT_URL`; changing the domain means changing those (and `PUBLIC_SITE_URL`) and deploying again.
- **Server files**: `deploy/production/` is copied to `~/khelghar` on ktm: `compose.yml` (Caddy, Postgres, daily backup, migrate, web, admin, game-server, LiveKit, each with a memory cap), `Caddyfile`, `livekit.yaml`, `backup.sh`, `init-env.sh`. The local stack (`docker-compose.yml` at the root) is separate and unchanged.
- **HTTPS**: Caddy gets Let's Encrypt certificates itself once DNS points at the server.
- **Ports**: only Caddy (80, 443) and LiveKit (7881/tcp, 50000-50100/udp) are published, and only on the public IP. Docker-published ports skip UFW, so nothing else may be published. ktm's Tailscale IP `:443` belongs to MeroPasale staging's Caddy; the two never clash because each binds its own address.
- **Secrets**: `~/khelghar/.env` on the server (mode 600), made once by `init-env.sh` with fresh random values. They are not in git, chat or Bitwarden yet.
- **Data**: Postgres volume `khelghar_pgdata`; a `pg_dump` every 24 hours in `~/khelghar/backups`, kept 14 days. Restore: `docker compose exec -T postgres pg_restore --clean --if-exists -U khelghar -d khelghar < backups/<file>.dump`.
- **Shared Caddy**: Khelghar's Caddy owns ktm's public 80/443, so it also serves `tinyutils.me` (repo `ruchirajkarki/openutils`, containers in `~/openutils`). `openutils-web` joins the `khelghar_default` network. Keep its site blocks in `deploy/production/Caddyfile`: a deploy copies that file over the live one.
- **Neighbours on ktm**: MeroPasale staging, Jellyfin, Kavita and floci. Khelghar's caps add up to about 4.3 GB but it normally uses under 1 GB.

## Deploying by hand

Normally the Deploy workflow does it. By hand (rollback, or Actions down):

```sh
deploy/production/deploy.sh          # the commit at origin/production (its images must be built)
deploy/production/deploy.sh <sha>    # any earlier build: a rollback
```

Builds from before the admin app existed have no `khelghar-admin` image, so today's `compose.yml` can't run them: check out that commit and run its own `deploy.sh`, or push it to `production`.

It copies the files, makes `.env` on the first run, writes `KHELGHAR_TAG=<sha>` into it, pulls, and restarts. Migrations run on every start (the `migrate` service) before the site comes up.

## One-time setup (owner)

1. Cloudflare DNS for `ruchirajkarki.info.np`: A records `khelghar`, `khelghar-admin`, `play.khelghar` and `voice.khelghar` to `198.44.18.204`, **DNS only (grey cloud)**: Caddy makes its own certificates, Cloudflare's free certificate doesn't cover two-level names like `play.khelghar`, and voice audio can't go through Cloudflare's proxy. (A proxied wildcard `*` record exists; these exact records take priority over it.)
2. Let ktm pull the private images once: `docker login ghcr.io -u ruchirajkarki` on ktm with a GitHub token that has `read:packages`.
3. Optional: Google sign-in keys into `~/khelghar/.env`, then `docker compose up -d web`.
4. Admin app (`docs/admin.md`): in `~/khelghar/.env` set `ADMIN_EMAILS=<your sign-in email>` and `KHELGHAR_INTERNAL_SECRET=$(openssl rand -hex 32)` (`init-env.sh` makes the secret on new servers). It answers on `ADMIN_DOMAIN` (default `khelghar-admin.ruchirajkarki.info.np`), which needs its own A record **before** the deploy: until then the wildcard record sends it to Cloudflare and Caddy can't get a certificate. Sign in there with an `ADMIN_EMAILS` address. For Google sign-in, add `https://<ADMIN_DOMAIN>/api/auth/callback/google` as a redirect URI too.

## Status

- 2026-12-20: setup written; temporary domain `khelghar.ruchirajkarki.info.np` chosen.
- 2026-12-20: DNS records made (DNS only), ktm logged in to GHCR, first deploy of `4021b26` to `~/khelghar` (all containers up, migrations done). Not reachable from the internet yet:
  - ktm was using `gorkha` as its Tailscale exit node, which broke every Docker container's networking (no way out, and replies to visitors left through gorkha). Turned off with `sudo tailscale set --exit-node=` (owner's choice); containers reach the internet again.
  - Something in front of ktm only lets TCP 22 in: packets to 80, 443, 8099 (a plain test server) never reach `eth0`, and Let's Encrypt's checks fail. UFW is inactive and the host accepts everything. It was RackNerd's **ctrl Network Firewall** (client area → ktm → ctrl Network Firewall, custom allow list). Opened there by the owner: TCP 80, 443, 7881, UDP 443 and UDP 50000-50100 (TCP 22 and ICMP were already allowed). Any new public port must be added there too.
- 2026-12-20: branches `development` (default) and `production` with automatic deploy on every push to `production`.
- 2026-12-20: **live** at https://khelghar.ruchirajkarki.info.np. Let's Encrypt certificates for the site, `play.` and `voice.`; an online Ludo room (server rolls, bots) and voice signalling checked through the live site. LiveKit now gets the public IP from `--node-ip` (its STUN lookup timed out and it restarted in a loop).
