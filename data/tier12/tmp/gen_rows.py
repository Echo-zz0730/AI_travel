import re, html, json, os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')

def cell_text(td):
    t = re.sub(r'<[^>]+>', '', td)
    t = html.unescape(t)
    t = re.sub(r'\s+', ' ', t).strip()
    return t

def parse_tables(fn):
    data = open(fn, encoding='utf-8', errors='ignore').read()
    tables = []
    for tb in re.findall(r'<table[^>]*>(.*?)</table>', data, re.S):
        rows = []
        for tr in re.findall(r'<tr[^>]*>(.*?)</tr>', tb, re.S):
            cells = re.findall(r'<td[^>]*>(.*?)</td>', tr, re.S)
            if not cells:
                cells = re.findall(r'<th[^>]*>(.*?)</th>', tr, re.S)
            row = [cell_text(c) for c in cells]
            if row:
                rows.append(row)
        if rows:
            tables.append(rows)
    return tables

def mk(name, level, district, address):
    return {"name": name, "level": level, "district": district, "address": address,
            "phone": "", "summary": "", "url": ""}

def norm_level(l):
    l = (l or '').strip().upper()
    m = {'AAAAA': '5A', 'AAAA': '4A', 'AAA': '3A', 'AA': '2A', 'A': '1A'}
    return m.get(l, l)

results = {}

# ---------- 南京 ----------
rows = parse_tables('nanjing.html')[0]
nanjing = []
for r in rows[1:]:
    if len(r) < 4 or not r[1]:
        continue
    nanjing.append(mk(r[1], norm_level(r[2]), r[4] if len(r) > 4 else '', r[3] if len(r) > 3 else ''))
results['nanjing'] = {
    "__source_url": "https://wlj.nanjing.gov.cn/zwfw/bszlxz/202601/t20260121_5773976.html",
    "__source_name": "南京市文化和旅游局",
    "rows": nanjing
}

# ---------- 无锡 ----------
rows = parse_tables('wuxi.html')[0]
wuxi = []
for r in rows:
    if len(r) < 5 or not r[1] or r[1] in ('景区名称',):
        continue
    wuxi.append(mk(r[1], norm_level(r[4]), r[3], ''))
results['wuxi'] = {
    "__source_url": "https://crtt.wuxi.gov.cn/doc/2026/12/04/4866926.shtml",
    "__source_name": "无锡市文化广电和旅游局",
    "rows": wuxi
}

# ---------- 常州 ----------
tables = parse_tables('changzhou.html')
# find the table with 序号/景区名称
cz_rows = None
for t in tables:
    if t and t[0] and '景区名称' in str(t[0]) and '等级' in str(t[0]):
        cz_rows = t
        break
changzhou = []
for r in cz_rows[1:]:
    if not r or not r[0] or not str(r[0]).strip().isdigit():
        continue
    name = r[1] if len(r) > 1 else ''
    level = norm_level(r[2]) if len(r) > 2 else ''
    district = r[3] if len(r) > 3 else ''
    address = r[4] if len(r) > 4 else ''
    if not name:
        continue
    changzhou.append(mk(name, level, district, address))
# fix combined entries manually
fix = {
    '天目湖景区': ('5A', '溧阳市', '天目湖旅游度假区环湖西路1号'),
    '中国春秋淹城旅游区': ('5A', '武进区', '湖塘镇武宜中路197号'),
    '常州三杰纪念馆': ('3A', '钟楼区', '延陵西路188号'),
}
for c in changzhou:
    if c['name'] in fix:
        lv, d, a = fix[c['name']]
        c['level'] = lv; c['district'] = d; c['address'] = a
results['changzhou'] = {
    "__source_url": "https://wglj.changzhou.gov.cn/html/wgxj/2020/EFABJFDB_1016/81403.html",
    "__source_name": "常州市文化广电和旅游局",
    "rows": changzhou
}

# ---------- 南通 ----------
rows = parse_tables('nantong.html')[0]
nantong = []
for r in rows[1:]:
    if len(r) < 3 or not r[1]:
        continue
    nantong.append(mk(r[1], norm_level(r[3]), r[2], ''))
results['nantong'] = {
    "__source_url": "https://wglj.nantong.gov.cn/ntswgxj/ggxxcx/content/119f1730-bf42-43e3-a61f-3a2e399b454d.html",
    "__source_name": "南通市文化广电和旅游局",
    "rows": nantong
}

# ---------- 徐州 ----------
tables = parse_tables('xuzhou.html')
xz_rows = None
for t in tables:
    if t and t[0] and '景区名称' in str(t[0]) and '景区等级' in str(t[0]):
        xz_rows = t
        break
xuzhou = []
cur_level = ''
for r in xz_rows[1:]:
    if not r or not r[0] or not str(r[0]).strip().isdigit():
        continue
    if len(r) >= 5:
        # [序号, 等级, 分类, 名称, 承载量]
        cur_level = norm_level(r[1])
        name = r[3]
    else:
        # [序号, 分类, 名称, 承载量]  (等级单元格被合并)
        name = r[2]
    if not name:
        continue
    if '糖果乐园' in name or '欢乐世界' in name:
        continue
    xuzhou.append(mk(name, cur_level, '', ''))
results['xuzhou'] = {
    "__source_url": "https://wglj.xz.gov.cn/govxxgk/01405267wlj/2020-05-03/6b806b54-24ca-40ae-a9a1-da0b2a1bdf7e.html",
    "__source_name": "徐州市文化广电和旅游局",
    "rows": xuzhou
}

# ---------- 苏州（官方页面为图片，数据来自该页面文本解析） ----------
suzhou_rows = [
    # 5A
    ("苏州市拙政园", "5A", "", "苏州市东北街178号"),
    ("苏州市留园", "5A", "", "苏州市留园路338号"),
    ("苏州市虎丘山风景名胜区", "5A", "", "虎丘山门内8号"),
    ("周庄古镇景区", "5A", "昆山", "昆山市周庄镇全福路121号"),
    ("同里古镇景区", "5A", "吴江", "吴江市同里镇中川南路1号"),
    ("苏州市金鸡湖景区", "5A", "工业园区", "园区钟园路747号金鸡湖景区东游客中心"),
    ("苏州吴中太湖旅游区（东山·穹窿山·旺山）", "5A", "吴中", "吴中区（东山景区/穹窿山/旺山景区）"),
    ("苏州沙家浜·虞山尚湖旅游区", "5A", "常熟", "常熟市（沙家浜镇/尚湖环湖南路）"),
    # 4A
    ("苏州市狮子林", "4A", "", "苏州市园林路23号"),
    ("苏州市网师园", "4A", "", "苏州市阔家头巷11号"),
    ("上方山国家森林公园", "4A", "", "苏州市高新区吴越路47号"),
    ("苏州天平山景区", "4A", "", "苏州市吴中区木渎镇天平山景区"),
    ("苏州盘门景区", "4A", "姑苏", "苏州市东大街49号"),
    ("苏州市七里山塘景区", "4A", "姑苏", "前小邾弄26-2"),
    ("苏州市平江历史街区", "4A", "姑苏", "苏州市平江区大儒巷40号"),
    ("苏州市寒山寺", "4A", "", "苏州市寒山寺弄24号"),
    ("苏州乐园森林世界", "4A", "高新区", "苏州市高新区浒关经开区象山路99号"),
    ("苏州白马涧生态园", "4A", "高新区", "苏州高新区华山路西南侧"),
    ("苏州市太湖湿地公园", "4A", "高新区", "苏州高新区镇湖绣品街1号"),
    ("苏州镇湖刺绣艺术馆", "4A", "高新区", "苏州高新区镇湖街道绣馆街1号"),
    ("苏州甪直古镇游览区", "4A", "吴中", "苏州市吴中区甪直镇晓市路21号"),
    ("苏州木渎古镇", "4A", "吴中", "苏州木渎镇山塘街188号"),
    ("苏州西山景区", "4A", "吴中", "太湖国家旅游度假区金庭镇大桥路23号"),
    ("苏州光福景区", "4A", "吴中", "苏州市吴中区光福镇香雪村司徒庙西侧游客中心"),
    ("天池山·花山景区", "4A", "吴中", "藏书镇412乡道旁天池山"),
    ("苏州御窑金砖博物馆", "4A", "相城", "苏州市相城区阳澄湖西路95号"),
    ("苏州吴江区静思园", "4A", "吴江", "苏州吴江市松陵镇云梨路919号"),
    ("吴江震泽古镇景区", "4A", "吴江", "吴江区震泽镇宝塔街"),
    ("苏州湾黄金湖岸旅游区", "4A", "吴江", "吴江区体育路东太湖生态园"),
    ("黎里古镇", "4A", "吴江", "吴江区黎里古镇梅兰路西侧"),
    ("吴江运河文化旅游区", "4A", "吴江", "平望镇西新街8号"),
    ("常熟方塔古迹名胜区", "4A", "常熟", "苏州市常熟市方塔园"),
    ("常熟市梅李聚沙园", "4A", "常熟", "常熟梅李镇梅东路28号"),
    ("张家港永联景区", "4A", "张家港", "张家港市南丰镇永联村"),
    ("张家港市香山景区", "4A", "张家港", "张家港市香山风景区"),
    ("张家港暨阳湖生态旅游区", "4A", "张家港", "张家港市港城大道与南二环交界处"),
    ("太仓市玫瑰庄园", "4A", "太仓", "太仓市岳王新港公路现代农业园区"),
    ("太仓市沙溪古镇景区", "4A", "太仓", "太仓市沙溪镇"),
    ("苏州昆山市千灯古镇游览区", "4A", "昆山", "昆山市千灯镇尚书路1号"),
    ("苏州昆山市亭林园", "4A", "昆山", "昆山市马鞍山东路1号"),
    ("苏州昆山市锦溪古镇", "4A", "昆山", "昆山市锦溪镇邵甸港路18号"),
    # 3A
    ("苏州荷塘月色湿地公园", "3A", "相城", "苏州相城区黄桥街道太阳路"),
    ("苏州中国花卉植物园", "3A", "相城", "苏州相城区太阳路"),
    ("苏州相城盛泽湖月季园", "3A", "相城", "苏州市相城区太平街道盛泽荡路3号"),
    ("苏州孙武—文徵明纪念园", "3A", "相城", "相城区文灵路1号"),
    ("相城区吴门望亭运河公园景区", "3A", "相城", "苏州市相城区望亭镇马驿路紫薇花园东侧约80米"),
    ("相城区春申西塘景区", "3A", "相城", "苏州市相城区黄埭镇"),
    ("苏州青少年科技馆", "3A", "吴江", "吴江市松陵镇中山南路体育路口"),
    ("吴江江村景区", "3A", "吴江", "七都镇庙震路与江村路交叉口江村景区游客中心"),
    ("常熟古里红豆山庄", "3A", "常熟市", "常熟市古里镇红杨路和金桂路交汇处西200米"),
    ("苏州市铁琴铜剑楼历史文化街区", "3A", "常熟市", "古里镇铜剑北街1号"),
    ("张家港市凤凰山风景区", "3A", "张家港", "张家港市凤凰镇恬庄北街停车场"),
    ("苏州张家港市东渡苑景区", "3A", "张家港", "张家港市塘桥镇东渡苑"),
    ("沙洲优黄文化园", "3A", "张家港", "张家港市后塍街道"),
    ("苏州太仓市太仓公园（弇山园）", "3A", "太仓", "太仓市城厢镇县府西街40号"),
    ("苏州太仓市南园公园", "3A", "太仓", "太仓市城厢镇南园东路7号"),
    ("昆山市城市生态森林公园", "3A", "昆山", "昆山市虹棋路1088号"),
    ("昆山巴城阳澄湖景区", "3A", "昆山", "昆山市巴城镇巴解路大禹路交叉口"),
    ("昆山周庄生命奥秘博物馆", "3A", "昆山", "昆山市周庄镇大桥路82号"),
    ("苏州无界美罗小奢中心——望齐苑", "3A", "姑苏区", "姑苏区北园路19号"),
]
suzhou = [mk(n, l, d, a) for n, l, d, a in suzhou_rows]
results['suzhou'] = {
    "__source_url": "https://www.wglj.suzhou.gov.cn/szwhgdhlyj/Ajqq/201906/99dec2b1272140f28cd24b351b494fb7.shtml",
    "__source_name": "苏州市文化广电和旅游局",
    "rows": suzhou
}

for key, obj in results.items():
    fn = os.path.join(OUT, f"{key}-rows.json")
    with open(fn, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)
    print(key, len(obj['rows']))
