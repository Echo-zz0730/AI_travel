# -*- coding: utf-8 -*-
"""生成设计说明书配图（架构图/模块图/数据模型/求助流程）"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "docs", "diagrams")
os.makedirs(OUT, exist_ok=True)

FONT = "C:/Windows/Fonts/msyh.ttc"
FONT_BD = "C:/Windows/Fonts/msyhbd.ttc"

ORANGE = "#FF6B4A"
ORANGE_L = "#FFF0EB"
INK = "#2A1F1A"
MUTED = "#7A7069"
LINE = "#E6DED7"
BG = "#FFFFFF"
GREEN = "#12A47A"
GREEN_L = "#EAF8F3"
RED = "#E5484D"
RED_L = "#FDECEC"
BLUE = "#3B6EA5"
BLUE_L = "#EDF3FA"
GRAY_L = "#F7F4F0"


def f(size, bold=False):
    return ImageFont.truetype(FONT_BD if bold else FONT, size)


def wrap(draw, text, font, max_w):
    lines, cur = [], ""
    for ch in text:
        if ch == "\n":
            lines.append(cur)
            cur = ""
            continue
        if draw.textlength(cur + ch, font=font) <= max_w:
            cur += ch
        else:
            lines.append(cur)
            cur = ch
    if cur:
        lines.append(cur)
    return lines


def box(draw, xy, title, sub=None, fill=BG, outline=LINE, title_color=INK, radius=18, fs=26, sub_fs=19):
    x0, y0, x1, y1 = xy
    draw.rounded_rectangle(xy, radius=radius, fill=fill, outline=outline, width=2)
    tf = f(fs, True)
    lines = wrap(draw, title, tf, x1 - x0 - 32)
    lh = fs + 8
    total_h = len(lines) * lh
    sub_lines = []
    if sub:
        sf = f(sub_fs)
        sub_lines = []
        for part in sub.split("\n"):
            sub_lines += wrap(draw, part, sf, x1 - x0 - 32)
        total_h += len(sub_lines) * (sub_fs + 8) + 6
    cy = (y0 + y1) / 2 - total_h / 2
    for ln in lines:
        w = draw.textlength(ln, font=tf)
        draw.text(((x0 + x1) / 2 - w / 2, cy), ln, font=tf, fill=title_color)
        cy += lh
    if sub_lines:
        cy += 6
        sf = f(sub_fs)
        for ln in sub_lines:
            w = draw.textlength(ln, font=sf)
            draw.text(((x0 + x1) / 2 - w / 2, cy), ln, font=sf, fill=MUTED)
            cy += sub_fs + 8


def arrow(draw, p1, p2, color=ORANGE, width=4, label=None, label_pos=0.5, dash=False):
    draw.line([p1, p2], fill=color, width=width)
    # 箭头
    import math
    ang = math.atan2(p2[1] - p1[1], p2[0] - p1[0])
    L = 16
    for s in (-0.45, 0.45):
        draw.line([p2, (p2[0] - L * math.cos(ang - s), p2[1] - L * math.sin(ang - s))], fill=color, width=width)
    if label:
        lf = f(18)
        w = draw.textlength(label, font=lf)
        lx = p1[0] + (p2[0] - p1[0]) * label_pos - w / 2
        ly = p1[1] + (p2[1] - p1[1]) * label_pos - 30
        draw.rectangle([lx - 8, ly - 4, lx + w + 8, ly + 26], fill=BG)
        draw.text((lx, ly), label, font=lf, fill=MUTED)


def canvas(w, h, title):
    img = Image.new("RGB", (w, h), BG)
    d = ImageDraw.Draw(img)
    d.text((40, 30), title, font=f(34, True), fill=INK)
    d.line([(40, 84), (w - 40, 84)], fill=LINE, width=2)
    return img, d


def save(img, name):
    path = os.path.join(OUT, name)
    img.save(path, "PNG")
    print("saved", path, img.size)


# ---------- 1. 总体架构 ----------
def architecture():
    W, H = 1600, 980
    img, d = canvas(W, H, "AI伴游 · 总体架构")
    layers = [
        ("客户端层", 110, 380, "运行在用户设备，零构建"),
        ("业务服务层", 400, 680, "一份逻辑三端复用"),
        ("数据与能力层", 700, 910, "离线优先，在线可选")
    ]
    for name, y0, y1, note in layers:
        d.rounded_rectangle([60, y0, 1540, y1], radius=24, fill=GRAY_L, outline=LINE, width=2)
        d.text((84, y0 + 14), name, font=f(24, True), fill=ORANGE)
        nf = f(17)
        nw = d.textlength(note, font=nf)
        d.text((1516 - nw, y0 + 18), note, font=nf, fill=MUTED)

    box(d, (200, 165, 760, 350), "微信小程序（原生）", "首页 · 陪伴 · 行程 · 翻译 · 求助 · 我的\nWXML / WXSS / ES Module", fill=BG)
    box(d, (820, 165, 1380, 350), "H5 演示站（原生）", "同一套交互与视觉，浏览器直接投屏\n无需安装，演示零风险", fill=BG)

    box(d, (200, 450, 760, 650), "共享业务逻辑 share/", "persona 人格对话 · itinerary 行程规划\ntranslate 离线翻译 · sos 紧急求助 · memory 记忆", fill=ORANGE_L, outline=ORANGE)
    box(d, (820, 450, 1380, 650), "API 网关 server/", "Node 原生 http，零第三方依赖\nREST + 静态站点 + JSON 存储", fill=BG)

    box(d, (200, 750, 580, 880), "JSON 数据存储", "用户画像 / 对话 / 行程 / 求助\n单文件，免部署数据库", fill=BG)
    box(d, (610, 750, 990, 880), "离线知识库", "POI 库 · 42 条短语 · 城市攻略\n文化禁忌 · 安全脚本", fill=GREEN_L, outline=GREEN)
    box(d, (1020, 750, 1380, 880), "可选在线能力", "DeepSeek 大模型 · 百度翻译\n未配置时自动降级", fill=BLUE_L, outline=BLUE)

    arrow(d, (480, 352), (480, 448), label="wxml / fetch", label_pos=0.5)
    arrow(d, (1100, 352), (1100, 448), label="fetch /api", label_pos=0.5)
    arrow(d, (762, 550), (816, 550), label="import", label_pos=0.5)
    arrow(d, (400, 652), (380, 748), label="读写", label_pos=0.5)
    arrow(d, (640, 652), (800, 748), label="检索", label_pos=0.5)
    arrow(d, (1100, 652), (1200, 748), label="可选调用", label_pos=0.5, color=BLUE)

    d.text((60, 930), "降级策略：无 Key → 规则引擎；无网 → 本地计算；无定位 → 手填地址。任何一环失败，业务不中断。",
           font=f(20), fill=MUTED)
    save(img, "architecture.png")


# ---------- 2. 模块结构 ----------
def modules():
    W, H = 1600, 760
    img, d = canvas(W, H, "四大模块与关键能力")
    d.rounded_rectangle([640, 100, 960, 180], radius=20, fill=ORANGE, outline=ORANGE)
    d.text((700, 116), "AI伴游", font=f(38, True), fill="#FFFFFF")

    cards = [
        ("P1 · AI 对话陪伴", ["3 套预设人格 + 自定义", "8 类意图识别", "事实记忆：城市/天数/预算", "规则引擎与大模型互相降级"], 40, ORANGE_L, ORANGE),
        ("P2 · 行程规划与提醒", ["确定性生成，可复现", "预算五段分配且守恒", "按天时间轴 + 6 条提醒", "装备清单随天气/偏好"], 420, GREEN_L, GREEN),
        ("P3 · 离线实时翻译", ["42 条常用短语", "90+ 词典条目", "句式 / 逐词两种策略", "未收录明确提示联网"], 800, BLUE_L, BLUE),
        ("P4 · 紧急求助", ["长按 1.5s + 5s 可取消", "5 场景 → 110/120/122", "位置/电量/网络短信", "静默模式与多渠道状态"], 1180, RED_L, RED)
    ]
    for title, subs, x, fill, line in cards:
        d.rounded_rectangle([x, 300, x + 360, 640], radius=22, fill=fill, outline=line, width=2)
        d.text((x + 26, 320), title, font=f(25, True), fill=INK)
        for i, s in enumerate(subs):
            d.ellipse([x + 30, 392 + i * 52, x + 38, 400 + i * 52], fill=line)
            d.text((x + 50, 382 + i * 52), s, font=f(20), fill=MUTED)
        arrow(d, (800, 182), (x + 180, 298), color=line, width=3)

    d.text((40, 690), "三端复用同一份 share/ 逻辑：小程序 import、H5 import、Node 服务 import，不存在第二套实现。",
           font=f(20), fill=MUTED)
    save(img, "modules.png")


# ---------- 3. 数据模型 ----------
def datamodel():
    W, H = 1600, 820
    img, d = canvas(W, H, "数据存储与关键字段（D1–D6）")
    d.text((40, 96), "与需求报告的数据字典一一对应；右侧标注读写该存储的主要加工", font=f(20), fill=MUTED)

    stores = [
        ("D1 用户画像", ["昵称 / 人格设定 / 紧急联系人", "语言偏好 / 预算习惯 / 旅行偏好"], "读写：P1 · P2 · P4", 60, 150, ORANGE),
        ("D2 对话记忆", ["消息列表 / 事实（城市·天数·预算）", "引擎标签 / 时间戳"], "读写：P1", 540, 150, BLUE),
        ("D3 行程库", ["按天条目 / 预算五段 / 提醒 / 装备", "行程状态与生成参数"], "读写：P2", 1020, 150, GREEN),
        ("D4 求助记录", ["场景 / 定位 / 电量 / 网络", "渠道状态 / 短信正文"], "读写：P4", 60, 450, RED),
        ("D5 知识库", ["城市攻略 / 文化禁忌 / 安全脚本", "POI 与餐饮数据"], "读：P1 · P2", 540, 450, ORANGE),
        ("D6 离线短语包", ["42 条中英短语 / 90+ 词典", "5 类场景"], "读：P3", 1020, 450, BLUE)
    ]
    for name, lines, rel, x, y, color in stores:
        d.rounded_rectangle([x, y, x + 480, y + 220], radius=20, fill=BG, outline=LINE, width=2)
        d.rectangle([x, y, x + 8, y + 220], fill=color)
        d.text((x + 30, y + 24), name, font=f(26, True), fill=INK)
        for i, s in enumerate(lines):
            d.text((x + 30, y + 78 + i * 34), s, font=f(19), fill=MUTED)
        d.rounded_rectangle([x + 30, y + 160, x + 30 + 220, y + 198], radius=10, fill=GRAY_L)
        d.text((x + 44, y + 166), rel, font=f(18), fill=color)

    d.text((60, 730), "说明：D5 / D6 以代码模块随包分发，不落库，保证断网可用；生产化可迁移为数据库表。",
           font=f(19), fill=MUTED)
    save(img, "datamodel.png")


# ---------- 4. 求助流程 ----------
def sos_flow():
    W, H = 1600, 700
    img, d = canvas(W, H, "紧急求助 · 防误触状态机")
    steps = [
        ("① 长按 1.5s", "按住不动才开始\n松开即取消", 70, 150, ORANGE_L, ORANGE),
        ("② 5s 倒计时", "大数字 + 取消按钮\n防误触核心窗口", 370, 150, RED_L, RED),
        ("③ 定位", "GPS / 基站 / Wi-Fi\n失败可手填地址", 670, 150, BLUE_L, BLUE),
        ("④ 组装求助", "时间/地点/电量/网络\n场景 → 110/120/122", 970, 150, GREEN_L, GREEN),
        ("⑤ 多渠道", "短信/拨号/位置卡片\n本地留痕", 1270, 150, BG, LINE)
    ]
    for title, desc, x, y, fill, line in steps:
        box(d, (x, y, x + 250, y + 190), title, desc, fill=fill, outline=line, fs=25, sub_fs=18)
    for i in range(len(steps) - 1):
        arrow(d, (steps[i][2] + 252, 245), (steps[i + 1][2] - 4, 245), color=ORANGE)

    d.rounded_rectangle([370, 420, 1520, 500], radius=16, fill=GRAY_L, outline=LINE)
    d.text((400, 440), "取消路径：倒计时内点「取消」→ 回到待机，不产生任何记录", font=f(20), fill=MUTED)
    d.text((400, 472), "静默模式：界面显示「网络检测中…」，短信内容不变，避免在求助人面前暴露动作", font=f(18), fill=MUTED)

    d.rounded_rectangle([70, 420, 340, 640], radius=16, fill=BG, outline=LINE)
    d.text((92, 438), "现场清单", font=f(22, True), fill=INK)
    tips = ["走向人多、有监控处", "把位置发给家人", "保持手机畅通", "等待救援不折返"]
    for i, t in enumerate(tips):
        d.text((92, 482 + i * 34), "· " + t, font=f(19), fill=MUTED)
    save(img, "sos-flow.png")


if __name__ == "__main__":
    architecture()
    modules()
    datamodel()
    sos_flow()