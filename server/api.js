// 全部 /api 路由：业务验收只调用 db/ai 封装，不在路由里写裸 SQL。
import { readBody, ok, fail } from './http.js';
import * as store from './store.js';
import * as ai from './cloudbase-gateway.js';
import { normalizeChatRequest } from './chat-contract.js';
import * as db from './db.js';
import { planTrip, levelOf } from '../share/itinerary.js';
import { createSos, getScenarioList, cancelWindowMs, maxBatteryWarn } from '../share/sos.js';
import { PERSONAS } from '../share/persona.js';
import { quickPhrases, PHRASE_CATEGORIES } from '../share/translate.js';
import { PHRASES } from '../share/data/phrases.js';
import { hashString, mulberry32 } from '../share/util.js';

const startedAt = Date.now();

const CONDITIONS = [
  { condition: '晴', tips: ['紫外线偏强，防晒和帽子带上'] },
  { condition: '多云', tips: ['体感舒适，适合走长线'] },
  { condition: '小雨', tips: ['带折叠伞，把户外换成博物馆'] },
  { condition: '阴', tips: ['光线柔和，拍照出片'] },
  { condition: '阵雨', tips: ['随身雨衣比伞更抗风'] }
];

function mockWeather(city) {
  const day = new Date().toISOString().slice(0, 10);
  const rnd = mulberry32(hashString(city + '|' + day));
  const c = CONDITIONS[Math.floor(rnd() * CONDITIONS.length)];
  const temp = 12 + Math.floor(rnd() * 16);
  return {
    city,
    temp,
    condition: c.condition,
    tips: c.tips.concat(temp <= 16 ? ['早晚加一件薄外套'] : ['注意补水']),
    source: 'mock',
    date: day
  };
}

function rawDeviceId(body) {
  return body && typeof body === 'object' ? (body.deviceId || body.device_id || '') : '';
}

function clientIdOf(value) {
  const s = String(value || '').trim();
  return s ? s.slice(0, 140) : null;
}

// 数据库是可选增强：日志写入失败只记控制台，不能让对话/行程/求助主链路失败。
function safeDb(label, fn) {
  try {
    return fn();
  } catch (err) {
    console.error('[db] ' + label + ' failed:', err && err.message ? err.message : err);
    return null;
  }
}

async function handleChat(req, res) {
  const body = await readBody(req);
  const profile = store.getProfile();
  // 契约归一：新 {message,history,memory,personaId,customPersona} 与旧 {messages,facts,persona} 都支持。
  // 预设系统提示只在服务端构造；客户端传来的预设 persona 文案会被忽略。
  const norm = normalizeChatRequest(body, profile);
  if (!norm.ok) return fail(res, 400, 'bad_request', norm.error);
  const result = await ai.chat({
    persona: norm.persona,
    personaId: norm.personaId,
    personaName: norm.personaName,
    personaKey: norm.personaKey,
    systemPrompt: norm.systemPrompt,
    messages: norm.messages,
    facts: norm.facts,
    deviceId: rawDeviceId(body),
    threadId: typeof body.threadId === 'string' ? body.threadId.trim().slice(0, 160) : ''
  });
  const lastUser = [...norm.messages].reverse().find((m) => m.role === 'user');
  const now = new Date().toISOString();
  const exchangeId = clientIdOf(body.exchangeId);

  // 兼容旧版 JSON 日志，同时把明细写入 SQLite（有 deviceId 就归属该匿名设备）。
  store.addChat({
    ts: now,
    personaId: norm.personaId || null,
    user: lastUser ? (lastUser.text || lastUser.content || '') : '',
    reply: result.reply,
    engine: result.engine
  });

  safeDb('chat', () => {
    const rows = [];
    if (lastUser) {
      rows.push({
        role: 'user',
        content: lastUser.text || lastUser.content || '',
        engine: 'user',
        latencyMs: 0,
        createdAt: now,
        clientId: exchangeId ? exchangeId + ':u' : null
      });
    }
    rows.push({
      role: 'assistant',
      content: result.reply,
      engine: result.engine || 'rule',
      latencyMs: Number(result.latency_ms || result.latencyMs || 0) || 0,
      createdAt: now,
      clientId: exchangeId ? exchangeId + ':a' : null
    });
    db.saveChatMessages(rawDeviceId(body), rows);
    db.saveFacts(rawDeviceId(body), result.facts || {}, now);
  });

  ok(res, result);
}

async function handleTrip(req, res) {
  const body = await readBody(req);
  const destination = String(body.destination || '').trim();
  if (!destination) return fail(res, 400, 'bad_request', '目的地不能为空');
  const days = Number(body.days) || 3;
  if (days < 1 || days > 10) return fail(res, 400, 'bad_request', '天数需在 1-10 之间');
  const trip = planTrip({
    destination,
    days,
    startDate: body.startDate,
    budget: Number(body.budget) || 2000,
    preferences: body.preferences,
    pace: body.pace
  });
  store.addTrip(trip);
  safeDb('trip', () => db.saveTripPlan(rawDeviceId(body), trip, { clientId: clientIdOf(body.clientId) || trip.id }));
  ok(res, trip);
}

async function handleTranslate(req, res) {
  const body = await readBody(req);
  const text = String(body.text || '').trim();
  if (!text) return fail(res, 400, 'bad_request', 'text 不能为空');
  if (text.length > 500) return fail(res, 400, 'bad_request', '单次最多 500 字');
  ok(res, await ai.translate({ text, to: body.to }));
}

async function handleSos(req, res) {
  const body = await readBody(req);
  const profile = store.getProfile();
  const record = createSos({
    userId: profile.userId,
    nickname: body.nickname || profile.nickname,
    contact: body.contact || profile.contact,
    location: body.location,
    battery: body.battery,
    network: body.network,
    scenario: body.scenario,
    mode: body.mode,
    note: body.note
  });
  store.addSos(record);
  safeDb('sos', () => db.saveSosRecord(rawDeviceId(body), record, { clientId: clientIdOf(body.clientId) || record.id }));
  ok(res, { record, smsText: record.smsText, cancelWindowMs, maxBatteryWarn });
}

async function handleSync(req, res) {
  const body = await readBody(req, 2 * 1024 * 1024);
  const deviceId = rawDeviceId(body);
  if (typeof deviceId !== 'string' || !deviceId.trim() || deviceId.length > 200) {
    return fail(res, 400, 'bad_request', 'deviceId 不能为空且不超过 200 字符');
  }
  const chats = Array.isArray(body.chatMessages) ? body.chatMessages : [];
  const trips = Array.isArray(body.trips) ? body.trips : (Array.isArray(body.tripPlans) ? body.tripPlans : []);
  const sosRecords = Array.isArray(body.sosRecords) ? body.sosRecords : (Array.isArray(body.sos) ? body.sos : []);
  const facts = body.facts && typeof body.facts === 'object' && !Array.isArray(body.facts) ? body.facts : {};
  if (chats.length > 500 || trips.length > 200 || sosRecords.length > 200) {
    return fail(res, 400, 'bad_request', '单次补传数量超出上限（对话 500 / 行程 200 / 求助 200）');
  }
  if (!db.isAvailable()) return fail(res, 503, 'db_unavailable', 'SQLite 暂不可用，本地数据已保留，请稍后再试');
  try {
    const synced = db.saveSyncBatch(deviceId, {
      chatMessages: chats,
      facts,
      trips,
      sosRecords,
      syncedAt: new Date().toISOString()
    });
    return ok(res, { synced, serverTime: new Date().toISOString() });
  } catch (err) {
    console.error('[sync]', err && err.message ? err.message : err);
    return fail(res, 503, 'sync_failed', '同步暂时失败，本地数据仍在待同步队列');
  }
}

export async function handleApi(req, res, url) {
  const path = url.pathname;
  const method = req.method || 'GET';

  try {
    if (path === '/api/health' && method === 'GET') {
      const dbInfo = db.status();
      const health = {
        status: 'ok',
        version: '1.1.0',
        name: 'AI伴游',
        uptime: Math.round((Date.now() - startedAt) / 1000),
        engines: ai.engines(),
        db: dbInfo.ok ? 'ok' : 'unavailable',
        dbInfo,
        now: new Date().toISOString()
      };
      if (typeof ai.health === 'function') Object.assign(health, ai.health());
      return ok(res, health);
    }

    if (path === '/api/sync' && method === 'POST') {
      return await handleSync(req, res);
    }

    if (path === '/api/personas' && method === 'GET') {
      return ok(res, PERSONAS);
    }

    if (path === '/api/pois' && method === 'GET') {
      if (!db.isAvailable()) return fail(res, 503, 'db_unavailable', 'SQLite 暂不可用，离线知识仍可从小程序内置 JSON 读取');
      const city = url.searchParams.get('city') || '北京';
      const rows = db.listPoiKnowledge({
        city: city === 'all' ? '' : city,
        theme: url.searchParams.get('theme') || '',
        q: url.searchParams.get('q') || '',
        limit: url.searchParams.get('limit') || 100
      });
      return ok(res, rows);
    }

    if (path === '/api/foods' && method === 'GET') {
      if (!db.isAvailable()) return fail(res, 503, 'db_unavailable', 'SQLite 暂不可用');
      const city = url.searchParams.get('city') || '';
      const rows = db.listFoodKnowledge({
        city: city === 'all' ? '' : city,
        category: url.searchParams.get('category') || '',
        q: url.searchParams.get('q') || '',
        limit: url.searchParams.get('limit') || 100
      });
      return ok(res, rows);
    }

    if (path === '/api/chat' && method === 'POST') {
      return await handleChat(req, res);
    }

    if (path === '/api/chat/history' && method === 'GET') {
      if (!db.isAvailable()) return fail(res, 503, 'db_unavailable', 'SQLite 暂不可用');
      const deviceId = url.searchParams.get('deviceId') || '';
      if (!deviceId) return fail(res, 400, 'bad_request', 'deviceId 不能为空');
      return ok(res, db.listRecentChatMessages(deviceId, url.searchParams.get('limit') || 50));
    }

    if (path === '/api/trip/plan' && method === 'POST') {
      return await handleTrip(req, res);
    }

    if (path === '/api/trips' && method === 'GET') {
      if (url.searchParams.get('deviceId')) {
        if (!db.isAvailable()) return fail(res, 503, 'db_unavailable', 'SQLite 暂不可用');
        return ok(res, db.listTripPlans(url.searchParams.get('deviceId'), url.searchParams.get('limit')));
      }
      return ok(res, store.load().trips);
    }

    if (path === '/api/translate' && method === 'POST') {
      return await handleTranslate(req, res);
    }

    if (path === '/api/phrases' && method === 'GET') {
      const cat = url.searchParams.get('category');
      return ok(res, { categories: PHRASE_CATEGORIES, phrases: quickPhrases(cat || 'all'), total: PHRASES.length });
    }

    if (path === '/api/weather' && method === 'GET') {
      const city = url.searchParams.get('city') || '杭州';
      return ok(res, mockWeather(city));
    }

    if (path === '/api/sos' && method === 'POST') {
      return await handleSos(req, res);
    }

    if (path === '/api/sos' && method === 'GET') {
      const deviceId = url.searchParams.get('deviceId');
      if (deviceId) {
        if (!db.isAvailable()) return fail(res, 503, 'db_unavailable', 'SQLite 暂不可用');
        return ok(res, db.listSosRecords(deviceId, url.searchParams.get('limit')));
      }
      return ok(res, store.load().sos.slice(0, 20));
    }

    if (path === '/api/sos/meta' && method === 'GET') {
      return ok(res, { scenarios: getScenarioList(), cancelWindowMs, maxBatteryWarn });
    }

    if (path === '/api/profile' && method === 'GET') {
      return ok(res, store.getProfile());
    }

    if (path === '/api/profile' && method === 'PUT') {
      const body = await readBody(req);
      return ok(res, store.setProfile(body));
    }

    if (path === '/api/reset' && method === 'POST') {
      return ok(res, store.reset());
    }

    return fail(res, 404, 'not_found', '接口不存在：' + path);
  } catch (err) {
    const msg = String(err && err.message);
    if (msg === 'invalid json' || msg === 'payload too large') {
      return fail(res, 400, 'bad_request', msg);
    }
    console.error('[api]', path, err);
    return fail(res, 500, 'internal_error', msg || '服务器内部错误');
  }
}
