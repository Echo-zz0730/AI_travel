import re, html, json, sys

def cell_text(td):
    t = re.sub(r'<[^>]+>', '', td)
    t = html.unescape(t)
    t = re.sub(r'\s+', ' ', t).strip()
    return t

def parse_tables(fn):
    data = open(fn, encoding='utf-8', errors='ignore').read()
    tables = []
    # split into tr blocks
    for tb in re.findall(r'<table[^>]*>(.*?)</table>', data, re.S):
        rows = []
        for tr in re.findall(r'<tr[^>]*>(.*?)</tr>', tb, re.S):
            cells = re.findall(r'<td[^>]*>(.*?)</td>', tr, re.S)
            if not cells:
                cells = re.findall(r'<th[^>]*>(.*?)</th>', tr, re.S)
            row = [cell_text(c) for c in cells]
            rows.append(row)
        if rows:
            tables.append(rows)
    return tables

fn = sys.argv[1]
tables = parse_tables(fn)
print("FILE", fn, "num_tables", len(tables))
for ti, rows in enumerate(tables):
    print(f"--- table {ti} rows={len(rows)} header={rows[0] if rows else ''}")
    for r in rows:
        print(r)
    print()
