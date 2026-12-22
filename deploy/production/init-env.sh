#!/usr/bin/env bash
# Creates ~/khelghar/.env on the server with fresh random secrets, once. The
# secrets are made on the server and never leave it (no copy in git or chat).
# Usage (on the server): ./init-env.sh [domain] [public-ip]
set -euo pipefail
cd "$(dirname "$0")"
if [[ -f .env ]]; then
  echo ".env already exists; leaving it alone." >&2
  exit 0
fi
domain=${1:-khelghar.ruchirajkarki.info.np}
ip=${2:-198.44.18.204}
umask 077
cat > .env <<EOF
# Khelghar production settings. Made by init-env.sh on $(date -u +%F).
SITE_DOMAIN=$domain
# The admin app's own name (needs its own DNS record).
ADMIN_DOMAIN=khelghar-admin.ruchirajkarki.info.np
PUBLIC_IP=$ip
POSTGRES_USER=khelghar
POSTGRES_DB=khelghar
POSTGRES_PASSWORD=$(openssl rand -hex 24)
BETTER_AUTH_SECRET=$(openssl rand -hex 32)
LIVEKIT_API_KEY=khelghar
LIVEKIT_API_SECRET=$(openssl rand -hex 32)
# Admin app: comma-separated emails that are always admin, and the secret
# shared by the site, the admin app and the game server.
ADMIN_EMAILS=
KHELGHAR_INTERNAL_SECRET=$(openssl rand -hex 32)
# Optional: Google sign-in (redirect URIs https://$domain/api/auth/callback/google
# and the same path on ADMIN_DOMAIN)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
# Which image build runs (a commit SHA); deploy.sh sets it.
KHELGHAR_TAG=latest
EOF
echo "Wrote .env (mode 600) for $domain on $ip."
