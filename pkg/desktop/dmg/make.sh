#!/bin/sh
# Packs the app into a disk image with leech's own window.
# usage: sh pkg/desktop/dmg/make.sh APP OUT.dmg
set -eu

[ $# = 2 ] || { echo "usage: sh $0 APP OUT.dmg" >&2; exit 2; }
app=${1%/} out=$2
[ -f "$app/Contents/Info.plist" ] || { echo "$app is not an app" >&2; exit 1; }
here=$(cd "$(dirname "$0")" && pwd)
name=$(basename "$app")

tmp=$(mktemp -d "${TMPDIR:-/tmp}/leech-dmg.XXXXXX")
disk=$tmp/disk attached=

# Spotlight can hold a new disk for a moment.
eject() {
  for wait in 1 1 2 3; do
    hdiutil detach "$disk" -quiet 2>/dev/null && { attached=; return 0; }
    sleep $wait
  done
  hdiutil detach "$disk" -force -quiet && attached=
}
clean() {
  code=$?
  trap - EXIT
  [ -z "$attached" ] || eject || echo "could not eject $disk" >&2
  # Never delete through a disk that is still there.
  [ -n "$attached" ] || rm -rf "$tmp"
  exit $code
}
trap clean EXIT
trap 'exit 1' HUP INT TERM

mkdir "$disk"
size=$(($(du -sk "$app" | cut -f1) + $(du -sk "$here/background.png" | cut -f1) + 12288))
hdiutil create -quiet -size "${size}k" -fs HFS+ -volname leech "$tmp/raw.dmg"
attached=yes
hdiutil attach "$tmp/raw.dmg" -quiet -readwrite -nobrowse -noautoopen -mountpoint "$disk"

ditto "$app" "$disk/$name"
osascript -l JavaScript "$here/folder.js" "$here/folder.png" "$disk/Applications"
mkdir "$disk/.background"
cp "$here/background.png" "$disk/.background/"

icon=$(plutil -extract CFBundleIconFile raw -o - "$app/Contents/Info.plist")
cp "$app/Contents/Resources/${icon%.icns}.icns" "$disk/.VolumeIcon.icns"

python3 "$here/layout.py" "$disk" "$name"
chflags hidden "$disk/.background" "$disk/.VolumeIcon.icns" "$disk/.DS_Store"
# The bit that says this disk has its own icon.
xattr -wx com.apple.FinderInfo 0000000000000000040000000000000000000000000000000000000000000000 "$disk"
rm -rf "$disk/.fseventsd" "$disk/.Trashes" "$disk/.Spotlight-V100"

eject
mkdir -p "$(dirname "$out")"
hdiutil convert "$tmp/raw.dmg" -quiet -format ULFO -ov -o "$tmp/done.dmg"
hdiutil verify -quiet "$tmp/done.dmg"
mv -f "$tmp/done.dmg" "$out"
echo "$out"
