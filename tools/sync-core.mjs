// 把 share/ 同步到各小程序端的 core/（含 offline-poi.json / .js），保证多端逻辑完全一致
// 用法：node tools/sync-core.mjs          同步
//       node tools/sync-core.mjs --check  只校验（CI/验收用）
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, '..');
const SRC = join(ROOT, 'share');

const DESTS = [
  { name: 'miniprogram', dir: join(ROOT, 'miniprogram', 'core') },
  { name: 'miniprogram-safety', dir: join(ROOT, 'miniprogram-safety', 'core') }
];

const checkOnly = process.argv.includes('--check');

function walk(dir, base = dir) {
  const out = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walk(full, base));
    else if (ent.name.endsWith('.js') || ent.name.endsWith('.json')) out.push(relative(base, full).replace(/\\/g, '/'));
  }
  return out;
}

const files = walk(SRC);
let changed = 0;
let missing = 0;

for (const dest of DESTS) {
  for (const rel of files) {
    const destFile = join(dest.dir, rel);
    const src = readFileSync(join(SRC, rel), 'utf8');
    if (checkOnly) {
      if (!existsSync(destFile) || readFileSync(destFile, 'utf8') !== src) {
        console.error('不一致: ' + dest.name + '/core/' + rel);
        missing++;
      }
      continue;
    }
    mkdirSync(dirname(destFile), { recursive: true });
    writeFileSync(destFile, src, 'utf8');
    changed++;
  }
}

if (checkOnly) {
  if (missing) {
    console.error('\n共 ' + missing + ' 个文件与 share/ 不一致，请运行 node tools/sync-core.mjs');
    process.exit(1);
  }
  console.log('核心逻辑一致：share/ 与 ' + DESTS.map((d) => d.name + '/core').join('、') + ' 共 ' + files.length + ' 个文件/端');
  process.exit(0);
}

function prune(dest) {
  if (!existsSync(dest.dir)) return;
  function walkDel(dir) {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, ent.name);
      if (ent.isDirectory()) walkDel(full);
      else if (ent.name.endsWith('.js') || ent.name.endsWith('.json')) {
        const rel = relative(dest.dir, full).replace(/\\/g, '/');
        if (!files.includes(rel)) {
          rmSync(full);
          console.log('移除过期文件: ' + dest.name + '/core/' + rel);
        }
      }
    }
  }
  walkDel(dest.dir);
}

for (const dest of DESTS) prune(dest);

console.log('已同步 ' + changed + ' 个文件到 ' + DESTS.map((d) => d.name + '/core').join('、'));
