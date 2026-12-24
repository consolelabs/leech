#!/bin/sh
# Builds the page's WebAssembly, the hand and the terminal version. Needs blood and wasm-ld.
set -e
cd "$(dirname "$0")"
mkdir -p dist
blood pkg fetch
blood build leech.web.chat_open --target wasm32-unknown-unknown --emit cdylib --release -o dist/leech.wasm
blood build leech.hand.main --release -o dist/leech-hand
blood build leech.cli.main --release -o dist/leech
cp page/index.html page/app.js page/chat.js page/chatgpt.js page/tools.js dist/
# The page alone, for a web host: docs/deploy.md
mkdir -p dist/site
cp page/* dist/leech.wasm dist/site/
