#!/usr/bin/env node
// 下载 data/tier12/raw 的官方名录快照，并记录 URL / SHA-256 / 抓取日期到 sources.json。
// 只下载公开的政府/文旅官网页面快照，不登录、不抓小红书正文、不搬整本旅游书。
//
// 用法：
//   node scripts/fetch-tier12-sources.js              # 抓取所有未缓存的 URL
//   node scripts/fetch-tier12-sources.js --city 上海  # 只抓指定城市
//   node scripts/fetch-tier12-sources.js --dry-run    # 只打印将抓取的 URL
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256 } from './lib-tier12.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'data', 'tier12');
const RAW = join(DATA, 'raw');
const SOURCES = join(DATA, 'sources.json');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

function args() {
  const a = process.argv.slice(2); const out = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--city') out.city = a[++i];
    else if (a[i] === '--dry-run') out.dryRun = true;
    else if (a[i] === '--help' || a[i] === '-h') out.help = true;
  }
  return out;
}

// 每个城市的官方名录 URL 清单。key 对应 cities.json 的 key，file 是快照文件名。
// source 表结构：{ key, url, file, kind, publisher }
const SOURCE_MANIFEST = [];

function loadSources() {
  if (!existsSync(SOURCES)) return { sources: [] };
  return JSON.parse(readFileSync(SOURCES, 'utf8'));
}

async function fetchOne(s) {
  const file = join(RAW, s.file);
  if (existsSync(file)) return { ...s, skipped: true };
  const res = await fetch(s.url, { headers: { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml' }, redirect: 'follow' });
  if (!res.ok) return { ...s, status: res.status, ok: false };
  const buf = Buffer.from(await res.arrayBuffer());
  mkdirSync(RAW, { recursive: true });
  writeFileSync(file, buf);
  return { ...s, status: res.status, ok: true, bytes: buf.length, sha256: sha256(buf), retrieved_on: new Date().toISOString().slice(0, 10) };
}

async function main() {
  const opt = args();
  if (opt.help) { console.log('node scripts/fetch-tier12-sources.js [--city 上海] [--dry-run]'); return; }
  let manifest = SOURCE_MANIFEST;
  if (opt.city) manifest = manifest.filter((s) => s.key === opt.city || s.city === opt.city);
  if (!manifest.length) { console.log('没有配置可抓取的 URL（SOURCE_MANIFEST 为空）。请先在脚本里填入各城市官方名录 URL。'); return; }
  if (opt.dryRun) { for (const s of manifest) console.log(s.key + ' <- ' + s.url); return; }
  const prev = loadSources();
  const results = [];
  for (const s of manifest) {
    const r = await fetchOne(s);
    results.push(r);
    if (r.skipped) console.log('已缓存 ' + s.key);
    else if (r.ok) console.log('已下载 ' + s.key + ' (' + r.bytes + 'B)');
    else console.log('失败 ' + s.key + ' HTTP ' + r.status);
  }
  // 合并进 sources.json
  const map = new Map(prev.sources.map((s) => [s.file, s]));
  for (const r of results) {
    if (!r.ok || r.skipped) continue;
    map.set(r.file, { url: r.url, file: r.file, city: r.city, publisher: r.publisher, title: r.title || '', kind: r.kind || 'official_list', retrieved_on: r.retrieved_on, sha256: r.sha256, bytes: r.bytes });
  }
  const out = { dataset: 'tier12-official-2026-12', compiled_on: new Date().toISOString().slice(0, 10), note: '公开官方页面原始快照，仅用于公开数据整理与复核；版权归原网站所有。', sources: [...map.values()] };
  writeFileSync(SOURCES, JSON.stringify(out, null, 2) + '\n', 'utf8');
  console.log('sources.json 已更新，共 ' + out.sources.length + ' 个来源快照');
}
main().catch((e) => { console.error('[fetch-tier12-sources] 失败: ' + (e && e.stack ? e.stack : e)); process.exit(1); });
