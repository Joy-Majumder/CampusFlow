import { api } from '../api.js';
import { esc, labelFor, pluralize } from '../format.js';
import { icon, refreshIcons, emptyState } from '../ui.js';

const PIE_COLORS = [
  '#b7442b', '#1f3a31', '#c69b4b', '#4e6a7a', '#7c8c5c',
  '#c3653f', '#75536b', '#3f7a72', '#a88b63', '#8f3b2a',
  '#9b6b3f', '#5d6f8c', '#8a6f5a', '#6d8b74',
];

// Every report is visualised as a donut chart. Grouped reports count rows in a
// category; value reports sum a numeric column from the SQL result.
const REPORT_VIEWS = {
  1: { groupBy: 'facility_name', chartTitle: 'Confirmed bookings by facility', centerLabel: 'bookings', unitPlural: 'confirmed bookings', unitSingular: 'confirmed booking' },
  2: { groupBy: 'equipment_category', chartTitle: 'Allocations by equipment category', centerLabel: 'allocations', unitPlural: 'equipment allocations', unitSingular: 'equipment allocation' },
  3: { groupBy: 'request_status', chartTitle: 'Assigned requests by status', centerLabel: 'requests', unitPlural: 'assigned requests', unitSingular: 'assigned request' },
  4: { groupBy: 'facility_type', distinctBy: 'facility_name', chartTitle: 'Facilities by type', centerLabel: 'facilities', unitPlural: 'facilities', unitSingular: 'facility' },
  5: { labelKey: 'full_name', valueKey: 'total_bookings', chartTitle: 'Bookings by frequent requester', centerLabel: 'bookings', unitPlural: 'bookings', unitSingular: 'booking' },
  6: { labelKey: 'facility_name', valueKey: 'confirmed_bookings', chartTitle: 'Confirmed bookings among qualifying facilities', centerLabel: 'confirmed', unitPlural: 'confirmed bookings', unitSingular: 'confirmed booking' },
  7: { labelKey: 'staff_member', valueKey: 'requests_handled', chartTitle: 'Requests handled by staff member', centerLabel: 'handled', unitPlural: 'handled requests', unitSingular: 'handled request' },
  8: { groupBy: 'user_type', chartTitle: 'Users without bookings by role', centerLabel: 'users', unitPlural: 'users without bookings', unitSingular: 'user without a booking' },
  9: { groupBy: 'room_type', chartTitle: 'Never-booked rooms by room type', centerLabel: 'rooms', unitPlural: 'unbooked rooms', unitSingular: 'unbooked room' },
  10: { groupBy: 'equipment_category', chartTitle: 'Booking #3 equipment by category', centerLabel: 'items', unitPlural: 'equipment items', unitSingular: 'equipment item' },
  11: { labelKey: 'facility_name', valueKey: 'confirmed_bookings', chartTitle: 'Above-average facilities by confirmed bookings', centerLabel: 'confirmed', unitPlural: 'confirmed bookings', unitSingular: 'confirmed booking' },
  12: { labelKey: 'month', valueKey: 'total_bookings', chartTitle: 'Total bookings by month', centerLabel: 'bookings', unitPlural: 'bookings', unitSingular: 'booking' },
};

let selectedQueryId = 1;

function queryRef(id) {
  return String(id).padStart(2, '0');
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString('en-US');
}

function formatPercent(value, total) {
  if (!total) return '0%';
  const pct = (Number(value) / Number(total)) * 100;
  const digits = pct >= 10 || Number.isInteger(Number(pct.toFixed(1))) ? 0 : 1;
  return `${pct.toFixed(digits)}%`;
}

function displaySliceLabel(groupBy, key) {
  if (groupBy === 'request_status') return labelFor('maintenance', key);
  if (groupBy === 'user_type') return labelFor('userType', key);
  if (groupBy === 'facility_type') return labelFor('facility', key);
  return key;
}

function buildSlices(data, view) {
  if (view.groupBy) {
    const buckets = new Map();
    const distinct = view.distinctBy ? new Map() : null;
    for (const row of data.rows) {
      const raw = row[view.groupBy];
      const key = raw === null || raw === undefined || raw === '' ? 'Unspecified' : String(raw);
      if (distinct) {
        if (!distinct.has(key)) distinct.set(key, new Set());
        distinct.get(key).add(String(row[view.distinctBy] ?? JSON.stringify(row)));
      } else {
        buckets.set(key, (buckets.get(key) || 0) + 1);
      }
    }
    if (distinct) for (const [key, set] of distinct) buckets.set(key, set.size);
    return [...buckets.entries()]
      .map(([key, value]) => ({ label: displaySliceLabel(view.groupBy, key), value }))
      .filter((slice) => slice.value > 0)
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  }

  const totals = new Map();
  for (const row of data.rows) {
    const label = String(row[view.labelKey] ?? 'Unknown');
    const value = Number(row[view.valueKey]) || 0;
    totals.set(label, (totals.get(label) || 0) + value);
  }
  return [...totals.entries()]
    .map(([label, value]) => ({ label, value }))
    .filter((slice) => slice.value > 0)
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}

function donutSvg(slices, total, centerLabel, chartTitle) {
  const size = 168;
  const cx = 84;
  const cy = 84;
  const radius = 60;
  const stroke = 24;
  const circumference = 2 * Math.PI * radius;
  const gap = slices.length > 1 ? 2.4 : 0;
  let offset = 0;

  const arcs = slices.map((slice, index) => {
    const fraction = total > 0 ? slice.value / total : 0;
    const arcLength = fraction * circumference;
    const dash = Math.max(arcLength - gap, 0);
    const color = PIE_COLORS[index % PIE_COLORS.length];
    const pct = formatPercent(slice.value, total);
    const circle = `<circle class="pie-slice" cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-dasharray="${dash.toFixed(2)} ${circumference.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})"><title>${esc(slice.label)}: ${esc(formatNumber(slice.value))} (${pct})</title></circle>`;
    offset += arcLength;
    return circle;
  }).join('');

  const aria = slices.map((slice) => `${slice.label}: ${slice.value} (${formatPercent(slice.value, total)})`).join(', ');
  return `
    <svg class="pie-svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="${esc(chartTitle)}. ${esc(aria)}">
      <circle class="pie-track" cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke-width="${stroke}"></circle>
      ${arcs}
      <text class="pie-value" x="${cx}" y="${cy - 2}" text-anchor="middle">${esc(formatNumber(total))}</text>
      <text class="pie-label" x="${cx}" y="${cy + 16}" text-anchor="middle">${esc(centerLabel)}</text>
    </svg>`;
}

function insightHtml(slices, total, view) {
  if (slices.length === 0 || total === 0) return '';
  const top = slices[0];
  const pct = formatPercent(top.value, total);
  let text;
  if (slices.length === 1) {
    text = `<strong>${esc(top.label)}</strong> is the only group in this result: ${esc(formatNumber(total))} ${esc(view.unitPlural)}.`;
  } else {
    const rest = total - top.value;
    const otherGroups = slices.length - 1;
    text = `<strong>${esc(top.label)}</strong> is the largest slice at ${esc(formatNumber(top.value))} of ${esc(formatNumber(total))} ${esc(view.unitPlural)} (${esc(pct)}). The other ${otherGroups === 1 ? 'group accounts' : 'groups account'} for ${esc(formatNumber(rest))}.`;
  }
  return `<div class="report-insight">${icon('info')}<span>${text}</span></div>`;
}

function reportHtml(data, view) {
  const slices = buildSlices(data, view);
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);

  if (slices.length === 0) {
    return `
      <div class="report-head">
        <h2>${esc(data.title)}</h2>
        <p>${esc(data.description)}</p>
        <div class="report-meta">
          <span class="code-tag">Report ${esc(queryRef(data.id))}</span>
          <span class="code-tag">${esc(data.technique)}</span>
        </div>
      </div>
      ${emptyState({ iconName: 'inbox', title: 'No data to chart', text: 'This report returned no rows for the current database state.' })}`;
  }

  return `
    <div class="report-head">
      <h2>${esc(data.title)}</h2>
      <p>${esc(data.description)}</p>
      <div class="report-meta">
        <span class="code-tag">Report ${esc(queryRef(data.id))}</span>
        <span class="code-tag">${esc(data.technique)}</span>
        <span class="code-tag">${esc(pluralize(data.row_count, 'row'))}</span>
      </div>
    </div>
    <div class="report-visual">
      <div class="pie-figure">
        <h3 class="pie-title">${esc(view.chartTitle)}</h3>
        ${donutSvg(slices, total, view.centerLabel, view.chartTitle)}
      </div>
      <ol class="pie-legend" aria-label="${esc(view.chartTitle)} legend">
        ${slices.map((slice, index) => {
          const color = PIE_COLORS[index % PIE_COLORS.length];
          return `
            <li class="pie-legend-row">
              <span class="pie-swatch" style="background:${color}" aria-hidden="true"></span>
              <span class="pie-legend-label" title="${esc(slice.label)}">${esc(slice.label)}</span>
              <span class="pie-legend-value">${esc(formatNumber(slice.value))}</span>
              <span class="pie-legend-pct">${esc(formatPercent(slice.value, total))}</span>
            </li>`;
        }).join('')}
      </ol>
    </div>
    ${insightHtml(slices, total, view)}`;
}

export async function renderReports(root, ctx) {
  const data = await api('/reports/queries');
  const queries = data.queries;
  ctx.cache.queries = queries;
  if (!queries.some((query) => query.id === selectedQueryId)) selectedQueryId = queries[0]?.id || 1;

  root.innerHTML = `
    <div class="page-head">
      <div class="page-head-copy">
        <h1 class="page-title">Reports</h1>
        <p class="page-subtitle">Twelve live reports as charts. Each pie shows the current result breakdown from the database.</p>
      </div>
    </div>

    <div class="reports-layout">
      <aside class="panel query-panel" aria-label="Report library">
        <div class="panel-head">
          <div>
            <h2>Report library</h2>
            <p>${esc(pluralize(queries.length, 'report'))} · joins, aggregates and subqueries</p>
          </div>
        </div>
        <div class="query-list" id="queryList" role="tablist" aria-label="Reports" aria-orientation="vertical">
          ${queries.map((query) => `
            <button class="query-item${query.id === selectedQueryId ? ' is-active' : ''}" type="button" role="tab"
                    aria-selected="${query.id === selectedQueryId}" data-query-id="${query.id}">
              <span class="query-item-top">
                <span class="query-number">${esc(queryRef(query.id))}</span>
                <span class="query-technique">${esc(query.technique)}</span>
              </span>
              <span class="query-name">${esc(query.title)}</span>
            </button>`).join('')}
        </div>
      </aside>

      <section class="panel report-panel" id="reportPanel" aria-live="polite"></section>
    </div>
  `;

  const panel = root.querySelector('#reportPanel');
  const cache = new Map();

  function paintResult(data) {
    panel.innerHTML = reportHtml(data, REPORT_VIEWS[data.id] || {});
    refreshIcons();
  }

  function paintLoading(id) {
    panel.innerHTML = `<div class="result-loading" style="padding:24px" role="status">${icon('loader-circle', 'spin')}<span>Loading report ${esc(queryRef(id))}</span></div>`;
    refreshIcons();
  }

  function paintError(id, message) {
    panel.innerHTML = `
      <div class="result-error" style="padding:20px">
        <div class="form-error">${icon('circle-alert')}<span>${esc(message)}</span></div>
        <button class="btn btn-secondary btn-sm" type="button" id="retryQueryBtn" style="margin-top:12px">${icon('refresh-cw')}<span>Run again</span></button>
      </div>`;
    refreshIcons();
    panel.querySelector('#retryQueryBtn')?.addEventListener('click', () => loadQuery(id, true));
  }

  async function loadQuery(id, force = false) {
    paintLoading(id);
    if (!force && cache.has(id)) {
      paintResult(cache.get(id));
      return;
    }
    try {
      const result = await api(`/reports/queries/${id}`);
      cache.set(id, result);
      if (selectedQueryId === id) paintResult(result);
    } catch (error) {
      if (selectedQueryId === id) paintError(id, error.message);
    }
  }

  function selectQuery(id) {
    selectedQueryId = id;
    root.querySelectorAll('[data-query-id]').forEach((button) => {
      const active = Number(button.dataset.queryId) === selectedQueryId;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
    });
    loadQuery(id);
  }

  root.querySelectorAll('[data-query-id]').forEach((button) => {
    button.addEventListener('click', () => selectQuery(Number(button.dataset.queryId)));
  });

  await loadQuery(selectedQueryId);
}
