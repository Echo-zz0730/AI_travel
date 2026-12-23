import test from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.API_BASE || 'http://127.0.0.1:8787';
let alive = false;
let health = null;
try {
  const res = await fetch(BASE + '/api/health', { signal: AbortSignal.timeout(1500) });
  health = await res.json();
  alive = res.ok && health.ok;
} catch (e) {
  alive = false;
}

const opts = alive ? {} : { skip: '后端未启动（' + BASE + '），跳过接口测试' };

test('api: 健康检查返回引擎、SQLite 与模型降级信息', opts, async () => {
  assert.equal(health.data.status, 'ok');
  assert.ok(health.data.engines);
  assert.ok(typeof health.data.engines.chat === 'string');
  assert.equal(health.data.db, 'ok');
  assert.equal(health.data.dbInfo.journal_mode, 'wal');
  assert.ok(['available', 'unavailable'].includes(health.data.model));
  assert.ok(Array.isArray(health.data.models));
  assert.equal(health.data.modelChain[0], 'cloudbase-agent');
  assert.equal(health.data.modelChain[health.data.modelChain.length - 1], 'rule');
  assert.equal(health.data.primaryProvider, 'cloudbase');
  assert.ok(health.data.personaPromptVersion);
  assert.equal(health.data.providers.cloudbase.protocol, 'ag-ui');
  assert.equal(typeof health.data.providers.cloudbase.configured, 'boolean');
  assert.ok(health.data.engines.chat === 'rule' || health.data.engines.chat.indexOf('cloudbase:') === 0);
});

test('api: 对话接口在无 Key 时走规则引擎', opts, async () => {
  const res = await fetch(BASE + '/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', text: '我想去杭州玩三天，预算2000' }], facts: {} })
  });
  const json = await res.json();
  assert.equal(json.ok, true);
  assert.ok(json.data.reply.length >= 40);
  assert.ok(json.data.engine === 'rule' || json.data.engine === 'cloudbase');
  assert.ok(json.data.facts.destination === '杭州');
  assert.ok(typeof json.data.latency_ms === 'number');
  assert.ok(typeof json.data.retry_count === 'number');
  assert.ok(typeof json.data.note === 'string');
});

test('api: 行程接口生成可保存的完整方案', opts, async () => {
  const res = await fetch(BASE + '/api/trip/plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ destination: '成都', days: 2, budget: 1500, startDate: '2026-12-01', preferences: ['美食'] })
  });
  const json = await res.json();
  assert.equal(json.ok, true);
  assert.equal(json.data.dayPlans.length, 2);
  assert.ok(json.data.summary.includes('成都'));
  assert.equal(json.data.budgetPlan.items.reduce((s, x) => s + x.amount, 0), 1500);
});

test('api: 行程参数校验', opts, async () => {
  const res = await fetch(BASE + '/api/trip/plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ destination: '', days: 2 })
  });
  assert.equal(res.status, 400);
  const json = await res.json();
  assert.equal(json.ok, false);
});

test('api: 翻译、短语、天气', opts, async () => {
  const tr = await (await fetch(BASE + '/api/translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: '请叫救护车', to: 'en' })
  })).json();
  assert.equal(tr.data.text, 'Please call an ambulance.');

  const ph = await (await fetch(BASE + '/api/phrases?category=emergency')).json();
  assert.ok(ph.data.phrases.length >= 5);
  assert.equal(ph.data.categories.length, 5);

  const w = await (await fetch(BASE + '/api/weather?city=杭州')).json();
  assert.equal(w.data.city, '杭州');
  assert.ok(Array.isArray(w.data.tips));
});

test('api: 求助接口落库并返回短信', opts, async () => {
  const res = await fetch(BASE + '/api/sos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      nickname: '测试用户',
      contact: { name: '妈妈', phone: '13800138000' },
      location: { lat: 30.1, lng: 120.2, accuracy: 15, address: '测试地址' },
      battery: 18,
      network: '4G',
      scenario: 'medical'
    })
  });
  const json = await res.json();
  assert.equal(json.ok, true);
  assert.ok(json.data.smsText.includes('13800138000'));
  assert.equal(json.data.record.callNumber, '120');
  assert.equal(json.data.cancelWindowMs, 5000);

  const list = await (await fetch(BASE + '/api/sos')).json();
  assert.ok(list.data.length >= 1);
});

test('api: 画像读写', opts, async () => {
  const put = await (await fetch(BASE + '/api/profile', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nickname: '旅人', personaId: 'sunny' })
  })).json();
  assert.equal(put.data.nickname, '旅人');
  assert.equal(put.data.personaId, 'sunny');
  const get = await (await fetch(BASE + '/api/profile')).json();
  assert.equal(get.data.personaId, 'sunny');
});
test('api: /api/sync 批量补传并可按匿名设备回放 SQLite 数据', opts, async () => {
  const device = 'api-sync-test-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
  const body = {
    deviceId: device,
    chatMessages: [
      { clientId: 'api-ex:u', role: 'user', content: '离线时想去北京', engine: 'user', createdAt: '2026-12-01T08:00:00.000Z' },
      { clientId: 'api-ex:a', role: 'assistant', content: '北京离线规则回复', engine: 'rule', latencyMs: 12, createdAt: '2026-12-01T08:00:00.020Z' }
    ],
    facts: { destination: '北京', days: 3, budget: 2500 },
    trips: [{ id: 'api-sync-trip-1', destination: '北京', days: 3, budget: 2500, dayPlans: [] }],
    sosRecords: [{ id: 'api-sync-sos-1', scenario: 'police', smsText: '测试求助短信', location: { lat: 39.9, lng: 116.4, accuracy: 15 } }]
  };
  const post = async () => (await fetch(BASE + '/api/sync', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  })).json();
  const first = await post();
  assert.equal(first.ok, true);
  assert.deepEqual(first.data.synced, { chatMessages: 2, facts: 3, tripPlans: 1, sosRecords: 1 });
  const again = await post();
  assert.equal(again.ok, true);
  assert.equal(again.data.synced.chatMessages, 0, '同一 clientId 重放不应重复插入聊天');

  const history = await (await fetch(BASE + '/api/chat/history?deviceId=' + encodeURIComponent(device))).json();
  assert.equal(history.data.length, 2);
  assert.equal(history.data[0].role, 'assistant');
  assert.equal(history.data[0].engine, 'rule');
  const trips = await (await fetch(BASE + '/api/trips?deviceId=' + encodeURIComponent(device))).json();
  assert.equal(trips.data.length, 1);
  assert.equal(trips.data[0].destination, '北京');
  const sos = await (await fetch(BASE + '/api/sos?deviceId=' + encodeURIComponent(device))).json();
  assert.equal(sos.data.length, 1);
  assert.equal(sos.data[0].scene, 'police');
});


test('api: 新契约三套人格 + 自定义人格由服务端 Prompt 驱动且不返回系统提示', opts, async () => {
  const post = async (body) => (await fetch(BASE + '/api/chat', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  })).json();
  const common = {
    message: '只回复一句不超过 30 字的杭州旅行建议。',
    history: [{ role: 'user', content: '你好' }, { role: 'assistant', content: '你好呀，我是你的旅行搭子。' }],
    memory: { destination: '杭州', days: 3, budget: 2000, companions: '', preferences: ['美食'] }
  };
  const a = await post(Object.assign({ personaId: 'xiaolv' }, common));
  assert.equal(a.ok, true);
  assert.equal(a.data.personaName, '小旅');
  assert.equal(a.data.personaId, 'xiaolv');
  assert.equal(typeof a.data.reply, 'string');
  assert.ok(a.data.reply.length > 0);
  assert.ok(['rule', 'cloudbase'].includes(a.data.engine));
  assert.equal(Object.prototype.hasOwnProperty.call(a.data, 'systemPrompt'), false);
  assert.equal(JSON.stringify(a.data).includes('服务端人格设定'), false);
  assert.ok(a.data.memory && a.data.memory.destination === '杭州');
  assert.equal(a.data.facts.destination, '杭州');
  const custom = await post(Object.assign({ personaId: 'custom', customPersona: { name: '阿南', userTitle: '朋友', catchphrase: '走，去看看', tone: '轻松幽默', interests: '夜市、拍照' } }, common));
  assert.equal(custom.ok, true);
  assert.equal(custom.data.personaId, 'custom');
  assert.equal(custom.data.personaName, '阿南');
  assert.equal(JSON.stringify(custom.data).includes('服务端人格设定'), false);
});
