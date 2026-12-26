#!/bin/sh
# Builds dist/Leech.app, for macOS. VERSION=1.2.3 sets its version. It's only signed for this Mac.
set -e
cd "$(dirname "$0")/../.."
[ "$(uname -s)" = Darwin ] || { echo 'Leech.app is only for macOS' >&2; exit 1; }
VERSION=${VERSION:-$(git describe --tags --abbrev=0 2>/dev/null | sed 's/^v//')}
mkdir -p dist
MACOSX_DEPLOYMENT_TARGET=15.0 blood build leech.desktop.main --release -o dist/leech-desktop

made=$(mktemp -d)
trap 'rm -rf "$made"' EXIT
app="$made/Leech.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources/fonts"
cp dist/leech-desktop "$app/Contents/MacOS/leech-desktop"
cc -Os -Wall -arch arm64 -mmacosx-version-min=15.0 pkg/desktop/launch.c -o "$app/Contents/MacOS/Leech"
cp pkg/desktop/launch.sh "$app/Contents/Resources/"
chmod 755 "$app/Contents/MacOS/"*
cp pkg/desktop/assets/fonts/* "$app/Contents/Resources/fonts/"
cp pkg/desktop/assets/Assets.car pkg/desktop/assets/Leech.icns "$app/Contents/Resources/"
cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key><string>en</string>
  <key>CFBundleDisplayName</key><string>Leech</string>
  <key>CFBundleExecutable</key><string>Leech</string>
  <key>CFBundleIconFile</key><string>Leech</string>
  <key>CFBundleIconName</key><string>Leech</string>
  <key>CFBundleIdentifier</key><string>com.consolelabs.leech</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundleName</key><string>Leech</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>${VERSION:-0.0.0}</string>
  <key>CFBundleVersion</key><string>${VERSION:-0.0.0}</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.developer-tools</string>
  <key>LSArchitecturePriority</key><array><string>arm64</string></array>
  <key>LSMinimumSystemVersion</key><string>15.0</string>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsArbitraryLoadsInWebContent</key><true/><key>NSAllowsLocalNetworking</key><true/></dict>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
PLIST
plutil -lint -s "$app/Contents/Info.plist"
codesign --force --sign - "$app/Contents/MacOS/leech-desktop"
codesign --force --sign - "$app"
codesign --verify --deep --strict "$app"
rm -rf dist/Leech.app
mv "$app" dist/Leech.app
echo "made dist/Leech.app"
