# 腾讯云开发 CloudBase Agent 接入（当前主 AI）

> 2026-12-22 起，`/api/chat` 的默认主 AI 从 DeepSeek 切换为腾讯云开发 CloudBase Agent「travel」（HTTP 云函数，AG-UI + SSE）。
> 三套预设人格（小旅/阿游/老周）与自定义人格保持不变，仍由服务端 System Prompt 构造并由模型调用。

## 1. 接入方式

```text
小程序 / H5
   │ POST /api/chat（personaId + customPersona + message/history/memory）
   ▼
本机 Node 服务 server/api.js
   │ server/cloudbase-gateway.js（30s 业务超时 / 38s 守卫 / 单一 finish）
   │ 加入服务端人格 system message
   ▼
POST https://{envId}.api.tcloudbasegateway.com/v1/aibot/bots/{agentId}/send-message
   │ Authorization: Bearer <CloudBase 环境 API Key>
   │ Accept: text/event-stream
   ▼
SSE：TEXT_MESSAGE_CONTENT 增量 → 拼成 reply；RUN_FINISHED 结束
   ↘ 失败/超时/空回复/未配置 → 本地规则 core/persona.js（离线兜底）
```

- 默认 Agent ID：`agt-travel-3gy0ujg94aa89970`（来自 CloudBase 控制台截图，可在配置中覆盖）。
- 环境 ID：以 CloudBase 控制台实际情况为准（配置项 `CLOUDBASE_ENV_ID`）。
- 默认端点：`https://{CLOUDBASE_ENV_ID}.api.tcloudbasegateway.com/v1/aibot/bots/{CLOUDBASE_AGENT_ID}/send-message`；如控制台给出完整地址，可填 `CLOUDBASE_AGENT_ENDPOINT` 覆盖。
- 需要请求头 `Authorization: Bearer <环境 API Key>`；它**只存在于服务器环境或项目外私有文件，绝不进入小程序、H5、仓库、zip、响应或日志**。

## 2. 人员与配置：需要你提供/填入的东西

1. **CloudBase 环境 API Key**：在 CloudBase 控制台 → 设置 → API Keys（或在 Agent「接入 & 调试」页面）创建/复制。应只给 Agent 调用所需的最小权限。
2. **CloudBase 环境 ID**：控制台显示的环境 ID（截图命令里的 `-e` 后面的值，请注意字符 0/o，建议直接复制控制台原文）。
3. Agent ID 默认已填 `agt-travel-3gy0ujg94aa89970`；如你改过可覆盖。

**不要在聊天里发新 Key，不要把它写回项目目录。** 本项目已把密钥位置移到项目外：

```text
%USERPROFILE%\.ai-travel\cloudbase.env
```

内容（等号后填真实值，不要把文件上传 GitHub）：

```dotenv
CLOUDBASE_API_KEY=你的CloudBase环境APIKey
CLOUDBASE_ENV_ID=你的云开发环境ID
CLOUDBASE_AGENT_ID=agt-travel-3gy0ujg94aa89970
```

也可以直接运行仓库自带的安全输入脚本（不会明文显示 Key）：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools\configure-cloudbase.ps1
```

> **不要在微信开发者工具的内置终端里运行**（它不是完整的 PowerShell，可能找不到 `pwsh`/`powershell`）。推荐在资源管理器打开 `D:\project\default-workspace\tools`，**双击 `configure-cloudbase.bat`**；脚本会调用系统自带的 Windows PowerShell 5.1 并停在那里等输入。也可以从开始菜单打开「Windows PowerShell」再运行上面的命令。

脚本会交互询问环境 ID、Agent ID、API Key，并写入上面的 `%USERPROFILE%\.ai-travel\cloudbase.env`。如果无法创建该目录，请手动新建目录和文件。

之后重启服务：

```powershell
npm start
# 或双击 start.bat
```

启动日志应显示「腾讯云开发 CloudBase Agent agt-travel-…（AG-UI / SSE，当前可用）」。打开 <http://127.0.0.1:8787/api/health> 检查：

```json
{
  "model": "available",
  "primaryProvider": "cloudbase",
  "models": ["agt-travel-3gy0ujg94aa89970"],
  "providers": { "cloudbase": { "configured": true, "available": true, "protocol": "ag-ui", "agentId": "agt-travel-…" } },
  "modelChain": ["cloudbase-agent", "rule"],
  "engines": { "chat": "cloudbase:agt-travel-…", "translate": "offline" }
}
```

如果没有配置 Key，接口仍正常：`model=unavailable`、`engines.chat=rule`、对话走本地规则，并提示「未配置模型，已回落本地规则」。

### 为什么不再用项目根 `.env`

之前把 DeepSeek Key 放在项目根 `.env` 虽然写了 `.gitignore`，但上传 GitHub（网页上传/已有跟踪）时仍可能被提交，Secret Scanning 已发现泄露。因此现在的规则是：

- `server/load-env.js` **不再读取仓库根 `.env`**；只读取 `AI_TRAVEL_SECRET_FILE` 指定文件或 `%USERPROFILE%\.ai-travel\cloudbase.env`。
- `.env.example` 只是空模板；项目根 `.env` 已清空（不再含任何 Key）。
- `.gitignore` 另外忽略 `cloudbase.env`、`*.secret.env`，但这只是辅助；真正的保障是不在项目目录里保存密钥。
- 旧 DeepSeek Key 必须立即在 DeepSeek 控制台撤销，并从 GitHub 历史中清理（密钥先撤销）。

## 3. AG-UI 请求与 SSE 解析

发往 CloudBase 的 `POST send-message` 请求体（服务端构造）：

```json
{
  "threadId": "travel-…",
  "runId": "run-…",
  "messages": [
    { "id": "travel-persona-system", "role": "system", "content": "【服务端人格设定】…（小旅/阿游/老周/自定义 + 公共规则 + 用户记忆）" },
    { "id": "travel-m-…", "role": "user", "content": "…" },
    { "id": "travel-m-…", "role": "assistant", "content": "…" },
    { "id": "travel-m-…", "role": "user", "content": "本轮用户消息" }
  ],
  "tools": [], "context": [], "state": {}, "forwardedProps": {}
}
```

- 每次请求新 `runId`；`threadId` 优先用前端 `threadId`（H5 已本地持久化），否则用 `deviceId` + `personaKey` 做 SHA-256 派生；都没有时随机生成。同一设备+人格保持稳定，避免不同人共享服务端会话。
- `messages` 包含服务端生成的 `system` 消息 + 最近最多 20 条 user/assistant 历史 + 当前消息。System Prompt 来自 `server/persona-prompts.js`，前端只传 `personaId` 和自定义字段；不会回传完整 prompt。
- 服务端按 SSE 读取：`TEXT_MESSAGE_CONTENT.delta` 逐段拼接为最终 `reply`；`RUN_ERROR` → 记录错误并本地回落；`RUN_FINISHED` 结束；工具调用事件不会混进正文。支持分片 UTF-8 与 CRLF。
- `safety`：`RUN_ERROR` 文本和 HTTP 错误会按 API Key 脱敏；日志只记录 `provider/model/latency/outcome`。
- **没有在 CloudBase 失败后继续调用旧 DeepSeek/GLM**：当前主链路是 CloudBase → 本地规则，避免意外消耗旧 Key 或重复计费。旧 `server/ai-gateway.js` 保留为历史实现与单元测试，不参与 `/api/chat`。

## 4. `/api/chat` 返回字段（只追加）

成功（例如）：

```json
{
  "reply": "……",
  "engine": "cloudbase",
  "provider": "cloudbase",
  "model": "agt-travel-3gy0ujg94aa89970",
  "agentId": "agt-travel-3gy0ujg94aa89970",
  "personaId": "xiaolv", "personaName": "小旅",
  "threadId": "travel-…", "runId": "run-…",
  "intent": "plan", "tags": ["杭州", "3天"],
  "facts": { "destination": "杭州", "days": 3, "budget": 2000, "prefs": ["美食"] },
  "memory": { "destination": "杭州", "days": 3, "budget": 2000, "companions": "", "preferences": ["美食"] },
  "note": "", "latency_ms": 1234, "retry_count": 0,
  "attempts": [{ "provider": "cloudbase", "model": "agt-travel-…", "attempt": 1, "ok": true }],
  "fallbackUsed": false, "fallbackFrom": ""
}
```

- 成功时 `engine='cloudbase'`、`provider='cloudbase'`；旧字段 `reply/model/intent/tags/facts/note/latency_ms/retry_count/attempts` 仍保留。
- 失败时 `engine='rule'`、`provider='rule'`、`note='已回落本地规则'`、`fallbackUsed=true`、`fallbackFrom='cloudbase'`；未配置 Key 时 `note='未配置模型，已回落本地规则'` 且不发起外部请求。
- `attempts[0]` 的 `eventCount` 是收到并解析的 SSE 事件数，便于定位。

## 5. 超时与结算

- 业务总超时 **30000ms**，守卫 **38000ms**（`CLOUDBASE_BUSINESS_TIMEOUT_MS` / `CLOUDBASE_GUARD_TIMEOUT_MS` 可覆盖）。超时后 abort 当前 CloudBase fetch/reader 并回落本地规则。
- `finish(result)` 由 `settled` 保护：成功、超时、错误、空流、未配置等所有路径只 resolve 一次、只触发一次 `onFinish`。
- 单次调用不自动重试（避免重复计费/重复工具调用）；失败立刻本地兜底，下一次发送仍会重新尝试 CloudBase。
- 前端：H5 普通请求 3s，但 `/api/chat` 改为 **36s**；小程序 `CHAT_TIMEOUT=36000`、安全守卫 +8s，确保能收到服务端的 30s 本地兜底结果。

## 6. 可观测性

- `GET /api/health`：`primaryProvider='cloudbase'`、`providers.cloudbase`（configured/available/agentId/envId/protocol）、`models`（配置且可用时为 [agentId]）、`modelChain=['cloudbase-agent','rule']`、`modelStates`、`lastModelError`、`modelRetryPolicy`（30s/38s/stream）、`lastChat`、`engines.chat='cloudbase:<agentId>'`。
- `lastModelError` 可能为 `auth` / `http_401` / `agent_error` / `empty_response` / `timeout` 等；message 已脱敏。
- 日志一行 `[ai] {"provider":"cloudbase|rule","model":…,"latency":…,"outcome":"model|local"}`，不含 prompt 和 Key。

## 7. 测试与验证

- `node tests/run.mjs`：**81 个用例，72 通过 + 9 个需实时 API 的跳过，0 失败**。新增 `tests/cloudbase.test.js`（9 例）：成功、SSE 分片/CRLF、工具事件、自定义人格、RUN_ERROR、HTTP 401、空流、无 Key、业务超时、守卫单次结算、Key 脱敏，全部用假 fetch，不消耗 CloudBase 额度。
- `node tools/verify.mjs`：**40/40 项通过**；`verify` 设置 `TRAVEL_IGNORE_DOTENV=1` 并清空 CloudBase/DeepSeek/GLM 的 Key，固定测试无 Key → 本地规则。

## 7.1 真实联调结果（2026-12-23，已填 Key）

已用真实 `cloudbase.env`（项目外）完成首次联调，结论如下。脱敏证据见 `docs/evidence/cloudbase-live-check.json`。

**链路状态：代码与鉴权全部正常，问题出在 CloudBase 环境侧——内置大模型能力未开通。**

| 检查项 | 结果 |
| --- | --- |
| API Key 加载 | ✅ `~/.ai-travel/cloudbase.env` 正常加载，`CLOUDBASE_ENV_ID` / `CLOUDBASE_AGENT_ID` / `CLOUDBASE_API_KEY` 三项齐全 |
| `send-message` 网关鉴权 | ✅ HTTP **200**，`Authorization: Bearer` 鉴权通过（Key 有效） |
| Agent 云函数执行 | ❌ SSE 内返回 `RUN_ERROR`：`code=INTERNAL_ERROR`、`message=403 status code (no body)` |
| 内置大模型端点 | ❌ `POST /v1/ai/cloudbase/v1/chat/completions` 返回 **403 `AI_MODEL_NOT_SUPPORTED`**（`Unsupported model in group cloudbase`） |

**根因**：Agent 云函数（SCF，`x-cloudbase-upstream-type: Tencent-SCF_HTTP`）内部调用环境内置大模型时，模型组 `cloudbase` 未开通任何模型（`AGENT_MODEL` 指向的模型在当前环境不可用），导致 403。这**不是**我们代码、也不是 API Key 的问题——网关认证已通过，是 CloudBase 环境未开通「AI 大模型」能力。

**需要你在 CloudBase 控制台做的（代码侧无需改动）**：
1. 打开 CloudBase 控制台 → 该环境 → 「AI」→「大模型」页面，确认已开通至少一个模型（如 DeepSeek / 混元等）。
2. 记下控制台里**已开通模型的确切名称**（含版本后缀，例如 `deepseek-v3`、`hunyuan-turbos-latest`）。
3. 进入「AI - Agent」页面 → 该 Agent → 环境变量，把 `AGENT_MODEL` 改成上面那个确切名称（或确认 Agent 模板默认用的模型已在环境里开通）。
4. 若套餐本身不含 AI 大模型，需在控制台开通/购买对应 AI 能力。

改完告诉我，我再跑一次真实联调（应能看到 `engine=cloudbase`、`provider=cloudbase` 且返回人格化回复）。

## 8. 首次真实联调要检查的点

1. ✅ 启动日志显示 CloudBase Agent 可用，`/api/health.providers.cloudbase.configured=true`（已确认）。
2. ⏳ 待环境开通大模型后，用 `personaId=xiaolv`/`ayou`/`laozhou`/`custom` 各发一句，确认 `engine=cloudbase`、`provider=cloudbase`。
3. ⏳ CloudBase 截图里的 Agent 是 langchain-js 模板创建的；模板 `src/agent.js` 默认有一句 CloudBase 专家的 `systemPrompt`。若实测它压过我们的旅行/人格 system message，请在云函数代码中把内置 `systemPrompt` 改为中性的旅行搭子，**不要删除服务端传入的 system message**。这一步需等环境大模型开通后验证。

> 补充（2026-12-23 联调）：当前卡点已从「缺 Key」推进为「环境未开通大模型」（`AI_MODEL_NOT_SUPPORTED`），见 7.1 节。第 2、3 点需待大模型开通后才能验证。
