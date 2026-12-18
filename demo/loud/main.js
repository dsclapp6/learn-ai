/* LOUD: scroll-driven motion. No libraries. */
(() => {
  const reduceMQ = matchMedia('(prefers-reduced-motion: reduce)');
  const narrowMQ = matchMedia('(max-width: 800px)');
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

  const hero = $('.hero');
  const heroWord = $('.hero-word .fit-in');
  const lineup = $('.lineup');
  const track = $('.lineup-track');
  const stages = $$('.stage');
  const tkHead = $('.tk-head span');
  const marquees = $$('.marquee').map((el) => ({
    el,
    track: $('.mq-track', el),
    speed: parseFloat(el.dataset.speed) || 1,
    unit: 0,
    x: 0,
  }));

  let vw = innerWidth, vh = innerHeight;
  let hscroll = false;

  /* fit giant words to the width (and height, for the hero) */
  function fit() {
    $$('.fit').forEach((el) => {
      const inner = $('.fit-in', el);
      el.style.fontSize = '100px';
      const cs = getComputedStyle(el);
      const availW = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      let fs = (100 * availW) / inner.offsetWidth;
      if (el.classList.contains('hero-word')) {
        const availH = el.clientHeight;
        if (availH > 0) fs = Math.min(fs, (100 * availH) / inner.offsetHeight);
      }
      el.style.fontSize = fs.toFixed(2) + 'px';
    });
  }

  /* marquee: repeat content so the loop never shows a gap */
  function buildMarquees() {
    marquees.forEach((m) => {
      if (!m.src) m.src = m.track.innerHTML;
      m.track.innerHTML = m.src;
      const w = m.track.scrollWidth || 1;
      const reps = Math.max(1, Math.ceil((vw * 1.2) / w));
      const unit = m.src.repeat(reps);
      m.track.innerHTML = unit + unit;
      m.track.querySelectorAll('span, i').forEach((n, i) => { if (i >= m.track.children.length / 2) n.setAttribute('aria-hidden', 'true'); });
      m.unit = m.track.scrollWidth / 2;
      m.x = m.speed < 0 ? -m.unit : 0;
    });
  }

  function layoutLineup() {
    hscroll = !reduceMQ.matches && !narrowMQ.matches;
    if (hscroll) {
      lineup.style.setProperty('--lineup-h', track.scrollWidth - vw + vh + 'px');
    } else {
      lineup.style.removeProperty('--lineup-h');
      track.style.transform = '';
    }
  }

  function layout() {
    vw = innerWidth; vh = innerHeight;
    fit();
    buildMarquees();
    layoutLineup();
    frame(performance.now(), true);
  }

  /* ---------- per-frame scroll effects ---------- */
  let lastY = scrollY, lastT = performance.now(), vel = 0, raf = 0;

  function frame(now, force) {
    const dt = Math.min(64, now - lastT || 16);
    lastT = now;
    const y = scrollY;
    const instant = (y - lastY) / dt; // px per ms
    lastY = y;
    vel += (instant - vel) * 0.12;
    const skew = clamp(vel * 3.2, -9, 9);

    if (reduceMQ.matches) return;

    // hero: the word stretches upward and leans as the page slides over it
    const hp = clamp(y / vh);
    hero.style.visibility = y > vh * 1.5 ? 'hidden' : '';
    heroWord.style.setProperty('--hs', (1 + hp * 0.55).toFixed(4));
    heroWord.style.setProperty('--hk', (-hp * 9).toFixed(3) + 'deg');

    // marquees: constant drift, kicked by scroll speed, skewed by velocity
    marquees.forEach((m) => {
      const r = m.el.getBoundingClientRect();
      if (r.bottom < -50 || r.top > vh + 50) return;
      const boost = 1 + Math.abs(vel) * 6;
      const dir = vel < -0.05 ? -1 : 1; // scrolling up runs it backwards
      m.x -= m.speed * 0.09 * dt * boost * dir;
      if (m.x <= -m.unit) m.x += m.unit;
      if (m.x > 0) m.x -= m.unit;
      m.track.style.transform = `translate3d(${m.x.toFixed(2)}px,0,0) skewX(${(-skew).toFixed(2)}deg)`;
    });

    // line-up: vertical scroll drives the horizontal track
    if (hscroll) {
      const r = lineup.getBoundingClientRect();
      const dist = r.height - vh;
      const p = clamp(-r.top / dist);
      track.style.transform = `translate3d(${(-p * (track.scrollWidth - vw)).toFixed(2)}px,0,0) skewX(${(-skew * 0.35).toFixed(2)}deg)`;
    }

    // stages: each card shrinks and dims as the next one covers it; the art turns
    stages.forEach((s, i) => {
      const r = s.getBoundingClientRect();
      const inner = s.firstElementChild;
      const next = stages[i + 1];
      let q = 0;
      if (next) q = clamp(1 - next.getBoundingClientRect().top / vh);
      inner.style.setProperty('--s', (1 - q * 0.1).toFixed(4));
      inner.style.setProperty('--dim', (q * 0.3).toFixed(3));
      const enter = clamp(1 - r.top / vh);
      const art = s.querySelector('.st-art');
      art.style.setProperty('--rot', ((enter - 1) * 40 + q * 30 + (i === 0 ? 12 : 0)).toFixed(2) + 'deg');
    });

    // tickets heading: slides in from the right as it rises
    const th = tkHead.parentElement.getBoundingClientRect();
    if (th.bottom > -100 && th.top < vh + 100) {
      const p = clamp((vh - th.top) / (vh * 0.75));
      tkHead.style.setProperty('--tx', ((1 - p) * 38).toFixed(2) + 'vw');
      tkHead.style.setProperty('--tk', (-(1 - p) * 14 - skew * 0.5).toFixed(2) + 'deg');
    }

    if (!force) raf = requestAnimationFrame(frame);
  }

  function start() {
    cancelAnimationFrame(raf);
    if (!reduceMQ.matches) raf = requestAnimationFrame(frame);
  }

  /* ---------- count-up numbers ---------- */
  function countUp(el) {
    const end = +el.dataset.count;
    const pad = +el.dataset.pad || 0;
    const suf = el.dataset.suffix || '';
    const show = (v) => { el.textContent = String(v).padStart(pad, '0') + suf; };
    if (reduceMQ.matches) return show(end);
    const t0 = performance.now(), dur = 1100;
    const step = (t) => {
      const k = clamp((t - t0) / dur);
      show(Math.round(end * (1 - Math.pow(1 - k, 4))));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  const nums = $$('[data-count]');
  if ('IntersectionObserver' in window && !reduceMQ.matches) {
    nums.forEach((n) => { n.textContent = String(0).padStart(+n.dataset.pad || 0, '0') + (n.dataset.suffix || ''); });
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { countUp(e.target); io.unobserve(e.target); } });
    }, { threshold: 0.5 });
    nums.forEach((n) => io.observe(n));
  }

  /* ---------- boot ---------- */
  let rt = 0;
  addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => { if (innerWidth !== vw || Math.abs(innerHeight - vh) > 120) layout(); }, 120);
  });
  const onMode = () => { layout(); start(); };
  reduceMQ.addEventListener('change', onMode);
  narrowMQ.addEventListener('change', onMode);

  layout();
  start();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
})();
