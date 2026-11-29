(() => {
'use strict';
const LS = {
  get(k, d) { try { const v = localStorage.getItem('srt.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { localStorage.setItem('srt.' + k, JSON.stringify(v)); },
  del(k) { localStorage.removeItem('srt.' + k); }
};
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = v => v == null || v === '' ? '—' : '$' + Number(v).toLocaleString('en-US', { maximumFractionDigits: 0 });
const money2 = v => v == null || v === '' ? '—' : '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const apy = v => v == null || v === '' ? '—' : Number(v).toFixed(2) + '%';
const fee = v => (v == null || v === 0 || v === '0') ? 'None' : (typeof v === 'number' ? money(v) : esc(v));
const md = v => (v == null || v === 0) ? '$0' : money(v);
const link = (u, t) => u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t || 'Source')}</a>` : '—';
let DATA = null, MINE = null, sortMode = LS.get('sortMode', 'multi');
const TABLES = {};

function makeTable(id, el, cols) {
  const t = { id, el, cols, rows: [] };
  const st = LS.get('tbl.' + id, {});
  t.order = (st.order || []).filter(k => cols.some(c => c.k === k));
  cols.forEach(c => { if (!t.order.includes(c.k)) t.order.push(c.k); });
  t.widths = st.widths || {};
  t.sorts = LS.get('sort.' + id, t.id === 'inc' ? [{ k: 'apy', dir: 'desc' }] : [{ k: 'apy', dir: 'desc' }]);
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
    h += '<tr>' + cols.map(c => `<td class="${c.num ? 'num' : ''} ${c.cls || ''}">${c.html ? c.html(r) : esc(r[c.k])}</td>`).join('') + '</tr>';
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
  $('#sortMode').textContent = sortMode === 'multi' ? 'Multi-sort on: each header click adds a level' : 'Single sort: a header click replaces the sort';
  $('#modeMulti').classList.toggle('on', sortMode === 'multi');
  $('#modeSingle').classList.toggle('on', sortMode === 'single');
}

const badge = r => r.verified
  ? `<span class="tag t-ok" title="Read from the institution’s own page">Official</span>`
  : `<span class="tag t-unv" title="From an aggregator; recheck on the bank’s site">Aggregator</span>`;

const COLS = [
  { k: 'bank', label: 'Bank', w: 150, html: r => esc(r.bank) },
  { k: 'account', label: 'Account', w: 190, html: r => esc(r.account) },
  { k: 'apy', label: 'APY', w: 80, num: 1, get: r => r.apy, html: r => apy(r.apy) },
  { k: 'min_open', label: 'Min to open', w: 110, num: 1, get: r => r.min_open ?? 0, html: r => r.min_open_label ? esc(r.min_open_label) : md(r.min_open) },
  { k: 'min_apy', label: 'Min balance for APY', w: 140, num: 1, get: r => r.min_apy ?? 0, html: r => r.min_apy_label ? esc(r.min_apy_label) : md(r.min_apy) },
  { k: 'monthly_fee', label: 'Monthly fee', w: 120, num: 1, get: r => typeof r.monthly_fee === 'number' ? r.monthly_fee : 999, html: r => fee(r.monthly_fee) },
  { k: 'insurance', label: 'FDIC/NCUA', w: 160, html: r => esc(r.insurance || '') },
  { k: 'promo', label: 'Promo / intro', w: 200, html: r => esc(r.promo || '—') },
  { k: 'verified_date', label: 'Rate verified', w: 120, html: r => esc(r.verified_date || '') },
  { k: 'source', label: 'Source', w: 110, html: r => link(r.source_url, r.source_name || 'Source') },
  { k: 'verified', label: 'Status', w: 100, get: r => r.verified ? 1 : 0, html: badge },
  { k: 'notes', label: 'Notes', w: 280, cls: 'notes', html: r => esc(r.notes || '') },
  { k: 'reason', label: 'Why excluded', w: 280, cls: 'notes', html: r => esc(r.reason || '') }
];
const INC_COLS = COLS.filter(c => c.k !== 'reason');
const EXC_COLS = COLS;

function applyFilter() {
  const q = ($('#q').value || '').trim().toLowerCase();
  const match = r => !q || [r.bank, r.account, r.notes, r.promo, r.reason, r.insurance].join(' ').toLowerCase().includes(q);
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

function earn(bal, rate) { return bal * rate / 100; }

function renderMine() {
  if (!MINE) return;
  const best = DATA.best_eligible_apy, bestName = DATA.best_eligible_name;
  const rows = MINE.accounts.map(a => {
    const now = a.blended_now != null ? a.blended_now : a.apy;
    const later = a.blended_after != null ? a.blended_after : a.apy;
    const annNow = earn(a.balance, now);
    const annLater = earn(a.balance, later);
    const annBest = earn(a.balance, best);
    return { ...a, now, later, annNow, annLater, annBest, diffNow: annNow - annBest, diffLater: annLater - annBest };
  });
  const totBal = rows.reduce((s, r) => s + r.balance, 0);
  const totNow = rows.reduce((s, r) => s + r.annNow, 0);
  const totLater = rows.reduce((s, r) => s + r.annLater, 0);
  const totBest = rows.reduce((s, r) => s + r.annBest, 0);
  let h = `<div class="stats">
    <div class="stat"><div class="k">Cash in these accounts</div><div class="v">${money(totBal)}</div></div>
    <div class="stat"><div class="k">Est. annual interest now</div><div class="v">${money2(totNow)}</div><div class="s">Before the Dec 1 X Money cap</div></div>
    <div class="stat"><div class="k">Est. annual interest after Dec 1</div><div class="v">${money2(totLater)}</div><div class="s">${totLater < totNow ? 'Down ' + money2(totNow - totLater) + ' / year if balances stay put' : 'No change'}</div></div>
    <div class="stat"><div class="k">At best eligible market rate</div><div class="v">${money2(totBest)}</div><div class="s">${esc(bestName)} ${apy(best)} on the same balances (standard FDIC limits may apply)</div></div>
  </div>
  <div class="tablewrap" style="margin-top:12px"><table data-nosort><thead><tr>
    <th>Account</th><th>Balance</th><th>Your APY</th><th>Blended after Dec 1</th><th>Best eligible</th>
    <th>Annual $ now</th><th>Annual $ after Dec 1</th><th>Vs best market (now)</th><th>Vs best market (after Dec 1)</th><th>Notes</th>
  </tr></thead><tbody>`;
  rows.forEach(r => {
    const dcls = v => v > 0 ? 'good num' : (v < 0 ? 'bad num' : 'num');
    h += `<tr>
      <td>${esc(r.name)}</td>
      <td class="num">${money2(r.balance)}</td>
      <td class="num">${apy(r.apy)}</td>
      <td class="num">${apy(r.later)}</td>
      <td class="num">${apy(best)}</td>
      <td class="num">${money2(r.annNow)}</td>
      <td class="num">${money2(r.annLater)}</td>
      <td class="${dcls(r.diffNow)}">${r.diffNow >= 0 ? '+' : ''}${money2(r.diffNow)}</td>
      <td class="${dcls(r.diffLater)}">${r.diffLater >= 0 ? '+' : ''}${money2(r.diffLater)}</td>
      <td class="notes">${esc(r.notes || '')}</td>
    </tr>`;
  });
  h += `<tr class="ft">
    <td>Total</td><td class="num">${money2(totBal)}</td><td></td><td></td><td></td>
    <td class="num">${money2(totNow)}</td><td class="num">${money2(totLater)}</td>
    <td class="${totNow-totBest>=0?'good':'bad'} num">${totNow-totBest>=0?'+':''}${money2(totNow-totBest)}</td>
    <td class="${totLater-totBest>=0?'good':'bad'} num">${totLater-totBest>=0?'+':''}${money2(totLater-totBest)}</td>
    <td></td></tr></tbody></table></div>`;
  if (MINE.planning) h += `<p class="hint" style="margin-top:10px">${esc(MINE.planning)}</p>`;
  $('#minebody').innerHTML = h;
  $('#minebody').classList.remove('hidden');
  $('#gatebox').classList.add('hidden');
}

async function unlock(ev) {
  if (ev) ev.preventDefault();
  $('#gerr').textContent = '';
  try {
    const pw = $('#pw').value;
    MINE = await decrypt(pw);
    sessionStorage.srtpw = pw;
    renderMine();
  } catch (e) {
    $('#gerr').textContent = 'Wrong password';
  }
}

function resetLayout() {
  ['tbl.inc', 'tbl.exc', 'sort.inc', 'sort.exc'].forEach(k => LS.del(k.replace('srt.', '')));
  // also clear keys we used
  ['tbl.inc','tbl.exc','sort.inc','sort.exc'].forEach(k => localStorage.removeItem('srt.' + k));
  try { localStorage.removeItem('boxdrag:' + location.pathname); } catch (e) {}
  location.reload();
}

async function init() {
  DATA = await (await fetch('rates.json', { cache: 'no-store' })).json();
  $('#asof').textContent = `Rates compiled ${DATA.asof_label}. Eligible = no direct-deposit or activity requirement for the top APY, and the full balance earns that APY (no cap).`;
  const inc = DATA.included || [], exc = DATA.excluded || [];
  const v = inc.filter(r => r.verified).length;
  $('#incsum').textContent = `${inc.length} eligible accounts (${v} read from the bank’s own page, ${inc.length - v} from aggregators and marked unverified). Default sort is APY, high to low.`;
  $('#excsum').textContent = `${exc.length} high-rate or well-known offers left out because of a direct-deposit or activity rule, a balance cap, a short promo, or a membership fee.`;
  makeTable('inc', $('#inc'), INC_COLS);
  makeTable('exc', $('#exc'), EXC_COLS);
  $('#q').addEventListener('input', applyFilter);
  $('#clearSorts').onclick = () => { Object.values(TABLES).forEach(t => { t.sorts = []; t.saveSort(); renderTable(t); }); renderSortBar(); };
  $('#modeMulti').onclick = () => { sortMode = 'multi'; LS.set('sortMode', sortMode); renderSortBar(); };
  $('#modeSingle').onclick = () => { sortMode = 'single'; LS.set('sortMode', sortMode); renderSortBar(); };
  $('#resetLayout').onclick = resetLayout;
  $('#unlock').onclick = unlock;
  $('#pw').addEventListener('keydown', e => { if (e.key === 'Enter') unlock(e); });
  applyFilter();
  if (sessionStorage.srtpw) {
    $('#pw').value = sessionStorage.srtpw;
    unlock();
  }
}
init();
})();
