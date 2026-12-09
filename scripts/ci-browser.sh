#!/usr/bin/env bash
# CI: install the test browser (Chromium headless shell) and the system packages it needs (#20).
# A cold install fetches ~36 MB of fonts from the runner's package mirror, which can take minutes.
# So the browser lives in ~/.cache/ms-playwright and the package files in ~/.cache/pw-debs, both
# restored by actions/cache; with a warm cache this installs the saved packages with no download.
# Anything unexpected falls back to the normal install.
set -euo pipefail
DEBS="$HOME/.cache/pw-debs"

if compgen -G "$DEBS/*.deb" >/dev/null && sudo dpkg -i "$DEBS"/*.deb >/dev/null 2>&1; then
  echo "ci-browser: system packages from the cache ($(ls "$DEBS"/*.deb | wc -l) files)"
  npx playwright install --only-shell chromium # no download when the cached browser matches
  exit 0
fi

echo "ci-browser: cold install"
log=$(mktemp)
npx playwright install --with-deps --only-shell chromium 2>&1 | tee "$log"
# Save the packages it added (the "NEW packages" list) for the next run.
new=$(sed -n '/The following NEW packages will be installed:/,/^[^ ]/p' "$log" | sed '1d;$d' | tr -s ' \n' ' ')
if [ -n "${new// }" ]; then
  rm -rf "$DEBS" && mkdir -p "$DEBS"
  (cd "$DEBS" && apt-get download $new >/dev/null 2>&1) || rm -rf "$DEBS"
  echo "ci-browser: saved $(ls "$DEBS"/*.deb 2>/dev/null | wc -l) package files for next time"
fi
