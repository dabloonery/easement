"""Draws the toolbar icons: a slab serif E with an amber line crossing it, the way an easement crosses a parcel, and a
small gap where the line passes the E's stem, on a drafting-blue tile (dabloonery's pick, 2026-12-25). The E is redrawn by hand from Zilla Slab Bold's proportions (SIL OFL, credited in NOTICE). This is the dabloonery icon family shared with Tirekick and Sieve: a squarish tile in the
product's color with the product's symbol centered on it. The 128 px icon keeps 16 px clear on each side (Chrome Web
Store rule); smaller sizes fill nearly the whole square. The 16 px icon uses its own simpler drawing (scripts/mark/mark-16.svg)
so the line stays legible. The tile and the E are token values from styles/tokens.css (light --accent #2f5d8a, --on-accent
#ffffff); the amber #ffc04d is the mark's own. The same drawing is inlined by MCW.markSvg in lib/panels.js and in store/art.html; change all
three together.
Run: python3 scripts/make-icons.py [out-dir]  (needs cairosvg and Pillow)."""
import io
import pathlib
import sys

import cairosvg
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "icons"
# size: (source drawing, tile inset in px).
TILE = {16: ("mark-16.svg", 0), 32: ("mark.svg", 1), 48: ("mark.svg", 2), 128: ("mark.svg", 16)}

for size, (name, inset) in TILE.items():
    svg = (ROOT / "scripts" / "mark" / name).read_bytes()
    side = size - 2 * inset
    k = 8  # draw large, then shrink for clean edges
    png = cairosvg.svg2png(bytestring=svg, output_width=side * k, output_height=side * k)
    tile = Image.open(io.BytesIO(png)).convert("RGBA").resize((side, side), Image.LANCZOS)
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    img.alpha_composite(tile, (inset, inset))
    img.save(OUT / f"icon-{size}.png")
    print("wrote", size)
