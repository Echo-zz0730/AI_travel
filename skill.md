---
name: ai-travel-backend-upgrade
description: 把「AI伴游」微信小程序从“本机Node演示版”升级为“带SQLite数据库、智谱GLM稳定接入、离线知识库扩充、PPT全功能落地”的可交付版本，并融合Gitee北京景点数据挖掘成果。当用户要求完善项目、加数据库、稳定大模型、实现PPT中提到的功能、或导入外部景点数据时使用。
whenToUse: 用户提到“AI伴游”“完善小程序”“加数据库”“智谱稳定”“离线知识库”“北京景点数据”“PPT功能实现”“代码优化适配”等关键词时触发。
---

# AI伴游 · 小程序完善与代码适配 Skill

## 0. 任务总览

当前项目状态（来自 PPT 与 docx 报告）：
- 两个子系统：小程序客户端（6 页面 + `core/` 纯函数）与**本机 Node 中转**（8787 端口，6 个 JSON 接口）。
- 对话能力：智谱 GLM-4-flash 为主，本地规则引擎为兜底；30 秒超时 + 8 秒守卫，`finish()` 单一结算点。
- 行程规划：确定性纯函数 `planTrip`，预算五段（24/30/20/16/10），内置 3 城 48 处点位。
- 离线翻译：四级匹配（短语 → 句式 → 词典 → 未收录提示），42 条短语 + 87 条词典。
- 紧急求助：长按 1.5 秒 + 5 秒倒计时，短信拼装，静默模式。
- 数据：D1–D4 在微信本地存储，D5–D6 随包离线数据。

本次升级的**四个硬目标**：
1. **加数据库**：把用户数据、对话记忆、行程历史、求助记录从“纯本地存储”升级为“本地 + 服务端 SQLite 可选同步”，同时保留断网可用。
2. **智谱稳定**：重试、限流退避、模型降级链、超时与 `finish()` 统一结算，接口失败自动回落本地规则。
3. **PPT 功能完善**：双引擎降级、确定性行程、四级翻译、紧急求助、引擎透明标注全部达到“可演示、可复现”状态。
4. **融合 Gitee 北京景点挖掘数据**：把 `https://gitee.com/echo_zz1207/machine_learning` 的实体归一、主题归类、游玩特色标签转为小程序可用的 JSON 离线知识库，扩充行程规划的城市覆盖与标签体系。

---

## 1. 技术约束（先读，再动手）

- **语言栈不变**：小程序端原生 JS + WXML + WXSS；后端 Node.js（Express 或原生 http 均可），不引入 Java/Python 运行时。
- **不破坏现有 JSON 契约**：`/api/chat`、`/api/trip/plan`、`/api/translate`、`/api/sos`、`/api/health`、`/api/weather` 的路径与返回结构尽量保持不变；只能**新增字段**，不能删除已有字段[reference:2]。
- **数据库用 SQLite（better-sqlite3）**：单文件、零配置、适合万级数据与低并发，非常适合项目与演示演示[reference:3]。不建议引入 MongoDB/MySQL 服务器。
- **密钥安全**：智谱 API Key 只能存在于 Node 进程环境变量或内存中，前端代码、`wx.request` 参数、JSON 返回体中**不得出现 Key**。
- **本地规则永远可用**：任何数据库或模型故障，都必须回落到 `core/` 纯函数 + 离线数据，保证四条主链路（对话/行程/翻译/求助）不白屏。
- **不删除 Gitee 仓库的 Python 代码**：它作为“数据生产管道”保留；小程序端只消费它产出的 JSON/SQLite 数据文件。

---

## 2. 分阶段任务

### 阶段 A：数据库层（SQLite）设计与接入

**目标**：在 Node 服务端增加 SQLite，作为“用户数据可选同步 + 对话/行程/求助日志 + 离线知识库的构建源”。

**A1. 建库建表**
在 `server/` 下新增 `db.js`，使用 `better-sqlite3`，开启 WAL 模式。至少建立以下表：

| 表 | 用途 | 关键字段 |
|---|---|---|
| `users` | 轻量用户标识（仅 device_id / openid 哈希，不存明文身份） | `id`, `device_id`, `created_at` |
| `chat_messages` | 对话记录（用于事实记忆同步与“最近50条”回放） | `id`, `device_id`, `role`, `content`, `engine`, `latency_ms`, `created_at` |
| `fact_memory` | 抽取出的事实（目的地/天数/预算/同行人/偏好） | `device_id`, `key`, `value`, `updated_at` |
| `trip_plans` | 生成的行程 JSON 快照 | `id`, `device_id`, `city`, `days`, `budget`, `plan_json`, `created_at` |
| `sos_records` | 求助记录（场景/定位/短信全文） | `id`, `device_id`, `scene`, `lat`, `lng`, `accuracy`, `sms_text`, `created_at` |
| `poi_knowledge` | 离线知识库的 SQLite 镜像（来自 Gitee 数据） | `entity_id`, `canonical_name`, `city`, `theme`, `tags_json`, `summary`, `lat`, `lng` |

**A2. 数据库访问层**
- 所有 SQL 集中在 `server/db.js`，路由层只调用封装函数，不写裸 SQL。
- 增加 `GET /api/health` 返回 `db: "ok"` 与 `model: "available/unavailable"`，便于演示自检。
- 小程序端保留 `utils/storage.js` 作为本地优先存储；服务端数据库作为**可选同步**——`device_id` 匿名，不强制登录。断网时只写本地，联网后可通过一个 `POST /api/sync` 批量补传（可选实现，不阻塞主链路）。

**A3. 数据迁移脚本**
- 写一个 `scripts/import-gitee-data.js`，把 Gitee 仓库的 `dataset_selected.csv` / `travel_dataset.db` 转成 `poi_knowledge` 表和 `core/data/offline-poi.json`，供小程序随包分发或服务端查询。

**验收**：Node 启动后自动建表；`/api/health` 返回数据库正常；小程序断网时仍能读写本地存储；联网后对话/行程记录能写入 SQLite。


### 阶段 B：智谱 GLM 稳定接入

**目标**：把“偶尔能调通”变成“演示时稳定可用，失败也能优雅降级”。

**B1. 模型编码与降级链更新**
根据当前智谱免费模型状态，将降级链调整为：
`glm-4-flash-250414` → `glm-4.7-flash`（或 `glm-4-flashx-250414`）→ `glm-4-air` → 本地规则。
注意：`glm-4.5-flash` 已下线，不要继续把它放在链中作为硬依赖[reference:6][reference:7]。

**B2. 重试与限流退避**
- 对可重试错误（超时、429、5xx）采用指数退避：`1s → 2s → 4s`，最多重试 2 次[reference:8]。
- 遇到 `1305 / overloaded_error`（模型过载）时，**只冷却当前模型**，不要停整个账号，直接切下一个模型。
- 保留并加固 PPT 中的**单一结算点**：所有路径必须经过 `finish()`，`settled` 标志保证只结算一次；业务超时 30 秒，守卫计时器 38 秒。

**B3. 前端感知与标注**
- 回复气泡下方继续显示引擎名与耗时：`glm-4-flash-250414 2840ms` 或 `离线规则 12ms`。
- 如果触发重试或降级，在 `note` 字段中返回“已切换模型”或“已回落本地规则”，但不打断用户。

**B4. 可观测性**
- `GET /api/health` 返回当前可用模型列表、最近一次模型错误、数据库状态。
- 可选：在 Node 控制台打印每次请求的 `model`、`latency`、`retry_count`，演示时可展示。

**验收**：拔掉网线/停掉模型 Key，30 秒内自动回落本地规则；恢复后下一次请求自动回到模型路径；`finish()` 不会被重复触发。


### 阶段 C：Gitee 北京景点数据融合

**目标**：把 `machine_learning` 仓库的挖掘成果变成小程序可用的结构化景点知识。

**C1. 数据理解（先读仓库 README）**
Gitee 仓库的核心产出：
- 实体归一：399 个实体，337 个可用于建模；覆盖“博物展馆 / 自然山水 / 休闲游乐 / 历史古迹”四类主题[reference:10][reference:11]。
- 游玩特色：14 个多标签（赏花、红叶、登山等）[reference:12]。
- 最终数据集 `dataset_selected.csv` 含 `text / theme / split / fold` 等字段[reference:13]。

**C2. 生成小程序离线知识库 JSON**
在 Gitee 仓库或本项目中新增一个转换脚本（Python 或 Node 均可），输出 `core/data/offline-poi.json`，每条记录至少包含：

```json
{
  "entity_id": "canonical_id",
  "canonical_name": "标准景点名",
  "city": "北京",
  "theme": "历史古迹 | 自然山水 | 博物展馆 | 休闲游乐",
  "tags": ["赏花", "登山"],
  "summary": "官网简介（清洗后）",
  "lat": 39.9,
  "lng": 116.4,
  "source_url": "溯源URL"
}