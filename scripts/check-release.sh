#!/usr/bin/env bash
# Inspect an existing release without installing or executing it.
set -euo pipefail
cd "$(dirname "$0")/.."
dir="$(cd "${1:-release}" && pwd)"
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
seven="$(command -v 7zz || command -v 7z)" || { echo 'Install 7-Zip first'; exit 1; }
for arch in arm64 x64; do
  unzip -q "$dir/Guangyu-mac-$arch.zip" -d "$temp/$arch"
done
unzip -q "$dir/Guangyu-FLUX-server.zip" -d "$temp/server"
"$seven" x -y "-o$temp/nsis" "$dir/Guangyu-Setup-x64.exe" >/dev/null
inner="$(find "$temp/nsis" -type f -name app-64.7z -print -quit)"
test -n "$inner"
"$seven" x -y "-o$temp/windows" "$inner" >/dev/null
node scripts/check-privacy.cjs --release "$temp"
