// 服务端专用密钥加载器：只从项目外的私有文件读取（绝不从仓库根 .env 读密钥）。
// 支持位置：AI_TRAVEL_SECRET_FILE 指定的文件 → ~/.ai-travel/cloudbase.env。
// 不覆盖已有环境变量；不打印值；不把 Key 暴露到前端、API、日志或 GitHub。
// 验收脚本可用 TRAVEL_IGNORE_DOTENV=1 彻底禁用所有私有文件。
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

function loadOne(file) {
  if (!file || !existsSync(file)) return;
  const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1];
    let value = m[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    if (process.env[key] === undefined) process.env[key] = value.replace(/\\n/g, '\n');
  }
}

if (process.env.TRAVEL_IGNORE_DOTENV !== '1') {
  try {
    if (process.env.AI_TRAVEL_SECRET_FILE) loadOne(resolve(process.env.AI_TRAVEL_SECRET_FILE));
    loadOne(join(homedir(), '.ai-travel', 'cloudbase.env'));
  } catch (e) {
    console.warn('[env] 读取项目外密钥文件失败，已忽略（仍可用系统环境变量）。');
  }
}
