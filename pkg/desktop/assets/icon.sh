#!/bin/sh
# Compiles Leech.icon into the two files the app needs. Needs Xcode 26 or newer, so run it only after changing the icon,
# which opens in Icon Composer. Assets.car has every look: light, dark, clear and tinted. Leech.icns is the plain one,
# for the disk image.
set -eu
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
xcrun actool Leech.icon --compile "$tmp" --app-icon Leech --platform macosx --target-device mac \
  --minimum-deployment-target 15.0 --output-partial-info-plist "$tmp/info.plist" >"$tmp/log" || { cat "$tmp/log" >&2; exit 1; }
mv "$tmp/Assets.car" "$tmp/Leech.icns" .
