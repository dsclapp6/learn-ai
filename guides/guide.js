/* BUSI 371 — guide pages: copy buttons on code and prompts, and a light back button while the navy header is under it. */
(function () {
  var copyText = function (btn, text) {
    var done = function () {
      btn.classList.add('done'); btn.textContent = 'Copied';
      setTimeout(function () { btn.classList.remove('done'); btn.textContent = btn.dataset.label; }, 1600);
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, function () {});
    else {
      var t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
      document.body.appendChild(t); t.select();
      try { document.execCommand('copy'); done(); } catch (e) {}
      t.remove();
    }
  };
  var button = function (label) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'copy';
    b.textContent = label; b.dataset.label = label; return b;
  };

  // every code block gets a copy button
  document.querySelectorAll('.code').forEach(function (box) {
    var pre = box.querySelector('pre'); if (!pre) return;
    var b = button('Copy'); box.appendChild(b);
    b.addEventListener('click', function () { copyText(b, pre.innerText.replace(/\n$/, '')); });
  });

  // the prompt for Claude copies as plain "Goal: ..." lines
  document.querySelectorAll('.g-ask').forEach(function (ask) {
    var dl = ask.querySelector('dl'); if (!dl) return;
    var b = button('Copy prompt'); ask.appendChild(b);
    b.addEventListener('click', function () {
      var lines = [];
      dl.querySelectorAll('dt').forEach(function (dt) {
        var dd = dt.nextElementSibling;
        if (dd) lines.push(dt.textContent.trim() + ': ' + dd.textContent.trim().replace(/\s+/g, ' '));
      });
      copyText(b, lines.join('\n'));
    });
  });

  // back button turns light over the navy header
  var head = document.querySelector('.g-head');
  if (head && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (e) {
      document.body.classList.toggle('on-navy', e[0].isIntersecting);
    }, { rootMargin: '-40px 0px -100% 0px' }).observe(head);
  }
})();
