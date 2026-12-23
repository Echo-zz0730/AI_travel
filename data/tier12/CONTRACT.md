# tier12 子代理数据抓取契约

本文件是并行子代理为「AI 伴游小程序」抓取城市官方旅游数据的统一规范。

## 目标

为 `data/tier12/cities.json` 中 `poi_status=needed` 的城市，抓取官方 A 级景区名录 + 非遗/招牌美食，产出两个文件，放在 `D:/project/default-workspace/data/tier12/` 下：

1. `<city-key>-rows.json` — 景点（城市 key 见 cities.json 的 `key` 字段，如上海是 `shanghai`）
2. `<city-key>-foods.json` — 美食

## 景点 rows.json 契约

```json
{
  "__source_url": "官方名录页 URL（文旅厅/文旅局公开页面）",
  "__source_name": "XX省/市文化和旅游厅（局）",
  "rows": [
    { "name": "景区名称", "level": "5A", "district": "区县名", "address": "地址", "phone": "", "summary": "", "url": "" }
  ]
}
```

- `level` 只保留来源里写明的 A 级（5A/4A/3A/2A/1A），没有就留 `""`，不猜。
- `district`/`address`/`phone` 只保留来源里写明的值，没有就留 `""`。
- `summary` 和 `url` 默认留 `""`（build 脚本会自动生成简介）。
- **只收录能核对到官方链接的条目**，不把记忆中的景点标成「官方全量」。

## 美食 foods.json 契约

```json
[
  { "name": "菜名/小吃名", "category": "招牌菜|小吃|非遗食品", "summary": "不超过120字，用自己的话写", "area": "区域", "source_url": "来源链接", "source_name": "来源机构" }
]
```

- 每城**至少 8 条**，最多 15 条。
- `category` 三选一：招牌菜 / 小吃 / 非遗食品。
- `summary` 用自己的话，≤120 字，不带参考价。
- `source_url` 必须是政府/文旅/非遗官方公开页（如 whlyj.sh.gov.cn、非遗名录公示页），不能是小程序/小红书/自媒体正文。

## 抓取原则（硬性）

- 景点以**文化和旅游部门公开的 A 级景区名录**为准，优先：文旅部或省级文旅厅汇总名录 > 各市文旅局页面/附件（HTML/XLSX/PDF）。
- **不登录、不抓小红书正文、不搬整本旅游书**。
- 某市页面打不开或不是名录时，**跳过该城**（不要编造），在返回结果里说明原因，我会写入 `docs/evidence/tier12-gaps.json`。

## 输出方式

把每城生成的两个 JSON 文件直接写到 `D:/project/default-workspace/data/tier12/` 目录，文件名严格用 `<key>-rows.json` 和 `<key>-foods.json`（key 用拼音，如 guangzhou、shenzhen）。完成后在返回里报告：每城景点条数、美食条数、来源 URL、以及哪些城打不开/无名录。

## 城市 key 对照（本轮负责的）

（由派发指令单独给出）
