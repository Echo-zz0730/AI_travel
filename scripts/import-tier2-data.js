#!/usr/bin/env node
// 把 data/tier2/official-poi.json（厦门/济南/贵阳/太原官方公开数据整理结果）
// 合并进统一的离线知识库 JSON + JS，并镜像写入 SQLite poi_knowledge。
// 不会删除北京 Gitee 337 条或其他既有城市；重复执行是幂等的。
//
// 用法：
//   node scripts/import-tier2-data.js
//   node scripts/import-tier2-data.js --no-db
//   node scripts/import-tier2-data.js --db D:\\tmp\\travel.db
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'data', 'tier2', 'official-poi.json');
const THEMES = ['博物展馆', '自然山水', '历史古迹', '休闲游乐'];
const CITY_ORDER = ['北京', '厦门', '济南', '贵阳', '太原'];
const THIS_DATASET = 'tier2-official-2026-12';

function args() {
  const a = process.argv.slice(2); const out = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--no-db') out.noDb = true;
    else if (a[i] === '--db') { out.db = a[++i]; }
    else if (a[i] === '--source') { out.source = a[++i]; }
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
function badTier2Id(r) { return /^(XM|JN|GY|TY)-/.test(String(r.entity_id || '')); }

function writeOutputs(records) {
  const jsonPath = join(ROOT, 'share', 'data', 'offline-poi.json');
  const jsPath = join(ROOT, 'share', 'data', 'offline-poi.js');
  // 与 import-gitee-data.js 相同：随包 JSON/JS 使用紧凑序列化（约 656KB），控制小程序主包体积。
  const json = JSON.stringify(records) + '\n';
  const banner = [
    '// 本文件由 scripts/import-gitee-data.js + scripts/import-tier2-data.js 合并生成，请勿手改。',
    '// 北京 337 条：Gitee machine_learning stage2；多城市 183 条：厦门/济南/贵阳/太原官方公开来源。',
    '// 结构化来源清单：data/tier2/sources.json；编辑标签映射：scripts/build-tier2-data.js。',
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

async function importDatabase(records, dbArg) {
  const dbPath = resolve(dbArg || process.env.TRAVEL_DB_PATH || join(ROOT, 'server', 'data', 'travel.db'));
  process.env.TRAVEL_DB_PATH = dbPath;
  const db = await import(pathToFileURL(join(ROOT, 'server', 'db.js')).href);
  try {
    if (!db.isAvailable()) throw new Error('SQLite 不可用：' + JSON.stringify(db.status()));
    const n = db.replacePoiKnowledge(records);
    const st = db.status();
    return { path: relative(ROOT, dbPath).replace(/\\/g, '/'), imported: n, total: st.counts.poi_knowledge, journal_mode: st.journal_mode };
  } finally { db.close(); }
}

async function main() {
  const opt = args();
  if (opt.help) { console.log('node scripts/import-tier2-data.js [--no-db] [--db <path>] [--source <official-poi.json>]'); return; }
  const src = resolve(opt.source || SRC);
  const tier2 = JSON.parse(readFileSync(src, 'utf8'));
  if (!Array.isArray(tier2) || !tier2.length) throw new Error('多城市整理文件为空: ' + src);
  for (const r of tier2) {
    if (!r.entity_id || !r.canonical_name || !r.city || !r.theme || !r.summary || !r.source_url) throw new Error('记录缺少必填字段: ' + JSON.stringify(r).slice(0, 200));
    if (!THEMES.includes(r.theme)) throw new Error('非法主题: ' + r.entity_id + ' ' + r.theme);
    if (!Array.isArray(r.tags) || !r.tags.length) throw new Error('缺少标签: ' + r.entity_id);
  }
  const old = loadExisting();
  const kept = old.filter((r) => r && r.city !== '北京' ? !(r.dataset === THIS_DATASET || badTier2Id(r)) : true);
  const beijing = kept.filter((r) => r.city === '北京');
  if (beijing.length !== 337) throw new Error('北京基础数据不是 337 条，拒绝覆盖：' + beijing.length + '。请先运行 npm run import:gitee 重建北京数据。');
  const records = sortRecords([...kept, ...tier2]);
  const outputFiles = writeOutputs(records);
  let database = null;
  if (!opt.noDb) database = await importDatabase(records, opt.db);
  const byCity = countBy(records, (r) => r.city);
  const report = {
    generated_at: new Date().toISOString(),
    source_file: relative(ROOT, src).replace(/\\/g, '/'),
    outputs: { json: outputFiles[0], js_module: outputFiles[1], database },
    counts: {
      total_poi: records.length,
      by_city: byCity,
      tier2_imported: tier2.length,
      tier2_theme_distribution: countBy(tier2, (r) => r.theme),
      tier2_tag_distribution: countBy(tier2.flatMap((r) => r.tags), (t) => t),
      tier2_with_coordinates: tier2.filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng)).length,
      tier2_with_level: tier2.filter((r) => !!r.level).length,
      tier2_with_address: tier2.filter((r) => !!r.address).length,
      tier2_with_phone: tier2.filter((r) => !!r.phone).length
    },
    policy: {
      coordinates: '新城市暂无可靠公开坐标来源，lat/lng 保留 null，不猜造；不影响行程算法与展示。',
      ugc: '小红书只使用公开搜索索引的标题/摘要做城市级灵感（data/tier2/ugc-notes.json），未抓取全文或用户信息；官方事实以官方来源为准。',
      sources: 'data/tier2/sources.json 含 57 个原始页面/表格快照的 URL 与 SHA-256。'
    }
  };
  const rp = join(ROOT, 'docs', 'evidence', 'tier2-import-report.json');
  mkdirSync(dirname(rp), { recursive: true });
  writeFileSync(rp, JSON.stringify(report, null, 2) + '\n', 'utf8');

  console.log('AI伴游 · 二线城市官方旅游数据合并完成');
  console.log('  导入厦门/济南/贵阳/太原 ' + tier2.length + ' 条；北京保留 ' + beijing.length + ' 条；合计 ' + records.length + ' 条');
  console.log('  全部城市: ' + JSON.stringify(byCity));
  console.log('  新城市主题: ' + JSON.stringify(report.counts.tier2_theme_distribution));
  if (database) console.log('  SQLite: ' + database.path + ' → poi_knowledge=' + database.total + ' (' + database.journal_mode + ')');
  else console.log('  SQLite: --no-db，跳过数据库导入');
  console.log('  JSON: ' + outputFiles[0]);
  console.log('  报告: docs/evidence/tier2-import-report.json');
}
main().catch((e) => { console.error('[import-tier2-data] 失败: ' + (e && e.stack ? e.stack : e)); process.exit(1); });
