// 二线城市官方知识库（厦门/济南/贵阳/太原）的数据契约与行程集成测试。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CITIES_POI, matchCity } from '../share/data/pois.js';
import { planTrip } from '../share/itinerary.js';

const ALL_POI = JSON.parse(readFileSync(new URL('../share/data/offline-poi.json', import.meta.url), 'utf8'));
const TIER2 = ALL_POI.filter((p) => p.city !== '北京');
const TIER2_CITY_COUNTS = { '厦门': 20, '济南': 83, '贵阳': 47, '太原': 33 };
const VALID_THEMES = ['博物展馆', '自然山水', '历史古迹', '休闲游乐'];

function countBy(list, keyFn) {
  const out = {};
  for (const x of list) { const k = keyFn(x); out[k] = (out[k] || 0) + 1; }
  return out;
}

test('多城市融合：官方数据覆盖厦门/济南/贵阳/太原 183 条，总计 520 条且均有来源', () => {
  assert.equal(ALL_POI.length, 520);
  assert.deepEqual(countBy(ALL_POI, (p) => p.city), { '北京': 337, '厦门': 20, '济南': 83, '贵阳': 47, '太原': 33 });
  assert.equal(new Set(ALL_POI.map((p) => p.entity_id)).size, 520);
  assert.deepEqual(countBy(TIER2, (p) => p.city), TIER2_CITY_COUNTS);
  const domain = {
    '厦门': /^(https?:\/\/wlj\.xm\.gov\.cn)\//,
    '济南': /^https:\/\/(www\.jinan\.gov\.cn|jnly\.jinan\.gov\.cn)\//,
    '贵阳': /^https:\/\/wlj\.guiyang\.gov\.cn\//,
    '太原': /^https:\/\/www\.taiyuan\.gov\.cn\//
  };
  for (const p of TIER2) {
    assert.match(p.entity_id, /^(XM|JN|GY|TY)-\d{3}$/, p.entity_id);
    assert.ok(p.canonical_name.length > 0);
    assert.ok(VALID_THEMES.includes(p.theme), p.entity_id + ' ' + p.theme);
    assert.ok(Array.isArray(p.tags) && p.tags.length > 0, p.entity_id + ' 无标签');
    assert.ok(p.summary.length >= 20 && p.summary.length <= 320, p.entity_id + ' summary len=' + p.summary.length);
    assert.ok(domain[p.city].test(p.source_url), p.entity_id + ' 来源非官方域名: ' + p.source_url);
    assert.equal(p.source_type && p.source_type.startsWith('official_'), true);
    assert.equal(p.dataset, 'tier2-official-2026-12');
    assert.equal(p.official_name.length > 0, true);
    assert.ok(p.summary_source);
    assert.ok(p.source_name && p.source_name.length > 0);
    // 多城市数据暂无可信公开坐标来源，不使用猜测坐标；以后补充时须成对且落在合理范围。
    assert.equal(p.lat === null, p.lng === null);
    if (Number.isFinite(p.lat)) { assert.ok(p.lat > 18 && p.lat < 54); assert.ok(p.lng > 73 && p.lng < 135); }
  }
  assert.equal(TIER2.filter((p) => p.lat !== null).length, 0);
  assert.ok(TIER2.filter((p) => p.level).length >= 150);
  assert.ok(TIER2.filter((p) => p.phone).length >= 140);
  assert.ok(TIER2.filter((p) => p.address).length >= 60);
  assert.ok(TIER2.filter((p) => p.district).length >= 160);
  assert.equal(TIER2.filter((p) => p.city === '厦门' && p.summary_source === 'official_detail_page').length, 18);
  assert.ok(TIER2.find((p) => p.entity_id === 'XM-001').tags.includes('世界遗产'));
  assert.ok(TIER2.find((p) => p.canonical_name === '天下第一泉').tags.includes('泉水'));
  assert.equal(TIER2.find((p) => p.entity_id === 'GY-010').canonical_name, '青岩古镇');
  assert.equal(TIER2.find((p) => p.entity_id === 'TY-016').canonical_name, '太原动物园');
});

test('多城市行程：四城全部识别，景点来自各自知识库，确定性与偏好排序仍生效', () => {
  const expect = { '厦门': ['xiamen', 20, 'XM'], '济南': ['jinan', 83, 'JN'], '贵阳': ['guiyang', 47, 'GY'], '太原': ['taiyuan', 33, 'TY'] };
  const known = new Set(TIER2.map((p) => p.canonical_name));
  for (const city of Object.keys(expect)) {
    const [key, count, prefix] = expect[city];
    assert.equal(matchCity(city).key, key);
    assert.equal(CITIES_POI[key].spots.length, count);
    assert.equal(CITIES_POI[key].foods.length >= 4, true);
    for (const s of CITIES_POI[key].spots) {
      assert.ok(known.has(s.name), city + ': ' + s.name);
      assert.match(s.poiId, new RegExp('^' + prefix + '-\\d{3}$'));
      assert.ok(s.theme && s.tags.length > 0 && s.sourceUrl);
      assert.equal(s.costKnown, false, city + ' 不应编造票价');
      assert.equal(s.cost, 0);
    }
    const t = planTrip({ destination: city, days: 3, budget: 2500, startDate: '2026-12-21', preferences: [] });
    assert.equal(t.cityKey, key, city + ' 应命中专属城市覆盖');
    assert.equal(t.dayPlans.length, 3);
    assert.ok(t.intro.includes(city) || t.intro.includes('晋阳'), city + ' 应使用城市攻略简介');
    const spots = t.dayPlans.flatMap((d) => d.items).filter((x) => x.type === 'spot');
    assert.ok(spots.length >= 5);
    assert.ok(spots.every((x) => x.poiId && x.theme && x.costKnown === false));
    for (const d of t.dayPlans) {
      assert.ok(d.items.length >= 4 && d.items.length <= 6);
      assert.ok(d.items.some((x) => x.type === 'spot'));
      assert.ok(d.items.some((x) => x.type === 'food'));
    }
  }
  // 没有官方 level 因子的原有 3 城仍正常。
  assert.equal(planTrip({ destination: '杭州', days: 2, budget: 2000, startDate: '2026-12-20' }).cityKey, 'hangzhou');
  // 官方等级作为同分排序：济南 5A 天下第一泉应排在第一个上午景点；贵阳 5A 青岩古镇同理。
  const jn = planTrip({ destination: '济南', days: 2, budget: 2000, startDate: '2026-12-21' });
  assert.equal(jn.dayPlans[0].items.find((x) => x.type === 'spot').title, '天下第一泉');
  const gy = planTrip({ destination: '贵阳', days: 2, budget: 2000, startDate: '2026-12-21' });
  assert.equal(gy.dayPlans[0].items.find((x) => x.type === 'spot').title, '青岩古镇');
  // 用户偏好仍优先于等级：厦门“温泉”命中休闲温泉点。
  const xm = planTrip({ destination: '厦门', days: 3, budget: 2500, startDate: '2026-12-21', preferences: ['温泉'] });
  const xmSpots = xm.dayPlans.flatMap((d) => d.items).filter((x) => x.type === 'spot');
  assert.ok(xmSpots.some((x) => x.title === '日月谷温泉主题公园'));
});
