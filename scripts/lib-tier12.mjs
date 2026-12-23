#!/usr/bin/env node
// tier12 共享工具：HTML 清理、主题/标签推断、来源快照哈希。
// 供 scripts/build-tier12-data.js 与 scripts/fetch-tier12-sources.js 复用。
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const SUMMARY_MAX = 320;
export const ALLOWED_THEMES = ['博物展馆', '自然山水', '历史古迹', '休闲游乐'];

export function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

export function sha256File(file) {
  return sha256(readFileSync(file));
}

export function decodeEntities(s) {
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

export function htmlText(html, sep = ' ') {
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

export function compact(value) { return String(value || '').replace(/\s+/g, '').trim(); }

export function oneLine(value) {
  return decodeEntities(String(value || '')).replace(/[\u3000\s]+/g, ' ').replace(/\s*([，,。；;：:！？])/g, '$1').trim();
}

export function truncateText(value, max = SUMMARY_MAX) {
  const s = oneLine(value);
  if (s.length <= max) return s;
  const slice = s.slice(0, max - 1);
  let cut = -1;
  for (const p of ['。', '！', '？', '；']) cut = Math.max(cut, slice.lastIndexOf(p));
  if (cut >= Math.floor(max * 0.5)) return slice.slice(0, cut + 1);
  return slice.replace(/[，,、\s]+$/, '') + '…';
}

export function normalizeLevel(value) {
  const v = compact(value).toUpperCase();
  const map = { AAAAA: '5A', AAAA: '4A', AAA: '3A', AA: '2A', A: '1A', '5A': '5A', '4A': '4A', '3A': '3A', '2A': '2A', '1A': '1A' };
  if (map[v]) return map[v];
  const m = /^([1-5])A$/.exec(v);
  return m ? m[1] + 'A' : '';
}

export function makeBase(city, id, name, extra) {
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
    dataset: 'tier12-official-2026-12'
  }, extra || {});
}

// ——— 主题推断（与 build-tier2 同口径，可传人工覆盖）———
export function theme_has_no_museum(n) { return !/博物馆|博物院|纪念馆|美术馆/.test(n); }

export function inferTheme(rec, overrides) {
  const manual = overrides && overrides[rec.city] && overrides[rec.city][rec.canonical_name];
  if (manual) return manual;
  const n = rec.canonical_name;
  const s = rec.summary_source === 'official_list_summary' ? '' : rec.summary;
  if (/博物馆|博物院|纪念馆|美术馆|科技探索中心|展览馆|博览馆|地质博物馆/.test(n)) return '博物展馆';
  if (/古镇|古城|古村|古街|旧址|故居|旧居|遗址|寺|祠|庙|塔|陵|书院|楼$|阁$|关帝|城门|城墙|古建筑|古墓/.test(n)) return '历史古迹';
  if (/温泉/.test(n) || (theme_has_no_museum(n) && /温泉/.test(s))) return '休闲游乐';
  if (/森林公园|湿地公园|植物园|生态园|生态景区|生态运动|地质公园|风景名胜区|大峡谷|峡谷|天坑|瀑布|河|湖|江|溪|潭|海岛|岛|山|峰|谷|洞|泉/.test(n)) return '自然山水';
  if (/主题乐园|游乐园|乐园|马戏|影视城|文旅城|方特|欢乐岛|海洋馆|动物园|野生动物|农场|农庄|庄园|牧场|小镇|田园|花海|香草园|玫瑰|鲜花|采摘|旅游度假区|度假区|文创园|艺术村|文化创意园|梦工厂|工业旅游|康旅/.test(n)) return '休闲游乐';
  if (/公园/.test(n)) return '休闲游乐';
  if (s && /古镇|古村|古城|旧址|故居|遗址|古建/.test(s)) return '历史古迹';
  if (s && /森林公园|湿地|峡谷|瀑布|溶洞|海拔/.test(s)) return '自然山水';
  if (s && /博物馆|纪念馆|展览馆/.test(s)) return '博物展馆';
  return '休闲游乐';
}

// ——— 标签生成（与 build-tier2 同口径）———
export function deriveTags(rec) {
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
  if (/非遗|非物质文化遗产|民俗|传统文化|古琴|戏曲|歌舞|民歌/.test(a)) t.add('非遗');
  if (/演出|演艺|剧场|马戏|实景/.test(a)) t.add('演出');
  if (/游船|游艇|泛舟|划船|索道|骑行/.test(a)) { t.add('休闲娱乐'); t.add('拍照'); }
  if (/世界文化遗产|世界自然遗产|世界遗产/.test(a)) t.add('世界遗产');
  if (/慢生活|茶馆|茶园|温泉|度假区|度假村|休闲度假|民宿/.test(a)) t.add('慢节奏');
  if (!t.size) t.add('休闲娱乐');
  return [...t];
}
