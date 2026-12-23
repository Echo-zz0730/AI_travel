// 统一 AI 网关：DeepSeek（主模型 deepseek-chat）→ 可选 GLM 备用 → 本地规则。
// 单一 finish() 结算；业务总超时 30s、守卫 38s；所有模型失败都不白屏。
// 该文件是 /api/chat 实际使用的网关；ai.js 保留为智谱 GLM 专用实现（可独立做备用与测试）。
import './load-env.js';
import { translate as translateAI, engines as legacyEngines, GLM_MODELS as DEFAULT_GLM_MODELS } from './ai.js';
import { reply as ruleReply, extractFacts } from '../share/persona.js';
import { mergeFacts } from '../share/memory.js';
import { buildSystemPrompt, resolvePersona, PERSONA_PROMPT_VERSION } from './persona-prompts.js';
import { factsToMemory } from './chat-contract.js';

export const DEEPSEEK_DEFAULT_MODEL = 'deepseek-chat';
export const DEEPSEEK_DEFAULT_BASE_URL = 'https://api.deepseek.com';
export const RETRY_BACKOFF_MS = Object.freeze([1000, 2000, 4000]);
export const MAX_RETRIES = 2;
export const BUSINESS_TIMEOUT_MS = 30000;
export const GUARD_TIMEOUT_MS = 38000;
export const ATTEMPT_TIMEOUT_MS = 7000;
export const OVERLOAD_COOLDOWN_MS = 30000;

function envNumber(name, fallback) {
  // 新变量 AI_* 优先；兼容原阶段 B 的 GLM_* 超时环境变量。
  for (const key of [name, name.replace(/^AI_/, 'GLM_')]) {
    const n = Number(process.env[key]);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return fallback;
}

function glmEnvModels() {
  const raw = process.env.ZHIPU_MODELS || process.env.GLM_MODELS || '';
  if (!raw) return DEFAULT_GLM_MODELS.slice();
  const list = String(raw).split(',').map((x) => x.trim()).filter((x) => x && x !== 'glm-4.5-flash');
  const uniq = [];
  for (const m of list) if (!uniq.includes(m)) uniq.push(m);
  return uniq.length ? uniq : DEFAULT_GLM_MODELS.slice();
}

function chatUrl(base) {
  const b = String(base || '').replace(/\/+$/, '');
  return /\/chat\/completions$/.test(b) ? b : b + '/chat/completions';
}

export function createAiGateway(options) {
  const opt = options || {};
  const deepseekKey = String(opt.deepseekApiKey !== undefined ? opt.deepseekApiKey : (process.env.DEEPSEEK_API_KEY || '')).trim();
  const deepseekBaseUrl = String(opt.deepseekBaseUrl || process.env.DEEPSEEK_BASE_URL || DEEPSEEK_DEFAULT_BASE_URL).replace(/\/+$/, '');
  const deepseekModel = String(opt.deepseekModel || process.env.DEEPSEEK_MODEL || DEEPSEEK_DEFAULT_MODEL).trim() || DEEPSEEK_DEFAULT_MODEL;
  const glmKey = String(opt.glmApiKey !== undefined ? opt.glmApiKey : (process.env.ZHIPU_API_KEY || process.env.ZHIPUAI_API_KEY || process.env.GLM_API_KEY || '')).trim();
  const glmBaseUrl = String(opt.glmBaseUrl || process.env.ZHIPU_BASE_URL || process.env.GLM_BASE_URL || 'https://open.bigmodel.cn/api/paas/v4').replace(/\/+$/, '');
  const glmModels = (Array.isArray(opt.glmModels) ? opt.glmModels.filter(Boolean) : glmEnvModels()).filter((m, i, a) => a.indexOf(m) === i && m !== 'glm-4.5-flash');
  const cfg = {
    fetchImpl: opt.fetchImpl || globalThis.fetch,
    sleep: opt.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms))),
    now: opt.now || (() => Date.now()),
    attemptTimeoutMs: Number(opt.attemptTimeoutMs !== undefined ? opt.attemptTimeoutMs : envNumber('AI_ATTEMPT_TIMEOUT_MS', ATTEMPT_TIMEOUT_MS)),
    businessTimeoutMs: Number(opt.businessTimeoutMs !== undefined ? opt.businessTimeoutMs : envNumber('AI_BUSINESS_TIMEOUT_MS', BUSINESS_TIMEOUT_MS)),
    guardTimeoutMs: Number(opt.guardTimeoutMs !== undefined ? opt.guardTimeoutMs : envNumber('AI_GUARD_TIMEOUT_MS', GUARD_TIMEOUT_MS)),
    maxRetries: Number(opt.maxRetries !== undefined ? opt.maxRetries : MAX_RETRIES),
    retryBackoffMs: Array.isArray(opt.retryBackoffMs) ? opt.retryBackoffMs.slice() : RETRY_BACKOFF_MS.slice(),
    overloadCooldownMs: Number(opt.overloadCooldownMs !== undefined ? opt.overloadCooldownMs : envNumber('AI_OVERLOAD_COOLDOWN_MS', OVERLOAD_COOLDOWN_MS)),
    logger: opt.logger || console,
    onFinish: typeof opt.onFinish === 'function' ? opt.onFinish : null
  };

  const theoretical = [{ provider: 'deepseek', model: deepseekModel, configured: !!deepseekKey }]
    .concat(glmModels.map((m) => ({ provider: 'zhipu', model: m, configured: !!glmKey })));
  const routeDefs = [];
  if (deepseekKey) routeDefs.push({ provider: 'deepseek', model: deepseekModel, apiKey: deepseekKey, baseUrl: deepseekBaseUrl, configured: true });
  if (glmKey) for (const m of glmModels) routeDefs.push({ provider: 'zhipu', model: m, apiKey: glmKey, baseUrl: glmBaseUrl, configured: true });
  const primaryProvider = deepseekKey ? 'deepseek' : (glmKey ? 'zhipu' : '');
  const modelChain = [deepseekModel].concat(glmModels, ['rule']);

  const states = new Map();
  let lastModelError = null;
  let lastRequest = null;

  function stateKey(r) { return r.provider + ':' + r.model; }
  function stateFor(r) { const k = stateKey(r); if (!states.has(k)) states.set(k, { cooldownUntil: 0, lastError: null }); return states.get(k); }
  function nowIso() { try { return new Date(cfg.now()).toISOString(); } catch (e) { return new Date().toISOString(); } }
  function cooldownRemaining(r) { const st = states.get(stateKey(r)); return st ? Math.max(0, Math.round(st.cooldownUntil - cfg.now())) : 0; }

  function redact(value) {
    let s = String(value === undefined || value === null ? '' : value);
    for (const key of [deepseekKey, glmKey, process.env.DEEPSEEK_API_KEY, process.env.ZHIPU_API_KEY]) {
      if (key) s = s.split(key).join('[redacted]');
    }
    s = s.replace(/Bearer\s+[A-Za-z0-9._~+\/=-]+/gi, 'Bearer [redacted]');
    return s.slice(0, 320);
  }

  function recordError(route, err) {
    const rec = {
      provider: route.provider, model: route.model,
      kind: String(err.kind || 'error'), code: String(err.code === undefined ? '' : err.code),
      status: Number(err.status) || 0, message: redact(err.message || ''), at: nowIso()
    };
    lastModelError = rec;
    stateFor(route).lastError = rec;
    return rec;
  }

  function availableRoutes() { return routeDefs.filter((r) => cooldownRemaining(r) <= 0); }

  function modelStates() {
    return theoretical.map((r) => {
      const st = stateFor(r); const remain = cooldownRemaining(r);
      return {
        id: r.model, provider: r.provider, configured: r.configured,
        available: r.configured && remain <= 0, cooldownRemainingMs: remain,
        cooldownUntil: remain > 0 ? new Date(st.cooldownUntil).toISOString() : null,
        lastError: st.lastError ? Object.assign({}, st.lastError) : null
      };
    });
  }

  function health() {
    const avail = availableRoutes().map((r) => r.model);
    const dsState = theoretical.find((r) => r.provider === 'deepseek');
    const dsRemain = cooldownRemaining(dsState);
    const glmAvail = availableRoutes().filter((r) => r.provider === 'zhipu').map((r) => r.model);
    return {
      model: avail.length ? 'available' : 'unavailable',
      models: avail, availableModels: avail,
      configured: !!(deepseekKey || glmKey), primaryProvider: 'deepseek',
      providers: {
        deepseek: { configured: !!deepseekKey, model: deepseekModel, available: !!deepseekKey && dsRemain <= 0, cooldownRemainingMs: dsRemain },
        glm: { configured: !!glmKey, models: glmModels.slice(), available: glmAvail, optional: true }
      },
      modelChain: modelChain.slice(), modelStates: modelStates(),
      lastModelError: lastModelError ? Object.assign({}, lastModelError) : null,
      modelRetryPolicy: { maxRetries: cfg.maxRetries, backoffMs: cfg.retryBackoffMs.slice(0, Math.max(0, cfg.maxRetries)), businessTimeoutMs: cfg.businessTimeoutMs, guardTimeoutMs: cfg.guardTimeoutMs, attemptTimeoutMs: cfg.attemptTimeoutMs, overloadCooldownMs: cfg.overloadCooldownMs },
      lastChat: lastRequest ? Object.assign({}, lastRequest) : null,
      personaPromptVersion: PERSONA_PROMPT_VERSION
    };
  }

  function engines() {
    const avail = availableRoutes();
    let chat = 'rule';
    if (avail.length) {
      const first = avail[0];
      chat = (first.provider === 'deepseek' ? 'deepseek:' : 'zhipu:') + first.model;
    }
    let translateEngine = 'offline';
    try { translateEngine = legacyEngines().translate; } catch (e) { /* keep offline */ }
    return { chat, translate: translateEngine, fallback: true, chain: modelChain.slice(), local: 'rule', primaryProvider: 'deepseek' };
  }

  function classifyHttp(status, json, raw) {
    const root = json && typeof json === 'object' ? json : {};
    const inner = root.error && typeof root.error === 'object' ? root.error : root;
    const code = inner.code !== undefined ? inner.code : (root.code !== undefined ? root.code : '');
    const type = inner.type !== undefined ? inner.type : (root.type !== undefined ? root.type : '');
    const message = inner.message !== undefined ? inner.message : (root.message !== undefined ? root.message : (root.msg !== undefined ? root.msg : raw));
    const hay = [code, type, message, raw].join(' ');
    const overloaded = String(code) === '1305' || /overloaded_error/i.test(hay);
    const base = { code: String(code || (overloaded ? '1305' : '')), type: String(type || ''), status, message: redact(message || ('HTTP ' + status)) };
    if (overloaded) return Object.assign(base, { kind: 'overloaded', retryable: false, overloaded: true });
    if (status === 429 || status >= 500) return Object.assign(base, { kind: 'http_retryable', retryable: true });
    return Object.assign(base, { kind: 'http_non_retryable', retryable: false });
  }

  async function callOnce(route, bodyMessages, outerSignal) {
    if (outerSignal.aborted) return { ok: false, error: { kind: 'timeout', code: 'business_timeout', status: 0, message: '请求已达业务总时限', retryable: false } };
    const ctrl = new AbortController();
    let timeoutHit = false;
    const timer = setTimeout(() => { timeoutHit = true; ctrl.abort(); }, cfg.attemptTimeoutMs);
    const onOuterAbort = () => { clearTimeout(timer); ctrl.abort(); };
    outerSignal.addEventListener('abort', onOuterAbort, { once: true });
    try {
      const body = { model: route.model, messages: bodyMessages, stream: false, temperature: route.provider === 'deepseek' ? 0.75 : 0.85, max_tokens: route.provider === 'deepseek' ? 400 : 300 };
      const res = await cfg.fetchImpl(chatUrl(route.baseUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + route.apiKey },
        body: JSON.stringify(body),
        signal: ctrl.signal
      });
      const raw = await res.text();
      let json = null;
      try { json = raw ? JSON.parse(raw) : null; } catch (e) { json = null; }
      if (!res.ok) return { ok: false, error: classifyHttp(res.status, json, raw) };
      const choice = json && json.choices && json.choices[0];
      let content = choice && choice.message ? choice.message.content : (choice ? choice.text : '');
      if (Array.isArray(content)) content = content.map((x) => typeof x === 'string' ? x : (x && x.text ? x.text : '')).join('');
      if (typeof content !== 'string' || !content.trim()) {
        return { ok: false, error: { kind: 'empty_completion', code: 'empty_completion', status: res.status || 200, message: '模型返回空内容', retryable: false } };
      }
      return { ok: true, text: content.trim().slice(0, 500), usage: json && json.usage ? json.usage : null };
    } catch (err) {
      if (outerSignal.aborted) return { ok: false, error: { kind: 'timeout', code: 'business_timeout', status: 0, message: '请求已达业务总时限', retryable: false } };
      if (timeoutHit) return { ok: false, error: { kind: 'timeout', code: 'attempt_timeout', status: 0, message: '单次模型请求超时 ' + cfg.attemptTimeoutMs + 'ms', retryable: true } };
      return { ok: false, error: { kind: 'network', code: (err && err.name) || 'network_error', status: 0, message: redact((err && err.message) || '网络请求失败'), retryable: true } };
    } finally {
      clearTimeout(timer);
      outerSignal.removeEventListener('abort', onOuterAbort);
    }
  }

  async function attemptRoute(route, bodyMessages, outerSignal, run) {
    let attemptNo = 1;
    while (true) {
      if (outerSignal.aborted) return { ok: false };
      run.currentRoute = route;
      const one = await callOnce(route, bodyMessages, outerSignal);
      if (one.ok) {
        run.attempts.push({ provider: route.provider, model: route.model, attempt: attemptNo, ok: true });
        stateFor(route).lastSuccessAt = nowIso();
        return one;
      }
      const err = one.error || { kind: 'unknown', code: '', status: 0, message: '未知错误', retryable: false };
      const rec = recordError(route, err);
      const attemptRecord = { provider: route.provider, model: route.model, attempt: attemptNo, ok: false, error: { kind: rec.kind, code: rec.code, status: rec.status } };
      run.attempts.push(attemptRecord);
      if (err.overloaded) {
        stateFor(route).cooldownUntil = cfg.now() + cfg.overloadCooldownMs;
        attemptRecord.cooldownMs = cfg.overloadCooldownMs;
        return { ok: false, overloaded: true };
      }
      if (outerSignal.aborted) return { ok: false };
      if (!err.retryable) return { ok: false };
      if (run.retryCount >= cfg.maxRetries) return { ok: false };
      const wait = Number(cfg.retryBackoffMs[run.retryCount] !== undefined ? cfg.retryBackoffMs[run.retryCount] : cfg.retryBackoffMs[cfg.retryBackoffMs.length - 1]) || 0;
      run.retryCount += 1;
      run.retryWaits.push(wait);
      try { if (cfg.logger && typeof cfg.logger.warn === 'function') cfg.logger.warn('[ai] retry provider=' + route.provider + ' model=' + route.model + ' wait=' + wait + 'ms reason=' + rec.kind + '/' + rec.code); } catch (e) { /* ignore */ }
      await cfg.sleep(wait);
      if (outerSignal.aborted) return { ok: false };
      attemptNo += 1;
    }
  }

  async function runChain(bodyMessages, outerSignal, run) {
    for (const route of routeDefs) {
      if (outerSignal.aborted) return { ok: false, reason: 'business_timeout' };
      if (cooldownRemaining(route) > 0) {
        run.attempts.push({ provider: route.provider, model: route.model, attempt: 0, ok: false, skipped: 'cooldown' });
        continue;
      }
      const one = await attemptRoute(route, bodyMessages, outerSignal, run);
      if (one.ok) return { ok: true, text: one.text, route, usage: one.usage || null };
    }
    return { ok: false, reason: 'models_failed' };
  }

  function compactAttempts(run) {
    return run.attempts.map((a) => a.skipped
      ? { provider: a.provider, model: a.model, skipped: a.skipped }
      : Object.assign({ provider: a.provider, model: a.model, attempt: a.attempt, ok: a.ok }, a.error ? { error: a.error } : {}, a.cooldownMs !== undefined ? { cooldownMs: a.cooldownMs } : {}));
  }

  function chat(input) {
    const inp = input || {};
    const rawPersonaId = inp.personaKey || (inp.persona && inp.persona.id) || inp.personaId || 'gentle';
    const isCustomPersona = inp.personaKey === 'custom' || (inp.persona && (inp.persona.id === 'custom' || inp.persona.style === 'custom'));
    const resolved = resolvePersona({ personaId: rawPersonaId, customPersona: isCustomPersona ? inp.persona : null });
    const persona = inp.persona || resolved.localPersona;
    const messages = Array.isArray(inp.messages) ? inp.messages : [];
    const facts = inp.facts && typeof inp.facts === 'object' ? inp.facts : {};
    const lastUser = [...messages].reverse().find((m) => m && m.role === 'user');
    const mergedRaw = mergeFacts(facts, extractFacts(lastUser ? (lastUser.text !== undefined ? lastUser.text : (lastUser.content || '')) : ''));
    const merged = {};
    for (const key of Object.keys(mergedRaw)) {
      const v = mergedRaw[key];
      if (v === undefined || v === null || v === '') continue;
      if (Array.isArray(v) && v.length === 0) continue;
      merged[key] = v;
    }
    const base = ruleReply({ persona, messages, facts: merged });
    const started = cfg.now();
    const ctrl = new AbortController();
    const run = { attempts: [], retryCount: 0, retryWaits: [], currentRoute: null };
    const finalPersonaId = inp.personaId || resolved.publicId;
    const finalPersonaName = inp.personaName || resolved.name;
    let settled = false;
    let businessTimer = null;
    let guardTimer = null;
    let resolveOut = null;

    function finish(outcome) {
      if (settled) return;
      settled = true;
      if (businessTimer) clearTimeout(businessTimer);
      if (guardTimer) clearTimeout(guardTimer);
      try { ctrl.abort(); } catch (e) { /* ignore */ }
      const latency = Math.max(0, Math.round(cfg.now() - started));
      let result;
      if (outcome && outcome.ok && outcome.route) {
        const route = outcome.route;
        let note = '';
        if (route.provider !== primaryProvider) note = 'DeepSeek 暂不可用，已切换模型：' + route.model;
        else if (run.retryCount > 0) note = '已重试 ' + run.retryCount + ' 次后恢复';
        result = {
          reply: outcome.text, engine: route.model, model: route.model, provider: route.provider,
          intent: base.intent, tags: base.tags, facts: merged, note,
          latency_ms: latency, retry_count: run.retryCount, attempts: compactAttempts(run),
          personaId: finalPersonaId, personaName: finalPersonaName,
          fallbackUsed: route.provider !== primaryProvider, fallbackFrom: route.provider !== primaryProvider ? primaryProvider : ''
        };
        if (outcome.usage) result.usage = outcome.usage;
      } else {
        const noKey = outcome && outcome.reason === 'no_key';
        result = {
          reply: noKey ? base.text : base.text + '（大模型暂时连不上，我先按经验答你）',
          engine: 'rule', model: 'rule', provider: 'rule', intent: base.intent, tags: base.tags, facts: merged,
          note: noKey ? '未配置模型，已回落本地规则' : '已回落本地规则',
          latency_ms: latency, retry_count: run.retryCount, attempts: compactAttempts(run),
          personaId: finalPersonaId, personaName: finalPersonaName,
          fallbackUsed: !noKey, fallbackFrom: primaryProvider || ''
        };
      }
      result.memory = factsToMemory(merged);
      lastRequest = {
        provider: result.provider, model: result.engine, latencyMs: latency, retry_count: run.retryCount,
        outcome: outcome && outcome.ok ? 'model' : 'local', note: result.note,
        fallbackUsed: result.fallbackUsed, at: nowIso()
      };
      try {
        if (cfg.logger && typeof cfg.logger.info === 'function') {
          cfg.logger.info('[ai] ' + JSON.stringify({ provider: result.provider, model: lastRequest.model, latency: latency, retry_count: run.retryCount, outcome: lastRequest.outcome }));
        }
      } catch (e) { /* ignore */ }
      try { if (cfg.onFinish) cfg.onFinish(result); } catch (e) { /* ignore */ }
      resolveOut(result);
    }

    return new Promise((resolve) => {
      resolveOut = resolve;
      businessTimer = setTimeout(() => {
        if (settled) return;
        ctrl.abort();
        const route = run.currentRoute || routeDefs[0] || { provider: 'deepseek', model: deepseekModel };
        recordError(route, { kind: 'timeout', code: 'business_timeout', status: 0, message: '业务总超时 ' + cfg.businessTimeoutMs + 'ms' });
        finish({ ok: false, reason: 'business_timeout' });
      }, cfg.businessTimeoutMs);
      guardTimer = setTimeout(() => { finish({ ok: false, reason: 'guard_timeout' }); }, cfg.guardTimeoutMs);

      if (!deepseekKey && !glmKey) { finish({ ok: false, reason: 'no_key' }); return; }
      if (!routeDefs.length) { finish({ ok: false, reason: 'no_key' }); return; }

      const systemPrompt = inp.systemPrompt || buildSystemPrompt(resolved, facts);
      const history = [];
      for (const m of messages.slice(-12)) {
        if (!m) continue;
        const role = (m.role === 'ai' || m.role === 'assistant') ? 'assistant' : (m.role === 'user' ? 'user' : '');
        if (!role) continue;
        const content = String(m.text !== undefined ? m.text : (m.content || '')).trim().slice(0, 1000);
        if (content) history.push({ role, content });
      }
      const bodyMessages = [{ role: 'system', content: systemPrompt }].concat(history);
      Promise.resolve().then(() => runChain(bodyMessages, ctrl.signal, run)).then((out) => {
        if (settled) return;
        if (out && out.ok) finish({ ok: true, text: out.text, route: out.route, usage: out.usage });
        else finish({ ok: false, reason: out && out.reason ? out.reason : 'models_failed' });
      }).catch((err) => {
        if (settled) return;
        const route = run.currentRoute || routeDefs[0] || { provider: 'deepseek', model: deepseekModel };
        recordError(route, { kind: 'unexpected', code: 'unexpected_error', status: 0, message: String(err && err.message) });
        finish({ ok: false, reason: 'unexpected' });
      });
    });
  }

  return { chat, engines, health, availableModels: () => availableRoutes().map((r) => r.model), modelStates };
}

const defaultGateway = createAiGateway();

export function engines() { return defaultGateway.engines(); }
export function health() { return defaultGateway.health(); }
export function chat(input) { return defaultGateway.chat(input); }
export async function translate(input) { return translateAI(input); }
