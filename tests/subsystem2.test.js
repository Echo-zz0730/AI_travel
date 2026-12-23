// 项目成员C · 模块2（安全与沟通：翻译 + 求助）单元测试用例
// 运行：node tests/subsystem2.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { translate, quickPhrases, createSos, scenarioMeta } from '../share/index.js';

test('TC-P3-01 离线短语命中：请叫救护车', () => {
  const r = translate('请叫救护车', 'en');
  assert.equal(r.text, 'Please call an ambulance.');
  assert.equal(r.matched, true);
  assert.equal(r.engine, 'offline');
});

test('TC-P3-02 离线句式翻译：洗手间在哪里', () => {
  const r = translate('洗手间在哪里', 'en');
  assert.equal(r.text, 'Where is the restroom?');
  assert.equal(r.matched, true);
  assert.ok(quickPhrases('emergency').length >= 5);
});

test('TC-P4-01 求助场景与电话映射', () => {
  assert.equal(scenarioMeta('medical').callNumber, '120');
  assert.equal(scenarioMeta('police').callNumber, '110');
  assert.equal(scenarioMeta('accident').callNumber, '122');
  assert.equal(scenarioMeta('lost').callNumber, '110');
});

test('TC-P4-02 求助短信包含联系人与环境字段', () => {
  const rec = createSos({
    nickname: '测试用户',
    contact: { name: '妈妈', phone: '13800138000' },
    location: { lat: 30.259, lng: 120.148, accuracy: 12, address: '断桥残雪' },
    battery: 23,
    network: '4G',
    scenario: 'medical',
    time: '2026-11-15T14:30:00+08:00'
  });
  assert.ok(rec.smsText.includes('13800138000'));
  assert.ok(rec.smsText.includes('断桥残雪'));
  assert.ok(rec.smsText.includes('23%'));
  assert.ok(rec.smsText.includes('4G'));
  assert.ok(rec.smsText.includes('身体不适'));
  assert.equal(rec.channels.length, 4);
});

test('TC-P4-03 静默模式：界面伪装但短信不变', () => {
  const rec = createSos({
    nickname: '测试用户',
    contact: { name: '妈妈', phone: '13800138000' },
    location: { lat: 30.1, lng: 120.2, address: '测试地址' },
    battery: 60,
    network: 'wifi',
    scenario: 'lost',
    mode: 'silent'
  });
  assert.ok(rec.displayText.includes('网络检测'));
  assert.ok(rec.smsText.includes('迷路'));
  assert.equal(rec.callNumber, '110');
});

test('TC-P4-04 低电量提示阈值', () => {
  const low = createSos({ nickname: 'A', battery: 15, network: '4G', scenario: 'police' });
  const normal = createSos({ nickname: 'A', battery: 23, network: '4G', scenario: 'police' });
  assert.equal(low.batteryWarn, true);
  assert.equal(normal.batteryWarn, false);
});
