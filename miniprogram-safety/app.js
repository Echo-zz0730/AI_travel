// AI伴游 · 应用入口（零构建，原生小程序）
App({
  globalData: {
    apiBase: 'http://127.0.0.1:8787',
    offline: false,
    version: '1.0.0',
    statusBarHeight: 20,
    safeBottom: 0,
    lastTripId: ''
  },
  onLaunch: function () {
    this.readWindow();
  },
  readWindow: function () {
    var info = {};
    try {
      info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    } catch (e) {
      info = {};
    }
    this.globalData.statusBarHeight = info.statusBarHeight || 20;
    if (info.safeArea && info.screenHeight) {
      this.globalData.safeBottom = Math.max(0, info.screenHeight - info.safeArea.bottom);
    }
  },
  setOffline: function (flag) {
    this.globalData.offline = !!flag;
  }
});
