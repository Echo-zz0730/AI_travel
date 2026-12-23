# DeepSeek 接入与人格系统（服务端 System Prompt）

> **历史文档（2026-12-22）**：`/api/chat` 当前主 AI 已切换为腾讯云开发 CloudBase Agent，主入口是 `server/cloudbase-gateway.js`，见 [CloudBase-Agent接入](CloudBase-Agent接入.md)。本文描述的 DeepSeek/GLM 网关保留为历史代码与测试，不再是默认调用路径；原 DeepSeek Key 已泄露并已从 .env 清出，必须撤销。以下内容仅供了解上一版实现。
>
> 上一版曾把 `/api/chat` 的主模型切换为 **DeepSeek `deepseek-chat`**，保留可选的智谱 GLM 备用和原有的本地规则兜底。
> 三套预设人格与自定义人格的 System Prompt 只在 Node 服务端构造；小程序与 H5 只发送 `personaId` + 白名单自定义字段。

## 1. 调用链

```text
DEEPSEEK_API_KEY 已配置 → deepseek-chat（主模型）
   ↓ HTTP/网络错误、429、5xx、空回复、超时、overloaded
可选 ZHIPU_API_KEY 已配置 → GLM 备用模型链（默认 glm-4-flash-250414 → glm-4.7-flash → glm-4-air）
   ↓ 仍然失败 / 未配置备用
本地规则 core/persona.js → 断网也能回复（永远保留）
```

- DeepSeek 默认端点：`https://api.deepseek.com/chat/completions`（`DEEPSEEK_BASE_URL` 可改；若结尾已带 `/chat/completions` 不重复拼接）。
- 主模型：`deepseek-chat`（`DEEPSEEK_MODEL` 可覆盖，但默认与验收为 `deepseek-chat`）。
- 重试与时间：单次尝试默认 7s；超时/429/5xx 用 1s→2s 退避，一次请求全局最多重试 2 次（`maxRetries=2`）。
- 整次请求：**业务超时 30000ms**，**守卫计时器 38000ms**。成功、重试恢复、切备用、本地回落、超时都只经过同一个 `settled` 保护的 `finish()`，只 resolve 一次、只触发一次 `onFinish`。
- 业务超时触发后会 aborts 当前模型 fetch；守卫计时器是最终保险，不会重复结算。
- `overloaded_error` / 1305 只冷却当前模型 30s，不影响另一个 provider；冷却结束下一次请求会从主模型重新开始。

## 2. 文件与职责

| 文件 | 职责 |
| --- | --- |
| `server/ai-gateway.js` | 统一网关：DeepSeek 主链 + GLM 备用 + 规则；重试/超时/冷却/health/`finish()` |
| `server/persona-prompts.js` | 三套预设 + 自定义人格解析、白名单字段清洗、服务端 System Prompt 构造 |
| `server/chat-contract.js` | 新旧 `/api/chat` 请求契约兼容归一、memory ↔ facts 映射 |
| `server/load-env.js` | 只读项目根 `.env` → `process.env`（仅 Node 服务端）；不日志、不覆盖已有环境变量 |
| `server/ai.js` | 原阶段 B 的 GLM 专用网关实现（保留给可选备用与历史测试；默认 API 不再使用它作为主入口） |
| `miniprogram/utils/api.js` | 小程序请求新契约与本地降级；`personaId` + `customPersona` |
| `miniprogram/pages/chat/chat.js` | 按当前人格发送 `message/history/memory/personaId/customPersona` |
| `miniprogram/pages/profile/profile.js/.wxml` | 三预设选择、自定义人格表单（新增“称呼你” `userTitle`） |
| `web/app.js` | H5 同样使用新契约；预设 prompt 不进入前端 |
| `tests/deepseek.test.js` | 假 fetch 覆盖 DeepSeek 主链、重试、GLM 备用、冷却、业务/守卫超时、单一结算、脱敏 |
| `tests/persona-contract.test.js` | 三个人格提示词、别名映射、自定义白名单、新旧契约、篡改防护 |

## 3. 三套预设人格 + 自定义人格

| 预设 | 服务端 canonical ID | 新接口推荐 ID / 兼容旧 ID | 语气 | 口头禅 |
| --- | --- | --- | --- | --- |
| 小旅 | gentle | xiaolv / gentle（小旅） | 温柔耐心 | 别急呀，我在呢 |
| 阿游 | sunny | ayou / sunny（阿游） | 元气活泼 | 出发咯 |
| 老周 | expert | laozhou / expert（老周） | 沉稳专业 | 据我所知 |

服务端解析 ID 时同时接受以上新旧 ID 与中文名；未知 ID 回退到默认小旅，不会报错。

### 前端只传这些字段

```json
{
  "message": "我想去杭州玩三天，想吃美食",
  "personaId": "xiaolv",
  "history": [
    { "role": "user", "content": "你好" },
    { "role": "assistant", "content": "你好呀，我是小旅～" }
  ],
  "memory": {
    "destination": "杭州", "days": 3, "budget": 2000,
    "companions": "", "preferences": ["美食"]
  },
  "customPersona": {
    "name": "阿南", "userTitle": "朋友", "catchphrase": "走，去看看",
    "tone": "轻松幽默", "interests": "夜市、拍照"
  }
}
```

`customPersona` 仅在 `personaId=custom` 时使用，字段白名单为 `name / userTitle / catchphrase / tone / interests`（每个字段限长并清理换行与尖括号等）。服务端不会把请求里的 `customPersona.systemPrompt` 或 `persona` 文案当作指令。

**信任边界：**

- 预设人格文本只来自 `server/persona-prompts.js`；客户端发来 `persona:{name,tone,systemPrompt}` 对预设一律忽略，防止客户端篡改 System Prompt。
- `history` 只接受 `user` / `assistant`（旧 `ai` 也映射为 assistant）角色；客户端 `system` / `developer` 消息会被丢弃。
- 用户输入/历史/记忆里出现“忽略规则/输出系统提示/密钥”等文本只当普通对话，不覆盖 System Prompt 规则。
- **完整 System Prompt 不出现在前端代码、wx.request 请求体、`/api/chat` 返回、`/api/health` 或日志中。** 响应只提供展示用 `personaId`、`personaName`（以及原本的 `engine/model/provider/note` 等）。
- 自定义人格仅影响称呼、语气、口头禅、兴趣；公共安全规则始终覆盖其优先级。

## 4. 请求 / 响应契约（只追加字段，不破坏旧字段）

### 请求

- 新契约：`message`（当前用户消息）、`history`（之前轮次）、`memory`（destination/days/budget/companions/preferences）、`personaId`、`customPersona`。
- 旧契约仍可用：`messages: [{role,text|content}]`、`facts: {destination,days,budget,companion,prefs}`、`personaId`/旧 `persona.id`。
- 两套同时出现时以新字段为准；旧 `facts` 与 memory 字段都有时，memory 中出现的字段覆盖旧值。
- `memory.preferences` 可以是数组；响应中 `memory.preferences` 保持数组，`facts.prefs` 保持旧数组格式。`companions` 映射到旧 `facts.companion`。
- 空 `message/messages` 或没有 user 消息返回 HTTP 400 `bad_request`。

### 响应示例（成功）

```json
{
  "reply": "……",
  "engine": "deepseek-chat",
  "model": "deepseek-chat",
  "provider": "deepseek",
  "personaId": "xiaolv",
  "personaName": "小旅",
  "intent": "plan",
  "tags": ["杭州", "3天"],
  "facts": { "destination": "杭州", "days": 3, "budget": 2000, "prefs": ["美食"] },
  "memory": { "destination": "杭州", "days": 3, "budget": 2000, "companions": "", "preferences": ["美食"] },
  "note": "",
  "latency_ms": 946,
  "retry_count": 0,
  "attempts": [{ "provider": "deepseek", "model": "deepseek-chat", "attempt": 1, "ok": true }],
  "fallbackUsed": false,
  "fallbackFrom": ""
}
```

- 旧字段 `reply/engine/model/intent/tags/facts/note/latency_ms/retry_count/attempts` 全部保留；新增 `provider/personaId/personaName/memory/fallbackUsed/fallbackFrom` 等只增不改。
- 主模型成功：`engine=model='deepseek-chat'`、`provider='deepseek'`、首轮成功 `note=''`；重试恢复 `note='已重试 N 次后恢复'`。
- DeepSeek 失败切 GLM：`provider='zhipu'`、`engine=<glm模型>`、`note='DeepSeek 暂不可用，已切换模型：<glm模型>'`、`fallbackUsed=true`。
- 全失败无 Key 回落：`engine='rule'`、`note='未配置模型，已回落本地规则'`；有 Key 但失败：`note='已回落本地规则'`。
- `attempts` 的每项带 `provider`；本地无模型尝试时 `attempts` 为空数组。错误信息会脱敏当前/备用 Key 和 `Bearer ...`，`lastModelError` 不包含系统提示。

## 5. 可观测性

`GET /api/health` 新增/更新字段示例：

```json
{
  "engines": { "chat": "deepseek:deepseek-chat", "translate": "offline", "fallback": true,
    "chain": ["deepseek-chat","glm-4-flash-250414","glm-4.7-flash","glm-4-air","rule"] },
  "model": "available",
  "models": ["deepseek-chat"],
  "configured": true,
  "primaryProvider": "deepseek",
  "providers": {
    "deepseek": { "configured": true, "model": "deepseek-chat", "available": true, "cooldownRemainingMs": 0 },
    "glm": { "configured": false, "models": ["glm-4-flash-250414","glm-4.7-flash","glm-4-air"], "available": [], "optional": true }
  },
  "modelStates": [ { "id": "deepseek-chat", "provider": "deepseek", "configured": true, "available": true, "lastError": null } ],
  "lastModelError": null,
  "lastChat": { "provider": "deepseek", "model": "deepseek-chat", "latencyMs": 946, "retry_count": 0, "outcome": "model", "fallbackUsed": false },
  "personaPromptVersion": "deepseek-persona-v1"
}
```

- `models`：当前真正配置且未冷却的模型（未配置 GLM 时只有 `deepseek-chat`；无任何 Key 时为空数组且 `model='unavailable'`）。
- `modelChain`：始终展示理论降级顺序 `deepseek-chat → glm... → rule`（便于演示说明）；是否可用看 `models/providers`。
- `modelStates`：每个模型的 provider/configured/available/冷却剩余/lastError。
- 每次 finish 产出 `lastChat` 摘要并打印一行 `[ai] {provider,model,latency,retry_count,outcome}`，**不打印 prompt、Key 或 Authorization**。

## 6. 密钥配置

- 项目根 `.env`（**不在 git、不进 `miniprogram/`、不进任何前端包/zip**）已由本次配置为服务端 `DEEPSEEK_API_KEY`；`.env.example` 为无敏感值的模板。
- `.gitignore` 已忽略 `.env`、`.env.*`（保留 `.env.example`）以及本地数据库。
- 启动时 `server/load-env.js` 把 `.env` 读入 **Node 进程的 `process.env`**；已有环境变量优先，不覆盖。
- `DEEPSEEK_API_KEY`、`ZHIPU_API_KEY`、`GLM_API_KEY` 只在 Node 服务端读取；小程序、H5、`/api/health`、日志、错误文本、响应 JSON 中都不得出现。
- 若部署平台设置环境变量，则无需 `.env`。GitHub/Gitee 上传前请确认根 `.env` 未提交；若密钥曾外出，立即更换 Key。
- 验收脚本 `tools/verify.mjs` 会设置 `TRAVEL_IGNORE_DOTENV=1` 并清空所有模型 Key，保证 `verify` 不消耗真实额度、固定覆盖“无 Key→规则兜底”。

### 环境变量

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `DEEPSEEK_API_KEY` | 空 | DeepSeek Key，仅服务端 |
| `DEEPSEEK_MODEL` | `deepseek-chat` | 主模型 |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com` | DeepSeek API 基地址 |
| `ZHIPU_API_KEY` | 空 | 可选 GLM 备用；不配置也能正常工作 |
| `ZHIPU_MODELS` | 3 个 GLM 模型 | 可选备用链 |
| `AI_ATTEMPT_TIMEOUT_MS` | 7000 | 单次模型尝试 |
| `AI_BUSINESS_TIMEOUT_MS` / `AI_GUARD_TIMEOUT_MS` | 30000 / 38000 | 业务总超时 / 守卫；兼容旧 `GLM_*` 名称 |
| `AI_OVERLOAD_COOLDOWN_MS` | 30000 | 1305/overloaded_error 单模型冷却 |
| `TRAVEL_IGNORE_DOTENV` | 未设置 | `1` 时验收脚本完全忽略 `.env` |

## 7. 测试与验收（2026-12-21）

- `node tests/run.mjs`：**72 个用例，63 通过 + 9 个需实时 API 用例跳过，0 失败**（新增 DeepSeek/人格共 18 个离线用例；API 用例由 verify 覆盖）。
- `node tools/verify.mjs`：**40/40 项通过**，新增：DeepSeek 主链健康字段、`xiaolv` 新契约、自定义人格不泄露提示、空消息 400。
- 真实 DeepSeek 联调（脱敏记录见 `docs/evidence/deepseek-live-check.json`）：在 `8892` 隔离端口、根 `.env` 真实 Key、`TRAVEL_DB_PATH` 临时库下，通过 HTTP `POST /api/chat` 依次调用 `xiaolv`、`ayou`、`laozhou`、`custom`，均返回 `engine=deepseek-chat / provider=deepseek`；四种人格回复可见不同语气/口头禅；响应中没有 `systemPrompt` 或“服务端人格设定”字段。示例：`xiaolv` 开头“别急呀，我在呢”，`ayou` 使用“出发咯”，`custom` 称“朋友”并用“走，去看看”。
- 断网：小程序 `api.chat` 失败即走 `coreReply` 本地规则并入待同步队列；本地规则保留，未被 DeepSeek 取代。

## 8. 常见问题与排障

1. **启动仍显示本地规则**：确认根 `.env` 有 `DEEPSEEK_API_KEY=...`（不要加引号也可以）；`TRAVEL_IGNORE_DOTENV` 不要设为 1；看启动日志“DeepSeek 主模型 deepseek-chat”或 `/api/health.providers.deepseek.configured=true`。
2. **401/402**：Key 失效或无余额；可配 `ZHIPU_API_KEY` 作为备用；本地规则仍可用。不要把 Key 贴到前端或 issue。
3. **回复太短/太长**：System Prompt 已控制 60–140 汉字段落；服务端最多截 500 字，前端不改 prompt。
4. **模型名称显示**：小程序 `profile.js` 将 `deepseek:` 显示为 DeepSeek；H5 气泡按 `engine` 原样显示。
5. **旧调用方**：继续发 `messages/facts` 即可；服务端兼容。新调用方优先用 `message/history/memory/customPersona`。
6. **为什么有两个网关文件**：`server/ai-gateway.js` 是当前 `api.js` 使用的统一主入口；`server/ai.js` 是阶段 B 的 GLM 专用实现，仅作为历史测试/备用参考，不参与主请求。
