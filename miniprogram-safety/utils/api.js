// 网络层：3s 超时 + 任何失败自动降级到 core 本地逻辑（离线可用）
import {
  reply as coreReply,
  planTrip as corePlanTrip,
  translateOffline,
  extractFacts,
  mergeFacts
} from '../core/index.js';

var DEFAULT_BASE = 'http://127.0.0.1:8787';
var DEFAULT_TIMEOUT = 3000;

var offline = false;
var lastError = '';

function syncApp() {
  try {
    var app = getApp();
    if (app && app.globalData) app.globalData.offline = offline;
  } catch (e) {}
}

function markOffline(msg) {
  offline = true;
  lastError = msg || '';
  syncApp();
}

function markOnline() {
  offline = false;
  lastError = '';
  syncApp();
}

export function baseUrl() {
  try {
    var app = getApp();
    if (app && app.globalData && app.globalData.apiBase) return app.globalData.apiBase;
  } catch (e) {}
  return DEFAULT_BASE;
}

export function setApiBase(url) {
  try {
    var app = getApp();
    if (app && app.globalData && url) app.globalData.apiBase = String(url);
  } catch (e) {}
}

export function isOffline() {
  return offline;
}

export function lastErrorText() {
  return lastError;
}

export function request(path, options) {
  var opt = options || {};
  var timeout = opt.timeout || DEFAULT_TIMEOUT;
  return new Promise(function (resolve, reject) {
    var settled = false;
    var guard = setTimeout(function () {
      if (settled) return;
      settled = true;
      markOffline('请求超时');
      reject({ code: 'timeout', message: '请求超时（3 秒）' });
    }, timeout + 200);

    function finish(fn, payload) {
      if (settled) return;
      settled = true;
      clearTimeout(guard);
      fn(payload);
    }

    try {
      wx.request({
        url: baseUrl() + path,
        method: opt.method || 'GET',
        data: opt.data,
        timeout: timeout,
        header: { 'content-type': 'application/json' },
        success: function (res) {
          var body = res && res.data;
          if (res && res.statusCode >= 200 && res.statusCode < 300 && body && body.ok) {
            markOnline();
            finish(resolve, body.data);
          } else {
            var msg = (body && body.error && body.error.message) || ('HTTP ' + (res ? res.statusCode : 0));
            finish(reject, { code: 'http_error', message: msg, statusCode: res ? res.statusCode : 0 });
          }
        },
        fail: function (err) {
          var msg = (err && err.errMsg) || '网络不可用';
          markOffline(msg);
          finish(reject, { code: 'network', message: msg });
        }
      });
    } catch (e) {
      markOffline('请求异常');
      finish(reject, { code: 'exception', message: String(e && e.message) });
    }
  });
}

function lastUserText(messages) {
  var list = messages || [];
  for (var i = list.length - 1; i >= 0; i--) {
    if (list[i] && list[i].role === 'user') return list[i].text || '';
  }
  return '';
}

function localChat(payload) {
  var p = payload || {};
  var messages = p.messages || [];
  var facts = p.facts || {};
  var out = coreReply({ persona: p.persona, messages: messages, facts: facts });
  var merged = mergeFacts(facts, extractFacts(lastUserText(messages)));
  return {
    reply: out.text,
    engine: 'offline',
    intent: out.intent,
    tags: out.tags || [],
    facts: merged,
    offline: true
  };
}

// POST /api/chat，失败用 core reply()
export function chat(payload) {
  var p = payload || {};
  return request('/api/chat', {
    method: 'POST',
    data: { personaId: p.personaId, persona: p.persona, messages: p.messages, facts: p.facts }
  }).then(function (data) {
    return {
      reply: data.reply,
      engine: data.engine || 'rule',
      intent: data.intent || 'chat',
      tags: data.tags || [],
      facts: data.facts || p.facts || {},
      offline: false
    };
  }).catch(function (err) {
    markOffline(err && err.message);
    return localChat(p);
  });
}

// POST /api/trip/plan，失败用 core planTrip()
export function planTrip(payload) {
  var p = payload || {};
  return request('/api/trip/plan', {
    method: 'POST',
    data: {
      destination: p.destination,
      days: p.days,
      startDate: p.startDate,
      budget: p.budget,
      preferences: p.preferences,
      pace: p.pace
    }
  }).then(function (data) {
    return { trip: data, offline: false, engine: 'server' };
  }).catch(function (err) {
    markOffline(err && err.message);
    return { trip: corePlanTrip(p), offline: true, engine: 'offline' };
  });
}

// POST /api/translate，失败用 core translateOffline()
export function translate(text, to) {
  var target = to === 'zh' ? 'zh' : 'en';
  return request('/api/translate', {
    method: 'POST',
    data: { text: text, to: target }
  }).then(function (data) {
    return {
      text: data.text,
      engine: data.engine || 'offline',
      matched: !!data.matched,
      note: data.note || '',
      offline: false
    };
  }).catch(function (err) {
    markOffline(err && err.message);
    var r = translateOffline(text, target);
    return {
      text: r.text,
      engine: 'offline',
      matched: !!r.matched,
      note: r.note || '',
      offline: true
    };
  });
}

// best-effort 上报求助记录：失败不影响本地记录
export function postSos(record) {
  return request('/api/sos', {
    method: 'POST',
    data: {
      nickname: record && record.nickname,
      contact: record && record.contact,
      location: record && record.location,
      battery: record && record.battery,
      network: record && record.network,
      scenario: record && record.scenario,
      mode: record && record.mode,
      note: record && record.note
    },
    timeout: 2500
  }).then(function (data) {
    return { ok: true, record: data && data.record ? data.record : null, offline: false };
  }).catch(function (err) {
    markOffline(err && err.message);
    return { ok: false, record: null, offline: true };
  });
}

// 天气（可选增强）：失败返回 null，页面用本地文案兜底
export function weather(city) {
  var name = city || '杭州';
  return request('/api/weather?city=' + encodeURIComponent(name), { timeout: 2500 })
    .then(function (data) { return { data: data, offline: false }; })
    .catch(function () { return { data: null, offline: true }; });
}

// 健康检查：用于“我的”页显示服务端引擎状态
export function health() {
  return request('/api/health', { timeout: 2000 })
    .then(function (data) { return { ok: true, data: data, offline: false }; })
    .catch(function () { return { ok: false, data: null, offline: true }; });
}
