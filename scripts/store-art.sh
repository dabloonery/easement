#!/bin/sh
# Draws the store images:
#   store/screenshots/raw/   the real extension on the made-up sample pages in store/demo/ (store/shots.ts)
#   store/screenshots/N-*.png (1280 x 800), store/promo-small.png (440 x 280), store/promo-marquee.png (1400 x 560),
#   each a piece of store/art.html.
# Needs google-chrome-stable or chromium, deno, openssl, and python3 with Pillow. Usage: scripts/store-art.sh
# (scripts/store-art.sh --no-capture redraws the art from the raw captures already there.)
CHROME="${CHROME_BIN:-$(command -v google-chrome-stable || command -v chromium || echo chromium)}"
cd "$(dirname "$0")/.." || exit 1
if [ "$1" != "--no-capture" ]; then
  mkdir -p store/screenshots/raw
  E2E_PAGES="$PWD/store/demo" SHOTS="$PWD/store/screenshots/raw" sh tests/e2e/run.sh ../../store/shots.ts || exit 1
fi
TMP="$(mktemp -d)"
# Headless Chrome's viewport is shorter than its window, so each piece is shot in a taller window and cropped.
shoot() { # art width height out
  "$CHROME" --headless=new --no-sandbox --disable-gpu --hide-scrollbars --allow-file-access-from-files --virtual-time-budget=3000 \
    --force-device-scale-factor=1 --user-data-dir="$TMP/p" --screenshot="$TMP/s.png" --window-size="$2,$(($3 + 300))" \
    "file://$PWD/store/art.html?art=$1" 2>/dev/null
  python3 -c "import sys; from PIL import Image; Image.open(sys.argv[1]).convert('RGB').crop((0,0,int(sys.argv[2]),int(sys.argv[3]))).save(sys.argv[4], optimize=True)" "$TMP/s.png" "$2" "$3" "$4"
  echo "$4"
}
shoot small 440 280 store/promo-small.png
shoot marquee 1400 560 store/promo-marquee.png
shoot shot1 1280 800 store/screenshots/1-pins.png
shoot shot2 1280 800 store/screenshots/2-cite.png
shoot shot3 1280 800 store/screenshots/3-copy-for-excel.png
shoot shot4 1280 800 store/screenshots/4-compare.png
rm -rf "$TMP"
