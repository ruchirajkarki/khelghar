#!/usr/bin/env bash
# Deploys Khelghar to the ktm VPS from a dev machine.
#   deploy/production/deploy.sh            # the commit at origin/main
#   deploy/production/deploy.sh <sha>      # a given build (rollback)
#
# The images for that commit must already be built by the "Images" workflow
# (.github/workflows/images.yml). This copies the compose files to the server,
# makes .env there on the first run, pulls the images and restarts.
# Ask the owner before running it: it changes the live site.
set -euo pipefail
host=${KHELGHAR_HOST:-ktm}
dir=${KHELGHAR_DIR:-khelghar}
here=$(cd "$(dirname "$0")" && pwd)

git -C "$here" fetch -q origin main
tag=${1:-$(git -C "$here" rev-parse origin/main)}
echo "Deploying $tag to $host:~/$dir"

ssh "$host" "mkdir -p ~/$dir/backups"
scp -q "$here"/{compose.yml,Caddyfile,livekit.yaml,backup.sh,init-env.sh} "$host:$dir/"

ssh "$host" bash -s -- "$dir" "$tag" <<'REMOTE'
set -euo pipefail
cd ~/"$1"
chmod +x init-env.sh backup.sh
./init-env.sh
# Record which build runs, so a plain "docker compose up" keeps it.
grep -v '^KHELGHAR_TAG=' .env > .env.new || true
echo "KHELGHAR_TAG=$2" >> .env.new
chmod 600 .env.new
mv .env.new .env
docker compose pull --quiet
docker compose up -d --remove-orphans
docker image prune -f > /dev/null
docker compose ps --format '{{.Service}}\t{{.Status}}'
REMOTE
