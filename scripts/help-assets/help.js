/* Optional search box for the help pages. The pages read fine without this file. */
(function () {
  'use strict';
  var box = document.getElementById('help-search');
  var input = document.getElementById('help-search-input');
  var list = document.getElementById('help-search-results');
  if (!box || !input || !list || !window.fetch) return;

  var root = document.body.getAttribute('data-root') || './';
  var index = null;
  var loading = null;

  box.hidden = false;

  function load() {
    if (index) return Promise.resolve(index);
    if (!loading) {
      loading = fetch(root + 'search.json')
        .then(function (r) { return r.json(); })
        .then(function (data) { index = data; return data; })
        .catch(function () { index = []; return index; });
    }
    return loading;
  }

  function snippet(text, words) {
    var lower = text.toLowerCase();
    var at = -1;
    for (var i = 0; i < words.length && at < 0; i++) at = lower.indexOf(words[i]);
    if (at < 0) return text.slice(0, 110);
    var start = Math.max(0, at - 40);
    return (start ? '...' : '') + text.slice(start, start + 120) + '...';
  }

  function search(query) {
    var words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    var hits = [];
    index.forEach(function (page) {
      var title = page.title.toLowerCase();
      var text = page.text.toLowerCase();
      var score = 0;
      for (var i = 0; i < words.length; i++) {
        var inTitle = title.indexOf(words[i]) >= 0;
        var inText = text.indexOf(words[i]) >= 0;
        if (!inTitle && !inText) return;
        score += (inTitle ? 10 : 0) + (inText ? 1 : 0);
      }
      hits.push({ page: page, score: score });
    });
    hits.sort(function (a, b) { return b.score - a.score; });
    return hits.slice(0, 8).map(function (h) { return { page: h.page, words: words }; });
  }

  function show(results) {
    list.textContent = '';
    if (!results) return;
    if (!results.length) {
      var none = document.createElement('li');
      var p = document.createElement('a');
      p.href = '#';
      p.textContent = 'No pages match. Try a shorter word.';
      p.addEventListener('click', function (e) { e.preventDefault(); });
      none.appendChild(p);
      list.appendChild(none);
      return;
    }
    results.forEach(function (r) {
      var li = document.createElement('li');
      var a = document.createElement('a');
      a.href = root + r.page.url;
      var strong = document.createElement('strong');
      strong.textContent = r.page.title;
      var small = document.createElement('small');
      small.textContent = snippet(r.page.text, r.words);
      a.appendChild(strong);
      a.appendChild(small);
      li.appendChild(a);
      list.appendChild(li);
    });
  }

  input.addEventListener('input', function () {
    var q = input.value.trim();
    if (q.length < 2) { show(null); return; }
    load().then(function () {
      if (input.value.trim() === q) show(search(q));
    });
  });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { input.value = ''; show(null); }
  });
  document.addEventListener('click', function (e) {
    if (!box.contains(e.target)) show(null);
  });
})();
