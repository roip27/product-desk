#!/bin/bash
# Builds dist/ProductDesk-Setup.exe on Linux. Needs src/config.json (kept out of the public code).
set -e
cd "$(dirname "$0")/.."
test -f src/config.json || { echo "src/config.json is missing"; exit 1; }
npx electron-builder --win dir --x64 --publish never
V=$(node -p "require('./package.json').version")
NSISDIR="$HOME/.cache/electron-builder/nsis/nsis-3.0.4.1"
export NSISDIR
(cd build && "$NSISDIR/linux/makensis" -V2 -DVERSION="$V" installer.nsi)
ls -la dist/ProductDesk-Setup.exe
