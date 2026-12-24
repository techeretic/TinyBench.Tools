#!/usr/bin/env bash
# Checks the image for one language (#73): it starts read-only, as another user and on another port,
# the health check works, it opens in its language, and only that language and English are in it.
#   docker/check-language.sh IMAGE LANGUAGE [PORT]     like: tinybench:es es
set -euo pipefail
image=$1 language=$2 port=${3:-8082}
name=tb-check-$language
trap 'docker rm -f "$name" > /dev/null' EXIT
docker run -d --name "$name" --read-only --cap-drop ALL --user 568:568 -e SERVER_PORT=8123 -p "127.0.0.1:$port:8123" "$image" > /dev/null
ok=""
for _ in $(seq 1 30); do curl -fsS "http://127.0.0.1:$port/$language/" 2> /dev/null | grep -q '<h1' && ok=1 && break; sleep 1; done
[ -n "$ok" ] || { docker logs "$name"; echo "$image doesn't serve /$language/"; exit 1; }
# The health check app catalogs run: passes on the right port, fails on a wrong one.
docker exec "$name" wget --quiet --spider http://127.0.0.1:8123/
if docker exec "$name" wget --quiet --spider http://127.0.0.1:80/ 2> /dev/null; then echo "health check passed on a closed port"; exit 1; fi
# After changing from another image at this address, the browser must get this image's files, however
# new its own copies are (scripts/one-language.mjs).
for path in / /sw.js "/$language/"; do
  code=$(curl -s -o /dev/null -w '%{http_code}' -H 'If-Modified-Since: Fri, 01 Jan 2100 00:00:00 GMT' "http://127.0.0.1:$port$path")
  if [ "$code" != 200 ] || curl -sI "http://127.0.0.1:$port$path" | grep -qi '^last-modified'; then echo "$path can stay old in the browser"; exit 1; fi
done
TB_BASE_URL=http://localhost:$port TB_IMAGE_LANGUAGE=$language npx playwright test tests/selfhost --project=chromium
echo "$image: opens in $language, $(docker image inspect "$image" --format '{{.Size}}' | awk '{printf "%.1f MB", $1/1048576}') unpacked"
