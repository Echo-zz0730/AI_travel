import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

// 用独立临时数据库测试，不污染 server/data 下的演示库。
const tmp = mkdtempSync(join(tmpdir(), 'ai-travel-db-'));
const dbFile = join(tmp, 'travel.db');
process.env.TRAVEL_DB_PATH = dbFile;
const db = await import('../server/db.js');
const require = createRequire(import.meta.url);

after(() => {
  db.close();
  try { rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* ignore */ }
});

const RAW = 'dev-raw-never-store-me-2026';
const RAW2 = 'dev-offline-queue-2026';

test('db: 启动自动建表、WAL 开启、状态可观测', () => {
  const st = db.status();
  assert.equal(st.ok, true);
  assert.equal(st.engine, 'sqlite');
  assert.equal(String(st.journal_mode).toLowerCase(), 'wal');
  for (const name of ['users', 'chat_messages', 'fact_memory', 'trip_plans', 'sos_records', 'poi_knowledge']) {
    assert.equal(typeof st.counts[name], 'number', '缺少表 ' + name);
  }
});

test('db: 对话与事实写入 SQLite，device_id 只存哈希且补传幂等', () => {
  const rows = [
    { role: 'user', content: '我想去杭州玩三天，预算2000', engine: 'user', createdAt: '2026-12-01T10:00:00.000Z', clientId: 'ex-1:u' },
    { role: 'assistant', content: '杭州三天可以这样排。', engine: 'glm-4-flash-250414', latencyMs: 2840, createdAt: '2026-12-01T10:00:03.000Z', clientId: 'ex-1:a' }
  ];
  assert.equal(db.saveChatMessages(RAW, rows), 2);
  assert.equal(db.saveChatMessages(RAW, rows), 0, '相同 clientId 不应重复插入');
  assert.equal(db.saveFacts(RAW, { destination: '杭州', days: 3, budget: 2000, prefs: ['美食'], ignored: 'x' }), 4);
  assert.deepEqual(db.getFacts(RAW), { destination: '杭州', days: 3, budget: 2000, prefs: ['美食'] });
  const recent = db.listRecentChatMessages(RAW, 50);
  assert.equal(recent.length, 2);
  assert.equal(recent[0].role, 'assistant');
  assert.equal(recent[0].latency_ms, 2840);
  assert.equal(recent[0].engine, 'glm-4-flash-250414');

  // 仅测试用只读连接核对隐私：device_id 是加盐 SHA-256，不是原始设备号。
  const probe = new (require('better-sqlite3'))(dbFile, { readonly: true });
  const row = probe.prepare('SELECT device_id FROM users').get();
  probe.close();
  assert.notEqual(row.device_id, RAW);
  assert.equal(row.device_id.length, 64);
  assert.equal(row.device_id, db.hashDeviceId(RAW));
});

test('db: 行程、求助记录写入与列表回放', () => {
  const trip = { id: 'trip-db-1', destination: '北京', days: 2, budget: 1800, summary: '北京两日', dayPlans: [] };
  assert.equal(db.saveTripPlan(RAW, trip), 1);
  assert.equal(db.saveTripPlan(RAW, Object.assign({}, trip, { budget: 1900 })), 1);
  const trips = db.listTripPlans(RAW, 20);
  assert.equal(trips.length, 1);
  assert.equal(trips[0].budget, 1900);

  const rec = {
    id: 'sos-db-1', scenario: 'medical', smsText: '【AI伴游】医疗求助 13800138000',
    time: '2026-12-01T10:05:00.000Z', location: { lat: 39.9, lng: 116.4, accuracy: 18 }
  };
  assert.equal(db.saveSosRecord(RAW, rec), 1);
  const list = db.listSosRecords(RAW, 20);
  assert.equal(list.length, 1);
  assert.equal(list[0].scenario, 'medical');
  assert.ok(list[0].smsText.includes('13800138000'));
  const latest = db.listRecentChatMessages(RAW, 1);
  assert.equal(latest.length, 1);
});

test('db: /api/sync 批量补传的持久化内核可重放', () => {
  const payload = {
    chatMessages: [
      { role: 'user', content: '离线时说的话', engine: 'user', clientId: 'off-1:u', createdAt: '2026-12-02T01:00:00.000Z' },
      { role: 'assistant', content: '离线规则回复', engine: 'rule', latencyMs: 12, clientId: 'off-1:a', createdAt: '2026-12-02T01:00:00.020Z' }
    ],
    facts: { destination: '西安', days: 3, budget: 2500, prefs: ['美食'] },
    trips: [{ id: 'sync-trip-1', destination: '西安', days: 3, budget: 2500, dayPlans: [] }],
    sosRecords: [{ id: 'sync-sos-1', scenario: 'police', smsText: '测试求助短信', location: { lat: 34.2, lng: 108.9 } }]
  };
  const first = db.saveSyncBatch(RAW2, payload);
  assert.equal(first.chatMessages, 2);
  assert.equal(first.facts, 4);
  assert.equal(first.tripPlans, 1);
  assert.equal(first.sosRecords, 1);
  const again = db.saveSyncBatch(RAW2, payload);
  assert.equal(again.chatMessages, 0, '重复补传不应追加聊天记录');
  assert.equal(db.listRecentChatMessages(RAW2, 50).length, 2);
  assert.equal(db.listTripPlans(RAW2, 20).length, 1);
  assert.equal(db.listSosRecords(RAW2, 20).length, 1);
  assert.equal(db.getFacts(RAW2).destination, '西安');
});

test('db: 知识库可替换并可按城市/主题查询', () => {
  const n = db.replacePoiKnowledge([
    { entity_id: 'p1', canonical_name: '故宫博物院', city: '北京', theme: '博物展馆', tags: ['赏花', '人文'], summary: '测试简介', lat: 39.9163, lng: 116.3972, source_url: 'https://example.test/p1', district: '东城区', level: '5A', address: '测试地址', phone: '010-00000000', source_name: '测试官方来源', dataset: 'unit-test' },
    { entity_id: 'p2', canonical_name: '颐和园', city: '北京', theme: '历史古迹', tags: ['赏花'], summary: '测试简介2', lat: 39.9999, lng: 116.2755, source_url: 'https://example.test/p2' }
  ]);
  assert.equal(n, 2);
  assert.equal(db.status().counts.poi_knowledge, 2);
  const list = db.listPoiKnowledge({ city: '北京', theme: '博物展馆' });
  assert.equal(list.length, 1);
  assert.equal(list[0].canonical_name, '故宫博物院');
  assert.deepEqual(list[0].tags, ['赏花', '人文']);
  assert.equal(list[0].district, '东城区');
  assert.equal(list[0].level, '5A');
  assert.equal(list[0].address, '测试地址');
  assert.equal(list[0].phone, '010-00000000');
  assert.equal(list[0].source_name, '测试官方来源');
  assert.equal(list[0].dataset, 'unit-test');
  assert.equal(db.listPoiKnowledge({ q: '颐和' })[0].entity_id, 'p2');
});
