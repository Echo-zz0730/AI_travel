#!/usr/bin/env node
// 阶段 C / A3：把 Gitee「machine_learning」的北京景点挖掘成果转成小程序离线知识库。
//
// 输入：dataset_selected.csv + raw_clean.csv（默认 data/gitee/ 快照），或 travel_dataset.db
// 输出：
//   - share/data/offline-poi.json（对外 JSON，另同步到各端 core/data/）
//   - share/data/offline-poi.js（供小程序原生 ESM 直接消费的生成模块）
//   - SQLite server/data/travel.db 的 poi_knowledge 表（337 条镜像）
//   - docs/evidence/poi-import-report.json（统计与溯源报告）
//
// 用法：
//   node scripts/import-gitee-data.js
//   node scripts/import-gitee-data.js --source data/gitee
//   node scripts/import-gitee-data.js --source D:\\gitee\\machine_learning
//   node scripts/import-gitee-data.js --source D:\\gitee\\machine_learning\\data\\processed\\stage2\\travel_dataset.db
//   node scripts/import-gitee-data.js --source data/gitee --no-db
import {
  existsSync, mkdirSync, readFileSync, statSync, writeFileSync
} from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_SOURCE = join(ROOT, 'data', 'gitee');
const SOURCE_REPO = 'https://gitee.com/echo_zz1207/machine_learning';
const SOURCE_REVISION = '7461a6dc14369edb02cbd00fdec3dd287f17b74b';
const THEMES = ['博物展馆', '自然山水', '历史古迹', '休闲游乐'];
const PLAY_TAGS = ['博物馆', '休闲娱乐', '赏花', '踏青', '遗产古迹', '银杏', '避暑', '温泉', '滑雪', '登山', '红叶', '采摘', '漂流', '烧烤'];
const SUMMARY_MAX = 320;
const BEIJING_BOUNDS = { latMin: 39.4, latMax: 41.3, lngMin: 115.4, lngMax: 117.7 };

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') { out.help = true; continue; }
    if (a === '--no-db') { out.noDb = true; continue; }
    if (a.startsWith('--')) {
      const key = a.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) throw new Error('参数缺少值: ' + a);
      out[key] = next;
      i++;
      continue;
    }
    if (!out.source) out.source = a;
    else throw new Error('无法识别的参数: ' + a);
  }
  return out;
}

function usage() {
  console.log([
    'AI伴游 · Gitee 北京景点数据导入',
    '',
    '用法：node scripts/import-gitee-data.js [--source <目录|CSV|travel_dataset.db>] [--db <SQLite路径>] [--no-db]',
    '',
    '默认 source：data/gitee（Gitee 数据快照）',
    '默认 db：server/data/travel.db（可用 TRAVEL_DB_PATH 覆盖）',
    '支持 source 为：仓库根目录、data/processed/stage2 目录、dataset_selected.csv 或 travel_dataset.db'
  ].join('\n'));
}

function parseCsv(text) {
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field); field = '';
    } else if (ch === '\n') {
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else if (ch !== '\r') {
      field += ch;
    }
  }
  if (inQuotes) throw new Error('CSV 存在未闭合的引号');
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  if (!rows.length) return [];
  const headers = rows.shift().map((h) => h.trim());
  return rows.map((cells) => {
    const obj = {};
    for (let i = 0; i < headers.length; i++) obj[headers[i]] = cells[i] === undefined ? '' : cells[i];
    return obj;
  });
}

function readCsvFile(file) {
  const buf = readFileSync(file);
  const text = buf.toString('utf8');
  return { rows: parseCsv(text), sha256: sha256(buf), bytes: buf.length };
}

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function fileInfo(file) {
  const buf = readFileSync(file);
  return { path: relative(ROOT, file).replace(/\\/g, '/'), bytes: buf.length, sha256: sha256(buf) };
}

function locateSource(source) {
  const src = resolve(source);
  if (!existsSync(src)) throw new Error('找不到数据源：' + src);
  const st = statSync(src);
  if (st.isFile()) {
    if (/\.db$/i.test(src)) return { kind: 'db', db: src };
    if (/\.csv$/i.test(src)) {
      const raw = join(dirname(src), 'raw_clean.csv');
      if (!existsSync(raw)) throw new Error('与 dataset_selected.csv 同目录缺少 raw_clean.csv：' + dirname(src));
      return { kind: 'csv', dataset: src, raw };
    }
    throw new Error('不支持的 source 文件：' + src);
  }
  const candidates = [src, join(src, 'data', 'processed', 'stage2'), join(src, 'stage2')];
  for (const dir of candidates) {
    const ds = join(dir, 'dataset_selected.csv');
    const raw = join(dir, 'raw_clean.csv');
    if (existsSync(ds) && existsSync(raw)) return { kind: 'csv', dataset: ds, raw, dir };
  }
  for (const dir of candidates) {
    const db = join(dir, 'travel_dataset.db');
    if (existsSync(db)) return { kind: 'db', db, dir };
  }
  throw new Error('source 下找不到 dataset_selected.csv + raw_clean.csv 或 travel_dataset.db：' + src);
}

function readInputs(source) {
  const loc = locateSource(source);
  if (loc.kind === 'csv') {
    const ds = readCsvFile(loc.dataset);
    const rw = readCsvFile(loc.raw);
    return { kind: 'csv', selected: ds.rows, raw: rw.rows, files: [fileInfo(loc.dataset), fileInfo(loc.raw)] };
  }
  const require = createRequire(import.meta.url);
  const Database = require('better-sqlite3');
  const conn = new Database(loc.db, { readonly: true, fileMustExist: true });
  try {
    const selected = conn.prepare('SELECT * FROM dataset_selected').all();
    const raw = conn.prepare('SELECT * FROM raw_clean').all();
    return { kind: 'sqlite', selected, raw, files: [fileInfo(loc.db)] };
  } finally {
    conn.close();
  }
}

function text(v) { return v === null || v === undefined ? '' : String(v); }

function normalizeLevel(value) {
  const v = text(value).trim().toUpperCase();
  if (!v) return '';
  const map = { AAAAA: '5A', AAAA: '4A', AAA: '3A', AA: '2A', A: '1A' };
  if (map[v]) return map[v];
  const m = /^([1-5])\s*A$/.exec(v);
  return m ? m[1] + 'A' : v;
}

function uniqueStrings(list) {
  const out = [];
  for (const raw of list) {
    const v = text(raw).trim();
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

function cleanSummary(value) {
  let s = text(value);
  s = s.replace(/<[^>]*>/g, ' ');
  s = s.replace(/https?:\/\/\S+/gi, ' ');
  s = s.replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>');
  s = s.replace(/\s+/g, ' ').trim();
  s = s.replace(/\s*(微信公众号|新浪微博|头条号|官方网站)\s*[:：].*$/i, '').trim();
  if (s.length > SUMMARY_MAX) {
    const slice = s.slice(0, SUMMARY_MAX - 1);
    const cut = Math.max(slice.lastIndexOf('。'), slice.lastIndexOf('！'), slice.lastIndexOf('？'), slice.lastIndexOf('；'));
    s = cut >= Math.floor(SUMMARY_MAX * 0.45) ? slice.slice(0, cut + 1) : slice.replace(/[，,、\s]+$/, '') + '…';
  }
  return s;
}

function coord(value, min, max) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return Math.round(n * 1000000) / 1000000;
}

function pickPrimaryRaw(selectedRow, exactMap, normMap) {
  const body = text(selectedRow.text_main);
  let list = exactMap.get(body) || [];
  if (!list.length) list = normMap.get(body.replace(/\s+/g, '')) || [];
  if (!list.length) return null;
  return list.find((r) => text(r.entity_name) === text(selectedRow.name)) || list[0];
}

function buildRecords(input) {
  const selected = input.selected || [];
  const raw = input.raw || [];
  const attractions = raw.filter((r) => text(r.source) === 'visitbeijing_attraction');
  if (!attractions.length) throw new Error('raw_clean 中没有 visitbeijing_attraction 官方景点记录');
  const exactMap = new Map();
  const normMap = new Map();
  const push = (map, key, val) => { if (!map.has(key)) map.set(key, []); map.get(key).push(val); };
  for (const r of attractions) {
    push(exactMap, text(r.text), r);
    push(normMap, text(r.text).replace(/\s+/g, ''), r);
  }
  if (!selected.length) throw new Error('dataset_selected 没有数据');

  const records = [];
  const seen = new Set();
  const warnings = [];
  const invalidCoords = [];
  const missingRaw = [];

  for (const s of selected) {
    const entityId = text(s.canonical_id).trim();
    const name = text(s.name).trim();
    const theme = text(s.theme).trim();
    if (!entityId || !name) throw new Error('dataset_selected 存在空 canonical_id/name');
    if (seen.has(entityId)) throw new Error('canonical_id 重复：' + entityId);
    seen.add(entityId);
    if (!THEMES.includes(theme)) warnings.push('未知主题：' + entityId + ' ' + theme);

    const rawRow = pickPrimaryRaw(s, exactMap, normMap);
    let lat = null;
    let lng = null;
    let sourceUrl = '';
    let rawDistrict = '';
    let rawLevel = '';
    let rawTitle = '';
    let rawRid = '';
    if (!rawRow) {
      missingRaw.push({ entity_id: entityId, canonical_name: name });
    } else {
      const rawLat = coord(rawRow.lat, BEIJING_BOUNDS.latMin, BEIJING_BOUNDS.latMax);
      const rawLng = coord(rawRow.lng, BEIJING_BOUNDS.lngMin, BEIJING_BOUNDS.lngMax);
      // 经纬度必须同时通过北京范围校验；越界样本（如抓取错误）宁可为空也不误导。
      if (rawLat !== null && rawLng !== null) { lat = rawLat; lng = rawLng; }
      else if (text(rawRow.lat) || text(rawRow.lng)) invalidCoords.push({ entity_id: entityId, canonical_name: name, raw_lat: text(rawRow.lat), raw_lng: text(rawRow.lng) });
      sourceUrl = text(rawRow.url).trim();
      rawDistrict = text(rawRow.district).trim();
      rawLevel = normalizeLevel(rawRow.level);
      rawTitle = text(rawRow.title).trim();
      rawRid = text(rawRow.rid).trim();
    }

    const tags = uniqueStrings(text(s.play_tags).split('|'));
    for (const tag of tags) if (!PLAY_TAGS.includes(tag)) warnings.push('未知游玩特色标签：' + entityId + ' ' + tag);

    const record = {
      entity_id: entityId,
      canonical_name: name,
      city: '北京',
      theme,
      tags,
      summary: cleanSummary(s.text_main),
      lat,
      lng,
      source_url: sourceUrl,
      // 以下为可选的溯源/筛选扩展字段（不影响最小契约）。
      district: text(s.district).trim() || rawDistrict,
      level: normalizeLevel(s.level) || rawLevel,
      n_sources: Number.isFinite(Number(s.n_sources)) ? Number(s.n_sources) : null,
      theme_margin: Number.isFinite(Number(s.theme_margin)) ? Number(s.theme_margin) : null,
      split: text(s.split).trim(),
      fold: Number.isFinite(Number(s.fold)) ? Number(s.fold) : null,
      source_record_id: rawRid,
      source_title: rawTitle,
      source_name: '北京旅游网 / Gitee machine_learning',
      source_type: 'official_tourism_aggregated',
      dataset: 'gitee-machine-learning',
      summary_source: 'gitee_stage2_text_main'
    };
    records.push(record);
  }

  // 稳定排序：同一份 Gitee 数据重复导入应得到完全相同的 JSON。
  records.sort((a, b) => a.entity_id < b.entity_id ? -1 : a.entity_id > b.entity_id ? 1 : 0);
  return { records, warnings, invalidCoords, missingRaw };
}

function countBy(items, fn) {
  const out = {};
  for (const it of items) {
    const k = fn(it);
    if (!k) continue;
    out[k] = (out[k] || 0) + 1;
  }
  return out;
}

const CITY_ORDER = ['北京', '厦门', '济南', '贵阳', '太原'];
function sortRecords(records) {
  return records.slice().sort((a, b) => {
    const ca = CITY_ORDER.indexOf(a.city), cb = CITY_ORDER.indexOf(b.city);
    if (ca !== cb) return (ca < 0 ? 99 : ca) - (cb < 0 ? 99 : cb);
    return a.entity_id < b.entity_id ? -1 : a.entity_id > b.entity_id ? 1 : 0;
  });
}

function readExistingCombined() {
  try {
    const f = join(ROOT, 'share', 'data', 'offline-poi.json');
    if (!existsSync(f)) return [];
    const parsed = JSON.parse(readFileSync(f, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) { return []; }
}

function writeOutputs(records, revision) {
  const jsonPath = join(ROOT, 'share', 'data', 'offline-poi.json');
  const jsPath = join(ROOT, 'share', 'data', 'offline-poi.js');
  // 分发包使用紧凑 JSON（约 656KB），避免小程序主包接近 2MB 上限；可读版本见 data/tier2/official-poi.json 与 Gitee 源数据。
  const json = JSON.stringify(records) + '\n';
  const banner = [
    '// 本文件由 scripts/import-gitee-data.js + scripts/import-tier2-data.js 合并生成，请勿手改。',
    '// 北京 337 条：Gitee machine_learning @ ' + revision + '；厦门/济南/贵阳/太原：data/tier2 官方公开来源。',
    '// 结构化来源清单：data/tier2/sources.json；编辑标签映射：scripts/build-tier2-data.js。',
    'export const OFFLINE_POI = ' + JSON.stringify(records) + ';',
    'export default OFFLINE_POI;',
    ''
  ].join('\n');
  const dests = [
    join(ROOT, 'share', 'data'),
    join(ROOT, 'miniprogram', 'core', 'data'),
    join(ROOT, 'miniprogram-safety', 'core', 'data')
  ];
  for (const dir of dests) {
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
  } finally {
    db.close();
  }
}

function fmtTime(iso) { return iso ? iso.replace('T', ' ').replace(/\.\d+Z$/, ' UTC') : ''; }

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { usage(); return; }
  const source = args.source || process.env.GITEE_MACHINE_LEARNING_DIR || DEFAULT_SOURCE;
  const input = readInputs(source);
  const built = buildRecords(input);
  const giteeRecords = built.records;
  const otherRecords = readExistingCombined().filter((r) => r && r.city && r.city !== '北京');
  const records = sortRecords([...giteeRecords, ...otherRecords]);
  const revision = args.revision || process.env.GITEE_REVISION || SOURCE_REVISION;

  if (built.missingRaw.length) throw new Error('有 ' + built.missingRaw.length + ' 条 dataset_selected 找不到对应官网原始记录，需要人工核对');
  const noUrl = records.filter((r) => !/^https?:\/\//.test(r.source_url));
  if (noUrl.length) throw new Error('有 ' + noUrl.length + ' 条记录缺少可溯源的 source_url');

  const outputFiles = writeOutputs(records, revision);
  let database = null;
  if (!args.noDb) database = await importDatabase(records, args.db);

  const withCoords = records.filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng));
  const report = {
    generated_at: new Date().toISOString(),
    source: {
      repo: SOURCE_REPO,
      revision,
      input_kind: input.kind,
      files: input.files
    },
    output: {
      json: outputFiles[0],
      js_module: outputFiles[1],
      miniprogram_json: 'miniprogram/core/data/offline-poi.json',
      database: database
    },
    counts: {
      selected_entities: input.selected.length,
      raw_records: input.raw.length,
      raw_official_attractions: input.raw.filter((r) => text(r.source) === 'visitbeijing_attraction').length,
      exported_pois: records.length,
      gitee_beijing_pois: giteeRecords.length,
      other_city_pois_preserved: otherRecords.length,
      with_coordinates: withCoords.length,
      without_coordinates: records.length - withCoords.length,
      with_play_tags: records.filter((r) => r.tags.length > 0).length,
      theme_distribution: countBy(records, (r) => r.theme),
      tag_distribution: countBy(records.flatMap((r) => r.tags), (t) => t),
      top_districts: Object.entries(countBy(records, (r) => r.district)).sort((a, b) => b[1] - a[1]).slice(0, 12)
    },
    checks: {
      theme_values: THEMES,
      play_tag_vocabulary: PLAY_TAGS,
      warnings: built.warnings,
      invalid_coordinates_excluded: built.invalidCoords,
      missing_raw: built.missingRaw,
      summary_max_chars: SUMMARY_MAX,
      sample: records.slice(0, 3)
    }
  };

  const reportPath = resolve(args.report || join(ROOT, 'docs', 'evidence', 'poi-import-report.json'));
  mkdirSync(dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8');

  console.log('');
  console.log('AI伴游 · Gitee 北京景点知识库导入完成');
  console.log('  数据源: ' + SOURCE_REPO + ' @ ' + revision.slice(0, 12));
  console.log('  dataset_selected: ' + input.selected.length + ' 条 → 北京 ' + giteeRecords.length + ' 条；保留其他城市 ' + otherRecords.length + ' 条，合并导出 ' + records.length + ' 条');
  console.log('  主题分布: ' + JSON.stringify(report.counts.theme_distribution));
  console.log('  游玩标签: ' + Object.keys(report.counts.tag_distribution).length + ' 类，覆盖 ' + report.counts.with_play_tags + ' 个景点');
  console.log('  坐标: ' + withCoords.length + ' 条可用，' + built.invalidCoords.length + ' 条越界坐标已剔除，' + (records.length - withCoords.length) + ' 条无坐标');
  console.log('  JSON: ' + outputFiles[0]);
  console.log('  JS 模块: ' + outputFiles[1]);
  if (database) console.log('  SQLite: ' + database.path + ' → poi_knowledge = ' + database.total + '（' + database.journal_mode + '）');
  else console.log('  SQLite: --no-db，跳过数据库导入');
  console.log('  报告: ' + relative(ROOT, reportPath).replace(/\\/g, '/'));
  console.log('');
}

main().catch((err) => {
  console.error('[import-gitee-data] 失败: ' + (err && err.stack ? err.stack : err));
  process.exit(1);
});
