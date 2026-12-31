#!/usr/bin/env bash
set -euo pipefail
node --check index.js
tmp=$(mktemp -d)
zip -X -q "$tmp/package.zip" plugin.json index.js index.css README.md README.zh-CN.md LICENSE icon.png preview.png
unzip -t "$tmp/package.zip"
mv "$tmp/package.zip" package.zip
rmdir "$tmp"
