# -*- coding: utf-8 -*-
import re, html, json, os

TMP = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.dirname(TMP)

def clean(s):
    s = re.sub(r'<script.*?</script>', ' ', s, flags=re.S)
    s = re.sub(r'<style.*?</style>', ' ', s, flags=re.S)
    s = re.sub(r'<[^>]+>', ' ', s)
    s = html.unescape(s)
    s = s.replace('\u3000', ' ')
    s = re.sub(r'\s+', ' ', s)
    return s.strip()

def row(name, level='', district='', address='', phone=''):
    return {"name": name, "level": level, "district": district,
            "address": address, "phone": phone, "summary": "", "url": ""}

def dump(key, source_url, source_name, rows):
    obj = {"__source_url": source_url, "__source_name": source_name, "rows": rows}
    p = os.path.join(OUT, f"{key}-rows.json")
    with open(p, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)
    print(key, 'rows=', len(rows), '->', p)

# ---------- 泉州 ----------
qz_2021 = clean(open(os.path.join(TMP, 'quanzhou_2021.html'), encoding='utf-8', errors='ignore').read())
m5 = re.search(r'5A：(.+?)\s*4A：', qz_2021)
m4 = re.search(r'4A：(.+?)\s*3A：', qz_2021)
m3 = re.search(r'3A：(.+?)\s*2A：', qz_2021)
m2 = re.search(r'2A：(.+?)\s*附件下载', qz_2021)

def split_names(s):
    s = s.replace('、', '，')
    parts = re.split(r'[，,、]', s)
    return [p.strip() for p in parts if p.strip()]

qz5 = split_names(m5.group(1))
qz4 = split_names(m4.group(1))
qz3 = split_names(m3.group(1))
qz2 = split_names(m2.group(1))

qz_district = {
    '清源山':'丰泽区','九日山':'南安市','开元寺':'鲤城区','源和1916':'','中国闽台缘博物馆':'',
    '泉州市博物馆':'丰泽区','五店市':'晋江市','安平桥（五里桥）':'晋江市','崇武古城':'惠安县',
    '清水岩':'安溪县','牛姆林':'永春县','北溪文苑旅游区':'永春县','石牛山':'德化县','九仙山':'德化县',
    '泉州森林公园':'丰泽区','仙公山':'洛江区','红星生态园':'泉港区','围头战地文化渔村':'晋江市',
    '灵源山':'晋江市','七匹狼男装博物馆':'晋江市','天柱山香草世界':'南安市','叶飞故里红色旅游区':'南安市',
    '郑成功文化旅游区':'南安市','英良印象五号':'南安市','永宁古卫城':'石狮市','宝盖山景区':'石狮市',
    '净峰寺':'惠安县','志闽生态旅游区':'安溪县','凤山旅游区':'安溪县','洪恩岩':'安溪县',
    '雪山生态旅游区':'永春县','魁星岩':'永春县','乌髻岩':'永春县','百丈岩':'永春县',
    '普济寺仙洞山旅游区':'永春县','云龙谷':'德化县','惠女风情园':'惠安县','国心绿谷生态茶庄园':'安溪县',
    '花千谷':'安溪县','余光中文学馆':'永春县','云河谷':'永春县','老醋文创园':'永春县','天湖岩':'永春县',
    '埔头农业公园':'永春县','中国香都文化旅游区':'永春县','涌溪水寨':'德化县','江山美人茶庄园':'德化县',
    '顺美陶瓷文化世界':'德化县','洞上陶艺村':'德化县',
}
# normalize 九日山（清源山5A景区组成部分）
qz_rows = []
for lv, names in [('5A', qz5), ('4A', qz4), ('3A', qz3), ('2A', qz2)]:
    for n in names:
        base = n.replace('（清源山5A景区组成部分）', '').replace('(清源山5A景区组成部分)', '')
        dist = qz_district.get(base, qz_district.get(n, ''))
        qz_rows.append(row(n, lv, dist))
dump('quanzhou', 'https://cbtb.quanzhou.gov.cn/xwdt/bjdt/202102/t20210208_2510234.htm',
     '泉州市文化广电和旅游局', qz_rows)

# ---------- 南宁 ----------
nn = open(os.path.join(TMP, 'nanning_2025.html'), encoding='utf-8', errors='ignore').read()
# parse table rows
rows_nn = []
for tr in re.findall(r'<tr[^>]*>(.*?)</tr>', nn, flags=re.S):
    tds = re.findall(r'<td[^>]*>(.*?)</td>', tr, flags=re.S)
    if len(tds) < 9:
        continue
    cells = [clean(t).strip() for t in tds]
    seq, name, district, level = cells[0], cells[1], cells[2], cells[3]
    phone = cells[6] if len(cells) > 6 else ''
    address = cells[7] if len(cells) > 7 else ''
    if not re.match(r'^\d+$', seq):
        continue
    if not re.match(r'^[1-5]A$', level):
        continue
    if not name:
        continue
    rows_nn.append(row(name, level, district, address, phone))
dump('nanning', 'https://www.nanning.gov.cn/ggfw/bmcycx/wtly/t6272458.html',
     '南宁市文化广电和旅游局', rows_nn)

# ---------- 长春 ----------
cc = open(os.path.join(TMP, 'changchun_2025.html'), encoding='utf-8', errors='ignore').read()
rows_cc = []
for tr in re.findall(r'<tr[^>]*>(.*?)</tr>', cc, flags=re.S):
    tds = re.findall(r'<td[^>]*>(.*?)</td>', tr, flags=re.S)
    if len(tds) < 4:
        continue
    cells = [clean(t).strip() for t in tds]
    seq, name, loc, level = cells[0], cells[1], cells[2], cells[3]
    if not re.match(r'^\d+$', seq):
        continue
    if not re.match(r'^[1-5]A$', level):
        continue
    if not name:
        continue
    if not loc.startswith('长春'):
        continue
    district = loc.replace('长春市', '', 1)
    rows_cc.append(row(name, level, district))
dump('changchun', 'https://whhlyt.jl.gov.cn/ggfw/lyfw/jng/202405/t20240524_8912725.html',
     '吉林省文化和旅游厅', rows_cc)

# ---------- 南昌 ----------
import openpyxl
wb = openpyxl.load_workbook(os.path.join(TMP, 'nanchang.xlsx'), data_only=True)
rows_nc = []
for sheet, lv in [('5A景区', '5A'), ('4A景区', '4A'), ('3A景区', '3A'), ('2A景区', '2A')]:
    ws = wb[sheet]
    last_city = None
    for r in ws.iter_rows(min_row=2, values_only=True):
        city, district, name = (list(r) + [None, None, None])[:3]
        if city:
            last_city = city
        city = last_city
        if city == '南昌市' and name:
            rows_nc.append(row(str(name), lv, str(district) if district else ''))
dump('nanchang', 'https://dct.jiangxi.gov.cn/jxswhhlyt/col14523/2048431930330394624/vAy5IMqU.xlsx',
     '江西省文化和旅游厅', rows_nc)

# ---------- 洛阳 ----------
import pypdf
lyd = pypdf.PdfReader(os.path.join(TMP, 'luoyang_district.pdf'))
lyd_txt = '\n'.join(p.extract_text() for p in lyd.pages)
lya = pypdf.PdfReader(os.path.join(TMP, 'luoyang_addr.pdf'))
lya_txt = '\n'.join(p.extract_text() for p in lya.pages)

# district pdf lines: 序号 县区 名称 等级 电话
rows_ly = []
for line in lyd_txt.split('\n'):
    m = re.match(r'^(\d+)\s+(.+?)\s+(.+?)\s+([1-5]A)(?:\s+(.*))?$', line.strip())
    if not m:
        continue
    seq, district, name, level = m.group(1), m.group(2).strip(), m.group(3).strip(), m.group(4)
    phone = (m.group(5) or '').strip()
    rows_ly.append({"name": name, "level": level, "district": district, "address": "", "phone": phone})

# address map from addr pdf
addr_map = {}
for line in lya_txt.split('\n'):
    m = re.match(r'^(\d+)\s+(.+?)\s+([1-5]A)\s+(\S+)\s+(.+)$', line.strip())
    if not m:
        continue
    seq, name, level, phone, address = m.group(1), m.group(2).strip(), m.group(3), m.group(4), m.group(5).strip()
    addr_map[name] = (level, address, phone)

def norm(n):
    n = n.replace('景区', '').replace('风景区', '').replace('旅游区', '').replace('风景区', '')
    n = n.replace('（', '(').replace('）', ')')
    return n

addr_by_norm = {norm(k): v for k, v in addr_map.items()}

addr_overrides = {'隋唐洛阳城遗址': ('中州路与定鼎路交叉口', '')}
for r in rows_ly:
    v = addr_by_norm.get(norm(r['name']))
    if v:
        r['address'] = v[1]
        r['phone'] = v[2]
    elif r['name'] in addr_overrides:
        r['address'], r['phone'] = addr_overrides[r['name']]
ly_rows = [row(r['name'], r['level'], r['district'], r['address'], r['phone']) for r in rows_ly]
dump('luoyang', 'https://oss.ly.gov.cn/upload-file/files/20261123/5584d9835bac46c8b4f86e0ea750790d.pdf',
     '洛阳市文化广电和旅游局', ly_rows)
