import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function walk(dir, base = dir) {
  const out = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walk(full, base));
    else if (ent.name.endsWith('.js')) out.push(relative(base, full).replace(/\\/g, '/'));
  }
  return out;
}

const TARGETS = ['miniprogram', 'miniprogram-safety'];

test('各小程序端 core 与 share 完全一致（单一逻辑源）', () => {
  const files = walk(join(ROOT, 'share'));
  assert.ok(files.length >= 10, '共享模块数量异常: ' + files.length);
  for (const target of TARGETS) {
    for (const rel of files) {
      const dest = join(ROOT, target, 'core', rel);
      assert.ok(existsSync(dest), '缺少 ' + target + '/core/' + rel + '，请运行 node tools/sync-core.mjs');
      assert.equal(
        readFileSync(dest, 'utf8'),
        readFileSync(join(ROOT, 'share', rel), 'utf8'),
        target + '/core/' + rel + ' 与 share 不一致'
      );
    }
  }
});
