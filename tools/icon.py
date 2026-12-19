#!/usr/bin/env python3
"""Draw the home-screen icon: 字 in white on the red seal, from the stroke data."""
import json
import re
from pathlib import Path
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent.parent
SIZE = int(__import__("os").environ.get("ICON_SIZE", 180))
SCALE = 4   # drawn large, then scaled down for smooth edges


def outline_points(d, k, off):
    """Flatten an SVG path of M/L/Q/Z commands into polygons in image space."""
    polys, cur, pos = [], [], (0, 0)
    tokens = re.findall(r"[MLQZ]|-?\d+(?:\.\d+)?", d)
    i = 0
    def pt(x, y):
        return (off + x * k, off + (900 - y) * k)
    while i < len(tokens):
        t = tokens[i]; i += 1
        if t == "M":
            if cur: polys.append(cur)
            pos = (float(tokens[i]), float(tokens[i + 1])); i += 2; cur = [pt(*pos)]
        elif t == "L":
            pos = (float(tokens[i]), float(tokens[i + 1])); i += 2; cur.append(pt(*pos))
        elif t == "Q":
            c = (float(tokens[i]), float(tokens[i + 1])); e = (float(tokens[i + 2]), float(tokens[i + 3])); i += 4
            for s in range(1, 9):
                u = s / 8
                x = (1 - u) ** 2 * pos[0] + 2 * (1 - u) * u * c[0] + u * u * e[0]
                y = (1 - u) ** 2 * pos[1] + 2 * (1 - u) * u * c[1] + u * u * e[1]
                cur.append(pt(x, y))
            pos = e
        elif t == "Z":
            if cur: polys.append(cur); cur = []
    if cur: polys.append(cur)
    return polys


def main():
    w = SIZE * SCALE
    img = Image.new("RGB", (w, w), "#C8371F")
    draw = ImageDraw.Draw(img)
    m = w * 0.08
    draw.rounded_rectangle([m, m, w - m, w - m], radius=w * 0.12, outline="#FFFFFF", width=int(w * 0.025))
    data = json.loads((HERE / "data" / "strokes" / ("%04x.json" % ord("字"))).read_text())
    k = w * 0.66 / 1024
    for d in data["strokes"]:
        for poly in outline_points(d, k, w * 0.17):
            draw.polygon(poly, fill="#FFFFFF")
    img.resize((SIZE, SIZE), Image.LANCZOS).save(HERE / ("icon.png" if SIZE == 180 else f"icon-{SIZE}.png"))


if __name__ == "__main__":
    main()
