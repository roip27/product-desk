#!/bin/bash
# Builds the general installer: no store addresses, name or logo inside, so it can be published for self-updates.
# The program takes those over from the computer it updates (see adoptConfig in main.js).
set -e
cd "$(dirname "$0")/.."
KEEP=$(mktemp -d)
[ -f src/config.json ] && mv src/config.json "$KEEP/"
[ -d src/brand ] && mv src/brand "$KEEP/"
restore() { [ -f "$KEEP/config.json" ] && mv "$KEEP/config.json" src/; [ -d "$KEEP/brand" ] && mv "$KEEP/brand" src/; rmdir "$KEEP" 2>/dev/null || true; }
trap restore EXIT
rm -rf dist
ICON="$PWD/build/icon.ico"
PD_ICON="$ICON" npx electron-builder --win dir --x64 --publish never
V=$(node -p "require('./package.json').version")
export NSISDIR="$HOME/.cache/electron-builder/nsis/nsis-3.0.4.1"
(cd build && "$NSISDIR/linux/makensis" -V2 -DVERSION="$V" -DICON="$ICON" installer.nsi)
mv dist/ProductDesk-Setup.exe "dist/ProductDesk-Setup-$V.exe"
ls -la dist/*.exe
