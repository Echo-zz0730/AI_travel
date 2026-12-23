#!/usr/bin/env node
// 将官方公开来源的原始页面/表格快照整理成统一的多城市离线 POI 记录。
// 本脚本只读取 data/tier2/raw 里的快照；不联网，不修改原网页。
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = join(ROOT, 'data', 'tier2', 'raw');
const OUT = join(ROOT, 'data', 'tier2', 'official-poi.json');
const SUMMARY_MAX = 320;

const ALLOWED_THEMES = ['博物展馆', '自然山水', '历史古迹', '休闲游乐'];
const XIAMEN_LIST_URL = 'http://wlj.xm.gov.cn/bmyw/lytj/ajml/202508/t20250826_2952259.htm';
const JINAN_LIST_URL = 'https://www.jinan.gov.cn/col/col118356/art/2026/art_617e080e4dac4060bf30d8fdd4250475.html';
const GUIYANG_LIST_URL = 'https://wlj.guiyang.gov.cn/wlfw/whxxcsmdml/202608/t20260805_90703239.html';
const GUIYANG_XLSX_URL = 'https://wlj.guiyang.gov.cn/wlfw/whxxcsmdml/202608/P020260805617640033650.xlsx';
const TAIYUAN_URL = 'https://www.taiyuan.gov.cn/jq.html';
const JINAN_DETAIL_URL = 'https://jnly.jinan.gov.cn/col38755/art/2023/art_38755_4761649.html';

function read(file) { return readFileSync(file, 'utf8'); }

function decodeEntities(s) {
  return String(s || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(Number(n)); } catch (e) { return ' '; } })
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => { try { return String.fromCodePoint(parseInt(n, 16)); } catch (e) { return ' '; } });
}

function htmlText(html, sep = ' ') {
  let s = String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, sep);
  s = decodeEntities(s).replace(/\r/g, '');
  s = s.replace(/[ \t\f\v\u3000]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n').trim();
  return s;
}

function compact(value) { return String(value || '').replace(/\s+/g, '').trim(); }

function oneLine(value) {
  return decodeEntities(String(value || '')).replace(/[\u3000\s]+/g, ' ').replace(/\s*([，,。；;：:！？])/g, '$1').trim();
}

function truncateText(value, max = SUMMARY_MAX) {
  const s = oneLine(value);
  if (s.length <= max) return s;
  const slice = s.slice(0, max - 1);
  let cut = -1;
  for (const p of ['。', '！', '？', '；']) cut = Math.max(cut, slice.lastIndexOf(p));
  if (cut >= Math.floor(max * 0.5)) return slice.slice(0, cut + 1);
  return slice.replace(/[，,、\s]+$/, '') + '…';
}

function normalizeLevel(value) {
  const v = compact(value).toUpperCase();
  const map = { AAAAA: '5A', AAAA: '4A', AAA: '3A', AA: '2A', A: '1A' };
  if (map[v]) return map[v];
  const m = /^([1-5])A$/.exec(v);
  return m ? m[1] + 'A' : '';
}

function levelLabel(level) { return level ? '国家' + level + '级旅游景区' : '官方推荐的旅游景点'; }

function normalizedWord(s) { return String(s || '').replace(/[\s·•，,。、“”"'（）()【】\[\]《》<>]/g, ''); }

function makeBase(city, id, name, extra) {
  return Object.assign({
    entity_id: id,
    canonical_name: name,
    city,
    theme: '',
    tags: [],
    summary: '',
    lat: null,
    lng: null,
    source_url: '',
    district: '',
    level: '',
    address: '',
    phone: '',
    source_name: '',
    source_type: 'official_tourism',
    data_as_of: '2026-12',
    dataset: 'tier2-official-2026-12'
  }, extra || {});
}

// ——— 厦门：官方 A 级名录 + 18 篇官方景点简介 ———
const XIAMEN_DETAILS = {
  '大嶝小镇·台湾免税公园': [2952261, '202508/t20250826_2952261.htm'],
  '鼓浪屿风景区': [2952262, '202508/t20250826_2952262.htm'],
  '胡里山炮台': [2952263, '202508/t20250826_2952263.htm'],
  '古龙酱文化园': [2952264, '202508/t20250826_2952264.htm'],
  '诚毅科技探索中心': [2952265, '202508/t20250826_2952265.htm'],
  '惠和石文化园': [2952266, '202508/t20250826_2952266.htm'],
  '北辰山旅游景区': [2952268, '202508/t20250826_2952268.htm'],
  '厦门老院子景区': [2952269, '202508/t20250826_2952269.htm'],
  '双龙潭生态运动景区': [2952270, '202508/t20250826_2952270.htm'],
  '厦门方特旅游区': [2952272, '202508/t20250826_2952272.htm'],
  '厦门奥林匹克博物馆': [2952273, '202508/t20250826_2952273.htm'],
  '凌云玉石博物馆': [2952274, '202508/t20250826_2952274.htm'],
  '日月谷温泉主题公园': [2952275, '202508/t20250826_2952275.htm'],
  '灵玲国际马戏城': [2952276, '202508/t20250826_2952276.htm'],
  '天竺山森林公园': [2952277, '202508/t20250826_2952277.htm'],
  '集美鳌园': [2952278, '202508/t20250826_2952278.htm'],
  '英雄三岛战地观光园': [2964922, '202511/t20251106_2964922.htm'],
  '同安影视城': [2964925, '202511/t20251106_2964925.htm']
};

function xiamenDetail(id) { return join(RAW, 'xiamen-detail-' + id + '.html'); }

function readXiamenDetails() {
  const out = {};
  for (const [name, info] of Object.entries(XIAMEN_DETAILS)) {
    const id = Array.isArray(info) ? info[0] : info;
    const rel = Array.isArray(info) ? info[1] : '';
    const file = xiamenDetail(id);
    if (!existsSync(file)) continue;
    const html = read(file);
    let seg = html.slice(html.indexOf('TRS_Editor'));
    const stop = seg.indexOf('扫一扫在手机上');
    if (stop > 0) seg = seg.slice(0, stop);
    const ps = [...seg.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => htmlText(m[1]).replace(/\n/g, ' ').trim()).filter(Boolean);
    const lines = (ps.length ? ps : htmlText(seg).split('\n')).map((x) => x.replace(/^[\s\u3000]+|[\s\u3000]+$/g, '')).filter(Boolean);
    const body = lines.filter((x) => !/^(地址|咨询电话|联系电话|公交|交通)[：:]/.test(x));
    let address = '';
    let phone = '';
    for (const line of lines) {
      const am = /^地址[：:]\s*(.*)$/.exec(line); if (am) address = am[1].trim();
      const pm = /^(?:咨询电话|联系电话)[：:]\s*(.*)$/.exec(line); if (pm) phone = pm[1].trim();
    }
    out[name] = { summary: truncateText(body.join(' ')), address, phone, url: 'http://wlj.xm.gov.cn/bmyw/lytj/ajml/' + rel };
  }
  return out;
}

function buildXiamen() {
  const html = read(join(RAW, 'xiamen-list.html'));
  const trs = [...html.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((m) => m[0]);
  const rows = trs.map((tr) => [...tr.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((x) => htmlText(x[1]).replace(/\n/g, ' ').trim()));
  const details = readXiamenDetails();
  const out = [];
  let seq = 0;
  for (const r of rows) {
    if (r.length < 5 || !/^\d+$/.test(compact(r[0])) || !/^[1-5]A$/.test(compact(r[2]))) continue;
    seq += 1;
    const name = compact(r[1]);
    const level = compact(r[2]);
    const address = compact(r[3]);
    const phone = compact(r[4]);
    const d = details[name];
    const districtMatch = /^(思明区|湖里区|集美区|海沧区|同安区|翔安区)/.exec(address);
    const district = districtMatch ? districtMatch[1] : (/鼓浪屿/.test(address) ? '思明区' : '');
    const fallback = name + '是厦门市文化和旅游局公布的' + level + '级旅游景区，位于' + address + '，咨询电话：' + phone + '。开放时间、预约方式与票价以景区官方公告为准。';
    const rec = makeBase('厦门', 'XM-' + String(seq).padStart(3, '0'), name, {
      level, district, address, phone,
      summary: d && d.summary ? truncateText(d.summary) : truncateText(fallback),
      source_url: d && d.url ? d.url : XIAMEN_LIST_URL,
      source_name: '厦门市文化和旅游局',
      data_as_of: '2025-11-04',
      source_record_id: 'xiamen-official-' + seq,
      official_name: name
    });
    if (d && d.summary) rec.summary_source = 'official_detail_page';
    else rec.summary_source = 'official_list_summary';
    out.push(rec);
  }
  if (out.length !== 20) throw new Error('厦门官方名录解析数量异常: ' + out.length);
  return out;
}

// ——— 济南：市文旅局 A 级景区名录（全部 83 条）———
function buildJinan() {
  const html = read(join(RAW, 'jinan-list.html'));
  const trs = [...html.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((m) => m[0]);
  const rows = trs.map((tr) => [...tr.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((x) => htmlText(x[1]).replace(/\n/g, ' ').trim()));
  const canonicalRename = {
    '野生动物世界': '济南野生动物世界',
    '植物园': '济南植物园',
    '园博园': '济南国际园博园',
    '香山景区': '济南香山景区',
    '安莉芳': '安莉芳（济南）工业旅游园'
  };
  const detailSummary = '天下第一泉风景区位于济南市市中心，由护城河、大明湖、趵突泉、黑虎泉、五龙潭、趵突泉公园、环城公园、五龙潭公园和大明湖风景名胜区等组成，总面积3.1平方公里，是国家5A级旅游景区、国家重点公园。以趵突泉为代表的济南泉水2009年被列入世界自然和文化双遗产预备名录。';
  const out = [];
  let seq = 0;
  for (const r of rows) {
    if (r.length < 4 || !/^(AAAAA|AAAA|AAA|AA|A)$/.test(compact(r[1]))) continue;
    seq += 1;
    const rawName = compact(r[0]);
    const name = canonicalRename[rawName] || rawName;
    const level = normalizeLevel(compact(r[1]));
    const district = r[2];
    const phone = r[3];
    const isTop = rawName === '天下第一泉';
    const summary = isTop ? detailSummary : ('济南市文化和旅游局公布的' + level + '级旅游景区，位于济南市' + district + '，官方咨询电话：' + (phone || '见官方名录') + '。开放时间、预约方式和门票以景区最新公告为准。');
    const rec = makeBase('济南', 'JN-' + String(seq).padStart(3, '0'), name, {
      level, district, address: '', phone,
      summary: truncateText(summary),
      source_url: isTop ? JINAN_DETAIL_URL : JINAN_LIST_URL,
      source_name: '济南市文化和旅游局',
      data_as_of: '2026-02-24',
      source_record_id: 'jinan-official-' + seq,
      official_name: rawName
    });
    rec.summary_source = isTop ? 'official_scenic_intro' : 'official_list_summary';
    out.push(rec);
  }
  if (out.length !== 83) throw new Error('济南官方名录解析数量异常: ' + out.length);
  return out;
}

// ——— 贵阳：市文旅局官方 XLSX 的 47 条景区（含简介、等级、地址、电话）———
const GUIYANG_DISTRICTS = { '云岩': '云岩区', '南明': '南明区', '白云': '白云区', '花溪': '花溪区', '观山湖': '观山湖区', '乌当': '乌当区', '清镇': '清镇市', '清镇市': '清镇市', '修文': '修文县', '息烽': '息烽县', '开阳': '开阳县', '双龙': '双龙航空港经济区', '贵安': '贵安新区' };
const GUIYANG_NAME_OVERRIDE = {
  9: '蓬莱仙界·白云休闲农业旅游景区', 11: '花溪湿地公园（孔学堂）', 20: '贵阳汽车乐园', 21: '天籁九州文化旅游景区', 36: '修文野生动物园', 38: '息烽集中营革命历史纪念馆', 44: '多彩贵州“风景眼”文化创意园', 45: '多彩贵州城', 47: '云漫湖休闲旅游景区'
};
const TAIYUAN_RENAME = { '动物园': '太原动物园', '森林公园': '太原森林公园' };
function guiyangName(seq, officialName) {
  if (GUIYANG_NAME_OVERRIDE[seq]) return GUIYANG_NAME_OVERRIDE[seq];
  let n = officialName.replace(/^贵阳市/, '');
  n = n.replace(/^(云岩区?|南明区?|白云区?|花溪区?|观山湖区?|乌当区?|清镇市?|修文县?|息烽县?|开阳县?)/, '');
  n = n.replace(/(旅游景区|旅游区|景区)$/, '');
  return n.trim() || officialName;
}
function buildGuiyang() {
  const rows = JSON.parse(read(join(ROOT, 'data', 'tier2', 'guiyang-official-rows.json')));
  const out = rows.map((r) => {
    const seq = Number(r.official_seq);
    const name = guiyangName(seq, r.official_name);
    const rec = makeBase('贵阳', 'GY-' + String(seq).padStart(3, '0'), name, {
      level: normalizeLevel(r.level_raw), district: GUIYANG_DISTRICTS[r.district_raw] || r.district_raw,
      address: r.address, phone: r.phone || r.office_phone || '',
      summary: truncateText(r.summary_raw),
      source_url: GUIYANG_LIST_URL,
      source_name: '贵阳市文化和旅游局（贵阳市广播电视局、贵阳市文物局）',
      source_type: 'official_government',
      data_as_of: '2026-07',
      source_record_id: 'guiyang-official-' + seq,
      official_name: r.official_name,
      source_file_url: GUIYANG_XLSX_URL,
      manager: r.manager
    });
    rec.summary_source = 'official_list_intro';
    return rec;
  });
  if (out.length !== 47) throw new Error('贵阳官方 XLSX 解析数量异常: ' + out.length);
  return out;
}

// ——— 太原：市政府「景区荟萃」33 个景区详情页 ———
const TAIYUAN_DISTRICT_HINTS = ['小店区', '迎泽区', '杏花岭区', '尖草坪区', '万柏林区', '晋源区', '清徐县', '阳曲县', '娄烦县', '古交市'];
function taiyuanSummary(html) {
  const start = html.indexOf('<div class="jianjie">');
  if (start < 0) return '';
  const tail = html.slice(start + '<div class="jianjie">'.length);
  const end = tail.indexOf('</div>');
  let s = htmlText(end >= 0 ? tail.slice(0, end) : tail).replace(/\n+/g, ' ').trim();
  // 个别页面正文末尾粘着“查看更多/图集名字”等列表文本，截到“查看更多”之前。
  s = s.replace(/\s*查看更多[\s\S]*$/, '').trim();
  return s;
}
function detectTaiyuanDistrict(summary) {
  for (const d of TAIYUAN_DISTRICT_HINTS) if (summary.includes(d)) return d;
  return '';
}
function detectLevel(summary) {
  const m = /(AAAAA|AAAA|AAA|AA|[1-5]A)\s*级(?:旅游景区|景区|旅游区|风景区)?/.exec(summary);
  return m ? normalizeLevel(m[1]) : '';
}
function buildTaiyuan() {
  const manifest = JSON.parse(read(join(RAW, 'taiyuan-manifest.json')));
  const out = manifest.map((it) => {
    const html = read(join(RAW, 'ty-' + it.slug + '.html'));
    const raw = taiyuanSummary(html);
    if (!raw) throw new Error('太原详情页无法提取简介: ' + it.slug);
    const name = TAIYUAN_RENAME[it.section] || it.section;
    const rec = makeBase('太原', 'TY-' + String(it.idx + 1).padStart(3, '0'), name, {
      level: detectLevel(raw), district: detectTaiyuanDistrict(raw),
      summary: truncateText(raw), source_url: it.url,
      source_name: '太原市人民政府门户网站·景区荟萃',
      source_type: 'official_government',
      data_as_of: '2026-12',
      source_record_id: 'taiyuan-official-' + (it.idx + 1),
      official_name: name
    });
    rec.summary_source = 'official_detail_page';
    return rec;
  });
  if (out.length !== 33) throw new Error('太原官方景区数量异常: ' + out.length);
  return out;
}

// ——— 主题/标签：规则 + 少量人工校订（用于和北京相同的四主题/偏好标签体系）———
const THEME_OVERRIDES = {
  '厦门': {
    '鼓浪屿风景区': '历史古迹', '胡里山炮台': '历史古迹', '集美鳌园': '历史古迹', '英雄三岛战地观光园': '历史古迹',
    '惠和石文化园': '博物展馆', '古龙酱文化园': '博物展馆', '诚毅科技探索中心': '博物展馆', '厦门奥林匹克博物馆': '博物展馆', '凌云玉石博物馆': '博物展馆',
    '日月谷温泉主题公园': '休闲游乐', '厦门方特旅游区': '休闲游乐', '灵玲国际马戏城': '休闲游乐', '厦门老院子景区': '休闲游乐', '同安影视城': '休闲游乐', '大嶝小镇·台湾免税公园': '休闲游乐',
    '厦门园林植物园': '自然山水', '厦门园林博览苑': '自然山水', '天竺山森林公园': '自然山水', '北辰山旅游景区': '自然山水', '双龙潭生态运动景区': '自然山水'
  },
  '太原': { '雁丘园': '历史古迹', '城郊森林公园': '自然山水', '万亩生态园': '自然山水', '汾河公园': '自然山水', '太原植物园': '自然山水', '森林公园': '自然山水', '晋阳湖公园': '自然山水' },
  '济南': { '朱家峪': '历史古迹', '九顶塔': '历史古迹', '灵岩寺': '历史古迹', '齐长城大峰山旅游区': '历史古迹', '济南老商埠': '历史古迹', '中共山东省工委旧址党性教育基地': '历史古迹', '山东巧夺天工红木博物馆': '博物展馆', '莱芜战役纪念馆': '博物展馆', '青岛啤酒济南梦工厂': '博物展馆', '百脉泉酒文化旅游区': '休闲游乐', '宏济堂中医药文化旅游景区': '休闲游乐', '泉城茶博园': '休闲游乐', '济南1953·茶文化创意产业园': '休闲游乐', '安莉芳（济南）工业旅游园': '休闲游乐', '济南国际园博园': '休闲游乐', '山东旅游职业学院': '博物展馆', '房干生态景区': '自然山水' },
  '贵阳': { '河滨公园': '休闲游乐', '花果园': '休闲游乐', '泉湖公园': '自然山水', '贵阳药用植物园': '自然山水', '花溪湿地公园（孔学堂）': '自然山水', '蓬莱仙界·白云休闲农业旅游景区': '休闲游乐', '多彩贵州城': '休闲游乐', '天籁九州文化旅游景区': '休闲游乐', '时光贵州': '休闲游乐', '乡愁贵州': '休闲游乐', '四季贵州': '休闲游乐', '万象温泉': '休闲游乐', '乐湾国际温泉': '休闲游乐', '贵御温泉': '休闲游乐', '保利国际温泉': '休闲游乐', '黔贵六广温泉': '休闲游乐', '南山天沐温泉度假区': '休闲游乐', '白马峪': '休闲游乐', '高坡扰绕': '自然山水', '龙井村': '休闲游乐', '山王庙村': '休闲游乐', '云漫湖休闲旅游景区': '休闲游乐' }
};
function theme_has_no_museum(n) { return !/博物馆|博物院|纪念馆|美术馆/.test(n); }
function inferTheme(rec) {
  const manual = THEME_OVERRIDES[rec.city] && THEME_OVERRIDES[rec.city][rec.canonical_name];
  if (manual) return manual;
  const n = rec.canonical_name;
  const s = rec.summary_source === 'official_list_summary' ? '' : rec.summary;
  if (/博物馆|博物院|纪念馆|美术馆|科技探索中心|展览馆|博览馆|地质博物馆/.test(n)) return '博物展馆';
  if (/古镇|古城|古村|古街|旧址|故居|旧居|遗址|寺|祠|庙|塔|陵|书院|楼$|阁$|关帝|城门|城墙|古建筑/.test(n)) return '历史古迹';
  if (/温泉/.test(n) || (theme_has_no_museum(n) && /温泉/.test(s))) return '休闲游乐';
  if (/森林公园|湿地公园|植物园|生态园|生态景区|生态运动|地质公园|风景名胜区|大峡谷|峡谷|天坑|瀑布|河|湖|江|溪|潭|海岛|岛|山|峰|谷|洞|泉/.test(n)) return '自然山水';
  if (/主题乐园|游乐园|乐园|马戏|影视城|文旅城|方特|欢乐岛|海洋馆|动物园|野生动物|农场|农庄|庄园|牧场|小镇|田园|花海|香草园|玫瑰|鲜花|采摘|旅游度假区|度假区|文创园|艺术村|文化创意园|梦工厂|工业旅游|康旅/.test(n)) return '休闲游乐';
  if (/公园/.test(n)) return '休闲游乐';
  if (s && /古镇|古村|古城|旧址|故居|遗址|古建/.test(s)) return '历史古迹';
  if (s && /森林公园|湿地|峡谷|瀑布|溶洞|海拔/.test(s)) return '自然山水';
  if (s && /博物馆|纪念馆|展览馆/.test(s)) return '博物展馆';
  return '休闲游乐';
}
const TAG_BOOST = {
  '鼓浪屿风景区': ['世界遗产', '万国建筑', '拍照', '海岛'],
  '厦门园林植物园': ['拍照', '植物', '雨林'],
  '厦门园林博览苑': ['拍照', '园林'],
  '厦门方特旅游区': ['主题乐园', '度假'],
  '胡里山炮台': ['海防', '拍照'],
  '集美鳌园': ['嘉庚建筑', '红色旅游'],
  '惠和石文化园': ['石雕', '非遗'],
  '厦门奥林匹克博物馆': ['体育', '奥运'],
  '古龙酱文化园': ['古法酿造', '美食'],
  '英雄三岛战地观光园': ['军事', '红色旅游'],
  '天下第一泉': ['泉水', '人文', '历史', '拍照', '赏花'],
  '红叶谷': ['赏花', '秋景'],
  '九如山': ['瀑布', '森林'],
  '千佛山风景区': ['人文', '历史', '佛像'],
  '灵岩寺': ['古建筑', '佛教'],
  '济南融创文旅城': ['主题乐园', '滑雪'],
  '青岛啤酒济南梦工厂': ['工业旅游', '博物馆'],
  '青岩古镇': ['世界遗产', '古镇', '拍照'],
  '甲秀楼': ['古建筑', '城市地标'],
  '黔灵山公园': ['猴子', '公园'],
  '贵州省地质博物馆': ['地质', '矿物'],
  '花溪湿地公园（孔学堂）': ['湿地', '国学', '拍照'],
  '天河潭': ['溶洞', '瀑布', '峡谷'],
  '南江大峡谷': ['峡谷', '漂流', '徒步'],
  '猴耳天坑': ['天坑', '极限运动', '山地'],
  '晋祠博物馆': ['古建', '古树', '历史'],
  '太山博物馆': ['古建', '红叶', '唐碑'],
  '崛围山博物馆': ['红叶', '登山'],
  '双塔博物馆': ['古建筑', '双塔'],
  '天龙山石窟博物馆': ['石窟', '登山'],
  '太原植物园': ['植物', '赏花', '网红电梯'],
  '太原动物园': ['动物', '亲子'],
  '太原森林公园': ['森林', '遛娃'],
  '迎泽大桥': ['城市地标', '拍照', '夜景']
};
function deriveTags(rec) {
  const t = new Set();
  const n = rec.canonical_name;
  const s = rec.summary || '';
  const a = n + ' ' + s;
  const theme = rec.theme;
  if (theme === '博物展馆') { t.add('博物馆'); t.add('人文'); t.add('研学'); }
  if (theme === '历史古迹') { t.add('人文'); t.add('历史'); }
  if (theme === '自然山水') { t.add('自然'); t.add('踏青'); }
  if (theme === '休闲游乐') t.add('休闲娱乐');
  if (/寺|祠|庙|宫|古建|古镇|古村|古城|古街|遗址|陵|塔|阁|楼|关帝|故居|旧居|书院/.test(n)) { t.add('人文'); t.add('历史'); t.add('古建筑'); }
  if (/古镇|古村|古城|寺|祠|庙|宫|遗址|故居|关帝|古建|古街/.test(n)) t.add('遗产古迹');
  if (/赏花|花海|花乡|樱花园|樱|梅花|荷花|荷塘|玫瑰|牡丹|郁金香|杜鹃|花画|香草|百花|鲜花|花田|花谷|赏梅/.test(a) && !/海上花园/.test(a)) t.add('赏花');
  if (/踏青|春游|春景|郊游|草地|草坪/.test(a)) t.add('踏青');
  if (/登山|爬山|徒步/.test(s) || (theme === '自然山水' && /山|峰|峡|森林/.test(n))) t.add('登山');
  if (/红叶|秋色|秋景|赏秋/.test(a)) t.add('红叶');
  if (/银杏/.test(a)) t.add('银杏');
  if (/避暑|清凉|夏日|夏季|纳凉/.test(a)) t.add('避暑');
  if (/温泉/.test(n) || (theme === '休闲游乐' && /温泉/.test(s))) { t.add('温泉'); t.add('休闲娱乐'); }
  if (/滑雪|冰雪|雪场/.test(a)) t.add('滑雪');
  if (/漂流/.test(a)) t.add('漂流');
  if (/采摘|草莓|葡萄|果园/.test(a)) t.add('采摘');
  if (/烧烤|露营/.test(a)) t.add('烧烤');
  if (/亲子|儿童|乐园|动物|马戏|科技探索|水乐园/.test(a)) t.add('亲子');
  if (/夜景|夜游|灯光|不夜|夜色/.test(a)) { t.add('夜生活'); t.add('夜景'); }
  if (/拍照|摄影|打卡|出片|影视城|red/.test(a)) t.add('拍照');
  if (/美食|小吃|餐饮|酒文化|茶文化|烘焙|特色餐饮|美食街/.test(a)) t.add('美食');
  if (/购物|免税|商业街|商圈/.test(a)) t.add('购物');
  if (/红色|革命|烈士|抗战|八路|解放|战地|集中营|旧址党性/.test(a)) { t.add('红色旅游'); t.add('人文'); t.add('历史'); }
  if (/非遗|非物质文化遗产|民俗|传统文化|古琴|戏曲|歌舞|民歌|苗歌|侗歌/.test(a)) t.add('非遗');
  if (/演出|演艺|剧场|马戏|实景/.test(a)) t.add('演出');
  if (/游船|游艇|泛舟|划船|索道|骑行/.test(a)) { t.add('休闲娱乐'); t.add('拍照'); }
  if (/世界文化遗产|世界自然遗产|世界遗产/.test(a)) t.add('世界遗产');
  if (/慢生活|茶馆|茶园|温泉|度假区|度假村|休闲度假|民宿/.test(a)) t.add('慢节奏');
  if (!t.size) t.add('休闲娱乐');
  const boost = TAG_BOOST[rec.canonical_name] || [];
  for (const x of boost) t.add(x);
  return [...t].filter((x) => x !== '夜景' || t.has('夜生活'));
}

function main() {
  const all = [...buildXiamen(), ...buildJinan(), ...buildGuiyang(), ...buildTaiyuan()];
  for (const rec of all) {
    rec.theme = inferTheme(rec);
    if (!ALLOWED_THEMES.includes(rec.theme)) throw new Error('非法主题: ' + rec.theme);
    rec.tags = deriveTags(rec);
    if (!rec.summary || rec.summary.length < 20) throw new Error('简介过短: ' + rec.entity_id);
    if (!rec.source_url) throw new Error('缺少来源 URL: ' + rec.entity_id);
  }
  const ids = new Set();
  for (const r of all) { if (ids.has(r.entity_id)) throw new Error('ID 重复 ' + r.entity_id); ids.add(r.entity_id); }
  all.sort((a, b) => a.entity_id < b.entity_id ? -1 : a.entity_id > b.entity_id ? 1 : 0);
  writeFileSync(OUT, JSON.stringify(all, null, 2) + '\n', 'utf8');

  const byCity = {}; const byTheme = {}; const byTag = {}; const bySource = {};
  for (const r of all) {
    byCity[r.city] = (byCity[r.city] || 0) + 1;
    byTheme[r.theme] = (byTheme[r.theme] || 0) + 1;
    for (const t of r.tags) byTag[t] = (byTag[t] || 0) + 1;
    bySource[r.source_name] = (bySource[r.source_name] || 0) + 1;
  }
  console.log('多城市官方数据整理完成 -> ' + OUT);
  console.log('总数 ' + all.length + ' | 城市 ' + JSON.stringify(byCity));
  console.log('主题 ' + JSON.stringify(byTheme));
  console.log('标签 ' + JSON.stringify(byTag));
  console.log('来源 ' + JSON.stringify(bySource));
}
main();
