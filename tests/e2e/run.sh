#!/bin/sh
# Real-extension check: loads the unpacked extension in headless Chrome, serves trimmed copies of
# Municode, eCode360 and American Legal pages under their real hostnames (mapped to
# this machine), and drives them over DevTools. No requests go to the real sites.
# Needs Chrome or Chromium, deno and openssl. Usage: tests/e2e/run.sh [script.ts]  (screenshots go to $SHOTS)
# The script defaults to live.ts; store/shots.ts draws the store screenshots (scripts/store-art.sh runs it).
cd "$(dirname "$0")" || exit 1
CHROME="${CHROME_BIN:-$(command -v google-chrome-stable || command -v chromium || command -v chromium-browser)}"
export E2E_TMP="$(mktemp -d)"
export SHOTS="${SHOTS:-$E2E_TMP}"
openssl req -x509 -newkey rsa:2048 -nodes -keyout "$E2E_TMP/key.pem" -out "$E2E_TMP/cert.pem" -days 2 \
  -subj "/CN=library.municode.com" -addext "subjectAltName=DNS:library.municode.com,DNS:ecode360.com,DNS:codelibrary.amlegal.com" 2>/dev/null
deno run -A server.ts >/dev/null 2>&1 &
SRV=$!
PROFILE="$(mktemp -d)"
"$CHROME" --headless=new --no-sandbox --disable-gpu --user-data-dir="$PROFILE" --remote-debugging-port=9223 \
  --enable-unsafe-extension-debugging --ignore-certificate-errors --no-proxy-server \
  --host-resolver-rules="MAP library.municode.com 127.0.0.1:8443, MAP ecode360.com 127.0.0.1:8443, MAP codelibrary.amlegal.com 127.0.0.1:8443, MAP * ~NOTFOUND" \
  --window-size=1400,900 about:blank >/dev/null 2>&1 &
CH=$!
# Wait for Chrome's DevTools port (up to 30 s; a cold CI runner can take more than a few seconds).
n=0
until curl -s -o /dev/null http://127.0.0.1:9223/json/version; do
  n=$((n + 1)); [ $n -ge 60 ] && { echo "Chrome did not start" >&2; break; }; sleep 0.5
done
deno run -A "${1:-live.ts}"; CODE=$?
kill $CH $SRV 2>/dev/null; wait $CH 2>/dev/null; sleep 1
rm -rf "$PROFILE" 2>/dev/null
[ "$SHOTS" = "$E2E_TMP" ] || rm -rf "$E2E_TMP"
exit $CODE
