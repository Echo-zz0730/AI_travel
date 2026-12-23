# -*- coding: utf-8 -*-
import re, json, html, os, pypdf

OUT = r"D:/project/default-workspace/data/tier12"

def clean(s):
    s = html.unescape(s)
    s = re.sub(r'<[^>]+>', ' ', s)
    s = s.replace('\u3000', ' ').replace('\xa0', ' ')
    s = re.sub(r'\s+', ' ', s).strip()
    return s

def cells_from_html(html_text):
    rows = re.findall(r'<tr[^>]*>(.*?)</tr>', html_text, flags=re.S)
    out = []
    for r in rows:
        tds = re.findall(r'<td[^>]*>(.*?)</td>', r, flags=re.S)
        out.append([clean(t) for t in tds])
    return out

def norm_level(s):
    s = re.sub(r'\s+', '', s)
    m = re.search(r'([1-5])A', s)
    return (m.group(1)+'A') if m else ''

# ---------------- 青岛 ----------------
TMP = r"C:\Users\luxingzhou\AppData\Local\Temp"
qd_html = open(os.path.join(TMP,'qd.html'), encoding='utf-8', errors='ignore').read()
qd_rows = []
for c in cells_from_html(qd_html):
    # header / irrelevant rows have < 5 cells or non-numeric first cell
    if len(c) < 4:
        continue
    seq = c[0].replace('.', '').strip()
    if not seq.isdigit():
        continue
    name = re.sub(r'^\d+\.?\s*', '', c[0]).strip() or c[1].strip()
    # cells: [序号, 名称, 等级, 地址, 电话]
    name = c[1].strip()
    level = norm_level(c[2])
    address = c[3].strip() if len(c) > 3 else ''
    if not name:
        continue
    qd_rows.append({"name": name, "level": level, "district": "", "address": address, "phone": "", "summary": "", "url": ""})

# ---------------- 烟台 ----------------
yt_html = open(os.path.join(TMP,'yt.html'), encoding='utf-8', errors='ignore').read()
yt_rows = []
for c in cells_from_html(yt_html):
    if len(c) < 4:
        continue
    seq = c[0].strip()
    if not seq.isdigit():
        continue
    district = c[1].strip()
    name = c[2].strip()
    level = norm_level(c[3])
    if not name:
        continue
    yt_rows.append({"name": name, "level": level, "district": district, "address": "", "phone": "", "summary": "", "url": ""})

# ---------------- 潍坊 ----------------
wf_rows = []
wf_text = ''
for p in pypdf.PdfReader(os.path.join(TMP,'wf.pdf')).pages:
    wf_text += (p.extract_text() or '') + '\n'
# lines like: 序号 景区名称 县市区 级别 联系电话
for line in wf_text.split('\n'):
    line = re.sub(r'\s+', ' ', line).strip()
    m = re.match(r'^(\d+)\s+(.+?)\s+([\u4e00-\u9fa5]+?)\s+(5A|4A|3A|2A|1A)\s*(.*)$', line)
    if not m:
        continue
    seq, name, county, level, phone = m.group(1), m.group(2), m.group(3), m.group(4), m.group(5)
    wf_rows.append({"name": name, "level": level, "district": county, "address": "", "phone": phone.strip(), "summary": "", "url": ""})

# ---------------- 临沂 ----------------
ly_pages = [p.extract_text(extraction_mode='layout') or '' for p in pypdf.PdfReader(os.path.join(TMP,'ly.pdf')).pages]
ly_text = '\n'.join(ly_pages)
ly_text = re.sub(r'第\s*\d+\s*页，共\s*\d+\s*页', '', ly_text)

# district boundaries by 序号 (inclusive start)
district_map = [
    (1, '兰山区'), (11, '罗庄区'), (15, '河东区'), (23, '沂河新区'), (27, '高新区'),
    (29, '郯城县'), (35, '兰陵县'), (43, '沂水县'), (79, '沂南县'), (95, '平邑县'),
    (103, '费县'), (112, '蒙阴县'), (132, '莒南县'), (145, '临沭县'), (152, None),
]

def district_for(seq):
    d = ''
    for i in range(len(district_map)-1):
        if district_map[i][0] <= seq < district_map[i+1][0]:
            d = district_map[i][1]
            break
    return d

# find anchors: 序号 numbers
anchors = [(m.start(), int(m.group(1))) for m in re.finditer(r'(?m)(?:^|\n)\s*(\d{1,3})\s*(?:[\u4e00-\u9fa5]{2,4})?', ly_text)]
# better: find sequence numbers followed by a name; use known numbers 1..151
# Build by locating each 序号 as a standalone-ish token.
entries = []
# strip header line
ly_text2 = re.sub(r'序号\s*属地咨询投?\s*诉电话\s*景区名称\s*等级\s*地址', '', ly_text)
# remove bureau noise lines tokens
noise_re = re.compile(r'(文化和旅游局|宣传统战办公室文旅科|宣传工作办公室|文旅科|0539-?\d{7}|同龟蒙为一家)')

# We'll locate numbers 1..151 as anchors in order
positions = []
for n in range(1, 152):
    # find token that is exactly the number, standalone (possibly followed by name char)
    pat = re.compile(r'(?<![\d])\b%s\b(?![\d])' % n)
    m = pat.search(ly_text2)
    if m:
        positions.append((n, m.start()))

# handle unnumbered 沂蒙山云蒙景区: we will append manually.
segments = []
for i, (n, pos) in enumerate(positions):
    end = positions[i+1][1] if i+1 < len(positions) else len(ly_text2)
    seg = ly_text2[pos:end]
    segments.append((n, seg))

ly_rows = []
for n, seg in segments:
    seg = noise_re.sub(' ', seg)
    seg = re.sub(r'\s+', ' ', seg).strip()
    # strip leading number
    seg = re.sub(r'^%d\s*' % n, '', seg).strip()
    # level token
    m = re.search(r'(5A|4A|3A|2A|1A)', seg)
    if not m:
        continue
    name = seg[:m.start()].strip()
    address = seg[m.end():].strip()
    # remove any leftover phone digits
    address = re.sub(r'\d{4}-?\d{7}', '', address).strip()
    # name may still contain bureau noise already removed
    if not name:
        continue
    d = district_for(n)
    ly_rows.append({"name": name, "level": m.group(1), "district": d, "address": address, "phone": "", "summary": "", "url": ""})

# append 沂蒙山云蒙景区 (5A, 蒙阴县)
ly_rows.append({"name": "沂蒙山云蒙景区", "level": "5A", "district": "蒙阴县", "address": "蒙山旅游度假区云蒙景区", "phone": "", "summary": "", "url": ""})

print('QD', len(qd_rows))
print('YT', len(yt_rows))
print('WF', len(wf_rows))
print('LY', len(ly_rows))

json.dump(qd_rows, open(os.path.join(OUT,'_qd_debug.json'),'w',encoding='utf-8'), ensure_ascii=False)
json.dump(yt_rows, open(os.path.join(OUT,'_yt_debug.json'),'w',encoding='utf-8'), ensure_ascii=False)
json.dump(wf_rows, open(os.path.join(OUT,'_wf_debug.json'),'w',encoding='utf-8'), ensure_ascii=False)
json.dump(ly_rows, open(os.path.join(OUT,'_ly_debug.json'),'w',encoding='utf-8'), ensure_ascii=False)
