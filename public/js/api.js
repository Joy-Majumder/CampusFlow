let unauthorizedNotified = false;

export async function api(path, options = {}) {
  const headers = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method || 'GET',
      headers,
      credentials: 'same-origin',
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new Error('Cannot reach the CampusFlow server. Check that it is running.');
  }

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: text || 'Unexpected response from the server.' };
  }

  if (!response.ok) {
    const error = new Error(data?.error || `Request failed (${response.status}).`);
    error.status = response.status;
    error.data = data;

    // Let the shell show the sign-in screen when a session expires mid-use.
    if (response.status === 401 && !path.startsWith('/auth/login') && !unauthorizedNotified) {
      unauthorizedNotified = true;
      window.dispatchEvent(new CustomEvent('campusflow:unauthorized'));
    }
    throw error;
  }

  unauthorizedNotified = false;
  return data;
}
