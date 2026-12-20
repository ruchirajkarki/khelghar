# Hosting (production on ktm)

Khelghar runs on the owner's RackNerd VPS `ktm` (Ubuntu 24.04, 6 GB RAM, public IP `198.44.18.204`, Tailscale `ktm`). The server only runs containers; it never builds them.

Domain for now: `khelghar.ruchirajkarki.info.np`, a subdomain of the owner's own `ruchirajkarki.info.np` (DNS on Cloudflare), until the final name and domain are picked. Everything keys off one setting, so moving later means: new DNS records, `SITE_DOMAIN` in the server's `.env`, the two Actions variables, a rebuild and a deploy. Addresses:

| Address                                      | What                                |
| -------------------------------------------- | ----------------------------------- |
| `https://khelghar.ruchirajkarki.info.np`     | the site                            |
| `wss://play.khelghar.ruchirajkarki.info.np`  | game server (Colyseus)              |
| `wss://voice.khelghar.ruchirajkarki.info.np` | voice chat signalling (LiveKit)     |
| `198.44.18.204` TCP 7881, UDP 50000-50100    | voice audio, straight to the server |

## How it fits together

- **Images**: `.github/workflows/images.yml` builds `khelghar-web`, `khelghar-migrate` and `khelghar-game-server` on every push to `main` and pushes them to GHCR (`ghcr.io/ruchirajkarki/<name>:<commit sha>` and `:latest`, private). The public URLs are baked into the site's browser code there: Actions variables `PUBLIC_GAME_SERVER_URL` and `PUBLIC_LIVEKIT_URL`, defaulting to the addresses above. Changing the domain means changing those and rebuilding.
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

1. Cloudflare DNS for `ruchirajkarki.info.np`: A records `khelghar`, `play.khelghar` and `voice.khelghar` to `198.44.18.204`, **DNS only (grey cloud)**: Caddy makes its own certificates, Cloudflare's free certificate doesn't cover two-level names like `play.khelghar`, and voice audio can't go through Cloudflare's proxy. (A proxied wildcard `*` record exists; these exact records take priority over it.)
2. Let ktm pull the private images once: `docker login ghcr.io -u ruchirajkarki` on ktm with a GitHub token that has `read:packages`.
3. Optional: Google sign-in keys into `~/khelghar/.env`, then `docker compose up -d web`.

## Status

- 2026-12-20: setup written; temporary domain `khelghar.ruchirajkarki.info.np` chosen.
- 2026-12-20: DNS records made (DNS only), ktm logged in to GHCR, first deploy of `4021b26` to `~/khelghar` (all containers up, migrations done). Not reachable from the internet yet:
  - ktm was using `gorkha` as its Tailscale exit node, which broke every Docker container's networking (no way out, and replies to visitors left through gorkha). Turned off with `sudo tailscale set --exit-node=` (owner's choice); containers reach the internet again.
  - Something in front of ktm only lets TCP 22 in: packets to 80, 443, 8099 (a plain test server) never reach `eth0`, and Let's Encrypt's checks fail. UFW is inactive and the host accepts everything. It was RackNerd's **ctrl Network Firewall** (client area → ktm → ctrl Network Firewall, custom allow list). Opened there by the owner: TCP 80, 443, 7881, UDP 443 and UDP 50000-50100 (TCP 22 and ICMP were already allowed). Any new public port must be added there too.
- 2026-12-20: **live** at https://khelghar.ruchirajkarki.info.np. Let's Encrypt certificates for the site, `play.` and `voice.`; an online Ludo room (server rolls, bots) and voice signalling checked through the live site. LiveKit now gets the public IP from `--node-ip` (its STUN lookup timed out and it restarted in a loop).
