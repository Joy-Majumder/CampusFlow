import { api } from '../api.js';
import {
  esc, formatTimestamp, badge, labelFor, priorityRailClass, priorityText, roomPlate, pluralize, titleCase, formatDateShort,
} from '../format.js';
import {
  icon, refreshIcons, toast, openModal, closeModal, emptyState, formErrorBox, modalHeader, closeButton,
  showFormError, clearFormError, setBusy,
} from '../ui.js';

const FILTERS = [
  ['ALL', 'All'],
  ['OPEN', 'Open'],
  ['ASSIGNED', 'Assigned'],
  ['IN_PROGRESS', 'In progress'],
  ['RESOLVED', 'Resolved'],
  ['CLOSED', 'Closed'],
];

const NEXT_STATUS = {
  ASSIGNED: 'IN_PROGRESS',
  IN_PROGRESS: 'RESOLVED',
  RESOLVED: 'CLOSED',
};

// Keyed by the status the request moves to.
const NEXT_STEP = {
  IN_PROGRESS: { label: 'Start work', busy: 'Starting', hint: 'What are you starting on?', placeholder: 'Describe the first step of the work.' },
  RESOLVED: { label: 'Mark resolved', busy: 'Resolving', hint: 'What was fixed?', placeholder: 'Describe the repair, replacement or test that closed the issue.' },
  CLOSED: { label: 'Close request', busy: 'Closing', hint: 'Sign-off note', placeholder: 'Confirm the repair with the requester or supervisor.' },
};

let activeFilter = 'ALL';
let searchQuery = '';

function requestRef(id) {
  return `MR-${String(id).padStart(4, '0')}`;
}

function priorityLower(value) {
  return String(value || '').toLowerCase();
}

// ---------------------------------------------------------------------------
// Report an issue
// ---------------------------------------------------------------------------
export async function openRequestForm(ctx) {
  let spaces;
  try {
    spaces = await api('/spaces');
  } catch (error) {
    toast(error.message, 'error');
    return;
  }

  const groups = spaces.facilities
    .filter((facility) => facility.facility_status !== 'INACTIVE')
    .map((facility) => ({ ...facility, rooms: facility.rooms }))
    .filter((facility) => facility.rooms.length > 0);

  const roomEquipment = new Map();
  for (const facility of groups) {
    for (const room of facility.rooms) roomEquipment.set(room.room_id, room.equipment || []);
  }

  const roomOptions = groups.map((facility) => `
    <optgroup label="${esc(facility.facility_name)}">
      ${facility.rooms.map((room) => `
        <option value="${room.room_id}">${esc(room.room_number)} · ${esc(room.room_type)}</option>`).join('')}
    </optgroup>`).join('');

  const dialog = openModal(`
    ${modalHeader('Report an issue', 'Tell facilities staff what is damaged or not working. You can follow the progress from this page.')}
    <form id="requestForm" novalidate>
      <div class="modal-body">
        ${formErrorBox()}
        <div class="form-grid">
          <div class="field">
            <label for="issueRoom">Room</label>
            <select class="select" id="issueRoom" name="room_id" required>
              <option value="">Choose a room</option>
              ${roomOptions}
            </select>
          </div>
          <div class="field">
            <label for="issueEquipment">Equipment <span class="optional">optional</span></label>
            <select class="select" id="issueEquipment" name="equipment_id" disabled>
              <option value="">No specific equipment</option>
            </select>
          </div>
          <div class="field field--full">
            <label for="issueTitle">Issue title</label>
            <input class="input" id="issueTitle" name="issue_title" maxlength="150" placeholder="Short summary, for example: Projector does not power on" required>
          </div>
          <div class="field field--full">
            <label for="issueDescription">What is wrong?</label>
            <textarea class="textarea" id="issueDescription" name="issue_description" maxlength="2000" placeholder="Describe what you saw and where it is in the room." required></textarea>
          </div>
          <div class="field field--full">
            <span class="field-label">Priority</span>
            <div class="check-row" role="radiogroup" aria-label="Priority">
              ${['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((value) => `
                <label class="choice-chip">
                  <input type="radio" name="priority" value="${value}"${value === 'MEDIUM' ? ' checked' : ''}>
                  <span>${esc(labelFor('priority', value))}</span>
                </label>`).join('')}
            </div>
            <p class="field-hint">Use High or Critical only when the room is unsafe or teaching is blocked.</p>
          </div>
        </div>
      </div>
      <div class="modal-foot">
        ${closeButton()}
        <button class="btn btn-primary" id="issueSubmit" type="submit">Submit report</button>
      </div>
    </form>
  `);

  const roomSelect = dialog.querySelector('#issueRoom');
  const equipmentSelect = dialog.querySelector('#issueEquipment');

  roomSelect.addEventListener('change', () => {
    const equipment = roomEquipment.get(Number(roomSelect.value)) || [];
    if (!roomSelect.value) {
      equipmentSelect.disabled = true;
      equipmentSelect.innerHTML = '<option value="">No specific equipment</option>';
      return;
    }
    equipmentSelect.disabled = false;
    equipmentSelect.innerHTML = `
      <option value="">No specific equipment</option>
      ${equipment.map((item) => `
        <option value="${item.equipment_id}">${esc(item.equipment_name)} · ${esc(labelFor('condition', item.equipment_condition))}</option>`).join('')}`;
  });

  const form = dialog.querySelector('#requestForm');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFormError(dialog);
    const roomId = Number(form.room_id.value);
    const equipmentId = form.equipment_id.value ? Number(form.equipment_id.value) : null;
    const title = form.issue_title.value.trim();
    const description = form.issue_description.value.trim();
    const priority = form.priority.value;

    if (!roomId) return showFormError(dialog, 'Choose the room with the problem.');
    if (title.length < 4) return showFormError(dialog, 'Give the issue a short, clear title.');
    if (description.length < 10) return showFormError(dialog, 'Describe the issue in at least ten characters.');
    if (!priority) return showFormError(dialog, 'Choose a priority.');

    const submit = dialog.querySelector('#issueSubmit');
    setBusy(submit, true, 'Submitting');
    try {
      const result = await api('/maintenance', {
        method: 'POST',
        body: { room_id: roomId, equipment_id: equipmentId, issue_title: title, issue_description: description, priority },
      });
      closeModal();
      toast(result.message || 'Issue reported');
      if (ctx.state.route === 'maintenance') await ctx.reload();
      else ctx.navigate('maintenance');
    } catch (error) {
      showFormError(dialog, error.message);
      setBusy(submit, false);
    }
  });

  setTimeout(() => roomSelect.focus(), 30);
}

// ---------------------------------------------------------------------------
// Assign staff (admin)
// ---------------------------------------------------------------------------
export async function openAssignModal(ctx, requestId) {
  let staff;
  let detail;
  try {
    [staff, detail] = await Promise.all([
      api('/maintenance/staff'),
      api(`/maintenance/${requestId}`),
    ]);
  } catch (error) {
    toast(error.message, 'error');
    return;
  }

  const request = detail.request;
  if (['RESOLVED', 'CLOSED'].includes(request.request_status)) {
    toast('Resolved or closed requests cannot receive a new assignment.', 'info');
    return;
  }

  const staffOptions = staff.staff.map((person) => `
    <option value="${person.user_id}">${esc(person.full_name)} · ${esc(person.department_code)} · ${esc(person.active_request_count)} active</option>`).join('');

  const dialog = openModal(`
    ${modalHeader('Assign staff', `${requestRef(request.request_id)} · ${request.issue_title}`)}
    <form id="assignForm" novalidate>
      <div class="modal-body">
        ${formErrorBox()}
        <div class="form-grid">
          <div class="field field--full">
            <label for="assignStaff">Staff member</label>
            <select class="select" id="assignStaff" name="staff_user_id" required>
              <option value="">Choose maintenance staff</option>
              ${staffOptions}
            </select>
          </div>
          <div class="field field--full">
            <label for="assignRole">Duty for this request</label>
            <input class="input" id="assignRole" name="assigned_role" maxlength="50" placeholder="For example: Electrical technician" required>
          </div>
        </div>
        <div class="form-note">${icon('info')}<span>An Open request moves to Assigned. The staff member then sees it in their Maintenance list.</span></div>
      </div>
      <div class="modal-foot">
        ${closeButton()}
        <button class="btn btn-primary" id="assignSubmit" type="submit">Assign staff</button>
      </div>
    </form>
  `);

  const form = dialog.querySelector('#assignForm');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFormError(dialog);
    const staffId = Number(form.staff_user_id.value);
    const role = form.assigned_role.value.trim();
    if (!staffId) return showFormError(dialog, 'Choose a maintenance staff member.');
    if (role.length < 2) return showFormError(dialog, 'Enter the duty for this request.');

    const submit = dialog.querySelector('#assignSubmit');
    setBusy(submit, true, 'Assigning');
    try {
      const result = await api(`/maintenance/${requestId}/assign`, {
        method: 'POST',
        body: { staff_user_id: staffId, assigned_role: role },
      });
      closeModal();
      toast(result.message || 'Staff member assigned');
      await ctx.reload();
      await openRequestDetail(ctx, requestId);
    } catch (error) {
      showFormError(dialog, error.message);
      setBusy(submit, false);
    }
  });

  setTimeout(() => dialog.querySelector('#assignStaff')?.focus(), 30);
}

// ---------------------------------------------------------------------------
// Update progress
// ---------------------------------------------------------------------------
export async function openUpdateModal(ctx, requestId, nextStatus) {
  const step = NEXT_STEP[nextStatus];
  if (!step) return;

  let detail;
  try {
    detail = await api(`/maintenance/${requestId}`);
  } catch (error) {
    toast(error.message, 'error');
    return;
  }
  const request = detail.request;
  const current = request.request_status;

  const dialog = openModal(`
    ${modalHeader(step.label, `${requestRef(request.request_id)} · ${request.issue_title}`)}
    <form id="updateForm" novalidate>
      <div class="modal-body">
        ${formErrorBox()}
        <div class="row-wrap">
          ${badge('maintenance', current)}
          <span class="muted" aria-hidden="true">${icon('arrow-right', 'icon-16')}</span>
          ${badge('maintenance', nextStatus)}
        </div>
        <div class="field">
          <label for="updateNote">${esc(step.hint)}</label>
          <textarea class="textarea" id="updateNote" name="update_note" maxlength="1000" placeholder="${esc(step.placeholder)}" required></textarea>
        </div>
        <div class="form-note">${icon('history')}<span>This note is saved in the request timeline, and the status change is written to the activity log automatically.</span></div>
      </div>
      <div class="modal-foot">
        ${closeButton()}
        <button class="btn btn-primary" id="updateSubmit" type="submit">${esc(step.label)}</button>
      </div>
    </form>
  `);

  const form = dialog.querySelector('#updateForm');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFormError(dialog);
    const note = form.update_note.value.trim();
    if (note.length < 3) return showFormError(dialog, 'Add a short note that explains this update.');

    const submit = dialog.querySelector('#updateSubmit');
    setBusy(submit, true, step.busy);
    try {
      const result = await api(`/maintenance/${requestId}/updates`, {
        method: 'POST',
        body: { new_status: nextStatus, update_note: note },
      });
      closeModal();
      toast(result.message || 'Request updated');
      await ctx.reload();
      await openRequestDetail(ctx, requestId);
    } catch (error) {
      showFormError(dialog, error.message);
      setBusy(submit, false);
    }
  });

  setTimeout(() => dialog.querySelector('#updateNote')?.focus(), 30);
}

// ---------------------------------------------------------------------------
// Request detail with assignment history and progress timeline
// ---------------------------------------------------------------------------
export async function openRequestDetail(ctx, requestId) {
  let detail;
  try {
    detail = await api(`/maintenance/${requestId}`);
  } catch (error) {
    toast(error.message, 'error');
    await ctx.reload();
    return;
  }

  const { request, updates, assignments } = detail;
  ctx.cache.requestDetail = detail;
  const user = ctx.state.user;
  const isAdmin = user.user_type === 'ADMIN';
  const isAssignedMaintenance = user.user_type === 'MAINTENANCE' && request.assigned_to_me;
  const status = request.request_status;

  let assignButton = '';
  if (isAdmin && !['RESOLVED', 'CLOSED'].includes(status)) {
    assignButton = `<button class="btn ${status === 'OPEN' ? 'btn-primary' : 'btn-secondary'}" type="button" id="detailAssign">${icon('user-round')}<span>Assign staff</span></button>`;
  }

  let stepButton = '';
  const nextStatus = NEXT_STATUS[status];
  const step = nextStatus ? NEXT_STEP[nextStatus] : null;
  if (step && (isAdmin || isAssignedMaintenance)) {
    stepButton = `<button class="btn btn-primary" type="button" id="detailStep" data-next="${nextStatus}">${esc(step.label)}</button>`;
  }

  const activeAssignments = assignments.filter((item) => item.assignment_status === 'ACTIVE');
  const assignmentsHtml = assignments.length === 0
    ? `<div class="alloc-empty">No staff member has been assigned yet.</div>`
    : `<div class="assignment-list">${assignments.map((item) => `
        <div class="assignment-row">
          <span><strong>${esc(item.staff_name)}</strong> <small>· ${esc(item.assigned_role)}</small></span>
          <small class="muted">${esc(titleCase(item.assignment_status))} · ${esc(formatTimestamp(item.assigned_at))}</small>
        </div>`).join('')}</div>`;

  const timelineHtml = updates.length === 0
    ? `<div class="alloc-empty">No progress updates yet.</div>`
    : `<div class="update-timeline">${updates.map((item) => `
        <div class="update-item">
          <span class="update-dot" aria-hidden="true"></span>
          <div class="update-body">
            <div class="update-head">
              <strong>${esc(item.updated_by_name)}</strong>
              <span class="arrow">·</span>
              <span>${item.previous_status ? `${esc(labelFor('maintenance', item.previous_status))} → ` : ''}${esc(labelFor('maintenance', item.new_status))}</span>
            </div>
            ${item.update_note ? `<p class="update-note">${esc(item.update_note)}</p>` : ''}
            <p class="update-meta">${esc(formatTimestamp(item.updated_at))}</p>
          </div>
        </div>`).join('')}</div>`;

  const dialog = openModal(`
    ${modalHeader(`Maintenance ${requestRef(request.request_id)}`, `${request.room_number} · ${request.facility_name}`)}
    <div class="modal-body">
      ${formErrorBox()}
      <div class="row-wrap">
        ${badge('maintenance', status)}
        ${priorityText(request.priority)} priority
        ${roomPlate(request.room_number)}
      </div>
      <div class="detail-grid">
        <div class="detail-item detail-item--full">
          <span class="detail-label">Issue</span>
          <span class="detail-value" style="font-weight:500">${esc(request.issue_title)}</span>
        </div>
        <div class="detail-item detail-item--full">
          <span class="detail-label">Description</span>
          <span class="detail-value">${esc(request.issue_description)}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">Reported by</span>
          <span class="detail-value">${esc(request.submitted_by_name)}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">Opened</span>
          <span class="detail-value">${esc(formatTimestamp(request.created_at))}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">Equipment</span>
          <span class="detail-value">${esc(request.equipment_name || 'None specified')}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">Room</span>
          <span class="detail-value">${esc(request.room_number)} · ${esc(request.facility_name)}</span>
        </div>
      </div>

      <hr class="section-rule">

      <div>
        <div class="section-title">
          <h3>Staff assigned</h3>
          <span class="meta">${pluralize(activeAssignments.length, 'active')} · ${pluralize(assignments.length, 'record')}</span>
        </div>
        ${assignmentsHtml}
      </div>

      <div>
        <div class="section-title">
          <h3>Progress timeline</h3>
          <span class="meta">${pluralize(updates.length, 'update')}</span>
        </div>
        ${timelineHtml}
      </div>
    </div>
    <div class="modal-foot modal-foot--split">
      <div class="modal-foot-group">${assignButton}${stepButton}</div>
      <div class="modal-foot-group">${closeButton()}</div>
    </div>
  `, { wide: true });

  dialog.querySelector('#detailAssign')?.addEventListener('click', () => openAssignModal(ctx, requestId));
  dialog.querySelector('#detailStep')?.addEventListener('click', (event) => {
    openUpdateModal(ctx, requestId, event.currentTarget.dataset.next);
  });
}

// ---------------------------------------------------------------------------
// Maintenance list
// ---------------------------------------------------------------------------
function rowActions(request, user) {
  if (user.user_type === 'ADMIN') {
    if (['OPEN', 'ASSIGNED', 'IN_PROGRESS'].includes(request.request_status)) {
      const label = request.request_status === 'OPEN' ? 'Assign staff' : 'Reassign';
      return `<button class="btn btn-secondary btn-sm" type="button" data-assign="${request.request_id}">${label}</button>`;
    }
    if (request.request_status === 'RESOLVED') {
      return `<button class="btn btn-primary btn-sm" type="button" data-update="${request.request_id}" data-next="CLOSED">Close request</button>`;
    }
  }
  if (user.user_type === 'MAINTENANCE' && request.assigned_to_me) {
    const nextStatus = NEXT_STATUS[request.request_status];
    const step = nextStatus ? NEXT_STEP[nextStatus] : null;
    if (step) {
      return `<button class="btn btn-primary btn-sm" type="button" data-update="${request.request_id}" data-next="${nextStatus}">${esc(step.label)}</button>`;
    }
  }
  return `<button class="btn btn-ghost btn-sm" type="button" data-view-request="${request.request_id}">Details</button>`;
}

function requestRow(request, user) {
  return `
    <div class="request-row" data-request-id="${request.request_id}" role="button" tabindex="0" aria-label="Open maintenance request ${esc(requestRef(request.request_id))}">
      <span class="priority-rail ${priorityRailClass(request.priority)}" aria-hidden="true"></span>
      <div class="request-main">
        <div class="request-title-line">
          <h3 class="request-title">${esc(request.issue_title)}</h3>
          ${badge('maintenance', request.request_status)}
          ${priorityText(request.priority)}
        </div>
        <p class="request-desc">${esc(request.issue_description)}</p>
        <div class="request-meta">
          ${roomPlate(request.room_number, { muted: true })}
          <span>${esc(request.facility_name)}</span>
          <span class="dot-sep">·</span>
          <span>${esc(request.submitted_by_name)}</span>
          <span class="dot-sep">·</span>
          <span>${esc(request.assigned_staff === 'Unassigned' ? 'Unassigned' : request.assigned_staff)}</span>
          <span class="dot-sep">·</span>
          <span>${esc(formatDateShort(String(request.created_at).slice(0, 10), { year: false }))}</span>
        </div>
      </div>
      <div class="request-actions">${rowActions(request, user)}</div>
    </div>`;
}

export async function renderMaintenance(root, ctx) {
  const data = await api('/maintenance');
  const requests = data.requests;
  ctx.cache.requests = requests;
  const user = ctx.state.user;

  const countFor = (key) => key === 'ALL' ? requests.length : requests.filter((item) => item.request_status === key).length;
  if (!FILTERS.some(([key]) => key === activeFilter)) activeFilter = 'ALL';

  const matches = (request) => {
    if (activeFilter !== 'ALL' && request.request_status !== activeFilter) return false;
    const query = searchQuery.trim().toLowerCase();
    if (!query) return true;
    return [
      request.issue_title, request.issue_description, request.room_number, request.facility_name,
      request.submitted_by_name, request.assigned_staff, requestRequestRef(request.request_id),
    ].some((value) => String(value || '').toLowerCase().includes(query));
  };

  function requestRequestRef(id) {
    return requestRef(id);
  }

  const subtitle = user.user_type === 'ADMIN'
    ? 'Track repairs, assign technicians and see every status change.'
    : user.user_type === 'MAINTENANCE'
      ? 'Requests assigned to you. Update progress as the work moves.'
      : 'Issues you reported and their progress.';

  const emptyCopy = user.user_type === 'MAINTENANCE'
    ? { title: 'No requests assigned to you yet', text: 'An administrator will assign repair work to your queue.' }
    : user.user_type === 'ADMIN'
      ? { title: 'No maintenance requests', text: 'Reports submitted by campus users will appear here.' }
      : { title: 'You have not reported an issue', text: 'Use Report an issue when something in a room or equipment is damaged.' };

  root.innerHTML = `
    <div class="page-head">
      <div class="page-head-copy">
        <h1 class="page-title">Maintenance</h1>
        <p class="page-subtitle">${esc(subtitle)}</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-primary" type="button" id="newIssueBtn">${icon('plus')}<span>Report an issue</span></button>
      </div>
    </div>

    <div class="filter-toolbar">
      <div class="filter-tabs" role="tablist" aria-label="Filter maintenance requests by status">
        ${FILTERS.map(([key, label]) => `
          <button class="filter-tab${activeFilter === key ? ' is-active' : ''}" type="button" role="tab"
                  aria-selected="${activeFilter === key}" data-filter="${key}">
            ${esc(label)} <span class="count">${countFor(key)}</span>
          </button>`).join('')}
      </div>
      <div class="filter-tools">
        <label class="search-box">
          <span class="sr-only">Search maintenance requests</span>
          ${icon('search')}
          <input class="input" id="requestSearch" type="search" placeholder="Search issue, room or person" value="${esc(searchQuery)}">
        </label>
      </div>
    </div>

    <section class="panel list-panel" id="requestList" aria-live="polite"></section>
  `;

  const list = root.querySelector('#requestList');

  function paintList() {
    const visible = requests.filter(matches);
    if (visible.length === 0) {
      list.innerHTML = emptyState({
        iconName: 'wrench',
        title: requests.length === 0 ? emptyCopy.title : 'No requests match these filters',
        text: requests.length === 0 ? emptyCopy.text : 'Try a different status or clear the search.',
        action: requests.length === 0 && user.user_type !== 'MAINTENANCE'
          ? `<button class="btn btn-primary btn-sm" type="button" data-empty-new>${icon('plus')}<span>Report an issue</span></button>`
          : '',
      });
      refreshIcons();
      list.querySelector('[data-empty-new]')?.addEventListener('click', () => openRequestForm(ctx));
      return;
    }
    list.innerHTML = visible.map((request) => requestRow(request, user)).join('');
    refreshIcons();
    bindListEvents();
  }

  function bindListEvents() {
    list.querySelectorAll('[data-assign]').forEach((button) => {
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        openAssignModal(ctx, Number(button.dataset.assign));
      });
    });
    list.querySelectorAll('[data-update]').forEach((button) => {
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        openUpdateModal(ctx, Number(button.dataset.update), button.dataset.next);
      });
    });
    list.querySelectorAll('[data-view-request]').forEach((button) => {
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        openRequestDetail(ctx, Number(button.dataset.viewRequest));
      });
    });
    list.querySelectorAll('.request-row').forEach((row) => {
      const open = () => openRequestDetail(ctx, Number(row.dataset.requestId));
      row.addEventListener('click', (event) => {
        if (event.target.closest('button, a')) return;
        open();
      });
      row.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          if (event.target !== row) return;
          event.preventDefault();
          open();
        }
      });
    });
  }

  root.querySelectorAll('[data-filter]').forEach((tab) => {
    tab.addEventListener('click', () => {
      activeFilter = tab.dataset.filter;
      root.querySelectorAll('[data-filter]').forEach((item) => {
        const selected = item.dataset.filter === activeFilter;
        item.classList.toggle('is-active', selected);
        item.setAttribute('aria-selected', String(selected));
      });
      paintList();
    });
  });

  root.querySelector('#requestSearch').addEventListener('input', (event) => {
    searchQuery = event.target.value;
    paintList();
  });

  root.querySelector('#newIssueBtn').addEventListener('click', () => openRequestForm(ctx));

  paintList();
}
