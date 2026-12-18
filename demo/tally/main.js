(() => {
  const KEY = 'tally-demo';
  const CATS = [
    { id: 'housing', name: 'Housing', color: '#5b7c99' },
    { id: 'food', name: 'Food & dining', color: '#c08552' },
    { id: 'transport', name: 'Transport', color: '#7a9a6b' },
    { id: 'shopping', name: 'Shopping', color: '#a26d8f' },
    { id: 'fun', name: 'Entertainment', color: '#c7a64a' },
    { id: 'other', name: 'Other', color: '#8a8f94' }
  ];
  const catById = Object.fromEntries(CATS.map(c => [c.id, c]));
  const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
  const usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  const $ = id => document.getElementById(id);
  const pad = n => String(n).padStart(2, '0');
  const ym = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  const today = new Date();
  const todayISO = `${ym(today)}-${pad(today.getDate())}`;

  function seed() {
    const m = ym(today), max = today.getDate();
    const day = d => `${m}-${pad(Math.min(d, max))}`;
    const rows = [
      ['Rent · Linden Court Apts', 1450, 'housing', 1], ['Bayou Power & Light', 86.4, 'housing', 3],
      ['Harvest Lane Market', 112.37, 'food', 4], ['Cobalt Coffee', 6.75, 'food', 5],
      ['MetroRide pass', 45, 'transport', 2], ['Quickfill Gas', 41.2, 'transport', 8],
      ['Northwind Outfitters', 128.99, 'shopping', 7], ['Paper & Pine Books', 23.5, 'shopping', 10],
      ['Lumen Cinemas', 32, 'fun', 9], ['Streamly subscription', 15.99, 'fun', 1],
      ['Taqueria El Sol', 27.8, 'food', 11], ['Brightline Mobile', 55, 'other', 12]
    ];
    return { budget: 2600, entries: rows.map(([desc, amount, cat, d], i) => ({ id: 's' + i, desc, amount, cat, date: day(d) })) };
  }
  let state;
  try { state = JSON.parse(localStorage.getItem(KEY)); } catch { state = null; }
  if (!state || !Array.isArray(state.entries)) state = seed();
  const save = () => localStorage.setItem(KEY, JSON.stringify(state));
  save();

  let view = new Date(today.getFullYear(), today.getMonth(), 1);
  let newId = null;

  const form = $('add-form'), desc = $('desc'), amount = $('amount'), cat = $('cat'), date = $('date');
  cat.innerHTML = CATS.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
  const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function defaultDate() {
    return ym(view) === ym(today) ? todayISO : `${ym(view)}-01`;
  }

  function render() {
    const m = ym(view);
    $('month-label').textContent = view.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    if (!date.value || date.value.slice(0, 7) !== m) date.value = defaultDate();
    const list = state.entries.filter(e => e.date.slice(0, 7) === m)
      .sort((a, b) => b.date.localeCompare(a.date) || b.amount - a.amount);

    // entries
    $('entries').innerHTML = list.map(e => {
      const c = catById[e.cat] || catById.other;
      const d = new Date(e.date + 'T00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      return `<li data-id="${e.id}"${e.id === newId ? ' class="new"' : ''}>
        <span class="dot" style="background:${c.color}"></span>
        <div><div class="e-desc">${esc(e.desc)}</div><div class="e-meta">${d} · ${c.name}</div></div>
        <span class="e-amt num">${usd.format(e.amount)}</span>
        <button type="button" class="del" aria-label="Delete ${esc(e.desc)}">&times;</button></li>`;
    }).join('');
    newId = null;
    $('empty').hidden = list.length > 0;
    $('count').textContent = list.length ? `${list.length} ${list.length === 1 ? 'entry' : 'entries'}` : '';

    // summary
    const total = list.reduce((s, e) => s + e.amount, 0);
    const budget = state.budget;
    $('total').textContent = usd.format(total);
    if (document.activeElement !== $('budget')) $('budget').value = budget;
    const pct = budget > 0 ? Math.min(100, total / budget * 100) : 100;
    const over = total > budget;
    $('meter').style.width = pct + '%';
    $('meter').classList.toggle('over', over);
    const rem = $('remaining');
    rem.textContent = over ? `${usd.format(total - budget)} over budget` : `${usd.format(budget - total)} left`;
    rem.classList.toggle('over', over);

    // chart
    const by = CATS.map(c => ({ ...c, v: list.filter(e => e.cat === c.id).reduce((s, e) => s + e.amount, 0) }))
      .filter(c => c.v > 0).sort((a, b) => b.v - a.v);
    const svg = $('chart');
    if (!by.length) {
      svg.setAttribute('viewBox', '0 0 320 30');
      svg.innerHTML = `<text x="0" y="18" fill="#6b6e6b">Nothing to chart yet.</text>`;
    } else {
      const W = 320, rowH = 34, labelW = 110, valW = 62, maxV = by[0].v;
      svg.setAttribute('viewBox', `0 0 ${W} ${by.length * rowH}`);
      svg.innerHTML = by.map((c, i) => {
        const y = i * rowH, w = Math.max(3, (W - labelW - valW) * c.v / maxV);
        return `<text x="0" y="${y + 17}">${c.name}</text>
          <rect x="${labelW}" y="${y + 6}" width="${W - labelW - valW}" height="16" rx="4" fill="#f1f0ec"/>
          <rect class="bar" x="${labelW}" y="${y + 6}" width="${w}" height="16" rx="4" fill="${c.color}"/>
          <text x="${W}" y="${y + 17}" text-anchor="end">${usd0.format(c.v)}</text>`;
      }).join('');
      svg.setAttribute('aria-label', 'Spending by category: ' + by.map(c => `${c.name} ${usd0.format(c.v)}`).join(', '));
    }

    // top 3
    const top = [...list].sort((a, b) => b.amount - a.amount).slice(0, 3);
    $('top').innerHTML = top.length
      ? top.map(e => `<li><span>${esc(e.desc)}</span><span class="num">${usd.format(e.amount)}</span></li>`).join('')
      : '<li><span>—</span><span></span></li>';
  }

  function validate(el, ok) { el.setAttribute('aria-invalid', ok ? 'false' : 'true'); return ok; }
  desc.addEventListener('input', () => desc.getAttribute('aria-invalid') === 'true' && validate(desc, desc.value.trim() !== ''));
  amount.addEventListener('input', () => amount.getAttribute('aria-invalid') === 'true' && validate(amount, +amount.value > 0));

  form.addEventListener('submit', ev => {
    ev.preventDefault();
    const a = Math.round(parseFloat(amount.value) * 100) / 100;
    const okD = validate(desc, desc.value.trim() !== '');
    const okA = validate(amount, a > 0);
    const okT = validate(date, /^\d{4}-\d{2}-\d{2}$/.test(date.value));
    if (!okD) return desc.focus();
    if (!okA) return amount.focus();
    if (!okT) return date.focus();
    const e = { id: 'e' + Date.now().toString(36), desc: desc.value.trim(), amount: a, cat: cat.value, date: date.value };
    state.entries.push(e); save();
    const [y, mo] = e.date.split('-').map(Number);
    view = new Date(y, mo - 1, 1);
    newId = e.id;
    desc.value = ''; amount.value = '';
    render(); desc.focus();
  });

  $('entries').addEventListener('click', ev => {
    const b = ev.target.closest('.del'); if (!b) return;
    const li = b.closest('li'), id = li.dataset.id;
    const next = li.nextElementSibling || li.previousElementSibling;
    state.entries = state.entries.filter(e => e.id !== id); save(); render();
    const nb = next && $('entries').querySelector(`[data-id="${next.dataset.id}"] .del`);
    (nb || desc).focus();
  });

  $('budget').addEventListener('input', ev => {
    const v = parseFloat(ev.target.value);
    const ok = v >= 0; validate(ev.target, ok);
    if (ok) { state.budget = v; save(); render(); }
  });
  $('budget').addEventListener('blur', render);

  const shift = n => { view = new Date(view.getFullYear(), view.getMonth() + n, 1); date.value = defaultDate(); render();
    if (!$('empty').hidden) desc.focus(); };
  $('prev').addEventListener('click', () => shift(-1));
  $('next').addEventListener('click', () => shift(1));
  $('reset').addEventListener('click', () => {
    state = seed(); save(); view = new Date(today.getFullYear(), today.getMonth(), 1);
    date.value = defaultDate(); [desc, amount, date].forEach(el => el.removeAttribute('aria-invalid')); render();
  });

  render();
})();
