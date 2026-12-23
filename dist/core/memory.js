// D2 对话记忆：裁剪、事实合并、摘要
export function trimMessages(messages, max) {
  var limit = max || 12;
  var arr = Array.isArray(messages) ? messages.slice(-limit) : [];
  while (arr.length && arr[0].role !== 'user') arr.shift();
  return arr;
}

export function mergeFacts(oldFacts, newFacts) {
  var a = oldFacts || {};
  var b = newFacts || {};
  var out = {};
  var keys = ['destination', 'days', 'budget', 'companion', 'language', 'pace'];
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    out[k] = b[k] != null && b[k] !== '' ? b[k] : a[k];
  }
  var prefs = [];
  (Array.isArray(a.prefs) ? a.prefs : []).forEach(function (p) { prefs.push(p); });
  (Array.isArray(b.prefs) ? b.prefs : []).forEach(function (p) {
    if (prefs.indexOf(p) < 0) prefs.push(p);
  });
  out.prefs = prefs;
  return out;
}

export function summarizeFacts(facts) {
  var f = facts || {};
  var parts = [];
  if (f.destination) parts.push(f.destination);
  if (f.days) parts.push(f.days + ' 天');
  if (f.budget) parts.push('预算 ' + f.budget + ' 元');
  if (f.companion) parts.push(f.companion);
  if (f.prefs && f.prefs.length) parts.push('偏好 ' + f.prefs.join('/'));
  if (!parts.length) return '还没有记住你的旅行信息';
  return parts.join(' · ');
}
