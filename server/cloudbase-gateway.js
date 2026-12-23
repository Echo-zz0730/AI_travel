// 腾讯云开发 CloudBase Agent（HTTP 云函数 + AG-UI 协议）网关。
// 主入口：/v1/aibot/bots/:agentId/send-message，服务端 Bearer API Key，SSE 流解析。
// 不把 API Key 写入仓库；密钥由项目外的 ~/.ai-travel/cloudbase.env 或系统环境变量提供。
import './load-env.js';
import { randomUUID, createHash } from 'node:crypto';
import { reply as ruleReply, extractFacts } from '../share/persona.js';
import { mergeFacts } from '../share/memory.js';
import { PERSONA_PROMPT_VERSION } from './persona-prompts.js';
import { translate as translateAI, engines as legacyEngines } from './ai-gateway.js';

export const CLOUDBASE_MODEL = 'cloudbase-agent';
export const CLOUDBASE_BUSINESS_TIMEOUT_MS = 30000;
export const CLOUDBASE_GUARD_TIMEOUT_MS = 38000;

function envNumber(name, fallback) {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}
function sha256(s) { return createHash('sha256').update(String(s)).digest('hex'); }
function extractError(raw, status) {
  try {
    const j = JSON.parse(raw);
    const e = j && j.error;
    if (e && typeof e === 'object') return e.message || e.code || raw;
    return j.message || j.msg || (typeof e === 'string' ? e : '') || raw || ('HTTP ' + status);
  } catch (e) { return raw || ('HTTP ' + status); }
}

export function createCloudBaseGateway(options) {
  const opt = options || {};
  const apiKey = String(opt.apiKey !== undefined ? opt.apiKey : (process.env.CLOUDBASE_API_KEY || '')).trim();
  const envId = String(opt.envId !== undefined ? opt.envId : (process.env.CLOUDBASE_ENV_ID || '')).trim();
  const agentId = String(opt.agentId !== undefined ? opt.agentId : (process.env.CLOUDBASE_AGENT_ID || '')).trim();
  const endpointOverride = String(opt.endpoint !== undefined ? opt.endpoint : (process.env.CLOUDBASE_AGENT_ENDPOINT || '')).trim();
  const cfg = {
    fetchImpl: opt.fetchImpl || globalThis.fetch,
    now: opt.now || (() => Date.now()),
    businessTimeoutMs: Number(opt.businessTimeoutMs !== undefined ? opt.businessTimeoutMs : envNumber('CLOUDBASE_BUSINESS_TIMEOUT_MS', CLOUDBASE_BUSINESS_TIMEOUT_MS)),
    guardTimeoutMs: Number(opt.guardTimeoutMs !== undefined ? opt.guardTimeoutMs : envNumber('CLOUDBASE_GUARD_TIMEOUT_MS', CLOUDBASE_GUARD_TIMEOUT_MS)),
    logger: opt.logger || console,
    onFinish: typeof opt.onFinish === 'function' ? opt.onFinish : null
  };
  const endpoint = endpointOverride || (envId && agentId ? 'https://' + envId + '.api.tcloudbasegateway.com/v1/aibot/bots/' + encodeURIComponent(agentId) + '/send-message' : '');
  const configured = !!(apiKey && endpoint);
  const modelName = agentId || CLOUDBASE_MODEL;
  let lastModelError = null;
  let lastChat = null;

  function nowIso() { try { return new Date(cfg.now()).toISOString(); } catch (e) { return new Date().toISOString(); } }
  function redact(value) {
    let s = String(value === undefined || value === null ? '' : value);
    if (apiKey) s = s.split(apiKey).join('[redacted]');
    s = s.replace(/Bearer\s+[A-Za-z0-9._~+\/=-]+/gi, 'Bearer [redacted]');
    return s.slice(0, 320);
  }
  function recordError(kind, code, status, message) {
    lastModelError = { provider: 'cloudbase', model: CLOUDBASE_MODEL, agentId: agentId || '', kind: String(kind || 'error'), code: String(code || ''), status: Number(status) || 0, message: redact(message || ''), at: nowIso() };
    return lastModelError;
  }
  function translateEngines() { try { return legacyEngines().translate || 'offline'; } catch (e) { return 'offline'; } }

  function health() {
    return {
      model: configured ? 'available' : 'unavailable',
      models: configured ? [modelName] : [], availableModels: configured ? [modelName] : [],
      configured, primaryProvider: 'cloudbase',
      providers: {
        cloudbase: { configured, available: configured, agentId: agentId || '', envId: envId || '', model: modelName, protocol: 'ag-ui', transport: 'sse' }
      },
      modelChain: ['cloudbase-agent', 'rule'],
      modelStates: [{ id: CLOUDBASE_MODEL, provider: 'cloudbase', configured, available: configured, cooldownRemainingMs: 0, cooldownUntil: null, lastError: lastModelError ? Object.assign({}, lastModelError) : null }],
      lastModelError: lastModelError ? Object.assign({}, lastModelError) : null,
      modelRetryPolicy: { maxRetries: 0, stream: true, businessTimeoutMs: cfg.businessTimeoutMs, guardTimeoutMs: cfg.guardTimeoutMs },
      lastChat: lastChat ? Object.assign({}, lastChat) : null,
      personaPromptVersion: PERSONA_PROMPT_VERSION,
      agentId: agentId || ''
    };
  }
  function engines() {
    return { chat: configured ? 'cloudbase:' + modelName : 'rule', translate: translateEngines(), fallback: true, chain: ['cloudbase-agent', 'rule'], local: 'rule', primaryProvider: 'cloudbase', protocol: 'ag-ui' };
  }
  function availableModels() { return configured ? [modelName] : []; }

  function deriveThreadId(input) {
    const raw = String(input.threadId || input.deviceId || '').trim();
    const pkey = String(input.personaKey || (input.persona && input.persona.id) || 'general');
    if (raw) return 'travel-' + sha256('cloudbase-thread|' + raw + '|' + pkey).slice(0, 32);
    return 'travel-' + randomUUID();
  }

  function buildAguiPayload(input, threadId, runId) {
    const messages = Array.isArray(input.messages) ? input.messages : [];
    const list = [];
    const prompt = String(input.systemPrompt || '').slice(0, 16000);
    if (prompt) list.push({ id: 'travel-persona-system', role: 'system', content: prompt });
    for (const m of messages.slice(-20)) {
      if (!m) continue;
      const role = (m.role === 'assistant' || m.role === 'ai') ? 'assistant' : (m.role === 'user' ? 'user' : '');
      if (!role) continue;
      const content = String(m.text !== undefined ? m.text : (m.content || '')).trim().slice(0, 2000);
      if (!content) continue;
      list.push({ id: 'travel-m-' + sha256(role + '|' + content).slice(0, 20), role, content });
    }
    return {
      threadId, runId, messages: list, tools: [], context: [], state: {}, forwardedProps: {}
    };
  }

  async function runCloudBase(input, signal, run) {
    const threadId = deriveThreadId(input);
    const runId = 'run-' + randomUUID();
    run.threadId = threadId;
    run.runId = runId;
    const body = buildAguiPayload(input, threadId, runId);
    let res;
    try {
      res = await cfg.fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'text/event-stream', 'Authorization': 'Bearer ' + apiKey },
        body: JSON.stringify(body), signal
      });
    } catch (err) {
      if (signal && signal.aborted) return { ok: false, kind: 'timeout', code: 'aborted', status: 0, message: '请求被超时取消', threadId, runId };
      return { ok: false, kind: 'network', code: (err && err.name) || 'network_error', status: 0, message: (err && err.message) || 'CloudBase 请求失败', threadId, runId };
    }
    if (!res || !res.ok) {
      let raw = '';
      try { raw = res && typeof res.text === 'function' ? await res.text() : ''; } catch (e) { raw = ''; }
      const status = res ? Number(res.status) || 0 : 0;
      return { ok: false, kind: status === 401 || status === 403 ? 'auth' : 'http', code: status ? 'http_' + status : 'no_response', status, message: extractError(raw, status), threadId, runId };
    }
    if (!res.body || typeof res.body.getReader !== 'function') {
      return { ok: false, kind: 'empty_stream', code: 'no_stream_body', status: res.status || 200, message: 'CloudBase 未返回可读 SSE 流', threadId, runId };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let dataLines = [];
    let eventName = '';
    let reply = '';
    let eventCount = 0;
    let toolCalls = 0;
    let parseErrors = 0;
    let runError = null;
    let finished = false;

    function dispatch() {
      const payload = dataLines.join('\n').trim();
      dataLines = [];
      eventName = '';
      if (!payload || payload === '[DONE]') return;
      let ev;
      try { ev = JSON.parse(payload); } catch (e) { parseErrors += 1; return; }
      eventCount += 1;
      const type = String(ev.type || '');
      if (type === 'TEXT_MESSAGE_CONTENT') { if (typeof ev.delta === 'string') reply += ev.delta; }
      else if (type === 'RUN_ERROR') { runError = { code: String(ev.code || 'run_error'), message: String(ev.message || 'Agent 运行错误') }; finished = true; }
      else if (type === 'RUN_FINISHED') { finished = true; }
      else if (type === 'TOOL_CALL_START' || type === 'TOOL_CALL_END') { toolCalls += 1; }
    }
    function handleLine(rawLine) {
      const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
      if (line === '') { dispatch(); return; }
      if (line.startsWith(':')) return;
      if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
      else if (line.startsWith('event:')) eventName = line.slice(6).trim();
    }
    try {
      while (!finished) {
        const part = await reader.read();
        if (part.done) break;
        buffer += decoder.decode(part.value, { stream: true });
        let nl;
        while (!finished && (nl = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, nl); buffer = buffer.slice(nl + 1); handleLine(line);
        }
      }
      if (!finished) {
        buffer += decoder.decode();
        if (buffer) handleLine(buffer);
        dispatch();
      } else {
        try { await reader.cancel(); } catch (e) { /* ignore */ }
      }
    } catch (err) {
      if (signal && signal.aborted) return { ok: false, kind: 'timeout', code: 'aborted', status: 0, message: '请求被超时取消', threadId, runId };
      return { ok: false, kind: 'stream', code: (err && err.name) || 'stream_error', status: 0, message: (err && err.message) || '读取 SSE 流失败', threadId, runId };
    }

    if (runError) return { ok: false, kind: 'agent_error', code: runError.code, status: 200, message: runError.message, threadId, runId, eventCount };
    const text = reply.trim();
    if (!text) return { ok: false, kind: parseErrors ? 'invalid_stream' : 'empty_response', code: parseErrors ? 'invalid_stream' : 'empty_response', status: 200, message: 'CloudBase Agent 未返回文本（eventCount=' + eventCount + ', parseErrors=' + parseErrors + '）', threadId, runId, eventCount };
    return { ok: true, reply: text.slice(0, 2000), threadId, runId, eventCount, toolCalls, streamFinished: finished };
  }

  function chat(input) {
    const inp = input || {};
    const messages = Array.isArray(inp.messages) ? inp.messages : [];
    const facts = inp.facts && typeof inp.facts === 'object' ? inp.facts : {};
    const lastUser = [...messages].reverse().find((m) => m && m.role === 'user');
    const mergedRaw = mergeFacts(facts, extractFacts(lastUser ? (lastUser.text !== undefined ? lastUser.text : (lastUser.content || '')) : ''));
    const merged = {};
    for (const k of Object.keys(mergedRaw)) { const v = mergedRaw[k]; if (v === undefined || v === null || v === '') continue; if (Array.isArray(v) && !v.length) continue; merged[k] = v; }
    const base = ruleReply({ persona: inp.persona || { id: inp.personaId || 'gentle' }, messages, facts: merged });
    const started = cfg.now();
    const ctrl = new AbortController();
    const run = { threadId: '', runId: '', eventCount: 0 };
    const finalPersonaId = inp.personaId || inp.personaName && inp.personaId || (inp.persona && inp.persona.id) || 'gentle';
    const finalPersonaName = inp.personaName || (inp.persona && inp.persona.name) || '';
    let settled = false, businessTimer = null, guardTimer = null, resolveOut = null;

    function finish(outcome) {
      if (settled) return;
      settled = true;
      if (businessTimer) clearTimeout(businessTimer);
      if (guardTimer) clearTimeout(guardTimer);
      try { ctrl.abort(); } catch (e) { /* ignore */ }
      const latency = Math.max(0, Math.round(cfg.now() - started));
      let result;
      if (outcome && outcome.ok) {
        result = {
          reply: outcome.reply, engine: 'cloudbase', model: modelName, provider: 'cloudbase', agentId: agentId || '',
          intent: base.intent, tags: base.tags, facts: merged, note: outcome.note || '',
          latency_ms: latency, retry_count: 0, attempts: [{ provider: 'cloudbase', model: modelName, attempt: 1, ok: true, eventCount: outcome.eventCount || 0 }],
          personaId: finalPersonaId, personaName: finalPersonaName, threadId: outcome.threadId || run.threadId, runId: outcome.runId || run.runId, fallbackUsed: false, fallbackFrom: ''
        };
      } else {
        const noKey = outcome && outcome.reason === 'no_key';
        result = {
          reply: noKey ? base.text : base.text + '（云开发 Agent 暂时连不上，我先按经验答你）',
          engine: 'rule', model: 'rule', provider: 'rule', intent: base.intent, tags: base.tags, facts: merged,
          note: noKey ? '未配置模型，已回落本地规则' : '已回落本地规则', latency_ms: latency, retry_count: 0,
          attempts: configured ? [{ provider: 'cloudbase', model: modelName, attempt: 1, ok: false, error: { kind: (outcome && outcome.kind) || 'error', code: (outcome && outcome.code) || '', status: (outcome && outcome.status) || 0 } }] : [],
          personaId: finalPersonaId, personaName: finalPersonaName, threadId: run.threadId || '', runId: run.runId || '', fallbackUsed: configured, fallbackFrom: configured ? 'cloudbase' : ''
        };
      }
      result.memory = memoryOf(merged);
      lastChat = { provider: result.provider, model: result.engine === 'rule' ? 'rule' : modelName, latencyMs: latency, retry_count: 0, outcome: outcome && outcome.ok ? 'model' : 'local', note: result.note, fallbackUsed: result.fallbackUsed, agentId: agentId || '', at: nowIso() };
      try { if (cfg.logger && cfg.logger.info) cfg.logger.info('[ai] ' + JSON.stringify({ provider: result.provider, model: lastChat.model, latency, retry_count: 0, outcome: lastChat.outcome })); } catch (e) { /* ignore */ }
      try { if (cfg.onFinish) cfg.onFinish(result); } catch (e) { /* ignore */ }
      resolveOut(result);
    }

    return new Promise((resolve) => {
      resolveOut = resolve;
      if (!configured) { finish({ ok: false, reason: 'no_key' }); return; }
      businessTimer = setTimeout(() => {
        if (settled) return;
        ctrl.abort();
        recordError('timeout', 'business_timeout', 0, '业务总超时 ' + cfg.businessTimeoutMs + 'ms');
        finish({ ok: false, reason: 'business_timeout', kind: 'timeout', code: 'business_timeout', status: 0 });
      }, cfg.businessTimeoutMs);
      guardTimer = setTimeout(() => {
        if (settled) return;
        ctrl.abort();
        finish({ ok: false, reason: 'guard_timeout', kind: 'timeout', code: 'guard_timeout', status: 0 });
      }, cfg.guardTimeoutMs);
      Promise.resolve().then(() => runCloudBase(inp, ctrl.signal, run)).then((out) => {
        if (settled) return;
        if (out && out.ok) {
          finish(out);
          return;
        }
        const failure = out || { ok: false, kind: 'unknown', code: 'unknown', status: 0, message: '云开发 Agent 调用失败' };
        recordError(failure.kind || 'error', failure.code || 'error', failure.status || 0, failure.message || '');
        finish(failure);
      }).catch((err) => {
        if (settled) return;
        recordError('unexpected', 'unexpected_error', 0, (err && err.message) || String(err));
        finish({ ok: false, reason: 'unexpected' });
      });
    });
  }

  return { chat, health, engines, availableModels, configured: () => configured, endpoint: () => endpoint };
}

function memoryOf(facts) {
  const f = facts || {};
  return { destination: f.destination || '', days: f.days || 0, budget: f.budget || 0, companions: f.companion || '', preferences: Array.isArray(f.prefs) ? f.prefs.slice() : [] };
}

const defaultGateway = createCloudBaseGateway();
export function chat(input) { return defaultGateway.chat(input); }
export function health() { return defaultGateway.health(); }
export function engines() { return defaultGateway.engines(); }
export function availableModels() { return defaultGateway.availableModels(); }
export async function translate(input) { return translateAI(input); }
