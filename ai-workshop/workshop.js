/* AI Workshop decks: a grid of parts (x) and slides (y).
   - Side to side: native scroll-snap for swipes, a scripted ease for clicks and keys.
   - Up and down: every slide snaps, one per swipe.
   - Pushing on past the last slide of a part carries you to the next part; past the first, back to the previous.
   - Presenting: PageDown / Space / ↓ steps through every slide in order, PageUp / ↑ steps back; ← → jump between parts. */
(function () {
  'use strict';
  var root = document.documentElement, body = document.body;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)');
  var track = document.getElementById('track');
  var xnav = document.querySelector('.xnav');
  var ynav = document.querySelector('.ynav');
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

  // ---------- the snap curve: cubic-bezier(.16, 1, .3, 1) ----------
  function bezier(x1, y1, x2, y2) {
    var cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
    var cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    return function (x) {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      var t = x;
      for (var i = 0; i < 8; i++) {
        var d = ((ax * t + bx) * t + cx) * t - x;
        if (Math.abs(d) < 1e-6) break;
        var s = (3 * ax * t + 2 * bx) * t + cx;
        if (Math.abs(s) < 1e-6) break;
        t -= d / s;
      }
      return ((ay * t + by) * t + cy) * t;
    };
  }
  var snap = bezier(.16, 1, .3, 1);
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var el = function (tag, cls) { var e = document.createElement(tag); if (cls) e.className = cls; return e; };
  var smooth = function () { return reduce.matches ? 'auto' : 'smooth'; };
  var ARROW = '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M2 9h13M10 4l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';

  // ---------- read the parts and slides from the page ----------
  var S = [].slice.call(track.querySelectorAll(':scope > .part')).map(function (part, i) {
    part.tabIndex = -1;
    part.setAttribute('aria-label', part.dataset.nav);
    return {
      i: i, part: part, id: part.id, nav: part.dataset.nav, num: part.dataset.num, min: part.dataset.min,
      panels: [].slice.call(part.querySelectorAll(':scope > .panel'))
    };
  });
  var LAST = S.length - 1;

  // the first slide of every part is its navy title slide; numbered parts get their kicker
  S.forEach(function (s) {
    var first = s.panels[0];
    first.classList.add('opener', 'navy', 'blueprint');
    if (!s.num) return;
    var k = el('p', 'kicker');
    k.innerHTML = '<span></span><span></span><span></span>';
    k.children[0].textContent = pad(s.num);
    k.children[1].textContent = s.nav;
    k.children[2].textContent = s.min + ' min';
    first.querySelector(':scope > .in').prepend(k);
  });

  // stagger the entrance of each slide's pieces
  S.forEach(function (s) {
    s.panels.forEach(function (p) {
      var inner = p.querySelector(':scope > .in');
      if (inner) [].forEach.call(inner.children, function (c, j) { c.style.setProperty('--i', j); });
      [].forEach.call(p.querySelectorAll('.steps li'), function (li, j) { li.style.setProperty('--k', j); });
    });
  });

  // "next" at the foot of every part; the last part points wherever the page says
  S.forEach(function (s, i) {
    var a = el('a', 'next'), last = s.panels[s.panels.length - 1];
    var href = i < LAST ? '#' + S[i + 1].id : track.dataset.endHref || '/';
    var text = i < LAST ? S[i + 1].nav : track.dataset.endLabel || 'Home';
    a.href = href;
    a.innerHTML = '<span class="label">Next</span><span class="t"></span>' + ARROW;
    a.querySelector('.t').textContent = text;
    last.append(a);
  });

  // ---------- top bar (x) ----------
  var row = el('div', 'row'), items = [];
  S.forEach(function (s) {
    var a = el('a', 'item' + (s.num ? '' : ' lead')), inner = el('span');
    a.href = '#' + s.id;
    if (s.num) { var n = el('span', 'n'); n.textContent = s.num; inner.append(n); }
    inner.append(document.createTextNode(s.nav));
    a.append(inner);
    row.append(a);
    items.push(a);
  });
  var mark = el('span', 'mark');
  row.append(mark);
  xnav.append(row);

  var geo = [];
  function measure() {
    geo = items.map(function (a) { var t = a.firstElementChild; return { x: t.offsetLeft, w: t.offsetWidth }; });
  }
  function placeMark(f) {
    if (!geo.length) return;
    var i = clamp(Math.floor(f), 0, LAST), t = clamp(f - i, 0, 1);
    var a = geo[i], b = geo[Math.min(LAST, i + 1)];
    mark.style.setProperty('--x', (a.x + (b.x - a.x) * t) + 'px');
    mark.style.setProperty('--w', a.w + (b.w - a.w) * t);
  }

  // ---------- left rail (y) ----------
  var railLinks = [], railTimer = 0;
  function buildRail(s) {
    var ul = el('ul');
    s.panels.forEach(function (p, k) {
      var li = el('li'), a = el('a');
      a.href = '#' + s.id + (k ? '/' + p.dataset.id : '');
      a.textContent = p.dataset.label;
      li.append(a);
      ul.append(li);
    });
    return ul;
  }
  function showRail(s, instant) {
    var ul = buildRail(s), old = ynav.firstElementChild;
    clearTimeout(railTimer);
    var put = function () {
      ynav.replaceChildren(ul);
      railLinks = [].slice.call(ul.querySelectorAll('a'));
      markPanel(true);
    };
    if (!old || instant || reduce.matches) { put(); return; }
    old.classList.add('swap');
    railTimer = setTimeout(function () {
      ul.classList.add('swap');
      put();
      void ul.offsetWidth;
      ul.classList.remove('swap');
    }, 170);
  }

  // ---------- where we are ----------
  var cur = -1, panelIdx = 0, driving = false, anim = 0;
  var atTop = function (p) { return p.scrollTop <= 2; };
  var atBottom = function (p) { return p.scrollTop + p.clientHeight >= p.scrollHeight - 2; };
  var edgeSince = 0, edge = '';   // when we arrived at the top or bottom of the current part
  function noteEdge() {
    var p = S[cur] && S[cur].part;
    if (!p) return;
    var e = atBottom(p) ? (atTop(p) ? 'both' : 'bottom') : atTop(p) ? 'top' : '';
    if (e !== edge) { edge = e; edgeSince = performance.now(); }
  }

  function setPart(i, instant) {
    if (i === cur) return;
    cur = i;
    items.forEach(function (a, k) {
      a.classList.toggle('on', k === i);
      if (k === i) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    });
    measure();
    panelIdx = -1;
    showRail(S[i], instant);
    var g = geo[i];
    xnav.scrollTo({ left: row.offsetLeft + g.x + g.w / 2 - xnav.clientWidth / 2, behavior: instant ? 'auto' : smooth() });
    resetPull();
    edge = ''; noteEdge();
    markPanel();
  }

  function markPanel(force) {
    var s = S[cur];
    if (!s) return;
    var p = s.part, y = p.scrollTop + p.clientHeight * .4, k = 0;
    s.panels.forEach(function (el, j) { if (el.offsetTop <= y) k = j; });
    if (atBottom(p)) k = s.panels.length - 1;
    body.classList.toggle('tone-navy', s.panels[k].classList.contains('navy'));
    if (k === panelIdx && !force) return;
    panelIdx = k;
    railLinks.forEach(function (a, j) {
      a.classList.toggle('on', j === k);
      if (j === k) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    });
    // on small screens the rail is a row: keep the current one in view
    var on = railLinks[k];
    if (on && ynav.scrollWidth > ynav.clientWidth + 1) {
      ynav.scrollTo({ left: on.offsetLeft - ynav.clientWidth / 2 + on.offsetWidth / 2, behavior: smooth() });
    }
    var h = '#' + s.id + (k ? '/' + s.panels[k].dataset.id : '');
    if (location.hash !== h) history.replaceState(null, '', h);
  }

  // ---------- moving side to side ----------
  // opts.panel: which slide of the new part to show (default: its first)
  function go(i, opts) {
    opts = opts || {};
    i = clamp(i, 0, LAST);
    var s = S[i];
    if (i !== cur || opts.panel != null) {
      var k = clamp(opts.panel == null ? 0 : opts.panel, 0, s.panels.length - 1);
      s.part.scrollTop = s.panels[k].offsetTop;
    }
    var target = i * track.clientWidth;
    cancelAnimationFrame(anim);
    if (opts.instant || reduce.matches || Math.abs(track.scrollLeft - target) < 1) {
      track.scrollLeft = target;
      setPart(i, opts.instant);
      placeMark(i);
      settle();
      return;
    }
    driving = true;
    track.classList.add('driving');
    setPart(i);
    var from = track.scrollLeft, dist = target - from, pages = Math.abs(dist) / track.clientWidth;
    var dur = Math.min(1100, 680 + 110 * Math.max(0, pages - 1)), t0 = performance.now();
    var step = function (now) {
      var t = Math.min(1, (now - t0) / dur);
      track.scrollLeft = from + dist * snap(t);
      if (t < 1) anim = requestAnimationFrame(step); else settle();
    };
    anim = requestAnimationFrame(step);
  }
  function settle() {
    cancelAnimationFrame(anim);
    driving = false;
    track.classList.remove('driving');
    var s = S[cur];
    if (!s) return;
    if (!document.activeElement || !document.activeElement.closest('button')) s.part.focus({ preventScroll: true });
    edge = ''; noteEdge();
    markPanel();
    rewind();
  }
  // parts out of view go back to their first slide, so arriving sideways always starts at the top
  function rewind() {
    S.forEach(function (s, j) { if (j !== cur && s.part.scrollTop) s.part.scrollTop = 0; });
  }

  var rafX = 0, idleX = 0;
  track.addEventListener('scroll', function () {
    clearTimeout(idleX);
    idleX = setTimeout(function () {
      if (!driving && Math.abs(track.scrollLeft - cur * track.clientWidth) < 2) rewind();
    }, 180);
    if (rafX) return;
    rafX = requestAnimationFrame(function () {
      rafX = 0;
      var f = track.scrollLeft / track.clientWidth;
      placeMark(f);
      if (!driving) setPart(clamp(Math.round(f), 0, LAST));
    });
  }, { passive: true });

  // ---------- moving up and down ----------
  S.forEach(function (s, i) {
    var raf = 0;
    s.part.addEventListener('scroll', function () {
      if (i !== cur || raf) return;
      raf = requestAnimationFrame(function () {
        raf = 0;
        markPanel();
        noteEdge();
        if (!edge) resetPull();
      });
    }, { passive: true });
  });

  // one slide forward or back, in order across parts (wheel, keys, clickers)
  var want = null;
  function slideNow() {
    return want && want.part === cur && performance.now() - want.t < 700 ? want.k : panelIdx;
  }
  function stepSlide(dir) {
    var s = S[cur], nk = slideNow() + dir;
    if (nk >= 0 && nk < s.panels.length) {
      want = { part: cur, k: nk, t: performance.now() };
      s.part.scrollTo({ top: s.panels[nk].offsetTop, behavior: smooth() });
    } else if (dir > 0 && cur < LAST) {
      want = null; go(cur + 1, { panel: 0 });
    } else if (dir < 0 && cur > 0) {
      want = null; go(cur - 1, { panel: S[cur - 1].panels.length - 1 });
    }
  }

  // ---------- past either end of a part: a line fills along that edge ----------
  var pulls = { '1': el('div', 'pull down'), '-1': el('div', 'pull up') }, pullTimer = 0;
  body.append(pulls['1'], pulls['-1']);
  function setPull(dir, v, live) {
    var bar = pulls[dir], other = pulls[-dir];
    bar.style.setProperty('--p', v);
    bar.classList.toggle('live', !!live);
    other.style.setProperty('--p', 0);
  }
  function resetPull() {
    clearTimeout(pullTimer);
    ['1', '-1'].forEach(function (d) { pulls[d].classList.remove('live'); pulls[d].style.setProperty('--p', 0); });
  }
  // can we leave the current part in this direction right now? (touch)
  function canLeave(dir) {
    var p = S[cur].part;
    return dir > 0 ? cur < LAST && atBottom(p) : cur > 0 && atTop(p);
  }
  function leave(dir) {
    resetPull();
    if (dir > 0) go(cur + 1, { panel: 0 });
    else go(cur - 1, { panel: S[cur - 1].panels.length - 1 });
  }

  // ---------- wheel and trackpad: one swipe, one step ----------
  // A swipe moves one slide (up/down) or one part (sideways). The rest of that swipe, its momentum
  // included, is spent; a new swipe starts after a pause or when the deltas jump up again.
  // Leaving a part from its first or last slide takes a slightly longer push, shown by the edge line.
  var STEP = 36, CROSS = 150, QUIET = 180;
  var g = { axis: '', dir: 0, acc: 0, fired: false, last: 0, lastAbs: 0, firedAt: 0 };
  // a slide taller than the screen scrolls normally until its edge
  function insideTall(dir) {
    var s = S[cur], p = s.panels[panelIdx], part = s.part;
    if (!p || p.offsetHeight <= part.clientHeight + 4) return false;
    var top = p.offsetTop, bottom = top + p.offsetHeight;
    return dir > 0 ? part.scrollTop + part.clientHeight < bottom - 2 : part.scrollTop > top + 2;
  }
  track.addEventListener('wheel', function (e) {
    if (e.ctrlKey) return;   // pinch zoom
    var unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? innerHeight : 1;
    var dx = e.deltaX * unit, dy = e.deltaY * unit;
    if (e.shiftKey && !dx) { dx = dy; dy = 0; }
    var axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    var d = axis === 'x' ? dx : dy, abs = Math.abs(d), dir = d > 0 ? 1 : -1;
    if (!abs) return;
    if (axis === 'y' && !driving && insideTall(dir)) { g.last = 0; return; }
    e.preventDefault();

    var now = performance.now();
    var fresh = now - g.last > QUIET || axis !== g.axis || dir !== g.dir ||
      (g.fired && now - g.firedAt > 300 && abs > 12 && abs > g.lastAbs * 1.6);
    g.last = now; g.lastAbs = abs;
    if (fresh) { g.axis = axis; g.dir = dir; g.acc = 0; g.fired = false; }
    if (g.fired) return;
    g.acc += abs;

    var crossing = axis === 'y' && (dir > 0 ? slideNow() === S[cur].panels.length - 1 : slideNow() === 0);
    if (crossing && (dir > 0 ? cur === LAST : cur === 0)) { g.fired = true; return; }   // nothing beyond
    var need = crossing ? CROSS : STEP;
    if (crossing) {
      setPull(dir, Math.min(1, g.acc / need), true);
      clearTimeout(pullTimer);
      pullTimer = setTimeout(resetPull, 260);
    }
    if (g.acc < need) return;
    g.fired = true; g.firedAt = now;
    resetPull();
    if (axis === 'x') { if (cur + dir >= 0 && cur + dir <= LAST) go(cur + dir); }
    else stepSlide(dir);
  }, { passive: false });

  var PULL_TOUCH = 90, ty = null, tx = 0, tdir = 0, tpull = 0;
  track.addEventListener('touchstart', function (e) {
    if (driving) settle();
    ty = null;
    if (e.touches.length !== 1) return;
    var p = S[cur].part;
    if (!atTop(p) && !atBottom(p)) return;
    ty = e.touches[0].clientY; tx = e.touches[0].clientX; tdir = 0; tpull = 0;
  }, { passive: true });
  track.addEventListener('touchmove', function (e) {
    if (ty == null) return;
    var dy = ty - e.touches[0].clientY, dx = Math.abs(tx - e.touches[0].clientX);
    if (dx > Math.abs(dy)) { ty = null; resetPull(); return; }
    var dir = dy > 0 ? 1 : -1;
    if (!canLeave(dir)) { tpull = 0; setPull(dir, 0); return; }
    tdir = dir; tpull = Math.abs(dy);
    setPull(dir, Math.min(1, tpull / PULL_TOUCH), true);
  }, { passive: true });
  track.addEventListener('touchend', function () {
    if (ty == null) return;
    ty = null;
    var go_on = tpull >= PULL_TOUCH && tdir;
    resetPull();
    if (go_on) leave(tdir);
  }, { passive: true });

  // ---------- links, keys, address ----------
  function parse(h) {
    h = decodeURIComponent(String(h || '').replace(/^#/, ''));
    var bits = h.split('/'), i = -1;
    S.forEach(function (s, j) { if (s.id === bits[0]) i = j; });
    if (i < 0) return null;
    var k = 0;
    if (bits[1]) S[i].panels.forEach(function (p, j) { if (p.dataset.id === bits[1]) k = j; });
    return { i: i, k: k };
  }
  function navigate(h, instant) {
    var r = parse(h);
    if (!r) return false;
    var s = S[r.i];
    if (r.i === cur && !instant) s.part.scrollTo({ top: s.panels[r.k].offsetTop, behavior: smooth() });
    else go(r.i, { panel: r.k, instant: instant });
    return true;
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest('a[href^="#"]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    if (parse(a.getAttribute('href'))) { e.preventDefault(); navigate(a.getAttribute('href')); }
  });
  addEventListener('hashchange', function () { navigate(location.hash); });
  addEventListener('keydown', function (e) {
    if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return;
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
    var k = e.key, onButton = e.target.closest && e.target.closest('button, a');
    if (k === 'ArrowRight') { e.preventDefault(); go(cur + 1); }
    else if (k === 'ArrowLeft') { e.preventDefault(); go(cur - 1); }
    else if (k === 'PageDown' || k === 'ArrowDown' || (k === ' ' && !e.shiftKey && !onButton)) { e.preventDefault(); stepSlide(1); }
    else if (k === 'PageUp' || k === 'ArrowUp' || (k === ' ' && e.shiftKey && !onButton)) { e.preventDefault(); stepSlide(-1); }
    else if (k === 'Home') { e.preventDefault(); go(0, { panel: 0 }); }
    else if (k === 'End') { e.preventDefault(); go(LAST, { panel: S[LAST].panels.length - 1 }); }
  });
  addEventListener('resize', function () {
    track.scrollLeft = cur * track.clientWidth;
    var s = S[cur];
    if (s && s.panels[panelIdx]) s.part.scrollTop = s.panels[panelIdx].offsetTop;
    measure();
    placeMark(cur);
  });

  // ---------- small interactives (the presenter clicks these) ----------
  // polar bear
  document.querySelectorAll('.reveal-btn').forEach(function (b) {
    b.addEventListener('click', function () {
      var r = document.getElementById(b.getAttribute('aria-controls'));
      r.hidden = false;
      b.setAttribute('aria-expanded', 'true');
      b.hidden = true;
    });
  });

  // AI or code?
  document.querySelectorAll('.vote button').forEach(function (b) {
    b.addEventListener('click', function () {
      if (b.classList.contains('done')) return;
      b.textContent = b.dataset.a;
      b.classList.add('done');
      if (b.dataset.a === 'AI') b.classList.add('ai');
    });
  });

  // memory game: each round adds three numbers and hides the ones before
  var game = document.querySelector('.game');
  if (game) {
    var gRow = game.querySelector('.rounds-row'), gBtn = game.querySelector('.btn'), lesson = document.querySelector('.game-lesson');
    var ROUNDS = 5, rounds = [], r = -1, phase = 'idle';
    var two = function () { return String(10 + Math.floor(Math.random() * 90)); };
    var draw = function () {
      gRow.replaceChildren.apply(gRow, rounds.slice(0, r + 1).map(function (g, j) {
        var live = phase === 'play' && j === r, shown = live || phase === 'reveal';
        var d = el('div', 'g' + (shown ? '' : ' hidden') + (live ? ' now' : ''));
        g.forEach(function (n) { var sp = el('span'); sp.textContent = shown ? n : '••'; d.append(sp); });
        return d;
      }));
    };
    gBtn.addEventListener('click', function () {
      if (phase === 'idle' || phase === 'reveal') {
        rounds = Array.from({ length: ROUNDS }, function () { return [two(), two(), two()]; });
        r = 0; phase = 'play'; lesson.hidden = true;
      } else if (phase === 'play' && r < ROUNDS - 1) {
        r++;
      } else if (phase === 'play') {
        phase = 'recall';
      } else if (phase === 'recall') {
        phase = 'reveal'; lesson.hidden = false;
      }
      gBtn.textContent = phase === 'play' ? (r < ROUNDS - 1 ? 'Next' : 'Hide them') : phase === 'recall' ? 'Reveal' : 'Play again';
      draw();
    });
  }

  // ---------- entrances ----------
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('seen'); io.unobserve(en.target); } });
  }, { threshold: .2 });
  S.forEach(function (s) { s.panels.forEach(function (p) { io.observe(p); }); });

  // ---------- start where the address says ----------
  var start = parse(location.hash) || { i: 0, k: 0 };
  measure();
  navigate('#' + S[start.i].id + (start.k ? '/' + S[start.i].panels[start.k].dataset.id : ''), true);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { measure(); placeMark(cur); });
})();
