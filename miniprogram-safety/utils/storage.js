// 本地存储封装：统一 key + 默认值，读写全部 try/catch 兜底
var KEYS = {
  profile: 'ai_tour_profile_v1',
  messages: 'ai_tour_messages_v1',
  facts: 'ai_tour_facts_v1',
  trip: 'ai_tour_trip_v1',
  sos: 'ai_tour_sos_v1',
  prefill: 'ai_tour_chat_prefill_v1'
};

var DEFAULT_PROFILE = {
  userId: 'demo-user',
  nickname: '旅人',
  personaId: 'gentle',
  persona: null,
  contact: { name: '', phone: '' },
  language: 'en',
  budgetHabit: 2000,
  travelPrefs: []
};

var DEFAULT_FACTS = {
  destination: '',
  days: 0,
  budget: 0,
  companion: '',
  prefs: []
};

function clone(value) {
  if (value === null || value === undefined) return value;
  try {
    return JSON.parse(JSON.stringify(value));
  } catch (e) {
    return value;
  }
}

function read(key, fallback) {
  try {
    var v = wx.getStorageSync(key);
    if (v === '' || v === null || v === undefined) return clone(fallback);
    return v;
  } catch (e) {
    return clone(fallback);
  }
}

function write(key, value) {
  try {
    wx.setStorageSync(key, value);
    return true;
  } catch (e) {
    return false;
  }
}

function remove(key) {
  try {
    wx.removeStorageSync(key);
  } catch (e) {}
}

export function getProfile() {
  var raw = read(KEYS.profile, null);
  var base = clone(DEFAULT_PROFILE);
  if (raw && typeof raw === 'object') {
    var keys = Object.keys(raw);
    for (var i = 0; i < keys.length; i++) {
      if (raw[keys[i]] !== undefined && raw[keys[i]] !== null) base[keys[i]] = raw[keys[i]];
    }
  }
  if (!base.contact || typeof base.contact !== 'object') base.contact = { name: '', phone: '' };
  base.contact = { name: base.contact.name || '', phone: base.contact.phone || '' };
  if (!base.personaId) base.personaId = DEFAULT_PROFILE.personaId;
  if (!base.nickname) base.nickname = DEFAULT_PROFILE.nickname;
  if (!base.budgetHabit) base.budgetHabit = DEFAULT_PROFILE.budgetHabit;
  if (!base.language) base.language = DEFAULT_PROFILE.language;
  return base;
}

export function saveProfile(patch) {
  var next = getProfile();
  var p = patch || {};
  var keys = Object.keys(p);
  for (var i = 0; i < keys.length; i++) {
    next[keys[i]] = p[keys[i]];
  }
  if (!next.contact) next.contact = { name: '', phone: '' };
  write(KEYS.profile, next);
  return next;
}

export function getMessages() {
  var list = read(KEYS.messages, []);
  return Array.isArray(list) ? list : [];
}

export function saveMessages(list) {
  var arr = Array.isArray(list) ? list.slice(-60) : [];
  return write(KEYS.messages, arr);
}

export function clearMessages() {
  remove(KEYS.messages);
  remove(KEYS.facts);
}

export function getFacts() {
  var raw = read(KEYS.facts, null);
  var facts = clone(DEFAULT_FACTS);
  if (raw && typeof raw === 'object') {
    var keys = Object.keys(raw);
    for (var i = 0; i < keys.length; i++) {
      if (raw[keys[i]] !== undefined && raw[keys[i]] !== null) facts[keys[i]] = raw[keys[i]];
    }
  }
  if (!Array.isArray(facts.prefs)) facts.prefs = [];
  return facts;
}

export function saveFacts(facts) {
  return write(KEYS.facts, facts || clone(DEFAULT_FACTS));
}

export function clearFacts() {
  remove(KEYS.facts);
}

export function getTrip() {
  var trip = read(KEYS.trip, null);
  return trip && typeof trip === 'object' ? trip : null;
}

export function saveTrip(trip) {
  return write(KEYS.trip, trip);
}

export function clearTrip() {
  remove(KEYS.trip);
}

export function getPrefill() {
  var v = read(KEYS.prefill, '');
  remove(KEYS.prefill);
  return typeof v === 'string' ? v : '';
}

export function setPrefill(text) {
  return write(KEYS.prefill, String(text || ''));
}

export function getSosRecords() {
  var list = read(KEYS.sos, []);
  return Array.isArray(list) ? list : [];
}

export function addSosRecord(record) {
  var list = getSosRecords();
  list.unshift(record);
  return write(KEYS.sos, list.slice(0, 20));
}

export function clearSosRecords() {
  remove(KEYS.sos);
}

export function clearAll() {
  var keys = Object.keys(KEYS);
  for (var i = 0; i < keys.length; i++) remove(KEYS[keys[i]]);
}

export function resetDemo() {
  clearAll();
  write(KEYS.profile, clone(DEFAULT_PROFILE));
  write(KEYS.messages, []);
  write(KEYS.facts, clone(DEFAULT_FACTS));
  return true;
}

export { KEYS, DEFAULT_PROFILE };
