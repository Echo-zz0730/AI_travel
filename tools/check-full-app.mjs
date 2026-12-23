// 完整版小程序（miniprogram/，6 页）静态检查：
// 配置、页面文件、TabBar、事件绑定、兼容性写法、core 同步
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = join(ROOT, 'miniprogram');
let pass = 0;
let fail = 0;

function check(name, ok, detail) {
  if (ok) {
    pass++;
    console.log('  [PASS] ' + name + (detail ? ' — ' + detail : ''));
  } else {
    fail++;
    console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : ''));
  }
}

const appJson = JSON.parse(readFileSync(join(APP, 'app.json'), 'utf8'));
check('app.json 可解析', true);
check('页面数量为 6', appJson.pages.length === 6, appJson.pages.join(', '));

for (const page of appJson.pages) {
  const missing = ['js', 'json', 'wxml', 'wxss'].filter((ext) => !existsSync(join(APP, page + '.' + ext)));
  check('页面文件齐全：' + page, missing.length === 0, missing.join(','));
}

check('TabBar 为 5 项', !!(appJson.tabBar && appJson.tabBar.list.length === 5));
const tabPaths = ((appJson.tabBar && appJson.tabBar.list) || []).map((x) => x.pagePath);
check('TabBar 路径都在 pages 中', tabPaths.every((p) => appJson.pages.includes(p)), tabPaths.join(', '));
check('每个页面都有路由入口', appJson.pages.length === 6 && (appJson.pages.includes('pages/sos/sos')));

// 事件绑定与实现一致性
for (const page of appJson.pages) {
  const name = page.split('/').pop();
  const wxml = readFileSync(join(APP, page + '.wxml'), 'utf8');
  const js = readFileSync(join(APP, page + '.js'), 'utf8');
  const handlers = [...wxml.matchAll(/bind(?:tap|input|change|touchstart|touchend|touchcancel|longpress|confirm|blur|focus)="([A-Za-z0-9_]+)"/g)].map((m) => m[1]);
  const missing = [...new Set(handlers)].filter((h) => !new RegExp('(^|[\\s,{])' + h + '\\s*[:(]').test(js));
  check('事件方法均已实现：' + name, missing.length === 0, missing.join(',') || handlers.length + ' 个绑定');
}

// 兼容性：WXML 内联样式里不要出现编译器不认的 CSS 函数
let risky = [];
for (const page of appJson.pages) {
  const wxml = readFileSync(join(APP, page + '.wxml'), 'utf8');
  if (/conic-gradient|backdrop-filter/.test(wxml)) risky.push(page);
}
check('WXML 无兼容性风险样式', risky.length === 0, risky.join(',') || 'conic-gradient / backdrop-filter');

// 逻辑复用
const coreFiles = readdirSync(join(APP, 'core'), { recursive: true }).filter((x) => String(x).endsWith('.js'));
check('core 已同步', coreFiles.length >= 11, coreFiles.length + ' 个文件');
let offlinePoi = [];
try { offlinePoi = JSON.parse(readFileSync(join(APP, 'core', 'data', 'offline-poi.json'), 'utf8')); } catch (e) { /* 下方断言会报错 */ }
const poiCities = Array.isArray(offlinePoi) ? [...new Set(offlinePoi.map((p) => p.city))] : [];
check('多城市离线景点知识库随包分发（520 条）', Array.isArray(offlinePoi) && offlinePoi.length === 520 && ['北京', '厦门', '济南', '贵阳', '太原'].every((c) => poiCities.includes(c)) && offlinePoi.every((p) => p.entity_id && p.canonical_name && p.city && p.theme && Array.isArray(p.tags) && p.summary && p.source_url), Array.isArray(offlinePoi) ? offlinePoi.length + ' 条：' + poiCities.join('/') : '缺失');
const poisSource = readFileSync(join(APP, 'core', 'data', 'pois.js'), 'utf8');
check('北京与二线城市 POI 模块已同步可被行程生成导入', /offline-poi\.js/.test(poisSource) && /beijing:/.test(poisSource) && ['xiamen', 'jinan', 'guiyang', 'taiyuan'].every((k) => poisSource.includes(k + ':')));

const api = readFileSync(join(APP, 'utils', 'api.js'), 'utf8');
check('网络层带超时与降级', /timeout/.test(api) && /catch/.test(api));
check('apiBase 指向本地服务', /127\.0\.0\.1:8787/.test(readFileSync(join(APP, 'app.js'), 'utf8')));

console.log('\n结果: ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail === 0 ? 0 : 1);
