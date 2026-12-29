#!/bin/sh
# Builds the page's WebAssembly, the hand, the terminal version and, on a Mac, the desktop app. Needs blood and wasm-ld.
set -e
cd "$(dirname "$0")"
mkdir -p dist
blood pkg fetch
blood build leech.web.chat_open --target wasm32-unknown-unknown --emit cdylib --release -o dist/leech.wasm
blood build leech.script.script_run --target wasm32-unknown-unknown --emit cdylib --release -o dist/script.wasm
blood build leech.hand.main --release -o dist/leech-hand
blood build leech.cli.main --release -o dist/leech
if [ "$(uname -s)" = Darwin ]; then sh pkg/desktop/bundle.sh; fi
# Lines with @SITE@ need the site's address: SITE=https://leech.example.com ./build.sh. Without it they're left out.
fill() { sed "s|@SITE@|${SITE:-@SITE@}|g;/@SITE@/d" "page/$1"; }
SITE=${SITE%/}
# The app, for a hand to serve
fill app.html > dist/app.html
cp -R page/*.js page/style.css page/leech.svg page/fonts dist/
# The whole site, for a web host: docs/deploy.md
rm -rf dist/site
mkdir -p dist/site
cp -R page/* dist/leech.wasm dist/script.wasm dist/site/
for f in index app docs; do fill $f.html > dist/site/$f.html; done
