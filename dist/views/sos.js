// SOS 页：长按 1.5 秒 → 5 秒可取消倒计时 → 结果卡（定位 / 短信 / 渠道 / 拨号）
import { createSos, getScenarioList, cancelWindowMs } from '../core/index.js';

var SCENARIO_EMOJI = { medical: '🩺', police: '🛡️', lost: '🧭', accident: '🚗', other: '⚠️' };
var CHANNEL_ICON = { sms: '✉️', call: '📞', location: '📍', record: '🗂️' };
var SAFETY_LIST = [
  '把定位发给家人，再拨一个电话',
  '走向人多、有灯、有监控的地方',
  '记住酒店名称与地址的中文写法',
  '手机调成响铃，别静音',
  '不要跟随陌生人离开现场'
];
var HOLD_MS = 1500;
var RING_LEN = 2 * Math.PI * 82;

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
    if (ch === '&') return '&amp;';
    if (ch === '<') return '&lt;';
    if (ch === '>') return '&gt;';
    if (ch === '"') return '&quot;';
    return '&#39;';
  });
}
function netLabel() {
  var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (navigator.onLine === false) return '离线';
  if (conn && conn.effectiveType) return String(conn.effectiveType).toUpperCase();
  return '4G';
}

export function mountSos(root, ctx) {
  var scenarios = getScenarioList();
  var st = {
    scenario: 'medical',
    silent: false,
    location: null,
    locating: true,
    battery: null,
    network: netLabel(),
    result: null,
    phase: 'idle'
  };

  var html = [];
  html.push('<div class="sos">');
  html.push('<header class="sos-head">');
  html.push('<h1>紧急求助</h1>');
  html.push('<p class="sub">长按 1.5 秒发起求助 · 5 秒内可取消</p>');
  html.push('<button class="sos-btn" id="sosBtn" type="button" aria-label="长按 1.5 秒发起求助">');
  html.push('<svg class="sos-ring" viewBox="0 0 180 180" aria-hidden="true">');
  html.push('<circle class="track" cx="90" cy="90" r="82"></circle>');
  html.push('<circle class="bar" id="sosRing" cx="90" cy="90" r="82"></circle>');
  html.push('</svg>');
  html.push('<span class="sos-core"><span class="sos-ico">🆘</span><span class="sos-txt">按住</span><span class="sos-sub">1.5 秒</span></span>');
  html.push('</button>');
  html.push('<p class="hint" id="sosHint">按住不放，进度环走完即发送</p>');
  html.push('</header>');

  html.push('<div class="scroll pad sos-scroll">');

  html.push('<section class="card">');
  html.push('<div class="card-title">现在的情况<span class="card-sub" id="callHint">将拨打 120</span></div>');
  html.push('<div class="chips" id="scenarioChips">');
  for (var i = 0; i < scenarios.length; i++) {
    var sc = scenarios[i];
    html.push('<button class="chip" type="button" data-scenario="' + sc.key + '" aria-pressed="' + (st.scenario === sc.key) + '">');
    html.push((SCENARIO_EMOJI[sc.key] || '⚠️') + ' ' + esc(sc.label));
    html.push('</button>');
  }
  html.push('</div>');
  html.push('</section>');

  html.push('<section class="card">');
  html.push('<div class="silent-row">');
  html.push('<div><div class="card-title">静默模式</div>');
  html.push('<p class="hint-inline">求助过程不发声，屏幕显示伪装为「网络检测」</p></div>');
  html.push('<button class="switch" id="silentSwitch" type="button" role="switch" aria-checked="false" aria-label="静默模式"></button>');
  html.push('</div>');
  html.push('</section>');

  html.push('<section class="card">');
  html.push('<div class="card-title">位置<span class="card-sub">用来生成短信里的地址</span></div>');
  html.push('<div class="loc-state" id="locState"></div>');
  html.push('<div class="loc-extra" id="locExtra"></div>');
  html.push('<div class="loc-input-row">');
  html.push('<input class="input" id="manualAddr" placeholder="定位不可用时可手动填写地址" aria-label="手动填写地址" />');
  html.push('<button class="btn ghost" type="button" id="saveAddr">使用</button>');
  html.push('</div>');
  html.push('</section>');

  html.push('<div class="trip-result" id="sosResult"></div>');

  html.push('<section class="card">');
  html.push('<div class="card-title">等待救援时</div>');
  html.push('<ul class="safety-list">');
  for (var s = 0; s < SAFETY_LIST.length; s++) {
    html.push('<li>' + esc(SAFETY_LIST[s]) + '</li>');
  }
  html.push('</ul>');
  html.push('</section>');

  html.push('</div></div>');
  root.innerHTML = html.join('');

  var btn = root.querySelector('#sosBtn');
  var ring = root.querySelector('#sosRing');
  var hint = root.querySelector('#sosHint');
  var id = 0;
  var raf = 0;
  var timer = 0;
  var overlay = null;

  ring.style.strokeDashoffset = String(RING_LEN);

  function setHint(text) {
    if (hint) hint.textContent = text;
  }

  function renderLoc() {
    var node = root.querySelector('#locState');
    var extra = root.querySelector('#locExtra');
    if (!node) return;
    if (st.locating) {
      node.innerHTML = '<span>正在获取定位…</span><span class="loc-meta">最多等 5 秒，失败也能手填地址</span>';
    } else if (!st.location) {
      node.innerHTML = '<span class="loc-warn">定位不可用，请手动填写地址</span><span class="loc-meta">没拿到坐标也能发出求助</span>';
    } else {
      var loc = st.location;
      var addr = loc.address ? esc(loc.address) : '已拿到坐标，可补充地址';
      var coords = (loc.lat != null && loc.lng != null)
        ? Number(loc.lat).toFixed(5) + ', ' + Number(loc.lng).toFixed(5) + ' · 精度 ±' + Math.round(loc.accuracy || 0) + ' 米'
        : '未取得经纬度';
      node.innerHTML = '<span>📍 ' + addr + '</span><span class="loc-meta">' + coords + '</span>';
    }
    if (extra) {
      extra.innerHTML = '电量 <b>' + (st.battery == null ? '未知' : st.battery + '%') + '</b> · 网络 <b>' + esc(st.network) + '</b>';
    }
  }

  function locate() {
    if (!navigator.geolocation) {
      st.locating = false;
      st.location = null;
      renderLoc();
      return;
    }
    navigator.geolocation.getCurrentPosition(function (pos) {
      st.location = {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
        address: ''
      };
      st.locating = false;
      renderLoc();
    }, function () {
      st.location = null;
      st.locating = false;
      renderLoc();
    }, { enableHighAccuracy: true, timeout: 5000, maximumAge: 60000 });
  }

  if (navigator.getBattery) {
    navigator.getBattery().then(function (b) {
      st.battery = Math.round(Number(b.level) * 100);
      renderLoc();
    }).catch(function () {});
  } else {
    st.battery = 68;
  }
  renderLoc();
  locate();

  function scenarioCall() {
    for (var i = 0; i < scenarios.length; i++) {
      if (scenarios[i].key === st.scenario) return scenarios[i].callNumber;
    }
    return '110';
  }

  function updateCallHint() {
    var node = root.querySelector('#callHint');
    if (node) node.textContent = '将拨打 ' + scenarioCall();
  }
  updateCallHint();

  root.querySelectorAll('[data-scenario]').forEach(function (chip) {
    chip.addEventListener('click', function () {
      st.scenario = chip.dataset.scenario;
      root.querySelectorAll('[data-scenario]').forEach(function (other) {
        other.setAttribute('aria-pressed', String(other.dataset.scenario === st.scenario));
      });
      updateCallHint();
    });
  });

  root.querySelector('#silentSwitch').addEventListener('click', function () {
    var sw = root.querySelector('#silentSwitch');
    st.silent = !st.silent;
    sw.setAttribute('aria-checked', String(st.silent));
    ctx.toast(st.silent ? '静默模式：屏幕显示为网络检测' : '已关闭静默模式');
  });

  root.querySelector('#saveAddr').addEventListener('click', function () {
    var input = root.querySelector('#manualAddr');
    var value = input.value.trim();
    if (!value) {
      ctx.toast('先写一个地址');
      return;
    }
    if (!st.location) st.location = { lat: null, lng: null, accuracy: null, address: value };
    else st.location.address = value;
    st.locating = false;
    renderLoc();
    ctx.toast('地址已填入');
  });

  function clearTimers() {
    cancelAnimationFrame(raf);
    clearInterval(timer);
    if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
    overlay = null;
  }
  ctx.onCleanup(clearTimers);

  function cancelHold() {
    if (st.phase !== 'holding') return;
    st.phase = 'idle';
    cancelAnimationFrame(raf);
    ring.style.strokeDashoffset = String(RING_LEN);
    btn.classList.remove('pressing');
    setHint('按住不放，进度环走完即发送');
  }

  function startHold(event) {
    if (st.phase === 'holding' || st.phase === 'countdown' || st.phase === 'sending') return;
    if (event && event.cancelable) event.preventDefault();
    st.phase = 'holding';
    var start = 0;
    btn.classList.add('pressing');
    setHint('继续按住…');
    ring.style.strokeDashoffset = String(RING_LEN);
    function tick(now) {
      if (!start) start = now;
      var p = Math.min(1, (now - start) / HOLD_MS);
      ring.style.strokeDashoffset = String(RING_LEN * (1 - p));
      if (p >= 1) {
        finishHold();
        return;
      }
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
  }

  function finishHold() {
    cancelAnimationFrame(raf);
    btn.classList.remove('pressing');
    st.phase = 'countdown';
    setHint('正在发送…');
    startCountdown();
  }

  function startCountdown() {
    var left = Math.round(cancelWindowMs / 1000);
    overlay = document.createElement('div');
    overlay.className = 'overlay countdown';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', '求助倒计时');
    overlay.innerHTML = '<p class="cd-label">求助即将发出</p>' +
      '<div class="cd-num" id="cdNum">' + left + '</div>' +
      '<p class="cd-hint">松开取消 · ' + left + ' 秒后自动发送</p>' +
      '<div class="cd-actions">' +
      '<button class="btn light" id="cdCancel" type="button">取消</button>' +
      '<button class="btn" id="cdNow" type="button">立即发送</button>' +
      '</div>';
    document.getElementById('overlayHost').appendChild(overlay);

    var num = overlay.querySelector('#cdNum');
    timer = setInterval(function () {
      left -= 1;
      if (left <= 0) {
        clearInterval(timer);
        if (num) num.textContent = '0';
        send();
        return;
      }
      if (num) num.textContent = String(left);
    }, 1000);

    overlay.querySelector('#cdCancel').addEventListener('click', function () {
      clearInterval(timer);
      if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
      overlay = null;
      st.phase = 'idle';
      ring.style.strokeDashoffset = String(RING_LEN);
      setHint('已取消，没有发送');
      ctx.toast('已取消，没有发送');
    });
    overlay.querySelector('#cdNow').addEventListener('click', function () {
      clearInterval(timer);
      send();
    });
  }

  function send() {
    if (st.phase === 'sending') return;
    st.phase = 'sending';
    var host = document.getElementById('overlayHost');
    if (host) host.innerHTML = '';
    overlay = null;

    var loc = st.location || {};
    var profile = ctx.state.profile || {};
    var body = {
      nickname: profile.nickname || '旅行者',
      contact: profile.contact || {},
      location: {
        lat: loc.lat != null ? loc.lat : null,
        lng: loc.lng != null ? loc.lng : null,
        accuracy: loc.accuracy != null ? loc.accuracy : null,
        address: loc.address || ''
      },
      battery: st.battery,
      network: st.network,
      scenario: st.scenario,
      mode: st.silent ? 'silent' : 'normal'
    };

    ctx.api('/api/sos', { method: 'POST', body: body })
      .then(function (data) {
        ctx.setOffline(false);
        return data && data.record ? data.record : data;
      })
      .catch(function () {
        ctx.setOffline(true);
        return createSos(Object.assign({ userId: profile.userId || 'demo-user' }, body));
      })
      .then(function (record) {
        st.result = record;
        st.phase = 'result';
        setHint('求助已记录');
        renderResult(record);
        var node = root.querySelector('#sosResult');
        if (node && node.scrollIntoView) node.scrollIntoView({ behavior: 'smooth', block: 'start' });
        ctx.toast(ctx.state.offline ? '离线模式：已在本机生成求助' : '求助已生成');
      })
      .catch(function () {
        st.phase = 'idle';
        setHint('发送失败，请重试');
        ctx.toast('发送失败，请再试一次');
      });
  }

  function renderResult(record) {
    var box = root.querySelector('#sosResult');
    if (!box) return;
    if (!record) {
      box.innerHTML = '';
      return;
    }
    var lat = record.location ? record.location.lat : null;
    var lng = record.location ? record.location.lng : null;
    var coord = (lat != null && lng != null)
      ? Number(lat).toFixed(6) + ', ' + Number(lng).toFixed(6)
      : '定位不可用';
    var acc = record.location && record.location.accuracy != null
      ? '精度 ±' + Math.round(record.location.accuracy) + ' 米'
      : '精度未知';
    var address = record.location && record.location.address ? record.location.address : '未填写地址';
    var callNumber = record.callNumber || scenarioCall();
    var contactPhone = record.contact && record.contact.phone ? record.contact.phone : '';
    var out = [];

    out.push('<section class="card sos-result" aria-label="求助结果">');
    out.push('<div class="sos-status"><span>✅</span><span>' + (record.mode === 'silent'
      ? '已静默记录 · 对外显示为网络检测'
      : '求助已生成，短信可直接发送') + '</span></div>');

    out.push('<div class="card-title" style="margin:14px 0 0">求助详情</div>');
    out.push('<div class="info-grid">');
    out.push('<div class="info-cell">时间<strong>' + esc(record.timeText || '') + '</strong></div>');
    out.push('<div class="info-cell">场景<strong>' + esc(record.scenarioLabel || '') + '</strong></div>');
    out.push('<div class="info-cell">电量<strong>' + (record.battery == null ? '未知' : record.battery + '%') + '</strong></div>');
    out.push('<div class="info-cell">网络<strong>' + esc(record.network || '未知') + '</strong></div>');
    out.push('<div class="info-cell wide">定位<strong>' + esc(address) + '<br>' + esc(coord) + ' · ' + esc(acc) + '</strong></div>');
    out.push('</div>');

    out.push('<div class="card-title" style="margin:16px 0 8px">短信预览</div>');
    out.push('<pre class="sms-block">' + esc(record.smsText) + '</pre>');

    out.push('<div class="card-title" style="margin:16px 0 2px">发送渠道</div>');
    var channels = record.channels || [];
    for (var i = 0; i < channels.length; i++) {
      var ch = channels[i];
      var stateText = ch.status === 'ready' ? '✅ 就绪' : (ch.status === 'done' ? '✅ 已记录' : '⚠️ 未设置');
      var stateClass = ch.status === 'ready' ? 'ch-ready' : (ch.status === 'done' ? 'ch-done' : 'ch-blocked');
      out.push('<div class="channel"><span>' + (CHANNEL_ICON[ch.key] || '•') + '</span>');
      out.push('<span class="ch-name">' + esc(ch.name) + '</span>');
      out.push('<span class="ch-state ' + stateClass + '">' + stateText + '</span></div>');
    }

    out.push('<div class="sos-actions">');
    out.push('<button class="btn" type="button" id="copySms">复制短信</button>');
    out.push('<div class="sos-call-row">');
    out.push('<a class="btn ghost" href="tel:' + esc(callNumber) + '">拨打 ' + esc(callNumber) + '</a>');
    if (contactPhone) {
      out.push('<a class="btn ghost" href="tel:' + esc(contactPhone) + '">拨打紧急联系人</a>');
    } else {
      out.push('<span class="btn ghost disabled">未设置紧急联系人</span>');
    }
    out.push('</div></div>');
    out.push('</section>');

    box.innerHTML = out.join('');
    var copyBtn = box.querySelector('#copySms');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () { ctx.copy(record.smsText); });
    }
  }

  btn.addEventListener('pointerdown', function (event) {
    if (event.button != null && event.button !== 0) return;
    startHold(event);
  });
  btn.addEventListener('pointerup', cancelHold);
  btn.addEventListener('pointercancel', cancelHold);
  btn.addEventListener('pointerleave', cancelHold);
  btn.addEventListener('contextmenu', function (event) { event.preventDefault(); });
  btn.addEventListener('keydown', function (event) {
    if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
      event.preventDefault();
      startHold(event);
    }
  });
  btn.addEventListener('keyup', function (event) {
    if (event.key === ' ' || event.key === 'Enter') cancelHold();
  });
}
