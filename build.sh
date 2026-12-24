#!/bin/sh
# Builds the page's WebAssembly, the hand and the terminal version. Needs blood and wasm-ld.
set -e
cd "$(dirname "$0")"
mkdir -p dist
blood pkg fetch
blood build leech.web.chat_open --target wasm32-unknown-unknown --emit cdylib --release -o dist/leech.wasm
blood build leech.hand.main --release -o dist/leech-hand
blood build leech.cli.main --release -o dist/leech
# The app, for a hand to serve
cp -R page/app.html page/*.js page/style.css page/leech.svg page/fonts dist/
# The whole site, for a web host: docs/deploy.md
rm -rf dist/site
mkdir -p dist/site
cp -R page/* dist/leech.wasm dist/site/
