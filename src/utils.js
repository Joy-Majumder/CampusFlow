export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const asyncHandler = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

export function requireFields(body, fields) {
  const missing = fields.filter((field) => {
    const value = body?.[field];
    return value === undefined || value === null || String(value).trim() === '';
  });
  if (missing.length > 0) {
    throw new HttpError(400, `Missing required field${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}.`);
  }
}

export function cleanText(value, maxLength) {
  if (value === undefined || value === null) return '';
  const text = String(value).trim().replace(/\s+/g, ' ');
  return maxLength ? text.slice(0, maxLength) : text;
}

export function parseId(value, label = 'ID') {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, `Invalid ${label}.`);
  }
  return id;
}

export function isDateOnly(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value));
}

export function isTimeOnly(value) {
  return /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(String(value));
}

export function normalizeTime(value) {
  const text = String(value);
  return text.length === 5 ? `${text}:00` : text;
}

export function optionalId(value, label = 'ID') {
  if (value === undefined || value === null || value === '') return null;
  return parseId(value, label);
}

export function oneOf(value, allowed, label) {
  if (!allowed.includes(value)) {
    throw new HttpError(400, `${label} must be one of: ${allowed.join(', ')}.`);
  }
  return value;
}
