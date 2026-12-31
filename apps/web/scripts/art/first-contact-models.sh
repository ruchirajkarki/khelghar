#!/usr/bin/env bash
# Build First Contact's models: model them in Blender, then compress them.
# Needs Blender 5 (set BLENDER if it isn't on the PATH) and npx.
set -euo pipefail
cd "$(dirname "$0")/../.."
raw=$(mktemp -d)
trap 'rm -r "$raw"' EXIT
"${BLENDER:-blender}" -b --factory-startup -P scripts/art/first-contact-models.py -- "$raw" | grep SAVED
mkdir -p public/models/first-contact
for f in "$raw"/*.glb; do
  # Keep the names: the game finds parts and materials by them.
  npx --yes gltfpack@1 -i "$f" -o "public/models/first-contact/$(basename "$f")" -kn -km -cc -vp 14 -vn 10
done
