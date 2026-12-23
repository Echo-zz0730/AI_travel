#!/usr/bin/env node
// 将 data/tier12/raw 里的官方名录快照整理成统一的多城市离线 POI 记录（official-poi.json）
// 以及美食知识（foods.json）。只读快照，不联网，不改原网页。
//
// 数据流：
//   raw/<city>-list.html（官方 A 级景区名录快照，表格型）
//   或 data/tier12/<city>-rows.json（人工整理的结构化行，优先）
//   raw/<city>-foods.html 或 data/tier12/<city>-foods.json（美食来源）
//   → data/tier12/official-poi.json + foods.json
//
// 城市清单与元数据来自 data/tier12/cities.json。
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ALLOWED_THEMES, SUMMARY_MAX, htmlText, compact, oneLine, truncateText,
  normalizeLevel, makeBase, inferTheme, deriveTags, sha256, sha256File
} from './lib-tier12.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'data', 'tier12');
const RAW = join(DATA, 'raw');
const OUT_POI = join(DATA, 'official-poi.json');
const OUT_FOOD = join(DATA, 'foods.json');

const CITIES = JSON.parse(readFileSync(join(DATA, 'cities.json'), 'utf8')).cities;

// 每城的主题人工校订与展示名消歧，按 canonical_name 覆盖（可选，逐城补充）。
const THEME_OVERRIDES = {};
// 标签增强，按 canonical_name 覆盖（可选）。
const TAG_BOOST = {};

function read(file) { return readFileSync(file, 'utf8'); }
function listFiles(dir) { return existsSync(dir) ? readdirSync(dir) : []; }

// 从一个 HTML 表格中抽取行（单元格文本数组）。通用解析：取 <tr> 内的 <td>/<th>。
function extractTableRows(html) {
  const trs = [...String(html || '').matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((m) => m[0]);
  return trs.map((tr) => [...tr.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((x) => htmlText(x[1]).replace(/\n/g, ' ').trim()));
}

// 从表格行里，按列头猜测「名称/等级/区县/地址/电话」的位置。
function mapColumns(headerRow) {
  const idx = { name: -1, level: -1, district: -1, address: -1, phone: -1 };
  headerRow.forEach((cell, i) => {
    const c = compact(cell);
    if (!c) return;
    if (/景区|单位|名称|景点|场所/.test(c) && idx.name < 0) idx.name = i;
    else if (/级别|等级|a级|等级/.test(c) && idx.level < 0) idx.level = i;
    else if (/区|县|市$|辖区/.test(c) && /县|区|市/.test(c) && idx.district < 0 && idx.address < 0) idx.district = i;
    else if (/地址|地点|位置/.test(c) && idx.address < 0) idx.address = i;
    else if (/电话|联系/.test(c) && idx.phone < 0) idx.phone = i;
  });
  return idx;
}

// 从快照 + 可选人工 rows 构建一个城市的 POI 记录。
function buildCityRecords(city) {
  const rowsFile = join(DATA, city.key + '-rows.json');
  const listFile = join(RAW, city.key + '-list.html');
  let rows = [];
  let sourceUrl = city.source_url || '';
  let sourceName = city.source_name || (city.province + '文化和旅游部门');
  if (existsSync(rowsFile)) {
    // 人工/半自动整理的结构化文件：{ __source_url?, __source_name?, rows:[{name,level?,district?,address?,phone?,summary?,url?}] }
    const parsed = JSON.parse(read(rowsFile));
    const rawRows = Array.isArray(parsed) ? parsed : (parsed.rows || []);
    if (!Array.isArray(parsed)) {
      if (parsed.__source_url) sourceUrl = parsed.__source_url;
      if (parsed.__source_name) sourceName = parsed.__source_name;
    }
    rows = rawRows.map((r, i) => ({ seq: i + 1, name: r.name, level: r.level || '', district: r.district || '', address: r.address || '', phone: r.phone || '', summary: r.summary || '', url: r.url || '', official_name: r.official_name || r.name }));
  } else if (existsSync(listFile)) {
    const html = read(listFile);
    const tableRows = extractTableRows(html);
    if (!tableRows.length) return { records: [], sourceUrl: '', reason: 'no_table' };
    // 找表头行
    let headerIdx = 0;
    for (let i = 0; i < Math.min(6, tableRows.length); i++) {
      if (tableRows[i].some((c) => /级别|等级|a级|景区|名称/.test(compact(c)))) { headerIdx = i; break; }
    }
    const cols = mapColumns(tableRows[headerIdx]);
    if (cols.name < 0) return { records: [], sourceUrl: '', reason: 'no_name_column' };
    let seq = 0;
    for (let i = headerIdx + 1; i < tableRows.length; i++) {
      const r = tableRows[i];
      if (r.length <= cols.name) continue;
      const name = compact(r[cols.name]);
      if (!name) continue;
      const level = cols.level >= 0 ? normalizeLevel(r[cols.level]) : '';
      // 跳过表头重复或明显非数据行
      if (!level && !/景区|公园|馆|园|寺|山|湖|古镇|古城|博物馆|故居|岛|洞|瀑/.test(name)) continue;
      seq += 1;
      rows.push({
        seq, name,
        level,
        district: cols.district >= 0 ? compact(r[cols.district]) : '',
        address: cols.address >= 0 ? compact(r[cols.address]) : '',
        phone: cols.phone >= 0 ? compact(r[cols.phone]) : '',
        summary: '',
        url: '',
        official_name: name
      });
    }
    sourceUrl = city.source_url || '';
  }
  if (!rows.length) return { records: [], sourceUrl, reason: 'empty' };

  const out = [];
  for (const r of rows) {
    const name = r.name;
    const rec = makeBase(city.name, city.prefix + '-' + String(r.seq).padStart(3, '0'), name, {
      level: r.level || '',
      district: r.district || '',
      address: r.address || '',
      phone: r.phone || '',
      summary: truncateText(r.summary || listSummary(city.name, name, r.level, r.district, r.phone)),
      source_url: r.url || sourceUrl || city.source_url || '',
      source_name: sourceName,
      data_as_of: city.data_as_of || '2026-12',
      source_record_id: city.key + '-official-' + r.seq,
      official_name: r.official_name || name
    });
    rec.summary_source = r.summary ? 'official_list_intro' : 'official_list_summary';
    out.push(rec);
  }
  return { records: out, sourceUrl: sourceUrl || city.source_url || '' };
}

function listSummary(city, name, level, district, phone) {
  const lv = level ? '国家' + level + '级旅游景区' : '官方公布的旅游景区';
  const dis = district ? '，位于' + city + (district ? district : '') : '';
  const ph = phone ? '，咨询电话：' + phone : '';
  return name + '是' + city + '文化和旅游部门公布的' + lv + dis + ph + '。开放时间、预约方式与票价以景区官方最新公告为准。';
}

// ——— 美食：读取 <city>-foods.json（人工整理，含 source_url）———
function buildCityFoods(city) {
  const f = join(DATA, city.key + '-foods.json');
  if (!existsSync(f)) return [];
  const arr = JSON.parse(read(f));
  return arr.map((x, i) => ({
    food_id: city.prefix + '-F' + String(i + 1).padStart(3, '0'),
    city: city.name,
    name: x.name,
    category: x.category || '招牌菜',
    summary: truncateText(x.summary || '', 120),
    area: x.area || '',
    source_url: x.source_url || '',
    source_name: x.source_name || '',
    metadata_json: {}
  }));
}

function main() {
  const allPoi = [];
  const allFood = [];
  const byCity = {};
  const gaps = [];
  for (const city of CITIES) {
    if (city.poi_status === 'existing') continue; // 北京/厦门/济南/贵阳/太原 本轮不重建景点
    const { records, sourceUrl, reason } = buildCityRecords(city);
    if (!records.length) { gaps.push({ city: city.name, key: city.key, reason: reason || 'no_data' }); continue; }
    for (const rec of records) {
      rec.theme = inferTheme(rec, THEME_OVERRIDES);
      if (!ALLOWED_THEMES.includes(rec.theme)) throw new Error('非法主题: ' + rec.entity_id + ' ' + rec.theme);
      rec.tags = deriveTags(rec);
      if (!rec.summary || rec.summary.length < 20) throw new Error('简介过短: ' + rec.entity_id);
      if (!rec.source_url) throw new Error('缺少来源 URL: ' + rec.entity_id);
    }
    allPoi.push(...records);
    byCity[city.name] = records.length;
    allFood.push(...buildCityFoods(city));
  }
  const ids = new Set();
  for (const r of allPoi) { if (ids.has(r.entity_id)) throw new Error('ID 重复 ' + r.entity_id); ids.add(r.entity_id); }
  allPoi.sort((a, b) => a.entity_id < b.entity_id ? -1 : a.entity_id > b.entity_id ? 1 : 0);

  mkdirSync(DATA, { recursive: true });
  writeFileSync(OUT_POI, JSON.stringify(allPoi, null, 2) + '\n', 'utf8');
  writeFileSync(OUT_FOOD, JSON.stringify(allFood, null, 2) + '\n', 'utf8');

  const foodByCity = {};
  for (const f of allFood) foodByCity[f.city] = (foodByCity[f.city] || 0) + 1;

  console.log('tier12 官方数据整理完成 -> ' + OUT_POI);
  console.log('景点总数 ' + allPoi.length + ' | 城市 ' + JSON.stringify(byCity));
  console.log('美食总数 ' + allFood.length + ' | 城市 ' + JSON.stringify(foodByCity));
  if (gaps.length) {
    writeFileSync(join(ROOT, 'docs', 'evidence', 'tier12-gaps.json'), JSON.stringify(gaps, null, 2) + '\n', 'utf8');
    console.log('缺口（未收录）' + gaps.length + ' 城：' + JSON.stringify(gaps.map((g) => g.city)));
  }
}
main();
