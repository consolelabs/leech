#!/bin/sh
# Gets the three agents leech is compared with, ready to run on macOS: ./rivals.sh DIR
# They run in nanocode's own benchmark drivers, changed in three ways: SQLite flushes the drive as clot
# does (its default on macOS doesn't), the parts that only build or work on Linux are left out, and with many agents open
# they stop so that memory can be read from outside.
# Needs git, node, npm and cargo. Building nanocode takes a few minutes.
set -e
mkdir -p "$1"; dir=$(cd "$1" && pwd); here=$(cd "$(dirname "$0")" && pwd)
NANOCODE=8e5adef2cafedfd017dac3ebbb9945f55580f0a4 # the version in their published results
git clone -q https://github.com/nanocodexyz/nanocode-durability-bench "$dir/bench"
git -C "$dir/bench" checkout -q 1c27258fb6b6ac46ec68b51258082ed492dc310e
git -C "$dir/bench" apply "$here/rivals.patch"
(cd "$dir/bench/pi-driver" && npm install --no-audit --no-fund --ignore-scripts --no-save)
(cd "$dir/bench/fx-driver" && npm install --no-audit --no-fund --ignore-scripts --no-save libfx@0.0.21)
git clone -q https://github.com/nanocodexyz/nanocode "$dir/src/nanocode"
git -C "$dir/src/nanocode" checkout -q $NANOCODE
sed -i '' 's/PRAGMA cache_size = -256/PRAGMA fullfsync = ON; PRAGMA checkpoint_fullfsync = ON; &/' "$dir/src/nanocode/crates/integrations/store-sqlite/src/lib.rs"
NC_SHA=$NANOCODE BENCH_SRC="$dir/src" BENCH_OUT="$dir/out" NC_BUILD="$dir/build" "$dir/bench/nanocode-driver/build.sh"
