# -*- coding: utf-8 -*-
import os
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(ROOT, "docs", "screenshots")

pairs = [
    ("ui-pair1.png", ["ui-home.png", "ui-chat.png"]),
    ("ui-pair2.png", ["ui-trip.png", "ui-translate.png"]),
]
for out, names in pairs:
    canvas = Image.new("RGB", (780 * 2, 1688), "#FFFFFF")
    for i, n in enumerate(names):
        img = Image.open(os.path.join(D, n))
        canvas.paste(img, (i * 780, 0))
    canvas.save(os.path.join(D, out))
    print("saved", out)
