
import { cp, mkdir, writeFile, rm } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import os from 'node:os';

const SRC = path.resolve('miniprogram-safety');
const DEST = path.join(os.tmpdir(), 'mp-harness');
await rm(DEST, { recursive: true, force: true });
await cp(SRC, DEST, { recursive: true });
await writeFile(path.join(DEST, 'package.json'), JSON.stringify({ type: 'module' }), 'utf8');

const calls = [];
function noop() {}
const wxStub = new Proxy({
  getWindowInfo: () => ({ statusBarHeight: 20, screenHeight: 844, safeArea: { bottom: 810 } }),
  getSystemInfoSync: () => ({ statusBarHeight: 20, screenHeight: 844, safeArea: { bottom: 810 } }),
  getStorageSync: (k) => '',
  setStorageSync: noop,
  removeStorageSync: noop,
  getNetworkType: (o) => { calls.push('getNetworkType'); o && o.success && o.success({ networkType: 'wifi' }); },
  getBatteryInfo: (o) => { calls.push('getBatteryInfo'); o && o.success && o.success({ level: 80 }); },
  getLocation: (o) => { calls.push('getLocation'); o && o.fail && o.fail({ errMsg: 'getLocation:fail' }); },
  request: (o) => { calls.push('request:' + o.url); o && o.fail && o.fail({ errMsg: 'request:fail' }); },
  showToast: (o) => calls.push('toast:' + (o && o.title)),
  showModal: (o) => calls.push('modal:' + (o && o.title)),
  switchTab: (o) => calls.push('switchTab:' + (o && o.url)),
  vibrateLong: noop,
  setClipboardData: noop,
  getSetting: (o) => o && o.success && o.success({ authSetting: {} }),
}, {
  get(target, prop) {
    if (prop in target) return target[prop];
    return noop;
  },
  has() { return true; }
});

globalThis.wx = wxStub;

const appStub = { globalData: { apiBase: 'http://127.0.0.1:8787', statusBarHeight: 20, offline: false }, setOffline: noop };
globalThis.getApp = () => appStub;

let captured = null;
globalThis.Page = (cfg) => { captured = cfg; };
globalThis.Component = () => {};

const pages = ['home', 'translate', 'sos'];
const report = [];
for (const name of pages) {
  captured = null;
  const file = path.join(DEST, 'pages', name, name + '.js');
  try {
    await import(pathToFileURL(file).href + '?t=' + Date.now());
  } catch (e) {
    report.push(name + ': IMPORT ERROR ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e));
    continue;
  }
  if (!captured) { report.push(name + ': Page() 未被调用'); continue; }
  const inst = Object.assign({}, captured);
  inst.data = JSON.parse(JSON.stringify(captured.data || {}));
  inst.setData = function (patch) { Object.assign(this.data, patch || {}); };
  for (const hook of ['onLoad', 'onShow', 'onReady']) {
    if (typeof inst[hook] === 'function') {
      try {
        inst[hook].call(inst, {});
      } catch (e) {
        report.push(name + '.' + hook + ' ERROR: ' + (e && e.message));
      }
    }
  }
  await new Promise(r => setTimeout(r, 350));
  report.push(name + ': OK, keys=' + Object.keys(inst.data).length + ', statusLine=' + JSON.stringify(inst.data.statusLine || ''));
}
console.log(report.join('\n'));
console.log('calls:', calls.slice(0, 12).join(', '));
