import { api } from '../api.js';
import { esc, prettyField, pluralize } from '../format.js';
import { icon, refreshIcons, toast } from '../ui.js';

const SQL_KEYWORDS = new Set([
  'SELECT', 'FROM', 'WHERE', 'JOIN', 'INNER', 'LEFT', 'RIGHT', 'FULL', 'OUTER', 'ON', 'GROUP', 'BY',
  'HAVING', 'ORDER', 'LIMIT', 'OFFSET', 'AS', 'AND', 'OR', 'NOT', 'EXISTS', 'IN', 'WITH', 'COUNT',
  'AVG', 'SUM', 'MIN', 'MAX', 'ROUND', 'COALESCE', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'DISTINCT',
  'FILTER', 'ASC', 'DESC', 'NULL', 'IS', 'NULLS', 'FIRST', 'LAST', 'OVER', 'PARTITION', 'TRUE', 'FALSE',
  'INTERVAL', 'DATE_TRUNC', 'TO_CHAR', 'CAST',
]);

const WRAP_COLUMNS = new Set(['purpose', 'issue_title', 'issue_description', 'description']);
const NUMERIC_PATTERN = /(^total|^confirmed|^pending|^completed|^cancelled|^requests|^active_|_count$|^average_|^confirmed_bookings)/;

let selectedQueryId = 1;

function queryRef(id) {
  return String(id).padStart(2, '0');
}

function highlightSql(sql) {
  const tokenRe = /--[^\n]*|'(?:[^']|'')*'|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b/g;
  let output = '';
  let lastIndex = 0;
  let match;

  while ((match = tokenRe.exec(sql)) !== null) {
    output += esc(sql.slice(lastIndex, match.index));
    const token = match[0];
    if (token.startsWith('--')) {
      output += `<span class="sql-comment">${esc(token)}</span>`;
    } else if (token.startsWith("'")) {
      output += `<span class="sql-str">${esc(token)}</span>`;
    } else if (/^\d/.test(token)) {
      output += `<span class="sql-num">${esc(token)}</span>`;
    } else if (SQL_KEYWORDS.has(token.toUpperCase())) {
      output += `<span class="sql-kw">${esc(token)}</span>`;
    } else {
      output += esc(token);
    }
    lastIndex = match.index + token.length;
  }
  output += esc(sql.slice(lastIndex));
  return output;
}

function formatCell(value) {
  if (value === null || value === undefined) return '<span class="muted">—</span>';
  if (typeof value === 'object') return esc(JSON.stringify(value));
  return esc(value);
}

function resultTableHtml(data) {
  if (!data.rows || data.rows.length === 0) {
    return `<div class="result-table-wrap"><div class="table-empty">This query returned no rows.</div></div>`;
  }
  const columnInfo = data.columns.map((column) => ({
    column,
    numeric: typeof data.rows[0][column] === 'number' || NUMERIC_PATTERN.test(column),
    wrap: WRAP_COLUMNS.has(column),
  }));
  return `
    <div class="result-table-wrap">
      <table class="data-table data-table--dense">
        <thead>
          <tr>${columnInfo.map(({ column, numeric }) => `<th scope="col"${numeric ? ' class="num" style="text-align:right"' : ''}>${esc(prettyField(column))}</th>`).join('')}</tr>
        </thead>
        <tbody>
          ${data.rows.map((row) => `
            <tr>
              ${columnInfo.map(({ column, numeric, wrap }) => {
                const classes = [wrap ? 'wrap' : '', numeric ? 'num' : ''].filter(Boolean).join(' ');
                return `<td${classes ? ` class="${classes}"` : ''}>${formatCell(row[column])}</td>`;
              }).join('')}
            </tr>`).join('')}
        </tbody>
      </table>
    </div>`;
}

function resultHtml(data) {
  return `
    <div class="report-head">
      <h2>${esc(data.title)}</h2>
      <p>${esc(data.description)}</p>
      <div class="report-meta">
        <span class="code-tag">Query ${esc(queryRef(data.id))}</span>
        <span class="code-tag">${esc(data.technique)}</span>
        <span class="code-tag">PostgreSQL</span>
      </div>
    </div>
    <div class="sql-block">
      <div class="sql-block-head">
        <span>SQL · live query from sql/06_queries.sql</span>
        <button class="copy-btn" type="button" id="copySqlBtn">${icon('copy')}<span>Copy</span></button>
      </div>
      <pre class="sql-code"><code>${highlightSql(data.sql)}</code></pre>
    </div>
    <div class="result-section">
      <div class="result-head">
        <h3>Result</h3>
        <span class="result-count">${esc(pluralize(data.row_count, 'row'))}</span>
      </div>
      ${resultTableHtml(data)}
    </div>`;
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
        <p class="page-subtitle">Twelve ready queries against the live database. Each report shows its SQL and current result.</p>
      </div>
    </div>

    <div class="reports-layout">
      <aside class="panel query-panel" aria-label="Query library">
        <div class="panel-head">
          <div>
            <h2>Query library</h2>
            <p>${esc(pluralize(queries.length, 'query'))} · joins, aggregates and subqueries</p>
          </div>
        </div>
        <div class="query-list" id="queryList" role="tablist" aria-label="Report queries" aria-orientation="vertical">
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

  function bindResult(data) {
    panel.querySelector('#copySqlBtn')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(data.sql);
        toast('SQL copied to clipboard');
      } catch {
        toast('Could not copy automatically. Select the SQL text instead.', 'error');
      }
    });
  }

  function paintResult(data) {
    panel.innerHTML = resultHtml(data);
    refreshIcons();
    bindResult(data);
  }

  function paintLoading(id) {
    panel.innerHTML = `<div class="result-loading" style="padding:24px" role="status">${icon('loader-circle', 'spin')}<span>Running query ${esc(queryRef(id))}</span></div>`;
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
