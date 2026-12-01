(() => {
'use strict';
const LS = {
  get(k, d) { try { const v = localStorage.getItem('srt.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { localStorage.setItem('srt.' + k, JSON.stringify(v)); }
};
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = v => v == null || v === '' ? '—' : '$' + Number(v).toLocaleString('en-US', { maximumFractionDigits: 0 });
const money2 = v => v == null || v === '' ? '—' : '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const apy = v => v == null || v === '' ? '—' : Number(v).toFixed(2) + '%';
const fee = v => (v == null || v === 0 || v === '0') ? 'None' : (typeof v === 'number' ? money(v) : esc(v));
const md = v => (v == null || v === 0) ? '$0' : money(v);
const capTxt = r => (r.cap == null || r.cap === 0) ? 'None' : money(r.cap);
const capSort = r => (r.cap == null || r.cap === 0) ? 1e15 : r.cap; // no cap sorts last when desc (unlimited)
const link = (u, t) => u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t || 'Source')}</a>` : '—';
let DATA = null, MINE = null, sortMode = LS.get('sortMode', 'multi');
const TABLES = {};

function makeTable(id, el, cols, defaultSorts) {
  const t = { id, el, cols, rows: [] };
  const st = LS.get('tbl.' + id, {});
  t.order = (st.order || []).filter(k => cols.some(c => c.k === k));
  cols.forEach(c => { if (!t.order.includes(c.k)) t.order.push(c.k); });
  t.widths = st.widths || {};
  t.sorts = LS.get('sort.' + id, defaultSorts || [{ k: 'apy', dir: 'desc' }, { k: 'cap', dir: 'desc' }]);
  t.save = () => LS.set('tbl.' + id, { order: t.order, widths: t.widths });
  t.saveSort = () => LS.set('sort.' + id, t.sorts);
  t.col = k => cols.find(c => c.k === k);
  TABLES[id] = t; return t;
}
function cmp(a, b) {
  const ea = a == null || a === '', eb = b == null || b === '';
  if (ea && eb) return 0; if (ea) return 1; if (eb) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}
function sorted(t) {
  if (!t.sorts.length) return t.rows.slice();
  return t.rows.slice().sort((x, y) => {
    for (const s of t.sorts) {
      const c = t.col(s.k); if (!c) continue;
      const g = c.get || (r => r[c.k]);
      const r = cmp(g(x), g(y)) * (s.dir === 'desc' ? -1 : 1);
      if (r) return r;
    }
    return 0;
  });
}
function clickSort(t, k) {
  const i = t.sorts.findIndex(s => s.k === k);
  if (sortMode === 'single') {
    t.sorts = (i === 0 && t.sorts.length === 1) ? [{ k, dir: t.sorts[0].dir === 'asc' ? 'desc' : 'asc' }] : [{ k, dir: 'desc' }];
  } else {
    if (i < 0) t.sorts.push({ k, dir: 'desc' });
    else if (t.sorts[i].dir === 'desc') t.sorts[i].dir = 'asc';
    else t.sorts.splice(i, 1);
  }
  t.saveSort(); renderTable(t); renderSortBar();
}
function renderTable(t) {
  const cols = t.order.map(k => t.col(k)).filter(Boolean);
  const rows = sorted(t);
  let h = '<thead><tr>';
  cols.forEach(c => {
    const si = t.sorts.findIndex(s => s.k === c.k);
    const ord = si >= 0 ? `<span class="ord">${t.sorts[si].dir === 'asc' ? '▲' : '▼'}${t.sorts.length > 1 ? si + 1 : ''}</span>` : '';
    const w = t.widths[c.k] || c.w || 110;
    h += `<th draggable="true" data-k="${esc(c.k)}" style="width:${w}px" title="Click to sort. Drag to move. Drag the right edge to resize.">${esc(c.label)}${ord}<span class="rz"></span></th>`;
  });
  h += '</tr></thead><tbody>';
  if (!rows.length) h += `<tr><td colspan="${cols.length}">No matching accounts.</td></tr>`;
  rows.forEach(r => {
    const yours = r.yours ? ' yours' : '';
    h += `<tr class="${yours}">` + cols.map(c => `<td class="${c.num ? 'num' : ''} ${c.cls || ''}">${c.html ? c.html(r) : esc(r[c.k])}</td>`).join('') + '</tr>';
  });
  t.el.innerHTML = h + '</tbody>';
  t.el.style.width = cols.reduce((a, c) => a + (t.widths[c.k] || c.w || 110), 0) + 'px';
  t.el.querySelectorAll('th').forEach(th => {
    const k = th.dataset.k;
    th.addEventListener('click', e => { if (e.target.classList.contains('rz') || th._resized) { th._resized = false; return; } clickSort(t, k); });
    th.addEventListener('dragstart', e => { if (th._resizing) { e.preventDefault(); return; } e.dataTransfer.setData('text/col', t.id + '|' + k); e.stopPropagation(); });
    th.addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('text/col')) { e.preventDefault(); th.classList.add('drag-over'); } });
    th.addEventListener('dragleave', () => th.classList.remove('drag-over'));
    th.addEventListener('drop', e => {
      th.classList.remove('drag-over');
      const [tid, from] = (e.dataTransfer.getData('text/col') || '').split('|');
      if (tid !== t.id || !from || from === k) return;
      e.preventDefault(); e.stopPropagation();
      const o = t.order.filter(x => x !== from);
      o.splice(o.indexOf(k) + (t.order.indexOf(from) < t.order.indexOf(k) ? 1 : 0), 0, from);
      t.order = o; t.save(); renderTable(t);
    });
    const rz = th.querySelector('.rz');
    rz.addEventListener('mousedown', e => {
      e.preventDefault(); e.stopPropagation(); th._resizing = true; th.draggable = false;
      const x0 = e.clientX, w0 = th.offsetWidth;
      const mv = ev => { const w = Math.max(50, w0 + ev.clientX - x0); th.style.width = w + 'px'; t.widths[k] = w;
        t.el.style.width = t.order.reduce((a, kk) => a + (t.widths[kk] || (t.col(kk) || {}).w || 110), 0) + 'px'; };
      const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up);
        th._resizing = false; th._resized = true; th.draggable = true; t.save(); };
      document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
    });
  });
}
function renderSortBar() {
  const t = TABLES.elig; if (!t) return;
  const bar = $('#sortBar');
  bar.innerHTML = t.sorts.map((s, i) => `<span class="chip">${i + 1}. ${esc((t.col(s.k) || {}).label || s.k)} ${s.dir === 'asc' ? '▲' : '▼'}<button data-i="${i}" title="Remove">×</button></span>`).join('');
  bar.querySelectorAll('button').forEach(b => b.onclick = () => { t.sorts.splice(+b.dataset.i, 1); t.saveSort(); renderTable(t); renderSortBar(); });
  $('#sortMode').textContent = sortMode === 'multi' ? 'Multi-sort: click adds a level' : 'Single sort: click replaces';
  $('#modeMulti').classList.toggle('on', sortMode === 'multi');
  $('#modeSingle').classList.toggle('on', sortMode === 'single');
}

const badge = r => r.verified ? `<span class="tag t-ok">Official</span>` : `<span class="tag t-unv">Aggregator</span>`;

const COLS = [
  { k: 'bank', label: 'Bank', w: 170, html: r => { const n = (r.bank||'').split('(')[0].trim(); const b = r.yours ? '<span class="tag t-me">Yours</span> ' : ''; return `<span title="${esc(r.bank)}">${b}${esc(n)}</span>`; } },
  { k: 'account', label: 'Account', w: 200, html: r => esc(r.account) },
  { k: 'apy', label: 'APY', w: 80, num: 1, get: r => r.apy, html: r => apy(r.apy) },
  { k: 'cap', label: 'Balance limit', w: 150, num: 1, get: capSort, html: r => capTxt(r) },
  { k: 'verified', label: 'Status', w: 110, get: r => (r.verified ? 1 : 0), html: badge },
  { k: 'source', label: 'Source', w: 130, html: r => link(r.source_url, r.source_name || 'Source') },
  { k: 'promo', label: 'Promo / intro', w: 180, html: r => esc(r.promo || '—') },
  { k: 'min_open', label: 'Min to open', w: 110, num: 1, get: r => r.min_open ?? 0, html: r => r.min_open_label ? esc(r.min_open_label) : md(r.min_open) },
  { k: 'min_apy', label: 'Min for APY', w: 110, num: 1, get: r => r.min_apy ?? 0, html: r => r.min_apy_label ? esc(r.min_apy_label) : md(r.min_apy) },
  { k: 'monthly_fee', label: 'Monthly fee', w: 120, num: 1, get: r => typeof r.monthly_fee === 'number' ? r.monthly_fee : 999, html: r => fee(r.monthly_fee) },
  { k: 'insurance', label: 'FDIC/NCUA', w: 150, html: r => esc(r.insurance || '') },
  { k: 'verified_date', label: 'Rate verified', w: 120, html: r => esc(r.verified_date || '') },
  { k: 'notes', label: 'Notes', w: 260, cls: 'notes', html: r => esc(r.notes || '') },
  { k: 'reason', label: 'Why excluded', w: 240, cls: 'notes', html: r => esc(r.reason || '') }
];
const INC_COLS = COLS.filter(c => c.k !== 'reason');
const EXC_COLS = COLS;
const USED_COLS = [
  { k: 'name', label: 'Bank', w: 180, html: r => esc(r.name) },
  { k: 'status', label: 'Status', w: 140, html: r => `<span class="tag ${r.status === 'Current' ? 't-cur' : 't-old'}">${esc(r.status)}</span>` },
  { k: 'apy', label: 'Tracker APY', w: 110, num: 1, get: r => r.apy, html: r => apy(r.apy) },
  { k: 'balance', label: 'Balance', w: 130, num: 1, get: r => r.balance, html: r => r.balance == null ? '—' : (MINE ? money2(r.balance) : '••••') },
  { k: 'years', label: 'On file', w: 160, html: r => esc(r.years || '') },
  { k: 'notes', label: 'Notes', w: 320, cls: 'notes', html: r => esc(r.notes || '') }
];

function applyFilter() {
  const q = ($('#q').value || '').trim().toLowerCase();
  const match = r => !q || [r.bank, r.account, r.notes, r.promo, r.reason, r.insurance, r.name].join(' ').toLowerCase().includes(q);
  TABLES.elig.rows = (DATA.included || []).filter(match);
  TABLES.excl.rows = (DATA.excluded || []).filter(match);
  renderTable(TABLES.elig); renderTable(TABLES.excl); renderSortBar();
}

function earn(bal, rate) { return (bal || 0) * (rate || 0) / 100; }

function renderMine() {
  const mine = (DATA && DATA.mine) || {};
  const rows = mine.accounts || [];
  const prior = mine.prior || [];
  const totBal = rows.reduce((s, r) => s + (r.balance || 0), 0);
  const totAnn = rows.reduce((s, r) => s + (r.noint ? 0 : earn(r.balance, r.apy)), 0);
  let h = `<h2>My Banks</h2><p class="muted" style="margin:0 0 8px">From your Savings Tracker</p>`;
  rows.forEach(r => {
    const sub = r.noint ? 'Insurance cash value' : `${apy(r.apy)} · ${money2(earn(r.balance, r.apy))}/yr`;
    h += `<div class="row"><div><div class="nm">${esc(r.name)}</div><div class="muted">${sub}</div></div><div class="num">${r.balance == null ? '—' : money2(r.balance)}</div></div>`;
  });
  h += `<div class="row tot"><div><div class="nm">Total</div><div class="muted">${money2(totAnn)} / yr at tracker APYs</div></div><div class="num"><b>${money2(totBal)}</b></div></div>`;
  if (prior.length) {
    h += `<div class="prior"><h3>Prior-year banks</h3>`;
    prior.forEach(r => {
      h += `<div class="row"><div><div class="nm">${esc(r.name)}</div><div class="muted">${esc(r.years || r.status || 'Prior years')}</div></div><div class="muted">${esc(r.status || '')}</div></div>`;
    });
    h += `</div>`;
  }
  $('#mine').innerHTML = h;
}

function resetLayout() {
  ['tbl.elig','tbl.excl','tbl.inc','tbl.exc','tbl.used','sort.elig','sort.excl','sort.inc','sort.exc','sort.used','sortMode'].forEach(k => localStorage.removeItem('srt.' + k));
  try { localStorage.removeItem('boxdrag:' + location.pathname); } catch (e) {}
  location.reload();
}

async function init() {
  DATA = await (await fetch('rates.json', { cache: 'no-store' })).json();
  MINE = DATA.mine || null;
  $('#asof').textContent = `${DATA.asof_label} · 4.00%+ · no direct deposit`;
  const beats = (DATA.included || []).filter(r => r.apy > 4.4);
  $('#topmeta').textContent = `Best no-cap official ${apy(DATA.best_eligible_apy)} · X Money 6.00% / $150,000 cap`;
  const inc = DATA.included || [], exc = DATA.excluded || [];
  const v = inc.filter(r => r.verified).length;
  $('#incsum').textContent = `${inc.length} eligible · ${beats.length} beat Pibank 4.40% · ${v} official, ${inc.length - v} aggregator · Balance limit is sortable. None = no cap.`;
  $('#excsum').textContent = `${exc.length} offers at 4.00%+ left out for a direct-deposit or activity rule, a short promo, a cap under $25,000, or a membership fee.`;
  renderMine();
  makeTable('elig', $('#inc'), INC_COLS, [{ k: 'apy', dir: 'desc' }, { k: 'cap', dir: 'desc' }]);
  makeTable('excl', $('#exc'), EXC_COLS, [{ k: 'apy', dir: 'desc' }]);
  $('#q').addEventListener('input', applyFilter);
  $('#clearSorts').onclick = () => { Object.values(TABLES).forEach(t => { t.sorts = []; t.saveSort(); renderTable(t); }); renderSortBar(); };
  $('#modeMulti').onclick = () => { sortMode = 'multi'; LS.set('sortMode', sortMode); renderSortBar(); };
  $('#modeSingle').onclick = () => { sortMode = 'single'; LS.set('sortMode', sortMode); renderSortBar(); };
  $('#resetLayout').onclick = resetLayout;
  applyFilter();
}
init();
})();
