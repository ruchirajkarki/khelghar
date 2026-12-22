#!/usr/bin/env bash
# Build Five of Me's models: model them in Blender, then compress them.
# Needs Blender 5 (set BLENDER if it isn't on the PATH) and npx.
set -euo pipefail
cd "$(dirname "$0")/../.."
raw=$(mktemp -d)
trap 'rm -r "$raw"' EXIT
"${BLENDER:-blender}" -b --factory-startup -P scripts/art/five-of-me-models.py -- "$raw" | grep -E "SAVED|Error|line"
mkdir -p public/models/five-of-me
for f in "$raw"/*.glb; do
  # Keep the names: the game finds parts and materials by them.
  npx --yes gltfpack@1 -i "$f" -o "public/models/five-of-me/$(basename "$f")" -kn -km -cc -vp 13 -vn 9
done
