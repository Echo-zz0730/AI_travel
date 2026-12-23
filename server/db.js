// SQLite 数据层：所有 SQL 都集中在这里，路由与脚本只调用封装函数。
// 设计原则：
//   1. 数据库是“可选同步 + 服务端日志 + 离线知识库镜像”，不是主链路的硬依赖；
//   2. device_id 只保存加盐 SHA-256 哈希，不保存原始匿名设备标识；
//   3. better-sqlite3 同步 API 简单可靠，WAL 适合本机演示的低并发读写。
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const DB_FILE = process.env.TRAVEL_DB_PATH || join(here, 'data', 'travel.db');
const require = createRequire(import.meta.url);
const FACT_KEYS = ['destination', 'days', 'budget', 'companion', 'prefs'];
const MAX_BATCH = 500;

let Database = null;
let db = null;
let initError = '';
let journalMode = '';

try {
  const mod = require('better-sqlite3');
  Database = mod && mod.default ? mod.default : mod;
} catch (err) {
  initError = 'better-sqlite3 未安装: ' + String(err && err.message);
}

function nowIso(value) {
  if (value === undefined || value === null || value === '') return new Date().toISOString();
  const d = new Date(value);
  return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function str(value, max = 4000) {
  return String(value === undefined || value === null ? '' : value).slice(0, max);
}

function finiteOrNull(value) {
  const n = Number(value);
  return value !== null && value !== '' && Number.isFinite(n) ? n : null;
}

function parseJson(value, fallback) {
  try { return JSON.parse(value); } catch (e) { return fallback; }
}

export function hashDeviceId(raw) {
  const value = str(raw, 256).trim();
  if (!value) return null;
  return createHash('sha256').update('ai-travel-device|' + value).digest('hex');
}

// 未传 deviceId 的老接口按本机演示设备处理，仍然只写入哈希。
export function deviceKey(raw) {
  return hashDeviceId(raw) || hashDeviceId('local-demo-device');
}

function initialize() {
  if (db || initError) return;
  if (!Database) return;
  try {
    if (DB_FILE !== ':memory:') mkdirSync(dirname(DB_FILE), { recursive: true });
    db = new Database(DB_FILE);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.pragma('busy_timeout = 5000');
    db.pragma('synchronous = NORMAL');
    journalMode = String(db.pragma('journal_mode', { simple: true }) || '');
    db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS chat_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        engine TEXT NOT NULL DEFAULT '',
        latency_ms INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        client_id TEXT,
        UNIQUE (device_id, client_id),
        FOREIGN KEY (device_id) REFERENCES users(device_id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_chat_messages_device_time
        ON chat_messages(device_id, created_at DESC);
      CREATE TABLE IF NOT EXISTS fact_memory (
        device_id TEXT NOT NULL,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (device_id, key),
        FOREIGN KEY (device_id) REFERENCES users(device_id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS trip_plans (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id TEXT NOT NULL,
        city TEXT NOT NULL DEFAULT '',
        days INTEGER NOT NULL DEFAULT 0,
        budget INTEGER NOT NULL DEFAULT 0,
        plan_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        client_id TEXT,
        UNIQUE (device_id, client_id),
        FOREIGN KEY (device_id) REFERENCES users(device_id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_trip_plans_device_time
        ON trip_plans(device_id, created_at DESC);
      CREATE TABLE IF NOT EXISTS sos_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id TEXT NOT NULL,
        scene TEXT NOT NULL DEFAULT '',
        lat REAL,
        lng REAL,
        accuracy REAL,
        sms_text TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        client_id TEXT,
        payload_json TEXT,
        UNIQUE (device_id, client_id),
        FOREIGN KEY (device_id) REFERENCES users(device_id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_sos_records_device_time
        ON sos_records(device_id, created_at DESC);
      CREATE TABLE IF NOT EXISTS poi_knowledge (
        entity_id TEXT PRIMARY KEY,
        canonical_name TEXT NOT NULL,
        city TEXT NOT NULL DEFAULT '北京',
        theme TEXT NOT NULL DEFAULT '',
        tags_json TEXT NOT NULL DEFAULT '[]',
        summary TEXT NOT NULL DEFAULT '',
        lat REAL,
        lng REAL,
        source_url TEXT NOT NULL DEFAULT '',
        metadata_json TEXT NOT NULL DEFAULT '{}',
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_poi_knowledge_city_theme
        ON poi_knowledge(city, theme);
      CREATE TABLE IF NOT EXISTS food_knowledge (
        food_id TEXT PRIMARY KEY,
        city TEXT NOT NULL DEFAULT '',
        name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT '',
        summary TEXT NOT NULL DEFAULT '',
        area TEXT NOT NULL DEFAULT '',
        source_url TEXT NOT NULL DEFAULT '',
        metadata_json TEXT NOT NULL DEFAULT '{}',
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_food_knowledge_city
        ON food_knowledge(city);
      PRAGMA user_version = 1;
    `);
    // v1.1.0 的多城市知识记录带有 district/level/address/phone/来源等扩展字段；
    // 老数据库用 ADD COLUMN 无损升级，不需要删库重建。
    const poiCols = db.prepare('PRAGMA table_info(poi_knowledge)').all().map((c) => c.name);
    if (!poiCols.includes('metadata_json')) db.exec("ALTER TABLE poi_knowledge ADD COLUMN metadata_json TEXT NOT NULL DEFAULT '{}'");
    db.pragma('user_version = 3');
    db.prepare('SELECT 1 AS ok').get();
  } catch (err) {
    initError = String(err && err.message);
    try { if (db) db.close(); } catch (e) { /* ignore */ }
    db = null;
  }
}

initialize();

function assertDb() {
  if (!db) throw new Error('database_unavailable' + (initError ? ': ' + initError : ''));
  return db;
}

export function isAvailable() {
  return !!db;
}

export function status() {
  if (!db) return { ok: false, engine: 'sqlite', error: initError || 'not_initialized' };
  try {
    db.prepare('SELECT 1 AS ok').get();
    const tables = ['users', 'chat_messages', 'fact_memory', 'trip_plans', 'sos_records', 'poi_knowledge', 'food_knowledge'];
    const counts = {};
    for (const t of tables) counts[t] = db.prepare('SELECT COUNT(*) AS n FROM ' + t).get().n;
    return {
      ok: true,
      engine: 'sqlite',
      file: DB_FILE === ':memory:' ? ':memory:' : basename(DB_FILE),
      journal_mode: journalMode,
      sqlite_version: db.prepare('SELECT sqlite_version() AS v').get().v,
      counts
    };
  } catch (err) {
    return { ok: false, engine: 'sqlite', error: String(err && err.message) };
  }
}

function ensureUser(rawDeviceId, at) {
  assertDb();
  const key = deviceKey(rawDeviceId);
  db.prepare('INSERT OR IGNORE INTO users (device_id, created_at) VALUES (?, ?)').run(key, nowIso(at));
  return key;
}

function normalizeChatMessage(m) {
  if (!m || typeof m !== 'object') return null;
  let role = str(m.role || 'user', 16).toLowerCase();
  if (role === 'ai' || role === 'assistant') role = 'assistant';
  else if (role !== 'system') role = 'user';
  const content = str(m.content !== undefined ? m.content : m.text, 4000);
  if (!content) return null;
  let latency = Number(m.latencyMs !== undefined ? m.latencyMs : m.latency_ms);
  if (!Number.isFinite(latency) || latency < 0) latency = 0;
  return {
    role,
    content,
    engine: str(m.engine || (role === 'assistant' ? 'rule' : 'user'), 80),
    latencyMs: Math.min(600000, Math.round(latency)),
    createdAt: nowIso(m.createdAt || m.ts),
    clientId: m.clientId ? str(m.clientId, 160) : null
  };
}

// 批量写入对话，clientId 在同一设备内幂等（补传重试不会重复插入）。
export function saveChatMessages(rawDeviceId, messages) {
  const conn = assertDb();
  const rows = (Array.isArray(messages) ? messages : []).slice(0, MAX_BATCH)
    .map(normalizeChatMessage).filter(Boolean);
  if (!rows.length) return 0;
  let changed = 0;
  const tx = conn.transaction(() => {
    ensureUser(rawDeviceId, rows[0].createdAt);
    const insert = conn.prepare(`
      INSERT OR IGNORE INTO chat_messages
        (device_id, role, content, engine, latency_ms, created_at, client_id)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const r of rows) {
      const info = insert.run(deviceKey(rawDeviceId), r.role, r.content, r.engine, r.latencyMs, r.createdAt, r.clientId);
      changed += info.changes;
    }
  });
  tx();
  return changed;
}

// 写入/覆盖事实记忆（只接受约定的五类事实，value 以 JSON 文本保存）。
export function saveFacts(rawDeviceId, facts, updatedAt) {
  const conn = assertDb();
  if (!facts || typeof facts !== 'object') return 0;
  const at = nowIso(updatedAt);
  const entries = Object.keys(facts).filter((k) => FACT_KEYS.includes(k));
  if (!entries.length) return 0;
  let changed = 0;
  const tx = conn.transaction(() => {
    ensureUser(rawDeviceId, at);
    const upsert = conn.prepare(`
      INSERT INTO fact_memory (device_id, key, value, updated_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(device_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
    `);
    for (const k of entries) {
      const info = upsert.run(deviceKey(rawDeviceId), k, JSON.stringify(facts[k]), at);
      changed += info.changes;
    }
  });
  tx();
  return changed;
}

export function getFacts(rawDeviceId) {
  const conn = assertDb();
  const rows = conn.prepare('SELECT key, value FROM fact_memory WHERE device_id = ?').all(deviceKey(rawDeviceId));
  const out = {};
  for (const r of rows) out[r.key] = parseJson(r.value, null);
  return out;
}

export function listRecentChatMessages(rawDeviceId, limit = 50) {
  const conn = assertDb();
  return conn.prepare(`
    SELECT id, role, content, engine, latency_ms, created_at
    FROM chat_messages WHERE device_id = ? ORDER BY id DESC LIMIT ?
  `).all(deviceKey(rawDeviceId), Math.max(1, Math.min(200, Number(limit) || 50)))
    .map((r) => ({ id: r.id, role: r.role, content: r.content, engine: r.engine, latency_ms: r.latency_ms, created_at: r.created_at }));
}

export function saveTripPlan(rawDeviceId, trip, options) {
  const conn = assertDb();
  if (!trip || typeof trip !== 'object') return 0;
  const opt = options || {};
  const at = nowIso(opt.createdAt || trip.createdAt || trip.created_at);
  const clientId = str(opt.clientId || trip.id || '', 160) || null;
  const city = str(trip.destination || trip.city || '', 80);
  const days = Math.max(0, Math.round(Number(trip.days) || 0));
  const budget = Math.max(0, Math.round(Number(trip.budget) || 0));
  const planJson = JSON.stringify(trip);
  const tx = conn.transaction(() => {
    ensureUser(rawDeviceId, at);
    conn.prepare(`
      INSERT INTO trip_plans (device_id, city, days, budget, plan_json, created_at, client_id)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(device_id, client_id) DO UPDATE SET
        city = excluded.city, days = excluded.days, budget = excluded.budget,
        plan_json = excluded.plan_json, created_at = excluded.created_at
    `).run(deviceKey(rawDeviceId), city, days, budget, planJson, at, clientId);
  });
  tx();
  return 1;
}

export function listTripPlans(rawDeviceId, limit = 20) {
  const conn = assertDb();
  const rows = conn.prepare('SELECT id, city, days, budget, plan_json, created_at FROM trip_plans WHERE device_id = ? ORDER BY id DESC LIMIT ?')
    .all(deviceKey(rawDeviceId), Math.max(1, Math.min(200, Number(limit) || 20)));
  return rows.map((r) => Object.assign(parseJson(r.plan_json, {}), {
    _db_id: r.id, createdAt: r.created_at
  }));
}

export function saveSosRecord(rawDeviceId, record, options) {
  const conn = assertDb();
  if (!record || typeof record !== 'object') return 0;
  const opt = options || {};
  const at = nowIso(opt.createdAt || record.time || record.createdAt);
  const clientId = str(opt.clientId || record.id || '', 160) || null;
  const loc = record.location || {};
  const tx = conn.transaction(() => {
    ensureUser(rawDeviceId, at);
    conn.prepare(`
      INSERT INTO sos_records
        (device_id, scene, lat, lng, accuracy, sms_text, created_at, client_id, payload_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(device_id, client_id) DO UPDATE SET
        scene = excluded.scene, lat = excluded.lat, lng = excluded.lng,
        accuracy = excluded.accuracy, sms_text = excluded.sms_text,
        created_at = excluded.created_at, payload_json = excluded.payload_json
    `).run(deviceKey(rawDeviceId), str(record.scenario || record.scene || '', 40),
      finiteOrNull(loc.lat), finiteOrNull(loc.lng), finiteOrNull(loc.accuracy),
      str(record.smsText || record.sms_text || '', 8000), at, clientId, JSON.stringify(record));
  });
  tx();
  return 1;
}

export function listSosRecords(rawDeviceId, limit = 20) {
  const conn = assertDb();
  const rows = conn.prepare('SELECT id, scene, lat, lng, accuracy, sms_text, created_at, payload_json FROM sos_records WHERE device_id = ? ORDER BY id DESC LIMIT ?')
    .all(deviceKey(rawDeviceId), Math.max(1, Math.min(200, Number(limit) || 20)));
  return rows.map((r) => {
    const parsed = parseJson(r.payload_json, null);
    if (parsed && typeof parsed === 'object') {
      return Object.assign({}, parsed, { scene: parsed.scenario || r.scene, sms_text: parsed.smsText || r.sms_text });
    }
    return { id: r.id, scenario: r.scene, scene: r.scene, smsText: r.sms_text, sms_text: r.sms_text, time: r.created_at, location: { lat: r.lat, lng: r.lng, accuracy: r.accuracy } };
  });
}

// PWA 式补传入口：一次请求批量补上离线期间的对话、事实、行程和求助。
export function saveSyncBatch(rawDeviceId, payload) {
  const conn = assertDb();
  const p = payload || {};
  const out = { chatMessages: 0, facts: 0, tripPlans: 0, sosRecords: 0 };
  const tx = conn.transaction(() => {
    const at = nowIso(p.syncedAt);
    ensureUser(rawDeviceId, at);
    if (Array.isArray(p.chatMessages)) out.chatMessages = saveChatMessages(rawDeviceId, p.chatMessages);
    if (p.facts && typeof p.facts === 'object') out.facts = saveFacts(rawDeviceId, p.facts, at);
    if (Array.isArray(p.trips)) for (const trip of p.trips.slice(0, 200)) out.tripPlans += saveTripPlan(rawDeviceId, trip, { createdAt: at });
    if (Array.isArray(p.sosRecords)) for (const rec of p.sosRecords.slice(0, 200)) out.sosRecords += saveSosRecord(rawDeviceId, rec, { createdAt: at });
  });
  tx();
  return out;
}

export function replacePoiKnowledge(records) {
  const conn = assertDb();
  const list = Array.isArray(records) ? records : [];
  const at = nowIso();
  const clean = [];
  const seen = new Set();
  for (const r of list) {
    if (!r || typeof r !== 'object') continue;
    const entityId = str(r.entity_id || r.entityId || '', 160);
    const canonicalName = str(r.canonical_name || r.canonicalName || r.name || '', 200);
    if (!entityId || !canonicalName || seen.has(entityId)) continue;
    seen.add(entityId);
    const tags = Array.isArray(r.tags) ? r.tags : parseJson(r.tags_json || '[]', []);
    clean.push({
      entityId, canonicalName,
      city: str(r.city || '北京', 80),
      theme: str(r.theme || '', 80),
      tagsJson: JSON.stringify(Array.isArray(tags) ? tags.map((x) => str(x, 40)).filter(Boolean) : []),
      summary: str(r.summary || '', 6000),
      lat: finiteOrNull(r.lat), lng: finiteOrNull(r.lng),
      sourceUrl: str(r.source_url || r.sourceUrl || '', 1000),
      // 扩展信息（区县、等级、地址、电话、官方来源、数据批次等）统一放 metadata_json。
      metadataJson: (() => {
        const core = new Set(['entity_id','entityId','canonical_name','canonicalName','name','city','theme','tags','tags_json','summary','lat','lng','source_url','sourceUrl']);
        const meta = {};
        for (const k of Object.keys(r)) if (!core.has(k) && r[k] !== undefined) meta[k] = r[k];
        return JSON.stringify(meta).slice(0, 12000);
      })()
    });
  }
  const tx = conn.transaction(() => {
    conn.prepare('DELETE FROM poi_knowledge').run();
    const ins = conn.prepare(`
      INSERT INTO poi_knowledge
        (entity_id, canonical_name, city, theme, tags_json, summary, lat, lng, source_url, metadata_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const r of clean) ins.run(r.entityId, r.canonicalName, r.city, r.theme, r.tagsJson, r.summary, r.lat, r.lng, r.sourceUrl, r.metadataJson, at);
  });
  tx();
  return clean.length;
}

export function listPoiKnowledge(options) {
  const conn = assertDb();
  const o = options || {};
  const where = [];
  const args = [];
  if (o.city) { where.push('city = ?'); args.push(str(o.city, 80)); }
  if (o.theme) { where.push('theme = ?'); args.push(str(o.theme, 80)); }
  if (o.q) { where.push('(canonical_name LIKE ? OR summary LIKE ?)'); const q = '%' + str(o.q, 80) + '%'; args.push(q, q); }
  const limit = Math.max(1, Math.min(500, Number(o.limit) || 100));
  const sql = 'SELECT entity_id, canonical_name, city, theme, tags_json, summary, lat, lng, source_url, metadata_json FROM poi_knowledge' +
    (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY entity_id LIMIT ?';
  args.push(limit);
  return conn.prepare(sql).all(...args).map((r) => Object.assign({}, parseJson(r.metadata_json, {}), {
    entity_id: r.entity_id, canonical_name: r.canonical_name, city: r.city, theme: r.theme,
    tags: parseJson(r.tags_json, []), summary: r.summary, lat: r.lat, lng: r.lng, source_url: r.source_url
  }));
}

export function replaceFoodKnowledge(records) {
  const conn = assertDb();
  const list = Array.isArray(records) ? records : [];
  const at = nowIso();
  const clean = [];
  const seen = new Set();
  for (const r of list) {
    if (!r || typeof r !== 'object') continue;
    const foodId = str(r.food_id || r.foodId || '', 160);
    const name = str(r.name || r.canonical_name || '', 200);
    if (!foodId || !name || seen.has(foodId)) continue;
    seen.add(foodId);
    clean.push({
      foodId, name,
      city: str(r.city || '', 80),
      category: str(r.category || '', 80),
      summary: str(r.summary || '', 6000),
      area: str(r.area || '', 200),
      sourceUrl: str(r.source_url || r.sourceUrl || '', 1000),
      metadataJson: (() => {
        const core = new Set(['food_id', 'foodId', 'name', 'canonical_name', 'city', 'category', 'summary', 'area', 'source_url', 'sourceUrl', 'metadata_json']);
        const meta = {};
        for (const k of Object.keys(r)) if (!core.has(k) && r[k] !== undefined) meta[k] = r[k];
        const existing = parseJson(r.metadata_json, {});
        return JSON.stringify(Object.assign({}, existing, meta)).slice(0, 12000);
      })()
    });
  }
  const tx = conn.transaction(() => {
    conn.prepare('DELETE FROM food_knowledge').run();
    const ins = conn.prepare(`
      INSERT INTO food_knowledge (food_id, city, name, category, summary, area, source_url, metadata_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const r of clean) ins.run(r.foodId, r.city, r.name, r.category, r.summary, r.area, r.sourceUrl, r.metadataJson, at);
  });
  tx();
  return clean.length;
}

export function listFoodKnowledge(options) {
  const conn = assertDb();
  const o = options || {};
  const where = [];
  const args = [];
  if (o.city) { where.push('city = ?'); args.push(str(o.city, 80)); }
  if (o.category) { where.push('category = ?'); args.push(str(o.category, 80)); }
  if (o.q) { where.push('(name LIKE ? OR summary LIKE ?)'); const q = '%' + str(o.q, 80) + '%'; args.push(q, q); }
  const limit = Math.max(1, Math.min(500, Number(o.limit) || 100));
  const sql = 'SELECT food_id, city, name, category, summary, area, source_url, metadata_json FROM food_knowledge' +
    (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY food_id LIMIT ?';
  args.push(limit);
  return conn.prepare(sql).all(...args).map((r) => Object.assign({}, parseJson(r.metadata_json, {}), {
    food_id: r.food_id, city: r.city, name: r.name, category: r.category, summary: r.summary, area: r.area, source_url: r.source_url
  }));
}

export function close() {
  if (db) {
    try { db.close(); } catch (e) { /* ignore */ }
    db = null;
  }
}

export { DB_FILE, FACT_KEYS };
