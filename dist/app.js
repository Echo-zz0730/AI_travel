// AI伴游 · H5 演示站（纯原生 ESM，无构建依赖，可离线）
// 业务逻辑一律复用 /core/*（即 share/*），与小程序同源同逻辑。
import {
  PERSONAS,
  getPersona,
  normalizePersona,
  reply as ruleReply,
  extractFacts,
  mergeFacts,
  trimMessages,
  money,
  formatDate,
  addDays,
  daysBetween,
  planTrip
} from './core/index.js';
import { mountTrip } from './views/trip.js';
import { mountTranslate } from './views/translate.js';
import { mountSos } from './views/sos.js';

var KEYS = {
  profile: 'ai-travel:profile',
  messages: 'ai-travel:messages',
  facts: 'ai-travel:facts',
  trip: 'ai-travel:trip',
  thread: 'ai-travel:thread'
};
var MAX_MESSAGES = 40;
var ROUTES = ['home', 'chat', 'trip', 'translate', 'sos', 'profile'];
var TITLES = {
  home: '首页',
  chat: '陪伴',
  trip: '行程',
  translate: '翻译',
  sos: '紧急求助',
  profile: '我的'
};
var QUICK_ASKS = [
  '帮我排个杭州 3 天行程',
  '一个人晚上出门安全吗',
  '怎么用离线翻译'
];

var screenEl = document.getElementById('screen');
var viewEl = document.getElementById('view');
var toastEl = document.getElementById('toast');
var fabEl = document.getElementById('fab');
var offlineBadge = document.getElementById('offlineBadge');
var overlayHost = document.getElementById('overlayHost');

/* ---------------- 基础工具 ---------------- */
function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
    if (ch === '&') return '&amp;';
    if (ch === '<') return '&lt;';
    if (ch === '>') return '&gt;';
    if (ch === '"') return '&quot;';
    return '&#39;';
  });
}
function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}
function hhmm(ts) {
  var d = new Date(ts || Date.now());
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}
function dateShort(value) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!m) return String(value || '');
  return Number(m[2]) + '月' + Number(m[3]) + '日';
}
function greeting() {
  var h = new Date().getHours();
  if (h < 6) return '夜深了';
  if (h < 11) return '早上好';
  if (h < 14) return '中午好';
  if (h < 18) return '下午好';
  return '晚上好';
}
function num(value, fallback) {
  var n = Number(value);
  return isNaN(n) ? fallback : n;
}

/* ---------------- 本地持久化 ---------------- */
function readJSON(key, fallback) {
  try {
    var raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    var val = JSON.parse(raw);
    return val == null ? fallback : val;
  } catch (err) {
    return fallback;
  }
}
function writeJSON(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    /* 隐私模式下忽略写入失败，演示继续 */
  }
}

/* ---------------- 演示数据 ---------------- */
function demoProfile() {
  return {
    userId: 'demo-user',
    nickname: '小满',
    personaId: 'gentle',
    persona: normalizePersona({ id: 'gentle' }),
    contact: { name: '妈妈', phone: '13800138000' },
    language: 'en',
    budgetHabit: 2000,
    travelPrefs: ['美食', '拍照']
  };
}
function demoItinerary() {
  return planTrip({
    destination: '杭州',
    days: 3,
    startDate: addDays(formatDate(new Date()), 3),
    budget: 2000,
    preferences: ['美食', '拍照'],
    pace: 'balanced'
  });
}

/* ---------------- 全局状态 ---------------- */
var firstRun = false;
try {
  firstRun = !window.localStorage.getItem(KEYS.profile);
} catch (err) {
  firstRun = false;
}

var state = {
  profile: Object.assign(demoProfile(), readJSON(KEYS.profile, null) || {}),
  messages: readJSON(KEYS.messages, []),
  facts: readJSON(KEYS.facts, {}),
  trip: readJSON(KEYS.trip, null),
  threadId: readJSON(KEYS.thread, ''),
  offline: false
};
if (!state.threadId) state.threadId = 'h5-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
state.profile.contact = Object.assign({ name: '', phone: '' }, state.profile.contact || {});
if (!Array.isArray(state.messages)) state.messages = [];
if (state.trip && !Array.isArray(state.trip.dayPlans)) state.trip = null;

if (firstRun) {
  state.profile = demoProfile();
  state.messages = [];
  state.facts = { destination: '杭州', days: 3, budget: 2000, prefs: ['美食', '拍照'] };
  state.trip = demoItinerary();
}

function persistAll() {
  writeJSON(KEYS.profile, state.profile);
  writeJSON(KEYS.messages, state.messages.slice(-MAX_MESSAGES));
  writeJSON(KEYS.facts, state.facts);
  writeJSON(KEYS.trip, state.trip);
  writeJSON(KEYS.thread, state.threadId);
}
persistAll();

/* ---------------- 网络请求（默认 3s；对话等模型生成时用更长超时）+ 本地降级 ---------------- */
var TIMEOUT_MS = 3000;
function api(path, options) {
  var opts = options || {};
  var wait = opts.timeoutMs || TIMEOUT_MS;
  var ctrl = new AbortController();
  var timer = setTimeout(function () { ctrl.abort(); }, wait);
  return fetch(path, {
    method: opts.method || 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    signal: ctrl.signal,
    cache: 'no-store'
  })
    .then(function (res) {
      return res.json().then(function (payload) {
        if (!res.ok || !payload || payload.ok === false) {
          var msg = payload && payload.error && payload.error.message ? payload.error.message : 'HTTP ' + res.status;
          throw new Error(msg);
        }
        return payload.data;
      });
    })
    .finally(function () { clearTimeout(timer); });
}

/* ---------------- 轻交互 ---------------- */
var toastTimer = null;
function toast(text) {
  toastEl.textContent = text;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 1800);
}
function setOffline(on) {
  state.offline = !!on;
  offlineBadge.hidden = !state.offline;
}
function copyText(text) {
  var value = String(text || '');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(value).then(function () {
      toast('已复制');
    }).catch(function () {
      fallbackCopy(value);
    });
    return;
  }
  fallbackCopy(value);
}
function fallbackCopy(value) {
  try {
    var ta = document.createElement('textarea');
    ta.value = value;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    var ok = document.execCommand('copy');
    document.body.removeChild(ta);
    toast(ok ? '已复制' : '复制失败，请长按选择');
  } catch (err) {
    toast('复制失败，请长按选择');
  }
}

/* ---------------- 人格与记忆 ---------------- */
function personaOf() {
  var prof = state.profile || {};
  if (prof.persona && prof.persona.name) return normalizePersona(prof.persona);
  return normalizePersona(getPersona(prof.personaId));
}
function memoryLine() {
  var f = state.facts || {};
  var parts = [];
  if (f.destination) parts.push(f.destination);
  if (f.days) parts.push(f.days + ' 天');
  if (f.budget) parts.push('预算 ' + f.budget);
  if (!parts.length) return '我还不了解你的计划';
  return '记住：' + parts.join(' · ');
}

/* ---------------- 路由 ---------------- */
var cleanups = [];
var pendingPrompt = '';

function routeFromHash() {
  var m = /^#\/([a-z]+)/.exec(location.hash || '');
  if (m && ROUTES.indexOf(m[1]) >= 0) return m[1];
  return 'home';
}
function go(route) {
  var next = '#/' + route;
  if (location.hash === next) render();
  else location.hash = next;
}

var ctx = {
  state: state,
  api: api,
  save: persistAll,
  setOffline: setOffline,
  toast: toast,
  go: go,
  copy: copyText,
  setPrefill: function (text) { pendingPrompt = text; },
  consumePrefill: function () {
    var text = pendingPrompt;
    pendingPrompt = '';
    return text;
  },
  onCleanup: function (fn) { cleanups.push(fn); },
  reload: function () { render(); }
};

function render() {
  var route = routeFromHash();

  for (var i = 0; i < cleanups.length; i++) {
    try { cleanups[i](); } catch (err) { /* 清理失败不阻塞渲染 */ }
  }
  cleanups = [];
  overlayHost.innerHTML = '';

  screenEl.dataset.route = route;
  document.title = 'AI伴游 · ' + TITLES[route];
  fabEl.hidden = !(route === 'home' || route === 'chat');

  var tabs = document.querySelectorAll('.tab');
  for (var t = 0; t < tabs.length; t++) {
    if (tabs[t].dataset.route === route) tabs[t].setAttribute('aria-current', 'page');
    else tabs[t].removeAttribute('aria-current');
  }

  viewEl.innerHTML = '';
  var page = document.createElement('div');
  page.className = 'page';
  viewEl.appendChild(page);

  try {
    if (route === 'home') mountHome(page, ctx);
    else if (route === 'chat') mountChat(page, ctx);
    else if (route === 'trip') mountTrip(page, ctx);
    else if (route === 'translate') mountTranslate(page, ctx);
    else if (route === 'sos') mountSos(page, ctx);
    else mountProfile(page, ctx);
  } catch (err) {
    page.innerHTML = '<div class="error-box">页面渲染失败：' + esc(err && err.message ? err.message : err) + '</div>';
    if (window.console) console.error(err);
  }
}

/* ---------------- 首页 ---------------- */
function tripCountdown(trip) {
  var today = formatDate(new Date());
  var left = daysBetween(today, trip.startDate);
  var total = Math.max(1, Number(trip.days) || 1);
  var passed = daysBetween(trip.startDate, today);
  if (left > 0) {
    var pct = Math.round(Math.min(1, Math.max(0.08, (14 - left) / 14)) * 100);
    return { label: '还有 ' + left + ' 天', pct: pct, meta: '准备中' };
  }
  if (passed >= 0 && passed < total) {
    return {
      label: '第 ' + (passed + 1) + ' / ' + total + ' 天',
      pct: Math.round(((passed + 1) / total) * 100),
      meta: '进行中'
    };
  }
  return { label: '行程已结束', pct: 100, meta: '可以再排一版' };
}

var QUICK_ENTRIES = [
  { go: 'trip', ico: '🧭', title: '智能规划', desc: '天数和预算丢给我，排到每天' },
  { go: 'translate', ico: '🌐', title: '实时翻译', desc: '离线也能开口，点一下就行' },
  { go: 'profile', ico: '👤', title: '人格设定', desc: '换个说话的人，也换种旅行' },
  { go: 'sos', ico: '🆘', title: '紧急求助', desc: '长按 1.5 秒，位置短信一起发' }
];

function mountHome(root, ctx) {
  var p = personaOf();
  var trip = state.trip;
  var contact = state.profile.contact || {};
  var contactSet = !!(contact.phone && String(contact.phone).trim());
  var html = [];

  html.push('<div class="home">');
  html.push('<header class="hero">');
  html.push('<div class="hero-top">');
  html.push('<div>');
  html.push('<p class="hero-hi">' + esc(greeting()) + '，' + esc(state.profile.nickname || '旅行者') + '</p>');
  html.push('<p class="hero-tip" id="homeTip">今天也照顾好自己，路上慢一点</p>');
  html.push('</div>');
  html.push('<button class="hero-avatar" type="button" data-go="profile" aria-label="切换人格：' + esc(p.name) + '">');
  html.push('<span class="hero-emoji">' + esc(p.emoji) + '</span>');
  html.push('<span class="hero-pname">' + esc(p.name) + '</span>');
  html.push('</button>');
  html.push('</div>');
  html.push('</header>');

  html.push('<div class="scroll home-scroll">');

  if (trip) {
    var cd = tripCountdown(trip);
    html.push('<section class="card trip-card" aria-label="下一次出发">');
    html.push('<div class="trip-card-head"><span class="tag-label">下一次出发</span>');
    html.push('<span class="countdown">' + esc(cd.label) + '</span></div>');
    html.push('<h2 class="trip-dest">' + esc(trip.destination) + '</h2>');
    html.push('<p class="trip-dates">' + esc(dateShort(trip.startDate)) + ' – ' + esc(dateShort(trip.endDate)) + ' · ' + trip.days + ' 天 · ' + esc(trip.level) + '</p>');
    html.push('<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + cd.pct + '"><i style="width:' + cd.pct + '%"></i></div>');
    html.push('<div class="progress-meta"><span>' + esc(cd.meta) + '</span><span>预算 ' + money(trip.budget) + '</span></div>');
    html.push('<button class="btn" type="button" data-go="trip">查看行程</button>');
    html.push('</section>');
  } else {
    html.push('<section class="card trip-card" aria-label="下一次出发">');
    html.push('<div class="trip-card-head"><span class="tag-label">下一次出发</span><span class="countdown soft">还没排</span></div>');
    html.push('<div class="trip-empty"><span class="trip-empty-ico">🧳</span><div>');
    html.push('<p class="trip-empty-title">还没有行程</p>');
    html.push('<p class="trip-empty-sub">告诉我城市和天数，我几分钟排好</p>');
    html.push('</div></div>');
    html.push('<button class="btn" type="button" data-go="trip">让 AI 帮我排一版</button>');
    html.push('</section>');
  }

  html.push('<h2 class="section-label">常用入口</h2>');
  html.push('<div class="quick-grid">');
  for (var i = 0; i < QUICK_ENTRIES.length; i++) {
    var q = QUICK_ENTRIES[i];
    html.push('<button class="quick" type="button" data-go="' + q.go + '">');
    html.push('<span class="q-ico">' + q.ico + '</span>');
    html.push('<span class="q-title">' + q.title + '</span>');
    html.push('<span class="q-desc">' + q.desc + '</span>');
    html.push('</button>');
  }
  html.push('</div>');

  html.push('<button class="safety-bar ' + (contactSet ? 'ok' : 'warn') + '" type="button" data-go="profile">');
  html.push('<span class="dot"></span>');
  if (contactSet) {
    html.push('<span>紧急联系人 ' + esc(contact.name || '已设置') + ' · 已设置</span>');
  } else {
    html.push('<span>紧急联系人未设置 · 去「我的」补上</span>');
  }
  html.push('<span class="chev">›</span>');
  html.push('</button>');

  html.push('<p class="foot-note">零成本演示版 · 无 Key 也能用</p>');
  html.push('</div>');
  html.push('</div>');

  root.innerHTML = html.join('');

  root.querySelectorAll('[data-go]').forEach(function (btn) {
    btn.addEventListener('click', function () { go(btn.dataset.go); });
  });

  var city = trip ? trip.destination : '杭州';
  api('/api/weather?city=' + encodeURIComponent(city)).then(function (w) {
    var tip = root.querySelector('#homeTip');
    if (!tip || !w || w.temp == null) return;
    var extra = w.tips && w.tips[0] ? '，' + w.tips[0] : '';
    tip.textContent = city + '今天 ' + w.condition + ' ' + w.temp + '℃' + extra;
  }).catch(function () {
    /* 天气拉不到就保留默认文案，首页照常可用 */
  });
}

/* ---------------- 陪伴 ---------------- */
function bubbleHtml(msg, persona) {
  var time = hhmm(msg.ts);
  if (msg.role === 'user') {
    return '<div class="msg user"><div class="bubble-wrap"><div class="bubble">' + esc(msg.text) + '</div>' +
      '<div class="msg-meta">' + time + '</div></div></div>';
  }
  var rawEngine = String(msg.engine || 'rule');
  var isLocal = rawEngine === 'rule' || rawEngine === 'local' || rawEngine === 'offline';
  var engineName = isLocal ? '离线规则' : (rawEngine === 'cloudbase' ? '云开发 Agent' : rawEngine);
  var engineClass = isLocal ? 'engine-tag' : 'engine-tag model';
  var engineText = esc(engineName) + (msg.latencyMs ? ' ' + Math.round(msg.latencyMs) + 'ms' : '');
  var tags = msg.tags && msg.tags.length ? '<span>' + esc(msg.tags.slice(0, 3).join(' · ')) + '</span>' : '';
  var note = msg.note ? '<div class="msg-note">' + esc(msg.note) + '</div>' : '';
  return '<div class="msg ai"><span class="ai-avatar">' + esc(persona.emoji) + '</span>' +
    '<div class="bubble-wrap"><div class="bubble">' + esc(msg.text) + '</div>' +
    '<div class="msg-meta"><span class="' + engineClass + '">' + engineText + '</span>' + tags +
    '<span>' + time + '</span></div>' + note + '</div></div>';
}

function mountChat(root, ctx) {
  var p = personaOf();
  var html = [];

  html.push('<div class="chat">');
  html.push('<header class="chat-head">');
  html.push('<div class="chat-cap">');
  html.push('<span class="cap-emoji">' + esc(p.emoji) + '</span>');
  html.push('<div class="cap-text">');
  html.push('<div class="cap-name">' + esc(p.name) + '<span class="cap-tone">' + esc(p.tone) + '</span></div>');
  html.push('<div class="cap-memory" id="memoryLine">' + esc(memoryLine()) + '</div>');
  html.push('</div>');
  html.push('<button class="icon-btn" type="button" data-go="profile" aria-label="切换人格">👤</button>');
  html.push('</div>');
  html.push('</header>');

  html.push('<div class="scroll chat-scroll" id="chatScroll" aria-live="polite"></div>');

  html.push('<div class="composer">');
  html.push('<div class="quick-asks" id="quickAsks">');
  for (var i = 0; i < QUICK_ASKS.length; i++) {
    html.push('<button class="ask-chip" type="button" data-ask="' + esc(QUICK_ASKS[i]) + '">' + esc(QUICK_ASKS[i]) + '</button>');
  }
  html.push('</div>');
  html.push('<div class="input-row">');
  html.push('<input class="chat-input" id="chatInput" type="text" autocomplete="off" placeholder="说点什么，我在听…" aria-label="输入消息" />');
  html.push('<button class="send-btn" id="sendBtn" type="button" aria-label="发送消息">发送</button>');
  html.push('</div>');
  html.push('<p class="composer-hint">Enter 发送 · 网络不通时自动切到本地规则</p>');
  html.push('</div>');
  html.push('</div>');

  root.innerHTML = html.join('');

  var scroll = root.querySelector('#chatScroll');
  var input = root.querySelector('#chatInput');
  var sendBtn = root.querySelector('#sendBtn');
  var asks = root.querySelector('#quickAsks');
  var memNode = root.querySelector('#memoryLine');
  var busy = false;

  function scrollToEnd() {
    scroll.scrollTop = scroll.scrollHeight;
  }

  function renderMessages() {
    if (!state.messages.length) {
      scroll.innerHTML = '<div class="msg ai"><span class="ai-avatar">' + esc(p.emoji) + '</span>' +
        '<div class="bubble-wrap"><div class="bubble">' + esc(p.name) + '在这儿，' + esc(p.catchphrase) + '。\n想聊行程、找吃的，还是只想有人说说话？</div>' +
        '<div class="msg-meta"><span class="engine-tag">本地规则</span><span>' + hhmm(Date.now()) + '</span></div></div></div>';
      return;
    }
    var out = [];
    for (var i = 0; i < state.messages.length; i++) {
      out.push(bubbleHtml(state.messages[i], p));
    }
    scroll.innerHTML = out.join('');
  }

  function addTyping() {
    var node = document.createElement('div');
    node.className = 'msg ai';
    node.id = 'typingRow';
    node.innerHTML = '<span class="ai-avatar">' + esc(p.emoji) + '</span>' +
      '<div class="bubble-wrap"><div class="bubble typing"><i></i><i></i><i></i>' +
      '<span class="typing-text">正在想…</span></div></div>';
    scroll.appendChild(node);
    scrollToEnd();
  }

  function trimMessagesState() {
    if (state.messages.length > MAX_MESSAGES) {
      state.messages = state.messages.slice(-MAX_MESSAGES);
    }
    asks.hidden = state.messages.length > 0;
  }

  function send(text) {
    var content = String(text || '').trim();
    if (!content || busy) return;
    var startedAt = Date.now();
    busy = true;
    sendBtn.disabled = true;

    state.messages.push({ role: 'user', text: content, ts: Date.now() });
    trimMessagesState();
    renderMessages();
    scrollToEnd();
    addTyping();
    input.value = '';

    var prior = state.messages.slice(0, -1);
    var history = trimMessages(prior, 12).map(function (m) {
      return { role: m.role === 'user' ? 'user' : 'assistant', content: m.text || '' };
    }).filter(function (m) { return m.content; });
    var payload = {
      message: content,
      threadId: state.threadId,
      personaId: state.profile.personaId,
      history: history,
      memory: {
        destination: state.facts.destination || '',
        days: state.facts.days || 0,
        budget: state.facts.budget || 0,
        companions: state.facts.companion || '',
        preferences: state.facts.prefs || []
      }
    };
    if (state.profile.personaId === 'custom') {
      var cp = state.profile.persona || p;
      payload.customPersona = {
        name: cp.name || p.name || '',
        userTitle: cp.userTitle || '',
        catchphrase: cp.catchphrase || '',
        tone: cp.tone || '',
        interests: Array.isArray(cp.interests) ? cp.interests.join('、') : (cp.interests || '')
      };
    }

    api('/api/chat', { method: 'POST', body: payload, timeoutMs: 36000 })
      .then(function (data) {
        setOffline(false);
        state.facts = mergeFacts(state.facts, data.facts || extractFacts(content));
        state.messages.push({
          role: 'ai',
          text: data.reply,
          ts: Date.now(),
          engine: data.engine || 'rule',
          tags: data.tags || [],
          latencyMs: typeof data.latency_ms === 'number' ? data.latency_ms : (Date.now() - startedAt),
          note: data.note || ''
        });
      })
      .catch(function () {
        setOffline(true);
        var local = ruleReply({ persona: p, messages: trimMessages(state.messages, 12), facts: state.facts });
        state.facts = mergeFacts(state.facts, extractFacts(content));
        state.messages.push({
          role: 'ai',
          text: local.text,
          ts: Date.now(),
          engine: 'rule',
          tags: local.tags || [],
          latencyMs: Date.now() - startedAt,
          note: '已回落本地规则'
        });
      })
      .then(function () {
        busy = false;
        sendBtn.disabled = false;
        trimMessagesState();
        persistAll();
        var typing = root.querySelector('#typingRow');
        if (typing && typing.parentNode) typing.parentNode.removeChild(typing);
        renderMessages();
        if (memNode) memNode.textContent = memoryLine();
        scrollToEnd();
      });
  }

  renderMessages();
  trimMessagesState();
  scrollToEnd();

  sendBtn.addEventListener('click', function () { send(input.value); });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      send(input.value);
    }
  });
  asks.querySelectorAll('[data-ask]').forEach(function (btn) {
    btn.addEventListener('click', function () { send(btn.dataset.ask); });
  });
  root.querySelectorAll('[data-go]').forEach(function (btn) {
    btn.addEventListener('click', function () { go(btn.dataset.go); });
  });

  var prefill = ctx.consumePrefill();
  if (prefill) {
    input.value = prefill;
    input.focus();
  }
}

/* ---------------- 我的 ---------------- */
function mountProfile(root, ctx) {
  var prof = state.profile;
  var p = personaOf();
  var isCustom = prof.personaId === 'custom';
  var html = [];

  html.push('<header class="page-head"><div><h1>我的</h1><p>把偏好告诉我，我会记着</p></div></header>');
  html.push('<div class="scroll pad">');

  html.push('<section class="card">');
  html.push('<div class="card-title">人格<span class="card-sub">选一个陪你说话的人</span></div>');
  html.push('<div class="persona-row" id="personaRow">');
  for (var i = 0; i < PERSONAS.length; i++) {
    var item = PERSONAS[i];
    html.push('<button class="persona" type="button" data-persona="' + item.id + '" aria-pressed="' + (prof.personaId === item.id) + '">');
    html.push('<span class="p-emoji">' + item.emoji + '</span>');
    html.push('<span class="p-name">' + esc(item.name) + '</span>');
    html.push('<span class="p-tone">' + esc(item.tone) + '</span>');
    html.push('</button>');
  }
  html.push('<button class="persona custom-persona" type="button" data-persona="custom" aria-pressed="' + isCustom + '">');
  html.push('<span class="p-emoji">✨</span>');
  html.push('<span class="p-name">自定义</span>');
  html.push('<span class="p-tone">' + (isCustom ? esc(p.name) : '自己定称呼和语气') + '</span>');
  html.push('</button>');
  html.push('</div>');

  html.push('<div class="custom-box" id="customBox"' + (isCustom ? '' : ' hidden') + '>');
  html.push('<label class="field"><span class="field-label">称呼</span>');
  html.push('<input class="input" id="cName" maxlength="8" value="' + esc(p.name) + '" placeholder="比如 小旅" /></label>');
  html.push('<label class="field"><span class="field-label">称呼你</span>');
  html.push('<input class="input" id="cUserTitle" maxlength="8" value="' + esc(p.userTitle || '朋友') + '" placeholder="比如 朋友" /></label>');
  html.push('<label class="field"><span class="field-label">语气</span>');
  html.push('<input class="input" id="cTone" maxlength="8" value="' + esc(p.tone) + '" placeholder="比如 温柔耐心" /></label>');
  html.push('<label class="field"><span class="field-label">口头禅</span>');
  html.push('<input class="input" id="cCatch" maxlength="16" value="' + esc(p.catchphrase) + '" placeholder="比如 别急呀，我在呢" /></label>');
  html.push('<label class="field"><span class="field-label">兴趣（顿号分隔，最多 4 个）</span>');
  html.push('<input class="input" id="cInterests" value="' + esc((p.interests || []).join('、')) + '" placeholder="美食、人文" /></label>');
  html.push('<button class="btn ghost" type="button" id="saveCustom">保存自定义人格</button>');
  html.push('</div>');
  html.push('</section>');

  html.push('<section class="card">');
  html.push('<div class="card-title">紧急联系人<span class="card-sub">SOS 优先通知 TA</span></div>');
  html.push('<div class="field-row">');
  html.push('<label class="field"><span class="field-label">姓名</span>');
  html.push('<input class="input" id="contactName" maxlength="10" value="' + esc(prof.contact.name || '') + '" placeholder="妈妈" /></label>');
  html.push('<label class="field"><span class="field-label">手机号</span>');
  html.push('<input class="input" id="contactPhone" inputmode="tel" maxlength="20" value="' + esc(prof.contact.phone || '') + '" placeholder="138 0000 0000" /></label>');
  html.push('</div>');
  html.push('<button class="btn ghost" type="button" id="saveContact">保存联系人</button>');
  html.push('<p class="hint">联系人只存在本机，不上传服务器。</p>');
  html.push('</section>');

  html.push('<section class="card">');
  html.push('<div class="card-title">语言偏好</div>');
  html.push('<div class="chips" id="langChips">');
  html.push('<button class="chip" type="button" data-lang="en" aria-pressed="' + (prof.language === 'en') + '">English</button>');
  html.push('<button class="chip" type="button" data-lang="ja" aria-pressed="' + (prof.language === 'ja') + '" disabled>日本語</button>');
  html.push('<button class="chip" type="button" data-lang="ko" aria-pressed="' + (prof.language === 'ko') + '" disabled>한국어</button>');
  html.push('</div>');
  html.push('<p class="hint">演示版只开放英文，日/韩要等离线短语包扩充。</p>');
  html.push('</section>');

  html.push('<section class="card">');
  html.push('<div class="card-title">预算习惯</div>');
  html.push('<div class="edit-row">');
  html.push('<input class="input" id="budgetHabit" type="number" min="500" max="10000" step="100" value="' + num(prof.budgetHabit, 2000) + '" aria-label="预算习惯（元）" />');
  html.push('<button class="btn ghost tiny" type="button" id="saveBudget">保存</button>');
  html.push('</div>');
  html.push('<p class="hint">生成新行程时用它做预算默认值。</p>');
  html.push('</section>');

  html.push('<section class="card">');
  html.push('<div class="card-title">数据</div>');
  html.push('<div class="data-list">');
  html.push('<button class="data-row" type="button" id="clearChat"><span>🧠 清空对话记忆</span><span class="chev">›</span></button>');
  html.push('<button class="data-row" type="button" id="clearTrip"><span>🧳 清空行程</span><span class="chev">›</span></button>');
  html.push('<button class="data-row" type="button" id="restore"><span>♻️ 恢复演示数据</span><span class="chev">›</span></button>');
  html.push('</div>');
  html.push('</section>');

  html.push('<section class="card">');
  html.push('<div class="card-title">关于</div>');
  html.push('<dl class="about-list">');
  html.push('<div><dt>技术栈</dt><dd>原生 HTML / CSS / JS + Node + SQLite + DeepSeek 主模型 / GLM 备用（可选）</dd></div>');
  html.push('<div><dt>运行成本</dt><dd>0 元起；未配置 Key 自动走离线规则</dd></div>');
  html.push('<div><dt>离线能力</dt><dd>规则对话 / 离线短语 / 本地行程规划</dd></div>');
  html.push('<div><dt>版本</dt><dd>1.1.0</dd></div>');
  html.push('</dl>');
  html.push('<p class="hint">所有数据只保存在这台设备的 localStorage。</p>');
  html.push('</section>');

  html.push('<p class="foot-note">AI伴游 · 可交互演示版</p>');
  html.push('</div>');

  root.innerHTML = html.join('');

  var row = root.querySelector('#personaRow');
  var customBox = root.querySelector('#customBox');

  function markPersona(id) {
    row.querySelectorAll('[data-persona]').forEach(function (btn) {
      btn.setAttribute('aria-pressed', String(btn.dataset.persona === id));
    });
  }

  row.querySelectorAll('[data-persona]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var id = btn.dataset.persona;
      if (id === 'custom') {
        prof.personaId = 'custom';
        prof.persona = normalizePersona(Object.assign({}, personaOf(), { id: 'custom' }));
        markPersona('custom');
        customBox.hidden = false;
        ctx.save();
        ctx.toast('填好下面的信息，再保存');
        return;
      }
      var preset = getPersona(id);
      prof.personaId = id;
      prof.persona = normalizePersona(preset);
      markPersona(id);
      customBox.hidden = true;
      ctx.save();
      ctx.toast('已换成 ' + preset.name);
    });
  });

  root.querySelector('#saveCustom').addEventListener('click', function () {
    var name = root.querySelector('#cName').value.trim().slice(0, 8);
    if (!name) {
      ctx.toast('先给 TA 起个称呼');
      root.querySelector('#cName').focus();
      return;
    }
    var interests = root.querySelector('#cInterests').value
      .split(/[、,，\s]+/)
      .filter(Boolean)
      .slice(0, 4);
    prof.personaId = 'custom';
    prof.persona = normalizePersona({
      id: 'custom',
      name: name,
      userTitle: root.querySelector('#cUserTitle').value.trim() || '朋友',
      tone: root.querySelector('#cTone').value.trim() || '温柔耐心',
      catchphrase: root.querySelector('#cCatch').value.trim() || '别急呀，我在呢',
      interests: interests,
      style: 'gentle'
    });
    ctx.save();
    markPersona('custom');
    ctx.toast('已保存，' + name + '会这样跟你说话');
  });

  root.querySelector('#saveContact').addEventListener('click', function () {
    var name = root.querySelector('#contactName').value.trim().slice(0, 10);
    var phone = root.querySelector('#contactPhone').value.trim();
    if (phone && !/^[0-9+\-\s]{5,20}$/.test(phone)) {
      ctx.toast('手机号格式看起来不对');
      root.querySelector('#contactPhone').focus();
      return;
    }
    prof.contact = { name: name, phone: phone };
    ctx.save();
    ctx.toast(phone ? '联系人已保存' : '已清空联系人');
  });

  root.querySelectorAll('[data-lang]').forEach(function (chip) {
    chip.addEventListener('click', function () {
      if (chip.disabled) return;
      prof.language = chip.dataset.lang;
      ctx.save();
      root.querySelectorAll('[data-lang]').forEach(function (other) {
        other.setAttribute('aria-pressed', String(other.dataset.lang === prof.language));
      });
      ctx.toast('语言偏好已保存');
    });
  });

  root.querySelector('#saveBudget').addEventListener('click', function () {
    var input = root.querySelector('#budgetHabit');
    var value = Math.min(10000, Math.max(500, num(input.value, 2000)));
    prof.budgetHabit = value;
    input.value = String(value);
    ctx.save();
    ctx.toast('预算习惯 ' + money(value));
  });

  root.querySelector('#clearChat').addEventListener('click', function () {
    if (!window.confirm('清空对话记忆？')) return;
    state.messages = [];
    state.facts = {};
    ctx.save();
    ctx.toast('对话记忆已清空');
  });

  root.querySelector('#clearTrip').addEventListener('click', function () {
    if (!window.confirm('清空当前行程？')) return;
    state.trip = null;
    ctx.save();
    ctx.toast('行程已清空');
  });

  root.querySelector('#restore').addEventListener('click', function () {
    seedDemo();
    ctx.reload();
    ctx.toast('已恢复演示数据');
  });
}

function seedDemo() {
  state.profile = demoProfile();
  state.messages = [];
  state.facts = { destination: '杭州', days: 3, budget: 2000, prefs: ['美食', '拍照'] };
  state.trip = demoItinerary();
  setOffline(false);
  persistAll();
}

/* ---------------- 启动 ---------------- */
var bootHash = location.hash || '';
if (!/^#\/(home|chat|trip|translate|sos|profile)$/.test(bootHash)) {
  history.replaceState(null, '', '#/home');
}
document.querySelectorAll('.tab').forEach(function (tab) {
  tab.addEventListener('click', function () { go(tab.dataset.route); });
});
fabEl.addEventListener('click', function () { go('sos'); });
window.addEventListener('hashchange', render);
render();
