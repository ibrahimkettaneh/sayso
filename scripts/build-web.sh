#!/bin/sh
# Build the web version into dist-web/, ready for static hosting under /sayso-web/.
set -eu
cd "$(dirname "$0")/.."
rm -rf dist-web
SAYSO_BASE_URL="${SAYSO_BASE_URL-/sayso-web}" npx expo export --platform web --output-dir dist-web
cd dist-web
touch .nojekyll
# Every file except the worker itself, for the offline cache.
find . -type f ! -name sw.js ! -name precache.json ! -name .nojekyll | sed 's|^\./||' | sort |
  node -e 'const l=require("fs").readFileSync(0,"utf8").trim().split("\n");process.stdout.write(JSON.stringify(l.map(f=>"./"+f)))' > precache.json
stamp=$(sha256sum precache.json | cut -c1-12)
sed -i "s|sayso-dev|sayso-$stamp|" sw.js
echo "Built dist-web ($(wc -c < precache.json) bytes of file list, cache sayso-$stamp)"
