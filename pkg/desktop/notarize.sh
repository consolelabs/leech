#!/bin/sh
# Signs dist/Leech.app for other people's Macs and has Apple check it, so it opens without a warning.
# usage: sh pkg/desktop/notarize.sh TEAM_ID
# Needs Xcode, signed in to an Apple developer account that may use the team's Developer ID certificate. Xcode signs with
# the one Apple keeps for the team, so there is no key on this Mac. It sends the app to Apple.
set -eu
[ $# = 1 ] || { echo "usage: sh $0 TEAM_ID" >&2; exit 2; }
cd "$(dirname "$0")/../.."
info=dist/Leech.app/Contents/Info.plist
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
trap 'exit 1' HUP INT TERM

archive=$tmp/Leech.xcarchive app=$tmp/Leech.xcarchive/Products/Applications/Leech.app
mkdir -p "$archive/Products/Applications"
ditto dist/Leech.app "$app"
# Apple only accepts apps with the hardened runtime. Xcode keeps that choice when it signs again.
codesign --force --options runtime --sign - "$app/Contents/MacOS/leech-desktop"
codesign --force --options runtime --sign - "$app"

plist() { plutil -create xml1 "$1"; }
plist "$archive/Info.plist"
plutil -insert ArchiveVersion -integer 2 "$archive/Info.plist"
plutil -insert CreationDate -date "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$archive/Info.plist"
plutil -insert Name -string Leech "$archive/Info.plist"
plutil -insert SchemeName -string Leech "$archive/Info.plist"
plutil -insert ApplicationProperties -dictionary "$archive/Info.plist"
plutil -insert ApplicationProperties.ApplicationPath -string Applications/Leech.app "$archive/Info.plist"
plutil -insert ApplicationProperties.SigningIdentity -string - "$archive/Info.plist"
plutil -insert ApplicationProperties.Team -string "$1" "$archive/Info.plist"
for key in CFBundleIdentifier CFBundleShortVersionString CFBundleVersion; do
  plutil -insert "ApplicationProperties.$key" -string "$(plutil -extract $key raw "$info")" "$archive/Info.plist"
done
plist "$tmp/options.plist"
plutil -insert method -string developer-id "$tmp/options.plist"
plutil -insert destination -string upload "$tmp/options.plist"
plutil -insert signingStyle -string automatic "$tmp/options.plist"
plutil -insert teamID -string "$1" "$tmp/options.plist"

echo "signing and sending to Apple"
xcodebuild -exportArchive -archivePath "$archive" -exportPath "$tmp/sent" -exportOptionsPlist "$tmp/options.plist" \
  -allowProvisioningUpdates >"$tmp/log" 2>&1 || { grep -A3 error: "$tmp/log" >&2; exit 1; }
echo "waiting for Apple"
tries=0
until xcodebuild -exportNotarizedApp -archivePath "$archive" -exportPath "$tmp/done" >"$tmp/log" 2>&1; do
  tries=$((tries + 1))
  grep -q processing "$tmp/log" && [ $tries -lt 120 ] || { cat "$tmp/log" >&2; exit 1; }
  sleep 15
done
xcrun stapler validate -q "$tmp/done/Leech.app"
spctl --assess --type execute "$tmp/done/Leech.app"
rm -rf dist/Leech.app
ditto "$tmp/done/Leech.app" dist/Leech.app
echo "dist/Leech.app is signed and notarized"
