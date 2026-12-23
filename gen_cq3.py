import re, json

html = open('cq.html', encoding='utf-8').read()
m = re.search(r'<table[^>]*>(.*?)</table>', html, re.S)
t = m.group(1)
rows = re.findall(r'<tr[^>]*>(.*?)</tr>', t, re.S)

def clean(s):
    s = re.sub(r'<[^>]+>', '', s)
    s = s.replace('&nbsp;', ' ').replace('\u3000', ' ')
    return re.sub(r'\s+', ' ', s).strip()

MGMT_TOKENS = ['股份有限公司','有限责任公司','集团有限公司','有限责任公司','发展有限公司','有限公司','集团公司','股份公司','旅游公司','开发公司','文旅公司','管理公司','公司','研究院','管理局','管理处','委员会','管委会','人民政府','村民委员会','村委会','股份经济联合社','经济合作联合社','联合社','供销合作社','合作社','协会','学院','学校','博物馆','纪念馆','陈列馆','管理所','办公室','事务中心','管理中心','保护中心','园林绿化管理处','公园管理处','公园管理所']
MGMT = re.compile(r'[\u4e00-\u9fa5]{0,20}(?:' + '|'.join(MGMT_TOKENS) + r')')
ADDR_HINT = re.compile(r'[路号镇乡村街道道区县组社巷街大道]')
PAREN_ADDR = re.compile(r'[（(]([^（）()]*(?:区|县|镇|乡|村|路|道|号|组|社)[^（）()]*)[）)]')

# 显式清理名单：源中与管理单位同名/粘连的残留
EXTRA_CLEAN = [
 '重庆红岩革命历史文化中心',
 '巴南区南温泉旅游发展服务中心',
 '重庆市大足区棠香街道和平村股份经济合作联合社',
 '重庆市开州区仙女洞旅游服务中心',
 '重庆市大渡口区南海温泉中心',
 '重庆万盛科技馆',
 '重庆市鳄鱼中心',
 '重庆东鸿城市运营管理有限责任公司',
]

def extract_address(cell):
    text = clean(cell.replace('<br/>', '\n').replace('<br />', '\n'))
    m = PAREN_ADDR.search(text)
    if m:
        return m.group(1).strip()
    text = text.replace('\n', ' ')
    text = re.sub(r'[；;，,]', ' ', text)
    for e in EXTRA_CLEAN:
        text = text.replace(e, ' ')
    text = MGMT.sub(' ', text)
    text = re.sub(r'[\u4e00-\u9fa5]{0,10}[（(][^（）()]{0,8}[）)]\s*$', '', text)
    text = re.sub(r'[\s、]+', ' ', text).strip()
    text = text.strip('、，,；; ')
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

dirty = [x for x in out_rows if re.search(r'(公司|集团|研究院|管理局|管理处|委员会|管委会|博物馆|纪念馆|陈列馆|人民政府|村委会|合作社|协会|联合社)', x['address'])]
print('total', len(out_rows), 'dirty', len(dirty))
for x in dirty:
    print(x['level'], x['name'], '=>', x['address'])
empty = [x for x in out_rows if not x['address']]
print('empty addr', len(empty))
for x in empty:
    print(x['level'], x['name'], '|', x['district'])
