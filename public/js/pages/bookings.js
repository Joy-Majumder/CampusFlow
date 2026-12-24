import { api } from '../api.js';
import {
  esc, formatDateShort, formatDateLong, formatTimestamp, dateParts, timeRange, badge, labelFor, roomPlate, pluralize,
} from '../format.js';
import {
  icon, refreshIcons, toast, openModal, closeModal, emptyState, formErrorBox, modalHeader, closeButton,
  showFormError, clearFormError, setBusy,
} from '../ui.js';

const FILTERS = [
  ['ALL', 'All'],
  ['PENDING', 'Pending'],
  ['CONFIRMED', 'Confirmed'],
  ['COMPLETED', 'Completed'],
  ['CANCELLED', 'Cancelled'],
  ['REJECTED', 'Rejected'],
];

let activeFilter = 'ALL';
let searchQuery = '';

function reference(bookingId) {
  return `CF-${String(bookingId).padStart(4, '0')}`;
}

// ---------------------------------------------------------------------------
// Shared actions (also used by the dashboard)
// ---------------------------------------------------------------------------
export async function approveBooking(ctx, id, button) {
  setBusy(button, true, 'Approving');
  try {
    await api(`/bookings/${id}/approve`, { method: 'POST' });
    toast('Booking confirmed');
    await ctx.reload();
    return true;
  } catch (error) {
    toast(error.message, 'error');
    return false;
  } finally {
    setBusy(button, false);
  }
}

export async function rejectBooking(ctx, id, button) {
  setBusy(button, true, 'Rejecting');
  try {
    await api(`/bookings/${id}/reject`, { method: 'POST', body: {} });
    toast('Booking rejected');
    await ctx.reload();
    return true;
  } catch (error) {
    toast(error.message, 'error');
    return false;
  } finally {
    setBusy(button, false);
  }
}

export async function cancelBooking(ctx, id, button) {
  setBusy(button, true, 'Cancelling');
  try {
    await api(`/bookings/${id}/cancel`, { method: 'POST', body: {} });
    toast('Booking cancelled');
    await ctx.reload();
    return true;
  } catch (error) {
    toast(error.message, 'error');
    return false;
  } finally {
    setBusy(button, false);
  }
}

// ---------------------------------------------------------------------------
// Create booking request
// ---------------------------------------------------------------------------
export async function openBookingForm(ctx, { roomId = null } = {}) {
  let spaces;
  try {
    spaces = await api('/spaces');
  } catch (error) {
    toast(error.message, 'error');
    return;
  }

  const groups = spaces.facilities
    .filter((facility) => facility.facility_status === 'ACTIVE')
    .map((facility) => ({
      ...facility,
      rooms: facility.rooms.filter((room) => room.room_status === 'AVAILABLE'),
    }))
    .filter((facility) => facility.rooms.length > 0);

  const options = groups.map((facility) => `
    <optgroup label="${esc(facility.facility_name)}">
      ${facility.rooms.map((room) => `
        <option value="${room.room_id}"${Number(roomId) === room.room_id ? ' selected' : ''}>
          ${esc(room.room_number)} · ${esc(room.room_type)} · ${esc(room.capacity)} seats
        </option>`).join('')}
    </optgroup>`).join('');

  if (!options) {
    toast('No rooms are open for booking right now.', 'info');
    return;
  }

  const dialog = openModal(`
    ${modalHeader('Request a room', 'Requests start as Pending. Staff review each request before it is confirmed.')}
    <form id="bookingForm" novalidate>
      <div class="modal-body">
        ${formErrorBox()}
        <div class="form-grid">
          <div class="field field--full">
            <label for="bookingRoom">Room</label>
            <select class="select" id="bookingRoom" name="room_id" required>${options}</select>
            <p class="field-hint">Only rooms marked Available in active facilities are listed.</p>
          </div>
          <div class="field field--full">
            <label for="bookingDate">Date</label>
            <input class="input" id="bookingDate" name="booking_date" type="date" value="${esc(ctx.state.today)}" min="${esc(ctx.state.today)}" required>
          </div>
          <div class="field">
            <label for="bookingStart">Start time</label>
            <input class="input" id="bookingStart" name="start_time" type="time" value="09:00" step="900" required>
          </div>
          <div class="field">
            <label for="bookingEnd">End time</label>
            <input class="input" id="bookingEnd" name="end_time" type="time" value="10:00" step="900" required>
          </div>
          <div class="field field--full">
            <label for="bookingPurpose">Purpose</label>
            <textarea class="textarea" id="bookingPurpose" name="purpose" maxlength="255" placeholder="What will the room be used for?" required></textarea>
          </div>
        </div>
        <div class="form-note">
          ${icon('info')}
          <span>The room is reserved only after an administrator confirms the request. If the slot is already held by a confirmed booking, approval is refused.</span>
        </div>
      </div>
      <div class="modal-foot">
        ${closeButton()}
        <button class="btn btn-primary" id="bookingSubmit" type="submit">Submit request</button>
      </div>
    </form>
  `);

  const form = dialog.querySelector('#bookingForm');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFormError(dialog);
    const roomIdValue = Number(form.room_id.value);
    const bookingDate = form.booking_date.value;
    const startTime = form.start_time.value;
    const endTime = form.end_time.value;
    const purpose = form.purpose.value.trim();

    if (!roomIdValue) return showFormError(dialog, 'Choose a room.');
    if (!bookingDate) return showFormError(dialog, 'Choose a booking date.');
    if (!startTime || !endTime) return showFormError(dialog, 'Choose start and end times.');
    if (endTime <= startTime) return showFormError(dialog, 'The end time must be later than the start time.');
    if (purpose.length < 3) return showFormError(dialog, 'Describe the purpose in at least three characters.');

    const submit = dialog.querySelector('#bookingSubmit');
    setBusy(submit, true, 'Submitting');
    try {
      const result = await api('/bookings', {
        method: 'POST',
        body: { room_id: roomIdValue, booking_date: bookingDate, start_time: startTime, end_time: endTime, purpose },
      });
      closeModal();
      toast(result.message || 'Booking request submitted');
      if (ctx.state.route === 'bookings') await ctx.reload();
      else ctx.navigate('bookings');
    } catch (error) {
      showFormError(dialog, error.message);
      setBusy(submit, false);
    }
  });

  setTimeout(() => dialog.querySelector('#bookingRoom')?.focus(), 30);
}

// ---------------------------------------------------------------------------
// Booking detail: equipment allocation lives here
// ---------------------------------------------------------------------------
export async function openBookingDetail(ctx, bookingId) {
  const bookings = ctx.cache.bookings || [];
  const booking = bookings.find((item) => item.booking_id === bookingId);
  if (!booking) {
    toast('That booking is no longer in the list. Refreshing.', 'error');
    await ctx.reload();
    return;
  }

  const user = ctx.state.user;
  const isAdmin = user.user_type === 'ADMIN';
  const canManageEquipment = isAdmin && booking.booking_status === 'CONFIRMED';

  let equipmentOptions = [];
  if (canManageEquipment) {
    try {
      const data = await api('/equipment');
      equipmentOptions = data.equipment.filter((item) => item.equipment_status === 'AVAILABLE' && !item.active_booking_id);
    } catch {
      equipmentOptions = [];
    }
  }

  const allocated = booking.equipment || [];
  const activeCount = allocated.filter((item) => !item.returned_at).length;

  const equipmentHtml = allocated.length === 0
    ? `<div class="alloc-empty">No equipment is assigned to this booking.</div>`
    : `<div class="alloc-list">${allocated.map((item) => `
        <div class="alloc-row">
          <div class="alloc-main">
            <div class="alloc-title">${esc(item.equipment_name)}</div>
            <div class="alloc-meta">
              ${esc(item.equipment_category)} · ${esc(item.serial_number || 'No serial')} ·
              ${item.returned_at
                ? `Returned ${esc(formatTimestamp(item.returned_at))}`
                : `Out since ${esc(formatTimestamp(item.assigned_at))}`}
            </div>
          </div>
          <div class="alloc-actions">
            ${!item.returned_at
              ? (isAdmin
                ? `<button class="btn btn-secondary btn-sm" type="button" data-return="${item.booking_equipment_id}">Mark returned</button>`
                : badge('equipment', 'ASSIGNED'))
              : `<span class="muted" style="font-size:12px">Returned</span>`}
          </div>
        </div>`).join('')}</div>`;

  let assignHtml = '';
  if (canManageEquipment) {
    const options = equipmentOptions.length > 0
      ? `<option value="">Choose available equipment</option>${equipmentOptions.map((item) => `
          <option value="${item.equipment_id}">${esc(item.equipment_name)} · ${esc(item.room_number || 'Central store')}${item.serial_number ? ` · ${esc(item.serial_number)}` : ''}</option>`).join('')}`
      : '<option value="">No equipment is currently available</option>';
    assignHtml = `
      <div class="assign-form">
        <div class="field">
          <label for="assignEquipmentSelect">Assign equipment</label>
          <select class="select" id="assignEquipmentSelect"${equipmentOptions.length === 0 ? ' disabled' : ''}>${options}</select>
        </div>
        <button class="btn btn-primary" type="button" id="assignEquipmentBtn"${equipmentOptions.length === 0 ? ' disabled' : ''}>${icon('plus')}<span>Assign</span></button>
      </div>`;
  } else if (isAdmin && booking.booking_status === 'PENDING') {
    assignHtml = `<p class="field-hint">Equipment can be assigned after the request is confirmed.</p>`;
  } else if (isAdmin && ['CANCELLED', 'REJECTED'].includes(booking.booking_status)) {
    assignHtml = `<p class="field-hint">Cancelled and rejected bookings cannot receive equipment.</p>`;
  }

  const showCancel = booking.can_cancel && (isAdmin || booking.user_id === user.user_id);
  const showAdminDecision = isAdmin && booking.booking_status === 'PENDING';

  const dialog = openModal(`
    ${modalHeader(`Booking ${reference(booking.booking_id)}`, `${formatDateLong(booking.booking_date)} · ${timeRange(booking.start_time, booking.end_time)}`)}
    <div class="modal-body">
      ${formErrorBox()}
      <div class="row-wrap">
        ${roomPlate(booking.room_number)}
        ${badge('booking', booking.booking_status)}
      </div>
      <div class="detail-grid">
        <div class="detail-item">
          <span class="detail-label">Room</span>
          <span class="detail-value">${esc(booking.room_number)} · ${esc(booking.facility_name)}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">Requested by</span>
          <span class="detail-value">${esc(booking.requester_name)} · ${esc(labelFor('userType', booking.requester_type))}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">Date</span>
          <span class="detail-value">${esc(formatDateShort(booking.booking_date))}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">Time</span>
          <span class="detail-value mono">${esc(timeRange(booking.start_time, booking.end_time))}</span>
        </div>
        <div class="detail-item detail-item--full">
          <span class="detail-label">Purpose</span>
          <span class="detail-value">${esc(booking.purpose)}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">Reviewed by</span>
          <span class="detail-value">${esc(booking.approved_by_name || 'Not reviewed yet')}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">Reference</span>
          <span class="detail-value mono">${esc(reference(booking.booking_id))}</span>
        </div>
      </div>

      <hr class="section-rule">

      <div>
        <div class="section-title">
          <h3>Equipment</h3>
          <span class="meta">${allocated.length === 0 ? 'None allocated' : `${activeCount} out · ${pluralize(allocated.length, 'allocation')}`}</span>
        </div>
        ${equipmentHtml}
        ${assignHtml}
      </div>
    </div>
    <div class="modal-foot modal-foot--split">
      <div class="modal-foot-group">
        ${showAdminDecision ? `<button class="btn btn-primary" type="button" id="detailApprove">Approve request</button>
        <button class="btn btn-secondary" type="button" id="detailReject">Reject</button>` : ''}
        ${showCancel ? `<button class="btn btn-secondary" type="button" id="detailCancel">Cancel booking</button>` : ''}
      </div>
      <div class="modal-foot-group">${closeButton()}</div>
    </div>
  `, { wide: true });

  const refreshAndReopen = async () => {
    await ctx.reload();
    await openBookingDetail(ctx, bookingId);
  };

  dialog.querySelector('#detailApprove')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    clearFormError(dialog);
    setBusy(button, true, 'Approving');
    try {
      await api(`/bookings/${bookingId}/approve`, { method: 'POST' });
      toast('Booking confirmed');
      await refreshAndReopen();
    } catch (error) {
      showFormError(dialog, error.message);
      setBusy(button, false);
    }
  });

  dialog.querySelector('#detailReject')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    clearFormError(dialog);
    setBusy(button, true, 'Rejecting');
    try {
      await api(`/bookings/${bookingId}/reject`, { method: 'POST', body: {} });
      closeModal();
      toast('Booking rejected');
      await ctx.reload();
    } catch (error) {
      showFormError(dialog, error.message);
      setBusy(button, false);
    }
  });

  dialog.querySelector('#detailCancel')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    clearFormError(dialog);
    setBusy(button, true, 'Cancelling');
    try {
      await api(`/bookings/${bookingId}/cancel`, { method: 'POST', body: {} });
      closeModal();
      toast('Booking cancelled');
      await ctx.reload();
    } catch (error) {
      showFormError(dialog, error.message);
      setBusy(button, false);
    }
  });

  dialog.querySelector('#assignEquipmentBtn')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    const select = dialog.querySelector('#assignEquipmentSelect');
    const equipmentId = Number(select.value);
    clearFormError(dialog);
    if (!equipmentId) {
      showFormError(dialog, 'Choose equipment to assign.');
      return;
    }
    setBusy(button, true, 'Assigning');
    try {
      await api(`/bookings/${bookingId}/equipment`, { method: 'POST', body: { equipment_id: equipmentId } });
      toast('Equipment assigned');
      await refreshAndReopen();
    } catch (error) {
      showFormError(dialog, error.message);
      setBusy(button, false);
    }
  });

  dialog.querySelectorAll('[data-return]').forEach((button) => {
    button.addEventListener('click', async () => {
      const allocationId = Number(button.dataset.return);
      clearFormError(dialog);
      setBusy(button, true, 'Returning');
      try {
        await api(`/bookings/${bookingId}/equipment/${allocationId}/return`, { method: 'POST', body: {} });
        toast('Equipment marked as returned');
        await refreshAndReopen();
      } catch (error) {
        showFormError(dialog, error.message);
        setBusy(button, false);
      }
    });
  });
}

// ---------------------------------------------------------------------------
// Bookings list
// ---------------------------------------------------------------------------
function rowActions(booking, user) {
  const isAdmin = user.user_type === 'ADMIN';
  if (isAdmin && booking.booking_status === 'PENDING') {
    return `
      <button class="btn btn-primary btn-sm" type="button" data-approve="${booking.booking_id}">Approve</button>
      <button class="btn btn-secondary btn-sm" type="button" data-reject="${booking.booking_id}">Reject</button>`;
  }
  if (!isAdmin && booking.can_cancel) {
    return `
      <button class="btn btn-secondary btn-sm" type="button" data-cancel="${booking.booking_id}">Cancel</button>
      <button class="btn btn-ghost btn-sm" type="button" data-view-booking="${booking.booking_id}">View</button>`;
  }
  return `<button class="btn btn-secondary btn-sm" type="button" data-view-booking="${booking.booking_id}">Details</button>`;
}

function bookingRow(booking, user) {
  const parts = dateParts(booking.booking_date);
  const equipmentCount = (booking.equipment || []).length;
  const metaParts = [
    booking.requester_name,
    labelFor('userType', booking.requester_type),
  ];
  if (equipmentCount > 0) metaParts.push(pluralize(equipmentCount, 'equipment item'));

  return `
    <div class="booking-row" data-booking-id="${booking.booking_id}" role="button" tabindex="0" aria-label="Open booking ${esc(reference(booking.booking_id))}">
      <div class="date-stub">
        <span class="date-day">${esc(parts.day)}</span>
        <span class="date-month">${esc(parts.month)} · ${esc(parts.weekday)}</span>
        <span class="date-time">${esc(booking.start_time)}–${esc(booking.end_time)}</span>
      </div>
      <div class="booking-main">
        <div class="booking-line">
          ${roomPlate(booking.room_number)}
          <span class="booking-facility">${esc(booking.facility_name)}</span>
          ${badge('booking', booking.booking_status)}
        </div>
        <p class="booking-purpose">${esc(booking.purpose)}</p>
        <p class="booking-meta">${metaParts.map(esc).join(' · ')}</p>
      </div>
      <div class="booking-actions">${rowActions(booking, user)}</div>
    </div>`;
}

export async function renderBookings(root, ctx) {
  const data = await api('/bookings');
  const bookings = data.bookings;
  ctx.cache.bookings = bookings;
  const user = ctx.state.user;
  const isAdmin = user.user_type === 'ADMIN';

  const countFor = (key) => key === 'ALL' ? bookings.length : bookings.filter((item) => item.booking_status === key).length;
  if (!FILTERS.some(([key]) => key === activeFilter)) activeFilter = 'ALL';

  const matches = (booking) => {
    if (activeFilter !== 'ALL' && booking.booking_status !== activeFilter) return false;
    const query = searchQuery.trim().toLowerCase();
    if (!query) return true;
    return [
      booking.purpose, booking.room_number, booking.facility_name, booking.requester_name,
      booking.booking_date, reference(booking.booking_id),
    ].some((value) => String(value || '').toLowerCase().includes(query));
  };

  root.innerHTML = `
    <div class="page-head">
      <div class="page-head-copy">
        <h1 class="page-title">Bookings</h1>
        <p class="page-subtitle">${isAdmin
          ? 'Review room requests, confirm reservations and allocate equipment.'
          : 'Your room requests, approvals and upcoming reservations.'}</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-primary" type="button" id="newBookingBtn">${icon('plus')}<span>New booking</span></button>
      </div>
    </div>

    <div class="filter-toolbar">
      <div class="filter-tabs" role="tablist" aria-label="Filter bookings by status">
        ${FILTERS.map(([key, label]) => `
          <button class="filter-tab${activeFilter === key ? ' is-active' : ''}" type="button" role="tab"
                  aria-selected="${activeFilter === key}" data-filter="${key}">
            ${esc(label)} <span class="count">${countFor(key)}</span>
          </button>`).join('')}
      </div>
      <div class="filter-tools">
        <label class="search-box">
          <span class="sr-only">Search bookings</span>
          ${icon('search')}
          <input class="input" id="bookingSearch" type="search" placeholder="Search room, purpose or requester" value="${esc(searchQuery)}">
        </label>
      </div>
    </div>

    <section class="panel list-panel" id="bookingList" aria-live="polite"></section>
  `;

  const list = root.querySelector('#bookingList');

  function paintList() {
    const visible = bookings.filter(matches);
    if (visible.length === 0) {
      list.innerHTML = emptyState({
        iconName: 'calendar-days',
        title: bookings.length === 0 ? 'No bookings yet' : 'No bookings match these filters',
        text: bookings.length === 0
          ? 'Submit a room request from Spaces or with the New booking button.'
          : 'Try a different status or clear the search.',
        action: bookings.length === 0
          ? `<button class="btn btn-primary btn-sm" type="button" data-empty-new>${icon('plus')}<span>New booking</span></button>`
          : '',
      });
      refreshIcons();
      list.querySelector('[data-empty-new]')?.addEventListener('click', () => openBookingForm(ctx));
      return;
    }
    list.innerHTML = visible.map((booking) => bookingRow(booking, user)).join('');
    refreshIcons();
    bindListEvents();
  }

  function bindListEvents() {
    list.querySelectorAll('[data-approve]').forEach((button) => {
      button.addEventListener('click', () => approveBooking(ctx, Number(button.dataset.approve), button));
    });
    list.querySelectorAll('[data-reject]').forEach((button) => {
      button.addEventListener('click', () => rejectBooking(ctx, Number(button.dataset.reject), button));
    });
    list.querySelectorAll('[data-cancel]').forEach((button) => {
      button.addEventListener('click', () => cancelBooking(ctx, Number(button.dataset.cancel), button));
    });
    list.querySelectorAll('[data-view-booking]').forEach((button) => {
      button.addEventListener('click', () => openBookingDetail(ctx, Number(button.dataset.viewBooking)));
    });
    list.querySelectorAll('.booking-row').forEach((row) => {
      const open = () => openBookingDetail(ctx, Number(row.dataset.bookingId));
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

  root.querySelector('#bookingSearch').addEventListener('input', (event) => {
    searchQuery = event.target.value;
    paintList();
  });

  root.querySelector('#newBookingBtn').addEventListener('click', () => openBookingForm(ctx));

  paintList();
}
