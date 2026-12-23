// 生成可公网部署的 H5 静态包：dist/
// 合并 web/ 与 share/，并把 '/core/xxx' 这类绝对引入改成相对路径，
// 这样丢到 Netlify / Cloudflare Pages / GitHub Pages（含子路径）都能直接跑。
import { cp, mkdir, readdir, readFile, writeFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const OUT = path.join(ROOT, 'dist');

async function walk(dir, acc = []) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await walk(p, acc);
    else acc.push(p);
  }
  return acc;
}

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
await cp(path.join(ROOT, 'web'), OUT, { recursive: true });
await cp(path.join(ROOT, 'share'), path.join(OUT, 'core'), { recursive: true });

const MAP = [
  ['/core/', 'core/'],
  ['/data/', 'core/data/'],
  ['/assets/', 'assets/']
];

function rewrite(src, prefix) {
  let out = src;
  for (const pair of MAP) {
    out = out.split("'" + pair[0]).join("'" + prefix + pair[1]);
    out = out.split('"' + pair[0]).join('"' + prefix + pair[1]);
  }
  return out;
}

const files = await walk(OUT);
let rewritten = 0;
for (const file of files) {
  const ext = path.extname(file);
  if (ext !== '.js' && ext !== '.html' && ext !== '.css') continue;
  const rel = path.relative(OUT, file);
  const prefix = rel.indexOf(path.sep) >= 0 ? '../' : './';
  const before = await readFile(file, 'utf8');
  const after = rewrite(before, prefix);
  if (after !== before) {
    await writeFile(file, after, 'utf8');
    rewritten++;
  }
}

await writeFile(path.join(OUT, '.nojekyll'), '', 'utf8');
await writeFile(
  path.join(OUT, 'README.txt'),
  'AI伴游 · H5 静态演示包\n\n' +
    '用法：把本目录整体上传到任意静态托管（Netlify Drop / Cloudflare Pages / GitHub Pages / 对象存储）。\n' +
    '没有后端也能完整演示：所有接口失败都会自动降级到 core/ 里的本地规则、离线短语与行程算法。\n' +
    '本地预览：npx serve . 或 python -m http.server 8080，然后打开 http://localhost:8080\n',
  'utf8'
);

const problems = [];
for (const file of files.filter(function (f) { return f.endsWith('.js'); })) {
  const src = await readFile(file, 'utf8');
  const specs = [];
  for (const line of src.split('\n')) {
    const m = line.match(/from\s+(['"])([^'"]+)\1/);
    if (m) specs.push(m[2]);
    const d = line.match(/import\(\s*(['"])([^'"]+)\1\s*\)/);
    if (d) specs.push(d[2]);
  }
  for (const spec of specs) {
    if (spec.charAt(0) !== '.') {
      problems.push(path.relative(OUT, file) + ' 仍使用绝对/裸引入: ' + spec);
      continue;
    }
    const target = path.resolve(path.dirname(file), spec);
    try { await stat(target); } catch (e) { problems.push(path.relative(OUT, file) + ' -> 找不到 ' + spec); }
  }
}

const total = (await walk(OUT)).length;
console.log('输出目录: dist/');
console.log('文件数: ' + total);
console.log('改写引入的文件数: ' + rewritten);
console.log(problems.length ? '问题:\n' + problems.join('\n') : '相对引入校验: 全部通过');
