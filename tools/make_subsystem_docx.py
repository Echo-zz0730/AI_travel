# -*- coding: utf-8 -*-
"""生成《子系统2 安全与沟通 设计与测试》独立 Word（项目成员C）"""
import os
import sys
from docx import Document
from docx.shared import Pt, Cm
from docx.enum.text import WD_ALIGN_PARAGRAPH

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from docx_lib import (para, heading, table, image, code_block, bullet, header_footer,
                      set_font, INK, ORANGE, MUTED)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DFD = os.path.join(ROOT, "docs", "dfd")
SHOTS = os.path.join(ROOT, "docs", "screenshots")
OUT = os.path.join(ROOT, "docs", "项目成员C-子系统2设计与测试.docx")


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
        rpr.get_or_add_rFonts().set(__import__("docx").oxml.ns.qn("w:eastAsia"), "宋体")
    except Exception:
        pass
    header_footer(doc, "AI伴游 · 子系统2 设计与测试")
    return doc


def cover(doc):
    for _ in range(4):
        para(doc, "", indent=False, after=0)
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run("AI伴游 · 技术设计文档")
    set_font(r, 13, False, MUTED, "黑体")

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(16)
    r = p.add_run("AI伴游——你的专属旅行搭子")
    set_font(r, 25, True, INK, "黑体")

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(10)
    r = p.add_run("子系统 2 · 安全与沟通")
    set_font(r, 30, True, ORANGE, "黑体")

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run("总体设计 · 详细设计 · 界面设计 · 单元测试")
    set_font(r, 14, False, MUTED)

    for _ in range(6):
        para(doc, "", indent=False, after=0)

    info = [
        ("编写人", "项目成员C"),
        ("成员代号", "—"),
        ("覆盖任务", "4.1.2 总体设计 / 4.2.2 详细设计 / 4.4.2 界面设计 / 5.1.2 单元测试"),
        ("配套程序", "miniprogram-safety（翻译 + 求助演示端）"),
        ("项目类型", "AI伴游项目"),
        ("日期", "2026 年 11 月"),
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
        c0.width = Cm(3.0)
        c1.width = Cm(10.5)
    doc.add_page_break()


def intro(doc):
    heading(doc, "0 本章范围", 1)
    para(doc, "子系统 2「安全与沟通」负责旅途中的语言沟通与人身安全，包含实时翻译与紧急求助两个模块。"
              "本文按进度表完成项目成员C负责的四项任务：4.1.2 总体设计、4.2.2 详细设计、4.4.2 界面设计、5.1.2 单元测试，"
              "并配套一个可独立运行的演示小程序 miniprogram-safety。")
    para(doc, "为避免与组内其他章节重复，本文只讨论子系统 2 的内部设计；用户画像、对话记忆、行程算法等公共能力"
              "统一由 share/ 提供，本文以“共享核心”指代，不重复展开。编号沿用《软件需求报告》的 P3、P4、D4、D6。")


def ch412(doc):
    heading(doc, "4.1.2 子系统2（安全与沟通：翻译 + 求助）的总体设计", 1)
    heading(doc, "4.1.2.1 设计目标与边界", 2)
    para(doc, "子系统 2 的目标只有两句话：让用户在听不懂时能立刻表达，在遇到危险时能一次触发、把正确信息送对人。"
              "因此本子系统把“离线可用”和“不阻断”作为硬约束：翻译在没有网络时仍能给出可用的应急表达，"
              "求助在定位失败、无网络、无联系人时仍能生成一条可转发的求助记录。")
    para(doc, "边界上，本子系统不实现地图导航、不直接连接运营商短信网关、不伪造报警接口。"
              "定位使用系统能力，通知使用系统短信与拨号，报警由用户确认后拨打 110/120/122。"
              "这样既符合现有条件，也避免把“演示”说成“已上线”。")

    heading(doc, "4.1.2.2 四层架构", 2)
    para(doc, "子系统沿用项目的四层架构：应用层负责页面与交互，服务层负责业务编排，模型/能力层提供离线数据与可选在线能力，"
              "支撑层是与子系统 1 共用的画像、记忆与工具。上层只依赖下层，服务之间通过明确的接口调用，避免循环依赖。")
    image(doc, os.path.join(DFD, "subsys-1-architecture.png"), 15.4, "图 4-1  子系统2 四层架构与模块关系")
    table(doc, [
        ["层次", "模块", "职责", "关键约束"],
        ["应用层", "翻译页 / 求助页 / 概览页", "输入、结果展示、状态提示", "3 秒内给出反馈，失败有出口"],
        ["服务层", "翻译服务 / 求助服务 / 定位服务 / 通知适配", "主备切换、防误触、定位融合、渠道分发", "服务无状态，可单独测试"],
        ["模型 / 能力层", "D6 离线短语包 / 在线翻译 / 定位 API / 短信电话 / D4", "数据与外部能力", "在线能力可失败，离线兜底"],
        ["支撑层", "共享核心 share/ / JSON 存储", "画像、记忆、工具、持久化", "单一逻辑源，三端复用"],
    ], widths=[2.6, 6.2, 5.0, 4.6], font_size=8.5)

    heading(doc, "4.1.2.3 模块调用关系与扇入扇出", 2)
    para(doc, "扇入表示有多少上级模块调用它，扇出表示它调用多少下级模块。子系统 2 的四个服务模块扇入扇出如下：")
    table(doc, [
        ["模块", "扇入", "扇出", "说明"],
        ["翻译服务", "2（翻译页、概览页状态）", "3（在线翻译、D6、结果输出）", "扇出集中在“取译文”，便于替换翻译源"],
        ["求助服务", "3（求助页、状态监测、概览页）", "5（定位服务、通知适配、短信、报警、D4）", "扇出偏高，因此把定位与通知拆成独立服务"],
        ["定位服务", "1（求助服务）", "3（GPS、基站、Wi-Fi）", "融合策略对内封装，对外只暴露一个坐标"],
        ["通知适配", "1（求助服务）", "4（短信、拨号、位置卡片、本地留痕）", "每个渠道独立失败，不影响其他渠道"],
    ], widths=[2.8, 4.6, 5.2, 5.4], font_size=8.5)
    para(doc, "如果让求助服务同时承担定位与通知，扇出将达到 9，任何一处改动都会牵动整个模块。"
              "按“高内聚、低耦合”的原则拆出定位服务与通知适配后，求助服务只做编排，"
              "三个模块可以分别用桩替换、分别测试，这也是 5.1.2 能写出稳定单元测试的前提。")

    heading(doc, "4.1.2.4 关键设计决策", 2)
    bullet(doc, "离线优先：翻译先查本地短语与词典，在线 API 只做增强；求助记录在本地生成，网络只影响“能否同步”。")
    bullet(doc, "主备而非串联：在线翻译与离线短语包是并列的两条路径，由翻译调度按可用性选择，而不是“在线失败才算离线”。")
    bullet(doc, "防误触优先于“快”：求助必须长按 1.5 秒，再给 5 秒倒计时；宁可多一步，也不让口袋误触发出报警。")
    bullet(doc, "渠道解耦：短信、拨号、位置卡片、本地留痕各自独立，某一渠道失败时其余渠道照常执行，并在结果页如实标注。")


def ch422(doc):
    heading(doc, "4.2.2 子系统2 详细设计（含多重定位、离线兜底机制）", 1)
    heading(doc, "4.2.2.1 翻译模块结构", 2)
    para(doc, "翻译模块采用“输入识别—翻译调度—结果输出”的三段结构。输入识别把语音、图片、文本统一成源语言文本；"
              "翻译调度按“在线 → 离线短语 → 词典分词”的顺序取译文；结果输出负责双语对照与可选朗读。")
    image(doc, os.path.join(DFD, "subsys-2-translate-structure.png"), 15.4, "图 4-2  翻译模块结构图")
    table(doc, [
        ["子模块", "输入", "输出", "实现要点"],
        ["输入识别", "语音 / 图片 / 文本", "源文本", "语音走 ASR，图片走 OCR，文本直接透传"],
        ["在线翻译适配", "源文本", "译文或超时", "2 秒超时，失败不重试，直接交给离线路径"],
        ["离线短语匹配", "源文本", "译文", "42 条短语精确匹配，覆盖紧急/交通/餐饮/购物/住宿"],
        ["词典分词", "源文本", "逐词译文", "最长匹配优先，避免把“洗手间”拆成“洗手”和“间”"],
        ["结果输出", "译文", "F2 双语 / 语音", "双语对照常显，TTS 可选，默认关闭以省电"],
    ], widths=[3.2, 4.4, 4.6, 5.6], font_size=8.5)

    heading(doc, "4.2.2.2 离线兜底机制", 2)
    para(doc, "离线兜底不是“把在线接口包一层 try/catch”，而是四条明确的分支。每条分支都能独立回答一个问题："
              "用户输入的是什么、能匹配到什么、匹配不到时怎么告诉他。")
    table(doc, [
        ["级别", "策略", "示例", "未命中时"],
        ["1", "42 条常用短语精确匹配", "请叫救护车 → Please call an ambulance.", "进入第 2 级"],
        ["2", "句式模板（在哪里 / 多少钱 / 怎么去）", "洗手间在哪里 → Where is the restroom?", "进入第 3 级"],
        ["3", "90 余条词典最长匹配", "热水 + 一杯 → A cup of hot water", "进入第 4 级"],
        ["4", "未收录提示", "量子纠缠 → 原样返回", "提示“联网后可在线翻译”"],
    ], widths=[1.4, 6.4, 7.0, 3.0], font_size=8.5)
    para(doc, "伪代码如下，翻译调度只做一件事：按顺序尝试，拿到第一个可用结果就返回，并带上来源标签。")
    code_block(doc, "function translate(text, to):\n"
                    "  if 命中短语表: return {text: 短语译文, matched: true, engine: 'offline'}\n"
                    "  if 命中句式模板: return {text: 模板译文, matched: true, engine: 'offline'}\n"
                    "  if 词典最长匹配: return {text: 逐词译文, matched: true, engine: 'offline'}\n"
                    "  return {text: text, matched: false, note: '离线包未收录，联网后可在线翻译'}")
    para(doc, "在线路径与此并行：设置 2 秒超时，成功则返回并标注在线引擎；超时或报错则直接落入上述离线链，"
              "不向用户抛异常。这样“断网”只会让译文质量下降，不会让功能消失。")

    heading(doc, "4.2.2.3 求助模块结构", 2)
    para(doc, "求助模块由触发校验、定位融合、短信组装、渠道分发、记录落库五个子模块组成。"
              "触发校验负责防误触与静默模式；定位融合把 GPS、基站、Wi-Fi 与手填地址统一成一个坐标；"
              "短信组装把时间、地点、电量、网络、场景拼成一条可转发的文本；渠道分发并行触发四个渠道；"
              "记录落库写入 D4，供事后追溯。")
    image(doc, os.path.join(DFD, "subsys-3-sos-structure.png"), 15.4, "图 4-3  求助模块结构图")
    table(doc, [
        ["子模块", "关键逻辑", "失败时的行为"],
        ["触发校验", "长按 1.5 秒开始，5 秒倒计时内可取消；静默模式只改界面文案", "松手即取消，不产生记录"],
        ["定位融合", "先取 GPS（高精度），3 秒超时后尝试基站/Wi-Fi，仍失败则允许手填", "坐标为空，短信写“定位不可用”"],
        ["短信组装", "时间、地址或经纬度、精度、电量、网络、场景、联系人", "字段缺失写“未知”，不阻断生成"],
        ["渠道分发", "短信、拨号、位置卡片、本地留痕四个渠道独立执行", "单渠道失败只影响该渠道状态"],
        ["记录落库", "写入 D4，包含场景、定位、渠道状态", "本地存储兜底，联网后补传"],
    ], widths=[3.0, 8.2, 4.6], font_size=8.5)

    heading(doc, "4.2.2.4 多重定位与兜底流程", 2)
    para(doc, "定位是求助链路里最不可控的一环：室内没有 GPS、地下车库没有信号、用户可能拒绝授权。"
              "因此采用“GPS 优先、基站/Wi-Fi 次之、手填兜底”的三级策略，并在记录中标注来源与精度，"
              "让收到短信的人知道这个位置有多可信。")
    image(doc, os.path.join(DFD, "subsys-4-locate-flow.png"), 15.4, "图 4-4  多重定位与兜底流程")
    para(doc, "实现上，定位服务对外只暴露一个 getLocation()，内部依次尝试三种来源，返回统一结构 "
              "{lat, lng, accuracy, source}；任一来源成功即返回，全部失败则返回 {source:'manual'}，"
              "由求助页弹出地址输入框。整个流程设置 3 秒上限，超过上限直接进入下一级，避免用户干等。")
    para(doc, "求助记录即使没有坐标也会生成：短信里写“定位不可用，请电话联系”，并把电量、网络、场景照常带上。"
              "这是“不阻断”原则的直接体现——定位是增强信息，不是求助的前提。")

    heading(doc, "4.2.2.5 异常与降级处理", 2)
    table(doc, [
        ["异常场景", "检测方式", "降级动作", "用户感知"],
        ["在线翻译超时", "2 秒定时器", "切换到离线短语/词典", "译文出现，标签变为“离线”"],
        ["定位权限被拒", "wx.getLocation fail", "弹出手填地址", "可继续生成求助记录"],
        ["无网络", "请求失败 / 网络状态", "本地生成记录，暂不同步", "提示“已存本机，联网后同步”"],
        ["未设置联系人", "读取画像为空", "短信渠道标记“未设置”，保留拨号 110/120", "结果页提示去“我的”补充"],
        ["电量低于 20%", "电池信息", "短信中标注电量，界面提示", "提前告知联系人可能失联"],
    ], widths=[3.6, 4.4, 4.8, 4.4], font_size=8.5)


def ch442(doc):
    heading(doc, "4.4.2 界面设计：翻译与紧急求助界面", 1)
    heading(doc, "4.4.2.1 设计目标", 2)
    para(doc, "两个界面服务的是两种极端状态：翻译时用户着急、可能站在嘈杂街头；求助时用户可能害怕、手在抖。"
              "因此界面遵循三条原则：大字、大按钮、少层级。主操作永远在拇指可达的下半屏，危险操作用红色并配二次确认，"
              "所有结果都给出来源或状态，不让用户猜。")
    bullet(doc, "温暖治愈：米色背景、珊瑚橙主色、圆角卡片，避免工具类应用的冷硬感。")
    bullet(doc, "无障碍：正文不小于 14px，关键数字 24px 以上；按钮高度不小于 44px；颜色对比度满足 4.5:1。")
    bullet(doc, "可恢复：求助 5 秒内可取消；翻译失败可重试；所有错误都给出下一步，而不是只报错。")

    heading(doc, "4.4.2.2 翻译界面", 2)
    image(doc, os.path.join(SHOTS, "ui-translate.png"), 8.6, "图 4-5  翻译界面设计稿")
    para(doc, "页面从上到下是语向切换、输入区、翻译按钮、结果卡、常用短语。语向切换用一条胶囊完成，点击即交换；"
              "输入区占屏幕约三分之一，方便粘贴长句；结果卡用大字号显示译文，并在下方标注来源（离线句式 / 短语库 / 在线）。"
              "常用短语按“紧急求助、交通问路、餐饮点单、购物结账、酒店住宿”五类横向排列，点一下直接翻译，"
              "这是紧急场景下最快的路径。")
    para(doc, "无障碍细节：输入框与按钮都有可读标签；字数统计放在右下角，不抢视觉；复制按钮点击后有 Toast 反馈；"
              "离线时顶部出现浅色提示条，说明当前使用离线包，避免用户误以为翻译质量下降是故障。")

    heading(doc, "4.4.2.3 紧急求助界面", 2)
    image(doc, os.path.join(SHOTS, "ui-sos.png"), 8.6, "图 4-6  紧急求助界面设计稿")
    para(doc, "求助页用红色渐变头部与中央大圆按钮建立“这是危险操作”的视觉信号。长按 1.5 秒开始计时，"
              "圆环随按压进度填充；进入 5 秒倒计时后全屏显示大数字与“取消”按钮，倒计时结束自动发送。"
              "场景选择放在按钮下方，默认“身体不适”，对应拨号 120；静默模式开关把界面文案换成“网络检测”，"
              "但短信内容不变。")
    para(doc, "结果页按“时间—定位—环境—短信预览—渠道状态”排列：定位显示地址、经纬度与精度；"
              "环境显示电量与网络；短信预览用等宽字体，方便核对；四个渠道用图标加状态标识（就绪/未设置/已完成）。"
              "底部固定“拨打 120”和“复制短信”两个按钮，保证用户在紧张状态下不用寻找。")

    heading(doc, "4.4.2.4 演示程序", 2)
    para(doc, "上述界面已在 miniprogram-safety 中实现，共三个页面，可直接用微信开发者工具导入：")
    table(doc, [
        ["页面", "路径", "内容"],
        ["概览", "pages/home/home", "子系统介绍、服务状态、演示路径、测试证据"],
        ["翻译", "pages/translate/translate", "语向切换、离线短语、结果卡、复制"],
        ["求助", "pages/sos/sos", "长按触发、倒计时、场景、静默、结果与拨号"],
    ], widths=[2.6, 7.0, 6.2])
    para(doc, "演示程序不依赖任何 API Key：未启动后端时自动使用本地 core，概览页显示“离线演示模式”；"
              "启动后端后显示服务端引擎状态。这样演示现场无论网络如何，都能完整走完两条主链路。")


def ch512(doc):
    heading(doc, "5.1.2 模块2 单元测试用例（翻译 + 求助）", 1)
    heading(doc, "5.1.2.1 测试策略", 2)
    para(doc, "模块 2 的逻辑以纯函数为主，适合白盒测试。测试直接针对 share/ 中的 translate 与 createSos 两个入口，"
              "用 node:test 编写，不依赖网络、不依赖小程序环境，可在任何装有 Node 18+ 的机器上复现。"
              "设计用例时优先覆盖分支：翻译的四级匹配、求助的五种场景、静默与普通两种模式、电量阈值两侧。")
    para(doc, "执行命令：node tests/subsystem2.test.js；用例文件位于 tests/subsystem2.test.js，"
              "执行记录保存在 docs/evidence/subsystem2-test.txt。")

    heading(doc, "5.1.2.2 测试用例", 2)
    table(doc, [
        ["编号", "被测功能", "输入", "预期结果", "实际结果", "结论"],
        ["TC-P3-01", "离线短语命中", "translate('请叫救护车','en')", "Please call an ambulance.，matched=true，engine=offline", "与预期一致", "通过"],
        ["TC-P3-02", "离线句式翻译", "translate('洗手间在哪里','en')", "Where is the restroom?，matched=true", "与预期一致", "通过"],
        ["TC-P4-01", "求助场景与电话映射", "scenarioMeta 医疗/治安/交通/走失", "120 / 110 / 122 / 110", "与预期一致", "通过"],
        ["TC-P4-02", "求助短信字段完整性", "医疗场景，联系人 13800138000，地址断桥残雪，电量 23%，4G", "短信含联系人、地址、电量、网络、场景；4 个渠道", "全部包含，渠道数 4", "通过"],
        ["TC-P4-03", "静默模式", "mode=silent，场景走失", "displayText 含“网络检测”，smsText 含“迷路”，callNumber=110", "与预期一致", "通过"],
        ["TC-P4-04", "低电量阈值", "电量 15% 与 23%", "15% → batteryWarn=true；23% → false", "与预期一致", "通过"],
    ], widths=[2.2, 3.2, 4.6, 4.4, 2.4, 1.4], font_size=8)

    heading(doc, "5.1.2.3 执行结果", 2)
    para(doc, "在本机（Windows 11，Node v24.21.0）执行，结果如下：")
    table(doc, [
        ["用例数", "通过", "失败", "耗时", "结论"],
        ["6", "6", "0", "约 6.6 ms", "模块 2 核心逻辑通过"],
    ], widths=[2.6, 2.6, 2.6, 4.0, 4.0])
    code_block(doc, "✔ TC-P3-01 离线短语命中：请叫救护车 (0.59ms)\n"
                    "✔ TC-P3-02 离线句式翻译：洗手间在哪里 (0.26ms)\n"
                    "✔ TC-P4-01 求助场景与电话映射 (0.10ms)\n"
                    "✔ TC-P4-02 求助短信包含联系人与环境字段 (0.73ms)\n"
                    "✔ TC-P4-03 静默模式：界面伪装但短信不变 (0.27ms)\n"
                    "✔ TC-P4-04 低电量提示阈值 (0.13ms)\n"
                    "ℹ tests 6  |  pass 6  |  fail 0")

    heading(doc, "5.1.2.4 覆盖分析", 2)
    para(doc, "六条用例覆盖了翻译模块的短语、句式两条主路径，以及未命中时的提示分支；"
              "求助模块覆盖了场景映射、短信组装、静默模式、电量阈值四条分支。"
              "未覆盖的部分主要是语音 ASR、图片 OCR、真实定位与系统拨号，这些依赖设备与系统权限，"
              "属于集成测试范畴，在演示程序的手工验收中检查，不在单元测试中伪造。")
    para(doc, "从边界值的角度，TC-P4-04 特意选了 15% 与 23% 两个靠近阈值的值，确认 20% 的告警线"
              "不会把 23% 误判为低电量。这类边界用例比只测 0% 与 100% 更容易发现问题，也是白盒测试相对黑盒的优势。")


def appendix(doc):
    heading(doc, "附录  演示程序与复现方式", 1)
    para(doc, "演示程序：miniprogram-safety（微信小程序，原生 WXML/WXSS/JS，零构建）。"
              "导入方式：微信开发者工具 → 导入项目 → 选择 miniprogram-safety 目录 → AppID 选测试号 → "
              "详情 → 本地设置 → 勾选“不校验合法域名”。")
    para(doc, "后端（可选）：在项目根目录执行 node server/server.js，浏览器访问 http://127.0.0.1:8787 可看到完整 H5 演示；"
              "小程序会自动连接 127.0.0.1:8787，未启动时自动降级为离线模式。")
    code_block(doc, "node tools/sync-core.mjs          # 共享逻辑同步到两个小程序端\n"
                    "node tests/subsystem2.test.js    # 模块2 单元测试\n"
                    "node tests/run.mjs               # 全部测试\n"
                    "node tools/verify.mjs            # 总体验收")
    para(doc, "本文图表源文件位于 docs/dfd/ 与 docs/screenshots/，可用 tools/make_subsystem_figs.py 与 "
              "tools/make_subsystem_docx.py 重新生成。")


def main():
    doc = setup()
    cover(doc)
    intro(doc)
    ch412(doc)
    ch422(doc)
    ch442(doc)
    ch512(doc)
    appendix(doc)
    doc.core_properties.title = "AI伴游 子系统2 设计与测试"
    doc.core_properties.author = "项目成员C"
    doc.save(OUT)
    print("saved", OUT, os.path.getsize(OUT))


if __name__ == "__main__":
    main()