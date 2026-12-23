// CloudBase Agent / AG-UI SSE 接入测试（假 fetch，不访问公网，不用真实 Key）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeChatRequest } from '../server/chat-contract.js';
import { createCloudBaseGateway, CLOUDBASE_MODEL } from '../server/cloudbase-gateway.js';

const logger = { info() {}, warn() {} };
const enc = new TextEncoder();

function request(overrides) {
  return normalizeChatRequest(Object.assign({
    message: '我想去杭州玩三天，想吃美食',
    personaId: 'xiaolv',
    history: [{ role: 'user', content: '你好' }, { role: 'assistant', content: '你好呀，我是小旅～' }],
    memory: { destination: '杭州', days: 3, budget: 2000, companions: '', preferences: ['美食'] }
  }, overrides || {}));
}
function sseText(events, crlf) {
  const sep = crlf ? '\r\n\r\n' : '\n\n';
  return events.map((e) => 'data: ' + (typeof e === 'string' ? e : JSON.stringify(e)) + sep).join('');
}
function streamResponse(text, split) {
  const chunks = [];
  const step = split || 100000;
  for (let i = 0; i < text.length; i += step) chunks.push(text.slice(i, i + step));
  const stream = new ReadableStream({ start(c) { for (const ch of chunks) c.enqueue(enc.encode(ch)); c.close(); } });
  return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}
function errorResponse(status, payload) { return new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json' } }); }
const okEvents = (text) => [
  { type: 'RUN_STARTED', threadId: 'thread-x', runId: 'run-y' },
  { type: 'TEXT_MESSAGE_START', messageId: 'm1', role: 'assistant' },
  { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: text.slice(0, 2) },
  { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: text.slice(2) },
  { type: 'TEXT_MESSAGE_END', messageId: 'm1' },
  { type: 'RUN_FINISHED', threadId: 'thread-x', runId: 'run-y' }
];

test('CloudBase 成功路径：URL、Bearer、AG-UI 载荷、SSE 解析和人格 System Prompt', async () => {
  let finishCount = 0;
  const calls = [];
  const gw = createCloudBaseGateway({
    apiKey: 'cb-test-secret', envId: 'env-test', agentId: 'agt-test', logger, onFinish: () => { finishCount += 1; },
    fetchImpl: async (url, opts) => { calls.push({ url, opts, body: JSON.parse(opts.body) }); return streamResponse(sseText(okEvents('你好呀，我是小旅。')), 17); }
  });
  const req = Object.assign(request(), { deviceId: 'anon-device-1', threadId: '' });
  const r = await gw.chat(req);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://env-test.api.tcloudbasegateway.com/v1/aibot/bots/agt-test/send-message');
  assert.equal(calls[0].opts.method, 'POST');
  assert.equal(calls[0].opts.headers.Authorization, 'Bearer cb-test-secret');
  assert.equal(calls[0].opts.headers.Accept, 'text/event-stream');
  assert.equal(calls[0].opts.headers['Content-Type'], 'application/json');
  const body = calls[0].body;
  assert.ok(body.threadId.startsWith('travel-'));
  assert.ok(body.runId.startsWith('run-'));
  assert.equal(body.messages[0].role, 'system');
  assert.ok(body.messages[0].content.includes('小旅'));
  assert.ok(body.messages[0].content.includes('杭州'));
  assert.deepEqual(body.messages.slice(1).map((m) => m.role), ['user', 'assistant', 'user']);
  assert.equal(body.messages[body.messages.length - 1].content, '我想去杭州玩三天，想吃美食');
  assert.ok(Array.isArray(body.tools) && body.tools.length === 0);
  assert.deepEqual(body.context, []);
  assert.deepEqual(body.state, {});
  assert.equal(r.reply, '你好呀，我是小旅。');
  assert.equal(r.engine, 'cloudbase');
  assert.equal(r.provider, 'cloudbase');
  assert.equal(r.model, 'agt-test');
  assert.equal(r.agentId, 'agt-test');
  assert.equal(r.personaName, '小旅');
  assert.equal(r.personaId, 'xiaolv');
  assert.equal(r.note, '');
  assert.equal(r.retry_count, 0);
  assert.equal(r.threadId, body.threadId);
  assert.equal(r.facts.destination, '杭州');
  assert.deepEqual(r.facts.prefs, ['美食']);
  assert.equal(r.memory.preferences[0], '美食');
  assert.equal(Object.prototype.hasOwnProperty.call(r, 'systemPrompt'), false);
  assert.equal(JSON.stringify(r).includes('服务端人格设定'), false);
  assert.equal(JSON.stringify(r).includes('cb-test-secret'), false);
  assert.equal(finishCount, 1);
  const h = gw.health();
  assert.equal(h.model, 'available');
  assert.deepEqual(h.models, ['agt-test']);
  assert.equal(h.primaryProvider, 'cloudbase');
  assert.equal(h.providers.cloudbase.configured, true);
  assert.equal(h.providers.cloudbase.protocol, 'ag-ui');
  assert.deepEqual(h.modelChain, ['cloudbase-agent', 'rule']);
  assert.equal(h.lastChat.provider, 'cloudbase');
  assert.equal(h.lastChat.outcome, 'model');
  assert.equal(JSON.stringify(h).includes('cb-test-secret'), false);
  assert.equal(JSON.stringify(h).includes('服务端人格设定'), false);
  assert.equal(gw.engines().chat, 'cloudbase:agt-test');
  assert.equal(gw.engines().primaryProvider, 'cloudbase');
  // 同一 deviceId + persona 的 threadId 稳定；每次 runId 新。
  await gw.chat(req);
  assert.equal(calls[1].body.threadId, calls[0].body.threadId);
  assert.notEqual(calls[1].body.runId, calls[0].body.runId);
});

test('CloudBase SSE 分片/CRLF 与工具事件：只拼接 TEXT_MESSAGE_CONTENT，忽略工具参数', async () => {
  const events = [
    { type: 'RUN_STARTED', threadId: 't', runId: 'r' },
    { type: 'TOOL_CALL_START', toolCallId: 'call_1', toolCallName: 'get_weather', parentMessageId: 'm0' },
    { type: 'TOOL_CALL_ARGS', toolCallId: 'call_1', delta: '{"city":"北京"}' },
    { type: 'TOOL_CALL_END', toolCallId: 'call_1' },
    { type: 'TEXT_MESSAGE_START', messageId: 'm1', role: 'assistant' },
    { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: '今天' },
    { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: '适合逛西湖。' },
    { type: 'TEXT_MESSAGE_END', messageId: 'm1' },
    { type: 'RUN_FINISHED', threadId: 't', runId: 'r' }
  ];
  let calls = 0;
  const gw = createCloudBaseGateway({ apiKey: 'k', envId: 'e', agentId: 'a', logger, fetchImpl: async () => { calls += 1; return streamResponse(sseText(events, true), 3); } });
  const r = await gw.chat(request());
  assert.equal(calls, 1);
  assert.equal(r.reply, '今天适合逛西湖。');
  assert.equal(r.engine, 'cloudbase');
  assert.equal(r.attempts[0].eventCount, 9);
  assert.equal(r.provider, 'cloudbase');
});

test('CloudBase 自定义人格：服务端生成的自定义 Prompt 进入 system message，响应不回显 prompt', async () => {
  let capturedSystem = ''; let capturedBody = null;
  const gw = createCloudBaseGateway({ apiKey: 'k', envId: 'e', agentId: 'a', logger, fetchImpl: async (url, opts) => { capturedBody = JSON.parse(opts.body); capturedSystem = capturedBody.messages[0].content; return streamResponse(sseText(okEvents('朋友，收到。'))); } });
  const req = request({ personaId: 'custom', personaName: '阿南', personaKey: 'custom', persona: { id: 'custom', name: '阿南', userTitle: '朋友', tone: '轻松幽默', catchphrase: '走，去看看', interests: ['夜市', '拍照'], style: 'custom' }, customPersona: { name: '阿南', userTitle: '朋友', catchphrase: '走，去看看', tone: '轻松幽默', interests: '夜市、拍照' } });
  const r = await gw.chat(req);
  assert.ok(capturedSystem.includes('阿南') && capturedSystem.includes('朋友') && capturedSystem.includes('轻松幽默') && capturedSystem.includes('夜市、拍照'));
  assert.equal(r.personaName, '阿南');
  assert.equal(JSON.stringify(r).includes('服务端人格设定'), false);
  assert.equal(JSON.stringify(r).includes('systemPrompt'), false);
});

test('CloudBase RUN_ERROR → 本地规则，lastModelError 脱敏且不把 Key 写入响应', async () => {
  let finishCount = 0;
  const ev = [{ type: 'RUN_STARTED' }, { type: 'TEXT_MESSAGE_CONTENT', delta: '部分回复' }, { type: 'RUN_ERROR', code: 'model_error', message: 'Agent failed; key cb-test-secret' }];
  const gw = createCloudBaseGateway({ apiKey: 'cb-test-secret', envId: 'e', agentId: 'a', logger, onFinish: () => { finishCount += 1; }, fetchImpl: async () => streamResponse(sseText(ev)) });
  const r = await gw.chat(request());
  assert.equal(r.engine, 'rule');
  assert.equal(r.provider, 'rule');
  assert.equal(r.note, '已回落本地规则');
  assert.equal(r.fallbackUsed, true);
  assert.equal(r.fallbackFrom, 'cloudbase');
  assert.ok(r.reply.length >= 40);
  assert.equal(finishCount, 1);
  const h = gw.health();
  assert.equal(h.lastModelError.provider, 'cloudbase');
  assert.equal(h.lastModelError.code, 'model_error');
  assert.equal(h.lastModelError.message.includes('cb-test-secret'), false);
  assert.ok(h.lastModelError.message.includes('[redacted]'));
  assert.equal(JSON.stringify(r).includes('cb-test-secret'), false);
  assert.equal(JSON.stringify(h).includes('cb-test-secret'), false);
  assert.ok(!h.models.includes('cb-test-secret'));
});

test('CloudBase HTTP 401 → 本地规则，不泄露 Authorization；attempts 有错误摘要', async () => {
  const gw = createCloudBaseGateway({ apiKey: 'cb-test-secret', envId: 'e', agentId: 'a', logger, fetchImpl: async () => errorResponse(401, { error: { code: 'unauthorized', message: 'bad key cb-test-secret' } }) });
  const r = await gw.chat(request());
  assert.equal(r.engine, 'rule');
  assert.equal(r.note, '已回落本地规则');
  assert.ok(r.reply.includes('云开发 Agent 暂时连不上') || r.reply.includes('大模型'));
  assert.equal(r.attempts[0].error.status, 401);
  assert.equal(JSON.stringify(r).includes('cb-test-secret'), false);
  const h = gw.health();
  assert.equal(h.lastModelError.status, 401);
  assert.equal(h.lastModelError.kind, 'auth');
  assert.equal(h.lastChat.outcome, 'local');
  assert.equal(JSON.stringify(h).includes('cb-test-secret'), false);
});

test('CloudBase 空流/没有文本 → 回落本地规则，不崩溃', async () => {
  let calls = 0;
  const gw = createCloudBaseGateway({ apiKey: 'k', envId: 'e', agentId: 'a', logger, fetchImpl: async () => { calls += 1; return streamResponse(sseText([{ type: 'RUN_STARTED' }, { type: 'TEXT_MESSAGE_START' }, { type: 'RUN_FINISHED' }])); } });
  const r = await gw.chat(request());
  assert.equal(calls, 1);
  assert.equal(r.engine, 'rule');
  assert.equal(gw.health().lastModelError.code, 'empty_response');
});

test('CloudBase 未配置 Key：不发请求，直接本地规则（未配置模型 note）', async () => {
  let called = 0; let finished = 0;
  const gw = createCloudBaseGateway({ apiKey: '', envId: '', agentId: '', fetchImpl: async () => { called += 1; return streamResponse(sseText(okEvents('x'))); }, logger, onFinish: () => { finished += 1; } });
  const r = await gw.chat(request());
  assert.equal(called, 0);
  assert.equal(r.engine, 'rule');
  assert.ok(r.note.includes('未配置模型'));
  assert.equal(finished, 1);
  assert.equal(gw.health().model, 'unavailable');
  assert.equal(gw.health().providers.cloudbase.configured, false);
  assert.equal(gw.engines().chat, 'rule');
});

test('CloudBase 30s 业务超时（注入短时长）：abort 流、落本地、finish 只调用一次', async () => {
  let finishCount = 0;
  let aborted = false;
  const gw = createCloudBaseGateway({
    apiKey: 'k', envId: 'e', agentId: 'a', logger, businessTimeoutMs: 35, guardTimeoutMs: 90,
    onFinish: () => { finishCount += 1; },
    fetchImpl: async (url, opts) => {
      const stream = new ReadableStream({ start(c) { c.enqueue(enc.encode('data: {"type":"RUN_STARTED"}\n\n')); opts.signal.addEventListener('abort', () => { aborted = true; c.error(new DOMException('Aborted', 'AbortError')); }, { once: true }); } });
      return new Response(stream, { status: 200 });
    }
  });
  const t = Date.now();
  const r = await gw.chat(request());
  assert.equal(r.engine, 'rule');
  assert.ok(Date.now() - t < 500);
  assert.equal(aborted, true);
  assert.equal(gw.health().lastModelError.kind, 'timeout');
  assert.equal(gw.health().lastModelError.code, 'business_timeout');
  await new Promise((res) => setTimeout(res, 120));
  assert.equal(finishCount, 1);
});

test('CloudBase 守卫计时器：请求既不返回也不响应 abort 时也只结算一次', async () => {
  let finishCount = 0;
  const gw = createCloudBaseGateway({ apiKey: 'k', envId: 'e', agentId: 'a', logger, businessTimeoutMs: 500, guardTimeoutMs: 25, onFinish: () => { finishCount += 1; }, fetchImpl: () => new Promise(() => {}) });
  const r = await gw.chat(request());
  assert.equal(r.engine, 'rule');
  await new Promise((res) => setTimeout(res, 80));
  assert.equal(finishCount, 1);
});
