# AI伴游 · 你的专属旅行搭子（v1.1.0 · CloudBase Agent 主 AI / 多城市扩展）

AI伴游是一个**断网也能演示、联网可增强**的旅行助手小程序，基于前期的需求分析完成。v1.1.0 已完成阶段 A / B / C：SQLite 可选同步、大模型稳定接入、Gitee 北京景点知识库融合；并收集了厦门、济南、贵阳、太原四个二线城市的官方旅游数据，知识库从 337 条扩充到 **520 条**。**当前 /api/chat 主 AI 为腾讯云开发 CloudBase Agent（HTTP 云函数，AG-UI / SSE），带三套预设人格 + 自定义人格的服务端 System Prompt；请求失败自动回落本地规则。上一版 DeepSeek / GLM 网关仅保留为历史代码，不再是默认对话入口。**

## 本次升级一览

| 阶段 | 交付 | 关键点 |
| --- | --- | --- |
| A · SQLite 数据层 | `server/db.js`、`/api/sync`、`server/data/travel.db` | WAL；6 张核心表；`device_id` 只存加盐 SHA-256；断网先写本机、联网批量补传；数据库故障不影响本地规则 |
| B · 大模型稳定接入 | `server/ai.js`、`/api/health` | 现为可选 GLM 备用链；保留 1s→2s 退避、最多重试 2 次、1305 只冷却当前模型、业务 30s / 守卫 38s / `finish()` 单次结算 |
| C · Gitee 北京景点融合 | `scripts/import-gitee-data.js`、`share/data/offline-poi.json` | 337 个实体、4 类主题、14 个游玩特色标签、317 条通过校验的坐标、全部可溯源；接入北京行程规划与偏好排序 |
| 二线城市扩展 | `scripts/build-tier2-data.js`、`scripts/import-tier2-data.js`、`data/tier2/` | 厦门 20 / 济南 83 / 贵阳 47 / 太原 33，共新增 183 条官方来源 POI；SQLite `poi_knowledge` 共 520 条，行程覆盖 8 城 |
| **CloudBase Agent 主 AI + 服务端人格** | `server/cloudbase-gateway.js`、`server/persona-prompts.js`、`server/chat-contract.js` | 腾讯云开发 Agent「travel」经 HTTP 云函数 + AG-UI/SSE 调用；CloudBase → 本地规则；小旅/阿游/老周 + 自定义人格由服务端 System Prompt 驱动，前端只传 `personaId` + 白名单自定义字段 |
| 上一版 DeepSeek / GLM 网关（历史） | `server/ai-gateway.js`、`server/ai.js` | 仅供历史单元测试参考，当前 `/api/chat` 不再把 DeepSeek 或 GLM 当主路径；原密钥已从本项目清出 |

## 30 秒跑起来

需要 **Node.js 20+**（`better-sqlite3` 12 的原生绑定要求）。前端仍是原生 JS + WXML + WXSS，无构建步骤。

```powershell
cd D:\project\default-workspace
npm install                 # 首次运行；安装 better-sqlite3，package-lock 已锁版本
npm start                   # 等价于 node server/server.js
```

浏览器打开 http://127.0.0.1:8787 ，即可看到 H5 演示版（手机壳形态，五个 Tab 全可交互）。Windows 也可以双击 `start.bat`：脚本会寻找 Node、按需执行 `npm install`，再启动服务。

首次启动会自动创建 `server/data/travel.db`（WAL）和全部表，并把 `share/data/offline-poi.json` 的 **520 条**离线知识（北京 337 + 厦门 20 + 济南 83 + 贵阳 47 + 太原 33）自动装入 `poi_knowledge` 表。**没有任何模型 Key 也能完整演示**：对话、行程、翻译、求助都会回落到本地纯函数与离线数据。

### 微信开发者工具导入

- 可直接导入项目根目录 `D:\project\default-workspace`：根目录 `project.config.json` 已配置 `"miniprogramRoot": "miniprogram/"`，开发者工具会到 `miniprogram/app.json` 读取页面与配置；`urlCheck` 已设为 `false`，便于访问 `http://127.0.0.1:8787`。
- 也可以直接导入 `miniprogram/` 子目录（同样有完整的小程序工程配置）。
- 如果工具已经缓存了旧的「未找到 app.json」状态：关闭该项目后重新导入根目录，或点工具栏「清缓存 → 全部清除」再点「编译」。

### 腾讯云开发 CloudBase Agent（当前主 AI）

当前 `/api/chat` 的主 AI 是你在 CloudBase 创建的 Agent「travel」：`agt-travel-3gy0ujg94aa89970`（langchain-js 模板，HTTP 云函数，AG-UI 协议）。我们的 Node 服务 [server/cloudbase-gateway.js](server/cloudbase-gateway.js) 做安全代理：

```text
小程序 / H5 → /api/chat → CloudBase Agent send-message（SSE）→ 拼接 TEXT_MESSAGE_CONTENT
                               ↘ 失败/超时/未配置 → 本地规则 core/persona.js
```

- 调用地址：`https://{CLOUDBASE_ENV_ID}.api.tcloudbasegateway.com/v1/aibot/bots/{agentId}/send-message`，服务端带 `Authorization: Bearer <CloudBase API Key>`、`Accept: text/event-stream`。完整地址可覆盖 `CLOUDBASE_AGENT_ENDPOINT`。
- **密钥要你提供**：CloudBase 控制台 → 设置 → API Keys（或 Agent「接入 & 调试」）复制 **环境 API Key**，还有环境 ID。正确做法是**在资源管理器中双击 `tools\configure-cloudbase.bat`**（微信开发者工具的内置终端不是完整 PowerShell，建议不要在那里跑）；或在 Windows PowerShell 里运行 `powershell -NoProfile -ExecutionPolicy Bypass -File tools\configure-cloudbase.ps1`，把 Key 写进**项目外**的 `%USERPROFILE%\.ai-travel\cloudbase.env`（交互输入不显示，不会进 Git）。**不要在聊天里发新 Key，不要写回项目目录。**
- `server/load-env.js` 不再读取仓库根 `.env`，只读 `AI_TRAVEL_SECRET_FILE` 指定文件或 `%USERPROFILE%\.ai-travel\cloudbase.env`；项目根 `.env` 已清空，`.env.example` 只是占位模板。**先撤销已泄露的旧 DeepSeek Key，并从 GitHub 历史里清理它。**
- 业务总超时 30s、守卫 38s；只用一次 `settled` 保护的 `finish()` 结算。SSE 遇到 `RUN_ERROR`、HTTP 401、空回复、超时都会回落本地规则，`note='已回落本地规则'`。不做自动重试，避免重复计费。
- **人格不变**：三套预设（小旅 `xiaolv`/旧 `gentle`、阿游 `ayou`/`sunny`、老周 `laozhou`/`expert`）+ 自定义；`server/persona-prompts.js` 把 System Prompt 作为 `messages[0] (role=system)` 发给 Agent，前端仍只传 `personaId` + 白名单字段，不回传完整 prompt。
- `threadId`：H5 已在 localStorage 持久化，迷你程序传 `deviceId`；服务端按 `threadId/deviceId + personaKey` 的 SHA-256 派生稳定会话，避免不同用户共享上下文。每次请求新 `runId`。
- 响应新增：`provider='cloudbase'`、`engine='cloudbase'`、`model=<agentId>`、`agentId`、`threadId`、`runId`；原有 `reply/intent/tags/facts/memory/note/latency_ms/retry_count/attempts` 保留。`/api/health.providers.cloudbase` 报告 configured、agentId、envId、protocol。
- H5 的请求超时从 3s 改为对聊天使用 **36s**；小程序 `CHAT_TIMEOUT=36000`，这样能收到服务端 30s 业务超时后的本地兜底响应。
- **验证状态**：`tests/cloudbase.test.js` 用假 fetch 覆盖成功 SSE、分片/CRLF、工具事件、RUN_ERROR/401/空流/超时、单次结算与脱敏；`npm test` 81 用例（72 通过 + 9 需实时 API 跳过），`npm run verify` 40/40。**真实 CloudBase 调用还没做——等你把 API Key 写入项目外配置文件后我再联调验证**；若模板默认的 CloudBase 专家 systemPrompt 压制旅行人格，请在云函数里把它改为中性旅行搭子（不要删传入的 system message）。
- 完整说明：[CloudBase-Agent接入.md](docs/CloudBase-Agent接入.md)。

### 历史：DeepSeek / GLM 网关（不再由 /api/chat 默认调用）

上一版实现了 DeepSeek `deepseek-chat` 主模型 → 可选 GLM → 规则，但密钥放在项目根 `.env` 后被 GitHub Secret Scanning 发现，必须撤销该 Key 并清理 Git 历史。相关代码/测试仍保留在 `server/ai-gateway.js`、`server/ai.js` 与 `tests/deepseek.test.js` 供参考；当前 [server/api.js](server/api.js) 已切换到 [cloudbase-gateway.js](server/cloudbase-gateway.js)。**任何新 Key 都不要再写进仓库。** 旧文档：[DeepSeek 接入与人格系统](docs/DeepSeek接入与人格系统.md)（历史）。

### SQLite 与匿名同步

- 本地优先：`miniprogram/utils/storage.js` 仍是第一存储；新增匿名设备号（`anon-…`，只在本机生成）和待同步队列。
- 联网请求自动落 SQLite：对话/事实、行程快照、求助记录都会写入；同一次对话用 `exchangeId` 幂等。
- 断网时：对话回落本地规则，消息、事实、行程、求助进入队列；联网后在「我的 → 匿名云端同步」点“立即同步”，或由下一次在线请求自动触发 `POST /api/sync` 批量补传。
- 服务端只保存 `sha256('ai-travel-device|' + deviceId)`，不保存原始 device_id，不强制登录。
- 数据表：`users`、`chat_messages`、`fact_memory`、`trip_plans`、`sos_records`、`poi_knowledge`。所有 SQL 都在 `server/db.js`，路由只调用封装函数。
- 数据库不可用时主链路继续：日志写入失败只记控制台；`/api/health` 返回 `db: "unavailable"`，对话/行程/翻译/求助仍可本地完成。

## Gitee 北京景点数据融合

数据源：[echo_zz1207/machine_learning](https://gitee.com/echo_zz1207/machine_learning)，快照提交 `7461a6dc14369edb02cbd00fdec3dd287f17b74b`。已读仓库 README 的实体归一、主题归类、14 个游玩特色多标签与 `dataset_selected.csv` 说明；原仓库 Python 采集/训练代码保持不动（本项目只读它产出的数据文件）。

- 采用 `dataset_selected.csv` 的 337 个可用实体（博物展馆 139 / 自然山水 94 / 休闲游乐 63 / 历史古迹 41）。
- 每条记录：`entity_id`（`canonical_id`）、`canonical_name`、`city=北京`、`theme`、`tags`（游玩特色）、`summary`（官网简介清洗并控制在 320 字内）、`lat/lng`、`source_url`（北京旅游网景点页），另附 `district`、`level`、`n_sources`、`theme_margin`、`split`、`fold`、`source_record_id` 等溯源/筛选字段。
- 清洗规则：按 `text_main` 与官网景点原始记录精确对齐 337/337；清 HTML/URL/社交账号尾巴、压缩空白、截断到句末；317 条经纬度通过北京范围校验，2 条明显越界坐标和 18 条缺失坐标写 `null`，不猜造。
- 随包产物：`share/data/offline-poi.json`（标准 JSON）和 `share/data/offline-poi.js`（小程序原生 ESM 可直接导入），同时复制到 `miniprogram/core/data/`、`miniprogram-safety/core/data/`；`dist/core/data/` 由 H5 构建生成。
- 行程接入：`share/data/pois.js` 增加 `beijing` 城市（337 点位），映射主题/标签并优先匹配用户偏好；`share/data/knowledge.js` 增加北京攻略与安全提示；小程序和 H5 的偏好标签扩充到 22 项（原有 8 项 + 游玩特色 14 项）。
- 服务端查询：`GET /api/pois?city=北京&theme=自然山水&q=长城&limit=50`，来自 SQLite `poi_knowledge` 镜像。

### 重新导入（离线可复现）

`data/gitee/` 是 Gitee stage2 的最小数据快照（`dataset_selected.csv`、`raw_clean.csv`、`entities.csv`、`label_stats.json`），不含原仓库 Python 代码。

```powershell
npm run import:gitee                 # 默认读 data/gitee，写 JSON + server/data/travel.db
node scripts/import-gitee-data.js --source data/gitee --no-db   # 只生成 JSON，不碰数据库
node scripts/import-gitee-data.js --source D:\gitee\machine_learning\data\processed\stage2\travel_dataset.db   # 也支持 SQLite 输入
```

脚本会写出 `docs/evidence/poi-import-report.json`（数量、分布、越界坐标、输入文件 SHA-256、Gitee 提交号）。CSV 与 `travel_dataset.db` 两种输入生成的 JSON 哈希完全一致。

## 二线城市旅游数据扩展（厦门 / 济南 / 贵阳 / 太原）

在阶段 C 完成后，又按“官方旅游局、旅游手册、公开 UGC 灵感”的思路进行了第二轮数据采集，**不删除北京数据**，只新增：

| 城市 | 新增 | 主要官方来源 |
| --- | ---: | --- |
| 厦门 | 20 | 厦门市文旅局《A级旅游景区列表》+ 18 篇官方景点简介 |
| 济南 | 83 | 济南市文旅局《A级景区名录、咨询电话》+ 天下第一泉官方介绍 |
| 贵阳 | 47 | 贵阳市文旅局《贵阳贵安A级旅游景区名录（2026年7月）》XLSX（含官方简介/地址/电话） |
| 太原 | 33 | 太原市人民政府门户网站「景区荟萃」33 篇详情页 |

- **总数 520 条**：北京 337 条 Gitee + 二线四城 183 条；SQLite `poi_knowledge`、`share/data/offline-poi.json/.js` 与各端 `core/data/` 已全部同步到 520 条。
- 主要字段：`entity_id、canonical_name、city、theme、tags、summary、lat、lng、source_url` + `district、level、address、phone、source_name、source_type、data_as_of、dataset、official_name` 等；SQLite 的扩展字段存 `metadata_json`（自动无损迁移，`user_version=2`），`/api/pois?city=厦门` 会展开返回。
- 新四城 157 条带官方 A 级、150 条带电话、67 条带地址；**183 条新数据的 lat/lng 暂为 null**（暂无可靠公开结构化坐标来源，绝不猜造，不影响行程）。北京 317 条坐标仍有效。
- 主题/偏好标签为本项目编辑口径：新四城主题分布为 自然山水 59 / 历史古迹 23 / 休闲游乐 76 / 博物展馆 25；沿用前端 22 个偏好胶囊，标签既用于筛选也用于行程匹配。
- 行程：`share/data/pois.js` 现有 8 城（原 3 城 + 北京 + 新四城）、共 538 个可规划点位；新四城各有本地美食/住宿区域与 `knowledge.js` 攻略。`preferByTags` 先看用户偏好，同分再看 5A/4A 官方等级。济南无偏好首站为天下第一泉，贵阳为青岩古镇，厦门选“温泉”会命中日月谷温泉主题公园。
- **小红书**：正文页需登录且有访问控制，本项目不绕过、不抓取全文或用户信息；只把公开搜索索引的标题/摘要整理为 10 条城市级灵感，保存在 `data/tier2/ugc-notes.json` 并写入城市攻略的 `inspiration`。官方名录/详情是事实唯一依据。
- 原始官方页面/XLSX 快照与 55 个来源 URL、57 个文件 SHA-256：`data/tier2/raw/`、`data/tier2/sources.json`。统计报告：`docs/evidence/tier2-import-report.json`；完整说明见 [二线城市旅游数据扩展](docs/二线城市旅游数据扩展.md)。

```powershell
npm run build:tier2    # 解析 data/tier2/raw 快照 → data/tier2/official-poi.json
npm run import:tier2   # 与北京 337 合并、写 JSON/SQLite、同步各端 core（幂等）
npm run import:gitee   # 也保留其他城市，不再把总库重置为 337
npm run build:poi      # 依次重建北京 + 二线多城
```

> 贵阳 XLSX 原始行由 `python scripts/extract-guiyang-xlsx.py` 提取为 `data/tier2/guiyang-official-rows.json`；其他三城由 `npm run build:tier2` 直接从保存的官方 HTML 快照解析，不需要重新联网。

## 目录

```
share/              业务逻辑唯一源（人格、行程、翻译、求助；5 城 520 条 POI JSON/JS 也在这里）
server/             Node 服务：静态站点 + REST API + SQLite（db.js / ai-gateway.js / persona-prompts.js / chat-contract.js / api.js / server.js）
miniprogram/        微信小程序（6 页：首页/陪伴/行程/翻译/求助/我的）
miniprogram-safety/ 子系统2 演示端（概览/翻译/求助，3 页）
web/ dist/          H5 演示站与构建出的静态包
scripts/            数据迁移：import-gitee-data.js、build-tier2-data.js、import-tier2-data.js 等
data/gitee/         Gitee 原始数据最小快照（仅数据，不含 Python 管道）
data/tier2/         厦门/济南/贵阳/太原官方来源快照、来源清单、UGC 灵感、整理记录
tests/              node:test 单元/集成测试（核心、CloudBase 网关/人格契约、历史 DeepSeek/GLM、SQLite、离线队列、Gitee/二线 POI）
tools/              core 同步、H5 构建、总体验收脚本
docs/               设计/接口/数据库/部署文档、evidence 证据、截图等
```

## 接口速览（返回均是 `{ ok, data }` 或 `{ ok:false, error }`）

- `POST /api/chat`：兼容旧 `{messages,facts,personaId}`，新增 `{message,history,memory,personaId,customPersona}` 契约；结果保留旧字段并新增 `provider,personaId,personaName,memory,fallbackUsed,fallbackFrom`，以及 `model/note/latency_ms/retry_count/attempts`；完整 System Prompt 不返回。可选 `deviceId`、`exchangeId` 保留。
- `POST /api/trip/plan`、`POST /api/translate`、`POST /api/sos`：路径与旧结构保留；可选传 `deviceId` 归属匿名设备；求助/行程写入 SQLite。
- `POST /api/sync`：批量补传 `{ deviceId, chatMessages, facts, trips, sosRecords }`，同 `clientId` 幂等。
- `GET /api/health`：`db`、`dbInfo`、`model`、`models`、`modelStates`、`lastModelError`、`modelRetryPolicy`、`lastChat` 保留；新增 `providers.deepseek`（configured/model/available）、`providers.glm`（optional）、`primaryProvider`、`personaPromptVersion`。`engines.chat` 已配置时为 `deepseek:deepseek-chat`，无 Key 为 `rule`。
- `GET /api/chat/history?deviceId=`：最近 50 条对话回放；`GET /api/trips?deviceId=`、`GET /api/sos?deviceId=` 回放 SQLite 记录（旧的无参调用仍读原 JSON 日志，兼容保留）。
- `GET /api/pois?city=北京&theme=&q=&limit=`：查询 `poi_knowledge` 离线知识镜像；`city=厦门/济南/贵阳/太原` 可查新增城市，返回 district/level/address/phone/source_name/dataset 等扩展元数据。

## 验证

```powershell
npm test             # node tests/run.mjs：核心 + CloudBase 网关/人格契约 + 历史模型 + SQLite + 同步队列 + POI
npm run verify       # 逻辑一致性 + 单元测试 + 起服务冒烟 + 静态检查，结果写 docs/evidence/verify-report.txt
npm run build:h5     # 重建 dist/ 静态包（含 520 条离线知识）
```

- `npm run verify` 会用隔离的 `docs/evidence/verify-travel.db`、强制无 Key 场景验证本地规则；真实 Key 联调用 `npm start`。
- 验收证据：`docs/evidence/verify-report.txt`、`docs/evidence/poi-import-report.json`、`docs/evidence/tier2-import-report.json`。
- 最近实测（切换 CloudBase 后）：`verify.mjs` **40/40 项通过**（含 520 条自动播种、四城查询/扩展元数据、四城行程、CloudBase 健康链、`xiaolv` 新契约、自定义人格不泄露提示）；单元测试 **81 个用例，72 通过 + 9 个需实时 API 的用例跳过，0 失败**。`tests/cloudbase.test.js` 用假 fetch 验证 SSE/错误/超时；**真实 CloudBase 调用待 API Key 填入后联调**。

## 环境变量

| 变量 | 默认 | 作用 |
| --- | --- | --- |
| `PORT` / `HOST` | 8787 / 127.0.0.1 | Node 监听地址 |
| `TRAVEL_DB_PATH` | `server/data/travel.db` | SQLite 文件路径（测试/验收可用独立库） |
| `CLOUDBASE_API_KEY` | 空 | **CloudBase 环境 API Key**；只从项目外 `%USERPROFILE%\.ai-travel\cloudbase.env` 或系统环境变量读取，禁止写进仓库 |
| `CLOUDBASE_ENV_ID` | 空 | 云开发环境 ID（控制台复制） |
| `CLOUDBASE_AGENT_ID` | 空 | Agent ID（如 `agt-travel-3gy0ujg94aa89970`） |
| `CLOUDBASE_AGENT_ENDPOINT` | 按 envId+agentId 拼接 | 可选完整调用地址 |
| `CLOUDBASE_BUSINESS_TIMEOUT_MS` / `CLOUDBASE_GUARD_TIMEOUT_MS` | 30000 / 38000 | 业务总超时 / 守卫计时器 |
| `AI_TRAVEL_SECRET_FILE` | 未设置 | 可选：项目外密钥文件路径（优先于默认私有文件） |
| `TRAVEL_IGNORE_DOTENV` | 未设置 | `1` 时完全忽略项目外密钥文件与系统环境变量注入（验收脚本固定使用） |
| `BAIDU_APPID` / `BAIDU_KEY` | 空 | 可选在线翻译（失败回落离线短语） |
| `BAIDU_APPID` / `BAIDU_KEY` | 空 | 可选在线翻译（失败回落离线短语） |

## 文档

- [升级说明 v1.1.0](docs/升级说明-v1.1.0.md)（阶段 A/B/C 设计、验收证据与排障）
- [二线城市旅游数据扩展](docs/二线城市旅游数据扩展.md)（官方来源、183 条新增、标签口径、小红书合规说明与边界）
- [CloudBase-Agent接入](docs/CloudBase-Agent接入.md)（当前主 AI：配置、AG-UI/SSE、密钥位置、测试与待联调项）
- [DeepSeek 接入与人格系统](docs/DeepSeek接入与人格系统.md)（历史）
- [架构契约](docs/ARCHITECTURE.md) · [接口文档](docs/接口文档.md) · [数据库设计](docs/数据库设计.md) · [部署运行手册](docs/部署运行手册.md)
- [软件设计说明书](docs/软件设计说明书.docx) · [演示提纲](docs/演示提纲.md) · [界面规范](docs/UI-SPEC.md)
- [小程序导入与运行指南](docs/小程序导入与运行指南.md) · [Gitee 导入统计报告](docs/evidence/poi-import-report.json)
