# -*- coding: utf-8 -*-
from PIL import Image
p = r"C:\Users\Acer\.dsh\attachments\v1\objects\39\391ffe813de63b9c8aa98b280843b2fca10b437191879f472b90da643181866a"
im = Image.open(p).convert("RGB")
print("size", im.size)
w, h = im.size
# 取若干点：内容区、tabBar、状态栏
pts = [("content-upper", 0.5, 0.25), ("content-mid", 0.5, 0.45), ("content-lower", 0.5, 0.75),
       ("tabbar", 0.5, 0.93), ("statusbar", 0.5, 0.06)]
for name, fx, fy in pts:
    x, y = int(w * fx), int(h * fy)
    print(name, (x, y), im.getpixel((x, y)))
# 统计内容区最常见的颜色
from collections import Counter
c = Counter()
for y in range(int(h*0.2), int(h*0.8), 5):
    for x in range(int(w*0.03), int(w*0.25), 5):
        c[im.getpixel((x, y))] += 1
print("top colors:", c.most_common(5))
