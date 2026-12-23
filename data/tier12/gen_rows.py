# -*- coding: utf-8 -*-
import re, json, html as htmllib

def clean(s):
    s = re.sub(r'<[^>]+>', '', s)
    s = s.replace('&nbsp;', ' ').replace('\xa0', ' ')
    s = s.replace('\\\\', '/').replace('\\', '/')
    s = htmllib.unescape(s)
    return re.sub(r'\s+', ' ', s).strip()

def level_norm(lv):
    lv = lv.strip().upper()
    m = {'AAAAA': '5A', 'AAAA': '4A', 'AAA': '3A', 'AA': '2A', 'A': '1A',
         '5A': '5A', '4A': '4A', '3A': '3A', '2A': '2A', '1A': '1A'}
    return m.get(lv, lv)

def rows_contract(source_url, source_name, rows):
    return {"__source_url": source_url, "__source_name": source_name, "rows": rows}

def row(name, level, district, address, phone=''):
    return {"name": name, "level": level, "district": district, "address": address,
            "phone": phone, "summary": "", "url": ""}

# ---------- 成都：四川省文旅厅名录 ----------
h = open('sichuan_raw.html', encoding='utf-8').read()
cd_rows = []
for r in re.findall(r'<tr[^>]*>(.*?)</tr>', h, re.S):
    cells = [clean(c) for c in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', r, re.S)]
    if len(cells) >= 6 and re.match(r'^\d+$', cells[0]) and cells[2] == '成都市':
        cd_rows.append(row(cells[1], level_norm(cells[4]), cells[3], cells[5]))
chengdu = rows_contract(
    "https://wlt.sc.gov.cn/scwlt/c100297/introduce.shtml",
    "四川省文化和旅游厅", cd_rows)

# ---------- 武汉：武汉市文旅局 list.json ----------
wj = json.load(open('wuhan_list.json', encoding='utf-8'))
wh_rows = [row(d['MC'], level_norm(d['DJ']), '', d.get('DZ', ''), d.get('DH', ''))
           for d in wj['data']]
wuhan = rows_contract(
    "https://wlj.wuhan.gov.cn/bsfw_27/wlml/lyjq/",
    "武汉市文化和旅游局", wh_rows)

# ---------- 西安：西安市文旅局（取第一个 table） ----------
h = open('xian_raw.html', encoding='utf-8').read()
first_table = re.search(r'<table.*?</table>', h, re.S).group(0)
xa_rows = []
for r in re.findall(r'<tr[^>]*>(.*?)</tr>', first_table, re.S):
    cells = [clean(c) for c in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', r, re.S)]
    if len(cells) >= 4 and re.match(r'^\d+$', cells[0]):
        xa_rows.append(row(cells[1], level_norm(cells[2]), '', cells[3]))
xian = rows_contract(
    "https://wlj.xa.gov.cn/wlml/lyjq/1.html",
    "西安市文化和旅游局", xa_rows)

# ---------- 长沙：长沙市文旅广电局（处理合并行） ----------
h = open('changsha_raw.html', encoding='utf-8').read()
tbody = re.search(r'<tbody.*?</tbody>', h, re.S).group(0)
cs_rows = []
for r in re.findall(r'<tr[^>]*>(.*?)</tr>', tbody, re.S):
    cells = [clean(c) for c in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', r, re.S)]
    if not cells:
        continue
    if re.match(r'^\d+$', cells[0]):
        name = cells[1]
        li = next((i for i, c in enumerate(cells) if re.match(r'^[1-5]?A$', c)), None)
        if li is None:
            continue
        level = cells[li]
        district = cells[li + 1] if li + 1 < len(cells) else ''
        cs_rows.append(row(name, level_norm(level), district, ''))
changsha = rows_contract(
    "http://wlgd.changsha.gov.cn/fwms/bmcx/202006/t20200623_8509591.html",
    "长沙市文化旅游广电局", cs_rows)

for key, obj in [('chengdu', chengdu), ('wuhan', wuhan), ('xian', xian), ('changsha', changsha)]:
    fn = f'{key}-rows.json'
    json.dump(obj, open(fn, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    print(key, 'rows =', len(obj['rows']))
