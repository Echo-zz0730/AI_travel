// 总体验收脚本：逻辑一致性 + 单元测试 + 起服务跑接口 + 静态检查
// 用法：node tools/verify.mjs
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, openSync, rmSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const NODE = process.execPath;
const PORT = Number(process.env.VERIFY_PORT || 8891);
const BASE = 'http://127.0.0.1:' + PORT;
const POI_INDEX = JSON.parse(readFileSync(join(ROOT, 'share', 'data', 'offline-poi.json'), 'utf8'));
const EXPECTED_POI_TOTAL = POI_INDEX.length;
const EXPECTED_BEIJING_POI = POI_INDEX.filter((p) => p.city === '北京').length;
const EXPECTED_TIER2_COUNTS = { '厦门': 20, '济南': 83, '贵阳': 47, '太原': 33 };
const lines = [];
const checks = [];

function log(s) {
  console.log(s);
  lines.push(s);
}

function record(name, ok, detail) {
  checks.push({ name, ok, detail });
  log((ok ? '  [PASS] ' : '  [FAIL] ') + name + (detail ? ' — ' + detail : ''));
  return ok;
}

function walk(dir, base = dir) {
  const out = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walk(full, base));
    else if (ent.name.endsWith('.js')) out.push(relative(base, full).replace(/\\/g, '/'));
  }
  return out;
}

async function main() {
  log('');
  log('========================================');
  log(' AI伴游 · 验收报告');
  log(' 时间: ' + new Date().toLocaleString('zh-CN'));
  log(' Node: ' + process.version);
  log('========================================');

  log('\n[1/5] 三端逻辑一致性');
  const shareFiles = walk(join(ROOT, 'share'));
  const appTargets = ['miniprogram', 'miniprogram-safety'];
  const diffs = [];
  for (const app of appTargets) {
    for (const rel of shareFiles) {
      const dest = join(ROOT, app, 'core', rel);
      if (!existsSync(dest) || readFileSync(dest, 'utf8') !== readFileSync(join(ROOT, 'share', rel), 'utf8')) {
        diffs.push(app + '/' + rel);
      }
    }
  }
  record('share/ 与两端 core 一致（' + shareFiles.length + ' 个文件 × 2 端）', diffs.length === 0, diffs.slice(0, 3).join(','));

  log('\n[2/5] 单元测试（node:test）');
  const unit = spawnSync(NODE, ['tests/run.mjs'], { cwd: ROOT, stdio: 'ignore' });
  record('核心单元测试全部通过', unit.status === 0, 'exit=' + unit.status);

  log('\n[3/5] 启动后端（端口 ' + PORT + '）');
  const evidenceDir = join(ROOT, 'docs', 'evidence');
  if (!existsSync(evidenceDir)) mkdirSync(evidenceDir, { recursive: true });
  const logFd = openSync(join(evidenceDir, 'server.log'), 'w');
  // 验收固定使用隔离的新库，并强制无 Key 场景验证本地规则；真实 Key 联调请用 npm start。
  const verifyDbPath = join(evidenceDir, 'verify-travel.db');
  for (const suffix of ['', '-wal', '-shm']) { try { rmSync(verifyDbPath + suffix, { force: true }); } catch (e) { /* ignore */ } }
  const serverEnv = { ...process.env, PORT: String(PORT), TRAVEL_DB_PATH: verifyDbPath, TRAVEL_IGNORE_DOTENV: '1' };
  // 验收不能读取任何真实 Key（CloudBase 私有文件/系统环境变量）；固定无模型场景验证降级。
  for (const key of ['CLOUDBASE_API_KEY', 'CLOUDBASE_ENV_ID', 'CLOUDBASE_AGENT_ID', 'CLOUDBASE_AGENT_ENDPOINT', 'CLOUDBASE_BUSINESS_TIMEOUT_MS', 'CLOUDBASE_GUARD_TIMEOUT_MS', 'AI_TRAVEL_SECRET_FILE', 'DEEPSEEK_API_KEY', 'DEEPSEEK_BASE_URL', 'DEEPSEEK_MODEL', 'ZHIPU_API_KEY', 'ZHIPUAI_API_KEY', 'GLM_API_KEY', 'ZHIPU_MODELS', 'GLM_MODELS', 'ZHIPU_BASE_URL', 'GLM_BASE_URL']) delete serverEnv[key];
  serverEnv.CLOUDBASE_API_KEY = '';
  serverEnv.CLOUDBASE_ENV_ID = '';
  serverEnv.CLOUDBASE_AGENT_ID = '';
  serverEnv.DEEPSEEK_API_KEY = '';
  serverEnv.ZHIPU_API_KEY = '';
  const child = spawn(NODE, ['server/server.js'], {
    cwd: ROOT,
    env: serverEnv,
    stdio: ['ignore', logFd, logFd]
  });

  let health = null;
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 150));
    try {
      const res = await fetch(BASE + '/api/health', { signal: AbortSignal.timeout(800) });
      if (res.ok) { health = await res.json(); break; }
    } catch (e) { /* retry */ }
  }
  record('服务启动并响应 /api/health', !!health, health ? 'engine=' + health.data.engines.chat + ' / ' + health.data.engines.translate : '见 docs/evidence/server.log');
  record('SQLite 自动建表并运行在 WAL 模式', !!(health && health.data.db === 'ok' && health.data.dbInfo && health.data.dbInfo.journal_mode === 'wal'), health && health.data.dbInfo ? 'schema counts=' + JSON.stringify(health.data.dbInfo.counts) : 'db=unavailable');
  record('离线知识库自动装载到 poi_knowledge（' + EXPECTED_POI_TOTAL + ' 条）', !!(health && health.data.dbInfo && health.data.dbInfo.counts.poi_knowledge === EXPECTED_POI_TOTAL && EXPECTED_BEIJING_POI === 337), health && health.data.dbInfo ? 'poi_knowledge=' + health.data.dbInfo.counts.poi_knowledge + '（北京 ' + EXPECTED_BEIJING_POI + ' + 二线多城 ' + (EXPECTED_POI_TOTAL - EXPECTED_BEIJING_POI) + '）' : 'no db');
  record('模型健康端点返回 CloudBase 主链/可用模型/最近错误/降级链', !!(health && health.data.model === 'unavailable' && Array.isArray(health.data.models) && health.data.models.length === 0 && Array.isArray(health.data.modelChain) && health.data.modelChain[0] === 'cloudbase-agent' && health.data.modelChain[health.data.modelChain.length - 1] === 'rule' && health.data.primaryProvider === 'cloudbase' && health.data.providers && health.data.providers.cloudbase && health.data.providers.cloudbase.configured === false && health.data.providers.cloudbase.protocol === 'ag-ui' && health.data.personaPromptVersion && Object.prototype.hasOwnProperty.call(health.data, 'lastModelError') && !JSON.stringify(health).includes('服务端人格设定')), health ? 'model=' + health.data.model + ' chain=' + (health.data.modelChain || []).join('→') + ' provider=cloudbase' : 'no health');

  try {
    log('\n[4/5] 接口冒烟');
    const VERIFY_DEVICE = 'verify-device-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
    const post = async (p, body) => {
      const res = await fetch(BASE + p, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      return { status: res.status, json: await res.json() };
    };

    const chat = await post('/api/chat', { deviceId: VERIFY_DEVICE, exchangeId: 'verify-chat-1', messages: [{ role: 'user', text: '明天去西安玩三天，预算2500，想吃美食' }], facts: {} });
    record('对话接口', chat.json.ok === true && chat.json.data.reply.length >= 40, 'intent=' + chat.json.data.intent + ' engine=' + chat.json.data.engine);
    record('对话记忆抽取', chat.json.data.facts.destination === '西安' && chat.json.data.facts.days === 3, JSON.stringify(chat.json.data.facts));
    record('对话返回耗时/重试次数/note 字段', typeof chat.json.data.latency_ms === 'number' && typeof chat.json.data.retry_count === 'number' && typeof chat.json.data.note === 'string' && chat.json.data.note.includes('已回落本地规则'), 'latency=' + chat.json.data.latency_ms + 'ms note=' + chat.json.data.note);

    const PERSONA_DEVICE = VERIFY_DEVICE + '-persona';
    const newContract = await post('/api/chat', {
      deviceId: PERSONA_DEVICE, exchangeId: 'verify-persona-xiaolv', personaId: 'xiaolv',
      message: '我想去杭州玩三天，想吃美食', history: [{ role: 'user', content: '你好' }, { role: 'assistant', content: '你好呀，我是小旅～' }],
      memory: { destination: '杭州', days: 3, budget: 2000, companions: '', preferences: ['美食'] }
    });
    record('新契约 message/history/memory + personaId=xiaolv 可用', !!(newContract.json.ok && newContract.json.data.reply.length > 0 && newContract.json.data.personaId === 'xiaolv' && newContract.json.data.personaName === '小旅' && newContract.json.data.facts.destination === '杭州' && newContract.json.data.memory && newContract.json.data.memory.preferences.includes('美食') && !Object.prototype.hasOwnProperty.call(newContract.json.data, 'systemPrompt') && !JSON.stringify(newContract.json.data).includes('服务端人格设定')), 'engine=' + newContract.json.data.engine + ' persona=' + newContract.json.data.personaName + '/' + newContract.json.data.personaId);
    const customContract = await post('/api/chat', {
      deviceId: PERSONA_DEVICE, exchangeId: 'verify-persona-custom', personaId: 'custom',
      message: '你好，帮我看看这个行程', history: [], memory: { destination: '杭州', days: 3, budget: 2000, companions: '朋友', preferences: ['美食'] },
      customPersona: { name: '阿南', userTitle: '朋友', catchphrase: '走，去看看', tone: '轻松幽默', interests: '夜市、拍照' }
    });
    record('自定义人格 customPersona 字段由服务端 Prompt 接收且不泄露', !!(customContract.json.ok && customContract.json.data.personaId === 'custom' && customContract.json.data.personaName === '阿南' && customContract.json.data.reply.length > 0 && !Object.prototype.hasOwnProperty.call(customContract.json.data, 'systemPrompt') && !JSON.stringify(customContract.json.data).includes('服务端人格设定')), 'persona=' + customContract.json.data.personaName + ' provider=' + customContract.json.data.provider);
    const emptyChat = await post('/api/chat', { message: '   ' });
    record('空 message 返回 400 校验错误', emptyChat.status === 400 && emptyChat.json.ok === false, JSON.stringify(emptyChat.json.error));

    const trip = await post('/api/trip/plan', { deviceId: VERIFY_DEVICE, destination: '杭州', days: 3, budget: 2000, startDate: '2026-11-20', preferences: ['美食', '拍照'] });
    const t = trip.json.data;
    record('行程生成', trip.json.ok && t.dayPlans.length === 3 && t.reminders.length >= 4, t.summary);
    record('预算分项守恒', t.budgetPlan.items.reduce((s, x) => s + x.amount, 0) === 2000, 'estimated=' + t.budgetPlan.estimatedCost + ' balance=' + t.budgetPlan.balance);

    const tr = await post('/api/translate', { text: '洗手间在哪里', to: 'en' });
    record('离线翻译', tr.json.ok && tr.json.data.text === 'Where is the restroom?', tr.json.data.text);

    const sos = await post('/api/sos', {
      deviceId: VERIFY_DEVICE,
      nickname: '验收用户',
      contact: { name: '妈妈', phone: '13800138000' },
      location: { lat: 30.259, lng: 120.148, accuracy: 12, address: '断桥残雪' },
      battery: 15, network: '4G', scenario: 'medical'
    });
    record('求助记录与短信', sos.json.ok && sos.json.data.smsText.includes('13800138000') && sos.json.data.record.callNumber === '120', 'channels=' + sos.json.data.record.channels.length);

    // 阶段 C 验收：Gitee 知识库进入 SQLite，服务端可按主题/关键词查询。
    const pois = await (await fetch(BASE + '/api/pois?city=' + encodeURIComponent('北京') + '&theme=' + encodeURIComponent('历史古迹') + '&limit=500')).json();
    record('Gitee 知识库服务端查询（北京·历史古迹）', pois.ok && Array.isArray(pois.data) && pois.data.length === 41 && pois.data.every((p) => p.theme === '历史古迹' && p.city === '北京' && p.source_url), 'rows=' + (pois.data ? pois.data.length : 0));
    const poiSearch = await (await fetch(BASE + '/api/pois?q=' + encodeURIComponent('故宫'))).json();
    record('Gitee 知识库关键词/溯源可查', poiSearch.ok && poiSearch.data.some((p) => p.canonical_name === '故宫博物院' && /visitbeijing\.com\.cn/.test(p.source_url)), 'hits=' + (poiSearch.data ? poiSearch.data.length : 0));
    const tier2Seen = {};
    for (const city of Object.keys(EXPECTED_TIER2_COUNTS)) {
      const resp = await (await fetch(BASE + '/api/pois?city=' + encodeURIComponent(city) + '&limit=500')).json();
      tier2Seen[city] = resp.ok && Array.isArray(resp.data) ? resp.data.length : -1;
      if (city === '厦门' && resp.ok && resp.data.length) {
        const first = resp.data.find((p) => p.canonical_name === '鼓浪屿风景区') || resp.data[0];
        record('二线城市 POI 查询含官方扩展元数据', !!(first && first.district && first.source_name && first.dataset === 'tier2-official-2026-12' && first.theme), 'XM sample=' + JSON.stringify({ name: first && first.canonical_name, district: first && first.district, level: first && first.level, phone: first && first.phone }));
      }
    }
    record('二线城市知识库按城市查询计数', Object.keys(EXPECTED_TIER2_COUNTS).every((c) => tier2Seen[c] === EXPECTED_TIER2_COUNTS[c]), JSON.stringify(tier2Seen));
    const poiTier2Mode = await (await fetch(BASE + '/api/pois?city=' + encodeURIComponent('贵阳') + '&theme=' + encodeURIComponent('自然山水') + '&limit=500')).json();
    const poiTier2Tag = await (await fetch(BASE + '/api/pois?city=' + encodeURIComponent('济南') + '&q=' + encodeURIComponent('趵突泉') + '&limit=500')).json();
    record('二线城市主题筛选与官方简介关键词命中', poiTier2Mode.ok && poiTier2Mode.data.length >= 5 && poiTier2Mode.data.every((p) => p.city === '贵阳' && p.theme === '自然山水') && poiTier2Tag.ok && poiTier2Tag.data.some((p) => p.canonical_name === '天下第一泉'), '贵阳自然山水=' + (poiTier2Mode.data && poiTier2Mode.data.length) + ' / 济南趵突泉命中=' + (poiTier2Tag.data && poiTier2Tag.data.length));

    // SQLite 接入验收：联网请求自动落库，可按匿名设备回放。
    const history = await (await fetch(BASE + '/api/chat/history?deviceId=' + encodeURIComponent(VERIFY_DEVICE))).json();
    record('联网对话/事实自动写入 SQLite', history.ok && history.data.length === 2 && history.data[0].role === 'assistant' && history.data[0].content === chat.json.data.reply, 'rows=' + (history.data ? history.data.length : 0));
    const dbtrips = await (await fetch(BASE + '/api/trips?deviceId=' + encodeURIComponent(VERIFY_DEVICE))).json();
    record('联网行程快照写入 SQLite', dbtrips.ok && dbtrips.data.length >= 1 && dbtrips.data[0].destination === '杭州', 'rows=' + (dbtrips.data ? dbtrips.data.length : 0));
    const dbsos = await (await fetch(BASE + '/api/sos?deviceId=' + encodeURIComponent(VERIFY_DEVICE))).json();
    record('联网求助记录写入 SQLite', dbsos.ok && dbsos.data.length >= 1 && dbsos.data[0].scene === 'medical', 'rows=' + (dbsos.data ? dbsos.data.length : 0));

    const syncDevice = VERIFY_DEVICE + '-offline';
    const syncBody = {
      deviceId: syncDevice,
      chatMessages: [
        { clientId: 'verify-off:u', role: 'user', content: '离线期间说的西安计划', engine: 'user', createdAt: '2026-12-01T08:00:00.000Z' },
        { clientId: 'verify-off:a', role: 'assistant', content: '离线规则先答一版', engine: 'rule', latencyMs: 12, createdAt: '2026-12-01T08:00:00.012Z' }
      ],
      facts: { destination: '西安', days: 3, budget: 2500 },
      trips: [{ id: 'verify-sync-trip', destination: '西安', days: 3, budget: 2500, dayPlans: [] }],
      sosRecords: [{ id: 'verify-sync-sos', scenario: 'police', smsText: '验收求助短信', location: { lat: 34.2, lng: 108.9, accuracy: 12 } }]
    };
    const synced = await post('/api/sync', syncBody);
    record('POST /api/sync 批量补传（对话/事实/行程/求助）', synced.json.ok && synced.json.data.synced.chatMessages === 2 && synced.json.data.synced.facts === 3 && synced.json.data.synced.tripPlans === 1 && synced.json.data.synced.sosRecords === 1, JSON.stringify(synced.json.data && synced.json.data.synced));
    const replay = await (await fetch(BASE + '/api/chat/history?deviceId=' + encodeURIComponent(syncDevice))).json();
    const syncTrips = await (await fetch(BASE + '/api/trips?deviceId=' + encodeURIComponent(syncDevice))).json();
    const syncSos = await (await fetch(BASE + '/api/sos?deviceId=' + encodeURIComponent(syncDevice))).json();
    record('补传数据可回放且未重复', replay.ok && replay.data.length === 2 && syncTrips.ok && syncTrips.data.length === 1 && syncSos.ok && syncSos.data.length === 1, 'chat=' + (replay.data ? replay.data.length : 0) + ' trip=' + (syncTrips.data ? syncTrips.data.length : 0) + ' sos=' + (syncSos.data ? syncSos.data.length : 0));
    const again = await post('/api/sync', syncBody);
    record('同步幂等：同一 clientId 重放不追加对话', again.json.ok && again.json.data.synced.chatMessages === 0, 'chat += ' + (again.json.data && again.json.data.synced.chatMessages));
    const health2 = await (await fetch(BASE + '/api/health')).json();
    record('health 的 dbInfo 反映 SQLite 实际写入', health2.ok && health2.data.db === 'ok' && health2.data.dbInfo.counts.chat_messages >= 4 && health2.data.dbInfo.counts.trip_plans >= 2 && health2.data.dbInfo.counts.sos_records >= 2 && health2.data.dbInfo.counts.poi_knowledge === EXPECTED_POI_TOTAL, JSON.stringify(health2.data && health2.data.dbInfo.counts));
    const beijing = await post('/api/trip/plan', { destination: '北京', days: 3, budget: 3000, startDate: '2026-12-20', preferences: ['赏花', '登山'] });
    const bSpots = beijing.json.ok ? beijing.json.data.dayPlans.flatMap((d) => d.items).filter((x) => x.type === 'spot') : [];
    record('Gitee 337 景点接入确定性行程（北京/赏花/登山）', beijing.json.ok && beijing.json.data.cityKey === 'beijing' && bSpots.length >= 5 && bSpots.every((x) => /^E\d+$/.test(x.poiId || '') && x.tags.some((t) => t === '赏花' || t === '登山')), 'city=' + (beijing.json.data && beijing.json.data.cityKey) + ' spots=' + bSpots.map((x) => x.title).join('、'));
    const xiamenTrip = await post('/api/trip/plan', { destination: '厦门', days: 3, budget: 2500, startDate: '2026-12-21', preferences: ['温泉'] });
    const xmSpots = xiamenTrip.json.ok ? xiamenTrip.json.data.dayPlans.flatMap((d) => d.items).filter((x) => x.type === 'spot') : [];
    record('二线城市接入行程（厦门/温泉偏好）', xiamenTrip.json.ok && xiamenTrip.json.data.cityKey === 'xiamen' && xmSpots.length >= 5 && xmSpots.every((x) => /^XM-\d{3}$/.test(x.poiId || '')) && xmSpots.some((x) => x.title === '日月谷温泉主题公园'), 'city=' + (xiamenTrip.json.data && xiamenTrip.json.data.cityKey) + ' spots=' + xmSpots.map((x) => x.title).join('、'));
    const jinanTrip = await post('/api/trip/plan', { destination: '济南', days: 2, budget: 2000, startDate: '2026-12-21', preferences: [] });
    const jnFirstSpot = jinanTrip.json.ok ? jinanTrip.json.data.dayPlans[0].items.find((x) => x.type === 'spot') : null;
    const guiyangTrip = await post('/api/trip/plan', { destination: '贵阳', days: 2, budget: 2000, startDate: '2026-12-21', preferences: [] });
    const gyFirstSpot = guiyangTrip.json.ok ? guiyangTrip.json.data.dayPlans[0].items.find((x) => x.type === 'spot') : null;
    const taiyuanTrip = await post('/api/trip/plan', { destination: '太原', days: 2, budget: 2000, startDate: '2026-12-21', preferences: ['博物馆'] });
    const tySpots = taiyuanTrip.json.ok ? taiyuanTrip.json.data.dayPlans.flatMap((d) => d.items).filter((x) => x.type === 'spot') : [];
    record('其余二线城市行程命中各自 5A/4A 与专题知识（济南/贵阳/太原）', jinanTrip.json.ok && jinanTrip.json.data.cityKey === 'jinan' && jnFirstSpot && jnFirstSpot.title === '天下第一泉' && guiyangTrip.json.ok && guiyangTrip.json.data.cityKey === 'guiyang' && gyFirstSpot && gyFirstSpot.title === '青岩古镇' && taiyuanTrip.json.ok && taiyuanTrip.json.data.cityKey === 'taiyuan' && tySpots.length >= 3 && tySpots.every((x) => /^TY-\d{3}$/.test(x.poiId || '')), '济南=' + (jnFirstSpot && jnFirstSpot.title) + '；贵阳=' + (gyFirstSpot && gyFirstSpot.title) + '；太原=' + tySpots.map((x) => x.title).join('、'));

    const page = await fetch(BASE + '/');
    const html = await page.text();
    record('H5 首页可访问', page.ok && /id="view"/.test(html) && /app\.js/.test(html), 'bytes=' + html.length + ' status=' + page.status);

    const core = await fetch(BASE + '/core/itinerary.js');
    record('共享逻辑静态映射', core.ok && (await core.text()).includes('export function planTrip'), 'status=' + core.status);

    log('\n[5/5] 交付物静态检查');
    let appJson = null;
    try { appJson = JSON.parse(readFileSync(join(ROOT, 'miniprogram', 'app.json'), 'utf8')); } catch (e) { /* ignore */ }
    const pages = (appJson && appJson.pages) || [];
    const pagesOk = pages.length >= 6 && pages.every((p) => existsSync(join(ROOT, 'miniprogram', p + '.js')));
    record('小程序页面与配置齐全', pagesOk, 'pages=' + pages.length);
    record('小程序 TabBar 5 项', !!(appJson && appJson.tabBar && appJson.tabBar.list.length === 5));
    record('H5 演示文件齐全', ['web/index.html', 'web/styles.css', 'web/app.js'].every((f) => existsSync(join(ROOT, f))));

    const safetyCheck = spawnSync(NODE, ['tools/check-safety-app.mjs'], { cwd: ROOT, stdio: 'ignore' });
    record('子系统2 演示端（3 页）检查', safetyCheck.status === 0, 'exit=' + safetyCheck.status);

    const fullCheck = spawnSync(NODE, ['tools/check-full-app.mjs'], { cwd: ROOT, stdio: 'ignore' });
    record('完整版小程序（6 页）静态检查', fullCheck.status === 0, 'exit=' + fullCheck.status);

    const doc = join(ROOT, 'docs', '软件设计说明书.docx');
    record('设计说明书存在', existsSync(doc), existsSync(doc) ? Math.round(readFileSync(doc).length / 1024) + ' KB' : '未生成');

    const subDoc = join(ROOT, 'docs', '项目成员C-子系统2设计与测试.docx');
    record('子系统2设计与测试文档存在', existsSync(subDoc), existsSync(subDoc) ? Math.round(readFileSync(subDoc).length / 1024) + ' KB' : '未生成');
  } finally {
    child.kill();
    await new Promise((r) => setTimeout(r, 300));
  }

  const failed = checks.filter((c) => !c.ok);
  log('\n========================================');
  log(' 结果: ' + (checks.length - failed.length) + '/' + checks.length + ' 项通过');
  log(' 结论: ' + (failed.length === 0 ? '全部通过 ✅' : '存在失败项 ❌'));
  log('========================================\n');

  writeFileSync(join(evidenceDir, 'verify-report.txt'), lines.join('\n'), 'utf8');
  log('报告已写入 docs/evidence/verify-report.txt');
  process.exit(failed.length === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});