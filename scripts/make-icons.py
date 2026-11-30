"""Draws the toolbar icons: a drafting-blue bookmark ribbon with a white section sign in IBM Plex
Serif SemiBold. The ribbon is 92 by 124 units (rounded top corners, notched foot), scaled to fill the
icon's height. The 128 px icon keeps 16 px clear on each side (Chrome Web Store rule).
The same shape is drawn as SVG by MCW.markSvg in lib/panels.js; change both together.
Run: python3 scripts/make-icons.py [out-dir]  (needs Pillow)."""
from PIL import Image, ImageDraw, ImageFont
import math
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
FONT = ROOT / "fonts" / "ibm-plex-serif-latin-600-normal.woff2"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "icons"
BLUE = (47, 93, 138, 255)     # accent, light theme (#2f5d8a)
WHITE = (255, 255, 255, 255)  # on-accent, light theme
W, H, R, NOTCH = 92, 124, 12, 22  # ribbon in design units


def ribbon(x, y, k):
    """Outline points for the ribbon, top-left at (x, y), k pixels per unit."""
    pts = []
    for cx, cy, a0 in ((R, R, 180), (W - R, R, 270)):  # top-left, then top-right corner
        for i in range(17):
            a = math.radians(a0 + 90 * i / 16)
            pts.append((x + (cx + R * math.cos(a)) * k, y + (cy + R * math.sin(a)) * k))
    pts += [(x + W * k, y + H * k), (x + W / 2 * k, y + (H - NOTCH) * k), (x, y + H * k)]
    return pts


for size in (16, 32, 48, 128):
    s = size * 4  # draw large, then shrink for clean edges
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    pad = s * (16 / 128) if size == 128 else s * (1 / 64)
    k = (s - 2 * pad) / H
    x, y = (s - W * k) / 2, pad
    d.polygon(ribbon(x, y, k), fill=BLUE)
    font = ImageFont.truetype(str(FONT), round(80 * k))
    box = d.textbbox((0, 0), "§", font=font)
    w, h = box[2] - box[0], box[3] - box[1]
    cy = y + 46 * k  # optical center of the upper body, above the notch
    d.text((x + (W * k - w) / 2 - box[0], cy - h / 2 - box[1]), "§", font=font, fill=WHITE)
    img.resize((size, size), Image.LANCZOS).save(OUT / f"icon-{size}.png")
    print("wrote", size)
