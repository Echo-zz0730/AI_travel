// 翻译页：语向交换 / 多行输入 / 结果卡 / 5 类离线短语
import { translateOffline, quickPhrases, PHRASE_CATEGORIES, phraseCount } from '../core/index.js';

var ui = {
  dir: 'zh',
  cat: 'emergency',
  text: '',
  result: null,
  loading: false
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
function targetOf(dir) {
  return dir === 'zh' ? 'en' : 'zh';
}
function labelOf(dir) {
  return dir === 'zh' ? '中文' : 'English';
}

export function mountTranslate(root, ctx) {
  var html = [];

  html.push('<div class="page-head"><div><h1>翻译</h1><p>离线也能开口，不用等网络</p></div>');
  html.push('<span class="head-chip">' + phraseCount() + ' 条离线短语</span></div>');
  html.push('<div class="scroll pad">');

  html.push('<section class="card">');
  html.push('<div class="lang-switch">');
  html.push('<span class="lang" id="fromLang">' + labelOf(ui.dir) + '</span>');
  html.push('<button class="swap" id="swapBtn" type="button" aria-label="交换语向">⇄</button>');
  html.push('<span class="lang right" id="toLang">' + labelOf(ui.dir === 'zh' ? 'en' : 'zh') + '</span>');
  html.push('</div>');
  html.push('<textarea class="src-area" id="srcText" maxlength="500" placeholder="输入或粘贴要翻译的内容" aria-label="要翻译的内容"></textarea>');
  html.push('<div class="ta-foot"><span id="counter">0 / 500</span>');
  html.push('<button class="text-btn" type="button" id="clearBtn">清空</button></div>');
  html.push('<button class="btn" type="button" id="doBtn">翻译</button>');
  html.push('</section>');

  html.push('<div id="resultBox"></div>');

  html.push('<section class="card" aria-label="常用短语">');
  html.push('<div class="card-title">常用短语<span class="card-sub">点一下直接填进输入框</span></div>');
  html.push('<div class="cat-row" id="catRow">');
  for (var i = 0; i < PHRASE_CATEGORIES.length; i++) {
    var cat = PHRASE_CATEGORIES[i];
    html.push('<button class="cat-chip" type="button" data-cat="' + cat.key + '" aria-selected="' + (ui.cat === cat.key) + '">' + cat.emoji + ' ' + cat.name + '</button>');
  }
  html.push('</div>');
  html.push('<div class="phrase-list" id="phraseList"></div>');
  html.push('</section>');

  html.push('<p class="offline-note">无网络时自动使用离线短语包（' + phraseCount() + ' 条），紧急短句优先。</p>');
  html.push('</div>');
  root.innerHTML = html.join('');

  var ta = root.querySelector('#srcText');
  var counter = root.querySelector('#counter');
  var doBtn = root.querySelector('#doBtn');
  var resultBox = root.querySelector('#resultBox');
  var catRow = root.querySelector('#catRow');
  var phraseList = root.querySelector('#phraseList');
  var fromLang = root.querySelector('#fromLang');
  var toLang = root.querySelector('#toLang');

  function updateCounter() {
    var len = ta.value.length;
    counter.textContent = len + ' / 500';
  }

  function updateLangs() {
    fromLang.textContent = labelOf(ui.dir);
    toLang.textContent = labelOf(ui.dir === 'zh' ? 'en' : 'zh');
  }

  function renderResult() {
    var res = ui.result;
    if (!res) {
      resultBox.innerHTML = '';
      return;
    }
    var engine = res.engine && res.engine !== 'offline' ? '在线翻译' : '离线短语包';
    var engineClass = res.engine && res.engine !== 'offline' ? 'engine-tag model' : 'engine-tag';
    var out = [];
    out.push('<section class="card result-card" aria-label="翻译结果">');
    out.push('<div class="result-head"><span class="tag-label">' + labelOf(ui.dir === 'zh' ? 'en' : 'zh') + '译文</span>');
    out.push('<span class="' + engineClass + '">' + engine + '</span></div>');
    out.push('<p class="result-text">' + esc(res.text) + '</p>');
    if (res.note) out.push('<p class="result-note">' + esc(res.note) + '</p>');
    out.push('<div class="result-foot"><span class="muted">' + (res.matched ? '已匹配离线库' : '未收录，可联网再试') + '</span>');
    out.push('<button class="btn tiny" type="button" id="copyBtn">复制</button></div>');
    out.push('</section>');
    resultBox.innerHTML = out.join('');
    var copyBtn = resultBox.querySelector('#copyBtn');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () { ctx.copy(res.text); });
    }
  }

  function renderPhrases() {
    var list = quickPhrases(ui.cat);
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      var src = ui.dir === 'zh' ? item.zh : item.en;
      var dst = ui.dir === 'zh' ? item.en : item.zh;
      out.push('<button class="phrase" type="button" data-src="' + esc(src) + '">');
      out.push('<span class="p-zh">' + esc(src) + '</span>');
      out.push('<span class="p-en">' + esc(dst) + '</span>');
      out.push('</button>');
    }
    phraseList.innerHTML = out.join('');
    phraseList.querySelectorAll('[data-src]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        ta.value = btn.dataset.src;
        updateCounter();
        run();
      });
    });
  }

  function setLoading(on) {
    ui.loading = on;
    doBtn.disabled = on;
    doBtn.textContent = on ? '翻译中…' : '翻译';
  }

  function run() {
    var text = ta.value.trim();
    if (!text) {
      ctx.toast('先输入要翻译的内容');
      ta.focus();
      return;
    }
    if (ui.loading) return;
    setLoading(true);
    var to = targetOf(ui.dir);
    ctx.api('/api/translate', { method: 'POST', body: { text: text, to: to } })
      .then(function (data) {
        ctx.setOffline(false);
        return data;
      })
      .catch(function () {
        ctx.setOffline(true);
        return translateOffline(text, to);
      })
      .then(function (data) {
        ui.result = data;
        ui.text = text;
        setLoading(false);
        renderResult();
      });
  }

  ta.value = ui.text || '';
  updateCounter();
  renderResult();
  renderPhrases();

  ta.addEventListener('input', updateCounter);
  ta.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      run();
    }
  });
  doBtn.addEventListener('click', run);

  root.querySelector('#clearBtn').addEventListener('click', function () {
    ta.value = '';
    ui.text = '';
    ui.result = null;
    updateCounter();
    renderResult();
    ta.focus();
  });

  root.querySelector('#swapBtn').addEventListener('click', function () {
    ui.dir = ui.dir === 'zh' ? 'en' : 'zh';
    if (ui.result && ui.result.text) {
      ta.value = ui.result.text;
      ui.text = ui.result.text;
      ui.result = null;
    }
    updateLangs();
    updateCounter();
    renderResult();
    renderPhrases();
    ctx.toast('已切换为' + labelOf(ui.dir === 'zh' ? 'zh' : 'en') + (ui.dir === 'zh' ? '→英文' : '→中文'));
  });

  catRow.querySelectorAll('[data-cat]').forEach(function (chip) {
    chip.addEventListener('click', function () {
      ui.cat = chip.dataset.cat;
      catRow.querySelectorAll('[data-cat]').forEach(function (other) {
        other.setAttribute('aria-selected', String(other.dataset.cat === ui.cat));
      });
      renderPhrases();
    });
  });
}
