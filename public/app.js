'use strict';

// ── Auto-categorize keyword map ──────────────────────────────────────────────
const CATEGORY_RULES = [
  { cat: 'Food & Dining',  emoji: '🍜', keys: ['restaurant','cafe','coffee','tea','pizza','burger','food','eat','lunch','dinner','breakfast','supper','snack','grab food','mcdonalds','kfc','starbucks','subway','mamak','nasi','makan','jollibee','dominos','deliveroo','foodpanda'] },
  { cat: 'Transport',      emoji: '🚗', keys: ['grab','uber','taxi','bus','train','mrt','lrt','petrol','gas','parking','toll','commute','flight','airasia','mas','lyft','gojek','myrapid','rapidkl'] },
  { cat: 'Entertainment',  emoji: '🎬', keys: ['netflix','spotify','youtube','cinema','movie','concert','game','steam','playstation','xbox','apple tv','hbo','disney','twitch','gaming','ticket'] },
  { cat: 'Shopping',       emoji: '🛍', keys: ['amazon','shopee','lazada','mall','clothes','shoes','fashion','zalora','uniqlo','h&m','ikea','online shop','taobao'] },
  { cat: 'Utilities',      emoji: '💡', keys: ['electric','water','internet','wifi','phone','bill','telco','maxis','celcom','digi','unifi','streamyx','astro','tnb','syabas'] },
  { cat: 'Health',         emoji: '❤️', keys: ['pharmacy','doctor','clinic','hospital','medicine','gym','fitness','dentist','optical','health','watsons','guardian','supplement'] },
  { cat: 'Education',      emoji: '📚', keys: ['book','course','tuition','school','college','university','udemy','coursera','workshop','seminar','stationery','exam'] },
  { cat: 'Rent',           emoji: '🏠', keys: ['rent','housing','apartment','condo','room','deposit','maintenance','renovation'] },
  { cat: 'Income',         emoji: '💼', keys: ['salary','wages','freelance','payment received','transfer in','income','bonus','allowance','dividend','commission','refund'] },
];

function autoCategory(desc) {
  const lower = desc.toLowerCase();
  for (const rule of CATEGORY_RULES) {
    if (rule.keys.some(k => lower.includes(k))) return rule;
  }
  return null;
}

function categoryEmoji(cat) {
  const found = CATEGORY_RULES.find(r => r.cat === cat);
  return found ? found.emoji : '◆';
}

// ── Formatting ───────────────────────────────────────────────────────────────
const fmt = n => {
  if (n >= 1000) return '$' + (n / 1000).toFixed(1) + 'k';
  return '$' + parseFloat(n).toFixed(2);
};

const fmtFull = n => '$' + parseFloat(n).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

// ── State ────────────────────────────────────────────────────────────────────
let currentMonth = new Date().toISOString().slice(0, 7);
let budget = 5000;
let transactions = [];
let summary = { income: 0, expenses: 0, byCategory: [], daily: [] };
let heatmapData = [];

// ── DOM refs ─────────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);

// ── Toast ────────────────────────────────────────────────────────────────────
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2500);
}

// ── API helpers ──────────────────────────────────────────────────────────────
async function api(path, opts = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

// ── Load data ────────────────────────────────────────────────────────────────
async function loadAll() {
  try {
    const [txData, sumData, hmData, budgetData] = await Promise.all([
      api(`/api/transactions?month=${currentMonth}`),
      api(`/api/summary?month=${currentMonth}`),
      api('/api/heatmap?weeks=26'),
      api('/api/budget'),
    ]);
    transactions = txData;
    summary      = sumData;
    heatmapData  = hmData;
    budget       = budgetData.monthly_limit;
    render();
  } catch (e) {
    toast('Failed to load data');
  }
}

// ── Month nav ────────────────────────────────────────────────────────────────
function monthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleString('default', { month: 'long', year: 'numeric' });
}

function changeMonth(delta) {
  const [y, m] = currentMonth.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  currentMonth = d.toISOString().slice(0, 7);
  loadAll();
}

$('prev-month').onclick = () => changeMonth(-1);
$('next-month').onclick = () => changeMonth(1);

// ── Render ───────────────────────────────────────────────────────────────────
function render() {
  $('month-label').textContent = monthLabel(currentMonth);

  // Hero
  $('hero-value').textContent = parseFloat(summary.expenses).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  // Burn rate
  const pct = Math.min(100, Math.round((summary.expenses / budget) * 100));
  const bar = $('burn-bar');
  bar.style.width = pct + '%';
  bar.className = 'burn-bar-fill ' + (pct < 60 ? 'burn-safe' : pct < 85 ? 'burn-warn' : 'burn-danger');
  $('burn-pct').textContent = pct + '%';

  // Stats
  const balance = summary.income - summary.expenses;
  $('stat-income').textContent   = fmt(summary.income);
  $('stat-expenses').textContent = fmt(summary.expenses);
  $('stat-balance').textContent  = fmt(Math.abs(balance));
  $('stat-balance').className    = 'stat-value ' + (balance >= 0 ? 'balance-pos' : 'balance-neg');

  renderDonut();
  renderBar();
  renderHeatmap();
  renderTxList();
}

// ── Donut Chart ──────────────────────────────────────────────────────────────
const PALETTE = ['#C9A84C','#4CAF7C','#4C7FC9','#C95050','#9B59B6','#E67E22','#1ABC9C','#E74C3C','#3498DB','#F39C12'];

function renderDonut() {
  const canvas = $('donut-chart');
  const ctx = canvas.getContext('2d');
  const legend = $('donut-legend');
  const data = summary.byCategory;
  const size = 160;
  canvas.width = size; canvas.height = size;
  ctx.clearRect(0, 0, size, size);

  if (!data.length) {
    ctx.fillStyle = '#1e1e1e';
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2 - 10, 0, Math.PI * 2);
    ctx.fill();
    legend.innerHTML = '<span style="color:var(--text-dim);font-size:11px">No data</span>';
    return;
  }

  const total = data.reduce((s, d) => s + d.total, 0);
  let startAngle = -Math.PI / 2;
  const cx = size / 2, cy = size / 2, r = size / 2 - 8, innerR = r * 0.58;

  data.forEach((d, i) => {
    const slice = (d.total / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, startAngle, startAngle + slice);
    ctx.closePath();
    ctx.fillStyle = PALETTE[i % PALETTE.length];
    ctx.fill();
    startAngle += slice;
  });

  // Inner circle
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.fillStyle = '#080808';
  ctx.fill();

  // Center text
  ctx.fillStyle = '#C9A84C';
  ctx.font = 'bold 13px DM Mono, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(fmtFull(total), cx, cy);

  // Legend
  legend.innerHTML = data.map((d, i) => `
    <div class="legend-item">
      <div class="legend-dot" style="background:${PALETTE[i % PALETTE.length]}"></div>
      <span class="legend-name">${d.category}</span>
      <span class="legend-pct">${Math.round((d.total / total) * 100)}%</span>
    </div>
  `).join('');
}

// ── Bar Chart ────────────────────────────────────────────────────────────────
function renderBar() {
  const canvas = $('bar-chart');
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.parentElement.clientWidth - 32;
  const h = 200;
  canvas.style.width  = w + 'px';
  canvas.style.height = h + 'px';
  canvas.width  = w * dpr;
  canvas.height = h * dpr;

  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);

  const daily = summary.daily;
  if (!daily.length) {
    ctx.fillStyle = '#2a2210';
    ctx.font = '11px DM Mono, monospace';
    ctx.fillText('No data', w / 2 - 20, h / 2);
    return;
  }

  const maxVal = Math.max(...daily.map(d => Math.max(d.spent, d.earned)), 1);
  const padding = { top: 16, bottom: 28, left: 8, right: 8 };
  const chartW = w - padding.left - padding.right;
  const chartH = h - padding.top - padding.bottom;
  const barW = Math.max(4, (chartW / daily.length) - 3);

  daily.forEach((d, i) => {
    const x = padding.left + i * (chartW / daily.length);

    // Expense bar
    const spentH = (d.spent / maxVal) * chartH;
    const grad = ctx.createLinearGradient(0, chartH + padding.top - spentH, 0, chartH + padding.top);
    grad.addColorStop(0, '#C9A84C');
    grad.addColorStop(1, 'rgba(201,168,76,0.2)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(x, padding.top + chartH - spentH, barW, spentH, [3, 3, 0, 0]);
    ctx.fill();

    // Date label (every 5th or so)
    if (i % Math.ceil(daily.length / 8) === 0) {
      ctx.fillStyle = '#6b6456';
      ctx.font = '9px DM Mono, monospace';
      ctx.fillText(d.date.slice(8), x, h - 8);
    }
  });

  // Baseline
  ctx.strokeStyle = '#1e1e1e';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padding.left, padding.top + chartH);
  ctx.lineTo(w - padding.right, padding.top + chartH);
  ctx.stroke();
}

// ── Heatmap ──────────────────────────────────────────────────────────────────
function renderHeatmap() {
  const grid   = $('heatmap-grid');
  const months = $('heatmap-months');
  grid.innerHTML = '';
  months.innerHTML = '';

  const weeks = 26;
  const today = new Date();
  const cells = [];
  const spendByDate = {};
  heatmapData.forEach(d => { spendByDate[d.date] = d.total; });

  // Calculate max for scaling
  const vals = Object.values(spendByDate);
  const maxSpend = vals.length ? Math.max(...vals) : 1;

  // Build 26 weeks of cells (Sun→Sat)
  const start = new Date(today);
  start.setDate(start.getDate() - (weeks * 7) + 1);
  // Align to Sunday
  start.setDate(start.getDate() - start.getDay());

  let lastMonth = -1;
  let monthCol  = 0;

  for (let w = 0; w < weeks; w++) {
    for (let day = 0; day < 7; day++) {
      const d = new Date(start);
      d.setDate(start.getDate() + w * 7 + day);
      const iso = d.toISOString().slice(0, 10);
      const spend = spendByDate[iso] || 0;
      const level = !spend ? 0 : spend < maxSpend * 0.25 ? 1 : spend < maxSpend * 0.5 ? 2 : spend < maxSpend * 0.75 ? 3 : 4;

      const cell = document.createElement('div');
      cell.className = 'heatmap-cell';
      cell.dataset.level = level;
      cell.title = iso + (spend ? ` — ${fmtFull(spend)}` : '');
      grid.appendChild(cell);
      cells.push({ d, iso });

      if (day === 0) {
        const m = d.getMonth();
        if (m !== lastMonth) {
          lastMonth = m;
          const lbl = document.createElement('div');
          lbl.className = 'heatmap-month-label';
          lbl.textContent = d.toLocaleString('default', { month: 'short' });
          lbl.style.gridColumnStart = w + 1;
          months.appendChild(lbl);
        }
      }
    }
  }
}

// ── Transaction List ─────────────────────────────────────────────────────────
function renderTxList() {
  const list = $('tx-list');
  if (!transactions.length) {
    list.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">◆</div>
        <div>No transactions yet.<br>Tap + to add one.</div>
      </div>`;
    return;
  }

  list.innerHTML = transactions.map((tx, i) => `
    <div class="tx-item" style="animation-delay:${i * 30}ms">
      <div class="tx-icon">${categoryEmoji(tx.category)}</div>
      <div class="tx-info">
        <div class="tx-desc">${escHtml(tx.description)}</div>
        <div class="tx-meta">${tx.category.toUpperCase()} · ${tx.date}</div>
      </div>
      <div class="tx-right">
        <div class="tx-amount ${tx.type}">${tx.type === 'income' ? '+' : '-'}${fmtFull(tx.amount)}</div>
      </div>
      <button class="tx-delete" data-id="${tx.id}" title="Delete">✕</button>
    </div>
  `).join('');

  list.querySelectorAll('.tx-delete').forEach(btn => {
    btn.onclick = () => deleteTransaction(+btn.dataset.id);
  });
}

function escHtml(s) {
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

// ── Add Transaction ──────────────────────────────────────────────────────────
let selectedType = 'expense';

function openModal() {
  $('amount-input').value = '';
  $('desc-input').value   = '';
  $('date-input').value   = new Date().toISOString().slice(0, 10);
  $('auto-tag').classList.remove('show');
  setType('expense');
  $('modal-backdrop').classList.add('open');
  setTimeout(() => $('amount-input').focus(), 400);
}

function closeModal() {
  $('modal-backdrop').classList.remove('open');
}

function setType(type) {
  selectedType = type;
  document.querySelectorAll('.type-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.type === type);
  });
}

$('fab').onclick = openModal;
$('modal-backdrop').onclick = e => { if (e.target === $('modal-backdrop')) closeModal(); };
document.querySelectorAll('.type-btn').forEach(b => b.onclick = () => setType(b.dataset.type));

// Auto-categorize on description input
$('desc-input').addEventListener('input', () => {
  const val = $('desc-input').value;
  const match = autoCategory(val);
  const tag = $('auto-tag');
  if (match && val.length > 2) {
    $('auto-tag-text').textContent = match.cat;
    $('category-select').value = match.cat;
    tag.classList.add('show');
  } else {
    tag.classList.remove('show');
  }
});

$('submit-btn').onclick = async () => {
  const amount = parseFloat($('amount-input').value);
  const desc   = $('desc-input').value.trim();
  const cat    = $('category-select').value;
  const date   = $('date-input').value;

  if (!amount || amount <= 0) { toast('Enter a valid amount'); return; }
  if (!desc)                   { toast('Add a description'); return; }
  if (!date)                   { toast('Pick a date'); return; }

  try {
    $('submit-btn').textContent = '…';
    await api('/api/transactions', {
      method: 'POST',
      body: { amount, description: desc, category: cat, type: selectedType, date }
    });
    closeModal();
    toast(selectedType === 'expense' ? '— Expense logged' : '+ Income logged');
    await loadAll();
  } catch {
    toast('Failed to save');
  } finally {
    $('submit-btn').textContent = 'Add Transaction';
  }
};

// ── Delete ───────────────────────────────────────────────────────────────────
async function deleteTransaction(id) {
  try {
    await api(`/api/transactions/${id}`, { method: 'DELETE' });
    toast('Deleted');
    await loadAll();
  } catch {
    toast('Failed to delete');
  }
}

$('clear-all-btn').onclick = async () => {
  if (!transactions.length) return;
  if (!confirm(`Delete all ${transactions.length} transactions this month?`)) return;
  await Promise.all(transactions.map(tx => api(`/api/transactions/${tx.id}`, { method: 'DELETE' })));
  toast('Cleared');
  await loadAll();
};

// ── Budget Modal ─────────────────────────────────────────────────────────────
$('budget-btn').onclick = () => {
  $('budget-input').value = budget;
  $('budget-modal').classList.add('open');
};
$('budget-cancel').onclick = () => $('budget-modal').classList.remove('open');
$('budget-save').onclick = async () => {
  const val = parseFloat($('budget-input').value);
  if (!val || val <= 0) { toast('Invalid budget'); return; }
  try {
    await api('/api/budget', { method: 'PUT', body: { monthly_limit: val } });
    budget = val;
    $('budget-modal').classList.remove('open');
    toast('Budget updated');
    render();
  } catch {
    toast('Failed to update budget');
  }
};

// ── Chart Tabs ───────────────────────────────────────────────────────────────
document.querySelectorAll('.chart-tab').forEach(tab => {
  tab.onclick = () => {
    document.querySelectorAll('.chart-tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.chart-panel').forEach(p => p.classList.remove('active'));
    tab.classList.add('active');
    $(`panel-${tab.dataset.chart}`).classList.add('active');
    if (tab.dataset.chart === 'bar') renderBar();
  };
});

// ── PWA Service Worker ───────────────────────────────────────────────────────
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

// ── Generate PWA icons via canvas ────────────────────────────────────────────
function generateIcon(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');

  const r = size * 0.19;
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.lineTo(size - r, 0);
  ctx.quadraticCurveTo(size, 0, size, r);
  ctx.lineTo(size, size - r);
  ctx.quadraticCurveTo(size, size, size - r, size);
  ctx.lineTo(r, size);
  ctx.quadraticCurveTo(0, size, 0, size - r);
  ctx.lineTo(0, r);
  ctx.quadraticCurveTo(0, 0, r, 0);
  ctx.closePath();
  ctx.fillStyle = '#080808';
  ctx.fill();

  ctx.fillStyle = '#C9A84C';
  ctx.font = `bold ${size * 0.55}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('V', size / 2, size / 2 + size * 0.04);

  return c.toDataURL('image/png');
}

// Patch manifest icons with canvas-generated PNGs
(function patchIcons() {
  try {
    const icon192 = generateIcon(192);
    const icon512 = generateIcon(512);
    const link192 = document.createElement('link');
    link192.rel = 'apple-touch-icon';
    link192.href = icon192;
    document.head.appendChild(link192);
  } catch {}
})();

// ── Init ─────────────────────────────────────────────────────────────────────
loadAll();
