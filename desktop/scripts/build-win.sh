#!/bin/bash
# Builds dist/ProductDesk-Setup.exe and a zip of it on Linux.
# Needs src/config.json (addresses) and, optionally, brand/ (logo and icon); both are kept out of the public code.
set -e
cd "$(dirname "$0")/.."
test -f src/config.json || { echo "src/config.json is missing"; exit 1; }
rm -rf src/brand dist
ICON="$PWD/build/icon.ico"
if [ -d brand ]; then mkdir -p src/brand && cp brand/logo.png brand/icon.png src/brand/ && ICON="$PWD/brand/icon.ico"; fi
PD_ICON="$ICON" npx electron-builder --win dir --x64 --publish never
V=$(node -p "require('./package.json').version")
export NSISDIR="$HOME/.cache/electron-builder/nsis/nsis-3.0.4.1"
(cd build && "$NSISDIR/linux/makensis" -V2 -DVERSION="$V" -DICON="$ICON" installer.nsi)
(cd dist && rm -f ProductDesk-Setup.zip && python3 -c "import zipfile;z=zipfile.ZipFile('ProductDesk-Setup.zip','w',zipfile.ZIP_DEFLATED);z.write('ProductDesk-Setup.exe');z.close()")
ls -la dist/ProductDesk-Setup.exe dist/ProductDesk-Setup.zip
