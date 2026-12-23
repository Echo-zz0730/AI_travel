#!/usr/bin/env python3
"""把贵阳贵安 A 级旅游景区官方 XLSX 快照转成可复核的 JSON 行记录。
来源：贵阳市文化和旅游局《贵阳贵安A级旅游景区名录（2026年7月）》。
运行：python scripts/extract-guiyang-xlsx.py
依赖：openpyxl（仅数据整理时使用，不进入小程序/Node 运行链路）
"""
from __future__ import annotations
import json
import re
from pathlib import Path
from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'data' / 'tier2' / 'raw' / 'guiyang-list.xlsx'
OUT = ROOT / 'data' / 'tier2' / 'guiyang-official-rows.json'


def clean(value):
    if value is None:
        return ''
    return re.sub(r'\s+', ' ', str(value)).strip()


def main():
    wb = load_workbook(SRC, read_only=True, data_only=True)
    ws = wb.active
    rows = list(ws.iter_rows(values_only=True))
    assert rows and '旅游景区名称' in ' '.join(str(x or '') for x in rows[1]), '未知 xlsx 结构'
    out = []
    for row in rows[3:]:
        if not row or not row[2]:
            continue
        out.append({
            'official_seq': int(row[0]) if row[0] is not None else None,
            'district_raw': clean(row[1]),
            'official_name': clean(row[2]),
            'level_raw': clean(row[3]),
            'manager': clean(row[4]),
            'office_phone': clean(row[5]),
            'fax': clean(row[6]),
            'phone': clean(row[7]),
            'address': clean(row[8]),
            'summary_raw': clean(row[9]),
            'daily_capacity_wan': row[10],
            'instant_capacity_wan': row[11],
        })
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'extracted {len(out)} rows -> {OUT.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
