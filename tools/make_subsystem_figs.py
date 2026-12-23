# -*- coding: utf-8 -*-
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chart_lib import (canvas, box, diamond, arrow, tree, save, f, tw,
                       INK, MUTED, LINE, WHITE, BG, BLUE, BLUE_L, ORANGE, ORANGE_L,
                       GREEN, GREEN_L, YELLOW_L, RED, RED_L)


def layered():
    W, H = 1600, 920
    img, d = canvas(W, H)
    bands = [
        (50, 60, 1560, 220, "应用层"),
        (50, 270, 1560, 470, "服务层"),
        (50, 520, 1560, 700, "模型 / 能力层"),
        (50, 750, 1560, 890, "支撑层"),
    ]
    for x0, y0, x1, y1, name in bands:
        d.rounded_rectangle([x0, y0, x1, y1], radius=18, fill="#FAF8F6", outline="#EDE7E2", width=2)
        d.text((x0 + 18, y0 + 10), name, font=f(20, True), fill=ORANGE)

    box(d, (140, 110, 440, 200), "翻译页", "双语对照 · 离线包", fill=ORANGE_L, line=ORANGE)
    box(d, (460, 110, 760, 200), "求助页", "长按 · 倒计时 · 静默", fill=ORANGE_L, line=ORANGE)
    box(d, (1100, 110, 1400, 200), "概览页", "子系统状态 · 演示路径", fill=ORANGE_L, line=ORANGE)

    box(d, (120, 310, 380, 440), "翻译服务", "扇入 2 · 扇出 3", fill=BLUE_L, line=BLUE)
    box(d, (440, 310, 700, 440), "求助服务", "扇入 3 · 扇出 5", fill=BLUE_L, line=BLUE)
    box(d, (760, 310, 1020, 440), "定位服务", "GPS / 基站 / Wi-Fi", fill=BLUE_L, line=BLUE)
    box(d, (1080, 310, 1340, 440), "通知适配", "短信 / 拨号 / 卡片", fill=BLUE_L, line=BLUE)

    box(d, (80, 550, 280, 660), "D6 离线短语包", "42 短语 + 词典", fill=GREEN_L, line=GREEN)
    box(d, (320, 550, 520, 660), "在线翻译 API", "可选，失败降级", fill=YELLOW_L, line="#C9A227")
    box(d, (560, 550, 760, 660), "D4 求助记录", "场景 / 定位 / 渠道", fill=GREEN_L, line=GREEN)
    box(d, (820, 550, 1020, 660), "定位 API", "GCJ-02 坐标", fill=YELLOW_L, line="#C9A227")
    box(d, (1080, 550, 1280, 660), "短信 / 电话", "系统能力", fill=YELLOW_L, line="#C9A227")

    box(d, (120, 770, 700, 870), "共享核心 share/", "画像 · 记忆 · 工具 · 单一逻辑源", fill=WHITE, line=BLUE)
    box(d, (760, 770, 1400, 870), "JSON 存储", "store.json · 免部署数据库", fill=WHITE, line=BLUE)

    arrow(d, [(290, 200), (290, 310)], "打开页面")
    arrow(d, [(610, 200), (610, 310)], "打开页面")
    arrow(d, [(200, 440), (200, 550)], "读 D6", label_at=(150, 500))
    arrow(d, [(310, 440), (420, 550)], "请求 / 回退", label_at=(420, 505))
    arrow(d, [(700, 375), (760, 375)], "调用")
    arrow(d, [(890, 440), (890, 550)], "定位", label_at=(930, 505))
    arrow(d, [(620, 440), (620, 550)], "记录", label_at=(660, 505))
    arrow(d, [(1210, 440), (1180, 550)], "分发", label_at=(1245, 505))
    arrow(d, [(700, 295), (1210, 295), (1210, 310)], "通知", label_at=(950, 280))
    arrow(d, [(530, 770), (530, 440)], "共享画像 / 记忆", label_at=(530, 715))
    arrow(d, [(760, 820), (700, 820)], "持久化", label_at=(730, 846))

    save(img, "subsys-1-architecture.png")


def translate_tree():
    W, H = 1600, 640
    img, d = canvas(W, H)
    root = {
        "name": "翻译控制器", "sub": "P3 翻译页", "root": True,
        "children": [
            {"name": "输入识别", "sub": "文本 / 语音 / 图片", "couple": "源文本", "children": [
                {"name": "ASR 转写", "sub": "语音 → 文本"},
                {"name": "OCR 识别", "sub": "图片 → 文本"},
            ]},
            {"name": "翻译调度", "sub": "主备切换", "couple": "译文", "children": [
                {"name": "在线翻译适配", "sub": "超时 2s"},
                {"name": "离线短语匹配", "sub": "D6 · 42 条"},
                {"name": "词典分词", "sub": "逐词兜底"},
            ]},
            {"name": "结果输出", "sub": "双语 / 朗读", "couple": "F2", "children": [
                {"name": "双语对照", "sub": "屏幕显示"},
                {"name": "TTS 合成", "sub": "可选"},
            ]},
        ],
    }
    tree(d, root, W, box_w=196, box_h=84, level_h=170, top=50, fs=19)
    save(img, "subsys-2-translate-structure.png")


def sos_tree():
    W, H = 1600, 560
    img, d = canvas(W, H)
    root = {
        "name": "求助控制器", "sub": "P4 求助页", "root": True,
        "children": [
            {"name": "触发校验", "sub": "长按 1.5s\n静默模式"},
            {"name": "定位融合", "sub": "多源定位", "couple": "坐标", "children": [
                {"name": "GPS + 基站融合", "sub": "≤ 3s"},
                {"name": "手填地址兜底", "sub": "定位失败"},
            ]},
            {"name": "短信组装", "sub": "时间 / 地点\n电量 / 网络"},
            {"name": "渠道分发", "sub": "多渠道通知", "couple": "F11 / F12", "children": [
                {"name": "短信 + 拨号", "sub": "联系人 / 110"},
                {"name": "位置卡片 + 留痕", "sub": "D4"},
            ]},
            {"name": "记录落库", "sub": "D4 求助记录"},
        ],
    }
    tree(d, root, W, box_w=210, box_h=92, level_h=170, top=40, fs=20)
    save(img, "subsys-3-sos-structure.png")


def locate_flow():
    W, H = 1600, 650
    img, d = canvas(W, H)
    box(d, (50, 230, 250, 330), "求助触发", "长按 / 静默", fill=ORANGE_L, line=ORANGE)
    box(d, (310, 230, 510, 330), "权限与开关", "定位授权 / 电量", fill=BLUE_L, line=BLUE)
    diamond(d, (570, 215, 750, 345), "GPS\n成功?", fs=18)
    box(d, (810, 230, 1010, 330), "基站 + Wi-Fi", "融合定位", fill=BLUE_L, line=BLUE)
    diamond(d, (1070, 215, 1250, 345), "定位\n成功?", fs=18)
    box(d, (1310, 230, 1510, 330), "手填地址", "兜底输入", fill=RED_L, line=RED)
    box(d, (620, 470, 1020, 580), "生成求助记录", "来源 / 精度 / 时间 / 场景", fill=GREEN_L, line=GREEN)

    arrow(d, [(250, 280), (310, 280)])
    arrow(d, [(510, 280), (570, 280)])
    arrow(d, [(660, 345), (660, 470)], "是", label_at=(685, 405))
    arrow(d, [(750, 280), (810, 280)], "否", label_at=(778, 255))
    arrow(d, [(1010, 280), (1070, 280)])
    arrow(d, [(1160, 345), (1160, 420), (800, 420), (800, 470)], "是", label_at=(1180, 362))
    arrow(d, [(1250, 280), (1310, 280)], "否", label_at=(1278, 255))
    arrow(d, [(1410, 330), (1410, 440), (950, 440), (950, 470)], None)
    d.text((60, 600), "全程目标 ≤ 3 秒；无网络时仅本地留痕，定位失败不阻断求助记录生成。", font=f(17), fill=MUTED)
    save(img, "subsys-4-locate-flow.png")


if __name__ == "__main__":
    layered()
    translate_tree()
    sos_tree()
    locate_flow()