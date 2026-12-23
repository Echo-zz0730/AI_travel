import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CITIES_POI, matchCity } from '../share/data/pois.js';
import { planTrip, summarize } from '../share/itinerary.js';

const ALL_POI = JSON.parse(readFileSync(new URL('../share/data/offline-poi.json', import.meta.url), 'utf8'));
const POI = ALL_POI.filter((p) => p.city === '北京');
const TIER2 = ALL_POI.filter((p) => p.city !== '北京');
const THEME_COUNTS = { '博物展馆': 139, '自然山水': 94, '休闲游乐': 63, '历史古迹': 41 };
const TIER2_CITY_COUNTS = { '厦门': 20, '济南': 83, '贵阳': 47, '太原': 33 };
const PLAY_TAGS = ['博物馆', '休闲娱乐', '赏花', '踏青', '遗产古迹', '银杏', '避暑', '温泉', '滑雪', '登山', '红叶', '采摘', '漂流', '烧烤'];

function countBy(list, keyFn) {
  const out = {};
  for (const x of list) { const k = keyFn(x); out[k] = (out[k] || 0) + 1; }
  return out;
}

test('Gitee 离线知识库：337 条、四类主题、14 个游玩特色标签和最小字段契约', () => {
  assert.equal(Array.isArray(POI), true);
  assert.equal(POI.length, 337);
  assert.equal(new Set(POI.map((p) => p.entity_id)).size, 337);
  assert.equal(new Set(POI.map((p) => p.canonical_name)).size, 337);
  assert.deepEqual(countBy(POI, (p) => p.theme), THEME_COUNTS);
  assert.deepEqual([...new Set(POI.flatMap((p) => p.tags))].sort(), PLAY_TAGS.slice().sort());
  assert.equal(POI.filter((p) => p.tags.length > 0).length, 267);
  for (const p of POI) {
    assert.match(p.entity_id, /^E\d+$/);
    assert.ok(p.canonical_name.length > 0);
    assert.equal(p.city, '北京');
    assert.ok(Object.prototype.hasOwnProperty.call(THEME_COUNTS, p.theme));
    assert.ok(Array.isArray(p.tags));
    assert.ok(p.summary.length >= 30 && p.summary.length <= 320, p.canonical_name + ' summary len=' + p.summary.length);
    assert.match(p.source_url, /^https:\/\/s\.visitbeijing\.com\.cn\/attraction\/\d+$/);
    if (p.lat !== null || p.lng !== null) {
      assert.equal(typeof p.lat, 'number');
      assert.equal(typeof p.lng, 'number');
      assert.ok(p.lat >= 39.4 && p.lat <= 41.3, p.canonical_name + ' lat out of range');
      assert.ok(p.lng >= 115.4 && p.lng <= 117.7, p.canonical_name + ' lng out of range');
    }
  }
});

test('Gitee 离线知识库：故宫/天坛等实体归一正确，异常坐标已剔除，字段可溯源', () => {
  const gugong = POI.find((p) => p.canonical_name === '故宫博物院');
  assert.ok(gugong);
  assert.equal(gugong.entity_id, 'E13848');
  assert.equal(gugong.theme, '历史古迹');
  assert.deepEqual(gugong.tags, ['博物馆', '遗产古迹']);
  assert.equal(gugong.district, '东城区');
  assert.equal(gugong.level, '5A');
  assert.ok(Math.abs(gugong.lat - 39.924435) < 1e-6);
  assert.ok(Math.abs(gugong.lng - 116.403542) < 1e-6);
  assert.equal(gugong.source_url, 'https://s.visitbeijing.com.cn/attraction/117873');
  assert.ok(gugong.summary.includes('故宫博物院'));

  const temple = POI.find((p) => p.canonical_name === '天坛公园');
  assert.equal(temple.theme, '历史古迹');
  assert.ok(temple.tags.includes('赏花') && temple.tags.includes('踏青'));
  assert.equal(POI.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng)).length, 317);

  // 原始 raw_clean 中两条经度不在北京范围的记录不能进入小程序坐标字段。
  assert.equal(POI.find((p) => p.canonical_name === '北京中国紫檀博物馆').lat, null);
  assert.equal(POI.find((p) => p.canonical_name === '北京中国紫檀博物馆').lng, null);
  assert.equal(POI.find((p) => p.canonical_name === '长寿山').lat, null);
  assert.equal(POI.find((p) => p.canonical_name === '长寿山').lng, null);
});

test('行程规划：北京城市覆盖生效，337 个 POI 全部进入候选池并带主题/标签', () => {
  assert.deepEqual(Object.keys(CITIES_POI), ['hangzhou', 'chengdu', 'xian', 'beijing', 'xiamen', 'jinan', 'guiyang', 'taiyuan']);
  assert.equal(CITIES_POI.beijing.spots.length, 337);
  assert.equal(matchCity('北京').key, 'beijing');
  assert.equal(matchCity('首都').key, 'beijing');
  assert.equal(matchCity('杭州').key, 'hangzhou');
  assert.equal(matchCity('南京'), null);
  const knownNames = new Set(POI.map((p) => p.canonical_name));
  for (const spot of CITIES_POI.beijing.spots) {
    assert.ok(knownNames.has(spot.name), '非知识库景点: ' + spot.name);
    assert.ok(spot.poiId && spot.theme && spot.tags.length > 0);
    assert.ok(spot.poiId && spot.sourceUrl);
    assert.equal(spot.costKnown, false, 'Gitee 数据无票价，不应把未知票价标为免费');
  }
  const allSpots = Object.values(CITIES_POI).reduce((sum, c) => sum + c.spots.length, 0);
  assert.equal(allSpots, 538, '原 3 城 18 个 + 北京 337 个 + 新 4 城 183 个');
});

test('行程规划：北京偏好标签命中排序，结果仍确定可复现、每天 4–6 条', () => {
  const input = { destination: '北京', days: 3, budget: 3000, startDate: '2026-12-20', preferences: ['赏花', '登山'] };
  const a = planTrip(input);
  const b = planTrip(input);
  assert.equal(a.cityKey, 'beijing');
  assert.deepEqual(a.dayPlans, b.dayPlans);
  assert.equal(a.id, b.id);
  assert.ok(a.intro.includes('古都'));
  assert.ok(summarize(a).includes('北京'));
  const spots = a.dayPlans.flatMap((d) => d.items).filter((it) => it.type === 'spot');
  assert.ok(spots.length >= 5);
  assert.ok(spots.every((it) => /^E\d+$/.test(it.poiId) && it.theme));
  assert.ok(spots.every((it) => it.costKnown === false));
  assert.ok(spots.every((it) => it.tags.some((t) => ['赏花', '登山'].includes(t))), '偏好命中的点应排在每天景点前列');
  for (const day of a.dayPlans) {
    assert.ok(day.items.length >= 4 && day.items.length <= 6, '第 ' + day.day + ' 天条目数=' + day.items.length);
    assert.ok(day.items.some((x) => x.type === 'spot'));
    assert.ok(day.items.some((x) => x.type === 'food'));
    const titles = day.items.filter((x) => x.type === 'spot').map((x) => x.title);
    assert.equal(new Set(titles).size, titles.length, '同一天不应重复景点');
  }
  // 不选偏好不会误筛候选点；原来的 3 城逻辑也保持可用。
  const plain = planTrip({ destination: '北京', days: 2, budget: 2000, startDate: '2026-12-20' });
  assert.equal(plain.cityKey, 'beijing');
  assert.equal(plain.dayPlans.length, 2);
  assert.equal(planTrip({ destination: '杭州', days: 2, budget: 2000, startDate: '2026-12-20' }).cityKey, 'hangzhou');
});
