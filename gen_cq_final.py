import re, json

html = open('cq.html', encoding='utf-8').read()
m = re.search(r'<table[^>]*>(.*?)</table>', html, re.S)
t = m.group(1)
rows = re.findall(r'<tr[^>]*>(.*?)</tr>', t, re.S)

def clean(s):
    s = re.sub(r'<[^>]+>', '', s)
    s = s.replace('&nbsp;', ' ').replace('\u3000', ' ')
    return re.sub(r'\s+', ' ', s).strip()

MGMT_END = re.compile(r'[\u4e00-\u9fa5（）()、]{0,25}(?:股份有限公司|有限责任公司|集团有限公司|有限责任公司|发展有限公司|有限公司|集团公司|股份公司|旅游公司|开发公司|文旅公司|管理公司|公司|研究院|管理局|管理处|委员会|管委会|人民政府|村民委员会|村委会|股份经济联合社|经济合作联合社|供销合作社|联合社|合作社|协会|学院|学校|博物馆|纪念馆|陈列馆|管理所|办公室|事务中心|管理中心|保护中心|开发建设管委会|宾馆|酒店|饭店|度假村|山庄)\s*$')
ADDR_HINT = re.compile(r'[路号镇乡村街道道区县组社巷街大道]')
PAREN_ADDR = re.compile(r'[（(]([^（）()]*(?:区|县|镇|乡|村|路|道|号|组|社)[^（）()]*)[）)]')
ADDR_TAG = re.compile(r'地址[:：]\s*([\u4e00-\u9fa5A-Za-z0-9\s（）()、号组社镇乡村街道区县路道巷街]+)')

EXTRA_CLEAN = [
 '重庆红岩革命历史文化中心',
 '巴南区南温泉旅游发展服务中心',
 '重庆市大足区棠香街道和平村股份经济合作联合社',
 '重庆市开州区仙女洞旅游服务中心',
 '重庆市大渡口区南海温泉中心',
 '重庆万盛科技馆',
 '重庆市鳄鱼中心',
 '重庆东鸿城市运营管理有限责任公司',
 '四川成都铁路国际商旅集团有限公司重庆南山宾馆',
]

def extract_address(cell):
    text = clean(cell.replace('<br/>', ' ').replace('<br />', ' '))
    m = PAREN_ADDR.search(text)
    if m:
        return m.group(1).strip()
    text = re.sub(r'[；;，,]', ' ', text)
    for e in EXTRA_CLEAN:
        text = text.replace(e, ' ')
    prev = None
    while prev != text:
        prev = text
        text = MGMT_END.sub(' ', text)
    text = re.sub(r'[\s、]+', ' ', text).strip().strip('、，,；; ')

    # 显式“地址：”标签
    m2 = ADDR_TAG.search(text)
    if m2:
        return m2.group(1).strip().strip('、，,；; ')
    # “属地管理”类无干净地址
    if '属地管理' in text:
        return ''
    # 保留含地址提示的片段（排除末尾为管理单位的片段）
    segs = [s for s in re.split(r'\s+', text) if s]
    addr_segs = [s for s in segs if ADDR_HINT.search(s) and not MGMT_END.search(s)]
    if addr_segs:
        return ' '.join(addr_segs).strip('、，,；; ')
    if not ADDR_HINT.search(text):
        return ''
    return text

out_rows = []
for r in rows[1:]:
    tds = re.findall(r'<td[^>]*>(.*?)</td>', r, re.S)
    if len(tds) < 10:
        continue
    name = clean(tds[1])
    district = clean(tds[2])
    level = re.sub(r'<[^>]+>', '', tds[3]).strip()
    addr = extract_address(tds[9])
    phone = clean(tds[10])
    out_rows.append({"name": name, "level": level, "district": district,
                     "address": addr, "phone": phone, "summary": "", "url": ""})

dirty = [x for x in out_rows if re.search(r'(公司|集团|研究院|管理局|管理处|委员会|管委会|人民政府|村委会|合作社|协会|联合社|宾馆|酒店)', x['address'])]
print('total', len(out_rows), 'dirty', len(dirty))
for x in dirty:
    print('DIRTY', x['level'], x['name'], '=>', x['address'])
empty = [x for x in out_rows if not x['address']]
print('empty', len(empty))

data = {"__source_url": "https://whlyw.cq.gov.cn/zjwl/yzq/ajlyjqmd",
        "__source_name": "重庆市文化和旅游发展委员会",
        "rows": out_rows}
with open('chongqing-rows.json', 'w', encoding='utf-8') as f:
    json.dump(data, f, ensure_ascii=False, indent=2)
print('written chongqing-rows.json')
