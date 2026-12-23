import test from 'node:test';
import assert from 'node:assert/strict';

// 模拟微信小程序本地存储，验证“断网本地优先 -> 联网批量补传”的客户端链路。
const mem = new Map();
function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
globalThis.wx = {
  getStorageSync(key) { return mem.has(key) ? clone(mem.get(key)) : ''; },
  setStorageSync(key, value) { mem.set(key, clone(value)); },
  removeStorageSync(key) { mem.delete(key); }
};

const storage = await import('../miniprogram/utils/storage.js');
const api = await import('../miniprogram/utils/api.js');

test('sync client: 匿名设备号稳定、本地数据优先、恢复演示不换号', () => {
  const id1 = storage.getDeviceId();
  assert.match(id1, /^anon-/);
  assert.equal(storage.getDeviceId(), id1);
  assert.ok(id1.length >= 12);
  storage.saveProfile({ nickname: '离线用户' });
  assert.equal(storage.getProfile().nickname, '离线用户');
  storage.resetDemo();
  assert.equal(storage.getProfile().nickname, '旅人');
  assert.equal(storage.getDeviceId(), id1, '恢复演示数据不应丢失同一设备的匿名标识');
});

test('sync client: 聊天断网回落本地规则并进入待同步队列，联网后 POST /api/sync 批量补传', async () => {
  storage.resetDemo();
  const seen = [];
  let online = false;
  globalThis.wx.request = function (opts) {
    if (opts.url.endsWith('/api/chat')) {
      if (!online) return opts.fail({ errMsg: 'request:fail offline' });
      seen.push({ path: '/api/chat', data: clone(opts.data) });
      return opts.success({
        statusCode: 200,
        data: {
          ok: true,
          data: {
            reply: '这是在线模型回复', engine: 'cloudbase', model: 'agt-test-agent', provider: 'cloudbase', agentId: 'agt-test-agent',
            intent: 'plan', tags: [], facts: { destination: '杭州', days: 3, budget: 2000 },
            latency_ms: 2840, retry_count: 0, note: '', personaId: 'gentle', personaName: '小旅',
            memory: { destination: '杭州', days: 3, budget: 2000, companions: '', preferences: [] }
          }
        }
      });
    }
    if (opts.url.endsWith('/api/sync')) {
      if (!online) return opts.fail({ errMsg: 'request:fail offline' });
      seen.push({ path: '/api/sync', data: clone(opts.data) });
      return opts.success({ statusCode: 200, data: { ok: true, data: { synced: { chatMessages: 2, facts: 3, tripPlans: 0, sosRecords: 0 } } } });
    }
    opts.fail({ errMsg: 'unexpected path' });
  };

  const offline = await api.chat({ messages: [{ role: 'user', text: '我想去杭州玩三天，预算2000' }], facts: {} });
  assert.equal(offline.offline, true);
  assert.equal(offline.engine, 'rule');
  assert.ok(offline.reply.length >= 40);
  assert.ok(offline.note.includes('已回落本地规则'));
  assert.equal(storage.pendingSyncCount() > 0, true);
  const queued = storage.takeSyncSnapshot();
  assert.equal(queued.chatMessages.length, 2);
  assert.equal(queued.facts.destination, '杭州');
  assert.equal(queued.facts.days, 3);

  const failedSync = await api.syncPending();
  assert.equal(failedSync.ok, false);
  assert.ok(storage.pendingSyncCount() > 0, '补传失败必须保留本地队列');

  online = true;
  const synced = await api.syncPending();
  assert.equal(synced.ok, true);
  assert.equal(synced.pending, 0);
  assert.equal(storage.pendingSyncCount(), 0);
  const call = seen.find((x) => x.path === '/api/sync');
  assert.ok(call);
  assert.equal(call.data.deviceId, storage.getDeviceId());
  assert.equal(call.data.chatMessages.length, 2);
  assert.equal(call.data.facts.destination, '杭州');
  assert.ok(call.data.chatMessages.every((m) => m.clientId && m.role && m.content));

  const onlineReply = await api.chat({ messages: [{ role: 'user', text: '杭州怎么玩' }], facts: { destination: '杭州', days: 3 } });
  assert.equal(onlineReply.offline, false);
  assert.equal(onlineReply.engine, 'cloudbase');
  assert.equal(onlineReply.provider, 'cloudbase');
  assert.equal(onlineReply.model, 'agt-test-agent');
  assert.equal(onlineReply.personaName, '小旅');
  assert.equal(onlineReply.elapsed, 2840);
  assert.equal(storage.pendingSyncCount(), 0, '在线成功的对话直接落库，不应重复入待同步队列');
  const onlineCall = seen.find((x) => x.path === '/api/chat');
  assert.ok(onlineCall.data.deviceId);
  assert.ok(onlineCall.data.exchangeId);
  assert.equal(onlineCall.data.message, '杭州怎么玩');
  assert.ok(Array.isArray(onlineCall.data.history));
  assert.ok(onlineCall.data.memory && onlineCall.data.memory.destination === '杭州');
  assert.equal(onlineCall.data.personaId, 'gentle');
  assert.equal('persona' in onlineCall.data, false, '预设完整人设不应从小程序发到服务端');
  assert.equal('facts' in onlineCall.data, false);
  assert.equal('messages' in onlineCall.data, false);
});

test('sync client: 自定义人格只发 personaId + customPersona 白名单字段，不发预设 prompt', async () => {
  storage.resetDemo();
  let captured = null;
  globalThis.wx.request = function (opts) {
    captured = JSON.parse(JSON.stringify(opts.data));
    return opts.success({ statusCode: 200, data: { ok: true, data: {
      reply: '阿南收到', engine: 'cloudbase', model: 'agt-test-agent', provider: 'cloudbase', agentId: 'agt-test-agent', personaId: 'custom', personaName: '阿南',
      facts: { destination: '杭州', days: 3, budget: 2000, companion: '朋友', prefs: ['美食'] }, latency_ms: 1200, retry_count: 0, note: ''
    } } });
  };
  const res = await api.chat({
    personaId: 'custom', message: '帮我看看杭州', history: [{ role: 'user', text: '你好' }, { role: 'assistant', text: '你好呀' }],
    memory: { destination: '杭州', days: 3, budget: 2000, companions: '朋友', preferences: ['美食'] },
    localPersona: { id: 'custom', name: '阿南', userTitle: '朋友', catchphrase: '走，去看看', tone: '轻松幽默', interests: ['夜市', '拍照'] }
  });
  assert.equal(res.engine, 'cloudbase');
  assert.equal(captured.personaId, 'custom');
  assert.equal(captured.message, '帮我看看杭州');
  assert.equal(captured.history.length, 2);
  assert.equal(captured.customPersona.name, '阿南');
  assert.equal(captured.customPersona.userTitle, '朋友');
  assert.equal(captured.customPersona.tone, '轻松幽默');
  assert.equal(captured.customPersona.catchphrase, '走，去看看');
  assert.equal(captured.customPersona.interests, '夜市、拍照');
  assert.equal('persona' in captured, false);
  assert.equal('systemPrompt' in captured, false);
});

test('sync client: 请求期间新入队的数据不会被旧快照 ack 掉', () => {
  storage.resetDemo();
  storage.enqueueTripSync({ id: 't-old', destination: '北京', days: 2, budget: 1000 });
  const snapshot = storage.takeSyncSnapshot();
  storage.enqueueTripSync({ id: 't-new', destination: '成都', days: 1, budget: 800 });
  const left = storage.ackSync(snapshot);
  assert.equal(left, 1);
  assert.equal(storage.getSyncQueue().trips[0].id, 't-new');
});
