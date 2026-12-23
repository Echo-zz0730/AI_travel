// 紧急求助：场景识别、短信文案、多渠道清单、防误触状态
import { uid, pad2, formatDate } from './util.js';
import { SAFETY_SCRIPTS, GENERAL_TIPS, HOTLINE } from './data/knowledge.js';

export var cancelWindowMs = 5000;
export var maxBatteryWarn = 20;

export function scenarioMeta(key) {
  return SAFETY_SCRIPTS[key] || SAFETY_SCRIPTS.other;
}

export function shouldWarnBattery(battery) {
  var b = Number(battery);
  return !isNaN(b) && b <= maxBatteryWarn;
}

function fmtTime(iso) {
  var d = iso ? new Date(iso) : new Date();
  if (isNaN(d.getTime())) d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
    ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

export function smsTemplate(input) {
  var o = input || {};
  var meta = scenarioMeta(o.scenario);
  var loc = o.location || {};
  var coord = loc.lat != null && loc.lng != null
    ? Number(loc.lat).toFixed(6) + ', ' + Number(loc.lng).toFixed(6)
    : '定位不可用';
  var acc = loc.accuracy != null ? '（精度 ' + Math.round(Number(loc.accuracy)) + ' 米）' : '';
  var where = loc.address ? loc.address : coord;
  var battery = o.battery == null ? '未知' : o.battery + '%';
  var network = o.network || '未知';
  var lines = [];
  lines.push('【AI伴游·紧急求助】' + (o.nickname || '我') + ' 于 ' + fmtTime(o.time) + ' 在 ' + where + ' 发出求助。');
  lines.push('场景：' + meta.label);
  lines.push('定位：' + coord + acc);
  lines.push('电量：' + battery + ' / 网络：' + network);
  if (o.note) lines.push('备注：' + o.note);
  if (o.contact && o.contact.phone) {
    lines.push('请尽快联系：' + (o.contact.name || '紧急联系人') + ' ' + o.contact.phone + '。');
  } else {
    lines.push('请尽快联系求助人。');
  }
  lines.push('如无法接通，请直接拨打 ' + meta.callNumber + '。');
  return lines.join('\n');
}

export function createSos(input) {
  var o = input || {};
  var meta = scenarioMeta(o.scenario);
  var mode = o.mode === 'silent' ? 'silent' : 'normal';
  var time = o.time || new Date().toISOString();
  var loc = o.location || {};
  var contact = o.contact || {};
  var smsText = smsTemplate({
    nickname: o.nickname,
    contact: contact,
    location: loc,
    battery: o.battery,
    network: o.network,
    scenario: o.scenario,
    mode: mode,
    note: o.note,
    time: time
  });

  var channels = [
    { key: 'sms', name: '短信通知紧急联系人', target: contact.phone || '未设置', status: contact.phone ? 'ready' : 'blocked' },
    { key: 'call', name: '一键拨打 ' + meta.callNumber, target: meta.callNumber, status: 'ready' },
    { key: 'location', name: '发送位置卡片', target: loc.address || '当前坐标', status: loc.lat != null ? 'ready' : 'blocked' },
    { key: 'record', name: '本地留痕（离线可查）', target: '本机记录', status: 'done' }
  ];

  var checklist = meta.tips.concat(GENERAL_TIPS.safety.slice(0, 2));

  return {
    id: uid('sos'),
    userId: o.userId || 'demo-user',
    nickname: o.nickname || '旅行者',
    contact: contact,
    time: time,
    timeText: fmtTime(time),
    mode: mode,
    scenario: meta === SAFETY_SCRIPTS.other ? 'other' : o.scenario,
    scenarioLabel: meta.label,
    location: {
      lat: loc.lat != null ? Number(loc.lat) : null,
      lng: loc.lng != null ? Number(loc.lng) : null,
      accuracy: loc.accuracy != null ? Number(loc.accuracy) : null,
      address: loc.address || ''
    },
    battery: o.battery == null ? null : Number(o.battery),
    network: o.network || 'unknown',
    note: o.note || '',
    callNumber: meta.callNumber,
    hotlines: HOTLINE,
    smsText: smsText,
    displayText: mode === 'silent' ? '网络检测中，请稍候…' : smsText,
    channels: channels,
    checklist: checklist,
    status: 'created',
    batteryWarn: shouldWarnBattery(o.battery)
  };
}

export function getScenarioList() {
  return Object.keys(SAFETY_SCRIPTS).map(function (k) {
    return { key: k, label: SAFETY_SCRIPTS[k].label, callNumber: SAFETY_SCRIPTS[k].callNumber };
  });
}
