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
  const t = TABLES.inc; if (!t) return;
  const bar = $('#sortBar');
  bar.innerHTML = t.sorts.map((s, i) => `<span class="chip">${i + 1}. ${esc((t.col(s.k) || {}).label || s.k)} ${s.dir === 'asc' ? '▲' : '▼'}<button data-i="${i}" title="Remove">×</button></span>`).join('');
  bar.querySelectorAll('button').forEach(b => b.onclick = () => { t.sorts.splice(+b.dataset.i, 1); t.saveSort(); renderTable(t); renderSortBar(); });
  $('#sortMode').textContent = sortMode === 'multi' ? 'Multi-sort: click adds a level' : 'Single sort: click replaces';
  $('#modeMulti').classList.toggle('on', sortMode === 'multi');
  $('#modeSingle').classList.toggle('on', sortMode === 'single');
}

const badge = r => {
  let s = r.verified ? `<span class="tag t-ok">Official</span>` : `<span class="tag t-unv">Aggregator</span>`;
  if (r.yours) s += ` <span class="tag t-me">Yours</span>`;
  return s;
};

const COLS = [
  { k: 'bank', label: 'Bank', w: 170, html: r => esc(r.bank) },
  { k: 'account', label: 'Account', w: 190, html: r => esc(r.account) },
  { k: 'apy', label: 'APY', w: 80, num: 1, get: r => r.apy, html: r => apy(r.apy) },
  { k: 'cap', label: 'Balance limit', w: 130, num: 1, get: capSort, html: r => capTxt(r) },
  { k: 'min_open', label: 'Min to open', w: 110, num: 1, get: r => r.min_open ?? 0, html: r => r.min_open_label ? esc(r.min_open_label) : md(r.min_open) },
  { k: 'min_apy', label: 'Min for APY', w: 110, num: 1, get: r => r.min_apy ?? 0, html: r => r.min_apy_label ? esc(r.min_apy_label) : md(r.min_apy) },
  { k: 'monthly_fee', label: 'Monthly fee', w: 120, num: 1, get: r => typeof r.monthly_fee === 'number' ? r.monthly_fee : 999, html: r => fee(r.monthly_fee) },
  { k: 'insurance', label: 'FDIC/NCUA', w: 150, html: r => esc(r.insurance || '') },
  { k: 'promo', label: 'Promo / intro', w: 180, html: r => esc(r.promo || '—') },
  { k: 'verified_date', label: 'Rate verified', w: 120, html: r => esc(r.verified_date || '') },
  { k: 'source', label: 'Source', w: 110, html: r => link(r.source_url, r.source_name || 'Source') },
  { k: 'verified', label: 'Status', w: 130, get: r => (r.yours ? 2 : 0) + (r.verified ? 1 : 0), html: badge },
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
  TABLES.inc.rows = (DATA.included || []).filter(match);
  TABLES.exc.rows = (DATA.excluded || []).filter(match);
  renderTable(TABLES.inc); renderTable(TABLES.exc); renderSortBar();
}

async function decrypt(pw) {
  const e = await (await fetch('data.enc.json', { cache: 'no-store' })).json();
  const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const km = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(e.salt), iterations: e.iter, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(e.iv) }, key, b64(e.ct))));
}

function earn(bal, rate) { return (bal || 0) * (rate || 0) / 100; }

function renderHero() {
  const inc = DATA.included || [];
  const official = inc.filter(r => r.verified);
  const pibank = 4.4;
  const beats = inc.filter(r => r.apy > pibank);
  const best = DATA.best_eligible_apy;
  const top = DATA.top_apy, topName = DATA.top_name || '';
  $('#hero').innerHTML = `
    <div class="card"><div class="l">Top on this list</div><div class="v">${apy(DATA.top_apy || 6)}</div><div class="s">${esc(DATA.top_name || 'X Money · 6.00% on first $150,000')}</div></div>
    <div class="card"><div class="l">Best no-cap official</div><div class="v">${apy(best)}</div><div class="s">${esc(DATA.best_eligible_name || '')}</div></div>
    <div class="card"><div class="l">Beat Pibank 4.40%</div><div class="v">${beats.length}</div><div class="s">${beats.filter(r=>!/^Pibank/.test(r.bank)).slice(0,3).map(r => r.bank.split('(')[0].trim() + ' ' + apy(r.apy)).join(' · ') || 'None today'}</div></div>
    <div class="card"><div class="l">Shown at 4.00%+</div><div class="v">${inc.length}</div><div class="s">${official.length} official · ${(DATA.excluded||[]).length} excluded</div></div>`;
}

function renderMine() {
  if (!MINE) return;
  const rows = MINE.accounts || [];
  const totBal = rows.reduce((s, r) => s + (r.balance || 0), 0);
  const totAnn = rows.reduce((s, r) => s + earn(r.balance, r.apy), 0);
  let h = `<div class="scroll"><table data-nosort><thead><tr>
    <th>Account</th><th>Balance</th><th>Tracker APY</th><th>Annual $ at tracker APY</th><th>Notes</th>
  </tr></thead><tbody>`;
  rows.forEach(r => {
    h += `<tr>
      <td>${esc(r.name)}</td>
      <td class="num">${r.balance == null ? '—' : money2(r.balance)}</td>
      <td class="num">${apy(r.apy)}</td>
      <td class="num">${r.noint ? '—' : money2(earn(r.balance, r.apy))}</td>
      <td class="notes">${esc(r.notes || '')}</td>
    </tr>`;
  });
  h += `<tr class="ft"><td>Total</td><td class="num">${money2(totBal)}</td><td></td><td class="num">${money2(totAnn)}</td><td></td></tr></tbody></table></div>`;
  if (MINE.planning) h += `<p class="muted" style="margin-top:8px">${esc(MINE.planning)}</p>`;
  $('#minebody').innerHTML = h;
  $('#gate').classList.add('hidden');
  $('#app').classList.remove('hidden');
  if (TABLES.used) { TABLES.used.rows = DATA.used_banks || []; renderTable(TABLES.used); }
}

async function unlock(ev) {
  if (ev) ev.preventDefault();
  $('#gerr').textContent = '';
  try {
    MINE = await decrypt($('#pw').value);
    sessionStorage.srtpw = $('#pw').value;
    $('#gate').classList.add('hidden');
    $('#app').classList.remove('hidden');
    renderHero();
    applyFilter();
    renderMine();
  } catch (e) {
    $('#gerr').textContent = 'Wrong password';
  }
}

function resetLayout() {
  ['tbl.inc','tbl.exc','tbl.used','sort.inc','sort.exc','sort.used','sortMode'].forEach(k => localStorage.removeItem('srt.' + k));
  try { localStorage.removeItem('boxdrag:' + location.pathname); } catch (e) {}
  location.reload();
}

async function init() {
  DATA = await (await fetch('rates.json', { cache: 'no-store' })).json();
  $('#asof').textContent = `${DATA.asof_label}. No direct deposit · 4.00% APY or higher · No cap, or a cap of $25,000+.`;
  const inc = DATA.included || [], exc = DATA.excluded || [];
  const v = inc.filter(r => r.verified).length;
  $('#incsum').textContent = `${inc.length} accounts at 4.00%+ with no direct-deposit rule (${v} official, ${inc.length - v} aggregator). Sort by APY or Balance limit. None = no cap.`;
  $('#excsum').textContent = `${exc.length} offers at 4.00%+ left out for a direct-deposit or activity rule, a short promo, a cap under $25,000, or a membership fee.`;
  renderHero();
  makeTable('inc', $('#inc'), INC_COLS, [{ k: 'apy', dir: 'desc' }, { k: 'cap', dir: 'desc' }]);
  makeTable('exc', $('#exc'), EXC_COLS, [{ k: 'apy', dir: 'desc' }]);
  makeTable('used', $('#used'), USED_COLS, [{ k: 'status', dir: 'asc' }, { k: 'apy', dir: 'desc' }]);
  TABLES.used.rows = DATA.used_banks || [];
  renderTable(TABLES.used);
  $('#q').addEventListener('input', applyFilter);
  $('#clearSorts').onclick = () => { Object.values(TABLES).forEach(t => { t.sorts = []; t.saveSort(); renderTable(t); }); renderSortBar(); };
  $('#modeMulti').onclick = () => { sortMode = 'multi'; LS.set('sortMode', sortMode); renderSortBar(); };
  $('#modeSingle').onclick = () => { sortMode = 'single'; LS.set('sortMode', sortMode); renderSortBar(); };
  $('#resetLayout').onclick = resetLayout;
  $('#unlock').onclick = unlock;
  $('#pw').addEventListener('keydown', e => { if (e.key === 'Enter') unlock(e); });
  applyFilter();
  if (sessionStorage.srtpw) { $('#pw').value = sessionStorage.srtpw; unlock(); }
}
init();
})();
