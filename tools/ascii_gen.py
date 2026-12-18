#!/usr/bin/env python3
"""Photo → detailed colored ASCII-art PNG (transparent bg, baked glow).

Usage: python3 tools/ascii_gen.py            (converts the 4 uploads)
Cells are 10x20 (1:2) so the mono glyphs keep photo aspect ratio.
"""
from PIL import Image, ImageDraw, ImageFont
import os

FONT_PATH = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"
RAMP = " .:-=+*#%@"          # luminance → glyph (index 0 never drawn)
COLS = 110                   # detail level
CELL_W, CELL_H = 10, 20
FONT_PX = 16
OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "img", "ascii")
SRC_DIR = "/home/user/uploads"

JOBS = [
    # (src, dst, luminance floor, color boost, crop-or-None)
    ("image-2.png", "tokyo.png", 24, 1.52, None),
    ("image-3.png", "cigs.png", 20, 1.60, None),
    ("image-4.png", "flax.png", 16, 1.50, None),
    ("image-5.png", "anime.png", 20, 1.58, None),
    # three more flowers, cropped out of the Blue Flax poster
    ("image-4.png", "flowerA.png", 16, 1.52, (60, 190, 420, 470)),
    ("image-4.png", "flowerB.png", 16, 1.52, (310, 230, 690, 520)),
    ("image-4.png", "flowerC.png", 16, 1.52, (140, 420, 620, 790)),
]


def clamp(v, lo, hi):
    return lo if v < lo else hi if v > hi else v


def convert(src, dst, floor=26, boost=1.18, cols=COLS, crop=None):
    im = Image.open(src).convert("RGB")
    if crop:
        im = im.crop(crop)
    W, H = im.size
    rows = max(8, round(H / W * cols * 0.5))          # cells are 1:2
    small = im.resize((cols, rows), Image.LANCZOS)
    px = small.load()

    out = Image.new("RGBA", (cols * CELL_W, rows * CELL_H), (0, 0, 0, 0))
    d = ImageDraw.Draw(out)
    font = ImageFont.truetype(FONT_PATH, FONT_PX)
    n = len(RAMP) - 1
    drawn = 0

    for r in range(rows):
        for c in range(cols):
            cr, cg, cb = px[c, r]
            lum = 0.2126 * cr + 0.7152 * cg + 0.0722 * cb
            if lum < floor:
                continue
            t = (lum - floor) / (255 - floor)
            t = t ** 0.66                             # lift the mids — brighter art
            idx = clamp(round(t * n), 1, n)           # never a blank glyph
            def q(v):
                return min(255, (int(v * boost) // 24) * 24 + 12)
            col = (q(cr), q(cg), q(cb), int(205 + 50 * t))
            d.text((c * CELL_W, r * CELL_H), RAMP[idx], fill=col, font=font)
            drawn += 1

    final = out.resize((640, round(out.height * 640 / out.width)), Image.LANCZOS)
    final.save(dst, optimize=True)
    print(f"{os.path.basename(dst):12s} {cols}x{rows} cells → {final.size[0]}x{final.size[1]}  "
          f"glyphs={drawn} ({100 * drawn / (cols * rows):.0f}% coverage)")


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for src_name, dst_name, floor, boost, crop in JOBS:
        src = os.path.join(SRC_DIR, src_name)
        if not os.path.exists(src):
            print(f"SKIP {src_name} (missing)")
            continue
        convert(src, os.path.join(OUT_DIR, dst_name), floor, boost, crop=crop)


if __name__ == "__main__":
    main()
