/*
 * Renders the catalogue from projects.json and handles tabs, search, the
 * own/forks filter, sorting and the URL hash. No dependencies.
 *
 * index.html already contains the full list (written by tools/build.py), so
 * the page is complete without this script. With it, the list is rebuilt from
 * projects.json, which keeps the page right even if build.py was not re-run.
 * If the fetch fails (e.g. the page opened from file://), the built-in list stays.
 *
 * The markup produced here must match tools/build.py.
 */
(function () {
  'use strict';

  if (!window.fetch) return;
  fetch('projects.json')
    .then(function (res) { if (!res.ok) throw new Error(res.status); return res.json(); })
    .then(start, function () { /* keep the list already in the page */ });

  function start(data) {
  if (!data || !Array.isArray(data.projects)) return;

  var GITHUB = 'https://github.com/';
  var GO8 = 'https://go8.eu/app/';
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var SHOWS = ['all', 'own', 'forks'];
  var SORTS = ['own', 'updated', 'name'];
  var DEFAULTS = { cat: 'all', q: '', show: 'all', sort: 'own' };

  var categories = data.categories || [];
  var catLabel = {};
  categories.forEach(function (c) { catLabel[c.id] = c.label; });

  var projects = data.projects.map(function (p) {
    var label = catLabel[p.category] || p.category || '';
    return {
      p: p,
      fork: p.fork === true,
      label: label,
      haystack: [
        p.name, p.description, (p.tags || []).join(' '), p.language, p.license,
        p.upstream, label, p.fork ? 'fork' : 'own', p.archived ? 'archived' : ''
      ].filter(Boolean).join(' \n ').toLowerCase()
    };
  });

  var $ = function (id) { return document.getElementById(id); };
  var els = {
    lede: $('lede-counts'),
    featured: $('featured'),
    featuredGrid: $('featured-grid'),
    tabs: $('tabs'),
    search: $('search'),
    sort: $('sort'),
    panel: $('panel'),
    status: $('status'),
    clear: $('clear'),
    list: $('list')
  };
  var showInputs = Array.prototype.slice.call(document.querySelectorAll('input[name="show"]'));
  if (!els.list || !els.tabs || !els.search) return;

  var state = readLocation();

  /* ---------- small DOM helpers ---------- */

  function h(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        var value = attrs[key];
        if (value === null || value === undefined || value === false) return;
        if (key === 'class') node.className = value;
        else if (key === 'text') node.textContent = value;
        else node.setAttribute(key, value === true ? '' : value);
      });
    }
    for (var i = 2; i < arguments.length; i++) append(node, arguments[i]);
    return node;
  }

  function append(node, child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) child.forEach(function (c) { append(node, c); });
    else node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }

  /* Text with the search terms wrapped in <mark>. Returns an array of nodes. */
  function marked(text, terms) {
    var lower = text.toLowerCase();
    if (!terms.length || lower.length !== text.length) return [text];
    var ranges = [];
    terms.forEach(function (term) {
      var from = 0;
      var at;
      while ((at = lower.indexOf(term, from)) !== -1) {
        ranges.push([at, at + term.length]);
        from = at + term.length;
      }
    });
    if (!ranges.length) return [text];
    ranges.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    var out = [];
    var pos = 0;
    var start = ranges[0][0];
    var end = ranges[0][1];
    function flush() {
      if (start > pos) out.push(text.slice(pos, start));
      out.push(h('mark', { text: text.slice(start, end) }));
      pos = end;
    }
    for (var i = 1; i < ranges.length; i++) {
      if (ranges[i][0] <= end) {
        end = Math.max(end, ranges[i][1]);
      } else {
        flush();
        start = ranges[i][0];
        end = ranges[i][1];
      }
    }
    flush();
    if (pos < text.length) out.push(text.slice(pos));
    return out;
  }

  function monthYear(iso) {
    var m = /^(\d{4})-(\d{2})/.exec(iso || '');
    return m ? MONTHS[parseInt(m[2], 10) - 1] + ' ' + m[1] : '';
  }

  function plural(n, one, many) {
    return n + ' ' + (n === 1 ? one : many);
  }

  /* ---------- URL state ---------- */

  function readParams(text, into) {
    var params = new URLSearchParams(text);
    var cat = params.get('cat');
    var show = params.get('show');
    var sort = params.get('sort');
    if (cat !== null) into.cat = cat === 'all' || catLabel[cat] ? cat : 'all';
    if (params.get('q') !== null) into.q = params.get('q');
    if (show !== null) into.show = SHOWS.indexOf(show) !== -1 ? show : 'all';
    if (sort !== null) into.sort = SORTS.indexOf(sort) !== -1 ? sort : 'own';
    return into;
  }

  /* ?cat=…&q=… works for links typed by hand; the page itself writes the hash. */
  function readLocation() {
    var next = { cat: DEFAULTS.cat, q: DEFAULTS.q, show: DEFAULTS.show, sort: DEFAULTS.sort };
    readParams(location.search, next);
    readParams(location.hash.replace(/^#/, ''), next);
    return next;
  }

  function stateHash() {
    var params = new URLSearchParams();
    if (state.cat !== DEFAULTS.cat) params.set('cat', state.cat);
    if (state.q.trim()) params.set('q', state.q.trim());
    if (state.show !== DEFAULTS.show) params.set('show', state.show);
    if (state.sort !== DEFAULTS.sort) params.set('sort', state.sort);
    var text = params.toString();
    return text ? '#' + text : '';
  }

  function writeLocation() {
    var hash = stateHash();
    if (hash === location.hash || (!hash && !location.hash)) return;
    try {
      history.replaceState(null, '', location.pathname + hash);
    } catch (err) {
      location.hash = hash;
    }
  }

  /* ---------- filtering and sorting ---------- */

  function terms() {
    return state.q.toLowerCase().split(/\s+/).filter(Boolean);
  }

  /* Everything except the category, so the tab counts can show what each tab would hold. */
  function matchesQueryAndShow(item, words) {
    if (state.show === 'own' && item.fork) return false;
    if (state.show === 'forks' && !item.fork) return false;
    for (var i = 0; i < words.length; i++) {
      if (item.haystack.indexOf(words[i]) === -1) return false;
    }
    return true;
  }

  function byName(a, b) {
    return a.p.name.toLowerCase() < b.p.name.toLowerCase() ? -1 : a.p.name.toLowerCase() > b.p.name.toLowerCase() ? 1 : 0;
  }

  function byUpdated(a, b) {
    var x = a.p.updated || '';
    var y = b.p.updated || '';
    return x < y ? 1 : x > y ? -1 : byName(a, b);
  }

  function byOwnFirst(a, b) {
    if (a.fork !== b.fork) return a.fork ? 1 : -1;
    var fa = a.p.featured ? 0 : 1;
    var fb = b.p.featured ? 0 : 1;
    return fa - fb || byUpdated(a, b);
  }

  var sorters = { own: byOwnFirst, updated: byUpdated, name: byName };

  /* ---------- rendering ---------- */

  function renderEntry(item, words) {
    var p = item.p;
    var langLicense = [p.language, p.license].filter(Boolean).join(' \u00b7 ');
    return h('li', { class: 'entry' },
      h('div', { class: 'entry-head' },
        h('p', { class: 'entry-name' },
          h('a', { href: GITHUB + data.org + '/' + p.name }, marked(p.name, words)),
          item.fork && h('span', { class: 'flag flag-fork', text: 'Fork' }),
          p.archived && h('span', { class: 'flag flag-archived', text: 'Archived' })
        ),
        p.upstream && h('p', { class: 'entry-origin' },
          item.fork ? 'Fork of ' : 'Based on ',
          h('a', { href: GITHUB + p.upstream }, marked(p.upstream, words))
        )
      ),
      h('div', { class: 'entry-body' },
        h('p', { class: 'entry-desc' }, marked(p.description || '', words)),
        p.tags && p.tags.length > 0 && h('ul', { class: 'entry-tags', 'aria-label': 'Tags' },
          p.tags.map(function (tag) { return h('li', null, marked(tag, words)); })
        )
      ),
      h('ul', { class: 'entry-meta' },
        h('li', { class: 'cat cat-' + p.category, text: item.label }),
        p.go8 && h('li', null, h('a', { class: 'go8', href: GO8 + p.go8, text: 'Download from go8' })),
        langLicense && h('li', { text: langLicense }),
        p.updated && h('li', null, 'Updated ', h('time', { datetime: p.updated, text: monthYear(p.updated) })),
        p.stars > 0 && h('li', null,
          h('span', { 'aria-hidden': 'true', text: '\u2605' }),
          ' ' + p.stars,
          h('span', { class: 'visually-hidden', text: p.stars === 1 ? ' star' : ' stars' })
        )
      )
    );
  }

  function renderGroup(id, title, items, words) {
    return h('section', { class: 'group', 'aria-labelledby': id },
      h('h3', { class: 'group-title', id: id }, title, ' ', h('span', { class: 'count', text: String(items.length) })),
      h('ul', { class: 'entries' }, items.map(function (item) { return renderEntry(item, words); }))
    );
  }

  function renderFeatured() {
    if (!els.featuredGrid) return;
    var cards = projects.filter(function (item) { return item.p.featured; }).map(function (item) {
      var p = item.p;
      var f = p.featured;
      var repo = GITHUB + data.org + '/' + p.name;
      var title = f.title || p.name;
      return h('article', { class: 'feature' },
        f.image && h('a', { class: 'feature-shot', href: f.video || repo },
          h('img', { src: f.image, alt: f.imageAlt || '', width: '1920', height: '1080', loading: 'lazy', decoding: 'async' }),
          f.video && h('span', { class: 'feature-play', text: 'Watch the walkthrough' })
        ),
        h('div', { class: 'feature-text' },
          h('h3', null, h('a', { href: repo, text: title })),
          h('p', { text: f.summary || p.description || '' }),
          h('ul', { class: 'feature-links' },
            f.video && h('li', null, h('a', { href: f.video, text: 'Walkthrough video' })),
            (f.links || []).map(function (link) {
              return h('li', null, h('a', { href: link.url, text: link.label }));
            }),
            h('li', null, h('a', { href: repo, text: 'Source' }))
          )
        )
      );
    });
    els.featuredGrid.replaceChildren.apply(els.featuredGrid, cards);
  }

  function renderLede() {
    if (!els.lede) return;
    var forks = projects.filter(function (item) { return item.fork; }).length;
    els.lede.textContent = projects.length + ' public repositories: ' + (projects.length - forks) +
      ' started here and ' + plural(forks, 'fork', 'forks') + ' of other people\u2019s projects.';
  }

  function renderTabs(pool) {
    var counts = { all: pool.length };
    pool.forEach(function (item) { counts[item.p.category] = (counts[item.p.category] || 0) + 1; });
    var tabs = [{ id: 'all', label: 'All' }].concat(categories);
    var focused = document.activeElement && document.activeElement.parentNode === els.tabs
      ? document.activeElement.id : null;
    els.tabs.replaceChildren.apply(els.tabs, tabs.map(function (tab) {
      var selected = tab.id === state.cat;
      var count = counts[tab.id] || 0;
      return h('button', {
        type: 'button',
        role: 'tab',
        id: 'tab-' + tab.id,
        class: 'tab' + (count ? '' : ' is-empty'),
        'data-cat': tab.id,
        'aria-selected': selected ? 'true' : 'false',
        'aria-controls': 'panel',
        tabindex: selected ? '0' : '-1'
      }, tab.label, ' ', h('span', { class: 'tab-count', text: String(count) }));
    }));
    if (focused && $(focused)) $(focused).focus();
    els.panel.setAttribute('role', 'tabpanel');
    els.panel.setAttribute('aria-labelledby', 'tab-' + state.cat);
  }

  function render() {
    var words = terms();
    var pool = projects.filter(function (item) { return matchesQueryAndShow(item, words); });
    var shown = pool.filter(function (item) { return state.cat === 'all' || item.p.category === state.cat; });
    shown.sort(sorters[state.sort] || byOwnFirst);

    var filtered = state.cat !== 'all' || words.length > 0 || state.show !== 'all';

    renderTabs(pool);

    if (els.search.value !== state.q) els.search.value = state.q;
    if (els.sort) els.sort.value = state.sort;
    showInputs.forEach(function (input) { input.checked = input.value === state.show; });

    if (els.featured) els.featured.hidden = filtered;
    if (els.clear) els.clear.hidden = !filtered;
    if (els.status) {
      els.status.textContent = filtered
        ? shown.length + ' of ' + plural(projects.length, 'repository', 'repositories') + ' shown'
        : plural(projects.length, 'repository', 'repositories');
    }

    var nodes;
    if (!shown.length) {
      nodes = [h('div', { class: 'empty' },
        h('strong', { text: words.length ? 'Nothing matches \u201c' + state.q.trim() + '\u201d' : 'Nothing here' }),
        h('p', { text: 'Try another word, another tab, or clear the filters.' })
      )];
    } else if (state.sort === 'own' && state.show === 'all') {
      var own = shown.filter(function (item) { return !item.fork; });
      var forks = shown.filter(function (item) { return item.fork; });
      nodes = [];
      if (own.length) nodes.push(renderGroup('group-own', 'Own projects', own, words));
      if (forks.length) nodes.push(renderGroup('group-forks', 'Forks', forks, words));
    } else {
      nodes = [h('ul', { class: 'entries' }, shown.map(function (item) { return renderEntry(item, words); }))];
    }
    els.list.replaceChildren.apply(els.list, nodes);
  }

  function update(patch, keepUrl) {
    Object.keys(patch).forEach(function (key) { state[key] = patch[key]; });
    render();
    if (!keepUrl) writeLocation();
  }

  /* ---------- events ---------- */

  els.tabs.addEventListener('click', function (event) {
    var tab = event.target.closest('[role="tab"]');
    if (tab) update({ cat: tab.getAttribute('data-cat') });
  });

  /* Arrow keys move between tabs and select, as in the ARIA tabs pattern. */
  els.tabs.addEventListener('keydown', function (event) {
    var tabs = Array.prototype.slice.call(els.tabs.querySelectorAll('[role="tab"]'));
    var index = tabs.indexOf(document.activeElement);
    if (index === -1) return;
    var next = null;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    if (next === null) return;
    event.preventDefault();
    var id = tabs[next].id;
    update({ cat: tabs[next].getAttribute('data-cat') });
    var target = $(id);
    if (target) {
      target.focus();
      if (target.scrollIntoView) target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  });

  els.search.addEventListener('input', function () {
    update({ q: els.search.value });
  });

  els.search.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && els.search.value) {
      event.preventDefault();
      update({ q: '' });
    }
  });

  showInputs.forEach(function (input) {
    input.addEventListener('change', function () {
      if (input.checked) update({ show: input.value });
    });
  });

  if (els.sort) {
    els.sort.addEventListener('change', function () {
      update({ sort: els.sort.value });
    });
  }

  if (els.clear) {
    els.clear.addEventListener('click', function () {
      update({ cat: DEFAULTS.cat, q: DEFAULTS.q, show: DEFAULTS.show });
      els.search.focus();
    });
  }

  /* "/" jumps to the search box unless the reader is already typing somewhere. */
  document.addEventListener('keydown', function (event) {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
    var t = event.target;
    var tag = t && t.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
    event.preventDefault();
    els.search.focus();
    els.search.select();
  });

  /* Back/forward, or a hand-edited hash. A plain anchor such as #list changes nothing. */
  window.addEventListener('hashchange', function () {
    var hash = location.hash.replace(/^#/, '');
    if (hash && hash.indexOf('=') === -1) return;
    if (location.hash === stateHash()) return;
    state = readLocation();
    render();
  });

  renderLede();
  renderFeatured();
  render();
  }
})();
