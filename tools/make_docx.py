# -*- coding: utf-8 -*-
"""生成《AI伴游 软件设计说明书》"""
import os
import sys
from docx import Document
from docx.shared import Pt, Cm
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from docx_lib import (para, heading, caption, table, image, image_grid, code_block, bullet,
                      header_footer, toc_field, set_font, INK, ORANGE, MUTED)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOCS = os.path.join(ROOT, "docs")
DIAG = os.path.join(DOCS, "diagrams")
SHOTS = os.path.join(DOCS, "screenshots")
OUT = os.path.join(DOCS, "软件设计说明书.docx")


def setup():
    doc = Document()
    sec = doc.sections[0]
    sec.page_width = Cm(21)
    sec.page_height = Cm(29.7)
    sec.top_margin = Cm(2.4)
    sec.bottom_margin = Cm(2.2)
    sec.left_margin = Cm(2.8)
    sec.right_margin = Cm(2.6)

    st = doc.styles["Normal"]
    st.font.name = "Times New Roman"
    st.font.size = Pt(10.5)
    try:
        rpr = st.element.get_or_add_rPr()
        rfonts = rpr.get_or_add_rFonts()
        rfonts.set(qn("w:eastAsia"), "宋体")
    except Exception:
        pass

    header_footer(doc, "AI伴游 · 软件设计说明书")
    return doc


def cover(doc):
    for _ in range(4):
        para(doc, "", indent=False, after=0)
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run("AI伴游 · 技术设计文档")
    set_font(r, 14, False, MUTED, "黑体")

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(18)
    r = p.add_run("AI伴游")
    set_font(r, 34, True, INK, "黑体")

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run("—— 你的专属旅行搭子 ——")
    set_font(r, 16, False, MUTED, "宋体")

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(28)
    r = p.add_run("软 件 设 计 说 明 书")
    set_font(r, 26, True, ORANGE, "黑体")

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(8)
    r = p.add_run("Software Design Specification · v1.0")
    set_font(r, 11, False, MUTED)

    for _ in range(5):
        para(doc, "", indent=False, after=0)

    info = [
        ("项目名称", "AI伴游——你的专属旅行搭子"),
        ("文档类型", "软件设计说明书（配合《软件需求报告》使用）"),
        ("项目成员", "AI伴游项目组"),
        ("项目类型", "AI伴游项目"),
        ("完成日期", "2026 年 11 月"),
        ("版本", "v1.0（对应可运行原型）"),
    ]
    t = doc.add_table(rows=len(info), cols=2)
    t.alignment = 1
    for i, (k, v) in enumerate(info):
        c0, c1 = t.cell(i, 0), t.cell(i, 1)
        c0.text = ""
        c1.text = ""
        r0 = c0.paragraphs[0].add_run(k)
        set_font(r0, 11, True, MUTED, "宋体")
        r1 = c1.paragraphs[0].add_run(v)
        set_font(r1, 11, False, INK, "宋体")
        c0.width = Cm(3.2)
        c1.width = Cm(11.0)

    para(doc, "", indent=False)
    para(doc, "本说明书描述系统的总体架构、模块算法、数据模型、接口、界面与验收结果，"
              "并给出零成本部署方案。文中所有功能均已在随附原型中实现并通过自动验收。",
         size=10.5, indent=True, after=0)

    doc.add_page_break()


def toc(doc):
    heading(doc, "目录", 1)
    toc_field(doc)
    para(doc, "提示：在 Word 中右键点击上方目录，选择「更新域 → 更新整个目录」即可生成页码。",
         size=9, indent=False, color=MUTED)
    doc.add_page_break()


def ch1(doc):
    heading(doc, "1 引言", 1)
    heading(doc, "1.1 编写目的", 2)
    para(doc, "本文档在《AI伴游——你的专属旅行搭子 软件需求报告》的基础上，给出系统的总体架构、"
              "模块划分与详细算法、数据模型、接口约定、界面规范与测试验收结果，作为项目设计评审、"
              "组内开发与演示的共同依据。")
    para(doc, "与需求报告不同的是，本文档的每一条设计都对应仓库中可运行、可验证的代码：功能不是描述出来的，"
              "而是跑出来的。")

    heading(doc, "1.2 项目背景与范围", 2)
    para(doc, "需求报告定义了四大功能模块（AI 对话陪伴、智能行程规划与提醒、实时翻译、紧急求助与安全监测）、"
              "15 条数据流与 D1–D6 六个数据存储。这些内容面向完整产品，涉及地图、短信、报警、离线模型等外部依赖，"
              "直接实现既不现实，也无法在项目周期内验证。")
    para(doc, "因此本次设计做了一次明确的收敛：保留四大模块的用户价值与核心链路，去掉需要资质、付费或长期数据积累的部分，"
              "形成可在普通笔记本上完整演示的最小可行产品（MVP）。收敛结果见表 2-3。")

    heading(doc, "1.3 术语", 2)
    table(doc, [
        ["术语", "含义"],
        ["MVP", "最小可行产品，只保留能验证核心价值的功能"],
        ["降级（fallback）", "在线能力不可用时，自动切换到本地规则或离线数据，业务不中断"],
        ["确定性生成", "相同输入必然得到相同输出，便于测试、复现与演示演示"],
        ["单一逻辑源", "业务逻辑只写一份（share/），三端通过同步或引用复用"],
        ["离线优先", "优先使用本地数据与本地计算，在线能力只做增强"],
    ], widths=[3.5, 12.0])

    heading(doc, "1.4 参考资料", 2)
    bullet(doc, "《AI伴游——你的专属旅行搭子 软件需求报告》，2026 年 10 月")
    bullet(doc, "docs/ARCHITECTURE.md，本项目架构契约（模块 API 与接口字段）")
    bullet(doc, "docs/UI-SPEC.md，界面规范（设计令牌与页面规格）")
    bullet(doc, "docs/接口文档.md、docs/数据库设计.md，实现后的接口与数据说明")


def ch2(doc):
    heading(doc, "2 设计目标与约束", 1)
    heading(doc, "2.1 目标映射", 2)
    para(doc, "需求报告中的指标分为两类：可被原型验证的工程目标，以及属于产品级 SLA 的目标。设计时对前者逐条落地，"
              "对后者转化为可验证的设计约束，并明确说明差距。")
    table(doc, [
        ["需求条目", "设计响应", "验证方式"],
        ["四大功能模块", "P1–P4 四个独立模块，共享记忆与画像", "页面演示 + 单元测试"],
        ["首字延迟 < 1 s", "本地规则引擎，无需网络", "接口耗时实测"],
        ["弱网 / 无网可用", "三级降级链：在线 → 规则 → 本地数据", "断网演示"],
        ["求助多渠道通知", "短信文案 + 拨号 + 位置卡片 + 本地留痕", "求助页四渠道状态"],
        ["数据存储 D1–D6", "6 类数据结构，JSON 落盘 + 本地存储", "docs/数据库设计.md"],
        ["成本低、可执行", "零依赖、零付费、零构建", "docs/成本与方案对比.md"],
    ], widths=[4.0, 7.5, 4.0])

    heading(doc, "2.2 约束条件", 2)
    table(doc, [
        ["约束", "具体表现", "对设计的影响"],
        ["人力", "3 人，均为在校学生", "模块边界清晰，避免过度设计"],
        ["周期", "约 6 周（设计 + 开发 + 测试）", "优先做通主链路，不做长期运营功能"],
        ["设备", "普通笔记本，可能无独显", "不本地训练模型，不跑重型容器"],
        ["预算", "0 元", "不购买服务器、域名、数据库、短信"],
        ["网络", "教室网络不稳定", "所有核心功能必须能离线运行"],
        ["资质", "无企业主体、无备案域名", "不做真实报警对接与正式上架"],
    ], widths=[3.0, 7.0, 6.0])

    heading(doc, "2.3 设计原则", 2)
    para(doc, "第一，离线优先。任何一次点击都不应该因为网络失败而卡死，在线能力只用于提升质量，不承担可用性。")
    para(doc, "第二，单一逻辑源。人格对话、行程算法、翻译与求助规则只写在 share/ 一处，小程序、H5 与 Node 服务共同引用，"
              "避免三份实现逐渐分叉。")
    para(doc, "第三，降级不中断。模型超时、翻译接口失败、定位被拒绝，都必须有明确的替代路径，并在界面上如实标注当前引擎。")
    para(doc, "第四，可验证。核心算法全部是纯函数，输入输出确定；验收脚本能自动起服务、打接口、比对文件。")

    heading(doc, "2.4 范围取舍", 2)
    table(doc, [
        ["需求中的能力", "本次是否实现", "处理方式与理由"],
        ["AI 对话、人格、记忆", "实现", "规则引擎 + 可选大模型，覆盖 8 类意图"],
        ["行程生成、预算、提醒", "实现", "基于离线 POI 库的确定性算法"],
        ["语音 / 拍照翻译", "部分实现", "保留文本与短语翻译；语音、OCR 需额外模型与权限，列为展望"],
        ["实时天气", "模拟实现", "按城市与日期确定性生成，保留接口形状，便于替换真实 API"],
        ["地图导航、轨迹回放", "不实现", "需地图 Key 与大量调试，MVP 用文本行程替代"],
        ["真实报警 / 短信通道", "不实现", "涉及资质与费用，改为生成短信文案 + 系统拨号"],
        ["离线语音模型", "不实现", "体积与算力不允许，改用离线短语包"],
    ], widths=[5.0, 3.0, 8.0])


def ch3(doc):
    heading(doc, "3 总体架构设计", 1)
    heading(doc, "3.1 分层结构", 2)
    para(doc, "系统采用三层结构：客户端层负责交互与本地持久化；业务服务层由共享逻辑与 API 网关组成；"
              "数据与能力层提供 JSON 存储、离线知识库与可选的在线能力。")
    image(doc, os.path.join(DIAG, "architecture.png"), 15.8, "图 3-1  AI伴游总体架构")
    para(doc, "三层之间只有两种连接：客户端通过 HTTP 调用服务端接口，服务端与客户端都直接 import 共享逻辑。"
              "这种「一份逻辑、多处引用」的结构是本项目能够同时交付小程序与 H5 的关键。")

    heading(doc, "3.2 技术选型", 2)
    table(doc, [
        ["层次", "选型", "备选", "选择理由"],
        ["小程序", "原生 WXML/WXSS/JS", "Taro、uni-app", "零构建、零 npm，开发者工具直接导入"],
        ["H5 演示", "原生 HTML/CSS/ES Module", "Vue、React", "无打包步骤，断网可开，演示风险最低"],
        ["后端", "Node 原生 http", "Express、Koa", "零第三方依赖，30 秒启动"],
        ["存储", "JSON 文件", "MySQL、MongoDB", "免安装、免运维，演示数据量 < 1 MB"],
        ["AI", "规则引擎 + DeepSeek（可选）", "纯大模型", "无 Key 可跑，有 Key 增强"],
        ["翻译", "离线短语库 + 百度翻译（可选）", "纯在线翻译", "弱网/无网仍能应急沟通"],
        ["定位", "wx.getLocation / geolocation", "高德 SDK", "免 Key，失败可手填"],
    ], widths=[2.6, 4.8, 4.2, 5.0], font_size=8.5)

    heading(doc, "3.3 三端复用机制", 2)
    para(doc, "业务逻辑集中在 share/ 目录，共 11 个模块。服务端与 H5 直接 import；小程序受限于根目录，"
              "由 tools/sync-core.mjs 同步到 miniprogram/core/，并在测试中逐字节比对，防止两端不一致。")
    code_block(doc, "share/  ──同步──▶  miniprogram/core/   （node tools/sync-core.mjs）\n"
                    "   │\n"
                    "   ├──import──▶  server/server.js      （API 与静态站点）\n"
                    "   └──import──▶  web/app.js            （浏览器演示）")
    para(doc, "测试 tests/sync.test.js 会遍历 share/ 下所有 .js 文件，与 miniprogram/core/ 逐字节比较；"
              "验收脚本也把一致性作为第一项检查。这样「改一处、三端生效」不是口头约定，而是可执行的约束。")

    heading(doc, "3.4 运行链路", 2)
    para(doc, "H5：浏览器访问 http://127.0.0.1:8787 → 服务端返回 web/index.html → app.js import /core/index.js → "
              "交互时 fetch /api/*，失败则直接调用本地逻辑。")
    para(doc, "小程序：页面通过 utils/api.js 请求同一套接口；请求失败时 import core/index.js 的本地函数，"
              "并在界面标注「离线模式」。")

    heading(doc, "3.5 降级策略", 2)
    table(doc, [
        ["失败场景", "降级动作", "用户看到的结果"],
        ["未配置大模型 Key", "使用规则引擎（8 类意图 + 人格模板）", "正常回复，标签显示「本地规则」"],
        ["大模型超时 / 报错", "捕获异常后回退规则引擎", "正常回复，附一句说明"],
        ["翻译接口不可用", "离线短语与词典匹配", "译文或「离线包未收录」提示"],
        ["定位被拒绝 / 无 GPS", "允许手动填写地址", "求助短信仍可生成"],
        ["服务端未启动", "小程序直接调用本地 core", "功能可用，顶部显示离线标签"],
    ], widths=[4.5, 7.0, 6.0])

    heading(doc, "3.6 为什么不采用云开发", 2)
    para(doc, "微信云开发在真实项目中很合适，但它要求开通云环境、初始化数据库、配置云函数，"
              "演示现场一旦网络抖动就会演示失败。零依赖 Node 服务可以随 U 盘拷贝、离线启动，"
              "更适合「可执行」这一项目目标；后续若上云，接口层不需要改动。")


def ch4(doc):
    heading(doc, "4 模块详细设计", 1)
    heading(doc, "4.1 模块划分", 2)
    para(doc, "四大模块对应需求报告的 P1–P4 加工，每个模块只暴露少量纯函数，内部实现互不依赖。")
    image(doc, os.path.join(DIAG, "modules.png"), 15.8, "图 4-1  四大模块与关键能力")

    heading(doc, "4.2 P1 AI 对话陪伴", 2)
    para(doc, "输入是一条用户消息，输出是一段 40–140 字、带人格语气的回复。处理分为四步：识别意图、抽取事实、"
              "生成回复、更新记忆。")
    para(doc, "意图识别采用有序正则匹配，顺序体现优先级：求助 > 翻译 > 情绪 > 天气 > 行程 > 餐饮 > 问候 > 闲聊。"
              "例如「我想去杭州玩三天，想吃美食」优先判为行程，而不是餐饮。")
    table(doc, [
        ["意图", "触发特征", "回复要点"],
        ["sos", "救命、报警、求助、110/120", "给出长按求助路径与安全建议"],
        ["translate", "翻译、英文、怎么说", "引导到翻译页，说明离线可用"],
        ["emotion", "害怕、担心、孤独、不安全", "先共情，再给具体安全动作"],
        ["weather", "天气、下雨、穿什么", "给穿衣与雨天备选建议"],
        ["plan", "行程、几天、玩、预算、攻略", "按城市给出节奏建议并追问偏好"],
        ["food", "吃、美食、餐厅、小吃", "推荐本地菜并提示避坑"],
        ["greeting", "你好、hi、在吗", "自我介绍 + 开放提问"],
        ["chat", "其余输入", "接住情绪，引导说出计划"],
    ], widths=[2.2, 6.0, 8.5], font_size=8.5)
    para(doc, "人格由三套预设与自定义字段组成：称呼、语气、口头禅、兴趣。回复时把口头禅放在开头，"
              "结尾固定抛出一个引导性问题，保证对话能继续。三套人格见表 4-2。")
    table(doc, [
        ["人格", "风格", "口头禅", "适合人群"],
        ["小旅 🌿", "温柔耐心", "别急呀，我在呢", "慢节奏、需要情绪陪伴"],
        ["阿游 ☀️", "元气活泼", "出发咯", "想被推着行动、爱拍照"],
        ["老周 🧭", "沉稳专业", "据我所知", "重视信息密度与避坑"],
    ], widths=[3.0, 3.5, 5.0, 5.2])
    para(doc, "事实记忆用规则抽取目的地、天数、预算、同行人与偏好，支持「三天」等中文数字。"
              "抽取结果随对话返回并合并进 facts，界面顶部据此显示「记住：杭州 3 天 · 预算 2000」。")

    heading(doc, "4.3 P2 智能行程规划", 2)
    para(doc, "行程生成是一个确定性纯函数：输入目的地、天数、开始日期、预算、偏好与节奏，输出按天的时间轴、"
              "预算分配、提醒与装备清单。相同输入必然得到相同结果，便于测试与现场复现。")
    code_block(doc, "planTrip(input)\n"
                    "  1. 归一化：天数 1–10、预算 300–100000、节奏三选一\n"
                    "  2. 匹配城市：命中杭州/成都/西安，否则使用通用模板\n"
                    "  3. 判定等级：人均日预算 < 500 经济，< 1000 舒适，其余品质\n"
                    "  4. 生成种子：hash(目的地|天数|预算|偏好|日期|节奏|等级)\n"
                    "  5. 选点：按上午/下午两个池子洗牌后轮转，避免重复\n"
                    "  6. 组装：首日抵达、末日返程，中间日早餐+景点+午餐+景点+晚餐+住宿\n"
                    "  7. 预算：五段比例分配，最后一段取余数，保证总和守恒\n"
                    "  8. 提醒与装备：按城市禁忌、天气与偏好生成")
    table(doc, [
        ["预算分项", "比例", "说明"],
        ["交通", "24%", "往返与市内交通"],
        ["住宿", "30%", "按等级取 150 / 380 / 700 元每晚"],
        ["餐饮", "20%", "按等级系数 0.7 / 1.0 / 1.5 缩放"],
        ["门票体验", "16%", "景点门票与体验项目"],
        ["备用金", "10%", "应急与临时支出"],
    ], widths=[3.5, 2.5, 10.5])
    para(doc, "每天条目数控制在 4–6 个：首日抵达 + 两个点位 + 两餐 + 住宿；末日早餐 + 点位 + 午餐 + 返程；"
              "紧凑节奏会多排一个点位并省略早餐条目。")

    heading(doc, "4.4 P3 离线翻译", 2)
    para(doc, "翻译采用四级匹配，逐级降级：精确短语 → 句式模板 → 词典逐词 → 未收录提示。"
              "所有路径都不需要网络，结果会标注来源，避免让用户误以为是高质量机翻。")
    table(doc, [
        ["级别", "策略", "示例", "标注"],
        ["1", "42 条常用短语精确匹配", "请叫救护车 → Please call an ambulance.", "离线短语库"],
        ["2", "句式模板（在哪里/多少钱/怎么去）", "洗手间在哪里 → Where is the restroom?", "离线句式翻译"],
        ["3", "90 余条词典贪心最长匹配", "热水 + 一杯 → A cup of hot water", "离线逐词翻译"],
        ["4", "未命中", "量子纠缠 → 原样返回", "离线包暂未收录"],
    ], widths=[1.5, 7.0, 6.5, 3.0], font_size=8.5)

    heading(doc, "4.5 P4 紧急求助", 2)
    para(doc, "求助模块的核心不是「发出去」，而是「不误发、发得出去、发得清楚」。"
              "因此设计了长按 1.5 秒触发 + 5 秒倒计时取消的双重防误触，以及静默模式。")
    image(doc, os.path.join(DIAG, "sos-flow.png"), 15.8, "图 4-2  紧急求助防误触状态机")
    table(doc, [
        ["场景", "拨打", "现场建议（节选）"],
        ["身体不适 medical", "120", "坐下靠墙、解开领口、说清地址与症状"],
        ["人身安全 police", "110", "走向人多有监控处、不争执、记住衣着"],
        ["迷路走失 lost", "110", "停在原地、找明显地标、发送定位"],
        ["交通事故 accident", "122", "先撤离到护栏外、拍全景与车牌"],
        ["其他 other", "110", "保持手机畅通、留在安全区域"],
    ], widths=[4.2, 2.0, 10.0])
    para(doc, "求助短信把时间、地点（地址或经纬度）、精度、电量、网络、场景与联系人拼成一条可直接转发的文本，"
              "并同时给出四个渠道状态：短信、拨号、位置卡片、本地留痕。静默模式下界面显示「网络检测中…」，"
              "但短信内容不变，避免在求助人面前暴露动作。")
    code_block(doc, "【AI伴游·紧急求助】项目成员A 于 2026-11-15 14:30 在 杭州市西湖区断桥残雪 发出求助。\n"
                    "场景：身体不适\n"
                    "定位：30.259000, 120.148000（精度 12 米）\n"
                    "电量：23% / 网络：4G\n"
                    "请尽快联系：妈妈 13800138000。\n"
                    "如无法接通，请直接拨打 120。")


def ch5(doc):
    heading(doc, "5 数据设计", 1)
    heading(doc, "5.1 数据模型", 2)
    para(doc, "数据设计沿用需求报告的 D1–D6 编号，保证与数据流图、数据字典可以直接对照。"
              "演示阶段采用 JSON 文件与本地存储，字段设计已按关系型表结构组织，便于后续迁移。")
    image(doc, os.path.join(DIAG, "datamodel.png"), 15.8, "图 5-1  数据存储与关键字段")

    heading(doc, "5.2 数据存储说明", 2)
    table(doc, [
        ["编号", "名称", "关键字段", "读写加工", "载体"],
        ["D1", "用户画像", "昵称、人格、联系人、语言、预算习惯、偏好", "P1/P2/P4", "store.json / wx.storage"],
        ["D2", "对话记忆", "角色、内容、时间、事实、引擎标签", "P1", "store.json / wx.storage"],
        ["D3", "行程库", "目的地、天数、每日条目、预算、提醒、装备", "P2", "store.json / wx.storage"],
        ["D4", "求助记录", "场景、定位、电量、网络、渠道、短信", "P4", "store.json / wx.storage"],
        ["D5", "知识库", "城市攻略、禁忌、安全脚本、POI", "P1/P2", "share/data/knowledge.js、pois.js"],
        ["D6", "离线短语包", "42 条短语、90+ 词典、5 类场景", "P3", "share/data/phrases.js"],
    ], widths=[1.4, 2.8, 8.0, 2.4, 3.2], font_size=8.5)
    para(doc, "D5 与 D6 以代码模块随包分发，不进入数据库，这是「断网可用」的前提。"
              "服务端对 chats、trips、sos 分别限制 200/20/50 条，超出按时间淘汰，避免演示机磁盘膨胀。")

    heading(doc, "5.3 小程序本地存储", 2)
    table(doc, [
        ["键名", "内容", "上限"],
        ["aiyou_profile", "画像、人格、紧急联系人", "1 条"],
        ["aiyou_messages", "对话消息", "50 条"],
        ["aiyou_trip", "当前行程", "1 条"],
        ["aiyou_trips", "历史行程", "10 条"],
        ["aiyou_sos", "求助记录", "10 条"],
    ], widths=[4.0, 9.0, 3.0])

    heading(doc, "5.4 数据安全与隐私", 2)
    para(doc, "演示环境不采集真实身份信息，昵称与联系人由用户主动填写，不上传第三方。"
              "求助短信仅在用户点击复制或发送后，由系统短信应用发出；服务端只做本地留痕，不伪造报警接口。"
              "生产化建议对手机号做 AES-GCM 加密存储，并设置 30 天自动过期。")


def ch6(doc):
    heading(doc, "6 接口设计", 1)
    heading(doc, "6.1 约定", 2)
    para(doc, "接口采用 REST 风格，JSON 传输。成功统一返回 { ok: true, data: {...} }，"
              "失败返回 { ok: false, error: { code, message } } 并使用对应 HTTP 状态码。"
              "所有接口允许跨域，便于 H5 与小程序共用。")
    code_block(doc, "POST /api/chat\n"
                    "Content-Type: application/json\n\n"
                    "{ \"messages\": [ { \"role\": \"user\", \"text\": \"我想去杭州玩三天\" } ], \"facts\": {} }\n\n"
                    "→ 200\n"
                    "{ \"ok\": true, \"data\": { \"reply\": \"别急呀，我在呢。……\", \"engine\": \"rule\",\n"
                    "  \"intent\": \"plan\", \"tags\": [\"杭州\", \"3天\"], \"facts\": { \"destination\": \"杭州\" } } }")

    heading(doc, "6.2 接口清单", 2)
    table(doc, [
        ["方法", "路径", "用途", "关键返回"],
        ["GET", "/api/health", "健康检查", "引擎状态（rule/deepseek、offline/baidu）"],
        ["GET", "/api/personas", "人格模板", "3 套人格"],
        ["POST", "/api/chat", "对话", "reply、engine、intent、facts"],
        ["POST", "/api/trip/plan", "生成行程", "dayPlans、budgetPlan、reminders、packing"],
        ["GET", "/api/trips", "历史行程", "最近 20 条"],
        ["POST", "/api/translate", "翻译", "text、engine、matched"],
        ["GET", "/api/phrases", "短语库", "分类与短语"],
        ["GET", "/api/weather", "天气（模拟）", "temp、condition、tips"],
        ["POST", "/api/sos", "创建求助", "record、smsText、cancelWindowMs"],
        ["GET", "/api/sos", "求助记录", "最近 20 条"],
        ["GET/PUT", "/api/profile", "画像读写", "profile"],
        ["POST", "/api/reset", "重置演示数据", "默认数据"],
    ], widths=[1.6, 4.6, 3.6, 7.4], font_size=8.5)

    heading(doc, "6.3 错误码", 2)
    table(doc, [
        ["code", "HTTP", "触发条件"],
        ["bad_request", "400", "参数缺失、JSON 解析失败、天数越界"],
        ["not_found", "404", "接口或静态资源不存在"],
        ["internal_error", "500", "服务内部异常，响应包含 message"],
    ], widths=[4.0, 2.0, 10.0])
    para(doc, "完整字段说明见 docs/接口文档.md，该文档与 server/api.js 同步维护。")


def ch7(doc):
    heading(doc, "7 界面设计", 1)
    heading(doc, "7.1 设计语言", 2)
    para(doc, "界面整体是暖橙色调的「旅行手账」风格：低饱和米色背景、圆角卡片、克制的阴影，避免工具类应用的冷硬感。"
              "所有图标使用 emoji，不依赖任何图片资源，保证离线与版权安全。")
    table(doc, [
        ["令牌", "取值", "用途"],
        ["品牌橙", "#FF6B4A", "主按钮、选中态、品牌头部"],
        ["墨色", "#2A1F1A", "正文与标题"],
        ["次级文字", "#8A8078", "说明、时间戳"],
        ["背景 / 卡片", "#F7F4F0 / #FFFFFF", "页面底色与内容卡片"],
        ["安全绿 / 警示红", "#12A47A / #E5484D", "安全状态、求助按钮"],
        ["圆角 / 阴影", "20px / 0 8px 24px rgba(42,31,26,.06)", "卡片与悬浮元素"],
    ], widths=[4.0, 7.0, 4.0])

    heading(doc, "7.2 页面与交互", 2)
    table(doc, [
        ["页面", "核心内容", "关键交互"],
        ["首页", "渐变问候、下一次出发、四个快捷入口、安全状态条", "切换人格、查看行程、悬浮求助"],
        ["陪伴", "人格胶囊、记忆条、消息气泡、快捷问句", "发送消息、引擎标签、离线提示"],
        ["行程", "参数表单、摘要、预算堆叠条、按天时间轴、提醒与装备", "生成、保存、让 AI 再调一版"],
        ["翻译", "语向切换、多行输入、结果卡、5 类短语", "翻译、复制、点短语即译"],
        ["求助", "长按触发、场景选择、静默开关、倒计时、结果卡", "长按 1.5s、5s 取消、复制短信、拨号"],
        ["我的", "人格、联系人、语言、预算、数据管理、关于", "保存画像、清空数据"],
    ], widths=[2.2, 8.0, 5.3], font_size=8.5)

    heading(doc, "7.3 界面设计稿", 2)
    shots = [
        ("ui-pair1.png", "图 7-1  首页（左）与陪伴页（右）"),
        ("ui-pair2.png", "图 7-2  行程页（左）与翻译页（右）"),
        ("ui-sos.png", "图 7-3  紧急求助页：场景选择与短信预览"),
    ]
    found = 0
    for name, cap in shots:
        if image(doc, os.path.join(SHOTS, name), 15.2, cap):
            found += 1
    missing = [n for n, _ in shots if not os.path.exists(os.path.join(SHOTS, n))]
    if missing:
        para(doc, "（待补充：" + "、".join(missing) + "）", indent=False, color=MUTED, size=9)
    if found:
        para(doc, "以上为按 390×844 规格绘制的界面设计稿，与 H5、小程序实现共用同一套设计令牌与文案；"
                  "运行 node server/server.js 可在浏览器中查看可交互的实际界面。")

    heading(doc, "7.4 交互细节", 2)
    bullet(doc, "防误触：求助必须长按 1.5 秒才开始计时，松开立即取消；随后还有 5 秒倒计时窗口。")
    bullet(doc, "三态齐全：每个页面都有空状态、加载态与错误态，错误态提供可执行的下一步。")
    bullet(doc, "引擎透明：对话与翻译结果旁标注「本地规则 / DeepSeek / 离线」，让用户知道当前能力来源。")
    bullet(doc, "触控反馈：所有可点击元素有 :active 缩放，页面切换 200ms 淡入，减少廉价感。")
    bullet(doc, "金额统一：一律格式化为「￥1,280」，避免 1280、1,280、1280 元混用。")


def ch8(doc):
    heading(doc, "8 关键实现", 1)
    heading(doc, "8.1 工程结构", 2)
    code_block(doc, "share/            业务逻辑唯一源（11 个模块）\n"
                    "server/           零依赖 Node 服务：静态站点 + REST API + JSON 存储\n"
                    "miniprogram/      微信小程序（6 页 + 同步生成的 core/）\n"
                    "web/              H5 演示站（手机壳形态，同逻辑同视觉）\n"
                    "tests/            单元测试与接口测试\n"
                    "tools/            同步脚本、验收脚本、图表与文档生成\n"
                    "docs/             设计说明书、接口、数据、部署、演示材料")

    heading(doc, "8.2 服务端实现要点", 2)
    para(doc, "服务端只有约 400 行代码，但覆盖了路由、静态站点、参数校验、错误处理、CORS、JSON 落盘与可选的模型代理。"
              "静态文件做了路径穿越校验：所有请求路径先 resolve，再判断是否仍在允许的根目录内。")
    para(doc, "API Key 只存在于服务端环境变量，小程序与浏览器永远拿不到；大模型调用设置 12 秒超时，"
              "任何异常都会回落规则引擎，并在响应 note 中说明原因，方便排查。")

    heading(doc, "8.3 客户端实现要点", 2)
    para(doc, "小程序把请求封装在 utils/api.js：统一 base、3 秒超时、失败回调转成 rejected Promise；"
              "页面捕获失败后直接调用 core/index.js 的本地函数，并在页面状态里置 offline=true。")
    para(doc, "H5 使用原生 ES Module，通过 /core/* 静态映射直接 import 业务逻辑，不做打包。"
              "哈希路由保证刷新后仍停留在当前页，localStorage 保存画像、消息与行程。")

    heading(doc, "8.4 验收脚本", 2)
    para(doc, "tools/verify.mjs 用五步完成自动验收：逻辑一致性比对、单元测试、启动服务、接口冒烟、交付物静态检查。"
              "脚本会自己选择 8891 端口，避免与正在运行的演示服务冲突，结束后写出一份可提交的报告。")
    code_block(doc, "node tools/verify.mjs\n"
                    "  [1/5] share/ 与 miniprogram/core/ 一致（11 个文件）\n"
                    "  [2/5] 核心单元测试全部通过\n"
                    "  [3/5] 服务启动并响应 /api/health\n"
                    "  [4/5] 接口冒烟：对话 / 行程 / 翻译 / 求助 / 静态映射\n"
                    "  [5/5] 小程序配置、H5 文件、设计说明书齐全")


def ch9(doc):
    heading(doc, "9 测试与验证", 1)
    heading(doc, "9.1 测试策略", 2)
    para(doc, "测试分四层：纯函数单元测试、HTTP 接口测试、端到端演示路径检查、交付物静态检查。"
              "考虑到演示现场上没有时间手动点完所有页面，能用脚本验证的部分全部脚本化。")

    heading(doc, "9.2 单元测试用例", 2)
    table(doc, [
        ["编号", "被测对象", "用例要点", "预期"],
        ["UT-01", "util", "哈希稳定、日期加减、金额格式", "跨年、千分位正确"],
        ["UT-02", "persona", "8 类意图识别", "各命中一次"],
        ["UT-03", "persona", "三套人格回复长度", "40–140 字且带语气"],
        ["UT-04", "persona", "自定义人格字段", "称呼/口头禅被保留"],
        ["UT-05", "persona", "事实抽取", "城市、天数、预算、同行人、偏好"],
        ["UT-06", "itinerary", "同输入可复现", "两次结果深度相等"],
        ["UT-07", "itinerary", "天数与条目数", "1/2/3/5/7 天均 4–6 条"],
        ["UT-08", "itinerary", "预算守恒", "五段金额之和等于总预算"],
        ["UT-09", "itinerary", "等级判定", "经济/舒适/品质边界正确"],
        ["UT-10", "itinerary", "未知城市与装备", "走通用模板，提醒装备齐全"],
        ["UT-11", "translate", "短语/句式/逐词/未收录", "四级路径均覆盖"],
        ["UT-12", "sos", "场景电话、短信内容、静默模式", "120/110/122 正确，短信字段完整"],
        ["UT-13", "memory", "消息裁剪与事实合并", "保留最近且以 user 开头"],
        ["UT-14", "sync", "三端逻辑一致", "逐字节相等"],
    ], widths=[1.8, 3.0, 8.0, 2.8], font_size=8.5)

    heading(doc, "9.3 接口测试用例", 2)
    table(doc, [
        ["编号", "接口", "用例要点", "预期"],
        ["IT-01", "GET /api/health", "引擎状态", "200 且含 rule/offline"],
        ["IT-02", "POST /api/chat", "无 Key 时规则回复", "reply ≥ 40 字，facts 正确"],
        ["IT-03", "POST /api/trip/plan", "正常生成", "天数一致、预算守恒"],
        ["IT-04", "POST /api/trip/plan", "空目的地", "400 + bad_request"],
        ["IT-05", "POST /api/translate", "短语翻译", "Where is the restroom?"],
        ["IT-06", "POST /api/sos", "医疗场景", "callNumber=120，短信含联系人"],
        ["IT-07", "PUT /api/profile", "画像部分更新", "返回更新后的画像"],
    ], widths=[1.8, 3.6, 6.6, 3.6], font_size=8.5)

    heading(doc, "9.4 验收结果", 2)
    para(doc, "在开发机（Windows 11，Node 24）上执行 node tools/verify.mjs，15 项检查全部通过；单元测试 21 项全部通过。结果如下：")
    table(doc, [
        ["检查项", "结果", "证据"],
        ["三端逻辑一致性", "通过，11 个文件逐字节相等", "docs/evidence/verify-report.txt"],
        ["单元测试", "21 / 21 通过", "node tests/run.mjs"],
        ["接口冒烟", "对话、行程、翻译、求助、静态映射全部通过", "docs/evidence/server.log"],
        ["小程序配置", "6 个页面与 5 项 TabBar 齐全", "miniprogram/app.json"],
        ["H5 演示", "首页 200，静态资源与共享逻辑映射正常", "docs/evidence/verify-report.txt"],
    ], widths=[3.6, 7.4, 4.6])

    heading(doc, "9.5 与需求指标的差距", 2)
    para(doc, "需求报告中的部分指标属于产品级 SLA，原型无法证明，也不应该假装证明。设计时把它们转化为可验证的工程约束，"
              "并如实说明差距。")
    table(doc, [
        ["需求指标", "原型能力", "差距说明"],
        ["首字延迟 < 1 s", "规则引擎 < 20 ms", "接大模型后约 0.8–2 s，取决于网络"],
        ["求助成功率 99.9%", "本地生成记录不依赖网络", "未接入运营商短信，无法验证到达率"],
        ["通知到达率 99%", "四个渠道状态可视", "实际到达由系统短信与电话决定"],
        ["定位精度 10 m", "系统定位 + 手填兜底", "精度取决于设备与环境"],
        ["极端续航 72 h", "无后台轮询、无常驻进程", "未做整机功耗实测"],
    ], widths=[4.2, 6.4, 5.0], font_size=8.5)


def ch10(doc):
    heading(doc, "10 成本与部署", 1)
    heading(doc, "10.1 直接成本", 2)
    table(doc, [
        ["项目", "方案", "费用"],
        ["小程序账号", "测试号 / 个人主体", "0 元"],
        ["服务器", "本机 Node 进程", "0 元"],
        ["域名与备案", "不需要", "0 元"],
        ["数据库", "JSON 文件", "0 元"],
        ["大模型", "规则引擎（可选接 DeepSeek）", "0 元"],
        ["翻译", "离线短语库 + 词典", "0 元"],
        ["地图", "系统定位 + 手填", "0 元"],
        ["合计", "", "0 元"],
    ], widths=[4.0, 9.0, 3.0])
    para(doc, "若演示要求真机远程访问，最低额外支出约 10 元（轻量云服务器 1 个月）；接入真实大模型的演示成本低于 1 元。")

    heading(doc, "10.2 方案对比", 2)
    table(doc, [
        ["维度", "微信云开发", "自建 Node（本项目）", "纯前端本地"],
        ["部署难度", "中", "低", "最低"],
        ["离线可用", "否", "是（自动降级）", "是"],
        ["真实 AI 接入", "需云函数转发", "服务端持有 Key", "不可（Key 会暴露）"],
        ["演示稳定性", "依赖网络", "本机即可", "只能单机"],
        ["展示价值", "中", "高", "低"],
    ], widths=[3.4, 4.2, 4.4, 4.0], font_size=8.5)

    heading(doc, "10.3 运行步骤", 2)
    code_block(doc, "1) 启动服务\n"
                    "   node server/server.js\n"
                    "   浏览器打开 http://127.0.0.1:8787\n\n"
                    "2) 小程序\n"
                    "   微信开发者工具 → 导入 miniprogram 目录 → AppID 选测试号\n"
                    "   详情 → 本地设置 → 勾选「不校验合法域名」\n\n"
                    "3) 可选接入大模型\n"
                    "   PowerShell: $env:DEEPSEEK_API_KEY=\"sk-xxx\"; node server/server.js\n\n"
                    "4) 自动验收\n"
                    "   node tools/verify.mjs")


def ch11(doc):
    heading(doc, "11 项目管理", 1)
    heading(doc, "11.1 分工", 2)
    table(doc, [
        ["姓名", "成员代号", "角色", "主要产出"],
        ["项目成员A", "—", "组长 / 架构与 AI", "总体架构、人格对话、行程算法、统稿"],
        ["项目成员B", "—", "数据与质量", "数据模型、接口文档、测试与验收"],
        ["项目成员C", "—", "交互与前端", "小程序 6 页、H5 演示、视觉落地"],
    ], widths=[2.6, 3.2, 4.2, 6.0])

    heading(doc, "11.2 进度", 2)
    table(doc, [
        ["时间", "阶段", "关键动作"],
        ["2026.10", "需求分析", "需求报告、数据流图、数据字典"],
        ["2026.11 第 1 周", "概要设计", "架构选型、模块划分、接口契约"],
        ["2026.11 第 2 周", "详细设计", "数据模型、页面规范、关键算法"],
        ["2026.11 第 3 周", "编码实现", "共享逻辑、服务端、小程序与 H5 并行"],
        ["2026.11 第 4 周", "测试验收", "单元测试、接口联调、截图与报告"],
        ["2026.12 初", "演示准备", "说明书定稿、PPT、彩排"],
    ], widths=[3.6, 4.0, 8.0])

    heading(doc, "11.3 风险与应对", 2)
    table(doc, [
        ["风险", "影响", "应对"],
        ["现场网络不稳定", "接口调用失败", "全链路离线降级，提前本机启动"],
        ["三端逻辑不一致", "行为差异、返工", "单一逻辑源 + 同步脚本 + 逐字节测试"],
        ["时间不足", "功能做不完", "MVP 收敛，先通主链路再补细节"],
        ["外部 API 变更", "对话/翻译失效", "适配层隔离，失败回退本地引擎"],
        ["评审质疑指标", "演示被动", "主动说明差距，给出转化后的设计约束"],
    ], widths=[4.0, 5.0, 6.6], font_size=8.5)


def ch12(doc):
    heading(doc, "12 总结与展望", 1)
    heading(doc, "12.1 完成情况", 2)
    para(doc, "本次设计完成了从需求到可运行原型的完整闭环：四大模块全部实现，三端共用一套业务逻辑，"
              "零成本部署，自动验收全部通过。需求报告中的功能构想被转化为可点击、可测试的页面与接口。")
    para(doc, "更重要的是，我们在设计阶段就明确了「不做什么」：不做地图导航、不做支付、不做社交，"
              "也不假装实现真实报警。这种取舍让有限的人力集中在最有展示价值的链路上。")

    heading(doc, "12.2 不足", 2)
    bullet(doc, "语音识别与拍照翻译未实现，只保留了文本与短语路径。")
    bullet(doc, "天气与 POI 为离线数据，尚未接入真实地图与天气服务。")
    bullet(doc, "求助链路止步于短信文案与拨号，未验证真实到达率。")

    heading(doc, "12.3 后续演进", 2)
    para(doc, "第一步，接入高德地图与和风天气，把行程中的点位变成可导航的真实坐标；"
              "第二步，用云数据库替换 JSON 文件，支持多用户与跨设备同步；"
              "第三步，接入语音识别与 OCR，补齐多模态输入；第四步，在合规前提下对接短信服务商，"
              "把求助从「生成文案」推进到「自动送达」。")
    para(doc, "技术上，share/ 的纯函数结构为这些演进留好了接口：替换数据源不需要改页面，"
              "替换引擎不需要改业务逻辑。这也是「单一逻辑源」带来的长期收益。")


def appendix(doc):
    heading(doc, "附录 A  环境变量", 1)
    table(doc, [
        ["变量", "默认值", "说明"],
        ["PORT", "8787", "服务端口"],
        ["HOST", "127.0.0.1", "监听地址"],
        ["DEEPSEEK_API_KEY", "空", "配置后对话走大模型，否则规则引擎"],
        ["DEEPSEEK_BASE_URL", "https://api.deepseek.com", "兼容代理地址"],
        ["DEEPSEEK_MODEL", "deepseek-chat", "模型名称"],
        ["BAIDU_APPID / BAIDU_KEY", "空", "配置后翻译走百度翻译"],
    ], widths=[5.0, 5.0, 5.6])

    heading(doc, "附录 B  验收命令", 1)
    code_block(doc, "node server/server.js          # 启动演示服务\n"
                    "node tests/run.mjs             # 单元 + 接口测试\n"
                    "node tools/sync-core.mjs       # 同步共享逻辑到小程序\n"
                    "node tools/sync-core.mjs --check  # 只校验\n"
                    "node tools/verify.mjs          # 一键验收并生成报告")

    heading(doc, "附录 C  交付清单", 1)
    table(doc, [
        ["文件 / 目录", "说明"],
        ["README.md", "项目说明与快速开始"],
        ["docs/软件设计说明书.docx", "本文档"],
        ["docs/接口文档.md", "REST 接口字段与示例"],
        ["docs/数据库设计.md", "D1–D6 数据结构"],
        ["docs/部署运行手册.md", "三种运行方式与常见问题"],
        ["docs/成本与方案对比.md", "零成本论证"],
        ["docs/演示提纲.md", "演示脚本与问答"],
        ["docs/evidence/", "验收报告与服务日志"],
        ["docs/screenshots/", "界面截图"],
        ["share/ server/ miniprogram/ web/ tests/ tools/", "源码与工具"],
    ], widths=[7.0, 8.0], font_size=9)




def main():
    doc = setup()
    cover(doc)
    toc(doc)
    ch1(doc)
    ch2(doc)
    ch3(doc)
    ch4(doc)
    ch5(doc)
    ch6(doc)
    ch7(doc)
    ch8(doc)
    ch9(doc)
    ch10(doc)
    ch11(doc)
    ch12(doc)
    appendix(doc)
    doc.core_properties.title = "AI伴游 软件设计说明书"
    doc.core_properties.author = "项目成员A 项目成员B 项目成员C"
    doc.core_properties.subject = "AI伴游技术设计"
    doc.save(OUT)
    print("saved", OUT, os.path.getsize(OUT), "bytes")


if __name__ == "__main__":
    main()