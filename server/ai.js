// 阶段 B 的智谱 GLM 专用网关（现保留为可选备用与历史测试；当前主入口是 server/ai-gateway.js）。
// 原能力：GLM 多模型降级 + 指数退避重试 + 单模型冷却 + 本地规则兜底。
// 任何模型故障都不会让主链路失败：业务 30 秒超时、守卫 38 秒，所有路径只经 finish() 结算一次。
import { reply as ruleReply, normalizePersona, extractFacts } from '../share/persona.js';
import { translateOffline } from '../share/translate.js';
import { summarizeFacts } from '../share/memory.js';
import { CITY_KNOWLEDGE } from '../share/data/knowledge.js';

export const GLM_MODELS = Object.freeze(['glm-4-flash-250414', 'glm-4.7-flash', 'glm-4-air']);
export const RETRY_BACKOFF_MS = Object.freeze([1000, 2000, 4000]);
export const MAX_RETRIES = 2;
export const BUSINESS_TIMEOUT_MS = 30000;
export const GUARD_TIMEOUT_MS = 38000;
export const ATTEMPT_TIMEOUT_MS = 7000;
export const OVERLOAD_COOLDOWN_MS = 30000;

const BAIDU_APPID = process.env.BAIDU_APPID || '';
const BAIDU_KEY = process.env.BAIDU_KEY || '';

function envModels() {
  const raw = process.env.ZHIPU_MODELS || process.env.GLM_MODELS || '';
  if (!raw) return GLM_MODELS.slice();
  const list = String(raw).split(',').map((x) => x.trim()).filter((x) => x && x !== 'glm-4.5-flash');
  const uniq = [];
  for (const m of list) if (!uniq.includes(m)) uniq.push(m);
  return uniq.length ? uniq : GLM_MODELS.slice();
}

function envNumber(name, fallback) {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function createGlmGateway(options) {
  const opt = options || {};
  const cfg = {
    apiKey: String(opt.apiKey !== undefined ? opt.apiKey : (process.env.ZHIPU_API_KEY || process.env.ZHIPUAI_API_KEY || process.env.GLM_API_KEY || '')).trim(),
    baseUrl: String(opt.baseUrl || process.env.ZHIPU_BASE_URL || process.env.GLM_BASE_URL || 'https://open.bigmodel.cn/api/paas/v4').replace(/\/+$/, ''),
    models: (Array.isArray(opt.models) ? opt.models.filter(Boolean) : envModels()).filter((m, i, a) => a.indexOf(m) === i && m !== 'glm-4.5-flash'),
    fetchImpl: opt.fetchImpl || globalThis.fetch,
    sleep: opt.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms))),
    now: opt.now || (() => Date.now()),
    attemptTimeoutMs: Number(opt.attemptTimeoutMs !== undefined ? opt.attemptTimeoutMs : envNumber('GLM_ATTEMPT_TIMEOUT_MS', ATTEMPT_TIMEOUT_MS)),
    businessTimeoutMs: Number(opt.businessTimeoutMs !== undefined ? opt.businessTimeoutMs : envNumber('GLM_BUSINESS_TIMEOUT_MS', BUSINESS_TIMEOUT_MS)),
    guardTimeoutMs: Number(opt.guardTimeoutMs !== undefined ? opt.guardTimeoutMs : envNumber('GLM_GUARD_TIMEOUT_MS', GUARD_TIMEOUT_MS)),
    maxRetries: Number(opt.maxRetries !== undefined ? opt.maxRetries : MAX_RETRIES),
    retryBackoffMs: Array.isArray(opt.retryBackoffMs) ? opt.retryBackoffMs.slice() : RETRY_BACKOFF_MS.slice(),
    overloadCooldownMs: Number(opt.overloadCooldownMs !== undefined ? opt.overloadCooldownMs : envNumber('GLM_OVERLOAD_COOLDOWN_MS', OVERLOAD_COOLDOWN_MS)),
    logger: opt.logger || console,
    onFinish: typeof opt.onFinish === 'function' ? opt.onFinish : null
  };

  const states = new Map();
  let lastModelError = null;
  let lastRequest = null;

  function stateFor(model) {
    if (!states.has(model)) states.set(model, { cooldownUntil: 0, lastError: null });
    return states.get(model);
  }

  function nowIso() {
    try { return new Date(cfg.now()).toISOString(); } catch (e) { return new Date().toISOString(); }
  }

  function redact(value) {
    let s = String(value === undefined || value === null ? '' : value);
    if (cfg.apiKey) s = s.split(cfg.apiKey).join('[redacted]');
    s = s.replace(/Bearer\s+[A-Za-z0-9._~+\/=-]+/gi, 'Bearer [redacted]');
    return s.slice(0, 320);
  }

  function recordError(info) {
    const rec = {
      model: String(info.model || ''),
      kind: String(info.kind || 'error'),
      code: String(info.code === undefined ? '' : info.code),
      status: Number(info.status) || 0,
      message: redact(info.message || ''),
      at: nowIso()
    };
    lastModelError = rec;
    if (rec.model) stateFor(rec.model).lastError = rec;
    return rec;
  }

  function cooldownRemaining(model) {
    const st = states.get(model);
    return st ? Math.max(0, Math.round(st.cooldownUntil - cfg.now())) : 0;
  }

  function availableModels() {
    if (!cfg.apiKey) return [];
    return cfg.models.filter((model) => cooldownRemaining(model) <= 0);
  }

  function modelStates() {
    return cfg.models.map((model) => {
      const st = stateFor(model);
      const remaining = cooldownRemaining(model);
      return {
        id: model,
        configured: !!cfg.apiKey,
        available: !!cfg.apiKey && remaining <= 0,
        cooldownRemainingMs: remaining,
        cooldownUntil: remaining > 0 ? new Date(st.cooldownUntil).toISOString() : null,
        lastError: st.lastError ? Object.assign({}, st.lastError) : null
      };
    });
  }

  function engines() {
    const avail = availableModels();
    return {
      chat: cfg.apiKey && avail.length ? 'zhipu:' + avail[0] : 'rule',
      translate: BAIDU_APPID && BAIDU_KEY ? 'baidu' : 'offline',
      fallback: true,
      chain: cfg.models.concat(['rule']),
      local: 'rule'
    };
  }

  function health() {
    const avail = availableModels();
    return {
      model: avail.length ? 'available' : 'unavailable',
      models: avail,
      availableModels: avail,
      configured: !!cfg.apiKey,
      modelChain: cfg.models.slice(),
      modelStates: modelStates(),
      lastModelError: lastModelError ? Object.assign({}, lastModelError) : null,
      modelRetryPolicy: {
        maxRetries: cfg.maxRetries,
        backoffMs: cfg.retryBackoffMs.slice(0, Math.max(0, cfg.maxRetries)),
        businessTimeoutMs: cfg.businessTimeoutMs,
        guardTimeoutMs: cfg.guardTimeoutMs,
        attemptTimeoutMs: cfg.attemptTimeoutMs,
        overloadCooldownMs: cfg.overloadCooldownMs
      },
      lastChat: lastRequest ? Object.assign({}, lastRequest) : null
    };
  }

  function cityTip(destination) {
    if (!destination) return '';
    const keys = Object.keys(CITY_KNOWLEDGE);
    for (const k of keys) {
      const c = CITY_KNOWLEDGE[k];
      if (c.aliases.some((a) => destination.includes(a))) {
        return '当地提示：' + c.food.slice(0, 2).join('、') + '；' + c.safety[0];
      }
    }
    return '';
  }

  function systemMessage(persona, facts) {
    const p = normalizePersona(persona);
    return [
      '你叫' + p.name + '，是用户的旅行搭子，语气' + p.tone + '，常用口头禅“' + p.catchphrase + '”。',
      '你只输出一段不超过 120 字的中文口语回复，不要列表、不要 Markdown。',
      facts && facts.destination ? '用户已提到：' + summarizeFacts(facts) + '。' : '',
      cityTip(facts && facts.destination)
    ].filter(Boolean).join('');
  }

  function normalizeHistory(messages) {
    return (messages || []).slice(-8).map((m) => ({
      role: (m.role === 'ai' || m.role === 'assistant') ? 'assistant' : 'user',
      content: String(m.text !== undefined ? m.text : (m.content || '')).slice(0, 500)
    })).filter((m) => m.content);
  }

  function extractCompletion(json) {
    if (!json || typeof json !== 'object') return '';
    const choice = json.choices && json.choices[0];
    if (!choice) return '';
    let content = choice.message ? choice.message.content : choice.text;
    if (Array.isArray(content)) content = content.map((x) => typeof x === 'string' ? x : (x && x.text ? x.text : '')).join('');
    if (typeof content !== 'string') return '';
    return content.trim().slice(0, 200);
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

  async function callOnce(model, messages, outerSignal) {
    if (outerSignal.aborted) {
      return { ok: false, error: { kind: 'timeout', code: 'business_timeout', status: 0, message: '请求已达业务总时限', retryable: false } };
    }
    const ctrl = new AbortController();
    let timeoutHit = false;
    const timer = setTimeout(() => { timeoutHit = true; ctrl.abort(); }, cfg.attemptTimeoutMs);
    const onOuterAbort = () => { clearTimeout(timer); ctrl.abort(); };
    outerSignal.addEventListener('abort', onOuterAbort, { once: true });
    const url = cfg.baseUrl.endsWith('/chat/completions') ? cfg.baseUrl : cfg.baseUrl + '/chat/completions';
    try {
      const res = await cfg.fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.apiKey },
        body: JSON.stringify({ model, messages, temperature: 0.85, max_tokens: 260, stream: false }),
        signal: ctrl.signal
      });
      const raw = await res.text();
      let json = null;
      try { json = raw ? JSON.parse(raw) : null; } catch (e) { json = null; }
      if (!res.ok) {
        return { ok: false, error: classifyHttp(res.status, json, raw) };
      }
      const text = extractCompletion(json);
      if (!text) {
        return { ok: false, error: { kind: 'empty_completion', code: 'empty_completion', status: res.status || 200, message: '模型返回空内容', retryable: false } };
      }
      return { ok: true, text };
    } catch (err) {
      if (outerSignal.aborted) {
        return { ok: false, error: { kind: 'timeout', code: 'business_timeout', status: 0, message: '请求已达业务总时限', retryable: false } };
      }
      if (timeoutHit) {
        return { ok: false, error: { kind: 'timeout', code: 'attempt_timeout', status: 0, message: '单次模型请求超时 ' + cfg.attemptTimeoutMs + 'ms', retryable: true } };
      }
      return { ok: false, error: { kind: 'network', code: (err && err.name) || 'network_error', status: 0, message: redact((err && err.message) || '网络请求失败'), retryable: true } };
    } finally {
      clearTimeout(timer);
      outerSignal.removeEventListener('abort', onOuterAbort);
    }
  }

  async function attemptModel(model, bodyMessages, outerSignal, run) {
    let attemptNo = 1;
    while (true) {
      if (outerSignal.aborted) return { ok: false };
      run.currentModel = model;
      const one = await callOnce(model, bodyMessages, outerSignal);
      if (one.ok) {
        run.attempts.push({ model, attempt: attemptNo, ok: true });
        stateFor(model).lastSuccessAt = nowIso();
        return one;
      }
      const err = one.error || { kind: 'unknown', code: '', status: 0, message: '未知错误', retryable: false };
      const rec = recordError(Object.assign({ model }, err));
      run.attempts.push({
        model, attempt: attemptNo, ok: false,
        error: { kind: rec.kind, code: rec.code, status: rec.status }
      });
      if (err.overloaded) {
        // 1305 / overloaded_error 只冷却当前模型，本请求立即尝试降级链的下一个模型。
        const st = stateFor(model);
        st.cooldownUntil = cfg.now() + cfg.overloadCooldownMs;
        run.attempts[run.attempts.length - 1].cooldownMs = cfg.overloadCooldownMs;
        return { ok: false, overloaded: true };
      }
      if (outerSignal.aborted) return { ok: false };
      if (!err.retryable) return { ok: false };
      if (run.retryCount >= cfg.maxRetries) return { ok: false };
      const wait = Number(cfg.retryBackoffMs[run.retryCount] !== undefined
        ? cfg.retryBackoffMs[run.retryCount]
        : cfg.retryBackoffMs[cfg.retryBackoffMs.length - 1]) || 0;
      run.retryCount += 1;
      run.retryWaits.push(wait);
      try { if (cfg.logger && typeof cfg.logger.warn === 'function') cfg.logger.warn('[ai] retry model=' + model + ' wait=' + wait + 'ms reason=' + rec.kind + '/' + rec.code); } catch (e) { /* ignore */ }
      await cfg.sleep(wait);
      if (outerSignal.aborted) return { ok: false };
      attemptNo += 1;
    }
  }

  async function runChain(bodyMessages, outerSignal, run) {
    for (const model of cfg.models) {
      if (outerSignal.aborted) return { ok: false, reason: 'business_timeout' };
      if (cooldownRemaining(model) > 0) {
        run.attempts.push({ model, attempt: 0, ok: false, skipped: 'cooldown' });
        continue;
      }
      const one = await attemptModel(model, bodyMessages, outerSignal, run);
      if (one.ok) return { ok: true, text: one.text, model };
      // 过载 / 重试耗尽 / 不可重试：继续下一个模型；retryCount 是整次请求的全局上限。
    }
    return { ok: false, reason: run.attempts.some((a) => a.skipped === 'cooldown') ? 'models_cooling_or_failed' : 'models_exhausted' };
  }

  function compactAttempts(run) {
    return run.attempts.map((a) => a.skipped
      ? { model: a.model, skipped: a.skipped }
      : Object.assign({ model: a.model, attempt: a.attempt, ok: a.ok }, a.error ? { error: a.error } : {}, a.cooldownMs !== undefined ? { cooldownMs: a.cooldownMs } : {}));
  }

  function chat(input) {
    const inp = input || {};
    const persona = normalizePersona(inp.persona || { id: inp.personaId });
    const messages = inp.messages || [];
    const facts = inp.facts || {};
    const lastUser = [...messages].reverse().find((m) => m && m.role === 'user');
    const merged = Object.assign({}, facts, extractFacts(lastUser ? (lastUser.text !== undefined ? lastUser.text : (lastUser.content || '')) : ''));
    const started = cfg.now();
    const ctrl = new AbortController();
    const run = { attempts: [], retryCount: 0, retryWaits: [], currentModel: '' };
    const base = ruleReply({ persona, messages, facts: merged });
    let settled = false;
    let businessTimer = null;
    let guardTimer = null;
    let resolveOut;

    // 唯一结算点：任何成功/失败/超时/守卫路径都只在这里 resolve 一次。
    function finish(outcome) {
      if (settled) return;
      settled = true;
      if (businessTimer) clearTimeout(businessTimer);
      if (guardTimer) clearTimeout(guardTimer);
      try { ctrl.abort(); } catch (e) { /* ignore */ }
      const latency = Math.max(0, Math.round(cfg.now() - started));
      let result;
      if (outcome && outcome.ok) {
        let note = '';
        if (outcome.model !== cfg.models[0]) note = '已切换模型：' + outcome.model;
        else if (run.retryCount > 0) note = '已重试 ' + run.retryCount + ' 次后恢复';
        result = {
          reply: outcome.text,
          engine: outcome.model,
          model: outcome.model,
          intent: base.intent,
          tags: base.tags,
          facts: merged,
          note,
          latency_ms: latency,
          retry_count: run.retryCount,
          attempts: compactAttempts(run)
        };
      } else {
        const noKey = outcome && outcome.reason === 'no_key';
        result = {
          reply: noKey ? base.text : base.text + '（大模型暂时连不上，我先按经验答你）',
          engine: 'rule',
          model: 'rule',
          intent: base.intent,
          tags: base.tags,
          facts: merged,
          note: noKey ? '未配置模型，已回落本地规则' : '已回落本地规则',
          latency_ms: latency,
          retry_count: run.retryCount,
          attempts: compactAttempts(run)
        };
      }
      lastRequest = {
        model: result.engine,
        latencyMs: latency,
        retry_count: run.retryCount,
        outcome: outcome && outcome.ok ? 'model' : 'local',
        note: result.note,
        at: nowIso()
      };
      try {
        if (cfg.logger && typeof cfg.logger.info === 'function') {
          cfg.logger.info('[ai] ' + JSON.stringify({ model: lastRequest.model, latency: latency, retry_count: run.retryCount, outcome: lastRequest.outcome }));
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
        const m = run.currentModel || cfg.models[0] || 'rule';
        recordError({ model: m, kind: 'timeout', code: 'business_timeout', status: 0, message: '业务总超时 ' + cfg.businessTimeoutMs + 'ms' });
        finish({ ok: false, reason: 'business_timeout' });
      }, cfg.businessTimeoutMs);
      guardTimer = setTimeout(() => {
        // 业务超时定时器负责 30s 结算；38s 守卫只是极端事件循环/实现异常下的最后保险。
        finish({ ok: false, reason: 'guard_timeout' });
      }, cfg.guardTimeoutMs);

      if (!cfg.apiKey) {
        finish({ ok: false, reason: 'no_key' });
        return;
      }
      if (!cfg.models.length) {
        finish({ ok: false, reason: 'no_models' });
        return;
      }
      const sys = systemMessage(persona, merged);
      const history = normalizeHistory(messages);
      const body = [{ role: 'system', content: sys }].concat(history);
      Promise.resolve().then(() => runChain(body, ctrl.signal, run)).then((out) => {
        if (settled) return;
        if (out && out.ok) finish({ ok: true, text: out.text, model: out.model });
        else finish({ ok: false, reason: out && out.reason ? out.reason : 'models_failed' });
      }).catch((err) => {
        if (settled) return;
        recordError({ model: run.currentModel || cfg.models[0] || 'rule', kind: 'unexpected', code: 'unexpected_error', status: 0, message: String(err && err.message) });
        finish({ ok: false, reason: 'unexpected' });
      });
    });
  }

  return { chat, translate: null, engines, health, availableModels, modelStates, cooldownRemaining };
}

const defaultGateway = createGlmGateway();

export function engines() {
  return defaultGateway.engines();
}

export function health() {
  return defaultGateway.health();
}

export function chat(input) {
  return defaultGateway.chat(input);
}

export async function translate(input) {
  const text = String(input.text || '').trim();
  const to = input.to === 'zh' ? 'zh' : 'en';
  if (!text) return { text: '', engine: 'offline', matched: false, note: '请输入内容' };

  if (BAIDU_APPID && BAIDU_KEY) {
    try {
      const salt = String(Date.now());
      const crypto = await import('node:crypto');
      const sign = crypto.createHash('md5').update(BAIDU_APPID + text + salt + BAIDU_KEY).digest('hex');
      const qs = new URLSearchParams({
        q: text,
        from: to === 'en' ? 'zh' : 'en',
        to,
        appid: BAIDU_APPID,
        salt,
        sign
      });
      const res = await fetch('https://fanyi-api.baidu.com/api/trans/vip/translate?' + qs.toString());
      const json = await res.json();
      if (json && json.trans_result && json.trans_result[0]) {
        return { text: json.trans_result.map((r) => r.dst).join('\n'), engine: 'baidu', matched: true, note: '' };
      }
      throw new Error(json && json.error_msg ? json.error_msg : 'baidu error');
    } catch (err) {
      const off = translateOffline(text, to);
      return { ...off, note: (off.note || '') + '（在线翻译不可用，已用离线包）' };
    }
  }

  return translateOffline(text, to);
}
