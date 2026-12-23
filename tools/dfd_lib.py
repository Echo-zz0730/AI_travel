# -*- coding: utf-8 -*-
"""DFD 绘图辅助：实体 / 加工 / 数据存储 / 正交数据流"""
import os
from PIL import Image, ImageDraw, ImageFont

FONT = "C:/Windows/Fonts/msyh.ttc"
FONT_BD = "C:/Windows/Fonts/msyhbd.ttc"

INK = "#2B2B2B"
MUTED = "#666666"
LINE = "#4A4A4A"
ENTITY_FILL = "#FFF4D6"
ENTITY_LINE = "#C9A227"
PROC_FILL = "#2E86C1"
STORE_FILL = "#E8F5E9"
STORE_LINE = "#2E7D32"
USER_FILL = "#FDE2E2"
USER_LINE = "#C0392B"
WHITE = "#FFFFFF"
BG = "#FFFFFF"


def f(size, bold=False):
    return ImageFont.truetype(FONT_BD if bold else FONT, size)


def tw(d, text, font):
    return d.textlength(text, font=font)


def wrap(d, text, font, maxw):
    lines, cur = [], ""
    for ch in text:
        if ch == "\n":
            lines.append(cur)
            cur = ""
            continue
        if tw(d, cur + ch, font) <= maxw:
            cur += ch
        else:
            lines.append(cur)
            cur = ch
    if cur:
        lines.append(cur)
    return lines


def new_canvas(w, h):
    img = Image.new("RGB", (w, h), BG)
    return img, ImageDraw.Draw(img)


def entity(d, box, title, sub=None, fill=ENTITY_FILL, line=ENTITY_LINE):
    x0, y0, x1, y1 = box
    d.rectangle(box, fill=fill, outline=line, width=3)
    tf = f(24, True)
    text = [title]
    if sub:
        text = [title] + wrap(d, sub, f(17), x1 - x0 - 20)
    total = len(text) * 30 - (8 if sub else 0)
    cy = (y0 + y1) / 2 - total / 2 + 4
    for i, ln in enumerate(text):
        font = tf if i == 0 else f(17)
        w = tw(d, ln, font)
        d.text(((x0 + x1) / 2 - w / 2, cy), ln, font=font, fill=INK)
        cy += 30 if i == 0 else 24


def process(d, box, code, name, fill=PROC_FILL):
    x0, y0, x1, y1 = box
    d.rounded_rectangle(box, radius=14, fill=fill, outline="#1B5E86", width=3)
    cf = f(19, True)
    nf = f(22, True)
    w1 = tw(d, code, cf)
    w2 = tw(d, name, nf)
    total_w = w1 + 12 + w2
    cy = (y0 + y1) / 2
    x = (x0 + x1) / 2 - total_w / 2
    d.text((x, cy - 12), code, font=cf, fill="#DCEFFA")
    d.text((x + w1 + 12, cy - 15), name, font=nf, fill=WHITE)


def store(d, box, code, name, fields=None):
    x0, y0, x1, y1 = box
    d.rectangle(box, fill=STORE_FILL, outline=STORE_LINE, width=3)
    d.line([(x0 + 1, y0 + 14), (x1 - 1, y0 + 14)], fill=STORE_LINE, width=3)
    d.text((x0 + 12, y0 + 21), code, font=f(16, True), fill=STORE_LINE)
    d.text((x0 + 12 + tw(d, code, f(16, True)) + 8, y0 + 21), name, font=f(17, True), fill=INK)
    if fields:
        yy = y0 + 52
        for ln in fields:
            d.text((x0 + 12, yy), ln, font=f(13), fill=MUTED)
            yy += 20


def arrow_head(d, p0, p1, color=LINE, size=13):
    import math
    ang = math.atan2(p1[1] - p0[1], p1[0] - p0[0])
    for s in (0.5, -0.5):
        d.polygon([
            p1,
            (p1[0] - size * math.cos(ang - s), p1[1] - size * math.sin(ang - s)),
            (p1[0] - size * 0.55 * math.cos(ang), p1[1] - size * 0.55 * math.sin(ang))
        ], fill=color)


def flow_label(d, text, cx, cy, fs=15, bold=False, color="#333333"):
    font = f(fs, bold)
    lines = text.split("\n")
    lw = max(tw(d, ln, font) for ln in lines)
    lh = len(lines) * (fs + 5)
    x = cx - lw / 2
    y = cy - lh / 2
    d.rectangle([x - 6, y - 3, x + lw + 6, y + lh + 1], fill=BG)
    yy = y
    for ln in lines:
        d.text((cx - tw(d, ln, font) / 2, yy), ln, font=font, fill=color)
        yy += fs + 5


def flow(d, points, label=None, label_at=None, color=LINE, width=2, fs=15, bold=False, both=False):
    for i in range(len(points) - 1):
        d.line([points[i], points[i + 1]], fill=color, width=width, joint="curve")
    arrow_head(d, points[-2], points[-1], color)
    if both:
        arrow_head(d, points[1], points[0], color)
    if label:
        if label_at is None:
            a, b = points[0], points[-1]
            label_at = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        flow_label(d, label, label_at[0], label_at[1], fs, bold)


def flow_text(d, text, pos, fs=15):
    flow_label(d, text, pos[0], pos[1], fs)


def save(img, name):
    out = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "docs", "dfd")
    os.makedirs(out, exist_ok=True)
    path = os.path.join(out, name)
    img.save(path, "PNG")
    print("saved", path, img.size)
