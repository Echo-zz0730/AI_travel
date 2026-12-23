#!/usr/bin/env node
// 把 data/tier12/official-poi.json（新城市官方景点）合并进统一离线知识库 JSON + JS，
// 把 data/tier12/foods.json 写入 SQLite food_knowledge。
// 不删除北京 Gitee 337 条或既有 tier2 四城；重复执行幂等。
//
// 用法：
//   node scripts/import-tier12-data.js
//   node scripts/import-tier12-data.js --no-db
//   node scripts/import-tier12-data.js --db D:\\tmp\\travel.db
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC_POI = join(ROOT, 'data', 'tier12', 'official-poi.json');
const SRC_FOOD = join(ROOT, 'data', 'tier12', 'foods.json');
const THEMES = ['博物展馆', '自然山水', '历史古迹', '休闲游乐'];
const CITY_ORDER = ['北京', '上海', '深圳', '广州', '成都', '杭州', '重庆', '武汉', '苏州', '西安', '南京', '长沙', '郑州', '天津', '合肥', '青岛', '东莞', '宁波', '佛山', '济南', '无锡', '沈阳', '昆明', '福州', '厦门', '温州', '石家庄', '大连', '哈尔滨', '金华', '泉州', '南宁', '长春', '常州', '南昌', '南通', '贵阳', '嘉兴', '徐州', '惠州', '太原', '烟台', '临沂', '保定', '台州', '绍兴', '珠海', '洛阳', '潍坊'];
const THIS_DATASET = 'tier12-official-2026-12';

function args() {
  const a = process.argv.slice(2); const out = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--no-db') out.noDb = true;
    else if (a[i] === '--db') { out.db = a[++i]; }
    else if (a[i] === '--help' || a[i] === '-h') out.help = true;
  }
  return out;
}
function countBy(items, fn) { const o = {}; for (const x of items) { const k = fn(x); if (k) o[k] = (o[k] || 0) + 1; } return o; }
function sortRecords(records) {
  return records.slice().sort((a, b) => {
    const ca = CITY_ORDER.indexOf(a.city), cb = CITY_ORDER.indexOf(b.city);
    if (ca !== cb) return (ca < 0 ? 99 : ca) - (cb < 0 ? 99 : cb);
    return a.entity_id < b.entity_id ? -1 : a.entity_id > b.entity_id ? 1 : 0;
  });
}
function loadExisting() {
  const f = join(ROOT, 'share', 'data', 'offline-poi.json');
  if (!existsSync(f)) return [];
  const arr = JSON.parse(readFileSync(f, 'utf8'));
  return Array.isArray(arr) ? arr : [];
}
function badTier12Id(r) { return /^(SH|SZ|GZ|CD|HZ|CQ|WH|SU|XA|NJ|CS|ZZ|TJ|HF|QD|DG|NB|FS|WX|SY|KM|FZ|WZ|SJZ|DL|HEB|JH|QZ|NN|CC|CZ|NC|NT|JX|XZ|HUI|YT|LY|BD|TZ|SX|ZH|LUO|WF)-/.test(String(r.entity_id || '')); }

function writeOutputs(records) {
  const jsonPath = join(ROOT, 'share', 'data', 'offline-poi.json');
  const jsPath = join(ROOT, 'share', 'data', 'offline-poi.js');
  const json = JSON.stringify(records) + '\n';
  const banner = [
    '// 本文件由 scripts/import-gitee-data.js + scripts/import-tier2-data.js + scripts/import-tier12-data.js 合并生成，请勿手改。',
    '// 北京 337 条：Gitee machine_learning stage2；多城市：厦门/济南/贵阳/太原/上海/成都等官方公开来源。',
    '// 结构化来源清单：data/tier2/sources.json、data/tier12/sources.json。',
    'export const OFFLINE_POI = ' + JSON.stringify(records) + ';',
    'export default OFFLINE_POI;',
    ''
  ].join('\n');
  for (const dir of [join(ROOT, 'share', 'data'), join(ROOT, 'miniprogram', 'core', 'data'), join(ROOT, 'miniprogram-safety', 'core', 'data')]) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'offline-poi.json'), json, 'utf8');
    writeFileSync(join(dir, 'offline-poi.js'), banner, 'utf8');
  }
  return [relative(ROOT, jsonPath).replace(/\\/g, '/'), relative(ROOT, jsPath).replace(/\\/g, '/')];
}

async function importDatabase(records, foods, dbArg) {
  const dbPath = resolve(dbArg || process.env.TRAVEL_DB_PATH || join(ROOT, 'server', 'data', 'travel.db'));
  process.env.TRAVEL_DB_PATH = dbPath;
  const db = await import(pathToFileURL(join(ROOT, 'server', 'db.js')).href);
  try {
    if (!db.isAvailable()) throw new Error('SQLite 不可用：' + JSON.stringify(db.status()));
    const n = db.replacePoiKnowledge(records);
    const nf = db.replaceFoodKnowledge(foods);
    const st = db.status();
    return { path: relative(ROOT, dbPath).replace(/\\/g, '/'), imported: n, food_imported: nf, total: st.counts.poi_knowledge, food_total: st.counts.food_knowledge || 0, journal_mode: st.journal_mode };
  } finally { db.close(); }
}

async function main() {
  const opt = args();
  if (opt.help) { console.log('node scripts/import-tier12-data.js [--no-db] [--db <path>]'); return; }
  const tier12 = JSON.parse(readFileSync(SRC_POI, 'utf8'));
  if (!Array.isArray(tier12)) throw new Error('tier12 整理文件为空: ' + SRC_POI);
  for (const r of tier12) {
    if (!r.entity_id || !r.canonical_name || !r.city || !r.theme || !r.summary || !r.source_url) throw new Error('记录缺少必填字段: ' + JSON.stringify(r).slice(0, 200));
    if (!THEMES.includes(r.theme)) throw new Error('非法主题: ' + r.entity_id + ' ' + r.theme);
    if (!Array.isArray(r.tags) || !r.tags.length) throw new Error('缺少标签: ' + r.entity_id);
  }
  const foods = existsSync(SRC_FOOD) ? JSON.parse(readFileSync(SRC_FOOD, 'utf8')) : [];
  for (const f of foods) {
    if (!f.food_id || !f.city || !f.name || !f.source_url) throw new Error('美食记录缺少必填字段: ' + JSON.stringify(f).slice(0, 200));
  }
  const old = loadExisting();
  const kept = old.filter((r) => r && r.city !== '北京' ? !(r.dataset === THIS_DATASET || badTier12Id(r)) : true);
  const beijing = kept.filter((r) => r.city === '北京');
  if (beijing.length !== 337) throw new Error('北京基础数据不是 337 条，拒绝覆盖：' + beijing.length + '。请先运行 npm run import:gitee 重建北京数据。');
  const records = sortRecords([...kept, ...tier12]);
  const outputFiles = writeOutputs(records);
  let database = null;
  if (!opt.noDb) database = await importDatabase(records, foods, opt.db);
  const byCity = countBy(records, (r) => r.city);
  const report = {
    generated_at: new Date().toISOString(),
    source_file: relative(ROOT, SRC_POI).replace(/\\/g, '/'),
    outputs: { json: outputFiles[0], js_module: outputFiles[1], database },
    counts: {
      total_poi: records.length,
      by_city: byCity,
      tier12_imported: tier12.length,
      tier12_theme_distribution: countBy(tier12, (r) => r.theme),
      tier12_with_coordinates: tier12.filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng)).length,
      tier12_with_level: tier12.filter((r) => !!r.level).length,
      tier12_with_address: tier12.filter((r) => !!r.address).length,
      tier12_with_phone: tier12.filter((r) => !!r.phone).length,
      food_imported: foods.length,
      food_by_city: countBy(foods, (f) => f.city)
    },
    policy: {
      coordinates: '新城市暂无可靠公开坐标来源，lat/lng 保留 null，不猜造；不影响行程算法与展示。',
      sources: 'data/tier12/sources.json 含原始页面快照的 URL 与 SHA-256。'
    }
  };
  const rp = join(ROOT, 'docs', 'evidence', 'tier12-import-report.json');
  mkdirSync(dirname(rp), { recursive: true });
  writeFileSync(rp, JSON.stringify(report, null, 2) + '\n', 'utf8');

  console.log('AI伴游 · tier12 城市官方旅游数据合并完成');
  console.log('  导入新城市 ' + tier12.length + ' 条景点；北京保留 ' + beijing.length + ' 条；合计 ' + records.length + ' 条');
  console.log('  全部城市: ' + JSON.stringify(byCity));
  if (database) console.log('  SQLite: ' + database.path + ' → poi_knowledge=' + database.total + ' / food_knowledge=' + database.food_total + ' (' + database.journal_mode + ')');
  else console.log('  SQLite: --no-db，跳过数据库导入');
  console.log('  JSON: ' + outputFiles[0]);
  console.log('  报告: docs/evidence/tier12-import-report.json');
}
main().catch((e) => { console.error('[import-tier12-data] 失败: ' + (e && e.stack ? e.stack : e)); process.exit(1); });
