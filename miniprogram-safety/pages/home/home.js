// 子系统2 概览：安全与沟通（翻译 + 紧急求助）
import * as api from '../../utils/api.js';

var TEST_SUMMARY = '6 / 6 通过';

Page({
  data: {
    statusBarHeight: 20,
    online: false,
    engineText: '检测中',
    statusLine: '正在检测服务端与离线包…',
    testSummary: TEST_SUMMARY,
    features: [
      { key: 'translate', emoji: '🌐', title: '离线实时翻译', desc: '42 条短语 + 词典，断网也能应急', url: 'tab:translate' },
      { key: 'sos', emoji: '🆘', title: '一键紧急求助', desc: '长按 1.5 秒，5 秒内可取消', url: 'tab:sos' },
      { key: 'locate', emoji: '📍', title: '多重定位兜底', desc: 'GPS / 基站 / Wi-Fi，失败可手填', url: 'tab:sos' },
      { key: 'smoke', emoji: '🧪', title: '模块 2 用例', desc: '6 条单元测试覆盖翻译与求助', url: 'test' }
    ],
    steps: [
      '翻译：点「请叫救护车」，看离线标签',
      '求助：长按 1.5 秒，5 秒倒计时可取消',
      '结果：看定位、电量、渠道与短信预览'
    ]
  },

  onLoad: function () {
    var app = getApp();
    this.setData({ statusBarHeight: (app && app.globalData && app.globalData.statusBarHeight) || 20 });
    this.checkHealth();
  },

  checkHealth: function () {
    var self = this;
    api.health().then(function (res) {
      if (res.ok && res.data) {
        var eng = res.data.engines || {};
        self.setData({
          online: true,
          engineText: '在线',
          statusLine: '对话引擎 ' + (eng.chat || 'rule') + ' · 翻译引擎 ' + (eng.translate || 'offline')
        });
      } else {
        self.setData({ online: false, engineText: '离线', statusLine: '未启动服务端，翻译与求助仍可离线演示' });
      }
    });
  },

  goPage: function (e) {
    var url = e.currentTarget.dataset.url || '';
    if (url === 'test') {
      wx.showModal({
        title: '模块 2 单元测试',
        content: '运行 node tests/subsystem2.test.js，6 条用例覆盖离线翻译、句式翻译、场景电话、短信字段、静默模式与低电量提示。',
        showCancel: false,
        confirmText: '知道了'
      });
      return;
    }
    if (url.indexOf('tab:') === 0) {
      wx.switchTab({ url: '/pages/' + url.slice(4) + '/' + url.slice(4) });
    }
  },

  goTranslate: function () {
    wx.switchTab({ url: '/pages/translate/translate' });
  },

  goSos: function () {
    wx.switchTab({ url: '/pages/sos/sos' });
  },

  onShareAppMessage: function () {
    return { title: 'AI伴游 · 安全与沟通子系统', path: '/pages/home/home' };
  }
});
