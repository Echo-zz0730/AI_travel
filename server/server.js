// AI伴游 · Node 后端（静态站点 + REST API + SQLite 可选同步）
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve, normalize, sep } from 'node:path';
import { handleApi } from './api.js';
import { serveFile, sendJson, fail } from './http.js';
import * as db from './db.js';
import { health as modelHealth } from './cloudbase-gateway.js';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(here, '..');
const WEB = join(ROOT, 'web');
const SHARE = join(ROOT, 'share');

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';

const MAPPINGS = [
  { prefix: '/core/', base: SHARE },
  { prefix: '/data/', base: join(SHARE, 'data') },
  { prefix: '/assets/', base: join(WEB, 'assets') },
  { prefix: '/web/', base: WEB }
];

function safeJoin(base, rest) {
  const target = resolve(base, normalize(rest).replace(/^([/\\])+/, ''));
  if (target !== base && !target.startsWith(base + sep)) return null;
  return target;
}

const server = createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));

  if (url.pathname.startsWith('/api')) {
    try {
      await handleApi(req, res, url);
    } catch (err) {
      if (!res.headersSent) fail(res, 500, 'internal_error', String(err && err.message));
      else res.end();
    }
    return;
  }

  if (url.pathname === '/' || url.pathname === '/index.html') {
    if (serveFile(res, join(WEB, 'index.html'))) return;
    return sendJson(res, 404, { ok: false, error: { code: 'not_found', message: 'web/index.html 不存在' } });
  }

  if (url.pathname === '/favicon.ico') {
    res.writeHead(204);
    res.end();
    return;
  }

  for (const m of MAPPINGS) {
    if (url.pathname.startsWith(m.prefix)) {
      const file = safeJoin(m.base, url.pathname.slice(m.prefix.length));
      if (file && serveFile(res, file)) return;
      break;
    }
  }

  if (serveFile(res, join(WEB, url.pathname.replace(/^\/+/, '')))) return;
  sendJson(res, 404, { ok: false, error: { code: 'not_found', message: '资源不存在：' + url.pathname } });
});

function seedPoiKnowledgeIfEmpty() {
  try {
    const before = db.status();
    if (!before.ok || before.counts.poi_knowledge > 0) return 0;
    const file = join(SHARE, 'data', 'offline-poi.json');
    if (!existsSync(file)) return 0;
    const rows = JSON.parse(readFileSync(file, 'utf8'));
    if (!Array.isArray(rows) || !rows.length) return 0;
    return db.replacePoiKnowledge(rows);
  } catch (err) {
    console.error('[poi-seed] 离线知识库自动装载失败，主链路不受影响:', err && err.message ? err.message : err);
    return 0;
  }
}

server.listen(PORT, HOST, () => {
  seedPoiKnowledgeIfEmpty();
  const dbInfo = db.status();
  console.log('');
  console.log('  AI伴游 · 可交付演示服务已启动');
  console.log('  本机访问: http://' + HOST + ':' + PORT);
  console.log('  健康检查: http://' + HOST + ':' + PORT + '/api/health');
  console.log('  SQLite: ' + (dbInfo.ok ? 'ok（' + dbInfo.journal_mode + '，' + dbInfo.file + '，离线景点 ' + dbInfo.counts.poi_knowledge + ' 条）' : '不可用（主链路继续本地降级）'));
  const mh = modelHealth();
  const cb = mh.providers && mh.providers.cloudbase;
  console.log('  模型引擎: ' + (cb && cb.configured ? '腾讯云开发 CloudBase Agent ' + (cb.agentId || mh.agentId || '') + '（AG-UI / SSE，当前可用）' : '本地规则（未配置 CloudBase Agent，零成本模式）'));
  if (cb && cb.configured) console.log('  降级: CloudBase Agent → 本地规则；API Key 从项目外私有文件/系统环境变量读取');
  console.log('  按 Ctrl+C 停止');
  console.log('');
});

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error('');
    console.error('  端口 ' + PORT + ' 已被占用：可能已经有一个演示服务在运行。');
    console.error('  解决办法一：先关掉之前的服务窗口（或结束占用该端口的 node 进程）。');
    console.error('  解决办法二：换一个端口启动，例如在命令行执行  set PORT=8788  再双击 start.bat');
    console.error('');
    process.exit(1);
  }
  throw err;
});

process.on('SIGINT', () => {
  console.log('\n已停止服务。');
  server.close(() => { db.close(); process.exit(0); });
});
process.on('SIGTERM', () => {
  server.close(() => { db.close(); process.exit(0); });
});
