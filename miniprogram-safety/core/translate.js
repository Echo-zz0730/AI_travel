// 实时翻译（离线优先）：短语精确匹配 + 词典贪心分词
import { PHRASES, DICT, PHRASE_CATEGORIES, phrasesByCategory } from './data/phrases.js';

export { PHRASE_CATEGORIES };

var REV_PHRASES = {};
var REV_DICT = {};
(function () {
  PHRASES.forEach(function (p) { REV_PHRASES[p.en.toLowerCase().replace(/[.!?]$/, '')] = p.zh; });
  Object.keys(DICT).forEach(function (k) { REV_DICT[DICT[k].toLowerCase()] = k; });
})();

var KEYS = Object.keys(DICT).sort(function (a, b) { return b.length - a.length; });

export function detectLang(text) {
  return /[\u4e00-\u9fa5]/.test(String(text || '')) ? 'zh' : 'en';
}

export function quickPhrases(category) {
  return phrasesByCategory(category || 'all');
}

function capitalize(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function translateSentence(text) {
  var m;
  m = /^(.+?)在哪里[？?]?$/.exec(text);
  if (m) {
    var a = greedyChinese(m[1]);
    if (a.matched) return 'Where is the ' + a.text.toLowerCase() + '?';
  }
  m = /^怎么去(.+?)[？?]?$/.exec(text);
  if (m) {
    var b = greedyChinese(m[1]);
    if (b.matched) return 'How do I get to ' + b.text.toLowerCase() + '?';
  }
  m = /^(.+?)多少钱[？?]?$/.exec(text);
  if (m) {
    var c = greedyChinese(m[1]);
    if (c.matched) return 'How much is ' + c.text.toLowerCase() + '?';
  }
  m = /^请帮我(.+?)[？?]?$/.exec(text);
  if (m) {
    var d = greedyChinese(m[1]);
    if (d.matched) return 'Please help me ' + d.text.toLowerCase() + '.';
  }
  m = /^我想要?(.+?)[。？?]?$/.exec(text);
  if (m) {
    var e = greedyChinese(m[1]);
    if (e.matched) return 'I would like ' + e.text.toLowerCase() + '.';
  }
  return null;
}

function translateEnSentence(text) {
  var m = /^where is the (.+?)[?.!]?$/i.exec(text);
  if (m) {
    var a = wordByWordEnglish(m[1]);
    if (a.matched) return a.text + '在哪里';
  }
  m = /^how much is (?:the )?(.+?)[?.!]?$/i.exec(text);
  if (m) {
    var b = wordByWordEnglish(m[1]);
    if (b.matched) return b.text + '多少钱';
  }
  m = /^how do i get to (?:the )?(.+?)[?.!]?$/i.exec(text);
  if (m) {
    var c = wordByWordEnglish(m[1]);
    if (c.matched) return '怎么去' + c.text;
  }
  return null;
}

function greedyChinese(text) {
  var out = [];
  var i = 0;
  var matched = 0;
  while (i < text.length) {
    var hit = null;
    for (var k = 0; k < KEYS.length; k++) {
      var key = KEYS[k];
      if (text.substr(i, key.length) === key) { hit = key; break; }
    }
    if (hit) {
      out.push(DICT[hit]);
      matched++;
      i += hit.length;
    } else {
      i++;
    }
  }
  if (!matched) return { text: '', matched: false };
  return { text: capitalize(out.join(' ')), matched: true };
}

function wordByWordEnglish(text) {
  var words = String(text || '').toLowerCase().replace(/[^a-z'\s]/g, ' ').split(/\s+/).filter(Boolean);
  var out = [];
  var matched = 0;
  for (var i = 0; i < words.length; i++) {
    var zh = REV_DICT[words[i]];
    if (zh) { out.push(zh); matched++; }
  }
  if (!matched) return { text: '', matched: false };
  return { text: out.join(''), matched: true };
}

export function translateOffline(text, to) {
  var t = String(text == null ? '' : text).trim();
  var target = to === 'zh' ? 'zh' : 'en';
  if (!t) return { text: '', matched: false, engine: 'offline', note: '请输入要翻译的内容' };

  if (target === 'en') {
    for (var i = 0; i < PHRASES.length; i++) {
      if (PHRASES[i].zh === t) {
        return { text: PHRASES[i].en, matched: true, engine: 'offline', note: '离线短语库' };
      }
    }
    var sentence = translateSentence(t);
    if (sentence) {
      return { text: sentence, matched: true, engine: 'offline', note: '离线句式翻译' };
    }
    var g = greedyChinese(t);
    if (g.matched) {
      return { text: g.text, matched: true, engine: 'offline', note: '离线逐词翻译，适合应急沟通' };
    }
    return { text: t, matched: false, engine: 'offline', note: '离线包暂未收录，联网后可在线翻译' };
  }

  var key = t.toLowerCase().replace(/[.!?。！？]$/, '').trim();
  if (REV_PHRASES[key]) {
    return { text: REV_PHRASES[key], matched: true, engine: 'offline', note: '离线短语库' };
  }
  var ens = translateEnSentence(t);
  if (ens) {
    return { text: ens, matched: true, engine: 'offline', note: '离线句式翻译' };
  }
  var w = wordByWordEnglish(t);
  if (w.matched) {
    return { text: w.text, matched: true, engine: 'offline', note: '离线逐词翻译' };
  }
  return { text: t, matched: false, engine: 'offline', note: '离线包暂未收录，联网后可在线翻译' };
}

export function translate(text, to) {
  return translateOffline(text, to);
}

export function phraseCount() {
  return PHRASES.length;
}
