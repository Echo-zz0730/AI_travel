import re, json

html = open('tj.html', encoding='utf-8').read()
m = re.search(r'<table[^>]*>(.*?)</table>', html, re.S)
t = m.group(1)
rows = re.findall(r'<tr[^>]*>(.*?)</tr>', t, re.S)

def clean(s):
    s = re.sub(r'<[^>]+>', '', s)
    s = s.replace('&nbsp;', ' ').replace('\u3000', ' ')
    return re.sub(r'\s+', ' ', s).strip()

DISTRICTS = ['滨海新区','和平区','河东区','河西区','南开区','河北区','红桥区','东丽区','西青区','津南区','北辰区','武清区','宝坻区','静海区','宁河区','蓟州区']

def get_district(addr):
    for d in DISTRICTS:
        if d in addr:
            return d
    return ''

out_rows = []
for r in rows[1:]:
    tds = re.findall(r'<td[^>]*>(.*?)</td>', r, re.S)
    if len(tds) < 5:
        continue
    level = clean(tds[1])
    name = clean(tds[2])
    addr = clean(tds[3])
    phone = clean(tds[4])
    district = get_district(addr)
    out_rows.append({"name": name, "level": level, "district": district,
                     "address": addr, "phone": phone, "summary": "", "url": ""})

from collections import Counter
print('total', len(out_rows))
print(Counter(x['level'] for x in out_rows))
# check any empty district
empty_d = [x for x in out_rows if not x['district']]
print('empty district', len(empty_d))
for x in empty_d:
    print(x['level'], x['name'], '|', x['address'])

data = {"__source_url": "https://whly.tj.gov.cn/tjswlzxw/sy1/ykxz/qyml/202312/t20231208_6476542.html",
        "__source_name": "天津市文化和旅游局",
        "rows": out_rows}
with open('tianjin-rows.json', 'w', encoding='utf-8') as f:
    json.dump(data, f, ensure_ascii=False, indent=2)
print('written tianjin-rows.json')
