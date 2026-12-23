// 阶段 B：智谱 GLM 降级链、指数退避、单模型冷却与 finish() 单一结算点。
// 全部通过依赖注入的假 fetch 验证，不访问公网、不需要真实 Key。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGlmGateway, GLM_MODELS, RETRY_BACKOFF_MS, MAX_RETRIES,
  BUSINESS_TIMEOUT_MS, GUARD_TIMEOUT_MS
} from '../server/ai.js';

const logger = { info() {}, warn() {} };
const cfgBase = {
  apiKey: 'test-zhipu-key', baseUrl: 'https://glm.test/api/paas/v4',
  fetchImpl: async () => { throw new Error('fetch not stubbed'); },
  sleep: async (ms) => { sleeps.push(ms); }, logger,
  attemptTimeoutMs: 1000, businessTimeoutMs: 1000, guardTimeoutMs: 1500
};
let sleeps = [];

function jsonResponse(status, obj) {
  return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(obj) };
}
function okReply(text) {
  return jsonResponse(200, { choices: [{ message: { role: 'assistant', content: text || '来自模型的回复' } }] });
}
function errorReply(status, code, message, type) {
  return jsonResponse(status, { error: { code: String(code), message: message || 'provider error', type: type || '' } });
}
function makeGateway(plan, extra) {
  const calls = [];
  const options = Object.assign({}, cfgBase, {
    fetchImpl: async (url, opts) => {
      const body = JSON.parse(opts.body);
      calls.push({ url, model: body.model, messages: body.messages, auth: opts.headers.Authorization });
      const next = plan[calls.length - 1];
      if (!next) throw new Error('unexpected model call #' + calls.length);
      return typeof next === 'function' ? next(url, opts, body) : next;
    }
  }, extra || {});
  const gw = createGlmGateway(options);
  return { gw, calls };
}

function chatInput(text) {
  return {
    persona: { id: 'gentle' },
    messages: [{ role: 'user', text: text || '我想去杭州玩三天，预算2000' }],
    facts: {}
  };
}

test('GLM 配置：默认降级链正确，不包含已下线的 glm-4.5-flash，超时常量符合验收', () => {
  assert.deepEqual(GLM_MODELS, ['glm-4-flash-250414', 'glm-4.7-flash', 'glm-4-air']);
  assert.ok(!GLM_MODELS.includes('glm-4.5-flash'));
  assert.deepEqual(RETRY_BACKOFF_MS.slice(0, 2), [1000, 2000]);
  assert.equal(RETRY_BACKOFF_MS[2], 4000);
  assert.equal(MAX_RETRIES, 2);
  assert.equal(BUSINESS_TIMEOUT_MS, 30000);
  assert.equal(GUARD_TIMEOUT_MS, 38000);
});

test('GLM 无 Key：直接本地规则，不调用 fetch，标注回落', async () => {
  let called = 0;
  const finished = [];
  const gw = createGlmGateway(Object.assign({}, cfgBase, {
    apiKey: '', fetchImpl: async () => { called++; return okReply(); },
    onFinish: (r) => finished.push(r)
  }));
  const r = await gw.chat(chatInput());
  assert.equal(called, 0);
  assert.equal(r.engine, 'rule');
  assert.equal(r.reply.length >= 40, true);
  assert.equal(r.retry_count, 0);
  assert.ok(r.note.includes('已回落本地规则'));
  assert.equal(r.facts.destination, '杭州');
  assert.equal(gw.health().model, 'unavailable');
  assert.deepEqual(gw.health().models, []);
  assert.equal(finished.length, 1);
});

test('GLM 主模型成功：请求地址/鉴权/载荷正确，不泄露 Key 到返回值或 health', async () => {
  const { gw, calls } = makeGateway([okReply('杭州三天可以这样玩。')]);
  const r = await gw.chat(chatInput());
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://glm.test/api/paas/v4/chat/completions');
  assert.equal(calls[0].auth, 'Bearer test-zhipu-key');
  assert.equal(calls[0].model, 'glm-4-flash-250414');
  assert.equal(calls[0].messages[0].role, 'system');
  assert.equal(r.engine, 'glm-4-flash-250414');
  assert.equal(r.reply, '杭州三天可以这样玩。');
  assert.equal(r.retry_count, 0);
  assert.equal(r.note, '');
  assert.ok(r.latency_ms >= 0);
  const h = gw.health();
  assert.equal(h.model, 'available');
  assert.ok(h.models.includes('glm-4-flash-250414'));
  assert.equal(h.lastModelError, null);
  assert.ok(!JSON.stringify(h).includes('test-zhipu-key'));
  assert.ok(!JSON.stringify(r).includes('test-zhipu-key'));
  assert.equal(gw.engines().chat, 'zhipu:glm-4-flash-250414');
  assert.deepEqual(gw.engines().chain, ['glm-4-flash-250414', 'glm-4.7-flash', 'glm-4-air', 'rule']);
});

test('GLM 可重试错误：503 按 1s→2s 退避重试两次后主模型恢复', async () => {
  sleeps = [];
  const { gw, calls } = makeGateway([
    errorReply(503, '503', 'service unavailable'),
    errorReply(500, '500', 'internal error'),
    okReply('重试后成功的回复')
  ], { maxRetries: 2 });
  const r = await gw.chat(chatInput());
  assert.equal(calls.length, 3);
  assert.equal(calls.every((c) => c.model === 'glm-4-flash-250414'), true);
  assert.deepEqual(sleeps, [1000, 2000]);
  assert.equal(r.engine, 'glm-4-flash-250414');
  assert.equal(r.retry_count, 2);
  assert.ok(r.note.includes('已重试 2 次'));
  const h = gw.health();
  assert.equal(h.lastModelError.status, 500);
  assert.equal(h.lastModelError.kind, 'http_retryable');
  assert.equal(h.lastChat.retry_count, 2);
});

test('GLM 重试预算整次请求最多 2 次：主模型耗尽后立即切下一个模型', async () => {
  sleeps = [];
  const { gw, calls } = makeGateway([
    errorReply(502, '502', 'bad gateway'),
    errorReply(502, '502', 'bad gateway'),
    errorReply(502, '502', 'bad gateway'),
    okReply('降级模型成功回复')
  ], { maxRetries: 2 });
  const r = await gw.chat(chatInput());
  assert.deepEqual(sleeps, [1000, 2000]);
  assert.equal(calls.length, 4);
  assert.deepEqual(calls.slice(0, 3).map((c) => c.model), Array(3).fill('glm-4-flash-250414'));
  assert.equal(calls[3].model, 'glm-4.7-flash');
  assert.equal(r.engine, 'glm-4.7-flash');
  assert.equal(r.retry_count, 2);
  assert.ok(r.note.includes('已切换模型'));
  assert.ok(r.note.includes('glm-4.7-flash'));
});

test('GLM 1305 / overloaded_error：不重试不等待，只冷却当前模型并立即切下一个；冷却到期自动回到主模型', async () => {
  sleeps = [];
  let now = 1000000;
  const calls = [];
  const gw = createGlmGateway(Object.assign({}, cfgBase, {
    now: () => now, overloadCooldownMs: 5000, maxRetries: 2,
    fetchImpl: async (url, opts) => {
      const body = JSON.parse(opts.body);
      calls.push(body.model);
      if (calls.length === 1) return errorReply(429, '1305', 'overloaded_error: current model is busy', 'overloaded_error');
      return okReply('切换后的模型回复 ' + body.model);
    }
  }));
  const r1 = await gw.chat(chatInput());
  assert.equal(calls[0], 'glm-4-flash-250414');
  assert.equal(calls[1], 'glm-4.7-flash');
  assert.deepEqual(sleeps, []);
  assert.equal(r1.engine, 'glm-4.7-flash');
  assert.equal(r1.retry_count, 0);
  assert.ok(r1.note.includes('已切换模型'));
  const h = gw.health();
  assert.equal(h.lastModelError.code, '1305');
  assert.equal(h.lastModelError.kind, 'overloaded');
  assert.equal(h.model, 'available');
  assert.ok(!h.models.includes('glm-4-flash-250414'), '当前模型应处于冷却');
  assert.ok(h.models.includes('glm-4.7-flash'), '其他模型仍可用，不能停整个账号');
  const s0 = h.modelStates.find((x) => x.id === 'glm-4-flash-250414');
  assert.ok(s0.cooldownRemainingMs > 0);
  assert.equal(s0.cooldownRemainingMs <= 5000, true);

  // 冷却期内下一次请求应跳过主模型。
  const r2 = await gw.chat(chatInput());
  assert.equal(r2.engine, 'glm-4.7-flash');
  assert.equal(calls[2], 'glm-4.7-flash');

  // 冷却到期后，下一次请求自动重新优先主模型。
  now += 5001;
  const h2 = gw.health();
  assert.ok(h2.models.includes('glm-4-flash-250414'));
  const r3 = await gw.chat(chatInput());
  assert.equal(r3.engine, 'glm-4-flash-250414');
  assert.equal(calls[3], 'glm-4-flash-250414');
});

test('GLM overloaded_error 文本（无 1305 编码）同样只冷却当前模型', async () => {
  sleeps = [];
  let calls = 0;
  const gw = createGlmGateway(Object.assign({}, cfgBase, {
    models: ['glm-4-flash-250414', 'glm-4.7-flash'],
    fetchImpl: async (url, opts) => {
      calls++;
      if (calls === 1) return errorReply(500, 'typed_error', 'upstream says overloaded_error, please retry later', 'overloaded_error');
      return okReply('ok');
    }
  }));
  const r = await gw.chat(chatInput());
  assert.equal(r.engine, 'glm-4.7-flash');
  assert.deepEqual(sleeps, [], '过载应当直接切模型，不应在原模型上退避等待');
  assert.equal(gw.health().lastModelError.kind, 'overloaded');
});

test('GLM 不可重试错误：401 直接切下一个模型，不消耗重试预算', async () => {
  sleeps = [];
  const { gw, calls } = makeGateway([
    errorReply(401, '1000', 'invalid api key'),
    okReply('下一个模型成功')
  ]);
  const r = await gw.chat(chatInput());
  assert.equal(calls.length, 2);
  assert.deepEqual(sleeps, []);
  assert.equal(r.engine, 'glm-4.7-flash');
  assert.equal(r.retry_count, 0);
  assert.ok(r.note.includes('已切换模型'));
  assert.equal(gw.health().lastModelError.status, 401);
  assert.equal(gw.health().lastModelError.kind, 'http_non_retryable');
});

test('GLM 全部模型失败：重试预算内回落到本地规则，note 明确标注', async () => {
  sleeps = [];
  const { gw, calls } = makeGateway(Array.from({ length: 10 }, () => errorReply(503, '503', 'down')), { maxRetries: 2 });
  const r = await gw.chat(chatInput());
  assert.equal(calls.length, 5, '3 次主模型 + 1 次第二 + 1 次第三（全局最多重试 2 次）');
  assert.deepEqual(sleeps, [1000, 2000]);
  assert.equal(r.engine, 'rule');
  assert.equal(r.model, 'rule');
  assert.ok(r.reply.length >= 40);
  assert.equal(r.retry_count, 2);
  assert.equal(r.note, '已回落本地规则');
  assert.equal(gw.engines().chat, 'zhipu:glm-4-flash-250414');
  // 非过载错误不冷却，下一次请求仍从主模型重新尝试。
  assert.ok(gw.availableModels().includes('glm-4-flash-250414'));
});

test('GLM 单次请求超时：超时可重试，退避后重试成功', async () => {
  sleeps = [];
  let calls = 0;
  const gw = createGlmGateway(Object.assign({}, cfgBase, {
    models: ['glm-4-flash-250414'],
    attemptTimeoutMs: 25, businessTimeoutMs: 500, guardTimeoutMs: 800, maxRetries: 1,
    retryBackoffMs: [1000, 2000],
    fetchImpl: async (url, opts) => {
      calls++;
      if (calls === 1) {
        return new Promise((resolve, reject) => {
          opts.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true });
        });
      }
      return okReply('超时重试后成功');
    }
  }));
  const r = await gw.chat(chatInput());
  assert.equal(calls, 2);
  assert.deepEqual(sleeps, [1000]);
  assert.equal(r.engine, 'glm-4-flash-250414');
  assert.equal(r.retry_count, 1);
  assert.ok(r.note.includes('已重试 1 次'));
  assert.equal(gw.health().lastModelError.kind, 'timeout');
  assert.equal(gw.health().lastModelError.code, 'attempt_timeout');
});

test('single finish：业务超时后回落本地只结算一次，守卫计时器不会再触发', async () => {
  let finishCount = 0;
  const gw = createGlmGateway(Object.assign({}, cfgBase, {
    models: ['glm-4-flash-250414'],
    attemptTimeoutMs: 5000, businessTimeoutMs: 35, guardTimeoutMs: 70,
    fetchImpl: (url, opts) => new Promise((resolve, reject) => {
      opts.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true });
    }),
    onFinish: () => { finishCount++; }
  }));
  const started = Date.now();
  const r = await gw.chat(chatInput());
  const elapsed = Date.now() - started;
  assert.equal(r.engine, 'rule');
  assert.equal(r.note, '已回落本地规则');
  assert.ok(elapsed >= 25, '应等待业务超时计时器，而不是立即返回：' + elapsed + 'ms');
  assert.ok(elapsed < 300, '业务超时应在测试阈值附近结算：' + elapsed + 'ms');
  assert.equal(gw.health().lastModelError.kind, 'timeout');
  assert.equal(gw.health().lastModelError.code, 'business_timeout');
  await new Promise((resolve) => setTimeout(resolve, 110));
  assert.equal(finishCount, 1, '所有路径必须经过 finish()，且 settled 后不能重复结算');
});

test('single finish：守卫计时器作为最后保险也可独立结算一次', async () => {
  let finishCount = 0;
  const gw = createGlmGateway(Object.assign({}, cfgBase, {
    models: ['glm-4-flash-250414'],
    attemptTimeoutMs: 5000, businessTimeoutMs: 500, guardTimeoutMs: 30,
    fetchImpl: () => new Promise(() => {}), // 极端情况：fetch 不响应 abort
    onFinish: () => { finishCount++; }
  }));
  const r = await gw.chat(chatInput());
  assert.equal(r.engine, 'rule');
  assert.equal(r.note, '已回落本地规则');
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(finishCount, 1);
});
