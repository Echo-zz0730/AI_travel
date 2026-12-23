// DeepSeek 主模型 / GLM 可选备用 / 本地规则 的三级降级与单点结算测试。
// 全程依赖注入假 fetch，不访问公网，不使用真实 Key。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAiGateway, DEEPSEEK_DEFAULT_MODEL, BUSINESS_TIMEOUT_MS, GUARD_TIMEOUT_MS, MAX_RETRIES
} from '../server/ai-gateway.js';
import { normalizeChatRequest } from '../server/chat-contract.js';

const logger = { info() {}, warn() {} };
let sleeps = [];
function jsonResponse(status, obj) {
  return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(obj) };
}
function dsOk(text) { return jsonResponse(200, { choices: [{ message: { role: 'assistant', content: text || 'DeepSeek 回复' } }] }); }
function glmOk(text) { return jsonResponse(200, { choices: [{ message: { role: 'assistant', content: text || 'GLM 备用回复' } }] }); }
function err(status, code, message, type) { return jsonResponse(status, { error: { code: String(code), message: message || 'provider error', type: type || '' } }); }

function newRequest(overrides) {
  return normalizeChatRequest(Object.assign({
    message: '我想去杭州玩三天，想吃美食',
    personaId: 'xiaolv',
    history: [{ role: 'user', content: '你好' }, { role: 'assistant', content: '你好呀，我是小旅～' }],
    memory: { destination: '杭州', days: 3, budget: 2000, companions: '', preferences: ['美食'] }
  }, overrides || {}));
}

function makeGw(handler, extra) {
  const calls = [];
  const base = {
    deepseekApiKey: 'ds-test-secret', deepseekBaseUrl: 'https://api.deepseek.test/v1', glmApiKey: '',
    fetchImpl: async (url, opts) => {
      const body = JSON.parse(opts.body);
      calls.push({ url, body, auth: opts.headers.Authorization });
      return handler(calls.length - 1, url, opts, body);
    },
    sleep: async (ms) => { sleeps.push(ms); }, logger,
    attemptTimeoutMs: 1000, businessTimeoutMs: 1200, guardTimeoutMs: 1800
  };
  const gw = createAiGateway(Object.assign(base, extra || {}));
  return { gw, calls };
}

test('DeepSeek 配置：主模型 deepseek-chat、超时常量与默认回退链', () => {
  assert.equal(DEEPSEEK_DEFAULT_MODEL, 'deepseek-chat');
  assert.equal(BUSINESS_TIMEOUT_MS, 30000);
  assert.equal(GUARD_TIMEOUT_MS, 38000);
  assert.equal(MAX_RETRIES, 2);
});

test('DeepSeek 主模型成功：URL/鉴权/载荷/服务端人格与响应契约', async () => {
  const { gw, calls } = makeGw(() => dsOk('杭州三天可以慢慢吃。'));
  const req = newRequest();
  const r = await gw.chat(req);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.deepseek.test/v1/chat/completions');
  assert.equal(calls[0].auth, 'Bearer ds-test-secret');
  assert.equal(calls[0].body.model, 'deepseek-chat');
  assert.equal(calls[0].body.messages[0].role, 'system');
  assert.ok(calls[0].body.messages[0].content.includes('小旅'));
  assert.ok(calls[0].body.messages[0].content.includes('温柔'));
  assert.equal(calls[0].body.messages[1].role, 'user');
  assert.equal(calls[0].body.messages[calls[0].body.messages.length - 1].content, '我想去杭州玩三天，想吃美食');
  assert.equal(r.reply, '杭州三天可以慢慢吃。');
  assert.equal(r.engine, 'deepseek-chat');
  assert.equal(r.model, 'deepseek-chat');
  assert.equal(r.provider, 'deepseek');
  assert.equal(r.personaId, 'xiaolv');
  assert.equal(r.personaName, '小旅');
  assert.equal(r.note, '');
  assert.equal(r.retry_count, 0);
  assert.equal(typeof r.latency_ms, 'number');
  assert.equal(r.facts.destination, '杭州');
  assert.equal(r.facts.days, 3);
  assert.deepEqual(r.facts.prefs, ['美食']);
  assert.deepEqual(r.memory.preferences, ['美食']);
  assert.equal(r.memory.companions, '');
  assert.equal(Object.prototype.hasOwnProperty.call(r, 'systemPrompt'), false);
  assert.equal(JSON.stringify(r).includes('【服务端人格设定】'), false);
  assert.equal(JSON.stringify(r).includes('ds-test-secret'), false);
  const h = gw.health();
  assert.equal(h.model, 'available');
  assert.deepEqual(h.models, ['deepseek-chat']);
  assert.equal(h.providers.deepseek.configured, true);
  assert.equal(h.lastChat.model, 'deepseek-chat');
  assert.ok(h.modelChain[0] === 'deepseek-chat' && h.modelChain.includes('glm-4-flash-250414') && h.modelChain[h.modelChain.length - 1] === 'rule');
  assert.ok(!JSON.stringify(h).includes('ds-test-secret'));
  assert.equal(JSON.stringify(h).includes('【服务端人格设定】'), false);
});

test('DeepSeek 可重试错误：503/500 退避 1s→2s 最多两次，第三次成功只结算一次', async () => {
  sleeps = [];
  let finished = 0;
  const { gw, calls } = makeGw((i) => i === 0 ? err(503, '503', 'busy') : i === 1 ? err(500, '500', 'oops') : dsOk('恢复后的回复'), { onFinish: () => { finished += 1; } });
  const r = await gw.chat(newRequest());
  assert.deepEqual(sleeps, [1000, 2000]);
  assert.equal(calls.length, 3);
  assert.ok(calls.every((c) => c.body.model === 'deepseek-chat'));
  assert.equal(r.engine, 'deepseek-chat');
  assert.equal(r.retry_count, 2);
  assert.ok(r.note.includes('已重试 2 次'));
  assert.equal(finished, 1);
  assert.equal(gw.health().lastModelError.status, 500);
  assert.equal(gw.health().lastModelError.code, '500');
});

test('DeepSeek 失败 → 可选 GLM 备用：401 不重试直接切 GLM，note 标已切换模型', async () => {
  sleeps = [];
  const { gw, calls } = makeGw((i) => i === 0 ? err(401, 'auth_error', 'Authentication Fails') : glmOk('老周风格的备用回复'), { glmApiKey: 'glm-test-secret', glmModels: ['glm-4-flash-250414', 'glm-4.7-flash'] });
  const r = await gw.chat(newRequest());
  assert.equal(calls.length, 2);
  assert.equal(calls[0].body.model, 'deepseek-chat');
  assert.equal(calls[1].body.model, 'glm-4-flash-250414');
  assert.ok(calls[1].url.endsWith('/chat/completions'));
  assert.equal(calls[1].auth, 'Bearer glm-test-secret');
  assert.equal(calls[1].body.messages[0].role, 'system');
  assert.ok(calls[1].body.messages[0].content.includes('小旅'));
  assert.deepEqual(sleeps, []);
  assert.equal(r.engine, 'glm-4-flash-250414');
  assert.equal(r.provider, 'zhipu');
  assert.equal(r.retry_count, 0);
  assert.ok(r.note.includes('已切换模型'));
  assert.equal(r.fallbackUsed, true);
  assert.equal(r.fallbackFrom, 'deepseek');
  const h = gw.health();
  assert.ok(h.models.includes('deepseek-chat'));
  assert.ok(h.models.includes('glm-4-flash-250414'));
  assert.equal(h.lastModelError.provider, 'deepseek');
  assert.equal(h.lastModelError.status, 401);
  assert.equal(JSON.stringify(h).includes('glm-test-secret'), false);
});

test('DeepSeek 重试预算耗尽后才切 GLM，总重试次数不超 2', async () => {
  sleeps = [];
  const { gw, calls } = makeGw((i) => i < 3 ? err(502, '502', 'bad gateway') : glmOk('GLM switched'), { glmApiKey: 'glm-test-secret', glmModels: ['glm-4-flash-250414', 'glm-4.7-flash'] });
  const r = await gw.chat(newRequest());
  assert.equal(calls.length, 4);
  assert.deepEqual(sleeps, [1000, 2000]);
  assert.equal(calls[3].body.model, 'glm-4-flash-250414');
  assert.equal(r.engine, 'glm-4-flash-250414');
  assert.equal(r.provider, 'zhipu');
  assert.equal(r.retry_count, 2);
  assert.ok(r.note.includes('已切换模型'));
});

test('GLM 备用 1305 过载：只冷却 GLM 当前模型，继续下一模型；DeepSeek 仍可用', async () => {
  sleeps = [];
  const { gw, calls } = makeGw((i) => i === 0 ? err(401, '401', 'bad ds key') : i === 1 ? err(429, '1305', 'overloaded_error') : glmOk('next glm'), { glmApiKey: 'glm-test-secret', glmModels: ['glm-4-flash-250414', 'glm-4.7-flash'] });
  const r = await gw.chat(newRequest());
  assert.equal(calls.length, 3);
  assert.equal(calls[2].body.model, 'glm-4.7-flash');
  assert.deepEqual(sleeps, []);
  assert.equal(r.engine, 'glm-4.7-flash');
  assert.equal(r.provider, 'zhipu');
  const h = gw.health();
  assert.ok(!h.models.includes('glm-4-flash-250414'), '1305 只冷却当前 GLM 模型');
  assert.ok(h.models.includes('glm-4.7-flash'));
  assert.ok(h.models.includes('deepseek-chat'), '冷却 GLM 不应停 DeepSeek');
  const st = h.modelStates.find((x) => x.provider === 'zhipu' && x.id === 'glm-4-flash-250414');
  assert.ok(st.cooldownRemainingMs > 0);
});

test('DeepSeek 全部路径失败且无 GLM → 本地 rule，note 明确、无异常', async () => {
  sleeps = [];
  const { gw, calls } = makeGw(() => err(503, '503', 'down'));
  const r = await gw.chat(newRequest());
  assert.equal(calls.length, 3);
  assert.equal(r.engine, 'rule');
  assert.equal(r.model, 'rule');
  assert.equal(r.provider, 'rule');
  assert.equal(r.note, '已回落本地规则');
  assert.ok(r.reply.length >= 40);
  assert.equal(r.retry_count, 2);
  assert.ok(r.attempts.length === 3 && r.attempts.every((a) => a.provider === 'deepseek'));
  assert.equal(gw.health().lastChat.outcome, 'local');
});

test('完全未配置 Key：不调用 fetch，直接本地规则并正常结算', async () => {
  let called = 0; let finished = 0;
  const gw = createAiGateway({ deepseekApiKey: '', glmApiKey: '', fetchImpl: async () => { called++; return dsOk(); }, logger, sleep: async () => {}, onFinish: () => { finished++; } });
  const r = await gw.chat(newRequest());
  assert.equal(called, 0);
  assert.equal(r.engine, 'rule');
  assert.ok(r.note.includes('已回落本地规则'));
  assert.equal(finished, 1);
  assert.equal(gw.health().model, 'unavailable');
  assert.equal(gw.health().configured, false);
});

test('DeepSeek 错误文本脱敏：响应/health 都不包含 API Key 或系统提示', async () => {
  const { gw } = makeGw(() => err(401, '401', 'bad key ds-test-secret'));
  const r = await gw.chat(newRequest());
  assert.equal(r.engine, 'rule');
  assert.equal(JSON.stringify(r).includes('ds-test-secret'), false);
  const h = gw.health();
  assert.equal(JSON.stringify(h).includes('ds-test-secret'), false);
  assert.ok(h.lastModelError.message.includes('[redacted]'));
  assert.equal(JSON.stringify(h).includes('【服务端人格设定】'), false);
});

test('finish 单一结算：30s 业务超时（注入小时长）后回落，guard 不会重复触发', async () => {
  let finishCount = 0;
  const gw = createAiGateway({
    deepseekApiKey: 'ds-test-secret', glmApiKey: '', models: undefined, logger,
    attemptTimeoutMs: 5000, businessTimeoutMs: 35, guardTimeoutMs: 70,
    fetchImpl: (url, opts) => new Promise((resolve, reject) => { opts.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true }); }),
    sleep: async () => {}, onFinish: () => { finishCount++; }
  });
  const started = Date.now();
  const r = await gw.chat(newRequest());
  const elapsed = Date.now() - started;
  assert.equal(r.engine, 'rule');
  assert.equal(r.note, '已回落本地规则');
  assert.ok(elapsed >= 25 && elapsed < 400, 'elapsed=' + elapsed);
  assert.equal(gw.health().lastModelError.kind, 'timeout');
  assert.equal(gw.health().lastModelError.code, 'business_timeout');
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.equal(finishCount, 1);
});

test('finish 单一结算：38s 守卫计时器作为最终保险也只结算一次', async () => {
  let finishCount = 0;
  const gw = createAiGateway({
    deepseekApiKey: 'ds-test-secret', glmApiKey: '', logger, sleep: async () => {},
    attemptTimeoutMs: 5000, businessTimeoutMs: 500, guardTimeoutMs: 30,
    fetchImpl: () => new Promise(() => {}), onFinish: () => { finishCount++; }
  });
  const r = await gw.chat(newRequest());
  assert.equal(r.engine, 'rule');
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(finishCount, 1);
});
