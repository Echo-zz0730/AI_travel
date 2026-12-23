import test from 'node:test';
import assert from 'node:assert/strict';
import {
  planTrip, budgetAllocation, buildReminders, buildPacking,
  reply, normalizePersona, detectIntent, extractFacts, PERSONAS,
  translate, translateOffline, quickPhrases, detectLang,
  createSos, scenarioMeta, cancelWindowMs, maxBatteryWarn,
  trimMessages, mergeFacts, summarizeFacts,
  hashString, addDays, money, formatDate
} from '../share/index.js';

test('util: 哈希稳定且日期/金额格式正确', () => {
  assert.equal(hashString('杭州|3'), hashString('杭州|3'));
  assert.notEqual(hashString('杭州|3'), hashString('杭州|4'));
  assert.equal(addDays('2026-11-20', 3), '2026-11-23');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(money(1280), '￥1,280');
  assert.equal(money(0), '￥0');
  assert.equal(formatDate(new Date(2026, 0, 5)), '2026-01-05');
});

test('persona: 8 类意图都能识别', () => {
  assert.equal(detectIntent('你好呀'), 'greeting');
  assert.equal(detectIntent('帮我排个杭州三天行程'), 'plan');
  assert.equal(detectIntent('有什么好吃的'), 'food');
  assert.equal(detectIntent('救命'), 'sos');
  assert.equal(detectIntent('我一个人有点害怕'), 'emotion');
  assert.equal(detectIntent('这句话怎么翻译'), 'translate');
  assert.equal(detectIntent('明天下雨吗'), 'weather');
  assert.equal(detectIntent('随便聊聊'), 'chat');
});

test('persona: 回复长度 40–140 且带人格语气', () => {
  for (const p of PERSONAS) {
    const r = reply({
      persona: normalizePersona({ id: p.id }),
      messages: [{ role: 'user', text: '我想去杭州玩三天，预算2000' }],
      facts: {}
    });
    assert.ok(r.text.length >= 40, p.id + ' 回复过短: ' + r.text.length);
    assert.ok(r.text.length <= 140, p.id + ' 回复过长: ' + r.text.length);
    assert.equal(r.engine, 'rule');
    assert.equal(r.intent, 'plan');
  }
});

test('persona: 自定义人格字段被保留', () => {
  const p = normalizePersona({ name: '阿岚', tone: '毒舌', catchphrase: '听我的', interests: ['潜水'] });
  assert.equal(p.name, '阿岚');
  assert.equal(p.catchphrase, '听我的');
  assert.deepEqual(p.interests, ['潜水']);
});

test('persona: 从自然语言抽取结构化事实', () => {
  const f = extractFacts('明天去成都 4 天，预算3000，和朋友，想吃美食');
  assert.equal(f.destination, '成都');
  assert.equal(f.days, 4);
  assert.equal(f.budget, 3000);
  assert.equal(f.companion, '和朋友');
  assert.ok(f.prefs.includes('美食'));
  assert.equal(extractFacts('去西安玩三天').days, 3);
  assert.equal(extractFacts('一个人去杭州').companion, '独自出行');
});

test('itinerary: 同输入结果完全一致（可复现）', () => {
  const input = { destination: '杭州', days: 3, budget: 2000, startDate: '2026-11-20', preferences: ['美食'] };
  const a = planTrip(input);
  const b = planTrip(input);
  assert.deepEqual(a.dayPlans, b.dayPlans);
  assert.deepEqual(a.budgetPlan, b.budgetPlan);
  assert.equal(a.id, b.id);
});

test('itinerary: 天数、条目数、日期连续', () => {
  for (const days of [1, 2, 3, 5, 7]) {
    const t = planTrip({ destination: '成都', days, budget: 3000, startDate: '2026-12-01', pace: 'packed' });
    assert.equal(t.dayPlans.length, days);
    t.dayPlans.forEach((dp, i) => {
      assert.ok(dp.items.length >= 4, '第 ' + (i + 1) + ' 天条目过少: ' + dp.items.length);
      assert.ok(dp.items.length <= 6, '第 ' + (i + 1) + ' 天条目过多: ' + dp.items.length);
      assert.ok(dp.items.some((x) => x.type === 'food'), '缺少餐饮');
      assert.ok(dp.items.some((x) => x.type === 'spot'), '缺少景点');
    });
    assert.equal(t.dayPlans[0].date, '2026-12-01');
    assert.equal(t.dayPlans[days - 1].date, addDays('2026-12-01', days - 1));
  }
});

test('itinerary: 预算分项之和等于总预算', () => {
  for (const total of [300, 999, 2000, 12345]) {
    const plan = budgetAllocation(total);
    assert.equal(plan.reduce((s, x) => s + x.amount, 0), total);
    assert.equal(plan.length, 5);
  }
});

test('itinerary: 等级随人均预算变化', () => {
  assert.equal(planTrip({ destination: '杭州', days: 3, budget: 900, startDate: '2026-11-20' }).level, '经济');
  assert.equal(planTrip({ destination: '杭州', days: 3, budget: 2400, startDate: '2026-11-20' }).level, '舒适');
  assert.equal(planTrip({ destination: '杭州', days: 3, budget: 6000, startDate: '2026-11-20' }).level, '品质');
});

test('itinerary: 未知城市走通用模板，提醒与装备齐全', () => {
  const t = planTrip({ destination: '某个小城', days: 2, budget: 1200, startDate: '2026-11-20' });
  assert.equal(t.cityKey, 'generic');
  assert.ok(t.reminders.length >= 4);
  assert.ok(t.packing.length >= 4);
  assert.ok(t.summary.includes('某个小城'));
  assert.ok(buildReminders({ destination: '杭州' }).length >= 4);
  assert.ok(buildPacking({ destination: '杭州', days: 5, prefs: ['拍照'], weather: { condition: '小雨', temp: 10 } }).some((x) => x.includes('雨')));
});

test('translate: 离线短语、句式、逐词与未收录', () => {
  assert.equal(translate('请叫救护车', 'en').text, 'Please call an ambulance.');
  assert.equal(translate('洗手间在哪里', 'en').text, 'Where is the restroom?');
  assert.equal(translate('这个多少钱', 'en').text, 'How much is this?');
  assert.equal(translate('Where is the restroom?', 'zh').text, '洗手间在哪里');
  const miss = translate('量子纠缠', 'en');
  assert.equal(miss.matched, false);
  assert.equal(miss.engine, 'offline');
  assert.ok(quickPhrases('emergency').length >= 5);
  assert.ok(quickPhrases().length >= 40);
  assert.equal(detectLang('hello'), 'en');
  assert.equal(detectLang('你好'), 'zh');
  assert.equal(translateOffline('', 'en').text, '');
});

test('sos: 场景对应正确电话与完整短信', () => {
  assert.equal(scenarioMeta('medical').callNumber, '120');
  assert.equal(scenarioMeta('police').callNumber, '110');
  assert.equal(scenarioMeta('accident').callNumber, '122');
  assert.equal(scenarioMeta('unknown-key').callNumber, '110');
  assert.equal(cancelWindowMs, 5000);
  assert.equal(maxBatteryWarn, 20);

  const rec = createSos({
    nickname: '项目成员A',
    contact: { name: '妈妈', phone: '13800138000' },
    location: { lat: 30.259, lng: 120.148, accuracy: 12, address: '杭州市西湖区断桥残雪' },
    battery: 23,
    network: '4G',
    scenario: 'medical',
    time: '2026-11-15T14:30:00+08:00'
  });
  assert.ok(rec.smsText.includes('13800138000'));
  assert.ok(rec.smsText.includes('断桥残雪'));
  assert.ok(rec.smsText.includes('23%'));
  assert.ok(rec.smsText.includes('身体不适'));
  assert.ok(rec.smsText.includes('120'));
  assert.equal(rec.channels.length, 4);
  assert.equal(rec.batteryWarn, false);
  assert.equal(createSos({ nickname: 'A', battery: 15, network: '4G', scenario: 'police' }).batteryWarn, true);
  assert.ok(rec.checklist.length >= 3);

  const silent = createSos({ nickname: 'A', battery: 80, network: 'wifi', scenario: 'lost', mode: 'silent' });
  assert.ok(silent.displayText.includes('网络检测'));
  assert.ok(silent.smsText.includes('迷路'));
  assert.equal(silent.callNumber, '110');
});

test('memory: 裁剪保留最近且以 user 开头，事实合并去重', () => {
  const msgs = Array.from({ length: 20 }, (_, i) => ({ role: i % 2 ? 'ai' : 'user', text: 'm' + i }));
  const trimmed = trimMessages(msgs, 12);
  assert.equal(trimmed.length, 12);
  assert.equal(trimmed[0].role, 'user');
  const merged = mergeFacts({ destination: '杭州', prefs: ['美食'] }, { days: 3, prefs: ['拍照', '美食'] });
  assert.equal(merged.destination, '杭州');
  assert.equal(merged.days, 3);
  assert.deepEqual(merged.prefs, ['美食', '拍照']);
  assert.ok(summarizeFacts(merged).includes('杭州'));
  assert.equal(summarizeFacts({}), '还没有记住你的旅行信息');
});
