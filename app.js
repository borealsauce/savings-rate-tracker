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
  { k: 'source', label: 'Source', w: 130, html: r => link(r.source_url, r.source_name || 'Source') },
  { k: 'promo', label: 'Promo / intro', w: 180, html: r => esc(r.promo || '—') },
  { k: 'min_open', label: 'Min to open', w: 110, num: 1, get: r => r.min_open ?? 0, html: r => r.min_open_label ? esc(r.min_open_label) : md(r.min_open) },
  { k: 'min_apy', label: 'Min for APY', w: 110, num: 1, get: r => r.min_apy ?? 0, html: r => r.min_apy_label ? esc(r.min_apy_label) : md(r.min_apy) },
  { k: 'monthly_fee', label: 'Monthly fee', w: 120, num: 1, get: r => typeof r.monthly_fee === 'number' ? r.monthly_fee : 999, html: r => fee(r.monthly_fee) },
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


const STOP = new Set(['bank','fcu','federal','credit','union','savings','the','and','of','by','na','online','account','high','yield','money','market','inc','llc','personal']);
function pubMine(){ return ((DATA && DATA.mine && DATA.mine.accounts) || []).map(r => Object.assign({}, r)); }
function pubPrior(){
  return ((DATA && DATA.mine && DATA.mine.prior) || []).map(r => Object.assign({ k: r.k || ('prior_' + String(r.name||'').toLowerCase().replace(/[^a-z0-9]+/g,'_')) }, r));
}
function publishedApy(k){
  const a = pubMine().find(r => r.k === k);
  return a && !a.noint && a.apy != null ? a.apy : null;
}
function getMine(){
  const hidden = new Set(LS.get('hidden', []));
  const edits = LS.get('edits', {}) || {};
  const custom = (LS.get('custom', []) || []).filter(r => r && r.k && !hidden.has(r.k));
  const pub = pubMine().filter(r => !hidden.has(r.k)).map(r => Object.assign({}, r, edits[r.k] || {}, { published: true }));
  return pub.concat(custom.map(r => Object.assign({}, r, { custom: true })));
}
function getPrior(){
  const hidden = new Set(LS.get('hidden', []));
  return pubPrior().filter(r => !hidden.has(r.k));
}
function bankTokens(name){
  const core = String(name||'').toLowerCase().split('(')[0].trim();
  const words = core.split(/[^a-z0-9*]+/).filter(w => w.length >= 3 && !STOP.has(w));
  return { core, words };
}
function markYours(){
  if (!DATA) return;
  const mines = getMine().map(r => bankTokens(r.name)).filter(t => t.core.length >= 2);
  const isYours = row => {
    const blob = ((row.bank || '') + ' ' + (row.account || '')).toLowerCase();
    const bcore = (row.bank || '').toLowerCase().split('(')[0].trim();
    return mines.some(t => {
      if (t.core.length >= 3 && (blob.includes(t.core) || (bcore.length >= 3 && (t.core.includes(bcore) || bcore.includes(t.core))))) return true;
      return t.words.some(w => new RegExp('(?:^|[^a-z0-9])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:[^a-z0-9]|$)').test(blob));
    });
  };
  (DATA.included || []).forEach(r => { r.yours = isYours(r); });
  (DATA.excluded || []).forEach(r => { r.yours = isYours(r); });
}
function parseNum(s){ const v = parseFloat(String(s || '').replace(/[$,%,]/g,'')); return v; }
function closeModal(){
  const a = $('#addModal'), c = $('#confirmModal');
  if (a) a.hidden = true; if (c) c.hidden = true;
}
function openAdd(){
  const err = $('#addErr'); if (err) err.textContent = '';
  ['addName','addBal','addApy','addCap'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  const m = $('#addModal'); if (m) m.hidden = false;
  const n = $('#addName'); if (n) n.focus();
}
function submitAdd(ev){
  ev.preventDefault();
  const name = ($('#addName').value || '').trim();
  const balance = parseNum($('#addBal').value);
  const apyV = parseNum($('#addApy').value);
  const capRaw = ($('#addCap').value || '').trim();
  const cap = capRaw === '' ? null : parseNum(capRaw);
  const err = $('#addErr');
  if (!name) { err.textContent = 'Enter a bank or account name'; return; }
  if (!isFinite(balance)) { err.textContent = 'Enter a numeric balance'; return; }
  if (!isFinite(apyV)) { err.textContent = 'Enter a numeric APY'; return; }
  if (capRaw && !isFinite(cap)) { err.textContent = 'Enter a numeric APY cap, or leave blank'; return; }
  const custom = LS.get('custom', []) || [];
  const used = new Set(pubMine().map(a => a.k).concat(custom.map(a => a.k)));
  const base = 'c_' + (name.toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'').slice(0,20) || 'bank');
  let k = base, i = 2; while (used.has(k)) { k = base + '_' + i; i++; }
  const row = { k, name, balance, apy: apyV, noint: false, notes: 'Added in this browser' };
  if (cap != null) row.cap = cap;
  custom.push(row);
  LS.set('custom', custom);
  closeModal();
  refreshMine();
}
function askDelete(k){
  const row = getMine().find(r => r.k === k) || getPrior().find(r => r.k === k);
  if (!row) return;
  const pub = pubMine().some(r => r.k === k) || pubPrior().some(r => r.k === k);
  $('#confirmMsg').textContent = 'Remove ' + row.name + ' from My Banks? Totals will update.' + (pub ? ' You can restore published banks later.' : '');
  $('#confirmModal').hidden = false;
  $('#confirmYes').onclick = () => { closeModal(); deleteBank(k); };
}
function deleteBank(k){
  const custom = (LS.get('custom', []) || []).slice();
  const i = custom.findIndex(x => x.k === k);
  if (i >= 0) {
    custom.splice(i, 1);
    LS.set('custom', custom);
  } else {
    const hidden = LS.get('hidden', []) || [];
    if (!hidden.includes(k)) { hidden.push(k); LS.set('hidden', hidden); }
    const edits = LS.get('edits', {}) || {};
    delete edits[k];
    LS.set('edits', edits);
  }
  refreshMine();
}
function restoreHidden(){
  LS.set('hidden', []);
  refreshMine();
}
function saveMineEdits(){
  const edits = LS.get('edits', {}) || {};
  const custom = LS.get('custom', []) || [];
  document.querySelectorAll('#mine input.bal').forEach(inp => {
    const v = parseNum(inp.value);
    if (!isFinite(v)) return;
    const c = custom.find(x => x.k === inp.dataset.k);
    if (c) c.balance = v;
    else edits[inp.dataset.k] = Object.assign({}, edits[inp.dataset.k], { balance: v });
  });
  document.querySelectorAll('#mine input.apy').forEach(inp => {
    const v = parseNum(inp.value);
    if (!isFinite(v)) return;
    const c = custom.find(x => x.k === inp.dataset.k);
    if (c) { c.apy = v; return; }
    const pub = publishedApy(inp.dataset.k);
    const cur = Object.assign({}, edits[inp.dataset.k]);
    if (pub != null && v === pub) delete cur.apy;
    else cur.apy = v;
    if (Object.keys(cur).length) edits[inp.dataset.k] = cur; else delete edits[inp.dataset.k];
  });
  LS.set('edits', edits);
  LS.set('custom', custom);
  refreshMine();
}
function setPubApy(k){
  if (publishedApy(k) == null) return;
  const edits = LS.get('edits', {}) || {};
  if (edits[k]) { delete edits[k].apy; if (!Object.keys(edits[k]).length) delete edits[k]; }
  LS.set('edits', edits);
  refreshMine();
}
function refreshMine(){
  markYours();
  renderMine();
  if (TABLES.elig) applyFilter();
}

function renderMine() {
  const rows = getMine();
  const prior = getPrior();
  const totBal = rows.reduce((s, r) => s + (r.balance || 0), 0);
  const totAnn = rows.reduce((s, r) => s + (r.noint ? 0 : earn(r.balance, r.apy)), 0);
  const intBal = rows.reduce((s, r) => s + (r.noint ? 0 : (r.balance || 0)), 0);
  const wapy = intBal ? totAnn / intBal * 100 : 0;
  let h = `<div class="head"><h2>My Banks</h2><button type="button" class="goldbtn" id="addBankBtn">+ Add bank</button></div>
    <p class="muted" style="margin:0 0 8px">Balances and APYs are editable and saved in this browser</p>`;
  rows.forEach(r => {
    const sub = r.noint ? 'Insurance cash value / non-interest' : `${apy(r.apy)} · ${money2(earn(r.balance, r.apy))}/yr`;
    const cap = (r.cap == null || r.cap === 0) ? '' : ` · cap ${money(r.cap)}`;
    const pubA = r.published ? publishedApy(r.k) : null;
    const pubBtn = (pubA != null && !r.noint) ? `<button type="button" class="pubbtn" data-k="${esc(r.k)}" ${Number(r.apy)===Number(pubA)?'disabled':''} title="Set to published ${pubA}%">Published</button>` : '';
    const apyInp = r.noint ? '' : `<label>APY %<input class="apy" data-k="${esc(r.k)}" value="${r.apy==null?'':r.apy}" inputmode="decimal">${pubBtn}</label>`;
    h += `<div class="row"><div><div class="nm">${esc(r.name)} <button type="button" class="delbtn" data-k="${esc(r.k)}" title="Remove ${esc(r.name)}" aria-label="Remove ${esc(r.name)}">×</button></div>
      <div class="mine-edits"><label>Bal $<input class="bal" data-k="${esc(r.k)}" value="${r.balance==null?'':r.balance}" inputmode="decimal"></label>${apyInp}</div>
      <div class="muted">${sub}${cap}</div></div></div>`;
  });
  h += `<div class="row tot"><div><div class="nm">Total</div><div class="muted">${money2(totAnn)} / yr · ${apy(wapy)} avg APY</div></div><div class="num"><b>${money2(totBal)}</b></div></div>`;
  const hiddenPub = (LS.get('hidden', []) || []).filter(k => pubMine().some(a => a.k === k) || pubPrior().some(a => a.k === k));
  if (hiddenPub.length) {
    const names = hiddenPub.map(k => esc(((pubMine().concat(pubPrior())).find(a => a.k === k) || {}).name || k));
    h += `<div class="hidden-bar">${hiddenPub.length} published bank${hiddenPub.length>1?'s':''} hidden · ${names.join(', ')} <button type="button" class="ghost" id="restoreHidden">Restore</button></div>`;
  }
  if (prior.length) {
    h += `<div class="prior"><h3>Prior-year banks</h3>`;
    prior.forEach(r => {
      h += `<div class="row"><div><div class="nm">${esc(r.name)} <button type="button" class="delbtn" data-k="${esc(r.k)}" title="Remove ${esc(r.name)}">×</button></div><div class="muted">${esc(r.years || r.status || 'Prior years')}</div></div><div class="muted">${esc(r.status || '')}</div></div>`;
    });
    h += `</div>`;
  }
  $('#mine').innerHTML = h;
  const addBtn = $('#addBankBtn'); if (addBtn) addBtn.onclick = openAdd;
  const rest = $('#restoreHidden'); if (rest) rest.onclick = restoreHidden;
  document.querySelectorAll('#mine input.bal, #mine input.apy').forEach(i => i.addEventListener('change', saveMineEdits));
  document.querySelectorAll('#mine button.pubbtn').forEach(b => b.onclick = ev => { ev.preventDefault(); if (!b.disabled) setPubApy(b.dataset.k); });
  document.querySelectorAll('#mine button.delbtn').forEach(b => b.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); askDelete(b.dataset.k); });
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
  markYours();
  renderMine();
  makeTable('elig', $('#inc'), INC_COLS, [{ k: 'apy', dir: 'desc' }, { k: 'cap', dir: 'desc' }]);
  makeTable('excl', $('#exc'), EXC_COLS, [{ k: 'apy', dir: 'desc' }]);
  $('#q').addEventListener('input', applyFilter);
  $('#clearSorts').onclick = () => { Object.values(TABLES).forEach(t => { t.sorts = []; t.saveSort(); renderTable(t); }); renderSortBar(); };
  $('#modeMulti').onclick = () => { sortMode = 'multi'; LS.set('sortMode', sortMode); renderSortBar(); };
  $('#modeSingle').onclick = () => { sortMode = 'single'; LS.set('sortMode', sortMode); renderSortBar(); };
  $('#resetLayout').onclick = resetLayout;
  const addForm = $('#addForm'), addCancel = $('#addCancel'), confirmNo = $('#confirmNo');
  if (addForm) addForm.addEventListener('submit', submitAdd);
  if (addCancel) addCancel.onclick = closeModal;
  if (confirmNo) confirmNo.onclick = closeModal;
  document.querySelectorAll('#addModal.modal-bg, #confirmModal.modal-bg').forEach(el => {
    el.addEventListener('click', e => { if (e.target === el) closeModal(); });
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
  applyFilter();
}
init();
})();
