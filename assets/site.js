/* 张志爱的站 · shared behaviour */
(function () {
  var root = document.documentElement;
  var STORAGE_KEY = 'zzl-theme';

  function systemTheme() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  function apply(pref) {
    var resolved = pref === 'system' ? systemTheme() : pref;
    root.dataset.theme = resolved;
    root.dataset.themePref = pref;
    document.querySelectorAll('[data-theme-choice]').forEach(function (btn) {
      btn.classList.toggle('selected', btn.dataset.themeChoice === pref);
      btn.setAttribute('aria-pressed', btn.dataset.themeChoice === pref ? 'true' : 'false');
    });
    var label = document.querySelector('[data-theme-label]');
    if (label) label.textContent = pref === 'system' ? '跟随系统' : pref === 'light' ? '浅色' : '深色';
  }

  var pref = localStorage.getItem(STORAGE_KEY) || 'dark';
  apply(pref);

  document.addEventListener('click', function (e) {
    var trigger = e.target.closest('[data-theme-toggle]');
    var menu = document.getElementById('themeMenu');
    if (trigger && menu) {
      menu.classList.toggle('open');
      trigger.setAttribute('aria-expanded', menu.classList.contains('open') ? 'true' : 'false');
      return;
    }
    var choice = e.target.closest('[data-theme-choice]');
    if (choice) {
      pref = choice.dataset.themeChoice;
      localStorage.setItem(STORAGE_KEY, pref);
      apply(pref);
      if (menu) menu.classList.remove('open');
      return;
    }
    if (menu && !e.target.closest('.theme-wrap')) {
      menu.classList.remove('open');
    }
  });

  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', function () {
      if ((localStorage.getItem(STORAGE_KEY) || 'dark') === 'system') apply('system');
    });
  }

  // 首页搜索过滤
  var params = new URLSearchParams(location.search);
  var q = (params.get('q') || '').trim();
  var input = document.querySelector('.search-form input');
  if (input && q) input.value = q;
  if (q) {
    var cards = document.querySelectorAll('[data-search]');
    var hits = 0;
    cards.forEach(function (card) {
      var match = card.dataset.search.toLowerCase().indexOf(q.toLowerCase()) !== -1;
      card.style.display = match ? '' : 'none';
      if (match) hits++;
    });
    var note = document.getElementById('searchNote');
    if (note) {
      note.classList.add('show');
      note.innerHTML = '搜索 <b>' + escapeHtml(q) + '</b>：找到 ' + hits + ' 条结果。 <a href="./index.html">清除搜索</a>';
    }
  }

  function escapeHtml(s) {
    return s.replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // 年份
  document.querySelectorAll('[data-year]').forEach(function (el) {
    el.textContent = new Date().getFullYear();
  });
})();
