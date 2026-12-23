// 行程页：表单 → 生成 → 摘要 / 预算堆叠条 / 按天时间轴 / 提醒与装备
import { planTrip, money, formatDate, addDays, daysBetween, PACE_OPTIONS } from '../core/index.js';

var PREF_LIST = ['美食', '拍照', '人文', '自然', '购物', '夜生活', '慢节奏', '亲子',
  '博物馆', '赏花', '踏青', '登山', '红叶', '银杏', '避暑', '温泉', '滑雪', '漂流', '采摘', '烧烤', '遗产古迹', '休闲娱乐'];
var BUDGET_COLOR = {
  transport: '#FF6B4A',
  hotel: '#FFA24D',
  food: '#12A47A',
  ticket: '#6F8CF0',
  buffer: '#C6B6AA'
};
var TYPE_EMOJI = { transport: '🚄', hotel: '🏨', food: '🍜', spot: '🎫', walk: '🚶', other: '🧭' };
var DOT_COLOR = {
  transport: '#6F8CF0',
  hotel: '#A9765A',
  food: '#12A47A',
  spot: '#FF6B4A',
  walk: '#8A8078',
  other: '#8A8078'
};

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
    if (ch === '&') return '&amp;';
    if (ch === '<') return '&lt;';
    if (ch === '>') return '&gt;';
    if (ch === '"') return '&quot;';
    return '&#39;';
  });
}
function dateShort(value) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!m) return String(value || '');
  return Number(m[2]) + '月' + Number(m[3]) + '日';
}
function paceOpt(key) {
  for (var i = 0; i < PACE_OPTIONS.length; i++) {
    if (PACE_OPTIONS[i].key === key) return PACE_OPTIONS[i];
  }
  return PACE_OPTIONS[1];
}
function paceName(key) {
  return paceOpt(key).name;
}
function countdownPill(trip) {
  var left = daysBetween(formatDate(new Date()), trip.startDate);
  if (left > 0) return '还有 ' + left + ' 天';
  if (left === 0) return '今天出发';
  return '已出发';
}
function emptyHtml() {
  return '<div class="card empty"><span class="empty-ico">🧳</span>' +
    '<p>还没有行程，填上面的信息试试</p>' +
    '<p class="empty-sub">选好目的地和天数，点「生成行程」</p></div>';
}

export function mountTrip(root, ctx) {
  var profile = ctx.state.profile || {};
  var trip0 = ctx.state.trip;
  var form = {
    destination: trip0 ? trip0.destination : '杭州',
    days: trip0 ? trip0.days : 3,
    startDate: trip0 ? trip0.startDate : addDays(formatDate(new Date()), 3),
    budget: trip0 ? trip0.budget : (Number(profile.budgetHabit) || 2000),
    preferences: trip0 && trip0.preferences ? trip0.preferences.slice(0) : ((profile.travelPrefs || []).slice(0)),
    pace: trip0 && trip0.pace ? trip0.pace : 'balanced'
  };

  var html = [];
  html.push('<div class="page-head"><div><h1>行程</h1><p>想去哪、玩几天，剩下的我来排</p></div>');
  html.push('<span class="head-chip" id="tripChip">' + (trip0 ? '已有一版' : '还没排') + '</span></div>');
  html.push('<div class="scroll pad trip-scroll">');

  html.push('<section class="card" aria-label="行程表单">');
  html.push('<label class="field"><span class="field-label">目的地</span>');
  html.push('<input class="input" id="fDest" maxlength="20" value="' + esc(form.destination) + '" placeholder="例如：杭州" /></label>');

  html.push('<div class="field-row">');
  html.push('<div class="field"><span class="field-label">天数</span>');
  html.push('<div class="stepper">');
  html.push('<button type="button" data-step="-1" aria-label="减少天数">−</button>');
  html.push('<span id="fDays" aria-live="polite">' + form.days + '</span>');
  html.push('<button type="button" data-step="1" aria-label="增加天数">＋</button>');
  html.push('</div></div>');
  html.push('<label class="field"><span class="field-label">开始日期</span>');
  html.push('<input class="input" id="fDate" type="date" value="' + esc(form.startDate) + '" /></label>');
  html.push('</div>');

  html.push('<div class="field"><div class="field-label-row"><span class="field-label">预算</span>');
  html.push('<strong id="fBudgetText">' + money(form.budget) + '</strong></div>');
  html.push('<input class="range" id="fBudget" type="range" min="500" max="10000" step="100" value="' + form.budget + '" aria-label="总预算（元）" />');
  html.push('<div class="range-scale"><span>500</span><span>10,000</span></div></div>');

  html.push('<div class="field"><span class="field-label">偏好（可多选）</span>');
  html.push('<div class="chips" id="fPrefs">');
  for (var i = 0; i < PREF_LIST.length; i++) {
    var on = form.preferences.indexOf(PREF_LIST[i]) >= 0;
    html.push('<button class="chip" type="button" data-pref="' + PREF_LIST[i] + '" aria-pressed="' + on + '">' + PREF_LIST[i] + '</button>');
  }
  html.push('</div></div>');

  html.push('<div class="field"><span class="field-label">节奏</span>');
  html.push('<div class="segmented" id="fPace">');
  for (var k = 0; k < PACE_OPTIONS.length; k++) {
    var opt = PACE_OPTIONS[k];
    html.push('<button type="button" data-pace="' + opt.key + '" aria-pressed="' + (form.pace === opt.key) + '">' + opt.name + '</button>');
  }
  html.push('</div>');
  html.push('<p class="pace-desc" id="paceDesc">' + esc(paceOpt(form.pace).desc) + '</p></div>');

  html.push('<span class="form-error" id="formError" role="alert"></span>');
  html.push('<button class="btn" type="button" id="genBtn">' + (trip0 ? '重新生成' : '生成行程') + '</button>');
  html.push('</section>');

  html.push('<div class="trip-result" id="tripResult"></div>');
  html.push('</div>');

  root.innerHTML = html.join('');

  var destInput = root.querySelector('#fDest');
  var daysNode = root.querySelector('#fDays');
  var dateInput = root.querySelector('#fDate');
  var budgetInput = root.querySelector('#fBudget');
  var budgetText = root.querySelector('#fBudgetText');
  var prefBox = root.querySelector('#fPrefs');
  var paceBox = root.querySelector('#fPace');
  var paceDescNode = root.querySelector('#paceDesc');
  var genBtn = root.querySelector('#genBtn');
  var errorNode = root.querySelector('#formError');
  var resultBox = root.querySelector('#tripResult');

  function syncBudget() {
    var value = Number(budgetInput.value);
    var pct = ((value - 500) / 9500) * 100;
    budgetInput.style.setProperty('--fill', pct.toFixed(2) + '%');
    budgetText.textContent = money(value);
  }
  syncBudget();

  budgetInput.addEventListener('input', function () {
    form.budget = Number(budgetInput.value);
    syncBudget();
  });

  root.querySelectorAll('[data-step]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var step = Number(btn.dataset.step);
      form.days = Math.min(10, Math.max(1, form.days + step));
      daysNode.textContent = String(form.days);
    });
  });

  dateInput.addEventListener('change', function () {
    if (dateInput.value) form.startDate = dateInput.value;
  });

  destInput.addEventListener('input', function () {
    errorNode.textContent = '';
  });

  prefBox.querySelectorAll('[data-pref]').forEach(function (chip) {
    chip.addEventListener('click', function () {
      var name = chip.dataset.pref;
      var idx = form.preferences.indexOf(name);
      if (idx >= 0) form.preferences.splice(idx, 1);
      else form.preferences.push(name);
      chip.setAttribute('aria-pressed', String(idx < 0));
    });
  });

  paceBox.querySelectorAll('[data-pace]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      form.pace = btn.dataset.pace;
      paceBox.querySelectorAll('[data-pace]').forEach(function (other) {
        other.setAttribute('aria-pressed', String(other.dataset.pace === form.pace));
      });
      paceDescNode.textContent = paceOpt(form.pace).desc;
    });
  });

  function resultHtml(trip) {
    var plan = trip.budgetPlan || {};
    var items = plan.items || [];
    var out = [];

    out.push('<section class="card summary-card" aria-label="行程摘要">');
    out.push('<div class="summary-top"><div>');
    out.push('<h2 class="summary-title">' + esc(trip.destination) + ' · ' + trip.days + ' 天</h2>');
    out.push('<p class="summary-meta">' + dateShort(trip.startDate) + ' – ' + dateShort(trip.endDate) + ' · ' + esc(trip.level) + ' · 预算 ' + money(trip.budget) + '</p>');
    out.push('</div><span class="countdown">' + countdownPill(trip) + '</span></div>');
    out.push('<p class="summary-intro">' + esc(trip.intro || trip.summary || '') + '</p>');
    out.push('</section>');

    out.push('<section class="card" aria-label="预算分配">');
    out.push('<div class="card-title">预算分配<span class="card-sub">' + esc(paceName(trip.pace)) + '节奏</span></div>');
    out.push('<div class="budget-bar">');
    for (var b = 0; b < items.length; b++) {
      out.push('<i style="width:' + (items[b].ratio * 100).toFixed(2) + '%;background:' + (BUDGET_COLOR[items[b].key] || '#CFC3B8') + '"></i>');
    }
    out.push('</div><div class="budget-rows">');
    for (var r = 0; r < items.length; r++) {
      out.push('<div class="budget-row"><span class="b-dot" style="background:' + (BUDGET_COLOR[items[r].key] || '#CFC3B8') + '"></span>');
      out.push('<span class="b-name">' + esc(items[r].name) + '</span>');
      out.push('<span class="b-amt">' + money(items[r].amount) + '</span></div>');
    }
    out.push('</div>');
    out.push('<p class="budget-foot">预计花费 <strong>' + money(plan.estimatedCost || 0) + '</strong> / 预算 <strong>' + money(plan.total || trip.budget) + '</strong></p>');
    out.push('</section>');

    out.push('<section class="card" aria-label="按天行程">');
    out.push('<div class="card-title">按天行程<span class="card-sub">' + trip.days + ' 天 · 每天 4–6 站</span></div>');
    out.push('<div class="timeline">');
    for (var d = 0; d < trip.dayPlans.length; d++) {
      var day = trip.dayPlans[d];
      out.push('<div class="day">');
      out.push('<div class="day-head"><span class="day-no">第 ' + day.day + ' 天</span>');
      out.push('<span class="day-date">' + dateShort(day.date) + '</span>');
      out.push('<span class="day-theme">' + esc(day.theme) + '</span></div>');
      for (var n = 0; n < day.items.length; n++) {
        var item = day.items[n];
        out.push('<div class="tl-item">');
        out.push('<span class="tl-time">' + esc(item.time) + '</span>');
        out.push('<span class="tl-rail"><i class="tl-dot" style="background:' + (DOT_COLOR[item.type] || '#FF6B4A') + '"></i></span>');
        out.push('<div class="tl-body"><div class="tl-title"><span class="tl-ico">' + (TYPE_EMOJI[item.type] || '·') + '</span>' + esc(item.title) + '</div>');
        if (item.desc) out.push('<div class="tl-desc">' + esc(item.desc) + '</div>');
        if (item.tags && item.tags.length) out.push('<div class="tl-tags">' + esc(item.tags.slice(0, 5).join(' · ')) + (item.tags.length > 5 ? ' …' : '') + '</div>');
        var priceText = item.costKnown === false ? '票价以公告为准' : (item.cost ? money(item.cost) : '免费');
        out.push('<div class="tl-meta">' + priceText + (item.duration ? ' · ' + item.duration + ' 分钟' : '') + '</div>');
        out.push('</div></div>');
      }
      out.push('</div>');
    }
    out.push('</div></section>');

    out.push('<div class="duo">');
    out.push('<details class="card mini"><summary>⏰ 出行提醒<span class="count">' + (trip.reminders || []).length + '</span></summary><ul class="mini-list">');
    for (var q = 0; q < (trip.reminders || []).length; q++) {
      var rem = trip.reminders[q];
      out.push('<li><span class="mini-trigger">' + esc(rem.trigger) + '</span>' + esc(rem.title) + '<em>' + esc(rem.detail) + '</em></li>');
    }
    out.push('</ul></details>');
    out.push('<details class="card mini"><summary>🎒 装备清单<span class="count">' + (trip.packing || []).length + '</span></summary><ul class="check-list">');
    for (var g = 0; g < (trip.packing || []).length; g++) {
      out.push('<li>' + esc(trip.packing[g]) + '</li>');
    }
    out.push('</ul></details>');
    out.push('</div>');

    out.push('<div class="trip-actions">');
    out.push('<button class="btn" type="button" id="saveTrip">保存行程</button>');
    out.push('<button class="btn ghost" type="button" id="askAgain">让 AI 再调一版</button>');
    out.push('</div>');

    return out.join('');
  }

  function bindResult(trip) {
    var saveBtn = resultBox.querySelector('#saveTrip');
    if (saveBtn) {
      saveBtn.addEventListener('click', function () {
        ctx.state.trip = trip;
        ctx.save();
        saveBtn.textContent = '已保存';
        saveBtn.disabled = true;
        ctx.toast('已保存到本机，首页可以查看');
      });
    }
    var askBtn = resultBox.querySelector('#askAgain');
    if (askBtn) {
      askBtn.addEventListener('click', function () {
        var prefs = (trip.preferences || []).join('、');
        var prompt = '帮我再调一版' + trip.destination + ' ' + trip.days + ' 天的行程，预算 ' + trip.budget +
          ' 元，偏好' + (prefs || '不限') + '，节奏' + paceName(trip.pace) + '。';
        ctx.setPrefill(prompt);
        ctx.go('chat');
      });
    }
  }

  function renderResult() {
    var trip = ctx.state.trip;
    if (!trip) {
      resultBox.innerHTML = emptyHtml();
      return;
    }
    resultBox.innerHTML = resultHtml(trip);
    bindResult(trip);
  }

  function generate() {
    var dest = destInput.value.trim();
    errorNode.textContent = '';
    if (!dest) {
      errorNode.textContent = '先填一个目的地，比如「杭州」';
      destInput.focus();
      return;
    }
    genBtn.disabled = true;
    genBtn.textContent = '正在排…';

    var body = {
      destination: dest,
      days: form.days,
      startDate: form.startDate,
      budget: form.budget,
      preferences: form.preferences,
      pace: form.pace
    };

    ctx.api('/api/trip/plan', { method: 'POST', body: body })
      .then(function (data) {
        ctx.setOffline(false);
        return data;
      })
      .catch(function () {
        ctx.setOffline(true);
        return planTrip(body);
      })
      .then(function (trip) {
        ctx.state.trip = trip;
        ctx.save();
        form.destination = trip.destination;
        renderResult();
        genBtn.disabled = false;
        genBtn.textContent = '重新生成';
        var chip = root.querySelector('#tripChip');
        if (chip) chip.textContent = '已有一版';
        var node = root.querySelector('#tripResult');
        if (node && node.scrollIntoView) node.scrollIntoView({ behavior: 'smooth', block: 'start' });
        ctx.toast(ctx.state.offline ? '离线也算好了这一版' : '行程已生成');
      });
  }

  genBtn.addEventListener('click', generate);
  renderResult();
}
