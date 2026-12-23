// 通用工具：确定性哈希、日期、金额、ID
export function hashString(str) {
  var h = 2166136261;
  var s = String(str == null ? '' : str);
  for (var i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  var a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    var t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

export function formatDate(d) {
  var x = d instanceof Date ? d : new Date(d);
  if (isNaN(x.getTime())) return '';
  return x.getFullYear() + '-' + pad2(x.getMonth() + 1) + '-' + pad2(x.getDate());
}

export function parseDate(str) {
  if (str instanceof Date) return str;
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || ''));
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  var d = new Date(str);
  return isNaN(d.getTime()) ? new Date() : d;
}

export function addDays(dateStr, n) {
  var d = parseDate(dateStr);
  d.setDate(d.getDate() + n);
  return formatDate(d);
}

export function daysBetween(a, b) {
  var d1 = parseDate(a);
  var d2 = parseDate(b);
  return Math.round((d2.getTime() - d1.getTime()) / 86400000);
}

export function money(n) {
  var num = Math.round(Number(n) || 0);
  var sign = num < 0 ? '-' : '';
  return sign + '￥' + String(Math.abs(num)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function uid(prefix) {
  var t = Date.now().toString(36);
  var r = Math.floor(Math.random() * 1679616).toString(36);
  return (prefix || 'id') + '-' + t + '-' + r;
}

export function pick(arr, rnd) {
  if (!arr || !arr.length) return null;
  var r = typeof rnd === 'function' ? rnd() : Math.random();
  return arr[Math.min(arr.length - 1, Math.floor(r * arr.length))];
}

export function shuffle(arr, rnd) {
  var a = (arr || []).slice();
  for (var i = a.length - 1; i > 0; i--) {
    var j = Math.floor((typeof rnd === 'function' ? rnd() : Math.random()) * (i + 1));
    var tmp = a[i];
    a[i] = a[j];
    a[j] = tmp;
  }
  return a;
}

export function uniq(arr) {
  var seen = {};
  var out = [];
  (arr || []).forEach(function (x) {
    var k = String(x);
    if (!seen[k]) {
      seen[k] = 1;
      out.push(x);
    }
  });
  return out;
}

export function textLength(s) {
  return String(s || '').length;
}
