import { api } from '../api.js';
import { esc, badge, labelFor, roomPlate, pluralize } from '../format.js';
import {
  icon, refreshIcons, toast, openModal, closeModal, emptyState, formErrorBox, modalHeader, closeButton,
  showFormError, clearFormError, setBusy,
} from '../ui.js';
import { openBookingForm } from './bookings.js';

const FACILITY_TYPES = ['ACADEMIC', 'LABORATORY', 'LIBRARY', 'AUDITORIUM', 'SPORTS', 'STUDIO'];
const FACILITY_STATUSES = ['ACTIVE', 'UNDER_MAINTENANCE', 'INACTIVE'];
const ROOM_STATUSES = ['AVAILABLE', 'OCCUPIED', 'MAINTENANCE', 'CLOSED'];
const ROOM_TYPES = ['Classroom', 'Lecture Hall', 'Computer Lab', 'Laboratory', 'Seminar Room', 'Studio', 'Reading Hall', 'Auditorium', 'Moot Court', 'Workshop', 'Other'];

let selectedFacilityId = null;
let facilitySearch = '';

function facilityStatusLabel(value) {
  return labelFor('facility', value);
}

// ---------------------------------------------------------------------------
// Admin: add facility
// ---------------------------------------------------------------------------
function openFacilityForm(ctx) {
  const departments = ctx.cache.spaces?.departments || [];
  const dialog = openModal(`
    ${modalHeader('Add facility', 'Create a campus facility. Rooms can be added to it afterwards.')}
    <form id="facilityForm" novalidate>
      <div class="modal-body">
        ${formErrorBox()}
        <div class="form-grid">
          <div class="field field--full">
            <label for="facilityName">Facility name</label>
            <input class="input" id="facilityName" name="facility_name" maxlength="120" placeholder="For example: Robotics Laboratory" required>
          </div>
          <div class="field">
            <label for="facilityType">Type</label>
            <select class="select" id="facilityType" name="facility_type" required>
              ${FACILITY_TYPES.map((type) => `<option value="${type}">${esc(labelFor('facility', type) || type)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="facilityDepartment">Department <span class="optional">optional</span></label>
            <select class="select" id="facilityDepartment" name="department_id">
              <option value="">No department</option>
              ${departments.map((dept) => `<option value="${dept.department_id}">${esc(dept.department_name)} · ${esc(dept.department_code)}</option>`).join('')}
            </select>
          </div>
          <div class="field field--full">
            <label for="facilityLocation">Location</label>
            <input class="input" id="facilityLocation" name="location" maxlength="150" placeholder="Building, floor and campus" required>
          </div>
          <div class="field field--full">
            <label for="facilityDescription">Description <span class="optional">optional</span></label>
            <textarea class="textarea" id="facilityDescription" name="description" maxlength="1000" placeholder="What is this facility used for?"></textarea>
          </div>
          <div class="field">
            <label for="facilityStatus">Initial status</label>
            <select class="select" id="facilityStatus" name="facility_status">
              ${FACILITY_STATUSES.map((status) => `<option value="${status}">${esc(facilityStatusLabel(status))}</option>`).join('')}
            </select>
          </div>
        </div>
      </div>
      <div class="modal-foot">
        ${closeButton()}
        <button class="btn btn-primary" id="facilitySubmit" type="submit">Add facility</button>
      </div>
    </form>
  `);

  const form = dialog.querySelector('#facilityForm');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFormError(dialog);
    const name = form.facility_name.value.trim();
    const location = form.location.value.trim();
    if (name.length < 3) return showFormError(dialog, 'Enter the facility name.');
    if (location.length < 3) return showFormError(dialog, 'Enter the facility location.');

    const submit = dialog.querySelector('#facilitySubmit');
    setBusy(submit, true, 'Adding');
    try {
      const result = await api('/facilities', {
        method: 'POST',
        body: {
          facility_name: name,
          facility_type: form.facility_type.value,
          department_id: form.department_id.value || null,
          location,
          description: form.description.value.trim(),
          facility_status: form.facility_status.value,
        },
      });
      selectedFacilityId = result.facility.facility_id;
      closeModal();
      toast(result.message || 'Facility added');
      await ctx.reload();
    } catch (error) {
      showFormError(dialog, error.message);
      setBusy(submit, false);
    }
  });

  setTimeout(() => dialog.querySelector('#facilityName')?.focus(), 30);
}

// ---------------------------------------------------------------------------
// Admin: add or edit room
// ---------------------------------------------------------------------------
function openRoomForm(ctx, room, facility) {
  const editing = Boolean(room);
  const dialog = openModal(`
    ${modalHeader(editing ? 'Edit room' : 'Add room', `${facility.facility_name}${editing ? ` · ${room.room_number}` : ''}`)}
    <form id="roomForm" novalidate>
      <div class="modal-body">
        ${formErrorBox()}
        <div class="form-grid">
          <div class="field">
            <label for="roomNumber">Room number</label>
            <input class="input" id="roomNumber" name="room_number" maxlength="30" placeholder="For example: CSE-305" value="${esc(room?.room_number || '')}" required>
          </div>
          <div class="field">
            <label for="roomCapacity">Capacity</label>
            <input class="input" id="roomCapacity" name="capacity" type="number" min="1" max="1000" step="1" value="${esc(room?.capacity ?? 30)}" required>
          </div>
          <div class="field">
            <label for="roomType">Room type</label>
            <input class="input" id="roomType" name="room_type" list="roomTypeOptions" maxlength="50" value="${esc(room?.room_type || '')}" placeholder="Choose or type a type" required>
            <datalist id="roomTypeOptions">
              ${ROOM_TYPES.map((type) => `<option value="${esc(type)}"></option>`).join('')}
            </datalist>
          </div>
          <div class="field">
            <label for="roomStatus">Status</label>
            <select class="select" id="roomStatus" name="room_status">
              ${ROOM_STATUSES.map((status) => `<option value="${status}"${(room?.room_status || 'AVAILABLE') === status ? ' selected' : ''}>${esc(labelFor('room', status))}</option>`).join('')}
            </select>
          </div>
        </div>
        ${editing ? '<div class="form-note">' + icon('info') + '<span>Changing the status controls whether students and faculty can request this room. Existing bookings are not cancelled.</span></div>' : ''}
      </div>
      <div class="modal-foot">
        ${closeButton()}
        <button class="btn btn-primary" id="roomSubmit" type="submit">${editing ? 'Save room' : 'Add room'}</button>
      </div>
    </form>
  `);

  const form = dialog.querySelector('#roomForm');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFormError(dialog);
    const roomNumber = form.room_number.value.trim();
    const capacity = Number(form.capacity.value);
    const roomType = form.room_type.value.trim();
    if (!roomNumber) return showFormError(dialog, 'Enter a room number.');
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 1000) return showFormError(dialog, 'Capacity must be a whole number between 1 and 1000.');
    if (!roomType) return showFormError(dialog, 'Enter the room type.');

    const submit = dialog.querySelector('#roomSubmit');
    setBusy(submit, true, editing ? 'Saving' : 'Adding');
    try {
      const body = {
        room_number: roomNumber,
        capacity,
        room_type: roomType,
        room_status: form.room_status.value,
      };
      let result;
      if (editing) {
        result = await api(`/rooms/${room.room_id}`, { method: 'PATCH', body });
      } else {
        result = await api('/rooms', { method: 'POST', body: { ...body, facility_id: facility.facility_id } });
      }
      closeModal();
      toast(result.message || (editing ? 'Room updated' : 'Room added'));
      await ctx.reload();
    } catch (error) {
      showFormError(dialog, error.message);
      setBusy(submit, false);
    }
  });

  setTimeout(() => dialog.querySelector(editing ? '#roomNumber' : '#roomNumber')?.focus(), 30);
}

function openFacilityStatusForm(ctx, facility) {
  const dialog = openModal(`
    ${modalHeader('Facility status', facility.facility_name)}
    <form id="facilityStatusForm" novalidate>
      <div class="modal-body">
        ${formErrorBox()}
        <div class="field">
          <label for="facilityStatusSelect">Status</label>
          <select class="select" id="facilityStatusSelect" name="facility_status">
            ${FACILITY_STATUSES.map((status) => `<option value="${status}"${facility.facility_status === status ? ' selected' : ''}>${esc(facilityStatusLabel(status))}</option>`).join('')}
          </select>
          <p class="field-hint">Under maintenance and inactive facilities stay visible to administrators and maintenance staff. Students and faculty see active facilities only.</p>
        </div>
      </div>
      <div class="modal-foot">
        ${closeButton()}
        <button class="btn btn-primary" id="facilityStatusSubmit" type="submit">Update status</button>
      </div>
    </form>
  `);

  const form = dialog.querySelector('#facilityStatusForm');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFormError(dialog);
    const submit = dialog.querySelector('#facilityStatusSubmit');
    setBusy(submit, true, 'Updating');
    try {
      const result = await api(`/facilities/${facility.facility_id}/status`, {
        method: 'PATCH',
        body: { facility_status: form.facility_status.value },
      });
      closeModal();
      toast(result.message || 'Facility status updated');
      await ctx.reload();
    } catch (error) {
      showFormError(dialog, error.message);
      setBusy(submit, false);
    }
  });
}

// ---------------------------------------------------------------------------
// Spaces page
// ---------------------------------------------------------------------------
function roomCard(room, facility, user, isAdmin) {
  const bookable = room.room_status === 'AVAILABLE' && facility.facility_status === 'ACTIVE';
  const canBook = ['ADMIN', 'STUDENT', 'FACULTY'].includes(user.user_type) && bookable;
  let note;
  if (canBook) note = 'Open for requests';
  else if (facility.facility_status === 'INACTIVE') note = 'Facility inactive';
  else if (facility.facility_status === 'UNDER_MAINTENANCE') note = 'Facility under maintenance';
  else if (user.user_type === 'MAINTENANCE') note = 'View only for maintenance staff';
  else note = 'Not open for booking';

  return `
    <article class="room-card${bookable ? '' : ' is-muted'}">
      <div class="room-card-top">
        ${roomPlate(room.room_number)}
        ${badge('room', room.room_status)}
      </div>
      <h3 class="room-card-title">${esc(room.room_type)}</h3>
      <div class="room-card-meta">
        <span>${icon('users')}${esc(room.capacity)} seats</span>
        <span>${icon('monitor')}${esc(pluralize(room.equipment_count, 'equipment item'))}</span>
      </div>
      <div class="room-card-foot">
        <span class="room-card-note">${esc(note)}</span>
        <div class="room-card-actions">
          ${isAdmin ? `<button class="btn btn-ghost btn-sm" type="button" data-edit-room="${room.room_id}">Edit</button>` : ''}
          ${canBook ? `<button class="text-action" type="button" data-book-room="${room.room_id}">Book room ${icon('arrow-right')}</button>` : ''}
        </div>
      </div>
    </article>`;
}

function facilityDetailHtml(facility, user, isAdmin) {
  if (!facility) {
    return emptyState({ iconName: 'building-2', title: 'No facilities to show', text: 'Add a facility to start registering rooms.' });
  }
  const rooms = facility.rooms || [];
  const roomsHtml = rooms.length === 0
    ? emptyState({
      iconName: 'door-open',
      title: 'No rooms registered here',
      text: isAdmin ? 'Add the first room so staff and students can request it.' : 'This facility has no bookable rooms right now.',
      action: isAdmin ? `<button class="btn btn-primary btn-sm" type="button" data-add-room>${icon('plus')}<span>Add room</span></button>` : '',
    })
    : `<div class="rooms-grid">${rooms.map((room) => roomCard(room, facility, user, isAdmin)).join('')}</div>`;

  return `
    <div class="facility-head">
      <div class="facility-head-copy">
        <div class="facility-title-row">
          <h2 class="facility-title">${esc(facility.facility_name)}</h2>
          ${badge('facility', facility.facility_status)}
        </div>
        <div class="facility-facts">
          <span class="fact">${icon('map-pin')}${esc(facility.location)}</span>
          <span class="fact">${icon('building-2')}${esc(facility.department_name)} · ${esc(facility.department_code)}</span>
          <span class="fact">${icon('door-open')}${esc(pluralize(facility.room_count, 'room'))} · ${esc(facility.available_room_count)} available</span>
        </div>
        ${facility.description ? `<p class="facility-description">${esc(facility.description)}</p>` : ''}
      </div>
      <div class="facility-actions">
        ${isAdmin ? `<button class="btn btn-secondary btn-sm" type="button" data-facility-status>${icon('settings-2')}<span>Change status</span></button>` : ''}
        ${isAdmin ? `<button class="btn btn-primary btn-sm" type="button" data-add-room-main>${icon('plus')}<span>Add room</span></button>` : ''}
      </div>
    </div>
    ${roomsHtml}`;
}

export async function renderSpaces(root, ctx) {
  const data = await api('/spaces');
  ctx.cache.spaces = data;
  const facilities = data.facilities;
  const user = ctx.state.user;
  const isAdmin = user.user_type === 'ADMIN';

  if (!facilities.some((facility) => facility.facility_id === selectedFacilityId)) {
    const preferred = facilities.find((facility) => facility.facility_id === 1) || facilities[0];
    selectedFacilityId = preferred ? preferred.facility_id : null;
  }

  const subtitle = user.user_type === 'MAINTENANCE'
    ? 'Facility and room reference for maintenance work.'
    : 'Find a room by facility, check its capacity and request a booking.';

  root.innerHTML = `
    <div class="page-head">
      <div class="page-head-copy">
        <h1 class="page-title">Spaces</h1>
        <p class="page-subtitle">${esc(subtitle)}</p>
      </div>
      <div class="page-actions">
        ${isAdmin ? `<button class="btn btn-primary" type="button" id="addFacilityBtn">${icon('plus')}<span>Add facility</span></button>` : ''}
      </div>
    </div>

    <div class="spaces-layout">
      <aside class="panel facility-rail" aria-label="Facilities">
        <div class="rail-head">
          <h2>Facilities</h2>
          <span id="facilityCount"></span>
        </div>
        <label class="search-box">
          <span class="sr-only">Search facilities or room numbers</span>
          ${icon('search')}
          <input class="input" id="facilitySearch" type="search" placeholder="Search facility or room" value="${esc(facilitySearch)}">
        </label>
        <div class="facility-list" id="facilityList"></div>
      </aside>
      <section class="facility-detail" id="facilityDetail" aria-live="polite"></section>
    </div>
  `;

  const railList = root.querySelector('#facilityList');
  const countLabel = root.querySelector('#facilityCount');
  const detail = root.querySelector('#facilityDetail');

  function visibleFacilities() {
    const query = facilitySearch.trim().toLowerCase();
    if (!query) return facilities;
    return facilities.filter((facility) => [
      facility.facility_name, facility.facility_type, labelFor('facility', facility.facility_type), facility.location, facility.department_name,
      ...(facility.rooms || []).map((room) => room.room_number),
    ].some((value) => String(value || '').toLowerCase().includes(query)));
  }

  function paintRail() {
    const visible = visibleFacilities();
    countLabel.textContent = `${visible.length} of ${facilities.length}`;
    if (visible.length === 0) {
      railList.innerHTML = `<div class="rail-empty">No facilities match that search.</div>`;
      return;
    }
    railList.innerHTML = visible.map((facility) => `
      <button class="facility-item${facility.facility_id === selectedFacilityId ? ' is-active' : ''}" type="button"
              data-facility-id="${facility.facility_id}" aria-pressed="${facility.facility_id === selectedFacilityId}">
        <span class="facility-item-name" title="${esc(facility.facility_name)}">${esc(facility.facility_name)}</span>
        <span class="facility-item-count">${esc(facility.room_count)}</span>
        <span class="facility-item-meta">${esc(labelFor('facility', facility.facility_type))} · ${esc(facility.location)}</span>
      </button>`).join('');
    railList.querySelectorAll('[data-facility-id]').forEach((button) => {
      button.addEventListener('click', () => {
        selectedFacilityId = Number(button.dataset.facilityId);
        paintRail();
        paintDetail();
      });
    });
    if (window.matchMedia('(max-width: 1024px)').matches) {
      const active = railList.querySelector('.facility-item.is-active');
      if (active) railList.scrollLeft = Math.max(0, active.offsetLeft - railList.offsetLeft - 12);
    }
  }

  function selectedFacility() {
    return facilities.find((facility) => facility.facility_id === selectedFacilityId) || null;
  }

  function paintDetail() {
    const facility = selectedFacility();
    detail.innerHTML = facilityDetailHtml(facility, user, isAdmin);
    refreshIcons();
    if (facility) {
      detail.querySelectorAll('[data-book-room]').forEach((button) => {
        button.addEventListener('click', () => openBookingForm(ctx, { roomId: Number(button.dataset.bookRoom) }));
      });
      detail.querySelectorAll('[data-edit-room]').forEach((button) => {
        const room = facility.rooms.find((item) => item.room_id === Number(button.dataset.editRoom));
        if (room) button.addEventListener('click', () => openRoomForm(ctx, room, facility));
      });
      detail.querySelector('[data-add-room]')?.addEventListener('click', () => openRoomForm(ctx, null, facility));
      detail.querySelector('[data-add-room-main]')?.addEventListener('click', () => openRoomForm(ctx, null, facility));
      detail.querySelector('[data-facility-status]')?.addEventListener('click', () => openFacilityStatusForm(ctx, facility));
    }
  }

  root.querySelector('#facilitySearch').addEventListener('input', (event) => {
    facilitySearch = event.target.value;
    paintRail();
  });
  root.querySelector('#addFacilityBtn')?.addEventListener('click', () => openFacilityForm(ctx));

  paintRail();
  paintDetail();
}
