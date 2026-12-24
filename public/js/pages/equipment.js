import { api } from '../api.js';
import { esc, badge, formatDateShort, roomPlate, pluralize, labelFor } from '../format.js';
import {
  icon, refreshIcons, toast, openModal, closeModal, emptyState, formErrorBox, modalHeader, closeButton,
  showFormError, clearFormError, setBusy,
} from '../ui.js';

const CONDITIONS = ['EXCELLENT', 'GOOD', 'FAIR', 'DAMAGED'];
const CATEGORIES = ['Presentation', 'Computing', 'AV Conferencing', 'Test & Measurement', 'Electrical Training', 'Media Production', 'AR/VR', 'Fabrication', 'Surveying', 'Lab Equipment', 'Health Skills', 'Finance', 'Power', 'Audio'];

let searchQuery = '';
let categoryFilter = 'ALL';

function roomOptionsHtml(rooms, selectedId) {
  const options = rooms.map((room) => `
    <option value="${room.room_id}"${Number(selectedId) === room.room_id ? ' selected' : ''}>
      ${esc(room.facility_name)} · ${esc(room.room_number)}
    </option>`).join('');
  return `<option value=""${!selectedId ? ' selected' : ''}>Central store (no room)</option>${options}`;
}

function openEquipmentForm(ctx, item = null) {
  const editing = Boolean(item);
  const spaces = ctx.cache.spaces || { facilities: [] };
  const rooms = spaces.facilities.flatMap((facility) => facility.rooms.map((room) => ({
    ...room,
    facility_name: facility.facility_name,
  })));
  const active = Boolean(item?.active_booking_id);

  let statusOptions;
  if (editing && active) {
    statusOptions = `<option value="ASSIGNED" selected>Assigned to booking</option>`;
  } else if (editing) {
    statusOptions = ['AVAILABLE', 'UNDER_MAINTENANCE', 'RETIRED'].map((status) => `
      <option value="${status}"${item.equipment_status === status ? ' selected' : ''}>${esc(labelFor('equipment', status))}</option>`).join('');
  } else {
    statusOptions = ['AVAILABLE', 'UNDER_MAINTENANCE'].map((status) => `
      <option value="${status}">${esc(labelFor('equipment', status))}</option>`).join('');
  }

  const statusHint = editing && active
    ? `<p class="field-hint">This item is out on booking ${esc(item.active_booking_id ? `#CF-${String(item.active_booking_id).padStart(4, '0')}` : '')}. Return it from the booking before changing its status.</p>`
    : `<p class="field-hint">Use a confirmed booking to assign equipment. It cannot be set to Assigned from this form.</p>`;

  const dialog = openModal(`
    ${modalHeader(editing ? 'Edit equipment' : 'Add equipment', editing ? item.equipment_name : 'Register an item in the university equipment list.')}
    <form id="equipmentForm" novalidate>
      <div class="modal-body">
        ${formErrorBox()}
        <div class="form-grid">
          <div class="field field--full">
            <label for="equipmentName">Equipment name</label>
            <input class="input" id="equipmentName" name="equipment_name" maxlength="120" value="${esc(item?.equipment_name || '')}" placeholder="For example: Epson EB-1795F Projector" required>
          </div>
          <div class="field">
            <label for="equipmentCategoryInput">Category</label>
            <input class="input" id="equipmentCategoryInput" name="equipment_category" list="equipmentCategoryOptions" maxlength="60" value="${esc(item?.equipment_category || '')}" placeholder="Choose or type a category" required>
            <datalist id="equipmentCategoryOptions">
              ${CATEGORIES.map((category) => `<option value="${esc(category)}"></option>`).join('')}
            </datalist>
          </div>
          <div class="field">
            <label for="equipmentSerial">Serial number <span class="optional">optional</span></label>
            <input class="input" id="equipmentSerial" name="serial_number" maxlength="100" value="${esc(item?.serial_number || '')}" placeholder="UIU-EQ-0031">
          </div>
          <div class="field">
            <label for="equipmentCondition">Condition</label>
            <select class="select" id="equipmentCondition" name="equipment_condition">
              ${CONDITIONS.map((condition) => `<option value="${condition}"${(item?.equipment_condition || 'GOOD') === condition ? ' selected' : ''}>${esc(labelFor('condition', condition))}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="equipmentLocation">Location</label>
            <select class="select" id="equipmentLocation" name="room_id">
              ${roomOptionsHtml(rooms, item?.room_id || null)}
            </select>
          </div>
          <div class="field field--full">
            <label for="equipmentStatus">Status</label>
            <select class="select" id="equipmentStatus" name="equipment_status"${editing && active ? ' disabled' : ''}>${statusOptions}</select>
            ${statusHint}
          </div>
        </div>
      </div>
      <div class="modal-foot">
        ${closeButton()}
        <button class="btn btn-primary" id="equipmentSubmit" type="submit">${editing ? 'Save equipment' : 'Add equipment'}</button>
      </div>
    </form>
  `);

  const form = dialog.querySelector('#equipmentForm');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFormError(dialog);
    const name = form.equipment_name.value.trim();
    const category = form.equipment_category.value.trim();
    if (name.length < 2) return showFormError(dialog, 'Enter the equipment name.');
    if (!category) return showFormError(dialog, 'Enter the equipment category.');

    const body = {
      equipment_name: name,
      equipment_category: category,
      serial_number: form.serial_number.value.trim(),
      equipment_condition: form.equipment_condition.value,
      room_id: form.room_id.value || null,
      equipment_status: form.equipment_status.value,
    };

    const submit = dialog.querySelector('#equipmentSubmit');
    setBusy(submit, true, editing ? 'Saving' : 'Adding');
    try {
      const result = editing
        ? await api(`/equipment/${item.equipment_id}`, { method: 'PATCH', body })
        : await api('/equipment', { method: 'POST', body });
      closeModal();
      toast(result.message || (editing ? 'Equipment updated' : 'Equipment added'));
      await ctx.reload();
    } catch (error) {
      showFormError(dialog, error.message);
      setBusy(submit, false);
    }
  });

  setTimeout(() => dialog.querySelector('#equipmentName')?.focus(), 30);
}

function equipmentRow(item, isAdmin) {
  const location = item.room_number
    ? `${roomPlate(item.room_number, { muted: true })}<div class="cell-sub">${esc(item.facility_name || '')}</div>`
    : `<span class="muted">Central store</span>`;
  const bookingNote = item.active_booking_id
    ? `<div class="cell-sub">Out on CF-${String(item.active_booking_id).padStart(4, '0')}${item.active_booking_date ? ` · ${esc(formatDateShort(item.active_booking_date, { year: false }))}` : ''}</div>`
    : '';
  return `
    <tr>
      <td>
        <div class="cell-main">${esc(item.equipment_name)}</div>
        <div class="cell-sub">${esc(item.equipment_category)}</div>
      </td>
      <td><span class="mono" style="font-size:12px;color:var(--ink-2)">${esc(item.serial_number || '—')}</span></td>
      <td>${location}</td>
      <td>${badge('condition', item.equipment_condition)}</td>
      <td>${badge('equipment', item.equipment_status)}${bookingNote}</td>
      ${isAdmin ? `<td class="cell-actions"><button class="btn btn-ghost btn-sm" type="button" data-edit-equipment="${item.equipment_id}">Edit</button></td>` : ''}
    </tr>`;
}

export async function renderEquipment(root, ctx) {
  const requests = [api('/equipment')];
  if (ctx.state.user.user_type === 'ADMIN') requests.push(api('/spaces'));
  const [equipmentData, spacesData] = await Promise.all(requests);
  const equipment = equipmentData.equipment;
  if (spacesData) ctx.cache.spaces = spacesData;

  const user = ctx.state.user;
  const isAdmin = user.user_type === 'ADMIN';
  const categories = [...new Set(equipment.map((item) => item.equipment_category))].sort();
  if (categoryFilter !== 'ALL' && !categories.includes(categoryFilter)) categoryFilter = 'ALL';

  const counts = {
    total: equipment.length,
    available: equipment.filter((item) => item.equipment_status === 'AVAILABLE').length,
    assigned: equipment.filter((item) => item.equipment_status === 'ASSIGNED').length,
    attention: equipment.filter((item) => ['UNDER_MAINTENANCE', 'RETIRED'].includes(item.equipment_status)).length,
  };

  const matches = (item) => {
    if (categoryFilter !== 'ALL' && item.equipment_category !== categoryFilter) return false;
    const query = searchQuery.trim().toLowerCase();
    if (!query) return true;
    return [
      item.equipment_name, item.equipment_category, item.serial_number,
      item.room_number, item.facility_name, labelsFor(item),
    ].some((value) => String(value || '').toLowerCase().includes(query));
  };

  root.innerHTML = `
    <div class="page-head">
      <div class="page-head-copy">
        <h1 class="page-title">Equipment</h1>
        <p class="page-subtitle">${isAdmin
          ? 'The university equipment register, its location and current allocation.'
          : 'Equipment register with location and current allocation status.'}</p>
      </div>
      ${isAdmin ? `<div class="page-actions"><button class="btn btn-primary" type="button" id="addEquipmentBtn">${icon('plus')}<span>Add equipment</span></button></div>` : ''}
    </div>

    <div class="stats-grid stats-grid--compact" aria-label="Equipment summary">
      <div class="stat-card"><div class="stat-label">Total items</div><div class="stat-value">${counts.total}</div><div class="stat-hint">In the register</div></div>
      <div class="stat-card"><div class="stat-label">Available</div><div class="stat-value">${counts.available}</div><div class="stat-hint">Ready to assign</div></div>
      <div class="stat-card"><div class="stat-label">Assigned</div><div class="stat-value">${counts.assigned}</div><div class="stat-hint">Out on confirmed bookings</div></div>
      <div class="stat-card"><div class="stat-label">Needs attention</div><div class="stat-value">${counts.attention}</div><div class="stat-hint">Under maintenance or retired</div></div>
    </div>

    <div class="toolbar">
      <div class="toolbar-group">
        <label class="search-box">
          <span class="sr-only">Search equipment</span>
          ${icon('search')}
          <input class="input" id="equipmentSearch" type="search" placeholder="Search item, serial or room" value="${esc(searchQuery)}">
        </label>
        <select class="select select--sm" id="equipmentCategory" aria-label="Filter by category" style="min-width:170px">
          <option value="ALL">All categories</option>
          ${categories.map((category) => `<option value="${esc(category)}"${categoryFilter === category ? ' selected' : ''}>${esc(category)}</option>`).join('')}
        </select>
      </div>
      <span class="muted" id="equipmentCount" style="font-size:12.5px"></span>
    </div>

    <section class="panel table-panel" aria-live="polite">
      <div class="table-wrap" id="equipmentTableWrap"></div>
    </section>
  `;

  const wrap = root.querySelector('#equipmentTableWrap');
  const countLabel = root.querySelector('#equipmentCount');

  function labelsFor(item) {
    return [labelFor('condition', item.equipment_condition), labelFor('equipment', item.equipment_status)].join(' ');
  }

  function paintTable() {
    const visible = equipment.filter(matches);
    countLabel.textContent = `${visible.length} of ${equipment.length} shown`;
    if (visible.length === 0) {
      wrap.innerHTML = emptyState({
        iconName: 'monitor',
        title: equipment.length === 0 ? 'No equipment registered' : 'No equipment matches these filters',
        text: equipment.length === 0 ? 'Add the first item to start tracking allocation.' : 'Try another category or clear the search.',
        action: equipment.length === 0 && isAdmin
          ? `<button class="btn btn-primary btn-sm" type="button" data-empty-equipment>${icon('plus')}<span>Add equipment</span></button>`
          : '',
      });
      refreshIcons();
      wrap.querySelector('[data-empty-equipment]')?.addEventListener('click', () => openEquipmentForm(ctx));
      return;
    }
    wrap.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Item</th>
            <th>Serial</th>
            <th>Location</th>
            <th>Condition</th>
            <th>Status</th>
            ${isAdmin ? '<th class="cell-actions"><span class="sr-only">Actions</span></th>' : ''}
          </tr>
        </thead>
        <tbody>${visible.map((item) => equipmentRow(item, isAdmin)).join('')}</tbody>
      </table>`;
    refreshIcons();
    wrap.querySelectorAll('[data-edit-equipment]').forEach((button) => {
      button.addEventListener('click', () => {
        const item = equipment.find((entry) => entry.equipment_id === Number(button.dataset.editEquipment));
        if (item) openEquipmentForm(ctx, item);
      });
    });
  }

  root.querySelector('#equipmentSearch').addEventListener('input', (event) => {
    searchQuery = event.target.value;
    paintTable();
  });
  root.querySelector('#equipmentCategory').addEventListener('change', (event) => {
    categoryFilter = event.target.value;
    paintTable();
  });
  root.querySelector('#addEquipmentBtn')?.addEventListener('click', () => openEquipmentForm(ctx));

  paintTable();
}
