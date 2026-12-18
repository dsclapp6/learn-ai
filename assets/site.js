/* BUSI 371 — shared script for the main site. Load it blocking in <head>:
   it sets light/dark before first paint and picks the direction of page transitions. */
(function () {
  var root = document.documentElement;
  try { if (localStorage.getItem('mode') === 'dark') root.dataset.mode = 'dark'; } catch (e) {}

  // the third dimension: going to a shallower path zooms out, anything else zooms in
  var depth = function (url) { return new URL(url).pathname.split('/').filter(Boolean).length; };
  window.addEventListener('pagereveal', function (e) {
    if (!e.viewTransition || !window.navigation || !navigation.activation) return;
    var from = navigation.activation.from, to = navigation.activation.entry;
    if (from && to && depth(to.url) < depth(from.url)) e.viewTransition.types.add('up');
  });

  document.addEventListener('DOMContentLoaded', function () {
    var btn = document.querySelector('.mode');
    if (!btn) return;
    var sync = function () {
      var dark = root.dataset.mode === 'dark';
      btn.setAttribute('aria-pressed', dark);
      btn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    };
    sync();
    btn.addEventListener('click', function () {
      var dark = root.dataset.mode !== 'dark';
      if (dark) root.dataset.mode = 'dark'; else delete root.dataset.mode;
      try { localStorage.setItem('mode', dark ? 'dark' : 'light'); } catch (e) {}
      sync();
      document.dispatchEvent(new CustomEvent('modechange', { detail: { dark: dark } }));
    });
  });
})();
