import { api } from '../api.js';
import { esc, formatTimestampParts, labelFor, titleCase, pluralize } from '../format.js';
import { icon, refreshIcons, toast, emptyState, debounce, setBusy } from '../ui.js';

let actionType = '';
let searchQuery = '';
let logs = [];
let total = 0;
let actionTypes = [];

function userCell(log) {
  if (!log.user_name) return '<span class="muted">System</span>';
  return `
    <div class="cell-main" style="font-weight:400">${esc(log.user_name)}</div>
    ${log.user_type ? `<div class="cell-sub">${esc(labelFor('userType', log.user_type))}</div>` : ''}`;
}

function tableHtml() {
  if (logs.length === 0) {
    return emptyState({
      iconName: 'history',
      title: actionType || searchQuery ? 'No entries match these filters' : 'No activity recorded yet',
      text: actionType || searchQuery ? 'Try another action type or clear the search.' : 'Bookings, maintenance and equipment actions will appear here.',
    });
  }
  return `
    <table class="data-table data-table--dense activity-table">
      <thead>
        <tr>
          <th>Time</th>
          <th>Action</th>
          <th>Record</th>
          <th>Description</th>
          <th>User</th>
        </tr>
      </thead>
      <tbody>
        ${logs.map((log) => {
          const stamp = formatTimestampParts(log.action_timestamp);
          return `
            <tr>
              <td class="time-cell"><div>${esc(stamp.date)}</div><div class="muted">${esc(stamp.time)}</div></td>
              <td><span class="action-tag">${esc(log.action_type)}</span></td>
              <td><span class="record-ref">${esc(log.table_name)}${log.record_id !== null ? ` #${esc(log.record_id)}` : ''}</span></td>
              <td class="desc-cell">${esc(log.action_description || '—')}</td>
              <td>${userCell(log)}</td>
            </tr>`;
        }).join('')}
      </tbody>
    </table>`;
}

export async function renderActivity(root, ctx) {
  root.innerHTML = `
    <div class="page-head">
      <div class="page-head-copy">
        <h1 class="page-title">Activity log</h1>
        <p class="page-subtitle">Automatic record of bookings, maintenance transitions, equipment allocation and account changes.</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-secondary" type="button" id="refreshActivityBtn">${icon('refresh-cw')}<span>Refresh</span></button>
      </div>
    </div>

    <section class="panel activity-panel" aria-label="Activity log">
      <div class="panel-head">
        <div>
          <h2>Recorded actions</h2>
          <p id="activitySummary">Loading entries</p>
        </div>
      </div>
      <div class="toolbar activity-toolbar" style="margin-bottom:0">
        <div class="toolbar-group">
          <label class="search-box">
            <span class="sr-only">Search activity log</span>
            ${icon('search')}
            <input class="input" id="activitySearch" type="search" placeholder="Search description, record or user" value="${esc(searchQuery)}">
          </label>
          <select class="select select--sm" id="activityAction" aria-label="Filter by action type" style="min-width:190px">
            <option value="">All actions</option>
          </select>
        </div>
        <span class="muted" id="activityShown" style="font-size:12.5px"></span>
      </div>
      <div class="table-wrap" id="activityTableWrap" aria-live="polite"></div>
      <div class="load-more-row" id="loadMoreRow" hidden>
        <button class="btn btn-secondary" type="button" id="loadMoreBtn">Load more</button>
      </div>
    </section>
  `;

  const wrap = root.querySelector('#activityTableWrap');
  const summary = root.querySelector('#activitySummary');
  const shown = root.querySelector('#activityShown');
  const select = root.querySelector('#activityAction');
  const loadMoreRow = root.querySelector('#loadMoreRow');
  const loadMoreBtn = root.querySelector('#loadMoreBtn');

  function paintActionOptions() {
    select.innerHTML = `<option value="">All actions</option>${actionTypes.map((type) => `
      <option value="${esc(type)}"${actionType === type ? ' selected' : ''}>${esc(titleCase(type))}</option>`).join('')}`;
  }

  function paint() {
    wrap.innerHTML = tableHtml();
    refreshIcons();
    summary.textContent = total === 0
      ? 'No entries to show'
      : `Showing ${logs.length} of ${pluralize(total, 'record')}`;
    shown.textContent = (actionType || searchQuery) ? 'Filtered results' : 'Newest first';
    loadMoreRow.hidden = logs.length >= total;
    loadMoreBtn.disabled = false;
    loadMoreBtn.textContent = `Load more (${Math.max(0, total - logs.length)} remaining)`;
  }

  function paintLoading() {
    wrap.innerHTML = `<div class="result-loading" style="padding:24px">${icon('loader-circle', 'spin')}<span>Loading activity</span></div>`;
    refreshIcons();
  }

  async function loadLogs({ append = false, showLoading = true } = {}) {
    const offset = append ? logs.length : 0;
    const params = new URLSearchParams({ limit: '50', offset: String(offset) });
    if (actionType) params.set('action_type', actionType);
    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    if (showLoading && !append) paintLoading();
    if (append) setBusy(loadMoreBtn, true, 'Loading');
    try {
      const data = await api(`/activity?${params.toString()}`);
      actionTypes = data.action_types;
      total = data.total;
      logs = append ? logs.concat(data.logs) : data.logs;
      if (!append) paintActionOptions();
      paint();
    } catch (error) {
      toast(error.message, 'error');
      if (append) setBusy(loadMoreBtn, false);
      else {
        wrap.innerHTML = `<div class="result-error" style="padding:20px"><div class="form-error">${icon('circle-alert')}<span>${esc(error.message)}</span></div></div>`;
        refreshIcons();
      }
    }
  }

  const debouncedSearch = debounce(() => loadLogs(), 320);
  root.querySelector('#activitySearch').addEventListener('input', (event) => {
    searchQuery = event.target.value;
    debouncedSearch();
  });
  select.addEventListener('change', () => {
    actionType = select.value;
    loadLogs();
  });
  loadMoreBtn.addEventListener('click', () => loadLogs({ append: true }));
  root.querySelector('#refreshActivityBtn').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    setBusy(button, true, 'Refreshing');
    await loadLogs({ showLoading: true });
    setBusy(button, false);
  });

  await loadLogs({ showLoading: true });
}
