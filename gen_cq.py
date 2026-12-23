import re, json

html = open('cq.html', encoding='utf-8').read()
m = re.search(r'<table[^>]*>(.*?)</table>', html, re.S)
t = m.group(1)
rows = re.findall(r'<tr[^>]*>(.*?)</tr>', t, re.S)

def clean(s):
    s = re.sub(r'<[^>]+>', '', s)
    s = s.replace('&nbsp;', ' ').replace('\u3000', ' ')
    return re.sub(r'\s+', ' ', s).strip()

SUFFIX = r'(?:股份有限公司|有限责任公司|集团有限公司|有限公司|集团公司|股份公司|有限责任公司|旅游公司|开发公司|文旅公司|发展有限公司|管理公司|研究院|管理局|管理处|委员会|管委会|人民政府|村民委员会|村委会|股份经济联合社|供销合作社|联合社|合作社|协会|学院|学校|事务中心|管理办公室|管理所|公园管理处|园林绿化管理处|公园管理所|中心|博物馆|纪念馆|陈列馆)'
MGMT_RE = re.compile(r'[\u4e00-\u9fa5]{0,18}(?:' + SUFFIX + r')\s*$')
ADDR_HINT = re.compile(r'[路号镇乡村街道道区县组社巷]')
PAREN_ADDR = re.compile(r'[（(]([^（）()]*(?:区|县|镇|乡|村|路|道|号|组|社)[^（）()]*)[）)]')

def extract_address(cell):
    text = clean(cell.replace('<br/>', '\n').replace('<br />', '\n'))
    if '\n' in text:
        first = text.split('\n')[0].strip()
        return first
    # no br
    # parenthesized address?
    m = PAREN_ADDR.search(text)
    if m:
        return m.group(1).strip()
    # remove trailing management unit
    t2 = MGMT_RE.sub('', text)
    t2 = t2.strip().rstrip('；;，,、 ')
    # if nothing left but original had content, maybe whole was mgmt
    if not t2:
        return ''
    # if t2 looks like pure mgmt (no address hint), return ''
    if not ADDR_HINT.search(t2):
        return ''
    return t2

out_rows = []
for r in rows[1:]:
    tds = re.findall(r'<td[^>]*>(.*?)</td>', r, re.S)
    if len(tds) < 10:
        continue
    name = clean(tds[1])
    district = clean(tds[2])
    level = clean(tds[3])
    level = re.sub(r'<[^>]+>', '', level).strip()
    addr = extract_address(tds[9])
    phone = clean(tds[10])
    out_rows.append({
        "name": name, "level": level, "district": district,
        "address": addr, "phone": phone, "summary": "", "url": ""
    })

data = {
  "__source_url": "https://whlyw.cq.gov.cn/zjwl/yzq/ajlyjqmd",
  "__source_name": "重庆市文化和旅游发展委员会",
  "rows": out_rows
}
with open('chongqing-rows.json', 'w', encoding='utf-8') as f:
    json.dump(data, f, ensure_ascii=False, indent=2)
print('total rows', len(out_rows))
from collections import Counter
print(Counter(x['level'] for x in out_rows))
# sample address issues
for x in out_rows[:15]:
    print(x['level'], x['name'], '|', x['district'], '|', x['address'][:40])
