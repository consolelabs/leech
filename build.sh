#!/bin/sh
# Builds the page's WebAssembly and the hand. Needs blood and wasm-ld.
set -e
cd "$(dirname "$0")"
mkdir -p dist
blood pkg fetch
blood build leech.web.chat_open --target wasm32-unknown-unknown --emit cdylib --release -o dist/leech.wasm
blood build leech.hand.main --release -o dist/leech-hand
cp page/index.html page/app.js page/chat.js page/tools.js dist/
