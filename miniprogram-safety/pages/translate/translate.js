// 翻译：POST /api/translate -> 失败用 core translateOffline()（离线短语包）
import { quickPhrases, PHRASE_CATEGORIES, phraseCount } from '../../core/index.js';
import * as api from '../../utils/api.js';

function buildPhrases(cat) {
  var list = quickPhrases(cat);
  var out = [];
  for (var i = 0; i < list.length; i++) {
    out.push({ key: cat + '-' + i, zh: list[i].zh, en: list[i].en });
  }
  return out;
}

Page({
  data: {
    fromLang: 'zh',
    targetLang: 'en',
    source: '',
    charCount: 0,
    target: '',
    hasResult: false,
    loading: false,
    engineLabel: '',
    note: '',
    matched: true,
    offline: false,
    copied: false,
    categories: PHRASE_CATEGORIES,
    activeCategory: 'emergency',
    phrases: buildPhrases('emergency'),
    phraseTotal: phraseCount()
  },

  onLoad: function () {
    this.setData({ offline: api.isOffline() });
  },

  onShow: function () {
    this.setData({ offline: api.isOffline() });
  },

  onInput: function (e) {
    var v = e.detail.value || '';
    this.setData({ source: v, charCount: v.length });
  },

  setZh: function () {
    if (this.data.fromLang === 'zh') return;
    this.swapLang('zh', 'en');
  },

  setEn: function () {
    if (this.data.fromLang === 'en') return;
    this.swapLang('en', 'zh');
  },

  swapLang: function (from, to) {
    var patch = {
      fromLang: from,
      targetLang: to,
      target: '',
      hasResult: false,
      note: '',
      copied: false
    };
    if (this.data.hasResult && this.data.target) {
      patch.source = this.data.target;
      patch.charCount = this.data.target.length;
    }
    this.setData(patch);
  },

  swap: function () {
    this.swapLang(this.data.targetLang, this.data.fromLang);
  },

  doTranslate: function () {
    if (this.data.loading) return;
    var text = String(this.data.source || '').trim();
    if (!text) {
      wx.showToast({ title: '先输入一句话', icon: 'none' });
      return;
    }
    var self = this;
    this.setData({ loading: true });
    api.translate(text, this.data.targetLang).then(function (res) {
      self.setData({
        loading: false,
        hasResult: true,
        target: res.text,
        matched: res.matched,
        note: res.note,
        offline: res.offline,
        engineLabel: res.engine === 'baidu' ? '在线翻译' : (res.offline ? '离线模式' : '离线短语包'),
        copied: false
      });
    }).catch(function () {
      self.setData({ loading: false, engineLabel: '离线模式', offline: true });
    });
  },

  onCategory: function (e) {
    var key = e.currentTarget.dataset.key;
    this.setData({ activeCategory: key, phrases: buildPhrases(key) });
  },

  onPhrase: function (e) {
    var zh = e.currentTarget.dataset.zh;
    if (!zh) return;
    var text = this.data.fromLang === 'en' ? e.currentTarget.dataset.en : zh;
    this.setData({ source: text, charCount: text.length });
    this.doTranslate();
  },

  copy: function () {
    if (!this.data.target) return;
    wx.setClipboardData({
      data: this.data.target,
      success: function () {
        wx.showToast({ title: '已复制', icon: 'none' });
      },
      fail: function () {
        wx.showToast({ title: '复制失败，长按文字手动复制', icon: 'none' });
      }
    });
  }
});
