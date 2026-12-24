import { esc } from './format.js';

const modalRoot = document.getElementById('modalRoot');
const toastRoot = document.getElementById('toastRoot');

export function refreshIcons() {
  if (window.lucide?.createIcons) window.lucide.createIcons();
}

export function icon(name, extraClass = '') {
  return `<i data-lucide="${name}"${extraClass ? ` class="${extraClass}"` : ''}></i>`;
}

export function openModal(html, { wide = false, onMount = null } = {}) {
  closeModal();
  const dialog = document.createElement('dialog');
  dialog.className = `modal${wide ? ' modal--wide' : ''}`;
  dialog.innerHTML = html;
  modalRoot.appendChild(dialog);
  refreshIcons();

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) closeModal();
  });
  dialog.querySelectorAll('[data-close]').forEach((button) => {
    button.addEventListener('click', closeModal);
  });

  dialog.showModal();
  if (onMount) onMount(dialog);
  return dialog;
}

export function closeModal() {
  document.querySelectorAll('dialog.modal').forEach((dialog) => {
    if (dialog.open) dialog.close();
    dialog.remove();
  });
}

export function toast(message, tone = 'success') {
  const item = document.createElement('div');
  item.className = `toast toast--${tone}`;
  item.setAttribute('role', tone === 'error' ? 'alert' : 'status');
  const iconName = tone === 'error' ? 'circle-alert' : tone === 'info' ? 'info' : 'circle-check';
  item.innerHTML = `${icon(iconName)}<span>${esc(message)}</span>`;
  toastRoot.appendChild(item);
  refreshIcons();

  let timer;
  const dismiss = () => {
    clearTimeout(timer);
    item.classList.add('is-leaving');
    setTimeout(() => item.remove(), 200);
  };
  item.addEventListener('click', dismiss);
  timer = setTimeout(dismiss, tone === 'error' ? 6000 : 4200);
}

export function showFormError(dialog, message) {
  const box = dialog?.querySelector('.form-error');
  if (!box) {
    toast(message, 'error');
    return;
  }
  box.hidden = false;
  const text = box.querySelector('span');
  if (text) text.textContent = message;
}

export function clearFormError(dialog) {
  const box = dialog?.querySelector('.form-error');
  if (box) box.hidden = true;
}

export function setBusy(button, busy, busyLabel = 'Working') {
  if (!button) return;
  if (busy) {
    if (!button.dataset.originalHtml) button.dataset.originalHtml = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `${icon('loader-circle', 'spin')}<span>${esc(busyLabel)}</span>`;
    refreshIcons();
  } else {
    button.disabled = false;
    if (button.dataset.originalHtml) {
      button.innerHTML = button.dataset.originalHtml;
      delete button.dataset.originalHtml;
      refreshIcons();
    }
  }
}

export function emptyState({ iconName = 'inbox', title, text = '', action = '' }) {
  return `
    <div class="empty-state">
      <div class="empty-icon">${icon(iconName)}</div>
      <h3>${esc(title)}</h3>
      ${text ? `<p>${esc(text)}</p>` : ''}
      ${action}
    </div>`;
}

export function formErrorBox() {
  return `<div class="form-error" hidden>${icon('circle-alert')}<span></span></div>`;
}

export function modalHeader(title, subtitle = '') {
  return `
    <div class="modal-head">
      <div>
        <h2>${esc(title)}</h2>
        ${subtitle ? `<p>${esc(subtitle)}</p>` : ''}
      </div>
      <button class="icon-btn" type="button" data-close aria-label="Close dialog">${icon('x')}</button>
    </div>`;
}

export function closeButton() {
  return `<button class="btn btn-secondary" type="button" data-close>Close</button>`;
}

export function debounce(fn, wait = 250) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export function bookingOptionLabel(booking) {
  const day = booking.booking_date;
  return `${day} · ${booking.start_time}–${booking.end_time} · ${booking.room_number} · ${booking.purpose}`;
}
