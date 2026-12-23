// 智能行程规划：确定性生成、预算分配、提醒与装备清单
import { hashString, mulberry32, shuffle, addDays, formatDate, clamp, money, uniq } from './util.js';
import { CITIES_POI, GENERIC_POI, matchCity } from './data/pois.js';
import { CITY_KNOWLEDGE, GENERIC_CITY, GENERAL_TIPS } from './data/knowledge.js';

export const PACE_OPTIONS = [
  { key: 'relaxed', name: '慢节奏', desc: '每天 2 个主景点，留出咖啡和发呆的时间' },
  { key: 'balanced', name: '均衡', desc: '上午下午各一个，晚上自由活动' },
  { key: 'packed', name: '紧凑', desc: '多塞一个点，适合第一次来想多看的人' }
];

var LEVEL_MULT = { '经济': 0.7, '舒适': 1, '品质': 1.5 };
var HOTEL_COST = { '经济': 150, '舒适': 380, '品质': 700 };

export function levelOf(total, days) {
  var perDay = Number(total) / Math.max(1, Number(days) || 1);
  if (perDay < 500) return '经济';
  if (perDay < 1000) return '舒适';
  return '品质';
}

export function budgetAllocation(total) {
  var t = Math.max(0, Math.round(Number(total) || 0));
  var defs = [
    { key: 'transport', name: '交通', ratio: 0.24, emoji: '🚄' },
    { key: 'hotel', name: '住宿', ratio: 0.3, emoji: '🏨' },
    { key: 'food', name: '餐饮', ratio: 0.2, emoji: '🍜' },
    { key: 'ticket', name: '门票体验', ratio: 0.16, emoji: '🎫' },
    { key: 'buffer', name: '备用金', ratio: 0.1, emoji: '🧰' }
  ];
  var acc = 0;
  var out = [];
  for (var i = 0; i < defs.length; i++) {
    var amount = i === defs.length - 1 ? t - acc : Math.round(t * defs[i].ratio);
    acc += amount;
    out.push({ key: defs[i].key, name: defs[i].name, emoji: defs[i].emoji, ratio: defs[i].ratio, amount: amount });
  }
  return out;
}

function cityKnowledge(destination) {
  var d = String(destination || '');
  var keys = Object.keys(CITY_KNOWLEDGE);
  for (var i = 0; i < keys.length; i++) {
    var c = CITY_KNOWLEDGE[keys[i]];
    for (var j = 0; j < c.aliases.length; j++) {
      if (d.indexOf(c.aliases[j]) >= 0) return c;
    }
  }
  return GENERIC_CITY;
}

function pools(city) {
  var morning = city.spots.filter(function (s) { return s.best === 'morning'; });
  var afternoon = city.spots.filter(function (s) { return s.best === 'afternoon' || s.best === 'evening'; });
  if (!morning.length) morning = city.spots.slice();
  if (!afternoon.length) afternoon = city.spots.slice();
  return { morning: morning, afternoon: afternoon };
}

// 同一批候选点中，把命中用户偏好的点排在前面；偏好相同/未选偏好时，有官方等级的 5A/4A 等优先。
// 原有 3 城没有 level 字段，仍完全保持随机洗牌后的旧顺序。
var LEVEL_WEIGHT = { '5A': 5, '4A': 4, '3A': 3, '2A': 2, '1A': 1 };
function preferByTags(list, prefs) {
  var p = prefs || [];
  return list.map(function (spot, index) {
    var tags = spot.tags || [];
    var match = 0;
    for (var i = 0; i < p.length; i++) if (tags.indexOf(p[i]) >= 0) match += 1;
    if (spot.theme && p.indexOf(spot.theme) >= 0) match += 2;
    var quality = LEVEL_WEIGHT[spot.level] || 0;
    return { spot: spot, index: index, score: match * 100 + quality };
  }).sort(function (a, b) {
    return b.score - a.score || a.index - b.index;
  }).map(function (x) { return x.spot; });
}

function spotItem(spot, time, duration, level, idx) {
  return {
    id: 'item-' + idx,
    time: time,
    type: 'spot',
    title: spot.name,
    area: spot.area,
    desc: spot.desc,
    cost: Math.round(spot.cost || 0),
    costKnown: spot.costKnown !== false,
    duration: duration || spot.duration,
    tags: spot.tags || [],
    poiId: spot.poiId || '',
    theme: spot.theme || ''
  };
}

function foodItem(food, time, level, idx, label) {
  var mult = LEVEL_MULT[level] || 1;
  return {
    id: 'item-' + idx,
    time: time,
    type: 'food',
    title: (label ? label + ' · ' : '') + food.name,
    area: food.area,
    desc: food.desc,
    cost: Math.max(8, Math.round((food.cost || 30) * mult)),
    duration: 60,
    tags: ['美食']
  };
}

function hotelItem(city, level, idx) {
  return {
    id: 'item-' + idx,
    time: '21:00',
    type: 'hotel',
    title: '入住 ' + city.hotelArea,
    area: city.name,
    desc: '提前确认次日景点预约与天气',
    cost: HOTEL_COST[level] || 380,
    duration: 0,
    tags: ['住宿']
  };
}

export function planTrip(input) {
  var o = input || {};
  var days = clamp(Math.round(Number(o.days) || 3), 1, 10);
  var destination = String(o.destination || '').trim() || '未命名目的地';
  var startDate = o.startDate || formatDate(new Date());
  var budget = clamp(Math.round(Number(o.budget) || 2000), 300, 100000);
  var prefs = Array.isArray(o.preferences) ? o.preferences.filter(Boolean).slice(0, 6) : [];
  var pace = o.pace === 'relaxed' || o.pace === 'packed' ? o.pace : 'balanced';
  var city = matchCity(destination) || GENERIC_POI;
  var knowledge = cityKnowledge(destination);
  var level = levelOf(budget, days);
  var seed = hashString([destination, days, budget, prefs.join(','), startDate, pace, level].join('|'));
  var rnd = mulberry32(seed);
  var pool = pools(city);
  var morning = preferByTags(shuffle(pool.morning, rnd), prefs);
  var afternoon = preferByTags(shuffle(pool.afternoon, rnd), prefs);
  var foods = shuffle(city.foods, rnd);
  var cheapFood = city.foods.slice().sort(function (a, b) { return (a.cost || 0) - (b.cost || 0); })[0];

  var themes = ['抵达与熟悉', '深度漫游', '城市烟火', '在地生活', '慢慢收尾', '再走一段', '留给惊喜', '雨天备选', '随意走走', '告别'];
  var dayPlans = [];

  for (var d = 1; d <= days; d++) {
    var isFirst = d === 1;
    var isLast = d === days;
    var items = [];
    var idx = 0;
    var date = addDays(startDate, d - 1);

    if (days === 1) {
      items.push({
        id: 'item-' + idx++,
        time: '09:00',
        type: 'transport',
        title: '抵达 ' + destination + '，存好行李',
        area: city.name,
        desc: '先去酒店或寄存点放下包，轻装出门',
        cost: 0,
        duration: 60,
        tags: ['交通']
      });
    } else if (isFirst) {
      items.push({
        id: 'item-' + idx++,
        time: '09:00',
        type: 'transport',
        title: '抵达 ' + destination + '，先放行李',
        area: city.name,
        desc: '别急着赶景点，先把住处和交通卡安顿好',
        cost: 0,
        duration: 60,
        tags: ['交通']
      });
    } else {
      items.push({
        id: 'item-' + idx++,
        time: '08:15',
        type: 'food',
        title: '街边早餐 · ' + (cheapFood ? cheapFood.name : '本地早餐'),
        area: city.name,
        desc: '跟着本地人排队的那家买，通常不会错',
        cost: Math.max(8, Math.round(18 * (LEVEL_MULT[level] || 1))),
        duration: 40,
        tags: ['美食']
      });
    }

    var morningSpot = morning[(d - 1) % morning.length];
    var afternoonSpot = afternoon[(d - 1) % afternoon.length];
    if (days === 1) {
      items.push(spotItem(morningSpot, '10:30', 90, level, idx++));
      items.push(foodItem(foods[1] || foods[0], '12:30', level, idx++, '午餐'));
      items.push(spotItem(afternoonSpot, '14:30', 90, level, idx++));
      items.push({
        id: 'item-' + idx++,
        time: '17:30',
        type: 'transport',
        title: '返程 / 回住处',
        area: city.name,
        desc: '留出 40 分钟机动时间',
        cost: 0,
        duration: 40,
        tags: ['交通']
      });
      dayPlans.push({ day: d, date: date, theme: '一日精华', pace: pace, items: items });
      continue;
    }

    items.push(spotItem(morningSpot, '09:30', pace === 'relaxed' ? 120 : 90, level, idx++));
    items.push(foodItem(foods[(d * 2) % foods.length], '12:00', level, idx++, '午餐'));

    if (isLast) {
      items.push({
        id: 'item-' + idx++,
        time: '14:00',
        type: 'transport',
        title: '返程',
        area: city.name,
        desc: '提前 2 小时到机场 / 40 分钟到高铁站',
        cost: 0,
        duration: 60,
        tags: ['交通']
      });
      dayPlans.push({ day: d, date: date, theme: '收尾与返程', pace: pace, items: items });
      continue;
    }

    items.push(spotItem(afternoonSpot, '14:00', 120, level, idx++));
    if (pace === 'packed' && !isFirst) {
      var extra = pool.afternoon[(d + 1) % pool.afternoon.length];
      items.push(spotItem(extra, '16:30', 60, level, idx++));
    }
    items.push(foodItem(foods[(d * 2 + 1) % foods.length], '18:30', level, idx++, '晚餐'));
    items.push(hotelItem(city, level, idx++));
    // 每天控制在 4–6 个条目：紧凑节奏多塞一个点时，省略早餐条目
    for (var gi = 0; gi < items.length; gi++) {
      if (items.length <= 6) break;
      if (items[gi].time === '08:15') {
        items.splice(gi, 1);
        gi--;
      }
    }
    var theme = themes[(d - 1) % themes.length];
    if (isFirst) theme = '抵达与熟悉';
    if (days >= 3 && d === 2) theme = '深度漫游';
    dayPlans.push({ day: d, date: date, theme: theme, pace: pace, items: items });
  }

  var estimatedCost = 0;
  dayPlans.forEach(function (dp) {
    dp.items.forEach(function (it) { estimatedCost += it.cost || 0; });
  });

  var itinerary = {
    id: 'trip-' + seed.toString(36),
    destination: destination,
    cityKey: city.key || 'generic',
    days: days,
    startDate: startDate,
    endDate: addDays(startDate, days - 1),
    budget: budget,
    level: level,
    preferences: prefs,
    pace: pace,
    seed: seed,
    intro: knowledge.intro,
    dayPlans: dayPlans,
    budgetPlan: {
      total: budget,
      perDay: Math.round(budget / days),
      level: level,
      items: budgetAllocation(budget),
      estimatedCost: estimatedCost,
      balance: budget - estimatedCost
    },
    reminders: buildReminders({ destination: destination, days: days, startDate: startDate, prefs: prefs }),
    packing: buildPacking({ destination: destination, days: days, prefs: prefs }),
    createdAt: new Date().toISOString()
  };
  itinerary.summary = summarize(itinerary);
  return itinerary;
}

export function buildReminders(input) {
  var o = input || {};
  var city = cityKnowledge(o.destination);
  var list = [
    {
      id: 'r-doc',
      type: 'document',
      trigger: '出发前 1 天 20:00',
      title: '证件与预约再核对一遍',
      detail: GENERAL_TIPS.document[0] + '；' + GENERAL_TIPS.booking[0]
    },
    {
      id: 'r-weather',
      type: 'weather',
      trigger: '每天 07:30',
      title: '看天气决定穿什么',
      detail: GENERAL_TIPS.weather[0] + '；' + GENERAL_TIPS.weather[1]
    },
    {
      id: 'r-culture',
      type: 'culture',
      trigger: '进入景区前',
      title: '当地禁忌',
      detail: (city.culture && city.culture[0]) || GENERAL_TIPS.culture[0]
    },
    {
      id: 'r-safety',
      type: 'safety',
      trigger: '每天 21:00',
      title: '夜间安全打卡',
      detail: (city.safety && city.safety[0]) || GENERAL_TIPS.safety[0]
    },
    {
      id: 'r-booking',
      type: 'booking',
      trigger: '出发前 3 天',
      title: '热门点位提前预约',
      detail: GENERAL_TIPS.booking[1]
    },
    {
      id: 'r-contact',
      type: 'contact',
      trigger: '出发前',
      title: '紧急联系人设为快捷拨号',
      detail: GENERAL_TIPS.safety[1]
    }
  ];
  return list;
}

export function buildPacking(input) {
  var o = input || {};
  var list = GENERAL_TIPS.gear.slice();
  var weather = o.weather || {};
  var cond = String(weather.condition || '');
  var temp = Number(weather.temp);
  if (/雨|雪|雷/.test(cond)) list.push('轻便雨衣（比伞抗风）');
  if (!isNaN(temp) && temp <= 12) list.push('保暖内搭 + 围巾');
  if (!isNaN(temp) && temp >= 30) list.push('防晒霜、电解质冲剂');
  if (Number(o.days) >= 4) list.push('分装收纳袋（按天分衣物）');
  if ((o.prefs || []).indexOf('拍照') >= 0) list.push('备用电池 / 存储卡');
  if ((o.prefs || []).indexOf('户外') >= 0) list.push('防滑徒步鞋');
  if ((o.prefs || []).indexOf('亲子') >= 0) list.push('儿童常用药与湿巾');
  return uniq(list).slice(0, 12);
}

export function summarize(itinerary) {
  var it = itinerary || {};
  return it.destination + ' · ' + it.days + ' 天 · ' + it.level + ' · 预算 ' + money(it.budget);
}

export function dayCost(dayPlan) {
  return (dayPlan.items || []).reduce(function (sum, it) { return sum + (it.cost || 0); }, 0);
}
