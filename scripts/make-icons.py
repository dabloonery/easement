"""Draws the toolbar icons: a white section sign in IBM Plex Serif on a drafting-blue rounded tile.
This is the dabloonery icon family shared with Tirekick and Sieve: a rounded tile in the product's color with
the product's symbol centered on it. The 128 px icon keeps 16 px clear on each side (Chrome Web Store rule);
smaller sizes fill nearly the whole square. The 16 and 32 px icons use the Bold weight so the sign stays legible.
The same tile is drawn as SVG by MCW.markSvg in lib/panels.js; change both together.
Run: python3 scripts/make-icons.py [out-dir]  (needs Pillow)."""
from PIL import Image, ImageDraw, ImageFont
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
FONTS = {"semibold": ROOT / "fonts" / "ibm-plex-serif-latin-600-normal.woff2",
         "bold": ROOT / "fonts" / "ibm-plex-serif-latin-700-normal.woff2"}
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "icons"
BLUE = (47, 93, 138, 255)     # accent, light theme (#2f5d8a)
WHITE = (255, 255, 255, 255)  # on-accent, light theme
# size: (tile inset, corner radius, glyph height as a share of the tile, weight)
TILE = {16: (0.5, 3.5, 0.78, "bold"), 32: (1, 7, 0.74, "bold"), 48: (2, 10, 0.70, "semibold"), 128: (16, 22, 0.66, "semibold")}

for size, (inset, radius, share, weight) in TILE.items():
    k = 8  # draw large, then shrink for clean edges
    s = size * k
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    a, b = inset * k, s - inset * k
    d.rounded_rectangle((a, a, b, b), radius=radius * k, fill=BLUE)
    side = b - a
    # Size the font so the sign's ink is `share` of the tile's height, then center its ink box.
    probe = ImageFont.truetype(str(FONTS[weight]), 1000)
    box = probe.getbbox("§")
    font = ImageFont.truetype(str(FONTS[weight]), round(1000 * share * side / (box[3] - box[1])))
    box = d.textbbox((0, 0), "§", font=font)
    w, h = box[2] - box[0], box[3] - box[1]
    d.text((s / 2 - w / 2 - box[0], s / 2 - h / 2 - box[1]), "§", font=font, fill=WHITE)
    img.resize((size, size), Image.LANCZOS).save(OUT / f"icon-{size}.png")
    print("wrote", size)
