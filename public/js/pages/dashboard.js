import { api } from '../api.js';
import {
  esc, formatDateShort, formatDateLong, dateParts, timeRange, badge, priorityText, roomPlate, pluralize,
} from '../format.js';
import { icon, refreshIcons, toast, emptyState, setBusy } from '../ui.js';
import { approveBooking, rejectBooking, cancelBooking, openBookingDetail, openBookingForm } from './bookings.js';
import { openRequestDetail, openRequestForm } from './maintenance.js';

function panelHead(title, caption) {
  return `
    <div class="panel-head">
      <div>
        <h2>${esc(title)}</h2>
        ${caption ? `<p>${esc(caption)}</p>` : ''}
      </div>
    </div>`;
}

function emptyCompact(iconName, title, text) {
  return emptyState({ iconName, title, text });
}

function renderChart(chart) {
  const points = chart.points || [];
  const maxValue = Math.max(...points.map((point) => point.value), 0);
  const top = Math.max(4, Math.ceil((maxValue * 1.04) / 4) * 4);
  const ticks = [top, (top * 3) / 4, top / 2, top / 4, 0];
  return `
    <section class="panel chart-panel" aria-label="${esc(chart.title)}">
      ${panelHead(chart.title, chart.caption)}
      <div class="chart-wrap" role="img" aria-label="${esc(points.map((point) => `${point.full_label}: ${point.value}`).join(', '))}">
        <div class="chart-y" aria-hidden="true">${ticks.map((tick) => `<span>${tick}</span>`).join('')}</div>
        <div class="chart-plot">
          <div class="chart-grid" aria-hidden="true">${ticks.map(() => '<span></span>').join('')}</div>
          <div class="chart-bars">
            ${points.map((point, index) => `
              <div class="bar-col${point.highlight ? ' is-current' : ''}" title="${esc(point.full_label)}: ${esc(pluralize(point.value, 'request'))}">
                <div class="bar-track">
                  <span class="bar-value" style="--pct:${Math.max(2, (point.value / top) * 100)}">${esc(point.value)}</span>
                  <div class="bar" style="--pct:${Math.max(2, (point.value / top) * 100)};--delay:${index * 55}ms"></div>
                </div>
                <span class="bar-label">${esc(point.label)}</span>
              </div>`).join('')}
          </div>
        </div>
      </div>
      <div class="chart-legend">
        <span class="legend-item"><span class="legend-swatch"></span>Earlier months</span>
        <span class="legend-item"><span class="legend-swatch legend-swatch--accent"></span>This month</span>
      </div>
    </section>`;
}

function scheduleItems(items) {
  if (items.length === 0) {
    return emptyCompact('calendar-days', 'Nothing scheduled today', 'Confirmed and pending room use will appear here on the day.');
  }
  return `
    <div class="timeline-list">
      ${items.map((item) => `
        <div class="timeline-item">
          <div class="timeline-time">
            <span>${esc(item.start_time)}</span>
            <small>${esc(item.end_time)}</small>
          </div>
          <div class="timeline-main">
            <div class="timeline-top">
              ${roomPlate(item.room_number)}
              ${badge('booking', item.booking_status)}
            </div>
            <p class="timeline-title">${esc(item.purpose)}</p>
            <p class="timeline-meta">${esc(item.requester_name)} · ${esc(item.facility_name)}</p>
          </div>
        </div>`).join('')}
    </div>`;
}

function myBookingsItems(items) {
  if (items.length === 0) {
    return emptyCompact('door-open', 'No upcoming bookings', 'Request a room from Spaces. Your requests and approvals will show up here.');
  }
  return `
    <div class="timeline-list">
      ${items.map((item) => `
        <div class="timeline-item timeline-item--dated">
          <div class="timeline-time">
            <span>${esc(formatDateShort(item.booking_date, { year: false }))}</span>
            <small>${esc(item.start_time)}</small>
            <small>${esc(item.end_time)}</small>
          </div>
          <div class="timeline-main">
            <div class="timeline-top">
              ${roomPlate(item.room_number)}
              ${badge('booking', item.booking_status)}
            </div>
            <p class="timeline-title">${esc(item.purpose)}</p>
            <p class="timeline-meta">${esc(item.facility_name)}</p>
          </div>
        </div>`).join('')}
    </div>`;
}

function pendingRows(items) {
  if (items.length === 0) {
    return emptyCompact('circle-check', 'No pending requests', 'Every booking request has been reviewed.');
  }
  return `
    <div class="rows-list">
      ${items.map((item) => `
        <div class="approval-row">
          <div class="row-main">
            <div class="row-title-line">
              ${roomPlate(item.room_number, { muted: true })}
              <span class="row-title">${esc(item.purpose)}</span>
            </div>
            <p class="row-meta">
              ${esc(item.requester_name)}
              <span class="dot-sep">·</span>${esc(formatDateShort(item.booking_date, { year: false }))}
              <span class="dot-sep">·</span>${esc(timeRange(item.start_time, item.end_time))}
              <span class="dot-sep">·</span>${esc(item.facility_name)}
            </p>
          </div>
          <div class="row-actions">
            <button class="btn btn-primary btn-sm" type="button" data-approve="${item.booking_id}">Approve</button>
            <button class="btn btn-secondary btn-sm" type="button" data-reject="${item.booking_id}">Reject</button>
          </div>
        </div>`).join('')}
    </div>`;
}

function myRequestRows(items) {
  if (items.length === 0) {
    return emptyCompact('calendar-days', 'No requests yet', 'Your latest booking requests will appear here.');
  }
  return `
    <div class="rows-list">
      ${items.map((item) => `
        <div class="approval-row">
          <div class="row-main">
            <div class="row-title-line">
              ${roomPlate(item.room_number, { muted: true })}
              <span class="row-title">${esc(item.purpose)}</span>
              ${badge('booking', item.booking_status)}
            </div>
            <p class="row-meta">
              ${esc(item.facility_name)}
              <span class="dot-sep">·</span>${esc(formatDateShort(item.booking_date, { year: false }))}
              <span class="dot-sep">·</span>${esc(timeRange(item.start_time, item.end_time))}
            </p>
          </div>
          <div class="row-actions">
            ${item.can_cancel ? `<button class="btn btn-secondary btn-sm" type="button" data-cancel="${item.booking_id}">Cancel</button>` : ''}
            <button class="btn btn-ghost btn-sm" type="button" data-view-booking="${item.booking_id}">View</button>
          </div>
        </div>`).join('')}
    </div>`;
}

function queueRows(items, kind) {
  if (items.length === 0) {
    return emptyCompact('wrench', 'No active maintenance', 'Open and in-progress requests will appear here.');
  }
  return `
    <div class="rows-list">
      ${items.map((item) => {
        const isBooking = kind === 'pendingBookings';
        const title = isBooking ? item.purpose : item.issue_title;
        const meta = isBooking
          ? `${esc(item.requester_name)} · ${esc(item.facility_name)}`
          : `${esc(item.facility_name)} · ${esc(item.assigned_staff || 'Unassigned')}${item.created_date ? ` · opened ${esc(formatDateShort(item.created_date, { year: false }))}` : ''}`;
        return `
          <div class="queue-row">
            <div class="row-main">
              <div class="row-title-line">
                ${isBooking ? roomPlate(item.room_number, { muted: true }) : priorityText(item.priority)}
                ${!isBooking ? roomPlate(item.room_number, { muted: true }) : ''}
                <span class="row-title">${esc(title)}</span>
              </div>
              <p class="row-meta">${meta}</p>
            </div>
            <div class="queue-indicator">
              ${isBooking
                ? badge('booking', item.booking_status)
                : badge('maintenance', item.request_status)}
              ${isBooking
                ? `<button class="btn btn-ghost btn-sm" type="button" data-view-booking="${item.booking_id}">View</button>`
                : `<button class="btn btn-ghost btn-sm" type="button" data-view-request="${item.request_id}">View</button>`}
            </div>
          </div>`;
      }).join('')}
    </div>`;
}

function primaryPanel(panel, role) {
  let body;
  if (panel.kind === 'schedule') body = scheduleItems(panel.items);
  else if (panel.kind === 'myBookings') body = myBookingsItems(panel.items);
  else body = queueRows(panel.items, 'assignedMaintenance');

  const footerLink = ['schedule', 'myBookings'].includes(panel.kind) ? '#/bookings' : '#/maintenance';
  const footerText = ['schedule', 'myBookings'].includes(panel.kind) ? 'Open bookings' : 'Open maintenance';
  return `
    <section class="panel side-panel" aria-label="${esc(panel.title)}">
      ${panelHead(panel.title, panel.caption)}
      ${body}
      <div class="panel-foot">
        <a class="panel-link" href="${footerLink}">${footerText} ${icon('arrow-right')}</a>
      </div>
    </section>`;
}

function lowerPanels(data) {
  const secondary = data.secondary;
  let secondaryBody;
  let secondaryFoot = '';
  if (secondary.kind === 'pendingBookings') {
    secondaryBody = pendingRows(secondary.items);
    secondaryFoot = `<a class="panel-link" href="#/bookings">Review all requests ${icon('arrow-right')}</a>`;
  } else if (secondary.kind === 'myRequests') {
    secondaryBody = myRequestRows(secondary.items);
  } else if (secondary.kind === 'resolvedMaintenance') {
    secondaryBody = queueRows(secondary.items, 'resolvedMaintenance');
    secondaryFoot = `<a class="panel-link" href="#/maintenance">Open maintenance ${icon('arrow-right')}</a>`;
  } else {
    secondaryBody = queueRows(secondary.items, secondary.kind);
    secondaryFoot = `<a class="panel-link" href="#/maintenance">Open maintenance ${icon('arrow-right')}</a>`;
  }

  const secondaryPanel = `
    <section class="panel" aria-label="${esc(secondary.title)}">
      ${panelHead(secondary.title, secondary.caption)}
      ${secondaryBody}
      ${secondaryFoot ? `<div class="panel-foot">${secondaryFoot}</div>` : ''}
    </section>`;

  if (!data.tertiary) {
    return `<div class="dash-grid dash-grid--single">${secondaryPanel}</div>`;
  }

  const tertiary = data.tertiary;
  let tertiaryBody;
  let tertiaryFoot = '';
  if (tertiary.kind === 'maintenanceQueue') {
    tertiaryBody = queueRows(tertiary.items, 'maintenanceQueue');
    tertiaryFoot = `<a class="panel-link" href="#/maintenance">Open maintenance ${icon('arrow-right')}</a>`;
  } else {
    tertiaryBody = queueRows(tertiary.items, tertiary.kind);
  }
  const tertiaryPanel = `
    <section class="panel" aria-label="${esc(tertiary.title)}">
      ${panelHead(tertiary.title, tertiary.caption)}
      ${tertiaryBody}
      ${tertiaryFoot ? `<div class="panel-foot">${tertiaryFoot}</div>` : ''}
    </section>`;

  return `<div class="dash-grid dash-grid--lower">${secondaryPanel}${tertiaryPanel}</div>`;
}

function bindDashboardEvents(root, ctx) {
  root.querySelectorAll('[data-approve]').forEach((button) => {
    button.addEventListener('click', () => approveBooking(ctx, Number(button.dataset.approve), button));
  });
  root.querySelectorAll('[data-reject]').forEach((button) => {
    button.addEventListener('click', () => rejectBooking(ctx, Number(button.dataset.reject), button));
  });
  root.querySelectorAll('[data-cancel]').forEach((button) => {
    button.addEventListener('click', () => cancelBooking(ctx, Number(button.dataset.cancel), button));
  });
  root.querySelectorAll('[data-view-booking]').forEach((button) => {
    button.addEventListener('click', () => openBookingDetail(ctx, Number(button.dataset.viewBooking)));
  });
  root.querySelectorAll('[data-view-request]').forEach((button) => {
    button.addEventListener('click', () => openRequestDetail(ctx, Number(button.dataset.viewRequest)));
  });
}

export async function renderDashboard(root, ctx) {
  const data = await api('/dashboard');
  const user = ctx.state.user;
  const isAdmin = user.user_type === 'ADMIN';
  const isMaintenance = user.user_type === 'MAINTENANCE';

  const title = isAdmin ? 'Campus operations' : isMaintenance ? 'Maintenance desk' : 'Your campus';
  const subtitle = `${formatDateLong(ctx.state.today)} · United International University`;

  let actions = '';
  if (isMaintenance) {
    actions = `<button class="btn btn-primary" type="button" id="dashReportIssue">${icon('plus')}<span>Report an issue</span></button>`;
  } else if (isAdmin) {
    actions = `<button class="btn btn-primary" type="button" id="dashNewBooking">${icon('plus')}<span>New booking</span></button>`;
  } else {
    actions = `
      <button class="btn btn-secondary" type="button" id="dashReportIssue">${icon('wrench')}<span>Report an issue</span></button>
      <button class="btn btn-primary" type="button" id="dashNewBooking">${icon('plus')}<span>New booking</span></button>`;
  }

  root.innerHTML = `
    <div class="page-head">
      <div class="page-head-copy">
        <h1 class="page-title">${esc(title)}</h1>
        <p class="page-subtitle">${esc(subtitle)}</p>
      </div>
      <div class="page-actions">${actions}</div>
    </div>

    <div class="stats-grid" aria-label="Key figures">
      ${data.stats.map((stat) => `
        <div class="stat-card">
          <div class="stat-label">${esc(stat.label)}</div>
          <div class="stat-value">${esc(stat.value)}</div>
          <div class="stat-hint">${esc(stat.hint)}</div>
        </div>`).join('')}
    </div>

    <div class="dash-grid">
      ${renderChart(data.chart)}
      ${primaryPanel(data.primary, user.user_type)}
    </div>

    ${lowerPanels(data)}
  `;

  refreshIcons();
  bindDashboardEvents(root, ctx);
  root.querySelector('#dashNewBooking')?.addEventListener('click', () => openBookingForm(ctx));
  root.querySelector('#dashReportIssue')?.addEventListener('click', () => openRequestForm(ctx));
}
