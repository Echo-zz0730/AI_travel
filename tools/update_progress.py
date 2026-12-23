# -*- coding: utf-8 -*-
"""生成进度表副本：把项目成员C负责的四项任务移到“已完成”"""
import openpyxl, shutil, os

src = r"D:\QQ\项目任务进度表.xlsx"
dst = os.path.join("docs", "项目任务进度表-项目成员C更新.xlsx")
shutil.copyfile(src, dst)
wb = openpyxl.load_workbook(dst)
ws = wb["Sheet1"]

# B=未启动 C=进行中 D=已完成
moves = [22, 26, 32, 38]
for row in moves:
    ws.cell(row=row, column=2).value = None
    ws.cell(row=row, column=3).value = None
    ws.cell(row=row, column=4).value = "Y"

wb.save(dst)
print("saved", dst)
for row in moves:
    print(row, ws.cell(row=row, column=5).value, "-> 已完成")
