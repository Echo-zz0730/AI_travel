# -*- coding: utf-8 -*-
"""按 390×844 规格绘制界面设计稿（与 H5/小程序共用设计令牌）"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "docs", "screenshots")
os.makedirs(OUT, exist_ok=True)

S = 2
W, H = 390 * S, 844 * S
FONT = "C:/Windows/Fonts/msyh.ttc"
FONT_BD = "C:/Windows/Fonts/msyhbd.ttc"
EMOJI_FONT = "C:/Windows/Fonts/seguiemj.ttf"

ORANGE = "#FF6B4A"
ORANGE_D = "#E8552F"
INK = "#2A1F1A"
MUTED = "#8A8078"
BG = "#F7F4F0"
WHITE = "#FFFFFF"
GREEN = "#12A47A"
RED = "#E5484D"
LINE = "#EDE7E2"


def f(size, bold=False):
    return ImageFont.truetype(FONT_BD if bold else FONT, int(size * S))


def etext(d, x, y, s, size=16, anchor="mm"):
    font = ImageFont.truetype(EMOJI_FONT, int(size * S))
    d.text((x * S, y * S), s, font=font, fill=(0, 0, 0), anchor=anchor, embedded_color=True)


def tw(d, text, font):
    return d.textlength(text, font=font)


def text(d, x, y, s, size=13, color=INK, bold=False, anchor="la", maxw=None):
    font = f(size, bold)
    if maxw:
        lines = []
        cur = ""
        for ch in s:
            if tw(d, cur + ch, font) <= maxw * S:
                cur += ch
            else:
                lines.append(cur)
                cur = ch
        if cur:
            lines.append(cur)
    else:
        lines = [s]
    yy = y
    for ln in lines:
        w = tw(d, ln, font) / S
        xx = x
        if anchor == "ma":
            xx = x - w / 2
        elif anchor == "ra":
            xx = x - w
        d.text((xx * S, yy * S), ln, font=font, fill=color)
        yy += size * 1.55


def rrect(d, x, y, w, h, r=16, fill=WHITE, outline=None, width=1):
    d.rounded_rectangle([x * S, y * S, (x + w) * S, (y + h) * S], radius=r * S,
                        fill=fill, outline=outline, width=int(width * S))


def circle(d, cx, cy, r, fill, outline=None, width=1):
    d.ellipse([(cx - r) * S, (cy - r) * S, (cx + r) * S, (cy + r) * S],
              fill=fill, outline=outline, width=int(width * S))


def vertical_gradient(img, y0, y1, c1, c2):
    d = ImageDraw.Draw(img)
    for yy in range(int(y0 * S), int(y1 * S)):
        t = (yy - y0 * S) / max(1, (y1 - y0) * S)
        r = int(c1[0] + (c2[0] - c1[0]) * t)
        g = int(c1[1] + (c2[1] - c1[1]) * t)
        b = int(c1[2] + (c2[2] - c1[2]) * t)
        d.line([(0, yy), (W, yy)], fill=(r, g, b))


def status_bar(d, light=True):
    color = WHITE if light else INK
    text(d, 22, 12, "9:41", 12, color, True)
    # 信号 / 电量
    for i in range(4):
        h = 3 + i * 1.6
        d.rectangle([(300 + i * 5) * S, (22 - h) * S, (303 + i * 5) * S, 22 * S], fill=color)
    rrect(d, 330, 12, 22, 11, 3, fill=None, outline=color, width=1)
    d.rectangle([332 * S, 14 * S, 348 * S, 21 * S], fill=color)
    d.rectangle([353 * S, 15 * S, 355 * S, 20 * S], fill=color)


def tabbar(d, active):
    rrect(d, 0, 780, 390, 64, 0, fill=WHITE)
    d.line([(0, 780 * S), (390 * S, 780 * S)], fill=LINE, width=1)
    items = [("🏠", "首页"), ("💬", "陪伴"), ("🗺️", "行程"), ("🌐", "翻译"), ("👤", "我的")]
    for i, (icon, label) in enumerate(items):
        cx = 39 + i * 78
        color = ORANGE if label == active else MUTED
        etext(d, cx, 800, icon, 15)
        text(d, cx, 816, label, 10, color, label == active, "ma")


def header(d, title, sub=None):
    rrect(d, 0, 0, 390, 92, 0, fill=BG)
    text(d, 20, 50, title, 20, INK, True)
    if sub:
        text(d, 20, 74, sub, 11, MUTED)


def home():
    img = Image.new("RGB", (W, H), BG)
    vertical_gradient(img, 0, 218, (255, 138, 101), (242, 84, 58))
    d = ImageDraw.Draw(img)
    status_bar(d, True)
    text(d, 20, 54, "晚上好，旅行者", 19, WHITE, True)
    text(d, 20, 84, "杭州今天 22℃，适合走西湖", 11, "#FFE7DE")
    circle(d, 340, 66, 24, "#FF9C7E")
    etext(d, 340, 66, "🌿", 18)

    # 下一次出发
    rrect(d, 16, 132, 358, 148, 20, WHITE)
    text(d, 32, 146, "下一次出发 · 还有 5 天", 10, MUTED)
    text(d, 32, 164, "杭州", 27, INK, True)
    text(d, 32, 202, "11.20 - 11.22 · 3 天 · 舒适", 11, MUTED)
    rrect(d, 282, 146, 76, 24, 12, "#FFF0EB")
    text(d, 320, 158, "3 天 2 晚", 9, ORANGE, True, "ma")
    rrect(d, 32, 228, 326, 6, 3, LINE)
    rrect(d, 32, 228, 130, 6, 3, ORANGE)
    text(d, 32, 240, "预算 ￥2,000 · 预计 ￥1,242", 10, MUTED)
    text(d, 358, 246, "查看行程 ›", 10, ORANGE, True, "ra")

    # 快捷入口
    cards = [("🗺️", "智能规划", "按天排好，预算分明"), ("🌐", "实时翻译", "离线 42 条应急短语"),
             ("🧭", "人格设定", "三种语气，随时切换"), ("🆘", "紧急求助", "长按 1.5 秒，5 秒可取消")]
    for i, (icon, t1, t2) in enumerate(cards):
        x = 16 + (i % 2) * 182
        y = 296 + (i // 2) * 106
        rrect(d, x, y, 174, 96, 18, WHITE)
        etext(d, x + 22, y + 22, icon, 16)
        text(d, x + 14, y + 40, t1, 13, INK, True)
        text(d, x + 14, y + 62, t2, 9, MUTED)

    # 安全状态
    rrect(d, 16, 516, 358, 52, 14, WHITE)
    circle(d, 36, 542, 5, GREEN)
    text(d, 50, 531, "紧急联系人 妈妈 · 已设置", 11, INK)
    text(d, 50, 548, "电量 23% 时自动提示，求助短信含定位", 9, MUTED)
    text(d, 346, 542, "修改", 10, ORANGE, True, "ra")

    text(d, 20, 590, "零成本演示版 · 无 Key 也能用", 9, MUTED)
    rrect(d, 20, 606, 88, 22, 11, "#FFF0EB")
    text(d, 64, 617, "离线模式", 9, ORANGE, True, "ma")

    # 悬浮求助
    circle(d, 330, 700, 34, "#FDECEC")
    circle(d, 330, 700, 28, RED)
    text(d, 330, 700, "求助", 12, WHITE, True, "ma")
    tabbar(d, "首页")
    img.save(os.path.join(OUT, "ui-home.png"))


def chat():
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    header(d, "陪伴", "小旅 · 温柔耐心")
    status_bar(d, False)

    rrect(d, 16, 98, 358, 58, 16, WHITE)
    circle(d, 40, 127, 20, "#FFF0EB")
    etext(d, 40, 127, "🌿", 15)
    text(d, 68, 110, "小旅", 12, INK, True)
    text(d, 68, 130, "记住：杭州 3 天 · 预算 2000", 9, MUTED)
    rrect(d, 300, 112, 60, 22, 11, "#FFF0EB")
    text(d, 330, 123, "本地规则", 8, ORANGE, True, "ma")

    # 用户气泡
    rrect(d, 138, 176, 236, 46, 16, ORANGE)
    text(d, 154, 188, "我想去杭州玩三天，预算 2000，一个人", 10, WHITE, False, maxw=206)

    # AI 气泡
    rrect(d, 16, 236, 300, 132, 16, WHITE)
    text(d, 32, 250, "别急呀，我在呢。杭州 3 天的话，第一天先把断桥", 10, INK, False, maxw=268)
    text(d, 32, 272, "走透，第二天去河坊街，第三天留给西溪湿地和", 10, INK, False, maxw=268)
    text(d, 32, 294, "返程。预算 2000 够用，我把住宿和餐饮分开记。", 10, INK, False, maxw=268)
    text(d, 32, 322, "要我直接生成一版行程吗？", 10, INK, False, maxw=268)
    text(d, 32, 344, "本地规则 · 记住 杭州/3天/2000元", 8, MUTED)

    # 快捷问句
    chips = ["帮我排个杭州 3 天行程", "一个人晚上出门安全吗", "怎么用离线翻译"]
    for i, c in enumerate(chips):
        y = 392 + i * 40
        rrect(d, 16, y, 268, 30, 15, WHITE, LINE)
        text(d, 30, y + 8, c, 10, INK)

    # 输入区
    rrect(d, 0, 724, 390, 56, 0, WHITE)
    d.line([(0, 724 * S), (390 * S, 724 * S)], fill=LINE, width=1)
    rrect(d, 16, 736, 286, 34, 17, "#F2EEE9")
    text(d, 30, 745, "说点什么…", 10, MUTED)
    circle(d, 336, 753, 18, ORANGE)
    text(d, 336, 753, "↑", 14, WHITE, True, "ma")
    tabbar(d, "陪伴")
    img.save(os.path.join(OUT, "ui-chat.png"))


def trip():
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    header(d, "行程", "杭州 · 3 天 · 舒适")
    status_bar(d, False)

    rrect(d, 16, 98, 358, 82, 18, WHITE)
    text(d, 32, 110, "杭州", 19, INK, True)
    text(d, 32, 140, "11.20 - 11.22 · 3 天 · 预算 ￥2,000", 9, MUTED)
    rrect(d, 276, 110, 82, 24, 12, "#EAF8F3")
    text(d, 317, 122, "预计 ￥1,242", 8, GREEN, True, "ma")

    # 预算条
    rrect(d, 16, 192, 358, 96, 18, WHITE)
    text(d, 32, 204, "预算分配", 10, MUTED, True)
    segs = [(0.24, "#FFB199"), (0.30, "#8FD3C0"), (0.20, "#FFD98E"), (0.16, "#9FC4EC"), (0.10, "#D9D2CC")]
    x = 32
    for ratio, color in segs:
        w = 326 * ratio
        d.rectangle([x * S, 226 * S, (x + w) * S, 238 * S], fill=color)
        x += w
    labels = [("交通", "￥480"), ("住宿", "￥600"), ("餐饮", "￥400"), ("门票", "￥320"), ("备用", "￥200")]
    for i, (n, v) in enumerate(labels):
        cx = 46 + (i % 3) * 112
        cy = 252 + (i // 3) * 24
        circle(d, cx - 8, cy + 5, 3, segs[i][1])
        text(d, cx, cy - 2, n + " " + v, 9, MUTED)

    # 时间轴
    text(d, 20, 304, "第 1 天 · 11-20 · 抵达与熟悉", 12, INK, True)
    items = [("09:00", "抵达杭州，先放行李", "交通 · 60 分钟", 0),
             ("09:30", "西溪湿地", "门票 ￥80 · 建议 90 分钟", 80),
             ("12:00", "午餐 · 片儿川", "￥20 · 奎元馆", 20),
             ("14:00", "龙井村", "免费 · 茶农家里先问价", 0)]
    for i, (tm, title, sub, cost) in enumerate(items):
        y = 330 + i * 72
        text(d, 20, y + 4, tm, 9, MUTED)
        circle(d, 66, y + 9, 4, ORANGE if i else "#FFB199")
        if i < len(items) - 1:
            d.line([(66 * S, (y + 14) * S), (66 * S, (y + 72) * S)], fill=LINE, width=2)
        text(d, 80, y, title, 11, INK, True)
        text(d, 80, y + 20, sub, 9, MUTED)
        if cost:
            text(d, 340, y, "￥" + str(cost), 9, ORANGE, True, "ra")
        d.line([(80 * S, (y + 56) * S), (358 * S, (y + 56) * S)], fill="#F5F1ED", width=1)

    rrect(d, 16, 628, 358, 62, 16, "#FFF7F3", "#FFD8CB")
    text(d, 30, 640, "提醒 · 出发前 1 天 20:00", 9, ORANGE, True)
    text(d, 30, 658, "证件、预约、天气再确认一遍", 10, INK)
    text(d, 30, 674, "热门博物馆需提前 3-7 天实名预约", 8, MUTED)

    rrect(d, 16, 702, 173, 40, 20, WHITE, ORANGE)
    text(d, 102, 717, "保存行程", 11, ORANGE, True, "ma")
    rrect(d, 201, 702, 173, 40, 20, ORANGE)
    text(d, 287, 717, "让 AI 再调一版", 11, WHITE, True, "ma")
    tabbar(d, "行程")
    img.save(os.path.join(OUT, "ui-trip.png"))


def translate():
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    header(d, "翻译", "离线优先 · 42 条应急短语")
    status_bar(d, False)

    rrect(d, 16, 100, 358, 42, 21, WHITE)
    text(d, 195, 112, "中文  →  English", 11, INK, True, "ma")

    rrect(d, 16, 154, 358, 116, 18, WHITE)
    text(d, 32, 168, "洗手间在哪里", 17, INK)
    text(d, 358, 246, "12 / 500", 9, MUTED, False, "ra")
    rrect(d, 16, 282, 358, 42, 21, ORANGE)
    text(d, 195, 296, "翻译", 12, WHITE, True, "ma")

    rrect(d, 16, 336, 358, 104, 18, WHITE)
    text(d, 32, 348, "Where is the restroom?", 15, INK, True)
    text(d, 32, 378, "离线句式翻译 · 无需网络", 9, MUTED)
    rrect(d, 32, 400, 60, 22, 11, "#EAF8F3")
    text(d, 62, 411, "已命中", 8, GREEN, True, "ma")
    text(d, 330, 404, "复制", 10, ORANGE, True, "ra")

    text(d, 20, 460, "常用短语", 10, MUTED, True)
    cats = ["紧急求助", "交通问路", "餐饮点单", "购物结账", "酒店住宿"]
    x = 16
    for i, c in enumerate(cats):
        w = tw(d, c, f(9)) / S + 24
        rrect(d, x, 480, w, 26, 13, ORANGE if i == 0 else WHITE, None if i == 0 else LINE)
        text(d, x + w / 2, 487, c, 9, WHITE if i == 0 else MUTED, i == 0, "ma")
        x += w + 8

    phrases = [("救命！请帮帮我", "Help! Please help me."),
               ("我迷路了", "I'm lost."),
               ("请叫救护车", "Please call an ambulance.")]
    for i, (zh, en) in enumerate(phrases):
        y = 522 + i * 62
        rrect(d, 16, y, 358, 54, 14, WHITE)
        text(d, 30, y + 8, zh, 11, INK, True)
        text(d, 30, y + 28, en, 10, MUTED)
        text(d, 340, y + 18, "→", 12, ORANGE, True, "ra")

    rrect(d, 16, 714, 358, 44, 12, "#F2EEE9")
    text(d, 30, 726, "无网络时自动使用离线短语包（42 条）", 9, MUTED)
    tabbar(d, "翻译")
    img.save(os.path.join(OUT, "ui-translate.png"))


def sos():
    img = Image.new("RGB", (W, H), BG)
    vertical_gradient(img, 0, 300, (229, 72, 77), (196, 44, 52))
    d = ImageDraw.Draw(img)
    status_bar(d, True)
    text(d, 20, 54, "紧急求助", 18, WHITE, True)
    text(d, 20, 82, "仅在真正需要时使用，5 秒内可取消", 9, "#FFD9DB")

    circle(d, 195, 176, 54, "#FFFFFF")
    circle(d, 195, 176, 46, RED)
    text(d, 195, 168, "长按", 13, WHITE, True, "ma")
    text(d, 195, 188, "1.5 秒", 9, "#FFD9DB", False, "ma")
    text(d, 195, 250, "长按 1.5 秒开始，5 秒内可取消", 9, "#FFD9DB", False, "ma")

    rrect(d, 16, 300, 358, 124, 20, WHITE)
    text(d, 32, 314, "选择场景", 10, MUTED, True)
    scenes = ["身体不适", "人身安全", "迷路走失", "交通事故", "其他"]
    for i, s in enumerate(scenes):
        col = i % 3
        row = i // 3
        x = 32 + col * 108
        y = 338 + row * 40
        fill = "#FDECEC" if i == 0 else "#F7F4F0"
        rrect(d, x, y, 100, 32, 16, fill, RED if i == 0 else None)
        text(d, x + 50, y + 9, s, 9, RED if i == 0 else MUTED, i == 0, "ma")

    rrect(d, 16, 438, 358, 52, 14, WHITE)
    text(d, 32, 450, "静默求助", 11, INK, True)
    text(d, 32, 468, "界面显示为「网络检测」，短信内容不变", 9, MUTED)
    rrect(d, 310, 454, 44, 24, 12, "#E5E1DC")
    circle(d, 320, 466, 10, WHITE)

    text(d, 20, 508, "最近一次求助", 10, MUTED, True)
    rrect(d, 16, 528, 358, 176, 18, WHITE)
    text(d, 32, 540, "2026-11-15 14:30 · 身体不适", 10, INK, True)
    text(d, 32, 562, "定位：30.259000, 120.148000（精度 12 米）", 9, MUTED)
    text(d, 32, 582, "电量：23% / 网络：4G", 9, MUTED)
    rrect(d, 32, 604, 326, 76, 10, "#F7F4F0")
    text(d, 42, 612, "【AI伴游·紧急求助】… 在 杭州市西湖区", 8, INK)
    text(d, 42, 628, "断桥残雪 发出求助。场景：身体不适", 8, INK)
    text(d, 42, 644, "定位：30.259000, 120.148000", 8, INK)
    text(d, 42, 660, "请尽快联系：妈妈 13800138000", 8, INK)

    rrect(d, 16, 718, 173, 40, 20, RED)
    text(d, 102, 733, "拨打 120", 11, WHITE, True, "ma")
    rrect(d, 201, 718, 173, 40, 20, WHITE, RED)
    text(d, 287, 733, "复制短信", 11, RED, True, "ma")
    img.save(os.path.join(OUT, "ui-sos.png"))


if __name__ == "__main__":
    home()
    chat()
    trip()
    translate()
    sos()
    print("ui mockups saved to", OUT)
