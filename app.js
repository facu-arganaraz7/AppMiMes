/**
 * ============================================================
 *  MiMes — Gestor Mensual de Gastos Personales
 *  Vanilla JS puro | Sin dependencias externas
 * ============================================================
 */

/* ============================================================
   ESTADO GLOBAL
   ============================================================ */

const STORAGE_KEY = 'mimes_v1';

const state = {
  currentMonth: todayMonthKey(), // 'YYYY-MM'
  data: {},                      // { 'YYYY-MM': { income, expenses[], savings[] } }
  editingExpenseId: null,
  editingSavingId: null,
};

/* ============================================================
   HELPERS BÁSICOS
   ============================================================ */

function el(id) {
  return document.getElementById(id);
}

function todayMonthKey() {
  const now = new Date();
  const year = Math.max(2026, now.getFullYear());
  const month = (year === 2026 && now.getFullYear() < 2026) ? 1 : now.getMonth() + 1;
  return `${year}-${String(month).padStart(2, '0')}`;
}

function todayISO() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** Datos del mes activo — los inicializa si no existen */
function monthData() {
  const k = state.currentMonth;
  if (!state.data[k]) {
    state.data[k] = { income: 0, expenses: [], savings: [] };
  }
  // Compatibilidad con datos guardados antes de la feature de ahorros
  if (!state.data[k].savings) state.data[k].savings = [];
  return state.data[k];
}

/** Escapa caracteres HTML para prevenir XSS */
function escapeHTML(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* ============================================================
   PERSISTENCIA
   ============================================================ */

function saveData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data));
  } catch {
    showToast('⚠ No se pudo guardar (almacenamiento lleno)', 'error');
  }
}

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) state.data = JSON.parse(raw);
  } catch {
    state.data = {};
  }
}

/* ============================================================
   FORMATEO
   ============================================================ */

/**
 * Formatea un número como moneda argentina.
 * Usa punto como separador de miles y coma para decimales.
 * Ej: 1234567.8 → "$ 1.234.567,80"
 */
function fmt(n) {
  const num = Number(n);
  if (isNaN(num)) return '$ 0,00';
  return '$ ' + num.toLocaleString('es-AR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Parsea el valor de un input numérico.
 * Acepta tanto punto como coma como separador decimal.
 * Maneja también separadores de miles.
 */
function parseNumericInput(inputId) {
  const raw = el(inputId).value.trim();
  if (!raw) return NaN;

  const lastComma = raw.lastIndexOf(',');
  const lastDot   = raw.lastIndexOf('.');

  let normalized;
  if (lastComma > lastDot) {
    // Formato europeo/argentino: 1.234,56 → eliminar puntos, coma → punto
    normalized = raw.replace(/\./g, '').replace(',', '.');
  } else {
    // Formato con punto decimal: 1234.56 → eliminar comas de miles
    normalized = raw.replace(/,/g, '');
  }

  return parseFloat(normalized);
}

/** Formatea fecha ISO (YYYY-MM-DD) como DD/MM/YYYY */
function fmtDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

/** Nombre legible del mes a partir de la clave YYYY-MM */
function monthName(key) {
  const [y, m] = key.split('-');
  const date = new Date(Number(y), Number(m) - 1, 1);
  const name = date.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** Nombre legible del tipo de ahorro */
function savingTypeName(type) {
  const map = {
    banco:    'Cuenta bancaria',
    virtual:  'Billetera virtual',
    efectivo: 'Efectivo',
    otro:     'Otro',
  };
  return map[type] || type;
}

/** 
 * Verifica si una fecha está en el rango permitido:
 * Desde 01/01/2026 hasta hoy (inclusive).
 */
function isDateInRange(isoDate) {
  if (!isoDate) return false;
  const date  = new Date(isoDate + 'T00:00:00');
  const start = new Date(2026, 0, 1);
  const end   = new Date();
  // Normalizamos end a fin del día para incluir hoy
  end.setHours(23, 59, 59, 999);
  return date >= start && date <= end;
}

/* ============================================================
   TOAST
   ============================================================ */

let _toastTimer = null;

function showToast(msg, type = '') {
  const toast = el('toast');
  toast.textContent = msg;
  toast.className = 'toast ' + type;
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => toast.classList.add('hidden'), 2800);
}

/* ============================================================
   NAVEGACIÓN DE MES
   ============================================================ */

function changeMonth(delta) {
  const [y, m] = state.currentMonth.split('-').map(Number);
  const date = new Date(y, m - 1 + delta, 1);
  
  // No permitir navegar antes de enero de 2026
  if (date.getFullYear() < 2026) {
    showToast('Solo se permiten datos desde 2026', 'info');
    return;
  }

  // No permitir navegar al futuro (opcional, pero recomendado)
  const today = new Date();
  if (date > new Date(today.getFullYear(), today.getMonth(), 1)) {
    showToast('No se puede navegar al futuro', 'info');
    return;
  }

  state.currentMonth =
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  renderAll();
}

/* ============================================================
   RESUMEN FINANCIERO
   ============================================================ */

function calcSummary() {
  const { income, expenses: allExpenses } = monthData();
  const expenses = allExpenses.filter(e => isDateInRange(e.date));
  const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
  const balance = income - totalExpenses;
  return { income, totalExpenses, balance };
}

function renderSummary() {
  const { income, totalExpenses, balance } = calcSummary();

  el('summaryIncome').textContent   = fmt(income);
  el('summaryExpenses').textContent = fmt(totalExpenses);
  el('summaryBalance').textContent  = fmt(balance);

  const card = el('balanceCard');
  const bar  = el('balanceBar');

  card.classList.remove('positive', 'negative');
  bar.classList.remove('danger');

  if (income > 0) {
    const pct = Math.min(100, Math.max(0, (balance / income) * 100));
    bar.style.width = pct + '%';
  } else {
    bar.style.width = '0%';
  }

  if (balance >= 0) {
    card.classList.add('positive');
  } else {
    card.classList.add('negative');
    bar.classList.add('danger');
  }
}

/* ============================================================
   INGRESOS
   ============================================================ */

function openIncomeModal() {
  const income = monthData().income;
  el('incomeInput').value = income > 0 ? income : '';
  el('incomeModal').classList.remove('hidden');
  setTimeout(() => el('incomeInput').focus(), 60);
}

function saveIncome() {
  const val = parseNumericInput('incomeInput');
  if (isNaN(val) || val < 0) {
    showToast('⚠ Ingresá un monto válido', 'error');
    return;
  }
  monthData().income = val;
  saveData();
  el('incomeModal').classList.add('hidden');
  renderSummary();
  renderSavings();
  showToast('✓ Ingreso guardado', 'success');
}

function closeIncomeModal() {
  el('incomeModal').classList.add('hidden');
}

/* ============================================================
   AHORROS
   ============================================================ */

function totalSavings() {
  return monthData().savings.reduce((sum, a) => sum + a.amount, 0);
}

function renderSavings() {
  const savings = monthData().savings;
  const total   = totalSavings();
  const income  = monthData().income;
  const wrap    = el('savingsList');

  el('savingsTotal').textContent = fmt(total);

  const pct = income > 0 ? Math.min(100, (total / income) * 100) : 0;
  el('savingsBar').style.width = pct + '%';
  el('savingsPct').textContent = income > 0
    ? `${pct.toFixed(1)}% del ingreso mensual`
    : '';

  if (savings.length === 0) {
    wrap.innerHTML = '<p class="empty-hint">Sin cuentas de ahorro registradas.</p>';
    return;
  }

  const ICONS = { banco: '🏦', virtual: '📲', efectivo: '💵', otro: '📦' };

  wrap.innerHTML = savings.map(a => `
    <div class="saving-item">
      <span class="saving-icon">${ICONS[a.type] || '💰'}</span>
      <div class="saving-info">
        <div class="saving-name">${escapeHTML(a.name)}</div>
        <div class="saving-type-label">${savingTypeName(a.type)}</div>
      </div>
      <span class="saving-amount">${fmt(a.amount)}</span>
      <div class="action-btns">
        <button class="icon-btn edit" data-sid="${a.id}" title="Editar">✎</button>
        <button class="icon-btn del"  data-sid="${a.id}" title="Eliminar">✕</button>
      </div>
    </div>
  `).join('');
}

function addSaving() {
  const name   = el('savingName').value.trim();
  const amount = parseNumericInput('savingAmount');
  const type   = el('savingType').value;

  if (!name || isNaN(amount) || amount < 0) {
    showToast('⚠ Completá nombre y monto válido', 'error');
    return;
  }

  monthData().savings.push({ id: Date.now(), name, amount, type });
  saveData();
  el('savingName').value   = '';
  el('savingAmount').value = '';
  renderSavings();
  showToast('✓ Ahorro registrado', 'success');
}

function deleteSaving(sid) {
  const d = monthData();
  d.savings = d.savings.filter(a => a.id !== Number(sid));
  saveData();
  renderSavings();
  showToast('Ahorro eliminado', '');
}

function openEditSavingModal(sid) {
  const item = monthData().savings.find(a => a.id === Number(sid));
  if (!item) return;
  state.editingSavingId = item.id;
  el('editSavingName').value   = item.name;
  el('editSavingAmount').value = item.amount;
  el('editSavingType').value   = item.type;
  el('editSavingModal').classList.remove('hidden');
}

function saveEditSaving() {
  const name   = el('editSavingName').value.trim();
  const amount = parseNumericInput('editSavingAmount');
  const type   = el('editSavingType').value;

  if (!name || isNaN(amount) || amount < 0) {
    showToast('⚠ Completá todos los campos', 'error');
    return;
  }

  const savings = monthData().savings;
  const idx = savings.findIndex(a => a.id === state.editingSavingId);
  if (idx !== -1) {
    savings[idx] = { ...savings[idx], name, amount, type };
  }

  saveData();
  state.editingSavingId = null;
  el('editSavingModal').classList.add('hidden');
  renderSavings();
  showToast('✓ Ahorro actualizado', 'success');
}

function closeEditSavingModal() {
  state.editingSavingId = null;
  el('editSavingModal').classList.add('hidden');
}

/* ============================================================
   GASTOS
   ============================================================ */

function addExpense() {
  const desc   = el('expDesc').value.trim();
  const amount = parseNumericInput('expAmount');
  const date   = el('expDate').value;
  const selVal   = el('expCategorySelect').value;
  const custom   = el('expCategoryCustom').value.trim();
  const category = selVal === 'custom' ? custom : selVal;

  if (!desc || isNaN(amount) || amount <= 0 || !date) {
    el('formError').classList.remove('hidden');
    return;
  }
  
  if (!isDateInRange(date)) {
    showToast('⚠ La fecha debe estar entre 01/01/2026 y hoy', 'error');
    return;
  }

  el('formError').classList.add('hidden');

  monthData().expenses.push({
    id: Date.now(),
    description: desc,
    amount,
    date,
    category: category || '',
  });

  saveData();
  renderAll();

  // Limpiar formulario
  el('expDesc').value = '';
  el('expAmount').value = '';
  el('expCategorySelect').value = '';
  el('expCategoryCustom').value = '';
  el('expCategoryCustom').classList.add('hidden');
  el('expDate').value = todayISO();
  el('expDesc').focus();

  showToast('✓ Gasto agregado', 'success');
}

function deleteExpense(id) {
  const d = monthData();
  d.expenses = d.expenses.filter(e => e.id !== Number(id));
  saveData();
  renderAll();
  showToast('Gasto eliminado', '');
}

function openEditExpenseModal(id) {
  const expense = monthData().expenses.find(e => e.id === Number(id));
  if (!expense) return;
  state.editingExpenseId = expense.id;
  el('editDesc').value     = expense.description;
  el('editAmount').value   = expense.amount;
  el('editDate').value     = expense.date;
  el('editCategory').value = expense.category;
  el('editModal').classList.remove('hidden');
}

function saveEditExpense() {
  const desc     = el('editDesc').value.trim();
  const amount   = parseNumericInput('editAmount');
  const date     = el('editDate').value;
  const category = el('editCategory').value.trim();

  if (!desc || isNaN(amount) || amount <= 0 || !date) {
    showToast('⚠ Completá todos los campos', 'error');
    return;
  }
  
  if (!isDateInRange(date)) {
    showToast('⚠ La fecha debe estar entre 01/01/2026 y hoy', 'error');
    return;
  }

  const expenses = monthData().expenses;
  const idx = expenses.findIndex(e => e.id === state.editingExpenseId);
  if (idx !== -1) {
    expenses[idx] = { ...expenses[idx], description: desc, amount, date, category };
  }

  saveData();
  state.editingExpenseId = null;
  el('editModal').classList.add('hidden');
  renderAll();
  showToast('✓ Gasto actualizado', 'success');
}

function closeEditExpenseModal() {
  state.editingExpenseId = null;
  el('editModal').classList.add('hidden');
}

/* ============================================================
   LIMPIAR MES
   ============================================================ */

function clearMonth() {
  if (!confirm(`¿Eliminar todos los datos de ${monthName(state.currentMonth)}?`)) return;
  delete state.data[state.currentMonth];
  saveData();
  renderAll();
  showToast('Mes limpiado', '');
}

/* ============================================================
   FILTROS Y ORDENAMIENTO
   ============================================================ */

function filteredExpenses() {
  const cat    = el('filterCategory').value;
  const sort   = el('sortBy').value;
  const search = el('searchInput').value.toLowerCase().trim();

  let list = monthData().expenses.filter(e => isDateInRange(e.date));

  if (cat)    list = list.filter(e => e.category === cat);
  if (search) list = list.filter(e =>
    e.description.toLowerCase().includes(search) ||
    (e.category || '').toLowerCase().includes(search)
  );

  list.sort((a, b) => {
    switch (sort) {
      case 'date-desc':   return b.date.localeCompare(a.date);
      case 'date-asc':    return a.date.localeCompare(b.date);
      case 'amount-desc': return b.amount - a.amount;
      case 'amount-asc':  return a.amount - b.amount;
      default:            return 0;
    }
  });

  return list;
}

/* ============================================================
   RENDERIZADO — lista de gastos
   ============================================================ */

function renderExpenseList() {
  const list  = filteredExpenses();
  const total = monthData().expenses.length;
  const wrap  = el('expenseList');

  el('expenseCount').textContent = `${total} gasto${total !== 1 ? 's' : ''}`;

  if (list.length === 0) {
    wrap.innerHTML = total === 0
      ? `<div class="empty-state">
           <span class="empty-icon">💸</span>
           <p>No hay gastos registrados.<br>¡Agrega tu primer gasto!</p>
         </div>`
      : `<div class="empty-state">
           <span class="empty-icon">🔍</span>
           <p>Sin resultados para el filtro aplicado.</p>
         </div>`;
    return;
  }

  wrap.innerHTML = list.map(e => `
    <div class="expense-item">
      <div class="exp-info">
        <div class="exp-desc" title="${escapeHTML(e.description)}">${escapeHTML(e.description)}</div>
        <div class="exp-meta">
          <span>${fmtDate(e.date)}</span>
        </div>
      </div>
      <span class="exp-cat-badge">${escapeHTML(e.category) || '—'}</span>
      <span class="exp-amount">${fmt(e.amount)}</span>
      <div class="action-btns">
        <button class="icon-btn edit" data-id="${e.id}" title="Editar">✎</button>
        <button class="icon-btn del"  data-id="${e.id}" title="Eliminar">✕</button>
      </div>
    </div>
  `).join('');
}

/* ============================================================
   RENDERIZADO — filtro de categorías
   ============================================================ */

function renderCategoryFilter() {
  const categories = [...new Set(
    monthData().expenses.map(e => e.category).filter(Boolean)
  )].sort();

  const sel = el('filterCategory');
  const cur = sel.value;
  sel.innerHTML = '<option value="">Todas las categorías</option>' +
    categories.map(c => `<option value="${escapeHTML(c)}">${escapeHTML(c)}</option>`).join('');
  if (categories.includes(cur)) sel.value = cur;
}

/* ============================================================
   RENDERIZADO — gastos hormiga
   ============================================================ */

function renderAntList() {
  const allExpenses = monthData().expenses;
  const expenses = allExpenses.filter(e => isDateInRange(e.date));
  const wrap = el('antList');

  const groups = {};
  for (const e of expenses) {
    const key = e.description.toLowerCase().trim();
    if (!groups[key]) {
      groups[key] = { label: e.description, count: 0, total: 0, category: e.category };
    }
    groups[key].count++;
    groups[key].total += e.amount;
  }

  const repeated = Object.values(groups)
    .filter(g => g.count >= 2)
    .sort((a, b) => b.count - a.count);

  if (repeated.length === 0) {
    wrap.innerHTML = '<p class="empty-hint">Sin gastos repetidos este mes.</p>';
    return;
  }

  wrap.innerHTML = repeated.map(g => {
    const hot = g.count >= 4;
    return `
      <div class="ant-item ${hot ? 'hot' : ''}">
        <div class="ant-badge">${g.count}x</div>
        <div class="ant-info">
          <div class="ant-name">${escapeHTML(g.label)}</div>
          <div class="ant-meta">${escapeHTML(g.category) || 'Sin categoría'}</div>
        </div>
        <div class="ant-total">${fmt(g.total)}</div>
      </div>
    `;
  }).join('');
}

/* ============================================================
   RENDERIZADO — gráfico de barras por categoría
   ============================================================ */

const BAR_COLORS = ['c0','c1','c2','c3','c4','c5','c6','c7','c8','c9'];

function renderCategoryChart() {
  const allExpenses = monthData().expenses;
  const expenses = allExpenses.filter(e => isDateInRange(e.date));
  const wrap = el('categoryChart');

  if (expenses.length === 0) {
    wrap.innerHTML = '<p class="empty-hint">Sin datos para mostrar.</p>';
    return;
  }

  const cats = {};
  for (const e of expenses) {
    const k = e.category || 'Sin categoría';
    cats[k] = (cats[k] || 0) + e.amount;
  }

  const sorted = Object.entries(cats).sort((a, b) => b[1] - a[1]);
  const max = sorted[0][1];

  wrap.innerHTML = sorted.map(([cat, amount], i) => {
    const pct = max > 0 ? (amount / max) * 100 : 0;
    return `
      <div class="cat-bar-row">
        <div class="cat-bar-label" title="${escapeHTML(cat)}">${escapeHTML(cat)}</div>
        <div class="cat-bar-track">
          <div class="cat-bar-fill ${BAR_COLORS[i % BAR_COLORS.length]}" style="width:${pct}%"></div>
        </div>
        <div class="cat-bar-amount">${fmt(amount)}</div>
      </div>
    `;
  }).join('');
}

/* ============================================================
   RENDER GLOBAL
   ============================================================ */

function renderAll() {
  const [y, m] = state.currentMonth.split('-').map(Number);
  const curDate = new Date(y, m - 1, 1);
  const today = new Date();
  const nextDate = new Date(y, m, 1);

  // Deshabilitar botón previo si estamos en Enero 2026
  el('prevMonth').disabled = (y <= 2026 && m <= 1);
  el('prevMonth').style.opacity = (y <= 2026 && m <= 1) ? '0.3' : '1';
  el('prevMonth').style.cursor = (y <= 2026 && m <= 1) ? 'not-allowed' : 'pointer';

  // Deshabilitar botón siguiente si estamos en el mes actual
  const isFuture = nextDate > new Date(today.getFullYear(), today.getMonth(), 1);
  el('nextMonth').disabled = isFuture;
  el('nextMonth').style.opacity = isFuture ? '0.3' : '1';
  el('nextMonth').style.cursor = isFuture ? 'not-allowed' : 'pointer';

  el('monthLabel').textContent = monthName(state.currentMonth);
  renderSummary();
  renderCategoryFilter();
  renderExpenseList();
  renderAntList();
  renderCategoryChart();
  renderSavings();
}

/* ============================================================
   EXPORTAR PDF
   ============================================================ */

function exportPDF() {
  const { income, totalExpenses, balance } = calcSummary();
  const month    = monthName(state.currentMonth);
  const allExpenses = monthData().expenses;
  const expenses = allExpenses.filter(e => isDateInRange(e.date));
  const savings  = monthData().savings;

  // Gastos por categoría
  const cats = {};
  for (const e of expenses) {
    const k = e.category || 'Sin categoría';
    cats[k] = (cats[k] || 0) + e.amount;
  }
  const catRows = Object.entries(cats)
    .sort((a, b) => b[1] - a[1])
    .map(([c, v]) => `<tr><td>${c}</td><td class="r">${fmt(v)}</td></tr>`)
    .join('');

  // Gastos hormiga
  const groups = {};
  for (const e of expenses) {
    const key = e.description.toLowerCase().trim();
    if (!groups[key]) groups[key] = { label: e.description, count: 0, total: 0 };
    groups[key].count++;
    groups[key].total += e.amount;
  }
  const antRows = Object.values(groups)
    .filter(g => g.count >= 2)
    .sort((a, b) => b.count - a.count)
    .map(g => `<tr${g.count >= 4 ? ' class="hot"' : ''}>
      <td>${g.label}</td><td class="c">${g.count}x</td><td class="r">${fmt(g.total)}</td>
    </tr>`)
    .join('');

  // Detalle de gastos
  const expRows = [...expenses]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(e => `<tr>
      <td>${fmtDate(e.date)}</td>
      <td>${e.description}</td>
      <td>${e.category || '—'}</td>
      <td class="r">${fmt(e.amount)}</td>
    </tr>`)
    .join('');

  // Ahorros
  const totalSav = savings.reduce((s, a) => s + a.amount, 0);
  const savRows = savings
    .map(a => `<tr>
      <td>${a.name}</td>
      <td>${savingTypeName(a.type)}</td>
      <td class="r">${fmt(a.amount)}</td>
    </tr>`)
    .join('');

  const printWin = window.open('', '_blank');
  if (!printWin) {
    showToast('⚠ Permitir ventanas emergentes para exportar PDF', 'error');
    return;
  }

  printWin.document.write(`<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>MiMes — ${month}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 12px; color: #111; padding: 36px; }
    h1 { font-size: 22px; font-weight: 800; margin-bottom: 4px; }
    .sub { color: #666; font-size: 11px; margin-bottom: 28px; }
    h2 { font-size: 13px; font-weight: 700; text-transform: uppercase;
         letter-spacing: .06em; margin: 24px 0 8px;
         border-bottom: 2px solid #111; padding-bottom: 5px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 4px; }
    th { text-align: left; font-size: 10px; text-transform: uppercase;
         letter-spacing: .06em; color: #555; padding: 5px 8px; background: #f4f4f4; }
    td { padding: 6px 8px; border-bottom: 1px solid #eee; font-size: 12px; }
    .r { text-align: right; font-weight: 600; }
    .c { text-align: center; }
    .hot td { background: #fff5f5; color: #c00; }
    .grid3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; margin-bottom: 4px; }
    .card { border: 1px solid #ddd; border-radius: 8px; padding: 12px 16px; }
    .lbl { font-size: 9px; text-transform: uppercase; letter-spacing: .1em; color: #888; margin-bottom: 4px; }
    .val { font-size: 18px; font-weight: 800; }
    .green { color: #16a34a; }
    .red   { color: #dc2626; }
    .footer { margin-top: 36px; padding-top: 10px; border-top: 1px solid #eee; font-size: 10px; color: #aaa; }
    @media print { body { padding: 20px; } }
  </style>
</head>
<body>
  <h1>◈ MiMes — Resumen Mensual</h1>
  <p class="sub">Período: <strong>${month}</strong> &nbsp;·&nbsp; Generado el ${new Date().toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' })}</p>

  <h2>Resumen financiero</h2>
  <div class="grid3">
    <div class="card"><div class="lbl">Ingresos</div><div class="val green">${fmt(income)}</div></div>
    <div class="card"><div class="lbl">Gastos totales</div><div class="val red">${fmt(totalExpenses)}</div></div>
    <div class="card"><div class="lbl">Saldo disponible</div><div class="val ${balance >= 0 ? 'green' : 'red'}">${fmt(balance)}</div></div>
  </div>

  ${savings.length > 0 ? `
  <h2>Ahorros — Total: ${fmt(totalSav)}</h2>
  <table>
    <thead><tr><th>Cuenta</th><th>Tipo</th><th class="r">Monto</th></tr></thead>
    <tbody>${savRows}</tbody>
  </table>` : ''}

  <h2>Gastos por categoría</h2>
  <table>
    <thead><tr><th>Categoría</th><th class="r">Total</th></tr></thead>
    <tbody>${catRows || '<tr><td colspan="2">Sin gastos registrados</td></tr>'}</tbody>
  </table>

  ${antRows ? `
  <h2>Gastos hormiga (repetidos 2 o más veces)</h2>
  <table>
    <thead><tr><th>Descripción</th><th class="c">Veces</th><th class="r">Total</th></tr></thead>
    <tbody>${antRows}</tbody>
  </table>` : ''}

  <h2>Detalle de gastos (${expenses.length})</h2>
  <table>
    <thead><tr><th>Fecha</th><th>Descripción</th><th>Categoría</th><th class="r">Monto</th></tr></thead>
    <tbody>${expRows || '<tr><td colspan="4">Sin gastos registrados</td></tr>'}</tbody>
  </table>

  <p class="footer">Generado con MiMes · Gestor de Gastos Personales</p>
</body>
</html>`);

  printWin.document.close();
  printWin.focus();
  setTimeout(() => printWin.print(), 500);
}

/* ============================================================
   EVENTOS
   ============================================================ */

function initEvents() {

  /* Navegación de mes */
  el('prevMonth').addEventListener('click', () => changeMonth(-1));
  el('nextMonth').addEventListener('click', () => changeMonth(+1));

  /* Ingreso mensual */
  el('editIncomeBtn').addEventListener('click', openIncomeModal);
  el('saveIncomeBtn').addEventListener('click', saveIncome);
  el('cancelIncomeBtn').addEventListener('click', closeIncomeModal);
  el('incomeInput').addEventListener('keydown', e => {
    if (e.key === 'Enter')  saveIncome();
    if (e.key === 'Escape') closeIncomeModal();
  });
  el('incomeModal').addEventListener('click', e => {
    if (e.target === el('incomeModal')) closeIncomeModal();
  });

  /* Formulario de gastos */
  el('addExpenseBtn').addEventListener('click', addExpense);
  el('expDesc').addEventListener('keydown',   e => { if (e.key === 'Enter') el('expAmount').focus(); });
  el('expAmount').addEventListener('keydown', e => { if (e.key === 'Enter') el('expDate').focus(); });
  el('expDate').addEventListener('keydown',   e => { if (e.key === 'Enter') addExpense(); });

  // Categoría personalizada
  el('expCategorySelect').addEventListener('change', () => {
    const isCustom = el('expCategorySelect').value === 'custom';
    el('expCategoryCustom').classList.toggle('hidden', !isCustom);
    if (isCustom) el('expCategoryCustom').focus();
    else el('expCategoryCustom').value = '';
  });

  // Limpiar error al escribir
  ['expDesc', 'expAmount', 'expDate'].forEach(id =>
    el(id).addEventListener('input', () => el('formError').classList.add('hidden'))
  );

  /* Lista de gastos (delegación) */
  el('expenseList').addEventListener('click', e => {
    const btn = e.target.closest('.icon-btn');
    if (!btn) return;
    const id = btn.dataset.id;
    if (!id) return;
    if (btn.classList.contains('del'))  deleteExpense(id);
    if (btn.classList.contains('edit')) openEditExpenseModal(id);
  });

  /* Modal editar gasto */
  el('saveEditBtn').addEventListener('click', saveEditExpense);
  el('cancelEditBtn').addEventListener('click', closeEditExpenseModal);
  el('editModal').addEventListener('click', e => {
    if (e.target === el('editModal')) closeEditExpenseModal();
  });
  el('editModal').addEventListener('keydown', e => {
    if (e.key === 'Escape') closeEditExpenseModal();
  });

  /* Filtros */
  el('filterCategory').addEventListener('change', renderExpenseList);
  el('sortBy').addEventListener('change', renderExpenseList);
  el('searchInput').addEventListener('input', renderExpenseList);

  /* Exportar PDF */
  el('exportPdfBtn').addEventListener('click', exportPDF);

  /* Limpiar mes */
  el('clearAllBtn').addEventListener('click', clearMonth);

  /* Ahorros */
  el('addSavingBtn').addEventListener('click', addSaving);
  el('savingName').addEventListener('keydown', e => {
    if (e.key === 'Enter') el('savingAmount').focus();
  });
  el('savingAmount').addEventListener('keydown', e => {
    if (e.key === 'Enter') addSaving();
  });

  el('savingsList').addEventListener('click', e => {
    const btn = e.target.closest('.icon-btn');
    if (!btn) return;
    const sid = btn.dataset.sid;
    if (!sid) return;
    if (btn.classList.contains('del'))  deleteSaving(sid);
    if (btn.classList.contains('edit')) openEditSavingModal(sid);
  });

  el('saveEditSavingBtn').addEventListener('click', saveEditSaving);
  el('cancelEditSavingBtn').addEventListener('click', closeEditSavingModal);
  el('editSavingModal').addEventListener('click', e => {
    if (e.target === el('editSavingModal')) closeEditSavingModal();
  });
  el('editSavingModal').addEventListener('keydown', e => {
    if (e.key === 'Escape') closeEditSavingModal();
  });
}

/* ============================================
   INICIALIZACIÓN
   ============================================ */

/** Configura los límites de fecha permitidos en los inputs (2026 - Hoy) */
function setupDateInputs() {
  const min = '2026-01-01';
  const max = todayISO();
  
  ['expDate', 'editDate'].forEach(id => {
    const input = el(id);
    if (input) {
      input.min = min;
      input.max = max;
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  loadData();
  setupDateInputs();
  el('expDate').value = todayISO();
  initEvents();
  renderAll();
});
