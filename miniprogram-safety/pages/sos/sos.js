// 紧急求助：长按 1.5s -> 5 秒倒计时（可取消）-> 定位 -> core createSos() 本地记录 -> best-effort 上报
import { createSos, getScenarioList, shouldWarnBattery } from '../../core/index.js';
import * as api from '../../utils/api.js';
import * as storage from '../../utils/storage.js';

var HOLD_MS = 1500;
var COUNTDOWN_SECONDS = 5;
var SCENARIO_EMOJI = { medical: '🩺', police: '🛡️', lost: '🧭', accident: '🚗', other: '❓' };
var HOTLINE_LABEL = { police: '报警', ambulance: '急救', fire: '火警', traffic: '交通事故', travel: '旅游投诉' };

var EMPTY_RESULT = {
  timeText: '',
  scenarioLabel: '',
  addressText: '',
  coordText: '',
  batteryText: '',
  networkText: '',
  previewText: '',
  callNumber: '110',
  channels: [],
  checklist: [],
  contactHint: ''
};

function scenarioViews() {
  var list = getScenarioList();
  var out = [];
  for (var i = 0; i < list.length; i++) {
    out.push({
      key: list[i].key,
      label: list[i].label,
      callNumber: list[i].callNumber,
      emoji: SCENARIO_EMOJI[list[i].key] || '🆘'
    });
  }
  return out;
}

function networkLabel(t) {
  var v = String(t || '');
  if (!v || v === 'unknown') return '未知';
  if (v === 'wifi') return 'Wi-Fi';
  if (v === 'none') return '无网络';
  if (v === '4g' || v === '5g' || v === '3g' || v === '2g') return '移动网络 ' + v.toUpperCase();
  return v;
}

function hotlineList(source) {
  var keys = ['police', 'ambulance', 'fire', 'traffic'];
  var out = [];
  for (var i = 0; i < keys.length; i++) {
    var number = source && source[keys[i]] ? source[keys[i]] : '';
    if (!number) continue;
    out.push({ key: keys[i], label: HOTLINE_LABEL[keys[i]] || '热线', number: number });
  }
  return out;
}

Page({
  data: {
    scenarios: scenarioViews(),
    activeScenario: 'medical',
    silent: false,
    pressing: false,
    pressProgress: 0,
    counting: false,
    countdown: COUNTDOWN_SECONDS,
    sending: false,
    locating: false,
    locateFailed: false,
    manualOpen: false,
    manualAddress: '',
    battery: null,
    hasResult: false,
    result: EMPTY_RESULT,
    hotlines: [],
    postState: '',
    offline: false
  },

  onLoad: function () {
    this.record = null;
    this.setData({ offline: api.isOffline() });
  },

  onShow: function () {
    this.setData({ offline: api.isOffline() });
  },

  onHide: function () {
    this.clearAllTimers();
    if (this.data.counting) this.setData({ counting: false, countdown: COUNTDOWN_SECONDS });
  },

  onUnload: function () {
    this.clearAllTimers();
  },

  clearAllTimers: function () {
    if (this._holdTimer) {
      clearTimeout(this._holdTimer);
      this._holdTimer = null;
    }
    if (this._pressTimer) {
      clearInterval(this._pressTimer);
      this._pressTimer = null;
    }
    if (this._cdTimer) {
      clearInterval(this._cdTimer);
      this._cdTimer = null;
    }
  },

  clearPressTimer: function () {
    if (this._holdTimer) {
      clearTimeout(this._holdTimer);
      this._holdTimer = null;
    }
    if (this._pressTimer) {
      clearInterval(this._pressTimer);
      this._pressTimer = null;
    }
  },

  clearCountdown: function () {
    if (this._cdTimer) {
      clearInterval(this._cdTimer);
      this._cdTimer = null;
    }
  },

  onScenario: function (e) {
    if (this.data.counting || this.data.sending) return;
    var key = e.currentTarget.dataset.key;
    if (!key) return;
    this.setData({ activeScenario: key });
  },

  onSilent: function (e) {
    var on = !!(e.detail && e.detail.value);
    this.setData({ silent: on });
    wx.showToast({ title: on ? '已开启，界面显示为网络检测' : '已关闭网络检测伪装', icon: 'none' });
  },

  onPressStart: function () {
    if (this.data.counting || this.data.sending) return;
    var self = this;
    this.clearPressTimer();
    this.setData({ pressing: true, pressProgress: 0 });
    var started = Date.now();
    this._pressTimer = setInterval(function () {
      var p = Math.round(((Date.now() - started) / HOLD_MS) * 100);
      if (p > 100) p = 100;
      self.setData({ pressProgress: p });
    }, 60);
    this._holdTimer = setTimeout(function () {
      self.clearPressTimer();
      self.startCountdown();
    }, HOLD_MS);
  },

  onPressEnd: function () {
    if (this.data.counting) return;
    this.clearPressTimer();
    if (this.data.pressing) this.setData({ pressing: false, pressProgress: 0 });
  },

  startCountdown: function () {
    if (this.data.counting) return;
    var self = this;
    this.setData({ pressing: false, pressProgress: 100, counting: true, countdown: COUNTDOWN_SECONDS });
    try {
      wx.vibrateLong({ fail: function () {} });
    } catch (e) {}
    this._cdTimer = setInterval(function () {
      var next = self.data.countdown - 1;
      if (next <= 0) {
        self.clearCountdown();
        self.setData({ counting: false, countdown: 0 });
        self.send();
        return;
      }
      self.setData({ countdown: next });
    }, 1000);
  },

  cancelCountdown: function () {
    this.clearCountdown();
    this.setData({ counting: false, countdown: COUNTDOWN_SECONDS, pressing: false, pressProgress: 0 });
    wx.showToast({ title: '已取消，没有发出求助', icon: 'none' });
  },

  sendNow: function () {
    this.clearCountdown();
    this.setData({ counting: false, countdown: 0 });
    this.send();
  },

  getLocation: function () {
    var self = this;
    var manual = String(this.data.manualAddress || '').trim();
    return new Promise(function (resolve) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        resolve(manual ? { lat: null, lng: null, accuracy: null, address: manual } : null);
      }, 3000);
      try {
        wx.getLocation({
          type: 'gcj02',
          isHighAccuracy: true,
          success: function (res) {
            if (done) return;
            done = true;
            clearTimeout(timer);
            resolve({
              lat: res.latitude,
              lng: res.longitude,
              accuracy: res.accuracy === undefined ? null : res.accuracy,
              address: manual
            });
          },
          fail: function () {
            if (done) return;
            done = true;
            clearTimeout(timer);
            resolve(manual ? { lat: null, lng: null, accuracy: null, address: manual } : null);
          }
        });
      } catch (e) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(manual ? { lat: null, lng: null, accuracy: null, address: manual } : null);
      }
    });
  },

  getBattery: function () {
    return new Promise(function (resolve) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        resolve(null);
      }, 600);
      try {
        if (!wx.getBatteryInfo) {
          clearTimeout(timer);
          done = true;
          resolve(null);
          return;
        }
        wx.getBatteryInfo({
          success: function (res) {
            if (done) return;
            done = true;
            clearTimeout(timer);
            resolve(typeof res.level === 'number' ? res.level : null);
          },
          fail: function () {
            if (done) return;
            done = true;
            clearTimeout(timer);
            resolve(null);
          }
        });
      } catch (e) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(null);
      }
    });
  },

  getNetwork: function () {
    return new Promise(function (resolve) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        resolve('unknown');
      }, 600);
      try {
        wx.getNetworkType({
          success: function (res) {
            if (done) return;
            done = true;
            clearTimeout(timer);
            resolve(res.networkType || 'unknown');
          },
          fail: function () {
            if (done) return;
            done = true;
            clearTimeout(timer);
            resolve('unknown');
          }
        });
      } catch (e) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve('unknown');
      }
    });
  },

  send: function () {
    if (this.data.sending) return;
    var self = this;
    this.clearCountdown();
    this.setData({ counting: false, sending: true, locating: true, pressProgress: 0, postState: '' });
    Promise.all([this.getLocation(), this.getBattery(), this.getNetwork()]).then(function (arr) {
      var loc = arr[0];
      var battery = arr[1];
      var network = arr[2];
      self.setData({ sending: false, locating: false, battery: battery });
      self.finish(loc, battery, network);
    });
  },

  finish: function (loc, battery, network) {
    var self = this;
    var profile = storage.getProfile();
    var contact = profile.contact || {};
    var record = createSos({
      userId: profile.userId,
      nickname: profile.nickname,
      contact: contact,
      location: loc || {},
      battery: battery,
      network: networkLabel(network),
      scenario: this.data.activeScenario,
      mode: this.data.silent ? 'silent' : 'normal',
      note: ''
    });
    this.record = record;
    storage.addSosRecord(record);

    var hasCoord = record.location.lat !== null && record.location.lat !== undefined;
    var coordText = hasCoord
      ? Number(record.location.lat).toFixed(6) + ', ' + Number(record.location.lng).toFixed(6)
      : '定位不可用';
    var accuracy = record.location.accuracy !== null && record.location.accuracy !== undefined
      ? '（精度 ' + Math.round(record.location.accuracy) + ' 米）'
      : '';
    var channels = [];
    var raw = record.channels || [];
    for (var i = 0; i < raw.length; i++) {
      var ch = raw[i];
      var emoji = ch.status === 'ready' ? '✅' : (ch.status === 'done' ? '✔️' : '⚠️');
      channels.push({
        key: ch.key,
        name: ch.name,
        target: ch.target,
        emoji: emoji,
        statusText: ch.status === 'ready' ? '就绪' : (ch.status === 'done' ? '已完成' : '未设置'),
        blocked: ch.status === 'blocked'
      });
    }
    var batteryText = record.battery === null || record.battery === undefined
      ? '未知'
      : record.battery + '%' + (shouldWarnBattery(record.battery) ? ' · 偏低' : '');

    this.setData({
      hasResult: true,
      locateFailed: !hasCoord && !record.location.address,
      manualOpen: !hasCoord,
      result: {
        timeText: record.timeText,
        scenarioLabel: record.scenarioLabel,
        addressText: record.location.address || (hasCoord ? '已取到坐标，未解析地址' : '未填写地址'),
        coordText: coordText + accuracy,
        batteryText: batteryText,
        networkText: networkLabel(record.network),
        previewText: record.smsText,
        callNumber: record.callNumber,
        channels: channels,
        checklist: record.checklist || [],
        contactHint: contact.phone
          ? '将拨打 ' + (contact.name || '紧急联系人') + ' ' + contact.phone
          : '还没有设置紧急联系人，去「我的」补充'
      },
      hotlines: hotlineList(record.hotlines),
      postState: '正在同步到服务端…',
      offline: api.isOffline()
    });

    if (this.data.silent) {
      wx.showToast({ title: '网络检测中，请稍候…', icon: 'none' });
    }

    api.postSos(record).then(function (res) {
      self.setData({
        postState: res.ok ? '已同步到服务端备份' : '服务端未连接，记录已存本机（离线模式）',
        offline: res.offline
      });
    });
  },

  onManualAddress: function (e) {
    this.setData({ manualAddress: e.detail.value });
  },

  regenerate: function () {
    var self = this;
    var manual = String(this.data.manualAddress || '').trim();
    if (!manual) {
      wx.showToast({ title: '先填一下地址', icon: 'none' });
      return;
    }
    if (this.data.sending) return;
    this.setData({ sending: true });
    Promise.all([this.getBattery(), this.getNetwork()]).then(function (arr) {
      self.setData({ sending: false, locateFailed: false });
      self.finish({ lat: null, lng: null, accuracy: null, address: manual }, arr[0], arr[1]);
    });
  },

  copySms: function () {
    if (!this.record) return;
    wx.setClipboardData({
      data: this.record.smsText,
      success: function () {
        wx.showToast({ title: '短信已复制', icon: 'none' });
      },
      fail: function () {
        wx.showToast({ title: '复制失败，长按文本手动复制', icon: 'none' });
      }
    });
  },

  dial: function (number) {
    var phone = String(number || '').replace(/[^0-9]/g, '');
    if (!phone) {
      wx.showToast({ title: '没有可拨打的号码', icon: 'none' });
      return;
    }
    var self = this;
    wx.makePhoneCall({
      phoneNumber: phone,
      fail: function () {
        wx.showToast({ title: '当前环境无法拨号，请用手机拨打 ' + phone, icon: 'none' });
      }
    });
  },

  callEmergency: function () {
    this.dial(this.data.result.callNumber);
  },

  callContact: function () {
    var profile = storage.getProfile();
    var phone = profile.contact && profile.contact.phone ? profile.contact.phone : '';
    if (!phone) {
      wx.showToast({ title: '还没有紧急联系人', icon: 'none' });
      return;
    }
    this.dial(phone);
  },

  dialHotline: function (e) {
    this.dial(e.currentTarget.dataset.number);
  },

  resetResult: function () {
    this.record = null;
    this.setData({
      hasResult: false,
      result: EMPTY_RESULT,
      hotlines: [],
      postState: '',
      locateFailed: false,
      manualOpen: false,
      manualAddress: '',
      pressProgress: 0,
      countdown: COUNTDOWN_SECONDS
    });
  }
});
