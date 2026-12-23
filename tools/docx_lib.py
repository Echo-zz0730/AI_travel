# -*- coding: utf-8 -*-
"""python-docx 中文排版辅助"""
import os
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

INK = RGBColor(0x2A, 0x1F, 0x1A)
ORANGE = RGBColor(0xE8, 0x55, 0x2F)
MUTED = RGBColor(0x7A, 0x70, 0x69)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)


def set_font(run, size=10.5, bold=False, color=INK, east="宋体", west="Times New Roman"):
    run.font.name = west
    run.font.size = Pt(size)
    run.bold = bold
    run.font.color.rgb = color
    rPr = run._element.get_or_add_rPr()
    rFonts = rPr.find(qn("w:rFonts"))
    if rFonts is None:
        rFonts = OxmlElement("w:rFonts")
        rPr.append(rFonts)
    rFonts.set(qn("w:eastAsia"), east)
    rFonts.set(qn("w:ascii"), west)
    rFonts.set(qn("w:hAnsi"), west)


def para(doc, text="", size=10.5, bold=False, indent=True, before=0, after=6,
         align=None, color=INK, east="宋体", line=1.5):
    par = doc.add_paragraph()
    pf = par.paragraph_format
    pf.space_before = Pt(before)
    pf.space_after = Pt(after)
    pf.line_spacing = line
    if indent:
        pf.first_line_indent = Pt(size * 2)
    if align is not None:
        par.alignment = align
    if text:
        r = par.add_run(text)
        set_font(r, size, bold, color, east)
    return par


def heading(doc, text, level=1):
    par = doc.add_heading(level=level)
    r = par.add_run(text)
    sizes = {0: 26, 1: 16, 2: 14, 3: 12}
    set_font(r, sizes.get(level, 12), True, ORANGE if level == 1 else INK, "黑体")
    pf = par.paragraph_format
    pf.space_before = Pt(16 if level == 1 else 10)
    pf.space_after = Pt(8 if level == 1 else 4)
    pf.keep_with_next = True
    return par


def caption(doc, text):
    par = doc.add_paragraph()
    par.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = par.add_run(text)
    set_font(r, 9, False, MUTED, "宋体")
    par.paragraph_format.space_after = Pt(10)


def shade_cell(cell, hexcolor):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), hexcolor)
    tcPr.append(shd)


def table(doc, data, widths=None, font_size=9, first_col_bold=False, header=True):
    rows, cols = len(data), len(data[0])
    t = doc.add_table(rows=rows, cols=cols)
    t.style = "Table Grid"
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    if widths:
        total = sum(widths)
        if total > 15.2:
            widths = [w * 15.2 / total for w in widths]
    for i, row in enumerate(data):
        for j, val in enumerate(row):
            cell = t.cell(i, j)
            cell.text = ""
            par = cell.paragraphs[0]
            par.paragraph_format.space_before = Pt(2)
            par.paragraph_format.space_after = Pt(2)
            par.paragraph_format.line_spacing = 1.15
            r = par.add_run(str(val))
            set_font(r, font_size, bold=(header and i == 0) or (first_col_bold and j == 0))
            if header and i == 0:
                shade_cell(cell, "FFF0EB")
    if widths:
        for j, w in enumerate(widths):
            for i in range(rows):
                t.cell(i, j).width = Cm(w)
    if header:
        tr = t.rows[0]._tr
        trPr = tr.get_or_add_trPr()
        tblHeader = OxmlElement("w:tblHeader")
        tblHeader.set(qn("w:val"), "true")
        trPr.append(tblHeader)
    for row in t.rows:
        trPr = row._tr.get_or_add_trPr()
        cant = OxmlElement("w:cantSplit")
        trPr.append(cant)
    doc.add_paragraph().paragraph_format.space_after = Pt(0)
    return t


def image(doc, path, width=15.5, cap=None):
    if not os.path.exists(path):
        return False
    doc.add_picture(path, width=Cm(width))
    doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
    if cap:
        caption(doc, cap)
    return True


def image_grid(doc, items, cols=2, width=7.2):
    """items: [(path, caption), ...]；同一行并排，无边框表格。"""
    items = [it for it in items if os.path.exists(it[0])]
    if not items:
        return 0
    rows = (len(items) + cols - 1) // cols
    t = doc.add_table(rows=rows * 2, cols=cols)
    for idx, (path, cap) in enumerate(items):
        r = idx // cols
        c = idx % cols
        cell = t.cell(r * 2, c)
        par = cell.paragraphs[0]
        par.alignment = WD_ALIGN_PARAGRAPH.CENTER
        par.add_run().add_picture(path, width=Cm(width))
        ccell = t.cell(r * 2 + 1, c)
        cpar = ccell.paragraphs[0]
        cpar.alignment = WD_ALIGN_PARAGRAPH.CENTER
        cpar.paragraph_format.space_after = Pt(6)
        rr = cpar.add_run(cap)
        set_font(rr, 9, False, MUTED, "宋体")
    doc.add_paragraph().paragraph_format.space_after = Pt(0)
    return len(items)


def code_block(doc, text, size=8.5):
    par = doc.add_paragraph()
    pf = par.paragraph_format
    pf.left_indent = Cm(0.4)
    pf.space_before = Pt(2)
    pf.space_after = Pt(8)
    pf.line_spacing = 1.1
    pPr = par._p.get_or_add_pPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), "F7F4F0")
    pPr.append(shd)
    lines = text.split("\n")
    for i, line in enumerate(lines):
        if i > 0:
            par.add_run().add_break()
        r = par.add_run(line)
        set_font(r, size, False, INK, "宋体", "Consolas")


def bullet(doc, text, size=10.5):
    par = doc.add_paragraph(style="List Bullet")
    pf = par.paragraph_format
    pf.space_after = Pt(3)
    pf.line_spacing = 1.4
    r = par.add_run(text)
    set_font(r, size, False, INK)
    return par


def page_field(par):
    run = par.add_run()
    fld_begin = OxmlElement("w:fldChar")
    fld_begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = " PAGE "
    fld_sep = OxmlElement("w:fldChar")
    fld_sep.set(qn("w:fldCharType"), "separate")
    txt = OxmlElement("w:t")
    txt.text = "1"
    fld_end = OxmlElement("w:fldChar")
    fld_end.set(qn("w:fldCharType"), "end")
    run._r.append(fld_begin)
    run._r.append(instr)
    run._r.append(fld_sep)
    run._r.append(txt)
    run._r.append(fld_end)
    set_font(run, 9, False, MUTED)


def header_footer(doc, header_text):
    sec = doc.sections[0]
    hp = sec.header.paragraphs[0]
    hp.text = ""
    hp.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    hr = hp.add_run(header_text)
    set_font(hr, 9, False, MUTED)
    fp = sec.footer.paragraphs[0]
    fp.text = ""
    fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r1 = fp.add_run("— ")
    set_font(r1, 9, False, MUTED)
    page_field(fp)
    r2 = fp.add_run(" —")
    set_font(r2, 9, False, MUTED)


def toc_field(doc):
    par = doc.add_paragraph()
    run = par.add_run()
    fld = OxmlElement("w:fldSimple")
    fld.set(qn("w:instr"), 'TOC \\o "1-2" \\h \\z \\u')
    inner = OxmlElement("w:p")
    r = OxmlElement("w:r")
    t = OxmlElement("w:t")
    t.text = "右键此处选择「更新域」生成目录"
    r.append(t)
    inner.append(r)
    fld.append(inner)
    par._p.append(fld)
