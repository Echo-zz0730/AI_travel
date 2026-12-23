// AI 对话陪伴：人格一致性 + 意图识别 + 记忆事实 + 规则回复（可被大模型替换）
import { PERSONAS, DEFAULT_PERSONA_ID, findPersona } from './data/personas.js';
import { CITY_KNOWLEDGE, GENERIC_CITY, GENERAL_TIPS } from './data/knowledge.js';
import { mergeFacts } from './memory.js';

export { PERSONAS };

var PREF_WORDS = [
  ['美食', ['美食', '好吃', '吃', '小吃', '餐厅']],
  ['拍照', ['拍照', '出片', '摄影', '机位']],
  ['人文', ['人文', '历史', '博物馆', '古迹', '文化']],
  ['自然', ['自然', '风景', '山', '海', '湖', '徒步']],
  ['亲子', ['亲子', '带娃', '孩子']],
  ['购物', ['购物', '逛街', '买']],
  ['夜生活', ['夜生活', '酒吧', '夜市', '夜景']],
  ['慢节奏', ['慢节奏', '休闲', '躺平', '轻松']],
  ['户外', ['户外', '露营', '登山', '骑行']]
];

export function getPersona(id) {
  return findPersona(id) || findPersona(DEFAULT_PERSONA_ID);
}

export function normalizePersona(input) {
  var base = findPersona((input && input.id) || DEFAULT_PERSONA_ID) || findPersona(DEFAULT_PERSONA_ID);
  var p = {};
  var keys = Object.keys(base);
  for (var i = 0; i < keys.length; i++) p[keys[i]] = base[keys[i]];
  if (input) {
    Object.keys(input).forEach(function (k) {
      if (input[k] !== undefined && input[k] !== null && input[k] !== '') p[k] = input[k];
    });
  }
  p.name = String(p.name || '小旅').slice(0, 8);
  p.tone = String(p.tone || '温柔耐心').slice(0, 8);
  p.catchphrase = String(p.catchphrase || '别急呀，我在呢').slice(0, 16);
  p.emoji = p.emoji || '✨';
  p.style = p.style || 'custom';
  p.interests = Array.isArray(p.interests) ? p.interests.filter(Boolean).slice(0, 4) : [];
  return p;
}

export function detectIntent(text) {
  var t = String(text || '').toLowerCase();
  if (!t.trim()) return 'chat';
  if (/救命|报警|求助|急救|出事|危险|110|120|119|sos/.test(t)) return 'sos';
  if (/翻译|英文|英语|怎么说|听不懂|不会说|translate/.test(t)) return 'translate';
  if (/害怕|担心|焦虑|孤独|想家|难过|紧张|不安全|心慌/.test(t)) return 'emotion';
  if (/天气|下雨|气温|冷|热|穿什么|带伞/.test(t)) return 'weather';
  if (/行程|规划|攻略|几天|玩|旅游|旅行|安排|预算|出发|去.*(玩|旅行|出差)/.test(t)) return 'plan';
  if (/吃|美食|餐厅|小吃|好吃|菜|饭/.test(t)) return 'food';
  if (/^(你好|您好|hi|hello|嗨|在吗|早上好|晚上好|哈喽)/.test(t)) return 'greeting';
  return 'chat';
}

export function extractFacts(text) {
  var t = String(text || '');
  var facts = {};
  var allCities = Object.keys(CITY_KNOWLEDGE);
  for (var i = 0; i < allCities.length; i++) {
    var c = CITY_KNOWLEDGE[allCities[i]];
    for (var j = 0; j < c.aliases.length; j++) {
      if (t.indexOf(c.aliases[j]) >= 0) {
        facts.destination = c.name;
        break;
      }
    }
    if (facts.destination) break;
  }
  var dm = /(\d{1,2})\s*天/.exec(t);
  if (dm) facts.days = Number(dm[1]);
  if (!facts.days) {
    var cn = /([一二两三四五六七八九十])\s*天/.exec(t);
    if (cn) {
      var map = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
      facts.days = map[cn[1]] || 3;
    }
  }
  var bm = /(?:预算|大概|大约|带)\s*(\d{3,6})/.exec(t) || /(\d{3,6})\s*(?:元|块|预算)/.exec(t);
  if (bm) facts.budget = Number(bm[1]);
  var cm = /(一个人|独自|自己一个|和朋友|带娃|带孩子|带父母|和爸妈|情侣|和对象)/.exec(t);
  if (cm) facts.companion = cm[1] === '一个人' || cm[1] === '独自' || cm[1] === '自己一个' ? '独自出行' : cm[1];
  var prefs = [];
  for (var k = 0; k < PREF_WORDS.length; k++) {
    var words = PREF_WORDS[k][1];
    for (var w = 0; w < words.length; w++) {
      if (t.indexOf(words[w]) >= 0) {
        prefs.push(PREF_WORDS[k][0]);
        break;
      }
    }
  }
  if (prefs.length) facts.prefs = prefs;
  return facts;
}

function cityFor(destination) {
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

function opener(p) {
  if (p.style === 'sunny') return '出发咯！';
  if (p.style === 'expert') return '据我所知，';
  return '别急呀，我在呢。';
}

function tail(p, fallback) {
  if (p.style === 'sunny') return fallback || '要不要现在就排一版行程？';
  if (p.style === 'expert') return fallback || '你先说说想怎么玩，我按经验给你排。';
  return fallback || '你想先聊哪一段？我陪你慢慢理。';
}

function cut(text, max) {
  var t = String(text || '');
  if (t.length <= max) return t;
  return t.slice(0, max - 1) + '…';
}

function replyGreeting(p) {
  return opener(p) + '我是' + p.name + '，你的' + p.tone + '旅行搭子。' +
    '这段时间我没走开，你说的每句话我都记着呢。' + tail(p);
}

function replyPlan(p, facts) {
  var dest = facts.destination;
  var days = facts.days;
  if (!dest) {
    return opener(p) + '想去哪儿？给我一个城市和大概天数，我就能把每天的节奏排出来。' +
      '你更想紧凑打卡，还是留白慢慢逛？';
  }
  var city = cityFor(dest);
  var n = days || 3;
  var first = city.spots[0] || '';
  var body = dest + ' ' + n + ' 天的话，第一天先别急着赶景点，把' + first + '走透就很好。';
  body += '第二天往' + (city.spots[2] || '老城') + '一带，第三天留给' + (city.spots[3] || '博物馆') + '和返程。';
  if (facts.budget) body += '预算 ' + facts.budget + ' 元够用，我会把住宿和餐饮分开记。';
  return cut(opener(p) + body + '要我直接生成一版可保存的行程吗？', 140);
}

function replyFood(p, facts) {
  var city = cityFor(facts.destination);
  var foods = city.food.slice(0, 3).join('、');
  return cut(opener(p) + '说到吃，' + (facts.destination || '这边') + '我会先带你去吃' + foods + '。' +
    '景区门口的店先跳过，多走两条街价格能差一半。' + tail(p, '你吃辣吗？我按口味再筛一遍。'), 140);
}

function replyWeather(p, facts) {
  return opener(p) + '山里和江边昼夜温差大，薄外套和折叠伞都带上，鞋子选防滑的。' +
    '如果当天下雨，就把户外换成本地博物馆，行程我随时能改。' + tail(p, '需要我把雨天备选也排进去吗？');
}

function replyEmotion(p, facts) {
  var safety = GENERAL_TIPS.safety[1] || '';
  return opener(p) + '一个人在外面，害怕是很正常的，不是你不够勇敢。' +
    '先把位置发给家人，再找一家人多的店坐下来喝点热的。' + safety + '你愿意跟我说说现在在哪儿吗？';
}

function replyTranslate(p) {
  return opener(p) + '翻译这件事交给我：把要说的中文打进去，我离线也能给你英文，没网也不慌。' +
    '紧急情况下还有"救命""请叫救护车"这些短句，点一下就能给对方看。' +
    tail(p, '要现在试一句吗？');
}

function replySos(p, facts) {
  return opener(p) + '如果现在就不安全，别犹豫：长按首页红色按钮 1.5 秒，5 秒内还能取消，避免误触。' +
    '触发后我会把你的位置、电量和场景整理成短信，联系人、110/120 都能一键发。' +
    '你先往人多的地方走，好吗？';
}

function replyChat(p, facts) {
  var name = p.name;
  if (facts && facts.destination) {
    return cut(opener(p) + '你说的' + facts.destination + '我一直记着。' +
      '不着急做决定，先把想去的点丢给我，我帮你排成不赶路的几天。' + tail(p), 140);
  }
  return cut(opener(p) + '我在听。' + '你把想法说乱一点也没关系，我来帮你理成一条线。' +
    '是准备出发，还是只想找个人说说话？', 140);
}

export function reply(input) {
  var p = normalizePersona(input && input.persona);
  var messages = (input && input.messages) || [];
  var facts = mergeFacts(input && input.facts, {});
  var lastUser = '';
  for (var i = messages.length - 1; i >= 0; i--) {
    if (messages[i] && messages[i].role === 'user') {
      lastUser = messages[i].text || '';
      break;
    }
  }
  facts = mergeFacts(facts, extractFacts(lastUser));
  if (input && input.knowledge && input.knowledge.destination) {
    facts.destination = facts.destination || input.knowledge.destination;
  }
  var intent = detectIntent(lastUser);
  var text;
  if (intent === 'greeting') text = replyGreeting(p);
  else if (intent === 'plan') text = replyPlan(p, facts);
  else if (intent === 'food') text = replyFood(p, facts);
  else if (intent === 'weather') text = replyWeather(p, facts);
  else if (intent === 'emotion') text = replyEmotion(p, facts);
  else if (intent === 'translate') text = replyTranslate(p);
  else if (intent === 'sos') text = replySos(p);
  else text = replyChat(p, facts);

  if (text.length < 40) text = text + tail(p);
  text = cut(text, 140);

  var tags = [];
  if (facts.destination) tags.push(facts.destination);
  if (facts.days) tags.push(facts.days + '天');
  if (facts.budget) tags.push(facts.budget + '元');
  if (facts.prefs) facts.prefs.forEach(function (x) { tags.push(x); });

  return { text: text, engine: 'rule', intent: intent, tags: tags };
}
