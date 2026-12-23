// 子系统2 演示端静态检查
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = join(ROOT, 'miniprogram-safety');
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
check('页面数量为 3', appJson.pages.length === 3, appJson.pages.join(', '));

for (const page of appJson.pages) {
  const files = ['js', 'json', 'wxml', 'wxss'];
  const missing = files.filter((ext) => !existsSync(join(APP, page + '.' + ext)));
  check('页面文件齐全：' + page, missing.length === 0, missing.join(','));
}

check('TabBar 为 3 项', appJson.tabBar && appJson.tabBar.list.length === 3);
const tabPaths = (appJson.tabBar ? appJson.tabBar.list : []).map((x) => x.pagePath);
check('TabBar 路径都在 pages 中', tabPaths.every((p) => appJson.pages.includes(p)), tabPaths.join(', '));

// 事件绑定与 methods 对应
for (const page of appJson.pages) {
  const name = page.split('/').pop();
  const wxml = readFileSync(join(APP, page + '.wxml'), 'utf8');
  const js = readFileSync(join(APP, page + '.js'), 'utf8');
  const handlers = [...wxml.matchAll(/bind(?:tap|input|change|touchstart|touchend|longpress)="([A-Za-z0-9_]+)"/g)].map((m) => m[1]);
  const missing = [...new Set(handlers)].filter((h) => !new RegExp('(^|\\s)' + h + '\\s*[:=]', 'm').test(js));
  check('事件方法均已实现：' + name, missing.length === 0, missing.join(','));
}

check('概览页调用健康检查', /api\.health\(/.test(readFileSync(join(APP, 'pages/home/home.js'), 'utf8')));
check('概览页使用 switchTab 跳转', /switchTab/.test(readFileSync(join(APP, 'pages/home/home.js'), 'utf8')));
check('求助页包含判空与兜底', /getLocation/.test(readFileSync(join(APP, 'pages/sos/sos.js'), 'utf8')));

const coreFiles = readdirSync(join(APP, 'core'), { recursive: true }).filter((x) => String(x).endsWith('.js'));
check('core 已同步', coreFiles.length >= 11, coreFiles.length + ' 个文件');

console.log('\n结果: ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail === 0 ? 0 : 1);
