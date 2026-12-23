# AI伴游 · 架构契约（v1.1.0）

> 本文件是 v1.0 基线契约 + v1.1.0 增量。所有旧模块/页面/接口字段保留，新字段均为可选新增。
> 目标：项目可在**普通笔记本、零付费、零前端构建**下完整演示。阶段 A/B/C 的具体实现与证据见《升级说明-v1.1.0.md》。
>
> **2026-12-22 当前变更**：`/api/chat` 主 AI 改为腾讯云开发 CloudBase Agent（HTTP 云函数，AG-UI/SSE）；新增 `server/cloudbase-gateway.js`。下文 AI 架构表中 DeepSeek/GLM 相关行是上一版历史。当前说明见 [CloudBase-Agent接入](CloudBase-Agent接入.md)。

## 1. 总体决策

| 维度 | 决策 | 理由 |
| --- | --- | --- |
| 客户端 | 微信小程序原生（WXML/WXSS/JS），零构建 | 免框架，开发者工具直接打开 |
| 后端 | Node 20+ 原生 `http` + 唯一 npm 依赖 `better-sqlite3` | 一条 `npm install`、无需外部数据库服务 |
| 数据 | 本地 wx.storage 优先 + 服务端 SQLite WAL 可选同步；旧 JSON 日志兼容 | 断网可用，联网可补传日志/事实/行程/求助 |
| AI | **DeepSeek `deepseek-chat` 主模型 → 可选 GLM 备用链 → 规则引擎**；服务端 System Prompt 驱动小旅/阿游/老周 + 自定义人格 | 无 Key/模型故障也 100% 可演示；前端只传 personaId/自定义字段 |
| 翻译 | 离线短语库/词典 → 百度翻译 API（可选） | 弱网/无网场景真实可用 |
| 地图 | 小程序 wx.getLocation + 手填地址兜底 | 免申请地图 Key |
| 总现金成本 | 0 元起；未配 Key 全部走本地，无付费依赖 | 可在演示中量化 |

## 2. 目录结构

```
.
├─ share/                  # 唯一业务逻辑源（ESM，纯函数，可被三端复用）
│  ├─ index.js             # 统一出口
│  ├─ util.js              # 日期、哈希、ID、文本工具
│  ├─ persona.js           # 人格模板 + 规则对话引擎 + 记忆提取
│  ├─ itinerary.js         # 行程生成、预算分配、提醒、装备清单
│  ├─ translate.js         # 离线短语/词典翻译
│  ├─ sos.js               # 求助记录、短信文案、倒计时状态机
│  ├─ memory.js            # 对话记忆裁剪与要点摘要
│  └─ data/
│     ├─ personas.js       # 3 套预设人格 + 自定义
│     ├─ pois.js           # 8 城 POI（原 3 城/北京/厦门/济南/贵阳/太原）+ 通用模板
│     ├─ offline-poi.json  # 520 条离线知识库（北京337+二线多城183；标准 JSON，同步各端）
│     ├─ offline-poi.js    # 同上，小程序原生 ESM 入口（生成）
│     ├─ phrases.js        # 中英离线短语、词典、紧急短语
│     └─ knowledge.js      # 8 城攻略、文化禁忌、安全与装备知识 + 小红书灵感
├─ server/                 # Node 20+ 服务（静态站点 + API + SQLite）
│  ├─ server.js            # 入口，默认 8787；启动自动建表/装载知识库
│  ├─ http.js              # JSON/CORS/静态文件工具
│  ├─ db.js                # SQLite（better-sqlite3，WAL，全部 SQL 封装）
│  ├─ store.js             # 旧版 JSON 兼容（data/store.json，画像/旧日志）
│  ├─ ai-gateway.js        # 当前主网关：DeepSeek→可选GLM→规则；重试/冷却/30s/38s/finish() 单一结算
│  ├─ persona-prompts.js   # 服务端三套预设 + 自定义 System Prompt（只存服务端，不返回）
│  ├─ chat-contract.js     # /api/chat 新旧请求契约归一 + memory↔facts
│  ├─ load-env.js          # 仅服务端读根 .env → process.env（不日志）
│  ├─ ai.js                # 原阶段 B 的 GLM 专用实现（保留备用/历史测试）
│  └─ api.js               # 全部 /api 路由（含 /api/sync、/api/pois、回放）
├─ miniprogram/            # 微信小程序（可直接导入开发者工具）
│  ├─ app.js / app.json / app.wxss / project.config.json / sitemap.json
│  ├─ core/                # 由 tools/sync-core.mjs 从 share/ 同步生成
│  ├─ components/          # 通用组件
│  └─ pages/{index,chat,trip,translate,sos,profile}/
├─ web/                    # H5 演示版（浏览器直接看，与小程序同逻辑同视觉）
│  ├─ index.html
│  ├─ styles.css
│  └─ app.js
├─ scripts/                # import-gitee-data.js（Gitee → JSON/SQLite）
├─ data/gitee/             # Gitee stage2 最小数据快照（无 Python）
├─ tests/                  # node:test（核心/DeepSeek/人格契约/GLM备用/SQLite/同步队列/Gitee与二线POI）
├─ tools/sync-core.mjs     # share -> 两端 core 同步（.js + .json）+ 一致性校验
├─ docs/                   # 升级说明、接口、数据库、部署手册、截图、证据
└─ README.md
```

## 3. 核心数据模型（对齐需求报告 D1–D6）

- **D1 用户画像**：`{ userId, nickname, personaId, persona:{name,tone,catchphrase,interests[]}, contact:{name,phone}, language:'en', budgetHabit, travelPrefs:[] }`
- **D2 对话记忆**：`{ messages:[{role:'user'|'ai', text, ts}], facts:{destination,days,budget,companion,prefs[]}, summary }`
- **D3 行程**：`{ id, destination, days, startDate, budget, level, preferences[], dayPlans[], budgetPlan, reminders[], packing[], summary }`
- **D4 求助记录**：`{ id, userId, time, mode:'normal'|'silent'|'auto', location, battery, network, scenario, channels[], smsText, status }`
- **D5 知识库**：`share/data/knowledge.js`（8 城攻略/禁忌/安全/装备 + 小红书灵感）+ `offline-poi.json/.js`（北京 337 + 厦门 20 + 济南 83 + 贵阳 47 + 太原 33 = 520 条；SQLite `poi_knowledge` 镜像含 metadata_json 扩展）
- **D6 离线翻译包**：`share/data/phrases.js`
- **SQLite 表**：`users`、`chat_messages`、`fact_memory`、`trip_plans`、`sos_records`、`poi_knowledge`；`device_id` 仅存加盐 SHA-256。详见 docs/数据库设计.md。

## 4. 共享模块 API（必须逐字实现）

### 4.1 `share/persona.js`
```js
export const PERSONAS            // 数组，来自 data/personas.js
export function getPersona(id)   // 找不到返回默认
export function normalizePersona(input) // 合并自定义字段，保证字段齐全
export function detectIntent(text) // 'greeting'|'plan'|'food'|'safety'|'translate'|'emotion'|'weather'|'sos'|'chat'
export function extractFacts(text)  // {destination?,days?,budget?,companion?,prefs?}
export function reply({persona, messages, facts, knowledge}) // {text, engine:'rule', intent, tags[]}
```
规则对话要求：**回复必须包含人格语气词/口头禅**，长度 40–140 字，结尾带一个引导性问题；
必须覆盖：问候、行程咨询、美食、安全/情绪安抚、翻译、天气、求助、兜底闲聊 8 类意图。

### 4.2 `share/itinerary.js`
```js
export function planTrip({destination, days, startDate, budget, preferences, pace}) // -> 行程对象
export function budgetAllocation(total)  // -> [{key,name,ratio,amount}]
export function buildReminders({destination, days, startDate, prefs}) // -> 提醒数组
export function buildPacking({destination, days, prefs, weather}) // -> 装备清单
export function summarize(itinerary) // -> 一句话摘要
```
约束：同样输入必须输出**完全相同**的行程（可测试）；`dayPlans.length === days`；
预算分项之和 === 总预算；每天 4–6 个条目，含至少 1 餐、1 景点；`reminders.length >= 4`。

### 4.3 `share/translate.js`
```js
export function translateOffline(text, to) // -> {text, matched:boolean, engine:'offline'}
export function detectLang(text)           // 'zh'|'en'
export function quickPhrases(category)     // 'emergency'|'transport'|'food'|'shopping'|'hotel'
export function translate(text, to)        // 同步离线版，服务端可替换为在线
```
离线库至少 40 条常用短语（中→英），覆盖 紧急/交通/餐饮/购物/住宿 五类。

### 4.4 `share/sos.js`
```js
export function createSos({userId, nickname, contact, location, battery, network, scenario, mode, time})
// -> {id, ..., smsText, callNumber, channels[], checklist[]}
export function smsTemplate(...)   // 用于测试
export function cancelWindowMs     // 5000，防误触倒计时
export function maxBatteryWarn     // 20
```
短信文案必须含：时间、地点（地址或经纬度）、电量、网络、场景、联系人电话。
`scenario` 取值：`'medical'|'police'|'lost'|'accident'|'other'`，对应 callNumber 120/110/110/122/110。

### 4.5 `share/memory.js`
```js
export function trimMessages(messages, max) // 保留最近 N 条且首条为 user
export function mergeFacts(oldFacts, newFacts)
export function summarizeFacts(facts) // "杭州 3 天 · 预算 2000 元 · 独自出行 · 偏好美食/拍照"
```

### 4.6 `share/util.js`
```js
export function hashString(s)   // 稳定正整数，用于确定性随机
export function mulberry32(seed) // 伪随机
export function pad2(n)
export function formatDate(d)    // YYYY-MM-DD
export function addDays(dateStr, n)
export function money(n)         // ￥1,280
export function uid(prefix)
```

## 5. HTTP API（server/api.js）

统一响应：`{ ok: true, data: {...} }`；错误：`{ ok: false, error: { code, message } }`，HTTP 4xx/5xx。

| 方法 | 路径 | 入参 | 出参 data |
| --- | --- | --- | --- |
| GET | /api/health | - | `{status, version, engines:{chat,translate}, uptime, db:'ok'|'unavailable', dbInfo, model:'available'|'unavailable', models[], modelStates[], lastModelError, modelRetryPolicy, lastChat}` |
| GET | /api/personas | - | 人格数组 |
| POST | /api/chat | `{personaId, persona?, messages, facts?, profile?, deviceId?, exchangeId?}` | 旧 `{reply, engine, intent, tags, facts}` + 新 `model,note,latency_ms,retry_count,attempts` |
| POST | /api/trip/plan | `{destination, days, startDate?, budget, preferences?, pace?, deviceId?, clientId?}` | 行程对象（items 增 poiId/theme） |
| POST | /api/translate | `{text, to?}` | `{text, engine, matched}` |
| GET | /api/phrases?category= | category 可选 | 短语数组 |
| GET | /api/weather?city= | - | `{city, temp, condition, tips[], source:'mock'}` |
| POST | /api/sos | `{nickname, contact, location, battery, network, scenario, mode, deviceId?, clientId?}` | `{record, smsText, cancelWindowMs, maxBatteryWarn}` |
| GET | /api/sos | `?deviceId=&limit=` 可选 | 旧无参=JSON 最近 20；带 deviceId=SQLite 记录 |
| GET/PUT | /api/profile | 画像 | 画像（单用户 demo，JSON） |
| GET | /api/trips | `?deviceId=&limit=` 可选 | 旧无参=JSON 最近 20；带 deviceId=SQLite 快照 |
| POST | /api/sync | `{deviceId, chatMessages[], facts{}, trips[], sosRecords[]}` | `{synced:{chatMessages,facts,tripPlans,sosRecords}, serverTime}`，同 clientId 幂等 |
| GET | /api/chat/history | `?deviceId=&limit=` | SQLite 最近 N 条（默认 50）聊天记录 |
| GET | /api/pois | `?city=北京&theme=&q=&limit=` | SQLite 离线知识镜像（默认 city=北京，limit 100/最大500） |

静态：`/` → `web/index.html`；`/core/*` → `share/*`；`/data/*` → `share/data/*`；`/assets/*` → `web/assets/*`。

## 6. 页面与交互（小程序与 H5 一致）

底部 TabBar：**首页 / 陪伴 / 行程 / 翻译 / 我的**（5 个）；紧急求助为首页与陪伴页的悬浮红色按钮，进入独立 SOS 页。

1. **首页**：问候语 + 当前人格卡 + 下一次行程卡（含倒计时）+ 安全状态条 + 4 个快捷入口（规划/翻译/求助/人格）。
2. **陪伴（chat）**：人格胶囊、消息气泡、记忆提示条（已记住：杭州 3 天）、快捷问句、输入框、发送中状态。
3. **行程（trip）**：表单（目的地/天数/开始日期/预算/偏好/节奏）→ 生成结果（按天时间轴、预算条、提醒、装备、保存）。
4. **翻译（translate）**：源文本框 + 语向（中→英/英→中）+ 离线/在线标识 + 常用分类短语 + 一键复制。
5. **SOS**：场景选择（医疗/报警/走失/事故/其他）+ 长按 1.5s 触发 → 5 秒倒计时可取消 → 结果卡（定位、短信预览、拨号按钮、复制短信、渠道状态）。静默模式开关（文案伪装为"网络检测"）。
6. **我的**：人格选择与自定义（称呼/语气/口头禅/兴趣）、紧急联系人、语言、预算习惯、数据清空、方案与成本说明。

## 7. 视觉规范

- 品牌色 `#FF6B4A`（暖橙），深色 `#2A1F1A`，辅助绿 `#12A47A`（安全），警示 `#E5484D`。
- 背景 `#F7F4F0`，卡片 `#FFFFFF`，圆角 20rpx/16px，阴影 `0 8rpx 24rpx rgba(42,31,26,.06)`。
- 字体：系统字体；标题 36rpx/20px 加粗；正文 28rpx/15px；辅助 24rpx/13px。
- 全部图标用 **emoji 或纯 CSS**，不引入图片资源，保证离线可跑。

## 8. 验收标准（必须全部满足）

1. `npm test` 全绿（核心、DeepSeek/人格契约、GLM 备用故障、SQLite、离线队列、Gitee/二线 POI 用例）。
2. `npm start` 后 `GET /api/health` 返回 ok、db=ok、model=available/unavailable，H5 五个页面可交互。
3. 无 `DEEPSEEK_API_KEY` / `ZHIPU_API_KEY` 时对话/翻译/行程全部可用（显示离线规则 12ms 等）；配 DeepSeek Key 后走 `deepseek-chat`，失败自动尝试可选 GLM 再回本地规则。`DEEPSEEK_API_KEY` 只在 Node 服务端（根 `.env` 被忽略）；前端请求只传 personaId + customPersona，响应/health 不含完整 System Prompt。旧 `messages/facts` 契约仍兼容。详见 docs/DeepSeek接入与人格系统.md。
4. `npm run sync` 后两端 `core/` 与 `share/` 的 `.js`/`.json` 完全一致，且 `--check` 可用于验收。
5. 小程序目录可被微信开发者工具直接导入（根目录或 miniprogram/ 均可）；`core/data/offline-poi.json` 520 条随包分发，SQLite `poi_knowledge` 520 条。
5.1 多城市数据快照与来源：`data/tier2/`、`scripts/build-tier2-data.js`、`scripts/import-tier2-data.js`；详见 docs/二线城市旅游数据扩展.md。
6. 所有页面无外部网络依赖（除可选的 AI/翻译 API）；离线时四条主链路仍有本地纯函数。
7. `npm run verify` 全部通过：数据库/WAL/自动播种、同步幂等、POI 查询、北京偏好行程、模型健康字段等。
