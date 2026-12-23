# -*- coding: utf-8 -*-
"""结构图 / 分层图 / 流程图辅助"""
import os
from PIL import Image, ImageDraw, ImageFont

FONT = "C:/Windows/Fonts/msyh.ttc"
FONT_BD = "C:/Windows/Fonts/msyhbd.ttc"

INK = "#2B2B2B"
MUTED = "#6B6B6B"
LINE = "#4A4A4A"
WHITE = "#FFFFFF"
BG = "#FFFFFF"
BLUE = "#2E86C1"
BLUE_L = "#EAF3FA"
ORANGE = "#FF6B4A"
ORANGE_L = "#FFF1EC"
GREEN = "#2E7D32"
GREEN_L = "#EAF6EC"
YELLOW = "#C9A227"
YELLOW_L = "#FFF8E1"
RED = "#C0392B"
RED_L = "#FDECEC"


def f(size, bold=False):
    return ImageFont.truetype(FONT_BD if bold else FONT, size)


def tw(d, text, font):
    return d.textlength(text, font=font)


def canvas(w, h):
    img = Image.new("RGB", (w, h), BG)
    return img, ImageDraw.Draw(img)


def box(d, rect, title, sub=None, fill=WHITE, line=BLUE, tcolor=INK, fs=22, sfs=15, radius=12):
    x0, y0, x1, y1 = rect
    d.rounded_rectangle(rect, radius=radius, fill=fill, outline=line, width=3)
    tf = f(fs, True)
    lines = [title]
    for ln in lines:
        w = tw(d, ln, tf)
        d.text(((x0 + x1) / 2 - w / 2, y0 + 14), ln, font=tf, fill=tcolor)
    if sub:
        sf = f(sfs)
        yy = y0 + 14 + fs + 8
        for ln in sub.split("\n"):
            w = tw(d, ln, sf)
            d.text(((x0 + x1) / 2 - w / 2, yy), ln, font=sf, fill=MUTED)
            yy += sfs + 6


def diamond(d, rect, text, fs=18):
    x0, y0, x1, y1 = rect
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    d.polygon([(cx, y0), (x1, cy), (cx, y1), (x0, cy)], fill=YELLOW_L, outline=YELLOW, width=3)
    font = f(fs, True)
    for i, ln in enumerate(text.split("\n")):
        w = tw(d, ln, font)
        d.text((cx - w / 2, cy - (fs + 4) * len(text.split("\n")) / 2 + i * (fs + 4)), ln, font=font, fill=INK)


def arrow(d, pts, label=None, color=LINE, width=2, fs=14, both=False, label_at=None):
    for i in range(len(pts) - 1):
        d.line([pts[i], pts[i + 1]], fill=color, width=width)
    import math
    def head(p0, p1):
        ang = math.atan2(p1[1] - p0[1], p1[0] - p0[0])
        for s in (0.5, -0.5):
            d.polygon([p1, (p1[0] - 12 * math.cos(ang - s), p1[1] - 12 * math.sin(ang - s)),
                       (p1[0] - 6 * math.cos(ang), p1[1] - 6 * math.sin(ang))], fill=color)
    head(pts[-2], pts[-1])
    if both:
        head(pts[1], pts[0])
    if label:
        font = f(fs)
        if label_at is None:
            a, b = pts[0], pts[-1]
            cx, cy = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        else:
            cx, cy = label_at
        w = tw(d, label, font)
        d.rectangle([cx - w / 2 - 4, cy - 10, cx + w / 2 + 4, cy + 14], fill=BG)
        d.text((cx - w / 2, cy - 8), label, font=font, fill=MUTED)


def tree(d, root, W, box_w=210, box_h=86, level_h=170, top=60, fs=20):
    leaves = []
    def collect(n):
        if not n.get("children"):
            leaves.append(n)
        else:
            for c in n["children"]:
                collect(c)
    collect(root)
    step = (W - 100) / max(1, len(leaves))
    for i, leaf in enumerate(leaves):
        leaf["x"] = 50 + step * (i + 0.5)
    def place(n, depth):
        n["y"] = top + depth * level_h
        if n.get("children"):
            for c in n["children"]:
                place(c, depth + 1)
            n["x"] = sum(c["x"] for c in n["children"]) / len(n["children"])
    place(root, 0)

    def draw_edges(n):
        if not n.get("children"):
            return
        for c in n["children"]:
            x0, y0 = n["x"], n["y"] + box_h
            x1, y1 = c["x"], c["y"]
            mid = (y0 + y1) / 2
            d.line([(x0, y0), (x0, mid), (x1, mid), (x1, y1)], fill=LINE, width=2)
            arrow(d, [(x1, mid), (x1, y1 - 2)], width=2)
            if c.get("couple"):
                d.rectangle([x1 + 6, mid - 12, x1 + 6 + tw(d, c["couple"], f(13)) + 8, mid + 10], fill=BG)
                d.text((x1 + 10, mid - 10), c["couple"], font=f(13), fill=MUTED)
            draw_edges(c)

    def draw_nodes(n):
        fill = BLUE_L if n.get("root") else WHITE
        line = ORANGE if n.get("root") else BLUE
        box(d, (n["x"] - box_w / 2, n["y"], n["x"] + box_w / 2, n["y"] + box_h), n["name"], n.get("sub"),
            fill=fill, line=line, fs=fs, sfs=14)
        for c in n.get("children", []):
            draw_nodes(c)

    draw_edges(root)
    draw_nodes(root)


def save(img, name):
    out = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "docs", "dfd")
    os.makedirs(out, exist_ok=True)
    path = os.path.join(out, name)
    img.save(path, "PNG")
    print("saved", path, img.size)
