Page({
  data: { n: 0 },
  onLoad: function () {
    console.log('[smoke] page onLoad');
    this.setData({ n: 42 });
  }
});
