// 显示格式化：金额 / 日期 / 相对天数 / 引擎标签
function pad2(n) {
  var v = Number(n) || 0;
  return v < 10 ? '0' + v : String(v);
}

function parseDate(value) {
  if (value instanceof Date) return value;
  var s = String(value || '');
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  var d = new Date(s);
  return isNaN(d.getTime()) ? new Date() : d;
}

export function money(n) {
  var num = Math.round(Number(n) || 0);
  var sign = num < 0 ? '-' : '';
  return sign + '￥' + String(Math.abs(num)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function todayStr() {
  var d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

export function shortDate(value) {
  var d = parseDate(value);
  return (d.getMonth() + 1) + '月' + d.getDate() + '日';
}

export function dateRange(a, b) {
  if (!a && !b) return '';
  if (!b || a === b) return shortDate(a);
  return shortDate(a) + ' - ' + shortDate(b);
}

export function weekday(value) {
  var names = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return names[parseDate(value).getDay()];
}

export function daysFromNow(value) {
  var start = parseDate(todayStr());
  var target = parseDate(value);
  start.setHours(0, 0, 0, 0);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - start.getTime()) / 86400000);
}

export function countdownText(value) {
  var n = daysFromNow(value);
  if (n > 0) return '还有 ' + n + ' 天';
  if (n === 0) return '今天出发';
  return '已结束 ' + Math.abs(n) + ' 天';
}

export function clockText(iso) {
  var d = parseDate(iso);
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

export function fromNow(iso) {
  var d = parseDate(iso);
  var diff = Date.now() - d.getTime();
  if (diff < 0) return '刚刚';
  var min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return min + ' 分钟前';
  var hour = Math.floor(min / 60);
  if (hour < 24) return hour + ' 小时前';
  var day = Math.floor(hour / 24);
  if (day === 1) return '昨天';
  if (day < 7) return day + ' 天前';
  return shortDate(d);
}

export function engineLabel(engine) {
  var e = String(engine || '');
  if (e === 'rule' || e === 'local') return '离线规则';
  if (e === 'offline') return '离线';
  if (e === 'server') return '服务端';
  if (e === 'baidu') return '在线翻译';
  if (e.indexOf('-') > 0 || e.indexOf('.') > 0) return e;
  return '离线规则';
}

export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, Number(n) || 0));
}

export function trimTo(text, max) {
  var s = String(text || '');
  if (s.length <= max) return s;
  return s.slice(0, max - 1) + '…';
}

export { pad2 };
