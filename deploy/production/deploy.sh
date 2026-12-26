#!/usr/bin/env bash
# Deploys Khelghar to the ktm VPS from a dev machine.
#   deploy/production/deploy.sh            # the commit at origin/production
#   deploy/production/deploy.sh <sha>      # a given build (rollback)
#
# The images for that commit must already be built by the "Images" workflow
# (.github/workflows/deploy.yml). This copies the compose files to the server,
# makes .env there on the first run, pulls the images and restarts.
# Normally the Deploy workflow runs this on every push to production; run it
# by hand only to roll back or when GitHub Actions is down. It changes the
# live site.
set -euo pipefail
host=${KHELGHAR_HOST:-ktm}
dir=${KHELGHAR_DIR:-khelghar}
here=$(cd "$(dirname "$0")" && pwd)

if [[ -n ${1:-} ]]; then
  tag=$1
else
  git -C "$here" fetch -q origin production
  tag=$(git -C "$here" rev-parse origin/production)
fi
echo "Deploying $tag to $host:~/$dir"

ssh "$host" bash -s -- "$dir" <<'REMOTE'
set -euo pipefail
mkdir -p ~/"$1"/backups
# Every release leaves its images behind, and they fill the disk. Docker refuses to remove
# the ones a container uses, so what runs now stays. A rollback pulls its images again.
docker images --format '{{.Repository}}:{{.Tag}}' 'ghcr.io/ruchirajkarki/khelghar-*' |
  xargs -r -n 1 docker rmi > /dev/null 2>&1 || true
free=$(df -Pm / ~ | awk 'NR > 1 { print $4 }' | sort -n | head -1)
echo "$free MB free on the server"
if ((free < 3000)); then
  echo "Too little room for a new release. Nothing was changed; the site runs as before." >&2
  docker system df >&2 || true
  exit 1
fi
REMOTE
scp -q "$here"/{compose.yml,Caddyfile,livekit.yaml,backup.sh,init-env.sh} "$host:$dir/"

ssh "$host" bash -s -- "$dir" "$tag" <<'REMOTE'
set -euo pipefail
cd ~/"$1"
chmod +x init-env.sh backup.sh
./init-env.sh
# Record which build runs, so a plain "docker compose up" keeps it.
# grep answers 1 when no line is left, and 2 when it couldn't write them: then stop here.
grep -v '^KHELGHAR_TAG=' .env > .env.new || [[ $? == 1 ]]
echo "KHELGHAR_TAG=$2" >> .env.new
chmod 600 .env.new
mv .env.new .env
docker compose pull --quiet
docker compose up -d --remove-orphans
docker image prune -f > /dev/null
docker compose ps --format '{{.Service}}\t{{.Status}}'
REMOTE
