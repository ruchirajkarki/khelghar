# Hosting (production on ktm)

Khelghar runs on the owner's RackNerd VPS `ktm` (Ubuntu 24.04, 6 GB RAM, public IP `198.44.18.204`, Tailscale `ktm`). The server only runs containers; it never builds them.

Domain: `khelghar.me` (a `.me` from the GitHub Student Pack; picked 2026-12-20). Addresses:

| Address                                   | What                                |
| ----------------------------------------- | ----------------------------------- |
| `https://khelghar.me`                     | the site (`www.` redirects here)    |
| `wss://play.khelghar.me`                  | game server (Colyseus)              |
| `wss://voice.khelghar.me`                 | voice chat signalling (LiveKit)     |
| `198.44.18.204` TCP 7881, UDP 50000-50100 | voice audio, straight to the server |

## How it fits together

- **Images**: `.github/workflows/images.yml` builds `khelghar-web`, `khelghar-migrate` and `khelghar-game-server` on every push to `main` and pushes them to GHCR (`ghcr.io/ruchirajkarki/<name>:<commit sha>` and `:latest`, private). The public URLs are baked into the site's browser code there: Actions variables `PUBLIC_GAME_SERVER_URL` and `PUBLIC_LIVEKIT_URL`, defaulting to the `khelghar.me` addresses. Changing the domain means changing those and rebuilding.
- **Server files**: `deploy/production/` is copied to `~/khelghar` on ktm: `compose.yml` (Caddy, Postgres, daily backup, migrate, web, game-server, LiveKit, each with a memory cap), `Caddyfile`, `livekit.yaml`, `backup.sh`, `init-env.sh`. The local stack (`docker-compose.yml` at the root) is separate and unchanged.
- **HTTPS**: Caddy gets Let's Encrypt certificates itself once DNS points at the server.
- **Ports**: only Caddy (80, 443) and LiveKit (7881/tcp, 50000-50100/udp) are published, and only on the public IP. Docker-published ports skip UFW, so nothing else may be published. ktm's Tailscale IP `:443` belongs to MeroPasale staging's Caddy; the two never clash because each binds its own address.
- **Secrets**: `~/khelghar/.env` on the server (mode 600), made once by `init-env.sh` with fresh random values. They are not in git, chat or Bitwarden yet.
- **Data**: Postgres volume `khelghar_pgdata`; a `pg_dump` every 24 hours in `~/khelghar/backups`, kept 14 days. Restore: `docker compose exec -T postgres pg_restore --clean --if-exists -U khelghar -d khelghar < backups/<file>.dump`.
- **Neighbours on ktm**: MeroPasale staging, Jellyfin, Kavita and floci. Khelghar's caps add up to about 3.8 GB but it normally uses under 1 GB.

## Deploying

Ask the owner first: it changes the live site.

```sh
deploy/production/deploy.sh          # the commit at origin/main (its images must be built)
deploy/production/deploy.sh <sha>    # any earlier build: a rollback
```

It copies the files, makes `.env` on the first run, writes `KHELGHAR_TAG=<sha>` into it, pulls, and restarts. Migrations run on every start (the `migrate` service) before the site comes up.

## One-time setup (owner)

1. Register `khelghar.me` (GitHub Student Pack, Namecheap).
2. DNS A records to `198.44.18.204`: `khelghar.me`, `www`, `play`, `voice`. If the DNS is on Cloudflare, keep these "DNS only" (grey cloud): voice audio can't go through Cloudflare's proxy.
3. Let ktm pull the private images once: `docker login ghcr.io -u ruchirajkarki` on ktm with a GitHub token that has `read:packages`.
4. Optional: Google sign-in keys into `~/khelghar/.env`, then `docker compose up -d web`.

## Status

- 2026-12-20: setup written; domain not registered yet; nothing deployed.
