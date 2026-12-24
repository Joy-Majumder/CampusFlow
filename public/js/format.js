const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function titleCase(value) {
  const text = String(value ?? '').replace(/_/g, ' ').toLowerCase();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}

export function initials(name) {
  const words = String(name || '')
    .replace(/\b(Dr|Mr|Ms|Mrs|Md|Engr)\.?\s+/gi, '')
    .split(/\s+/)
    .filter((word) => word && !word.endsWith('.'));
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

export function parseDateOnly(value) {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDateShort(value, { year = true } = {}) {
  const date = parseDateOnly(value);
  if (!date) return '—';
  return `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}${year ? ` ${date.getFullYear()}` : ''}`;
}

export function formatDateLong(value) {
  const date = parseDateOnly(value);
  if (!date) return '';
  return `${WEEKDAYS_LONG[date.getDay()]}, ${date.getDate()} ${MONTHS_LONG[date.getMonth()]} ${date.getFullYear()}`;
}

export function dateParts(value) {
  const date = parseDateOnly(value);
  if (!date) return { day: '--', month: '—', weekday: '' };
  return {
    day: String(date.getDate()).padStart(2, '0'),
    month: MONTHS_SHORT[date.getMonth()],
    weekday: WEEKDAYS_LONG[date.getDay()].slice(0, 3),
  };
}

export function formatTimestamp(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${day} ${MONTHS_SHORT[date.getMonth()]} ${date.getFullYear()}, ${hours}:${minutes}`;
}

export function formatTimestampParts(value) {
  if (!value) return { date: '—', time: '' };
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { date: '—', time: '' };
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return {
    date: `${day} ${MONTHS_SHORT[date.getMonth()]} ${date.getFullYear()}`,
    time: `${hours}:${minutes}`,
  };
}

export function timeRange(start, end) {
  const s = String(start || '').slice(0, 5);
  const e = String(end || '').slice(0, 5);
  if (!s && !e) return '';
  return `${s}–${e}`;
}

export function pluralize(count, singular, plural = `${singular}s`) {
  return `${count} ${Number(count) === 1 ? singular : plural}`;
}

export function roomPlate(code, { muted = false } = {}) {
  return `<span class="room-plate${muted ? ' room-plate--muted' : ''}">${esc(code ?? '—')}</span>`;
}

const STATUS = {
  booking: {
    PENDING: ['Pending', 'amber'],
    CONFIRMED: ['Confirmed', 'green'],
    REJECTED: ['Rejected', 'red'],
    CANCELLED: ['Cancelled', 'red'],
    COMPLETED: ['Completed', 'slate'],
  },
  maintenance: {
    OPEN: ['Open', 'amber'],
    ASSIGNED: ['Assigned', 'blue'],
    IN_PROGRESS: ['In progress', 'blue'],
    RESOLVED: ['Resolved', 'green'],
    CLOSED: ['Closed', 'slate'],
  },
  priority: {
    LOW: ['Low', 'slate'],
    MEDIUM: ['Medium', 'amber'],
    HIGH: ['High', 'red'],
    CRITICAL: ['Critical', 'red'],
  },
  room: {
    AVAILABLE: ['Available', 'green'],
    OCCUPIED: ['Occupied', 'blue'],
    MAINTENANCE: ['Maintenance', 'amber'],
    CLOSED: ['Closed', 'slate'],
  },
  facility: {
    ACTIVE: ['Active', 'green'],
    UNDER_MAINTENANCE: ['Under maintenance', 'amber'],
    INACTIVE: ['Inactive', 'red'],
  },
  condition: {
    EXCELLENT: ['Excellent', 'green'],
    GOOD: ['Good', 'green'],
    FAIR: ['Fair', 'amber'],
    DAMAGED: ['Damaged', 'red'],
  },
  equipment: {
    AVAILABLE: ['Available', 'green'],
    ASSIGNED: ['Assigned', 'blue'],
    UNDER_MAINTENANCE: ['Under maintenance', 'amber'],
    RETIRED: ['Retired', 'slate'],
  },
  user: {
    ACTIVE: ['Active', 'green'],
    INACTIVE: ['Inactive', 'slate'],
    SUSPENDED: ['Suspended', 'red'],
  },
  userType: {
    STUDENT: ['Student', 'blue'],
    FACULTY: ['Faculty', 'blue'],
    ADMIN: ['Admin', 'slate'],
    MAINTENANCE: ['Maintenance', 'amber'],
  },
};

export function badge(group, value) {
  const entry = STATUS[group]?.[value];
  const label = entry ? entry[0] : titleCase(value) || '—';
  const tone = entry ? entry[1] : 'slate';
  return `<span class="status status--${tone}">${esc(label)}</span>`;
}

export function priorityText(value) {
  const entry = STATUS.priority[value];
  const label = entry ? entry[0] : titleCase(value);
  return `<span class="priority-text p-${String(value || '').toLowerCase()}">${esc(label)}</span>`;
}

export function priorityRailClass(value) {
  const key = String(value || '').toLowerCase();
  return ['critical', 'high', 'medium', 'low'].includes(key) ? `priority-rail--${key}` : '';
}

export function labelFor(group, value) {
  const entry = STATUS[group]?.[value];
  return entry ? entry[0] : titleCase(value) || '—';
}

export function prettyField(name) {
  return String(name || '')
    .replace(/_/g, ' ')
    .replace(/^./, (letter) => letter.toUpperCase());
}

export function niceMax(value) {
  const max = Math.max(1, Number(value) || 0);
  const magnitude = 10 ** Math.floor(Math.log10(max));
  const normalized = max / magnitude;
  const step = [1, 2, 2.5, 5, 10].find((candidate) => candidate >= normalized) || 10;
  return step * magnitude;
}
