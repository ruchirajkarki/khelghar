#!/usr/bin/env bash
# Build Party Line's models: model them in Blender, then compress them.
# Needs Blender 5 (set BLENDER if it isn't on the PATH) and npx.
set -euo pipefail
cd "$(dirname "$0")/../.."
raw=${RAW:-$(mktemp -d)}
"${BLENDER:-blender}" -b --factory-startup -P scripts/art/party-line-models.py -- "$raw" | grep -E "SAVED|Error|error|line [0-9]+"
mkdir -p public/models/party-line
for f in "$raw"/*.glb; do
  # Keep the names: the game finds parts and materials by them.
  npx --yes gltfpack@1 -i "$f" -o "public/models/party-line/$(basename "$f")" -kn -km -cc -vp 14 -vn 9
done
ls -l public/models/party-line
