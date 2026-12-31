#!/bin/sh
# Redraws the PNG app icons in public/ from public/icon.svg, with headless
# Chrome and sips (macOS). Run it after changing icon.svg.
set -eu

cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

printf '<body style="margin:0"><img src="file://%s" width="1024" height="1024">' \
  "$PWD/public/icon.svg" >"$tmp/icon.html"
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless=new --disable-gpu --hide-scrollbars \
  --user-data-dir="$tmp/profile" --window-size=1024,1024 \
  --screenshot="$tmp/icon.png" "file://$tmp/icon.html"

size() {
  sips -z "$1" "$1" "$tmp/icon.png" --out "public/$2" >/dev/null
}

size 192 icon-192.png
size 512 icon-512.png
# The same drawing: its plate (radius 38 of 100) is already inside the maskable
# safe zone (radius 40), and the gingham runs to the edges to be cropped.
size 512 icon-maskable-512.png
# iOS wants it square and opaque, and rounds the corners itself.
size 180 apple-touch-icon.png
