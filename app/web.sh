#!/bin/sh
# Runs Mix and Paint as a web app: installs what is missing, builds the mixing module, serves the app and opens it in the browser.
# Needs Node 20 or later. No Xcode, no Rust.
set -e
cd "$(dirname "$0")"
[ -d node_modules ] || npm install
npm run web
